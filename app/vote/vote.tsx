'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Doc } from '@/lib/docs'
import type { VoteStatus } from '@/lib/vote'
import { ASSEMBLY, CHOICE, CHOICES, LIVE_NOTE, HOST, sum, type Choice } from '@/lib/site'
import { ApiError, api, errorText } from '../api'
import { Document, agenda } from '../document'
import { Ground } from '../ground'
import { useLive } from '../live'
import { Brand, Stamp, Tag } from '../mark'
import { School, type Sent } from '../school'
import { Tally } from '../tally'
import { time } from '../time'
import { locate } from './locate'

export function Vote({ initial, ballot, privacy }: { initial: VoteStatus; ballot: Doc; privacy: number }) {
  const [status, setStatus] = useState(initial), [sent, setSent] = useState<Sent>(null), [msg, setMsg] = useState('')
  // pick: 고른 뒤 확정하기 전 단계. 확정하면 바로 지워 화면에 선택이 남지 않게 한다.
  const [pick, setPick] = useState<Choice | null>(null), [busy, setBusy] = useState<'' | '위치 확인 중…' | '제출 중…'>(''), [done, setDone] = useState(false)
  const refresh = useCallback(async () => setStatus(await api<VoteStatus>('/api/vote')), [])
  useEffect(() => {
    // 시작 시각이 되면 새로고침하지 않아도 투표 화면으로 바뀐다.
    const wait = status.phase === 'before' && status.opens ? status.opens - Date.now() : 0
    const t = setTimeout(() => refresh().catch(() => setStatus(s => ({ ...s }))), wait > 0 && wait < 60_000 ? wait + 500 : 60_000)
    return () => clearTimeout(t)
  }, [status, refresh])

  useLive(status.phase !== 'setup' && status.phase !== 'closed', setStatus, refresh)

  async function submit(venue: string) {
    setBusy('위치 확인 중…'); setMsg('')
    try { await locate() } catch (e) { setMsg(errorText(e)); setBusy(''); return }
    setBusy('제출 중…')
    try {
      await api('/api/vote', { venue, near: true, choice: pick, student: true, agree: true, sensitive: true, transfer: true, ballot: ballot.version, privacy })
      // 투표하면 서버가 로그아웃하므로, 마쳤다는 안내는 이 화면에서만 보인다.
      setPick(null); setDone(true); await refresh().catch(() => setStatus(s => ({ ...s, login: false })))
    } catch (e) {
      setMsg(errorText(e))
      if (e instanceof ApiError && e.status === 422) return // 현장 코드만 다시 입력한다.
      setPick(null)
      if (e instanceof ApiError && e.status) await refresh().catch(() => {})
    } finally { setBusy('') }
  }
  const { phase } = status, total = sum(status).toLocaleString('ko-KR'), item = agenda(ballot.body), over = done || status.voted
  // 1 인증, 2 선택, 3 현장 코드
  const step = !status.login ? 1 : pick ? 3 : 2, paper = useRef<HTMLElement>(null), shown = useRef(`${step}${over}`)
  useEffect(() => {
    // 단계가 바뀌면 긴 양식의 아래쪽이 아니라 새 단계의 처음을 보여 준다.
    const now = `${step}${over}`
    if (shown.current !== now) paper.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
    shown.current = now
  }, [step, over])
  return <div className="night">
    <Ground />
    <header className="bar still"><Brand /><a className="share" href="/">처음으로</a></header>
    <main className="booth">
      <div className="lead">
        <Tag>학생총회 안건</Tag>
        <h1>{item ? item.title : '학생총회 안건 찬반 투표'}</h1>
        {item ? <div className="rest"><Document body={item.rest} /></div> : <div className="rest"><Document body={ballot.body} level={2} /></div>}
        <p className="soft">{HOST}<br />학생총회 {ASSEMBLY.when}, {ASSEMBLY.place}</p>
      </div>
      <section className="paper" ref={paper}>
        {phase === 'setup' && <><h2>투표를 준비하고 있습니다</h2><p>아직 투표를 받지 않습니다. 총회에 오기 전에 휴대전화로 학교 웹메일에 로그인되는지 확인해 주세요.</p></>}
        {phase === 'before' && <><h2>{status.opens ? `${time(status.opens)}부터 투표할 수 있습니다` : '투표 시작을 기다리고 있습니다'}</h2><p>{!status.opens && '투표 시간은 아직 정해지지 않았습니다. '}투표가 시작되면 이 화면이 자동으로 바뀝니다. 그동안 학교 웹메일에 로그인되는지 확인해 주세요.</p></>}
        {phase === 'paused' && <><h2>투표를 잠시 멈췄습니다</h2><p>다시 시작하면 이 화면이 자동으로 바뀝니다.</p></>}
        {phase === 'closed' && <><h2>투표 결과</h2><p>투표가 끝났습니다. 모두 {total}명이 참여했습니다.</p><Tally votes={status} /></>}
        {phase === 'open' && (over ? <div className="over"><Stamp />
            <h2>{done ? '투표를 마쳤습니다.' : '이미 투표한 계정입니다.'}</h2>
            <p>{done && '이 기기에서 바로 로그아웃했습니다. '}선택한 내용은 계정과 연결해 저장하지 않아 다시 보거나 바꿀 수 없습니다.</p></div>
          : <>
            <div className="step"><Tag>3단계 중 {step}단계</Tag><div aria-hidden="true">{[1, 2, 3].map(i => <i key={i} data-on={i <= step || undefined} />)}</div></div>
            {step === 1 && <><h2>학교 웹메일로 인증해 주세요</h2><School sent={sent} setSent={setSent} done={async () => { await refresh(); setSent(null) }} /></>}
            {pick && step === 3 && <form key="code" className="confirm" onSubmit={e => { e.preventDefault(); submit(String(new FormData(e.currentTarget).get('venue'))) }}>
              <h2>이대로 투표할까요?</h2>
              <div className="ballot picked"><div><span><b>{CHOICE[pick]}</b>{item && <small>{item[pick]}</small>}</span><i><Stamp /></i></div></div>
              <p><strong>확정한 뒤에는 바꾸거나 취소할 수 없습니다.</strong></p>
              <label>현장 코드 · 총회 현장 화면에 나온 숫자<input name="venue" className="otp" inputMode="numeric" autoComplete="off" pattern="[0-9]{5}" maxLength={5} required autoFocus placeholder="숫자 5자리" /></label>
              <p className="fine">‘투표 확정’을 누르면 위치 권한을 묻습니다. ‘허용’을 눌러 주세요. 선교70주년기념관에서 1km 안에 있어야 투표할 수 있습니다. 위치는 휴대전화 안에서만 확인하며, 서버에는 1km 안에 있다는 결과만 보내고 저장하지 않습니다.</p>
              <button className="go" disabled={!!busy}>{busy || '투표 확정'}</button>
              <button type="button" className="text" disabled={!!busy} onClick={() => { setPick(null); setMsg('') }}>다시 고르기</button></form>}
            {step === 2 && <form key="pick" onSubmit={e => { e.preventDefault(); setMsg(''); setPick(new FormData(e.currentTarget).get('choice') as Choice) }}>
              <h2 id="pick">하나를 골라 주세요</h2>
              <div className="ballot" role="radiogroup" aria-labelledby="pick">{CHOICES.map(c => <label key={c}><input type="radio" name="choice" value={c} required aria-label={CHOICE[c]} aria-describedby={'mean-' + c} /><span><b>{CHOICE[c]}</b>{item && <small id={'mean-' + c}>{item[c]}</small>}</span><i><Stamp /></i></label>)}</div>
              <label className="box"><input type="checkbox" required />[필수] 만 14세 이상 삼육대 재학생입니다.</label>
              <dl className="consent"><dt>항목</dt><dd>학교 이메일로 만든 되돌릴 수 없는 식별자, 투표했다는 사실, 동의 버전</dd><dt>목적</dt><dd>한 사람이 한 번만 투표하게 확인</dd><dt>보유 기간</dt><dd><strong>투표가 끝나면 삭제</strong></dd></dl>
              <label className="box"><input type="checkbox" required />[필수] 개인정보 수집·이용에 동의합니다.</label>
              <dl className="consent"><dt>민감정보</dt><dd><strong>학생총회 안건에 대한 찬성, 반대 또는 기권. 안건이 정치적 사안이어서 정치적 견해를 드러낼 수 있습니다.</strong></dd><dt>목적</dt><dd>투표 집계</dd><dt>보유 기간</dt><dd><strong>제출 즉시 합계에만 더해 공개하고 개인별 선택은 저장하지 않음</strong></dd></dl>
              <p className="fine">{LIVE_NOTE}</p>
              <label className="box"><input type="checkbox" required />[필수] 정치적 견해를 드러낼 수 있는 민감정보 처리에 동의합니다.</label>
              <dl className="consent"><dt>받는 곳</dt><dd>Cloudflare, Inc. (dpo@cloudflare.com)</dd><dt>국가</dt><dd>미국과 Cloudflare 데이터센터 소재국</dd><dt>항목·방법</dt><dd>위 투표 정보를 제출할 때 암호화 통신으로 전송</dd><dt>목적·기간</dt><dd>투표 처리와 데이터 보관. 삭제 후 복구용 기록에 최대 30일</dd></dl>
              <label className="box"><input type="checkbox" required />[필수] 개인정보 국외 이전에 동의합니다.</label>
              <p className="fine">동의하지 않을 수 있습니다. 필수 항목에 동의하지 않으면 투표할 수 없으며 그 밖의 불이익은 없습니다. <a href="/privacy" target="_blank">개인정보 처리방침 보기</a></p>
              <button className="go">다음</button>
            </form>}
          </>)}
        <div role="status">{msg}</div>
        {status.login && <button className="text" disabled={!!busy} onClick={async () => { try { await api('/api/auth', { action: 'logout' }); setPick(null); await refresh() } catch (e) { setMsg(errorText(e)) } }}>이 기기에서 로그아웃</button>}
      </section>
    </main>
    {phase === 'open' && <section className="count small"><h2>지금까지 {total}명이 투표했습니다</h2><Tally votes={status} /></section>}
  </div>
}
