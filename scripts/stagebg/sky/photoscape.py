# -*- coding: utf-8 -*-
"""photoscape.py - PHOTOGRAPHIC NIGHT-LANDSCAPE TOOLKIT (director's module, 2026-12-10).

PREFER THIS for new sky-family scenes. The first pass of this family (bl_scene.py / terrain.py / aurora.py)
gave plastic low-polygon mountains, blobby ice and comb-like aurora rays. This module replaces those three
weak points with pure numpy techniques that hold up at phone size:

  * curtain()        aurora as a physically placed sheet: a meandering footprint on the ground (km), emission
                     between ~100 and 300 km altitude along tilted field lines, forward-splatted through a real
                     pinhole camera. Perspective, folds that brighten edge-on, rays converging to the magnetic
                     zenith and the sharp lower border all come out of the geometry instead of being painted.
  * make_heightmap() + terrain_view() + shade_terrain()
                     ridged-multifractal mountains rendered as a perspective height field with detail down to
                     one pixel, soft sky-dome lighting, slope-based snow / rock, ambient occlusion and distance
                     haze. No facets, no hard key light.
  * water_reflect()  calm-lake mirror: flipped sky + mountains, vertical smear growing toward the viewer,
                     wind streaks, darkening toward the bottom (the play area must stay dark).
  * stars(), sky_gradient(), tree_line(), finish()

Everything works at 2x (1200x2400) and finish() downsamples to the 600x1200 master.
World frame: observer at the origin, X = right (km), Y = away from the camera (km), Z = up (km).
See sc_s005.py for a complete scene. Import freely; do not edit (copy what you need to change).
"""
import math
import os

import numpy as np
from PIL import Image
from scipy import ndimage as ndi
from scipy.interpolate import CubicSpline

F32 = np.float32
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(os.path.dirname(HERE), 'out')
W, H = 1200, 2400
RE = 6371.0

GREEN = np.array([0.16, 1.00, 0.34], F32)     # O I 557.7 nm
RED = np.array([1.00, 0.10, 0.16], F32)       # O I 630 nm, high altitude
PINK = np.array([1.00, 0.30, 0.62], F32)      # N2 lower border of active curtains
VIOLET = np.array([0.50, 0.30, 1.00], F32)    # N2+ sunlit tops


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a + 1e-12), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def blur(a, s):
    if a.ndim == 3:
        return np.stack([ndi.gaussian_filter(a[..., c], s) for c in range(a.shape[2])], -1)
    return ndi.gaussian_filter(a, s)


def luma(a):
    return a[..., 0] * 0.2126 + a[..., 1] * 0.7152 + a[..., 2] * 0.0722


# --------------------------------------------------------------------------- noise
def fnoise1(n, seed, beta=2.0, lmin=2.0, lmax=None):
    """1D power-law noise, unit std. Wavelengths (in samples) between lmin and lmax."""
    rng = np.random.default_rng(seed)
    f = np.fft.rfftfreq(n)
    amp = np.zeros_like(f)
    m = f > 0
    amp[m] = f[m] ** (-beta / 2.0)
    if lmax:
        amp[f < 1.0 / lmax] = 0
    amp[f > 1.0 / max(lmin, 2.0)] = 0
    x = np.fft.irfft(amp * np.exp(1j * rng.uniform(0, 2 * np.pi, f.size)), n)
    return (x / (x.std() + 1e-12)).astype(F32)


def fnoise2(shape, seed, beta=2.4, lmin=2.0, lmax=None, aniso=(1.0, 1.0)):
    """2D power-law noise, unit std. aniso=(sy, sx): sx=8 makes features 8x longer horizontally."""
    h, w = shape
    rng = np.random.default_rng(seed)
    fy = np.fft.fftfreq(h)[:, None] * aniso[0]
    fx = np.fft.rfftfreq(w)[None, :] * aniso[1]
    f = np.sqrt(fy * fy + fx * fx)
    amp = np.zeros_like(f)
    m = f > 0
    amp[m] = f[m] ** (-beta / 2.0)
    if lmax:
        amp[f < 1.0 / lmax] = 0
    amp[f > 1.0 / max(lmin, 2.0)] = 0
    x = np.fft.irfft2(amp * np.exp(1j * rng.uniform(0, 2 * np.pi, f.shape)), s=(h, w))
    return (x / (x.std() + 1e-12)).astype(F32)


def octave(shape, lam, seed):
    """smooth value noise in about [-1, 1] with feature size lam px (bicubic up-sampled random grid)."""
    h, w = shape
    rng = np.random.default_rng(seed)
    gh, gw = int(math.ceil(h / lam)) + 4, int(math.ceil(w / lam)) + 4
    g = rng.uniform(-1, 1, (gh, gw)).astype(F32)
    z = ndi.zoom(g, lam, order=3, mode='reflect', grid_mode=False)
    oy, ox = int(lam * 1.5), int(lam * 1.5)
    return z[oy:oy + h, ox:ox + w]


def ridged_mf(shape, seed, lam0, octaves=9, lac=2.0, gain=2.0, hexp=1.0, offset=1.0, warp=0.0):
    """Musgrave ridged multifractal: sharp crests, smooth valley floors, detail concentrated on the ridges."""
    h, w = shape
    if warp > 0:
        wy = octave(shape, lam0 * 0.9, seed + 901) * warp * lam0
        wx = octave(shape, lam0 * 0.9, seed + 902) * warp * lam0
        yy, xx = np.mgrid[0:h, 0:w].astype(F32)
        coords = [np.clip(yy + wy, 0, h - 1), np.clip(xx + wx, 0, w - 1)]
    out = np.zeros(shape, F32)
    wgt = np.ones(shape, F32)
    lam = float(lam0)
    for k in range(octaves):
        if lam < 2.0:
            break
        n = octave(shape, lam, seed + k * 17)
        if warp > 0 and lam > 12:
            n = ndi.map_coordinates(n, coords, order=1, mode='nearest')
        s = offset - np.abs(n)
        s = s * s * wgt
        wgt = np.clip(s * gain, 0, 1)
        out += s * (lac ** (-k * hexp))
        lam /= lac
    return out


# --------------------------------------------------------------------------- camera
class Cam:
    """pinhole camera at the origin looking along +Y, pitched up so the flat horizon lands on row horizon*h."""

    def __init__(self, horizon=0.62, vfov=80.0, w=W, h=H):
        self.w, self.h = w, h
        self.F = (h / 2.0) / math.tan(math.radians(vfov / 2.0))
        self.yh = horizon * h
        self.pitch = math.atan((self.yh - h / 2.0) / self.F)
        self.cp, self.sp = math.cos(self.pitch), math.sin(self.pitch)

    def project(self, X, Y, Z):
        zc = Y * self.cp + Z * self.sp
        yc = -Y * self.sp + Z * self.cp
        zs = np.where(zc > 1e-3, zc, 1e-3)
        return self.w / 2.0 + self.F * X / zs, self.h / 2.0 - self.F * yc / zs, zc

    def elev_rows(self):
        """elevation angle (radians) of every row at the centre column."""
        return self.pitch + np.arctan((self.h / 2.0 - (np.arange(self.h) + 0.5)) / self.F)


# --------------------------------------------------------------------------- aurora
def spline_path(pts, step=0.25):
    """smooth curve through ground control points (km), resampled every `step` km. returns P[n, 2]."""
    pts = np.asarray(pts, np.float64)
    t = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(pts, axis=0).T))])
    cs = CubicSpline(t, pts, bc_type='natural')
    dense = cs(np.linspace(0, t[-1], 20000))
    s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(dense, axis=0).T))])
    n = int(s[-1] / step)
    u = np.linspace(0, s[-1], n)
    return np.stack([np.interp(u, s, dense[:, 0]), np.interp(u, s, dense[:, 1])], 1)


def _splat(acc, x, y, w, wimg, himg):
    x0 = np.floor(x).astype(np.int64)
    y0 = np.floor(y).astype(np.int64)
    fx = x - x0
    fy = y - y0
    for dx, dy, ww in ((0, 0, (1 - fx) * (1 - fy)), (1, 0, fx * (1 - fy)), (0, 1, (1 - fx) * fy), (1, 1, fx * fy)):
        xi = x0 + dx
        yi = y0 + dy
        ok = (xi >= 0) & (xi < wimg) & (yi >= 0) & (yi < himg)
        idx = (yi[ok] * wimg + xi[ok])
        for c in range(len(acc)):
            acc[c] += np.bincount(idx, weights=(w[c] * ww)[ok], minlength=wimg * himg)


def curtain(cam, pts, seed, bright=1.0, z0=100.0, hs=(18.0, 60.0), dip=12.0,
            wiggle=((45.0, 7.0), (11.0, 1.6), (3.0, 0.35)), ray=(0.7, 6.0), ray_depth=0.8,
            pink=0.6, red=0.05, violet=0.0, hi_scale=80.0, tail=(0.06, 60.0), env=None, px_step=1.15, kmax=1500,
            quiet=False):
    """One auroral curtain. pts = ground footprint control points (km), far end first or last, any order.

    bright     face-on brightness of an average part of the sheet (edge-on folds come out several times brighter)
    z0         altitude of the lower border (km)
    hs         (min, max) e-folding height of the bright band (km); varies along the curtain
    tail       (fraction, e-folding km) of the faint tall rays above the band
    red/violet brightness of the high crown (fraction of the band's face-on brightness; 0.03-0.15 is realistic),
               peaking ~110 km above the lower border and fading with e-folding hi_scale km
    dip        field-line tilt from the vertical (deg); ray tops lean toward the viewer -> rays fan from the zenith
    wiggle     ((wavelength km, amplitude km), ...) meanders added to the footprint; small ones make the folds
    ray        (min, max) wavelength (km) of the fine ray structure; ray_depth 0..1 = how striated
    env        optional function t in [0,1] along the curtain -> brightness multiplier (fade the ends)
    returns float32 arrays g, r, p, v of shape (cam.h, cam.w): green, high red, lower pink, violet radiance
    """
    step = 0.25
    P = spline_path(pts, step)
    n = len(P)
    tang = np.gradient(P, axis=0)
    tang /= np.hypot(tang[:, 0], tang[:, 1])[:, None] + 1e-9
    nrm = np.stack([-tang[:, 1], tang[:, 0]], 1)
    for i, (lam, amp) in enumerate(wiggle):
        P = P + nrm * (amp * fnoise1(n, seed + 11 + i, beta=2.0, lmin=lam * 0.55 / step, lmax=lam * 1.9 / step))[:, None]
    big = fnoise1(n, seed + 1, beta=2.0, lmin=90 / step, lmax=700 / step)
    mid = fnoise1(n, seed + 2, beta=2.0, lmin=12 / step, lmax=70 / step)
    mid2 = fnoise1(n, seed + 3, beta=2.0, lmin=8 / step, lmax=60 / step)
    mid3 = fnoise1(n, seed + 4, beta=2.0, lmin=25 / step, lmax=200 / step)
    fine = fnoise1(n, seed + 5, beta=1.2, lmin=ray[0] / step, lmax=ray[1] / step)
    fine2 = fnoise1(n, seed + 6, beta=1.5, lmin=ray[0] * 1.5 / step, lmax=ray[1] * 3 / step)
    rays = smoothstep(-0.9, 1.5, fine) ** 1.6 * 1.9
    # some stretches of a real curtain are smooth and some are strongly rayed
    depth = ray_depth * (0.30 + 0.70 * smoothstep(-0.9, 0.9, fnoise1(n, seed + 7, beta=2.0, lmin=30 / step, lmax=260 / step)))
    I = bright * np.exp(0.55 * big + 0.40 * mid) * (1.0 - depth + depth * rays)
    if env is not None:
        I = I * env(np.linspace(0, 1, n)).astype(F32)
    Hs = hs[0] + (hs[1] - hs[0]) * smoothstep(-1.3, 1.3, 0.6 * mid2 + 0.6 * fine2)
    Z0 = z0 + 4.0 * mid3

    # adaptive resampling: about px_step pixels between neighbouring field lines on screen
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
        zc = z - (X * X + yy * yy) / (2 * RE)
        px, py, pz = cam.project(X, yy, zc)
        return px, py, pz, np.sqrt(X * X + yy * yy + zc * zc)

    # visible altitude span per field line (clip at the top of the frame)
    zlo = Z0 - 5.0
    zhi = Z0 + np.minimum(np.maximum(np.maximum(6.0 * Hs, 3.2 * tail[1] * (tail[0] > 0)), (110 + 2.6 * hi_scale) * ((red + violet) > 0)), 400.0)
    _, py, pz, _ = proj(zhi)
    over = (py < -40) | (pz <= 0.01)
    if over.any():                      # bisect to the altitude where the field line leaves the top of the frame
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
        print('  curtain seed %d: %d field lines x %d steps' % (seed, ns, K), flush=True)
    acc = [np.zeros(cam.h * cam.w, np.float64) for _ in range(4)]
    tk = (np.arange(K) + 0.5) / K
    pinkamt = pink * smoothstep(0.9, 2.6, I / max(bright, 1e-6))
    chunk = max(1, int(3.0e6 / K))
    for a in range(0, ns, chunk):
        sl = slice(a, a + chunk)
        z = zlo[sl, None] + (zhi[sl] - zlo[sl])[:, None] * tk[None, :]
        yy = Y[sl, None] - (z - Z0[sl, None]) * tdip
        xx = np.broadcast_to(X[sl, None], z.shape)
        zc = z - (xx * xx + yy * yy) / (2 * RE)
        px, py, pz = cam.project(xx, yy, zc)
        rr2 = xx * xx + yy * yy + zc * zc
        dz = ((zhi[sl] - zlo[sl]) / K)[:, None]
        zr = z - Z0[sl, None]
        hsl = Hs[sl, None]
        prof = smoothstep(-4.0, 4.0, zr) * (np.exp(-np.maximum(zr - 2.0, 0) / hsl) + tail[0] * np.exp(-np.maximum(zr, 0) / tail[1]))
        wgt = I[sl, None] * prof * ds[sl, None] * dz * (cam.F * cam.F) / rr2
        wgt = np.where(pz > 0.5, wgt, 0.0)
        # the red / violet crown has its own tall profile (soft electrons, sunlit N2+): it sits above the green band
        geom = np.where(pz > 0.5, I[sl, None] * ds[sl, None] * dz * (cam.F * cam.F) / rr2, 0.0)
        crown = geom * smoothstep(25.0, 110.0, zr) * np.exp(-np.maximum(zr - 110.0, 0) / hi_scale)
        wr = crown * red
        wp = wgt * pinkamt[sl, None] * (1.0 - smoothstep(-2.0, 9.0, zr)) * 2.2
        wv = crown * violet
        _splat(acc, px.ravel(), py.ravel(), [wgt.ravel(), wr.ravel(), wp.ravel(), wv.ravel()], cam.w, cam.h)
    return [a.reshape(cam.h, cam.w).astype(F32) for a in acc]


def colorize(layers, soft=1.6, glow=(28.0, 0.30), green=GREEN, crown_soft=(10.0, 26.0)):
    """g, r, p, v radiance -> linear RGB with the slight softness of a multi-second exposure and sky scatter.
    The red / violet crown is diffuse in reality, so it gets its own wide blur (vertical, horizontal sigma);
    without it every edge-on fold draws a thin pink line."""
    g, r, p, v = layers
    if crown_soft:
        r = ndi.gaussian_filter(r, crown_soft)
        v = ndi.gaussian_filter(v, crown_soft)
    lin = g[..., None] * green + r[..., None] * RED + p[..., None] * PINK + v[..., None] * VIOLET
    sg = soft if isinstance(soft, (tuple, list)) else (soft, soft)       # (vertical, horizontal) sigma
    lin = np.stack([ndi.gaussian_filter(lin[..., c], sg) for c in range(3)], -1)
    if glow and glow[1] > 0:
        lin = lin + glow[1] * blur(lin, glow[0]) + glow[1] * 0.5 * blur(lin, glow[0] * 3.5)
    return lin


# --------------------------------------------------------------------------- sky and stars
def sky_gradient(cam, zenith=(0.0030, 0.0050, 0.0125), horizon=(0.0075, 0.0125, 0.0165), power=1.5):
    e = np.clip(cam.elev_rows() / (math.pi / 2), 0, 1)
    t = (1 - e) ** (power * 3.0)
    col = np.asarray(zenith, F32)[None, :] * (1 - t[:, None]) + np.asarray(horizon, F32)[None, :] * t[:, None]
    return np.broadcast_to(col[:, None, :], (cam.h, cam.w, 3)).astype(F32).copy()


def stars(seed, n=9000, w=W, h=H, slope=1.35, fmin=0.004, fmax=2.5, psf=0.85, ymax=None, bright=None):
    """power-law star field: almost all barely visible, a handful bright with a small soft halo. No spikes
    (wide-angle landscape lenses do not make them)."""
    rng = np.random.default_rng(seed)
    x = rng.uniform(0, w, n)
    y = rng.uniform(0, ymax or h, n)
    flux = np.minimum(fmin * (1 - rng.uniform(0, 1, n)) ** (-1.0 / slope), fmax)
    if bright:
        for bx, by, bf in bright:
            x = np.append(x, bx * w)
            y = np.append(y, by * h)
            flux = np.append(flux, bf)
    n = len(x)
    t = rng.normal(0, 1, n)
    col = np.stack([1.0 + 0.22 * np.clip(t, -2, 2), np.ones(n), 1.0 - 0.26 * np.clip(t, -2, 2)], 1)
    col /= col.mean(1, keepdims=True)
    acc = [np.zeros(h * w, np.float64) for _ in range(3)]
    _splat(acc, x, y, [flux * col[:, c] for c in range(3)], w, h)
    img = np.stack([a.reshape(h, w) for a in acc], -1).astype(F32)
    core = blur(img, psf) * (2 * math.pi * psf * psf)
    big = np.minimum(img, fmax) * (img > 0.25)
    return core + 2.2 * blur(big, 3.0) * (2 * math.pi * 9) * 0.02 + blur(big, 9.0) * (2 * math.pi * 81) * 0.0022


# --------------------------------------------------------------------------- terrain
def make_heightmap(n=2048, seed=1, lam0=520.0, octaves=10, warp=0.22, hexp=0.92):
    """ridged-multifractal relief in [0, 1] on an n x n grid."""
    h = ridged_mf((n, n), seed, lam0, octaves=octaves, warp=warp, hexp=hexp)
    h -= h.min()
    return (h / h.max()).astype(F32)


def shade_terrain(hkm, kpp, light=(-0.45, -0.35, 0.82), amb=1.0, key=0.55, snow_slope=(0.55, 1.05), rock=0.055,
                  snow=0.78, seed=5, ao=0.9, snow_noise=(0.16, 0.10)):
    """soft night lighting of a height map (km) with kpp km per pixel -> reflectance image (1 channel, about 0..1).
    Sky-dome term + weak key light, snow on the gentle slopes, bare dark rock on the steep faces, cavity darkening."""
    gy, gx = np.gradient(hkm, kpp)
    slope = np.sqrt(gx * gx + gy * gy)
    inv = 1.0 / np.sqrt(1.0 + slope * slope)
    nx, ny, nz = -gx * inv, -gy * inv, inv
    L = np.asarray(light, np.float64)
    L /= np.linalg.norm(L)
    lam = np.clip(nx * L[0] + ny * L[1] + nz * L[2], 0, 1)
    hemi = 0.5 + 0.5 * nz
    n1 = fnoise2(hkm.shape, seed, beta=2.2, lmin=3, lmax=90)
    n2 = fnoise2(hkm.shape, seed + 1, beta=1.4, lmin=2, lmax=12)
    # snow_noise: how patchy the snow line is (raise it on cliffs to get snow-streaked rock instead of bare black)
    sn = 1.0 - smoothstep(snow_slope[0], snow_slope[1], slope + snow_noise[0] * n1 + snow_noise[1] * n2)
    alb = rock * (1.0 + 0.5 * n2) + (snow - rock) * sn
    cav = hkm - ndi.gaussian_filter(hkm, 14)
    occ = np.clip(1.0 + ao * cav / (np.abs(cav).std() * 2.5 + 1e-9), 0.35, 1.25)
    return (alb * (amb * hemi + key * lam) * occ).astype(F32), sn.astype(F32)


def terrain_view(cam, hkm, kpp, x0, d0, d_near, d_far, nd=1600, cam_h=0.002, attrs=(), radius=RE, y_bottom=None):
    """perspective view of a height field. hkm[iy, ix] = height (km) at X = x0 + ix*kpp, distance d = d0 + iy*kpp.
    Returns (mask HxW bool, dist HxW km, [attribute images sampled at the visible surface point]).
    Front-to-back column scan: exact occlusion, silhouettes with one-pixel detail.
    radius = body radius (km) for the curvature drop; y_bottom = last row to fill (default: the flat horizon row;
    pass cam.h for a view from altitude, where the ground lies below the flat horizon)."""
    Fp, w, h = cam.F, cam.w, cam.h
    dj = np.geomspace(d_near, d_far, nd)
    xs = (np.arange(w) + 0.5 - w / 2.0) / Fp
    zc0 = dj * cam.cp - (cam_h + dj * dj / (2 * radius)) * cam.sp      # depth of the mean ground along the view axis
    Xw = xs[None, :] * zc0[:, None]
    ix = (Xw - x0) / kpp
    iy = np.broadcast_to(((dj - d0) / kpp)[:, None], ix.shape)
    hs = ndi.map_coordinates(hkm, [iy, ix], order=1, mode='nearest')
    drop = (dj * dj / (2 * radius))[:, None]
    _, ytop, _ = cam.project(Xw, np.broadcast_to(dj[:, None], ix.shape), hs - cam_h - drop)
    m = np.minimum.accumulate(ytop, axis=0)
    y_lo = int(max(0, math.floor(m.min()) - 2))
    y_hi = int(min(h, (math.ceil(cam.yh) + 2) if y_bottom is None else y_bottom))
    ys = np.arange(y_lo, y_hi) + 0.5
    jv = np.empty((len(ys), w), np.int32)
    for x in range(w):
        jv[:, x] = nd - np.searchsorted(m[::-1, x], ys, side='right')
    vis = jv < nd
    jc = np.clip(jv, 0, nd - 1)
    cols = np.broadcast_to(np.arange(w)[None, :], jc.shape)
    mask = np.zeros((h, w), bool)
    dist = np.zeros((h, w), F32)
    mask[y_lo:y_hi] = vis
    dist[y_lo:y_hi] = np.where(vis, dj[jc], 0)
    outs = []
    for a in attrs:
        sa = ndi.map_coordinates(a, [iy, ix], order=1, mode='nearest')
        o = np.zeros((h, w), F32)
        o[y_lo:y_hi] = np.where(vis, sa[jc, cols], 0)
        outs.append(o)
    return mask, dist, outs


def cast_shadow(hkm, kpp, light, steps=None, soft=(0.010, 0.004)):
    """shadow mask (1 lit .. 0 shadow) of a height map under a distant light. light = vector toward the light in
    map axes (x right, y = increasing distance, z up). Geometric stepping: fine near, coarse far."""
    lx, ly, lz = light
    hl = math.hypot(lx, ly)
    tan_e = lz / max(hl, 1e-6)
    ux, uy = lx / hl, ly / hl
    relief = float(hkm.max() - hkm.min())
    steps = steps or int(min(700, relief / max(tan_e, 1e-3) / kpp * 0.75))
    lit = np.ones(hkm.shape, F32)
    yy, xx = np.mgrid[0:hkm.shape[0], 0:hkm.shape[1]].astype(F32)
    k = 1.0
    while k <= steps:
        hs = ndi.map_coordinates(hkm, [yy + uy * k, xx + ux * k], order=1, mode='nearest')
        lit = np.minimum(lit, np.clip(1.0 - (hs - (hkm + k * kpp * tan_e)) / (soft[0] + soft[1] * k * kpp), 0, 1))
        k = k + max(1.0, k * 0.07)
    return lit


def billow(shape, seed, lam0, octaves=8, gain=0.5, lac=2.0, warp=0.25):
    """billowed fractal in about [0, 1]: rounded tops, creased valleys (cumulus tops, cauliflower).  lam0 in px."""
    h, w = shape
    yy, xx = np.mgrid[0:h, 0:w].astype(F32)
    wy = octave(shape, lam0 * 0.8, seed + 901) * warp * lam0
    wx = octave(shape, lam0 * 0.8, seed + 902) * warp * lam0
    coords = [np.clip(yy + wy, 0, h - 1), np.clip(xx + wx, 0, w - 1)]
    out = np.zeros(shape, F32)
    tot, amp, lam = 0.0, 1.0, float(lam0)
    for k in range(octaves):
        if lam < 2.0:
            break
        n = octave(shape, lam, seed + k * 17)
        if lam > 10:
            n = ndi.map_coordinates(n, coords, order=1, mode='nearest')
        out += amp * np.abs(n)                    # |n|: creases where n crosses zero, rounded tops elsewhere
        tot += amp
        amp *= gain
        lam /= lac
    return (out / tot).astype(F32)


def tree_line(w, seed, base=0.0, height=60.0, density=0.5, jitter=0.5):
    """skyline profile (pixels above the base, per column) of a conifer forest edge: sharp spires of mixed height."""
    rng = np.random.default_rng(seed)
    prof = np.zeros(w, F32)
    x = 0.0
    xs = np.arange(w)
    while x < w:
        hh = height * (0.35 + 0.65 * rng.uniform() ** 0.7) * (1 + jitter * rng.normal() * 0.3)
        half = hh * rng.uniform(0.10, 0.17)
        t = np.clip(1 - np.abs(xs - x) / max(half, 1.0), 0, 1)
        spire = hh * t ** rng.uniform(0.75, 1.15)
        spire *= 1 + 0.10 * np.sin(xs * rng.uniform(1.2, 2.2) + rng.uniform(0, 6))      # ragged boughs
        prof = np.maximum(prof, spire)
        x += half * rng.uniform(0.6, 2.2) / max(density, 0.05)
    return prof + base


# --------------------------------------------------------------------------- water
def water_reflect(img, yh, fade=(0.62, 0.10), tint=(0.86, 0.96, 1.0), seed=3, smear=(3, 14, 40, 110), streaks=0.22,
                  ripple=2.5):
    """calm-water mirror of everything above row yh. Smear grows toward the viewer; brightness falls from
    fade[0] at the far shore to fade[1] at the bottom of the frame."""
    h, w = img.shape[:2]
    yh = int(round(yh))
    rows = h - yh
    src = img[yh - 1::-1][:rows]
    if src.shape[0] < rows:
        src = np.concatenate([src, np.repeat(src[-1:], rows - src.shape[0], 0)], 0)
    k = (np.arange(rows) + 0.5) / rows
    if ripple > 0:
        sh = ripple * fnoise2((rows, 1), seed + 9, beta=1.0, lmin=3, lmax=40)[:, 0] * (0.3 + 1.7 * k)
        xi = np.clip(np.arange(w)[None, :] + sh[:, None], 0, w - 1)
        yi = np.broadcast_to(np.arange(rows)[:, None], xi.shape)
        src = np.stack([ndi.map_coordinates(src[..., c], [yi, xi], order=1, mode='nearest') for c in range(3)], -1)
    vers = [np.stack([ndi.gaussian_filter(src[..., c], (s, 1.0 + 0.03 * s)) for c in range(3)], -1) for s in smear]
    pos = np.clip(k ** 0.7 * (len(smear) - 1), 0, len(smear) - 1 - 1e-6)
    i0 = np.floor(pos).astype(int)
    f = (pos - i0)[:, None, None]
    out = np.zeros_like(src)
    for i in range(len(smear) - 1):
        sel = (i0 == i)[:, None, None]
        out += sel * (vers[i] * (1 - f) + vers[i + 1] * f)
    fall = fade[0] + (fade[1] - fade[0]) * smoothstep(0.0, 1.0, k) ** 0.75
    st = fnoise2((rows, w), seed, beta=2.0, lmin=3, lmax=300, aniso=(1.0, 26.0))
    st2 = fnoise2((rows, w), seed + 1, beta=2.6, lmin=30, lmax=900, aniso=(1.0, 9.0))
    mod = np.clip(1.0 + streaks * (0.6 * st + 0.9 * st2) * (0.35 + 0.65 * k[:, None]), 0.35, 1.8)
    out = out * (fall[:, None] * mod)[..., None] * np.asarray(tint, F32)
    res = img.copy()
    res[yh:] = out
    return res


# --------------------------------------------------------------------------- finish
def srgb(x):
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, 12.92 * x, 1.055 * np.power(x, 1 / 2.4) - 0.055)


def finish(lin, out_path, exposure=1.0, white_mix=0.55, sat=1.0, vignette=0.22, grain=0.010, seed=7, black=0.0,
           band=None, size=(600, 1200)):
    """linear 2x image -> graded 600x1200 PNG. Per-channel exponential shoulder (bright aurora cores drift to
    pale yellow-green like a real sensor) mixed with a hue-preserving version; vignette; Lanczos; fine grain.
    band = (y0, y1, cap) softly caps luma between two rows fractions (landing band of the game)."""
    lin = np.maximum(lin * exposure - black, 0).astype(F32)
    per = 1.0 - np.exp(-lin)
    L = luma(lin)[..., None]
    hue = lin * ((1.0 - np.exp(-L)) / np.maximum(L, 1e-6))
    hue = np.clip(hue, 0, 1)
    x = white_mix * per + (1 - white_mix) * hue
    if sat != 1.0:
        g = luma(x)[..., None]
        x = np.clip(g + (x - g) * sat, 0, 1)
    h, w = x.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(F32)
    r2 = ((xx - w / 2) / (w * 0.75)) ** 2 + ((yy - h * 0.42) / (h * 0.75)) ** 2
    x = x * (1.0 - vignette * np.clip(r2, 0, 1))[..., None]
    if band:
        y0, y1, cap = band
        k = (np.arange(h) + 0.5) / h
        wgt = (smoothstep(y0 - 0.05, y0 + 0.02, k) * (1 - smoothstep(y1 - 0.02, y1 + 0.05, k)))[:, None]
        Lx = luma(x)
        lim = cap * (1 - np.exp(-Lx / cap))
        x = x * (1 + wgt * (lim / np.maximum(Lx, 1e-6) - 1))[..., None]
    enc = srgb(x)
    im = Image.fromarray((np.clip(enc, 0, 1) * 255 + 0.5).astype(np.uint8)).resize(size, Image.LANCZOS)
    a = np.asarray(im).astype(F32) / 255
    rng = np.random.default_rng(seed)
    gl = rng.normal(0, grain, a.shape[:2])[..., None] + rng.normal(0, grain * 0.35, a.shape)
    a = np.clip(a + gl * (0.35 + 0.65 * np.sqrt(np.clip(luma(a), 0, 1)))[..., None], 0, 1)
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    Image.fromarray((a * 255 + 0.5).astype(np.uint8)).save(out_path)
    return out_path
