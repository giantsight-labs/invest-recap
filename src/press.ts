// 누르는 느낌: 가장 중요한 버튼(.cta)을 누르면 닿은 자리에서 물결이 퍼진다. 나머지 버튼은 살짝 작아지기만 한다 (index.css).
import { still } from './metal.ts'

function ripple(el: HTMLElement, x: number, y: number) {
  const { width, height } = el.getBoundingClientRect()
  const wave = document.createElement('span')
  wave.className = 'ripple'
  wave.ariaHidden = 'true'
  // 가장 먼 모서리까지 닿는 크기
  wave.style.setProperty('--r', `${Math.hypot(Math.max(x, width - x), Math.max(y, height - y))}px`)
  wave.style.left = `${x}px`
  wave.style.top = `${y}px`
  wave.addEventListener('animationend', () => wave.remove())
  el.append(wave)
}

const target = (e: Event) => {
  const el = e.target instanceof Element ? e.target.closest<HTMLElement>('.cta') : null
  return el && !el.matches(':disabled') && !still() ? el : null
}

// 버튼마다 붙이지 않고 문서에서 한 번만 듣는다
export function listenPress() {
  addEventListener('pointerdown', (e) => {
    const el = e.button === 0 && target(e)
    if (!el) return
    const r = el.getBoundingClientRect()
    ripple(el, e.clientX - r.left, e.clientY - r.top)
  })
  // 키보드로 누르면(detail 0) 가운데에서 퍼진다
  addEventListener('click', (e) => {
    const el = e.detail === 0 && target(e)
    if (el) ripple(el, el.clientWidth / 2, el.clientHeight / 2)
  })
  // iOS Safari는 터치를 듣는 곳이 있어야 :active를 켠다
  addEventListener('touchstart', () => {}, { passive: true })
}
