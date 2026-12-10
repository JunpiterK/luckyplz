# -*- coding: utf-8 -*-
"""s071 LAVA WORLD.  Blender Cycles: a basalt-black crust planet whose dayside is cut by a branching network of glowing
rifts (three nested Voronoi scales with domain warp), lava lakes with floating crust floes, an orange atmosphere rim,
lit by a huge red-orange star whose edge is just inside the left of the frame."""
import math
import os
import sys

import numpy as np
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


def lava_maps(seed=71):
    cp, ep, bp = B.tp('lava71_c.png'), B.tp('lava71_e.png'), B.tp('lava71_h.png')
    if all(os.path.exists(p) for p in (cp, ep, bp)) and not os.environ.get('SOLB_FRESH'):
        return cp, ep, bp
    h, w = 2048, 4096
    D = B.sphere_dirs(h, w)
    nz = B.N3(seed)
    wv = np.stack([nz.fbm(D, 4, 3.0), B.N3(seed + 1).fbm(D, 4, 3.0), B.N3(seed + 2).fbm(D, 4, 3.0)], -1) - 0.5
    Dw = D + 0.30 * wv
    Dw /= np.linalg.norm(Dw, axis=-1, keepdims=True)
    flat = Dw.reshape(-1, 3)

    def vor(n, sd):
        pts = np.random.default_rng(sd).normal(size=(n, 3))
        pts /= np.linalg.norm(pts, axis=1, keepdims=True)
        d, i = cKDTree(pts).query(flat, k=2, workers=-1)
        return d[:, 1].reshape(h, w) - d[:, 0].reshape(h, w), i[:, 0].reshape(h, w), i[:, 1].reshape(h, w)

    def keep(i1, i2, p, sd):
        a = np.minimum(i1, i2).astype(np.int64)
        b = np.maximum(i1, i2).astype(np.int64)
        hv = ((a * 73856093) ^ (b * 19349663) ^ (sd * 83492791)) % 1000
        return (hv / 1000.0 < p).astype(F32)

    e1, a1, b1 = vor(300, seed + 10)
    e2, a2, b2 = vor(1700, seed + 11)
    e3, a3, b3 = vor(9500, seed + 12)
    mod_big = B.smoothstep(0.30, 0.65, nz.fbm(D, 4, 6.0))
    mod_mid = B.smoothstep(0.35, 0.70, B.N3(seed + 5).fbm(D, 4, 14.0))
    T_big = np.exp(-e1 / 0.040) * keep(a1, b1, 0.78, 1) * (0.55 + 0.45 * mod_big)
    T_mid = np.exp(-e2 / 0.0105) * keep(a2, b2, 0.62, 2) * (0.40 + 0.5 * mod_mid) * 0.85
    T_sm = np.exp(-e3 / 0.0036) * keep(a3, b3, 0.50, 3) * 0.60 * (0.3 + 0.7 * mod_mid)
    T = np.maximum(np.maximum(T_big, T_mid), T_sm)
    # lava lakes with crust floes
    lake_n = B.N3(seed + 6).fbm(D, 4, 2.3)
    lake = B.smoothstep(0.585, 0.625, lake_n)
    e4, a4, b4 = vor(5200, seed + 13)
    floe_hv = (a4.astype(np.int64) * 2654435761 % 1000) / 1000.0
    floe = (floe_hv < 0.52).astype(F32)
    floe_edge = np.exp(-e4 / 0.0065)
    sheet = 0.62 + 0.28 * B.N3(seed + 7).fbm(D, 5, 30.0)
    T_lake = lake * np.where(floe > 0, 0.06 + 0.9 * floe_edge, sheet + 0.2 * floe_edge)
    T = np.maximum(T, T_lake)
    # hot cores inside the widest rifts
    T = np.clip(T * 1.05, 0, 1)
    halo = ndi.gaussian_filter(T, (2.5, 2.5), mode=('nearest', 'wrap')) * 0.55 + ndi.gaussian_filter(T, (9, 9), mode=('nearest', 'wrap')) * 0.35
    Te = np.clip(T + halo * (1 - T) * 0.7, 0, 1)
    ramp_t = [0.0, 0.08, 0.22, 0.45, 0.70, 0.90, 1.0]
    rr = [0.0, 0.10, 0.45, 0.95, 1.0, 1.0, 1.0]
    gg = [0.0, 0.004, 0.05, 0.22, 0.52, 0.86, 1.0]
    bb = [0.0, 0.0, 0.0, 0.02, 0.09, 0.42, 0.85]
    emit = np.stack([np.interp(Te, ramp_t, rr), np.interp(Te, ramp_t, gg), np.interp(Te, ramp_t, bb)], -1).astype(F32)
    # crust albedo and relief
    f1 = nz.fbm(D, 6, 8.0)
    f2 = nz.fbm(D, 6, 40.0)
    ash = B.smoothstep(0.45, 0.75, B.N3(seed + 8).fbm(D, 5, 3.0))
    cr = 0.035 + 0.045 * f1 + 0.03 * ash
    crust = np.stack([cr * 1.05, cr * 0.95, cr * 0.85], -1) * (0.8 + 0.4 * f2[..., None])
    crust = crust * (1 - 0.7 * np.clip(Te, 0, 1)[..., None])
    rid = B.N3(seed + 14).fbm(D, 7, 12.0, ridged=True)
    hh = 0.45 + 0.30 * (rid - 0.5) + 0.20 * (f2 - 0.5) - 0.35 * np.clip(T, 0, 1) - 0.12 * np.clip(halo, 0, 1)
    hh = hh - 0.25 * lake
    B.save_rgb8(cp, np.clip(crust, 0, 1) ** (1 / 1.0))
    B.save_rgb8(ep, emit)
    B.save_gray16(bp, np.clip(hh, 0, 1))
    return cp, ep, bp


def _pts(n, sd):
    p = np.random.default_rng(sd).normal(size=(n, 3))
    return p / np.linalg.norm(p, axis=1, keepdims=True)


def star_layer(cam, cx, cy, R, ow, seed=7):
    """linear RGB (H*S,W*S,3) of a large orange star: limb darkening, convection granulation, corona; frame coords."""
    hh, ww = H * S, W * S
    xs = ((np.arange(ww) + 0.5) / ww - 0.5) * ow
    ys = (0.5 - (np.arange(hh) + 0.5) / hh) * ow * H / W
    X, Y = np.meshgrid(xs, ys)
    r = np.hypot(X - cx, Y - cy) / R
    mu = np.sqrt(np.clip(1 - r * r, 0, 1))
    limb = 1 - 0.86 * (1 - mu) - 0.0 * (1 - mu) ** 2
    disc = (1 - B.smoothstep(0.995, 1.004, r)) * limb
    # convection cells: Voronoi granules with dark intergranular lanes, foreshortened toward the limb
    x = (X - cx) / R
    y = (Y - cy) / R
    pts = np.random.default_rng(seed).normal(size=(6000, 3))
    pts /= np.linalg.norm(pts, axis=1, keepdims=True)
    from scipy.spatial import cKDTree as _KD
    sel = r < 1.02
    gcell = np.ones_like(r)
    q = np.stack([x[sel], y[sel], mu[sel]], -1)
    q /= np.linalg.norm(q, axis=1, keepdims=True) + 1e-9
    dd, ii = _KD(pts).query(q, k=2, workers=-1)
    e = dd[:, 1] - dd[:, 0]
    cellv = np.random.default_rng(seed + 5).uniform(0.78, 1.2, len(pts))[ii[:, 0]]
    gcell[sel] = (0.55 + 0.45 * np.clip(e / 0.020, 0, 1)) * cellv
    g = B.fnoise2((hh, ww), seed, beta=2.6, lmin=4, lmax=90)
    g2 = B.fnoise2((hh, ww), seed + 1, beta=1.6, lmin=3, lmax=14)
    gran = np.clip((1 + 0.10 * g + 0.05 * g2) * gcell, 0.3, 1.7)
    spot = 1 - 0.65 * B.smoothstep(0.55, 0.9, B.fnoise2((hh, ww), seed + 2, beta=3.2, lmin=60, lmax=500))
    col = np.array([1.0, 0.16, 0.018], F32)
    lin = disc[..., None] * col * (gran * spot)[..., None] * float(os.environ.get('STARI', 1.5))
    # corona / chromosphere glow outside the disc
    rr = np.maximum(r - 1.0, 0)
    cor = (r > 0.995) * (0.9 * np.exp(-rr / 0.020) + 0.22 * np.exp(-rr / 0.20) + 0.06 * np.exp(-rr / 0.9))
    lin = lin + cor[..., None] * np.array([1.0, 0.30, 0.08], F32) * 1.1
    # broad haze (scattered light in the dusty inner system)
    lin = lin + (0.0065 * np.exp(-np.maximum(r - 1, 0) / 1.2))[..., None] * np.array([1.0, 0.25, 0.06], F32)
    return lin.astype(F32)


def render(sid='s071'):
    cp, ep, bp = lava_maps()
    ep2 = B.tp('lava71_e2.png')
    if not os.path.exists(ep2) or os.environ.get('SOLB_FRESH2'):
        from PIL import Image as _I
        e = np.asarray(_I.open(ep).convert('RGB')).astype(F32) / 255
        e = np.clip(e ** 1.45 * 0.82, 0, 1)
        B.save_rgb8(ep2, e)
    ep = ep2
    cam = B.ortho_cam((1.0, 0.0, 0.0), -12.0, 3.0, 0.5, 0.5)
    to_sun = B.cam_dir(cam, -0.95, 0.10, 0.12)
    P = B.cam_dir(cam, 0.28, 1.52, 0.0)
    rad = 1.12
    samples = 80 if B.QUICK else 300
    cfg = dict(w=W * S, h=H * S, samples=samples, denoise=False, adaptive=False, camera=cam.blender_dict(),
               sun=dict(to_sun=lib.norm(to_sun).tolist(), strength=PI * 0.75, angle=1.5, color=(1.0, 0.52, 0.24)),
               objects=[
                   dict(kind='surf', name='lava', center=P.tolist(), radius=rad, rot=[90, 0, 25], tex=cp, emit=ep, bump=bp,
                        bump_strength=1.0, bump_dist=0.05, rough=0.85, spec=0.1, emit_strength=float(os.environ.get('EMS', 1.35)),
                        emit_night=float(os.environ.get('EMN', 0.03)), day_k=float(os.environ.get('DAYK', 3.6)), seg=512, rings=256, noise_bump=[(250.0, 0.02)]),
                   dict(kind='rim', name='lavarim', center=P.tolist(), radius=rad, shell=1.10, hs=0.012, q=6.0, inside=0.10,
                        lit_k=0.7, lit_b=0.45, gain=0.9, color=(1.0, 0.32, 0.06, 1), boost=1.6),
               ])
    r = B.cached_bl(cfg, sid)
    lin = r[..., :3].copy()
    star = star_layer(cam, -3.05, 0.95, 2.05, 3.0)
    lin = lin + star * (1 - r[..., 3:4])
    # faint stars away from the glow
    st = B.starlayer(7101, n=5200, fmin=0.0012, fmax=0.12, slope=1.15)
    lum = lib.luma(lin)
    guard = 1 - lib.smoothstep(0.02, 0.2, lib.blur(lum, 10 * S))
    lin = lin + st * (1 - r[..., 3:4]) * guard[..., None] * 1.6
    lin = lib.bloom(lin, thresh=0.8, sigmas=(2.0, 8.0, 26.0), amount=(0.07, 0.06, 0.05))
    B.finish_lin(lin, sid, exposure=float(os.environ.get('EXPO', 0.9)), vig=0.16, sat=1.05, seed=71)


if __name__ == '__main__':
    render('s071')
