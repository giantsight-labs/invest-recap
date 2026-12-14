import { type FormEvent, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { type Parsed, parseFile } from './parse.ts'
import Method from './Method.tsx'
import Report from './Report.tsx'
import { tone } from './format.ts'
import { buildReport } from './report.ts'
import { BROKER } from './schema.ts'
import Totals from './Totals.tsx'
import { buildTotals } from './totals.ts'
import { verify } from './verify.ts'
import type { WorkerRequest, WorkerResponse } from './worker.ts'

type Item = { id: number; name: string; bytes: Uint8Array; result?: WorkerResponse; parsed?: Parsed | null }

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

const STATUS = { PASS: '통과', FAIL: '오차', SKIP: '제외' }
const usd = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 6 })

function Result({ result, parsed }: { result: WorkerResponse; parsed?: Parsed | null }) {
  // 아는 양식이 아니면 추출 텍스트를 그대로 보여 준다.
  if (!parsed) return <pre>{format(result)}</pre>

  const rows = parsed.trades.map((t) => ({ t, v: verify(t) }))
  const count = (status: keyof typeof STATUS) => rows.filter((r) => r.v.status === status).length
  return (
    <>
      <details>
        <summary>
          {rows[0] ? `${BROKER[rows[0].t.broker]} ` : ''}거래내역 {rows.length}건 · 통과 {count('PASS')} · 오차 {count('FAIL')} · 제외 {count('SKIP')} ·
          미해석 {parsed.unparsed.length}
        </summary>
        <div className="scroll">
        <table>
          <thead>
            <tr>
              {['거래일자', '구분', '종목명', '종목코드', '수량', '단가', '거래대금', '수수료', '제세금', '정산금액', '환율', '검산'].map(
                (h) => (
                  <th key={h}>{h}</th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ t, v }) => (
              <tr key={t.id}>
                <td>{t.tradeDate}</td>
                <td>{t.side}</td>
                <td>{t.name}</td>
                <td>{t.ticker}</td>
                <td>{t.qty}</td>
                <td>{usd(t.price)}</td>
                <td>{usd(t.grossAmount)}</td>
                <td>{usd(t.fee)}</td>
                <td>{usd(t.tax)}</td>
                <td>{usd(t.netAmount)}</td>
                <td>{t.fxRate}</td>
                <td>{v.status === 'FAIL' ? `오차 ${v.diff}` : STATUS[v.status]}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </details>
      {parsed.unparsed.length > 0 && (
        <>
          <p role="alert">읽지 못한 거래 {parsed.unparsed.length}건 (값을 추측하지 않고 원문 그대로 보여 줍니다)</p>
          <pre>{parsed.unparsed.map((u) => `p${u.page}  ${u.lines.join(' | ')}`).join('\n')}</pre>
        </>
      )}
    </>
  )
}

// 페이지는 주소의 #만 바꿔 나눈다. 문서를 새로 불러오면 메모리에만 있는 파일이 사라진다.
const onHash = (cb: () => void) => {
  addEventListener('hashchange', cb)
  return () => removeEventListener('hashchange', cb)
}

export default function App() {
  const page = useSyncExternalStore(onHash, () => location.hash)
  useEffect(() => {
    scrollTo(0, 0)
  }, [page])
  const worker = useRef<Worker | null>(null)
  const nextId = useRef(0)
  const password = useRef('')
  const [items, setItems] = useState<Item[]>([])
  const [tried, setTried] = useState(false)
  const [year, setYear] = useState<number>()

  function post(item: Item) {
    if (!worker.current) {
      // 첫 파일이 들어올 때 Worker(와 10MB WASM)를 올린다.
      worker.current = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
      // 파싱은 가벼워서 메인 스레드에서 응답을 받을 때 한 번만 한다.
      worker.current.onmessage = (e: MessageEvent<WorkerResponse>) => {
        const r = e.data
        setItems((prev) =>
          prev.map((it) =>
            it.id === r.id
              ? { ...it, result: r, parsed: r.kind === 'pdf' || r.kind === 'xls' ? parseFile(r, it.name) : null }
              : it,
          ),
        )
      }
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
    setYear(undefined)
  }

  const locked = items.some((it) => it.result?.kind === 'need-password')
  // 파기(setItems([]))하면 보고서도 함께 사라진다.
  const files = useMemo(() => items.flatMap((it) => (it.parsed ? [it.parsed.trades] : [])), [items])
  const report = useMemo(() => buildReport(files, { year }), [files, year])
  const totals = useMemo(() => buildTotals(files), [files])
  const ready = totals.stocks.length > 0 || report !== null
  const pending = items.some((it) => !it.result)
  // 보고서 페이지의 강조색 하나를 손익에 따라 바꾼다. 통화가 여럿이면 무채색.
  const realized = report?.metrics.realized
  const accent = realized?.length === 1 ? tone(realized[0].pnl) : undefined
  const unparsed = items.reduce((n, it) => n + (it.parsed?.unparsed.length ?? 0), 0)

  if (page === '#report')
    return (
      <main className="container" data-tone={accent}>
        <nav>
          <a href="#">← 파일 넣기</a>
          <Method />
        </nav>
        {!ready && <p>아직 볼 보고서가 없어요. 거래내역서를 먼저 넣어 주세요. 새로고침하면 넣은 파일이 사라져요.</p>}
        {report && <Report report={report} unparsed={unparsed} onYear={setYear} />}
        {totals.stocks.length > 0 && <Totals totals={totals} />}
      </main>
    )

  return (
    <main className="container">
      <header>
        <hgroup>
          <h1>K-TradeLocal</h1>
          <p>증권사 거래내역서를 검산하고 투자 보고서로 정리해요</p>
        </hgroup>
        <p className="badge">🔒 파일은 이 브라우저 안에서만 처리되며 어디로도 전송되지 않습니다.</p>
      </header>

      <article>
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
        <small className="muted">PDF · XLS · XLSX를 여기로 끌어다 놓거나 눌러서 고르세요.</small>
        <div className="actions">
          {ready && !pending && (
            <a href="#report" role="button">
              보고서 보기
            </a>
          )}
          <button type="button" className="secondary outline" onClick={purge} disabled={items.length === 0}>
            메모리 즉시 파기
          </button>
        </div>

        {locked && (
          <form onSubmit={retry}>
            <label htmlFor="password">PDF 비밀번호 (생년월일 6자리)</label>
            <fieldset role="group">
              <input id="password" name="password" type="password" inputMode="numeric" autoComplete="off" autoFocus required />
              <button type="submit">열기</button>
            </fieldset>
            {tried && <p role="alert">비밀번호가 맞지 않는 파일이 있습니다.</p>}
          </form>
        )}
      </article>

      {items.map((it) => (
        <article key={it.id}>
          <header>
            <strong>{it.name}</strong>
          </header>
          {it.result ? <Result result={it.result} parsed={it.parsed} /> : <p aria-busy="true">처리 중…</p>}
        </article>
      ))}
    </main>
  )
}
