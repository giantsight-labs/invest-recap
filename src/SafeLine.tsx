// 안전 안내 한 줄. 파일 넣는 화면(App)과 읽는 화면(Loading)이 쓴다. 좁으면 말뜻이 끊기는 곳에서만 줄을 바꾼다 (index.css의 .phrase).
export default function SafeLine() {
  return (
    <>
      안전해요! 거래내역서는{' '}
      <span className="phrase">
        <span className="phrase">서버로 보내지 않고</span> <span className="phrase">내 기기에서만 읽어요</span>
      </span>
    </>
  )
}
