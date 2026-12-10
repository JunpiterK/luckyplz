"""Terrain toolkit: ridged multifractal height fields with thermal erosion, slope-aware snow/rock colouring, and a
perspective-warped mesh (constant angular resolution) that Blender renders as a real 3D landscape.

World: X right, Y away from camera, Z up, metres.  Layers are independent height fields on their own grid
(each with its own resolution); the mesh takes the highest layer per vertex and its colour/aux.
"""
import numpy as np
from scipy import ndimage as ndi
from skylib import *


# --------------------------------------------------------------------------- height-field building blocks
def bandnoise(shape, res, wl, seed, bw=1.4):
    """unit-std noise containing wavelengths around `wl` metres (grid spacing `res`)"""
    f = res / wl
    return fnoise(shape, beta=0.0, seed=seed, fmin=f / bw, fmax=min(f * bw, 0.5))


def ridged_mf(shape, res, wl, octaves, seed, gain=2.2, sharp=2.0, lac=2.0):
    """Musgrave-style ridged multifractal 0..1 : sharp crests, weight-gated detail (valleys stay smooth)"""
    sig = np.zeros(shape, F32)
    wt = np.ones(shape, F32)
    amp, tot = 1.0, 0.0
    for o in range(octaves):
        w = wl / (lac ** o)
        if w < 2.2 * res:
            break
        n = bandnoise(shape, res, w, seed + 17 * o)
        r = np.clip(1.0 - np.abs(n) / 2.1, 0, 1) ** sharp
        r = r * wt
        wt = np.clip(r * gain, 0, 1)
        sig += r * amp
        tot += amp
        amp *= 0.5
    return sig / tot


def thermal(h, res, talus_deg, iters, rate=0.5):
    """conservative thermal erosion: material slides down any slope steeper than talus"""
    t = np.tan(np.deg2rad(talus_deg)) * res
    h = h.copy()
    for _ in range(iters):
        for ax in (0, 1):
            d = np.diff(h, axis=ax)
            fl = 0.5 * rate * np.sign(d) * np.maximum(np.abs(d) - t, 0)
            if ax == 0:
                h[:-1] += fl
                h[1:] -= fl
            else:
                h[:, :-1] += fl
                h[:, 1:] -= fl
    return h


def smooth_valleys(h, res, sigma_m, slope_ref_deg, fill=0.0):
    """smooth gentle terrain (glacier floors / snow-filled hollows), keep steep crests sharp"""
    hs = ndi.gaussian_filter(h, sigma_m / res, mode="nearest")
    gy, gx = np.gradient(h, res)
    g = np.hypot(gx, gy)
    w = np.exp(-(g / np.tan(np.deg2rad(slope_ref_deg))) ** 2)
    out = h * (1 - w) + hs * w
    if fill:
        out = out + fill * np.maximum(ndi.gaussian_filter(h, 3 * sigma_m / res, mode="nearest") - out, 0)
    return out


def slope_deg(h, res):
    gy, gx = np.gradient(h, res)
    return np.rad2deg(np.arctan(np.hypot(gx, gy)))


class Layer:
    """height field on its own grid: x in [x0, x0+nx*res), y in [y0, y0+ny*res)"""

    def __init__(self, h, x0, y0, res, col=None, aux=None, name=""):
        self.h, self.x0, self.y0, self.res = h.astype(F32), x0, y0, res
        self.col, self.aux, self.name = col, aux, name
        self.ny, self.nx = h.shape

    def coords(self, x, y):
        return [(y - self.y0) / self.res, (x - self.x0) / self.res]

    def inside(self, x, y):
        cy, cx = self.coords(x, y)
        return (cx >= 0) & (cx <= self.nx - 1) & (cy >= 0) & (cy <= self.ny - 1)

    def sample(self, x, y, arr=None, order=1):
        a = self.h if arr is None else arr
        c = self.coords(x, y)
        return ndi.map_coordinates(a, c, order=order, mode="nearest").astype(F32)


def grid_xy(x0, x1, y0, y1, res):
    nx = int(round((x1 - x0) / res))
    ny = int(round((y1 - y0) / res))
    return (ny, nx)


def mountain_layer(x0, x1, y0, y1, res, yc, width, relief, seed, wl=None, octaves=9, base=0.0, sharp=2.0,
                   gain=2.2, wl_mass=None, talus=38.0, erode_iters=24, flat=0.18, name="range", peak_pow=1.0,
                   centre_wobble=None):
    """A mountain range along x: centre line y = yc(+wobble), gaussian-ish envelope `width`, crest height `relief`.
    peaks and saddles come from a 'mass' noise; fine structure from ridged multifractal."""
    shape = grid_xy(x0, x1, y0, y1, res)
    ny, nx = shape
    X = (x0 + np.arange(nx, dtype=F32) * res)[None, :]
    Y = (y0 + np.arange(ny, dtype=F32) * res)[:, None]
    wl = wl or width * 1.6
    wl_mass = wl_mass or width * 3.0
    cw = centre_wobble if centre_wobble is not None else 0.35 * width
    wob = bandnoise((1, nx), res, wl_mass * 1.2, seed + 3, bw=2.0)[0] * cw
    d = (Y - (yc + wob[None, :])) / width
    env = np.exp(-np.abs(d) ** 1.7 * 1.2)
    mass = fnoise(shape, beta=2.6, seed=seed + 5, fmin=res / (wl_mass * 1.8), fmax=res / (wl_mass * 0.25))
    mass = np.clip(0.55 + 0.38 * mass, 0.05, 1.3)
    rm = ridged_mf(shape, res, wl, octaves, seed, gain=gain, sharp=sharp)
    rm = (rm / max(rm.max(), 1e-6)) ** peak_pow
    ux = np.linspace(0, 1, nx, dtype=F32)[None, :]
    uy = np.linspace(0, 1, ny, dtype=F32)[:, None]
    win = smoothstep(0, 0.12, ux) * smoothstep(0, 0.12, 1 - ux) * smoothstep(0, 0.12, uy) * smoothstep(0, 0.12, 1 - uy)
    h = relief * env * win * (0.10 + 0.90 * rm * mass) + base
    h = thermal(h, res, talus, erode_iters)
    h = smooth_valleys(h, res, 3.0 * res, 26.0, fill=0.10)
    return h


# --------------------------------------------------------------------------- colouring
SNOW = np.array([0.80, 0.87, 0.96], F32)
ROCK = np.array([0.060, 0.064, 0.072], F32)
FOREST = np.array([0.020, 0.030, 0.030], F32)
ICE = np.array([0.45, 0.60, 0.72], F32)


def colour_layer(L, seed, snowline=120.0, treeline=0.0, steep=(46.0, 62.0), forest_top=220.0, rock_pix=0.0):
    """slope / height / curvature -> albedo (3,ny,nx)->(ny,nx,3) and aux (rough, spec, 0)"""
    h, res = L.h, L.res
    sl = slope_deg(h, res)
    nz = fnoise(h.shape, 2.0, seed + 99, fmin=res / (60 * res), fmax=0.35)   # per-pixel noise to break thresholds
    nm = fnoise(h.shape, 2.4, seed + 98, fmin=res / (2000.0), fmax=res / (40.0))
    # curvature (laplacian): ridges convex (negative), gullies concave (positive)
    lap = ndi.laplace(ndi.gaussian_filter(h, 1.0, mode="nearest")) / (res * res)
    conv = np.clip(-lap * res * 14.0, -1, 1)
    steep_t = smoothstep(steep[0] + 3 * nm, steep[1] + 3 * nm, sl + 2.0 * nz)
    steep_t = np.clip(steep_t + 0.25 * np.maximum(conv, 0) * smoothstep(34, 50, sl), 0, 1)
    snow_h = smoothstep(snowline - 40 + 60 * nm, snowline + 60 + 60 * nm, h + 8 * nz)
    forest = (1 - smoothstep(forest_top - 60, forest_top + 40, h + 30 * nm)) * (1 - smoothstep(36, 52, sl))
    snow = np.clip(snow_h * (1 - steep_t), 0, 1)
    snow = np.clip(snow + 0.5 * (1 - steep_t) * smoothstep(0.6, 0.0, snow_h) * 0, 0, 1)
    snow = snow * (1 - 0.7 * forest)
    col = np.zeros(h.shape + (3,), F32)
    rock = ROCK[None, None, :] * (1 + 0.55 * nz[..., None] + 0.25 * nm[..., None])
    fcol = FOREST[None, None, :] * np.clip(1 + 1.1 * nz[..., None], 0.2, 2.2)
    base = rock * (1 - forest[..., None]) + fcol * forest[..., None]
    snowc = SNOW[None, None, :] * np.clip(1 + 0.05 * nz[..., None], 0.8, 1.1)
    col = base * (1 - snow[..., None]) + snowc * snow[..., None]
    aux = np.zeros(h.shape + (3,), F32)
    aux[..., 0] = 0.78 * (1 - snow) + 0.62 * snow + 0.15 * forest
    aux[..., 1] = 0.30 * (1 - snow) + 0.45 * snow
    L.col, L.aux = col.astype(F32), aux.astype(F32)
    return L


# --------------------------------------------------------------------------- perspective mesh
def persp_axes(y0, y1, ncols, tan_half, ratio):
    ys = [y0]
    while ys[-1] < y1:
        r = ratio(ys[-1]) if callable(ratio) else ratio
        ys.append(ys[-1] * (1 + r))
    ys = np.array(ys, np.float64)
    s = np.linspace(-tan_half, tan_half, ncols)
    return ys, s


def build_mesh(layers, ys, s, base_fn=None, floor=-8.0):
    """layers: list of Layer (colour/aux set).  returns P (R,C,3), col (R,C,3), aux (R,C,3)"""
    X = (s[None, :] * ys[:, None]).astype(F32)
    Y = np.broadcast_to(ys[:, None].astype(F32), X.shape).copy()
    best = np.full(X.shape, floor, F32)
    col = np.zeros(X.shape + (3,), F32)
    aux = np.zeros(X.shape + (3,), F32)
    col[...] = ROCK
    aux[..., 0] = 0.8
    for L in layers:
        ins = L.inside(X, Y)
        if not ins.any():
            continue
        # only sample the bounding rows/cols that can be inside
        rr = np.where(ins.any(1))[0]
        r0, r1 = rr[0], rr[-1] + 1
        cc = np.where(ins[r0:r1].any(0))[0]
        c0, c1 = cc[0], cc[-1] + 1
        Xs, Ys = X[r0:r1, c0:c1], Y[r0:r1, c0:c1]
        hs = L.sample(Xs, Ys)
        better = ins[r0:r1, c0:c1] & (hs > best[r0:r1, c0:c1])
        if not better.any():
            continue
        best[r0:r1, c0:c1] = np.where(better, hs, best[r0:r1, c0:c1])
        for k in range(3):
            if L.col is not None:
                cs = L.sample(Xs, Ys, L.col[..., k])
                col[r0:r1, c0:c1, k] = np.where(better, cs, col[r0:r1, c0:c1, k])
            if L.aux is not None:
                au = L.sample(Xs, Ys, L.aux[..., k])
                aux[r0:r1, c0:c1, k] = np.where(better, au, aux[r0:r1, c0:c1, k])
    P = np.stack([X, Y, best], -1)
    return P, col, aux


# --------------------------------------------------------------------------- composed massifs (view-angle directed)
def pk(az_deg, elev_deg, dist, wdeg, depth=1.3, cam_h=6.0, stretch=1.0):
    """a peak described the way a photographer sees it: azimuth, elevation of its summit, distance, angular width"""
    t = np.tan(np.deg2rad(elev_deg))
    return dict(x=dist * np.tan(np.deg2rad(az_deg)), y=dist, h=dist * t + cam_h,
                wx=dist * np.tan(np.deg2rad(wdeg)), wy=dist * np.tan(np.deg2rad(wdeg)) * depth, stretch=stretch)


def massif_layer(x0, x1, y0, y1, res, peaks, seed, wl, octaves=10, detail=1.0, gain=2.1, sharp=1.8, talus=36.0,
                 erode_iters=50, base_h=0.0, flat_valley=26.0, fill=0.15, saddle=0.12, warp=0.0, rm2=0.0):
    """height field = sum of elliptical bumps (the composition) x ridged multifractal (the structure).
    Each peak's amplitude is corrected so its summit really reaches the requested height."""
    shape = grid_xy(x0, x1, y0, y1, res)
    ny, nx = shape
    X = (x0 + np.arange(nx, dtype=F32) * res)[None, :]
    Y = (y0 + np.arange(ny, dtype=F32) * res)[:, None]
    rm = ridged_mf(shape, res, wl, octaves, seed, gain=gain, sharp=sharp)
    rm = rm / max(float(np.percentile(rm, 99.7)), 1e-6)
    if warp:
        # domain warp: ridges curve and branch instead of radiating from each summit
        wx_ = fnoise(shape, 2.6, seed + 61, fmin=res / (wl * 3.0), fmax=res / (wl * 0.5)) * warp * wl / res
        wy_ = fnoise(shape, 2.6, seed + 62, fmin=res / (wl * 3.0), fmax=res / (wl * 0.5)) * warp * wl / res
        yy_, xx_ = np.mgrid[0:ny, 0:nx].astype(F32)
        rm = ndi.map_coordinates(rm, [yy_ + wy_, xx_ + wx_], order=1, mode="nearest").astype(F32)
    if rm2:
        # a second, finer, differently-seeded ridge set breaks the 'one cone per peak' look
        r2_ = ridged_mf(shape, res, wl * 0.35, octaves, seed + 7, gain=gain, sharp=sharp)
        r2_ = r2_ / max(float(np.percentile(r2_, 99.7)), 1e-6)
        rm = (1 - rm2) * rm + rm2 * r2_
    wob = fnoise(shape, 2.4, seed + 4, fmin=res / (wl * 1.5), fmax=res / (wl * 0.2))   # lump the footprint a bit
    ux = np.linspace(0, 1, nx, dtype=F32)[None, :]
    uy = np.linspace(0, 1, ny, dtype=F32)[:, None]
    win = smoothstep(0, 0.10, ux) * smoothstep(0, 0.10, 1 - ux) * smoothstep(0, 0.10, uy) * smoothstep(0, 0.10, 1 - uy)

    def bump(p, a):
        dx = (X - p["x"]) / p["wx"]
        dy = (Y - p["y"]) / p["wy"]
        r2 = dx * dx + dy * dy
        return a * np.exp(-(np.maximum(r2, 0) ** 0.8) * (1.0 + 0.18 * wob))

    amp = [p["h"] for p in peaks]
    for it in range(3):
        mass = np.zeros(shape, F32)
        for p, a in zip(peaks, amp):
            mass += bump(p, a)
        h = mass * (1.0 - detail * 0.5 + detail * 1.05 * rm) * win + base_h
        # correct each peak so its summit lands on the requested height
        for k, p in enumerate(peaks):
            ix = int(np.clip((p["x"] - x0) / res, 0, nx - 1))
            iy = int(np.clip((p["y"] - y0) / res, 0, ny - 1))
            rx, ry = max(int(0.5 * p["wx"] / res), 2), max(int(0.5 * p["wy"] / res), 2)
            win_h = h[max(iy - ry, 0):iy + ry + 1, max(ix - rx, 0):ix + rx + 1]
            if win_h.size:
                amp[k] *= float(np.clip(p["h"] / max(win_h.max(), 1.0), 0.5, 2.5)) ** 0.9
    h = thermal(h, res, talus, erode_iters)
    h = smooth_valleys(h, res, 3.0 * res, flat_valley, fill=fill)
    # erosion lowered the summits: one corrective pass, local factor = bump-weighted ratio target/achieved
    num = np.zeros(shape, F32)
    den = np.full(shape, 1e-6, F32)
    for k, p in enumerate(peaks):
        ix = int(np.clip((p["x"] - x0) / res, 0, nx - 1))
        iy = int(np.clip((p["y"] - y0) / res, 0, ny - 1))
        rx, ry = max(int(0.5 * p["wx"] / res), 2), max(int(0.5 * p["wy"] / res), 2)
        wh = h[max(iy - ry, 0):iy + ry + 1, max(ix - rx, 0):ix + rx + 1]
        f = float(np.clip(p["h"] / max(wh.max(), 1.0), 0.8, 2.0)) if wh.size else 1.0
        w = bump(p, 1.0)
        num += w * f
        den += w
    fac = (num + 1.0 * 1e-6) / den
    fac = np.where(den > 0.02, fac, 1.0)
    h = h * np.clip(fac, 0.8, 2.0)
    return h.astype(F32)


def skyline(seed, az0, az1, n, e_lo, e_hi, dist_lo, dist_hi, w_lo, w_hi, depth=1.3, skew=1.3, shape=None):
    """a run of n peaks across an azimuth span.  shape(az)->0..1 multiplies the elevation range (to open gaps)"""
    rng = np.random.default_rng(seed)
    azs = np.linspace(az0, az1, n) + rng.uniform(-0.35, 0.35, n) * (az1 - az0) / n
    out = []
    for az in azs:
        u = rng.random() ** skew
        k = 1.0 if shape is None else float(shape(az))
        e = e_lo + (e_hi - e_lo) * u * k
        out.append(pk(az, e, rng.uniform(dist_lo, dist_hi), rng.uniform(w_lo, w_hi), depth=depth))
    return out


# --------------------------------------------------------------------------- near shore: snow banks, boulders, ice
def near_shore_layer(seed, x_lim=26.0, y0=16.0, y1=90.0, res=0.06, banks=((-1, 11.0, 0.11), (1, 13.0, 0.09)),
                     boulders=None, ice_w=2.5, flat=0.0):
    """snow banks and boulders at the bottom corners of the picture + a rim of glossy ice at the waterline.
    banks: (side, edge_x_at_y0, edge_slope) ; boulders: (x, y, radius, height, squash)"""
    shape = grid_xy(-x_lim, x_lim, y0, y1, res)
    ny, nx = shape
    X = (-x_lim + np.arange(nx, dtype=F32) * res)[None, :]
    Y = (y0 + np.arange(ny, dtype=F32) * res)[:, None]
    rm = ridged_mf(shape, res, 6.0, 9, seed, sharp=1.4)
    wob = fnoise(shape, 2.4, seed + 1, fmin=res / 14.0, fmax=res / 0.6)
    lump = fnoise(shape, 2.2, seed + 2, fmin=res / 30.0, fmax=res / 1.5)
    h = np.full(shape, -6.0, F32)
    land = np.zeros(shape, F32)
    for side, ex, sl in banks:
        edge = ex + sl * (Y - y0) + 2.2 * lump
        d = side * X                       # distance toward the bank side
        dd = d - edge
        ramp = 0.24 * dd
        bank = np.where(dd > 0, np.minimum(0.24 * dd, 1.6 + 0.5 * wob) + 0.35 * rm * smoothstep(0, 3, dd), -6 + 0 * dd)
        bank = np.where(dd > -25, np.maximum(bank, 0.24 * dd), bank)
        h = np.maximum(h, bank.astype(F32))
    for (bx, by, br, bh, sq) in (boulders or []):
        dx, dy = (X - bx) / br, (Y - by) / (br * sq)
        r = np.sqrt(dx * dx + dy * dy)
        prof = np.exp(-(r ** 2.4) * 1.1)
        rough = 0.55 + 0.9 * rm + 0.25 * wob
        hb = bh * prof * rough - 0.25 * (1 - prof)
        if flat:
            hb = np.minimum(hb, flat * bh * (1.0 + 0.12 * wob))      # tabular top
        h = np.maximum(h, hb.astype(F32))
    h = np.maximum(h, -6.0)
    h = smooth_valleys(h, res, 3 * res, 45.0)
    return h.astype(F32)


def colour_near(L, seed):
    colour_layer(L, seed, snowline=-5000.0, forest_top=-5000.0, steep=(52.0, 72.0))
    h = L.h
    # ice rim: low, shallow ground hugging the waterline
    ice = smoothstep(0.45, 0.05, h) * smoothstep(-0.30, 0.0, h) * (1 - smoothstep(14, 30, slope_deg(h, L.res)))
    L.col = L.col * (1 - ice[..., None]) + ICE[None, None, :] * ice[..., None]
    L.aux[..., 0] = L.aux[..., 0] * (1 - ice) + 0.10 * ice
    L.aux[..., 1] = L.aux[..., 1] * (1 - ice) + 0.9 * ice
    return L


def blobs_field(X, Y, shape, res, seed, boulders):
    """smooth, rough, rounded boulders: (x, y, radius, height, squash)"""
    rm = ridged_mf(shape, res, 6.0, 9, seed, sharp=1.4)
    wob = fnoise(shape, 2.4, seed + 1, fmin=res / 14.0, fmax=res / 0.6)
    h = np.full(shape, -50.0, F32)
    for (bx, by, br, bh, sq) in boulders:
        dx, dy = (X - bx) / br, (Y - by) / (br * sq)
        r = np.sqrt(dx * dx + dy * dy)
        prof = np.exp(-(r ** 2.4) * 1.1)
        rough = 0.55 + 0.9 * rm + 0.25 * wob
        h = np.maximum(h, (bh * prof * rough - 0.25 * (1 - prof)).astype(F32))
    return h
