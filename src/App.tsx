import { useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { Brokers } from './Broker.tsx'
import { parseFile } from './brokers/index.ts'
import Funnel, { Recap } from './Funnel.tsx'
import { buildFunnel } from './funnel.ts'
import Landing from './Landing.tsx'
import { seed } from './mock.ts'
import Loading from './Loading.tsx'
import Method from './Method.tsx'
import Password from './Password.tsx'
import Notice from './Notice.tsx'
import Report from './Report.tsx'
import Result, { type Item } from './Result.tsx'
import { buildReport, MARKET, overlap, splitMarkets, YEAR } from './report.ts'
import { cutPage } from './cut.ts'
import type { Currency } from './schema.ts'
import { Highlight, Metal } from './Cards.tsx'
import { Logos } from './Logo.tsx'
import Totals from './Totals.tsx'
import { buildTotals } from './totals.ts'
import { track } from './track.ts'
import './night.css'
import type { WorkerRequest, WorkerResponse } from './worker.ts'

// 페이지는 주소의 #만 바꿔 나눈다. 문서를 새로 불러오면 메모리에만 있는 파일이 사라진다.
const onHash = (cb: () => void) => {
  addEventListener('hashchange', cb)
  return () => removeEventListener('hashchange', cb)
}

// 긴 보고서에서 단락으로 바로 간다. 주소의 #은 페이지를 나누는 데 쓰고 있어 링크 대신 버튼이다.
function Jump({ to }: { to: [id: string, label: string][] }) {
  function go(id: string) {
    const el = document.getElementById(id)
    // 통합 합계처럼 접힌 단락은 펼쳐서 보여 준다
    if (id === 'totals') el?.querySelector('details')?.setAttribute('open', '')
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
  const [first] = useState(seed) // 개발 화면의 ?mock=케이스. 배포에서는 빈 목록
  const nextId = useRef(first.length)
  const password = useRef('')
  const [items, setItems] = useState<Item[]>(first)
  const [tried, setTried] = useState(false)
  const [dragging, setDragging] = useState(false)
  // 지금 읽는 파일의 id. 있는 동안 기다리는 화면을 보여 준다
  const [batch, setBatch] = useState<number[] | null>(null)
  const [picked, setPicked] = useState<Currency>()
  const [offline, setOffline] = useState(false) // 이 페이지의 인터넷을 끊었다. 새로고침해야 풀린다
  // 파일을 넣기 전에는 소개 페이지고, 거기서 시작하기를 누르면 파일 넣는 화면(#start)이다
  const empty = items.length === 0
  const landing = empty && page !== '#start'
  const loading = batch !== null
  useEffect(() => {
    scrollTo({ top: 0, behavior: 'instant' })
  }, [page, landing, loading])

  function reader() {
    if (!worker.current) {
      // 첫 파일이 들어올 때 Worker(와 10MB WASM)를 올린다.
      worker.current = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
      // 파싱은 가벼워서 메인 스레드에서 응답을 받을 때 한 번만 한다.
      worker.current.onmessage = (e: MessageEvent<WorkerResponse>) => {
        const r = e.data
        if (r.kind === 'ready') return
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
    return worker.current
  }

  function post(item: Item) {
    const req: WorkerRequest = { id: item.id, bytes: item.bytes, password: password.current || undefined }
    reader().postMessage(req)
  }

  // 이 페이지의 인터넷을 끊는다. 끊은 뒤에는 아무것도 못 받으므로 글꼴과 읽는 프로그램을 먼저 받는다.
  async function cut() {
    await Promise.allSettled([...document.fonts].map((f) => f.load()))
    const w = reader()
    // 파일 id와 겹치지 않게 -1로 묻는다
    const ready = await new Promise<boolean>((done) => {
      const on = (e: MessageEvent<WorkerResponse>) => {
        if (e.data.id !== -1) return
        w.removeEventListener('message', on)
        done(e.data.kind === 'ready')
      }
      w.addEventListener('message', on)
      w.addEventListener('error', () => done(false), { once: true })
      w.postMessage({ id: -1 } satisfies WorkerRequest)
    })
    const ok = ready && (await cutPage())
    if (ok) setOffline(true)
    else worker.current = null // 다음에는 새 Worker로 다시 받는다
    return ok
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
    if (added.length) setBatch((prev) => [...(prev ?? []), ...added.map((it) => it.id)])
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

  function retry(pw: string) {
    password.current = pw
    const locked = items.filter((it) => it.result?.kind === 'need-password')
    setItems((prev) => prev.map((it) => (it.result?.kind === 'need-password' ? { ...it, result: undefined } : it)))
    setBatch(locked.map((it) => it.id))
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
    setBatch(null)
    setPicked(undefined)
    location.hash = ''
    // 끊은 뒤에는 새 Worker를 받을 수 없어 페이지를 새로 연다. 연결도 다시 이어진다.
    if (offline) location.reload()
  }

  const lockedFiles = items.filter((it) => it.result?.kind === 'need-password').map((it) => it.name)
  const locked = lockedFiles.length > 0
  // 파기(setItems([]))하면 보고서도 함께 사라진다.
  const files = useMemo(() => items.flatMap((it) => (it.parsed ? [it.parsed.trades] : [])), [items])
  const trades = useMemo(() => files.flat(), [files])
  // 해외와 국내를 모두 거래했으면 고른 쪽만 결산한다. 고른 쪽이 없어지면(파일 빼기) 남은 쪽을 보여 준다.
  const markets = useMemo(() => splitMarkets(files, YEAR), [files])
  const market = markets.find((m) => m.currency === picked) ?? markets[0]
  const report = useMemo(() => (market ? buildReport(market.files, { year: YEAR }) : null), [market])
  const totals = useMemo(() => buildTotals(market ? market.files : [], `${YEAR}-01-01`, `${YEAR}-12-31`), [market])
  // 하나씩 넘겨 보는 결과 화면도 같은 2026년 보고서로 만든다.
  const funnel = useMemo(() => report && buildFunnel(report), [report])
  const ready = report !== null
  const pending = items.some((it) => !it.result)
  // 거래처럼 여러 파일에 겹친 것은 한 번만 센다. 쪽 번호는 파일마다 달라서 원문 줄만 비교한다.
  const unparsed = useMemo(
    () => overlap(items.flatMap((it) => (it.parsed ? [it.parsed.unparsed] : [])), (u) => u.lines.join('\n')).kept.length,
    [items],
  )

  // 어느 단계까지 갔는지만 센다. 무엇을 보내는지는 track.ts에 있다
  const failed = items.some((it) => it.result && it.result.kind !== 'need-password' && !it.parsed)
  useEffect(() => {
    if (landing) track('snowball_landing_viewed')
    else if (empty) track('snowball_upload_viewed')
    else track('snowball_statement_added')
    if (locked) track('snowball_statement_locked')
    if (failed) track('snowball_statement_failed')
    if (!ready || pending) return
    track('snowball_report_ready')
    if (loading) return
    if (page === '#story') track('snowball_story_viewed')
    if (page === '#report') track('snowball_report_viewed')
  }, [landing, empty, locked, failed, ready, pending, loading, page])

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

  const switcher = markets.length > 1 && (
    <div className="markets" role="group" aria-label="결산할 시장">
      {markets.map((m) => (
        <button key={m.currency} type="button" aria-pressed={m === market} onClick={() => setPicked(m.currency)}>
          {MARKET[m.currency]}
        </button>
      ))}
    </div>
  )

  const jump = report && (
    <Jump
      to={[
        ['money', '실현 손익'],
        ['traits', '성향'],
        ...(report.metrics.byStock.length ? ([['stocks', '종목']] as [string, string][]) : []),
        ...(report.metrics.buys ? ([['bought', '산 것']] as [string, string][]) : []),
        ...(totals.stocks.length ? ([['totals', '통합 합계']] as [string, string][]) : []),
      ]}
    />
  )
  // 결과 리포트: 핵심 카드 → 하나씩 본 결과 모음 → 세부 분석. 단락 버튼은 세부 분석 바로 위에 둔다
  const sheet = report && (
    <Logos key={market.currency} trades={trades}>
      <Highlight report={report} />
      <Recap steps={funnel!} />
      <h2 className="sheet-title">세부 분석</h2>
      {jump}
      <Report report={report} unparsed={unparsed} />
      {totals.stocks.length > 0 && <Totals totals={totals} />}
      <Notice />
    </Logos>
  )

  if (batch) {
    const read = items.filter((it) => batch.includes(it.id)).reduce((n, it) => n + (it.parsed?.trades.length ?? 0), 0)
    return (
      <Loading pending={pending} ok={ready && !locked && read > 0} trades={read} onDone={() => setBatch(null)} onPurge={purge} />
    )
  }

  // 결과는 하나씩 넘겨 보는 화면(#story)에서 시작해 결과 리포트(#report)로 끝난다
  if (page === '#story' && funnel)
    return (
      <Logos trades={trades}>
        <Funnel key={market.currency} steps={funnel} year={YEAR} switcher={switcher} />
      </Logos>
    )

  if (page === '#report' || page === '#story')
    return (
      <main className="container night">
        <nav>
          <a href="#">← 파일 넣기</a>
          {ready && <a href="#story" className="foil-button">하나씩 다시 보기</a>}
          <Method />
        </nav>
        {!ready && (
          <article>
            <h2>아직 볼 보고서가 없어요</h2>
            <p>{YEAR}년 거래가 담긴 거래내역서를 먼저 넣어 주세요. 파일을 어디에도 저장하지 않아서 새로고침하면 다시 넣어야 해요.</p>
            <a href="#start" role="button">
              파일 넣으러 가기
            </a>
          </article>
        )}
        {switcher}
        {sheet}
      </main>
    )

  if (landing) return <Landing dragging={dragging} offline={offline} cut={cut} />

  return (
    <main className="container night">
      {empty && (
        <nav>
          <a href="#">← 처음으로</a>
        </nav>
      )}
      <header>
        <Metal shape={ready && !locked ? 'star' : 'orb'} />
        <p className="name">스노우볼</p>
        <hgroup>
          <h1>{locked ? '잠긴 파일이 있어요' : ready ? `${YEAR}년 결산이 준비됐어요` : empty ? '거래내역서를 넣어 주세요' : '거래내역서를 더 넣어 주세요'}</h1>
        </hgroup>
        <p className="badge">
          {offline ? (empty ? '이 페이지의 인터넷을 끊어 뒀어요' : '이 페이지의 인터넷을 끊은 채로 읽었어요') : '파일은 이 브라우저 안에서만 읽고 어디로도 보내지 않아요'}
        </p>
      </header>

      <article>
        <label className="drop" data-dragging={dragging || undefined}>
          {picker}
          <strong>{dragging ? '여기에 놓으세요' : empty ? '거래내역서 넣기' : '거래내역서 더 넣기'}</strong>
          <span className="muted">눌러서 고르거나 끌어다 놓으세요. 여러 개도 돼요.</span>
          <span className="muted"><Brokers /> PDF · {YEAR}년 결산이에요. 2025년에 산 주식을 팔았다면 2025년 내역서도 같이 넣어 주세요</span>
        </label>

        {locked && <Password files={lockedFiles} wrong={tried} onSubmit={retry} />}

        {!empty && (
          <div className="actions">
            {ready && (
              <a href="#story" role="button" className="foil-button">
                결과 보기
              </a>
            )}
            <button type="button" className="secondary" onClick={purge}>
              모두 지우기
            </button>
          </div>
        )}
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
          {it.result && <Result result={it.result} parsed={it.parsed} />}
        </article>
      ))}
      <Notice />
    </main>
  )
}
