import assert from 'node:assert/strict'
import { test } from 'node:test'
import { makeSamplePdf, SAMPLE_PASSWORD } from '../scripts/make-sample.ts'
import { extract } from '../src/extract.ts'
import { buildReport } from '../src/report.ts'
import { isToss, parseToss } from '../src/toss.ts'
import { verify } from '../src/verify.ts'

test('가상 샘플: 토스 파서가 읽고, 보고서의 유형 축을 채운다', () => {
  const x = extract(makeSamplePdf(), SAMPLE_PASSWORD)
  assert.equal(x.kind, 'pdf')
  if (x.kind !== 'pdf') return
  assert.equal(isToss(x.pages), true)

  const { trades, unparsed } = parseToss(x.pages, 'sample.pdf')
  assert.deepEqual(unparsed, [])
  assert.ok(trades.length >= 30 && trades.length <= 45, `${trades.length}건`)
  assert.ok(trades.some((t) => t.name.includes('가상')), '한글 종목명이 추출된다')
  for (const t of trades) assert.equal(verify(t).status, 'PASS', t.id)

  const report = buildReport([trades])!
  assert.deepEqual(report.coverage.excluded, [])
  const labeled = report.axes.filter((a) => a.label)
  assert.ok(labeled.length >= 4, report.axes.map((a) => `${a.axis}: ${a.label ?? a.basis}`).join('\n'))

  const { metrics: m } = report
  assert.ok(m.leverage.names.includes('가상 반도체 3배 레버리지 ETF'), m.leverage.names.join())
  assert.ok(m.etf.names.includes('가상 나스닥100(합성) 커버드콜 ETF'), m.etf.names.join())
  assert.ok(m.leverage.x3 > 0)
})
