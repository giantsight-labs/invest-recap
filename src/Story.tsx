// 연말결산 스토리 (#story). 한 화면에 숫자 하나씩 넘겨 본다. 무엇을 보여 줄지는 story.ts가 정한다.
import { type CSSProperties, type PointerEvent, useEffect, useRef, useState } from 'react'
import Candle from './Candle.tsx'
import { FOIL, METAL, paint, type Shape, SHAPES, still } from './metal.ts'
import type { Slide } from './story.ts'
import type { SlideB } from './storyB.ts'
import './story.css'
import './b.css'

// 손실이 난 해에는 방울이 떠오르지 않고 가라앉는다. 유형 장면은 카드가 금속이라 덩어리가 없다.
function shapeOf(s: Slide): Shape | undefined {
  if (s.id === 'return') return s.count!.to < 0 ? 'sink' : 'rise'
  return ({ cover: 'orb', best: 'star', hold: 'hourglass', win: 'ring', reentry: 'band', type: undefined } as const)[s.id]
}

const MORPH = 900 // 다음 모양으로 녹아 가는 시간(ms)

export function Metal({ shape }: { shape?: Shape }) {
  const host = useRef<HTMLDivElement>(null)
  const morph = useRef({ from: shape ?? 'orb', to: shape ?? 'orb', at: -Infinity })
  const painter = useRef<ReturnType<typeof paint>>(undefined)
  const hidden = !shape

  useEffect(() => {
    if (hidden) return // 카드 장면에서는 그리지 않는다
    // 배경색은 CSS 변수 하나(--s-bg)만 고치면 되게 거기서 읽는다.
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

// 숫자는 크게, 단위는 작게
function Num({ text }: { text: string }) {
  const [, n, unit] = text.match(/^([-+\d.]+)(\D*)$/) ?? ['', text, '']
  return (
    <>
      {n}
      {unit && <small>{unit}</small>}
    </>
  )
}

function Count({ to, fmt }: NonNullable<Slide['count']>) {
  const [n, setN] = useState(() => (still() ? to : 0))
  useEffect(() => {
    if (still()) return
    let raf = 0
    const start = performance.now()
    const tick = (now: number) => {
      const p = Math.min(1, Math.max(0, (now - start) / 1400))
      setN(p < 1 ? to * (1 - (1 - p) ** 4) : to)
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [to])
  return <Num text={fmt(n)} />
}

function TypeCard({ slide, b }: { slide: Slide; b?: SlideB }) {
  const card = useRef<HTMLButtonElement>(null)
  const foil = useRef<HTMLSpanElement>(null)
  const pointer = useRef([0, 0])
  const [flipped, setFlipped] = useState(false)

  const plain = !!b
  useEffect(() => {
    if (plain) return
    const p = paint(foil.current!, FOIL, (set) => set('M', pointer.current[0], pointer.current[1]))
    return () => p.stop()
  }, [plain])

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
      <button ref={card} type="button" className="card" aria-pressed={flipped} onClick={() => setFlipped(!flipped)}>
        <span className="face" aria-hidden={flipped}>
          <span ref={foil} className="foil" />
          <span className="label">{slide.kicker}</span>
          {b && <Candle mood={b.mood} />}
          <strong>
            {slide.big.split(' ').map((w) => (
              <span key={w}>{w} </span>
            ))}
          </strong>
        </span>
        <span className="face rear" aria-hidden={!flipped}>
          {slide.card!.map(([k, v]) => (
            <span key={k} className="row">
              {k} <b>{v}</b>
            </span>
          ))}
        </span>
      </button>
    </div>
  )
}

// quip이 있는 장면이면 B안(storyB.ts)이다
export default function Story({ slides }: { slides: (Slide | SlideB)[] }) {
  const [at, setAt] = useState(0)
  const last = slides.length - 1
  const s = slides[Math.min(at, last)]
  const b = 'quip' in s ? s : undefined
  const loss = s.id === 'return' && s.count!.to < 0

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') setAt((v) => Math.min(last, v + 1))
      if (e.key === 'ArrowLeft') setAt((v) => Math.max(0, v - 1))
      if (e.key === 'Escape') location.hash = '#report'
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [last])

  return (
    <main className={b ? 'story b' : 'story'}>
      {b ? !s.card && <Candle key={`candle-${s.id}`} mood={b.mood} down={b.mood === 'cry'} /> : <Metal shape={shapeOf(s)} />}

      <div className="top">
        <div className="bars" aria-hidden="true">
          {slides.map((x, k) => (
            <span key={x.id} data-on={k <= at || undefined} />
          ))}
        </div>
        <a href="#report">닫기</a>
      </div>

      <button type="button" className="go prev" aria-label="이전" disabled={at === 0} onClick={() => setAt(at - 1)} />
      <button type="button" className="go next" aria-label="다음" disabled={at >= last} onClick={() => setAt(at + 1)} />

      {/* key가 바뀌면 다시 그려져 등장·카운트업이 장면마다 처음부터 돈다 */}
      <section key={s.id} className="slide" data-slide={s.id}>
        {s.card ? (
          <TypeCard slide={s} b={b} />
        ) : (
          <>
            <p className="kicker">{s.kicker}</p>
            {/* 글자 수로 크기를 정해 긴 수익률도 한 줄에 들어간다 */}
            <h1
              data-text={s.id === 'best' || undefined}
              data-sign={s.id === 'return' ? (loss ? 'down' : 'up') : undefined}
              style={{ '--len': s.big.length } as CSSProperties}
            >
              {s.count ? (
                <>
                  <span aria-hidden="true">
                    <Count {...s.count} />
                  </span>
                  <span className="unseen">{s.big}</span>
                </>
              ) : (
                s.big
              )}
            </h1>
          </>
        )}
        <p className="sub">{s.sub}</p>
        {b && <p className="quip">{b.quip}</p>}
      </section>
    </main>
  )
}
