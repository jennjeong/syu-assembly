'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { encode } from 'uqr'
import { group } from '@/lib/code'
import { ApiError, api, errorText } from '../api'
import { connect } from '../live'
import { Ground } from '../ground'
import { Tag } from '../mark'

type Next = { entry: string | null; left?: number; used?: number }
/** 어두운 배경에 밝은 무늬로 그리면 인식하지 못하는 휴대전화가 있어 입장 QR은 밝은 바탕에 그린다. */
function Code({ text }: { text: string }) {
  const { data, size } = encode(text, { ecc: 'M', border: 2 })
  return <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label="입장 QR 코드" shapeRendering="crispEdges"><path d={data.flatMap((row, y) => row.flatMap((on, x) => on ? [`M${x} ${y}h1v1h-1z`] : [])).join('')} /></svg>
}

/** 입장 담당자의 태블릿이나 노트북에 띄운다. 한 사람이 QR을 찍으면 다음 QR로 바뀐다. */
export function Gate() {
  const [now, setNow] = useState<Next>(), [msg, setMsg] = useState(''), [ready, setReady] = useState(true), [manual, setManual] = useState(false), [given, setGiven] = useState(0), counted = useRef(0)
  const entry = useRef<string | null>(null), hold = useRef(false)
  const load = useCallback(async () => {
    try {
      const count = Date.now() - counted.current > 60_000, next = await api<Next>('/api/gate', { entry: entry.current, count })
      if (count) counted.current = Date.now()
      // 방금까지 띄운 QR을 누가 썼다.
      if (entry.current && next.entry !== entry.current) { setGiven(n => n + 1); if (hold.current) setReady(false) }
      entry.current = next.entry; setNow(old => ({ ...old, ...next })); setMsg('')
    } catch (e) { setMsg(errorText(e)); if (e instanceof ApiError && e.status === 401) { entry.current = null; setNow(undefined) } }
  }, [])
  useEffect(() => {
    const close = connect('/api/gate/live', load, data => { if ((data as { used: string }).used === entry.current) load() })
    // 신호를 놓쳐도 10초 안에 바뀐다. 맡아 둔 시간도 함께 늘어난다.
    const t = setInterval(load, 10_000), awake = () => { if (!document.hidden) navigator.wakeLock?.request('screen').catch(() => {}) }
    awake(); document.addEventListener('visibilitychange', awake)
    return () => { close(); clearInterval(t); document.removeEventListener('visibilitychange', awake) }
  }, [load])
  const url = now?.entry && typeof location !== 'undefined' ? `${location.origin}/join?c=${now.entry}` : ''
  return <div className="night"><Ground /><main className="gate">
    <div className="ticket">{url && ready ? <Code text={url} /> : <div>{!now ? <p>{msg || '불러오는 중…'}</p> : url ? <button className="go" onClick={() => setReady(true)}>다음 사람 QR 보이기</button> : <p>남은 투표권이 없습니다. 관리자 화면에서 더 만들어 주세요.</p>}</div>}</div>
    <div className="side"><Tag>학생총회 입장</Tag><h1>휴대전화 카메라로<br />찍어 주세요</h1>
      <p>{url && ready ? <>카메라를 쓸 수 없으면 {location.host}/join 에서 입력<b>{group(now!.entry!)}</b></> : '신분증과 재학 확인 자료를 먼저 확인합니다.'}</p>
      <p className="given" aria-live="polite">{given ? `이 화면에서 ${given}명에게 나눠 줬습니다.` : 'QR은 한 사람만 쓸 수 있고, 찍으면 바로 바뀝니다.'}</p>
      {now?.used !== undefined && now.left !== undefined && <p className="soft">나눠 준 투표권 {now.used.toLocaleString('ko-KR')}장 · 남은 투표권 {now.left.toLocaleString('ko-KR')}장</p>}
      <label className="box"><input type="checkbox" checked={manual} onChange={e => { setManual(e.target.checked); hold.current = e.target.checked; if (!e.target.checked) setReady(true) }} />담당자가 누를 때만 다음 QR 보이기</label>
      <div role="status">{now && msg}</div></div>
  </main></div>
}
