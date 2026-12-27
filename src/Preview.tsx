// 첫 화면의 예시: 여러 증권사가 결산 카드 한 장으로 모이는 그림. 카드는 진짜 결과 화면과 같은 부품이다.
// 카드 뒷면의 숫자는 모두 가상이다. 유형과 구간 이름은 report.ts의 규칙을 따른다.
import { BrokerList, Unsupported } from './Broker.tsx'
import { TypeCard } from './Cards.tsx'
import type { Proof } from './report.ts'

const PROOFS: Proof[] = [
  { axis: '매수 방식', label: '물타기', say: '살 때 절반 넘게 물타기였어요', note: '산 29번 중 18번' },
  { axis: '보유 기간', label: '스윙', say: '보통 한 달 반쯤 들고 있다가 팔았어요', note: '보유 기간 중앙값 46일' },
]

export default function Preview() {
  return (
    <div className="preview">
      <BrokerList />
      {/* 증권사 세 칸의 가운데에서 카드 한 장으로 모이는 선 */}
      <svg className="merge" viewBox="0 0 300 60" preserveAspectRatio="none" aria-hidden="true">
        <path d="M50 0C50 40 150 20 150 60M150 0V60M250 0C250 40 150 20 150 60" />
      </svg>
      <TypeCard name="물타기 투자자" proofs={PROOFS} />
      <Unsupported />
    </div>
  )
}
