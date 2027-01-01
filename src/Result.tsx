// 파일 하나를 읽은 결과: 건수, 거래 표, 읽지 못한 거래.
import { useMemo } from 'react'
import Broker from './Broker.tsx'
import Bug from './Bug.tsx'
import { problem, type Crash } from './bug.ts'
import { BROKERS, NO_READER, type Parsed, type Trade } from './schema.ts'
import { verify } from './verify.ts'
import type { WorkerResponse } from './worker.ts'

export type Item = { id: number; name: string; bytes: Uint8Array; result?: WorkerResponse; parsed?: Parsed | null; crash?: Crash }

// 모르는 양식에서 뽑은 글자. 무엇이 들어 있었는지 확인할 때만 펼쳐 본다.
function rawText(r: WorkerResponse): string {
  if (r.kind === 'pdf') {
    return r.pages
      .flatMap((lines, p) => lines.map((l) => `p${p + 1} (${Math.round(l.x)}, ${Math.round(l.y)})  ${l.text}`))
      .join('\n')
  }
  return r.kind === 'error' ? r.message : ''
}

const STATUS = { PASS: '통과', FAIL: '오차', SKIP: '제외' }
const SIDE: Record<Trade['side'], string> = { BUY: '매수', SELL: '매도', DIVIDEND: '배당', ETC: '기타' }
const usd = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 6 })

// year: 지금 결산하는 해
export default function Result({ item, year }: { item: Item; year: number }) {
  const { result, parsed, crash } = item
  // 창을 연 채로 화면이 다시 그려져도 가린 글을 새로 만들지 않게 같은 배열을 쓴다
  const items = useMemo(() => [item], [item])
  if (!result) return null
  if (result.kind === 'need-password') return <p className="muted">🔒 ‘비밀번호 입력하기’를 눌러 비밀번호를 넣으면 열 수 있어요.</p>
  const bug = problem(item) && <Bug items={items} attach label="이 문제 제보하기" />
  if (!parsed)
    return (
      <>
        <p role="alert">
          {result.kind === 'error' && result.message === NO_READER
            ? '파일을 읽는 프로그램을 받지 못했어요. 인터넷을 잠깐 켜고, 이 파일을 뺀 다음 다시 넣어 주세요.'
            : result.kind === 'error'
            ? '파일을 열지 못했어요. 파일이 깨졌거나 거래내역서가 아닐 수 있어요.'
            : crash
              ? '파일은 열었지만 거래를 읽다가 문제가 생겼어요.'
              : `아직 읽을 수 없는 양식이에요. ${BROKERS}의 거래내역서 PDF를 넣어 주세요. 다른 증권사는 아직 지원하지 않아요.`}
        </p>
        <details>
          <summary>{result.kind === 'error' ? '오류 내용 보기' : '파일에서 읽은 글자 보기'}</summary>
          <pre>{rawText(result)}</pre>
        </details>
        {bug}
      </>
    )

  const yearOf = (t: Trade) => Number(t.tradeDate.slice(0, 4))
  const rows = parsed.trades.filter((t) => yearOf(t) === year).map((t) => ({ t, v: verify(t) }))
  const before = parsed.trades.filter((t) => yearOf(t) < year).length
  const after = parsed.trades.length - rows.length - before
  const later = [...new Set(parsed.trades.map(yearOf).filter((y) => y > year))].sort().map((y) => `${y}년`).join(', ')
  const count = (status: keyof typeof STATUS) => rows.filter((r) => r.v.status === status).length
  const fails = count('FAIL')
  // 오류 제보(bug.ts)는 모든 해의 오차를 센다. 다른 해의 것도 알려 버튼이 왜 있는지 알 수 있게 한다
  const otherFails = parsed.trades.filter((t) => yearOf(t) !== year && verify(t).status === 'FAIL').length
  const skips = count('SKIP')
  return (
    <>
      <p>
        {rows[0] ? (
          <>
            <Broker id={rows[0].t.broker} /> · {year}년 거래 {rows.length}건을 읽었어요.
          </>
        ) : parsed.trades.length
            ? `이 파일에는 ${year}년 거래가 없어요.`
            : '이 파일에서 읽은 거래가 없어요.'}
        {before > 0 && ` 이전 해 거래 ${before}건은 ${year}년에 판 주식의 원가를 계산하는 데 써요.`}
        {after > 0 && ` ${later} 거래 ${after}건은 ${year}년 손익에 넣지 않아요.`}
        {fails > 0 && <strong> 금액이 맞지 않는 거래가 {fails}건 있어요.</strong>}
        {otherFails > 0 && <strong> 다른 해 거래에도 금액이 맞지 않는 것이 {otherFails}건 있어요.</strong>}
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
                  <td>{SIDE[t.side]}</td>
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
          {parsed.unparsed.every((u) => u.lines.every((l) => !/[가-힣]/.test(l))) && (
            <p className="muted">영문 서류라면 국문으로 다시 받아 넣어 주세요. 영문은 읽지 못하는 거래가 있을 수 있어요.</p>
          )}
          <pre>{parsed.unparsed.map((u) => `p${u.page}  ${u.lines.join(' | ')}`).join('\n')}</pre>
        </>
      )}
      {bug}
    </>
  )
}
