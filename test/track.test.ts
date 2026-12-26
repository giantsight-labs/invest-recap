import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

// 브라우저 전용 파일이라 테스트용 tsconfig가 타입을 검사하지 않게 경로를 변수로 넘긴다
const path = '../src/track.ts'
const { body } = await import(path)

test('이용 단계 집계는 이벤트 이름, 임의 번호, 시각만 보낸다', () => {
  assert.deepEqual(body('key', 'visit', 'snowball_landing_viewed', 1), {
    api_key: 'key',
    events: [{ event_type: 'snowball_landing_viewed', device_id: 'visit', time: 1 }],
  })
})

test('CSP는 집계 주소 하나만 더 열어 둔다', () => {
  const csp = readFileSync('public/_headers', 'utf8')
  assert.match(csp, /connect-src 'self' https:\/\/api2\.amplitude\.com\/2\/httpapi;/)
  assert.ok(readFileSync('src/track.ts', 'utf8').includes("'https://api2.amplitude.com/2/httpapi'"))
})
