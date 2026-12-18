# -*- coding: utf-8 -*-
"""
reveal_scenes.py - 사건 1 공개 재연 컷 r90~r97 (「잉크와 등불」, 2026-12-18)
  r90~r95  얼음 6컷: 제도대 위 얼음이 녹아 젖은 줄이 내려가고 문진이 미끄러져 진열함 유리가 깨진다
  r96      망원경 접안구에서 말린 해도가 나온다
  r97      해도 궤에서 종이 띠로 묶인 해도가 나온다
figures.py 의 벡터 키트(Cv)로 그린다 - Blender·GPU 불필요. 글자 없음. 480x360.
호박색은 램프 빛과 '찾은 것'(해도)에만 쓴다. 얼음·물은 차가운 청회색.
"""
import math

import numpy as np
from PIL import Image

import figures as FG
from figures import Cv, INK, OCHRE, PAPER, mix, lamp_glow, Head

W, H = 480, 360
WALL = (30, 38, 80)
WOOD, WOOD_D = (86, 78, 112), (48, 46, 78)           # 2차: 갈색 대신 남보라 나무(호박색은 램프·찾은 것에만)
ICE = (176, 214, 226)
ICE_D = (110, 160, 190)
WATER = (120, 176, 206)
BRASS = (196, 152, 78)
STEEL = (96, 120, 134)


def _wall(cv, lx=70, ly=120, r=300, k=0.5):
    FG._wall(cv, WALL, lx, ly, r, k * 0.55)
    # 벽 아랫단: 징두리 띠
    cv.part([(0, 232), (W, 232), (W, H), (0, H)], mix(WALL, (20, 24, 52), 0.55), smooth=False, line=0, silhouette=False)
    cv.line([(0, 232), (W, 232)], INK, 2.2, smooth=False)
    # 벽 해칭: 램프 반대쪽
    hm = np.array(cv.hatch_mask(6.0, 1.0, 38)).astype(np.float32) / 255.0
    yy, xx = np.mgrid[0:cv.H, 0:cv.W].astype(np.float32)
    ramp = np.clip((xx / cv.W - 0.30) / 0.5, 0, 1)
    cv.fill(Image.fromarray((hm * ramp * 255).astype(np.uint8)), (14, 18, 44), 0.5)


def _window(cv, x, y, w, h, rain=True):
    cv.shape([(x, y), (x + w, y), (x + w, y + h), (x, y + h)], (24, 36, 72), smooth=False)
    cv.shape([(x, y), (x + w * 0.6, y), (x + w * 0.3, y + h), (x, y + h)], (60, 84, 122), smooth=False, alpha=0.35)
    if rain:
        for k in range(9):
            xx = x + 6 + (k * 53) % (w - 10)
            yy = y + 6 + (k * 37) % (h - 24)
            cv.line([(xx, yy), (xx - 3, yy + 14)], (170, 196, 222), 1.0, smooth=False, alpha=0.55)
    cv.line([(x + w / 2, y), (x + w / 2, y + h)], INK, 2.4, smooth=False)
    cv.line([(x, y + h * 0.45), (x + w, y + h * 0.45)], INK, 2.4, smooth=False)
    cv.part([(x - 5, y - 5), (x + w + 5, y - 5), (x + w + 5, y + h + 5), (x - 5, y + h + 5)], WOOD, smooth=False, line=1.8, d=0, silhouette=False)
    # 틀 안쪽을 다시 비운다(창 그림 위에 틀 두께만 남기기)
    cv.shape([(x + 1, y + 1), (x + w - 1, y + 1), (x + w - 1, y + h - 1), (x + 1, y + h - 1)], (24, 36, 72), smooth=False)
    cv.shape([(x + 1, y + 1), (x + w * 0.55, y + 1), (x + w * 0.28, y + h - 1), (x + 1, y + h - 1)], (60, 84, 122), smooth=False, alpha=0.30)
    if rain:
        for k in range(10):
            xx = x + 6 + (k * 47) % (w - 10)
            yy = y + 6 + (k * 31) % (h - 24)
            cv.line([(xx, yy), (xx - 3, yy + 14)], (170, 196, 222), 1.0, smooth=False, alpha=0.6)
    cv.line([(x + w / 2, y), (x + w / 2, y + h)], INK, 2.4, smooth=False)
    cv.line([(x, y + h * 0.45), (x + w, y + h * 0.45)], INK, 2.4, smooth=False)


def _clock(cv, cx, cy, minute):
    """벽시계(글자 없음): 9시 N분. 2차: 크게(반지름 30) + 5분 눈금 + 굵은 바늘 + 분침 끝 점, 폰에서도 바늘 위치가 갈리게."""
    R = 30.0
    cv.part(Head.ell_pts(cx, cy, R, R), (196, 186, 168), smooth=False, line=2.4, d=4, silhouette=False)
    cv.part(Head.ell_pts(cx, cy, R * 0.80, R * 0.80), (240, 234, 216), smooth=False, line=1.3, d=0, silhouette=False)
    for k in range(60):
        a = math.radians(k * 6)
        big = (k % 5 == 0)
        r0 = R * (0.55 if k % 15 == 0 else 0.62) if big else R * 0.70
        cv.line([(cx + r0 * math.sin(a), cy - r0 * math.cos(a)), (cx + R * 0.76 * math.sin(a), cy - R * 0.76 * math.cos(a))], INK,
                2.4 if k % 15 == 0 else (1.5 if big else 0.7), smooth=False)
    ah = math.radians((9 + minute / 60.0) * 30)
    am = math.radians(minute * 6)
    cv.line([(cx, cy), (cx + R * 0.40 * math.sin(ah), cy - R * 0.40 * math.cos(ah))], INK, 3.8, smooth=False)
    cv.line([(cx, cy), (cx + R * 0.68 * math.sin(am), cy - R * 0.68 * math.cos(am))], INK, 2.6, smooth=False)
    cv.shape(Head.ell_pts(cx + R * 0.68 * math.sin(am), cy - R * 0.68 * math.cos(am), 2.6, 2.6), INK, smooth=False)
    cv.shape(Head.ell_pts(cx, cy, 3, 3), INK, smooth=False)


def _lamp(cv, x, y, s=1.0):
    FG._lamp(cv, x, y, s)


def _hatch_in(cv, mk, pitch=4.4, ang=40, a=0.5, col=(16, 20, 48)):
    cv.fill(cv.mul(mk, cv.hatch_mask(pitch, 1.0, ang)), col, a)


def _box(cv, pts, col, d=7, hatch=True, line=1.7, **kw):
    return cv.part(pts, col, smooth=False, line=line, d=d, hatch=hatch, silhouette=False, **kw)


def _paper_chart(cv, quad, rot_ink=(70, 64, 92), coast=True, seed=1):
    """종이 사각형(원근 사다리꼴) 위에 해안선·격자 한 벌. quad = TL, TR, BR, BL."""
    (x0, y0), (x1, y1), (x2, y2), (x3, y3) = quad

    def P(u, v):                      # 0..1 -> 화면
        ax, ay = x0 + (x1 - x0) * u, y0 + (y1 - y0) * u
        bx, by = x3 + (x2 - x3) * u, y3 + (y2 - y3) * u
        return (ax + (bx - ax) * v, ay + (by - ay) * v)
    mk = cv.Mpoly(quad)
    # 격자
    for k in range(1, 6):
        cv.line([P(k / 6.0, 0.02), P(k / 6.0, 0.98)], (150, 140, 124), 0.9, smooth=False, clip=mk, alpha=0.8)
    for k in range(1, 5):
        cv.line([P(0.02, k / 5.0), P(0.98, k / 5.0)], (150, 140, 124), 0.9, smooth=False, clip=mk, alpha=0.8)
    if coast:
        pts = [P(0.08, 0.40), P(0.16, 0.30), P(0.24, 0.34), P(0.33, 0.22), P(0.44, 0.26), P(0.50, 0.14), P(0.62, 0.18), P(0.70, 0.30), P(0.80, 0.28), P(0.90, 0.38)]
        cv.line(pts, rot_ink, 1.7, clip=mk)
        pts2 = [P(0.12, 0.62), P(0.22, 0.56), P(0.30, 0.66), P(0.42, 0.60), P(0.56, 0.70), P(0.68, 0.64), P(0.84, 0.74)]
        cv.line(pts2, rot_ink, 1.5, clip=mk)
        for (u, v) in ((0.2, 0.80), (0.4, 0.84), (0.6, 0.86), (0.76, 0.82)):
            x, y = P(u, v)
            cv.shape(Head.ell_pts(x, y, 1.5, 1.2), rot_ink, smooth=False)
        # 콤파스 장미(작은 별)
        cx, cy = P(0.86, 0.14)
        cv.line([(cx - 7, cy), (cx + 7, cy)], rot_ink, 1.2, smooth=False)
        cv.line([(cx, cy - 7), (cx, cy + 7)], rot_ink, 1.2, smooth=False)
    return mk, P


# ---------------------------------------------------------------- 얼음 6컷
def _ice_block(cv, cx, cy, s, tilt=0):
    """얼음 한 조각(3/4 육면체 느낌): 윗면 밝게, 앞면 옅은 하늘, 옆면 짙게. 투명하게 보이도록 안쪽 줄 두 개."""
    if s < 0.05:
        return
    w, h, dp = 40 * s, 30 * s, 12 * s
    top = [(cx - w / 2 + dp, cy - h - dp * 0.6), (cx + w / 2 + dp, cy - h - dp * 0.6), (cx + w / 2, cy - h), (cx - w / 2, cy - h)]
    front = [(cx - w / 2, cy - h), (cx + w / 2, cy - h), (cx + w / 2 - 1 * s, cy), (cx - w / 2 + 1 * s, cy)]
    side = [(cx + w / 2, cy - h), (cx + w / 2 + dp, cy - h - dp * 0.6), (cx + w / 2 + dp - 1, cy - dp * 0.6), (cx + w / 2 - 1 * s, cy)]
    # 닿은 곳의 물빛 그림자
    cv.shape(Head.ell_pts(cx + 4 * s, cy + 2, w * 0.75, 4.5 * s + 1), WATER, smooth=False, alpha=0.55)
    cv.part(side, ICE_D, smooth=False, line=1.5, d=0, silhouette=False)
    cv.part(front, ICE, smooth=False, line=1.6, d=0, silhouette=False)
    cv.part(top, (228, 244, 248), smooth=False, line=1.5, d=0, silhouette=False)
    # 안쪽 줄(투명감) + 반짝 하이라이트
    cv.line([(cx - w * 0.30, cy - h * 0.82), (cx - w * 0.30, cy - h * 0.30)], (240, 250, 252), max(1.0, 2.2 * s), smooth=False, alpha=0.9)
    cv.line([(cx - w * 0.12, cy - h * 0.70), (cx - w * 0.12, cy - h * 0.42)], (240, 250, 252), max(0.8, 1.3 * s), smooth=False, alpha=0.8)
    cv.line([(cx + w * 0.12, cy - h * 0.15), (cx + w * 0.38, cy - h * 0.5)], ICE_D, max(0.8, 1.2 * s), smooth=False, alpha=0.7)


def _paperweight(cv, cx, cy, s=1.0, rot=0.0, wet=False):
    """문진: 낮은 반구 돔 + 받침. rot 도만큼 기울인다."""
    a = math.radians(rot)
    ca, sa = math.cos(a), math.sin(a)

    def T(x, y):
        return (cx + (x * ca - y * sa) * s, cy + (x * sa + y * ca) * s)
    base = [T(-19, 0), T(19, 0), T(17, -5), T(-17, -5)]
    dome = [T(-17, -5), T(-13, -17), T(-5, -25), T(5, -25), T(13, -17), T(17, -5)]
    cv.part(base, (52, 60, 88), smooth=False, line=1.6, d=3, silhouette=False)
    cv.part(dome, (122, 146, 164), smooth=True, n=6, line=1.8, d=6, silhouette=False)
    p0, p1 = T(-11, -19), T(-6, -23)
    cv.line([p0, p1], (240, 248, 252), 2.0, smooth=False, alpha=0.9)
    cv.line([T(-14, -12), T(-12, -17)], (240, 248, 252), 1.4, smooth=False, alpha=0.7)


def _board(cv, tilt_t):
    """제도대: 앞(아래)이 넓은 사다리꼴 판 + 다리 + 앞 진열함(유리 윗면)."""
    # 다리
    _box(cv, [(86, 262), (100, 262), (100, 340), (86, 340)], WOOD_D, d=3, line=1.6)
    _box(cv, [(336, 262), (350, 262), (350, 340), (336, 340)], WOOD_D, d=3, line=1.6)
    # 판 옆 두께
    _box(cv, [(60, 262), (372, 262), (372, 276), (60, 276)], WOOD, d=5, line=1.8)
    # 종이(판 윗면)
    quad = [(118, 92), (326, 88), (372, 262), (60, 262)]
    _box(cv, [(112, 88), (332, 84), (378, 266), (54, 266)], (150, 106, 80), d=0, hatch=False, line=1.8)
    cv.part(quad, PAPER, smooth=False, line=1.4, d=0, silhouette=False)
    mk, P = _paper_chart(cv, quad)
    # 판 왼쪽 모서리 빛 + 오른쪽 그늘 해칭
    sh = cv.Mpoly([(300, 90), (326, 88), (372, 262), (320, 262)])
    cv.fill(cv.mul(sh, mk), (60, 64, 110), 0.18)
    _hatch_in(cv, cv.mul(sh, mk), 4.2, 52, 0.30)
    return quad, P, mk


def _case(cv, broken=0.0):
    """제도대 앞 진열함: 나무 몸통 + 유리 윗면. broken>0 이면 금이 간다."""
    _box(cv, [(40, 322), (404, 322), (404, 360), (40, 360)], WOOD, d=6, line=1.8)
    glass = [(76, 286), (368, 286), (404, 322), (40, 322)]
    cv.part(glass, (150, 196, 206), smooth=False, line=2.0, d=0, silhouette=False)
    gm = cv.Mpoly(glass)
    cv.fill(cv.mul(gm, cv.Mpoly([(76, 286), (150, 286), (110, 322), (40, 322)])), (214, 238, 242), 0.30)
    # 안쪽 지도 자국(진열 속)
    cv.shape([(150, 296), (300, 296), (318, 314), (130, 314)], mix(PAPER, (130, 140, 150), 0.45), smooth=False, alpha=0.65, clip=gm)
    cv.line([(176, 304), (212, 300), (248, 306), (286, 302)], (84, 80, 110), 1.2, clip=gm, alpha=0.8)
    return glass, gm


def _drip(cv, x, y, s=1.0, a=1.0):
    cv.part([(x, y - 7 * s), (x + 3.2 * s, y), (x, y + 3.6 * s), (x - 3.2 * s, y)], WATER, smooth=True, n=5, line=1.0, d=0, silhouette=False)
    cv.line([(x - 1.2 * s, y - 0.5 * s), (x - 0.6 * s, y + 1.5 * s)], (230, 246, 252), 0.9, smooth=False)


def ice_frame(n):
    cv = Cv(W, H, ss=3, margin=24)
    _wall(cv, 60, 170, 300, 0.55)
    _window(cv, 396, 40, 62, 98)
    mins = [20, 24, 29, 33, 37, 40][n - 1]
    _clock(cv, 308, 48, mins)
    # 벽의 해도걸개(뒷배경) - 얼룩 줄
    cv.line([(134, 14), (252, 14)], INK, 3.0, smooth=False)
    for k in range(3):
        x0 = 140 + k * 36
        hh = 52 + (k % 2) * 12
        cv.part([(x0, 16), (x0 + 28, 16), (x0 + 28, 16 + hh), (x0, 16 + hh)], mix(WALL, (200, 190, 160), 0.30), smooth=False, line=1.3, d=0, silhouette=False)
        cv.line([(x0 + 4, 30 + k * 3), (x0 + 12, 26), (x0 + 22, 34)], mix(WALL, (60, 60, 90), 0.2), 1.0)
    # 램프(왼쪽 아래, 램프 빛이 판을 비춘다)
    _lamp(cv, 22, 196, 1.15)
    lamp_glow(cv, 42, 214, 170, 0.30)
    sizes = [1.0, 0.80, 0.60, 0.42, 0.24, 0.07]
    s = sizes[n - 1]
    streak = [0.0, 0.22, 0.52, 1.0, 1.0, 1.0][n - 1]
    quad, P, mk = _board(cv, n)
    # 젖은 줄: 얼음 자리(위)에서 아래로 곧게. 굵기는 줄고 길이는 늘어난다
    x_top, y_top = P(0.50, 0.30)
    x_bot, y_bot = P(0.50, 1.0)
    if streak > 0:
        xe, ye = P(0.50, 0.30 + 0.70 * streak)
        wd = 6.0 if n < 6 else 4.0
        cv.line([(x_top, y_top), (xe, ye)], (96, 142, 176), wd + 2.2, smooth=False, clip=mk, alpha=0.55)
        cv.line([(x_top, y_top), (xe, ye)], WATER, wd, smooth=False, clip=mk)
        cv.line([(x_top - wd * 0.22, y_top), (xe - wd * 0.22, ye)], (226, 244, 250), 1.3, smooth=False, clip=mk, alpha=0.9)
        # 젖어 번지는 종이
        if n >= 4:
            cv.shape(Head.ell_pts(xe, min(ye, 252) - 6, 30, 11), (96, 142, 176), smooth=False, clip=mk, alpha=0.30)
    # 얼음 세 조각(도면 윗부분)
    for k, (u, v) in enumerate(((0.36, 0.26), (0.52, 0.22), (0.68, 0.27))):
        x, y = P(u, v)
        _ice_block(cv, x, y + 16, s * (1.0 - 0.07 * k))
        if n <= 4 and s > 0.3:
            _drip(cv, x + 6, y + 32 + (n % 2) * 5, 0.9)
    # 집게(판 왼쪽 가장자리에 걸쳐 둔다)
    cv.line([(84, 130), (150, 118)], (50, 56, 84), 3.0, smooth=False)
    cv.line([(86, 138), (152, 126)], (50, 56, 84), 3.0, smooth=False)
    cv.line([(84, 130), (150, 118)], (150, 164, 180), 1.0, smooth=False)
    # 진열함 + 문진
    glass, gm = _case(cv)
    wx, wy = P(0.58, 0.985)
    if n <= 4:
        _paperweight(cv, wx, wy - 2, 1.05)
    elif n == 5:
        _paperweight(cv, wx + 14, wy + 1, 1.05, rot=16)
        for k in range(3):                     # 미끄러지는 방향 표시(짧은 선)
            cv.line([(wx + 40, wy - 14 + k * 7), (wx + 50, wy - 12 + k * 7)], (200, 212, 232), 1.4, smooth=False, alpha=0.8)
    else:
        # 문진은 유리 위로 떨어져 있고 금이 퍼진다
        px, py = 210, 304
        for (dx, dy) in ((-60, -6), (-34, 12), (-12, -14), (30, -10), (62, 6), (14, 14), (-70, 10), (80, -4)):
            cv.line([(px, py), (px + dx, py + dy)], (236, 248, 252), 1.6, smooth=False, clip=gm)
            cv.line([(px, py), (px + dx, py + dy)], (60, 84, 112), 0.8, smooth=False, clip=gm, alpha=0.8)
        for (dx, dy) in ((-36, -4), (-14, -9), (20, -8), (38, 4)):
            cv.line([(px + dx, py + dy), (px + dx + 6, py + dy + 5), (px + dx + 12, py + dy - 3)], (236, 248, 252), 1.0, smooth=False, clip=gm)
        _paperweight(cv, px, py + 8, 1.15, rot=-6)
        for (sx, sy, a) in ((150, 296, 20), (276, 300, -30), (300, 318, 40), (112, 314, -10)):
            cv.part([(sx, sy), (sx + 8, sy - 3), (sx + 5, sy + 5)], (214, 238, 244), smooth=False, line=1.0, d=0, silhouette=False)
        # 웅덩이
        cv.shape(Head.ell_pts(262, 342, 56, 7), (96, 142, 176), smooth=False, alpha=0.5)
    # 바닥 웅덩이/물방울(n>=4): 판 앞으로 떨어진 한 방울
    if 3 <= n <= 5:
        _drip(cv, 262 if n < 5 else 300, 300 + n * 2, 1.0)
    return FG._vignette(cv.out(rgb=True), 0.45)


# ---------------------------------------------------------------- 망원경
def scope_frame():
    cv = Cv(W, H, ss=3, margin=24)
    _wall(cv, 90, 140, 320, 0.5)
    _window(cv, 300, 36, 120, 130)
    _lamp(cv, 40, 220, 1.2)
    lamp_glow(cv, 60, 240, 170, 0.28)
    # 삼각대 다리
    for (x0, y0, x1, y1) in ((236, 300, 160, 352), (236, 300, 286, 352), (236, 300, 236, 354)):
        cv.line([(x0, y0), (x1, y1)], INK, 8, smooth=False)
        cv.line([(x0, y0), (x1, y1)], (120, 84, 62), 5, smooth=False)
    # 경통(왼쪽 아래에서 오른쪽 위 접안구 쪽): 접안구가 화면 중앙 위
    axis = [(120, 330), (330, 120)]
    ux, uy = (330 - 120), (120 - 330)
    L = math.hypot(ux, uy)
    ux, uy = ux / L, uy / L
    nx, ny = -uy, ux

    def Q(t, off):
        return (120 + ux * L * t + nx * off, 330 + uy * L * t + ny * off)
    body = [Q(0.0, -26), Q(0.62, -20), Q(0.62, 20), Q(0.0, 26)]
    _box(cv, body, STEEL, d=8, line=2.0)
    cv.line([Q(0.02, -17), Q(0.60, -13)], (214, 232, 238), 2.0, smooth=False, alpha=0.8)
    # 놋쇠 띠
    for t in (0.18, 0.46):
        _box(cv, [Q(t, -27), Q(t + 0.035, -27), Q(t + 0.035, 27), Q(t, 27)], BRASS, d=3, hatch=False, line=1.5)
    # 접안구(좁은 관) + 끝 고리
    eye = [Q(0.62, -12), Q(0.84, -10), Q(0.84, 10), Q(0.62, 12)]
    _box(cv, eye, mix(STEEL, BRASS, 0.3), d=4, line=1.8)
    ex, ey = Q(0.84, 0)
    cv.part(Head.ell_pts(ex, ey, 9, 14, 32), (30, 36, 62), smooth=False, line=2.2, d=0, silhouette=False)
    cv.line([(ex - 3, ey - 9), (ex - 3, ey + 9)], (90, 110, 150), 1.2, smooth=False, alpha=0.7)
    # 접안구에서 말린 해도가 빠져나온다: 말린 통 + 늘어진 종이
    rx, ry = ex + 14, ey - 8
    roll = [(rx - 8, ry + 10), (rx + 40, ry - 20), (rx + 52, ry - 6), (rx + 4, ry + 24)]
    cv.part(roll, PAPER, smooth=False, line=1.8, d=7, silhouette=False)
    cv.part(Head.ell_pts(rx + 46, ry - 13, 8, 14, 28), mix(PAPER, (170, 150, 120), 0.35), smooth=False, line=1.6, d=0, silhouette=False)
    cv.part(Head.ell_pts(rx + 46, ry - 13, 3, 6, 18), (120, 100, 84), smooth=False, line=1.0, d=0, silhouette=False)
    # 늘어진 종이(2차): 접안구에서 말려 나온 해도가 아래로 펼쳐진 직사각형. 위쪽 가장자리는 말린 통, 아래 모서리는 살짝 말린다
    sheet = [(rx - 40, ry + 20), (rx + 40, ry + 6), (rx + 64, ry + 112), (rx - 22, ry + 130)]
    cv.part(sheet, (244, 236, 214), smooth=False, line=1.8, d=6, silhouette=False)
    sm = cv.Mpoly(sheet)
    P_ = lambda u, v: (sheet[0][0] + (sheet[1][0] - sheet[0][0]) * u + ((sheet[3][0] - sheet[0][0]) + ((sheet[2][0] - sheet[3][0]) - (sheet[1][0] - sheet[0][0])) * u) * v,
                       sheet[0][1] + (sheet[1][1] - sheet[0][1]) * u + ((sheet[3][1] - sheet[0][1]) + ((sheet[2][1] - sheet[3][1]) - (sheet[1][1] - sheet[0][1])) * u) * v)
    for k in range(1, 5):
        cv.line([P_(k / 5.0, 0.04), P_(k / 5.0, 0.96)], (150, 140, 124), 0.9, smooth=False, clip=sm, alpha=0.7)
    for k in range(1, 4):
        cv.line([P_(0.04, k / 4.0), P_(0.96, k / 4.0)], (150, 140, 124), 0.9, smooth=False, clip=sm, alpha=0.7)
    # 해안선 두 줄 + 육지 면 + 섬
    land = [P_(0.04, 0.50), P_(0.14, 0.40), P_(0.26, 0.46), P_(0.38, 0.34), P_(0.52, 0.38), P_(0.60, 0.26), P_(0.74, 0.30), P_(0.84, 0.44), P_(0.96, 0.40),
            P_(0.96, 0.96), P_(0.04, 0.96)]
    cv.shape(land, mix(WALL, (110, 130, 140), 0.55), smooth=False, clip=sm, alpha=0.55)
    cv.line(land[:-2], (60, 58, 92), 2.0, clip=sm)
    cv.line([P_(0.10, 0.20), P_(0.22, 0.14), P_(0.34, 0.20), P_(0.50, 0.12), P_(0.70, 0.18)], (70, 64, 92), 1.5, clip=sm)
    cv.shape(Head.ell_pts(*P_(0.80, 0.16), 4.5, 3.2), (60, 58, 92), smooth=False, clip=sm)
    # 말린 통과 종이 사이 그림자 + 아래 모서리의 휘어진 끝
    cv.fill(cv.mul(sm, cv.Mpoly([P_(0, 0), P_(1, 0), P_(1, 0.10), P_(0, 0.10)])), (60, 64, 104), 0.35)
    cv.line([P_(0.0, 0.0), P_(1.0, 0.0)], (255, 252, 238), 1.4, smooth=False, alpha=0.9)
    # 마개(둥근 검정)가 바닥에 굴러 있다
    cv.part(Head.ell_pts(110, 330, 14, 7, 28), (28, 30, 52), smooth=False, line=1.8, d=0, silhouette=False)
    cv.line([(100, 329), (118, 327)], (110, 126, 170), 1.2, smooth=False, alpha=0.8)
    # 찾은 것: 해도의 호박 빛 윤곽(대상 색)
    lm = cv.Mpoly(sheet)
    rim = cv.mul(cv.sub(lm, cv.shift(lm, 2.6, 1.8)), lm)
    cv.fill(rim, OCHRE, 0.9)
    return FG._vignette(cv.out(rgb=True), 0.45)


# ---------------------------------------------------------------- 궤
def chest_frame():
    cv = Cv(W, H, ss=3, margin=24)
    _wall(cv, 80, 130, 320, 0.5)
    _window(cv, 40, 36, 96, 120)
    _lamp(cv, 410, 206, 1.2)
    lamp_glow(cv, 428, 226, 170, 0.28)
    # 궤 몸통
    body = [(104, 214), (376, 214), (392, 330), (88, 330)]
    _box(cv, body, WOOD, d=10, line=2.0)
    bm = cv.Mpoly(body)
    for x in (150, 240, 330):
        cv.line([(x, 214), (x - (x - 240) * 0.06 + 2, 330)], WOOD_D, 1.4, smooth=False, clip=bm, alpha=0.8)
    for y in (246, 300):
        cv.line([(100, y), (392, y)], (60, 62, 90), 5, smooth=False, clip=bm)
        cv.line([(100, y - 1), (392, y - 1)], (126, 134, 150), 1.4, smooth=False, clip=bm, alpha=0.8)
    cv.part([(226, 224), (254, 224), (254, 252), (226, 252)], BRASS, smooth=False, line=1.6, d=0, silhouette=False)
    cv.shape(Head.ell_pts(240, 240, 3, 3), (40, 36, 52), smooth=False)
    # 열린 뚜껑(뒤로 젖힘): 안쪽 면이 보인다
    lid = [(116, 120), (364, 120), (376, 206), (104, 206)]
    _box(cv, lid, mix(WOOD, (30, 26, 44), 0.35), d=6, line=2.0)
    cv.part([(124, 128), (356, 128), (366, 198), (114, 198)], (64, 52, 84), smooth=False, line=1.2, d=0, silhouette=False)
    # 궤 안쪽(입구는 어둡게)
    cv.part([(112, 206), (368, 206), (376, 222), (104, 222)], (24, 24, 50), smooth=False, line=1.6, d=0, silhouette=False)
    # 궤 안에서 해도 두루마리(종이 띠로 묶임)가 올라온다
    sheet = [(150, 226), (200, 168), (330, 160), (352, 226)]
    cv.part(sheet, (244, 236, 214), smooth=False, line=1.8, d=6, silhouette=False)
    sm = cv.Mpoly(sheet)
    for k in range(5):
        cv.line([(176 + k * 30, 224), (206 + k * 24, 166)], (150, 140, 124), 0.9, smooth=False, clip=sm, alpha=0.7)
    cv.line([(190, 196), (224, 184), (254, 192), (292, 176), (324, 184)], (70, 64, 92), 1.6, clip=sm)
    cv.line([(176, 214), (214, 204), (246, 212), (300, 198)], (70, 64, 92), 1.4, clip=sm)
    # 종이 띠(허리를 두른 하얀 띠)
    band = [(236, 164), (270, 164), (272, 226), (234, 226)]
    cv.part(band, (252, 250, 240), smooth=False, line=1.6, d=0, silhouette=False)
    cv.line([(246, 172), (246, 218)], (190, 184, 170), 1.0, smooth=False)
    cv.line([(260, 172), (260, 218)], (190, 184, 170), 1.0, smooth=False)
    # 찾은 것: 호박 윤곽
    rim = cv.mul(cv.sub(sm, cv.shift(sm, 2.6, 1.8)), sm)
    cv.fill(rim, OCHRE, 0.9)
    # 바닥에 떨어진 마분지 끈 조각
    cv.line([(60, 346), (96, 340), (128, 348)], (200, 186, 150), 3.0)
    return FG._vignette(cv.out(rgb=True), 0.45)


KEYS = {'r90': 1, 'r91': 2, 'r92': 3, 'r93': 4, 'r94': 5, 'r95': 6}


def build(iid):
    if iid in KEYS:
        im = ice_frame(KEYS[iid])
    elif iid == 'r96':
        im = scope_frame()
    elif iid == 'r97':
        im = chest_frame()
    else:
        raise KeyError(iid)
    return np.array(im.convert('RGB'))
