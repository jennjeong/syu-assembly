import { BRAND } from '@/lib/site'

/** 비대위 이름 ‘청명’을 새긴 표시. 학교 로고가 아니다. */
export const Mark = () => <svg className="mark" viewBox="0 0 33 36" aria-hidden="true"><rect x=".5" y=".5" width="32" height="35" rx="5.5" fill="none" stroke="currentColor" /><text x="9" y="16.4">청</text><text x="9" y="30.8">명</text></svg>
export const Brand = () => <a href="/" className="brand"><Mark />{BRAND}</a>
/** 구역 이름표 */
export const Tag = ({ children }: { children: React.ReactNode }) => <p className="tag"><svg viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="5.25" fill="none" stroke="currentColor" strokeWidth="1.5" /><circle cx="6" cy="6" r="1.5" fill="currentColor" /></svg><span>{children}</span></p>
/** 투표소에서 쓰는 기표 도장 모양 */
export const Stamp = () => <svg className="stamp" viewBox="0 0 60 60" fill="none" stroke="currentColor" strokeWidth="5" aria-hidden="true"><circle cx="30" cy="30" r="25" /><path d="M27 13v34M27 27l14 8" /></svg>
/** 펼친 항목 앞의 화살표 */
export const Turn = () => <svg className="turn" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M2 1V16H22M16 22L22 16L16 10" /></svg>
