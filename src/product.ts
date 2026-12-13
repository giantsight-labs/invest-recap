// 종목 이름 → ETF 여부와 레버리지 배수 (구현 계획서 "투자 성향 보고서 지표 추가" 1단계).
export type Product = { etf: boolean; leverage?: 2 | 3 }

// 종목 키(ISIN, 종목코드) → 분류. 이름 규칙이 놓친 종목만 넣는다.
const OVERRIDES: Record<string, Product> = {}

// 앞에 숫자·소수점이 붙은 12X, 1.2X와 뒤에 글자가 이어지는 2XL은 배수로 보지 않는다. 방향(인버스)은 가리지 않는다.
const LEVERAGE = /(?<![\d.])([23])\s*(배|X)(?![A-Z0-9])/

// stock.ts의 normalize()는 공백을 지워 `나스닥100 2배`가 `나스닥1002배`가 되므로 쓰지 않는다.
export function productOf(names: Iterable<string>, key?: string, overrides = OVERRIDES): Product {
  if (key !== undefined && overrides[key]) return overrides[key]
  const ns = [...names].map((n) => n.normalize('NFKC').toUpperCase())
  const x = ns.map((n) => LEVERAGE.exec(n)?.[1]).filter(Boolean)
  if (x.includes('3')) return { etf: true, leverage: 3 }
  if (x.includes('2')) return { etf: true, leverage: 2 }
  return { etf: ns.some((n) => /ETF|ETN/.test(n)) }
}
