// 결과를 한 화면에 하나씩 보여 주고, 끝나면 결과 리포트에서 모두 모아 보여 준다. 순수 함수만 둔다.
// 보여 줄 값이 없는 화면은 뺀다. 종목 별명(효자·눈물·최애)은 친근하게, 숫자 이름과 유형은 담백하게 쓴다.
import { DASH, money } from './format.ts'
import { type Report, RULES, typeName } from './report.ts'
import type { Currency } from './schema.ts'

// 화면의 금속 그림. metal.ts의 Shape 중 하나여야 한다 (Funnel.tsx가 Metal에 넘길 때 확인된다).
// metal.ts는 브라우저 전용이라 테스트가 읽는 이 파일에서는 가져오지 않는다.
type Art = 'orb' | 'rise' | 'sink' | 'star' | 'hourglass' | 'ring' | 'band'
export type Row = { label?: string; value: string; caption?: string; tone?: 'up' | 'down' }
export type Step = {
  id: 'type' | 'trades' | 'grade' | 'costs' | 'best' | 'tears' | 'favorite' | 'steady' | 'exits' | 'hold' | 'adds'
  group?: '성적' | '종목' | '습관' // 결과 리포트의 묶음. 유형은 리포트 맨 위 카드에 있어 묶음이 없다
  title: string
  shape: Art
  rows: Row[] // 크게 보여 주는 값
  stats?: Row[][] // 그 아래 중간 크기 값. 묶음마다 한 줄
  notes: string[] // 뜻을 풀어 쓴 문장
  basis?: string[] // "계산 기준 보기"에 적는 규칙
  card?: [string, string][] // 유형 카드 뒷면
  summary: string // 결과 리포트의 한 줄
}

const signed = (n: number) => `${n > 0 ? '+' : ''}${n.toFixed(1)}%`
const tone = (n: number) => (Math.abs(n) < 1e-9 ? undefined : n > 0 ? 'up' : 'down')
const CCY: Record<Currency, string> = { USD: '달러', KRW: '원화' }
const day = (n: number) => (Math.round(n) === 0 ? '당일' : `${Math.round(n)}일`)

export function buildFunnel(report: Report): Step[] {
  const { metrics: x, axes, type, subtype } = report
  const steps: Step[] = []
  const many = x.realized.length > 1 // 통화가 둘이면 금액을 통화마다 따로 적는다

  // 1. 유형을 먼저 보여 주고 뒤의 화면이 근거가 된다. 유형이 없으면 이 화면을 빼고 매매부터 시작한다.
  if (type)
    steps.push({
      id: 'type',
      title: '올해의 투자 유형',
      shape: 'orb',
      rows: [{ label: subtype && `${subtype.label} 성향의`, value: typeName(type) }],
      notes: [`${type.label} · ${type.basis}`, ...(subtype ? [`${subtype.label} · ${subtype.basis}`] : [])],
      basis: [
        '매매 빈도, 보유 기간, 손실 대응, 매수 방식, 집중도 다섯 가지를 봐요.',
        '가장 뚜렷한 것이 유형이고, 그다음으로 뚜렷한 것이 보조 성향이에요.',
        '금융회사의 투자성향 진단이나 투자 권유가 아니에요.',
      ],
      card: axes.map((a) => [a.axis, a.label ? `${a.label}${a.value ? ` · ${a.value}` : ''}` : '아직 몰라요']),
      summary: subtype ? `${subtype.label} 성향의 ${typeName(type)}` : typeName(type),
    })

  // 2. 금액은 달러 거래만 더한 값이다 (report.ts usd)
  const usd = x.usd.buy > 0 || x.usd.sell > 0
  const only = x.mixed ? ' (달러 거래)' : ''
  steps.push({
    id: 'trades',
    group: '성적',
    title: '올해의 매매',
    shape: 'band',
    rows: [
      { label: '매수 횟수', value: `${x.buys}번` },
      { label: '매도 횟수', value: `${x.sells}번` },
    ],
    stats: [
      [
        { label: '거래 종목', value: `${x.tickers}개` },
        ...(usd
          ? [
              { label: `총 매수 금액${only}`, value: money(x.usd.buy, 'USD') },
              { label: `총 매도 금액${only}`, value: money(x.usd.sell, 'USD') },
            ]
          : []),
      ],
    ],
    notes: ['같은 날 같은 종목을 나눠 사거나 팔면 한 번으로 세요.'],
    summary: `매수 ${x.buys}번 · 매도 ${x.sells}번 · 종목 ${x.tickers}개`,
  })

  // 3. 총 실현 손익과 실현 수익률은 다른 숫자라 이름과 뜻을 따로 적는다
  if (x.realized.length) {
    const main = x.realized.find((r) => r.currency === 'USD') ?? x.realized[0]
    const krw = !many && main.currency === 'USD' ? x.realizedKrw : undefined
    steps.push({
      id: 'grade',
      group: '성적',
      title: '올해의 성적표',
      shape: tone(main.pnl) === 'up' ? 'rise' : tone(main.pnl) === 'down' ? 'sink' : 'orb',
      rows: x.realized.flatMap((r): Row[] => [
        {
          label: `총 실현 손익${many ? ` (${CCY[r.currency]})` : ''}`,
          value: money(r.pnl, r.currency, true),
          caption: '올해 매도로 확정한 총 손익',
          tone: tone(r.pnl),
        },
        {
          label: `실현 수익률${many ? ` (${CCY[r.currency]})` : ''}`,
          value: signed((r.pnl / r.cost) * 100),
          caption: '매도 완료된 매매의 수익률',
          tone: tone(r.pnl),
        },
      ]),
      stats: krw && [[{ label: '원화로 본 실현 손익', value: money(Math.round(krw.pnl), 'KRW', true) }]],
      notes: ['아직 들고 있는 주식의 손익은 넣지 않았어요.'],
      basis: [
        '총 실현 손익 = 판 금액 − 그 주식을 살 때 든 돈. 수수료와 세금을 반영했어요.',
        '실현 수익률 = 총 실현 손익 ÷ 판 주식을 살 때 든 돈.',
        '먼저 산 주식부터 판 것으로 봐요 (선입선출).',
        '계좌 전체 수익률과는 다른 숫자예요. 계좌 수익률은 평가액과 입출금을 알아야 계산할 수 있어요.',
        ...(krw ? ['원화 금액은 산 날과 판 날의 환율로 바꿨어요.'] : []),
        ...(x.unpriced > 0 ? [`얼마에 샀는지 모르는 매도 ${x.unpriced}번은 뺐어요.`] : []),
      ],
      summary: x.realized.map((r) => `${money(r.pnl, r.currency, true)} · ${signed((r.pnl / r.cost) * 100)}`).join(' / '),
    })
  }

  // 4. 나간 돈과 들어온 돈
  const fees = x.fees.filter((f) => f.fee + f.tax > 0)
  if (fees.length || x.dividends.length) {
    const fee = fees.length ? fees.map((f) => money(f.fee + f.tax, f.currency)).join(' · ') : money(0, x.currency)
    const dividend = x.dividends.length ? x.dividends.map((d) => money(d.net, d.currency)).join(' · ') : '없음'
    steps.push({
      id: 'costs',
      group: '성적',
      title: '수수료와 배당금',
      shape: 'orb',
      rows: [
        { label: '총 수수료', value: fee, caption: '사고팔 때 낸 수수료와 세금' },
        { label: '총 배당금', value: dividend, caption: x.dividends.length ? '세금을 떼고 받은 금액' : '올해 받은 배당금이 없어요' },
      ],
      stats: x.mixed || !x.feeRatio ? undefined : [[{ label: '거래 금액 중 수수료', value: `${(x.feeRatio * 100).toFixed(2)}%` }]],
      notes: ['수수료는 총 실현 손익에 이미 반영했고, 배당금은 넣지 않았어요.'],
      summary: `수수료 ${fee} · 배당금 ${dividend}`,
    })
  }

  // 5~6. 통화가 다르면 손익을 견줄 수 없어 종목 순위를 내지 않는다. byStock은 실현 손익이 큰 순서다.
  const best = many ? undefined : x.byStock[0]
  const worst = many ? undefined : x.byStock.at(-1)
  const stock = (s: NonNullable<typeof best>): Row[][] => [
    [
      { label: '실현 손익', value: money(s.pnl, s.currency, true), tone: tone(s.pnl) },
      { label: '실현 수익률', value: signed((s.pnl / s.cost) * 100), tone: tone(s.pnl) },
    ],
  ]
  if (best && best.pnl > 0)
    steps.push({
      id: 'best',
      group: '종목',
      title: '효자 종목',
      shape: 'star',
      rows: [{ value: best.name }],
      stats: stock(best),
      notes: ['올해 가장 많이 번 종목이에요.'],
      summary: `${best.name} · ${money(best.pnl, best.currency, true)}`,
    })
  if (worst && worst.pnl < 0)
    steps.push({
      id: 'tears',
      group: '종목',
      title: '눈물의 종목',
      shape: 'sink',
      rows: [{ value: worst.name }],
      stats: stock(worst),
      notes: ['올해 가장 많이 잃은 종목이에요.'],
      summary: `${worst.name} · ${money(worst.pnl, worst.currency, true)}`,
    })

  // 7. 사고 한 번 판 것이 전부면 최애라고 부르지 않는다
  const most = x.mostTraded[0]
  if (most && most.trades >= 3)
    steps.push({
      id: 'favorite',
      group: '종목',
      title: '최애 종목',
      shape: 'ring',
      rows: [{ value: most.name }],
      stats: [
        [
          { label: '사고판 횟수', value: `${most.trades}번` },
          { label: '거래 금액', value: money(most.amount, most.currency) },
        ],
      ],
      notes: ['올해 가장 자주 사고판 종목이에요.', ...(best && best.pnl > 0 && best.name === most.name ? ['효자 종목과 같아요.'] : [])],
      summary: `${most.name} · ${most.trades}번`,
    })

  // 8.
  if (x.steady)
    steps.push({
      id: 'steady',
      group: '종목',
      title: '꾸준히 산 종목',
      shape: 'hourglass',
      rows: [{ value: x.steady.name }],
      stats: [
        [
          { label: '산 달', value: `${x.steady.months}달` },
          { label: '산 횟수', value: `${x.steady.count}번` },
          { label: '산 금액', value: money(x.steady.amount, x.steady.currency) },
        ],
      ],
      notes: ['올해 가장 여러 달에 걸쳐 산 종목이에요.'],
      basis: [`${RULES.steadyMonths}달 이상에 걸쳐 산 종목이 있을 때만 보여 줘요.`, '산 달 수가 같으면 산 횟수, 산 금액이 큰 쪽이에요.'],
      summary: `${x.steady.name} · ${x.steady.months}달 · ${x.steady.count}번`,
    })

  // 9.
  if (x.wins + x.cuts + x.flats > 0) {
    const rate = x.wins + x.cuts ? `${Math.round((x.wins / (x.wins + x.cuts)) * 100)}%` : DASH
    steps.push({
      id: 'exits',
      group: '성적',
      title: '익절과 손절',
      shape: 'ring',
      rows: [{ label: '익절 비율', value: rate }],
      stats: [
        [
          { label: '익절 횟수', value: `${x.wins}번` },
          { label: '손절 횟수', value: `${x.cuts}번` },
          { label: '본전 횟수', value: `${x.flats}번` },
        ],
        [
          { label: '평균 익절 수익률', value: x.avgWinPct === undefined ? DASH : signed(x.avgWinPct), tone: 'up' },
          { label: '평균 손절 손실률', value: x.avgCutPct === undefined ? DASH : signed(x.avgCutPct), tone: 'down' },
        ],
      ],
      notes: [x.unpriced > 0 ? `얼마에 샀는지 모르는 매도 ${x.unpriced}번은 뺐어요.` : '판 주식을 수익과 손실로 나눠 봤어요.'],
      basis: [
        `익절: 수수료와 세금을 반영한 수익률이 +${RULES.flatPct}% 이상인 매도`,
        `손절: 수익률이 -${RULES.flatPct}% 이하인 매도`,
        '본전: 그 사이. 익절 비율에서는 빼요.',
        '익절 비율 = 익절 횟수 ÷ (익절 횟수 + 손절 횟수)',
        '같은 날 같은 종목을 나눠 판 것은 한 번으로 세고, 수익률도 합쳐서 계산해요.',
        '평균은 매도 금액이 클수록 더 반영해요.',
      ],
      summary: `익절 비율 ${rate} · 익절 ${x.wins}번 · 손절 ${x.cuts}번 · 본전 ${x.flats}번`,
    })
  }

  // 10. 가장 긴 보유는 판 주식과 아직 들고 있는 주식 중 더 긴 쪽이다
  const held = x.oldestOpen && { days: x.oldestOpen.heldDays, name: x.oldestOpen.buy.name, open: true }
  const sold = x.longest?.holdDays !== undefined ? { days: x.longest.holdDays, name: x.longest.sell.name, open: false } : undefined
  const longest = held && (!sold || held.days >= sold.days) ? held : sold
  if (longest) {
    // 판 주식의 보유 기간이 모두 같으면 최단은 최장과 같은 말이라 뺀다
    const top: Row = { label: '최장 보유', value: day(longest.days), caption: `${longest.name} · ${longest.open ? '아직 보유 중' : '매도'}` }
    const quick: Row | undefined =
      x.shortest?.holdDays === undefined || x.shortest.holdDays === x.longest?.holdDays ? undefined : { label: '최단 보유', value: day(x.shortest.holdDays), caption: `${x.shortest.sell.name} · 매도` }
    steps.push({
      id: 'hold',
      group: '습관',
      title: '보유 기간',
      shape: 'hourglass',
      rows: x.holdMean === undefined ? [top] : [{ label: '평균 보유 기간', value: day(x.holdMean) }],
      stats: x.holdMean === undefined ? undefined : [[top, ...(quick ? [quick] : [])]],
      notes: [x.holdMean === undefined ? '아직 판 주식이 없어 들고 있는 기간만 보여 줘요.' : '판 주식을 사서 팔 때까지 들고 있던 기간이에요.'],
      basis: [
        '평균은 매도 금액이 클수록 더 반영해요.',
        '거래내역서에 체결 시각이 없어 하루 단위로 세요. 산 날 팔면 당일이에요.',
        '나눠 산 주식을 한 번에 팔면 산 날들을 수량으로 평균 내요.',
        '언제 샀는지 모르는 주식을 판 것은 뺐어요.',
      ],
      summary: [x.holdMean !== undefined && `평균 ${day(x.holdMean)}`, `최장 ${day(longest.days)}`, quick && `최단 ${quick.value}`].filter(Boolean).join(' · '),
    })
  }

  // 11.
  const adds = [
    { s: x.pyramids[0], label: '불타기 종목', how: '비싸게' },
    { s: x.dips[0], label: '물타기 종목', how: '싸게' },
  ].flatMap((a) => (a.s ? [{ ...a, s: a.s }] : []))
  if (adds.length)
    steps.push({
      id: 'adds',
      group: '습관',
      title: '불타기와 물타기',
      shape: x.pyramids[0] ? 'rise' : 'sink',
      rows: adds.map(({ s, label, how }) => ({
        label,
        value: s.name,
        caption: `평균 단가보다 ${Math.abs(s.gapPct).toFixed(1)}% ${how} ${s.count}번 더 샀어요 · ${money(s.amount, s.currency)}`,
      })),
      notes: ['들고 있는 주식을 더 살 때의 습관이에요.'],
      basis: [
        '불타기: 들고 있는 주식의 평균 매수 단가보다 비싸게 더 산 것',
        '물타기: 평균 매수 단가보다 싸게 더 산 것',
        '평균 매수 단가에는 수수료가 들어 있어요. 단가가 같으면 어느 쪽으로도 세지 않아요.',
        '같은 날 여러 번 사면 첫 매수 한 번만 세요.',
        '처음 사는 매수와 다 팔고 다시 사는 매수는 세지 않아요.',
        '횟수가 가장 많은 종목이고, 같으면 평균 단가와 더 벌어진 쪽이에요.',
      ],
      summary: adds.map(({ s, label }) => `${label.slice(0, 3)} ${s.name} ${s.count}번`).join(' · '),
    })

  return steps
}
