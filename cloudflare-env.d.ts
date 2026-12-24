declare namespace Cloudflare {
  interface Env {
    DB: D1Database
    LIVE: DurableObjectNamespace<import('./lib/live').Live>
    APP_ENV: string
    /** 실제 개인정보 수집 스위치. 'true'가 아니면 인증·투표를 받지 않는다. */
    COLLECTION_ENABLED: string
    /** 'true'면 모든 변경 요청을 거부한다. 백업 복원 중에만 쓴다. */
    MAINTENANCE?: string
    MAIL_DAILY_LIMIT: string
    AUTH_SECRET?: string
    RESEND_API_KEY?: string
    MAIL_FROM?: string
    PRIVACY_EMAIL?: string
    /** 처리방침에 표시할 개인정보 보호책임자(이름). */
    PRIVACY_OFFICER?: string
    /** 정하면 다른 주소로 온 방문자를 이 주소로 보낸다. */
    SITE_HOST?: string
    ALERT_EMAIL?: string
    ADMIN_USERNAME?: string
    ADMIN_PASSWORD_HASH?: string
    ADMIN_TOTP_SECRET?: string
  }
}
declare module '*.css'
