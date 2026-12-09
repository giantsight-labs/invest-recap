// 거래 → 투자 성향 보고서. 순수 함수만 둔다 (개발 기획서 "투자 성향 보고서").
import type { Currency, Trade } from './schema.ts'
import { verify } from './verify.ts'

// 유형 구간. 실제 내역서를 돌려 본 뒤 이 값만 고친다. [a, b] = a 이하 | b 이하 | 그 초과
export const RULES = {
  flatPct: 1, // 수익률 ±1% 이내는 본전
  minCloses: 5, // 보유 기간 축 판정에 필요한 매도 수
  minEach: 3, // 손실 대응 축 판정에 필요한 손절·익절 각각의 수
  minAdds: 5, // 매수 방식 축 판정에 필요한 추가 매수 수
  perMonth: [2, 10], // 느긋한 | 꾸준한 | 활발한
  holdDays: [7, 90], // 단타 | 스윙 | 장기
  wait: [0.7, 1.5], // 칼손절 | 균형 | 버티기
  addDown: [0.4, 0.6], // 불타기 | 혼합 | 물타기
  top3: 0.7, // 이상이면 집중
  accumulate: 0.8, // 매수 금액 중 보유 비율이 이 이상이면 모으기
  staleRatio: 2, // 보유 중 경과일 중앙값이 매도 보유일 중앙값의 이 배수 이상이면 근거에 적는다
} as const

type Lot = { buy?: Trade; qty: number; cost?: number; costKrw?: number }
// buy 없음 = 조회 기간 전에 산 기초 보유분, cost 없음 = 원가 불명

export type Close = {
  sell: Trade
  holdDays?: number // 소진한 매수분의 취득일을 모두 알 때만
  returnPct?: number // 소진한 매수분의 원가를 모두 알고, 매도가 검산을 통과할 때만
  cost?: number // returnPct와 함께 채운다. 거래 통화 기준 원가
  costKrw?: number // 매수일 환율로 환산한 원가
}
export type Reentry = { sell: Trade; buy: Trade } // 전량 매도와 그 뒤 첫 매수
export type OpenLot = { buy: Trade; qty: number; heldDays: number }
export type Excluded = { name: string; reason: string }

export type Matched = {
  closes: Close[]
  open: OpenLot[]
  excluded: Excluded[] // 수량이 잔고와 어긋난 날부터 분석에서 뺀 종목
  addDown: number // 보유분 평균 단가보다 싸게 산 추가 매수 횟수
  addUp: number // 비싸게 산 추가 매수 횟수
  reentries: Reentry[]
}

export type Metrics = {
  buys: number // 매매 결정 횟수 (같은 날 같은 종목 같은 방향은 한 번)
  sells: number
  tradingDays: number
  perMonth: number
  byMonth: { month: string; buys: number; sells: number }[]
  holdMedian?: number
  holdBuckets: [number, number, number] // 7일 이하, 90일 이하, 그 이상
  longest?: Close
  shortest?: Close
  best?: Close
  worst?: Close
  oldestOpen?: OpenLot
  heldRatio: number // 매수 금액 중 아직 보유 중인 비율
  cuts: number
  wins: number
  flats: number
  avgCutPct?: number // 매도 금액 가중 평균. 소수점 매도 한 건이 큰 매도와 같은 한 표가 되지 않게 한다
  avgWinPct?: number
  waitRatio?: number // 손절 평균 보유일 ÷ 익절 평균 보유일 (매도 금액 가중)
  addDownRatio?: number
  tickers: number
  top3Share: number
  reentries: number
  reentryGap?: number // 전량 매도부터 재매수까지 일수의 중앙값
  reentryDiffPct?: number // 재매수 단가가 직전 매도 단가보다 몇 % 높았나 (평균)
  openMedian?: number // 보유 중 매수분 경과일의 중앙값
  // 성과. 원가를 아는 매도(cuts + wins + flats건)만 합친다.
  realized: { currency: Currency; pnl: number; cost: number }[]
  realizedKrw?: { pnl: number; cost: number; fx: number } // 매수일·매도일 환율로 환산. fx = 그중 환율 변동분
  byStock: { name: string; pnlKrw: number; closes: number }[] // 원화 실현손익이 큰 순
  byHold: { winRate?: number; returnPct?: number }[] // holdBuckets와 같은 구간
  fees: { currency: Currency; fee: number; tax: number }[]
  feeRatio: number // (수수료 + 제세금) ÷ 거래대금
  buyFx?: number // 금액 가중 평균 환율 (환율이 적힌 거래만)
  sellFx?: number
}

export type Axis = { axis: string; label?: string; basis: string } // label 없음 = 표본 부족

export type Report = {
  coverage: {
    from: string // 첫 거래일
    to: string // 마지막 거래일
    accounts: number
    trades: number
    duplicates: number
    sells: number // 매도 거래 수
    analyzed: number // 보유일을 계산한 매도 수
    excluded: Excluded[]
  }
  metrics: Metrics
  axes: Axis[]
}

const EPS = 0.000001
const r6 = (n: number) => Math.round(n * 1e6) / 1e6 // 소수점 주식 수량
const days = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 864e5 // YYYY-MM-DD는 UTC로 해석된다
const stock = (t: Trade) => t.ticker ?? t.name
const isDeal = (t: Trade) => t.side === 'BUY' || t.side === 'SELL'
const krw = (t: Trade, amount = t.netAmount) => amount * (t.fxRate ?? 1)
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)
const avg = (xs: number[]) => (xs.length ? sum(xs) / xs.length : undefined)

function median(xs: number[]): number | undefined {
  if (!xs.length) return undefined
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

function extreme<T>(xs: T[], value: (x: T) => number | undefined, sign: 1 | -1): T | undefined {
  let best: T | undefined
  for (const x of xs) {
    const v = value(x)
    if (v !== undefined && (best === undefined || sign * (v - value(best)!) > 0)) best = x
  }
  return best
}

export function dedupe(files: Trade[][]): { trades: Trade[]; duplicates: number } {
  const seen = new Set<string>()
  const trades: Trade[] = []
  let duplicates = 0
  for (const file of files) {
    const keys = file.map((t) =>
      [t.broker, t.accountMasked, t.tradeDate, stock(t), t.side, t.qty, t.netAmount, t.balanceQty].join('|'),
    )
    // 앞선 파일에 있던 거래만 뺀다. 한 파일 안의 같은 키는 실제로 두 번 체결된 거래일 수 있다.
    file.forEach((t, i) => (seen.has(keys[i]) ? duplicates++ : trades.push(t)))
    keys.forEach((k) => seen.add(k))
  }
  trades.sort((a, b) => a.tradeDate.localeCompare(b.tradeDate)) // 안정 정렬: 같은 날은 파일·행 순서 유지
  return { trades, duplicates }
}

export function match(trades: Trade[]): Matched {
  const out: Matched = { closes: [], open: [], excluded: [], addDown: 0, addUp: 0, reentries: [] }
  const lastDate = trades.reduce((d, t) => (t.tradeDate > d ? t.tradeDate : d), '')
  const groups = new Map<string, Trade[]>()
  for (const t of trades.filter(isDeal)) {
    const k = `${t.broker}|${t.accountMasked}|${stock(t)}`
    if (!groups.has(k)) groups.set(k, [])
    groups.get(k)!.push(t)
  }

  for (const group of groups.values()) {
    const lots: Lot[] = []
    const closes: Close[] = []
    let held = 0
    let lastSell: Trade | undefined
    let mismatchAt = ''

    const first = group[0]
    if (first.balanceQty !== undefined) {
      const base = r6(first.balanceQty - (first.side === 'BUY' ? first.qty : -first.qty))
      if (base > 0) {
        lots.push({ qty: base })
        held = base
      }
    }

    for (const t of group) {
      // 액면분할·입출고처럼 내역에 없는 수량 변화. 이 거래부터는 짝을 믿을 수 없어 멈추고, 앞선 매도는 살린다.
      const after = t.side === 'BUY' ? r6(held + t.qty) : Math.max(0, r6(held - t.qty))
      if (t.balanceQty !== undefined && Math.abs(after - t.balanceQty) > EPS) {
        mismatchAt = t.tradeDate
        break
      }
      if (t.side === 'BUY') {
        const known = lots.filter((l) => l.cost !== undefined)
        const knownQty = sum(known.map((l) => l.qty))
        if (knownQty > EPS) {
          const average = sum(known.map((l) => l.cost!)) / knownQty
          const unit = t.netAmount / t.qty
          if (unit < average) out.addDown++
          else if (unit > average) out.addUp++
        }
        if (held <= EPS && lastSell) out.reentries.push({ sell: lastSell, buy: t })
        const ok = verify(t).status === 'PASS'
        lots.push({ buy: t, qty: t.qty, cost: ok ? t.netAmount : undefined, costKrw: ok ? krw(t) : undefined })
      } else {
        let left = t.qty
        let daySum = 0
        let costSum = 0
        let krwSum = 0
        let knowDays = true
        let knowCost = true
        while (left > EPS && lots.length) {
          const lot = lots[0]
          const take = Math.min(lot.qty, left)
          if (lot.buy) daySum += take * days(lot.buy.tradeDate, t.tradeDate)
          else knowDays = false
          if (lot.cost !== undefined) {
            const c = (lot.cost * take) / lot.qty
            const k = (lot.costKrw! * take) / lot.qty
            costSum += c
            krwSum += k
            lot.cost -= c
            lot.costKrw! -= k
          } else knowCost = false
          lot.qty = r6(lot.qty - take)
          left = r6(left - take)
          if (lot.qty <= EPS) lots.shift()
        }
        // lots가 모자라면 나머지는 기초 보유분이다 (잔고를 주지 않는 증권사).
        if (left > EPS) knowDays = knowCost = false
        const priced = knowCost && costSum > 0 && verify(t).status === 'PASS'
        closes.push({
          sell: t,
          holdDays: knowDays ? daySum / t.qty : undefined,
          returnPct: priced ? ((t.netAmount - costSum) / costSum) * 100 : undefined,
          cost: priced ? costSum : undefined,
          costKrw: priced ? krwSum : undefined,
        })
        lastSell = t
      }
      held = after
    }

    out.closes.push(...closes)
    if (mismatchAt) {
      out.excluded.push({ name: first.name, reason: `${mismatchAt}부터 수량 불일치` })
      continue
    }
    for (const l of lots) if (l.buy) out.open.push({ buy: l.buy, qty: l.qty, heldDays: days(l.buy.tradeDate, lastDate) })
  }
  return out
}

export function metrics(trades: Trade[], m: Matched): Metrics {
  const deals = trades.filter(isDeal)

  // 같은 날 같은 종목을 여러 번 나눠 산 것은 매매 결정 하나로 센다.
  const decisions = new Map<string, Trade>()
  for (const t of deals) decisions.set(`${t.broker}|${t.accountMasked}|${t.tradeDate}|${stock(t)}|${t.side}`, t)
  const counted = [...decisions.values()]
  const buys = counted.filter((t) => t.side === 'BUY').length
  const sells = counted.length - buys

  const byMonth: Metrics['byMonth'] = []
  if (deals.length) {
    const [fy, fm] = deals[0].tradeDate.split('-').map(Number)
    const [ly, lm] = deals.at(-1)!.tradeDate.split('-').map(Number)
    for (let i = 0; i <= (ly - fy) * 12 + lm - fm; i++) {
      const y = fy + Math.floor((fm - 1 + i) / 12)
      byMonth.push({ month: `${y}-${String(((fm - 1 + i) % 12) + 1).padStart(2, '0')}`, buys: 0, sells: 0 })
    }
    const at = new Map(byMonth.map((b) => [b.month, b]))
    for (const t of counted) at.get(t.tradeDate.slice(0, 7))![t.side === 'BUY' ? 'buys' : 'sells']++
  }

  const timed = m.closes.filter((c) => c.holdDays !== undefined)
  const holds = timed.map((c) => c.holdDays!)
  const [d1, d2] = RULES.holdDays
  const priced = m.closes.filter((c) => c.returnPct !== undefined)
  const cutCloses = priced.filter((c) => c.returnPct! <= -RULES.flatPct)
  const winCloses = priced.filter((c) => c.returnPct! >= RULES.flatPct)
  // 매도 금액(원화 환산)으로 가중한 평균. 값이 없는 매도는 뺀다.
  const wavg = (cs: Close[], value: (c: Close) => number | undefined) => {
    let total = 0
    let weight = 0
    for (const c of cs) {
      const v = value(c)
      if (v === undefined) continue
      total += v * krw(c.sell)
      weight += krw(c.sell)
    }
    return weight ? total / weight : undefined
  }
  const cutHold = wavg(cutCloses, (c) => c.holdDays)
  const winHold = wavg(winCloses, (c) => c.holdDays)

  // 성과: 거래 통화 기준 손익, 매수일·매도일 환율로 본 원화 손익, 종목별 원화 손익
  const realized = new Map<Currency, { currency: Currency; pnl: number; cost: number }>()
  const byStock = new Map<string, { name: string; pnlKrw: number; closes: number }>()
  const won = { pnl: 0, cost: 0, fx: 0 }
  for (const c of priced) {
    const pnl = c.sell.netAmount - c.cost!
    const pnlKrw = krw(c.sell) - c.costKrw!
    const r = realized.get(c.sell.currency) ?? { currency: c.sell.currency, pnl: 0, cost: 0 }
    realized.set(c.sell.currency, { ...r, pnl: r.pnl + pnl, cost: r.cost + c.cost! })
    won.pnl += pnlKrw
    won.cost += c.costKrw!
    won.fx += pnlKrw - krw(c.sell, pnl) // 원가를 매도일 환율로 본 값 − 매수일 환율로 본 값
    const s = byStock.get(stock(c.sell)) ?? { name: c.sell.name, pnlKrw: 0, closes: 0 }
    byStock.set(stock(c.sell), { ...s, pnlKrw: s.pnlKrw + pnlKrw, closes: s.closes + 1 })
  }

  const bucket = (d: number) => (d <= d1 ? 0 : d <= d2 ? 1 : 2)
  const byHold = [0, 1, 2].map((i) => {
    const cs = priced.filter((c) => c.holdDays !== undefined && bucket(c.holdDays) === i)
    const w = cs.filter((c) => c.returnPct! >= RULES.flatPct).length
    const l = cs.filter((c) => c.returnPct! <= -RULES.flatPct).length
    const cost = sum(cs.map((c) => krw(c.sell, c.cost)))
    return {
      winRate: w + l ? w / (w + l) : undefined,
      returnPct: cost ? (sum(cs.map((c) => krw(c.sell, c.sell.netAmount - c.cost!))) / cost) * 100 : undefined,
    }
  })

  const fees = new Map<Currency, { currency: Currency; fee: number; tax: number }>()
  for (const t of deals) {
    const f = fees.get(t.currency) ?? { currency: t.currency, fee: 0, tax: 0 }
    fees.set(t.currency, { ...f, fee: f.fee + t.fee, tax: f.tax + t.tax })
  }
  const gross = sum(deals.map((t) => krw(t, t.grossAmount)))
  // 금액 가중 평균 환율: 원화 환산액 합 ÷ 외화 금액 합
  const fx = (side: Trade['side']) => {
    const ts = deals.filter((t) => t.side === side && t.fxRate !== undefined)
    const amount = sum(ts.map((t) => t.grossAmount))
    return amount ? sum(ts.map((t) => t.grossAmount * t.fxRate!)) / amount : undefined
  }
  const gaps = m.reentries.map((r) => days(r.sell.tradeDate, r.buy.tradeDate))
  const diffs = m.reentries.flatMap((r) => (r.sell.price > 0 ? [((r.buy.price - r.sell.price) / r.sell.price) * 100] : []))

  const buyAmount = new Map<string, number>()
  for (const t of deals) if (t.side === 'BUY') buyAmount.set(stock(t), (buyAmount.get(stock(t)) ?? 0) + krw(t))
  const bought = sum([...buyAmount.values()])
  const top3 = sum([...buyAmount.values()].sort((a, b) => b - a).slice(0, 3))
  const stillHeld = sum(m.open.map((o) => krw(o.buy, (o.buy.netAmount * o.qty) / o.buy.qty)))
  const adds = m.addDown + m.addUp

  return {
    buys,
    sells,
    tradingDays: new Set(deals.map((t) => t.tradeDate)).size,
    perMonth: byMonth.length ? (buys + sells) / byMonth.length : 0,
    byMonth,
    holdMedian: median(holds),
    holdBuckets: [holds.filter((d) => d <= d1).length, holds.filter((d) => d > d1 && d <= d2).length, holds.filter((d) => d > d2).length],
    longest: extreme(timed, (c) => c.holdDays, 1),
    shortest: extreme(timed, (c) => c.holdDays, -1),
    best: extreme(priced, (c) => c.returnPct, 1),
    worst: extreme(priced, (c) => c.returnPct, -1),
    oldestOpen: extreme(m.open, (o) => o.heldDays, 1),
    heldRatio: bought ? stillHeld / bought : 0,
    cuts: cutCloses.length,
    wins: winCloses.length,
    flats: priced.length - cutCloses.length - winCloses.length,
    avgCutPct: wavg(cutCloses, (c) => c.returnPct),
    avgWinPct: wavg(winCloses, (c) => c.returnPct),
    waitRatio: cutHold !== undefined && winHold ? cutHold / winHold : undefined,
    addDownRatio: adds ? m.addDown / adds : undefined,
    tickers: new Set(deals.map(stock)).size,
    top3Share: bought ? top3 / bought : 0,
    reentries: m.reentries.length,
    reentryGap: median(gaps),
    reentryDiffPct: avg(diffs),
    openMedian: median(m.open.map((o) => o.heldDays)),
    realized: [...realized.values()],
    realizedKrw: priced.length ? won : undefined,
    byStock: [...byStock.values()].sort((a, b) => b.pnlKrw - a.pnlKrw),
    byHold,
    fees: [...fees.values()],
    feeRatio: gross ? sum(deals.map((t) => krw(t, t.fee + t.tax))) / gross : 0,
    buyFx: fx('BUY'),
    sellFx: fx('SELL'),
  }
}

const band = (v: number, [a, b]: readonly number[], labels: [string, string, string]) =>
  labels[v <= a ? 0 : v <= b ? 1 : 2]
const pct = (n: number) => `${(n * 100).toFixed(1)}%`

export function classify(x: Metrics, m: Matched): Axis[] {
  const timed = m.closes.filter((c) => c.holdDays !== undefined).length
  const adds = m.addDown + m.addUp

  const hold: Axis =
    x.heldRatio >= RULES.accumulate
      ? { axis: '보유 기간', label: '모으기', basis: `매수 금액의 ${pct(x.heldRatio)}를 아직 보유` }
      : timed < RULES.minCloses || x.holdMedian === undefined
        ? { axis: '보유 기간', basis: `보유일을 아는 매도 ${timed}건 (${RULES.minCloses}건 필요)` }
        : {
            axis: '보유 기간',
            label: band(x.holdMedian, RULES.holdDays, ['단타', '스윙', '장기']),
            basis: `매도 ${timed}건의 보유일 중앙값 ${Math.round(x.holdMedian)}일`,
          }

  // 손실 대응은 판 것만 본다. 팔지 않고 오래 든 매수분이 많으면 근거에 적어 둔다 (현재가가 없어 손익은 모른다).
  const stale =
    x.openMedian !== undefined && x.holdMedian !== undefined && x.openMedian >= x.holdMedian * RULES.staleRatio
      ? ` · 팔지 않은 매수분은 중앙값 ${Math.round(x.openMedian)}일째 보유 중`
      : ''
  const loss: Axis =
    x.cuts < RULES.minEach || x.wins < RULES.minEach || x.waitRatio === undefined
      ? { axis: '손실 대응', basis: `손절 ${x.cuts}건, 익절 ${x.wins}건 (각 ${RULES.minEach}건 필요)${stale}` }
      : {
          axis: '손실 대응',
          label: band(x.waitRatio, RULES.wait, ['칼손절', '균형', '버티기']),
          basis: `손절 보유일이 익절의 ${x.waitRatio.toFixed(2)}배${stale}`,
        }

  const add: Axis =
    adds < RULES.minAdds || x.addDownRatio === undefined
      ? { axis: '매수 방식', basis: `추가 매수 ${adds}건 (${RULES.minAdds}건 필요)` }
      : {
          axis: '매수 방식',
          label: band(x.addDownRatio, RULES.addDown, ['불타기', '혼합', '물타기']),
          basis: `추가 매수 ${adds}건 중 평균 단가보다 싸게 산 비율 ${pct(x.addDownRatio)}`,
        }

  return [
    {
      axis: '매매 빈도',
      label: band(x.perMonth, RULES.perMonth, ['느긋한', '꾸준한', '활발한']),
      basis: `월 평균 매매 ${x.perMonth.toFixed(1)}회`,
    },
    hold,
    loss,
    add,
    {
      axis: '집중도',
      label: x.top3Share >= RULES.top3 ? '집중' : '분산',
      basis: `종목 ${x.tickers}개 중 매수 금액 상위 3종목 비중 ${pct(x.top3Share)}`,
    },
  ]
}

export function buildReport(files: Trade[][]): Report | null {
  const { trades, duplicates } = dedupe(files)
  const deals = trades.filter(isDeal)
  if (!deals.length) return null
  const m = match(trades)
  const x = metrics(trades, m)
  return {
    coverage: {
      from: deals[0].tradeDate,
      to: deals.at(-1)!.tradeDate,
      accounts: new Set(deals.map((t) => `${t.broker}|${t.accountMasked}`)).size,
      trades: trades.length,
      duplicates,
      sells: deals.filter((t) => t.side === 'SELL').length,
      analyzed: m.closes.filter((c) => c.holdDays !== undefined).length,
      excluded: m.excluded,
    },
    metrics: x,
    axes: classify(x, m),
  }
}
