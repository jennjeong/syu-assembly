import { MINUTE, digest, getCookie, newToken, reply, same, setCookie } from './security'
type Env = Cloudflare.Env
const COOKIE = '__Host-syu_screen', HOUR = 60 * MINUTE
/** 화면에서 사라진 뒤에도 2~3분 동안은 입력할 수 있게 앞의 두 코드까지 받는다. */
const GRACE = 2

const codeAt = async (env: Env, step: number) => (parseInt((await digest(env.AUTH_SECRET!, 'venue:' + step)).slice(0, 12), 16) % 100_000).toString().padStart(5, '0')

/** 학생총회 현장에 있는 사람만 투표하도록, 현장 화면에 1분마다 바뀌는 코드를 띄우고 투표할 때 입력받는다. 코드는 저장하지 않는다. */
export async function venueOk(env: Env, value: unknown, now = Date.now()) {
  const step = Math.floor(now / MINUTE)
  let ok = false
  for (let i = 0; i <= GRACE; i++) if (same(await codeAt(env, step - i), String(value ?? ''))) ok = true
  return ok
}

const key = (env: Env, token: string) => digest(env.AUTH_SECRET!, 'screen:' + token)
/** 현장 화면 전용 쿠키. 코드만 볼 수 있고 관리자 기능에는 쓸 수 없다. */
export async function openScreen(env: Env) {
  const token = newToken()
  await env.DB.prepare('INSERT INTO admin_sessions(token,expires) VALUES(?,?)').bind(await key(env, token), Date.now() + 12 * HOUR).run()
  return setCookie(COOKIE, token, 12 * 3600, 'Strict')
}
export async function getScreen(req: Request, env: Env) {
  const token = getCookie(req, COOKIE), now = Date.now()
  if (!token || !env.AUTH_SECRET || !await env.DB.prepare('SELECT 1 FROM admin_sessions WHERE token=? AND expires>?').bind(await key(env, token), now).first())
    return reply({ error: '관리자 화면에서 ‘현장 코드 화면 열기’를 다시 눌러 주세요.' }, 401)
  return reply({ code: await codeAt(env, Math.floor(now / MINUTE)), left: MINUTE - now % MINUTE })
}
