// 통합 종목 키. 증권사가 달라도 같은 종목이면 같은 키를 준다 (개발 기획서 "종목 식별").
import type { Trade } from './schema.ts'

// 공백, 괄호, 전각·반각 차이를 없앤다. 비슷한 이름을 추측해서 묶지는 않는다.
export const normalize = (name: string) => name.normalize('NFKC').replace(/[\s()[\]{}]/g, '').toUpperCase()

const ISIN = /^[A-Z]{2}[A-Z0-9]{9}\d$/

// 같이 올린 거래 중 ISIN이 있는 거래(토스)의 정규화 이름과 같으면(통화도 같아야 한다) 그 ISIN을 쓴다.
// 없으면 종목코드(메리츠 AA 등), 그것도 없으면 다른 종목코드 거래의 이름으로 찾고, 끝으로 `이름:통화`다.
// 그래서 통화가 다른 거래는 이름이 같아도 묶이지 않는다.
export function stockKeys(trades: Trade[]): (t: Trade) => string {
  const isin = new Map<string, string>()
  const code = new Map<string, string>()
  for (const t of trades) if (t.ticker) (ISIN.test(t.ticker) ? isin : code).set(`${normalize(t.name)}:${t.currency}`, t.ticker)
  return (t) => {
    if (t.ticker && ISIN.test(t.ticker)) return t.ticker
    const k = `${normalize(t.name)}:${t.currency}`
    return isin.get(k) ?? t.ticker ?? code.get(k) ?? k
  }
}
