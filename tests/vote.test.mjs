// 학생총회 안건 찬반 투표: 기간, 한 계정 한 표, 익명성, 실시간 합계
import { distance, judge } from '../lib/place.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DAY, start } from './harness.mjs'
const HOUR = DAY / 24
const using = (options, fn) => async () => { const s = await start(options); try { await fn(s) } finally { await s.stop() } }
const window = (s, from, to) => s.db.prepare('UPDATE settings SET voteOpens=?,voteCloses=?').bind(Date.now() + from, Date.now() + to).run()
const state = async (s, cookie) => (await s.call('/api/vote', { cookie })).json
const tally = async s => { const { yes, no, abstain } = await state(s); return { yes, no, abstain } }
const connect = async (s, headers = { Origin: 'http://localhost' }) => {
  const res = await s.mf.dispatchFetch('http://localhost/api/live', { headers: { Upgrade: 'websocket', ...headers } })
  if (!res.webSocket) return { status: res.status }
  const got = []; res.webSocket.accept(); res.webSocket.addEventListener('message', e => got.push(JSON.parse(e.data)))
  return { status: res.status, ws: res.webSocket, got, wait: async n => { for (let i = 0; i < 100 && got.length < n; i++) await new Promise(r => setTimeout(r, 20)); return got } }
}

test('투표 시간은 비어 있고 확정 게시 전에는 열리지 않음', using({ open: false }, async s => {
  const v = await state(s), a = await s.admin()
  assert.equal(v.opens, null); assert.equal(v.closes, null)
  assert.match((await s.call('/')).text, /선교70주년기념관 대강당/); assert.match((await s.call('/')).text, /재학증명서/); assert.match((await s.call('/')).text, /투표 시간은 아직 정해지지 않았습니다/)
  assert.equal((await s.call('/api/admin', { cookie: a, body: { action: 'begin' } })).status, 409, '확정 게시 전에는 시작 불가')
  await window(s, -HOUR, HOUR)
  assert.equal((await state(s)).phase, 'setup')
  assert.equal((await s.requestCode('a@syuin.ac.kr')).status, 503)
}))
test('시각을 정하지 않으면 관리자가 시작하고 끝낼 때까지 받음', using({}, async s => {
  let a = await s.admin(-1); const send = body => s.call('/api/admin', { cookie: a, body })
  await s.db.prepare('UPDATE settings SET voteOpens=NULL,voteCloses=NULL').run()
  assert.equal((await state(s)).phase, 'before'); assert.equal((await s.requestCode('a@syuin.ac.kr')).status, 503)
  assert.equal((await send({ action: 'finish' })).status, 409)
  const { got, wait, ws } = await connect(s)
  assert.equal((await send({ action: 'begin' })).status, 200); await wait(1); assert.equal(got[0].changed, true, '기다리는 화면에 바로 알림')
  assert.equal((await state(s)).phase, 'open'); assert.equal((await send({ action: 'begin' })).status, 409)
  assert.equal((await s.cast(await s.login('a@syuin.ac.kr'), 'yes')).status, 200)
  await s.cron(new Date(Date.now() + 3 * DAY)); assert.equal(await s.count('ballot_voters'), 1, '끝내기 전에는 유지')
  a = await s.admin() // 정리 작업이 만료된 관리자 로그인도 지웠다.
  assert.equal((await send({ action: 'settings', opens: null, closes: null })).status, 409, '표가 있으면 시작 시각 고정')
  assert.equal((await send({ action: 'settings', opens: (await state(s)).opens, closes: null, goal: 5384 })).status, 200); assert.equal((await state(s)).opens % 60_000, 0)
  assert.equal((await send({ action: 'finish' })).status, 200); assert.equal((await state(s)).phase, 'closed')
  assert.equal((await send({ action: 'begin' })).status, 409); assert.equal((await send({ action: 'finish' })).status, 409)
  await s.cron(); assert.equal(await s.count('ballot_voters'), 0); assert.deepEqual(await tally(s), { yes: 1, no: 0, abstain: 0 }); ws.close()
}))
test('시작 전, 일시정지, 종료 후에는 받지 않음', using({}, async s => {
  const c = await s.login('a@syuin.ac.kr')
  await window(s, HOUR, 2 * HOUR); assert.equal((await state(s)).phase, 'before'); assert.equal((await s.cast(c, 'yes')).status, 403)
  await window(s, -HOUR, HOUR); await s.db.prepare('UPDATE settings SET paused=1').run()
  assert.equal((await state(s)).phase, 'paused'); assert.equal((await s.cast(c, 'yes')).status, 403)
  await s.db.prepare('UPDATE settings SET paused=0').run(); await window(s, -HOUR, -1)
  assert.equal((await state(s)).phase, 'closed'); assert.equal((await s.cast(c, 'yes')).status, 403)
  assert.equal((await s.requestCode('b@syuin.ac.kr')).status, 503)
}))
test('한 계정 한 표, 동시 요청과 선택 변경도 막음', using({}, async s => {
  const c = await s.login('a@syuin.ac.kr')
  const rs = await Promise.all(['yes', 'no', 'yes', 'no', 'yes'].map(x => s.cast(c, x)))
  assert.equal(rs.filter(r => r.status === 200).length, 1); assert.ok(rs.every(r => [200, 401, 409].includes(r.status)))
  await s.db.prepare('DELETE FROM request_limits').run()
  const again = await s.login('a@syuin.ac.kr')
  assert.equal((await state(s, again)).voted, true); assert.equal((await s.cast(again, 'no')).status, 409)
  const t = await tally(s); assert.equal(t.yes + t.no + t.abstain, 1); assert.equal(await s.count('ballot_voters'), 1)
}))
test('여러 명이 한꺼번에 투표해도 합계가 정확함', using({}, async s => {
  const cookies = []
  for (let i = 0; i < 30; i++) cookies.push(await s.login(`v${i}@syuin.ac.kr`, { ip: '198.51.100.' + i }))
  const rs = await Promise.all(cookies.map((c, i) => s.cast(c, ['no', 'yes', 'yes', 'abstain', 'yes'][i % 5])))
  assert.ok(rs.every(r => r.status === 200)); assert.deepEqual(await tally(s), { yes: 18, no: 6, abstain: 6 })
}))
test('인증, 출처, 동의, 문서 버전, 선택값 확인', using({}, async s => {
  const c = await s.login('a@syuin.ac.kr')
  assert.equal((await s.cast(undefined, 'yes')).status, 401)
  assert.equal((await s.call('/api/vote', { cookie: c, headers: { origin: 'https://evil.test' }, body: { choice: 'yes' } })).status, 403)
  for (const k of ['student', 'agree', 'sensitive', 'transfer']) assert.equal((await s.cast(c, 'yes', { [k]: false })).status, 400)
  for (const choice of ['', 'none', 'toString', null, ['yes']]) assert.equal((await s.cast(c, choice)).status, 400)
  assert.equal((await s.cast(c, 'yes', { ballot: 9 })).status, 409); assert.equal((await s.cast(c, 'yes', { privacy: 4 })).status, 409)
  assert.deepEqual(await tally(s), { yes: 0, no: 0, abstain: 0 }); assert.equal(await s.count('ballot_voters'), 0)
}))
test('현장 코드가 맞아야 투표할 수 있고, 2분 전 코드까지만 받음', using({}, async s => {
  const c = await s.login('a@syuin.ac.kr')
  for (const venue of [undefined, '', 'abcde', s.venue(1), s.venue(-4), [s.venue()][0] + '0']) assert.equal((await s.cast(c, 'yes', { venue })).status, 422, String(venue))
  assert.deepEqual(await tally(s), { yes: 0, no: 0, abstain: 0 }); assert.equal(await s.count('ballot_voters'), 0)
  assert.equal((await s.cast(c, 'yes', { venue: s.venue(-1) })).status, 200)
}))
test('현장 위치를 확인하지 않았거나 해외 IP면 투표할 수 없고, 위치 권한은 투표 화면에만 허용', using({}, async s => {
  const c = await s.login('a@syuin.ac.kr'), abroad = await s.call('/api/vote', { cookie: c, headers: { 'cf-ipcountry': 'US' }, body: { venue: s.venue(), near: true, choice: 'yes', student: true, agree: true, sensitive: true, transfer: true, ballot: 3, privacy: 6 } })
  assert.equal(abroad.status, 422); assert.match(abroad.json.error, /VPN/)
  for (const near of [undefined, false, 'true', 1]) assert.equal((await s.cast(c, 'yes', { near })).status, 422, String(near))
  assert.equal(await s.count('ballot_voters'), 0); assert.equal((await s.cast(c, 'yes')).status, 200)
  for (const [p, want] of [['/vote', 'geolocation=(self)'], ['/', 'geolocation=()'], ['/admin', 'geolocation=()']]) assert.ok((await s.call(p)).headers.get('permissions-policy').includes(want), p)
}))
test('1km 안에서 정확하게 잰 위치만 현장으로 봄', () => {
  const at = (latitude, longitude, accuracy = 20) => ({ latitude, longitude, accuracy }), hall = at(37.6439271, 127.1055381), gate = at(37.6387153, 127.1074841)
  assert.ok(distance(37.6387153, 127.1074841) > 550 && distance(37.6387153, 127.1074841) < 650)
  assert.equal(judge([hall]), null); assert.equal(judge([gate]), null); assert.equal(judge([at(37.7012345, 127.3012345, 3000), hall]), null, '처음에 부정확한 값은 무시')
  assert.match(judge([]), /찾지 못했/); assert.match(judge([at(37.6439271, 127.1055381, 3000)]), /정확한 위치/)
  assert.equal(judge([at(37.6529001, 127.1055381)]), null); assert.match(judge([at(37.6530001, 127.1055381)]), /1km/, '1km 바깥')
  assert.match(judge([hall, at(37.5665851, 126.9782043)]), /1km/, '실제 위치와 가짜 위치가 섞이면 거절')
  assert.match(judge([at(37.6439, 127.1055)]), /실제 위치/); assert.match(judge([at(37.6439271, 127.1055381, 1)]), /실제 위치/); assert.match(judge([at(NaN, NaN)]), /1km/)
})
test('현장 코드 화면은 관리자만 열 수 있고 관리자 권한은 없음', using({}, async s => {
  assert.equal((await s.call('/api/screen')).status, 401); assert.equal((await s.call('/api/admin', { body: { action: 'screen' } })).status, 401)
  const a = await s.admin(), r = await s.call('/api/admin', { cookie: a, body: { action: 'screen' } })
  assert.match(r.setCookie, /__Host-syu_screen=.*HttpOnly; Secure; SameSite=Strict/)
  const v = await s.call('/api/screen', { cookie: r.cookie }); assert.ok([s.venue(), s.venue(-1)].includes(v.json.code)); assert.ok(v.json.left > 0 && v.json.left <= 60_000)
  const token = r.cookie.split('=')[1]
  assert.equal((await s.call('/api/admin', { cookie: '__Host-syu_admin=' + token })).status, 401); assert.equal((await s.call('/api/screen', { cookie: '__Host-syu_screen=' + a.split('=')[1] })).status, 401)
  for (const p of ['/', '/vote', '/api/vote', '/screen']) assert.ok(!(await s.call(p)).text.includes(s.venue()), p)
  await s.db.prepare('UPDATE admin_sessions SET expires=1').run(); assert.equal((await s.call('/api/screen', { cookie: r.cookie })).status, 401)
}))
test('새 주소를 정하면 예전 주소의 화면만 새 주소로 보냄', using({ vars: { SITE_HOST: 'new.test' } }, async s => {
  const go = async (u, o) => { const r = await s.mf.dispatchFetch(u, { redirect: 'manual', ...o }); return [r.status, r.headers.get('location')] }
  assert.deepEqual(await go('https://old.test/vote?a=1'), [302, 'https://new.test/vote?a=1']); assert.equal((await go('https://new.test/vote'))[0], 200); assert.equal((await go('https://old.test/api/vote', { method: 'POST' }))[0], 403)
}))
test('표가 들어오면 접속 중인 모든 화면에 합계만 바로 보냄', using({}, async s => {
  const a = await connect(s), b = await connect(s); assert.equal(a.status, 101)
  const c = await s.login('a@syuin.ac.kr'), d = await s.login('b@syuin.ac.kr'), before = Date.now()
  await s.cast(c, 'yes'); await a.wait(1); assert.ok(Date.now() - before < 1000)
  await s.cast(d, 'abstain')
  for (const v of [a, b]) assert.deepEqual(await v.wait(2), [{ yes: 1, no: 0, abstain: 0 }, { yes: 1, no: 0, abstain: 1 }])
  await s.cast(d, 'yes'); await new Promise(r => setTimeout(r, 100)); assert.equal(a.got.length, 2, '거절된 표는 보내지 않음')
  for (const h of [{}, { Origin: 'https://evil.test' }]) assert.equal((await connect(s, h)).status, 403)
  assert.equal((await s.call('/api/live')).status, 403)
}))
test('DB 어디에도 이름, 학번, 이메일, 개인별 선택, 투표 시각과 순서가 없음', using({}, async s => {
  const email = 'secret.voter@syuin.ac.kr', c = await s.login(email, { ip: '203.0.113.77' })
  const account = await s.db.prepare('SELECT account FROM login_sessions').first('account')
  const r = await s.cast(c, 'yes', { name: '가상 학생', studentNo: '2099000001' })
  assert.match(r.setCookie, /Max-Age=0/); assert.equal(await s.count('login_sessions'), 0, '투표하면 로그인 기록 삭제')
  const tables = (await s.db.prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf%'`).all()).results.map(t => t.name)
  assert.deepEqual(tables.sort(), ['admin_sessions', 'audit_log', 'ballot_counts', 'ballot_voters', 'documents', 'job_runs', 'login_codes', 'login_sessions', 'mail_stats', 'request_limits', 'settings'])
  let dump = ''
  for (const t of tables.filter(t => t !== 'documents')) dump += JSON.stringify((await s.db.prepare('SELECT * FROM ' + t).all()).results)
  assert.doesNotMatch(dump, /syuin|secret\.voter|가상 학생|2099000001|203\.0\.113/)
  const row = await s.db.prepare('SELECT * FROM ballot_voters').first()
  assert.deepEqual({ ...row, account: 0 }, { account: 0, token: '', consentVersion: 'ballot-3/privacy-6/sensitive/transfer' })
  assert.notEqual(row.account, account, '로그인용 식별자와 달라야 함'); assert.ok(!dump.includes(account), '투표 뒤에는 로그인용 식별자가 남지 않음')
  await assert.rejects(s.db.prepare('SELECT rowid FROM ballot_voters').all(), '투표 순서가 남지 않아야 함')
}))
test('관리자도 합계만 보고, 참여자를 조회할 수 있는 기능이 없음', using({}, async s => {
  const a = await s.admin()
  await s.cast(await s.login('a@syuin.ac.kr'), 'yes')
  const r = await s.call('/api/admin', { cookie: a }), voter = await s.db.prepare('SELECT account FROM ballot_voters').first('account')
  assert.deepEqual([r.json.yes, r.json.no, r.json.abstain], [1, 0, 0]); assert.ok(!r.text.includes(voter)); assert.doesNotMatch(JSON.stringify(r.json.audit), /찬성|반대|기권|yes/)
  for (const action of ['roster', 'requests', 'withdraw-email', 'withdraw-request', 'purge']) assert.equal((await s.call('/api/admin', { cookie: a, body: { action, email: 'a@syuin.ac.kr' } })).status, 400, action)
  for (const p of ['/api/sign', '/api/me']) assert.equal((await s.call(p)).status, 404)
}))
test('투표가 끝나면 투표했다는 기록은 자동 삭제하고 합계는 남김', using({}, async s => {
  const a = await s.admin()
  await s.cast(await s.login('a@syuin.ac.kr'), 'yes'); await s.cast(await s.login('b@syuin.ac.kr'), 'no')
  await s.cron(); assert.equal(await s.count('ballot_voters'), 2, '진행 중에는 유지')
  await window(s, -HOUR, -1); await s.cron()
  assert.equal(await s.count('ballot_voters'), 0); assert.deepEqual(await tally(s), { yes: 1, no: 1, abstain: 0 })
  assert.match((await s.call('/vote')).text, /투표 결과/)
  assert.equal((await s.call('/api/admin', { cookie: a, body: { action: 'settings', opens: Date.now() - HOUR, closes: Date.now() + HOUR } })).status, 409, '끝난 투표 재개 불가')
}))
test('투표가 시작되면 시작 시각과 안건을 고정하고 종료 시각만 바꿀 수 있음', using({}, async s => {
  const a = await s.admin(), send = body => s.call('/api/admin', { cookie: a, body }), now = Math.floor(Date.now() / 60_000) * 60_000
  const set = (opens, closes, goal) => send({ action: 'settings', opens, closes, goal })
  assert.equal((await set(now + HOUR, now)).status, 400); assert.equal((await set(now - 2 * HOUR, now - HOUR)).status, 400); assert.equal((await set(now - HOUR, now + HOUR, 0)).status, 400)
  assert.equal((await set(now - HOUR, now + HOUR, 300)).status, 200); assert.equal((await state(s)).goal, 300)
  await s.cast(await s.login('a@syuin.ac.kr'), 'yes')
  assert.equal((await set(now - 2 * HOUR, now + HOUR)).status, 409); assert.equal((await set(now - HOUR, now + 2 * HOUR)).status, 200)
  assert.equal((await send({ action: 'draft', kind: 'ballot', body: '바꾼 안건', note: '시험' })).status, 200)
  assert.equal((await send({ action: 'publish', kind: 'ballot' })).status, 409)
}))
test('수집 승인을 끄면 투표도 멈추고, 점검 모드에서는 모든 변경을 막음', async () => {
  await using({ vars: { COLLECTION_ENABLED: 'false' } }, async s => { assert.equal((await state(s)).phase, 'setup'); assert.equal((await s.requestCode('a@syuin.ac.kr')).status, 503) })()
  await using({ vars: { MAINTENANCE: 'true' } }, async s => {
    assert.equal((await s.call('/')).status, 200)
    for (const p of ['/api/auth', '/api/vote', '/api/admin']) assert.equal((await s.call(p, { body: {} })).status, 503)
  })()
})
test('화면에 질문, 비대위 주최 안내, 실시간 공개의 한계를 표시함', using({}, async s => {
  for (const p of ['/', '/vote']) {
    const { text } = await s.call(p)
    assert.match(text, /조희대 대법원장 탄핵소추를 규탄하는 입장을 내는 데 찬성하십니까, 반대하십니까/); assert.match(text, /총학생회 비상대책위원회가 주최하는 공식 투표입니다/)
    assert.match(text, /기권/); assert.doesNotMatch(text, /찬성과 반대 수|찬성 또는 반대 선택/)
    assert.doesNotMatch(text, /개인 자격|공식 투표가 아니라|소집에 찬성하십니까|명부 내려받기/)
  }
  const privacy = (await s.call('/privacy')).text
  assert.match(privacy, /숫자 변화와 견주어 선택을 짐작할 수 있습니다/); assert.match(privacy, /가상 책임자/); assert.match(privacy, /비대위’\)이 주최하는 공식 투표입니다/); assert.match(privacy, /서버 관리 권한의 한계/); assert.match(privacy, /책임지고 처리합니다/); assert.match(privacy, /- ?현장 코드|현장 코드:/); assert.match(privacy, /바뀌는 현장 코드와 현장 위치 확인/); assert.match(privacy, /좌표는 서버로 보내지 않으며/); assert.doesNotMatch(privacy, /개인 자격|운영자도 어느 기록이|소집에 대한 찬반/); assert.match(privacy, /# ?13|13\. 변경 안내/)
}))
test('메일 발송이 초당 한도에 걸리면 다시 보내고 하루 한도 초과는 재시도하지 않음', using({}, async s => {
  s.control.fail = [{ status: 429, name: 'rate_limit_exceeded' }]
  assert.equal((await s.requestCode('a@syuin.ac.kr')).status, 200); assert.equal(s.mails.length, 1)
  s.control.fail = [{ status: 429, name: 'daily_quota_exceeded' }]
  assert.equal((await s.requestCode('b@syuin.ac.kr')).status, 502); assert.equal(s.mails.length, 1)
}))
