// 첫 화면의 예시: 여러 증권사가 결산 카드 한 장으로 모이는 그림. 카드는 진짜 결과 화면과 같은 부품이다.
// 카드 뒷면의 숫자는 모두 가상이다. 유형과 구간 이름은 report.ts의 규칙을 따른다.
import { BrokerList, Unsupported } from './Broker.tsx'
import { TypeCard } from './Cards.tsx'
import { YEAR } from './report.ts'

const AXES: [string, string][] = [
  ['매매 빈도', '꾸준한 · 4.2번'],
  ['보유 기간', '중기 · 46일'],
  ['손실 대응', '균형 · 1.12배'],
  ['매수 방식', '하락 매수 · 78%'],
  ['집중도', '분산 · 54.3%'],
]

export default function Preview() {
  return (
    <div className="preview">
      <BrokerList />
      {/* 증권사 세 칸의 가운데에서 카드 한 장으로 모이는 선 */}
      <svg className="merge" viewBox="0 0 300 60" preserveAspectRatio="none" aria-hidden="true">
        <path d="M50 0C50 40 150 20 150 60M150 0V60M250 0C250 40 150 20 150 60" />
      </svg>
      <TypeCard label={`${YEAR}년 투자 유형`} name="하락 매수 투자자" rows={AXES} />
      <Unsupported />
    </div>
  )
}
