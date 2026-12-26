// 키움증권 "잔고 및 거래 명세서" → Trade[]. 실제 파일 1개(2026년, 64쪽, 809건, 미국 주식만)로 확인한 양식만 다룬다.
import type { Line, Parsed, Trade, Unparsed } from '../schema.ts'
import { englishSide, isEnglish, sure } from './english.ts'

// 열 경계(x). 거래일자·통화 22, 종목명·거래구분 73, 숫자는 오른쪽 정렬이라 221 이상에서 시작한다.
const NAME_X = 60
const NUM_X = 200
const QTY_END = 290 // 1쪽 잔고 현황의 수량 열 끝

const DATE = /^\d{4}\/\d{2}\/\d{2}$/
const CCY = /^[A-Z]{3}$/
const NUM = /^-?[\d,.]+$/
// "세금외화매도"처럼 매매가 아닌 구분도 있어서 끝말이 아니라 전체가 같아야 한다.
const SIDES: Record<string, Trade['side']> = {
  장내매수: 'BUY',
  매수: 'BUY',
  장내매도: 'SELL',
  매도: 'SELL',
  '배당금(외화)입금': 'DIVIDEND',
  배당금입금: 'DIVIDEND', // ponytail: 원화 배당은 실제 파일로 확인하지 못했다.
}

// 소수점 주식을 온주로 바꾼 행(대체온주전환입고). 이미 산 주식이라 보유 수량은 그대로다.
const SAME_QTY = /온주전환/

// 한 거래는 두 줄이고 줄마다 숫자가 5개다.
// 윗줄: 거래일자, 종목명, 수량, 거래금액, 수수료, 변제/연체합, 예수금
// 아랫줄: 통화, 거래구분, 단가, 거래금액(외), 거래세및농특세, 소득/주민세, 예수금(외)
const COUNT = 5

const num = (s: string) => Number(s.replaceAll(',', ''))
const clean = (s: string) => s.replace(/\s+/g, ' ').trim()

export function isKiwoom(pages: Line[][]): boolean {
  const texts = (pages[0] ?? []).map((l) => clean(l.text))
  if (texts.includes('잔고 및 거래 명세서') && texts.some((t) => t.includes('키움증권'))) return true
  // 영문: 회사 이름과 날짜 열로 판단한다
  return texts.some((t) => /kiwoom/i.test(t)) && pages.some((ls) => ls.some((l) => l.x < NAME_X && DATE.test(clean(l.text))))
}

function findAccount(pages: Line[][]): string {
  // 원본이 이미 가려서 준다: 52**-**64-10[위탁종합]
  const first = pages[0] ?? []
  const i = first.findIndex((l) => clean(l.text) === '계좌번호')
  const account = i < 0 ? first.find((l) => /^\d{2}\*\*-\*\*\d{2}/.test(clean(l.text))) : first[i + 1]
  return clean(account?.text ?? '').replace(/\[.*$/, '')
}

const EPS = 0.000001
const r6 = (n: number) => Math.round(n * 1e6) / 1e6
const nameKey = (s: string) => s.replace(/\s/g, '')

// 1쪽 "유가증권 잔고 현황" → 종목별 보유 수량. 한 줄에 구분(x 22), 종목명(x 86), 수량(x 234)이 있다.
// 잔고는 발급 시각 기준이라, 대상기간이 발급일에 끝날 때만 마지막 거래 뒤의 잔고로 쓸 수 있다. 아니면 undefined.
function findHoldings(pages: Line[][]): Map<string, number> | undefined {
  const first = (pages[0] ?? []).map((l) => ({ ...l, text: clean(l.text) }))
  const issued = first.map((l) => /계좌 정보\D*(\d{4}-\d{2}-\d{2})/.exec(l.text)?.[1]).find(Boolean)
  const until = first.map((l) => /~\s*(\d{4}\/\d{2}\/\d{2})$/.exec(l.text)?.[1]).find(Boolean)
  const title = first.find((l) => l.text.includes('유가증권 잔고 현황'))
  if (!title || !issued || issued !== until?.replaceAll('/', '-')) return undefined
  const held = new Map<string, number>()
  for (const q of first) {
    if (q.y <= title.y || q.x < NUM_X || q.x >= QTY_END || !NUM.test(q.text)) continue
    const name = first.filter((l) => l.x >= NAME_X && l.x < NUM_X && Math.abs(l.y - q.y) < 4).map((l) => nameKey(l.text)).join('')
    if (name) held.set(name, r6((held.get(name) ?? 0) + num(q.text)))
  }
  return held
}

// 잔고 현황에서 거꾸로 세어 매매마다 거래 후 잔고를 채운다. 그래야 조회 기간 전에 산 주식을 판 것을 알아본다.
// 수량이 바뀐 행(moved) 앞은 알 수 없어 비워 둔다. 도중에 0보다 작아지면 잔고를 잘못 짝지은 것이라 그 종목은 채우지 않는다.
// 검산에 실패해 뺀 매매가 있는 종목(skipped)은 거꾸로 센 값이 틀리므로 채우지 않는다.
function fillBalance(trades: Trade[], holdings: Map<string, number>, skipped: Set<string>) {
  const groups = new Map<string, Trade[]>()
  for (const t of trades) groups.set(nameKey(t.name), [...(groups.get(nameKey(t.name)) ?? []), t])
  for (const [name, group] of groups) {
    if (skipped.has(name)) continue
    let held = holdings.get(name) ?? 0 // 잔고 현황에 없으면 다 판 종목이다
    const after: [Trade, number][] = []
    for (const t of group.toReversed()) {
      if (t.moved) break
      if (t.side !== 'BUY' && t.side !== 'SELL') continue
      after.push([t, held])
      held = r6(t.side === 'BUY' ? held - t.qty : held + t.qty)
      if (held < -EPS) break
    }
    if (held >= -EPS) for (const [t, qty] of after) t.balanceQty = qty
  }
}

type Row = { date: string; name: string; ccy: string; kind: string; top: string[]; bottom: string[]; raw: string[] }

export function parseKiwoom(pages: Line[][], file: string): Parsed {
  const trades: Trade[] = []
  const unparsed: Unparsed[] = []
  const accountMasked = findAccount(pages)
  const skipped = new Set<string>()

  pages.forEach((lines, p) => {
    const page = p + 1
    let row = 0
    let cur: Row | null = null

    const close = () => {
      if (!cur) return
      const { name, ccy, kind, top, bottom } = cur
      const side = SIDES[kind] ?? englishSide(kind) ?? 'ETC'
      if (top.length !== COUNT || bottom.length !== COUNT || (ccy !== 'KRW' && ccy !== 'USD')) {
        unparsed.push({ page, lines: cur.raw })
      } else if (name) {
        // 종목명이 없는 줄(원화대용 지정·해지, 예탁금 이자, 세금 환전)은 현금 이동이라 거래에 넣지 않는다.
        // 달러 거래는 거래금액(외), 원화 거래는 거래금액을 쓴다. 원화 매매는 실제 파일로 확인하지 못했다.
        const grossAmount = num(ccy === 'USD' ? bottom[1] : top[1])
        const fee = num(top[2])
        const tax = num(bottom[2]) + num(bottom[3])
        const qty = num(top[0])
        // ponytail: 분할·병합·입출고 행의 실제 이름은 확인하지 못했다. 수량이 있는 모르는 구분은 모두 수량 변화로 본다.
        // 수량이 그대로인 구분이 더 나오면 SAME_QTY에 더한다.
        const moved = side === 'ETC' && qty !== 0 && !SAME_QTY.test(kind)
        const t: Trade = {
          id: `${file}#${page}-${row}`,
          tradeDate: cur.date.replaceAll('/', '-'),
          broker: 'KIWOOM',
          accountMasked,
          name,
          side,
          qty,
          price: num(bottom[0]),
          currency: ccy,
          grossAmount,
          fee,
          tax,
          // 원본에 정산금액 열이 없어서 계산한다. 그래서 검산은 거래금액과 수량×단가를 비교하는 셈이다.
          netAmount: Math.round((grossAmount + (side === 'BUY' ? fee + tax : -fee - tax)) * 100) / 100,
          ...(moved ? { moved } : {}),
          source: { file, page, row },
        }
        // 영문 서류와 원화 매매·배당은 실제 파일로 확인하지 못해, 검산을 통과할 때만 넣는다.
        if ((isEnglish(kind) || (ccy === 'KRW' && side !== 'ETC')) && !sure(t)) {
          unparsed.push({ page, lines: cur.raw })
          skipped.add(nameKey(name))
        } else trades.push(t)
      }
      cur = null
    }

    for (const line of lines) {
      const text = clean(line.text)
      if (line.x < NAME_X && DATE.test(text)) {
        close()
        row++
        cur = { date: text, name: '', ccy: '', kind: '', top: [], bottom: [], raw: [text] }
        continue
      }
      if (!cur) continue // 머리글, 1쪽의 잔고 현황, 닫힌 거래 뒤(쪽 아래 발급 시각)는 표 밖이다.
      cur.raw.push(text)
      if (line.x < NAME_X && CCY.test(text)) cur.ccy = text
      else if (line.x < NUM_X && !NUM.test(text)) {
        if (cur.ccy) cur.kind += text
        else cur.name += text
      } else {
        ;(cur.ccy ? cur.bottom : cur.top).push(text)
        if (cur.bottom.length === COUNT) close()
      }
    }
    close() // 거래는 쪽을 넘어 이어지지 않는다.
  })

  const holdings = findHoldings(pages)
  if (holdings) fillBalance(trades, holdings, skipped)

  return { trades, unparsed }
}
