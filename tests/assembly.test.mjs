// 학생총회 소집 서명 전용 규칙: 1회 연장, 명부 내려받기, 게시 조건
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DAY, start, totp } from './harness.mjs'
import { percent } from '../lib/site.ts'
const using = (options, fn) => async () => { const s = await start(options); try { await fn(s) } finally { await s.stop() } }

test('미리 알린 최종 종료일까지만 연장할 수 있고 삭제일은 그대로', using({}, async s => {
  const a = await s.admin(), st = (await s.call('/api/admin', { cookie: a })).json.settings
  const set = o => s.call('/api/admin', { cookie: a, body: { action: 'settings', opens: st.opens, closes: st.closes, latest: st.closes + DAY, retention: 7, goal: 270, ...o } })
  assert.equal((await set({ latest: st.closes - 1 })).status, 400)
  assert.equal((await set({ goal: 0 })).status, 400)
  assert.equal((await set({})).status, 200)
  const until = (await s.call('/api/sign')).json.purgeAt
  assert.equal(until, st.closes + 8 * DAY)
  await s.sign(await s.login('a@syuin.ac.kr'))
  // 마감된 뒤 연장
  const past = Date.now() - 60_000
  await s.db.prepare('UPDATE settings SET closes=?').bind(past).run()
  assert.equal((await s.call('/api/sign')).json.phase, 'closed')
  assert.equal((await s.sign(await s.login('a@syuin.ac.kr', { ip: '192.0.2.9' }).catch(() => ''))).status, 401, '재발송 제한')
  assert.equal((await set({ latest: st.closes + 2 * DAY, closes: st.closes + 2 * DAY })).status, 409)
  assert.equal((await set({ closes: st.closes + DAY })).status, 200)
  const now = (await s.call('/api/sign')).json
  assert.deepEqual([now.phase, now.purgeAt], ['open', until])
  assert.equal((await s.sign(await s.login('b@syuin.ac.kr'))).status, 200)
  assert.equal((await set({ latest: st.closes })).status, 400, '최종 종료일 단축은 확인 문구 필요')
}))
test('연장 가능 기간에는 명부를 자동 파기하지 않음', using({}, async s => {
  await s.sign(await s.login('a@syuin.ac.kr'))
  const now = Date.now()
  await s.db.prepare('UPDATE settings SET closes=?,latest=?,retention=0').bind(now - DAY, now + DAY).run()
  await s.cron(); assert.equal(await s.count('signatures'), 1)
  await s.db.prepare('UPDATE settings SET latest=?').bind(now - 1).run()
  await s.cron(); assert.equal(await s.count('signatures'), 0)
}))
test('명부 내려받기는 기본으로 막힘', using({}, async s => {
  const a = await s.admin()
  await s.db.prepare('UPDATE settings SET closes=?').bind(Date.now() - 1).run()
  assert.equal((await s.call('/api/admin', { cookie: a, body: { action: 'roster', reason: '확인', code: totp(1) } })).status, 403)
}))
test('명부는 마감 후 관리자만, 번호를 다시 확인하고 기록을 남겨 내려받음', using({ vars: { ROSTER_EXPORT: 'true' } }, async s => {
  const a = await s.admin(), get = (body = {}, cookie = a) => s.call('/api/admin', { cookie, body: { action: 'roster', reason: '재학생 확인', code: totp(1), ...body } })
  await s.sign(await s.login('a@syuin.ac.kr'), { name: '가', studentNo: '2099000001' }); await s.sign(await s.login('b@syuin.ac.kr'), { name: '나', studentNo: '2099000001' })
  const student = await s.login('c@syuin.ac.kr')
  assert.equal((await get()).status, 409, '서명 중에는 불가')
  await s.db.prepare('UPDATE settings SET closes=?').bind(Date.now() - 1).run()
  assert.equal((await get({}, null)).status, 401); assert.equal((await get({}, student)).status, 401)
  assert.equal((await get({ reason: '' })).status, 400)
  assert.equal((await get({ code: '000000' })).status, 401)
  assert.equal((await get({ code: totp() })).status, 401, '로그인에 쓴 번호 재사용 불가')
  const r = await get()
  assert.equal(r.status, 200)
  assert.deepEqual(r.json.rows.map(x => [x.name, x.studentNo, x.same]), [['가', '2099000001', 2], ['나', '2099000001', 2]])
  assert.ok(!r.text.includes('account'))
  const log = (await s.call('/api/admin', { cookie: a })).json.audit[0]
  assert.deepEqual([log.action, log.detail], ['명부 내려받기', '2건, 재학생 확인'])
}))
test('소집 문구가 검토본이거나 보호책임자가 없으면 서명을 받지 않음', async () => {
  const s = await start()
  try {
    await s.db.prepare("UPDATE documents SET published=0 WHERE kind='statement'").run()
    assert.equal((await s.call('/api/sign')).json.phase, 'setup')
  } finally { await s.stop() }
  const t = await start({ vars: { PRIVACY_OFFICER: '' } })
  try { assert.equal((await t.call('/api/sign')).json.phase, 'setup') } finally { await t.stop() }
})
test('첫 화면은 소집 동의만 묻고 찬반을 유도하지 않음', using({}, async s => {
  const page = (await s.call('/')).text
  assert.match(page, /찬성이나 반대를 뜻하지 않습니다/); assert.match(page, /270/)
  assert.doesNotMatch(page, /촉구/)
}))
test('달성률은 버림으로 표시해 목표 전에는 100%가 되지 않음', using({}, async s => {
  assert.deepEqual([[0, 270], [1, 270], [135, 270], [269, 270], [270, 270], [300, 270]].map(a => percent(...a)), ['0%', '0.3%', '50%', '99.6%', '100%', '111.1%'])
  await s.db.prepare("INSERT INTO daily_stats VALUES('2026-12-24',101,0)").run()
  assert.match((await s.call('/')).text, /37\.4%/)
}))
