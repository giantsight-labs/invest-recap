import assert from 'node:assert/strict'
import { test } from 'node:test'
import { makeSamplePdf, SAMPLE_PASSWORD } from '../scripts/make-sample.ts'
import { extract } from '../src/extract.ts'

const pdf = makeSamplePdf()

test('암호화 PDF: 비밀번호가 없거나 틀리면 need-password', () => {
  assert.equal(extract(pdf).kind, 'need-password')
  assert.equal(extract(pdf, '000000').kind, 'need-password')
})

test('암호화 PDF: 맞는 비밀번호면 좌표와 함께 텍스트를 추출한다', () => {
  const res = extract(pdf, SAMPLE_PASSWORD)
  assert.equal(res.kind, 'pdf')
  if (res.kind !== 'pdf') return
  assert.equal(res.pages.length, 3)
  const lines = res.pages[0]
  const texts = lines.map((l) => l.text.trim())
  for (const want of ['거래내역서', '홍길동', '2025.01.06', '1,466.80']) assert.ok(texts.includes(want), want)
  // 같은 행의 셀은 y가 같고 x는 왼쪽에서 오른쪽으로 커진다.
  const date = lines.find((l) => l.text.trim() === '2025.01.06')!
  const fx = lines.find((l) => l.text.trim() === '1,466.80')!
  assert.ok(Math.abs(date.y - fx.y) < 1 && date.x < fx.x)
})

test('가짜 .xls(EUC-KR HTML): 한글, 앞자리 0, 쉼표 숫자를 문자열 그대로 읽는다', () => {
  const ascii = (s: string) => [...s].map((ch) => ch.charCodeAt(0))
  const samsung = [0xbb, 0xef, 0xbc, 0xba, 0xc0, 0xfc, 0xc0, 0xda] // "삼성전자" (EUC-KR)
  const bytes = new Uint8Array([
    ...ascii('<html><body><table><tr><td>'),
    ...samsung,
    ...ascii('</td><td>005930</td><td>75,000</td></tr></table></body></html>'),
  ])
  assert.deepEqual(extract(bytes), { kind: 'xls', rows: [['삼성전자', '005930', '75,000']] })
})
