const n = (v: number) => v.toLocaleString('ko-KR')
/** 찬성과 반대 수. 색만으로 구분하지 않도록 이름과 숫자를 함께 적는다. */
export function Tally({ yes, no }: { yes: number; no: number }) {
  const total = yes + no, rate = (v: number) => total ? `${Math.round(v * 1000 / total) / 10}%` : '0%'
  return <div className="tally" aria-live="polite">
    <dl><div><dt>찬성</dt><dd><b>{n(yes)}표</b><small>{rate(yes)}</small></dd></div><div><dt>반대</dt><dd><b>{n(no)}표</b><small>{rate(no)}</small></dd></div></dl>
    <svg viewBox="0 0 100 2" preserveAspectRatio="none" aria-hidden="true"><rect width="100" height="2" />{total > 0 && <rect className="yes" width={yes * 100 / total} height="2" />}</svg>
  </div>
}
