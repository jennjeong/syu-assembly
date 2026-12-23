# 삼육대 학생총회 소집 찬반 투표

학생총회를 여는 데 찬성하는지 반대하는지 묻는 투표 사이트입니다. 총학생회 비상대책위원회의 공식 투표가 아니라 학생 개인이 집계합니다. 이름과 학번을 받지 않고, 찬성과 반대 수를 실시간으로 공개합니다.

- 주소(예정): https://syu-statement.jenxhiy.pro
- 개인정보 보호책임자: Worker secret `PRIVACY_OFFICER`에 등록하며 처리방침에만 표시
- 상태: 2026-12-24 운영자가 접수를 승인했습니다(production `COLLECTION_ENABLED`가 `"true"`). 안건과 처리방침을 확정 게시하고 일시정지를 풀어야 투표가 열립니다.

## 구조

| 영역 | 사용 기술 |
| --- | --- |
| 화면·API | React 19, TypeScript, Vinext(App Router) |
| 실행 | Cloudflare Workers, Cron Trigger(10분) |
| 실시간 합계 | WebSocket, Durable Object(`lib/live.ts`) |
| 데이터 | Cloudflare D1. 스키마는 `db/schema.ts`, 마이그레이션은 Drizzle Kit(`drizzle/`) |
| 메일 | Resend |

```
app/            화면(/, /vote, /privacy, /admin)과 API 라우트
lib/            인증, 투표, 실시간 합계(Durable Object), 관리자, 자동 정리, 문서 버전 등 서버 로직
worker/         진입점: 보안 헤더, HTTPS 전환, 예약 작업
tests/          빌드 결과물을 로컬 Workers와 D1에서 실행하는 테스트
scripts/        관리자 생성, 배포 전 확인
docs/           배포, 운영, 개인정보 문서
```

## 실행

Node.js 22.18 이상이 필요합니다.

```bash
npm ci
cp .env.example .dev.vars   # 로컬용 값 입력
npm run db:local            # 로컬 D1 생성
npm run dev                 # http://localhost:5173
```

로컬에서 접수 화면까지 보려면 `.dev.vars`에 `COLLECTION_ENABLED=true`를 추가하고 `/admin`에서 투표 기간을 넣고 일시정지를 해제한 뒤 투표 안건과 처리방침을 확정 게시합니다. 실제 `RESEND_API_KEY`를 넣으면 메일이 실제로 발송됩니다.

## 검사

```bash
npm run check     # 타입, 린트, 빌드, 통합 테스트
npm run test:ui   # 13개 해상도 화면 점검(Playwright와 Chromium 필요, 빌드 후 실행)
```

테스트는 메일 발송을 가로채므로 외부로 요청을 보내지 않습니다.

## 데이터베이스 변경

`db/schema.ts`를 고친 뒤 `npm run db:generate`를 실행합니다. 배포를 롤백해도 마이그레이션은 되돌아가지 않으므로 이전 코드와도 호환되게 작성합니다.

## 문서

- [배포와 도메인 연결](docs/DEPLOYMENT.md)
- [운영, 자동 삭제, 복원, 유출 대응](docs/OPERATIONS.md)
- [개인정보 검토와 남은 판단](docs/PRIVACY.md)

참여자 데이터, 데이터베이스 내보내기 파일, 비밀값은 저장소에 올리지 않습니다.
