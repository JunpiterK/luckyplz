# -*- coding: utf-8 -*-
"""s010 MILKY WAY DESERT, director's pass (2026-12-10): the Milky Way plate of s010.py is kept, the Blender
ground (boxy low-polygon buttes on a flat tan floor) is replaced by a photoscape height field.

    python sc_s010.py [out.png] [--fresh]

Night photographs of the Milky Way over a desert show the land almost as a silhouette: flat-topped mesas and
slim spires with fluted cliffs, talus skirts, a pale sand floor that only just catches the light of the sky.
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
WORK = os.path.join(ps.OUT, 'work', 'photoscape')


def sky_plate():
    """(H, W, 3) linear sky of the family's s010 scene (cached by it as plate_1.npz) and its horizon row."""
    import s010 as old
    cam = old.cam_for(1.0)
    pl = old.cached(old.SID, 'plate_1', (), lambda: old.make_plate(cam))
    st = pl['stars']
    st = 0.62 * st + 0.38 * ndi.gaussian_filter(st, (0, 1.1, 1.1))        # the faintest stars as a glow, not as sand
    sky = pl['mw'] + pl['base'] + st
    return np.moveaxis(sky, 0, -1).astype(F32), float(cam.horizon_row), float(cam.f)


BUTTES = [  # x km, distance km, half-width, half-depth, height km, tiers
    (-0.92, 1.55, 0.44, 0.36, 0.30, 2), (0.30, 2.15, 0.21, 0.19, 0.33, 1), (1.18, 1.75, 0.30, 0.26, 0.26, 2),
    (0.74, 1.95, 0.034, 0.034, 0.21, 1), (-0.27, 2.05, 0.028, 0.030, 0.15, 1), (1.62, 1.50, 0.030, 0.030, 0.13, 1),
    (-2.9, 5.6, 1.05, 0.55, 0.26, 2), (2.7, 6.6, 1.25, 0.55, 0.23, 1), (0.2, 8.4, 1.60, 0.55, 0.21, 2), (-1.2, 4.2, 0.20, 0.18, 0.24, 1),
]


def mesas(n, kpp, seed):
    """height map (km): sand with low dunes and hand-placed buttes (flat top, near-vertical fluted wall, talus)."""
    shape = (n, n)
    yy, xx = np.mgrid[0:n, 0:n].astype(F32)
    X = (xx - n / 2) * kpp
    D = yy * kpp
    fl = 0.10 * ps.fnoise2(shape, seed + 1, beta=2.0, lmin=0.03 / kpp, lmax=0.30 / kpp) + 0.035 * ps.fnoise2(shape, seed + 2, beta=1.3, lmin=2, lmax=0.035 / kpp)
    wob = ps.fnoise2(shape, seed + 3, beta=3.0, lmin=0.2 / kpp, lmax=1.5 / kpp)
    hk = np.zeros(shape, F32)
    rock = np.zeros(shape, F32)
    for i, (bx, bd, rx, ry, bh, tiers) in enumerate(BUTTES):
        if i < 6:                                  # the near group stands closer: bolder against the sky
            bx, bd = bx * 0.70, bd * 0.70
        e = np.hypot((X - bx) / rx, (D - bd) / ry) * (1 + fl + 0.10 * wob)
        e = np.where(e < 2.2, e, 2.2)
        talus = 0.42 * bh * (1 - ps.smoothstep(0.64, 1.30, e)) ** 1.7
        wall = ps.smoothstep(0.665, 0.635, e)
        top = bh * (1 + 0.03 * wob)
        z = talus + (top * (0.80 if tiers == 2 else 1.0) - talus) * wall
        if tiers == 2:
            z = z + 0.20 * bh * ps.smoothstep(0.44, 0.41, e)
        hk = np.maximum(hk, z.astype(F32))
        rock = np.maximum(rock, np.clip(ps.smoothstep(1.25, 0.9, e), 0, 1).astype(F32))
    dunes = ps.billow(shape, seed + 7, 0.30 / kpp, octaves=5, gain=0.45, warp=0.35)
    hk = hk + 0.0065 * dunes + 0.0006 * ps.fnoise2(shape, seed + 8, beta=2.0, lmin=2, lmax=12)
    return hk.astype(F32), rock.astype(F32)


def render(sid='s010', out=None, fresh=False):
    sky, yh, F0 = sky_plate()
    cam = ps.Cam(horizon=yh / H, vfov=math.degrees(2 * math.atan((H / 2) / F0)))
    os.makedirs(WORK, exist_ok=True)
    pth = os.path.join(WORK, 's010_ground.npz')
    n, kpp = 3072, 0.0034
    if not fresh and os.path.exists(pth):
        z = np.load(pth)
        hk, rock = z['h'], z['r']
    else:
        hk, rock = mesas(n, kpp, 1010)
        np.savez(pth, h=hk, r=rock)
    # light: the sky itself. A dome term plus a weak warm key from the galactic core (upper left, ahead of us)
    gy, gx = np.gradient(ndi.gaussian_filter(hk, 0.8), kpp)
    inv = 1.0 / np.sqrt(1 + gx * gx + gy * gy)
    nx, ny, nz = -gx * inv, -gy * inv, inv
    L = np.array([-0.35, 0.55, 0.76])
    L /= np.linalg.norm(L)
    lam = np.clip(nx * L[0] + ny * L[1] + nz * L[2], 0, 1)
    cav = hk - ndi.gaussian_filter(hk, 0.05 / kpp)
    occ = np.clip(1.0 + 0.8 * cav / (np.abs(cav).std() * 2.5 + 1e-9), 0.35, 1.2)
    tex = 1 + 0.16 * ps.fnoise2(hk.shape, 77, beta=2.0, lmin=2, lmax=60)
    alb = (0.30 * (1 - rock) + 0.13 * rock) * tex                              # pale sand, darker sandstone
    refl = (alb * ((0.35 + 0.65 * nz) * 0.60 + 0.55 * lam) * occ).astype(F32)
    eye = float(hk[0:10, n // 2 - 10:n // 2 + 10].max()) + 0.0030                # 3 m above the sand we stand on
    mask, dist, (rf, rk) = ps.terrain_view(cam, hk, kpp, -n * kpp / 2, 0.0, 0.012, n * kpp * 0.98, nd=2600,
                                           cam_h=eye, attrs=(refl, rock), y_bottom=cam.h)
    sandc = np.array([1.00, 0.86, 0.66], F32)
    rockc = np.array([1.00, 0.62, 0.42], F32)
    col = sandc * (1 - rk[..., None]) + rockc * rk[..., None]
    skyL = float(ps.luma(sky[int(yh * 0.55):int(yh * 0.95)]).mean())           # what lights the ground
    g = rf[..., None] * col * skyL * 1.15
    # air between us and the far mesas takes on the glow of the horizon
    hz = sky[int(yh) - 26:int(yh) - 6].mean(axis=(0, 1))
    f = np.exp(-dist / 7.5)[..., None]
    g = g * f + hz * (1 - f) * 0.55
    rows = (np.arange(H, dtype=F32) / H)[:, None, None]
    g = g * (1.0 - 0.55 * ps.smoothstep(0.84, 1.0, rows))
    m3 = ps.blur(mask.astype(F32), 0.6)[..., None]
    lin = sky * (1 - m3) + g * m3
    # exposure: aim the finished frame at a mean luma of about 0.12
    small = lin[::4, ::4]
    ex = 1.0
    for _ in range(6):
        x = np.maximum(small * ex, 0)
        Lx = ps.luma(x)[..., None]
        tone = 0.25 * (1 - np.exp(-x)) + 0.75 * np.clip(x * ((1 - np.exp(-Lx)) / np.maximum(Lx, 1e-6)), 0, 1)
        mean = float(ps.luma(ps.srgb(tone)).mean())
        ex *= (0.125 / max(mean, 1e-4)) ** 1.6
    out = out or os.path.join(ps.OUT, sid + '.png')
    ps.finish(lin, out, exposure=ex, white_mix=0.25, sat=1.08, vignette=0.20, grain=0.008, seed=10, band=(0.45, 0.65, 0.34))
    print('exposure %.3f' % ex)
    print('wrote', out, flush=True)
    return out


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    render('s010', args[0] if args else None, '--fresh' in sys.argv)
