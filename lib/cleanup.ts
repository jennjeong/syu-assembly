import { DAY, MINUTE, allow } from './security'
import { sendMail } from './school'
type Env = Cloudflare.Env

export async function cleanup(env: Env, now = Date.now()) {
  const db = env.DB, failed: string[] = []
  let removed = 0
  const jobs: [string, () => Promise<number>][] = [
    ...['login_codes', 'login_sessions', 'admin_sessions', 'request_limits'].map((t): [string, () => Promise<number>] =>
      [t, async () => (await db.prepare(`DELETE FROM ${t} WHERE expires<=?`).bind(now).run()).meta.changes]),
    ['audit_log', async () => (await db.prepare('DELETE FROM audit_log WHERE at<=?').bind(now - 730 * DAY).run()).meta.changes],
    ['job_runs', async () => (await db.prepare('DELETE FROM job_runs WHERE at<=?').bind(now - 90 * DAY).run()).meta.changes],
    // 투표가 끝나면 투표했다는 기록을 지우고 찬성·반대·기권 합계만 남긴다.
    ['ballot_voters', async () => (await db.prepare('DELETE FROM ballot_voters WHERE EXISTS(SELECT 1 FROM settings WHERE id=1 AND voteCloses<=?)').bind(now).run()).meta.changes],
  ]
  for (const [name, run] of jobs) {
    try { removed += await run() } catch { failed.push(name) }
  }
  try {
    if (removed || failed.length) await db.prepare(`INSERT INTO job_runs(kind,at,ok,removed,detail) VALUES('자동 정리',?,?,?,?)`).bind(now, failed.length ? 0 : 1, removed, failed.join(',')).run()
    if (!failed.length) await db.prepare('UPDATE settings SET cleaned=? WHERE id=1').bind(now).run()
  } catch { failed.push('기록') }
  if (failed.length) {
    console.error('cleanup failed', failed.join(','))
    await alert(env, failed, now)
  }
  return { removed, failed }
}

async function alert(env: Env, failed: string[], now: number) {
  if (!env.ALERT_EMAIL || !env.RESEND_API_KEY || !env.MAIL_FROM) return
  // DB가 정상이면 한 시간에 한 번, DB 장애면 매시 첫 실행에만 알린다.
  const send = await allow(env, 'alert', 1, 60 * MINUTE).catch(() => new Date(now).getUTCMinutes() < 10)
  if (send) await sendMail(env, env.ALERT_EMAIL, '[운영 알림] 자동 정리 작업 실패', `자동 정리 작업이 실패했습니다.\n대상: ${failed.join(', ')}\n관리자 페이지의 자동 정리 상태와 docs/OPERATIONS.md를 확인해 주세요.`).catch(() => false)
}
