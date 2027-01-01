// 증권사별 거래내역서 받는 순서. 파일 넣는 화면(App)이 쓴다. 확인한 것만 적는다.
// 토스: 토스증권 공지(2026년 4월)의 증명서 발급 순서. 키움: 영웅문S# 1.6.50의 메뉴. 메리츠: 메뉴 위치는 확인하지 못해 화면 이름과 번호만 적는다 (open.ts).
import Broker from './Broker.tsx'
import { kiwoomLink, meritzLink, tossLink } from './open.ts'
import { YEAR } from './report.ts'
import { BROKER, type Trade } from './schema.ts'

type Info = { steps: string[]; link: (userAgent: string) => string | null }

const PERIOD = `기간을 **${YEAR}년 1월 1일**부터 오늘까지로 고르기`

const GUIDE: Record<Trade['broker'], Info> = {
  TOSS: {
    steps: ['토스 앱 오른쪽 아래 **증권**', '오른쪽 위 **돋보기**', '**증명서 발급하기** 검색', '**거래내역서** 선택', PERIOD, 'PDF 저장하기'],
    link: tossLink,
  },
  KIWOOM: {
    steps: ['영웅문S# 앱 메뉴에서 **혜택/지원**', '**고객정보**', '**서류발급**', '**거래내역서** 선택', PERIOD, '발급방법은 **이메일**, 메일로 온 PDF 저장하기'],
    link: kiwoomLink,
  },
  MERITZ: {
    steps: ['메리츠 SMART 앱 열기', '메뉴에서 **거래내역증명서 발급** 찾기 (화면 번호 96020)', PERIOD, 'PDF 저장하기'],
    link: meritzLink,
  },
}

// **굵게**만 안다.
const bold = (text: string) => text.split('**').map((s, i) => (i % 2 ? <strong key={i}>{s}</strong> : s))

const IDS = Object.keys(GUIDE) as Trade['broker'][]

// 파일 고르기 아래의 증권사 바로가기. 앱을 열 수 있으면(↗) 발급 화면을 열고, 없으면(↓) 아래의 받는 순서로 간다.
// 주소의 #은 화면을 나누는 데 쓰고 있어 링크 대신 버튼으로 옮긴다.
export function Shortcuts({ more = false }: { more?: boolean }) {
  function show(id: string) {
    const card = document.getElementById(`guide-${id}`)
    card?.closest('details')?.setAttribute('open', '')
    card?.scrollIntoView({ block: 'center' })
    card?.focus({ preventScroll: true })
  }
  return (
    <div className="shortcuts">
      <p className="muted">{more ? '다른 증권사 거래내역서 바로 다운로드하러 가기' : '거래내역서 바로 다운로드하러 가기'}</p>
      <ul>
        {IDS.map((id) => {
          const href = GUIDE[id].link(navigator.userAgent)
          return (
            <li key={id}>
              {href ? (
                <a href={href} aria-label={`${BROKER[id]} 앱에서 거래내역서 받기`}>
                  <Broker id={id} /> <span aria-hidden="true">↗</span>
                </a>
              ) : (
                <button type="button" onClick={() => show(id)} aria-label={`${BROKER[id]} 거래내역서 받는 순서 보기`}>
                  <Broker id={id} /> <span aria-hidden="true">↓</span>
                </button>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

export default function Guide() {
  return (
    <div className="guide">
      <ul className="guide-cards">
        {IDS.map((id) => {
          const href = GUIDE[id].link(navigator.userAgent)
          return (
            <li key={id} id={`guide-${id}`} tabIndex={-1}>
              <h4>
                <Broker id={id} />
              </h4>
              <ol>
                {GUIDE[id].steps.map((s) => (
                  <li key={s}>
                    <span>{bold(s)}</span>
                  </li>
                ))}
              </ol>
              {href && <a href={href}>앱에서 바로 열기</a>}
            </li>
          )
        })}
      </ul>
      <ul className="guide-tips">
        <li>원화든 달러든, 국문이든 영문이든 그대로 넣어 보세요. 읽지 못한 거래가 있으면 알려 드려요.</li>
        <li>
          <strong>
            {YEAR - 1}년이나 그 전에 산 주식을 {YEAR}년에 팔았다면
          </strong> 산 해의 내역서도 함께 넣어 주세요. 산 가격을 알아야 수익을
          계산할 수 있어요.
        </li>
      </ul>
    </div>
  )
}
