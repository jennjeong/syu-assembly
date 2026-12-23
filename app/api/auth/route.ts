import { env } from 'cloudflare:workers'
import { auth } from '@/lib/school'
export const dynamic = 'force-dynamic'
export const POST = (req: Request) => auth(req, env)
