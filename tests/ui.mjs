// 실제 브라우저(Chromium) 화면 점검. Playwright가 설치된 환경에서 실행한다.
// 네 부분을 따로 실행할 수 있다: node tests/ui.mjs home|vote|entry|admin. 이름을 빼면 모두 실행한다.
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { ENTRY, clean } from '../lib/code.ts'
import { start, totp } from './harness.mjs'
const { chromium } = createRequire(import.meta.url)('playwright')
const WIDTHS = [320, 360, 375, 390, 393, 402, 430, 440, 768, 1024, 1280, 1440, 1920], out = 'test-results/'
mkdirSync(out, { recursive: true })
const HALL = { latitude: 37.6439271, longitude: 127.1055381, accuracy: 25 }
const PARTS = ['home', 'vote', 'entry', 'admin'], only = process.argv[2], port = 8899 + (PARTS.indexOf(only) + 1), part = name => !only || only === name
assert.ok(!only || PARTS.includes(only), '알 수 없는 부분: ' + only)
const s = await start({ port }), browser = await chromium.launch(), base = 'http://localhost:' + port, problems = []

async function open(width, path = '/', { height = width < 700 ? 780 : 900, ticket, userAgent } = {}) {
  const ctx = await browser.newContext({ userAgent, viewport: { width, height }, hasTouch: width < 1024, isMobile: width < 700, locale: 'ko-KR', reducedMotion: [390, 1440].includes(width) ? 'reduce' : 'no-preference', permissions: ['clipboard-read', 'clipboard-write', 'geolocation'], geolocation: HALL })
  if (ticket) await ctx.addInitScript(t => localStorage.setItem('syu-ticket', t), ticket)
  const page = await ctx.newPage()
  page.on('console', m => { if (m.type() === 'error' && !/status of 4\d\d/.test(m.text())) problems.push(`${width} ${path} console: ${m.text().slice(0, 250)}`) })
  page.on('pageerror', e => problems.push(`${width} ${path} error: ${e.message}`))
  await page.goto(base + path, { waitUntil: 'networkidle' })
  return page
}
async function audit(page, where) {
  await page.evaluate(() => Promise.all(document.getAnimations().map(a => a.finished.catch(() => {})))) // 메뉴가 미끄러져 들어온 뒤에 잰다.
  problems.push(...(await page.evaluate(where => {
    const bad = [], root = document.querySelector('dialog[open]') ?? document.body, vw = document.documentElement.clientWidth
    if (document.documentElement.scrollWidth > vw) bad.push('가로 넘침 ' + document.documentElement.scrollWidth)
    for (const e of root.querySelectorAll('.paper,.paper>*,.gate>*,.count,.tally li,.sides,.steps li,.bar>*,.hero dd')) { const r = e.getBoundingClientRect(); if (r.left < -1 || r.right > vw + 1) bad.push('화면 밖 ' + e.className + ' ' + Math.round(r.right)) }
    for (const e of root.querySelectorAll('.tally ul')) if (e.scrollWidth > e.clientWidth) bad.push('현황 줄 넘침 ' + e.textContent)
    if (root !== document.body && root.scrollWidth > root.clientWidth) bad.push('모달 가로 넘침')
    for (const e of root.querySelectorAll('button,.go,.share,.brand,summary,nav a,select,input:not([type=checkbox],[type=radio]),textarea')) {
      const r = e.getBoundingClientRect()
      if (!r.width) continue
      if (r.height < 44) bad.push(`터치 높이 ${Math.round(r.height)} ${e.textContent.slice(0, 15) || e.name}`)
      if (r.left < 0 || r.right > vw + 1) bad.push('화면 밖 ' + e.textContent.slice(0, 15))
      if (/INPUT|TEXTAREA|SELECT/.test(e.tagName) && parseFloat(getComputedStyle(e).fontSize) < 16) bad.push('입력 글자 16px 미만 ' + e.name)
    }
    for (const e of root.querySelectorAll('p,li,dd,dt,label,small,span')) if (e.getClientRects().length && parseFloat(getComputedStyle(e).fontSize) < 12) bad.push('작은 글자 ' + e.textContent.slice(0, 15))
    return bad.map(b => where + ': ' + b)
  }, where)))
}
/** 창을 열어도 누르지 않은 단추가 저절로 골라지지 않아야 한다. 사파리는 골라진 단추에 테두리를 그린다. */
async function quiet(page, where) { const on = await page.evaluate(() => document.activeElement.tagName + ' ' + getComputedStyle(document.activeElement).outlineStyle); if (on !== 'DIALOG none') problems.push(`${where}: 저절로 골라진 곳 ${on}`) }
const dialog = p => p.locator('dialog[open]')

async function flow(width) {
  const page = await open(width), d = dialog(page)
  await page.locator('.tally header b').first().waitFor(); await audit(page, `${width} 첫 화면`)
  if ([320, 390, 768, 1440].includes(width)) await page.screenshot({ path: `${out}home-${width}.png` })
  if ([390, 1440].includes(width)) await page.screenshot({ path: `${out}home-full-${width}.png`, fullPage: true })
  // 넓은 화면은 머리글의 항목을, 좁은 화면은 메뉴를 쓴다.
  const wide = width >= 1200, menu = page.getByRole('button', { name: '메뉴', exact: true }), nav = page.getByRole('navigation', { name: '바로가기' })
  assert.equal(await menu.isVisible(), !wide); assert.equal(await nav.isVisible(), wide)
  if (!wide) { await menu.click(); await quiet(page, `${width} 메뉴`); if (width === 390) await page.screenshot({ path: `${out}menu-390.png` }); await audit(page, `${width} 메뉴`); await page.keyboard.press('Tab'); assert.equal(await page.evaluate(() => document.activeElement.matches(':focus-visible') && document.activeElement.textContent), '메뉴 닫기', '키보드로는 첫 단추부터 테두리가 보임'); await d.getByRole('link', { name: '참여 순서' }).click() }
  // 메뉴로 이동하면 앞 구역은 보이지 않고 제목이 머리글 아래에 보인다.
  for (const name of ['투표 안건', '참여 순서', '투표 현황', '익명 처리', '투표 일정', '자주 묻는 질문']) {
    if (wide) { await page.evaluate(() => scrollBy({ top: -60, behavior: 'instant' })); await nav.getByRole('link', { name }).click() } else { await menu.click(); await d.getByRole('link', { name }).click() }
    const at = () => page.evaluate(() => { const s = document.querySelector(location.hash || 'main'), t = s.querySelector('h2'); return { top: s.getBoundingClientRect().top, tag: t.getBoundingClientRect().top, bar: document.querySelector('.bar').getBoundingClientRect().bottom } })
    let p; for (let i = 0; i < 40; i++) { p = await at(); if (p.top <= 1 && p.top > -40 && p.bar > 40 && p.tag > p.bar + 10 && p.tag < p.bar + 90) break; p.late = true; await page.waitForTimeout(100) }
    if (p.late) problems.push(`${width} 메뉴 이동 ${name}: ${JSON.stringify(p)}`)
  }
  assert.equal(await page.locator('#guide li').count(), 5); assert.equal(await page.locator('.days li').count(), 3, '일정의 날짜 세 개'); assert.equal(await page.locator('.facts > div').count(), 7)
  await page.getByText('기권하면 어떻게 되나요?').click(); await page.getByText(/따로 셉니다/).waitFor(); assert.equal(await page.locator('#faq details[open]').count(), 1, '질문은 하나만 펼쳐짐')
  await page.getByRole('button', { name: '개인정보 처리방침' }).click()
  await audit(page, `${width} 처리방침`)
  assert.ok(await d.evaluate(e => { e.scrollTo(0, 1e6); return e.scrollTop > 0 }), '모달 내부 스크롤')
  await page.getByLabel('닫기').click()
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' })); await page.getByRole('button', { name: '공유하기' }).click(); await quiet(page, `${width} 공유`); await audit(page, `${width} 공유`)
  await d.getByRole('button', { name: '링크 복사' }).click(); await d.getByText(/복사했습니다/).waitFor(); await page.keyboard.press('Escape')
  await page.goto(base + '/privacy', { waitUntil: 'networkidle' }); await audit(page, `${width} /privacy`)
  // 흰 바탕은 입장 QR에만 쓴다.
  await page.goto(base + '/none', { waitUntil: 'networkidle' }); await page.getByText('없는 페이지입니다').waitFor(); await audit(page, `${width} 없는 페이지`); assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(19, 28, 46)')
  if (width === 390) await page.screenshot({ path: `${out}none-390.png` })
  await page.context().close()
}
async function votePage(width) {
  const page = await open(width, '/vote', { ticket: await s.enter() })
  await page.getByRole('heading', { name: '학생총회 제1호 의안에 찬성하십니까, 반대하십니까?' }).waitFor(); await page.getByLabel('찬성', { exact: true }).waitFor(); await audit(page, `${width} 투표`)
  assert.equal(await page.getByRole('radio', { checked: true }).count(), 0, '미리 선택된 항목이 없어야 함')
  await page.locator('.ballot label').first().hover()
  assert.equal(new Set(await page.locator('.ballot label').evaluateAll(l => l.map(e => getComputedStyle(e).backgroundColor))).size, 1, '고르기 전에는 세 칸이 똑같이 보여야 함')
  await page.getByLabel(['찬성', '반대', '기권'][width % 3], { exact: true }).check()
  assert.deepEqual(await page.locator('.ballot').evaluate(async e => { await Promise.all(e.getAnimations({ subtree: true }).map(a => a.finished)); return [...e.querySelectorAll('.stamp')].map(x => +getComputedStyle(x).opacity).sort() }), [0, 0, 1], '고른 칸에만 도장이 찍혀야 함')
  for (const box of await page.getByRole('checkbox').all()) await box.check()
  if ([390, 1280].includes(width)) await page.screenshot({ path: `${out}vote-${width}.png`, fullPage: true })
  await page.getByRole('button', { name: '다음' }).click(); await page.getByRole('button', { name: '투표 확정' }).waitFor(); await audit(page, `${width} 투표 확정`)
  if (width === 390) { await page.getByLabel(/현장 코드/).fill(s.venue() === '00000' ? '11111' : '00000'); await page.getByRole('button', { name: '투표 확정' }).click(); await page.getByText(/현장 코드가 다르거나/).waitFor() }
  await page.getByLabel(/현장 코드/).fill(s.venue())
  if (width === 390) {
    // 위치가 맞지 않으면 이유를 알려 주고, 고른 선택과 코드는 그대로 둔다.
    const ctx = page.context(), go = page.getByRole('button', { name: '투표 확정' }), refuse = async (text, name) => { await go.click(); await page.getByText(text).waitFor({ timeout: 16_000 }); await audit(page, `${width} ${name}`) }
    await ctx.setGeolocation({ latitude: 37.5665851, longitude: 126.9782043, accuracy: 25 }); await refuse(/1km 안으로 확인되지/, '먼 위치')
    await ctx.setGeolocation({ ...HALL, latitude: 37.6439, longitude: 127.1055 }); await refuse(/실제 위치인지/, '꾸민 위치')
    await ctx.clearPermissions(); await refuse(/위치 권한이 꺼져/, '권한 거부'); await page.screenshot({ path: `${out}vote-denied-390.png`, fullPage: true })
    await ctx.grantPermissions(['geolocation']); await ctx.setGeolocation(HALL)
    await page.evaluate(() => { navigator.geolocation.watchPosition = f => f({ coords: {} }) }); await refuse(/확장 프로그램/, '위치 함수 변조'); await page.evaluate(() => { delete navigator.geolocation.watchPosition })
  }
  if (width === 390) await page.screenshot({ path: `${out}vote-confirm-390.png` })
  await page.getByRole('button', { name: '투표 확정' }).click(); await page.getByRole('heading', { name: '투표를 마쳤습니다' }).waitFor(); await audit(page, `${width} 투표 완료`)
  // 같은 투표권으로 다음 의안에 투표한다. 동의는 다시 받지 않는다.
  await page.getByRole('button', { name: '탄핵소추 규탄 안건 투표하기' }).click(); await page.getByRole('heading', { name: /조희대 대법원장/ }).waitFor(); assert.equal(await page.getByRole('checkbox').count(), 0)
  await audit(page, `${width} 다음 의안`); assert.equal(await page.getByRole('radio', { checked: true }).count(), 0)
  await page.getByLabel('기권', { exact: true }).check(); await page.getByRole('button', { name: '다음' }).click(); await page.getByLabel(/현장 코드/).fill(s.venue()); await page.getByRole('button', { name: '투표 확정' }).click()
  await page.getByText('모든 의안에 투표했습니다').waitFor(); await audit(page, `${width} 모두 투표`); if (width === 390) await page.screenshot({ path: `${out}vote-done-390.png` })
  await page.reload(); await page.getByText('참여할 투표가 없습니다').waitFor(); assert.equal(await page.getByText('투표함', { exact: true }).count(), 2, '새로고침해도 다시 투표할 수 없음')
  await page.context().close()
}
const each = async (name, fn) => { for (let i = 0; i < WIDTHS.length; i += 4) for (const r of await Promise.allSettled(WIDTHS.slice(i, i + 4).map(fn))) if (r.status === 'rejected') problems.push(name + ' ' + String(r.reason?.message).slice(0, 600)) }
const tally = (page, title) => page.locator('.count article', { hasText: title }).locator('li.yes')

async function voting() {
  // 시각을 정하지 않은 경우: 관리자가 누르면 기다리던 화면이 저절로 바뀐다.
  for (const id of ['first', 'ballot']) await s.poll(id, { opens: null })
  const idle = await open(390, '/vote', { ticket: await s.enter() }), admin = await s.admin(-1); await idle.getByText('투표 시작을 기다리고 있습니다').waitFor(); await audit(idle, '390 투표 대기'); await idle.screenshot({ path: `${out}vote-wait-390.png` }); await idle.waitForTimeout(500)
  assert.equal((await s.call('/api/admin', { cookie: admin, body: { action: 'begin', poll: 'first' } })).status, 200); await idle.getByLabel('찬성', { exact: true }).waitFor({ timeout: 6000 }); await idle.context().close()
  // 예약한 시각이 되면 저절로 바뀐다.
  await s.poll('first', { opens: Date.now() + 6000 })
  const wait = await open(390, '/vote', { ticket: await s.enter() }); await wait.getByText(/자동으로 바뀝니다/).waitFor(); await audit(wait, '390 투표 전')
  await wait.getByLabel('찬성', { exact: true }).waitFor({ timeout: 15_000 }); await wait.context().close(); await s.poll('ballot', { opens: Date.now() - 60_000 })
  // 새로고침하지 않아도 다른 사람의 표가 바로 숫자에 반영된다.
  const during = await open(390), voter = await s.enter()
  await during.getByRole('link', { name: '투표하기' }).first().waitFor(); await during.waitForTimeout(500)
  await s.cast(voter, 'yes'); await tally(during, '탄핵소추 규탄 안건').getByText('1표').waitFor({ timeout: 1000 }); assert.equal(await tally(during, '제1호 의안').getByText('1표').count(), 0)
  await audit(during, '390 투표 중 첫 화면'); await during.context().close()
  await each('투표', votePage)
  // 투표 종료 후 결과
  for (const id of ['first', 'ballot']) await s.poll(id, { closes: Date.now() - 1 })
  for (const w of [320, 390, 1280]) for (const [path, name] of [['/', '첫 화면'], ['/vote', '결과']]) { const done = await open(w, path); await done.getByText(name === '결과' ? '투표 결과' : '최종 결과').first().waitFor(); await audit(done, `${w} 종료 후 ${name}`); if (w === 390) await done.screenshot({ path: `${out}closed-${path === '/' ? 'home' : 'vote'}-390.png`, fullPage: true }); await done.context().close() }
}
async function joinPage(width) {
  const code = await s.entry(), page = await open(width, '/join?c=' + code), shot = name => [320, 390, 1280].includes(width) && page.screenshot({ path: `${out}${name}-${width}.png` })
  await page.getByRole('heading', { name: /복구 코드를/ }).waitFor(); await audit(page, `${width} 투표권`); await shot('join')
  const recover = await page.locator('.recover').innerText(); assert.match(recover, /^\w{4}-\w{4}-\w{4}$/); assert.ok(!page.url().includes(code), '주소에 QR 코드가 남지 않음')
  // 같은 휴대전화로 다른 QR을 찍어도 새 QR을 쓰지 않는다.
  const other = await s.entry(); await page.goto(base + '/join?c=' + other); await page.getByText('이미 투표권이 있습니다').waitFor(); await audit(page, `${width} 투표권 있음`)
  assert.equal(await s.db.prepare('SELECT status FROM tickets WHERE code=?').bind(other).first('status'), 'ACTIVE')
  // 브라우저 기록을 지워도 복구 코드로 돌아온다.
  await page.evaluate(() => localStorage.clear()); await page.goto(base + '/vote'); await page.getByRole('heading', { name: '투표권이 필요합니다' }).waitFor(); await audit(page, `${width} 투표권 없음`); await shot('recover')
  await page.getByLabel('복구 코드').fill('AAAA-AAAA-AAAA'); await page.getByRole('button', { name: '투표권 불러오기' }).click(); await page.getByText(/투표권을 찾을 수 없습니다/).waitFor()
  await page.getByLabel('복구 코드').fill(recover.toLowerCase()); await page.getByRole('button', { name: '투표권 불러오기' }).click(); await page.getByLabel('찬성', { exact: true }).waitFor()
  await page.context().close()
}
async function entrance() {
  await each('입장', joinPage)
  // 이미 쓴 QR은 이유를 알려 주고, 코드를 직접 입력할 수 있다.
  const used = await s.entry(); await s.claim(used, 'ABCDEFGHJKLM'); const late = await open(390, '/join?c=' + used); await late.getByText(/이미 사용한 QR입니다/).waitFor(); await audit(late, '390 사용한 QR'); await late.screenshot({ path: `${out}join-used-390.png` })
  await late.getByLabel('입장 코드').fill((await s.entry()).toLowerCase()); await late.getByRole('button', { name: '투표권 받기' }).click(); await late.getByRole('heading', { name: /복구 코드를/ }).waitFor(); await late.context().close()
  // 메신저 안에서는 QR을 쓰지 않고 다른 브라우저를 먼저 안내한다.
  for (const app of ['KAKAOTALK 11.0.0', 'Instagram 350.0.0']) {
    const code = await s.entry(), page = await open(390, '/join?c=' + code, { userAgent: `Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 ${app}` })
    await page.getByRole('heading', { name: /Safari나 Chrome에서/ }).waitFor(); await audit(page, '390 ' + app); if (app[0] === 'I') await page.screenshot({ path: `${out}join-inapp-390.png` })
    assert.equal(await s.db.prepare('SELECT status FROM tickets WHERE code=?').bind(code).first('status'), 'ACTIVE', app)
    await page.getByRole('button', { name: '이 앱에서 계속하기' }).click(); await page.getByRole('heading', { name: /복구 코드를/ }).waitFor(); await page.context().close()
  }
  // 입장 QR 화면: 누가 찍으면 바로 다음 QR로 바뀐다.
  await s.db.prepare('DELETE FROM tickets').run()
  const cookie = await s.admin(1); await s.call('/api/admin', { cookie, body: { action: 'tickets', count: 3 } }); const [name, value] = (await s.call('/api/admin', { cookie, body: { action: 'gate' } })).cookie.split('=')
  const g = await open(1280, '/'); await g.context().addCookies([{ name, value, domain: 'localhost', path: '/', secure: true, httpOnly: true, sameSite: 'Strict' }]); await g.goto(base + '/gate')
  const shown = async () => clean(await g.locator('.side b').innerText(), ENTRY), qr = g.getByRole('img', { name: '입장 QR 코드' }); await qr.waitFor(); await g.getByText('남은 투표권 3장').waitFor()
  for (const [w, h] of [[1920, 1080], [1280, 720], [1180, 820], [820, 1180], [390, 780]]) { await g.setViewportSize({ width: w, height: h }); await audit(g, `${w} 입장 QR`); assert.ok(await g.evaluate(() => document.documentElement.scrollHeight <= innerHeight), `${w} 입장 QR이 한 화면에 들어와야 함`); await g.screenshot({ path: `${out}gate-${w}.png` }) }
  await g.waitForTimeout(500); const one = await shown(), at = Date.now(); await s.claim(one, 'BBBBCCCCDDDD'); await g.waitForFunction(old => !document.querySelector('.side b')?.textContent.replace(/-/g, '').includes(old), one, { timeout: 2000 }); assert.ok(Date.now() - at < 2000); await g.getByText('1명에게').waitFor()
  await g.getByLabel('담당자가 누를 때만 다음 QR 보이기').check(); await s.claim(await shown(), 'BBBBCCCCDDDE'); await g.getByRole('button', { name: '다음 사람 QR 보이기' }).waitFor(); assert.equal(await qr.count(), 0); await audit(g, '390 다음 QR'); await g.getByRole('button', { name: '다음 사람 QR 보이기' }).click(); await qr.waitFor()
  await s.claim(await shown(), 'BBBBCCCCDDDF'); await g.getByText('남은 투표권이 없습니다').waitFor(); await audit(g, '390 투표권 없음'); await g.context().close()
}
async function manage() {
  const p = await open(1280, '/admin')
  for (const w of [390, 1280]) { await p.setViewportSize({ width: w, height: 900 }); await audit(p, `${w} 관리자 로그인`); await p.screenshot({ path: `${out}login-${w}.png` }) } await p.getByLabel(/인증 앱/).fill(totp()); await p.getByRole('button', { name: '로그인' }).click()
  await p.getByRole('heading', { name: '입장 투표권' }).waitFor()
  for (const w of [1280, 390, 320]) { await p.setViewportSize({ width: w, height: 900 }); await audit(p, `${w} 관리자`); if (w > 320) await p.screenshot({ path: `${out}admin-${w}.png`, fullPage: true }) }
  await p.getByRole('button', { name: '현장 코드 화면 열기' }).click(); await p.getByText(s.venue()).or(p.getByText(s.venue(-1))).waitFor()
  for (const [w, h] of [[1920, 1080], [1280, 720], [390, 780]]) { await p.setViewportSize({ width: w, height: h }); await audit(p, `${w} 현장 코드`); assert.ok(await p.evaluate(() => document.documentElement.scrollHeight <= innerHeight), `${w} 현장 코드가 한 화면에 들어와야 함`); await p.screenshot({ path: `${out}screen-${w}.png` }) }
  await p.setViewportSize({ width: 1280, height: 900 }); await p.reload(); await p.getByText('localhost:' + port).waitFor(); await p.getByText(s.venue()).or(p.getByText(s.venue(-1))).waitFor(); await p.goto(base + '/admin'); await p.getByRole('heading', { name: '입장 투표권' }).waitFor()
  await p.getByLabel('만들 투표권 수(장)').fill('30'); await p.getByRole('button', { name: '투표권 만들기' }).click(); await p.getByText('투표권을 만들었습니다.').waitFor(); await p.getByText(/남은 투표권 30장/).waitFor()
  await p.getByRole('button', { name: '입장 마감' }).click(); await audit(p, '1280 입장 마감'); await dialog(p).getByRole('button', { name: '남은 투표권 없애기' }).click(); await p.getByText('남은 투표권을 없앴습니다.').waitFor()
  const box = p.locator('#poll-ballot'); await box.getByText('시작·종료 예약').click()
  // 달력: 화살표로 다음 날, 23:59를 골라 저장하면 한국 시간으로 저장된다.
  const closes = await s.db.prepare(`SELECT closes FROM polls WHERE id='ballot'`).first('closes'), kst = new Date(closes + 9 * 3_600_000)
  await box.getByRole('button', { name: /종료 예약/ }).click()
  for (const w of [320, 390, 1280]) { await p.setViewportSize({ width: w, height: 780 }); await audit(p, `${w} 달력`); await p.screenshot({ path: `${out}calendar-${w}.png` }) }
  await dialog(p).locator('[aria-pressed=true]').focus(); await p.keyboard.press('ArrowRight'); await dialog(p).getByRole('button', { name: '23:59', exact: true }).click(); await dialog(p).getByRole('button', { name: /23:59 선택/ }).click()
  await box.getByRole('button', { name: '시각 저장' }).click(); await p.getByText('투표 시각을 저장했습니다.').waitFor()
  assert.equal(await s.db.prepare(`SELECT closes FROM polls WHERE id='ballot'`).first('closes'), Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate() + 1, 14, 59))
  await box.getByRole('button', { name: '투표 일시정지' }).click(); await p.getByText('투표를 멈췄습니다.').waitFor(); await box.getByRole('button', { name: '일시정지 해제' }).click(); await p.getByText('투표를 재개했습니다.').waitFor()
  await box.getByRole('button', { name: '투표 종료' }).click(); await dialog(p).getByRole('button', { name: '종료하기' }).click(); await p.getByText('투표를 종료했습니다.').waitFor(); await box.getByText('다시 열 수 없습니다').waitFor(); await p.locator('#poll-first').getByRole('button', { name: '투표 종료' }).waitFor()
}
try {
  // 표가 많이 들어와도 현황이 한 줄에 들어와야 한다.
  if (part('home')) { await s.db.prepare(`UPDATE ballot_counts SET votes=1888`).run(); await each('첫 화면', flow); for (const w of [900, 1100, 1200]) { const p = await open(w); await audit(p, `${w} 첫 화면`); await p.context().close() } await s.db.prepare(`UPDATE ballot_counts SET votes=0`).run() }
  if (part('entry')) await entrance()
  if (part('admin')) await manage()
  if (part('vote')) await voting()
} finally { await browser.close(); await s.stop() }
console.log(problems.length ? [...new Set(problems)].join('\n') : `화면 점검 통과(${only ?? '전체'}): ${WIDTHS.join(', ')}px`)
process.exit(problems.length ? 1 : 0)
