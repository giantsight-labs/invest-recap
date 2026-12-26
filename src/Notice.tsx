// 화면 맨 아래의 유의사항. 같은 내용이 docs/계산-방식.md의 "유의사항" 절에 있어 고칠 때 함께 고친다.
import Bug from './Bug.tsx'
import Method from './Method.tsx'
import type { Item } from './Result.tsx'
import { BROKER } from './schema.ts'

const ITEMS = [
  '올린 거래내역서만으로 계산해요. 내역서에 없는 거래와 아직 들고 있는 주식의 손익은 들어가지 않아 실제 계좌와 다를 수 있어요.',
  'PDF를 읽다가 거래를 놓치거나 잘못 읽을 수 있고, 계산이 틀릴 수 있어요. 정확한 금액은 증권사에서 확인해 주세요.',
  '스노우볼은 금융회사가 아니에요. 결과는 투자성향 진단이나 투자 권유, 종목 추천이 아니에요.',
  '투자 판단과 그 결과의 책임은 본인에게 있어요.',
  '세금 신고에는 쓸 수 없어요. 신고할 때는 증권사가 주는 양도소득 자료를 쓰세요.',
  `${Object.values(BROKER).join('·')}과 제휴하거나 인증받은 서비스가 아니에요.`,
]

// method: 계산 방식 버튼을 함께 보여 줄지. 바로 위에 같은 버튼이 있는 화면에서는 뺀다. items: 오류 제보에 문제를 요약해 담을 파일들.
export default function Notice({ method = true, items = [] }: { method?: boolean; items?: Item[] }) {
  return (
    <footer className="notice">
      <h2>유의사항</h2>
      <ul>
        {ITEMS.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
      <div className="notice-actions">
        {method && <Method label="계산 방식 보기" at="유의사항" />}
        <Bug items={items} />
      </div>
    </footer>
  )
}
