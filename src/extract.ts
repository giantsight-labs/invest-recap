// 파일 바이트 → 원시 텍스트 추출. DOM을 쓰지 않으므로 Worker와 Node 양쪽에서 돈다.
import * as mupdf from 'mupdf'

export type Line = { x: number; y: number; w: number; h: number; text: string }

export type Extracted =
  | { kind: 'pdf'; pages: Line[][] }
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

export function extract(bytes: Uint8Array, password?: string): Extracted {
  const isPdf = bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 // %PDF
  if (!isPdf) throw new Error('PDF가 아닌 파일')
  return extractPdf(bytes, password)
}
