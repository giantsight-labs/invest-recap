import assert from 'node:assert/strict'
import { test } from 'node:test'
import server, { type Env, ID } from '../server/index.ts'
import { MAX_BODY } from '../src/bug.ts'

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
