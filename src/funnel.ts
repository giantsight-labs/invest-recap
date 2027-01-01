// 결과를 한 화면에 하나씩 보여 주고, 끝나면 결과 리포트에서 모두 모아 보여 준다. 순수 함수만 둔다.
// 보여 줄 값이 없는 화면은 뺀다. 종목 별명(효자·눈물·최애)은 친근하게, 숫자 이름과 유형은 담백하게 쓴다.
import { money } from './format.ts'
import { focusOf, type Proof, proofsOf, type Report, typeName } from './report.ts'

// 화면의 금속 그림. metal.ts의 Shape 중 하나여야 한다 (Funnel.tsx가 Metal에 넘길 때 확인된다).
// metal.ts는 브라우저 전용이라 테스트가 읽는 이 파일에서는 가져오지 않는다.
type Art = 'coin' | 'rise' | 'sink' | 'gold' | 'stack' | 'pie' | 'candles'
export type Row = { label?: string; value: string; caption?: string; tone?: 'up' | 'down' }
export type Step = {
  id: 'type' | 'trades' | 'grade' | 'costs' | 'best' | 'tears' | 'favorite' | 'steady' | 'exits' | 'hold' | 'adds'
  title: string
  shape: Art
  rows: Row[] // 크게 보여 주는 값
  stats?: Row[][] // 그 아래 중간 크기 값. 묶음마다 한 줄
  notes: string[] // 뜻을 풀어 쓴 짧은 문장
  rule: string // "계산 기준 보기"를 열면 먼저 보여 줄 절. docs/계산-방식.md의 제목과 같아야 한다
  card?: Proof[] // 유형 카드 뒷면: 유형과 보조 성향의 근거만
  proofs?: Proof[] // 유형 카드 아래에 작은 카드로 보여 주는 근거. 유형, 보조 성향, 나머지, 집중도 순서
  faces: Face[] // 결과 리포트의 카드. 유형은 리포트 맨 위에 따로 있어 없다
}
// 카드 한 장: 결과 하나와 짧은 설명 한 줄. tone은 금액이 있는 쪽(값이 종목명이면 설명)에 칠한다
export type Face = { title: string; value: string; note: string; tone?: 'up' | 'down' }

const signed = (n: number) => `${n > 0 ? '+' : ''}${n.toFixed(1)}%`
const tone = (n: number) => (Math.abs(n) < 1e-9 ? undefined : n > 0 ? 'up' : 'down')
const day = (n: number) => (Math.round(n) === 0 ? '당일' : `${Math.round(n)}일`)

export function buildFunnel(report: Report): Step[] {
  const { metrics: x, axes, type, subtype } = report
  const steps: Step[] = []
  const focus = focusOf(x)
  const period = report.coverage.year ? `${report.coverage.year}년` : '전체 기간'

  // 1. 유형을 먼저 보여 주고 뒤의 화면이 근거가 된다. 유형이 없으면 이 화면을 빼고 매매부터 시작한다.
  if (type)
    steps.push({
      id: 'type',
      title: `${period}의 투자 유형`,
      shape: 'coin',
      rows: [{ label: subtype && `${subtype.label} 성향의`, value: typeName(type) }],
      notes: [],
      card: proofsOf([type, subtype]),
      proofs: [...proofsOf([type, subtype, ...axes.filter((a) => a !== type && a !== subtype)]), ...(focus ? [focus] : [])],
      rule: '투자자 유형은 이렇게 정해요',
      faces: [],
    })

  // 2.
  steps.push({
    id: 'trades',
    title: `${period}의 매매`,
    shape: 'candles',
    rows: [
      { label: '매수 횟수', value: `${x.buys}번` },
      { label: '매도 횟수', value: `${x.sells}번` },
    ],
    stats: [
      [
        { label: '거래 종목', value: `${x.tickers}개` },
        { label: '총 매수 금액', value: money(x.amount.buy, x.currency) },
        { label: '총 매도 금액', value: money(x.amount.sell, x.currency) },
      ],
    ],
    notes: ['거래내역서에 적힌 매수와 매도를 모두 셌어요.'],
    rule: '매수·매도 횟수',
    faces: [{ title: `${period}의 매매`, value: `${x.buys + x.sells}번`, note: `매수 ${x.buys}번 · 매도 ${x.sells}번` }],
  })

  // 3. 총 실현 손익과 실현 수익률은 다른 숫자라 이름과 뜻을 따로 적는다
  const main = x.realized[0]
  if (main) {
    const krw = main.currency === 'USD' ? x.realizedKrw : undefined
    steps.push({
      id: 'grade',
      title: `${period}의 성적표`,
      shape: tone(main.pnl) === 'up' ? 'rise' : tone(main.pnl) === 'down' ? 'sink' : 'coin',
      rows: [
        { label: '총 실현 손익', value: money(main.pnl, main.currency, true), caption: `${period} 매도로 확정한 총 손익`, tone: tone(main.pnl) },
        { label: '실현 수익률', value: signed((main.pnl / main.cost) * 100), caption: '매도 완료된 매매의 수익률', tone: tone(main.pnl) },
      ],
      stats: krw && [[{ label: '원화로 본 실현 손익', value: money(Math.round(krw.pnl), 'KRW', true) }]],
      notes: ['아직 들고 있는 주식의 손익은 넣지 않았어요.'],
      rule: '한눈에 보기',
      faces: [{ title: '총 실현 손익', value: money(main.pnl, main.currency, true), note: `수익률 ${signed((main.pnl / main.cost) * 100)}`, tone: tone(main.pnl) }],
    })
  }

  // 4. 나간 돈과 들어온 돈
  const fees = x.fees.filter((f) => f.fee + f.tax > 0)
  if (fees.length || x.dividends.length) {
    const fee = fees.length ? fees.map((f) => money(f.fee + f.tax, f.currency)).join(' · ') : money(0, x.currency)
    const dividend = x.dividends.length ? x.dividends.map((d) => money(d.net, d.currency)).join(' · ') : '없음'
    steps.push({
      id: 'costs',
      title: '수수료와 배당금',
      shape: 'coin',
      rows: [
        { label: '총 수수료', value: fee, caption: '사고팔 때 낸 수수료와 세금' },
        { label: '총 배당금', value: dividend, caption: x.dividends.length ? '세금을 떼고 받은 금액' : `${period}에 받은 배당금이 없어요` },
      ],
      stats: !x.feeRatio ? undefined : [[{ label: '거래 금액 중 수수료', value: `${(x.feeRatio * 100).toFixed(2)}%` }]],
      notes: ['총 실현 손익에 수수료는 반영했고, 배당금은 뺐어요.'],
      rule: '한눈에 보기',
      faces: [{ title: '총 수수료', value: fee, note: `받은 배당금 ${dividend}` }],
    })
  }

  // 5~6. byStock은 실현 손익이 큰 순서다.
  const best = x.byStock.at(0)
  const worst = x.byStock.at(-1)
  const stock = (s: NonNullable<typeof best>): Row[][] => [
    [
      { label: '실현 손익', value: money(s.pnl, s.currency, true), tone: tone(s.pnl) },
      { label: '실현 수익률', value: signed((s.pnl / s.cost) * 100), tone: tone(s.pnl) },
    ],
  ]
  // 판 수량으로 나눈 평균. 수수료와 세금이 들어 있어 실현 손익과 맞는다
  const prices = (s: NonNullable<typeof best>) =>
    s.qty > 0 ? [`평균 ${money(s.cost / s.qty, s.currency)}에 사서 ${money((s.cost + s.pnl) / s.qty, s.currency)}에 팔았어요.`] : []
  if (best && best.pnl > 0)
    steps.push({
      id: 'best',
      title: '효자 종목',
      shape: 'gold',
      rows: [{ value: best.name }],
      stats: stock(best),
      notes: [`${period}에 가장 많이 번 종목이에요.`, ...prices(best)],
      rule: '종목 별명',
      faces: [{ title: '효자 종목', value: best.name, note: money(best.pnl, best.currency, true), tone: 'up' }],
    })
  if (worst && worst.pnl < 0)
    steps.push({
      id: 'tears',
      title: '눈물의 종목',
      shape: 'sink',
      rows: [{ value: worst.name }],
      stats: stock(worst),
      notes: [`${period}에 가장 많이 잃은 종목이에요.`, ...prices(worst)],
      rule: '종목 별명',
      faces: [{ title: '눈물의 종목', value: worst.name, note: money(worst.pnl, worst.currency, true), tone: 'down' }],
    })

  // 7. 사고 한 번 판 것이 전부면 최애라고 부르지 않는다
  const most = x.mostTraded[0]
  if (most && most.trades >= 3)
    steps.push({
      id: 'favorite',
      title: '최애 종목',
      shape: 'candles',
      rows: [{ value: most.name }],
      stats: [
        [
          { label: '사고판 횟수', value: `${most.trades}번` },
          { label: '거래 금액', value: money(most.amount, most.currency) },
        ],
      ],
      notes: [`${period}에 가장 자주 사고판 종목이에요.`, ...(best && best.pnl > 0 && best.name === most.name ? ['효자 종목과 같아요.'] : [])],
      rule: '종목 별명',
      faces: [{ title: '최애 종목', value: most.name, note: `${most.trades}번 사고팔았어요` }],
    })

  // 8.
  if (x.steady)
    steps.push({
      id: 'steady',
      title: '꾸준히 산 종목',
      shape: 'stack',
      rows: [{ value: x.steady.name }],
      stats: [
        [
          { label: '산 달', value: `${x.steady.months}달` },
          { label: '산 횟수', value: `${x.steady.count}번` },
          { label: '산 금액', value: money(x.steady.amount, x.steady.currency) },
        ],
      ],
      notes: [`${period}에 가장 여러 달에 걸쳐 산 종목이에요.`],
      rule: '종목 별명',
      faces: [{ title: '꾸준히 산 종목', value: x.steady.name, note: `${x.steady.months}달 동안 ${x.steady.count}번 샀어요` }],
    })

  // 9.
  if (x.wins + x.cuts + x.flats > 0) {
    steps.push({
      id: 'exits',
      title: '익절과 손절',
      shape: 'pie',
      rows: [
        { label: '익절 횟수', value: `${x.wins}번`, tone: 'up' },
        { label: '손절 횟수', value: `${x.cuts}번`, tone: 'down' },
      ],
      stats: [[{ label: '본전 횟수', value: `${x.flats}번` }]],
      notes: [x.unpriced > 0 ? `얼마에 샀는지 모르는 매도 ${x.unpriced}번은 뺐어요.` : '판 주식을 수익과 손실로 나눠 봤어요.'],
      rule: '익절과 손절',
      faces: [{ title: '익절 횟수', value: `${x.wins}번`, note: `손절 ${x.cuts}번 · 본전 ${x.flats}번` }],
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
      title: '보유 기간',
      shape: 'stack',
      rows: x.holdMedian === undefined ? [top] : [{ label: '보유 기간 중앙값', value: day(x.holdMedian) }],
      stats: x.holdMedian === undefined ? undefined : [[top, ...(quick ? [quick] : [])]],
      notes: [x.holdMedian === undefined ? '아직 판 주식이 없어 들고 있는 기간만 보여 줘요.' : '판 주식을 들고 있던 기간을 줄 세웠을 때 가운데 값이에요. 큰 금액을 더 무겁게 셌어요.'],
      rule: '보유 기간',
      faces: [
        x.holdMedian === undefined
          ? { title: '최장 보유', value: day(longest.days), note: longest.name }
          : { title: '보유 기간 중앙값', value: day(x.holdMedian), note: [`최장 ${day(longest.days)}`, quick && `최단 ${quick.value}`].filter(Boolean).join(' · ') },
      ],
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
      title: '불타기와 물타기',
      shape: x.pyramids[0] ? 'rise' : 'sink',
      rows: adds.map(({ s, label, how }) => ({
        label,
        value: s.name,
        caption: `${s.count}번 더 샀어요 · 평균보다 ${Math.abs(s.gapPct).toFixed(1)}% ${how}`,
      })),
      notes: ['들고 있는 주식을 더 살 때의 습관이에요.'],
      rule: '불타기와 물타기',
      faces: adds.map(({ s, label }) => ({ title: label, value: s.name, note: `${s.count}번 더 샀어요` })),
    })

  return steps
}
