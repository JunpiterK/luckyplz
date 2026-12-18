# -*- coding: utf-8 -*-
"""
style_ink.py - 「잉크와 등불」 합성 보조 (사건 1 에셋 제작, 2026-12-18).

lookdev/style_B_ink.py 의 compose(조도 밴드 + 해칭 + 외곽선)를 그대로 쓰되, 파노라마가 되도록 바꾼 부분만 둔다.

  1) 큐브 면 -> 등장방형 이음(stitch): 파노 카메라는 Freestyle 외곽선이 안 되므로 같은 눈 위치에서 원근 큐브 면
     6장(N E S W U D, 시야 92도)을 찍어 이어 붙인다. 패스(조도·알베도·노말·ID·선)를 이은 뒤에 합성하므로
     밴드 임계값(절대값)·해칭·종이 결·블러가 전부 이음 없이 이어진다.
  2) 파노용 하늘(방향으로 정해지는 평평한 인디고 띠 + 고정 방향의 달·별).
  3) 합성 영역(region): 가림막 레이어·패치는 파노 전체가 아니라 사각형만 이어 붙여 합성한다.
  4) 그림자·사람 윤곽 오버레이의 잉크 칠, 색을 단순 PIL 로 그리는 자리표시(초상·스프라이트·공개 재연)와 webp 마무리.

numpy 만 쓴다(Blender 안에서도 돈다). PIL 은 마무리·자리표시 함수 안에서만 가져온다(시스템 파이썬).
"""
import os
import sys
import math

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
LOOKDEV = os.path.normpath(os.path.join(HERE, '..', 'lookdev'))
if LOOKDEV not in sys.path:
    sys.path.insert(0, LOOKDEV)
import style_B_ink as sb  # noqa: E402  (bpy 가 없어도 import 된다)

# ------------------------------------------------------------------ 파노 규약 (CASE01 §0 · ENGINE.md)
PANO_W, PANO_H = 3240, 990
PPD = 9.0
PITCH_TOP, PITCH_BOT = 45.0, -65.0
FACE_FOV = 92.0
TF = math.tan(math.radians(FACE_FOV / 2))

# 면: (이름, 앞 f, 위 u). 오른쪽 r = f x u. 카메라 로컬 -Z 가 앞, +Y 가 위, +X 가 오른쪽
FACES = [
    ('N', (0, 1, 0), (0, 0, 1)),
    ('E', (1, 0, 0), (0, 0, 1)),
    ('S', (0, -1, 0), (0, 0, 1)),
    ('W', (-1, 0, 0), (0, 0, 1)),
    ('U', (0, 0, 1), (0, 1, 0)),
    ('D', (0, 0, -1), (0, 1, 0)),
]
FACE_IDX = {n: i for i, (n, _, _) in enumerate(FACES)}


def _basis(i):
    _, f, u = FACES[i]
    f, u = np.array(f, np.float32), np.array(u, np.float32)
    r = np.cross(f, u)
    return f, r, u


def face_size(ss=1):
    """중심에서 9px/도 가 되는 면 한 변(px)."""
    return int(round(2 * PPD * ss * 180.0 / math.pi * TF))


# 패스 묶음(채널 수) - 면마다 한 장의 (F,F,19)로 쌓아 한 번에 퍼 온다
KEYS = [('illD', 3), ('illI', 3), ('col', 3), ('emit', 3), ('nrm', 3), ('alpha', 1), ('idma', 1), ('idob', 1), ('fs', 1)]
NCH = sum(c for _, c in KEYS)


def pack(P):
    parts = []
    for k, c in KEYS:
        a = P[k]
        parts.append(a if a.ndim == 3 else a[..., None])
    return np.concatenate(parts, axis=-1).astype(np.float32)


def unpack(A):
    P = {}
    i = 0
    for k, c in KEYS:
        P[k] = A[..., i:i + c] if c > 1 else A[..., i]
        i += c
    return P


def derive(P):
    """load_cache 와 같은 파생 패스(조도 합·스카프·바다 마스크)."""
    a1 = np.maximum(P['alpha'], 1e-3)
    ma = P['idma'] / a1
    P['illum'] = P['illD'] + P['illI']
    P['scarf'] = np.clip(1.5 - np.abs(ma - 1.0) * 2.0, 0, 1) * (P['alpha'] > 0.02)
    P['sea'] = np.clip(1.5 - np.abs(ma - 2.0) * 2.0, 0, 1) * (P['alpha'] > 0.02)
    return P


# ------------------------------------------------------------------ 등장방형 <-> 큐브
def eq_dirs(x0, y0, w, h, ss=1):
    """영역(파노 px, ss=1 좌표)의 픽셀 중심 방향 (h*ss, w*ss, 3). 열 0 = 요 -180, 위 = 피치 +45."""
    Wf, Hf = PANO_W * ss, PANO_H * ss
    xs = (np.arange(x0 * ss, (x0 + w) * ss) + 0.5) / Wf * 360.0 - 180.0
    ys = PITCH_TOP - (np.arange(y0 * ss, (y0 + h) * ss) + 0.5) / Hf * (PITCH_TOP - PITCH_BOT)
    yaw = np.radians(xs)[None, :].astype(np.float64)
    p = np.radians(ys)[:, None].astype(np.float64)
    d = np.stack([np.sin(yaw) * np.cos(p), np.cos(yaw) * np.cos(p), np.sin(p) * np.ones_like(yaw)], -1)
    return d.astype(np.float32)


def _best_face(d):
    dots = np.stack([d @ _basis(i)[0] for i in range(len(FACES))], -1)
    return np.argmax(dots, -1)


def faces_for_region(x0, y0, w, h, ss=1):
    """영역을 덮으려면 어느 면이 필요한가(이름 목록)."""
    d = eq_dirs(x0, y0, w, h, ss)
    b = _best_face(d)
    return [FACES[i][0] for i in sorted(set(b.ravel().tolist()))]


def _bilinear(A, px, py):
    F = A.shape[0]
    px = np.clip(px, 0, F - 1.001)
    py = np.clip(py, 0, F - 1.001)
    x0 = np.floor(px).astype(np.int32)
    y0 = np.floor(py).astype(np.int32)
    fx = (px - x0)[:, None]
    fy = (py - y0)[:, None]
    a = A[y0, x0] * (1 - fx) + A[y0, x0 + 1] * fx
    b = A[y0 + 1, x0] * (1 - fx) + A[y0 + 1, x0 + 1] * fx
    return a * (1 - fy) + b * fy


def face_boxes(x0, y0, w, h, ss=1, pad=10):
    """영역을 덮는 면마다 필요한 면 이미지 사각형 {이름: (px0,py0,px1,py1)} (경계 렌더용, 이중선형 여유 pad)."""
    d = eq_dirs(x0, y0, w, h, ss)
    best = _best_face(d)
    F = face_size(ss)
    out = {}
    for i, (name, _, _) in enumerate(FACES):
        m = best == i
        if not m.any():
            continue
        f, r, u = _basis(i)
        dm = d[m]
        df = dm @ f
        px = ((dm @ r) / df / TF * 0.5 + 0.5) * F - 0.5
        py = (0.5 - (dm @ u) / df / TF * 0.5) * F - 0.5
        out[name] = (max(0, int(px.min()) - pad), max(0, int(py.min()) - pad),
                     min(F, int(px.max()) + pad + 2), min(F, int(py.max()) + pad + 2))
    return out


def stitch(face_arrays, x0, y0, w, h, ss=1):
    """face_arrays: {이름: (F,F,NCH)}. 반환 (h*ss, w*ss, NCH)."""
    d = eq_dirs(x0, y0, w, h, ss)
    best = _best_face(d)
    out = np.zeros(d.shape[:2] + (NCH,), np.float32)
    for i, (name, _, _) in enumerate(FACES):
        m = best == i
        if not m.any():
            continue
        A = face_arrays[name]
        F = A.shape[0]
        f, r, u = _basis(i)
        dm = d[m]
        df = dm @ f
        uu = (dm @ r) / df
        vv = (dm @ u) / df
        px = (uu / TF * 0.5 + 0.5) * F - 0.5
        py = (0.5 - vv / TF * 0.5) * F - 0.5
        out[m] = _bilinear(A, px, py)
    return out


# ------------------------------------------------------------------ 파노 합성
CTX = dict(x0=0, y0=0)
MOON = dict(yaw=8.0, pitch=18.0, r_deg=3.0)


def pano_sky(W, H, ss, view, moon):
    """방향으로 정해지는 밤하늘(창 밖에만 보인다). 영역 좌표 CTX 를 따른다."""
    x0, y0 = CTX['x0'] * ss, CTX['y0'] * ss
    Wf, Hf = PANO_W * ss, PANO_H * ss
    rows = y0 + np.arange(H)
    pitch = PITCH_TOP - (rows + 0.5) / Hf * (PITCH_TOP - PITCH_BOT)
    img = np.zeros((H, W, 3), np.float32)
    img[:] = sb.hexrgb(sb.C_DARK)
    img[pitch <= 14] = sb.hexrgb('#1A2042')
    img[pitch <= 3] = sb.hexrgb(sb.C_INDIGO)
    mx = (MOON['yaw'] + 180.0) / 360.0 * Wf - x0
    my = (PITCH_TOP - MOON['pitch']) / (PITCH_TOP - PITCH_BOT) * Hf - y0
    mr = MOON['r_deg'] * PPD * ss
    if -mr * 4 < mx < W + mr * 4 and -mr * 4 < my < H + mr * 4:
        for k, col in ((3.6, '#1D2650'), (2.5, '#2B3A66'), (1.6, sb.C_TEAL)):
            sb.draw_discs(img, mx, my, mr * k, col)
        sb.draw_discs(img, mx, my, mr, sb.C_CREAM)
        sb.draw_discs(img, mx + mr * 0.30, my - mr * 0.18, mr * 0.20, '#DCCFB0')
        sb.draw_discs(img, mx - mr * 0.35, my + mr * 0.25, mr * 0.14, '#DCCFB0')
    rnd = np.random.RandomState(7)
    for _ in range(160):
        sx = rnd.uniform(0, Wf)
        sy = rnd.uniform(0, Hf * 0.5)
        rad = rnd.uniform(1.0, 2.0) * ss
        if (sx - (mx + x0)) ** 2 + (sy - (my + y0)) ** 2 > (mr * 4.2) ** 2:
            sb.draw_discs(img, sx - x0, sy - y0, rad, sb.C_CREAM, 0.8)
    return img


def flat_sky(W, H, ss, view, moon):
    """평면도 바깥: 그림 밖 배경."""
    img = np.zeros((H, W, 3), np.float32)
    img[:] = sb.hexrgb('#101224')
    return img


def pano_cfg():
    cfg = dict(sb.CFG['fp'])
    cfg.update(vig=None, vigp=None)
    cfg['T'] = [0.012, 0.035, 0.10, 400.0]      # 오커 문턱을 끈다: 오커는 대상 4개의 몫(합성에서 칠함)
    return cfg


def compose_pano(P, x0=0, y0=0, ss=1, halo=None):
    """P: 영역을 이어 붙인 패스 사전(derive 끝). x0,y0 = 파노 px 좌표(ss=1 기준). 반환 (h,w,3) 표시색."""
    CTX['x0'], CTX['y0'] = x0, y0
    sb.make_sky = pano_sky
    H, W = P['alpha'].shape
    rain_n = max(40, int(900 * (W * H) / (900 * 1600.0)))
    return compose2(P, 'fp', ss, None, rain_n=rain_n, cfg=pano_cfg())


def compose_fp(P, ss, moon=None, extras=()):
    """1인칭 단일 카메라(클로즈업·정지·확대 창)."""
    CTX['x0'], CTX['y0'] = 0, 0
    sb.make_sky = pano_sky
    H, W = P['alpha'].shape
    return compose2(P, 'fp', ss, moon, rain_n=max(20, int(900 * (W * H) / (900 * 1600.0))), cfg=pano_cfg(), extras=extras)


def compose_tp(P, ss, plan=False):
    W = P['alpha'].shape[1]
    H = P['alpha'].shape[0]
    cfg = dict(sb.CFG['tp'])
    cfg['T'] = [cfg['T'][0], cfg['T'][1], cfg['T'][2], 400.0]       # 오커는 대상 4개의 몫
    if plan:
        sb.make_sky = flat_sky
        cfg['Lfloor'] = 0.205
        cfg['midhatch'] = 0
        return compose2(P, 'tp', ss, (-999, -999, 1), rain_n=1, cfg=cfg, accents=False)
    sb.make_sky = _stage_sky
    rain_n = max(20, int(900 * (W * H) / (900.0 * 1600 * ss * ss)))
    cfg['found'] = 130          # scene.IDX['found']
    cfg['vig'] = 0.925
    return compose2(P, 'tp', ss, (0.815 * W, 0.050 * H, 0.046 * W), rain_n=rain_n, cfg=cfg)


_tp_sky_orig = sb.make_sky


def _stage_sky(W, H, ss, view, moon):
    """r00 하늘: 원본과 같은 달·별, 단 띠 색은 아래로 갈수록 더 어둡다(아래쪽은 집 기초와 어둠으로 이어진다)."""
    img = np.zeros((H, W, 3), np.float32)
    y = (np.arange(H, dtype=np.float32) / H)[:, None, None]
    img[:] = sb.hexrgb(sb.C_DARK)
    img = np.where(y > 0.46, sb.hexrgb('#131630'), img)
    img = np.where(y > 0.72, sb.hexrgb('#0F1226'), img)
    mx, my, mr = moon
    for k, col in ((3.6, '#1D2650'), (2.5, '#2B3A66'), (1.6, sb.C_TEAL)):
        sb.draw_discs(img, mx, my, mr * k, col)
    sb.draw_discs(img, mx, my, mr, sb.C_CREAM)
    sb.draw_discs(img, mx + mr * 0.30, my - mr * 0.18, mr * 0.20, '#DCCFB0')
    sb.draw_discs(img, mx - mr * 0.35, my + mr * 0.25, mr * 0.14, '#DCCFB0')
    sb.draw_discs(img, mx + mr * 0.15, my + mr * 0.45, mr * 0.10, '#DCCFB0')
    rnd = np.random.RandomState(7)
    for _ in range(46):
        sx, sy = rnd.uniform(0, W), rnd.uniform(0, H * 0.30)
        if (sx - mx) ** 2 + (sy - my) ** 2 > (mr * 4.2) ** 2:
            sb.draw_discs(img, sx, sy, rnd.uniform(1.0, 2.0) * ss, sb.C_CREAM, 0.8)
    return img


# ------------------------------------------------------------------ 오버레이 칠
def hexrgb(h):
    return sb.hexrgb(h)


def dilate(m, r):
    return sb.dilate(m, int(r))


def rgba_u8(rgb, alpha=None):
    """(h,w,3) 0..1 표시색 [+ (h,w) 알파] -> (h,w,4) uint8"""
    h, w = rgb.shape[:2]
    a = np.ones((h, w), np.float32) if alpha is None else np.clip(alpha, 0, 1)
    out = np.zeros((h, w, 4), np.uint8)
    out[..., :3] = (np.clip(rgb, 0, 1) * 255 + 0.5).astype(np.uint8)
    out[..., 3] = (a * 255 + 0.5).astype(np.uint8)
    return out


def box_down(a, ss):
    """ss 배 슈퍼샘플 -> 상자 평균 (h,w[,c])"""
    if ss == 1:
        return a
    h, w = a.shape[:2]
    h2, w2 = h // ss, w // ss
    a = a[:h2 * ss, :w2 * ss]
    if a.ndim == 2:
        return a.reshape(h2, ss, w2, ss).mean(axis=(1, 3))
    return a.reshape(h2, ss, w2, ss, a.shape[2]).mean(axis=(1, 3))


def fill_overlay(mask, fill, edge=sb.INK, alpha=1.0, edge_px=2, edge_alpha=1.0):
    """마스크(0..1, 이미 ss 축소됨) -> RGBA uint8. 안쪽 fill, 바깥 가장자리 edge 선(잉크)."""
    ring = np.clip(dilate((mask > 0.2).astype(np.float32), edge_px) - (mask > 0.5), 0, 1)
    h, w = mask.shape
    rgb = np.zeros((h, w, 3), np.float32) + hexrgb(fill)
    a = np.clip(mask * alpha, 0, 1)
    rgb = rgb * (1 - ring[..., None]) + hexrgb(edge) * ring[..., None]
    a = np.maximum(a, ring * edge_alpha)
    return rgba_u8(rgb, a)


def _edt_in(m, nmax=36):
    """안쪽 거리(px) 근사: 4방향·8방향 침식을 번갈아 세어 팔각형 거리. scipy 없이(Blender 파이썬엔 scipy 가 없다)."""
    cur = m.copy()
    e = np.zeros(m.shape, np.float32)
    for i in range(nmax):
        if not cur.any():
            break
        e += cur
        p = np.pad(cur, 1, constant_values=False)
        er = cur & p[:-2, 1:-1] & p[2:, 1:-1] & p[1:-1, :-2] & p[1:-1, 2:]
        if i % 2:
            er = er & p[:-2, :-2] & p[:-2, 2:] & p[2:, :-2] & p[2:, 2:]
        cur = er
    return e


def puddle_overlay(m_pud, m_wet):
    """물웅덩이(r04, 2차): 진한 웅덩이(제도대 발치) + 옅은 물기 막(빗물 자국). 둘 다 물결치는 가장자리와 동심 파문 선.
    예전엔 거대한 불투명 타원 둘이었다 -> 물기 막은 옅게, 웅덩이는 또렷하게."""
    h, w = m_pud.shape
    rn = np.random.RandomState(4)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    wob = (np.sin(xx / 11.0 + yy / 17.0) * 0.5 + np.sin(xx / 5.3 - yy / 7.1) * 0.35) * 0.09          # 가장자리 일렁임

    def wavy(m, k=3.5):
        return (sb.box_blur(m.astype(np.float32), k) + wob > 0.5).astype(np.float32)
    out = np.zeros((h, w, 4), np.float32)

    def paint(rgb, a, mask):
        nonlocal out
        rgb = np.array(hexrgb(rgb), np.float32)
        mm = (mask * a)[..., None]
        out[..., :3] = out[..., :3] * (1 - mm) + rgb * mm
        out[..., 3:4] = np.maximum(out[..., 3:4], mm)
    wet = wavy(m_wet, 5.0)
    pud = wavy(m_pud, 2.5)
    # 2026-12-18: 물기 막(wet)은 옅은 윤곽선만 남아 폰에서 안 읽혔다 -> 안쪽으로 갈수록 짙어지는 창백한 물빛 면 + 파문 선 둘 + 반짝 점.
    #   웅덩이(pud)는 또렷한 청색 면에 파문 둘. 마스크(영역)는 그대로라 직사각형·핫 위치는 변하지 않는다.
    for m, fill, a0, a1, rings, ringc in ((wet, '#CFE4EC', 0.50, 0.34, (11, 24), '#F7FCFD'),
                                          (pud, '#4F7C94', 0.80, 0.10, (7, 15), '#BCD8E4')):
        if m.max() < 0.5:
            continue
        e = _edt_in(m > 0.5, 36)
        rgbf = np.array(hexrgb(fill), np.float32)
        aa = (a0 + a1 * np.clip(e / 16.0, 0, 1)) * (m > 0.5)
        mm = aa[..., None]
        out[..., :3] = out[..., :3] * (1 - mm) + rgbf * mm
        out[..., 3:4] = np.maximum(out[..., 3:4], mm)
        for ri, rr in enumerate(rings):                       # 안쪽으로 파문 선(바깥 것은 더 굵게)
            wd = 1.35 if ri == 0 else 1.05
            ln = np.clip(wd - np.abs(e - rr), 0, 1) * (m > 0.5)
            paint(ringc, 0.9 if ri == 0 else 0.7, ln)
        edge = np.clip(1.5 - np.abs(e - 1.0), 0, 1) * (m > 0.5)
        paint('#2E5A78', 0.95, edge)
        sp = (e > 2) & (e < 5) & (((xx + 2 * yy) % 37) < 8)
        paint('#FFFFFF', 0.85, sp.astype(np.float32) * (m > 0.5))
    return (np.clip(out, 0, 1) * 255 + 0.5).astype(np.uint8)


def ink_shadow(mask):
    """창에 선 그림자: 짙은 잉크 몸체. 가장자리는 안티앨리어싱만."""
    return rgba_u8(np.zeros(mask.shape + (3,), np.float32) + hexrgb('#0C0E1C'), np.clip(mask * 1.25, 0, 1) * 0.96)


# =====================================================================
# 자리표시 그림 (PIL) - 초상·스프라이트·아이콘·공개 재연 컷. draft 표시(assets.json 의 draft:1)로 2차 패스가 교체한다.
# =====================================================================
INK_ = (20, 22, 39)
INDIGO_ = (37, 48, 90)
STEEL_ = (94, 124, 138)
PAPER_ = (241, 231, 208)
LAMP_ = (242, 180, 65)
RED_ = (226, 69, 43)
SKIN_ = (233, 201, 166)
NAVY_ = (26, 32, 66)
TEAL_ = (60, 92, 104)

# 인물 팔레트: (옷, 머리, 보조색)
LOOK = {
    'hale': dict(coat=(76, 98, 112), hair=(214, 214, 220), acc=(160, 70, 60), kind='old_big'),
    'oscar': dict(coat=(72, 84, 140), hair=(48, 40, 60), acc=LAMP_, kind='young_big'),
    'hannah': dict(coat=PAPER_, hair=(150, 130, 120), acc=STEEL_, kind='aprons'),
    'maya': dict(coat=(130, 110, 190), hair=(60, 44, 70), acc=LAMP_, kind='young_small'),
    'toby': dict(coat=(150, 82, 70), hair=(110, 78, 56), acc=PAPER_, kind='child'),
    'finn': dict(coat=(44, 58, 108), hair=(70, 56, 44), acc=LAMP_, kind='cop'),
    'detective': dict(coat=(62, 70, 110), hair=(50, 44, 52), acc=RED_, kind='det'),
}

SPRITE_LAYOUT = {
    'r01': dict(cell=64, cols=8, rows=4, cells={
        'chip.hale': [0, 0], 'chip.oscar': [1, 0], 'chip.hannah': [2, 0], 'chip.maya': [3, 0], 'chip.toby': [4, 0],
        'chip.finn': [5, 0], 'chip.detective': [6, 0], 'mark.blocker': [7, 0],
        'puppet.idle': [0, 1], 'puppet.step1': [1, 1], 'puppet.step2': [2, 1], 'puppet.look': [3, 1],
        'spot': [4, 1], 'spot.on': [5, 1], 'spot.dais': [6, 1], 'spot.hot': [7, 1],
        'chip.hale.on': [0, 2], 'chip.oscar.on': [1, 2], 'chip.hannah.on': [2, 2], 'chip.maya.on': [3, 2],
        'chip.toby.on': [4, 2], 'chip.finn.on': [5, 2], 'chip.detective.on': [6, 2], 'mark.blocker.on': [7, 2],
        'chip.hale.dim': [0, 3], 'chip.oscar.dim': [1, 3], 'chip.hannah.dim': [2, 3], 'chip.maya.dim': [3, 3],
        'chip.toby.dim': [4, 3], 'chip.finn.dim': [5, 3], 'chip.detective.dim': [6, 3], 'mark.blocker.dim': [7, 3]}),
    'r05': dict(cell=64, cols=8, rows=2, cells={
        'eye': [0, 0], 'shutter': [1, 0], 'magnifier': [2, 0], 'notebook': [3, 0], 'hint': [4, 0], 'pin': [5, 0],
        'clock': [6, 0], 'flag': [7, 0], 'check': [0, 1], 'cross': [1, 1], 'lock': [2, 1], 'left': [3, 1],
        'right': [4, 1], 'plan': [5, 1], 'stage': [6, 1], 'question': [7, 1]}),
}

# 렌더가 아닌 PIL 로 그린(자리표시) id - 2차 패스가 진짜로 교체할 목록
DRAFT_IDS = set(['r01', 'r05'] + ['r%d' % i for i in range(31, 41)] + ['r%d' % i for i in range(90, 103)])


class Cv:
    """PIL 로 3배 크기로 그린 뒤 줄여 안티앨리어싱. 좌표는 최종 해상도 기준."""
    def __init__(self, w, h, bg=None, S=3):
        from PIL import Image, ImageDraw
        self.S, self.w, self.h = S, w, h
        self.im = Image.new('RGBA', (w * S, h * S), bg if bg else (0, 0, 0, 0))
        self.d = ImageDraw.Draw(self.im)

    def _p(self, pts):
        return [(x * self.S, y * self.S) for x, y in pts]

    def poly(self, pts, fill, line=None, lw=2.0):
        self.d.polygon(self._p(pts), fill=fill + (255,) if len(fill) == 3 else fill)
        if line:
            self.d.line(self._p(list(pts) + [pts[0]]), fill=line + (255,), width=int(lw * self.S), joint='curve')

    def ell(self, cx, cy, rx, ry, fill, line=None, lw=2.0):
        b = [(cx - rx) * self.S, (cy - ry) * self.S, (cx + rx) * self.S, (cy + ry) * self.S]
        self.d.ellipse(b, fill=(fill + (255,) if fill and len(fill) == 3 else fill),
                       outline=(line + (255,) if line else None), width=int(lw * self.S))

    def rect(self, x0, y0, x1, y1, fill, line=None, lw=2.0, r=0):
        b = [x0 * self.S, y0 * self.S, x1 * self.S, y1 * self.S]
        if r:
            self.d.rounded_rectangle(b, radius=r * self.S, fill=fill + (255,) if fill else None,
                                     outline=line + (255,) if line else None, width=int(lw * self.S))
        else:
            self.d.rectangle(b, fill=fill + (255,) if fill else None, outline=line + (255,) if line else None,
                             width=int(lw * self.S))

    def line(self, pts, col, lw=2.0):
        self.d.line(self._p(pts), fill=col + (255,), width=int(lw * self.S), joint='curve')

    def arc(self, cx, cy, rx, ry, a0, a1, col, lw=2.0):
        b = [(cx - rx) * self.S, (cy - ry) * self.S, (cx + rx) * self.S, (cy + ry) * self.S]
        self.d.arc(b, a0, a1, fill=col + (255,), width=int(lw * self.S))

    def done(self):
        from PIL import Image
        im = self.im.resize((self.w, self.h), Image.LANCZOS)
        return np.array(im)


def _backdrop(c, w, h, seed=0):
    """인디고 평면 세 장 + 해칭 + 램프 후광(오커 원반)."""
    c.rect(0, 0, w, h, INDIGO_)
    c.rect(0, h * 0.62, w, h, NAVY_)
    for k in range(-h, w, 11):
        c.line([(k, h), (k + h, 0)], (44, 56, 104), 1.0)
    c.ell(w * 0.78, h * 0.22, w * 0.20, w * 0.20, (70, 70, 96))
    c.ell(w * 0.78, h * 0.22, w * 0.12, w * 0.12, LAMP_)


def draw_bust(c, who, mood, cx, base, sc):
    """가슴 위 인물. cx = 가운데, base = 어깨 아래 y, sc = 크기 배율(160 기준 1.0)."""
    L = LOOK[who]
    k = L['kind']
    big = k in ('old_big', 'young_big')
    child = k == 'child'
    shw = (46 if big else 40 if not child else 34) * sc
    hr = (27 if not child else 25) * sc
    hy = base - (60 if not child else 52) * sc
    # 어깨 + 옷
    c.poly([(cx - shw, base), (cx - shw * 0.9, base - 24 * sc), (cx - 14 * sc, base - 34 * sc), (cx + 14 * sc, base - 34 * sc),
            (cx + shw * 0.9, base - 24 * sc), (cx + shw, base)], L['coat'], INK_, 3 * sc)
    if k == 'aprons':
        c.poly([(cx - 22 * sc, base), (cx - 17 * sc, base - 26 * sc), (cx + 17 * sc, base - 26 * sc), (cx + 22 * sc, base)],
               PAPER_, INK_, 2 * sc)
    if k == 'old_big':
        c.poly([(cx - 8 * sc, base - 34 * sc), (cx + 8 * sc, base - 34 * sc), (cx, base - 16 * sc)], L['acc'], INK_, 2 * sc)
    if k == 'young_big':
        c.poly([(cx - 14 * sc, base - 34 * sc), (cx + 14 * sc, base - 34 * sc), (cx, base - 14 * sc)], (230, 210, 150), INK_, 2 * sc)
    if k == 'young_small':
        c.rect(cx - 17 * sc, base - 40 * sc, cx + 17 * sc, base - 30 * sc, L['acc'], INK_, 2 * sc, r=4 * sc)
    if k == 'det':
        c.rect(cx - 18 * sc, base - 40 * sc, cx + 18 * sc, base - 30 * sc, RED_, INK_, 2 * sc, r=5 * sc)
    # 목 + 머리
    c.rect(cx - 8 * sc, hy + hr * 0.8, cx + 8 * sc, base - 30 * sc, SKIN_, INK_, 2 * sc)
    c.ell(cx, hy, hr * 0.92, hr, SKIN_, INK_, 3 * sc)
    # 머리카락 / 모자
    if k == 'old_big':
        c.arc(cx, hy, hr * 0.92, hr, 180, 360, L['hair'], 9 * sc)
        c.poly([(cx - 14 * sc, hy + 9 * sc), (cx, hy + 6 * sc), (cx + 14 * sc, hy + 9 * sc), (cx, hy + 15 * sc)], L['hair'], INK_, 1.5 * sc)
    elif k == 'aprons':
        c.arc(cx, hy, hr * 0.92, hr, 170, 370, L['hair'], 8 * sc)
        c.ell(cx, hy - hr - 4 * sc, 11 * sc, 9 * sc, L['hair'], INK_, 2 * sc)
    elif k == 'young_small':
        c.arc(cx, hy, hr * 0.95, hr * 1.02, 160, 380, L['hair'], 10 * sc)
    elif k == 'child':
        c.arc(cx, hy, hr * 0.92, hr, 180, 360, L['hair'], 8 * sc)
        c.poly([(cx - hr, hy - 4 * sc), (cx - 2 * sc, hy - hr * 1.15), (cx + hr, hy - 4 * sc)], L['hair'], INK_, 2 * sc)
    elif k == 'cop' or k == 'det':
        col = (44, 58, 108) if k == 'cop' else (80, 84, 108)
        c.rect(cx - hr, hy - hr * 1.05, cx + hr, hy - hr * 0.35, col, INK_, 2.5 * sc, r=5 * sc)
        c.rect(cx - hr * 1.25, hy - hr * 0.45, cx + hr * 1.25, hy - hr * 0.25, col, INK_, 2 * sc)
        if k == 'cop':
            c.ell(cx, hy - hr * 0.75, 3 * sc, 3 * sc, LAMP_, INK_, 1 * sc)
    else:
        c.arc(cx, hy, hr * 0.95, hr, 180, 360, L['hair'], 9 * sc)
    # 얼굴
    ey = hy + 3 * sc
    if mood == 'caught':
        for sx in (-1, 1):
            c.ell(cx + sx * 9 * sc, ey, 6 * sc, 6.5 * sc, PAPER_, INK_, 2 * sc)
            c.ell(cx + sx * 9 * sc, ey + sc, 2.4 * sc, 2.4 * sc, INK_)
            c.line([(cx + sx * 15 * sc, ey - 11 * sc), (cx + sx * 4 * sc, ey - 14 * sc + sx * 3 * sc)], INK_, 2 * sc)
        c.ell(cx, hy + 17 * sc, 5 * sc, 6.5 * sc, (90, 40, 50), INK_, 2 * sc)
        c.poly([(cx + 24 * sc, hy - 12 * sc), (cx + 28 * sc, hy - 2 * sc), (cx + 20 * sc, hy - 2 * sc)], (150, 200, 220), INK_, 1.5 * sc)
    else:
        for sx in (-1, 1):
            c.ell(cx + sx * 9 * sc, ey, 2.6 * sc, 3.2 * sc, INK_)
            c.line([(cx + sx * 14 * sc, ey - 8 * sc), (cx + sx * 5 * sc, ey - 8 * sc)], INK_, 2 * sc)
        c.line([(cx - 6 * sc, hy + 16 * sc), (cx, hy + 18 * sc), (cx + 6 * sc, hy + 16 * sc)], INK_, 2 * sc)
    if who == 'hale':
        c.poly([(cx - 12 * sc, hy + 12 * sc), (cx, hy + 9 * sc), (cx + 12 * sc, hy + 12 * sc), (cx, hy + 15 * sc)], L['hair'], INK_, 1.5 * sc)
    if who in ('hannah', 'maya'):
        for sx in (-1, 1):
            c.ell(cx + sx * 9 * sc, ey, 7.5 * sc, 7.5 * sc, None, INK_, 1.8 * sc)
        c.line([(cx - 2 * sc, ey), (cx + 2 * sc, ey)], INK_, 1.5 * sc)


def portrait(who, mood):
    c = Cv(160, 160)
    _backdrop(c, 160, 160)
    draw_bust(c, who, mood, 80, 168, 1.35 if who != 'toby' else 1.2)
    return c.done()


def chip(who, state=''):
    c = Cv(64, 64)
    c.ell(32, 32, 30, 30, (30, 36, 74) if state != 'dim' else (28, 30, 44), (LAMP_ if state == 'on' else STEEL_), 3 if state == 'on' else 2)
    if who == 'blocker':
        c.rect(14, 16, 50, 48, (200, 170, 120) if state != 'dim' else (90, 84, 80), INK_, 2.5)
        for x in (26, 38):
            c.line([(x, 16), (x, 48)], INK_, 1.5)
        return c.done()
    draw_bust(c, who, 'calm', 32, 72, 0.5)
    a = c.done()
    # 원 바깥 투명하게
    yy, xx = np.mgrid[0:64, 0:64]
    m = ((xx - 31.5) ** 2 + (yy - 31.5) ** 2) <= 30.5 ** 2
    a[..., 3] = np.where(m, a[..., 3], 0)
    if state == 'dim':
        g = a[..., :3].mean(-1, keepdims=True)
        a[..., :3] = (g * 0.7 + a[..., :3] * 0.3).astype(np.uint8)
    return a


def sprite_sheet_r01():
    sheet = np.zeros((256, 512, 4), np.uint8)
    cells = SPRITE_LAYOUT['r01']['cells']

    def put(name, arr):
        cx, cy = cells[name]
        sheet[cy * 64:cy * 64 + 64, cx * 64:cx * 64 + 64] = arr
    for who in ('hale', 'oscar', 'hannah', 'maya', 'toby', 'finn', 'detective', 'blocker'):
        base = 'chip.' + who if who != 'blocker' else 'mark.blocker'
        put(base, chip(who, ''))
        put(base + '.on', chip(who, 'on'))
        put(base + '.dim', chip(who, 'dim'))
    # 탐정 인형 4컷 + 자리 표식
    for nm, lean in (('puppet.idle', 0), ('puppet.step1', 1), ('puppet.step2', -1), ('puppet.look', 0)):
        c = Cv(64, 64)
        c.ell(32, 58, 14, 4, (10, 12, 24, 120))
        c.rect(24 + lean * 2, 28, 40 + lean * 2, 52, (62, 70, 110), INK_, 2.5, r=3)
        c.rect(23 + lean * 3, 50, 31, 58, INK_, None)
        c.rect(33 - lean * 3, 50, 41, 58, INK_, None)
        c.ell(32 + lean * 2, 20, 9, 10, SKIN_, INK_, 2.5)
        c.rect(22 + lean * 2, 10, 42 + lean * 2, 16, (80, 84, 108), INK_, 2, r=2)
        c.rect(26 + lean * 2, 5, 38 + lean * 2, 12, (80, 84, 108), INK_, 2, r=2)
        c.rect(25 + lean * 2, 28, 39 + lean * 2, 33, RED_, INK_, 1.5)
        put(nm, c.done())
    for nm, col, lw in (('spot', STEEL_, 2), ('spot.on', LAMP_, 3), ('spot.dais', PAPER_, 2), ('spot.hot', RED_, 3)):
        c = Cv(64, 64)
        c.ell(32, 32, 20, 20, None, col, lw)
        c.ell(32, 32, 7, 7, col, INK_, 1.5)
        put(nm, c.done())
    return sheet


def icon(name):
    c = Cv(64, 64)
    P_, I_, L_ = PAPER_, INK_, LAMP_
    if name == 'eye':
        c.poly([(8, 32), (20, 20), (44, 20), (56, 32), (44, 44), (20, 44)], P_, I_, 3)
        c.ell(32, 32, 9, 9, (60, 80, 140), I_, 2.5)
        c.ell(32, 32, 4, 4, I_)
    elif name == 'shutter':
        c.rect(8, 18, 56, 50, P_, I_, 3, r=6)
        c.ell(32, 34, 12, 12, (60, 80, 140), I_, 3)
        c.rect(40, 12, 50, 18, L_, I_, 2)
    elif name == 'magnifier':
        c.ell(27, 27, 15, 15, (150, 190, 205, 90), I_, 3.5)
        c.line([(38, 38), (54, 54)], I_, 7)
        c.line([(38, 38), (54, 54)], L_, 3.5)
    elif name == 'notebook':
        c.rect(14, 8, 50, 56, (110, 66, 60), I_, 3, r=3)
        c.rect(20, 14, 46, 50, P_, I_, 2)
        for y in (22, 30, 38):
            c.line([(24, y), (42, y)], I_, 1.5)
    elif name == 'hint':
        c.ell(32, 26, 15, 15, L_, I_, 3)
        c.rect(25, 40, 39, 52, (150, 150, 160), I_, 2.5, r=2)
        c.line([(28, 56), (36, 56)], I_, 2.5)
    elif name == 'pin':
        c.ell(32, 24, 14, 14, RED_, I_, 3)
        c.poly([(22, 32), (42, 32), (32, 56)], RED_, I_, 3)
        c.ell(32, 24, 5, 5, P_, I_, 2)
    elif name == 'clock':
        c.ell(32, 34, 22, 22, P_, I_, 3)
        c.line([(32, 34), (32, 20)], I_, 3)
        c.line([(32, 34), (42, 38)], I_, 3)
        c.ell(32, 10, 5, 5, L_, I_, 2)
    elif name == 'flag':
        c.line([(18, 10), (18, 56)], I_, 4)
        c.poly([(20, 12), (52, 20), (20, 32)], RED_, I_, 3)
    elif name == 'check':
        c.line([(14, 34), (27, 46), (50, 18)], (110, 200, 150), 8)
    elif name == 'cross':
        c.line([(16, 16), (48, 48)], RED_, 8)
        c.line([(48, 16), (16, 48)], RED_, 8)
    elif name == 'lock':
        c.arc(32, 26, 11, 13, 180, 360, P_, 5)
        c.rect(16, 28, 48, 54, L_, I_, 3, r=4)
        c.ell(32, 40, 4, 4, I_)
    elif name in ('left', 'right'):
        s = -1 if name == 'left' else 1
        c.poly([(32 - 16 * s, 32), (32 + 4 * s, 12), (32 + 4 * s, 24), (32 + 18 * s, 24), (32 + 18 * s, 40),
                (32 + 4 * s, 40), (32 + 4 * s, 52)], P_, I_, 3)
    elif name == 'plan':
        c.rect(10, 12, 54, 52, (60, 80, 140), I_, 3)
        c.line([(10, 32), (30, 32), (30, 52)], P_, 2.5)
        c.rect(36, 18, 48, 28, L_, I_, 1.5)
    elif name == 'stage':
        c.poly([(8, 28), (32, 10), (56, 28), (56, 52), (8, 52)], (60, 80, 140), I_, 3)
        c.rect(26, 34, 38, 52, L_, I_, 2)
    elif name == 'question':
        c.ell(32, 32, 24, 24, (30, 36, 74), L_, 3)
        c.arc(32, 26, 9, 9, 180, 450, P_, 5)
        c.line([(32, 35), (32, 40)], P_, 5)
        c.ell(32, 48, 2.6, 2.6, P_)
    return c.done()


def icon_sheet_r05():
    sheet = np.zeros((128, 512, 4), np.uint8)
    for nm, (cx, cy) in SPRITE_LAYOUT['r05']['cells'].items():
        sheet[cy * 64:cy * 64 + 64, cx * 64:cx * 64 + 64] = icon(nm)
    return sheet


# --- 공개 재연 컷 (480x360) ------------------------------------------------
def _scene_base(c, w=480, h=360):
    _backdrop(c, w, h)
    c.rect(0, 250, w, h, (30, 28, 50))
    c.line([(0, 250), (w, 250)], INK_, 3)


def reveal(key):
    w, h = 480, 360
    c = Cv(w, h)
    _scene_base(c)
    if key.startswith('ice:'):
        n = int(key.split(':')[1])
        # 제도대(기울어진 판) + 얼음 세 조각이 줄어들고 물줄기가 길어진다
        c.poly([(70, 120), (410, 90), (430, 270), (50, 285)], (120, 90, 70), INK_, 4)
        c.poly([(86, 132), (396, 106), (412, 256), (68, 270)], PAPER_, INK_, 2.5)
        for k in range(8):
            c.line([(96 + k * 38, 140 - k), (84 + k * 40, 262)], (210, 200, 180), 1)
        sz = [34, 29, 24, 18, 12, 6][n - 1]
        for (x, y) in ((140, 160), (205, 168), (270, 156)):
            c.rect(x, y, x + sz, y + sz * 0.9, (190, 225, 235), INK_, 2)
        # 물줄기
        ln = 30 + n * 28
        c.line([(205 + sz * 0.5, 170), (200, 170 + ln)], (130, 190, 215), 5)
        c.line([(140 + sz * 0.5, 165), (150, 165 + ln * 0.8)], (130, 190, 215), 4)
        if n >= 5:
            c.ell(190, 262, 40, 9, (130, 190, 215), INK_, 2)
        if n == 6:
            c.rect(300, 215, 360, 262, (90, 90, 120), INK_, 3, r=5)
            c.line([(305, 225), (355, 252)], PAPER_, 3)
    elif key == 'open:scope':
        c.line([(60, 300), (260, 120)], (130, 110, 70), 34)
        c.line([(60, 300), (260, 120)], INK_, 3)
        c.poly([(250, 100), (310, 60), (330, 90), (270, 128)], (120, 120, 140), INK_, 3)
        c.rect(300, 200, 420, 240, PAPER_, INK_, 3, r=18)
        c.line([(310, 210), (410, 230)], (150, 130, 100), 2)
        c.line([(300, 220), (240, 160)], LAMP_, 3)
    elif key == 'open:chest':
        c.rect(110, 180, 370, 290, (96, 62, 48), INK_, 4)
        c.poly([(100, 180), (380, 180), (350, 120), (130, 120)], (120, 82, 60), INK_, 4)
        c.rect(140, 195, 340, 235, PAPER_, INK_, 3, r=18)
        c.line([(150, 210), (330, 220)], (150, 130, 100), 2)
        c.rect(228, 168, 252, 196, LAMP_, INK_, 2)
    elif key == 'real-spot':
        c.rect(150, 40, 330, 200, (24, 28, 62), INK_, 4)
        c.line([(240, 40), (240, 200)], INK_, 4)
        c.line([(150, 120), (330, 120)], INK_, 4)
        c.rect(110, 250, 370, 285, (96, 70, 60), INK_, 3)
        c.ell(240, 230, 20, 20, INK_)
        c.poly([(214, 300), (222, 215), (258, 215), (266, 300)], INK_)
        c.ell(240, 205, 15, 17, INK_)
        c.ell(240, 258, 30, 7, None, LAMP_, 3)
        c.line([(228, 250), (252, 266)], LAMP_, 3)
        c.line([(252, 250), (228, 266)], LAMP_, 3)
    elif key.startswith('story:'):
        who = key.split(':')[1]
        c.rect(90, 190, 390, 290, (74, 58, 66), INK_, 3)
        if who == 'hale':      # 위스키 한 잔 + 문
            c.rect(300, 80, 380, 250, (110, 70, 56), INK_, 4)
            c.ell(364, 168, 5, 5, LAMP_, INK_, 1.5)
            c.poly([(150, 220), (200, 220), (194, 270), (156, 270)], (200, 140, 60), INK_, 3)
            c.line([(146, 220), (204, 220)], INK_, 3)
        elif who == 'oscar':   # 서류 더미 + 펜
            for k in range(4):
                c.poly([(130 + k * 10, 250 - k * 10), (270 + k * 10, 244 - k * 10), (280 + k * 10, 280 - k * 10), (140 + k * 10, 288 - k * 10)], PAPER_, INK_, 2.5)
            c.line([(300, 270), (360, 220)], LAMP_, 5)
        elif who == 'hannah':  # 의자 + 졸음
            c.rect(150, 170, 230, 250, (120, 90, 70), INK_, 4, r=6)
            c.rect(140, 240, 240, 258, (90, 66, 50), INK_, 3)
            c.rect(300, 220, 360, 270, STEEL_, INK_, 3, r=6)
            for i, s in enumerate((14, 20, 26)):
                c.line([(260 + i * 14, 150 - i * 14), (260 + i * 14 + s, 150 - i * 14), (260 + i * 14, 150 - i * 14 + s), (260 + i * 14 + s, 150 - i * 14 + s)], PAPER_, 3)
        else:                  # maya: 책장 + 펼친 책 + 연필
            for k in range(6):
                c.rect(110 + k * 24, 80, 130 + k * 24, 190, [(120, 90, 130), LAMP_, STEEL_][k % 3], INK_, 2)
            c.poly([(200, 262), (260, 238), (320, 262), (260, 286)], PAPER_, INK_, 3)
            c.line([(260, 238), (260, 286)], INK_, 2)
            c.line([(330, 250), (370, 214)], LAMP_, 5)
    return c.done()


def pil_art(iid, it):
    """PIL 로 그리는 id -> RGBA uint8 (자리표시)."""
    n = int(iid[1:])
    if iid == 'r01':
        return sprite_sheet_r01()
    if iid == 'r05':
        return icon_sheet_r05()
    if it['kind'] == 'portrait':
        who, _, mood = str(it['state']).partition(':')
        return portrait(who, mood or 'calm')
    if it['kind'] == 'reveal':
        return reveal(str(it['state']))
    raise ValueError(iid)


# =====================================================================
# 최종 그림용 합성 (compose2) - lookdev/style_B_ink.compose 를 고치지 않고 여기서 바꾼다.
#   1) 조도 밴드 경계: 로그 조도를 선·재질 경계에서 막은 채 부드럽게(가중 평균) 한 뒤 문턱을 건다 -> 큰 형태가 잔잔한 곡선
#      (원인: 광원 패스는 디노이즈되지 않아 낮은 샘플에서 문턱이 자글거렸다. 결과를 흐리는 게 아니라 문턱 앞에서 다룬다)
#   2) 오커(황토)는 램프 빛이 닿은 곳 + 대상 네 개만. 문턱 T3 를 사실상 끄고 매단 등은 장면 쪽에서 차갑게 눌러 둔다
#   3) 대상 4개 강조: 오브젝트 번호(IDX)로 마스크를 따서 오커 채움 + 크림 테두리 반짝임 + 좁은 후광을 2D 로 칠한다(기하 불변)
# =====================================================================
ACC = dict(lamp=20, jug=30, e1=40, e2=50)      # scene.IDX 와 같아야 한다
IDXB, IDXS = 100, 110
CALM = dict(r=4, r_big=13, g0=0.035, edge_r=2)                       # 조도 평활 반경(px, ss=1 기준) · 경계 보호 팽창


def _opened(m, r=1):
    """1px 짜리 오검출(번호 평균이 우연히 일치)을 지우는 열림 연산."""
    e = 1.0 - sb.dilate(1.0 - m, r)
    return sb.dilate(e, r)


def id_mask(ob, k, tol=0.30):
    return _opened((np.abs(ob - k) < tol).astype(np.float32), 1)


def _wblur(x, w, r):
    return sb.box_blur(x * w, r) / np.maximum(sb.box_blur(w, r), 1e-3)


def smooth_log_light(Lb, edge, ss, r=None):
    """로그 조도 평활. 선·재질 경계(edge)는 넘지 않는다. 평탄한 곳(잡음만 있는 곳)은 크게, 진짜 그림자 경계 근처는 작게."""
    r1 = (r or CALM['r']) * ss
    r2 = CALM['r_big'] * ss
    w = (1.0 - edge).astype(np.float32)
    lg = np.log(np.maximum(Lb, 1e-4)).astype(np.float32)
    s1 = _wblur(lg, w, r1)
    s2 = _wblur(lg, w, r2)
    gy, gx = np.gradient(s2)
    gm = np.hypot(gx, gy) * ss                          # 로그 조도의 px 당 변화
    k = np.clip(gm / CALM['g0'], 0, 1)
    k = sb.box_blur(k, 2 * ss)
    sm = s2 * (1 - k) + s1 * k
    den = sb.box_blur(w, r1)
    return np.exp(np.where(den > 0.08, sm, lg))


def _glint(base, m, ss, diam, corner='tl'):
    """대상 위 반짝임: 십자 4갈래 별 + 가운데 흰 점. 작은 대상일수록 별을 상대적으로 크게(전체 눈길이 비슷해지게)."""
    ys, xs = np.nonzero(m > 0.5)
    if len(xs) < 4:
        return base
    x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
    w, h = x1 - x0 + 1, y1 - y0 + 1
    fx, fy = (0.28, 0.24) if corner == 'tl' else (0.72, 0.24)
    cx, cy = x0 + w * fx, y0 + h * fy
    L = float(np.clip(0.55 * diam + 7.0, 9.0, 24.0)) * ss
    Hh, Ww = m.shape
    xa, xb = int(max(0, cx - L - 3)), int(min(Ww, cx + L + 4))
    ya, yb = int(max(0, cy - L - 3)), int(min(Hh, cy + L + 4))
    if xa >= xb or ya >= yb:
        return base
    yy, xx = np.mgrid[ya:yb, xa:xb].astype(np.float32)
    dx, dy = np.abs(xx - cx), np.abs(yy - cy)
    th = 0.9 * ss
    arm_h = np.clip(1.0 - dx / L, 0, 1) ** 1.6 * np.clip(th + 0.6 - dy, 0, 1)
    arm_v = np.clip(1.0 - dy / L, 0, 1) ** 1.6 * np.clip(th + 0.6 - dx, 0, 1)
    core = np.clip(1.0 - np.hypot(dx, dy) / (2.6 * ss), 0, 1)
    star = np.clip(np.maximum.reduce([arm_h, arm_v]) + core, 0, 1)
    cream = sb.hexrgb('#FFF6D8')
    blk = base[ya:yb, xa:xb]
    base = base.copy()
    base[ya:yb, xa:xb] = blk * (1 - star[..., None]) + cream * star[..., None]
    return base


def paint_target(base, m, ss, glow=True, corner='tl'):
    """대상 하나: 오커 채움 + 안쪽 크림 테두리 + 바깥 후광 + 반짝임(2차).
    후광 반경은 대상이 작을수록 크게 잡아 네 대상의 눈길을 비슷하게 맞춘다(작은 램프·주전자가 큰 액자에 묻히지 않게)."""
    if m.max() < 0.5:
        return base, np.zeros_like(m)
    ochre, cream = sb.hexrgb(sb.C_OCHRE), sb.hexrgb(sb.C_CREAM)
    area = float((m > 0.5).sum()) / (ss * ss)
    diam = 2.0 * math.sqrt(area / math.pi)
    fill = np.clip(m, 0, 1)[..., None]
    sh_x = np.roll(m, int(round(3 * ss)), axis=1)
    sh_y = np.roll(m, int(round(2 * ss)), axis=0)
    rim = np.clip(m * (1 - sh_x * sh_y), 0, 1)
    out = base * (1 - fill) + ochre * fill
    out = out * (1 - rim[..., None] * 0.9) + cream * rim[..., None] * 0.9
    halo = np.zeros_like(m)
    if glow:
        rh = float(np.clip(17.0 - 0.30 * diam, 5.0, 13.0))
        dil = sb.dilate(m, int(round(rh * 0.45 * ss)))
        h = sb.box_blur(dil, rh * 0.55 * ss)
        halo = np.clip(h * 1.5, 0, 1) * (1 - m) * 0.78
        # 후광 안쪽 띠는 크림에 가깝게(따뜻한 테두리 빛)
        inner = np.clip(sb.box_blur(sb.dilate(m, int(round(1.6 * ss))), 1.2 * ss) - m, 0, 1) * 0.55
        out = out * (1 - halo[..., None]) + ochre * halo[..., None]
        out = out * (1 - inner[..., None]) + sb.hexrgb('#FFE9B0') * inner[..., None]
    out = _glint(out, m, ss, diam, corner)
    return out, np.clip(m + halo, 0, 1)


def compose2(P, view, ss, moon, rain_n=900, cfg=None, accents=True, calm=True, extras=()):
    cfg = cfg or sb.CFG[view]
    alpha = np.clip(P['alpha'], 0, 1)
    H, W = alpha.shape
    a1 = np.maximum(alpha, 1e-3)[..., None]
    illD = P['illD'] / a1
    illI = P['illI'] / a1
    col = np.clip(P['col'] / a1, 0, 1.5)
    emit = P['emit']

    def _lum(x):
        return x[..., 0] * 0.2126 + x[..., 1] * 0.7152 + x[..., 2] * 0.0722
    ob = P['idob'] / a1[..., 0]
    # --- 경계 지도(선·구조·번호 경계): 평활이 넘지 못하게
    n = P['nrm'] / a1 * 0.5
    gy0, gx0 = np.gradient(n, axis=(0, 1))
    g = np.sqrt((gx0 ** 2 + gy0 ** 2).sum(-1))
    nm_raw = np.clip((g - 0.20) * 6, 0, 1)
    fsm = np.clip(P['fs'], 0, 1)
    ga = np.hypot(*np.gradient(alpha))
    gob = np.hypot(*np.gradient(ob))
    edge = np.maximum.reduce([nm_raw, fsm, np.clip(ga * 3, 0, 1), np.clip(gob * 0.4, 0, 1)])
    edge = np.clip(sb.dilate((edge > 0.3).astype(np.float32), CALM['edge_r'] * ss), 0, 1)
    # --- 조도
    Ld = _lum(illD) + cfg.get('wI', 0.06) * sb.box_blur(_lum(illI), cfg.get('blurI', 14) * ss)
    Lb = sb.box_blur(Ld, 1.0 * ss)
    if calm:
        Lb = smooth_log_light(Lb, edge, ss)
    R = sb.box_blur(illD[..., 0], 2 * ss) + 0.2 * sb.box_blur(illI[..., 0], 6 * ss)
    B = sb.box_blur(illD[..., 2], 2 * ss) + 0.2 * sb.box_blur(illI[..., 2], 6 * ss)
    warm_v = (R - B) / (R + B + 1e-3)
    if calm:
        warm_v = sb.box_blur(warm_v, 3 * ss)
    dim = np.ones_like(ob)
    dim = np.where(np.abs(ob - 3) < 0.5, cfg.get('dim3', 0.3), dim)
    dim = np.where(np.abs(ob - 4) < 0.5, cfg.get('dim4', 0.12), dim)
    dim = sb.box_blur(dim, 1)
    Lb = Lb * dim
    colL = _lum(col)
    if calm:
        # 벽지 줄무늬 같은 알베도 잔무늬가 밴드 경계를 계단지게 하지 않도록, 문턱에는 경계 안에서 평활한 알베도를 쓴다
        wc = (1.0 - edge).astype(np.float32)
        colL = _wblur(colL, wc, 5 * ss)
    Lb = Lb * np.clip(colL / cfg.get('albref', 0.6), 0.15, 2.0) ** cfg.get('albk', 1.0)
    if cfg.get('Lfloor'):
        Lb = np.maximum(Lb, cfg['Lfloor'])           # 평면도: 그림자도 남빛 이상으로 들어 올려 검은 얼룩·해칭을 없앤다
    Sb = sb.soft_bands(Lb, cfg['T'])
    warm_m = np.clip((sb.box_blur(warm_v, 2 * ss) - cfg['warm']) * cfg.get('wsharp', 50) + 0.5, 0, 1)
    warm_m = warm_m * np.clip((Lb - cfg['T'][2] * 0.6) * 60 / cfg['T'][2] + 0.5, 0, 1)
    cool = sb.pal_mix(Sb[:3], sb.COOL)
    warmc = sb.pal_mix(Sb[:4], sb.WARM)
    tint = cool * (1 - warm_m[..., None]) + warmc * warm_m[..., None]
    colS = sb.l2s(col)
    gr = colS.mean(-1, keepdims=True)
    colS = gr + cfg.get('sat', 0.55) * (colS - gr)
    base = np.maximum(tint * colS, sb.hexrgb(sb.C_DARK))
    # --- 스카프
    sc_m = P['scarf']
    vc = sb.pal_mix(Sb[:4], sb.VERM)
    base = base * (1 - sc_m[..., None]) + vc * sc_m[..., None]
    # --- 집 기초(스테이지 전용 번호 cfg['found']): 바깥벽이 어둠으로 떨어진다. 균일한 해칭 대신 비 줄기와 깊이 어둠
    fm = None
    if cfg.get('found'):
        fm = id_mask(ob, cfg['found']) * (alpha > 0.5)
        if fm.max() < 0.5:
            fm = None
    dark = 1 - Sb[0]
    hm = sb.hatch_mask(W, H, ss) * dark
    if fm is not None:
        hm = hm * (1 - fm * 0.9)
    hm = hm * (1 - P['sea'])
    base = base * (1 - hm[..., None] * 0.9) + sb.hexrgb('#2A3568') * (hm[..., None] * 0.9)
    # --- (2차) 중간 어둠(남인디고 면)에도 형태가 읽히게: 반대 방향 성긴 가는 해칭. 바닥·벽의 평평한 남색을 줄 무늬로 쪼갠다
    mid = np.clip(Sb[0] - Sb[1], 0, 1) * (1 - P['sea'])
    if fm is not None:
        mid = mid * (1 - fm)
    mid = sb.box_blur(mid, 1.0 * ss)
    if cfg.get('midhatch', 1) and mid.max() > 0.01:
        yy_h, xx_h = np.mgrid[0:H, 0:W].astype(np.float32)
        Pm = 11.0 * ss
        ph2 = ((xx_h - yy_h) / Pm) % 1.0
        d2 = np.minimum(ph2, 1 - ph2) * Pm / math.sqrt(2.0)
        hm2 = np.clip(0.50 * ss + 0.5 - d2, 0, 1) * mid
        base = base * (1 - hm2[..., None] * 0.36) + sb.hexrgb('#46589E') * (hm2[..., None] * 0.36)
    if fm is not None:
        rows_ = np.nonzero(fm.max(axis=1) > 0.5)[0]
        y0f = float(rows_[0])
        dd = np.clip((np.arange(H, dtype=np.float32) - y0f) / max(1.0, H - y0f), 0, 1)[:, None]
        dd = dd * dd * (3 - 2 * dd)
        sink = fm * (0.06 + 0.60 * dd)                       # 아래로 갈수록 near-black
        base = base * (1 - sink[..., None]) + sb.hexrgb(sb.C_DARK) * 0.6 * sink[..., None]
        wr = sb.make_rain(W, H, ss, max(40, int(210 * (W * H) / (900.0 * 1300 * ss * ss))), seed=21, slant=0.07,
                          length=(90, 300), width=1.1) * fm * (1 - 0.65 * dd)
        base = base * (1 - wr[..., None] * 0.42) + sb.hexrgb('#8FA9BD') * (wr[..., None] * 0.42)
    base = np.clip(base + sb.l2s(emit), 0, 1)
    # --- 대상 4개 강조(오커) - 선 아래에 칠해 윤곽선이 위로 오게
    acc_mask = np.zeros_like(alpha)
    if accents:
        for nm_, k in ACC.items():
            m = id_mask(ob, k) * (alpha > 0.5)
            if m.max() > 0.5:
                base, am = paint_target(base, m, ss, corner=('tr' if nm_ == 'e2' else 'tl'))
                acc_mask = np.maximum(acc_mask, am)
    # --- 클로즈업 전용 강조: 궤 종이 띠(크림 + 먹 윤곽 + 아래 그림자) / 젖은 번짐(청색 먹 + 물빛 번짐 + 윗면 반짝임)
    if 'band' in extras:
        m = id_mask(ob, IDXB) * (alpha > 0.5)
        if m.max() > 0.5:
            sh = np.clip(np.roll(m, int(round(6 * ss)), axis=0) - m, 0, 1)
            base = base * (1 - sh[..., None] * 0.75) + sb.hexrgb('#0F1224') * (sh[..., None] * 0.75)
            ring = np.clip(sb.dilate(m, int(round(2 * ss))) - m, 0, 1)
            base = base * (1 - m[..., None]) + sb.hexrgb(sb.C_CREAM) * m[..., None]
            base = base * (1 - ring[..., None]) + sb.hexrgb(sb.INK) * ring[..., None]
            hi = np.clip(m * (1 - np.roll(m, int(round(4 * ss)), axis=0)), 0, 1)
            base = base * (1 - hi[..., None] * 0.9) + sb.hexrgb('#FFFBEA') * (hi[..., None] * 0.9)
    if 'smear' in extras:
        m = id_mask(ob, IDXS, 0.35) * (alpha > 0.5)
        if m.max() > 0.5:
            # 젖은 줄(2차): 가는 먹선 대신 폭 있는 물띠 - 또렷한 곡선 가장자리 + 아래 그늘 + 윗가장자리 반짝임 + 물방울 몇 개
            wide = sb.dilate(m, int(round(9 * ss)))
            bleed = np.clip(sb.box_blur(wide, 3.0 * ss) - m, 0, 1) * 0.55
            base = base * (1 - bleed[..., None]) + sb.hexrgb('#5C8C9C') * bleed[..., None]
            band = (sb.box_blur(sb.dilate(m, int(round(10.5 * ss))), 2.0 * ss) > 0.5).astype(np.float32)
            band = sb.box_blur(band, 0.8 * ss)
            low = np.clip(band - np.roll(band, -int(round(5.0 * ss)), axis=0), 0, 1)     # 아래쪽 가장자리 그늘
            up = np.clip(band - np.roll(band, int(round(4.0 * ss)), axis=0), 0, 1)       # 윗가장자리 반짝임
            ring = np.clip(sb.dilate(band, int(round(1.2 * ss))) - band, 0, 1)
            base = base * (1 - band[..., None]) + sb.hexrgb('#86B8CB') * band[..., None]
            base = base * (1 - low[..., None] * 0.9) + sb.hexrgb('#3E6C8E') * (low[..., None] * 0.9)
            core = np.clip(sb.box_blur(m, 1.2 * ss) * 1.5, 0, 1)
            base = base * (1 - core[..., None] * 0.6) + sb.hexrgb('#2C5478') * (core[..., None] * 0.6)
            base = base * (1 - up[..., None]) + sb.hexrgb('#EAF4F4') * up[..., None]
            base = base * (1 - ring[..., None] * 0.85) + sb.hexrgb('#2A4A6C') * (ring[..., None] * 0.85)
            # 물방울: 띠 옆에 흩어진 둥근 방울(크림 반짝임 점 + 아래 그늘)
            ys, xs = np.nonzero(m > 0.5)
            if len(xs) > 40:
                rn = np.random.RandomState(7)
                order = np.argsort(xs)
                H_, W_ = band.shape
                yy_, xx_ = np.mgrid[0:H_, 0:W_].astype(np.float32)
                for k in range(8):
                    j = order[int((k + 0.5) / 8.0 * (len(order) - 1))]
                    off = (1 if k % 2 else -1) * (14 + rn.randint(0, 14)) * ss
                    cx, cy = float(xs[j]) + rn.randint(-6, 7) * ss, float(ys[j]) + off
                    r_ = (3.0 + rn.rand() * 3.0) * ss
                    d = np.hypot(xx_ - cx, yy_ - cy)
                    dm = np.clip(r_ + 0.7 - d, 0, 1)
                    base = base * (1 - dm[..., None] * 0.9) + sb.hexrgb('#7DB0C6') * (dm[..., None] * 0.9)
                    rg = np.clip(1.4 - np.abs(d - r_), 0, 1)
                    base = base * (1 - rg[..., None] * 0.8) + sb.hexrgb('#2A4A6C') * (rg[..., None] * 0.8)
                    hl = np.clip(1.3 * ss - np.hypot(xx_ - (cx - r_ * 0.35), yy_ - (cy - r_ * 0.35)), 0, 1)
                    base = base * (1 - hl[..., None]) + sb.hexrgb('#F4FAFA') * hl[..., None]
    # --- 선
    nm = sb.dilate(nm_raw, int(round(1.0 * ss)))
    nm = sb.box_blur(nm, 0.7 * ss)
    nm = np.clip(nm * 1.6, 0, 1) * np.clip(alpha * 3, 0, 1)
    lines = np.maximum(fsm, nm * 0.95)
    base = base * (1 - lines[..., None]) + sb.hexrgb(sb.INK) * lines[..., None]
    # --- 배경·비
    sky = sb.make_sky(W, H, ss, view, moon)
    rain = sb.make_rain(W, H, ss, rain_n)
    sky = sky * (1 - rain[..., None] * 0.55) + sb.hexrgb('#9DB4BE') * (rain[..., None] * 0.55)
    out = base * alpha[..., None] + sky * (1 - alpha[..., None])
    sea_rain = rain * P['sea'] * 0.5
    out = out * (1 - sea_rain[..., None]) + sb.hexrgb('#9DB4BE') * sea_rain[..., None]
    out = np.clip(out, 0, 1)
    if cfg.get('vig'):                                         # 맨 아래 가장자리는 near-black 으로 부드럽게
        t_ = np.clip((np.arange(H, dtype=np.float32) / H - cfg['vig']) / (1.0 - cfg['vig']), 0, 1)[:, None]
        t_ = t_ * t_ * (3 - 2 * t_)
        out = out * (1 - 0.93 * t_)[..., None] + sb.hexrgb('#05060F') * (0.93 * t_)[..., None]
    if cfg.get('grain', 0.018):
        rn = np.random.RandomState(11)
        gr_ = rn.normal(0, 1, (H, W)).astype(np.float32)
        gr_ = sb.box_blur(gr_, max(1, ss // 2)) * 2.0
        out = np.clip(out + (gr_ * cfg.get('grain', 0.018))[..., None], 0, 1)
    out = np.maximum(out, 18.0 / 255.0)
    if ss > 1:
        out = out.reshape(H // ss, ss, W // ss, ss, 3).mean(axis=(1, 3))
    return out


# ---------------------------------------------------------------- 망원경 접안구 클로즈업 (r43 마개 / r44 열림)
def _disc_map(M, pc, w, h):
    """단위 원판 좌표(a,b) -> 이미지 픽셀: p = pc + M @ (a,b). 반환: a,b 배열(h,w) 과 반경 r."""
    Mi = np.linalg.inv(M)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    dx, dy = xx + 0.5 - pc[0], yy + 0.5 - pc[1]
    a = Mi[0, 0] * dx + Mi[0, 1] * dy
    b = Mi[1, 0] * dx + Mi[1, 1] * dy
    return a, b, np.hypot(a, b)


def lens_view(a, b, r):
    """접안구 안에 보이는 것: 비 오는 밤바다와 등대. a,b = 원판 좌표(b 아래가 +), 반환 (h,w,3) 표시색."""
    h, w = a.shape
    img = np.zeros((h, w, 3), np.float32)
    hz = -0.22                                              # 수평선(망원경이 12도 아래를 보므로 바다가 더 넓다)
    sky = np.where(b[..., None] < -0.55, sb.hexrgb('#171A2E'), sb.hexrgb('#1F2850'))
    sea = sb.hexrgb(sb.C_INDIGO) + 0 * a[..., None]
    img = np.where((b < hz)[..., None], sky, sea)
    # 파도 줄무늬(먼 곳일수록 촘촘)
    depth = np.clip((b - hz) / (1.0 - hz), 0.01, 1)
    rip = np.sin((depth ** 0.6) * 48.0 + np.sin(a * 6.0 + depth * 9.0) * 1.3)
    wave = ((rip > 0.78) & (b > hz + 0.03)).astype(np.float32)
    img = img * (1 - wave[..., None] * 0.7) + sb.hexrgb(sb.C_TEAL) * (wave[..., None] * 0.7)
    # 달과 달빛 길
    mx, my, mr = -0.40, -0.62, 0.15
    for k, col in ((2.2, '#25305A'), (1.5, '#5E7C8A')):
        img = np.where((np.hypot(a - mx, b - my) < mr * k)[..., None], sb.hexrgb(col), img)
    img = np.where((np.hypot(a - mx, b - my) < mr)[..., None], sb.hexrgb(sb.C_CREAM), img)
    glit = ((np.abs(a - mx * 0.6) < 0.10 * (0.4 + depth)) & (rip > 0.2) & (b > hz + 0.04)).astype(np.float32) * 0.9
    img = img * (1 - glit[..., None]) + sb.hexrgb('#DCE8EA') * glit[..., None]
    # 등대: 수평선 위의 흰 탑 + 줄무늬 + 등불(크림) + 빛줄기
    lx = 0.34
    tower = (np.abs(a - lx) < (0.045 + (b - (hz - 0.30)) * 0.05)) & (b > hz - 0.30) & (b < hz + 0.02)
    img = np.where(tower[..., None], sb.hexrgb(sb.C_CREAM), img)
    band = tower & (((b - (hz - 0.30)) % 0.14) < 0.06)
    img = np.where(band[..., None], sb.hexrgb('#25305A'), img)
    lamp = (np.abs(a - lx) < 0.06) & (b > hz - 0.37) & (b < hz - 0.30)
    img = np.where(lamp[..., None], sb.hexrgb('#FFFBEA'), img)
    beam = (b > hz - 0.40) & (b < hz - 0.27 + (lx - a) * 0.35) & (a < lx - 0.06) & (b > hz - 0.40 - (lx - a) * 0.10)
    img = np.where(beam[..., None], img * 0.45 + sb.hexrgb('#9DB4B8') * 0.55, img)
    # 비
    rn = np.random.RandomState(5)
    for _ in range(26):
        x0, y0 = rn.uniform(-1, 1), rn.uniform(-1, 1)
        t = np.linspace(0, 0.30, 12)
        for tt in t:
            xx, yy = x0 - 0.22 * tt, y0 + tt
            m_ = (np.abs(a - xx) < 0.012) & (np.abs(b - yy) < 0.016)
            img = np.where(m_[..., None], img * 0.4 + sb.hexrgb('#9DB4BE') * 0.6, img)
    return img


def paint_eyepiece(img, M, pc, open_state, M_plug=None, pc_plug=None):
    """1200x1200 최종 이미지(0..1 표시색)에 접안구를 칠한다.
    open_state: 접안구 앞면 원(반지름 0.0155 m)에 밤바다·등대가 보이고 둘레에 크림 고리. 아니면 마개 끝면에 크림 테두리 반짝임."""
    h, w = img.shape[:2]
    out = img.copy()
    if open_state:
        a, b, r = _disc_map(M, pc, w, h)
        inside = np.clip((1.0 - r) * (np.sqrt(abs(np.linalg.det(M)))) + 0.5, 0, 1)
        view = lens_view(a, b, r)
        # 렌즈 가장자리 어둡게(안쪽 통의 그림자) 한 칸 + 바깥 크림 고리 + 잉크 윤곽
        edge_dark = np.clip((r - 0.80) / 0.20, 0, 1)[..., None]
        view = view * (1 - edge_dark * 0.55) + sb.hexrgb('#0F1224') * (edge_dark * 0.55)
        px = np.sqrt(abs(np.linalg.det(M)))
        ring = np.clip(1 - np.abs(r - 1.10) * px / 5.0, 0, 1)
        out = out * (1 - inside[..., None]) + view * inside[..., None]
        out = out * (1 - ring[..., None]) + sb.hexrgb(sb.C_CREAM) * ring[..., None]
        oline = np.clip(1 - np.abs(r - 1.0) * px / 2.2, 0, 1)
        out = out * (1 - oline[..., None]) + sb.hexrgb(sb.INK) * oline[..., None]
    else:
        a, b, r = _disc_map(M_plug, pc_plug, w, h)
        px = np.sqrt(abs(np.linalg.det(M_plug)))
        ang = np.arctan2(b, a)
        arc = np.clip(1 - np.abs(r - 0.80) * px / 5.0, 0, 1) * ((ang > 2.4) | (ang < -2.9)) * (r < 1.0)
        out = out * (1 - arc[..., None]) + sb.hexrgb('#9DB4B8') * arc[..., None]
        dot = np.clip(1 - np.hypot(a + 0.45, b + 0.45) * px / 9.0, 0, 1)
        out = out * (1 - dot[..., None]) + sb.hexrgb(sb.C_CREAM) * dot[..., None]
        oline = np.clip(1 - np.abs(r - 1.0) * px / 2.2, 0, 1)
        out = out * (1 - oline[..., None]) + sb.hexrgb(sb.INK) * oline[..., None]
    return out
