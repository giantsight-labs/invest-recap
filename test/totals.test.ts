import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildReport } from '../src/report.ts'
import type { Trade } from '../src/schema.ts'
import { normalize, stockKeys, type Tickers, unify } from '../src/stock.ts'
import { TICKERS } from '../src/tickers.ts'
import { avgCost, buildTotals, loose, SUMS } from '../src/totals.ts'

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

// 종목 기준표의 모양: ISIN 또는 정규화한 종목명 → 티커 (scripts/tickers.py)
const TABLE: Tickers = { US0378331005: 'AAPL', 애플: 'AAPL', APPLEINC: 'AAPL', US0846707026: 'BRK.B', US02079K3059: 'GOOGL' }
const m = (name: string, ticker: string, extra: Partial<Trade> = {}) => t('01-04', 'BUY', 1, 10, { broker: 'MERITZ', accountMasked: 'M', name, ticker, ...extra })
const keysOf = (trades: Trade[], table = TABLE) => trades.map(stockKeys(trades, table))

test('기준표가 있으면 이름이 달라도 식별자로 합친다', () => {
  const toss = t('01-02', 'BUY', 1, 10, { name: '애플', ticker: 'US0378331005' })
  // 토스 ISIN, 메리츠 영문 서류의 티커, 키움의 다른 표기
  assert.deepEqual(keysOf([toss, m('APPLE INC', 'AAPL'), k('01-03', 'BUY', 1, 10, { name: 'Apple Inc' })]), ['AAPL', 'AAPL', 'AAPL'])
  // 토스 없이 키움과 메리츠만 올려도 같다
  assert.deepEqual(keysOf([k('01-03', 'BUY', 1, 10, { name: '애플' }), m('APPLE INC', 'AAPL')]), ['AAPL', 'AAPL'])
  // 티커 표기가 달라도 같다
  assert.deepEqual(keysOf([t('01-02', 'BUY', 1, 10, { name: '버크셔', ticker: 'US0846707026' }), m('BERKSHIRE', 'BRK/B'), m('BERKSHIRE', 'brk-b')]), ['BRK.B', 'BRK.B', 'BRK.B'])
  // 표에 없는 이름은 추측하지 않는다
  assert.deepEqual(keysOf([toss, k('01-03', 'BUY', 1, 10, { name: '애플 컴퓨터' })]), ['AAPL', '애플컴퓨터:USD'])
  // 이름이 같아도 식별자가 다른 종목을 가리키면 묶지 않는다
  assert.deepEqual(keysOf([t('01-02', 'BUY', 1, 10, { name: '알파벳', ticker: 'US02079K3059' }), m('알파벳', 'GOOG')]), ['GOOGL', 'GOOG'])
  // 원화 거래는 달러 종목 표로 찾지 않는다
  assert.deepEqual(keysOf([k('01-03', 'BUY', 1, 10, { name: '애플', currency: 'KRW' })]), ['애플:KRW'])
})

test('기준표가 모르는 종목은 전처럼 이름이 같을 때만 합친다', () => {
  const toss = t('01-02', 'BUY', 1, 10) // US0000000001, 가상전자
  assert.deepEqual(keysOf([toss, m('가상 전자', 'VIRT'), k('01-03', 'BUY', 1, 10)]), ['US0000000001', 'US0000000001', 'US0000000001'])
  assert.deepEqual(keysOf([m('가상 전자', 'VIRT'), k('01-03', 'BUY', 1, 10)]), ['VIRT', 'VIRT'])
  // 토스 종목을 표가 알면 이름이 같은 키움 거래도 그 티커를 받는다
  assert.deepEqual(keysOf([toss, k('01-03', 'BUY', 1, 10)], { ...TABLE, US0000000001: 'VIRT' }), ['VIRT', 'VIRT'])
})

test('국내 종목은 ISIN 안의 종목코드로 합친다 (보통주와 ETF만)', () => {
  const won = (name: string, ticker: string, broker: Trade['broker'] = 'TOSS') => t('01-02', 'BUY', 1, 10, { name, ticker, broker, currency: 'KRW' })
  assert.deepEqual(keysOf([won('삼성전자', 'KR7005930003'), won('삼성전자보통주', '005930', 'MERITZ'), won('삼성전자', 'A005930', 'MERITZ')]), ['005930', '005930', '005930'])
  // 우선주의 ISIN은 종목코드(005935)와 달라서 바꾸지 않는다
  assert.deepEqual(keysOf([won('삼성전자우', 'KR7005931001'), won('삼성전자1우', '005935', 'MERITZ')]), ['KR7005931001', '005935'])
})

test('합친 종목은 이름도 하나로 보여 준다', () => {
  const files = [
    [m('APPLE INC', 'AAPL', { tradeDate: '2026-01-01' })],
    [t('01-02', 'BUY', 2, 20, { name: '애플', ticker: 'US0378331005', balanceQty: 2 })],
    [k('01-03', 'BUY', 3, 30, { name: 'Apple Inc' })],
  ]
  const u = unify(files.flat(), TABLE)
  assert.deepEqual(u.trades.map((x) => x.name), ['애플', '애플', '애플']) // ISIN이 있는 쪽(토스)의 이름
  assert.deepEqual(u.trades.map(u.stock), ['AAPL', 'AAPL', 'AAPL'])
  assert.deepEqual([...u.names.get('AAPL')!], ['APPLE INC', '애플', 'Apple Inc'])

  const { stocks } = buildTotals(files, '', undefined, { tickers: TABLE })
  assert.deepEqual(stocks.map((s) => [s.name, s.buyQty, s.brokers]), [['애플', 6, ['MERITZ', 'TOSS', 'KIWOOM']]])
  const r = buildReport(files, { tickers: TABLE })!
  assert.equal(r.metrics.tickers, 1)
  assert.deepEqual(r.metrics.mostTraded.map((s) => [s.name, s.trades]), [['애플', 3]])
  // 표가 없으면 토스가 따로 떨어진다 (메리츠와 키움은 정규화한 이름이 같다)
  assert.equal(buildReport(files)!.metrics.tickers, 2)
})

test('합친 종목의 분류는 증권사들이 쓴 이름을 모두 본다', () => {
  const files = [
    [t('01-02', 'BUY', 1, 10, { name: '가상 반도체', ticker: 'US0378331005', balanceQty: 1 })],
    [m('VIRTUAL SEMICONDUCTOR BULL 3X ETF', 'AAPL')],
  ]
  const r = buildReport(files, { tickers: TABLE })!
  assert.deepEqual(r.metrics.leverage.names, ['가상 반도체'])
  assert.equal(r.metrics.leverage.x3, 1)
})

test('확인하지 못한 종목을 알리고, 사용자가 이으면 합친다', () => {
  const files = [
    [t('01-02', 'BUY', 2, 20, { name: '애플', ticker: 'US0378331005', balanceQty: 2 }), t('01-02', 'BUY', 1, 10, { name: '토스만', ticker: 'US0846707026', balanceQty: 1 })],
    [k('01-03', 'BUY', 3, 30, { name: '애플 컴퓨터' }), k('01-03', 'BUY', 1, 10, { name: 'Apple Inc' })],
  ]
  const known = { tickers: TABLE }
  const before = buildTotals(files, '', undefined, known)
  // 키움의 `애플 컴퓨터`만 확인하지 못했다. 후보는 키움에 없는 종목뿐이라, 키움에도 있는 애플(AAPL)은 빠진다
  assert.deepEqual(loose(before).map((x) => [x.stock.key, x.candidates.map((c) => c.key)]), [['애플컴퓨터:USD', ['BRK.B']]])

  // 한 증권사만 올리면 떨어져 있을 종목이 없다
  assert.deepEqual(loose(buildTotals([files[1]], '', undefined, known)), [])
  // 통화가 다른 종목은 후보가 아니다
  const won = [[k('01-03', 'BUY', 1, 10, { name: '원화종목', currency: 'KRW' })], [t('01-02', 'BUY', 1, 10, { balanceQty: 1 })]]
  assert.deepEqual(loose(buildTotals(won, '', undefined, known)), [])

  const links = { '애플컴퓨터:USD': 'BRK.B' }
  const after = buildTotals(files, '', undefined, { ...known, links })
  assert.deepEqual(after.stocks.map((s) => [s.key, s.name, s.buyQty, s.brokers]), [['BRK.B', '토스만', 4, ['TOSS', 'KIWOOM']], ['AAPL', '애플', 3, ['TOSS', 'KIWOOM']]])
  assert.deepEqual(after.stocks[0].linked, [{ key: '애플컴퓨터:USD', name: '애플 컴퓨터', brokers: ['KIWOOM'] }])
  assert.deepEqual(after.stocks[1].linked, [])
  assert.deepEqual(loose(after), [])
  // 둘 다 확인하지 못한 짝은 이름뿐인 쪽에서만 묻는다. 기준표가 모르는 ISIN은 종목코드가 있는 종목과만 묻는다
  const both = [[t('01-02', 'BUY', 1, 10, { balanceQty: 1 })], [k('01-03', 'BUY', 1, 10, { name: '키움만' })], [m('MERITZ ONLY', 'MRTZ')]]
  assert.deepEqual(
    loose(buildTotals(both, '', undefined, known)).map((x) => [x.stock.key, x.candidates.map((c) => c.key)]),
    [['US0000000001', ['MRTZ']], ['키움만:USD', ['US0000000001', 'MRTZ']]], // 후보는 이름순 (가상전자, MERITZ ONLY)
  )
  assert.equal(buildReport(files, known)!.metrics.tickers, 3)
  assert.equal(buildReport(files, { ...known, links })!.metrics.tickers, 2)
  // 이은 것을 지우면 처음과 같다
  assert.deepEqual(buildTotals(files, '', undefined, { ...known, links: {} }), before)
})

test('이은 종목을 다시 이으면 끝까지 따라가고, 돌고 도는 연결에서도 멈춘다', () => {
  const a = k('01-03', 'BUY', 1, 10, { name: '가' })
  assert.equal(stockKeys([a], TABLE, { '가:USD': '나:USD', '나:USD': 'AAPL' })(a), 'AAPL')
  assert.ok(['가:USD', '나:USD'].includes(stockKeys([a], TABLE, { '가:USD': '나:USD', '나:USD': '가:USD' })(a)))
})

test('만든 기준표: ISIN, 한글 이름, 영문 이름이 같은 티커를 가리킨다', () => {
  assert.deepEqual(['US0378331005', '애플', normalize('Apple Inc')].map((x) => TICKERS[x]), ['AAPL', 'AAPL', 'AAPL'])
  assert.equal(TICKERS.US0846707026, 'BRK.B')
  assert.ok(Object.keys(TICKERS).length > 30000)
  const files = [[t('01-02', 'BUY', 1, 10, { name: '테슬라', ticker: 'US88160R1014', balanceQty: 1 })], [m('TESLA INC', 'TSLA')], [k('01-03', 'BUY', 1, 10, { name: '테슬라' })]]
  assert.equal(buildTotals(files, '', undefined, { tickers: TICKERS }).stocks.length, 1)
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

test('합계의 기준일과, 그 뒤에도 거래가 있는지', () => {
  const of = (files: Trade[][]) => {
    const { asOf, ended } = buildTotals(files, '2026-01-01', '2026-12-31')
    return [asOf, ended]
  }
  const buy = t('02-01', 'BUY', 10, 1000, { balanceQty: 10 })
  assert.deepEqual(of([]), ['', false])
  assert.deepEqual(of([[buy]]), ['2026-02-01', false])
  assert.deepEqual(of([[buy, t('', 'SELL', 10, 1500, { tradeDate: '2027-01-05', balanceQty: 0 })]]), ['2026-12-31', true])
})

test('끝 날짜 뒤의 거래와 잔고, 분할은 합계를 바꾸지 않는다', () => {
  const next = { tradeDate: '2027-01-05' }
  const of = (files: Trade[][]) => buildTotals(files, '2026-01-01', '2026-12-31').stocks
  const files = [[k('02-01', 'BUY', 10, 1000), k('03-01', 'SELL', 4, 440)]]
  const before = of(files)
  assert.deepEqual(before.map((s) => [s.heldQty, s.realized, s.unchecked, s.mismatch]), [[6, 40, true, false]])
  for (const later of [[k('', 'SELL', 1, 100, { ...next, balanceQty: 50 })], [k('', 'ETC', 90, 0, { ...next, moved: true }), k('', 'SELL', 1, 11, { ...next, balanceQty: 95 })], [k('', 'SELL', 1, 100, { ...next, name: '다른주식', balanceQty: 0 })]])
    assert.deepEqual(of([...files, later]), before)
})

test('잔고가 하나도 없는 종목을 표시한다', () => {
  const files = [[t('01-02', 'BUY', 1, 10, { balanceQty: 1 })], [k('01-03', 'BUY', 1, 10), k('01-03', 'DIVIDEND', 0, 1, { name: '배당만' })]]
  const { stocks } = buildTotals(files)
  assert.deepEqual(stocks.map((s) => [s.name, s.unchecked, s.accounts.map((a) => a.unchecked)]), [['가상전자', true, [false, true]], ['배당만', false, [false]]])
})
