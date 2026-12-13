import type { Extracted } from './extract.ts'
import { isKiwoom, parseKiwoom } from './kiwoom.ts'
import { isMeritz, parseMeritz } from './meritz.ts'
import type { Trade } from './schema.ts'
import { isToss, parseToss, type Unparsed } from './toss.ts'

export type Parsed = { trades: Trade[]; unparsed: Unparsed[] }

// 자기 양식이 아니면 null을 돌려준다. 증권사 추가 = 파서 파일 하나 + 여기 한 줄.
const PARSERS: ((x: Extracted, file: string) => Parsed | null)[] = [
  (x, file) => (x.kind === 'pdf' && isToss(x.pages) ? parseToss(x.pages, file) : null),
  (x, file) => (x.kind === 'pdf' && isKiwoom(x.pages) ? parseKiwoom(x.pages, file) : null),
  (x, file) => (x.kind === 'pdf' && isMeritz(x.pages) ? parseMeritz(x.pages, file) : null),
]

export function parseFile(x: Extracted, file: string): Parsed | null {
  for (const p of PARSERS) {
    const r = p(x, file)
    if (r) return r
  }
  return null
}
