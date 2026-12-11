#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""은하 개척 — 인물 그림을 표정표(4×3)로 맞춰 게임에 넣는다.

    python scripts/frontier/cast_build.py                      # 표정표·큰 그림을 만들고 21-cast.js 의 ART 표를 갱신
    python scripts/frontier/cast_build.py --check              # 바뀔 것이 있으면 1 로 끝난다(파일은 안 건드림)
    python scripts/frontier/cast_build.py --report             # 재료 검사만: 빠진 표정·크기·배경·틀 맞춤·옷 색 (오류가 있으면 1)
    python scripts/frontier/cast_build.py --report --final     # 다 있는지까지 본다: 오류 0 · 표정 57/57 · 큰 그림 6/6 이어야 0
    python scripts/frontier/cast_build.py --sheet out.png [--guides]   # 인물별 12칸을 한 장에 모아 본다
    python scripts/frontier/cast_build.py --onion out.png      # 인물별로 표정을 전부 겹쳐 본다(어깨·머리가 또렷하면 정렬이 맞은 것)
    python scripts/frontier/cast_build.py --guide out.png [--hero]     # 그릴 때 밑에 까는 틀 그림을 만든다
    … --src <폴더>     재료 폴더를 바꾼다(작업 폴더를 넣기 전에 검사할 때). --report·--sheet·--onion·--guide 는 재료도 게임도 고치지 않는다.
    모르는 옵션·값이 없는 옵션은 아무것도 하지 않고 2 로 끝난다(오타가 '게임에 넣는 실행'으로 흘러가지 않게).

재료(scripts/frontier/cast_src/) — 규격은 docs/spacez_frontier/CAST_ART.md:
    <id>-<표정>.png     표정마다 한 장. 정사각 캔버스(1024 권장), 틀에 맞춘 흉상, 투명 배경      ← 기본
    <id>.png            표 한 장(4×3, 칸 정사각, 순서는 EXPR)                                    ← 대안
    <id>-hero.png       세로 3:4 상반신(선택) — 제목 화면·조종사 고르기에 크게 쓴다
    adjust.json         {"kai-wow": {"dx": -12, "dy": 8, "s": 1.02}} 칸별 미세 조정(1024 캔버스 기준 px, s 는 머리 중심 기준 배율)
    _astro/astro-<색>.png   헬멧 우주비행사(scripts/blender/frontier_astronaut.py) — 얼굴 그림이 없는 인물의 임시 그림
결과: public/assets/frontier/cast/<id>.webp (1536×1152, 칸 384) · <id>-hero.webp (큰 그림) + 21-cast.js 의 /*szf:cast*/ 표.

얼굴 그림은 **캔버스를 그대로 믿는다**(다시 맞추지 않는다) — 표정마다 머리 크기·위치가 같아야 칸을 바꿔 끼워도 튀지 않는다.
배경이 투명하지 않으면 위쪽 두 귀퉁이 색을 배경으로 보고 지운다(단색일 때만).
검정·남색·흰색·회색·옷 색 배경은 인물까지 지우므로 --report 가 오류로 잡는다(key_problem).
"""
import hashlib
import io
import json
import re
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / 'scripts' / 'frontier' / 'cast_src'
OUT = ROOT / 'public' / 'assets' / 'frontier' / 'cast'
JS = ROOT / 'scripts' / 'frontier' / 'src' / '21-cast.js'
CELL = 384
HERO = 768
EXPR = ['smile', 'happy', 'wow', 'cheer', 'shock', 'hooray', 'grin', 'oops', 'worry', 'cry', 'salute', 'wince']
# 없는 표정을 무엇으로 채우나(앞에서부터 찾는다). 끝까지 없으면 smile, 그것도 없으면 아무거나.
FALL = {
    'happy': ['grin', 'cheer'], 'wow': ['happy', 'cheer', 'grin'], 'cheer': ['hooray', 'happy', 'grin'],
    'shock': ['wow', 'worry', 'oops'], 'hooray': ['cheer', 'happy', 'grin'], 'grin': ['happy'],
    'oops': ['wince', 'worry'], 'worry': ['oops', 'wince'], 'cry': ['wince', 'worry', 'oops'],
    'salute': [], 'wince': ['oops', 'worry', 'cry'], 'smile': [],
}
# 인물 id → 얼굴 그림이 없을 때 쓸 헬멧 우주비행사
ASTRO = {
    'kai': 'pilot-a', 'sena': 'pilot-b', 'bora': 'control', 'theo': 'colony',
    'neri': 'commons', 'kesi': 'league', 'haru': 'assembly', 'ode': 'choir',
    'a-commons': 'commons', 'a-league': 'league', 'a-assembly': 'assembly', 'a-choir': 'choir', 'a-guest': 'guest',
}
# 게임이 실제로 쓰는 표정(주문서 §1). 그 밖의 표정은 있으면 쓰고 없으면 FALL 로 채운다.
V6 = ['smile', 'grin', 'wince', 'cheer', 'worry', 'salute']      # 연합 대표 — 소속 고르기·공성전의 얼굴
REQ = {
    'kai': EXPR, 'sena': EXPR,
    'bora': ['smile', 'happy', 'wow', 'worry', 'salute'], 'theo': ['smile', 'happy', 'cheer', 'oops'],
    'neri': V6, 'kesi': V6, 'haru': V6, 'ode': V6,
    'a-commons': ['smile'], 'a-league': ['smile'], 'a-assembly': ['smile'], 'a-choir': ['smile'], 'a-guest': ['smile'],
}
# 옷의 고정 색(표정이 바뀌어도 그대로여야 한다) — --report 가 색이 흘렀는지 본다
ACCENT = {
    'kai': '#4DA3FF', 'sena': '#38E8C8', 'bora': '#B48CFF', 'theo': '#FFC24D',
    'neri': '#4DA3FF', 'kesi': '#FF9A3C', 'haru': '#7BE08A', 'ode': '#E070C0',
    'a-commons': '#4DA3FF', 'a-league': '#FF9A3C', 'a-assembly': '#7BE08A', 'a-choir': '#E070C0',
}
# 흉상 틀(캔버스 높이 비율): 머리 꼭대기 · 눈 · 턱 · 가로 가운데
G_TOP, G_EYE, G_CHIN, G_CX = 0.11, 0.37, 0.55, 0.50
HANDS = {'cheer', 'hooray', 'salute'}       # 손이 머리 높이로 올라오는 표정 — 머리 꼭대기 검사에서 뺀다
LOW = {'cry'}                               # 고개를 숙이는 표정
EXTS = ('.png', '.webp', '.jpg', '.jpeg')


def arg(name, default=None):
    if name in sys.argv:
        i = sys.argv.index(name)
        if i + 1 < len(sys.argv) and not sys.argv[i + 1].startswith('--'):
            return sys.argv[i + 1]
    return default


VALUE_OPTS = ('--src', '--out', '--js', '--sheet', '--onion', '--guide')
FLAG_OPTS = ('--check', '--report', '--final', '--hero', '--guides')
NAMED = ['kai', 'sena', 'bora', 'theo', 'neri', 'kesi', 'haru', 'ode']
HEROES = ['kai', 'sena', 'neri', 'kesi', 'haru', 'ode']       # 큰 그림(서 있는 반신)이 있어야 하는 인물
GH_TOP = 0.07                                                 # 큰 그림 틀: 머리 꼭대기


def console():
    """한국어 윈도 콘솔(cp949)에 없는 글자를 찍다가 죽지 않게 한다(검사 결과의 종료 코드가 거짓이 된다)."""
    for st in (sys.stdout, sys.stderr):
        try:
            st.reconfigure(errors='replace')
        except Exception:
            pass


def bad_args():
    """모르는 옵션 · 값이 없는 옵션 · 주인 없는 값. 철자가 틀린 옵션이 '옵션 없는 실행'(게임 자산을 다시 쓴다)으로 흘러가지 않게 한다."""
    bad, i, av = [], 1, sys.argv
    while i < len(av):
        a = av[i]
        if a in VALUE_OPTS:
            if i + 1 >= len(av) or av[i + 1].startswith('--'):
                bad.append(a + '(값이 없다)')
            else:
                i += 1
        elif a not in FLAG_OPTS:
            bad.append(a)
        i += 1
    return bad


def save_to(im, path):
    q = Path(path).resolve()
    q.parent.mkdir(parents=True, exist_ok=True)
    im.save(q)
    return q


def find(stem):
    for e in EXTS:
        p = SRC / (stem + e)
        if p.exists():
            return p
    return None


def to_rgba(im, info=None):
    """float RGBA(0..1). 투명 배경이 아니면 위쪽 두 귀퉁이 색을 배경으로 보고 지운다(가장자리와 이어진 배경색만 — 옷 속의 같은 색은 남긴다).
    info['bg'] = 'alpha'(원래 투명) | 'flat'(단색을 지움) | 'none'(배경을 못 지움)."""
    im = im.convert('RGBA')
    a = np.asarray(im).astype(np.float32) / 255.0
    info = info if info is not None else {}
    if a[..., 3].min() < 0.98:
        info['bg'] = 'alpha'
        return a
    h, w = a.shape[:2]
    k = max(2, min(h, w) // 60)
    # 아래 두 귀퉁이는 가슴이 덮는다 — 위 두 귀퉁이가 같은 색이면 그것이 배경이다
    top = np.concatenate([a[:k, :k, :3].reshape(-1, 3), a[:k, -k:, :3].reshape(-1, 3)])
    bg = np.median(top, 0)
    if np.abs(top - bg).max() > 0.16:
        info['bg'] = 'none'
        return a                                         # 귀퉁이 색이 제각각 = 단색 배경이 아니다 → 그대로 둔다
    info['bg'] = 'flat'
    info['key'] = '#%02X%02X%02X' % tuple(int(round(float(c) * 255)) for c in bg)
    info['rgb'] = tuple(float(c) for c in bg)
    dist = np.sqrt(((a[..., :3] - bg) ** 2).sum(-1))
    near = dist < 0.20
    lab, _ = ndi.label(near)
    edge = np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))
    bgmask = np.isin(lab, edge[edge > 0])
    soft = np.clip((dist - 0.06) / 0.16, 0, 1)           # 배경색에 가까울수록 투명
    alpha = np.where(ndi.binary_dilation(bgmask, iterations=2), np.where(bgmask, soft * 0.0, soft), 1.0)
    alpha = ndi.gaussian_filter(alpha.astype(np.float32), 0.6)
    alpha = np.clip((alpha - 0.22) / 0.78, 0, 1)         # 가장자리를 한 겹 깎는다 — 배경색 테가 남지 않게
    al = np.clip(alpha, 1e-3, 1)[..., None]
    a[..., :3] = np.clip((a[..., :3] - (1 - al) * bg) / al, 0, 1)      # 가장자리에 밴 배경색을 걷어 낸다
    a[..., 3] = np.clip(alpha, 0, 1)
    return a


def to_pil(a):
    """float RGBA(직선 알파) → 미리 곱한 PIL 이미지(줄일 때 가장자리에 어두운 테가 안 생기게)."""
    pm = a.copy()
    pm[..., :3] *= pm[..., 3:4]
    return Image.fromarray(np.clip(pm * 255 + 0.5, 0, 255).astype(np.uint8))


def from_pil(im):
    out = np.asarray(im).astype(np.float32) / 255.0
    al = np.clip(out[..., 3:4], 1e-4, 1)
    out[..., :3] = np.clip(out[..., :3] / al, 0, 1)
    return out


def place(a, adj=None, size=CELL):
    """얼굴 그림: 정사각 캔버스를 그대로 믿고 size 칸으로 줄인다. adj = {dx, dy, s} — 1024 캔버스 기준 px, s 는 머리 중심(50%, 33%) 기준 배율."""
    h, w = a.shape[:2]
    im = to_pil(a)
    if adj:
        s = float(adj.get('s', 1) or 1)
        tx, ty = float(adj.get('dx', 0)) * w / 1024.0, float(adj.get('dy', 0)) * h / 1024.0
        px, py = 0.5 * w, 0.33 * h
        # 앞으로: X = (x - px)·s + px + tx  →  PIL 은 역변환 계수를 받는다
        im = im.transform((w, h), Image.AFFINE, (1 / s, 0, px - (px + tx) / s, 0, 1 / s, py - (py + ty) / s), resample=Image.BICUBIC)
    return from_pil(im.resize((size, size), Image.LANCZOS))


def fit(a, box, size=CELL):
    """헬멧 우주비행사: box(테두리, 비율)가 칸에 꽉 차게, 아래를 맞춰 넣는다."""
    h, w = a.shape[:2]
    x0, y0, x1, y1 = box[0] * w, box[1] * h, box[2] * w, box[3] * h
    bw, bh = max(x1 - x0, 1), max(y1 - y0, 1)
    s = min(size * 0.98 / bw, size * 0.98 / bh)
    im = to_pil(a).resize((max(1, round(w * s)), max(1, round(h * s))), Image.LANCZOS)
    cell = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    cell.paste(im, (round(size / 2 - (x0 + x1) / 2 * s), round(size - y1 * s)))    # 아래 맞춤(가슴이 칸 바닥에 닿게)
    return from_pil(cell)


def bbox(a):
    h, w = a.shape[:2]
    ys, xs = np.where(a[..., 3] > 0.04)
    if not len(xs):
        return [0, 0, 1, 1]
    return [xs.min() / w, ys.min() / h, (xs.max() + 1) / w, (ys.max() + 1) / h]


def squareish(a, tol=0.03):
    h, w = a.shape[:2]
    return abs(w - h) <= tol * max(w, h)


def load_cells(cid, notes=None):
    """{표정: RGBA 배열} — 표 한 장을 12칸으로 자르고, 표정별 파일이 있으면 그것이 이긴다. notes: {표정: 검사 정보}"""
    cells = {}
    notes = notes if notes is not None else {}
    sheet = find(cid)
    if sheet:
        info = {'file': sheet.name, 'from': 'sheet'}
        a = to_rgba(Image.open(sheet), info)
        h, w = a.shape[:2]
        for i, e in enumerate(EXPR):
            c, r = i % 4, i // 4
            cells[e] = a[round(r * h / 3):round((r + 1) * h / 3), round(c * w / 4):round((c + 1) * w / 4)]
            notes[e] = dict(info, size=(w // 4, h // 3))
    for e in EXPR:
        p = find(cid + '-' + e)
        if p:
            info = {'file': p.name, 'from': 'single'}
            a = to_rgba(Image.open(p), info)
            info['size'] = (a.shape[1], a.shape[0])
            notes[e] = info
            cells[e] = a
    for e in list(cells):
        v = cells[e]
        if v[..., 3].max() <= 0.05:
            if notes[e]['from'] == 'sheet':
                del notes[e]                              # 표의 빈 칸은 '없는 표정'이다
            else:
                notes[e]['skip'] = '빈 그림'
            del cells[e]
        elif notes[e].get('bg') == 'none':
            notes[e]['skip'] = '배경이 단색·투명이 아니다(위쪽 귀퉁이 색이 제각각)'
            del cells[e]
        elif not squareish(v):
            notes[e]['skip'] = '정사각형이 아니다 %dx%d' % (v.shape[1], v.shape[0])
            del cells[e]
    return cells


def adjust_table():
    p = SRC / 'adjust.json'
    if not p.exists():
        return {}
    try:
        t = json.loads(p.read_text(encoding='utf-8'))
        return t if isinstance(t, dict) else {}
    except Exception as ex:                                # 깨진 조정표로 빌드를 멈추지 않는다
        print('adjust.json 을 읽지 못했다:', ex)
        return {}


def build_one(cid, adj=None):
    """{'sheet','hero','art','used','cells','notes'} 또는 None. art: 1 = 얼굴 그림, 0 = 헬멧 우주비행사."""
    adj = adj or {}
    notes = {}
    cells = load_cells(cid, notes)
    sheet = np.zeros((CELL * 3, CELL * 4, 4), np.float32)
    used = {}
    if cells:
        any_expr = 'smile' if 'smile' in cells else next(iter(cells))
        small = {}
        for i, e in enumerate(EXPR):
            src = e if e in cells else next((f for f in FALL[e] if f in cells), any_expr)
            used[e] = src
            if src not in small:
                small[src] = place(cells[src], adj.get(cid + '-' + src))
            c, r = i % 4, i // 4
            sheet[r * CELL:(r + 1) * CELL, c * CELL:(c + 1) * CELL] = small[src]
        hero = None
        hp = find(cid + '-hero')
        if hp:
            info = {}
            a = to_rgba(Image.open(hp), info)
            if info.get('bg') != 'none':
                h, w = a.shape[:2]
                s = min(HERO / w, HERO * 4 / 3 / h)
                im = to_pil(a).resize((max(1, round(w * s)), max(1, round(h * s))), Image.LANCZOS)
                cv = Image.new('RGBA', (HERO, HERO * 4 // 3), (0, 0, 0, 0))
                cv.paste(im, ((HERO - im.width) // 2, HERO * 4 // 3 - im.height))  # 아래·가운데 맞춤
                hero = from_pil(cv)
        if hero is None:
            hero = place(cells[any_expr], adj.get(cid + '-' + any_expr), HERO)     # 큰 그림이 없으면 기본 표정을 크게
        return {'sheet': sheet, 'hero': hero, 'art': 1, 'used': used, 'cells': cells, 'notes': notes}
    v = ASTRO.get(cid)
    p = SRC / '_astro' / ('astro-%s.png' % v) if v else None
    if not p or not p.exists():
        return None
    a = to_rgba(Image.open(p))
    box = bbox(a)
    one = fit(a, box)
    for i, e in enumerate(EXPR):
        c, r = i % 4, i // 4
        sheet[r * CELL:(r + 1) * CELL, c * CELL:(c + 1) * CELL] = one
        used[e] = 'astro'
    return {'sheet': sheet, 'hero': fit(a, box, HERO), 'art': 0, 'used': used, 'cells': {}, 'notes': notes}


def webp_bytes(a, quality=86):
    im = Image.fromarray(np.clip(a * 255 + 0.5, 0, 255).astype(np.uint8))
    buf = io.BytesIO()
    im.save(buf, 'WEBP', quality=quality, method=6)
    return buf.getvalue()


# ───────── 검사 ─────────
def rgb_to_hsv(rgb):
    mx, mn = rgb.max(-1), rgb.min(-1)
    d = mx - mn
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    hue = np.zeros_like(mx)
    m = d > 1e-6
    rm = m & (mx == r)
    gm = m & (mx == g) & ~rm
    bm = m & ~rm & ~gm
    hue[rm] = ((g - b)[rm] / d[rm]) % 6
    hue[gm] = (b - r)[gm] / d[gm] + 2
    hue[bm] = (r - g)[bm] / d[bm] + 4
    return hue / 6.0, np.where(mx > 1e-6, d / np.maximum(mx, 1e-6), 0), mx


def accent_stats(a, hexcol):
    """(옷 색이 차지하는 넓이 비율, 그 색이 기준에서 벗어난 색상 각도°) — 색이 흘렀는지 본다."""
    t = np.array([int(hexcol[i:i + 2], 16) for i in (1, 3, 5)], np.float32) / 255.0
    th = float(rgb_to_hsv(t[None, None, :])[0][0, 0])
    hue, sat, val = rgb_to_hsv(a[..., :3])
    op = a[..., 3] > 0.5
    dh = np.abs(hue - th)
    dh = np.minimum(dh, 1 - dh)
    m = op & (sat > 0.28) & (val > 0.30) & (dh < 24 / 360.0)
    if not m.any() or not op.any():
        return 0.0, None
    ang = hue[m] * 2 * np.pi
    mean = (np.arctan2(np.sin(ang).mean(), np.cos(ang).mean()) / (2 * np.pi)) % 1.0
    off = (mean - th + 0.5) % 1.0 - 0.5
    return float(m.sum()) / float(op.sum()), off * 360.0


def measure(a):
    al = a[..., 3] > 0.5
    h, w = al.shape
    e = max(2, h // 200)
    rows = np.where(al[:, int(w * 0.30):int(w * 0.70)].any(1))[0]
    band = np.where(al[int(h * 0.05):int(h * 0.50)])[1]
    return {
        'top': rows.min() / h if len(rows) else None,
        'cx': band.mean() / w if len(band) else None,
        'bottom': float(al[-e:].any(0).mean()),
        'side': bool(al[:int(h * 0.6), :e].any() or al[:int(h * 0.6), -e:].any()),
        'topcut': bool(al[:e].any()),
        'cover': float(al.mean()),
    }


def key_problem(info, cid):
    """단색 배경을 지울 때 인물까지 지워질 색인가 — 문제 설명 또는 None.
    지우는 방식이 '가장자리와 이어진 배경색'이라, 검정·남색·흰색·회색 바탕은 검은 머리나 흰 옷을 함께 지운다."""
    if info.get('bg') != 'flat' or 'rgb' not in info:
        return None
    r, g, b = info['rgb']
    mx, mn = max(r, g, b), min(r, g, b)
    sat = (mx - mn) / mx if mx > 1e-6 else 0.0
    tail = ' - 투명으로 내보낸다. 안 되면 그 인물에 없는 순색(마젠타 #FF00FF 나 초록 #00FF00)'
    if mx < 0.25 or sat < 0.5:
        return '단색 배경 %s 은 머리·옷과 같은 계열이라 인물까지 지워진다%s' % (info.get('key', ''), tail)
    if cid in ACCENT:
        t = np.array([int(ACCENT[cid][i:i + 2], 16) for i in (1, 3, 5)], np.float32) / 255.0
        hk = float(rgb_to_hsv(np.array([[[r, g, b]]], np.float32))[0][0, 0])
        ht = float(rgb_to_hsv(t[None, None, :])[0][0, 0])
        d = abs(hk - ht)
        if min(d, 1 - d) < 40 / 360.0:
            return '단색 배경 %s 이 옷 색 %s 과 가까워 옷까지 지워진다%s' % (info.get('key', ''), ACCENT[cid], tail)
    return None


def stray_files(ids):
    """재료 폴더에서 이름이 규격과 달라 읽히지 않는 그림, 대문자가 섞인 이름."""
    ok = set()
    for cid in ids:
        ok.add(cid)
        ok.add(cid + '-hero')
        ok.update(cid + '-' + e for e in EXPR)
    if not SRC.is_dir():
        return [], []
    pics = [q for q in SRC.iterdir() if q.is_file() and q.suffix.lower() in EXTS]
    return (sorted(q.name for q in pics if q.stem.lower() not in ok),
            sorted(q.name for q in pics if q.stem.lower() in ok and q.name != q.name.lower()))


def report(ids, adj, final=False):
    errs = warns = miss_e = miss_h = 0
    seen = set()
    stray, upper = stray_files(ids)
    if stray:
        print('참고  읽지 않은 파일(이름이 <id>-<표정>.png 가 아니다): ' + ' '.join(stray))
    if upper:
        warns += len(upper)
        print('경고  이름에 대문자가 있다(소문자로 바꾼다): ' + ' '.join(upper))
    for cid in ids:
        notes = {}
        cells = load_cells(cid, notes)
        req = REQ.get(cid, ['smile'])
        has_hero = find(cid + '-hero') is not None
        if not notes and not has_hero:
            print('%-10s 그림 없음 → 헬멧 우주비행사' % cid)
            if cid in NAMED:
                miss_e += len(req)
            if cid in HEROES:
                miss_h += 1
            continue
        miss = [e for e in req if e not in cells]
        if cid in NAMED:
            miss_e += len(miss)
        print('%-10s %d/%d%s' % (cid, len(req) - len(miss), len(req), ('  빠짐: ' + ' '.join(miss)) if miss else ''))
        if 'smile' not in cells:
            errs += 1
            print('  오류  %-14s 기준 표정이 없다 - smile 은 꼭 있어야 한다' % (cid + '-smile'))
        base = measure(cells['smile']) if 'smile' in cells else None
        base_acc = accent_stats(cells['smile'], ACCENT[cid]) if ('smile' in cells and cid in ACCENT) else None
        for e in EXPR:
            n = notes.get(e)
            if not n:
                continue
            tag = '%s-%s' % (cid, e)
            seen.add(tag)
            if n.get('skip'):
                errs += 1
                print('  오류  %-14s %s → 쓰지 않는다' % (tag, n['skip']))
                continue
            a = cells[e]
            w, h = n['size']
            msgs = []
            if min(w, h) < 512:
                msgs.append('오류 너무 작다 %dx%d (512 이상, 1024 권장)' % (w, h))
            elif min(w, h) < 1000 and n['from'] == 'single':
                msgs.append('경고 작다 %dx%d (1024 권장)' % (w, h))
            kp = key_problem(n, cid)
            if kp:
                msgs.append('오류 ' + kp)
            elif n.get('bg') == 'flat':
                msgs.append('참고 단색 배경 %s 을 지웠다(투명 PNG 가 더 깨끗하다)' % n.get('key', ''))
            # 자리 검사는 게임에 들어갈 모습(adjust 를 적용한 뒤)으로 잰다
            m = measure(place(a, adj[tag], 512) if tag in adj else a)
            if m['topcut']:
                msgs.append('오류 위 가장자리에서 잘렸다(머리·손)')
            if m['side']:
                msgs.append('경고 옆 가장자리에 닿는다')
            if m['bottom'] < 0.30:
                msgs.append('경고 가슴이 아래 가장자리에 닿지 않는다(%d%%) - 흉상이 떠 보인다' % round(m['bottom'] * 100))
            if not 0.18 <= m['cover'] <= 0.80:
                msgs.append('경고 그림이 캔버스의 %d%% (보통 30~60%%)' % round(m['cover'] * 100))
            if e not in HANDS and m['top'] is not None:
                lim = 0.08 if e in LOW else 0.04
                if abs(m['top'] - G_TOP) > lim:
                    msgs.append('경고 머리 꼭대기 %.1f%% (틀 %d%% ±%d)' % (m['top'] * 100, G_TOP * 100, lim * 100))
                if base and base['top'] is not None and e != 'smile' and e not in LOW and abs(m['top'] - base['top']) > 0.03:
                    msgs.append('경고 smile 보다 머리가 %+.1f%% 어긋난다' % ((m['top'] - base['top']) * 100))
            if e not in HANDS and m['cx'] is not None and abs(m['cx'] - G_CX) > 0.06:
                msgs.append('경고 머리 가로 중심 %.1f%% (틀 50%% ±6)' % (m['cx'] * 100))
            if cid in ACCENT:
                frac, off = accent_stats(a, ACCENT[cid])
                if frac < 0.006:
                    msgs.append('경고 옷 색 %s 이 거의 안 보인다(%.1f%%)' % (ACCENT[cid], frac * 100))
                elif off is not None and abs(off) > 14:
                    msgs.append('경고 옷 색이 %s 에서 %+d° 흘렀다' % (ACCENT[cid], round(off)))
                if base_acc and e != 'smile' and e not in HANDS and base_acc[0] > 0.006 and frac >= 0.006 \
                        and (frac < base_acc[0] / 2.5 or frac > base_acc[0] * 2.5):
                    msgs.append('경고 옷 색 넓이가 smile 과 다르다(%.1f%% ↔ %.1f%%) - 옷이 바뀌었는지 볼 것' % (frac * 100, base_acc[0] * 100))
            if tag in adj:
                msgs.append('참고 adjust %s 를 적용한 자리로 쟀다' % json.dumps(adj[tag]))
            errs += sum(1 for t in msgs if t.startswith('오류'))
            warns += sum(1 for t in msgs if t.startswith('경고'))
            for t in msgs:
                print('  %s  %-14s %s' % (t[:2], tag, t[3:]))
        hp = find(cid + '-hero')
        tag = cid + '-hero'
        if hp:
            info = {}
            a = to_rgba(Image.open(hp), info)
            h, w = a.shape[:2]
            msgs = []
            if info.get('bg') == 'none':
                msgs.append('오류 배경이 단색·투명이 아니다 → 쓰지 않는다')
            else:
                kp = key_problem(info, cid)
                if kp:
                    msgs.append('오류 ' + kp)
                al = a[..., 3] > 0.5
                k = max(2, h // 200)
                if al[:k].any():
                    msgs.append('오류 위 가장자리에서 잘렸다(머리·손)')
                rows = np.where(al[:, int(w * 0.30):int(w * 0.70)].any(1))[0]
                if len(rows) and abs(rows.min() / h - GH_TOP) > 0.04:
                    msgs.append('경고 머리 꼭대기 %.1f%% (큰 그림 틀 %d%% ±4)' % (rows.min() / h * 100, GH_TOP * 100))
                band = np.where(al[int(h * 0.05):int(h * 0.26)])[1]
                if len(band) and abs(band.mean() / w - G_CX) > 0.06:
                    msgs.append('경고 머리 가로 중심 %.1f%% (틀 50%% ±6)' % (band.mean() / w * 100))
                if float(al[-k:].any(0).mean()) < 0.15:
                    msgs.append('경고 몸이 아래 가장자리에 닿지 않는다 - 허리에서 잘린 반신이어야 한다')
            if not 0.70 <= w / h <= 0.80:
                msgs.append('경고 비율 %dx%d (세로 3:4 가 아니다 - 여백이 생긴다)' % (w, h))
            if h < 1200:
                msgs.append('참고 %dx%d (세로 1536 권장)' % (w, h))
            errs += sum(1 for t in msgs if t.startswith('오류'))
            warns += sum(1 for t in msgs if t.startswith('경고'))
            for t in msgs:
                print('  %s  %-14s %s' % (t[:2], tag, t[3:]))
        elif cid in HEROES:
            miss_h += 1
            print('  빠짐  %-14s 큰 그림이 없다(지금은 smile 을 크게 뽑아 대신 쓴다)' % tag)
    for k in adj:
        if k not in seen:
            print('참고  adjust.json 의 "%s" 에 해당하는 그림이 없다(키 = 파일 이름에서 .png 를 뺀 것)' % k)
    tot_e = sum(len(REQ[c]) for c in NAMED)
    print('- 오류 %d · 경고 %d · 표정 %d/%d · 큰 그림 %d/%d' % (errs, warns, tot_e - miss_e, tot_e, len(HEROES) - miss_h, len(HEROES)))
    done = not errs and not miss_e and not miss_h
    if final:
        print('- 완성 조건(오류 0 · 표정 %d/%d · 큰 그림 %d/%d): %s' % (tot_e, tot_e, len(HEROES), len(HEROES), '충족' if done else '아직 아니다'))
        return 0 if done else 1
    return 1 if errs else 0


def draw_guides(d, x, y, s, col=(120, 255, 220, 150)):
    for f in (G_TOP, G_EYE, G_CHIN):
        d.line([(x, y + f * s), (x + s, y + f * s)], fill=col, width=1)
    d.line([(x + G_CX * s, y), (x + G_CX * s, y + s)], fill=col, width=1)


def guide_image(hero=False):
    """그릴 때 밑에 까는 틀. 흉상 1024×1024, 큰 그림 1152×1536."""
    if hero:
        W, H = 1152, 1536
        top, eye, chin, sh = 0.07, 0.165, 0.25, 0.33
    else:
        W = H = 1024
        top, eye, chin, sh = G_TOP, G_EYE, G_CHIN, 0.72
    im = Image.new('RGBA', (W, H), (16, 22, 44, 255))
    d = ImageDraw.Draw(im)
    hw = (chin - top) * H * 0.40                          # 머리 반폭
    d.ellipse([W / 2 - hw, top * H, W / 2 + hw, chin * H], outline=(120, 255, 220, 255), width=3)
    for f, name in ((top, 'hair top %d%%' % round(top * 100)), (eye, 'eyes %d%%' % round(eye * 100)), (chin, 'chin %d%%' % round(chin * 100))):
        d.line([(0, f * H), (W, f * H)], fill=(120, 255, 220, 200), width=2)
        d.text((12, f * H + 6), name, fill=(200, 255, 240, 255))
    d.line([(W / 2, 0), (W / 2, H)], fill=(120, 255, 220, 120), width=1)
    # 어깨선과 몸통(아래 가장자리까지 내려간다)
    sw = W * (0.40 if not hero else 0.34)
    nk = hw * 0.45
    for sg in (-1, 1):
        d.line([(W / 2 + sg * sw, sh * H), (W / 2 + sg * nk, (chin + 0.04) * H)], fill=(255, 200, 120, 220), width=3)
        d.line([(W / 2 + sg * sw, sh * H), (W / 2 + sg * sw, H)], fill=(255, 200, 120, 220), width=3)
    d.text((12, sh * H + 6), 'shoulders %d%% - body runs off the bottom edge' % round(sh * 100), fill=(255, 220, 170, 255))
    m = round(W * 0.03)
    d.line([(m, H), (m, m), (W - m, m), (W - m, H)], fill=(255, 120, 160, 200), width=2)
    d.text((m + 8, m + 6), 'keep hair and hands inside this line (top and sides)', fill=(255, 170, 200, 255))
    return im


def contact_sheet(built, guides):
    n = len(built)
    S = CELL // 2
    W, H = S * 4, S * 3
    cols = min(n, 2)
    pad, cap = 12, 22
    im = Image.new('RGBA', (pad + (W + pad) * cols, pad + (H + cap + pad) * ((n + cols - 1) // cols)), (10, 14, 34, 255))
    d = ImageDraw.Draw(im)
    for i, (cid, b) in enumerate(built.items()):
        x0, y0 = pad + (i % cols) * (W + pad), pad + (i // cols) * (H + cap + pad)
        d.text((x0, y0 + 4), '%s  %s' % (cid, 'face art' if b['art'] else 'helmet (placeholder)'), fill=(235, 240, 255, 255))
        sm = Image.fromarray(np.clip(b['sheet'] * 255 + 0.5, 0, 255).astype(np.uint8)).resize((W, H), Image.LANCZOS)
        im.alpha_composite(sm, (x0, y0 + cap))
        for k, e in enumerate(EXPR):
            cx, cy = x0 + (k % 4) * S, y0 + cap + (k // 4) * S
            src = b['used'].get(e, e)
            own = (src == e)
            need = e in REQ.get(cid, EXPR)                   # 그 인물에게 필요한 표정인가 — 필요한데 비었을 때만 빨강
            line = (60, 72, 110, 255) if own else ((220, 70, 70, 255) if need else (40, 48, 76, 255))
            d.rectangle([cx, cy, cx + S - 1, cy + S - 1], outline=line, width=1 if (own or not need) else 2)
            if b['art']:
                ink = (200, 230, 255, 255) if own else ((255, 130, 130, 255) if need else (105, 115, 145, 255))
                d.text((cx + 4, cy + 3), e if own else ('MISSING %s <- %s' if need else '%s <- %s') % (e, src), fill=ink)
                if guides:
                    draw_guides(d, cx, cy, S)
    return im.convert('RGB')


def onion(built):
    S = 512
    faces = {k: b for k, b in built.items() if b['art']}
    if not faces:
        return None
    im = Image.new('RGBA', (S * len(faces), S + 24), (10, 14, 34, 255))
    d = ImageDraw.Draw(im)
    for i, (cid, b) in enumerate(faces.items()):
        srcs = sorted(set(b['used'].values()))
        acc = np.zeros((S, S, 4), np.float32)
        for e in srcs:
            k = EXPR.index(e)
            c = b['sheet'][(k // 4) * CELL:(k // 4 + 1) * CELL, (k % 4) * CELL:(k % 4 + 1) * CELL]
            acc += np.asarray(to_pil(c).resize((S, S), Image.LANCZOS)).astype(np.float32) / 255.0
        acc /= max(len(srcs), 1)
        im.alpha_composite(Image.fromarray(np.clip(acc * 255 + 0.5, 0, 255).astype(np.uint8)), (i * S, 24))
        draw_guides(d, i * S, 24, S)
        d.text((i * S + 6, 5), '%s  x%d expressions overlaid' % (cid, len(srcs)), fill=(235, 240, 255, 255))
    return im.convert('RGB')


def main():
    global SRC, OUT, JS
    console()
    bad = bad_args()
    if bad:
        print('모르는 옵션이나 값: ' + ' '.join(bad) + '\n쓸 수 있는 것: ' + ' '.join(VALUE_OPTS + FLAG_OPTS) + '\n아무것도 하지 않았다.')
        return 2
    if arg('--src'):
        SRC = Path(arg('--src')).resolve()
        if not SRC.is_dir():
            print('--src 폴더가 없다: %s (저장소 루트에서 실행했는지 볼 것)' % SRC)
            return 2
    if arg('--out'):
        OUT = Path(arg('--out')).resolve()
    if arg('--js'):
        JS = Path(arg('--js')).resolve()
    if '--guide' in sys.argv:
        out = save_to(guide_image('--hero' in sys.argv), arg('--guide'))
        print('guide', out)
        return 0
    ids = list(ASTRO.keys())
    adj = adjust_table()
    if '--report' in sys.argv:
        return report(ids, adj, '--final' in sys.argv)

    built = {}
    for cid in ids:
        b = build_one(cid, adj)
        if b:
            built[cid] = b
    if '--sheet' in sys.argv or '--onion' in sys.argv:
        if not built:
            print('그림이 하나도 없다')
            return 0
        if '--sheet' in sys.argv:
            print('sheet', save_to(contact_sheet(built, '--guides' in sys.argv), arg('--sheet')), ' '.join('%s(art=%d)' % (k, b['art']) for k, b in built.items()))
        if '--onion' in sys.argv:
            im = onion(built)
            if im is None:
                print('얼굴 그림이 아직 없다')
            else:
                print('onion', save_to(im, arg('--onion')))
        return 0

    if arg('--src') and not (arg('--out') and arg('--js')):
        # 다른 폴더의 그림으로 게임 자산을 덮어쓰는 사고를 막는다(게임에 넣는 길은 cast_src + 인자 없는 실행 하나뿐).
        print('--src 로 다른 폴더를 볼 때는 --report · --sheet · --onion 만 쓴다.\n'
              '게임에 넣으려면 그림을 scripts/frontier/cast_src/ 에 두고 인자 없이 돌린다(시험 빌드는 --out 과 --js 를 함께 준다).')
        return 2

    table, files = {}, {}
    for cid, b in built.items():
        sheet = webp_bytes(b['sheet'])
        hero = webp_bytes(b['hero'], 88)
        files[cid + '.webp'] = sheet
        files[cid + '-hero.webp'] = hero
        table[cid] = {'v': hashlib.sha1(sheet).hexdigest()[:6], 'art': b['art'],
                      'h': [hashlib.sha1(hero).hexdigest()[:6], int(b['hero'].shape[1]), int(b['hero'].shape[0])]}

    js = JS.read_bytes().decode('utf-8')
    m = re.search(r'/\*szf:cast:start\*/.*?/\*szf:cast:end\*/', js, re.S)
    if not m:
        raise SystemExit('21-cast.js 에 /*szf:cast:start*/ … /*szf:cast:end*/ 울타리가 없다')
    block = '/*szf:cast:start*/' + json.dumps(table, ensure_ascii=True, separators=(',', ':'), sort_keys=True) + '/*szf:cast:end*/'
    new_js = js[:m.start()] + block + js[m.end():]

    changed = [OUT / name for name, data in files.items() if not (OUT / name).exists() or (OUT / name).read_bytes() != data]
    stale = [p for p in OUT.glob('*.webp') if p.name not in files] if OUT.exists() else []
    if new_js != js:
        changed.append(JS)
    if '--check' in sys.argv:
        for p in changed + stale:
            print('바뀔 것:', p)
        return 1 if (changed or stale) else 0
    OUT.mkdir(parents=True, exist_ok=True)
    for name, data in files.items():
        p = OUT / name
        if not p.exists() or p.read_bytes() != data:
            p.write_bytes(data)
    for p in stale:
        p.unlink()
    if new_js != js:
        JS.write_bytes(new_js.encode('utf-8'))
    faces = [k for k, v in table.items() if v['art']]
    print('인물 %d명 (얼굴 그림 %d: %s · 헬멧 %d) → %s' % (len(table), len(faces), ', '.join(faces) or '-', len(table) - len(faces), OUT))
    for cid, b in built.items():
        if b['art']:
            fb = ['%s<-%s' % (e, s) for e, s in b['used'].items() if e != s and e in REQ.get(cid, [])]
            if fb:
                print('  %s: 아직 없는 표정을 대신 채웠다 - %s' % (cid, ' '.join(fb)))
    if not table:
        print('  재료가 없다 - scripts/frontier/cast_src/ 에 그림을 넣거나 헬멧 우주비행사를 먼저 굽는다')
    return 0


if __name__ == '__main__':
    sys.exit(main())
