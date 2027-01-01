// 오류 제보에 담을 글자 가리기. 화면(bug.ts)과 접수 서버(server/index.ts)가 함께 쓴다.
// 남길 것만 정해 두고 나머지는 모두 가린다: 숫자는 9, 영문은 X, 그 밖의 글자는 ○.
// 값이 0인 숫자만 0으로 둔다. 금액이 0인지로 행을 가리는 양식(메리츠)이 있다. 띄어쓰기와 기호, 글자 수는 그대로라 파서가 양식을 알아본다.
import { BROKER, OTHERS } from './schema.ts'

// 거래내역서 양식에 쓰는 말. 낱말 전체가 이 말들로만 이루어져야 남긴다 (해외+주식+매수+대금).
// 종목이나 사람을 가리킬 수 있는 말(나라 이름, 회사 이름 등)은 넣지 않는다.
const FORM = (
  '거래 내역 내역서 명세 명세서 증명서 잔고 현황 유가증권 증권 계좌 번호 계좌번호 계좌명 성명 고객 요청 발급 발급일자 기준 조회 기간 대상 정보 부서 직원 ' +
  '일자 날짜 구분 적요 종목 종목명 종목코드 코드 수량 단가 단위 금액 대금 정산 수수료 제세금 세금 세율 거래세 농특세 소득 주민세 환율 통화 ' +
  '잔액 예수금 예탁금 이용료 원금 원금잔액 변제 변제금 연체 연체합 미수 미수금 미수발생 신용 융자 대주 이자 이율 만기 경과 일수 질권 설정 설정일 상대 원거래 처리 지점 반영 ' +
  '매수 매도 매매 구매 판매 장내 장외 배당 배당금 분배금 입금 출금 입고 출고 입출금 입출고 이체 환전 대체 전환 온주 소수점 권리 분할 병합 감자 증자 유상 무상 상장 폐지 대용 지정 해지 취소 정정 ' +
  '주식 외화 원화 달러 해외 국내 전자 자동 투자 약정 합계 소계 전체 적용 손익 실현 평가'
).split(' ')
const MONEY = ['USD', 'KRW', 'JPY', 'HKD', 'CNY', 'EUR', 'RP']
// 영문 서류에 쓰는 말. 붙여 쓰지 않으므로 낱말 하나가 통째로 같아야 한다.
const ENGLISH =
  /^(?:account|no|number|name|date|period|type|description|transaction|transactions|trade|statement|history|details|overseas|domestic|foreign|stock|stocks|securities|buy|bought|purchase|purchased|sell|sold|sale|dividend|dividends|quantity|price|amount|fee|commission|tax|balance|currency|total|deposit|withdrawal|transfer|interest|exchange|rate|settlement|cancel|credit|debit|regular|f|input|dr|page|of|and)$/i
const PARTS = new Set([...FORM, ...MONEY])
const LONGEST = Math.max(...[...PARTS].map((w) => w.length))
// 낱말이 양식에 쓰는 말들로만 나뉘는지 앞에서부터 한 번씩만 본다.
// 정규식 (?:계좌|번호|계좌번호)+ 는 나누는 방법이 많아, 일부러 길게 만든 글자에 서버가 오래 묶인다.
function isForm(word: string): boolean {
  const ends = [true] // ends[i] = 앞의 i글자가 양식에 쓰는 말로 나뉜다
  for (let i = 1; i <= word.length; i++) {
    ends[i] = false
    for (let n = 1; n <= Math.min(LONGEST, i) && !ends[i]; n++) ends[i] = ends[i - n] && PARTS.has(word.slice(i - n, i))
  }
  return ends[word.length]
}
// 증권사 이름은 '(주)'가 붙은 회사 표기만 남긴다. 이름만 있으면 그 회사 주식을 산 것일 수 있다.
const FIRMS = [...Object.values(BROKER), ...OTHERS].join('|')
// 영문 회사 이름도 Co., Ltd. 같은 말이 붙은 것만 남긴다. 슈퍼365와 ENTR은 메리츠 파서가 현금 이동을 가리는 표시다
const KEEP = new RegExp(`((?:${FIRMS})(?:\\(주\\)|㈜)|(?:\\(주\\)|㈜)(?:${FIRMS})|(?:Kiwoom|Meritz) Securities,? (?:Co|Corp|Inc|Ltd)\\b|슈퍼 ?365|^Super ?365|^ENTR$)`)

const known = (w: string) => w === '및' || isForm(w) || ENGLISH.test(w)

const hide = (s: string) =>
  s.replace(/[A-Z]/g, 'X').replace(/[a-z]/g, 'x').replace(/[^\p{Nd}\p{P}\p{S}\p{Z}\sXx]/gu, '○')

// 날짜·계좌·금액처럼 이어진 숫자는 한 덩어리로 본다. 영문에 붙은 숫자(ISIN 등)는 0도 가린다.
const digits = (s: string) =>
  s.replace(/[\p{Nd},./-]*\p{Nd}[\p{Nd},./-]*/gu, (n, at: number) =>
    /^[0,./-]+$/.test(n) && !/[A-Za-z]/.test((s[at - 1] ?? '') + (s[at + n.length] ?? '')) ? n : n.replace(/\p{Nd}/gu, '9'),
  )

export function maskText(text: string): string {
  const parts = text.split(KEEP)
  const words = parts.filter((_, i) => i % 2 === 0).flatMap((p) => p.match(/\p{L}+/gu) ?? [])
  // 모르는 낱말이 섞인 줄은 아는 낱말도 가린다. "가상 배당 성장"처럼 종목명의 일부일 수 있다.
  const plain = words.every((w) => known(w) || /^[년월일시분]$/.test(w))
  return parts
    .map((raw, i) => {
      if (i % 2) return raw
      const part = digits(raw)
      return part.replace(/\p{L}+|[^\p{L}]+/gu, (w, at: number) => {
        if (/^[년월일시분]$/.test(w)) return /\d$/.test(part.slice(0, at)) ? w : hide(w)
        // "계좌번호 : 값"의 이름표는 값이 가려져도 남긴다
        const label = /^\s*:/.test(part.slice(at + w.length))
        return known(w) && (plain || label) ? w : hide(w)
      })
    })
    .join('')
}
