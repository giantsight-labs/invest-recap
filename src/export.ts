// 거래 → 통합 엑셀/CSV. 순수 함수만 둔다.
// xlsx가 무거워서 App은 이 파일을 버튼을 누를 때 동적 import로 불러온다.
import * as XLSX from 'xlsx'
import type { Report } from './report.ts'
import { dedupe } from './report.ts'
import type { Trade } from './schema.ts'
import { verify } from './verify.ts'

type Cell = string | number
export type Sheet = Cell[][] // 첫 행이 머리글

const HEADER = [
  '거래일자', '증권사', '계좌', '종목코드', '종목명', '구분', '수량', '단가', '통화', '거래대금', '수수료', '제세금',
  '정산금액', '환율', '거래 후 보유 수량', '검산', '원본',
]
const BROKER = { TOSS: '토스증권', KIWOOM: '키움증권' }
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
    ...r.axes.map((a) => [a.axis, a.label ?? '표본 부족', a.basis]),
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
  ]
}

const quote = (c: Cell) => {
  const s = String(c)
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
}

// 엑셀이 UTF-8로 읽게 BOM을 붙인다.
export const toCsv = (rows: Sheet) => '﻿' + rows.map((r) => r.map(quote).join(',')).join('\r\n') + '\r\n'

export function toXlsx(trades: Sheet, report: Report | null): ArrayBuffer {
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(trades), '거래')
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
      : new Blob([toXlsx(rows, report)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  return { name: fileName(rows, ext), blob }
}
