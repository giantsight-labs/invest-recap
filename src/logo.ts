// 종목 로고 찾기. 로고는 미리 받아 한 파일로 묶어 둔 것만 쓰고(scripts/logos.py), 다른 서버에는 묻지 않는다.
// 묶음을 받는 일은 pack.ts가 한다. 이 파일은 Node 테스트에서도 불러오므로 Vite 전용 import를 넣지 않는다.
import { createContext } from 'react'
import { LOGOS } from './logos.ts'
import type { Trade } from './schema.ts'
import { normalize } from './stock.ts'

// 지금 보는 결산에서 종목명으로 로고 주소를 찾는 함수 (Logo.tsx의 Logos가 넣어 준다)
export const LogoOf = createContext<(name: string) => string | undefined>(() => undefined)

// 묶음 풀기. 앞 4바이트는 표의 길이(리틀 엔디언), 그다음은 표(JSON: 티커 → 바이트 수), 나머지는 표 순서대로 이어 붙인 WebP다.
export function unpack(pack: ArrayBuffer): Map<string, Blob> {
  let at = 4 + new DataView(pack).getUint32(0, true)
  const sizes: Record<string, number> = JSON.parse(new TextDecoder().decode(new Uint8Array(pack, 4, at - 4)))
  return new Map(Object.entries(sizes).map(([ticker, size]) => [ticker, new Blob([pack.slice(at, (at += size))], { type: 'image/webp' })]))
}

// 종목명 → 로고 주소(urls: 티커 → 주소). 올린 거래의 ISIN(토스)·종목코드(메리츠)로 먼저 찾고, 식별자가 없으면(키움) 이름이 표와 똑같을 때만 찾는다.
// 못 찾거나 아직 묶음을 받지 못했으면 undefined다. 비슷한 이름을 추측하지 않는다.
export function logoOf(trades: Trade[], urls: ReadonlyMap<string, string>, table = LOGOS): (name: string) => string | undefined {
  const byName = new Map<string, string>()
  for (const t of trades) {
    if (!t.ticker || t.currency !== 'USD') continue
    const ticker = urls.has(t.ticker) ? t.ticker : table[t.ticker]
    if (ticker) byName.set(normalize(t.name), ticker)
  }
  return (name) => {
    const n = normalize(name)
    return urls.get(byName.get(n) ?? table[n])
  }
}
