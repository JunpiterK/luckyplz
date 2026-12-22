# -*- coding: utf-8 -*-
"""설정 화면 배경의 펠트 결 — 색 위에 얹는 투명 무늬(이음매 없는 360 타일). 타일 그림(펠트 인형)과 같은 재질로 보이게 한다.

  python scripts/setup_kit/felt.py   → public/assets/setup/felt.webp"""
import math
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

N, UP = 360, 2
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "public", "assets", "setup", "felt.webp")


def fibers(rng, count, lo, hi):
    """짧고 살짝 굽은 섬유. 가장자리를 넘는 것은 반대편에도 그려 이음매를 없앤다."""
    s = N * UP
    im = Image.new("L", (s, s), 0)
    d = ImageDraw.Draw(im)
    for _ in range(count):
        x, y, a = rng.uniform(0, s), rng.uniform(0, s), rng.uniform(0, math.tau)
        bend, step, v = rng.normal(0, .16), rng.uniform(5, 9), int(rng.uniform(lo, hi))
        p = [(x, y)]
        for _ in range(6):
            a += bend
            x += math.cos(a) * step
            y += math.sin(a) * step
            p.append((x, y))
        for ox in (-s, 0, s):
            for oy in (-s, 0, s):
                if -60 < p[0][0] + ox < s + 60 and -60 < p[0][1] + oy < s + 60:
                    d.line([(q[0] + ox, q[1] + oy) for q in p], fill=v, width=2)
    return np.asarray(im.filter(ImageFilter.GaussianBlur(.7)).resize((N, N), Image.LANCZOS), float) / 255


def cloud(rng, k):
    """큰 얼룩 — 손으로 두드린 양모의 농담(주기 함수라 이어진다)"""
    f = np.fft.fftfreq(N) * N
    r = np.hypot(*np.meshgrid(f, f))
    s = np.fft.fft2(rng.normal(size=(N, N))) * np.exp(-(r / k) ** 2)
    a = np.real(np.fft.ifft2(s))
    return a / np.abs(a).max()


def main():
    rng = np.random.default_rng(7)
    v = fibers(rng, 4400, 60, 190) - fibers(rng, 4400, 60, 190) + cloud(rng, 9) * .32
    a = np.clip(np.abs(v) * .30, 0, .34)
    rgba = np.zeros((N, N, 4), np.uint8)
    rgba[..., :3] = np.where(v > 0, 255, 0)[..., None]
    rgba[..., 3] = (a * 255).astype(np.uint8)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    Image.fromarray(rgba).save(OUT, quality=20, alpha_quality=22, method=6)
    print(os.path.getsize(OUT) // 1024, "KB")


if __name__ == "__main__":
    main()
