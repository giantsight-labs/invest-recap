// 파일을 넣기 전의 첫 화면: 무엇인지 → 어떻게 쓰는지 → 왜 안전한지. 안전 문구는 코드와 CSP(vercel.json)로 지켜지는 것만 적는다.
import { type ReactNode, useEffect, useState } from 'react'
import { type Shape, still } from './metal.ts'
import Method from './Method.tsx'
import { YEAR } from './report.ts'
import { SOON } from './schema.ts'
import Slot from './Slot.tsx'
import { Metal } from './Story.tsx'
import './landing.css'

const SHAPES: Shape[] = ['rise', 'star', 'hourglass', 'ring', 'band']

const EXAMPLE = [
  ['판 주식의 수익률', '+18.4%'],
  ['가장 오래 들고 있는 주식', '279일'],
  ['이긴 비율', '62%'],
  ['올해의 투자 유형', '꾸준한 스윙 투자자'],
]

const PAPERS = [
  ['토스증권', '거래내역서 (달러)'],
  ['키움증권', '잔고 및 거래 명세서'],
  ['메리츠증권', '거래내역 증명서 (국문)'],
]

const SAFE = [
  ['업로드하지 않아요', '파일을 받는 서버가 없어요. 읽기와 계산을 모두 지금 쓰는 브라우저가 해요.'],
  ['저장하지 않아요', '새로고침하거나 창을 닫으면 사라져요. 보던 중에도 ‘모두 지우기’로 비울 수 있어요.'],
  ['외부 통신을 막아 뒀어요', '이 페이지가 다른 서버와 통신하지 못하도록 브라우저 보안 설정을 걸어 뒀어요.'],
  ['계정을 묻지 않아요', '가입도, 증권사 로그인도 없어요. PDF 비밀번호는 파일을 여는 데만 써요.'],
]

function Hero() {
  const [at, setAt] = useState(0)
  useEffect(() => {
    if (still()) return
    const id = setInterval(() => setAt((v) => (v + 1) % SHAPES.length), 4500)
    return () => clearInterval(id)
  }, [])
  return <Metal shape={SHAPES[at]} />
}

// picker는 App의 파일 입력창이다. 버튼처럼 보이는 label에 넣어 어느 버튼에서든 같은 방법으로 파일을 받는다.
export default function Landing({ picker, dragging }: { picker: ReactNode; dragging: boolean }) {
  const cta = (
    <label className="pick" data-dragging={dragging || undefined}>
      {picker}
      {dragging ? '여기에 놓으세요' : '거래내역서 넣기'}
    </label>
  )
  return (
    <main className="landing">
      <section className="hero">
        <div className="hero-metal">
          <Hero />
        </div>
        <p className="name">K-TradeLocal</p>
        <div className="hero-text">
          <h1>
            {YEAR}년 내 투자,
            <br />
            한눈에 돌아보기
          </h1>
          <p>증권사 거래내역서를 넣으면 올해의 투자 결산을 만들어요. 파일은 내 브라우저 안에서만 읽어요.</p>
          {cta}
          <small>토스증권 · 키움증권 · 메리츠증권 PDF</small>
        </div>
      </section>

      <section className="wrap what">
        <div>
          <h2>흩어진 거래가 결산 한 편이 돼요</h2>
          <p>
            얼마나 벌었는지, 어떤 종목이 잘됐는지, 나는 어떻게 사고파는 사람인지 보여 줘요. 증권사가 달라도 같은 종목은 합쳐서
            계산해요.
          </p>
          <Slot label="예시 보고서 미리보기 (가짜 데이터로 만든 표지 · 성향 카드)" width="22rem" ratio="4 / 5" />
        </div>
        <figure>
          <dl>
            {EXAMPLE.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          <figcaption>이해를 돕기 위한 예시예요.</figcaption>
        </figure>
      </section>

      <section className="wrap how">
        <h2>거래내역서만 있으면 돼요</h2>
        <ol>
          <li>
            <h3>증권사에서 PDF를 받아요</h3>
            <dl>
              {PAPERS.map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
            <p>{SOON}은 준비 중이에요.</p>
            <p>
              지금은 해외주식 거래를 읽어요. {YEAR - 1}년에 산 주식을 올해 팔았다면 {YEAR - 1}년 내역서도 함께 준비해 주세요.
            </p>
            <Slot label="증권사별 내역서 받는 법 (토스 · 키움 · 메리츠 앱 화면 2~3컷)" width="100%" ratio="16 / 5" />
          </li>
          <li>
            <h3>이 페이지에 넣어요</h3>
            <p>여러 증권사 파일을 한꺼번에 넣어도 돼요. 비밀번호가 걸린 PDF는 비밀번호를 입력하면 열려요.</p>
          </li>
          <li>
            <h3>검산한 결산을 봐요</h3>
            <p>거래마다 금액이 맞는지 다시 계산해요. 읽지 못한 거래는 추측하지 않고 그대로 알려 줘요.</p>
          </li>
        </ol>
      </section>

      <section className="safe">
        <div className="wrap">
          <h2>
            거래내역서는
            <br />
            내 기기를 떠나지 않아요
          </h2>
          <dl>
            {SAFE.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          <details>
            <summary>직접 확인하는 방법</summary>
            <p>
              컴퓨터 브라우저에서 개발자 도구의 네트워크 탭을 열고 파일을 넣어 보세요. 파일을 읽는 프로그램을 이 사이트에서 내려받는
              요청만 있고, 내역서를 보내는 요청은 없어요.
            </p>
          </details>
        </div>
      </section>

      <section className="wrap end">
        <h2>올해를 돌아볼 준비가 됐나요?</h2>
        {cta}
        <Method />
      </section>
    </main>
  )
}
