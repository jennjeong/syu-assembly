import { env } from 'cloudflare:workers'
import { me } from '@/lib/signature'
export const dynamic = 'force-dynamic'
export const GET = (req: Request) => me(req, env)
export const POST = (req: Request) => me(req, env)
