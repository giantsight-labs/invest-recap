import type { Trade, Verify } from './schema.ts'

// 허용 오차 초기값. 실제 파일로 조정한다 (계획서 v1.1 5장).
const TOLERANCE = { KRW: 1, USD: 0.01 }
// 달러 단가는 소수 4자리로 반올림해 찍힌다(키움·메리츠). 한 주에 최대 0.00005달러씩 어긋나 수량이 많을수록 커진다.
const PRICE_ROUNDING = { KRW: 0, USD: 0.00005 }

export function verify(t: Trade): Verify {
  if (t.side === 'ETC') return { status: 'SKIP', diff: 0 }
  const expected =
    t.side === 'BUY'
      ? t.qty * t.price + t.fee + t.tax
      : t.side === 'SELL'
        ? t.qty * t.price - t.fee - t.tax
        : t.grossAmount - t.fee - t.tax
  // 부동소수점 잡음을 없애려고 0.01 단위로 반올림한 뒤 비교한다.
  const diff = Math.round((t.netAmount - expected) * 100) / 100
  const rounding = t.side === 'DIVIDEND' ? 0 : t.qty * PRICE_ROUNDING[t.currency]
  return { status: Math.abs(diff) <= TOLERANCE[t.currency] + rounding ? 'PASS' : 'FAIL', diff }
}
