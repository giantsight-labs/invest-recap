import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import type { Line } from '../src/extract.ts'
import { buildReport, dedupe, match, metrics } from '../src/report.ts'
import type { Trade } from '../src/schema.ts'
import { parseToss } from '../src/toss.ts'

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
  assert.equal(r.duplicates, 1)
})

test('7 파일 안의 동일 거래', () => {
  const a = t('01-01', 'BUY', 1, 100)
  const r = dedupe([[a, { ...a, id: 'same#2' }]])
  assert.equal(r.trades.length, 2)
  assert.equal(r.duplicates, 0)
})

test('8 두 계좌의 같은 종목', () => {
  const m = match([t('01-01', 'BUY', 1, 100, { accountMasked: 'A' }), t('01-05', 'SELL', 1, 110, { accountMasked: 'B' })])
  assert.equal(m.closes.length, 1)
  assert.equal(m.closes[0].sell.accountMasked, 'B')
  assert.equal(m.closes[0].holdDays, undefined)
  assert.equal(m.open.length, 1)
  assert.equal(m.open[0].buy.accountMasked, 'A')
})

test('9 매매 결정 묶음', () => {
  const trades = [t('01-01', 'BUY', 1, 100), t('01-01', 'BUY', 1, 101), t('01-01', 'BUY', 1, 102)]
  assert.equal(metrics(trades, match(trades)).buys, 1)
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

test('13 모으기', () => {
  const r = buildReport([['01-01', '02-01', '03-01', '04-01', '05-01', '06-01'].map((d) => t(d, 'BUY', 1, 100))])!
  assert.equal(r.axes.find((a) => a.axis === '보유 기간')?.label, '모으기')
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
  assert.deepEqual(x.byStock, [{ name: '가상주식', pnlKrw: 20000, closes: 1 }])
  assert.deepEqual(x.fees, [{ currency: 'USD', fee: 1, tax: 0 }])
  close(x.feeRatio, 1000 / (100 * 1000 + 110 * 1100))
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
    { winRate: 0.5, returnPct: -5 },
    { winRate: undefined, returnPct: undefined },
    { winRate: 1, returnPct: 50 },
  ])
})

test('20 오래 든 매수분은 손실 대응 근거에 적는다', () => {
  const trades = [
    t('01-01', 'BUY', 1, 100, { ticker: 'A' }),
    t('01-03', 'SELL', 1, 110, { ticker: 'A' }),
    t('01-01', 'BUY', 1, 100, { ticker: 'B' }),
    t('12-01', 'BUY', 1, 100, { ticker: 'C' }), // B는 334일째 보유 중
  ]
  const r = buildReport([trades])!
  assert.equal(r.metrics.openMedian, (334 + 0) / 2)
  assert.match(r.axes.find((a) => a.axis === '손실 대응')!.basis, /팔지 않은 매수분은 중앙값 167일째/)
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
