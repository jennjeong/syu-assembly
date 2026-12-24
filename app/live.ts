import { useEffect, type Dispatch, type SetStateAction } from 'react'
import { sum, type Tally } from '@/lib/site'
import type { VoteStatus } from '@/lib/vote'

/** 표가 들어오는 즉시 합계를 받아 화면에 반영한다. 연결이 끊기면 조금씩 간격을 늘려 다시 연결한다. */
export function useLive(active: boolean, setStatus: Dispatch<SetStateAction<VoteStatus>>, refresh: () => Promise<unknown>) {
  useEffect(() => {
    if (!active) return
    let ws: WebSocket, timer: ReturnType<typeof setTimeout>, later: ReturnType<typeof setTimeout>, tries = 0, stop = false
    const connect = () => {
      ws = new WebSocket(location.origin.replace('http', 'ws') + '/api/live')
      ws.onopen = () => { tries = 0; refresh().catch(() => {}) } // 연결하기 직전에 들어온 표까지 맞춘다.
      ws.onmessage = e => {
        const { changed, ...tally }: Tally & { changed?: boolean } = JSON.parse(e.data)
        // 투표가 시작되거나 끝났다. 한꺼번에 몰리지 않게 조금씩 나누어 다시 확인한다.
        if (changed) later = setTimeout(() => refresh().catch(() => {}), Math.random() * 2000)
        // 순서가 뒤바뀌어 온 예전 합계는 버린다.
        setStatus(s => sum(tally) > sum(s) ? { ...s, ...tally } : s)
      }
      ws.onclose = () => { if (!stop) timer = setTimeout(connect, Math.min(30_000, 1000 * 2 ** tries++) * (0.5 + Math.random())) }
    }
    connect()
    return () => { stop = true; clearTimeout(timer); clearTimeout(later); ws.close() }
  }, [active, setStatus, refresh])
}
