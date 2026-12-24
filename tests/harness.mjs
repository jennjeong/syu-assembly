// 빌드된 Worker를 로컬 workerd와 D1에서 실행한다. 외부 메일 발송은 가로채며 실제 네트워크로 나가지 않는다.
import { readFileSync, readdirSync } from 'node:fs'
import { createHash, createHmac } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { Miniflare, Response, convertV4MiniflareOptions } from 'miniflare'

const root = fileURLToPath(new URL('../', import.meta.url))
export const DAY = 86_400_000
const TOTP_SECRET = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP'
export const ADMIN = { username: 'operator', password: 'local-test-only-password' }
const SECRETS = {
  AUTH_SECRET: 'local-test-secret-local-test-secret-0000', RESEND_API_KEY: 're_test', MAIL_FROM: '인증 <auth@example.test>', PRIVACY_EMAIL: 'privacy@example.test', PRIVACY_OFFICER: '가상 책임자', ALERT_EMAIL: 'alert@example.test',
  ADMIN_USERNAME: ADMIN.username, ADMIN_PASSWORD_HASH: createHash('sha256').update('syu-admin:' + ADMIN.password).digest('hex'), ADMIN_TOTP_SECRET: TOTP_SECRET,
}

export function totp(offset = 0) {
  const bits = [...TOTP_SECRET].map(c => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0')).join('')
  const key = Buffer.from(bits.match(/.{8}/g).map(b => parseInt(b, 2))), counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000) + offset))
  const mac = createHmac('sha1', key).update(counter).digest()
  return ((mac.readUInt32BE(mac[19] & 15) & 0x7fffffff) % 1_000_000).toString().padStart(6, '0')
}

export async function start({ vars = {}, open = true, port } = {}) {
  const mails = [], control = { mailStatus: 200 }
  const config = JSON.parse(readFileSync(root + 'dist/server/wrangler.json', 'utf8'))
  const files = readdirSync(root + 'dist/server', { recursive: true }).filter(f => f.endsWith('.js')).sort((a, b) => (b === 'index.js') - (a === 'index.js'))
  const modules = files.map(f => ({ type: 'ESModule', path: root + 'dist/server/' + f, contents: readFileSync(root + 'dist/server/' + f, 'utf8') }))
  const mf = new Miniflare(convertV4MiniflareOptions({
    port, modulesRoot: root + 'dist/server', modules,
    compatibilityDate: config.compatibility_date, compatibilityFlags: config.compatibility_flags, d1Databases: ['DB'],
    durableObjects: { LIVE: { className: 'Live', useSQLite: true } },
    assets: { directory: root + 'dist/client', binding: 'ASSETS', routerConfig: { has_user_worker: true } },
    bindings: { APP_ENV: 'test', COLLECTION_ENABLED: 'true', MAIL_DAILY_LIMIT: '90', ...SECRETS, ...vars },
    async outboundService(req) {
      if (new URL(req.url).hostname !== 'api.resend.com') return new Response('blocked', { status: 599 })
      const fail = control.fail?.shift()
      if (fail) return Response.json({ name: fail.name }, { status: fail.status })
      if (control.mailStatus !== 200) return new Response('{}', { status: control.mailStatus })
      mails.push(await req.json())
      return Response.json({ id: 'test' })
    },
  }))
  const db = await mf.getD1Database('DB')
  for (const file of readdirSync(root + 'drizzle').filter(f => f.endsWith('.sql')).sort())
    for (const sql of readFileSync(root + 'drizzle/' + file, 'utf8').split('--> statement-breakpoint')) await db.prepare(sql.trim()).run()
  const now = Math.floor(Date.now() / 60_000) * 60_000 // 관리자 입력란처럼 분 단위
  if (open) {
    await db.prepare('UPDATE settings SET voteOpens=?,voteCloses=?,paused=0').bind(now - DAY, now + DAY).run()
    await db.prepare('UPDATE documents SET published=?').bind(now - DAY).run()
  }
  const call = async (path, { method, body, cookie, ip = '192.0.2.1', headers = {} } = {}) => {
    const res = await mf.dispatchFetch('http://localhost' + path, {
      method: method ?? (body === undefined ? 'GET' : 'POST'), redirect: 'manual',
      headers: { ...(body === undefined ? {} : { 'content-type': 'application/json', 'x-syu': '1', origin: 'http://localhost' }), ...(cookie ? { cookie } : {}), 'cf-connecting-ip': ip, ...headers },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    })
    const text = await res.text()
    let json = null
    try { json = JSON.parse(text) } catch {}
    return { status: res.status, headers: res.headers, text, json, cookie: res.headers.get('set-cookie')?.split(';')[0], setCookie: res.headers.get('set-cookie') }
  }
  const requestCode = (email, opts) => call('/api/auth', { ...opts, body: { action: 'request', email, consent: true, transfer: true } })
  const codeOf = email => mails.findLast(m => m.to[0] === email)?.text.match(/\d{6}/)[0]
  const login = async (email, opts) => {
    const sent = await requestCode(email, opts)
    if (sent.status !== 200) throw Error('code request failed: ' + sent.text)
    return (await call('/api/auth', { ...opts, body: { action: 'verify', email, code: codeOf(email) } })).cookie
  }
  const venue = (offset = 0) => (parseInt(createHmac('sha256', SECRETS.AUTH_SECRET).update('venue:' + (Math.floor(Date.now() / 60_000) + offset)).digest('hex').slice(0, 12), 16) % 100_000).toString().padStart(5, '0')
  const cast = (cookie, choice, extra) => call('/api/vote', { cookie, body: { venue: venue(), choice, student: true, agree: true, sensitive: true, transfer: true, ballot: 2, privacy: 5, ...extra } })
  const admin = async (offset = 0) => (await call('/api/admin', { body: { action: 'login', ...ADMIN, code: totp(offset) } })).cookie
  const cron = async time => { const w = await mf.getWorker(); await w.scheduled({ scheduledTime: new Date(time ?? Date.now()), cron: '*/10 * * * *' }) }
  const count = table => db.prepare(`SELECT COUNT(*) n FROM ${table}`).first('n')
  return { mf, db, mails, control, call, requestCode, codeOf, login, venue, cast, admin, cron, count, stop: () => mf.dispose() }
}
