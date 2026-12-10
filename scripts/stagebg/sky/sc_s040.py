# -*- coding: utf-8 -*-
"""s040 MILKY WAY OVER SEA - the band descending from upper left into a calm sea, sea stacks, teal bioluminescent foam.

    python sc_s040.py [out.png] [--fresh]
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
import lib_skyA as L
import skylib as sk
from milkyway import stars_from_density
from milkyway2 import milkyway2

F32 = np.float32
SID = 's040'
W, H = 1200, 2400
YH = int(0.700 * H)
sm = ps.smoothstep


def plate(fresh):
    def build():
        img, T, dens = milkyway2(W, H, seed=41, core=(0.30, 0.52), theta=-62.0, strength=1.55, width=0.115, bend=-0.05,
                                 rift=1.0, hii=1.0, split=0.5)
        x, y, fl, col = stars_from_density(dens, 3_800_000, 43, slope=2.2, fmin=0.03, fmax=3.0)
        fade = np.clip((YH - y) / (0.18 * H) + 0.15, 0.15, 1.0)
        st = sk.render_stars(H, W, x, y, (fl * fade).astype(F32), col, psf=1.0, bright_thresh=2.5, spikes=False,
                             scale=W / 600.0)
        return np.stack([np.moveaxis(img, 0, -1), np.moveaxis(st, 0, -1)]).astype(F32)
    return L.cached('s040_plate', fresh, build)


def stack_profile(xc, wtop, hgt, seed, skew=0.0):
    """silhouette height (px above the base) of one sea stack as a function of column"""
    x = np.arange(W, dtype=F32)
    u = (x - xc) / (0.5 * wtop)
    rng = np.random.default_rng(seed)
    body = np.clip(1.0 - np.abs(u) ** 2.3, 0, 1) ** 0.85          # near-vertical sides, flat-ish top
    # sloping talus at the foot: skirt wider than the top
    skirt = 0.16 * np.clip(1.0 - np.abs(u / 1.7) ** 1.4, 0, 1) ** 1.6
    n1 = ps.fnoise1(W, seed + 1, beta=2.4, lmin=14, lmax=140)
    n2 = ps.fnoise1(W, seed + 2, beta=1.8, lmin=3, lmax=18)
    top = 1.0 + 0.22 * n1 + 0.035 * n2 + 0.10 * np.sin(u * 9.0 + seed) * np.exp(-np.abs(u)) + (skew + 0.35 * rng.normal()) * u
    h = hgt * (body * np.clip(top, 0.6, 1.4) + skirt)
    return np.maximum(h, 0)


def sea_stacks(fresh):
    def build():
        spec = [(0.08, 190, 330, 90, 11, 0.10), (0.80, 120, 210, 38, 12, -0.12), (0.37, 62, 92, 6, 13, 0.0),
                (0.59, 36, 60, 2, 14, 0.0), (0.95, 170, 150, 20, 15, 0.1), (0.22, 44, 58, 4, 16, 0.0),
                (0.69, 54, 84, 12, 17, 0.05)]
        mask = np.zeros((len(spec), H, W), F32)
        yy = np.arange(H, dtype=F32)[:, None]
        for i, (xf, wt, hg, drop, sd, sk_) in enumerate(spec):
            prof = stack_profile(xf * W, wt, hg, sd, sk_)
            base = YH + drop
            top = base - prof[None, :]
            mask[i] = sm(0.0, 1.6, yy - top) * (yy <= base + 3) * np.clip(prof[None, :] / 3.0, 0, 1)
        return mask
    return L.cached('s040_stacks', fresh, build)


def foam(fresh):
    """teal bioluminescent surf: thin broken lines in perspective plus glowing fringes around the stack feet"""
    def build():
        rng = np.random.default_rng(404)
        img = np.zeros((H, W), F32)
        # breaking wave lines on the foreground sea
        k = 0
        y = YH + 250.0
        while y < H - 20:
            step = 55 + 0.20 * (y - YH)
            n = ps.fnoise1(W, 500 + k, beta=1.6, lmin=18, lmax=420)
            seg = sm(0.15, 0.9, n)
            thick = 0.8 + 0.0035 * (y - YH) * (0.6 + 0.4 * rng.random())
            wob = ps.fnoise1(W, 600 + k, beta=2.4, lmin=40, lmax=500) * (1.0 + 0.012 * (y - YH))
            rows = np.arange(H)[:, None]
            prof = np.exp(-((rows - (y + wob[None, :])) / thick) ** 2)
            amp = seg * (0.15 + 0.5 * rng.random()) * (0.30 + 0.70 * np.exp(-(y - YH) / 600.0)) * 0.55
            img = np.maximum(img, (prof * amp[None, :]).astype(F32))
            y += step * rng.uniform(0.75, 1.3)
            k += 1
        # fine glitter inside the foam
        gl = ps.fnoise2((H, W), 7, beta=0.8, lmin=2, lmax=6)
        img = img * (0.55 + 0.45 * np.clip(gl, -1, 2))
        return img.astype(F32)
    return L.cached('s040_foam', fresh, build)


def render(sid=SID, out=None, fresh=False):
    pl = plate(fresh)
    mw, star = pl[0], pl[1]
    lin = np.zeros((H, W, 3), F32)
    rows = np.arange(H, dtype=F32)[:, None]
    # sky: deep blue, teal airglow bands low down, thin warm line on the very horizon
    zen = np.array([0.0022, 0.0042, 0.0105], F32)
    hor = np.array([0.0060, 0.0100, 0.0125], F32)
    t = np.clip((YH - rows) / YH, 0, 1) ** 1.8
    sky = hor[None, None, :] * (1 - t[..., None]) + zen[None, None, :] * t[..., None]
    sky = np.broadcast_to(sky, (H, W, 3)).copy()
    ag = np.exp(-np.clip(YH - rows, 0, None) / (0.075 * H))
    band = 0.55 + 0.45 * ps.fnoise2((1, W), 5, beta=2.2, lmin=60, lmax=900)[0][None, :]
    sky += (ag * band)[..., None] * np.array([0.006, 0.026, 0.020], F32)
    sky += (np.exp(-np.clip(YH - rows, 0, None) / (0.012 * H)))[..., None] * np.array([0.020, 0.010, 0.004], F32)
    # extinction toward the horizon (the band dims and reddens where it meets the sea)
    ext = (0.25 + 0.75 * sm(YH - 0.22 * H, YH - 0.03 * H, rows))
    ext = 1.0 - (1.0 - ext) * 1.0
    ext = np.clip(1.0 - 0.7 * np.exp(-np.clip(YH - rows, 0, None) / (0.06 * H)), 0.2, 1.0)
    red = np.stack([ext ** 0.6, ext, ext ** 1.5], -1)
    lin = (sky + mw * red * 1.0 + star * ext[..., None] ** 0.6) * 2.0
    # stars above the band: a few bright ones with halos
    br = ps.stars(40, n=2500, ymax=YH, slope=1.4, fmin=0.004, fmax=2.0,
                  bright=[(0.78, 0.09, 2.4), (0.12, 0.27, 1.5), (0.56, 0.14, 1.2), (0.92, 0.45, 1.0)]) * 2.0
    lin += br
    # sea stacks
    stk = sea_stacks(fresh)
    stack_col = np.array([0.0018, 0.0024, 0.0040], F32) * 2.0
    for i in range(stk.shape[0]):
        m = stk[i]
        hz = 0.0 if i in (0, 1) else 0.4
        # lit from the sky: faint cool rim on the upper edges
        rim = np.clip(m - ndi.shift(m, (4, 0), order=1, mode='nearest'), 0, 1)
        col = stack_col[None, None, :] * (1 - hz) + sky[YH - 4, 0][None, None, :] * hz * 0.9
        # rock texture: horizontal strata + vertical gullies, brighter near the top where the Milky Way light reaches
        ys_, xs_ = np.where(m > 0.5)
        if ys_.size:
            ytop, ybot = ys_.min(), ys_.max()
            hh_ = (ybot - ytop) + 1.0
        else:
            ytop, hh_ = 0, 1.0
        v = np.clip((ybot - rows) / hh_, 0, 1) if ys_.size else rows * 0
        tex = ps.fnoise2((H, W), 400 + i, beta=2.4, lmin=3, lmax=120, aniso=(0.6, 1.8))
        gul = ps.fnoise2((H, W), 420 + i, beta=2.0, lmin=3, lmax=60, aniso=(4.0, 0.5))
        shade = np.clip(1.0 + 0.32 * tex + 0.20 * gul, 0.3, 2.0) * (0.45 + 1.4 * v ** 1.4)
        colt = col * shade[..., None] + np.array([0.0020, 0.0030, 0.0046], F32)[None, None, :] * (0.4 + 2.0 * v ** 2)[..., None] * (1 - hz)
        lin = lin * (1 - m[..., None]) + colt * m[..., None]
        lin += (rim * 0.12)[..., None] * np.array([0.55, 0.75, 1.0], F32) * 0.02
    # sea: reflection of what is above the horizon (before foam), streaky and dim
    lin = ps.water_reflect(lin, YH, fade=(0.34, 0.03), seed=44, streaks=0.34, smear=(3, 12, 32, 90))
    # swell glints: darker water, faint long ripples catching the sky
    sea = np.arange(H)[:, None] > YH
    rip = ps.fnoise2((H, W), 9, beta=2.0, lmin=4, lmax=400, aniso=(1.0, 14.0))
    lin = np.where(sea[..., None], lin * (1 + 0.20 * rip[..., None] * sm(YH, YH + 300, rows)[..., None]), lin)
    # bioluminescent foam
    fm = foam(fresh)
    tealc = np.array([0.10, 0.62, 0.56], F32)
    lin += (ndi.gaussian_filter(fm, 1.0)[..., None] * tealc * 0.55 + ndi.gaussian_filter(fm, 10.0)[..., None] * tealc * 0.30)
    # surf round the feet of the stacks
    for i in range(stk.shape[0]):
        m = stk[i]
        ys, xs = np.where(m > 0.5)
        if ys.size == 0:
            continue
        xb0, xb1 = xs.min(), xs.max()
        yb = ys.max()
        ex = (np.arange(W)[None, :] - 0.5 * (xb0 + xb1)) / (0.54 * (xb1 - xb0) + 8)
        ey = (rows - (yb + 2)) / (3.0 + 0.025 * (xb1 - xb0))
        e = np.exp(-(ex ** 2 + ey ** 2))
        fl = np.clip(0.2 + 0.9 * ps.fnoise2((H, W), 70 + i, beta=1.2, lmin=2, lmax=40), 0, 2) * e * (rows > YH - 2) * 0.6
        lin += (ndi.gaussian_filter(fl.astype(F32), 0.9)[..., None] * tealc * 0.50 +
                ndi.gaussian_filter(fl.astype(F32), 6.0)[..., None] * tealc * 0.22)
    out = out or os.path.join(ps.OUT, sid + '.png')
    ps.finish(lin, out, exposure=1.0, white_mix=0.45, sat=1.08, vignette=0.24, grain=0.011, band=(0.45, 0.65, 0.26))
    print('wrote', out, flush=True)
    return out


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    render(SID, args[0] if args else None, '--fresh' in sys.argv)
