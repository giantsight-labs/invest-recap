// 결과 화면 (#story). 결과를 하나씩 넘겨 보고, 끝나면 결과 리포트(#report)로 간다. 무엇을 보여 줄지는 funnel.ts가 정한다.
import { type ReactNode, use, useEffect, useMemo, useState } from 'react'
import { Metal, TypeCard } from './Cards.tsx'
import type { Row, Step } from './funnel.ts'
import { LogoOf } from './logo.ts'
import { Logo } from './Logo.tsx'
import Method from './Method.tsx'
import { drawFaces, FACE } from './picture.ts'
import './funnel.css'

// 값이 종목명일 때만 로고가 붙는다. 숫자나 문장은 로고 표에 없어서 아무것도 그리지 않는다.
function Cell({ row }: { row: Row }) {
  return (
    <div>
      {row.label && <dt>{row.label}</dt>}
      {/* 숫자는 크게, 종목명 같은 글은 줄여서 */}
      <dd className={row.tone} data-text={/^[-+\u2060$₩\d]/.test(row.value) ? undefined : ''}>
        <Logo name={row.value} />
        {row.value}
      </dd>
      {row.caption && <dd className="caption">{row.caption}</dd>}
    </div>
  )
}

export default function Funnel({ steps, year, switcher, back }: { steps: Step[]; year: number; switcher: ReactNode; back: string }) {
  const [at, setAt] = useState(0)
  const s = steps[at]
  const last = at === steps.length - 1
  // 짧은 숫자 둘은 나란히, 그 밖에는 한 줄에 하나씩
  const wide = s.rows.length === 2 && s.rows.every((r) => !r.caption && r.value.length <= 5)
  const go = (to: number) => {
    setAt(to)
    scrollTo({ top: 0, behavior: 'instant' })
  }

  return (
    <main className="container night funnel">
      <nav>
        <a href="#">{back}</a>
        <span className="muted">
          {at + 1} / {steps.length}
        </span>
        <Method at={s.rule} />
      </nav>
      {switcher}
      <progress value={at + 1} max={steps.length} aria-label="진행" />

      {/* 그림은 화면이 바뀌어도 그대로 두어 앞 모양이 다음 모양으로 녹아 간다. 유형 화면만 금속 카드다 */}
      <div className="art" data-card={s.card ? '' : undefined}>
        {s.card ? <TypeCard label={`${year}년 투자 유형`} name={s.rows[0].value} proofs={s.card} /> : <Metal shape={s.shape} />}
      </div>

      {/* key가 바뀌면 다시 그려져 등장 효과가 화면마다 처음부터 돈다 */}
      <section key={s.id} aria-live="polite">
        <h1>{s.title}</h1>
        <dl className="answer" data-wide={wide ? '' : undefined} data-many={!wide && s.rows.length > 1 ? '' : undefined}>
          {s.rows.map((r) => (
            <Cell key={`${r.label}|${r.value}`} row={r} />
          ))}
        </dl>
        {s.stats?.map((group) => (
          <dl key={group[0].label} className="stats">
            {group.map((r) => (
              <Cell key={r.label} row={r} />
            ))}
          </dl>
        ))}
        {/* 근거는 한 덩어리씩 크게. 아래로 내리면 하나씩 떠오른다 */}
        {s.proofs && (
          <ul className="proofs">
            {s.proofs.map((p) => (
              <li key={p.axis}>
                <span>{p.axis}</span>
                <strong>{p.label}</strong>
                <b>{p.lead}</b>
                <p>{p.text}</p>
              </li>
            ))}
          </ul>
        )}
        {s.notes.map((n) => (
          <p key={n} className="note">
            {n}
          </p>
        ))}
      </section>

      <div className="actions">
        {at > 0 && (
          <button type="button" className="secondary cta" onClick={() => go(at - 1)}>
            이전
          </button>
        )}
        {last ? (
          <a href="#report" role="button" className="foil-button cta">
            결과 리포트 보기
          </a>
        ) : (
          <button type="button" className="foil-button cta" onClick={() => go(at + 1)}>
            다음
          </button>
        )}
      </div>
    </main>
  )
}

// 결과 리포트의 "올해 한눈에 보기": 퍼널에서 본 결과를 한 장에 하나씩 카드 이미지로 모은다. 길게 눌러 저장할 수 있다.
export function Recap({ steps, label }: { steps: Step[]; label: string }) {
  const logo = use(LogoOf)
  const faces = useMemo(() => steps.flatMap((s) => s.faces.map((f) => ({ ...f, shape: s.shape }))), [steps])
  const [urls, setUrls] = useState<string[]>([])
  useEffect(() => {
    let gone = false
    const made: string[] = []
    void drawFaces(faces.map((f) => ({ ...f, logo: logo(f.value) })), label, (blob) => {
      if (gone) return false
      made.push(URL.createObjectURL(blob))
      setUrls([...made])
      return true
    })
    return () => {
      gone = true
      setUrls([])
      made.forEach((u) => URL.revokeObjectURL(u))
    }
  }, [faces, label, logo])

  return (
    <section className="recap" id="recap" aria-labelledby="recap-title">
      <h2 id="recap-title">올해 한눈에 보기</h2>
      {/* 좁은 화면에서는 옆으로 넘긴다. 키보드로도 넘길 수 있게 초점을 받는다 */}
      <ul tabIndex={0} aria-labelledby="recap-title">
        {faces.map((f, i) => (
          <li key={f.title}>
            <img src={urls[i]} alt={`${f.title}: ${f.value}, ${f.note}`} width={FACE.w} height={FACE.h} />
          </li>
        ))}
      </ul>
    </section>
  )
}
