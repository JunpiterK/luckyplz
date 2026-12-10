"""s035 ICE FIELD AURORA, director's version (2026-12-10).

Quiet auroral arcs - smooth bows from horizon to horizon, one above another - over sea ice. The ice is a rough
mirror: it shows the arcs smeared, broken by snow drifts and by dark cracks that run off toward the horizon.

    python scripts/stagebg/render.py s035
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
    """fractal noise on the ground plane (see sc_s045): octaves finer than the pixel footprint fade out."""
    n = tex.shape[0]
    out = np.zeros(X.shape, F32)
    wsum = 0.0
    for k, tile in enumerate(scales):
        px = tile / n
        vis = 1 - ps.smoothstep(0.35, 1.6, foot / (px * 6.0))
        a = beta ** k
        c = [((Y / px) + 37.0 * k) % n, ((X / px) + 91.0 * k) % n]
        out += a * vis * ndi.map_coordinates(tex, c, order=1, mode='wrap')
        wsum += a
    return out / wsum


def render(sid="s035", seed=35):
    t0 = time.time()
    cam = ps.Cam(horizon=0.62, vfov=80.0)
    yh = int(round(cam.yh))
    ends = lambda t: ps.smoothstep(0.0, 0.08, t) * (1 - ps.smoothstep(0.92, 1.0, t))
    specs = [
        dict(pts=[(-1100, 520), (-600, 300), (-250, 190), (0, 158), (260, 186), (620, 300), (1100, 540)], seed=1,
             bright=0.50, hs=(9, 20), tail=(0.10, 60.0), violet=0.14, depth=0.42, soft=(2.4, 3.6)),
        dict(pts=[(-1200, 640), (-600, 400), (-200, 300), (60, 280), (330, 310), (700, 430), (1200, 660)], seed=2,
             bright=0.40, hs=(8, 15), tail=(0.06, 40.0), violet=0.05, depth=0.30, soft=(2.4, 4.0)),
        dict(pts=[(-1300, 900), (-600, 640), (-100, 540), (200, 540), (640, 640), (1300, 900)], seed=3,
             bright=0.34, hs=(8, 13), tail=(0.04, 30.0), violet=0.0, depth=0.22, soft=(2.6, 4.4)),
    ]
    au = np.zeros((H, W, 3), F32)
    for sp in specs:
        lay = ps.curtain(cam, sp['pts'], seed=seed * 10 + sp['seed'], bright=sp['bright'], hs=sp['hs'], tail=sp['tail'],
                         dip=12, wiggle=((130, 9.0), (34, 1.6), (6.0, 0.25)), ray=(1.5, 16.0), ray_depth=sp['depth'],
                         pink=0.05, red=0.02, violet=sp['violet'], hi_scale=80.0, env=ends, quiet=True)
        au += ps.colorize(lay, soft=sp['soft'], glow=(32, 0.36))
        print('curtain', sp['seed'], '%.0fs' % (time.time() - t0), flush=True)
    au *= 0.72
    BASE = 2.3
    lin = ps.sky_gradient(cam, zenith=(0.0026, 0.0050, 0.0140), horizon=(0.0060, 0.0125, 0.0200)) * BASE
    st = ps.stars(seed + 5, n=7500, ymax=yh, slope=1.35, fmin=0.004, fmax=2.2,
                  bright=[(0.18, 0.06, 2.4), (0.80, 0.11, 1.5), (0.52, 0.03, 1.1), (0.90, 0.30, 1.0)]) * BASE
    lin = lin + au + st * (1.0 / (1.0 + 2.0 * ps.luma(au)[..., None]))
    e = cam.elev_rows()
    lin += (np.exp(-np.clip(e, 0, None) / 0.15)[:, None, None] * np.array([0.004, 0.012, 0.010], F32)) * BASE

    yy, xx = np.mgrid[0:H, 0:W].astype(F32)
    # far pressure ridge: a low broken line of ice blocks on the horizon
    prof = 5 + 5 * np.clip(ps.fnoise1(W, seed + 30, beta=1.6, lmin=6, lmax=300), -0.8, 3) + 4 * ps.fnoise1(W, seed + 31, beta=2.6, lmin=200, lmax=2400)
    ridge = ps.smoothstep(-1.2, 1.2, yy - (yh - np.maximum(prof, 2))[None, :])
    ridge_col = np.array([0.0080, 0.0170, 0.0190], F32) * BASE
    lin = lin * (1 - ridge[..., None]) + ridge_col * ridge[..., None]

    mirror = ps.water_reflect(lin, yh, fade=(0.50, 0.05), seed=seed + 40, streaks=0.30, smear=(6, 22, 60, 150), ripple=4.0)
    rx = (xx - W / 2.0) / cam.F
    ry = (H / 2.0 - yy) / cam.F
    dxw, dyw, dzw = rx, cam.cp - ry * cam.sp, cam.sp + ry * cam.cp
    hc = 2.0
    below = dzw < -1e-4
    t = np.where(below, hc / np.maximum(-dzw, 1e-4), 1e6)
    X, Y = t * dxw, t * dyw
    nrm = np.sqrt(dxw * dxw + dyw * dyw + dzw * dzw)
    foot = t * nrm / cam.F / np.maximum(-dzw / nrm, 0.02)
    tex = ps.fnoise2((2048, 2048), seed + 50, beta=2.2, lmin=4, lmax=700)
    tex2 = ps.fnoise2((2048, 2048), seed + 51, beta=2.7, lmin=10, lmax=900)
    big = ground_noise(tex2, X, Y, foot, scales=(700.0, 210.0, 60.0))
    mid = ground_noise(tex, X, Y, foot, scales=(90.0, 28.0, 9.0, 3.0, 1.0))
    crk = ground_noise(tex2, X + 3000.0, Y * 0.55 + 1000.0, foot, scales=(420.0, 130.0, 44.0, 14.0))
    crk2 = ground_noise(tex2, X * 0.7 + 900.0, Y + 5000.0, foot, scales=(160.0, 50.0, 16.0, 5.0))
    # cracks: where a smooth noise crosses zero - one wide lead system and a finer net; width follows the footprint
    wpx = np.clip(foot, 0.02, 30.0)
    g1 = np.hypot(*np.gradient(crk)) + 1e-6
    g2 = np.hypot(*np.gradient(crk2)) + 1e-6
    lead = np.exp(-(np.abs(crk) / (g1 * 4.5)) ** 2) * ps.smoothstep(-0.2, 0.5, big) * ps.smoothstep(4.0, 16.0, t)
    net = np.exp(-(np.abs(crk2) / (g2 * 1.8)) ** 2) * 0.30 * ps.smoothstep(8.0, 40.0, t)
    crack = np.clip(lead + net, 0, 1) * np.exp(-t / 900.0)
    snow = ps.smoothstep(0.05, 0.75, 0.6 * big + 0.7 * mid)
    sky_light = np.array([0.026, 0.070, 0.058], F32) * BASE
    dist_fade = np.exp(-t / 3000.0)[..., None]
    drift = (0.50 + 0.10 * mid)[..., None] * sky_light * (0.4 + 0.6 * dist_fade)
    ice = mirror * np.array([0.80, 0.95, 1.05], F32) * (0.80 + 0.10 * mid)[..., None] + np.array([0.0020, 0.0060, 0.0100], F32) * BASE
    surf = ice * (1 - 0.85 * snow[..., None]) + drift * snow[..., None]
    surf = surf * (1 - 0.80 * crack[..., None])
    k = np.clip((yy - yh) / (H - yh), 0, 1)
    surf = surf * (1.0 - 0.86 * ps.smoothstep(0.12, 0.88, k))[..., None]
    lin = np.where(below[..., None], surf, lin)
    rows = np.arange(H)[:, None]
    mist = np.exp(-((rows - (yh + 1)) / 7.0) ** 2) * (0.6 + 0.4 * ps.fnoise2((1, W), seed + 8, beta=2.0, lmin=20, lmax=600)[0][None, :])
    lin = lin + mist[..., None] * np.array([0.006, 0.014, 0.013], F32) * BASE
    out_path = os.path.join(ps.OUT, sid + '.png')
    ps.finish(lin, out_path, exposure=1.0, white_mix=0.50, sat=1.03, vignette=0.24, grain=0.010, seed=seed,
              band=(0.45, 0.65, 0.24))
    print('wrote', out_path, '%.0fs' % (time.time() - t0), flush=True)
    return out_path


if __name__ == "__main__":
    render(sys.argv[1] if len(sys.argv) > 1 else "s035")
