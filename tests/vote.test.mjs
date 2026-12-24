// 학생총회 안건 찬반 투표: 의안별 기간, 의안마다 한 번, 익명성, 실시간 합계
import { distance, judge } from '../lib/place.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DAY, start } from './harness.mjs'
const HOUR = DAY / 24
const using = (options, fn) => async () => { const s = await start(options); try { await fn(s) } finally { await s.stop() } }
const window = (s, from, to) => s.poll('ballot', { opens: Date.now() + from, closes: Date.now() + to })
const state = async (s, id = 'ballot') => { const { goal, polls } = (await s.call('/api/vote')).json; return { goal, ...polls.find(p => p.id === id) } }
const tally = async (s, id) => { const { yes, no, abstain } = await state(s, id); return { yes, no, abstain } }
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
  assert.equal((await s.call('/api/admin', { cookie: a, body: { action: 'begin', poll: 'ballot' } })).status, 409, '확정 게시 전에는 시작 불가')
  await window(s, -HOUR, HOUR)
  assert.equal((await state(s)).phase, 'setup')
}))
test('시각을 정하지 않으면 관리자가 시작하고 끝낼 때까지 받음', using({}, async s => {
  let a = await s.admin(-1); const send = body => s.call('/api/admin', { cookie: a, body })
  await s.poll('ballot', { opens: null, closes: null })
  assert.equal((await state(s)).phase, 'before'); assert.equal((await send({ action: 'begin', poll: 'ballot' })).status, 409, '투표권을 받은 사람이 있어야 시작'); const voter = await s.enter(); assert.equal((await s.cast(voter, 'yes')).status, 403)
  assert.equal((await send({ action: 'finish', poll: 'ballot' })).status, 409)
  const { got, wait, ws } = await connect(s)
  assert.equal((await send({ action: 'begin', poll: 'ballot' })).status, 200); await wait(1); assert.equal(got[0].changed, true, '기다리는 화면에 바로 알림')
  assert.equal((await state(s)).phase, 'open'); assert.equal((await send({ action: 'begin', poll: 'ballot' })).status, 409)
  assert.equal((await s.cast(voter, 'yes')).status, 200)
  await s.cron(new Date(Date.now() + 3 * DAY)); assert.equal(await s.count('ticket_votes'), 1, '끝내기 전에는 유지')
  a = await s.admin() // 정리 작업이 만료된 관리자 로그인도 지웠다.
  assert.equal((await send({ action: 'settings', poll: 'ballot', opens: null, closes: null })).status, 409, '표가 있으면 시작 시각 고정')
  assert.equal((await send({ action: 'settings', poll: 'ballot', opens: (await state(s)).opens, closes: null })).status, 200); assert.equal((await state(s)).opens % 60_000, 0)
  assert.equal((await send({ action: 'finish', poll: 'ballot' })).status, 200); assert.equal((await state(s)).phase, 'closed')
  assert.equal((await send({ action: 'begin', poll: 'ballot' })).status, 409); assert.equal((await send({ action: 'finish', poll: 'ballot' })).status, 409)
  await s.cron(); assert.equal(await s.count('ticket_votes'), 0); assert.deepEqual(await tally(s), { yes: 1, no: 0, abstain: 0 }); ws.close()
}))
test('시작 전, 일시정지, 종료 후에는 받지 않음', using({}, async s => {
  const c = await s.enter()
  await window(s, HOUR, 2 * HOUR); assert.equal((await state(s)).phase, 'before'); assert.equal((await s.cast(c, 'yes')).status, 403)
  await window(s, -HOUR, HOUR); await s.poll('ballot', { paused: 1 })
  assert.equal((await state(s)).phase, 'paused'); assert.equal((await s.cast(c, 'yes')).status, 403)
  await s.poll('ballot', { paused: 0 }); await window(s, -HOUR, -1)
  assert.equal((await state(s)).phase, 'closed'); assert.equal((await s.cast(c, 'yes')).status, 403)
  assert.equal((await s.cast(c, 'yes', { poll: 'first' })).status, 200, '다른 의안은 그대로 받음'); assert.equal((await state(s)).yes, 0)
}))
test('의안마다 한 번씩만 투표하고, 동시 요청과 선택 변경도 막음', using({}, async s => {
  const c = await s.enter(), check = async () => (await s.call('/api/ticket', { body: { action: 'check', ticket: c } })).json.voted
  const rs = await Promise.all(['yes', 'no', 'yes', 'no', 'yes'].map(x => s.cast(c, x)))
  assert.equal(rs.filter(r => r.status === 200).length, 1); assert.ok(rs.every(r => [200, 409].includes(r.status)))
  assert.deepEqual(await check(), ['ballot']); assert.equal((await s.cast(c, 'no')).status, 409)
  assert.equal((await s.cast(c, 'abstain', { poll: 'first' })).status, 200); assert.equal((await s.cast(c, 'yes', { poll: 'first' })).status, 409)
  const t = await tally(s); assert.equal(t.yes + t.no + t.abstain, 1); assert.deepEqual(await tally(s, 'first'), { yes: 0, no: 0, abstain: 1 }); assert.equal(await s.count('ticket_votes'), 2)
  assert.deepEqual((await check()).sort(), ['ballot', 'first'])
}))
test('여러 명이 한꺼번에 투표해도 합계가 정확함', using({}, async s => {
  const cookies = []
  for (let i = 0; i < 30; i++) cookies.push(await s.enter())
  const rs = await Promise.all(cookies.map((c, i) => s.cast(c, ['no', 'yes', 'yes', 'abstain', 'yes'][i % 5])))
  assert.ok(rs.every(r => r.status === 200)); assert.deepEqual(await tally(s), { yes: 18, no: 6, abstain: 6 })
}))
test('투표권, 의안, 출처, 동의, 문서 버전, 선택값 확인', using({}, async s => {
  const c = await s.enter()
  assert.equal((await s.cast(undefined, 'yes')).status, 401)
  assert.equal((await s.call('/api/vote', { headers: { origin: 'https://evil.test' }, body: { ticket: c, choice: 'yes' } })).status, 403)
  for (const k of ['student', 'agree', 'sensitive', 'transfer']) assert.equal((await s.cast(c, 'yes', { [k]: false })).status, 400)
  for (const choice of ['', 'none', 'toString', null, ['yes']]) assert.equal((await s.cast(c, choice)).status, 400)
  for (const poll of ['', 'none', 'toString', null, 'privacy']) assert.equal((await s.cast(c, 'yes', { poll })).status, 400)
  assert.equal((await s.cast(c, 'yes', { doc: 9 })).status, 409); assert.equal((await s.cast(c, 'yes', { privacy: 4 })).status, 409)
  assert.deepEqual(await tally(s), { yes: 0, no: 0, abstain: 0 }); assert.equal(await s.count('ticket_votes'), 0)
}))
test('현장 코드가 맞아야 투표할 수 있고, 2분 전 코드까지만 받음', using({}, async s => {
  const c = await s.enter()
  for (const venue of [undefined, '', 'abcde', s.venue(1), s.venue(-4), [s.venue()][0] + '0']) assert.equal((await s.cast(c, 'yes', { venue })).status, 422, String(venue))
  assert.deepEqual(await tally(s), { yes: 0, no: 0, abstain: 0 }); assert.equal(await s.count('ticket_votes'), 0)
  assert.equal((await s.cast(c, 'yes', { venue: s.venue(-1) })).status, 200)
}))
test('현장 위치를 확인하지 않았거나 해외 IP면 투표할 수 없고, 위치 권한은 투표 화면에만 허용', using({}, async s => {
  const c = await s.enter(), abroad = await s.cast(c, 'yes', {}, { headers: { 'cf-ipcountry': 'US' } })
  assert.equal(abroad.status, 422); assert.match(abroad.json.error, /VPN/)
  for (const near of [undefined, false, 'true', 1]) assert.equal((await s.cast(c, 'yes', { near })).status, 422, String(near))
  assert.equal(await s.count('ticket_votes'), 0); assert.equal((await s.cast(c, 'yes')).status, 200)
  for (const [p, want] of [['/vote', 'geolocation=(self)'], ['/', 'geolocation=()'], ['/admin', 'geolocation=()'], ['/join', 'geolocation=()']]) assert.ok((await s.call(p)).headers.get('permissions-policy').includes(want), p)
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
  const c = await s.enter(), d = await s.enter(), before = Date.now()
  await s.cast(c, 'yes'); await a.wait(1); assert.ok(Date.now() - before < 1000)
  await s.cast(d, 'abstain')
  for (const v of [a, b]) assert.deepEqual(await v.wait(2), [{ poll: 'ballot', yes: 1, no: 0, abstain: 0 }, { poll: 'ballot', yes: 1, no: 0, abstain: 1 }])
  await s.cast(d, 'yes'); await new Promise(r => setTimeout(r, 100)); assert.equal(a.got.length, 2, '거절된 표는 보내지 않음')
  for (const h of [{}, { Origin: 'https://evil.test' }]) assert.equal((await connect(s, h)).status, 403)
  assert.equal((await s.call('/api/live')).status, 403)
}))
test('DB 어디에도 투표권 원문, 개인별 선택, 투표 시각과 순서가 없음', using({}, async s => {
  const c = await s.enter({ ip: '203.0.113.77' }), before = Date.now()
  assert.equal((await s.cast(c, 'yes', { name: '가상 학생', studentNo: '2099000001' }, { ip: '203.0.113.77' })).status, 200)
  const tables = (await s.db.prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf%'`).all()).results.map(t => t.name)
  assert.deepEqual(tables.sort(), ['admin_sessions', 'audit_log', 'ballot_counts', 'documents', 'job_runs', 'mail_stats', 'polls', 'request_limits', 'settings', 'ticket_votes', 'tickets'])
  let dump = ''
  for (const t of tables.filter(t => t !== 'documents')) dump += JSON.stringify((await s.db.prepare('SELECT * FROM ' + t).all()).results)
  assert.doesNotMatch(dump, /가상 학생|2099000001|203\.0\.113/); assert.ok(!dump.includes(c))
  const row = await s.db.prepare('SELECT * FROM ticket_votes').first(), limit = await s.db.prepare('SELECT * FROM request_limits').first()
  assert.deepEqual({ ...row, ticket: 0 }, { ticket: 0, poll: 'ballot', once: '', consent: 'ballot-3/privacy-6/sensitive/transfer' })
  assert.deepEqual({ ...await s.db.prepare('SELECT * FROM tickets').first(), code: 0 }, { code: 0, status: 'USED', held: 0 })
  assert.equal(limit.expires % HOUR, 0, '요청 제한 기록으로도 투표 시각을 알 수 없음'); assert.ok(limit.expires > before && limit.expires <= before + HOUR + 5000); assert.ok(!limit.bucket.includes(row.ticket))
}))
test('관리자도 합계만 보고, 참여자를 조회할 수 있는 기능이 없음', using({}, async s => {
  const a = await s.admin()
  await s.cast(await s.enter(), 'yes')
  const r = await s.call('/api/admin', { cookie: a }), voter = await s.db.prepare('SELECT ticket FROM ticket_votes').first('ticket'), b = r.json.polls[1]
  assert.deepEqual([b.yes, b.no, b.abstain], [1, 0, 0]); assert.ok(!r.text.includes(voter)); assert.doesNotMatch(JSON.stringify(r.json.audit), /찬성|반대|기권|yes/)
  for (const action of ['roster', 'requests', 'withdraw-email', 'withdraw-request', 'purge']) assert.equal((await s.call('/api/admin', { cookie: a, body: { action, ticket: voter } })).status, 400, action)
  for (const p of ['/api/sign', '/api/me', '/api/auth']) assert.equal((await s.call(p)).status, 404)
}))
test('투표가 끝나면 투표했다는 기록은 자동 삭제하고 합계는 남김', using({}, async s => {
  const a = await s.admin()
  await s.cast(await s.enter(), 'yes'); await s.cast(await s.enter(), 'no')
  await s.cron(); assert.equal(await s.count('ticket_votes'), 2, '진행 중에는 유지')
  await window(s, -HOUR, -1); await s.cron(); assert.equal(await s.count('tickets'), 2, '다른 의안에 쓸 투표권은 유지'); await s.poll('first', { closes: Date.now() - 1 }); await s.cron(); assert.equal(await s.count('tickets'), 0)
  assert.equal(await s.count('ticket_votes'), 0); assert.deepEqual(await tally(s), { yes: 1, no: 1, abstain: 0 })
  assert.match((await s.call('/vote')).text, /투표 결과/)
  assert.equal((await s.call('/api/admin', { cookie: a, body: { action: 'settings', poll: 'ballot', opens: Date.now() - HOUR, closes: Date.now() + HOUR } })).status, 409, '끝난 투표 재개 불가')
}))
test('투표가 시작되면 시작 시각과 안건을 고정하고 종료 시각만 바꿀 수 있음', using({}, async s => {
  const a = await s.admin(), send = body => s.call('/api/admin', { cookie: a, body }), now = Math.floor(Date.now() / 60_000) * 60_000
  const set = (opens, closes) => send({ action: 'settings', poll: 'ballot', opens, closes })
  assert.equal((await set(now + HOUR, now)).status, 400); assert.equal((await set(now - 2 * HOUR, now - HOUR)).status, 400); for (const goal of [0, 1.5, 'x', 100_001]) assert.equal((await send({ action: 'goal', goal })).status, 400)
  assert.equal((await set(now - HOUR, now + HOUR)).status, 200); assert.equal((await send({ action: 'goal', goal: 300 })).status, 200); assert.equal((await state(s)).goal, 300)
  await s.cast(await s.enter(), 'yes')
  assert.equal((await set(now - 2 * HOUR, now + HOUR)).status, 409); assert.equal((await set(now - HOUR, now + 2 * HOUR)).status, 200)
  assert.equal((await send({ action: 'draft', kind: 'ballot', body: '바꾼 안건', note: '시험' })).status, 200)
  assert.equal((await send({ action: 'publish', kind: 'ballot' })).status, 409)
  await send({ action: 'draft', kind: 'first', body: '고친 의안', note: '시험' }); assert.equal((await send({ action: 'publish', kind: 'first' })).status, 200, '표가 없는 의안은 고칠 수 있음')
}))
test('수집 승인을 끄면 투표도 멈추고, 점검 모드에서는 모든 변경을 막음', async () => {
  await using({ vars: { COLLECTION_ENABLED: 'false' } }, async s => { assert.equal((await state(s)).phase, 'setup') })()
  await using({ vars: { MAINTENANCE: 'true' } }, async s => {
    assert.equal((await s.call('/')).status, 200)
    for (const p of ['/api/ticket', '/api/gate', '/api/vote', '/api/admin']) assert.equal((await s.call(p, { body: {} })).status, 503)
  })()
})
test('화면에 질문, 비대위 주최 안내, 실시간 공개의 한계를 표시함', using({}, async s => {
  for (const p of ['/', '/vote']) {
    const { text } = await s.call(p)
    assert.match(text, /조희대 대법원장 탄핵소추를 규탄하는 입장을 내는 데 찬성하십니까, 반대하십니까/); assert.match(text, /총학생회 비상대책위원회가 주최하는 공식 투표입니다/)
    assert.match(text, /기권/); assert.match(text, /제1호 의안에 찬성하십니까/); assert.doesNotMatch(text, /총회 전에 공개/); assert.doesNotMatch(text, /웹메일|인증번호|인증 메일/); assert.doesNotMatch(text, /찬성과 반대 수|찬성 또는 반대 선택/)
    assert.doesNotMatch(text, /개인 자격|공식 투표가 아니라|소집에 찬성하십니까|명부 내려받기/)
  }
  const privacy = (await s.call('/privacy')).text
  assert.match(privacy, /숫자 변화와 견주어 선택을 짐작할 수 있습니다/); assert.match(privacy, /가상 책임자/); assert.match(privacy, /비대위’\)이 주최하는 공식 투표입니다/); assert.match(privacy, /서버 관리 권한의 한계/); assert.match(privacy, /책임지고 처리합니다/); assert.match(privacy, /- ?현장 코드|현장 코드:/); assert.match(privacy, /바뀌는 현장 코드와 현장 위치 확인/); assert.match(privacy, /좌표는 서버로 보내지 않으며/); assert.doesNotMatch(privacy, /개인 자격|운영자도 어느 기록이|소집에 대한 찬반/); assert.match(privacy, /# ?13|13\. 변경 안내/)
}))
