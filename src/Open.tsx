// 휴대폰에서만 보이는 증권사 앱 바로가기. 첫 화면(Landing)의 지원 증권사 목록 아래에 쓴다.
import { kiwoomLink, meritzLink, tossLink } from './open.ts'
import { YEAR } from './report.ts'

export default function Open() {
  const toss = tossLink(navigator.userAgent)
  const kiwoom = kiwoomLink(navigator.userAgent)
  const meritz = meritzLink(navigator.userAgent)
  return (
    <>
      {toss && (
        <div className="open">
          <a href={toss}>토스 앱에서 거래내역서 받기</a>
          <small>
            토스 앱이 있어야 열려요. 조회 기간은 바꾸지 않아도 돼요. 최근 1년을 받아도 {YEAR}년 거래만 골라서 계산해요.
          </small>
        </div>
      )}
      {kiwoom && (
        <div className="open">
          <a href={kiwoom}>키움 앱에서 거래내역서 받기</a>
          <small>키움증권 앱(영웅문S#)이 있어야 열려요. 발급방법은 이메일로 골라 주세요.</small>
        </div>
      )}
      {meritz && (
        <div className="open">
          <a href={meritz}>메리츠 앱에서 거래내역 증명서 받기</a>
          <small>메리츠증권 앱(메리츠 SMART)이 있어야 열려요. 국문으로 받아 주세요. 최근 1년을 받아도 {YEAR}년 거래만 골라서 계산해요.</small>
        </div>
      )}
    </>
  )
}
