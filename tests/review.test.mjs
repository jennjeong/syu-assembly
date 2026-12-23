// 독립 검토에서 발견한 문제의 재발 방지 테스트
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DAY, start } from './harness.mjs'
const using = (options, fn) => async () => { const s = await start(options); try { await fn(s) } finally { await s.stop() } }
const settings = async (s, cookie, change) => {
  const now = (await s.call('/api/admin', { cookie })).json.settings
  return s.call('/api/admin', { cookie, body: { action: 'settings', opens: now.opens, closes: now.closes, retention: now.retention, ...change } })
}

test('과거 종료일 입력으로 명부가 삭제되지 않고, 기간 단축은 확인 문구가 필요', using({}, async s => {
  const a = await s.admin(), now = Date.now()
  await s.sign(await s.login('a@syuin.ac.kr'))
  assert.equal((await settings(s, a, { opens: now - 30 * DAY, closes: now - 18 * DAY })).status, 400)
  const { closes } = (await s.call('/api/sign')).json
  assert.equal((await settings(s, a, { closes: closes - 3_600_000 })).status, 400, '확인 문구 없음')
  assert.equal((await settings(s, a, { retention: 0 })).status, 400, '확인 문구 없음')
  await s.cron(); assert.equal(await s.count('signatures'), 1)
  assert.equal((await settings(s, a, { closes: closes - 3_600_000, confirm: '기간 단축' })).status, 200)
}))
test('서명이 한 건도 없던 시험 기간이 끝나도 사이트가 영구 종료되지 않음', using({}, async s => {
  const a = await s.admin(), now = Date.now()
  await s.db.prepare('UPDATE settings SET closes=?,retention=0').bind(now - 3_600_000).run()
  await s.cron()
  assert.equal((await s.call('/api/sign')).json.phase, 'closed')
  assert.equal((await settings(s, a, { opens: now - 1000, closes: now + DAY, retention: 7 })).status, 200)
  assert.equal((await s.call('/api/sign')).json.phase, 'open')
}))
test('메일 한도가 소진돼도 서명자는 철회할 수 있고, 응답으로 서명 여부를 알 수 없음', using({ vars: { MAIL_DAILY_LIMIT: '10' } }, async s => {
  await s.sign(await s.login('signer@syuin.ac.kr'))
  for (let i = 0; i < 7; i++) await s.requestCode(`x${i}@syuin.ac.kr`, { ip: `198.51.100.${i}` })
  await s.db.prepare('UPDATE request_limits SET expires=0 WHERE expires<?').bind(Date.now() + 61_000).run()
  const mails = s.mails.length
  const other = await s.requestCode('nobody@syuin.ac.kr', { ip: '203.0.113.1' }), signer = await s.requestCode('signer@syuin.ac.kr', { ip: '203.0.113.2' })
  assert.deepEqual([other.status, other.text], [signer.status, signer.text])
  assert.equal(other.json.limited, true)
  for (let i = 0; i < 40 && s.mails.length === mails; i++) await new Promise(r => setTimeout(r, 50))
  assert.deepEqual(s.mails.slice(mails).map(m => m.to[0]), ['signer@syuin.ac.kr'])
  const ok = await s.call('/api/auth', { body: { action: 'verify', email: 'signer@syuin.ac.kr', code: s.codeOf('signer@syuin.ac.kr') } })
  assert.equal((await s.call('/api/sign', { cookie: ok.cookie, body: { action: 'withdraw' } })).status, 200)
  assert.equal(await s.count('signatures'), 0)
}))
test('한 IP가 하루 발송량의 절반을 넘게 쓰지 못함', using({ vars: { MAIL_DAILY_LIMIT: '20' } }, async s => {
  const r = []
  for (let i = 0; i < 11; i++) r.push((await s.requestCode(`y${i}@syuin.ac.kr`)).status)
  assert.deepEqual([r.slice(0, 10).every(v => v === 200), r[10]], [true, 429])
}))
test('수집 승인을 꺼도 기존 서명자는 로그인해 철회할 수 있음', using({ vars: { COLLECTION_ENABLED: 'false' } }, async s => {
  assert.equal((await s.call('/api/sign')).json.phase, 'setup')
  assert.equal((await s.requestCode('new@syuin.ac.kr')).status, 503, '서명자가 없으면 수집하지 않음')
  await s.db.prepare(`INSERT INTO signatures VALUES('${'0'.repeat(64)}','가상',1,'v','2099000001')`).run()
  assert.equal((await s.call('/api/sign')).json.phase, 'paused')
  assert.equal((await s.sign(await s.login('b@syuin.ac.kr'))).status, 403)
}))
test('점검 모드에서는 철회를 포함한 모든 변경을 막음', using({ vars: { MAINTENANCE: 'true' } }, async s => {
  assert.equal((await s.call('/')).status, 200)
  for (const p of ['/api/auth', '/api/sign', '/api/me', '/api/admin']) assert.equal((await s.call(p, { body: { action: 'withdraw' } })).status, 503)
}))
test('명부 파기 후에도 요청 결과를 확인할 수 있고, 관리자가 요청에서 바로 삭제할 수 있음', using({}, async s => {
  const a = await s.admin(), c = await s.login('r@syuin.ac.kr'), post = body => s.call('/api/admin', { cookie: a, body })
  await s.sign(await s.login('stay@syuin.ac.kr'))
  await s.sign(c)
  await s.call('/api/me', { cookie: c, body: { kind: '삭제', message: '' } })
  let [r] = (await post({ action: 'requests' })).json.requests
  assert.equal(r.signed, 1)
  assert.equal((await post({ action: 'withdraw-request', id: r.id })).json.found, true)
  assert.equal(await s.count('signatures'), 1)
  await post({ action: 'answer', id: r.id, reply: '삭제했습니다' })
  await s.db.prepare('UPDATE settings SET closes=?,retention=0').bind(Date.now() - 1).run()
  await s.cron()
  const st = (await s.call('/api/sign')).json
  assert.deepEqual([st.phase, st.canLogin], ['purged', true])
  await s.db.prepare('UPDATE request_limits SET expires=0').run()
  assert.equal((await s.call('/api/me', { cookie: await s.login('r@syuin.ac.kr') })).json.requests[0].reply, '삭제했습니다')
}))
test('화면에서 본 보유 기한보다 길어졌으면 서명을 받지 않음', using({}, async s => {
  const a = await s.admin(), c = await s.login('u@syuin.ac.kr'), until = (await s.call('/api/sign')).json.purgeAt
  assert.equal((await settings(s, a, { retention: 20 })).status, 200)
  assert.equal((await s.sign(c, { until })).status, 409)
  assert.equal((await s.sign(c)).status, 200)
  assert.match((await s.call('/api/me', { cookie: c })).json.record.consentVersion, /\/until-\d{4}-\d\d-\d\d/)
}))
test('관리자 로그인에 실패한 방문자의 IP를 남기지 않음', using({}, async s => {
  await s.call('/api/admin', { ip: '203.0.113.200', body: { action: 'login', username: 'x', password: 'x', code: '000000' } })
  assert.ok(!JSON.stringify((await s.db.prepare('SELECT * FROM audit_log').all()).results).includes('203.0.113.200'))
}))
