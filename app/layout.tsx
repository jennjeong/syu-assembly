import type { Metadata, Viewport } from 'next'
import { BRAND, OPERATOR } from '@/lib/site'
import './globals.css'

const title = BRAND
const description = `${OPERATOR}이 진행하는 학생총회 소집 동의 서명입니다.`
export const metadata: Metadata = { title, description, icons: '/icon.svg', openGraph: { title, description, locale: 'ko_KR', type: 'website' } }
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#ffffff' }
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="ko"><body>{children}</body></html>
}
