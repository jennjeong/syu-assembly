// 실제 브라우저(Chromium) 화면 점검. Playwright가 설치된 환경에서 실행한다.
import { createRequire } from 'node:module'
import { mkdirSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { start, totp, ADMIN } from './harness.mjs'
const { chromium } = createRequire(import.meta.url)('playwright')
const WIDTHS = [320, 360, 375, 390, 393, 402, 430, 440, 768, 1024, 1280, 1440, 1920], out = 'test-results/'
mkdirSync(out, { recursive: true })
const s = await start({ port: 8899, vars: { ROSTER_EXPORT: 'true' } }), browser = await chromium.launch(), base = 'http://localhost:8899', problems = []

async function open(width, path = '/', height = width < 700 ? 780 : 900) {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: width < 1024, isMobile: width < 700, locale: 'ko-KR', permissions: ['clipboard-read', 'clipboard-write'] })
  const page = await ctx.newPage()
  page.on('console', m => { if (m.type() === 'error' && !/status of 4\d\d/.test(m.text())) problems.push(`${width} ${path} console: ${m.text().slice(0, 250)}`) })
  page.on('pageerror', e => problems.push(`${width} ${path} error: ${e.message}`))
  await page.goto(base + path, { waitUntil: 'networkidle' })
  return page
}
async function audit(page, where) {
  problems.push(...(await page.evaluate(where => {
    const bad = [], root = document.querySelector('dialog[open]') ?? document.body, vw = document.documentElement.clientWidth
    if (document.documentElement.scrollWidth > vw) bad.push('가로 넘침 ' + document.documentElement.scrollWidth)
    if (root !== document.body && root.scrollWidth > root.clientWidth) bad.push('모달 가로 넘침')
    for (const e of root.querySelectorAll('button,.outline,select,input:not([type=checkbox],[type=radio]),textarea')) {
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
  const page = await open(width), email = `ui${width}@syuin.ac.kr`, d = dialog(page)
  await page.locator('.meter strong').waitFor(); await audit(page, `${width} 첫 화면`)
  if ([320, 390, 768, 1440].includes(width)) await page.screenshot({ path: `${out}home-${width}.png` })
  if ([390, 1440].includes(width)) await page.screenshot({ path: `${out}home-full-${width}.png`, fullPage: true })
  if (width <= 900) { await page.getByLabel('메뉴', { exact: true }).click(); await audit(page, `${width} 메뉴`); await page.getByRole('link', { name: '참여 안내' }).click() }
  await page.getByRole('button', { name: '개인정보 처리방침' }).click()
  await audit(page, `${width} 처리방침`)
  assert.ok(await d.evaluate(e => { e.scrollTo(0, 1e6); return e.scrollTop > 0 }), '모달 내부 스크롤')
  await page.getByLabel('닫기').click()
  await page.getByRole('button', { name: '공유하기' }).click(); await audit(page, `${width} 공유`)
  await d.getByRole('button', { name: '링크 복사' }).click(); await d.getByText(/복사했습니다/).waitFor(); await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '소집 서명하기' }).first().click()
  await d.getByLabel('학교 이메일', { exact: true }).fill(email); await audit(page, `${width} 로그인`)
  if (width === 390) await page.screenshot({ path: `${out}login-390.png` })
  assert.ok(await d.getByRole('button', { name: '인증번호 받기' }).isDisabled())
  for (const box of await d.getByRole('checkbox').all()) await box.check()
  await d.getByRole('button', { name: '인증번호 받기' }).click()
  // 메일을 보러 창을 닫았다 열거나 새로고침해도 이미 받은 번호를 입력할 수 있어야 한다.
  await d.getByLabel(/5분 이내 입력/).waitFor(); await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '소집 서명하기' }).first().click(); await d.getByLabel(/5분 이내 입력/).waitFor()
  await page.reload(); await page.getByRole('button', { name: '소집 서명하기' }).first().click()
  await d.getByLabel('학교 이메일', { exact: true }).fill(email); await d.getByRole('button', { name: '이미 받은 인증번호 입력하기' }).click()
  const otp = d.getByLabel(/5분 이내 입력/); await otp.waitFor(); await audit(page, `${width} 인증번호`)
  // 모바일 키보드가 올라온 것처럼 화면 높이를 줄여 입력란과 버튼이 보이는지 확인한다.
  if (width < 700) {
    await page.setViewportSize({ width, height: 420 }); await otp.focus()
    await d.getByRole('button', { name: '인증하고 로그인' }).scrollIntoViewIfNeeded()
    assert.ok(await d.evaluate(e => e.getBoundingClientRect().bottom <= innerHeight), '키보드 화면에서 모달이 잘리지 않음')
    if (width === 390) await page.screenshot({ path: `${out}otp-keyboard-390.png` })
    await page.setViewportSize({ width, height: 780 })
  }
  await otp.fill('00000a'); await otp.fill(s.codeOf(email)); await d.getByRole('button', { name: '인증하고 로그인' }).click()
  await d.getByLabel('이름 (전자서명)').fill('가상 학생'); await d.getByLabel('학번').fill('2099000001')
  await audit(page, `${width} 서명`)
  if (width === 390) { await d.evaluate(e => { e.style.maxHeight = 'none' }); await page.setViewportSize({ width, height: 1500 }); await page.screenshot({ path: `${out}sign-390.png` }); await page.setViewportSize({ width, height: 780 }); await d.evaluate(e => { e.style.maxHeight = '' }) }
  await d.getByRole('button', { name: '서명 제출하기' }).click()
  assert.ok(await d.getByRole('button', { name: '서명 제출하기' }).isVisible(), '미동의 제출 차단')
  for (const box of await d.getByRole('checkbox').all()) await box.check()
  await d.getByRole('button', { name: '서명 제출하기' }).click()
  await d.getByText('학생총회 소집에 서명했습니다.').waitFor(); await audit(page, `${width} 완료`); await page.keyboard.press('Escape')
  await page.reload(); await page.getByRole('button', { name: '내 서명 관리' }).first().click()
  await d.getByLabel('이름').waitFor(); assert.equal(await d.getByLabel('이름').inputValue(), '가상 학생'); await d.locator('summary').click(); await audit(page, `${width} 관리`)
  if (width === 390) await page.screenshot({ path: `${out}manage-390.png` })
  await d.getByRole('button', { name: '서명 철회하기' }).click(); await d.getByRole('button', { name: '철회 확정' }).click()
  await d.getByText('서명을 삭제했습니다.').waitFor(); await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '내 정보와 요청' }).click(); await d.getByText('저장된 서명이 없습니다.').waitFor(); await audit(page, `${width} 서명 없는 요청 화면`); await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '로그아웃' }).click(); await d.getByRole('button', { name: '이 기기에서 로그아웃' }).click(); await d.waitFor({ state: 'hidden' })
  await page.goto(base + '/privacy', { waitUntil: 'networkidle' }); await audit(page, `${width} /privacy`)
  await page.context().close()
}
async function votePage(width) {
  const page = await open(width, '/vote'), email = `vote${width}@syuin.ac.kr`
  await audit(page, `${width} 투표 로그인`)
  await page.getByLabel('학교 이메일', { exact: true }).fill(email)
  for (const box of await page.getByRole('checkbox').all()) await box.check()
  await page.getByRole('button', { name: '인증번호 받기' }).click(); await page.getByLabel(/5분 이내 입력/).waitFor()
  await page.getByLabel(/5분 이내 입력/).fill(s.codeOf(email)); await page.getByRole('button', { name: '인증하고 로그인' }).click()
  await page.getByLabel('찬성').waitFor(); await audit(page, `${width} 투표`)
  assert.equal(await page.getByRole('radio', { checked: true }).count(), 0, '미리 선택된 항목이 없어야 함')
  await page.getByLabel(width % 4 ? '반대' : '찬성', { exact: true }).check()
  for (const box of await page.getByRole('checkbox').all()) await box.check()
  if ([390, 1280].includes(width)) await page.screenshot({ path: `${out}vote-${width}.png`, fullPage: true })
  await page.getByRole('button', { name: '다음' }).click(); await page.getByRole('button', { name: '투표 확정' }).waitFor(); await audit(page, `${width} 투표 확정`)
  if (width === 390) await page.screenshot({ path: `${out}vote-confirm-390.png` })
  await page.getByRole('button', { name: '투표 확정' }).click(); await page.getByText('투표를 마쳤습니다.').waitFor(); await audit(page, `${width} 투표 완료`)
  await page.reload(); await page.getByText('투표를 마쳤습니다.').waitFor()
  await page.context().close()
}
try {
  for (let i = 0; i < WIDTHS.length; i += 4) for (const r of await Promise.allSettled(WIDTHS.slice(i, i + 4).map(flow))) if (r.status === 'rejected') problems.push(String(r.reason?.message).slice(0, 600))
  // 투표: 시작 전 화면이 시작 시각에 저절로 바뀌는지 확인한 뒤 화면 폭별로 투표한다.
  await s.db.prepare('UPDATE settings SET voteOpens=?').bind(Date.now() + 6000).run()
  const wait = await open(390, '/vote'); await wait.getByText(/자동으로 바뀝니다/).waitFor(); await audit(wait, '390 투표 전')
  await wait.getByLabel('학교 이메일', { exact: true }).waitFor({ timeout: 15_000 }); await wait.context().close()
  const during = await open(390); await during.getByRole('link', { name: '찬반 투표하기' }).waitFor(); await audit(during, '390 투표 중 첫 화면'); await during.screenshot({ path: `${out}home-voting-390.png` }); await during.context().close()
  for (let i = 0; i < WIDTHS.length; i += 4) for (const r of await Promise.allSettled(WIDTHS.slice(i, i + 4).map(votePage))) if (r.status === 'rejected') problems.push('투표 ' + String(r.reason?.message).slice(0, 600))
  await s.sign(await s.login('trend@syuin.ac.kr', { ip: '192.0.2.50' }))
  await s.db.prepare('UPDATE settings SET voteOpens=voteOpens-voteOpens%60000').run()
  const p = await open(1280, '/admin')
  await p.getByLabel('아이디').fill(ADMIN.username); await p.getByLabel('비밀번호').fill(ADMIN.password); await p.getByLabel(/인증 앱/).fill(totp()); await p.getByRole('button', { name: '로그인' }).click()
  await p.getByRole('heading', { name: '서명 설정' }).waitFor()
  for (const w of [1280, 390, 320]) { await p.setViewportSize({ width: w, height: 900 }); await audit(p, `${w} 관리자`); if (w > 320) await p.screenshot({ path: `${out}admin-${w}.png`, fullPage: true }) }
  // 달력: 화살표로 다음 날, 23:59를 골라 저장하면 한국 시간으로 저장된다.
  const closes = await s.db.prepare('SELECT voteCloses FROM settings').first('voteCloses'), kst = new Date(closes + 9 * 3_600_000)
  await p.getByRole('button', { name: /투표 종료/ }).click()
  for (const w of [320, 390, 1280]) { await p.setViewportSize({ width: w, height: 780 }); await audit(p, `${w} 달력`); await p.screenshot({ path: `${out}calendar-${w}.png` }) }
  await dialog(p).locator('[aria-pressed=true]').focus(); await p.keyboard.press('ArrowRight'); await dialog(p).getByRole('button', { name: '23:59', exact: true }).click(); await dialog(p).getByRole('button', { name: /23:59 선택/ }).click()
  await p.getByRole('button', { name: '투표 기간 저장' }).click(); await p.getByText('투표 기간을 저장했습니다.').waitFor()
  assert.equal(await s.db.prepare('SELECT voteCloses FROM settings').first('voteCloses'), Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate() + 1, 14, 59))
  // 기간을 줄이면 확인 문구를 묻고, 취소하면 저장하지 않는다.
  await p.getByLabel('종료 후 보관(일)').fill('3'); await p.getByRole('button', { name: '저장', exact: true }).click(); await dialog(p).getByRole('button', { name: '취소' }).click()
  assert.equal(await s.db.prepare('SELECT retention FROM settings').first('retention'), 7)
  await p.getByRole('button', { name: '저장', exact: true }).click(); await dialog(p).getByLabel(/기간 단축/).fill('기간 단축'); await dialog(p).getByRole('button', { name: '기간 단축' }).click(); await p.getByText('서명 설정을 저장했습니다.').waitFor()
  assert.equal(await s.db.prepare('SELECT retention FROM settings').first('retention'), 3)
  await p.getByRole('button', { name: '서명 일시정지' }).click(); await p.getByText('서명을 멈췄습니다.').waitFor()
  await p.setViewportSize({ width: 1280, height: 900 })
  // 투표 종료 후 결과 공개
  await s.db.prepare('UPDATE settings SET voteCloses=?').bind(Date.now() - 1).run(); await p.reload()
  await p.getByRole('button', { name: '결과 공개' }).click(); await dialog(p).getByRole('button', { name: '공개', exact: true }).click(); await p.getByText('결과를 공개했습니다.', { exact: true }).waitFor()
  const done = await open(390, '/vote'); await done.getByRole('heading', { name: '투표 결과' }).waitFor(); await audit(done, '390 결과'); await done.screenshot({ path: `${out}vote-result-390.png` }); await done.context().close()
  // 마감 후 명부 내려받기
  await s.db.prepare('UPDATE settings SET closes=?').bind(Date.now() - 60_000).run(); await p.reload()
  await p.getByRole('textbox', { name: '사유', exact: true }).fill('재학생 확인'); await p.getByLabel(/인증 앱 번호/).fill(totp(1))
  const [file] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: '명부 내려받기' }).click()])
  assert.match(readFileSync(await file.path(), 'utf8'), /"이름","학번".*\r\n"가상 학생","?="2099000001"/)
} finally { await browser.close(); await s.stop() }
console.log(problems.length ? [...new Set(problems)].join('\n') : `화면 점검 통과: ${WIDTHS.join(', ')}px`)
process.exit(problems.length ? 1 : 0)
