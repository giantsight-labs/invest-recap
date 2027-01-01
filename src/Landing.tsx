// 파일을 넣기 전의 첫 화면: 무엇인지 → 어떻게 쓰는지 → 왜 안전한지. 안전 문구는 코드와 CSP(public/_headers)로 지켜지는 것만 적는다.
import { type ReactNode, useEffect, useState } from 'react'
import { type Shape, still } from './metal.ts'
import Preview from './Preview.tsx'
import Notice from './Notice.tsx'
import { YEAR } from './report.ts'
import { type Net, Offline, Promises } from './Safe.tsx'
import { Metal } from './Cards.tsx'
import './landing.css'

const SHAPES: Shape[] = ['rise', 'gold', 'stack', 'pie', 'candles']

function Hero() {
  const [at, setAt] = useState(0)
  useEffect(() => {
    if (still()) return
    const id = setInterval(() => setAt((v) => (v + 1) % SHAPES.length), 4500)
    return () => clearInterval(id)
  }, [])
  return <Metal shape={SHAPES[at]} />
}

export default function Landing({
  dragging,
  net,
  resume,
}: {
  dragging: boolean
  net: Net
  resume: ReactNode // 저장한 결산이 있으면 다시 여는 상자
}) {
  return (
    <main className="landing">
      <section className="hero">
        <div className="hero-metal">
          <Hero />
        </div>
        <p className="name">스노우볼</p>
        <div className="hero-text">
          <h1>
            {YEAR}년 내 투자,
            <br />
            한눈에 돌아보기
          </h1>
          <p className="lead">증권사마다 흩어진 거래내역을 하나로 모아 결산해 드려요.</p>
          {resume}
        </div>
      </section>

      {/* 스크롤해도 화면 아래에 떠 있는 하나뿐인 버튼. 파일 넣는 화면(#start)으로 간다 */}
      <a href="#start" className="start cta" data-dragging={dragging || undefined}>
        {dragging ? '여기에 놓으세요' : '시작하기'}
      </a>

      <section className="wrap what">
        <div>
          <h2>
            증권사가 달라도
            <br />
            결산은 하나로
          </h2>
          <p>
            여러 증권사의 거래내역서를 한꺼번에 넣으세요. 같은 종목은 합쳐서, 얼마나 벌었고 어떤 종목이 잘됐는지, 나는 어떤 투자자인지
            보여 줘요.
          </p>
        </div>
        <Preview />
      </section>

      <section className="wrap how">
        <h2>거래내역서만 있으면 돼요</h2>
        <ol>
          <li>
            <h3>증권사 앱에서 PDF를 받아요</h3>
            <p>쓰는 증권사마다 하나씩 받아요. 받는 순서는 ‘시작하기’를 누르면 볼 수 있어요.</p>
          </li>
          <li>
            <h3>한꺼번에 넣어요</h3>
            <p>여러 증권사 파일을 함께 넣어도 돼요. 잠긴 PDF는 비밀번호를 입력하면 열려요.</p>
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
            내 거래내역,
            <br />
            안심하고 넣으세요
          </h2>
          <Offline {...net} start />
          <Promises />
        </div>
      </section>

      <section className="wrap end">
        <h2>{YEAR}년을 돌아볼 준비가 됐나요?</h2>
      </section>
      <Notice />
    </main>
  )
}
