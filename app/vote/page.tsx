import { env } from 'cloudflare:workers'
import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { currentDoc } from '@/lib/docs'
import { BRAND } from '@/lib/site'
import { getVote } from '@/lib/vote'
import { Vote } from './vote'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: `학생총회 소집 찬반 투표 | ${BRAND}` }
export default async function Page() {
  const request = new Request('https://internal/', { headers: new Headers({ cookie: (await headers()).get('cookie') ?? '' }) })
  const [status, ballot, privacy] = await Promise.all([getVote(request, env), currentDoc(env, 'ballot'), currentDoc(env, 'privacy')])
  return <Vote initial={status} ballot={ballot} privacy={privacy.version} />
}
