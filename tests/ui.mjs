// 실제 브라우저(Chromium) 화면 점검. Playwright가 설치된 환경에서 실행한다.
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { start, totp } from './harness.mjs'
const { chromium } = createRequire(import.meta.url)('playwright')
const WIDTHS = [320, 360, 375, 390, 393, 402, 430, 440, 768, 1024, 1280, 1440, 1920], out = 'test-results/'
mkdirSync(out, { recursive: true })
const HALL = { latitude: 37.6439271, longitude: 127.1055381, accuracy: 25 }
const s = await start({ port: 8899 }), browser = await chromium.launch(), base = 'http://localhost:8899', problems = []

async function open(width, path = '/', height = width < 700 ? 780 : 900) {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: width < 1024, isMobile: width < 700, locale: 'ko-KR', reducedMotion: [390, 1440].includes(width) ? 'reduce' : 'no-preference', permissions: ['clipboard-read', 'clipboard-write', 'geolocation'], geolocation: HALL })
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
const dialog = p => p.locator('dialog[open]')

async function flow(width) {
  const page = await open(width), d = dialog(page)
  await page.locator('.meter strong').waitFor(); await audit(page, `${width} 첫 화면`)
  if ([320, 390, 768, 1440].includes(width)) await page.screenshot({ path: `${out}home-${width}.png` })
  if ([390, 1440].includes(width)) await page.screenshot({ path: `${out}home-full-${width}.png`, fullPage: true })
  await page.getByRole('button', { name: '메뉴', exact: true }).click(); await audit(page, `${width} 메뉴`); await d.getByRole('link', { name: '참여 순서' }).click()
  // 메뉴로 이동하면 앞 구역은 보이지 않고 제목이 머리글 아래에 보인다.
  for (const name of ['투표 안건', '참여 순서', '투표 현황', '익명 처리', '투표 일정', '자주 묻는 질문']) {
    await page.getByRole('button', { name: '메뉴', exact: true }).click(); await d.getByRole('link', { name }).click()
    const at = () => page.evaluate(() => { const s = document.querySelector(location.hash || 'main'), t = s.querySelector('.tag'); return { top: s.getBoundingClientRect().top, tag: t.getBoundingClientRect().top, bar: document.querySelector('.bar').getBoundingClientRect().bottom } })
    let p; for (let i = 0; i < 40; i++) { p = await at(); if (p.top <= 1 && p.top > -40 && p.bar > 40 && p.tag > p.bar + 10 && p.tag < p.bar + 90) break; p.late = true; await page.waitForTimeout(100) }
    if (p.late) problems.push(`${width} 메뉴 이동 ${name}: ${JSON.stringify(p)}`)
  }
  await page.locator('#guide').scrollIntoViewIfNeeded(); await page.getByText('현장 코드 입력').click(); await page.getByText('1분마다 새 코드로 바뀜').waitFor(); assert.equal(await page.locator('#guide details[open]').count(), 1, '참여 순서는 하나만 펼쳐짐')
  await page.getByRole('button', { name: '개인정보 처리방침' }).click()
  await audit(page, `${width} 처리방침`)
  assert.ok(await d.evaluate(e => { e.scrollTo(0, 1e6); return e.scrollTop > 0 }), '모달 내부 스크롤')
  await page.getByLabel('닫기').click()
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' })); await page.getByRole('button', { name: '공유하기' }).click(); await audit(page, `${width} 공유`)
  await d.getByRole('button', { name: '링크 복사' }).click(); await d.getByText(/복사했습니다/).waitFor(); await page.keyboard.press('Escape')
  await page.goto(base + '/privacy', { waitUntil: 'networkidle' }); await audit(page, `${width} /privacy`)
  await page.context().close()
}
async function votePage(width) {
  const page = await open(width, '/vote'), email = `vote${width}@syuin.ac.kr`
  await audit(page, `${width} 투표 로그인`)
  await page.getByLabel('학교 이메일', { exact: true }).fill(email)
  assert.ok(await page.getByRole('button', { name: '인증번호 받기' }).isDisabled(), '동의 전에는 보낼 수 없음')
  if (width === 390) await page.screenshot({ path: `${out}login-390.png`, fullPage: true })
  for (const box of await page.getByRole('checkbox').all()) await box.check()
  await page.getByRole('button', { name: '인증번호 받기' }).click(); await page.getByLabel(/5분 이내 입력/).waitFor()
  // 메일을 보러 갔다가 새로고침해도 이미 받은 번호를 입력할 수 있어야 한다.
  await page.reload(); await page.getByLabel('학교 이메일', { exact: true }).fill(email); await page.getByRole('button', { name: '이미 받은 인증번호 입력하기' }).click()
  const otp = page.getByLabel(/5분 이내 입력/); await otp.waitFor(); await audit(page, `${width} 인증번호`)
  await otp.fill('00000a'); await otp.fill(s.codeOf(email)); await page.getByRole('button', { name: '인증하고 로그인' }).click()
  await page.getByLabel('찬성', { exact: true }).waitFor(); await audit(page, `${width} 투표`)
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
  await page.getByRole('button', { name: '투표 확정' }).click(); await page.getByText('투표를 마쳤습니다.').waitFor(); await audit(page, `${width} 투표 완료`)
  await page.reload(); await page.getByLabel('학교 이메일', { exact: true }).waitFor() // 투표하면 로그아웃된다.
  await page.context().close()
}
try {
  for (let i = 0; i < WIDTHS.length; i += 4) for (const r of await Promise.allSettled(WIDTHS.slice(i, i + 4).map(flow))) if (r.status === 'rejected') problems.push(String(r.reason?.message).slice(0, 600))
  // 투표: 시작 전 화면이 시작 시각에 저절로 바뀌는지 확인한 뒤 화면 폭별로 투표한다.
  // 시각을 정하지 않은 경우: 관리자가 누르면 기다리던 화면이 저절로 바뀐다.
  await s.db.prepare('UPDATE settings SET voteOpens=NULL').run()
  const idle = await open(390, '/vote'), admin = await s.admin(-1); await idle.getByText('투표 시작을 기다리고 있습니다').waitFor(); await audit(idle, '390 투표 대기'); await idle.waitForTimeout(500)
  assert.equal((await s.call('/api/admin', { cookie: admin, body: { action: 'begin' } })).status, 200); await idle.getByLabel('학교 이메일', { exact: true }).waitFor({ timeout: 6000 }); await idle.context().close()
  await s.db.prepare('UPDATE settings SET voteOpens=?').bind(Date.now() + 6000).run()
  const wait = await open(390, '/vote'); await wait.getByText(/자동으로 바뀝니다/).waitFor(); await audit(wait, '390 투표 전')
  await wait.getByLabel('학교 이메일', { exact: true }).waitFor({ timeout: 15_000 }); await wait.context().close()
  // 새로고침하지 않아도 다른 사람의 표가 바로 숫자에 반영된다.
  const during = await open(390), voter = await s.login('live@syuin.ac.kr', { ip: '192.0.2.50' })
  await during.getByRole('link', { name: '투표하기' }).first().waitFor(); await during.waitForTimeout(500)
  await s.cast(voter, 'yes'); await during.locator('.count .tally').getByText('1표').waitFor({ timeout: 1000 })
  await audit(during, '390 투표 중 첫 화면'); await during.context().close()
  for (let i = 0; i < WIDTHS.length; i += 4) for (const r of await Promise.allSettled(WIDTHS.slice(i, i + 4).map(votePage))) if (r.status === 'rejected') problems.push('투표 ' + String(r.reason?.message).slice(0, 600))
  await s.db.prepare('UPDATE settings SET voteOpens=voteOpens-voteOpens%60000').run()
  const p = await open(1280, '/admin')
  for (const w of [390, 1280]) { await p.setViewportSize({ width: w, height: 900 }); await audit(p, `${w} 관리자 로그인`); await p.screenshot({ path: `${out}login-${w}.png` }) } await p.getByLabel(/인증 앱/).fill(totp()); await p.getByRole('button', { name: '로그인' }).click()
  await p.getByRole('heading', { name: '투표 설정' }).waitFor()
  for (const w of [1280, 390, 320]) { await p.setViewportSize({ width: w, height: 900 }); await audit(p, `${w} 관리자`); if (w > 320) await p.screenshot({ path: `${out}admin-${w}.png`, fullPage: true }) }
  await p.getByRole('button', { name: '현장 코드 화면 열기' }).click(); await p.getByText(s.venue()).or(p.getByText(s.venue(-1))).waitFor()
  for (const [w, h] of [[1920, 1080], [1280, 720], [390, 780]]) { await p.setViewportSize({ width: w, height: h }); await audit(p, `${w} 현장 코드`); assert.ok(await p.evaluate(() => document.documentElement.scrollHeight <= innerHeight), `${w} 현장 코드가 한 화면에 들어와야 함`); await p.screenshot({ path: `${out}screen-${w}.png` }) }
  await p.setViewportSize({ width: 1280, height: 900 }); await p.goto(base + '/admin'); await p.getByRole('heading', { name: '투표 설정' }).waitFor()
  // 달력: 화살표로 다음 날, 23:59를 골라 저장하면 한국 시간으로 저장된다.
  const closes = await s.db.prepare('SELECT voteCloses FROM settings').first('voteCloses'), kst = new Date(closes + 9 * 3_600_000)
  await p.getByRole('button', { name: /종료 예약/ }).click()
  for (const w of [320, 390, 1280]) { await p.setViewportSize({ width: w, height: 780 }); await audit(p, `${w} 달력`); await p.screenshot({ path: `${out}calendar-${w}.png` }) }
  await dialog(p).locator('[aria-pressed=true]').focus(); await p.keyboard.press('ArrowRight'); await dialog(p).getByRole('button', { name: '23:59', exact: true }).click(); await dialog(p).getByRole('button', { name: /23:59 선택/ }).click()
  await p.getByRole('button', { name: '저장', exact: true }).click(); await p.getByText('투표 설정을 저장했습니다.').waitFor()
  assert.equal(await s.db.prepare('SELECT voteCloses FROM settings').first('voteCloses'), Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate() + 1, 14, 59))
  await p.getByRole('button', { name: '투표 일시정지' }).click(); await p.getByText('투표를 멈췄습니다.').waitFor()
  // 투표 종료 후 결과
  await s.db.prepare('UPDATE settings SET voteCloses=?').bind(Date.now() - 1).run()
  for (const w of [320, 390, 1280]) for (const [path, name] of [['/', '첫 화면'], ['/vote', '결과']]) { const done = await open(w, path); await done.getByText(name === '결과' ? '투표 결과' : '최종 결과').first().waitFor(); await audit(done, `${w} 종료 후 ${name}`); if (w === 390) await done.screenshot({ path: `${out}closed-${path === '/' ? 'home' : 'vote'}-390.png`, fullPage: true }); await done.context().close() }
} finally { await browser.close(); await s.stop() }
console.log(problems.length ? [...new Set(problems)].join('\n') : `화면 점검 통과: ${WIDTHS.join(', ')}px`)
process.exit(problems.length ? 1 : 0)
