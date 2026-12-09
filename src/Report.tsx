import { type Close, type OpenLot, type Report as R, RULES } from './report.ts'

const DASH = '—'
const days = (n?: number) => (n === undefined ? DASH : `${Math.round(n)}일`)
const pct = (n?: number) => (n === undefined ? DASH : `${n.toFixed(1)}%`) // 이미 % 단위인 값
const ratio = (n?: number) => (n === undefined ? DASH : `${(n * 100).toFixed(1)}%`) // 0~1 비율
const signed = (n?: number) => (n === undefined ? DASH : `${n > 0 ? '+' : ''}${n.toFixed(1)}%`)
const money = (n: number, currency: string, sign = false) =>
  n.toLocaleString('ko-KR', { style: 'currency', currency, signDisplay: sign ? 'exceptZero' : 'auto' })
const profit = (pnl: number, cost: number, currency: string) =>
  `${money(pnl, currency, true)} (${signed(cost ? (pnl / cost) * 100 : undefined)})`

const won = (n: number) => n.toLocaleString('ko-KR', { style: 'currency', currency: 'KRW' })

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

export default function Report({
  report,
  unparsed,
  onYear,
}: {
  report: R
  unparsed: number
  onYear: (year?: number) => void
}) {
  const { coverage: c, metrics: x, axes } = report
  const [d1, d2] = RULES.holdDays
  const max = Math.max(1, ...x.byMonth.map((b) => b.buys + b.sells))

  const records: [string, Close | OpenLot | undefined, string][] = [
    ['가장 오래 보유한 매도', x.longest, days(x.longest?.holdDays)],
    ['가장 오래 보유 중', x.oldestOpen, days(x.oldestOpen?.heldDays)],
    ['가장 짧게 보유한 매도', x.shortest, days(x.shortest?.holdDays)],
    ['최고 수익률 매도', x.best, pct(x.best?.returnPct)],
    ['최저 수익률 매도', x.worst, pct(x.worst?.returnPct)],
  ]
  const trade = (r?: Close | OpenLot) => (r ? ('sell' in r ? r.sell : r.buy) : undefined)

  const numbers: [string, string][] = [
    ['월 평균 매매', `${x.perMonth.toFixed(1)}회`],
    ['매수 · 매도 결정', `${x.buys}회 · ${x.sells}회 (매매일 ${x.tradingDays}일)`],
    ['보유일 중앙값 (매도 금액 가중)', days(x.holdMedian)],
    ['보유 중 매수분 경과일 중앙값', days(x.openMedian)],
    ['매수 금액 중 보유 중 비율', ratio(x.heldRatio)],
    ['손절 · 익절 · 본전', `${x.cuts}건 · ${x.wins}건 · ${x.flats}건`],
    ['평균 손절률 · 익절률', `${pct(x.avgCutPct)} · ${pct(x.avgWinPct)}`],
    ['손절 보유일 ÷ 익절 보유일', x.waitRatio === undefined ? DASH : `${x.waitRatio.toFixed(2)}배`],
    ['추가 매수 중 평균 단가보다 싸게 산 비율', ratio(x.addDownRatio)],
    [
      '전량 매도 후 재매수',
      x.reentries ? `${x.reentries}회 · 중앙값 ${days(x.reentryGap)} 뒤 · 매도 단가 대비 ${signed(x.reentryDiffPct)}` : '0회',
    ],
    ['매매 종목 수', `${x.tickers}개`],
    ['매수 금액 상위 3종목 비중', ratio(x.top3Share)],
  ]

  const priced = x.cuts + x.wins + x.flats
  const foreign = x.realized.some((r) => r.currency !== 'KRW')
  const results: [string, string][] = [
    ...x.realized.map((r): [string, string] => [`실현손익 (${r.currency})`, profit(r.pnl, r.cost, r.currency)]),
    ...(foreign && x.realizedKrw
      ? ([
          ['실현손익 (원화 기준)', profit(x.realizedKrw.pnl, x.realizedKrw.cost, 'KRW')],
          ['그중 환율 변동분', money(x.realizedKrw.fx, 'KRW', true)],
        ] as [string, string][])
      : []),
    ...x.fees.map((f): [string, string] => [
      `수수료 · 제세금 (${f.currency})`,
      `${money(f.fee, f.currency)} · ${money(f.tax, f.currency)}`,
    ]),
    ['비용 ÷ 거래대금', `${(x.feeRatio * 100).toFixed(2)}%`],
    ...(x.buyFx !== undefined
      ? ([['매수 · 매도 평균 환율', `${x.buyFx.toFixed(1)} · ${x.sellFx?.toFixed(1) ?? DASH}`]] as [string, string][])
      : []),
  ]
  // 번 종목 3개와 잃은 종목 3개. 6개 이하면 전부 보여 준다.
  const stocks = x.byStock.length > 6 ? [...x.byStock.slice(0, 3), ...x.byStock.slice(-3)] : x.byStock
  const holdLabels = [`${d1}일 이하`, `${d2}일 이하`, '그 이상']

  return (
    <section className="report">
      <h2>투자 성향 보고서</h2>
      {c.years.length > 1 && (
        <label>
          분석 기간{' '}
          <select value={c.year ?? ''} onChange={(e) => onYear(e.target.value ? Number(e.target.value) : undefined)}>
            <option value="">전체</option>
            {c.years.map((y) => (
              <option key={y} value={y}>
                {y}년
              </option>
            ))}
          </select>
        </label>
      )}
      <p>
        {c.from} ~ {c.to} · 계좌 {c.accounts}개 · 거래 {c.trades}건
        {c.duplicates > 0 && ` (파일 간 중복 ${c.duplicates}건 제외)`}
        {unparsed > 0 && ` · 읽지 못한 거래 ${unparsed}건`}
      </p>
      <p>
        매도 {c.sells}건 중 {c.analyzed}건 분석.
        {c.analyzed < c.sells && ' 나머지는 조회 기간 전에 산 주식이라 보유일을 알 수 없습니다. 이전 연도 내역서를 함께 올리면 더 분석할 수 있습니다.'}
        {c.excluded.length > 0 &&
          ` 제외: ${c.excluded.map((e) => `${e.name} (${e.reason})`).join(', ')}`}
      </p>

      <ul className="axes">
        {axes.map((a) => (
          <li key={a.axis}>
            <small>{a.axis}</small>
            <strong>{a.label ?? '표본 부족'}</strong>
            <small>{a.basis}</small>
          </li>
        ))}
      </ul>

      <h3>성과</h3>
      <p>
        실현손익은 원가를 아는 매도 {priced}건만 합친 값입니다. 보유 중인 주식의 평가손익은 포함하지 않습니다.
      </p>
      <table>
        <tbody>
          {results.map(([k, v]) => (
            <tr key={k}>
              <th scope="row">{k}</th>
              <td>{v}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {stocks.length > 0 && (
        <>
          <h3>종목별 실현손익</h3>
          <table>
            <Head cols={['종목', '매도', '실현손익 (원화 기준)']} />
            <tbody>
              {stocks.map((s) => (
                <tr key={s.name}>
                  <th scope="row">{s.name}</th>
                  <td>{s.closes}건</td>
                  <td>{money(s.pnlKrw, 'KRW', true)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      <h3>보유 기간별 성과</h3>
      <table>
        <Head cols={['보유 기간', '매도', '승률', '수익률']} />
        <tbody>
          {holdLabels.map((label, i) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              <td>{x.holdBuckets[i]}건</td>
              <td>{ratio(x.byHold[i].winRate)}</td>
              <td>{signed(x.byHold[i].returnPct)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h3>크게 산 거래와 작게 산 거래</h3>
      {x.bySize ? (
        <table>
          <Head cols={['원화 원가', '매도', '승률', '수익률']} />
          <tbody>
            {['상위 1/3', '나머지'].map((label, i) => (
              <tr key={label}>
                <th scope="row">{label}</th>
                <td>{x.bySize![i].closes}건</td>
                <td>{ratio(x.bySize![i].winRate)}</td>
                <td>{signed(x.bySize![i].returnPct)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p>
          표본 부족: 원가를 아는 매도 {priced}건 ({RULES.minBets}건 필요)
        </p>
      )}

      {x.byQuarter && (
        <>
          <h3>시기별 변화</h3>
          <table>
            <Head cols={['분기', '매매', '보유일 중앙값', '승률', '수익률']} />
            <tbody>
              {x.byQuarter.map((q) => (
                <tr key={q.quarter}>
                  <th scope="row">{q.quarter}</th>
                  <td>{q.trades}회</td>
                  <td>{days(q.holdMedian)}</td>
                  <td>{ratio(q.winRate)}</td>
                  <td>{signed(q.returnPct)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      <h3>질문별 숫자</h3>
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

      <h3>종목 기록</h3>
      <table>
        <Head cols={['기록', '종목', '값', '날짜']} />
        <tbody>
          {records.map(([k, r, v]) => (
            <tr key={k}>
              <th scope="row">{k}</th>
              <td>{trade(r)?.name ?? DASH}</td>
              <td>{r ? v : DASH}</td>
              <td>{trade(r)?.tradeDate ?? DASH}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h3>월별 매매</h3>
      <div className="scroll">
        <table>
          <Head cols={['달', '매수', '매도', '합계', '매수 금액', '매도 금액', '순매수']} />
          <tbody>
            {x.byMonth.map((b) => (
              <tr key={b.month}>
                <th scope="row">{b.month}</th>
                <td>{b.buys}</td>
                <td>{b.sells}</td>
                <td>
                  <meter min={0} max={max} value={b.buys + b.sells} aria-label={`${b.month} 매매 ${b.buys + b.sells}회`} />
                </td>
                <td>{won(b.buyKrw)}</td>
                <td>{won(b.sellKrw)}</td>
                <td>{won(b.netBuyKrw)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
