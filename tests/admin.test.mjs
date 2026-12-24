import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { DAY, start, steady, totp } from './harness.mjs'

let s, cookie
const post = (body, c = cookie) => s.call('/api/admin', { cookie: c, body })
before(async () => { s = await start() })
after(() => s.stop())

test('관리자 인증: 인증 앱 번호, 재사용, 권한 분리', async () => {
  await steady(4000)
  const login = (code, ip = '192.0.2.10') => s.call('/api/admin', { ip, body: { action: 'login', code } })
  for (const bad of ['', undefined, '12345', totp(-20)]) assert.equal((await login(bad)).status, 401)
  const code = totp(), ok = await login(code)
  assert.equal(ok.status, 200)
  const [session, device] = ok.headers.getSetCookie()
  assert.match(session, /^__Host-syu_admin=[0-9a-f]{64}; HttpOnly; Secure; SameSite=Strict; Path=\/; Max-Age=1800$/)
  assert.match(device, /^__Host-syu_admin_device=[0-9a-f]{64}; HttpOnly; Secure; SameSite=Strict; Path=\/; Max-Age=2592000$/)
  cookie = ok.cookie
  assert.equal((await login(code, '192.0.2.11')).status, 401, '번호 재사용 차단')
  assert.equal((await s.call('/api/admin', { cookie })).status, 200)
  assert.equal((await s.call('/api/admin', { cookie: device.split(';')[0] })).status, 401, '기기 표시만으로는 로그인되지 않음')
  const gate = (await post({ action: 'gate' })).cookie, screen = (await post({ action: 'screen' })).cookie
  for (const c of [null, gate, screen, gate.replace('syu_gate', 'syu_admin'), '__Host-syu_admin=' + await s.enter()]) {
    assert.equal((await s.call('/api/admin', { cookie: c })).status, 401)
    for (const action of ['settings', 'pause', 'resume', 'goal', 'begin', 'finish', 'tickets', 'tickets-close', 'tickets-reset', 'gate', 'draft', 'publish', 'screen']) assert.equal((await post({ action }, c)).status, 401, action)
  }
})
test('번호 대입은 IP와 전체 횟수로 막고, 로그인한 적이 있는 기기는 막히지 않음', async () => {
  const t = await start()
  await steady(8000)
  try {
    const login = (code, ip, c) => t.call('/api/admin', { ip, cookie: c, body: { action: 'login', code } })
    const device = (await login(totp(-1), '192.0.2.1')).headers.getSetCookie()[1].split(';')[0]
    for (let i = 0; i < 5; i++) assert.equal((await login('000000', '192.0.2.99')).status, 401)
    assert.equal((await login(totp(), '192.0.2.99')).status, 429, 'IP별 제한')
    for (let i = 0; i < 4; i++) assert.equal((await login('000000', `198.51.100.${i}`)).status, 401)
    assert.equal((await login(totp(), '203.0.113.7')).status, 429, 'IP를 바꿔도 전체 제한')
    assert.equal((await login(totp(), '203.0.113.7', '__Host-syu_admin_device=' + 'a'.repeat(64))).status, 429, '꾸며 낸 기기 표시')
    assert.equal((await login(totp(), '192.0.2.99', device)).status, 200, '운영자 기기는 같은 IP에서도 로그인')
    for (let i = 0; i < 9; i++) assert.equal((await login('000000', '192.0.2.1', device)).status, 401)
    assert.equal((await login(totp(1), '192.0.2.1', device)).status, 429, '운영자 기기도 횟수 제한')
  } finally { await t.stop() }
})
test('화면 코드에 관리자 비밀정보가 없고 로그인에 번호만 받음', async () => {
  const { text } = await s.call('/admin')
  for (const v of ['ADMIN_TOTP_SECRET', 'JBSWY3DP']) assert.ok(!text.includes(v))
  assert.match((await s.call('/privacy')).text, /인증 앱의 일회용 번호로 로그인/); assert.doesNotMatch((await s.call('/privacy')).text, /2단계 인증/)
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
  const phases = async () => (await s.call('/api/vote')).json.polls.map(p => p.phase)
  assert.equal((await post({ action: 'pause' })).status, 400, '의안을 정해야 함')
  await post({ action: 'pause', poll: 'ballot' }); assert.deepEqual(await phases(), ['open', 'paused'], '다른 의안은 그대로')
  await post({ action: 'resume', poll: 'ballot' }); assert.deepEqual(await phases(), ['open', 'open'])
})
test('감사 기록에 로그인 실패를 남기되 방문자의 IP와 이메일은 남기지 않음', async () => {
  await s.call('/api/admin', { ip: '203.0.113.200', body: { action: 'login', code: '000000' } })
  const log = JSON.stringify((await s.db.prepare('SELECT * FROM audit_log').all()).results)
  assert.match(log, /로그인 실패/); assert.doesNotMatch(log, /@|203\.0\.113\.200/)
})
test('자동 정리: 만료된 관리자 로그인과 요청 제한 기록만 삭제', async () => {
  const now = Date.now()
  await s.db.prepare('DELETE FROM admin_sessions').run(); await s.admin(1); await s.enter(); const tickets = await s.count('tickets')
  await s.cron(now); assert.equal(await s.count('admin_sessions'), 1, '유효한 데이터는 유지')
  await s.cron(now + 31 * 60_000); assert.equal(await s.count('admin_sessions'), 0); assert.equal(await s.count('tickets'), tickets, '투표 중인 투표권은 유지')
  await s.cron(now + 2 * DAY); assert.equal(await s.count('request_limits'), 0)
})
test('정리 실패를 기록하고 한 시간에 한 번 알림', async () => {
  const t = await start()
  try {
    await t.db.prepare('ALTER TABLE ticket_votes RENAME TO broken').run()
    await t.cron(); await t.cron()
    const alerts = t.mails.filter(m => m.to[0] === 'alert@example.test')
    assert.equal(alerts.length, 1); assert.match(alerts[0].text, /ticket_votes/)
    assert.equal(await t.db.prepare('SELECT COUNT(*) n FROM job_runs WHERE ok=0').first('n'), 2)
    assert.equal(await t.db.prepare('SELECT cleaned FROM settings').first('cleaned'), null)
  } finally { await t.stop() }
})
test('처리방침이 검토본이면 접수가 열리지 않음', async () => {
  const t = await start({ open: false })
  try {
    const a = await t.admin(), send = body => t.call('/api/admin', { cookie: a, body }), now = Date.now(), phase = async () => (await t.call('/api/vote')).json.polls[1].phase
    assert.equal((await send({ action: 'settings', poll: 'ballot', opens: now - 1000, closes: now + DAY })).status, 200)
    await send({ action: 'resume', poll: 'ballot' })
    assert.equal(await phase(), 'setup')
    assert.equal((await send({ action: 'publish', kind: 'privacy' })).status, 200)
    assert.equal(await phase(), 'setup', '투표 안건도 확정해야 함')
    assert.equal((await send({ action: 'publish', kind: 'ballot' })).status, 200)
    assert.equal(await phase(), 'open')
  } finally { await t.stop() }
})
