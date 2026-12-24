import { waitUntil } from 'cloudflare:workers'
import { ENTRY, TICKET, clean, random } from './code'
import { live } from './live'
import { HOUR, MINUTE, digest, getCookie, newToken, readBody, reply, setCookie, validPost } from './security'
import { getSettings, ready } from './state'
type Env = Cloudflare.Env
const COOKIE = '__Host-syu_gate'
/** 만들어 둘 수 있는 투표권 수. 재학생 수보다 넉넉하다. */
export const MAX_TICKETS = 10_000

const ticketKey = (env: Env, ticket: string) => digest(env.AUTH_SECRET!, 'ticket:' + ticket)

/** 발급 시각으로 사람을 짐작하지 못하도록 총회 전에 한꺼번에 만든다. 만든 시각과 순서는 저장하지 않는다. */
export async function createTickets(env: Env, count: number) {
  const codes = Array.from({ length: count }, () => random(ENTRY))
  const row = await env.DB.prepare(`INSERT INTO tickets(code,status,held) SELECT value,'ACTIVE',0 FROM json_each(?1) WHERE (SELECT COUNT(*) FROM tickets)+?2<=?3`).bind(JSON.stringify(codes), count, MAX_TICKETS).run()
  return row.meta.changes > 0
}
export async function countTickets(env: Env) {
  const rows = (await env.DB.prepare('SELECT status,COUNT(*) n FROM tickets GROUP BY status').all<{ status: string; n: number }>()).results
  const of = (s: string) => rows.find(r => r.status === s)?.n ?? 0
  return { left: of('ACTIVE'), used: of('USED') }
}

/** 투표권이 맞으면 DB에 저장한 값을, 아니면 null을 돌려준다. */
export async function findTicket(env: Env, value: unknown) {
  const ticket = clean(value, TICKET)
  if (!ticket || !env.AUTH_SECRET) return null
  return env.DB.prepare(`SELECT code FROM tickets WHERE code=? AND status='USED'`).bind(await ticketKey(env, ticket)).first<string>('code')
}

export async function ticket(req: Request, env: Env) {
  if (!validPost(req)) return reply({ error: '요청 출처를 확인해 주세요.' }, 403)
  const body = await readBody(req)
  if (body?.action === 'check') {
    const key = await findTicket(env, body.ticket)
    if (!key) return reply({ error: '투표권을 찾을 수 없습니다. 복구 코드를 다시 확인해 주세요.' }, 404)
    const voted = await env.DB.prepare('SELECT poll FROM ticket_votes WHERE ticket=?').bind(key).all<{ poll: string }>()
    return reply({ ok: true, voted: voted.results.map(r => r.poll) })
  }
  if (body?.action !== 'claim') return reply({ error: '알 수 없는 요청입니다.' }, 400)
  const entry = clean(body.entry, ENTRY), mine = clean(body.ticket, TICKET)
  if (!entry || !mine) return reply({ error: '입장 코드를 확인해 주세요.' }, 400)
  if (!ready(env) || !(await getSettings(env)).policy) return reply({ error: '아직 투표권을 나눠 주지 않습니다.' }, 503)
  /*
   * 투표권은 휴대전화가 만들어 보낸다. QR을 곁에서 찍은 사람이 투표권까지 알 수 없고, 응답을 받지 못해도 같은 값으로 다시 요청할 수 있다.
   * 한 문장에서 코드를 투표권으로 바꿔치기하므로 동시에 찍어도 한 명만 받고, 어느 QR이 누구에게 갔는지도 남지 않는다.
   */
  const key = await ticketKey(env, mine)
  const won = await env.DB.prepare(`UPDATE OR IGNORE tickets SET code=?2,status='USED',held=0 WHERE code=?1 AND status='ACTIVE' RETURNING code`).bind(entry, key).first()
  if (won) waitUntil(live(env, 'gate').send(JSON.stringify({ used: entry })).catch(() => console.error('gate push failed')))
  else if (!await findTicket(env, mine)) return reply({ error: '이미 사용한 QR입니다. 담당자에게 새 QR을 보여 달라고 해 주세요.' }, 409)
  return reply({ ok: true })
}

const gateKey = (env: Env, token: string) => digest(env.AUTH_SECRET!, 'gate:' + token)
/** 입장 담당자 화면 전용 쿠키. 입장 QR만 볼 수 있고 관리자 기능에는 쓸 수 없다. */
export async function openGate(env: Env) {
  const token = newToken()
  await env.DB.prepare('INSERT INTO admin_sessions(token,expires) VALUES(?,?)').bind(await gateKey(env, token), Date.now() + 12 * HOUR).run()
  return setCookie(COOKIE, token, 12 * 3600, 'Strict')
}
export async function gateOk(req: Request, env: Env) {
  const token = getCookie(req, COOKIE)
  return !!token && !!env.AUTH_SECRET && !!await env.DB.prepare('SELECT 1 FROM admin_sessions WHERE token=? AND expires>?').bind(await gateKey(env, token), Date.now()).first()
}
/** 화면에 띄울 입장 QR. 지금 띄운 코드가 남아 있으면 그대로, 누가 썼으면 새 코드를 준다. 여러 담당자가 같은 코드를 띄우지 않도록 2분씩 맡아 둔다. */
export async function gate(req: Request, env: Env) {
  if (!validPost(req)) return reply({ error: '요청 출처를 확인해 주세요.' }, 403)
  if (!await gateOk(req, env)) return reply({ error: '관리자 화면에서 ‘입장 QR 화면 열기’를 다시 눌러 주세요.' }, 401)
  const now = Date.now(), until = now + 2 * MINUTE, body = await readBody(req), current = clean(body?.entry, ENTRY)
  const take = (where: string, ...values: (string | number)[]) => env.DB.prepare(`UPDATE tickets SET held=?1 WHERE status='ACTIVE' AND ${where} RETURNING code`).bind(until, ...values).first<string>('code')
  const entry = (current && await take('code=?2', current)) || await take(`code=(SELECT code FROM tickets WHERE status='ACTIVE' AND held<=?2 LIMIT 1)`, now)
  // 장수를 세려면 투표권을 모두 읽어야 하므로 화면이 1분에 한 번만 요청한다.
  return reply({ entry: entry || null, ...(body?.count === true && await countTickets(env)) })
}
