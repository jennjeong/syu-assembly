'use client'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { Check, CircleAlert } from 'lucide-react'
import { percent } from '@/lib/site'
import { ApiError, api, errorText } from '../api'
import { useAsk } from './ask'
import { DateTime } from './datetime'

type Doc = { kind: 'notice' | 'ballot' | 'privacy'; version: number; body: string; note: string; status: string; published: number }
type Data = {
  phase: string; environment: string; yes: number; no: number; checks: Record<string, boolean>
  settings: { goal: number; paused: number; cleaned: number | null; voteOpens: number | null; voteCloses: number | null }
  mail: { day: string; sent: number; failed: number; error: string }[]
  jobs: { kind: string; at: number; ok: number; removed: number; detail: string }[]; documents: Doc[]; audit: { at: number; action: string; detail: string; ip: string }[]
}
const PHASE: Record<string, string> = { setup: '준비 중', before: '시작 전', open: '투표 중', paused: '일시정지', closed: '투표 종료' }
const KIND = { ballot: '투표 안건', notice: '투표 일정 안내', privacy: '개인정보 처리방침' }
const time = (ms: number | null) => ms ? new Date(ms).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'medium', timeStyle: 'short' }) : '없음'
const toInput = (ms: number | null) => ms ? new Date(ms + 9 * 3_600_000).toISOString().slice(0, 16) : ''
const fromInput = (v: FormDataEntryValue | null) => Date.parse(v + ':00+09:00')

function Table({ head, rows, empty }: { head: string[]; rows: (string | number)[][]; empty: string }) {
  if (!rows.length) return <p className="fine">{empty}</p>
  return <div className="scroll" tabIndex={0} role="region" aria-label={head.join(', ')}><table><thead><tr>{head.map(h => <th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody></table></div>
}

export function Admin() {
  const router = useRouter()
  const [data, setData] = useState<Data | null>(), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false), { ask, view } = useAsk()
  const load = useCallback(() => api<Data>('/api/admin').then(setData, e => { if (e instanceof ApiError && e.status === 401) setData(null); else setMsg(errorText(e)) }), [])
  useEffect(() => { load() }, [load])
  async function run(body: object, ok: string) {
    setBusy(true); setMsg('')
    try { await api('/api/admin', body); await load(); setMsg(ok) }
    catch (e) { setMsg(errorText(e)); if (e instanceof ApiError && e.status === 401) setData(null) } finally { setBusy(false) }
  }
  const form = (fn: (f: FormData) => void) => (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); fn(new FormData(e.currentTarget)) }
  const status = <div role="status" className="toast">{msg}</div>

  if (data === undefined) return <main className="wrap admin"><p>{msg || '불러오는 중…'}</p></main>
  if (data === null) return <main className="wrap admin login"><h1>운영 관리</h1>
    <form onSubmit={form(f => run({ action: 'login', username: f.get('username'), password: f.get('password'), code: f.get('code') }, ''))}>
      <label>아이디<input name="username" autoComplete="username" autoCapitalize="none" required /></label>
      <label>비밀번호<input name="password" type="password" autoComplete="current-password" required /></label>
      <label>인증 앱 번호 6자리<input name="code" className="otp" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required /></label>
      <button className="primary" disabled={busy}>로그인</button></form>{status}</main>

  const { settings: s, yes, no } = data
  return <main className="wrap admin">
    <div className="top"><h1>운영 관리</h1><button className="outline" onClick={() => run({ action: 'logout' }, '').then(() => setData(null))}>로그아웃</button></div>
    {status}
    <section className="tiles">{[['상태', PHASE[data.phase]], [`참여 (${percent((yes + no), s.goal)})`, `${yes + no} / ${s.goal}명`], ['찬성', yes + '표'], ['반대', no + '표']].map(([k, v]) => <div key={k}><small>{k}</small><b>{v}</b></div>)}</section>
    <section><h2>공개 준비 상태</h2><ul className="checks">{Object.entries(data.checks).map(([k, ok]) => <li key={k} className={ok ? 'ok' : ''}>{ok ? <Check size={18} aria-label="완료" /> : <CircleAlert size={18} aria-label="필요" />}{k}</li>)}</ul></section>
    <section><h2>투표 진행</h2>
      <p>{{ setup: '투표 안건과 개인정보 처리방침을 확정 게시하면 시작할 수 있습니다.', before: s.voteOpens ? `${time(s.voteOpens)}에 저절로 시작합니다. 지금 바로 시작할 수도 있습니다.` : '총회에서 투표를 시작할 때 누르세요. 기다리는 참여자의 화면이 저절로 바뀝니다.', open: '투표를 받고 있습니다. 끝나면 반드시 ‘투표 종료’를 눌러 주세요. 그래야 결과가 확정되고 투표했다는 기록이 삭제됩니다.', paused: '투표를 잠시 멈췄습니다.', closed: '투표가 끝났습니다. 다시 열 수 없습니다.' }[data.phase]}</p>
      <div className="actions">
        {(data.phase === 'setup' || data.phase === 'before') && <button className="primary" disabled={busy || data.phase === 'setup'} onClick={async () => { if (await ask({ title: '투표를 시작할까요?', text: '바로 투표를 받습니다. 한 표라도 들어오면 안건을 바꿀 수 없습니다.', ok: '시작하기' })) run({ action: 'begin' }, '투표를 시작했습니다.') }}>투표 시작</button>}
        {(data.phase === 'open' || data.phase === 'paused') && <><button className="outline" disabled={busy} onClick={() => run({ action: s.paused ? 'resume' : 'pause' }, s.paused ? '투표를 재개했습니다.' : '투표를 멈췄습니다.')}>{s.paused ? '일시정지 해제' : '투표 일시정지'}</button>
          <button className="primary" disabled={busy} onClick={async () => { if (await ask({ title: '투표를 종료할까요?', text: `지금까지 ${yes + no}명이 투표했습니다. 종료하면 다시 열 수 없습니다.`, ok: '종료하기' })) run({ action: 'finish' }, '투표를 종료했습니다.') }}>투표 종료</button></>}
      </div></section>
    <section><h2>투표 설정</h2>
      <form className="fields" key={`${s.voteOpens}-${s.voteCloses}-${s.goal}`} onSubmit={form(f => run({ action: 'settings', opens: fromInput(f.get('opens')), closes: fromInput(f.get('closes')), goal: Number(f.get('goal')) }, '투표 설정을 저장했습니다.'))}>
        <DateTime name="opens" title="시작 예약(한국 시간)" value={toInput(s.voteOpens)} />
        <DateTime name="closes" title="종료 예약(한국 시간)" value={toInput(s.voteCloses)} />
        <label>재학생 수(명)<input type="number" name="goal" min={1} required defaultValue={s.goal} /></label>
        <button className="primary" disabled={busy}>저장</button></form>
      <p className="fine">시각을 정하지 않으면 위의 ‘투표 시작’과 ‘투표 종료’로 직접 진행합니다. 한 표라도 들어오면 시작 시각과 안건을 바꿀 수 없습니다. 투표 일정 안내 문구는 아래에서 따로 고칩니다.</p></section>
    <section><h2>현장 코드</h2>
      <p>투표할 때 입력하는 5자리 코드를 총회 현장의 큰 화면에 띄웁니다. 코드는 1분마다 바뀌고, 이 화면은 12시간 동안 로그인 없이 열려 있습니다. 투표가 끝날 때까지 화면을 켜 두세요.</p>
      <button className="outline" disabled={busy} onClick={async () => { setBusy(true); try { await api('/api/admin', { action: 'screen' }); router.push('/screen') } catch (e) { setMsg(errorText(e)); setBusy(false) } }}>현장 코드 화면 열기</button></section>
    <section><h2>자동 정리</h2>
      <p>마지막 실행: {time(s.cleaned)} · 투표가 끝나면 10분 안에 투표했다는 기록을 모두 삭제하고 합계만 남깁니다.</p>
      <Table head={['작업', '시각', '결과', '삭제 건수', '내용']} rows={data.jobs.map(j => [j.kind, time(j.at), j.ok ? '성공' : '실패', j.removed, j.detail])} empty="실행 기록이 없습니다." /></section>
    <section><h2>인증 메일 발송</h2><Table head={['날짜', '성공', '실패', '최근 오류']} rows={data.mail.map(m => [m.day, m.sent, m.failed, m.error || '없음'])} empty="발송 기록이 없습니다." /></section>
    {(['ballot', 'notice', 'privacy'] as const).map(kind => {
      const list = data.documents.filter(d => d.kind === kind), latest = list[0]
      return <section key={kind}><h2>{KIND[kind]} 버전</h2>
        <Table head={['버전', '상태', '게시', '변경 사유']} rows={list.map(d => [d.version, d.status === 'draft' ? '초안' : d.published ? '게시됨' : '검토본', time(d.published || null), d.note])} empty="" />
        <details><summary>본문 수정</summary><form key={latest.version + latest.status} onSubmit={form(f => run({ action: 'draft', kind, body: f.get('body'), note: f.get('note') }, '초안을 저장했습니다. 확인한 뒤 게시해 주세요.'))}>
          <label>본문 (‘# ’ 제목, ‘- ’ 목록, ‘&gt; ’ 맺음말)<textarea className="editor" name="body" required defaultValue={latest.body} /></label>
          <label>변경 사유<input name="note" required maxLength={200} /></label><button className="outline" disabled={busy}>초안 저장</button></form></details>
        <button className="primary" disabled={busy || !!latest.published} onClick={async () => { if (await ask({ title: `${KIND[kind]} v${latest.version} 게시`, text: '바로 사이트에 표시되며, 게시한 버전은 고칠 수 없습니다.', ok: '확정 게시' })) run({ action: 'publish', kind }, '게시했습니다.') }}>v{latest.version} 확정 게시</button></section>
    })}
    <section><h2>관리자 활동 기록</h2><Table head={['시각', '작업', '내용', 'IP']} rows={data.audit.map(a => [time(a.at), a.action, a.detail, a.ip])} empty="기록이 없습니다." /></section>
    {view}
  </main>
}
