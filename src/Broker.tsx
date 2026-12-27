// 증권사 이름 앞에 로고를 붙인다. 로고는 각 증권사의 App Store 앱 아이콘이다 (PDF를 받는 그 앱).
// CSP가 바깥 이미지를 막아 파일을 함께 배포한다. 증권사를 더하면 로고 파일과 아래 LOGO 한 줄을 더한다.
import daishin from './assets/brokers/daishin.png'
import hana from './assets/brokers/hana.png'
import kb from './assets/brokers/kb.png'
import kiwoom from './assets/brokers/kiwoom.png'
import korea from './assets/brokers/korea.png'
import meritz from './assets/brokers/meritz.png'
import mirae from './assets/brokers/mirae.png'
import nh from './assets/brokers/nh.png'
import samsung from './assets/brokers/samsung.png'
import shinhan from './assets/brokers/shinhan.png'
import toss from './assets/brokers/toss.png'
import { BROKER, OTHERS, type Trade } from './schema.ts'

type Id = Trade['broker']
const LOGO: Record<Id, string> = { TOSS: toss, KIWOOM: kiwoom, MERITZ: meritz }
const IDS = Object.keys(BROKER) as Id[]

const OTHER_LOGO: Record<(typeof OTHERS)[number], string> = {
  한국투자증권: korea,
  미래에셋증권: mirae,
  삼성증권: samsung,
  KB증권: kb,
  NH투자증권: nh,
  신한투자증권: shinhan,
  하나증권: hana,
  대신증권: daishin,
}

function Name({ logo, name }: { logo: string; name: string }) {
  return (
    <span className="broker">
      {/* 인터넷이 꺼져 있으면 못 받을 수 있다 */}
      <img src={logo} alt="" width={20} height={20} onError={(e) => (e.currentTarget.hidden = true)} />
      {name}
    </span>
  )
}

export default function Broker({ id }: { id: Id }) {
  return <Name logo={LOGO[id]} name={BROKER[id]} />
}

// 지원하는 증권사 목록. 첫 화면의 카드 그림(Preview)이 쓴다.
export function BrokerList() {
  return (
    <ul className="brokers" aria-label="지원 증권사">
      {IDS.map((id) => (
        <li key={id}>
          <Broker id={id} />
        </li>
      ))}
    </ul>
  )
}

// 아직 지원하지 않는 증권사 목록. 첫 화면의 카드 그림(Preview)과 파일 넣는 화면(App)이 쓴다.
export function Unsupported() {
  return (
    <div className="unsupported">
      <p id="unsupported">현재 미지원</p>
      <ul aria-labelledby="unsupported">
        {OTHERS.map((name) => (
          <li key={name}>
            <Name logo={OTHER_LOGO[name]} name={name} />
          </li>
        ))}
      </ul>
    </div>
  )
}
