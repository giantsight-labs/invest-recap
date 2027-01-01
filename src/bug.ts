// 파일을 읽다 생긴 문제의 진단과, 제보로 보낼 내용.
// 보내는 것: 문제 종류와 건수, 증권사, 오류가 난 코드 위치, 가린 글자와 그 좌표(mask.ts), 브라우저, 앱 버전, 사용자가 적은 글.
// 보내지 않는 것: PDF 원본, 파일 이름, 비밀번호, 가리지 않은 글자, 오류 원문(PDF 내용이 섞일 수 있다).
import { PARSERS } from './brokers/index.ts'
import type { Extracted } from './extract.ts'
import { maskText } from './mask.ts'
import { BROKER, type Line, type Parsed, type Trade } from './schema.ts'
import { verify } from './verify.ts'

const NEW_ISSUE = 'https://github.com/giantsight-labs/invest-recap/issues/new'
// 한글은 주소에서 한 글자가 9자로 늘어난다. GitHub이 받는 주소 길이(약 8,000자)를 넘지 않게 자른다.
export const MAX_TEXT = 500
const MAX_FACTS = 10
const MAX_FILES = 5
const MAX_PAGES = 5 // 파일마다. 양식을 알아보는 데는 몇 쪽이면 된다
export const MAX_BODY = 200_000 // 서버(server/index.ts)가 받는 크기(바이트)
// 모두 합쳐 24시간 동안 받는 제보 수. 저장소가 제보로 가득 차지 않게 한다. Worker 진입 파일은 숫자를 export할 수 없어 여기에 둔다
export const MAX_DAILY = 200

type Broker = Trade['broker']
export type Crash = { broker: Broker; at: string; page?: number }

// 파일 하나를 읽은 결과. Result.tsx의 Item도 그대로 들어온다.
export type Outcome = {
  result?: Extracted | { kind: 'ready' } | { kind: 'error'; message: string }
  parsed?: Parsed | null
  crash?: Crash
}

// unknown 모르는 양식, crash 파서가 멈춤, empty 읽은 거래 없음, partial 일부만 읽음, open 파일을 열지 못함
export type Kind = 'unknown' | 'crash' | 'empty' | 'partial' | 'open'
export type Problem = { kind: Kind; text: string; broker?: Broker }

// 오류 원문은 버리고 이름과 코드 위치만 남긴다.
function where(e: unknown): string {
  if (!(e instanceof Error)) return 'Unknown'
  const frames = (e.stack ?? '').replace(e.message, '').match(/[\w.-]+\.[jt]sx?(?:\?[\w=&.]*)?:\d+:\d+/g) ?? []
  return [e.name, ...frames.slice(0, 5)].join(' ').slice(0, 300)
}

// 파서가 예외를 던져도 화면이 죽지 않게 받아서 어디서 멈췄는지 돌려준다.
export function readPages(pages: Line[][], file: string, parsers = PARSERS): Pick<Outcome, 'parsed' | 'crash'> {
  const p = parsers.find((p) => p.is(pages))
  if (!p) return { parsed: null }
  try {
    return { parsed: p.parse(pages, file) }
  } catch (e) {
    // 한 쪽씩 다시 읽어 멈춘 쪽을 찾는다. 여러 쪽이 엮인 오류면 못 찾을 수 있다.
    const i = pages.findIndex((page) => {
      try {
        p.parse([page], file)
        return false
      } catch {
        return true
      }
    })
    return { parsed: null, crash: { broker: p.broker, at: where(e), ...(i < 0 ? {} : { page: i + 1 }) } }
  }
}

const isFail = (t: Trade) => verify(t).status === 'FAIL'

// 파일 하나에서 생긴 문제. 문제가 없으면 null.
export function problem({ result, parsed, crash }: Outcome): Problem | null {
  if (!result || result.kind === 'need-password' || result.kind === 'ready') return null
  if (result.kind === 'error') {
    if (result.message.includes('PDF가 아닌 파일')) return null // 제보할 오류가 아니라 다른 파일을 넣은 것이다
    return { kind: 'open', text: result.message.includes('프로그램을 불러오지 못했어요') ? '파일을 읽는 프로그램을 불러오지 못함' : '파일을 열지 못함' }
  }
  if (crash) return { kind: 'crash', broker: crash.broker, text: `${BROKER[crash.broker]}: 읽는 도중 오류가 남` }
  if (!parsed) return { kind: 'unknown', text: '모르는 양식' }
  const { trades, unparsed } = parsed
  const broker = trades[0]?.broker ?? PARSERS.find((p) => p.is(result.pages))?.broker
  const fails = trades.filter(isFail).length
  const found = [
    !trades.length && '읽은 거래가 없음',
    unparsed.length > 0 && `읽지 못한 거래 ${unparsed.length}건`,
    fails > 0 && `금액이 맞지 않는 거래 ${fails}건`,
  ].filter(Boolean)
  if (!found.length) return null
  return { kind: trades.length ? 'partial' : 'empty', broker, text: `${broker ? `${BROKER[broker]}: ` : ''}${found.join(', ')}` }
}

// 서버가 진단 문구를 그대로 저장해도 되는지 가린다. problem()과 facts()의 문구를 바꾸면 여기도 바꾼다 (test/server.test.ts가 확인한다).
const FOUND = '(?:읽은 거래가 없음|(?:읽지 못한|금액이 맞지 않는) 거래 \\d+건)'
const TEXT = new RegExp(
  `^(?:(?:(?:${Object.values(BROKER).join('|')}): )?(?:읽는 도중 오류가 남|${FOUND}(?:, ${FOUND})*)|모르는 양식|파일을 열지 못함|파일을 읽는 프로그램을 불러오지 못함|그 밖에 문제가 있는 파일 \\d+개)$`,
)
export const isText = (s: string) => TEXT.test(s)
// where()가 만드는 오류 이름과 코드 위치: "TypeError toss.ts:12:3"
const ERROR = '(?:Unknown|(?:Type|Range|Syntax|Reference|URI|Eval|Aggregate|Runtime|Compile|Link)?Error|DOMException)'
export const isPlace = (s: string) => new RegExp(`^${ERROR}(?: [A-Za-z][\\w-]*(?:\\.[a-z]+)?\\.[jt]sx?(?:\\?[\\w=&.]*)?:\\d+:\\d+){0,5}$`).test(s)

// 파일을 통째로 못 읽었다. 알림 창을 띄운다.
export const isBlocking = (o: Outcome) => ['unknown', 'crash', 'empty'].includes(problem(o)?.kind ?? '')

export function facts(items: Outcome[], userAgent: string): string[] {
  const problems = items.flatMap((it) => problem(it)?.text ?? [])
  const more = problems.length - MAX_FACTS
  return [
    ...problems.slice(0, MAX_FACTS),
    ...(more > 0 ? [`그 밖에 문제가 있는 파일 ${more}개`] : []),
    `브라우저: ${userAgent.slice(0, 300)}`,
  ]
}

export type ReportPage = { page: number; lines: Line[] }
export type ReportFile = { kind: Kind; text: string; broker?: Broker; at?: string; pageCount: number; pages: ReportPage[] }
export type BugReport = { note: string; broker: string; build: string; userAgent: string; facts: string[]; files: ReportFile[] }

const r2 = (n: number) => Math.round(n * 100) / 100

function reportFile(o: Outcome): ReportFile | null {
  const p = problem(o)
  if (!p) return null
  const all = o.result?.kind === 'pdf' ? o.result.pages : []
  // 첫 쪽은 양식을 판별하는 데 늘 필요하다. 문제가 난 쪽을 알면 그 쪽만, 모르면 앞에서부터 담는다.
  const bad =
    p.kind === 'partial'
      ? [...o.parsed!.unparsed.map((u) => u.page), ...o.parsed!.trades.filter(isFail).map((t) => t.source.page)]
      : o.crash?.page
        ? [o.crash.page]
        : all.map((_, i) => i + 1)
  const pick = [...new Set([1, ...bad])].slice(0, MAX_PAGES).sort((a, b) => a - b)
  return {
    kind: p.kind,
    text: p.text,
    ...(p.broker ? { broker: p.broker } : {}),
    ...(o.crash ? { at: o.crash.at } : {}),
    pageCount: all.length,
    pages: pick.flatMap((page) => {
      const lines = all[page - 1]
      return lines ? [{ page, lines: lines.map((l) => ({ x: r2(l.x), y: r2(l.y), w: r2(l.w), h: r2(l.h), text: maskText(l.text) })) }] : []
    }),
  }
}

// attach: 문제가 난 파일의 가린 글자를 함께 담는다
export function buildBug(items: Outcome[], attach: boolean, userAgent: string, build: string): Omit<BugReport, 'note' | 'broker'> {
  const files = attach ? items.flatMap((it) => reportFile(it) ?? []).slice(0, MAX_FILES) : []
  const report = { build, userAgent: userAgent.slice(0, 300), facts: facts(items, userAgent), files }
  // 글과 증권사 이름이 들어갈 자리를 남기고, 넘치면 쪽이 가장 많은 파일의 뒤쪽부터 뺀다. 파일마다 첫 쪽이 되도록 남는다
  while (new TextEncoder().encode(JSON.stringify(report)).length > MAX_BODY - 10_000) {
    const most = Math.max(0, ...files.map((f) => f.pages.length))
    if (!most) break
    files.findLast((f) => f.pages.length === most)!.pages.pop()
  }
  return report
}

// 보내지 못할 때 쓰는 GitHub 이슈 작성 주소. 이슈는 누구나 볼 수 있으므로 가린 글자도 담지 않는다.
export function issueUrl(text: string, facts: string[]): string {
  // 이모지가 반으로 잘리면 encodeURIComponent가 실패하므로 글자 단위로 자른다
  const said = [...text.trim()].slice(0, MAX_TEXT).join('')
  const line = [...said.split('\n')[0]]
  const title = line.length > 40 ? `${line.slice(0, 40).join('')}…` : line.join('')
  const body = `## 어떤 문제가 있었나요?\n\n${said || '(여기에 적어 주세요)'}\n\n## 함께 담은 정보\n\n${facts.map((f) => `- ${f}`).join('\n')}\n`
  return `${NEW_ISSUE}?title=${encodeURIComponent(`[오류 제보] ${title}`.trim())}&body=${encodeURIComponent(body)}`
}
