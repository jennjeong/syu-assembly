-- 단체 이름을 지우고 학생 개인이 운영한다고 밝힌다. 게시한 버전은 건드리지 않는다.
UPDATE documents SET body=replace(body,'삼육대학교 제66대 총학생회 비상대책위원회 ‘청명’(이하 ‘비대위’)가 운영합니다. 학생 자치 활동이며 학교와 학교법인은 운영에 관여하지 않습니다.','삼육대학교 학생이 개인 자격으로 운영하며, 학교와 학교법인, 총학생회는 운영에 관여하지 않습니다.') WHERE kind='privacy' AND published=0;
--> statement-breakpoint
UPDATE documents SET body=replace(body,'비대위의 지정 담당자만','운영자만') WHERE kind='privacy' AND published=0;
--> statement-breakpoint
UPDATE documents SET body=replace(body,'

일정과 정족수는 중앙운영위원회 의결에 따라 바뀔 수 있으며, 바뀌면 이곳에 안내합니다.','

일정이 바뀌면 이곳에 안내합니다.') WHERE kind='notice' AND published=0;
--> statement-breakpoint
UPDATE documents SET note='학생총회 소집 서명에 맞춰 개정' WHERE kind='privacy' AND version=4 AND published=0;
--> statement-breakpoint
UPDATE documents SET body=replace(body,'- 개인정보 보호책임자 또는 담당 부서: {{officer}}','- 개인정보 보호책임자: {{officer}}') WHERE kind='privacy' AND published=0;
