// 결산을 이 기기에 저장하는 버튼과 창, 저장한 결산을 다시 여는 상자. 무엇을 저장하는지는 save.ts에 있다.
import { useEffect, useId, useRef, useState } from 'react'
import type { Saved } from './save.ts'
import { clearSaved } from './storage.ts'
import { focusTitle } from './title.ts'

const day = (at: string) => {
  const d = new Date(at)
  return `${d.getMonth() + 1}월 ${d.getDate()}일`
}

// 저장한 결산을 지우는 버튼. 되돌릴 수 없어 한 번 더 묻고, 처음 초점은 취소에 둔다.
function Erase({ label = '저장한 결산 지우기', onErased }: { label?: string; onErased?: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const id = useId()
  const close = () => dialog.current?.close()
  return (
    <>
      <button
        type="button"
        className="secondary"
        onClick={() => {
          dialog.current?.showModal()
          cancel.current?.focus()
        }}
      >
        {label}
      </button>
      <dialog
        ref={dialog}
        className="method save-dialog"
        aria-labelledby={`${id}-title`}
        onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
      >
        <article>
          <header>
            <h2 id={`${id}-title`}>저장한 결산을 지울까요?</h2>
          </header>
          <p>이 기기에 저장한 결산이 사라지고 되돌릴 수 없어요. 거래내역서 PDF는 그대로예요.</p>
          <footer className="bug-buttons">
            <button ref={cancel} type="button" className="cta" onClick={close}>
              취소
            </button>
            <button
              type="button"
              className="secondary cta"
              onClick={() => {
                close()
                clearSaved()
                onErased?.()
              }}
            >
              지우기
            </button>
          </footer>
        </article>
      </dialog>
    </>
  )
}

// 저장 버튼이 없는 화면(저장한 결산을 보는 중, 아직 결산이 없을 때)에서도 지울 수 있게 한다
export function Stored({ saved }: { saved: Saved | 'broken' | null }) {
  if (!saved) return null
  return (
    <div className="save">
      <p>{saved === 'broken' ? '이 기기에 저장한 결산이 있어요' : `이 기기에 ${day(saved.at)}에 저장한 결산이 있어요`}</p>
      <Erase onErased={() => setTimeout(focusTitle)} />
    </div>
  )
}

// done: 지금 보는 결산이 저장돼 있다. saved: 이 기기에 이미 저장한 결산. onSave는 저장했으면 true를 돌려준다
export default function Save({ done, saved, onSave }: { done: boolean; saved: Saved | 'broken' | null; onSave: () => boolean }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const id = useId()
  const [failed, setFailed] = useState(false)
  const close = () => dialog.current?.close()
  // 저장하거나 지운 직후에는 누른 버튼이 사라지므로 상태 문구로 초점을 옮긴다
  const status = useRef<HTMLParagraphElement>(null)
  const moved = useRef(false)
  const [erased, setErased] = useState(false)
  const said = done ? '✓ 이 기기에 저장했어요. 새로고침해도 다시 볼 수 있어요.' : erased && !saved ? '저장한 결산을 지웠어요.' : ''
  useEffect(() => {
    if (!said || !moved.current) return
    moved.current = false
    status.current?.focus()
  }, [said])
  return (
    <div className="save">
      <p ref={status} role="status" tabIndex={-1}>
        {said}
      </p>
      {!done && (
        <button
          type="button"
          className="secondary"
          onClick={() => {
            setFailed(false)
            dialog.current?.showModal()
          }}
        >
          이 기기에 저장
        </button>
      )}
      {saved && (
        <Erase
          onErased={() => {
            moved.current = true
            setErased(true)
          }}
        />
      )}
      {/* 바깥(어두운 배경)을 누르면 닫는다. Esc는 브라우저가 닫아 준다. */}
      <dialog
        ref={dialog}
        className="method save-dialog"
        aria-labelledby={`${id}-title`}
        onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
      >
        <article>
          <header>
            <button type="button" aria-label="닫기" rel="prev" onClick={close} />
            <h2 id={`${id}-title`}>이 기기에 결산을 저장할까요?</h2>
          </header>
          <p>새로고침하거나 창을 닫아도 다시 볼 수 있어요. 서버로는 보내지 않아요.</p>
          <dl className="save-items">
            <dt>저장해요</dt>
            <dd>증권사, 종목, 거래 날짜, 수량, 금액, 환율</dd>
            <dt>저장하지 않아요</dt>
            <dd>PDF 원본, 비밀번호, 파일 이름, 이름, 계좌번호</dd>
          </dl>
          <p>
            이 브라우저를 같이 쓰는 사람도 볼 수 있어요. 오래 들어오지 않으면 브라우저가 지울 수도 있어요.
            {saved && saved !== 'broken' && ` ${day(saved.at)}에 저장한 결산은 이 결산으로 바뀌어요.`}
          </p>
          {failed && <p role="alert">저장하지 못했어요. 시크릿 모드이거나 저장 공간이 부족할 수 있어요.</p>}
          <footer className="bug-buttons">
            <button type="button" className="cta" onClick={() => {
                if (!onSave()) return setFailed(true)
                moved.current = true
                close()
              }}>
              저장하기
            </button>
            <button type="button" className="secondary cta" onClick={close}>
              저장 안 함
            </button>
          </footer>
        </article>
      </dialog>
    </div>
  )
}

// 다시 왔을 때. 같이 쓰는 기기일 수 있어 결산을 바로 펼치지 않고 저장한 날만 보여 준다.
export function Resume({ saved, onOpen }: { saved: Saved | 'broken' | null; onOpen: () => void }) {
  if (!saved) return null
  const broken = saved === 'broken'
  return (
    <section className="resume" aria-label="저장한 결산">
      <p>{broken ? '저장한 결산을 이제 열 수 없어요. 거래내역서를 다시 넣어 주세요.' : `${day(saved.at)}에 저장한 결산이 있어요`}</p>
      <div>
        {!broken && (
          <a href="#report" role="button" onClick={onOpen}>
            이어 보기
          </a>
        )}
        <Erase label="지우기" onErased={() => setTimeout(focusTitle)} />
      </div>
    </section>
  )
}
