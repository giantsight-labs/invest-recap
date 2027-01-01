import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { type Axis, buildReport, classify, dedupe, defaultYear, match, metrics, SCALES, splitMarkets, typeName, typesOf, yearsOf } from '../src/report.ts'
import type { Line, Trade } from '../src/schema.ts'
import { parseToss } from '../src/brokers/toss.ts'

let n = 0
// 검산을 통과하는 거래: 단가 = 정산금액 ÷ 수량, 수수료·세금 0. 날짜는 MM-DD만 주면 2025년.
const t = (date: string, side: Trade['side'], qty: number, net: number, extra: Partial<Trade> = {}): Trade => ({
  id: `t#${n++}`,
  tradeDate: date.length === 5 ? `2025-${date}` : date,
  broker: 'TOSS',
  accountMasked: 'A',
  ticker: 'X',
  name: '가상주식',
  side,
  qty,
  price: net / qty,
  currency: 'USD',
  grossAmount: net,
  fee: 0,
  tax: 0,
  netAmount: net,
  source: { file: 't', page: 1, row: n },
  ...extra,
})
const close = (a: number | undefined, b: number) => assert.ok(a !== undefined && Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`)

test('1 선입선출 부분 매도', () => {
  const m = match([t('01-01', 'BUY', 10, 1000), t('01-11', 'BUY', 10, 1200), t('01-21', 'SELL', 15, 1950)])
  assert.equal(m.closes.length, 1)
  close(m.closes[0].holdDays, 250 / 15)
  close(m.closes[0].returnPct, 21.875)
  assert.equal(m.open.length, 1)
  assert.equal(m.open[0].qty, 5)
  assert.equal(m.open[0].heldDays, 10)
  assert.equal(m.addUp, 1)
  assert.equal(m.addDown, 0)
})

test('2 기초 보유분 매도', () => {
  const trades = [t('01-06', 'SELL', 20, 1000, { balanceQty: 0 })]
  const r = buildReport([trades])!
  const m = match(trades)
  assert.equal(m.closes.length, 1)
  assert.equal(m.closes[0].holdDays, undefined)
  assert.equal(m.closes[0].returnPct, undefined)
  assert.equal(r.coverage.analyzed, 0)
  assert.equal(r.coverage.sells, 1)
})

test('3 기초 보유분이 먼저 소진됨', () => {
  const m = match([t('01-01', 'BUY', 5, 500, { balanceQty: 9 }), t('01-10', 'SELL', 6, 600, { balanceQty: 3 })])
  assert.deepEqual(m.excluded, [])
  assert.equal(m.closes[0].holdDays, undefined)
  assert.equal(m.open.length, 1)
  assert.equal(m.open[0].qty, 3)
})

test('3-1 잔고가 뒤 거래에만 있어도 기초 보유분을 안다', () => {
  const m = match([t('01-01', 'BUY', 5, 500), t('01-10', 'SELL', 5, 600), t('01-20', 'BUY', 1, 100, { balanceQty: 5 })])
  assert.deepEqual(m.excluded, [])
  assert.equal(m.closes[0].returnPct, undefined)
})

test('4 수량 불일치', () => {
  const m = match([t('01-01', 'BUY', 5, 500, { balanceQty: 5 }), t('01-02', 'BUY', 5, 500, { balanceQty: 20 })])
  assert.deepEqual(m.excluded, [{ name: '가상주식', reason: '2025-01-02부터 수량 불일치' }])
  assert.deepEqual(m.closes, [])
  assert.deepEqual(m.open, [])
})

test('5 잔고가 없는 거래', () => {
  const m = match([t('01-01', 'SELL', 10, 1000)])
  assert.deepEqual(m.excluded, [])
  assert.equal(m.closes.length, 1)
  assert.equal(m.closes[0].holdDays, undefined)
})

test('6 파일 간 중복', () => {
  const a = t('01-01', 'BUY', 1, 100)
  const r = dedupe([[a], [{ ...a, id: 'other#1' }]])
  assert.equal(r.trades.length, 1)
  assert.equal(r.duplicates.length, 1)
})

test('6-1 뒤 파일에 같은 거래가 더 많음: 많은 쪽만큼 남긴다', () => {
  const a = t('01-01', 'BUY', 1, 100)
  assert.deepEqual(
    [dedupe([[a], [a, a]]), dedupe([[a, a], [a]]), dedupe([[a, a], [a, a]])].map((r) => [r.trades.length, r.duplicates.length]),
    [[2, 1], [2, 1], [2, 2]],
  )
})

test('6-2 연도를 고르면 그해에 겹친 거래만 센다', () => {
  const a = t('2024-01-02', 'BUY', 1, 100)
  const b = t('2025-01-02', 'BUY', 1, 100)
  assert.equal(buildReport([[a, b], [b]], { year: 2024 })!.coverage.duplicates, 0)
  assert.equal(buildReport([[a, b], [b]], { year: 2025 })!.coverage.duplicates, 1)
  assert.equal(buildReport([[a, b], [b]])!.coverage.duplicates, 1)
})

test('7 파일 안의 동일 거래', () => {
  const a = t('01-01', 'BUY', 1, 100)
  const r = dedupe([[a, { ...a, id: 'same#2' }]])
  assert.equal(r.trades.length, 2)
  assert.equal(r.duplicates.length, 0)
})

test('8 두 계좌의 같은 종목', () => {
  const m = match([t('01-01', 'BUY', 1, 100, { accountMasked: 'A' }), t('01-05', 'SELL', 1, 110, { accountMasked: 'B' })])
  assert.equal(m.closes.length, 1)
  assert.equal(m.closes[0].sell.accountMasked, 'B')
  assert.equal(m.closes[0].holdDays, undefined)
  assert.equal(m.open.length, 1)
  assert.equal(m.open[0].buy.accountMasked, 'A')
})

test('9 같은 날 나눠 산 것도 따로 센다', () => {
  const trades = [t('01-01', 'BUY', 1, 100), t('01-01', 'BUY', 1, 101), t('01-01', 'BUY', 1, 102)]
  const x = metrics(trades, match(trades))
  assert.deepEqual([x.buys, x.sells], [3, 0])
  assert.equal(x.byMonth[0].buys, 3)
  assert.equal(x.perMonth, 3)
  assert.equal(x.mostTraded[0].trades, 3)
})

test('10 본전 구간', () => {
  const trades = [t('01-01', 'BUY', 1, 100), t('01-05', 'SELL', 1, 99.5)]
  const x = metrics(trades, match(trades))
  assert.equal(x.flats, 1)
  assert.equal(x.cuts, 0)
})

test('11 검산 오차 매수', () => {
  const m = match([t('01-01', 'BUY', 1, 100, { netAmount: 105 }), t('01-05', 'SELL', 1, 110)])
  assert.equal(m.closes[0].holdDays, 4)
  assert.equal(m.closes[0].returnPct, undefined)
})

test('12 재진입', () => {
  const m = match([t('01-01', 'BUY', 1, 100), t('01-05', 'SELL', 1, 110), t('01-09', 'BUY', 1, 105)])
  assert.equal(m.reentries.length, 1)
  const x = metrics([], m)
  assert.equal(x.reentryGap, 4)
  close(x.reentryDiffPct, (105 - 110) / 1.1) // 110에 팔고 105에 다시 샀다
})

test('13 모으는', () => {
  const r = buildReport([['01-01', '02-01', '03-01', '04-01', '05-01', '06-01'].map((d) => t(d, 'BUY', 1, 100))])!
  assert.equal(r.axes.find((a) => a.axis === '보유 기간')?.label, '모으는')
})

test('14 표본 부족', () => {
  const r = buildReport([
    [t('01-01', 'BUY', 1, 100), t('01-05', 'SELL', 1, 110), t('02-01', 'BUY', 1, 100), t('02-05', 'SELL', 1, 90)],
  ])!
  const hold = r.axes.find((a) => a.axis === '보유 기간')!
  assert.equal(hold.label, undefined)
  assert.ok(hold.basis.length > 0)
})

test('16 불일치 이전의 매도는 살린다', () => {
  const m = match([
    t('01-01', 'BUY', 10, 1000, { balanceQty: 10 }),
    t('01-11', 'SELL', 5, 600, { balanceQty: 5 }),
    t('02-01', 'BUY', 5, 100, { balanceQty: 30 }), // 그 사이 액면분할
    t('02-05', 'SELL', 5, 120, { balanceQty: 25 }),
  ])
  assert.deepEqual(m.excluded, [{ name: '가상주식', reason: '2025-02-01부터 수량 불일치' }])
  assert.equal(m.closes.length, 1)
  assert.equal(m.closes[0].holdDays, 10)
  close(m.closes[0].returnPct, 20)
  assert.deepEqual(m.open, [])
  assert.equal(m.addDown, 0) // 분할 뒤 싸진 단가를 물타기로 세지 않는다
})

test('17 손절률은 매도 금액으로 가중한다', () => {
  const trades = [
    t('01-01', 'BUY', 1, 10, { ticker: 'S' }),
    t('01-05', 'SELL', 1, 5, { ticker: 'S' }), // −50%, 5
    t('01-01', 'BUY', 1, 1000, { ticker: 'B' }),
    t('01-21', 'SELL', 1, 900, { ticker: 'B' }), // −10%, 900
  ]
  const x = metrics(trades, match(trades))
  assert.equal(x.cuts, 2)
  close(x.avgCutPct, (-50 * 5 + -10 * 900) / 905)
})

test('18 실현손익과 환율 효과, 비용', () => {
  // 100달러(환율 1,000)에 사서 110달러(환율 1,100)에 팔았다. 매수 수수료 1달러.
  const trades = [
    t('01-01', 'BUY', 1, 101, { price: 100, grossAmount: 100, fee: 1, fxRate: 1000 }),
    t('01-05', 'SELL', 1, 110, { fxRate: 1100 }),
  ]
  const x = metrics(trades, match(trades))
  assert.deepEqual(x.realized, [{ currency: 'USD', pnl: 9, cost: 101 }])
  assert.deepEqual(x.realizedKrw, { pnl: 121000 - 101000, cost: 101000, fx: 101 * 100 }) // 원가 101달러 × 환율 상승 100원
  assert.deepEqual(x.byStock, [
    { name: '가상주식', currency: 'USD', pnl: 9, cost: 101, qty: 1, sells: [{ date: '2025-01-05', pnl: 9, returnPct: (9 / 101) * 100 }] },
  ])
  assert.deepEqual(x.fees, [{ currency: 'USD', fee: 1, tax: 0 }])
  close(x.feeRatio, 1 / (100 + 110))
  assert.equal(x.buyFx, 1000)
  assert.equal(x.sellFx, 1100)
})

test('19 보유 기간별 성과', () => {
  const trades = [
    t('01-01', 'BUY', 1, 100, { ticker: 'A' }),
    t('01-03', 'SELL', 1, 110, { ticker: 'A' }), // 2일, +10%
    t('01-01', 'BUY', 1, 100, { ticker: 'B' }),
    t('01-06', 'SELL', 1, 80, { ticker: 'B' }), // 5일, −20%
    t('01-01', 'BUY', 1, 100, { ticker: 'C' }),
    t('06-01', 'SELL', 1, 150, { ticker: 'C' }), // 151일, +50%
  ]
  const x = metrics(trades, match(trades))
  assert.deepEqual(x.holdBuckets, [2, 0, 1])
  assert.deepEqual(x.byHold, [
    { wins: 1, cuts: 1, returnPct: -5 },
    { wins: 0, cuts: 0, returnPct: undefined },
    { wins: 1, cuts: 0, returnPct: 50 },
  ])
})

test('20 오래 든 매수분은 손절 방식에 덧붙인다', () => {
  const trades = [
    t('01-01', 'BUY', 1, 100, { ticker: 'A' }),
    t('01-03', 'SELL', 1, 110, { ticker: 'A' }),
    t('01-01', 'BUY', 1, 100, { ticker: 'B' }),
    t('12-01', 'BUY', 1, 100, { ticker: 'C' }), // B는 334일째 보유 중
  ]
  const r = buildReport([trades])!
  assert.equal(r.metrics.openMedian, (334 + 0) / 2)
  // 이름이 없는 손절 방식은 화면에서 빠지므로 classify로 본다
  assert.equal(r.axes.find((a) => a.axis === '손절 방식'), undefined)
  const m = match(trades)
  assert.match(classify(metrics(trades, m), m)[3].aside!, /아직 안 판 주식은 보통 167일째/)
})

test('15 거래 없음', () => {
  assert.equal(buildReport([]), null)
})

test('픽스처 통합: 매도 1건 중 0건 분석, 제외 없음, 보유 중 4건', () => {
  const pages: Line[][] = JSON.parse(readFileSync(new URL('./fixtures/toss-usd.json', import.meta.url), 'utf8'))
  const { trades } = parseToss(pages, 'toss-usd.pdf')
  const r = buildReport([trades])!
  assert.equal(r.coverage.sells, 1)
  assert.equal(r.coverage.analyzed, 0)
  assert.deepEqual(r.coverage.excluded, [])
  assert.equal(match(trades).open.length, 4)
})

test('21 연도 선택: 전년에 산 주식의 매도를 분석한다', () => {
  const y2024 = [t('2024-03-01', 'BUY', 10, 1000, { ticker: 'A' }), t('2024-06-01', 'BUY', 1, 100, { ticker: 'B' })]
  const y2025 = [
    t('2025-03-01', 'SELL', 10, 1500, { ticker: 'A' }), // 365일, +50%
    t('2025-05-01', 'BUY', 1, 200, { ticker: 'C' }),
    t('2025-06-01', 'SELL', 1, 90, { ticker: 'B' }), // 365일, −10%
  ]
  const r = buildReport([y2024, y2025], { year: 2025 })!
  assert.deepEqual(r.coverage.years, [2024, 2025])
  assert.equal(r.coverage.year, 2025)
  assert.equal(r.coverage.from, '2025-03-01')
  assert.equal(r.coverage.sells, 2)
  assert.equal(r.coverage.analyzed, 2)
  assert.equal(r.metrics.longest!.holdDays, 365)
  close(r.metrics.best!.returnPct, 50)
  assert.deepEqual(r.metrics.realized, [{ currency: 'USD', pnl: 500 - 10, cost: 1100 }])
  // 누적 실현손익: 매도일마다 한 점
  assert.deepEqual(r.metrics.curves, [
    { currency: 'USD', points: [{ date: '2025-03-01', pnl: 500 }, { date: '2025-06-01', pnl: 490 }] },
  ])
  assert.deepEqual(r.metrics.byMonth.map((b) => b.month), ['2025-03', '2025-04', '2025-05', '2025-06'])
  assert.equal(r.metrics.buys, 1)
  assert.equal(r.metrics.oldestOpen!.heldDays, 31) // 2025-05-01부터 전체 마지막 거래일 2025-06-01까지
  assert.equal(r.metrics.heldRatio, 1) // 2025년에 산 C를 아직 보유

  // 2024년: 매도 없음, 두 매수분 모두 그해 말 보유 중. 경과일은 2024-12-31까지 센다.
  const r24 = buildReport([y2024, y2025], { year: 2024 })!
  assert.equal(r24.coverage.sells, 0)
  assert.equal(r24.metrics.oldestOpen!.heldDays, 305)
  assert.equal(r24.metrics.heldRatio, 1)
  assert.equal(r24.metrics.byMonth.at(-1)!.month, '2024-06')

  // 내역에 없는 해는 전체 기간으로 본다.
  const whole = buildReport([y2024, y2025], { year: 2023 })!
  assert.equal(whole.coverage.year, undefined)
  assert.equal(whole.coverage.sells, 2)
})

test('22 베팅 크기별 성과', () => {
  // 원가 600·500이 상위 1/3, 나머지 넷
  const pairs: [number, number][] = [[600, 660], [500, 400], [400, 440], [300, 330], [200, 220], [100, 50]]
  const trades = pairs.flatMap(([cost, sell], i) => [
    t('01-01', 'BUY', 1, cost, { ticker: `S${i}` }),
    t('01-10', 'SELL', 1, sell, { ticker: `S${i}` }),
  ])
  const x = metrics(trades, match(trades))
  assert.equal(x.bySize!.length, 2)
  assert.equal(x.bySize![0].closes, 2)
  assert.deepEqual([x.bySize![0].wins, x.bySize![0].cuts], [1, 1])
  close(x.bySize![0].returnPct, ((60 - 100) / 1100) * 100)
  assert.equal(x.bySize![1].closes, 4)
  assert.deepEqual([x.bySize![1].wins, x.bySize![1].cuts], [3, 1])
  close(x.bySize![1].returnPct, ((40 + 30 + 20 - 50) / 1000) * 100)

  const five = trades.slice(0, 10)
  assert.equal(metrics(five, match(five)).bySize, undefined) // 5건은 표본 부족
})

test('23 분기별 변화', () => {
  const trades = [
    t('01-01', 'BUY', 1, 100, { ticker: 'A' }),
    t('01-11', 'SELL', 1, 110, { ticker: 'A' }), // 10일, +10%
    t('02-01', 'BUY', 1, 100, { ticker: 'B' }),
    t('08-01', 'BUY', 1, 100, { ticker: 'C' }),
    t('08-21', 'SELL', 1, 80, { ticker: 'C' }), // 20일, −20%
  ]
  const x = metrics(trades, match(trades))
  assert.deepEqual(x.byQuarter, [
    { quarter: '2025 Q1', trades: 3, holdMedian: 10, wins: 1, cuts: 0, returnPct: 10 },
    { quarter: '2025 Q2', trades: 0, holdMedian: undefined, wins: 0, cuts: 0, returnPct: undefined },
    { quarter: '2025 Q3', trades: 2, holdMedian: 20, wins: 0, cuts: 1, returnPct: -20 },
  ])
  // 01-01 ~ 06-01은 6개월 미만이라 생략
  const short = [t('01-01', 'BUY', 1, 100), t('06-01', 'SELL', 1, 110)]
  assert.equal(metrics(short, match(short)).byQuarter, undefined)
})

test('24 월별 매수·매도 금액은 거래 통화 그대로', () => {
  const trades = [
    t('01-02', 'BUY', 1, 101, { price: 100, grossAmount: 100, fee: 1, fxRate: 1000 }),
    t('01-20', 'BUY', 1, 50, { fxRate: 1000 }),
    t('02-05', 'SELL', 1, 110, { fxRate: 1100 }),
  ]
  const x = metrics(trades, match(trades))
  assert.deepEqual(x.byMonth, [
    { month: '2025-01', buys: 2, sells: 0, buy: 151, sell: 0, netBuy: 151 },
    { month: '2025-02', buys: 0, sells: 1, buy: 0, sell: 110, netBuy: -110 },
  ])
  assert.equal(x.currency, 'USD')
})

test('25 보유일 중앙값은 매도 금액 가중', () => {
  const sells = (amounts: [number, number][]) =>
    amounts.flatMap(([hold, amount], i) => [
      t('01-01', 'BUY', 1, amount, { ticker: `H${i}` }),
      t(new Date(Date.UTC(2025, 0, 1 + hold)).toISOString().slice(0, 10), 'SELL', 1, amount, { ticker: `H${i}` }),
    ])
  // 누적 100, 200, 1000 중 절반(500)을 처음 넘는 값은 30일. 보통 중앙값이면 10일
  const a = sells([[2, 100], [10, 100], [30, 800]])
  assert.equal(metrics(a, match(a)).holdMedian, 30)
  // 누적이 정확히 절반(200)인 10일과 다음 값 30일의 평균
  const b = sells([[2, 100], [10, 100], [30, 200]])
  assert.equal(metrics(b, match(b)).holdMedian, 20)
  assert.deepEqual(metrics(b, match(b)).holdBuckets, [1, 2, 0]) // 구간은 건수 그대로
})

test('환율이 없는 거래가 섞이면 금액은 달러로 합치고 원화 환산은 내지 않는다', () => {
  // 환율이 있는 거래(토스): 100달러(1,000원)에 사서 110달러(1,100원)에 팔았다.
  const toss = [t('01-01', 'BUY', 1, 100, { fxRate: 1000 }), t('01-05', 'SELL', 1, 110, { fxRate: 1100 })]
  // 환율이 없는 거래(키움): 200달러에 사서 150달러에 팔았다.
  const kiwoom = [
    t('01-02', 'BUY', 1, 200, { ticker: 'K', name: '키움주식', broker: 'KIWOOM' }),
    t('01-12', 'SELL', 1, 150, { ticker: 'K', name: '키움주식', broker: 'KIWOOM' }),
  ]
  const trades = [...toss, ...kiwoom].sort((a, b) => a.tradeDate.localeCompare(b.tradeDate))
  const x = metrics(trades, match(trades))
  assert.deepEqual(x.realized, [{ currency: 'USD', pnl: -40, cost: 300 }])
  assert.equal(x.realizedKrw, undefined)
  assert.deepEqual(
    x.byStock.map((s) => [s.name, s.pnl, s.cost, s.sells.map((v) => v.date)]),
    [
      ['가상주식', 10, 100, ['2025-01-05']],
      ['키움주식', -50, 200, ['2025-01-12']],
    ],
  )
  assert.deepEqual(x.byMonth, [{ month: '2025-01', buys: 2, sells: 2, buy: 300, sell: 260, netBuy: 40 }])
  // 환율이 모두 있으면 원화 환산을 보조로 낸다.
  assert.deepEqual(metrics(toss, match(toss)).realizedKrw, { pnl: 21000, cost: 100000, fx: 10000 })
  assert.equal(metrics(kiwoom, match(kiwoom)).realizedKrw, undefined)
})

test('26 가장 자주 사고판 종목', () => {
  const s = (ticker: string) => ({ ticker, name: `종목${ticker}` })
  const trades = [
    t('01-02', 'BUY', 1, 100, s('A')),
    t('01-02', 'BUY', 1, 100, s('A')), // 같은 날 나눠 산 것도 따로 센다
    t('01-03', 'BUY', 1, 500, s('B')),
    t('01-03', 'BUY', 1, 50, s('C')),
    t('01-03', 'BUY', 1, 10, s('D')),
    t('01-10', 'SELL', 2, 300, s('A')),
    t('01-10', 'SELL', 1, 600, s('B')),
  ]
  assert.deepEqual(metrics(trades, match(trades)).mostTraded, [
    { name: '종목A', currency: 'USD', trades: 3, amount: 500 },
    { name: '종목B', currency: 'USD', trades: 2, amount: 1100 },
    { name: '종목C', currency: 'USD', trades: 1, amount: 50 },
  ])
})

test('27 한 번 살 때 평균 금액', () => {
  const trades = [t('01-02', 'BUY', 1, 100), t('01-02', 'BUY', 1, 200), t('01-03', 'BUY', 1, 300)]
  assert.equal(metrics(trades, match(trades)).avgBuy, 200)
  const sells = [t('01-02', 'SELL', 1, 100)]
  assert.equal(metrics(sells, match(sells)).avgBuy, undefined)
})

test('28 ETF · 레버리지 비중', () => {
  const trades = [
    t('01-02', 'BUY', 1, 600, { ticker: 'N', name: '가상전자' }),
    t('01-02', 'BUY', 1, 300, { ticker: 'E', name: '가상 커버드콜 ETF' }),
    t('01-02', 'BUY', 1, 100, { ticker: 'L', name: '가상 반도체 3배 레버리지 ETF' }),
  ]
  const x = metrics(trades, match(trades))
  close(x.etf.share, 0.4)
  assert.deepEqual(x.etf.names, ['가상 커버드콜 ETF', '가상 반도체 3배 레버리지 ETF'])
  close(x.leverage.x3, 0.1)
  assert.equal(x.leverage.x2, 0)
  assert.deepEqual(x.leverage.names, ['가상 반도체 3배 레버리지 ETF'])
  const none: Trade[] = []
  assert.deepEqual(metrics(none, match(none)).etf, { share: 0, names: [] })
})

test('29 레버리지 상품 성과', () => {
  const L = { ticker: 'L', name: '가상 나스닥 2X ETF' }
  const trades = [
    t('01-02', 'BUY', 2, 200, L),
    t('01-02', 'BUY', 1, 100),
    t('01-05', 'SELL', 1, 120, L), // +20%
    t('01-06', 'SELL', 1, 90, L), // -10%
    t('01-07', 'SELL', 1, 150), // +50%
  ]
  const x = metrics(trades, match(trades))
  assert.equal(x.byLeverage!.length, 2)
  assert.equal(x.byLeverage![0].closes, 2)
  assert.deepEqual([x.byLeverage![0].wins, x.byLeverage![0].cuts], [1, 1])
  close(x.byLeverage![0].returnPct, 5)
  assert.equal(x.byLeverage![1].closes, 1)
  close(x.byLeverage![1].returnPct, 50)
  const plain = [t('01-02', 'BUY', 1, 100), t('01-07', 'SELL', 1, 150)]
  assert.equal(metrics(plain, match(plain)).byLeverage, undefined)
})

test('30 받은 배당금', () => {
  const trades = [
    t('01-02', 'BUY', 1, 100),
    t('01-15', 'DIVIDEND', 1, 10, { grossAmount: 12 }),
    t('02-15', 'DIVIDEND', 1, 5),
    t('02-20', 'DIVIDEND', 1, 1000, { currency: 'KRW', ticker: 'K' }),
  ]
  const x = metrics(trades, match(trades))
  assert.deepEqual(x.dividends, [
    { currency: 'USD', net: 15 },
    { currency: 'KRW', net: 1000 },
  ])
  assert.deepEqual([x.buys, x.sells], [1, 0])
})

test('31 가장 바빴던 달', () => {
  const trades = [
    t('01-02', 'BUY', 1, 100),
    t('02-02', 'BUY', 1, 100),
    t('02-10', 'SELL', 1, 100),
    t('03-02', 'BUY', 1, 100),
    t('03-03', 'BUY', 1, 100),
  ]
  assert.deepEqual(metrics(trades, match(trades)).busiest, { month: '2025-02', trades: 2 })
  assert.equal(metrics([], match([])).busiest, undefined)
})

test('32 연도를 고르면 새 지표는 그해 거래만 본다', () => {
  const E = { ticker: 'E', name: '가상 3배 ETF' }
  const trades = [
    t('2024-03-02', 'BUY', 1, 1000, E),
    t('2024-03-03', 'BUY', 1, 1000, E),
    t('2024-03-04', 'BUY', 1, 1000, E),
    t('2024-04-01', 'DIVIDEND', 1, 7),
    t('2025-05-02', 'BUY', 1, 100),
    t('2025-06-02', 'BUY', 1, 100),
  ]
  const x = buildReport([trades], { year: 2025 })!.metrics
  assert.deepEqual(x.mostTraded, [{ name: '가상주식', currency: 'USD', trades: 2, amount: 200 }])
  assert.equal(x.avgBuy, 100)
  assert.deepEqual(x.etf, { share: 0, names: [] })
  assert.deepEqual(x.leverage, { x2: 0, x3: 0, names: [] })
  assert.deepEqual(x.dividends, [])
  assert.deepEqual(x.busiest, { month: '2025-05', trades: 1 })
  const all = buildReport([trades])!.metrics
  assert.deepEqual(all.dividends, [{ currency: 'USD', net: 7 }])
  close(all.leverage.x3, 3000 / 3200)
})

test('33 해외와 국내를 모두 거래하면 결산을 나눈다', () => {
  const krw = { ticker: 'K', name: '원화주식', currency: 'KRW' as const }
  const usd = ['01-01', '02-01', '03-01', '04-01', '05-01', '06-01'].map((d) => t(d, 'BUY', 1, 100))
  const files = [[...usd, t('07-01', 'BUY', 1, 100000, krw), t('07-02', 'SELL', 1, 120000, krw)]]
  const [us, kr, ...rest] = splitMarkets(files, 2025)
  assert.deepEqual([us.currency, kr.currency, rest.length], ['USD', 'KRW', 0])
  const a = buildReport(us.files, { year: 2025 })!
  assert.deepEqual([a.metrics.currency, a.metrics.amount.buy, a.metrics.sells], ['USD', 600, 0])
  assert.equal(a.axes.find((x) => x.axis === '보유 기간')?.label, '모으는')
  const b = buildReport(kr.files, { year: 2025 })!
  assert.deepEqual([b.metrics.currency, b.metrics.amount.buy, b.metrics.amount.sell], ['KRW', 100000, 120000])
  assert.deepEqual(b.metrics.realized, [{ currency: 'KRW', pnl: 20000, cost: 100000 }])
})

test('33-1 그해 매매가 한 시장뿐이면 나누지 않아 다른 통화의 배당도 남는다', () => {
  const files = [[t('01-01', 'BUY', 1, 100), t('02-01', 'DIVIDEND', 0, 5000, { ticker: 'K', name: '원화주식', currency: 'KRW' })]]
  const [only, ...rest] = splitMarkets(files, 2025)
  assert.equal(rest.length, 0)
  assert.deepEqual(only.files, files)
  assert.deepEqual(buildReport(only.files)!.metrics.dividends, [{ currency: 'KRW', net: 5000 }])
  assert.deepEqual(splitMarkets(files, 2024), []) // 그해 매매가 없으면 결산도 없다
})

test('34 산 기록보다 많이 판 뒤의 매수는 재진입으로 세지 않는다', () => {
  const trades = (balanceQty?: number) => [t('01-01', 'BUY', 1, 100), t('01-05', 'SELL', 3, 330, { balanceQty }), t('01-09', 'BUY', 1, 105)]
  assert.equal(match(trades()).reentries.length, 0)
  assert.equal(match(trades(0)).reentries.length, 1) // 잔고가 0이면 다 판 것을 안다
})

test('35 수익 매도가 모두 당일이어도 손절 방식을 정한다', () => {
  const trades = (cutDay: string) =>
    ['A', 'B', 'C'].flatMap((x) => [
      t('01-02', 'BUY', 1, 100, { ticker: `W${x}` }),
      t('01-02', 'SELL', 1, 120, { ticker: `W${x}` }),
      t('01-02', 'BUY', 1, 100, { ticker: `L${x}` }),
      t(cutDay, 'SELL', 1, 80, { ticker: `L${x}` }),
    ]).sort((a, b) => a.tradeDate.localeCompare(b.tradeDate))
  const loss = (cutDay: string) => buildReport([trades(cutDay)])!.axes.find((a) => a.axis === '손절 방식')
  assert.equal(loss('06-01')!.label, '버티기')
  assert.doesNotMatch(loss('06-01')!.basis, /Infinity/)
  assert.equal(loss('01-02'), undefined) // 칼손절과 버티기 사이는 보여 주지 않는다
})

test('36 잔고를 주지 않는 증권사의 액면병합: 그날부터 빼고 앞선 매도는 살린다', () => {
  const trades = [
    t('01-01', 'BUY', 110, 110),
    t('01-11', 'SELL', 10, 12),
    t('02-01', 'ETC', 10, 0, { moved: true }), // 100주 → 10주
    t('03-01', 'SELL', 10, 100), // 빼지 않으면 원가 10으로 +900%가 된다
  ]
  const r = buildReport([trades])!
  assert.deepEqual(r.coverage.excluded, [{ name: '가상주식', reason: '2025-02-01에 액면분할·입출고로 수량이 바뀜' }])
  assert.equal(r.metrics.realized.length, 1)
  close(r.metrics.realized[0].pnl, 2)
  // 표시가 없는 ETC(온주 전환)는 계산을 끊지 않는다
  assert.deepEqual(match(trades.map((x) => ({ ...x, moved: undefined }))).excluded, [])
})

// n일 뒤 날짜 (2025-01-01부터)
const day = (n: number) => new Date(Date.UTC(2025, 0, 1 + n)).toISOString().slice(0, 10)
const byDate = (ts: Trade[]) => ts.sort((a, b) => a.tradeDate.localeCompare(b.tradeDate))
const axis = (r: ReturnType<typeof buildReport>, name: string) => r!.axes.find((a) => a.axis === name)!

test('37 거래가 적으면 이름이 없다', () => {
  const one = buildReport([[t('01-01', 'BUY', 1, 100)]])!
  assert.equal(one.type, undefined)
  assert.equal(typeName(one.type), '아직 몰라요')
  const split = buildReport([[...[1, 2].map(() => t('01-01', 'BUY', 1, 100)), ...[1, 2].map(() => t('01-09', 'SELL', 1, 110))]])!
  assert.equal(split.type, undefined)
  assert.equal(typeName(split.type), '아직 몰라요')
  assert.equal(axis(split, '매매 빈도').basis, '사고판 횟수 4번 (5번 이상 필요)')
  assert.equal(axis(split, '보유 기간').label, undefined)
})

test('38 하루에 나눠 더 산 것도 하나씩 직전 평균 단가와 견준다', () => {
  const trades = [t('01-01', 'BUY', 1, 100), ...[90, 91, 92, 93, 94].map((p) => t('01-10', 'BUY', 1, p))]
  const m = match(trades)
  assert.deepEqual([m.addDown, m.addUp, m.fresh], [4, 1, 1])
  const add = axis(buildReport([trades]), '매수 방식')
  assert.deepEqual([add.label, add.lead, add.basis], ['물타기', '6번 중 4번', '평균 단가보다 싸게 더 샀어요'])
  // 같은 값에 나눠 산 것은 수수료 반올림만큼 달라도 불타기·물타기가 아니다
  const same = match([t('01-01', 'BUY', 3, 300.3), t('01-01', 'BUY', 1, 100.11), t('01-01', 'BUY', 7, 700.67)])
  assert.deepEqual([same.addDown, same.addUp, same.fresh], [0, 0, 1])
})

test('39 보유 기간으로 정한 이름', () => {
  const quick = buildReport([
    byDate([
      ...Array.from({ length: 40 }, (_, i) => [t(day(2 * i), 'BUY', 1, 100), t(day(2 * i + 1), 'SELL', 1, 101)]).flat(),
      t(day(0), 'BUY', 1, 100000, { ticker: 'BIG' }),
    ]),
  ])!
  assert.equal(typeName(quick.type), '단타 투자자')
  assert.equal(quick.subtype!.label, '신규 진입')

  const weekdays = Array.from({ length: 28 }, (_, i) => day(i)).filter((d) => ![0, 6].includes(new Date(d).getUTCDay()))
  const saver = buildReport([weekdays.map((d) => t(d, 'BUY', 1, 100))])!
  assert.equal(typeName(saver.type), '모으는 투자자')
  assert.equal(saver.type, saver.axes[1]) // 화면이 a === report.type으로 비교한다
  assert.equal(saver.type!.pos, undefined)
  assert.equal(saver.type!.value, '100%')
  assert.equal(saver.type!.sample, `산 ${weekdays.length}번`)

  const long = buildReport([
    byDate(['A', 'B', 'C', 'D', 'E'].flatMap((x, i) => [t(day(i), 'BUY', 1, 100, { ticker: x }), t(day(i + 150), 'SELL', 1, 120, { ticker: x })])),
  ])!
  assert.equal(typeName(long.type), '장투 투자자')
  assert.equal(long.type!.value, '150일')
  assert.equal(long.type!.sample, '판 5번')
})

// 종목 8개: 20일×i 뒤에 100에 1주, 2일 뒤부터 하루에 1주씩 k번 더(add), 짝수 번째는 수익(주당 130), 홀수 번째는 손실(주당 75)
const habits = (add: (i: number) => number, cutDays: number, winDays: number, k = 1) =>
  buildReport([
    byDate(
      Array.from({ length: 8 }, (_, i) => {
        const ticker = `S${i}`
        const win = i % 2 === 0
        return [
          t(day(20 * i), 'BUY', 1, 100, { ticker }),
          ...Array.from({ length: k }, (_, j) => t(day(20 * i + 2 + j), 'BUY', 1, add(i), { ticker })),
          t(day(20 * i + 2 + (win ? winDays : cutDays)), 'SELL', 1 + k, (win ? 130 : 75) * (1 + k), { ticker }),
        ]
      }).flat(),
    ),
  ])!

test('40 손절 방식과 매수 방식으로 정한 이름', () => {
  // 신규 진입 8번, 물타기 8번: 절반을 넘는 쪽이 없어 매수 방식은 보여 주지 않는다
  const slow = habits(() => 90, 60, 12)
  assert.equal(axis(slow, '매수 방식'), undefined)
  assert.equal(typeName(slow.type), '버티기 투자자')
  assert.equal(typeName(habits((i) => (i < 4 ? 90 : 110), 10, 50).type), '칼손절 투자자')
  // 신규 진입 8번, 불타기 16번
  const up = habits(() => 110, 12, 20, 2)
  assert.deepEqual([up.type!.label, up.subtype!.label], ['불타기', '칼손절'])
  assert.equal(typeName(up.type), '불타기 투자자')
})

test('41 더 치우친 습관이 이름이 되고 다른 쪽이 보조 성향이다', () => {
  const r = habits(() => 90, 32, 20)
  const loss = axis(r, '손절 방식')
  assert.equal(loss.label, '버티기')
  assert.equal(loss.value, '1.57배')
  assert.equal(loss.sample, '수익·손실로 판 8번')
  assert.equal(axis(r, '보유 기간').label, '스윙')
  assert.deepEqual([r.type!.label, r.subtype!.label], ['버티기', '스윙'])

  const dip = habits(() => 90, 32, 20, 2)
  const buy = axis(dip, '매수 방식')
  assert.deepEqual([buy.label, buy.value, buy.sample, buy.pos], ['물타기', '66.7%', '산 24번', undefined])
  assert.deepEqual([buy.lead, buy.basis], ['24번 중 16번', '평균 단가보다 싸게 더 샀어요'])
  assert.deepEqual([dip.type!.label, dip.subtype!.label], ['물타기', '버티기'])
})

test('42 신규 진입과 매매 빈도로 정한 이름', () => {
  // 1월에 10종목을 사고 2월에 3종목을 판다: 보유 기간·손절 방식은 표본 부족
  const fresh = buildReport([
    byDate([
      ...Array.from({ length: 10 }, (_, i) => t('01-05', 'BUY', 1, 100, { ticker: `S${i}` })),
      ...[7, 8, 9].map((i) => t('02-05', 'SELL', 1, 100, { ticker: `S${i}` })),
    ]),
  ])!
  assert.equal(axis(fresh, '매수 방식').value, '100%')
  assert.equal(typeName(fresh.type), '신규 진입 투자자')
  assert.equal(fresh.subtype, undefined) // 매매 빈도는 보조 성향이 되지 않는다

  // 두 종목을 사고(신규 진입), 비싸게 더 사고(불타기), 싸게 더 산(물타기) 뒤 판다: 뚜렷한 것이 없어 매매 빈도가 이름이다
  const even = buildReport([
    byDate(
      ['A', 'B'].flatMap((ticker) => [
        t('01-05', 'BUY', 1, 100, { ticker }),
        t('01-10', 'BUY', 1, 110, { ticker }),
        t('01-15', 'BUY', 1, 90, { ticker }),
        t('02-05', 'SELL', 3, 300, { ticker }),
      ]),
    ),
  ])!
  assert.equal(axis(even, '매매 빈도').value, '4.0번')
  assert.equal(typeName(even.type), '꾸준한 투자자')
  assert.deepEqual(even.axes.map((a) => [a.axis, a.label]), [['매매 빈도', '꾸준한'], ['보유 기간', undefined]])
})

test('42-1 레버리지 상품을 주로 사면 레버리지 투자자다', () => {
  // 5종목을 100씩 산다. n종목이 2배 상품
  const r = (n: number) =>
    buildReport([[0, 1, 2, 3, 4].map((i) => t('01-05', 'BUY', 1, 100, { ticker: `S${i}`, name: i < n ? `가상${i} 2배 ETF` : `가상${i}` }))])!
  const lev = r(3)
  assert.deepEqual(lev.axes.map((a) => a.label), ['꾸준한', '모으는', '신규 진입', '레버리지'])
  assert.equal(typeName(lev.type), '레버리지 투자자')
  assert.deepEqual([lev.type!.lead, lev.type!.sample, lev.type!.basis], ['60%', '산 5번', '산 금액 중 2배·3배 상품의 비중이에요'])
  assert.equal(lev.subtype!.label, '모으는')
  assert.equal(axis(r(2), '레버리지'), undefined)
  assert.equal(typeName(r(2).type), '모으는 투자자')
})

test('43 경계 값과 무한대', () => {
  const held = (d: number) =>
    axis(
      buildReport([
        byDate(['A', 'B', 'C', 'D', 'E'].flatMap((x, i) => [t(day(i), 'BUY', 1, 100, { ticker: x }), t(day(i + d), 'SELL', 1, 100, { ticker: x })])),
      ]),
      '보유 기간',
    )
  close(held(7).pos, 1 / 3)
  assert.equal(held(7).label, '단타')
  close(held(90).pos, 2 / 3)
  assert.equal(held(90).label, '스윙')
  assert.equal(held(400).pos, 1)

  const loss = axis(
    buildReport([
      byDate(
        ['A', 'B', 'C'].flatMap((x) => [
          t('01-02', 'BUY', 1, 100, { ticker: `W${x}` }),
          t('01-02', 'SELL', 1, 120, { ticker: `W${x}` }),
          t('01-02', 'BUY', 1, 100, { ticker: `L${x}` }),
          t('06-01', 'SELL', 1, 80, { ticker: `L${x}` }),
        ]),
      ),
    ]),
    '손절 방식',
  )
  assert.equal(loss.pos, 1)
  assert.equal(loss.value, '3배 넘음')

  assert.deepEqual(
    Object.fromEntries(Object.entries(SCALES).map(([k, s]) => [k, s.cuts])),
    {
      '매매 빈도': ['2번', '10번'],
      '보유 기간': ['7일', '90일'],
      '손절 방식': ['0.7배', '1.5배'],
    },
  )
  assert.deepEqual(SCALES['보유 기간'], { zones: ['단타', '스윙', '장투'], cuts: ['7일', '90일'], ticks: [1 / 3, 2 / 3] })
  assert.deepEqual(SCALES['손절 방식'].zones, ['칼손절', '', '버티기'])
})

test('44 화면에 보이는 값과 구간이 어긋나지 않는다', () => {
  // 2주를 d일, 1주를 d+2일에 사서 d+8일에 모두 판다: 보유일 7.33은 7일로 보이므로 단타다
  const r = buildReport([
    byDate(
      ['A', 'B', 'C', 'D', 'E'].flatMap((ticker, i) => [
        t(day(i), 'BUY', 2, 100, { ticker }),
        t(day(i + 2), 'BUY', 1, 100, { ticker }),
        t(day(i + 8), 'SELL', 3, 100, { ticker }),
      ]),
    ),
  ])!
  close(r.metrics.holdMedian, 22 / 3)
  assert.equal(axis(r, '보유 기간').value, '7일')
  assert.equal(axis(r, '보유 기간').label, '단타')

  // 레버리지 상품 49.96%는 50%로 보이므로 레버리지다
  const top = buildReport([
    [2498, 2498, 1668, 1668, 1668].map((a, i) => t('01-05', 'BUY', 1, a, { ticker: `S${i}`, name: i < 2 ? `가상${i} 3배 ETF` : `가상${i}` })),
  ])!
  close(top.metrics.leverage.x3, 0.4996)
  assert.equal(axis(top, '레버리지').value, '50%')
  assert.equal(axis(top, '레버리지').label, '레버리지')
})

test('45 이름을 붙이는 순서', () => {
  const a = (axis: string, label?: string, lean?: number): Axis => ({ axis, label, basis: '', lean })
  const names = (hold?: string, buy?: [string, number], cut?: [string, number], lev?: string) =>
    typesOf([a('매매 빈도', '활발한'), a('보유 기간', hold), a('매수 방식', buy?.[0], buy?.[1]), a('손절 방식', cut?.[0], cut?.[1]), a('레버리지', lev)]).map((x) => x.label)
  assert.deepEqual(names('단타', ['물타기', 0.3], ['버티기', 0.2], '레버리지'), ['레버리지', '단타', '물타기', '버티기'])
  assert.deepEqual(names('스윙', ['물타기', 0.2], ['버티기', 0.3]), ['버티기', '물타기', '스윙'])
  // 똑같이 치우치면 손절 방식이 먼저다
  assert.deepEqual(names('모으는', ['불타기', 0.5], ['칼손절', 0.5]), ['모으는', '칼손절', '불타기'])
  assert.deepEqual(names('스윙'), ['스윙'])
  // 매매 빈도는 다른 것이 없을 때만 이름이 된다
  assert.deepEqual(names(), ['활발한'])
})

test('46 산 횟수가 적으면 레버리지를 정하지 않는다', () => {
  const r = buildReport([[t('01-01', 'BUY', 9, 100, { name: '가상 3배 ETF' }), ...[2, 3, 4, 5, 6].map((d) => t(`0${d}-01`, 'SELL', 1, 100, { name: '가상 3배 ETF' }))]])!
  assert.equal(r.metrics.leverage.x3, 1)
  assert.equal(axis(r, '레버리지'), undefined)
  assert.notEqual(r.type?.label, '레버리지')
})

test('47 총 매수·매도 금액, 가장 많이 산·판 종목, 평균 보유일, 불타기·물타기', () => {
  const y = { ticker: 'Y', name: '가상Y' }
  const trades = [
    t('01-01', 'BUY', 10, 1000), // 단가 100
    t('01-02', 'BUY', 1, 50, y),
    t('01-03', 'BUY', 1, 75, y), // 평균 50보다 +50% (불타기)
    t('01-05', 'BUY', 10, 1200), // 평균 100보다 +20% (불타기)
    t('01-10', 'BUY', 10, 900), // 평균 110보다 싸게 (물타기)
    t('01-20', 'SELL', 30, 3600),
  ]
  const x = metrics(trades, match(trades))
  assert.equal(x.amount.buy, 3225)
  assert.equal(x.amount.sell, 3600)
  assert.deepEqual(x.amount.topBuy, { name: '가상주식', amount: 3100, count: 3 })
  assert.deepEqual(x.amount.topSell, { name: '가상주식', amount: 3600, count: 1 })
  assert.deepEqual(
    x.pyramids.map((a) => [a.name, a.count]),
    [
      ['가상Y', 1],
      ['가상주식', 1],
    ],
  ) // 횟수가 같으면 평균 단가와 더 벌어진 쪽이 먼저
  close(x.pyramids[0].gapPct, 50)
  assert.deepEqual(x.dips.map((a) => [a.name, a.count]), [['가상주식', 1]])
  close(x.dips[0].gapPct, ((90 - 110) / 110) * 100)
})

const kiwoom = { broker: 'KIWOOM' as const }

test('48 결산할 해: 매매가 5건 이상인 가장 최근 해, 없으면 가장 많은 해', () => {
  const on = (year: number, k: number) => Array.from({ length: k }, (_, i) => t(`${year}-01-0${i + 1}`, 'BUY', 1, 100))
  assert.deepEqual([yearsOf([]), defaultYear([])], [[], undefined])
  const files = [on(2025, 9), [...on(2026, 5), ...on(2027, 2), t('2028-01-01', 'DIVIDEND', 0, 1, { price: 0 })]]
  assert.deepEqual(yearsOf(files), [2027, 2026, 2025]) // 배당만 있는 해는 없다
  assert.equal(defaultYear(files), 2026)
  assert.equal(defaultYear([on(2026, 3), on(2027, 2)]), 2026)
  assert.equal(defaultYear([on(2026, 2), on(2027, 2)]), 2027)
  const few = on(2027, 3)
  assert.equal(defaultYear([on(2026, 5), few, few]), 2026) // 겹친 파일은 한 번만 센다
})

test('49 고른 해 뒤의 거래는 그해 손익과 잔고 경고를 바꾸지 않는다', () => {
  const y2026 = [t('2026-02-01', 'BUY', 10, 1000, kiwoom), t('2026-06-01', 'SELL', 10, 1500, kiwoom)]
  const before = buildReport([y2026], { year: 2026 })!
  close(before.metrics.realized[0].pnl, 500)
  assert.deepEqual(before.coverage.unchecked, [{ name: '가상주식', broker: 'KIWOOM' }])
  const split = t('2027-01-02', 'ETC', 90, 0, { ...kiwoom, price: 0, moved: true })
  for (const later of [
    [t('2027-02-01', 'SELL', 5, 600, { ...kiwoom, balanceQty: 0 })], // 서류가 없는 기간에 5주를 샀다
    [t('2027-02-01', 'BUY', 1, 100, { ...kiwoom, balanceQty: 1 })],
    [split, t('2027-02-01', 'BUY', 1, 100, { ...kiwoom, balanceQty: 101 })],
  ]) {
    const after = buildReport([y2026, later], { year: 2026 })!
    assert.deepEqual([after.metrics, after.coverage.unchecked, after.coverage.excluded], [before.metrics, before.coverage.unchecked, []])
  }
})

test('50 기초 보유분을 확인하지 못한 종목을 알린다', () => {
  const unchecked = (trades: Trade[], year?: number) => buildReport([trades], { year })!.coverage.unchecked.map((u) => u.name)
  const trades = [t('01-01', 'BUY', 10, 1000, kiwoom), t('02-01', 'SELL', 10, 1500, kiwoom)]
  assert.deepEqual(unchecked(trades, 2025), ['가상주식'])
  close(buildReport([trades])!.metrics.realized[0].pnl, 500) // 손익은 그대로 계산한다
  // 뒤의 잔고가 산 기록과 맞으면 확인한 것이다. 맞지 않으면 전에 산 것인지, 빠진 기간에 사고판 것인지 모른다
  assert.deepEqual(unchecked([trades[0], { ...trades[1], balanceQty: 0 }]), [])
  for (const [qty, balanceQty] of [[5, 0], [1, 30]]) assert.deepEqual(unchecked([...trades, t('08-01', 'SELL', qty, 600, { ...kiwoom, balanceQty })]), ['가상주식'])
  // 첫 매매에 잔고가 있으면 기초 보유분을 안다
  assert.deepEqual(unchecked([{ ...trades[0], balanceQty: 30 }, { ...trades[1], balanceQty: 20 }]), [])
  // 분할 뒤의 잔고로는 분할 전을 확인할 수 없다
  const split = t('03-01', 'ETC', 20, 0, { ...kiwoom, price: 0, moved: true })
  const after = t('04-01', 'BUY', 1, 50, { ...kiwoom, balanceQty: 31 })
  assert.deepEqual(unchecked([...trades, split, after]), ['가상주식'])
  assert.deepEqual(unchecked([{ ...trades[0], balanceQty: 10 }, { ...trades[1], balanceQty: 0 }, split, after]), [])
  // 그해에 사고팔지 않은 종목은 알리지 않는다
  const other = t('2026-01-01', 'BUY', 1, 100, { ticker: 'Y', name: '다른주식', balanceQty: 1 })
  assert.deepEqual(unchecked([...trades, other], 2026), [])
})

test('51 배당은 세전 금액으로 비교하고 세금을 아는 쪽을 남긴다', () => {
  const div = (tax: number, extra: Partial<Trade> = {}) => t('01-15', 'DIVIDEND', 0, 10 - tax, { price: 0, grossAmount: 10, tax, ...extra })
  const taxed = div(1.54)
  for (const files of [[[taxed], [div(0)]], [[div(0)], [taxed]], [[div(0)], [taxed], [div(0)]]]) {
    const { trades, duplicates } = dedupe(files)
    assert.deepEqual(trades, [taxed])
    assert.equal(duplicates.length, files.length - 1)
  }
  // 한 파일에 두 번 있는 배당은 둘 다 남긴다
  assert.deepEqual([dedupe([[div(0), div(0)], [div(0)]]), dedupe([[div(0)], [div(0), div(0)]])].map((r) => [r.trades.length, r.duplicates.length]), [[2, 1], [2, 1]])
  assert.equal(dedupe([[div(0, { grossAmount: 0.1 + 0.2 })], [div(0, { grossAmount: 0.3 })]]).trades.length, 1)
  assert.equal(dedupe([[div(0)], [div(0, { grossAmount: 10.01 })]]).trades.length, 2)
  // 키움은 잔고를 아는 쪽을 남긴다
  const a = t('01-01', 'BUY', 1, 100, kiwoom)
  for (const files of [[[a], [{ ...a, balanceQty: 3 }]], [[{ ...a, balanceQty: 3 }], [a]]]) assert.equal(dedupe(files).trades[0].balanceQty, 3)
})

test('52 들고 있는지 모르는 매수는 모으는 투자자 판정에서 뺀다', () => {
  const S = { ticker: 'S', name: '분할주식' }
  const keep = Array.from({ length: 6 }, (_, i) => t(`0${i + 1}-01`, 'BUY', 1, 100, { balanceQty: i + 1 }))
  const split = [
    ...Array.from({ length: 10 }, (_, i) => t(`01-${10 + i}`, 'BUY', 1, 100, { ...S, balanceQty: i + 1 })),
    t('05-10', 'BUY', 1, 10, { ...S, balanceQty: 101 }),
    ...[1, 2, 3, 4].map((i) => t(`06-0${i}`, 'SELL', 1, 11, { ...S, balanceQty: 101 - i })),
  ]
  const r = buildReport([byDate([...keep, ...split])])!
  assert.equal(r.coverage.excluded.length, 1)
  assert.equal(r.metrics.heldRatio, 1)
  const hold = axis(r, '보유 기간')
  assert.deepEqual([hold.label, hold.sample], ['모으는', '산 6번'])
  // 분할된 종목뿐이면 모으는지 알 수 없다
  const only = buildReport([split])!
  assert.deepEqual([only.metrics.heldRatio, axis(only, '보유 기간').label], [0, undefined])
  // 분할 전에 판 주식은 판 것으로 센다
  const sold = buildReport([[t('01-01', 'BUY', 4, 400, { balanceQty: 4 }), t('01-05', 'SELL', 1, 110, { balanceQty: 3 }), t('02-01', 'BUY', 1, 10, { balanceQty: 31 }), t('02-02', 'BUY', 3, 300, { ticker: 'Y', balanceQty: 3 })]])!
  assert.equal(sold.metrics.heldRatio, 0.75) // 판 100, 들고 있는 300
})

test('53 검산 오차는 그해 거래와, 그해 매도 손익을 빠지게 한 앞선 매수만 센다', () => {
  const bad = (x: Trade) => ({ ...x, netAmount: x.netAmount + 5 })
  const A = bad(t('2024-01-01', 'BUY', 2, 200, { ticker: 'A' }))
  const trades = [
    A,
    bad(t('2024-01-02', 'BUY', 1, 100, { ticker: 'B' })), // 팔지 않았다
    bad(t('2024-02-01', 'DIVIDEND', 0, 10, { price: 0 })),
    t('2025-03-01', 'SELL', 1, 120, { ticker: 'A' }),
    t('2025-03-02', 'SELL', 1, 120, { ticker: 'A' }), // 같은 매수를 두 번 나눠 팔아도 하나다
    bad(t('2025-04-01', 'BUY', 1, 100, { ticker: 'C' })),
    t('2025-05-01', 'SELL', 1, 120, { ticker: 'C' }),
    bad(t('2026-01-01', 'BUY', 1, 100, { ticker: 'D' })),
  ]
  const fails = (year?: number) => buildReport([trades, [A]], { year })!.coverage.fails
  assert.deepEqual([fails(2024), fails(2025), fails(2026), fails()], [3, 2, 1, 5])
})

test('54 예전에 어긋난 종목은 그해 결과에 영향이 있을 때만 알린다', () => {
  const S = { ...kiwoom, ticker: 'S', name: '분할주식' }
  const old = [t('2024-01-01', 'BUY', 10, 1000, S), t('2024-02-01', 'ETC', 90, 0, { ...S, price: 0, moved: true })]
  const other = [t('2024-03-01', 'BUY', 1, 100, { balanceQty: 1 }), t('2025-03-01', 'BUY', 1, 100, { balanceQty: 2 })]
  const excluded = (trades: Trade[], year: number) => buildReport([byDate(trades)], { year })!.coverage.excluded.length
  assert.equal(excluded([...old, ...other], 2024), 1)
  assert.equal(excluded([...old, ...other], 2025), 0)
  assert.equal(excluded([...old, ...other, t('2025-04-01', 'SELL', 1, 11, S)], 2025), 1) // 그해에 팔았다
  assert.equal(excluded([old[0], { ...old[1], tradeDate: '2025-02-01' }, ...other], 2025), 1) // 그해에 어긋났다
})
