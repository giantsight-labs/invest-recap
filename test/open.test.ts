import assert from 'node:assert/strict'
import { test } from 'node:test'
import { kiwoomLink, meritzLink, tossLink } from '../src/open.ts'

const ANDROID = 'Mozilla/5.0 (Linux; Android 13; SM-G781N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36'
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'

// 토스 앱은 url 값을 풀어 증권 웹을 열고, 증권 웹은 nextLandingUrl 값을 풀어 그 화면으로 간다. 두 번 풀어야 경로가 나온다.
function landing(link: string): string | null {
  const url = new URLSearchParams(link.slice(link.indexOf('?') + 1).split('#')[0]).get('url')!
  return new URL(url).searchParams.get('nextLandingUrl')
}

test('안드로이드는 토스 앱을 지정한 주소로 거래내역서 발급 화면을 연다', () => {
  const link = tossLink(ANDROID)!
  assert.ok(link.startsWith('intent://securities?'))
  assert.ok(link.endsWith('#Intent;scheme=supertoss;package=viva.republica.toss;end'))
  assert.equal(landing(link), '/settings/certifications/form/11')
})

test('아이폰은 토스 앱 주소로 같은 화면을 연다', () => {
  const link = tossLink(IPHONE)!
  assert.ok(link.startsWith('supertoss://securities?'))
  assert.equal(landing(link), '/settings/certifications/form/11')
})

test('안드로이드는 키움 앱을 지정한 주소로 거래내역서 화면을 연다', () => {
  const link = kiwoomLink(ANDROID)!
  assert.ok(link.startsWith('intent://heromtshost?menu=5751&'))
  assert.match(link, /#Intent;scheme=heromts;.*package=com\.kiwoom\.heromts;end$/)
})

test('아이폰은 키움 앱 주소로 같은 화면을 연다', () => {
  assert.equal(kiwoomLink(IPHONE), 'heromts://applink?code=&menu=5751&from=')
})

test('안드로이드는 메리츠 앱을 지정한 주소로 거래내역증명서 발급 화면을 연다', () => {
  assert.equal(meritzLink(ANDROID), 'intent://meritzmts?menuNum=96020#Intent;scheme=smartmeritz;package=com.imeritz.smartmeritz;end')
})

test('아이폰에서는 확인하지 못한 메리츠 바로가기를 만들지 않는다', () => {
  assert.equal(meritzLink(IPHONE), null)
})

test('휴대폰이 아니면 바로가기를 만들지 않는다', () => {
  assert.equal(tossLink(MAC), null)
  assert.equal(kiwoomLink(MAC), null)
  assert.equal(meritzLink(MAC), null)
})
