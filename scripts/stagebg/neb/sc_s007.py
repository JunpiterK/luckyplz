"""s007 ORION NEBULA, director's pass (2026-12-10) on top of scene_orion.py.

The first version read as marbled paper: a strong swirl warp, and a colour ramp that changed hue several times
with brightness, so every ripple became a coloured contour line. Photographs of M42 show something else:
  * gas streaming away from the Trapezium - striations that fan out of the core, not swirls;
  * colour by place, not by level: pale green-white right at the core (oxygen), rose-red hydrogen around it,
    dusky violet at the fringes;
  * a soft, smoky Fish Mouth, no loose crumbs.

    python sc_s007.py [sid]      (default writes out/s007.png)
"""
import os
import sys

import numpy as np
from scipy import ndimage as ndi

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
from base import *          # noqa: F401,F403
import base
from nebulib import *       # noqa: F401,F403
from dustlib import *       # noqa: F401,F403
import scene_orion as so

CX, CY = so.CX, so.CY


def emission(seed):
    """same layout as scene_orion.build_emission (core, wings, bar, ring), new texture: fans, not marble."""
    H, W = HH, WH
    yy, xx = np.mgrid[0:H, 0:W].astype(F32)
    dx, dy = xx - CX, yy - CY
    r = np.hypot(dx, dy)
    core = 1.0 / (1 + (r / 16.0) ** 2) ** 1.15
    inner = np.exp(-(np.hypot(dx / 1.25, dy) / 135.0) ** 1.35)
    halo = np.exp(-(np.hypot(dx / 1.7, dy / 1.0) / 330.0) ** 1.1)
    far = np.exp(-(np.hypot(dx / 2.1, dy / 1.0) / 800.0) ** 1.0)
    wl = so.wing(xx, yy, -1, 360, 95, 38, 520, seed + 1)
    wr = so.wing(xx, yy, +1, 300, 110, 42, 640, seed + 2, y_shift=30)
    wl2 = so.wing(xx, yy, -1, 560, 70, 30, 470, seed + 3, y_shift=-40)
    wr2 = so.wing(xx, yy, +1, 470, 80, 32, 540, seed + 4, y_shift=-30)
    bx, by = dx * np.cos(0.55) + dy * np.sin(0.55), -dx * np.sin(0.55) + dy * np.cos(0.55)
    bar = np.exp(-((by - 150) / 26.0) ** 2) * np.exp(-((bx - 40) / 210.0) ** 2) * smoothstep(-0.2, 0.2, by - 120)
    ring = np.exp(-((np.hypot(dx / 1.3, dy) - 245) / 70.0) ** 2) * (0.6 + 0.4 * np.clip(dy / 200 + 0.5, 0, 1))
    I = 14.0 * core + 2.6 * inner + 0.55 * ring + 0.30 * halo + 0.05 * far + 0.85 * wl + 0.80 * wr + 0.45 * wl2 + 0.40 * wr2 + 0.34 * bar
    I = I * (1 - 0.30 * np.exp(-((r - 95) / 34.0) ** 2))
    # big soft clouds, barely warped
    a = multi((H, W), seed + 20, [(2.7, 1 / 1000, 1 / 120, 1.0), (2.5, 1 / 320, 1 / 40, 0.50), (2.1, 1 / 100, 1 / 12, 0.15)], aniso=(1.0, 1.5), rot=0.1)
    a = warp_by(a, seed + 21, 28, fmin=1 / 900, fmax=1 / 180, amp2=7, fmin2=1 / 140, fmax2=1 / 26)
    # striations fanning out of the Trapezium: noise in polar coordinates, long along the radius
    PR, PT = 1500, 2048
    th = np.arctan2(dy, dx)
    ri = np.clip(r, 0, PR - 1.001)
    ti = (th / (2 * np.pi) % 1.0) * PT
    f1 = ndi.map_coordinates(fnoise((PR, PT), 2.3, seed + 70, fmin=1 / 900, fmax=1 / 28, aniso=(3.2, 1.0)), [ri, ti], order=1, mode="wrap")
    f2 = ndi.map_coordinates(fnoise((PR, PT), 2.0, seed + 71, fmin=1 / 160, fmax=1 / 9, aniso=(6.0, 1.0)), [ri, ti], order=1, mode="wrap")
    vary = 0.25 + 0.75 * smoothstep(70, 420, r)
    I = I * np.exp(0.36 * a * vary + (0.065 * f1 + 0.035 * f2) * vary * smoothstep(40, 150, r))
    # thin bright threads (shock fronts) and dark dust threads, curving with the same flow as the clouds
    n3 = warp_by(fnoise((H, W), 2.2, seed + 72, fmin=1 / 300, fmax=1 / 12, aniso=(1.0, 2.2), rot=0.3), seed + 21, 34, fmin=1 / 900, fmax=1 / 180)
    n4 = warp_by(fnoise((H, W), 2.2, seed + 73, fmin=1 / 260, fmax=1 / 12, aniso=(1.0, 2.0), rot=-0.5), seed + 21, 34, fmin=1 / 900, fmax=1 / 180)
    thr = np.clip(1 - np.abs(n3) / 0.42, 0, 1) ** 2.5
    dth = np.clip(1 - np.abs(n4) / 0.36, 0, 1) ** 2.5
    I = I * (1 + 0.26 * thr * vary) * (1 - 0.20 * dth * vary)
    return I.astype(F32), r


def dust_bay(seed):
    """Fish Mouth: a smoky wedge from the left pointing at the core + the thin lane between core and M43."""
    H, W = HH, WH
    pol = [(-60, 560), (150, 650), (330, 760), (470, 850), (535, 893), (468, 915), (350, 940), (210, 985), (-60, 1090)]
    pts = chaikin(pol, 3, closed=True)
    sd = sdf(poly_mask([(float(x), float(y)) for x, y in pts], H, W, ss=1))
    lane = capsule_sd(H, W, [(520, 800), (640, 815), (780, 800)], [9, 20, 9])
    sd = smin(sd, lane, 30.0)
    return smoke(sd, seed + 30, tau=2.1, feather=(55.0, 150.0), edge=(22.0, 6.0, 1.0), warp_amp=30.0, wisp_tau=0.0, wisp_reach=90.0,
                 dens_amp=0.35, dens_scales=(1 / 500, 1 / 50))


def lower_dust(seed):
    """brown dust thickening toward the bottom: a smooth veil with long filaments, no islands, no crumbs."""
    H, W = HH, WH
    yy = (np.arange(H, dtype=F32)[:, None] / H) * np.ones((1, W), F32)
    lf = fnoise((H, W), 2.8, seed + 40, fmin=1 / 1200, fmax=1 / 200)
    cl = multi((H, W), seed + 42, [(2.7, 1 / 800, 1 / 80, 1.0), (2.3, 1 / 200, 1 / 24, 0.4)], aniso=(1.0, 2.6), rot=0.08)
    rid = smoothstep(-0.9, 1.6, cl)
    return (smoothstep(0.47, 0.80, yy + 0.045 * lf) * (0.30 + 1.0 * rid)).astype(F32)


def render(sid="s007", seed=7, quiet=False):
    T0 = Timer()
    H, W = HH, WH
    yy, xx = np.mgrid[0:H, 0:W].astype(F32)
    I, r = emission(seed)
    Dm = dust_bay(seed)
    rho_l = lower_dust(seed)
    Tm, Tl = Dm["T"], np.exp(-2.6 * rho_l).astype(F32)
    Tdust = Tm * Tl
    M43 = so.m43(seed)
    T0.lap("fields")
    Iobs = I * Tdust
    Q = np.clip(np.log1p(Iobs * 3.2) / np.log1p(3.2 * 16.0), 0, 1.0)
    warm = ramp(Q, [(0.0, (0.07, 0.06, 0.19)), (0.14, (0.30, 0.055, 0.19)), (0.32, (0.70, 0.075, 0.17)), (0.50, (0.94, 0.19, 0.23)),
                    (0.68, (1.0, 0.44, 0.38)), (0.84, (1.0, 0.72, 0.60)), (1.0, (1.0, 0.93, 0.80))])
    teal = ramp(Q, [(0.0, (0.05, 0.10, 0.20)), (0.5, (0.36, 0.56, 0.50)), (0.75, (0.66, 0.86, 0.74)), (1.0, (0.96, 0.98, 0.88))])
    w = (0.78 * np.exp(-(r / 215.0) ** 2))[None]
    col = warm * (1 - w) + teal * w
    img = col * ((Q ** 1.35) * 0.95)[None]
    # blue reflection haze: NGC 1977 at the top, dusty violet fringe around the whole nebula
    top = np.exp(-((yy / H - 0.10) / 0.12) ** 2) * (0.5 + 0.5 * np.clip(fnoise((H, W), 2.8, seed + 60, fmin=1 / 900, fmax=1 / 90), -1.5, 1.5))
    refl = np.array([0.20, 0.32, 0.72], F32)[:, None, None] * (0.050 * top * Tdust)[None]
    ngc = np.exp(-(np.hypot((xx - 560) / 1.3, yy - 200) / 150.0) ** 1.5) * (0.7 + 0.3 * np.clip(fnoise((H, W), 2.6, seed + 61, fmin=1 / 260, fmax=1 / 20), -1.5, 1.5))
    refl = refl + np.array([0.30, 0.46, 0.95], F32)[:, None, None] * (0.075 * ngc)[None]
    img = img + refl
    m43c = ramp(np.clip(M43, 0, 1.2), [(0.0, (0.40, 0.14, 0.34)), (0.4, (0.55, 0.45, 0.85)), (0.8, (0.75, 0.82, 1.0)), (1.2, (1.0, 1.0, 1.0))])
    img = img * (1 - 0.6 * np.clip(M43, 0, 1))[None] + m43c * (0.40 * M43 * Tm)[None]
    # dust: brown, faintly lit from above; warm edge light on the Fish Mouth
    Sl = light_scatter(rho_l, shear=0.05, k=1 / 160.0)
    near = np.exp(-np.maximum(yy - CY, 0) / 900.0)
    brown = ramp(np.clip(Sl * 0.9, 0, 1.2), [(0.0, (0.0, 0.0, 0.0)), (0.2, (0.10, 0.04, 0.03)), (0.6, (0.40, 0.16, 0.08)), (1.0, (0.62, 0.20, 0.09))])
    img = img + brown * (0.11 * near * (1 - Tl) * smoothstep(0.50, 0.60, yy / H))[None]
    Sm = light_scatter(Dm["rho"], shear=-0.1, k=1 / 90.0)
    img = img + np.array([0.55, 0.20, 0.10], F32)[:, None, None] * (0.05 * Sm * np.exp(-r / 500.0))[None]
    T0.lap("colour")
    tz = [(CX - 9, CY - 6, 13.0), (CX + 7, CY - 9, 9.0), (CX + 4, CY + 8, 7.5), (CX - 6, CY + 10, 5.0)]
    bright = [(x / W, y / H, f, (0.80, 0.88, 1.0)) for x, y, f in tz]
    bright += [(0.14, 0.06, 9.0, (0.85, 0.9, 1.0)), (0.88, 0.16, 5.0, None), (0.34, 0.20, 4.0, None), (0.80, 0.52, 3.5, None),
               (0.24, 0.45, 3.0, None), (0.52, 0.083, 6.0, (0.75, 0.85, 1.0)), (0.57, 0.0835, 4.5, (0.75, 0.85, 1.0))]
    dens = np.clip(0.50 + 0.5 * np.exp(-((r / 700.0) ** 2)) + 0.15 * fnoise((H, W), 2.6, seed + 62, fmin=1 / 1500, fmax=1 / 300), 0.2, 1.0)
    stars = starfield(seed, Tdust, n=36000, bright=bright, density=dens, fade=(0.55, 0.92, 0.45),
                      cluster=[(CX, CY, 150, 520, 1.0), (CX + 20, CY - 40, 60, 140, 1.0)], spike_thr=7.0, spike_len=0.6)
    lin = img + stars
    lin = base.bloom(lin, strength=0.08, sigmas=(5, 16, 50), weights=(0.45, 0.3, 0.25))
    enc = finish(lin, sid, target=0.13, sat=1.0, desat=0.0, cap=(0.43, 0.66, 0.50), quiet=quiet)
    T0.lap("finish")
    return enc


if __name__ == "__main__":
    render(sys.argv[1] if len(sys.argv) > 1 else "s007")
