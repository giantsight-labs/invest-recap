import { type Close, type OpenLot, type Report as R, RULES } from './report.ts'

const DASH = '—'
const days = (n?: number) => (n === undefined ? DASH : `${Math.round(n)}일`)
const pct = (n?: number) => (n === undefined ? DASH : `${n.toFixed(1)}%`) // 이미 % 단위인 값
const ratio = (n?: number) => (n === undefined ? DASH : `${(n * 100).toFixed(1)}%`) // 0~1 비율

export default function Report({ report, unparsed }: { report: R; unparsed: number }) {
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
    ['보유일 중앙값', days(x.holdMedian)],
    ['보유일 분포', `${d1}일 이하 ${x.holdBuckets[0]}건 · ${d2}일 이하 ${x.holdBuckets[1]}건 · 그 이상 ${x.holdBuckets[2]}건`],
    ['매수 금액 중 보유 중 비율', ratio(x.heldRatio)],
    ['손절 · 익절 · 본전', `${x.cuts}건 · ${x.wins}건 · ${x.flats}건`],
    ['평균 손절률 · 익절률', `${pct(x.avgCutPct)} · ${pct(x.avgWinPct)}`],
    ['손절 보유일 ÷ 익절 보유일', x.waitRatio === undefined ? DASH : `${x.waitRatio.toFixed(2)}배`],
    ['추가 매수 중 평균 단가보다 싸게 산 비율', ratio(x.addDownRatio)],
    ['전량 매도 후 재매수', `${x.reentries}회`],
    ['매매 종목 수', `${x.tickers}개`],
    ['매수 금액 상위 3종목 비중', ratio(x.top3Share)],
  ]

  return (
    <section className="report">
      <h2>투자 성향 보고서</h2>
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
        <thead>
          <tr>
            {['기록', '종목', '값', '날짜'].map((h) => (
              <th key={h} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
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

      <h3>월별 매매 횟수</h3>
      <table>
        <thead>
          <tr>
            {['달', '매수', '매도', '합계'].map((h) => (
              <th key={h} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {x.byMonth.map((b) => (
            <tr key={b.month}>
              <th scope="row">{b.month}</th>
              <td>{b.buys}</td>
              <td>{b.sells}</td>
              <td>
                <meter min={0} max={max} value={b.buys + b.sells} aria-label={`${b.month} 매매 ${b.buys + b.sells}회`} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
