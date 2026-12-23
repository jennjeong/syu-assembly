import { waitUntil } from 'cloudflare:workers'
import { MINUTE, allow, clientIp, day, digest, getCookie, newToken, readBody, reply, setCookie, validPost } from './security'
import { canLogin, getSettings, phaseOf, votePhaseOf } from './state'
type Env = Cloudflare.Env
const COOKIE = '__Host-syu_session'

export function parseEmail(value: unknown) {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : ''
  return /^[a-z0-9][a-z0-9._-]{0,63}@syuin[.]ac[.]kr$/.test(email) && !email.includes('..') ? email : ''
}
export const accountId = (env: Env, email: string) => digest(env.AUTH_SECRET!, 'email:' + email)

function passcode() {
  let n
  do { n = crypto.getRandomValues(new Uint32Array(1))[0] } while (n >= 4_294_000_000)
  return (n % 1_000_000).toString().padStart(6, '0')
}
async function sessionKey(req: Request, env: Env) {
  const token = getCookie(req, COOKIE)
  return token && env.AUTH_SECRET ? digest(env.AUTH_SECRET, 'session:' + token) : ''
}
export async function account(req: Request, env: Env) {
  const key = await sessionKey(req, env)
  if (!key) return null
  return env.DB.prepare('SELECT account FROM login_sessions WHERE token=? AND expires>?').bind(key, Date.now()).first<string>('account')
}

/** 메일을 보내고 성공 여부만 집계한다. 수신자와 본문은 어디에도 기록하지 않는다. */
export async function sendMail(env: Env, to: string, subject: string, body: string) {
  const post = () => fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env.MAIL_FROM, to: [to], subject, text: body }),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null)
  let res = await post()
  // Resend는 계정 전체에서 초당 10건까지만 받는다. 투표 시작 때처럼 몰리면 잠시 뒤 다시 보낸다. 하루·월 한도 초과는 재시도하지 않는다.
  for (let i = 0; i < 4 && res?.status === 429; i++) {
    const error = await res.json<{ name?: string }>().catch(() => null)
    if (error?.name !== 'rate_limit_exceeded') break
    await new Promise(r => setTimeout(r, 1000 + Math.random() * 1500))
    res = await post()
  }
  const ok = !!res?.ok
  if (!res?.bodyUsed) await res?.body?.cancel()
  await env.DB.prepare(
    `INSERT INTO mail_stats(day,sent,failed,error) VALUES(?1,?2,?3,?4)
     ON CONFLICT(day) DO UPDATE SET sent=sent+?2, failed=failed+?3, error=CASE WHEN ?4='' THEN error ELSE ?4 END`,
  ).bind(day(), ok ? 1 : 0, ok ? 0 : 1, ok ? '' : res ? 'HTTP ' + res.status : '연결 실패').run()
  return ok
}

export async function auth(req: Request, env: Env) {
  if (!validPost(req)) return reply({ error: '요청 출처를 확인해 주세요.' }, 403)
  const body = await readBody(req), db = env.DB, now = Date.now()
  if (body?.action === 'logout') {
    await db.prepare('DELETE FROM login_sessions WHERE token=?').bind(await sessionKey(req, env)).run()
    return reply({ ok: true }, 200, setCookie(COOKIE, '', 0, 'Lax'))
  }
  const settings = await getSettings(env), voting = votePhaseOf(env, settings) === 'open'
  if (!voting && !canLogin(phaseOf(env, settings), settings)) return reply({ error: '지금은 학교 메일 인증을 받지 않습니다.' }, 503)
  const email = parseEmail(body?.email)
  if (!email) return reply({ error: '삼육대 학교 웹메일(@syuin.ac.kr)을 입력해 주세요.' }, 400)
  const id = await accountId(env, email), hash = (v: string) => digest(env.AUTH_SECRET!, v)

  if (body?.action === 'request') {
    if (body.consent !== true || body.transfer !== true) return reply({ error: '인증을 위한 개인정보 처리와 국외 이전에 동의해 주세요.' }, 400)
    // 앞 조건에서 걸리면 뒤 조건의 횟수를 쓰지 않는다.
    const limit = Number(env.MAIL_DAILY_LIMIT) || 90, reserve = Math.max(1, Math.floor(limit / 5))
    // 학교 와이파이처럼 여러 사람이 IP 하나를 함께 쓸 수 있어 하루 발송량에 맞춰 늘린다. 투표 때는 총회장에서 한꺼번에 몰리므로 더 늘린다.
    if (!await allow(env, 'network:' + clientIp(req), Math.max(30, Math.floor(limit / (voting ? 2 : 10))), 10 * MINUTE) || !await allow(env, 'cool:' + id, 1, MINUTE) || !await allow(env, 'hour:' + id, 5, 60 * MINUTE))
      return reply({ error: '발송 횟수 제한에 도달했습니다. 잠시 후 다시 시도해 주세요.' }, 429)
    // 한 곳에서 하루 발송량을 모두 쓰지 못하게 한다.
    if (!await allow(env, 'network-day:' + clientIp(req), Math.max(1, Math.floor(limit / 2)), 24 * 60 * MINUTE))
      return reply({ error: '이 네트워크에서 오늘 보낼 수 있는 인증 메일을 모두 사용했습니다. 다른 네트워크(모바일 데이터 등)를 이용하거나 내일 다시 시도해 주세요.' }, 429)
    const code = passcode(), proof = await hash('otp:' + id + ':' + code)
    const save = () => db.prepare('INSERT OR REPLACE INTO login_codes(account,proof,expires,attempts) VALUES(?,?,?,0)').bind(id, proof, now + 5 * MINUTE).run()
    // 메일만 보고 서명 참여 사실을 알 수 없도록 사이트 이름을 적지 않는다.
    const mail = () => sendMail(env, email, '학교 이메일 인증번호', `인증번호는 ${code}입니다. 5분 안에 입력하세요. 직접 요청하지 않았다면 이 메일을 무시하세요. 인증번호를 다른 사람에게 알려주지 마세요.`)
    if (!await allow(env, 'all:' + day(now), Math.max(1, limit - reserve), 24 * 60 * MINUTE)) {
      // 남겨 둔 발송량은 철회하거나 요청 결과를 볼 사람에게만 쓴다. 서명 여부가 드러나지 않도록
      // 누구에게나 같은 응답을 먼저 보내고, 확인과 발송은 응답 뒤에 처리한다.
      waitUntil((async () => {
        const known = await db.prepare('SELECT 1 FROM signatures WHERE account=?1 UNION SELECT 1 FROM privacy_requests WHERE account=?1').bind(id).first()
        if (!known || !await allow(env, 'reserve:' + day(now), reserve, 24 * 60 * MINUTE)) return
        await save(); await mail()
      })().catch(() => console.error('reserved mail failed')))
      return reply({ ok: true, limited: true })
    }
    await save()
    if (!await mail()) {
      await db.prepare('DELETE FROM login_codes WHERE account=? AND proof=?').bind(id, proof).run()
      return reply({ error: '인증 메일을 발송하지 못했습니다. 1분 후 다시 시도해 주세요.' }, 502)
    }
    return reply({ ok: true })
  }

  if (body?.action !== 'verify' || typeof body.code !== 'string' || !/^\d{6}$/.test(body.code)) return reply({ error: '인증번호 6자리를 입력해 주세요.' }, 400)
  if (!await allow(env, 'verify:' + clientIp(req), voting ? 1500 : 300, 10 * MINUTE)) return reply({ error: '시도 횟수가 많습니다. 잠시 후 다시 시도해 주세요.' }, 429)
  const proof = await hash('otp:' + id + ':' + body.code)
  // 한 트랜잭션에서 오답 횟수를 올리고, 정답이면 즉시 삭제해 한 번만 쓰이게 한다.
  const [, result] = await db.batch([
    db.prepare('UPDATE login_codes SET attempts=attempts+1 WHERE account=? AND proof<>? AND attempts<5').bind(id, proof),
    db.prepare('DELETE FROM login_codes WHERE account=? AND proof=? AND expires>? AND attempts<5 RETURNING account').bind(id, proof, now),
  ])
  if (!result.results.length) return reply({ error: '번호가 다르거나 만료되었습니다. 5회 오류 시 새 번호가 필요합니다.' }, 401)
  const token = newToken()
  await db.prepare('INSERT INTO login_sessions(token,account,expires) VALUES(?,?,?)').bind(await hash('session:' + token), id, now + 30 * MINUTE).run()
  return reply({ ok: true }, 200, setCookie(COOKIE, token, 1800, 'Lax'))
}
