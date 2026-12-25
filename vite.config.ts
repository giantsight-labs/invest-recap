import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// 보안 헤더는 public/_headers 한 곳에만 적는다. `vite preview`가 같은 헤더로 응답하게 해서
// 배포 전에 로컬에서 Worker·WASM이 CSP 아래에서 도는지 확인한다.
const headers = Object.fromEntries(
  [...readFileSync('public/_headers', 'utf8').matchAll(/^ +([\w-]+): (.+)$/gm)].map((m) => [m[1], m[2]]),
)

export default defineConfig({
  plugins: [react()],
  preview: { headers },
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['mupdf'] },
})
