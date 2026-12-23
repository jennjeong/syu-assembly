import { env } from 'cloudflare:workers'
import { headers } from 'next/headers'
import { currentDoc, fill } from '@/lib/docs'
import { getStatus } from '@/lib/signature'
import { getSettings } from '@/lib/state'
import { Home } from './home'

export const dynamic = 'force-dynamic'
export default async function Page() {
  const request = new Request('https://internal/', { headers: new Headers({ cookie: (await headers()).get('cookie') ?? '' }) })
  const [status, settings, statement, notice, privacy] = await Promise.all([getStatus(request, env), getSettings(env), currentDoc(env, 'statement'), currentDoc(env, 'notice'), currentDoc(env, 'privacy')])
  return <Home initial={status} statement={statement} notice={notice} officer={env.PRIVACY_OFFICER ?? ''} privacy={{ ...privacy, body: fill(privacy.body, env, settings) }} />
}
