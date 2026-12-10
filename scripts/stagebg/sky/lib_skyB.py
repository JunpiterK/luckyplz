# -*- coding: utf-8 -*-
"""lib_skyB.py - shared helpers for batch skyB (s065 s070 s075 s080 s085 s090 s095).

Builds on photoscape.py (director's module, read-only). Everything works at 2x (1200x2400) in linear light.
Copied/adapted from lib_skyA / sc_s020 so that scenes here do not break when those files are edited.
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
WORK = os.path.join(ps.OUT, 'work', 'skyB')
os.makedirs(WORK, exist_ok=True)
sm = ps.smoothstep


def cached(name, fresh, fn):
    p = os.path.join(WORK, name + '.npy')
    if not fresh and os.path.exists(p):
        return np.load(p)
    a = fn()
    np.save(p, a)
    return a


def lerp(a, b, t):
    return a + (b - a) * t


# --------------------------------------------------------------------------- ground / layer geometry
def ground_rays(cam, camh):
    """world X (right), Y (depth) and validity for every pixel whose ray hits the plane Z = -camh (below)."""
    h, w = cam.h, cam.w
    xs = ((np.arange(w) + 0.5 - w / 2.0) / cam.F)[None, :]
    ys = ((h / 2.0 - (np.arange(h) + 0.5)) / cam.F)[:, None]
    den = cam.sp + ys * cam.cp
    ok = den < -1e-5
    zc = np.where(ok, -camh / np.where(ok, den, -1.0), 0.0)
    Y = zc * (cam.cp - ys * cam.sp)
    X = xs * zc
    return (X * np.ones_like(Y)).astype(F32), (Y * np.ones((1, w))).astype(F32), (ok & np.ones((1, w), bool))


def layer_rays(cam, alt):
    """world X, Y (km) where each pixel's ray meets a flat layer `alt` km above the observer; validity mask."""
    h, w = cam.h, cam.w
    xs = ((np.arange(w) + 0.5 - w / 2.0) / cam.F)[None, :]
    ys = ((h / 2.0 - (np.arange(h) + 0.5)) / cam.F)[:, None]
    den = cam.sp + ys * cam.cp
    ok = den > 1e-4
    zc = np.where(ok, alt / np.where(ok, den, 1.0), 0.0)
    Y = zc * (cam.cp - ys * cam.sp)
    X = xs * zc
    return (X * np.ones_like(Y)).astype(F32), (Y * np.ones((1, w))).astype(F32), (ok & np.ones((1, w), bool))


_TILES = {}


def tile(seed, n=1024, beta=2.2, lmin=2.0, lmax=None, aniso=(1.0, 1.0)):
    k = (seed, n, beta, lmin, lmax, aniso)
    if k not in _TILES:
        _TILES[k] = ps.fnoise2((n, n), seed, beta=beta, lmin=lmin, lmax=lmax, aniso=aniso)
    return _TILES[k]


def sample(t, X, Y, lam, fp, fade=(0.4, 1.3)):
    """tiled noise `t` spanning `lam` world units, sampled at world (X, Y); amplitude fades once a pixel footprint
    `fp` (world units / pixel) approaches the finest feature."""
    n = t.shape[0]
    u = (Y / lam) * n
    v = (X / lam) * n
    val = ndi.map_coordinates(t, [u % n, v % n], order=1, mode='wrap')
    feat = lam / n * 2.5
    a = 1.0 - sm(fade[0], fade[1], fp / feat)
    return val * a


# --------------------------------------------------------------------------- sky helpers
def elev_deg(cam):
    return np.degrees(cam.elev_rows())[:, None]


def ramp_sky(cam, stops):
    """vertical gradient: stops = [(elevation deg, (r, g, b) linear), ...] ascending in elevation."""
    e = np.degrees(cam.elev_rows())
    es = np.array([s[0] for s in stops], np.float64)
    cs = np.array([s[1] for s in stops], np.float64)
    out = np.stack([np.interp(e, es, cs[:, c]) for c in range(3)], -1).astype(F32)
    return np.broadcast_to(out[:, None, :], (cam.h, cam.w, 3)).copy()


def az_of(cam):
    """azimuth (radians, 0 = straight ahead, +right) of each pixel column at the horizon"""
    return np.arctan((np.arange(cam.w) + 0.5 - cam.w / 2.0) / cam.F)[None, :]


def moon_disc(R, tilt_deg=38.0, seed=20, rays=True):
    """textured near-side Moon: (albedo (S,S) ~0..1.3, alpha (S,S)). Same layout as the real near side."""
    MARIA = [(-0.23, 0.545, 0.30, 0.26, 0.0), (0.26, 0.47, 0.19, 0.20, 0.0), (0.50, 0.15, 0.22, 0.20, 0.5),
             (0.82, 0.29, 0.085, 0.14, 0.0), (0.76, -0.13, 0.12, 0.21, 0.15), (0.55, -0.27, 0.095, 0.10, 0.0),
             (-0.26, -0.36, 0.20, 0.17, 0.3), (-0.575, -0.41, 0.10, 0.12, 0.0), (-0.62, 0.18, 0.21, 0.44, 0.12),
             (-0.02, 0.83, 0.42, 0.055, 0.0), (-0.48, 0.10, 0.14, 0.12, 0.0), (-0.39, -0.17, 0.12, 0.11, 0.0),
             (0.07, 0.23, 0.07, 0.06, 0.0)]
    RAYS = [(-0.14, -0.68, 0.022, 0.55, 0.95, 0.20), (-0.337, 0.17, 0.020, 0.40, 0.26, 0.16),
            (-0.61, 0.14, 0.012, 0.35, 0.14, 0.12), (-0.67, 0.40, 0.012, 0.60, 0.10, 0.10),
            (0.70, 0.27, 0.010, 0.40, 0.10, 0.10), (0.87, -0.15, 0.016, 0.22, 0.00, 0.00)]
    S = int(2 * R + 8)
    c = (S - 1) / 2.0
    yy, xx = np.mgrid[0:S, 0:S].astype(F32)
    px, py = (xx - c) / R, -(yy - c) / R
    t = math.radians(tilt_deg)
    u = px * math.cos(t) + py * math.sin(t)
    v = -px * math.sin(t) + py * math.cos(t)
    r = np.hypot(px, py)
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
    alb = 1.0 - m * (0.47 + 0.05 * tone)
    alb = alb * (1 + 0.075 * ps.fnoise2((S, S), seed + 4, beta=2.2, lmin=2.5, lmax=R / 5) * (1 - 0.5 * m))
    rng = np.random.default_rng(seed + 5)
    n = int(2600 * min(1.0, (R / 130.0) ** 1.2 + 0.4))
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
    if rays:
        for (cu0, cv0, cr0, cg, rl, rg) in RAYS:
            du, dv = u - cu0, v - cv0
            d = np.hypot(du, dv)
            alb = alb + cg * np.exp(-(d / cr0) ** 2) + 0.5 * cg * np.exp(-(d / (cr0 * 3.2)) ** 2)
            if rl > 0:
                ang = np.arctan2(dv, du)
                k = ps.fnoise1(720, seed + int(1000 * abs(cu0)), beta=0.6, lmin=3, lmax=60)
                streak = np.clip(np.interp((ang + math.pi) / (2 * math.pi) * 720, np.arange(720), k) - 0.35, 0, None)
                alb = alb + rg * streak * np.exp(-d / (rl * 0.45)) * ps.smoothstep(cr0 * 1.5, cr0 * 5, d)
    alb = alb * (1.0 - 0.16 * r ** 5)
    alpha = 1 - ps.smoothstep(1.0 - 1.4 / R, 1.0 + 0.4 / R, r)
    return np.clip(alb, 0.05, 1.6).astype(F32), alpha.astype(F32), (px.astype(F32), py.astype(F32))


def paste(lin, patch, cx, cy):
    """additive/over compositing helper: returns slice indices clipped to the image"""
    S = patch.shape[0]
    y0, x0 = int(round(cy - S / 2)), int(round(cx - S / 2))
    ya, xa = max(y0, 0), max(x0, 0)
    yb, xb = min(y0 + S, lin.shape[0]), min(x0 + S, lin.shape[1])
    return (ya, yb, xa, xb), (ya - y0, yb - y0, xa - x0, xb - x0)


# --------------------------------------------------------------------------- water
def water_mirror(mirror, yh, fade=(0.55, 0.05), tint=(0.86, 0.96, 1.0), seed=3, smear=(2, 8, 22, 60),
                 streaks=0.25, ripple=3.0, ripple_lam=(3, 60), kpow=0.7):
    """rows >= yh of `mirror` (a full-size image already holding the mirror image, rows indexed as on screen) are
    rippled, smeared vertically with growing strength toward the viewer, streaked and dimmed. Returns full image
    with the water rows replaced by the processed mirror; rows above yh are left as in `mirror`."""
    h, w = mirror.shape[:2]
    yh = int(round(yh))
    rows = h - yh
    src = mirror[yh:]
    k = (np.arange(rows) + 0.5) / rows
    if ripple > 0:
        sh = ripple * ps.fnoise2((rows, 1), seed + 9, beta=1.0, lmin=ripple_lam[0], lmax=ripple_lam[1])[:, 0] * (0.2 + 1.8 * k)
        sh2 = ripple * 0.8 * ps.fnoise2((rows, w), seed + 10, beta=2.0, lmin=4, lmax=120, aniso=(2.5, 1.0)) * (0.15 + 1.5 * k)[:, None]
        xi = np.clip(np.arange(w)[None, :] + sh[:, None] + sh2, 0, w - 1)
        yi = np.broadcast_to(np.arange(rows)[:, None], xi.shape).astype(F32)
        src = np.stack([ndi.map_coordinates(src[..., c], [yi, xi], order=1, mode='nearest') for c in range(3)], -1)
    vers = [np.stack([ndi.gaussian_filter(src[..., c], (s, 1.0 + 0.03 * s)) for c in range(3)], -1) for s in smear]
    pos = np.clip(k ** kpow * (len(smear) - 1), 0, len(smear) - 1 - 1e-6)
    i0 = np.floor(pos).astype(int)
    f = (pos - i0)[:, None, None]
    out = np.zeros_like(src)
    for i in range(len(smear) - 1):
        sel = (i0 == i)[:, None, None]
        out += sel * (vers[i] * (1 - f) + vers[i + 1] * f)
    fall = fade[0] + (fade[1] - fade[0]) * ps.smoothstep(0.0, 1.0, k) ** 0.75
    st = ps.fnoise2((rows, w), seed, beta=2.0, lmin=3, lmax=300, aniso=(1.0, 26.0))
    st2 = ps.fnoise2((rows, w), seed + 1, beta=2.6, lmin=30, lmax=900, aniso=(1.0, 9.0))
    mod = np.clip(1.0 + streaks * (0.6 * st + 0.9 * st2) * (0.35 + 0.65 * k[:, None]), 0.35, 1.8)
    out = out * (fall[:, None] * mod)[..., None] * np.asarray(tint, F32)
    res = mirror.copy()
    res[yh:] = out
    return res


def finish(lin, sid, out=None, **kw):
    out = out or os.path.join(ps.OUT, sid + '.png')
    kw.setdefault('band', (0.45, 0.65, 0.26))
    ps.finish(lin, out, **kw)
    print('wrote', out, flush=True)
    return out

smoothstep = ps.smoothstep

# ---- aurora curtain2 (copied from lib_skyA, with ray bundles of several scales)
def _lognoise(n, seed, step, bands, weights):
    """sum of 1/f-ish noise bands (wavelengths in km), exponentiated -> positive field with ray bundles"""
    s = np.zeros(n, F32)
    for i, ((lo, hi), wgt) in enumerate(zip(bands, weights)):
        s += wgt * ps.fnoise1(n, seed + 31 * i, beta=1.0, lmin=lo / step, lmax=hi / step)
    return s


def curtain2(cam, pts, seed, bright=1.0, z0=100.0, hs=(18.0, 60.0), dip=12.0,
             wiggle=((45.0, 7.0), (11.0, 1.6), (3.0, 0.35)), rays=None, ray_depth=0.8, gaps=0.0,
             pink=0.6, red=0.05, violet=0.0, hi_scale=80.0, tail=(0.06, 60.0), env=None, px_step=1.15, kmax=1500,
             edge_boost=0.0, quiet=False, ray_gain=1.7, lean=0.0, lean_scale=(30.0, 220.0), lean_fine=0.0):
    """photoscape.curtain with multi-band ray bundles (rays = list of ((lo,hi)km, weight)) and optional dark gaps."""
    step = 0.25
    P = ps.spline_path(pts, step)
    n = len(P)
    tang = np.gradient(P, axis=0)
    tang /= np.hypot(tang[:, 0], tang[:, 1])[:, None] + 1e-9
    nrm = np.stack([-tang[:, 1], tang[:, 0]], 1)
    for i, (lam, amp) in enumerate(wiggle):
        P = P + nrm * (amp * ps.fnoise1(n, seed + 11 + i, beta=2.0, lmin=lam * 0.55 / step, lmax=lam * 1.9 / step))[:, None]
    big = ps.fnoise1(n, seed + 1, beta=2.0, lmin=90 / step, lmax=700 / step)
    mid = ps.fnoise1(n, seed + 2, beta=2.0, lmin=12 / step, lmax=70 / step)
    mid2 = ps.fnoise1(n, seed + 3, beta=2.0, lmin=8 / step, lmax=60 / step)
    mid3 = ps.fnoise1(n, seed + 4, beta=2.0, lmin=25 / step, lmax=200 / step)
    fine2 = ps.fnoise1(n, seed + 6, beta=1.5, lmin=6 / step, lmax=40 / step)
    if rays is None:
        rays = [((0.4, 1.4), 0.55), ((1.4, 5.0), 0.7), ((5.0, 18.0), 0.75), ((18.0, 70.0), 0.5)]
    rl = _lognoise(n, seed + 5, step, [r[0] for r in rays], [r[1] for r in rays])
    rfield = np.exp(ray_gain * rl) / np.exp(ray_gain * rl).mean()
    depth = ray_depth * (0.35 + 0.65 * smoothstep(-0.9, 0.9, ps.fnoise1(n, seed + 7, beta=2.0, lmin=30 / step, lmax=260 / step)))
    I = bright * np.exp(0.55 * big + 0.40 * mid) * (1.0 - depth + depth * rfield)
    if gaps > 0:
        gp = smoothstep(0.7, 1.6, ps.fnoise1(n, seed + 8, beta=1.6, lmin=3 / step, lmax=25 / step))
        I = I * (1.0 - gaps * gp)
    if env is not None:
        I = I * env(np.linspace(0, 1, n)).astype(F32)
    Hs = hs[0] + (hs[1] - hs[0]) * smoothstep(-1.3, 1.3, 0.6 * mid2 + 0.6 * fine2)
    LN = lean * ps.fnoise1(n, seed + 21, beta=2.0, lmin=lean_scale[0] / step, lmax=lean_scale[1] / step)         + lean_fine * ps.fnoise1(n, seed + 22, beta=1.6, lmin=2.0 / step, lmax=14.0 / step)
    Z0 = z0 + 4.0 * mid3
    rg = np.hypot(P[:, 0], P[:, 1])
    r3 = np.sqrt(rg * rg + z0 * z0)
    ds_want = px_step * r3 / cam.F
    u = np.concatenate([[0], np.cumsum(step / ds_want[:-1])])
    ns = int(u[-1])
    si = np.interp(np.arange(ns), u, np.arange(n))

    def at(a):
        return np.interp(si, np.arange(n), a)

    X, Y, I, Hs, Z0, LN = at(P[:, 0]), at(P[:, 1]), at(I), at(Hs), at(Z0), at(LN)
    ds = np.interp(si, np.arange(n), ds_want)
    tdip = math.tan(math.radians(dip))

    def proj(z):
        yy = Y - (z - Z0) * tdip
        xs_ = X + LN * (z - Z0)
        zc = z - (xs_ * xs_ + yy * yy) / (2 * ps.RE)
        px, py, pz = cam.project(xs_, yy, zc)
        return px, py, pz, np.sqrt(xs_ * xs_ + yy * yy + zc * zc)

    zlo = Z0 - 5.0
    zhi = Z0 + np.minimum(np.maximum(np.maximum(6.0 * Hs, 3.2 * tail[1] * (tail[0] > 0)),
                                     (110 + 2.6 * hi_scale) * ((red + violet) > 0)), 400.0)
    _, py, pz, _ = proj(zhi)
    over = (py < -40) | (pz <= 0.01)
    if over.any():
        lo, hi = zlo.copy(), zhi.copy()
        for _ in range(22):
            midz = 0.5 * (lo + hi)
            _, py, pz, _ = proj(midz)
            out = (py < -40) | (pz <= 0.01)
            hi = np.where(out, midz, hi)
            lo = np.where(out, lo, midz)
        zhi = np.where(over, hi, zhi)
    px0, _, pz0, r0 = proj(Z0)
    pxt, _, _, _ = proj(zhi)
    keep = (pz0 > 0.5) & ~((np.maximum(px0, pxt) < -40) | (np.minimum(px0, pxt) > cam.w + 40))
    X, Y, I, Hs, Z0, ds, zlo, zhi, r0, LN = [a[keep] for a in (X, Y, I, Hs, Z0, ds, zlo, zhi, r0, LN)]
    ns = len(X)
    if ns == 0:
        z = np.zeros((cam.h, cam.w), F32)
        return z, z.copy(), z.copy(), z.copy()
    K = int(min(kmax, max(160, np.max((zhi - zlo) * cam.F / r0 / 1.25))))
    if not quiet:
        print('  curtain2 seed %d: %d field lines x %d steps' % (seed, ns, K), flush=True)
    acc = [np.zeros(cam.h * cam.w, np.float64) for _ in range(4)]
    tk = (np.arange(K) + 0.5) / K
    pinkamt = pink * smoothstep(0.9, 2.6, I / max(bright, 1e-6))
    chunk = max(1, int(3.0e6 / K))
    for a in range(0, ns, chunk):
        sl = slice(a, a + chunk)
        z = zlo[sl, None] + (zhi[sl] - zlo[sl])[:, None] * tk[None, :]
        yy = Y[sl, None] - (z - Z0[sl, None]) * tdip
        xx = X[sl, None] + LN[sl, None] * (z - Z0[sl, None])
        zc = z - (xx * xx + yy * yy) / (2 * ps.RE)
        px, py, pz = cam.project(xx, yy, zc)
        rr2 = xx * xx + yy * yy + zc * zc
        dz = ((zhi[sl] - zlo[sl]) / K)[:, None]
        zr = z - Z0[sl, None]
        hsl = Hs[sl, None]
        prof = smoothstep(-4.0, 4.0, zr) * (np.exp(-np.maximum(zr - 2.0, 0) / hsl) + tail[0] * np.exp(-np.maximum(zr, 0) / tail[1]))
        if edge_boost > 0:
            prof = prof * (1.0 + edge_boost * np.exp(-np.abs(zr - 3.0) / 2.5))
        wgt = I[sl, None] * prof * ds[sl, None] * dz * (cam.F * cam.F) / rr2
        wgt = np.where(pz > 0.5, wgt, 0.0)
        geom = np.where(pz > 0.5, I[sl, None] * ds[sl, None] * dz * (cam.F * cam.F) / rr2, 0.0)
        crown = geom * smoothstep(25.0, 110.0, zr) * np.exp(-np.maximum(zr - 110.0, 0) / hi_scale)
        wr = crown * red
        wp = wgt * pinkamt[sl, None] * (1.0 - smoothstep(-2.0, 9.0, zr)) * 2.2
        wv = crown * violet
        ps._splat(acc, px.ravel(), py.ravel(), [wgt.ravel(), wr.ravel(), wp.ravel(), wv.ravel()], cam.w, cam.h)
    return [a.reshape(cam.h, cam.w).astype(F32) for a in acc]

def colorize2(layers, colors, soft=(2.0, 3.2), glow=(26, 0.30), crown_soft=(7, 14), pink_soft=None):
    """layers g, r, p, v -> RGB with custom colour vectors (dict keys g r p v)."""
    g, r, p, v = layers
    if crown_soft:
        r = ndi.gaussian_filter(r, crown_soft)
        v = ndi.gaussian_filter(v, crown_soft)
    if pink_soft:
        p = ndi.gaussian_filter(p, pink_soft)
    lin = (g[..., None] * np.asarray(colors['g'], F32) + r[..., None] * np.asarray(colors['r'], F32) +
           p[..., None] * np.asarray(colors['p'], F32) + v[..., None] * np.asarray(colors['v'], F32))
    sg = soft if isinstance(soft, (tuple, list)) else (soft, soft)
    lin = np.stack([ndi.gaussian_filter(lin[..., c], sg) for c in range(3)], -1)
    if glow and glow[1] > 0:
        lin = lin + glow[1] * ps.blur(lin, glow[0]) + glow[1] * 0.5 * ps.blur(lin, glow[0] * 3.5)
    return lin


def rridge(W_, seed, base, amp, lam):
    """ridged skyline profile (row index per column): sharp peaks with valleys, several scales"""
    def rd(sd, l0, l1):
        n = ps.fnoise1(W_, sd, beta=2.0, lmin=l0, lmax=l1)
        n = n / (np.abs(n).max() + 1e-6)
        return np.clip(1.0 - np.abs(n) * 1.1, 0, 1) ** 1.2
    a1 = rd(seed, lam * 0.5, lam * 3.0)
    a2 = rd(seed + 1, lam * 0.12, lam * 0.8)
    a3 = ps.fnoise1(W_, seed + 2, beta=2.2, lmin=10, lmax=lam * 0.12)
    return base - amp * (0.70 * a1 + 0.30 * a1 * a2 + 0.04 * a3)


def draw_spruce(dr, x, base, h, hw, nt, rng):
    """one spruce as a polygon: slender leader, tiers of drooping boughs with notches between them, short trunk"""
    dh = h / nt
    lean = rng.normal(0, 0.01) * h

    def side(sg):
        pts = []
        for k in range(nt):
            yt = base - h + (k + 1) * dh * (0.92 + 0.16 * rng.uniform())
            wk = hw * ((k + 1) / nt) ** 0.85 * rng.uniform(0.78, 1.12)
            xl = x + lean * (1 - (k + 1) / nt) * 0.0
            pts.append((xl + sg * wk, min(yt + dh * 0.28, base)))
            pts.append((xl + sg * wk * rng.uniform(0.30, 0.46), yt - dh * rng.uniform(0.05, 0.22)))
        return pts
    right = side(1)
    left = side(-1)
    top = (x + lean, base - h)
    tw = max(1.2, hw * 0.07)
    poly = [top] + right + [(x + tw, base), (x - tw, base)] + left[::-1]
    dr.polygon(poly, fill=255)


def forest_mask(rng, n, hmin, hmax, base_arr, hw_ratio, tiers, xs=None, clump=None, w=None, h=None):
    from PIL import Image, ImageDraw
    im = Image.new('L', (w or W, h or H), 0)
    dr = ImageDraw.Draw(im)
    order = []
    for i in range(n):
        x = rng.uniform(-30, (w or W) + 30) if xs is None else xs[i]
        if clump is not None and clump[int(np.clip(x, 0, (w or W) - 1))] < 0:
            continue
        h = rng.uniform(hmin, hmax)
        order.append((x, h, rng.uniform(*hw_ratio), int(rng.integers(*tiers))))
    for (x, h, r, nt) in order:
        base = float(base_arr[int(np.clip(x, 0, (w or W) - 1))]) + rng.uniform(-2, 5)
        draw_spruce(dr, x, base, h, h * r, nt, rng)
    return np.asarray(im, F32) / 255.0


