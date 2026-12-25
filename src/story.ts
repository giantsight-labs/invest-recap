// 보고서 → 장면 카드. 결과 페이지의 장면 카드(buildCards)와 B안 답(storyB.ts)이 쓴다. 순수 함수만 둔다. 보여 줄 값이 없는 장면은 뺀다.
import { money } from './format.ts'
import { type Report, typeName } from './report.ts'

export type Slide = {
  id: 'cover' | 'return' | 'best' | 'hold' | 'win' | 'reentry' | 'type' | 'quick' | 'pyramid' | 'dip' | 'topBuy' | 'topSell'
  kicker: string
  big: string // 다 센 뒤의 글자
  count?: { to: number; fmt: (n: number) => string } // 있으면 0에서 to까지 세어 올린다. fmt(to) === big
  sub: string
  card?: [string, string][] // 유형 카드 뒷면
}

const signed = (n: number) => `${n > 0 ? '+' : ''}${n.toFixed(1)}%`
const round = (unit: string) => (n: number) => `${Math.round(n)}${unit}`

function counted(to: number, fmt: (n: number) => string) {
  return { big: fmt(to), count: { to, fmt } }
}

export function buildStory({ coverage: c, metrics: x, axes, type }: Report): Slide[] {
  const slides: Slide[] = [
    {
      id: 'cover',
      kicker: '나의 투자 연말결산',
      big: c.year === undefined ? '전체' : String(c.year),
      sub: `계좌 ${c.accounts}개, 거래 ${c.trades}건을 돌아봐요.`,
    },
  ]

  // 금액은 달러로만 보여 준다.
  const r = x.realized.find((r) => r.currency === 'USD')
  if (r && r.cost > 0)
    slides.push({
      id: 'return',
      kicker: '판 주식의 수익률',
      ...counted((r.pnl / r.cost) * 100, signed),
      sub: `번 돈 ${money(r.pnl, r.currency, true)}`,
    })

  // 통화가 다르면 번 돈을 견줄 수 없어 뺀다 (보고서 요약 카드와 같은 규칙).
  const top = x.realized.length === 1 ? x.byStock[0] : undefined
  if (top && top.pnl > 0)
    slides.push({ id: 'best', kicker: '가장 많이 번 종목', big: top.name, sub: `번 돈 ${money(top.pnl, top.currency, true)}` })

  if (x.oldestOpen)
    slides.push({
      id: 'hold',
      kicker: '가장 오래 들고 있는 주식',
      ...counted(x.oldestOpen.heldDays, round('일')),
      sub: x.oldestOpen.buy.name,
    })
  else if (x.longest?.holdDays !== undefined)
    slides.push({
      id: 'hold',
      kicker: '가장 오래 들고 있다 판 주식',
      ...counted(x.longest.holdDays, round('일')),
      sub: x.longest.sell.name,
    })

  if (x.wins + x.cuts > 0)
    slides.push({
      id: 'win',
      kicker: '이긴 비율',
      ...counted((x.wins / (x.wins + x.cuts)) * 100, round('%')),
      sub: `수익 매도 ${x.wins}건, 손실 매도 ${x.cuts}건`,
    })

  if (x.reentries > 0)
    slides.push({
      id: 'reentry',
      kicker: '다 팔고 다시 산 횟수',
      ...counted(x.reentries, round('번')),
      sub: x.reentryGap === undefined ? '판 종목을 다시 샀어요.' : `보통 ${Math.round(x.reentryGap)}일 만에 다시 샀어요.`,
    })

  slides.push({
    id: 'type',
    kicker: '올해의 투자 유형',
    big: typeName(type),
    sub: '카드를 누르면 근거가 보여요.',
    card: axes.map((a) => [a.axis, a.label ? `${a.label} · ${a.value}` : '아직 몰라요']),
  })
  return slides
}

// 결과 페이지의 장면 카드: 표지·유형(핵심 카드에 있음)을 빼고, 보유 기간·불타기·물타기·많이 산·판 종목을 더한다.
export function buildCards(report: Report): Slide[] {
  const x = report.metrics
  const cards = buildStory(report).filter((s) => s.id !== 'cover' && s.id !== 'type')
  const at = cards.findIndex((s) => s.id === 'win')
  const extra: Slide[] = []
  if (x.shortest?.holdDays !== undefined)
    extra.push({ id: 'quick', kicker: '가장 빨리 판 주식', ...counted(x.shortest.holdDays, round('일')), sub: x.shortest.sell.name })
  // 보유 기간 카드끼리 붙여 둔다
  cards.splice(at < 0 ? cards.length : at, 0, ...extra)
  const add = (id: 'pyramid' | 'dip', kicker: string, a: Report['metrics']['dips'][number] | undefined, how: string) =>
    a && cards.push({ id, kicker, big: a.name, sub: `평균 단가보다 ${signed(a.gapPct)} ${how} ${a.count}번 더 샀어요` })
  add('pyramid', 'BEST 불타기', x.pyramids[0], '비싸게')
  add('dip', 'BEST 물타기', x.dips[0], '싸게')
  const top = (id: 'topBuy' | 'topSell', kicker: string, t: Report['metrics']['usd']['topBuy']) =>
    t && cards.push({ id, kicker, big: t.name, sub: `${money(t.amount, 'USD')} · ${t.count}번` })
  top('topBuy', '가장 많이 산 종목', x.usd.topBuy)
  top('topSell', '가장 많이 판 종목', x.usd.topSell)
  return cards
}
