/** 투표권과 동의 여부를 이 브라우저에만 보관한다. 저장소를 막아 둔 브라우저에서도 화면은 열려야 하므로 실패를 넘긴다. */
const read = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const write = (k: string, v: string) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k) } catch { /* 복구 코드로 다시 들어올 수 있다. */ } }
export const getTicket = () => read('syu-ticket')
export const setTicket = (ticket: string) => write('syu-ticket', ticket)
/** 처리방침 버전이 그대로면 두 번째 의안부터는 동의를 다시 받지 않는다. */
export const getAgreed = () => Number(read('syu-agreed')) || 0
export const setAgreed = (privacy: number) => write('syu-agreed', String(privacy))
