// 토스 앱에서 거래내역서 발급 화면을 바로 여는 주소.
// 토스가 공개한 주소가 아니라 토스증권 모바일 웹이 쓰는 형식을 따른 것이다. 앱이 바뀌면 열리지 않을 수 있으니 버튼 옆에 받는 서류 이름을 계속 적어 둔다.
// 11은 증명서 종류 중 거래내역서다. 조회 기간은 주소로 정할 수 없고 토스가 최근 1년으로 채운다.
// utm_source까지 넣은 이 주소로 안드로이드 토스 앱 5.290.0에서 화면이 열리는 것을 확인했다.
const PAGE = `https://service.tossinvest.com/?nextLandingUrl=${encodeURIComponent('/settings/certifications/form/11')}&utm_source=tosssec`
const QUERY = `url=${encodeURIComponent(PAGE)}&clearHistory=true&swipeRefresh=true`

// 휴대폰이 아니면 null. 토스 앱이 깔려 있는지는 웹에서 알 수 없다.
export function tossLink(userAgent: string): string | null {
  // 안드로이드는 앱을 지정해 연다. 앱이 없으면 브라우저가 스토어의 토스 앱으로 보낸다.
  if (/Android/.test(userAgent)) return `intent://securities?${QUERY}#Intent;scheme=supertoss;package=viva.republica.toss;end`
  if (/iPhone|iPad|iPod/.test(userAgent)) return `supertoss://securities?${QUERY}`
  return null
}
