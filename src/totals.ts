// 거래 → 종목별·증권사별·전체 합계. 순수 함수만 둔다 (개발 기획서 "합계 화면과 내보내기").
// 금액은 모두 거래 통화 그대로다. 통화가 다르면 따로 합친다.
import { dedupe, match, opening, unsure } from './report.ts'
import type { Currency, Trade } from './schema.ts'
import { doubt, type Known, type Linked, unify } from './stock.ts'
import { verify } from './verify.ts'

export type Sums = {
  buyQty: number
  buyAmount: number // 정산금액
  sellQty: number
  sellAmount: number
  realized: number // 원가를 아는 매도의 판 금액 − 원가
  unknownSells: number // 원가를 모르는 매도 수 (조회 기간 전에 산 주식, 검산 오차)
  dividends: number
  fee: number
  tax: number
}

export type Holding = {
  key: string // 통합 종목 키
  name: string
  currency: Currency
  heldQty: number
  heldCost?: number // 남은 주식의 원가 합. 원가를 모르는 주식이 섞이면 없음
  mismatch: boolean // 계산한 수량이 내역서의 잔고와 다르거나, 액면분할·입출고로 수량이 바뀜
  unchecked: boolean // 조회 기간 전에 산 주식이 있었는지 확인하지 못함 (report.ts의 unsure). 손익과 수량이 다를 수 있다
} & Sums

export type AccountTotal = Holding & { broker: Trade['broker']; account: string }
// linked = 사용자가 이 종목에 직접 이어 붙인 종목들
export type StockTotal = Holding & { brokers: Trade['broker'][]; accounts: AccountTotal[]; linked: Linked[] }
export type Totals = {
  stocks: StockTotal[]
  byCurrency: ({ currency: Currency } & Sums)[]
  asOf: string // 남은 수량의 기준일. 마지막 거래일과 to 중 이른 쪽, 거래가 없으면 ''
  ended: boolean // to 뒤에도 거래가 있어 남은 수량이 지금 보유가 아님
}

const EPS = 0.000001
const r6 = (n: number) => Math.round(n * 1e6) / 1e6
export const SUMS = ['buyQty', 'buyAmount', 'sellQty', 'sellAmount', 'realized', 'unknownSells', 'dividends', 'fee', 'tax'] as const
const zero = (): Sums => ({ buyQty: 0, buyAmount: 0, sellQty: 0, sellAmount: 0, realized: 0, unknownSells: 0, dividends: 0, fee: 0, tax: 0 })
const add = (a: Sums, b: Sums) => SUMS.forEach((k) => (a[k] += b[k]))
// 여러 줄을 더할 때 남은 원가는 모두 알 때만 더한다.
const addCost = (a?: number, b?: number) => (a === undefined || b === undefined ? undefined : a + b)
export const avgCost = (h: Holding) => (h.heldQty > EPS && h.heldCost !== undefined ? h.heldCost / h.heldQty : undefined)

// from(YYYY-MM-DD)을 주면 금액·수량 합계와 실현손익은 그날부터 센다. 앞선 거래는 원가와 남은 수량을 맞추는 데만 쓴다.
// to를 주면 그 뒤 거래는 없는 것으로 본다. 남은 수량도 to 기준이다.
// known = 종목 기준표(src/tickers.ts)와 사용자가 직접 이은 종목.
export function buildTotals(files: Trade[][], from = '', to = '9999-12-31', known: Known = {}): Totals {
  const { trades: all, stock, linked } = unify(dedupe(files).trades, known.tickers, known.links) // 보고서와 같은 키와 이름을 쓰도록 자르기 전의 거래로 정한다
  const last = all.at(-1)?.tradeDate ?? '' // dedupe가 날짜순으로 정렬했다
  const trades = all.filter((t) => t.tradeDate <= to)
  const m = match(trades, from, undefined, stock)

  // 증권사·계좌·종목·통화 단위로 먼저 합친다. 원가 짝짓기와 같은 단위다.
  const accounts = new Map<string, AccountTotal & { trades: Trade[] }>()
  const at = (t: Trade) => {
    const k = `${t.broker}|${t.accountMasked}|${stock(t)}|${t.currency}`
    if (!accounts.has(k))
      accounts.set(k, {
        key: stock(t), name: t.name, currency: t.currency, broker: t.broker, account: t.accountMasked,
        heldQty: 0, heldCost: 0, mismatch: false, unchecked: false, trades: [], ...zero(),
      })
    return accounts.get(k)!
  }

  for (const t of trades) {
    if (t.moved) {
      at(t).mismatch = true // 남은 수량은 매매만으로 센 값이라 맞지 않을 수 있다
      at(t).trades.push(t)
    }
    if (t.side === 'ETC') continue
    const a = at(t)
    if (t.side !== 'DIVIDEND') a.trades.push(t) // 남은 수량은 앞선 거래까지 모두 이어서 센다
    if (t.tradeDate < from) continue
    if (t.side === 'DIVIDEND') {
      a.dividends += t.netAmount
      continue
    }
    if (t.side === 'BUY') {
      a.buyQty = r6(a.buyQty + t.qty)
      a.buyAmount += t.netAmount
    } else {
      a.sellQty = r6(a.sellQty + t.qty)
      a.sellAmount += t.netAmount
    }
    a.fee += t.fee
    a.tax += t.tax
  }

  for (const c of m.closes) {
    const a = at(c.sell)
    if (c.cost === undefined) a.unknownSells++
    else a.realized += c.sell.netAmount - c.cost
  }

  // 원가를 아는 남은 매수분. match는 수량이 어긋난 종목의 매수분을 돌려주지 않는다.
  const open = new Map<AccountTotal, { qty: number; cost: number; known: boolean }>()
  for (const o of m.open) {
    const a = at(o.buy)
    const x = open.get(a) ?? { qty: 0, cost: 0, known: true }
    x.qty = r6(x.qty + o.qty)
    x.cost += (o.buy.netAmount * o.qty) / o.buy.qty
    x.known &&= verify(o.buy).status === 'PASS'
    open.set(a, x)
  }

  for (const a of accounts.values()) {
    // 기초 보유분을 거꾸로 세어 시작하고 매 거래의 잔고와 맞춰 본다. 잔고를 모르면 0에서 시작한다(0 아래는 0).
    let held = opening(a.trades)
    a.unchecked = unsure(a.trades)
    for (const t of a.trades) {
      if (t.moved) continue
      held = t.side === 'BUY' ? r6(held + t.qty) : Math.max(0, r6(held - t.qty))
      if (t.balanceQty === undefined) continue
      if (Math.abs(held - t.balanceQty) > EPS) a.mismatch = true
      held = t.balanceQty // 어긋나면 내역서의 잔고를 믿고 이어 간다
    }
    a.heldQty = held
    const o = open.get(a)
    a.heldCost = a.heldQty <= EPS ? 0 : o && o.known && Math.abs(o.qty - a.heldQty) <= EPS ? o.cost : undefined
  }

  // 종목 단위로 묶는다. 이름은 unify가 이미 하나로 맞췄다.
  const stocks = new Map<string, StockTotal>()
  for (const { trades: _, ...a } of accounts.values()) {
    // 그 기간에 사고판 것도, 배당도, 남은 주식도 없으면 뺀다
    if (!a.buyQty && !a.sellQty && !a.dividends && a.heldQty <= EPS) continue
    const k = `${a.key}|${a.currency}`
    const s = stocks.get(k) ?? {
      key: a.key, name: a.name, currency: a.currency, heldQty: 0, heldCost: 0, mismatch: false, unchecked: false, brokers: [], accounts: [], linked: linked.get(a.key) ?? [], ...zero(),
    }
    add(s, a)
    s.heldQty = r6(s.heldQty + a.heldQty)
    s.heldCost = addCost(s.heldCost, a.heldCost)
    s.mismatch ||= a.mismatch
    s.unchecked ||= a.unchecked
    if (!s.brokers.includes(a.broker)) s.brokers.push(a.broker)
    s.accounts.push(a)
    stocks.set(k, s)
  }

  const byCurrency = new Map<Currency, { currency: Currency } & Sums>()
  for (const s of stocks.values()) {
    const c = byCurrency.get(s.currency) ?? { currency: s.currency, ...zero() }
    add(c, s)
    byCurrency.set(s.currency, c)
  }

  return {
    stocks: [...stocks.values()].sort((a, b) => b.buyAmount - a.buyAmount),
    byCurrency: [...byCurrency.values()],
    asOf: last > to ? to : last,
    ended: last > to,
  }
}

// 다른 증권사의 같은 종목일 수 있는데 식별자로 확인하지 못한 종목과, 그 종목과 같을 수 있는 종목들.
// 한 증권사는 같은 종목을 한 이름으로 적으므로, 통화가 같고 증권사가 하나도 겹치지 않는 종목만 후보다.
// 후보가 없는 종목(한 증권사만 올린 경우 등)은 떨어져 있을 수 없어 넣지 않는다.
// 같은 짝이 두 번 나오지 않게, 더 못 믿는 쪽(이름뿐인 종목)에서만 묻는다.
export function loose(totals: Totals): { stock: StockTotal; candidates: StockTotal[] }[] {
  return totals.stocks
    .filter((s) => doubt(s.key) > 0)
    .map((s) => ({
      stock: s,
      candidates: totals.stocks
        .filter((c) => c !== s && c.currency === s.currency && doubt(c.key) <= doubt(s.key) && !c.brokers.some((b) => s.brokers.includes(b)))
        .sort((a, b) => a.name.localeCompare(b.name, 'ko')),
    }))
    .filter((x) => x.candidates.length > 0)
}
