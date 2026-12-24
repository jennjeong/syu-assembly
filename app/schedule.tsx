import { Fragment } from 'react'

const DATE = /^\d+년 (\d+월 \d+일)\((.)\)(?: ([\d시분: ]+))?(?:, (.+))?$/
/** 일정 문서를 보여 준다. ‘이름: 2026년 12월 28일(월) 15시, 설명’ 모양의 줄은 날짜 순서로 잇고, 나머지 ‘이름: 설명’은 표로 정리한다. */
export function Schedule({ body }: { body: string }) {
  const lines = body.split('\n').map(l => l.trim()).filter(Boolean), items = lines.filter(l => l.startsWith('- ')).map(l => { const [, name, text] = l.match(/^- (?:([^:]{1,30}): )?(.+)$/)!; return { name, text, date: name ? text.match(DATE) : null } })
  const days = items.filter(i => i.date), facts = items.filter(i => !i.date), notes = lines.filter(l => !l.startsWith('- '))
  return <>
    {days.length > 0 && <ol className="days">{days.map(({ name, date }, i) => <li key={name} data-main={i === days.length - 1 || undefined}><b>{date![1]} <span>{date![2]}{date![3] && ' ' + date![3]}</span></b>{name}{date![4] && <small>{date![4]}</small>}</li>)}</ol>}
    <dl className="facts">{facts.map(({ name, text }) => <div key={text}>{name && <dt>{name}</dt>}<dd>{text}</dd></div>)}</dl>
    {notes.map(n => <Fragment key={n}>{n.startsWith('# ') ? <h3>{n.slice(2)}</h3> : <p className="soft">{n.replace(/^> /, '')}</p>}</Fragment>)}
  </>
}
