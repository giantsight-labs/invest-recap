// 파일을 넣은 뒤 결과가 나올 때까지의 화면. 읽기는 대개 1초도 안 걸려 무엇을 했는지 볼 틈이 없으므로 단계마다 잠시 머문다.
import { useEffect, useEffectEvent, useState } from 'react'
import type { Shape } from './metal.ts'
import { YEAR } from './report.ts'
import { Metal } from './Cards.tsx'
import SafeLine from './SafeLine.tsx'
import './loading.css'

const STEP = 900 // 단계마다 적어도 머무는 시간(ms)

// 모양이 바뀌는 데 한 단계만큼 걸려서, 모래시계는 두 단계 동안 둔다
const STEPS: { text: string; shape: Shape }[] = [
  { text: '파일을 열고 있어요', shape: 'orb' },
  { text: '거래를 읽고 있어요', shape: 'hourglass' },
  { text: '금액이 맞는지 확인하고 있어요', shape: 'hourglass' },
  { text: `${YEAR}년 결산을 만들고 있어요`, shape: 'star' },
]

// pending: 아직 못 읽은 파일이 있다. trades: 이번에 넣은 파일의 거래 수.
// ok가 아니면(비밀번호, 모르는 양식 등) 첫 단계만 보여 주고 바로 끝내, 할 일이 있는 사람을 기다리게 하지 않는다.
export default function Loading({
  pending,
  ok,
  trades,
  onDone,
  onPurge,
}: {
  pending: boolean
  ok: boolean
  trades: number
  onDone: () => void
  onPurge: () => void
}) {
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
    <main className="loading">
      <Metal shape={STEPS[step].shape} />
      <div className="loading-text">
        <h1 aria-live="polite">{STEPS[step].text}</h1>
        <p>{step > 0 ? `거래 ${trades.toLocaleString('ko-KR')}건을 찾았어요` : '잠시만 기다려 주세요'}</p>
        <div className="bars" aria-hidden="true">
          {STEPS.map((s, k) => (
            <span key={s.text} data-on={k < step || undefined} data-now={k === step || undefined} />
          ))}
        </div>
        <footer>
          <small><SafeLine /></small>
          <button type="button" className="secondary" onClick={onPurge}>
            모두 지우기
          </button>
        </footer>
      </div>
    </main>
  )
}
