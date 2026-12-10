# -*- coding: utf-8 -*-
"""lib_skyA.py - shared helpers for batch skyA (s025 s030 s035 s040 s045 s050 s055 s060).

Builds on photoscape.py (read-only, director's module). Everything here works at 2x (1200x2400) in linear light.

  cached()            npy cache under out/work/skyA
  ground_rays()       exact ray / ground-plane intersection for a pitched pinhole camera -> world X, Y(depth), valid
  tile()/sample()     world-space tiled noise textures with footprint-aware fade (no aliasing in the distance)
  paint_spruce()      one conifer silhouette (tiered, ragged boughs, leaning, spire) into a coverage mask
  forest_row()        a row of trees at one depth
  colorize2()         aurora radiance -> linear RGB with custom colours
  star_sky()          power-law stars + optional faint Milky Way strip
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
WORK = os.path.join(ps.OUT, 'work', 'skyA')
os.makedirs(WORK, exist_ok=True)
smoothstep = ps.smoothstep


def cached(name, fresh, fn):
    p = os.path.join(WORK, name + '.npy')
    if not fresh and os.path.exists(p):
        return np.load(p)
    a = fn()
    np.save(p, a)
    return a


# --------------------------------------------------------------------------- ground
def ground_rays(cam, camh):
    """world X (right), Y (depth along the horizontal view axis) and validity for every pixel whose ray hits the
    plane Z = -camh. Earth curvature ignored (fine within a few km)."""
    h, w = cam.h, cam.w
    xs = ((np.arange(w) + 0.5 - w / 2.0) / cam.F)[None, :]
    ys = ((h / 2.0 - (np.arange(h) + 0.5)) / cam.F)[:, None]
    den = cam.sp + ys * cam.cp                       # Z component per unit zc
    ok = den < -1e-5
    zc = np.where(ok, -camh / np.where(ok, den, -1.0), 0.0)
    Y = zc * (cam.cp - ys * cam.sp)
    X = xs * zc
    return (X * np.ones_like(Y)).astype(F32), (Y * np.ones((1, w))).astype(F32), (ok & np.ones((1, w), bool))


_TILES = {}


def tile(seed, n=1024, beta=2.2, lmin=2.0, lmax=None, aniso=(1.0, 1.0)):
    k = (seed, n, beta, lmin, lmax, aniso)
    if k not in _TILES:
        _TILES[k] = ps.fnoise2((n, n), seed, beta=beta, lmin=lmin, lmax=lmax, aniso=aniso)
    return _TILES[k]


def sample(t, X, Y, lam, fp, lmin=2.5):
    """sample tiled noise `t` (n x n samples cover `lam` metres... world units) at world (X, Y).
    Returns value * amplitude-fade, where the fade removes the texture once one pixel footprint `fp` (world units
    per pixel) approaches the feature size (lam / n * 2)."""
    n = t.shape[0]
    u = (Y / lam) * n
    v = (X / lam) * n
    val = ndi.map_coordinates(t, [u % n, v % n], order=1, mode='wrap')
    feat = lam / n * 2.5                              # smallest feature in the tile (lmin ~ 2.5 samples)
    a = 1.0 - smoothstep(0.4, 1.3, fp / feat)
    return val * a


# --------------------------------------------------------------------------- conifers
def paint_spruce(mask, x, base_y, height, rng, width=0.14, lean=0.0, tiers=None, droop=0.55, dense=1.0, rag=0.16):
    """paint one spruce (coverage 0..1, max-combined) into mask[h, w]. x/base_y/height in pixels (x centre).
    width = half-width of the crown at the base as a fraction of height (0.10-0.18 for taiga spruce)."""
    h, w = mask.shape
    y0 = int(max(0, math.floor(base_y - height)))
    y1 = int(min(h - 1, base_y))
    if y1 <= y0 or x < -height or x > w + height:
        return
    ys = np.arange(y0, y1 + 1)
    u = np.clip((ys - (base_y - height)) / float(height), 0, 1)           # 0 tip .. 1 base
    if tiers is None:
        tiers = int(np.clip(height / 11.0, 6, 34))
    ph = rng.uniform(0, 1)
    env = width * height * u ** 0.86
    env = np.maximum(env, 0.55 + 0.5 * np.minimum(u / 0.05, 1.0))          # slender leader on top
    sub = (u * tiers + ph) % 1.0
    tier_w = 0.50 + 0.50 * sub ** droop        # boughs droop: widest at the lower end of each tier, then a step back
    tid = np.clip(np.floor(u * tiers + ph).astype(int), 0, tiers + 3)
    rl = rng.uniform(0.72, 1.12, tiers + 5)
    rr = rng.uniform(0.72, 1.12, tiers + 5)
    n = ys.size
    rag_l = 1.0 + rag * rng.normal(size=n)
    rag_r = 1.0 + rag * rng.normal(size=n)
    gap_l = np.where((rng.uniform(size=n) < 0.10) & (u > 0.35), rng.uniform(0.35, 0.8, n), 1.0)
    gap_r = np.where((rng.uniform(size=n) < 0.10) & (u > 0.35), rng.uniform(0.35, 0.8, n), 1.0)
    hl = np.maximum(env * tier_w * rl[tid] * rag_l * gap_l * dense, 0.5)
    hr = np.maximum(env * tier_w * rr[tid] * rag_r * gap_r * dense, 0.5)
    cx = x + lean * (1 - u) * height * 0.10 + 0.012 * height * np.sin(u * 5.0 + rng.uniform(0, 6))
    xl, xr = cx - hl, cx + hr
    fade = np.clip((base_y - ys) / (0.035 * height + 2.0), 0, 1)              # buried in snow at the foot
    for i, y in enumerate(ys):
        a, b = int(math.floor(xl[i])), int(math.floor(xr[i]))
        if b < 0 or a >= w:
            continue
        row = mask[y]
        f = fade[i]
        row[max(a, 0):min(b, w - 1) + 1] = np.maximum(row[max(a, 0):min(b, w - 1) + 1], f)
        if a >= 0:
            row[a] = max(row[a], f * (1 - (xl[i] - a)))
        if b < w:
            row[b] = max(row[b], f * (xr[i] - b))


def forest_row(shape, seed, y_base, h_range, x_range=None, spacing=(0.10, 0.30), width=(0.24, 0.34), base_jitter=0.0,
               lean=0.25, skip=None, dense=(0.9, 1.05)):
    """a row of spruces with irregular spacing. y_base may be a number or a function(x)->row (ground line)."""
    h, w = shape
    rng = np.random.default_rng(seed)
    mask = np.zeros(shape, F32)
    x0, x1 = x_range or (-0.05 * w, 1.05 * w)
    x = x0
    trees = []
    while x < x1:
        hh = rng.uniform(*h_range) * (1.0 + 0.0 * rng.normal())
        # height varies in clusters
        yb = y_base(x) if callable(y_base) else y_base
        yb = yb + base_jitter * rng.normal()
        trees.append((x, yb, hh, rng.uniform(*width), rng.normal() * lean, rng.uniform(*dense)))
        x += hh * rng.uniform(*spacing)
    # paint far-to-near by base so overlaps are consistent (silhouette union anyway)
    for (tx, yb, hh, wd, ln, dn) in trees:
        if skip and skip(tx):
            continue
        paint_spruce(mask, tx, yb, hh, rng, width=wd, lean=ln, dense=dn)
    return mask


# --------------------------------------------------------------------------- colour
def colorize2(layers, colors, soft=(2.0, 3.2), glow=(26, 0.30), crown_soft=(7, 14)):
    """layers g, r, p, v -> RGB with custom colour vectors (dict keys g r p v)."""
    g, r, p, v = layers
    if crown_soft:
        r = ndi.gaussian_filter(r, crown_soft)
        v = ndi.gaussian_filter(v, crown_soft)
    lin = (g[..., None] * np.asarray(colors['g'], F32) + r[..., None] * np.asarray(colors['r'], F32) +
           p[..., None] * np.asarray(colors['p'], F32) + v[..., None] * np.asarray(colors['v'], F32))
    sg = soft if isinstance(soft, (tuple, list)) else (soft, soft)
    lin = np.stack([ndi.gaussian_filter(lin[..., c], sg) for c in range(3)], -1)
    if glow and glow[1] > 0:
        lin = lin + glow[1] * ps.blur(lin, glow[0]) + glow[1] * 0.5 * ps.blur(lin, glow[0] * 3.5)
    return lin


def blur_mask(m, s=0.7):
    return ndi.gaussian_filter(m, s)


def dither_rows(a):
    return a


def horizon_row_mask(cam):
    return np.arange(cam.h)[:, None] < cam.yh


# --------------------------------------------------------------------------- aurora (curtain2)
def _lognoise(n, seed, step, bands, weights):
    """sum of 1/f-ish noise bands (wavelengths in km), exponentiated -> positive field with ray bundles"""
    s = np.zeros(n, F32)
    for i, ((lo, hi), wgt) in enumerate(zip(bands, weights)):
        s += wgt * ps.fnoise1(n, seed + 31 * i, beta=1.0, lmin=lo / step, lmax=hi / step)
    return s


def curtain2(cam, pts, seed, bright=1.0, z0=100.0, hs=(18.0, 60.0), dip=12.0,
             wiggle=((45.0, 7.0), (11.0, 1.6), (3.0, 0.35)), rays=None, ray_depth=0.8, gaps=0.0,
             pink=0.6, red=0.05, violet=0.0, hi_scale=80.0, tail=(0.06, 60.0), env=None, px_step=1.15, kmax=1500,
             edge_boost=0.0, quiet=False):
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
    rfield = np.exp(1.7 * rl) / np.exp(1.7 * rl).mean()
    depth = ray_depth * (0.35 + 0.65 * smoothstep(-0.9, 0.9, ps.fnoise1(n, seed + 7, beta=2.0, lmin=30 / step, lmax=260 / step)))
    I = bright * np.exp(0.55 * big + 0.40 * mid) * (1.0 - depth + depth * rfield)
    if gaps > 0:
        gp = smoothstep(0.7, 1.6, ps.fnoise1(n, seed + 8, beta=1.6, lmin=3 / step, lmax=25 / step))
        I = I * (1.0 - gaps * gp)
    if env is not None:
        I = I * env(np.linspace(0, 1, n)).astype(F32)
    Hs = hs[0] + (hs[1] - hs[0]) * smoothstep(-1.3, 1.3, 0.6 * mid2 + 0.6 * fine2)
    Z0 = z0 + 4.0 * mid3
    rg = np.hypot(P[:, 0], P[:, 1])
    r3 = np.sqrt(rg * rg + z0 * z0)
    ds_want = px_step * r3 / cam.F
    u = np.concatenate([[0], np.cumsum(step / ds_want[:-1])])
    ns = int(u[-1])
    si = np.interp(np.arange(ns), u, np.arange(n))

    def at(a):
        return np.interp(si, np.arange(n), a)

    X, Y, I, Hs, Z0 = at(P[:, 0]), at(P[:, 1]), at(I), at(Hs), at(Z0)
    ds = np.interp(si, np.arange(n), ds_want)
    tdip = math.tan(math.radians(dip))

    def proj(z):
        yy = Y - (z - Z0) * tdip
        zc = z - (X * X + yy * yy) / (2 * ps.RE)
        px, py, pz = cam.project(X, yy, zc)
        return px, py, pz, np.sqrt(X * X + yy * yy + zc * zc)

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
    X, Y, I, Hs, Z0, ds, zlo, zhi, r0 = [a[keep] for a in (X, Y, I, Hs, Z0, ds, zlo, zhi, r0)]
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
        xx = np.broadcast_to(X[sl, None], z.shape)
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


def project_ground(cam, camh, X, Y, Z=0.0):
    """screen position of world point (X, Y, Z above the ground) for a camera camh above the ground."""
    Zw = Z - camh
    zc = Y * cam.cp + Zw * cam.sp
    yc = -Y * cam.sp + Zw * cam.cp
    zc = np.maximum(zc, 1e-3)
    return cam.w / 2.0 + cam.F * X / zc, cam.h / 2.0 - cam.F * yc / zc


def tree_stand(cam, camh, seed, d_range, x_range, hm_range, width=(0.11, 0.17), count=None, density=1.0, lean=0.35,
               clear=None, skip=None, dense=(0.92, 1.05), tiers_per_px=11.0, rel=False):
    """a stand of spruces placed in world coordinates (metres): d = depth, X = lateral. Returns coverage mask (h, w).
    clear(X, d) -> True removes a tree (to open a clearing)."""
    rng = np.random.default_rng(seed)
    mask = np.zeros((cam.h, cam.w), F32)
    area = (d_range[1] - d_range[0]) * (x_range[1] - x_range[0])
    n = count or int(area * density)
    ds = rng.uniform(d_range[0], d_range[1], n)
    xs = rng.uniform(x_range[0], x_range[1], n)
    if rel:
        xs = xs * ds
    order = np.argsort(-ds)                       # far first
    for i in order:
        d, X = ds[i], xs[i]
        if clear is not None and clear(X, d):
            continue
        hm = rng.uniform(*hm_range)
        px, pyb = project_ground(cam, camh, X, d, 0.0)
        _, pyt = project_ground(cam, camh, X, d, hm)
        hh = float(pyb - pyt)
        if hh < 3 or px < -0.4 * hh or px > cam.w + 0.4 * hh or pyt > cam.h:
            continue
        paint_spruce(mask, float(px), float(pyb), hh, rng, width=rng.uniform(*width), lean=rng.normal() * lean,
                     dense=rng.uniform(*dense), tiers=int(np.clip(hh / tiers_per_px, 6, 36)))
    return mask


def top_light(mask, depth_px=3, sigma=0.8):
    """snow-laden upper edges of boughs: pixels whose neighbour `depth_px` above is empty"""
    up = np.zeros_like(mask)
    up[depth_px:] = mask[:-depth_px]
    e = np.clip(mask - up, 0, 1)
    return ndi.gaussian_filter(e, sigma)


def paint_spruce_persp(mask, cam, camh, X, d, Hm, rng, width=0.14, droop=0.55, dense=1.0, rag=0.10, tier_m=0.55,
                       lean=0.0):
    """perspective-correct spruce standing at world (X, d) on the ground, Hm metres tall, seen by a (strongly
    pitched) pinhole camera: every image row cuts the crown at its true height, so verticals converge on the zenith."""
    h, w = mask.shape
    F, cp, sp = cam.F, cam.cp, cam.sp
    px0, pyb = project_ground(cam, camh, X, d, 0.0)
    _, pyt = project_ground(cam, camh, X, d, Hm)
    pyt, pyb = float(pyt), float(pyb)
    if pyb < 0 and pyt < 0:
        return
    y0, y1 = int(max(0, math.floor(min(pyt, pyb)))), int(min(h - 1, math.ceil(max(pyt, pyb))))
    if y1 <= y0:
        return
    ys = np.arange(y0, y1 + 1) + 0.5
    v = (h / 2.0 - ys)
    Zw = d * (F * sp + v * cp) / (F * cp - v * sp)                    # height above camera at each row
    z = Zw + camh                                                      # height above ground
    zc = d * cp + Zw * sp
    ok = (z >= 0) & (z <= Hm) & (zc > 0.05)
    u = np.clip(1.0 - z / Hm, 0, 1)                                    # 0 tip .. 1 base
    tiers = max(6, int(Hm / tier_m))
    ph = rng.uniform(0, 1)
    env = width * Hm * u ** 0.86
    env = np.maximum(env, 0.05 + 0.05 * np.minimum(u / 0.05, 1.0))
    sub = (u * tiers + ph) % 1.0
    tier_w = 0.50 + 0.50 * sub ** droop
    tid = np.clip(np.floor(u * tiers + ph).astype(int), 0, tiers + 3)
    rl = rng.uniform(0.72, 1.12, tiers + 5)
    rr = rng.uniform(0.72, 1.12, tiers + 5)
    n = ys.size
    rag_l = 1.0 + rag * 1.6 * ndi.gaussian_filter1d(rng.normal(size=n), 1.6)
    rag_r = 1.0 + rag * 1.6 * ndi.gaussian_filter1d(rng.normal(size=n), 1.6)
    gl = np.where((rng.uniform(size=n) < 0.10) & (u > 0.35), rng.uniform(0.35, 0.8, n), 1.0)
    gr = np.where((rng.uniform(size=n) < 0.10) & (u > 0.35), rng.uniform(0.35, 0.8, n), 1.0)
    hl = np.maximum(env * tier_w * rl[tid] * rag_l * gl * dense, 0.02)
    hr = np.maximum(env * tier_w * rr[tid] * rr[tid] ** 0 * rag_r * gr * dense, 0.02)
    xc = X + lean * (1 - u) * Hm * 0.04 + 0.012 * Hm * np.sin(u * 5.0 + rng.uniform(0, 6))
    xl = w / 2.0 + F * (xc - hl) / np.maximum(zc, 0.05)
    xr = w / 2.0 + F * (xc + hr) / np.maximum(zc, 0.05)
    fade = np.clip(z / (0.035 * Hm + 0.15), 0, 1)
    for i, y in enumerate(ys.astype(int)):
        if not ok[i]:
            continue
        a, b = int(math.floor(xl[i])), int(math.floor(xr[i]))
        if b < 0 or a >= w:
            continue
        row = mask[y]
        f = fade[i]
        a2, b2 = max(a, 0), min(b, w - 1)
        row[a2:b2 + 1] = np.maximum(row[a2:b2 + 1], f)
        if a >= 0:
            row[a] = max(row[a], f * (1 - (xl[i] - a)))
        if b < w:
            row[b] = max(row[b], f * (xr[i] - b))


# --------------------------------------------------------------------------- ray bundles (painted pillars)
def ray_bundles(h, w, seed, vp, clusters, base_fn, n_rays=2400, len_rng=(120, 1000), sigma=(0.9, 2.6), top_decay=3.0,
                sway=3.0, bright=1.0, pink=0.5, power=1.6):
    """aurora pillars painted as hundreds of thin rays that all lean toward vanishing point vp (px). clusters = list of
    (centre_x, spread_px, weight, length_scale). base_fn(x_px) -> y_px of the lower border. Returns (g, p) float32 maps."""
    rng = np.random.default_rng(seed)
    G = np.zeros(h * w, np.float64)
    P = np.zeros(h * w, np.float64)
    cw = np.array([c[2] for c in clusters], float)
    cw /= cw.sum()
    for i in range(n_rays):
        k = rng.choice(len(clusters), p=cw)
        cx, spr, _, ls = clusters[k]
        bx = cx + spr * rng.normal() * (0.6 + 0.8 * rng.random())
        yb = float(base_fn(bx)) + rng.normal(0, 6.0)
        ln = ls * rng.uniform(*len_rng) * (rng.random() ** 0.8)
        ln = max(ln, 30.0)
        br = bright * (rng.random() ** power) * rng.uniform(0.5, 1.4) + 0.02
        sg = rng.uniform(*sigma)
        n = int(min(ln * 1.15, yb + 4))
        if n < 8:
            continue
        s = np.arange(n) / ln
        ys = yb - np.arange(n)
        # lean toward the vanishing point
        t = (yb - ys) / max(yb - vp[1], 1.0)
        xs = bx + (vp[0] - bx) * t + sway * np.sin(s * rng.uniform(2, 7) + rng.uniform(0, 6.3)) * s
        prof = (1 - np.exp(-s / 0.07)) * np.exp(-np.maximum(s, 0) * top_decay) * np.where(s > 1.0, np.exp(-(s - 1.0) * 14), 1.0)
        # dim when a ray crosses dark gaps: tiny flicker along its length
        prof = prof * (0.80 + 0.20 * np.sin(s * rng.uniform(15, 40) + rng.uniform(0, 6)))
        a = br * prof
        pk = pink * np.exp(-np.arange(n) / 22.0)
        sgy = sg * (1.0 + 0.9 * np.clip(s, 0, 1))
        for dxo in (-1, 0, 1):
            pass
        half = int(max(3, math.ceil(3.0 * sg * 2.0)))
        x0 = np.floor(xs).astype(int)
        for dx in range(-half, half + 1):
            xi = x0 + dx
            wgt = np.exp(-0.5 * ((xi + 0.5 - xs) / sgy) ** 2) / (sgy * 2.5066)
            ok = (xi >= 0) & (xi < w) & (ys >= 0) & (ys < h)
            if not ok.any():
                continue
            idx = (ys[ok].astype(int) * w + xi[ok])
            np.add.at(G, idx, (a * wgt)[ok])
            np.add.at(P, idx, (a * wgt * pk)[ok])
    return G.reshape(h, w).astype(F32), P.reshape(h, w).astype(F32)
