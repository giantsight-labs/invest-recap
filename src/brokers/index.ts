// 규칙: src/brokers/ 안의 파일은 src/schema.ts와 이 폴더의 파일만 가져온다.
import type { Line, Parsed, Trade } from '../schema.ts'
import { isKiwoom, parseKiwoom } from './kiwoom.ts'
import { isMeritz, parseMeritz } from './meritz.ts'
import { isToss, parseToss } from './toss.ts'

// 증권사 추가 = 파서 파일 하나 + 여기 한 줄. 공통 테스트(test/brokers.test.ts)가 이 목록을 돈다.
export const PARSERS: { broker: Trade['broker']; is: (pages: Line[][]) => boolean; parse: (pages: Line[][], file: string) => Parsed }[] = [
  { broker: 'TOSS', is: isToss, parse: parseToss },
  { broker: 'KIWOOM', is: isKiwoom, parse: parseKiwoom },
  { broker: 'MERITZ', is: isMeritz, parse: parseMeritz },
]

// 맞는 첫 파서의 결과. 맞는 양식이 없으면 null.
export function parseFile(pages: Line[][], file: string): Parsed | null {
  const p = PARSERS.find((p) => p.is(pages))
  return p ? p.parse(pages, file) : null
}
