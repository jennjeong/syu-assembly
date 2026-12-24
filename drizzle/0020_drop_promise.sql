-- 총회 전에 공개될지 알 수 없는 내용을 약속하는 문장을 뺀다. 아직 게시하지 않은 문서만 고친다.
UPDATE documents SET body=replace(body,' 세부 내용과 임시 운영 기준은 비대위가 총회 전에 공개합니다.','') WHERE kind='first' AND published=0;
--> statement-breakpoint
UPDATE documents SET body=replace(body,' 세부 내용은 총회 전에 공개합니다.','') WHERE kind='notice' AND published=0;
