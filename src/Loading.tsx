// 잠시 기다리는 화면 둘. 파일을 넣은 뒤(Loading)와 결과를 처음 열 때(Reveal).
import { type ReactNode, useEffect, useEffectEvent, useState } from 'react'
import type { Shape } from './metal.ts'
import { Metal } from './Cards.tsx'
import SafeLine from './SafeLine.tsx'
import './loading.css'

const STEP = 900 // 단계마다 적어도 머무는 시간(ms)

// 모양이 바뀌는 데 한 단계만큼 걸려서, 모래시계는 두 단계 동안 둔다
const stepsOf = (year: number): { text: string; shape: Shape }[] => [
  { text: '파일을 열고 있어요', shape: 'coin' },
  { text: '거래를 읽고 있어요', shape: 'candles' },
  { text: '금액이 맞는지 확인하고 있어요', shape: 'stack' },
  { text: `${year}년 결산을 만들고 있어요`, shape: 'gold' },
]

// 금속 그림 아래에 지금 단계의 글과 진행 막대
function Wait({ steps, step, sub, children }: { steps: { text: string; shape: Shape }[]; step: number; sub: ReactNode; children: ReactNode }) {
  return (
    <main className="loading">
      <Metal shape={steps[step].shape} />
      <div className="loading-text">
        <h1 aria-live="polite">{steps[step].text}</h1>
        <p>{sub}</p>
        <div className="bars" aria-hidden="true">
          {steps.map((s, k) => (
            <span key={s.text} data-on={k < step || undefined} data-now={k === step || undefined} />
          ))}
        </div>
        <footer>{children}</footer>
      </div>
    </main>
  )
}

// 파일 읽기는 대개 1초도 안 걸려 무엇을 했는지 볼 틈이 없으므로 단계마다 잠시 머문다.
// pending: 아직 못 읽은 파일이 있다. trades: 이번에 넣은 파일의 거래 수.
// ok가 아니면(비밀번호, 모르는 양식 등) 첫 단계만 보여 주고 바로 끝내, 할 일이 있는 사람을 기다리게 하지 않는다.
export default function Loading({
  year,
  pending,
  ok,
  trades,
  onDone,
  onPurge,
}: {
  year: number
  pending: boolean
  ok: boolean
  trades: number
  onDone: () => void
  onPurge: () => void
}) {
  const STEPS = stepsOf(year)
  const [{ step, since }, setStep] = useState(() => ({ step: 0, since: performance.now() }))

  const next = useEffectEvent(() => {
    if (ok && step < STEPS.length - 1) setStep({ step: step + 1, since: performance.now() })
    else onDone()
  })
  useEffect(() => {
    if (pending) return
    // 파일을 읽는 데 걸린 시간도 머문 시간으로 친다
    const id = setTimeout(next, Math.max(0, STEP - (performance.now() - since)))
    return () => clearTimeout(id)
  }, [pending, step, since])

  return (
    <Wait steps={STEPS} step={step} sub={step > 0 ? `거래 ${trades.toLocaleString('ko-KR')}건을 찾았어요` : '잠시만 기다려 주세요'}>
      <small>
        <SafeLine />
      </small>
      <button type="button" className="secondary" onClick={onPurge}>
        넣은 파일 모두 빼기
      </button>
    </Wait>
  )
}

// 계산은 이미 끝났다. 하지 않는 일을 하는 척하지 않고, 결과를 열기 전에 한 해를 떠올릴 틈만 준다 (약 2.7초).
const openingOf = (year: number): { text: string; shape: Shape }[] => [
  { text: `${year}년, 내 투자는 어땠을까요?`, shape: 'coin' },
  { text: '사고판 기록을 모두 모았어요', shape: 'candles' },
  { text: '이제 하나씩 보여 드릴게요', shape: 'gold' },
]

export function Reveal({ year, buys, sells, onDone }: { year: number; buys: number; sells: number; onDone: () => void }) {
  const OPENING = openingOf(year)
  const [step, setStep] = useState(0)
  const next = useEffectEvent(() => (step < OPENING.length - 1 ? setStep(step + 1) : onDone()))
  useEffect(() => {
    const id = setTimeout(next, STEP)
    return () => clearTimeout(id)
  }, [step])

  return (
    <Wait steps={OPENING} step={step} sub={`매수 ${buys.toLocaleString('ko-KR')}번 · 매도 ${sells.toLocaleString('ko-KR')}번`}>
      <span />
      <button type="button" className="secondary" onClick={onDone}>
        건너뛰기
      </button>
    </Wait>
  )
}
