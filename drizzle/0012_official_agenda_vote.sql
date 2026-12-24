-- 소집 찬반 투표를 끝내고 12월 28일 학생총회 안건 찬반 투표로 바꾼다. 소집에 대한 표는 새 질문의 표로 쓸 수 없어 운영자 승인에 따라 모두 지운다.
-- 투표 기간: 2026-12-28 17:00 ~ 23:59(한국 시간). goal은 투표율을 계산할 재학생 수(2026-12-23 기준)로 쓴다.
UPDATE settings SET voteOpens=1798444800000,voteCloses=1798469940000,goal=5384 WHERE id=1;
--> statement-breakpoint
DELETE FROM ballot_voters;
--> statement-breakpoint
UPDATE ballot_counts SET votes=0;
--> statement-breakpoint
-- 새 문서는 확정 게시 전 검토본(published=0)이다. 안건과 처리방침을 확정 게시하기 전에는 투표가 열리지 않는다.
INSERT INTO documents(kind,version,body,note,status,published) SELECT 'ballot',MAX(version)+1,'# 12월 28일 학생총회 안건에 찬성하십니까, 반대하십니까?

안건 문구는 총학생회 비상대책위원회가 공고한 내용에 맞춰 이곳에 게시합니다. 문구가 확정되기 전에는 투표를 받지 않습니다.','학생총회 안건 찬반으로 변경. 안건 문구 확정 전','published',0 FROM documents WHERE kind='ballot';
--> statement-breakpoint
INSERT INTO documents(kind,version,body,note,status,published) SELECT 'notice',MAX(version)+1,'- 학생총회: 12월 28일(월). 시간과 장소는 총학생회 비상대책위원회 공지를 확인해 주세요.
- 찬반 투표: 12월 28일(월) 17시부터 23시 59분까지
- 참여 방법: 학교 웹메일로 인증한 뒤 이 사이트에서 투표합니다.
- 결과 공개: 찬성과 반대 수를 투표 중에도 실시간으로 공개합니다.

12월 24일에 시작한 소집 찬반 투표는 총회를 열기로 해 중단했습니다. 그때 받은 표는 새 투표에 넣지 않고 삭제했으며, 이미 투표한 분도 이번 안건에 새로 투표할 수 있습니다.','학생총회 안건 투표 일정으로 변경','published',0 FROM documents WHERE kind='notice';
--> statement-breakpoint
INSERT INTO documents(kind,version,body,note,status,published) SELECT 'privacy',version+1,
replace(replace(replace(replace(replace(body,
'‘학생총회 소집 찬반 투표’ 사이트','‘학생총회 안건 찬반 투표’ 사이트'),
'삼육대학교 학생이 개인 자격으로 운영하며, 학교와 학교법인, 총학생회는 운영에 관여하지 않습니다. 총학생회 비상대책위원회의 공식 투표가 아니라 학생 개인이 집계하는 투표입니다.','삼육대학교 제66대 총학생회 비상대책위원회 ‘청명’(이하 ‘비대위’)이 주최하는 공식 투표입니다. 사이트 개발과 서버 관리는 비대위와 함께하는 학생(이하 ‘운영자’)이 맡습니다. 학생 자치 활동이며 학교와 학교법인은 운영에 관여하지 않습니다.'),
'투표는 학생총회 소집에 대한 찬반을 묻지만 안건이 정치적 사안이어서 정치적 견해를 짐작하게 할 수 있으므로, 같은 법 제23조의 민감정보에 준해','투표는 학생총회 안건에 대한 찬반을 묻습니다. 안건이 정치적 사안이어서 선택이 정치적 견해를 드러낼 수 있으므로, 같은 법 제23조의 민감정보로 보고'),
'참여자가 적은 시간에는 더 쉽게 짐작할 수 있습니다.','참여자가 적은 시간에는 더 쉽게 짐작할 수 있습니다.
- 서버 관리 권한의 한계: 데이터베이스와 배포 권한이 있는 운영자가 프로그램을 바꾸거나 데이터베이스를 시점별로 견주면 투표 여부나 선택을 알아낼 가능성이 있습니다. 운영자는 이런 작업을 하지 않으며, 누구나 확인할 수 있도록 소스 코드를 공개합니다.'),
'다만 이름과 이메일 원문을 저장하지 않으므로 운영자도 어느 기록이 누구의 것인지 찾을 수 없고,','다만 이름과 이메일 원문을 저장하지 않아 어느 기록이 누구의 것인지 조회하는 기능이 없으므로,'),
'비대위 공식 투표와 학생총회 안건 찬반으로 변경. 서버 관리 권한의 한계 추가','published',0 FROM documents WHERE kind='privacy' AND version=(SELECT MAX(version) FROM documents WHERE kind='privacy');
