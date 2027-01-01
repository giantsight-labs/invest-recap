// "계산 기준" 화면. 글은 docs/계산-방식.md 하나만 고치면 된다.
import { useId, useRef } from 'react'
import doc from '../docs/계산-방식.md?raw'
import { parseMd } from './md.ts'

const [title, ...blocks] = parseMd(doc)

// **굵게**만 안다.
const inline = (text: string) => text.split(/\*\*(.+?)\*\*/).map((s, i) => (i % 2 ? <strong key={i}>{s}</strong> : s))

// at: 창이 열릴 때 보여 줄 절의 제목
export default function Method({ label = '계산 기준 보기', at }: { label?: string; at?: string }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const id = useId()
  const open = () => {
    dialog.current?.showModal()
    if (!at) return
    // 한 화면에 창이 둘일 수 있어 id 대신 이 창 안에서 찾는다
    const h = [...(dialog.current?.querySelectorAll('h3') ?? [])].find((el) => el.textContent === at)
    h?.scrollIntoView()
    h?.focus({ preventScroll: true })
  }
  return (
    <>
      <button type="button" className="outline secondary method-open" onClick={open}>
        {label}
      </button>
      {/* 바깥(어두운 배경)을 누르면 닫는다. Esc는 브라우저가 닫아 준다. */}
      <dialog ref={dialog} className="method" aria-labelledby={id} onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}>
        <article>
          <header>
            <button type="button" aria-label="닫기" rel="prev" onClick={() => dialog.current?.close()} />
            <h2 id={id}>{title.type === 'h' && title.text}</h2>
          </header>
          {blocks.map((b, i) =>
            b.type === 'h' ? (
              <h3 key={i} tabIndex={-1}>
                {b.text}
              </h3>
            ) : b.type === 'p' ? (
              <p key={i}>{inline(b.text)}</p>
            ) : b.type === 'ul' ? (
              <ul key={i}>
                {b.items.map((t, j) => (
                  <li key={j}>{inline(t)}</li>
                ))}
              </ul>
            ) : (
              <div className="scroll" key={i}>
                <table>
                  <thead>
                    <tr>
                      {b.head.map((t, j) => (
                        <th key={j}>{t}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {b.rows.map((r, j) => (
                      <tr key={j}>
                        {r.map((t, k) => (
                          <td key={k}>{inline(t)}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ),
          )}
          {/* 끝까지 읽은 자리에서 바로 닫는다. 모바일에는 Esc가 없다. */}
          <footer>
            <button type="button" className="secondary" onClick={() => dialog.current?.close()}>
              닫기
            </button>
          </footer>
        </article>
      </dialog>
    </>
  )
}
