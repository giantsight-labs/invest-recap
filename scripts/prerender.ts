// 첫 화면의 본문을 dist/index.html에 미리 넣는다. `pnpm build`가 vite build 다음에 실행한다.
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'vite'

const OUT = resolve('node_modules/.prerender')
const PAGE = 'dist/index.html'
const ROOT = '<div id="root"></div>'

await build({ logLevel: 'warn', build: { ssr: 'src/prerender.tsx', outDir: OUT, emptyOutDir: true, copyPublicDir: false } })
const { html } = (await import(pathToFileURL(`${OUT}/prerender.js`).href)) as { html: string }

const page = readFileSync(PAGE, 'utf8')
if (!page.includes(ROOT)) throw new Error(`${PAGE}에 ${ROOT}가 없어요`)
if (!html.includes('<h1>')) throw new Error('첫 화면이 그려지지 않았어요')
// CSP(style-src 'self')가 style 속성을 막아 첫 화면이 다르게 보인다
if (/<[^>]+ style=/.test(html)) throw new Error('첫 화면에 style 속성이 있어요. CSS 파일로 옮겨 주세요')
writeFileSync(PAGE, page.replace(ROOT, () => `<div id="root">${html}</div>`))
console.log(`${PAGE}에 첫 화면을 넣었어요 (${(html.length / 1000).toFixed(1)}천 자)`)
