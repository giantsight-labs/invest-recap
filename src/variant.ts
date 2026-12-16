// 화면 컨셉 비교: 주소에 ?ui=b를 붙이면 B안(대화 화면, Chat.tsx), 없으면 A안. 고른 안을 저장하거나 어디로 보내지 않는다.
export const B = new URLSearchParams(location.search).get('ui') === 'b'
