import type { Metadata } from 'next'
import { Join } from './join'
export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: '투표권 받기', robots: 'noindex' }
export default function Page() { return <Join /> }
