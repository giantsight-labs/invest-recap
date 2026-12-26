// 영문으로 받은 거래내역서에 대비한다. 토스와 키움의 영문 양식은 아직 실제 파일로 확인하지 못했다 (메리츠는 확인해 meritz.ts가 따로 읽는다).
// 표의 좌표와 숫자 배열이 국문과 같다고 보고 읽되, 검산을 통과한 거래만 넣는다. 나머지는 부르는 쪽이 unparsed로 돌려준다.
import type { Trade } from '../schema.ts'
import { verify } from '../verify.ts'

export const isEnglish = (text: string) => /[a-z]/i.test(text) && !/[가-힣]/.test(text)

// 거래 구분. 취소·세금·환전처럼 매매가 아닐 수 있는 말이 섞이면 추측하지 않는다.
export function englishSide(kind: string): Trade['side'] | undefined {
  if (!isEnglish(kind) || /cancel|correct|tax|fee|currency|\bfx\b|transfer|deposit|withdraw/i.test(kind)) return undefined
  if (/\bdividends?\b/i.test(kind)) return 'DIVIDEND'
  const buy = /\b(buy|bought|purchased?)\b/i.test(kind)
  const sell = /\b(sell|sold|sale)\b/i.test(kind)
  return buy === sell ? undefined : buy ? 'BUY' : 'SELL'
}

// 실제 파일로 확인하지 못한 양식의 거래를 믿어도 되는지. 매매는 거래대금도 수량 × 단가와 맞아야 한다.
export function sure(t: Trade): boolean {
  if (t.side === 'ETC' || verify(t).status !== 'PASS') return false
  return t.side === 'DIVIDEND' ? t.grossAmount > 0 : t.qty > 0 && t.price > 0 && verify({ ...t, fee: 0, tax: 0, netAmount: t.grossAmount }).status === 'PASS'
}
