import { CHOICE, CHOICES, sum, type Tally as Counts } from '@/lib/site'

/** 찬성, 반대, 기권 수. 비율은 기권을 포함한 전체 투표자를 기준으로 한다. 색만으로 구분하지 않도록 이름과 숫자를 함께 적는다. */
export function Tally({ votes }: { votes: Counts }) {
  const total = sum(votes), part = (v: number) => total ? v * 100 / total : 0
  return <div className="tally" aria-live="polite">
    <dl>{CHOICES.map(c => <div key={c}><dt>{CHOICE[c]}</dt><dd><b>{votes[c].toLocaleString('ko-KR')}표</b><small>{Math.round(part(votes[c]) * 10) / 10}%</small></dd></div>)}</dl>
    <svg viewBox="0 0 100 2" preserveAspectRatio="none" aria-hidden="true"><rect width="100" height="2" /><rect className="no" x={part(votes.yes)} width={part(votes.no)} height="2" /><rect className="yes" width={part(votes.yes)} height="2" /></svg>
  </div>
}
