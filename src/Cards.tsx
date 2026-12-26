// 결과 화면에서 함께 쓰는 조각: 액체 금속 그림, 유형 카드, 결과 리포트의 핵심 카드(유형 카드 + 숫자 8개, 공유).
import { type PointerEvent, useEffect, useRef, useState } from 'react'
import { DASH, money } from './format.ts'
import { FOIL, METAL, paint, type Shape, SHAPES, still } from './metal.ts'
import { MARKET, type Proof, proofsOf, type Report, typeName } from './report.ts'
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

// 유형 카드: 포인터를 따라 기울고, 누르면 뒤집혀 근거가 보인다. 뒷면이 좁아 근거는 둘까지만 넘긴다
export function TypeCard({ label, name, proofs }: { label: string; name: string; proofs: Proof[] }) {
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
          {proofs.map((p) => (
            <span key={p.axis} className="row">
              {p.label} <b>{p.lead}</b> {p.text}
            </span>
          ))}
          {!proofs.length && <span className="row">거래가 더 쌓이면 알려 드려요</span>}
        </span>
      </button>
    </div>
  )
}

const NOTICE = '올린 거래내역서만으로 계산해 실제 계좌와 다를 수 있어요 · 투자 권유가 아니에요'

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
    const y = 630 + Math.floor(i / 2) * 155
    put(k, x, y, col - 32, 500, 30, color('--s-muted'))
    put(v, x, y + 62, col - 32, 700, 50, color('--s-fg'))
  })
  put('스노우볼 · 거래내역서는 내 기기를 떠나지 않아요', P, H - 116, W - 2 * P, 500, 28, color('--s-muted'))
  // 이미지는 사이트 밖으로 나가므로 유의사항(Notice.tsx)을 한 줄로 줄여 함께 싣는다
  put(NOTICE, P, H - 72, W - 2 * P, 400, 24, color('--s-muted'))
  return new Promise((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error('이미지를 만들지 못했어요'))), 'image/png'))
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
    ['평균 보유기간', x.holdMean === undefined ? DASH : `${Math.round(x.holdMean)}일`],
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
    const image = draw(title, typeName(type), nums)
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
        <TypeCard label="올해의 투자 유형" name={typeName(type)} proofs={proofsOf([type, subtype])} />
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
        {said || '이미지와 글은 이 기기에서 만들어요. 본전(±1%)인 매도는 익절·손절에서 뺐어요.'}
      </p>
    </article>
  )
}
