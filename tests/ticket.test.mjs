// 입장 QR과 투표권: 한 QR은 한 명만, 투표권은 복구 코드로 다시 쓰고, 누가 받았는지는 남기지 않는다.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { ENTRY, TICKET, clean, group, random } from '../lib/code.ts'
import { DAY, start } from './harness.mjs'

let s, admin
before(async () => { s = await start(); admin = await s.admin() })
after(() => s.stop())
const post = (body, c = admin) => s.call('/api/admin', { cookie: c, body })
const check = ticket => s.call('/api/ticket', { body: { action: 'check', ticket } })

test('코드 형식: 헷갈리는 글자가 없고, 옮겨 적은 모양이 달라도 읽음', () => {
  const t = random(TICKET); assert.match(t, /^[A-HJ-NP-Z2-9]{12}$/); assert.equal(clean(group(t).toLowerCase(), TICKET), t); assert.equal(group('ABCDEFGHJKLM'), 'ABCD-EFGH-JKLM')
  assert.equal(new Set(Array.from({ length: 2000 }, () => random(ENTRY))).size, 2000)
  for (const bad of [t + 'A', t.slice(1), t.slice(1) + '0', null, 1, {}, '']) assert.equal(clean(bad, TICKET), '')
})
test('QR을 찍으면 투표권을 받고 같은 QR은 다시 쓸 수 없음', async () => {
  const entry = await s.entry(), mine = random(TICKET), r = await s.claim(entry, mine)
  assert.equal(r.status, 200); assert.equal(r.setCookie, null, '참여자에게 쿠키를 쓰지 않음'); assert.deepEqual((await check(group(mine))).json.voted, [])
  assert.equal((await s.claim(entry, random(TICKET))).status, 409); assert.equal((await s.claim(entry, mine)).status, 200, '응답을 받지 못한 사람이 다시 요청해도 됨')
  const other = await s.entry(); assert.equal((await s.claim(other, mine)).status, 200)
  assert.equal(await s.db.prepare('SELECT status FROM tickets WHERE code=?').bind(other).first('status'), 'ACTIVE', '이미 받은 사람이 새 QR을 쓰지 않음')
  for (const [e, t] of [['', mine], [entry, ''], [random(ENTRY).slice(1), mine], [{ a: 1 }, mine]]) assert.equal((await s.claim(e, t)).status, 400)
  assert.equal((await s.claim(random(ENTRY), random(TICKET))).status, 409, '없는 QR')
})
test('여러 명이 같은 QR을 동시에 찍어도 한 명만 받음', async () => {
  const entry = await s.entry(), all = await Promise.all(Array.from({ length: 12 }, () => s.claim(entry, random(TICKET))))
  assert.deepEqual([all.filter(r => r.status === 200).length, all.filter(r => r.status === 409).length], [1, 11])
})
test('주소를 여는 것만으로는 QR이 소진되지 않음(메신저 미리보기)', async () => {
  const entry = await s.entry(), r = await s.call('/join?c=' + entry)
  assert.equal(r.status, 200); assert.match(r.headers.get('cache-control'), /no-store/); assert.match(r.headers.get('referrer-policy') ?? '', /no-referrer|same-origin/)
  assert.equal((await s.call('/api/ticket?c=' + entry)).status, 405); assert.equal((await s.claim(entry, random(TICKET))).status, 200)
})
test('QR 코드나 DB 값으로는 투표할 수 없음', async () => {
  const entry = await s.entry(), mine = random(TICKET)
  assert.equal((await check(entry)).status, 404); await s.claim(entry, mine)
  const saved = (await s.db.prepare(`SELECT code FROM tickets WHERE status='USED'`).all()).results.map(r => r.code)
  assert.ok(saved.every(c => /^[0-9a-f]{64}$/.test(c))); for (const c of [entry, saved[0], saved[0].slice(0, 12).toUpperCase(), random(TICKET), '', null]) assert.equal((await s.cast(c, 'yes')).status, 401)
})
test('다른 출처·형식의 요청 차단', async () => {
  const entry = await s.entry(), body = { action: 'claim', entry, ticket: random(TICKET) }
  for (const headers of [{ origin: 'https://evil.example' }, { origin: 'null' }, { 'x-syu': '' }, { 'content-type': 'text/plain' }]) assert.equal((await s.call('/api/ticket', { body, headers })).status, 403)
  for (const raw of ['{', '[]', 'null', '"x"', 'x'.repeat(9000)]) assert.equal((await s.call('/api/ticket', { body: raw })).status, 400)
  assert.equal((await s.claim(entry, random(TICKET))).status, 200)
})
test('투표권은 관리자가 미리 한꺼번에 만들고, 만든 시각과 순서를 남기지 않음', async () => {
  const t = await start({ open: false })
  try {
    const a = await t.admin(), send = body => t.call('/api/admin', { cookie: a, body })
    for (const count of [0, -1, 1.5, 10_001, 'x', undefined]) assert.equal((await send({ action: 'tickets', count })).status, 400)
    assert.equal((await send({ action: 'tickets', count: 1500 })).status, 200); assert.equal(await t.count('tickets'), 1500)
    assert.equal((await send({ action: 'tickets', count: 9000 })).status, 409); assert.equal(await t.count('tickets'), 1500, '한도를 넘으면 하나도 만들지 않음')
    await assert.rejects(t.db.prepare('SELECT rowid FROM tickets').all()); await assert.rejects(t.db.prepare('SELECT rowid FROM ticket_votes').all())
    const cols = (await t.db.prepare(`SELECT name FROM pragma_table_info('tickets') UNION ALL SELECT name FROM pragma_table_info('ticket_votes')`).all()).results.map(r => r.name)
    assert.deepEqual(cols, ['code', 'status', 'held', 'ticket', 'poll', 'once', 'consent'])
    assert.ok((await t.db.prepare('SELECT code FROM tickets').all()).results.every(r => clean(r.code, ENTRY)))
    // 처리방침을 게시하기 전에는 나눠 주지 않는다.
    const { code } = await t.db.prepare('SELECT code FROM tickets LIMIT 1').first(); assert.equal((await t.claim(code, random(TICKET))).status, 503)
    assert.equal((await send({ action: 'publish', kind: 'privacy' })).status, 200); assert.equal((await t.claim(code, random(TICKET))).status, 200)
    const log = JSON.stringify((await t.db.prepare('SELECT * FROM audit_log').all()).results); assert.ok(!log.includes(code)); assert.match(log, /1500장/)
    assert.deepEqual((await t.call('/api/admin', { cookie: a })).json.tickets, { left: 1499, used: 1 })
    assert.equal((await send({ action: 'tickets-reset' })).status, 200); assert.equal(await t.count('tickets'), 0); assert.equal((await send({ action: 'tickets-reset' })).status, 409)
  } finally { await t.stop() }
})
test('입장 QR 화면: 전용 쿠키로만 열리고, 여러 화면이 서로 다른 QR을 띄움', async () => {
  const t = await start()
  try {
    const a = await t.admin(), send = body => t.call('/api/admin', { cookie: a, body }), gate = (cookie, entry, extra) => t.call('/api/gate', { cookie, body: { entry, ...extra } })
    await send({ action: 'tickets', count: 4 })
    const r = await send({ action: 'gate' }); assert.match(r.setCookie, /^__Host-syu_gate=[0-9a-f]{64}; HttpOnly; Secure; SameSite=Strict; Path=\/; Max-Age=43200$/)
    for (const c of [undefined, a, '__Host-syu_gate=' + 'a'.repeat(64)]) assert.equal((await gate(c, null)).status, 401)
    assert.equal((await t.call('/api/admin', { cookie: r.cookie.replace('gate', 'admin') })).status, 401)
    const one = (await gate(r.cookie, null, { count: true })).json, two = (await gate(r.cookie, null)).json
    assert.deepEqual([one.left, one.used, two.left], [4, 0, undefined]); assert.notEqual(one.entry, two.entry); assert.equal((await gate(r.cookie, one.entry)).json.entry, one.entry, '쓰기 전에는 그대로')
    // 사용한 순간 담당자 화면에만 알린다.
    const listen = async (path, cookie) => { const w = await t.mf.dispatchFetch('http://localhost' + path, { headers: { Upgrade: 'websocket', Origin: 'http://localhost', ...(cookie && { cookie }) } }); const got = []; w.webSocket?.accept(); w.webSocket?.addEventListener('message', e => got.push(JSON.parse(e.data))); return { status: w.status, got } }
    assert.equal((await listen('/api/gate/live')).status, 401); assert.equal((await listen('/api/gate/live', a)).status, 401)
    const staff = await listen('/api/gate/live', r.cookie), pub = await listen('/api/live'); assert.equal(staff.status, 101)
    await t.claim(one.entry, random(TICKET)); await new Promise(f => setTimeout(f, 150)); assert.deepEqual(staff.got, [{ used: one.entry }]); assert.deepEqual(pub.got, [])
    const next = (await gate(r.cookie, one.entry)).json.entry; assert.ok(next && ![one.entry, two.entry].includes(next))
    assert.ok((await gate(r.cookie, null)).json.entry); assert.equal((await gate(r.cookie, null)).json.entry, null, '남은 세 장을 세 화면이 띄우고 있음')
    await t.db.prepare('UPDATE tickets SET held=1').run(); assert.ok((await gate(r.cookie, null)).json.entry, '화면을 닫으면 2분 뒤 다른 화면이 씀')
    // 입장을 마감해도 받은 투표권은 남는다.
    assert.equal((await send({ action: 'tickets-close' })).status, 200); assert.equal((await gate(r.cookie, null, { count: true })).json.used, 1); assert.equal((await t.claim(two.entry, random(TICKET))).status, 409)
  } finally { await t.stop() }
})
test('남은 QR이 하나일 때 여러 화면이 동시에 요청해도 한 화면만 받음', async () => {
  const t = await start()
  try {
    const cookie = (await t.call('/api/admin', { cookie: await t.admin(), body: { action: 'gate' } })).cookie; await t.entry()
    const got = await Promise.all(Array.from({ length: 6 }, () => t.call('/api/gate', { cookie, body: {} }))); assert.equal(got.filter(r => r.json.entry).length, 1)
  } finally { await t.stop() }
})
test('투표가 시작된 뒤에는 투표권을 모두 지울 수 없음', async () => {
  await s.enter(); const n = await s.count('tickets'); assert.equal((await post({ action: 'tickets-reset' })).status, 409); assert.equal(await s.count('tickets'), n)
})
test('모든 의안이 끝나면 투표권도 삭제하고, 열지 않은 의안이 있으면 하루 뒤 삭제', async () => {
  const t = await start(), now = Date.now()
  try {
    await t.enter(); await t.poll('first', { opens: null, closes: null }); await t.poll('ballot', { closes: now - 1000 })
    await t.cron(now); assert.equal(await t.count('tickets'), 1, '다음 의안에 써야 함')
    await t.cron(now + DAY); assert.equal(await t.count('tickets'), 0)
    await t.enter(); await t.poll('first', { opens: now - 5000, closes: null }); await t.cron(now + 5 * DAY); assert.equal(await t.count('tickets'), 1, '진행 중에는 유지')
    await t.poll('first', { closes: now - 10 }); await t.cron(now); assert.equal(await t.count('tickets'), 0)
  } finally { await t.stop() }
})
test('운영 설정이 없거나 승인 전이면 투표권을 나눠 주지 않음. 메일 설정은 투표와 상관없음', async () => {
  for (const [vars, ok] of [[{ COLLECTION_ENABLED: 'false' }], [{ PRIVACY_EMAIL: '' }], [{ AUTH_SECRET: 'short' }], [{ RESEND_API_KEY: '' }, true]]) {
    const t = await start({ vars })
    try {
      assert.equal((await t.call('/api/vote')).json.polls[0].phase, ok ? 'open' : 'setup', JSON.stringify(vars)); assert.equal((await t.claim(await t.entry(), random(TICKET))).status, ok ? 200 : 503)
    } finally { await t.stop() }
  }
})
