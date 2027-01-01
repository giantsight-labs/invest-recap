#!/usr/bin/env python3
"""종목 로고와 식별자 표를 다시 만든다. 손으로 돌린다. Pillow가 필요하다.

python3 scripts/logos.py        새로 내려받고 묶는다
python3 scripts/logos.py pack   지금 있는 PNG로 묶기만 한다 (인터넷 없이)

- scripts/logos/<티커>.png : 64px 로고 원본. 배포하지 않는다
- src/logos.ts             : ISIN 또는 정규화한 종목명 → 티커 (로고가 있는 종목만)
- src/assets/logos.bin     : 로고를 모두 이어 붙인 파일. 푸는 법은 src/logo.ts의 unpack()에 있다

출처: 티커·ISIN은 FinanceDatabase(MIT), 한글 종목명은 한국투자증권 해외 종목 마스터, 로고는 financialmodelingprep.com.
"""
import bz2, csv, io, json, re, shutil, struct, subprocess, sys, unicodedata, urllib.request, zipfile
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'scripts' / 'logos'
PACK = ROOT / 'src' / 'assets' / 'logos.bin'
FINDB = 'https://raw.githubusercontent.com/JerBouma/FinanceDatabase/main/compression/%s.bz2'
KIS = 'https://new.real.download.dws.co.kr/common/master/%smst.cod.zip'
LOGO = 'https://financialmodelingprep.com/image-stock/%s.png'
US = {'NMS', 'NYQ', 'NGM', 'NCM', 'ASE', 'PCX', 'BTS'}

# ponytail: 주식은 대형주(Mega·Large Cap)만, ETF는 아래 목록만 받는다. 빠진 종목은 로고 없이 이름만 보인다. 필요하면 여기에 더한다.
ETFS = """SPY VOO IVV VTI QQQ QQQM DIA IWM SCHD JEPI JEPQ VYM DGRO VIG SPLG SCHG VUG VTV SCHX SPYG SPYD
TQQQ SQQQ QLD PSQ SOXL SOXS SOXX SMH UPRO SPXL SPXS SSO SDS SH TNA TZA FNGU FNGD TECL TECS LABU LABD
TSLL TSLQ TSLS NVDL NVDX NVDS NVDD CONL MSTU MSTX MSTZ PLTU AMZU MSFU AAPU GGLL METU BITX BITO BITU ETHU
TSLY NVDY CONY MSTY AMZY APLY MSFO QYLD XYLD RYLD QQQI SPYI GPIQ GPIX
TLT TMF TMV TLTW IEF SHY SGOV BIL BND AGG LQD HYG EDV ZROZ
GLD IAU SLV GDX USO UNG UCO SCO BOIL KOLD
XLK XLF XLE XLV XLY XLP XLI XLU XLB XLRE XLC ARKK ARKG ARKW VNQ VGT VXUS VEA VWO EEM EWY EWJ FXI KWEB YINN
IBIT FBTC GBTC ETHA UVXY VXX SVXY""".split()
# 대형주 기준에 안 들지만 자주 사는 주식
EXTRA = 'IONQ RKLB SOFI JOBY ACHR RGTI QBTS QUBT OKLO SMR NNE ASTS LUNR HIMS RIVN LCID NIO GME AMC MARA RIOT CLSK IREN TEM SOUN BBAI UPST AFRM HOOD RDDT DJT TLRY PLUG SMCI UEC CCJ LEU'.split()


def get(url: str) -> bytes:
    with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'}), timeout=60) as r:
        return r.read()


def rows(name: str):
    csv.field_size_limit(10**9)
    return csv.DictReader(io.TextIOWrapper(bz2.open(io.BytesIO(get(FINDB % name))), encoding='utf-8'))


# src/stock.ts의 normalize()와 같아야 한다.
def normalize(name: str) -> str:
    return re.sub(r'[\s()\[\]{}]', '', unicodedata.normalize('NFKC', name)).upper()


def fetch(ticker: str) -> bool:
    path = OUT / f'{ticker}.png'
    try:
        data = get(LOGO % ticker)
    except Exception:
        return False
    if not data.startswith(b'\x89PNG'):
        return False
    path.write_bytes(data)
    if shutil.which('sips'):  # macOS. 없으면 원본 크기 그대로 둔다.
        subprocess.run(['sips', '-Z', '64', str(path)], capture_output=True)
    return True


# 화면과 카드 이미지가 모두 흰 바탕에 그리므로 투명한 곳을 흰색으로 채운다. 투명도를 담지 않아 크기가 3분의 2로 준다.
def webp(path: Path) -> bytes:
    logo = Image.open(path).convert('RGBA')
    logo.thumbnail((64, 64))
    flat = Image.new('RGBA', logo.size, 'white')
    flat.alpha_composite(logo)
    out = io.BytesIO()
    flat.convert('RGB').save(out, 'WEBP', quality=75, method=6)
    return out.getvalue()


def pack():
    logos = {p.stem: webp(p) for p in sorted(OUT.glob('*.png'))}
    table = json.dumps({t: len(b) for t, b in logos.items()}, separators=(',', ':')).encode()
    PACK.write_bytes(struct.pack('<I', len(table)) + table + b''.join(logos.values()))
    print(f'묶음 {len(logos)}개 ({PACK.stat().st_size // 1000}KB)')


def download():
    isin: dict[str, str] = {}  # 티커 → ISIN
    for r in rows('equities'):
        s = r['symbol']
        ok = r['market_cap'] in ('Mega Cap', 'Large Cap') or s in EXTRA
        if ok and s.isalpha() and r['exchange'] in US and r['isin'] and r['delisted'] != 'True':
            isin[s] = r['isin']
    for r in rows('etfs'):
        if r['symbol'] in ETFS and r['isin'] and r['delisted'] != 'True':
            isin[r['symbol']] = r['isin']

    shutil.rmtree(OUT, ignore_errors=True)
    OUT.mkdir(parents=True)
    tickers = sorted(isin)
    with ThreadPoolExecutor(8) as pool:
        have = {t for t, ok in zip(tickers, pool.map(fetch, tickers)) if ok}

    names: dict[str, set[str]] = defaultdict(set)  # 정규화한 이름 → 티커들
    for ex in ('nas', 'nys', 'ams'):
        z = zipfile.ZipFile(io.BytesIO(get(KIS % ex)))
        for line in z.read(z.namelist()[0]).decode('cp949', 'replace').splitlines():
            c = line.split('\t')
            if len(c) > 7 and c[4] in have:
                for n in (c[6], c[7]):
                    if normalize(n):
                        names[normalize(n)].add(c[4])

    table = {isin[t]: t for t in have}
    # 한 이름이 여러 티커를 가리키면 추측하지 않고 뺀다.
    table |= {n: next(iter(ts)) for n, ts in names.items() if len(ts) == 1 and n not in table}
    body = json.dumps(dict(sorted(table.items())), ensure_ascii=False, separators=(',', ':'))
    (ROOT / 'src' / 'logos.ts').write_text(
        '// scripts/logos.py가 만든 파일. 손으로 고치지 않는다.\n'
        '// ISIN 또는 정규화한 종목명 → 티커. 로고(scripts/logos/<티커>.png)가 있는 종목만 담는다.\n'
        f'export const LOGOS: Record<string, string> = {body}\n',
        encoding='utf-8',
    )
    size = sum(p.stat().st_size for p in OUT.iterdir())
    print(f'후보 {len(tickers)}개, 로고 {len(have)}개 ({size // 1024}KB), 표 {len(table)}줄')


if __name__ == '__main__':
    if sys.argv[1:] != ['pack']:
        download()
    pack()
