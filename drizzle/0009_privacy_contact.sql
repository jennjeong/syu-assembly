-- 보호책임자 이름 대신 담당 부서 이름을 넣어도 문장이 맞도록 항목 이름을 바꾼다. 게시한 버전은 건드리지 않는다.
UPDATE documents SET body=replace(body,'- 개인정보 보호책임자: {{officer}}','- 개인정보 보호책임자 또는 담당 부서: {{officer}}') WHERE kind='privacy' AND published=0;
