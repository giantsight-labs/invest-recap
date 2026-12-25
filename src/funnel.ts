// C안: 결과를 한 화면에 하나씩 보여 주고 마지막에 모두 모아 보여 준다. 순수 함수만 둔다.
// 사고판 횟수와 보통 보유 기간이 먼저 나오고, 나머지 숫자는 A안 스토리(story.ts)와 같다.
import type { Report } from './report.ts'
import { buildStory } from './story.ts'

export type Step = { id: string; ask: string; rows: [label: string, value: string][]; sub?: string }

export function buildFunnel(report: Report): Step[] {
  const { metrics: x, coverage: c, type } = report
  const steps: Step[] = [
    {
      id: 'count',
      ask: `${c.year === undefined ? '지금까지' : `${c.year}년에`} 사고판 횟수`,
      rows: [
        ['산 횟수', `${x.buys}번`],
        ['판 횟수', `${x.sells}번`],
      ],
      sub: '같은 날 같은 종목을 나눠 사거나 팔면 한 번으로 세요.',
    },
  ]
  // 거래내역서에는 날짜만 있고 시각이 없어서 시간 단위는 보여 주지 않는다. 값은 보고서의 '보통 보유'와 같다.
  if (x.holdMedian !== undefined)
    steps.push({
      id: 'usual',
      ask: '보통 보유 기간',
      rows: [['', `${Math.round(x.holdMedian)}일`]],
      sub: '판 주식을 사서 팔 때까지 들고 있던 기간이에요.',
    })
  for (const s of buildStory(report).slice(1))
    steps.push({
      id: s.id,
      ask: s.kicker,
      rows: [['', s.big]],
      sub: s.id === 'type' ? (type?.basis ?? '거래가 더 쌓이면 알 수 있어요.') : s.sub,
    })
  return steps
}
