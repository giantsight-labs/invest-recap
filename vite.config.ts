import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// 보안 헤더는 public/_headers 한 곳에만 적는다. `vite preview`가 같은 헤더로 응답하게 해서
// 배포 전에 로컬에서 Worker·WASM이 CSP 아래에서 도는지 확인한다. 모든 주소에 붙는 `/*` 규칙만 읽는다.
const rule = readFileSync('public/_headers', 'utf8').match(/^\/\*\n((?: +.+\n)+)/m)
if (!rule) throw new Error('public/_headers에 /* 규칙이 없어요')
const headers = Object.fromEntries(
  [...rule[1].matchAll(/^ +([\w-]+): (.+)$/gm)].map((m) => [m[1], m[2]]),
)

// 오류 제보에 적는 앱 버전
function build() {
  try {
    return execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim()
  } catch {
    return 'unknown'
  }
}

export default defineConfig({
  plugins: [react()],
  define: { 'import.meta.env.VITE_BUILD': JSON.stringify(build()) },
  server: { proxy: { '/api': 'http://localhost:8787' } }, // 오류 제보 서버(pnpm wrangler dev)
  preview: { headers },
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['mupdf'] },
})
