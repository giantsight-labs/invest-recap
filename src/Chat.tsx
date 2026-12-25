// B안: 소개부터 결과까지 대화 한 화면. AI는 없다. 정해진 질문을 누르면 정해진 답이 나오고, 아래 입력창은 파일과 비밀번호만 받는다.
import { type FormEvent, type ReactNode, useEffect, useRef } from 'react'
import Candle from './Candle.tsx'
import { tone } from './format.ts'
import Method from './Method.tsx'
import TossOpen from './Open.tsx'
import { RULES, YEAR } from './report.ts'
import Result, { type Item } from './Result.tsx'
import { DevTools, Offline, Promises } from './Safe.tsx'
import { SOON } from './schema.ts'
import type { Answer, Mood } from './storyB.ts'
import './chat.css'

// 내가 한 일 하나. 답은 저장하지 않고 지금 상태에서 만들어, 파일이 늘면 숫자도 함께 맞춰진다.
export type Entry = { ids: number[]; password?: boolean } | { ask: string }

// 결과가 나온 뒤에도 계속 물어볼 수 있는 질문
const CALC = '숫자는 어떻게 계산했어?'

// 안전 답에 인터넷을 끊고 해 보기 버튼이 있어서 warm을 받아 만든다.
const faq = (warm: () => Promise<boolean>): { ask: string; mood: Mood; answer: ReactNode }[] => [
  {
    ask: '여기 뭐 하는 데야?',
    mood: 'happy',
    answer: (
      <>
        <p>증권사 거래내역서를 읽고 {YEAR}년 투자를 결산해 드려요.</p>
        <ul>
          <li>얼마 벌었는지, 효자 종목은 뭔지</li>
          <li>제일 오래 존버한 주식은 뭔지</li>
          <li>익절 타율은 몇인지, 어떤 투자자인지</li>
        </ul>
        <p>증권사가 달라도 같은 종목은 합쳐서 계산해요.</p>
      </>
    ),
  },
  {
    ask: '거래내역서는 뭘 받으면 돼?',
    mood: 'happy',
    answer: (
      <>
        <p>증권사에서 이 이름의 PDF를 받아 주세요.</p>
        <dl>
          <div>
            <dt>토스증권</dt>
            <dd>거래내역서 (달러)</dd>
          </div>
          <div>
            <dt>키움증권</dt>
            <dd>잔고 및 거래 명세서</dd>
          </div>
          <div>
            <dt>메리츠증권</dt>
            <dd>거래내역 증명서 (국문)</dd>
          </div>
        </dl>
        <TossOpen />
        <p>{SOON}은 준비 중이에요.</p>
        <p>
          지금은 해외주식 거래를 읽어요. {YEAR - 1}년에 산 주식을 올해 팔았다면 {YEAR - 1}년 내역서도 같이 넣어 주세요. 여러 개를 한꺼번에
          넣어도 돼요.
        </p>
      </>
    ),
  },
  {
    ask: '내 계좌 털리는 거 아니지?',
    mood: 'happy',
    answer: (
      <>
        <p>네, 거래내역서는 내 기기를 떠나지 않아요.</p>
        <Promises />
        <Offline warm={warm} />
        <DevTools />
      </>
    ),
  },
  {
    ask: CALC,
    mood: 'happy',
    answer: (
      <>
        <p>올린 거래내역서에 적힌 거래만 보고 계산해요.</p>
        <ul>
          <li>번 돈은 산 값을 아는 매도만 더해요. 조회 기간 전에 산 주식을 팔았다면 그 매도는 빠져요.</li>
          <li>아직 들고 있는 주식의 손익은 들어 있지 않아요.</li>
          <li>익절 타율에서 수익률 ±{RULES.flatPct}% 이내인 본전 매도는 횟수에서 빼요.</li>
          <li>원화와 달러 거래가 섞이면 금액을 합친 숫자는 빼요.</li>
        </ul>
        <p>빠진 매도가 몇 건인지는 보고서 맨 아래 "이 보고서가 본 데이터"에 적어 둬요.</p>
      </>
    ),
  },
  {
    ask: '너 AI야?',
    mood: 'oops',
    answer: (
      <>
        <p>아니요, 대화처럼 생겼지만 AI는 아니에요. 준비된 질문에만 답할 수 있어요.</p>
        <p>숫자는 정해진 규칙으로 계산해요. 읽지 못한 거래는 추측하지 않고 그대로 알려 드려요.</p>
      </>
    ),
  },
]

function Bot({ mood, busy, children }: { mood: Mood; busy?: boolean; children?: ReactNode }) {
  return (
    <div className="bot">
      <Candle mood={mood} />
      <div className="said" aria-busy={busy || undefined}>
        {busy ? <p className="wait">읽고 있어요</p> : children}
      </div>
    </div>
  )
}

function Reply({ a }: { a: Answer }) {
  return (
    <Bot mood={a.mood}>
      <p className={`big ${(a.id === 'return' && tone(a.count!.to)) || ''}`} data-text={a.id === 'best' || undefined}>
        {a.big}
      </p>
      {a.sub && <p className="sub">{a.sub}</p>}
      {a.card && (
        <dl>
          {a.card.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      )}
      <p>{a.quip}</p>
    </Bot>
  )
}

export default function Chat({
  items,
  log,
  answers,
  picker,
  dragging,
  onAsk,
  onPassword,
  onRemove,
  onPurge,
  onWarm,
}: {
  items: Item[]
  log: Entry[]
  answers: Answer[] | null
  picker: ReactNode
  dragging: boolean
  onAsk: (ask: string) => void
  onPassword: (e: FormEvent<HTMLFormElement>) => void
  onRemove: (id: number) => void
  onPurge: () => void
  onWarm: () => Promise<boolean>
}) {
  const FAQ = faq(onWarm)
  const last = useRef<HTMLLIElement>(null)
  const pending = items.some((it) => !it.result)
  const locked = items.some((it) => it.result?.kind === 'need-password')

  // 새로 한 말이 화면 위에 오게 옮겨 답을 처음부터 읽게 한다. 누른 질문 버튼은 사라지므로 초점도 옮긴다.
  useEffect(() => {
    last.current?.scrollIntoView({ block: 'start' })
    if (!document.activeElement?.matches('#password')) last.current?.focus({ preventScroll: true })
  }, [log.length, pending])

  const asked = new Set(log.map((e) => 'ask' in e && e.ask))
  const asks = (answers ? [...answers, { ask: CALC }] : FAQ).map((q) => q.ask).filter((q) => !asked.has(q))
  const has = (e: Entry, id: number) => 'ids' in e && e.ids.includes(id)
  const lastFiles = log.findLastIndex((e) => items.some((it) => has(e, it.id)))

  function entry(e: Entry, i: number) {
    if ('ask' in e) {
      const a = answers?.find((x) => x.ask === e.ask)
      const faq = FAQ.find((x) => x.ask === e.ask)
      if (!a && !faq) return null // 파일을 빼서 답할 값이 없어진 질문
      return (
        <>
          <p className="me">{e.ask}</p>
          {a ? <Reply a={a} /> : <Bot mood={faq!.mood}>{faq!.answer}</Bot>}
        </>
      )
    }
    const files = items.filter((it) => e.ids.includes(it.id))
    if (!files.length) return null
    // 뒤에서 비밀번호를 넣은 파일은 이때 잠겨 있던 파일이다. 결과는 마지막 차례에만 적는다.
    const wasLocked = (it: Item) => log.some((x, k) => k > i && has(x, it.id)) || it.result?.kind === 'need-password'
    const lockedHere = files.some(wasLocked)
    const opened = files.filter((it) => !wasLocked(it))
    return (
      <>
        {e.password ? (
          <p className="me" aria-label="비밀번호를 보냈어요">
            ••••••
          </p>
        ) : (
          <ul className="me files">
            {files.map((it) => (
              <li key={it.id}>
                <b aria-hidden="true">PDF</b>
                <span>{it.name}</span>
                <button type="button" aria-label={`${it.name} 빼기`} onClick={() => onRemove(it.id)}>
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
        <Bot mood={lockedHere ? 'oops' : opened.some((it) => !it.parsed) ? 'cry' : 'happy'} busy={files.some((it) => !it.result)}>
          {opened.map((it) => (
            <div key={it.id} className="read">
              {files.length > 1 && <strong>{it.name}</strong>}
              <Result result={it.result!} parsed={it.parsed} />
            </div>
          ))}
          {lockedHere &&
            (e.password ? (
              <p>비밀번호가 맞지 않는 파일이 있어요. 한 번만 다시 넣어 주세요.</p>
            ) : (
              <p>비밀번호가 걸려 있네요. 아래에 넣어 주시면 열어 볼게요. 보통 생년월일 6자리예요.</p>
            ))}
          {i === lastFiles &&
            !pending &&
            !locked &&
            (answers ? (
              <>
                <p>결산이 끝났어요. 심호흡하고, 궁금한 것부터 물어보세요.</p>
                {log.slice(0, i).some((x) => 'ask' in x && answers.some((a) => a.ask === x.ask)) && (
                  <p>앞에서 답한 숫자도 지금 넣은 파일까지 합쳐서 고쳤어요.</p>
                )}
                <a className="paper" href="#report">
                  <strong>{YEAR}년 투자 보고서</strong>
                  <span>번 돈, 성향, 종목별 손익을 한 번에 봐요</span>
                </a>
              </>
            ) : (
              <p>{YEAR}년 거래가 담긴 거래내역서를 넣어 주시면 이어서 볼게요.</p>
            ))}
        </Bot>
      </>
    )
  }

  return (
    <main className="chat" data-empty={!log.length || undefined}>
      <header>
        <strong>K-TradeLocal</strong>
        <Method />
        {log.length > 0 && (
          <button type="button" className="secondary" onClick={onPurge}>
            모두 지우기
          </button>
        )}
      </header>

      {log.length === 0 ? (
        <div className="hello">
          <Candle mood="happy" />
          <h1>올해 계좌, 같이 까볼까요?</h1>
          <p>거래내역서를 넣으면 {YEAR}년 투자를 결산해 드려요.</p>
        </div>
      ) : (
        <ol className="thread" role="log" aria-label="대화">
          {log.map((e, i) => (
            <li key={i} ref={i === log.length - 1 ? last : undefined} tabIndex={-1}>
              {entry(e, i)}
            </li>
          ))}
        </ol>
      )}

      <div className="dock">
        {!pending && !locked && asks.length > 0 && (
          <div className="asks">
            {asks.map((q) => (
              <button key={q} type="button" onClick={() => onAsk(q)}>
                {q}
              </button>
            ))}
          </div>
        )}
        {locked ? (
          <form className="composer" onSubmit={onPassword}>
            <input
              id="password"
              name="password"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              placeholder="PDF 비밀번호"
              aria-label="PDF 비밀번호 (보통 생년월일 6자리)"
              autoFocus
              required
            />
            <button type="submit" aria-label="비밀번호 보내기">
              ↑
            </button>
          </form>
        ) : (
          <label className="composer" data-dragging={dragging || undefined}>
            {picker}
            <b aria-hidden="true">+</b>
            <span>{dragging ? '여기에 놓으세요' : items.length ? '거래내역서 더 넣기' : '거래내역서 PDF 넣기'}</span>
          </label>
        )}
        <small>토스증권 · 키움증권 · 메리츠증권 PDF. 파일은 내 브라우저 안에서만 읽어요.</small>
      </div>
    </main>
  )
}
