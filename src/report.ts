// 거래 → 투자 성향 보고서. 순수 함수만 둔다 (개발 기획서 "투자 성향 보고서").
import type { Currency, Trade } from './schema.ts'
import { type Product, productOf } from './product.ts'
import { type Known, stockKeys, unify } from './stock.ts'
import { verify } from './verify.ts'

// 첫 화면과 안내에 적는 해. 실제로 결산하는 해는 올린 거래에서 고른다 (defaultYear).
// 결산에는 고른 해의 거래만 나오고, 그 전 거래는 그해에 판 주식의 원가와 보유 기간을 아는 데만 쓴다.
export const YEAR = 2026

// 유형 구간. 실제 내역서를 돌려 본 뒤 이 값만 고친다. [a, b] = a 이하 | b 이하 | 그 초과
export const RULES = {
  flatPct: 1, // 수익률 ±1% 이내는 본전
  minCloses: 5, // 보유 기간 축 판정에 필요한 매도 수
  minEach: 3, // 손절 방식 축 판정에 필요한 손절·익절 각각의 수
  minBuys: 5, // 매수 방식 축 판정에 필요한 매수 수
  minDeals: 5, // 매매 빈도 판정에 필요한 사고판 횟수, 레버리지·모으는 판정에 필요한 산 횟수
  perMonth: [2, 10], // 느긋한 | 꾸준한 | 활발한
  holdDays: [7, 90], // 단타 | 스윙 | 장투
  wait: [0.7, 1.5], // 칼손절 | 이름 없음 | 버티기
  buyShare: 0.5, // 매수 중 이 비율을 넘는 쪽(불타기·물타기·신규 진입)이 매수 방식이다
  leverage: 0.5, // 산 금액 중 2배·3배 상품 비중이 이 이상이면 레버리지 투자자
  accumulate: 0.8, // 매수 금액 중 보유 비율이 이 이상이고
  fewSells: 0.2, // 판 횟수가 산 횟수의 이 비율 이하면 모으는 투자자
  samePct: 0.05, // 평균 단가와의 차이가 이보다 작으면(화면에 0.0%) 같은 값에 산 것으로 보고 추가 매수로 세지 않는다
  staleRatio: 2, // 보유 중 경과일 중앙값이 매도 보유일 중앙값의 이 배수 이상이면 성향 카드에 덧붙인다
  minBets: 6, // 베팅 크기별 성과를 비교하는 데 필요한 원가를 아는 매도 수
  minMonths: 6, // 분기별 변화를 보여 주는 데 필요한 거래 기간
  top1: 0.5, // 산 금액 중 한 종목의 비중이 이 이상이면 한 종목에 집중
  top3: 0.7, // 산 금액 중 상위 3종목의 비중이 이 이상이면 집중, 아니면 분산
  steadyMonths: 3, // 꾸준히 산 종목으로 부르는 데 필요한 산 달 수
} as const

// 근거 카드의 수치에 쓰는 퍼센트. 소수점은 버린다. 판정에 쓴 자릿수(0.1%)로 먼저 맞춰 50.0%로 판정한 값이 49%로 보이지 않게 한다
const whole = (n: number) => `${Math.floor(Math.round(n * 1000) / 10 + 1e-9)}%`

// 퍼센트. 소수 첫째 자리가 0이면 떼고, 부동소수점 찌꺼기는 toFixed가 지운다.
const rate = (n: number) => `${Number((n * 100).toFixed(1))}%`

// 구간이 셋인 축. end = 눈금 끝값, text = 경계·값을 적는 법. 이름이 빈 구간은 유형으로 부르지 않는다
const BANDS = {
  '매매 빈도': { zones: ['느긋한', '꾸준한', '활발한'], cuts: RULES.perMonth, end: 30, text: (n: number) => `${n}번` },
  '보유 기간': { zones: ['단타', '스윙', '장투'], cuts: RULES.holdDays, end: 365, text: (n: number) => `${n}일` },
  '손절 방식': { zones: ['칼손절', '', '버티기'], cuts: RULES.wait, end: 3, text: (n: number) => `${n}배` },
}

// 판정과 화면 눈금이 같은 값을 쓴다. zones는 낮은 쪽부터, ticks = 눈금 위 경계 위치 0~1 (cuts와 같은 순서)
// 매수 방식과 레버리지는 눈금이 없다.
export const SCALES: Record<string, { zones: string[]; cuts: string[]; ticks: number[] }> = Object.fromEntries(
  Object.entries(BANDS).map(([k, b]) => [k, { zones: b.zones, cuts: b.cuts.map(b.text), ticks: [1 / 3, 2 / 3] }]),
)

type Lot = { buy?: Trade; qty: number; cost?: number; costKrw?: number }
// buy 없음 = 조회 기간 전에 산 기초 보유분, cost 없음 = 원가 불명

export type Close = {
  sell: Trade
  holdDays?: number // 소진한 매수분의 취득일을 모두 알 때만
  returnPct?: number // 소진한 매수분의 원가를 모두 알고, 매도가 검산을 통과할 때만
  cost?: number // returnPct와 함께 채운다. 거래 통화 기준 원가
  costKrw?: number // 매수일 환율로 환산한 원가. 매수·매도 모두 환율이 적혀 있을 때만
}
export type Reentry = { sell: Trade; buy: Trade } // 전량 매도와 그 뒤 첫 매수
export type Add = { buy: Trade; gapPct: number } // 추가 매수와 그 단가가 직전 평균 단가보다 몇 % 높았나 (음수 = 싸게 삼)
// 불타기·물타기 종목 한 줄. gapPct = 평균 단가 대비 차이의 평균
export type AddStock = { name: string; currency: Currency; count: number; gapPct: number; amount: number } // amount = 그 추가 매수들의 정산금액 합
// 가장 많이 산·판 종목
export type Top = { name: string; amount: number; count: number }
export type OpenLot = { buy: Trade; qty: number; heldDays: number }
export type Excluded = { name: string; reason: string }

export type Matched = {
  closes: Close[]
  open: OpenLot[]
  excluded: Excluded[] // 수량이 잔고와 어긋난 날부터 분석에서 뺀 종목. from 이후에 매매가 있거나 어긋난 것만
  addDown: number // 보유분 평균 단가보다 싸게 산 추가 매수 횟수
  addUp: number // 비싸게 산 추가 매수 횟수
  adds: Add[] // 추가 매수 하나하나 (addDown + addUp건)
  fresh: number // 들고 있지 않던 종목을 산 횟수 (다 팔고 다시 산 것 포함)
  reentries: Reentry[]
  unknown: { buy: Trade; qty: number }[] // 잔고와 어긋난 뒤라 아직 들고 있는지 모르는 매수분 (from 이후에 산 것만)
  unchecked: Trade[] // 기초 보유분을 확인하지 못한 계좌·종목의 첫 매매 (unsure). from 이후에 매매가 있는 것만
  failed: Trade[] // 검산 오차로 from 이후 매도의 손익을 빠지게 한 매수
}

export type Metrics = {
  // 횟수는 모두 거래내역서에 적힌 건수 그대로다. 같은 날 같은 종목을 나눠 거래해도 묶지 않는다
  buys: number
  sells: number
  tradingDays: number
  perMonth: number
  // 금액은 모두 거래 통화 그대로다. 환율은 realizedKrw·buyFx·sellFx에만 쓴다.
  // 합계·비중·가중치는 매매 통화가 하나라고 보고 더한다. 국내와 해외가 함께 있으면 splitMarkets로 먼저 나눈다.
  currency: Currency // 금액의 통화 (첫 매매의 통화)
  byMonth: { month: string; buys: number; sells: number; buy: number; sell: number; netBuy: number }[] // 정산금액. netBuy = buy − sell
  holdMedian?: number // 매도 금액 가중 중앙값
  // 꾸준히 산 종목: 가장 여러 달에 걸쳐 산 종목 (같으면 산 횟수, 산 금액 순). steadyMonths달 미만이면 없음
  steady?: { name: string; currency: Currency; months: number; count: number; amount: number }
  // 정산금액 합과 금액이 가장 큰 종목
  amount: { buy: number; sell: number; topBuy?: Top; topSell?: Top }
  pyramids: AddStock[] // 불타기: 평균 단가보다 비싸게 더 산 종목, 횟수가 많은 순 5개
  dips: AddStock[] // 물타기: 평균 단가보다 싸게 더 산 종목, 횟수가 많은 순 5개
  holdBuckets: [number, number, number] // 7일 이하, 90일 이하, 그 이상
  longest?: Close
  shortest?: Close
  best?: Close
  worst?: Close
  oldestOpen?: OpenLot
  heldRatio: number // 매수 금액 중 아직 보유 중인 비율. 들고 있는지 모르는 매수분은 뺀다
  cuts: number
  wins: number
  flats: number
  priced: number // 원가를 아는 매도 수 (cuts + wins + flats)
  unpriced: number // 원가를 몰라 익절·손절로 나누지 못한 매도 수
  avgCutPct?: number // 매도 금액 가중 평균. 소수점 매도 한 건이 큰 매도와 같은 한 표가 되지 않게 한다
  avgWinPct?: number
  cutHold?: number // 손절한 주식의 평균 보유일 (매도 금액 가중)
  winHold?: number // 익절한 주식의 평균 보유일
  waitRatio?: number // 손절 평균 보유일 ÷ 익절 평균 보유일 (매도 금액 가중). 익절만 모두 당일이면 Infinity, 둘 다 당일이면 1
  addDownRatio?: number
  tickers: number
  top3Share: number
  reentries: number
  reentryGap?: number // 전량 매도부터 재매수까지 일수의 중앙값
  reentryDiffPct?: number // 재매수 단가가 직전 매도 단가보다 몇 % 높았나 (평균)
  openMedian?: number // 보유 중 매수분 경과일의 중앙값
  // 성과. 원가를 아는 매도(priced건)만 합친다.
  realized: { currency: Currency; pnl: number; cost: number }[]
  // 매수일·매도일 환율로 환산한 보조 값. fx = 그중 환율 변동분. 원가를 아는 매도 전부에 환율이 있을 때만 있다.
  realizedKrw?: { pnl: number; cost: number; fx: number }
  // 통화별 누적 실현손익. 매도일마다 한 점, realized와 같은 순서
  curves: { currency: Currency; points: { date: string; pnl: number }[] }[]
  // 실현손익이 큰 순. sells = 원가를 아는 매도, 매도일 순
  // qty = 판 수량. cost ÷ qty가 평균 매수가, (cost + pnl) ÷ qty가 평균 매도가다 (수수료·세금 포함)
  byStock: { name: string; currency: Currency; pnl: number; cost: number; qty: number; sells: { date: string; pnl: number; returnPct: number }[] }[]
  byHold: Perf[] // holdBuckets와 같은 구간
  bySize?: (Perf & { closes: number })[] // [원가 상위 1/3, 나머지]. 원가를 아는 매도가 minBets건 미만이면 없음
  byQuarter?: (Perf & { quarter: string; trades: number; holdMedian?: number })[] // 거래 기간이 minMonths개월 미만이면 없음
  fees: { currency: Currency; fee: number; tax: number }[]
  feeRatio: number // (수수료 + 제세금) ÷ 거래대금
  buyFx?: number // 금액 가중 평균 환율 (환율이 적힌 거래만)
  sellFx?: number
  mostTraded: { name: string; currency: Currency; trades: number; amount: number }[] // 매매 횟수 상위 3개, amount = 매수·매도 정산금액 합
  avgBuy?: number // 한 번 살 때 평균 금액. 매수가 없으면 없음
  etf: { share: number; names: string[] } // 매수 금액 기준 비중, ETF로 분류한 종목 이름
  leverage: { x2: number; x3: number; names: string[] } // 매수 금액 기준 비중, 2배·3배로 분류한 종목 이름
  byLeverage?: (Perf & { closes: number })[] // [레버리지 상품, 그 밖의 종목]. 레버리지 매도가 없으면 없음
  dividends: { currency: Currency; net: number }[] // 세후 배당금
  busiest?: { month: string; trades: number } // 매매 횟수가 가장 많은 달. 같으면 이른 달
}

export type Perf = { wins: number; cuts: number; returnPct?: number } // 익절·손절 횟수, 금액 가중 수익률(%)
export type Axis = {
  axis: string
  label?: string // 없음 = 표본 부족이거나 이름 없는 구간
  basis: string // label이 있으면 lead를 받는 짧은 한 문장, 없으면 이름이 없는 까닭
  aside?: string // 성향 카드에만 덧붙이는 말
  // 아래는 label이 있을 때만
  lead?: string // 근거의 핵심 숫자. 세부 분석의 성향 카드가 쓴다
  say?: string // 숫자 없이도 읽히는 한 문장. 결과 화면의 근거 카드가 크게 보여 준다
  note?: string // say를 받치는 수치. 무엇의 수치인지 함께 적는다
  pos?: number // 눈금 위 위치 0~1. 눈금이 없는 축(매수 방식·레버리지)과 모으는 투자자는 없음
  lean?: number // 매수 방식·손절 방식이 치우친 정도. 0 = 가운데, 1/6 = 이름이 붙는 경계, 0.5 = 끝
  value?: string // 눈금에 적을 내 값
  sample?: string // 판정에 쓴 거래 수. 화면이 "${sample}의 기록으로 정했어요"로 쓴다
}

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
    unchecked: { name: string; broker: Trade['broker'] }[] // 기초 보유분을 확인하지 못해 손익이 다를 수 있는 종목. 계산에서 빼지는 않는다
    fails: number // 금액 검산이 맞지 않는 거래 수. 그해 거래와, 그해 매도의 손익을 빠지게 한 앞선 해의 매수
    years: number[] // 거래가 있는 해
    year?: number // 분석 중인 해. 없음 = 전체 기간
  }
  metrics: Metrics
  axes: Axis[] // 화면에 보여 줄 축. 매수 방식·손절 방식·레버리지는 이름이 없으면 뺀다
  type?: Axis // axes 중 이름이 된 축. 없음 = 아직 몰라요
  subtype?: Axis // 두 번째로 뚜렷한 축 (보조 성향). 없을 수 있다
}

const EPS = 0.000001
const r6 = (n: number) => Math.round(n * 1e6) / 1e6 // 소수점 주식 수량
const days = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 864e5 // YYYY-MM-DD는 UTC로 해석된다
const isDeal = (t: Trade) => t.side === 'BUY' || t.side === 'SELL'
// 원화 환산. 원화 거래는 그대로, 외화 거래는 환율이 적혀 있을 때만 값이 있다 (키움은 환율을 주지 않는다).
const krw = (t: Trade, amount = t.netAmount) => (t.currency === 'KRW' ? amount : t.fxRate === undefined ? undefined : amount * t.fxRate)
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)
const avg = (xs: number[]) => (xs.length ? sum(xs) / xs.length : undefined)

function median(xs: number[]): number | undefined {
  if (!xs.length) return undefined
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

// 매도 금액으로 가중한 보유일 중앙값. 값을 오름차순으로 놓고 가중치를 누적해,
// 누적이 전체의 절반 이상이 되는 첫 값을 고른다. 누적이 정확히 절반이면 그 값과 다음 값의 평균이다.
// 가중치가 모두 같으면 보통 중앙값과 같다.
function holdMedian(cs: Close[]): number | undefined {
  const s = cs
    .filter((c) => c.holdDays !== undefined && c.sell.netAmount > 0)
    .map((c) => ({ v: c.holdDays!, w: c.sell.netAmount }))
    .sort((a, b) => a.v - b.v)
  const half = sum(s.map((x) => x.w)) / 2
  let acc = 0
  for (let i = 0; i < s.length; i++) {
    acc += s[i].w
    // 가중치가 모두 양수라 정확히 절반인 지점은 마지막 값이 될 수 없다.
    if (Math.abs(acc - half) <= half * 1e-12) return (s[i].v + s[i + 1].v) / 2
    if (acc > half) return s[i].v
  }
  return undefined
}

// 원가를 아는 매도만 받는다. 수익률은 손익 합 ÷ 원가 합이다.
function perf(cs: Close[]): Perf {
  const cost = sum(cs.map((c) => c.cost!))
  return {
    wins: cs.filter((c) => c.returnPct! >= RULES.flatPct).length,
    cuts: cs.filter((c) => c.returnPct! <= -RULES.flatPct).length,
    returnPct: cost ? (sum(cs.map((c) => c.sell.netAmount - c.cost!)) / cost) * 100 : undefined,
  }
}

function extreme<T>(xs: T[], value: (x: T) => number | undefined, sign: 1 | -1): T | undefined {
  let best: T | undefined
  for (const x of xs) {
    const v = value(x)
    if (v !== undefined && (best === undefined || sign * (v - value(best)!) > 0)) best = x
  }
  return best
}

// 여러 파일에 겹친 항목을 뺀다. 한 파일 안의 같은 키는 실제로 두 번 체결된 거래일 수 있어서,
// 키마다 앞선 파일 중 한 파일에 가장 많이 나온 횟수까지만 뺀다. 앞 파일에 1건, 뒤 파일에 2건이면 2건이 남는다.
// better(b, a) = 겹친 둘 중 나중에 나온 b를 남길지. 없으면 먼저 나온 것을 남긴다.
export function overlap<T>(files: T[][], key: (x: T) => string, better?: (b: T, a: T) => boolean): { kept: T[]; dropped: T[] } {
  const seen = new Map<string, number[]>() // 키 → kept에서의 위치
  const kept: T[] = []
  const dropped: T[] = []
  for (const file of files) {
    const count = new Map<string, number>()
    for (const x of file) {
      const k = key(x)
      const n = count.get(k) ?? 0
      count.set(k, n + 1)
      const at = seen.get(k) ?? []
      if (n >= at.length) {
        seen.set(k, [...at, kept.length])
        kept.push(x)
      } else if (better?.(x, kept[at[n]])) {
        dropped.push(kept[at[n]])
        kept[at[n]] = x
      } else dropped.push(x)
    }
  }
  return { kept, dropped }
}

export function dedupe(files: Trade[][]): { trades: Trade[]; duplicates: Trade[] } {
  const { kept: trades, dropped: duplicates } = overlap(
    files,
    (t) =>
      [
        t.broker, t.accountMasked, t.tradeDate, t.ticker ?? t.name, t.side, t.qty,
        // 토스는 원화+달러 서류에서만 배당의 세금을 알 수 있어, 배당은 세전 금액으로 비교한다.
        t.side === 'DIVIDEND' ? r6(t.grossAmount) : t.netAmount,
        // 키움 잔고는 원본 값이 아니라 파일마다 거꾸로 센 값이라(없을 수도 있다) 비교하지 않는다.
        t.broker === 'KIWOOM' ? '' : t.balanceQty,
      ].join('|'),
    // 파일 순서와 상관없이 세금이나 잔고를 아는 쪽을 남긴다.
    (b, a) => (b.side === 'DIVIDEND' ? b.tax > a.tax : a.balanceQty === undefined && b.balanceQty !== undefined),
  )
  trades.sort((a, b) => a.tradeDate.localeCompare(b.tradeDate)) // 안정 정렬: 같은 날은 파일·행 순서 유지
  return { trades, duplicates }
}

// 첫 거래 전부터 들고 있던 수량. 잔고가 적힌 첫 매매에서 거꾸로 센다. 잔고가 없거나 그 전에 수량이 바뀌었으면 모르므로 0이다.
export function opening(group: Trade[]): number {
  let net = 0
  for (const t of group) {
    if (t.moved) return 0
    if (!isDeal(t)) continue
    net += t.side === 'BUY' ? t.qty : -t.qty
    if (t.balanceQty !== undefined) return Math.max(0, r6(t.balanceQty - net))
  }
  return 0
}

// 잔고를 모르는 매매로 시작하는데 기초 보유분을 확인하지 못했는지. 수량이 바뀐 날(moved) 뒤의 잔고로는 그 앞을 확인할 수 없다.
// 첫 잔고가 그때까지 사고판 것과 맞지 않으면 전에 산 주식인지, 서류가 없는 기간에 사고판 것인지 가릴 수 없다.
export function unsure(group: Trade[]): boolean {
  let net = 0
  let blank = false
  for (const t of group) {
    if (t.moved) break
    if (!isDeal(t)) continue
    net += t.side === 'BUY' ? t.qty : -t.qty
    if (t.balanceQty !== undefined) return blank && Math.abs(t.balanceQty - net) > EPS
    blank = true
  }
  return blank
}

// from 이후의 매도·추가 매수·재진입만 기록한다. 그 전 거래는 취득일·원가를 알기 위해 짝짓기에만 쓴다.
// 보유 중 매수분의 경과일은 asOf까지 센다. stock은 통합 종목 키다.
export function match(
  trades: Trade[],
  from = '',
  asOf = trades.reduce((d, t) => (t.tradeDate > d ? t.tradeDate : d), ''),
  stock = stockKeys(trades),
): Matched {
  const out: Matched = { closes: [], open: [], excluded: [], addDown: 0, addUp: 0, adds: [], fresh: 0, reentries: [], unknown: [], unchecked: [], failed: [] }
  const groups = new Map<string, Trade[]>()
  for (const t of trades.filter((t) => isDeal(t) || t.moved)) {
    const k = `${t.broker}|${t.accountMasked}|${stock(t)}`
    if (!groups.has(k)) groups.set(k, [])
    groups.get(k)!.push(t)
  }

  const failed = new Set<Trade>()
  for (const group of groups.values()) {
    const lots: Lot[] = []
    const closes: Close[] = []
    let held = opening(group)
    if (held > 0) lots.push({ qty: held })
    let lastSell: Trade | undefined
    let mismatch = ''
    let rest: Trade[] = [] // 어긋난 날부터의 거래

    const first = group[0]

    for (const [i, t] of group.entries()) {
      if (t.moved) {
        mismatch = `${t.tradeDate}에 액면분할·입출고로 수량이 바뀜`
        rest = group.slice(i)
        break
      }
      // 액면분할·입출고처럼 내역에 없는 수량 변화. 이 거래부터는 짝을 믿을 수 없어 멈추고, 앞선 매도는 살린다.
      const after = t.side === 'BUY' ? r6(held + t.qty) : Math.max(0, r6(held - t.qty))
      if (t.balanceQty !== undefined && Math.abs(after - t.balanceQty) > EPS) {
        mismatch = `${t.tradeDate}부터 수량 불일치`
        rest = group.slice(i)
        break
      }
      if (t.side === 'BUY') {
        const known = lots.filter((l) => l.cost !== undefined)
        const knownQty = sum(known.map((l) => l.qty))
        // 들고 있는 주식을 더 살 때마다 그 직전까지의 평균 단가와 비교한다.
        if (knownQty > EPS && t.tradeDate >= from) {
          const average = sum(known.map((l) => l.cost!)) / knownQty
          const gapPct = ((t.netAmount / t.qty - average) / average) * 100
          // 같은 값에 나눠 산 것은 수수료 반올림만큼만 다르다
          if (Math.abs(gapPct) >= RULES.samePct) {
            if (gapPct < 0) out.addDown++
            else out.addUp++
            out.adds.push({ buy: t, gapPct })
          }
        }
        // 들고 있는 것이 없을 때 산 것은 신규 진입이다. 원가를 모르는 보유분이 있으면 어느 쪽으로도 세지 않는다.
        if (held <= EPS && t.tradeDate >= from) out.fresh++
        if (held <= EPS && lastSell && t.tradeDate >= from) out.reentries.push({ sell: lastSell, buy: t })
        const ok = verify(t).status === 'PASS'
        lots.push({ buy: t, qty: t.qty, cost: ok ? t.netAmount : undefined, costKrw: ok ? krw(t) : undefined })
      } else {
        let left = t.qty
        let daySum = 0
        let costSum = 0
        let krwSum = 0
        let knowDays = true
        let knowCost = true
        let knowKrw = t.fxRate !== undefined || t.currency === 'KRW'
        while (left > EPS && lots.length) {
          const lot = lots[0]
          const take = Math.min(lot.qty, left)
          if (lot.buy) daySum += take * days(lot.buy.tradeDate, t.tradeDate)
          else knowDays = false
          if (lot.cost !== undefined) {
            const c = (lot.cost * take) / lot.qty
            costSum += c
            lot.cost -= c
            if (lot.costKrw !== undefined) {
              const k = (lot.costKrw * take) / lot.qty
              krwSum += k
              lot.costKrw -= k
            } else knowKrw = false
          } else {
            knowCost = false
            if (lot.buy && t.tradeDate >= from) failed.add(lot.buy)
          }
          lot.qty = r6(lot.qty - take)
          left = r6(left - take)
          if (lot.qty <= EPS) lots.shift()
        }
        // lots가 모자라면 나머지는 기초 보유분이다 (잔고를 주지 않는 증권사).
        if (left > EPS) knowDays = knowCost = false
        const priced = knowCost && costSum > 0 && verify(t).status === 'PASS'
        if (t.tradeDate >= from)
          closes.push({
            sell: t,
            holdDays: knowDays ? daySum / t.qty : undefined,
            returnPct: priced ? ((t.netAmount - costSum) / costSum) * 100 : undefined,
            cost: priced ? costSum : undefined,
            costKrw: priced && knowKrw ? krwSum : undefined,
          })
        // 산 기록보다 많이 팔았고 잔고도 모르면 다 팔았는지 알 수 없어 재진입으로 세지 않는다.
        lastSell = left > EPS && t.balanceQty === undefined ? undefined : t
      }
      held = after
    }

    out.closes.push(...closes)
    // 어긋난 날부터는 손익을 계산하지 않으므로 그 앞의 매매만 본다
    const deal = group.slice(0, group.length - rest.length).find((t) => isDeal(t) && t.tradeDate >= from)
    if (deal && unsure(group)) out.unchecked.push(deal)
    if (mismatch) {
      if (rest[0].tradeDate >= from || group.some((t) => isDeal(t) && t.tradeDate >= from)) out.excluded.push({ name: first.name, reason: mismatch })
      for (const l of lots) if (l.buy && l.buy.tradeDate >= from) out.unknown.push({ buy: l.buy, qty: l.qty })
      for (const t of rest) if (t.side === 'BUY' && t.tradeDate >= from) out.unknown.push({ buy: t, qty: t.qty })
      continue
    }
    for (const l of lots) if (l.buy) out.open.push({ buy: l.buy, qty: l.qty, heldDays: days(l.buy.tradeDate, asOf) })
  }
  out.failed = [...failed]
  return out
}

// aliases = 종목 키 → 증권사들이 쓴 원래 이름들 (unify). 종목 분류에만 쓴다.
export function metrics(trades: Trade[], m: Matched, stock = stockKeys(trades), aliases?: Map<string, Set<string>>): Metrics {
  const deals = trades.filter(isDeal)

  const buys = deals.filter((t) => t.side === 'BUY').length
  const sells = deals.length - buys

  const byMonth: Metrics['byMonth'] = []
  if (deals.length) {
    const [fy, fm] = deals[0].tradeDate.split('-').map(Number)
    const [ly, lm] = deals.at(-1)!.tradeDate.split('-').map(Number)
    for (let i = 0; i <= (ly - fy) * 12 + lm - fm; i++) {
      const y = fy + Math.floor((fm - 1 + i) / 12)
      const month = `${y}-${String(((fm - 1 + i) % 12) + 1).padStart(2, '0')}`
      byMonth.push({ month, buys: 0, sells: 0, buy: 0, sell: 0, netBuy: 0 })
    }
    const at = new Map(byMonth.map((b) => [b.month, b]))
    for (const t of deals) at.get(t.tradeDate.slice(0, 7))![t.side === 'BUY' ? 'buys' : 'sells']++
    for (const t of deals) {
      const b = at.get(t.tradeDate.slice(0, 7))!
      b[t.side === 'BUY' ? 'buy' : 'sell'] += t.netAmount
      b.netBuy = b.buy - b.sell
    }
  }

  const timed = m.closes.filter((c) => c.holdDays !== undefined)
  const holds = timed.map((c) => c.holdDays!)
  const [d1, d2] = RULES.holdDays
  const priced = m.closes.filter((c) => c.returnPct !== undefined)
  const cutCloses = priced.filter((c) => c.returnPct! <= -RULES.flatPct)
  const winCloses = priced.filter((c) => c.returnPct! >= RULES.flatPct)
  // 매도 금액으로 가중한 평균. 값이 없는 매도는 뺀다.
  const wavg = (cs: Close[], value: (c: Close) => number | undefined) => {
    let total = 0
    let w = 0
    for (const c of cs) {
      const v = value(c)
      if (v === undefined) continue
      total += v * c.sell.netAmount
      w += c.sell.netAmount
    }
    return w ? total / w : undefined
  }
  const cutHold = wavg(cutCloses, (c) => c.holdDays)
  const winHold = wavg(winCloses, (c) => c.holdDays)

  // 성과: 거래 통화 기준 손익과 종목별 손익, 매수일·매도일 환율로 본 원화 손익
  const realized = new Map<Currency, { currency: Currency; pnl: number; cost: number }>()
  const byStock = new Map<string, Metrics['byStock'][number]>()
  const won = { pnl: 0, cost: 0, fx: 0 }
  const daily = new Map<Currency, Map<string, number>>() // 통화 → 매도일 → 그날 실현손익
  for (const c of priced) {
    const pnl = c.sell.netAmount - c.cost!
    const { currency } = c.sell
    const r = realized.get(currency) ?? { currency, pnl: 0, cost: 0 }
    realized.set(currency, { ...r, pnl: r.pnl + pnl, cost: r.cost + c.cost! })
    const d = daily.get(currency) ?? new Map<string, number>()
    d.set(c.sell.tradeDate, (d.get(c.sell.tradeDate) ?? 0) + pnl)
    daily.set(currency, d)
    if (c.costKrw !== undefined) {
      const pnlKrw = krw(c.sell)! - c.costKrw
      won.pnl += pnlKrw
      won.cost += c.costKrw
      won.fx += pnlKrw - krw(c.sell, pnl)! // 원가를 매도일 환율로 본 값 − 매수일 환율로 본 값
    }
    const k = `${stock(c.sell)}|${currency}`
    const s = byStock.get(k) ?? { name: c.sell.name, currency, pnl: 0, cost: 0, qty: 0, sells: [] }
    s.sells.push({ date: c.sell.tradeDate, pnl, returnPct: c.returnPct! })
    byStock.set(k, { ...s, pnl: s.pnl + pnl, cost: s.cost + c.cost!, qty: s.qty + c.sell.qty })
  }

  const bucket = (d: number) => (d <= d1 ? 0 : d <= d2 ? 1 : 2)
  const byHold = [0, 1, 2].map((i) => perf(priced.filter((c) => c.holdDays !== undefined && bucket(c.holdDays) === i)))

  // 원가 상위 1/3을 큰 베팅으로 본다.
  const bets = [...priced].sort((a, b) => b.cost! - a.cost!)
  const big = Math.floor(bets.length / 3)
  const bySize =
    bets.length >= RULES.minBets
      ? [bets.slice(0, big), bets.slice(big)].map((cs) => ({ closes: cs.length, ...perf(cs) }))
      : undefined

  // 분기는 거래일(매도는 매도일) 기준. 매매 횟수는 byMonth를 석 달씩 묶는다.
  const quarter = (d: string) => `${d.slice(0, 4)} Q${Math.ceil(Number(d.slice(5, 7)) / 3)}`
  let byQuarter: Metrics['byQuarter']
  if (deals.length) {
    const [y, mo] = deals[0].tradeDate.split('-').map(Number)
    const k = mo - 1 + RULES.minMonths
    const later = `${y + Math.floor(k / 12)}-${String((k % 12) + 1).padStart(2, '0')}${deals[0].tradeDate.slice(7)}`
    if (deals.at(-1)!.tradeDate >= later) {
      const counts = new Map<string, number>()
      for (const b of byMonth) counts.set(quarter(b.month), (counts.get(quarter(b.month)) ?? 0) + b.buys + b.sells)
      byQuarter = [...counts].map(([q, n]) => {
        const cs = m.closes.filter((c) => quarter(c.sell.tradeDate) === q)
        return { quarter: q, trades: n, holdMedian: holdMedian(cs), ...perf(cs.filter((c) => c.returnPct !== undefined)) }
      })
    }
  }

  const fees = new Map<Currency, { currency: Currency; fee: number; tax: number }>()
  for (const t of deals) {
    const f = fees.get(t.currency) ?? { currency: t.currency, fee: 0, tax: 0 }
    fees.set(t.currency, { ...f, fee: f.fee + t.fee, tax: f.tax + t.tax })
  }
  const gross = sum(deals.map((t) => t.grossAmount))
  // 금액 가중 평균 환율: 원화 환산액 합 ÷ 외화 금액 합
  const fx = (side: Trade['side']) => {
    const ts = deals.filter((t) => t.side === side && t.fxRate !== undefined)
    const amount = sum(ts.map((t) => t.grossAmount))
    return amount ? sum(ts.map((t) => t.grossAmount * t.fxRate!)) / amount : undefined
  }
  const gaps = m.reentries.map((r) => days(r.sell.tradeDate, r.buy.tradeDate))
  const diffs = m.reentries.flatMap((r) => (r.sell.price > 0 ? [((r.buy.price - r.sell.price) / r.sell.price) * 100] : []))

  const buyAmount = new Map<string, number>()
  for (const t of deals) if (t.side === 'BUY') buyAmount.set(stock(t), (buyAmount.get(stock(t)) ?? 0) + t.netAmount)
  const bought = sum([...buyAmount.values()])
  const top3 = sum([...buyAmount.values()].sort((a, b) => b - a).slice(0, 3))
  // 연도를 고르면 m.open에 그해 전에 산 보유분도 있다. 비율은 이 기간에 산 것만 본다.
  const inScope = new Set(deals)
  const stillHeld = sum(m.open.filter((o) => inScope.has(o.buy)).map((o) => (o.buy.netAmount * o.qty) / o.buy.qty))
  const unknown = new Map(m.unknown.map((u) => [u.buy, u.qty]))
  const tracked = sum(deals.filter((t) => t.side === 'BUY').map((t) => (unknown.has(t) ? t.netAmount * (1 - unknown.get(t)! / t.qty) : t.netAmount)))
  const adds = m.addDown + m.addUp

  // 종목 분류는 종목 키마다 한 번. 이름이 여럿이면 그중 하나라도 표시가 있으면 된다.
  const names = new Map<string, Set<string>>()
  for (const t of deals) names.set(stock(t), (names.get(stock(t)) ?? new Set()).add(t.name))
  for (const [k, ns] of names) for (const n of aliases?.get(k) ?? []) ns.add(n)
  const products = new Map<string, Product>()
  const product = (k: string) => {
    if (!products.has(k)) products.set(k, productOf(names.get(k) ?? [], k))
    return products.get(k)!
  }
  const nameOf = (k: string) => names.get(k)!.values().next().value!
  const shareOf = (f: (p: Product) => boolean) => {
    const ks = [...buyAmount.keys()].filter((k) => f(product(k)))
    return { share: bought ? sum(ks.map((k) => buyAmount.get(k)!)) / bought : 0, names: ks.map(nameOf) }
  }
  const lev = priced.filter((c) => product(stock(c.sell)).leverage)

  const traded = new Map<string, Metrics['mostTraded'][number]>()
  for (const t of deals) {
    const s = traded.get(stock(t)) ?? { name: t.name, currency: t.currency, trades: 0, amount: 0 }
    traded.set(stock(t), { ...s, trades: s.trades + 1 })
  }
  for (const t of deals) traded.get(stock(t))!.amount += t.netAmount

  // 가장 많이 산·판 종목 (금액 기준, 횟수는 거래 건수)
  const top = (side: Trade['side']): Top | undefined => {
    const by = new Map<string, Top>()
    for (const t of deals.filter((t) => t.side === side)) {
      const s = by.get(stock(t)) ?? { name: t.name, amount: 0, count: 0 }
      by.set(stock(t), { ...s, amount: s.amount + t.netAmount })
    }
    for (const t of deals) if (t.side === side) by.get(stock(t))!.count++
    return extreme([...by.values()], (s) => s.amount, 1)
  }
  // 종목마다 추가 매수를 모아 횟수가 많은 순으로. 같으면 평균 단가와 더 많이 벌어진 쪽이 먼저
  const addStocks = (up: boolean): AddStock[] => {
    const by = new Map<string, { name: string; currency: Currency; gaps: number[]; amount: number }>()
    for (const a of m.adds.filter((a) => (a.gapPct > 0) === up)) {
      const s = by.get(stock(a.buy)) ?? { name: a.buy.name, currency: a.buy.currency, gaps: [], amount: 0 }
      s.gaps.push(a.gapPct)
      s.amount += a.buy.netAmount
      by.set(stock(a.buy), s)
    }
    return [...by.values()]
      .map((s) => ({ name: s.name, currency: s.currency, count: s.gaps.length, gapPct: avg(s.gaps)!, amount: s.amount }))
      .sort((a, b) => b.count - a.count || Math.abs(b.gapPct) - Math.abs(a.gapPct))
      .slice(0, 5)
  }

  // 꾸준히 산 종목: 산 달 수가 가장 많은 종목. 횟수는 거래 건수, 금액은 정산금액 합
  const steadyBy = new Map<string, { name: string; currency: Currency; months: Set<string>; count: number; amount: number }>()
  const steadyAt = (t: Trade) => {
    if (!steadyBy.has(stock(t))) steadyBy.set(stock(t), { name: t.name, currency: t.currency, months: new Set(), count: 0, amount: 0 })
    return steadyBy.get(stock(t))!
  }
  for (const t of deals)
    if (t.side === 'BUY') {
      steadyAt(t).months.add(t.tradeDate.slice(0, 7))
      steadyAt(t).count++
    }
  for (const t of deals) if (t.side === 'BUY') steadyAt(t).amount += t.netAmount
  const steady = [...steadyBy.values()]
    .map((s) => ({ ...s, months: s.months.size }))
    .sort((a, b) => b.months - a.months || b.count - a.count || b.amount - a.amount)[0]

  const dividends = new Map<Currency, number>()
  for (const t of trades) if (t.side === 'DIVIDEND') dividends.set(t.currency, (dividends.get(t.currency) ?? 0) + t.netAmount)
  const busiest = byMonth.reduce<Metrics['byMonth'][number] | undefined>(
    (a, b) => (!a || b.buys + b.sells > a.buys + a.sells ? b : a),
    undefined,
  )

  return {
    buys,
    sells,
    tradingDays: new Set(deals.map((t) => t.tradeDate)).size,
    perMonth: byMonth.length ? deals.length / byMonth.length : 0,
    currency: deals[0]?.currency ?? 'KRW',
    byMonth,
    holdMedian: holdMedian(m.closes),
    steady: steady && steady.months >= RULES.steadyMonths ? steady : undefined,
    amount: {
      buy: sum(deals.filter((t) => t.side === 'BUY').map((t) => t.netAmount)),
      sell: sum(deals.filter((t) => t.side === 'SELL').map((t) => t.netAmount)),
      topBuy: top('BUY'),
      topSell: top('SELL'),
    },
    pyramids: addStocks(true),
    dips: addStocks(false),
    holdBuckets: [holds.filter((d) => d <= d1).length, holds.filter((d) => d > d1 && d <= d2).length, holds.filter((d) => d > d2).length],
    longest: extreme(timed, (c) => c.holdDays, 1),
    shortest: extreme(timed, (c) => c.holdDays, -1),
    best: extreme(priced, (c) => c.returnPct, 1),
    worst: extreme(priced, (c) => c.returnPct, -1),
    oldestOpen: extreme(m.open, (o) => o.heldDays, 1),
    heldRatio: tracked ? stillHeld / tracked : 0,
    cuts: cutCloses.length,
    wins: winCloses.length,
    flats: priced.length - cutCloses.length - winCloses.length,
    priced: priced.length,
    unpriced: sells - priced.length,
    avgCutPct: wavg(cutCloses, (c) => c.returnPct),
    avgWinPct: wavg(winCloses, (c) => c.returnPct),
    cutHold,
    winHold,
    waitRatio: cutHold === undefined || winHold === undefined ? undefined : cutHold === winHold ? 1 : cutHold / winHold,
    addDownRatio: adds ? m.addDown / adds : undefined,
    tickers: new Set(deals.map(stock)).size,
    top3Share: bought ? top3 / bought : 0,
    reentries: m.reentries.length,
    reentryGap: median(gaps),
    reentryDiffPct: avg(diffs),
    openMedian: median(m.open.map((o) => o.heldDays)),
    realized: [...realized.values()],
    realizedKrw: priced.length && priced.every((c) => c.costKrw !== undefined) ? won : undefined,
    curves: [...daily].map(([currency, d]) => {
      let acc = 0
      const points = [...d].sort(([a], [b]) => (a < b ? -1 : 1)).map(([date, pnl]) => ({ date, pnl: (acc += pnl) }))
      return { currency, points }
    }),
    byStock: [...byStock.values()].sort((a, b) => b.pnl - a.pnl),
    byHold,
    bySize,
    byQuarter,
    fees: [...fees.values()],
    feeRatio: gross ? sum(deals.map((t) => t.fee + t.tax)) / gross : 0,
    buyFx: fx('BUY'),
    sellFx: fx('SELL'),
    mostTraded: [...traded.values()].sort((a, b) => b.trades - a.trades || b.amount - a.amount).slice(0, 3),
    avgBuy: buys ? bought / buys : undefined,
    etf: shareOf((p) => p.etf),
    leverage: {
      x2: shareOf((p) => p.leverage === 2).share,
      x3: shareOf((p) => p.leverage === 3).share,
      names: shareOf((p) => p.leverage !== undefined).names,
    },
    byLeverage: lev.length
      ? [lev, priced.filter((c) => !lev.includes(c))].map((cs) => ({ closes: cs.length, ...perf(cs) }))
      : undefined,
    dividends: [...dividends].map(([currency, net]) => ({ currency, net })),
    busiest: busiest && { month: busiest.month, trades: busiest.buys + busiest.sells },
  }
}

// 구간이 셋인 축. 경계가 눈금 1/3, 2/3에 오도록 조각마다 직선으로 잇고, 끝값 이상은 1에 붙인다.
function banded(axis: keyof typeof BANDS, v: number, lead: string, basis: string, sample: string, value = BANDS[axis].text(v)): Axis {
  const {
    zones,
    cuts: [a, b],
    end,
  } = BANDS[axis]
  const pos = v <= a ? v / a / 3 : v <= b ? (1 + (v - a) / (b - a)) / 3 : v >= end ? 1 : (2 + (v - b) / (end - b)) / 3
  return { axis, label: zones[v <= a ? 0 : v <= b ? 1 : 2], lead, basis, pos, value, sample }
}

// 근거 카드의 문장에 쓰는 어림말. 구간 이름과 따로, 값에서 바로 고른다.
// d = 한 달 평균 거래한 날 수
const pace = (d: number) =>
  d >= 15 ? '거의 매일' : d >= 7 ? '일주일에 두세 번꼴로' : d >= 3.1 ? '일주일에 한 번꼴로' : d >= 1.5 ? '2주에 한 번꼴로' : d >= 0.7 ? '한 달에 한 번꼴로' : '몇 달에 한 번꼴로'
// d = 보유일 (1일 이상)
const span = (d: number) =>
  ([[2, '하루이틀'], [5, '며칠'], [10, '일주일쯤'], [17, '2주쯤'], [24, '3주쯤'], [37, '한 달쯤'], [52, '한 달 반쯤'], [74, '두 달쯤'], [104, '석 달쯤'], [134, '넉 달쯤'], [224, '반년쯤'], [314, '아홉 달쯤'], [450, '1년쯤']] as const).find(
    ([max]) => d <= max,
  )?.[1] ?? '1년 넘게'

// 표본은 거래내역서에 적힌 건수로 센다.
// 판정은 화면에 보이는 자릿수로 반올림한 값으로 한다. "7일"로 보이는데 스윙이 되는 일이 없게 한다.
// 돌려주는 순서는 [매매 빈도, 보유 기간, 매수 방식, 손절 방식, 레버리지]로 고정이다 (typesOf가 이 순서로 받는다).
export function classify(x: Metrics, m: Matched): Axis[] {
  const timed = m.closes.filter((c) => c.holdDays !== undefined).length
  const { buys, sells, cuts, wins } = x
  const deals = buys + sells
  const holdDays = x.holdMedian === undefined ? undefined : Math.round(x.holdMedian)
  const wait = x.waitRatio === undefined ? undefined : Number(x.waitRatio.toFixed(2))
  const dayRate = x.byMonth.length ? x.tradingDays / x.byMonth.length : 0 // 한 달 평균 거래한 날 수

  // 모으는지는 아직 들고 있는지 아는 거래로만 센다. closes에는 수량이 어긋난 뒤의 매도가 없다.
  const knownBuys = buys - m.unknown.filter((u) => u.qty >= u.buy.qty - EPS).length
  const hold: Axis =
    x.heldRatio >= RULES.accumulate && knownBuys >= RULES.minDeals && m.closes.length <= knownBuys * RULES.fewSells
      ? {
          axis: '보유 기간',
          label: '모으는',
          lead: rate(x.heldRatio),
          basis: '산 금액 중 아직 들고 있는 비율이에요',
          value: rate(x.heldRatio),
          sample: `산 ${knownBuys}번`,
          say: '산 주식을 대부분 팔지 않고 모았어요',
          note: `산 금액의 ${whole(x.heldRatio)}를 아직 보유`,
        }
      : timed < RULES.minCloses || holdDays === undefined
        ? { axis: '보유 기간', basis: `언제 샀는지 아는 매도 ${timed}번 (${RULES.minCloses}번 이상 필요)` }
        : {
            ...banded('보유 기간', holdDays, holdDays === 0 ? '당일' : `${holdDays}일`, '판 주식을 보통 이만큼 들고 있었어요', `판 ${timed}번`),
            say: holdDays === 0 ? '보통 산 날 바로 팔았어요' : `보통 ${span(holdDays)} 들고 있다가 팔았어요`,
            note: `보유 기간 중앙값 ${holdDays === 0 ? '당일' : `${holdDays}일`}`,
          }

  // 매수 방식: 매수를 불타기·물타기·신규 진입으로 나눠 절반을 넘는 쪽. 없으면 이름이 없다.
  const ways: [string, number, string][] = [
    ['불타기', m.addUp, '평균 단가보다 비싸게 더 샀어요'],
    ['물타기', m.addDown, '평균 단가보다 싸게 더 샀어요'],
    ['신규 진입', m.fresh, '들고 있지 않던 종목을 샀어요'],
  ]
  const bought = sum(ways.map(([, n]) => n))
  const [way, wayCount, wayText] = ways.reduce((a, b) => (b[1] > a[1] ? b : a))
  const share = bought ? Number((wayCount / bought).toFixed(3)) : 0
  const buy: Axis =
    bought < RULES.minBuys
      ? { axis: '매수 방식', basis: `산 횟수 ${bought}번 (${RULES.minBuys}번 이상 필요)` }
      : share <= RULES.buyShare
        ? { axis: '매수 방식', basis: `산 ${bought}번 중 절반을 넘는 쪽이 없어요` }
        : {
            axis: '매수 방식',
            label: way,
            lead: `${bought}번 중 ${wayCount}번`,
            basis: wayText,
            value: rate(share),
            sample: `산 ${bought}번`,
            say: `살 때 절반 넘게 ${way === '신규 진입' ? '새 종목이었어요' : `${way}였어요`}`,
            note: `산 ${bought}번 중 ${wayCount}번`,
            // 절반(경계)이 1/6, 전부가 0.5가 되게 해 손절 방식의 눈금 거리와 견준다
            lean: (1 + (2 * (share - RULES.buyShare)) / (1 - RULES.buyShare)) / 6,
          }

  // 손절 방식은 판 것만 본다. 팔지 않고 오래 든 매수분이 많으면 덧붙여 둔다 (현재가가 없어 손익은 모른다).
  const waitText = wait === undefined ? '' : wait === Infinity ? `${BANDS['손절 방식'].end}배 넘음` : `${wait.toFixed(2)}배`
  const aside =
    x.openMedian !== undefined && x.holdMedian !== undefined && x.openMedian >= x.holdMedian * RULES.staleRatio
      ? `아직 안 판 주식은 보통 ${Math.round(x.openMedian)}일째 들고 있어요`
      : undefined
  const band =
    cuts < RULES.minEach || wins < RULES.minEach || wait === undefined
      ? undefined
      : banded(
          '손절 방식',
          wait,
          waitText,
          wait <= RULES.wait[0]
            ? '손실 난 주식을 수익 난 주식의 이만큼만 들고 있었어요'
            : wait <= RULES.wait[1]
              ? '손실 난 주식도 수익 난 주식과 비슷하게 들고 있었어요'
              : '손실 난 주식을 수익 난 주식보다 오래 들고 있었어요',
          `수익·손실로 판 ${cuts + wins}번`,
          waitText,
        )
  const cut: Axis = !band
    ? { axis: '손절 방식', basis: `손실 매도 ${cuts}번, 수익 매도 ${wins}번 (각 ${RULES.minEach}번 이상 필요)`, aside }
    : band.label
      ? {
          ...band,
          aside,
          lean: Math.abs(band.pos! - 0.5),
          say: band.label === '칼손절' ? '손실 난 주식을 더 빨리 팔았어요' : '손실 난 주식을 더 오래 들고 있었어요',
          note: `평균 보유 기간: 손실 난 주식 ${Math.floor(x.cutHold!)}일 · 수익 난 주식 ${Math.floor(x.winHold!)}일`,
        }
      : { axis: '손절 방식', basis: band.basis, aside }

  const lev = Number((x.leverage.x2 + x.leverage.x3).toFixed(3))
  const leverage: Axis =
    buys < RULES.minDeals
      ? { axis: '레버리지', basis: `산 횟수 ${buys}번 (${RULES.minDeals}번 이상 필요)` }
      : lev < RULES.leverage
        ? { axis: '레버리지', basis: `산 금액의 ${rate(lev)}가 2배·3배 상품이에요` }
        : { axis: '레버리지', label: '레버리지', lead: rate(lev), basis: '산 금액 중 2배·3배 상품의 비중이에요', value: rate(lev), sample: `산 ${buys}번`, say: '산 금액의 절반 이상이 레버리지 상품이에요', note: `2배·3배 상품 비중 ${whole(lev)}` }

  return [
    deals < RULES.minDeals
      ? { axis: '매매 빈도', basis: `사고판 횟수 ${deals}번 (${RULES.minDeals}번 이상 필요)` }
      : {
          ...banded('매매 빈도', Number(x.perMonth.toFixed(1)), `한 달 ${x.perMonth.toFixed(1)}번`, '평균 이만큼 사고팔았어요', `사고판 ${deals}번`, `${x.perMonth.toFixed(1)}번`),
          // 이름은 사고판 횟수로 정하고, 문장은 거래한 날 수로 쓴다. 나눠 체결된 주문이 여러 번으로 세어져도 문장은 부풀지 않는다
          say: `${pace(Number(dayRate.toFixed(1)))} 사고팔았어요`,
          note: `거래한 날 ${x.tradingDays}일 · 사고판 횟수 ${deals}번`,
        },
    hold,
    buy,
    cut,
    leverage,
  ]
}

// 이름이 될 수 있는 축을 순서대로. 첫째가 이름, 둘째가 보조 성향이고, 비어 있으면 거래가 부족해 이름이 없다.
// 1. 레버리지: 해당하는 사람이 적고, 해당하면 매매를 가장 잘 말해 준다.
// 2. 보유 기간이 모으는·단타·장투
// 3. 매수 방식·손절 방식 중 더 치우친 쪽 (같으면 손절 방식), 그다음 다른 쪽
// 4. 보유 기간이 스윙
// 5. 위에 아무것도 없을 때만 매매 빈도. 매매 빈도는 보조 성향이 되지 않는다.
export function typesOf([freq, hold, buy, cut, leverage]: Axis[]): Axis[] {
  const habits = [cut, buy].filter((a) => a.label).sort((a, b) => b.lean! - a.lean!)
  const swing = hold.label === '스윙'
  const found = [...(leverage.label ? [leverage] : []), ...(hold.label && !swing ? [hold] : []), ...habits, ...(swing ? [hold] : [])]
  return found.length || !freq.label ? found : [freq]
}
export const typeOf = (axes: Axis[]): Axis | undefined => typesOf(axes)[0]
// 화면에 크게 보여 주는 유형의 근거. 이름이 있는 축만 남긴다.
// say = 숫자 없이도 읽히는 문장, note = 그 문장을 받치는 수치. 수치에는 소수점을 쓰지 않는다
export type Proof = { axis: string; label: string; say: string; note: string }
export const proofsOf = (axes: (Axis | undefined)[]): Proof[] =>
  axes.flatMap((a) => (a?.label && a.say && a.note ? [{ axis: a.axis, label: a.label, say: a.say, note: a.note }] : []))
// 집중도: 산 금액이 몇 종목에 몰렸는지. 유형 이름에는 쓰지 않고 근거 카드로만 보여 준다.
// 판정은 화면에 보이는 자릿수로 반올림한 값으로 한다.
export function focusOf(x: Metrics): Proof | undefined {
  const top = x.amount.topBuy
  if (x.buys < RULES.minDeals || !top || x.amount.buy <= 0) return undefined
  const top1 = Number((top.amount / x.amount.buy).toFixed(3))
  const top3 = Number(x.top3Share.toFixed(3))
  if (top1 >= RULES.top1) return { axis: '집중도', label: '집중', say: '산 금액의 절반 이상을 한 종목에 넣었어요', note: `${top.name} ${whole(top1)}` }
  if (x.tickers <= 3) return { axis: '집중도', label: '집중', say: '몇 종목만 골라 거래했어요', note: `거래한 종목 ${x.tickers}개` }
  const note = `산 금액의 ${whole(top3)}가 상위 3종목`
  return top3 >= RULES.top3 ? { axis: '집중도', label: '집중', say: '몇몇 종목에 집중해서 샀어요', note } : { axis: '집중도', label: '분산', say: '여러 종목에 나눠 샀어요', note }
}
export const typeName = (a?: Axis) => (a ? `${a.label} 투자자` : '아직 몰라요')
// 매수 방식·손절 방식·레버리지는 이름이 없으면 화면에서 뺀다. 매매 빈도와 보유 기간은 "아직 몰라요"로 남긴다.
const shown = (axes: Axis[]) => axes.filter((a, i) => i < 2 || a.label)

// 해외주식과 국내주식은 거래 통화로 가른다.
export const MARKET: Record<Currency, string> = { USD: '해외주식', KRW: '국내주식' }

// 그해 매매가 있는 시장마다 그 시장의 거래만 담은 파일 목록. 원화와 달러를 한 숫자로 더하지 않게 결산을 따로 만든다.
// 한 시장뿐이면 나누지 않는다. 매매 없이 받은 다른 통화 배당이나 전에 사서 들고만 있는 주식이 화면에서 사라지지 않게 한다.
export function splitMarkets(files: Trade[][], year: number): { currency: Currency; files: Trade[][] }[] {
  const traded = new Set(files.flat().filter((t) => isDeal(t) && t.tradeDate.startsWith(`${year}-`)).map((t) => t.currency))
  const found = (['USD', 'KRW'] as const).filter((c) => traded.has(c))
  return found.map((currency) => ({
    currency,
    files: found.length > 1 ? files.map((f) => f.filter((t) => t.currency === currency)) : files,
  }))
}

// 매매가 있는 해. 최신순
export const yearsOf = (files: Trade[][]): number[] =>
  [...new Set(files.flat().filter(isDeal).map((t) => Number(t.tradeDate.slice(0, 4))))].sort((a, b) => b - a)

// 처음 보여 줄 해. 매매가 minDeals건 이상인 가장 최근 해, 없으면 매매가 가장 많은 해(같으면 최근).
// 1월에 지난해 1월 1일부터 오늘까지의 내역서를 넣으면 새해 거래 몇 건 때문에 빈 결산이 나오지 않게 한다.
export function defaultYear(files: Trade[][]): number | undefined {
  const deals = dedupe(files).trades.filter(isDeal)
  const counts = yearsOf(files).map((year) => ({ year, n: deals.filter((t) => t.tradeDate.startsWith(`${year}-`)).length }))
  return (counts.find((c) => c.n >= RULES.minDeals) ?? extreme(counts, (c) => c.n, 1))?.year
}

// tickers = 종목 기준표 (src/tickers.ts). 없으면 같이 올린 거래의 이름이 같을 때만 다른 증권사의 종목을 합친다.
// links = 사용자가 직접 이은 종목.
export function buildReport(files: Trade[][], options: { year?: number } & Known = {}): Report | null {
  const { trades: deduped, duplicates } = dedupe(files)
  // 종목 키는 전체 거래로 정해야 연도를 골라도 같은 종목이 같은 키를 받는다.
  const { trades: all, stock, names } = unify(deduped, options.tickers, options.links)
  const years = [...new Set(all.filter(isDeal).map((t) => Number(t.tradeDate.slice(0, 4))))]
  if (!years.length) return null
  const year = options.year !== undefined && years.includes(options.year) ? options.year : undefined
  // 연도를 고르면 그해 말까지의 거래로 짝을 지어 이전 해에 산 주식의 취득일·원가를 안다.
  // 매도·추가 매수·재진입은 그해 것만 기록하고, 보유 중 매수분은 그해 말에 들고 있던 것이다.
  // 그해 뒤의 거래는 잔고도 쓰지 않는다. 서류가 이어지는지 알 수 없어, 뒤의 해 파일을 더했을 때 지난 결산이 바뀌면 안 된다.
  // 경과일 기준일은 그해 마지막 날과 전체 마지막 거래일 중 이른 쪽이다.
  const end = `${year}-12-31`
  const last = all.at(-1)!.tradeDate // dedupe가 날짜순으로 정렬했다
  const m =
    year === undefined
      ? match(all, '', last, stock)
      : match(all.filter((t) => t.tradeDate <= end), `${year}-01-01`, last < end ? last : end, stock)
  const trades = year === undefined ? all : all.filter((t) => t.tradeDate.startsWith(`${year}-`))
  const deals = trades.filter(isDeal)
  const x = metrics(trades, m, stock, names)
  const axes = classify(x, m)
  return {
    coverage: {
      from: deals[0].tradeDate,
      to: deals.at(-1)!.tradeDate,
      accounts: new Set(deals.map((t) => `${t.broker}|${t.accountMasked}`)).size,
      trades: trades.length,
      duplicates: (year === undefined ? duplicates : duplicates.filter((t) => t.tradeDate.startsWith(`${year}-`))).length,
      sells: deals.filter((t) => t.side === 'SELL').length,
      analyzed: m.closes.filter((c) => c.holdDays !== undefined).length,
      excluded: m.excluded,
      unchecked: [...new Map(m.unchecked.map((t) => [`${t.broker}|${t.name}`, { name: t.name, broker: t.broker }])).values()],
      fails: new Set([...trades.filter((t) => verify(t).status === 'FAIL'), ...m.failed]).size,
      years,
      year,
    },
    metrics: x,
    axes: shown(axes),
    type: typesOf(axes)[0],
    subtype: typesOf(axes)[1],
  }
}
