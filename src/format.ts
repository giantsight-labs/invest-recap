// 화면에서 같이 쓰는 숫자 표기.
export const DASH = '—'
export const money = (n: number, currency: string, sign = false) =>
  n.toLocaleString('ko-KR', { style: 'currency', currency, currencyDisplay: 'narrowSymbol', signDisplay: sign ? 'exceptZero' : 'auto' })
// 한국 관례: 이익은 빨강, 손실은 파랑
export const tone = (n?: number) => (n === undefined || Math.abs(n) < 1e-9 ? undefined : n > 0 ? 'up' : 'down')
