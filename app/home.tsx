'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronDown, Copy, Feather, Menu, Share2, ShieldCheck, UsersRound, Vote, X } from 'lucide-react'
import type { Doc } from '@/lib/docs'
import type { VoteStatus } from '@/lib/vote'
import { BRAND, LIVE_NOTE, OPERATOR, HOST, percent } from '@/lib/site'
import { api } from './api'
import { Document, effective } from './document'
import { useLive } from './live'
import { Tally } from './tally'
import { time } from './time'

type Modal = '' | '공유하기' | '개인정보 처리방침'
const faq = [
  ['무엇을 묻는 투표인가요?', '12월 28일 학생총회 안건에 찬성하는지 반대하는지를 묻습니다. 안건 문구는 위의 ‘투표 질문’에서 확인해 주세요.'],
  ['누가 투표했는지, 어느 쪽을 골랐는지 운영자가 알 수 있나요?', '이름과 학번은 받지 않고, 누가 어느 쪽을 골랐는지도 저장하지 않습니다. 계정에는 투표했다는 사실만 원래 이메일로 되돌릴 수 없는 값으로 남기고, 투표가 끝나면 삭제합니다. 다만 인증 메일을 어느 주소로 언제 보냈는지는 메일 발송 업체에 30일간 남아 운영자가 볼 수 있습니다. 찬성과 반대 수가 실시간으로 바뀌므로 이 시각과 견주면 선택을 짐작할 여지가 있습니다.'],
  ['현장에 가지 않아도 투표할 수 있나요?', '할 수 없습니다. 총회 현장 화면에 나오는 5자리 코드를 입력해야 합니다. 코드는 1분마다 바뀝니다.'],
  ['투표한 뒤에 바꾸거나 취소할 수 있나요?', '할 수 없습니다. 누가 어느 쪽을 골랐는지 저장하지 않아 어떤 표인지 찾을 수 없기 때문입니다.'],
  ['누가 참여할 수 있나요?', '학생총회 현장에 참석한 삼육대학교 재학생이 참여할 수 있습니다. 학교 웹메일(@syuin.ac.kr)로 받은 인증번호를 입력해 주세요. 이메일 인증만으로는 현재 재학 중인지까지 확인하지 못합니다.'],
  ['소집 찬반 투표에 이미 참여했는데 다시 투표하나요?', '네. 총회를 열기로 해 소집 찬반 투표는 중단했고, 그때 받은 표는 삭제했습니다. 이번 안건에는 새로 투표해 주세요.'],
  ['결과는 언제 볼 수 있나요?', '찬성과 반대 수를 투표 중에도 실시간으로 공개합니다. 표가 들어오면 새로고침하지 않아도 화면의 숫자가 바뀝니다.'],
]

export function Home({ initial, ballot, notice, privacy }: { initial: VoteStatus; ballot: Doc; notice: Doc; privacy: Doc }) {
  const [status, setStatus] = useState(initial), [stale, setStale] = useState(false), [modal, setModal] = useState<Modal>('')
  const [msg, setMsg] = useState(''), [menu, setMenu] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const refresh = useCallback(async () => {
    try { setStatus(await api<VoteStatus>('/api/vote')); setStale(false) } catch { setStale(true) }
  }, [])
  useEffect(() => {
    const t = setInterval(() => { if (!document.hidden) refresh() }, 60_000)
    return () => clearInterval(t)
  }, [refresh])

  useLive(status.phase === 'open', setStatus, refresh)

  function open(next: Modal) {
    setMenu(false); setMsg(''); setModal(next)
    if (!dialog.current?.open) dialog.current?.showModal()
    dialog.current?.scrollTo(0, 0)
  }

  const { phase, yes, no } = status, turnout = yes + no, url = typeof location === 'undefined' ? '' : location.origin
  const guide = {
    setup: '투표를 준비하고 있습니다. 아직 인증번호를 보내거나 투표를 받지 않습니다.', before: `${time(status.opens)}부터 투표할 수 있습니다.`,
    open: `${time(status.closes)}까지 투표할 수 있습니다.`, paused: '투표를 잠시 멈췄습니다.',
    closed: '투표가 끝났습니다. 위 숫자가 최종 결과입니다.',
  }[phase]
  const label = { setup: '투표 준비 중', before: '투표 시작 전', open: '투표하기', paused: '투표 잠시 멈춤', closed: '투표 결과 보기' }[phase]
  const go = phase === 'open' || phase === 'closed'
    ? <a className="primary outline" href="/vote"><Vote size={19} />{label}</a> : <button className="primary" disabled><Vote size={19} />{label}</button>

  return <>
    <header><div className="wrap bar">
      <a href="#" className="brand"><Feather size={31} />{BRAND}</a>
      <nav className={menu ? 'active' : ''} aria-label="주요 메뉴">{[['투표 질문', '#question'], ['익명 처리', '#secret'], ['참여 안내', '#guide'], ['자주 묻는 질문', '#faq']].map(([t, h]) => <a key={h} href={h} onClick={() => setMenu(false)}>{t}</a>)}</nav>
      <button className="share" onClick={() => open('공유하기')}><Share2 size={17} />공유하기</button>
      <button className="mobile" aria-label="메뉴" aria-expanded={menu} onClick={() => setMenu(!menu)}>{menu ? <X /> : <Menu />}</button>
    </div></header>
    <main>
      <section className="hero"><div className="wrap">
        <div className="over">삼육대학교 재학생 투표</div>
        <h1>학생총회 안건<br /><span>찬반 투표</span></h1>
        <p>12월 28일 학생총회 현장에서 휴대전화로 투표합니다.<br />이름과 학번은 받지 않습니다.</p>
        <p className="host">{HOST}</p>
        <div className="actions">{go}<a className="outline" href="#question">질문 보기<ChevronDown size={18} /></a></div>
      </div></section>
      <div className="wrap grid">
        <article>
          <section id="question"><h2>투표 질문</h2><Document body={ballot.body} /></section>
          <section id="notice"><h2>투표 일정</h2><Document body={notice.body} /></section>
          <section id="secret"><h2>익명 처리</h2>
            <ul>
              <li>이름, 학번, 학과를 받지 않습니다.</li>
              <li>누가 어느 쪽에 투표했는지는 저장하지 않습니다.</li>
              <li>한 번만 투표하게 하려고 학교 이메일을 되돌릴 수 없는 값으로 바꿔 저장합니다. 투표가 끝나면 이 값도 삭제합니다.</li>
              <li>인증 메일을 보낸 주소와 시각은 메일 발송 업체에 30일간 남아 운영자가 볼 수 있습니다.</li>
              <li>{LIVE_NOTE}</li>
            </ul></section>
          <section id="guide"><h2>참여 안내</h2>
            <p>학교 웹메일(@syuin.ac.kr)로 인증번호를 받아 로그인하고, 찬성과 반대 가운데 하나를 고른 뒤 총회 현장 화면에 나온 5자리 코드를 입력해 주세요. 인증번호는 5분 동안 유효하고, 계정당 한 번 투표할 수 있습니다.</p>
            <ul>
              <li>{HOST} 학생 자치 활동이며 학교와 학교법인의 입장을 대변하지 않습니다.</li>
              <li>찬성과 반대 의견을 모두 존중합니다.</li>
              <li>참여는 개인의 자유이며, 참여하지 않아도 불이익이 없습니다.</li>
            </ul>{go}</section>
          <section id="faq"><h2>자주 묻는 질문</h2>{faq.map(([q, a]) => <details key={q}><summary>{q}<ChevronDown size={19} /></summary><p>{a}</p></details>)}</section>
        </article>
        <aside><div className="card">
          <b><UsersRound size={22} />투표 참여 현황</b>
          <div className="count" aria-live="polite">{turnout.toLocaleString('ko-KR')}<small>명 / {status.goal.toLocaleString('ko-KR')}명</small></div>
          <div className="meter"><progress max={status.goal} value={Math.min(turnout, status.goal)} aria-label="재학생 대비 투표율" /><strong>{percent(turnout, status.goal)}</strong></div>
          <Tally yes={yes} no={no} />
          {go}
          <p className="phase">{guide}</p>
          {stale && <button className="retry" onClick={refresh}>최신 인원을 불러오지 못했습니다. 다시 시도</button>}
          <div className="note"><ShieldCheck size={17} />이름과 학번을 받지 않습니다.</div>
        </div></aside>
      </div>
    </main>
    <footer><div className="wrap"><span>{OPERATOR}</span>
      <button onClick={() => open('개인정보 처리방침')}>개인정보 처리방침</button></div></footer>

    <dialog ref={dialog} aria-labelledby="dialog-title" onClose={() => setModal('')}>
      <div className="top"><h2 id="dialog-title">{modal}</h2><button aria-label="닫기" onClick={() => dialog.current?.close()}><X /></button></div>
      {modal === '공유하기' && <>
        <p>링크를 보내 학생총회 안건 찬반 투표를 알려 주세요.</p>
        <input readOnly aria-label="사이트 주소" onFocus={e => e.target.select()} value={url} />
        {'share' in navigator && <button className="primary" onClick={() => navigator.share({ title: document.title, url }).catch(() => {})}><Share2 size={18} />다른 앱으로 공유</button>}
        <button className="primary" onClick={async () => { try { await navigator.clipboard.writeText(url); setMsg('링크를 복사했습니다.') } catch { setMsg('주소를 길게 눌러 복사해 주세요.') } }}><Copy size={18} />링크 복사</button>
      </>}
      {modal === '개인정보 처리방침' && <div className="policy">
        <p>버전 {privacy.version} · {effective(privacy.published)} · <a href="/privacy">전체 화면과 변경 이력</a></p><Document body={privacy.body} /></div>}
      <div role="status">{msg}</div>
    </dialog>
  </>
}
