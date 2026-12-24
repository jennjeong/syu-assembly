'use client'
import { show } from '../dialog'
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, X } from 'lucide-react'

const DAY = 86_400_000, WEEK = ['일', '월', '화', '수', '목', '금', '토'], pad = (n: number) => String(n).padStart(2, '0')
// 날짜는 UTC 자정으로 계산해 접속한 기기의 시간대에 영향받지 않게 한다. 값은 한국 시간 'YYYY-MM-DDTHH:MM'이다.
const parse = (v: string) => Date.parse(v.slice(0, 10) + 'T00:00:00Z')
const label = (day: number) => { const d = new Date(day); return `${d.getUTCFullYear()}. ${d.getUTCMonth() + 1}. ${d.getUTCDate()}. (${WEEK[d.getUTCDay()]})` }
const addMonth = (day: number, n: number) => {
  const d = new Date(day), y = d.getUTCFullYear(), m = d.getUTCMonth() + n
  return Date.UTC(y, m, Math.min(d.getUTCDate(), new Date(Date.UTC(y, m + 1, 0)).getUTCDate()))
}

export function DateTime({ name, title, value: initial }: { name: string; title: string; value: string }) {
  const id = useId(), box = useRef<HTMLDialogElement>(null), grid = useRef<HTMLDivElement>(null)
  const [value, setValue] = useState(initial), [today, setToday] = useState(0), [day, setDay] = useState(0), [hour, setHour] = useState('00'), [minute, setMinute] = useState('00')
  useEffect(() => { if (day && grid.current?.contains(document.activeElement)) grid.current.querySelector<HTMLElement>('[tabindex="0"]')?.focus() }, [day])
  function open() {
    const now = parse(new Date(Date.now() + 9 * 3_600_000).toISOString())
    setToday(now); setDay(value ? parse(value) : now); setHour(value.slice(11, 13) || '00'); setMinute(value.slice(14, 16) || '00')
    show(box.current)
  }
  function keys(e: KeyboardEvent) {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key], month = { PageUp: -1, PageDown: 1 }[e.key]
    if (!step && !month) return
    e.preventDefault(); setDay(step ? day + step * DAY : addMonth(day, month!))
  }
  const d = new Date(day), first = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1), days = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()
  return <div className="field">
    <label id={id} htmlFor={id + 'b'}>{title}</label>
    <button type="button" id={id + 'b'} className="pick" aria-haspopup="dialog" aria-labelledby={`${id} ${id}v`} onClick={open}><i id={id + 'v'}>{value ? `${label(parse(value))} ${value.slice(11)}` : '정하지 않음'}</i><CalendarDays size={19} /></button>
    <input type="hidden" name={name} value={value} />
    <dialog ref={box} className="calendar" aria-labelledby={id}>
      <div className="top"><h2>{title}</h2><button type="button" aria-label="닫기" onClick={() => box.current?.close()}><X /></button></div>
      <div className="month"><button type="button" aria-label="이전 달" onClick={() => setDay(addMonth(day, -1))}><ChevronLeft /></button><b aria-live="polite">{d.getUTCFullYear()}년 {d.getUTCMonth() + 1}월</b><button type="button" aria-label="다음 달" onClick={() => setDay(addMonth(day, 1))}><ChevronRight /></button></div>
      <div className="days" ref={grid} role="group" aria-label="날짜" onKeyDown={keys}>
        {WEEK.map(w => <i key={w} aria-hidden="true">{w}</i>)}
        {Array.from({ length: days }, (_, i) => first + i * DAY).map((t, i) => <button type="button" key={t} style={i ? undefined : { gridColumnStart: new Date(t).getUTCDay() + 1 }} tabIndex={t === day ? 0 : -1} aria-pressed={t === day} aria-current={t === today ? 'date' : undefined} aria-label={label(t)} onClick={() => setDay(t)}>{i + 1}</button>)}
      </div>
      <div className="clock">
        <select aria-label="시" value={hour} onChange={e => setHour(e.target.value)}>{Array.from({ length: 24 }, (_, i) => <option key={i} value={pad(i)}>{pad(i)}시</option>)}</select>
        <select aria-label="분" value={minute} onChange={e => setMinute(e.target.value)}>{Array.from({ length: 60 }, (_, i) => <option key={i} value={pad(i)}>{pad(i)}분</option>)}</select>
        <button type="button" className="outline" onClick={() => { setHour('00'); setMinute('00') }}>00:00</button><button type="button" className="outline" onClick={() => { setHour('23'); setMinute('59') }}>23:59</button>
      </div>
      <button type="button" className="outline" onClick={() => { setValue(''); box.current?.close() }}>시각 정하지 않기</button>
      <button type="button" className="primary" onClick={() => { setValue(`${new Date(day).toISOString().slice(0, 10)}T${hour}:${minute}`); box.current?.close() }}>{label(day)} {hour}:{minute} 선택</button>
    </dialog>
  </div>
}
