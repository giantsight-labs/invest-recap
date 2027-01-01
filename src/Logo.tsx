// 종목명 앞의 작은 로고. 표에 없는 종목이거나 오프라인이라 못 받으면 아무것도 그리지 않는다.
import { type ReactNode, use, useEffect, useMemo, useSyncExternalStore } from 'react'
import { LogoOf, logoOf } from './logo.ts'
import { loadLogos, logoUrls, onLogos } from './pack.ts'
import type { Trade } from './schema.ts'

export function Logos({ trades, children }: { trades: Trade[]; children: ReactNode }) {
  const urls = useSyncExternalStore(onLogos, logoUrls, logoUrls)
  // 로고가 있는 종목이 없어도 받는다. 받았는지로도 종목을 짐작할 수 없게 한다
  useEffect(() => {
    const load = () => void loadLogos()
    load()
    addEventListener('online', load)
    return () => removeEventListener('online', load)
  }, [])
  // 묶음이 늦게 오면 함수가 바뀌어 화면과 카드 이미지(Funnel.tsx의 Recap)를 다시 그린다
  const find = useMemo(() => logoOf(trades, urls), [trades, urls])
  return <LogoOf value={find}>{children}</LogoOf>
}

export function Logo({ name }: { name?: string }) {
  const src = use(LogoOf)(name ?? '')
  if (!src) return null
  return <img className="logo" src={src} alt="" width={20} height={20} onError={(e) => (e.currentTarget.hidden = true)} />
}
