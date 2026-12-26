// 메리츠증권 "거래내역 증명서"(국문 PDF) → Trade[]. 실제 파일 1개(2026년, 77쪽, 607건, 미국 주식만)로 확인한 양식만 다룬다.
import { type Line, maskAccount, type Parsed, type Trade, type Unparsed } from '../schema.ts'
import { englishSide, isEnglish, sure } from './english.ts'

// 한 거래는 두 줄이다. 윗줄은 거래일자(x 27)로 시작하고, 아랫줄은 16~19pt 아래, 다음 거래는 33pt 아래다.
const DATE_X = 60
const BOTTOM_DY = 8
const ROW_DY = 30
const DATE = /^\d{4}\.\d{2}\.\d{2}/

// 글자 열은 왼쪽 x로 가른다: 거래적요·종목코드 103~125, 상대계좌·종목명 169~170(오른쪽 끝 최대 240). 단가는 273부터 시작한다.
const KIND_X = [100, 165]
const NAME_X = [165, 260]
// 숫자는 오른쪽 정렬이고 빈 셀은 Line이 없어서, 순번이 아니라 오른쪽 끝(x + w)으로 가른다.
// 실제 오른쪽 끝: 수량·단가 305~306, 수수료·제세금 337, 거래금액·반영금액 428~429, 유가증권잔고 627, 통화구분 800.
const QTY = [290, 320] // 윗줄 수량, 아랫줄 단가
const FEE = [320, 350] // 윗줄 수수료, 아랫줄 제세금
const AMOUNT = [400, 450] // 윗줄 거래금액, 아랫줄 반영금액
const BALANCE = [600, 650] // 아랫줄 유가증권잔고
const CCY = [780, 820] // 윗줄 통화구분. 원화 거래는 비어 있다.

const NUM = /^-?[\d,]+(\.\d+)?$/
// 공백을 지운 거래적요. 2026년 3월까지는 한 매매가 "…대금" 행 + 입출고 행 두 건이고, 8월부터는 "해외주식 매수" 한 건이다.
const SIDES: Record<string, Trade['side']> = {
  해외주식매수대금: 'BUY',
  해외주식매수: 'BUY',
  해외주식매도대금: 'SELL',
  해외주식매도: 'SELL',
  배당금: 'DIVIDEND',
}
// 국내주식 적요는 실제 파일로 확인하지 못했다. 검산을 통과할 때만 넣는다.
const GUESS: Record<string, Trade['side']> = { 매수: 'BUY', 장내매수: 'BUY', 매도: 'SELL', 장내매도: 'SELL' }

const clean = (s: string) => s.replace(/\s+/g, ' ').trim()
const inside = (n: number, [lo, hi]: number[]) => n >= lo && n < hi

export function isMeritz(pages: Line[][]): boolean {
  const texts = (pages[0] ?? []).map((l) => clean(l.text))
  if (texts.includes('거래내역 증명서') && texts.some((t) => t.includes('메리츠증권'))) return true
  // 영문: 회사 이름과 날짜 열로 판단한다
  return texts.some((t) => /meritz/i.test(t)) && pages.some((ls) => ls.some((l) => l.x < DATE_X && DATE.test(clean(l.text))))
}

function findAccount(pages: Line[][]): string {
  // 쪽마다 머리글에 "계좌번호 : 1234-5678-90  성명-Super365 /성명"으로 가리지 않고 나온다.
  for (const l of pages.flat()) {
    const m = /(?:계좌번호|Account(?: No\.?| Number)?)\s*:\s*([\d-]+)/i.exec(l.text)
    if (m) return maskAccount(m[1])
  }
  return ''
}

export function parseMeritz(pages: Line[][], file: string): Parsed {
  const trades: Trade[] = []
  const unparsed: Unparsed[] = []
  const accountMasked = findAccount(pages)

  pages.forEach((lines, p) => {
    const page = p + 1
    let row = 0
    for (const d of lines) {
      if (d.x >= DATE_X || !DATE.test(clean(d.text))) continue
      row++
      // 쪽 머리글·바닥글은 y가 멀어서 빠진다. 실제 파일에서 거래 두 줄이 쪽을 넘어 갈린 적은 없다.
      const band = lines.filter((l) => l.y >= d.y - BOTTOM_DY && l.y < d.y + ROW_DY)
      const top = band.filter((l) => l.y < d.y + BOTTOM_DY)
      const bottom = band.filter((l) => l.y >= d.y + BOTTOM_DY)
      const text = (ls: Line[], [lo, hi]: number[]) => clean(ls.filter((l) => inside(l.x, [lo, hi])).map((l) => l.text).join(' '))
      const cell = (ls: Line[], range: number[]) => clean(ls.filter((l) => inside(l.x + l.w, range)).map((l) => l.text).join(' '))
      const kind = text(top, KIND_X)
      const ticker = text(bottom, KIND_X)
      const miss = () => unparsed.push({ page, lines: band.map((l) => clean(l.text)) })

      // RP 자동투자(전체의 93%), 예탁금이용료(ENTR), 입출금(종목코드 없음)은 현금 이동이라 거래에 넣지 않는다.
      // 매매·배당 적요인데 종목코드가 없으면(아랫줄이 다음 쪽으로 갈린 경우 등) 버리지 않고 아래에서 돌려준다.
      const known = SIDES[kind.replace(/\s/g, '')]
      const side = known ?? GUESS[kind.replace(/\s/g, '')] ?? englishSide(kind)
      if (/^(슈퍼|Super) ?365/i.test(kind) || (ticker === '' && !side) || ticker === 'ENTR') continue
      const cells = [cell(top, QTY), cell(bottom, QTY), cell(top, FEE), cell(bottom, FEE), cell(top, AMOUNT), cell(bottom, AMOUNT)]
      const ccy = cell(top, CCY) || 'KRW'
      // 날짜 셀이 옆 셀과 한 줄로 붙었거나, 모르는 적요, 없는 종목코드, 빠지거나 붙은 숫자 셀은 추측하지 않고 돌려준다.
      if (clean(d.text).length !== 10 || !side || !ticker || !cells.every((c) => NUM.test(c)) || (ccy !== 'KRW' && ccy !== 'USD')) {
        miss()
        continue
      }
      const [qty, price, fee, tax, grossAmount, netAmount] = cells.map((c) => Number(c.replaceAll(',', '')))
      const tradeDate = clean(d.text).replaceAll('.', '-')
      const code = ticker.replace(/\.[A-Z]+$/, '') // AA.NY → AA (.NY, .OQ, .AX 확인)
      const balance = cell(bottom, BALANCE)
      const balanceQty = NUM.test(balance) ? Number(balance.replaceAll(',', '')) : undefined

      if (side !== 'DIVIDEND' && grossAmount === 0) {
        // 대금 행의 짝(입출고 행). 대금 행은 유가증권잔고가 0이라 보유 수량은 여기서 가져온다. 짝은 쪽을 넘어 찾는다.
        const last = trades.at(-1)
        const pair =
          last && last.balanceQty === undefined && last.side === side && last.tradeDate === tradeDate &&
          last.ticker === code && last.qty === qty && last.price === price
        if (pair && balanceQty !== undefined) last.balanceQty = balanceQty
        else miss()
        continue
      }

      const t: Trade = {
        id: `${file}#${page}-${row}`,
        tradeDate,
        broker: 'MERITZ',
        accountMasked,
        ticker: code,
        name: text(bottom, NAME_X),
        side,
        qty,
        price,
        currency: ccy,
        grossAmount,
        fee,
        tax,
        netAmount, // 원본의 반영금액을 그대로 쓴다. 그래서 검산이 실제 대조가 된다.
        // 배당 행과 대금 행의 유가증권잔고는 0으로 찍혀 보유 수량이 아니다.
        // 영문은 대금 행을 이름으로 가릴 수 없어, 0은 모르는 것으로 둔다.
        ...(side !== 'DIVIDEND' && !kind.endsWith('대금') && balanceQty !== undefined && !(isEnglish(kind) && balanceQty === 0) ? { balanceQty } : {}),
        source: { file, page, row },
      }
      // 원화 거래는 아는 적요여도 실제 파일로 확인하지 못해, 검산을 통과할 때만 넣는다.
      if ((known && ccy === 'USD') || sure(t)) trades.push(t)
      else miss()
    }
  })

  return { trades, unparsed }
}
