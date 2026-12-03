"""게임 페이지 <head> 에 '자리비움 소리 가드'(scripts/lp_away_guard.js)를 인라인한다 — 멱등.

python scripts/inject-away-guard.py [--dry-run] [--check]

- 펜스 <!--lp-away-guard:start--> ... <!--lp-away-guard:end--> 를 <!--lp-build-check:end--> 바로 뒤에 둔다.
  게임 스크립트보다 먼저 실행돼야 AudioContext 연결을 가로챌 수 있어서 <head> 맨 앞쪽이다.
- 원천을 고치면 이 스크립트를 다시 돌린다(펜스 안만 바꾼다). 그 뒤 bump-cache.sh.
- 오프로드는 자체 처리(SND/BGM 수명 관리)가 있어 제외한다.
- --check: 원천과 다른(또는 빠진) 페이지가 있으면 exit 1
"""
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / 'scripts' / 'lp_away_guard.js'
GAMES = ROOT / 'public' / 'games'
SKIP = {'offroad'}
START, END = '<!--lp-away-guard:start-->', '<!--lp-away-guard:end-->'
ANCHOR = '<!--lp-build-check:end-->'


def inline_js() -> str:
    js = SRC.read_text(encoding='utf-8')
    js = re.sub(r'\A\s*/\*.*?\*/\s*', '', js, count=1, flags=re.S)   # 머리 설명 주석은 원천에만
    lines = [ln.strip() for ln in js.splitlines()]
    return '\n'.join(ln for ln in lines if ln)


def block() -> str:
    return START + '\n<script>' + inline_js() + '</script>\n' + END


def main() -> int:
    try:
        sys.stdout.reconfigure(encoding='utf-8')
    except Exception:
        pass
    dry = '--dry-run' in sys.argv
    check = '--check' in sys.argv
    want = block()
    changed, bad = [], []
    for d in sorted(p for p in GAMES.iterdir() if p.is_dir()):
        if d.name in SKIP:
            continue
        f = d / 'index.html'
        if not f.exists():
            continue
        html = f.read_text(encoding='utf-8')
        if START in html:
            new = re.sub(re.escape(START) + r'.*?' + re.escape(END), lambda _m: want, html, count=1, flags=re.S)
        elif ANCHOR in html:
            new = html.replace(ANCHOR, ANCHOR + '\n' + want, 1)
        else:
            bad.append(d.name)
            continue
        if new != html:
            changed.append(d.name)
            if not dry and not check:
                with open(f, 'w', encoding='utf-8', newline='') as fp:
                    fp.write(new)
    if bad:
        print('앵커 없음(건너뜀):', ', '.join(bad))
    print(('바뀔' if (dry or check) else '바꾼') + ' 페이지 %d개' % len(changed) + (': ' + ', '.join(changed) if changed else ''))
    return 1 if (check and (changed or bad)) else 0


if __name__ == '__main__':
    sys.exit(main())
