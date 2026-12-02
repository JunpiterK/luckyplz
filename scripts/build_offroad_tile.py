# -*- coding: utf-8 -*-
"""방구차 오프로드 홈 타일 — '한 대' 펠트 트럭 사진을 '격렬한 레이스' 장면으로 합성한다.

운영자(2026-12-03): "차량 한 대라 게임이 뭘 하는지 치열한 느낌을 안 준다. 레이싱을 격렬히 하는 느낌으로."
원화는 이미지 생성으로 만든 펠트(양모 인형) 사진 1장뿐이라(블렌더 원본 없음), 같은 사진에서
트럭·먼지 뭉치를 잘라 색만 바꾼 라이벌 트럭과 먼지·흙덩이를 합성한다 — 재질이 같아 다른 펠트 타일과 어울린다.

원본: scripts/og-assets/tiles3d/offroad-felt-solo.png (예전 타일을 한 번 보관해 둔 것)
출력: public/assets/tiles/toy-offroad.webp (560) + 축소판(build_tiles.build_sizes)
실행: python scripts/build_offroad_tile.py [--preview out.png]
"""
import os
import sys

import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "scripts", "og-assets", "tiles3d", "offroad-felt-solo.png")
DST = os.path.join(ROOT, "public", "assets", "tiles", "toy-offroad.webp")
OUT = 560
PAD = 0.03


def parts(im):
    """알파 연결 성분 → (트럭, [먼지 뭉치…]) — 가장 큰 덩어리가 트럭"""
    a = np.asarray(im.getchannel("A"))
    lab, n = ndimage.label(a > 24)
    sizes = ndimage.sum(np.ones_like(a), lab, range(1, n + 1))
    order = np.argsort(sizes)[::-1]
    out = []
    for i in order:
        if sizes[i] < 400:
            break
        m = (lab == i + 1)
        m = ndimage.binary_dilation(m, iterations=3)          # 가장자리 반투명 픽셀까지
        arr = np.asarray(im).copy()
        arr[..., 3] = np.where(m, arr[..., 3], 0)
        piece = Image.fromarray(arr, "RGBA")
        out.append(piece.crop(piece.getbbox()))
    return out[0], out[1:]


def rgb_to_hsv(rgb):
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    mx, mn = rgb.max(-1), rgb.min(-1)
    d = mx - mn
    h = np.zeros_like(mx)
    m = d > 1e-6
    rm = m & (mx == r)
    gm = m & (mx == g) & ~rm
    bm = m & ~rm & ~gm
    h[rm] = ((g - b)[rm] / d[rm]) % 6
    h[gm] = (b - r)[gm] / d[gm] + 2
    h[bm] = (r - g)[bm] / d[bm] + 4
    h = h / 6.0
    s = np.where(mx > 1e-6, d / np.maximum(mx, 1e-6), 0)
    return h, s, mx


def hsv_to_rgb(h, s, v):
    i = np.floor(h * 6).astype(int) % 6
    f = h * 6 - np.floor(h * 6)
    p, q, t = v * (1 - s), v * (1 - f * s), v * (1 - (1 - f) * s)
    choices = [(v, t, p), (q, v, p), (p, v, t), (p, q, v), (t, p, v), (v, p, q)]
    r = np.select([i == k for k in range(6)], [c[0] for c in choices])
    g = np.select([i == k for k in range(6)], [c[1] for c in choices])
    b = np.select([i == k for k in range(6)], [c[2] for c in choices])
    return np.stack([r, g, b], -1)


def recolor(piece, hue, sat_mul=1.0, val_mul=1.0):
    """차체(주황-빨강 펠트)만 다른 색으로. 타이어(어두운 갈색)·크림 줄무늬·창문은 그대로"""
    arr = np.asarray(piece).astype(np.float32) / 255.0
    rgb = arr[..., :3]
    h, s, v = rgb_to_hsv(rgb)
    hd = h * 360
    body = ((hd < 32) | (hd > 340)) & (s > 0.42) & (v > 0.30)
    # 경계를 부드럽게 — 마스크를 살짝 흐려 섞는다
    w = ndimage.gaussian_filter(body.astype(np.float32), 0.8)
    nh = np.full_like(h, hue / 360.0)
    ns = np.clip(s * sat_mul, 0, 1)
    nv = np.clip(v * val_mul, 0, 1)
    new = hsv_to_rgb(nh, ns, nv)
    out = rgb * (1 - w[..., None]) + new * w[..., None]
    arr[..., :3] = out
    return Image.fromarray((arr * 255).clip(0, 255).astype(np.uint8), "RGBA")


def tint(piece, rgb, amount):
    """먼지 뭉치(크림 펠트) → 흙덩이(갈색) 색 입히기. 명암은 원래 질감을 쓴다"""
    arr = np.asarray(piece).astype(np.float32)
    lum = arr[..., :3].mean(-1, keepdims=True) / 255.0
    col = np.array(rgb, np.float32)[None, None, :] * (0.55 + 0.6 * lum)
    arr[..., :3] = arr[..., :3] * (1 - amount) + col * amount
    return Image.fromarray(arr.clip(0, 255).astype(np.uint8), "RGBA")


def scaled(piece, k, rot=0.0):
    w, h = piece.size
    p = piece.resize((max(1, int(w * k)), max(1, int(h * k))), Image.LANCZOS)
    if rot:
        p = p.rotate(rot, resample=Image.BICUBIC, expand=True)
    return p


def shadow(size, rx, ry, alpha):
    sh = Image.new("RGBA", size, (0, 0, 0, 0))
    w, h = size
    yy, xx = np.mgrid[0:h, 0:w]
    d = ((xx - w / 2) / rx) ** 2 + ((yy - h / 2) / ry) ** 2
    a = np.clip(1 - d, 0, 1) ** 1.6 * alpha
    arr = np.zeros((h, w, 4), np.uint8)
    arr[..., 0:3] = (40, 26, 16)
    arr[..., 3] = a.astype(np.uint8)
    return Image.fromarray(arr, "RGBA").filter(ImageFilter.GaussianBlur(6))


def put(canvas, piece, cx, cy):
    """piece 의 중심을 (cx, cy) 에"""
    w, h = piece.size
    canvas.alpha_composite(piece, (int(cx - w / 2), int(cy - h / 2)))


def cloud(C, P, cx, cy, spec, seed):
    """먼지 구름 — 펠트 뭉치 여러 개를 겹쳐 한 덩어리로 부풀린다. spec = [(dx, dy, k)…]"""
    rng = np.random.default_rng(seed)
    for i, (dx, dy, k) in enumerate(spec):
        put(C, scaled(P(i + seed), k, float(rng.uniform(-40, 40))), cx + dx, cy + dy)


def clods(C, M, cx, cy, spec, seed):
    rng = np.random.default_rng(seed)
    for i, (dx, dy, k) in enumerate(spec):
        put(C, scaled(M(i), k, float(rng.uniform(0, 360))), cx + dx, cy + dy)


# 배치(1200x1000 캔버스 좌표). 선두를 크게, 라이벌은 바짝 붙어 겹친다(접전) — 차 사이 간격이 벌어지면 '줄서기'로 읽힌다
LAYOUT = {
    'yellow': dict(k=0.62, rot=-3, x=480, y=300),
    'blue': dict(k=0.80, rot=-2, x=590, y=445),
    'lead': dict(k=1.00, rot=10, x=760, y=610),
}


def compose(truck, puffs):
    C = Image.new("RGBA", (1300, 1100), (0, 0, 0, 0))
    tw, th = truck.size
    puffs = sorted(puffs, key=lambda p: -p.size[0] * p.size[1])
    P = lambda i: puffs[i % len(puffs)]
    mud = [tint(p, (96, 58, 30), 0.85) for p in puffs]
    M = lambda i: mud[i % len(mud)]
    dust = [tint(p, (214, 186, 140), 0.35) for p in puffs]     # 흙먼지는 크림보다 살짝 모래빛
    D = lambda i: dust[i % len(dust)]

    cars = {
        'yellow': recolor(truck, 44, 1.05, 1.18),
        'blue': recolor(truck, 212, 0.95, 0.92),
        'lead': truck,
    }
    # 뒷바퀴 접지점에서 시작해 뒤로 갈수록 커지는 먼지 — 바퀴에 붙어 있어야 '차가 일으킨' 먼지로 읽힌다
    behind = [(-5, 5, 1.05), (-45, -20, 1.30), (-90, 10, 1.50), (-135, -30, 1.35), (-175, 15, 1.20),
              (-70, 35, 1.10), (-215, -10, 1.0), (-125, 45, 0.95), (-30, -45, 0.85)]
    front = [(25, 30, 0.75), (-15, 45, 0.70)]     # 바퀴 앞쪽에 감기는 작은 뭉치(차 위에 그림)
    for name, seed in (('yellow', 1), ('blue', 2), ('lead', 3)):
        L = LAYOUT[name]
        k = L['k']
        rx = L['x'] - tw * k * 0.27          # 뒷바퀴 x
        ry = L['y'] + th * k * 0.36          # 뒷바퀴 접지 y
        if name == 'lead':
            ry -= tw * k * 0.27 * 0.17       # 앞이 들린 만큼 뒷바퀴는 조금 위
        cloud(C, D, rx, ry, [(dx * k, dy * k, s * k) for dx, dy, s in behind], seed)
        if name != 'lead':
            put(C, shadow((int(tw * k * 1.1), int(70 * k)), tw * k * 0.48, 22 * k, 120), L['x'], L['y'] + th * k * 0.47)
        else:
            # 선두는 공중 — 그림자는 아래로 떨어져 있다
            put(C, shadow((int(tw * k * 1.05), 90), tw * k * 0.44, 26, 140), L['x'] + 20, L['y'] + th * k * 0.74)
            # 뒷바퀴가 뒤로 뿌리는 흙덩이 — 먼지 구름 위·아래로 흩어진다(위로 쏘면 뒤차 문짝 얼룩처럼 보였다)
            clods(C, M, rx, ry, [(-70, -40, 0.62), (-135, -70, 0.55), (-200, -35, 0.50), (-110, 60, 0.46),
                                 (-235, 25, 0.42), (-175, 85, 0.38), (-260, -40, 0.34), (-40, 70, 0.36),
                                 (-90, 110, 0.28)], 7)
        put(C, scaled(cars[name], k, L['rot']), L['x'], L['y'])
        cloud(C, D, rx, ry, [(dx * k, dy * k, s * k) for dx, dy, s in front], seed + 10)
    return C


def finish(C):
    a = C.getchannel("A")
    bb = a.point(lambda v: 255 if v > 14 else 0).getbbox()
    im = C.crop(bb)
    w, h = im.size
    s = int(max(w, h) * (1 + PAD * 2))
    sq = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    sq.paste(im, ((s - w) // 2, (s - h) // 2))
    return sq.resize((OUT, OUT), Image.LANCZOS)


def main():
    if not os.path.exists(SRC):
        # 첫 실행: 지금 타일(한 대 원화)을 원본으로 보관
        os.makedirs(os.path.dirname(SRC), exist_ok=True)
        Image.open(DST).convert("RGBA").save(SRC)
        print("saved original ->", SRC)
    src = Image.open(SRC).convert("RGBA")
    truck, puffs = parts(src)
    print("truck", truck.size, "puffs", [p.size for p in puffs])
    tile = finish(compose(truck, puffs))
    if "--preview" in sys.argv:
        out = sys.argv[sys.argv.index("--preview") + 1]
        tile.save(out)
        print("preview ->", out)
        return
    tile.save(DST, "WEBP", quality=90, method=6)
    print("tile ->", DST, os.path.getsize(DST) // 1024, "KB")
    sys.path.insert(0, os.path.join(ROOT, "scripts"))
    import build_tiles
    build_tiles.build_sizes("toy-offroad")


if __name__ == "__main__":
    main()
