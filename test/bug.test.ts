import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { buildBug, facts, isBlocking, issueUrl, MAX_BODY, MAX_TEXT, problem, readPages, type Outcome } from '../src/bug.ts'
import { PARSERS } from '../src/brokers/index.ts'
import { maskText } from '../src/mask.ts'
import type { Line, Trade } from '../src/schema.ts'

const trade: Trade = {
  id: '비밀파일.pdf#1-1', tradeDate: '2026-03-04', broker: 'TOSS', accountMasked: '123-**-****89', name: '가상전자', side: 'BUY',
  qty: 3, price: 10, currency: 'USD', grossAmount: 30, fee: 0, tax: 0, netAmount: 77.77, source: { file: '비밀파일.pdf', page: 1, row: 1 },
}
const line = (text: string): Line => ({ x: 1.23456, y: 2, w: 3, h: 4, text })
const pdf = (pages: Line[][] = []) => ({ kind: 'pdf' as const, pages })
const dir = new URL('./fixtures/', import.meta.url)
const fixtures = readdirSync(dir).map((f) => [f, JSON.parse(readFileSync(new URL(f, dir), 'utf8')) as Line[][]] as const)

test('문제의 종류를 가리고, 통째로 못 읽었을 때만 알림 창을 띄운다', () => {
  const cases: [Outcome, string | undefined, boolean][] = [
    [{}, undefined, false],
    [{ result: { kind: 'need-password' } }, undefined, false],
    [{ result: { kind: 'error', message: 'Error: PDF가 아닌 파일' } }, undefined, false],
    [{ result: { kind: 'error', message: 'syntax error: 가상전자' } }, 'open', false],
    [{ result: pdf(), parsed: { trades: [{ ...trade, netAmount: 30 }], unparsed: [] } }, undefined, false],
    [{ result: pdf(), parsed: { trades: [trade], unparsed: [] } }, 'partial', false],
    [{ result: pdf(), parsed: { trades: [], unparsed: [] } }, 'empty', true],
    [{ result: pdf(), parsed: null }, 'unknown', true],
    [{ result: pdf(), parsed: null, crash: { broker: 'TOSS', at: 'E' } }, 'crash', true],
  ]
  for (const [o, kind, blocking] of cases) {
    assert.equal(problem(o)?.kind, kind)
    assert.equal(isBlocking(o), blocking)
  }
})

test('파서가 던진 예외는 원문 없이 위치와 쪽만 남긴다', () => {
  const parse = (pages: Line[][]) => {
    if (pages.flat().some((l) => l.text === '나쁜 줄')) throw new TypeError('가상전자 77.77 at 비밀.ts:1:1')
    return { trades: [], unparsed: [] }
  }
  const out = readPages([[line('첫 쪽')], [line('나쁜 줄')]], 'a.pdf', [{ broker: 'TOSS', is: () => true, parse }])
  assert.equal(out.parsed, null)
  assert.equal(out.crash?.page, 2)
  assert.match(out.crash!.at, /^TypeError bug\.test\.ts:\d+:\d+/)
  assert.doesNotMatch(out.crash!.at, /가상전자|77\.77|비밀/)
})

test('양식에 쓰는 말만 남기고 가린다', () => {
  const cases: [string, string][] = [
    ['홍길동', '○○○'],
    ['해외주식매수대금', '해외주식매수대금'],
    ['가상전자(US00000B2022)', '○○○○(XX99999X9999)'],
    ['가상 글로벌 배당 성장 ETF', '○○ ○○○ ○○ ○○ XXX'], // 종목명 속의 양식 낱말도 가린다
    ['1,466.80 ($ 1,002.468)', '9,999.99 ($ 9,999.999)'],
    ['0 ($ 0.00) 0.01 10', '0 ($ 0.00) 9.99 99'],
    ['계좌번호 : 1234-5678-90  홍길동-Super365 /홍길동', '계좌번호 : 9999-9999-99  ○○○-Xxxxx999 /○○○'],
    ['2025년 1월 1일 ~ 2025년 12월 31일', '9999년 9월 9일 ~ 9999년 99월 99일'],
    ['주 원 일', '○ ○ ○'],
    ['키움증권', '○○○○'], // 그 회사 주식일 수 있다
    ['키움증권(주)', '키움증권(주)'],
    ['Overseas Stock Buy', 'Overseas Stock Buy'],
    ['Regular F. Interest', 'Regular F. Interest'],
    ['Input of DR', 'Input of DR'],
    ['T. Rowe Price Dividend', 'X. Xxxx Xxxxx Xxxxxxxx'],
    ['Kiwoom Securities', 'Xxxxxx Xxxxxxxxxx'],
    ['Kiwoom Securities Co., Ltd.', 'Kiwoom Securities Co., Xxx.'],
    ['Super365-USD RP', 'Super365-USD RP'],
    ['１２３ Ａé漢', '999 ○○○'],
  ]
  for (const [from, to] of cases) {
    assert.equal(maskText(from), to)
    assert.equal(maskText(to), to, '두 번 가려도 같다')
  }
})

for (const [file, pages] of fixtures) {
  test(`${file}: 가린 글자로도 같은 결과가 나오고 개인정보는 남지 않는다`, () => {
    const masked = pages.map((p) => p.map((l) => ({ ...l, text: maskText(l.text) })))
    const p = PARSERS.find((p) => p.is(pages))!
    assert.deepEqual(PARSERS.filter((q) => q.is(masked)), [p])
    const [a, b] = [p.parse(pages, file), p.parse(masked, file)]
    assert.deepEqual(b.trades.map((t) => t.side), a.trades.map((t) => t.side))
    assert.deepEqual(b.unparsed.map((u) => u.page), a.unparsed.map((u) => u.page))
    const text = masked.flat().map((l) => l.text).join('\n')
    assert.doesNotMatch(text.replace(/(?:슈퍼|Super)365/g, ''), /[1-8]|홍|가상|길동/)
  })
}

test('보내는 내용에 거래, 파일 이름, 오류 원문이 없고 문제가 난 쪽만 담는다', () => {
  const pages = [[line('거래내역서')], [line('가상전자 11')], [line('가상전자 77.77')]]
  const items: (Outcome & { name: string })[] = [
    { name: '비밀파일.pdf', result: pdf(pages), parsed: { trades: [trade], unparsed: [{ page: 3, lines: ['가상전자 77.77'] }] } },
    { name: '비밀파일.pdf', result: { kind: 'error', message: 'syntax error: 가상전자 77.77' } },
  ]
  const r = buildBug(items, true, 'UA', 'b1')
  assert.doesNotMatch(JSON.stringify(r), /비밀|가상|77|syntax/)
  assert.deepEqual(r.files.map((f) => f.pages.map((p) => p.page)), [[1, 3], []])
  assert.equal(r.files[0].pages[0].lines[0].x, 1.23)
  assert.deepEqual(r.facts, ['토스증권: 읽지 못한 거래 1건, 금액이 맞지 않는 거래 1건', '파일을 열지 못함', '브라우저: UA'])
  assert.deepEqual(buildBug(items, false, 'UA', 'b1').files, [])
})

test('큰 파일은 서버가 받는 크기에 맞춰 쪽을 줄이고, 파일마다 첫 쪽은 남긴다', () => {
  const size = (r: object) => Buffer.byteLength(JSON.stringify({ ...r, note: '가'.repeat(MAX_TEXT), broker: 'NH투자증권' }))
  const big = (lines: number, pages: number): Outcome => {
    const page = Array.from({ length: lines }, () => line('가상전자 1,466.80'))
    return { result: pdf(Array.from({ length: pages }, () => page)), parsed: null }
  }
  const pagesOf = (items: Outcome[]) => {
    const r = buildBug(items, true, 'U'.repeat(300), 'b1')
    assert.ok(size(r) < MAX_BODY, `${size(r)}바이트`)
    return r.files.map((f) => f.pages.map((p) => p.page))
  }
  assert.deepEqual(pagesOf([big(150, 9)]), [[1, 2, 3, 4, 5]]) // 보통 크기는 그대로 담는다
  const one = pagesOf([big(800, 9)])[0]
  assert.ok(one.length > 0 && one.length < 5)
  const many = pagesOf(Array.from({ length: 5 }, () => big(400, 9)))
  assert.ok(many.every((p) => p[0] === 1 && p.length < 5))
  assert.deepEqual(pagesOf([big(6000, 2)]), [[]]) // 한 쪽이 상한보다 커도 진단은 보낸다
})

test('금액이 맞지 않는 거래는 어느 해든 문제로 본다', () => {
  for (const year of [2023, 2025, 2026, 2027])
    assert.equal(problem({ result: pdf(), parsed: { trades: [{ ...trade, tradeDate: `${year}-03-04` }], unparsed: [] } })?.kind, 'partial')
})

test('이슈 주소: 특수문자가 그대로 전해지고 길이가 GitHub 한도 안이다', () => {
  const url = new URL(issueUrl('A&B #1\n둘째 줄', ['브라우저: UA']))
  assert.equal(url.origin + url.pathname, 'https://github.com/giantsight-labs/invest-recap/issues/new')
  assert.equal(url.searchParams.get('title'), '[오류 제보] A&B #1')
  assert.match(url.searchParams.get('body')!, /A&B #1\n둘째 줄[\s\S]*- 브라우저: UA/)

  const many = Array.from({ length: 50 }, () => ({ result: pdf(), parsed: { trades: [trade], unparsed: [{ page: 1, lines: [] }] } }))
  assert.ok(issueUrl('가'.repeat(MAX_TEXT * 2), facts(many, 'x'.repeat(999))).length < 8000)
  assert.doesNotThrow(() => issueUrl('😀'.repeat(MAX_TEXT), []))
})

test('양식에 쓰는 말이 길게 이어져도 금방 가린다', () => {
  const start = performance.now()
  assert.equal(maskText('계좌번호'.repeat(240)), '계좌번호'.repeat(240))
  assert.equal(maskText(`${'계좌번호'.repeat(240)}홍`), '○'.repeat(961))
  assert.ok(performance.now() - start < 200)
})
