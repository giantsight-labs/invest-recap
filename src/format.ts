// 화면에서 같이 쓰는 숫자 표기.
export const DASH = '—'
// 부호와 통화 기호 사이(-₩)에서 줄이 끊기지 않게 단어 잇기 문자(U+2060)를 넣는다.
export const money = (n: number, currency: string, sign = false) =>
  n
    .toLocaleString('ko-KR', { style: 'currency', currency, currencyDisplay: 'narrowSymbol', signDisplay: sign ? 'exceptZero' : 'auto' })
    .replace(/^[-+]/, '$&\u2060')
// 한국 관례: 이익은 빨강, 손실은 파랑
export const tone = (n?: number) => (n === undefined || Math.abs(n) < 1e-9 ? undefined : n > 0 ? 'up' : 'down')
