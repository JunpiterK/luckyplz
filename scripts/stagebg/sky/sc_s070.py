"""s070 NOCTILUCENT CLOUDS, director's version (2026-12-10).

Night-shining clouds are a paper-thin ice sheet 83 km up, still sunlit long after the ground is dark. The sheet is
built as a flat texture in its own plane (patches, long bands, short ripples across them) and then looked at through
the camera, so the ripples crowd together toward the horizon the way they do in photographs - no drawn stripes.

    python scripts/stagebg/render.py s070
"""
import math
import os
import sys

import numpy as np
from scipy import ndimage as ndi

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import photoscape as ps

F32 = np.float32
W, H = ps.W, ps.H
RE, HN = 6371.0, 83.0


def sheet_texture(seed, n=3072):
    big = ps.fnoise2((n, n), seed + 1, beta=2.8, lmin=160, lmax=2400)
    patch = ps.smoothstep(-0.05, 1.45, big)
    bands = ps.fnoise2((n, n), seed + 2, beta=2.1, lmin=6, lmax=700, aniso=(1.0, 4.5))
    fibre = ps.fnoise2((n, n), seed + 3, beta=1.6, lmin=3, lmax=160, aniso=(1.0, 6.0))
    rip = ps.fnoise2((n, n), seed + 4, beta=0.4, lmin=13, lmax=30, aniso=(6.0, 1.0))
    rip2 = ps.fnoise2((n, n), seed + 5, beta=0.4, lmin=22, lmax=52, aniso=(5.0, 1.0))
    rpatch = ps.smoothstep(-0.1, 1.1, ps.fnoise2((n, n), seed + 6, beta=2.6, lmin=120, lmax=1200))
    rpatch2 = ps.smoothstep(0.0, 1.2, ps.fnoise2((n, n), seed + 7, beta=2.6, lmin=160, lmax=1400))
    t = patch * np.exp(0.62 * bands + 0.24 * fibre) * (1 + 0.75 * rip * rpatch + 0.55 * rip2 * rpatch2)
    t = np.clip(t, 0, None)
    return (t / t.mean()).astype(F32)


def render(sid="s070", seed=70):
    cam = ps.Cam(horizon=0.60, vfov=80.0)
    yh = cam.yh
    yy, xx = np.mgrid[0:H, 0:W].astype(F32)
    rx = (xx - W / 2.0) / cam.F
    ry = (H / 2.0 - yy) / cam.F
    dxw, dyw, dzw = rx, cam.cp - ry * cam.sp, cam.sp + ry * cam.cp
    nrm = np.sqrt(dxw * dxw + dyw * dyw + dzw * dzw)
    se = dzw / nrm                                           # sin(elevation)
    e = np.arcsin(np.clip(se, -1, 1))
    up = se > 0.002
    sec = np.where(up, se, 0.002)
    t = -RE * sec + np.sqrt((RE * sec) ** 2 + 2 * RE * HN + HN * HN)      # slant range to the sheet (km)
    X = t * dxw / nrm
    Y = t * dyw / nrm
    # the sheet's own axes are turned so the bands run obliquely across the view
    phi = math.radians(24.0)
    U = X * math.cos(phi) + Y * math.sin(phi)
    V = -X * math.sin(phi) + Y * math.cos(phi)
    n = 3072
    kpp = 0.40                                               # km per texture pixel
    tu = (U / kpp + n * 0.50) % n
    tv = (V / kpp + n * 0.15) % n
    tex = sheet_texture(seed, n)
    sig = [0.0, 1.5, 4.0, 10.0, 26.0]
    levels = [tex] + [ndi.gaussian_filter(tex, s, mode='wrap') for s in sig[1:]]
    fp = np.abs(np.gradient(V, axis=0)) / kpp + np.abs(np.gradient(U, axis=1)) / kpp     # texture px per screen px
    want = np.clip(0.45 * fp, 0, sig[-1] - 1e-3)
    out = np.zeros((H, W), F32)
    for i in range(len(sig) - 1):
        a, b = sig[i], sig[i + 1]
        m = (want >= a) & (want < b) & up
        if not m.any():
            continue
        f = ((want[m] - a) / (b - a)).astype(F32)
        c = [tv[m], tu[m]]
        out[m] = (ndi.map_coordinates(levels[i], c, order=1, mode='wrap') * (1 - f)
                  + ndi.map_coordinates(levels[i + 1], c, order=1, mode='wrap') * f)
    vis = ps.smoothstep(0.006, 0.055, e) * (1 - 0.97 * ps.smoothstep(0.20, 0.52, e))
    nlc = out * vis * up
    # twilight sky
    xs = 0.40 * W
    az = np.exp(-((xx - xs) / (0.80 * W)) ** 2)
    ee = np.clip(e, 0, None)
    sky = (np.array([0.0035, 0.0075, 0.0220], F32)[None, None, :]
           + np.array([0.0100, 0.0300, 0.0700], F32)[None, None, :] * np.exp(-ee / 0.50)[..., None]
           + np.array([0.0200, 0.0520, 0.0700], F32)[None, None, :] * (np.exp(-ee / 0.16) * (0.55 + 0.45 * az))[..., None]
           + np.array([0.4200, 0.2000, 0.0500], F32)[None, None, :] * (np.exp(-ee / 0.050) * (0.30 + 0.70 * az))[..., None]
           + np.array([0.5200, 0.1500, 0.0200], F32)[None, None, :] * (np.exp(-ee / 0.020) * az ** 2)[..., None])
    lin = sky.astype(F32)
    st = ps.stars(seed + 20, n=2600, ymax=int(0.42 * H), fmax=0.5, bright=[(0.78, 0.07, 0.8), (0.16, 0.15, 0.5)])
    lin += st * (0.55 * (1 - ps.smoothstep(0.20, 0.42, yy / H)))[..., None]
    col = np.array([0.26, 0.62, 1.00], F32)
    lin += col[None, None, :] * (0.165 * nlc)[..., None] + (0.010 * nlc ** 2)[..., None]
    # far shore: low hills and a conifer edge, black against the glow
    hill = 26 + 16 * ps.fnoise1(W, seed + 30, beta=2.6, lmin=60, lmax=1400) + 5 * ps.fnoise1(W, seed + 31, beta=2.0, lmin=8, lmax=90)
    trees = ps.tree_line(W, seed + 32, base=0.0, height=34.0, density=0.9)
    sky_line = yh - np.maximum(hill, 6)[None, :] - trees[None, :] * ps.smoothstep(-0.4, 0.5, ps.fnoise1(W, seed + 33, beta=2.4, lmin=120, lmax=1600))[None, :]
    land = ps.smoothstep(-1.0, 1.0, yy - sky_line)
    lin = lin * (1 - land[..., None]) + np.array([0.0030, 0.0040, 0.0060], F32)[None, None, :] * land[..., None]
    lin = ps.water_reflect(lin, yh + 4, fade=(0.30, 0.01), seed=seed + 40, streaks=0.20)
    out_path = os.path.join(ps.OUT, sid + '.png')
    ps.finish(lin, out_path, exposure=1.0, white_mix=0.45, sat=1.14, vignette=0.22, grain=0.009, seed=seed,
              band=(0.45, 0.65, 0.24))
    return out_path


if __name__ == "__main__":
    print(render(sys.argv[1] if len(sys.argv) > 1 else "s070"))
