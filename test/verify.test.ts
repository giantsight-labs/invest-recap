import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Trade } from '../src/schema.ts'
import { verify } from '../src/verify.ts'

const base: Trade = {
  id: 'sample.pdf#1-1',
  tradeDate: '2026-11-18',
  broker: 'TOSS',
  accountMasked: '123-**-****89',
  ticker: '005930',
  name: '삼성전자',
  side: 'BUY',
  qty: 10,
  price: 75000,
  currency: 'KRW',
  grossAmount: 750000,
  fee: 110,
  tax: 0,
  netAmount: 750110,
  source: { file: 'sample.pdf', page: 1, row: 1 },
}

test('BUY: 수량×단가 + 수수료 + 세금', () => {
  assert.deepEqual(verify(base), { status: 'PASS', diff: 0 })
})

test('SELL: 수량×단가 − 수수료 − 세금', () => {
  const t: Trade = { ...base, side: 'SELL', qty: 4, price: 78000, fee: 45, tax: 561, netAmount: 311394 }
  assert.equal(verify(t).status, 'PASS')
})

test('DIVIDEND: 세전 배당금 − 수수료 − 세금 (수량×단가를 쓰지 않는다)', () => {
  const t: Trade = { ...base, side: 'DIVIDEND', qty: 0, price: 0, grossAmount: 3610, fee: 0, tax: 555, netAmount: 3055 }
  assert.equal(verify(t).status, 'PASS')
})

test('ETC는 검산하지 않는다', () => {
  assert.equal(verify({ ...base, side: 'ETC', netAmount: 1 }).status, 'SKIP')
})

test('KRW는 ±1원까지 통과하고 2원부터 실패한다', () => {
  assert.equal(verify({ ...base, netAmount: 750111 }).status, 'PASS')
  assert.deepEqual(verify({ ...base, netAmount: 750112 }), { status: 'FAIL', diff: 2 })
})

test('USD 소수점 주식: 부동소수점 잡음은 통과, 0.02 차이는 실패', () => {
  const t: Trade = { ...base, currency: 'USD', qty: 0.5, price: 230.4, fee: 0.12, tax: 0, netAmount: 115.32 }
  assert.equal(verify(t).status, 'PASS')
  assert.equal(verify({ ...t, qty: 0.1, price: 0.2, fee: 0, netAmount: 0.02 }).status, 'PASS')
  assert.deepEqual(verify({ ...t, netAmount: 115.34 }), { status: 'FAIL', diff: 0.02 })
})

test('USD 단가 반올림: 수량이 많으면 그만큼만 더 봐준다', () => {
  // 평균 단가 12.34567을 12.3457로 적은 1,000주
  const t: Trade = { ...base, currency: 'USD', qty: 1000, price: 12.3457, fee: 0, tax: 0, grossAmount: 12345.67, netAmount: 12345.67 }
  assert.deepEqual(verify(t), { status: 'PASS', diff: -0.03 })
  assert.equal(verify({ ...t, netAmount: 12345.63 }).status, 'FAIL') // 0.07 > 0.01 + 0.05
  assert.equal(verify({ ...t, side: 'DIVIDEND', netAmount: 12345.65 }).status, 'FAIL') // 배당은 단가를 쓰지 않는다
})
