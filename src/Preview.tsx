// 첫 화면의 예시: 여러 증권사가 결산 카드 한 장으로 모이는 그림. 카드는 진짜 결과 화면과 같은 부품이다.
// 카드 뒷면의 숫자는 모두 가상이다. 유형과 구간 이름은 report.ts의 규칙을 따른다.
import { BrokerList, Unsupported } from './Broker.tsx'
import { TypeCard } from './Cards.tsx'
import { type Proof, YEAR } from './report.ts'

const PROOFS: Proof[] = [
  { axis: '매수 방식', label: '하락 매수', lead: '18번 중 14번', text: '평균 단가보다 싸게 더 샀어요' },
  { axis: '매매 빈도', label: '꾸준한', lead: '한 달 4.2번', text: '평균 이만큼 사고팔았어요' },
]

export default function Preview() {
  return (
    <div className="preview">
      <BrokerList />
      {/* 증권사 세 칸의 가운데에서 카드 한 장으로 모이는 선 */}
      <svg className="merge" viewBox="0 0 300 60" preserveAspectRatio="none" aria-hidden="true">
        <path d="M50 0C50 40 150 20 150 60M150 0V60M250 0C250 40 150 20 150 60" />
      </svg>
      <TypeCard label={`${YEAR}년 투자 유형`} name="하락 매수 투자자" proofs={PROOFS} />
      <Unsupported />
    </div>
  )
}
