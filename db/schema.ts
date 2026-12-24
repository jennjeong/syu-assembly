// 마이그레이션 생성용 스키마. 실행 시 질의는 D1 prepared statement를 직접 사용한다.
import { sqliteTable, text, integer, primaryKey, index, uniqueIndex } from 'drizzle-orm/sqlite-core'

export const requestLimits = sqliteTable('request_limits', {
  bucket: text().primaryKey(), hits: integer().notNull(), expires: integer().notNull(),
})
// 항상 id=1 한 행만 사용한다.
export const settings = sqliteTable('settings', {
  id: integer().primaryKey(),
  goal: integer().notNull().default(270), // 투표율을 계산할 재학생 수
  cleaned: integer(), // 마지막 자동 정리 성공 시각
  totp: integer().notNull(), // 마지막으로 사용한 관리자 OTP 구간(재사용 방지)
})
export const documents = sqliteTable('documents', {
  id: integer().primaryKey({ autoIncrement: true }),
  kind: text().notNull(), // first | ballot(의안) | notice | privacy
  version: integer().notNull(),
  body: text().notNull(),
  note: text().notNull(),
  status: text().notNull(), // draft | published
  published: integer().notNull(), // 0이면 확정 전 검토본
}, t => [uniqueIndex('documents_kind_version').on(t.kind, t.version)])
// 의안별 진행 상태. id는 documents.kind와 같다.
export const polls = sqliteTable('polls', { id: text().primaryKey(), opens: integer(), closes: integer(), paused: integer().notNull() })
// 비밀투표: 투표권에는 이름도 발급 시각도 붙이지 않는다. ACTIVE일 때 code는 입장 QR의 1회용 코드이고, 받은 뒤(USED)에는 휴대전화가 만든 투표권의 HMAC으로 바뀐다.
// 발급·투표 순서가 남지 않도록 아래 두 표는 WITHOUT ROWID로 만든다. 투표가 끝나면 모두 지운다.
export const tickets = sqliteTable('tickets', {
  code: text().primaryKey(), status: text().notNull(), // ACTIVE | USED
  held: integer().notNull(), // 입장 QR 화면이 맡아 둔 기한. 받은 뒤에는 0
}, t => [index('tickets_status').on(t.status, t.held)])
// 투표권이 어느 의안에 투표했는지만 남긴다. 무엇을 골랐는지는 저장하지 않는다.
export const ticketVotes = sqliteTable('ticket_votes', {
  ticket: text().notNull(), poll: text().notNull(), once: text().notNull(), consent: text().notNull(),
}, t => [primaryKey({ columns: [t.ticket, t.poll] })])
export const ballotCounts = sqliteTable('ballot_counts', {
  poll: text().notNull(), choice: text().notNull(), votes: integer().notNull(), // yes | no | abstain
}, t => [primaryKey({ columns: [t.poll, t.choice] })])
// 아래 통계에는 개인을 식별할 수 있는 값을 저장하지 않는다.
export const mailStats = sqliteTable('mail_stats', {
  day: text().primaryKey(), sent: integer().notNull(), failed: integer().notNull(), error: text().notNull(),
})
export const jobRuns = sqliteTable('job_runs', {
  id: integer().primaryKey({ autoIncrement: true }),
  kind: text().notNull(), at: integer().notNull(), ok: integer().notNull(), removed: integer().notNull(), detail: text().notNull(),
})
export const adminSessions = sqliteTable('admin_sessions', {
  token: text().primaryKey(), expires: integer().notNull(),
})
export const auditLog = sqliteTable('audit_log', {
  id: integer().primaryKey({ autoIncrement: true }),
  at: integer().notNull(), action: text().notNull(), detail: text().notNull(), ip: text().notNull(),
})
