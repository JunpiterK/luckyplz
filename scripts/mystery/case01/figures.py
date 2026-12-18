# -*- coding: utf-8 -*-
"""
figures.py - 사건 1 인물 그림 키트, 2차 (「잉크와 등불」, 2026-12-18)

1차는 Blender 3D 인형이라 얼굴이 마네킹·로봇처럼 읽혔다. 2차는 일러스트레이터가 그리듯 벡터로 그린다:
  곡선 도형(캣멀롬 스플라인) -> 4배 해상도 마스크 -> 평평한 색 + 한쪽 램프 빛 면 분할 + 옷·배경에만 해칭 -> 가는 안쪽선
  -> 실루엣 합집합 바깥에 굵은 외곽선 -> 내려 줄이기. Blender 도 GPU 도 쓰지 않는다(PIL + numpy + scipy).

좌표는 모두 '최종 픽셀(초상 320x320 기준)'이다. 여백(margin)을 둔 큰 캔버스에 그리고 마지막에 자른다.

구성
  Cv      캔버스(마스크·채우기·획·그림자·해칭·외곽선)
  Head    머리 하나: 달걀형 윤곽(사람마다 다른 프로필) + 3/4 회전 + 얼굴 이목구비
  PERSON  사람별 모양표(피부·머리·옷 색, 프로필, 표정)
  portrait(who, mood)  초상 320x320 RGB
  chip_bust(who)       칩용 흉상(투명 배경)
  silhouette / figure  전신(윤곽·그림자·재연 컷에 쓴다)
"""
import math

import numpy as np
from PIL import Image, ImageDraw, ImageChops, ImageFilter
from scipy import ndimage as ndi

# ------------------------------------------------------------------ 팔레트
INK = (20, 22, 39)
INK2 = (34, 38, 70)          # 옅은 안쪽선
INDIGO = (37, 48, 90)
OCHRE = (242, 180, 65)       # 램프 빛 전용
PAPER = (241, 231, 208)
VERM = (226, 69, 43)

ACCENT = {
    'hale': (142, 107, 214), 'oscar': (63, 196, 176), 'hannah': (231, 124, 154), 'maya': (76, 148, 240),
    'toby': (138, 203, 82), 'finn': (154, 220, 235), 'detective': (226, 69, 43),
}


def mix(a, b, t):
    return tuple(int(round(x * (1 - t) + y * t)) for x, y in zip(a, b))


def shade_of(c, t=0.34, cool=(40, 52, 108)):
    """그늘색: 어둡게 + 남색 쪽으로."""
    return mix(tuple(int(v * 0.80) for v in c), cool, t)


# ------------------------------------------------------------------ 곡선
def cr_pts(pts, closed=True, n=10):
    """균일 캣멀롬 스플라인 -> 촘촘한 점열. 같은 점을 두 번 쓰면 뾰족한 모서리가 된다."""
    P = [tuple(map(float, p)) for p in pts]
    m = len(P)
    if m < 3:
        return P
    out = []
    rng = range(m) if closed else range(m - 1)
    for i in rng:
        if closed:
            p0, p1, p2, p3 = P[(i - 1) % m], P[i], P[(i + 1) % m], P[(i + 2) % m]
        else:
            p0, p1, p2, p3 = P[max(i - 1, 0)], P[i], P[i + 1], P[min(i + 2, m - 1)]
        for k in range(n):
            t = k / float(n)
            t2, t3 = t * t, t * t * t
            x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3)
            y = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)
            out.append((x, y))
    if not closed:
        out.append(P[-1])
    return out


def ribbon(pts, w0, w1=None, wmid=None, n=8):
    """중심선 + 굵기(끝-가운데-끝)로 만든 다각형. 눈썹·입술선·콧수염 획에 쓴다."""
    c = cr_pts(pts, closed=False, n=n)
    N = len(c)
    left, right = [], []
    for i, (x, y) in enumerate(c):
        a = c[max(i - 1, 0)]
        b = c[min(i + 1, N - 1)]
        dx, dy = b[0] - a[0], b[1] - a[1]
        L = math.hypot(dx, dy) or 1.0
        nx, ny = -dy / L, dx / L
        t = i / float(N - 1)
        w1_ = w0 if w1 is None else w1
        wm = max(w0, w1_) if wmid is None else wmid
        if t < 0.5:
            w = w0 + (wm - w0) * (t / 0.5)
        else:
            w = wm + (w1_ - wm) * ((t - 0.5) / 0.5)
        left.append((x + nx * w / 2, y + ny * w / 2))
        right.append((x - nx * w / 2, y - ny * w / 2))
    return left + right[::-1]


# ------------------------------------------------------------------ 캔버스
class Cv:
    def __init__(self, w, h, ss=4, margin=48, bg=None):
        self.w, self.h, self.ss, self.m = w, h, ss, margin
        self.W, self.H = (w + 2 * margin) * ss, (h + 2 * margin) * ss
        self.img = Image.new('RGBA', (self.W, self.H), bg or (0, 0, 0, 0))
        self.U = Image.new('L', (self.W, self.H), 0)       # 사람 실루엣 합집합
        self.lamp = (-1.0, -0.35)                          # 빛이 오는 쪽(왼쪽 위)
        self.hatch_ink = (24, 28, 62)

    # --- 좌표
    def P(self, pts):
        s, m = self.ss, self.m
        return [((x + m) * s, (y + m) * s) for x, y in pts]

    def new_mask(self):
        return Image.new('L', (self.W, self.H), 0)

    def M(self, pts, smooth=True, n=10):
        mk = self.new_mask()
        if smooth:
            pts = cr_pts(pts, True, n)
        ImageDraw.Draw(mk).polygon(self.P(pts), fill=255)
        return mk

    def Mpoly(self, pts):
        return self.M(pts, smooth=False)

    def ellipse_mask(self, cx, cy, rx, ry, rot=0.0):
        pts = []
        for k in range(48):
            a = 2 * math.pi * k / 48
            x, y = rx * math.cos(a), ry * math.sin(a)
            c, s = math.cos(rot), math.sin(rot)
            pts.append((cx + x * c - y * s, cy + x * s + y * c))
        return self.M(pts, smooth=False)

    # --- 마스크 연산
    def shift(self, mk, dx, dy):
        return ImageChops.offset(mk, int(round(dx * self.ss)), int(round(dy * self.ss)))

    @staticmethod
    def mul(a, b):
        return ImageChops.multiply(a, b)

    @staticmethod
    def sub(a, b):
        return ImageChops.subtract(a, b)

    @staticmethod
    def add(a, b):
        return ImageChops.lighter(a, b)

    def fill(self, mk, col, alpha=1.0):
        if alpha < 1.0:
            mk = mk.point(lambda v: int(v * alpha))
        self.img.paste(tuple(col) + (255,), (0, 0), mk)

    def mark_U(self, mk):
        self.U = ImageChops.lighter(self.U, mk)

    # --- 선
    def line(self, pts, col, w, closed=False, smooth=True, clip=None, n=8, alpha=1.0):
        mk = self.new_mask()
        d = ImageDraw.Draw(mk)
        pp = cr_pts(pts, closed, n) if smooth else [tuple(p) for p in pts]
        if closed:
            pp = pp + [pp[0]]
        P = self.P(pp)
        ww = max(1, int(round(w * self.ss)))
        d.line(P, fill=255, width=ww, joint='curve')
        r = ww / 2.0
        if not closed:
            for (x, y) in (P[0], P[-1]):
                d.ellipse([x - r, y - r, x + r, y + r], fill=255)
        if clip is not None:
            mk = self.mul(mk, clip)
        self.fill(mk, col, alpha)
        return mk

    def shape(self, pts, col, smooth=True, n=10, clip=None, alpha=1.0):
        mk = self.M(pts, smooth, n)
        if clip is not None:
            mk = self.mul(mk, clip)
        self.fill(mk, col, alpha)
        return mk

    # --- 해칭
    def hatch_mask(self, pitch=5.0, lw=1.1, ang=40.0, phase=0.0):
        s = self.ss
        mk = Image.new('L', (self.W, self.H), 0)
        d = ImageDraw.Draw(mk)
        a = math.radians(ang)
        dx, dy = math.cos(a), math.sin(a)
        nx, ny = -dy, dx
        diag = math.hypot(self.W, self.H)
        k = -diag / 2
        cx, cy = self.W / 2, self.H / 2
        step = pitch * s
        k = -int(diag / step) * step + phase * s
        while k < diag:
            ox, oy = cx + nx * k, cy + ny * k
            d.line([(ox - dx * diag, oy - dy * diag), (ox + dx * diag, oy + dy * diag)], fill=255, width=max(1, int(lw * s)))
            k += step
        return mk

    # --- 부위 하나: 채움 + 빛 면 + 그늘 + (해칭) + 안쪽선
    def part(self, pts, col, *, smooth=True, n=10, line=1.5, line_col=None, clip=None, **kw):
        mk = self.M(pts, smooth, n)
        if clip is not None:
            mk = self.mul(mk, clip)
        return self.part_m(mk, col, pts=(cr_pts(pts, True, n) if smooth else list(pts)), line=line, line_col=line_col, clip=clip, **kw)

    def part_m(self, mk, col, *, pts=None, d=0.0, rim=0.0, hatch=False, line=1.5, line_col=None, shade_col=None, lit_col=None,
               silhouette=True, dark=0.34, hatch_pitch=4.6, hatch_alpha=0.62, clip=None, shade_cut=None):
        """마스크 하나를 한 부위로 그린다: 채움 + 빛 면 + 그늘 + (해칭) + 안쪽선."""
        self.fill(mk, col)
        lx, ly = self.lamp
        if d:
            sh = self.mul(self.sub(mk, self.shift(mk, lx * d, ly * d)), mk)
            if shade_cut is not None:
                sh = self.sub(sh, shade_cut)
            self.fill(sh, shade_col or shade_of(col, dark))
            if hatch:
                self.fill(self.mul(self.mul(sh, self.hatch_mask(hatch_pitch, 1.0)), mk), self.hatch_ink, hatch_alpha)
                # 그늘이 두꺼운 곳(가장자리에서 안쪽으로 한 번 더 밀어 낸 띠)에는 반대 방향 해칭을 겹쳐 결을 만든다
                deep = self.mul(self.sub(mk, self.shift(mk, lx * d * 1.8, ly * d * 1.8)), mk)
                deep = self.mul(deep, sh)
                self.fill(self.mul(self.mul(deep, self.hatch_mask(hatch_pitch * 1.15, 0.9, 130.0)), mk), self.hatch_ink, hatch_alpha * 0.8)
        if rim:
            lit = self.mul(self.sub(mk, self.shift(mk, -lx * rim, -ly * rim)), mk)
            self.fill(lit, lit_col or OCHRE, 0.9)
        if line:
            ink = line_col or INK
            lm = self.new_mask()
            if pts is not None:
                pp = list(pts) + [pts[0]]
                ImageDraw.Draw(lm).line(self.P(pp), fill=255, width=max(1, int(line * self.ss)), joint='curve')
            else:
                a = np.array(mk) > 127
                e = ndi.distance_transform_edt(a)
                lm = Image.fromarray(((a & (e <= line * self.ss)) * 255).astype(np.uint8))
            if clip is not None:
                lm = self.mul(lm, self.dilate_mask(clip, 1.5))
            self.fill(lm, ink)
            if line >= 1.3 and d:
                # 선 굵기 변주(2차 보정): 램프 반대쪽(그늘 쪽) 안쪽 가장자리만 0.8배 더 굵게
                band = self.mul(self.sub(mk, self.shift(mk, lx * line * 0.85, ly * line * 0.85)), mk)
                if clip is not None:
                    band = self.mul(band, clip)
                self.fill(band, ink, 0.92)
        if silhouette:
            self.mark_U(mk)
        return mk

    def circles_mask(self, circles):
        mk = self.new_mask()
        d = ImageDraw.Draw(mk)
        for (cx, cy, r) in circles:
            P = self.P([(cx - r, cy - r), (cx + r, cy + r)])
            d.ellipse([P[0][0], P[0][1], P[1][0], P[1][1]], fill=255)
        return mk

    def dilate_mask(self, mk, r):
        a = np.array(mk) > 127
        e = ndi.distance_transform_edt(~a)
        return Image.fromarray(((e <= r * self.ss) * 255).astype(np.uint8))

    # --- 바깥 굵은 외곽선(실루엣 합집합 바깥쪽 띠)
    def outer_contour(self, w=3.0, col=INK, extra=None):
        U = self.U if extra is None else ImageChops.lighter(self.U, extra)
        a = np.array(U) > 127
        e = ndi.distance_transform_edt(~a)
        # 경계를 부드럽게: 거리값으로 알파. 2차 보정: 그늘 쪽(램프 반대)은 굵고 램프 쪽은 가늘게
        lx, ly = self.lamp
        a2 = np.roll(np.roll(a, int(round(-lx * 0.9 * self.ss)), axis=1), int(round(-ly * 0.9 * self.ss)), axis=0)
        e2 = ndi.distance_transform_edt(~a2)
        ww = w * self.ss
        al = np.maximum(np.clip(ww * 0.86 - e + 0.5, 0, 1), np.clip(ww * 0.86 - e2 + 0.5, 0, 1)) * (~a)
        mk = Image.fromarray((al * 255).astype(np.uint8))
        self.fill(mk, col)

    def out(self, w=None, h=None, rgb=False, bg=None):
        s, m = self.ss, self.m
        im = self.img.crop((m * s, m * s, (m + self.w) * s, (m + self.h) * s))
        fw, fh = w or self.w, h or self.h
        # 알파 가장자리 검은 번짐을 막으려 미리곱 변환
        a = np.array(im).astype(np.float32)
        al = a[..., 3:4] / 255.0
        a[..., :3] *= al
        pm = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), 'RGBA')
        pm = pm.resize((fw, fh), Image.LANCZOS)
        b = np.array(pm).astype(np.float32)
        al2 = b[..., 3:4] / 255.0
        rgbv = np.where(al2 > 1e-4, b[..., :3] / np.maximum(al2, 1e-4), 0)
        res = np.concatenate([np.clip(rgbv, 0, 255), b[..., 3:4]], axis=2).astype(np.uint8)
        im2 = Image.fromarray(res, 'RGBA')
        if rgb:
            bgc = Image.new('RGB', im2.size, bg or (30, 38, 78))
            bgc.paste(im2, (0, 0), im2)
            return bgc
        return im2


# ------------------------------------------------------------------ 머리
# 프로필: (v, 반폭) v=-1 정수리 ... +1 턱끝. 사람마다 다르다.
PROF = {
    'long':   [(-1.0, 0.0), (-0.93, 0.42), (-0.78, 0.72), (-0.55, 0.90), (-0.25, 0.97), (0.05, 0.96), (0.35, 0.90), (0.62, 0.80), (0.82, 0.62), (0.94, 0.38), (1.0, 0.18)],
    'narrow': [(-1.0, 0.0), (-0.94, 0.44), (-0.80, 0.74), (-0.55, 0.88), (-0.25, 0.90), (0.05, 0.88), (0.35, 0.80), (0.62, 0.66), (0.82, 0.48), (0.94, 0.28), (1.0, 0.12)],
    'round':  [(-1.0, 0.0), (-0.92, 0.50), (-0.78, 0.80), (-0.52, 0.96), (-0.2, 1.0), (0.1, 0.99), (0.4, 0.92), (0.65, 0.80), (0.84, 0.62), (0.95, 0.40), (1.0, 0.22)],
    'heart':  [(-1.0, 0.0), (-0.93, 0.48), (-0.78, 0.80), (-0.52, 0.97), (-0.22, 1.0), (0.1, 0.94), (0.38, 0.82), (0.62, 0.66), (0.82, 0.46), (0.94, 0.24), (1.0, 0.10)],
    'jaw':    [(-1.0, 0.0), (-0.94, 0.46), (-0.80, 0.76), (-0.55, 0.92), (-0.25, 0.95), (0.05, 0.95), (0.35, 0.93), (0.62, 0.88), (0.82, 0.74), (0.94, 0.50), (1.0, 0.30)],
    'square': [(-1.0, 0.0), (-0.93, 0.46), (-0.78, 0.78), (-0.52, 0.93), (-0.2, 0.97), (0.1, 0.97), (0.4, 0.95), (0.66, 0.90), (0.84, 0.76), (0.95, 0.52), (1.0, 0.30)],
}


TILT_ADD = [0.0]


class Head:
    """머리 한 개. u,v 는 머리 안의 정규 좌표(u: 좌우 -1..1 반폭, v: 정수리 -1 .. 턱끝 +1)."""

    def __init__(self, cv, cx, cy, W, H, prof='long', turn=0.5, tilt=0.0, skin=(232, 190, 152), name=''):
        self.cv, self.cx, self.cy, self.W, self.H = cv, cx, cy, W, H
        self.turn, self.tilt = turn, math.radians(tilt + TILT_ADD[0])
        self.prof = PROF[prof]
        self.skin = skin
        self.skin_sh = shade_of(skin, 0.30, (96, 70, 120))
        self.skin_dk = shade_of(skin, 0.5, (70, 50, 100))
        self.name = name

    def pt(self, u, v):
        """머리 좌표 -> 캔버스. 3/4 회전: 이목구비 중심선이 turn 쪽으로 쏠리고 턱이 따라간다."""
        t = self.turn
        # 얼굴 중심선 이동(눈높이 v=0 에서 최대, 정수리·턱에서 줄어든다)
        k = 0.30 * (1 - 0.55 * abs(v)) if abs(v) < 1 else 0.0
        uu = u + t * k * (1 - abs(u) * 0.30)
        x = uu * self.W / 2 + t * self.W * 0.035 * (v + 1) / 2
        y = v * self.H / 2
        c, s = math.cos(self.tilt), math.sin(self.tilt)
        # 턱끝 근처를 축으로 기울인다
        py = y - self.H / 2
        rx = x * c - py * s
        ry = x * s + py * c
        return (self.cx + rx, self.cy + ry + self.H / 2)

    def outline(self):
        R, L = [], []
        t = self.turn
        for v, w in self.prof:
            # 뒤통수 쪽(돌린 방향의 반대)이 조금 넓고 얼굴 쪽 윤곽은 조금 좁다
            wr = w * (1 - 0.07 * t)
            wl = w * (1 + 0.05 * t)
            R.append(self.pt(wr, v))
            L.append(self.pt(-wl, v))
        pts = [R[0]] + R[1:-1] + [R[-1]] + L[-2:0:-1] + [L[0]]
        # 정수리 점은 한 번만
        ring = R[1:] + L[::-1][:-1]
        return ring

    def draw_base(self, d=7.0, ear=True, ear_scale=1.0, ear_out=0.0):
        cv = self.cv
        ring = self.outline()
        self.mask = cv.part(ring, self.skin, d=d, shade_col=self.skin_sh, line=1.5, silhouette=True)
        return self.mask

    def ears(self, scale=1.0, out=0.0, v=0.12):
        """돌린 방향 반대쪽 귀는 보이고 돌린 쪽 귀는 가려진다. out>0 이면 튀어나온 귀(토비)."""
        cv = self.cv
        t = self.turn
        sides = [-1] if t > 0.25 else ([1] if t < -0.25 else [-1, 1])
        for sd in sides:
            near = (sd == -1 and t > 0) or (sd == 1 and t < 0)
            sc = scale * (1.0 if near else 0.85)
            ux = sd * (0.93 + out)
            c = self.pt(ux, v)
            ew, eh = self.W * 0.075 * sc, self.H * 0.115 * sc
            cx, cy = c
            ex = cx + sd * ew * 0.25
            pts = [(ex - sd * ew * 0.9, cy - eh * 0.9), (ex + sd * ew * 0.3, cy - eh * 0.95), (ex + sd * ew * 1.15, cy - eh * 0.15),
                   (ex + sd * ew * 0.7, cy + eh * 0.85), (ex - sd * ew * 0.4, cy + eh * 0.95), (ex - sd * ew * 0.9, cy + eh * 0.5)]
            cv.part(pts, self.skin, d=0, line=1.4, silhouette=True)
            cv.line([(ex - sd * ew * 0.1, cy - eh * 0.45), (ex + sd * ew * 0.55, cy - eh * 0.05), (ex + sd * ew * 0.15, cy + eh * 0.5)], self.skin_dk, 1.1)

    # --- 이목구비
    def face_anchor(self):
        return self.turn * 0.30

    def eye(self, side, mood='calm', rx=None, ry=None, v=-0.04, color=(34, 28, 44), sep=0.40, lash=True, up=0.0):
        """side -1: 화면 왼쪽 눈(돌린 방향 반대, 가까운 눈), +1: 화면 오른쪽 눈."""
        cv = self.cv
        uc = self.face_anchor()
        near = (side == -1 and self.turn >= 0) or (side == 1 and self.turn < 0)
        u = uc + side * sep * (1.0 if near else 0.90)
        cx, cy = self.pt(u, v)
        r0 = self.W * 0.058
        if mood == 'doze':
            rx_ = (rx or r0) * (1.0 if near else 0.88)
            cv.shape(ribbon([(cx - rx_ * 1.1, cy - 0.6), (cx, cy + rx_ * 0.55), (cx + rx_ * 1.1, cy - 0.6)], 0.6, 0.6, 1.7, n=6), INK, smooth=False)
            return (cx, cy)
        rx = (rx or r0) * (1.0 if near else 0.88)
        ry = (ry or r0 * 0.66)
        if mood == 'caught':
            ry *= 1.55
            rx *= 1.06
        if mood == 'down':
            ry *= 0.62
            cy += 1.4
        # 흰자(깜짝일 때만, 아주 연하게) + 검은 눈동자
        if mood == 'caught':
            cv.shape(self.ell_pts(cx, cy, rx * 1.18, ry * 1.12), (238, 232, 226), smooth=False)
        cv.shape(self.ell_pts(cx, cy + 0.2, rx * (0.82 if mood == 'caught' else 1.0), ry * (1.0 if mood == 'caught' else 1.0)), color, smooth=False)
        # 빛 한 점
        hx = cx + (-1) * rx * 0.30
        hy = cy - ry * 0.35
        cv.shape(self.ell_pts(hx, hy, max(0.8, rx * 0.20), max(0.8, rx * 0.20)), (250, 246, 240), smooth=False, alpha=0.95)
        # 윗눈꺼풀 선 (눈보다 살짝 길게, 바깥 꼬리 올림)
        outer = -side
        lid = [(cx - rx * 1.15 * (-outer if False else 1), cy)]
        a = (cx - rx * 1.1, cy + ry * 0.15)
        b = (cx, cy - ry * 1.18)
        c_ = (cx + rx * 1.1, cy + ry * 0.05)
        # 바깥 눈꼬리 쪽을 살짝 올린다
        if side == -1:
            a = (a[0] - rx * 0.12, a[1] - ry * 0.35)
        else:
            c_ = (c_[0] + rx * 0.12, c_[1] - ry * 0.35)
        cv.shape(ribbon([a, b, c_], 0.5, 0.5, 1.5, n=6), INK, smooth=False)
        return (cx, cy)

    @staticmethod
    def ell_pts(cx, cy, rx, ry, n=28):
        return [(cx + rx * math.cos(2 * math.pi * k / n), cy + ry * math.sin(2 * math.pi * k / n)) for k in range(n)]

    def brow(self, side, col, w=1.8, arch=1.0, v=-0.30, length=0.30, lift=0.0, thick=1.0, bushy=False, outline=False):
        cv = self.cv
        uc = self.face_anchor()
        near = (side == -1 and self.turn >= 0) or (side == 1 and self.turn < 0)
        u = uc + side * 0.40 * (1.0 if near else 0.90)
        L = length * (1.0 if near else 0.88)
        yo = -lift
        p0 = self.pt(u - L * 0.92, v + 0.03 + (0.0 if side == -1 else 0.0))
        p1 = self.pt(u - L * 0.1, v - 0.03 * arch)
        p2 = self.pt(u + L * 0.95, v + 0.02 + 0.05 * (1 if side == 1 else 0))
        if side == -1:
            # 바깥(왼쪽)이 낮아지고 안쪽이 높다
            p0 = self.pt(u - L * 0.95, v + 0.04)
            p2 = self.pt(u + L * 0.9, v - 0.02)
        else:
            p0 = self.pt(u - L * 0.9, v - 0.02)
            p2 = self.pt(u + L * 0.95, v + 0.04)
        pts = [(p0[0], p0[1] + yo), (p1[0], p1[1] + yo - 1.0 * arch), (p2[0], p2[1] + yo)]
        rb = ribbon(pts, w * 0.45 * thick, w * 0.30 * thick, w * thick, n=8)
        if outline:
            cv.shape(rb, col, smooth=False)
            cv.line(rb, INK, 0.8, closed=True, smooth=False)
        else:
            cv.shape(rb, col, smooth=False)

    def nose(self, v=0.22, size=1.0, col=None):
        """코: 덩어리가 아니라 빛이 닿는 쪽의 쐐기와 밑 선."""
        cv = self.cv
        uc = self.face_anchor()
        t = self.turn
        s = self.W / 100.0 * size
        top = self.pt(uc + 0.02, v - 0.30)
        tip = self.pt(uc + t * 0.20 + 0.0, v + 0.02)
        base = self.pt(uc + t * 0.07 - 0.02, v + 0.09)
        wing = self.pt(uc + t * 0.20 + (0.16 if t >= 0 else -0.16), v + 0.07)
        sh = col or self.skin_sh
        # 그늘 쪽 코옆 면
        cv.shape([top, (top[0] + (4 if t >= 0 else -4) * s, top[1] + 8 * s), (tip[0] + (2.5 if t >= 0 else -2.5) * s, tip[1] - 1 * s), tip, base], sh, smooth=True, n=6, alpha=0.9)
        # 밑선(콧구멍 쪽 갈고리)
        cv.line([top, (tip[0] - (1.5 if t >= 0 else -1.5) * s, tip[1] - 3 * s), tip, wing], mix(INK, self.skin_dk, 0.35), 1.3, smooth=True, n=6)

    def mouth(self, v=0.58, mood='calm', w=0.34, col=(120, 62, 66), smile=0.5):
        cv = self.cv
        uc = self.face_anchor()
        t = self.turn
        if mood == 'caught':
            cx, cy = self.pt(uc + t * 0.04, v + 0.02)
            rr = self.W * 0.030          # 2차: 동그란 O 가 아니라 작고 납작한 '헉' 입(놀란 표정이 비명처럼 읽히지 않게)
            cv.shape(self.ell_pts(cx, cy, rr * 1.25, rr * 0.85), (70, 32, 44), smooth=False)
            cv.line(self.ell_pts(cx, cy, rr * 1.25, rr * 0.85), INK, 0.8, closed=True, smooth=False)
            return
        a = self.pt(uc - w / 2 + t * 0.05, v - 0.01 * smile)
        m = self.pt(uc + t * 0.05, v + 0.035)
        b = self.pt(uc + w / 2 + t * 0.07, v - 0.03 * smile - 0.01)
        cv.shape(ribbon([a, m, b], 0.5, 0.7, 1.8, n=6), (88, 44, 56), smooth=False)
        # 입꼬리 점
        cv.line([(b[0] + 0.6, b[1] - 1.8), (b[0] + 0.9, b[1] + 0.2)], (88, 44, 56), 0.9)

    def cheek(self, side, a=0.22):
        cv = self.cv
        uc = self.face_anchor()
        u = uc + side * 0.52
        cx, cy = self.pt(u, 0.30)
        cv.shape(self.ell_pts(cx, cy, self.W * 0.085, self.W * 0.055), (226, 120, 110), smooth=False, alpha=a)


# ------------------------------------------------------------------ 배경(초상용)
def lamp_glow(cv, cx, cy, r, strength=0.42, col=OCHRE):
    """램프 빛무리: 램프 쪽 한 덩이. 번지는 그라디언트 한 장."""
    s, m = cv.ss, cv.m
    H, W = cv.H, cv.W
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    d = np.hypot(xx - (cx + m) * s, yy - (cy + m) * s) / (r * s)
    a = np.clip(1.0 - d, 0, 1) ** 1.7 * strength
    mk = Image.fromarray((a * 255).astype(np.uint8))
    cv.fill(mk, col)


def portrait_bg(cv, who, lampx=-1, glow=(40, 40), props=None, wall_t=0.13):
    """벽(램프 쪽이 밝다) + 사람마다 다른 소품(벽과 같은 계열, 대비 낮게) + 램프 빛 + 그늘 쪽 해칭(점점 옅어짐)."""
    acc = ACCENT[who]
    wall = mix((30, 38, 78), acc, wall_t)
    s_, m_ = cv.ss, cv.m
    H, W = cv.H, cv.W
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    gx = (xx / W) if lampx > 0 else (1 - xx / W)          # 램프 쪽이 1
    gy = yy / H
    k = 0.80 + 0.34 * gx - 0.10 * gy
    base = np.array(wall, np.float32)[None, None, :] * k[..., None]
    cv.img.paste(Image.fromarray(np.clip(base, 0, 255).astype(np.uint8), 'RGB').convert('RGBA'), (0, 0))
    if props:
        props(cv, wall)
    lamp_glow(cv, glow[0], glow[1], 240, 0.50)
    # 그늘 쪽 해칭: 램프 반대쪽으로 갈수록 진하다(가장자리가 딱 끊기지 않게)
    ramp = np.clip((0.62 - gx) / 0.42, 0, 1)
    hm = np.array(cv.hatch_mask(5.0, 1.1, 38)).astype(np.float32) / 255.0
    mk = Image.fromarray((hm * ramp * 255).astype(np.uint8))
    cv.fill(mk, (14, 18, 44), 0.55)
    return wall


def _rect(cv, x0, y0, x1, y1, col, a=1.0):
    cv.shape([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], col, smooth=False, alpha=a)


def props_hale(cv, wall):
    """서가: 책 등이 줄지어 있다."""
    lt = mix(wall, (120, 130, 190), 0.16)
    dk = mix(wall, (8, 10, 30), 0.35)
    _rect(cv, 196, -10, 330, 330, dk)
    import random
    rnd = random.Random(7)
    for row, y in enumerate((20, 88, 156, 224)):
        _rect(cv, 196, y + 56, 330, y + 62, mix(wall, (150, 110, 70), 0.30))
        x = 200
        while x < 328:
            w = rnd.randint(7, 14)
            hh = rnd.randint(34, 52)
            c = mix(wall, rnd.choice([(150, 90, 100), (90, 130, 150), (170, 150, 90), (110, 100, 160)]), 0.30)
            _rect(cv, x, y + 56 - hh, x + w, y + 56, c)
            x += w + 1


def props_oscar(cv, wall):
    """작업실 벽의 연장 걸이판."""
    dk = mix(wall, (8, 10, 30), 0.30)
    _rect(cv, -10, 0, 150, 330, dk)
    for k, x in enumerate((24, 52, 82, 112)):
        cv.line([(x, 40), (x, 40 + 40 + (k % 2) * 30)], mix(wall, (170, 180, 200), 0.35), 4)
        cv.shape(Head.ell_pts(x, 40, 4, 4), mix(wall, (170, 180, 200), 0.35), smooth=False)
    cv.line([(16, 150), (130, 150)], mix(wall, (170, 180, 200), 0.25), 3)
    for x in (30, 66, 102):
        _rect(cv, x, 150, x + 12, 186, mix(wall, (170, 140, 90), 0.35))


def props_hannah(cv, wall):
    """부엌 선반에 매단 구리 냄비."""
    cu = mix(wall, (200, 130, 80), 0.42)
    cv.line([(190, 24), (320, 24)], mix(wall, (170, 150, 120), 0.3), 4)
    for x, r in ((214, 22), (262, 26), (312, 20)):
        cv.line([(x, 24), (x, 42)], cu, 2)
        cv.shape(Head.ell_pts(x, 62, r, r * 0.84), cu, smooth=False)
        cv.shape(Head.ell_pts(x, 62, r * 0.7, r * 0.5), mix(cu, (10, 10, 20), 0.5), smooth=False)
    _rect(cv, 196, 120, 330, 126, mix(wall, (150, 110, 70), 0.3))
    for x in (206, 236, 270, 300):
        cv.shape([(x, 96), (x + 16, 96), (x + 16, 120), (x, 120)], mix(wall, (160, 200, 210), 0.28), smooth=False)


def props_maya(cv, wall):
    """서고 칸칸이: 말아 둔 지도."""
    dk = mix(wall, (8, 10, 30), 0.28)
    _rect(cv, -10, 0, 128, 330, dk)
    for r in range(5):
        for c in range(3):
            x0, y0 = 4 + c * 40, 10 + r * 52
            _rect(cv, x0, y0, x0 + 36, y0 + 46, mix(wall, (8, 10, 30), 0.5))
            cv.shape(Head.ell_pts(x0 + 18, y0 + 26, 12, 12), mix(wall, (230, 215, 170), 0.30), smooth=False)
            cv.shape(Head.ell_pts(x0 + 18, y0 + 26, 4, 4), mix(wall, (8, 10, 30), 0.5), smooth=False)


def props_toby(cv, wall):
    """괘종시계(토비가 소리를 세는 시계)."""
    cs = mix(wall, (120, 80, 60), 0.30)
    _rect(cv, 214, -10, 308, 330, cs)
    cv.shape(Head.ell_pts(262, 70, 34, 34), mix(wall, (232, 220, 180), 0.34), smooth=False)
    cv.line(Head.ell_pts(262, 70, 34, 34), mix(wall, (30, 20, 30), 0.5), 2.4, closed=True, smooth=False)
    cv.line([(262, 70), (262, 46)], mix(wall, (30, 20, 30), 0.6), 2.4)
    cv.line([(262, 70), (278, 78)], mix(wall, (30, 20, 30), 0.6), 2.4)
    _rect(cv, 238, 128, 286, 250, mix(wall, (8, 10, 30), 0.4))
    cv.line([(262, 128), (262, 232)], mix(wall, (210, 170, 90), 0.4), 2)
    cv.shape(Head.ell_pts(262, 232, 9, 9), mix(wall, (210, 170, 90), 0.4), smooth=False)


def props_finn(cv, wall):
    """파출소 문틀과 걸린 각등."""
    dk = mix(wall, (8, 10, 30), 0.30)
    _rect(cv, -10, -10, 96, 330, dk)
    _rect(cv, 10, 30, 80, 150, mix(wall, (140, 170, 210), 0.22))
    cv.line([(45, 30), (45, 150)], dk, 3)
    cv.line([(10, 90), (80, 90)], dk, 3)
    cv.line([(262, -4), (262, 28)], mix(wall, (170, 170, 150), 0.3), 2)
    _rect(cv, 252, 28, 272, 56, mix(wall, (120, 130, 140), 0.3))
    cv.shape([(256, 32), (268, 32), (268, 52), (256, 52)], mix(wall, OCHRE, 0.28), smooth=False)


def props_detective(cv, wall):
    """비 오는 창."""
    _rect(cv, 206, 10, 320, 210, mix(wall, (120, 150, 200), 0.22))
    for x in (244, 282):
        _rect(cv, x - 2, 10, x + 2, 210, mix(wall, (8, 10, 30), 0.5))
    _rect(cv, 206, 108, 320, 112, mix(wall, (8, 10, 30), 0.5))
    for k in range(10):
        x = 214 + k * 11
        cv.line([(x, 20 + (k * 17) % 40), (x - 8, 70 + (k * 17) % 40)], mix(wall, (200, 220, 250), 0.3), 1.2, smooth=False)


def frame_ring(cv, who):
    """초상 둘레의 얇은 사람색 테두리(원형 자르기에서도 사람 구분)."""
    acc = ACCENT[who]
    pass


# ------------------------------------------------------------------ 몸통 공용
def body_shape(cv, col, pts, d=14, hatch=True, line=1.6, rim=2.4, dark=0.36, **kw):
    return cv.part(pts, col, d=d, hatch=hatch, line=line, rim=rim, dark=dark, **kw)


def neck(cv, h, w=0.46, top=0.55, bottom=212, col=None):
    """목: 턱 밑에서 옷깃까지. 턱이 드리우는 그늘."""
    col = col or h.skin
    a = h.pt(-w, top)
    b = h.pt(w, top)
    nl = (a[0] + 3, bottom)
    nr = (b[0] - 2, bottom)
    pts = [(a[0] + 4, a[1]), (b[0] - 4, b[1]), (nr[0] + 4, nr[1]), (nl[0] - 4, nl[1])]
    mk = cv.M(pts, smooth=False)
    cv.fill(mk, col)
    # 턱 그림자
    chin = h.pt(0.0, 1.0)
    sh = cv.M([(a[0], a[1] - 4), (b[0], b[1] - 4), (b[0] + 2, chin[1] + 26), (a[0] - 2, chin[1] + 26)], smooth=False)
    shd = cv.shift(cv.M(h.outline()), 3 * cv.lamp[0] * -1, 12)
    cv.fill(cv.mul(shd, mk), h.skin_sh)
    cv.line([(a[0] + 4, a[1] + 4), (nl[0] - 3, nl[1])], INK, 1.3, smooth=False)
    cv.line([(b[0] - 4, b[1] + 4), (nr[0] + 3, nr[1])], INK, 1.3, smooth=False)
    cv.mark_U(mk)
    return mk


# ------------------------------------------------------------------ 손·소매(관 하나로 그린다: 관절 구슬 없음)
def tube(cv, pts, w, col, ink_w=1.5, d=0, smooth=True, clip=None, silhouette=True, cap=True):
    """굵기 w 의 둥근 관. 바깥을 잉크로 한 겹 더 굵게 깔고 위에 색을 얹는다(손가락·소매)."""
    ink = cv.line(pts, INK, w + ink_w * 2, smooth=smooth, clip=clip)
    mk = cv.line(pts, col, w, smooth=smooth, clip=clip)
    if d:
        lx, ly = cv.lamp
        sh = cv.mul(cv.sub(mk, cv.shift(mk, lx * d, ly * d)), mk)
        cv.fill(sh, shade_of(col, 0.3))
    if silhouette:
        cv.mark_U(ink)
    return mk


def hand(cv, x, y, rot=0.0, size=1.0, skin=(226, 184, 150), flip=1, curl=0.0):
    """손: 손바닥 덩이 + 손가락 네 개 + 엄지. rot: 도(0=손가락이 위). 좌표 (x,y)=손목."""
    s = size
    a = math.radians(rot)
    ca, sa = math.cos(a), math.sin(a)

    def T(px, py):
        px *= flip
        return (x + (px * ca - py * sa) * s, y + (px * sa + py * ca) * s)
    sk = skin
    # 손가락 (손바닥 위쪽에서 부채꼴)
    fing = [((-6.0, -14), (-8.5, -29 + curl * 6)), ((-2.0, -16), (-3.0, -33 + curl * 7)), ((2.4, -16), (3.2, -32 + curl * 7)), ((6.4, -13), (8.8, -26 + curl * 6))]
    for (a0, a1) in fing:
        tube(cv, [T(*a0), T(*a1)], 5.0 * s, sk, ink_w=1.2, smooth=False)
    # 엄지
    tube(cv, [T(-9, -4), T(-14.5, -15 + curl * 3)], 5.6 * s, sk, ink_w=1.2, smooth=False)
    # 손바닥
    palm = [T(-10, 4), T(-11, -8), T(-8, -18), T(0, -20), T(9, -17), T(11, -8), T(9, 4), T(0, 8)]
    cv.part(palm, sk, d=3.5 * s, line=1.3, shade_col=shade_of(sk, 0.3, (96, 70, 120)), silhouette=True)
    # 손가락 사이 선
    for xx in (-4.0, 0.2, 4.4):
        cv.line([T(xx, -19), T(xx - 0.3, -9)], mix(INK, sk, 0.35), 0.9, smooth=False)


def hand_fold(cv, x, y, skin, flip=1, s=1.0, rot=0.0):
    """포갠 손 하나: 손등 덩이 + 손가락 네 개(마디 선 둘씩) + 엄지. 손가락은 +x(flip=-1 이면 -x) 쪽으로 아래로 접힌다."""
    a = math.radians(rot)
    ca, sa = math.cos(a), math.sin(a)

    def T(px, py):
        px *= flip
        return (x + (px * ca - py * sa) * s, y + (px * sa + py * ca) * s)
    sk = skin
    back = [T(-24, -8), T(-10, -15), T(10, -14), T(22, -9), T(24, 5), T(8, 10), T(-14, 9), T(-24, 2)]
    cv.part(back, sk, d=3, line=1.3, shade_col=shade_of(sk, 0.3, (96, 70, 120)), silhouette=False, n=6)
    # 손가락: 손등 앞쪽 가장자리에서 아래·앞으로 굽어 내려온다(세 마디)
    for k, (fy, ln) in enumerate(((-9, 17), (-3, 20), (3, 19), (8.5, 15))):
        p0 = T(18, fy)
        p1 = T(18 + ln * 0.55, fy + 2.0)
        p2 = T(18 + ln, fy + 5.5)
        tube(cv, [p0, p1, p2], 6.0 * s, sk, ink_w=1.1, smooth=True, silhouette=False)
        cv.line([T(18 + ln * 0.34, fy - 2.3), T(18 + ln * 0.36, fy + 2.6)], mix(INK, sk, 0.4), 0.8, smooth=False, alpha=0.9)
    # 마디(손등 쪽 세 줄)
    for kx in (9, 14):
        cv.line([T(kx, -12), T(kx + 0.5, 6)], mix(INK, sk, 0.5), 0.8, smooth=False, alpha=0.8)
    # 엄지
    tube(cv, [T(-6, -13), T(4, -17), T(14, -15)], 6.4 * s, sk, ink_w=1.1, smooth=True, silhouette=False)


def sleeve(cv, pts, w, col, cuff=None, d=8, hatch=True):
    """소매: 어깨 쪽에서 손목까지 한 덩이로 굵은 관. 끝에 소맷동 띠."""
    mk = tube(cv, pts, w, col, ink_w=1.5, d=d)
    if hatch:
        pass
    if cuff:
        a, b = pts[-2], pts[-1]
        dx, dy = b[0] - a[0], b[1] - a[1]
        L = math.hypot(dx, dy) or 1
        ux, uy = dx / L, dy / L
        c0 = (b[0] - ux * 9, b[1] - uy * 9)
        tube(cv, [c0, b], w + 1.5, cuff, ink_w=1.2, smooth=False)
    return mk


def arm_poly(cv, pts, widths, col, cuff=None, d=8, hatch=True, trim=0.85, line=1.6, crease=True):
    """어깨 -> 팔꿈치 -> 손목으로 굵기가 줄어드는 팔(2차 보정). pts = [어깨, 팔꿈치, 손목], widths = (어깨, 팔꿈치, 손목).
    관 하나(균일한 굵기·끝마다 잉크 고리)로 그리면 몸에서 떨어진 막대처럼 읽힌다. 위팔·아래팔 두 사다리꼴 + 팔꿈치 원을 합친
    하나의 면으로 채우고, 어깨 둘레(반경 trim*어깨굵기/2)에는 잉크를 두지 않아 몸통과 이어지게 한다."""
    w0, wm, w1 = widths
    S, E, Wr = pts
    mk = cv.M(ribbon([S, E], w0, wm, (w0 + wm) / 2, n=2), smooth=False)
    mk = ImageChops.lighter(mk, cv.M(ribbon([E, Wr], wm, w1, (wm + w1) / 2, n=2), smooth=False))
    mk = ImageChops.lighter(mk, cv.circles_mask([(E[0], E[1], wm / 2.0), (S[0], S[1], w0 / 2.0)]))
    cv.part_m(mk, col, d=d, hatch=hatch, line=0, silhouette=True, hatch_alpha=0.7)
    a_ = np.array(mk) > 127
    e_ = ndi.distance_transform_edt(a_)
    ring = a_ & (e_ <= line * cv.ss)
    yy, xx = np.mgrid[0:cv.H, 0:cv.W]
    sx, sy = (S[0] + cv.m) * cv.ss, (S[1] + cv.m) * cv.ss
    far = np.hypot(xx - sx, yy - sy) > trim * w0 / 2.0 * cv.ss
    cv.fill(Image.fromarray(((ring & far) * 255).astype(np.uint8)), INK)
    if cuff:
        a, b = E, Wr
        dx, dy = b[0] - a[0], b[1] - a[1]
        L = math.hypot(dx, dy) or 1.0
        ux, uy = dx / L, dy / L
        nx, ny = -uy, ux
        hw = w1 / 2.0 + 1.6
        c0 = (b[0] - ux * 9, b[1] - uy * 9)
        band = [(c0[0] + nx * (hw - 0.6), c0[1] + ny * (hw - 0.6)), (b[0] + nx * hw, b[1] + ny * hw), (b[0] - nx * hw, b[1] - ny * hw), (c0[0] - nx * (hw - 0.6), c0[1] - ny * (hw - 0.6))]
        cv.part(band, cuff, smooth=False, d=2, line=1.3, silhouette=False)
    if crease:
        e = pts[1]
        a, b = pts[0], pts[2]
        v1 = (a[0] - e[0], a[1] - e[1])
        v2 = (b[0] - e[0], b[1] - e[1])
        n1 = math.hypot(*v1) or 1.0
        n2 = math.hypot(*v2) or 1.0
        bis = (v1[0] / n1 + v2[0] / n2, v1[1] / n1 + v2[1] / n2)
        nb = math.hypot(*bis) or 1.0
        bx, by = bis[0] / nb, bis[1] / nb
        for k in (-1, 0, 1):
            ox, oy = -by * k * 5.0, bx * k * 5.0
            cv.line([(e[0] + bx * 2 + ox, e[1] + by * 2 + oy), (e[0] + bx * 9 + ox * 1.3, e[1] + by * 9 + oy * 1.3)], mix(INK, col, 0.35), 1.0, alpha=0.8)
    return mk


# ------------------------------------------------------------------ 공용 얼굴 손질
def face_clip(cv, h):
    return cv.M(h.outline())


def hair_cast(cv, h, hm, dx=1.5, dy=5.0, a=0.6):
    """머리카락이 이마에 드리우는 그늘(머리카락 자리는 뺀다)."""
    cast = cv.sub(cv.mul(cv.shift(hm, dx, dy), face_clip(cv, h)), hm)
    cv.fill(cast, h.skin_sh, a)


def raise_hand(cv, h, spec):
    pass


def scallop_pts(cx, cy, rx, ry, a0, a1, n, amp, phase=0.0):
    """타원 호를 따라 둥근 돌기가 이어지는 점열(곱슬머리·번 가장자리)."""
    out = []
    for k in range(n * 6 + 1):
        t = k / float(n * 6)
        a = math.radians(a0 + (a1 - a0) * t)
        bump = amp * abs(math.sin(math.pi * (t * n + phase)))
        out.append((cx + (rx + bump) * math.cos(a), cy + (ry + bump) * math.sin(a)))
    return out


# ------------------------------------------------------------------ 헤일(66, 흰머리·콧수염, 격식)
def build_hale(cv, mood='calm'):
    caught = mood == 'caught'
    cv.lamp = (-1.0, -0.35)
    skin = (226, 184, 150)
    cx = 150
    coat, vest, shirt, cravat = (52, 66, 90), (112, 70, 92), (232, 226, 210), (150, 112, 212)
    up = 8 if caught else 0                      # 놀라면 어깨가 올라간다
    h = Head(cv, cx + 4, 118 - (3 if caught else 0), 106, 136, 'long', turn=0.42, tilt=-2.5, skin=skin, name='hale')
    body = [(124, 198 - up), (94, 204 - up), (54, 214 - up), (22, 234 - up), (6, 274), (2, 390), (326, 390), (304, 300), (286, 250 - up), (254, 222 - up), (216, 208 - up), (186, 198 - up), (152, 194 - up)]
    neck(cv, h, bottom=216 - up)
    jacket = cv.part(body, coat, d=18, hatch=True, line=1.6, rim=2.6)
    vp = [(122, 208 - up), (152, 246 - up), (186, 210 - up), (214, 222), (226, 390), (84, 390), (94, 272)]
    cv.part(vp, vest, d=12, hatch=True, line=1.4, clip=jacket, silhouette=False)
    for (bx, by) in ((150, 282), (150, 318)):
        cv.shape(Head.ell_pts(bx, by, 3.2, 3.2), (214, 176, 96), smooth=False, clip=jacket)
        cv.line(Head.ell_pts(bx, by, 3.2, 3.2), INK, 0.8, closed=True, smooth=False)
    lapL = [(130, 202 - up), (106, 208 - up), (90, 232 - up), (108, 262), (136, 304), (150, 336), (148, 262), (140, 232)]
    lapR = [(176, 200 - up), (200, 206 - up), (214, 230 - up), (200, 262), (176, 300), (160, 336), (160, 262), (166, 232)]
    lc = mix(coat, (10, 14, 30), 0.18)
    cv.part(lapL, lc, d=6, line=1.5, silhouette=False, clip=jacket)
    cv.part(lapR, lc, d=6, line=1.5, silhouette=False, clip=jacket)
    colw = [(124, 190 - up), (150, 206 - up), (146, 226 - up), (116, 212 - up)]
    colr = [(184, 190 - up), (158, 206 - up), (162, 226 - up), (192, 212 - up)]
    cv.part(colw, shirt, d=0, line=1.3, silhouette=False)
    cv.part(colr, shirt, d=0, line=1.3, silhouette=False)
    cv.part([(142, 212 - up), (164, 212 - up), (168, 232 - up), (178, 266 - up), (154, 280 - up), (132, 264 - up), (140, 236 - up)], cravat, d=10, line=1.5, silhouette=False)
    cv.line([(150, 224 - up), (156, 272 - up)], mix(cravat, INK, 0.45), 1.0)
    cv.shape(Head.ell_pts(155, 244 - up, 3.4, 3.4), (232, 214, 150), smooth=False)
    # 머리
    hair_ = (228, 230, 240)
    h.draw_base(d=11)
    h.ears()
    pt = h.pt
    uc = h.face_anchor()
    hair = [pt(-0.98, 0.16), pt(-1.13, -0.32), pt(-1.10, -0.74), pt(-0.82, -1.08), pt(-0.40, -1.28), pt(0.10, -1.36), pt(0.58, -1.26), pt(0.98, -1.00), pt(1.12, -0.58), pt(1.02, -0.08), pt(0.94, 0.20),
            pt(0.84, -0.04), pt(0.86, -0.34), pt(0.70, -0.52), pt(0.56, -0.60), pt(0.40, -0.74), pt(0.22, -0.66), pt(0.02, -0.78), pt(-0.20, -0.66), pt(-0.40, -0.62), pt(-0.58, -0.50), pt(-0.80, -0.42), pt(-0.90, -0.12)]
    hair_cast(cv, h, cv.M(hair, n=8))
    for sd in (-1, 1):
        a = pt(uc + sd * 0.26 + h.turn * 0.1, 0.30)
        b = pt(uc + sd * 0.40 + h.turn * 0.12, 0.58)
        cv.line([a, ((a[0] + b[0]) / 2 + sd * 1.0, (a[1] + b[1]) / 2), b], h.skin_dk, 1.0, alpha=0.8)
    h.eye(-1, mood, sep=0.42)
    h.eye(1, mood, sep=0.42)
    for sd in (-1, 1):
        c = pt(uc + sd * 0.42 * (1 if sd == -1 else 0.9), 0.14)
        cv.line([(c[0] - 4, c[1]), (c[0], c[1] + 1.2), (c[0] + 4, c[1])], h.skin_dk, 0.9, alpha=0.7)
    h.nose(size=1.0, v=0.20)
    lift = 5.0 if caught else 0.0
    for sd in (-1, 1):
        h.brow(sd, (238, 238, 248), 4.8, arch=1.5 if caught else 0.9, v=-0.30, length=0.34, lift=lift, outline=True)
    if caught:
        cx2, cy2 = pt(uc + h.turn * 0.04, 0.62)
        cv.shape(Head.ell_pts(cx2, cy2, 4.2, 5.4), (70, 32, 44), smooth=False)
    mu = [pt(uc - 0.56, 0.52), pt(uc - 0.38, 0.38), pt(uc - 0.08, 0.34), pt(uc + 0.28, 0.38), pt(uc + 0.56, 0.52), pt(uc + 0.44, 0.68), pt(uc + 0.12, 0.58), pt(uc - 0.18, 0.70), pt(uc - 0.46, 0.66)]
    cv.part(mu, (216, 218, 230), d=3.2, line=1.2, shade_col=(168, 174, 202), silhouette=False, n=6)
    hm = cv.part(hair, hair_, d=9, line=1.5, shade_col=(176, 182, 210), rim=2.2, silhouette=True, n=8)
    hl = [pt(-0.80, -1.00), pt(-0.34, -1.22), pt(0.30, -1.28), pt(0.80, -1.08), pt(0.34, -1.12), pt(-0.20, -1.06)]
    cv.shape(hl, (252, 252, 255), alpha=0.92, clip=hm, n=6)
    if caught:
        # 가슴에 손: 오른쪽 아래 소매에서 올라온다
        sleeve(cv, [(330, 392), (262, 350), (206, 300)], 40, coat, cuff=shirt)
        hand(cv, 204, 298, rot=-52, size=1.5, skin=skin, flip=-1)
    return h


def h_face_clip(cv, h):
    return face_clip(cv, h)


def eyes_std(h, mood, sep=0.40, r=None):
    h.eye(-1, mood, sep=sep, rx=r)
    h.eye(1, mood, sep=sep, rx=r)


# ------------------------------------------------------------------ 오스카(34, 가볍고 빠름, 짧은 어두운 머리·단단한 턱)
OSCAR_TIE = (58, 148, 136)        # 2차 보정: 한 단계 눌러 둔 청록(고리 색 #3FC4B0 은 그대로 UI 에서 쓴다)


def build_oscar(cv, mood='calm'):
    caught = mood == 'caught'
    cv.lamp = (1.0, -0.35)
    skin = (226, 188, 152)
    shirt, tie, brace = (236, 228, 208), OSCAR_TIE, (70, 54, 72)
    up = 8 if caught else 0
    h = Head(cv, 156, 132 - (2 if caught else 0), 94, 120, 'jaw', turn=-0.48, tilt=3.0, skin=skin, name='oscar')
    body = [(138, 198 - up), (108, 206 - up), (74, 218 - up), (46, 240 - up), (32, 282), (28, 392), (302, 392), (296, 302), (274, 250 - up), (244, 222 - up), (208, 208 - up), (176, 198 - up)]
    neck(cv, h, bottom=218 - up, w=0.54)
    sh = cv.part(body, shirt, d=16, hatch=True, line=1.6, rim=2.6)
    # 멜빵
    for (x0, x1) in ((96, 90), (226, 232)):
        pts = [(x0 - 9, 206 - up), (x0 + 9, 208 - up), (x1 + 10, 392), (x1 - 10, 392)]
        cv.part(pts, brace, d=5, line=1.3, clip=sh, silhouette=False, smooth=False)
    # 셔츠 앞여밈 선 + 단추
    cv.line([(160, 232 - up), (162, 392)], mix(shirt, INK, 0.45), 1.2, clip=sh)
    for by in (300, 350):
        cv.shape(Head.ell_pts(160, by, 2.6, 2.6), (200, 192, 170), smooth=False, clip=sh)
    # 옷깃(열린 목깃) + 넥타이
    colL = [(142, 192 - up), (150, 212 - up), (132, 236 - up), (112, 214 - up), (126, 196 - up)]
    colR = [(172, 192 - up), (162, 212 - up), (186, 236 - up), (206, 214 - up), (190, 196 - up)]
    cv.part(colL, shirt, d=3, line=1.4, silhouette=False, shade_col=(206, 198, 180))
    cv.part(colR, shirt, d=3, line=1.4, silhouette=False, shade_col=(206, 198, 180))
    cv.part([(150, 214 - up), (166, 214 - up), (170, 226 - up), (176, 290), (160, 304), (144, 290), (150, 226 - up)], tie, d=7, line=1.5, silhouette=False, hatch=True)
    cv.part([(150, 212 - up), (166, 212 - up), (168, 226 - up), (148, 226 - up)], mix(tie, INK, 0.2), d=0, line=1.4, silhouette=False)
    h.draw_base(d=11)
    h.ears(scale=1.05)
    pt = h.pt
    uc = h.face_anchor()
    # 짧은 머리: 옆가르마를 오른쪽(램프 쪽)으로 넘긴 낮은 덩어리. 귀가 보이고 부피가 작다.
    hair = [pt(-0.96, -0.10), pt(-1.06, -0.40), pt(-1.02, -0.80), pt(-0.76, -1.08), pt(-0.30, -1.22), pt(0.24, -1.24), pt(0.72, -1.10), pt(1.02, -0.78), pt(1.06, -0.36), pt(0.98, -0.06),
            pt(0.90, -0.32), pt(0.74, -0.52), pt(0.52, -0.62), pt(0.30, -0.70), pt(0.04, -0.82), pt(-0.20, -0.82), pt(-0.46, -0.66), pt(-0.74, -0.46), pt(-0.88, -0.26)]
    hmask = cv.M(hair, n=8)
    hair_cast(cv, h, hmask, 1.0, 3.6, 0.5)
    # 턱·뺨 그늘(까칠한 수염 자국): 얼굴 아래 절반에 옅은 그늘 + 점
    fm = face_clip(cv, h)
    sub = cv.M([pt(-1.1, 0.34), pt(-0.5, 0.46), pt(uc - 0.30, 0.50), pt(uc + 0.30, 0.50), pt(0.5, 0.44), pt(1.1, 0.30), pt(1.1, 1.2), pt(-1.1, 1.2)], smooth=False)
    sub = sub.filter(ImageFilter.GaussianBlur(3.0 * cv.ss))
    cv.fill(cv.mul(sub, fm), (92, 70, 80), 0.14)
    rn = np.random.RandomState(11)
    for _ in range(120):
        u_, v_ = rn.uniform(-0.8, 0.8), rn.uniform(0.52, 0.94)
        x_, y_ = pt(uc + u_ * 0.85, v_)
        if abs(u_) < 0.26 and 0.58 < v_ < 0.74:
            continue
        cv.shape(Head.ell_pts(x_, y_, 0.55, 0.55, 8), (70, 52, 66), smooth=False, alpha=0.30, clip=fm)
    for sd in (-1, 1):
        a = pt(uc + sd * 0.26, 0.28)
        b = pt(uc + sd * 0.40, 0.55)
        cv.line([a, ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 0.5), b], h.skin_dk, 0.8, alpha=0.22)
    # 턱 선(굵은 하관): 얼굴 윤곽을 따라 안쪽 그늘 한 줄
    cv.line([pt(-0.78, 0.60), pt(-0.52, 0.86), pt(-0.20, 0.96)], h.skin_dk, 1.1, alpha=0.55)
    eyes_std(h, mood, sep=0.40)
    h.nose(size=1.05, v=0.20)
    lift = 4.0 if caught else 0.0
    # 굵고 낮은 눈썹: 안쪽이 내려가 단단한 인상
    h.brow(-1, (44, 34, 44), 3.7, arch=0.5 if not caught else 1.1, v=-0.28, length=0.34, lift=lift, thick=1.15)
    h.brow(1, (44, 34, 44), 3.7, arch=0.5 if not caught else 1.1, v=-0.27, length=0.34, lift=lift, thick=1.15)
    h.mouth(mood=mood, w=0.36, smile=0.25)
    h.cheek(-1, 0.08)
    h.cheek(1, 0.08)
    hm = cv.part_m(hmask, (44, 36, 48), d=8, line=1.5, shade_col=(26, 22, 34), rim=2.0, silhouette=True)
    # 하이라이트 한 덩이(램프 쪽) + 가르마 결 몇 줄
    hl = [pt(0.20, -1.20), pt(0.72, -1.08), pt(0.98, -0.76), pt(0.66, -0.92), pt(0.38, -1.02)]
    cv.shape(hl, (98, 84, 108), alpha=0.85, clip=hm, n=6)
    for (u0, v0, u1, v1, u2, v2) in ((-0.10, -1.14, 0.30, -1.02, 0.66, -0.74), (-0.40, -1.00, -0.02, -0.96, 0.34, -0.76), (-0.70, -0.78, -0.42, -0.84, -0.16, -0.76), (0.00, -1.16, 0.40, -1.14, 0.80, -0.96)):
        cv.line([pt(u0, v0), pt(u1, v1), pt(u2, v2)], mix((44, 36, 48), INK, 0.5), 0.9, clip=hm, alpha=0.9)
    if caught:
        # 한 손이 넥타이 매듭께로
        sleeve(cv, [(-20, 396), (60, 360), (118, 300)], 40, shirt, cuff=(220, 212, 190))
        hand(cv, 120, 296, rot=48, size=1.5, skin=skin, flip=1)
    return h


# ------------------------------------------------------------------ 한나(58, 작고 또박또박, 쪽머리·동그란 안경)
def build_hannah(cv, mood='calm'):
    caught = mood == 'caught'
    cv.lamp = (-1.0, -0.35)
    skin = (234, 198, 174)
    card, apron, collar, rose = (98, 110, 138), (238, 232, 220), (244, 240, 230), (231, 124, 154)
    up = 8 if caught else 0
    h = Head(cv, 160, 134 - (2 if caught else 0), 88, 104, 'round', turn=-0.34, tilt=-1.5, skin=skin, name='hannah')
    body = [(134, 214 - up), (108, 220 - up), (78, 230 - up), (54, 250 - up), (44, 292), (40, 392), (290, 392), (284, 304), (266, 258 - up), (238, 234 - up), (208, 222 - up), (180, 214 - up)]
    neck(cv, h, bottom=224 - up, w=0.42)
    cd = cv.part(body, card, d=16, hatch=True, line=1.6, rim=2.6)
    # 앞치마 가슴받이(둥근 윗단) + 어깨끈
    bib = [(120, 244 - up), (136, 238 - up), (152, 246 - up), (170, 246 - up), (186, 238 - up), (204, 244 - up), (214, 392), (110, 392)]
    cv.part(bib, apron, d=10, hatch=False, line=1.5, clip=cd, silhouette=False, shade_col=(196, 192, 192))
    for (xa, xb) in (((126, 238), (118, 222)), ((198, 238), (208, 224))):
        pass
    cv.line([(126, 242 - up), (118, 224 - up), (122, 214 - up)], apron, 8, smooth=True, clip=cd)
    cv.line([(196, 242 - up), (204, 226 - up), (196, 214 - up)], apron, 8, smooth=True, clip=cd)
    cv.line([(126, 242 - up), (118, 224 - up), (122, 214 - up)], INK2, 0.9, smooth=True, clip=cd)
    # 앞치마 주머니 선
    cv.line([(130, 330), (196, 330)], mix(apron, INK, 0.4), 1.2, smooth=False)
    # 카디건 단추 줄(앞치마 옆)
    for by in (272, 318, 364):
        cv.shape(Head.ell_pts(104, by, 2.6, 2.6), (196, 190, 176), smooth=False, clip=cd)
        cv.line(Head.ell_pts(104, by, 2.6, 2.6), INK, 0.7, closed=True, smooth=False, clip=cd)
    # 둥근 칼라(블라우스) + 브로치
    cl = [(138, 214 - up), (156, 226 - up), (176, 226 - up), (192, 214 - up), (198, 228 - up), (176, 240 - up), (152, 240 - up), (132, 228 - up)]
    cv.part(cl, collar, d=3, line=1.4, silhouette=False, shade_col=(200, 196, 190))
    cv.shape(Head.ell_pts(166, 236 - up, 5, 4.2), rose, smooth=False)
    cv.line(Head.ell_pts(166, 236 - up, 5, 4.2), INK, 0.9, closed=True, smooth=False)
    h.draw_base(d=10)
    h.ears(scale=0.9)
    pt = h.pt
    uc = h.face_anchor()
    hcol, hsh = (212, 212, 224), (162, 164, 190)
    # 쪽머리(번): 뒤통수 위, 돌린 방향의 반대쪽
    bx, by = pt(0.62, -1.30)
    bun = cv.circles_mask([(bx + 3, by + 1, 17)])
    cv.part_m(bun, hcol, d=6, line=1.5, shade_col=hsh, rim=2.0, silhouette=True)
    cv.line([pt(0.20, -1.22), pt(0.55, -1.32), pt(0.80, -1.22)], mix(hcol, INK, 0.3), 1.0, alpha=0.7)
    hair = [pt(-0.94, 0.10), pt(-1.08, -0.35), pt(-1.04, -0.78), pt(-0.76, -1.08), pt(-0.30, -1.24), pt(0.22, -1.26), pt(0.74, -1.12), pt(1.04, -0.78), pt(1.06, -0.30), pt(0.98, 0.04),
            pt(0.88, -0.30), pt(0.62, -0.56), pt(0.22, -0.72), pt(-0.14, -0.74), pt(-0.52, -0.62), pt(-0.80, -0.42), pt(-0.88, -0.10)]
    hair_cast(cv, h, cv.M(hair, n=8), 0.8, 3.6, 0.5)
    for sd in (-1, 1):
        a = pt(uc + sd * 0.28, 0.32)
        b = pt(uc + sd * 0.40, 0.56)
        cv.line([a, ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2), b], h.skin_dk, 0.9, alpha=0.6)
    eyes_std(h, mood, sep=0.40, r=h.W * 0.050)
    # 안경: 가는 동그란 테 + 반짝임
    glass = (76, 58, 66)
    for sd in (-1, 1):
        near = (sd == -1 and h.turn >= 0) or (sd == 1 and h.turn < 0)
        u = uc + sd * 0.40 * (1.0 if near else 0.90)
        c = pt(u, -0.04)
        rr = h.W * (0.135 if near else 0.122)
        cv.shape(Head.ell_pts(c[0], c[1], rr, rr * 0.98), (210, 230, 240), smooth=False, alpha=0.13)
        cv.line(Head.ell_pts(c[0], c[1], rr, rr * 0.98), glass, 1.4, closed=True, smooth=False)
        cv.line([(c[0] - rr * 0.6, c[1] - rr * 0.35), (c[0] - rr * 0.15, c[1] - rr * 0.78)], (246, 244, 240), 1.2, smooth=False, alpha=0.9)
    cl_ = pt(uc - 0.40 + 0.0, -0.04)
    cr_ = pt(uc + 0.36, -0.04)
    cv.line([(cl_[0] + h.W * 0.12, cl_[1] - 1), (cl_[0] + h.W * 0.14 + 3, cl_[1] - 3), (cr_[0] - h.W * 0.12, cr_[1] - 1)], glass, 1.2, smooth=True)
    cv.line([(cl_[0] - h.W * 0.134, cl_[1] - 1), pt(-0.96, -0.02)], glass, 1.2, smooth=False)
    h.nose(size=0.9, v=0.22)
    lift = 5.0 if caught else 0.0
    for sd in (-1, 1):
        h.brow(sd, (176, 176, 190), 1.9, arch=2.0 if caught else 1.6, v=-0.34, length=0.30, lift=lift + 2)
    h.mouth(mood=mood, w=0.28, smile=0.3, v=0.58)
    h.cheek(-1, 0.28)
    h.cheek(1, 0.28)
    hm = cv.part(hair, hcol, d=9, line=1.5, shade_col=hsh, rim=2.2, silhouette=True, n=8)
    hl = [pt(-0.70, -1.00), pt(-0.26, -1.18), pt(0.28, -1.16), pt(0.60, -1.00), pt(0.22, -1.02), pt(-0.22, -1.02)]
    cv.shape(hl, (250, 250, 255), alpha=0.9, clip=hm, n=6)
    if caught:
        sleeve(cv, [(330, 392), (258, 358), (200, 318)], 38, card, cuff=collar)
        hand(cv, 198, 316, rot=-58, size=1.35, skin=skin, flip=-1)
    return h


# ------------------------------------------------------------------ 마야(24, 정중한 측량 보조, 단발·스카프)
def build_maya(cv, mood='calm'):
    caught = mood == 'caught'
    cv.lamp = (1.0, -0.35)
    skin = (214, 168, 132)
    jacket, scarf, strap = (236, 228, 208), (70, 132, 224), (128, 88, 60)
    up = 8 if caught else 0
    h = Head(cv, 156, 118 - (2 if caught else 0), 92, 112, 'heart', turn=0.40, tilt=3.0, skin=skin, name='maya')
    pt = h.pt
    uc = h.face_anchor()
    hcol, hsh = (98, 64, 50), (64, 40, 40)
    # 뒷머리(단발 아랫단이 턱선에서 안으로 말린다)
    back = [pt(-1.04, -0.60), pt(-1.24, -0.10), pt(-1.22, 0.42), pt(-1.04, 0.80), pt(-0.74, 0.86), pt(-0.62, 0.50), pt(-0.70, 0.0), pt(-0.40, -0.7)]
    body = [(132, 204 - up), (104, 210 - up), (70, 222 - up), (44, 244 - up), (30, 286), (26, 392), (300, 392), (294, 300), (274, 250 - up), (244, 224 - up), (210, 212 - up), (178, 204 - up)]
    cv.part(back, hcol, d=7, line=1.5, shade_col=hsh, rim=2.0, silhouette=True, n=8)
    neck(cv, h, bottom=222 - up, w=0.44)
    jk = cv.part(body, jacket, d=16, hatch=True, line=1.6, rim=2.6)
    # 어깨 가방끈(오른쪽 어깨에서 왼쪽 아래로 비스듬히)
    sp = [(232, 214 - up), (252, 224 - up), (118, 392), (86, 392)]
    cv.part(sp, strap, d=5, line=1.4, clip=jk, silhouette=False, smooth=False)
    cv.shape(Head.ell_pts(176, 304, 6, 5), (214, 188, 120), smooth=False, clip=jk)
    cv.line(Head.ell_pts(176, 304, 6, 5), INK, 0.9, closed=True, smooth=False)
    # 재킷 앞 깃(v)
    cv.line([(140, 232 - up), (116, 300), (106, 392)], mix(jacket, INK, 0.45), 1.3, clip=jk)
    cv.line([(180, 232 - up), (200, 300), (208, 392)], mix(jacket, INK, 0.45), 1.3, clip=jk)
    # 스카프: 목을 한 바퀴 + 매듭 + 늘어진 끝
    sc = [(122, 200 - up), (156, 212 - up), (196, 200 - up), (204, 218 - up), (170, 238 - up), (136, 238 - up), (118, 220 - up)]
    cv.part(sc, scarf, d=7, line=1.5, silhouette=False)
    cv.part([(148, 226 - up), (170, 226 - up), (186, 276 - up), (168, 296 - up), (150, 274 - up)], scarf, d=8, line=1.5, silhouette=False, shade_col=shade_of(scarf, 0.4))
    cv.line([(158, 240 - up), (166, 284 - up)], mix(scarf, INK, 0.45), 1.0)
    cv.shape(Head.ell_pts(160, 232 - up, 8, 6.4), mix(scarf, (255, 255, 255), 0.08), smooth=False)
    cv.line(Head.ell_pts(160, 232 - up, 8, 6.4), INK, 1.2, closed=True, smooth=False)
    h.draw_base(d=11)
    h.ears(scale=0.9)
    # 앞머리: 한쪽 가르마에서 쓸려 내려가는 부드러운 선
    hair = [pt(-0.92, 0.55), pt(-1.14, 0.0), pt(-1.12, -0.60), pt(-0.86, -1.02), pt(-0.40, -1.26), pt(0.20, -1.30), pt(0.74, -1.12), pt(1.04, -0.78), pt(1.06, -0.36), pt(0.96, -0.12),
            pt(0.82, -0.44), pt(0.56, -0.62), pt(0.26, -0.72), pt(-0.02, -0.80), pt(-0.30, -0.84), pt(-0.42, -0.66), pt(-0.62, -0.30), pt(-0.74, 0.20), pt(-0.82, 0.44)]
    hair_cast(cv, h, cv.M(hair, n=8), 1.0, 4.6, 0.55)
    h.cheek(-1, 0.24)
    h.cheek(1, 0.24)
    eyes_std(h, mood, sep=0.40)
    # 속눈썹 꼬리
    for sd in (-1, 1):
        near = (sd == -1)
        c = pt(uc + sd * 0.40 * (1 if near else 0.9), -0.04)
        o = (c[0] + sd * 5.6, c[1] - 1.0)
        cv.line([(c[0] + sd * 3.6, c[1] - 1.6), (o[0] + sd * 1.3, o[1] - 1.8)], INK, 1.0)
    h.nose(size=0.9, v=0.20)
    lift = 4.5 if caught else 0.0
    for sd in (-1, 1):
        h.brow(sd, (82, 54, 44), 2.2, arch=1.6 if caught else 1.0, v=-0.33, length=0.30, lift=lift)
    h.mouth(mood=mood, w=0.34, smile=0.9, v=0.58)
    hm = cv.part(hair, hcol, d=10, line=1.5, shade_col=hsh, rim=2.2, silhouette=True, n=8)
    hl = [pt(-0.20, -1.10), pt(0.30, -1.14), pt(0.78, -0.96), pt(0.40, -0.98), pt(0.0, -0.96)]
    cv.shape(hl, (170, 122, 92), alpha=0.9, clip=hm, n=6)
    # 머리핀(가르마 옆, 사람색 하늘)
    p0, p1 = pt(-0.78, -0.60), pt(-0.46, -0.78)
    cv.line([p0, p1], INK, 5.4, smooth=False)
    cv.line([p0, p1], (88, 156, 244), 3.2, smooth=False)
    cv.line([(p0[0] + 1.4, p0[1] - 1.0), (p1[0] - 2.5, p1[1] + 1.4)], (190, 220, 255), 0.9, smooth=False)
    if caught:
        sleeve(cv, [(-14, 400), (54, 362), (122, 300)], 40, jacket, cuff=(214, 206, 186))
        hand(cv, 126, 296, rot=42, size=1.45, skin=skin, flip=1)
    return h


# ------------------------------------------------------------------ 토비(11, 둥근 얼굴·삐죽 귀·곱슬)
def build_toby(cv, mood='child'):
    cv.lamp = (-1.0, -0.35)
    skin = (240, 204, 172)
    sweater, collar = (98, 148, 88), (246, 240, 226)
    h = Head(cv, 148, 150, 104, 104, 'round', turn=-0.30, tilt=-3.0, skin=skin, name='toby')
    body = [(128, 222), (104, 228), (80, 238), (60, 256), (50, 298), (46, 392), (272, 392), (268, 300), (256, 262), (234, 240), (204, 228), (174, 222)]
    neck(cv, h, bottom=232, w=0.42)
    sw = cv.part(body, sweater, d=15, hatch=True, line=1.6, rim=2.6)
    # 스웨터 목둘레(굵은 뜨개 목) + 셔츠 깃
    cv.part([(120, 222), (150, 244), (180, 224), (196, 232), (150, 262), (106, 234)], mix(sweater, (30, 60, 40), 0.15), d=4, line=1.4, silhouette=False)
    cv.part([(124, 218), (146, 236), (138, 248), (112, 234)], collar, d=0, line=1.3, silhouette=False)
    cv.part([(178, 218), (156, 236), (164, 248), (190, 234)], collar, d=0, line=1.3, silhouette=False)
    # 가로 줄무늬 한 줄(단)
    cv.line([(50, 350), (160, 346), (270, 350)], (236, 226, 190), 6, clip=sw)
    # 단추
    for by in (276, 312):
        cv.shape(Head.ell_pts(154, by, 3.6, 3.6), (236, 226, 190), smooth=False, clip=sw)
        cv.line(Head.ell_pts(154, by, 3.6, 3.6), INK, 0.8, closed=True, smooth=False)
    h.draw_base(d=11)
    h.ears(scale=1.25, out=0.10)
    pt = h.pt
    uc = h.face_anchor()
    hcol, hsh = (178, 124, 72), (126, 82, 54)

    def tip(p):                      # 같은 점을 두 번 -> 뾰족한 머리카락 끝
        return [p, p]
    # 사내아이 머리: 삐죽삐죽 헝클어진 짧은 머리 + 이마 위로 흘러내린 앞머리 가닥. 귀는 드러나고 모자처럼 덮지 않는다.
    P = []
    P += [pt(-1.00, -0.14), pt(-1.10, -0.46), pt(-1.04, -0.86)]
    P += tip(pt(-1.24, -1.00))
    P += [pt(-0.86, -1.04), pt(-0.66, -1.20)]
    P += tip(pt(-0.62, -1.34))
    P += [pt(-0.32, -1.20), pt(-0.10, -1.30)]
    P += tip(pt(0.16, -1.38))
    P += [pt(0.30, -1.22), pt(0.52, -1.20)]
    P += tip(pt(0.90, -1.28))
    P += [pt(0.90, -1.08)]
    P += tip(pt(1.12, -1.06))
    P += [pt(1.06, -0.80), pt(1.12, -0.46), pt(1.02, -0.14), pt(0.96, 0.00)]
    # 앞머리(이마 가닥): 오른쪽에서 왼쪽으로 쓸리며 끝이 이마로 내려온다
    P += [pt(0.90, -0.34), pt(0.82, -0.52)]
    P += tip(pt(0.70, -0.30))
    P += [pt(0.56, -0.54), pt(0.42, -0.62)]
    P += tip(pt(0.26, -0.28))
    P += [pt(0.10, -0.60), pt(-0.04, -0.66)]
    P += tip(pt(-0.22, -0.32))
    P += [pt(-0.34, -0.62), pt(-0.54, -0.58)]
    P += tip(pt(-0.68, -0.34))
    P += [pt(-0.80, -0.52), pt(-0.92, -0.30), pt(-0.96, -0.04)]
    hmask = cv.M(P, n=6)
    hair_cast(cv, h, hmask, 0.5, 3.4, 0.5)
    # 주근깨
    for (u, v) in ((-0.55, 0.22), (-0.42, 0.30), (-0.30, 0.20), (0.18, 0.22), (0.32, 0.30), (0.45, 0.20)):
        x, y = pt(uc + u * 0.8, v)
        cv.shape(Head.ell_pts(x, y, 1.0, 1.0), (186, 118, 90), smooth=False, alpha=0.8)
    h.cheek(-1, 0.34)
    h.cheek(1, 0.34)
    for sd in (-1, 1):
        h.eye(sd, 'child', sep=0.40, rx=h.W * 0.072, ry=h.W * 0.058, v=0.04)
    h.nose(size=0.7, v=0.28)
    for sd in (-1, 1):
        h.brow(sd, (122, 80, 52), 2.2, arch=1.8, v=-0.20, length=0.28, lift=1.5)
    h.mouth(mood='calm', w=0.30, smile=1.0, v=0.62)
    hm = cv.part_m(hmask, hcol, d=8, line=1.5, shade_col=hsh, rim=2.0, silhouette=True)
    hx = [pt(-0.60, -1.10), pt(-0.20, -1.28), pt(0.30, -1.24), pt(0.70, -1.06), pt(0.30, -1.08), pt(-0.10, -1.10)]
    cv.shape(hx, (226, 176, 108), alpha=0.85, clip=hm, n=6)
    # 가닥 선: 정수리 가르마 쪽에서 앞머리 끝으로 흐른다
    sk = mix(hsh, INK, 0.30)
    for pts_ in ((pt(0.00, -1.30), pt(0.14, -0.96), pt(0.26, -0.56)), (pt(-0.30, -1.24), pt(-0.30, -0.92), pt(-0.22, -0.62)), (pt(0.34, -1.20), pt(0.56, -0.92), pt(0.68, -0.60)),
                 (pt(-0.62, -1.14), pt(-0.62, -0.88), pt(-0.66, -0.62)), (pt(-0.92, -0.90), pt(-0.96, -0.62), pt(-0.98, -0.36)), (pt(0.92, -0.96), pt(0.98, -0.70), pt(1.00, -0.44))):
        cv.line(list(pts_), sk, 1.0, clip=hm, alpha=0.9)
    return h


# ------------------------------------------------------------------ 핀(순경, 네모진 젊은 얼굴, 제모)
def build_finn(cv, mood='eager'):
    cv.lamp = (1.0, -0.35)
    skin = (236, 200, 166)
    tunic, navy2, silver = (48, 60, 112), (30, 38, 80), (196, 202, 216)
    h = Head(cv, 156, 138, 100, 108, 'square', turn=0.38, tilt=2.0, skin=skin, name='finn')
    body = [(134, 214), (106, 220), (74, 232), (50, 252), (38, 296), (34, 392), (294, 392), (288, 302), (270, 256), (240, 232), (208, 220), (178, 214)]
    neck(cv, h, bottom=226, w=0.44)
    tn = cv.part(body, tunic, d=16, hatch=True, line=1.6, rim=2.6)
    # 서 있는 높은 깃 + 은색 깃 표식
    cl = [(124, 206), (150, 222), (178, 222), (202, 206), (208, 232), (178, 248), (150, 248), (120, 232)]
    cv.part(cl, navy2, d=4, line=1.5, silhouette=False, hatch=False)
    for sd, x0 in ((-1, 134), (1, 192)):
        cv.part([(x0 - 7, 224), (x0 + 7, 224), (x0 + 6, 236), (x0 - 6, 236)], silver, d=0, line=1.1, silhouette=False, smooth=False)
    # 단추 두 줄
    for by in (268, 300, 332, 364):
        for bx in (138, 176):
            cv.shape(Head.ell_pts(bx, by, 3.8, 3.8), silver, smooth=False, clip=tn)
            cv.line(Head.ell_pts(bx, by, 3.8, 3.8), INK, 0.8, closed=True, smooth=False)
    cv.line([(156, 250), (156, 392)], mix(tunic, INK, 0.5), 1.2, clip=tn)
    # 호루라기 줄
    cv.line([(206, 238), (222, 288), (214, 330)], silver, 1.5, clip=tn)
    cv.shape(Head.ell_pts(214, 334, 6, 3.6), silver, smooth=False)
    cv.line(Head.ell_pts(214, 334, 6, 3.6), INK, 0.9, closed=True, smooth=False)
    # 어깨 완장(사람색 하늘)
    cv.line([(52, 296), (46, 300)], INK, 1.0)
    h.draw_base(d=11)
    h.ears(scale=1.0)
    pt = h.pt
    uc = h.face_anchor()
    # 모자 아래로 삐져나온 옆머리
    for (u, v) in ((-0.98, -0.34), (1.0, -0.34)):
        x, y = pt(u, v)
        cv.part_m(cv.circles_mask([(x, y, 8)]), (118, 84, 62), d=3, line=1.2, shade_col=(84, 56, 50), silhouette=True)
    # 모자: 크라운 + 띠 + 챙
    crown = [pt(-1.10, -0.64), pt(-1.16, -1.10), pt(-0.92, -1.54), pt(-0.30, -1.70), pt(0.55, -1.62), pt(1.06, -1.36), pt(1.16, -1.02), pt(1.10, -0.64)]
    band = [pt(-1.10, -0.60), pt(-0.5, -0.52), pt(0.5, -0.54), pt(1.10, -0.62), pt(1.16, -0.94), pt(0.5, -0.88), pt(-0.5, -0.86), pt(-1.14, -0.94)]
    visor = [pt(-1.00, -0.52), pt(-0.5, -0.38), pt(0.4, -0.36), pt(1.00, -0.46), pt(1.32, -0.34), pt(1.10, -0.58), pt(0.4, -0.58), pt(-0.5, -0.58)]
    visor_m = cv.M(visor, n=8)
    cv.fill(cv.sub(cv.mul(cv.shift(visor_m, 1, 6), face_clip(cv, h)), visor_m), h.skin_sh, 0.75)
    eyes_pre = None
    h.cheek(-1, 0.26)
    h.cheek(1, 0.26)
    for (u, v) in ((-0.55, 0.22), (-0.42, 0.30), (0.30, 0.22), (0.44, 0.30)):
        x, y = pt(uc + u * 0.8, v)
        cv.shape(Head.ell_pts(x, y, 0.9, 0.9), (190, 124, 96), smooth=False, alpha=0.7)
    for sd in (-1, 1):
        h.eye(sd, 'calm' if mood == 'eager' else mood, sep=0.40, rx=h.W * 0.058, ry=h.W * 0.046)
    h.nose(size=0.95, v=0.20)
    for sd in (-1, 1):
        h.brow(sd, (104, 74, 56), 2.5, arch=1.3, v=-0.28, length=0.30, lift=2.0)
    # 다문 입, 입꼬리가 살짝 올라간 친절한 미소(2차 보정: 벌어진 웃음 폐기)
    a = pt(uc - 0.26, 0.62)
    m = pt(uc + 0.02, 0.72)
    b = pt(uc + 0.32, 0.60)
    cv.shape(ribbon([a, m, b], 0.7, 0.9, 2.2, n=6), (104, 52, 60), smooth=False)
    for pe in (a, b):
        cv.line([(pe[0] + (-1 if pe is a else 1) * 0.5, pe[1] - 2.2), (pe[0], pe[1] + 0.6)], (104, 52, 60), 0.9)
    cv.line([pt(uc + 0.40, 0.50), pt(uc + 0.46, 0.60), pt(uc + 0.42, 0.68)], h.skin_dk, 0.9, alpha=0.5)
    cv.part(crown, tunic, d=9, hatch=False, line=1.5, rim=2.2, shade_col=navy2)
    cv.part(band, navy2, d=4, line=1.4, silhouette=True, shade_col=(20, 26, 58), smooth=True)
    bdx, bdy = pt(uc + 0.20, -0.74)
    cv.part([(bdx - 7, bdy - 6), (bdx + 7, bdy - 6), (bdx + 7, bdy + 3), (bdx, bdy + 9), (bdx - 7, bdy + 3)], silver, d=0, line=1.1, smooth=False, silhouette=False)
    cv.part(visor, (28, 30, 52), d=3, line=1.4, shade_col=(14, 16, 32), rim=1.6, silhouette=True)
    cv.line([pt(-0.5, -0.50), pt(0.3, -0.48)], (96, 102, 150), 1.0, alpha=0.9)
    return h


# ------------------------------------------------------------------ 탐정(플레이어: 중절모·세운 깃·목도리, 얼굴은 반쯤 그림자)
def build_detective(cv, mood='calm'):
    cv.lamp = (-1.0, -0.35)
    skin = (224, 182, 148)
    coat, hat, scarf = (70, 84, 112), (60, 58, 78), (226, 69, 43)
    h = Head(cv, 150, 134, 96, 116, 'narrow', turn=-0.45, tilt=-2.0, skin=skin, name='detective')
    pt = h.pt
    uc = h.face_anchor()
    body = [(126, 214), (98, 220), (64, 232), (38, 254), (26, 298), (22, 392), (302, 392), (296, 300), (276, 256), (246, 232), (212, 220), (178, 214)]
    neck(cv, h, bottom=226, w=0.44)
    ct = cv.part(body, coat, d=18, hatch=True, line=1.6, rim=2.6)
    # 세운 깃(두 장): 뺨 높이까지 올라온다
    cL = [(100, 228), (88, 198), (90, 168), (108, 160), (122, 198), (150, 234), (130, 248)]
    cR = [(208, 230), (222, 200), (216, 170), (198, 162), (180, 198), (156, 234), (178, 250)]
    h.draw_base(d=11)
    # 얼굴의 위쪽 절반은 모자 챙 그늘
    fm = face_clip(cv, h)
    sh_top = cv.M([pt(-1.4, -1.6), pt(1.4, -1.6), pt(1.4, -0.10), pt(0.7, 0.10), pt(0.0, 0.04), pt(-0.7, 0.12), pt(-1.4, -0.06)], smooth=True, n=8)
    sh_top = sh_top.filter(ImageFilter.GaussianBlur(4.5 * cv.ss))
    cv.fill(cv.mul(sh_top, fm), (58, 54, 96), 0.78)
    # 그늘 속 눈 두 점
    for sd in (-1, 1):
        near = (sd == -1)
        c = pt(uc + sd * 0.40 * (1 if near else 0.9), -0.04)
        cv.shape(Head.ell_pts(c[0] - 1, c[1], 2.2, 1.8), (236, 226, 210), smooth=False, alpha=0.95)
    h.nose(size=0.95, v=0.22)
    h.mouth(mood='calm', w=0.30, smile=0.0, v=0.60)
    # 깃 + 목도리
    cv.part(cL, mix(coat, (10, 14, 30), 0.1), d=6, line=1.5, silhouette=True, shade_col=(40, 50, 80), rim=2.0)
    cv.part(cR, mix(coat, (10, 14, 30), 0.1), d=6, line=1.5, silhouette=True, shade_col=(40, 50, 80))
    sc = [(112, 222), (150, 244), (196, 224), (214, 244), (176, 266), (130, 264), (106, 246)]
    cv.part(sc, scarf, d=8, line=1.5, silhouette=True, shade_col=shade_of(scarf, 0.45))
    cv.part([(170, 250), (194, 252), (206, 322), (182, 330), (176, 290)], scarf, d=7, line=1.5, silhouette=True, shade_col=shade_of(scarf, 0.45))
    # 중절모: 크라운 + 챙
    crown = [pt(-1.00, -0.86), pt(-1.10, -1.30), pt(-0.70, -1.78), pt(0.0, -1.84), pt(0.80, -1.74), pt(1.10, -1.30), pt(1.02, -0.86)]
    brim = [pt(-1.9, -0.80), pt(-1.1, -0.98), pt(0.0, -1.02), pt(1.1, -0.96), pt(1.95, -0.74), pt(1.40, -0.52), pt(0.2, -0.46), pt(-1.2, -0.52)]
    cv.part(crown, hat, d=9, line=1.5, rim=2.2, shade_col=(36, 34, 54))
    cv.part([pt(-1.04, -0.94), pt(0.0, -0.98), pt(1.04, -0.94), pt(1.08, -1.14), pt(0.0, -1.18), pt(-1.10, -1.14)], (30, 30, 46), d=2, line=1.2, silhouette=False, shade_col=(20, 20, 32))
    cv.part(brim, (50, 48, 68), d=7, line=1.5, rim=2.0, shade_col=(30, 28, 46))
    return h


# ------------------------------------------------------------------ 초상 조립
LAMPX = {'hale': -1, 'oscar': 1, 'hannah': -1, 'maya': 1, 'toby': -1, 'finn': 1, 'detective': -1}
BUILD = {}


def portrait(who, mood='calm', size=320, bg=True, contour=3.0, props=True):
    """초상 320x320(RGB). bg=False 면 투명 배경(칩용)."""
    cv = Cv(320, 320)
    lx = LAMPX[who]
    if bg:
        portrait_bg(cv, who, lampx=lx, glow=(40, 38) if lx < 0 else (280, 38), props=PROPS.get(who) if props else None)
    BUILD[who](cv, mood)
    cv.outer_contour(contour)
    im = cv.out(size, size, rgb=bg)
    if bg:
        im = _paper_grain(im, 2.0, seed=sum(map(ord, who + mood)))      # 방 그림과 같은 종이 낟알(2차 보정, 얼굴은 거의 그대로)
    return im


def _paper_grain(im, sigma=2.0, seed=3):
    a = np.array(im).astype(np.float32)
    rn = np.random.RandomState(seed).normal(0, 1, a.shape[:2]).astype(np.float32)
    rn = ndi.gaussian_filter(rn, 0.6) * 1.6
    a[..., :3] += rn[..., None] * sigma
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), im.mode)


PROPS = dict(hale=props_hale, oscar=props_oscar, hannah=props_hannah, maya=props_maya, toby=props_toby, finn=props_finn, detective=props_detective)
BUILD.update(hale=build_hale, oscar=build_oscar, hannah=build_hannah, maya=build_maya, toby=build_toby, finn=build_finn, detective=build_detective)


# ------------------------------------------------------------------ 전신 실루엣(윤곽·그림자) - 안쪽선 없는 깨끗한 사람 모양
SIL = {   # 머리 높이(px, 머리카락 포함) · 어깨폭(머리 높이 배) · 아래옷 · 머리 모양 꼬리표
    'hale': dict(hh=74, sw=2.05, low='legs', hair='swept'),
    'oscar': dict(hh=72, sw=1.95, low='legs', hair='short'),
    'hannah': dict(hh=66, sw=1.72, low='skirt', hair='bun'),
    'maya': dict(hh=66, sw=1.66, low='skirt', hair='bob'),
    'T': dict(hh=74, sw=2.0, low='legs', hair='plain'),
    'S': dict(hh=66, sw=1.7, low='legs', hair='plain'),
    'N': dict(hh=70, sw=1.85, low='legs', hair='plain'),       # 창가 중립 인물(모자 없음, 체격 단서 없음)
}


def sil_mask(cv, who, cx, top, hh=None, full=False, H=None):
    """사람 한 명의 실루엣 마스크(2차: 목·기울어진 어깨·허리·벌어진 팔과 손·다리). top = 머리 맨 위 y. full=True 면 발까지.
    사람마다 한눈에 갈리는 윤곽: hale=긴 코트 자락, oscar=곧은 바지, hannah=숄·퍼지는 치마, maya=어깨 가방·짧은 치마, N=중립."""
    sp = SIL[who]
    hh = hh or sp['hh']
    S = sp['sw'] * hh                       # 어깨 폭
    fem = sp['low'] == 'skirt'
    M = cv.new_mask()

    def add(mk):
        nonlocal M
        M = ImageChops.lighter(M, mk)
    t = top
    # 머리: 달걀(턱이 좁다) + 머리 모양(꼭대기는 t 를 넘지 않는다 - headY 규약)
    egg = []
    for k in range(40):
        a_ = 2 * math.pi * k / 40
        sx_ = 0.355 * hh * math.sin(a_) * (1.0 - 0.10 * math.cos(a_) if math.cos(a_) < 0 else 1.0 + 0.0)
        sy_ = -0.495 * hh * math.cos(a_)
        egg.append((cx + sx_, t + 0.52 * hh + sy_))
    add(cv.M(egg, smooth=False))
    hr = sp['hair']
    cap = cv.ellipse_mask(cx, t + 0.45 * hh, 0.395 * hh, 0.445 * hh)
    if hr in ('swept', 'plain', 'bun', 'bob'):
        add(cap)
    if hr == 'swept':          # 뒤로 넘긴 풍성한 머리 + 목덜미 쪽 길이
        add(cv.M([(cx - .40 * hh, t + .36 * hh), (cx - .43 * hh, t + .66 * hh), (cx - .30 * hh, t + .74 * hh), (cx - .27 * hh, t + .48 * hh)], n=6))
    elif hr == 'short':        # 짧게 친 머리: 낮은 윗선 + 옆가르마 쪽이 조금 솟고 귀 뒤는 깔끔하다(정수리는 t 를 넘지 않는다)
        add(cv.M([(cx - .39 * hh, t + .46 * hh), (cx - .35 * hh, t + .16 * hh), (cx - .15 * hh, t + .02 * hh), (cx + .16 * hh, t + .005 * hh), (cx + .36 * hh, t + .13 * hh), (cx + .40 * hh, t + .46 * hh)], n=6))
        add(cv.ellipse_mask(cx, t + 0.47 * hh, 0.385 * hh, 0.45 * hh))
    elif hr == 'curls':
        add(cv.ellipse_mask(cx, t + 0.44 * hh, 0.38 * hh, 0.43 * hh))
        for k in range(6):
            a_ = math.radians(198 + k * 29)
            add(cv.circles_mask([(cx + hh * .27 * math.cos(a_), t + hh * .43 + hh * .27 * math.sin(a_), hh * .155)]))
    elif hr == 'bun':
        add(cv.circles_mask([(cx + hh * .08, t + hh * .135, hh * .135)]))
    elif hr == 'bob':
        add(cv.M([(cx - .42 * hh, t + .30 * hh), (cx - .45 * hh, t + .70 * hh), (cx - .36 * hh, t + .96 * hh), (cx - .24 * hh, t + .80 * hh), (cx - .30 * hh, t + .34 * hh)], n=6))
        add(cv.M([(cx + .42 * hh, t + .30 * hh), (cx + .45 * hh, t + .70 * hh), (cx + .36 * hh, t + .96 * hh), (cx + .24 * hh, t + .80 * hh), (cx + .30 * hh, t + .34 * hh)], n=6))
    # 목(가늘게) - 어깨로 넘어가는 승모근 선이 이어 준다
    y0 = t + hh * 1.10                     # 목 밑 = 어깨선 시작
    add(cv.M([(cx - .125 * hh, t + .84 * hh), (cx + .125 * hh, t + .84 * hh), (cx + .16 * hh, y0 + .10 * hh), (cx - .16 * hh, y0 + .10 * hh)], smooth=False))
    bot = (H if H else 420) + 30
    # 몸통(한 덩어리): 목 -> 비스듬한 어깨 -> 겨드랑이 -> 허리 -> 엉덩이/코트 자락
    wz = 0.30 if fem else 0.36             # 허리 반폭(어깨폭 배수)
    hz = 0.36 if fem else 0.39
    pts = [(cx - .15 * hh, y0 - .02 * hh)]
    R = [(.15 * hh, y0 - .02 * hh), (.28 * S, y0 + .09 * hh), (.44 * S, y0 + .17 * hh), (.495 * S, y0 + .30 * hh), (.485 * S, y0 + .70 * hh),
         (.40 * S, y0 + 1.05 * hh), (wz * S, y0 + 1.85 * hh), (hz * S, y0 + 2.70 * hh)]
    if who == 'hale':                      # 긴 코트 자락이 바깥으로 퍼진다
        R[-1] = (.46 * S, y0 + 2.95 * hh)
    if who == 'hannah':                    # 숄: 어깨 위로 둥글게 처지는 삼각 자락
        R[2] = (.50 * S, y0 + .20 * hh)
        R[3] = (.545 * S, y0 + .50 * hh)
        R[4] = (.50 * S, y0 + 1.05 * hh)
    xs_r = [r[0] for r in R]
    tor = [(cx - x, y) for x, y in R[::-1]] + [(cx + x, y) for x, y in R]
    add(cv.M(tor, n=7))
    # 팔: 어깨에서 바깥으로 살짝 벌어져 내려오는 테이퍼 + 손(엄지 한 마디) - 겨드랑이 아래로 몸과 팔 사이에 틈이 보이게
    for sd in (-1, 1):
        sx = cx + sd * .40 * S
        pts_a = [(sx, y0 + .30 * hh), (sx + sd * .06 * hh, y0 + 1.30 * hh), (sx + sd * .11 * hh, y0 + 2.20 * hh), (sx + sd * .13 * hh, y0 + 2.62 * hh)]
        add(cv.M(ribbon(pts_a, .30 * hh, .15 * hh, .24 * hh, n=8), smooth=False))
        hx, hy = sx + sd * .135 * hh, y0 + 2.76 * hh
        add(cv.M(Head.ell_pts(hx, hy, .082 * hh, .135 * hh), smooth=False))
        add(cv.M(Head.ell_pts(hx - sd * .075 * hh, hy - .02 * hh, .035 * hh, .085 * hh), smooth=False))      # 엄지
    if who == 'maya':                      # 어깨 가방: 한쪽 엉덩이께 네모 + 대각 끈
        add(cv.M([(cx + .30 * S, y0 + 1.90 * hh), (cx + .50 * S, y0 + 1.86 * hh), (cx + .52 * S, y0 + 2.62 * hh), (cx + .32 * S, y0 + 2.66 * hh)], smooth=False))
        add(cv.M(ribbon([(cx - .30 * S, y0 + .30 * hh), (cx + .10 * S, y0 + 1.30 * hh), (cx + .38 * S, y0 + 1.95 * hh)], .09 * hh, n=6), smooth=False))
    # 아래옷
    if fem and not full:
        hem_len = 4.55 if who == 'hannah' else 3.95        # 한나는 긴 치마, 마야는 무릎 위 짧은 치마
        flare = .62 if who == "hannah" else .52
        hem = y0 + hh * hem_len
        add(cv.M([(cx - .30 * S, y0 + 1.80 * hh), (cx + .30 * S, y0 + 1.80 * hh), (cx + .42 * S, y0 + 2.9 * hh), (cx + flare * S, hem), (cx + flare * .55 * S, hem + .03 * hh),
                  (cx - flare * .55 * S, hem + .03 * hh), (cx - flare * S, hem), (cx - .42 * S, y0 + 2.9 * hh)], n=7))
        for sd in (-1, 1):                  # 종아리 두 개
            add(cv.M(ribbon([(cx + sd * .16 * hh, hem - .05 * hh), (cx + sd * .17 * hh, hem + .9 * hh), (cx + sd * .15 * hh, hem + 1.7 * hh)], .20 * hh, .14 * hh, .19 * hh, n=6), smooth=False))
    else:
        yl = y0 + hh * 2.55
        for sd in (-1, 1):                  # 허벅지-종아리 한 줄기씩, 가랑이는 사이가 갈라진다
            add(cv.M(ribbon([(cx + sd * .10 * hh, yl), (cx + sd * .20 * hh, yl + 1.2 * hh), (cx + sd * .19 * hh, bot - y0 - hh * 2.55 + yl)],
                            .50 * hh, .26 * hh, .40 * hh, n=8), smooth=False))
        add(cv.M([(cx - .22 * hh, yl - .05 * hh), (cx + .22 * hh, yl - .05 * hh), (cx + .20 * hh, yl + .55 * hh), (cx - .20 * hh, yl + .55 * hh)], smooth=False))
    return M


def sil_sprite(who, kind, W=160, H=400):
    """kind: 'shadow'(어두운 면) | 'outline'(옅은 면 + 사람색 안쪽 윤곽). 머리 꼭대기는 0행에 붙는다."""
    cv = Cv(W, H, ss=4, margin=24)
    M = sil_mask(cv, who, W / 2.0, 0.0, H=H)
    return _sil_finish(cv, M, kind, who)


def _sil_finish(cv, M, kind, who):
    a = np.array(M) > 127
    if kind == 'shadow':
        cv.fill(M, (12, 14, 28), 0.96)
        # 어깨·머리 쪽만 살짝 옅은 안쪽 결(그림자에도 형태가 읽히게): 안쪽 가장자리 2px 를 조금 밝게
        e = ndi.distance_transform_edt(a)
        ring = Image.fromarray(((a & (e <= 2.0 * cv.ss) & (e > 0.8 * cv.ss)) * 255).astype(np.uint8))
        cv.fill(ring, (40, 46, 78), 0.55)
    else:
        # 2차: 옅은 창 위에서도 읽히게 중간 어둠 면 + 사람 색 굵은 가장자리 + 얇은 흰 안쪽선
        acc = ACCENT.get(who, (150, 170, 180))
        cv.fill(M, (84, 104, 142), 0.66)
        e = ndi.distance_transform_edt(a)
        ring = Image.fromarray(((a & (e <= 2.8 * cv.ss)) * 255).astype(np.uint8))
        cv.fill(ring, acc)
        inner = Image.fromarray(((a & (e > 2.8 * cv.ss) & (e <= 3.7 * cv.ss)) * 255).astype(np.uint8))
        cv.fill(inner, (246, 248, 252), 0.85)
    return cv.out()


def sil_small(who, W, H):
    """복도 파노라마용 작은 그림자(전신, 머리 꼭대기가 0행, 발이 바닥). 2차 보정: 머리-목-비스듬한 어깨-팔-코트-다리.
    7.3등신, 어깨는 머리 폭의 2.6배, 팔은 몸에서 살짝 떨어져 내려오고 코트 자락이 엉덩이를 덮는다."""
    ss = 10
    cv = Cv(W, H, ss=ss, margin=6)
    tall = who == 'T'
    hh = H / 7.3
    cx = W / 2.0
    t = 0.12
    M = cv.new_mask()

    def add(mk):
        nonlocal M
        M = ImageChops.lighter(M, mk)
    # 머리(달걀) + 짧은 머리 윗선
    egg = []
    for k in range(40):
        a_ = 2 * math.pi * k / 40
        sx_ = 0.350 * hh * math.sin(a_) * (1.0 - 0.14 * math.cos(a_) if math.cos(a_) < 0 else 1.0)
        sy_ = -0.5 * hh * math.cos(a_)
        egg.append((cx + sx_, t + 0.5 * hh + sy_))
    add(cv.M(egg, smooth=False))
    # 목
    ny = t + 0.84 * hh
    add(cv.M([(cx - .125 * hh, ny), (cx + .125 * hh, ny), (cx + .17 * hh, t + 1.26 * hh), (cx - .17 * hh, t + 1.26 * hh)], smooth=False))
    # 어깨-몸통: 승모근이 어깨 끝으로 완만하게 내려가는 선, 가슴, 허리, 코트 자락
    sw = 0.93 * hh * (1.0 if tall else 0.88)          # 어깨 끝 반폭
    y0 = t + 1.10 * hh
    R = [(.15 * hh, y0 + .02 * hh), (.45 * hh, y0 + .10 * hh), (.80 * sw, y0 + .22 * hh), (sw, y0 + .42 * hh), (.94 * sw, y0 + .95 * hh),
         (.62 * sw, y0 + 1.15 * hh), (.50 * sw, y0 + 1.70 * hh), (.56 * sw, y0 + 2.40 * hh), (.68 * sw, y0 + 3.00 * hh)]
    tor = [(cx - x, y) for x, y in R[::-1]] + [(cx + x, y) for x, y in R]
    add(cv.M(tor, n=6))
    # 팔: 어깨 끝에서 몸과 살짝 떨어져 내려오는 가는 테이퍼 + 둥근 손
    for sd in (-1, 1):
        ax = cx + sd * .90 * sw
        pa = [(ax, y0 + .38 * hh), (ax + sd * .05 * hh, y0 + 1.25 * hh), (ax + sd * .09 * hh, y0 + 2.2 * hh), (ax + sd * .08 * hh, y0 + 2.75 * hh)]
        add(cv.M(ribbon(pa, .34 * hh, .22 * hh, .30 * hh, n=6), smooth=False))
        add(cv.M(Head.ell_pts(ax + sd * .08 * hh, y0 + 2.88 * hh, .11 * hh, .15 * hh), smooth=False))
    # 다리: 코트 아래로 두 줄기, 사이에 가는 틈
    yl = y0 + 2.75 * hh
    for sd in (-1, 1):
        add(cv.M(ribbon([(cx + sd * .24 * hh, yl), (cx + sd * .26 * hh, yl + 1.6 * hh), (cx + sd * .24 * hh, H + 4)], .44 * hh, .30 * hh, .36 * hh, n=6), smooth=False))
    cv.fill(M, (13, 16, 30), 0.96)
    return cv.out()


def sil_figure(W, H, who='N'):
    """r98 창가 사람(2차): 모자 없는 중립 인물 뒷모습 실루엣. 머리 꼭대기 0행·발 H행. 창빛이 어깨·머리 한쪽(왼쪽)에 가는 차가운 테두리빛."""
    ss = 8
    cv = Cv(W, H, ss=ss, margin=8)
    hh = H / 7.2
    SIL['_fig'] = dict(SIL[who], hh=hh)
    M = sil_mask(cv, '_fig', W / 2.0, 0.4, hh=hh, full=True, H=H)
    a = np.array(M) > 127
    cv.fill(M, (13, 16, 34), 0.98)
    e = ndi.distance_transform_edt(a)
    # 창 쪽(왼쪽 위)에서 오는 빛: 가장자리 1.6px 중 왼쪽·위로 향한 곳만 밝게
    sh_ = np.roll(np.roll(a, int(1.8 * ss), axis=1), int(1.2 * ss), axis=0)
    rim = a & ~sh_
    cv.fill(Image.fromarray((rim * 255).astype(np.uint8)), (128, 164, 196), 0.75)
    ink = Image.fromarray(((a & (e <= 1.0 * ss)) * 255).astype(np.uint8))
    cv.fill(ink, (8, 10, 24), 0.9)
    return cv.out()


# ------------------------------------------------------------------ 칩용 흉상 · 탐정 말(토큰)
def chip_bust(who):
    mood = {'toby': 'child', 'finn': 'eager'}.get(who, 'calm')
    cv = Cv(320, 320)
    BUILD[who](cv, mood)
    cv.outer_contour(6.0)
    im = cv.out(320, 320)
    box = (18, 8, 302, 292) if who != 'detective' else (14, 0, 298, 284)
    return im.crop(box).resize((64, 64), Image.LANCZOS)


def puppet(k):
    """탐정 토큰 64x64: 중절모·코트·주홍 목도리. k: idle/step1/step2/look."""
    ss = 8
    cv = Cv(64, 64, ss=ss, margin=4)
    coat, hat, scarf = (70, 84, 112), (60, 58, 78), VERM
    lean = {'idle': 0, 'step1': 1.5, 'step2': -1.5, 'look': 0}[k]
    cx = 32 + lean * 0.4
    # 다리
    lf = 3.5 if k == 'step1' else (-1.5 if k == 'step2' else 0)
    rf = -1.5 if k == 'step1' else (3.5 if k == 'step2' else 0)
    cv.part([(cx - 7, 42), (cx - 1, 42), (cx - 1 + lf * .6, 58), (cx - 8 + lf, 58)], (40, 44, 70), smooth=False, line=1.2, d=0)
    cv.part([(cx + 1, 42), (cx + 7, 42), (cx + 8 + rf, 58), (cx + 1 + rf * .6, 58)], (40, 44, 70), smooth=False, line=1.2, d=0)
    cv.part([(cx - 12, 58), (cx - 1, 58), (cx - 1, 61), (cx - 13 + lf, 61)], INK, smooth=False, line=0, d=0)
    cv.part([(cx + 1, 58), (cx + 12 + rf, 58), (cx + 13 + rf, 61), (cx + 1, 61)], INK, smooth=False, line=0, d=0)
    # 코트
    cv.part([(cx - 6, 21), (cx - 13, 24), (cx - 15, 44), (cx + 15, 44), (cx + 13, 24), (cx + 6, 21)], coat, d=5, line=1.4, hatch=False, rim=1.0)
    # 목도리
    cv.part([(cx - 8, 21), (cx, 25), (cx + 8, 21), (cx + 9, 26), (cx, 29), (cx - 9, 26)], scarf, d=2, line=1.2)
    cv.part([(cx + 2, 27), (cx + 7, 27), (cx + 8, 38), (cx + 3, 38)], scarf, d=2, line=1.1, smooth=False)
    # 머리 + 모자
    hx = cx + (3 if k == 'look' else 0)
    cv.part(Head.ell_pts(hx, 16, 6, 7), (224, 182, 148), smooth=False, line=1.2, d=2)
    cv.part([(hx - 7, 13), (hx - 6, 6), (hx + 6, 6), (hx + 7, 13)], hat, d=2, line=1.2, smooth=False)
    cv.part([(hx - 13, 13), (hx, 11.4), (hx + 13, 13), (hx + 10, 15.5), (hx - 10, 15.5)], (50, 48, 68), d=2, line=1.2)
    if k == 'look':
        cv.line([(cx + 12, 26), (cx + 20, 18), (cx + 24, 15)], coat, 4)      # 눈 위로 올린 손
    cv.outer_contour(1.6)
    return cv.out()


# ------------------------------------------------------------------ 공개 재연 컷 r99~r102 (480x360, 글자 없음)
WOOD, WOOD_D = (118, 82, 62), (78, 54, 48)


def _wall(cv, tint, lx, ly, r=250, k=0.55):
    """벽 한 면: 램프 쪽이 밝은 남색 + 램프 빛무리."""
    H, W = cv.H, cv.W
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    d = np.hypot(xx - (lx + cv.m) * cv.ss, yy - (ly + cv.m) * cv.ss) / (r * cv.ss)
    kk = 0.70 + 0.55 * np.clip(1 - d, 0, 1)
    base = np.array(tint, np.float32)[None, None, :] * kk[..., None]
    cv.img.paste(Image.fromarray(np.clip(base, 0, 255).astype(np.uint8), 'RGB').convert('RGBA'), (0, 0))
    lamp_glow(cv, lx, ly, r, k)


def _lamp(cv, x, y, s=1.0):
    cv.part([(x - 2 * s, y + 8 * s), (x + 2 * s, y + 8 * s), (x + 2 * s, y + 30 * s), (x - 2 * s, y + 30 * s)], (70, 82, 70), smooth=False, line=1.2, silhouette=False)
    cv.part([(x - 12 * s, y + 32 * s), (x + 12 * s, y + 32 * s), (x + 9 * s, y + 28 * s), (x - 9 * s, y + 28 * s)], (60, 72, 64), smooth=False, line=1.2, silhouette=False)
    cv.part([(x - 7 * s, y), (x + 7 * s, y), (x + 14 * s, y + 16 * s), (x - 14 * s, y + 16 * s)], OCHRE, smooth=False, line=1.4, d=0, silhouette=False)
    cv.shape([(x - 5 * s, y + 2 * s), (x + 3 * s, y + 2 * s), (x + 6 * s, y + 12 * s), (x - 8 * s, y + 12 * s)], (255, 226, 150), smooth=False, alpha=0.8)


def _vignette(im, strength=0.45):
    a = np.array(im).astype(np.float32)
    h, w = a.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    d = np.hypot((xx - w / 2) / (w / 2), (yy - h * 0.48) / (h / 2))
    k = 1 - strength * np.clip(d - 0.45, 0, 1) ** 1.4
    a[..., :3] *= k[..., None]
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), im.mode)


def _fig(who, mood, scale, x, y, tilt=0.0):
    TILT_ADD[0] = tilt
    try:
        cv = Cv(320, 320)
        BUILD[who](cv, mood)
        cv.outer_contour(3.4)
        return cv.out(int(320 * scale), int(320 * scale)), (x, y)
    finally:
        TILT_ADD[0] = 0.0


def _ink_finish(im):
    """스틸·파노와 같은 말로 마감(2차): 어두운 면에 45도 가는 해칭 + 낟알. 평평한 벡터 느낌을 줄인다."""
    a = np.array(im).astype(np.float32)
    h, w = a.shape[:2]
    L = (a[..., 0] * 0.2126 + a[..., 1] * 0.7152 + a[..., 2] * 0.0722) / 255.0
    dark = np.clip((0.17 - L) / 0.11, 0, 1)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    ph = ((xx + yy) / 6.0) % 1.0
    d = np.minimum(ph, 1 - ph) * 6.0 / math.sqrt(2.0)
    hm = np.clip(0.85 + 0.5 - d, 0, 1) * dark
    a[..., :3] = a[..., :3] * (1 - hm[..., None] * 0.40) + np.array((50, 64, 124), np.float32) * (hm[..., None] * 0.40)
    rn = np.random.RandomState(5).normal(0, 1, (h, w)).astype(np.float32)
    a[..., :3] += rn[..., None] * 3.2
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), 'RGB')


def _compose(back, fig, fg):
    im = back.convert('RGBA')
    f, (x, y) = fig
    im.alpha_composite(f, (int(x), int(y)))
    im.alpha_composite(fg)
    return _ink_finish(_vignette(im.convert('RGB')))


def clasped(cv, x, y, skin, s=1.0):
    """깍지 낀 두 손(2차 보정: 마디가 있는 손가락). 왼손은 아래에서 오른쪽으로, 오른손은 위에서 왼쪽으로 포개진다."""
    sk = skin
    # 아래쪽 손(화면 왼쪽에서 들어온 손): 손등 + 오른쪽으로 뻗은 손가락
    hand_fold(cv, x - 14 * s, y + 3 * s, sk, flip=1, s=0.95 * s)
    # 위쪽 손(화면 오른쪽에서 들어온 손): 손가락이 왼쪽 위로 얹힌다
    hand_fold(cv, x + 14 * s, y - 3 * s, sk, flip=-1, s=0.95 * s)
    cv.line([(x - 6 * s, y - 14 * s), (x + 6 * s, y - 14 * s)], mix(INK, sk, 0.55), 0.8, smooth=False, alpha=0.6)


def _book_rows(cv, x0, x1, y0, rows, tone, wall, seed=3):
    import random
    rnd = random.Random(seed)
    for r in range(rows):
        y = y0 + r * 52
        cv.shape([(x0, y + 46), (x1, y + 46), (x1, y + 50), (x0, y + 50)], mix(wall, (150, 110, 70), 0.3), smooth=False)
        x = x0 + 3
        while x < x1 - 8:
            w = rnd.randint(6, 12)
            hh = rnd.randint(28, 42)
            cv.shape([(x, y + 46 - hh), (x + w, y + 46 - hh), (x + w, y + 46), (x, y + 46)], mix(wall, rnd.choice([(150, 90, 100), (90, 130, 150), (170, 150, 90), (110, 100, 160)]), 0.34), smooth=False)
            x += w + 1


def reveal(kind):
    W, H = 480, 360
    bk = Cv(W, H, ss=3, margin=20)
    fg = Cv(W, H, ss=3, margin=20)
    wall = (32, 40, 82)
    if kind == 'hale':
        _wall(bk, wall, 70, 150, 270, 0.55)
        _book_rows(bk, 330, 490, 10, 6, 0, wall)
        # 창과 달
        bk.shape([(40, 40), (130, 40), (130, 150), (40, 150)], (150, 180, 214), smooth=False, alpha=0.30)
        bk.line([(85, 40), (85, 150)], INK, 2.4, smooth=False)
        bk.line([(40, 95), (130, 95)], INK, 2.4, smooth=False)
        bk.shape(Head.ell_pts(104, 66, 9, 9), (240, 232, 200), smooth=False, alpha=0.7)
        # 안락의자 날개(사람 뒤)
        for sd, x in ((-1, 150), (1, 360)):
            bk.part([(x - 18, 120), (x + 18, 110), (x + 22, 360), (x - 22, 360)], (52, 98, 82), d=8, hatch=True, line=1.6, silhouette=False)
        bk.part([(160, 70), (350, 70), (360, 360), (150, 360)], (44, 84, 70), d=10, hatch=True, line=1.6, silhouette=False)
        fig = _fig('hale', 'calm', 0.84, 150, 58)
        # 앞: 소매 + 손 + 금지된 한 잔, 안락의자 앞턱, 곁탁자와 병
        _lamp(fg, 408, 168, 1.2)
        fg.part([(0, 316), (480, 304), (480, 380), (0, 380)], (44, 84, 70), d=12, hatch=True, line=1.8, silhouette=False)
        fg.part([(396, 244), (468, 244), (468, 250), (396, 250)], WOOD, smooth=False, line=1.4, silhouette=False)
        fg.part([(404, 250), (460, 250), (456, 360), (408, 360)], WOOD_D, smooth=False, line=1.4, d=6, silhouette=False)
        # 병
        fg.part([(412, 196), (426, 196), (428, 214), (434, 226), (434, 244), (404, 244), (404, 226), (410, 214)], (46, 92, 72), line=1.5, d=4, silhouette=False, n=6)
        fg.shape([(416, 190), (422, 190), (422, 198), (416, 198)], (120, 90, 60), smooth=False)
        # 안락의자 팔걸이 + 어깨에서 이어지는 팔: 어깨 -> 팔꿈치(팔걸이 위) -> 아래팔 -> 잔을 쥔 손
        fg.part([(346, 304), (396, 302), (400, 318), (394, 326), (346, 328)], (58, 108, 88), line=1.6, d=5, hatch=True, silhouette=False, n=5)
        fg.part([(348, 303), (394, 301), (396, 305), (350, 307)], (92, 146, 122), smooth=False, line=0, silhouette=False)
        # 잔(손 뒤): 손가락이 앞에서 감싼다
        fg.part([(296, 236), (322, 236), (319, 278), (299, 278)], (236, 170, 70), smooth=False, line=1.5, silhouette=False)
        fg.shape([(299, 249), (319, 249), (318, 258), (300, 258)], (255, 214, 130), smooth=False, alpha=0.8)
        fg.line([(301, 241), (302, 272)], (255, 240, 200), 1.0, alpha=0.8)
        arm_poly(fg, [(364, 278), (392, 310), (322, 292)], (40, 36, 26), (52, 66, 90), cuff=(232, 226, 210), d=8, trim=0.9)
        hand(fg, 316, 289, rot=-42, size=1.25, skin=(226, 184, 150), flip=-1, curl=1.0)
        return _compose(bk.out(rgb=True), fig, fg.out())
    if kind == 'oscar':
        _wall(bk, wall, 60, 190, 260, 0.6)
        bk.shape([(260, 30), (470, 30), (470, 170), (260, 170)], (150, 180, 214), smooth=False, alpha=0.24)
        bk.line([(365, 30), (365, 170)], INK, 2.4, smooth=False)
        for k, x in enumerate((30, 62, 94, 126, 158)):
            c = mix(wall, (190, 200, 220), 0.38)
            bk.line([(x, 40), (x, 74 + (k % 3) * 18)], c, 4)
        # 의자 등받이(사람 뒤): 어깨 위로 솟은 두 기둥 + 곡선 윗가로대 + 세로 살 + 기둥머리 장식
        for x_ in (150, 442):
            bk.part([(x_ - 8, 150), (x_ + 8, 150), (x_ + 8, 330), (x_ - 8, 330)], WOOD_D, smooth=False, line=1.6, d=3, hatch=True, silhouette=False)
            bk.part(Head.ell_pts(x_, 142, 11, 9, 18), WOOD, smooth=False, line=1.5, d=0, silhouette=False)
        for x_ in (176, 206, 396, 426):
            bk.part([(x_ - 3, 196), (x_ + 3, 196), (x_ + 3, 330), (x_ - 3, 330)], WOOD_D, smooth=False, line=1.2, d=0, silhouette=False)
        bk.part([(142, 176), (296, 168), (450, 176), (450, 200), (296, 192), (142, 200)], WOOD, line=1.6, d=6, hatch=True, silhouette=False, n=6)
        bk.line([(150, 180), (296, 173), (442, 180)], (170, 126, 96), 1.2, alpha=0.8)
        fig = _fig('oscar', 'down', 0.84, 160, 56, tilt=7)
        fg.part([(0, 300), (480, 296), (480, 380), (0, 380)], WOOD, smooth=False, line=1.8, d=10, hatch=True, silhouette=False)
        fg.part([(0, 296), (480, 292), (480, 304), (0, 308)], (150, 108, 80), smooth=False, line=1.6, silhouette=False)
        _lamp(fg, 70, 250, 1.3)
        # 베끼는 서류: 원본(왼쪽)과 사본(오른쪽)
        for (pts, rot) in (([(150, 318), (260, 312), (270, 352), (156, 360)], 0), ([(286, 312), (400, 316), (394, 358), (280, 352)], 0)):
            fg.part(pts, (240, 232, 210), smooth=False, line=1.4, d=0, silhouette=False)
        for k in range(5):
            fg.line([(160, 326 + k * 6), (252, 322 + k * 6)], (110, 100, 100), 1.0, smooth=False)
        for k in range(3):
            fg.line([(292, 324 + k * 7), (370 - k * 12, 326 + k * 7)], (50, 56, 90), 1.2, smooth=False)
        fg.shape(Head.ell_pts(236, 336, 9, 9), (200, 70, 60), smooth=False, alpha=0.85)
        # 어깨에서 이어지는 팔: 위팔 -> 팔꿈치(책상 위) -> 아래팔 -> 펜 든 손
        arm_poly(fg, [(368, 280), (398, 320), (336, 332)], (40, 34, 26), (238, 230, 210), cuff=(250, 246, 232), d=8, trim=0.9)
        hand(fg, 312, 331, rot=-98, size=1.22, skin=(226, 188, 152), flip=1, curl=1.0)
        fg.line([(304, 337), (286, 350)], (30, 30, 50), 2.6, smooth=False)
        return _compose(bk.out(rgb=True), fig, fg.out())
    if kind == 'hannah':
        _wall(bk, wall, 90, 230, 230, 0.55)
        # 아래층 부엌: 구리 냄비 줄, 선반, 아궁이 불빛
        bk.line([(250, 40), (470, 40)], (150, 130, 110), 4)
        for x, r in ((280, 24), (340, 28), (410, 22)):
            bk.line([(x, 40), (x, 64)], (170, 110, 70), 2)
            bk.part(Head.ell_pts(x, 90, r, r * 0.86), (188, 112, 66), smooth=False, line=1.5, d=4, silhouette=False)
            bk.shape(Head.ell_pts(x, 90, r * 0.7, r * 0.5), (60, 36, 40), smooth=False)
        bk.shape([(250, 170), (470, 170), (470, 178), (250, 178)], (130, 96, 70), smooth=False)
        for x in (270, 310, 360, 400, 440):
            bk.part([(x, 132), (x + 22, 132), (x + 22, 170), (x, 170)], (150, 190, 200), smooth=False, line=1.3, d=4, silhouette=False)
        bk.shape([(20, 190), (130, 190), (130, 360), (20, 360)], (44, 40, 56), smooth=False)
        lamp_glow(bk, 76, 300, 120, 0.7, (255, 140, 60))
        bk.shape([(40, 270), (110, 270), (110, 330), (40, 330)], (255, 160, 70), smooth=False, alpha=0.55)
        fig = _fig('hannah', 'doze', 0.84, 150, 58, tilt=10)
        fg.part([(0, 306), (480, 300), (480, 380), (0, 380)], WOOD, smooth=False, line=1.8, d=10, hatch=True, silhouette=False)
        fg.part([(0, 300), (480, 296), (480, 310), (0, 314)], (150, 108, 80), smooth=False, line=1.6, silhouette=False)
        # 식은 찻잔과 김
        fg.part([(358, 286), (392, 286), (388, 314), (362, 314)], (236, 230, 220), line=1.5, d=4, silhouette=False, n=4)
        fg.line([(392, 292), (402, 296), (392, 306)], INK, 1.6)
        fg.line([(372, 272), (368, 262), (374, 252), (370, 242)], (220, 222, 236), 1.6, alpha=0.7)
        fg.line([(380, 270), (384, 260), (378, 250)], (220, 222, 236), 1.4, alpha=0.5)
        # 접힌 손(턱 아래 앞치마 위)
        sleeve(fg, [(204, 296), (226, 322), (250, 322)], 30, (100, 112, 146), cuff=(236, 232, 224), d=5)
        sleeve(fg, [(330, 296), (310, 322), (286, 322)], 30, (100, 112, 146), cuff=(236, 232, 224), d=5)
        clasped(fg, 268, 314, (234, 198, 174), 1.0)
        return _compose(bk.out(rgb=True), fig, fg.out())
    # maya
    _wall(bk, wall, 70, 200, 250, 0.58)
    for r in range(4):
        for c in range(5):
            x0, y0 = 250 + c * 46, 20 + r * 62
            bk.shape([(x0, y0), (x0 + 42, y0), (x0 + 42, y0 + 56), (x0, y0 + 56)], mix(wall, (8, 10, 30), 0.5), smooth=False)
            bk.shape(Head.ell_pts(x0 + 21, y0 + 30, 14, 14), mix(wall, (230, 215, 170), 0.34), smooth=False)
            bk.shape(Head.ell_pts(x0 + 21, y0 + 30, 5, 5), mix(wall, (8, 10, 30), 0.5), smooth=False)
    bk.shape([(30, 40), (110, 40), (110, 130), (30, 130)], (150, 180, 214), smooth=False, alpha=0.26)
    bk.line([(70, 40), (70, 130)], INK, 2.2, smooth=False)
    fig = _fig('maya', 'down', 0.84, 150, 56, tilt=-6)
    fg.part([(0, 300), (480, 296), (480, 380), (0, 380)], WOOD, smooth=False, line=1.8, d=10, hatch=True, silhouette=False)
    fg.part([(0, 296), (480, 292), (480, 304), (0, 308)], (150, 108, 80), smooth=False, line=1.6, silhouette=False)
    _lamp(fg, 66, 248, 1.3)
    # 옛 해도(원본)와 베낀 종이: 해안선·수심 점
    fg.part([(150, 312), (330, 308), (340, 356), (150, 360)], (236, 224, 190), smooth=False, line=1.5, silhouette=False)
    fg.line([(160, 340), (190, 326), (220, 334), (250, 322), (290, 330), (320, 320)], (80, 70, 90), 1.4)
    for (x, y) in ((190, 344), (220, 348), (262, 340), (296, 346)):
        fg.shape(Head.ell_pts(x, y, 1.3, 1.3), (80, 70, 90), smooth=False)
    fg.part([(350, 316), (452, 320), (450, 358), (346, 354)], (244, 238, 218), smooth=False, line=1.5, silhouette=False)
    fg.line([(358, 340), (380, 330), (404, 336), (426, 328)], (60, 70, 120), 1.4)
    fg.line([(370, 302), (440, 352)], (190, 150, 90), 3.0, smooth=False)       # 자
    arm_poly(fg, [(364, 280), (408, 322), (392, 334)], (40, 34, 26), (236, 228, 208), cuff=(250, 246, 232), d=8, trim=0.9)
    hand(fg, 372, 335, rot=-100, size=1.2, skin=(214, 168, 132), flip=1, curl=1.0)
    fg.line([(364, 341), (348, 351)], (30, 30, 50), 2.4, smooth=False)
    return _compose(bk.out(rgb=True), fig, fg.out())
