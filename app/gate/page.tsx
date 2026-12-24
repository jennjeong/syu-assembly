import type { Metadata } from 'next'
import { Gate } from './gate'
export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: '입장 QR', robots: 'noindex' }
export default function Page() { return <Gate /> }
