import { env } from 'cloudflare:workers'
import { currentDoc, fill } from '@/lib/docs'
import { getPolls } from '@/lib/state'
import { getVote } from '@/lib/vote'
import { Home } from './home'

export const dynamic = 'force-dynamic'
export default async function Page() {
  const [status, polls, first, ballot, notice, privacy] = await Promise.all([getVote(env), getPolls(env), currentDoc(env, 'first'), currentDoc(env, 'ballot'), currentDoc(env, 'notice'), currentDoc(env, 'privacy')])
  return <Home initial={status} docs={{ first, ballot }} notice={notice} privacy={{ ...privacy, body: fill(privacy.body, env, polls) }} />
}
