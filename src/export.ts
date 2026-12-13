// 거래 → 통합 엑셀/CSV. 순수 함수만 둔다.
// xlsx가 무거워서 App은 이 파일을 버튼을 누를 때 동적 import로 불러온다.
import * as XLSX from 'xlsx'
import type { Report } from './report.ts'
import { dedupe } from './report.ts'
import { BROKER, type Trade } from './schema.ts'
import { avgCost, buildTotals, type Holding, type Sums, type Totals } from './totals.ts'
import { verify } from './verify.ts'

type Cell = string | number
export type Sheet = Cell[][] // 첫 행이 머리글

const HEADER = [
  '거래일자', '증권사', '계좌', '종목코드', '종목명', '구분', '수량', '단가', '통화', '거래대금', '수수료', '제세금',
  '정산금액', '환율', '거래 후 보유 수량', '검산', '원본',
]
const SIDE = { BUY: '매수', SELL: '매도', DIVIDEND: '배당', ETC: '기타' }
const STATUS = { PASS: '통과', FAIL: '오차', SKIP: '제외' }

export function tradeRows(files: Trade[][]): Sheet {
  const { trades } = dedupe(files)
  return [
    HEADER,
    ...trades.map((t) => {
      const v = verify(t)
      return [
        t.tradeDate, BROKER[t.broker], t.accountMasked, t.ticker ?? '', t.name, SIDE[t.side], t.qty, t.price,
        t.currency, t.grossAmount, t.fee, t.tax, t.netAmount, t.fxRate ?? '', t.balanceQty ?? '',
        v.status === 'FAIL' ? `오차 ${v.diff}` : STATUS[v.status],
        `${t.source.file} ${t.source.page}쪽 ${t.source.row}행`,
      ]
    }),
  ]
}

export function reportRows(r: Report): Sheet {
  const { coverage: c, metrics: x } = r
  return [
    ['항목', '값', '근거'],
    ['분석 범위', `${c.from} ~ ${c.to}`],
    ['계좌 수', c.accounts],
    ['거래 수', c.trades],
    ['중복 제거', c.duplicates],
    ['매도 거래 수', c.sells],
    ['보유일을 계산한 매도 수', c.analyzed],
    ...c.excluded.map((e) => ['분석 제외 종목', e.name, e.reason]),
    ...r.axes.map((a) => [a.axis, a.label ?? '판단 보류', a.basis]),
    ...x.realized.flatMap((p) => [
      [`실현손익 (${p.currency})`, p.pnl],
      [`실현 원가 (${p.currency})`, p.cost],
    ]),
    ...(x.realizedKrw
      ? [
          ['실현손익 (원화 환산)', x.realizedKrw.pnl],
          ['실현 원가 (원화 환산)', x.realizedKrw.cost],
          ['그중 환율 변동분 (원화)', x.realizedKrw.fx],
        ]
      : []),
    ...x.fees.flatMap((f) => [
      [`수수료 (${f.currency})`, f.fee],
      [`제세금 (${f.currency})`, f.tax],
    ]),
    ['비용 비율 (수수료+제세금 ÷ 거래대금)', x.feeRatio],
    ...(x.buys
      ? [
          ['ETF 비중 (매수 금액 기준)', x.etf.share, x.etf.names.join(', ')],
          ['2배 레버리지 비중 (매수 금액 기준)', x.leverage.x2],
          ['3배 레버리지 비중 (매수 금액 기준)', x.leverage.x3, x.leverage.names.join(', ')],
        ]
      : []),
    ...(x.avgBuy !== undefined ? [[`한 번 살 때 평균 금액 (${x.currency})`, x.avgBuy]] : []),
    ...x.mostTraded.map((s, i) => [`가장 자주 사고판 종목 ${i + 1}`, s.name, `${s.trades}번`]),
    ...x.dividends.map((d) => [`받은 배당금 (${d.currency})`, d.net]),
    ...(x.busiest ? [['가장 바빴던 달', x.busiest.month, `${x.busiest.trades}번`]] : []),
  ]
}

// 종목별 합계 시트와 증권사별 합계 시트. 금액은 거래 통화 그대로다.
const SUM_HEADER = ['산 수량', '산 금액', '판 수량', '판 금액', '실현손익', '원가를 모르는 매도', '배당', '수수료', '제세금']
const sums = (s: Sums): Cell[] => [
  s.buyQty, s.buyAmount, s.sellQty, s.sellAmount, s.realized, s.unknownSells, s.dividends, s.fee, s.tax,
]
const marks = (h: Holding) => [h.mismatch && '잔고 불일치', h.unknownSells > 0 && '원가 모르는 매도'].filter(Boolean).join(', ')
const holding = (h: Holding): Cell[] => [...sums(h), h.heldQty, avgCost(h) ?? '', marks(h)]

export function totalsRows(t: Totals): { stocks: Sheet; accounts: Sheet } {
  const tail = [...SUM_HEADER, '남은 수량', '평균 매수 단가', '표시']
  return {
    stocks: [
      ['종목명', '종목 키', '통화', '증권사', ...tail],
      ...t.stocks.map((s) => [s.name, s.key, s.currency, s.brokers.map((b) => BROKER[b]).join(', '), ...holding(s)]),
      ...t.byCurrency.map((c) => ['전체 합계', '', c.currency, '', ...sums(c)]),
    ],
    accounts: [
      ['종목명', '종목 키', '통화', '증권사', '계좌', ...tail],
      ...t.stocks.flatMap((s) => s.accounts.map((a) => [s.name, s.key, s.currency, BROKER[a.broker], a.account, ...holding(a)])),
    ],
  }
}

const quote = (c: Cell) => {
  const s = String(c)
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
}

// 엑셀이 UTF-8로 읽게 BOM을 붙인다.
export const toCsv = (rows: Sheet) => '﻿' + rows.map((r) => r.map(quote).join(',')).join('\r\n') + '\r\n'

export function toXlsx(trades: Sheet, report: Report | null, totals?: Totals): ArrayBuffer {
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(trades), '거래')
  if (totals?.stocks.length) {
    const t = totalsRows(totals)
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(t.stocks), '종목별 합계')
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(t.accounts), '증권사별 합계')
  }
  if (report) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(reportRows(report)), '보고서 요약')
  return XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
}

// 거래일자는 정렬된 첫 열이다.
export const fileName = (trades: Sheet, ext: 'xlsx' | 'csv') =>
  `k-tradelocal-거래-${trades[1][0]}_${trades.at(-1)![0]}.${ext}`

// 내보낼 거래가 없으면 null. 다운로드는 DOM이 있는 App에서 한다.
export function exportFile(files: Trade[][], report: Report | null, ext: 'xlsx' | 'csv'): { name: string; blob: Blob } | null {
  const rows = tradeRows(files)
  if (rows.length < 2) return null
  const blob =
    ext === 'csv'
      ? new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8' })
      : new Blob([toXlsx(rows, report, buildTotals(files))], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  return { name: fileName(rows, ext), blob }
}
