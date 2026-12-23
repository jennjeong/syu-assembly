import { DAY } from './security'
type Env = Cloudflare.Env
export type Phase = 'setup' | 'before' | 'open' | 'paused' | 'closed' | 'purged'
export type Settings = {
  opens: number | null; closes: number | null; latest: number | null; goal: number; paused: number; retention: number; purged: number | null; cleaned: number | null; policy: number; statement: number
  voteOpens: number | null; voteCloses: number | null; voteShown: number | null; ballot: number
  /** 서명이나 권리 행사 요청이 남아 있는지. 남아 있으면 본인이 로그인할 수 있어야 한다. */
  records: number
}

const approved = (env: Env) => env.COLLECTION_ENABLED === 'true'
/** 메일 발송, 문의처, 보호책임자, 비밀키가 모두 준비되었는지 확인한다. */
function configured(env: Env) {
  return !!(env.AUTH_SECRET && env.AUTH_SECRET.length >= 32 && env.RESEND_API_KEY && env.MAIL_FROM && env.PRIVACY_EMAIL && env.PRIVACY_OFFICER)
}
/** 설정이 끝났고 운영자가 수집을 승인했는지 확인한다. */
export const ready = (env: Env) => approved(env) && configured(env)
export async function getSettings(env: Env) {
  return (await env.DB.prepare(
    `SELECT opens,closes,latest,goal,voteOpens,voteCloses,voteShown,paused,retention,purged,cleaned,
      COALESCE((SELECT published FROM documents WHERE kind='privacy' AND status='published' ORDER BY version DESC LIMIT 1),0) AS policy,
      COALESCE((SELECT published FROM documents WHERE kind='statement' AND status='published' ORDER BY version DESC LIMIT 1),0) AS statement,
      COALESCE((SELECT published FROM documents WHERE kind='ballot' AND status='published' ORDER BY version DESC LIMIT 1),0) AS ballot,
      (EXISTS(SELECT 1 FROM signatures) OR EXISTS(SELECT 1 FROM privacy_requests)) AS records
     FROM settings WHERE id=1`,
  ).first<Settings>())!
}
export function phaseOf(env: Env, s: Settings, now = Date.now()): Phase {
  if (s.purged) return 'purged'
  // 소집 동의 문구나 처리방침이 검토본이면(0) 접수를 열지 않는다.
  // 수집 승인을 껐더라도 남은 기록이 있으면 '일시정지'나 '종료'로 두어 철회할 수 있게 한다.
  if (!configured(env) || !s.opens || !s.closes || !s.policy || !s.statement || (!approved(env) && !s.records)) return 'setup'
  if (now < s.opens) return 'before'
  if (now >= s.closes) return 'closed'
  return s.paused || !approved(env) ? 'paused' : 'open'
}
export type VotePhase = 'setup' | 'before' | 'open' | 'closed'
/** 찬반 투표는 서명과 따로 열린다. 투표 안건과 처리방침을 확정 게시하고 수집을 승인해야 투표할 수 있다. */
export function votePhaseOf(env: Env, s: Settings, now = Date.now()): VotePhase {
  if (!s.voteOpens || !s.voteCloses || !s.ballot || !s.policy) return 'setup'
  if (now >= s.voteCloses) return 'closed'
  if (!ready(env)) return 'setup'
  return now < s.voteOpens ? 'before' : 'open'
}
/** 접수 중이 아니면 철회하거나 요청 결과를 볼 기록이 남아 있을 때만 로그인을 받는다. */
export const canLogin = (p: Phase, s: Settings) => p === 'open' || (!!s.records && (p === 'paused' || p === 'closed' || p === 'purged'))
/** 연장할 수 있는 최종 종료 시각을 기준으로 삭제일을 정해, 연장해도 동의받은 보유 기한이 길어지지 않게 한다. */
export const lastClose = (s: Settings) => s.latest ?? s.closes
export const purgeAt = (s: Settings) => s.closes ? lastClose(s)! + s.retention * DAY : null

/** 서명 명부를 세지 않고 집계표만 읽는다. 명부를 파기한 뒤에도 최종 인원이 유지된다. */
export async function getTotal(env: Env) {
  return await env.DB.prepare('SELECT COALESCE(SUM(signed-withdrawn),0) AS total FROM daily_stats').first<number>('total') ?? 0
}
