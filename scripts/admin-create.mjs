// 관리자 계정을 만든다. 값은 화면에만 표시하며 저장하지 않는다.
import { createHash, randomBytes } from 'node:crypto'
const base32 = b => [...b].map(v => v.toString(2).padStart(8, '0')).join('').match(/.{5}/g).map(v => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'[parseInt(v, 2)]).join('')
const username = process.argv[2] || 'operator', password = randomBytes(24).toString('base64url'), secret = base32(randomBytes(20))
console.log(`비밀번호 관리자에 저장하세요. 다시 볼 수 없습니다.

아이디: ${username}
비밀번호: ${password}
인증 앱에 직접 입력할 키(시간 기준, 6자리): ${secret}

Worker secret으로 등록할 값
  ADMIN_USERNAME=${username}
  ADMIN_PASSWORD_HASH=${createHash('sha256').update('syu-admin:' + password).digest('hex')}
  ADMIN_TOTP_SECRET=${secret}

새 AUTH_SECRET이 필요하면(운영 시작 후에는 바꾸지 마세요)
  AUTH_SECRET=${randomBytes(32).toString('hex')}`)
