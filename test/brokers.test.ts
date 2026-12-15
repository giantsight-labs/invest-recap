import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { PARSERS } from '../src/brokers/index.ts'
import type { Line } from '../src/schema.ts'
import { verify } from '../src/verify.ts'

// test/fixtures/<broker 소문자>-*.json을 모두 돈다. 새 증권사는 픽스처만 넣으면 이 테스트를 받는다.
const dir = new URL('./fixtures/', import.meta.url)
const fixtures = readdirSync(dir)
  .filter((f) => f.endsWith('.json'))
  .map((file) => ({
    file,
    broker: file.split('-')[0].toUpperCase(),
    pages: JSON.parse(readFileSync(new URL(file, dir), 'utf8')) as Line[][],
  }))

test('목록의 모든 증권사에 픽스처가 하나 이상 있다', () => {
  for (const p of PARSERS) assert.ok(fixtures.some((f) => f.broker === p.broker), `${p.broker} 픽스처 없음`)
})

for (const { file, broker, pages } of fixtures) {
  test(`${file}: 공통 확인`, () => {
    // 판별 조건이 다른 증권사 양식까지 잡지 않는다.
    const hits = PARSERS.filter((p) => p.is(pages)).map((p) => p.broker)
    assert.deepEqual(hits, [broker])

    const { trades } = PARSERS.find((p) => p.broker === broker)!.parse(pages, file)
    assert.ok(trades.length > 0)
    for (const t of trades) {
      if (t.side !== 'ETC') assert.equal(verify(t).status, 'PASS', `${t.id} 검산 실패`)
      assert.match(t.tradeDate, /^\d{4}-\d{2}-\d{2}$/, t.id)
      // 키움 원본은 계좌번호를 12**-**34-56처럼 숫자 6자리를 드러내 가리므로, 자릿수가 아니라 가림 문자로 확인한다.
      assert.match(t.accountMasked, /\*/, `${t.id} 계좌번호가 가려지지 않음`)
    }
    assert.equal(new Set(trades.map((t) => t.id)).size, trades.length, 'id 중복')
  })
}
