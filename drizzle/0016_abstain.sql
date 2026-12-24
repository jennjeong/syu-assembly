-- 기권을 추가한다. 게시한 문서는 고치지 않고 새 버전을 검토본(published=0)으로 넣는다. 안건과 처리방침을 다시 확정 게시해야 투표를 시작할 수 있다.
INSERT INTO ballot_counts(choice,votes) VALUES('abstain',0);
--> statement-breakpoint
INSERT INTO documents(kind,version,body,note,status,published) SELECT 'ballot',version+1,replace(body,'- 반대: 탄핵소추를 규탄하는 입장을 내는 데 반대합니다.','- 반대: 탄핵소추를 규탄하는 입장을 내는 데 반대합니다.
- 기권: 찬성도 반대도 선택하지 않습니다.'),'기권 추가','published',0 FROM documents WHERE kind='ballot' AND version=(SELECT MAX(version) FROM documents WHERE kind='ballot');
--> statement-breakpoint
INSERT INTO documents(kind,version,body,note,status,published) SELECT 'notice',version+1,replace(body,'찬성과 반대 수를','찬성, 반대, 기권 수를'),'기권 추가','published',0 FROM documents WHERE kind='notice' AND version=(SELECT MAX(version) FROM documents WHERE kind='notice');
--> statement-breakpoint
INSERT INTO documents(kind,version,body,note,status,published) SELECT 'privacy',version+1,replace(replace(replace(replace(replace(body,
'찬성 또는 반대 선택은 받는 즉시','찬성, 반대, 기권 가운데 고른 항목은 받는 즉시'),
'찬성과 반대의 합계만','찬성, 반대, 기권의 합계만'),
'참여 인원과 찬성·반대 수를','참여 인원과 찬성·반대·기권 수를'),
'투표했다는 사실, 찬성 또는 반대 선택','투표했다는 사실, 찬성·반대·기권 선택'),
'시각과 실패 단계만 남기고','시각과 전에 로그인한 적이 있는 기기인지만 남기고'),
'투표 항목에 기권 추가. 관리자 로그인 실패 기록의 설명을 실제에 맞춤','published',0 FROM documents WHERE kind='privacy' AND version=(SELECT MAX(version) FROM documents WHERE kind='privacy');
