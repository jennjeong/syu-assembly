import type { Metadata } from 'next'
import { Screen } from './screen'
export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: '현장 코드', robots: 'noindex' }
export default function Page() { return <Screen /> }
