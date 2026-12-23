// 찬반 투표: 시작 시각, 한 계정 한 표, 비밀 유지, 종료 후 공개
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DAY, start } from './harness.mjs'
const HOUR = DAY / 24
const using = (options, fn) => async () => { const s = await start(options); try { await fn(s) } finally { await s.stop() } }
const window = (s, from, to) => s.db.prepare('UPDATE settings SET voteOpens=?,voteCloses=?').bind(Date.now() + from, Date.now() + to).run()
const cast = (s, cookie, choice, extra) => s.call('/api/vote', { cookie, body: { choice, student: true, agree: true, sensitive: true, transfer: true, ballot: 1, privacy: 4, ...extra } })
const state = async (s, cookie) => (await s.call('/api/vote', { cookie })).json
const tally = async s => Object.fromEntries((await s.db.prepare('SELECT choice,votes FROM ballot_counts').all()).results.map(r => [r.choice, r.votes]))

test('기본 시작 시각은 2026-12-28 17:00(한국 시간)이고 확정 게시 전에는 열리지 않음', using({ open: false }, async s => {
  const v = await state(s)
  assert.equal(v.opens, Date.parse('2026-12-28T17:00:00+09:00')); assert.equal(v.closes, Date.parse('2026-12-28T23:59:00+09:00'))
  await window(s, -HOUR, HOUR)
  assert.equal((await state(s)).phase, 'setup')
  assert.equal((await s.requestCode('a@syuin.ac.kr')).status, 503)
}))
test('시작 전에는 거부하고 시작 시각부터 받음', using({}, async s => {
  const c = await s.login('a@syuin.ac.kr')
  assert.equal((await state(s)).phase, 'before'); assert.equal((await cast(s, c, 'yes')).status, 403)
  await window(s, -1000, HOUR)
  assert.equal((await cast(s, c, 'yes')).status, 200)
}))
test('소집 서명이 끝나고 명부를 파기한 뒤에도 투표용 로그인이 됨', using({}, async s => {
  await s.db.prepare('UPDATE settings SET closes=?,purged=?').bind(Date.now() - DAY, Date.now()).run()
  assert.equal((await s.requestCode('a@syuin.ac.kr')).status, 503)
  await window(s, -1000, HOUR)
  assert.equal((await cast(s, await s.login('a@syuin.ac.kr'), 'no')).status, 200)
}))
test('한 계정 한 표, 동시 요청과 선택 변경도 막음', using({}, async s => {
  await window(s, -1000, HOUR)
  const c = await s.login('a@syuin.ac.kr')
  const rs = await Promise.all(['yes', 'no', 'yes', 'no', 'yes'].map(x => cast(s, c, x)))
  assert.deepEqual(rs.map(r => r.status).sort(), [200, 409, 409, 409, 409])
  assert.equal((await cast(s, c, 'no')).status, 409)
  const t = await tally(s); assert.equal(t.yes + t.no, 1); assert.equal(await s.count('ballot_voters'), 1)
  assert.equal((await cast(s, await s.login('b@syuin.ac.kr'), 'no')).status, 200)
  assert.equal((await state(s)).turnout, 2)
}))
test('인증, 출처, 동의, 문서 버전, 선택값 확인', using({}, async s => {
  await window(s, -1000, HOUR)
  const c = await s.login('a@syuin.ac.kr')
  assert.equal((await cast(s, undefined, 'yes')).status, 401)
  assert.equal((await s.call('/api/vote', { cookie: c, headers: { origin: 'https://evil.test' }, body: { choice: 'yes' } })).status, 403)
  for (const k of ['student', 'agree', 'sensitive', 'transfer']) assert.equal((await cast(s, c, 'yes', { [k]: false })).status, 400)
  for (const choice of ['', 'abstain', null, ['yes']]) assert.equal((await cast(s, c, choice)).status, 400)
  assert.equal((await cast(s, c, 'yes', { ballot: 9 })).status, 409); assert.equal((await cast(s, c, 'yes', { privacy: 3 })).status, 409)
  assert.deepEqual(await tally(s), { yes: 0, no: 0 }); assert.equal(await s.count('ballot_voters'), 0)
}))
test('개인별 선택은 DB 어디에도 없고 진행 중 합계는 관리자에게도 보이지 않음', using({}, async s => {
  await window(s, -1000, HOUR)
  const a = await s.admin(), c = await s.login('a@syuin.ac.kr')
  await cast(s, c, 'yes')
  const row = await s.db.prepare('SELECT * FROM ballot_voters').first()
  assert.deepEqual(Object.keys(row).sort(), ['account', 'consentVersion', 'token']); assert.equal(row.token, '')
  assert.equal(row.consentVersion, 'ballot-1/privacy-4/sensitive/transfer')
  await assert.rejects(s.db.prepare('SELECT rowid FROM ballot_voters').all(), '투표 순서가 남지 않아야 함')
  for (const v of [await state(s, c), (await s.call('/api/admin', { cookie: a })).json.vote]) { assert.equal(v.result, null); assert.equal(v.turnout, 1) }
  assert.equal((await state(s, c)).voted, true)
  assert.equal((await s.call('/api/admin', { cookie: a, body: { action: 'vote-result' } })).status, 409)
  assert.doesNotMatch(JSON.stringify((await s.call('/api/admin', { cookie: a })).json.audit), /yes|찬성/)
}))
test('종료 후 관리자가 공개해야 결과가 보이고 투표 기록은 자동 삭제', using({}, async s => {
  await window(s, -1000, HOUR)
  const a = await s.admin(), send = body => s.call('/api/admin', { cookie: a, body }), c = await s.login('a@syuin.ac.kr')
  await cast(s, c, 'yes'); await cast(s, await s.login('b@syuin.ac.kr'), 'no')
  await s.cron(); assert.equal(await s.count('ballot_voters'), 2, '진행 중에는 유지')
  await s.db.prepare('UPDATE settings SET voteCloses=?').bind(Date.now() - 1).run()
  assert.equal((await cast(s, await s.login('c@syuin.ac.kr'), 'yes')).status, 403)
  let v = await state(s); assert.deepEqual([v.phase, v.turnout, v.result], ['closed', 2, null])
  assert.deepEqual((await s.call('/api/admin', { cookie: a })).json.vote.result, { yes: 1, no: 1 })
  await s.cron(); assert.equal(await s.count('ballot_voters'), 0)
  assert.equal((await send({ action: 'vote-settings', opens: Date.now() - HOUR, closes: Date.now() + HOUR })).status, 409, '끝난 투표 재개 불가')
  assert.equal((await send({ action: 'vote-result' })).status, 200)
  v = await state(s); assert.deepEqual(v.result, { yes: 1, no: 1 })
  assert.match((await s.call('/vote')).text, /투표 결과/)
}))
test('투표가 시작되면 시작 시각과 안건을 고정하고 종료 시각만 바꿀 수 있음', using({}, async s => {
  const a = await s.admin(), send = body => s.call('/api/admin', { cookie: a, body }), now = Math.floor(Date.now() / 60_000) * 60_000
  const set = (opens, closes) => send({ action: 'vote-settings', opens, closes })
  assert.equal((await set(now + HOUR, now)).status, 400); assert.equal((await set(now - 2 * HOUR, now - HOUR)).status, 400)
  assert.equal((await set(now - HOUR, now + HOUR)).status, 200)
  await cast(s, await s.login('a@syuin.ac.kr'), 'yes')
  assert.equal((await set(now - 2 * HOUR, now + HOUR)).status, 409); assert.equal((await set(now - HOUR, now + 2 * HOUR)).status, 200)
  assert.equal((await send({ action: 'draft', kind: 'ballot', body: '바꾼 안건', note: '시험' })).status, 200)
  assert.equal((await send({ action: 'publish', kind: 'ballot' })).status, 409)
  assert.equal((await s.call('/api/vote', { body: {} })).status, 401)
}))
test('수집 승인을 끄면 투표도 멈춤', using({ vars: { COLLECTION_ENABLED: 'false' } }, async s => {
  await window(s, -1000, HOUR); assert.equal((await state(s)).phase, 'setup'); assert.equal((await s.requestCode('a@syuin.ac.kr')).status, 503)
}))
test('투표 중에는 한 네트워크에서 하루 한도의 절반까지 인증 메일을 보냄', using({ vars: { MAIL_DAILY_LIMIT: '100' } }, async s => {
  const ask = i => s.requestCode(`n${i}@syuin.ac.kr`).then(r => r.status), many = (from, n) => Promise.all(Array.from({ length: n }, (_, i) => ask(from + i)))
  assert.equal((await many(0, 31)).filter(x => x === 200).length, 30, '평소 10분 30통')
  await s.db.prepare('DELETE FROM request_limits').run(); await window(s, -1000, HOUR)
  assert.equal((await many(100, 51)).filter(x => x === 200).length, 50)
}))
test('메일 발송이 초당 한도에 걸리면 다시 보내고 하루 한도 초과는 재시도하지 않음', using({}, async s => {
  s.control.fail = [{ status: 429, name: 'rate_limit_exceeded' }]
  assert.equal((await s.requestCode('a@syuin.ac.kr')).status, 200); assert.equal(s.mails.length, 1)
  s.control.fail = [{ status: 429, name: 'daily_quota_exceeded' }]
  assert.equal((await s.requestCode('b@syuin.ac.kr')).status, 502); assert.equal(s.mails.length, 1)
}))
