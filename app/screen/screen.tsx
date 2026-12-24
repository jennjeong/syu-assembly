'use client'
import { useEffect, useState } from 'react'
import { api, errorText } from '../api'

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
  const host = typeof location === 'undefined' ? '' : location.host
  return <main className="screen">
    <h1>학생총회 안건 찬반 투표</h1>
    <p suppressHydrationWarning><strong>{host}</strong>에 접속해 투표해 주세요.</p>
    <div className="venue"><small>현장 코드</small><b>{code || '·····'}</b><progress max={60} value={left} aria-label="다음 코드까지 남은 시간" /><small>{left}초 뒤 새 코드로 바뀝니다. 바뀐 뒤에도 2분 동안은 이전 코드를 입력할 수 있습니다.</small></div>
    <div role="status">{msg}</div>
  </main>
}
