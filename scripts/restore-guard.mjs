// D1을 과거 시점으로 되돌릴 때, 그 뒤 철회된 서명과 지우거나 고친 내용이 되살아나지 않게 한다.
// 반드시 점검 모드(MAINTENANCE=true)에서 save → 복원 → apply 순서로 실행한다. 절차는 docs/OPERATIONS.md 참고.
// 사용법: node scripts/restore-guard.mjs save|apply --env production --remote   (로컬 확인: --local)
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
const [mode, ...target] = process.argv.slice(2), file = '.restore/roster.json'
if (!['save', 'apply'].includes(mode) || !target.length) throw Error('사용법: node scripts/restore-guard.mjs save|apply --env production --remote')
const d1 = (...args) => JSON.parse(execFileSync('npx', ['wrangler', 'd1', 'execute', 'DB', ...target, '--json', '--yes', ...args], { encoding: 'utf8', maxBuffer: 1e9, stdio: ['ignore', 'pipe', 'inherit'] }))
// 이름과 학번은 읽지 않는다. 식별자, 참여 시각, 동의 기록(수정 시각 포함)만으로 내용이 바뀌었는지 판단한다.
const roster = () => d1('--command', 'SELECT account,signed,consentVersion FROM signatures')[0].results
const same = (a, b) => a.signed === b.signed && a.consentVersion === b.consentVersion
mkdirSync('.restore', { recursive: true, mode: 0o700 })
if (mode === 'save') {
  if (existsSync(file)) throw Error(`${file}이 이미 있습니다. 끝내지 않은 복원 작업이 있는지 확인하세요.`)
  const list = roster()
  writeFileSync(file, JSON.stringify(list), { mode: 0o600 })
  console.log(`현재 서명 식별자 ${list.length}건을 ${file}에 임시 저장했습니다. 이제 복원한 뒤 apply를 실행하세요.`)
} else {
  const saved = new Map(JSON.parse(readFileSync(file, 'utf8')).map(r => [r.account, r])), now = roster()
  for (const r of [...saved.values(), ...now]) if (!/^[0-9a-f]{64}$/.test(r.account) || !Number.isSafeInteger(r.signed) || !/^[\w/:.-]*$/.test(r.consentVersion)) throw Error('예상하지 못한 데이터 형식')
  const revived = now.filter(r => !saved.has(r.account)), stale = now.filter(r => saved.has(r.account) && !same(r, saved.get(r.account)))
  const lost = saved.size - (now.length - revived.length), day = new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10)
  // 되살아난 세션과 인증번호는 모두 무효로 한다.
  const sql = ['login_sessions', 'login_codes', 'admin_sessions'].map(t => `DELETE FROM ${t};`)
  for (let i = 0; i < revived.length; i += 200) sql.push(`DELETE FROM signatures WHERE account IN (${revived.slice(i, i + 200).map(r => `'${r.account}'`).join(',')});`)
  // 복원된 내용은 본인이 이미 고친 옛 내용이므로 비우고, 본인이 다시 입력하게 한다.
  for (const { account } of stale) {
    const r = saved.get(account)
    sql.push(`UPDATE signatures SET name='(다시 입력해 주세요)',studentNo='',signed=${r.signed},consentVersion='${r.consentVersion}' WHERE account='${account}';`)
  }
  if (revived.length) sql.push(`INSERT INTO daily_stats(day,signed,withdrawn) VALUES('${day}',0,${revived.length}) ON CONFLICT(day) DO UPDATE SET withdrawn=withdrawn+${revived.length};`)
  sql.push(`INSERT INTO job_runs(kind,at,ok,removed,detail) VALUES('복원 후 재삭제',${Date.now()},1,${revived.length},'옛 내용 비움 ${stale.length}건');`)
  writeFileSync('.restore/apply.sql', sql.join('\n'), { mode: 0o600 })
  d1('--file', '.restore/apply.sql')
  if (roster().some(r => !saved.has(r.account) || !same(r, saved.get(r.account)))) throw Error('재삭제를 확인하지 못했습니다. 접수를 재개하지 마세요.')
  rmSync('.restore', { recursive: true })
  console.log(`되살아난 서명 ${revived.length}건을 삭제하고, 옛 내용으로 돌아간 ${stale.length}건의 이름과 학번을 비웠습니다.`)
  if (lost) console.log(`복원 시점 이후에 참여해 사라진 서명이 ${lost}건 있습니다. 다시 참여해 달라고 사이트에 안내하세요.`)
}
