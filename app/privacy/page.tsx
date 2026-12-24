import { env } from 'cloudflare:workers'
import type { Metadata } from 'next'
import { fill, type Doc } from '@/lib/docs'
import { BRAND } from '@/lib/site'
import { getSettings } from '@/lib/state'
import { Document, effective } from '../document'
import { Ground } from '../ground'
import { Brand } from '../mark'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: `개인정보 처리방침 | ${BRAND}` }
export default async function Privacy({ searchParams }: { searchParams: Promise<{ v?: string }> }) {
  const { v } = await searchParams
  const [settings, rows] = await Promise.all([
    getSettings(env),
    env.DB.prepare(`SELECT version,body,note,published FROM documents WHERE kind='privacy' AND status='published' ORDER BY version DESC`).all<Doc>(),
  ])
  const doc = rows.results.find(d => String(d.version) === v) ?? rows.results[0]
  return <div className="night"><Ground /><header className="bar still"><Brand /><a className="share" href="/">처음으로</a></header><main className="paper policy">
    <h1>개인정보 처리방침</h1>
    <p>버전 {doc.version} · {effective(doc.published)}{doc !== rows.results[0] && ' · 이전 버전입니다'}</p>
    <Document body={fill(doc.body, env, settings)} level={2} />
    <h2>변경 이력</h2>
    <ul>{rows.results.map(d => <li key={d.version}><a href={'/privacy?v=' + d.version}>버전 {d.version}</a> · {effective(d.published)} · {d.note}</li>)}</ul>
  </main></div>
}
