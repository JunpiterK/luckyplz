#!/usr/bin/env python
"""스페이스-Z: 은하 개척 — 원천(scripts/frontier/src) 을 페이지 펜스에 넣는다.

    python scripts/frontier/build.py            # 전 페이지 다시 넣기
    python scripts/frontier/build.py --check    # 페이지가 원천과 같은지만 본다(다르면 종료 1)

페이지는 한 파일로 자가완결이어야 해서(CLAUDE.md) 원천 여러 장을 이름순으로 이어 붙여
/*szf:css:start*/ … /*szf:css:end*/ 와 <!--szf:js:start--> … <!--szf:js:end--> 사이에 넣는다.
펜스 밖(머리말·SEO·소개 글·빌드 스탬프)은 건드리지 않는다. 멱등.
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / 'scripts' / 'frontier' / 'src'

# 페이지별로 싣는 원천. 온라인 전쟁 페이지는 규칙·전쟁 화면만 나눠 쓴다(같은 원천 = 어긋날 수 없다).
PAGES = {
    'frontier': {
        'out': ROOT / 'public' / 'games' / 'frontier' / 'index.html',
        'pick': lambda name: not name.startswith('6'),          # 6x = 온라인 방 전용
    },
    'frontier-war': {
        'out': ROOT / 'public' / 'games' / 'frontier-war' / 'index.html',
        'pick': lambda name: name[:2] in ('00', '05', '10', '20', '21', '30', '40', '50', '60', '61'),   # 41·42·43·90 = 허브 전용
    },
}


def sources(pick, ext):
    out = []
    for f in sorted(SRC.glob('*' + ext)):
        if not pick(f.name):
            continue
        text = f.read_bytes().decode('utf-8').replace('\r\n', '\n').strip('\n')
        if ext == '.js' and re.search(r'</script', text, re.I):
            raise SystemExit(f'{f.name}: "</script" 문자열이 들어 있다 — 페이지 스크립트가 거기서 끊긴다')
        if ext == '.css' and re.search(r'</style', text, re.I):
            raise SystemExit(f'{f.name}: "</style" 문자열이 들어 있다')
        out.append((f.name, text))
    return out


def css_bundle(pick):
    return '\n\n'.join(f'/* ── {n} ── */\n{t}' for n, t in sources(pick, '.css'))


def js_bundle(pick):
    # 원천 한 장 = <script> 한 개. 한 장에 문법 오류가 나도 나머지 모듈은 돈다(한 덩어리면 전부 죽는다).
    return '\n'.join(f'<script>/* ── {n} ── */\n{t}\n</script>' for n, t in sources(pick, '.js'))


def put(html, a, b, body):
    i, j = html.find(a), html.find(b)
    if i < 0 or j < 0 or j < i:
        raise SystemExit(f'펜스 {a} … {b} 를 찾지 못했다')
    return html[:i + len(a)] + '\n' + body + '\n' + html[j:]


def main():
    check = '--check' in sys.argv
    stale = 0
    for name, page in PAGES.items():
        out = page['out']
        if not out.exists():
            print(f'skip (없음): {out.relative_to(ROOT)}')
            continue
        raw = out.read_bytes().decode('utf-8')
        nl = '\r\n' if '\r\n' in raw else '\n'
        html = raw.replace('\r\n', '\n')
        new = put(html, '/*szf:css:start*/', '/*szf:css:end*/', css_bundle(page['pick']))
        new = put(new, '<!--szf:js:start-->', '<!--szf:js:end-->', js_bundle(page['pick']))
        if new == html:
            print(f'같음: {out.relative_to(ROOT)}')
            continue
        stale += 1
        if check:
            print(f'다름: {out.relative_to(ROOT)}')
            continue
        out.write_bytes(new.replace('\n', nl).encode('utf-8'))
        print(f'썼다: {out.relative_to(ROOT)}  ({len(new) // 1024} KB)')
    if check and stale:
        sys.exit(1)


if __name__ == '__main__':
    main()
