// 빌드된 Worker를 로컬 workerd와 D1에서 실행한다. 외부 메일 발송은 가로채며 실제 네트워크로 나가지 않는다.
import { readFileSync, readdirSync } from 'node:fs'
import { createHmac } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { ENTRY, TICKET, random } from '../lib/code.ts'
import { Miniflare, Response, convertV4MiniflareOptions } from 'miniflare'

const root = fileURLToPath(new URL('../', import.meta.url))
export const DAY = 86_400_000
const TOTP_SECRET = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP'
const SECRETS = {
  AUTH_SECRET: 'local-test-secret-local-test-secret-0000', RESEND_API_KEY: 're_test', MAIL_FROM: '인증 <auth@example.test>', PRIVACY_EMAIL: 'privacy@example.test', PRIVACY_OFFICER: '가상 책임자', ALERT_EMAIL: 'alert@example.test',
  ADMIN_TOTP_SECRET: TOTP_SECRET,
}

export function totp(offset = 0) {
  const bits = [...TOTP_SECRET].map(c => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0')).join('')
  const key = Buffer.from(bits.match(/.{8}/g).map(b => parseInt(b, 2))), counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000) + offset))
  const mac = createHmac('sha1', key).update(counter).digest()
  return ((mac.readUInt32BE(mac[19] & 15) & 0x7fffffff) % 1_000_000).toString().padStart(6, '0')
}

/** 인증 앱 번호는 30초마다 바뀐다. 시험 도중에 바뀌지 않도록 남은 시간이 짧으면 다음 번호까지 기다린다. */
export const steady = async (ms = 2000) => { const left = 30_000 - Date.now() % 30_000; if (left < ms) await new Promise(r => setTimeout(r, left + 50)) }

export async function start({ vars = {}, open = true, port } = {}) {
  const mails = []
  const config = JSON.parse(readFileSync(root + 'dist/server/wrangler.json', 'utf8'))
  const files = readdirSync(root + 'dist/server', { recursive: true }).filter(f => f.endsWith('.js')).sort((a, b) => (b === 'index.js') - (a === 'index.js'))
  const modules = files.map(f => ({ type: 'ESModule', path: root + 'dist/server/' + f, contents: readFileSync(root + 'dist/server/' + f, 'utf8') }))
  const mf = new Miniflare(convertV4MiniflareOptions({
    port, modulesRoot: root + 'dist/server', modules,
    compatibilityDate: config.compatibility_date, compatibilityFlags: config.compatibility_flags, d1Databases: ['DB'],
    durableObjects: { LIVE: { className: 'Live', useSQLite: true } },
    assets: { directory: root + 'dist/client', binding: 'ASSETS', routerConfig: { has_user_worker: true } },
    bindings: { APP_ENV: 'test', COLLECTION_ENABLED: 'true', ...SECRETS, ...vars },
    async outboundService(req) {
      if (new URL(req.url).hostname !== 'api.resend.com') return new Response('blocked', { status: 599 })
      mails.push(await req.json())
      return Response.json({ id: 'test' })
    },
  }))
  const db = await mf.getD1Database('DB')
  for (const file of readdirSync(root + 'drizzle').filter(f => f.endsWith('.sql')).sort())
    for (const sql of readFileSync(root + 'drizzle/' + file, 'utf8').split('--> statement-breakpoint')) await db.prepare(sql.trim()).run()
  const now = Math.floor(Date.now() / 60_000) * 60_000 // 관리자 입력란처럼 분 단위
  if (open) {
    await db.prepare('UPDATE polls SET opens=?,closes=?,paused=0').bind(now - DAY, now + DAY).run()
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
  const poll = (id, fields) => db.prepare(`UPDATE polls SET ${Object.keys(fields).map(k => k + '=?').join(',')} WHERE id=?`).bind(...Object.values(fields), id).run()
  /** 입장 QR 코드를 하나 만든다. */
  const entry = async () => { const code = random(ENTRY); await db.prepare(`INSERT INTO tickets VALUES(?,'ACTIVE',0)`).bind(code).run(); return code }
  const claim = (entry, ticket, opts) => call('/api/ticket', { ...opts, body: { action: 'claim', entry, ticket } })
  /** 입장 QR을 찍어 투표권을 받는다. */
  const enter = async opts => { const ticket = random(TICKET), r = await claim(await entry(), ticket, opts); if (r.status !== 200) throw Error('claim failed: ' + r.text); return ticket }
  const venue = (offset = 0) => (parseInt(createHmac('sha256', SECRETS.AUTH_SECRET).update('venue:' + (Math.floor(Date.now() / 60_000) + offset)).digest('hex').slice(0, 12), 16) % 100_000).toString().padStart(5, '0')
  const cast = (ticket, choice, extra, opts) => call('/api/vote', { ...opts, body: { ticket, poll: 'ballot', venue: venue(), near: true, choice, student: true, agree: true, sensitive: true, transfer: true, doc: extra?.poll === 'first' ? 1 : 3, privacy: 6, ...extra } })
  const admin = async (offset = 0) => (await steady(), await call('/api/admin', { body: { action: 'login', code: totp(offset) } })).cookie
  const cron = async time => { const w = await mf.getWorker(); await w.scheduled({ scheduledTime: new Date(time ?? Date.now()), cron: '*/10 * * * *' }) }
  const count = table => db.prepare(`SELECT COUNT(*) n FROM ${table}`).first('n')
  return { mf, db, mails, call, poll, entry, claim, enter, venue, cast, admin, cron, count, stop: () => mf.dispose() }
}
