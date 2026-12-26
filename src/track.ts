// 이용 단계 집계. 방문자가 어느 단계까지 갔는지만 Amplitude로 보낸다.
// 보내는 값은 body()에 적힌 것이 전부다. 파일 내용, 증권사, 금액, 건수, 기기 정보는 받는 인자도 없다.
// Amplitude SDK는 기기 ID를 저장하고 브라우저 정보를 붙이므로 쓰지 않는다.
// 보내는 값을 바꾸면 Notice.tsx, Safe.tsx, README.md의 안내도 함께 고친다.

// GiantSight와 같은 프로젝트에 쌓이므로 snowball_로 구분한다. 이름 규칙도 GiantSight를 따른다 (snake_case, 과거형).
export type Event =
  | 'snowball_landing_viewed' // 첫 화면
  | 'snowball_upload_viewed' // 파일 넣는 화면. 첫 화면에 파일을 바로 끌어다 놓으면 건너뛴다
  | 'snowball_statement_added' // 파일을 넣음
  | 'snowball_statement_locked' // 비밀번호가 필요한 파일이 있음
  | 'snowball_statement_failed' // 열지 못했거나 모르는 양식인 파일이 있음
  | 'snowball_report_ready' // 결산이 만들어짐
  | 'snowball_story_viewed' // 하나씩 넘겨 보는 결과
  | 'snowball_report_viewed' // 결과 리포트
  | 'snowball_result_copied' // 이미지나 글을 복사(또는 저장)함

const URL = 'https://api2.amplitude.com/2/httpapi' // public/_headers의 connect-src와 같아야 한다
const HOST = 'snowball.giantsight.com' // 개발 화면과 미리 보기는 세지 않는다

// 한 번의 방문을 잇는 임의 번호. 메모리에만 있어 새로고침하면 바뀌고, 다시 온 사람을 알아볼 수 없다.
const visit = crypto.randomUUID()
const sent = new Set<Event>()

export const body = (key: string, id: string, event: Event, time: number) => ({
  api_key: key,
  events: [{ event_type: event, device_id: id, time }],
})

// 단계마다 방문당 한 번만 보낸다. 실패하거나 인터넷이 꺼져 있으면 모아 두지 않고 버린다.
export function track(event: Event): void {
  const key = import.meta.env.VITE_AMPLITUDE_API_KEY
  if (!key || location.hostname !== HOST || navigator.webdriver || sent.has(event)) return
  sent.add(event)
  if (!navigator.onLine) return
  fetch(URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body(key, visit, event, Date.now())),
    credentials: 'omit',
    keepalive: true,
  }).catch(() => {})
}
