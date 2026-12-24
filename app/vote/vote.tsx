'use client'
import { useCallback, useEffect, useState } from 'react'
import { Check, ShieldCheck } from 'lucide-react'
import type { Doc } from '@/lib/docs'
import type { Choice, VoteStatus } from '@/lib/vote'
import { LIVE_NOTE, HOST } from '@/lib/site'
import { ApiError, api, errorText } from '../api'
import { Document } from '../document'
import { useLive } from '../live'
import { School, type Sent } from '../school'
import { Tally } from '../tally'
import { time } from '../time'

const LABEL = { yes: '찬성', no: '반대' }
export function Vote({ initial, ballot, privacy }: { initial: VoteStatus; ballot: Doc; privacy: number }) {
  const [status, setStatus] = useState(initial), [sent, setSent] = useState<Sent>(null), [msg, setMsg] = useState('')
  // pick: 고른 뒤 확정하기 전 단계. 확정하면 바로 지워 화면에 선택이 남지 않게 한다.
  const [pick, setPick] = useState<Choice | null>(null), [busy, setBusy] = useState(false), [done, setDone] = useState(false)
  const refresh = useCallback(async () => setStatus(await api<VoteStatus>('/api/vote')), [])
  useEffect(() => {
    // 시작 시각이 되면 새로고침하지 않아도 투표 화면으로 바뀐다.
    const wait = status.phase === 'before' ? (status.opens ?? 0) - Date.now() : 0
    const t = setTimeout(() => refresh().catch(() => setStatus(s => ({ ...s }))), wait > 0 && wait < 60_000 ? wait + 500 : 60_000)
    return () => clearTimeout(t)
  }, [status, refresh])

  useLive(status.phase === 'open', setStatus, refresh)

  async function submit(venue: string) {
    setBusy(true); setMsg('')
    try {
      await api('/api/vote', { venue, choice: pick, student: true, agree: true, sensitive: true, transfer: true, ballot: ballot.version, privacy })
      // 투표하면 서버가 로그아웃하므로, 마쳤다는 안내는 이 화면에서만 보인다.
      setPick(null); setDone(true); await refresh().catch(() => setStatus(s => ({ ...s, login: false })))
    } catch (e) {
      setMsg(errorText(e))
      if (e instanceof ApiError && e.status === 422) return // 현장 코드만 다시 입력한다.
      setPick(null)
      if (e instanceof ApiError && e.status) await refresh().catch(() => {})
    } finally { setBusy(false) }
  }
  const { phase, yes, no } = status
  return <main className="wrap page vote">
    <p><a href="/">← 처음으로 돌아가기</a></p>
    <h1>학생총회 안건 찬반 투표</h1>
    <p>아래 안건을 읽고 찬성과 반대 가운데 하나를 골라 주세요.</p>
    <p className="host">{HOST}</p>
    {phase !== 'setup' && <p className="when">{time(status.opens)} ~ {time(status.closes)}</p>}
    <section><Document body={ballot.body} level={2} /></section>
    <section className="panel">
      {phase === 'setup' && <p>지금은 투표를 받지 않습니다. 일정이 확정되면 이곳에 안내합니다.</p>}
      {phase === 'before' && <p><strong>{time(status.opens)}부터 투표할 수 있습니다.</strong> 시작 시각이 되면 이 화면이 자동으로 바뀝니다.</p>}
      {phase === 'paused' && <p>투표를 잠시 멈췄습니다. 다시 시작하면 이 화면이 자동으로 바뀝니다.</p>}
      {phase === 'closed' && <><h2>투표 결과</h2><p>투표가 끝났습니다. 모두 {(yes + no).toLocaleString('ko-KR')}명이 참여했습니다.</p><Tally yes={yes} no={no} /></>}
      {phase === 'open' && <>
        {done ? <><p className="done"><Check />투표를 마쳤습니다.</p><p>이 기기에서 바로 로그아웃했습니다. 선택한 내용은 계정과 연결해 저장하지 않아 다시 보거나 바꿀 수 없습니다.</p></>
          : status.voted ? <><p className="done"><Check />이미 투표한 계정입니다.</p><p>선택한 내용은 저장하지 않아 다시 보거나 바꿀 수 없습니다.</p></>
          : !status.login ? <School sent={sent} setSent={setSent} done={async () => { await refresh(); setSent(null) }} />
          : pick ? <form className="confirm" onSubmit={e => { e.preventDefault(); submit(String(new FormData(e.currentTarget).get('venue'))) }}><p><strong>‘{LABEL[pick]}’에 투표합니다.</strong> 확정한 뒤에는 바꾸거나 취소할 수 없습니다.</p>
              <label>현장 코드 · 총회 현장 화면에 나온 숫자<input name="venue" className="otp" inputMode="numeric" autoComplete="off" pattern="[0-9]{5}" maxLength={5} required placeholder="숫자 5자리" /></label>
              <button className="primary" disabled={busy}>{busy ? '제출 중…' : '투표 확정'}</button>
              <button type="button" className="outline wide" disabled={busy} onClick={() => { setPick(null); setMsg('') }}>다시 고르기</button></form>
          : <form onSubmit={e => { e.preventDefault(); setMsg(''); setPick(new FormData(e.currentTarget).get('choice') as Choice) }}>
              <fieldset><legend>하나를 골라 주세요</legend><div className="choices">{(['yes', 'no'] as const).map(c => <label key={c}><input type="radio" name="choice" value={c} required />{LABEL[c]}</label>)}</div></fieldset>
              <label className="box"><input type="checkbox" required />[필수] 만 14세 이상 삼육대 재학생입니다.</label>
              <dl className="consent"><dt>항목</dt><dd>학교 이메일로 만든 되돌릴 수 없는 식별자, 투표했다는 사실, 동의 버전</dd><dt>목적</dt><dd>한 사람이 한 번만 투표하게 확인</dd><dt>보유 기간</dt><dd><strong>투표가 끝나면 삭제</strong></dd></dl>
              <label className="box"><input type="checkbox" required />[필수] 개인정보 수집·이용에 동의합니다.</label>
              <dl className="consent"><dt>민감정보</dt><dd><strong>학생총회 안건에 대한 찬성 또는 반대. 안건이 정치적 사안이어서 정치적 견해를 드러낼 수 있습니다.</strong></dd><dt>목적</dt><dd>투표 집계</dd><dt>보유 기간</dt><dd><strong>제출 즉시 합계에만 더해 공개하고 개인별 선택은 저장하지 않음</strong></dd></dl>
              <p className="fine">{LIVE_NOTE}</p>
              <label className="box"><input type="checkbox" required />[필수] 정치적 견해를 드러낼 수 있는 민감정보 처리에 동의합니다.</label>
              <dl className="consent"><dt>받는 곳</dt><dd>Cloudflare, Inc. (dpo@cloudflare.com)</dd><dt>국가</dt><dd>미국과 Cloudflare 데이터센터 소재국</dd><dt>항목·방법</dt><dd>위 투표 정보를 제출할 때 암호화 통신으로 전송</dd><dt>목적·기간</dt><dd>투표 처리와 데이터 보관. 삭제 후 복구용 기록에 최대 30일</dd></dl>
              <label className="box"><input type="checkbox" required />[필수] 개인정보 국외 이전에 동의합니다.</label>
              <p className="fine">동의하지 않을 수 있습니다. 필수 항목에 동의하지 않으면 투표할 수 없으며 그 밖의 불이익은 없습니다. <a href="/privacy" target="_blank">개인정보 처리방침 보기</a></p>
              <button className="primary">다음</button>
            </form>}
      </>}
      {phase === 'open' && <div className="now"><h2>지금까지 {(yes + no).toLocaleString('ko-KR')}명 참여</h2><Tally yes={yes} no={no} /></div>}
      {status.login && <button className="outline wide" disabled={busy} onClick={async () => { try { await api('/api/auth', { action: 'logout' }); setPick(null); await refresh() } catch (e) { setMsg(errorText(e)) } }}>이 기기에서 로그아웃</button>}
      <div role="status">{msg}</div>
    </section>
    <p className="note"><ShieldCheck size={17} />누가 어느 쪽에 투표했는지는 저장하지 않습니다.</p>
  </main>
}
