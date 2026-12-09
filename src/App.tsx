import { type FormEvent, useRef, useState } from 'react'
import type { WorkerRequest, WorkerResponse } from './worker.ts'

type Item = { id: number; name: string; bytes: Uint8Array; result?: WorkerResponse }

function format(r: WorkerResponse): string {
  if (r.kind === 'pdf') {
    return r.pages
      .flatMap((lines, p) => lines.map((l) => `p${p + 1} (${Math.round(l.x)}, ${Math.round(l.y)})  ${l.text}`))
      .join('\n')
  }
  if (r.kind === 'xls') return r.rows.map((row) => row.join(' | ')).join('\n')
  if (r.kind === 'error') return `오류: ${r.message}`
  return '비밀번호가 필요합니다.'
}

export default function App() {
  const worker = useRef<Worker | null>(null)
  const nextId = useRef(0)
  const password = useRef('')
  const [items, setItems] = useState<Item[]>([])
  const [tried, setTried] = useState(false)

  function post(item: Item) {
    if (!worker.current) {
      // 첫 파일이 들어올 때 Worker(와 10MB WASM)를 올린다.
      worker.current = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
      worker.current.onmessage = (e: MessageEvent<WorkerResponse>) =>
        setItems((prev) => prev.map((it) => (it.id === e.data.id ? { ...it, result: e.data } : it)))
    }
    const req: WorkerRequest = { id: item.id, bytes: item.bytes, password: password.current || undefined }
    worker.current.postMessage(req)
  }

  async function add(files: File[]) {
    const added = await Promise.all(
      files.map(async (f) => ({ id: nextId.current++, name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })),
    )
    setItems((prev) => [...prev, ...added])
    added.forEach(post)
  }

  async function addSample() {
    const res = await fetch('/sample.pdf')
    await add([new File([await res.blob()], 'sample.pdf')])
  }

  function retry(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    password.current = String(new FormData(e.currentTarget).get('password') ?? '')
    const locked = items.filter((it) => it.result?.kind === 'need-password')
    setItems((prev) => prev.map((it) => (it.result?.kind === 'need-password' ? { ...it, result: undefined } : it)))
    locked.forEach(post)
    setTried(true)
  }

  // JS는 메모리를 0으로 덮을 수 없다. Worker 종료와 참조 해제까지만 한다 (계획서 v1.1 3장).
  function purge() {
    worker.current?.terminate()
    worker.current = null
    password.current = ''
    setItems([])
    setTried(false)
  }

  const locked = items.some((it) => it.result?.kind === 'need-password')

  return (
    <main>
      <h1>K-TradeLocal</h1>
      <p>파일은 이 브라우저 안에서만 처리되며 어디로도 전송되지 않습니다.</p>

      <input
        type="file"
        multiple
        accept=".pdf,.xls,.xlsx"
        aria-label="거래내역서 파일 선택 (여기로 끌어다 놓을 수 있습니다)"
        onChange={(e) => {
          void add([...(e.target.files ?? [])])
          e.target.value = ''
        }}
      />
      <p>
        <button type="button" onClick={() => void addSample()}>
          가상 샘플 체험하기
        </button>{' '}
        샘플 비밀번호: 900101{' '}
        <button type="button" onClick={purge} disabled={items.length === 0}>
          메모리 즉시 파기
        </button>
      </p>

      {locked && (
        <form onSubmit={retry}>
          <label>
            PDF 비밀번호 (생년월일 6자리){' '}
            <input name="password" type="password" inputMode="numeric" autoComplete="off" autoFocus required />
          </label>{' '}
          <button type="submit">열기</button>
          {tried && <p role="alert">비밀번호가 맞지 않는 파일이 있습니다.</p>}
        </form>
      )}

      {items.map((it) => (
        <section key={it.id}>
          <h2>{it.name}</h2>
          <pre>{it.result ? format(it.result) : '처리 중…'}</pre>
        </section>
      ))}
    </main>
  )
}
