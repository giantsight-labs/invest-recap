// 토스증권 거래내역서 → Trade[]. 실제 파일 2개(달러 주식거래 6쪽 69건, 원화+달러 전체 8쪽 108건)로 확인한 양식만 다룬다.
// 원화+달러로 받으면 원화 표가 먼저, 달러 표가 다음 쪽부터 나온다.
// 원화 표의 주식 매매와 영문 서류는 실제 파일로 확인하지 못했다. 검산을 통과한 거래만 넣고 나머지는 unparsed로 돌려준다.
import { type Line, maskAccount, type Parsed, type Trade, type Unparsed } from '../schema.ts'
import { englishSide, isEnglish, sure } from './english.ts'

// 열 경계(x). 거래일자 57, 거래구분 108, 종목명 173, 숫자 297 이상에서 시작한다.
const SIDE_X = 100
const NAME_X = 170
const NUM_X = 290

const DATE = /^\d{4}\.\d{2}\.\d{2}$/
const USD = /\(\$\s*[\d,.]+\)/g
const NUM = /\d[\d,.]*/g
const ISIN = /\(([A-Z]{2}[A-Z0-9]{9}\d)\)$/
// 국내 종목은 6자리 종목코드일 수도 있다: (005930), (A005930)
const CODE = /\(A?(\d[\dA-Z]{5})\)$/
const SIDES: Record<string, Trade['side']> = { 구매: 'BUY', 판매: 'SELL', 외화증권배당금입금: 'DIVIDEND' }
// 주식과 상관없는 현금 이동이라 거래에 넣지 않는다 (외화이자입금, 외화이자세금출금, 이체입금 확인).
const CASH = /(?:이체|이자|이자세금|환전)(?:입금|출금)$/

// 윗줄(원화) 10개: 환율, 거래수량, 거래대금, 정산금액, 단가, 수수료, 제세금, 변제/연체합, 잔고, 잔액
// 아랫줄(달러) 7개: 거래대금, 정산금액, 단가, 수수료, 제세금, 변제/연체합, 잔액
const KRW_COUNT = 10
const USD_COUNT = 7
// 원화 표의 매매: 거래수량, 거래대금, 정산금액, 단가, 수수료, 제세금, 변제/연체합, 잔고, 잔액. 앞에 환율이 붙어 10개일 수도 있어 뒤에서 센다.
const WON_COUNT = 9
const ROW_DY = 15 // 달러 줄은 날짜보다 10pt 아래다. 그보다 아래의 숫자는 쪽 번호처럼 표 밖이다.

const num = (s: string) => Number(s.replace(/[^\d.]/g, ''))
// 원문은 낱말 사이와 `$` 뒤에 NBSP(U+00A0)를 쓴다. 보통 공백으로 바꾼다.
const clean = (s: string) => s.replace(/\s+/g, ' ').trim()

export function isToss(pages: Line[][]): boolean {
  // 본문에 증권사 이름이 없어서 1쪽 제목과 표 머리글로 판단한다.
  const texts = new Set((pages[0] ?? []).map((l) => clean(l.text)))
  if (texts.has('거래내역서') && texts.has('변제/연체합')) return true
  // 영문: 증권사 이름이 없어 표 모양으로 판단한다. 날짜로 시작하고 `($ 1.00)`이 일곱 개씩 붙는 표는 토스뿐이다.
  const first = pages[0] ?? []
  const dollars = first.filter((l) => l.x >= NUM_X && /^\(\$ ?[\d,.]+\)$/.test(clean(l.text))).length
  return !texts.has('변제/연체합') && ![...texts].some((t) => /[가-힣]{2}증권|kiwoom|meritz/i.test(t)) && dollars >= USD_COUNT && first.some((l) => l.x < SIDE_X && DATE.test(clean(l.text)))
}

function findAccount(pages: Line[][]): string {
  const first = pages[0] ?? []
  const i = first.findIndex((l) => clean(l.text) === '계좌 번호')
  const account = i < 0 ? first.find((l) => /^\d{3}-\d{2}-\d{6}$/.test(clean(l.text))) : first[i + 1]
  return maskAccount(clean(account?.text ?? ''))
}

export function parseToss(pages: Line[][], file: string): Parsed {
  const trades: Trade[] = []
  const unparsed: Unparsed[] = []
  const accountMasked = findAccount(pages)

  pages.forEach((lines, p) => {
    const page = p + 1
    let row = 0
    // 날짜 셀부터 다음 날짜 셀 전까지가 한 거래다. y 좌표로 묶지 않는다.
    let cur: { y: number; date: string; side: string; name: string; krw: string[]; usd: string[]; raw: string[] } | null = null

    const close = () => {
      if (!cur) return
      const { date, side: kind, krw, usd } = cur
      // 영문 서류에서 종목명이 없는 행은 이자나 이체다
      if (CASH.test(kind) || (isEnglish(kind) && !cur.name)) {
        cur = null
        return
      }
      if (usd.length === 0 && (krw.length === WON_COUNT || krw.length === WON_COUNT + 1)) {
        const [qty, grossAmount, netAmount, price, fee, tax, , balanceQty] = krw.slice(-WON_COUNT).map(num)
        const code = ISIN.exec(cur.name) ?? CODE.exec(cur.name)
        const t: Trade = {
          id: `${file}#${page}-${row}`,
          tradeDate: date.replaceAll('.', '-'),
          broker: 'TOSS',
          accountMasked,
          ticker: code?.[1],
          name: cur.name.replace(code?.[0] ?? '', '').trim(),
          side: SIDES[kind] ?? englishSide(kind) ?? 'ETC',
          qty,
          price,
          currency: 'KRW',
          grossAmount,
          fee,
          tax,
          netAmount,
          balanceQty,
          source: { file, page, row },
        }
        if (t.side !== 'DIVIDEND' && t.name && sure(t)) trades.push(t)
        else unparsed.push({ page, lines: cur.raw })
      } else if (krw.length !== KRW_COUNT || usd.length !== USD_COUNT || (isEnglish(kind) && !englishSide(kind))) {
        unparsed.push({ page, lines: cur.raw })
      } else {
        const isin = ISIN.exec(cur.name)
        const side = SIDES[kind] ?? englishSide(kind) ?? 'ETC'
        const tax = num(usd[4])
        // 배당 행의 거래대금은 정산금액과 같은 세후 금액이다 (잔액이 늘어난 만큼과 같다). 세금을 더해 세전으로 되돌린다.
        const grossAmount = side === 'DIVIDEND' ? Math.round((num(usd[0]) + tax) * 1e6) / 1e6 : num(usd[0])
        const t: Trade = {
          id: `${file}#${page}-${row}`,
          tradeDate: date.replaceAll('.', '-'),
          broker: 'TOSS',
          accountMasked,
          ticker: isin?.[1], // 원본에 있는 식별자는 ISIN뿐이다.
          name: cur.name.replace(ISIN, '').trim(),
          side,
          qty: num(krw[1]),
          price: num(usd[2]),
          currency: 'USD',
          grossAmount,
          fee: num(usd[3]),
          tax,
          netAmount: num(usd[1]),
          fxRate: num(krw[0]),
          ...(side === 'DIVIDEND' ? {} : { balanceQty: num(krw[8]) }), // 배당 행의 잔고는 0으로 찍혀 보유 수량이 아니다
          source: { file, page, row },
        }
        if (isEnglish(kind) && !sure(t)) unparsed.push({ page, lines: cur.raw })
        else trades.push(t)
      }
      cur = null
    }

    for (const line of lines) {
      const text = clean(line.text)
      if (line.x < SIDE_X && DATE.test(text)) {
        close()
        row++
        cur = { y: line.y, date: text, side: '', name: '', krw: [], usd: [], raw: [text] }
        continue
      }
      if (!cur) continue // 첫 날짜 셀 이전(머리글)과 닫힌 거래 뒤(쪽 번호, 발급일자)는 표 밖이다.
      if (line.x >= NUM_X && line.y > cur.y + ROW_DY) continue
      cur.raw.push(text)
      if (line.x < NAME_X) cur.side ||= text
      else if (line.x < NUM_X) cur.name += text
      else {
        // 환율과 수량이 `1,453.40 0.403705`처럼 한 줄로 합쳐지기도 해서 숫자를 다시 뽑아 센다.
        cur.usd.push(...(text.match(USD) ?? []))
        cur.krw.push(...(text.replace(USD, '').match(NUM) ?? []))
        if (cur.krw.length === KRW_COUNT && cur.usd.length === USD_COUNT) close()
      }
    }
    close() // 거래는 쪽을 넘어 이어지지 않는다고 본다.
  })

  return { trades, unparsed }
}
