import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { isKiwoom, parseKiwoom } from '../src/brokers/kiwoom.ts'
import { parseFile } from '../src/brokers/index.ts'
import type { Line, Trade } from '../src/schema.ts'
import { isToss } from '../src/brokers/toss.ts'
import { verify } from '../src/verify.ts'

// 좌표와 줄 구조는 실제 키움증권 잔고 및 거래 명세서를 따르고, 성명·계좌·종목·금액은 가상이다.
const pages: Line[][] = JSON.parse(readFileSync(new URL('./fixtures/kiwoom-usd.json', import.meta.url), 'utf8'))
const FILE = 'kiwoom-usd.pdf'

const trade = (page: number, row: number, t: Omit<Trade, 'id' | 'broker' | 'accountMasked' | 'currency' | 'source'>): Trade => ({
  id: `${FILE}#${page}-${row}`,
  broker: 'KIWOOM',
  accountMasked: '12**-**34-56',
  currency: 'USD',
  source: { file: FILE, page, row },
  ...t,
})

const expected: Trade[] = [
  // 2쪽 1행(원화대용해지입금)은 종목명이 없는 현금 이동이라 빠진다.
  trade(2, 2, { tradeDate: '2026-01-02', name: '가상전자', side: 'BUY', qty: 0.005, price: 200, grossAmount: 1, fee: 0, tax: 0, netAmount: 1 }),
  trade(2, 3, { tradeDate: '2026-01-05', name: '가상닷컴', side: 'BUY', qty: 1, price: 150.25, grossAmount: 150.25, fee: 0.11, tax: 0, netAmount: 150.36 }),
  // 쪽 아래 발급 시각이 마지막 거래 뒤에 붙어 나온다.
  trade(2, 4, { tradeDate: '2026-02-10', name: '가상닷컴', side: 'SELL', qty: 1, price: 1205.5, grossAmount: 1205.5, fee: 0.14, tax: 0.01, netAmount: 1205.35 }),
  trade(3, 1, { tradeDate: '2026-03-02', name: '가상전자', side: 'DIVIDEND', qty: 0, price: 0, grossAmount: 0.27, fee: 0, tax: 0, netAmount: 0.27 }),
  // 3쪽 2행(세금외화매도)은 이름에 "매도"가 있지만 현금 이동이다.
  trade(3, 3, { tradeDate: '2026-03-04', name: '가상전자', side: 'ETC', qty: 13, price: 294.5306, grossAmount: 0, fee: 0, tax: 0, netAmount: 0 }),
]

test('키움 양식 판별: 토스 양식과 서로 겹치지 않는다', () => {
  assert.ok(isKiwoom(pages))
  assert.ok(!isToss(pages))
  assert.ok(!isKiwoom([[]]))
})

test('거래를 Trade로 바꾸고, 숫자가 모자란 거래는 미해석으로 돌린다', () => {
  const { trades, unparsed } = parseKiwoom(pages, FILE)
  assert.deepEqual(trades, expected)
  assert.equal(unparsed.length, 1)
  assert.equal(unparsed[0].page, 3)
  assert.equal(unparsed[0].lines[0], '2026/03/05')
})

test('매매와 배당은 검산을 통과한다', () => {
  const { trades } = parseFile(pages, FILE)!
  assert.deepEqual(trades.map((t) => verify(t).status), ['PASS', 'PASS', 'PASS', 'PASS', 'SKIP'])
})

test('수량이 있는 매매 아닌 행은 수량 변화로 표시하고, 온주 전환은 표시하지 않는다', () => {
  const as = (kind: string) =>
    parseKiwoom(pages.map((ls) => ls.map((l) => (l.text === '대체온주전환입고' ? { ...l, text: kind } : l))), FILE).trades.at(-1)!
  assert.equal(as('대체온주전환입고').moved, undefined)
  assert.equal(as('주식병합입고').moved, true)
})
