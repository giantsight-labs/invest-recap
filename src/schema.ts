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
  source: { file: string; page: number; row: number }
}

// 검산 결과는 저장하지 않고 verify()로 매번 계산한다 (인라인 수정 후 값이 어긋나지 않게).
export type Verify = { status: 'PASS' | 'FAIL' | 'SKIP'; diff: number }

export const BROKER: Record<Trade['broker'], string> = { TOSS: '토스증권', KIWOOM: '키움증권', MERITZ: '메리츠증권' }
