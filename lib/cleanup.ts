import { DAY, MINUTE, allow } from './security'
import { sendMail } from './mail'
type Env = Cloudflare.Env

export async function cleanup(env: Env, now = Date.now()) {
  const db = env.DB, failed: string[] = []
  let removed = 0
  const jobs: [string, () => Promise<number>][] = [
    ...['admin_sessions', 'request_limits'].map((t): [string, () => Promise<number>] =>
      [t, async () => (await db.prepare(`DELETE FROM ${t} WHERE expires<=?`).bind(now).run()).meta.changes]),
    ['audit_log', async () => (await db.prepare('DELETE FROM audit_log WHERE at<=?').bind(now - 730 * DAY).run()).meta.changes],
    ['job_runs', async () => (await db.prepare('DELETE FROM job_runs WHERE at<=?').bind(now - 90 * DAY).run()).meta.changes],
    // 의안의 투표가 끝나면 투표했다는 기록을 지우고 찬성·반대·기권 합계만 남긴다.
    ['ticket_votes', async () => (await db.prepare('DELETE FROM ticket_votes WHERE poll IN (SELECT id FROM polls WHERE closes<=?)').bind(now).run()).meta.changes],
    // 모든 의안이 끝나면 투표권도 지운다. 부결 등으로 열지 않은 의안이 남아도 마지막 투표가 끝나고 하루가 지나면 지운다.
    ['tickets', async () => (await db.prepare(
      `DELETE FROM tickets WHERE NOT EXISTS(SELECT 1 FROM polls WHERE opens<=?1 AND (closes IS NULL OR closes>?1))
        AND (NOT EXISTS(SELECT 1 FROM polls WHERE closes IS NULL OR closes>?1) OR (SELECT MAX(closes) FROM polls WHERE closes<=?1)<=?2)`).bind(now, now - DAY).run()).meta.changes],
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
