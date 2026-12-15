// 이미지를 넣을 자리. 그림이 정해지기 전까지 개발 화면(npm run dev)에서만 점선 상자로 보이고, 배포 화면에는 나오지 않는다.
// 그림이 들어오면 이 자리를 <img>나 SVG로 바꾸고, 모든 자리가 바뀌면 이 파일과 .slot 스타일을 지운다.
export default function Slot({ label, width, ratio = '1' }: { label: string; width: string; ratio?: string }) {
  if (!import.meta.env.DEV) return null
  return (
    <div className="slot" style={{ width, aspectRatio: ratio }} aria-hidden="true">
      {label}
    </div>
  )
}
