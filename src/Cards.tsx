// 결과 화면에서 함께 쓰는 조각: 액체 금속 그림, 유형 카드, 결과 리포트의 핵심 카드(유형 카드 + 숫자 8개, 공유).
import { type PointerEvent, useEffect, useRef, useState } from 'react'
import { DASH, money } from './format.ts'
import { FOIL, METAL, paint, type Shape, SHAPES, still } from './metal.ts'
import { MARKET, type Proof, proofsOf, type Report, typeName } from './report.ts'
import { drawRecap } from './picture.ts'
import { track } from './track.ts'
import './story.css'

const MORPH = 900 // 다음 모양으로 녹아 가는 시간(ms)

// 액체 금속으로 빚은 돈 그림. 바탕색은 감싼 요소의 color에서 읽는다 (story.css .metal).
export function Metal({ shape }: { shape?: Shape }) {
  const host = useRef<HTMLDivElement>(null)
  const morph = useRef({ from: shape ?? 'coin', to: shape ?? 'coin', at: -Infinity })
  const painter = useRef<ReturnType<typeof paint>>(undefined)
  const hidden = !shape

  useEffect(() => {
    if (hidden) return
    const bg = (getComputedStyle(host.current!).color.match(/[\d.]+/g) ?? []).slice(0, 3).map((v) => Number(v) / 255)
    painter.current = paint(host.current!, METAL, (set) => {
      const { from, to, at } = morph.current
      const p = still() ? 1 : Math.min(1, (performance.now() - at) / MORPH)
      set('A', SHAPES.indexOf(from))
      set('B', SHAPES.indexOf(to))
      set('X', p * p * (3 - 2 * p))
      set('C', bg[0], bg[1], bg[2])
    })
    return () => painter.current?.stop()
  }, [hidden])

  useEffect(() => {
    const m = morph.current
    if (!shape || shape === m.to) return
    morph.current = { from: m.to, to: shape, at: performance.now() }
    painter.current?.redraw()
  }, [shape])

  return <div ref={host} className="metal" aria-hidden="true" />
}

// 유형 카드: 포인터를 따라 기울고, 누르면 뒤집혀 근거(문장과 수치)가 보인다. 뒷면이 좁아 근거는 둘까지만 넘긴다
export function TypeCard({ label, name, proofs }: { label?: string; name: string; proofs: Proof[] }) {
  const card = useRef<HTMLButtonElement>(null)
  const foil = useRef<HTMLSpanElement>(null)
  const pointer = useRef([0, 0])
  const [flipped, setFlipped] = useState(false)

  useEffect(() => {
    const p = paint(foil.current!, FOIL, (set) => set('M', pointer.current[0], pointer.current[1]))
    return () => p.stop()
  }, [])

  // x, y는 카드 가운데가 0, 끝이 ±1
  function tilt(x: number, y: number) {
    pointer.current = [x, y]
    card.current!.style.setProperty('--ry', `${x * 18}deg`)
    card.current!.style.setProperty('--rx', `${y * 13}deg`)
  }
  function move(e: PointerEvent<HTMLElement>) {
    if (still()) return
    const r = e.currentTarget.getBoundingClientRect()
    tilt(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2)
  }

  return (
    <div className="card-stage" onPointerMove={move} onPointerLeave={() => tilt(0, 0)}>
      <button ref={card} type="button" className="type-card" aria-pressed={flipped} onClick={() => setFlipped(!flipped)}>
        <span className="face" aria-hidden={flipped}>
          <span ref={foil} className="foil" />
          {label && <span className="label">{label}</span>}
          <strong>
            {name.split(' ').map((w) => (
              <span key={w}>{w} </span>
            ))}
          </strong>
        </span>
        <span className="face rear" aria-hidden={!flipped}>
          {proofs.map((p) => (
            <span key={p.axis} className="row">
              {p.label} <b>{p.say}</b> {p.note}
            </span>
          ))}
          {!proofs.length && <span className="row">거래가 더 쌓이면 알려 드려요</span>}
        </span>
      </button>
    </div>
  )
}

// 1. 핵심 카드: 이것만 봐도 한 해를 알 수 있게. 이미지나 글로 복사해 붙여 넣을 수 있다.
export function Highlight({ report }: { report: Report }) {
  const { coverage: c, metrics: x, type, subtype } = report
  const [said, setSaid] = useState('')
  const title = `${c.year ?? ''}년 내 ${MARKET[x.currency]} 결산`
  const most = x.mostTraded[0]
  const nums: [string, string][] = [
    ['매수 횟수', `${x.buys}번`],
    ['매도 횟수', `${x.sells}번`],
    ['총 매수금액', money(x.amount.buy, x.currency)],
    ['총 매도금액', money(x.amount.sell, x.currency)],
    ['가장 많이 거래한 종목', most ? `${most.name} · ${most.trades}번` : DASH],
    // 유형을 정할 때 쓰는 값 하나만 보여 준다
    ['보유 기간 중앙값', x.holdMedian === undefined ? DASH : Math.round(x.holdMedian) === 0 ? '당일' : `${Math.round(x.holdMedian)}일`],
    ['익절 횟수', `${x.wins}번`],
    ['손절 횟수', `${x.cuts}번`],
  ]

  async function copyText() {
    const text = [`${title} · ${typeName(type)}`, ...nums.map(([k, v]) => `${k}: ${v}`), '스노우볼'].join('\n')
    try {
      await navigator.clipboard.writeText(text)
      track('snowball_result_copied')
      setSaid('글을 복사했어요. 붙여 넣으면 돼요.')
    } catch {
      setSaid('복사하지 못했어요. 브라우저가 클립보드를 막고 있어요.')
    }
  }
  async function copyImage() {
    const image = drawRecap(title, typeName(type), nums)
    try {
      // Safari는 누른 순간에 write를 불러야 해서 Blob 대신 Promise를 넘긴다
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': image })])
      track('snowball_result_copied')
      setSaid('이미지를 복사했어요. 붙여 넣으면 돼요.')
    } catch {
      // 클립보드에 이미지를 못 넣는 브라우저는 파일로 저장한다
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(await image), download: `스노우볼-투자결산-${c.year}-${MARKET[x.currency]}.png` })
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 1000)
      track('snowball_result_copied')
      setSaid('이미지를 파일로 저장했어요.')
    }
  }

  return (
    <article className="core" id="core" tabIndex={-1}>
      <h2>{title}</h2>
      <p className="muted">
        {c.from} ~ {c.to} · 계좌 {c.accounts}개 · 거래 {c.trades}건
      </p>
      <div className="core-body">
        <TypeCard label={`${c.year}년 투자 유형`} name={typeName(type)} proofs={proofsOf([type, subtype])} />
        <dl>
          {nums.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="share">
        <button type="button" className="cta" onClick={copyImage}>
          이미지 복사
        </button>
        <button type="button" className="secondary cta" onClick={copyText}>
          글 복사
        </button>
      </div>
      <p className="muted" role="status">
        {said}
      </p>
    </article>
  )
}
