// 가상 샘플 PDF 생성: `npm run sample` → public/sample.pdf
// 토스증권 달러 거래내역서 양식을 흉내 낸 가상 데이터다. 성명·계좌·종목·ISIN·금액이 모두 지어낸 값이다.
// 좌표는 test/fixtures/toss-usd.json(실제 파일의 좌표)을 따른다.
import { writeFileSync } from 'node:fs'
import * as mupdf from 'mupdf'

export const SAMPLE_PASSWORD = '900101'

const STOCKS = {
  E: { name: '가상전자', isin: 'US00000A1011' },
  M: { name: '가상모터스', isin: 'US00000B2022' },
  L: { name: '가상 반도체 3배 레버리지 ETF', isin: 'US00000C3033' },
  B: { name: '가상바이오', isin: 'US00000D4044' },
  C: { name: '가상 나스닥100(합성) 커버드콜 ETF', isin: 'US00000E5055' },
  S: { name: '가상소프트', isin: 'US00000F6066' },
}
type Key = keyof typeof STOCKS
const PRIOR: Partial<Record<Key, number>> = { E: 12 } // 조회 기간 전에 산 보유분
const START_CASH = 3500 // 첫 거래 전 달러 잔액

// 날짜, 구분, 종목, 수량, 단가(달러), 환율. 나머지 열은 아래에서 계산한다.
type Row = [string, '구매' | '판매', Key, number, number, number]
const ROWS: Row[] = [
  ['2025.01.06', '판매', 'E', 4, 136.5, 1466.8],
  ['2025.01.06', '구매', 'S', 5, 210.4, 1466.8],
  ['2025.01.15', '구매', 'B', 8, 45.2, 1458.3],
  ['2025.01.22', '구매', 'L', 20, 31.15, 1440.5],
  ['2025.01.24', '판매', 'L', 20, 33.4, 1437.2],
  ['2025.02.03', '구매', 'B', 6, 39.8, 1462.1],
  ['2025.02.11', '구매', 'M', 0.512345, 80.123456, 1453.4],
  ['2025.02.18', '구매', 'S', 3, 228.9, 1443],
  ['2025.03.04', '구매', 'L', 15, 29.6, 1461.5],
  ['2025.03.07', '판매', 'L', 15, 27.9, 1463.8],
  ['2025.03.14', '구매', 'B', 10, 35.1, 1452.6],
  ['2025.03.26', '구매', 'C', 10, 52.4, 1466.9],
  ['2025.04.04', '판매', 'B', 24, 33.2, 1467.4],
  ['2025.04.09', '구매', 'E', 3, 118.3, 1484.1],
  ['2025.04.09', '구매', 'M', 1.25, 62.4, 1484.1],
  ['2025.04.22', '구매', 'L', 25, 22.8, 1432.7],
  ['2025.04.28', '판매', 'L', 25, 26.1, 1435.9],
  ['2025.05.13', '구매', 'E', 2, 129.8, 1398.2],
  ['2025.05.20', '판매', 'S', 4, 241.6, 1393.5],
  ['2025.06.02', '구매', 'C', 5, 54.1, 1376.8],
  ['2025.06.16', '구매', 'B', 15, 30.25, 1361.4],
  ['2025.06.27', '판매', 'E', 8, 142.7, 1360.8],
  ['2025.07.08', '구매', 'M', 0.835, 71.2, 1371.2],
  ['2025.07.21', '판매', 'B', 15, 26.4, 1383.6],
  ['2025.08.05', '구매', 'L', 30, 34.7, 1388.9],
  ['2025.08.07', '판매', 'L', 30, 33.85, 1390.1],
  ['2025.08.19', '구매', 'S', 2, 198.3, 1394.5],
  ['2025.09.03', '판매', 'M', 1, 78.9, 1391.7],
  ['2025.09.15', '판매', 'C', 6, 57.8, 1389.2],
  ['2025.09.25', '구매', 'E', 1.5, 151.2, 1402.6],
  ['2025.10.10', '구매', 'B', 12, 28.1, 1423.5],
  ['2025.10.20', '판매', 'S', 4, 183.4, 1426.1],
  ['2025.10.28', '구매', 'C', 4, 55.6, 1432.5],
  ['2025.11.06', '구매', 'B', 8, 24.9, 1453.2],
  ['2025.11.14', '판매', 'E', 3, 158.4, 1461.7],
  ['2025.11.24', '구매', 'L', 20, 41.3, 1475.8],
  ['2025.12.01', '판매', 'L', 20, 44.05, 1470.4],
  ['2025.12.09', '판매', 'B', 20, 27.6, 1468.9],
  ['2025.12.18', '구매', 'M', 0.403705, 92.15, 1474.3],
  ['2025.12.30', '구매', 'S', 1, 176.2, 1434.9],
]

const r2 = (n: number) => Math.round(n * 100) / 100
const r6 = (n: number) => Math.round(n * 1e6) / 1e6
const NBSP = ' '
const fmt = (n: number, min: number, max: number) =>
  n.toLocaleString('en-US', { minimumFractionDigits: min, maximumFractionDigits: max })
const qtyText = (n: number) => fmt(n, 0, 6)
const usdText = (n: number) => `($${NBSP}${fmt(n, 2, 6)})`

// 거래 한 줄의 원화 10칸과 달러 7칸 (src/toss.ts의 열 순서).
function cells(rows: Row[]) {
  const held: Record<string, number> = { ...PRIOR }
  let cash = START_CASH
  return rows.map(([date, side, key, qty, price, fx]) => {
    const gross = r6(qty * price)
    const fee = r2(gross * 0.001)
    const tax = side === '판매' ? r2(gross * 0.0000278) : 0
    const net = side === '구매' ? r2(gross + fee + tax) : r2(gross - fee - tax)
    held[key] = r6((held[key] ?? 0) + (side === '구매' ? qty : -qty))
    cash = r2(cash + (side === '구매' ? -net : net))
    if (held[key] < 0 || cash < 0) throw new Error(`${date} ${key}: 잔고나 잔액이 음수다`)
    const won = (n: number) => Math.round(n * fx).toLocaleString('en-US')
    const usd = [gross, net, price, fee, tax, 0, cash]
    return {
      date,
      side,
      stock: STOCKS[key],
      krw: [fmt(fx, 2, 2), qtyText(qty), ...usd.slice(0, 6).map(won), qtyText(held[key]), won(cash)],
      usd: usd.map(usdText),
    }
  })
}

// 좌표는 위에서 잰 값(추출 결과와 같은 방향)으로 받고, PDF 좌표로 바꿔 쓴다.
const W = 842
const H = 595
const helvetica = new mupdf.Font('Helvetica')
const HANGUL = /([ᄀ-ᇿ㄰-㆏가-힣]+)/

function width(s: string, size: number) {
  let w = 0
  for (const ch of s) w += HANGUL.test(ch) ? 1 : helvetica.advanceGlyph(helvetica.encodeCharacter(ch.codePointAt(0)!))
  return w * size
}

// 한글은 CJK 폰트(/K, UTF-16 코드), 나머지는 Helvetica(/F, Latin 1바이트)로 쓴다.
function text(x: number, top: number, s: string, size: number) {
  const runs = s
    .replaceAll(' ', NBSP)
    .split(HANGUL)
    .filter(Boolean)
    .map((run) => {
      if (HANGUL.test(run)) {
        const hex = [...run].map((c) => c.charCodeAt(0).toString(16).padStart(4, '0')).join('')
        return `/K ${size} Tf <${hex}> Tj`
      }
      const lit = [...run].map((c) => (c === NBSP ? '\\240' : /[()\\]/.test(c) ? `\\${c}` : c)).join('')
      return `/F ${size} Tf (${lit}) Tj`
    })
  return `BT 1 0 0 1 ${x.toFixed(2)} ${(H - top - size).toFixed(2)} Tm ${runs.join(' ')} ET`
}
const right = (edge: number, top: number, s: string, size: number) => text(edge - width(s, size), top, s, size)

const HEAD: [number, string][] = [
  [57, '거래일자'], [108, '거래구분'], [173, '종목명(종목코드)'], [313, '환율'], [337, '거래수량'],
  [403, '거래대금'], [468, '정산금액'], [532, '단가'], [569, '수수료'], [613, '제세금'],
  [642, '변제/연체합'], [706, '잔고'], [772, '잔액'],
]
// 숫자 칸의 오른쪽 끝. 윗줄 원화 10칸, 아랫줄 달러 7칸.
const KRW_RIGHT = [333, 368, 439, 505, 550, 599, 634, 676, 722, 793]
const USD_RIGHT = [431, 500, 551, 591, 634, 678, 788]
const FIRST_ROW = [350, 112] // 1쪽, 2쪽부터
const ROW_GAP = 25
const PER_PAGE = [9, 19]

function cover(): string[] {
  return [
    text(57, 58, '거래내역서', 20),
    text(57, 100, '발급번호', 9),
    text(104, 100, '20260102-000-00-N000001', 9),
    text(57, 179, '요청 고객', 10),
    text(57, 217, '성명', 8),
    text(178, 217, '홍길동', 8),
    text(57, 237, '계좌 번호', 8),
    text(178, 237, '123-45-678989', 8),
    text(428, 179, '발급기준', 10),
    text(428, 217, '종목', 8),
    text(509, 217, '전체', 8),
    text(428, 237, '원화-외화 거래구분', 8),
    text(509, 237, '달러', 8),
    text(428, 257, '거래구분', 8),
    text(509, 257, '주식거래', 8),
    text(428, 277, '조회 기간', 8),
    text(509, 277, '2025년 1월 1일 ~ 2025년 12월 31일', 8),
    text(57, 289, '달러 거래내역', 10),
    right(793, 293, '수량단위 : 주, 달러 | 금액단위 : 원, 달러', 6),
  ]
}

export function makeSamplePdf(): Uint8Array {
  const all = cells(ROWS)
  const pages: (typeof all)[] = [all.slice(0, PER_PAGE[0])]
  for (let i = PER_PAGE[0]; i < all.length; i += PER_PAGE[1]) pages.push(all.slice(i, i + PER_PAGE[1]))

  const doc = new mupdf.PDFDocument()
  const resources = doc.addObject({
    Font: { F: doc.addSimpleFont(helvetica), K: doc.addCJKFont(helvetica, 'ko', 0, false) },
  })
  pages.forEach((rows, p) => {
    const first = p === 0
    const headY = first ? 325 : 87
    const ops = [right(789, 51, `${p + 1} / ${pages.length}`, 9), ...(first ? cover() : [])]
    ops.push(...HEAD.map(([x, s]) => text(x, headY, s, 7)))
    rows.forEach((r, i) => {
      const y = FIRST_ROW[first ? 0 : 1] + i * ROW_GAP
      ops.push(text(57, y, r.date, 7), text(108, y, r.side, 7))
      const full = `${r.stock.name}(${r.stock.isin})`
      // 긴 종목명은 원본처럼 ISIN을 다음 줄로 내린다.
      if (width(full, 7) <= 110) ops.push(text(173, y, full, 7))
      else ops.push(text(173, y, r.stock.name, 7), text(173, y + 10, `(${r.stock.isin})`, 7))
      r.krw.forEach((s, c) => {
        ops.push(right(KRW_RIGHT[c], y, s, 7))
        if (c >= 2 && c !== 8) ops.push(right(USD_RIGHT[c < 8 ? c - 2 : 6], y + 10, r.usd[c < 8 ? c - 2 : 6], 5))
      })
    })
    if (p === pages.length - 1) {
      const y = FIRST_ROW[first ? 0 : 1] + rows.length * ROW_GAP + 50
      ops.push(text(57, y, '발급일자', 9), text(104, y, '2026년 1월 2일 9시 0분', 9))
    }
    doc.insertPage(-1, doc.addPage([0, 0, W, H], 0, resources, ops.join('\n')))
  })
  const pw = SAMPLE_PASSWORD
  // asUint8Array는 WASM 메모리를 가리키는 뷰라서 복사해 둔다.
  return doc.saveToBuffer(`encrypt=aes-256,user-password=${pw},owner-password=${pw}`).asUint8Array().slice()
}

if (import.meta.main) {
  writeFileSync('public/sample.pdf', makeSamplePdf())
  console.log('public/sample.pdf 생성')
}
