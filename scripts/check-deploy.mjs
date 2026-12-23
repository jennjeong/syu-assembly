// 배포 전에 설정 누락을 확인한다. 비밀값은 읽지 않고 등록 여부(이름)만 본다.
import { execFileSync } from 'node:child_process'
import { appendFileSync } from 'node:fs'
import { unstable_readConfig as readConfig } from 'wrangler'
const env = process.argv[2]
if (!['staging', 'production'].includes(env)) throw Error('사용법: node scripts/check-deploy.mjs staging|production')
const config = readConfig({ config: 'wrangler.jsonc', env }), problems = []
if (!/^[0-9a-f-]{36}$/.test(config.d1_databases[0].database_id ?? '')) problems.push(`wrangler.jsonc의 ${env} database_id를 실제 D1 ID로 바꿔 주세요.`)
if (process.env.CI && !process.env.SITE_URL) problems.push(`GitHub ${env} 환경의 변수 SITE_URL이 없습니다.`)
if (config.vars.COLLECTION_ENABLED === 'true') {
  if (!config.vars.PRIVACY_OFFICER) problems.push('wrangler.jsonc의 PRIVACY_OFFICER(개인정보 보호책임자)가 비어 있습니다.')
  const required = ['AUTH_SECRET', 'RESEND_API_KEY', 'MAIL_FROM', 'PRIVACY_EMAIL', 'ALERT_EMAIL', 'ADMIN_USERNAME', 'ADMIN_PASSWORD_HASH', 'ADMIN_TOTP_SECRET']
  const names = JSON.parse(execFileSync('npx', ['wrangler', 'secret', 'list', '--env', env, '--format', 'json'], { encoding: 'utf8' })).map(s => s.name)
  for (const name of required) if (!names.includes(name)) problems.push(`Worker secret ${name}이(가) 없습니다.`)
}
if (problems.length) { console.error(problems.join('\n')); process.exit(1) }
console.log(`${env} 배포 설정 확인 완료`)
// 롤백 여부를 정할 때 쓴다(.github/workflows/deploy.yml).
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `collecting=${config.vars.COLLECTION_ENABLED === 'true' && config.vars.MAINTENANCE !== 'true'}\n`)
