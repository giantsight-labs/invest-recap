// 화면이 바뀌면 제목으로 초점을 옮긴다. 화면 낭독기가 새 화면을 읽고, 키보드는 처음부터 이어진다.
export function focusTitle(): void {
  const h = document.querySelector('h1')
  if (!h) return
  h.tabIndex = -1
  h.focus({ preventScroll: true })
}
