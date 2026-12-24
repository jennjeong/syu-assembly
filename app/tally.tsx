import { CHOICE, CHOICES, POLL, percent, sum } from '@/lib/site'
import type { PollStatus } from '@/lib/vote'

/** 의안 하나의 현황. 막대 하나에 찬성, 반대, 기권을 함께 담고, 색만으로 구분하지 않도록 이름과 숫자를 적는다. 비율은 기권을 포함한 전체 투표자를 기준으로 한다. */
export function Count({ poll, goal }: { poll: PollStatus; goal: number }) {
  const total = sum(poll), part = (v: number) => total ? v * 100 / total : 0
  const bars = CHOICES.map((c, i) => ({ c, x: CHOICES.slice(0, i).reduce((n, k) => n + part(poll[k]), 0), w: part(poll[c]) })).filter(b => b.w)
  return <article className="tally"><header><h3>{POLL[poll.id]}</h3><p><b>{total.toLocaleString('ko-KR')}명</b>이 투표했습니다</p><p>재학생 {goal.toLocaleString('ko-KR')}명 중 {percent(total, goal)}{poll.phase === 'closed' && ', 최종 결과'}</p></header>
    <div aria-live="polite">
      <svg aria-hidden="true">{bars.map(b => <rect key={b.c} className={b.c} x={b.x + '%'} width={b.w + '%'} height="100%" />)}{bars.slice(1).map(b => <line key={b.c} x1={b.x + '%'} x2={b.x + '%'} y2="100%" />)}</svg>
      <ul>{CHOICES.map(c => <li key={c} className={c}><b>{CHOICE[c]} {poll[c].toLocaleString('ko-KR')}표</b> {Math.round(part(poll[c]) * 10) / 10}%</li>)}</ul>
    </div></article>
}
