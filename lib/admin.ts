import { DAY, MINUTE, allow, clientIp, digest, getCookie, newToken, readBody, reply, same, setCookie, text, validPost } from './security'
import { live } from './live'
import { POLL, POLLS } from './site'
import { getVote } from './vote'
import { getPolls, getSettings } from './state'
import { MAX_TICKETS, countTickets, createTickets, openGate } from './ticket'
import { openScreen } from './venue'
type Env = Cloudflare.Env
const COOKIE = '__Host-syu_admin', DEVICE = '__Host-syu_admin_device'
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
  return !!(env.AUTH_SECRET && env.AUTH_SECRET.length >= 32 && env.ADMIN_TOTP_SECRET)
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

/** 인증 앱 번호를 확인하고 재사용을 막는다. */
async function checkOtp(env: Env, value: unknown) {
  const code = text(value), step = Math.floor(Date.now() / 30_000)
  let used = 0
  for (const s of [step - 1, step, step + 1]) if (same(await totp(env.ADMIN_TOTP_SECRET!, s), code)) used = s
  return !!used && !!await env.DB.prepare('UPDATE settings SET totp=?1 WHERE id=1 AND totp<?1 RETURNING id').bind(used).first()
}

/**
 * 인증 앱 번호만으로 로그인한다. 번호가 6자리뿐이라 IP를 바꿔 가며 대입하지 못하게 전체 시도 횟수를 제한한다.
 * 남이 일부러 틀려 운영자까지 막는 일이 없도록, 로그인한 적이 있는 기기는 횟수를 따로 센다.
 */
async function login(req: Request, env: Env, body: Record<string, unknown> | null) {
  if (!configured(env)) return reply({ error: '관리자 계정이 설정되지 않았습니다.' }, 503)
  const device = await digest(env.AUTH_SECRET!, 'admin-device:' + env.ADMIN_TOTP_SECRET), known = same(getCookie(req, DEVICE), device)
  const allowed = known ? await allow(env, 'admin-known', 10, 15 * MINUTE)
    : await allow(env, 'admin-ip:' + clientIp(req), 5, 15 * MINUTE) && await allow(env, 'admin-otp', 10, 15 * MINUTE)
  if (!allowed) return reply({ error: '시도 횟수가 많습니다. 15분 후 다시 시도해 주세요.' }, 429)
  if (!await checkOtp(env, body?.code)) {
    await audit(env, null, '로그인 실패', known ? '로그인한 적이 있는 기기' : '처음 보는 기기')
    return reply({ error: '번호가 맞지 않거나 이미 사용한 번호입니다. 인증 앱에 새 번호가 나오면 다시 입력해 주세요.' }, 401)
  }
  const token = newToken()
  await env.DB.prepare('INSERT INTO admin_sessions(token,expires) VALUES(?,?)').bind(await digest(env.AUTH_SECRET!, 'admin:' + token), Date.now() + 30 * MINUTE).run()
  await audit(env, req, '로그인', known ? '' : '처음 보는 기기')
  const res = reply({ ok: true }, 200, setCookie(COOKIE, token, 1800, 'Strict'))
  res.headers.append('Set-Cookie', setCookie(DEVICE, device, 30 * DAY / 1000, 'Strict'))
  return res
}

export async function adminGet(req: Request, env: Env) {
  if (!await isAdmin(req, env)) return reply({ error: '로그인이 필요합니다.' }, 401)
  const db = env.DB, s = await getSettings(env)
  const [status, polls, tickets, jobs, docs, log] = await Promise.all([
    getVote(env), getPolls(env), countTickets(env),
    db.prepare('SELECT kind,at,ok,removed,detail FROM job_runs ORDER BY id DESC LIMIT 20').all(),
    db.prepare('SELECT kind,version,body,note,status,published FROM documents ORDER BY kind,version DESC').all(),
    db.prepare('SELECT at,action,detail,ip FROM audit_log ORDER BY id DESC LIMIT 50').all(),
  ])
  return reply({
    settings: s, environment: env.APP_ENV, tickets, polls: status.polls.map(p => ({ ...p, paused: polls.find(q => q.id === p.id)!.paused })),
    checks: {
      '운영자 수집 승인(COLLECTION_ENABLED)': env.COLLECTION_ENABLED === 'true', '개인정보 문의처(PRIVACY_EMAIL)': !!env.PRIVACY_EMAIL, '개인정보 보호책임자(PRIVACY_OFFICER)': !!env.PRIVACY_OFFICER,
      '작업 실패 알림(ALERT_EMAIL, RESEND_API_KEY, MAIL_FROM)': !!(env.ALERT_EMAIL && env.RESEND_API_KEY && env.MAIL_FROM), '처리방침 확정 게시': !!s.policy,
      ...Object.fromEntries(polls.map(p => [`${POLL[p.id]} 확정 게시`, !!p.doc])), '투표권 만들기': tickets.left + tickets.used > 0,
    },
    jobs: jobs.results, documents: docs.results, audit: log.results,
  })
}

export async function adminPost(req: Request, env: Env) {
  if (!validPost(req)) return reply({ error: '요청 출처를 확인해 주세요.' }, 403)
  const body = await readBody(req, 120_000), action = text(body?.action), db = env.DB, now = Date.now()
  if (action === 'login') return login(req, env, body)
  if (!await isAdmin(req, env)) return reply({ error: '로그인이 필요합니다.' }, 401)
  const done = async (name: string, detail = '') => { await audit(env, req, name, detail); return reply({ ok: true }) }
  // 기다리는 화면이 바로 바뀌도록 알린다. 전송에 실패해도 화면은 1분마다 다시 확인한다.
  const changed = async (name: string, detail = '') => { await live(env).send('{"changed":true}').catch(() => console.error('live push failed')); return done(name, detail) }
  const bad = (error: string, status = 400) => reply({ error }, status)
  const id = POLLS.find(p => p === body?.poll), poll = id && (await getPolls(env, now)).find(p => p.id === id), name = id ? POLL[id] : ''
  if (!poll && ['settings', 'begin', 'finish', 'pause', 'resume'].includes(action)) return bad('의안을 확인해 주세요.')

  switch (action) {
    case 'logout':
      await db.prepare('DELETE FROM admin_sessions WHERE token=?').bind(await sessionKey(req, env)).run()
      await audit(env, req, '로그아웃')
      return reply({ ok: true }, 200, setCookie(COOKIE, '', 0, 'Strict'))

    case 'goal': {
      const goal = Number(body?.goal)
      if (!Number.isInteger(goal) || goal < 1 || goal > 100_000) return bad('재학생 수를 확인해 주세요.')
      await db.prepare('UPDATE settings SET goal=? WHERE id=1').bind(goal).run()
      return done('재학생 수 변경', goal + '명')
    }
    case 'settings': {
      // 시각을 비우면(null) 관리자가 ‘투표 시작’과 ‘투표 종료’를 직접 누른다.
      const when = (v: unknown) => v == null ? null : Number(v), opens = when(body?.opens), closes = when(body?.closes)
      if ([opens, closes].some(t => t !== null && !(Number.isSafeInteger(t) && t > 0)) || (closes && (!opens || closes <= opens || closes - opens > 31 * DAY))) return bad('투표 시작과 종료 시각을 확인해 주세요.')
      if (closes && closes <= now) return bad('투표 종료는 지금보다 뒤여야 합니다.')
      // 한 표라도 들어오면 시작 시각을 고정하고, 끝난 투표는 다시 열지 못하게 한다.
      const row = await db.prepare(
        `UPDATE polls SET opens=?1,closes=?2 WHERE id=?4 AND ((SELECT SUM(votes) FROM ballot_counts WHERE poll=?4)=0 OR (opens IS ?1 AND (closes IS NULL OR closes>?3))) RETURNING id`).bind(opens, closes, now, id!).first()
      if (!row) return bad('투표한 사람이 있으면 시작 시각을 바꿀 수 없고, 끝난 투표는 다시 열 수 없습니다.', 409)
      return done('투표 시각 변경', `${name}, ${[opens, closes].map(t => t ? new Date(t).toISOString() : '직접').join(' ~ ')}`)
    }
    case 'begin': {
      if (poll!.phase !== 'before') return bad(poll!.phase === 'setup' ? '의안과 개인정보 처리방침을 먼저 확정 게시해 주세요.' : '이미 시작했거나 끝난 투표입니다.', 409)
      if (!(await countTickets(env)).used) return bad('아직 입장 QR로 투표권을 받은 사람이 없습니다.', 409)
      await db.prepare('UPDATE polls SET opens=?1,paused=0 WHERE id=?2 AND (opens IS NULL OR opens>?1)').bind(now - now % MINUTE, id!).run() // 설정 화면과 같은 분 단위
      return changed('투표 시작', name)
    }
    case 'finish': {
      const row = await db.prepare('UPDATE polls SET closes=?1 WHERE id=?2 AND opens<=?1 AND (closes IS NULL OR closes>?1) RETURNING id').bind(now, id!).first()
      return row ? changed('투표 종료', name) : bad('진행 중인 투표가 없습니다.', 409)
    }
    case 'tickets': {
      const count = Number(body?.count)
      if (!Number.isInteger(count) || count < 1 || count > MAX_TICKETS) return bad('만들 투표권 수를 확인해 주세요.')
      return await createTickets(env, count) ? done('투표권 만들기', count + '장') : bad(`투표권은 모두 ${MAX_TICKETS.toLocaleString('ko-KR')}장까지 만들 수 있습니다.`, 409)
    }
    case 'tickets-close': return done('남은 투표권 폐기', (await db.prepare(`DELETE FROM tickets WHERE status='ACTIVE'`).run()).meta.changes + '장')
    case 'tickets-reset': {
      // 연습이 끝난 뒤 처음부터 다시 만들 때 쓴다. 시작한 투표가 있으면 참여자의 투표권을 지우지 못한다.
      const row = await db.prepare(`DELETE FROM tickets WHERE NOT EXISTS(SELECT 1 FROM polls WHERE opens<=?) AND (SELECT SUM(votes) FROM ballot_counts)=0`).bind(now).run()
      return row.meta.changes ? done('투표권 모두 삭제', row.meta.changes + '장') : bad('삭제할 투표권이 없거나 이미 시작한 투표가 있습니다.', 409)
    }
    case 'gate': {
      const cookie = await openGate(env)
      await audit(env, req, '입장 QR 화면 열기')
      return reply({ ok: true }, 200, cookie)
    }
    case 'screen': {
      const cookie = await openScreen(env)
      await audit(env, req, '현장 코드 화면 열기')
      return reply({ ok: true }, 200, cookie)
    }
    case 'pause': await db.prepare('UPDATE polls SET paused=1 WHERE id=?').bind(id!).run(); return changed('투표 일시정지', name)
    case 'resume': await db.prepare('UPDATE polls SET paused=0 WHERE id=?').bind(id!).run(); return changed('투표 재개', name)

    case 'draft': {
      const kind = text(body?.kind), content = text(body?.body), note = text(body?.note)
      if (![...POLLS, 'notice', 'privacy'].includes(kind) || !content || content.length > 50_000 || !note || note.length > 200) return bad('본문과 변경 사유를 입력해 주세요.')
      await db.batch([
        db.prepare(`DELETE FROM documents WHERE kind=? AND status='draft'`).bind(kind),
        db.prepare(`INSERT INTO documents(kind,version,body,note,status,published) SELECT ?1,COALESCE(MAX(version),0)+1,?2,?3,'draft',0 FROM documents WHERE kind=?1`).bind(kind, content, note),
      ])
      return done('문서 초안 저장', kind)
    }
    case 'publish': {
      const kind = text(body?.kind)
      // 이미 투표한 사람이 있으면 안건을 바꾸지 못한다.
      const row = await db.prepare(
        `UPDATE documents SET status='published',published=?1 WHERE published=0 AND id=(SELECT id FROM documents WHERE kind=?2 ORDER BY version DESC LIMIT 1)
          AND COALESCE((SELECT SUM(votes) FROM ballot_counts WHERE poll=?2),0)=0 RETURNING version`).bind(now, kind).first<number>('version')
      if (!row) return bad(kind in POLL ? '게시할 초안이 없거나, 이미 투표한 사람이 있어 안건을 바꿀 수 없습니다.' : '게시할 초안이 없습니다.', 409)
      return done('문서 게시', `${kind} v${row}`)
    }
  }
  return bad('알 수 없는 요청입니다.')
}
