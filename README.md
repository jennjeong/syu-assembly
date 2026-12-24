# 삼육대 학생총회 안건 찬반 투표

2026년 12월 28일 학생총회 안건에 대한 찬반을 묻는 투표 사이트입니다. 제66대 총학생회 비상대책위원회 ‘청명’이 주최합니다. 이름, 학번, 이메일을 받지 않습니다. 총회 입구에서 1회용 QR로 투표권을 나눠 주고, 찬성, 반대, 기권 수를 실시간으로 공개합니다.

- 주소: https://syu-assemble.com
- 개인정보 보호책임자: Worker secret `PRIVACY_OFFICER`에 등록하며 처리방침에만 표시
- 상태: 2026-12-24 운영자가 접수를 승인했습니다(production `COLLECTION_ENABLED`가 `"true"`). 의안과 처리방침을 확정 게시하고, 투표권을 나눠 준 뒤, 의안마다 ‘투표 시작’을 눌러야 투표가 열립니다.

## 구조

| 영역 | 사용 기술 |
| --- | --- |
| 화면·API | React 19, TypeScript, Vinext(App Router) |
| 실행 | Cloudflare Workers, Cron Trigger(10분) |
| 실시간 합계 | WebSocket, Durable Object(`lib/live.ts`) |
| 데이터 | Cloudflare D1. 스키마는 `db/schema.ts`, 마이그레이션은 Drizzle Kit(`drizzle/`) |
| 메일 | Resend(운영자에게 오류를 알릴 때만) |

```
app/            화면(/, /join, /vote, /privacy, /admin, /gate, /screen)과 API 라우트
lib/            투표권, 투표, 실시간 합계(Durable Object), 관리자, 자동 정리, 문서 버전 등 서버 로직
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

로컬에서 접수 화면까지 보려면 `.dev.vars`에 `COLLECTION_ENABLED=true`를 추가하고 `/admin`에서 의안과 처리방침을 확정 게시한 뒤 투표권을 만들고, 입장 QR 화면의 코드를 `/join`에 입력한 뒤 ‘투표 시작’을 누릅니다.

## 검사

```bash
npm run check     # 타입, 린트, 빌드, 통합 테스트
npm run test:ui   # 화면 점검 전체. 나눠 실행하려면 node tests/ui.mjs home|entry|vote|admin
                  # 13개 해상도 화면 점검(Playwright와 Chromium 필요, 빌드 후 실행)
```

테스트는 메일 발송을 가로채므로 외부로 요청을 보내지 않습니다.

## 데이터베이스 변경

`db/schema.ts`를 고친 뒤 `npm run db:generate`를 실행합니다. 배포를 롤백해도 마이그레이션은 되돌아가지 않으므로 이전 코드와도 호환되게 작성합니다.

## 문서

- [배포와 도메인 연결](docs/DEPLOYMENT.md)
- [운영, 자동 삭제, 복원, 유출 대응](docs/OPERATIONS.md)
- [개인정보 검토와 남은 판단](docs/PRIVACY.md)

참여자 데이터, 데이터베이스 내보내기 파일, 비밀값은 저장소에 올리지 않습니다.
