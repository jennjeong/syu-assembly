'use client'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Check, CircleAlert } from 'lucide-react'
import { percent } from '@/lib/site'
import { ApiError, api, errorText } from '../api'
import { useAsk } from './ask'
import { DateTime } from './datetime'

type Doc = { kind: 'statement' | 'notice' | 'ballot' | 'privacy'; version: number; body: string; note: string; status: string; published: number }
type Data = {
  phase: string; total: number; today: string; environment: string; rosterExport: boolean; purgeAt: number | null; openRequests: number; checks: Record<string, boolean>
  settings: { opens: number | null; closes: number | null; latest: number | null; goal: number; paused: number; retention: number; purged: number | null; cleaned: number | null; voteOpens: number | null; voteCloses: number | null; voteShown: number | null }
  vote: { phase: string; turnout: number; result: { yes: number; no: number } | null }
  daily: { day: string; signed: number; withdrawn: number }[]; mail: { day: string; sent: number; failed: number; error: string }[]
  jobs: { kind: string; at: number; ok: number; removed: number; detail: string }[]; documents: Doc[]; audit: { at: number; action: string; detail: string; ip: string }[]
}
type Request = { id: string; kind: string; message: string; reply: string; created: number; handled: number | null; signed: number }
const PHASE: Record<string, string> = { setup: '준비 중', before: '시작 전', open: '서명 중', paused: '일시정지', closed: '서명 종료', purged: '명부 파기 완료' }
const KIND = { statement: '소집 동의 문구', notice: '일정과 정족수 안내', ballot: '투표 안건', privacy: '개인정보 처리방침' }
const VOTE: Record<string, string> = { setup: '준비 중', before: '시작 전', open: '투표 중', closed: '투표 종료' }
const time = (ms: number | null) => ms ? new Date(ms).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'medium', timeStyle: 'short' }) : '없음'
const toInput = (ms: number | null) => ms ? new Date(ms + 9 * 3_600_000).toISOString().slice(0, 16) : ''
const fromInput = (v: FormDataEntryValue | null) => Date.parse(v + ':00+09:00')

function Table({ head, rows, empty }: { head: string[]; rows: (string | number)[][]; empty: string }) {
  if (!rows.length) return <p className="fine">{empty}</p>
  return <div className="scroll" tabIndex={0} role="region" aria-label={head.join(', ')}><table><thead><tr>{head.map(h => <th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody></table></div>
}

export function Admin() {
  const [data, setData] = useState<Data | null>(), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false), [requests, setRequests] = useState<Request[]>(), { ask, view } = useAsk()
  const load = useCallback(() => api<Data>('/api/admin').then(setData, e => { if (e instanceof ApiError && e.status === 401) setData(null); else setMsg(errorText(e)) }), [])
  useEffect(() => { load() }, [load])
  async function run(body: object, ok: string) {
    setBusy(true); setMsg('')
    try { const r = await api<{ found?: boolean }>('/api/admin', body); await load(); setMsg(r.found === false ? '해당 이메일의 서명 기록이 없습니다.' : ok); return true }
    catch (e) { setMsg(errorText(e)); if (e instanceof ApiError && e.status === 401) setData(null); return false } finally { setBusy(false) }
  }
  const form = (fn: (f: FormData, el: HTMLFormElement) => void) => (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); fn(new FormData(e.currentTarget), e.currentTarget) }
  const loadRequests = () => api<{ requests: Request[] }>('/api/admin', { action: 'requests' }).then(r => setRequests(r.requests), e => setMsg(errorText(e)))
  const status = <div role="status" className="toast">{msg}</div>

  if (data === undefined) return <main className="wrap admin"><p>{msg || '불러오는 중…'}</p></main>
  if (data === null) return <main className="wrap admin login"><h1>운영 관리</h1>
    <form onSubmit={form(f => run({ action: 'login', username: f.get('username'), password: f.get('password'), code: f.get('code') }, ''))}>
      <label>아이디<input name="username" autoComplete="username" autoCapitalize="none" required /></label>
      <label>비밀번호<input name="password" type="password" autoComplete="current-password" required /></label>
      <label>인증 앱 번호 6자리<input name="code" className="otp" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required /></label>
      <button className="primary" disabled={busy}>로그인</button></form>{status}</main>

  const { settings: s } = data, t = data.daily.find(d => d.day === data.today)
  const trend = data.daily.map((d, i) => [d.day, d.signed, d.withdrawn, data.total - data.daily.slice(0, i).reduce((n, x) => n + x.signed - x.withdrawn, 0)])
  async function downloadRoster(f: FormData, el: HTMLFormElement) {
    setBusy(true); setMsg('')
    try {
      const { rows } = await api<{ rows: { name: string; studentNo: string; signed: number; same: number }[] }>('/api/admin', { action: 'roster', reason: f.get('reason'), code: f.get('code') })
      // 엑셀이 셀 내용을 수식으로 실행하지 않게 하고, 학번의 앞자리 0을 지킨다.
      const cell = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? "'" + v : v).replaceAll('"', '""')}"`
      const csv = [['이름', '학번', '서명 시각', '같은 학번 건수'].map(cell), ...rows.map(r => [cell(r.name), `="${r.studentNo}"`, cell(time(r.signed)), r.same])].map(r => r.join(',')).join('\r\n')
      const url = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' })), a = document.createElement('a')
      a.href = url; a.download = `총회소집서명-${data!.today}.csv`; a.click(); URL.revokeObjectURL(url)
      el.reset(); await load(); setMsg(`${rows.length}명의 명부를 내려받았습니다. 확인이 끝나면 파일을 삭제하세요.`)
    } catch (e) { setMsg(errorText(e)) } finally { setBusy(false) }
  }
  async function saveSettings(f: FormData) {
    const closes = fromInput(f.get('closes')), latest = f.get('latest') ? fromInput(f.get('latest')) : closes, retention = Number(f.get('retention'))
    let confirm = ''
    if (data!.total > 0 && (latest < (s.latest ?? s.closes ?? 0) || retention < s.retention)) {
      confirm = '기간 단축'
      if (!await ask({ title: '기간을 줄일까요?', text: `서명 명부가 ${time(latest + retention * 86_400_000)}에 영구 삭제됩니다. 줄인 기간은 다시 늘릴 수 없습니다.`, ok: '기간 단축', word: confirm })) return
    }
    run({ action: 'settings', opens: fromInput(f.get('opens')), closes, latest, retention, goal: Number(f.get('goal')), confirm }, '서명 설정을 저장했습니다.')
  }
  return <main className="wrap admin">
    <div className="top"><h1>운영 관리</h1><button className="outline" onClick={() => run({ action: 'logout' }, '').then(() => setData(null))}>로그아웃</button></div>
    {status}
    <section className="tiles">{[['상태', PHASE[data.phase]], [`전체 참여 (${percent(data.total, s.goal)})`, `${data.total} / ${s.goal}명`], ['오늘 신규', (t?.signed ?? 0) + '명'], ['오늘 철회', (t?.withdrawn ?? 0) + '건'], ['누적 철회', data.daily.reduce((n, d) => n + d.withdrawn, 0) + '건'], ['미처리 요청', data.openRequests + '건']].map(([k, v]) => <div key={k}><small>{k}</small><b>{v}</b></div>)}</section>
    <section><h2>공개 준비 상태</h2><ul className="checks">{Object.entries(data.checks).map(([k, ok]) => <li key={k} className={ok ? 'ok' : ''}>{ok ? <Check size={18} aria-label="완료" /> : <CircleAlert size={18} aria-label="필요" />}{k}</li>)}</ul></section>
    <section><h2>서명 설정</h2>
      <form className="fields" key={`${s.opens}-${s.closes}-${s.latest}-${s.retention}-${s.goal}`} onSubmit={form(saveSettings)}>
        <DateTime name="opens" title="시작(한국 시간)" value={toInput(s.opens)} />
        <DateTime name="closes" title="종료(한국 시간)" value={toInput(s.closes)} />
        <DateTime name="latest" title="연장 시 최종 종료" value={toInput(s.latest ?? s.closes)} />
        <label>필요 인원(명)<input type="number" name="goal" min={1} required defaultValue={s.goal} /></label>
        <label>종료 후 보관(일)<input type="number" name="retention" min={0} max={30} required defaultValue={s.retention} /></label>
        <button className="primary" disabled={busy || !!s.purged}>저장</button></form>
      <p className="fine">인원이 모자라면 ‘종료’를 ‘연장 시 최종 종료’까지 늦출 수 있습니다. 명부 삭제일은 최종 종료를 기준으로 정합니다. 서명자가 생긴 뒤에는 시작일을 바꾸거나 최종 종료와 보관 기간을 늘릴 수 없고, 줄이면 되돌릴 수 없습니다.</p>
      <button className="outline" disabled={busy || !!s.purged} onClick={() => run({ action: s.paused ? 'resume' : 'pause' }, s.paused ? '서명을 재개했습니다.' : '서명을 멈췄습니다.')}>{s.paused ? '일시정지 해제' : '서명 일시정지'}</button></section>
    <section><h2>찬반 투표</h2>
      <p>상태: {VOTE[data.vote.phase]} · 투표 인원: {data.vote.turnout}명{data.vote.result && ` · 찬성 ${data.vote.result.yes}표 · 반대 ${data.vote.result.no}표`}</p>
      <form className="fields" key={`${s.voteOpens}-${s.voteCloses}`} onSubmit={form(f => run({ action: 'vote-settings', opens: fromInput(f.get('voteOpens')), closes: fromInput(f.get('voteCloses')) }, '투표 기간을 저장했습니다.'))}>
        <DateTime name="voteOpens" title="투표 시작(한국 시간)" value={toInput(s.voteOpens)} />
        <DateTime name="voteCloses" title="투표 종료(한국 시간)" value={toInput(s.voteCloses)} />
        <button className="outline" disabled={busy}>투표 기간 저장</button></form>
      <p className="fine">찬성과 반대 수는 투표가 끝난 뒤에 표시합니다. 한 표라도 들어오면 시작 시각과 안건을 바꿀 수 없고, 끝난 투표는 다시 열 수 없습니다.</p>
      {data.vote.phase === 'closed' && (s.voteShown ? <p>{time(s.voteShown)}에 결과를 공개했습니다.</p>
        : <button className="outline" disabled={busy} onClick={async () => { if (await ask({ title: '투표 결과를 공개할까요?', text: '누구나 투표 화면에서 찬성과 반대 수를 볼 수 있습니다.', ok: '공개' })) run({ action: 'vote-result' }, '결과를 공개했습니다.') }}>결과 공개</button>)}</section>
    <section><h2>날짜별 참여</h2><Table head={['날짜', '신규', '철회', '누적 인원']} rows={trend} empty="아직 참여 기록이 없습니다." /></section>
    <section><h2>개인정보 파기</h2>
      <p>마지막 자동 정리: {time(s.cleaned)} · 명부 파기: {s.purged ? time(s.purged) + ' 완료' : data.purgeAt ? time(data.purgeAt) + ' 예정' : '서명 기간 설정 필요'}</p>
      <Table head={['작업', '시각', '결과', '삭제 건수', '내용']} rows={data.jobs.map(j => [j.kind, time(j.at), j.ok ? '성공' : '실패', j.removed, j.detail])} empty="실행 기록이 없습니다." />
      {data.phase === 'closed' && <form className="row" onSubmit={form(f => run({ action: 'purge', confirm: f.get('confirm') }, '명부를 파기했습니다.'))}><label>지금 파기하려면 ‘명부 파기’ 입력<input name="confirm" required autoComplete="off" /></label><button className="outline" disabled={busy}>명부 파기</button></form>}</section>
    <section><h2>서명 명부</h2>
      {!data.rosterExport ? <p className="fine">명부 내려받기가 꺼져 있습니다. 비대위가 승인하면 배포 설정(ROSTER_EXPORT)에서 켭니다.</p>
        : data.phase !== 'closed' ? <p className="fine">서명 기간이 끝나면 재학생 확인용 명부를 내려받을 수 있습니다.</p>
          : <><p className="fine">이름과 학번이 들어 있습니다. 재학생 확인에만 쓰고, 확인이 끝나면 파일을 바로 삭제하세요. 내려받은 기록이 남습니다.</p>
            <form className="row" onSubmit={form(downloadRoster)}><label>사유<input name="reason" required maxLength={100} placeholder="재학생 여부와 인원 확인" /></label>
              <label>인증 앱 번호 6자리<input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required /></label><button className="outline" disabled={busy}>명부 내려받기</button></form></>}</section>
    <section><h2>인증 메일 발송</h2><Table head={['날짜', '성공', '실패', '최근 오류']} rows={data.mail.map(m => [m.day, m.sent, m.failed, m.error || '없음'])} empty="발송 기록이 없습니다." /></section>
    <section><h2>개인정보 관련 요청</h2>
      {!requests ? <button className="outline" onClick={loadRequests}>요청 {data.openRequests}건 열기</button> : requests.length ? requests.map(r => <div className="request" key={r.id}><p><b>{r.kind}</b> 접수 {time(r.created)} · {r.handled ? '처리 ' + time(r.handled) : '기한 ' + time(r.created + 10 * 86_400_000)}</p><p>{r.message || '내용 없음'}</p>
        <p className="fine">요청자의 서명: {r.signed ? '있음' : '없음'} {!!r.signed && <button className="outline" disabled={busy} onClick={async () => { if (await ask({ title: '이 요청자의 서명을 삭제할까요?', text: '삭제한 서명은 되돌릴 수 없습니다.', ok: '서명 삭제' }) && await run({ action: 'withdraw-request', id: r.id }, '서명을 삭제했습니다. 처리 결과도 남겨 주세요.')) loadRequests() }}>이 요청자의 서명 삭제</button>}</p>
        {r.handled ? <p className="fine">{r.reply}</p> : <form className="row" onSubmit={form(async f => { if (await run({ action: 'answer', id: r.id, reply: f.get('reply') }, '처리 결과를 저장했습니다.')) loadRequests() })}><label>처리 결과<input name="reply" required maxLength={1000} /></label><button className="outline" disabled={busy}>완료</button></form>}</div>) : <p className="fine">접수된 요청이 없습니다.</p>}
      <form className="row" onSubmit={form(async (f, el) => { if (await run({ action: 'withdraw-email', email: f.get('email') }, '서명을 삭제했습니다.')) el.reset() })}><label>본인 확인을 마친 이메일의 서명 삭제<input type="email" name="email" required autoComplete="off" placeholder="아이디@syuin.ac.kr" /></label><button className="outline" disabled={busy}>서명 삭제</button></form></section>
    {(['statement', 'notice', 'ballot', 'privacy'] as const).map(kind => {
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
