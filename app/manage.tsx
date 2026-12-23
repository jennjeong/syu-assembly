'use client'
import { useEffect, useState } from 'react'
import { api, errorText } from './api'

type Request = { id: string; kind: string; message: string; reply: string; created: number; handled: number | null }
type Data = { record: { name: string; studentNo: string; signed: number; consentVersion: string } | null; requests: Request[] }
const KINDS = ['열람', '정정', '삭제', '처리정지', '동의 철회', '기타']
const date = (ms: number) => new Date(ms).toLocaleDateString('ko-KR')

/** 본인 정보 열람, 정정, 철회와 권리 행사 요청. */
export function Manage({ onWithdraw }: { onWithdraw: () => Promise<void> }) {
  const [data, setData] = useState<Data>(), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false), [confirm, setConfirm] = useState(false)
  const load = () => api<Data>('/api/me').then(setData, e => setMsg(errorText(e)))
  useEffect(() => { load() }, [])
  async function run(task: () => Promise<unknown>, ok: string) {
    setBusy(true); setMsg('')
    try { await task(); setMsg(ok); await load() } catch (e) { setMsg(errorText(e)) } finally { setBusy(false) }
  }
  const status = <div role="status">{msg}</div>
  if (!data) return msg ? status : <p>불러오는 중…</p>
  const { record, requests } = data
  return <>
    {record ? <>
      <p>{date(record.signed)}에 참여했습니다. 아래 내용은 본인에게만 보입니다.</p>
      <form onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget); run(() => api('/api/sign', { action: 'correct', name: f.get('name'), studentNo: f.get('studentNo') }), '수정했습니다.') }}>
        <label>이름<input name="name" required maxLength={50} defaultValue={record.name} /></label>
        <label>학번<input name="studentNo" required inputMode="numeric" pattern="[0-9]{6,12}" maxLength={12} defaultValue={record.studentNo} /></label>
        <p className="fine">동의한 문서: {record.consentVersion}</p>
        <button className="outline wide" disabled={busy}>수정 저장</button>
      </form>
      {confirm
        ? <div className="alert"><p>서명을 삭제하시겠어요? 서명 기간에는 다시 참여할 수 있습니다.</p>
          <button className="primary" disabled={busy} onClick={async () => { setBusy(true); try { await onWithdraw() } catch (e) { setMsg(errorText(e)); setBusy(false) } }}>철회 확정</button></div>
        : <button className="outline wide" onClick={() => setConfirm(true)}>서명 철회하기</button>}
    </> : <p>저장된 서명이 없습니다.</p>}
    <details><summary>개인정보 관련 요청하기</summary>
      <form onSubmit={e => { e.preventDefault(); const form = e.currentTarget, f = new FormData(form); run(() => api('/api/me', { kind: f.get('kind'), message: f.get('message') }).then(() => form.reset()), '요청을 접수했습니다. 10일 안에 이곳에 결과를 남기겠습니다.') }}>
        <label>요청 종류<select name="kind">{KINDS.map(k => <option key={k}>{k}</option>)}</select></label>
        <label>내용<textarea name="message" maxLength={500} placeholder="비밀번호는 적지 마세요." /></label>
        <button className="outline wide" disabled={busy}>요청 보내기</button>
      </form>
    </details>
    {requests.length > 0 && <ul className="requests">{requests.map(r => <li key={r.id}><span>{r.kind}</span> {date(r.created)} · {r.handled ? '처리 완료' : '처리 중'}{r.reply && <p>{r.reply}</p>}</li>)}</ul>}
    {status}
  </>
}
