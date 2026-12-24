import { waitUntil } from 'cloudflare:workers'
import { HOUR, allow, readBody, reply, validPost } from './security'
import { live } from './live'
import { CHOICES, POLLS, type Choice, type Poll, type Tally } from './site'
import { getPolls, getSettings, type PollState } from './state'
import { findTicket } from './ticket'
import { venueOk } from './venue'
type Env = Cloudflare.Env
export type PollStatus = Tally & Pick<PollState, 'id' | 'phase' | 'opens' | 'closes'>
export type VoteStatus = { goal: number; polls: PollStatus[] }

type Count = { poll: Poll; choice: Choice; votes: number }
const COUNTS = 'SELECT poll,choice,votes FROM ballot_counts'
const tallyOf = (rows: Count[], poll: Poll): Tally => ({ yes: 0, no: 0, abstain: 0, ...Object.fromEntries(rows.filter(r => r.poll === poll).map(r => [r.choice, r.votes])) })

export async function getVote(env: Env): Promise<VoteStatus> {
  const [polls, s, counts] = await Promise.all([getPolls(env), getSettings(env), env.DB.prepare(COUNTS).all<Count>()])
  return { goal: s.goal, polls: polls.map(({ id, phase, opens, closes }) => ({ id, phase, opens, closes, ...tallyOf(counts.results, id) })) }
}

/**
 * 투표권에는 어느 의안에 투표했다는 사실만, 선택은 합계에만 더한다. 둘을 잇는 값과 투표 시각은 남기지 않는다.
 * 선택을 로그나 감사 기록에 남기지 않도록 주의한다.
 */
export async function vote(req: Request, env: Env) {
  if (!validPost(req)) return reply({ error: '요청 출처를 확인해 주세요.' }, 403)
  const body = await readBody(req), db = env.DB, ticket = await findTicket(env, body?.ticket)
  if (!ticket) return reply({ error: '투표권을 확인할 수 없습니다. 새로고침한 뒤 복구 코드를 입력해 주세요.' }, 401)
  if (!await allow(env, 'vote:' + ticket, 40, HOUR, true)) return reply({ error: '요청이 많습니다. 잠시 후 다시 시도해 주세요.' }, 429)
  const poll = POLLS.find(p => p === body?.poll), choice = CHOICES.find(c => c === body?.choice)
  if (!poll || !choice) return reply({ error: '찬성, 반대, 기권 가운데 하나를 골라 주세요.' }, 400)
  if (body?.student !== true || body.agree !== true || body.sensitive !== true || body.transfer !== true) return reply({ error: '필수 동의 항목을 모두 확인해 주세요.' }, 400)
  if ((await getPolls(env)).find(p => p.id === poll)?.phase !== 'open') return reply({ error: '지금은 이 의안의 투표를 받지 않습니다.' }, 403)
  // 위치는 휴대전화가 확인한 결과만 받는다(app/vote/locate.ts). 해외 IP는 VPN으로 보고 막으며 국가는 저장하지 않는다.
  if ((req.headers.get('cf-ipcountry') ?? 'KR') !== 'KR') return reply({ error: '해외 인터넷으로 연결되어 있습니다. VPN을 끄거나 학교 와이파이에 연결하고 다시 눌러 주세요.' }, 422)
  if (body.near !== true) return reply({ error: '총회 현장에 있는지 위치를 확인하지 못했습니다. 새로고침 후 다시 시도해 주세요.' }, 422)
  if (!await venueOk(env, body.venue)) return reply({ error: '현장 코드가 다르거나 시간이 지났습니다. 현장 화면에 나온 지금 코드를 입력해 주세요.' }, 422)

  const doc = Number(body.doc) || 0, privacy = Number(body.privacy) || 0, once = crypto.randomUUID()
  const mine = 'EXISTS(SELECT 1 FROM ticket_votes WHERE ticket=?1 AND poll=?2 AND once=?3)'
  // 한 트랜잭션에서 처리한다. once는 이번 요청이 기록을 만들었는지 확인하는 데만 쓰고 바로 비운다.
  const [inserted, , , counts] = await db.batch([
    db.prepare(
      `INSERT INTO ticket_votes(ticket,poll,once,consent) SELECT ?1,?2,?3,?4
       WHERE EXISTS(SELECT 1 FROM polls WHERE id=?2 AND paused=0 AND opens<=?5 AND (closes IS NULL OR closes>?5))
         AND EXISTS(SELECT 1 FROM tickets WHERE code=?1 AND status='USED')
         AND ?6=(SELECT MAX(version) FROM documents WHERE kind=?2 AND status='published')
         AND ?7=(SELECT MAX(version) FROM documents WHERE kind='privacy' AND status='published')
         AND NOT EXISTS(SELECT 1 FROM ticket_votes WHERE ticket=?1 AND poll=?2) RETURNING once`)
      .bind(ticket, poll, once, `${poll}-${doc}/privacy-${privacy}/sensitive/transfer`, Date.now(), doc, privacy),
    db.prepare(`UPDATE ballot_counts SET votes=votes+1 WHERE poll=?2 AND choice=?4 AND ${mine}`).bind(ticket, poll, once, choice),
    db.prepare(`UPDATE ticket_votes SET once='' WHERE ticket=?1 AND poll=?2 AND once=?3`).bind(ticket, poll, once),
    db.prepare(COUNTS),
  ])
  if (inserted.results.length) {
    // 전송에 실패해도 표는 이미 저장됐다. 화면은 3분마다 다시 확인한다.
    waitUntil(live(env).send(JSON.stringify({ poll, ...tallyOf(counts.results as Count[], poll) })).catch(() => console.error('live push failed')))
    return reply({ ok: true })
  }
  const again = await db.prepare('SELECT 1 FROM ticket_votes WHERE ticket=? AND poll=?').bind(ticket, poll).first()
  return again ? reply({ error: '이 의안에는 이미 투표했습니다.' }, 409)
    : reply({ error: '의안이나 처리방침이 바뀌었거나 투표가 끝났습니다. 새로고침 후 다시 확인해 주세요.' }, 409)
}
