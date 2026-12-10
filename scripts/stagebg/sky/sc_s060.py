# -*- coding: utf-8 -*-
"""s060 METEOR SHOWER - one radiant (upper left), meteors of all brightnesses streaking away from it, three
persistent green trains, a pale Milky Way crossing behind, snow peaks and a few spruce below.

    python sc_s060.py [out.png] [--fresh]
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
SID = 's060'
BASE = 2.3
W, H = 1200, 2400
RAD = (0.26 * W, 0.215 * H)                       # radiant in pixels
sm = ps.smoothstep


def meteors(seed=6001):
    """returns (streak image (H,W,3) linear, trains mask (H,W))"""
    rng = np.random.default_rng(seed)
    acc = [np.zeros(H * W, np.float64) for _ in range(3)]
    trains = np.zeros((H, W), F32)
    lst = []
    # (distance of the head from the radiant px, angle, brightness, length factor)
    n_f, n_m, n_b = 46, 20, 7
    for i in range(n_f + n_m + n_b):
        kind = 0 if i < n_f else (1 if i < n_f + n_m else 2)
        ang = rng.uniform(0, 2 * math.pi)
        # sky coverage: more meteors are seen away from the horizon, i.e. to the right/up/left, less below
        ang = ang if rng.random() < 0.85 else rng.uniform(-0.5, 0.5) * math.pi + math.pi * 0.5 * 0
        r_head = rng.uniform(180, 1450) if kind else rng.uniform(120, 1250)
        L_px = r_head * rng.uniform(0.16, 0.42) * (0.8 if kind == 0 else 1.0)
        flux = {0: rng.uniform(0.10, 0.35), 1: rng.uniform(0.5, 1.1), 2: rng.uniform(1.6, 3.2)}[kind]
        lst.append((ang, r_head, L_px, flux, kind))
    dirs = []
    for ang, r_head, L_px, flux, kind in lst:
        ux, uy = math.cos(ang), math.sin(ang)
        hx, hy = RAD[0] + ux * r_head, RAD[1] + uy * r_head
        tx, ty = hx - ux * L_px, hy - uy * L_px                  # tail end, nearer the radiant
        if not (-50 < hx < W + 50 and -50 < hy < 0.66 * H):
            if not (-50 < tx < W + 50 and -50 < ty < 0.66 * H):
                continue
        n = int(L_px * 2.0) + 2
        t = np.linspace(0, 1, n)                                 # 0 tail .. 1 head
        # brightness along the path: grows toward the head with a short flare, tail fades to nothing
        prof = np.exp(-(1 - t) * 3.4) * (0.35 + 0.65 * t ** 1.2)
        prof *= 1.0 + 0.25 * np.sin(t * 40 + rng.uniform(0, 6)) * (kind == 2)       # fragmenting bright ones flicker
        px = tx + (hx - tx) * t
        py = ty + (hy - ty) * t
        # fade in near the radiant (foreshortened, slow), fade out for the faintest
        w_ = flux * prof * (L_px / n) * (0.5 + 0.5 * min(r_head / 500.0, 1.0))
        col = np.array([1.0, 0.97, 0.90]) if kind != 2 else np.array([0.92, 1.0, 0.88])
        cols = col[None, :] * np.ones((n, 1))
        # tail tint: more yellow-green toward the tail for bright ones
        if kind >= 1:
            cols = cols * (0.78 + 0.22 * t)[:, None] + (1 - t)[:, None] * np.array([0.10, 0.20, 0.0])[None, :] * 0.5
        ps._splat(acc, px, py, [w_ * cols[:, c] * 2.4 for c in range(3)], W, H)
        dirs.append((hx, hy, tx, ty, flux, kind, ux, uy))
    img = np.stack([a.reshape(H, W) for a in acc], -1).astype(F32)
    # point-spread: sharp core plus a soft halo for the bright ones
    core = ps.blur(img, 0.9)
    halo = ps.blur(img, 5.0)
    big = [d for d in dirs if d[5] == 2]
    hb = np.zeros((H, W, 3), F32)
    for hx, hy, tx, ty, flux, kind, ux, uy in big:
        yy0, yy1 = int(max(0, hy - 90)), int(min(H, hy + 90))
        xx0, xx1 = int(max(0, hx - 90)), int(min(W, hx + 90))
        if yy1 <= yy0 or xx1 <= xx0:
            continue
        gy, gx = np.mgrid[yy0:yy1, xx0:xx1].astype(F32)
        r = np.hypot(gx - hx, gy - hy)
        g = flux * (1.2 * np.exp(-(r / 2.2) ** 2) + 0.18 * np.exp(-r / 12.0)) * np.clip(1 - r / 88.0, 0, 1)
        hb[yy0:yy1, xx0:xx1] += g[..., None] * np.array([1.0, 1.0, 0.92], F32)
    # persistent trains behind the three longest bright meteors
    tm = np.zeros((H, W), F32)
    for hx, hy, tx, ty, flux, kind, ux, uy in sorted(big, key=lambda d: -math.hypot(d[0] - d[2], d[1] - d[3]))[:3]:
        n = 400
        t = np.linspace(-0.25, 1.0, n)
        px = tx + (hx - tx) * t + 2.2 * np.sin(t * 5 + hx)
        py = ty + (hy - ty) * t + 2.2 * np.cos(t * 4 + hy)
        ok = (px > 0) & (px < W - 1) & (py > 0) & (py < H - 1)
        tm[py[ok].astype(int), px[ok].astype(int)] += (0.6 + 0.4 * np.sin(t[ok] * 14))
    return core + 0.55 * halo + hb, tm


def render(sid=SID, out=None, fresh=False):
    cam = ps.Cam(horizon=0.70, vfov=84.0)
    yh = int(round(cam.yh))
    h, w = cam.h, cam.w
    lin = ps.sky_gradient(cam, zenith=(0.0026, 0.0044, 0.0130), horizon=(0.0060, 0.0095, 0.0150)) * BASE
    # Milky Way: a pale cool band crossing from the lower left to the upper right
    def build_mw():
        img, T, dens = milkyway2(W, H, seed=61, core=(0.55, 0.84), theta=27.0, strength=0.62, width=0.078, bend=-0.05,
                                 rift=0.9, hii=0.5, split=0.4)
        x, y, fl, col = stars_from_density(dens, 3_200_000, 62, slope=2.2, fmin=0.03, fmax=2.6)
        st = sk.render_stars(H, W, x, y, fl.astype(F32), col, psf=1.0, bright_thresh=2.5, spikes=False, scale=W / 600.0)
        return np.stack([np.moveaxis(img, 0, -1), np.moveaxis(st, 0, -1)]).astype(F32)
    mw = L.cached('s060_mw', fresh, build_mw)
    horfade = (0.25 + 0.75 * sm(yh - 0.30 * h, yh - 0.04 * h, np.arange(h)[:, None]))[..., None]
    lin += (mw[0] * 0.95 + mw[1] * 0.85) * BASE * horfade
    st = ps.stars(60, n=9000, ymax=yh, slope=1.32, fmin=0.004, fmax=2.3,
                  bright=[(0.80, 0.10, 2.2), (0.12, 0.40, 1.6), (0.58, 0.06, 1.3), (0.90, 0.36, 1.0), (0.40, 0.42, 0.9)]) * BASE
    lin += st * horfade
    # meteors and trains
    met = L.cached('s060_met', fresh, lambda: (lambda r: np.concatenate([r[0], r[1][..., None]], -1))(meteors()))
    streak, tmask = met[..., :3], met[..., 3]
    tr = ps.blur(tmask, 3.0) * 1.0
    tr = ndi.gaussian_filter(tr, (7.0, 5.0)) * 7.0 + ps.blur(tmask, 2.0) * 0.45
    dx = ps.fnoise2((h, w), 6101, beta=3.0, lmin=30, lmax=300) * 17.0
    dy = ps.fnoise2((h, w), 6102, beta=3.0, lmin=30, lmax=300) * 17.0
    yy, xx = np.mgrid[0:h, 0:w].astype(F32)
    tr = ndi.map_coordinates(tr, [np.clip(yy + dy, 0, h - 1), np.clip(xx + dx, 0, w - 1)], order=1, mode='nearest')
    lin += tr[..., None] * np.array([0.10, 0.60, 0.28], F32) * 0.30 * BASE * horfade
    lin += streak * BASE * 1.05 * np.clip(0.5 + horfade, 0, 1)
    # a faint glow around the radiant region from the many faint meteors
    # peaks
    mask, dist, refl = peaks(cam, fresh)
    light = np.array([0.021, 0.034, 0.058], F32) * BASE
    ter = refl[..., None] * light
    haze = (1.0 - np.exp(-np.clip(dist - 7.0, 0, None) / 22.0))[..., None]
    hz = lin[yh - 30:yh - 4].mean((0, 1))
    ter = ter * (1 - haze) + hz[None, None, :] * 0.8 * haze
    lin = np.where(mask[..., None], ter, lin)
    rows_ = np.arange(h)[:, None]
    # snowy valley floor between the far peaks and the forest edge: faint, bluish, with soft drifts
    val = np.array([0.0135, 0.0190, 0.0320], F32) * BASE
    drift = 1.0 + 0.16 * ps.fnoise2((h, w), 6050, beta=3.0, lmin=20, lmax=500, aniso=(1.0, 2.2))
    vfade = np.exp(-np.clip(rows_ - yh, 0, None) / (0.09 * h))
    valley = val[None, None, :] * drift[..., None] * (0.55 + 0.9 * vfade)[..., None]
    lin = np.where(((rows_ >= yh - 2) & ~mask)[..., None], valley, lin)
    # forest slope in front, black
    gnd = ridge_profile(w)
    m = sm(0.0, 1.6, rows_ - gnd[None, :])
    tree = np.zeros((h, w), F32)
    rng = np.random.default_rng(6040)
    for x in np.concatenate([rng.uniform(-40, 380, 30), rng.uniform(780, 1260, 28), rng.uniform(300, 820, 12)]):
        base = float(np.interp(np.clip(x, 0, w - 1), np.arange(w), gnd)) + rng.uniform(10, 40)
        hh = rng.uniform(70, 230) * (1.4 if (x < 330 or x > 820) else 0.6)
        L.paint_spruce(tree, x, base, hh, rng, width=rng.uniform(0.12, 0.17), lean=rng.normal() * 0.3)
    tree = ndi.gaussian_filter(tree, 0.55)
    ink = np.array([0.0022, 0.0030, 0.0052], F32) * BASE
    lin = lin * (1 - m[..., None]) + ink[None, None, :] * m[..., None]
    lin = lin * (1 - tree[..., None]) + ink[None, None, :] * 0.8 * tree[..., None]
    lin *= (1.0 - 0.35 * sm(0.74 * h, h, rows_))[..., None]
    out = out or os.path.join(ps.OUT, sid + '.png')
    ps.finish(lin, out, exposure=1.0, white_mix=0.45, sat=1.05, vignette=0.24, grain=0.011, band=(0.45, 0.65, 0.28))
    print('wrote', out, flush=True)
    return out


def ridge_profile(w):
    p = 0.835 * H - ps.fnoise1(w * 2, 6030, beta=3.2, lmin=60, lmax=900)[:w] * 36 - ps.fnoise1(w * 2, 6031, beta=2.4, lmin=8, lmax=60)[:w] * 5
    return p


def peaks(cam, fresh):
    n = 2048
    kpp = 24.0 / n
    x0, d0 = -12.0, 6.0

    def build():
        rel = ps.make_heightmap(n, seed=6061, lam0=560, octaves=10, warp=0.22, hexp=0.88)
        yy, xx = np.mgrid[0:n, 0:n].astype(F32)
        d = d0 + yy * kpp
        X = x0 + xx * kpp
        env = sm(7.0, 11.0, d) * (1.0 - 0.3 * sm(16, 27, d))
        ex = 0.50 + 0.80 * np.exp(-((X - 3.6) / 3.0) ** 2) + 0.45 * np.exp(-((X + 5.5) / 3.4) ** 2) - 0.12 * np.exp(-((X + 0.8) / 1.4) ** 2)
        return (3.4 * env * ex * rel ** 1.25).astype(F32)
    hkm = L.cached('s060_h', fresh, build)
    refl, snow = ps.shade_terrain(hkm, kpp, light=(0.45, -0.35, 0.82), amb=1.0, key=0.45, snow_slope=(0.55, 1.15),
                                  seed=60)
    mask, dist, (r,) = ps.terrain_view(cam, hkm, kpp, x0, d0, 7.0, 29.0, nd=1700, attrs=(refl,))
    return mask, dist, r


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    render(SID, args[0] if args else None, '--fresh' in sys.argv)
