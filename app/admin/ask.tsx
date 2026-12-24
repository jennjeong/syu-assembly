'use client'
import { show } from '../dialog'
import { useCallback, useEffect, useRef, useState } from 'react'

type Question = { title: string; text: string; ok: string; word?: string }
// 되돌릴 수 없는 작업을 확인한다. word가 있으면 똑같이 입력해야 진행된다.
export function useAsk() {
  const box = useRef<HTMLDialogElement>(null), done = useRef<(v: boolean) => void>(undefined), [q, setQ] = useState<Question>()
  useEffect(() => { if (q) show(box.current) }, [q])
  const ask = useCallback((question: Question) => new Promise<boolean>(r => { done.current = r; setQ(question) }), [])
  const finish = (v: boolean) => { done.current?.(v); done.current = undefined; box.current?.close() }
  const view = q && <dialog ref={box} aria-labelledby="ask-title" onClose={() => { finish(false); setQ(undefined) }}>
    <form onSubmit={e => { e.preventDefault(); finish(true) }}>
      <h2 id="ask-title">{q.title}</h2><p>{q.text}</p>
      {q.word && <label>계속하려면 ‘{q.word}’ 입력<input required pattern={q.word} title={q.word} autoComplete="off" /></label>}
      <div className="actions"><button type="button" className="outline" onClick={() => finish(false)}>취소</button><button className="primary">{q.ok}</button></div>
    </form></dialog>
  return { ask, view }
}
