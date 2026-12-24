const seoul = (ms: number, options: Intl.DateTimeFormatOptions) => new Date(ms).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', ...options })
export const time = (ms: number | null) => ms ? seoul(ms, { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : ''
/** 시작과 종료를 짧게 적는다. 같은 날이면 '12월 28일 17:00~23:59'처럼 날짜를 한 번만 쓴다. */
export function span(from: number | null, to: number | null) {
  if (!from || !to) return ''
  const day = (ms: number) => seoul(ms, { month: 'long', day: 'numeric' }), clock = (ms: number) => seoul(ms, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  return `${day(from)} ${clock(from)}~${day(from) === day(to) ? '' : day(to) + ' '}${clock(to)}`
}
