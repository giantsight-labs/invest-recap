import { type PointerEvent, useState } from 'react'
import { money, tone } from './format.ts'

export type Point = { date: string; pnl: number }

const W = 600
const H = 160
const PAD = 8 // 선 두께와 표시 점이 잘리지 않게

// 누적 실현손익 선. 축·격자 없이 선 하나와 0 기준선만 그린다.
// 시작일(from)에 0에서 출발해 매도일마다 한 점씩 이어 간다. 가로축은 실제 날짜 간격이다.
export default function Chart({
  from,
  points,
  currency,
  onHover,
}: {
  from: string
  points: Point[]
  currency: string
  onHover: (p?: Point) => void
}) {
  const [active, setActive] = useState<number>()
  const all = [{ date: from, pnl: 0 }, ...points]
  const t = all.map((p) => Date.parse(p.date))
  const t0 = t[0]
  const span = t.at(-1)! - t0 || 1
  const lo = Math.min(0, ...all.map((p) => p.pnl))
  const hi = Math.max(0, ...all.map((p) => p.pnl))
  const x = (i: number) => PAD + ((t[i] - t0) / span) * (W - 2 * PAD)
  const y = (v: number) => PAD + (hi === lo ? 0.5 : (hi - v) / (hi - lo)) * (H - 2 * PAD)
  const last = all.at(-1)!

  // 포인터의 가로 위치에서 가장 가까운 점을 고른다
  function move(e: PointerEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect()
    const px = ((e.clientX - r.left) / r.width) * W
    let best = 0
    for (let i = 1; i < all.length; i++) if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i
    setActive(best)
    onHover(all[best])
  }

  return (
    <svg
      className={`chart ${tone(last.pnl) ?? ''}`}
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={`${from} ~ ${last.date} 누적 실현손익 ${money(last.pnl, currency, true)}`}
      onPointerDown={move}
      onPointerMove={move}
      onPointerLeave={() => {
        setActive(undefined)
        onHover(undefined)
      }}
    >
      <line className="zero" x1={0} x2={W} y1={y(0)} y2={y(0)} />
      <polyline points={all.map((p, i) => `${x(i)},${y(p.pnl)}`).join(' ')} />
      {active !== undefined && (
        <>
          <line className="cursor" x1={x(active)} x2={x(active)} y1={0} y2={H} />
          <circle cx={x(active)} cy={y(all[active].pnl)} r={4} />
        </>
      )}
    </svg>
  )
}

// 종목 줄의 작은 선. 0에서 출발해 매도마다 누적 손익을 잇는다. 가로축은 매도 순서다.
export function Spark({ pnls }: { pnls: number[] }) {
  const ys = pnls.reduce((a, p) => [...a, a.at(-1)! + p], [0])
  const lo = Math.min(...ys)
  const hi = Math.max(...ys)
  const w = 64
  const h = 24
  const y = (v: number) => 2 + (hi === lo ? 0.5 : (hi - v) / (hi - lo)) * (h - 4)
  return (
    <svg className={`spark ${tone(ys.at(-1)) ?? ''}`} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <polyline points={ys.map((v, i) => `${(i / (ys.length - 1)) * w},${y(v)}`).join(' ')} />
    </svg>
  )
}
