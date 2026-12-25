// 휴대폰에서만 보이는 토스 앱 바로가기. A안(Landing)과 B안(Chat)의 서류 안내 아래에 함께 쓴다.
import { tossLink } from './open.ts'
import { YEAR } from './report.ts'

export default function TossOpen() {
  const href = tossLink(navigator.userAgent)
  if (!href) return null
  return (
    <div className="open">
      <a href={href}>토스 앱에서 거래내역서 받기</a>
      <small>
        토스 앱이 있어야 열려요. 조회 기간은 바꾸지 않아도 돼요. 최근 1년을 받아도 {YEAR}년 거래만 골라서 계산해요.
      </small>
    </div>
  )
}
