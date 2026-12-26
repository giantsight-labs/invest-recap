// 공유하거나 저장하는 이미지. 화면의 카드를 캔버스에 다시 그린다 (DOM을 찍는 라이브러리 없이). 색은 CSS 변수에서 읽는다.
import type { Face } from './funnel.ts'
import { poser, type Shape } from './metal.ts'

const FONT = "'Pretendard Variable', Pretendard, sans-serif"
const NOTICE = '올린 거래내역서만으로 계산해 실제 계좌와 다를 수 있어요 · 투자 권유가 아니에요'

const color = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim()

// 넓이 w에 들어갈 때까지 글자를 줄인다. 반까지 줄여도 넘치면 fillText가 눌러 담는다.
function put(g: CanvasRenderingContext2D, text: string, x: number, y: number, w: number, weight: number, px: number, fill: string) {
  g.fillStyle = fill
  let size = px
  do g.font = `${weight} ${size}px ${FONT}`
  while (g.measureText(text).width > w && (size -= 2) > px / 2)
  g.fillText(text, x, y, w)
}

const toBlob = (canvas: HTMLCanvasElement, type: string) =>
  new Promise<Blob>((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error('이미지를 만들지 못했어요'))), type, 0.92))

// 핵심 카드 한 장: 유형과 숫자 여덟 개
export async function drawRecap(title: string, type: string, nums: [string, string][]): Promise<Blob> {
  await document.fonts.ready
  const [W, H, P] = [1080, 1350, 72]
  const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H })
  const g = canvas.getContext('2d')!
  g.fillStyle = color('--s-bg')
  g.fillRect(0, 0, W, H)
  put(g, title, P, 116, W - 2 * P, 600, 40, color('--s-fg'))
  // --s-foil과 같은 색
  const foil = g.createLinearGradient(P, 170, W - P, 530)
  for (const [at, c] of [[0, '#e9e4f2'], [0.35, '#bcd6f5'], [0.65, '#f2c9b8'], [1, '#dfeee2']] as const) foil.addColorStop(at, c)
  g.fillStyle = foil
  g.beginPath()
  g.roundRect(P, 170, W - 2 * P, 360, 40)
  g.fill()
  put(g, '올해의 투자 유형', P + 48, 250, W - 2 * P - 96, 600, 34, color('--s-ink'))
  put(g, type, P + 48, 466, W - 2 * P - 96, 700, 104, color('--s-ink'))
  const col = (W - 2 * P) / 2
  nums.forEach(([k, v], i) => {
    const x = P + (i % 2) * col
    const y = 630 + Math.floor(i / 2) * 155
    put(g, k, x, y, col - 32, 500, 30, color('--s-muted'))
    put(g, v, x, y + 62, col - 32, 700, 50, color('--s-fg'))
  })
  put(g, '스노우볼 · 거래내역서는 내 기기를 떠나지 않아요', P, H - 116, W - 2 * P, 500, 28, color('--s-muted'))
  // 이미지는 사이트 밖으로 나가므로 유의사항(Notice.tsx)을 한 줄로 줄여 함께 싣는다
  put(g, NOTICE, P, H - 72, W - 2 * P, 400, 24, color('--s-muted'))
  return toBlob(canvas, 'image/png')
}

// 결과 카드 한 장의 크기
export const FACE = { w: 720, h: 900 }

async function picture(src: string): Promise<HTMLImageElement | undefined> {
  const img = Object.assign(new Image(), { src })
  // 인터넷이 꺼져 로고를 못 받으면 이름만 그린다
  return img.decode().then(() => img, () => undefined)
}

// 결과 하나를 카드 한 장으로 그려 차례로 넘긴다. done이 false를 돌려주면 그만둔다 (화면이 닫혔다).
export async function drawFaces(faces: (Face & { shape: Shape; logo?: string })[], label: string, done: (b: Blob) => boolean): Promise<void> {
  const { w: W, h: H } = FACE
  const P = 48
  const foot = `${label} · 스노우볼 · 투자 권유가 아니에요`
  // 글꼴은 글자 조각마다 따로 받는다. 화면에 없던 글자도 있어 그릴 글자를 모두 알려 준다
  const text = [foot, ...faces.flatMap((f) => [f.title, f.value, f.note])].join('')
  await document.fonts.load(`700 40px ${FONT}`, text).catch(() => {})
  const hex = color('--s-card')
  const metal = poser(W, H, [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255))
  try {
    for (const f of faces) {
      const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H })
      const g = canvas.getContext('2d')!
      g.fillStyle = hex
      g.fillRect(0, 0, W, H)
      if (metal) g.drawImage(metal.draw(f.shape), 0, 0)
      const tone = f.tone && color(`--${f.tone}`)
      const amount = /^[-+\u2060$₩\d]/.test(f.value) // 값이 숫자면 값에, 종목명이면 설명에 색을 칠한다
      put(g, f.title, P, 92, W - 2 * P, 600, 42, color('--s-fg'))
      const logo = f.logo && (await picture(f.logo))
      if (logo) {
        g.save()
        g.beginPath()
        g.roundRect(P, 636, 72, 72, 16)
        g.clip()
        g.fillStyle = '#fff'
        g.fillRect(P, 636, 72, 72)
        g.drawImage(logo, P, 636, 72, 72)
        g.restore()
      }
      const x = logo ? P + 92 : P
      put(g, f.value, x, 704, W - P - x, 700, amount ? 104 : 76, (amount && tone) || color('--s-fg'))
      put(g, f.note, P, 782, W - 2 * P, 600, 44, (!amount && tone) || color('--s-muted'))
      put(g, foot, P, 852, W - 2 * P, 500, 24, color('--s-muted'))
      // 금속 그림의 고운 결 때문에 PNG는 몇 배 크다
      if (!done(await toBlob(canvas, 'image/jpeg'))) return
    }
  } finally {
    metal?.stop()
  }
}
