import { env } from 'cloudflare:workers'
import { reply } from '@/lib/security'
import { getStatus, sign } from '@/lib/signature'
export const dynamic = 'force-dynamic'
export const GET = async (req: Request) => reply(await getStatus(req, env))
export const POST = (req: Request) => sign(req, env)
