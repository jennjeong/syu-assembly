const n = (v: number) => v.toLocaleString('ko-KR')
/** 찬성과 반대 수. 색만으로 구분하지 않도록 이름과 숫자를 함께 적는다. */
export function Tally({ yes, no }: { yes: number; no: number }) {
  const total = yes + no, rate = (v: number) => total ? `${Math.round(v * 1000 / total) / 10}%` : '0%'
  return <div className="tally" aria-live="polite">
    <dl><div><dt>찬성</dt><dd>{n(yes)}표 <small>{rate(yes)}</small></dd></div><div><dt>반대</dt><dd>{n(no)}표 <small>{rate(no)}</small></dd></div></dl>
    <svg viewBox="0 0 100 4" preserveAspectRatio="none" aria-hidden="true"><rect width="100" height="4" />{total > 0 && <rect className="yes" width={yes * 100 / total} height="4" />}</svg>
  </div>
}
