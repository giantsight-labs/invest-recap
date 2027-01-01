// 개발 화면(pnpm dev) 전용 가상 데이터. 주소에 ?mock=케이스를 붙이면 파일을 넣은 뒤의 화면을 바로 본다. 배포 번들에는 들어가지 않는다.
// 성명·계좌·종목·금액은 모두 지어낸 값이다. 규칙을 바꾸는 곳이 아니라 화면을 눈으로 확인하는 곳이다.
import type { Item } from './Result.tsx'
import type { Trade, Unparsed } from './schema.ts'
import { maskAccount } from './schema.ts'

const STOCKS = {
  E: ['가상전자', 'US00000A1011'],
  M: ['가상모터스', 'US00000B2022'],
  L: ['가상 반도체 3배 레버리지 ETF', 'US00000C3033'],
  B: ['가상바이오', 'US00000D4044'],
  C: ['가상 나스닥100(합성) 커버드콜 ETF', 'US00000E5055'],
  S: ['가상소프트', 'US00000F6066'],
} as const
type Key = keyof typeof STOCKS

// 날짜(월-일), 구분, 종목, 수량, 단가(달러), 환율
type Row = [string, 'B' | 'S', Key, number, number, number]
const ROWS: Row[] = [
  ['01-06', 'S', 'E', 4, 136.5, 1466.8],
  ['01-06', 'B', 'S', 5, 210.4, 1466.8],
  ['01-15', 'B', 'B', 8, 45.2, 1458.3],
  ['01-22', 'B', 'L', 20, 31.15, 1440.5],
  ['01-24', 'S', 'L', 20, 33.4, 1437.2],
  ['02-03', 'B', 'B', 6, 39.8, 1462.1],
  ['02-11', 'B', 'M', 0.512345, 80.123456, 1453.4],
  ['02-18', 'B', 'S', 3, 228.9, 1443],
  ['03-04', 'B', 'L', 15, 29.6, 1461.5],
  ['03-07', 'S', 'L', 15, 27.9, 1463.8],
  ['03-14', 'B', 'B', 10, 35.1, 1452.6],
  ['03-26', 'B', 'C', 10, 52.4, 1466.9],
  ['04-04', 'S', 'B', 24, 33.2, 1467.4],
  ['04-09', 'B', 'E', 3, 118.3, 1484.1],
  ['04-09', 'B', 'M', 1.25, 62.4, 1484.1],
  ['04-22', 'B', 'L', 25, 22.8, 1432.7],
  ['04-28', 'S', 'L', 25, 26.1, 1435.9],
  ['05-13', 'B', 'E', 2, 129.8, 1398.2],
  ['05-20', 'S', 'S', 4, 241.6, 1393.5],
  ['06-02', 'B', 'C', 5, 54.1, 1376.8],
  ['06-16', 'B', 'B', 15, 30.25, 1361.4],
  ['06-27', 'S', 'E', 8, 142.7, 1360.8],
  ['07-08', 'B', 'M', 0.835, 71.2, 1371.2],
  ['07-21', 'S', 'B', 15, 26.4, 1383.6],
  ['08-05', 'B', 'L', 30, 34.7, 1388.9],
  ['08-07', 'S', 'L', 30, 33.85, 1390.1],
  ['08-19', 'B', 'S', 2, 198.3, 1394.5],
  ['09-03', 'S', 'M', 1, 78.9, 1391.7],
  ['09-15', 'S', 'C', 6, 57.8, 1389.2],
  ['09-25', 'B', 'E', 1.5, 151.2, 1402.6],
  ['10-10', 'B', 'B', 12, 28.1, 1423.5],
  ['10-20', 'S', 'S', 4, 183.4, 1426.1],
  ['10-28', 'B', 'C', 4, 55.6, 1432.5],
  ['11-06', 'B', 'B', 8, 24.9, 1453.2],
  ['11-14', 'S', 'E', 3, 158.4, 1461.7],
  ['11-24', 'B', 'L', 20, 41.3, 1475.8],
  ['12-01', 'S', 'L', 20, 44.05, 1470.4],
  ['12-09', 'S', 'B', 20, 27.6, 1468.9],
]

const r2 = (n: number) => Math.round(n * 100) / 100
const r6 = (n: number) => Math.round(n * 1e6) / 1e6
const ACCOUNT = maskAccount('123-45-678989')

// 검산(verify)을 통과하게 수수료·세금·정산금액을 채운 달러 거래 하나
function usd(file: string, i: number, year: number, [md, side, name, isin, qty, price, fx]: [string, 'B' | 'S', string, string, number, number, number]): Trade {
  const gross = r6(qty * price)
  const fee = r2(gross * 0.001)
  const tax = side === 'S' ? r2(gross * 0.0000278) : 0
  return {
    id: `${file}#1-${i}`,
    tradeDate: `${year}-${md}`,
    broker: 'TOSS',
    accountMasked: ACCOUNT,
    ticker: isin,
    name,
    side: side === 'B' ? 'BUY' : 'SELL',
    qty,
    price,
    currency: 'USD',
    grossAmount: gross,
    fee,
    tax,
    netAmount: r2(side === 'B' ? gross + fee + tax : gross - fee - tax),
    fxRate: fx,
    source: { file, page: 1, row: i },
  }
}

// 토스처럼 매매마다 거래 후 잔고를 적는다. 산 것보다 많이 판 종목은 모자란 만큼을 기초 보유분으로 둔다.
function balanced(trades: Trade[]): Trade[] {
  const net = new Map<string, number>()
  const low = new Map<string, number>()
  const after = trades.map((t) => {
    const n = r6((net.get(t.name) ?? 0) + (t.side === 'BUY' ? t.qty : -t.qty))
    net.set(t.name, n)
    low.set(t.name, Math.min(n, low.get(t.name) ?? 0))
    return n
  })
  return trades.map((t, i) => ({ ...t, balanceQty: r6(after[i] - low.get(t.name)!) }))
}

// 판 가격만 바꿔 이익·손실 케이스를 만든다
const sellAt = (k: number): Row[] => ROWS.map(([d, s, n, q, p, f]): Row => [d, s, n, q, s === 'S' ? r2(p * k) : p, f])

const base = (file: string, year = 2026, rows: Row[] = sellAt(1.15)) =>
  balanced(rows.map(([md, side, k, qty, price, fx], i) => usd(file, i, year, [md, side, STOCKS[k][0], STOCKS[k][1], qty, price, fx])))

// 달러 배당 두 번. 세금 15%를 떼고 받은 금액이라 검산이 맞는다.
const dividends = (file: string): Trade[] =>
  ([['06-20', 'C', 9.75], ['12-18', 'C', 12.4]] as const).map(([md, k, gross], i) => ({
    id: `${file}#2-${i}`,
    tradeDate: `2026-${md}`,
    broker: 'TOSS',
    accountMasked: ACCOUNT,
    ticker: STOCKS[k][1],
    name: STOCKS[k][0],
    side: 'DIVIDEND',
    qty: 0,
    price: 0,
    currency: 'USD',
    grossAmount: gross,
    fee: 0,
    tax: r2(gross * 0.15),
    netAmount: r2(gross - r2(gross * 0.15)),
    fxRate: 1400,
    source: { file, page: 2, row: i },
  }))

// 원화 거래 (키움). 금액은 모두 정수라 검산이 맞는다.
function krw(): Trade[] {
  const rows: [string, 'B' | 'S', number, number][] = [
    ['02-10', 'B', 10, 70000],
    ['05-12', 'S', 10, 78000],
    ['08-04', 'B', 5, 66000],
    ['11-18', 'S', 5, 61000],
  ]
  const trades = rows.map(([md, side, qty, price], i): Trade => {
    const gross = qty * price
    const fee = Math.round(gross * 0.00015)
    const tax = side === 'S' ? Math.round(gross * 0.0018) : 0
    return {
      id: `키움.pdf#1-${i}`,
      tradeDate: `2026-${md}`,
      broker: 'KIWOOM',
      accountMasked: maskAccount('777-12-345678'),
      ticker: '000000',
      name: '가상국내전자',
      side: side === 'B' ? 'BUY' : 'SELL',
      qty,
      price,
      currency: 'KRW',
      grossAmount: gross,
      fee,
      tax,
      netAmount: side === 'B' ? gross + fee + tax : gross - fee - tax,
      source: { file: '키움.pdf', page: 1, row: i },
    }
  })
  return balanced(trades)
}

// 달러 거래 (키움). 식별자와 환율이 없고, 종목 이름이 토스와 다르다.
const kiwoomUsd = (rows: readonly (readonly [string, 'B' | 'S', string, number, number])[]): Trade[] =>
  rows.map(([md, side, name, qty, price], i) => {
    const { ticker: _, fxRate: __, ...t } = usd('키움-달러.pdf', i, 2026, [md, side, name, '', qty, price, 0])
    return { ...t, broker: 'KIWOOM', accountMasked: maskAccount('777-12-345678') }
  })
const SPLIT = [['02-12', 'B', '가상 일렉트로닉스', 3, 120], ['07-08', 'S', '가상 일렉트로닉스', 1, 140], ['03-03', 'B', '가상 모터스 ADR', 2, 70]] as const
// 조회 종료일이 발급일과 달라 잔고가 없는 서류. 전에 산 주식이 있었어도 알 수 없다
const UNCHECKED = [['02-12', 'B', '가상전자', 10, 200], ['03-05', 'B', '가상모터스', 4, 70], ['05-20', 'S', '가상전자', 10, 210], ['06-11', 'B', '가상바이오', 6, 33], ['08-14', 'S', '가상모터스', 4, 64], ['09-22', 'B', '가상전자', 3, 225]] as const

// 종목 12개: 사고 팔기를 한 번씩, 손익이 갈리게
function many(): Trade[] {
  const trades = Array.from({ length: 12 }, (_, n) => {
    const name = `가상종목${String(n + 1).padStart(2, '0')}`
    const isin = `US${String(n).padStart(9, '0')}1`
    const buy = 50 + n * 7
    const sell = Math.round(buy * (n % 3 === 0 ? 0.8 : 1.25) * 100) / 100
    const m = String((n % 11) + 1).padStart(2, '0')
    return [
      usd('many.pdf', n * 2, 2026, [`${m}-05`, 'B', name, isin, 3, buy, 1400]),
      usd('many.pdf', n * 2 + 1, 2026, [`${m}-20`, 'S', name, isin, 3, sell, 1410]),
    ]
  }).flat()
  return balanced(trades)
}

let id = 0
const pdf = (name: string, trades: Trade[], unparsed: Unparsed[] = []): Item => {
  const i = id++
  return { id: i, name, bytes: new Uint8Array(), result: { id: i, kind: 'pdf', pages: [] }, parsed: { trades, unparsed } }
}
const other = (name: string, result: (i: number) => NonNullable<Item['result']>, parsed: Item['parsed'] = null): Item => {
  const i = id++
  return { id: i, name, bytes: new Uint8Array(), result: result(i), parsed }
}

export const CASES: Record<string, () => Item[]> = {
  // 정상(이익): 토스 2026년 한 파일, 판 가격을 15% 높임. 배당도 두 번 받음
  ok: () => [pdf('토스증권-2026.pdf', [...base('토스증권-2026.pdf', 2026, sellAt(1.15)), ...dividends('토스증권-2026.pdf')])],
  // 손실: 판 가격을 25% 낮춤
  loss: () => [pdf('토스증권-2026.pdf', base('토스증권-2026.pdf', 2026, sellAt(0.75)))],
  // 해외와 국내를 모두 거래함: 결산을 나눠 본다
  mixed: () => [pdf('토스증권-2026.pdf', base('토스증권-2026.pdf')), pdf('키움.pdf', krw())],
  // 토스와 키움에서 같은 종목을 샀는데 이름이 달라 따로 나온다: 통합 합계에서 직접 잇는다
  split: () => [pdf('토스증권-2026.pdf', base('토스증권-2026.pdf')), pdf('키움-달러.pdf', balanced(kiwoomUsd(SPLIT)))],
  // 2026년 거래와 2027년 1월 거래 두 건: 2026년 결산이 먼저 나온다
  'two-years': () => {
    const file = '토스증권-2026~2027.pdf'
    const next = [usd(file, 90, 2027, ['01-05', 'S', ...STOCKS.S, 2, 228.4, 1441.2]), usd(file, 91, 2027, ['01-07', 'B', ...STOCKS.E, 3, 149.9, 1446.5])]
    return [pdf(file, balanced([...base(file), ...next]))]
  },
  // 잔고가 없는 키움 달러 서류: 기초 보유분을 확인하지 못한 종목을 알린다
  unchecked: () => [pdf('키움-달러.pdf', kiwoomUsd(UNCHECKED))],
  // 국내주식만 거래함
  krw: () => [pdf('키움.pdf', krw())],
  // 표본 부족: 거래 세 건
  few: () => [pdf('토스증권-2026.pdf', base('토스증권-2026.pdf', 2026, [ROWS[1], ROWS[2], ROWS[12]]))],
  // 종목 12개
  many: () => [pdf('many.pdf', many())],
  // 2025년 내역서만: 2025년 결산이 나온다
  'no-year': () => [pdf('토스증권-2025.pdf', base('토스증권-2025.pdf', 2025))],
  // 검산 오차와 읽지 못한 거래
  unparsed: () => {
    const t = base('토스증권-2026.pdf')
    t[4] = { ...t[4], netAmount: t[4].netAmount + 3.2 }
    return [pdf('토스증권-2026.pdf', t, [{ page: 2, lines: ['2026.03.04', '판매', '가상전자', '3', '(오류로 열 수가 맞지 않는 줄)'] }])]
  },
  // 잠긴 파일
  locked: () => [pdf('토스증권-2026.pdf', base('토스증권-2026.pdf')), other('키움-잠김.pdf', (i) => ({ id: i, kind: 'need-password' }))],
  // 모르는 양식
  unknown: () => [other('다른증권사.pdf', (i) => ({ id: i, kind: 'pdf', pages: [[{ x: 40, y: 60, w: 200, h: 12, text: 'OO증권 거래내역서' }]] }))],
  // 파서가 읽다가 멈춤
  crash: () => [
    {
      ...other('토스-멈춤.pdf', (i) => ({ id: i, kind: 'pdf', pages: [[{ x: 40, y: 60, w: 200, h: 12, text: '홍길동 123-45-678989 가상전자' }]] })),
      crash: { broker: 'TOSS', at: 'TypeError toss.ts:1:1', page: 1 },
    },
  ],
  // 열기 실패
  error: () => [other('깨진파일.pdf', (i) => ({ id: i, kind: 'error', message: 'Error: cannot open document' }))],
  // 읽는 중
  pending: () => [{ id: id++, name: '토스증권-2026.pdf', bytes: new Uint8Array() }],
}

// 개발 화면에서만 주소의 ?mock= 케이스를 파일 목록으로 돌려준다. 그 밖에는 빈 목록.
export function seed(): Item[] {
  if (!import.meta.env.DEV) return []
  const name = new URLSearchParams(location.search).get('mock')
  id = 0
  return (name && CASES[name]?.()) || []
}
