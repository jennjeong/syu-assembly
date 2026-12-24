-- 학교 이메일 인증을 없애고 입장 QR로 나눠 주는 무기명 투표권으로 바꾼다. 의안마다 따로 투표한다.
-- 지우는 표(login_codes, login_sessions, ballot_voters)는 운영에서 비어 있음을 확인했다.
DROP TABLE `login_codes`;
--> statement-breakpoint
DROP TABLE `login_sessions`;
--> statement-breakpoint
DROP TABLE `ballot_voters`;
--> statement-breakpoint
CREATE TABLE `polls` (`id` text PRIMARY KEY NOT NULL, `opens` integer, `closes` integer, `paused` integer NOT NULL);
--> statement-breakpoint
INSERT INTO polls(id,opens,closes,paused) SELECT 'ballot',voteOpens,voteCloses,paused FROM settings WHERE id=1;
--> statement-breakpoint
INSERT INTO polls(id,opens,closes,paused) VALUES('first',NULL,NULL,0);
--> statement-breakpoint
ALTER TABLE `settings` DROP COLUMN `voteOpens`;
--> statement-breakpoint
ALTER TABLE `settings` DROP COLUMN `voteCloses`;
--> statement-breakpoint
ALTER TABLE `settings` DROP COLUMN `paused`;
--> statement-breakpoint
-- 발급하거나 투표한 순서가 남지 않도록 WITHOUT ROWID로 만든다.
CREATE TABLE `tickets` (`code` text PRIMARY KEY NOT NULL, `status` text NOT NULL, `held` integer NOT NULL) WITHOUT ROWID;
--> statement-breakpoint
CREATE INDEX `tickets_status` ON `tickets` (`status`,`held`);
--> statement-breakpoint
CREATE TABLE `ticket_votes` (`ticket` text NOT NULL, `poll` text NOT NULL, `once` text NOT NULL, `consent` text NOT NULL, PRIMARY KEY(`ticket`,`poll`)) WITHOUT ROWID;
--> statement-breakpoint
ALTER TABLE `ballot_counts` RENAME TO `old_counts`;
--> statement-breakpoint
CREATE TABLE `ballot_counts` (`poll` text NOT NULL, `choice` text NOT NULL, `votes` integer NOT NULL, PRIMARY KEY(`poll`,`choice`));
--> statement-breakpoint
INSERT INTO ballot_counts SELECT 'ballot',choice,votes FROM old_counts UNION ALL SELECT 'first',choice,0 FROM old_counts;
--> statement-breakpoint
DROP TABLE `old_counts`;
--> statement-breakpoint
INSERT INTO documents(kind,version,body,note,status,published) VALUES('first',1,'# 학생총회 제1호 의안에 찬성하십니까, 반대하십니까?

- 찬성: 제1호 의안에 찬성합니다.
- 반대: 제1호 의안에 반대합니다.
- 기권: 찬성도 반대도 선택하지 않습니다.

제1호 의안은 소집 절차 확인, 한시적 심의·의결 권한 부여, 임시 운영 기준 채택 여부를 묻는 의안입니다. 세부 내용과 임시 운영 기준은 비대위가 총회 전에 공개합니다.','제1호 의안 투표 추가','published',0);
--> statement-breakpoint
INSERT INTO documents(kind,version,body,note,status,published) SELECT kind,version+1,body,note,'published',0 FROM documents d WHERE kind='privacy' AND published>0 AND version=(SELECT MAX(version) FROM documents WHERE kind='privacy');
--> statement-breakpoint
UPDATE documents SET body='이 처리방침은 ‘학생총회 안건 찬반 투표’ 사이트(이하 ‘사이트’)가 개인정보를 어떻게 처리하는지 설명합니다. 삼육대학교 제66대 총학생회 비상대책위원회 ‘청명’(이하 ‘비대위’)이 주최하는 공식 투표입니다. 개인정보는 사이트를 개발하고 관리하는 학생(이하 ‘운영자’)이 책임지고 처리합니다. 학생 자치 활동이며 학교와 학교법인은 운영에 관여하지 않습니다. 이름, 학번, 학과, 전화번호, 이메일은 받지 않습니다. 학생총회 현장에 출석한 재학생만 투표할 수 있고, 만 14세 미만은 참여할 수 없습니다. 총회에 입장할 때 하는 재학 여부와 본인 확인은 현장에서 사람이 따로 진행하며, 이 사이트는 재학증명서나 신분증 정보를 받지 않습니다.

# 1. 처리 목적과 항목, 보유 기간

- 투표권: 입장할 때 담당자가 보여 주는 1회용 QR을 찍으면 투표권을 받습니다. 투표권은 참여자의 휴대전화가 무작위로 만든 값이고 그 휴대전화의 브라우저에 저장됩니다. 서버에는 비밀키로 만든 되돌릴 수 없는 값으로 바꿔 저장합니다. 누가 언제 어느 QR로 받았는지는 저장하지 않습니다.
- 투표: 투표권마다 어느 의안에 투표했다는 사실과 동의한 문서 버전을 저장해 의안마다 한 번만 투표할 수 있게 합니다. 찬성, 반대, 기권 가운데 고른 항목은 받는 즉시 의안별 합계에만 더하고 투표권과 이어서 저장하지 않으며, 투표한 시각과 순서도 남기지 않습니다.
- 요청 남용 방지: 투표권에서 만든 식별값과 투표 요청 횟수를 최대 1시간 보관합니다.
- 현장 코드: 총회 현장에 있는지 확인하려고 투표할 때 입력받습니다. 모두에게 같은 코드이며 확인한 뒤 저장하지 않습니다.
- 현장 위치: 투표를 확정할 때 선교70주년기념관에서 1km 안에 있는지 확인합니다. 브라우저가 위치 권한을 묻고, 허용하면 휴대전화 안에서만 거리를 계산합니다. 좌표는 서버로 보내지 않으며, 서버에는 1km 안에 있다는 결과만 보내고 저장하지 않습니다. 위치는 휴대전화와 브라우저의 위치 서비스로 측정합니다.
- 접속 국가: 위치를 속이는 접속을 막으려고 투표할 때 접속 IP의 국가가 한국인지 확인하고 저장하지 않습니다.
- 관리자 접속 기록: 운영자의 접속 시각, IP, 작업 내용을 2년간 보관합니다. 관리자 로그인에 실패한 접속은 시각과 전에 로그인한 적이 있는 기기인지만 남기고 IP는 저장하지 않습니다. 참여자에 관한 내용은 기록하지 않습니다.

투표는 의안마다 총회 현장에서 운영자가 시작하고 종료합니다. 한 의안의 투표가 끝나면 그 의안에 투표했다는 기록을 자동으로 삭제합니다. 투표권은 모든 의안의 투표가 끝나면 삭제하고, 열지 않은 의안이 있으면 마지막 투표가 끝난 다음 날 삭제합니다. 그 뒤에는 의안별 찬성, 반대, 기권의 합계만 남습니다.

# 2. 처리의 법적 근거

개인정보 보호법 제15조 제1항 제1호에 따라 동의를 받아 처리합니다. 투표는 학생총회 의안에 대한 찬반을 묻습니다. 의안 가운데 정치적 사안이 있어 선택이 정치적 견해를 드러낼 수 있으므로, 같은 법 제23조의 민감정보로 보고 다른 동의와 구분해 따로 동의를 받습니다. 국외 이전도 제28조의8에 따라 따로 동의를 받습니다.

동의하지 않을 수 있습니다. 필수 항목에 동의하지 않으면 이 사이트에서 투표할 수 없지만 안내 내용은 자유롭게 읽을 수 있고, 그 밖의 불이익은 없습니다.

# 3. 운영자가 볼 수 있는 정보와 공개 범위

- 공개 화면: 의안별 참여 인원과 찬성·반대·기권 수를 투표 중에도 실시간으로 표시합니다.
- 저장하지 않는 정보: 이름, 학번, 이메일, 개인별 선택, 투표권을 받은 사람과 시각
- 운영자가 볼 수 있는 정보: 만든 투표권 수와 나눠 준 투표권 수, 의안별 합계
- 실시간 공개의 한계: 표가 들어오는 즉시 숫자가 바뀌므로, 누가 언제 투표했는지 옆에서 본 사람은 숫자 변화와 견주어 선택을 짐작할 수 있습니다. 참여자가 적은 시간에는 더 쉽게 짐작할 수 있습니다.
- 서버 관리 권한의 한계: 데이터베이스와 배포 권한이 있는 운영자가 프로그램을 바꾸거나 데이터베이스를 시점별로 견주면 투표권을 받은 때나 선택을 알아낼 가능성이 있습니다. 운영자는 이런 작업을 하지 않으며, 누구나 확인할 수 있도록 소스 코드를 공개합니다.

학교, 국회, 언론을 포함한 제3자에게 개인정보를 제공하지 않습니다.

# 4. 처리위탁

- Cloudflare, Inc.: 사이트 전송, 서버 실행, 데이터베이스 보관

Cloudflare가 이용하는 재수탁자 목록은 cloudflare.com/gdpr/subprocessors에서 확인할 수 있습니다. 도메인 등록업체 Hostinger와 소스 코드를 보관하는 GitHub, 운영자에게 오류를 알리는 데 쓰는 메일 발송 업체 Resend에는 참여자의 정보를 전달하지 않습니다. 문의처로 이메일을 보내면 그 내용은 문의처의 메일 서비스에 보관되며, 처리가 끝나면 삭제합니다.

# 5. 국외 이전

Cloudflare, Inc. (dpo@cloudflare.com)
- 이전 항목: 접속 IP, 투표권, 투표권에서 만든 식별값, 의안별로 투표했다는 사실, 찬성·반대·기권 선택, 현장에서 1km 안에 있다는 확인 결과
- 국가: 미국과 Cloudflare 데이터센터가 있는 국가. 데이터베이스는 아시아·태평양 지역으로 지정하지만 특정 국가가 보장되지는 않습니다.
- 시기와 방법: 사이트 접속, 투표권 수령, 투표 시 암호화된 통신(HTTPS)으로 전송
- 목적과 보유 기간: 사이트 운영과 데이터 보관. 삭제 후에도 장애 복구용 기록에 최대 30일간 남을 수 있고 이후 사라집니다.

이전을 원하지 않으면 동의하지 않으면 됩니다. 이 경우 이 사이트에서 투표할 수 없습니다.

# 6. 파기 절차와 방법

10분마다 실행되는 자동 작업이 유효 기간이 지난 요청 제한 기록, 끝난 의안에 투표했다는 기록, 다 쓴 투표권을 데이터베이스에서 영구 삭제합니다. 결과는 개인정보 없이 삭제 건수만 기록하며, 작업이 실패하면 운영자에게 알림을 보냅니다.

# 7. 정보주체의 권리와 행사 방법

본인 또는 법정대리인과 위임받은 사람은 개인정보의 열람, 정정, 삭제, 처리정지, 동의 철회를 요청할 수 있습니다. 아래 문의처로 보내 주시면 받은 날부터 10일 안에 처리하고 결과를 알려 드립니다.

다만 누가 어느 투표권을 받았는지 저장하지 않아 어느 기록이 누구의 것인지 찾을 수 없으므로, 제출한 선택은 열람하거나 고치거나 취소할 수 없습니다. 같은 이유로 잃어버린 투표권은 복구 코드가 없으면 다시 발급할 수 없습니다.

# 8. 브라우저 저장소와 쿠키

투표권과 동의 여부를 휴대전화 브라우저의 저장소(localStorage)에 보관합니다. 브라우저 설정에서 사이트 데이터를 지우면 함께 지워지고, 이때는 복구 코드를 입력해야 다시 투표할 수 있습니다. 참여자에게는 쿠키를 사용하지 않으며, 광고나 방문 분석 도구도 쓰지 않습니다.

# 9. 안전성 확보 조치

- 통신 구간 암호화(HTTPS)
- 투표권과 관리자 세션을 비밀키 기반 식별자(HMAC)로 바꿔 저장
- 한 번 쓰면 바로 바뀌는 입장 QR, 1분마다 바뀌는 현장 코드와 현장 위치 확인
- 관리자 화면 분리, 인증 앱의 일회용 번호로 로그인, 시도 횟수 제한, 접속 기록 보관
- 요청 횟수 제한, 만료 데이터 자동 삭제

# 10. 유출 시 대응

유출을 알게 되면 72시간 안에 유출 항목, 시점과 경위, 피해를 줄이는 방법, 대응 조치와 구제 절차를 알립니다. 연락처를 보관하지 않아 개별 연락이 어려우므로 사이트에 30일 이상 게시합니다. 민감정보가 포함되면 개인정보보호위원회 또는 한국인터넷진흥원에 신고합니다.
'||substr(body,instr(body,char(10)||'# 11.')-1),note='이메일 인증을 없애고 입장 QR 투표권으로 변경. 의안별 투표, 기권, 현장 위치 확인 추가',status='published' WHERE kind='privacy' AND published=0 AND version=(SELECT MAX(version) FROM documents WHERE kind='privacy');
--> statement-breakpoint
INSERT INTO documents(kind,version,body,note,status,published) SELECT kind,version+1,body,note,'published',0 FROM documents d WHERE kind='notice' AND published>0 AND version=(SELECT MAX(version) FROM documents WHERE kind='notice');
--> statement-breakpoint
UPDATE documents SET body=replace(replace(replace(replace(body,'이 사이트의 투표 시간: 미정. 총회 현장에서 투표를 시작합니다.','투표 시간: 미정. 총회 현장에서 의안마다 따로 시작합니다.'),'이 사이트의 참여 방법: 총회 현장에서 휴대전화로 접속합니다. 학교 웹메일로 인증하고 현장 화면에 나오는 코드를 입력해 투표합니다.','투표 방법: 입장할 때 담당자가 보여 주는 QR을 휴대전화로 찍어 투표권을 받습니다. 투표가 시작되면 현장 화면에 나오는 코드를 입력해 투표합니다.'),'제1호 의안:','제1호 의안(이 사이트에서 투표):'),'이 사이트의 투표는 총회 안건에 대한 찬반입니다.','이 사이트의 투표는 총회 의안에 대한 찬반입니다.'),note='12월 25일 비대위 공지 반영(장소, 입장 확인, 표결권). 입장 QR 투표권, 기권, 현장 위치 확인 추가',status='published' WHERE kind='notice' AND published=0 AND version=(SELECT MAX(version) FROM documents WHERE kind='notice');
