import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { test } from 'node:test'
import * as entry from '../server/index.ts'
import server, { cleanReport, type Env, ID } from '../server/index.ts'
import { buildBug, MAX_BODY, MAX_DAILY, readPages, type Outcome } from '../src/bug.ts'
import type { Trade } from '../src/schema.ts'

function fake(success = true) {
  const calls: { sql: string; args: unknown[] }[] = []
  const env: Env = {
    LIMIT: { limit: async () => ({ success }) },
    DB: {
      prepare(sql) {
        const call = { sql, args: [] as unknown[] }
        const st = {
          bind: (...v: unknown[]) => ((call.args = v), st),
          run: async () => (calls.push(call), { meta: { changes: 1 } }),
        }
        return st
      },
    },
  }
  return { env, calls }
}
const post = (body: string, headers: Record<string, string> = {}) =>
  new Request('https://x.test/api/report', { method: 'POST', body, headers: { 'Content-Type': 'application/json', ...headers } })

test('제보를 저장하고 접수 번호를 준다. 가리지 않은 글자와 모르는 항목은 저장하지 않는다', async () => {
  const { env, calls } = fake()
  const files = [{ kind: 'unknown', name: '비밀.pdf', pageCount: 1, pages: [{ page: 1, lines: [{ x: 1, y: 2, w: 3, h: 4, text: '홍길동 123' }] }] }]
  const res = await server.fetch(post(JSON.stringify({ note: '안 돼요', broker: 'KB증권', files, extra: '비밀' })), env)
  assert.equal(res.status, 201)
  const { id } = (await res.json()) as { id: string }
  assert.match(id, ID)
  assert.equal(calls[0].args[0], id)
  assert.equal(calls[0].args[2], 'unknown / KB증권')
  assert.match(String(calls[0].args[4]), /○○○ 999/)
  assert.doesNotMatch(String(calls[0].args[4]), /홍길동|123|비밀/)
})

test('잘못된 요청은 저장하지 않는다', async () => {
  const cases: [Request, number, boolean?][] = [
    [post('{'), 400],
    [post('null'), 400],
    [post('{}'), 400],
    [post('{"note":"a"}', { 'Content-Type': 'text/plain' }), 415],
    [post('{"note":"a"}', { 'Sec-Fetch-Site': 'cross-site' }), 403],
    [post(`{"note":"${'a'.repeat(MAX_BODY)}"}`), 413],
    [post('{"note":"a"}'), 429, false],
    [new Request('https://x.test/api/report'), 405],
    [new Request('https://x.test/other'), 404],
    [new Request('https://x.test/api/report/x', { method: 'DELETE' }), 404],
  ]
  for (const [req, status, ok] of cases) {
    const { env, calls } = fake(ok)
    assert.equal((await server.fetch(req, env)).status, status)
    assert.equal(calls.length, 0)
  }
})

test('접수 번호로 지우고, 90일 지난 제보를 지운다', async () => {
  const { env, calls } = fake()
  const res = await server.fetch(new Request('https://x.test/api/report/ABCD-EFGH-2345', { method: 'DELETE' }), env)
  assert.equal(res.status, 200)
  await server.scheduled(null, env)
  assert.deepEqual(calls[0].args, ['ABCD-EFGH-2345'])
  assert.ok(Math.abs(Number(calls[1].args[0]) - (Date.now() / 1000 - 90 * 86400)) < 5)
})

test('24시간 동안 정해진 건수까지만 받고, 넘으면 저장하지 않는다', async () => {
  const db = new DatabaseSync(':memory:')
  db.exec(readFileSync(new URL('../migrations/0001_reports.sql', import.meta.url), 'utf8'))
  const env: Env = {
    LIMIT: { limit: async () => ({ success: true }) },
    DB: {
      prepare(sql) {
        let args: SQLInputValue[] = []
        const st = {
          bind: (...v: unknown[]) => ((args = v as SQLInputValue[]), st),
          run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
        }
        return st
      },
    },
  }
  const count = () => db.prepare('SELECT COUNT(*) AS n FROM reports').get()!.n
  const add = db.prepare("INSERT INTO reports VALUES (?, ?, 'note', 'b', '{}')")
  const now = Math.floor(Date.now() / 1000)
  for (let i = 0; i < MAX_DAILY - 1; i++) add.run(`new${i}`, now - 60)
  for (let i = 0; i < 5; i++) add.run(`old${i}`, now - 86400 * (i + 2)) // 어제보다 앞선 것은 세지 않는다
  assert.equal((await server.fetch(post('{"note":"a"}'), env)).status, 201)
  assert.equal((await server.fetch(post('{"note":"a"}'), env)).status, 429)
  assert.equal(count(), MAX_DAILY + 5)
  db.prepare('UPDATE reports SET created_at = ?').run(now - 91 * 86400)
  assert.equal((await server.fetch(post('{"note":"a"}'), env)).status, 201)
  await server.scheduled(null, env)
  assert.equal(count(), 1)
})

test('화면이 만든 진단 문구와 코드 위치는 그대로 두고, 형식이 다르면 가린다', () => {
  const trade = { tradeDate: '2025-03-04', broker: 'MERITZ', side: 'BUY', qty: 3, price: 10, grossAmount: 30, fee: 0, tax: 0, netAmount: 77.77, source: { page: 1 } } as Trade
  const result = { kind: 'pdf' as const, pages: [] }
  const crash = (e: unknown) => readPages([[]], 'a.pdf', [{ broker: 'TOSS', is: () => true, parse: () => { throw e } }])
  const items: Outcome[] = [
    { result, parsed: { trades: [trade], unparsed: [{ page: 3, lines: [] }] } },
    { result, parsed: { trades: [], unparsed: [{ page: 3, lines: [] }] } },
    { result, ...crash(new TypeError('x')) },
    { result, ...crash('문자열') },
    { result, parsed: null },
    { result: { kind: 'error', message: '프로그램을 불러오지 못했어요' } },
    ...Array.from({ length: 6 }, (): Outcome => ({ result: { kind: 'error', message: 'x' } })),
  ]
  const ua = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/143.0.0.0'
  for (const part of [items.slice(0, 5), items.slice(5), items]) {
    const sent = JSON.parse(JSON.stringify(buildBug(part, true, ua, 'b1')))
    const kept = cleanReport(sent)
    assert.deepEqual(kept.facts, sent.facts)
    assert.deepEqual(kept.files.map((f) => [f.text, f.at]), sent.files.map((f: { text: string; at?: string }) => [f.text, f.at ?? '']))
  }
  for (const at of ['TypeError toss.ts:12:3', 'RangeError worker-DVdN_514.js:1:20345 toss.ts?t=17:3:4'])
    assert.equal(cleanReport({ files: [{ at }] }).files[0].at, at)

  const bad = '홍길동 123-45'
  const r = cleanReport({ userAgent: ua, facts: [bad, `모르는 양식 ${bad}`, `브라우저: ${bad}`], files: [{ text: `모르는 양식\n${bad}`, at: `TypeError toss.ts:12:3 ${bad}` }] })
  assert.doesNotMatch(JSON.stringify([r.facts, r.files]), /홍길동|[1-8]/)
})

test('Worker 진입 파일은 숫자나 글자를 내보내지 않는다 (서버가 시작되지 않는다)', () => {
  for (const [name, v] of Object.entries(entry)) assert.match(typeof v, /^(function|object)$/, name)
})

test('정해진 형식이 아닌 증권사·버전·코드 위치는 그대로 저장하지 않고, 부풀어 오르는 요청은 받지 않는다', async () => {
  const r = cleanReport({ broker: '홍길동', build: '홍길동 123', files: [{ at: 'HongGildongError 123-45-678901.js:1:1' }] })
  assert.doesNotMatch(JSON.stringify(r), /홍길동|Gildong|123/)
  assert.equal(cleanReport({ broker: 'KB증권' }).broker, 'KB증권')
  const { env, calls } = fake()
  const page = { page: 1, lines: Array(5000).fill(0) }
  const files = Array(5).fill({ kind: 'unknown', pages: Array(5).fill(page) })
  const body = JSON.stringify({ files })
  assert.equal((await server.fetch(post(body), env)).status, 413)
  assert.equal(calls.length, 0)
})
