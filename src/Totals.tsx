import { Fragment, useState } from 'react'
import { DASH, money, tone } from './format.ts'
import Broker from './Broker.tsx'
import { Logo } from './Logo.tsx'
import { BROKER } from './schema.ts'
import { avgCost, type Holding, loose, type Totals as T } from './totals.ts'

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
      {h.unchecked && <mark title="조회 기간 전부터 들고 있었는지 확인하지 못해 수량과 손익이 다를 수 있어요">기초 잔고 확인 못 함</mark>}
      {h.unknownSells > 0 && (
        <mark title="조회 기간 전에 산 주식이거나 검산이 맞지 않는 매도라 손익에서 뺐어요">원가 모르는 매도 {h.unknownSells}건</mark>
      )}
    </>
  )
}

// 다른 증권사의 종목과 같은지 확인하지 못해 따로 센 종목을 알리고, 사용자가 같은 종목을 골라 잇게 한다.
// 고르면 바로 합쳐서 다시 계산한다. 이은 종목은 아래에 남아 되돌릴 수 있다.
type Edit = { onLink: (from: string, to: string) => void; onUnlink: (from: string) => void }
function Same({ totals, onLink, onUnlink }: { totals: T } & Edit) {
  const open = loose(totals)
  const linked = totals.stocks.flatMap((s) => s.linked.map((l) => ({ ...l, to: s.name })))
  if (!open.length && !linked.length) return null
  return (
    <details className="same">
      <summary>{open.length ? `다른 증권사와 같은 종목인지 확인하지 못한 종목 ${open.length}개` : `직접 이은 종목 ${linked.length}개`}</summary>
      {open.length > 0 && (
        <>
          <p className="muted">
            증권사마다 종목 이름과 종목코드를 적는 방식이 달라요. 아래 종목은 다른 증권사의 종목과 같은지 확인하지 못해 따로 셌어요. 같은 종목이
            있으면 골라 주세요. 고르면 한 종목으로 합쳐서 결산을 다시 계산해요.
          </p>
          <ul>
            {open.map(({ stock: s, candidates }) => (
              <li key={`${s.key}|${s.currency}`}>
                <span>
                  <strong>{s.name}</strong>{' '}
                  <small className="muted">
                    {s.brokers.map((b) => (
                      <Broker key={b} id={b} />
                    ))}
                  </small>
                </span>
                <select aria-label={`같은 종목 고르기: ${s.name}`} value="" onChange={(e) => e.target.value && onLink(s.key, e.target.value)}>
                  <option value="">같은 종목 고르기</option>
                  {candidates.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.name} ({c.brokers.map((b) => BROKER[b]).join(', ')})
                    </option>
                  ))}
                </select>
              </li>
            ))}
          </ul>
        </>
      )}
      {linked.length > 0 && (
        <>
          {open.length > 0 && <h3>직접 이은 종목</h3>}
          <ul>
            {linked.map((l) => (
              <li key={l.key}>
                <span>
                  <strong>{l.name}</strong> <small className="muted">({l.brokers.map((b) => BROKER[b]).join(', ')})</small> → <strong>{l.to}</strong>
                </span>
                <button type="button" className="secondary" onClick={() => onUnlink(l.key)}>
                  따로 두기
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="muted">결산을 이 기기에 저장하면 고른 내용도 함께 저장돼요. 저장하지 않으면 새로고침할 때 사라져요.</p>
    </details>
  )
}

// edit가 없으면(저장한 결산) 보기만 하고 종목을 잇지 않는다
export default function Totals({ totals, year, edit }: { totals: T; year: number; edit?: Edit }) {
  const [open, setOpen] = useState<Set<string>>(new Set())
  const toggle = (k: string) =>
    setOpen((prev) => {
      const next = new Set(prev)
      if (!next.delete(k)) next.add(k)
      return next
    })

  const held = totals.stocks.filter((s) => s.heldQty > 0)
  const [, month, day] = totals.asOf.split('-').map(Number)

  return (
    <article className="report totals" id="totals" tabIndex={-1}>
      <h2>
        통합 합계
      </h2>
      {edit && <Same totals={totals} {...edit} />}
      <details>
        <summary>종목 {totals.stocks.length}개의 수량 · 평균 단가 · 손익 보기</summary>
        <p className="muted">
          {year}년에 사고판 것만 더했어요. 남은 수량과 평균 매수 단가는 그 전에 산 주식까지 넣어 계산해요. 증권사가 달라도 같은 종목은 한 줄로
          묶었고, 금액은 거래 통화 그대로예요.
        </p>

        {held.length > 0 && (
          <>
            <h3>{totals.ended ? `${year}년 말에 들고 있던 주식` : '들고 있는 주식'}</h3>
            {!totals.ended && (
              <p className="muted">
                {month}월 {day}일까지의 거래내역 기준이에요.
              </p>
            )}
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
                        남은 수량 {qty(s.heldQty)}주{(s.mismatch || s.unchecked) && ' (실제와 다를 수 있어요)'}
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
