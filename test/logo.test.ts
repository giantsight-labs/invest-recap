import assert from 'node:assert/strict'
import { test } from 'node:test'
import { logoOf } from '../src/logo.ts'
import type { Trade } from '../src/schema.ts'

const t = (name: string, ticker?: string, currency: Trade['currency'] = 'USD') => ({ name, ticker, currency }) as Trade

// scripts/logos.py가 만드는 표의 모양: ISIN 또는 정규화한 종목명 → 티커
const TABLE = { US0378331005: 'AAPL', US74347X8314: 'TQQQ', US88160R1014: 'TSLA', 테슬라: 'TSLA' }

test('ISIN, 종목코드, 이름 순으로 로고를 찾고 모르면 비운다', () => {
  const find = logoOf([t('토스가 부르는 이름', 'US0378331005'), t('메리츠 이름', 'TQQQ'), t('원화 종목', 'TSLA', 'KRW'), t('모르는 코드', 'ZZZZQ')], TABLE)
  assert.equal(find('토스가 부르는 이름'), '/logos/AAPL.png')
  assert.equal(find('메리츠  이름'), '/logos/TQQQ.png') // 공백 차이는 무시
  assert.equal(find('테슬라'), '/logos/TSLA.png') // 식별자 없는 키움은 이름으로
  assert.equal(find('원화 종목'), undefined)
  assert.equal(find('모르는 코드'), undefined)
  assert.equal(find('가상전자'), undefined)
})
