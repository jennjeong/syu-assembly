'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import type { Doc } from '@/lib/docs'
import type { VoteStatus } from '@/lib/vote'
import { ASSEMBLY, CHOICE, CHOICES, LIVE_NOTE, OPERATOR, HOST, POLL, percent, sum, type Poll } from '@/lib/site'
import { api } from './api'
import { Document, agenda, effective } from './document'
import { Ground } from './ground'
import { useLive } from './live'
import { Brand, Tag, Turn } from './mark'
import { useReveal } from './reveal'
import { Tally } from './tally'
import { time } from './time'

type Modal = '' | '공유하기' | '개인정보 처리방침'
const READY = '총회에 올 때 휴대전화와 신분증, 재학 확인 자료를 준비해 주세요.'
const sections = [['투표 안건', 'question'], ['참여 순서', 'guide'], ['투표 현황', 'count'], ['익명 처리', 'secret'], ['투표 일정', 'notice'], ['자주 묻는 질문', 'faq']]
const steps = [
  ['입장 확인', '재학 여부와 본인 여부를 확인합니다. 2026년 12월 1일 이후 발급된 재학증명서나 SU-WINGS 실시간 조회 화면을, 유효한 사진 부착 신분증과 함께 보여 주세요.', '2가지', '재학 확인 자료와 신분증'],
  ['투표권 받기', '담당자가 보여 주는 QR을 휴대전화 카메라로 찍습니다. 한 사람이 찍으면 바로 새 QR로 바뀝니다. 투표권을 받으면 나오는 복구 코드는 꼭 캡처해 두세요.', '1장', '한 사람이 받는 투표권'],
  ['찬성, 반대, 기권 선택', '안건과 각 항목의 뜻을 읽고 하나를 고릅니다. 미리 선택된 항목은 없습니다.', '1번', '의안마다 투표할 수 있는 횟수'],
  ['현장 코드 입력', '총회 현장 화면에 나온 숫자를 입력합니다. 이때 휴대전화 위치도 확인해, 선교70주년기념관에서 1km 안에 있어야 투표할 수 있습니다.', '5자리', '1분마다 새 코드로 바뀜'],
  ['투표 확정', '확정한 뒤에는 바꾸거나 취소할 수 없습니다. 의안이 여러 개면 같은 투표권으로 의안마다 투표합니다.', '즉시', '고른 항목의 합계에 반영'],
]
const faq = [
  ['탄핵소추 규탄 안건에서 찬성은 탄핵에 찬성한다는 뜻인가요?', '아닙니다. 이 안건의 찬성은 탄핵소추를 규탄하는 입장을 내는 데 찬성한다는 뜻이고, 반대는 그 입장을 내는 데 반대한다는 뜻입니다.'],
  ['기권하면 어떻게 되나요?', '기권은 찬성이나 반대에 넣지 않고 따로 셉니다. 투표한 것으로 처리되어 나중에 찬성이나 반대로 바꿀 수 없습니다.'],
  ['안건은 어떻게 가결되나요?', `${ASSEMBLY.rule} 이 화면의 비율은 기권을 포함해 투표한 사람 전체를 기준으로 계산한 값입니다. 탄핵소추 규탄 안건이 가결되면 총회 직후 성명을 발표합니다.`],
  ['총회에 입장할 때 무엇이 필요한가요?', '두 가지를 함께 제시해야 합니다. 하나는 유효한 사진 부착 신분증입니다. 다른 하나는 2026년 12월 1일 이후 발급된 재학증명서 1부, 또는 본인이 SU-WINGS에 접속해 성명과 학적상태(‘재학’)가 함께 보이는 실시간 조회 화면입니다. 캡처하거나 촬영한 화면은 인정하지 않습니다.'],
  ['학생총회 제1호 의안은 무엇인가요?', '소집 절차 확인, 한시적 심의·의결 권한 부여, 임시 운영 기준 채택 여부를 묻는 의안입니다. 최종 채택 여부는 학생총회에서 회원들의 표결로 결정합니다. 세부 내용과 임시 운영 기준은 비대위가 총회 전에 공개합니다. 이 사이트에서 탄핵소추 규탄 안건과 따로 투표합니다.'],
  ['현장에 가지 않아도 투표할 수 있나요?', '할 수 없습니다. 투표권을 총회 입구에서만 나눠 줍니다. 투표할 때는 현장 화면에 나오는 5자리 코드를 입력해야 하고, 휴대전화 위치가 선교70주년기념관에서 1km 안이어야 합니다. 코드는 1분마다 바뀝니다.'],
  ['투표권이 사라졌어요.', '투표권은 QR을 찍은 브라우저에 저장됩니다. 카카오톡이 아니라 그때 쓴 Safari나 Chrome에서 열어 보세요. 그래도 없으면 투표 화면에서 복구 코드를 입력해 주세요. 누가 받았는지 저장하지 않으므로 복구 코드까지 잃어버리면 다시 발급할 수 없습니다.'],
  ['현장 코드가 맞지 않다고 나와요.', '코드가 그사이 바뀌었을 수 있습니다. 화면에 지금 나온 코드를 다시 입력해 주세요. 고른 선택은 그대로 남아 있습니다.'],
  ['위치가 확인되지 않아요.', '휴대전화의 위치 기능과 와이파이를 켜고, 브라우저의 위치 권한에서 ‘허용’과 ‘정확한 위치’를 선택해 주세요. VPN과 위치를 바꾸는 앱은 꺼 주세요. 카카오톡이나 인스타그램에서 열었다면 Safari나 Chrome에서 다시 열어 주세요.'],
  ['내 위치가 기록되나요?', '기록되지 않습니다. 위치는 휴대전화 안에서만 확인하고, 서버에는 1km 안에 있다는 결과만 보냅니다. 그 결과도 저장하지 않습니다.'],
  ['투표한 뒤에 바꾸거나 취소할 수 있나요?', '할 수 없습니다. 누가 어느 쪽을 골랐는지 저장하지 않아 어떤 표인지 찾을 수 없기 때문입니다.'],
  ['누가 투표했는지, 어느 쪽을 골랐는지 운영자가 알 수 있나요?', '이름과 학번은 받지 않고, 누가 어느 쪽을 골랐는지도 저장하지 않습니다. 투표권을 누가 언제 받았는지도 남기지 않습니다. 투표권마다 어느 의안에 투표했는지만 남기고, 투표가 끝나면 삭제합니다. 다만 찬성, 반대, 기권 수가 실시간으로 바뀌므로 투표하는 순간을 옆에서 본 사람은 선택을 짐작할 수 있습니다.'],
  ['누가 참여할 수 있나요?', '학생총회에 출석한 삼육대학교 재학생이 참여할 수 있습니다. 의장과 발의자는 정족수에는 포함되지만 표결권이 없습니다. 준비 TF 구성원은 정족수에 포함되고 표결권도 있습니다. 재학 여부는 총회에 입장할 때 확인합니다.'],
  ['결과는 언제 볼 수 있나요?', '찬성, 반대, 기권 수를 투표 중에도 실시간으로 공개합니다. 표가 들어오면 새로고침하지 않아도 화면의 숫자가 바뀝니다.'],
]

export function Home({ initial, docs, notice, privacy }: { initial: VoteStatus; docs: Record<Poll, Doc>; notice: Doc; privacy: Doc }) {
  const [status, setStatus] = useState(initial), [stale, setStale] = useState(false), [modal, setModal] = useState<Modal>('')
  const [msg, setMsg] = useState(''), [here, setHere] = useState(''), [away, setAway] = useState(false), [over, setOver] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null), menu = useRef<HTMLDialogElement>(null), jump = useRef(false), main = useRef<HTMLElement>(null)
  const refresh = useCallback(async () => {
    try { setStatus(await api<VoteStatus>('/api/vote')); setStale(false) } catch { setStale(true) }
  }, [])
  useEffect(() => {
    const t = setInterval(() => { if (!document.hidden) refresh() }, 180_000)
    return () => clearInterval(t)
  }, [refresh])
  useEffect(() => {
    // 아래로 읽는 동안에는 머리글을 치우고, 위로 조금만 올려도 다시 보여 준다.
    let last = scrollY
    const move = () => {
      setOver(scrollY > 8)
      if (Math.abs(scrollY - last) < 4) return
      setAway(!jump.current && scrollY > last && scrollY > innerHeight / 2); last = scrollY
    }
    move()
    addEventListener('scroll', move, { passive: true })
    // 메뉴로 이동하는 동안은 머리글을 남겨 두고, 손으로 움직이기 시작하면 원래대로 돌아간다.
    const own = () => { jump.current = false }, hands = ['wheel', 'touchmove', 'keydown'] as const
    hands.forEach(t => addEventListener(t, own, { passive: true }))
    return () => { removeEventListener('scroll', move); hands.forEach(t => removeEventListener(t, own)) }
  }, [])
  useLive(status.polls.some(p => p.phase !== 'setup' && p.phase !== 'closed'), setStatus, refresh)
  useReveal(main)

  function open(next: Modal) {
    setMsg(''); setModal(next)
    if (!dialog.current?.open) dialog.current?.showModal()
    dialog.current?.scrollTo(0, 0)
  }
  function openMenu() {
    setHere(sections.findLast(([, id]) => document.getElementById(id)!.getBoundingClientRect().top <= innerHeight / 3)?.[1] ?? '')
    menu.current?.showModal()
  }

  const { polls, goal } = status, url = typeof location === 'undefined' ? '' : location.origin, every = (p: string) => polls.every(x => x.phase === p), some = (p: string) => polls.some(x => x.phase === p)
  // 의안이 여러 개라 하나라도 열려 있으면 투표 중으로 안내한다.
  const phase = some('open') ? 'open' : some('paused') ? 'paused' : every('closed') ? 'closed' : some('closed') ? 'next' : every('setup') ? 'setup' : 'before', opens = polls.flatMap(p => p.phase === 'before' && p.opens ? [p.opens] : [])
  const wait = opens.length ? `${time(Math.min(...opens))}부터 투표할 수 있습니다.` : '투표 시간은 아직 정해지지 않았습니다.'
  const guide = {
    setup: `${wait} ${READY}`, before: `${wait} ${READY}`,
    open: '투표권을 받은 휴대전화로 투표해 주세요.', next: '다음 의안의 투표를 기다리고 있습니다.', paused: '투표를 잠시 멈췄습니다. 다시 시작할 때까지 기다려 주세요.',
    closed: '투표가 끝났습니다. 아래 투표 현황의 숫자가 최종 결과입니다.',
  }[phase]
  const label = { setup: '투표 준비 중', before: '투표 화면 열기', open: '투표하기', next: '투표 화면 열기', paused: '투표 화면 열기', closed: '투표 결과 보기' }[phase]
  const go = phase !== 'setup' ? <a className="go" href="/vote">{label}</a> : <button className="go" disabled>{label}</button>

  return <div className="night">
    <Ground />
    <header className={'bar' + (over ? ' over-page' : '') + (away ? ' away' : '')} onFocus={() => setAway(false)}>
      <Brand />
      <button className="lines" onClick={openMenu}><i aria-hidden="true" />메뉴</button>
      <button className="share" onClick={() => open('공유하기')}>공유하기</button>
    </header>
    <main ref={main}>
      <section className="hero">
        <div className="title">
          <h1><span><i>학생총회 안건</i></span><span><i>찬반 투표</i></span></h1>
          <p>{HOST}</p>
        </div>
        <dl><div><dt>총회 일시</dt><dd>{ASSEMBLY.when}</dd></div><div><dt>총회 장소</dt><dd>{ASSEMBLY.place}</dd></div></dl>
        <div className="foot"><p className="phase">{guide}</p>{go}</div>
      </section>

      <section id="question" className="ask"><Tag>투표 안건</Tag>
        {polls.map(({ id }) => { const item = agenda(docs[id].body); return <article key={id}><p className="which">{POLL[id]}</p>{item ? <>
          <h2 data-rise>{item.title}</h2>
          <dl className="sides">{CHOICES.map(c => <div key={c} data-rise><dt>{CHOICE[c]}</dt><dd>{item[c]}</dd></div>)}</dl>
          <div className="rest"><Document body={item.rest} /></div>
        </> : <div className="rest"><Document body={docs[id].body} level={2} /></div>}</article> })}
      </section>

      <section id="guide" className="two"><header><Tag>참여 순서</Tag><h2 data-rise>총회 현장에서<br />휴대전화로 투표합니다</h2><p>{READY} 입장할 때 받은 투표권이 있어야 투표할 수 있습니다.</p></header>
        <div className="rows big">{steps.map(([t, body, figure, unit], i) => <details key={t} name="steps" open={!i} data-rise><summary><Turn /><h3>{t}</h3></summary><div><p>{body}</p><p className="figure"><b>{figure}</b><span>{unit}</span></p></div></details>)}</div>
      </section>

      <section id="count" className="count"><Tag>투표 현황</Tag>
        {polls.map(p => { const turnout = sum(p); return <article key={p.id}><p className="which">{POLL[p.id]}</p>
          <h2 data-rise>{p.phase === 'closed' ? '모두' : '지금까지'} {turnout.toLocaleString('ko-KR')}명이 투표했습니다</h2>
          <Tally votes={p} />
          <div className="meter"><p>재학생 {goal.toLocaleString('ko-KR')}명 중 <strong>{percent(turnout, goal)}</strong></p><progress max={goal} value={Math.min(turnout, goal)} aria-label={`${POLL[p.id]} 재학생 대비 투표율`} /></div></article> })}
        <p className="soft">{ASSEMBLY.rule}</p>
        {phase === 'open' && <p className="soft">표가 들어오면 숫자가 바로 바뀝니다.</p>}
        {stale && <button className="text" onClick={refresh}>최신 인원을 불러오지 못했습니다. 다시 시도</button>}
      </section>

      <section id="secret" className="secret"><Tag>익명 처리</Tag><h2 data-rise>누가 어느 쪽에 투표했는지<br />저장하지 않습니다</h2>
        {/* 이름도 얼굴도 남지 않는 자리들 */}
        <div className="seats" aria-hidden="true" data-rise>{[6, 7, 6].map((n, r) => <div key={r}>{Array.from({ length: n }, (_, i) => <i key={i} />)}</div>)}</div>
        <ul>
          <li>이름, 학번, 학과, 이메일을 받지 않습니다.</li>
          <li>투표권을 누가 언제 받았는지 저장하지 않습니다.</li>
          <li>한 번만 투표하게 하려고 투표권마다 어느 의안에 투표했는지만 남깁니다. 투표가 끝나면 이 기록도 삭제합니다.</li>
          <li>{LIVE_NOTE}</li>
        </ul>
      </section>

      <section id="notice" className="two"><header><Tag>투표 일정</Tag><h2 data-rise>언제, 어떻게<br />투표하나요</h2>
          <p>찬성과 반대 의견을 모두 존중합니다. 참여는 개인의 자유이며, 참여하지 않아도 불이익이 없습니다.</p></header>
        <div className="paperless"><Document body={notice.body} /></div>
      </section>

      <section id="faq" className="two"><header><Tag>자주 묻는 질문</Tag><h2 data-rise>투표하기 전에<br />확인해 주세요</h2></header>
        <div className="rows">{faq.map(([q, a], i) => <details key={q} name="faq" open={!i} data-rise><summary><Turn /><h3>{q}</h3></summary><div><p>{a}</p></div></details>)}</div>
      </section>
    </main>
    <footer>
      <h2>{ASSEMBLY.when},<br />{ASSEMBLY.place}에서 만나요.</h2>
      <div className="foot">{go}<button className="text" onClick={() => open('개인정보 처리방침')}>개인정보 처리방침</button></div>
      <div className="org"><p>{OPERATOR}</p><p>학생 자치 활동이며 학교와 학교법인의 입장을 대변하지 않습니다.</p></div>
    </footer>

    <dialog ref={menu} className="menu" aria-label="메뉴" onClick={e => { if (e.target === e.currentTarget) menu.current?.close() }}>
      <div><button className="text" onClick={() => menu.current?.close()}><X size={16} aria-hidden="true" />메뉴 닫기</button>
        <nav aria-label="주요 메뉴">{sections.map(([t, id]) => <a key={id} href={'#' + id} aria-current={here === id ? 'location' : undefined} onClick={() => { jump.current = true; setAway(false); menu.current?.close() }}><Turn />{t}</a>)}</nav>
        {go}</div>
    </dialog>
    <dialog ref={dialog} className={modal === '개인정보 처리방침' ? 'sheet clear' : 'sheet'} aria-labelledby="dialog-title" onClose={() => setModal('')}>
      <div className="top"><h2 id="dialog-title">{modal}</h2><button aria-label="닫기" onClick={() => dialog.current?.close()}><X /></button></div>
      {modal === '공유하기' && <>
        <p>총회에 함께 갈 재학생에게 링크를 보내 주세요.</p>
        <input readOnly aria-label="사이트 주소" onFocus={e => e.target.select()} value={url} />
        {'share' in navigator && <button className="go" onClick={() => navigator.share({ title: document.title, url }).catch(() => {})}>다른 앱으로 공유</button>}
        <button className="go" onClick={async () => { try { await navigator.clipboard.writeText(url); setMsg('링크를 복사했습니다.') } catch { setMsg('주소를 길게 눌러 복사해 주세요.') } }}>링크 복사</button>
      </>}
      {modal === '개인정보 처리방침' && <div className="policy">
        <p>버전 {privacy.version} · {effective(privacy.published)} · <a href="/privacy">전체 화면과 변경 이력</a></p><Document body={privacy.body} /></div>}
      <div role="status">{msg}</div>
    </dialog>
  </div>
}
