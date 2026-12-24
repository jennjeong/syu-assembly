type Env = Cloudflare.Env
export const MINUTE = 60_000
export const HOUR = 60 * MINUTE
export const DAY = 24 * HOUR
const encoder = new TextEncoder()
const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), v => v.toString(16).padStart(2, '0')).join('')

export async function digest(secret: string, value: string) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return hex(await crypto.subtle.sign('HMAC', key, encoder.encode(value)))
}
export async function sha256(value: string) {
  return hex(await crypto.subtle.digest('SHA-256', encoder.encode(value)))
}
/** 길이가 같은 두 다이제스트를 일정한 시간에 비교한다. */
export function same(a: string, b: string) {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}
export function newToken() {
  return hex(crypto.getRandomValues(new Uint8Array(32)).buffer)
}
/** 통계용 날짜(한국 시간). */
export function day(now = Date.now()) {
  return new Date(now + 9 * 60 * MINUTE).toISOString().slice(0, 10)
}
export function reply(data: object, status = 200, cookie?: string) {
  const headers = new Headers({ 'Cache-Control': 'private, no-store' })
  if (cookie) headers.set('Set-Cookie', cookie)
  return Response.json(data, { status, headers })
}
export function setCookie(name: string, token: string, seconds: number, sameSite: 'Lax' | 'Strict') {
  return `${name}=${token}; HttpOnly; Secure; SameSite=${sameSite}; Path=/; Max-Age=${token ? seconds : 0}`
}
export function getCookie(req: Request, name: string) {
  const token = req.headers.get('cookie')?.split(/;\s*/).find(v => v.startsWith(name + '='))?.slice(name.length + 1)
  return token && /^[0-9a-f]{64}$/.test(token) ? token : ''
}
/** CSRF 방어: 같은 출처의 JSON 요청이고 사용자 정의 헤더가 있어야 한다. */
export function validPost(req: Request) {
  return req.headers.get('x-syu') === '1'
    && !!req.headers.get('content-type')?.startsWith('application/json')
    && req.headers.get('origin') === new URL(req.url).origin
}
export async function readBody(req: Request, max = 8_000): Promise<Record<string, unknown> | null> {
  if (Number(req.headers.get('content-length') ?? 0) > max) return null
  try {
    const text = await req.text()
    if (text.length > max) return null
    const data: unknown = JSON.parse(text)
    return data && typeof data === 'object' && !Array.isArray(data) ? data as Record<string, unknown> : null
  } catch { return null }
}
export function text(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}
export function clientIp(req: Request) {
  return req.headers.get('cf-connecting-ip') || 'unknown'
}
/** 고정 구간 요청 제한. 식별자는 HMAC으로 바꿔 저장한다. rough를 켜면 만료 시각을 정각에 맞춰 요청한 시각을 알 수 없게 한다. */
export async function allow(env: Env, key: string, max: number, ms: number, rough = false) {
  const now = Date.now(), until = rough ? (Math.floor(now / ms) + 1) * ms : now + ms
  const hits = await env.DB.prepare(
    `INSERT INTO request_limits(bucket,hits,expires) VALUES(?1,1,?2)
     ON CONFLICT(bucket) DO UPDATE SET
       hits=CASE WHEN expires<=?3 THEN 1 ELSE hits+1 END,
       expires=CASE WHEN expires<=?3 THEN ?2 ELSE expires END
     RETURNING hits`,
  ).bind(await digest(env.AUTH_SECRET!, 'limit:' + key), until, now).first<number>('hits')
  return !!hits && hits <= max
}
