import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// CSP는 vercel.json 한 곳에만 적는다. `vite preview`가 같은 헤더로 응답하게 해서
// 배포 전에 로컬에서 Worker·WASM이 CSP 아래에서 도는지 확인한다.
const vercel: { headers: { headers: { key: string; value: string }[] }[] } = JSON.parse(
  readFileSync('vercel.json', 'utf8'),
)
const headers = Object.fromEntries(vercel.headers[0].headers.map((h) => [h.key, h.value]))

export default defineConfig({
  plugins: [react()],
  preview: { headers },
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['mupdf'] },
})
