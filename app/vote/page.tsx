import { env } from 'cloudflare:workers'
import type { Metadata } from 'next'
import { currentDoc } from '@/lib/docs'
import { BRAND } from '@/lib/site'
import { getVote } from '@/lib/vote'
import { Vote } from './vote'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: `학생총회 안건 찬반 투표 | ${BRAND}` }
export default async function Page() {
  const [status, first, ballot, privacy] = await Promise.all([getVote(env), currentDoc(env, 'first'), currentDoc(env, 'ballot'), currentDoc(env, 'privacy')])
  return <Vote initial={status} docs={{ first, ballot }} privacy={privacy.version} />
}
