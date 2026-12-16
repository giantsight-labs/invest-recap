// B안(대화 화면)의 질문과 답. 숫자는 A안 스토리(story.ts)와 같고 말만 다르다.
// 자조는 묻는 쪽(나)이 하고, 답하는 쪽은 놀리지 않는다. 현재가를 모르므로 '물렸다'고 단정하지 않는다.
import { money } from './format.ts'
import type { Report } from './report.ts'
import { buildStory, type Slide } from './story.ts'

export type Mood = 'happy' | 'cry' | 'star' | 'sleep' | 'oops'
export type Answer = Slide & { ask: string; quip: string; mood: Mood }

const HOLDER: Record<string, string> = { 단타: '단타러', 스윙: '스윙러', 장기: '존버러', 모으기: '줍줍러' }

export function buildAnswers(report: Report): Answer[] {
  const { metrics: x, axes } = report
  const label = (axis: string) => axes.find((a) => a.axis === axis)?.label
  return buildStory(report).flatMap((s): Answer[] => {
    const n = s.count?.to ?? 0
    switch (s.id) {
      case 'cover':
        return []
      case 'return': {
        // 환율 때문에 달러로는 벌고 원화로는 잃을 수 있다
        const won = x.realized.length === 1 && x.realized[0].currency !== 'KRW' ? x.realizedKrw : undefined
        return [
          {
            ...s,
            ask: '그래서 나 얼마 벌었어?',
            sub: `판 주식으로 ${s.sub}${won ? `\n원화로 바꾸면 ${money(won.pnl, 'KRW', true)}` : ''}`,
            quip: n >= 20 && !(won && won.pnl < 0) ? '올해는 어깨 펴고 다니셔도 돼요.' : n >= 0 ? (won && won.pnl < 0 ? '달러로는 익절인데 환율이 다 가져갔네요.' : '익절은 언제나 옳아요.') : '시장에 낸 수업료라고 해 둘게요. 고생 많으셨어요.',
            mood: n < 0 ? 'cry' : 'happy',
          },
        ]
      }
      case 'best':
        return [{ ...s, ask: '효자 종목이 있긴 해?', quip: '있어요. 올해 계좌에서 제일 효도한 종목이에요.', mood: 'star' }]
      case 'hold':
        return [
          {
            ...s,
            ask: '제일 오래 존버한 주식은?',
            quip: !x.oldestOpen
              ? '오래 버티다가 보내 주셨네요.'
              : n >= 180
                ? '아직 들고 계세요. 물린 게 아니라 장기투자라고 해 둘게요.'
                : '아직 들고 계세요. 존버라고 부르기엔 조금 일러요.',
            mood: 'sleep',
          },
        ]
      case 'win':
        return [
          {
            ...s,
            ask: '내 익절 타율은?',
            sub: `익절 ${x.wins}번, 손절 ${x.cuts}번`,
            quip: n >= 60 ? '운도 실력이에요. 실력이라고 할게요.' : n >= 40 ? '동전 던지기랑 비슷해요.' : '올해는 타격감이 안 좋았네요. 그래도 까본 게 어디예요.',
            mood: n >= 40 ? 'happy' : 'cry',
          },
        ]
      case 'reentry':
        return [{ ...s, ask: '팔고 나서 또 산 적 있어?', quip: '다신 안 산다고 하셨던 것 같은데요.', mood: 'oops' }]
      case 'type':
        return [
          {
            ...s,
            ask: '나 어떤 개미야?',
            big: [label('매매 빈도'), HOLDER[label('보유 기간') ?? ''] ?? '개미'].filter(Boolean).join(' '),
            sub: '',
            quip: '반박 시 님 말이 맞아요.',
            mood: 'star',
          },
        ]
    }
  })
}
