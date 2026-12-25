import { Fragment, useState } from 'react'
import { DASH, money, tone } from './format.ts'
import { YEAR } from './report.ts'
import Broker from './Broker.tsx'
import { Logo } from './Logo.tsx'
import Title from './Title.tsx'
import { avgCost, type Holding, type Totals as T } from './totals.ts'

const qty = (n: number) => n.toLocaleString('ko-KR', { maximumFractionDigits: 6 })
const COLS = ['산 수량', '산 금액', '판 수량', '판 금액', '남은 수량', '평균 매수 단가', '실현손익', '배당', '수수료 · 세금']

function Cells({ h }: { h: Holding }) {
  const m = (n: number) => money(n, h.currency)
  const avg = avgCost(h)
  return (
    <>
      <td>{qty(h.buyQty)}</td>
      <td>{m(h.buyAmount)}</td>
      <td>{qty(h.sellQty)}</td>
      <td>{m(h.sellAmount)}</td>
      <td>{qty(h.heldQty)}</td>
      <td>{avg === undefined ? DASH : m(avg)}</td>
      <td className={tone(h.realized)}>{money(h.realized, h.currency, true)}</td>
      <td>{m(h.dividends)}</td>
      <td>
        {m(h.fee)} · {m(h.tax)}
      </td>
    </>
  )
}

function Marks({ h }: { h: Holding }) {
  return (
    <>
      {h.mismatch && <mark title="액면분할·입출고가 있었거나, 계산한 수량이 내역서의 잔고와 달라요">수량 불일치</mark>}
      {h.unknownSells > 0 && (
        <mark title="조회 기간 전에 산 주식이거나 검산이 맞지 않는 매도라 손익에서 뺐어요">원가 모르는 매도 {h.unknownSells}건</mark>
      )}
    </>
  )
}

export default function Totals({ totals }: { totals: T }) {
  const [open, setOpen] = useState<Set<string>>(new Set())
  const toggle = (k: string) =>
    setOpen((prev) => {
      const next = new Set(prev)
      if (!next.delete(k)) next.add(k)
      return next
    })

  const held = totals.stocks.filter((s) => s.heldQty > 0)

  return (
    <article className="report totals" id="totals" tabIndex={-1}>
      <Title as="h2" ask="증권사 다 합치면?" say="같은 종목끼리 합쳤어요. 펼쳐 보세요.">
        통합 합계
      </Title>
      <details>
        <summary>종목 {totals.stocks.length}개의 수량 · 평균 단가 · 손익 보기</summary>
        <p className="muted">
          {YEAR}년에 사고판 것만 더했어요. 남은 수량과 평균 매수 단가는 그 전에 산 주식까지 넣어 계산해요. 증권사가 달라도 같은 종목은 한 줄로
          묶었고, 금액은 거래 통화 그대로예요.
        </p>

        {held.length > 0 && (
          <>
            <h3>지금 들고 있는 주식</h3>
            <ul className="stocks held">
              {held.map((s) => {
                const avg = avgCost(s)
                return (
                  <li key={`${s.key}|${s.currency}`}>
                    <span>
                      <strong>
                        <Logo name={s.name} />
                        {s.name}
                      </strong>
                      <small>
                        남은 수량 {qty(s.heldQty)}주{s.mismatch && ' (실제와 다를 수 있어요)'}
                      </small>
                    </span>
                    <span>
                      <small>평균 매수 단가 </small>
                      {avg === undefined ? DASH : money(avg, s.currency)}
                    </span>
                  </li>
                )
              })}
            </ul>
          </>
        )}

        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">통화</th>
                {['산 금액', '판 금액', '실현손익', '배당', '수수료 · 세금'].map((c) => (
                  <th key={c} scope="col">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {totals.byCurrency.map((c) => (
                <tr key={c.currency}>
                  <th scope="row">{c.currency}</th>
                  <td>{money(c.buyAmount, c.currency)}</td>
                  <td>{money(c.sellAmount, c.currency)}</td>
                  <td className={tone(c.realized)}>{money(c.realized, c.currency, true)}</td>
                  <td>{money(c.dividends, c.currency)}</td>
                  <td>
                    {money(c.fee, c.currency)} · {money(c.tax, c.currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <h3>종목별</h3>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">종목</th>
                {COLS.map((c) => (
                  <th key={c} scope="col">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {totals.stocks.map((s) => {
                const k = `${s.key}|${s.currency}`
                const expanded = open.has(k)
                return (
                  <Fragment key={k}>
                    <tr>
                      <th scope="row">
                        <button type="button" className="link" aria-expanded={expanded} onClick={() => toggle(k)}>
                          {expanded ? '▾' : '▸'} <Logo name={s.name} />
                          {s.name}
                        </button>
                        <small className="muted">
                          {' '}
                          {s.brokers.map((b) => (
                            <Broker key={b} id={b} />
                          ))}
                        </small>
                        <Marks h={s} />
                      </th>
                      <Cells h={s} />
                    </tr>
                    {expanded &&
                      s.accounts.map((a) => (
                        <tr key={`${a.broker}|${a.account}`} className="sub">
                          <th scope="row">
                            <Broker id={a.broker} /> <small className="muted nowrap">{a.account}</small>
                            <Marks h={a} />
                          </th>
                          <Cells h={a} />
                        </tr>
                      ))}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        </div>
        <p className="muted">
          실현손익은 산 값을 아는 매도만 계산했어요. 원가는 증권사·계좌마다 따로 맞춰요 (토스에서 산 주식을 키움에서 판 것으로 보지 않아요).
          키움은 내역서 1쪽의 잔고 현황에서 거꾸로 세어 남은 수량을 맞춰요. 조회 기간이 발급일보다 먼저 끝나면 잔고를 알 수 없어 산 수량 − 판 수량으로 계산해요. 액면분할이나 입출고가 있던 종목은 “수량 불일치”로 표시해요.
        </p>
      </details>
    </article>
  )
}
