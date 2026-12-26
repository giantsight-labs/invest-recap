// 통합 종목 키. 증권사가 달라도 같은 종목이면 같은 키를 준다 (개발 기획서 "종목 식별").
import type { Trade } from './schema.ts'

// 공백, 괄호, 전각·반각 차이를 없앤다. 비슷한 이름을 추측해서 묶지는 않는다.
export const normalize = (name: string) => name.normalize('NFKC').replace(/[\s()[\]{}]/g, '').toUpperCase()

// 종목 기준표: ISIN 또는 정규화한 종목명 → 티커 (src/tickers.ts). 미국 상장 종목만 있다.
export type Tickers = Record<string, string>
const NONE: Tickers = {}

const ISIN = /^[A-Z]{2}[A-Z0-9]{9}\d$/
// 국내 보통주와 ETF의 ISIN은 KR7 + 종목코드 6자리 + 00 + 검증 숫자다. 우선주는 종목코드와 달라서 바꾸지 않는다.
const KR = /^KR7([0-9A-Z]{5}0)00\d$/
// 티커 표기를 하나로 맞춘다. BRK/B, BRK-B → BRK.B. scripts/tickers.py의 symbol()과 같아야 한다.
const symbol = (code: string) => code.trim().toUpperCase().replace(/[/-]/g, '.')

// 증권사가 준 식별자(토스 ISIN, 메리츠 종목코드)만으로 정한 키. 식별자가 없으면(키움) undefined.
// 달러 종목은 티커, 국내 종목은 6자리 종목코드로 맞춘다. 기준표에 없는 ISIN은 그대로 둔다.
function own(t: Trade, table: Tickers): string | undefined {
  if (!t.ticker) return undefined
  if (t.currency === 'KRW') return KR.exec(t.ticker)?.[1] ?? t.ticker.replace(/^A(?=\d[\dA-Z]{5}$)/, '')
  return ISIN.test(t.ticker) ? (table[t.ticker] ?? t.ticker) : symbol(t.ticker)
}

// 식별자가 먼저고 이름은 그다음이다.
// 1. ISIN이나 종목코드가 있으면 기준표로 티커를 찾는다. 그래서 토스의 `애플`과 메리츠의 `APPLE INC`가 같은 키를 받는다.
// 2. 기준표가 모르는 ISIN은 같이 올린 거래 중 정규화 이름이 같은(통화도 같아야 한다) 종목코드 거래와 묶는다.
// 3. 식별자가 없는 거래는 같이 올린 거래 중 이름이 같은 거래의 키, 기준표의 이름, 끝으로 `이름:통화` 순이다.
// 통화가 다른 거래는 이름이 같아도 묶이지 않는다.
export function stockKeys(trades: Trade[], table: Tickers = NONE): (t: Trade) => string {
  const nameOf = (t: Trade) => `${normalize(t.name)}:${t.currency}`
  const unknown = new Map<string, string>() // 이름 → 기준표가 모르는 ISIN
  const isin = new Map<string, string>() // 이름 → ISIN이 있는 거래의 키
  const code = new Map<string, string>() // 이름 → 종목코드가 있는 거래의 키
  for (const t of trades) {
    const k = own(t, table)
    if (!k) continue
    if (ISIN.test(k)) unknown.set(nameOf(t), k)
    ;(ISIN.test(t.ticker!) ? isin : code).set(nameOf(t), k)
  }
  return (t) => {
    const k = own(t, table)
    const n = nameOf(t)
    if (k) return ISIN.test(t.ticker!) ? k : (unknown.get(n) ?? k)
    return isin.get(n) ?? code.get(n) ?? (t.currency === 'USD' ? table[normalize(t.name)] : undefined) ?? n
  }
}

// 같은 종목의 이름을 하나로 맞춘 거래와 그 거래의 종목 키. 증권사마다 이름이 달라도 화면에는 한 이름만 나온다.
// 대표 이름은 ISIN이 있는 거래(토스), 종목코드가 있는 거래, 그 밖의 거래 순으로 먼저 나온 것이다.
// names = 종목 키 → 증권사들이 쓴 원래 이름들.
export function unify(trades: Trade[], table: Tickers = NONE): { trades: Trade[]; stock: (t: Trade) => string; names: Map<string, Set<string>> } {
  const key = stockKeys(trades, table)
  const rank = (t: Trade) => (!t.ticker ? 2 : ISIN.test(t.ticker) ? 0 : 1)
  const best = new Map<string, Trade>()
  const names = new Map<string, Set<string>>()
  for (const t of trades) {
    const b = best.get(key(t))
    if (!b || rank(t) < rank(b)) best.set(key(t), t)
    names.set(key(t), (names.get(key(t)) ?? new Set()).add(t.name))
  }
  const keys = new Map<Trade, string>()
  const out = trades.map((t) => {
    const k = key(t)
    const { name } = best.get(k)!
    const u = name === t.name ? t : { ...t, name }
    keys.set(u, k)
    return u
  })
  // 이름을 바꾼 거래는 이름으로 키를 다시 찾을 수 없어서 적어 둔 키를 쓴다.
  return { trades: out, stock: (t) => keys.get(t) ?? key(t), names }
}
