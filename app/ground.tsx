'use client'
import { useEffect, useRef } from 'react'

/** 남색 천 위로 빛이 천천히 흐르는 배경. 타원마다 [x, y, 가로 반지름, 세로 반지름, 색(0 천, 1 옅은 빛, 2 빛), 투명도, 번짐]을 디자인 픽셀로 적는다. */
type Spot = [number, number, number, number, 0 | 1 | 2, number, number]
const PHONE: Spot[] = [[392,125,30,90,1,1,27.5], [44,384.5,79,72.5,1,1,27], [412,480,39,78,2,1,22], [113.5,734.5,31.5,52.5,1,1,16], [194.5,397.5,44.5,70.5,0,1,21.5], [306,447.5,83,105.5,0,1,28.5], [378.5,545,59.5,129,1,1,27], [57.5,396.5,94.5,140.5,0,1,28.5], [75.5,257,79.5,130,2,1,22.5], [157,755,82,100,2,1,26.5], [72,678,83,68,1,1,15.5], [117.5,391.5,30.5,74.5,1,1,19], [144.5,400,33.5,111,0,1,23.5], [66,219.5,59,109.5,0,1,15], [358.5,531,94.5,101,2,1,18], [439.5,896.5,94.5,140.5,0,1,17], [69.5,867,46.5,77,1,1,21.5], [301,773.5,85,121.5,1,1,25.5], [259.5,310,90.5,148,1,1,14.5], [45,849,48,133,1,1,20.5], [168,788.5,63,98.5,1,1,18], [309.5,573,58.5,71,1,1,28.5], [161.5,29,47.5,51,1,1,22], [342.5,938,48.5,62,1,1,20.5], [185.5,936,79.5,145,0,1,22.5], [49,996.5,57,111.5,0,1,16.5], [195.5,797,81.5,105,2,0.25,24], [195.5,876,227.5,190,2,0.2,36]]
const WIDE: Spot[] = [[1447,132.8,110.2,180,1,1,68.5], [161.3,410,291.3,144.6,1,1,67.2], [1522.9,511.9,144.3,155.5,2,1,55.3], [419.6,783.2,116.4,105.2,1,1,39.4], [717.8,423.7,164.9,140.9,0,1,53.4], [1130,477,307.1,211.3,0,1,70.8], [1398.1,581.6,220.2,258,1,1,67.8], [212.8,422.8,348.1,281,0,1,71.8], [278.1,274,293.3,259.5,2,1,56.1], [578.1,804.7,302.4,200,2,1,66.4], [265.1,722.5,307.3,136.4,1,1,39], [433,417.7,112.1,148.7,1,1,46.9], [534.9,426.4,123.6,221.8,0,1,58.9], [244.2,234.2,217.1,219,0,1,37.7], [1324.4,566,349.2,201.9,2,1,45.4], [1624.3,964.6,348.8,281.4,0,1,42.7], [258.2,928,171.8,154.1,1,1,54.2], [1111.2,825.3,314.6,243,1,1,63.8], [956.9,330.6,334.9,295.7,1,1,35.8], [164.5,906.7,178.1,265.8,1,1,50.9], [619.4,840.4,232.3,197.3,1,1,45.3], [1143.2,610.8,216.3,141.6,1,1,71.6], [596.2,30.9,175.1,102.5,1,1,55], [1264.8,1016.5,178.8,123.8,1,1,51.7], [684.8,1013.4,293.1,289.8,0,1,55.9], [181.5,1089.1,209.9,222.6,0,1,41], [720,850,300,210,2,0.25,60], [720,940,840,380,2,0.2,90]]
const COLOURS = [[19, 28, 46], [28, 39, 64], [52, 64, 90]].flat().map(v => v / 255)
const FRAME = 1000 / 30, SPEED = 3, REACH = 1.5
const VERT = 'attribute vec2 aPos; void main() { gl_Position = vec4(aPos, 0.0, 1.0); }'
const FRAG = `
precision highp float;
uniform vec2 uRes;
uniform float uScale;
uniform vec3 uColour[3];
uniform vec4 uGeo[28];   // centre x, centre y, rx, ry
uniform vec4 uLook[28];  // sigma, rotation (rad), alpha, colour index
uniform int uCount;

void main() {
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uScale;
  vec3 col = uColour[0];
  for (int i = 0; i < 28; i++) {
    if (i >= uCount) break;
    vec4 g = uGeo[i];
    vec4 l = uLook[i];
    if (l.z <= 0.001) continue;
    vec2 q = p - g.xy;
    float c = cos(l.y);
    float s = sin(l.y);
    q = vec2(c * q.x + s * q.y, -s * q.x + c * q.y);
    float len = length(q);
    float dn = length(q / g.zw);
    float edge = dn > 0.0001 ? len - len / dn : -min(g.z, g.w);
    float cover = 1.0 / (1.0 + exp(clamp(1.702 * edge / max(l.x, 0.5), -30.0, 30.0)));
    vec3 tint = l.w < 0.5 ? uColour[0] : (l.w < 1.5 ? uColour[1] : uColour[2]);
    col = mix(col, tint, cover * l.z);
  }
  float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  col += (n - 0.5) / 255.0;
  gl_FragColor = vec4(col, 1.0);
}
`
const hash = (i: number, k: number) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x) }

function draw(canvas: HTMLCanvasElement) {
  // 소프트웨어로만 그리는 기기에서는 켜지 않고 night.css의 멈춘 배경을 그대로 둔다.
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, powerPreference: 'low-power', failIfMajorPerformanceCaveat: true })
  if (!gl) return () => {}
  const program = gl.createProgram()
  for (const [type, source] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
    const shader = gl.createShader(type)!
    gl.shaderSource(shader, source); gl.compileShader(shader); gl.attachShader(program, shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return () => {}
  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const pos = gl.getAttribLocation(program, 'aPos'), at = (name: string) => gl.getUniformLocation(program, name)
  gl.enableVertexAttribArray(pos); gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0)
  gl.uniform3fv(at('uColour'), COLOURS)
  const uRes = at('uRes'), uScale = at('uScale'), uGeo = at('uGeo'), uLook = at('uLook'), uCount = at('uCount')

  const lite = !matchMedia('(hover: hover) and (pointer: fine)').matches, detail = lite ? 0.3 : 0.4, slow = lite ? 1.4 : 1
  let w = 0, h = 0, raf = 0, last = 0, flow = 0, scroll = scrollY, speed = 0
  const resize = () => {
    w = canvas.clientWidth; h = canvas.clientHeight
    canvas.width = Math.max(1, Math.round(w * detail)); canvas.height = Math.max(1, Math.round(h * detail))
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.uniform2f(uRes, canvas.width, canvas.height); gl.uniform1f(uScale, detail)
  }
  const watch = new ResizeObserver(resize)
  watch.observe(canvas); resize()
  const geo = new Float32Array(112), look = new Float32Array(112)
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame)
    if (now - last < FRAME) return
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0
    last = now
    // 스크롤한 거리가 아니라 빠르기만큼 빛이 조금 더 빨리 흐른다.
    speed += ((dt ? Math.abs(scrollY - scroll) / dt : 0) - speed) * (1 - Math.exp(-6 * dt)); scroll = scrollY
    flow += dt * (1 + speed * 0.0025) * SPEED
    const phone = innerWidth <= 768, spots = phone ? PHONE : WIDE, unit = w / (phone ? 390 : 1440), high = h / (phone ? 844 : 900)
    const wave = (period: number, shift: number) => Math.sin(flow / (period * slow) * Math.PI * 2 + shift), breath = 0.5 - 0.5 * Math.cos(now / (lite ? 6000 : 4000) * Math.PI)
    spots.forEach(([x, y, rx, ry, colour, alpha, blur], i) => {
      const a = hash(i, 1), b = hash(i, 2), c = hash(i, 3), r = Math.min(rx, ry), glow = alpha < 1
      const px = 16 + 14 * a, size = (1 + 0.09 * REACH * wave(13 + 8 * c, b * 6.283)) * (glow ? 1 + 0.06 * breath : 1), reach = (0.34 * r + 24) * REACH * unit
      geo.set([x * unit + (wave(px, c * 6.283) + 0.35 * wave(px * 2, b * 3.1)) * reach, y * high + wave((19 + 11 * b) / 1.2, a * 6.283) * (0.28 * r + 20) * REACH * unit, rx * unit * size, ry * unit * size], i * 4)
      look.set([blur * unit, 0.12 * wave(21 + 9 * b, a * 6.283), glow ? alpha * (1 + 0.3 * breath) : alpha, colour], i * 4)
    })
    gl.uniform4fv(uGeo, geo); gl.uniform4fv(uLook, look); gl.uniform1i(uCount, spots.length)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    canvas.dataset.on = ''
  }
  raf = requestAnimationFrame(frame)
  const lost = () => { cancelAnimationFrame(raf); delete canvas.dataset.on }
  canvas.addEventListener('webglcontextlost', lost)
  return () => { cancelAnimationFrame(raf); watch.disconnect(); canvas.removeEventListener('webglcontextlost', lost) }
}

export function Ground() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => matchMedia('(prefers-reduced-motion: reduce)').matches ? undefined : draw(ref.current!), [])
  return <div className="ground" aria-hidden="true"><canvas ref={ref} /></div>
}
