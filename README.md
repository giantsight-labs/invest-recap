# K-TradeLocal

한국 증권사 거래내역서(토스증권, 키움증권)를 브라우저 안에서만 파싱·검산해 통합 엑셀/CSV로 내보내는 웹 앱입니다. 서버가 없고, 파일은 어디로도 전송되지 않습니다.

현재 단계: 토스증권 달러 거래내역서(주식거래)와 키움증권 잔고 및 거래 명세서(PDF, 미국 주식) 파서. 이 양식의 PDF를 넣으면 거래 표와 검산 결과(통과/오차/제외/미해석 건수)를 보여 주고, 그 외 파일은 MuPDF WASM(Worker)이 뽑은 좌표 포함 텍스트를 그대로 보여 줍니다. 올린 파일 전체의 거래는 중복을 뺀 뒤 증권사가 달라도 같은 종목끼리 묶어 종목별·통화별 합계(통합 합계)를 보여 주고, 엑셀(거래 + 종목별 합계 + 증권사별 합계 + 보고서 요약 시트)이나 CSV(UTF-8 BOM, 거래만)로 내보낼 수 있습니다.

## 명령

```sh
npm install
npm run dev       # 개발 서버
npm test          # 검산·추출·토스 파서 테스트 (Node 22.18 이상)
npm run build && npm run preview   # vercel.json과 같은 CSP 헤더로 로컬 확인
npm run sample    # public/sample.pdf 재생성 (가상 데이터, 비밀번호 900101)
```

## 보안

- CSP는 `vercel.json`의 응답 헤더로 적용합니다. `<meta>` CSP는 Worker에 적용되지 않기 때문입니다.
- "메모리 즉시 파기"는 Worker 종료와 참조 해제입니다. JS는 메모리를 0으로 덮어쓸 수 없으므로 물리적 소거는 보장하지 않습니다.

## 라이선스

AGPL-3.0-or-later. PDF 처리에 쓰는 [MuPDF.js](https://www.npmjs.com/package/mupdf)가 AGPL이라 이 저장소도 같은 라이선스를 따릅니다.
