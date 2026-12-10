"""Desert terrain: asymmetric dune trains (slip faces), rock buttes/mesas with strata and talus skirts."""
import numpy as np
from scipy import ndimage as ndi
from skylib import *
from terrain import *


def dune_height(X, Y, A, lam, seed, shape, res, angle_deg=0.0, meander=0.35, lee=0.70):
    """train of asymmetric dunes: gentle windward slope, steep lee face; crests meander and fork"""
    a = np.deg2rad(angle_deg)
    u = X * np.sin(a) + Y * np.cos(a)
    v = X * np.cos(a) - Y * np.sin(a)
    wv = fnoise(shape, 2.6, seed, fmin=res / (lam * 6), fmax=res / (lam * 0.7))
    wv2 = fnoise(shape, 2.2, seed + 1, fmin=res / (lam * 2.2), fmax=res / (lam * 0.25))
    ph = u / lam + meander * (2.2 * wv + 0.5 * wv2) + 0.35 * np.sin(v / (lam * 3.2))
    p = ph - np.floor(ph)
    up = p / lee
    rise = np.where(p < lee, smoothstep(0, 1, up) ** 1.25, 0)
    fall = np.where(p >= lee, 1 - smoothstep(0, 1, (p - lee) / (1 - lee)) ** 0.8, 0)
    prof = rise + fall
    ampn = np.clip(0.7 + 0.35 * fnoise(shape, 2.4, seed + 2, fmin=res / (lam * 9), fmax=res / (lam * 1.5)), 0.25, 1.4)
    return (A * ampn * prof).astype(F32)


def butte_field(X, Y, buttes, seed, shape, res):
    """buttes: (x, y, rx, ry, height, rot_deg, top_rough).  steep walls, flat-ish caps, talus skirts, fluted faces"""
    h = np.zeros(shape, F32)
    n1 = fnoise(shape, 2.0, seed, fmin=res / 80.0, fmax=res / 3.0)
    n2 = fnoise(shape, 2.6, seed + 1, fmin=res / 400.0, fmax=res / 20.0)
    flute = fnoise(shape, 1.3, seed + 2, fmin=res / 40.0, fmax=res / 2.5, aniso=(1.0, 0.22))
    for (bx, by, rx, ry, bh, rot, tr) in buttes:
        c, s = np.cos(np.deg2rad(rot)), np.sin(np.deg2rad(rot))
        dx, dy = X - bx, Y - by
        u = (dx * c + dy * s) / rx
        v = (-dx * s + dy * c) / ry
        r = np.sqrt(u * u + v * v)
        edge = r * (1.0 + 0.24 * n1 + 0.10 * flute) + 0.10 * n2
        wall = smoothstep(1.02, 0.90, edge)                   # steep cliff
        inner = smoothstep(0.80, 0.62, edge + 0.06 * n2)
        cap = bh * (0.66 + 0.34 * inner + 0.03 * tr * n2)
        skirt = bh * 0.40 * smoothstep(2.4, 0.95, edge) ** 1.5 * (1 + 0.25 * n2)
        hh = np.maximum(wall * cap, skirt)
        h = np.maximum(h, hh.astype(F32))
    return h


def strata_colour(h, slope, seed, sand, rock_a, rock_b):
    """rock stripes by height, sand where gentle; returns col (ny,nx,3), aux"""
    n = fnoise(h.shape, 2.2, seed, fmin=1 / 200.0, fmax=0.4)
    band = 0.5 + 0.5 * np.sin(h * 1.1 + 2.0 * n)
    band2 = 0.5 + 0.5 * np.sin(h * 0.27 + 0.8 * n)
    rock = rock_a[None, None, :] * (0.55 + 0.9 * band[..., None] * band2[..., None]) + rock_b[None, None, :] * (1 - band[..., None]) * 0.5
    steep = smoothstep(32, 52, slope + 3 * n)
    col = sand[None, None, :] * (1 - steep[..., None]) + rock * steep[..., None]
    col = col * (1 + 0.10 * n[..., None])
    aux = np.zeros(h.shape + (3,), F32)
    aux[..., 0] = 0.88 - 0.1 * steep
    aux[..., 1] = 0.30
    return col.astype(F32), aux


def mesa_field(X, Y, mesas, seed, shape, res):
    """flat-topped mesas with stratified cliffs, ledges and talus skirts.
    mesas: (x, y, rx, ry, height, rot_deg, n_ledges).  No streak noise: the edge wobble is low/mid frequency only."""
    h = np.zeros(shape, F32)
    n1 = fnoise(shape, 2.4, seed, fmin=res / 300.0, fmax=res / 14.0)
    n2 = fnoise(shape, 2.2, seed + 1, fmin=res / 60.0, fmax=res / 3.0)
    gul = fnoise(shape, 1.5, seed + 2, fmin=res / 90.0, fmax=res / 4.0, aniso=(1.0, 0.35))
    for (bx, by, rx, ry, bh, rot, nl) in mesas:
        c, s = np.cos(np.deg2rad(rot)), np.sin(np.deg2rad(rot))
        dx, dy = X - bx, Y - by
        u = (dx * c + dy * s) / rx
        v = (-dx * s + dy * c) / ry
        r = (np.abs(u) ** 3.0 + np.abs(v) ** 3.0) ** (1 / 3.0)          # rounded rectangle footprint
        d = r * (1.0 + 0.16 * n1 + 0.05 * n2)
        wall = smoothstep(1.16, 0.86, d)
        q = wall * nl
        fl = q - np.floor(q)
        hq = (np.floor(q) + smoothstep(0.62, 1.0, fl)) / nl                # terraces: cliff, ledge, cliff, ledge
        cap = 0.74 + 0.26 * hq
        top = bh * hq * (1.0 + 0.012 * n2) * (1.0 + 0.04 * gul * wall * (1 - wall) * 4)
        skirt = bh * 0.38 * smoothstep(2.3, 0.9, d) ** 1.6 * (1 + 0.18 * n2)
        h = np.maximum(h, np.maximum(top, skirt).astype(F32))
    return h
