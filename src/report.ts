// 거래 → 투자 성향 보고서. 순수 함수만 둔다 (개발 기획서 "투자 성향 보고서").
import type { Trade } from './schema.ts'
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
} as const

type Lot = { buy?: Trade; qty: number; cost?: number }
// buy 없음 = 조회 기간 전에 산 기초 보유분, cost 없음 = 원가 불명

export type Close = {
  sell: Trade
  holdDays?: number // 소진한 매수분의 취득일을 모두 알 때만
  returnPct?: number // 소진한 매수분의 원가를 모두 알고, 매도가 검산을 통과할 때만
}
export type OpenLot = { buy: Trade; qty: number; heldDays: number }
export type Excluded = { name: string; reason: string }

export type Matched = {
  closes: Close[]
  open: OpenLot[]
  excluded: Excluded[] // 수량이 잔고와 어긋나 분석에서 뺀 종목
  addDown: number // 보유분 평균 단가보다 싸게 산 추가 매수 횟수
  addUp: number // 비싸게 산 추가 매수 횟수
  reentries: number // 전량 매도 후 다시 산 횟수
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
  avgCutPct?: number
  avgWinPct?: number
  waitRatio?: number // 손절 평균 보유일 ÷ 익절 평균 보유일
  addDownRatio?: number
  tickers: number
  top3Share: number
  reentries: number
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
  const out: Matched = { closes: [], open: [], excluded: [], addDown: 0, addUp: 0, reentries: 0 }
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
    let sold = false
    let mismatch = false

    const first = group[0]
    if (first.balanceQty !== undefined) {
      const base = r6(first.balanceQty - (first.side === 'BUY' ? first.qty : -first.qty))
      if (base > 0) {
        lots.push({ qty: base })
        held = base
      }
    }

    for (const t of group) {
      if (t.side === 'BUY') {
        const known = lots.filter((l) => l.cost !== undefined)
        const knownQty = sum(known.map((l) => l.qty))
        if (knownQty > EPS) {
          const average = sum(known.map((l) => l.cost!)) / knownQty
          const unit = t.netAmount / t.qty
          if (unit < average) out.addDown++
          else if (unit > average) out.addUp++
        }
        if (held <= EPS && sold) out.reentries++
        lots.push({ buy: t, qty: t.qty, cost: verify(t).status === 'PASS' ? t.netAmount : undefined })
        held = r6(held + t.qty)
      } else {
        let left = t.qty
        let daySum = 0
        let costSum = 0
        let knowDays = true
        let knowCost = true
        while (left > EPS && lots.length) {
          const lot = lots[0]
          const take = Math.min(lot.qty, left)
          if (lot.buy) daySum += take * days(lot.buy.tradeDate, t.tradeDate)
          else knowDays = false
          if (lot.cost !== undefined) {
            const c = (lot.cost * take) / lot.qty
            costSum += c
            lot.cost -= c
          } else knowCost = false
          lot.qty = r6(lot.qty - take)
          left = r6(left - take)
          if (lot.qty <= EPS) lots.shift()
        }
        // lots가 모자라면 나머지는 기초 보유분이다 (잔고를 주지 않는 증권사).
        if (left > EPS) knowDays = knowCost = false
        closes.push({
          sell: t,
          holdDays: knowDays ? daySum / t.qty : undefined,
          returnPct:
            knowCost && costSum > 0 && verify(t).status === 'PASS' ? ((t.netAmount - costSum) / costSum) * 100 : undefined,
        })
        held = Math.max(0, r6(held - t.qty))
        sold = true
      }
      if (t.balanceQty !== undefined && Math.abs(held - t.balanceQty) > EPS) mismatch = true
    }

    if (mismatch) {
      out.excluded.push({ name: first.name, reason: '수량 불일치' })
      continue
    }
    out.closes.push(...closes)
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
  const cutHold = avg(cutCloses.flatMap((c) => (c.holdDays === undefined ? [] : [c.holdDays])))
  const winHold = avg(winCloses.flatMap((c) => (c.holdDays === undefined ? [] : [c.holdDays])))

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
    avgCutPct: avg(cutCloses.map((c) => c.returnPct!)),
    avgWinPct: avg(winCloses.map((c) => c.returnPct!)),
    waitRatio: cutHold !== undefined && winHold ? cutHold / winHold : undefined,
    addDownRatio: adds ? m.addDown / adds : undefined,
    tickers: new Set(deals.map(stock)).size,
    top3Share: bought ? top3 / bought : 0,
    reentries: m.reentries,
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

  const loss: Axis =
    x.cuts < RULES.minEach || x.wins < RULES.minEach || x.waitRatio === undefined
      ? { axis: '손실 대응', basis: `손절 ${x.cuts}건, 익절 ${x.wins}건 (각 ${RULES.minEach}건 필요)` }
      : {
          axis: '손실 대응',
          label: band(x.waitRatio, RULES.wait, ['칼손절', '균형', '버티기']),
          basis: `손절 보유일이 익절의 ${x.waitRatio.toFixed(2)}배`,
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
