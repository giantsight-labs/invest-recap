// 가상 샘플 PDF 생성: `npm run sample` → public/sample.pdf
// 데이터는 전부 가상이고 실제 증권사 양식이 아니다. 익명화 fixture가 생기면 교체한다 (계획서 v1.1 7장 Day 3).
import { writeFileSync } from 'node:fs'
import * as mupdf from 'mupdf'

export const SAMPLE_PASSWORD = '900101'

const COLS = [50, 130, 180, 250, 300, 370, 420, 470]
const ROWS = [
  ['DATE', 'SIDE', 'TICKER', 'QTY', 'PRICE', 'FEE', 'TAX', 'NET'],
  ['2026-11-18', 'BUY', '005930', '10', '75,000', '110', '0', '750,110'],
  ['2026-11-20', 'SELL', '005930', '4', '78,000', '45', '561', '311,394'],
  ['2026-11-21', 'BUY', 'AAPL', '0.5', '230.40', '0.12', '0', '115.32'],
]

export function makeSamplePdf(): Uint8Array {
  const doc = new mupdf.PDFDocument()
  const font = doc.addSimpleFont(new mupdf.Font('Helvetica'))
  const resources = doc.addObject({ Font: { F1: font } })
  const contents = ROWS.flatMap((row, r) =>
    row.map((cell, c) => `BT /F1 10 Tf 1 0 0 1 ${COLS[c]} ${780 - r * 20} Tm (${cell}) Tj ET`),
  ).join('\n')
  doc.insertPage(-1, doc.addPage([0, 0, 595, 842], 0, resources, contents))
  const pw = SAMPLE_PASSWORD
  // asUint8Array는 WASM 메모리를 가리키는 뷰라서 복사해 둔다.
  return doc.saveToBuffer(`encrypt=aes-256,user-password=${pw},owner-password=${pw}`).asUint8Array().slice()
}

if (import.meta.main) {
  writeFileSync('public/sample.pdf', makeSamplePdf())
  console.log('public/sample.pdf 생성')
}
