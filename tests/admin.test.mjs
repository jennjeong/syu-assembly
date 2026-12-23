import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { ADMIN, DAY, start, totp } from './harness.mjs'

let s, cookie
const post = (body, c = cookie) => s.call('/api/admin', { cookie: c, body })
before(async () => { s = await start() })
after(() => s.stop())

test('관리자 인증: 비밀번호, OTP, 재사용, 권한 분리', async () => {
  const login = (o, ip) => s.call('/api/admin', { ip, body: { action: 'login', ...ADMIN, code: totp(), ...o } })
  assert.equal((await login({ password: 'x' }, '192.0.2.10')).status, 401)
  assert.equal((await login({ username: 'x' }, '192.0.2.10')).status, 401)
  assert.equal((await login({ code: '' }, '192.0.2.10')).status, 401)
  const code = totp(), ok = await login({ code }, '192.0.2.10')
  assert.equal(ok.status, 200)
  assert.match(ok.setCookie, /^__Host-syu_admin=[0-9a-f]{64}; HttpOnly; Secure; SameSite=Strict; Path=\/; Max-Age=1800$/)
  cookie = ok.cookie
  assert.equal((await login({ code }, '192.0.2.10')).status, 401, 'OTP 재사용 차단')
  assert.equal((await s.call('/api/admin', { cookie })).status, 200)
  const student = await s.login('student@syuin.ac.kr')
  for (const c of [null, student, student.replace('syu_session', 'syu_admin')]) {
    assert.equal((await s.call('/api/admin', { cookie: c })).status, 401)
    for (const action of ['settings', 'pause', 'resume', 'draft', 'publish']) assert.equal((await post({ action }, c)).status, 401, action)
  }
  let last
  for (let i = 0; i < 11; i++) last = await login({ password: 'x' }, '192.0.2.99')
  assert.equal(last.status, 429)
})
test('화면 코드에 관리자 비밀정보가 없음', async () => {
  const { text } = await s.call('/admin')
  for (const v of ['ADMIN_PASSWORD_HASH', ADMIN.password, 'JBSWY3DP']) assert.ok(!text.includes(v))
})
test('처리방침 버전 게시와 이력, HTML 이스케이프', async () => {
  await post({ action: 'draft', kind: 'privacy', body: '# 새 방침\n\n<img src=x onerror=alert(1)></script><script>alert(2)</script> {{contact}}', note: '시험 변경' })
  assert.ok(!(await s.call('/privacy')).text.includes('새 방침'), '초안은 비공개')
  assert.equal((await post({ action: 'publish', kind: 'privacy' })).status, 200)
  const page = (await s.call('/privacy')).text
  assert.match(page, /새 방침/); assert.match(page, /privacy@example\.test/); assert.ok(!page.includes('</script><script>alert'))
  assert.ok(!page.replace(/<script\b[\s\S]*?<\/script>/g, '').includes('<img'))
  assert.match((await s.call('/privacy?v=4')).text, /이전 버전/)
  assert.equal((await post({ action: 'publish', kind: 'privacy' })).status, 409)
})
test('일시정지와 재개', async () => {
  await post({ action: 'pause' })
  assert.equal((await s.call('/api/vote')).json.phase, 'paused')
  await post({ action: 'resume' })
  assert.equal((await s.call('/api/vote')).json.phase, 'open')
})
test('감사 기록에 로그인 실패를 남기되 방문자의 IP와 이메일은 남기지 않음', async () => {
  await s.call('/api/admin', { ip: '203.0.113.200', body: { action: 'login', username: 'x', password: 'x', code: '000000' } })
  const log = JSON.stringify((await s.db.prepare('SELECT * FROM audit_log').all()).results)
  assert.match(log, /로그인 실패/); assert.doesNotMatch(log, /@|203\.0\.113\.200/)
})
test('자동 정리: 만료된 인증번호, 세션, 요청 제한 기록만 삭제', async () => {
  const now = Date.now()
  await s.login('live@syuin.ac.kr'); await s.requestCode('stale@syuin.ac.kr')
  await s.cron(now); assert.equal(await s.count('login_codes'), 1, '유효한 데이터는 유지')
  await s.cron(now + 6 * 60_000); assert.equal(await s.count('login_codes'), 0); assert.ok(await s.count('login_sessions') > 0)
  await s.cron(now + 31 * 60_000); assert.equal(await s.count('login_sessions'), 0); assert.equal(await s.count('admin_sessions'), 0)
  await s.cron(now + 2 * DAY); assert.equal(await s.count('request_limits'), 0)
})
test('정리 실패를 기록하고 한 시간에 한 번 알림', async () => {
  const t = await start()
  try {
    await t.db.prepare('ALTER TABLE login_codes RENAME TO broken').run()
    await t.cron(); await t.cron()
    const alerts = t.mails.filter(m => m.to[0] === 'alert@example.test')
    assert.equal(alerts.length, 1); assert.match(alerts[0].text, /login_codes/)
    assert.equal(await t.db.prepare('SELECT COUNT(*) n FROM job_runs WHERE ok=0').first('n'), 2)
    assert.equal(await t.db.prepare('SELECT cleaned FROM settings').first('cleaned'), null)
  } finally { await t.stop() }
})
test('처리방침이 검토본이면 접수가 열리지 않음', async () => {
  const t = await start({ open: false })
  try {
    const a = await t.admin(), send = body => t.call('/api/admin', { cookie: a, body }), now = Date.now(), phase = async () => (await t.call('/api/vote')).json.phase
    assert.equal((await send({ action: 'settings', opens: now - 1000, closes: now + DAY })).status, 200)
    await send({ action: 'resume' })
    assert.equal(await phase(), 'setup')
    assert.equal((await send({ action: 'publish', kind: 'privacy' })).status, 200)
    assert.equal(await phase(), 'setup', '투표 안건도 확정해야 함')
    assert.equal((await send({ action: 'publish', kind: 'ballot' })).status, 200)
    assert.equal(await phase(), 'open')
  } finally { await t.stop() }
})
