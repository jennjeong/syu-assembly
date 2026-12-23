import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { start } from './harness.mjs'

let s
before(async () => { s = await start() })
after(() => s.stop())
const A = 'student.a@syuin.ac.kr'

test('정상 이메일 인증, 쿠키 속성, 일회성 사용', async () => {
  assert.equal((await s.requestCode(A)).status, 200)
  const mail = s.mails.at(-1), code = s.codeOf(A)
  assert.deepEqual(mail.to, [A])
  assert.doesNotMatch(mail.subject + mail.text, /탄핵|서명|투표/)
  const ok = await s.call('/api/auth', { body: { action: 'verify', email: A, code } })
  assert.equal(ok.status, 200)
  assert.match(ok.setCookie, /^__Host-syu_session=[0-9a-f]{64}; HttpOnly; Secure; SameSite=Lax; Path=\/; Max-Age=1800$/)
  assert.equal((await s.call('/api/sign', { cookie: ok.cookie })).json.login, true)
  assert.equal((await s.call('/api/auth', { body: { action: 'verify', email: A, code } })).status, 401, '재사용 차단')
  // 로그아웃하면 같은 쿠키를 다시 쓸 수 없다.
  await s.call('/api/auth', { cookie: ok.cookie, body: { action: 'logout' } })
  assert.equal((await s.call('/api/sign', { cookie: ok.cookie })).json.login, false)
})
test('허용하지 않은 이메일 차단', async () => {
  for (const email of ['a@gmail.com', 'a@syu.ac.kr', 'a@syuin.ac.kr.evil.com', 'a+b@syuin.ac.kr', 'a..b@syuin.ac.kr', 'a@evil.com,b@syuin.ac.kr', 'a\n@syuin.ac.kr', '', null, { a: 1 }])
    assert.equal((await s.requestCode(email)).status, 400, String(email))
})
test('동의하지 않으면 발송하지 않음', async () => {
  const n = s.mails.length
  for (const extra of [{ consent: false, transfer: true }, { consent: true }, { consent: 'true', transfer: true }])
    assert.equal((await s.call('/api/auth', { body: { action: 'request', email: 'noconsent@syuin.ac.kr', ...extra } })).status, 400)
  assert.equal(s.mails.length, n)
})
test('인증번호 만료', async () => {
  const email = 'expired@syuin.ac.kr'
  await s.requestCode(email)
  const left = await s.db.prepare('SELECT MAX(expires) e FROM login_codes').first('e') - Date.now()
  assert.ok(left > 290_000 && left <= 300_000, '유효시간 5분')
  await s.db.prepare('UPDATE login_codes SET expires=?').bind(Date.now() - 1).run()
  assert.equal((await s.call('/api/auth', { body: { action: 'verify', email, code: s.codeOf(email) } })).status, 401)
})
test('5회 오류 후 정답도 거부', async () => {
  const email = 'wrong@syuin.ac.kr'
  await s.requestCode(email)
  const code = s.codeOf(email), bad = code === '000000' ? '000001' : '000000'
  for (let i = 0; i < 5; i++) assert.equal((await s.call('/api/auth', { body: { action: 'verify', email, code: bad } })).status, 401)
  assert.equal((await s.call('/api/auth', { body: { action: 'verify', email, code } })).status, 401)
})
test('동시에 같은 인증번호를 보내도 한 번만 성공', async () => {
  const email = 'race@syuin.ac.kr'
  await s.requestCode(email)
  const code = s.codeOf(email)
  const all = await Promise.all(Array.from({ length: 8 }, () => s.call('/api/auth', { body: { action: 'verify', email, code } })))
  assert.equal(all.filter(r => r.status === 200).length, 1)
})
test('60초 재발송 대기와 시간당 5회 제한', async () => {
  const email = 'limit@syuin.ac.kr'
  assert.equal((await s.requestCode(email)).status, 200)
  assert.equal((await s.requestCode(email)).status, 429)
  // 1분 제한만 지난 것으로 만들어 시간당 제한을 확인한다.
  const pass = () => s.db.prepare('UPDATE request_limits SET expires=? WHERE expires<?').bind(Date.now() - 1, Date.now() + 60_001).run()
  for (let i = 0; i < 4; i++) { await pass(); assert.equal((await s.requestCode(email)).status, 200, `${i + 2}번째`) }
  await pass()
  assert.equal((await s.requestCode(email)).status, 429)
})
test('IP별 제한', async () => {
  const res = []
  for (let i = 0; i < 31; i++) res.push((await s.requestCode(`ip${i}@syuin.ac.kr`, { ip: '198.51.100.7' })).status)
  assert.deepEqual([res.slice(0, 30).every(v => v === 200), res[30]], [true, 429])
  assert.equal((await s.requestCode('otherip@syuin.ac.kr', { ip: '198.51.100.8' })).status, 200)
})
test('세션 만료', async () => {
  const cookie = await s.login('session@syuin.ac.kr', { ip: '198.51.100.9' })
  const left = await s.db.prepare('SELECT MAX(expires) e FROM login_sessions').first('e') - Date.now()
  assert.ok(left > 1_790_000 && left <= 1_800_000, '30분')
  await s.db.prepare('UPDATE login_sessions SET expires=?').bind(Date.now() - 1).run()
  assert.equal((await s.sign(cookie)).status, 401)
})
test('발송 실패 시 인증번호를 남기지 않고 오류만 집계', async () => {
  const before = await s.count('login_codes')
  s.control.mailStatus = 500
  assert.equal((await s.requestCode('mailfail@syuin.ac.kr', { ip: '198.51.100.10' })).status, 502)
  s.control.mailStatus = 200
  assert.equal(await s.count('login_codes'), before)
  const row = await s.db.prepare('SELECT * FROM mail_stats').first()
  assert.equal(row.failed, 1); assert.equal(row.error, 'HTTP 500')
})
test('DB에 이메일, IP, 인증번호, 세션 원문이 없음', async () => {
  const email = 'plain.text@syuin.ac.kr', cookie = await s.login(email, { ip: '203.0.113.77' })
  await s.requestCode('pending@syuin.ac.kr', { ip: '203.0.113.77' })
  let dump = ''
  for (const t of ['signatures', 'login_codes', 'login_sessions', 'request_limits', 'mail_stats', 'job_runs']) dump += JSON.stringify((await s.db.prepare('SELECT * FROM ' + t).all()).results)
  assert.doesNotMatch(dump, /@|syuin|203\.0\.113/)
  assert.ok(!dump.includes(cookie.split('=')[1]))
  assert.ok(!dump.includes(`"${s.codeOf('pending@syuin.ac.kr')}"`))
})
test('다른 출처·형식의 요청 차단', async () => {
  const body = { action: 'request', email: 'csrf@syuin.ac.kr', consent: true, transfer: true }
  for (const headers of [{ origin: 'https://evil.example' }, { origin: 'null' }, { 'x-syu': '' }, { 'content-type': 'text/plain' }])
    assert.equal((await s.call('/api/auth', { body, headers })).status, 403)
  for (const raw of ['{', '[]', 'null', '"x"', 'x'.repeat(9000)]) assert.equal((await s.call('/api/auth', { body: raw })).status, 400)
})
test('하루 전체 발송량 제한', async () => {
  const t = await start({ vars: { MAIL_DAILY_LIMIT: '5' } })
  try {
    // 5통 중 1통은 이미 서명한 사람의 철회용으로 남긴다.
    for (let i = 0; i < 4; i++) assert.equal((await t.requestCode(`d${i}@syuin.ac.kr`, { ip: '192.0.2.' + (10 + i) })).json.limited, undefined)
    assert.equal((await t.requestCode('d9@syuin.ac.kr', { ip: '192.0.2.99' })).json.limited, true)
    await new Promise(r => setTimeout(r, 300))
    assert.equal(t.mails.length, 4)
  } finally { await t.stop() }
})
test('운영 설정이 없거나 승인 전이면 인증을 열지 않음', async () => {
  for (const vars of [{ COLLECTION_ENABLED: 'false' }, { RESEND_API_KEY: '' }, { PRIVACY_EMAIL: '' }, { AUTH_SECRET: 'short' }]) {
    const t = await start({ vars })
    try {
      assert.equal((await t.call('/api/sign')).json.phase, 'setup', JSON.stringify(vars))
      assert.equal((await t.requestCode('x@syuin.ac.kr')).status, 503)
    } finally { await t.stop() }
  }
})
