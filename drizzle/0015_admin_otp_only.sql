-- 관리자 로그인이 인증 앱 번호만 쓰도록 바뀌어 처리방침의 안전조치 문구를 사실에 맞춘다. 게시한 버전은 건드리지 않는다.
UPDATE documents SET body=replace(body,'- 관리자 계정 분리, 2단계 인증, 접속 기록 보관','- 관리자 화면 분리, 인증 앱의 일회용 번호로 로그인, 시도 횟수 제한, 접속 기록 보관') WHERE kind='privacy' AND version=5 AND published=0;
