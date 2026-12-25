// 결과 페이지의 카드: 핵심 카드(유형 카드 + 숫자 8개, 공유)와 장면 카드(그림 하나 + 숫자 하나). 무엇을 보여 줄지는 story.ts가 정한다.
import { type CSSProperties, type PointerEvent, useEffect, useRef, useState } from 'react'
import { DASH, money } from './format.ts'
import { FOIL, METAL, paint, type Shape, SHAPES, still } from './metal.ts'
import { MARKET, type Report, typeName } from './report.ts'
import type { Slide } from './story.ts'
import './story.css'

const MORPH = 900 // 다음 모양으로 녹아 가는 시간(ms)

// 액체 금속 덩어리. 바탕색은 감싼 요소의 color에서 읽는다 (story.css .metal).
export function Metal({ shape }: { shape?: Shape }) {
  const host = useRef<HTMLDivElement>(null)
  const morph = useRef({ from: shape ?? 'orb', to: shape ?? 'orb', at: -Infinity })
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

// run이 켜지면 0에서 to까지 세어 올린다
function Count({ to, fmt, run }: NonNullable<Slide['count']> & { run: boolean }) {
  const [n, setN] = useState(() => (still() ? to : 0))
  useEffect(() => {
    if (!run || still()) return
    let raf = 0
    const start = performance.now()
    const tick = (now: number) => {
      const p = Math.min(1, Math.max(0, (now - start) / 1400))
      setN(p < 1 ? to * (1 - (1 - p) ** 4) : to)
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [to, run])
  return <Num text={fmt(n)} />
}

// 유형 카드: 포인터를 따라 기울고, 누르면 뒤집혀 근거가 보인다
function TypeCard({ label, name, rows }: { label: string; name: string; rows: [string, string][] }) {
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
          <span className="label">{label}</span>
          <strong>
            {name.split(' ').map((w) => (
              <span key={w}>{w} </span>
            ))}
          </strong>
          <span className="label">눌러서 근거 보기</span>
        </span>
        <span className="face rear" aria-hidden={!flipped}>
          {rows.map(([k, v]) => (
            <span key={k} className="row">
              {k} <b>{v}</b>
            </span>
          ))}
        </span>
      </button>
    </div>
  )
}

// 공유 이미지. 화면의 핵심 카드를 캔버스에 다시 그린다 (DOM을 찍는 라이브러리 없이). 색은 story.css 변수에서 읽는다.
async function draw(title: string, type: string, nums: [string, string][]): Promise<Blob> {
  await document.fonts.ready
  const css = getComputedStyle(document.documentElement)
  const color = (name: string) => css.getPropertyValue(name).trim()
  const [W, H, P] = [1080, 1350, 72]
  const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H })
  const g = canvas.getContext('2d')!
  // 넓이 w에 들어갈 때까지 글자를 줄인다. 반까지 줄여도 넘치면 fillText가 눌러 담는다.
  const put = (text: string, x: number, y: number, w: number, weight: number, px: number, fill: string) => {
    g.fillStyle = fill
    let size = px
    do g.font = `${weight} ${size}px 'Pretendard Variable', Pretendard, sans-serif`
    while (g.measureText(text).width > w && (size -= 2) > px / 2)
    g.fillText(text, x, y, w)
  }
  g.fillStyle = color('--s-bg')
  g.fillRect(0, 0, W, H)
  put(title, P, 116, W - 2 * P, 600, 40, color('--s-fg'))
  // --s-foil과 같은 색
  const foil = g.createLinearGradient(P, 170, W - P, 530)
  for (const [at, c] of [[0, '#e9e4f2'], [0.35, '#bcd6f5'], [0.65, '#f2c9b8'], [1, '#dfeee2']] as const) foil.addColorStop(at, c)
  g.fillStyle = foil
  g.beginPath()
  g.roundRect(P, 170, W - 2 * P, 360, 40)
  g.fill()
  put('올해의 투자 유형', P + 48, 250, W - 2 * P - 96, 600, 34, color('--s-ink'))
  put(type, P + 48, 466, W - 2 * P - 96, 700, 104, color('--s-ink'))
  const col = (W - 2 * P) / 2
  nums.forEach(([k, v], i) => {
    const x = P + (i % 2) * col
    const y = 640 + Math.floor(i / 2) * 165
    put(k, x, y, col - 32, 500, 30, color('--s-muted'))
    put(v, x, y + 62, col - 32, 700, 50, color('--s-fg'))
  })
  put('투자 연말결산 by GiantSight · 거래내역서는 내 기기를 떠나지 않아요', P, H - 72, W - 2 * P, 500, 28, color('--s-muted'))
  return new Promise((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error('이미지를 만들지 못했어요'))), 'image/png'))
}

// 1. 핵심 카드: 이것만 봐도 한 해를 알 수 있게. 이미지나 글로 복사해 붙여 넣을 수 있다.
export function Highlight({ report }: { report: Report }) {
  const { coverage: c, metrics: x, axes, type } = report
  const [said, setSaid] = useState('')
  const title = `${c.year ?? ''}년 내 ${MARKET[x.currency]} 결산`
  const most = x.mostTraded[0]
  const nums: [string, string][] = [
    ['매수 횟수', `${x.buys}번`],
    ['매도 횟수', `${x.sells}번`],
    ['총 매수금액', money(x.amount.buy, x.currency)],
    ['총 매도금액', money(x.amount.sell, x.currency)],
    ['가장 많이 거래한 종목', most ? `${most.name} · ${most.trades}번` : DASH],
    ['평균 보유기간', x.holdMean === undefined ? DASH : `${Math.round(x.holdMean)}일`],
    ['싸게 사서 비싸게 판 횟수', `${x.wins}번`],
    ['비싸게 사서 싸게 판 횟수', `${x.cuts}번`],
  ]
  const rows = axes.map((a): [string, string] => [a.axis, a.label ? `${a.label}${a.value ? ` · ${a.value}` : ''}` : '아직 몰라요'])

  async function copyText() {
    const text = [`${title} · ${typeName(type)}`, ...nums.map(([k, v]) => `${k}: ${v}`), '투자 연말결산 by GiantSight'].join('\n')
    try {
      await navigator.clipboard.writeText(text)
      setSaid('글을 복사했어요. 붙여 넣으면 돼요.')
    } catch {
      setSaid('복사하지 못했어요. 브라우저가 클립보드를 막고 있어요.')
    }
  }
  async function copyImage() {
    const image = draw(title, typeName(type), nums)
    try {
      // Safari는 누른 순간에 write를 불러야 해서 Blob 대신 Promise를 넘긴다
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': image })])
      setSaid('이미지를 복사했어요. 붙여 넣으면 돼요.')
    } catch {
      // 클립보드에 이미지를 못 넣는 브라우저는 파일로 저장한다
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(await image), download: `투자-연말결산-${c.year}-${MARKET[x.currency]}.png` })
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 1000)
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
        <TypeCard label="올해의 투자 유형" name={typeName(type)} rows={rows} />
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
        <button type="button" onClick={copyImage}>
          이미지 복사
        </button>
        <button type="button" className="secondary" onClick={copyText}>
          글 복사
        </button>
      </div>
      <p className="muted" role="status">
        {said || '이미지와 글은 이 기기에서 만들어요. 본전(±1%)인 매도는 횟수에서 뺐어요.'}
      </p>
    </article>
  )
}

// 장면 카드의 그림. 손실이 난 해에는 방울이 가라앉는다.
const SHAPE: Record<Slide['id'], Shape> = {
  cover: 'orb',
  type: 'orb',
  return: 'rise',
  best: 'star',
  hold: 'hourglass',
  quick: 'band',
  win: 'ring',
  reentry: 'band',
  pyramid: 'rise',
  dip: 'sink',
  topBuy: 'ring',
  topSell: 'orb',
}
const shapeOf = (s: Slide) => (s.id === 'return' && s.count!.to < 0 ? 'sink' : SHAPE[s.id])

// 화면에 반쯤 들어오면 한 번 켜진다. 금속 그림(WebGL)도 이때 올려 한꺼번에 많이 뜨지 않게 한다.
function Moment({ s }: { s: Slide }) {
  const ref = useRef<HTMLLIElement>(null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return
        setSeen(true)
        io.disconnect()
      },
      { threshold: 0.5 },
    )
    io.observe(ref.current!)
    return () => io.disconnect()
  }, [])
  return (
    <li ref={ref} className="moment" data-seen={seen || undefined}>
      {/* ponytail: 카드마다 WebGL 하나. 브라우저 한도(보통 16개)에 닿을 만큼 카드가 늘면 그림 하나를 돌려 쓴다 */}
      {seen && <Metal shape={shapeOf(s)} />}
      <p className="kicker">{s.kicker}</p>
      <p className="big" data-text={!s.count || undefined} style={{ '--len': s.big.length } as CSSProperties}>
        {s.count ? (
          <>
            <span aria-hidden="true">
              <Count {...s.count} run={seen} />
            </span>
            <span className="unseen">{s.big}</span>
          </>
        ) : (
          s.big
        )}
      </p>
      <p className="sub">{s.sub}</p>
    </li>
  )
}

// 2. 장면 카드: 가로로 넘겨 본다
export function Moments({ cards }: { cards: Slide[] }) {
  const row = useRef<HTMLOListElement>(null)
  const go = (dir: 1 | -1) => row.current?.scrollBy({ left: dir * row.current.clientWidth * 0.8, behavior: still() ? 'instant' : 'smooth' })
  return (
    <section className="moments" aria-labelledby="moments-title">
      <header>
        <h2 id="moments-title">올해의 장면</h2>
        <div>
          <button type="button" className="secondary" aria-label="이전 카드" onClick={() => go(-1)}>
            ‹
          </button>
          <button type="button" className="secondary" aria-label="다음 카드" onClick={() => go(1)}>
            ›
          </button>
        </div>
      </header>
      <ol ref={row}>
        {cards.map((s) => (
          <Moment key={s.id} s={s} />
        ))}
      </ol>
    </section>
  )
}
