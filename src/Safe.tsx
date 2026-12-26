// 안전 문구와 직접 확인하는 방법. 첫 화면(Landing)과 파일 넣는 화면(App)이 쓴다.
// 코드와 CSP(public/_headers)로 지켜지는 것만 적는다. 고칠 때 그 둘과 어긋나지 않는지 본다.
import { useEffect, useRef, useState } from 'react'

const SAFE = [
  [
    '모두 내 기기에서 계산해요',
    'PDF를 여는 것부터 수익률 계산까지 모두 지금 보고 있는 브라우저 안에서 해요. 직접 오류를 제보할 때만, 이름·계좌·종목·금액을 가린 정보를 먼저 보여 드리고 보내요.',
  ],
  [
    '저장은 직접 고를 때만 해요',
    '‘이 기기에 저장’을 누르지 않으면 어디에도 남기지 않아서, 새로고침하거나 창을 닫으면 사라져요. 저장해도 이 기기에만 있고, PDF 원본과 이름, 계좌번호는 빼요. ‘모두 지우기’로 저장한 것까지 바로 비울 수 있어요.',
  ],
  [
    '밖으로 나가는 길을 막아 뒀어요',
    '브라우저 보안 규칙(CSP)으로 이 페이지가 연결할 수 있는 바깥 주소를 하나로 묶어 뒀어요. 어느 단계까지 이용했는지 익명으로 세는 곳(Amplitude)이고, 거래내역은 보내지 않아요. 광고는 없고, 다른 회사의 코드는 브라우저가 실행하지 않아요.',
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

// 인터넷 없이 써 보기에 필요한 상태. App이 준다.
// online: 기기가 인터넷에 연결돼 있는지. prep: 읽는 프로그램과 글꼴을 받아 두었는지. 다 받아야 인터넷을 꺼도 결산이 나온다.
export type Net = { online: boolean; prep: 'idle' | 'loading' | 'ready' | 'fail'; prepare: () => void }

// 꺼진 와이파이와 데이터. 휴대폰 빠른 설정의 단추처럼 그린다.
const OFF = [
  ['와이파이', 'M2.5 9a14 14 0 0 1 19 0M5.8 12.6a9 9 0 0 1 12.4 0M9 16a4.4 4.4 0 0 1 6 0M12 19.4v.1'],
  ['데이터', 'M4 20v-3M9.3 20v-6.5M14.7 20V9.5M20 20V5'],
]

// 와이파이와 데이터를 끄고 써 보게 한다. 첫 화면과 파일 넣는 화면이 함께 쓴다. 보이기 시작하면 필요한 것을 미리 받는다.
// start: 파일 넣는 화면으로 가는 링크를 보여 줄지. 이미 그 화면이면 뺀다.
export function Offline({ online, prep, prepare, start }: Net & { start?: boolean }) {
  const box = useRef<HTMLElement>(null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const view = new IntersectionObserver((es) => es.at(-1)!.isIntersecting && setSeen(true), { rootMargin: '200px' })
    view.observe(box.current!)
    return () => view.disconnect()
  }, [])
  useEffect(() => {
    if (seen && prep === 'idle') prepare()
  }, [seen, prep, prepare])

  const ready = prep === 'ready'
  return (
    <section ref={box} className="offline" aria-label="인터넷 끄고 써 보기">
      <ul className="offline-tiles" aria-hidden="true">
        {OFF.map(([name, d]) => (
          <li key={name} data-off={online ? undefined : ''}>
            <svg viewBox="0 0 24 24">
              <path d={d} />
              <path d="M3.5 3.5l17 17" />
            </svg>
            {name} 끄기
          </li>
        ))}
      </ul>
      <h3>와이파이와 데이터를 끄고 써 보세요</h3>
      <p>계산을 모두 내 기기에서 하니까 인터넷이 없어도 결산이 나와요.</p>
      <p role="status" className="offline-status" data-ready={ready || undefined}>
        {ready
          ? online
            ? '준비됐어요. 이제 인터넷을 꺼도 돼요.'
            : '✓ 지금 인터넷이 꺼져 있어요. 이대로 거래내역서를 넣어 보세요.'
          : online
            ? prep === 'fail'
              ? '필요한 파일을 받지 못했어요. 새로고침해 주세요.'
              : '끄기 전에 필요한 파일을 받고 있어요. 잠시만 기다려 주세요.'
            : '필요한 파일을 받기 전에 인터넷이 꺼졌어요. 잠깐 다시 켜 주세요.'}
      </p>
      {start && ready && !online && (
        <a href="#start" role="button" className="cta">
          거래내역서 넣기
        </a>
      )}
      <small>이 페이지는 닫거나 새로고침하지 말고 그대로 두세요. 꺼진 동안에는 종목 로고가 안 보일 수 있어요.</small>
    </section>
  )
}

// 화면 맨 아래(Notice)에 둔다. MuPDF가 AGPL이라 쓰는 사람에게 소스를 제공해야 한다. 지우지 않는다.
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
