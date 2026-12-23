'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, Copy, Feather, Menu, PenLine, Share2, ShieldCheck, UsersRound, Vote, X } from 'lucide-react'
import type { Status } from '@/lib/signature'
import type { Doc } from '@/lib/docs'
import { BRAND, OPERATOR, percent } from '@/lib/site'
import { ApiError, api, errorText } from './api'
import { Document, effective } from './document'
import { Manage } from './manage'
import { School, type Sent } from './school'
import { time } from './time'

type Modal = '' | '학교 이메일 로그인' | '소집 서명하기' | '내 서명 관리' | '서명 완료' | '철회 완료' | '공유하기' | '개인정보 처리방침' | '로그아웃'
const faq = [
  ['서명하면 탄핵에 찬성하는 것인가요?', '아닙니다. 이 서명은 학생총회를 여는 데 동의한다는 뜻입니다. 안건에 대한 찬성이나 반대는 따로 진행하는 찬반 투표에서 묻습니다.'],
  ['찬반 투표에서 누가 어느 쪽을 골랐는지 알 수 있나요?', '개인별 선택은 저장하지 않습니다. 찬성과 반대는 합계만 세고, 계정에는 투표했다는 사실만 남겨 두 번 투표하지 못하게 합니다. 이 기록도 투표가 끝나면 삭제합니다. 그래서 투표한 뒤에는 바꾸거나 취소할 수 없습니다.'],
  ['누가 참여할 수 있나요?', '삼육대학교 재학생이면 참여할 수 있습니다. 학교 웹메일(@syuin.ac.kr)로 받은 인증번호를 입력해 주세요. 이메일 인증만으로는 재학 여부를 증명할 수 없어 이름과 학번을 함께 받습니다.'],
  ['이름과 학번이 공개되나요?', '공개 화면에는 참여 인원만 표시합니다. 이름과 학번은 서명 기간이 끝난 뒤 비대위의 지정 담당자가 재학생 여부와 인원을 확인하는 데만 쓰며, 외부에 제공하지 않습니다.'],
  ['제출한 서명을 철회할 수 있나요?', '참여한 학교 이메일로 다시 로그인하고 ‘내 서명 관리’에서 철회해 주세요. 기록은 바로 삭제되며 서명 기간에는 다시 참여할 수 있습니다.'],
  ['개인정보는 어떻게 처리하나요?', '서명 기간이 끝나면 정해진 날짜에 자동으로 삭제합니다. 자세한 내용은 하단 개인정보 처리방침에서 확인해 주세요.'],
]

export function Home({ initial, statement, notice, privacy, officer }: { initial: Status; statement: Doc; notice: Doc; privacy: Doc; officer: string }) {
  const [status, setStatus] = useState(initial), [stale, setStale] = useState(false), [modal, setModal] = useState<Modal>('')
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState(''), [menu, setMenu] = useState(false)
  // until: 서명 화면을 열 때 보여 준 삭제 예정 시각. 그 뒤 기간이 길어지면 서버가 서명을 거부한다.
  const [sent, setSent] = useState<Sent>(null), [until, setUntil] = useState(initial.purgeAt)
  const dialog = useRef<HTMLDialogElement>(null)
  const refresh = useCallback(async () => {
    try { setStatus(await api<Status>('/api/sign')); setStale(false) } catch { setStale(true) }
  }, [])
  useEffect(() => {
    const t = setInterval(() => { if (!document.hidden) refresh() }, 60_000)
    return () => clearInterval(t)
  }, [refresh])

  function open(next: Modal, current = status) {
    setUntil(current.purgeAt); setMenu(false); setMsg(''); setModal(next)
    if (!dialog.current?.open) dialog.current?.showModal()
    dialog.current?.scrollTo(0, 0)
  }
  async function submit(form: HTMLFormElement) {
    const f = new FormData(form)
    setBusy(true); setMsg('')
    try {
      await api('/api/sign', {
        action: 'sign', name: f.get('name'), studentNo: f.get('studentNo'), student: f.has('student'),
        agree: f.has('agree'), sensitive: f.has('sensitive'), transfer: f.has('transfer'), statement: statement.version, privacy: privacy.version, until,
      })
      await refresh(); open('서명 완료')
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) { await refresh(); open('학교 이메일 로그인') }
      setMsg(errorText(e))
    } finally { setBusy(false) }
  }

  const { phase } = status, url = typeof location === 'undefined' ? '' : location.origin
  const guide = {
    setup: '접수를 준비하고 있습니다. 아직 인증번호를 보내거나 서명을 받지 않습니다.', before: `${time(status.opens)}부터 참여할 수 있습니다.`,
    open: `${time(status.closes)}까지 참여할 수 있습니다.${status.latest && status.latest > (status.closes ?? 0) ? ` 인원이 모자라면 ${time(status.latest)}까지 연장합니다.` : ''}`, paused: '접수를 잠시 멈췄습니다. 이미 참여했다면 철회할 수 있습니다.',
    closed: '서명 기간이 끝났습니다. 명부가 삭제되기 전까지 철회할 수 있습니다.', purged: '서명 기간이 끝났고 명부를 삭제했습니다. 최종 참여 인원만 표시합니다.',
  }[phase]
  const canSign = phase === 'open', canManage = status.canLogin || status.login
  const label = phase === 'purged' && canManage ? '요청 결과 확인' : status.signed || (canManage && !canSign) ? '내 서명 관리' : canSign ? '소집 서명하기' : phase === 'purged' || phase === 'closed' ? '서명 종료' : '접수 준비 중'
  const next: Modal = !status.login ? '학교 이메일 로그인' : status.signed || !canSign ? '내 서명 관리' : '소집 서명하기'
  const sign = <button className="primary" disabled={!canManage} onClick={() => open(next)}><PenLine size={19} />{label}</button>
  const { vote } = status, voteGuide = {
    setup: '일정이 확정되면 이곳에 안내합니다.', before: `${time(vote.opens)}부터 ${time(vote.closes)}까지 투표할 수 있습니다.`,
    open: `지금 투표할 수 있습니다. ${time(vote.closes)}에 끝납니다.`, closed: '투표가 끝났습니다.',
  }[vote.phase]
  const retention = `철회하거나 ${until ? time(until) + '이 되면' : '보관 기간이 끝나면'} 삭제`

  return <>
    <header><div className="wrap bar">
      <a href="#" className="brand"><Feather size={31} />{BRAND}</a>
      <nav className={menu ? 'active' : ''} aria-label="주요 메뉴">{[['소집 동의', '#statement'], ['찬반 투표', '#vote'], ['참여 안내', '#guide'], ['자주 묻는 질문', '#faq']].map(([t, h]) => <a key={h} href={h} onClick={() => setMenu(false)}>{t}</a>)}</nav>
      <button className="share" onClick={() => open('공유하기')}><Share2 size={17} />공유하기</button>
      <button className="mobile" aria-label="메뉴" aria-expanded={menu} onClick={() => setMenu(!menu)}>{menu ? <X /> : <Menu />}</button>
    </div></header>
    <main>
      <section className="hero"><div className="wrap">
        <div className="over">제66대 총학생회 비상대책위원회 ‘청명’</div>
        <h1>학생총회 소집<br /><span>온라인 서명</span></h1>
        <p>재학생 {status.goal.toLocaleString('ko-KR')}명 이상이 서명하면<br />학생총회 소집 요건을 채웁니다.</p>
        <div className="actions">{vote.phase === 'open' ? <a className="primary outline" href="/vote"><Vote size={19} />찬반 투표하기</a> : sign}<a className="outline" href="#statement">안건 보기<ChevronDown size={18} /></a></div>
      </div></section>
      <div className="wrap grid">
        <article>
          <section id="statement"><h2>안건과 소집 동의</h2><Document body={statement.body} /></section>
          <section id="notice"><h2>일정과 정족수</h2><Document body={notice.body} /></section>
          <section id="vote"><h2>찬반 투표</h2>
            <p>안건에 대한 찬성과 반대는 소집 서명과 별개로 투표합니다. {voteGuide}</p>
            <p>학교 웹메일 계정당 한 번 투표할 수 있고, 누가 어느 쪽에 투표했는지는 저장하지 않습니다.</p>
            <a className="outline inline" href="/vote">{vote.phase === 'open' ? '투표하기' : vote.phase === 'closed' ? '투표 결과 보기' : '투표 화면 보기'}</a></section>
          <section id="guide"><h2>참여 안내</h2>
            <p>학교 웹메일(@syuin.ac.kr)로 인증번호를 받아 로그인해 주세요. 인증번호는 5분 동안 유효합니다. 이름과 학번을 입력하고 동의 항목을 확인하면 계정당 한 번 서명할 수 있습니다.</p>
            <ul>
              <li>이 서명은 학생총회 소집에 대한 동의이며 안건에 대한 찬반을 묻지 않습니다.</li>
              <li>학생 자치 활동이며 학교의 공식 행사가 아닙니다. 학교와 학교법인의 입장을 대변하지 않습니다.</li>
              <li>참여는 개인의 자유이며, 참여하지 않아도 불이익이 없습니다.</li>
              <li>서명자의 이름과 학번은 공개하지 않습니다.</li>
            </ul>{sign}</section>
          <section id="faq"><h2>자주 묻는 질문</h2>{faq.map(([q, a]) => <details key={q}><summary>{q}<ChevronDown size={19} /></summary><p>{a}</p></details>)}</section>
        </article>
        <aside><div className="card">
          <b><UsersRound size={22} />소집 서명 현황</b>
          <div className="count" aria-live="polite">{status.total.toLocaleString('ko-KR')}<small>명 / {status.goal.toLocaleString('ko-KR')}명</small></div>
          <div className="meter"><progress max={status.goal} value={Math.min(status.total, status.goal)} aria-label="소집에 필요한 인원 대비 서명 인원" /><strong>{percent(status.total, status.goal)}</strong></div>
          {sign}
          <p className="phase">{guide}</p>
          {stale && <button className="retry" onClick={refresh}>최신 인원을 불러오지 못했습니다. 다시 시도</button>}
          <div className="note"><ShieldCheck size={17} />서명자 정보는 공개되지 않습니다.</div>
        </div></aside>
      </div>
    </main>
    <footer><div className="wrap"><span>{OPERATOR}{officer && ` · 개인정보 보호책임자 ${officer}`}</span>
      <button onClick={() => open('개인정보 처리방침')}>개인정보 처리방침</button>
      {status.login && <button onClick={() => open('내 서명 관리')}>내 정보와 요청</button>}
      {status.login && <button onClick={() => open('로그아웃')}>로그아웃</button>}</div></footer>

    <dialog ref={dialog} aria-labelledby="dialog-title" onClose={() => setModal('')}>
      <div className="top"><h2 id="dialog-title">{modal}</h2><button aria-label="닫기" onClick={() => dialog.current?.close()}><X /></button></div>
      {modal === '공유하기' && <>
        <p>링크를 보내 학생총회 소집 서명을 알려 주세요.</p>
        <input readOnly aria-label="사이트 주소" onFocus={e => e.target.select()} value={url} />
        {'share' in navigator && <button className="primary" onClick={() => navigator.share({ title: document.title, url }).catch(() => {})}><Share2 size={18} />다른 앱으로 공유</button>}
        <button className="primary" onClick={async () => { try { await navigator.clipboard.writeText(url); setMsg('링크를 복사했습니다.') } catch { setMsg('주소를 길게 눌러 복사해 주세요.') } }}><Copy size={18} />링크 복사</button>
      </>}
      {modal === '개인정보 처리방침' && <div className="policy">
        <p>버전 {privacy.version} · {effective(privacy.published)} · <a href="/privacy">전체 화면과 변경 이력</a></p><Document body={privacy.body} /></div>}
      {modal === '로그아웃' && <button className="primary" disabled={busy} onClick={async () => {
        setBusy(true)
        try { await api('/api/auth', { action: 'logout' }); await refresh(); dialog.current?.close() } catch (e) { setMsg(errorText(e)) } finally { setBusy(false) }
      }}>이 기기에서 로그아웃</button>}
      {modal === '서명 완료' && <><p className="done"><Check />학생총회 소집에 서명했습니다.</p><p>‘내 서명 관리’에서 언제든 철회할 수 있습니다. 공용 기기라면 로그아웃해 주세요.</p><button className="outline wide" onClick={() => open('공유하기')}><Share2 size={18} />공유하기</button></>}
      {modal === '철회 완료' && <p className="done"><Check />서명을 삭제했습니다.</p>}
      {modal === '학교 이메일 로그인' && <School sent={sent} setSent={setSent} done={async () => {
        const s = await api<Status>('/api/sign'); setStatus(s); setSent(null); open(s.signed || s.phase !== 'open' ? '내 서명 관리' : '소집 서명하기', s)
      }} />}
      {modal === '내 서명 관리' && <Manage onWithdraw={async () => { await api('/api/sign', { action: 'withdraw' }); await refresh(); open('철회 완료') }} />}
      {modal === '소집 서명하기' && <form onSubmit={e => { e.preventDefault(); submit(e.currentTarget) }}>
        <label>이름 (전자서명)<input name="name" required maxLength={50} autoComplete="name" placeholder="본인 이름을 입력하세요" /></label>
        <label>학번<input name="studentNo" required inputMode="numeric" pattern="[0-9]{6,12}" maxLength={12} autoComplete="off" placeholder="숫자만 입력하세요" /></label>
        <label className="box"><input type="checkbox" name="student" required />[필수] 만 14세 이상 삼육대 재학생이며 학생총회 소집에 동의합니다.</label>
        <dl className="consent"><dt>항목</dt><dd>이름, 학번, 이메일로 만든 식별자, 참여 시각, 동의 버전</dd><dt>목적</dt><dd>재학생 여부와 소집 인원 확인, 중복 방지</dd><dt>보유 기간</dt><dd><strong>{retention}</strong></dd></dl>
        <label className="box"><input type="checkbox" name="agree" required />[필수] 개인정보 수집·이용에 동의합니다.</label>
        <dl className="consent"><dt>민감정보</dt><dd><strong>학생총회 소집 서명에 참여한 사실</strong>. 찬반은 묻지 않지만 안건이 정치적 사안이어서 견해를 짐작하게 할 수 있습니다.</dd><dt>목적</dt><dd>소집 서명 접수와 집계</dd><dt>보유 기간</dt><dd><strong>{retention}</strong></dd></dl>
        <label className="box"><input type="checkbox" name="sensitive" required />[필수] 정치적 견해를 짐작하게 할 수 있는 민감정보 처리에 동의합니다.</label>
        <dl className="consent"><dt>받는 곳</dt><dd>Cloudflare, Inc. (dpo@cloudflare.com)</dd><dt>국가</dt><dd>미국과 Cloudflare 데이터센터 소재국</dd><dt>항목·방법</dt><dd>위 서명 정보를 제출할 때 암호화 통신으로 전송</dd><dt>목적·기간</dt><dd>데이터 보관. 삭제 후 복구용 기록에 최대 30일</dd></dl>
        <label className="box"><input type="checkbox" name="transfer" required />[필수] 개인정보 국외 이전에 동의합니다.</label>
        <p className="fine">동의하지 않을 수 있습니다. 필수 항목에 동의하지 않으면 서명할 수 없으며 그 밖의 불이익은 없습니다. <a href="/privacy" target="_blank">개인정보 처리방침 보기</a></p>
        <button disabled={busy} className="primary">{busy ? '제출 중…' : '서명 제출하기'}</button>
      </form>}
      <div role="status">{msg}</div>
    </dialog>
  </>
}
