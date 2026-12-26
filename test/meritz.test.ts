import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { isKiwoom } from '../src/brokers/kiwoom.ts'
import { isMeritz, parseMeritz } from '../src/brokers/meritz.ts'
import { parseFile } from '../src/brokers/index.ts'
import type { Line, Trade } from '../src/schema.ts'
import { dedupe } from '../src/report.ts'
import { stockKeys } from '../src/stock.ts'
import { isToss } from '../src/brokers/toss.ts'
import { verify } from '../src/verify.ts'

// 좌표와 줄 구조는 실제 메리츠증권 거래내역 증명서를 따르고, 성명·계좌·종목·금액은 가상이다.
const pages: Line[][] = JSON.parse(readFileSync(new URL('./fixtures/meritz-usd.json', import.meta.url), 'utf8'))
const fixture = (name: string): Line[][] => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'))
const FILE = 'meritz-usd.pdf'

const trade = (page: number, row: number, t: Omit<Trade, 'id' | 'broker' | 'accountMasked' | 'currency' | 'source' | 'fee'>): Trade => ({
  id: `${FILE}#${page}-${row}`,
  broker: 'MERITZ',
  accountMasked: '123*-****-90',
  currency: 'USD',
  fee: 0,
  source: { file: FILE, page, row },
  ...t,
})

const expected: Trade[] = [
  // 2쪽 1행(RP), 4행(예탁금이용료), 5행(입금)은 현금 이동이라 빠지고, 3행은 2행의 입출고 짝이라 보유 수량만 준다.
  trade(2, 2, { tradeDate: '2026-02-02', ticker: 'VAL', name: '가상알루미늄', side: 'BUY', qty: 2, price: 50.25, grossAmount: 100.5, tax: 0, netAmount: 100.5, balanceQty: 2 }),
  // 쪽 끝의 대금 행. 짝(3쪽 1행)은 다음 쪽에 있다.
  trade(2, 6, { tradeDate: '2026-03-10', ticker: 'VAL', name: '가상알루미늄', side: 'SELL', qty: 2, price: 60.1, grossAmount: 120.2, tax: 0, netAmount: 120.2, balanceQty: 0 }),
  trade(3, 2, { tradeDate: '2026-08-10', ticker: 'VSW', name: '가상 소프트웨어', side: 'BUY', qty: 1, price: 300.1, grossAmount: 300.1, tax: 0, netAmount: 300.1, balanceQty: 1 }),
  trade(3, 3, { tradeDate: '2026-09-11', ticker: 'VSW', name: '가상 소프트웨어', side: 'DIVIDEND', qty: 0, price: 0, grossAmount: 1, tax: 0.15, netAmount: 0.85 }),
]

test('메리츠 양식 판별: 토스·키움 양식과 서로 겹치지 않는다', () => {
  assert.ok(isMeritz(pages))
  assert.ok(!isToss(pages) && !isKiwoom(pages))
  assert.ok(!isMeritz(fixture('toss-usd.json')) && !isMeritz(fixture('kiwoom-usd.json')))
  assert.ok(!isMeritz([[]]))
})

test('매매와 배당을 Trade로 바꾸고, 모르는 적요와 짝 없는 입출고 행은 미해석으로 돌린다', () => {
  const { trades, unparsed } = parseMeritz(pages, FILE)
  assert.deepEqual(trades, expected)
  assert.deepEqual(unparsed.map((u) => [u.page, u.lines[0], u.lines[2]]), [
    [3, '2026.10.01', '해외주식권리입고'],
    [3, '2026.10.02', '해외주식매수'],
  ])
})

test('매매와 배당은 반영금액으로 검산을 통과한다', () => {
  const { trades } = parseFile(pages, FILE)!
  assert.deepEqual(trades.map((t) => verify(t).status), ['PASS', 'PASS', 'PASS', 'PASS'])
})

test('종목코드는 이름이 같은 토스 ISIN에 묶이고, 종목코드 없는 키움 거래는 종목코드에 묶인다', () => {
  const base = { ...expected[0], ticker: undefined }
  const toss = { ...base, broker: 'TOSS' as const, ticker: 'US0000000001', name: '가상 알루미늄' }
  const kiwoom = { ...base, broker: 'KIWOOM' as const, name: '가상소프트웨어' }
  const key = stockKeys([...expected, toss, kiwoom])
  assert.deepEqual([expected[0], toss, expected[2], kiwoom].map(key), ['US0000000001', 'US0000000001', 'VSW', 'VSW'])
})

test('매매 행의 아랫줄이나 종목코드가 없으면 버리지 않고 미해석으로 돌린다', () => {
  const y = pages[2].find((l) => l.text.includes('2026.08.10'))!.y
  const inBottom = (l: Line) => l.y >= y + 8 && l.y < y + 30
  for (const gone of [inBottom, (l: Line) => inBottom(l) && l.text.includes('VSW')]) {
    const cut = pages.map((ls, i) => (i === 2 ? ls.filter((l) => !gone(l)) : ls))
    const { trades, unparsed } = parseMeritz(cut, FILE)
    assert.equal(trades.length, expected.length - 1)
    assert.ok(unparsed.some((u) => u.lines[0] === '2026.08.10'))
  }
  // 종목코드가 없는 입금·RP 행은 그대로 빠진다
  assert.equal(parseMeritz(pages, FILE).unparsed.length, 2)
})

test('원화 배당은 검산을 통과한 것만 읽고, 맞지 않으면 unparsed로 알린다', () => {
  // 배당 행의 통화를 비우면 원화 거래다. 금액도 원화처럼 바꾼다
  const y = pages[2].find((l) => l.text.includes('2026.09.11'))!.y
  const read = (net: string) => {
    const texts: Record<string, string> = { USD: '', '1.00': '1,000', '0.15': '154', '0.85': net }
    const won = pages.map((ls, i) =>
      i !== 2 ? ls : ls.map((l) => (l.y >= y - 8 && l.y < y + 30 && l.text.trim() in texts ? { ...l, text: texts[l.text.trim()] } : l)).filter((l) => l.text !== ''),
    )
    const { trades, unparsed } = parseMeritz(won, FILE)
    return { t: trades.find((t) => t.currency === 'KRW'), count: trades.length, unparsed: unparsed.length }
  }
  const ok = read('846')
  assert.deepEqual([ok.t?.side, ok.t?.grossAmount, ok.t?.tax, ok.t?.netAmount, ok.count, ok.unparsed], ['DIVIDEND', 1000, 154, 846, expected.length, 2])
  assert.deepEqual(read('700'), { t: undefined, count: expected.length - 1, unparsed: 3 })
})

test('영문: 열 위치와 종목코드 줄이 달라도 매매와 배당을 읽고, RP·이자·입출금은 뺀다', () => {
  const { trades, unparsed } = parseMeritz(fixture('meritz-en-usd.json'), FILE)
  assert.deepEqual(unparsed, [])
  assert.ok(trades.every((t) => t.accountMasked === '123*-****-90' && t.currency === 'USD'))
  assert.deepEqual(
    trades.map((t) => [t.tradeDate, t.ticker, t.name, t.side, t.qty, t.price, t.fee, t.tax, t.netAmount, t.balanceQty]),
    [
      ['2026-02-02', 'VAL', 'VIRTUAL ALUMINUM', 'BUY', 2, 50.25, 0, 0, 100.5, 2],
      ['2026-03-10', 'VAL', 'VIRTUAL ALUMINUM', 'SELL', 2, 60.1, 0, 0, 120.2, 0], // 짝은 다음 쪽에 있다
      ['2026-08-10', 'VSW', 'VIRTUAL SOFTWARE HOLDINGS', 'BUY', 1, 300.1, 0, 0, 300.1, 1],
      ['2026-09-11', 'VSW', 'VIRTUAL SOFTWARE HOLDINGS', 'DIVIDEND', 0, 0, 0, 0.15, 0.85, undefined],
      ['2026-09-12', 'VSW', 'VIRTUAL SOFTWARE HOLDINGS', 'ETC', 0, 0, 0, 0, 0.05, undefined],
      ['2026-10-05', 'VSW', 'VIRTUAL SOFTWARE HOLDINGS', 'SELL', 1, 310, 0.31, 0.01, 309.68, 0], // 한 건으로 적힌 매도
    ],
  )
})

test('국문과 영문을 함께 넣어도 같은 거래는 한 번만 센다', () => {
  const read = (f: string) => parseMeritz(fixture(f), f).trades.filter((t) => t.side === 'BUY' || t.side === 'SELL')
  const [ko, en] = [read('meritz-usd.json'), read('meritz-en-usd.json')]
  assert.equal(dedupe([ko, en]).duplicates.length, ko.length)
})

test('수수료 행은 수량과 단가가 0일 때만 기타로 남긴다', () => {
  const y = 164 + 42 * 3
  const read = (qty: string) =>
    parseMeritz(fixture('meritz-en-usd.json').map((ls, i) => (i === 2 ? ls.map((l) => (l.y === y && l.x + l.w === 322 ? { ...l, text: qty } : l)) : ls)), FILE)
  assert.deepEqual([read('0').trades.filter((t) => t.side === 'ETC').length, read('0').unparsed.length], [1, 0])
  assert.deepEqual([read('3').trades.filter((t) => t.side === 'ETC').length, read('3').unparsed.length], [0, 1])
})
