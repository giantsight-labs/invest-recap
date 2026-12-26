// 오류 제보 접수 서버. 정적 파일은 Cloudflare가 바로 내보내고 /api/*만 여기로 온다 (wrangler.jsonc).
// 화면이 이미 가려서 보내지만, 받은 글자를 한 번 더 가리고 정해 둔 항목만 저장한다. 요청 내용과 IP는 기록하지 않는다.
import { MAX_BODY, MAX_TEXT } from '../src/bug.ts'
import { maskText } from '../src/mask.ts'

const KEEP_DAYS = 90 // Bug.tsx의 안내 문구와 같아야 한다

type Statement = { bind: (...v: unknown[]) => Statement; run: () => Promise<{ meta: { changes: number } }> }
export type Env = {
  DB: { prepare: (sql: string) => Statement }
  LIMIT: { limit: (o: { key: string }) => Promise<{ success: boolean }> }
}

const json = (status: number, body: object) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } })

const obj = (v: unknown) => (typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {})
const list = (v: unknown, max: number) => (Array.isArray(v) ? v.slice(0, max) : [])
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '')
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
const oneOf = (v: unknown, all: string[]) => all.find((a) => a === v) ?? ''

export function cleanReport(input: unknown) {
  const r = obj(input)
  return {
    note: str(r.note, MAX_TEXT),
    broker: str(r.broker, 20),
    build: str(r.build, 40),
    userAgent: str(r.userAgent, 300),
    facts: list(r.facts, 12).map((f) => str(f, 320)),
    files: list(r.files, 5).map((v) => {
      const f = obj(v)
      return {
        kind: oneOf(f.kind, ['unknown', 'crash', 'empty', 'partial', 'open']),
        broker: oneOf(f.broker, ['TOSS', 'KIWOOM', 'MERITZ']),
        text: str(f.text, 200),
        at: str(f.at, 300),
        pageCount: num(f.pageCount),
        pages: list(f.pages, 5).map((q) => {
          const p = obj(q)
          return {
            page: num(p.page),
            lines: list(p.lines, 5000).map((m) => {
              const l = obj(m)
              return { x: num(l.x), y: num(l.y), w: num(l.w), h: num(l.h), text: maskText(str(l.text, 1000)) }
            }),
          }
        }),
      }
    }),
  }
}

// 다 받기 전에 크기를 넘으면 그만 받는다. 넘으면 null.
async function readBody(req: Request): Promise<string | null> {
  const decoder = new TextDecoder()
  let size = 0
  let text = ''
  if (!req.body) return ''
  for await (const chunk of req.body as unknown as AsyncIterable<Uint8Array>) {
    size += chunk.byteLength
    if (size > MAX_BODY) return null
    text += decoder.decode(chunk, { stream: true })
  }
  return text + decoder.decode()
}

// 접수 번호를 알면 제보를 지울 수 있으므로 맞힐 수 없게 만든다. 헷갈리는 글자(0 O 1 I)는 뺀다. 32^12 = 60비트
const ABC = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
const newId = () => [...crypto.getRandomValues(new Uint8Array(12))].map((n) => ABC[n % 32]).join('').replace(/(.{4})(?=.)/g, '$1-')
export const ID = /^[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/

const now = () => Math.floor(Date.now() / 1000)

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(req.url)
    if (pathname !== '/api/report' && !pathname.startsWith('/api/report/')) return json(404, { error: 'not found' })
    const site = req.headers.get('Sec-Fetch-Site')
    if (site && site !== 'same-origin') return json(403, { error: 'forbidden' })
    const { success } = await env.LIMIT.limit({ key: req.headers.get('CF-Connecting-IP') ?? 'unknown' })
    if (!success) return json(429, { error: 'too many requests' })

    if (req.method === 'DELETE') {
      const id = pathname.slice('/api/report/'.length)
      if (!ID.test(id)) return json(404, { error: 'not found' })
      const { meta } = await env.DB.prepare('DELETE FROM reports WHERE id = ?').bind(id).run()
      return meta.changes ? json(200, { ok: true }) : json(404, { error: 'not found' })
    }

    if (req.method !== 'POST' || pathname !== '/api/report') return json(405, { error: 'method not allowed' })
    // 다른 사이트의 폼은 이 형식으로 보내지 못한다
    if (!req.headers.get('Content-Type')?.startsWith('application/json')) return json(415, { error: 'json only' })
    const text = await readBody(req)
    if (text === null) return json(413, { error: 'too large' })
    let input: unknown
    try {
      input = JSON.parse(text)
    } catch {
      return json(400, { error: 'bad json' })
    }
    const report = cleanReport(input)
    if (!report.note.trim() && !report.files.length) return json(400, { error: 'empty' })
    const f = report.files[0]
    const sig = f ? [f.kind, f.broker || report.broker || '?', f.at.split(' ').slice(0, 2).join(' ')].filter(Boolean).join(' / ') : 'note'
    const id = newId()
    await env.DB.prepare('INSERT INTO reports (id, created_at, sig, build, body) VALUES (?, ?, ?, ?, ?)')
      .bind(id, now(), sig, report.build, JSON.stringify(report))
      .run()
    return json(201, { id })
  },

  // 하루에 한 번 오래된 제보를 지운다
  async scheduled(_: unknown, env: Env): Promise<void> {
    await env.DB.prepare('DELETE FROM reports WHERE created_at < ?').bind(now() - KEEP_DAYS * 86400).run()
  },
}
