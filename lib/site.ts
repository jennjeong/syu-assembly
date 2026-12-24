/** 화면과 메타데이터에서 함께 쓰는 고정 정보. */
export const OPERATOR = '삼육대학교 제66대 총학생회 비상대책위원회 ‘청명’'
export const BRAND = '삼육대 학생총회 투표'

/** 비대위가 2026-12-25에 공지한 총회 일정과 기준. */
export const ASSEMBLY = { when: '12월 28일 15시', place: '선교70주년기념관 대강당', rule: '재학생 539명 이상이 출석해야 총회를 열 수 있고, 출석한 회원 과반수가 찬성하면 가결됩니다.' }

/** 학생총회 의안. 이름은 화면에, 값은 문서 종류와 DB에 쓴다. 화면에도 이 순서로 보인다. */
export const POLL = { first: '제1호 의안', ballot: '탄핵소추 규탄 안건' }
export type Poll = keyof typeof POLL
export const POLLS = Object.keys(POLL) as Poll[]

/** 투표 항목. 화면과 집계에서 모두 이 순서로 쓴다. */
export const CHOICE = { yes: '찬성', no: '반대', abstain: '기권' }
export type Choice = keyof typeof CHOICE
export type Tally = Record<Choice, number>
export const CHOICES = Object.keys(CHOICE) as Choice[]
export const sum = (t: Tally) => t.yes + t.no + t.abstain

/** 재학생 수(goal) 대비 투표율. 소수 첫째 자리에서 버린다. */
export const percent = (total: number, goal: number) => `${Math.floor(total * 1000 / goal) / 10}%`

/** 실시간 공개 때문에 생기는 한계를 화면마다 같은 말로 안내한다. */
export const LIVE_NOTE = '찬성, 반대, 기권 수는 표가 들어오는 즉시 모두에게 공개됩니다. 투표하는 순간을 옆에서 본 사람은 숫자 변화로 선택을 짐작할 수 있습니다.'
/** 첫 화면과 투표 화면 위쪽에 표시하는 주최 안내. */
export const HOST = '총학생회 비상대책위원회가 주최하는 공식 투표입니다.'
