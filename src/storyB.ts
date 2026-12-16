// B안(커뮤니티 말투) 스토리. 장면과 숫자는 A안(story.ts)과 같고 말만 바꾼다.
// 한마디(quip)는 서비스가 놀리는 말이 아니라 내가 나에게 하는 말로 쓴다. 현재가를 모르므로 '물렸다'고 단정하지 않는다.
import type { Report } from './report.ts'
import { buildStory, type Slide } from './story.ts'

export type Mood = 'happy' | 'cry' | 'star' | 'sleep' | 'oops'
export type SlideB = Slide & { quip: string; mood: Mood }

const HOLDER: Record<string, string> = { 단타: '단타러', 스윙: '스윙러', 장기: '존버러', 모으기: '줍줍러' }

export function buildStoryB(report: Report): SlideB[] {
  const { metrics: x, axes } = report
  const label = (axis: string) => axes.find((a) => a.axis === axis)?.label
  return buildStory(report).map((s): SlideB => {
    const n = s.count?.to ?? 0
    switch (s.id) {
      case 'cover':
        return { ...s, kicker: '올해 내 계좌 까보기', quip: '떨리지만 까보겠습니다.', mood: 'happy' }
      case 'return':
        return {
          ...s,
          kicker: '그래서 얼마나 벌었냐면',
          quip: n >= 20 ? '올해는 어깨 좀 펴겠습니다.' : n >= 0 ? '익절은 언제나 옳습니다.' : '시장에 수업료 냈습니다.',
          mood: n < 0 ? 'cry' : 'happy',
        }
      case 'best':
        return { ...s, kicker: '올해의 효자 종목', quip: '자식 농사, 하나는 성공했습니다.', mood: 'star' }
      case 'hold':
        return x.oldestOpen
          ? {
              ...s,
              kicker: '제일 오래 존버 중인 주식',
              quip: n >= 180 ? '물린 거 아니고 장기투자입니다. 아마도요.' : '존버라고 부르기엔 아직 민망합니다.',
              mood: 'sleep',
            }
          : { ...s, kicker: '제일 오래 존버하다 판 주식', quip: '이제는 보내 줬습니다.', mood: 'sleep' }
      case 'win':
        return {
          ...s,
          kicker: '익절 타율',
          sub: `익절 ${x.wins}번, 손절 ${x.cuts}번`,
          quip: n >= 60 ? '운도 실력이라고 치겠습니다.' : n >= 40 ? '동전 던지기랑 비슷합니다.' : '인간지표가 여기 있었습니다.',
          mood: n >= 40 ? 'happy' : 'cry',
        }
      case 'reentry':
        return { ...s, kicker: '팔고 나서 또 산 횟수', quip: '다신 안 산다고 했는데 샀습니다.', mood: 'oops' }
      case 'type':
        return {
          ...s,
          big: [label('매매 빈도'), HOLDER[label('보유 기간') ?? ''] ?? '개미'].filter(Boolean).join(' '),
          quip: '반박 시 님 말이 맞습니다.',
          mood: 'star',
        }
    }
  })
}
