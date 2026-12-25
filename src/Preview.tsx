// 첫 화면의 예시 보고서: 결산 표지 위에 유형 카드를 겹쳐 놓는다. 카드와 금속은 진짜 결과 화면과 같은 부품이다.
// 숫자는 모두 가상이고 오른쪽 예시(Landing의 EXAMPLE)와 같은 사람의 결산이다. 유형과 구간 이름은 report.ts의 규칙을 따른다.
import { Metal, TypeCard } from './Cards.tsx'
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
    <figure className="preview">
      <div className="preview-stage">
        <div className="cover">
          <p>{YEAR}년 내 해외주식 결산</p>
          <dl>
            <dt>총 실현 손익</dt>
            <dd>+$2,392.00</dd>
          </dl>
          <div className="cover-art">
            <Metal shape="rise" />
          </div>
        </div>
        <TypeCard label="올해의 투자 유형" name="하락 매수 투자자" rows={AXES} />
      </div>
      <figcaption>가상 데이터로 만든 예시 보고서예요.</figcaption>
    </figure>
  )
}
