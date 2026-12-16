// B안 캐릭터: 표정이 있는 봉. 빨강은 오른 봉(양봉), 파랑은 내린 봉(음봉)이다.
import type { Mood } from './storyB.ts'

const EYES: Record<Mood, string> = {
  happy: 'M-5-2v2M5-2v2',
  cry: 'M-7-.5l4-1.5M7-.5l-4-1.5',
  star: 'M-7 0q2-4 4 0M3 0q2-4 4 0',
  sleep: 'M-7-1q2 2 4 0M3-1q2 2 4 0',
  oops: 'M-3-2v2M7-2v2',
}
const MOUTH: Record<Mood, string> = {
  happy: 'M-3 4q3 3 6 0',
  cry: 'M-3 7q3-3.5 6 0',
  star: 'M-4 4q4 6 8 0z',
  sleep: 'M-1.5 5h3',
  oops: 'M-1 5.5h5',
}

// x는 가운데, top~bottom은 몸통. 꼬리는 위아래로 wick만큼 나온다.
function Body({ x, top, bottom, down, mood, wick = 9, delay = 0 }: { x: number; top: number; bottom: number; down: boolean; mood: Mood; wick?: number; delay?: number }) {
  return (
    <g className="candle" data-down={down || undefined} style={{ animationDelay: `${delay}s` }}>
      <path className="wick" d={`M${x} ${top - wick}V${bottom + wick}`} />
      <rect x={x - 12} y={top} width="24" height={bottom - top} rx="5" />
      <g transform={`translate(${x} ${top + Math.min(15, (bottom - top) / 2 - 2)})`}>
        <path className="face-line" d={EYES[mood]} />
        <path className="face-line" d={MOUTH[mood]} />
        {mood === 'cry' && <path className="tear" d="M-6 2q-2.5 4 0 4.500q2.500-.5 0-4.500" />}
      </g>
    </g>
  )
}

export default function Candle({ mood, down = false }: { mood: Mood; down?: boolean }) {
  return (
    <svg className="buddy" viewBox="0 0 44 78" aria-hidden="true">
      <Body x={22} top={14} bottom={64} down={down} mood={mood} />
      {mood === 'sleep' && (
        <text x="36" y="12" fontSize="8">
          z
        </text>
      )}
    </svg>
  )
}

// 고점에 사서 저점에 팔고, 그 뒤에 오르는 한 해. 값은 그림용이다.
const PATH = [50, 85, 120, 88, 130, 172, 215, 170, 128, 92, 55, 100, 150]
const y = (v: number) => 268 - v

export function Year() {
  return (
    <svg className="year" viewBox="0 0 360 270" role="img" aria-label="가장 비쌀 때 사서 가장 쌀 때 파는 차트 그림">
      {PATH.slice(1).map((close, i) => {
        const open = PATH[i]
        const down = close < open
        const mood = i === 5 ? 'star' : i === 9 ? 'cry' : i > 9 ? 'star' : down ? 'cry' : 'happy'
        return <Body key={i} x={15 + i * 30} top={y(Math.max(open, close))} bottom={y(Math.min(open, close))} down={down} mood={mood} wick={7} delay={i * 0.06} />
      })}
      <g className="say">
        <path d="M107 6h92a8 8 0 0 1 8 8v12a8 8 0 0 1-8 8h-26l-8 8-4-8h-54a8 8 0 0 1-8-8v-12a8 8 0 0 1 8-8z" />
        <text x="153" y="25">
          여기서 샀고요
        </text>
        <path d="M239 236h27l7-9 5 9h29a8 8 0 0 1 8 8v12a8 8 0 0 1-8 8h-68a8 8 0 0 1-8-8v-12a8 8 0 0 1 8-8z" />
        <text x="273" y="255">
          팔았어요
        </text>
      </g>
    </svg>
  )
}
