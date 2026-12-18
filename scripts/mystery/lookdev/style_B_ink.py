# -*- coding: utf-8 -*-
"""
style_B_ink.py - 지도실 룩 B. 잉크와 등불 (Ink and lamplight)

실행:  blender -b -P style_B_ink.py -- --view fp|tp --out <png> [--samples 128] [--ss 2]
                                         [--reuse] [--cache <npz>] [--keep]

구조
  1) Blender: room_base.build() 위에 재질(평면 알베도·확산만)·조명·소품을 얹고
     Cycles 로 패스(DiffDir/DiffInd/DiffCol/Emit/Normal/Alpha/IndexMA/IndexOB/Freestyle)를 EXR 로 뽑아 npz 캐시.
  2) numpy 합성(compose): 조도 휘도를 4~5단으로 끊어(경계 1px 안티앨리어싱) 평면 팔레트 색에 알베도를 곱하고,
     최암부에 45도 해칭, Freestyle 외곽선 + 노말 기반 구조선, 주홍 스카프 오버라이드, 밤하늘/달/빗줄기 배경.
  3) ss 배(기본 2) 슈퍼샘플 렌더 후 상자 평균으로 900x1600 으로 줄인다.
  --reuse 는 캐시를 읽어 합성만 다시 한다(렌더 없음).
"""
import sys, os, math, time
import tempfile

try:
    import bpy
except ImportError:          # 시스템 파이썬에서 compose 만 쓸 때
    bpy = None
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
TMP = (os.environ.get('MYS_WORK') or os.path.join(tempfile.gettempdir(), 'mys-work')).replace('\\', '/') + '/lookdev/B_ink'      # 중간 산출물 폴더 — 환경변수 MYS_WORK 로 바꾼다

# ------------------------------------------------------------------ 팔레트
def hexrgb(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)], np.float32)


def s2l(c):
    c = np.asarray(c, np.float32)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def l2s(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(c, 1 / 2.4) - 0.055)


INK = '#141627'
C_DARK, C_INDIGO, C_TEAL, C_CREAM, C_OCHRE, C_VERM = '#141627', '#25305A', '#5E7C8A', '#F1E7D0', '#F2B441', '#E2452B'

# 조도 밴드 색(선형이 아니라 sRGB 표시색으로 둔다. 합성은 표시 공간에서 한다 - 평면 팔레트가 정확히 나오게)
COOL = ['#171A2E', C_INDIGO, C_TEAL, '#9DB4B8']
WARM = ['#171A2E', C_INDIGO, C_TEAL, C_CREAM, C_OCHRE]
VERM = ['#6E2019', '#A82E20', C_VERM, '#F0583A', '#F0583A']

# 밴드 경계(조도 휘도) - 뷰별. 캘리브레이션 값에서 시작
CFG = {
    'fp': dict(T=[0.012, 0.035, 0.10, 4.5], warm=0.24, albref=0.42, vig=(0.72, 0.45), vigp=(0.806, 0.239, 0.222)),
    'tp': dict(T=[0.075, 0.19, 0.42, 4.5], warm=0.10, albref=0.5),
}

# ------------------------------------------------------------------ 이미지 유틸(numpy)
def box_blur(a, r):
    """분리형 상자 평균 3회 ~ 가우시안. a: (H,W) 또는 (H,W,C)."""
    r = int(max(1, round(r)))
    out = a.astype(np.float32)
    for _ in range(3):
        for ax in (0, 1):
            out = _box1d(out, r, ax)
    return out


def _box1d(a, r, ax):
    n = a.shape[ax]
    pad = [(0, 0)] * a.ndim
    pad[ax] = (r + 1, r)
    p = np.pad(a, pad, mode='edge')
    c = np.cumsum(p, axis=ax, dtype=np.float64)
    sl_hi = [slice(None)] * a.ndim
    sl_lo = [slice(None)] * a.ndim
    sl_hi[ax] = slice(2 * r + 1, 2 * r + 1 + n)
    sl_lo[ax] = slice(0, n)
    return ((c[tuple(sl_hi)] - c[tuple(sl_lo)]) / (2 * r + 1)).astype(np.float32)


def dilate(m, r):
    r = int(r)
    out = m
    for _ in range(r):
        p = np.pad(out, 1, mode='edge')
        out = np.maximum.reduce([p[1:-1, 1:-1], p[:-2, 1:-1], p[2:, 1:-1], p[1:-1, :-2], p[1:-1, 2:]])
    return out


def sstep(x):
    x = np.clip(x, 0, 1)
    return x * x * (3 - 2 * x)


def soft_bands(L, T):
    """L(H,W) -> 경계마다 1px 폭으로 부드러운 계단 마스크 s_k (H,W) 리스트. 계단 경계의 스태어스텝을 막는다."""
    gy, gx = np.gradient(L)
    g = np.sqrt(gx * gx + gy * gy) * 1.1 + 1e-6
    return [np.clip((L - t) / g + 0.5, 0, 1) for t in T]


def pal_mix(S, colors):
    """S: 마스크 리스트(len n-1). colors: n개 sRGB 색 -> (H,W,3)"""
    cs = [hexrgb(c) for c in colors]
    out = np.zeros(S[0].shape + (3,), np.float32) + cs[0]
    for k, s in enumerate(S):
        out += s[..., None] * (cs[k + 1] - cs[k])
    return out


def draw_discs(img, cx, cy, rad, col, alpha=1.0):
    h, w = img.shape[:2]
    x0, x1 = int(max(0, cx - rad - 3)), int(min(w, cx + rad + 3))
    y0, y1 = int(max(0, cy - rad - 3)), int(min(h, cy + rad + 3))
    if x0 >= x1 or y0 >= y1:
        return
    yy, xx = np.mgrid[y0:y1, x0:x1].astype(np.float32)
    d = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2)
    m = np.clip(rad - d + 0.5, 0, 1)[..., None] * alpha
    img[y0:y1, x0:x1] = img[y0:y1, x0:x1] * (1 - m) + hexrgb(col) * m


def make_sky(W, H, ss, view, moon):
    """밤하늘: 평평한 인디고 세 장 + 달과 후광(평평한 고리). 반환 (H,W,3) 표시색."""
    img = np.zeros((H, W, 3), np.float32)
    y = (np.arange(H, dtype=np.float32) / H)[:, None]
    img[:] = hexrgb(C_DARK)
    b1 = hexrgb('#1A2042')
    b2 = hexrgb(C_INDIGO)
    img = np.where(y[..., None] > 0.58, b1, img)
    img = np.where(y[..., None] > 0.80, b2, img)
    mx, my, mr = moon
    for k, col in ((3.6, '#1D2650'), (2.5, '#2B3A66'), (1.6, C_TEAL)):
        draw_discs(img, mx, my, mr * k, col)
    draw_discs(img, mx, my, mr, C_CREAM)
    draw_discs(img, mx + mr * 0.30, my - mr * 0.18, mr * 0.20, '#DCCFB0')
    draw_discs(img, mx - mr * 0.35, my + mr * 0.25, mr * 0.14, '#DCCFB0')
    draw_discs(img, mx + mr * 0.15, my + mr * 0.45, mr * 0.10, '#DCCFB0')
    # 별 몇 점
    rnd = np.random.RandomState(7)
    for _ in range(46):
        sx, sy = rnd.uniform(0, W), rnd.uniform(0, H * 0.42)
        if (sx - mx) ** 2 + (sy - my) ** 2 > (mr * 4.2) ** 2:
            draw_discs(img, sx, sy, rnd.uniform(1.0, 2.0) * ss, C_CREAM, 0.8)
    return img


def make_rain(W, H, ss, n, seed=3, slant=0.22, length=(60, 150), width=1.6):
    """비 줄기 알파(H,W) 0..1. 위에서 아래로 비스듬히."""
    rnd = np.random.RandomState(seed)
    a = np.zeros((H, W), np.float32)
    for _ in range(n):
        x0 = rnd.uniform(-0.3 * W, W)
        y0 = rnd.uniform(-100, H)
        ln = rnd.uniform(*length) * ss
        t = np.arange(0, ln, 0.7, dtype=np.float32)
        xs = x0 - slant * t
        ys = y0 + t
        ok = (xs >= 1) & (xs < W - 2) & (ys >= 0) & (ys < H - 1)
        xs, ys = xs[ok].astype(int), ys[ok].astype(int)
        fade = np.linspace(1.0, 0.25, len(t), dtype=np.float32)[ok]
        a[ys, xs] = np.maximum(a[ys, xs], fade)
    a = box_blur(a, max(1, int(width * ss * 0.6))) * 2.6
    return np.clip(a, 0, 1)


def hatch_mask(W, H, ss, pitch=6.0, lw=1.7):
    """45도 해칭(알파 0..1). 최종 해상도 기준 가로 6px 간격."""
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    P = pitch * ss
    ph = ((xx + yy) / P) % 1.0
    d = np.minimum(ph, 1 - ph) * P / math.sqrt(2.0)       # 선 중심까지 수직 거리
    return np.clip(lw * ss / 2 + 0.5 - d, 0, 1)


# ------------------------------------------------------------------ 합성
def compose(P, view, ss, moon, rain_n=900, cfg=None, dbg=None, halo=None):
    cfg = cfg or CFG[view]
    alpha = np.clip(P['alpha'], 0, 1)
    H, W = alpha.shape
    a1 = np.maximum(alpha, 1e-3)[..., None]
    illum = P['illum'] / a1
    illD = P['illD'] / a1
    illI = P['illI'] / a1
    col = np.clip(P['col'] / a1, 0, 1.5)
    emit = P['emit']
    # --- 조도 휘도/온기
    def _lum(x):
        return x[..., 0] * 0.2126 + x[..., 1] * 0.7152 + x[..., 2] * 0.0722
    Lb = box_blur(_lum(illD), 2.0 * ss) + cfg.get('wI', 0.06) * box_blur(_lum(illI), cfg.get('blurI', 14) * ss)
    R = box_blur(illD[..., 0], 2 * ss) + 0.2 * box_blur(illI[..., 0], 6 * ss)
    B = box_blur(illD[..., 2], 2 * ss) + 0.2 * box_blur(illI[..., 2], 6 * ss)
    warm_v = (R - B) / (R + B + 1e-3)
    ob = P['idob'] / a1[..., 0]
    dim = np.ones_like(ob)
    dim = np.where(np.abs(ob - 3) < 0.5, cfg.get('dim3', 0.3), dim)
    dim = np.where(np.abs(ob - 4) < 0.5, cfg.get('dim4', 0.12), dim)
    dim = box_blur(dim, 1)
    Lb = Lb * dim
    colL = _lum(col)
    Lb = Lb * np.clip(colL / cfg.get('albref', 0.6), 0.15, 2.0) ** cfg.get('albk', 1.0)
    vg = cfg.get('vig')
    if vg:
        yy = (np.arange(H, dtype=np.float32) / H)[:, None]
        Lb = Lb * (1 - vg[1] * sstep((yy - vg[0]) / (1 - vg[0])))
    vc = cfg.get('vigc')
    if vc:
        yy = (np.arange(H, dtype=np.float32) / H)[:, None]
        xx = (np.arange(W, dtype=np.float32) / W)[None, :]
        d = np.sqrt(((xx - vc[0]) / vc[2]) ** 2 + ((yy - vc[1]) / vc[3]) ** 2)
        Lb = Lb * (1 - vc[4] * np.clip((1.0 - d) * 4.0, 0, 1))
    vp = cfg.get('vigp')
    if vp:
        yy = (np.arange(H, dtype=np.float32) / H)[:, None]
        xx = (np.arange(W, dtype=np.float32) / W)[None, :]
        xr = vp[1] + (vp[2] - vp[1]) * np.clip((yy - vp[0]) / (1 - vp[0]), 0, 1)
        mk = sstep((xr - xx) / 0.02) * sstep((yy - vp[0]) / 0.012)
        Lb = Lb * (1 - 0.995 * mk)
    Sb = soft_bands(Lb, cfg['T'])
    warm_m = np.clip((box_blur(warm_v, 2 * ss) - cfg['warm']) * cfg.get('wsharp', 50) + 0.5, 0, 1)
    # 밝기가 낮은 곳은 따뜻함 무시(어두운 곳에서 R-B 가 불안정)
    warm_m = warm_m * np.clip((Lb - cfg['T'][2] * 0.6) * 60 / cfg['T'][2] + 0.5, 0, 1)
    cool = pal_mix(Sb[:3], COOL[:4]) if len(Sb) >= 3 else None
    cool = pal_mix(Sb[:3], COOL)
    warmc = pal_mix(Sb[:4], WARM)
    tint = cool * (1 - warm_m[..., None]) + warmc * warm_m[..., None]
    # 표시색 공간에서 알베도(표시색)를 곱한다.
    colS = l2s(col)
    gr = colS.mean(-1, keepdims=True)
    colS = gr + cfg.get('sat', 0.55) * (colS - gr)
    base = tint * colS
    # 암부 하한(#141627 이하로 가라앉지 않게)
    floor = hexrgb(C_DARK)
    base = np.maximum(base, floor)
    # --- 주홍 스카프 오버라이드
    ma = P['idma'] / a1[..., 0]
    scarf = np.clip(1.0 - np.abs(P['idma_raw'] / a1[..., 0] - 1.0) * 1.0, 0, 1) if 'idma_raw' in P else None
    sc_m = P['scarf']
    vc = pal_mix(Sb[:4], VERM)
    base = base * (1 - sc_m[..., None]) + vc * sc_m[..., None]
    # --- 해칭(최암부)
    dark = 1 - Sb[0]
    hm = hatch_mask(W, H, ss) * dark
    hm = hm * (1 - P['sea'])
    base = base * (1 - hm[..., None] * 0.9) + hexrgb('#2A3568') * (hm[..., None] * 0.9)
    # --- 방출(램프/바다) 합산(표시색으로 이미 저장됨: 선형 -> 표시)
    emS = l2s(emit)
    base = np.clip(base + emS, 0, 1)
    # --- 선: Freestyle + 노말 구조선
    n = P['nrm'] / a1
    n = n * 0.5
    gy0, gx0 = np.gradient(n, axis=(0, 1))
    g = np.sqrt((gx0 ** 2 + gy0 ** 2).sum(-1))
    nm = np.clip((g - 0.20) * 6, 0, 1)
    nm = dilate(nm, int(round(1.0 * ss)))
    nm = box_blur(nm, 0.7 * ss)
    nm = np.clip(nm * 1.6, 0, 1) * np.clip(alpha * 3, 0, 1)
    fs = np.clip(P['fs'], 0, 1)
    lines = np.maximum(fs, nm * 0.95)
    base = base * (1 - lines[..., None]) + hexrgb(INK) * lines[..., None]
    # --- 배경(알파 0) + 바다 위 빗줄기
    sky = make_sky(W, H, ss, view, moon)
    rain = make_rain(W, H, ss, rain_n)
    sky = sky * (1 - rain[..., None] * 0.55) + hexrgb('#9DB4BE') * (rain[..., None] * 0.55)
    out = base * alpha[..., None] + sky * (1 - alpha[..., None])
    sea_rain = rain * P['sea'] * 0.5
    out = out * (1 - sea_rain[..., None]) + hexrgb('#9DB4BE') * sea_rain[..., None]
    if halo is not None:
        hx, hy, hr = halo
        for k, al in ((2.3, 0.07), (1.5, 0.11)):
            draw_discs(out, hx, hy, hr * k, C_OCHRE, al)
        draw_discs(out, hx, hy, hr * 0.7, C_CREAM, 0.0)
        # 전구는 다시 한 번 또렷하게
        bm_ = np.clip(emit.max(-1) * 3, 0, 1)
        out = out * (1 - bm_[..., None]) + np.clip(l2s(emit), 0, 1) * bm_[..., None]
    out = np.clip(out, 0, 1)
    if cfg.get('grain', 0.018):
        rn = np.random.RandomState(11)
        g = rn.normal(0, 1, (H // 1, W // 1)).astype(np.float32)
        g = box_blur(g, max(1, ss // 2)) * 2.0
        out = np.clip(out + (g * cfg.get('grain', 0.018))[..., None], 0, 1)
    out = np.maximum(out, 18.0 / 255.0)       # 폰 야외 가독성: 어디도 sRGB #12 아래로 가라앉지 않는다
    # --- ss 배 축소(상자 평균, 표시색 공간)
    if ss > 1:
        out = out.reshape(H // ss, ss, W // ss, ss, 3).mean(axis=(1, 3))
    return out


# ------------------------------------------------------------------ Blender 장면
def srgb_in(c):
    if isinstance(c, str):
        c = hexrgb(c)
    return tuple(float(x) for x in s2l(np.array(c, np.float32)))


def A(r, g, b):
    """알베도(표시색). 합성에서 밴드색에 곱해진다."""
    return (r, g, b)


ALBEDO = {
    'M_wall': A(0.90, 0.90, 0.86), 'M_ceiling': A(0.60, 0.60, 0.68), 'M_wainscot': A(0.66, 0.62, 0.74),
    'M_floor': A(0.86, 0.80, 0.74), 'M_rug': A(0.62, 0.70, 0.92), 'M_stage': A(0.45, 0.48, 0.62),
    'M_rock': A(0.50, 0.55, 0.65),
    'M_wood_dark': A(0.58, 0.52, 0.52), 'M_wood_light': A(0.92, 0.82, 0.66), 'M_brass': A(1.0, 0.93, 0.78),
    'M_velvet': A(0.50, 0.56, 0.78), 'M_velvet_pale': A(0.95, 0.97, 0.98), 'M_paper': A(1.0, 0.99, 0.92),
    'M_ink': A(0.06, 0.06, 0.14), 'M_metal_dark': A(0.45, 0.46, 0.56),
    'M_fabric_coat': A(0.62, 0.68, 0.98), 'M_fabric_apron': A(1.0, 0.97, 0.88), 'M_fabric_trousers': A(0.46, 0.48, 0.70),
    'M_shirt': A(0.92, 0.95, 1.0), 'M_skirt': A(0.64, 0.58, 0.92), 'M_hat': A(0.42, 0.42, 0.56),
    'M_shoe': A(0.32, 0.32, 0.44), 'M_skin': A(1.0, 0.84, 0.72), 'M_hair': A(0.42, 0.36, 0.50),
    'M_scarf': A(0.9, 0.4, 0.3), 'M_face': A(0.05, 0.05, 0.10), 'M_water': A(0.60, 0.80, 0.90),
    'M_lemonade': A(1.0, 0.86, 0.45), 'M_book_a': A(0.60, 0.66, 0.95), 'M_book_b': A(1.0, 0.84, 0.50),
    'M_book_c': A(0.55, 0.85, 0.80), 'M_silhouette': A(0.35, 0.36, 0.50), 'M_glass': A(1, 1, 1),
}


def build_materials():
    import room_base as rb
    from mathutils import Vector

    def reset(name):
        m = rb.M(name)
        m.use_nodes = True
        nt = m.node_tree
        nt.nodes.clear()
        out = nt.nodes.new('ShaderNodeOutputMaterial')
        return m, nt, out

    def diffuse(name, rgb, idx=0):
        m, nt, out = reset(name)
        b = nt.nodes.new('ShaderNodeBsdfDiffuse')
        b.inputs['Color'].default_value = (*srgb_in(rgb), 1)
        b.inputs['Roughness'].default_value = 0.0
        nt.links.new(b.outputs['BSDF'], out.inputs['Surface'])
        m.pass_index = idx
        return m, nt, b

    def emission(name, rgb, strength=1.0):
        m, nt, out = reset(name)
        e = nt.nodes.new('ShaderNodeEmission')
        e.inputs['Color'].default_value = (*srgb_in(rgb), 1)
        e.inputs['Strength'].default_value = strength
        nt.links.new(e.outputs['Emission'], out.inputs['Surface'])
        return m, nt, e

    for name in list(bpy.data.materials.keys()):
        if name in ALBEDO:
            diffuse(name, ALBEDO[name], 1 if name == 'M_scarf' else 0)
    # 램프(맨 전구는 크림 그대로 번쩍이게)
    emission('M_emit_lamp', (1.0, 0.95, 0.78), 1.0)

    # --- 바닥: 판자마다 알베도가 조금씩 다르다
    m, nt, b = diffuse('M_floor', ALBEDO['M_floor'])
    tc = nt.nodes.new('ShaderNodeNewGeometry')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(tc.outputs['Position'], sep.inputs['Vector'])
    dv = nt.nodes.new('ShaderNodeMath'); dv.operation = 'DIVIDE'; dv.inputs[1].default_value = rb.RW / 30
    nt.links.new(sep.outputs['X'], dv.inputs[0])
    fl = nt.nodes.new('ShaderNodeMath'); fl.operation = 'FLOOR'
    nt.links.new(dv.outputs[0], fl.inputs[0])
    wn = nt.nodes.new('ShaderNodeTexWhiteNoise'); wn.noise_dimensions = '1D'
    nt.links.new(fl.outputs[0], wn.inputs['W'])
    cr = nt.nodes.new('ShaderNodeValToRGB'); cr.color_ramp.interpolation = 'CONSTANT'
    cr.color_ramp.elements[0].position = 0.0; cr.color_ramp.elements[0].color = (0.70, 0.70, 0.70, 1)
    e1 = cr.color_ramp.elements.new(0.33); e1.color = (0.86, 0.86, 0.86, 1)
    e2 = cr.color_ramp.elements.new(0.66); e2.color = (1.0, 1.0, 1.0, 1)
    nt.links.new(wn.outputs['Value'], cr.inputs['Fac'])
    mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'
    mx.inputs[0].default_value = 1.0
    mx.inputs[6].default_value = (*srgb_in(ALBEDO['M_floor']), 1)
    nt.links.new(cr.outputs['Color'], mx.inputs[7])
    nt.links.new(mx.outputs[2], b.inputs['Color'])

    # --- 러그: 가장자리 띠
    m, nt, b = diffuse('M_rug', ALBEDO['M_rug'])
    tcn = nt.nodes.new('ShaderNodeTexCoord')
    sp = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(tcn.outputs['Generated'], sp.inputs['Vector'])
    def edge_dist(axis):
        inv = nt.nodes.new('ShaderNodeMath'); inv.operation = 'SUBTRACT'; inv.inputs[0].default_value = 1.0
        nt.links.new(sp.outputs[axis], inv.inputs[1])
        mn = nt.nodes.new('ShaderNodeMath'); mn.operation = 'MINIMUM'
        nt.links.new(sp.outputs[axis], mn.inputs[0]); nt.links.new(inv.outputs[0], mn.inputs[1])
        return mn
    ex, ey = edge_dist('X'), edge_dist('Y')
    mn = nt.nodes.new('ShaderNodeMath'); mn.operation = 'MINIMUM'
    nt.links.new(ex.outputs[0], mn.inputs[0]); nt.links.new(ey.outputs[0], mn.inputs[1])
    cr = nt.nodes.new('ShaderNodeValToRGB'); cr.color_ramp.interpolation = 'CONSTANT'
    cr.color_ramp.elements[0].position = 0.0; cr.color_ramp.elements[0].color = (1.0, 1.0, 1.0, 1)
    e1 = cr.color_ramp.elements.new(0.035); e1.color = (0.55, 0.55, 0.55, 1)
    e2 = cr.color_ramp.elements.new(0.06); e2.color = (1.0, 1.0, 1.0, 1)
    e3 = cr.color_ramp.elements.new(0.085); e3.color = (0.72, 0.72, 0.72, 1)
    nt.links.new(mn.outputs[0], cr.inputs['Fac'])
    mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'
    mx.inputs[0].default_value = 1.0
    mx.inputs[6].default_value = (*srgb_in(ALBEDO['M_rug']), 1)
    nt.links.new(cr.outputs['Color'], mx.inputs[7])
    nt.links.new(mx.outputs[2], b.inputs['Color'])

    # --- 지구의: 대륙(밝은 크림) + 바다(청록 어두움)
    m, nt, b = diffuse('M_globe', (0.5, 0.7, 0.8))
    tcn = nt.nodes.new('ShaderNodeTexCoord')
    nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 2.5
    nz.inputs['Detail'].default_value = 4.0; nz.inputs['Roughness'].default_value = 0.55
    nt.links.new(tcn.outputs['Object'], nz.inputs['Vector'])
    cr = nt.nodes.new('ShaderNodeValToRGB'); cr.color_ramp.interpolation = 'CONSTANT'
    cr.color_ramp.elements[0].position = 0.0; cr.color_ramp.elements[0].color = (0.40, 0.55, 0.74, 1)
    e1 = cr.color_ramp.elements.new(0.47); e1.color = (1.0, 0.95, 0.80, 1)
    nt.links.new(nz.outputs['Fac'], cr.inputs['Fac'])
    nt.links.new(cr.outputs['Color'], b.inputs['Color'])

    # --- 바다: 평평한 3톤 + 달빛 조각. 월드좌표 기준
    m, nt, e = emission('M_sea', C_INDIGO, 1.0)
    m.pass_index = 2
    geo = nt.nodes.new('ShaderNodeNewGeometry')
    mp = nt.nodes.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (0.045, 0.9, 1.0)
    nt.links.new(geo.outputs['Position'], mp.inputs['Vector'])
    nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 1.6
    nz.inputs['Detail'].default_value = 1.0
    nt.links.new(mp.outputs['Vector'], nz.inputs['Vector'])
    cr = nt.nodes.new('ShaderNodeValToRGB'); cr.color_ramp.interpolation = 'CONSTANT'
    cr.color_ramp.elements[0].position = 0.0; cr.color_ramp.elements[0].color = (*srgb_in(hexrgb('#1B2248')), 1)
    e1 = cr.color_ramp.elements.new(0.50); e1.color = (*srgb_in(hexrgb(C_INDIGO)), 1)
    e2 = cr.color_ramp.elements.new(0.72); e2.color = (*srgb_in(hexrgb(C_TEAL)), 1)
    nt.links.new(nz.outputs['Fac'], cr.inputs['Fac'])
    nt.links.new(cr.outputs['Color'], e.inputs['Color'])
    for n_ in nt.nodes:
        pass
    # --- 벽: 가는 세로 띠(벽지)
    m, nt, b = diffuse('M_wall', ALBEDO['M_wall'])
    geo = nt.nodes.new('ShaderNodeNewGeometry')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(geo.outputs['Position'], sep.inputs['Vector'])
    add = nt.nodes.new('ShaderNodeMath'); add.operation = 'ADD'
    nt.links.new(sep.outputs['X'], add.inputs[0]); nt.links.new(sep.outputs['Y'], add.inputs[1])
    wv = nt.nodes.new('ShaderNodeMath'); wv.operation = 'PINGPONG'; wv.inputs[1].default_value = 0.20
    nt.links.new(add.outputs[0], wv.inputs[0])
    cr = nt.nodes.new('ShaderNodeValToRGB'); cr.color_ramp.interpolation = 'CONSTANT'
    cr.color_ramp.elements[0].position = 0.0; cr.color_ramp.elements[0].color = (0.84, 0.84, 0.84, 1)
    e1 = cr.color_ramp.elements.new(0.06); e1.color = (1, 1, 1, 1)
    nt.links.new(wv.outputs[0], cr.inputs['Fac'])
    mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'
    mx.inputs[0].default_value = 1.0
    mx.inputs[6].default_value = (*srgb_in(ALBEDO['M_wall']), 1)
    nt.links.new(cr.outputs['Color'], mx.inputs[7])
    nt.links.new(mx.outputs[2], b.inputs['Color'])


def add_light(kind, name, loc, energy, color, target=None, size=0.1, spot=None, blend=0.2, visible_cam=False,
              shape='SQUARE', shadow=True):
    import room_base as rb
    sc = bpy.context.scene
    ld = bpy.data.lights.new(name, kind)
    ld.energy = energy
    ld.color = color
    if kind == 'AREA':
        ld.shape = shape
        ld.size = size
    else:
        ld.shadow_soft_size = size
    if kind == 'SPOT':
        ld.spot_size = math.radians(spot or 90)
        ld.spot_blend = blend
    ld.use_shadow = shadow
    lo = bpy.data.objects.new(name, ld)
    sc.collection.objects.link(lo)
    lo.location = loc
    if target is not None:
        rb.aim(lo, target)
    lo.visible_camera = visible_cam
    return lo


def build_lights(view):
    sc = bpy.context.scene
    # 월드: 차가운 남색 환경광(알파 0 이라 배경은 따로 칠한다)
    w = sc.world
    bg = w.node_tree.nodes['Background']
    bg.inputs['Color'].default_value = (0.04, 0.06, 0.16, 1)
    bg.inputs['Strength'].default_value = 0.8
    # 램프 갓·전구는 그림자를 드리우지 않게(빛이 갓 밖으로 나가도록)
    for o in bpy.data.objects:
        if o.get('role') in ('hanging_lamp', 'lamp_bulb', 'desk_lamp'):
            o.visible_shadow = False
    # 매달린 등: 아래로 쏘는 스포트(조명 웅덩이) + 약한 사방 점광
    add_light('SPOT', 'hang_spot', (2.05, 3.20, 2.05), 520, (1.0, 0.70, 0.30), (2.05, 3.2, 0.0), size=0.07, spot=84,
              blend=0.12)
    add_light('SPOT', 'hang_fill', (2.05, 3.20, 2.02), 70, (1.0, 0.72, 0.36), (2.05, 3.2, 0.0), size=0.14, spot=160,
              blend=0.9)
    # 마야에게 닿는 램프 빛(스태이지 조명: 손님 눈에는 등불이 닿는 것처럼 보인다)
    add_light('SPOT', 'maya_key', (2.1, 3.1, 2.4), 160, (1.0, 0.72, 0.38), (2.75, 4.35, 1.0), size=0.15, spot=34,
              blend=0.35)
    add_light('SPOT', 'desk_lamp', (0.29, 3.30, 1.36), 16, (1.0, 0.70, 0.32), (0.45, 3.3, 0.6), size=0.05, spot=110, blend=0.6)
    # 창: 달빛(차가운 면광)
    add_light('SPOT', 'moon', (2.4, 6.9, 2.5), 330, (0.45, 0.62, 1.0), (2.3, 3.7, 0.0), size=0.45, spot=46, blend=0.25)
    # 복도 새는 빛
    if view == 'fp':
        add_light('SPOT', 'corridor', (0.9, -1.0, 2.0), 3, (1.0, 0.76, 0.45), (1.6, 2.6, 0.7), size=0.3, spot=30,
                  blend=0.5)
    else:
        add_light('SPOT', 'corridor', (0.9, -0.75, 1.9), 60, (1.0, 0.76, 0.45), (1.5, 1.6, 0.0), size=0.3, spot=75,
                  blend=0.4)
    # 방 전체 차가운 보조광
    if view == 'fp':
        add_light('SPOT', 'globe_key', (0.45, 0.35, 2.6), 34, (0.62, 0.74, 1.0), (1.3, 0.9, 0.95), size=0.12, spot=17,
                  blend=0.3)
        add_light('SPOT', 'fill', (0.9, 0.35, 2.7), 170, (0.50, 0.62, 1.0), (2.6, 5.0, 1.7), size=0.6, spot=54, blend=0.5)
    else:
        add_light('AREA', 'fill_top', (2.0, 2.4, 6.5), 150, (0.55, 0.66, 1.0), (2.0, 2.4, 0.0), size=7.0)
        add_light('AREA', 'fill_front', (3.0, -6.0, 5.0), 40, (0.62, 0.70, 1.0), (2.0, 2.5, 0.8), size=5.0)


def dress_scene(view):
    """스타일용 소품: 진열함 유리 반사 띠(방출 크림) 등."""
    import room_base as rb
    from mathutils import Vector
    # 유리 개체는 숨긴다(패스 알파 오염 방지). 대신 사선 하이라이트 두 줄.
    for o in bpy.data.objects:
        if o.get('role') in ('window_glass', 'case_glass'):
            o.hide_render = True
    mat = bpy.data.materials.new('M_glint')
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    e = nt.nodes.new('ShaderNodeEmission')
    e.inputs['Color'].default_value = (*srgb_in(hexrgb('#E8F2F0')), 1)
    nt.links.new(e.outputs['Emission'], out.inputs['Surface'])
    cx, cy = rb.CASE_C
    top = rb.CASE_TOP + 0.003
    import bmesh
    for k, (off, wd) in enumerate(((-0.10, 0.022), (0.02, 0.010))):
        bm = bmesh.new()
        L = 0.17
        pts = [(-wd, -L), (wd, -L), (wd, L), (-wd, L)]
        vs = [bm.verts.new((x, y, 0)) for x, y in pts]
        bm.faces.new(vs)
        me = bpy.data.meshes.new('glint%d' % k)
        bm.to_mesh(me); bm.free()
        o = bpy.data.objects.new('glint%d' % k, me)
        rb.COLL.objects.link(o)
        o.location = (cx + off, cy + 0.30, top)
        o.rotation_euler = (0, 0, math.radians(35))
        me.materials.append(mat)
        o.visible_shadow = False
        o['role'] = 'glint'
    sh = bpy.data.materials.new('M_shade')
    sh.use_nodes = True
    ntn = sh.node_tree
    ntn.nodes.clear()
    o_ = ntn.nodes.new('ShaderNodeOutputMaterial')
    b_ = ntn.nodes.new('ShaderNodeBsdfDiffuse')
    b_.inputs['Color'].default_value = (*srgb_in((0.96, 0.92, 0.80)), 1)
    ntn.links.new(b_.outputs['BSDF'], o_.inputs['Surface'])
    for nm in ('hanglamp_shade',):
        ob = bpy.data.objects.get(nm)
        if ob:
            ob.data.materials.clear()
            ob.data.materials.append(sh)
    # 파편: 크림색 방출(램프 불빛 아래 벨벳과 구별) + 얇은 윤곽선 전용 컬렉션
    sm = bpy.data.materials.new('M_shard')
    sm.use_nodes = True
    nts = sm.node_tree
    nts.nodes.clear()
    os_ = nts.nodes.new('ShaderNodeOutputMaterial')
    es_ = nts.nodes.new('ShaderNodeEmission')
    es_.inputs['Color'].default_value = (*srgb_in(hexrgb('#F4EEDC')), 1)
    nts.links.new(es_.outputs['Emission'], os_.inputs['Surface'])
    thin = bpy.data.collections.new('THIN')
    bpy.context.scene.collection.children.link(thin)
    for o in bpy.data.objects:
        if o.get('role') == 'shard':
            o.data.materials.clear()
            o.data.materials.append(sm)
            thin.objects.link(o)
    # 문짝: 별도 재질(카메라 바로 옆이라 너무 밝게 뜨지 않게)
    dm = bpy.data.materials.new('M_door')
    dm.use_nodes = True
    ntd = dm.node_tree
    ntd.nodes.clear()
    od = ntd.nodes.new('ShaderNodeOutputMaterial')
    bd = ntd.nodes.new('ShaderNodeBsdfDiffuse')
    bd.inputs['Color'].default_value = (*srgb_in((0.50, 0.50, 0.66)), 1)
    ntd.links.new(bd.outputs['BSDF'], od.inputs['Surface'])
    dl = bpy.data.objects.get('door_leaf')
    if dl:
        dl.data.materials.clear()
        dl.data.materials.append(dm)
    for o in bpy.data.objects:
        if o.get('role') == 'ceiling' or o.get('role') == 'ceiling_beam':
            o.pass_index = 3
        if o.get('role') in ('door_leaf', 'door_frame'):
            o.pass_index = 4
    if view == 'tp':
        for o in bpy.data.objects:
            if o.get('role') in ('sea', 'cliff', 'lighthouse', 'lighthouse_lamp'):
                o.hide_render = True
    # 주홍색 스카프는 IndexMA=1 로 오버라이드되고, 그 밖의 빨강은 어디에도 없다.


def setup_render(view, samples, ss):
    import room_base as rb
    sc = bpy.context.scene
    rb.setup_cycles(samples, 900 * ss, 1600 * ss, 'CUDA', True)
    sc.render.film_transparent = True
    sc.cycles.max_bounces = 5
    sc.cycles.diffuse_bounces = 4
    sc.cycles.glossy_bounces = 0
    sc.cycles.transmission_bounces = 2
    sc.cycles.sample_clamp_indirect = 8.0
    sc.cycles.sample_clamp_direct = 0.0
    sc.cycles.use_adaptive_sampling = True
    sc.cycles.adaptive_threshold = 0.01
    sc.view_settings.view_transform = 'Standard'
    sc.view_settings.look = 'None'
    sc.display_settings.display_device = 'sRGB'
    vl = bpy.context.view_layer
    vl.use_pass_diffuse_direct = True
    vl.use_pass_diffuse_indirect = True
    vl.use_pass_diffuse_color = True
    vl.use_pass_emit = True
    vl.use_pass_normal = True
    vl.use_pass_material_index = True
    vl.use_pass_object_index = True
    # Freestyle
    sc.render.use_freestyle = True
    sc.render.line_thickness_mode = 'ABSOLUTE'
    sc.render.line_thickness = 1.0
    vl.use_freestyle = True
    fs = vl.freestyle_settings
    fs.as_render_pass = True
    fs.mode = 'EDITOR'
    fs.use_culling = False
    fs.use_smoothness = False
    ls = fs.linesets[0] if len(fs.linesets) else fs.linesets.new('ink')
    ls.select_by_visibility = True
    ls.visibility = 'VISIBLE'
    ls.select_by_edge_types = True
    ls.select_silhouette = True
    ls.select_border = True
    ls.select_crease = False
    ls.select_contour = False
    ls.select_external_contour = True
    ls.select_material_boundary = True
    ls.select_edge_mark = False
    ls.select_suggestive_contour = False
    ls.select_ridge_valley = False
    ls.select_by_image_border = True
    if ls.linestyle is None:
        ls.linestyle = bpy.data.linestyles.new('inkstyle')
    thin = bpy.data.collections.get('THIN')
    if thin is not None:
        ls.select_by_collection = True
        ls.collection = thin
        ls.collection_negation = 'EXCLUSIVE'
        ls2 = fs.linesets.new('thin')
        ls2.select_by_visibility = True
        ls2.visibility = 'VISIBLE'
        ls2.select_by_edge_types = True
        ls2.select_silhouette = True
        ls2.select_border = True
        ls2.select_crease = False
        ls2.select_contour = False
        ls2.select_external_contour = True
        ls2.select_material_boundary = False
        ls2.select_by_collection = True
        ls2.collection = thin
        ls2.collection_negation = 'INCLUSIVE'
        ls2.linestyle = bpy.data.linestyles.new('thinstyle')
        ls2.linestyle.color = tuple(srgb_in(hexrgb(INK)))
        ls2.linestyle.thickness = 1.4 * ss
        ls2.linestyle.caps = 'ROUND'
    st = ls.linestyle
    st.color = tuple(srgb_in(hexrgb(INK)))
    st.thickness = 3.0 * ss
    st.alpha = 1.0
    st.caps = 'ROUND'
    # 먼 풍경은 선 제외
    for o in bpy.data.objects:
        if o.get('role') in ('sea', 'cliff', 'lighthouse', 'lighthouse_lamp', 'stage_base', 'light_anchor'):
            o.hide_viewport = o.hide_viewport
            if hasattr(o, 'visible_camera') and False:
                pass
    return sc


PASS_SLOTS = [('illD', 'DiffDir'), ('illI', 'DiffInd'), ('col', 'DiffCol'), ('emit', 'Emit'), ('nrm', 'Normal'),
              ('alpha', 'Alpha'), ('idma', 'IndexMA'), ('idob', 'IndexOB'), ('fs', 'Freestyle')]


def setup_compositor(outdir):
    sc = bpy.context.scene
    sc.use_nodes = True
    nt = sc.node_tree
    nt.nodes.clear()
    rl = nt.nodes.new('CompositorNodeRLayers')
    names = [s.name for s in rl.outputs]
    print('RL outputs:', names)
    fo = nt.nodes.new('CompositorNodeOutputFile')
    fo.base_path = outdir
    fo.format.file_format = 'OPEN_EXR'
    fo.format.color_depth = '16'
    fo.format.color_mode = 'RGBA'
    first = True
    for slot, pname in PASS_SLOTS:
        if pname not in rl.outputs:
            print('MISSING PASS', pname)
            continue
        if first:
            fo.file_slots[0].path = slot
            first = False
        else:
            fo.file_slots.new(slot)
    i = 0
    for slot, pname in PASS_SLOTS:
        if pname not in rl.outputs:
            continue
        nt.links.new(rl.outputs[pname], fo.inputs[i])
        i += 1
    comp = nt.nodes.new('CompositorNodeComposite')
    nt.links.new(rl.outputs['Image'], comp.inputs['Image'])
    return fo


def load_pass(path):
    img = bpy.data.images.load(path)
    img.colorspace_settings.name = 'Non-Color'
    w, h = img.size
    px = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(px)
    bpy.data.images.remove(img)
    return np.flipud(px.reshape(h, w, 4))


def dump_cache(outdir, cache, W, H):
    d = {}
    def g(slot):
        return load_pass(os.path.join(outdir, '%s0001.exr' % slot))
    d['illD'] = g('illD')[..., :3].astype(np.float16)
    d['illI'] = g('illI')[..., :3].astype(np.float16)
    d['col'] = g('col')[..., :3].astype(np.float16)
    d['emit'] = g('emit')[..., :3].astype(np.float16)
    d['nrm'] = g('nrm')[..., :3].astype(np.float16)
    d['alpha'] = g('alpha')[..., 0].astype(np.float16)
    d['idma'] = g('idma')[..., 0].astype(np.float16)
    d['idob'] = g('idob')[..., 0].astype(np.float16)
    d['fs'] = g('fs')[..., 3].astype(np.float16)
    np.savez_compressed(cache, **d)
    for slot, _ in PASS_SLOTS:
        p = os.path.join(outdir, '%s0001.exr' % slot)
        if os.path.exists(p):
            os.remove(p)


def load_cache(cache):
    z = np.load(cache)
    P = {k: z[k].astype(np.float32) for k in z.files}
    a1 = np.maximum(P['alpha'], 1e-3)
    # 스카프/바다 마스크: ID 패스는 가장자리에서 평균되므로 알파로 나눠 가장 가까운 정수와의 거리로 마스크
    ma = P['idma'] / a1
    ob = P['idob'] / a1
    P['illum'] = P['illD'] + P['illI']
    P['scarf'] = np.clip(1.5 - np.abs(ma - 1.0) * 2.0, 0, 1) * (P['alpha'] > 0.02)
    # 바다: material index 2
    P['sea'] = np.clip(1.5 - np.abs(ma - 2.0) * 2.0, 0, 1) * (P['alpha'] > 0.02)
    return P


def project(view, pt):
    from bpy_extras.object_utils import world_to_camera_view
    from mathutils import Vector
    sc = bpy.context.scene
    co = world_to_camera_view(sc, sc.camera, Vector(pt))
    return co.x, 1 - co.y


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    a = dict(view='fp', out=os.path.join(TMP, 'out.png'), samples=128, ss=2, reuse=False, cache=None, keep=False)
    i = 0
    while i < len(argv):
        k = argv[i]
        if k in ('--view', '--out', '--samples', '--ss', '--cache'):
            a[k[2:]] = argv[i + 1]; i += 2
        elif k in ('--reuse', '--keep'):
            a[k[2:]] = True; i += 1
        else:
            i += 1
    view, ss, samples = a['view'], int(a['ss']), int(a['samples'])
    cache = a['cache'] or os.path.join(TMP, 'cache_%s_ss%d.npz' % (view, ss))
    W, H = 900 * ss, 1600 * ss
    moon_px = {'fp': None, 'tp': (0.80 * W, 0.115 * H, 0.062 * W)}
    t0 = time.time()
    sys.path.insert(0, HERE)
    import room_base as rb
    rb.build(bevel=0.004, faces=True)
    rb.hide_for_view(view)
    cam = rb.set_camera(view)
    bpy.context.view_layer.update()
    if view == 'fp':
        x, y = project('fp', (3.0, 60.0, 22.0))
        moon_px['fp'] = (x * W, y * H, 0.038 * W)
        print('moon fp', moon_px['fp'])
    if not a['reuse']:
        build_materials()
        dress_scene(view)
        build_lights(view)
        setup_render(view, samples, ss)
        os.makedirs(TMP, exist_ok=True)
        fo = setup_compositor(TMP)
        rb.render_to(os.path.join(TMP, 'raw_%s.png' % view))
        print('render s', time.time() - t0)
        dump_cache(TMP, cache, W, H)
    P = load_cache(cache)
    lum = P['illD'][..., 0] * 0.2126 + P['illD'][..., 1] * 0.7152 + P['illD'][..., 2] * 0.0722
    m = P['alpha'] > 0.95
    if view == 'fp':
        moon_px['fp'] = (0.30 * W, 0.405 * H, 0.028 * W)
    print('LUM percentiles', {p: round(float(np.percentile(lum[m], p)), 4) for p in (5, 20, 40, 60, 80, 92, 98, 99.7)})
    bx, by = project(view, (2.05, 3.2, 2.1))
    out = compose(P, view, ss, moon_px[view], halo=(bx * W, by * H, 0.040 * W))
    from_arr_to_png(out, a['out'])
    print('done', time.time() - t0)


def from_arr_to_png(arr, path):
    """표시색 (H,W,3) 0..1 -> PNG (Blender 이미지로 저장)."""
    h, w = arr.shape[:2]
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    if bpy is not None:
        img = bpy.data.images.new('outimg', w, h, alpha=False, float_buffer=False)
        img.colorspace_settings.name = 'Non-Color'
        rgba = np.ones((h, w, 4), np.float32)
        rgba[..., :3] = arr
        img.pixels.foreach_set(np.flipud(rgba).ravel())
        img.filepath_raw = path
        img.file_format = 'PNG'
        img.save()
    else:
        from PIL import Image
        Image.fromarray((np.clip(arr, 0, 1) * 255 + 0.5).astype(np.uint8)).save(path)


if __name__ == '__main__' and bpy is not None:
    main()
