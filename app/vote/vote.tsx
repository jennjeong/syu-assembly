'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { TICKET, clean } from '@/lib/code'
import type { Doc } from '@/lib/docs'
import type { PollStatus, VoteStatus } from '@/lib/vote'
import { ASSEMBLY, CHOICE, CHOICES, LIVE_NOTE, HOST, POLL, sum, type Choice, type Poll } from '@/lib/site'
import { ApiError, api, errorText } from '../api'
import { Document, agenda } from '../document'
import { Ground } from '../ground'
import { useLive } from '../live'
import { Brand, Stamp, Tag } from '../mark'
import { Tally } from '../tally'
import { getAgreed, getTicket, setAgreed, setTicket } from '../ticket'
import { time } from '../time'
import { locate } from './locate'

export function Vote({ initial, docs, privacy }: { initial: VoteStatus; docs: Record<Poll, Doc>; privacy: number }) {
  const [status, setStatus] = useState(initial), [msg, setMsg] = useState('')
  // mine: undefined는 확인 중, null은 투표권 없음. voted: 이 투표권으로 이미 투표한 의안.
  const [mine, setMine] = useState<string | null>(), [voted, setVoted] = useState<Poll[]>([]), [agreed, setAgree] = useState(false)
  // pick: 고른 뒤 확정하기 전 단계. 확정하면 바로 지워 화면에 선택이 남지 않게 한다.
  const [pick, setPick] = useState<{ poll: Poll; choice: Choice } | null>(null), [busy, setBusy] = useState<'' | '위치 확인 중…' | '제출 중…'>(''), [done, setDone] = useState<Poll | null>(null)
  const refresh = useCallback(async () => setStatus(await api<VoteStatus>('/api/vote')), [])
  const check = useCallback(async (ticket: string) => { const r = await api<{ voted: Poll[] }>('/api/ticket', { action: 'check', ticket }); setTicket(ticket); setVoted(r.voted); setMine(ticket) }, [])
  useEffect(() => {
    const t = setTimeout(() => {
      const saved = clean(getTicket(), TICKET); setAgree(getAgreed() === privacy)
      if (!saved) setMine(null)
      // 연결이 잠시 끊긴 것뿐이면 투표권을 그대로 쓴다. 서버가 투표할 때 다시 확인한다.
      else check(saved).catch(e => setMine(e instanceof ApiError && e.status === 404 ? null : saved))
    })
    return () => clearTimeout(t)
  }, [check, privacy])
  const { polls } = status, opens = polls.filter(p => p.phase === 'before' && p.opens).map(p => p.opens!)
  const soon = opens.length ? Math.min(...opens) : 0
  useEffect(() => {
    // 시작 시각이 되면 새로고침하지 않아도 투표 화면으로 바뀐다.
    const wait = soon ? soon - Date.now() : 0
    const t = setTimeout(() => refresh().catch(() => setStatus(s => ({ ...s }))), wait > 0 && wait < 180_000 ? wait + 500 : 180_000)
    return () => clearTimeout(t)
  }, [status, soon, refresh])
  useLive(polls.some(p => p.phase !== 'setup' && p.phase !== 'closed'), setStatus, refresh)

  async function submit(venue: string) {
    const { poll, choice } = pick!
    setBusy('위치 확인 중…'); setMsg('')
    try { await locate() } catch (e) { setMsg(errorText(e)); setBusy(''); return }
    setBusy('제출 중…')
    try {
      await api('/api/vote', { ticket: mine, poll, choice, venue, near: true, student: true, agree: true, sensitive: true, transfer: true, doc: docs[poll].version, privacy })
      setAgreed(privacy); setAgree(true); setVoted(v => [...v, poll]); setPick(null); setDone(poll); refresh().catch(() => {})
    } catch (e) {
      setMsg(errorText(e))
      if (e instanceof ApiError && e.status === 422) return // 현장 코드만 다시 입력한다.
      setPick(null)
      if (e instanceof ApiError && e.status) { await refresh().catch(() => {}); await check(mine!).catch(() => {}) }
    } finally { setBusy('') }
  }
  const over = polls.every(p => p.phase === 'closed'), idle = polls.every(p => p.phase === 'setup')
  // 고르던 의안이 있으면 그 의안을, 없으면 열린 의안 가운데 아직 투표하지 않은 첫 의안을 보여 준다.
  const waiting = polls.filter(p => p.phase === 'open' && !voted.includes(p.id)), now = waiting.find(p => p.id === pick?.poll) ?? waiting[0]
  const doc = !done && now ? docs[now.id] : null, item = doc && agenda(doc.body), step = pick ? 2 : 1
  const paper = useRef<HTMLElement>(null), at = `${now?.id}${step}${done}`, shown = useRef(at)
  useEffect(() => {
    // 단계가 바뀌면 긴 양식의 아래쪽이 아니라 새 단계의 처음을 보여 준다.
    if (shown.current !== at) paper.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
    shown.current = at
  }, [at])
  const word = (p: PollStatus) => voted.includes(p.id) ? '투표함' : { setup: '준비 중', before: p.opens ? `${time(p.opens)} 시작` : '시작 전', open: '투표 중', paused: '잠시 멈춤', closed: '종료' }[p.phase]
  const list = <dl className="states">{polls.map(p => <div key={p.id}><dt>{POLL[p.id]}</dt><dd>{word(p)}</dd></div>)}</dl>

  return <div className="night">
    <Ground />
    <header className="bar still"><Brand /><a className="share" href="/">처음으로</a></header>
    <main className="booth">
      <div className="lead">
        <Tag>{doc ? POLL[now.id] : '학생총회 의안'}</Tag>
        <h1>{item ? item.title : '학생총회 안건 찬반 투표'}</h1>
        {doc && <div className="rest"><Document body={item ? item.rest : doc.body} level={2} /></div>}
        <p className="soft">{HOST}<br />학생총회 {ASSEMBLY.when}, {ASSEMBLY.place}</p>
      </div>
      <section className="paper" ref={paper}>
        {over ? <><h2>투표 결과</h2><p>모든 의안의 투표가 끝났습니다.</p>{polls.map(p => <div className="result" key={p.id}><h3>{POLL[p.id]}</h3><p>{sum(p).toLocaleString('ko-KR')}명 참여</p><Tally votes={p} /></div>)}</>
          : done ? <div className="over"><Stamp /><h2>투표를 마쳤습니다</h2>
            <p>{POLL[done]}에 투표했습니다. 선택한 내용은 투표권과 연결해 저장하지 않아 다시 보거나 바꿀 수 없습니다.</p>
            {now ? <button className="go" onClick={() => { setDone(null); setMsg('') }}>{POLL[now.id]} 투표하기</button> : <>{list}<p className="fine">{polls.every(p => voted.includes(p.id) || p.phase === 'closed') ? '모든 의안에 투표했습니다. 이 화면은 닫아도 됩니다.' : '다음 의안의 투표가 시작되면 이 화면에 버튼이 나타납니다.'}</p></>}</div>
          : mine === undefined ? <><h2>투표권을 확인하고 있습니다</h2><p>잠시만 기다려 주세요.</p></>
          : mine === null ? <form onSubmit={e => { e.preventDefault(); const c = clean(new FormData(e.currentTarget).get('ticket'), TICKET); setMsg(''); if (c) check(c).catch(e => setMsg(errorText(e))); else setMsg('복구 코드 12자리를 확인해 주세요.') }}>
            <h2>투표권이 필요합니다</h2><p>{idle && '투표를 준비하고 있습니다. '}총회 입구에서 담당자가 보여 주는 QR을 찍으면 투표권을 받습니다. 이미 받았다면 그때 쓴 브라우저에서 열거나 복구 코드를 입력해 주세요.</p>
            <label>복구 코드<input name="ticket" className="otp" autoComplete="off" autoCapitalize="characters" spellCheck={false} required placeholder="12자리" /></label>
            <button className="go">투표권 불러오기</button></form>
          : !now ? <>{polls.every(p => voted.includes(p.id) || p.phase === 'closed') ? <><h2>참여할 투표가 없습니다</h2><p>열린 의안에 모두 투표했거나 투표가 끝났습니다.</p></> : <><h2>{polls.some(p => p.phase === 'paused' && !voted.includes(p.id)) ? '투표를 잠시 멈췄습니다' : '투표 시작을 기다리고 있습니다'}</h2><p>투표권을 확인했습니다. 투표가 시작되면 이 화면이 자동으로 바뀝니다.</p></>}{list}</>
          : <>
            <div className="step two-steps"><Tag>2단계 중 {step}단계</Tag><div aria-hidden="true">{[1, 2].map(i => <i key={i} data-on={i <= step || undefined} />)}</div></div>
            {pick ? <form key="code" className="confirm" onSubmit={e => { e.preventDefault(); submit(String(new FormData(e.currentTarget).get('venue'))) }}>
              <h2>이대로 투표할까요?</h2>
              <div className="ballot picked"><div><span><b>{CHOICE[pick.choice]}</b>{item && <small>{item[pick.choice]}</small>}</span><i><Stamp /></i></div></div>
              <p><strong>확정한 뒤에는 바꾸거나 취소할 수 없습니다.</strong></p>
              <label>현장 코드 · 총회 현장 화면에 나온 숫자<input name="venue" className="otp" inputMode="numeric" autoComplete="off" pattern="[0-9]{5}" maxLength={5} required autoFocus placeholder="숫자 5자리" /></label>
              <p className="fine">‘투표 확정’을 누르면 위치 권한을 묻습니다. ‘허용’을 눌러 주세요. 선교70주년기념관에서 1km 안에 있어야 투표할 수 있습니다. 위치는 휴대전화 안에서만 확인하며, 서버에는 1km 안에 있다는 결과만 보내고 저장하지 않습니다.</p>
              <button className="go" disabled={!!busy}>{busy || '투표 확정'}</button>
              <button type="button" className="text" disabled={!!busy} onClick={() => { setPick(null); setMsg('') }}>다시 고르기</button></form>
            : <form key={now.id} onSubmit={e => { e.preventDefault(); setMsg(''); setPick({ poll: now.id, choice: new FormData(e.currentTarget).get('choice') as Choice }) }}>
              <h2 id="pick">하나를 골라 주세요</h2>
              <div className="ballot" role="radiogroup" aria-labelledby="pick">{CHOICES.map(c => <label key={c}><input type="radio" name="choice" value={c} required aria-label={CHOICE[c]} aria-describedby={'mean-' + c} /><span><b>{CHOICE[c]}</b>{item && <small id={'mean-' + c}>{item[c]}</small>}</span><i><Stamp /></i></label>)}</div>
              {agreed ? <p className="fine">앞에서 동의한 내용을 이 의안에도 그대로 적용합니다. <a href="/privacy" target="_blank">개인정보 처리방침 보기</a></p> : <>
              <label className="box"><input type="checkbox" required />[필수] 만 14세 이상 삼육대 재학생입니다.</label>
              <dl className="consent"><dt>항목</dt><dd>투표권으로 만든 되돌릴 수 없는 식별값, 의안별로 투표했다는 사실, 동의 버전</dd><dt>목적</dt><dd>의안마다 한 번만 투표하게 확인</dd><dt>보유 기간</dt><dd><strong>투표가 끝나면 삭제</strong></dd></dl>
              <label className="box"><input type="checkbox" required />[필수] 개인정보 수집·이용에 동의합니다.</label>
              <dl className="consent"><dt>민감정보</dt><dd><strong>학생총회 의안에 대한 찬성, 반대 또는 기권. 정치적 사안이 있어 정치적 견해를 드러낼 수 있습니다.</strong></dd><dt>목적</dt><dd>투표 집계</dd><dt>보유 기간</dt><dd><strong>제출 즉시 합계에만 더해 공개하고 개인별 선택은 저장하지 않음</strong></dd></dl>
              <p className="fine">{LIVE_NOTE}</p>
              <label className="box"><input type="checkbox" required />[필수] 정치적 견해를 드러낼 수 있는 민감정보 처리에 동의합니다.</label>
              <dl className="consent"><dt>받는 곳</dt><dd>Cloudflare, Inc. (dpo@cloudflare.com)</dd><dt>국가</dt><dd>미국과 Cloudflare 데이터센터 소재국</dd><dt>항목·방법</dt><dd>접속 IP와 위 투표 정보를 암호화 통신으로 전송</dd><dt>목적·기간</dt><dd>투표 처리와 데이터 보관. 삭제 후 복구용 기록에 최대 30일</dd></dl>
              <label className="box"><input type="checkbox" required />[필수] 개인정보 국외 이전에 동의합니다.</label>
              <p className="fine">이 동의는 이번 총회에서 투표하는 모든 의안에 적용합니다. 동의하지 않을 수 있습니다. 필수 항목에 동의하지 않으면 투표할 수 없으며 그 밖의 불이익은 없습니다. <a href="/privacy" target="_blank">개인정보 처리방침 보기</a></p></>}
              <button className="go">다음</button>
            </form>}
          </>}
        <div role="status">{msg}</div>
      </section>
    </main>
    {!over && polls.filter(p => p.phase === 'open' || p.phase === 'closed').map(p => <section className="count small" key={p.id}><Tag>{POLL[p.id]}{p.phase === 'closed' && ' 결과'}</Tag><h2>{p.phase === 'closed' ? '모두' : '지금까지'} {sum(p).toLocaleString('ko-KR')}명이 투표했습니다</h2><Tally votes={p} /></section>)}
  </div>
}
