import { env } from 'cloudflare:workers'
import { gate } from '@/lib/ticket'
export const dynamic = 'force-dynamic'
export const POST = (req: Request) => gate(req, env)
