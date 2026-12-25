# K-TradeLocal

한국 증권사 거래내역서(토스증권, 키움증권, 메리츠증권)를 브라우저 안에서만 파싱·검산해 투자 보고서로 보여 주는 웹 앱입니다. 서버가 없고, 파일은 어디로도 전송되지 않습니다.

현재 단계: 토스증권 달러 거래내역서(주식거래)와 키움증권 잔고 및 거래 명세서(PDF, 미국 주식), 메리츠증권 거래내역 증명서(국문 PDF, 해외주식 매매·배당만. RP 자동투자·예탁금이용료·입출금은 뺍니다) 파서. 이 양식의 PDF를 넣으면 거래 표와 검산 결과(통과/오차/제외/미해석 건수)를 보여 주고, 그 외 파일은 읽을 수 없는 양식이라고 알리고, MuPDF WASM(Worker)이 뽑은 좌표 포함 텍스트를 펼쳐 볼 수 있게 합니다. 올린 파일 전체의 거래는 중복을 뺀 뒤 증권사가 달라도 같은 종목끼리 묶어 종목별·통화별 합계(통합 합계)를 투자 보고서와 함께 보여 줍니다.

화면은 파일 넣는 페이지와 보고서 페이지(`#report`)로 나뉩니다. 파일을 넣으면 결과가 나오기 전에 읽는 단계를 보여 주는 화면이 약 4초 나옵니다(`src/Loading.tsx`의 `STEP`). 파일은 메모리에만 있어서 새로고침하면 사라집니다.

번 돈과 수익률을 계산하는 규칙은 [docs/계산-방식.md](docs/계산-방식.md)에 사용자용으로 풀어 썼습니다.

## 명령

```sh
npm install
npm run dev       # 개발 서버
npm test          # 검산·추출·증권사 파서 테스트 (Node 22.18 이상)
npm run build && npm run preview   # 배포와 같은 CSP 헤더로 로컬 확인
```

## 배포

Cloudflare Workers의 정적 파일 호스팅으로 https://trade.giantsight.com 에 올립니다. 설정은 `wrangler.jsonc`, 보안 헤더는 `public/_headers`에 있습니다. `giantsight.com`이 있는 Cloudflare 계정으로 로그인해야 하고, 첫 배포 때 DNS 레코드와 인증서가 자동으로 만들어집니다.

```sh
npx wrangler login
npm run deploy    # 빌드 후 배포
```

## 증권사 추가

파서는 `src/brokers/`에 증권사마다 파일 하나로 둡니다. 새 증권사는 판별 함수(`is`)와 파서(`parse`)를 담은 파일을 만들고 `src/brokers/index.ts`의 `PARSERS`에 한 줄을 더한 뒤, 실제 양식의 좌표를 따른 가상 픽스처를 `test/fixtures/<broker 소문자>-*.json`(예: `toss-usd.json`)으로 넣습니다. 그러면 공통 테스트(`test/brokers.test.ts`)가 판별 겹침·검산·id·날짜·계좌 가림을 자동으로 확인합니다. `src/brokers/` 안의 파일은 `src/schema.ts`와 같은 폴더의 파일만 가져옵니다.

## 종목 로고

로고는 미리 받아 `public/logos/`에 두고 우리 주소에서만 불러옵니다. 그래서 CSP를 바꾸지 않습니다. 표에 없는 종목이나 오프라인에서는 로고 없이 이름만 보입니다. `python3 scripts/logos.py`가 로고와 식별자 표(`src/logos.ts`: ISIN 또는 종목명 → 티커)를 다시 만듭니다. 받는 종목 범위는 스크립트 위쪽 목록에서 고릅니다.

## 보안

- CSP는 `public/_headers`의 응답 헤더로 적용합니다. `<meta>` CSP는 Worker에 적용되지 않기 때문입니다.
- "모두 지우기"는 Worker 종료와 참조 해제입니다. JS는 메모리를 0으로 덮어쓸 수 없으므로 물리적 소거는 보장하지 않습니다.

## 라이선스

AGPL-3.0-or-later. PDF 처리에 쓰는 [MuPDF.js](https://www.npmjs.com/package/mupdf)가 AGPL이라 이 저장소도 같은 라이선스를 따릅니다.
