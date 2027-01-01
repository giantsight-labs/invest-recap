// 로고 묶음 받기. 누구나 똑같은 파일 하나를 통째로 받는다. 종목마다 따로 받으면 무엇을 사고팔았는지 서버 요청에 드러난다.
import url from './assets/logos.bin?url'
import { unpack } from './logo.ts'

let urls: ReadonlyMap<string, string> = new Map() // 티커 → Blob 주소
let loading: Promise<boolean> | undefined
const listeners = new Set<() => void>()

// 받았으면 true. 실패하면 false이고, 다음에 부를 때 다시 받는다.
export function loadLogos(): Promise<boolean> {
  return (loading ??= load().catch(() => {
    loading = undefined
    return false
  }))
}

async function load() {
  const res = await fetch(url, { signal: AbortSignal.timeout(60_000) })
  if (!res.ok) throw new Error(`로고 묶음 ${res.status}`)
  urls = new Map([...unpack(await res.arrayBuffer())].map(([ticker, blob]) => [ticker, URL.createObjectURL(blob)]))
  listeners.forEach((f) => f())
  return true
}

// useSyncExternalStore에 넣는 두 함수
export const logoUrls = () => urls
export function onLogos(f: () => void) {
  listeners.add(f)
  return () => void listeners.delete(f)
}
