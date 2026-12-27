import { StrictMode } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import '@picocss/pico/css/pico.jade.min.css'
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css'
import './index.css'
import App from './App.tsx'
import { listenPress } from './press.ts'

listenPress()

const root = document.getElementById('root')!
const app = (
  <StrictMode>
    <App />
  </StrictMode>
)
// 배포본에는 첫 화면이 HTML에 미리 들어 있어(scripts/prerender.ts) 이어받는다. 다른 화면(#start 등)으로 바로 들어왔으면 새로 그린다.
if (root.firstElementChild && !location.hash) hydrateRoot(root, app)
else createRoot(root).render(app)
