# -*- coding: utf-8 -*-
"""craterlib.py - airless cratered ground that survives a close look (director's module, 2026-12-10).

The first lunar ground of this family looked like bubble wrap: craters of one size, evenly spread, each a
black disc. What a real surface has, and what this module builds:

  crater_field()   height map (km): steep power-law size distribution (a few big, thousands small), several
                   generations (old ones softened and overprinted, fresh ones crisp), raised rims, ejecta
                   aprons, flat floors and central peaks on the large ones, regolith roughness everywhere.
  sun_shade()      hard sunlight at a low angle with real cast shadows (long, pointing away from the Sun),
                   Lambert + a little opposition-like flattening, maria / highland albedo, bright fresh craters.
  ground_view()    the surface as seen from orbit: curved limb, craters foreshortened into ellipses toward
                   the horizon (uses sky/photoscape.terrain_view).

See sc_s016.py for a complete use. Import freely; do not edit (copy what you need to change).
"""
import math
import os
import sys

import numpy as np
from scipy import ndimage as ndi

HERE = os.path.dirname(os.path.abspath(__file__))
SKY = os.path.join(os.path.dirname(HERE), 'sky')
if SKY not in sys.path:
    sys.path.insert(0, SKY)
import photoscape as ps

F32 = np.float32


def _profile(r, D, fresh):
    """radial height profile (km) of a crater of diameter D (km) at r = distance / radius. fresh 0..1."""
    hr = 0.036 * D * (0.55 + 0.45 * fresh)                     # rim height
    if D < 15.0:
        depth = 0.20 * D * (0.45 + 0.55 * fresh)               # simple bowl
        inside = hr - (hr + depth) * (1 - np.clip(r, 0, 1) ** 2.3)
    else:
        depth = 1.05 * D ** 0.30 * (0.5 + 0.5 * fresh)         # complex: wide flat floor, terraced wall
        wall = ps.smoothstep(0.62, 1.0, r)
        inside = -depth + (hr + depth) * wall ** 1.6
        inside = inside + 0.25 * depth * np.exp(-(r / 0.13) ** 2)      # central peak
    outside = hr * np.clip(r, 1, None) ** -3.0
    return np.where(r < 1.0, inside, outside)


def crater_field(shape, kpp, seed=1, n_big=2600, d_big=(1.6, 80.0), slope=1.9, n_small=26000, d_small=(0.35, 1.6),
                 gens=4, rough=0.05):
    """returns (height km float32, freshness map 0..1 for albedo). kpp = km per pixel."""
    hh, ww = shape
    rng = np.random.default_rng(seed)
    H = np.zeros(shape, F32)
    fresh_map = np.zeros(shape, F32)
    # gentle pre-existing relief (old basins, highland swells)
    H += 0.45 * ps.fnoise2(shape, seed + 1, beta=3.0, lmin=40, lmax=900) * 0.6

    def diam(n, dmin, dmax):
        u = rng.uniform(0, 1, n)
        return dmin * (1 - u * (1 - (dmin / dmax) ** slope)) ** (-1.0 / slope)

    D = np.concatenate([diam(n_big, *d_big), diam(n_small, *d_small)])
    age = rng.uniform(0, 1, D.size)                 # 0 = oldest
    age = np.clip(age - 0.25 * (D > 20), 0, 1)      # the giants tend to be ancient
    order = np.argsort(age)
    D, age = D[order], age[order]
    cy = rng.uniform(0, hh, D.size)
    cx = rng.uniform(0, ww, D.size)
    bounds = np.linspace(0, D.size, gens + 1).astype(int)
    for g in range(gens):
        fr = (g + 1) / gens
        for i in range(bounds[g], bounds[g + 1]):
            R = D[i] / 2 / kpp                                   # radius in pixels
            ext = int(math.ceil(R * (2.6 if D[i] > 1.6 else 1.9))) + 2
            y0, y1 = int(cy[i]) - ext, int(cy[i]) + ext + 1
            x0, x1 = int(cx[i]) - ext, int(cx[i]) + ext + 1
            ya, yb, xa, xb = max(y0, 0), min(y1, hh), max(x0, 0), min(x1, ww)
            if ya >= yb or xa >= xb:
                continue
            yy, xx = np.mgrid[ya:yb, xa:xb]
            # slightly out-of-round outline
            th = np.arctan2(yy - cy[i], xx - cx[i])
            wob = 1 + 0.05 * np.sin(3 * th + i) + 0.035 * np.sin(5 * th + 2.3 * i)
            r = np.hypot(yy - cy[i], xx - cx[i]) / (R * wob)
            z = _profile(r, D[i], fr).astype(F32)
            patch = H[ya:yb, xa:xb]
            base = float(np.median(patch))
            w = 1 - ps.smoothstep(0.80, 1.05, r)                 # inside: the impact resets the ground
            H[ya:yb, xa:xb] = patch * (1 - w) + (base + z) * w + z * (1 - w)
            if g == gens - 1:
                fresh_map[ya:yb, xa:xb] = np.maximum(fresh_map[ya:yb, xa:xb], np.exp(-(r / 1.9) ** 2) * min(1.0, D[i] / 3.0))
        if g < gens - 1:                                         # erosion between generations: old craters soften
            sig = (2.6, 1.3, 0.6)[min(g, 2)] * (0.0925 / kpp) ** 0.5
            H = ndi.gaussian_filter(H, sig)
            H += rough * 0.35 * ps.fnoise2(shape, seed + 10 + g, beta=2.2, lmin=3, lmax=60)
    H += rough * (0.5 * ps.fnoise2(shape, seed + 20, beta=2.4, lmin=2, lmax=40) + 0.25 * ps.fnoise2(shape, seed + 21, beta=1.6, lmin=2, lmax=8))
    return H.astype(F32), fresh_map


def cast_shadow(hkm, kpp, sun_dir, steps=None):
    """soft-edged shadow mask (1 lit, 0 shadow) for a distant Sun. sun_dir = unit vector toward the Sun in map
    axes (x right, y down the array, z up)."""
    sx, sy, sz = sun_dir
    hl = math.hypot(sx, sy)
    tan_e = sz / max(hl, 1e-6)
    ux, uy = sx / hl, sy / hl
    relief = float(hkm.max() - hkm.min())
    steps = steps or int(min(700, relief / max(tan_e, 1e-3) / kpp * 0.75))
    lit = np.ones(hkm.shape, F32)
    yy, xx = np.mgrid[0:hkm.shape[0], 0:hkm.shape[1]].astype(F32)
    k = 1.0
    while k <= steps:
        hs = ndi.map_coordinates(hkm, [yy + uy * k, xx + ux * k], order=1, mode='nearest')
        lit = np.minimum(lit, np.clip(1.0 - (hs - (hkm + k * kpp * tan_e)) / (0.010 + 0.004 * k * kpp), 0, 1))
        k = k + max(1.0, k * 0.07)                                # geometric stepping: fine near, coarse far
    return lit


def sun_shade(hkm, fresh, kpp, sun_dir, seed=3, albedo=0.115, mare=0.45, earthshine=0.012):
    """reflectance image (1 channel) of the ground under a hard low Sun."""
    gy, gx = np.gradient(hkm, kpp)
    inv = 1.0 / np.sqrt(1 + gx * gx + gy * gy)
    nx, ny, nz = -gx * inv, -gy * inv, inv
    lam = np.clip(nx * sun_dir[0] + ny * sun_dir[1] + nz * sun_dir[2], 0, 1)
    lit = cast_shadow(hkm, kpp, sun_dir)
    shape = hkm.shape
    big = ps.fnoise2(shape, seed, beta=3.0, lmin=120, lmax=1600)
    alb = albedo * (1 - mare * ps.smoothstep(0.1, 0.9, big))          # dark maria patches
    alb = alb * (1 + 0.10 * ps.fnoise2(shape, seed + 1, beta=2.0, lmin=3, lmax=90)) * (1 + 0.55 * fresh)
    # lunar soil is not Lambertian: brightness holds up toward grazing light (Lommel-Seeliger-like flattening)
    refl = alb * (0.65 * lam + 0.35 * np.sqrt(lam)) * lit / max(sun_dir[2], 0.05) * 0.30
    return (refl + alb * earthshine).astype(F32)


def ground_view(cam, hkm, refl, kpp, x0, d0, d_near, d_far, cam_h, radius, nd=2200):
    """(mask, reflectance image) of the surface from altitude cam_h (km) above a body of the given radius."""
    mask, dist, (r,) = ps.terrain_view(cam, hkm, kpp, x0, d0, d_near, d_far, nd=nd, cam_h=cam_h, attrs=(refl,),
                                       radius=radius, y_bottom=cam.h)
    return mask, dist, r
