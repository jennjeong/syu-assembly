import handler from 'vinext/server/fetch-handler'
import { cleanup } from '../lib/cleanup'
import { live } from '../lib/live'
import { gateOk } from '../lib/ticket'
export { Live } from '../lib/live'

const LOCAL = new Set(['localhost', '127.0.0.1'])

function csp(nonce: string, host: string) {
  return [
    `default-src 'none'`, `script-src 'self' 'nonce-${nonce}'`, `style-src 'self' 'nonce-${nonce}'`, `img-src 'self' data:`,
    `font-src 'self'`, `connect-src 'self' wss://${host}`, `manifest-src 'self'`, `form-action 'self'`, `base-uri 'none'`, `frame-ancestors 'none'`,
  ].join('; ')
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url)
    if (url.protocol === 'http:' && !LOCAL.has(url.hostname)) {
      url.protocol = 'https:'
      return Response.redirect(url.href, 301)
    }
    // 예전 주소로 들어오면 새 주소로 보낸다. 새 주소가 열린 뒤에만 SITE_HOST를 설정한다.
    if (env.SITE_HOST && url.hostname !== env.SITE_HOST && !LOCAL.has(url.hostname) && (request.method === 'GET' || request.method === 'HEAD') && !url.pathname.endsWith('/live')) {
      url.hostname = env.SITE_HOST
      return Response.redirect(url.href, 302)
    }
    // 사용하지 않는 이미지 변환 엔드포인트는 열어 두지 않는다.
    if (/^\/_(next|vinext)\/image/.test(url.pathname)) return new Response(null, { status: 404 })

    // 실시간 합계. 다른 사이트에서 연결하지 못하게 출처를 확인한다.
    if (url.pathname === '/api/live' || url.pathname === '/api/gate/live') {
      if (request.headers.get('Upgrade') !== 'websocket' || request.headers.get('Origin') !== url.origin) return new Response(null, { status: 403 })
      const gate = url.pathname === '/api/gate/live'
      if (gate && !await gateOk(request, env)) return new Response(null, { status: 401 })
      return live(env, gate ? 'gate' : 'tally').fetch('https://live/', { headers: { Upgrade: 'websocket' } }) // 접속 IP와 쿠키는 넘기지 않는다.
    }

    // 점검 모드: 백업을 복원하는 동안 모든 변경을 막는다(docs/OPERATIONS.md).
    if (env.MAINTENANCE === 'true' && request.method !== 'GET' && request.method !== 'HEAD')
      return Response.json({ error: '점검 중입니다. 잠시 후 다시 시도해 주세요.' }, { status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '600' } })

    const nonce = btoa(crypto.randomUUID()), policy = csp(nonce, url.host)
    const headers = new Headers(request.headers)
    if (!import.meta.env.DEV) headers.set('Content-Security-Policy', policy)
    let response: Response
    try {
      response = await handler.fetch(new Request(request, { headers }), env, ctx)
    } catch (error) {
      // 메시지에는 입력값이 섞일 수 있어 오류 종류만 남긴다.
      console.error('request failed', url.pathname, error instanceof Error ? error.name : 'unknown')
      response = Response.json({ error: '일시적인 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.' }, { status: 500 })
    }
    response = new Response(response.body, response)
    const set = (k: string, v: string) => response.headers.set(k, v)
    if (!import.meta.env.DEV) set('Content-Security-Policy', policy)
    set('Strict-Transport-Security', 'max-age=31536000')
    set('X-Content-Type-Options', 'nosniff')
    set('X-Frame-Options', 'DENY')
    set('Referrer-Policy', 'no-referrer')
    set('Permissions-Policy', `camera=(), microphone=(), geolocation=(${url.pathname === '/vote' ? 'self' : ''}), payment=()`)
    set('Cross-Origin-Opener-Policy', 'same-origin')
    set('Cross-Origin-Resource-Policy', 'same-origin')
    // no-transform: Cloudflare가 방문 분석 스크립트를 페이지에 끼워 넣지 못하게 한다(처리방침 8항).
    set('Cache-Control', 'private, no-store, no-transform')
    if (env.COLLECTION_ENABLED !== 'true' || /^\/(admin|screen|gate|join)/.test(url.pathname)) set('X-Robots-Tag', 'noindex, nofollow')
    return response
  },
  async scheduled(controller, env) {
    await cleanup(env, controller.scheduledTime)
  },
} satisfies ExportedHandler<Cloudflare.Env>
