import type { Poll } from './site'
import type { PollState } from './state'
type Env = Cloudflare.Env
export type Kind = Poll | 'notice' | 'privacy'
export type Doc = { version: number; body: string; note: string; published: number }

export async function currentDoc(env: Env, kind: Kind) {
  return (await env.DB.prepare(
    `SELECT version,body,note,published FROM documents WHERE kind=? AND status='published' ORDER BY version DESC LIMIT 1`,
  ).bind(kind).first<Doc>())!
}
export function kst(ms: number | null) {
  return ms ? new Date(ms).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'long', timeStyle: 'short' }) : '미정'
}
/** 처리방침의 가변 값(문의처, 보호책임자)을 실제 설정으로 채운다. 투표 기간은 예전 버전에만 있다. */
export function fill(body: string, env: Env, polls: PollState[]) {
  const p = polls.find(p => p.id === 'ballot')!
  return body
    .replaceAll('{{contact}}', env.PRIVACY_EMAIL || '문의처 등록 전(현재 개인정보를 수집하지 않습니다)')
    .replaceAll('{{officer}}', env.PRIVACY_OFFICER || '지정 전(현재 개인정보를 수집하지 않습니다)')
    .replaceAll('{{vote}}', p.opens ? `${kst(p.opens)}부터 ${p.closes ? kst(p.closes) + '까지' : '운영자가 투표를 종료할 때까지'}` : '미정이며 학생총회 현장에서 운영자가 시작하고 종료할 때까지')
}
