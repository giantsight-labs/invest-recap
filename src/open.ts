// 증권사 앱에서 거래내역서 발급 화면을 바로 여는 주소. 휴대폰이 아니면 null이고, 앱이 깔려 있는지는 웹에서 알 수 없다.

// 토스 앱.
// 토스가 공개한 주소가 아니라 토스증권 모바일 웹이 쓰는 형식을 따른 것이다. 앱이 바뀌면 열리지 않을 수 있다. 받는 서류 이름은 README의 지원하는 증권사 표에 있다.
// 11은 증명서 종류 중 거래내역서다. 조회 기간은 주소로 정할 수 없고 토스가 최근 1년으로 채운다.
// utm_source까지 넣은 이 주소로 안드로이드 토스 앱 5.290.0에서 화면이 열리는 것을 확인했다.
const PAGE = `https://service.tossinvest.com/?nextLandingUrl=${encodeURIComponent('/settings/certifications/form/11')}&utm_source=tosssec`
const QUERY = `url=${encodeURIComponent(PAGE)}&clearHistory=true&swipeRefresh=true`

export function tossLink(userAgent: string): string | null {
  // 안드로이드는 앱을 지정해 연다. 앱이 없으면 브라우저가 스토어의 토스 앱으로 보낸다.
  if (/Android/.test(userAgent)) return `intent://securities?${QUERY}#Intent;scheme=supertoss;package=viva.republica.toss;end`
  if (/iPhone|iPad|iPod/.test(userAgent)) return `supertoss://securities?${QUERY}`
  return null
}

// 키움 앱(영웅문S#). 키움증권 모바일 웹이 앱 화면을 열 때 쓰는 형식을 그대로 따른다.
// 5751은 앱 메뉴의 혜택/지원 > 고객정보 > 서류발급 > 거래내역서 화면 번호다. 안드로이드 영웅문S# 1.6.50에서 이 화면이 열리는 것을 확인했다.
const KIWOOM_MENU = 5751

export function kiwoomLink(userAgent: string): string | null {
  if (/Android/.test(userAgent))
    return `intent://heromtshost?menu=${KIWOOM_MENU}&code=&from=External#Intent;scheme=heromts;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;launchFlags=0x30000000;package=com.kiwoom.heromts;end`
  if (/iPhone|iPad|iPod/.test(userAgent)) return `heromts://applink?code=&menu=${KIWOOM_MENU}&from=`
  return null
}

// 메리츠 앱(메리츠 SMART). 96020은 앱 메뉴의 거래내역증명서 발급 화면 번호다. 안드로이드 메리츠 SMART 3.1.1에서 이 화면이 열리는 것을 확인했다.
// 아이폰 앱이 받는 주소는 확인하지 못해 안드로이드에서만 만든다.
export function meritzLink(userAgent: string): string | null {
  if (/Android/.test(userAgent)) return 'intent://meritzmts?menuNum=96020#Intent;scheme=smartmeritz;package=com.imeritz.smartmeritz;end'
  return null
}
