# -*- coding: utf-8 -*-
"""
render_people.py - 사건 1 사람 그림 제작 진입점, 2차 (「잉크와 등불」, 2026-12-18)

    python render_people.py --list
    python render_people.py --group studio --only r31,r33        # 초상·스프라이트·공개 재연
    python render_people.py --group room   --only r25-r30,r98    # 그림자·윤곽·창가 사람
    python render_people.py --finalize [--only ...]              # raw(npy) -> webp + people.assets.json
    옵션: --geom <geom.json>  (없으면 staging/geom.json, 그것도 없으면 case01/geom.json)   --quality draft|final(무시)
          --out <폴더>        (기본 scripts/mystery/_staging/c01)   --preview  (webp·json 을 쓰지 않는다)

2차는 Blender 를 쓰지 않는다(1차 3D 인형은 마네킹처럼 읽혀 반려). figures.py 의 벡터 키트가 PIL 로 직접 그린다 ->
GPU 도 잠금(gpu_lock.sh)도 필요 없다. 한 장 1~5초. 명령줄은 1차와 같다.
r98(창가 사람)은 방 장면 그림이라 새로 굽지 않고, 있는 그림의 붉은 점만 지운다(원본은 scratch 에 보관).
"""
import os
import sys
import json
import math
import time
import hashlib
import io
import tempfile

ROOT = 'C:/code/python/luckyplz'
CASE = ROOT + '/scripts/mystery/case01'
STAGING = ROOT + '/scripts/mystery/_staging/c01'
LIVE_GEOM = CASE + '/geom.json'
WORK = (os.environ.get('MYS_WORK') or os.path.join(tempfile.gettempdir(), 'mys-work')).replace('\\', '/')      # 중간 산출물 폴더 — 환경변수 MYS_WORK 로 바꾼다(render.py 와 같은 값)
SCR = WORK + '/build2/people'
RAW = WORK + '/polish/people/raw'
R98_ORIG = SCR + '/r98_orig.webp'

for p in (CASE, ROOT + '/scripts/mystery/lookdev'):
    if p not in sys.path:
        sys.path.insert(0, p)

import numpy as np
import figures as FG
from PIL import Image, ImageDraw, ImageFilter

STUDIO_IDS = ['r01', 'r05'] + ['r%d' % i for i in range(31, 41)] + ['r99', 'r100', 'r101', 'r102']
ROOM_IDS = ['r22', 'r23', 'r25', 'r26', 'r27', 'r28', 'r29', 'r30', 'r98']
ALL_IDS = STUDIO_IDS + ROOM_IDS
PORTRAIT = {'r31': ('hale', 'calm'), 'r32': ('hale', 'caught'), 'r33': ('oscar', 'calm'), 'r34': ('oscar', 'caught'),
            'r35': ('hannah', 'calm'), 'r36': ('hannah', 'caught'), 'r37': ('maya', 'calm'), 'r38': ('maya', 'caught'),
            'r39': ('toby', 'child'), 'r40': ('finn', 'eager')}
SIL_ID = {'r27': 'hale', 'r28': 'oscar', 'r29': 'hannah', 'r30': 'maya'}
REVEAL = {'r99': 'hale', 'r100': 'oscar', 'r101': 'hannah', 'r102': 'maya'}


def parse_ids(spec, universe):
    if not spec:
        return list(universe)
    want = set()
    for part in spec.split(','):
        part = part.strip()
        if not part:
            continue
        if '-' in part:
            a, b = part.split('-')
            for i in universe:
                if int(a[1:]) <= int(i[1:]) <= int(b[1:]):
                    want.add(i)
        else:
            want.add(part)
    return [i for i in universe if i in want]


def args_of(argv):
    a = dict(quality='draft', only='', group='', geom='', out=STAGING, finalize=False, list=False, preview=False)
    i = 0
    while i < len(argv):
        k = argv[i]
        if k in ('--quality', '--only', '--group', '--geom', '--out'):
            a[k[2:]] = argv[i + 1]
            i += 2
        elif k in ('--finalize', '--list', '--preview'):
            a[k[2:]] = True
            i += 1
        else:
            i += 1
    return a


def pick_geom(a):
    if a['geom']:
        return a['geom']
    cand = a['out'] + '/geom.json'
    return cand if os.path.exists(cand) else LIVE_GEOM


def np_arr(im):
    return np.array(im.convert('RGBA'))


def _pil():
    return Image, ImageDraw, ImageFilter


C_INK = (20, 22, 39)
C_INDIGO = (37, 48, 90)
C_NAVY = (26, 32, 66)
C_STEEL = (94, 124, 138)
C_TEAL = (60, 92, 104)
C_PAPER = (241, 231, 208)
C_PAPER2 = (206, 196, 170)
C_OCHRE = (242, 180, 65)
C_VERM = (226, 69, 43)
C_SKY = (157, 180, 184)


def hex_rgb(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


class Pen:
    """4배 크기로 그려 줄이는 작은 펜. 좌표는 최종 해상도 기준."""
    def __init__(self, w, h, S=4):
        Image, ImageDraw, _ = _pil()
        self.S, self.w, self.h = S, w, h
        self.im = Image.new('RGBA', (w * S, h * S), (0, 0, 0, 0))
        self.d = ImageDraw.Draw(self.im)

    def P(self, pts):
        return [(x * self.S, y * self.S) for x, y in pts]

    def poly(self, pts, fill, ink=C_INK, lw=2.4, shade=None):
        self.d.polygon(self.P(pts), fill=fill + (255,))
        if shade:
            self.d.polygon(self.P(shade), fill=shade_col(fill) + (255,))
        if ink:
            self.d.line(self.P(list(pts) + [pts[0]]), fill=ink + (255,), width=int(lw * self.S), joint='curve')
            for x, y in pts:
                r = lw * self.S / 2
                self.d.ellipse([x * self.S - r, y * self.S - r, x * self.S + r, y * self.S + r], fill=ink + (255,))

    def ell(self, cx, cy, rx, ry, fill, ink=C_INK, lw=2.4):
        S = self.S
        b = [(cx - rx) * S, (cy - ry) * S, (cx + rx) * S, (cy + ry) * S]
        self.d.ellipse(b, fill=(fill + (255,)) if fill else None, outline=(ink + (255,)) if ink else None, width=int(lw * S))

    def rect(self, x0, y0, x1, y1, fill, ink=C_INK, lw=2.4, r=0):
        S = self.S
        b = [x0 * S, y0 * S, x1 * S, y1 * S]
        if r:
            self.d.rounded_rectangle(b, radius=r * S, fill=(fill + (255,)) if fill else None, outline=(ink + (255,)) if ink else None, width=int(lw * S))
        else:
            self.d.rectangle(b, fill=(fill + (255,)) if fill else None, outline=(ink + (255,)) if ink else None, width=int(lw * S))

    def line(self, pts, col, lw=2.4):
        S = self.S
        self.d.line(self.P(pts), fill=col + (255,), width=int(lw * S), joint='curve')
        r = lw * S / 2
        for x, y in (pts[0], pts[-1]):
            self.d.ellipse([x * S - r, y * S - r, x * S + r, y * S + r], fill=col + (255,))

    def arc(self, cx, cy, rx, ry, a0, a1, col, lw=2.4):
        S = self.S
        self.d.arc([(cx - rx) * S, (cy - ry) * S, (cx + rx) * S, (cy + ry) * S], a0, a1, fill=col + (255,), width=int(lw * S))

    def done(self):
        Image, _, _ = _pil()
        return self.im.resize((self.w, self.h), Image.LANCZOS)


def shade_col(c):
    return tuple(int(v * 0.62 + i * 0.38) for v, i in zip(c, C_INDIGO))


def _arr(im):
    return np.array(im)


def icon(name):
    p = Pen(64, 64)
    P_, I_, O_ = C_PAPER, C_INK, C_OCHRE
    if name == 'eye':
        p.poly([(6, 33), (18, 21), (46, 21), (58, 33), (46, 45), (18, 45)], P_, I_, 3, shade=[(6, 33), (18, 33), (46, 33), (58, 33), (46, 45), (18, 45)])
        p.ell(32, 33, 11, 11, C_STEEL, I_, 3)
        p.ell(32, 33, 5, 5, I_, None)
        p.ell(35, 30, 2, 2, P_, None)
        p.line([(18, 14), (22, 18)], P_, 2.6)
        p.line([(32, 11), (32, 16)], P_, 2.6)
        p.line([(46, 14), (42, 18)], P_, 2.6)
    elif name == 'shutter':
        p.rect(7, 20, 57, 52, P_, I_, 3, r=6)
        p.rect(7, 38, 57, 52, shade_col(P_), None, 0)
        p.rect(7, 20, 57, 52, None, I_, 3, r=6)
        p.rect(20, 13, 34, 20, C_STEEL, I_, 3, r=2)
        p.ell(32, 36, 13, 13, C_INDIGO, I_, 3)
        p.ell(32, 36, 7, 7, C_STEEL, I_, 2.4)
        p.ell(29, 33, 2.2, 2.2, P_, None)
        p.ell(50, 27, 2.4, 2.4, C_VERM, I_, 1.6)
    elif name == 'magnifier':
        p.line([(40, 40), (57, 57)], I_, 9)
        p.line([(40, 40), (57, 57)], C_STEEL, 4.5)
        p.ell(27, 27, 17, 17, C_SKY, I_, 3.4)
        p.ell(27, 27, 13, 13, None, P_, 1.6)
        p.arc(27, 27, 10, 10, 200, 260, P_, 2.6)
    elif name == 'notebook':
        p.rect(13, 7, 51, 58, C_STEEL, I_, 3, r=3)
        p.rect(13, 7, 22, 58, C_TEAL, I_, 3, r=3)
        p.rect(24, 15, 46, 33, P_, I_, 2.4)
        for y in (39, 46, 52):
            p.line([(24, y), (46, y)], P_, 2.0)
        p.line([(27, 21), (43, 21)], I_, 1.8)
        p.line([(27, 27), (38, 27)], I_, 1.8)
    elif name == 'hint':
        p.ell(32, 25, 17, 17, O_, I_, 3)
        p.poly([(24, 32), (40, 32), (38, 42), (26, 42)], O_, I_, 2.6)
        p.ell(26, 19, 4, 5, C_PAPER, None)
        p.rect(24, 43, 40, 50, C_STEEL, I_, 2.6, r=2)
        p.rect(26, 50, 38, 56, C_STEEL, I_, 2.6, r=3)
    elif name == 'pin':
        p.poly([(21, 30), (43, 30), (32, 58)], C_VERM, I_, 3, shade=[(32, 30), (43, 30), (32, 58)])
        p.ell(32, 22, 16, 16, C_VERM, I_, 3)
        p.ell(32, 22, 6, 6, P_, I_, 2.4)
        p.ell(26, 16, 3, 3, (255, 160, 140), None)
    elif name == 'clock':
        p.ell(32, 35, 23, 23, P_, I_, 3.2)
        for k in range(12):
            a = math.radians(30 * k)
            p.line([(32 + 19 * math.sin(a), 35 - 19 * math.cos(a)), (32 + 21 * math.sin(a), 35 - 21 * math.cos(a))], I_, 1.8)
        p.line([(32, 35), (32, 22)], I_, 3.2)
        p.line([(32, 35), (41, 39)], I_, 3.2)
        p.ell(32, 35, 3, 3, C_VERM, I_, 1.4)
        p.ell(14, 14, 5, 5, C_STEEL, I_, 2.4)
        p.ell(50, 14, 5, 5, C_STEEL, I_, 2.4)
    elif name == 'flag':
        p.line([(17, 8), (17, 58)], I_, 5)
        p.line([(17, 8), (17, 58)], C_PAPER2, 2.2)
        p.poly([(20, 10), (56, 19), (20, 32)], C_VERM, I_, 3, shade=[(20, 21), (56, 19), (20, 32)])
    elif name == 'check':
        p.line([(12, 34), (26, 48), (53, 17)], I_, 11)
        p.line([(12, 34), (26, 48), (53, 17)], (110, 214, 160), 6.2)
    elif name == 'cross':
        p.line([(15, 15), (49, 49)], I_, 11)
        p.line([(49, 15), (15, 49)], I_, 11)
        p.line([(15, 15), (49, 49)], C_VERM, 6.2)
        p.line([(49, 15), (15, 49)], C_VERM, 6.2)
    elif name == 'lock':
        p.arc(32, 26, 11, 13, 180, 360, I_, 9)
        p.arc(32, 26, 11, 13, 180, 360, C_PAPER2, 4.2)
        p.line([(21, 26), (21, 32)], I_, 9)
        p.line([(43, 26), (43, 32)], I_, 9)
        p.line([(21, 26), (21, 32)], C_PAPER2, 4.2)
        p.line([(43, 26), (43, 32)], C_PAPER2, 4.2)
        p.rect(14, 30, 50, 57, C_STEEL, I_, 3, r=5)
        p.rect(14, 44, 50, 57, C_TEAL, None, 0, r=0)
        p.rect(14, 30, 50, 57, None, I_, 3, r=5)
        p.ell(32, 42, 4.4, 4.4, I_, None)
        p.line([(32, 43), (32, 50)], I_, 3.2)
    elif name in ('left', 'right'):
        s = -1 if name == 'left' else 1
        pts = [(32 - 20 * s, 32), (32 + 2 * s, 11), (32 + 2 * s, 24), (32 + 20 * s, 24), (32 + 20 * s, 40), (32 + 2 * s, 40), (32 + 2 * s, 53)]
        p.poly(pts, P_, I_, 3.2, shade=[(32 - 20 * s, 32), (32 + 2 * s, 32), (32 + 2 * s, 53)])
    elif name == 'plan':
        p.rect(8, 11, 56, 53, C_INDIGO, I_, 3)
        p.line([(8, 30), (30, 30), (30, 53)], P_, 2.6)
        p.line([(30, 30), (30, 11)], P_, 2.6)
        p.rect(36, 17, 50, 28, C_STEEL, I_, 2)
        p.ell(18, 42, 4, 4, C_VERM, I_, 1.6)
        p.line([(38, 40), (50, 48)], C_SKY, 2.2)
    elif name == 'stage':
        p.poly([(6, 29), (32, 8), (58, 29), (58, 54), (6, 54)], C_STEEL, I_, 3, shade=[(6, 40), (58, 40), (58, 54), (6, 54)])
        p.poly([(6, 29), (32, 8), (58, 29)], C_INDIGO, I_, 3)
        p.rect(26, 34, 38, 54, P_, I_, 2.6)
        p.ell(35, 45, 1.4, 1.4, I_, None)
    elif name == 'question':
        p.ell(32, 32, 25, 25, C_INDIGO, I_, 3.2)
        p.ell(32, 32, 20.5, 20.5, None, C_PAPER2, 1.4)
        p.arc(32, 27, 9, 9, 180, 450, I_, 8.6)
        p.arc(32, 27, 9, 9, 180, 450, P_, 5)
        p.line([(32, 36), (32, 40)], I_, 8.6)
        p.line([(32, 36), (32, 40)], P_, 5)
        p.ell(32, 48, 3.4, 3.4, P_, I_, 1.6)
    return p.done()


def make_icons():
    Image, _, _ = _pil()
    import style_ink as si
    sheet = Image.new('RGBA', (512, 128), (0, 0, 0, 0))
    for nm, (cx, cy) in si.SPRITE_LAYOUT['r05']['cells'].items():
        sheet.alpha_composite(icon(nm), (cx * 64, cy * 64))
    return np.array(sheet)


def chip_cell(bust, who, state):
    """사람 칩 64x64: 원형 판 + 사람 + 고리. state: '' | 'on' | 'dim'."""
    Image, ImageDraw, ImageFilter = _pil()
    S = 4
    acc = hex_rgb(fg_accent(who))
    big = Image.new('RGBA', (64 * S, 64 * S), (0, 0, 0, 0))
    d = ImageDraw.Draw(big)
    cx = cy = 32 * S
    R = 28.5 * S
    bg = tuple(int(v * 0.30 + a * 0.28) for v, a in zip((60, 74, 130), acc))
    if state == 'dim':
        bg = (28, 34, 64)
    d.ellipse([cx - R, cy - R, cx + R, cy + R], fill=bg + (255,))
    # 인물
    if bust is not None:
        fi = Image.fromarray(bust, 'RGBA').resize((64 * S, 64 * S), Image.LANCZOS)
        if state == 'dim':
            a = np.array(fi).astype(np.float32)
            g = (a[..., :3] @ np.array([0.3, 0.59, 0.11], np.float32))[..., None]
            a[..., :3] = np.clip(g * 0.62 + np.array([20, 24, 48]) * 0.38, 0, 255)
            fi = Image.fromarray(a.astype(np.uint8), 'RGBA')
        m = Image.new('L', big.size, 0)
        ImageDraw.Draw(m).ellipse([cx - R + 1, cy - R + 1, cx + R - 1, cy + R - 1], fill=255)
        lay = Image.new('RGBA', big.size, (0, 0, 0, 0))
        lay.paste(fi, (0, 0), fi)
        a2 = np.array(lay)
        a2[..., 3] = (a2[..., 3].astype(np.float32) * np.array(m).astype(np.float32) / 255).astype(np.uint8)
        big.alpha_composite(Image.fromarray(a2, 'RGBA'))
    # 고리
    d = ImageDraw.Draw(big)
    if state == 'on':
        ring_c, rw = C_PAPER, 3.6
    elif state == 'dim':
        ring_c, rw = (66, 82, 100), 2.2
    else:
        ring_c, rw = acc, 3.0
    d.ellipse([cx - R, cy - R, cx + R, cy + R], outline=C_INK + (255,), width=int((rw + 1.8) * S))
    d.ellipse([cx - R + 0.9 * S, cy - R + 0.9 * S, cx + R - 0.9 * S, cy + R - 0.9 * S], outline=ring_c + (255,), width=int(rw * S))
    out = big.resize((64, 64), Image.LANCZOS)
    if state == 'on':
        glow = Image.new('RGBA', (64, 64), (0, 0, 0, 0))
        ImageDraw.Draw(glow).ellipse([1, 1, 63, 63], outline=acc + (255,), width=2)
        glow = glow.filter(ImageFilter.GaussianBlur(1.6))
        res = Image.new('RGBA', (64, 64), (0, 0, 0, 0))
        res.alpha_composite(glow)
        res.alpha_composite(out)
        out = res
    return np.array(out)


def fg_accent(who):
    return {'hale': '#8E6BD6', 'oscar': '#3FC4B0', 'hannah': '#E77C9A', 'maya': '#4C94F0', 'toby': '#8ACB52', 'finn': '#9ADCEB',
            'detective': '#E2452B', 'blocker': '#9DB4B8'}[who]


def blocker_glyph(state):
    """가림막 표식 - 병풍인지 걸개인지 드러내지 않는 중립 판 하나(해칭 든 널빤지)."""
    Image, ImageDraw, ImageFilter = _pil()
    base = Pen(64, 64)
    cell = chip_cell(None, 'blocker', state)
    im = Image.fromarray(cell, 'RGBA')
    p = Pen(64, 64)
    col = C_PAPER2 if state != 'dim' else (84, 96, 110)
    p.rect(21, 15, 43, 49, col, C_INK, 2.6, r=2)
    for y in (22, 29, 36, 43):
        p.line([(25, y), (39, y)], C_INK if state != 'dim' else (50, 58, 78), 1.8)
    p.line([(32, 11), (32, 15)], C_INK, 2.4)
    im.alpha_composite(p.done())
    return np.array(im)


def spot_cell(kind):
    p = Pen(64, 64)
    if kind == 'spot':
        col, lw = C_STEEL, 3.0
    elif kind == 'spot.on':
        col, lw = C_PAPER, 3.4
    elif kind == 'spot.dais':
        col, lw = C_PAPER2, 3.0
    else:
        col, lw = C_VERM, 3.4
    p.ell(32, 32, 21, 21, C_NAVY, C_INK, lw + 2.4)
    p.ell(32, 32, 21, 21, None, col, lw)
    for k in range(8):
        a = math.radians(45 * k)
        p.line([(32 + 14 * math.sin(a), 32 - 14 * math.cos(a)), (32 + 17.5 * math.sin(a), 32 - 17.5 * math.cos(a))], col, 2.0)
    if kind == 'spot.dais':
        p.poly([(32, 23), (41, 32), (32, 41), (23, 32)], col, C_INK, 2.0)
    else:
        p.ell(32, 32, 6, 6, col, C_INK, 2.0)
    out = p.done()
    if kind in ('spot.on', 'spot.hot'):
        Image, ImageDraw, ImageFilter = _pil()
        gl = Image.new('RGBA', (64, 64), (0, 0, 0, 0))
        ImageDraw.Draw(gl).ellipse([8, 8, 56, 56], outline=col + (255,), width=3)
        gl = gl.filter(ImageFilter.GaussianBlur(2.2))
        res = Image.new('RGBA', (64, 64), (0, 0, 0, 0))
        res.alpha_composite(gl)
        res.alpha_composite(out)
        out = res
    return np.array(out)


def make_sprites_r01():
    import style_ink as si
    cells = si.SPRITE_LAYOUT['r01']['cells']
    sheet = Image.new('RGBA', (512, 256), (0, 0, 0, 0))

    def put(nm, arr):
        cx, cy = cells[nm]
        sheet.alpha_composite(Image.fromarray(arr, 'RGBA'), (cx * 64, cy * 64))
    for who in ['hale', 'oscar', 'hannah', 'maya', 'toby', 'finn', 'detective']:
        bust = np.array(FG.chip_bust(who))
        for suf, st in (('', ''), ('.on', 'on'), ('.dim', 'dim')):
            put('chip.' + who + suf, chip_cell(bust, who, st))
    for suf, st in (('', ''), ('.on', 'on'), ('.dim', 'dim')):
        put('mark.blocker' + suf, blocker_glyph(st))
    for nm, k in (('puppet.idle', 'idle'), ('puppet.step1', 'step1'), ('puppet.step2', 'step2'), ('puppet.look', 'look')):
        put(nm, np.array(FG.puppet(k)))
    for nm in ('spot', 'spot.on', 'spot.dais', 'spot.hot'):
        put(nm, spot_cell(nm))
    return np.array(sheet)


def make_icons_wrap():
    return make_icons()


# r98: 창가의 사람(2차) - 렌더러가 실루엣 없이 찍은 깨끗한 방 + 3D 실루엣의 화면 마스크를 받아, 마스크의 키·발 자리에
# 모자 없는 중립 인물(목·어깨·팔이 있는 윤곽)을 얹는다. 체격 단서·특정 인물의 모자를 두지 않는다.
R98_CLEAN = WORK + '/art2/fin_scr/raw'      # 방 렌더(render.py)가 남긴 r98 원본·마스크(npy) 자리


def make_r98():
    clean = np.load(R98_CLEAN + '/r98.npy')
    mk = np.load(R98_CLEAN + '/r98_mask.npy')
    ys, xs = np.nonzero(mk > 0.35)
    y0, y1, x0, x1 = int(ys.min()), int(ys.max()) + 1, int(xs.min()), int(xs.max()) + 1
    hgt = y1 - y0
    cx = 0.5 * (x0 + x1)
    Wf = int(round(hgt * 0.62))
    fig = FG.sil_figure(Wf, hgt)
    im = Image.fromarray(clean[..., :3], 'RGB').convert('RGBA')
    im.alpha_composite(fig, (int(round(cx - Wf / 2.0)), y0))
    return np_arr(im.convert('RGB'))


def md5_6(b):
    return hashlib.md5(b).hexdigest()[:6]


def build(iid, a):
    if iid in PORTRAIT:
        who, mood = PORTRAIT[iid]
        return np_arr(FG.portrait(who, mood))
    if iid == 'r01':
        return make_sprites_r01()
    if iid == 'r05':
        return make_icons()
    if iid in REVEAL:
        return np_arr(FG.reveal(REVEAL[iid]))
    if iid == 'r98':
        return make_r98()
    if iid == 'r22':
        return np_arr(FG.sil_small('T', 37, 105))
    if iid == 'r23':
        return np_arr(FG.sil_small('S', 30, 76))
    if iid == 'r25':
        return np_arr(FG.sil_sprite('T', 'shadow'))
    if iid == 'r26':
        return np_arr(FG.sil_sprite('S', 'shadow'))
    if iid in SIL_ID:
        return np_arr(FG.sil_sprite(SIL_ID[iid], 'outline'))
    raise KeyError(iid)


def finalize(a, ids):
    out = a['out']
    os.makedirs(out, exist_ok=True)
    side_p = out + '/people.assets.json'
    side = json.load(open(side_p, encoding='utf8')) if os.path.exists(side_p) else {'files': {}}
    side.setdefault('files', {})
    for iid in ids:
        fp = '%s/%s.npy' % (RAW, iid)
        if not os.path.exists(fp):
            print('  skip', iid)
            continue
        arr = np.load(fp)
        img = Image.fromarray(arr, 'RGBA')
        if int(arr[..., 3].min()) >= 250:
            img = img.convert('RGB')
        qs = (90,) if iid in ('r01', 'r05') else (82, 76, 70, 64, 58, 52)
        for q in qs:
            b = io.BytesIO()
            img.save(b, 'WEBP', quality=q, method=6)
            data = b.getvalue()
            if iid not in PORTRAIT or len(data) <= 16 * 1024:
                break
        open('%s/%s.webp' % (out, iid), 'wb').write(data)
        side['files'][iid] = dict(f=iid + '.webp', w=img.size[0], h=img.size[1], kb=max(1, int(round(len(data) / 1024.0))), v=md5_6(data))
        print('  %s %dx%d %dKB' % (iid, img.size[0], img.size[1], side['files'][iid]['kb']))
    import style_ink as si
    side['sprites'] = si.SPRITE_LAYOUT
    side['files'] = dict(sorted(side['files'].items(), key=lambda kv: int(kv[0][1:])))
    json.dump(side, open(side_p, 'w', encoding='utf8'), ensure_ascii=False, indent=1)
    # (2차 보정 라운드: assets.json 은 다른 작업자가 쓰는 중이라 건드리지 않는다. 합치기는 이후 단계)


def main():
    a = args_of(sys.argv[1:])
    if a['list']:
        print('studio:', STUDIO_IDS)
        print('room  :', ROOM_IDS)
        return
    uni = ALL_IDS if not a['group'] else (STUDIO_IDS if a['group'] == 'studio' else ROOM_IDS)
    ids = parse_ids(a['only'], uni)
    os.makedirs(RAW, exist_ok=True)
    if not a['finalize']:
        for iid in ids:
            t0 = time.time()
            arr = build(iid, a)
            np.save('%s/%s.npy' % (RAW, iid), arr)
            print('  %s %.1fs' % (iid, time.time() - t0), flush=True)
    if a['preview']:
        return
    finalize(a, ids)


if __name__ == '__main__':
    main()
