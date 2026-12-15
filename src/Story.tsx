// 연말결산 스토리 (#story). 한 화면에 숫자 하나씩 넘겨 본다. 무엇을 보여 줄지는 story.ts가 정한다.
import { type PointerEvent, useEffect, useRef, useState } from 'react'
import type { Slide } from './story.ts'
import './story.css'

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches

// ponytail: 장면마다 같은 동전에 기호만 바꾼다. 전용 3D 에셋이 생기면 여기서 이미지로 바꾼다.
const GLYPH: Partial<Record<Slide['id'], string>> = { return: '$', best: '★', hold: '∞', win: '✓', reentry: '↺' }

function Coin({ glyph }: { glyph: string }) {
  return (
    <span className="coin-stage" aria-hidden="true">
      <span className="coin">
        {[0, 1, 2, 3, 4].map((n) => (
          <i key={n} />
        ))}
        <i className="side">{glyph}</i>
        <i className="side rear">{glyph}</i>
      </span>
    </span>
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
  return <>{fmt(n)}</>
}

function TypeCard({ slide }: { slide: Slide }) {
  const card = useRef<HTMLButtonElement>(null)
  const [flipped, setFlipped] = useState(false)

  // CSP가 style 속성을 막아서 값은 setProperty로만 넣는다.
  function tilt(x: number, y: number) {
    const s = card.current!.style
    s.setProperty('--ry', `${(x - 0.5) * 28}deg`)
    s.setProperty('--rx', `${(0.5 - y) * 22}deg`)
    s.setProperty('--fx', `${x * 100}%`)
    s.setProperty('--fy', `${y * 100}%`)
  }
  function move(e: PointerEvent<HTMLElement>) {
    if (still()) return
    const r = e.currentTarget.getBoundingClientRect()
    tilt((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height)
  }

  return (
    <div className="card-stage" onPointerMove={move} onPointerLeave={() => tilt(0.5, 0.5)}>
      <button ref={card} type="button" className="card" aria-pressed={flipped} onClick={() => setFlipped(!flipped)}>
        <span className="face" aria-hidden={flipped}>
          <span className="ring" />
          <span className="kicker">{slide.kicker}</span>
          <strong>{slide.big}</strong>
          <span className="foil" />
        </span>
        <span className="face rear" aria-hidden={!flipped}>
          {slide.card!.map(([k, v]) => (
            <span key={k} className="row">
              {k} <b>{v}</b>
            </span>
          ))}
          <span className="foil" />
        </span>
      </button>
    </div>
  )
}

export default function Story({ slides }: { slides: Slide[] }) {
  const [at, setAt] = useState(0)
  const last = slides.length - 1
  const s = slides[Math.min(at, last)]
  const glyph = GLYPH[s.id]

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
    <main className="story">
      <span className="blob one" />
      <span className="blob two" />
      <span className="blob three" />
      <svg className="grain" aria-hidden="true">
        <filter id="story-grain">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" />
        </filter>
        <rect width="100%" height="100%" filter="url(#story-grain)" />
      </svg>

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
        {glyph && <Coin glyph={glyph} />}
        {s.card ? (
          <TypeCard slide={s} />
        ) : (
          <>
            <p className="kicker">{s.kicker}</p>
            <h1 data-text={!s.count && s.id !== 'cover' ? '' : undefined}>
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
      </section>
    </main>
  )
}
