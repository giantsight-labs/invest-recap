import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildReport } from '../src/report.ts'
import type { Trade } from '../src/schema.ts'
import { normalize, stockKeys } from '../src/stock.ts'
import { avgCost, buildTotals, SUMS } from '../src/totals.ts'

let n = 0
// 가상 거래. 단가 = 정산금액 ÷ 수량이라 검산을 통과한다. 기본은 토스(ISIN 있음).
const t = (date: string, side: Trade['side'], qty: number, net: number, extra: Partial<Trade> = {}): Trade => ({
  id: `t#${n++}`,
  tradeDate: `2026-${date}`,
  broker: 'TOSS',
  accountMasked: 'T',
  ticker: 'US0000000001',
  name: '가상전자',
  side,
  qty,
  price: qty ? net / qty : 0,
  currency: 'USD',
  grossAmount: net,
  fee: 0,
  tax: 0,
  netAmount: net,
  source: { file: 't', page: 1, row: n },
  ...extra,
})
// 키움: ISIN과 잔고가 없고, 이름 표기가 조금 다르다.
const k = (date: string, side: Trade['side'], qty: number, net: number, extra: Partial<Trade> = {}) =>
  t(date, side, qty, net, { broker: 'KIWOOM', accountMasked: 'K', ticker: undefined, name: '가상 전자', ...extra })

test('이름 정규화와 통합 종목 키', () => {
  assert.equal(normalize(' 가상 전자(ADR) '), normalize('가상전자ＡＤＲ'))
  const toss = t('01-02', 'BUY', 1, 10)
  const kiwoom = k('01-03', 'BUY', 1, 10)
  const other = k('01-03', 'BUY', 1, 10, { name: '가상전자우' })
  const krw = k('01-03', 'BUY', 1, 10, { currency: 'KRW' })
  const key = stockKeys([toss, kiwoom, other, krw])
  assert.equal(key(kiwoom), 'US0000000001')
  assert.equal(key(other), '가상전자우:USD') // 비슷한 이름은 묶지 않는다
  assert.equal(key(krw), '가상전자:KRW') // 통화가 다르면 묶지 않는다
  assert.equal(stockKeys([kiwoom])(kiwoom), '가상전자:USD') // ISIN이 없어도 키움끼리는 묶인다
})

test('토스와 키움의 같은 종목을 하나로 합친다', () => {
  const files = [
    [
      t('01-02', 'BUY', 10, 1000, { balanceQty: 10, fee: 1, price: 99.9, grossAmount: 999 }),
      t('02-02', 'SELL', 4, 480, { balanceQty: 6, tax: 0.5, price: 120.125, grossAmount: 480.5 }),
    ],
    [
      k('01-05', 'BUY', 2, 220),
      k('03-01', 'SELL', 3, 330), // 1주는 조회 기간 전에 산 주식 → 원가를 모르는 매도
      k('03-05', 'DIVIDEND', 0, 1.5),
      k('03-06', 'ETC', 0, 0),
      k('01-05', 'BUY', 1, 50, { name: '다른주식' }),
    ],
  ]
  const { stocks, byCurrency } = buildTotals(files)
  assert.deepEqual(stocks.map((s) => s.name), ['가상전자', '다른주식']) // 산 금액이 큰 순, ISIN 쪽 이름
  const [s] = stocks
  assert.deepEqual(s.brokers, ['TOSS', 'KIWOOM'])
  assert.deepEqual([s.buyQty, s.buyAmount, s.sellQty, s.sellAmount], [12, 1220, 7, 810])
  assert.deepEqual([s.fee, s.tax, s.dividends], [1, 0.5, 1.5])
  assert.equal(s.realized, 480 - 400) // 토스 매도만 원가를 안다
  assert.equal(s.unknownSells, 1)
  assert.equal(s.heldQty, 6) // 토스 6 + 키움 max(0, 2 − 3)
  assert.equal(avgCost(s), 100)
  assert.equal(s.mismatch, false)
  assert.deepEqual(s.accounts.map((a) => [a.broker, a.heldQty]), [['TOSS', 6], ['KIWOOM', 0]])

  // 합계끼리 일치: 증권사별 → 종목별 → 전체
  for (const key of SUMS) {
    const fromAccounts = stocks.flatMap((x) => x.accounts).reduce((a, x) => a + x[key], 0)
    const fromStocks = stocks.reduce((a, x) => a + x[key], 0)
    assert.equal(fromStocks, fromAccounts, key)
    assert.equal(byCurrency[0][key], fromStocks, key)
  }
  // 거래 목록과 일치
  const deals = files.flat()
  const net = (side: Trade['side']) => deals.filter((x) => x.side === side).reduce((a, x) => a + x.netAmount, 0)
  assert.deepEqual([byCurrency[0].buyAmount, byCurrency[0].sellAmount, byCurrency[0].dividends], [net('BUY'), net('SELL'), net('DIVIDEND')])
})

test('통화가 다르면 따로 합친다', () => {
  const { stocks, byCurrency } = buildTotals([[k('01-02', 'BUY', 1, 10), k('01-02', 'BUY', 1, 13000, { currency: 'KRW' })]])
  assert.equal(stocks.length, 2)
  assert.deepEqual(byCurrency.map((c) => [c.currency, c.buyAmount]), [['USD', 10], ['KRW', 13000]])
})

test('잔고 불일치와 원가를 모르는 남은 주식', () => {
  const { stocks } = buildTotals([
    [
      t('01-02', 'BUY', 5, 500, { balanceQty: 8 }), // 기초 보유 3주, 원가 모름
      t('01-03', 'BUY', 5, 500, { balanceQty: 20 }), // 13이어야 한다
    ],
  ])
  assert.equal(stocks[0].mismatch, true)
  assert.equal(stocks[0].heldQty, 20)
  assert.equal(avgCost(stocks[0]), undefined)
})

test('보고서도 통합 종목 키로 센다', () => {
  const r = buildReport([[t('01-02', 'BUY', 1, 10, { balanceQty: 1 })], [k('01-03', 'BUY', 1, 10)]])!
  assert.equal(r.metrics.tickers, 1)
  assert.equal(r.metrics.top3Share, 1)
})

test('기간을 주면 그 전 거래는 원가와 남은 수량에만 쓴다', () => {
  const files = [
    [
      t('01-02', 'BUY', 10, 1000, { tradeDate: '2025-06-01', balanceQty: 10 }),
      t('01-03', 'DIVIDEND', 0, 5, { tradeDate: '2025-07-01' }),
      t('02-02', 'SELL', 4, 480, { balanceQty: 6 }),
      t('01-05', 'BUY', 1, 50, { tradeDate: '2025-06-01', name: '다른주식', ticker: 'US0000000002', balanceQty: 1 }),
      t('01-06', 'SELL', 1, 60, { tradeDate: '2025-08-01', name: '다른주식', ticker: 'US0000000002', balanceQty: 0 }),
    ],
  ]
  const { stocks } = buildTotals(files, '2026-01-01')
  assert.deepEqual(stocks.map((s) => s.name), ['가상전자']) // 2025년에 다 판 종목은 빠진다
  const [s] = stocks
  assert.equal(s.buyQty, 0) // 2025년 매수는 합계에 넣지 않고
  assert.equal(s.dividends, 0)
  assert.equal(s.sellAmount, 480)
  assert.equal(s.realized, 80) // 원가는 2025년 매수로 계산한다
  assert.equal(s.unknownSells, 0)
  assert.equal(s.heldQty, 6)
  assert.equal(avgCost(s), 100)
})

test('잔고를 주지 않는 키움도 기간 전에 산 주식을 남은 수량에 넣는다', () => {
  const old = { tradeDate: '2025-06-01' }
  const { stocks } = buildTotals(
    [
      [
        k('', 'BUY', 10, 1000, old),
        k('02-01', 'SELL', 4, 480),
        k('', 'BUY', 3, 300, { ...old, name: '그대로 든 주식' }),
        k('01-05', 'SELL', 10, 900, { name: '산 기록 없는 주식' }),
        k('02-01', 'BUY', 5, 600, { name: '산 기록 없는 주식' }),
      ],
    ],
    '2026-01-01',
  )
  const held = Object.fromEntries(stocks.map((s) => [s.name, [s.heldQty, avgCost(s)]]))
  assert.deepEqual(held, { '가상 전자': [6, 100], '그대로 든 주식': [3, 100], '산 기록 없는 주식': [5, 120] })
})

test('끝 날짜 뒤의 거래는 합계와 남은 수량에 넣지 않는다', () => {
  const files = [[t('02-01', 'BUY', 10, 1000, { balanceQty: 10 }), t('', 'SELL', 10, 1500, { tradeDate: '2027-01-05', balanceQty: 0 })]]
  const [s] = buildTotals(files, '2026-01-01', '2026-12-31').stocks
  assert.deepEqual([s.sellQty, s.realized, s.heldQty], [0, 0, 10])
})

test('액면분할·입출고가 있던 키움 종목은 수량 불일치로 표시한다', () => {
  const [s] = buildTotals([[k('01-02', 'BUY', 100, 100), k('02-01', 'ETC', 10, 0, { moved: true }), k('03-01', 'SELL', 10, 100)]]).stocks
  assert.deepEqual([s.mismatch, s.realized, avgCost(s)], [true, 0, undefined])
})
