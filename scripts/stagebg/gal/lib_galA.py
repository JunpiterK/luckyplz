# -*- coding: utf-8 -*-
"""lib_galA - private helpers for batch galA (s022 s027 s032 s038 s042 s049 s054 s057).
Builds on galib (read-only). Work frame 1200x2400 linear RGB."""
import os
import sys
import numpy as np
from scipy import ndimage as ndi

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
from galib import *   # noqa

WORK = os.path.join(OUTDIR, "work", "galA")
os.makedirs(WORK, exist_ok=True)

_G = {}


def grids():
    if "g" not in _G:
        Y, X = np.mgrid[0:H, 0:W].astype(F32)
        _G["g"] = (X, Y)
    return _G["g"]


def lognoise(seed, amp, fmin, fmax, beta=2.4, aniso=(1.0, 1.0), rot=0.0, shape=(H, W)):
    return np.exp(amp * fn(shape, beta, seed, fmin=fmin, fmax=fmax, aniso=aniso, rot=rot)).astype(F32)


def sky_base(seed, tint=(0.0026, 0.0036, 0.0068), haze=0.010, haze_col=(0.85, 0.80, 0.80)):
    YY = (np.arange(H, dtype=F32) / H)[:, None]
    n1 = fn((H, W), 3.2, seed, fmin=1 / 700, fmax=1 / 18)
    n2 = fn((H, W), 3.0, seed + 1, fmin=1 / 900, fmax=1 / 120)
    n3 = fn((H, W), 2.2, seed + 2, fmin=1 / 60, fmax=1 / 4)
    sheets = np.exp(-np.abs(n1) / 0.45) * smoothstep(-0.3, 1.2, n2)
    cirrus = sheets * (0.55 + 0.45 * smoothstep(-1.0, 1.5, n3))
    base = np.array(tint, F32)[None, None, :] * np.ones((H, W, 1), F32)
    base += (cirrus * haze)[..., None] * np.array(haze_col, F32) * (0.45 + 1.1 * YY)[..., None]
    return base


def report(lin, sid, **kw):
    im = finish(lin, sid, **kw)
    a = np.asarray(im).astype(np.float32) / 255
    L = luma(a)
    print("%s mean %.3f lower35 %.3f max %.2f" % (sid, L.mean(), L[int(FH * .65):].mean(), L.max()), flush=True)
    return im


def project(xp, yp, cx, cy, pa, inc_deg):
    """galaxy-plane offsets (xp,yp) -> sky coords; pa = rotation of the plane x axis in the sky."""
    ca, sa = np.cos(pa), np.sin(pa)
    ci = np.cos(np.radians(inc_deg))
    return cx + xp * ca - yp * ci * sa, cy + xp * sa + yp * ci * ca


def sky_to_plane(X, Y, cx, cy, pa, inc_deg):
    ca, sa = np.cos(pa), np.sin(pa)
    ci = np.cos(np.radians(inc_deg))
    u, v = X - cx, Y - cy
    return u * ca + v * sa, (-u * sa + v * ca) / ci


def gal_stamp(img, x, y, re, q, pa, n, amp, col, soft=None, trunc=7.0, sub=None):
    """local sersic stamp added into img (h,w,3). Small and fast."""
    h, w = img.shape[:2]
    R = int(re * trunc + 4)
    xa, xb, ya, yb = int(max(x - R, 0)), int(min(x + R + 1, w)), int(max(y - R, 0)), int(min(y + R + 1, h))
    if xa >= xb or ya >= yb:
        return
    Yg, Xg = np.mgrid[ya:yb, xa:xb].astype(F32)
    dx, dy = Xg - x, Yg - y
    c, s = np.cos(pa), np.sin(pa)
    xr, yr = dx * c + dy * s, (-dx * s + dy * c) / q
    rr = np.sqrt(xr * xr + yr * yr) + 0.35
    bn = 2.0 * n - 1.0 / 3.0 + 0.009876 / n
    I = amp * np.exp(-bn * ((rr / re) ** (1.0 / n) - 1.0))
    if soft:
        I = I / (1.0 + I / soft)
    I = I * (1 - smoothstep(R * 0.7, R, np.sqrt(dx * dx + dy * dy)))
    if sub is not None:
        I = I * sub(Xg, Yg)
    img[ya:yb, xa:xb] += I[..., None].astype(F32) * np.asarray(col, F32)


def blobs(img, xs, ys, sig, flux, cols):
    """add gaussian blobs of per-blob sigma (arrays) - HII regions, knots, clusters."""
    h, w = img.shape[:2]
    for x, y, s, f, c in zip(xs, ys, sig, flux, cols):
        R = int(s * 4 + 2)
        xa, xb, ya, yb = int(max(x - R, 0)), int(min(x + R + 1, w)), int(max(y - R, 0)), int(min(y + R + 1, h))
        if xa >= xb or ya >= yb:
            continue
        Yg, Xg = np.mgrid[ya:yb, xa:xb].astype(F32)
        g = np.exp(-((Xg - x) ** 2 + (Yg - y) ** 2) / (2 * s * s)) / (2 * np.pi * s * s)
        img[ya:yb, xa:xb] += (f * g)[..., None] * np.asarray(c, F32)


def stars_from(dens, total, color, kind, rng, n, alpha=1.3, dyn=40.0, tint=0.5, blur_px=0.8, smooth_frac=0.55, smooth_sig=(1.8, 5.0)):
    """density image -> mixed smooth glow (unresolved) + resolved power-law stars, both sampled from dens."""
    xs, ys = sample_cdf(np.maximum(dens, 0), n, rng)
    g = star_layer(xs, ys, total * (1 - smooth_frac), color, kind, rng, alpha=alpha, dyn=dyn, tint=tint, blur_px=blur_px)
    sm = np.zeros((H, W, 3), F32)
    d = np.maximum(dens, 0)
    col = np.asarray(color, F32)
    sm = (0.5 * blur(d, smooth_sig[0]) + 0.5 * blur(d, smooth_sig[1]))[..., None] * col
    sm = sm * (total * smooth_frac / max(float(sm[..., 1].sum()) / max(col[1], 1e-6), 1e-9))
    return g + sm


def bg_spiral_gal(img, x, y, s, inc, pa, amp, col_disc, col_arm, rng, arms=2, pitch=0.35, knots=True):
    """a small but structured background spiral / irregular galaxy. s = scale radius px."""
    h, w = img.shape[:2]
    R = int(s * 5 + 4)
    xa, xb, ya, yb = int(max(x - R, 0)), int(min(x + R + 1, w)), int(max(y - R, 0)), int(min(y + R + 1, h))
    if xa >= xb or ya >= yb:
        return
    Yg, Xg = np.mgrid[ya:yb, xa:xb].astype(F32)
    dx, dy = Xg - x, Yg - y
    c, sn = np.cos(pa), np.sin(pa)
    ci = np.cos(inc)
    xr, yr = dx * c + dy * sn, (-dx * sn + dy * c) / max(ci, 0.12)
    rr = np.sqrt(xr * xr + yr * yr) + 0.3
    th = np.arctan2(yr, xr)
    ph = rng.uniform(0, 6.28)
    arm = 0.5 + 0.5 * np.cos(arms * (th - np.log(rr / s + 0.05) / pitch) + ph)
    disc = np.exp(-rr / s)
    bulge = np.exp(-(rr / (s * 0.28)) ** 1.1) * 1.4
    prof = amp * (disc * (0.45 + 0.9 * arm ** 2) * (1 + 0.0) + bulge * 0.7)
    edge = 1 - smoothstep(s * 3.2, s * 4.6, rr)
    prof = prof * edge
    col = np.asarray(col_disc, F32)[None, None, :] * (0.4 + 0.6 * bulge[..., None] / (bulge[..., None] + disc[..., None] * 0.5 + 1e-3)) + \
        np.asarray(col_arm, F32)[None, None, :] * (arm ** 2 * disc)[..., None] * 0.8
    if knots and s > 3:
        kn = np.zeros_like(prof)
        for _ in range(int(3 + s)):
            r_ = s * rng.uniform(0.4, 2.0)
            t_ = rng.uniform(0, 6.28)
            kx, ky = r_ * np.cos(t_), r_ * np.sin(t_) * ci
            kx, ky = x + kx * c - ky * sn, y + kx * sn + ky * c
            kn += rng.uniform(0.3, 1.2) * np.exp(-((Xg - kx) ** 2 + (Yg - ky) ** 2) / (2 * 0.8 ** 2)) * np.exp(-r_ / (2.0 * s))
        prof = prof + amp * 0.9 * kn * edge
    img[ya:yb, xa:xb] += (prof[..., None] * col).astype(F32)


def finish_all(lin, sid, **kw):
    return report(lin, sid, **kw)


def save_master(im, sid):
    pass  # finish() already saves OUTDIR/<sid>.png


def pts_layer(xs, ys, total, color, kind, rng, alpha=1.3, dyn=40.0, tint=0.5, smooth_frac=0.5, smooth_sig=(1.6, 4.5), blur_px=0.8, weights=None):
    """particles -> resolved power-law grain (1-sf) + unresolved smooth glow (sf, multi-sigma blur of the same points)."""
    out = star_layer(xs, ys, total * (1 - smooth_frac), color, kind, rng, alpha=alpha, dyn=dyn, tint=tint, blur_px=blur_px, weight=weights) if smooth_frac < 1 else 0
    if smooth_frac > 0:
        col = np.asarray(color, F32)
        n = len(xs)
        im = np.zeros((H, W, 1), F32)
        cols = np.ones((n, 3), F32) if weights is None else np.repeat(np.asarray(weights, F32)[:, None], 3, 1)
        tmp = np.zeros((H, W, 3), F32)
        splat(tmp, xs, ys, cols)
        base = tmp[..., 0]
        sm = sum(blur(base, s) for s in smooth_sig) / len(smooth_sig)
        sm = sm * (total * smooth_frac / max(float(base.sum()), 1e-9))
        out = out + sm[..., None] * col * (1.0 / max(col[1], 1e-6) * 0 + 1.0)
    return out


def grade_save(lin, sid, **kw):
    np.save(os.path.join(WORK, sid + "_lin.npy"), lin.astype(F32))
    return regrade_lin(sid, **kw)


def regrade_lin(sid, **kw):
    lin = np.load(os.path.join(WORK, sid + "_lin.npy"))
    fl = kw.pop("floor", 0.004)
    lin = lin + np.array([0.8, 0.95, 1.3], F32) * fl
    a = dict(exposure=1.6, bloom_amt=0.10, bloom_thr=0.9, sat=1.08, seed=int(sid[1:]))
    a.update(kw)
    return report(lin, sid, **a)


def crop(sid, box, name=None, scale=2):
    from PIL import Image
    im = Image.open(os.path.join(OUTDIR, sid + ".png"))
    c = im.crop(box)
    c = c.resize((c.width * scale, c.height * scale), Image.LANCZOS)
    p = os.path.join(WORK, (name or "c_" + sid) + ".png")
    c.save(p)
    return p


def noise1d(n, seed, scales, amps):
    """smooth 1D noise (catmull-rom through random knots), scales in samples."""
    rng = np.random.default_rng(seed)
    out = np.zeros(n)
    for s, a in zip(scales, amps):
        k = max(int(round(n / s)), 3)
        c = rng.standard_normal(k + 3)
        xs = np.linspace(0, k, n, endpoint=False)
        i = xs.astype(int)
        f = xs - i
        p0, p1, p2, p3 = c[i], c[i + 1], c[i + 2], c[i + 3]
        out += a * (p1 + 0.5 * f * (p2 - p0 + f * (2 * p0 - 5 * p1 + 4 * p2 - p3 + f * (3 * (p1 - p2) + p3 - p0))))
    return out


def curve_particles(pts, widths, n, rng, seed, falloff=0.8, clump=1.3, wander=10.0, nt=4096, cscales=(120, 40, 12), root=0.0):
    """n star particles scattered about a smooth curve. returns xs, ys, t."""
    from scipy.interpolate import CubicSpline
    P = np.asarray(pts, float)
    tt = np.linspace(0, 1, len(P))
    sx, sy = CubicSpline(tt, P[:, 0]), CubicSpline(tt, P[:, 1])
    tg = np.linspace(0, 1, nt)
    wg = np.interp(tg, tt, widths)
    dens = (1 - tg * 0.92) ** falloff * np.exp(clump * noise1d(nt, seed, cscales, (1.0, 0.8, 0.6)))
    if root > 0:
        dens = dens * smoothstep(0.0, root, tg)
    cdf = np.cumsum(dens); cdf /= cdf[-1]
    ti = np.minimum(np.searchsorted(cdf, rng.random(n)), nt - 1)
    t = tg[ti] + (rng.random(n) - 0.5) / nt
    x, y = sx(t), sy(t)
    dx, dy = sx(t, 1), sy(t, 1)
    nrm = np.hypot(dx, dy) + 1e-9
    nx, ny = -dy / nrm, dx / nrm
    lat = (wander * noise1d(nt, seed + 5, (400, 120), (1.0, 0.5)))[ti]
    off = rng.standard_normal(n) * wg[ti] * 0.55 + lat
    # thin core strand in the same tail
    return x + nx * off, y + ny * off, t


def field_blobs(dens, n, rng, sig=(1.5, 5.0), flux=(0.5, 3.0), color=(1.0, 0.4, 0.55), cjit=0.2, img=None, gain=1.0):
    xs, ys = sample_cdf(np.maximum(dens, 0), n, rng)
    if img is None:
        img = np.zeros((H, W, 3), F32)
    s = np.exp(rng.uniform(np.log(sig[0]), np.log(sig[1]), n))
    f = np.exp(rng.uniform(np.log(flux[0]), np.log(flux[1]), n)) * gain * s ** 1.0
    cols = [np.clip(np.asarray(color, F32) * (1 + cjit * rng.standard_normal(3)).astype(F32), 0, 1.5) for _ in range(n)]
    blobs(img, xs, ys, s, f, cols)
    return img
