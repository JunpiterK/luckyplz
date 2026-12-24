# -*- coding: utf-8 -*-
"""초대 링크(OG) 그림에 넣을 조각을 만든다: 제목 그림에서 괘종시계·봄·정각·연이 다 들어오게 잘라 바늘을 그려 넣는다.

    python scripts/mystery/season1/og_key.py      → scripts/og-assets/mystery-key.jpg
    python scripts/gen-og-games.py mystery        → public/og/games/mystery.png

원본(1536×2752)은 저장소 밖 luckyplz_art/mystery_s1/raw/s1_key1.jpg 에 있다. 글자판이 비어 있는 그림이라 바늘은 여기서 그린다
(게임 안에서는 진짜로 움직인다). 시각은 자정 10분 전.
"""
import math
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[3]
RAW = Path(r"C:\code\python\luckyplz_art\mystery_s1\raw\s1_key1.jpg")
OUT = ROOT / "scripts" / "og-assets" / "mystery-key.jpg"
CX, CY, R = 769, 730, 146            # 글자판 가운데와 반지름(원본 픽셀)
BOX = (96, 470, 1486, 1982)          # 456×496 칸과 같은 비율(0.919)


def main():
    im = Image.open(RAW).convert("RGB")
    k = 3
    lay = Image.new("RGBA", (R * 2 * k, R * 2 * k), (0, 0, 0, 0))
    d = ImageDraw.Draw(lay)
    c = R * k
    ink = (34, 26, 24, 255)

    def ray(a, r0, r1, w, col=ink):
        s, q = math.sin(math.radians(a)), -math.cos(math.radians(a))
        d.line([(c + s * r0 * k, c + q * r0 * k), (c + s * r1 * k, c + q * r1 * k)], fill=col, width=int(w * k))
        d.ellipse([c + s * r1 * k - w * k / 2, c + q * r1 * k - w * k / 2, c + s * r1 * k + w * k / 2, c + q * r1 * k + w * k / 2], fill=col)

    for i in range(60):
        big = i % 5 == 0
        ray(i * 6, R * (0.80 if big else 0.87), R * 0.91, 5.5 if big else 2, ink if big else (34, 26, 24, 150))
    h, m = 23, 50
    ray((h % 12) * 30 + m / 2, -R * 0.12, R * 0.50, 13)
    ray(m * 6, -R * 0.14, R * 0.76, 9)
    ray(48 * 6, -R * 0.18, R * 0.80, 3.4, (196, 52, 40, 255))
    d.ellipse([c - 12 * k, c - 12 * k, c + 12 * k, c + 12 * k], fill=ink)
    lay = lay.resize((R * 2, R * 2), Image.Resampling.LANCZOS)
    sh = Image.new("RGBA", lay.size, (0, 0, 0, 0))
    sh.paste((90, 60, 30, 90), (4, 6), lay.getchannel("A").crop((0, 0, lay.width, lay.height)))
    im = im.convert("RGBA")
    im.alpha_composite(sh.filter(ImageFilter.GaussianBlur(4)), (CX - R, CY - R))
    im.alpha_composite(lay, (CX - R, CY - R))
    im = im.convert("RGB").crop(BOX).resize((912, 992), Image.Resampling.LANCZOS)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    im.save(OUT, quality=90)
    print(OUT, im.size, OUT.stat().st_size)


if __name__ == "__main__":
    main()
