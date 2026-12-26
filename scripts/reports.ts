// 오류 제보 보기.
//   npm run reports                 같은 오류끼리 묶어 많은 순서로 보여 준다
//   npm run reports -- <접수 번호>   가린 글자를 local-samples/reports/에 픽스처 형식으로 저장하고 지금 파서로 읽어 본다
// 뒤에 --local을 붙이면 wrangler dev의 로컬 저장소를 본다.
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { ID } from '../server/index.ts'
import { readPages, type BugReport } from '../src/bug.ts'

const args = process.argv.slice(2)
const id = args.find((a) => !a.startsWith('--'))
const where = args.includes('--local') ? '--local' : '--remote'

function query<T>(sql: string): T[] {
  const out = execFileSync('npx', ['wrangler', 'd1', 'execute', 'DB', where, '--json', '--command', sql], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
  return JSON.parse(out)[0].results
}

if (!id) {
  console.table(
    query(
      "SELECT sig AS 오류, COUNT(*) AS 건수, date(MAX(created_at), 'unixepoch') AS 최근, (SELECT id FROM reports r WHERE r.sig = reports.sig ORDER BY created_at DESC LIMIT 1) AS 접수번호 FROM reports GROUP BY sig ORDER BY 건수 DESC",
    ),
  )
} else {
  if (!ID.test(id)) throw new Error('접수 번호 형식이 아니에요')
  const [row] = query<{ body: string }>(`SELECT body FROM reports WHERE id = '${id}'`)
  if (!row) throw new Error('그 번호의 제보가 없어요')
  const { files, ...rest }: BugReport = JSON.parse(row.body)
  console.log(rest)
  mkdirSync('local-samples/reports', { recursive: true })
  files.forEach((f, i) => {
    const path = `local-samples/reports/${id}-${i + 1}.json`
    const pages = f.pages.map((p) => p.lines)
    writeFileSync(path, JSON.stringify(pages, null, 1))
    const { parsed, crash } = readPages(pages, path)
    const now = crash ? `멈춤: ${crash.at}` : parsed ? `거래 ${parsed.trades.length}건, 읽지 못한 거래 ${parsed.unparsed.length}건` : '모르는 양식'
    console.log(`${path}\n  제보: ${f.text} (${f.pageCount}쪽 중 ${f.pages.map((p) => p.page).join(', ')}쪽)${f.at ? `\n  위치: ${f.at}` : ''}\n  지금 파서: ${now}`)
  })
}
