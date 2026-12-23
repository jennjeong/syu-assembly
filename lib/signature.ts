import { DAY, MINUTE, allow, day, readBody, reply, text, validPost } from './security'
import { account } from './school'
import { canLogin, getSettings, getTotal, phaseOf, purgeAt, votePhaseOf, type Phase, type VotePhase } from './state'
type Env = Cloudflare.Env
export type Status = {
  phase: Phase; canLogin: boolean; total: number; login: boolean; signed: number | null; contact: string | null
  opens: number | null; closes: number | null; latest: number | null; purgeAt: number | null; goal: number
  vote: { phase: VotePhase; opens: number | null; closes: number | null }
}
export const REQUEST_KINDS = ['열람', '정정', '삭제', '처리정지', '동의 철회', '기타']

export async function getStatus(req: Request, env: Env): Promise<Status> {
  const [id, total, s] = await Promise.all([account(req, env), getTotal(env), getSettings(env)])
  const signed = id ? await env.DB.prepare('SELECT signed FROM signatures WHERE account=?').bind(id).first<number>('signed') : null
  const phase = phaseOf(env, s)
  return { phase, canLogin: canLogin(phase, s), total, login: !!id, signed, contact: env.PRIVACY_EMAIL || null, opens: s.opens, closes: s.closes, latest: s.latest, purgeAt: purgeAt(s), goal: s.goal, vote: { phase: votePhaseOf(env, s), opens: s.voteOpens, closes: s.voteCloses } }
}

/** 서명 삭제와 철회 집계를 한 트랜잭션으로 처리한다. 권리 행사 요청과 결과는 남긴다. */
export async function withdraw(env: Env, id: string) {
  const result = await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO daily_stats(day,signed,withdrawn) SELECT ?1,0,1 WHERE EXISTS(SELECT 1 FROM signatures WHERE account=?2)
       ON CONFLICT(day) DO UPDATE SET withdrawn=withdrawn+1`).bind(day(), id),
    env.DB.prepare('DELETE FROM signatures WHERE account=? RETURNING account').bind(id),
  ])
  return result[1].results.length > 0
}

export async function sign(req: Request, env: Env) {
  if (!validPost(req)) return reply({ error: '요청 출처를 확인해 주세요.' }, 403)
  const id = await account(req, env)
  if (!id) return reply({ error: '로그인이 만료되었습니다. 학교 이메일로 다시 인증해 주세요.', login: false }, 401)
  const body = await readBody(req)
  if (!await allow(env, 'sign:' + id, 20, 60 * MINUTE)) return reply({ error: '요청이 많습니다. 잠시 후 다시 시도해 주세요.' }, 429)
  // 서명 상태와 관계없이 철회할 수 있다.
  if (body?.action === 'withdraw') {
    await withdraw(env, id)
    return reply({ ok: true })
  }
  const name = text(body?.name), studentNo = text(body?.studentNo)
  if (!name || name.length > 50 || !/^\d{6,12}$/.test(studentNo)) return reply({ error: '이름과 학번(숫자)을 확인해 주세요.' }, 400)
  if (body?.action === 'correct') {
    const row = await env.DB.prepare(
      // 수정 시각을 남겨, 백업을 복원했을 때 고치기 전 내용이 되살아났는지 알 수 있게 한다(scripts/restore-guard.mjs).
      `UPDATE signatures SET name=?1, studentNo=?2,
        consentVersion=CASE WHEN instr(consentVersion,'/edited-')>0 THEN substr(consentVersion,1,instr(consentVersion,'/edited-')-1) ELSE consentVersion END||'/edited-'||?4
       WHERE account=?3 RETURNING account`).bind(name, studentNo, id, new Date().toISOString()).first()
    return row ? reply({ ok: true }) : reply({ error: '서명 기록이 없습니다.' }, 404)
  }
  if (body?.action !== 'sign' || body.student !== true || body.agree !== true || body.sensitive !== true || body.transfer !== true)
    return reply({ error: '필수 동의 항목을 모두 확인해 주세요.' }, 400)
  const s = await getSettings(env)
  if (phaseOf(env, s) !== 'open') return reply({ error: '지금은 서명을 받지 않습니다.' }, 403)

  const now = Date.now(), statement = Number(body.statement) || 0, privacy = Number(body.privacy) || 0, until = Number(body.until) || 0
  // 서명 상태, 화면에서 본 문서 버전과 보유 기한, 중복 여부를 삽입 시점에 다시 확인한다.
  const guard = `EXISTS(SELECT 1 FROM settings WHERE id=1 AND paused=0 AND purged IS NULL AND opens<=?1 AND closes>?1 AND COALESCE(latest,closes)+retention*${DAY}<=?5)
    AND ?2=(SELECT MAX(version) FROM documents WHERE kind='statement' AND status='published')
    AND ?3=(SELECT MAX(version) FROM documents WHERE kind='privacy' AND status='published')
    AND NOT EXISTS(SELECT 1 FROM signatures WHERE account=?4)`
  const [, inserted] = await env.DB.batch([
    env.DB.prepare(`INSERT INTO daily_stats(day,signed,withdrawn) SELECT ?6,1,0 WHERE ${guard} ON CONFLICT(day) DO UPDATE SET signed=signed+1`)
      .bind(now, statement, privacy, id, until, day(now)),
    env.DB.prepare(`INSERT INTO signatures(account,name,studentNo,signed,consentVersion) SELECT ?4,?6,?7,?1,?8 WHERE ${guard} RETURNING account`)
      .bind(now, statement, privacy, id, until, name, studentNo, `statement-${statement}/privacy-${privacy}/sensitive/transfer/until-${day(purgeAt(s)!)}`),
  ])
  if (inserted.results.length) return reply({ ok: true })
  if (await env.DB.prepare('SELECT 1 FROM signatures WHERE account=?').bind(id).first()) return reply({ error: '이미 참여한 계정입니다.' }, 409)
  return reply({ error: '안내 문구, 처리방침, 보유 기간이 변경되었거나 접수가 멈췄습니다. 새로고침 후 다시 확인해 주세요.' }, 409)
}

/** 본인 정보 열람과 권리 행사 요청. */
export async function me(req: Request, env: Env) {
  const post = req.method === 'POST'
  if (post && !validPost(req)) return reply({ error: '요청 출처를 확인해 주세요.' }, 403)
  const id = await account(req, env)
  if (!id) return reply({ error: '로그인이 만료되었습니다. 학교 이메일로 다시 인증해 주세요.', login: false }, 401)
  if (post) {
    const body = await readBody(req), kind = text(body?.kind), message = text(body?.message)
    if (!REQUEST_KINDS.includes(kind) || message.length > 500) return reply({ error: '요청 내용을 확인해 주세요.' }, 400)
    if (!await allow(env, 'rights:' + id, 5, 24 * 60 * MINUTE)) return reply({ error: '하루에 다섯 번까지 요청할 수 있습니다.' }, 429)
    await env.DB.prepare(`INSERT INTO privacy_requests(id,account,kind,message,reply,created) VALUES(?,?,?,?,'',?)`)
      .bind(crypto.randomUUID(), id, kind, message, Date.now()).run()
    return reply({ ok: true })
  }
  const [record, requests] = await Promise.all([
    env.DB.prepare('SELECT name,studentNo,signed,consentVersion FROM signatures WHERE account=?').bind(id).first(),
    env.DB.prepare('SELECT id,kind,message,reply,created,handled FROM privacy_requests WHERE account=? ORDER BY created DESC').bind(id).all(),
  ])
  return reply({ record, requests: requests.results })
}
