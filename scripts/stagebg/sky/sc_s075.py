"""s075 RED STORM AURORA, director's version (2026-12-10).

A great geomagnetic storm seen from far south of the oval: the green band sits low on the horizon and what fills
the sky is the tall red (630 nm oxygen) rays above it, with violet sunlit tops. Same curtain model as the other
aurora scenes with the high-altitude red turned far up; frosted moorland with pools below (see sc_s045).

    python scripts/stagebg/render.py s075
"""
import os
import sys
import time

import numpy as np
from scipy import ndimage as ndi

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import photoscape as ps

F32 = np.float32
W, H = ps.W, ps.H


def ground_noise(tex, X, Y, foot, scales, beta=0.62):
    """fractal noise on the ground plane: one tileable texture sampled at several scales (metres per tile);
    octaves finer than the pixel footprint fade out, so nothing shimmers near the horizon."""
    n = tex.shape[0]
    out = np.zeros(X.shape, F32)
    wsum = 0.0
    for k, tile in enumerate(scales):
        px = tile / n                                   # metres per texel at this scale
        vis = 1 - ps.smoothstep(0.35, 1.6, foot / (px * 6.0))
        a = beta ** k
        c = [((Y / px) + 37.0 * k) % n, ((X / px) + 91.0 * k) % n]
        out += a * vis * ndi.map_coordinates(tex, c, order=1, mode='wrap')
        wsum += a
    return out / wsum


def render(sid="s075", seed=75):
    t0 = time.time()
    cam = ps.Cam(horizon=0.635, vfov=80.0)
    yh = int(round(cam.yh))
    ends = lambda t: ps.smoothstep(0.0, 0.10, t) * (1 - ps.smoothstep(0.92, 1.0, t))
    specs = [
        dict(pts=[(-1200, 760), (-620, 600), (-240, 540), (60, 520), (380, 560), (760, 640), (1300, 820)], seed=1,
             bright=0.34, hs=(10, 22), tail=(0.30, 120.0), pink=0.20, red=1.30, violet=0.22, ray=(2.0, 22.0),
             depth=0.72, soft=(2.4, 3.4)),
        dict(pts=[(-1300, 1050), (-500, 900), (100, 860), (700, 930), (1400, 1100)], seed=2, bright=0.26, hs=(9, 16),
             tail=(0.22, 90.0), pink=0.10, red=1.00, violet=0.10, ray=(2.0, 18.0), depth=0.6, soft=(2.4, 3.8)),
        dict(pts=[(-900, 420), (-420, 350), (-80, 318), (240, 330), (560, 380), (1000, 470)], seed=3, bright=0.10,
             hs=(10, 20), tail=(0.35, 140.0), pink=0.0, red=2.60, violet=0.50, ray=(2.5, 26.0), depth=0.8, soft=(3.0, 5.0)),
    ]
    au = np.zeros((H, W, 3), F32)
    for sp in specs:
        lay = ps.curtain(cam, sp['pts'], seed=seed * 10 + sp['seed'], bright=sp['bright'], hs=sp['hs'], tail=sp['tail'],
                         dip=12, wiggle=((55, 8.0), (14, 1.2), (3.5, 0.3)), ray=sp['ray'], ray_depth=sp['depth'],
                         pink=sp['pink'], red=sp['red'], violet=sp['violet'], hi_scale=170.0, env=ends, quiet=True)
        au += ps.colorize(lay, soft=sp['soft'], glow=(28, 0.32), crown_soft=(14.0, 9.0))
        print('curtain', sp['seed'], '%.0fs' % (time.time() - t0), flush=True)
    au *= 0.58
    BASE = 2.3
    lin = ps.sky_gradient(cam) * BASE
    st = ps.stars(seed + 5, n=7000, ymax=yh, slope=1.35, fmin=0.004, fmax=2.2,
                  bright=[(0.84, 0.07, 2.2), (0.12, 0.26, 1.4), (0.58, 0.04, 1.1)]) * BASE
    lin = lin + au + st * (1.0 / (1.0 + 2.0 * ps.luma(au)[..., None]))
    e = cam.elev_rows()
    lin += (np.exp(-np.clip(e, 0, None) / 0.16)[:, None, None] * np.array([0.008, 0.012, 0.008], F32)) * BASE

    # low far hills: a soft dark skyline with a little haze
    xs = np.arange(W)
    prof = 34 + 26 * ps.fnoise1(W, seed + 30, beta=2.8, lmin=160, lmax=2400) + 4 * ps.fnoise1(W, seed + 31, beta=2.2, lmin=20, lmax=200)
    yy, xx = np.mgrid[0:H, 0:W].astype(F32)
    hill = ps.smoothstep(-1.5, 1.5, yy - (yh - np.maximum(prof, 5))[None, :])
    hill_col = np.array([0.0090, 0.0060, 0.0080], F32) * BASE
    lin = lin * (1 - hill[..., None]) + hill_col * hill[..., None]

    # mirror first (the ponds show it), then lay the tundra over everything that is not pond
    mirror = ps.water_reflect(lin, yh, fade=(0.50, 0.05), seed=seed + 40, streaks=0.18)
    rx = (xx - W / 2.0) / cam.F
    ry = (H / 2.0 - yy) / cam.F
    dxw, dyw, dzw = rx, cam.cp - ry * cam.sp, cam.sp + ry * cam.cp
    hc = 2.4                                            # camera height (m)
    below = dzw < -1e-4
    t = np.where(below, hc / np.maximum(-dzw, 1e-4), 1e6)
    X, Y = t * dxw, t * dyw                             # metres on the ground plane
    nrm = np.sqrt(dxw * dxw + dyw * dyw + dzw * dzw)
    foot = t * nrm / cam.F / np.maximum(-dzw / nrm, 0.02)      # radial footprint of one pixel (m)
    tex = ps.fnoise2((2048, 2048), seed + 50, beta=2.2, lmin=4, lmax=700)
    tex2 = ps.fnoise2((2048, 2048), seed + 51, beta=2.6, lmin=8, lmax=900)
    big = ground_noise(tex2, X, Y, foot, scales=(900.0, 260.0, 80.0))                      # ponds and snowfields
    mid = ground_noise(tex, X, Y, foot, scales=(140.0, 42.0, 13.0, 4.0, 1.3))             # drifts and tussocks
    fine = ground_noise(tex, X + 500.0, Y + 300.0, foot, scales=(3.0, 0.9, 0.3))          # stems at your feet
    pond = ps.smoothstep(0.66, 0.84, big + 0.16 * mid) * below
    snow = ps.smoothstep(-0.25, 0.45, 0.55 * big + 0.75 * mid - 0.15)                      # snow cover fraction
    alb = 0.10 + 0.62 * snow + 0.07 * mid + 0.05 * fine * (1 - snow)
    # light on the ground = what the sky sends down: mostly the aurora's green, a little pink
    sky_light = np.array([0.074, 0.040, 0.046], F32) * BASE
    dist_fade = np.exp(-t / 2600.0)[..., None]
    ground = alb[..., None] * sky_light * (0.35 + 0.65 * dist_fade) + hill_col * (1 - dist_fade) * 0.9
    k = np.clip((yy - yh) / (H - yh), 0, 1)
    near_dim = (1.0 - 0.88 * ps.smoothstep(0.10, 0.85, k))[..., None]                      # the near field stays dark
    ground *= near_dim
    mirror = mirror * (0.45 + 0.55 * near_dim)
    low = lin * (1 - below[..., None]) + (mirror * pond[..., None] + ground * (1 - pond[..., None])) * below[..., None]
    lin = np.where(below[..., None], low, lin)
    # thin ground mist along the far edge
    rows = np.arange(H)[:, None]
    mist = np.exp(-((rows - (yh + 2)) / 8.0) ** 2) * (0.6 + 0.4 * ps.fnoise2((1, W), seed + 8, beta=2.0, lmin=20, lmax=600)[0][None, :])
    lin = lin + mist[..., None] * np.array([0.012, 0.010, 0.010], F32) * BASE
    out_path = os.path.join(ps.OUT, sid + '.png')
    ps.finish(lin, out_path, exposure=1.0, white_mix=0.34, sat=1.14, vignette=0.24, grain=0.010, seed=seed,
              band=(0.45, 0.65, 0.24))
    print('wrote', out_path, '%.0fs' % (time.time() - t0), flush=True)
    return out_path


if __name__ == "__main__":
    render(sys.argv[1] if len(sys.argv) > 1 else "s075")
