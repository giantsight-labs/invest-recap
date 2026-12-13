// 통합 종목 키. 증권사가 달라도 같은 종목이면 같은 키를 준다 (개발 기획서 "종목 식별").
import type { Trade } from './schema.ts'

// 공백, 괄호, 전각·반각 차이를 없앤다. 비슷한 이름을 추측해서 묶지는 않는다.
export const normalize = (name: string) => name.normalize('NFKC').replace(/[\s()[\]{}]/g, '').toUpperCase()

// 같이 올린 거래 중 ISIN이 있는 거래의 정규화 이름과 같으면(통화도 같아야 한다) 그 ISIN을 쓴다.
// 키는 ISIN 아니면 `이름:통화`라서 통화가 다른 거래는 이름이 같아도 묶이지 않는다.
export function stockKeys(trades: Trade[]): (t: Trade) => string {
  const isin = new Map<string, string>()
  for (const t of trades) if (t.ticker) isin.set(`${normalize(t.name)}:${t.currency}`, t.ticker)
  return (t) => {
    if (t.ticker) return t.ticker
    const k = `${normalize(t.name)}:${t.currency}`
    return isin.get(k) ?? k
  }
}
