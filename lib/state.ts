type Env = Cloudflare.Env
export type Phase = 'setup' | 'before' | 'open' | 'paused' | 'closed'
export type Settings = {
  goal: number; paused: number; cleaned: number | null; policy: number; ballot: number
  voteOpens: number | null; voteCloses: number | null
}

/** 비밀키, 메일 발송, 문의처, 보호책임자가 모두 준비되었고 운영자가 수집을 승인했는지 확인한다. */
export function ready(env: Env) {
  return env.COLLECTION_ENABLED === 'true' && !!(env.AUTH_SECRET && env.AUTH_SECRET.length >= 32 && env.RESEND_API_KEY && env.MAIL_FROM && env.PRIVACY_EMAIL && env.PRIVACY_OFFICER)
}
export async function getSettings(env: Env) {
  return (await env.DB.prepare(
    `SELECT goal,voteOpens,voteCloses,paused,cleaned,
      COALESCE((SELECT published FROM documents WHERE kind='privacy' AND status='published' ORDER BY version DESC LIMIT 1),0) AS policy,
      COALESCE((SELECT published FROM documents WHERE kind='ballot' AND status='published' ORDER BY version DESC LIMIT 1),0) AS ballot
     FROM settings WHERE id=1`,
  ).first<Settings>())!
}
/** 투표 안건과 처리방침이 검토본이면(0) 열지 않는다. 시작 시각이 없으면 관리자가 시작할 때까지 기다리고, 종료 시각이 없으면 관리자가 끝낼 때까지 받는다. */
export function phaseOf(env: Env, s: Settings, now = Date.now()): Phase {
  if (!s.ballot || !s.policy) return 'setup'
  if (s.voteCloses && now >= s.voteCloses) return 'closed'
  if (!ready(env)) return 'setup'
  if (!s.voteOpens || now < s.voteOpens) return 'before'
  return s.paused ? 'paused' : 'open'
}
