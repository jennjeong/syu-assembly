import { DAY, MINUTE, allow } from './security'
import { sendMail } from './school'
type Env = Cloudflare.Env

/**
 * 최종 종료 후 보관 기간이 지났으면(force면 종료 즉시) 명부를 삭제한다. 집계 인원만 남는다.
 * 명부가 비어 있으면 아무것도 하지 않는다. 시험 기간이 끝났다고 사이트가 영구 종료되지 않게 하기 위해서다.
 * 권리 행사 요청은 결과를 확인할 수 있도록 남기고 처리 후 30일에 지운다.
 */
export async function purgeRoster(env: Env, now: number, force = false) {
  const due = `id=1 AND purged IS NULL AND closes IS NOT NULL AND ${force ? 'closes' : `COALESCE(latest,closes)+retention*${DAY}`}<=?1 AND EXISTS(SELECT 1 FROM signatures)`
  const guard = 'EXISTS(SELECT 1 FROM settings WHERE id=1 AND purged=?1)'
  const r = await env.DB.batch([
    env.DB.prepare(`UPDATE settings SET purged=?1 WHERE ${due} RETURNING id`).bind(now),
    env.DB.prepare(`DELETE FROM signatures WHERE ${guard}`).bind(now),
    env.DB.prepare(`DELETE FROM login_codes WHERE ${guard}`).bind(now),
    env.DB.prepare(`DELETE FROM login_sessions WHERE ${guard}`).bind(now),
  ])
  return r[0].results.length ? r[1].meta.changes : null
}

export async function cleanup(env: Env, now = Date.now()) {
  const db = env.DB, failed: string[] = []
  let removed = 0
  const jobs: [string, () => Promise<number>][] = [
    ...['login_codes', 'login_sessions', 'admin_sessions', 'request_limits'].map((t): [string, () => Promise<number>] =>
      [t, async () => (await db.prepare(`DELETE FROM ${t} WHERE expires<=?`).bind(now).run()).meta.changes]),
    ['privacy_requests', async () => (await db.prepare('DELETE FROM privacy_requests WHERE handled<=?').bind(now - 30 * DAY).run()).meta.changes],
    ['audit_log', async () => (await db.prepare('DELETE FROM audit_log WHERE at<=?').bind(now - 730 * DAY).run()).meta.changes],
    ['job_runs', async () => (await db.prepare('DELETE FROM job_runs WHERE at<=?').bind(now - 90 * DAY).run()).meta.changes],
    // 투표가 끝나면 중복 확인용 기록은 더 필요하지 않다. 합계만 남긴다.
    ['ballot_voters', async () => (await db.prepare('DELETE FROM ballot_voters WHERE EXISTS(SELECT 1 FROM settings WHERE id=1 AND voteCloses<=?)').bind(now).run()).meta.changes],
    ['roster', async () => {
      const count = await purgeRoster(env, now)
      if (count !== null) await db.prepare(`INSERT INTO job_runs(kind,at,ok,removed,detail) VALUES('명부 파기',?,1,?,'보관 기간 만료')`).bind(now, count).run()
      return count ?? 0
    }],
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
  if (send) await sendMail(env, env.ALERT_EMAIL, '[운영 알림] 자동 파기 작업 실패', `자동 파기 작업이 실패했습니다.\n대상: ${failed.join(', ')}\n관리자 페이지의 파기 상태와 docs/OPERATIONS.md를 확인해 주세요.`).catch(() => false)
}
