#!/usr/bin/env python
"""은하 개척 — 목적지 카드·메달용 축소판.

    python scripts/frontier/thumbs.py           # 바뀐 장면만 다시 만든다
    python scripts/frontier/thumbs.py --all

원본은 테트로미노 쌓기의 스테이지 배경(public/assets/tetris/stage/sNNN.webp, 600×1200).
그림 규칙상 주인공이 위 60% 에 있어서 위쪽 3:4(600×800)를 잘라 240×320 으로 줄인다.
지도에는 한 화면에 메달이 여러 개라 전체 그림(장당 ~70KB)을 받게 하면 첫 화면이 무거워진다.
"""
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / 'public' / 'assets' / 'tetris' / 'stage'
OUT = ROOT / 'public' / 'assets' / 'frontier' / 'th'
W, H = 240, 320


def main():
    force = '--all' in sys.argv
    OUT.mkdir(parents=True, exist_ok=True)
    made = 0
    for src in sorted(SRC.glob('s[0-9][0-9][0-9].webp')):
        dst = OUT / src.name
        if not force and dst.exists() and dst.stat().st_mtime >= src.stat().st_mtime:
            continue
        im = Image.open(src).convert('RGB')
        w, h = im.size
        crop_h = min(h, round(w * H / W))
        im = im.crop((0, 0, w, crop_h)).resize((W, H), Image.LANCZOS)
        im.save(dst, 'WEBP', quality=72, method=6)
        made += 1
    total = sum(f.stat().st_size for f in OUT.glob('*.webp'))
    print(f'made {made}, total {len(list(OUT.glob("*.webp")))} files, {total // 1024} KB')


if __name__ == '__main__':
    main()
