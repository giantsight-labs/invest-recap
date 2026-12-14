// docs/계산-방식.md를 화면에 그리기 위한 최소 파서. 빈 줄로 나뉜 제목·문단·목록·표만 안다.
// ponytail: 문서가 이 범위를 벗어나면(중첩 목록, 링크, 코드) test/md.test.ts가 깨진다. 그때 마크다운 라이브러리로 바꾼다.
export type Block =
  | { type: 'h'; level: number; text: string }
  | { type: 'p'; text: string }
  | { type: 'ul'; items: string[] }
  | { type: 'table'; head: string[]; rows: string[][] }

const cells = (line: string) => line.split('|').slice(1, -1).map((c) => c.trim())

export function parseMd(src: string): Block[] {
  return src
    .trim()
    .split(/\n{2,}/)
    .map((chunk): Block => {
      const lines = chunk.split('\n')
      const h = /^(#+) (.*)$/.exec(lines[0])
      if (h) return { type: 'h', level: h[1].length, text: h[2] }
      if (lines[0].startsWith('|')) return { type: 'table', head: cells(lines[0]), rows: lines.slice(2).map(cells) }
      if (lines.every((l) => l.startsWith('- '))) return { type: 'ul', items: lines.map((l) => l.slice(2)) }
      return { type: 'p', text: lines.join(' ') }
    })
}
