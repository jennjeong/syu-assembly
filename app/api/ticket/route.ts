import { env } from 'cloudflare:workers'
import { ticket } from '@/lib/ticket'
export const dynamic = 'force-dynamic'
export const POST = (req: Request) => ticket(req, env)
