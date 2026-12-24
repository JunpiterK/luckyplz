#!/usr/bin/env python
"""시즌 1 그림: 원본(저장소 밖 luckyplz_art/mystery_s1/raw)을 게임용 webp 로 줄이고 art.json(파일·지문)을 쓴다.

    python scripts/mystery/season1/art_build.py            # 바뀐 원본만
    python scripts/mystery/season1/art_build.py --all      # 전부 다시
주소 뒤 ?v= 는 여기서 만든 내용 지문이다. 빌드 스탬프를 붙이지 말 것(배포마다 전부 다시 받게 된다).
"""
import hashlib
import json
import math
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
OUT = ROOT / 'public' / 'assets' / 'mystery' / 's1'
RAW = ROOT.parent / 'luckyplz_art' / 'mystery_s1' / 'raw'

BG = {  # id: (원본, 자를 상자 0~1 또는 None)
    'lobby': ('s1_lobbyB.jpg', None), 'curtain': ('s1_lobbyB_hare.jpg', None),
    'kitchen': ('s1_kitchen.jpg', None), 'victim': ('s1_victim.jpg', (0.055, 0.03, 0.945, 0.92)), 'roof': ('s1_roof.jpg', None),
    'sky': ('s1_moon2.jpg', None), 'hands': ('s1_hands4.png', None), 'court': ('s1_tribunal.jpg', None), 'terrace': ('s1_terrace.jpg', None),
    'city': ('s1_city.jpg', None), 'slump': ('s1_cgcab.jpg', None), 'cover': ('s1_cover.jpg', None), 'lever': ('s1_lever2.jpg', None),
    'vault': ('s1_vault.jpg', None), 'stars': ('s1_stars3.png', None), 'key': ('s1_key1.jpg', None), 'case': ('s1_case.jpg', None),
    'book': ('s1_book.jpg', None),
}
CH = {'bom': ('s1_bomB_%d.png', 6), 'jg': ('s1_jg_%d.png', 5), 'pi': ('s1_pi_%d.png', 5), 'ch': ('s1_ch_%d.png', 5), 'eh': ('s1_eh_%d.png', 6),
      'yeon': ('s1_yeon_%d.png', 4), 'cha': ('s1_cha_%d.png', 2), 'chef': ('s1_chef_%d.png', 4), 'ju': ('s1_ju_%d.png', 2)}
SWAP = {'s1_eh_4.png': 's1_eh_4b.jpg'}      # 왼손을 펴 쪽지를 보여 주는 그림(4화 '왼손 안')
PR = {'tray': 's1_p_tray.png', 'score': 's1_p_score.png', 'note': 's1_p_note.png', 'boast': 's1_p_sheet.png', 'page': 's1_p_page2.png',
      'chickenpic': 's1_p_chicken.png', 'fallen': 's1_p_fallen.png', 'perfect': 's1_p_perfect.png', 'card': 's1_p_card.png', 'loaf': 's1_p_loaf.png',
      'lever': 's1_p_lever.png', 'handle': 's1_p_handle.png', 'pendulum': 's1_p_pendulum.png', 'badge': 's1_p_badge.png'}
# 놀이 속에서 움직이는 물건: 그림 둘레를 바짝 오린다. id: (원본, 좌우 뒤집기, 돌릴 각도, 긴 쪽 px)
TIGHT = {'hatch': ('s1_p_hatch.png', False, 0, 640), 'hand': ('s1_p_hand.png', True, 0, 440), 'hand2': ('s1_p_hand2.png', False, 0, 420),
         'pencil': ('s1_p_pencil.png', False, -34.3, 440), 'env': ('s1_p_env.png', False, 0, 600), 'lantern': ('s1_p_lantern.png', False, 0, 300), 'candle': ('s1_p_candle.png', False, 0, 340)}


def key_out(im):
    """단색(초록/자홍) 바탕을 오려 투명하게 만든다. 가장자리에 묻은 바탕색도 뺀다.

    구글 쪽 그림 모델 가운데 투명 배경을 못 내는 것이 있어, 그때는 단색 바탕으로 받는다.
    먹선으로 닫힌 그림이라 '바탕색이 얼마나 남았는가' 하나로 투명도를 정해도 깨끗하다.
    """
    import numpy as np
    a = np.asarray(im.convert('RGB')).astype(np.float32)
    h, w = a.shape[:2]
    m = max(4, w // 90)
    edge = np.concatenate([a[:m].reshape(-1, 3), a[: h // 2, :m].reshape(-1, 3), a[: h // 2, -m:].reshape(-1, 3)])
    k = np.median(edge, axis=0)
    green = k[1] > max(k[0], k[2]) + 80
    magenta = min(k[0], k[2]) > k[1] + 80
    if not (green or magenta):
        return im.convert('RGBA')
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    ex = g - np.maximum(r, b) if green else np.minimum(r, b) - g
    full = float(k[1] - max(k[0], k[2])) if green else float(min(k[0], k[2]) - k[1])
    t = np.clip((ex - full * 0.10) / (full * 0.80), 0, 1)   # 1 = 바탕
    al = 1 - t
    c = (a - t[..., None] * k) / np.maximum(al, 0.04)[..., None]
    c = np.clip(c, 0, 255)
    # 남은 물듦: 바탕색 쪽으로 튀는 만큼 깎는다(가장자리 6px 안쪽만 — 그림 속 초록은 건드리지 않는다)
    from scipy.ndimage import binary_dilation
    near = binary_dilation(t > 0.02, iterations=max(3, w // 300))
    if green:
        R, B = c[..., 0], c[..., 2]
        lim = np.where(R > B, 0.80 * R + 0.20 * B + 2, np.maximum(R, B) + 4)   # 등불 테두리가 연두로 보이지 않게
        c[..., 1] = np.where(near, np.minimum(c[..., 1], lim), c[..., 1])
    else:
        lim = c[..., 1] + 10
        over = np.minimum(c[..., 0], c[..., 2]) > lim
        c[..., 0] = np.where(near & over, np.minimum(c[..., 0], np.maximum(lim, c[..., 0] - (np.minimum(c[..., 0], c[..., 2]) - lim))), c[..., 0])
        c[..., 2] = np.where(near & over, np.minimum(c[..., 2], lim), c[..., 2])
    al = np.where(al < 0.06, 0, al)
    out = np.dstack([c, al * 255]).round().astype(np.uint8)
    return Image.fromarray(out)


def down(im, wh):
    """투명도를 곱한 채 줄인다 — 그냥 줄이면 투명한 자리의 색이 가장자리로 번진다."""
    import numpy as np
    a = np.asarray(im.convert('RGBA')).astype(np.float32)
    al = a[..., 3:4] / 255.0
    pre = np.dstack([a[..., :3] * al, a[..., 3:4]])
    ch = [np.asarray(Image.fromarray(pre[..., i]).resize(wh, Image.LANCZOS)) for i in range(4)]
    A = np.clip(ch[3], 0, 255)
    rgb = [np.clip(ch[i] / np.maximum(A / 255.0, 1e-3), 0, 255) for i in range(3)]
    rgb = [np.where(A < 1, 0, x) for x in rgb]
    return Image.fromarray(np.dstack(rgb + [A]).round().astype(np.uint8))


def cut(im):
    return im.convert('RGBA') if 'A' in im.getbands() else key_out(im)


def clean(im):
    """거의 안 보이는 얼룩(알파 < 10)을 지운다 — 어두운 바탕에서 흰 때로 보인다."""
    a = im.getchannel('A').point(lambda v: 0 if v < 10 else v)
    im.putalpha(a)
    return im


# 손목시계 여섯: 원본(1050×1400 로 줄였을 때의 좌표)에서 [가운데 x, y, 몸통 폭, 몸통 위, 몸통 아래, 쓸 윗줄 시작, 아랫줄 끝, 칸에서 몸통이 차지할 폭]
WATCH = [(223, 357, 130, 279, 436, 160, 683, 0.64), (526, 358, 130, 277, 438, 160, 684, 0.64), (828, 358, 124, 281, 437, 156, 687, 0.62),
         (221, 1037, 204, 913, 1161, 813, 1266, 0.70), (527, 1019, 94, 961, 1078, 850, 1348, 0.50), (828, 1036, 206, 918, 1151, 831, 1246, 0.70)]


def watch_sheet(im):
    """긴 가죽줄을 칸(1:2)에 맞게 세로로만 줄여 3×2 로 다시 놓는다. 판(둥근 몸통)은 그대로 둔다.
    meta.json 의 prop.watches.cells 에 넣을 값을 찍어 준다: [왼쪽, 위, 폭, 높이, 판 가운데 x, y, 판 반지름(칸 폭 기준)]"""
    C, H, k = 300, 600, im.width / 1050
    sheet, cells = Image.new('RGBA', (C * 3, H * 2), (0, 0, 0, 0)), []
    for i, (cx, cy, cw, t, b, st, sb, fr) in enumerate(WATCH):
        s = C * fr / cw                                       # 원본 1 → 칸 안 px
        half = C / 2 / s
        up, body, low = (t - st) * s, (b - t) * s, (sb - b) * s
        top, lo = min(up, 170), min(low, H - 6 - min(up, 170) - body, 236)
        y = 2
        for y0, y1, h in ((st, t, top), (t, b, body), (b, sb, lo)):
            part = im.crop((round((cx - half) * k), round(y0 * k), round((cx + half) * k), round(y1 * k))).resize((C, round(h)), Image.LANCZOS)
            sheet.alpha_composite(part, (C * (i % 3), H * (i // 3) + round(y)))
            y += round(h)
        cells.append([round(i % 3 / 3, 4), round(i // 3 / 2, 4), 0.3333, round((y + 4) / (H * 2), 4), 0.5, round((2 + top + (cy - t) * s) / (y + 4), 4)])
    print('시계 칸', json.dumps(cells))
    return sheet


# 화 고르기 카드의 작은 그림 여섯: (배경 id, 왼쪽, 위, 폭) — 5:3 으로 오린다. 범인·반전이 보이는 그림은 쓰지 않는다
EPS = [('cover', 0.0, 0.43, 0.72), ('s1_hands.jpg', 0.14, 0.34, 0.72), ('victim', 0.16, 0.42, 0.8), ('sky', 0.0, 0.27, 1.0), ('court', 0.0, 0.56, 1.0), ('lobby', 0.18, 0.295, 0.56)]


def hat(im):
    """셰프: 원본이 모자 꼭대기에서 잘려 있다. 윗단을 거울처럼 이어 둥글게 닫고, 비율이 그대로이게 옆도 넓힌다."""
    import numpy as np
    a = np.asarray(im.convert('RGB')).astype(np.float32)
    h, w = a.shape[:2]
    key = np.median(a[:40, :40].reshape(-1, 3), axis=0)
    on = np.where(np.abs(a[5] - key).sum(axis=1) > 150)[0]
    xa, xb = int(on[0]), int(on[-1])
    E, M = round(h * .052), round(h * .026)
    H2 = h + E + M
    W2 = round(w * H2 / h)
    dx = (W2 - w) // 2
    o = np.empty((H2, W2, 3), np.float32)
    o[:] = key
    o[E + M:, dx:dx + w] = a
    cx, hw = (xa + xb) / 2, (xb - xa) / 2
    for j in range(1, E + 1):
        wj = hw * (1 - (j / (E + 1)) ** 2.4) ** .5
        x0, x1 = int(math.ceil(cx - wj)), int(cx + wj)
        xs = np.arange(x0, x1 + 1)
        sx = np.clip(np.round(cx + (xs - cx) / wj * hw * .99), xa, xb).astype(int)
        o[E + M - j, xs + dx] = a[min(h - 1, 5 + int(j * .55)), sx] * (1 - .05 * j / E)
    out = Image.fromarray(np.clip(o, 0, 255).astype(np.uint8))
    g = ImageDraw.Draw(out)
    pts = [(dx + cx - hw * (1 - (j / (E + 1)) ** 2.4) ** .5, E + M - j) for j in range(0, E + 1)]
    pts += [(dx + 2 * cx - (x - dx), y) for x, y in reversed(pts)]
    g.line(pts, fill=(34, 28, 32), width=max(5, w // 230), joint='curve')
    return out


def keys(im):
    """피아니스트: 건반이 그림 왼쪽 끝에서 수직으로 잘려 판자처럼 보인다 → 아래쪽만 옆으로 스러지게."""
    import numpy as np
    a = np.asarray(im).astype(np.float32).copy()
    h, w = a.shape[:2]
    x = np.clip((np.arange(w) / w - .015) / .20, 0, 1)
    x = x * x * (3 - 2 * x)
    y = np.clip((np.arange(h) / h - .66) / .12, 0, 1)[:, None]
    a[..., 3] *= 1 - y * (1 - x[None, :])
    return Image.fromarray(a.round().astype(np.uint8))


MOON = {'sky': (.683, .393, .2585), 'roof': (.7444, .2379, .0466)}      # 그림 속 달: 가운데 x, y(높이 기준), 반지름(폭 기준)


def hair(im):
    """바텐더(ju)의 검은 머리를 밤색으로. 피아니스트와 얼굴·옷이 비슷해 작은 동그라미에서 같은 사람으로 보였다(12-24 처음 온 사람 시험).

    머리는 '어둡고 따뜻하지 않은 색'이 정수리에서 이어진 덩어리다. 얼굴·팔의 가는 먹선은 굵기로 걸러 그대로 둔다.
    """
    import numpy as np
    from scipy import ndimage as nd
    a = np.asarray(im.convert('RGBA')).astype(float)
    rgb = a[..., :3]
    lum = rgb @ np.array([.3, .59, .11])
    yy, xx = np.mgrid[0:lum.shape[0], 0:lum.shape[1]]
    m = (a[..., 3] > 40) & (lum < 150) & (rgb[..., 0] - rgb[..., 2] < 62) & (yy > 50) & (yy < 330) & (xx > 150) & (xx < 560)
    lab, _ = nd.label(nd.binary_closing(m))
    m = lab == lab[110, 380]
    m &= nd.binary_dilation(nd.binary_opening(m, iterations=4), iterations=15)
    k = nd.gaussian_filter(m.astype(float), 1.0)[..., None]
    x = [0, 14, 34, 60, 95, 140, 200, 255]
    c = [(16, 10, 12), (38, 18, 14), (90, 41, 22), (132, 64, 32), (172, 94, 50), (212, 142, 90), (244, 202, 150), (255, 236, 205)]
    n = np.stack([np.interp(lum, x, [q[i] for q in c]) for i in range(3)], -1)
    a[..., :3] = rgb * (1 - k) + n * k
    return Image.fromarray(a.clip(0, 255).astype('uint8'))


def phase(im, moon, lit=.875):
    """달을 보름 이틀 전의 볼록달로: 왼쪽 가장자리가 그늘진다(4화에서 별을 가리는 쪽이 이 그늘진 가장자리다).
    원본은 보름달이라 그대로 두면 한 분 사이에 달이 줄었다. 명암 경계는 타원(x = -(2·lit-1)·√(1-y²)), 폭은 번진 물감처럼 부드럽게."""
    import numpy as np
    a = np.asarray(im.convert('RGB')).astype(np.float32)
    h, w = a.shape[:2]
    cx, cy, r = moon[0] * w, moon[1] * h, moon[2] * w
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    u, v = (x + .5 - cx) / r, (y + .5 - cy) / r
    c, sn = math.cos(math.radians(-14)), math.sin(math.radians(-14))      # 달 축이 조금 기운다
    u, v = u * c + v * sn, -u * sn + v * c
    rr = np.sqrt(u * u + v * v)
    edge = -(2 * lit - 1) * np.sqrt(np.clip(1 - v * v, 0, 1))
    d = np.clip((u - edge + .16) / .40, 0, 1)                              # 0 = 그늘, 1 = 빛
    d = d * d * (3 - 2 * d)
    keep = .10 + .90 * d
    inside = np.clip((1.004 - rr) / .012, 0, 1)
    # 달무리: 그늘진 쪽 바깥의 빛도 함께 죽는다
    glow = np.clip((1.45 - rr) / .45, 0, 1) * (rr > 1) * np.clip((-u - .25) / .55, 0, 1)
    k = 1 - inside * (1 - keep) - (1 - inside) * glow * .55
    cool = np.array([14, 18, 40], np.float32)
    out = a * k[..., None] + cool * ((1 - k) * inside)[..., None] * .75
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))


def thumb_hands(o, cx, cy, r, sec):
    """작은 그림 속 빈 시계 판에 바늘. (cx, cy, r) = 픽셀"""
    k = 6
    n = int(r * 2 + 4)
    la = Image.new('RGBA', (n * k, n * k), (0, 0, 0, 0))
    g = ImageDraw.Draw(la)
    c = n * k / 2
    for i in range(12):
        a = math.radians(i * 30)
        q = .74 if i % 3 == 0 else .82
        g.line([(c + math.sin(a) * r * q * k, c - math.cos(a) * r * q * k), (c + math.sin(a) * r * .92 * k, c - math.cos(a) * r * .92 * k)], fill=(26, 28, 46, 230), width=int((1.8 if i % 3 == 0 else 1.0) * k))
    for deg, ln, wd in ((sec / 120 % 360, .50, 3.2), (sec / 10 % 360, .74, 2.2)):
        a = math.radians(deg)
        g.line([(c, c), (c + math.sin(a) * r * ln * k, c - math.cos(a) * r * ln * k)], fill=(26, 28, 46, 255), width=int(wd * k))
    g.ellipse([c - 2.6 * k, c - 2.6 * k, c + 2.6 * k, c + 2.6 * k], fill=(26, 28, 46, 255))
    la = la.resize((n, n), Image.LANCZOS)
    o.paste(la, (round(cx - n / 2), round(cy - n / 2)), la)


def ep_sheet():
    W, H = 300, 180
    o = Image.new('RGB', (W, H * len(EPS)))
    for i, (k, x, y, w) in enumerate(EPS):
        im = Image.open(RAW / (BG[k][0] if k in BG else k)).convert('RGB')      # 2화는 얼굴이 안 보이는 옛 그림(범인을 미리 보이지 않는다)
        im = phase(im, MOON[k]) if k in MOON else im
        box = BG[k][1] if k in BG else None
        if box:
            im = im.crop((int(im.width * box[0]), int(im.height * box[1]), int(im.width * box[2]), int(im.height * box[3])))
        pw = im.width * w
        o.paste(im.crop((round(im.width * x), round(im.height * y), round(im.width * x + pw), round(im.height * y + pw * H / W))).resize((W, H), Image.LANCZOS), (0, H * i))
        if k == 'lobby':        # 6화: 큰 시계 23:50
            thumb_hands(o, (.448 - x) / w * W, H * i + (.39 - y) * im.height / pw * W, .059 / w * W, 23 * 3600 + 50 * 60)
    return o


def put(im, name, q):
    p = OUT / name
    im.save(p, quality=q, alpha_quality=88, method=6)
    return p


def main():
    allf = '--all' in sys.argv
    OUT.mkdir(parents=True, exist_ok=True)
    art_f = HERE / 'art.json'
    old = json.loads(art_f.read_text(encoding='utf-8')) if art_f.exists() else {}
    art, miss, n, todo = {}, [], 0, []

    def job(*a):
        todo.append(a)

    def work(a):
        nonlocal n
        aid, src, out, fn = a
        s = RAW / SWAP.get(src, src)
        if not s.exists() and src.endswith('.png'):
            s = RAW / (src[:-4] + '.jpg')
        if not s.exists():
            miss.append(aid)
            return
        key = f'{s.stat().st_size}-{int(s.stat().st_mtime)}'
        dst = OUT / out
        if allf or not dst.exists() or old.get(aid, {}).get('s') != key:
            fn(Image.open(s), out)
            n += 1
        w, h = Image.open(dst).size
        art[aid] = {'f': out, 'v': hashlib.sha1(dst.read_bytes()).hexdigest()[:8], 'w': w, 'h': h, 's': key}

    def bg(box, k=''):
        def f(im, out):
            im = im.convert('RGB')
            if k in MOON:
                im = phase(im, MOON[k])
            if box:
                W, H = im.size
                im = im.crop((int(W * box[0]), int(H * box[1]), int(W * box[2]), int(H * box[3])))
            put(im.resize((936, 1664), Image.LANCZOS), out, 76)
        return f

    def spr(im, out):
        put(clean(down(cut(im), (768, 1024))), out, 80)

    def sprx(k, i=0):
        def f(im, out):
            if k == 'chef':
                im = hat(im)
            o = clean(down(cut(im), (768, 1024)))
            if k == 'cha':          # 반지 낀 손이 왼손이 되게 좌우를 뒤집는다(대본·손놀이가 모두 왼손)
                o = o.transpose(Image.FLIP_LEFT_RIGHT)
            if k == 'pi':
                o = keys(o)
            if k == 'ju':
                o = hair(o)
                if i == 1:          # 셰이커를 든 손이 왼손이 되게(3화의 단서). 둘째 장은 원래 왼손이다
                    o = o.transpose(Image.FLIP_LEFT_RIGHT)
            put(o, out, 80)
        return f

    def prop(im, out):
        put(clean(down(cut(im), (660, 880))), out, 80)

    for k, (src, box) in BG.items():
        job('bg_' + k, src, f'b-{k}.webp', bg(box, k))
    for k, (pat, cnt) in CH.items():
        for i in range(1, cnt + 1):
            job(f'c_{k}_{i}', pat % i, f'c-{k}-{i}.webp', sprx(k, i) if k in ('chef', 'cha', 'pi', 'ju') else spr)
    for k, src in PR.items():
        job('p_' + k, src, f'p-{k}.webp', prop)

    def tight(flip, deg, px):
        def f(im, out):
            im = clean(cut(im))
            if flip:
                im = im.transpose(Image.FLIP_LEFT_RIGHT)
            if deg:
                im = im.rotate(-deg, Image.BICUBIC, expand=True)
            x0, y0, x1, y1 = im.getchannel('A').point(lambda v: 255 if v > 40 else 0).getbbox()
            im = im.crop((max(0, x0 - 6), max(0, y0 - 6), min(im.width, x1 + 6), min(im.height, y1 + 6)))
            s = px / max(im.size)
            put(clean(down(im, (round(im.width * s), round(im.height * s)))), out, 82)
        return f
    for k, (src, flip, deg, px) in TIGHT.items():
        job('p_' + k, src, f'p-{k}.webp', tight(flip, deg, px))
    if (RAW / 's1_photo.png').exists() or (RAW / 's1_photo.jpg').exists():
        src = 's1_photo.png' if (RAW / 's1_photo.png').exists() else 's1_photo.jpg'
        def photo(im, out):      # 세로 그림 가운데 놓인 옛 사진 한 장(흰 테두리까지)만 오려 3:4 투명 바탕에 놓는다
            c = im.convert('RGBA').crop((0, 296, 1536, 2296)).resize((636, 828), Image.LANCZOS)
            o = Image.new('RGBA', (660, 880), (0, 0, 0, 0))
            o.paste(c, (12, 26))
            k = 4                # 사진 속 시계에도 바늘(10시 8분쯤) — 빈 판이면 덜 그린 그림처럼 보인다
            h = Image.new('RGBA', (90 * k, 100 * k), (0, 0, 0, 0))
            g = ImageDraw.Draw(h)
            for deg, ln, wd in ((304, 19, 4.4), (48, 29, 3.0)):
                a = math.radians(deg)
                g.line([(45 * k, 50 * k), ((45 + math.sin(a) * ln * .88) * k, (50 - math.cos(a) * ln) * k)], fill=(42, 32, 26, 255), width=int(wd * k))
            g.ellipse([(45 - 3) * k, (50 - 3) * k, (45 + 3) * k, (50 + 3) * k], fill=(42, 32, 26, 255))
            h = h.resize((90, 100), Image.LANCZOS)
            o.alpha_composite(h, (296 - 45, 347 - 50))
            put(o, out, 80)
        job('p_photo', src, 'p-photo.webp', photo)
    if (RAW / 's1_p_watches.png').exists() or (RAW / 's1_p_watches.jpg').exists():
        job('p_watches', 's1_p_watches.png', 'p-watches.webp', lambda im, out: put(clean(watch_sheet(cut(im))), out, 84))

        def watch0(im, out):     # 정각의 2만 원짜리를 크게(1화 '셋 가운데 맞는 시계'). 판 가운데 = (51, 85)/100×170, 반지름 36
            k = im.width / 1050
            put(clean(cut(im).crop((round(152.5 * k), round(237 * k), round(293.5 * k), round(477 * k))).resize((300, 510), Image.LANCZOS)), out, 86)
        job('p_watch0', 's1_p_watches.png', 'p-watch0.webp', watch0)
    with ThreadPoolExecutor(4) as ex:
        list(ex.map(work, todo))
    art = {a[0]: art[a[0]] for a in todo if a[0] in art}
    if allf or not (OUT / 'u-eps.webp').exists():
        put(ep_sheet(), 'u-eps.webp', 78)
    art['u_eps'] = {'f': 'u-eps.webp', 'v': hashlib.sha1((OUT / 'u-eps.webp').read_bytes()).hexdigest()[:8], 'w': 300, 'h': 1080, 's': ''}
    art_f.write_bytes((json.dumps(art, ensure_ascii=False, indent=1) + '\n').encode('utf-8'))
    tot = sum((OUT / a['f']).stat().st_size for a in art.values())
    print(f'그림 {len(art)}장({tot // 1024}KB), 새로 {n}장. 아직 없음 {len(miss)}: {" ".join(miss)}')


if __name__ == '__main__':
    main()
