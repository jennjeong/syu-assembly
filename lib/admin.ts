import { DAY, MINUTE, allow, clientIp, day, digest, getCookie, newToken, readBody, reply, same, setCookie, sha256, text, validPost } from './security'
import { accountId, parseEmail } from './school'
import { withdraw } from './signature'
import { purgeRoster } from './cleanup'
import { getResult } from './vote'
import { getSettings, getTotal, lastClose, phaseOf, purgeAt, votePhaseOf, ready } from './state'
type Env = Cloudflare.Env
const COOKIE = '__Host-syu_admin'
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

/** RFC 6238 TOTP(SHA-1, 30초, 6자리). */
export async function totp(secret: string, step: number) {
  let bits = 0, value = 0
  const bytes: number[] = []
  for (const c of secret.toUpperCase().replace(/[^A-Z2-7]/g, '')) {
    value = (value << 5) | BASE32.indexOf(c); bits += 5
    if (bits >= 8) { bits -= 8; bytes.push((value >> bits) & 255); value &= (1 << bits) - 1 }
  }
  const key = await crypto.subtle.importKey('raw', new Uint8Array(bytes), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign'])
  const counter = new DataView(new ArrayBuffer(8))
  counter.setUint32(0, Math.floor(step / 2 ** 32)); counter.setUint32(4, step >>> 0)
  const mac = new DataView(await crypto.subtle.sign('HMAC', key, counter.buffer))
  return ((mac.getUint32(mac.getUint8(19) & 15) & 0x7fffffff) % 1_000_000).toString().padStart(6, '0')
}
function configured(env: Env) {
  return !!(env.AUTH_SECRET && env.AUTH_SECRET.length >= 32 && env.ADMIN_USERNAME && env.ADMIN_PASSWORD_HASH && env.ADMIN_TOTP_SECRET)
}
async function sessionKey(req: Request, env: Env) {
  const token = getCookie(req, COOKIE)
  return token && configured(env) ? digest(env.AUTH_SECRET!, 'admin:' + token) : ''
}
async function isAdmin(req: Request, env: Env) {
  const key = await sessionKey(req, env)
  return !!key && !!await env.DB.prepare('SELECT 1 FROM admin_sessions WHERE token=? AND expires>?').bind(key, Date.now()).first()
}
/** 로그인에 실패한 방문자는 운영자가 아닐 수 있으므로 req 없이 호출해 IP를 남기지 않는다. */
function audit(env: Env, req: Request | null, action: string, detail = '') {
  return env.DB.prepare('INSERT INTO audit_log(at,action,detail,ip) VALUES(?,?,?,?)').bind(Date.now(), action, detail, req ? clientIp(req) : '').run()
}

/** 인증 앱 번호를 확인하고 재사용을 막는다. 전체 시도 횟수를 제한해 IP를 바꿔 가며 대입하지 못하게 한다. */
async function checkOtp(env: Env, value: unknown): Promise<'ok' | 'wrong' | 'limited'> {
  if (!await allow(env, 'admin-otp', 10, 15 * MINUTE)) return 'limited'
  const code = text(value), step = Math.floor(Date.now() / 30_000)
  let used = 0
  for (const s of [step - 1, step, step + 1]) if (same(await totp(env.ADMIN_TOTP_SECRET!, s), code)) used = s
  return used && await env.DB.prepare('UPDATE settings SET totp=?1 WHERE id=1 AND totp<?1 RETURNING id').bind(used).first() ? 'ok' : 'wrong'
}
const TOO_MANY = '시도 횟수가 많습니다. 15분 후 다시 시도해 주세요.'

async function login(req: Request, env: Env, body: Record<string, unknown> | null) {
  if (!configured(env)) return reply({ error: '관리자 계정이 설정되지 않았습니다.' }, 503)
  if (!await allow(env, 'admin-ip:' + clientIp(req), 10, 15 * MINUTE)) return reply({ error: '시도 횟수가 많습니다. 15분 후 다시 시도해 주세요.' }, 429)
  const failed = async (detail: string) => { await audit(env, null, '로그인 실패', detail); return reply({ error: '로그인 정보를 확인해 주세요.' }, 401) }
  const userOk = same(await sha256(text(body?.username)), await sha256(env.ADMIN_USERNAME!))
  const passOk = same(await sha256('syu-admin:' + text(body?.password)), env.ADMIN_PASSWORD_HASH!)
  if (!userOk || !passOk) return failed('아이디 또는 비밀번호')
  const otp = await checkOtp(env, body?.code)
  if (otp === 'limited') return reply({ error: TOO_MANY }, 429)
  if (otp === 'wrong') return failed('인증 앱 번호')
  const token = newToken()
  await env.DB.prepare('INSERT INTO admin_sessions(token,expires) VALUES(?,?)').bind(await digest(env.AUTH_SECRET!, 'admin:' + token), Date.now() + 30 * MINUTE).run()
  await audit(env, req, '로그인')
  return reply({ ok: true }, 200, setCookie(COOKIE, token, 1800, 'Strict'))
}

export async function adminGet(req: Request, env: Env) {
  if (!await isAdmin(req, env)) return reply({ error: '로그인이 필요합니다.' }, 401)
  const db = env.DB, s = await getSettings(env)
  const [total, votes, daily, mail, jobs, docs, log, open] = await Promise.all([
    getTotal(env), getResult(env),
    db.prepare('SELECT day,signed,withdrawn FROM daily_stats ORDER BY day DESC LIMIT 90').all(),
    db.prepare('SELECT day,sent,failed,error FROM mail_stats ORDER BY day DESC LIMIT 14').all(),
    db.prepare('SELECT kind,at,ok,removed,detail FROM job_runs ORDER BY id DESC LIMIT 20').all(),
    db.prepare('SELECT kind,version,body,note,status,published FROM documents ORDER BY kind,version DESC').all(),
    db.prepare('SELECT at,action,detail,ip FROM audit_log ORDER BY id DESC LIMIT 50').all(),
    db.prepare('SELECT COUNT(*) AS n FROM privacy_requests WHERE handled IS NULL').first<number>('n'),
  ])
  return reply({
    phase: phaseOf(env, s), total, settings: s, purgeAt: purgeAt(s), today: day(), environment: env.APP_ENV, rosterExport: env.ROSTER_EXPORT === 'true',
    // 진행 중에는 선택별 합계를 관리자에게도 보내지 않는다.
    vote: { phase: votePhaseOf(env, s), turnout: votes.yes + votes.no, result: votePhaseOf(env, s) === 'closed' ? votes : null },
    checks: {
      '운영자 수집 승인(COLLECTION_ENABLED)': env.COLLECTION_ENABLED === 'true', '인증 메일(RESEND_API_KEY, MAIL_FROM)': !!(env.RESEND_API_KEY && env.MAIL_FROM),
      '개인정보 문의처(PRIVACY_EMAIL)': !!env.PRIVACY_EMAIL, '개인정보 보호책임자(PRIVACY_OFFICER)': !!env.PRIVACY_OFFICER, '파기 실패 알림(ALERT_EMAIL)': !!env.ALERT_EMAIL, '소집 동의 문구 확정 게시': !!s.statement, '처리방침 확정 게시': !!s.policy,
      '서명 기간': !!(s.opens && s.closes), '투표 안건 확정 게시': !!s.ballot, '투표 기간': !!(s.voteOpens && s.voteCloses), '서명 준비 상태': ready(env) && !!s.policy && !!s.statement && !!s.opens && !!s.closes,
    },
    daily: daily.results, mail: mail.results, jobs: jobs.results, documents: docs.results, audit: log.results, openRequests: open,
  })
}

export async function adminPost(req: Request, env: Env) {
  if (!validPost(req)) return reply({ error: '요청 출처를 확인해 주세요.' }, 403)
  const body = await readBody(req, 120_000), action = text(body?.action), db = env.DB, now = Date.now()
  if (action === 'login') return login(req, env, body)
  if (!await isAdmin(req, env)) return reply({ error: '로그인이 필요합니다.' }, 401)
  const done = async (name: string, detail = '') => { await audit(env, req, name, detail); return reply({ ok: true }) }
  const bad = (error: string, status = 400) => reply({ error }, status)
  const s = await getSettings(env)

  switch (action) {
    case 'logout':
      await db.prepare('DELETE FROM admin_sessions WHERE token=?').bind(await sessionKey(req, env)).run()
      await audit(env, req, '로그아웃')
      return reply({ ok: true }, 200, setCookie(COOKIE, '', 0, 'Strict'))

    case 'settings': {
      const opens = Number(body?.opens), closes = Number(body?.closes), retention = Number(body?.retention), latest = Number(body?.latest ?? body?.closes), goal = Number(body?.goal ?? s.goal)
      if (!Number.isSafeInteger(opens) || !Number.isSafeInteger(closes) || opens <= 0 || closes <= opens || closes - opens > 366 * DAY) return bad('서명 시작일과 종료일을 확인해 주세요.')
      if (!Number.isInteger(retention) || retention < 0 || retention > 30) return bad('보관 기간은 0일에서 30일 사이로 입력해 주세요.')
      if (!Number.isSafeInteger(latest) || latest < closes || latest - opens > 366 * DAY) return bad('연장 시 최종 종료일은 종료일과 같거나 뒤여야 합니다.')
      if (!Number.isInteger(goal) || goal < 1 || goal > 100_000) return bad('필요 인원을 확인해 주세요.')
      if (s.purged) return bad('명부를 파기한 뒤에는 서명 기간을 바꿀 수 없습니다.', 409)
      if (closes <= now && closes !== s.closes) return bad('종료일은 지금보다 뒤여야 합니다. 바로 멈추려면 서명 일시정지를 사용하세요.')
      // 단축은 되돌릴 수 없고 명부 삭제를 앞당기므로 확인 문구를 받는다.
      const confirmed = body?.confirm === '기간 단축', shorter = latest < (lastClose(s) ?? 0) || retention < s.retention
      if (shorter && !confirmed && await db.prepare('SELECT 1 FROM signatures LIMIT 1').first()) return bad("최종 종료일이나 보관 기간을 줄이면 되돌릴 수 없고 명부가 더 일찍 삭제됩니다. 확인란에 '기간 단축'을 입력해 주세요.")
      // 서명자가 동의한 보유 기간보다 길어지지 않게 한다.
      const row = await db.prepare(
        `UPDATE settings SET opens=?1,closes=?2,retention=?3,latest=?5,goal=?6 WHERE id=1 AND purged IS NULL AND (NOT EXISTS(SELECT 1 FROM signatures)
          OR (opens=?1 AND COALESCE(latest,closes)>=?5 AND COALESCE(latest,closes)+retention*${DAY}>=?5+?3*${DAY} AND (?4=1 OR (COALESCE(latest,closes)=?5 AND retention=?3)))) RETURNING id`).bind(opens, closes, retention, confirmed ? 1 : 0, latest, goal).first()
      if (!row) return bad('서명자가 있으면 시작일을 바꾸거나 최종 종료일·보관 기간을 늘릴 수 없습니다. 이미 동의받은 보유 기간이 길어지기 때문입니다.', 409)
      return done('서명 설정 변경', `${new Date(opens).toISOString()} ~ ${new Date(closes).toISOString()}(최종 ${new Date(latest).toISOString()}), 보관 ${retention}일, 필요 ${goal}명`)
    }
    case 'vote-settings': {
      const opens = Number(body?.opens), closes = Number(body?.closes)
      if (!Number.isSafeInteger(opens) || !Number.isSafeInteger(closes) || opens <= 0 || closes <= opens || closes - opens > 31 * DAY) return bad('투표 시작과 종료 시각을 확인해 주세요.')
      if (closes <= now) return bad('투표 종료는 지금보다 뒤여야 합니다.')
      // 한 표라도 들어오면 시작 시각을 고정하고, 끝난 투표는 다시 열지 못하게 한다.
      const row = await db.prepare(
        `UPDATE settings SET voteOpens=?1,voteCloses=?2 WHERE id=1 AND ((SELECT SUM(votes) FROM ballot_counts)=0 OR (voteOpens=?1 AND voteCloses>?3)) RETURNING id`).bind(opens, closes, now).first()
      if (!row) return bad('투표가 시작된 뒤에는 시작 시각을 바꿀 수 없고, 끝난 투표는 다시 열 수 없습니다.', 409)
      return done('투표 기간 변경', `${new Date(opens).toISOString()} ~ ${new Date(closes).toISOString()}`)
    }
    case 'vote-result': {
      if (votePhaseOf(env, s, now) !== 'closed') return bad('투표가 끝난 뒤에 공개할 수 있습니다.', 409)
      await db.prepare('UPDATE settings SET voteShown=?1 WHERE id=1 AND voteShown IS NULL').bind(now).run()
      return done('투표 결과 공개')
    }
    case 'pause': await db.prepare('UPDATE settings SET paused=1 WHERE id=1').run(); return done('서명 일시정지')
    case 'resume': await db.prepare('UPDATE settings SET paused=0 WHERE id=1').run(); return done('서명 재개')

    case 'purge': {
      if (body?.confirm !== '명부 파기') return bad("확인란에 '명부 파기'를 입력해 주세요.")
      const count = await purgeRoster(env, now, true)
      if (count === null) return bad('서명이 끝나지 않았거나 파기할 명부가 없습니다.', 409)
      await db.prepare(`INSERT INTO job_runs(kind,at,ok,removed,detail) VALUES('명부 파기',?,1,?,'관리자 실행')`).bind(now, count).run()
      return done('명부 파기', `${count}건`)
    }

    case 'roster': {
      // 재학생 여부와 인원 확인용 명부. 기본으로 꺼져 있고, 서명 기간이 끝난 뒤 인증 앱 번호를 다시 확인해야 한다.
      if (env.ROSTER_EXPORT !== 'true') return bad('명부 내려받기가 꺼져 있습니다.', 403)
      if (s.purged || !s.closes || now < s.closes) return bad('서명 기간이 끝난 뒤, 명부를 파기하기 전에만 내려받을 수 있습니다.', 409)
      const reason = text(body?.reason)
      if (!reason || reason.length > 100) return bad('내려받는 사유를 100자 이내로 입력해 주세요.')
      const otp = await checkOtp(env, body?.code)
      if (otp !== 'ok') return bad(otp === 'limited' ? TOO_MANY : '인증 앱 번호를 확인해 주세요. 이미 사용한 번호는 쓸 수 없습니다.', otp === 'limited' ? 429 : 401)
      const rows = await db.prepare('SELECT name,studentNo,signed,COUNT(*) OVER (PARTITION BY studentNo) AS same FROM signatures ORDER BY studentNo,signed').all()
      await audit(env, req, '명부 내려받기', `${rows.results.length}건, ${reason}`)
      return reply({ rows: rows.results })
    }

    case 'draft': {
      const kind = text(body?.kind), content = text(body?.body), note = text(body?.note)
      if (!['statement', 'notice', 'ballot', 'privacy'].includes(kind) || !content || content.length > 50_000 || !note || note.length > 200) return bad('본문과 변경 사유를 입력해 주세요.')
      await db.batch([
        db.prepare(`DELETE FROM documents WHERE kind=? AND status='draft'`).bind(kind),
        db.prepare(`INSERT INTO documents(kind,version,body,note,status,published) SELECT ?1,COALESCE(MAX(version),0)+1,?2,?3,'draft',0 FROM documents WHERE kind=?1`).bind(kind, content, note),
      ])
      return done('문서 초안 저장', kind)
    }
    case 'publish': {
      const kind = text(body?.kind)
      // 이미 서명한 사람의 동의 대상이 바뀌지 않도록 서명자가 있으면 소집 동의 문구를 바꾸지 못한다.
      const row = await db.prepare(
        `UPDATE documents SET status='published',published=?1 WHERE published=0 AND id=(SELECT id FROM documents WHERE kind=?2 ORDER BY version DESC LIMIT 1)
          AND (kind<>'statement' OR NOT EXISTS(SELECT 1 FROM signatures)) AND (kind<>'ballot' OR (SELECT SUM(votes) FROM ballot_counts)=0) RETURNING version`).bind(now, kind).first<number>('version')
      if (!row) return bad(kind === 'statement' ? '게시할 초안이 없거나, 이미 서명한 사람이 있어 소집 동의 문구를 바꿀 수 없습니다.' : kind === 'ballot' ? '게시할 초안이 없거나, 이미 투표한 사람이 있어 안건을 바꿀 수 없습니다.' : '게시할 초안이 없습니다.', 409)
      return done('문서 게시', `${kind} v${row}`)
    }

    case 'requests': {
      const rows = await db.prepare(`SELECT id,kind,message,reply,created,handled,EXISTS(SELECT 1 FROM signatures s WHERE s.account=r.account) AS signed
        FROM privacy_requests r ORDER BY handled IS NOT NULL, created`).all()
      await audit(env, req, '권리 행사 요청 열람', `${rows.results.length}건`)
      return reply({ requests: rows.results })
    }
    case 'answer': {
      const message = text(body?.reply)
      if (!message || message.length > 1000) return bad('처리 결과를 1,000자 이내로 입력해 주세요.')
      const row = await db.prepare('UPDATE privacy_requests SET reply=?,handled=? WHERE id=? RETURNING id').bind(message, now, text(body?.id)).first()
      return row ? done('권리 행사 요청 처리', text(body?.id)) : bad('요청을 찾을 수 없습니다.', 404)
    }
    case 'withdraw-request': {
      // 요청자는 학교 이메일로 로그인해 접수했으므로 본인 확인이 끝난 상태다. 누구인지는 화면에 표시하지 않는다.
      const id = await db.prepare('SELECT account FROM privacy_requests WHERE id=?').bind(text(body?.id)).first<string>('account')
      if (!id) return bad('요청을 찾을 수 없습니다.', 404)
      const found = await withdraw(env, id)
      await audit(env, req, '요청에 따른 서명 삭제', found ? '삭제함' : '기록 없음')
      return reply({ ok: true, found })
    }
    case 'withdraw-email': {
      // 졸업 등으로 학교 메일에 접속하지 못하는 사람의 철회를 대신 처리한다. 이메일은 기록하지 않는다.
      const email = parseEmail(body?.email)
      if (!email) return bad('학교 이메일 주소를 확인해 주세요.')
      const found = await withdraw(env, await accountId(env, email))
      await audit(env, req, '요청에 따른 서명 삭제', found ? '삭제함' : '기록 없음')
      return reply({ ok: true, found })
    }
  }
  return bad('알 수 없는 요청입니다.')
}
