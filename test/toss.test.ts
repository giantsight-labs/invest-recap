import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import type { Line } from '../src/extract.ts'
import type { Trade } from '../src/schema.ts'
import { isToss, parseToss } from '../src/toss.ts'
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
