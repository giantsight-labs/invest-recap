// 파일 바이트 → 원시 텍스트 추출. DOM을 쓰지 않으므로 Worker와 Node 양쪽에서 돈다.
import * as mupdf from 'mupdf'
import * as XLSX from 'xlsx'

export type Line = { x: number; y: number; w: number; h: number; text: string }

export type Extracted =
  | { kind: 'pdf'; pages: Line[][] }
  | { kind: 'xls'; rows: string[][] }
  | { kind: 'need-password' }

type StextJson = { blocks: { lines?: { bbox: Omit<Line, 'text'>; text: string }[] }[] }

function extractPdf(bytes: Uint8Array, password?: string): Extracted {
  const doc = mupdf.Document.openDocument(bytes, 'application/pdf')
  try {
    if (doc.needsPassword() && !(password && doc.authenticatePassword(password))) {
      return { kind: 'need-password' }
    }
    const pages: Line[][] = []
    for (let i = 0; i < doc.countPages(); i++) {
      const page = doc.loadPage(i)
      const stext = page.toStructuredText('preserve-whitespace')
      const json: StextJson = JSON.parse(stext.asJSON())
      pages.push(json.blocks.flatMap((b) => b.lines ?? []).map((l) => ({ ...l.bbox, text: l.text })))
      stext.destroy()
      page.destroy()
    }
    return { kind: 'pdf', pages }
  } finally {
    doc.destroy()
  }
}

function extractXls(bytes: Uint8Array): Extracted {
  // 진짜 바이너리 .xls(OLE)나 .xlsx(zip)면 SheetJS에 그대로 넘긴다.
  const isBinary = bytes[0] === 0xd0 || bytes[0] === 0x50
  let wb: XLSX.WorkBook
  if (isBinary) {
    wb = XLSX.read(bytes, { type: 'array', raw: true })
  } else {
    // 키움 가짜 .xls는 HTML 테이블이다. charset 선언이 없으면 EUC-KR로 본다.
    const head = new TextDecoder('latin1').decode(bytes.subarray(0, 2048))
    const charset = /charset=["']?([\w-]+)/i.exec(head)?.[1] ?? 'euc-kr'
    wb = XLSX.read(new TextDecoder(charset).decode(bytes), { type: 'string', raw: true })
  }
  const rows = XLSX.utils.sheet_to_json<string[]>(wb.Sheets[wb.SheetNames[0]], {
    header: 1,
    raw: false,
    defval: '',
  })
  return { kind: 'xls', rows }
}

export function extract(bytes: Uint8Array, password?: string): Extracted {
  const isPdf = bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 // %PDF
  return isPdf ? extractPdf(bytes, password) : extractXls(bytes)
}
