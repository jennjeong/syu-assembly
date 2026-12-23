# 삼육대 학생총회 소집 서명

삼육대학교 제66대 총학생회 비상대책위원회 ‘청명’의 학생총회 소집 동의 서명과 안건 찬반 투표를 받는 사이트입니다. 소집 서명은 찬반을 묻지 않으며 투표와 따로 저장합니다. 학생 자치 활동이며 학교의 공식 행사가 아닙니다.

- 주소(예정): https://syu-statement.jenxhiy.pro
- 개인정보 보호책임자(또는 담당 부서): Worker secret `PRIVACY_OFFICER`에 등록하며 처리방침에만 표시
- 상태: **접수 전.** `COLLECTION_ENABLED`가 `"false"`인 동안 이메일과 서명을 받지 않습니다.

## 구조

| 영역 | 사용 기술 |
| --- | --- |
| 화면·API | React 19, TypeScript, Vinext(App Router) |
| 실행 | Cloudflare Workers, Cron Trigger(10분) |
| 데이터 | Cloudflare D1. 스키마는 `db/schema.ts`, 마이그레이션은 Drizzle Kit(`drizzle/`) |
| 메일 | Resend |

```
app/            화면(/, /vote, /privacy, /admin)과 API 라우트
lib/            인증, 서명, 투표, 관리자, 자동 파기, 문서 버전 등 서버 로직
worker/         진입점: 보안 헤더, HTTPS 전환, 예약 작업
tests/          빌드 결과물을 로컬 Workers와 D1에서 실행하는 테스트
scripts/        관리자 생성, 배포 전 확인, 복원 시 재삭제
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

로컬에서 접수 화면까지 보려면 `.dev.vars`에 `COLLECTION_ENABLED=true`를 추가하고 `/admin`에서 서명 기간을 넣고 소집 동의 문구와 처리방침을 확정 게시합니다. 실제 `RESEND_API_KEY`를 넣으면 메일이 실제로 발송됩니다.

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
- [운영, 파기, 복원, 유출 대응](docs/OPERATIONS.md)
- [개인정보 검토와 남은 판단](docs/PRIVACY.md)

서명자 데이터, 데이터베이스 내보내기 파일, 비밀값은 저장소에 올리지 않습니다.
