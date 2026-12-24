/** 총회 장소. 대강당이 있는 선교70주년기념관의 중심 좌표(Overture Maps 2026-12-16 건물 자료, © OpenStreetMap contributors). */
const HALL = { lat: 37.643927, lon: 127.105538 }
/** 이 거리(m) 안에 있어야 투표할 수 있다. */
export const RADIUS = 1000
/** 오차가 이보다 크면(m) 1km 안인지 판단할 수 없어 받지 않는다. 휴대전화에서 ‘정확한 위치’를 끄면 오차가 몇 km로 나온다. */
const ROUGH = 500
export type Reading = { latitude: number; longitude: number; accuracy: number }

export function distance(lat: number, lon: number) {
  const rad = Math.PI / 180, a = Math.sin((lat - HALL.lat) * rad / 2) ** 2 + Math.cos(lat * rad) * Math.cos(HALL.lat * rad) * Math.sin((lon - HALL.lon) * rad / 2) ** 2
  return 12_742_000 * Math.asin(Math.sqrt(a))
}
const round = (n: number) => Math.abs(n * 1e4 - Math.round(n * 1e4)) < 1e-6
/** 손으로 적어 넣은 좌표처럼 소수 넷째 자리에서 끝나거나 오차가 1m 이하로 나오면 실제 측정값으로 보지 않는다. */
const odd = (r: Reading) => !(r.accuracy > 1) || (round(r.latitude) && round(r.longitude))

export const precise = (r: Reading) => r.accuracy <= ROUGH
/** 몇 초 동안 잰 위치를 함께 본다. 가짜 위치와 실제 위치가 번갈아 나오는 경우를 거르려고 하나라도 벗어나면 받지 않는다. 문제가 없으면 null. */
export function judge(readings: Reading[]) {
  const good = readings.filter(precise)
  if (!readings.length) return '위치를 찾지 못했습니다. 휴대전화의 위치 기능과 와이파이를 켜고 다시 눌러 주세요.'
  if (!good.length) return '위치가 정확하지 않습니다. 휴대전화 설정에서 이 브라우저의 ‘정확한 위치’를 켜고 다시 눌러 주세요.'
  if (good.some(odd)) return '실제 위치인지 확인할 수 없습니다. 위치를 바꾸는 앱을 끄고 다시 눌러 주세요.'
  if (good.some(r => !(distance(r.latitude, r.longitude) <= RADIUS))) return '선교70주년기념관에서 1km 안으로 확인되지 않습니다. 총회 현장에서 다시 눌러 주세요.'
  return null
}
