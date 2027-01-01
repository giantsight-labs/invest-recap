import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import Broker, { Unsupported } from './Broker.tsx'
import Bug from './Bug.tsx'
import { isBlocking, readPages } from './bug.ts'
import Funnel, { Recap } from './Funnel.tsx'
import { buildFunnel } from './funnel.ts'
import Guide, { Shortcuts } from './Guide.tsx'
import Landing from './Landing.tsx'
import { seed } from './mock.ts'
import Loading, { Reveal } from './Loading.tsx'
import Method from './Method.tsx'
import Password from './Password.tsx'
import Notice from './Notice.tsx'
import Report from './Report.tsx'
import Result, { type Item } from './Result.tsx'
import { buildReport, defaultYear, MARKET, overlap, splitMarkets, YEAR, yearsOf } from './report.ts'
import { type Net, Offline } from './Safe.tsx'
import Save, { Resume, Stored } from './Save.tsx'
import { getSaved, onSaved, save, useLeaveWarning } from './storage.ts'
import { type Currency, NO_READER, type Trade } from './schema.ts'
import type { Links, Tickers } from './stock.ts'
import { Highlight, Metal } from './Cards.tsx'
import { still } from './metal.ts'
import { Logos } from './Logo.tsx'
import Totals from './Totals.tsx'
import { buildTotals, loose } from './totals.ts'
import { loadLogos } from './pack.ts'
import { track } from './track.ts'
import './night.css'
import type { WorkerRequest, WorkerResponse } from './worker.ts'
import SafeLine from './SafeLine.tsx'
import Missing, { type Unread } from './Missing.tsx'
import { focusTitle } from './title.ts'

// 페이지는 주소의 #만 바꿔 나눈다. 문서를 새로 불러오면 메모리에만 있는 파일이 사라진다.
const onHash = (cb: () => void) => {
  addEventListener('hashchange', cb)
  return () => removeEventListener('hashchange', cb)
}

const onNet = (cb: () => void) => {
  addEventListener('online', cb)
  addEventListener('offline', cb)
  return () => {
    removeEventListener('online', cb)
    removeEventListener('offline', cb)
  }
}

const PRESS = 250 // 누른 물결이 보인 뒤에 결과 화면으로 넘어간다(ms)

// 통째로 읽지 못한 파일. 읽는 중이거나 잠긴 파일은 따로 다룬다
const unreadable = (it: Item) => !!it.result && it.result.kind !== 'need-password' && !it.parsed?.trades.length

function unread({ name, result, parsed, crash }: Item): Unread {
  if (result?.kind === 'error')
    return result.message === NO_READER
      ? { name, why: '파일을 읽는 프로그램을 받지 못했어요.', todo: '인터넷을 켜고 이 파일을 다시 넣어 주세요.' }
      : { name, why: '파일을 열지 못했어요.', todo: '거래내역서 PDF를 다시 받아 넣어 주세요.' }
  if (crash) return { name, why: '거래를 읽다가 문제가 생겼어요.', todo: '파일 화면에서 오류를 제보해 주세요.' }
  if (!parsed) return { name, why: '아직 읽을 수 없는 양식이에요.', todo: '지원하는 증권사의 거래내역서를 넣어 주세요.' }
  return { name, why: '읽은 거래가 없어요.', todo: '조회 기간을 확인하고 다시 받아 주세요.' }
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
  const page = useSyncExternalStore(onHash, () => location.hash, () => '')
  const worker = useRef<Worker | null>(null)
  const [first] = useState(seed) // 개발 화면의 ?mock=케이스. 배포에서는 빈 목록
  const nextId = useRef(first.length)
  const password = useRef('')
  const [items, setItems] = useState<Item[]>(first)
  const [tried, setTried] = useState(false)
  const [dragging, setDragging] = useState(false)
  // 지금 읽는 파일의 id. 있는 동안 기다리는 화면을 보여 준다
  const [batch, setBatch] = useState<number[] | null>(null)
  const [alerts, setAlerts] = useState<number[]>([]) // 통째로 못 읽어 알림 창으로 보여 줄 파일의 id
  const [picked, setPicked] = useState<Currency>()
  const [pickedYear, setPickedYear] = useState<number>()
  const online = useSyncExternalStore(onNet, () => navigator.onLine, () => true)
  const [prep, setPrep] = useState<Net['prep']>('idle')
  const saved = useSyncExternalStore(onSaved, getSaved, () => null) // 이 기기에 저장한 결산
  const [resumed, setResumed] = useState(false) // ‘이어 보기’를 눌렀다
  const [revealed, setRevealed] = useState(false) // 결과를 처음 여는 화면을 이미 봤다
  const [kept, setKept] = useState<{ at: string; files: Trade[][]; links: Links; year: number }>() // 이 화면에서 마지막으로 저장한 것
  // 파일을 넣기 전에는 소개 페이지고, 거기서 시작하기를 누르면 파일 넣는 화면(#start)이다
  const empty = items.length === 0
  const landing = empty && page !== '#start'
  // 저장한 결산을 보는 중. 보기만 한다: 계좌를 지우고 저장해서 파일을 더하면 겹친 거래를 가려낼 수 없다
  const past = empty && resumed && saved && saved !== 'broken' && (page === '#story' || page === '#report') ? saved : null
  const loading = batch !== null
  const opened = useRef(false)
  // 종목 기준표(1MB). 첫 파일이 들어오거나 미리 받을 때 받고, 받을 때까지 결산을 만들지 않는다.
  // 못 받으면 빈 표로 결산을 만든다. 이때는 이름이 같은 종목만 합친다.
  const [tickers, setTickers] = useState<Tickers>()
  const asked = useRef<Promise<boolean> | null>(null)
  // 사용자가 직접 이은 종목. 결산을 저장할 때 함께 저장한다.
  const [links, setLinks] = useState<Links>({})
  const loadTickers = useCallback(
    () =>
      (asked.current ??= import('./tickers.ts').then(
        (m) => {
          setTickers(m.TICKERS)
          return true
        },
        () => {
          asked.current = null // 다음에 다시 받는다
          setTickers((t) => t ?? {})
          return false
        },
      )),
    [],
  )
  useEffect(() => {
    if (!empty || past) void loadTickers()
  }, [empty, past, loadTickers])
  useEffect(() => {
    // 첫 화면은 이 코드보다 먼저 보인다. 그사이 내려 읽던 자리를 옮기지 않는다
    const first = !opened.current
    opened.current = true
    if (first && landing) return
    scrollTo({ top: 0, behavior: 'instant' })
  }, [page, landing, loading])

  const reader = useCallback(() => {
    if (!worker.current) {
      // 첫 파일이 들어올 때 Worker(와 10MB WASM)를 올린다.
      const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
      worker.current = w
      // 파싱은 가벼워서 메인 스레드에서 응답을 받을 때 한 번만 한다.
      w.onmessage = (e: MessageEvent<WorkerResponse>) => {
        const r = e.data
        // 한 번 실패한 import는 같은 Worker에서 다시 받지 않는다. 버리고 다음 파일에서 새로 올린다
        if (r.kind === 'error' && r.message === NO_READER && worker.current === w) worker.current = null
        if (r.kind === 'ready' || r.id === -1) return
        setItems((prev) =>
          prev.map((it) =>
            it.id === r.id
              ? {
                  ...it,
                  // 원본 바이트는 비밀번호를 다시 넣을 때만 쓴다. 그 밖의 결과면 놓아 준다.
                  bytes: r.kind === 'need-password' ? it.bytes : new Uint8Array(),
                  result: r,
                  ...(r.kind === 'pdf' ? readPages(r.pages, it.name) : { parsed: null }),
                }
              : it,
          ),
        )
      }
      // Worker를 못 올리면 응답이 영영 오지 않으므로 기다리던 파일을 오류로 바꾼다.
      w.onerror = () => {
        if (worker.current === w) worker.current = null
        setItems((prev) =>
          prev.map((it) =>
            it.result ? it : { ...it, result: { id: it.id, kind: 'error', message: NO_READER } },
          ),
        )
      }
    }
    return worker.current
  }, [])

  function post(item: Item) {
    const req: WorkerRequest = { id: item.id, bytes: item.bytes, password: password.current || undefined }
    reader().postMessage(req)
  }

  // 인터넷을 꺼도 읽을 수 있게 글꼴과 읽는 프로그램, 종목 기준표, 로고를 미리 받는다.
  const prepare = useCallback(async () => {
    setPrep('loading')
    await Promise.allSettled([...document.fonts].map((f) => f.load()))
    const w = reader()
    const table = loadTickers()
    void loadLogos() // 로고는 꾸밈이라 기다리지 않는다. 못 받아도 결산은 나온다
    // 파일 id와 겹치지 않게 -1로 묻는다
    const read = await new Promise<boolean>((done) => {
      const on = (e: MessageEvent<WorkerResponse>) => {
        if (e.data.id !== -1) return
        w.removeEventListener('message', on)
        done(e.data.kind === 'ready')
      }
      w.addEventListener('message', on)
      w.addEventListener('error', () => done(false), { once: true })
      w.postMessage({ id: -1 } satisfies WorkerRequest)
    })
    const ok = (await table) && read
    if (worker.current !== w && worker.current) return // 그사이 파일을 모두 빼고 새로 받는 중이다
    setPrep(ok ? 'ready' : 'fail')
    if (!ok) worker.current = null // 다음에는 새 Worker로 다시 받는다
  }, [reader, loadTickers])
  // 받다가 끊겼으면 다시 연결됐을 때 이어서 받는다
  useEffect(() => {
    const again = () => setPrep((p) => (p === 'fail' ? 'idle' : p))
    addEventListener('online', again)
    return () => removeEventListener('online', again)
  }, [])
  const net: Net = { online, prep, prepare }

  async function add(files: File[]) {
    setTried(false)
    if (files.length) {
      if (resumed) setPickedYear(undefined) // 저장한 결산에서 고른 해는 가져오지 않는다
      setResumed(false)
      setRevealed(false) // 결과가 달라지니 다시 처음 여는 것이다
    }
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

  // 넣은 파일만 비운다. 저장한 결산은 따로 지운다 (Save.tsx).
  // JS는 메모리를 0으로 덮을 수 없다. Worker 종료와 참조 해제까지만 한다 (계획서 v1.1 3장).
  function purge() {
    worker.current?.terminate()
    worker.current = null
    password.current = ''
    setItems([])
    setTried(false)
    setBatch(null)
    setAlerts([])
    setPicked(undefined)
    setPickedYear(undefined)
    setLinks({})
    setResumed(false)
    setRevealed(false)
    location.hash = ''
    setPrep('idle') // 읽는 프로그램도 함께 내려가 다시 받아야 한다
  }

  const lockedFiles = items.filter((it) => it.result?.kind === 'need-password').map((it) => it.name)
  const locked = lockedFiles.length > 0
  const failures = useMemo(() => items.filter((it) => alerts.includes(it.id)), [items, alerts])
  // 파기(setItems([]))하면 보고서도 함께 사라진다.
  const files = useMemo(() => past?.files ?? items.flatMap((it) => (it.parsed ? [it.parsed.trades] : [])), [past, items])
  const trades = useMemo(() => files.flat(), [files])
  // 결산하는 해. 고른 해가 없어지면(파일 빼기) 기본값으로 돌아간다. 저장한 결산은 저장할 때 보던 해로 연다
  const years = useMemo(() => yearsOf(files), [files])
  const fallback = useMemo(() => (past && years.includes(past.year) ? past.year : defaultYear(files)), [past, years, files])
  const year = pickedYear !== undefined && years.includes(pickedYear) ? pickedYear : (fallback ?? YEAR)
  // 해외와 국내를 모두 거래했으면 고른 쪽만 결산한다. 고른 쪽이 없어지면(파일 빼기) 남은 쪽을 보여 준다.
  const markets = useMemo(() => splitMarkets(files, year), [files, year])
  const market = markets.find((m) => m.currency === picked) ?? markets[0]
  const known = useMemo(() => tickers && { tickers, links: past?.links ?? links }, [tickers, past, links])
  const report = useMemo(() => (market && known ? buildReport(market.files, { year, ...known }) : null), [market, known, year])
  const totals = useMemo(() => buildTotals(market && known ? market.files : [], `${year}-01-01`, `${year}-12-31`, known), [market, known, year])
  const unsure = useMemo(() => loose(totals).length, [totals])
  const link = useCallback((from: string, to: string) => setLinks((prev) => ({ ...prev, [from]: to })), [])
  const unlink = useCallback((from: string) => setLinks((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => k !== from))), [])
  // 하나씩 넘겨 보는 결과 화면도 같은 보고서로 만든다.
  const funnel = useMemo(() => report && buildFunnel(report), [report])
  const ready = report !== null
  const pending = items.some((it) => !it.result) || (!empty && !tickers)
  // 거래처럼 여러 파일에 겹친 것은 한 번만 센다. 쪽 번호는 파일마다 달라서 원문 줄만 비교한다.
  const unparsed = useMemo(
    () => past?.unparsed ?? overlap(items.flatMap((it) => (it.parsed ? [it.parsed.unparsed] : [])), (u) => u.lines.join('\n')).kept.length,
    [past, items],
  )

  const unreads = useMemo(() => items.filter(unreadable), [items])

  // 저장한 뒤 파일을 더 넣거나 빼거나 종목을 이었으면 다시 저장하지 않은 것으로 본다
  const stored =
    !!saved && saved !== 'broken' && saved.at === kept?.at && kept.links === links && kept.files.length === files.length && kept.files.every((f, i) => f === files[i])
  // 해만 바꾸면 저장 버튼은 다시 보이지만(저장한 해가 다르다), 잃는 거래는 없어 나갈 때는 묻지 않는다
  const done = stored && kept?.year === year
  useLeaveWarning(ready && !past && !stored)
  function keep() {
    const at = save(files, links, unparsed, year, unreads.length + lockedFiles.length)
    if (at) setKept({ at, files, links, year })
    return at !== null
  }
  const saver = ready && !past && !pending && <Save done={done} saved={saved} onSave={keep} />
  const resume = (
    <Resume
      saved={saved}
      onOpen={() => {
        setPickedYear(undefined)
        setPicked(undefined)
        setResumed(true)
      }}
    />
  )

  // 화면마다 제목을 바꾸고, 화면이 바뀌면 h1로 초점을 옮긴다 (처음 열 때는 빼고)
  const reveal = page === '#story' && !!report && !past && !revealed
  const screen = loading
    ? 'loading'
    : reveal
      ? 'reveal'
      : page === '#story' && funnel
        ? 'story'
        : page === '#report' || page === '#story'
          ? ready
            ? 'report'
            : 'none'
          : landing
            ? 'landing'
            : 'files'
  const waiting = !loading && (items.some((it) => !it.result) || ((!empty || !!past) && !tickers))
  const home = useRef('')
  useEffect(() => {
    home.current ||= document.title
    const name = {
      loading: '파일을 읽고 있어요',
      reveal: `${year}년 결과`,
      story: `${year}년 결과 하나씩 보기`,
      report: `${year}년 결산 리포트`,
      none: '결산 리포트',
      files: '파일 넣기',
      landing: '',
    }[screen]
    document.title = name ? `${name} · 스노우볼` : home.current
  }, [screen, year])
  const shown = useRef<string>(undefined)
  useEffect(() => {
    if (waiting) return
    const was = shown.current
    shown.current = screen
    if (was !== undefined && was !== screen) focusTitle()
  }, [screen, waiting])

  // 어느 단계까지 갔는지만 센다. 무엇을 보내는지는 track.ts에 있다
  const failed = items.some((it) => it.result && it.result.kind !== 'need-password' && !it.parsed)
  useEffect(() => {
    if (past) return // 저장한 결산을 다시 보는 것은 세지 않는다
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
  }, [past, landing, empty, locked, failed, ready, pending, loading, page])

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

  const switcher = (
    <>
      {years.length > 1 && (
        <div className="markets" role="group" aria-label="결산할 해">
          {years.map((y) => (
            <button key={y} type="button" aria-pressed={y === year} onClick={() => setPickedYear(y)}>
              {y}년
            </button>
          ))}
        </div>
      )}
      {markets.length > 1 && (
        <div className="markets" role="group" aria-label="결산할 시장">
          {markets.map((m) => (
            <button key={m.currency} type="button" aria-pressed={m === market} onClick={() => setPicked(m.currency)}>
              {MARKET[m.currency]}
            </button>
          ))}
        </div>
      )}
    </>
  )

  const missing = report && (
    <Missing
      locked={lockedFiles}
      unread={unreads.filter((it) => !it.parsed?.unparsed.length).map(unread)} // 거래를 읽지 못한 것은 아래에서 건수로 센다
      lost={past?.missing ?? 0}
      unparsed={unparsed}
      fails={report.coverage.fails}
      excluded={report.coverage.excluded}
      unchecked={report.coverage.unchecked}
      past={!!past}
    />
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
  // 결과 리포트: 핵심 카드 → 하나씩 본 결과를 모은 카드 → 세부 분석(접어 둔다)
  const sheet = report && (
    <Logos key={market.currency} trades={trades}>
      {/* 산 기록이 없어 익절·손절을 하나도 나누지 못했을 때 */}
      {!report.metrics.wins && !report.metrics.cuts && report.metrics.unpriced > 0 && (
        <p className="hint">
          산 기록이 없는 매도 {report.metrics.unpriced}건 · <a href={past ? '#start' : '#'}>산 해의 내역서를 추가해 보세요</a>
        </p>
      )}
      <Highlight report={report} />
      <a href="#story" role="button" className="secondary replay" onClick={() => setRevealed(true)}>
        하나씩 다시 보기
      </a>
      {past ? <Stored saved={saved} /> : saver}
      <Recap steps={funnel!} year={year} label={`${year}년 ${MARKET[market.currency]}`} />
      <details className="deep">
        <summary>
          세부 분석
          {/* 직접 확인할 종목이 있으면 접혀 있어도 알 수 있게 */}
          {!past && unsure > 0 && <small>확인할 종목 {unsure}개</small>}
        </summary>
        {jump}
        <Report report={report} unparsed={unparsed} />
        {totals.stocks.length > 0 && <Totals totals={totals} year={year} edit={past ? undefined : { onLink: link, onUnlink: unlink }} />}
      </details>
      <Notice items={items} />
    </Logos>
  )

  // 다 읽었다. 통째로 못 읽은 파일은 알림 창에 모아 한 번만 알린다
  function finish() {
    const bad = items.filter((it) => batch?.includes(it.id) && isBlocking(it)).map((it) => it.id)
    setAlerts((prev) => [...prev, ...bad])
    setBatch(null)
  }

  if (batch) {
    const read = items.filter((it) => batch.includes(it.id)).reduce((n, it) => n + (it.parsed?.trades.length ?? 0), 0)
    return (
      <Loading year={year} pending={pending} ok={ready && !locked && read > 0} trades={read} onDone={finish} onPurge={purge} />
    )
  }

  // 결과를 처음 열 때 한 번만 잠시 뜸을 들인다. 저장한 결산을 다시 볼 때는 바로 연다
  if (reveal && report)
    return <Reveal year={year} buys={report.metrics.buys} sells={report.metrics.sells} onDone={() => setRevealed(true)} />

  // 결과는 하나씩 넘겨 보는 화면(#story)에서 시작해 결과 리포트(#report)로 끝난다
  if (page === '#story' && funnel)
    return (
      <Logos trades={trades}>
        <Funnel
          key={`${year}-${market.currency}`}
          of={`${year}-${market.currency}`}
          steps={funnel}
          switcher={switcher}
          head={missing}
          back={past ? '← 처음으로' : '← 파일 넣기'}
        />
      </Logos>
    )

  // 저장한 결산은 종목 기준표를 받을 때까지 잠깐 기다린다
  if (past && !tickers)
    return (
      <main className="container night">
        <h1 className="unseen">저장한 결산</h1>
        <p role="status">저장한 결산을 열고 있어요.</p>
      </main>
    )

  if (page === '#report' || page === '#story')
    return (
      <main className="container night">
        <nav>
          <a href="#">{past ? '← 처음으로' : '← 파일 넣기'}</a>
          <Method />
        </nav>
        {ready && <h1 className="unseen">{year}년 결산 리포트</h1>}
        {!ready && (
          <article className="none">
            {/* 저장한 결산이 있으면 먼저 알린다. 같이 쓰는 기기일 수 있어 바로 열지는 않는다 */}
            {empty && resume}
            <h1>아직 볼 보고서가 없어요</h1>
            <p>거래내역서를 먼저 넣어 주세요. 직접 저장하지 않은 결산은 새로고침하면 사라져요.</p>
            {!empty && <Stored saved={saved} />}
            <a href="#start" role="button" className="cta">
              파일 넣으러 가기
            </a>
          </article>
        )}
        {switcher}
        {missing}
        {sheet}
      </main>
    )

  // 거래를 읽은 증권사와 그 파일 수. 겹친 거래가 있을 수 있어 거래 수 대신 파일 수를 센다
  const added = new Map<Trade['broker'], number>()
  for (const [t] of files) if (t) added.set(t.broker, (added.get(t.broker) ?? 0) + 1)

  // 문제가 있는 파일이 있으면 목록을 제목 바로 아래로 올리고, 문제 있는 파일을 먼저 보여 준다
  const bad = unreads
  const trouble = locked || bad.length > 0
  const troubled = (it: Item) => unreadable(it) || it.result?.kind === 'need-password'
  const list = (trouble ? [...items.filter(troubled), ...items.filter((it) => !troubled(it))] : items).map((it) => (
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
      {it.result && <Result item={it} year={year} />}
    </article>
  ))

  if (landing) return <Landing dragging={dragging} net={net} resume={resume} />

  return (
    <main className="container night">
      {empty && (
        <nav>
          <a href="#">← 처음으로</a>
        </nav>
      )}
      <header>
        <Metal shape={ready && !locked ? 'gold' : 'coin'} />
        <p className="name">스노우볼</p>
        <hgroup>
          <h1>
            {bad.length
              ? `파일 ${bad.length + lockedFiles.length}개를 읽지 못했어요`
              : locked
                ? '잠긴 파일이 있어요'
                : ready
                  ? `${year}년 결산이 준비됐어요`
                  : empty
                    ? '거래내역서를 넣어 주세요'
                    : '거래내역서를 더 넣어 주세요'}
          </h1>
        </hgroup>
        <p className="badge">
          <SafeLine />
        </p>
      </header>

      {locked && <Password files={lockedFiles} wrong={tried} onSubmit={retry} />}
      {trouble && list}

      <article className="put">
        {added.size > 0 && (
          <section className="added" aria-labelledby="added">
            <h2 id="added">추가한 증권사 {added.size}곳</h2>
            <ul>
              {[...added].map(([id, n]) => (
                <li key={id}>
                  <span className="check" aria-hidden="true">
                    ✓
                  </span>
                  <Broker id={id} />
                  <span className="muted">파일 {n}개</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {/* 결산이 준비됐으면 결과 보고서 보기가 먼저다 */}
        {ready && (
          <>
            {/* 스크롤해도 화면 아래에 떠 있다 */}
            <a
              href="#story"
              role="button"
              className="foil-button cta float"
              onClick={(e) => {
                if (still() || e.metaKey || e.ctrlKey) return
                e.preventDefault()
                setTimeout(() => (location.hash = '#story'), PRESS)
              }}
            >
              결과 보고서 보기
            </a>
            {saver}
          </>
        )}
        {empty && resume}
        {/* 저장 버튼이 아직 없을 때도 저장한 것은 지울 수 있게 */}
        {!empty && !saver && <Stored saved={saved} />}

        <label className="drop" data-dragging={dragging || undefined} data-more={!empty || undefined}>
          {picker}
          <strong>{dragging ? '여기에 놓으세요' : empty ? 'PDF 파일 고르기' : '거래내역서 추가하기'}</strong>
          <span className="muted">여러 증권사 파일을 한꺼번에 넣어도 돼요.</span>
        </label>
        {/* 더 넣을 때도 증권사 바로가기는 남긴다 */}
        <Shortcuts more={!empty} />
        <Unsupported />

        {!empty && (
          <button type="button" className="secondary" onClick={purge}>
            넣은 파일 모두 빼기
          </button>
        )}
      </article>

      {!trouble && list}
      {/* 비밀번호 창과 겹치지 않게 잠긴 파일을 먼저 푼다 */}
      {failures.length > 0 && !locked && <Bug items={failures} attach onClose={() => setAlerts([])} />}

      {empty && <Offline {...net} />}

      {/* 파일이 없을 때는 펼쳐 두고, 넣은 뒤에는 접는다 */}
      <details key={String(empty)} className="guide-box" open={empty}>
        <summary>{empty ? '증권사별로 이렇게 받아요' : '다른 증권사 거래내역서 받는 법'}</summary>
        <Guide />
      </details>
      <Notice items={items} />
    </main>
  )
}
