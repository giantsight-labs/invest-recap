// 결산에 빠졌거나 실제와 다를 수 있는 것을 알리는 띠. 결과 리포트 맨 위와 결과 화면 첫 장에 둔다.
// 뺀 것과 부정확할 수 있는 것을 나눠 말한다. 문구는 report.ts가 실제로 계산하는 방식과 같아야 한다.
import { BROKER } from './schema.ts'
import type { Report } from './report.ts'

export type Unread = { name: string; why: string; todo: string }

type Props = {
  locked: string[] // 비밀번호를 넣지 않은 파일
  unread: Unread[] // 통째로 읽지 못한 파일
  lost: number // 저장한 결산: 저장할 때 읽지 못했던 파일 수. 이름은 저장하지 않는다
  unparsed: number // 읽지 못한 거래
  fails: number // 금액이 맞지 않는 거래. 횟수와 금액에는 들어 있다
  excluded: Report['coverage']['excluded'] // 수량이 어긋난 날부터 손익을 계산하지 않은 종목. 횟수와 금액에는 들어 있다
  unchecked: Report['coverage']['unchecked']
  past: boolean // 저장한 결산: 파일이 없다
}

export default function Missing({ locked, unread, lost, unparsed, fails, excluded, unchecked, past }: Props) {
  const files = locked.length + unread.length + lost
  const out = [files && `파일 ${files}개`, unparsed && `거래 ${unparsed}건`].filter(Boolean).join(' · ')
  const stocks = new Set([...excluded, ...unchecked].map((s) => s.name)).size
  const doubt = [stocks && `종목 ${stocks}개`, fails && `거래 ${fails}건`].filter(Boolean).join(' · ')
  if (!out && !doubt) return null
  const again = past ? '저장한 결산에는 파일이 없어, 거래내역서를 다시 넣어 확인해 주세요.' : ''

  return (
    <details className="missing">
      <summary>
        {[out && `${out}${out.endsWith('건') ? '을' : '를'} 뺀 결과예요`, doubt && `손익을 확인해 주세요 (${doubt})`].filter(Boolean).join(' · ')}
      </summary>
      {out && (
        <>
          <h2>결산에서 뺀 것</h2>
          <ul>
            {locked.map((name, i) => (
              <li key={`l${i}`}>
                <strong>{name}</strong>
                <span>잠겨 있어 열지 못했어요. 파일 화면에서 비밀번호를 넣어 주세요.</span>
              </li>
            ))}
            {unread.map((u, i) => (
              <li key={`u${i}`}>
                <strong>{u.name}</strong>
                <span>
                  {u.why} {u.todo}
                </span>
              </li>
            ))}
            {lost > 0 && (
              <li>
                <strong>저장할 때 읽지 못한 파일 {lost}개</strong>
                <span>{again}</span>
              </li>
            )}
            {unparsed > 0 && (
              <li>
                <strong>읽지 못한 거래 {unparsed}건</strong>
                <span>값을 추측하지 않고 뺐어요. {again || '파일 화면에서 원문을 확인할 수 있어요.'}</span>
              </li>
            )}
          </ul>
        </>
      )}
      {doubt && (
        <>
          <h2>실제와 다를 수 있는 것</h2>
          <ul>
            {fails > 0 && (
              <li>
                <strong>금액이 맞지 않는 거래 {fails}건</strong>
                <span>
                  횟수와 금액에는 내역서에 적힌 대로 넣었고, 이 거래가 걸린 매도의 손익은 계산하지 않았어요. {again || '파일 화면의 거래 표에서 확인해 주세요.'}
                </span>
              </li>
            )}
            {excluded.map((e) => (
              <li key={`e${e.name}${e.reason}`}>
                <strong>{e.name}</strong>
                <span>{e.reason}. 횟수와 금액에는 넣었고, 그때부터의 손익은 계산하지 않았어요.</span>
              </li>
            ))}
            {unchecked.map((s) => (
              <li key={`${s.broker}|${s.name}`}>
                <strong>{s.name}</strong>
                <span>{BROKER[s.broker]} · 조회 기간 전부터 들고 있었는지 확인하지 못해 손익과 수량이 실제와 다를 수 있어요.</span>
              </li>
            ))}
          </ul>
          {unchecked.length > 0 && <p>조회 기간의 마지막 날을 발급하는 날로 골라 다시 받아 넣으면 확인할 수 있어요.</p>}
        </>
      )}
      <a href={past ? '#start' : '#'}>{past ? '거래내역서 다시 넣으러 가기' : '파일 화면으로 가기'}</a>
    </details>
  )
}
