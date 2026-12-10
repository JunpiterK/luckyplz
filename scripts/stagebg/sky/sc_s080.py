# -*- coding: utf-8 -*-
"""s080 COMET OVER PEAKS - a bright comet in teal-to-indigo twilight above jagged snow peaks.

Dust tail = Monte-Carlo syndyne fan (particles of different beta released at different ages: curved, structured
with striae, brightness falling away from the head). Ion tail = thin straight blue plasma tail with kinks and
filaments. Dense coma with a green-teal outer glow. Peaks: ridged height field in twilight light with haze.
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
import lib_skyB as B
import skylib as sk
from milkyway import stars_from_density
from milkyway2 import milkyway2

F32 = np.float32
SID = 's080'
W, H = ps.W, ps.H
sm = ps.smoothstep
HOR = 0.765
CAMH = 0.004
HEAD = (0.405 * W, 0.335 * H)
BASE = 2.0


def sky_plate(fresh):
    def build():
        img, T, dens = milkyway2(W, H, seed=81, core=(0.16, 0.42), theta=-78.0, strength=0.50, width=0.10, bend=0.05,
                                 rift=1.0, hii=1.0, split=0.5)
        x, y, fl, col = stars_from_density(dens, 2_400_000, 82, slope=2.2, fmin=0.03, fmax=3.0)
        st = sk.render_stars(H, W, x, y, fl.astype(F32), col, psf=1.0, bright_thresh=2.5, spikes=False, scale=W / 600.0)
        return np.stack([np.moveaxis(img, 0, -1), np.moveaxis(st, 0, -1)]).astype(F32)
    return B.cached('s080_plate', fresh, build)


def dust_tail(fresh):
    def build():
        rng = np.random.default_rng(808)
        acc = np.zeros(H * W, np.float64)
        accb = np.zeros(H * W, np.float64)
        a_hat = np.array([math.cos(math.radians(61)), -math.sin(math.radians(61))])
        c_hat = np.array([1.0, -0.20]) / math.hypot(1.0, 0.2)
        n_chunks, per = 5, 1_400_000
        # striae: syndynes of specific beta are denser than their neighbours
        grid = np.linspace(0, 1, 4096)
        stri = ps.fnoise1(4096, 5, beta=0.8, lmin=5, lmax=90)
        stri = 0.06 + 1.9 * sm(0.2, 1.7, stri) ** 2.0
        for ch in range(n_chunks):
            beta = rng.uniform(0.06, 1.0, per) ** 1.15
            u = rng.uniform(0, 1, per) ** 0.9
            L = 2150.0
            K = 520.0
            da = L * beta * u * u
            dc = K * (1.0 - beta) ** 1.25 * u * u
            jit = (5.0 + 46.0 * u) * rng.normal(size=per)          # ejection-velocity spread grows with age
            jit2 = (4.0 + 22.0 * u) * rng.normal(size=per)
            x = HEAD[0] + a_hat[0] * da + c_hat[0] * dc + (-a_hat[1]) * jit * 0.55 + jit2 * 0.3
            y = HEAD[1] + a_hat[1] * da + c_hat[1] * dc + (a_hat[0]) * jit * 0.55 + jit2 * 0.3
            sidx = np.clip((beta * 4095).astype(int), 0, 4095)
            w = np.exp(-3.4 * u) * (0.25 + beta) ** 0.6 * stri[sidx] * (1.0 - 0.55 * u)
            ok = (x > 0) & (x < W - 1) & (y > 0) & (y < H - 1)
            x, y, w = x[ok], y[ok], w[ok]
            x0 = np.floor(x).astype(np.int64)
            y0 = np.floor(y).astype(np.int64)
            fx, fy = x - x0, y - y0
            for dx, dy, ww in ((0, 0, (1 - fx) * (1 - fy)), (1, 0, fx * (1 - fy)), (0, 1, (1 - fx) * fy), (1, 1, fx * fy)):
                acc += np.bincount((y0 + dy) * W + (x0 + dx), weights=w * ww, minlength=H * W)
        img = acc.reshape(H, W).astype(F32)
        img = 0.62 * ndi.gaussian_filter(img, 1.6) + 0.38 * ndi.gaussian_filter(img, 5.0)
        return img
    return B.cached('s080_dust', fresh, build)


def ion_tail():
    """plasma tail: a bundle of thin streamers leaving the head at slightly different angles, each with its own
    kinks, brightness and length; a faint blue haze between them; brightest and narrowest near the head."""
    yy, xx = np.mgrid[0:H, 0:W].astype(F32)
    ang0 = 69.5
    dx, dy = xx - HEAD[0], yy - HEAD[1]
    rng = np.random.default_rng(8081)
    out = np.zeros((H, W), F32)
    haze = np.zeros((H, W), F32)
    ns = 3600
    for k in range(9):
        ang = math.radians(ang0 + rng.normal(0, 1.7))
        a = np.array([math.cos(ang), -math.sin(ang)], F32)
        s = dx * a[0] + dy * a[1]
        t = -dx * a[1] + dy * a[0]
        sc = np.clip(s, 0, None)
        kk = np.interp(sc, np.arange(ns), ps.fnoise1(ns, 310 + k, beta=2.4, lmin=140, lmax=900) * rng.uniform(8, 20))
        k2 = np.interp(sc, np.arange(ns), ps.fnoise1(ns, 330 + k, beta=2.0, lmin=30, lmax=160) * rng.uniform(1.5, 4.0))
        tt = t - (kk * np.clip(sc / 700.0, 0, 1) + k2 * np.clip(sc / 400.0, 0, 1)) - rng.normal(0, 4.0) * np.clip(sc / 500.0, 0, 1)
        wid = rng.uniform(1.6, 3.0) + rng.uniform(0.006, 0.014) * sc
        ln = rng.uniform(1500, 2900)
        lum = rng.uniform(0.35, 1.0)
        # brightness along the streamer varies (knots) and fades with distance
        kn = np.interp(sc, np.arange(ns), 0.55 + 0.9 * np.clip(0.5 + 0.5 * ps.fnoise1(ns, 350 + k, beta=1.6, lmin=25, lmax=240), 0, 1))
        fall = (1.0 / (1.0 + sc / 260.0) ** 1.2) * (1 - sm(ln * 0.55, ln, sc)) * sm(-8, 14, s)
        out += lum * np.exp(-(tt / wid) ** 2) * kn * fall
        haze += np.exp(-(tt / (wid * 5.0)) ** 2) * fall * 0.10
    return (0.62 * out / 3.2 + haze * 0.55).astype(F32)


def terrain(cam, fresh):
    n = 2048
    kpp = 28.0 / n
    x0, d0 = -14.0, 4.0

    def build():
        rel = ps.make_heightmap(n, seed=808, lam0=520, octaves=10, warp=0.26, hexp=0.90)
        yy, xx = np.mgrid[0:n, 0:n].astype(F32)
        d = d0 + yy * kpp
        X = x0 + xx * kpp
        big = ps.octave((n, n), 800, 3) * 0.5 + 0.5
        env = sm(6.0, 11.0, d + 1.5 * (big - 0.5)) * (1.0 - 0.25 * sm(20, 32, d))
        horn = 0.9 * np.exp(-(((X - 2.8) / 2.2) ** 2 + ((d - 12.5) / 3.0) ** 2))
        ex = 0.45 + 0.55 * np.exp(-((X + 4.5) / 6.0) ** 2) + 0.30 * np.exp(-((X - 8.0) / 3.0) ** 2) + horn
        h = 3.4 * env * ex * rel ** 1.25
        return h.astype(F32)
    hkm = B.cached('s080_h', fresh, build)
    refl, snow = ps.shade_terrain(hkm, kpp, light=(0.55, -0.1, 0.55), amb=1.0, key=0.30, snow_slope=(0.55, 1.15),
                                  rock=0.05, snow=0.85, seed=21, snow_noise=(0.2, 0.12))
    mask, dist, (r, s) = ps.terrain_view(cam, hkm, kpp, x0, d0, 5.0, 31.0, nd=1800, cam_h=CAMH, attrs=(refl, snow))
    return mask, dist, r, s


def render(sid=SID, out=None, fresh=False):
    cam = ps.Cam(horizon=HOR, vfov=64.0)
    yh = int(round(cam.yh))
    rows = np.arange(H, dtype=F32)[:, None]
    e_deg = np.degrees(cam.elev_rows())[:, None]
    # ---- twilight sky: teal near the horizon, indigo above
    zen = np.array([0.0035, 0.0070, 0.0300], F32)
    mid = np.array([0.0090, 0.0260, 0.0650], F32)
    low = np.array([0.0260, 0.0900, 0.1050], F32)
    glow = np.array([0.110, 0.130, 0.080], F32)
    t1 = sm(46.0, 12.0, e_deg)
    t2 = sm(14.0, 3.0, e_deg)
    t3 = np.exp(-np.maximum(e_deg, 0) / 2.5)
    sky = zen * (1 - t1[..., None]) + mid * t1[..., None]
    sky = sky * (1 - t2[..., None]) + low * t2[..., None]
    az = np.arctan((np.arange(W, dtype=F32)[None, :] - W / 2) / cam.F)
    side = 0.55 + 0.45 * np.exp(-((az - math.radians(-8.0)) / math.radians(40.0)) ** 2)
    sky = sky + glow * (t3 * side)[..., None] * 0.55
    sky = np.broadcast_to(sky, (H, W, 3)).astype(F32).copy() * BASE
    pl = sky_plate(fresh)
    mw, star = pl[0], pl[1]
    ext = np.clip(1.0 - 0.8 * np.exp(-np.clip(yh - rows, 0, None) / (0.10 * H)), 0.1, 1.0)
    fade_tw = (1.0 - 0.75 * np.exp(-np.maximum(e_deg, 0) / 16.0))        # twilight washes out the faint things low down
    lin = sky + (mw * 0.55 + star * 0.9) * (ext * fade_tw)[..., None] * BASE * 0.7
    br = ps.stars(80, n=1800, ymax=yh, slope=1.4, fmin=0.003, fmax=1.8,
                  bright=[(0.14, 0.12, 1.4), (0.82, 0.30, 1.2), (0.68, 0.05, 1.0), (0.92, 0.52, 0.8)]) * BASE
    lin = lin + br * (fade_tw[..., None] * 0.9)

    # ---- comet
    dust = dust_tail(fresh)
    ion = ion_tail()
    dcol = np.array([1.00, 0.90, 0.68], F32)
    icol = np.array([0.30, 0.55, 1.00], F32)
    comet = dust[..., None] * dcol * 0.145 * BASE + ion[..., None] * icol * 1.9 * BASE
    # coma and nucleus
    yy, xx = np.mgrid[0:H, 0:W].astype(F32)
    r = np.hypot(xx - HEAD[0], yy - HEAD[1])
    coma = 5.5 / (1.0 + (r / 9.0) ** 1.35) + 0.55 / (1.0 + (r / 60.0) ** 1.6)
    ccol = np.array([0.80, 1.00, 0.92], F32)
    outer = np.array([0.45, 0.95, 0.80], F32)
    wmix = sm(8.0, 70.0, r)[..., None]
    comet = comet + coma[..., None] * (ccol * (1 - wmix) + outer * wmix) * 0.30 * BASE
    # fan of jets very close to the head
    ang = np.arctan2(yy - HEAD[1], xx - HEAD[0])
    jets = np.clip(ps.fnoise1(720, 12, beta=0.9, lmin=4, lmax=90), -1, 3)
    jt = np.interp((ang + math.pi) / (2 * math.pi) * 720, np.arange(720), jets)
    comet = comet + (np.clip(0.4 + 0.5 * jt, 0, 1.5) * np.exp(-r / 38.0) * (r > 6))[..., None] * ccol * 0.06 * BASE
    att = 1.0 / (1.0 + 1.5 * ps.luma(comet)[..., None])
    lin = lin * att + comet
    lin = lin + ps.blur(comet, 22.0) * 0.18 + ps.blur(comet, 90.0) * 0.06

    # ---- peaks
    mask, dist, refl, snow = terrain(cam, fresh)
    # twilight light on the snow: cold blue-teal from the sky, a touch of warm alpenglow on the right
    zc = np.array([0.060, 0.120, 0.170], F32) * BASE
    warm = np.array([0.060, 0.030, 0.020], F32) * BASE
    ter = refl[..., None] * zc * 0.62 + (refl * snow)[..., None] * warm * 0.35
    haze = (1.0 - np.exp(-np.clip(dist - 5.0, 0, None) / 17.0))[..., None]
    hz_col = lin[yh - 4: yh + 1].mean((0, 1)) * 0.80
    ter = ter * (1 - haze) + hz_col * haze
    foot = sm(yh - 150, yh + 2, rows)[..., None]
    ter = ter * (1 - 0.72 * foot) + hz_col * 0.55 * 0.72 * foot
    m = ps.blur(mask.astype(F32), 0.7)[..., None]
    lin = lin * (1 - m) + ter * m
    # ---- the valley below the peaks: haze colour at the foot of the mountains, darkening toward the viewer
    base_c = lin[yh - 4: yh + 1].mean((0, 1))
    edge = lin[yh - 2].copy()
    valley = edge[None, :, :] * 0.60 * (1 - sm(yh - 4, yh + 130, rows))[..., None] + np.array([0.0020, 0.0030, 0.0048], F32) * BASE
    below = (rows > yh - 2)
    sn = 0.5 + 0.5 * ps.fnoise2((H, W), 61, beta=2.6, lmin=20, lmax=500, aniso=(1.0, 4.0))
    lin = np.where(below[..., None], valley * (0.75 + 0.25 * sn[..., None]), lin)
    # ---- foreground: valley mist, then dark spruce ridge
    mist = np.exp(-((rows - (yh + 24)) / 46.0) ** 2) * (0.6 + 0.4 * ps.fnoise2((1, W), 9, beta=2.0, lmin=30, lmax=700)[0][None, :])
    lin = lin + mist[..., None] * base_c * 0.45
    xs = np.arange(W)
    ridge = yh + 78 - 40 * ps.fnoise1(W, 82, beta=2.5, lmin=200, lmax=900) - 12 * ps.fnoise1(W, 83, beta=2.0, lmin=30, lmax=200)
    rng3 = np.random.default_rng(84)
    fgc = np.array([0.0012, 0.0020, 0.0032], F32) * BASE
    cov0 = sm(-0.6, 1.0, rows - ridge[None, :])
    lin = lin * (1 - cov0[..., None]) + fgc * cov0[..., None]
    far_f = B.forest_mask(rng3, 380, 26, 70, ridge + 4.0, (0.16, 0.21), (7, 12))
    lin = lin * (1 - far_f[..., None]) + (fgc * 1.6)[None, None, :] * far_f[..., None]
    for (n_, h0, h1, shift) in ((90, 60, 150, 14), (22, 120, 260, 26)):
        fm = B.forest_mask(rng3, n_, h0, h1, ridge + shift, (0.19, 0.25), (9, 15), clump=ps.fnoise1(W, 85 + n_, beta=2.0, lmin=100, lmax=600) + 0.2)
        fm = ndi.gaussian_filter(fm, 0.6)
        lin = lin * (1 - fm[..., None]) + (fgc * 0.8)[None, None, :] * fm[..., None]
    # below that: nearly black with a faint cold texture
    low_c = sm(yh + 150, yh + 330, rows)
    tex = ps.fnoise2((H, W), 55, beta=2.2, lmin=4, lmax=200)
    lin = lin * (1 - 0.7 * low_c[..., None]) + (0.0010 * (1 + 0.5 * tex) * low_c)[..., None] * np.array([0.7, 1.0, 1.1], F32) * BASE
    out = out or os.path.join(ps.OUT, sid + '.png')
    ps.finish(lin, out, exposure=0.90, white_mix=0.50, sat=1.08, vignette=0.24, grain=0.010, seed=80, band=(0.45, 0.65, 0.26))
    print('wrote', out, flush=True)
    return out


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    render(SID, args[0] if args else None, '--fresh' in sys.argv)
