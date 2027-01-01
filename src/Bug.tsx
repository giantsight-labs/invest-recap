// 오류 제보 창. '동의하고 보내기'를 눌러야만 가린 정보를 접수 서버(server/index.ts)로 보낸다. 무엇을 담는지는 bug.ts에 있다.
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { buildBug, issueUrl, MAX_TEXT, problem, type BugReport, type Kind, type Outcome } from './bug.ts'
import { BROKER, OTHERS } from './schema.ts'

const BROKERS = [...Object.values(BROKER), ...OTHERS, '다른 증권사']
const WHY: Partial<Record<Kind, string>> = {
  unknown: '아직 읽을 수 없는 양식이에요.',
  crash: '파일은 열었지만 거래를 읽다가 문제가 생겼어요.',
  empty: '파일은 열었지만 거래를 찾지 못했어요.',
}

type Step = 'why' | 'form' | 'busy' | 'fail' | 'done'
type Props = {
  items: (Outcome & { name?: string })[]
  label?: string
  attach?: boolean // 문제가 난 파일의 가린 글자를 함께 담는다
  onClose?: () => void // 있으면 버튼 없이 바로 열리는 알림 창이다. 왜 못 읽었는지부터 보여 준다
}

const onNet = (cb: () => void) => {
  addEventListener('online', cb)
  addEventListener('offline', cb)
  return () => {
    removeEventListener('online', cb)
    removeEventListener('offline', cb)
  }
}

export default function Bug({ items, label = '오류 제보하기', attach = false, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const id = useId() // 한 화면에 창이 여럿일 수 있다
  const [opened, setOpened] = useState(onClose !== undefined)
  const [step, setStep] = useState<Step>(onClose ? 'why' : 'form')
  const [note, setNote] = useState('')
  const [broker, setBroker] = useState('')
  const [receipt, setReceipt] = useState('')
  const online = useSyncExternalStore(onNet, () => navigator.onLine, () => true)
  const alert = onClose !== undefined
  // 글자를 가리는 일은 창을 열 때만 한다
  const report = useMemo(
    () => (opened ? buildBug(items, attach, navigator.userAgent, import.meta.env.VITE_BUILD ?? 'dev') : null),
    [opened, items, attach],
  )
  const files = report?.files ?? []
  const masked = files.flatMap((f) => f.pages.map((p) => `[${p.page}쪽]\n${p.lines.map((l) => l.text).join('\n')}`)).join('\n\n')
  const askBroker = items.some((it) => problem(it)?.kind === 'unknown')

  function open() {
    setOpened(true)
    if (step === 'done') {
      setStep('form')
      setNote('')
    }
    if (!dialog.current?.open) dialog.current?.showModal()
  }
  useEffect(() => {
    if (alert && !dialog.current?.open) dialog.current?.showModal()
  }, [alert])

  async function send() {
    if (!report) return
    setStep('busy')
    try {
      const res = await fetch('/api/report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...report, note: note.trim(), broker } satisfies BugReport),
        signal: AbortSignal.timeout(20_000),
      })
      const body: { id?: unknown } = res.ok ? await res.json() : {}
      if (typeof body.id !== 'string') throw new Error('접수 실패')
      setReceipt(body.id)
      setStep('done')
    } catch {
      setStep('fail')
    }
  }

  const close = () => dialog.current?.close()
  const github = report && (
    <a href={issueUrl(note, report.facts)} target="_blank" rel="noreferrer">
      GitHub에서 제보하기
    </a>
  )
  return (
    <>
      {!alert && (
        <button type="button" className="outline secondary method-open bug-open" onClick={open}>
          {label}
        </button>
      )}
      {/* 바깥(어두운 배경)을 누르면 닫는다. Esc는 브라우저가 닫아 준다. */}
      <dialog
        ref={dialog}
        className="method bug"
        aria-labelledby={`${id}-title`}
        onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
        onClose={onClose}
      >
        <article>
          <header>
            <button type="button" aria-label="닫기" rel="prev" onClick={close} />
            <h2 id={`${id}-title`}>{step === 'why' ? '거래내역서를 읽지 못했어요' : step === 'done' ? '제보를 받았어요' : '오류 제보하기'}</h2>
          </header>

          {step === 'why' && (
            <>
              <ul>
                {items.map((it, i) => (
                  <li key={i}>
                    <strong>{it.name}</strong>
                    <br />
                    {WHY[problem(it)?.kind ?? 'unknown']}
                  </li>
                ))}
              </ul>
              <p>제보해 주시면 이 양식을 읽을 수 있게 고치는 데 써요. 거래내역서 원본은 보내지 않고, 이름·계좌·종목·금액을 가린 정보만 보내요.</p>
              <footer className="bug-buttons">
                <button type="button" className="cta" onClick={() => setStep('form')}>
                  제보하기
                </button>
                <button type="button" className="secondary cta" onClick={close}>
                  닫기
                </button>
              </footer>
            </>
          )}

          {(step === 'form' || step === 'busy' || step === 'fail') && report && (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                void send()
              }}
            >
              {askBroker && (
                <label>
                  어느 증권사 거래내역서인가요? (선택)
                  <select value={broker} onChange={(e) => setBroker(e.target.value)}>
                    <option value="">고르지 않음</option>
                    {BROKERS.map((b) => (
                      <option key={b}>{b}</option>
                    ))}
                  </select>
                </label>
              )}
              <label htmlFor={`${id}-text`}>어떤 문제가 있었나요?{files.length > 0 && ' (선택)'}</label>
              <textarea
                id={`${id}-text`}
                rows={3}
                maxLength={MAX_TEXT}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                required={files.length === 0}
                placeholder="예: 판 주식이 결과에 나오지 않아요"
                aria-describedby={`${id}-warn`}
              />
              <p id={`${id}-warn`}>적은 글은 가리지 않고 그대로 보내요. 이름, 계좌번호, 거래 금액은 적지 마세요.</p>
              <h3>함께 보내는 정보</h3>
              <ul>
                {report.facts.map((f, i) => (
                  <li key={i}>{f}</li>
                ))}
                <li>앱 버전: {report.build}</li>
                {files.map((f, i) => f.at && <li key={`at${i}`}>오류 위치: {f.at}</li>)}
                {masked && <li>가린 글자와 글자가 놓인 위치. 0이 아닌 숫자는 9, 영문은 X, 이름과 종목은 ○로 바꿨어요.</li>}
              </ul>
              {masked && (
                <details>
                  <summary>보내는 글자 모두 보기</summary>
                  <pre>{masked}</pre>
                </details>
              )}
              <p>거래내역서 원본과 파일 이름, 비밀번호는 보내지 않아요. 제보는 90일 뒤에 지우고, 그 전에도 접수 번호로 지울 수 있어요. 지운 뒤에도 복구용 사본은 최대 30일 남아요.</p>
              {step === 'fail' && online && (
                <p role="alert">
                  보내지 못했어요. 잠시 뒤 다시 보내거나 {github}를 눌러 주세요. GitHub 제보는 누구나 볼 수 있고, 가린 글자는 담지 않아요.
                </p>
              )}
              {/* 인터넷을 끄고 써 보라고 안내하므로 꺼져 있는 일이 흔하다 */}
              {!online && <p role="status">지금 인터넷이 꺼져 있어요. 다시 켜면 보낼 수 있어요. 넣은 파일은 그대로 있어요.</p>}
              <footer>
                <button type="submit" className="cta" disabled={!online || step === 'busy'} aria-busy={step === 'busy' || undefined}>
                  {step === 'busy' ? '보내는 중' : step === 'fail' ? '다시 보내기' : '동의하고 보내기'}
                </button>
              </footer>
            </form>
          )}

          {step === 'done' && (
            <>
              <p role="status">
                알려 주셔서 고마워요. 접수 번호는 <strong className="receipt">{receipt}</strong>이에요. 제보를 지우고 싶을 때 필요하니 적어 두세요.
              </p>
              <footer>
                <button type="button" className="cta" onClick={close}>
                  닫기
                </button>
              </footer>
            </>
          )}
          {step !== 'why' && online && <Erase key={receipt} receipt={receipt} />}
        </article>
      </dialog>
    </>
  )
}

// 접수 번호를 아는 사람이 자기 제보를 바로 지운다.
function Erase({ receipt }: { receipt: string }) {
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'none' | 'fail'>('idle')
  async function erase(id: string) {
    setState('busy')
    try {
      const res = await fetch(`/api/report/${encodeURIComponent(id.trim().toUpperCase())}`, { method: 'DELETE', signal: AbortSignal.timeout(20_000) })
      setState(res.ok ? 'done' : res.status === 404 ? 'none' : 'fail')
    } catch {
      setState('fail')
    }
  }
  return (
    <details className="erase">
      <summary>보낸 제보 지우기</summary>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void erase(String(new FormData(e.currentTarget).get('receipt') ?? ''))
        }}
      >
        <label>
          접수 번호
          <input name="receipt" defaultValue={receipt} autoComplete="off" required />
        </label>
        <button type="submit" className="secondary" disabled={state === 'busy'}>
          지우기
        </button>
        <p role="status">
          {state === 'done' && '제보를 지웠어요. 복구용 사본은 최대 30일 뒤에 사라져요.'}
          {state === 'none' && '그 번호의 제보가 없어요. 번호를 다시 확인해 주세요.'}
          {state === 'fail' && '지우지 못했어요. 잠시 뒤 다시 해 주세요.'}
        </p>
      </form>
    </details>
  )
}
