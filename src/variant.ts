// 화면 컨셉 비교: 주소에 ?ui=b를 붙이면 B안(대화 화면, Chat.tsx), ?ui=c를 붙이면 C안(결과를 하나씩 넘겨 보는 화면, Funnel.tsx), 없으면 A안.
// 고른 안을 저장하거나 어디로 보내지 않는다.
const ui = new URLSearchParams(location.search).get('ui')
export const B = ui === 'b'
export const C = ui === 'c'
