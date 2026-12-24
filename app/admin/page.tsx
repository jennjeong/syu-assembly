import type { Metadata } from 'next'
import { Admin } from './admin'
export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: '운영 관리', robots: 'noindex' }
export default function Page() { return <div className="day"><Admin /></div> }
