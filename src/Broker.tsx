// 증권사 이름 앞에 로고를 붙인다. 로고는 각 증권사의 App Store 앱 아이콘이다 (PDF를 받는 그 앱).
// CSP가 바깥 이미지를 막아 파일을 함께 배포한다. 증권사를 더하면 로고 파일과 아래 LOGO 한 줄을 더한다.
import kiwoom from './assets/brokers/kiwoom.png'
import meritz from './assets/brokers/meritz.png'
import toss from './assets/brokers/toss.png'
import { BROKER, type Trade } from './schema.ts'

type Id = Trade['broker']
const LOGO: Record<Id, string> = { TOSS: toss, KIWOOM: kiwoom, MERITZ: meritz }
const IDS = Object.keys(BROKER) as Id[]

// 증권사에서 받을 PDF 이름
const PAPER: Record<Id, string> = { TOSS: '거래내역서 (달러)', KIWOOM: '잔고 및 거래 명세서', MERITZ: '거래내역 증명서 (국문)' }

export default function Broker({ id }: { id: Id }) {
  return (
    <span className="broker">
      {/* 이 페이지의 인터넷을 끊은 뒤에는 못 받을 수 있다 */}
      <img src={LOGO[id]} alt="" width={20} height={20} onError={(e) => (e.currentTarget.hidden = true)} />
      {BROKER[id]}
    </span>
  )
}

// 토스증권 · 키움증권 · 메리츠증권
export function Brokers() {
  return IDS.map((id, i) => (
    <span key={id}>
      {i > 0 && ' · '}
      <Broker id={id} />
    </span>
  ))
}

// 증권사마다 받을 PDF. 첫 화면의 소개가 쓴다.
export function Papers() {
  return (
    <dl>
      {IDS.map((id) => (
        <div key={id}>
          <dt>
            <Broker id={id} />
          </dt>
          <dd>{PAPER[id]}</dd>
        </div>
      ))}
    </dl>
  )
}
