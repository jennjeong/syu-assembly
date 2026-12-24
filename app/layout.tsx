import type { Metadata, Viewport } from 'next'
import { BRAND } from '@/lib/site'
import './globals.css'
import './night.css'

const title = BRAND
const description = '삼육대학교 총학생회 비상대책위원회가 주최하는 학생총회 안건 찬반 투표입니다. 이름과 학번을 받지 않습니다.'
// 카카오톡 등에서 링크를 공유할 때 보이는 이미지(1200x630)
const url = 'https://syu-assemble.com', images = [{ url: url + '/og.jpg', width: 1200, height: 630, alt: title }]
export const metadata: Metadata = { title, description, icons: '/icon.svg', openGraph: { title, description, url, images, locale: 'ko_KR', type: 'website' }, twitter: { card: 'summary_large_image', title, description, images } }
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#131c2e' }
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="ko"><body><link rel="preload" href="/fonts/myeongjo-regular.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />{children}</body></html>
}
