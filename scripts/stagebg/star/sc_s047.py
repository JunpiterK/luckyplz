"""s047 CASSIOPEIA A, director's version (2026-12-10), built with the nebula toolkit (neb/dirlib).

A 350-year-old supernova remnant is a hollow ball of debris: thousands of thin glowing strings and knots on a
sphere. Here they really are placed on a sphere and projected, so the rim piles up by itself and the middle stays
thin. Colour follows place (oxygen-rich teal, sulphur-rich pink, cream where both mix), a faint blue shock rim runs
outside, and a spray of knots - the jet - escapes to the upper left.

    python scripts/stagebg/render.py s047
"""
import os
import sys

import numpy as np
from scipy import ndimage as ndi

HERE = os.path.dirname(os.path.abspath(__file__))
NEB = os.path.join(os.path.dirname(HERE), 'neb')
if NEB not in sys.path:
    sys.path.insert(0, NEB)
from dirlib import *        # noqa: F401,F403
import dirlib as dl

TEAL = np.array([0.16, 0.95, 0.66], F32)
PINK = np.array([1.00, 0.20, 0.40], F32)
CREAM = np.array([1.00, 0.84, 0.60], F32)
BLUE = np.array([0.36, 0.56, 1.00], F32)
PAL = np.stack([TEAL, PINK, CREAM])


def unit(v):
    return v / np.linalg.norm(v, axis=-1, keepdims=True)


def debris(seed, R, cx, cy, H, W):
    """three colour-weight maps (teal, pink, cream) of strings and knots on a sphere of radius R."""
    rng = np.random.default_rng(seed)
    acc = np.zeros((3, H, W), np.float64)
    U = unit(rng.normal(size=(6, 3)))

    def colour_w(d):
        f = np.stack([d @ U[0] + 0.8 * (d @ U[1]) * (d @ U[2]),
                      d @ U[3] - 0.7 * (d @ U[0]) * (d @ U[4]),
                      0.55 * (d @ U[5]) - 0.25], -1) + rng.normal(scale=0.55, size=d.shape[:-1] + (3,))
        w = np.exp(3.2 * (f - f.max(-1, keepdims=True)))
        return w / w.sum(-1, keepdims=True)

    def bumpy(d):
        return 1.0 + 0.16 * (d @ U[1]) * (d @ U[3]) + 0.055 * np.sin(5.0 * (d @ U[2]) + 1.3) + 0.04 * np.sin(9.0 * (d @ U[4]) + 0.4)

    NC = 64
    cen = unit(rng.normal(size=(NC, 3)) * np.array([1.0, 1.0, 0.38]))       # debris favours a belt near the plane of the sky
    cw = rng.lognormal(sigma=0.9, size=NC)
    cw /= cw.sum()
    crf = 1.0 + rng.normal(scale=0.045, size=NC)                       # each clump sits a little in or out
    px, py, pv, pc = [], [], [], []
    NF = 1700
    ci = rng.choice(NC, size=NF, p=cw)
    for k in range(NF):
        d = unit(cen[ci[k]] + rng.normal(scale=0.20, size=3))
        t = np.cross(d, rng.normal(size=3))
        t /= np.linalg.norm(t)
        L = min(rng.lognormal(mean=-2.2, sigma=0.7), 0.6)             # length on the sphere (radians)
        n = int(L * R / 1.3) + 4
        step = L / n
        curl = rng.normal(scale=2.5)                                    # how fast the string bends
        rf = (1.0 - 0.17 * rng.beta(1.4, 3.5)) * bumpy(d) * crf[ci[k]]
        b = rng.lognormal(sigma=0.85)
        pts = np.empty((n, 3))
        for j in range(n):
            pts[j] = d
            t = unit(t + curl * step * np.cross(d, t) + rng.normal(scale=0.10, size=3))
            d = unit(d + step * t)
            t = unit(t - (t @ d) * d)
        prof = 0.25 + np.clip(np.convolve(rng.normal(size=n + 8), np.ones(5) / 5, 'same')[4:-4] * 1.6 + 0.5, 0, 3)
        w = colour_w(pts[n // 2][None])[0]
        px.append(cx + R * rf * pts[:, 0] + rng.normal(scale=0.5, size=n))
        py.append(cy + R * rf * pts[:, 1] + rng.normal(scale=0.5, size=n))
        pv.append(b * prof)
        pc.append(np.repeat(w[None], n, 0))
    # loose knots
    NK = 3800
    d = unit(cen[rng.choice(NC, size=NK, p=cw)] + rng.normal(scale=0.30, size=(NK, 3)))
    rf = (1.0 - 0.22 * rng.beta(1.3, 3.0, size=NK)) * bumpy(d)
    px.append(cx + R * rf * d[:, 0])
    py.append(cy + R * rf * d[:, 1])
    pv.append(1.6 * rng.lognormal(sigma=1.0, size=NK))
    pc.append(colour_w(d))
    # the jet: radial streaks leaving toward the upper left
    NJ = 300
    phi = np.deg2rad(-142.0) + rng.normal(scale=0.13, size=NJ)
    rho0 = R * (0.98 + 0.85 * rng.beta(1.2, 2.4, size=NJ))
    for k in range(NJ):
        n = int(rng.uniform(6, 26))
        rho = rho0[k] + np.arange(n) * 1.3
        fall = np.exp(-(rho0[k] / R - 1.0) / 0.42)
        px.append(cx + rho * np.cos(phi[k]) + rng.normal(scale=0.5, size=n))
        py.append(cy + rho * np.sin(phi[k]) + rng.normal(scale=0.5, size=n))
        pv.append(0.9 * rng.lognormal(sigma=0.8) * fall * np.linspace(1.0, 0.3, n))
        m = rng.uniform(0.0, 0.5)
        pc.append(np.repeat(np.array([[0.10, 0.90 - m, m]]), n, 0))
    px, py, pv, pc = np.concatenate(px), np.concatenate(py), np.concatenate(pv), np.concatenate(pc)
    ix, iy = np.round(px).astype(int), np.round(py).astype(int)
    ok = (ix >= 0) & (ix < W) & (iy >= 0) & (iy < H)
    for c in range(3):
        np.add.at(acc[c], (iy[ok], ix[ok]), pv[ok] * pc[ok, c])
    return acc.astype(F32)


def render(sid="s047", seed=47, quiet=False):
    T0 = Timer()
    H, W = HH, WH
    xx, yy = dl.grid()
    v = yy / H
    cx, cy, R = 0.50 * W, 0.262 * H, 318.0
    rr = np.hypot(xx - cx, yy - cy)
    ang = np.arctan2(yy - cy, xx - cx)
    lo1 = fnoise((H, W), 2.8, seed + 1, fmin=1 / 1500, fmax=1 / 260)
    lo2 = fnoise((H, W), 2.6, seed + 2, fmin=1 / 420, fmax=1 / 60)
    acc = debris(seed, R, cx, cy, H, W)
    T0.lap("debris")
    tur = dl.lognormal(seed + 5, sigma=0.55, warp=8.0, bands=((2.6, 1 / 500, 1 / 60, 1.0), (2.2, 1 / 90, 1 / 10, 0.4)))
    light = np.zeros((3, H, W), F32)
    for c in range(3):
        a = acc[c]
        fine = ndi.gaussian_filter(a, 1.5)
        soft = ndi.gaussian_filter(a, 5.0)
        halo = ndi.gaussian_filter(a, 20.0)
        m = (0.48 * fine + 0.34 * soft + 0.24 * halo) * tur
        light += PAL[c][:, None, None] * m[None]
    core = ndi.gaussian_filter(acc.sum(0), 1.3) * tur
    light += (0.080 * np.clip(core - 3.0, 0, None))[None] * np.array([1.0, 1.0, 0.95], F32)[:, None, None]
    # thin shell of hot gas seen through: a faint dusky fill, brighter toward the rim
    f = np.clip(rr / (R * 1.02), 0, 0.999)
    fill = (1.0 / np.sqrt(1.0 - f * f) - 0.0) * (1 - smoothstep(0.93, 1.06, rr / (R * 1.02))) * dl.lognormal(seed + 6, sigma=0.5, warp=8.0)
    light += np.array([0.62, 0.20, 0.46], F32)[:, None, None] * (0.0120 * np.clip(fill, 0, 5))[None]
    # forward shock: a thin, broken blue rim well outside the debris
    wob = 0.030 * lo1 + 0.012 * lo2
    patch = np.clip(dl.lognormal(seed + 7, sigma=0.85, warp=6.0, bands=((2.6, 1 / 380, 1 / 50, 1.0),)) - 0.55, 0, None)
    rim = (0.7 * np.exp(-((rr / (1.20 * R) - 1.0 - wob) / 0.018) ** 2) + 0.45 * np.exp(-((rr / (1.13 * R) - 1.0 + 1.4 * wob) / 0.022) ** 2)
           + 0.30 * np.exp(-((rr / (1.16 * R) - 1.0) / 0.060) ** 2)) * patch
    light += BLUE[:, None, None] * (0.030 * ndi.gaussian_filter(rim, 3.0))[None]
    T0.lap("light")
    # the neighbourhood: a little red hydrogen far off, and dust lanes for depth
    env = np.exp(-(np.maximum(np.hypot(xx - 0.20 * W, yy - 0.50 * H) + 70 * lo1, 0) / 420.0) ** 2) \
        + 0.7 * np.exp(-(np.maximum(np.hypot(xx - 0.92 * W, yy - 0.06 * H) + 70 * lo1, 0) / 300.0) ** 2)
    ha = 0.020 * env * dl.lognormal(seed + 24, sigma=0.62, warp=9.0)
    tau = dl.dust_noise(seed + 30, level=0.70, soft=1.4, tau=1.5, warp=9.0, aniso=(1.0, 2.0), rot=0.6)
    tau = (tau * (0.25 + 0.75 * smoothstep(R * 1.0, R * 1.9, rr))).astype(F32)        # the remnant itself is in front
    img = dl.compose(ha, None, tau, None, extra=light)
    img *= (1 - 0.93 * smoothstep(0.52, 0.70, v))[None]
    T0.lap("compose")
    bright = [(0.09, 0.055, 15.0, (1.0, 0.90, 0.74)), (0.90, 0.34, 4.6, None), (0.83, 0.045, 3.6, (0.80, 0.88, 1.0)),
              (0.12, 0.40, 3.4, (1.0, 0.82, 0.60)), (0.70, 0.52, 3.0, None), (0.30, 0.60, 2.6, None),
              (cx / W + 0.012, cy / H + 0.008, 0.9, (0.75, 0.88, 1.0))]
    dens = np.clip(0.9 + 0.2 * lo1, 0.4, 1.0)
    st = dl.stars(seed, tau, n=90000, gain=0.95, bright=bright, density=dens)
    T0.lap("stars")
    enc = dl.done(img, st, sid, target=0.088, sat=1.04, desat=0.08, quiet=quiet)
    T0.lap("finish")
    return enc


if __name__ == "__main__":
    render(sys.argv[1] if len(sys.argv) > 1 else "s047")
