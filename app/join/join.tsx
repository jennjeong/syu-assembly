'use client'
import { useCallback, useEffect, useState } from 'react'
import { ENTRY, TICKET, clean, group, random } from '@/lib/code'
import { ApiError, api, errorText } from '../api'
import { Ground } from '../ground'
import { Brand, Tag } from '../mark'
import { getTicket, setTicket } from '../ticket'

/** 메신저 안에서 열리는 브라우저는 저장소가 따로라 투표권을 잃어버리기 쉽다. */
const INAPP = /KAKAOTALK|Instagram|FBAN|FBAV|NAVER\(|Line\/|DaumApps|everytime/i
type View = 'wait' | 'ask' | 'inapp' | 'have' | 'done'

export function Join() {
  const [view, setView] = useState<View>('wait'), [entry, setEntry] = useState(''), [ticket, setMine] = useState(''), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false)
  const claim = useCallback(async (entry: string) => {
    setBusy(true); setMsg('')
    // 요청하기 전에 저장해 두면, 응답을 받지 못하고 끊겨도 같은 투표권으로 다시 요청할 수 있다.
    const mine = clean(getTicket(), TICKET) || random(TICKET)
    setTicket(mine)
    try {
      await api('/api/ticket', { action: 'claim', entry, ticket: mine })
      history.replaceState(null, '', '/join'); setMine(mine); setView('done')
    } catch (e) { setMsg(errorText(e)); setView('ask') } finally { setBusy(false) }
  }, [])
  const start = useCallback(async (code: string) => {
    // 이미 받은 사람이 다시 찍어도 다음 사람의 QR을 쓰지 않는다.
    const mine = clean(getTicket(), TICKET)
    if (mine) try { await api('/api/ticket', { action: 'check', ticket: mine }); return setView('have') } catch (e) { if (!(e instanceof ApiError && e.status === 404)) { setMsg(errorText(e)); return setView('ask') } }
    if (code) await claim(code); else setView('ask')
  }, [claim])
  useEffect(() => {
    const code = clean(new URLSearchParams(location.search).get('c'), ENTRY), t = setTimeout(() => {
      setEntry(code)
      if (code && INAPP.test(navigator.userAgent)) { setView('inapp'); escape() } else start(code)
    })
    return () => clearTimeout(t)
  }, [start])

  return <div className="night"><Ground /><header className="bar still"><Brand /><a className="share" href="/">처음으로</a></header>
    <main className="booth one"><section className="paper">
      {view === 'wait' && <><h1>투표권을 받고 있습니다</h1><p>화면을 닫지 말고 잠시 기다려 주세요.</p></>}
      {view === 'inapp' && <><h1>Safari나 Chrome에서<br />열어 주세요</h1>
        <p>지금은 메신저 앱 안의 브라우저입니다. 여기서 투표권을 받으면 나중에 다시 찾기 어렵습니다. 아직 QR은 사용되지 않았습니다.</p>
        <button className="go" onClick={escape}>기본 브라우저로 열기</button>
        <p className="fine">버튼을 눌러도 열리지 않으면 화면 구석의 메뉴(점 세 개나 공유 표시)에서 ‘Safari로 열기’ 또는 ‘다른 브라우저로 열기’를 눌러 주세요.</p>
        <button className="text" disabled={busy} onClick={() => start(entry)}>이 앱에서 계속하기</button></>}
      {view === 'ask' && <form onSubmit={e => { e.preventDefault(); const c = clean(new FormData(e.currentTarget).get('entry'), ENTRY); if (c) claim(c); else setMsg('담당자 화면에 나온 10자리 코드를 확인해 주세요.') }}>
        <h1>투표권 받기</h1><p>총회 입구에서 담당자가 보여 주는 QR을 휴대전화로 찍어 주세요. 카메라를 쓸 수 없으면 화면에 함께 나온 코드를 입력하세요.</p>
        <label>입장 코드<input name="entry" className="otp" autoComplete="off" autoCapitalize="characters" spellCheck={false} required defaultValue={msg ? '' : entry} placeholder="10자리" /></label>
        <button className="go" disabled={busy}>{busy ? '받는 중…' : '투표권 받기'}</button></form>}
      {view === 'have' && <><h1>이미 투표권이 있습니다</h1><p>이 휴대전화로 받은 투표권을 그대로 쓸 수 있습니다. 방금 찍은 QR은 사용하지 않았습니다.</p><a className="go" href="/vote">투표 화면으로 가기</a></>}
      {view === 'done' && <><Tag>투표권을 받았습니다</Tag><h1>복구 코드를<br />보관해 주세요</h1>
        <p className="recover">{group(ticket)}</p>
        <p><strong>이 화면을 지금 캡처해 주세요.</strong> 휴대전화가 꺼지거나 브라우저 기록을 지웠을 때 이 코드로 다시 들어올 수 있습니다. 코드는 지금만 보입니다.</p>
        <p className="fine">코드를 가진 사람은 대신 투표할 수 있으니 다른 사람에게 보여 주지 마세요. 누가 받았는지 저장하지 않아 잃어버리면 다시 발급할 수 없습니다.</p>
        <a className="go" href="/vote">보관했습니다. 투표 화면으로 가기</a></>}
      <div role="status">{msg}</div>
    </section></main>
  </div>
}
/** 안드로이드는 크롬으로, 카카오톡은 기본 브라우저로 넘긴다. 나머지 아이폰 앱은 스스로 나갈 방법이 없어 안내만 한다. */
function escape() {
  const ua = navigator.userAgent, { host, pathname, search, href } = location
  if (/KAKAOTALK/i.test(ua)) location.href = 'kakaotalk://web/openExternal?url=' + encodeURIComponent(href)
  else if (/Android/i.test(ua)) location.href = `intent://${host}${pathname}${search}#Intent;scheme=https;package=com.android.chrome;end`
}
