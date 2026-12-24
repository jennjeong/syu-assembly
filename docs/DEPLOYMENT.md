# 배포와 도메인 연결

아래는 계정 소유자가 직접 로그인해야 하는 작업입니다. 비밀값은 채팅, 이슈, 커밋에 적지 않습니다.

## 1. Cloudflare 준비

1. Cloudflare 계정을 만들고 2단계 인증을 켭니다.
2. `npx wrangler login`
3. (2026-12-23 완료) 데이터베이스를 만듭니다. `apac`은 희망 위치일 뿐 한국 저장을 보장하지 않습니다.

```bash
npx wrangler d1 create syu-statement-staging --location apac
```

```bash
npx wrangler d1 create syu-statement-production --location apac
```

4. 출력된 ID를 `wrangler.jsonc`의 `REPLACE_WITH_...` 자리에 넣습니다. ID는 비밀값이 아닙니다.

## 2. 도메인

Workers 사용자 지정 도메인은 Cloudflare가 DNS를 관리하는 도메인에만 연결됩니다. 다른 DNS를 유지하는 부분(CNAME) 설정은 Business 요금제부터 지원됩니다. 무료로 운영하려면 `jenxhiy.pro`의 네임서버를 Cloudflare로 옮겨야 하며, **루트 도메인과 이메일 전체에 영향**을 줍니다.

2026-12-23에 외부에서 조회한 값을 바탕으로 Cloudflare에 넣을 레코드입니다. 모두 **DNS only(회색 구름)** 로 둡니다.

| 이름 | 종류 | 값 | 비고 |
| --- | --- | --- | --- |
| @ | CNAME | jenxhiy.pro.cdn.hstgr.net | 현재 A·AAAA는 Hostinger CDN이 **조회할 때마다 바꾸는 IP**라 복사하면 안 됨 |
| www | CNAME | www.jenxhiy.pro.cdn.hstgr.net | |
| ftp | A | 153.92.11.77 | |
| @ | MX | 5 mx1.hostinger.com / 10 mx2.hostinger.com | |
| @ | TXT | v=spf1 include:_spf.mail.hostinger.com ~all | |
| _dmarc | TXT | v=DMARC1; p=none | |
| hostingermail-a._domainkey | CNAME | hostingermail-a.dkim.mail.hostinger.com | b, c도 같은 형식으로 추가 |
| autodiscover | CNAME | autodiscover.mail.hostinger.com | |
| autoconfig | CNAME | autoconfig.mail.hostinger.com | |

Cloudflare가 자동으로 찾아 넣은 `@`의 A·AAAA는 지웁니다. 와일드카드 레코드와 DNSSEC은 없습니다. 네임서버를 되돌릴 때 쓸 현재 값은 `helios.dns-parking.com`, `aster.dns-parking.com`입니다.

새 주소 `syu-assemble.com`(2026-12-24): Cloudflare와 Resend에 도메인을 추가하고 메일 레코드를 넣었습니다. Hostinger에서 네임서버를 바꿔 도메인이 활성화되면 `wrangler.jsonc`의 production `routes`에 새 주소를 추가하고 `vars.SITE_HOST`를 `syu-assemble.com`으로 정합니다. 그러면 예전 주소로 온 방문자를 새 주소로 보냅니다. `app/layout.tsx`의 공유 주소도 함께 바꿉니다.

진행 상태(2026-12-23): Cloudflare에 도메인과 위 레코드를 넣었고, 네임서버를 `ganz.ns.cloudflare.com`, `lauryn.ns.cloudflare.com`으로 바꿔 Cloudflare 도메인이 활성화됐습니다. Resend의 `mail.jenxhiy.pro` 인증도 끝났습니다. 2026-12-24에 메일 레코드가 이전 전과 같고 루트·www가 정상인 것을 확인했습니다.

전환 순서

1. Hostinger DNS 화면의 전체 목록을 위 표와 대조합니다. 외부 조회로는 이름을 모르는 하위 도메인을 찾을 수 없습니다.
2. Cloudflare에 `jenxhiy.pro`를 추가하고 레코드를 넣습니다. 이 단계까지는 실제 서비스에 영향이 없습니다.
3. Hostinger에서 네임서버를 Cloudflare가 알려준 두 개로 바꿉니다. Hostinger의 기존 DNS 레코드는 지우지 않습니다.
4. 활성화되면 루트·www 접속, 인증서, 메일 수·발신을 확인합니다.
5. 문제가 있으면 네임서버를 원래 값으로 되돌립니다. Hostinger 안내에는 외부 네임서버에서 CDN이 동작하지 않을 수 있다는 내용도 있습니다. 변경과 되돌리기는 모두 전파에 최대 하루 정도 걸릴 수 있습니다.

`syu-statement` 레코드는 직접 만들지 않습니다. 배포할 때 Cloudflare가 레코드와 인증서를 만듭니다. ChatGPT Sites가 요구했던 레코드는 추가하지 않습니다.

## 3. 인증 메일(Resend)

1. Resend에서 `mail.jenxhiy.pro`를 도메인으로 추가합니다. 루트 도메인을 쓰지 않아 기존 메일의 SPF와 충돌하지 않습니다.
2. Resend가 표시하는 DKIM, SPF, MX 레코드를 그대로 추가하고 인증을 기다립니다.
3. 열람·클릭 추적은 끕니다. API 키는 ‘Sending access’ 권한과 이 도메인으로 제한합니다.
4. DMARC는 지금의 `p=none`으로 시작하고, 정상 발송을 확인한 뒤 강화합니다.

Pro 요금제(월 $20, 월 50,000통, 하루 제한 없음)를 씁니다. 코드에서 운영 환경을 하루 2,000통(`MAIL_DAILY_LIMIT`)으로 제한하며, **같은 IP에서는 하루 1,000통까지**입니다. 학교 와이파이가 IP 하나를 함께 쓰면 이 한도에 먼저 걸릴 수 있습니다. 여러 IP를 쓰는 사람이 하루 한도를 일부러 소진시키는 것까지 막지는 못합니다. 더 많이 몰릴 것으로 보이면 이 값을 올립니다. 월 한도는 같은 Resend 계정의 다른 서비스와 함께 씁니다.

## 4. 비밀값 등록

```bash
npm run admin:create
```

아래 이름마다 한 번씩 실행하고 프롬프트에 값을 붙여 넣습니다: `AUTH_SECRET`, `RESEND_API_KEY`, `MAIL_FROM`, `PRIVACY_EMAIL`, `PRIVACY_OFFICER`, `ALERT_EMAIL`, `ADMIN_USERNAME`, `ADMIN_PASSWORD_HASH`, `ADMIN_TOTP_SECRET`

```bash
npx wrangler secret put AUTH_SECRET --env production
```

staging에는 운영과 다른 `AUTH_SECRET`과 관리자 값을 사용합니다.

## 5. GitHub Actions

Settings → Environments에서 `staging`, `production`을 만들고 각각 등록합니다.

| 종류 | 이름 | 값 |
| --- | --- | --- |
| Secret | CLOUDFLARE_API_TOKEN | Workers Scripts·Workers Routes·D1 편집 권한만 있는 토큰 |
| Secret | CLOUDFLARE_ACCOUNT_ID | Cloudflare 계정 ID |
| Variable(환경별) | SITE_URL | `https://syu-statement.jenxhiy.pro` 등 |
| Variable(저장소) | DEPLOY_ENABLED | 준비가 끝나면 `true` |

2026-12-24 현재 자동 배포는 켜지 않았고(`DEPLOY_ENABLED` 없음), 작업 환경에서 정적 파일을 Worker 안에 묶어 직접 배포했습니다. 그래서 `main`에 푸시해도 사이트는 바뀌지 않고, 이미지와 스크립트 요청도 Worker 요청 수에 포함됩니다. 위 값을 등록해 자동 배포로 바꾸면 정적 파일은 Cloudflare가 따로 제공합니다.

자동 배포를 켜면 `main`에 푸시할 수 있는 모든 사람이 운영 사이트를 바꿀 수 있습니다. 함께 작업하는 사람이 있으면 `production` 환경의 Required reviewers에 책임자를 지정합니다.

자동 배포를 켠 뒤에는 `main`에 푸시하면 검사 → 마이그레이션 → 배포 → 확인 순서로 실행되고, 접수 중(`COLLECTION_ENABLED`가 `"true"`)인 배포의 확인에 실패하면 이전 버전으로 롤백합니다. 접수가 꺼진 배포는 되돌리지 않습니다. 되돌리면 접수가 다시 켜질 수 있기 때문입니다. 첫 배포는 되돌릴 버전이 없습니다. 수동 롤백은 다음과 같습니다.

```bash
npx wrangler rollback --env production
```

## 6. 공개 전 확인

`/admin`의 ‘공개 준비 상태’와 아래 항목을 확인한 뒤, 운영자가 승인하면 `wrangler.jsonc`의 production `COLLECTION_ENABLED`를 `"true"`로 바꿔 커밋합니다.

- [ ] 문의처 메일 실제 수신 확인, `PRIVACY_OFFICER` 입력
- [x] 투표 기간과 목표 인원 입력(2026-12-24)
- [ ] 투표 안건, 일정 안내, 처리방침 확인 후 각각 ‘확정 게시’
- [ ] ‘일시정지 해제’
- [x] Resend 유료 전환과 `MAIL_DAILY_LIMIT` 조정(2026-12-24, 2,000통)
- [ ] 본인 학교 메일로 인증번호 수신 확인(정크 메일함 포함). 시험 투표도 실제 합계에 들어가므로 staging에서 투표까지 시험
- [ ] iPhone Safari, Mac Safari, Android Chrome 실기기 확인
- [x] HTTPS, HTTP→HTTPS 전환, 루트 사이트 정상 동작과 메일 레코드 확인(2026-12-24)
- [x] 자동 정리 실행 확인(2026-12-24)

## 비용

| 항목 | 무료로 시작 | 필요할 때 |
| --- | --- | --- |
| Cloudflare Workers + D1 | $0 | Workers Paid 월 $5부터 |
| Resend | Pro 월 $20(사용 중) | 월 50,000통 초과 시 추가 요금 |

무료 Workers는 요청당 CPU 10ms로 제한됩니다. 2026-12-24 운영·시험 배포 요청 1,269건에서 오류는 없었지만 CPU 시간은 중앙값 5ms, 상위 1%는 160ms였습니다. 로컬에서 첫 화면은 약 16ms(DB와 중계 비용이 포함된 상한값)로 측정되어 한도를 넘을 수 있으므로 **월 $5를 예산에 넣는 것이 안전합니다.** 배포 후 Workers 지표에서 `exceededCpu`가 보이면 유료 전환이 필요합니다.
