"""cannon_scene.py 가 남긴 npy → 아틀라스 두 장(cannonA · cannonN) + cannon.json + 점검판 넷.
python cannon_bake.py [--sheets-only]   (합성식은 게임과 같다 — compose())"""
import os, sys, json, math
import numpy as np
from PIL import Image, ImageDraw
from numpy.fft import fft2, ifft2, fftfreq

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(HERE + '/../../..')
SRC = os.path.join(os.environ['TEMP'], 'kbm_lab_art'); DST = os.path.join(HERE, '../game/assets/lab')
SHEET = os.path.join(ROOT, 'docs/kaboomoon/concepts/2026-12-25/lab')
for d in (DST, SHEET): os.makedirs(d, exist_ok=True)
W = H = 1024; K = 3
CELL = dict(body=(168, 136, 84, 116), barrel=(112, 72, 28, 36)); POS = dict(body0=(2, 2), body1=(518, 2), barrel0=(2, 422), barrel1=(350, 422))
FACE = [[0, -39.8, 46, 26.4], [0, -39.2, 49, 19.6]]                      # 화면 중심 x, y, 가로, 세로 (u) — cannon_scene.py 의 FACE
EYE = [16, 14]                                                           # LED 눈 높이 (u) 권장값: 화면 위아래 테두리에서 떨어지게
HALO = ((1.3, .20), (3.0, .16))                                          # 관 둘레 빛무리: (흐림 u, 세기)
enc = lambda x: np.where(x <= .0031308, x * 12.92, 1.055 * np.clip(x, 1e-9, None) ** (1 / 2.4) - .055)
SPR = {k: dict(x=x, y=y, w=CELL[k[:-1]][0] * K, h=CELL[k[:-1]][1] * K, ax=CELL[k[:-1]][2] * K, ay=CELL[k[:-1]][3] * K) for k, (x, y) in POS.items()}

def shrink(a, w, h):
    """미리 곱한 선형 값에서 줄인다(테두리에 검은 테가 안 생긴다)."""
    if a.shape[:2] == (h, w): return a
    return np.dstack([np.asarray(Image.fromarray(a[..., i].astype('f4')).resize((w, h), Image.BOX if a.shape[1] % w == 0 else Image.LANCZOS)) for i in range(a.shape[2])])

def blur(a, sg):
    p = int(sg * 4) + 1; b = np.pad(a, p); h, w = b.shape
    g = np.exp(-2 * (np.pi * sg) ** 2 * (fftfreq(h)[:, None] ** 2 + fftfreq(w)[None] ** 2)); return ifft2(fft2(b) * g).real[p:-p, p:-p]
def halo(n, al):
    """관(표시값 > .48) 둘레 3~6u 에 0 까지 사라지는 빛무리. 관 안은 그대로 두고(단면이 뭉개지지 않게) 몸에 드리운 빛에는 화면 합성으로 얹는다."""
    m = np.clip((n - .44) / .08, 0, 1); g = sum(k * blur(m, sg * K) for sg, k in HALO); g = np.clip(g - .006, 0, None)
    return n + (1 - n) * g * (1 - m) * (1 - .55 * al)                    # 몸 위는 절반만: 이미 네온이 드리운 빛이 있다

def bake():
    A = np.zeros((H, W, 4), 'f4'); N = np.zeros((H, W, 3), 'f4')
    for k, s in SPR.items():
        sl = (slice(s['y'], s['y'] + s['h']), slice(s['x'], s['x'] + s['w']))
        a = np.clip(shrink(np.load(f'{SRC}/{k}_A.npy'), s['w'], s['h']), 0, None); al = np.clip(a[..., 3], 0, 1); al[al < .004] = 0
        rgb = np.clip(enc(a[..., :3] / np.maximum(al, 1e-3)[..., None]), 0, 1) * (al > 0)[..., None]
        n = np.clip(enc(np.clip(shrink(np.load(f'{SRC}/{k}_N.npy')[..., :3], s['w'], s['h']), 0, None)), 0, 1)
        n = halo(n.mean(-1), al)[..., None]; A[sl] = np.dstack([rgb, al]); N[sl] = n              # 흰 네온: 색 티끌을 없앤다
        ys, xs = np.where(al > .02); u = lambda v, o: round((v - o) / K, 1)
        print(f"{k}: 알파 상자 u x {u(xs.min(), s['ax'])}..{u(xs.max() + 1, s['ax'])}  y {u(ys.min(), s['ay'])}..{u(ys.max() + 1, s['ay'])}  여백px",
              xs.min(), ys.min(), s['w'] - 1 - xs.max(), s['h'] - 1 - ys.max(), ' N 칸 가장자리 최대', round(float(max(n[0].max(), n[-1].max(), n[:, 0].max(), n[:, -1].max())), 3), 'N 최대', round(float(n.max()), 2), 'N>.8', round(float((n.max(-1) > .8).sum() / (al > .5).sum()), 3),
              ' 몸 중간 밝기', round(float(np.median(rgb[al > .9].mean(-1))), 3))
    # 투명한 곳에 이웃 색을 번지게 해 손실 압축 · 밉맵에서 검은 테가 안 생기게 한다
    c, a = A[..., :3].copy(), (A[..., 3] > .5).astype('f4')
    for _ in range(12):
        sc = sum(np.roll(c * a[..., None], d, ax) for ax in (0, 1) for d in (1, -1)); sa = sum(np.roll(a, d, ax) for ax in (0, 1) for d in (1, -1))
        m = (a == 0) & (sa > 0); c[m] = sc[m] / sa[m][..., None]; a[m] = 1
    lo = A[..., 3] <= .5; A[..., :3][lo] = np.where((A[..., 3] > .15)[lo][..., None], A[..., :3][lo], c[lo])
    q = lambda v: (np.clip(v, 0, 1) * 255 + .5).astype('u1')
    Image.fromarray(q(A)).save(f'{DST}/cannonA.webp', quality=92, method=6, alpha_quality=100, exact=True)
    Image.fromarray(q(N)).save(f'{DST}/cannonN.webp', quality=90, method=6)
    json.dump(dict(w=W, h=H, k=K, spr=SPR, face=FACE), open(f'{DST}/cannon.json', 'w'), separators=(',', ':'))
    print('KB', [round(os.path.getsize(f'{DST}/{f}') / 1024, 1) for f in ('cannonA.webp', 'cannonN.webp', 'cannon.json')])

# ───────────────────────── 점검판 (게임 합성식) ─────────────────────────
def load():
    A = np.asarray(Image.open(f'{DST}/cannonA.webp').convert('RGBA')).astype('f4') / 255; N = np.asarray(Image.open(f'{DST}/cannonN.webp').convert('RGB')).astype('f4') / 255
    return np.dstack([A[..., :3] * A[..., 3:], A[..., 3], N])
def draw(dst, atlas, key, x, y, z, tint, rot=0, sub=1):
    """기준점을 (x, y) 화소에, 1u = z 화소, rot = 시계 반대(도). 밉맵 흉내: 먼저 줄이고 돌린다. 합성은 표시 공간."""
    s = SPR[key]; im = atlas[s['y']:s['y'] + s['h'], s['x']:s['x'] + s['w']]; f = max(1, K / z / 2) if K / z > 2 else 1
    if f > 1: im = np.dstack([np.asarray(Image.fromarray(im[..., i]).resize((round(s['w'] / f), round(s['h'] / f)), Image.BOX)) for i in range(7)])
    fx, fy = im.shape[1] / s['w'], im.shape[0] / s['h']; h, w = dst.shape[:2]; R = int(130 * z) + 2
    x0, x1, y0, y1 = max(0, int(x) - R), min(w, int(x) + R), max(0, int(y) - R), min(h, int(y) + R)
    ss = 2; gy, gx = np.mgrid[y0 * ss:y1 * ss, x0 * ss:x1 * ss]; gx = (gx + .5) / ss - x; gy = (gy + .5) / ss - y; a = math.radians(rot)
    u = (gx * math.cos(a) - gy * math.sin(a)) / z * K; v = (gx * math.sin(a) + gy * math.cos(a)) / z * K
    px, py = (u + s['ax']) * fx - .5, (v + s['ay']) * fy - .5; i, j = np.floor(px).astype(int), np.floor(py).astype(int); p, q = (px - i)[..., None], (py - j)[..., None]
    pad = np.pad(im, ((1, 1), (1, 1), (0, 0))); g = lambda jj, ii: pad[np.clip(jj + 1, 0, im.shape[0] + 1), np.clip(ii + 1, 0, im.shape[1] + 1)]
    t = (g(j, i) * (1 - p) + g(j, i + 1) * p) * (1 - q) + (g(j + 1, i) * (1 - p) + g(j + 1, i + 1) * p) * q
    n = t[..., 4:]; k = np.clip((n.max(-1) - .8) / .2, 0, 1); core = (k * k * (3 - 2 * k))[..., None]
    out = t[..., :3] + np.array(tint) * n * 1.5 + core * .9; al = t[..., 3:4]
    av = lambda m: m.reshape(y1 - y0, ss, x1 - x0, ss, -1).mean((1, 3)); dst[y0:y1, x0:x1] = dst[y0:y1, x0:x1] * (1 - av(al)) + av(out)
def cannon(dst, atlas, kd, x, y, wpx, tint, ang=62, turn=0, eyes=True):
    """wpx = 몸 폭(100u)의 화소. ang = 포신 각도, turn = 몸 전체 회전(도, 시계 반대)."""
    z = wpx / 100; a = math.radians(turn); px, py = x - 52 * z * math.sin(a), y - 52 * z * math.cos(a)
    draw(dst, atlas, f'barrel{kd}', px, py, z, tint, ang + turn); draw(dst, atlas, f'body{kd}', x, y, z, tint, turn)
    if eyes:                                                            # LED 눈 흉내 (게임이 그린다)
        cx, cy, w, _ = FACE[kd]; e = EYE[kd] / 2 - 3; h, wd = dst.shape[:2]; gy, gx = np.mgrid[0:h, 0:wd]; gx = gx + .5 - x; gy = gy + .5 - y
        u = (gx * math.cos(a) - gy * math.sin(a)) / z; v = (gx * math.sin(a) + gy * math.cos(a)) / z
        for s in (-1, 1):
            d = np.hypot(np.maximum(abs(u - cx - s * w * .2) - 1.5, 0), np.maximum(abs(v - cy) - e, 0)) - 3; m = np.clip(.5 - d * z, 0, 1)[..., None]
            dst[:] = dst * (1 - m) + (np.array(tint) * .35 + .75) * m
def bloom(im, s=5):
    b = np.clip(im - .46, 0, 1.2); h, w = im.shape[:2]; out = 0
    for sg, k in ((s, .36), (s * 3, .16)):
        g = np.exp(-2 * (np.pi * sg) ** 2 * (fftfreq(h)[:, None] ** 2 + fftfreq(w)[None] ** 2)); out = out + ifft2(fft2(b, axes=(0, 1)) * g[..., None], axes=(0, 1)).real * k
    return np.clip(im + out, 0, 1)
hexc = lambda h: tuple(int(h[i:i + 2], 16) / 255 for i in (1, 3, 5))
COL = '#ff3565 #2c9bff #ffd22e #2ff58a #b45cff #ff8424 #1ff0ea #ff57d8 #b4ff34 #7a86ff #ffb59a #eef4ff'.split()
def space(w, h): d = np.zeros((h, w, 3), 'f4'); d[:] = hexc('#0a0618'); return d
def moon(d, y, c, r=3): d[int(y):int(y) + r] = np.array(c) * .9 + .1; d[int(y) + r:int(y) + r + 40] += (np.linspace(.22, 0, len(d[int(y) + r:int(y) + r + 40]))[:, None, None] * np.array(c))
def save(d, name): Image.fromarray((np.clip(d, 0, 1) * 255 + .5).astype('u1')).save(f'{SHEET}/{name}'); print('sheet', name)

def measure(T):
    """합성식 뒤의 값(번짐 제외): 네온관 평균색 · 흰 화소 비율, 네온을 뺀 몸 밝기, 몸에 드리운 빛."""
    from numpy import median as med
    for k, s in SPR.items():
        t = T[s['y']:s['y'] + s['h'], s['x']:s['x'] + s['w']]; n = t[..., 4]; al = t[..., 3]; g = t[..., :3].mean(-1); tube = n > .56; near = tube.copy()
        for _ in range(21): near = near | np.roll(near, 1, 0) | np.roll(near, -1, 0) | np.roll(near, 1, 1) | np.roll(near, -1, 1)
        body = (al > .98) & ~tube; edge = (al > .3) & (al < .95); q = np.clip((n - .8) / .2, 0, 1); core = (q * q * (3 - 2 * q))[..., None] * .9; r = []
        for c in (COL[0], COL[10], COL[11]): o = np.clip(t[..., :3] + np.array(hexc(c)) * t[..., 4:] * 1.5 + core, 0, 1)[tube]; r.append(f"{c} {(o.mean(0) * 255).astype(int).tolist()} 흰 {float((o.min(-1) > .92).mean()):.2f}")
        print(k, '| 관', *r, f"| 심(>.88) {float((n[tube] > .88).mean()):.2f} | 몸 중앙 {med(g[body]):.3f} 상위25% {np.percentile(g[body], 75):.3f} 최대99% {np.percentile(g[body], 99):.2f} 경계 {(g / np.maximum(al, .01))[edge].mean():.2f} | 드리움 관 7u 안 중앙 {med(n[body & near]):.2f} 평균 {n[body & near].mean():.2f} >.8 {(n[body] > .8).sum()}")
    b = [T[SPR[f'body{i}']['y']:SPR[f'body{i}']['y'] + 408, SPR[f'body{i}']['x']:SPR[f'body{i}']['x'] + 504, 3] > .5 for i in (0, 1)]; print('몸 실루엣 IoU', round(float((b[0] & b[1]).sum() / (b[0] | b[1]).sum()), 3))

def sheets():
    T = load(); RH = 440; d = space(1560, RH * 4)
    for r, c in enumerate((COL[0], COL[1], COL[2], COL[11])):
        y = RH * r + 385; moon(d, y + 8, hexc('#7a5cff'))
        for kd in (0, 1):
            x = 190 + 780 * kd; cannon(d, T, kd, x, y, 300, hexc(c), 62 if kd == 0 else 40); cannon(d, T, kd, x + 285, y, 96, hexc(c), 62); cannon(d, T, kd, x + 385, y, 36, hexc(c), 40); cannon(d, T, kd, x + 450, y, 36, hexc(c), 150)
    d = bloom(d)
    for r in range(4):                                                  # 36px 는 4배로 확대한 것도 붙인다
        for kd in (0, 1):
            x, y = 575 + 780 * kd, RH * r + 385; c = d[y - 42:y + 6, x - 26:x + 26]; b = c.repeat(4, 0).repeat(4, 1); d[RH * r + 60:RH * r + 60 + b.shape[0], x - 104:x - 104 + b.shape[1]] = b
    save(d, 'sheet_main.png')
    d = space(2100, 1560); c = [hexc(COL[6]), hexc(COL[5])]
    for kd in (0, 1):
        for i, a in enumerate((-14, 0, 30, 90, 150, 180, 194)): cannon(d, T, kd, 150 + 300 * i, 330 + 780 * kd, 220, c[kd], a)
        for i, t in enumerate((0, 90, 180, 270)): 
            q = math.radians(t); cannon(d, T, kd, 270 + 520 * i + 110 * math.sin(q), 560 + 780 * kd + 110 * math.cos(q), 230, c[kd], 50, t)
    save(bloom(d), 'sheet_turn.png')
    d = space(12 * 150, 380)
    for i, c in enumerate(COL):
        for kd in (0, 1): cannon(d, T, kd, 75 + 150 * i, 150 + 180 * kd, 96, hexc(c), 60)
    save(bloom(d), 'sheet_colors.png')
    A = Image.open(f'{DST}/cannonA.webp').convert('RGBA'); g = Image.new('RGBA', (W * 2 + 8, 660), (52, 50, 70, 255)); g.alpha_composite(A.crop((0, 0, W, 660)), (0, 0)); g.paste(Image.open(f'{DST}/cannonN.webp').crop((0, 0, W, 660)), (W + 8, 0)); q = ImageDraw.Draw(g)
    for ox in (0, W + 8):
        for s in SPR.values():
            q.rectangle((ox + s['x'], s['y'], ox + s['x'] + s['w'] - 1, s['y'] + s['h'] - 1), outline=(255, 210, 46, 255)); x, y = ox + s['x'] + s['ax'], s['y'] + s['ay']; q.line((x - 14, y, x + 14, y), fill=(255, 60, 100, 255)); q.line((x, y - 14, x, y + 14), fill=(255, 60, 100, 255))
    g.convert('RGB').save(f'{SHEET}/sheet_raw.png'); print('sheet sheet_raw.png')
    measure(T)
    # 포신 뿌리가 몸 밖으로 비치는지: 축에서 14u 안(뿌리 끝)이 몸 알파로 다 덮였는가
    for kd, R in ((0, 11), (1, 15.8)):
        s = SPR[f'body{kd}']; al = T[s['y']:s['y'] + s['h'], s['x']:s['x'] + s['w'], 3]; gy, gx = np.mgrid[0:s['h'], 0:s['w']]; m = np.hypot(gx - s['ax'], gy - s['ay'] + 52 * K) < R * K; print(f'뿌리 덮임 body{kd}: 반지름 {R}u 안 최소 알파', round(float(al[m].min()), 3))

if __name__ == '__main__':
    if '--sheets-only' not in sys.argv: bake()
    sheets()
