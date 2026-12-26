// 빌드할 때만 쓴다 (scripts/prerender.ts). JavaScript를 실행하지 않는 검색 로봇도 읽게 첫 화면을 HTML 글자로 만든다.
import { StrictMode } from 'react'
import { renderToString } from 'react-dom/server'
import App from './App.tsx'

// main.tsx가 이어받으므로 거기서 그리는 것과 같아야 한다
export const html = renderToString(
  <StrictMode>
    <App />
  </StrictMode>,
)
