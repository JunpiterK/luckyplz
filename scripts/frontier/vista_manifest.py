#!/usr/bin/env python
"""천체 배경 100장 장면표를 테트로미노 쌓기에서 읽어 다른 게임의 울타리 안에 다시 쓴다.

원천은 public/games/tetris/index.html 의 /*lp-stage-manifest:start/end*/ (scripts/stagebg/build.py manifest 가 쓴다).
그림 파일은 옮기지 않는다 — 같은 주소(/assets/tetris/stage/sNNN.webp?v=<지문>)를 그대로 써서 브라우저 캐시를 나눠 쓴다.

대상 울타리
  public/games/dodge/index.html     /*sz-vista-manifest:start*/ … /*sz-vista-manifest:end*/
      const SZ_VISTA_SCN = {s001:['111326',118], …};      [지문, 평균 밝기×1000]
  public/games/frontier/index.html  /*szf-scenes:start*/ … /*szf-scenes:end*/
      const SZF_SCN = {s001:{n:'HORSEHEAD NEBULA', f:'neb', a:'#ff6a3d', b:'#2a0a0e', l:0.118, i:'111326'}, …};

쓰기: python scripts/frontier/vista_manifest.py          검사만: python scripts/frontier/vista_manifest.py --check
멱등. 배경 그림을 다시 구워 지문이 바뀌면 build.py manifest 다음에 이 스크립트를 돌린다.
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / 'public/games/tetris/index.html'
BIBLE = ROOT / 'scripts/stagebg/bible.json'
ROW = re.compile(
    r'\{f:"(s\d{3})", n:"([^"]*)", a:"(#[0-9a-fA-F]{6})", b:"(#[0-9a-fA-F]{6})", l:([0-9.]+), r:(\d), p:"([^"]*)", i:(?:"([0-9a-f]{6})"|0)\}')


def scenes():
    txt = SRC.read_bytes().decode('utf-8')
    m = re.search(r'/\*lp-stage-manifest:start\*/(.*?)/\*lp-stage-manifest:end\*/', txt, re.S)
    if not m:
        sys.exit('tetris manifest fence not found')
    fam = {s['id']: s['family'] for s in json.loads(BIBLE.read_text(encoding='utf-8'))['stages']}
    out = []
    for f, n, a, b, l, r, p, i in ROW.findall(m.group(1)):
        if not i:
            continue                     # 그림이 아직 없는 장면은 싣지 않는다
        out.append(dict(f=f, n=n, a=a.lower(), b=b.lower(), l=float(l), i=i, fam=fam.get(f, '')))
    if len(out) != 100:
        print('warning: %d scenes with pictures (expected 100)' % len(out))
    return out


def dodge_block(sc):
    rows = ["%s:['%s',%d]" % (s['f'], s['i'], round(s['l'] * 1000)) for s in sc]
    lines = [', '.join(rows[k:k + 6]) for k in range(0, len(rows), 6)]
    return 'const SZ_VISTA_SCN = {\n' + ',\n'.join(lines) + '\n};'


def hub_block(sc):
    rows = ["%s:{n:%s, f:'%s', a:'%s', b:'%s', l:%.3f, i:'%s'}" % (
        s['f'], json.dumps(s['n']), s['fam'], s['a'], s['b'], s['l'], s['i']) for s in sc]
    return 'const SZF_SCN = {\n' + ',\n'.join(rows) + '\n};'


TARGETS = [
    ('public/games/dodge/index.html', 'sz-vista-manifest', dodge_block),
    ('public/games/frontier/index.html', 'szf-scenes', hub_block),
]


def main():
    check = '--check' in sys.argv
    sc = scenes()
    bad = 0
    for rel, tag, fn in TARGETS:
        p = ROOT / rel
        if not p.exists():
            print('skip (no file): ' + rel)
            continue
        txt = p.read_bytes().decode('utf-8')          # 줄바꿈(CRLF/LF)을 그대로 지킨다
        nl = '\r\n' if '\r\n' in txt else '\n'
        pat = re.compile(r'(/\*%s:start\*/)(.*?)(/\*%s:end\*/)' % (tag, tag), re.S)
        if not pat.search(txt):
            print('skip (no fence %s): %s' % (tag, rel))
            continue
        new = pat.sub(lambda m: m.group(1) + nl + fn(sc).replace('\n', nl) + nl + m.group(3), txt, count=1)
        if new == txt:
            print('ok: ' + rel)
        elif check:
            print('STALE: ' + rel)
            bad = 1
        else:
            p.write_bytes(new.encode('utf-8'))
            print('wrote %d scenes: %s' % (len(sc), rel))
    sys.exit(bad)


if __name__ == '__main__':
    main()
