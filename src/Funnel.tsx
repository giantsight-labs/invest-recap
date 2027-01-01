// 결과 화면 (#story). 결과를 하나씩 넘겨 보고, 끝나면 결과 리포트(#report)로 간다. 무엇을 보여 줄지는 funnel.ts가 정한다.
import { type ReactNode, use, useEffect, useMemo, useRef, useState } from 'react'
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

// 몇 번째 카드인지 history.state에 남겨 뒤로·앞으로 가기가 카드를 따라간다. of = 어느 해·시장의 카드인지
// head: 첫 장에만 보이는 알림
export default function Funnel({ steps, switcher, head, back, of }: { steps: Step[]; switcher: ReactNode; head: ReactNode; back: string; of: string }) {
  const clamp = (n: unknown) => Math.min(Math.max(Number(n) || 0, 0), steps.length - 1)
  // 해나 시장을 바꾸면 처음부터
  const [at, setAt] = useState(() => (history.state?.of === of ? clamp(history.state.card) : 0))
  const going = useRef(false) // 뒤로 가는 중에 또 누르면 화면 밖까지 나간다
  const s = steps[at]
  const last = at === steps.length - 1
  // 짧은 숫자 둘은 나란히, 그 밖에는 한 줄에 하나씩
  const wide = s.rows.length === 2 && s.rows.every((r) => !r.caption && r.value.length <= 5)
  const show = (to: number) => {
    setAt(to)
    scrollTo({ top: 0, behavior: 'instant' })
  }
  const next = () => {
    history.pushState({ card: at + 1, of }, '')
    show(at + 1)
  }
  const prev = () => {
    if (going.current) return
    going.current = true
    history.back()
  }
  useEffect(() => {
    history.replaceState({ card: at, of }, '')
  }, [at, of])
  useEffect(() => {
    const pop = () => {
      going.current = false
      // 다른 화면으로 가는 중이면 그대로 둔다
      if (location.hash === '#story') {
        // 해나 시장을 바꾸기 전에 지나온 카드는 건너뛴다. 멈추면 뒤로 가기가 듣지 않는 것처럼 보인다
        if (history.state?.of && history.state.of !== of) return history.back()
        setAt(Math.min(Math.max(Number(history.state?.card) || 0, 0), steps.length - 1))
        scrollTo({ top: 0, behavior: 'instant' })
      }
    }
    addEventListener('popstate', pop)
    return () => removeEventListener('popstate', pop)
  }, [steps.length, of])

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
      {at === 0 && head}
      <progress value={at + 1} max={steps.length} aria-label="진행" />

      {/* 그림은 화면이 바뀌어도 그대로 두어 앞 모양이 다음 모양으로 녹아 간다. 유형 화면만 금속 카드다 */}
      <div className="art" data-card={s.card ? '' : undefined}>
        {s.card ? <TypeCard name={s.rows[0].value} proofs={s.card} /> : <Metal shape={s.shape} />}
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
        {/* 근거는 하나씩 카드에 담는다 */}
        {s.proofs && (
          <ul className="proofs">
            {s.proofs.map((p) => (
              <li key={p.axis}>
                <span>{p.axis}</span>
                <strong>{p.label}</strong>
                <b>{p.say}</b>
                <p>{p.note}</p>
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
          <button type="button" className="secondary cta" onClick={prev}>
            이전
          </button>
        )}
        {last ? (
          <a href="#report" role="button" className="foil-button cta">
            결과 리포트 보기
          </a>
        ) : (
          <button type="button" className="foil-button cta" onClick={next}>
            다음
          </button>
        )}
      </div>
    </main>
  )
}

// 결과 리포트의 "올해 한눈에 보기": 퍼널에서 본 결과를 한 장에 하나씩 카드 이미지로 모은다. 길게 눌러 저장할 수 있다.
export function Recap({ steps, year, label }: { steps: Step[]; year: number; label: string }) {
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
      <h2 id="recap-title">{year}년 한눈에 보기</h2>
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
