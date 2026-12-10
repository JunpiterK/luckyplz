# -*- coding: utf-8 -*-
"""galib - toolkit for photographic galaxy backdrops (numpy/scipy/Pillow only).

Work frame is 1200x2400 linear float32 RGB (H,W,3); finish() grades, downsamples (Lanczos) to 600x1200.

Pieces
  noise     fn()           FFT power-law noise (periodic), anisotropic, rotatable
  sampling  sample_cdf()   draw points from a density image
  stars     splat(), star_layer() (power-law grain), field_stars() (foreground, PSF + spikes),
            bg_galaxies(), globulars()
  shapes    sersic(), ribbon()
  finish    finish()
"""
import os
import numpy as np
import scipy.fft as sfft
from scipy import ndimage as ndi
from PIL import Image

F32 = np.float32
W, H = 1200, 2400
FW, FH = 600, 1200
OUTDIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "out")


# --------------------------------------------------------------------------- basics
def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a + 1e-12), 0, 1)
    return (t * t * (3 - 2 * t)).astype(F32)


def blur(a, s):
    if a.ndim == 2:
        return ndi.gaussian_filter(a, s, mode="constant")
    return np.stack([ndi.gaussian_filter(a[..., c], s, mode="constant") for c in range(a.shape[-1])], -1)


def luma(a):
    return 0.2126 * a[..., 0] + 0.7152 * a[..., 1] + 0.0722 * a[..., 2]


def rgb(*c):
    return np.array(c, F32)


def fn(shape, beta=2.5, seed=0, fmin=0.0, fmax=0.5, aniso=(1.0, 1.0), rot=0.0):
    """unit-variance noise with spectrum f^-beta. Periodic in both axes.
    aniso=(ay,ax) >1 => features elongated along that axis. rot rotates the anisotropy axes (radians)."""
    rng = np.random.default_rng(seed)
    w = rng.standard_normal(shape).astype(F32)
    Fk = sfft.rfft2(w, workers=-1)
    fy = np.fft.fftfreq(shape[0]).astype(F32)[:, None]
    fx = np.fft.rfftfreq(shape[1]).astype(F32)[None, :]
    c, s = np.cos(rot), np.sin(rot)
    gy = (c * fy + s * fx) * aniso[0]
    gx = (-s * fy + c * fx) * aniso[1]
    f = np.sqrt(gy * gy + gx * gx).astype(F32)
    f0 = max(fmin, 1.0 / max(shape))
    amp = np.maximum(f, f0 * 0.5) ** (-beta / 2.0)
    amp = amp * np.exp(-(f / fmax) ** 4)
    if fmin > 0:
        amp = amp * (1 - np.exp(-(f / fmin) ** 2))
    amp = amp.astype(F32)
    amp[0, 0] = 0
    o = sfft.irfft2(Fk * amp, s=shape, workers=-1).astype(F32)
    o -= o.mean()
    o /= o.std() + 1e-9
    return o


def thread(n, w=0.22):
    """contour-line filaments of a gaussian noise field: 1 on the zero crossings, 0 away."""
    return np.exp(-(n / w) ** 2 * 0.5).astype(F32)


def sample_cdf(dens, n, rng):
    """draw n points (x,y float, pixel units, jittered) from a 2D density image."""
    f = dens.ravel().astype(np.float64)
    c = np.cumsum(f)
    c /= c[-1]
    idx = np.searchsorted(c, rng.random(n))
    idx = np.minimum(idx, f.size - 1)
    h, w = dens.shape
    y, x = idx // w, idx % w
    return x + rng.random(n) - 0.5, y + rng.random(n) - 0.5


def bsample(img, xs, ys, order=1):
    return ndi.map_coordinates(img, [ys, xs], order=order, mode="nearest")


# --------------------------------------------------------------------------- colour
def kelvin(T):
    """approx linear rgb of a blackbody, max-normalised."""
    T = np.asarray(T, np.float64) / 100.0
    r = np.where(T <= 66, 255.0, 329.7 * np.power(np.maximum(T - 60, 1e-3), -0.1332))
    g = np.where(T <= 66, 99.47 * np.log(np.maximum(T, 1e-3)) - 161.1,
                 288.1 * np.power(np.maximum(T - 60, 1e-3), -0.0755))
    b = np.where(T >= 66, 255.0, np.where(T <= 19, 0.0, 138.5 * np.log(np.maximum(T - 10, 1e-3)) - 305.0))
    c = (np.stack([r, g, b], -1).clip(0, 255) / 255.0) ** 2.2
    return (c / c.max(-1, keepdims=True)).astype(F32)


def star_temps(n, rng, kind="field"):
    u = rng.random(n)
    if kind == "young":
        return np.where(u < 0.15, rng.uniform(5200, 7000, n), np.where(u < 0.7, rng.uniform(7500, 11000, n), rng.uniform(11000, 24000, n)))
    if kind == "old":
        return np.where(u < 0.5, rng.uniform(3600, 5000, n), rng.uniform(5000, 6600, n))
    return np.where(u < 0.35, rng.uniform(3200, 4800, n), np.where(u < 0.75, rng.uniform(4800, 6500, n),
                    np.where(u < 0.93, rng.uniform(6500, 9500, n), rng.uniform(9500, 20000, n))))


# --------------------------------------------------------------------------- splatting
def splat(img, xs, ys, cols):
    """bilinear sub-pixel splat. cols (n,3)."""
    h, w = img.shape[:2]
    x0, y0 = np.floor(xs).astype(np.int64), np.floor(ys).astype(np.int64)
    fx, fy = (xs - x0).astype(F32), (ys - y0).astype(F32)
    for dx, dy, wt in ((0, 0, (1 - fx) * (1 - fy)), (1, 0, fx * (1 - fy)), (0, 1, (1 - fx) * fy), (1, 1, fx * fy)):
        xi, yi = x0 + dx, y0 + dy
        ok = (xi >= 0) & (xi < w) & (yi >= 0) & (yi < h)
        flat = yi[ok] * w + xi[ok]
        for c in range(3):
            img[..., c] += np.bincount(flat, weights=(cols[ok, c] * wt[ok]), minlength=h * w).astype(F32).reshape(h, w)


def powerlaw_flux(n, rng, alpha=1.15, fmin=1.0, fmax=300.0):
    u = rng.random(n)
    # inverse CDF of truncated pareto N(>f) ~ f^-alpha
    a = fmin ** -alpha
    b = fmax ** -alpha
    return (a - u * (a - b)) ** (-1.0 / alpha)


def star_layer(xs, ys, total_flux, color_rgb, kind, rng, alpha=1.15, dyn=300.0, weight=None, tint=0.55,
               shape=(H, W), blur_px=0.8, sat_cap=None):
    """a resolved-star grain layer: n points with power-law fluxes summing to total_flux.
    color_rgb: (3,) base colour or None (pure blackbody colours); tint: how strongly random temperatures colour them."""
    n = len(xs)
    fl = powerlaw_flux(n, rng, alpha, 1.0, dyn)
    if weight is not None:
        fl = fl * weight
    fl = fl * (total_flux / fl.sum())
    cols = kelvin(star_temps(n, rng, kind))
    if color_rgb is not None:
        cols = (1 - tint) * np.asarray(color_rgb, F32)[None, :] + tint * cols
    img = np.zeros(shape + (3,), F32)
    splat(img, xs, ys, cols * fl[:, None])
    return blur(img, blur_px)


def _stamp(img, x, y, rgbv, flux, sig, halo=0.0, hr=6.0):
    R = int(max(5 * sig, hr * 2.5 if halo > 0 else 0)) + 2
    h, w = img.shape[:2]
    x0, y0 = int(round(x)), int(round(y))
    xa, xb, ya, yb = max(x0 - R, 0), min(x0 + R + 1, w), max(y0 - R, 0), min(y0 + R + 1, h)
    if xa >= xb or ya >= yb:
        return
    Y, X = np.mgrid[ya:yb, xa:xb].astype(F32)
    r2 = (X - x) ** 2 + (Y - y) ** 2
    p = np.exp(-r2 / (2 * sig * sig)) / (2 * np.pi * sig * sig)
    if halo > 0:
        p = p + halo * (1.0 / (1.0 + r2 / (hr * hr)) ** 1.7) / (np.pi * hr * hr) * 0.6
    img[ya:yb, xa:xb] += (flux * p)[..., None] * rgbv[None, None, :]


def _spikes(img, x, y, rgbv, flux, L, ang, sig):
    """four thin diffraction spikes at angle ang (same for every star), soft falloff, with sub-line sampling."""
    h, w = img.shape[:2]
    t = np.arange(-int(L), int(L) + 1, dtype=F32)
    for k in range(2):
        a = ang + k * np.pi / 2
        ca, sa = np.cos(a), np.sin(a)
        # line pixels: paint along the line with a 3px-wide gaussian cross-section
        for off in (-1.0, 0.0, 1.0):
            wgt = np.exp(-off * off / (2 * (0.55 * sig + 0.35) ** 2))
            px = x + t * ca - off * sa
            py = y + t * sa + off * ca
            prof = flux * 0.55 * wgt / (1.0 + (np.abs(t) / (0.8 + 0.5 * sig)) ** 1.35) * np.exp(-np.abs(t) / (0.55 * L))
            ix, iy = np.round(px).astype(int), np.round(py).astype(int)
            ok = (ix >= 0) & (ix < w) & (iy >= 0) & (iy < h)
            for c in range(3):
                np.add.at(img[..., c], (iy[ok], ix[ok]), prof[ok] * rgbv[c] * 0.35)


def field_stars(seed, n=30000, fmin=0.0016, alpha=1.25, fmax=6.0, density=None, spike_ang=0.0, n_spike=4,
                spike_flux=2.2, flux_gain=1.0, shape=(H, W), zone=None, bright_gain=1.0):
    """foreground Milky Way stars: steep power law of sub-pixel to bright, blackbody colours.
    density: optional (h,w) 0..1 acceptance map."""
    rng = np.random.default_rng(seed)
    h, w = shape
    m = int(n * 1.6)
    xs, ys = rng.random(m) * w, rng.random(m) * h
    if density is not None:
        keep = rng.random(m) < density[ys.astype(int).clip(0, h - 1), xs.astype(int).clip(0, w - 1)]
        xs, ys = xs[keep][:n], ys[keep][:n]
    k = len(xs)
    u = np.maximum(rng.random(k), 1e-5)
    fl = np.minimum(fmin / u ** (1.0 / alpha), fmax) * flux_gain
    cols = kelvin(star_temps(k, rng))
    cols = 0.30 * np.array([1, 1, 1], F32) + 0.70 * cols
    img = np.zeros(shape + (3,), F32)
    small = fl < 0.02
    splat(img, xs[small], ys[small], cols[small] * fl[small, None] * 2.2)
    img = blur(img, 0.85)
    mid = np.nonzero(~small)[0]
    img2 = np.zeros_like(img)
    # medium and bright stars: gaussian PSF whose width grows slowly with flux + halo
    order = mid[np.argsort(-fl[mid])]
    for j, i in enumerate(order):
        f = fl[i]
        sig = 0.85 + 0.45 * np.log10(1 + f * 40)
        halo = 0.0 if f < 0.08 else min(0.35, f * 0.12)
        _stamp(img2, xs[i], ys[i], cols[i], f * 6.0, sig, halo=halo, hr=2.5 + 3.0 * np.log10(1 + f * 20))
    img += img2
    # hero stars with spikes: the very brightest only
    if n_spike:
        rr = np.random.default_rng(seed + 77)
        for j in range(n_spike):
            if zone is None:
                x, y = rr.random() * w, rr.random() * h * 0.85
            else:
                x, y = rr.uniform(zone[0], zone[1]) * w, rr.uniform(zone[2], zone[3]) * h
            T = rr.uniform(3800, 14000)
            c = 0.25 + 0.75 * kelvin(T)
            f = spike_flux * rr.uniform(0.55, 1.0) * bright_gain * (1.0 if j else 1.5)
            _stamp(img, x, y, c, f * 9.0, 1.5, halo=1.0, hr=5.5)
            _spikes(img, x, y, c, f * 9.0 / 6.0, 70 + 70 * f, spike_ang, 1.5)
    return img


# --------------------------------------------------------------------------- shapes
def sersic(shape, cx, cy, pa, q, re, n, amp, soft=None):
    """sersic profile image (h,w) ; pa radians (direction of major axis in image coords), q = b/a. Core is
    softly capped (soft = value where compression starts)."""
    h, w = shape
    Y, X = np.mgrid[0:h, 0:w].astype(F32)
    dx, dy = X - cx, Y - cy
    c, s = np.cos(pa), np.sin(pa)
    xr, yr = dx * c + dy * s, (-dx * s + dy * c) / q
    rr = np.sqrt(xr * xr + yr * yr) + 0.3
    bn = 2.0 * n - 1.0 / 3.0 + 0.009876 / n
    I = amp * np.exp(-bn * ((rr / re) ** (1.0 / n) - 1.0))
    if soft:
        I = I / (1.0 + I / soft)
    return I.astype(F32)


def ribbon(shape, pts, widths, seed, n_samp=6000, wobble=0.0):
    """soft curved ribbon along polyline pts (list of (x,y)), widths per control point.
    returns (h,w) density 0..~1 (gaussian-blurred rasterised curve with width classes)."""
    h, w = shape
    P = np.asarray(pts, np.float64)
    t = np.linspace(0, 1, len(P))
    tt = np.linspace(0, 1, n_samp)
    cx = np.interp(tt, t, P[:, 0])
    cy = np.interp(tt, t, P[:, 1])
    # smooth the polyline
    cx = ndi.gaussian_filter1d(cx, n_samp / 30.0, mode="nearest")
    cy = ndi.gaussian_filter1d(cy, n_samp / 30.0, mode="nearest")
    wd = np.interp(tt, t, widths)
    out = np.zeros((h, w), F32)
    for lo, hi in ((0, 12), (12, 30), (30, 70), (70, 1e9)):
        sel = (wd >= lo) & (wd < hi)
        if not sel.any():
            continue
        im = np.zeros((h, w), F32)
        splat3 = np.zeros((h, w, 3), F32)
        cols = np.ones((sel.sum(), 3), F32)
        splat(splat3, cx[sel], cy[sel], cols)
        im = splat3[..., 0]
        sg = float(wd[sel].mean())
        out += ndi.gaussian_filter(im, sg) * (sg * 2.5)
    return out


def bg_galaxies(seed, n=40, shape=(H, W), ymax=0.92, amp_scale=1.0, bright_n=0):
    """distant galaxies: tiny ellipses, some with a bar of arms / dust edge, mostly warm."""
    rng = np.random.default_rng(seed)
    h, w = shape
    img = np.zeros(shape + (3,), F32)
    for i in range(n):
        x, y = rng.uniform(30, w - 30), rng.uniform(30, h * ymax)
        s = rng.uniform(1.6, 6.5) * (1.8 if i < bright_n else 1.0)
        e = rng.uniform(0.2, 1.0)
        ang = rng.uniform(0, np.pi)
        amp = rng.uniform(0.02, 0.2) * amp_scale * (1.0 if s > 3.5 else 1.5)
        R = int(s * 6 + 4)
        xa, xb, ya, yb = int(max(x - R, 0)), int(min(x + R, w)), int(max(y - R, 0)), int(min(y + R, h))
        Yg, Xg = np.mgrid[ya:yb, xa:xb].astype(F32)
        dx, dy = Xg - x, Yg - y
        ca, sa = np.cos(ang), np.sin(ang)
        xr, yr = dx * ca + dy * sa, (-dx * sa + dy * ca) / e
        rr = np.sqrt(xr * xr + yr * yr)
        spiral = rng.random() < 0.3 and s > 3
        prof = amp * np.exp(-3.2 * (rr / (s * 1.5)) ** 0.62) + amp * 1.6 * np.exp(-(rr / (s * 0.30)) ** 2)
        if spiral:
            th = np.arctan2(yr, xr)
            prof = prof * (0.78 + 0.22 * np.cos(2 * (th - 2.2 * np.log(rr + 1.0))))
        t = rng.random()
        col = np.array([1.0, 0.82, 0.6], F32) if t < 0.55 else (np.array([0.78, 0.86, 1.0], F32) if t < 0.85 else np.array([1.0, 0.6, 0.45], F32))
        img[ya:yb, xa:xb] += prof[..., None].astype(F32) * col
    return img


def globulars(seed, n, cx, cy, pa, q, rmax, amp=0.05, shape=(H, W), pw=1.6):
    """globular clusters: tiny fuzzy dots following a steep radial distribution inside an ellipse."""
    rng = np.random.default_rng(seed)
    r = rmax * rng.random(n) ** pw
    t = rng.random(n) * 2 * np.pi
    xp, yp = r * np.cos(t), r * np.sin(t) * q
    c, s = np.cos(pa), np.sin(pa)
    xs, ys = cx + xp * c - yp * s, cy + xp * s + yp * c
    fl = powerlaw_flux(n, rng, 1.6, 1.0, 12.0) * amp
    cols = kelvin(rng.uniform(4000, 6500, n)) * 0.5 + 0.5
    img = np.zeros(shape + (3,), F32)
    splat(img, xs, ys, cols * fl[:, None] * 5.0)
    return blur(img, 1.15)


# --------------------------------------------------------------------------- finish
def bloom(lin, thr=1.0, amt=0.10):
    hi = np.maximum(lin - thr, 0)
    out = lin.copy()
    for s, wt in ((2.5, 0.35), (7, 0.30), (20, 0.22), (55, 0.13)):
        out += amt * wt * blur(hi, s)
    return out


def aces(x):
    return np.clip((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0, 1)


def srgb(x):
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(np.maximum(x, 1e-9), 1 / 2.4) - 0.055)


def finish(lin, name, exposure=1.0, bloom_amt=0.10, bloom_thr=0.9, vig=0.16, grain=0.006, seed=1,
           bottom=(0.62, 0.55), sat=1.0, band_cap=0.41, outdir=OUTDIR, save=True):
    """lin (H,W,3) work-res linear -> graded 600x1200 8-bit PNG."""
    h, w = lin.shape[:2]
    Yg = (np.arange(h, dtype=F32) / h)[:, None]
    x = lin * exposure
    x = bloom(x, bloom_thr, bloom_amt)
    ramp = 1.0 - (1.0 - bottom[1]) * smoothstep(bottom[0], 1.0, Yg)
    x = x * ramp[..., None]
    t = aces(x * 0.9)
    if sat != 1.0:
        l = luma(t)[..., None]
        t = np.clip(l + (t - l) * sat, 0, 1)
    s = srgb(t)
    # landing band (45-65 % of the height): smooth local-luma limiter, keeps detail, caps local brightness
    if band_cap:
        yy = (np.arange(h, dtype=F32) / h)[:, None]
        wy = smoothstep(0.40, 0.47, yy) * (1 - smoothstep(0.64, 0.72, yy))
        Lb = blur(luma(s), 14.0)
        g = np.clip(band_cap / np.maximum(Lb, 1e-3), 0.0, 1.0)
        g = blur(g, 6.0)
        s = s * (1 - wy * (1 - g))[..., None]
    # vignette
    Y, X = np.mgrid[0:h, 0:w].astype(F32)
    r = np.sqrt(((X / w - 0.5) * 1.7) ** 2 + ((Y / h - 0.45) * 0.95) ** 2)
    s = s * (1 - vig * smoothstep(0.35, 1.0, r))[..., None]
    im = Image.fromarray((np.clip(s, 0, 1) * 255 + 0.5).astype(np.uint8), "RGB").resize((FW, FH), Image.LANCZOS)
    a = np.asarray(im).astype(F32) / 255.0
    rng = np.random.default_rng(seed + 999)
    g = ndi.gaussian_filter(rng.normal(0, 1, (FH, FW)).astype(F32), 0.6) * 1.7
    cg = rng.normal(0, 1, (FH, FW, 3)).astype(F32) * 0.25
    L = luma(a)
    wgt = (np.sqrt(np.clip(L, 0, 1)) * (1 - np.clip(L, 0, 1) * 0.6) + 0.12)[..., None]
    a = np.clip(a + grain * wgt * (g[..., None] + cg), 0, 1)
    out = (a * 255 + 0.5).astype(np.uint8)
    im = Image.fromarray(out, "RGB")
    if save:
        os.makedirs(outdir, exist_ok=True)
        im.save(os.path.join(outdir, name + ".png"))
    return im
