// 잠긴 PDF의 비밀번호를 받는 창. 잠긴 파일이 있으면 저절로 열리고, 닫은 뒤에는 버튼으로 다시 연다.
// 안전 문구는 코드와 CSP(public/_headers)로 지켜지는 것만 적는다. Safe.tsx와 어긋나지 않는지 본다.
import { useEffect, useRef } from 'react'
import { Metal } from './Cards.tsx'
import Slot from './Slot.tsx'

const SAFE = [
  ['서버로 보내지 않아요', '비밀번호도 거래내역서도 내\u00a0기기에서만 써요.'],
  ['비밀번호는 저장하지 않아요', '새로고침하거나 페이지를 닫으면 사라져요.'],
  ['PDF를 여는 데만 써요', '인터넷을 끄고 입력해도 열려요.'],
]

// files: 잠긴 파일 이름. wrong: 방금 넣은 비밀번호로 열리지 않았다
export default function Password({ files, wrong, onSubmit }: { files: string[]; wrong: boolean; onSubmit: (password: string) => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  function open() {
    if (!dialog.current?.open) dialog.current?.showModal()
    // 그냥 두면 맨 앞의 닫기 버튼에 초점이 간다
    input.current?.focus()
  }
  // 비밀번호가 틀리면 기다리는 화면을 거쳐 다시 그려지므로 그때도 여기서 열린다
  useEffect(open, [])

  return (
    <>
      <button type="button" className="password-open cta" onClick={open}>
        비밀번호 입력하기
      </button>
      {/* 바깥(어두운 배경)을 누르면 닫는다. Esc는 브라우저가 닫아 준다. */}
      <dialog
        ref={dialog}
        className="password"
        aria-labelledby="password-title"
        onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
      >
        <article>
          <header>
            <button type="button" aria-label="닫기" rel="prev" onClick={() => dialog.current?.close()} />
            <h2 id="password-title">PDF 비밀번호를 넣어 주세요</h2>
          </header>
          <ul className="password-files" aria-label="잠긴 파일">
            {files.map((name, i) => (
              <li key={i}>{name}</li>
            ))}
          </ul>
          <section className="password-safe" aria-labelledby="password-safe">
            <div className="password-lock">
              <Metal shape="lock" />
            </div>
            <h3 id="password-safe">
              비밀번호는 <span className="phrase">내 기기 밖으로</span> <span className="phrase">나가지 않아요</span>
            </h3>
            <ul>
              {SAFE.map(([k, v]) => (
                <li key={k}>
                  <strong>{k}</strong>
                  {v}
                </li>
              ))}
            </ul>
          </section>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              onSubmit(String(new FormData(e.currentTarget).get('password') ?? ''))
            }}
          >
            <label htmlFor="password">비밀번호 (보통 생년월일 6자리)</label>
            <Slot label="비밀번호 안내가 적힌 내역서 화면" width="14rem" ratio="16 / 9" />
            <input
              ref={input}
              id="password"
              name="password"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              aria-invalid={wrong || undefined}
              aria-describedby={wrong ? 'password-wrong' : undefined}
              required
            />
            {wrong && (
              <p id="password-wrong" role="alert">
                비밀번호가 맞지 않는 파일이 있어요. 다시 넣어 주세요.
              </p>
            )}
            <button type="submit" className="cta">파일 열기</button>
          </form>
        </article>
      </dialog>
    </>
  )
}
