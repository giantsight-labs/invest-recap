// 통합 데이터 표준 스키마 (계획서 v1.1 5장)

export type Side = 'BUY' | 'SELL' | 'DIVIDEND' | 'ETC'
export type Currency = 'KRW' | 'USD'

export type Trade = {
  id: string // `파일명#페이지-행`
  tradeDate: string // YYYY-MM-DD
  broker: 'TOSS' | 'KIWOOM' | 'MERITZ'
  accountMasked: string
  ticker?: string // 토스는 ISIN, 메리츠는 거래소 접미사를 뗀 종목코드. 원본에 없으면 비운다
  name: string
  side: Side
  qty: number
  price: number
  currency: Currency
  grossAmount: number // 매매는 qty × price, 배당은 세전 배당금
  fee: number
  tax: number
  netAmount: number
  fxRate?: number // 원본에 표기된 경우에만
  balanceQty?: number // 거래 후 그 종목의 보유 수량. 원본에 표기된 경우에만
  moved?: true // 매매가 아닌데 보유 수량이 바뀐 ETC 행 (액면분할·병합, 입출고). 거래 후 잔고를 주지 않는 증권사만 채운다
  source: { file: string; page: number; row: number }
}

// 검산 결과는 저장하지 않고 verify()로 매번 계산한다 (인라인 수정 후 값이 어긋나지 않게).
export type Verify = { status: 'PASS' | 'FAIL' | 'SKIP'; diff: number }

// PDF 한 쪽의 텍스트 한 줄과 그 좌표. 파서가 MuPDF를 올리는 extract.ts에 기대지 않게 여기에 둔다.
export type Line = { x: number; y: number; w: number; h: number; text: string }

// 숫자 개수가 맞지 않아 값을 추측하지 않고 돌려주는 거래.
export type Unparsed = { page: number; lines: string[] }

// 파서의 반환 값.
export type Parsed = { trades: Trade[]; unparsed: Unparsed[] }

// 읽는 프로그램(MuPDF)을 받지 못했을 때의 오류. 파일이 깨진 것과 구분한다
export const NO_READER = '파일을 읽는 프로그램을 불러오지 못했어요.'

export function maskAccount(account: string): string {
  // 앞 3자리와 끝 2자리만 남긴다: 123-45-678989 → 123-**-****89
  return account.replace(/\d/g, (d, i: number) => (i < 3 || i >= account.length - 2 ? d : '*'))
}

export const BROKER: Record<Trade['broker'], string> = { TOSS: '토스증권', KIWOOM: '키움증권', MERITZ: '메리츠증권' }
// 아직 못 읽는 증권사. 파서를 더하면 여기서 빼고 BROKER에 넣는다.
export const OTHERS = ['한국투자증권', '미래에셋증권', '삼성증권', 'KB증권', 'NH투자증권', '신한투자증권', '하나증권', '대신증권'] as const
export const BROKERS = Object.values(BROKER).join(' · ')
