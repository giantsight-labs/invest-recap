// 안전 문구와 직접 확인하는 방법. 첫 화면(Landing)이 쓴다.
// 코드와 CSP(public/_headers)로 지켜지는 것만 적는다. 고칠 때 그 둘과 어긋나지 않는지 본다.
import { useState } from 'react'

const SAFE = [
  [
    '서버로 보내지 않아요',
    'PDF를 여는 것부터 수익률 계산까지 모두 지금 보고 있는 브라우저 안에서 해요. 직접 오류를 제보할 때만, 이름·계좌·종목·금액을 가린 정보를 먼저 보여 드리고 보내요.',
  ],
  [
    '어디에도 남기지 않아요',
    '기기 저장소에도 적지 않아요. 새로고침하거나 창을 닫으면 사라지고, 보는 중에도 ‘모두 지우기’로 바로 비울 수 있어요.',
  ],
  [
    '밖으로 나가는 길을 막아 뒀어요',
    '브라우저 보안 규칙(CSP)으로 이 페이지가 이 사이트가 아닌 다른 서버와 연결하지 못하게 묶어 뒀어요. 광고나 방문 분석 도구도 넣지 않았고, 다른 회사의 코드는 브라우저가 실행하지 않아요.',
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

// 이 페이지의 인터넷을 끊고 넣어 보게 한다. 끊는 일은 App의 cut이 한다. 되돌리는 길은 새로고침뿐이다.
export function Offline({ offline, cut }: { offline: boolean; cut: () => Promise<boolean> }) {
  const [state, setState] = useState<'idle' | 'busy' | 'fail'>('idle')
  async function go() {
    setState('busy')
    setState((await cut()) ? 'idle' : 'fail')
  }
  return (
    <div className="offline">
      <h3>인터넷을 끊고 해 보세요</h3>
      <p>버튼을 누르면 이 페이지의 인터넷 연결을 끊어요. 끊긴 채로도 결산이 나오는지 직접 확인해 보세요.</p>
      <div role="status">
        {offline && <strong>✓ 이 페이지의 인터넷을 끊었어요. 이제 거래내역서를 넣어 보세요.</strong>}
      </div>
      {offline ? (
        <button type="button" onClick={() => location.reload()}>
          다시 연결하기
        </button>
      ) : (
        <button type="button" onClick={go} disabled={state === 'busy'} aria-busy={state === 'busy' || undefined}>
          {state === 'busy' ? '끊을 준비를 하는 중' : '이 페이지 인터넷 끊기'}
        </button>
      )}
      {state === 'fail' && <p role="alert">끊지 못했어요. 새로고침한 뒤 다시 눌러 주세요.</p>}
      <small>
        {offline
          ? '새로고침해도 다시 연결돼요. 끊긴 동안에는 종목과 증권사 로고가 안 보일 수 있어요.'
          : '파일을 읽는 데 필요한 것(약 13MB)을 받은 다음 끊어요. 기기의 와이파이나 다른 앱은 그대로예요.'}
      </small>
    </div>
  )
}

export function DevTools() {
  return (
    <details>
      <summary>개발자 도구로 확인하기</summary>
      <p>
        컴퓨터 브라우저에서 개발자 도구의 네트워크 탭을 열고 파일을 넣어 보세요. 파일을 읽는 프로그램을 이 사이트에서 내려받는 요청만
        있고, 내역서를 보내는 요청은 없어요. 오류 제보를 보낼 때 무엇이 나가는지도 여기서 볼 수 있어요.
      </p>
    </details>
  )
}

// MuPDF가 AGPL이라 쓰는 사람에게 소스를 제공해야 한다. 지우지 않는다.
export function Source() {
  return (
    <p className="source">
      이 서비스의 코드는 모두 공개돼 있어요.{' '}
      <a href="https://github.com/giantsight-labs/invest-recap" target="_blank" rel="noreferrer">
        GitHub에서 소스 보기
      </a>{' '}
      (AGPL-3.0)
    </p>
  )
}
