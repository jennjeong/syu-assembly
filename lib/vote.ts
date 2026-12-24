import { waitUntil } from 'cloudflare:workers'
import { MINUTE, allow, digest, readBody, reply, setCookie, validPost } from './security'
import { live } from './live'
import { CHOICES, type Choice, type Tally } from './site'
import { COOKIE, account } from './school'
import { getSettings, phaseOf, type Phase } from './state'
import { venueOk } from './venue'
type Env = Cloudflare.Env
export type VoteStatus = Tally & { phase: Phase; opens: number | null; closes: number | null; goal: number; login: boolean; voted: boolean }

/** 로그인용 식별자와 다른 값을 써서, 로그인 기록과 투표 기록을 비밀키 없이 이어 볼 수 없게 한다. */
const voterId = (env: Env, account: string) => digest(env.AUTH_SECRET!, 'voter:' + account)

const COUNTS = 'SELECT choice,votes FROM ballot_counts'
const tallyOf = (rows: { choice: Choice; votes: number }[]): Tally => ({ yes: 0, no: 0, abstain: 0, ...Object.fromEntries(rows.map(r => [r.choice, r.votes])) })
export const getTally = async (env: Env) => tallyOf((await env.DB.prepare(COUNTS).all<{ choice: Choice; votes: number }>()).results)

export async function getVote(req: Request, env: Env): Promise<VoteStatus> {
  const [id, s, tally] = await Promise.all([account(req, env), getSettings(env), getTally(env)])
  const voted = !!id && !!await env.DB.prepare('SELECT 1 FROM ballot_voters WHERE account=?').bind(await voterId(env, id)).first()
  return { phase: phaseOf(env, s), opens: s.voteOpens, closes: s.voteCloses, goal: s.goal, login: !!id, voted, ...tally }
}

/**
 * 계정에는 투표했다는 사실만, 선택은 합계에만 더한다. 둘을 잇는 값과 투표 시각은 남기지 않는다.
 * 선택을 로그나 감사 기록에 남기지 않도록 주의한다.
 */
export async function vote(req: Request, env: Env) {
  if (!validPost(req)) return reply({ error: '요청 출처를 확인해 주세요.' }, 403)
  const id = await account(req, env)
  if (!id) return reply({ error: '로그인이 만료되었습니다. 학교 이메일로 다시 인증해 주세요.', login: false }, 401)
  const body = await readBody(req), db = env.DB
  if (!await allow(env, 'vote:' + id, 20, 60 * MINUTE)) return reply({ error: '요청이 많습니다. 잠시 후 다시 시도해 주세요.' }, 429)
  const choice = CHOICES.find(c => c === body?.choice)
  if (!choice) return reply({ error: '찬성, 반대, 기권 가운데 하나를 골라 주세요.' }, 400)
  if (body?.student !== true || body.agree !== true || body.sensitive !== true || body.transfer !== true) return reply({ error: '필수 동의 항목을 모두 확인해 주세요.' }, 400)
  if (phaseOf(env, await getSettings(env)) !== 'open') return reply({ error: '지금은 투표를 받지 않습니다.' }, 403)
  // 위치는 휴대전화가 확인한 결과만 받는다(app/vote/locate.ts). 해외 IP는 VPN으로 보고 막으며 국가는 저장하지 않는다.
  if ((req.headers.get('cf-ipcountry') ?? 'KR') !== 'KR') return reply({ error: '해외 인터넷으로 연결되어 있습니다. VPN을 끄거나 학교 와이파이에 연결하고 다시 눌러 주세요.' }, 422)
  if (body.near !== true) return reply({ error: '총회 현장에 있는지 위치를 확인하지 못했습니다. 새로고침 후 다시 시도해 주세요.' }, 422)
  if (!await venueOk(env, body.venue)) return reply({ error: '현장 코드가 다르거나 시간이 지났습니다. 현장 화면에 나온 지금 코드를 입력해 주세요.' }, 422)

  const ballot = Number(body.ballot) || 0, privacy = Number(body.privacy) || 0, voter = await voterId(env, id), token = crypto.randomUUID()
  const mine = 'EXISTS(SELECT 1 FROM ballot_voters WHERE account=?1 AND token=?2)'
  // 한 트랜잭션에서 처리한다. token은 이번 요청이 기록을 만들었는지 확인하는 데만 쓰고 바로 비운다.
  const [inserted, , , , counts] = await db.batch([
    db.prepare(
      `INSERT INTO ballot_voters(account,token,consentVersion) SELECT ?1,?2,?3
       WHERE EXISTS(SELECT 1 FROM settings WHERE id=1 AND paused=0 AND voteOpens<=?4 AND (voteCloses IS NULL OR voteCloses>?4))
         AND ?5=(SELECT MAX(version) FROM documents WHERE kind='ballot' AND status='published')
         AND ?6=(SELECT MAX(version) FROM documents WHERE kind='privacy' AND status='published')
         AND NOT EXISTS(SELECT 1 FROM ballot_voters WHERE account=?1) RETURNING token`)
      .bind(voter, token, `ballot-${ballot}/privacy-${privacy}/sensitive/transfer`, Date.now(), ballot, privacy),
    db.prepare(`UPDATE ballot_counts SET votes=votes+1 WHERE choice=?3 AND ${mine}`).bind(voter, token, choice),
    // 투표하면 바로 로그아웃해 로그인 기록과 공용 기기에 흔적이 남지 않게 한다.
    db.prepare(`DELETE FROM login_sessions WHERE account=?3 AND ${mine}`).bind(voter, token, id),
    db.prepare(`UPDATE ballot_voters SET token='' WHERE account=?1 AND token=?2`).bind(voter, token),
    db.prepare(COUNTS),
  ])
  if (inserted.results.length) {
    // 전송에 실패해도 표는 이미 저장됐다. 화면은 1분마다 다시 확인한다.
    waitUntil(live(env).push(tallyOf(counts.results as { choice: Choice; votes: number }[])).catch(() => console.error('live push failed')))
    return reply({ ok: true }, 200, setCookie(COOKIE, '', 0, 'Lax'))
  }
  const again = await db.prepare('SELECT 1 FROM ballot_voters WHERE account=?').bind(voter).first()
  return again ? reply({ error: '이미 투표한 계정입니다.' }, 409)
    : reply({ error: '안건이나 처리방침이 바뀌었거나 투표가 끝났습니다. 새로고침 후 다시 확인해 주세요.' }, 409)
}
