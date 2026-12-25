// 안전 문구와 직접 확인하는 방법. A안(Landing)과 B안(Chat)이 함께 쓴다.
// 코드와 CSP(public/_headers)로 지켜지는 것만 적는다. 고칠 때 그 둘과 어긋나지 않는지 본다.
import { useState } from 'react'

const SAFE = [
  [
    '서버로 보내지 않아요',
    '이 사이트에는 파일을 받는 서버가 없어요. PDF를 여는 것부터 수익률 계산까지 모두 지금 보고 있는 브라우저 안에서 해요.',
  ],
  [
    '어디에도 남기지 않아요',
    '기기 저장소에도 적지 않아요. 새로고침하거나 창을 닫으면 사라지고, 보는 중에도 ‘모두 지우기’로 바로 비울 수 있어요.',
  ],
  [
    '밖으로 나가는 길을 막아 뒀어요',
    '브라우저 보안 규칙(CSP)으로 이 페이지가 다른 서버와 연결하지 못하게 묶어 뒀어요. 광고나 방문 분석 도구도 넣지 않았고, 다른 회사의 코드는 브라우저가 실행하지 않아요.',
  ],
  ['계정을 묻지 않아요', '가입도, 증권사 로그인도 없어요. PDF 비밀번호는 파일을 여는 데만 써요.'],
]

export function Promises() {
  return (
    <dl className="promises">
      {SAFE.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  )
}

// 인터넷을 끊고 넣어 보게 한다. 읽는 프로그램(Worker와 WASM)은 보통 첫 파일 때 받으므로 먼저 받아 둔다.
export function Offline({ warm }: { warm: () => Promise<boolean> }) {
  const [state, setState] = useState<'idle' | 'busy' | 'ready' | 'fail'>('idle')
  async function go() {
    setState('busy')
    setState((await warm()) ? 'ready' : 'fail')
  }
  return (
    <div className="offline">
      <h3>인터넷을 끊고 해 보세요</h3>
      <p>인터넷이 끊긴 채로도 결산이 나온다면, 파일이 밖으로 나갈 길이 없다는 뜻이에요.</p>
      <ol>
        <li>아래 버튼으로 파일 읽는 프로그램을 먼저 받아 두세요. (약 10MB)</li>
        <li>와이파이와 모바일 데이터를 끄거나 비행기 모드로 바꾸세요.</li>
        <li>거래내역서를 넣어 보세요. 그대로 읽고 결산까지 만들어요.</li>
      </ol>
      {state === 'ready' ? (
        <p role="status">
          <strong>✓ 준비됐어요. 이제 인터넷을 끄고 거래내역서를 넣어 보세요.</strong>
        </p>
      ) : (
        <button type="button" onClick={go} disabled={state === 'busy'} aria-busy={state === 'busy' || undefined}>
          {state === 'busy' ? '받는 중' : '읽는 프로그램 미리 받기'}
        </button>
      )}
      {state === 'fail' && <p role="alert">받지 못했어요. 인터넷이 연결된 상태에서 다시 눌러 주세요.</p>}
    </div>
  )
}

export function DevTools() {
  return (
    <details>
      <summary>개발자 도구로 확인하기</summary>
      <p>
        컴퓨터 브라우저에서 개발자 도구의 네트워크 탭을 열고 파일을 넣어 보세요. 파일을 읽는 프로그램을 이 사이트에서 내려받는 요청만
        있고, 내역서를 보내는 요청은 없어요.
      </p>
    </details>
  )
}

// MuPDF가 AGPL이라 쓰는 사람에게 소스를 제공해야 한다. 지우지 않는다.
export function Source() {
  return (
    <p className="source">
      이 서비스의 코드는 모두 공개돼 있어요.{' '}
      <a href="https://github.com/giantsight-official/k-tradelocal" target="_blank" rel="noreferrer">
        GitHub에서 소스 보기
      </a>{' '}
      (AGPL-3.0)
    </p>
  )
}
