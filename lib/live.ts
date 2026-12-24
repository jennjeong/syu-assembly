import { DurableObject } from 'cloudflare:workers'
export type Tally = { yes: number; no: number }

/** 표가 들어올 때마다 새 합계를, 투표를 시작하거나 끝내면 다시 확인하라는 신호를 접속 중인 모든 화면에 바로 보낸다. 합계와 신호 말고는 아무것도 받거나 저장하지 않는다. */
export class Live extends DurableObject<Cloudflare.Env> {
  fetch() {
    const { 0: client, 1: server } = new WebSocketPair()
    this.ctx.acceptWebSocket(server) // 메시지가 없으면 잠들어 비용이 들지 않는다.
    return new Response(null, { status: 101, webSocket: client })
  }
  push(tally: Tally, changed = false) {
    const message = JSON.stringify(changed ? { ...tally, changed } : tally)
    for (const ws of this.ctx.getWebSockets()) try { ws.send(message) } catch { /* 끊긴 연결은 건너뛴다. */ }
  }
  webSocketMessage(ws: WebSocket) { ws.close(1008) } // 화면에서 보내는 메시지는 받지 않는다.
  webSocketClose(ws: WebSocket) { try { ws.close() } catch { /* 이미 닫힘 */ } }
}
export const live = (env: Cloudflare.Env) => env.LIVE.get(env.LIVE.idFromName('tally'), { locationHint: 'apac' })
