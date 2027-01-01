// 저장한 결산을 브라우저(localStorage)에 적고 읽는 일과, 저장하지 않고 나갈 때의 확인창. 무엇을 저장하는지는 save.ts에 있다.
import { useEffect } from 'react'
import { YEAR } from './report.ts'
import { pack, type Saved, unpack } from './save.ts'
import type { Trade } from './schema.ts'
import type { Links } from './stock.ts'

const KEY = 'snowball-recap'

// useSyncExternalStore에 쓴다. 저장한 것이 그대로면 같은 객체를 돌려준다.
const listeners = new Set<() => void>()
let cache: { raw: string | null; saved: Saved | 'broken' | null } = { raw: null, saved: null }

export function getSaved(): Saved | 'broken' | null {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(KEY)
  } catch {
    // 브라우저가 저장소를 막아 뒀다. 저장한 것이 없는 것으로 본다
  }
  if (raw !== cache.raw) cache = { raw, saved: unpack(raw) }
  return cache.saved
}

export function onSaved(cb: () => void): () => void {
  listeners.add(cb)
  addEventListener('storage', cb) // 다른 탭에서 저장하거나 지웠을 때
  return () => {
    listeners.delete(cb)
    removeEventListener('storage', cb)
  }
}

// year = 보고 있는 해, missing = 읽지 못했거나 잠긴 파일 수. 저장한 때를 돌려준다. 저장 공간이 없거나 브라우저가 막았으면 null이다.
export function save(files: Trade[][], links: Links, unparsed: number, year = YEAR, missing = 0): string | null {
  const at = new Date()
  try {
    localStorage.setItem(KEY, pack(files, links, unparsed, at, year, missing))
  } catch {
    return null
  }
  listeners.forEach((cb) => cb())
  return at.toISOString()
}

export function clearSaved(): void {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // 저장소가 막혀 있으면 저장한 것도 없다
  }
  listeners.forEach((cb) => cb())
}

// 저장하지 않은 결산이 있을 때(on) 나가려 하면 브라우저 기본 확인창을 띄운다. 창의 글과 버튼은 브라우저가 정해 바꿀 수 없다.
export function useLeaveWarning(on: boolean): void {
  useEffect(() => {
    if (!on) return
    // 증권사 앱을 여는 링크(supertoss:, intent: 등)는 페이지를 떠나지 않으므로 누른 직후에는 묻지 않는다
    let app = -Infinity
    const click = (e: MouseEvent) => {
      const a = e.target instanceof Element && e.target.closest('a')
      if (a && !/^https?:$/.test(a.protocol)) app = performance.now()
    }
    const leave = (e: BeforeUnloadEvent) => {
      if (performance.now() - app > 1000) e.preventDefault()
    }
    addEventListener('click', click, true)
    addEventListener('beforeunload', leave)
    return () => {
      removeEventListener('click', click, true)
      removeEventListener('beforeunload', leave)
    }
  }, [on])
}
