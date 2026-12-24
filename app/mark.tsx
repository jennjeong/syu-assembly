import { useId } from 'react'
import { BRAND } from '@/lib/site'

/** 비대위 이름 ‘청명’을 새긴 표시. 학교 로고가 아니다. */
export const Mark = () => <svg className="mark" viewBox="0 0 33 36" aria-hidden="true"><rect x=".5" y=".5" width="32" height="35" rx="5.5" fill="none" stroke="currentColor" /><text x="9" y="16.4">청</text><text x="9" y="30.8">명</text></svg>
export const Brand = () => <a href="/" className="brand"><Mark />{BRAND}</a>
/** 구역 이름표 */
export const Tag = ({ children }: { children: React.ReactNode }) => <p className="tag"><svg viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="5.25" fill="none" stroke="currentColor" strokeWidth="1.5" /><circle cx="6" cy="6" r="1.5" fill="currentColor" /></svg><span>{children}</span></p>
/** 투표소 기표 도장: 원 안에 점 복(卜)자. 가장자리와 안쪽을 조금 고르지 않게 해 붉은 인주로 찍은 자국처럼 보이게 한다. */
export function Stamp() {
  const ink = useId()
  return <svg className="stamp" viewBox="0 0 60 60" aria-hidden="true">
    <filter id={ink} x="-10%" y="-10%" width="120%" height="120%">
      <feTurbulence type="fractalNoise" baseFrequency=".22" numOctaves="2" seed="7" result="edge" /><feDisplacementMap in="SourceGraphic" in2="edge" scale=".9" xChannelSelector="R" yChannelSelector="G" result="mark" />
      <feTurbulence type="fractalNoise" baseFrequency=".5" numOctaves="3" seed="3" /><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -4 3.35" result="grain" /><feComposite in="mark" in2="grain" operator="in" />
    </filter>
    <g filter={`url(#${ink})`}><circle cx="30" cy="30" r="24.5" fill="none" stroke="currentColor" strokeWidth="4.6" /><path fill="currentColor" d="M23.6 11.8h5.6v12.4l15 9.2-3.1 4.9-11.9-7.5v17.4h-5.6z" /></g>
  </svg>
}
/** 펼친 항목 앞의 화살표 */
export const Turn = () => <svg className="turn" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M2 1V16H22M16 22L22 16L16 10" /></svg>
