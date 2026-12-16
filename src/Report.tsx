import { type CSSProperties, useState } from 'react'
import Chart, { type Point, Spark } from './Chart.tsx'
import { DASH, money, tone } from './format.ts'
import Method from './Method.tsx'
import { type Close, type OpenLot, type Perf, type Report as R, RULES, SCALES, typeName } from './report.ts'
import Slot from './Slot.tsx'
import Title from './Title.tsx'

const days = (n?: number) => (n === undefined ? DASH : `${Math.round(n)}일`)
const ratio = (n?: number) => (n === undefined ? DASH : `${(n * 100).toFixed(1)}%`) // 0~1 비율
const signed = (n?: number) => (n === undefined ? DASH : `${n > 0 ? '+' : ''}${n.toFixed(1)}%`)

// 기억에 남는 거래 배지. records와 같은 순서
const BADGES = ['트로피', '비구름', '모래시계', '스톱워치', '새싹']

const REENTRIES = 3 // 발견 묶음에 "다 판 뒤 다시 산" 문장을 넣는 최소 횟수
const TOP = 10 // 종목이 이보다 많으면 앞(가장 많이 번)과 뒤(가장 많이 잃은) 절반씩만 먼저 보여 준다

const [p1, p2] = RULES.perMonth
const [d1, d2] = RULES.holdDays
// 이름만으로는 뜻을 알기 어려워 이름 아래에 한 문장을 붙인다. 이름이 될 수 있는 라벨만 둔다 (report.ts typeOf).
const MEANING: Record<string, string> = {
  느긋한: `한 달에 ${p1}번 이하로 가끔 매매해요`,
  꾸준한: `한 달에 ${p1}~${p2}번 정도 매매해요`,
  활발한: `한 달에 ${p2}번 넘게 자주 매매해요`,
  단기: `산 주식을 보통 ${d1}일 안에 팔아요`,
  장기: `산 주식을 보통 ${d2}일 넘게 들고 있어요`,
  모으는: '산 주식을 대부분 팔지 않고 모으고 있어요',
  '빠른 손절': '손실 난 주식을 수익 난 주식보다 빨리 정리해요',
  '느린 손절': '손실 난 주식을 수익 난 주식보다 오래 들고 있어요',
  '상승 매수': '오른 주식을 더 사는 편이에요',
  '하락 매수': '내린 주식을 더 사서 평균 단가를 낮추는 편이에요',
  집중: '몇 종목에 돈을 몰아서 사요',
}

function Head({ cols }: { cols: string[] }) {
  return (
    <thead>
      <tr>
        {cols.map((h) => (
          <th key={h} scope="col">
            {h}
          </th>
        ))}
      </tr>
    </thead>
  )
}

function PerfTable({ head, rows }: { head: string; rows: [string, number, Perf][] }) {
  return (
    <table>
      <Head cols={[head, '판 횟수', '이긴 비율', '수익률']} />
      <tbody>
        {rows.map(([label, n, p]) => (
          <tr key={label}>
            <th scope="row">{label}</th>
            <td>{n}건</td>
            <td>{ratio(p.winRate)}</td>
            <td className={tone(p.returnPct)}>{signed(p.returnPct)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

// 수익률이 가장 높은 행을 한 문장으로 짚는다. 비교할 행이 둘 미만이면 말하지 않는다.
const canBest = (rows: [string, number, Perf][]) => rows.filter(([, , p]) => p.returnPct !== undefined).length >= 2
function Best({ rows, say, as: Tag = 'p' }: { rows: [string, number, Perf][]; say: (label: string) => string; as?: 'p' | 'li' }) {
  if (!canBest(rows)) return null
  const ok = rows.filter(([, , p]) => p.returnPct !== undefined)
  const [label, , p] = ok.reduce((a, b) => (b[2].returnPct! > a[2].returnPct! ? b : a))
  return (
    <Tag>
      {say(label)} 수익률이 {ok.length > 2 ? '가장' : '더'} 좋았어요 (<span className={tone(p.returnPct)}>{signed(p.returnPct)}</span>).
    </Tag>
  )
}

export default function Report({ report, unparsed }: { report: R; unparsed: number }) {
  const { coverage: c, metrics: x, axes, type } = report
  const meaning = type ? MEANING[type.label!] : `사고판 횟수가 ${RULES.minDeals}번 이상이면 알려 드려요`
  const max = Math.max(1, ...x.byMonth.map((b) => b.buys + b.sells))
  const priced = x.cuts + x.wins + x.flats
  const foreign = x.realized.some((r) => r.currency !== 'KRW')
  const cost = x.realized.reduce((a, r) => a + r.cost, 0)

  // 차트 위에 포인터를 올리면 그 날짜의 누적 금액을 큰 숫자 자리에 보여 준다
  const [hover, setHover] = useState<Point & { currency: string }>()
  const winRate = x.wins + x.cuts ? x.wins / (x.wins + x.cuts) : undefined
  const one = x.realized.length === 1 ? x.realized[0] : undefined

  const results: [string, string, string | undefined][] = [
    // 원화 환산은 올린 거래에 환율이 모두 적혀 있을 때만 보조로 보여 준다.
    ...(foreign && x.realizedKrw
      ? ([
          ['원화로 바꾸면 번 돈', money(x.realizedKrw.pnl, 'KRW', true), tone(x.realizedKrw.pnl)],
          ['그중 환율 덕분에 번 돈 (원화)', money(x.realizedKrw.fx, 'KRW', true), tone(x.realizedKrw.fx)],
        ] as [string, string, string | undefined][])
      : []),
    ['평균 수익 (수익 낸 매도)', signed(x.avgWinPct), tone(x.avgWinPct)],
    ['평균 손실 (손실 낸 매도)', signed(x.avgCutPct), tone(x.avgCutPct)],
    ...x.fees.map((f): [string, string, string | undefined] => [
      `낸 수수료 · 세금 (${f.currency})`,
      `${money(f.fee, f.currency)} · ${money(f.tax, f.currency)}`,
      undefined,
    ]),
    ...x.dividends.map((d): [string, string, string | undefined] => [`받은 배당금 (${d.currency})`, money(d.net, d.currency), undefined]),
    // 통화가 섞이면 통화 구분 없이 더한 금액·비중은 뺀다 (x.mixed).
    ...(x.mixed ? [] : ([['거래 금액 중 비용', `${(x.feeRatio * 100).toFixed(2)}%`, undefined]] as [string, string, undefined][])),
    ...(x.buyFx !== undefined
      ? ([['살 때 · 팔 때 평균 환율', `${x.buyFx.toFixed(1)}원 · ${x.sellFx ? `${x.sellFx.toFixed(1)}원` : DASH}`, undefined]] as [
          string,
          string,
          string | undefined,
        ][])
      : []),
  ]

  // 종목 줄을 누르면 매도 내역이 펼쳐진다
  const [open, setOpen] = useState<string>()
  const [allStocks, setAllStocks] = useState(false)

  const many = x.byStock.length > TOP
  const stockRow = (s: R['metrics']['byStock'][number], i: number) => {
    const k = s.name + s.currency
    const expanded = open === k
    return (
      <li key={k}>
        <button type="button" aria-expanded={expanded} aria-controls={`sells-${i}`} onClick={() => setOpen(expanded ? undefined : k)}>
          <span>
            <strong>{s.name}</strong>
            <small>
              판 {s.sells.length}건 · 수익률 {signed(s.cost ? (s.pnl / s.cost) * 100 : undefined)}
            </small>
          </span>
          {s.sells.length >= 2 ? <Spark pnls={s.sells.map((v) => v.pnl)} /> : <span />}
          <span className={`pill ${tone(s.pnl) ?? ''}`}>{money(s.pnl, s.currency, true)}</span>
        </button>
        {expanded && (
          <table id={`sells-${i}`}>
            <Head cols={['매도일', '수익률', '번 돈']} />
            <tbody>
              {s.sells.map((v, i) => (
                <tr key={i}>
                  <th scope="row">{v.date}</th>
                  <td className={tone(v.returnPct)}>{signed(v.returnPct)}</td>
                  <td className={tone(v.pnl)}>{money(v.pnl, s.currency, true)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </li>
    )
  }

  const holdRows: [string, number, Perf][] = [`${d1}일 이내`, `${d1 + 1}~${d2}일`, `${d2}일 넘게`].map((l, i) => [
    l,
    x.holdBuckets[i],
    x.byHold[i],
  ])
  const sizeRows: [string, number, Perf][] | undefined = x.bySize && [
    ['많이 산 거래 (상위 1/3)', x.bySize[0].closes, x.bySize[0]],
    ['적게 산 거래 (나머지)', x.bySize[1].closes, x.bySize[1]],
  ]

  // 고르는 기준은 수익률이다. 번 돈을 옆에 적어 작은 거래인지 보이게 한다 (번 돈으로 고르면 통화가 다른 금액을 견주게 된다).
  const pnlOf = (r?: Close) => (r ? `${signed(r.returnPct)} · ${money(r.sell.netAmount - r.cost!, r.sell.currency, true)}` : DASH)
  const records: [string, Close | OpenLot | undefined, string, string?][] = [
    ['수익률이 가장 높았던 매도', x.best, pnlOf(x.best), tone(x.best?.returnPct)],
    ['수익률이 가장 낮았던 매도', x.worst, pnlOf(x.worst), tone(x.worst?.returnPct)],
    ['가장 오래 들고 있다 판 주식', x.longest, days(x.longest?.holdDays)],
    ['가장 빨리 판 주식', x.shortest, days(x.shortest?.holdDays)],
    ['가장 오래 들고 있는 주식', x.oldestOpen, days(x.oldestOpen?.heldDays)],
  ]
  const trade = (r?: Close | OpenLot) => (r ? ('sell' in r ? r.sell : r.buy) : undefined)

  const numbers: [string, string][] = [
    ['수익 · 손실 · 본전 매도', `${x.wins}건 · ${x.cuts}건 · ${x.flats}건 (±${RULES.flatPct}% 이내는 본전)`],
    ['손실 매도 보유 기간 ÷ 수익 매도 보유 기간', x.waitRatio === undefined ? DASH : x.waitRatio === Infinity ? '수익 매도는 모두 당일' : `${x.waitRatio.toFixed(2)}배`],
    ['추가로 살 때 평균 단가보다 싸게 산 비율', ratio(x.addDownRatio)],
    [
      '다 판 뒤 다시 산 횟수',
      x.reentries ? `${x.reentries}회 · 보통 ${days(x.reentryGap)} 뒤 · 판 값보다 ${signed(x.reentryDiffPct)}에 다시 삼` : '0회',
    ],
    ...(x.mixed ? [] : ([['산 금액 중 아직 들고 있는 비율', ratio(x.heldRatio)]] as [string, string][])),
    ['아직 들고 있는 주식의 보통 보유 기간', days(x.openMedian)],
    ...(x.mixed ? [] : ([['상위 3종목에 쓴 돈의 비중', ratio(x.top3Share)]] as [string, string][])),
  ]

  // 무엇을 샀나: [항목, 값, 그 아래 적을 종목 이름]. 매수가 없으면 비중 줄은 뺀다.
  const bought: [string, string, string[]?][] = [
    ...(x.buys && !x.mixed
      ? ([
          ['산 돈 중 ETF 비중', ratio(x.etf.share), x.etf.names],
          ['산 돈 중 2배 · 3배 레버리지 비중', `2배 ${ratio(x.leverage.x2)} · 3배 ${ratio(x.leverage.x3)}`, x.leverage.names],
        ] as [string, string, string[]][])
      : []),
    ...(x.avgBuy !== undefined && !x.mixed ? ([['한 번 살 때 평균 금액', money(x.avgBuy, x.currency)]] as [string, string][]) : []),
  ]
  const levRows: [string, number, Perf][] | undefined = x.byLeverage && [
    ['레버리지 상품', x.byLeverage[0].closes, x.byLeverage[0]],
    ['그 밖의 종목', x.byLeverage[1].closes, x.byLeverage[1]],
  ]

  const label = c.year ? `${c.year}년` : '그동안'
  const holdSay = (l: string) => `${l} 들고 있다 팔았을 때`
  // 발견 묶음: 조건을 만족하는 문장을 앞에서부터 세 줄까지
  const enough = x.wins >= RULES.minEach && x.cuts >= RULES.minEach
  const findings = [
    enough && (
      <li key="win">
        {x.wins + x.cuts}번 중 {x.wins}번 이겼어요. 이길 때 평균 <span className={tone(x.avgWinPct)}>{signed(x.avgWinPct)}</span>, 질 때 평균{' '}
        <span className={tone(x.avgCutPct)}>{signed(x.avgCutPct)}</span>였어요.
      </li>
    ),
    enough && x.waitRatio !== undefined && x.waitRatio > RULES.wait[1] && (
      <li key="wait">
        {x.waitRatio === Infinity
          ? '수익 난 주식은 모두 산 날 팔았고, 손실 난 주식은 더 오래 들고 있었어요.'
          : `손실 난 주식을 수익 난 주식보다 ${x.waitRatio.toFixed(1)}배 오래 들고 있었어요.`}
      </li>
    ),
    x.reentries >= REENTRIES && (
      <li key="re">
        다 판 뒤 {x.reentries}번 다시 샀고, 판 값보다 평균 {signed(x.reentryDiffPct)}에 샀어요.
      </li>
    ),
    x.byLeverage?.every((p) => p.returnPct !== undefined) && (
      <li key="lev">
        레버리지 상품 수익률 <span className={tone(x.byLeverage[0].returnPct)}>{signed(x.byLeverage[0].returnPct)}</span>, 그 밖의 종목{' '}
        <span className={tone(x.byLeverage[1].returnPct)}>{signed(x.byLeverage[1].returnPct)}</span>
      </li>
    ),
    canBest(holdRows) && <Best key="hold" rows={holdRows} say={holdSay} as="li" />,
  ]
    .filter(Boolean)
    .slice(0, 3)
  const tiles: [string, string][] = [
    ['거래한 날', `${x.tradingDays}일`],
    ['한 달 매매', `${x.perMonth.toFixed(1)}회`],
    ['가장 바빴던 달', x.busiest ? `${Number(x.busiest.month.slice(5))}월` : DASH],
  ]

  // 요약 카드. 자세한 내용은 아래 카드들이 맡고 여기는 한 화면에 들어올 만큼만 둔다.
  const keys: [string, string][] = [
    ['이긴 비율', ratio(winRate)],
    ['보통 보유', days(x.holdMedian)],
    ['산 · 판 횟수', `${x.buys} · ${x.sells}번`],
  ]
  // 통화가 다르면 번 돈을 견줄 수 없어 종목 줄을 뺀다. byStock은 번 돈이 큰 순서다.
  const top = one && x.byStock[0]
  const low = one && x.byStock.at(-1)
  const lines: [string, string, string, string?][] = [
    ...(top && top.pnl > 0 ? ([['가장 많이 번 종목', top.name, money(top.pnl, top.currency, true), 'up']] as [string, string, string, string][]) : []),
    ...(low && low.pnl < 0 ? ([['가장 많이 잃은 종목', low.name, money(low.pnl, low.currency, true), 'down']] as [string, string, string, string][]) : []),
    ['투자 성향', typeName(type), meaning, 'muted'],
  ]

  return (
    <article className="report">
      {/* 첫 카드: 여기만 봐도 한 해를 알 수 있게 핵심 숫자와 분석을 모은다 */}
      <section className="summary">
        <Title as="h2" ask="올해 내 계좌, 한 번에 요약해 줘" say={`${label} 투자를 한 장으로 정리했어요.`} mood={one && one.pnl < 0 ? 'cry' : 'happy'}>
          {label} 투자 한눈에 보기
        </Title>
        <p className="muted">
          {c.from} ~ {c.to} · 계좌 {c.accounts}개 · 거래 {c.trades}건
        </p>
        <p className="label">판 주식으로 번 돈</p>
        <p className="big">
          {x.realized.length
            ? x.realized.map((r) => (
                <span key={r.currency} className={tone(r.pnl)}>
                  {money(r.pnl, r.currency, true)} <small>{signed(r.cost ? (r.pnl / r.cost) * 100 : undefined)}</small>
                </span>
              ))
            : DASH}
        </p>
        {/* 환율 때문에 달러로는 벌고 원화로는 잃을 수 있다 */}
        {foreign && x.realizedKrw && (
          <p>
            원화로 바꾸면 <span className={tone(x.realizedKrw.pnl)}>{money(x.realizedKrw.pnl, 'KRW', true)}</span>
          </p>
        )}
        {priced < c.sells && (
          <p className="muted">{priced ? `판 거래 ${c.sells}건 중 산 값을 아는 ${priced}건만 계산했어요.` : '산 값을 아는 매도가 없어요.'}</p>
        )}
        <dl className="keys">
          {keys.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        <dl className="lines">
          {lines.map(([k, name, v, t]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>
                <strong>{name}</strong> <span className={t}>{v}</span>
              </dd>
            </div>
          ))}
        </dl>
        {findings.length > 0 && <ul className="findings">{findings}</ul>}
        <Slot label="공유 카드 저장 버튼" width="12rem" ratio="4" />
      </section>

      {/* 숫자 하나가 주인공: 실현손익을 가장 크게 */}
      <section className="hero" id="money" tabIndex={-1}>
        <Title
          ask="번 돈은 어떻게 쌓였어?"
          say={priced >= 2 ? '판 날마다 번 돈을 더해 봤어요. 선을 짚으면 그날까지의 금액이 보여요.' : '판 주식으로 번 돈이에요.'}
        >
          {label} 판 주식으로 번 돈
        </Title>
        {/* 가리킨 통화의 숫자만 바꾼다. 줄 수가 그대로라 차트가 움직이지 않는다 */}
        <p className="big">
          {x.realized.length
            ? x.realized.map((r) => {
                const pnl = hover?.currency === r.currency ? hover.pnl : r.pnl
                return (
                  <span key={r.currency} className={tone(pnl)}>
                    {money(pnl, r.currency, true)}
                  </span>
                )
              })
            : DASH}
        </p>
        <p className={one && !hover ? tone(one.pnl) : 'muted'}>
          {hover
            ? `${hover.date}까지 누적`
            : one
              ? `원금 대비 ${signed(cost ? (one.pnl / cost) * 100 : undefined)}`
              : x.realized.length
                ? '통화별 합계'
                : '원가를 아는 매도가 없어요'}
        </p>
        {priced > 0 && priced < c.sells && (
          <p className="muted">
            판 거래 {c.sells}건 중 {priced}건만 반영했어요.
          </p>
        )}
        {priced >= 2 ? (
          x.curves.map((cv) => (
            <figure key={cv.currency}>
              {x.curves.length > 1 && <figcaption className="muted">{cv.currency}</figcaption>}
              <Chart
                from={c.from}
                points={cv.points}
                currency={cv.currency}
                onHover={(p) => setHover(p && { ...p, currency: cv.currency })}
              />
              <figcaption className="ends muted">
                <span>{c.from}</span>
                <span>{c.to}</span>
              </figcaption>
            </figure>
          ))
        ) : (
          <p className="muted">원가를 아는 매도가 2건 이상이면 손익이 쌓인 흐름을 그려요.</p>
        )}
      </section>

      {/* 공유하고 싶은 것: 나는 어떤 투자자인가 */}
      <section id="traits" tabIndex={-1}>
        <Title ask="나 어떤 투자자야?" say="사고파는 습관 다섯 가지로 봤어요." mood="star">
          나는 어떤 투자자일까?
        </Title>
        <p className="type-name">{typeName(type)}</p>
        <p>{meaning}</p>
        {type && <p className="muted">{type.sample}의 기록으로 정했어요</p>}
        <ul className="traits">
          {axes.map((a) => {
            const s = SCALES[a.axis]
            const edges = [0, ...s.ticks, 1]
            const k = s.zones.indexOf(a.label!)
            const at = (n: number) => ({ '--at': n }) as CSSProperties
            return (
              <li key={a.axis} data-type={a === type || undefined}>
                <div>
                  <strong>{a.axis}</strong>
                  {a === type && <span className="tag">이름에 쓰임</span>}
                  {/* 모으는: 눈금이 없어 라벨 옆에 근거를 적는다 */}
                  {(a.pos !== undefined || !a.label) && <small>{a.basis}</small>}
                </div>
                {a.pos === undefined ? (
                  <p>{a.label ? <><b>{a.label}</b> · {a.basis}</> : <b>아직 몰라요</b>}</p>
                ) : (
                  <>
                    <p className="unseen">
                      {a.label}, 내 값 {a.value}. 구간 {s.zones.join(', ')}, 경계 {s.cuts.join(', ')}
                    </p>
                    <div className="scale" aria-hidden style={{ '--pos': a.pos } as CSSProperties}>
                      <b>{a.value}</b>
                      <div className="bar">
                        <span style={{ '--from': edges[k], '--to': edges[k + 1] } as CSSProperties} />
                        {s.ticks.map((t) => (
                          <i key={t} style={at(t)} />
                        ))}
                        <span className="dot" />
                      </div>
                      <div className="marks">
                        {s.cuts.map((t, i) => (
                          <small key={t} style={at(s.ticks[i])}>
                            {t}
                          </small>
                        ))}
                        {s.zones.map((z, i) => (
                          <small key={z} className="zone" data-mine={i === k || undefined} style={at((edges[i] + edges[i + 1]) / 2)}>
                            {z}
                          </small>
                        ))}
                      </div>
                    </div>
                  </>
                )}
              </li>
            )
          })}
        </ul>
        <p className="muted">
          올린 거래내역서만 보고 정했어요. 아직 들고 있는 주식의 손익은 넣지 않았어요.
          <br />
          금융회사의 투자성향 진단이나 투자 권유가 아니에요.
        </p>
        <Method label="이 유형은 어떻게 정했나요?" at="투자자 유형은 이렇게 정해요" />
      </section>

      <Title ask="나 너무 자주 사고팔았나?" say="판단은 맡길게요. 숫자는 이래요." mood="oops" />
      <dl className="tiles">
        {tiles.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>

      {/* 번 돈의 근거: 어느 종목에서, 비용은 얼마 */}
      {x.byStock.length > 0 && (
        <section id="stocks" tabIndex={-1}>
          <Title ask="종목별로는 어땠어?" say="효자부터 아픈 손가락까지 줄 세워 봤어요.">
            종목별 손익
          </Title>
          {many && !allStocks ? (
            <>
              <ul className="stocks">{x.byStock.slice(0, TOP / 2).map(stockRow)}</ul>
              <button type="button" className="secondary more" aria-expanded={false} onClick={() => setAllStocks(true)}>
                {x.byStock.length}개 종목 모두 보기
              </button>
              <ul className="stocks">{x.byStock.slice(-TOP / 2).map((s, i) => stockRow(s, x.byStock.length - TOP / 2 + i))}</ul>
            </>
          ) : (
            <ul className="stocks">{x.byStock.map(stockRow)}</ul>
          )}
          {many && allStocks && (
            <button type="button" className="secondary more" aria-expanded onClick={() => setAllStocks(false)}>
              접기
            </button>
          )}
          <p className="muted">번 돈이 큰 순서예요. 산 값을 아는 매도만 셌어요. 종목을 누르면 매도 내역이 펼쳐져요.</p>
        </section>
      )}

      <section>
        <Title ask="수수료랑 세금도 떼였지?" say="네, 나간 돈까지 다 적었어요." mood="oops">
          수익과 비용 자세히
        </Title>
        <table>
          <tbody>
            {results.map(([k, v, t]) => (
              <tr key={k}>
                <th scope="row">{k}</th>
                <td className={t}>{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="muted">
          판 주식 중 산 값을 아는 {priced}건만 계산했어요. 아직 들고 있는 주식의 손익은 들어 있지 않아요.
        </p>
      </section>

      <section>
        <Title ask="기억에 남는 거래는?" say="올해의 장면만 골라 봤어요." mood="star">
          기억에 남는 거래
        </Title>
        <ul className="records">
          {records.map(([k, r, v, t], i) => (
            <li key={k}>
              <Slot label={BADGES[i]} width="2.5rem" />
              <small>{k}</small>
              <strong>{trade(r)?.name ?? DASH}</strong>
              <b className={t}>{r ? v : DASH}</b>
              <small className="muted">{trade(r)?.tradeDate ?? ''}</small>
            </li>
          ))}
        </ul>
      </section>

      {/* 한 해를 어떻게 보냈나 */}
      {x.byMonth.length > 1 && (
        <section>
          <Title ask="언제 제일 바빴어?" say={x.busiest ? `${Number(x.busiest.month.slice(5))}월에 제일 많이 사고팔았어요.` : '달마다 이만큼 사고팔았어요.'}>
            {label}의 리듬
          </Title>
          <p className="muted">달마다 사고판 횟수예요. 진한 칸이 판 횟수예요.</p>
          <ol className="months" style={{ gridTemplateColumns: `repeat(${x.byMonth.length}, minmax(1.25rem, 1fr))` }}>
            {x.byMonth.map((b) => (
              <li key={b.month} title={`${b.month} · 산 ${b.buys}번 · 판 ${b.sells}번`} data-busy={b.month === x.busiest?.month || undefined}>
                {b.month === x.busiest?.month && <b className="count">{b.buys + b.sells}</b>}
                <span className="col">
                  <span className="bar" style={{ height: `${((b.buys + b.sells) / max) * 100}%` }}>
                    <span style={{ height: `${b.buys + b.sells ? (b.sells / (b.buys + b.sells)) * 100 : 0}%` }} />
                  </span>
                </span>
                <small>{b.month.endsWith('-01') ? `${b.month.slice(2, 4)}.1` : Number(b.month.slice(5))}</small>
              </li>
            ))}
          </ol>
        </section>
      )}

      <section id="bought" tabIndex={-1}>
        <Title ask="나 뭐 샀어?" say="산 종목을 이렇게 나눠 봤어요.">
          무엇을 샀나
        </Title>
        {bought.length > 0 && (
          <table>
            <tbody>
              {bought.map(([k, v, names]) => (
                <tr key={k}>
                  <th scope="row">{k}</th>
                  <td>
                    {v}
                    {names && names.length > 0 && (
                      <>
                        <br />
                        <small className="muted">{names.join(', ')}</small>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {x.mostTraded.length > 1 && (
          <>
            <h4>가장 자주 사고판 종목</h4>
            <table>
              <Head cols={['종목', '매매 횟수', '거래 금액']} />
              <tbody>
                {x.mostTraded.map((s) => (
                  <tr key={s.name + s.currency}>
                    <th scope="row">{s.name}</th>
                    <td>{s.trades}번</td>
                    <td>{money(s.amount, s.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
        {levRows && (
          <>
            <h4>레버리지 상품 성과</h4>
            <PerfTable head="종목" rows={levRows} />
          </>
        )}
        <p className="muted">종목 이름으로 ETF와 레버리지 상품을 가려냈어요. 이름에 표시가 없는 상품은 빠져 있을 수 있어요.</p>
        {x.mixed && <p className="muted">원화와 달러 거래가 섞여 있어 금액을 합친 숫자는 뺐어요.</p>}
      </section>

      <Title ask="더 자세한 건 없어?" say="숫자 좋아하시는군요. 펼쳐 보세요." mood="star" />
      <details>
        <summary>더 자세한 숫자</summary>

        <table>
          <tbody>
            {numbers.map(([k, v]) => (
              <tr key={k}>
                <th scope="row">{k}</th>
                <td>{v}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <h4>얼마나 들고 있다 팔 때 잘 벌었나</h4>
        <PerfTable head="보유 기간" rows={holdRows} />
        <Best rows={holdRows} say={holdSay} />

        <h4>많이 산 거래 vs 적게 산 거래</h4>
        {sizeRows ? (
          <>
            <PerfTable head="산 금액" rows={sizeRows} />
            <Best rows={sizeRows} say={(l) => `${l.split(' (')[0]}의`} />
          </>
        ) : (
          <p className="muted">
            비교하려면 산 값을 아는 매도가 {RULES.minBets}건 이상 필요해요 (지금 {priced}건).
          </p>
        )}

        {x.byQuarter && (
          <>
            <h4>분기별 변화</h4>
            <div className="scroll">
              <table>
                <Head cols={['분기', '매매', '보통 보유 기간', '이긴 비율', '수익률']} />
                <tbody>
                  {x.byQuarter.map((q) => (
                    <tr key={q.quarter}>
                      <th scope="row">{q.quarter}</th>
                      <td>{q.trades}회</td>
                      <td>{days(q.holdMedian)}</td>
                      <td>{ratio(q.winRate)}</td>
                      <td className={tone(q.returnPct)}>{signed(q.returnPct)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        <h4>월별 매매</h4>
        <div className="scroll">
          <table>
            <Head cols={['달', '산 횟수', '판 횟수', '', ...(x.mixed ? [] : ['산 금액', '판 금액', '산 금액 − 판 금액'])]} />
            <tbody>
              {x.byMonth.map((b) => (
                <tr key={b.month}>
                  <th scope="row">{b.month}</th>
                  <td>{b.buys}</td>
                  <td>{b.sells}</td>
                  <td>
                    <meter min={0} max={max} value={b.buys + b.sells} aria-label={`${b.month} 매매 ${b.buys + b.sells}회`} />
                  </td>
                  {!x.mixed && (
                    <>
                      <td>{money(b.buy, x.currency)}</td>
                      <td>{money(b.sell, x.currency)}</td>
                      <td>{money(b.netBuy, x.currency)}</td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {x.curves.some((cv) => cv.points.length) && (
          <>
            <h4>누적 실현손익</h4>
            <div className="scroll">
              <table>
                <Head cols={['매도일', '누적 실현손익']} />
                <tbody>
                  {x.curves.flatMap((cv) =>
                    cv.points.map((p) => (
                      <tr key={cv.currency + p.date}>
                        <th scope="row">{p.date}</th>
                        <td className={tone(p.pnl)}>{money(p.pnl, cv.currency, true)}</td>
                      </tr>
                    )),
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}

        <h4>이 보고서가 본 데이터</h4>
        <p className="muted">
          계좌 {c.accounts}개 · 판 거래 {c.sells}건 중 {c.analyzed}건의 보유 기간을 계산했어요.
          {c.analyzed < c.sells && ` 나머지는 조회 기간 전에 산 주식이라 언제 샀는지 몰라요. ${c.year ? `${c.year - 1}년` : '이전 연도'} 내역서를 같이 올리면 더 정확해져요.`}
          {c.duplicates > 0 && ` 여러 파일에 겹친 거래 ${c.duplicates}건은 한 번만 셌어요.`}
          {unparsed > 0 && ` 읽지 못한 거래가 ${unparsed}건 있어요.`}
          {c.excluded.length > 0 && ` 분석에서 뺀 종목: ${c.excluded.map((e) => `${e.name} (${e.reason})`).join(', ')}.`}
          {' '}"보통"은 중앙값이에요 (큰 금액의 매도를 더 무겁게 셈).
        </p>
      </details>

      <Slot label="공유 카드 저장 버튼" width="12rem" ratio="4" />
    </article>
  )
}
