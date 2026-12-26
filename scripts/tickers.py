#!/usr/bin/env python3
"""종목 기준표를 다시 만든다. 손으로 돌린다: python3 scripts/tickers.py

- src/tickers.ts : ISIN 또는 정규화한 종목명 → 티커 (미국 상장 종목 전체)

증권사마다 다른 식별자(토스 ISIN, 메리츠 티커, 키움 이름)를 티커 하나로 맞추는 데 쓴다 (src/stock.ts).
출처는 scripts/logos.py와 같다: 티커·ISIN은 FinanceDatabase(MIT), 종목명은 한국투자증권 해외 종목 마스터.
"""
import io, json, re, zipfile
from collections import defaultdict

from logos import KIS, ROOT, US, get, normalize, rows


# src/stock.ts의 symbol()과 같아야 한다. BRK/B(한국투자증권), BRK-B(FinanceDatabase) → BRK.B
def symbol(s: str) -> str:
    return re.sub(r'[/-]', '.', s.strip().upper())


def main():
    isins: dict[str, set[str]] = defaultdict(set)  # ISIN → 티커들
    for name in ('equities', 'etfs'):
        for r in rows(name):
            if r['exchange'] in US and r['isin'] and r.get('delisted') != 'True':
                isins[r['isin']].add(symbol(r['symbol']))

    names: dict[str, set[str]] = defaultdict(set)  # 정규화한 이름 → 티커들
    listed: set[str] = set()
    for ex in ('nas', 'nys', 'ams'):
        z = zipfile.ZipFile(io.BytesIO(get(KIS % ex)))
        for line in z.read(z.namelist()[0]).decode('cp949', 'replace').splitlines():
            c = line.split('\t')
            if len(c) > 7:
                listed.add(symbol(c[4]))
                for n in (c[6], c[7]):
                    if normalize(n):
                        names[normalize(n)].add(symbol(c[4]))

    # 하나가 여러 티커를 가리키면 추측하지 않고 뺀다. 이름이 ISIN처럼 생겼으면 ISIN이 이긴다.
    table = {i: next(iter(ts)) for i, ts in isins.items() if len(ts) == 1}
    table |= {n: next(iter(ts)) for n, ts in names.items() if len(ts) == 1 and n not in table}
    body = json.dumps(dict(sorted(table.items())), ensure_ascii=False, separators=(',', ':'))
    (ROOT / 'src' / 'tickers.ts').write_text(
        '// scripts/tickers.py가 만든 파일. 손으로 고치지 않는다.\n'
        '// ISIN 또는 정규화한 종목명 → 티커. 미국 상장 종목 전체다. 커서 결산을 만들 때만 불러온다 (src/App.tsx).\n'
        f'export const TICKERS: Record<string, string> = {body}\n',
        encoding='utf-8',
    )
    both = sum(1 for ts in isins.values() if len(ts) == 1 and next(iter(ts)) in listed)
    print(f'ISIN {len(isins)}개 (겹쳐서 뺀 것 {sum(len(ts) > 1 for ts in isins.values())}개, 종목명 표에도 있는 티커 {both}개)')
    print(f'이름 {len(names)}개 (겹쳐서 뺀 것 {sum(len(ts) > 1 for ts in names.values())}개), 표 {len(table)}줄, {len(body) // 1024}KB')


if __name__ == '__main__':
    main()
