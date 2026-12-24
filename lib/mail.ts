import { day } from './security'
type Env = Cloudflare.Env

/** 운영자에게 작업 실패를 알린다. 참여자에게는 메일을 보내지 않는다. 발송 성공 여부만 집계하고 본문은 기록하지 않는다. */
export async function sendMail(env: Env, to: string, subject: string, body: string) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env.MAIL_FROM, to: [to], subject, text: body }),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null)
  const ok = !!res?.ok
  await res?.body?.cancel()
  await env.DB.prepare(
    `INSERT INTO mail_stats(day,sent,failed,error) VALUES(?1,?2,?3,?4)
     ON CONFLICT(day) DO UPDATE SET sent=sent+?2, failed=failed+?3, error=CASE WHEN ?4='' THEN error ELSE ?4 END`,
  ).bind(day(), ok ? 1 : 0, ok ? 0 : 1, ok ? '' : res ? 'HTTP ' + res.status : '연결 실패').run()
  return ok
}
