// 이 페이지의 인터넷 끊기. 웹 페이지는 기기의 와이파이를 끌 수 없으므로 이 페이지와 Worker가 밖에 연결하는 길만 막는다.
// 한번 끊으면 새로고침할 때까지 되돌릴 수 없다.

let cut = false
// 이 페이지의 인터넷을 끊었는지
export const isCut = () => cut

// 화면 쪽. CSP는 더할수록 좁아지기만 해서, 나중에 넣은 <meta>도 public/_headers 위에 겹쳐 적용된다.
// 정말 막혔는지 요청을 하나 보내 보고 답한다.
export async function cutPage(): Promise<boolean> {
  const meta = document.createElement('meta')
  meta.httpEquiv = 'Content-Security-Policy'
  meta.content = "default-src 'none'; img-src blob: data:"
  document.head.append(meta)
  try {
    await fetch('/favicon.svg', { cache: 'no-store' })
    return false
  } catch {
    cut = true
    return true
  }
}

// Worker 쪽. <meta> CSP는 이미 떠 있는 Worker에 닿지 않으므로, 통신에 쓰는 기능을 Worker 안에서 지운다.
const NET = ['fetch', 'XMLHttpRequest', 'WebSocket', 'WebSocketStream', 'EventSource', 'WebTransport', 'Worker', 'importScripts']

export function cutWorker(): void {
  for (let o: object | null = self; o; o = Object.getPrototypeOf(o)) for (const name of NET) Reflect.deleteProperty(o, name)
  const left = NET.filter((name) => name in self)
  if (left.length) throw new Error(`끊지 못한 기능: ${left.join(', ')}`)
}
