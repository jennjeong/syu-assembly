import { judge, precise, type Reading } from '@/lib/place'

const DENIED = '위치 권한이 꺼져 있습니다. 브라우저 설정에서 이 사이트의 위치를 ‘허용’으로 바꾸고 새로고침해 주세요. 카카오톡이나 인스타그램에서 열었다면 Safari나 Chrome에서 다시 열어 주세요.'
/** 위치를 바꾸는 확장 프로그램은 브라우저의 위치 함수를 제 것으로 바꿔 놓는다. */
const native = (geo: Geolocation) => !Object.hasOwn(geo, 'watchPosition') && Function.prototype.toString.call(geo.watchPosition).includes('[native code]')

/** 총회 현장에 있는지 휴대전화 안에서만 확인한다. 좌표는 서버로 보내지도 저장하지도 않는다. 현장이 아니면 이유를 담아 실패한다. */
export const locate = () => new Promise<void>((ok, no) => {
  const geo = navigator.geolocation, seen: Reading[] = []
  if (!geo) return no(new Error('이 브라우저에서는 위치를 확인할 수 없습니다. Safari나 Chrome에서 다시 열어 주세요.'))
  if (!native(geo)) return no(new Error('실제 위치인지 확인할 수 없습니다. 위치를 바꾸는 확장 프로그램을 끄고 새로고침해 주세요.'))
  let timer = 0, found = false
  const end = (why: string | null) => { clearTimeout(timer); geo.clearWatch(id); if (why) no(new Error(why)); else ok() }
  const wait = (ms: number) => { clearTimeout(timer); timer = window.setTimeout(() => end(judge(seen)), ms) }
  // 권한을 묻는 동안은 재지 않는다. 처음에는 오차가 크게 나올 수 있어 정확한 값을 기다렸다가 2.5초 더 잰다.
  const id = geo.watchPosition(({ coords: { latitude, longitude, accuracy } }) => {
    seen.push({ latitude, longitude, accuracy })
    if (found) return
    found = precise(seen.at(-1)!)
    if (found) wait(2500); else if (!timer) wait(12_000)
  }, e => {
    if (e.code === e.PERMISSION_DENIED) end(DENIED)
    else if (!timer) wait(e.code === e.TIMEOUT ? 0 : 6000)
  }, { enableHighAccuracy: true, maximumAge: 0, timeout: 15_000 })
})
