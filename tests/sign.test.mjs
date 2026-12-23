import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { DAY, start } from './harness.mjs'

let s
before(async () => { s = await start() })
after(() => s.stop())
const total = async () => (await s.call('/api/sign')).json.total
const consistent = async () => assert.equal(await total(), await s.count('signatures'), '집계와 명부가 일치')

test('로그인 없이 서명할 수 없음', async () => {
  assert.equal((await s.sign(undefined)).status, 401)
  assert.equal((await s.sign('__Host-syu_session=' + 'a'.repeat(64))).status, 401)
})
test('동의 항목과 입력값 검증', async () => {
  const cookie = await s.login('consent@syuin.ac.kr')
  for (const key of ['student', 'agree', 'sensitive', 'transfer']) {
    assert.equal((await s.sign(cookie, { [key]: false })).status, 400, key)
    assert.equal((await s.sign(cookie, { [key]: 'true' })).status, 400, key)
  }
  for (const extra of [{ name: ' ' }, { name: 'x'.repeat(51) }, { name: 1 }, { studentNo: '' }, { studentNo: '12345' }, { studentNo: '=1+12345' }, { studentNo: 2099000001 }]) assert.equal((await s.sign(cookie, extra)).status, 400)
  assert.equal(await s.count('signatures'), 0)
})
test('서명, 중복 차단, 열람, 정정, 철회, 재참여', async () => {
  const cookie = await s.login('flow@syuin.ac.kr'), name = `O'Brien"); DROP TABLE signatures;--<script>`
  assert.equal((await s.sign(cookie, { name })).status, 200)
  assert.equal(await total(), 1)
  assert.equal((await s.sign(cookie)).status, 409)
  const mine = (await s.call('/api/me', { cookie })).json
  assert.equal(mine.record.name, name)
  assert.match(mine.record.consentVersion, /^statement-2\/privacy-4\/sensitive\/transfer\/until-\d{4}-\d\d-\d\d$/)
  assert.equal((await s.call('/api/sign', { cookie, body: { action: 'correct', name: '정정', studentNo: '학번' } })).status, 400)
  assert.equal((await s.call('/api/sign', { cookie, body: { action: 'correct', name: '정정', studentNo: '2099000009' } })).status, 200)
  const fixed = (await s.call('/api/me', { cookie })).json.record
  assert.deepEqual([fixed.name, fixed.studentNo], ['정정', '2099000009'])
  assert.match(fixed.consentVersion, /\/transfer\/until-[\d-]{10}\/edited-[^/]+$/)
  assert.equal((await s.call('/api/sign', { cookie, body: { action: 'withdraw' } })).status, 200)
  assert.equal(await s.count('signatures'), 0); await consistent()
  await s.call('/api/sign', { cookie, body: { action: 'withdraw' } })
  await consistent()
  assert.equal((await s.sign(cookie)).status, 200, '모집 중 재참여')
  await consistent()
})
test('동시 제출과 동시 철회에도 한 번만 반영', async () => {
  const cookie = await s.login('race@syuin.ac.kr'), before = await total()
  const all = await Promise.all(Array.from({ length: 10 }, () => s.sign(cookie)))
  assert.deepEqual([all.filter(r => r.status === 200).length, all.filter(r => r.status === 409).length], [1, 9])
  assert.equal(await total(), before + 1); await consistent()
  await Promise.all(Array.from({ length: 5 }, () => s.call('/api/sign', { cookie, body: { action: 'withdraw' } })))
  assert.equal(await total(), before); await consistent()
})
test('문서가 바뀌면 이전 버전 동의로 제출할 수 없음', async () => {
  const cookie = await s.login('version@syuin.ac.kr')
  assert.equal((await s.sign(cookie, { privacy: 2 })).status, 409)
  assert.equal((await s.sign(cookie, { statement: 0 })).status, 409)
})
test('일반 응답에 개인정보가 노출되지 않음', async () => {
  const cookie = await s.login('secret@syuin.ac.kr')
  await s.sign(cookie, { name: '비공개이름', studentNo: '2099777777' })
  for (const path of ['/', '/api/sign', '/privacy', '/api/me', '/api/admin', '/admin']) {
    const r = await s.call(path)
    assert.doesNotMatch(r.text, /비공개이름|2099777777|secret@/, path)
    assert.equal(r.headers.get('cache-control'), 'private, no-store, no-transform', path)
  }
  assert.deepEqual(Object.keys((await s.call('/api/sign')).json).sort(), ['canLogin', 'closes', 'contact', 'goal', 'latest', 'login', 'opens', 'phase', 'purgeAt', 'signed', 'total', 'vote'])
  const other = await s.login('other@syuin.ac.kr')
  assert.equal((await s.call('/api/me', { cookie: other })).json.record, null)
})
test('모집 전·일시정지·종료 상태에서 서명 차단, 철회는 허용', async () => {
  const cookie = await s.login('phase@syuin.ac.kr'), leaving = await s.login('leaving@syuin.ac.kr'), now = Date.now()
  await s.sign(leaving)
  const set = (opens, closes, paused) => s.db.prepare('UPDATE settings SET opens=?,closes=?,paused=?').bind(opens, closes, paused).run()
  await set(now + DAY, now + 2 * DAY, 0)
  assert.equal((await s.sign(cookie)).status, 403)
  assert.equal((await s.requestCode('early@syuin.ac.kr')).status, 503)
  await set(now - DAY, now + DAY, 1)
  assert.equal((await s.sign(cookie)).status, 403)
  await set(now - DAY, now - 1, 0)
  assert.equal((await s.sign(cookie)).status, 403)
  assert.equal((await s.requestCode('late@syuin.ac.kr')).status, 200, '철회를 위한 로그인')
  const before = await total()
  assert.equal((await s.call('/api/sign', { cookie: leaving, body: { action: 'withdraw' } })).status, 200)
  assert.equal(await total(), before - 1); await consistent()
  await set(now - DAY, now + DAY, 0)
})
test('보안 헤더와 HTTPS 전환', async () => {
  const r = await s.call('/'), csp = r.headers.get('content-security-policy')
  const nonce = csp.match(/'nonce-([^']+)'/)[1]
  assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval|\*/)
  for (const tag of r.text.match(/<script\b[^>]*>/g)) assert.ok(tag.includes(`nonce="${nonce}"`) || /src="\//.test(tag), tag)
  assert.notEqual((await s.call('/')).headers.get('content-security-policy'), csp, 'nonce는 요청마다 다름')
  for (const [k, v] of [['x-frame-options', 'DENY'], ['x-content-type-options', 'nosniff'], ['referrer-policy', 'no-referrer']]) assert.equal(r.headers.get(k), v)
  assert.match(r.headers.get('strict-transport-security'), /max-age=31536000/)
  assert.equal(r.headers.get('access-control-allow-origin'), null)
  const http = await s.mf.dispatchFetch('http://syu-statement.example/privacy?v=3', { redirect: 'manual' })
  assert.deepEqual([http.status, http.headers.get('location')], [301, 'https://syu-statement.example/privacy?v=3'])
  assert.equal((await s.call('/_next/image?url=/court.webp&w=640&q=75')).status, 404)
})
test('DB 오류가 내부 정보를 노출하지 않음', async () => {
  await s.db.prepare('ALTER TABLE daily_stats RENAME TO hidden_stats').run()
  const r = await s.call('/api/sign')
  await s.db.prepare('ALTER TABLE hidden_stats RENAME TO daily_stats').run()
  assert.equal(r.status, 500)
  assert.doesNotMatch(r.text, /daily_stats|SQL|D1_|at /)
})
