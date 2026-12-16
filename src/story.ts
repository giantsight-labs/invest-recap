// 보고서 → 연말결산 스토리 장면. 순수 함수만 둔다. 보여 줄 값이 없는 장면은 뺀다.
import { money } from './format.ts'
import type { Report } from './report.ts'

export type Slide = {
  id: 'cover' | 'return' | 'best' | 'hold' | 'win' | 'reentry' | 'type'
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

export function buildStory({ coverage: c, metrics: x, axes }: Report): Slide[] {
  const slides: Slide[] = [
    {
      id: 'cover',
      kicker: '나의 투자 연말결산',
      big: c.year === undefined ? '전체' : String(c.year),
      sub: `계좌 ${c.accounts}개, 거래 ${c.trades}건을 돌아봐요.`,
    },
  ]

  // 통화가 둘 이상이면 원화로 환산한 값이 있을 때만 하나로 보여 준다.
  const r = x.realized.length === 1 ? x.realized[0] : x.realizedKrw && { currency: 'KRW', ...x.realizedKrw }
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

  const label = (axis: string) => axes.find((a) => a.axis === axis)?.label
  slides.push({
    id: 'type',
    kicker: '올해의 투자 유형',
    big: [label('매매 빈도'), label('보유 기간'), '투자자'].filter(Boolean).join(' '),
    sub: '카드를 누르면 뒤집혀요.',
    card: axes.map((a) => [a.axis, a.label ?? '표본 부족']),
  })
  return slides
}
