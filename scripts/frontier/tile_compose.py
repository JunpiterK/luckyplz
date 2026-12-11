#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""은하 개척 홈 타일 — 기존 펠트 타일을 재료로 짜 맞춘다.

    python scripts/frontier/tile_compose.py            # public/assets/tiles/toy-frontier.webp + s160·s256·s384
    python scripts/frontier/tile_compose.py --preview out.png   # 파일을 바꾸지 않고 미리보기만

왜 합성인가: 홈 타일은 2026-11-26 부터 외부 펠트 아트 한 벌이라 Blender 로는 같은 질감이 안 나온다
(플라스틱처럼 매끈하게 나와 혼자 튄다). 그래서 이미 있는 펠트 타일에서 조각을 빌린다.
  · 행성  = toy-dodge 의 달(갈색) → 청록으로 물들임(바느질 자국은 원래 색 그대로)
  · 착륙선 = toy-starship-lander 의 럭키가 탄 로켓(착륙장은 뺀다)
  · 구슬  = toy-lucky-merge 의 주황 위성(하나는 분홍으로)   · 별 = toy-cat-mission 의 노란 별
  · 깃발·궤도 바느질은 위 그림에서 뜬 펠트 결로 채워 그린다
재료 타일이 바뀌면 이 스크립트를 다시 돌린다. 축소판 설정은 scripts/build_tiles.py 와 같다(WEBP q88 m6).
"""
import sys
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as ndi

ROOT = Path(__file__).resolve().parents[2]
TILES = ROOT / 'public' / 'assets' / 'tiles'
S = 560


def load(name):
    return Image.open(TILES / (name + '.webp')).convert('RGBA')


def arr(im):
    return np.asarray(im).astype(np.float32) / 255.0


def img(a):
    return Image.fromarray(np.clip(a * 255.0 + 0.5, 0, 255).astype(np.uint8))


def rgb2hsv(rgb):
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    mx = rgb.max(-1); mn = rgb.min(-1); d = mx - mn
    h = np.zeros_like(mx)
    m = d > 1e-6
    rc = np.where(m, (mx - r) / np.where(m, d, 1), 0)
    gc = np.where(m, (mx - g) / np.where(m, d, 1), 0)
    bc = np.where(m, (mx - b) / np.where(m, d, 1), 0)
    h = np.where(mx == r, bc - gc, np.where(mx == g, 2.0 + rc - bc, 4.0 + gc - rc))
    h = (h / 6.0) % 1.0
    h = np.where(m, h, 0)
    s = np.where(mx > 1e-6, d / np.where(mx > 1e-6, mx, 1), 0)
    return h, s, mx


def hsv2rgb(h, s, v):
    i = np.floor(h * 6.0); f = h * 6.0 - i
    p = v * (1 - s); q = v * (1 - s * f); t = v * (1 - s * (1 - f))
    i = i.astype(np.int32) % 6
    r = np.choose(i, [v, q, p, p, t, v]); g = np.choose(i, [t, v, v, q, p, p]); b = np.choose(i, [p, p, t, v, v, q])
    return np.stack([r, g, b], -1)


def smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def crop_alpha(a, pad=2):
    al = a[..., 3]
    ys, xs = np.where(al > 0.02)
    y0, y1, x0, x1 = max(ys.min() - pad, 0), min(ys.max() + pad + 1, a.shape[0]), max(xs.min() - pad, 0), min(xs.max() + pad + 1, a.shape[1])
    return a[y0:y1, x0:x1]


def resize(a, scale):
    im = img(a)
    w, h = max(1, round(im.width * scale)), max(1, round(im.height * scale))
    # 알파 곱해서 줄여야 가장자리에 어두운 테가 안 생긴다
    pm = np.asarray(im).astype(np.float32) / 255.0
    pm[..., :3] *= pm[..., 3:4]
    out = np.asarray(Image.fromarray((pm * 255 + 0.5).astype(np.uint8)).resize((w, h), Image.LANCZOS)).astype(np.float32) / 255.0
    al = np.clip(out[..., 3:4], 1e-4, 1)
    out[..., :3] = np.clip(out[..., :3] / al, 0, 1)
    return out


def rotate(a, deg):
    pm = a.copy(); pm[..., :3] *= pm[..., 3:4]
    im = Image.fromarray(np.clip(pm * 255 + 0.5, 0, 255).astype(np.uint8)).rotate(deg, resample=Image.BICUBIC, expand=True)
    out = np.asarray(im).astype(np.float32) / 255.0
    al = np.clip(out[..., 3:4], 1e-4, 1)
    out[..., :3] = np.clip(out[..., :3] / al, 0, 1)
    return out


def paste(canvas, part, cx, cy, shadow=0.0, sh_off=(4, 6), sh_blur=7):
    """part 의 중심을 (cx,cy)에 놓는다. shadow>0 이면 아래 깔린 그림 위에만 부드러운 그림자를 떨군다."""
    h, w = part.shape[:2]
    x0, y0 = int(round(cx - w / 2)), int(round(cy - h / 2))
    full = np.zeros_like(canvas)
    sx0, sy0 = max(x0, 0), max(y0, 0); sx1, sy1 = min(x0 + w, S), min(y0 + h, S)
    full[sy0:sy1, sx0:sx1] = part[sy0 - y0:sy1 - y0, sx0 - x0:sx1 - x0]
    if shadow > 0:
        sh = ndi.shift(full[..., 3], (sh_off[1], sh_off[0]), order=1, mode='constant')
        sh = ndi.gaussian_filter(sh, sh_blur) * shadow * canvas[..., 3]
        canvas[..., :3] *= (1 - sh)[..., None]
    a = full[..., 3:4]
    out_a = a + canvas[..., 3:4] * (1 - a)
    canvas[..., :3] = np.where(out_a > 1e-5, (full[..., :3] * a + canvas[..., :3] * canvas[..., 3:4] * (1 - a)) / np.clip(out_a, 1e-5, 1), 0)
    canvas[..., 3:4] = out_a
    return canvas


# ───────────────────────── 재료 뜨기 ─────────────────────────
def cut_moon():
    a = arr(load('toy-dodge'))
    # 달 윤곽(4배 확대 그림에서 딴 점 → 원본 좌표). 타원으로 자르면 왼쪽 아래에 럭키의 고글 끈이 딸려 온다
    Z = [(250, 128), (350, 84), (452, 72), (562, 108), (682, 168), (772, 250), (824, 350), (838, 442), (824, 542), (780, 636),
         (700, 742), (610, 778), (520, 752), (402, 724), (300, 664), (222, 584), (154, 484), (120, 384), (130, 282), (182, 190)]
    m = poly_mask((S, S), [(330 + x / 4.0, 60 + y / 4.0) for x, y in Z])
    m = ndi.gaussian_filter((m > 0.5).astype(np.float32), 0.8)
    a[..., 3] *= m
    return crop_alpha(a)


def teal(a, hue=0.512, sat=0.66):
    """갈색 달 → 청록 행성. 밝은 바느질 자국(크림·금색)은 원래 색으로 남긴다."""
    h, s, v = rgb2hsv(a[..., :3])
    loc = v - ndi.gaussian_filter(v, 5.0)                            # 주변보다 밝은 가는 선 = 바느질 땀
    keep = smooth(loc, 0.05, 0.12) * smooth(v, 0.56, 0.70)         # 밝기만으로 고르면 볕 드는 면이 통째로 갈색으로 남아 얼룩진다
    s2 = np.clip(sat + 0.5 * (s - 0.3), 0.42, 0.86)
    v2 = np.clip(v * 1.06 + 0.02, 0, 1)
    body = hsv2rgb(np.full_like(h, hue), s2, v2)
    out = a.copy()
    out[..., :3] = body * (1 - keep[..., None]) + a[..., :3] * keep[..., None]
    return out


def cut_rocket():
    a = arr(load('toy-starship-lander'))
    yy, xx = np.mgrid[0:S, 0:S]
    pad = ((xx - 280) / 160.0) ** 2 + ((yy - 498) / 53.0) ** 2 < 1.0      # 착륙장(H) 타원
    below = yy > 476
    kill = ndi.gaussian_filter((pad | below).astype(np.float32), 0.9)
    a[..., 3] *= (1 - np.clip(kill * 1.6, 0, 1))
    # 착륙장을 떼어 낸 자리에 남는 불빛 부스러기 제거: 본체와 이어지지 않은 작은 조각을 버린다
    lab, n = ndi.label(a[..., 3] > 0.25)
    if n > 1:
        sizes = ndi.sum(np.ones_like(lab), lab, range(1, n + 1))
        big = 1 + int(np.argmax(sizes))
        keepm = ndi.binary_dilation(lab == big, iterations=3)
        a[..., 3] *= keepm
    return crop_alpha(a)


def cut_bead():
    a = arr(load('toy-lucky-merge'))
    yy, xx = np.mgrid[0:S, 0:S]
    r = np.sqrt((xx - 395.0) ** 2 + (yy - 355.5) ** 2)
    a[..., 3] *= 1 - smooth(r, 45.0, 48.5)
    return crop_alpha(a)


def hue_shift(a, hue, sat_mul=1.0, val_mul=1.0):
    h, s, v = rgb2hsv(a[..., :3])
    out = a.copy()
    out[..., :3] = hsv2rgb(np.full_like(h, hue), np.clip(s * sat_mul, 0, 1), np.clip(v * val_mul, 0, 1))
    return out


def cut_star():
    a = arr(load('toy-cat-mission'))
    h, s, v = rgb2hsv(a[..., :3])
    yy, xx = np.mgrid[0:S, 0:S]
    r = np.sqrt((xx - 380.0) ** 2 + (yy - 190.0) ** 2)
    m = (h > 0.085) & (h < 0.17) & (s > 0.55) & (v > 0.55) & (r < 72)
    m = ndi.binary_closing(m, iterations=3)
    m = ndi.binary_fill_holes(m)
    lab, n = ndi.label(m)
    m = lab == lab[190, 380]
    m = ndi.binary_opening(m, iterations=1)
    m = ndi.gaussian_filter(m.astype(np.float32), 0.9)
    a[..., 3] *= m
    return crop_alpha(a)


def patch_of(name, pred, size=44):
    """그림에서 pred(h,s,v) 를 만족하는 넓은 면의 한가운데 조각(펠트 결)을 뜬다."""
    a = arr(load(name))
    h, s, v = rgb2hsv(a[..., :3])
    m = pred(h, s, v) & (a[..., 3] > 0.98)
    dist = ndi.distance_transform_edt(m)
    y, x = np.unravel_index(np.argmax(dist), dist.shape)
    r = int(min(dist[y, x] * 0.68, size / 2))
    p = a[y - r:y + r, x - r:x + r, :3]
    return p


def felt(mask, patch, tint=None, light=0.20):
    """mask(0..1) 모양을 patch 결로 채운 펠트 조각(가장자리가 살짝 도톰해 보이게 음영)."""
    H, W = mask.shape
    ph, pw = patch.shape[:2]
    reps = (H // ph + 2, W // pw + 2)
    row = np.concatenate([patch, patch[:, ::-1]], 1)
    cell = np.concatenate([row, row[::-1]], 0)                            # 거울 타일 → 이음매 없음
    tex = np.tile(cell, (reps[0], reps[1], 1))[:H, :W]
    if tint is not None:
        mean = tex.reshape(-1, 3).mean(0)
        tex = np.clip(tex * (np.asarray(tint, np.float32) / np.clip(mean, 1e-3, 1)), 0, 1)
    soft = ndi.gaussian_filter(mask, 5.0)
    pillow = 0.74 + 0.30 * smooth(soft, 0.35, 0.95)                       # 가장자리 어둡게
    lit = ndi.gaussian_filter(ndi.shift(mask, (3, 3), order=1) - ndi.shift(mask, (-3, -3), order=1), 2.2)   # 왼쪽 위에서 빛
    shade = np.clip(pillow + light * lit * 2.0, 0.45, 1.18)
    out = np.zeros((H, W, 4), np.float32)
    out[..., :3] = np.clip(tex * shade[..., None], 0, 1)
    out[..., 3] = np.clip(ndi.gaussian_filter(mask, 0.7), 0, 1)
    return out


def poly_mask(size, pts, ss=4, round_px=0.0):
    im = Image.new('L', (size[0] * ss, size[1] * ss), 0)
    ImageDraw.Draw(im).polygon([(x * ss, y * ss) for x, y in pts], fill=255)
    m = np.asarray(im.resize(size, Image.LANCZOS)).astype(np.float32) / 255.0
    if round_px > 0:
        m = smooth(ndi.gaussian_filter(m, round_px), 0.42, 0.58)          # 모서리를 둥글린다
    return m


def stitches(canvas, pts, dash=15, gap=11, width=5.2, col=(0.96, 0.88, 0.72), under=True):
    """pts(폴리라인)를 따라 크림색 바느질 땀을 놓는다."""
    ss = 4
    im = Image.new('L', (S * ss, S * ss), 0)
    dr = ImageDraw.Draw(im)
    seg = []
    for i in range(len(pts) - 1):
        (x0, y0), (x1, y1) = pts[i], pts[i + 1]
        seg.append((x0, y0, x1, y1, math.hypot(x1 - x0, y1 - y0)))
    total = sum(s[4] for s in seg)

    def at(d):
        for x0, y0, x1, y1, L in seg:
            if d <= L or L == 0:
                t = 0 if L == 0 else d / L
                return x0 + (x1 - x0) * t, y0 + (y1 - y0) * t
            d -= L
        return seg[-1][2], seg[-1][3]

    d = gap * 0.5
    while d + dash <= total:
        n = 6
        line = [at(d + dash * k / n) for k in range(n + 1)]
        dr.line([(x * ss, y * ss) for x, y in line], fill=255, width=int(width * ss), joint='curve')
        for (x, y) in (line[0], line[-1]):
            r = width * ss / 2
            dr.ellipse([x * ss - r, y * ss - r, x * ss + r, y * ss + r], fill=255)
        d += dash + gap
    m = np.asarray(im.resize((S, S), Image.LANCZOS)).astype(np.float32) / 255.0
    part = np.zeros((S, S, 4), np.float32)
    # 실 한 올: 위는 밝고 아래는 살짝 어둡다
    lit = ndi.gaussian_filter(ndi.shift(m, (1.4, 1.0), order=1) - ndi.shift(m, (-1.4, -1.0), order=1), 0.8)
    part[..., :3] = np.clip(np.asarray(col, np.float32) * (1.0 + 0.5 * lit[..., None]), 0, 1)
    part[..., 3] = m
    if under:                                                              # 실 밑 그늘(깔린 그림 위에서만)
        sh = ndi.gaussian_filter(ndi.shift(m, (2.0, 1.2), order=1), 1.4) * 0.38 * canvas[..., 3]
        canvas[..., :3] *= (1 - sh)[..., None]
    return paste(canvas, part, S / 2, S / 2)


def orbit_pts(cx, cy, rx, ry, tilt_deg, a0, a1, n=120):
    t = math.radians(tilt_deg)
    out = []
    for k in range(n + 1):
        a = math.radians(a0 + (a1 - a0) * k / n)
        x, y = rx * math.cos(a), ry * math.sin(a)
        out.append((cx + x * math.cos(t) - y * math.sin(t), cy + x * math.sin(t) + y * math.cos(t)))
    return out


def orbit_at(cx, cy, rx, ry, tilt_deg, a_deg):
    return orbit_pts(cx, cy, rx, ry, tilt_deg, a_deg, a_deg, 1)[0]


# ───────────────────────── 조립 ─────────────────────────
def compose():
    canvas = np.zeros((S, S, 4), np.float32)

    planet = resize(teal(cut_moon()), 1.80)
    rocket = rotate(resize(cut_rocket(), 0.72), -7)
    bead = cut_bead()
    star = cut_star()
    red = patch_of('toy-starship-lander', lambda h, s, v: ((h < 0.035) | (h > 0.97)) & (s > 0.5) & (v > 0.45))

    # 1) 구슬을 잇는 궤도 바느질(맨 뒤) — 위쪽 반만. 아래 반은 행성 고리처럼 보여 '행성 키우기' 타일과 겹친다
    OC = (276, 256, 242, 184, -10)
    canvas = stitches(canvas, orbit_pts(*OC, 172, 372), dash=17, gap=13, width=6.4, under=False)

    # 2) 행성
    canvas = paste(canvas, planet, 274, 398)

    # 3) 깃발(행성 오른쪽 어깨) — 깃대는 금색 펠트, 깃발은 빨간 펠트 + 바느질
    fx, fy = 414, 314                                                       # 깃대 밑동
    lean = math.radians(13)
    top = (fx + 116 * math.sin(lean), fy - 116 * math.cos(lean))
    px, py = math.cos(lean), math.sin(lean)                                 # 깃대에 수직(오른쪽)
    ux, uy = math.sin(lean), -math.cos(lean)                                # 깃대 방향(위)
    pole = poly_mask((S, S), [(fx - 4.6 * px, fy - 4.6 * py), (fx + 4.6 * px, fy + 4.6 * py),
                              (top[0] + 4.2 * px, top[1] + 4.2 * py), (top[0] - 4.2 * px, top[1] - 4.2 * py)], round_px=1.2)
    knob = poly_mask((S, S), [(top[0] + 8 * math.cos(a), top[1] + 8 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 24, endpoint=False)])
    b0 = (top[0] - 8 * ux + 3 * px, top[1] - 8 * uy + 3 * py)               # 깃발 위쪽 뿌리
    b1 = (b0[0] - 58 * ux, b0[1] - 58 * uy)                                 # 깃발 아래쪽 뿌리
    notch = (b0[0] - 29 * ux + 64 * px, b0[1] - 29 * uy + 64 * py + 3)
    t1 = (b0[0] - 6 * ux + 94 * px, b0[1] - 6 * uy + 94 * py + 2)
    t2 = (b0[0] - 53 * ux + 92 * px, b0[1] - 53 * uy + 92 * py + 6)
    flagm = poly_mask((S, S), [b0, t1, notch, t2, b1], round_px=2.4)        # 제비꼬리 깃발
    flag = felt(flagm, red, light=0.22)
    canvas = paste(canvas, felt(np.clip(pole + knob, 0, 1), red, tint=(0.84, 0.64, 0.30)), S / 2, S / 2, shadow=0.34, sh_off=(3, 4), sh_blur=4)   # 금색 조각에는 바느질 점이 섞여 얼룩져 보였다 → 빨간 결을 금색으로 물들인다
    canvas = paste(canvas, flag, S / 2, S / 2, shadow=0.30, sh_off=(3, 5), sh_blur=5)
    ins = 7.5
    i0 = (b0[0] - ins * ux + ins * px, b0[1] - ins * uy + ins * py)
    i1 = (b1[0] + ins * ux + ins * px, b1[1] + ins * uy + ins * py)
    canvas = stitches(canvas, [i1, i0, (t1[0] - 16 * px - 5 * ux * 0, t1[1] - 14 * py + 5)], dash=8.5, gap=6.5, width=3.3)
    canvas = stitches(canvas, [i1, (t2[0] - 16 * px, t2[1] - 14 * py - 6)], dash=8.5, gap=6.5, width=3.3)

    # 4) 궤도 위 구슬과 별
    x, y = orbit_at(*OC, 314)
    canvas = paste(canvas, resize(bead, 0.92), x, y)
    x, y = orbit_at(*OC, 200)
    canvas = paste(canvas, rotate(resize(hue_shift(bead, 0.90, 0.82, 1.02), 0.62), 140), x, y)
    x, y = orbit_at(*OC, 240)
    canvas = paste(canvas, rotate(resize(star, 0.60), 12), x, y)
    x, y = orbit_at(*OC, 5)
    canvas = paste(canvas, rotate(resize(hue_shift(bead, 0.13, 0.9, 1.08), 0.44), 60), x, y)

    # 5) 착륙선(럭키) — 행성 위에 그림자를 떨군다
    canvas = paste(canvas, rocket, 258, 184, shadow=0.42, sh_off=(5, 9), sh_blur=9)
    return canvas


def preview(a, path):
    im = img(a)
    W = S * 2 + 60
    sheet = Image.new('RGBA', (W, S + 40), (14, 18, 40, 255))
    sheet.alpha_composite(im, (20, 20))
    card = Image.new('RGBA', (S, S), (30, 26, 34, 255))
    sheet.alpha_composite(card, (S + 40, 20))
    for i, n in enumerate((184, 132, 96)):
        sm = im.resize((n, n), Image.LANCZOS)
        sheet.alpha_composite(sm, (S + 60 + i * 190, 60))
    sheet.convert('RGB').save(path)


def main():
    a = compose()
    if '--preview' in sys.argv:
        out = sys.argv[sys.argv.index('--preview') + 1]
        preview(a, out)
        img(a).save(str(Path(out).with_name(Path(out).stem + '_full.png')))
        ys, xs = np.where(a[..., 3] > 0.02)
        print('bbox', xs.min(), ys.min(), xs.max(), ys.max())
        return
    im = img(a)
    im.save(TILES / 'toy-frontier.webp', 'WEBP', quality=88, method=6)
    for n in (160, 256, 384):
        d = TILES / ('s%d' % n)
        d.mkdir(exist_ok=True)
        im.resize((n, n), Image.LANCZOS).save(d / 'toy-frontier.webp', 'WEBP', quality=88, method=6)
    print('wrote toy-frontier.webp + s160/s256/s384')


if __name__ == '__main__':
    main()
