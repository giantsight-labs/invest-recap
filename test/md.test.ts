import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { parseMd } from '../src/md.ts'

// 앱의 "계산 방식" 화면은 이 문서를 그대로 그린다. 파서가 모르는 문법이 들어오면 여기서 잡는다.
test('계산 방식 문서를 제목·문단·목록·표로 모두 읽는다', () => {
  const blocks = parseMd(readFileSync(new URL('../docs/계산-방식.md', import.meta.url), 'utf8'))
  assert.deepEqual(blocks[0], { type: 'h', level: 1, text: '번 돈과 수익률은 이렇게 계산해요' })
  assert.deepEqual(blocks.find((b) => b.type === 'table'), {
    type: 'table',
    head: ['항목', '계산'],
    rows: [
      ['총 실현 손익 (번 돈)', '판 금액 − 그 주식을 살 때 든 돈'],
      ['실현 수익률', '총 실현 손익 ÷ 그 주식을 살 때 든 돈 × 100'],
      ['평균 매수 단가', '아직 들고 있는 주식을 살 때 든 돈 ÷ 남은 수량'],
    ],
  })
  // Method의 at이 이 제목으로 절을 찾는다. 어긋나면 조용히 맨 위에서 열린다.
  assert.ok(blocks.some((b) => b.type === 'h' && b.text === '투자자 유형은 이렇게 정해요'))
  for (const b of blocks) {
    const texts = b.type === 'ul' ? b.items : b.type === 'table' ? [...b.head, ...b.rows.flat()] : [b.text]
    if (b.type === 'table') for (const r of b.rows) assert.equal(r.length, b.head.length)
    for (const t of texts) assert.doesNotMatch(t, /^(#|\||- |\d+\. )|`|\]\(|\n/, `그리지 못하는 문법: ${t}`)
  }
})
