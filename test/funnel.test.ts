import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { buildFunnel } from '../src/funnel.ts'
import { parseMd } from '../src/md.ts'
import { buildReport, focusOf } from '../src/report.ts'
import type { Trade } from '../src/schema.ts'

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
const funnel = (trades: Trade[]) => buildFunnel(buildReport([trades], { year: 2026 })!)
const step = (f: ReturnType<typeof buildFunnel>, id: string) => f.find((x) => x.id === id)!

test('값이 있는 화면만 정해진 순서로 만든다', () => {
  const f = funnel([t('2026-01-05', 'BUY', 10, 1000), t('2026-02-04', 'SELL', 10, 1200)])
  // 유형을 모르면 유형 화면 없이 매매부터 시작한다. 사고 한 번 판 것이 전부라 최애·꾸준히 산 종목도 없다
  assert.deepEqual(f.map((x) => x.id), ['trades', 'grade', 'best', 'exits', 'hold'])
  assert.deepEqual(step(f, 'trades').rows.map((r) => [r.label, r.value]), [['매수 횟수', '1번'], ['매도 횟수', '1번']])
  assert.deepEqual(step(f, 'grade').rows.map((r) => [r.label, r.value.replace('\u2060', '')]), [['총 실현 손익', '+$200.00'], ['실현 수익률', '+20.0%']])
  assert.equal(step(f, 'best').rows[0].value, '가상주식')
  // 다시 사면 세 번 거래한 종목이 되어 최애가 되고, 효자와 같다고 알려 준다
  const again = funnel([t('2026-01-05', 'BUY', 10, 1000), t('2026-02-04', 'SELL', 10, 1200), t('2026-03-04', 'BUY', 10, 1100)])
  assert.deepEqual(step(again, 'favorite').notes, ['2026년에 가장 자주 사고판 종목이에요.', '효자 종목과 같아요.'])
  assert.equal(step(f, 'hold').rows[0].value, '30일')
  assert.equal(new Set(f.map((x) => x.id)).size, f.length)
  for (const x of f) assert.ok(x.faces.length && x.title && x.notes.length, x.id)

  // 팔지 않았으면 성적표·익절·효자 화면이 없고, 보유 기간은 들고 있는 기간만 보여 준다
  const kept = funnel([t('2026-01-05', 'BUY', 10, 1000)])
  assert.deepEqual(kept.map((x) => x.id), ['trades', 'hold'])
  assert.equal(step(kept, 'hold').rows[0].label, '최장 보유')
})

test('손실 종목이 있을 때만 눈물의 종목이 나온다', () => {
  const f = funnel([
    t('2026-01-05', 'BUY', 10, 1000),
    t('2026-01-05', 'BUY', 10, 1000, '다른주식'),
    t('2026-02-04', 'SELL', 10, 1200),
    t('2026-02-04', 'SELL', 10, 700, '다른주식'),
  ])
  assert.equal(step(f, 'best').rows[0].value, '가상주식')
  assert.equal(step(f, 'tears').rows[0].value, '다른주식')
  // 판 수량으로 나눈 평균 매수가와 매도가를 한 문장으로 덧붙인다
  assert.deepEqual(step(f, 'best').notes, ['2026년에 가장 많이 번 종목이에요.', '평균 $100.00에 사서 $120.00에 팔았어요.'])
  assert.deepEqual(step(f, 'tears').notes, ['2026년에 가장 많이 잃은 종목이에요.', '평균 $100.00에 사서 $70.00에 팔았어요.'])
  assert.equal(step(f, 'tears').stats![0][1].value, '-30.0%')
})

test('국내주식 결산은 금액을 원화로 보여 준다', () => {
  const won = (x: Trade): Trade => ({ ...x, currency: 'KRW' })
  const f = funnel([won(t('2026-01-05', 'BUY', 1, 100000)), won(t('2026-02-04', 'SELL', 1, 150000))])
  const plain = (s: string) => s.replace('\u2060', '')
  assert.equal(plain(step(f, 'grade').rows[0].value), '+₩50,000')
  assert.deepEqual(step(f, 'trades').stats![0].map((r) => r.value), ['1개', '₩100,000', '₩150,000'])
})

test('익절·손절은 같은 날 나눠 판 것도 따로 세고, 비율 없이 횟수만 보여 준다', () => {
  const r = buildReport(
    [
      [
        t('2026-01-05', 'BUY', 10, 1000),
        // 같은 날 두 번에 나눠 팔았다. +20% 익절 하나, -10% 손절 하나다
        t('2026-02-04', 'SELL', 5, 600),
        t('2026-02-04', 'SELL', 5, 450),
        t('2026-03-02', 'BUY', 10, 1000, '다른주식'),
        t('2026-03-12', 'SELL', 10, 1005, '다른주식'), // +0.5%는 본전
        t('2026-04-01', 'SELL', 3, 300, '모르는주식'), // 산 기록이 없다
      ],
    ],
    { year: 2026 },
  )!
  const x = r.metrics
  assert.deepEqual([x.wins, x.cuts, x.flats, x.priced, x.unpriced], [1, 1, 1, 3, 1])
  assert.ok(Math.abs(x.avgWinPct! - 20) < 1e-9)
  const exits = step(buildFunnel(r), 'exits')
  assert.deepEqual([...exits.rows, ...exits.stats!.flat()].map((s) => [s.label, s.value]), [['익절 횟수', '1번'], ['손절 횟수', '1번'], ['본전 횟수', '1번']])
  assert.doesNotMatch(JSON.stringify([exits.rows, exits.stats, exits.faces]), /%/)
  assert.deepEqual(exits.notes, ['얼마에 샀는지 모르는 매도 1번은 뺐어요.'])
})

test('꾸준히 산 종목은 세 달 이상 산 종목이 있을 때만, 불타기·물타기는 횟수와 차이만 보여 준다', () => {
  const f = funnel([
    t('2026-01-05', 'BUY', 10, 1000),
    t('2026-02-05', 'BUY', 10, 1200), // 평균 100보다 비싸게 (불타기)
    t('2026-03-05', 'BUY', 10, 900), // 평균 110보다 싸게 (물타기)
    t('2026-03-05', 'BUY', 1, 90), // 같은 날 두 번째 매수도 따로 센다 (물타기)
    t('2026-01-05', 'BUY', 1, 50, '다른주식'),
    t('2026-02-05', 'BUY', 1, 50, '다른주식'),
  ])
  const steady = step(f, 'steady')
  assert.equal(steady.rows[0].value, '가상주식')
  assert.deepEqual(steady.stats![0].map((s) => s.value.replace('\u2060', '')), ['3달', '4번', '$3,190.00'])
  const adds = step(f, 'adds')
  assert.deepEqual(adds.rows.map((r) => [r.label, r.value]), [['불타기 종목', '가상주식'], ['물타기 종목', '가상주식']])
  assert.match(adds.rows[0].caption!, /^1번 더 샀어요 · 평균보다 20\.0% 비싸게$/)
  assert.match(adds.rows[1].caption!, /^2번 더 샀어요 · 평균보다 [\d.]+% 싸게$/)
  // 두 달만 산 종목뿐이면 꾸준히 산 종목 화면이 없다
  assert.ok(!funnel([t('2026-01-05', 'BUY', 1, 50), t('2026-02-05', 'BUY', 1, 50)]).some((x) => x.id === 'steady'))
})

test('유형이 있으면 첫 화면이고, 순서에서 그다음으로 맞는 축이 보조 성향이다', () => {
  // 서로 다른 5종목을 사서 이틀 뒤에 팔았다: 단타 투자자, 매수 방식은 신규 진입
  const r = buildReport(
    [[1, 2, 3, 4, 5].flatMap((m) => [t(`2026-0${m}-01`, 'BUY', 10, 1000, `종목${m}`), t(`2026-0${m}-03`, 'SELL', 10, 1100, `종목${m}`)])],
    { year: 2026 },
  )!
  assert.deepEqual([r.type?.label, r.subtype?.label], ['단타', '신규 진입'])
  const f = buildFunnel(r)
  assert.equal(f[0].id, 'type')
  assert.deepEqual(f[0].rows, [{ label: '신규 진입 성향의', value: '단타 투자자' }])
  assert.deepEqual(f[0].faces, []) // 리포트 맨 위 카드에 이미 있다
  // 카드 뒷면에는 유형과 보조 성향의 근거만, 아래로 내리면 나머지도 이어진다. 손절 방식과 레버리지는 이름이 없어 빠진다
  // 근거는 문장이 먼저고 수치가 받친다
  assert.deepEqual(f[0].card, [
    { axis: '보유 기간', label: '단타', say: '보통 하루이틀 들고 있다가 팔았어요', note: '보유 기간 중앙값 2일' },
    { axis: '매수 방식', label: '신규 진입', say: '살 때 절반 넘게 새 종목이었어요', note: '산 5번 중 5번' },
  ])
  // 집중도는 유형 이름에 쓰지 않고 맨 끝에 카드로만 붙는다
  assert.deepEqual(f[0].proofs!.map((p) => p.label), ['단타', '신규 진입', '느긋한', '분산'])
  // 매매 빈도의 문장은 거래한 날 수로 쓴다: 다섯 달 동안 열흘 거래했다
  assert.deepEqual(f[0].proofs![2], { axis: '매매 빈도', label: '느긋한', say: '2주에 한 번꼴로 사고팔았어요', note: '거래한 날 10일 · 사고판 횟수 10번' })
  assert.deepEqual(f[0].proofs![3], { axis: '집중도', label: '분산', say: '여러 종목에 나눠 샀어요', note: '산 금액의 60%가 상위 3종목' })
})

test('나눠 체결되어 횟수가 늘어도 매매 빈도의 문장은 거래한 날 수를 따른다', () => {
  // 한 달에 하루, 같은 날 여섯 번에 나눠 샀다: 사고판 횟수로는 꾸준한, 문장은 한 달에 한 번꼴
  const f = funnel([1, 2, 3].flatMap((m) => [1, 2, 3, 4, 5, 6].map(() => t(`2026-0${m}-05`, 'BUY', 1, 100))))
  const freq = f[0].proofs!.find((p) => p.axis === '매매 빈도')!
  assert.deepEqual([freq.label, freq.say, freq.note], ['꾸준한', '한 달에 한 번꼴로 사고팔았어요', '거래한 날 3일 · 사고판 횟수 18번'])
})

test('손절 방식의 수치는 배수 대신 평균 보유일을 소수점 없이 보여 준다', () => {
  // 수익 난 세 종목은 10일, 손실 난 세 종목은 25.5일(25일과 26일) 들고 있었다
  const f = funnel([
    ...[1, 2, 3].flatMap((i) => [t('2026-01-05', 'BUY', 1, 100, `수익${i}`), t('2026-01-15', 'SELL', 1, 120, `수익${i}`)]),
    ...[1, 2, 3].flatMap((i) => [t('2026-02-01', 'BUY', 2, 200, `손실${i}`), t('2026-02-26', 'SELL', 1, 80, `손실${i}`), t('2026-02-27', 'SELL', 1, 80, `손실${i}`)]),
  ])
  const cut = f[0].proofs!.find((p) => p.axis === '손절 방식')!
  assert.deepEqual([cut.label, cut.say, cut.note], ['버티기', '손실 난 주식을 더 오래 들고 있었어요', '평균 보유 기간: 손실 난 주식 25일 · 수익 난 주식 10일'])
})

test('집중도는 한 종목, 적은 종목, 상위 3종목 순서로 본다', () => {
  const focus = (amounts: number[]) =>
    buildFunnel(buildReport([amounts.flatMap((a, i) => [1, 2].map((d) => t(`2026-01-0${d}`, 'BUY', 1, a / 2, `종목${i}`)))], { year: 2026 })!)[0].proofs!.at(-1)
  assert.deepEqual(focus([500, 200, 200, 100]), { axis: '집중도', label: '집중', say: '산 금액의 절반 이상을 한 종목에 넣었어요', note: '종목0 50%' })
  assert.deepEqual(focus([400, 300, 300]), { axis: '집중도', label: '집중', say: '몇 종목만 골라 거래했어요', note: '거래한 종목 3개' })
  assert.deepEqual(focus([300, 200, 200, 150, 150]), { axis: '집중도', label: '집중', say: '몇몇 종목에 집중해서 샀어요', note: '산 금액의 70%가 상위 3종목' })
  assert.equal(focus([250, 250, 190, 160, 150])?.label, '분산')
  // 수치의 소수점은 버린다: 78.8%는 78%
  assert.equal(focus([394, 200, 194, 112, 100])?.note, '산 금액의 78%가 상위 3종목')
  // 산 횟수가 다섯 번에 못 미치면 판단하지 않는다
  assert.equal(focusOf(buildReport([[t('2026-01-05', 'BUY', 1, 100), t('2026-02-05', 'BUY', 1, 100)]], { year: 2026 })!.metrics), undefined)
})

test('리포트 카드는 결과 하나와 설명 한 줄이고, 계산 기준은 문서에 있는 절을 연다', () => {
  const f = funnel([
    ...[1, 2, 3, 4, 5].flatMap((m) => [t(`2026-0${m}-01`, 'BUY', 10, 1000), t(`2026-0${m}-03`, 'BUY', 10, 1100), t(`2026-0${m}-09`, 'SELL', 20, 2500)]),
    t('2026-01-05', 'BUY', 10, 1000, '다른주식'),
    t('2026-01-06', 'BUY', 10, 900, '다른주식'),
    t('2026-02-05', 'SELL', 20, 1500, '다른주식'),
  ])
  const faces = f.flatMap((x) => x.faces)
  const face = (title: string) => faces.find((x) => x.title === title)!
  assert.deepEqual([face('2026년의 매매').value, face('2026년의 매매').note], ['18번', '매수 12번 · 매도 6번'])
  assert.deepEqual([face('효자 종목').value, face('효자 종목').tone], ['가상주식', 'up'])
  assert.deepEqual([face('눈물의 종목').value, face('눈물의 종목').tone], ['다른주식', 'down'])
  assert.deepEqual([face('불타기 종목').note, face('물타기 종목').note], ['5번 더 샀어요', '1번 더 샀어요'])
  assert.equal(new Set(faces.map((x) => x.title)).size, faces.length)
  const heads = parseMd(readFileSync(new URL('../docs/계산-방식.md', import.meta.url), 'utf8')).flatMap((b) => (b.type === 'h' ? [b.text] : []))
  assert.ok(f.some((x) => x.id === 'type'))
  for (const x of f) assert.ok(heads.includes(x.rule), x.rule)
})

test('고른 해를 문구에 쓰고, 해가 없으면 전체 기간이라고 쓴다', () => {
  const trades = [t('2025-01-05', 'BUY', 10, 1000), t('2025-02-04', 'SELL', 10, 1200), t('2026-01-05', 'BUY', 1, 100)]
  const last = buildFunnel(buildReport([trades], { year: 2025 })!)
  assert.deepEqual([last[0].title, step(last, 'grade').rows[0].caption], ['2025년의 매매', '2025년 매도로 확정한 총 손익'])
  const all = buildFunnel(buildReport([trades])!)
  assert.equal(all[0].title, '전체 기간의 매매')
  assert.doesNotMatch(JSON.stringify([last, all]), /올해/)
})
