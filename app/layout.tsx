import type { Metadata, Viewport } from 'next'
import { BRAND, OPERATOR } from '@/lib/site'
import './globals.css'

const title = BRAND
const description = `${OPERATOR}이 진행하는 학생총회 소집 동의 서명입니다.`
// 카카오톡 등에서 링크를 공유할 때 보이는 이미지(1200x630)
const url = 'https://syu-statement.jenxhiy.pro', images = [{ url: url + '/og.jpg', width: 1200, height: 630, alt: title }]
export const metadata: Metadata = { title, description, icons: '/icon.svg', openGraph: { title, description, url, images, locale: 'ko_KR', type: 'website' }, twitter: { card: 'summary_large_image', title, description, images } }
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#ffffff' }
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="ko"><body>{children}</body></html>
}
