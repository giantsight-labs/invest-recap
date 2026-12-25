import { cutWorker } from './cut.ts'
import type { Extracted } from './extract.ts'

// bytes가 없으면 읽는 프로그램을 올린 뒤 Worker의 통신 기능을 지우고 ready로 답한다 (이 페이지 인터넷 끊기).
export type WorkerRequest = { id: number; bytes?: Uint8Array; password?: string }
export type WorkerResponse = { id: number } & (Extracted | { kind: 'ready' } | { kind: 'error'; message: string })

// mupdf는 top-level await로 WASM을 올린다. 정적 import로 두면 로딩 중에 온 메시지를
// 놓칠 수 있어서, 핸들러를 먼저 걸고 첫 메시지에서 동적 import한다.
self.onmessage = async (e: MessageEvent<WorkerRequest>) => {
  const { id, bytes, password } = e.data
  let res: WorkerResponse
  try {
    const { extract } = await import('./extract.ts')
    if (!bytes) cutWorker()
    res = bytes ? { id, ...extract(bytes, password) } : { id, kind: 'ready' }
  } catch (err) {
    res = { id, kind: 'error', message: String(err) }
  }
  postMessage(res)
}
