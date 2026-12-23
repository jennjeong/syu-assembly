// 마이그레이션 생성용 스키마. 실행 시 질의는 D1 prepared statement를 직접 사용한다.
import { sqliteTable, text, integer, uniqueIndex } from 'drizzle-orm/sqlite-core'

export const signatures = sqliteTable('signatures', {
  account: text().primaryKey(), // 학교 이메일의 HMAC. 원문은 저장하지 않는다.
  name: text().notNull(),
  studentNo: text().notNull().default(''), // 학번. 재학생 확인에만 쓴다.
  signed: integer().notNull(),
  consentVersion: text().notNull(),
})
export const loginCodes = sqliteTable('login_codes', {
  account: text().primaryKey(), proof: text().notNull(), expires: integer().notNull(), attempts: integer().notNull(),
})
export const loginSessions = sqliteTable('login_sessions', {
  token: text().primaryKey(), account: text().notNull(), expires: integer().notNull(),
})
export const requestLimits = sqliteTable('request_limits', {
  bucket: text().primaryKey(), hits: integer().notNull(), expires: integer().notNull(),
})
// 항상 id=1 한 행만 사용한다.
export const settings = sqliteTable('settings', {
  id: integer().primaryKey(),
  opens: integer(),
  closes: integer(),
  latest: integer(), // 연장할 수 있는 최종 종료 시각. 비어 있으면 closes와 같다. 명부 삭제일은 이 값으로 정한다.
  goal: integer().notNull().default(270), // 소집에 필요한 서명 인원
  voteOpens: integer(),
  voteCloses: integer(),
  voteShown: integer(), // 투표 결과를 공개한 시각. 비어 있으면 비공개
  paused: integer().notNull(),
  retention: integer().notNull(), // 종료 후 명부 보관 일수
  purged: integer(),
  cleaned: integer(), // 마지막 자동 정리 성공 시각
  totp: integer().notNull(), // 마지막으로 사용한 관리자 OTP 구간(재사용 방지)
})
export const documents = sqliteTable('documents', {
  id: integer().primaryKey({ autoIncrement: true }),
  kind: text().notNull(), // statement | notice | ballot | privacy
  version: integer().notNull(),
  body: text().notNull(),
  note: text().notNull(),
  status: text().notNull(), // draft | published
  published: integer().notNull(), // 0이면 확정 전 검토본
}, t => [uniqueIndex('documents_kind_version').on(t.kind, t.version)])
// 비밀투표: 투표한 계정과 선택별 합계를 따로 저장하고 둘을 잇는 값은 두지 않는다.
// 투표 순서가 남지 않도록 마이그레이션에서 WITHOUT ROWID로 만든다. 투표가 끝나면 모두 지운다.
export const ballotVoters = sqliteTable('ballot_voters', {
  account: text().primaryKey(), token: text().notNull(), consentVersion: text().notNull(),
})
export const ballotCounts = sqliteTable('ballot_counts', {
  choice: text().primaryKey(), votes: integer().notNull(), // yes | no
})
// 아래 통계에는 개인을 식별할 수 있는 값을 저장하지 않는다.
export const dailyStats = sqliteTable('daily_stats', {
  day: text().primaryKey(), signed: integer().notNull(), withdrawn: integer().notNull(),
})
export const mailStats = sqliteTable('mail_stats', {
  day: text().primaryKey(), sent: integer().notNull(), failed: integer().notNull(), error: text().notNull(),
})
export const jobRuns = sqliteTable('job_runs', {
  id: integer().primaryKey({ autoIncrement: true }),
  kind: text().notNull(), at: integer().notNull(), ok: integer().notNull(), removed: integer().notNull(), detail: text().notNull(),
})
export const privacyRequests = sqliteTable('privacy_requests', {
  id: text().primaryKey(), account: text().notNull(), kind: text().notNull(), message: text().notNull(),
  reply: text().notNull(), created: integer().notNull(), handled: integer(),
})
export const adminSessions = sqliteTable('admin_sessions', {
  token: text().primaryKey(), expires: integer().notNull(),
})
export const auditLog = sqliteTable('audit_log', {
  id: integer().primaryKey({ autoIncrement: true }),
  at: integer().notNull(), action: text().notNull(), detail: text().notNull(), ip: text().notNull(),
})
