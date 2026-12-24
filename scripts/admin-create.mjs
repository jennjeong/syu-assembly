// 관리자 로그인에 쓸 인증 앱 키를 만든다. 값은 화면에만 표시하며 저장하지 않는다.
import { randomBytes } from 'node:crypto'
const base32 = b => [...b].map(v => v.toString(2).padStart(8, '0')).join('').match(/.{5}/g).map(v => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'[parseInt(v, 2)]).join('')
const secret = base32(randomBytes(20))
console.log(`인증 앱에 바로 등록하세요. 이 키만 있으면 관리자로 로그인할 수 있으므로 공유하지 마세요. 다시 볼 수 없습니다.

인증 앱에 직접 입력할 키(시간 기준, 6자리): ${secret}

Worker secret으로 등록할 값
  ADMIN_TOTP_SECRET=${secret}

새 AUTH_SECRET이 필요하면(운영 시작 후에는 바꾸지 마세요)
  AUTH_SECRET=${randomBytes(32).toString('hex')}`)
