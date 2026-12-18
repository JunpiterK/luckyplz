#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""본 그림 한 벌을 게임 자리로 옮긴다 — 그림 · assets.json · geom.json 을 한 번에(따로 옮기면 좌표와 그림이 어긋난다).

  python scripts/mystery/promote_art.py <원본 폴더> --backup <백업 폴더> [--dry-run]

원본 폴더 = 굽는 자리(예: scripts/mystery/_staging/c01). 그 안의 assets.json 이 목록이다.
옮기기 전에 검사한다(하나라도 틀리면 아무것도 쓰지 않는다):
  · assets.plan.json 의 id 가 전부 있다 · 파일이 있고 열린다 · 실제 크기 = 목록의 w,h
  · 지문 v = 파일 md5 앞 6자(주소 뒤 ?v= 로 쓰인다 — 틀리면 옛 그림이 캐시에서 나온다)
  · geom.json 이 JSON 이고 stage·plan·pano·zoom 이 있다
옮긴 뒤: python scripts/mystery/build.py → 시험. 되돌리기는 백업 폴더를 원본으로 다시 돌린다.
"""
import hashlib
import io
import json
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CASE = ROOT / 'scripts' / 'mystery' / 'case01'
LIVE = ROOT / 'public' / 'assets' / 'mystery' / 'c01'


def fp(b):
    return hashlib.md5(b).hexdigest()[:6]


def check(src):
    from PIL import Image
    errs = []
    idx = json.loads((src / 'assets.json').read_text(encoding='utf-8'))
    geom = json.loads((src / 'geom.json').read_text(encoding='utf-8'))
    plan = json.loads((CASE / 'assets.plan.json').read_text(encoding='utf-8'))
    for k in ('stage', 'plan', 'pano', 'zoom'):
        if k not in geom:
            errs.append(f'geom.json 에 {k} 가 없다')
    files = idx.get('files') or {}
    want = [it['id'] for it in plan['items']]
    for i in want:
        if i not in files:
            errs.append(f'{i}: 목록에 없다')
    total = 0
    for i, r in files.items():
        p = src / r['f']
        if not p.exists():
            errs.append(f'{i}: 파일 없음 {r["f"]}')
            continue
        b = p.read_bytes()
        total += len(b)
        if fp(b) != r.get('v'):
            errs.append(f'{i}: 지문 {r.get("v")} != 실제 {fp(b)}')
        try:
            im = Image.open(io.BytesIO(b))
            im.load()
            if [im.width, im.height] != [r.get('w'), r.get('h')]:
                errs.append(f'{i}: 크기 {im.width}x{im.height} != 목록 {r.get("w")}x{r.get("h")}')
        except Exception as e:  # noqa: BLE001
            errs.append(f'{i}: 열리지 않는다 ({e})')
    if idx.get('placeholder'):
        errs.append('assets.json placeholder 가 true 다')
    return idx, errs, total


def main():
    a = sys.argv[1:]
    dry = '--dry-run' in a
    if not a or a[0].startswith('--') or '--backup' not in a:
        raise SystemExit(__doc__)
    src = Path(a[0]).resolve()
    bak = Path(a[a.index('--backup') + 1]).resolve()
    idx, errs, total = check(src)
    if errs:
        print('\n'.join(errs[:40]))
        raise SystemExit(f'검사 실패 {len(errs)}건 — 아무것도 옮기지 않았다')
    files = idx['files']
    print(f'검사 통과: {len(files)}장 · {total / 1e6:.2f} MB · quality={idx.get("quality")}')
    old = sorted(p.name for p in LIVE.glob('*.webp'))
    new = sorted(r['f'] for r in files.values())
    gone = [n for n in old if n not in new]
    changed = [n for n in new if not (LIVE / n).exists() or (LIVE / n).read_bytes() != (src / n).read_bytes()]
    print(f'바뀌는 그림 {len(changed)}장 · 지워질 그림 {len(gone)}장')
    if dry:
        print('(--dry-run: 쓰지 않았다)')
        return
    # 백업: 지금 게임 자리의 그림·목록·좌표
    (bak / 'c01').mkdir(parents=True, exist_ok=True)
    for p in LIVE.glob('*.webp'):
        shutil.copy2(p, bak / 'c01' / p.name)
    for n in ('assets.json', 'geom.json'):
        shutil.copy2(CASE / n, bak / 'c01' / n)      # 백업 폴더도 '원본 폴더' 모양이라 그대로 되돌릴 수 있다
    LIVE.mkdir(parents=True, exist_ok=True)
    for n in changed:
        shutil.copy2(src / n, LIVE / n)
    for n in gone:
        (LIVE / n).unlink()
    for n in ('assets.json', 'geom.json'):
        shutil.copy2(src / n, CASE / n)
    print(f'옮겼다 → {LIVE.relative_to(ROOT)} · {CASE.relative_to(ROOT)}/assets.json · geom.json   (백업 {bak})')
    print('다음: python scripts/mystery/build.py  →  node --test scripts/mystery/tests/*.test.mjs')


if __name__ == '__main__':
    main()
