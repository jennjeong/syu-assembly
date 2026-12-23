import { env } from 'cloudflare:workers'
import { adminGet, adminPost } from '@/lib/admin'
export const dynamic = 'force-dynamic'
export const GET = (req: Request) => adminGet(req, env)
export const POST = (req: Request) => adminPost(req, env)
