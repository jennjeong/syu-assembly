import { useEffect, type Dispatch, type SetStateAction } from 'react'
import { sum, type Poll, type Tally } from '@/lib/site'
import type { VoteStatus } from '@/lib/vote'

/** 웹소켓을 열어 두고, 끊기면 조금씩 간격을 늘려 다시 연결한다. 잠근 휴대전화를 다시 켜면 바로 연결한다. 정리 함수를 돌려준다. */
export function connect(path: string, opened: () => void, message: (data: unknown) => void) {
  let ws: WebSocket, timer: ReturnType<typeof setTimeout>, tries = 0, stop = false
  const open = () => {
    ws = new WebSocket(location.origin.replace('http', 'ws') + path)
    ws.onopen = () => { tries = 0; opened() }
    ws.onmessage = e => message(JSON.parse(e.data))
    ws.onclose = () => { if (!stop) timer = setTimeout(open, Math.min(30_000, 1000 * 2 ** tries++) * (0.5 + Math.random())) }
  }
  // 화면이 꺼진 동안에는 연결이 살아 있는 것처럼 보여도 끊겼을 수 있어 새로 연결한다.
  const wake = () => { if (document.hidden) return; clearTimeout(timer); ws.onclose = ws.onmessage = ws.onopen = null; ws.close(); open() }
  open(); document.addEventListener('visibilitychange', wake)
  return () => { stop = true; clearTimeout(timer); document.removeEventListener('visibilitychange', wake); ws.close() }
}
/** 표가 들어오는 즉시 의안별 합계를 받아 화면에 반영한다. */
export function useLive(active: boolean, setStatus: Dispatch<SetStateAction<VoteStatus>>, refresh: () => Promise<unknown>) {
  useEffect(() => {
    if (!active) return
    let later: ReturnType<typeof setTimeout>
    const again = () => { refresh().catch(() => {}) }
    const close = connect('/api/live', again, data => { // 연결하기 직전에 들어온 표까지 맞춘다.
      // 투표가 시작되거나 끝났다. 한꺼번에 몰리지 않게 조금씩 나누어 다시 확인한다.
      if ((data as { changed?: boolean }).changed) { later = setTimeout(again, Math.random() * 2000); return }
      const { poll, ...tally } = data as Tally & { poll: Poll }
      // 순서가 뒤바뀌어 온 예전 합계는 버린다.
      setStatus(s => ({ ...s, polls: s.polls.map(p => p.id === poll && sum(tally) > sum(p) ? { ...p, ...tally } : p) }))
    })
    return () => { clearTimeout(later); close() }
  }, [active, setStatus, refresh])
}
