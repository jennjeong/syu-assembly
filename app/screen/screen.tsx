'use client'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { api, errorText } from '../api'
import { Ground } from '../ground'
import { Tag } from '../mark'

/** 총회 현장의 큰 화면에 띄우는 페이지. 1분마다 새 코드를 받아 온다. */
export function Screen() {
  const [code, setCode] = useState(''), [until, setUntil] = useState(0), [left, setLeft] = useState(0), [msg, setMsg] = useState('')
  useEffect(() => {
    let stop = false, t: ReturnType<typeof setTimeout>
    const load = async () => {
      let next = 3000
      try {
        const r = await api<{ code: string; left: number }>('/api/screen')
        if (stop) return
        setCode(r.code); setLeft(Math.ceil(r.left / 1000)); setUntil(Date.now() + r.left); setMsg(''); next = r.left + 200
      } catch (e) { if (!stop) setMsg(errorText(e)) }
      if (!stop) t = setTimeout(load, next)
    }
    load()
    return () => { stop = true; clearTimeout(t) }
  }, [])
  useEffect(() => {
    const tick = () => setLeft(Math.max(0, Math.ceil((until - Date.now()) / 1000))), t = setInterval(tick, 250)
    return () => clearInterval(t)
  }, [until])
  const host = useSyncExternalStore(() => () => {}, () => location.host, () => '')
  return <div className="night"><Ground /><main className="screen">
    <div className="where"><Tag>학생총회 안건 찬반 투표</Tag>
      <h1>휴대전화로<br />투표해 주세요</h1>
      {/* eslint-disable-next-line @next/next/no-img-element -- 크기를 바꿀 필요가 없는 SVG */}
      <img src="/qr.svg" width="33" height="33" alt="투표 화면으로 이동하는 QR 코드" />
      <p>QR 코드를 찍거나 주소를 입력하세요.<strong>{host}</strong></p></div>
    <div className="venue"><p>현장 코드</p><b>{code || '·····'}</b><progress max={60} value={left} aria-label="다음 코드까지 남은 시간" /><p>{left}초 뒤 새 코드로 바뀝니다.</p><small>바뀐 뒤에도 2분 동안은 이전 코드를 입력할 수 있습니다.</small><div role="status">{msg}</div></div>
  </main></div>
}
