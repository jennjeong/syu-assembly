import { MINUTE, allow, readBody, reply, validPost } from './security'
import { account } from './school'
import { getSettings, votePhaseOf, type VotePhase } from './state'
type Env = Cloudflare.Env
export type Choice = 'yes' | 'no'
export type VoteStatus = {
  phase: VotePhase; opens: number | null; closes: number | null; login: boolean; voted: boolean; turnout: number
  /** 관리자가 종료 후 공개했을 때만 채운다. */
  result: Record<Choice, number> | null
}

export async function getResult(env: Env): Promise<Record<Choice, number>> {
  const rows = await env.DB.prepare('SELECT choice,votes FROM ballot_counts').all<{ choice: Choice; votes: number }>()
  return { yes: 0, no: 0, ...Object.fromEntries(rows.results.map(r => [r.choice, r.votes])) }
}
export async function getVote(req: Request, env: Env): Promise<VoteStatus> {
  const [id, s, result] = await Promise.all([account(req, env), getSettings(env), getResult(env)])
  const voted = !!id && !!await env.DB.prepare('SELECT 1 FROM ballot_voters WHERE account=?').bind(id).first()
  const phase = votePhaseOf(env, s)
  return { phase, opens: s.voteOpens, closes: s.voteCloses, login: !!id, voted, turnout: result.yes + result.no, result: phase === 'closed' && s.voteShown ? result : null }
}

/**
 * 비밀투표. 계정에는 투표했다는 사실만, 선택은 합계만 저장한다. 둘을 잇는 값과 투표 시각은 남기지 않는다.
 * 선택을 로그나 감사 기록에 남기지 않도록 주의한다.
 */
export async function vote(req: Request, env: Env) {
  if (!validPost(req)) return reply({ error: '요청 출처를 확인해 주세요.' }, 403)
  const id = await account(req, env)
  if (!id) return reply({ error: '로그인이 만료되었습니다. 학교 이메일로 다시 인증해 주세요.', login: false }, 401)
  const body = await readBody(req), db = env.DB
  if (!await allow(env, 'vote:' + id, 20, 60 * MINUTE)) return reply({ error: '요청이 많습니다. 잠시 후 다시 시도해 주세요.' }, 429)
  const choice = body?.choice
  if (choice !== 'yes' && choice !== 'no') return reply({ error: '찬성과 반대 가운데 하나를 골라 주세요.' }, 400)
  if (body?.student !== true || body.agree !== true || body.sensitive !== true || body.transfer !== true) return reply({ error: '필수 동의 항목을 모두 확인해 주세요.' }, 400)
  if (votePhaseOf(env, await getSettings(env)) !== 'open') return reply({ error: '지금은 투표를 받지 않습니다.' }, 403)

  const ballot = Number(body.ballot) || 0, privacy = Number(body.privacy) || 0, token = crypto.randomUUID()
  // 한 트랜잭션에서 처리한다. token은 이번 요청이 기록을 만들었는지 확인하는 데만 쓰고 바로 비운다.
  const [inserted] = await db.batch([
    db.prepare(
      `INSERT INTO ballot_voters(account,token,consentVersion) SELECT ?1,?2,?3
       WHERE EXISTS(SELECT 1 FROM settings WHERE id=1 AND voteOpens<=?4 AND voteCloses>?4)
         AND ?5=(SELECT MAX(version) FROM documents WHERE kind='ballot' AND status='published')
         AND ?6=(SELECT MAX(version) FROM documents WHERE kind='privacy' AND status='published')
         AND NOT EXISTS(SELECT 1 FROM ballot_voters WHERE account=?1) RETURNING token`)
      .bind(id, token, `ballot-${ballot}/privacy-${privacy}/sensitive/transfer`, Date.now(), ballot, privacy),
    db.prepare('UPDATE ballot_counts SET votes=votes+1 WHERE choice=?1 AND EXISTS(SELECT 1 FROM ballot_voters WHERE account=?2 AND token=?3)').bind(choice, id, token),
    db.prepare(`UPDATE ballot_voters SET token='' WHERE account=?1 AND token=?2`).bind(id, token),
  ])
  if (inserted.results.length) return reply({ ok: true })
  if (await db.prepare('SELECT 1 FROM ballot_voters WHERE account=?').bind(id).first()) return reply({ error: '이미 투표한 계정입니다.' }, 409)
  return reply({ error: '안건이나 처리방침이 바뀌었거나 투표가 끝났습니다. 새로고침 후 다시 확인해 주세요.' }, 409)
}
