# -*- coding: utf-8 -*-
"""s057 DEEP FIELD - thousands of galaxies of every shape, size and colour on a near-black sky, a few spiked stars."""
import numpy as np
from lib_galA import *

WARM = [(1.0, 0.70, 0.46), (1.0, 0.80, 0.58), (1.0, 0.88, 0.70), (0.95, 0.62, 0.45)]
BLUE = [(0.50, 0.66, 1.0), (0.62, 0.78, 1.0), (0.78, 0.86, 1.0), (0.45, 0.60, 1.0)]


def pick(rng, pal):
    c = np.array(pal[rng.integers(len(pal))], F32)
    return np.clip(c * (1 + 0.08 * rng.standard_normal(3)).astype(F32), 0, 1.2)


def render(sid="s057"):
    rng = np.random.default_rng(5701)
    X, Y = grids()
    lin = np.zeros((H, W, 3), F32)

    def density_at_y(y):
        t = y / H
        return 0.20 + 0.80 * (1 - smoothstep(0.45, 1.0, t))

    def place(n_try, x_lo=20, y_hi=0.97):
        while True:
            x, y = rng.uniform(x_lo, W - x_lo), rng.uniform(20, H * y_hi)
            if rng.random() < density_at_y(y):
                return x, y

    def size_scale(y):
        return 1.0 + 1.5 * (1 - y / H) ** 2

    # ------------------------------------------------------------------ tiny galaxies: vectorised splat + blur classes
    N = 8000
    xs = rng.uniform(5, W - 5, N); ys = rng.uniform(5, H * 0.99, N)
    keep = rng.random(N) < density_at_y(ys)
    xs, ys = xs[keep], ys[keep]
    n = len(xs)
    fl = powerlaw_flux(n, rng, 1.0, 1.0, 40.0) * 0.022
    t = rng.random(n)
    cols = np.zeros((n, 3), F32)
    cb = t < 0.38
    cw = (t >= 0.38) & (t < 0.78)
    cr = t >= 0.78
    for m, pal in ((cb, BLUE), (cw, WARM), (cr, [(1.0, 0.45, 0.30), (0.9, 0.5, 0.4)])):
        cols[m] = np.array([pick(rng, pal) for _ in range(int(m.sum()))])
    tiny = np.zeros((H, W, 3), F32)
    cls = rng.integers(0, 3, n)
    for k, sg in enumerate((1.1, 1.6, 2.3)):
        m = cls == k
        tmp = np.zeros((H, W, 3), F32)
        splat(tmp, xs[m], ys[m], cols[m] * (fl[m] * (sg ** 2 * 1.3))[:, None])
        tiny += blur(tmp, sg)
    lin += tiny

    # ------------------------------------------------------------------ medium galaxies via local stamps
    def ell(x, y, re, col, amp):
        gal_stamp(lin, x, y, re, rng.uniform(0.35, 1.0), rng.uniform(0, np.pi), rng.uniform(1.5, 4.0), amp, col, soft=1.0, trunc=5)

    def edgeon(x, y, re, col, amp):
        pa = rng.uniform(0, np.pi)
        q = rng.uniform(0.08, 0.22)
        gal_stamp(lin, x, y, re, q, pa, 1.0, amp, col, soft=1.0, trunc=5)
        gal_stamp(lin, x, y, re * 0.35, 0.6, pa, 2.0, amp * 0.8, np.array([1.0, 0.82, 0.6], F32), soft=1.0, trunc=5)
        if re > 3.5:      # dust lane
            ca, sa = np.cos(pa), np.sin(pa)
            h, w = lin.shape[:2]
            R = int(re * 5 + 3)
            xa, xb, ya, yb = int(max(x - R, 0)), int(min(x + R, w)), int(max(y - R, 0)), int(min(y + R, h))
            Yg, Xg = np.mgrid[ya:yb, xa:xb].astype(F32)
            v = -(Xg - x) * sa + (Yg - y) * ca
            lin[ya:yb, xa:xb] *= (1 - 0.6 * np.exp(-0.5 * (v / (0.8 + 0.06 * re)) ** 2) * (1 - smoothstep(re * 1.4, re * 2.4, np.hypot(Xg - x, Yg - y))))[..., None]

    def irregular(x, y, re, col, amp):
        k = int(rng.integers(3, 8))
        for _ in range(k):
            r = re * rng.uniform(0, 1.6)
            a = rng.uniform(0, 6.28)
            blobs(lin, [x + r * np.cos(a)], [y + r * np.sin(a) * 0.7], [re * rng.uniform(0.28, 0.6)],
                  [amp * rng.uniform(0.5, 2.0) * re * re * 6.0], [col])

    def chain(x, y, re, col, amp):
        a = rng.uniform(0, np.pi)
        k = int(rng.integers(3, 6))
        for i in range(k):
            d = (i - (k - 1) / 2) * re * 0.9
            blobs(lin, [x + d * np.cos(a)], [y + d * np.sin(a)], [re * rng.uniform(0.3, 0.5)],
                  [amp * rng.uniform(0.7, 1.6) * re * re * 6.0], [col])

    def pair(x, y, re, col, amp):
        a = rng.uniform(0, 6.28)
        d = re * 1.1
        gal_stamp(lin, x, y, re * 0.7, rng.uniform(0.5, 1), a, 1.6, amp, pick(rng, WARM), soft=1.0, trunc=5)
        gal_stamp(lin, x + d * np.cos(a), y + d * np.sin(a), re * 0.5, rng.uniform(0.5, 1), a + 1, 1.2, amp * 0.8, col, soft=1.0, trunc=5)
        # short tidal tail
        tt = np.linspace(0, 1, 400)
        bx = x - d * 0.4 * np.cos(a) - tt * re * 2.6 * np.cos(a + 0.7 * tt)
        by = y - d * 0.4 * np.sin(a) - tt * re * 2.6 * np.sin(a + 0.7 * tt)
        sp = np.zeros((H, W, 3), F32)
        splat(sp, bx, by, np.ones((len(tt), 3), F32) * (amp * 0.5 * (1 - tt) ** 1.5)[:, None] * np.asarray(col, F32))
        lin[:] += blur(sp, re * 0.22 + 0.7) * (re * 0.35)

    def spiral(x, y, re, col_d, amp):
        bg_spiral_gal(lin, x, y, re, rng.uniform(0.15, 1.35), rng.uniform(0, 3.14), amp, col_d, pick(rng, BLUE), rng, arms=int(rng.choice([2, 2, 3])), pitch=rng.uniform(0.3, 0.6), knots=re > 3.5)

    types = ["ell", "spiral", "edge", "irr", "chain", "pair", "redblob"]
    probs = np.array([0.31, 0.15, 0.09, 0.24, 0.04, 0.05, 0.12])
    probs /= probs.sum()
    for i in range(2300):
        x, y = place(1)
        sc = size_scale(y)
        re = (1.5 + rng.pareto(1.55) * 0.9) * sc * 0.9
        re = min(re, 22.0 * sc / 1.5)
        typ = types[rng.choice(len(types), p=probs)]
        amp = 0.075 * np.exp(rng.normal(0, 0.55)) / (1 + 0.012 * re * re) * (1.4 if re < 3 else 1.0)
        if typ == "ell":
            ell(x, y, re * 0.85, pick(rng, WARM), amp * 1.7)
        elif typ == "spiral":
            spiral(x, y, re * 1.0 + 1.5, np.array([0.95, 0.88, 0.78], F32), amp * 1.0)
        elif typ == "edge":
            edgeon(x, y, re * 1.5 + 1.0, pick(rng, [(0.95, 0.85, 0.7), (0.8, 0.85, 1.0)]), amp * 1.2)
        elif typ == "irr":
            irregular(x, y, re * 0.8 + 0.8, pick(rng, BLUE), amp * 0.55)
        elif typ == "chain":
            chain(x, y, re * 0.7 + 1.0, pick(rng, BLUE), amp * 0.5)
        elif typ == "pair":
            pair(x, y, re * 1.0 + 2.0, pick(rng, BLUE), amp * 1.1)
        else:
            blobs(lin, [x], [y], [rng.uniform(0.9, 1.7)], [rng.uniform(0.5, 2.5)], [np.array([1.0, 0.4, 0.28], F32)])
    # a handful of larger showpiece galaxies in the upper half
    for i in range(14):
        x, y = rng.uniform(80, W - 80), rng.uniform(80, H * 0.42)
        re = rng.uniform(13, 26)
        kind = rng.choice(["spiral", "spiral", "ell", "edge"])
        if kind == "spiral":
            spiral(x, y, re, np.array([0.95, 0.88, 0.78], F32), 0.20)
        elif kind == "ell":
            ell(x, y, re * 0.55, pick(rng, WARM), 0.42)
        else:
            edgeon(x, y, re * 1.1, pick(rng, [(0.95, 0.85, 0.7), (0.8, 0.85, 1.0)]), 0.35)

    # ------------------------------------------------------------------ field and spiked stars
    lin += sky_base(57, tint=(0.0030, 0.0040, 0.0075), haze=0.004)
    lin += field_stars(5702, n=900, fmin=0.01, alpha=1.3, fmax=4.0, spike_ang=0.3, n_spike=3, zone=(0.08, 0.92, 0.05, 0.7), spike_flux=2.0)
    lin += field_stars(5703, n=25, fmin=0.15, alpha=0.9, fmax=2.5, n_spike=0)
    return grade_save(lin, sid, exposure=2.2, floor=0.006, sat=1.12)


if __name__ == "__main__":
    render()
