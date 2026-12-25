import { type FormEvent, useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { Brokers } from './Broker.tsx'
import { parseFile } from './brokers/index.ts'
import Chat, { type Entry } from './Chat.tsx'
import Funnel from './Funnel.tsx'
import { buildFunnel } from './funnel.ts'
import Landing from './Landing.tsx'
import { seed } from './mock.ts'
import Loading from './Loading.tsx'
import Method from './Method.tsx'
import Report from './Report.tsx'
import Result, { type Item } from './Result.tsx'
import Slot from './Slot.tsx'
import { buildReport, MARKET, overlap, splitMarkets, YEAR } from './report.ts'
import type { Currency } from './schema.ts'
import { Highlight, Metal, Moments } from './Cards.tsx'
import { Logos } from './Logo.tsx'
import { buildCards } from './story.ts'
import { buildAnswers } from './storyB.ts'
import Totals from './Totals.tsx'
import { buildTotals } from './totals.ts'
import { B, C } from './variant.ts'
import './night.css'
import type { WorkerRequest, WorkerResponse } from './worker.ts'

// 페이지는 주소의 #만 바꿔 나눈다. 문서를 새로 불러오면 메모리에만 있는 파일이 사라진다.
const onHash = (cb: () => void) => {
  addEventListener('hashchange', cb)
  return () => removeEventListener('hashchange', cb)
}

// 긴 보고서에서 단락으로 바로 간다. 주소의 #은 페이지를 나누는 데 쓰고 있어 링크 대신 버튼이다.
function Jump({ to }: { to: string[][] }) {
  function go(id: string) {
    const el = document.getElementById(id)
    // 통합 합계처럼 접힌 단락은 펼쳐서 보여 준다
    if (id === 'totals') el?.querySelector('details')?.setAttribute('open', '')
    el?.scrollIntoView()
    el?.focus({ preventScroll: true })
  }
  return (
    <nav className={B ? 'asks' : 'jump'} aria-label="보고서 단락">
      {to.map(([id, label, ask]) => (
        <button key={id} type="button" onClick={() => go(id)}>
          {B ? ask : label}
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
  const [log, setLog] = useState<Entry[]>(() => (first.length ? [{ ids: first.map((it) => it.id) }] : [])) // B안 대화에서 내가 한 일. 보고서를 보고 와도 남게 여기 둔다
  // 지금 읽는 파일의 id. 있는 동안 기다리는 화면을 보여 준다 (B안은 대화 안에서 기다린다)
  const [batch, setBatch] = useState<number[] | null>(null)
  const [picked, setPicked] = useState<Currency>()
  // 파일을 넣기 전의 첫 화면은 소개 페이지다
  const landing = items.length === 0
  const loading = batch !== null
  useEffect(() => {
    if (B && page !== '#report') return // 대화는 Chat이 마지막 말로 옮긴다
    scrollTo({ top: 0, behavior: 'instant' })
  }, [page, landing, loading])

  // B안 대화 중에는 주소에서 #report를 지운다. 남아 있으면 파일을 읽자마자 보고서로 넘어간다
  useEffect(() => {
    if (B && landing && page === '#report') location.replace('#')
  }, [page, landing])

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

  // 인터넷을 끊고 해 보기 전에 읽는 프로그램을 받아 둔다. 파일 id와 겹치지 않게 -1로 묻는다.
  function warm() {
    const w = reader()
    return new Promise<boolean>((done) => {
      const on = (e: MessageEvent<WorkerResponse>) => {
        if (e.data.id !== -1) return
        w.removeEventListener('message', on)
        done(e.data.kind === 'ready')
      }
      w.addEventListener('message', on)
      w.addEventListener('error', () => done(false), { once: true })
      w.postMessage({ id: -1 } satisfies WorkerRequest)
    })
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
    setLog((prev) => [...prev, { ids: added.map((it) => it.id) }])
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
    setBatch(locked.map((it) => it.id))
    locked.forEach(post)
    setTried(true)
    setLog((prev) => [...prev, { ids: locked.map((it) => it.id), password: true }])
  }

  // JS는 메모리를 0으로 덮을 수 없다. Worker 종료와 참조 해제까지만 한다 (계획서 v1.1 3장).
  function purge() {
    worker.current?.terminate()
    worker.current = null
    password.current = ''
    setItems([])
    setTried(false)
    setLog([])
    setBatch(null)
    setPicked(undefined)
  }

  const locked = items.some((it) => it.result?.kind === 'need-password')
  // 파기(setItems([]))하면 보고서도 함께 사라진다.
  const files = useMemo(() => items.flatMap((it) => (it.parsed ? [it.parsed.trades] : [])), [items])
  const trades = useMemo(() => files.flat(), [files])
  // 해외와 국내를 모두 거래했으면 고른 쪽만 결산한다. 고른 쪽이 없어지면(파일 빼기) 남은 쪽을 보여 준다.
  const markets = useMemo(() => splitMarkets(files, YEAR), [files])
  const market = markets.find((m) => m.currency === picked) ?? markets[0]
  const report = useMemo(() => (market ? buildReport(market.files, { year: YEAR }) : null), [market])
  const totals = useMemo(() => buildTotals(market ? market.files : [], `${YEAR}-01-01`, `${YEAR}-12-31`), [market])
  // 장면 카드도 같은 2026년 보고서로 만든다.
  const cards = useMemo(() => report && buildCards(report), [report])
  const answers = useMemo(() => report && buildAnswers(report), [report])
  const funnel = useMemo(() => report && buildFunnel(report), [report])
  const ready = report !== null
  const pending = items.some((it) => !it.result)
  // 거래처럼 여러 파일에 겹친 것은 한 번만 센다. 쪽 번호는 파일마다 달라서 원문 줄만 비교한다.
  const unparsed = useMemo(
    () => overlap(items.flatMap((it) => (it.parsed ? [it.parsed.unparsed] : [])), (u) => u.lines.join('\n')).kept.length,
    [items],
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
        ['money', '번 돈', '번 돈은 어떻게 쌓였어?'],
        ['traits', '성향', '나 어떤 투자자야?'],
        ...(report.metrics.byStock.length ? [['stocks', '종목', '종목별로는 어땠어?']] : []),
        ...(report.metrics.buys ? [['bought', '산 것', '나 뭐 샀어?']] : []),
        ...(totals.stocks.length ? [['totals', '통합 합계', '증권사 다 합치면?']] : []),
      ]}
    />
  )
  // 결과 페이지: 핵심 카드 → 장면 카드 → 자세한 보고서. A안은 보고서 단락 버튼을 보고서 바로 위에 둔다
  const sheet = report && (
    <Logos key={market.currency} trades={trades}>
      <Highlight report={report} />
      {cards!.length > 0 && <Moments cards={cards!} />}
      <h2 className="sheet-title">자세한 보고서</h2>
      {!B && jump}
      <Report report={report} unparsed={unparsed} />
      {totals.stocks.length > 0 && <Totals totals={totals} />}
      <footer className="muted">
        결과는 올린 거래내역서만으로 계산해 실제 계좌와 다를 수 있어요. 금융회사의 투자성향 진단이나 투자 권유가 아니에요.
      </footer>
    </Logos>
  )

  if (B && page === '#report' && report)
    return (
      <main className="chat">
        <header>
          <a href="#">← 대화로 돌아가기</a>
          <Method />
        </header>
        {switcher}
        <div className="sheet">{sheet}</div>
        <div className="dock">{jump}</div>
      </main>
    )

  // 새로고침해서 보고서가 없으면 B안은 주소가 #report여도 대화부터 시작한다
  if (B)
    return (
      <Chat
        items={items}
        log={log}
        answers={answers}
        switcher={switcher}
        picker={picker}
        dragging={dragging}
        onAsk={(ask) => setLog((prev) => [...prev, { ask }])}
        onPassword={retry}
        onRemove={(id) => (items.length > 1 ? setItems(items.filter((it) => it.id !== id)) : purge())}
        onPurge={purge}
        onWarm={warm}
      />
    )

  if (batch) {
    const read = items.filter((it) => batch.includes(it.id)).reduce((n, it) => n + (it.parsed?.trades.length ?? 0), 0)
    return (
      <Loading pending={pending} ok={ready && !locked && read > 0} trades={read} onDone={() => setBatch(null)} onPurge={purge} />
    )
  }

  if (C && page === '#story' && funnel)
    return (
      <Logos trades={trades}>
        <Funnel key={market.currency} steps={funnel} year={YEAR} switcher={switcher} />
      </Logos>
    )

  if (page === '#report' || (C && page === '#story'))
    return (
      <main className="container night">
        <nav>
          <a href="#">← 파일 넣기</a>
          {C && ready && <a href="#story" className="foil-button">하나씩 보기</a>}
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
        {switcher}
        {sheet}
      </main>
    )

  if (landing) return <Landing picker={picker} dragging={dragging} warm={warm} />

  return (
    <main className="container night">
      <header>
        <Metal shape={ready && !locked ? 'star' : 'orb'} />
        <p className="name">투자 연말결산</p>
        <hgroup>
          <h1>{locked ? '잠긴 파일이 있어요' : ready ? `${YEAR}년 결산이 준비됐어요` : '거래내역서를 더 넣어 주세요'}</h1>
        </hgroup>
        <p className="badge">파일은 이 브라우저 안에서만 읽고 어디로도 보내지 않아요</p>
      </header>

      <article>
        <label className="drop" data-dragging={dragging || undefined}>
          {picker}
          <strong>{dragging ? '여기에 놓으세요' : '거래내역서 더 넣기'}</strong>
          <span className="muted">눌러서 고르거나 끌어다 놓으세요. 여러 개도 돼요.</span>
          <span className="muted"><Brokers /> PDF · {YEAR}년 결산이에요. 2025년에 산 주식을 팔았다면 2025년 내역서도 같이 넣어 주세요</span>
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
          {ready && (
            <a href={C ? '#story' : '#report'} role="button" className="foil-button">
              {C ? '결과 보기' : '보고서 보기'}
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
          {it.result && <Result result={it.result} parsed={it.parsed} />}
        </article>
      ))}
    </main>
  )
}
