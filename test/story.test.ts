import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildFunnel } from '../src/funnel.ts'
import { buildReport } from '../src/report.ts'
import type { Trade } from '../src/schema.ts'
import { buildCards, buildStory } from '../src/story.ts'
import { buildAnswers } from '../src/storyB.ts'

let n = 0
const t = (tradeDate: string, side: Trade['side'], qty: number, net: number, name = '가상주식'): Trade => ({
  id: `t#${n++}`,
  tradeDate,
  broker: 'TOSS',
  accountMasked: 'A',
  ticker: name,
  name,
  side,
  qty,
  price: net / qty,
  currency: 'USD',
  grossAmount: net,
  fee: 0,
  tax: 0,
  netAmount: net,
  source: { file: 't', page: 1, row: n },
})
const story = (trades: Trade[]) => buildStory(buildReport([trades], { year: 2026 })!)

test('값이 있는 장면만 순서대로 만든다', () => {
  const s = story([
    t('2026-01-05', 'BUY', 10, 1000),
    t('2026-02-04', 'SELL', 10, 1200),
    t('2026-02-14', 'BUY', 10, 1100),
  ])
  assert.deepEqual(s.map((x) => x.id), ['cover', 'return', 'best', 'hold', 'win', 'reentry', 'type'])
  const big = Object.fromEntries(s.map((x) => [x.id, x.big]))
  assert.equal(big.cover, '2026')
  assert.equal(big.return, '+20.0%')
  assert.equal(big.best, '가상주식')
  assert.equal(big.win, '100%')
  assert.equal(big.reentry, '1번')
  for (const x of s) if (x.count) assert.equal(x.count.fmt(x.count.to), x.big, x.id)
})

test('손실만 있으면 번 종목 장면을 빼고, 팔지 않았으면 수익률·승률 장면을 뺀다', () => {
  const loss = story([t('2026-01-05', 'BUY', 10, 1000), t('2026-02-04', 'SELL', 10, 900)])
  assert.deepEqual(loss.map((x) => x.id), ['cover', 'return', 'hold', 'win', 'type'])
  assert.equal(loss[1].big, '-10.0%')

  const kept = story([t('2026-01-05', 'BUY', 10, 1000), t('2026-02-04', 'BUY', 1, 100, '다른주식')])
  assert.deepEqual(kept.map((x) => x.id), ['cover', 'hold', 'type'])
})

test('B안 답은 표지만 빼고 A안과 장면·숫자가 같다', () => {
  for (const sell of [1200, 900]) {
    const r = buildReport([[t('2026-01-05', 'BUY', 10, 1000), t('2026-02-04', 'SELL', 10, sell)]], { year: 2026 })!
    const facts = (s: ReturnType<typeof buildStory>) => s.map((x) => [x.id, x.big])
    const b = buildAnswers(r)
    assert.deepEqual(facts(b), facts(buildStory(r).slice(1)))
    assert.ok(b.every((x) => x.ask && x.quip))
    assert.equal(b.find((x) => x.id === 'return')!.mood, sell > 1000 ? 'happy' : 'cry')
  }
})

test('유형 장면은 보고서의 이름과 축별 라벨·내 값을 보여 준다', () => {
  const type = (trades: Trade[]) => story(trades).at(-1)!
  // 5번 모두 사서 21일 뒤에 팔았다
  const named = type(
    [1, 2, 3, 4, 5].flatMap((m) => [
      t(`2026-0${m}-01`, 'BUY', 10, 1000, `종목${m}`),
      t(`2026-0${m}-22`, 'SELL', 10, 1100, `종목${m}`),
    ]),
  )
  assert.equal(named.big, '느긋한 투자자')
  assert.deepEqual(named.card!.slice(0, 3), [
    ['매매 빈도', '느긋한 · 2.0번'],
    ['보유 기간', '중기 · 21일'],
    ['손실 대응', '아직 몰라요'],
  ])

  const unnamed = type([t('2026-01-05', 'BUY', 10, 1000)])
  assert.equal(unnamed.big, '아직 몰라요')
  assert.ok(unnamed.card!.every(([, v]) => v === '아직 몰라요'))
})

test('국내주식 결산은 금액을 원화로 보여 준다', () => {
  const won = (x: Trade): Trade => ({ ...x, currency: 'KRW' })
  const r = buildReport([[won(t('2026-01-05', 'BUY', 1, 100000)), won(t('2026-02-04', 'SELL', 1, 150000))]], { year: 2026 })!
  const sub = Object.fromEntries(buildCards(r).map((x) => [x.id, x.sub]))
  assert.match(sub.return, /₩50,000/)
  assert.match(sub.topBuy, /₩100,000/)
})

test('장면 카드: 표지·유형을 빼고 빨리 판 주식 · 불타기 · 물타기 · 많이 산·판 종목을 더한다', () => {
  const r = buildReport(
    [
      [
        t('2026-01-05', 'BUY', 10, 1000),
        t('2026-01-06', 'BUY', 10, 1200), // 평균 100보다 비싸게 (불타기)
        t('2026-01-07', 'BUY', 10, 900), // 평균 110보다 싸게 (물타기)
        t('2026-02-04', 'SELL', 30, 3600),
      ],
    ],
    { year: 2026 },
  )!
  const ids = buildCards(r).map((s) => s.id)
  assert.ok(!ids.includes('cover') && !ids.includes('type'))
  assert.deepEqual(
    ids.filter((id) => ['quick', 'pyramid', 'dip', 'topBuy', 'topSell'].includes(id)),
    ['quick', 'pyramid', 'dip', 'topBuy', 'topSell'],
  )
  const dip = buildCards(r).find((s) => s.id === 'dip')!
  assert.equal(dip.big, '가상주식')
  assert.match(dip.sub, /싸게 1번 더 샀어요/)
})

test('C안은 사고판 횟수와 보통 보유 기간을 먼저 보여 주고 나머지는 A안과 같다', () => {
  const r = buildReport([[t('2026-01-05', 'BUY', 10, 1000), t('2026-02-04', 'SELL', 10, 1200)]], { year: 2026 })!
  const f = buildFunnel(r)
  assert.deepEqual(f[0].rows, [['산 횟수', '1번'], ['판 횟수', '1번']])
  assert.deepEqual(f[1].rows, [['', '30일']])
  assert.deepEqual(f.slice(2).map((x) => [x.id, x.rows[0][1]]), buildStory(r).slice(1).map((x) => [x.id, x.big]))
  assert.equal(new Set(f.map((x) => x.id)).size, f.length)

  // 팔지 않았으면 보유 기간 화면이 없다
  const kept = buildFunnel(buildReport([[t('2026-01-05', 'BUY', 10, 1000)]], { year: 2026 })!)
  assert.deepEqual(kept.map((x) => x.id), ['count', 'hold', 'type'])
})
