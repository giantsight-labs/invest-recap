// 첫 화면 B안(커뮤니티 말투). 전하는 사실은 A안(Landing.tsx)과 같아야 한다. 안전 문구를 고치면 둘 다 고친다.
import type { ReactNode } from 'react'
import { Year } from './Candle.tsx'
import Method from './Method.tsx'
import { YEAR } from './report.ts'
import './b.css'

const EXAMPLE = [
  ['판 주식의 수익률', '+18.4%', '익절은 언제나 옳습니다.'],
  ['제일 오래 존버 중인 주식', '279일', '물린 거 아니고 장기투자입니다. 아마도요.'],
  ['익절 타율', '62%', '운도 실력이라고 치겠습니다.'],
  ['올해의 투자 유형', '꾸준한 스윙러', '반박 시 님 말이 맞습니다.'],
]

const PAPERS = [
  ['토스증권', '거래내역서 (달러)'],
  ['키움증권', '잔고 및 거래 명세서'],
  ['메리츠증권', '거래내역 증명서 (국문)'],
]

const THREAD = [
  ['이거 넣으면 내 계좌 다 털리는 거 아님?', '업로드하지 않아요. 파일을 받는 서버가 없어요. 읽기와 계산을 모두 지금 쓰는 브라우저가 해요.'],
  ['누가 내 손실 보면 어떡함', '저장하지 않아요. 새로고침하거나 창을 닫으면 사라져요. 보던 중에도 ‘모두 지우기’로 비울 수 있어요.'],
  ['몰래 딴 데로 보내는 건 아니고?', '이 페이지가 다른 서버와 통신하지 못하도록 브라우저 보안 설정을 걸어 뒀어요.'],
  ['또 회원가입 해야 됨?', '가입도, 증권사 로그인도 없어요. PDF 비밀번호는 파일을 여는 데만 써요.'],
]

export default function LandingB({ picker, dragging }: { picker: ReactNode; dragging: boolean }) {
  const cta = (
    <label className="pick" data-dragging={dragging || undefined}>
      {picker}
      {dragging ? '여기에 놓으세요' : '거래내역서 넣고 까보기'}
    </label>
  )
  return (
    <main className="board">
      <section className="b-hero">
        <div className="wrap">
          <p className="name">K-TradeLocal</p>
          <div className="b-text">
            <h1>
              {YEAR}년 내 계좌,
              <br />
              한번 까봅시다
            </h1>
            <p>익절은 몇 번 했고 손절은 몇 번 했는지, 제일 오래 존버한 종목은 뭔지 정리해 드려요. 파일은 내 브라우저 안에서만 읽어요.</p>
            {cta}
            <small>토스증권 · 키움증권 · 메리츠증권 PDF</small>
          </div>
          <Year />
        </div>
      </section>

      <section className="wrap b-what">
        <div>
          <h2>까보면 이런 게 나와요</h2>
          <p>얼마나 벌었는지, 어떤 종목이 효자였는지, 나는 어떤 개미인지 보여 줘요. 증권사가 달라도 같은 종목은 합쳐서 계산해요.</p>
        </div>
        <figure>
          <dl>
            {EXAMPLE.map(([k, v, quip]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
                <dd className="quip">{quip}</dd>
              </div>
            ))}
          </dl>
          <figcaption>이해를 돕기 위한 예시예요.</figcaption>
        </figure>
      </section>

      <section className="wrap b-how">
        <h2>준비물은 거래내역서 하나예요</h2>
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
            <p>
              지금은 해외주식 거래를 읽어요. 서학개미 여러분, {YEAR - 1}년에 산 주식을 올해 팔았다면 {YEAR - 1}년 내역서도 챙겨 주세요.
            </p>
          </li>
          <li>
            <h3>이 페이지에 넣어요</h3>
            <p>계좌가 여기저기 흩어져 있어도 한꺼번에 넣으면 돼요. 비밀번호가 걸린 PDF는 비밀번호를 입력하면 열려요.</p>
          </li>
          <li>
            <h3>심호흡하고 결산을 봐요</h3>
            <p>거래마다 금액이 맞는지 다시 계산해요. 읽지 못한 거래는 추측하지 않고 그대로 알려 줘요.</p>
          </li>
        </ol>
      </section>

      <section className="b-safe">
        <div className="wrap">
          <h2>
            내 손실은
            <br />
            나만 알아요
          </h2>
          <dl>
            {THREAD.map(([q, a]) => (
              <div key={q}>
                <dt>{q}</dt>
                <dd>{a}</dd>
              </div>
            ))}
          </dl>
          <small>궁금해할 만한 질문을 댓글처럼 적어 봤어요.</small>
          <details>
            <summary>직접 확인하는 방법</summary>
            <p>
              컴퓨터 브라우저에서 개발자 도구의 네트워크 탭을 열고 파일을 넣어 보세요. 파일을 읽는 프로그램을 이 사이트에서 내려받는
              요청만 있고, 내역서를 보내는 요청은 없어요.
            </p>
          </details>
        </div>
      </section>

      <section className="b-end">
        <div className="wrap">
          <h2>안 까본다고 손실이 사라지진 않아요</h2>
          {cta}
          <Method />
        </div>
      </section>
    </main>
  )
}
