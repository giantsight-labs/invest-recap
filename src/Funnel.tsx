// C안 결과 화면 (#story). 결과를 하나씩 넘겨 보고, 마지막 화면에서 모두 모아 본다. 무엇을 보여 줄지는 funnel.ts가 정한다.
import { useState } from 'react'
import type { Step } from './funnel.ts'
import './funnel.css'

export default function Funnel({ steps, year }: { steps: Step[]; year: number }) {
  const [at, setAt] = useState(0)
  const s = steps[at] // 없으면 총 정리 화면

  return (
    <main className="container night funnel">
      <nav>
        <a href="#">← 파일 넣기</a>
        <span className="muted">{s ? `${at + 1} / ${steps.length}` : '총 정리'}</span>
      </nav>
      <progress value={Math.min(at + 1, steps.length)} max={steps.length} aria-label="진행" />

      {/* key가 바뀌면 다시 그려져 등장 효과가 화면마다 처음부터 돈다 */}
      <section key={at} aria-live="polite">
        {s ? (
          <>
            <h1>{s.ask}</h1>
            <dl className="answer">
              {s.rows.map(([label, value]) => (
                <div key={label}>
                  {label && <dt>{label}</dt>}
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            {s.sub && <p className="muted">{s.sub}</p>}
          </>
        ) : (
          <>
            <h1>{year}년 총 정리</h1>
            <dl className="recap">
              {steps.map((x) => (
                <div key={x.id}>
                  <dt>{x.ask}</dt>
                  <dd>{x.rows.map(([label, value]) => (label ? `${label} ${value}` : value)).join(' · ')}</dd>
                </div>
              ))}
            </dl>
          </>
        )}
      </section>

      <div className="actions">
        {at > 0 && (
          <button type="button" className="secondary" onClick={() => setAt(at - 1)}>
            이전
          </button>
        )}
        {s ? (
          <button type="button" className="foil-button" onClick={() => setAt(at + 1)}>
            {at === steps.length - 1 ? '총 정리 보기' : '다음'}
          </button>
        ) : (
          <a href="#report" role="button" className="foil-button">
            자세한 보고서 보기
          </a>
        )}
      </div>
    </main>
  )
}
