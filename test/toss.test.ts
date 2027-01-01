import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import type { Line, Trade } from '../src/schema.ts'
import { isToss, parseToss } from '../src/brokers/toss.ts'
import { buildTotals } from '../src/totals.ts'
import { verify } from '../src/verify.ts'

// 좌표와 줄 구조는 실제 토스증권 달러 거래내역서를 따르고, 성명·계좌·종목·금액은 가상이다.
const pages: Line[][] = JSON.parse(readFileSync(new URL('./fixtures/toss-usd.json', import.meta.url), 'utf8'))
const FILE = 'toss-usd.pdf'

const trade = (page: number, row: number, t: Omit<Trade, 'id' | 'broker' | 'accountMasked' | 'currency' | 'source'>): Trade => ({
  id: `${FILE}#${page}-${row}`,
  broker: 'TOSS',
  accountMasked: '123-**-****89',
  currency: 'USD',
  source: { file: FILE, page, row },
  ...t,
})

const expected: Trade[] = [
  // 제세금이 있는 판매. ISIN이 다음 줄로 내려갔다.
  trade(1, 1, {
    tradeDate: '2025-01-06',
    ticker: 'US00000A1011',
    name: '가상 초단기 국고채 ETF',
    side: 'SELL',
    qty: 20,
    price: 50.1234,
    grossAmount: 1002.468,
    fee: 1,
    tax: 0.03,
    netAmount: 1001.44,
    fxRate: 1466.8,
    balanceQty: 0,
  }),
  trade(1, 2, {
    tradeDate: '2025-01-06',
    ticker: 'US00000B2022',
    name: '가상전자',
    side: 'BUY',
    qty: 5,
    price: 136.52,
    grossAmount: 682.6,
    fee: 0.68,
    tax: 0,
    netAmount: 683.28,
    fxRate: 1466.8,
    balanceQty: 9,
  }),
  // 환율과 소수 수량이 `1,453.40 0.512345` 한 줄로 합쳐졌다.
  trade(1, 3, {
    tradeDate: '2025-02-11',
    ticker: 'US00000C3033',
    name: '가상모터스',
    side: 'BUY',
    qty: 0.512345,
    price: 80.123456,
    grossAmount: 41.050852,
    fee: 0.04,
    tax: 0,
    netAmount: 41.09,
    fxRate: 1453.4,
    balanceQty: 21.512345,
  }),
  // 합쳐지지 않은 소수 수량.
  trade(2, 1, {
    tradeDate: '2025-10-28',
    ticker: 'US00000D4044',
    name: '가상 글로벌 배당 성장 ETF',
    side: 'BUY',
    qty: 0.913561,
    price: 100.65,
    grossAmount: 91.949915,
    fee: 0.09,
    tax: 0,
    netAmount: 92.04,
    fxRate: 1432.5,
    balanceQty: 0.913561,
  }),
  // 종목명 안에 괄호가 있고, ISIN 줄이 달러 줄과 y가 1 어긋난다. 바로 아래에 발급일자가 온다.
  trade(2, 2, {
    tradeDate: '2025-12-31',
    ticker: 'US00000E5055',
    name: '가상 나스닥100(합성) 커버드콜 ETF',
    side: 'BUY',
    qty: 10,
    price: 54.1293,
    grossAmount: 541.293,
    fee: 0.54,
    tax: 0,
    netAmount: 541.83,
    fxRate: 1434.9,
    balanceQty: 16,
  }),
]

test('토스 양식 식별: 제목과 표 머리글이 함께 있어야 한다', () => {
  assert.equal(isToss(pages), true)
  assert.equal(isToss([pages[1]]), false) // 머리글만 있고 제목이 없다
  assert.equal(isToss([]), false)
})

test('골든: fixture → Trade[], 전 행 검산 통과, 미해석 없음', () => {
  const { trades, unparsed } = parseToss(pages, FILE)
  assert.deepEqual(trades, expected)
  assert.deepEqual(unparsed, [])
  for (const t of trades) assert.equal(verify(t).status, 'PASS', t.id)
})

test('숫자 개수가 맞지 않는 거래는 추측하지 않고 unparsed로 돌려준다', () => {
  const cell = (x: number, text: string): Line => ({ x, y: 425, w: 30, h: 9, text })
  const broken = [cell(57, '2025.03.01'), cell(108, '구매'), cell(173, '가상바이오(US00000F6066)'), cell(297, '1,400.00'), cell(356, '3')]
  const { trades, unparsed } = parseToss([[...pages[0], ...broken], pages[1]], FILE)
  assert.deepEqual(trades, expected)
  assert.deepEqual(unparsed, [{ page: 1, lines: broken.map((l) => l.text) }])
})

// 한 거래의 셀. 숫자는 윗줄(원화)과 아랫줄(달러) 순서다.
const row = (date: string, kind: string, name: string, krw: string[], usd: string[] = []): Line[] => {
  const cell = (x: number, y: number, text: string): Line => ({ x, y, w: 30, h: 9, text })
  return [
    cell(57, 425, date), cell(108, 425, kind), ...(name ? [cell(173, 425, name)] : []),
    ...krw.map((t, i) => cell(297 + i * 50, 425, t)), ...usd.map((t, i) => cell(402 + i * 50, 435, `($ ${t})`)),
  ]
}

test('배당: 적힌 금액은 세후이므로 세금을 더해 세전 금액으로 되돌린다', () => {
  const div = row('2025.03.01', '외화증권배당금입금', '가상전자(US00000B2022)',
    ['1,400.00', '0', '11,900', '11,900', '0', '0', '2,100', '0', '0', '140,000'],
    ['8.50', '8.50', '0.00', '0.00', '1.50', '0.00', '100.00'])
  const { trades, unparsed } = parseToss([[...pages[0], ...div]], FILE)
  const t = trades.at(-1)!
  assert.deepEqual(unparsed, [])
  assert.deepEqual([t.side, t.ticker, t.grossAmount, t.tax, t.netAmount, t.balanceQty], ['DIVIDEND', 'US00000B2022', 10, 1.5, 8.5, undefined])
  assert.equal(verify(t).status, 'PASS')
})

test('이자·이체 같은 현금 이동은 원화 표에서도 달러 표에서도 넣지 않고, 못 읽은 거래로도 세지 않는다', () => {
  const zero = Array<string>(10).fill('0')
  const cash = [
    ...row('2025.03.01', '외화이자세금출금', '', zero),
    ...row('2025.03.02', '이체입금', '홍길동', zero),
    ...row('2025.03.03', '외화이자입금', '', zero, Array<string>(7).fill('0.00')),
    ...row('2025.03.04', '이체출금(가상은행)', '홍길동', zero),
    ...row('2025.03.05', '환전원화입금', '', ['1,400.00', ...zero]),
    ...row('2025.03.05', '환전외화출금', '', ['1,400.00', ...zero.slice(1)], Array<string>(7).fill('0.00')),
  ]
  assert.deepEqual(parseToss([[...pages[0], ...cash], pages[1]], FILE), { trades: expected, unparsed: [] })
})

test('원화 표의 주식 매매는 검산을 통과한 것만 읽고, 맞지 않으면 unparsed로 알린다', () => {
  const read = (krw: string[], name = '가상국내전자(A000001)') => {
    const r = parseToss([[...row('2025.03.01', '판매', name, krw), { x: 420, y: 560, w: 20, h: 9, text: '1 / 8' }], ...pages], FILE)
    return { t: r.trades.find((t) => t.currency === 'KRW'), unparsed: r.unparsed.length }
  }
  // 거래수량, 거래대금, 정산금액, 단가, 수수료, 거래세, 제세금, 변제/연체합, 잔고, 잔액
  const nums = ['4', '312,000', '311,394', '78,000', '45', '500', '61', '0', '6', '9,000,000']
  for (const krw of [nums, ['1.00', ...nums]]) {
    const { t, unparsed } = read(krw)
    assert.equal(unparsed, 0)
    assert.deepEqual([t?.side, t?.ticker, t?.name, t?.qty, t?.price, t?.fee, t?.tax, t?.netAmount, t?.balanceQty], ['SELL', '000001', '가상국내전자', 4, 78000, 45, 561, 311394, 6])
  }
  assert.deepEqual(read(nums.with(2, '300,000')), { t: undefined, unparsed: 1 }) // 정산금액이 맞지 않는다
  assert.deepEqual(read(nums.slice(1)), { t: undefined, unparsed: 1 }) // 열이 모자란다
})

test('원화 표의 마지막 거래에 같은 쪽 달러 표의 머리글이 섞이지 않는다', () => {
  const cell = (x: number, y: number, text: string): Line => ({ x, y, w: 30, h: 9, text })
  const won = row('2025.03.01', '구매', '가상국내전자(A000001)', ['2', '20,000', '20,010', '10,000', '10', '0', '0', '0', '2', '500'])
  const head = [cell(57, 470, '달러 거래내역'), cell(57, 500, '거래일자'), cell(108, 500, '거래구분'), cell(173, 500, '종목명(종목코드)'), cell(313, 500, '환율')]
  const { trades, unparsed } = parseToss([[...won, ...head]], FILE)
  assert.deepEqual(unparsed, [])
  assert.deepEqual(trades.map((t) => [t.side, t.name, t.ticker, t.qty, t.tax]), [['BUY', '가상국내전자', '000001', 2, 0]])
})

test('배당세출금: 날짜와 종목이 같은 달러 배당의 세금으로 넣고, 짝이 하나가 아니면 unparsed로 알린다', () => {
  const tax = (date = '2025.03.01', name = '가상전자(US00000B2022)') =>
    row(date, '배당세출금', name, ['0', '2,156', '2,156', '0', '0', '0', '2,156', '0', '0', '100'])
  const div = (withheld = '0.00') =>
    row('2025.03.01', '외화증권배당금입금', '가상전자(US00000B2022)', ['1,400.00', '0', '14,000', '14,000', '0', '0', '0', '0', '0', '140,000'],
      ['10.00', '10.00', '0.00', '0.00', withheld, '0.00', '100.00'])
  const read = (...rows: Line[][]) => {
    const r = parseToss([rows.flat()], FILE)
    for (const t of r.trades) assert.equal(verify(t).status, 'PASS')
    return [r.trades.map((t) => [t.grossAmount, t.tax, t.netAmount]), r.unparsed.length]
  }
  assert.deepEqual(read(tax(), div()), [[[10, 1.54, 8.46]], 0]) // 2,156원 ÷ 1,400원
  assert.deepEqual(read(tax('2025.03.02'), div()), [[[10, 0, 10]], 1]) // 날짜가 다르다
  assert.deepEqual(read(tax(undefined, '가상모터스(US00000C3033)'), div()), [[[10, 0, 10]], 1]) // 종목이 다르다
  assert.deepEqual(read(tax(), div(), div()), [[[10, 0, 10], [10, 0, 10]], 1]) // 배당이 둘이라 고를 수 없다
  assert.deepEqual(read(tax(), div('1.50')), [[[11.5, 1.5, 10]], 1]) // 이미 세금을 뗐다
  assert.deepEqual(read(tax(), tax(), div()), [[[10, 1.54, 8.46]], 1]) // 세금 행이 남는다
})

test('원화+달러 서류와 달러 서류가 겹쳐도 배당은 한 번만, 세금을 뗀 금액으로 센다', () => {
  const tax = row('2025.03.01', '배당세출금', '가상전자(US00000B2022)', ['0', '2,156', '2,156', '0', '0', '0', '2,156', '0', '0', '100'])
  const div = row('2025.03.01', '외화증권배당금입금', '가상전자(US00000B2022)', ['1,400.00', '0', '14,000', '14,000', '0', '0', '0', '0', '0', '140,000'],
    ['10.00', '10.00', '0.00', '0.00', '0.00', '0.00', '100.00'])
  const both = parseToss([[...tax, ...div]], '전체.pdf').trades
  const usd = parseToss([div], '달러.pdf').trades
  for (const files of [[both, usd], [usd, both]]) assert.deepEqual(buildTotals(files).byCurrency.map((c) => c.dividends), [8.46])
})
