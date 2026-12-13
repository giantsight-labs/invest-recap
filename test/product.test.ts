import assert from 'node:assert/strict'
import { test } from 'node:test'
import { productOf } from '../src/product.ts'

test('이름 규칙으로 ETF와 배수를 가린다', () => {
  const cases: [string[], ReturnType<typeof productOf>][] = [
    [['가상 반도체 3배 레버리지 ETF'], { etf: true, leverage: 3 }],
    [['가상 나스닥100 2X ETF'], { etf: true, leverage: 2 }],
    [['가상 인버스 2X'], { etf: true, leverage: 2 }],
    [['가상 나스닥100(합성) 커버드콜 ETF'], { etf: true }],
    [['가상 인버스 ETF'], { etf: true }],
    [['가상전자'], { etf: false }],
    [['VIRTUAL 12X FUND'], { etf: false }],
    [['가상 반도체', '가상 반도체 3배 레버리지 ETF'], { etf: true, leverage: 3 }], // 한 종목의 두 이름
  ]
  for (const [names, want] of cases) assert.deepEqual(productOf(names), want, names.join(' / '))
})

test('보정 목록이 이름 규칙보다 먼저다', () => {
  assert.deepEqual(productOf(['가상전자'], 'US00000A1011', { US00000A1011: { etf: true } }), { etf: true })
  assert.deepEqual(productOf(['가상전자'], 'OTHER', { US00000A1011: { etf: true } }), { etf: false })
})
