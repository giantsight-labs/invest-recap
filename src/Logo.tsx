// 종목명 앞의 작은 로고. 표에 없는 종목이거나 오프라인이라 못 받으면 아무것도 그리지 않는다.
import { type ReactNode, use, useMemo } from 'react'
import { LogoOf, logoOf } from './logo.ts'
import type { Trade } from './schema.ts'

export function Logos({ trades, children }: { trades: Trade[]; children: ReactNode }) {
  const find = useMemo(() => logoOf(trades), [trades])
  return <LogoOf value={find}>{children}</LogoOf>
}

export function Logo({ name }: { name?: string }) {
  const src = use(LogoOf)(name ?? '')
  if (!src) return null
  return <img className="logo" src={src} alt="" width={20} height={20} loading="lazy" onError={(e) => (e.currentTarget.hidden = true)} />
}
