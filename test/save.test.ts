import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { parseKiwoom } from '../src/brokers/kiwoom.ts'
import { parseMeritz } from '../src/brokers/meritz.ts'
import { parseToss } from '../src/brokers/toss.ts'
import { buildReport, YEAR } from '../src/report.ts'
import { pack, type Saved, unpack } from '../src/save.ts'
import type { Line, Trade } from '../src/schema.ts'
import { buildTotals } from '../src/totals.ts'

const load = (name: string): Line[][] => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'))
const toss = parseToss(load('toss-usd'), '홍길동-토스.pdf').trades
const files = [
  toss,
  toss.slice(0, 5), // 겹친 파일
  parseKiwoom(load('kiwoom-usd'), '홍길동-키움.pdf').trades,
  parseMeritz(load('meritz-usd'), '홍길동-메리츠.pdf').trades,
]
const [from, to] = buildTotals(files).stocks
const links = { [from.key]: to.key } // 사용자가 직접 이은 종목
const open = (raw: string) => unpack(raw) as Saved
const AT = new Date('2026-12-26T03:00:00Z')

test('저장했다 열어도 결산과 합계가 같다', () => {
  const back = open(pack(files, links, 2, AT))
  assert.equal(back.unparsed, 2)
  assert.equal(back.at, AT.toISOString())
  // 계좌 이름과 원본 위치만 다르다
  const plain = (x: unknown) =>
    JSON.parse(JSON.stringify(x, (k, v) => (['accountMasked', 'account', 'id', 'source'].includes(k) ? undefined : v)))
  assert.ok(buildReport(files))
  assert.notDeepEqual(plain(buildTotals(files)), plain(buildTotals(files, '', undefined, { links }))) // 이은 것이 합계에 드러난다
  assert.deepEqual(plain(buildReport(back.files, { links: back.links })), plain(buildReport(files, { links })))
  assert.deepEqual(plain(buildTotals(back.files, '', undefined, { links: back.links })), plain(buildTotals(files, '', undefined, { links })))
})

test('계좌번호와 파일 이름, 종목이 아닐 수 있는 이름은 저장하지 않는다', () => {
  const etc: Trade = { ...toss[0], side: 'ETC', name: '김철수', ticker: undefined }
  const extra = { ...toss[0], memo: '박영희' } // 나중에 Trade에 항목이 늘어도 저장되지 않는다
  const raw = pack([...files, [etc, extra]], links, 0, AT)
  for (const word of ['홍길동', '.pdf', '김철수', '박영희', ...files.flat().map((t) => t.accountMasked)]) assert.ok(!raw.includes(word), word)
})

test('형식이나 해가 다르거나 깨진 것은 열지 않는다', () => {
  const s = open(pack(files, links, 0, AT))
  assert.equal(unpack(null), null)
  for (const raw of ['', '{', 'null', '[]', JSON.stringify({ ...s, v: 0 }), JSON.stringify({ ...s, year: YEAR - 1 })])
    assert.equal(unpack(raw), 'broken')
})
