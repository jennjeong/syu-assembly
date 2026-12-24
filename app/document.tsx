import { Fragment } from 'react'

const EMAIL = /([\w.+-]+@[\w-]+(?:\.[\w-]+)+)/
function Line({ children }: { children: string }) {
  return children.split(EMAIL).map((part, i) => i % 2 ? <a key={i} href={'mailto:' + part}>{part}</a> : <Fragment key={i}>{part}</Fragment>)
}
/** 저장된 문서를 표시한다. '# ' 제목, '- ' 목록, '> ' 맺음말만 지원하고 HTML은 해석하지 않는다. */
export function Document({ body, level = 3 }: { body: string; level?: 2 | 3 }) {
  const Heading = level === 2 ? 'h2' : 'h3'
  return body.split(/\n{2,}/).map((block, i) => {
    if (block.startsWith('# ')) return <Heading key={i}>{block.slice(2)}</Heading>
    if (block.startsWith('> ')) return <strong key={i}>{block.slice(2)}</strong>
    const lines = block.split('\n'), items = lines.filter(l => l.startsWith('- ')), intro = lines.filter(l => !l.startsWith('- '))
    return <Fragment key={i}>
      {intro.length > 0 && <p><Line>{intro.join(' ')}</Line></p>}
      {items.length > 0 && <ul>{items.map((l, j) => <li key={j}><Line>{l.slice(2)}</Line></li>)}</ul>}
    </Fragment>
  })
}
export function effective(published: number) {
  return published ? '시행일 ' + new Date(published).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'long' }) : '접수 전 검토본(시행 전)'
}
/** 안건 문서를 제목, 찬성·반대·기권의 뜻, 나머지 설명으로 나눈다. 이 모양이 아니면 null을 돌려주고 화면은 문서를 그대로 보여 준다. */
export function agenda(body: string) {
  const blocks = body.split(/\n{2,}/), sides = blocks[1]?.match(/^- 찬성: (.+)\n- 반대: (.+)\n- 기권: (.+)$/)
  return blocks[0].startsWith('# ') && sides ? { title: blocks[0].slice(2), yes: sides[1], no: sides[2], abstain: sides[3], rest: blocks.slice(2).join('\n\n') } : null
}
