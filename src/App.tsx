import { type FormEvent, useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { parseFile } from './brokers/index.ts'
import Landing from './Landing.tsx'
import LandingB from './LandingB.tsx'
import Method from './Method.tsx'
import Report from './Report.tsx'
import Slot from './Slot.tsx'
import { buildReport, overlap, YEAR } from './report.ts'
import { BROKER, type Parsed, type Trade } from './schema.ts'
import Story from './Story.tsx'
import { buildStory } from './story.ts'
import { buildStoryB } from './storyB.ts'
import Totals from './Totals.tsx'
import { buildTotals } from './totals.ts'
import { verify } from './verify.ts'
import type { WorkerRequest, WorkerResponse } from './worker.ts'

// 화면 컨셉 비교: 주소에 ?ui=b를 붙이면 B안(커뮤니티 말투), 없으면 A안. 고른 안을 저장하거나 어디로 보내지 않는다.
const B = new URLSearchParams(location.search).get('ui') === 'b'

type Item = { id: number; name: string; bytes: Uint8Array; result?: WorkerResponse; parsed?: Parsed | null }

const inYear = (t: Trade) => t.tradeDate.startsWith(`${YEAR}-`)

// 모르는 양식에서 뽑은 글자. 무엇이 들어 있었는지 확인할 때만 펼쳐 본다.
function rawText(r: WorkerResponse): string {
  if (r.kind === 'pdf') {
    return r.pages
      .flatMap((lines, p) => lines.map((l) => `p${p + 1} (${Math.round(l.x)}, ${Math.round(l.y)})  ${l.text}`))
      .join('\n')
  }
  return r.kind === 'error' ? r.message : ''
}

const BROKERS = Object.values(BROKER).join(' · ')
const STATUS = { PASS: '통과', FAIL: '오차', SKIP: '제외' }
const usd = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 6 })

function Result({ result, parsed }: { result: WorkerResponse; parsed?: Parsed | null }) {
  if (result.kind === 'need-password') return <p className="muted">🔒 위에 비밀번호를 넣으면 열 수 있어요.</p>
  if (!parsed)
    return (
      <>
        <p role="alert">
          {result.kind === 'error'
            ? '파일을 열지 못했어요. 파일이 깨졌거나 거래내역서가 아닐 수 있어요.'
            : `아직 읽을 수 없는 양식이에요. ${BROKERS}의 거래내역서 PDF를 넣어 주세요.`}
        </p>
        <details>
          <summary>{result.kind === 'error' ? '오류 내용 보기' : '파일에서 읽은 글자 보기'}</summary>
          <pre>{rawText(result)}</pre>
        </details>
      </>
    )

  const rows = parsed.trades.filter(inYear).map((t) => ({ t, v: verify(t) }))
  const before = parsed.trades.length - rows.length
  const count = (status: keyof typeof STATUS) => rows.filter((r) => r.v.status === status).length
  const fails = count('FAIL')
  const skips = count('SKIP')
  return (
    <>
      <p>
        {rows[0]
          ? `${BROKER[rows[0].t.broker]} · ${YEAR}년 거래 ${rows.length}건을 읽었어요.`
          : before
            ? `이 파일에는 ${YEAR}년 거래가 없어요.`
            : '이 파일에서 읽은 거래가 없어요.'}
        {before > 0 && ` 다른 해 거래 ${before}건은 ${YEAR}년에 판 주식의 원가를 계산하는 데만 써요.`}
        {fails > 0 && <strong> 금액이 맞지 않는 거래가 {fails}건 있어요.</strong>}
      </p>
      {rows.length > 0 && (
        <details>
          <summary>
            거래 표 보기 <small className="muted">검산 통과 {count('PASS')} · 오차 {fails} · 제외 {skips}</small>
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
      )}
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

// 긴 보고서에서 단락으로 바로 간다. 주소의 #은 페이지를 나누는 데 쓰고 있어 링크 대신 버튼이다.
function Jump({ to }: { to: string[][] }) {
  function go(id: string) {
    const el = document.getElementById(id)
    el?.scrollIntoView()
    el?.focus({ preventScroll: true })
  }
  return (
    <nav className="jump" aria-label="보고서 단락">
      {to.map(([id, label]) => (
        <button key={id} type="button" onClick={() => go(id)}>
          {label}
        </button>
      ))}
    </nav>
  )
}

export default function App() {
  const page = useSyncExternalStore(onHash, () => location.hash)
  const worker = useRef<Worker | null>(null)
  const nextId = useRef(0)
  const password = useRef('')
  const [items, setItems] = useState<Item[]>([])
  const [tried, setTried] = useState(false)
  const [dragging, setDragging] = useState(false)
  // 파일을 넣기 전의 첫 화면은 소개 페이지다
  const landing = items.length === 0
  useEffect(() => {
    scrollTo({ top: 0, behavior: 'instant' })
  }, [page, landing])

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
              ? {
                  ...it,
                  // 원본 바이트는 비밀번호를 다시 넣을 때만 쓴다. 그 밖의 결과면 놓아 준다.
                  bytes: r.kind === 'need-password' ? it.bytes : new Uint8Array(),
                  result: r,
                  parsed: r.kind === 'pdf' ? parseFile(r.pages, it.name) : null,
                }
              : it,
          ),
        )
      }
      // Worker를 못 올리면 응답이 영영 오지 않으므로 기다리던 파일을 오류로 바꾼다.
      worker.current.onerror = () => {
        worker.current = null
        setItems((prev) =>
          prev.map((it) =>
            it.result ? it : { ...it, result: { id: it.id, kind: 'error', message: '파일을 읽는 프로그램을 불러오지 못했어요.' } },
          ),
        )
      }
    }
    const req: WorkerRequest = { id: item.id, bytes: item.bytes, password: password.current || undefined }
    worker.current.postMessage(req)
  }

  async function add(files: File[]) {
    setTried(false)
    const added = await Promise.all(
      files.map(async (f): Promise<Item> => {
        const id = nextId.current++
        try {
          return { id, name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) }
        } catch (e) {
          // 폴더를 끌어다 놓으면 여기로 온다
          return { id, name: f.name, bytes: new Uint8Array(), result: { id, kind: 'error', message: String(e) } }
        }
      }),
    )
    setItems((prev) => [...prev, ...added])
    added.filter((it) => !it.result).forEach(post)
  }

  // 화면 어디에 놓아도 받는다. 막지 않으면 브라우저가 놓은 PDF로 이동해 넣은 파일이 모두 사라진다.
  const onDrop = useEffectEvent((files: File[]) => {
    location.hash = ''
    void add(files)
  })
  useEffect(() => {
    const over = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return
      e.preventDefault()
      setDragging(true)
    }
    const leave = (e: DragEvent) => {
      if (!e.relatedTarget) setDragging(false)
    }
    const drop = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return
      e.preventDefault()
      setDragging(false)
      onDrop([...e.dataTransfer.files])
    }
    addEventListener('dragover', over)
    addEventListener('dragleave', leave)
    addEventListener('drop', drop)
    return () => {
      removeEventListener('dragover', over)
      removeEventListener('dragleave', leave)
      removeEventListener('drop', drop)
    }
  }, [])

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
  // 파기(setItems([]))하면 보고서도 함께 사라진다.
  const files = useMemo(() => items.flatMap((it) => (it.parsed ? [it.parsed.trades] : [])), [items])
  // 2026년 매매가 없으면 buildReport가 전체 기간으로 돌아가므로 보고서를 만들지 않는다.
  const report = useMemo(() => {
    const r = buildReport(files, { year: YEAR })
    return r?.coverage.year === YEAR ? r : null
  }, [files])
  const totals = useMemo(() => buildTotals(files, `${YEAR}-01-01`), [files])
  // 연말결산 스토리도 같은 2026년 보고서로 만든다.
  const story = useMemo(() => report && (B ? buildStoryB : buildStory)(report), [report])
  const ready = report !== null
  const pending = items.some((it) => !it.result)
  // 거래처럼 여러 파일에 겹친 것은 한 번만 센다. 쪽 번호는 파일마다 달라서 원문 줄만 비교한다.
  const unparsed = useMemo(
    () => overlap(items.flatMap((it) => (it.parsed ? [it.parsed.unparsed] : [])), (u) => u.lines.join('\n')).kept.length,
    [items],
  )

  if (page === '#story' && story) return <Story slides={story} />

  if (page === '#report' || page === '#story')
    return (
      <main className="container">
        <nav>
          <a href="#">← 파일 넣기</a>
          {story && <a href="#story">연말결산 보기</a>}
          <Method />
        </nav>
        {!ready && (
          <article>
            <h2>아직 볼 보고서가 없어요</h2>
            <p>{YEAR}년 거래가 담긴 거래내역서를 먼저 넣어 주세요. 파일을 어디에도 저장하지 않아서 새로고침하면 다시 넣어야 해요.</p>
            <a href="#" role="button">
              파일 넣으러 가기
            </a>
          </article>
        )}
        {report && (
          <Jump
            to={[
              ['money', '번 돈'],
              ['traits', '성향'],
              ...(report.metrics.byStock.length ? [['stocks', '종목']] : []),
              ['bought', '산 것'],
              ...(totals.stocks.length ? [['totals', '통합 합계']] : []),
            ]}
          />
        )}
        {report && <Report report={report} unparsed={unparsed} />}
        {report && totals.stocks.length > 0 && <Totals totals={totals} />}
      </main>
    )

  const picker = (
    <input
      type="file"
      multiple
      accept=".pdf"
      onChange={(e) => {
        void add([...(e.target.files ?? [])])
        e.target.value = ''
      }}
    />
  )
  const Home = B ? LandingB : Landing
  if (landing) return <Home picker={picker} dragging={dragging} />

  return (
    <main className="container">
      <header>
        <hgroup>
          <h1>K-TradeLocal</h1>
          <p>증권사 거래내역서를 검산하고 투자 보고서로 정리해요</p>
        </hgroup>
        <p className="badge">🔒 파일은 이 브라우저 안에서만 읽고 어디로도 보내지 않아요</p>
      </header>

      <article>
        <label className="drop" data-dragging={dragging || undefined}>
          {picker}
          <strong>{dragging ? '여기에 놓으세요' : '거래내역서 더 넣기'}</strong>
          <span className="muted">눌러서 고르거나 끌어다 놓으세요. 여러 개도 돼요.</span>
          <span className="muted">{BROKERS} PDF · {YEAR}년 결산이에요. 2025년에 산 주식을 팔았다면 2025년 내역서도 같이 넣어 주세요</span>
        </label>

        {locked && (
          <form onSubmit={retry}>
            <label htmlFor="password">PDF 비밀번호 (보통 생년월일 6자리)</label>
            <Slot label="비밀번호 안내가 적힌 내역서 화면" width="14rem" ratio="16 / 9" />
            <fieldset role="group">
              <input id="password" name="password" type="password" inputMode="numeric" autoComplete="off" autoFocus required />
              <button type="submit">열기</button>
            </fieldset>
            {tried && <p role="alert">비밀번호가 맞지 않는 파일이 있어요. 다시 넣어 주세요.</p>}
          </form>
        )}

        <div className="actions">
          {ready && !pending && (
            <a href="#report" role="button">
              보고서 보기
            </a>
          )}
          <button type="button" className="secondary" onClick={purge}>
            모두 지우기
          </button>
        </div>
      </article>

      {items.map((it) => (
        <article key={it.id} className="file">
          <header>
            <strong>{it.name}</strong>
            <button
              type="button"
              className="secondary"
              aria-label={`${it.name} 빼기`}
              onClick={() => setItems((prev) => prev.filter((p) => p.id !== it.id))}
            >
              빼기
            </button>
          </header>
          {it.result ? <Result result={it.result} parsed={it.parsed} /> : <p aria-busy="true">읽는 중…</p>}
        </article>
      ))}
    </main>
  )
}
