import { env } from 'cloudflare:workers'
import { getScreen } from '@/lib/venue'
export const dynamic = 'force-dynamic'
export const GET = (req: Request) => getScreen(req, env)
