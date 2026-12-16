// 보고서 단락 제목. A안은 제목 그대로, B안은 내 질문(말풍선)과 양봉이의 첫마디로 보여 준다.
import type { ReactNode } from 'react'
import Candle from './Candle.tsx'
import type { Mood } from './storyB.ts'
import { B } from './variant.ts'

export default function Title({
  as: H = 'h3',
  ask,
  say,
  mood = 'happy',
  children,
}: {
  as?: 'h2' | 'h3'
  ask: string
  say: string
  mood?: Mood
  children?: ReactNode // A안 제목. 없으면 B안에만 있는 제목이다
}) {
  if (!B) return children ? <H>{children}</H> : null
  return (
    <>
      <H className="me">{ask}</H>
      <p className="say">
        <Candle mood={mood} />
        {say}
      </p>
    </>
  )
}
