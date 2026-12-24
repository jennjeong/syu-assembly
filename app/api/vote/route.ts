import { env } from 'cloudflare:workers'
import { reply } from '@/lib/security'
import { getVote, vote } from '@/lib/vote'
export const dynamic = 'force-dynamic'
export const GET = async () => reply(await getVote(env))
export const POST = (req: Request) => vote(req, env)
