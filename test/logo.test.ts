import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { logoOf, unpack } from '../src/logo.ts'
import { LOGOS } from '../src/logos.ts'
import type { Trade } from '../src/schema.ts'

const t = (name: string, ticker?: string, currency: Trade['currency'] = 'USD') => ({ name, ticker, currency }) as Trade

// scripts/logos.py가 만드는 표의 모양: ISIN 또는 정규화한 종목명 → 티커
const TABLE = { US0378331005: 'AAPL', US74347X8314: 'TQQQ', US88160R1014: 'TSLA', 테슬라: 'TSLA' }

const URLS = new Map(['AAPL', 'TQQQ', 'TSLA'].map((t) => [t, `blob:${t}`]))

test('ISIN, 종목코드, 이름 순으로 로고를 찾고 모르면 비운다', () => {
  const find = logoOf([t('토스가 부르는 이름', 'US0378331005'), t('메리츠 이름', 'TQQQ'), t('원화 종목', 'TSLA', 'KRW'), t('모르는 코드', 'ZZZZQ')], URLS, TABLE)
  assert.equal(find('토스가 부르는 이름'), 'blob:AAPL')
  assert.equal(find('메리츠  이름'), 'blob:TQQQ') // 공백 차이는 무시
  assert.equal(find('테슬라'), 'blob:TSLA') // 식별자 없는 키움은 이름으로
  assert.equal(find('원화 종목'), undefined)
  assert.equal(find('모르는 코드'), undefined)
  assert.equal(find('가상전자'), undefined)
})

test('묶음을 받기 전에는 로고가 없고, 받은 뒤 다시 찾으면 나온다', () => {
  const trades = [t('토스가 부르는 이름', 'US0378331005'), t('메리츠 이름', 'TQQQ')]
  for (const name of ['토스가 부르는 이름', '메리츠 이름', '테슬라']) {
    assert.equal(logoOf(trades, new Map(), TABLE)(name), undefined)
    assert.ok(logoOf(trades, URLS, TABLE)(name))
  }
})

test('묶음, 식별자 표, 원본 PNG의 티커가 같고 모두 온전한 WebP다', async () => {
  const file = new Uint8Array(readFileSync(new URL('../src/assets/logos.bin', import.meta.url)))
  const logos = unpack(file.buffer)
  const tickers = [...logos.keys()].sort()
  assert.deepEqual(tickers, [...new Set(Object.values(LOGOS))].sort())
  assert.deepEqual(tickers, readdirSync(new URL('../scripts/logos/', import.meta.url)).map((f) => f.replace(/\.png$/, '')).sort())
  let size = 4 + new DataView(file.buffer).getUint32(0, true)
  for (const [ticker, blob] of logos) {
    const b = Buffer.from(await blob.arrayBuffer())
    assert.equal(b.toString('latin1', 0, 4) + b.toString('latin1', 8, 15), 'RIFFWEBPVP8', ticker)
    assert.equal(b.readUInt32LE(4) + 8, b.length, ticker)
    size += b.length
  }
  assert.equal(size, file.length)
})
