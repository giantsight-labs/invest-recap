import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as XLSX from 'xlsx'
import { exportFile, fileName, reportRows, toCsv, toXlsx, tradeRows } from '../src/export.ts'
import { buildReport } from '../src/report.ts'
import { buildTotals } from '../src/totals.ts'
import type { Trade } from '../src/schema.ts'

let n = 0
// 가상 거래. 단가 = 정산금액 ÷ 수량이라 검산을 통과한다.
const t = (date: string, side: Trade['side'], qty: number, net: number, extra: Partial<Trade> = {}): Trade => ({
  id: `t#${n++}`,
  tradeDate: date,
  broker: 'TOSS',
  accountMasked: '123-**-***9',
  ticker: 'X',
  name: '가상주식',
  side,
  qty,
  price: net / qty,
  currency: 'USD',
  grossAmount: net,
  fee: 0,
  tax: 0,
  netAmount: net,
  source: { file: 'a.pdf', page: 1, row: n },
  ...extra,
})

const buy = t('2025-01-02', 'BUY', 10, 1000, { fxRate: 1400, balanceQty: 10 })
const sell = t('2025-02-03', 'SELL', 4, 480, { name: '가상, "따옴표" 주식', netAmount: 470, balanceQty: 6 })
const etc = t('2025-01-05', 'ETC', 0, 0, { ticker: undefined })
const files = [[buy, sell], [buy, etc]] // 두 번째 파일의 buy는 중복

test('행 배열: 열 순서, 숫자 셀, 한국어 구분, 검산', () => {
  const rows = tradeRows(files)
  assert.deepEqual(rows[0], [
    '거래일자', '증권사', '계좌', '종목코드', '종목명', '구분', '수량', '단가', '통화', '거래대금', '수수료', '제세금',
    '정산금액', '환율', '거래 후 보유 수량', '검산', '원본',
  ])
  assert.equal(rows.length, 4) // 중복 제거 후 3건
  assert.deepEqual(rows[1], [
    '2025-01-02', '토스증권', '123-**-***9', 'X', '가상주식', '매수', 10, 100, 'USD', 1000, 0, 0, 1000, 1400, 10, '통과',
    `a.pdf 1쪽 ${buy.source.row}행`,
  ])
  assert.deepEqual(rows.map((r) => r[5]), ['구분', '매수', '기타', '매도']) // 날짜순
  assert.equal(rows[2][3], '')
  assert.equal(rows[2][15], '제외')
  assert.equal(rows[3][15], '오차 -10')
  for (const i of [6, 7, 9, 10, 11, 12]) assert.equal(typeof rows[3][i], 'number')
  assert.equal(fileName(rows, 'xlsx'), 'k-tradelocal-거래-2025-01-02_2025-02-03.xlsx')
})

test('CSV: BOM과 이스케이프', () => {
  const csv = toCsv(tradeRows(files))
  assert.ok(csv.startsWith('﻿거래일자,증권사,'))
  const last = csv.trimEnd().split('\r\n').at(-1)!
  assert.ok(last.startsWith('2025-02-03,토스증권,123-**-***9,X,"가상, ""따옴표"" 주식",매도,4,120,USD,480,'))
})

test('xlsx: 시트 이름과 첫 행', () => {
  const rows = tradeRows(files)
  const wb = XLSX.read(new Uint8Array(toXlsx(rows, buildReport(files))), { type: 'array' })
  assert.deepEqual(wb.SheetNames, ['거래', '보고서 요약'])
  const aoa = (name: string) => XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1 })
  assert.deepEqual(aoa('거래')[0], rows[0])
  assert.deepEqual(aoa('거래')[1].slice(6, 8), [10, 100]) // 숫자 셀로 다시 읽힌다
  assert.deepEqual(aoa('보고서 요약')[1], ['분석 범위', '2025-01-02 ~ 2025-02-03'])

  const noReport = XLSX.read(new Uint8Array(toXlsx(rows, null)), { type: 'array' })
  assert.deepEqual(noReport.SheetNames, ['거래'])
})

test('exportFile: 파일명과 형식, 거래가 없으면 null', async () => {
  const csv = exportFile(files, null, 'csv')!
  assert.equal(csv.name, 'k-tradelocal-거래-2025-01-02_2025-02-03.csv')
  assert.deepEqual([...new Uint8Array(await csv.blob.arrayBuffer()).subarray(0, 3)], [0xef, 0xbb, 0xbf])
  assert.equal(exportFile([[]], null, 'xlsx'), null)
})

test('xlsx: 합계 시트의 금액이 거래 시트와 맞는다', () => {
  const rows = tradeRows(files)
  const wb = XLSX.read(new Uint8Array(toXlsx(rows, buildReport(files), buildTotals(files))), { type: 'array' })
  assert.deepEqual(wb.SheetNames, ['거래', '종목별 합계', '증권사별 합계', '보고서 요약'])
  const aoa = (name: string) => XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1 })
  const stocks = aoa('종목별 합계')
  assert.deepEqual(stocks[0].slice(0, 6), ['종목명', '종목 키', '통화', '증권사', '산 수량', '산 금액'])
  // 가상주식 한 줄: 산 10주 1000, 판 4주 470, 남은 6주. 매도는 검산 오차라 원가를 모르는 매도로 센다.
  assert.deepEqual(stocks[1], ['가상주식', 'X', 'USD', '토스증권', 10, 1000, 4, 470, 0, 1, 0, 0, 0, 6, 100, '원가 모르는 매도'])
  const total = stocks.at(-1)!
  assert.equal(total[0], '전체 합계')
  const net = (side: string) => rows.slice(1).filter((r) => r[5] === side).reduce((a, r) => a + Number(r[12]), 0)
  assert.deepEqual([total[5], total[7]], [net('매수'), net('매도')])
  assert.deepEqual(aoa('증권사별 합계')[1].slice(3, 5), ['토스증권', '123-**-***9'])
})

test('보고서 요약: 새 지표 행', () => {
  const div = t('2025-03-01', 'DIVIDEND', 1, 3, { balanceQty: undefined })
  const rows = reportRows(buildReport([[buy, sell, div]])!)
  const row = (k: string) => rows.find((r) => r[0] === k)
  assert.deepEqual(row('ETF 비중 (매수 금액 기준)'), ['ETF 비중 (매수 금액 기준)', 0, ''])
  assert.ok(row('2배 레버리지 비중 (매수 금액 기준)'))
  assert.ok(row('3배 레버리지 비중 (매수 금액 기준)'))
  assert.deepEqual(row('한 번 살 때 평균 금액 (USD)'), ['한 번 살 때 평균 금액 (USD)', 1000])
  assert.deepEqual(row('가장 자주 사고판 종목 1'), ['가장 자주 사고판 종목 1', '가상주식', '2번'])
  assert.deepEqual(row('받은 배당금 (USD)'), ['받은 배당금 (USD)', 3])
  assert.deepEqual(row('가장 바빴던 달'), ['가장 바빴던 달', '2025-01', '1번'])
})
