"""lib_starA - private helpers for batch starA (clusters, remnants, Sun, bipolar nebulae).
Built on slib.py (read-only). Hi-res frame 1200x2400, linear light, (3,H,W)."""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from slib import *                      # noqa: F401,F403
from slib import _stamp, _splat, OUTDIR  # noqa: F401
from vol import warp  # noqa: F401

WORKA = os.path.join(OUTDIR, 'work', 'starA')
os.makedirs(WORKA, exist_ok=True)
VEC = lambda *a: np.array(a, F32)


# ----------------------------------------------------------------------------- statistics
def pl_flux(rng, n, fmin, fmax, slope):
    u = rng.random(n)
    a, b = fmin ** -slope, fmax ** -slope
    return (a - u * (a - b)) ** (-1.0 / slope)


def plummer(rng, n, a, rmax, q=1.0, th=0.0):
    """Plummer-sphere projected positions, truncated at rmax, flattened by q, rotated th. returns dx,dy"""
    out_x, out_y = [], []
    need = n
    while need > 0:
        u = rng.random(need * 2)
        r = a / np.sqrt(np.maximum(u ** (-1.0) - 1.0, 1e-9))     # projected Plummer: M(<R)/M = R^2/(R^2+a^2)
        r = r[r < rmax][:need]
        ph = rng.random(len(r)) * 2 * np.pi
        out_x.append(r * np.cos(ph))
        out_y.append(r * np.sin(ph))
        need -= len(r)
    x = np.concatenate(out_x)
    y = np.concatenate(out_y) * q
    c, s = np.cos(th), np.sin(th)
    return c * x - s * y, s * x + c * y


def redden(cols, tau):
    """cols (n,3), tau (n,) visual extinction-ish -> reddened colours (blue absorbed most)"""
    k = np.array([0.55, 1.0, 1.55], F32)
    return cols * np.exp(-tau[:, None] * k[None, :] * 0.8)


def temp_colors(t):
    """t in 0..1: 0 = hot blue-white, 0.5 = white-yellow, 1 = deep orange-red. (n,3)"""
    c = ramp(np.clip(t, 0, 1), [(0.0, (0.60, 0.72, 1.0)), (0.18, (0.78, 0.86, 1.0)), (0.38, (1.0, 0.98, 0.94)),
                                (0.55, (1.0, 0.90, 0.72)), (0.75, (1.0, 0.74, 0.46)), (1.0, (1.0, 0.52, 0.30))])
    return c.T.astype(F32)


def render_stars(xs, ys, flux, cols, sig=1.35, thr=0.5, spike_flux=14.0, ang=np.deg2rad(45.0), spike_gain=0.7,
                 halo_from=1.2):
    """faint stars: bilinear splat + one gaussian (no grid, no clumps); brighter: analytic stamps with halos;
    brightest: stamps with aligned 4-point diffraction spikes."""
    xs = np.asarray(xs, np.float64)
    ys = np.asarray(ys, np.float64)
    ok = (xs > -90) & (xs < W + 90) & (ys > -90) & (ys < H + 90)
    xs, ys, flux, cols = xs[ok], ys[ok], np.asarray(flux)[ok], np.asarray(cols)[ok]
    img = np.zeros((3, H, W), F32)
    fa = flux < thr
    _splat(img, xs[fa], ys[fa], cols[fa] * (flux[fa] * 2 * np.pi * sig * sig)[:, None])
    img = np.stack([ndi.gaussian_filter(c, sig, mode='constant') for c in img])
    idx = np.where(~fa)[0]
    idx = idx[np.argsort(flux[idx])]
    for i in idx:
        f = flux[i]
        _stamp(img, xs[i], ys[i], f, cols[i], sig, spikes=f > spike_flux, ang=ang, spike_gain=spike_gain)
    return img


# ----------------------------------------------------------------------------- dust
def dust_tau(seed, scale_min=1 / 1100, scale_max=1 / 14, thresh=0.15, gain=1.6, beta=2.5, mask=None, aniso=None, rot=None):
    """optical depth map: clumpy, filamentary, with sharp-ish edges"""
    n = fnoise((H, W), beta, seed, fmin=scale_min, fmax=scale_max, aniso=aniso, rot=rot)
    m = fnoise((H, W), 2.2, seed + 1, fmin=1 / 140, fmax=1 / 8)
    x = n + 0.35 * m
    t = smoothstep(thresh, thresh + 1.4, x) ** 1.3 * gain
    if mask is not None:
        t = t * mask
    return t.astype(F32)


# ----------------------------------------------------------------------------- arc-space strands (sheets / ropes)
def circle3(p1, p2, p3):
    ax, ay = p1
    bx, by = p2
    cx, cy = p3
    d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by))
    ux = ((ax * ax + ay * ay) * (by - cy) + (bx * bx + by * by) * (cy - ay) + (cx * cx + cy * cy) * (ay - by)) / d
    uy = ((ax * ax + ay * ay) * (cx - bx) + (bx * bx + by * by) * (ax - cx) + (cx * cx + cy * cy) * (bx - ax)) / d
    return ux, uy, float(np.hypot(ax - ux, ay - uy))


def arc_map(grid, cx, cy, R, th0, wx, wy, ds=1.0):
    """sample an arc-space grid (rows = d across the arc, centred; cols = arc length from th0) into image space"""
    Nd, Ns = grid.shape
    x = XX - cx + wx
    y = YY - cy + wy
    r = np.sqrt(x * x + y * y)
    th = np.arctan2(y, x)
    thm = th0 + 0.5 * Ns * ds / R
    th = (th - thm + np.pi) % (2 * np.pi) - np.pi + thm
    gi = r - R + Nd / 2.0
    gj = (th - th0) * R / ds
    return ndi.map_coordinates(grid, [gi, gj], order=1, mode='constant').astype(F32)


def strand_grid(seed, Nd, Ns, width, fmin=1 / 300, fmax=1 / 9, aniso=(1.0, 6.0), beta=2.3, mod=0.9):
    """thin constant-width contour lines of an anisotropic noise field with lognormal brightness along each strand"""
    n = fnoise((Nd, Ns), beta, seed, fmin=fmin, fmax=fmax, aniso=aniso)
    ln = thin_lines(n, width)
    amp = np.exp(mod * np.clip(fnoise((Nd, Ns), 2.4, seed + 7, fmin=1 / 700, fmax=1 / 25, aniso=(1.0, 5.0)), -3, 3))
    return (ln * amp).astype(F32)


# ----------------------------------------------------------------------------- grade
def grade(lin, sid, target=0.14, sat=1.12, vig=0.18, calm_start=0.5, calm_floor=0.42, bloom=0.07, bloom_thr=0.7,
          exposure=None, lift=0.012, seed=11):
    if exposure is None:
        exposure = auto_expose(lin, target, sat, 0.0)
    lin = bloom_soft(lin, thresh=bloom_thr / exposure, strength=bloom)
    lin = vignette(lin, vig)
    lin = calm(lin, calm_start, calm_floor)
    p, ex = finish(lin, sid, exposure=exposure, sat=sat, lift=lift, seed=seed)
    return p, ex


def save_crop(sid, tag, x0, y0, x1, y1, scale=2):
    """crop of the final master (600x1200 coordinates) enlarged for inspection"""
    im = Image.open(os.path.join(OUTDIR, sid + '.png')).convert('RGB').crop((x0, y0, x1, y1))
    im = im.resize(((x1 - x0) * scale, (y1 - y0) * scale), Image.LANCZOS)
    p = os.path.join(WORKA, '%s_%s.png' % (sid, tag))
    im.save(p)
    return p

stamp = _stamp


def color_halo(xs, ys, flux, cols, sigma=3.0, k=0.20, fmin=2.0, pw=0.7):
    """coloured glow around the brighter stars (the stamp core whitens; this keeps the hue visible around it)"""
    xs = np.asarray(xs, np.float64)
    ys = np.asarray(ys, np.float64)
    flux = np.asarray(flux)
    m = flux >= fmin
    img = np.zeros((3, H, W), F32)
    if m.sum() == 0:
        return img
    amp = k * flux[m] ** pw * 2 * np.pi * sigma * sigma
    _splat(img, xs[m], ys[m], np.asarray(cols)[m] * amp[:, None])
    return np.stack([ndi.gaussian_filter(c, sigma, mode='constant') for c in img])
splat = _splat


def warp(img, dx, dy, order=1):
    """vol.warp with mode='constant': the 'nearest' edge mode smears the border pixels into horizontal streaks"""
    h, w = img.shape
    yy, xx = np.mgrid[0:h, 0:w].astype(F32)
    return ndi.map_coordinates(img, [yy + dy, xx + dx], order=order, mode='constant')
