# -*- coding: utf-8 -*-
"""s020 MOONRISE OVER CLOUDS, director's pass (2026-12-10) with photoscape.

    python sc_s020.py [out.png] [--fresh]

A full moon just risen at blue hour above a sea of cloud seen from a summit. The first version had a small
flat disc and a blurred grey floor. Here:
  * the Moon is a textured disc: maria laid out as on the real near side, ray craters, fine highland mottling,
    reddened to gold by the thick air near the horizon, with a soft halo;
  * the cloud sea is a billowed height field seen in perspective, back-lit: tops catch the moonlight, the slopes
    facing us stay blue-grey, crests are silver-lined, and puffs shadow one another;
  * dusk sky: deep blue above, a thin peach band at the horizon.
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

# near-side maria in orthographic disc coordinates (u east = right, v north = up, unit disc): centre, radii, tilt
MARIA = [
    (-0.23, 0.545, 0.30, 0.26, 0.0),     # Imbrium
    (0.26, 0.47, 0.19, 0.20, 0.0),       # Serenitatis
    (0.50, 0.15, 0.22, 0.20, 0.5),       # Tranquillitatis
    (0.82, 0.29, 0.085, 0.14, 0.0),      # Crisium
    (0.76, -0.13, 0.12, 0.21, 0.15),     # Fecunditatis
    (0.55, -0.27, 0.095, 0.10, 0.0),     # Nectaris
    (-0.26, -0.36, 0.20, 0.17, 0.3),     # Nubium
    (-0.575, -0.41, 0.10, 0.12, 0.0),    # Humorum
    (-0.62, 0.18, 0.21, 0.44, 0.12),     # Oceanus Procellarum
    (-0.02, 0.83, 0.42, 0.055, 0.0),     # Frigoris
    (-0.48, 0.10, 0.14, 0.12, 0.0),      # Insularum
    (-0.39, -0.17, 0.12, 0.11, 0.0),     # Cognitum
    (0.07, 0.23, 0.07, 0.06, 0.0),       # Vaporum
]
RAYS = [  # u, v, core radius, core gain, ray length, ray gain
    (-0.14, -0.68, 0.022, 0.55, 0.95, 0.20),    # Tycho
    (-0.337, 0.17, 0.020, 0.40, 0.26, 0.16),    # Copernicus
    (-0.61, 0.14, 0.012, 0.35, 0.14, 0.12),     # Kepler
    (-0.67, 0.40, 0.012, 0.60, 0.10, 0.10),     # Aristarchus
    (0.70, 0.27, 0.010, 0.40, 0.10, 0.10),      # Proclus
    (0.87, -0.15, 0.016, 0.22, 0.00, 0.00),     # Langrenus
]


def moon_disc(R, tilt_deg=38.0, seed=20):
    """(albedo (S,S) about 0..1.3, coverage alpha (S,S)) for a full moon of radius R px, north tilted to the left."""
    S = int(2 * R + 8)
    c = (S - 1) / 2.0
    yy, xx = np.mgrid[0:S, 0:S].astype(F32)
    px, py = (xx - c) / R, -(yy - c) / R
    t = math.radians(tilt_deg)
    u = px * math.cos(t) + py * math.sin(t)          # rotate the sky frame into the lunar frame
    v = -px * math.sin(t) + py * math.cos(t)
    r = np.hypot(px, py)
    # domain warp so the mare shores are ragged, never elliptical
    w1 = ps.fnoise2((S, S), seed + 1, beta=2.6, lmin=R / 30, lmax=R / 1.6)
    w2 = ps.fnoise2((S, S), seed + 2, beta=2.6, lmin=R / 30, lmax=R / 1.6)
    uw, vw = u + 0.045 * w1, v + 0.045 * w2
    m = np.zeros((S, S), F32)
    for (cu, cv, a, b, rot) in MARIA:
        du, dv = uw - cu, vw - cv
        cr, sr = math.cos(rot), math.sin(rot)
        e = np.hypot((du * cr + dv * sr) / a, (-du * sr + dv * cr) / b)
        m = np.maximum(m, 1 - ps.smoothstep(0.80, 1.06, e))
    tone = ps.fnoise2((S, S), seed + 3, beta=2.4, lmin=R / 40, lmax=R / 2.5)
    alb = 1.0 - m * (0.47 + 0.05 * tone)                                   # maria about half as bright
    alb = alb * (1 + 0.075 * ps.fnoise2((S, S), seed + 4, beta=2.2, lmin=2.5, lmax=R / 5) * (1 - 0.5 * m))
    # highland craters: countless small bright-rimmed dots, densest in the south
    rng = np.random.default_rng(seed + 5)
    n = 2600
    cu, cv = rng.uniform(-1, 1, n), rng.uniform(-1, 1, n)
    rad = 0.006 * (1 - rng.uniform(0, 1, n)) ** (-1 / 1.9)
    rad = np.minimum(rad, 0.05)
    crat = np.zeros((S, S), F32)
    for i in range(n):
        if cu[i] ** 2 + cv[i] ** 2 > 0.97:
            continue
        x0, y0 = c + (cu[i] * math.cos(t) - cv[i] * math.sin(t)) * R, c - (cu[i] * math.sin(t) + cv[i] * math.cos(t)) * R
        rr = max(rad[i] * R, 1.2)
        e = int(rr * 2.2) + 2
        ya, yb, xa, xb = max(int(y0) - e, 0), min(int(y0) + e + 1, S), max(int(x0) - e, 0), min(int(x0) + e + 1, S)
        if ya >= yb or xa >= xb:
            continue
        d = np.hypot(yy[ya:yb, xa:xb] - y0, xx[ya:yb, xa:xb] - x0) / rr
        crat[ya:yb, xa:xb] += (0.10 * np.exp(-((d - 1.0) / 0.28) ** 2) - 0.06 * np.exp(-(d / 0.75) ** 2)) * rng.uniform(0.4, 1.0)
    alb = alb + crat * (1 - 0.6 * m)
    # ray craters
    for (cu0, cv0, cr0, cg, rl, rg) in RAYS:
        du, dv = u - cu0, v - cv0
        d = np.hypot(du, dv)
        alb = alb + cg * np.exp(-(d / cr0) ** 2) + 0.5 * cg * np.exp(-(d / (cr0 * 3.2)) ** 2)
        if rl > 0:
            ang = np.arctan2(dv, du)
            k = ps.fnoise1(720, seed + int(1000 * abs(cu0)), beta=0.6, lmin=3, lmax=60)
            streak = np.clip(np.interp((ang + math.pi) / (2 * math.pi) * 720, np.arange(720), k) - 0.35, 0, None)
            alb = alb + rg * streak * np.exp(-d / (rl * 0.45)) * ps.smoothstep(cr0 * 1.5, cr0 * 5, d)
    alb = alb * (1.0 - 0.16 * r ** 5)                                      # the faintest limb darkening
    alpha = 1 - ps.smoothstep(1.0 - 1.4 / R, 1.0 + 0.4 / R, r)
    return np.clip(alb, 0.05, 1.6).astype(F32), alpha.astype(F32)


def cloud_sea(cam, light, fresh):
    """(mask, lit image, ambient image, dist) of the cloud deck: one 4096 map, 106 km on a side."""
    pth = os.path.join(WORK, 's020_clouds.npz')
    kpp, n, d0, seed = 0.026, 4096, 1.0, 201
    if not fresh and os.path.exists(pth):
        z = np.load(pth)
        hk, sh = z['h'], z['s']
    else:
        b = ps.billow((n, n), seed, 6.5 / kpp, octaves=10, gain=0.60, warp=0.32)      # largest billows ~6.5 km
        b = (b / b.max()) ** 1.25
        big = ps.fnoise2((n, n), seed + 7, beta=3.0, lmin=4.0 / kpp, lmax=45.0 / kpp)
        hk = (1.75 * (0.60 + 0.32 * np.tanh(big)) * b).astype(F32)                    # km; towers to ~1.2 km
        sh = ps.cast_shadow(hk, kpp, light, soft=(0.05, 0.03)).astype(F32)
        os.makedirs(WORK, exist_ok=True)
        np.savez(pth, h=hk, s=sh)
    L = np.asarray(light, np.float64)
    L /= np.linalg.norm(L)
    gy, gx = np.gradient(ndi.gaussian_filter(hk, 1.0), kpp)
    inv = 1.0 / np.sqrt(1 + gx * gx + gy * gy)
    nx, ny, nz = -gx * inv, -gy * inv, inv
    lam = np.clip((nx * L[0] + ny * L[1] + nz * L[2] + 0.12) / 1.12, 0, 1)            # wrapped: clouds scatter
    cav = hk - ndi.gaussian_filter(hk, 1.2 / kpp)
    occ = np.clip(1.0 + 0.9 * cav / (np.abs(cav).std() * 2.5 + 1e-9), 0.25, 1.30)
    lit = (lam * (0.12 + 0.88 * sh) * (0.55 + 0.45 * occ)).astype(F32)
    amb = ((0.40 + 0.60 * nz) * occ).astype(F32)
    mask, dist, (li, am) = ps.terrain_view(cam, hk, kpp, -n * kpp / 2, d0, 1.35, 104.0, nd=2600, cam_h=1.55,
                                           attrs=(lit, amb), y_bottom=cam.h)
    return mask, li, am, dist


def render(sid='s020', out=None, fresh=False):
    cam = ps.Cam(horizon=0.582, vfov=44.0)
    mx, my, MR = 0.52 * W, 0.300 * H, 0.137 * W
    el = math.atan((cam.yh - my) / cam.F) * 0.9
    az = math.atan((mx - W / 2) / cam.F)
    light = (math.sin(az) * math.cos(el), math.cos(az) * math.cos(el), math.sin(el))
    # ---- dusk sky
    e = cam.elev_rows()[:, None]
    ed = np.degrees(np.clip(e, -0.2, 1.6))
    zen = np.array([0.0045, 0.0100, 0.0360], F32)
    mid = np.array([0.0170, 0.0310, 0.0780], F32)
    low = np.array([0.0520, 0.0560, 0.0900], F32)
    peach = np.array([0.300, 0.150, 0.080], F32)
    t1 = ps.smoothstep(34.0, 9.0, ed)[..., None]
    t2 = ps.smoothstep(11.0, 2.5, ed)[..., None]
    t3 = np.exp(-np.maximum(ed, 0) / 1.5)[..., None]
    sky = zen * (1 - t1) + mid * t1
    sky = sky * (1 - t2) + low * t2
    sky = sky + peach * t3 * 0.55
    sky = np.broadcast_to(sky, (H, W, 3)).astype(F32).copy()
    xx = (np.arange(W, dtype=F32)[None, :] - mx) / W
    sky = sky * (1.0 + 0.22 * np.exp(-(xx / 0.45) ** 2))[..., None]              # a little brighter under the moon
    st = ps.stars(2020, n=2600, fmin=0.0016, fmax=1.2, psf=0.9, ymax=H * 0.50,
                  bright=[(0.16, 0.085, 1.3), (0.83, 0.16, 0.7), (0.30, 0.215, 0.45), (0.90, 0.36, 0.35)])
    fadeS = ps.smoothstep(4.0, 30.0, ed)[..., None]
    lin = sky + st * fadeS * 2.4
    # ---- the Moon
    alb, alpha = moon_disc(MR, 38.0)
    S = alb.shape[0]
    y0, x0 = int(round(my - S / 2)), int(round(mx - S / 2))
    gold = np.array([1.0, 0.845, 0.585], F32)
    disc = np.zeros((H, W), F32)
    disc[y0:y0 + S, x0:x0 + S] = alpha
    halo = 0.050 * ps.blur(disc, 26) + 0.036 * ps.blur(disc, 90) + 0.018 * ps.blur(disc, 260)
    lin = lin + halo[..., None] * gold * 1.2
    reg = lin[y0:y0 + S, x0:x0 + S]
    lin[y0:y0 + S, x0:x0 + S] = reg * (1 - alpha[..., None]) + (alb[..., None] * gold * 1.42) * alpha[..., None]
    # ---- cloud sea
    mask, lit, amb, dist = cloud_sea(cam, light, fresh)
    glint = np.exp(-(((np.arange(W, dtype=F32)[None, :] - mx) / W) / 0.20) ** 2)      # the bright road under the moon
    moonc = np.array([1.0, 0.86, 0.66], F32)
    ambc = np.array([0.0130, 0.0200, 0.0420], F32)
    cl = lit[..., None] * moonc * (0.115 + 0.30 * glint[..., None]) + amb[..., None] * ambc
    # silver lining: the crest of a puff that stands in front of something much farther away
    up = np.roll(dist, 3, axis=0)
    up[:3] = dist[:3]
    jump = np.where(mask, np.clip((np.where(np.roll(mask, 3, axis=0), up, 400.0) - dist) / np.maximum(dist, 0.1) - 0.04, 0, 0.5), 0)
    lining = ps.blur(jump.astype(F32), 1.6) * (0.5 + 1.2 * glint)
    cl = cl + lining[..., None] * moonc * 0.42
    # distance haze toward the horizon colour
    hz = (low * 0.85 + peach * 0.26)
    f = np.exp(-dist / 60.0)[..., None]
    cl = cl * f + hz * (1 - f) * 0.85
    rows = (np.arange(H, dtype=F32) / H)[:, None, None]
    cl = cl * (1.0 - 0.74 * ps.smoothstep(0.70, 1.0, rows))                             # calm and darker where the blocks land
    m3 = ps.blur(mask.astype(F32), 0.7)[..., None]
    lin = lin * (1 - m3) + cl * m3
    out = out or os.path.join(ps.OUT, sid + '.png')
    ps.finish(lin, out, exposure=1.0, white_mix=0.45, sat=1.04, vignette=0.26, grain=0.009, seed=20, band=(0.45, 0.65, 0.26))
    print('wrote', out, flush=True)
    return out


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    render('s020', args[0] if args else None, '--fresh' in sys.argv)
