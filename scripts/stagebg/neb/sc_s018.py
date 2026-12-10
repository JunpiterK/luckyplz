"""s018 CARINA NEBULA, director's pass (2026-12-10).

The first version put a rainbow oil slick behind a lumpy silhouette with a hard yellow outline. The famous
photographs of the Carina cliffs show a rust-coloured *mountain range* of dust under a deep blue field. So the
wall is built as real relief and looked at in perspective (sky/photoscape.py, the technique of the s020 cloud sea):
  * a height field: a far wall with promontories and bays, two towers, lower ridges in front of it;
  * light from the stars above and behind: crests and tops glow, the faces turned to us stay dark rust,
    ridges shadow one another, distance adds blue haze;
  * sky: one hue family (pale steam at the ridge -> blue -> navy) with faint streamers boiling off the crest.

    python sc_s018.py [sid] [--fresh]      (default writes out/s018.png)
"""
import math
import os
import sys

import numpy as np
from scipy import ndimage as ndi

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, '..', 'sky'))
from base import *          # noqa: F401,F403
import base
from nebulib import *       # noqa: F401,F403
from dustlib import *       # noqa: F401,F403
import photoscape as ps

WORK = os.path.join(ps.OUT, 'work', 'photoscape')
N, KPP, D0, CAM_H = 3072, 0.014, 1.0, 1.0            # 43 km map; distances in km are only a scale
LIGHT = (-0.22, 0.72, 0.62)
TOWERS = [(-2.0, 21.0, 2.6, 1.25), (2.3, 23.0, 3.2, 1.05)]      # x, distance, height, radius


def relief(seed=18):
    """ridge behind ridge of billowing dust, rising toward the back like an amphitheatre: every scale is a
    billow (cauliflower), the envelope only says how tall."""
    n = N
    d = (D0 + np.arange(n, dtype=F32) * KPP)[:, None]
    x = ((np.arange(n, dtype=F32) - n / 2) * KPP)[None, :]
    big = ps.fnoise2((n, n), seed + 5, beta=3.0, lmin=3.0 / KPP, lmax=22.0 / KPP)
    far_h = np.clip(6.9 + 0.42 * x, 3.8, 9.6)
    env = 0.28 + far_h * ps.smoothstep(7.0, 27.0, d + 1.8 * big) ** 1.35
    for (tx, td, th, tr) in TOWERS:                          # two massifs standing above the range
        env = env + th * np.exp(-(((x - tx) / tr) ** 2 + ((d - td) / (tr * 1.5)) ** 2))
    b = ps.billow((n, n), seed + 10, 4.2 / KPP, octaves=11, gain=0.60, warp=0.36)
    b = (b / b.max()) ** 1.1
    return (env * (0.16 + 0.84 * b)).astype(F32)


def mountains(cam, fresh=False, seed=18):
    pth = os.path.join(WORK, 's018_relief.npz')
    if not fresh and os.path.exists(pth):
        z = np.load(pth)
        hk, sh = z['h'], z['s']
    else:
        hk = relief(seed)
        sh = ps.cast_shadow(hk, KPP, LIGHT, soft=(0.05, 0.02)).astype(F32)
        os.makedirs(WORK, exist_ok=True)
        np.savez(pth, h=hk, s=sh)
    L = np.asarray(LIGHT, np.float64)
    L /= np.linalg.norm(L)
    gy, gx = np.gradient(ndi.gaussian_filter(hk, 1.0), KPP)
    inv = 1.0 / np.sqrt(1 + gx * gx + gy * gy)
    nx, ny, nz = -gx * inv, -gy * inv, inv
    lam = np.clip((nx * L[0] + ny * L[1] + nz * L[2] + 0.18) / 1.18, 0, 1)            # wrapped: dust scatters
    cav = hk - ndi.gaussian_filter(hk, 0.5 / KPP)
    occ = np.clip(1.0 + 0.9 * cav / (np.abs(cav).std() * 2.5 + 1e-9), 0.25, 1.35)
    lit = (lam * (0.08 + 0.92 * sh) * (0.50 + 0.50 * occ)).astype(F32)
    amb = ((0.35 + 0.65 * nz) * occ).astype(F32)
    return ps.terrain_view(cam, hk, KPP, -N * KPP / 2, D0, 1.3, 42.0, nd=3000, cam_h=CAM_H, attrs=(lit, amb), y_bottom=cam.h)


def up2(a, order=1):
    """photoscape canvas (H, W) -> the nebula canvas (HH, WH)."""
    return ndi.zoom(a.astype(F32), (HH / a.shape[0], WH / a.shape[1]), order=order).astype(F32)


def sky(seed, inside):
    """blue field with steam rising off the ridge. returns (3,H,W) colour and the scalar light field L."""
    H, W = HH, WH
    dcl = ndi.gaussian_filter(np.maximum(sdf(inside), 0), 14)                 # px outside the wall
    big = multi((H, W), seed + 10, [(3.0, 1 / 1500, 1 / 220, 1.0), (2.6, 1 / 420, 1 / 60, 0.45)])
    big = warp_by(big, seed + 11, 30, fmin=1 / 800, fmax=1 / 200)
    fan = dict(k=0.20, cx=W * 0.42, cy=-0.5 * H)
    s1 = fan_streaks(H, W, seed + 12, along=10.0, fmin=1 / 520, fmax=1 / 40, beta=2.1, **fan)
    s2 = fan_streaks(H, W, seed + 13, along=18.0, fmin=1 / 110, fmax=1 / 12, beta=1.7, **fan)
    puff = multi((H, W), seed + 14, [(2.5, 1 / 300, 1 / 24, 1.0)])
    near = np.exp(-dcl / (0.040 * H))
    mid = np.exp(-dcl / (0.20 * H))
    L = (0.050 + 0.46 * near * np.exp(0.35 * puff) + 0.27 * mid) * np.exp(0.40 * big + (0.065 * s1 + 0.030 * s2) * (0.25 + 0.75 * mid))
    zone = np.clip(dcl / (0.34 * H) + 0.10 * big, 0, 1)
    col = ramp(zone, [(0.0, (0.66, 0.76, 0.92)), (0.045, (0.46, 0.65, 0.92)), (0.15, (0.19, 0.42, 0.80)), (0.42, (0.075, 0.21, 0.56)),
                      (1.0, (0.030, 0.085, 0.30))])
    return (col * (0.80 * L)[None]).astype(F32), L.astype(F32)


def render(sid="s018", seed=18, quiet=False, fresh=False):
    T0 = Timer()
    H, W = HH, WH
    cam = ps.Cam(horizon=0.60, vfov=44.0)
    mask, dist, (lit, amb) = mountains(cam, fresh, seed)
    T0.lap("relief")
    m = np.clip(ndi.gaussian_filter(up2(mask.astype(F32)), 1.3) * 1.4 - 0.2, 0, 1)
    lit, amb, dist = up2(lit), up2(amb), up2(dist)
    v = (np.arange(H, dtype=F32)[:, None] / H) * np.ones((1, W), F32)
    G, L = sky(seed, m > 0.5)
    T0.lap("sky")
    # ---- dust mountains: rust that glows gold where the starlight strikes
    fall = 1 - 0.93 * smoothstep(0.50, 0.82, v)
    I = np.clip(lit * 1.05 * fall, 0, 1.25)
    col = ramp(I, [(0.0, (0.050, 0.020, 0.013)), (0.10, (0.20, 0.080, 0.036)), (0.30, (0.52, 0.225, 0.082)),
                   (0.60, (0.88, 0.48, 0.18)), (0.90, (1.0, 0.72, 0.35)), (1.25, (1.0, 0.88, 0.62))])
    terr = col * (I * 0.42)[None] + np.array([0.0080, 0.0050, 0.0055], F32)[:, None, None] * (amb * fall)[None]
    # the crest of anything that stands in front of something much farther away catches a rim of ionised gas
    k = 5
    upd = np.roll(dist, k, axis=0)
    upd[:k] = dist[:k]
    upm = np.roll(m, k, axis=0) > 0.5
    jump = np.where(m > 0.5, np.clip((np.where(upm, upd, 90.0) - dist) / np.maximum(dist, 0.5) - 0.05, 0, 0.8), 0)
    seg = 0.25 + 0.75 * smoothstep(-0.6, 0.9, fnoise((H, W), 2.0, seed + 60, fmin=1 / 260, fmax=1 / 30))
    lining = blur(jump.astype(F32), 2.2) * seg * fall
    terr = terr + ramp(np.clip(lining * 2.0, 0, 1.4), [(0.0, (0.60, 0.32, 0.10)), (0.5, (1.0, 0.66, 0.28)), (0.9, (1.0, 0.86, 0.56)),
                                                      (1.4, (1.0, 0.97, 0.84))]) * (lining * 1.05)[None]
    # distance haze: far ridges swim in the blue glow
    f = np.exp(-np.maximum(dist - 4.0, 0) / 15.0)
    hz = np.array([0.56, 0.235, 0.080], F32)[:, None, None] * (0.150 * (0.6 + 0.8 * blur(L, 30)))[None]
    terr = terr * f[None] + hz * ((1 - f) * fall)[None]
    img = G * (1 - m)[None] + terr * m[None]
    # evaporating gas just above the crests
    out_d = np.maximum(sdf(m > 0.5), 0)
    img = img + np.array([0.66, 0.70, 0.78], F32)[:, None, None] * (0.085 * np.exp(-out_d / 40.0) * (1 - m) * blur(L, 8))[None]
    T0.lap("compose")
    dens = np.clip(0.75 - 0.35 * smoothstep(0.30, 0.62, v) + 0.2 * fnoise((H, W), 2.6, seed + 50, fmin=1 / 1500, fmax=1 / 300), 0.15, 1.0)
    bright = [(0.50, 0.105, 24.0, (1.0, 0.92, 0.78)), (0.10, 0.16, 6.0, (0.8, 0.88, 1.0)), (0.86, 0.09, 5.0, None), (0.27, 0.07, 3.8, None),
              (0.72, 0.20, 3.3, None), (0.05, 0.30, 3.0, None), (0.94, 0.28, 3.0, (0.85, 0.9, 1.0))]
    stars = starfield(seed, 1 - m, n=60000, gain=2.0, bright=bright, density=dens, fade=(0.55, 0.9, 0.5), spike_thr=16.0, spike_len=0.8, fg=0.0)
    T0.lap("stars")
    lin = img + stars
    lin = base.bloom(lin, strength=0.065, sigmas=(5, 16, 50), weights=(0.45, 0.3, 0.25))
    enc = finish(lin, sid, target=0.135, sat=1.05, desat=0.12, cap=(0.43, 0.66, 0.50), quiet=quiet)
    T0.lap("finish")
    return enc


if __name__ == "__main__":
    a = [x for x in sys.argv[1:] if not x.startswith('--')]
    render(a[0] if a else "s018", fresh='--fresh' in sys.argv)
