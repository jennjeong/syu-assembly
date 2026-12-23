-- 찬반 투표. 시작은 2026-12-28 17:00, 종료는 같은 날 23:59(한국 시간). 종료 시각은 비대위 확인 전 기본값이며 /admin에서 바꾼다.
UPDATE settings SET voteOpens=1798444800000,voteCloses=1798469940000 WHERE id=1;
--> statement-breakpoint
INSERT INTO ballot_counts(choice,votes) VALUES('yes',0),('no',0);
--> statement-breakpoint
INSERT INTO documents(kind,version,body,note,status,published) VALUES('ballot',1,'# 2026년 12월 10일 국회에서 가결된 조희대 대법원장 탄핵소추안에 찬성하십니까, 반대하십니까?

- 찬성: 탄핵소추안에 찬성합니다.
- 반대: 탄핵소추안에 반대합니다.

삼육대학교 재학생이면 학교 웹메일 계정당 한 번 투표할 수 있습니다. 학생총회 소집 서명에 참여했는지와 관계없습니다.','최초 안건','published',0);
--> statement-breakpoint
UPDATE documents SET body=replace(body,'539명 이상이 참석해야 합니다.','539명 이상이 참석해야 합니다.
- 찬반 투표: 12월 28일(월) 17시부터 이 사이트에서 진행합니다.') WHERE kind='notice' AND version=1 AND published=0;
--> statement-breakpoint
UPDATE documents SET body=replace(body,'- 권리 행사 요청: 이메일에서','- 찬반 투표: 이메일에서 만든 식별자, 투표했다는 사실, 동의한 문서 버전을 저장해 한 번만 투표할 수 있게 합니다. 찬성 또는 반대 선택은 받는 즉시 합계에만 더하고 개인별로 저장하지 않으며, 투표한 시각도 남기지 않습니다. 투표 기간은 {{vote}}이며, 끝나면 투표했다는 기록을 자동으로 삭제하고 합계만 남깁니다.
- 권리 행사 요청: 이메일에서') WHERE kind='privacy' AND version=4 AND published=0;
--> statement-breakpoint
UPDATE documents SET body=replace(body,'이 서명은 학생총회 소집에 대한 동의이며 안건에 대한 찬반을 묻지 않습니다. 다만 안건이','소집 서명은 학생총회 소집에 대한 동의이며 안건에 대한 찬반을 묻지 않습니다. 다만 안건이') WHERE kind='privacy' AND version=4 AND published=0;
--> statement-breakpoint
UPDATE documents SET body=replace(body,'다른 동의와 구분해 따로 동의를 받습니다. 국외','다른 동의와 구분해 따로 동의를 받습니다. 찬반 투표의 선택은 정치적 견해이므로 역시 따로 동의를 받습니다. 국외') WHERE kind='privacy' AND version=4 AND published=0;
--> statement-breakpoint
UPDATE documents SET body=replace(body,'인증이나 서명을 할 수 없지만','인증, 서명, 투표를 할 수 없지만') WHERE kind='privacy' AND version=4 AND published=0;
--> statement-breakpoint
UPDATE documents SET body=replace(body,'공개 화면에는 총참여 인원만 표시합니다.','공개 화면에는 서명과 투표의 총참여 인원만 표시하고, 투표 결과는 투표가 끝난 뒤 찬성과 반대의 합계만 공개합니다.') WHERE kind='privacy' AND version=4 AND published=0;
--> statement-breakpoint
UPDATE documents SET body=replace(body,'이름, 학번, 참여 시각, 권리 행사 요청 내용','이름, 학번, 서명 시각, 투표 여부와 선택, 권리 행사 요청 내용') WHERE kind='privacy' AND version=4 AND published=0;
--> statement-breakpoint
UPDATE documents SET body=replace(body,'사이트 접속, 인증, 서명 시 암호화된','사이트 접속, 인증, 서명, 투표 시 암호화된') WHERE kind='privacy' AND version=4 AND published=0;
--> statement-breakpoint
UPDATE documents SET body=replace(body,'이름, 학번, 서명 여부는 전달하지','이름, 학번, 서명 여부, 투표 내용은 전달하지') WHERE kind='privacy' AND version=4 AND published=0;
--> statement-breakpoint
UPDATE documents SET body=replace(body,'이 경우 인증과 서명을 할 수 없습니다.','이 경우 인증, 서명, 투표를 할 수 없습니다.') WHERE kind='privacy' AND version=4 AND published=0;
--> statement-breakpoint
UPDATE documents SET body=replace(body,'보관 기간이 끝난 명부를 데이터베이스에서','보관 기간이 끝난 명부, 투표가 끝난 뒤의 투표 여부 기록을 데이터베이스에서') WHERE kind='privacy' AND version=4 AND published=0;
--> statement-breakpoint
UPDATE documents SET body=replace(body,'- 요청 접수: ‘내','- 찬반 투표: 개인별 선택을 저장하지 않으므로 제출한 뒤에는 선택을 열람하거나 고치거나 취소할 수 없습니다.
- 요청 접수: ‘내') WHERE kind='privacy' AND version=4 AND published=0;
--> statement-breakpoint
UPDATE documents SET body=replace(body,'거부하면 로그인과 서명을 할 수 없습니다.','거부하면 로그인, 서명, 투표를 할 수 없습니다.') WHERE kind='privacy' AND version=4 AND published=0;
