import { env } from 'cloudflare:workers'
import { headers } from 'next/headers'
import { currentDoc, fill } from '@/lib/docs'
import { getSettings } from '@/lib/state'
import { getVote } from '@/lib/vote'
import { Home } from './home'

export const dynamic = 'force-dynamic'
export default async function Page() {
  const request = new Request('https://internal/', { headers: new Headers({ cookie: (await headers()).get('cookie') ?? '' }) })
  const [status, settings, ballot, notice, privacy] = await Promise.all([getVote(request, env), getSettings(env), currentDoc(env, 'ballot'), currentDoc(env, 'notice'), currentDoc(env, 'privacy')])
  return <Home initial={status} ballot={ballot} notice={notice} privacy={{ ...privacy, body: fill(privacy.body, env, settings) }} />
}
