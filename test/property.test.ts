// 지어낸 원장을 많이 만들어, 파일을 어떻게 나누고 저장하든 결과가 같은지 본다.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildReport } from '../src/report.ts'
import { strip } from '../src/save.ts'
import type { Trade } from '../src/schema.ts'
import { buildTotals } from '../src/totals.ts'

// 고정 시드 난수 (mulberry32). 실패하면 같은 원장이 다시 나온다
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
}
const day = (n: number) => new Date(Date.UTC(2025, 9, 1 + n)).toISOString().slice(0, 10)
const DAYS = 500 // 2025년 10월부터 2027년 2월까지

// 한 계좌의 날짜순 거래. 기초 보유분, 분할, 배당이 섞여 있다
function ledger(rand: () => number, broker: 'TOSS' | 'KIWOOM'): Trade[] {
  const int = (n: number) => Math.floor(rand() * n)
  const held = [0, 1, 2].map(() => int(3) * 5)
  const dates = Array.from({ length: 40 }, () => int(DAYS)).sort((a, b) => a - b)
  const trades = dates.map((d, i): Trade => {
    const s = int(3)
    const roll = rand()
    const side = roll < 0.05 ? 'ETC' : roll < 0.15 ? 'DIVIDEND' : roll < 0.6 || !held[s] ? 'BUY' : 'SELL'
    const deal = side === 'BUY' || side === 'SELL'
    const qty = side === 'BUY' ? 1 + int(5) : side === 'SELL' ? 1 + int(held[s]) : side === 'ETC' ? held[s] + 1 : 0
    const price = deal ? 50 + int(100) : 0
    const gross = side === 'DIVIDEND' ? 1 + int(3) : qty * price
    const tax = side === 'DIVIDEND' ? 0.15 * gross : 0
    held[s] += side === 'SELL' ? -qty : side === 'DIVIDEND' ? 0 : qty
    return {
      id: `${broker}-${i}`,
      tradeDate: day(d),
      broker,
      accountMasked: `${broker} 123`,
      ticker: broker === 'TOSS' ? `US000000000${s}` : undefined,
      name: `가상${s}`,
      side,
      qty,
      price,
      currency: 'USD',
      grossAmount: gross,
      fee: 0,
      tax,
      netAmount: gross - tax,
      balanceQty: deal ? held[s] : undefined,
      moved: side === 'ETC' && broker === 'KIWOOM' ? true : undefined,
      source: { file: broker, page: 1, row: i },
    }
  })
  // 키움은 분할 앞의 잔고를 알 수 없다
  return trades.map((t, i) => (broker === 'KIWOOM' && trades.slice(i).some((x) => x.moved && x.name === t.name) ? { ...t, balanceQty: undefined } : t))
}

// 세금과 키움 잔고를 모르는 서류
const poorer = (t: Trade): Trade => ({
  ...t,
  ...(t.side === 'DIVIDEND' ? { tax: 0, netAmount: t.grossAmount } : {}),
  balanceQty: t.broker === 'KIWOOM' ? undefined : t.balanceQty,
})

const FROM = '2026-01-01'
const TO = '2026-12-31'
// 더하는 순서에 따른 부동소수점 차이와 줄 순서는 보지 않는다
const plain = (x: unknown) => JSON.parse(JSON.stringify(x, (k, v) => (['id', 'source', 'account', 'accountMasked'].includes(k) ? undefined : typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v)))
const totals = (files: Trade[][]) => {
  const x = buildTotals(files, FROM, TO)
  const by = (a: { key: string; currency: string }, b: typeof a) => a.key.localeCompare(b.key)
  return plain({ ...x, stocks: x.stocks.map((s) => ({ ...s, brokers: [...s.brokers].sort(), accounts: [...s.accounts].sort((a, b) => a.broker.localeCompare(b.broker)) })).sort(by) })
}

test('파일을 겹치게 나누거나 순서를 바꾸거나 저장해도 결과가 같다', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const rand = random(seed)
    const books = [ledger(rand, 'TOSS'), ledger(rand, 'KIWOOM')]
    const files = books.flatMap((book) => {
      // 날짜로 자르고 앞뒤를 겹친다. 일부는 세금과 잔고를 모르는 서류로 받고, 전체 서류 하나가 더 있다
      const cut = Math.floor(rand() * DAYS)
      const parts = [book.filter((t) => t.tradeDate <= day(cut + 60)), book.filter((t) => t.tradeDate >= day(cut - 30))]
      return [...parts.map((p) => (rand() < 0.5 ? p.map(poorer) : p)), book]
    })
    const shuffled = files.map((f) => ({ f, at: rand() })).sort((a, b) => a.at - b.at).map((x) => x.f)
    const whole = totals(books)
    for (const split of [files, shuffled]) assert.deepEqual(totals(split), whole, `seed ${seed}`)
    assert.equal(buildReport(shuffled)!.coverage.duplicates, files.flat().length - books.flat().length, `seed ${seed}`)

    assert.deepEqual(totals(strip(shuffled)), whole, `seed ${seed}`)
    for (const year of [2026, undefined]) assert.deepEqual(plain(buildReport(strip(shuffled), { year })), plain(buildReport(shuffled, { year })), `seed ${seed}`)
  }
})

test('뒤의 해 파일을 더해도 앞 해의 결과와 경고가 바뀌지 않는다', () => {
  for (let seed = 1; seed <= 30; seed++)
    for (const broker of ['TOSS', 'KIWOOM'] as const) {
      const rand = random(seed)
      const book = ledger(rand, broker)
      // 해마다 따로 받은 서류. 키움은 마지막 해만 잔고가 있거나 모두 없고, 가끔 2026년 끝과 2027년 처음이 비어 있다
      const gap = rand() < 0.5 ? 60 : 0
      const last = rand() < 0.5
      const years = [2025, 2026, 2027].map((y) =>
        book
          .filter((t) => t.tradeDate.startsWith(`${y}-`) && !(t.tradeDate > day(457 - gap) && t.tradeDate < day(457 + gap)))
          .map((t) => (y === 2027 && last ? t : poorer(t))),
      )
      const see = (files: Trade[][], year: number) => {
        const r = buildReport(files, { year })
        const { stocks } = buildTotals(files, `${year}-01-01`, `${year}-12-31`)
        return plain([
          r && [r.metrics.realized, r.metrics.unpriced, r.metrics.heldRatio, r.coverage.unchecked, r.coverage.excluded, r.coverage.fails],
          stocks.map((s) => [s.key, s.realized, s.unknownSells, s.heldQty, s.unchecked, s.mismatch]),
        ])
      }
      for (const [year, n] of [[2025, 1], [2026, 2]]) assert.deepEqual(see(years, year), see(years.slice(0, n), year), `${broker} seed ${seed}`)
    }
})
