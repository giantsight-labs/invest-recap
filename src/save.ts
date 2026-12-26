// 결산을 이 기기(localStorage)에 저장하고 다시 연다. 사용자가 ‘저장하기’를 눌렀을 때만 쓴다(Save.tsx).
// 계산한 결과가 아니라 거래를 저장하고, 열 때마다 다시 계산한다. 그래서 계산 방식을 고쳐도 옛 결과가 남지 않는다.
// 저장하는 항목을 바꾸면 Save.tsx의 안내와 README.md, CONTRIBUTING.md도 함께 고친다.
import { YEAR } from './report.ts'
import type { Trade } from './schema.ts'
import type { Links } from './stock.ts'

const VERSION = 1 // 저장 형식이 바뀌면 올린다. 다른 버전은 열지 않는다

export type Saved = {
  v: typeof VERSION
  year: number
  at: string // 저장한 때 (ISO)
  unparsed: number // 읽지 못한 거래 수. 원문에는 개인정보가 섞일 수 있어 수만 남긴다
  files: Trade[][]
  links: Links // 사용자가 직접 이은 종목. 종목 키만 들어 있다
}

// 남길 항목만 하나씩 옮겨 적는다. Trade에 항목이 늘어도 여기에 적지 않으면 저장되지 않는다.
export function strip(files: Trade[][]): Trade[][] {
  // 가린 계좌번호도 남기지 않는다. 계좌별 계산은 그대로 되게 계좌마다 다른 이름을 붙인다.
  const accounts = new Map<string, string>()
  const account = (t: Trade) => {
    const k = `${t.broker}|${t.accountMasked}`
    if (!accounts.has(k)) accounts.set(k, `계좌 ${accounts.size + 1}`)
    return accounts.get(k)!
  }
  return files.map((trades, f) =>
    trades.map((t, row): Trade => {
      // 매매·배당·수량 변화가 아닌 행은 이름 칸이 종목명이라고 장담할 수 없어 비운다. 계산에는 건수만 쓴다.
      const stock = t.side !== 'ETC' || t.moved
      return {
        id: `${f + 1}-${row}`,
        tradeDate: t.tradeDate,
        broker: t.broker,
        accountMasked: account(t),
        ticker: stock ? t.ticker : undefined,
        name: stock ? t.name : '',
        side: t.side,
        qty: t.qty,
        price: t.price,
        currency: t.currency,
        grossAmount: t.grossAmount,
        fee: t.fee,
        tax: t.tax,
        netAmount: t.netAmount,
        fxRate: t.fxRate,
        balanceQty: t.balanceQty,
        moved: t.moved,
        source: { file: `파일 ${f + 1}`, page: 0, row },
      }
    }),
  )
}

export function pack(files: Trade[][], links: Links, unparsed: number, at: Date): string {
  return JSON.stringify({ v: VERSION, year: YEAR, at: at.toISOString(), unparsed, files: strip(files), links } satisfies Saved)
}

// broken: 저장한 것이 있지만 형식이나 결산하는 해가 달라 열 수 없다
export function unpack(raw: string | null): Saved | 'broken' | null {
  if (raw === null) return null
  try {
    const s: Partial<Saved> | null = JSON.parse(raw)
    if (s?.v === VERSION && s.year === YEAR && typeof s.at === 'string' && Array.isArray(s.files)) return s as Saved
  } catch {
    // 아래에서 broken으로 답한다
  }
  return 'broken'
}
