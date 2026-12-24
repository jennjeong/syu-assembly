import { POLLS, type Poll } from './site'
type Env = Cloudflare.Env
export type Phase = 'setup' | 'before' | 'open' | 'paused' | 'closed'
export type Settings = { goal: number; cleaned: number | null; policy: number }
export type PollState = { id: Poll; opens: number | null; closes: number | null; paused: number; doc: number; phase: Phase }

/** 비밀키, 문의처, 보호책임자가 모두 준비되었고 운영자가 수집을 승인했는지 확인한다. */
export function ready(env: Env) {
  return env.COLLECTION_ENABLED === 'true' && !!(env.AUTH_SECRET && env.AUTH_SECRET.length >= 32 && env.PRIVACY_EMAIL && env.PRIVACY_OFFICER)
}
const latest = (kind: string) => `COALESCE((SELECT published FROM documents WHERE kind=${kind} AND status='published' ORDER BY version DESC LIMIT 1),0)`
export async function getSettings(env: Env) {
  return (await env.DB.prepare(`SELECT goal,cleaned,${latest(`'privacy'`)} AS policy FROM settings WHERE id=1`).first<Settings>())!
}
/** 의안별 진행 상태. 의안 문서나 처리방침이 검토본이면(0) 열지 않는다. 시작 시각이 없으면 관리자가 시작할 때까지 기다리고, 종료 시각이 없으면 관리자가 끝낼 때까지 받는다. */
export async function getPolls(env: Env, now = Date.now()): Promise<PollState[]> {
  const rows = (await env.DB.prepare(`SELECT id,opens,closes,paused,${latest('polls.id')} AS doc,${latest(`'privacy'`)} AS policy FROM polls`).all<PollState & { policy: number }>()).results
  return POLLS.map(id => {
    const { policy, ...p } = rows.find(r => r.id === id)!
    const phase = !p.doc || !policy ? 'setup' : p.closes && now >= p.closes ? 'closed' : !ready(env) ? 'setup' : !p.opens || now < p.opens ? 'before' : p.paused ? 'paused' : 'open'
    return { ...p, phase }
  })
}
