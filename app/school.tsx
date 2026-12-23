'use client'
import { useEffect, useState } from 'react'
import { api, errorText } from './api'

/** 인증번호를 보낸 주소와 재발송 가능 시각. 창을 닫았다 열어도 이어서 입력할 수 있게 홈 화면이 보관한다. */
export type Sent = { email: string; again: number } | null

export function School({ sent, setSent, done }: { sent: Sent; setSent: (s: Sent) => void; done: () => Promise<void> }) {
  const [email, setEmail] = useState(sent?.email ?? ''), [busy, setBusy] = useState(false), [msg, setMsg] = useState('')
  const [consent, setConsent] = useState(false), [transfer, setTransfer] = useState(false), [cool, setCool] = useState(() => sent ? Math.max(0, Math.ceil((sent.again - Date.now()) / 1000)) : 0)
  useEffect(() => {
    if (cool > 0) { const t = setTimeout(() => setCool(cool - 1), 1000); return () => clearTimeout(t) }
  }, [cool])
  function valid() {
    const ok = /^[a-z0-9][a-z0-9._-]{0,63}@syuin[.]ac[.]kr$/i.test(email.trim()) && !email.includes('..')
    if (!ok) setMsg('삼육대 학교 웹메일 주소(@syuin.ac.kr)를 확인해 주세요.')
    return ok
  }
  async function submit(code?: string) {
    if (!valid()) return
    setBusy(true); setMsg('')
    try {
      const r = await api<{ limited?: boolean }>('/api/auth', code ? { action: 'verify', email, code } : { action: 'request', email, consent, transfer })
      if (code) await done()
      else { setSent({ email, again: Date.now() + 60_000 }); setCool(60)
        setMsg(r.limited
          ? '오늘 보낼 수 있는 인증 메일이 얼마 남지 않아, 이미 서명했거나 개인정보 관련 요청을 보낸 계정에만 인증번호를 보냅니다. 처음 참여한다면 내일 다시 시도해 주세요.'
          : '인증번호를 보냈습니다. 메일함과 정크 메일함을 확인해 주세요.') }
    } catch (e) { setMsg(errorText(e)) } finally { setBusy(false) }
  }
  return <form onSubmit={e => { e.preventDefault(); submit(sent ? String(new FormData(e.currentTarget).get('code')) : undefined) }}>
    <p>삼육대학교 웹메일로 받은 인증번호로 로그인합니다. 학교 비밀번호는 입력하지 마세요.</p>
    <label>학교 이메일<input type="email" autoComplete="email" autoCapitalize="none" spellCheck={false} placeholder="아이디@syuin.ac.kr" required value={email} readOnly={!!sent} disabled={busy} onChange={e => setEmail(e.target.value)} /></label>
    {sent ? <>
      <label>인증번호 · 5분 이내 입력<input key="otp" className="otp" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required autoFocus placeholder="숫자 6자리" /></label>
      <button className="primary" disabled={busy}>{busy ? '확인 중…' : '인증하고 로그인'}</button>
      <div className="actions">
        <button type="button" disabled={busy || cool > 0} onClick={() => submit()}>재발송{cool > 0 && ` ${cool}초`}</button>
        <button type="button" disabled={busy} onClick={() => { setSent(null); setMsg('') }}>주소 변경</button>
      </div>
    </> : <>
      <dl className="consent">
        <dt>항목</dt><dd>학교 이메일 주소, 접속 IP</dd>
        <dt>목적</dt><dd>인증번호 발송, 중복 참여와 발송 남용 방지</dd>
        <dt>보유 기간</dt><dd>인증번호 5분, 로그인 30분, 요청 횟수 기록 최대 24시간. 이메일 원문은 저장하지 않습니다.</dd>
        <dt>국외 이전</dt><dd>미국 Resend(이메일 주소와 인증 메일, 30일 보관), Cloudflare(접속 IP와 암호화한 식별자)</dd>
      </dl>
      <p className="fine">동의하지 않을 수 있으며, 이 경우 로그인할 수 없어 서명과 투표에 참여할 수 없습니다. 자세한 내용은 <a href="/privacy" target="_blank">개인정보 처리방침</a>에 있습니다.</p>
      <label className="box"><input type="checkbox" checked={consent} required onChange={e => setConsent(e.target.checked)} />[필수] 이메일 인증을 위한 개인정보 수집·이용에 동의합니다.</label>
      <label className="box"><input type="checkbox" checked={transfer} required onChange={e => setTransfer(e.target.checked)} />[필수] 인증 메일 발송과 접속 처리를 위한 개인정보 국외 이전에 동의합니다.</label>
      <button className="primary" disabled={busy || !consent || !transfer}>{busy ? '보내는 중…' : '인증번호 받기'}</button>
      <div className="actions"><button type="button" disabled={busy} onClick={() => { if (valid()) { setSent({ email, again: 0 }); setMsg('') } }}>이미 받은 인증번호 입력하기</button></div>
    </>}
    <div role="status">{msg}</div>
  </form>
}
