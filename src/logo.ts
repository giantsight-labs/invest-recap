// 종목 로고 찾기. 로고는 미리 받아 public/logos에 둔 것만 쓰고(scripts/logos.py), 다른 서버에는 묻지 않는다.
import { LOGOS } from './logos.ts'
import type { Trade } from './schema.ts'
import { normalize } from './stock.ts'

// 종목명 → 로고 주소. 올린 거래의 ISIN(토스)·종목코드(메리츠)로 먼저 찾고, 식별자가 없으면(키움) 이름이 표와 똑같을 때만 찾는다.
// 못 찾으면 undefined다. 비슷한 이름을 추측하지 않는다. 표가 비어 있으면(로고를 아직 안 받았으면) 아무것도 찾지 않는다.
export function logoOf(trades: Trade[], table = LOGOS): (name: string) => string | undefined {
  const have = new Set(Object.values(table))
  const byName = new Map<string, string>()
  for (const t of trades) {
    if (!t.ticker || t.currency !== 'USD') continue
    const ticker = have.has(t.ticker) ? t.ticker : table[t.ticker]
    if (ticker) byName.set(normalize(t.name), ticker)
  }
  return (name) => {
    const n = normalize(name)
    const ticker = byName.get(n) ?? table[n]
    return ticker && `/logos/${ticker}.png`
  }
}
