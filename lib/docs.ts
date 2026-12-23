import type { Settings } from './state'
type Env = Cloudflare.Env
export type Kind = 'statement' | 'notice' | 'ballot' | 'privacy'
export type Doc = { version: number; body: string; note: string; published: number }

export async function currentDoc(env: Env, kind: Kind) {
  return (await env.DB.prepare(
    `SELECT version,body,note,published FROM documents WHERE kind=? AND status='published' ORDER BY version DESC LIMIT 1`,
  ).bind(kind).first<Doc>())!
}
export function kst(ms: number | null) {
  return ms ? new Date(ms).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'long', timeStyle: 'short' }) : '미정'
}
/** 처리방침의 가변 값(문의처, 보호책임자, 서명 기간, 보관 일수)을 실제 설정으로 채운다. */
export function fill(body: string, env: Env, s: Settings) {
  return body
    .replaceAll('{{contact}}', env.PRIVACY_EMAIL || '문의처 등록 전(현재 개인정보를 수집하지 않습니다)')
    .replaceAll('{{officer}}', env.PRIVACY_OFFICER || '지정 전(현재 개인정보를 수집하지 않습니다)')
    .replaceAll('{{period}}', s.opens && s.closes ? `${kst(s.opens)}부터 ${kst(s.closes)}까지${s.latest && s.latest > s.closes ? `(인원이 모자라면 ${kst(s.latest)}까지 연장)` : ''}` : '미정(접수 전 확정)')
    .replaceAll('{{vote}}', s.voteOpens && s.voteCloses ? `${kst(s.voteOpens)}부터 ${kst(s.voteCloses)}까지` : '미정(투표 전 확정)')
    .replaceAll('{{retention}}', String(s.retention))
}
