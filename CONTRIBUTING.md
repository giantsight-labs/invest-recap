# 개발 안내

React, TypeScript, Vite로 만든 정적 웹 앱입니다. 서버는 오류 제보를 받는 `server/index.ts` 하나뿐입니다.

## 시작하기

Node 22.19 이상과 [pnpm](https://pnpm.io/installation)이 필요합니다.

```sh
pnpm install
pnpm dev
```

주소 뒤에 `?mock=ok`를 붙이면 파일 없이 가상 데이터로 결과 화면을 볼 수 있습니다. 다른 예시는 `src/mock.ts`의 `CASES`에 있습니다.

## 올리기 전에 확인하기

```sh
pnpm lint
pnpm test
pnpm build
node scripts/size.ts   # 첫 화면 JS 크기 상한
pnpm preview   # 배포와 같은 보안 헤더로 확인
```

## 코드 구조

PDF를 넣으면 **글자 추출 → 증권사 판별과 해석 → 검산 → 결산** 순서로 처리합니다.

| 위치 | 하는 일 |
|---|---|
| `src/worker.ts`, `src/extract.ts` | [MuPDF.js](https://www.npmjs.com/package/mupdf)로 PDF에서 글자와 좌표를 뽑음 |
| `src/brokers/` | 증권사별 양식 판별과 해석 |
| `src/verify.ts` | 거래마다 금액 검산 |
| `src/report.ts`, `src/totals.ts` | 결산 지표와 통합 합계 계산 |

## 첫 화면과 검색

`pnpm build`는 마지막에 `scripts/prerender.ts`로 첫 화면을 그려 `dist/index.html`에 넣습니다. JavaScript를 실행하지 않는 검색 로봇도 본문을 읽게 하려는 것입니다. 브라우저에서는 `src/main.tsx`가 이 HTML을 이어받습니다.

그래서 첫 화면을 그리는 동안에는 `window`, `navigator`, 오늘 날짜처럼 브라우저마다 다른 값을 읽지 않습니다. `useEffect` 안에서 읽거나 `useSyncExternalStore`의 세 번째 인자로 기본값을 줍니다. `style` 속성은 CSP가 막으므로 쓰지 않습니다.

## 증권사 추가하기

1. `src/brokers/`에 파일을 하나 만들고 판별 함수(`is`)와 파서(`parse`)를 담습니다. 이 폴더의 파일은 `src/schema.ts`, `src/verify.ts`와 같은 폴더의 파일만 가져옵니다.
2. `src/brokers/index.ts`의 `PARSERS`에 한 줄을 더합니다.
3. `test/fixtures/`에 가상 데이터를 넣습니다. 이름은 `toss-usd.json`처럼 증권사 이름(소문자)으로 시작합니다. 좌표는 실제 양식을 따르되 **이름, 계좌, 금액은 모두 지어낸 값**이어야 합니다.
4. `pnpm test`를 실행합니다. 공통 테스트가 판별 겹침, 검산, 날짜, 계좌 가림을 자동으로 확인합니다.

## 종목 로고

로고 원본은 `scripts/logos/`에 미리 받아 두고, 모두 이어 붙인 `src/assets/logos.bin` 하나만 배포합니다. 종목마다 따로 받으면 무엇을 사고팔았는지 서버 요청에 드러나므로, 결과 화면을 열면 누구나 똑같은 파일을 통째로 받습니다(`src/pack.ts`). 목록에 없는 종목은 이름만 보입니다.

```sh
python3 scripts/logos.py        # 로고와 식별자 표(src/logos.ts)를 새로 받고 묶기
python3 scripts/logos.py pack   # 지금 있는 PNG로 묶기만 하기 (인터넷 없이)
```

[Pillow](https://pypi.org/project/pillow/)가 필요합니다. 받을 종목은 스크립트 위쪽 목록에서 고릅니다.

`python3 scripts/tickers.py`를 실행하면 종목 기준표(`src/tickers.ts`)를 다시 만듭니다. 증권사마다 다른 식별자(ISIN, 티커, 종목명)를 티커 하나로 맞춰 같은 종목을 합치는 데 씁니다(`src/stock.ts`). 미국 상장 종목 전체가 들어 있어 크므로, 결산을 만들 때만 불러옵니다.

## 로컬 자료

- `docs/기획서/`: MVP 기획서입니다 (`k_tradelocal_mvp.md` v1.0, `k_tradelocal_mvp_v1.1.md` v1.1).
- `local-samples/`: 개발자가 직접 확인하려고 둔 실제 거래내역서 원본과 내보내기 결과입니다. 개인 계좌 정보가 들어 있으므로 커밋하거나 공개 저장소에 올리지 마세요. 테스트에는 익명화한 가상 픽스처(`test/fixtures/`)만 씁니다.

## 보안에서 지킬 것

- 보안 헤더(CSP)와 캐시 헤더는 `public/_headers`에만 적습니다. `pnpm preview`는 `/*` 규칙만 붙이므로 캐시 헤더는 `pnpm wrangler dev`로 확인합니다. `<meta>` 태그로 넣은 CSP는 Worker에 적용되지 않습니다.
- 화면에서 와이파이와 데이터를 끄고 써 보라고 안내합니다. 파일을 읽는 데 필요한 것은 `App.tsx`의 `prepare`가 미리 받습니다. 나중에 새로 받아야 하는 코드(동적 import 등)를 넣으면 인터넷이 꺼진 화면에서 동작하지 않습니다.
- 파일이나 거래 내용을 밖으로 보내거나 기기에 저장하는 코드는 넣지 않습니다. 예외는 아래 둘뿐입니다.
- 기기 저장: 사용자가 ‘저장하기’를 눌렀을 때만 `src/save.ts`가 정한 항목을 localStorage에 적습니다. PDF 원본, 파일 이름, 비밀번호, 계좌번호(가린 것도), 읽지 못한 거래의 원문은 담지 않습니다. 항목이나 뜻을 바꾸면 `VERSION`을 올립니다. 저장한 결산은 보기만 합니다. 계좌를 지우고 저장해서, 파일을 더하면 겹친 거래를 가려낼 수 없습니다. 저장본은 거래 전체와 저장할 때 보던 해를 담고, 그 해로 다시 엽니다. 해만 바꿨을 때는 잃는 거래가 없어 나갈 때 묻지 않습니다. 저장본은 ‘저장한 결산 지우기’(이어 보기 상자의 ‘지우기’)에서 한 번 더 확인한 뒤에만 지우며, 저장본이 있으면 지우는 버튼이 늘 보여야 합니다.
- 오류 제보: 사용자가 ‘동의하고 보내기’를 눌렀을 때만 `src/bug.ts`가 정한 항목을 보냅니다. PDF 원본, 파일 이름, 비밀번호, 가리지 않은 글자는 담지 않습니다. 글자를 가리는 규칙은 `src/mask.ts`에 있고, 남길 말을 더할 때는 종목이나 사람 이름이 될 수 있는 말이 아닌지 확인합니다. 접수 서버(`server/index.ts`)는 한 번 더 가려서 저장하고 IP를 저장하지 않습니다.
- "넣은 파일 모두 빼기"는 넣은 파일만 비우고 저장본은 남깁니다. Worker를 끝내고 참조를 놓는 것입니다. JS로는 메모리를 0으로 덮어쓸 수 없어서 물리적 소거는 보장하지 않습니다.
- 이용 단계는 `src/track.ts`로만 집계합니다. 이벤트 이름 말고는 아무 값도 붙이지 않습니다.

## 오류 제보 보기

```sh
pnpm reports               # 같은 오류끼리 묶어서 보기
pnpm reports <접수 번호>    # 가린 글자를 local-samples/reports/에 저장하고 지금 파서로 읽어 보기
```

저장된 파일은 `test/fixtures/`와 같은 형식입니다. 0이 아닌 숫자가 모두 9라 날짜와 금액은 지어낸 값으로 바꿔서 테스트에 넣습니다.

내 컴퓨터에서 접수까지 해 보려면 `pnpm build`, `pnpm wrangler d1 migrations apply DB --local`, `pnpm wrangler dev`를 차례로 실행합니다. `pnpm dev` 화면의 제보도 이 서버로 갑니다.

## 배포

Cloudflare Workers의 정적 파일 호스팅을 씁니다. 설정은 `wrangler.jsonc`에 있고, `giantsight.com`이 있는 Cloudflare 계정이 필요합니다.

```sh
pnpm wrangler login
pnpm run deploy    # 빌드 후 배포
```

오류 제보 저장소(D1)는 처음 한 번 만들고, 나온 `database_id`를 `wrangler.jsonc`의 `d1_databases`에 적습니다. `migrations/`가 바뀌면 배포 전에 두 번째 명령을 다시 실행합니다.

```sh
pnpm wrangler d1 create invest-recap-reports
pnpm wrangler d1 migrations apply DB --remote
```

제보는 매일 한 번, 90일이 지난 것을 지웁니다(`wrangler.jsonc`의 `crons`). 보낸 사람은 그 전에도 접수 번호로 지울 수 있습니다. 지운 뒤에도 D1은 복구용 사본(Time Travel)을 최대 30일 가지고 있습니다.

제보는 한 건에 200KB, 모두 합쳐 24시간에 200건까지 받습니다. 넘으면 429로 답합니다(`src/bug.ts`의 `MAX_BODY`, `MAX_DAILY`).

이용 단계를 집계하려면 배포하는 컴퓨터의 `.env.production.local`에 `VITE_AMPLITUDE_API_KEY=<Amplitude API 키>`를 적습니다. 키가 없으면 아무것도 보내지 않습니다. 이벤트 목록은 `src/track.ts`에 있습니다.
