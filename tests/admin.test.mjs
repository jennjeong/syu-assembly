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
    for (const action of ['settings', 'pause', 'purge', 'draft', 'publish', 'requests', 'answer', 'withdraw-email']) assert.equal((await post({ action }, c)).status, 401, action)
  }
  let last
  for (let i = 0; i < 11; i++) last = await login({ password: 'x' }, '192.0.2.99')
  assert.equal(last.status, 429)
})
test('화면 코드에 관리자 비밀정보가 없음', async () => {
  const { text } = await s.call('/admin')
  for (const v of ['ADMIN_PASSWORD_HASH', ADMIN.password, 'JBSWY3DP']) assert.ok(!text.includes(v))
})
test('통계만 제공하고 명부는 제공하지 않음', async () => {
  const c = await s.login('roster@syuin.ac.kr')
  await s.sign(c, { name: '명부이름', studentNo: '2099888888' })
  const r = await s.call('/api/admin', { cookie })
  assert.equal(r.json.total, 1); assert.equal(r.json.daily[0].signed, 1)
  assert.doesNotMatch(r.text, /명부이름|2099888888/)
})
test('서명자가 있으면 보유 기간 연장과 소집 문구 변경 차단, 조기 종료는 허용', async () => {
  const st = (await s.call('/api/admin', { cookie })).json.settings, set = o => post({ action: 'settings', opens: st.opens, closes: st.closes, retention: st.retention, ...o })
  assert.equal((await set({ closes: st.closes + DAY })).status, 409)
  assert.equal((await set({ retention: st.retention + 1 })).status, 409)
  assert.equal((await set({ retention: 31 })).status, 400)
  assert.equal((await set({ closes: st.opens })).status, 400)
  assert.equal((await set({ retention: 3, confirm: '기간 단축' })).status, 200)
  assert.equal((await post({ action: 'draft', kind: 'statement', body: '바뀐 본문', note: '수정' })).status, 200)
  assert.equal((await post({ action: 'publish', kind: 'statement' })).status, 409)
  assert.ok(!(await s.call('/')).text.includes('바뀐 본문'))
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
  assert.equal((await s.call('/api/sign')).json.phase, 'paused')
  await post({ action: 'resume' })
  assert.equal((await s.call('/api/sign')).json.phase, 'open')
})
test('권리 행사 요청 접수와 처리', async () => {
  const c = await s.login('rights@syuin.ac.kr')
  assert.equal((await s.call('/api/me', { cookie: c, body: { kind: '임의', message: '' } })).status, 400)
  assert.equal((await s.call('/api/me', { cookie: c, body: { kind: '처리정지', message: '요청합니다' } })).status, 200)
  const [r] = (await post({ action: 'requests' })).json.requests
  assert.deepEqual([r.kind, r.message, r.account], ['처리정지', '요청합니다', undefined])
  assert.equal((await post({ action: 'answer', id: r.id, reply: '처리했습니다' })).status, 200)
  assert.equal((await s.call('/api/me', { cookie: c })).json.requests[0].reply, '처리했습니다')
})
test('이메일로 서명 삭제, 감사 기록에 이메일 없음', async () => {
  assert.equal((await post({ action: 'withdraw-email', email: 'nobody@syuin.ac.kr' })).json.found, false)
  assert.equal((await post({ action: 'withdraw-email', email: 'roster@syuin.ac.kr' })).json.found, true)
  assert.equal(await s.count('signatures'), 0)
  const log = JSON.stringify((await s.db.prepare('SELECT * FROM audit_log').all()).results)
  assert.match(log, /요청에 따른 서명 삭제/); assert.match(log, /로그인 실패/); assert.doesNotMatch(log, /@/)
})
test('자동 정리: 만료 데이터만 삭제하고 보관 기간이 지나면 명부 파기', async () => {
  const c = await s.login('purge@syuin.ac.kr'), now = Date.now()
  await s.sign(c, { privacy: 5 })
  await s.requestCode('stale@syuin.ac.kr')
  await s.cron(now)
  assert.equal(await s.count('login_codes'), 1, '유효한 데이터는 유지')
  assert.equal(await s.count('signatures'), 1)
  await s.cron(now + 6 * 60_000)
  assert.equal(await s.count('login_codes'), 0)
  assert.ok(await s.count('login_sessions') > 0)
  await s.cron(now + 31 * 60_000)
  assert.equal(await s.count('login_sessions'), 0); assert.equal(await s.count('admin_sessions'), 0)
  await s.cron(now + 31 * DAY)
  assert.equal(await s.count('request_limits'), 0); assert.equal(await s.count('privacy_requests'), 0, '처리 후 30일 지난 요청 삭제')
  assert.equal(await s.count('signatures'), 0)
  const st = (await s.call('/api/sign')).json
  assert.deepEqual([st.phase, st.total], ['purged', 1], '최종 인원 유지')
  const run = await s.db.prepare(`SELECT * FROM job_runs WHERE kind='명부 파기'`).first()
  assert.deepEqual([run.ok, run.removed], [1, 1])
})
test('관리자 파기는 모집 종료 후에만 가능', async () => {
  const t = await start()
  try {
    const a = await t.admin(), purge = confirm => t.call('/api/admin', { cookie: a, body: { action: 'purge', confirm } })
    await t.sign(await t.login('p@syuin.ac.kr'))
    assert.equal((await purge('명부 파기')).status, 409)
    await t.db.prepare('UPDATE settings SET latest=NULL,closes=?').bind(Date.now() - 1).run()
    assert.equal((await purge('')).status, 400)
    assert.equal((await purge('명부 파기')).status, 200)
    assert.equal(await t.count('signatures'), 0)
    assert.equal((await t.requestCode('q@syuin.ac.kr')).status, 503)
  } finally { await t.stop() }
})
test('파기 실패를 기록하고 한 시간에 한 번 알림', async () => {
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
    const a = await t.admin(), send = body => t.call('/api/admin', { cookie: a, body }), now = Date.now(), phase = async () => (await t.call('/api/sign')).json.phase
    assert.equal((await send({ action: 'settings', opens: now - 1000, closes: now + DAY, retention: 7 })).status, 200)
    await send({ action: 'resume' })
    assert.equal(await phase(), 'setup')
    assert.equal((await send({ action: 'publish', kind: 'privacy' })).status, 200)
    assert.equal(await phase(), 'setup', '소집 문구도 확정해야 함')
    assert.equal((await send({ action: 'publish', kind: 'statement' })).status, 200)
    assert.equal(await phase(), 'open')
  } finally { await t.stop() }
})
