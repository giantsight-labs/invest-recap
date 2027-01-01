// 첫 화면 JS의 gzip 크기가 상한을 넘으면 실패한다. `pnpm build` 다음에 CI가 실행한다: node scripts/size.ts
import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

const MAX_KB = 200

// index.html이 바로 부르는 것만 센다 (index-*.js와 함께 미리 받는 조각)
const html = readFileSync('dist/index.html', 'utf8')
const files = [...html.matchAll(/(?:src|href)="\/(assets\/[^"]+\.js)"/g)].map((m) => m[1])
if (!files.some((f) => f.startsWith('assets/index-'))) throw new Error('dist/index.html에 index-*.js가 없어요')
const kb = files.reduce((sum, f) => sum + gzipSync(readFileSync(`dist/${f}`)).length, 0) / 1000
console.log(`첫 화면 JS: gzip ${kb.toFixed(1)}KB (상한 ${MAX_KB}KB)`)
if (kb > MAX_KB) throw new Error('첫 화면 JS가 너무 커요. 늦게 불러도 되는 코드는 동적 import로 나눠 주세요')
