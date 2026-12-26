// 영문 서류. 실제 영문 양식을 아직 구하지 못해, 국문 픽스처의 글자만 영문으로 바꾼 가상 파일로 확인한다.
// 실제 파일을 구하면 익명화해서 픽스처로 바꾼다.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { englishSide } from '../src/brokers/english.ts'
import { PARSERS } from '../src/brokers/index.ts'
import type { Line } from '../src/schema.ts'

const WORDS: Record<string, string> = {
  구매: 'Buy', 판매: 'Sell',
  장내매수: 'Buy', 매수: 'Buy', 장내매도: 'Sell', 매도: 'Sell', '배당금(외화)입금': 'Dividend',
  해외주식매수대금: 'Overseas Stock Buy', 해외주식매수: 'Overseas Stock Buy', 해외주식매도대금: 'Overseas Stock Sell', 해외주식매도: 'Overseas Stock Sell', 배당금: 'Dividend',
}
// 글자를 모두 영문으로 바꾼다. 회사 이름은 영문 이름으로, 모르는 말은 X로.
const english = (pages: Line[][]): Line[][] =>
  pages.map((ls) =>
    ls.map((l) => ({
      ...l,
      text: WORDS[l.text.replace(/\s/g, '')] ?? l.text.replace('키움증권', 'Kiwoom Securities ').replace('메리츠증권', 'Meritz Securities ').replace('계좌번호', 'Account No.').replace(/[가-힣]+/g, 'X'),
    })),
  )
const load = (f: string): Line[][] => JSON.parse(readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8'))

for (const [broker, file] of [['TOSS', 'toss-usd.json'], ['KIWOOM', 'kiwoom-usd.json'], ['MERITZ', 'meritz-usd.json']]) {
  test(`${broker}: 영문으로 바꿔도 같은 증권사로 알아보고 매매와 배당을 똑같이 읽는다`, () => {
    const pages = load(file)
    assert.deepEqual(PARSERS.filter((p) => p.is(english(pages))).map((p) => p.broker), [broker])
    const { parse } = PARSERS.find((p) => p.broker === broker)!
    const deals = (ps: Line[][]) =>
      parse(ps, 'f').trades.filter((t) => t.side !== 'ETC').map((t) => [t.tradeDate, t.side, t.qty, t.price, t.currency, t.netAmount, t.accountMasked])
    assert.ok(deals(pages).length > 0)
    assert.deepEqual(deals(english(pages)), deals(pages))
  })
}

test('영문 거래 구분: 매매가 아닐 수 있는 말은 추측하지 않는다', () => {
  assert.deepEqual(['Purchase', 'Overseas Stock Sale', 'Dividend'].map(englishSide), ['BUY', 'SELL', 'DIVIDEND'])
  for (const k of ['Buy Cancel', 'Dividend Tax', 'FX Buy', 'Sell Deposit', 'Rights', '매수', '']) assert.equal(englishSide(k), undefined, k)
})
