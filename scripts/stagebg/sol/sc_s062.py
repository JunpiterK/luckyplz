# -*- coding: utf-8 -*-
"""s062 EUROPA AND JUPITER.  Blender Cycles: a lit crescent of Europa (lineae, chaos terrain, a ray crater) overlapping
the dark limb of a Jupiter whose lit strip runs along the upper-left. Own 4096x2048 Europa maps, upsampled Jupiter
map with anisotropic filament detail."""
import math
import os
import sys

import numpy as np
from PIL import Image
from scipy import ndimage as ndi
from scipy.spatial import cKDTree

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import lib
import lib_solB as B
from lib import S, W, H

PI = math.pi
F32 = np.float32


# ------------------------------------------------------------------ Europa maps
def lineae(h, w, seed):
    """rasterise great-circle-ish curved fractures into width classes -> dict of float canvases"""
    rng = np.random.default_rng(seed)
    classes = {0: [], 1: [], 2: [], 3: []}
    n_lines = 1000
    for i in range(n_lines):
        la0 = math.asin(rng.uniform(-0.93, 0.93))
        lo0 = rng.uniform(-PI, PI)
        length = float(np.clip(rng.lognormal(math.log(0.22), 0.75), 0.05, 1.9))        # rad of arc
        # steeper width law: many fine, few wide
        u = rng.random()
        cls = 0 if u < 0.22 else 1 if u < 0.50 else 2 if u < 0.80 else 3
        if length < 0.25 and cls == 3:
            cls = 2
        step = 0.0007
        n = int(length / step)
        hd0 = rng.uniform(0, 2 * PI)
        kap = np.zeros(n)
        k = rng.normal(0, 1.2)
        seg = 0
        for j in range(0, n, 40):
            if seg <= 0:                      # cycloid cusps: curvature flips sign every few degrees of arc
                k = rng.normal(0, 1.4) if rng.random() < 0.4 else -k * rng.uniform(0.6, 1.4)
                seg = int(rng.uniform(0.10, 0.45) / (step * 40))
            kap[j:j + 40] = k
            seg -= 1
        kap = ndi.gaussian_filter1d(kap, 30) + 0.35 * ndi.gaussian_filter1d(rng.normal(0, 1, n), 12)
        hd = hd0 + np.cumsum(kap) * step
        lat = la0 + np.cumsum(np.cos(hd)) * step
        lat = np.clip(lat, -1.35, 1.35)
        lon = lo0 + np.cumsum(np.sin(hd) / np.cos(lat)) * step
        classes[cls].append((lat, lon, rng.uniform(0.5, 1.0)))
    canv = {}
    for c, lst in classes.items():
        acc = np.zeros(h * w, np.float64)
        for lat, lon, st in lst:
            x = ((lon / (2 * PI) + 0.5) % 1.0) * w
            y = (0.5 - lat / PI) * h
            xi = np.clip(x.astype(np.int64), 0, w - 1)
            yi = np.clip(y.astype(np.int64), 0, h - 1)
            acc += np.bincount(yi * w + xi, weights=np.full(len(xi), st), minlength=h * w)
        canv[c] = np.minimum(acc.reshape(h, w), 4.0).astype(F32)
    return canv


def europa_maps(seed=62):
    cp, bp = B.tp('eu62_c.png'), B.tp('eu62_h.png')
    if os.path.exists(cp) and os.path.exists(bp) and not os.environ.get('SOLB_FRESH'):
        return cp, bp
    h, w = 2048, 4096
    D = B.sphere_dirs(h, w)
    nz = B.N3(seed)
    lat = np.arcsin(D[..., 2])
    lon = np.arctan2(D[..., 1], D[..., 0])
    # ---- base: bright ice, trailing hemisphere (lon ~ 90 deg) browner, poles bluer-white
    big = nz.fbm(D, 5, 2.0)
    mid = nz.fbm(D, 6, 9.0)
    fine = nz.fbm(D, 5, 60.0)
    trail = 0.5 + 0.5 * np.cos(lon - math.radians(90))
    ice = np.array([0.90, 0.89, 0.84], F32)
    brown = np.array([0.58, 0.44, 0.34], F32)
    base = ice[None, None] * (0.90 + 0.22 * (mid[..., None] - 0.5) * 2)
    mott = B.smoothstep(0.50, 0.70, big * 0.7 + mid * 0.3)
    base = base * (1 - (0.35 + 0.35 * trail * 1.0)[..., None] * mott[..., None] * 0.0)
    tint = np.clip(0.10 * trail + 0.30 * mott, 0, 1)[..., None]
    base = base * (1 - tint) + brown[None, None] * (0.85 + 0.3 * (fine[..., None] - 0.5)) * tint
    pole = B.smoothstep(0.80, 1.25, np.abs(lat))[..., None]
    base = base * (1 - 0.35 * pole) + np.array([0.82, 0.86, 0.90], F32) * 0.35 * pole
    height = 0.12 * (nz.fbm(D, 5, 14.0) - 0.5)
    # ---- chaos terrain: rafted blocks in a brown matrix
    mask = B.smoothstep(0.60, 0.70, nz.fbm(D, 4, 3.3))
    seeds = np.random.default_rng(seed + 1).normal(size=(2600, 3))
    seeds /= np.linalg.norm(seeds, axis=1, keepdims=True)
    tree = cKDTree(seeds)
    d12, idx = tree.query(D.reshape(-1, 3), k=2, workers=-1)
    d12 = d12.reshape(h, w, 2)
    idx = idx[:, 0].reshape(h, w)
    cellv = np.random.default_rng(seed + 2).random(2600).astype(F32)
    edge = d12[..., 1] - d12[..., 0]
    blocks = 0.80 + 0.45 * cellv[idx]
    crack = np.exp(-edge / 0.0042)
    chaos_col = np.array([0.52, 0.37, 0.27], F32)[None, None] * blocks[..., None] * (1 - 0.55 * crack[..., None])
    chaos_col = chaos_col * (1 + 0.0 * big[..., None])
    m3 = (mask * 0.95)[..., None]
    base = base * (1 - m3) + chaos_col * m3
    height = height + mask * (0.08 * (cellv[idx] - 0.5) - 0.07 * crack)
    # ---- fine polygonal fracture web over the whole surface (very small cells)
    seeds2 = np.random.default_rng(seed + 3).normal(size=(60000, 3))
    seeds2 /= np.linalg.norm(seeds2, axis=1, keepdims=True)
    t2 = cKDTree(seeds2)
    dd, _ = t2.query(D.reshape(-1, 3), k=2, workers=-1)
    dd = dd.reshape(h, w, 2)
    e2 = dd[..., 1] - dd[..., 0]
    web = np.exp(-e2 / 0.0011) * B.smoothstep(0.42, 0.66, nz.fbm(D, 3, 2.4))
    base = base * (1 - 0.10 * web[..., None])
    height = height - 0.004 * web
    # ---- lineae: reddish-brown double ridges
    can = lineae(h, w, seed + 4)
    for c, (sig, amp, ridge) in enumerate(((0.8, 0.70, 0.5), (1.6, 0.78, 0.9), (3.2, 0.80, 1.4), (6.0, 0.72, 2.2))):
        cv = ndi.gaussian_filter(can[c], (sig, sig * 1.0), mode=('nearest', 'wrap'))
        halo = ndi.gaussian_filter(can[c], (sig * 3.2, sig * 3.2), mode=('nearest', 'wrap'))
        cv = cv / (cv.max() + 1e-6)
        halo = halo / (halo.max() + 1e-6)
        stain = np.clip(cv * 1.7 * amp + halo * 0.9, 0, 1)
        lc = np.array([0.46, 0.27, 0.18], F32)
        base = base * (1 - stain[..., None] * 0.78) + lc[None, None] * (0.92 + 0.2 * (fine[..., None] - 0.5)) * stain[..., None] * 0.78
        height = height + ridge * 0.10 * cv - ridge * 0.03 * halo
    # ---- craters: Europa has few; a handful of small ones plus one rayed crater
    hm = height.astype(F32)
    la, lo, rho, age = B.crater_population(seed + 5, 520, 0.0035, 0.045, slope=1.7)
    m = np.abs(la) < 1.2
    B.paint_craters_equirect(hm, la[m], lo[m], rho[m] * 0.9, age[m])
    # rayed crater
    c_lat, c_lon = math.radians(-18), math.radians(18)
    cv3 = np.array([math.cos(c_lat) * math.cos(c_lon), math.cos(c_lat) * math.sin(c_lon), math.sin(c_lat)], F32)
    dot = np.clip(D @ cv3, -1, 1)
    ang = np.arccos(dot)
    t1 = np.cross(cv3, [0, 0, 1.0]); t1 /= np.linalg.norm(t1); t2v = np.cross(cv3, t1)
    az = np.arctan2(D @ t2v, D @ t1)
    rn = ndi.gaussian_filter1d(np.random.default_rng(9).normal(size=720), 2.0, mode='wrap')
    rn = (rn - rn.min()) / (rn.max() - rn.min())
    ray = np.interp(((az + PI) / (2 * PI)) % 1 * 720, np.arange(720), rn, period=720)
    ray = B.smoothstep(0.35, 0.75, ray)
    rf = np.exp(-np.maximum(ang - 0.04, 0) / 0.17) * (ang > 0.035)
    bright = np.clip(rf * ray * 0.95, 0, 1)[..., None]
    base = base * (1 - bright * 0.8) + np.array([0.93, 0.93, 0.90], F32) * bright * 0.8
    floor = (1 - B.smoothstep(0.022, 0.034, ang))[..., None]
    base = base * (1 - floor * 0.5) + np.array([0.42, 0.34, 0.28], F32) * floor * 0.5
    rho_c = np.array([0.034]); B.paint_craters_equirect(hm, np.array([c_lat]), np.array([c_lon]), rho_c, np.array([0.95]))
    lo_, hi_ = np.percentile(hm, 0.3), np.percentile(hm, 99.7)
    hn = np.clip((hm - lo_) / (hi_ - lo_ + 1e-9), 0, 1)
    B.save_rgb8(cp, np.clip(base, 0, 1))
    B.save_gray16(bp, hn)
    return cp, bp


# ------------------------------------------------------------------ Jupiter (upsampled + filament detail)
def jupiter_map():
    out = B.tp('jup62b.png')
    if os.path.exists(out) and not os.environ.get('SOLB_FRESH'):
        return out
    import tex2
    src = tex2.giant_jupiter()
    im = Image.open(src).convert('RGB').resize((8192, 4096), Image.LANCZOS)
    a = np.asarray(im).astype(F32) / 255
    rng = np.random.default_rng(620)
    hh, ww = a.shape[:2]
    lum0 = a @ np.array([0.2126, 0.7152, 0.0722], F32)
    gy0 = np.abs(np.gradient(ndi.gaussian_filter(lum0, (3.0, 10.0)), axis=0))
    edge = ndi.gaussian_filter(gy0, (10.0, 30.0))
    edge = edge / edge.max()
    edge = np.clip(0.15 + 1.6 * edge, 0, 1)
    Y, X = np.mgrid[0:hh, 0:ww].astype(F32)
    for sig, amp, sd in (((20.0, 60.0), 2.2, 11), ((7.0, 22.0), 1.2, 12), ((3.0, 9.0), 0.6, 13)):
        psi = ndi.gaussian_filter(rng.standard_normal((hh, ww)).astype(F32), sig, mode=('nearest', 'wrap'))
        u = np.gradient(psi, axis=0)
        v = -np.gradient(psi, axis=1)
        sc = amp / (np.sqrt(u * u + v * v).mean() + 1e-9)
        u *= sc * edge
        v *= sc * edge * 0.55
        warped = np.empty_like(a)
        for c in range(3):
            warped[..., c] = ndi.map_coordinates(a[..., c], [Y + u, (X + v) % ww], order=1, mode='nearest')
        a = warped
    lat = np.linspace(90, -90, hh)
    det = np.zeros((hh, ww), F32)
    for sy, sx, amp, sd in ((0.9, 5.0, 0.020, 1), (1.6, 14.0, 0.020, 2)):
        g = ndi.gaussian_filter(rng.standard_normal((hh, ww)).astype(F32), (sy, sx), mode=('nearest', 'wrap'))
        g /= g.std()
        det += amp * g
    # filaments are stronger where the colour map has contrast (belt/zone shear lines)
    lum = a @ np.array([0.2126, 0.7152, 0.0722], F32)
    gy = np.abs(np.gradient(ndi.gaussian_filter(lum, (2.0, 8.0)), axis=0))
    gy = gy / (gy.max() + 1e-6)
    wgt = (0.45 + 2.2 * ndi.gaussian_filter(gy, 6.0) / (ndi.gaussian_filter(gy, 6.0).max() + 1e-6)) * np.cos(np.radians(lat)).clip(0.1, 1)[:, None]
    a = np.clip(a * (1 + det * wgt)[..., None], 0, 1)
    a = ndi.gaussian_filter(a, (1.8, 1.8, 0))
    bl = ndi.gaussian_filter(a, (2.2, 2.2, 0))
    a = np.clip(a + 0.55 * (a - bl), 0, 1)
    Image.fromarray((a * 255 + 0.5).astype(np.uint8), 'RGB').save(out)
    return out


# ------------------------------------------------------------------ scene
EU_ROT = [90, 0, 200]
JUP_ROT = 205.0


def render(sid='s062'):
    sys.path.insert(0, HERE)
    cp, bp = europa_maps()
    jp = jupiter_map()
    e_view = (1.0, 0.0, 0.0)
    cam = B.ortho_cam(e_view, -16.0, 3.0, 0.5, 0.5)
    sun_dir = B.cam_dir(cam, -0.74, 0.36, -0.30)
    jc = B.cam_dir(cam, 1.62, 1.85, -6.0)
    ec = B.cam_dir(cam, -0.28, 0.58, 0.0)
    to_jup = B.cam_dir(cam, 0.55, 0.45, 0.70)
    samples = 70 if B.QUICK else 300
    cfg = dict(w=W * S, h=H * S, samples=samples, denoise=False, adaptive=False, camera=cam.blender_dict(),
               sun=dict(to_sun=norm_(sun_dir), strength=PI, angle=0.5),
               fill=dict(strength=PI * float(os.environ.get('JSHINE', 0.045)), to_light=norm_(to_jup), color=(1.0, 0.80, 0.62)),
               objects=[
                   dict(kind='gas2', name='jup', center=jc.tolist(), radius=2.1, scale=[1, 1, 0.935], rot=[float(os.environ.get('JTILT', -58)), 0, JUP_ROT], tex=jp,
                        limb_a=0.30, limb_p=0.5, wrap_w=0.2, wrap_gain=0.10, ambient=0.020, haze_gain=0.60, haze_p=3.0,
                        haze_color=(0.70, 0.74, 0.82, 1), seg=512, rings=256,
                        detail=[(6.0, 60.0, 0.11, 1.6), (14.0, 180.0, 0.09, 2.0), (30.0, 420.0, 0.06, 2.2)]),
                   dict(kind='surf', name='europa', center=ec.tolist(), radius=0.64, rot=EU_ROT, tex=cp, bump=bp, bump_strength=0.9,
                        bump_dist=0.035, rough=0.72, spec=0.12, seg=384, rings=192,
                        noise_bump=[], grain=[(260.0, 0.03)]),
               ])
    r = B.cached_bl(cfg, sid)
    lin = r[..., :3]
    lin = lib.bloom(lin, thresh=0.55, amount=(0.05, 0.04, 0.03))
    st = B.starlayer(6201, n=2000, fmin=0.002, fmax=0.5, slope=1.15)
    lum = lib.luma(r[..., :3]) + r[..., 3]
    guard = 1 - lib.smoothstep(0.02, 0.25, lib.blur(lum, 8 * S))
    lin = lin + st * (1 - r[..., 3:4]) * guard[..., None] * 1.0
    B.finish_lin(lin, sid, exposure=float(os.environ.get('EXPO', 1.0)), vig=0.15, seed=62)


def norm_(v):
    v = np.asarray(v, np.float64)
    return (v / np.linalg.norm(v)).tolist()


if __name__ == '__main__':
    render('s062')
