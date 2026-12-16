// B안에서 답하는 캐릭터: 표정이 있는 봉. 빨강은 오른 봉(양봉), 우는 얼굴은 파란 봉(음봉)이다.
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

export default function Candle({ mood }: { mood: Mood }) {
  return (
    <svg className="candle" data-down={mood === 'cry' || undefined} viewBox="0 0 32 48" aria-hidden="true">
      <path className="wick" d="M16 3V45" />
      <rect x="3" y="9" width="26" height="30" rx="6" />
      <g transform="translate(16 22)">
        <path className="face-line" d={EYES[mood]} />
        <path className="face-line" d={MOUTH[mood]} />
      </g>
    </svg>
  )
}
