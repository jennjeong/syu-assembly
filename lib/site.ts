/** 화면과 메타데이터에서 함께 쓰는 고정 정보. */
export const OPERATOR = '삼육대학교 제66대 총학생회 비상대책위원회 ‘청명’'
export const BRAND = '삼육대 학생총회 서명'

/** 목표 대비 달성률. 소수 첫째 자리에서 버려, 목표를 채우기 전에 100%로 보이지 않게 한다. */
export const percent = (total: number, goal: number) => `${Math.floor(total * 1000 / goal) / 10}%`
