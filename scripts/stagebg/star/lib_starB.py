"""lib_starB - private helpers for batch starB (M13, Thor's Helmet, Vela PWN, Southern Ring, Butterfly,
Red Spider, Mira's tail, Beta Lyrae).  Built on slib.py / vol.py (read-only); copies of the few lib_starA helpers
are made here so concurrent edits of that file cannot change these scenes.
Hi-res frame 1200x2400, linear light, (3,H,W)."""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from slib import *                      # noqa: F401,F403
from slib import _stamp, _splat, OUTDIR  # noqa: F401
from vol import warp  # noqa: F401

WORKB = os.path.join(OUTDIR, 'work', 'starB')
os.makedirs(WORKB, exist_ok=True)
VEC = lambda *a: np.array(a, F32)
splat = _splat
stamp = _stamp


# ----------------------------------------------------------------------------- statistics
def pl_flux(rng, n, fmin, fmax, slope):
    u = rng.random(n)
    a, b = fmin ** -slope, fmax ** -slope
    return (a - u * (a - b)) ** (-1.0 / slope)


def plummer(rng, n, a, rmax, q=1.0, th=0.0):
    out_x, out_y = [], []
    need = n
    while need > 0:
        u = rng.random(need * 2)
        r = a / np.sqrt(np.maximum(u ** (-1.0) - 1.0, 1e-9))
        r = r[r < rmax][:need]
        ph = rng.random(len(r)) * 2 * np.pi
        out_x.append(r * np.cos(ph))
        out_y.append(r * np.sin(ph))
        need -= len(r)
    x = np.concatenate(out_x)
    y = np.concatenate(out_y) * q
    c, s = np.cos(th), np.sin(th)
    return c * x - s * y, s * x + c * y


def temp_colors(t):
    """t in 0..1: 0 = hot blue-white, .5 = white-yellow, 1 = deep orange-red. (n,3)"""
    c = ramp(np.clip(t, 0, 1), [(0.0, (0.60, 0.72, 1.0)), (0.18, (0.78, 0.86, 1.0)), (0.38, (1.0, 0.98, 0.94)),
                                (0.55, (1.0, 0.90, 0.72)), (0.75, (1.0, 0.74, 0.46)), (1.0, (1.0, 0.52, 0.30))])
    return c.T.astype(F32)


def redden(cols, tau):
    k = np.array([0.55, 1.0, 1.55], F32)
    return cols * np.exp(-tau[:, None] * k[None, :] * 0.8)


def render_stars(xs, ys, flux, cols, sig=1.35, thr=0.5, spike_flux=14.0, ang=np.deg2rad(45.0), spike_gain=0.7):
    """faint stars: bilinear splat + one gaussian; brighter: analytic stamps with halos; brightest: aligned spikes."""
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


def color_halo(xs, ys, flux, cols, sigma=3.0, k=0.20, fmin=2.0, pw=0.7):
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


def field_stars(rng, n, dens=None, fmin=0.011, fmax=7.0, slope=1.7, sig=1.30, spike_flux=12.0, tau=None,
                warm=0.25, ang=np.deg2rad(45), spike_gain=0.9, thr=0.45):
    """a plain power-law star field. dens (H,W) steers positions; tau (H,W) reddens/dims through dust."""
    if dens is None:
        xs = rng.random(n) * W
        ys = rng.random(n) * H
    else:
        d = dens.astype(np.float64).ravel()
        d /= d.sum()
        idx = rng.choice(d.size, size=n, p=d)
        ys, xs = np.divmod(idx, W)
        xs = xs + rng.random(n)
        ys = ys + rng.random(n)
    fl = pl_flux(rng, n, fmin, fmax, slope)
    cs = star_colors(n, rng, warm)
    if tau is not None:
        xi = np.clip(xs.astype(int), 0, W - 1)
        yi = np.clip(ys.astype(int), 0, H - 1)
        t = tau[yi, xi]
        cs = redden(cs, t)
        fl = fl * np.exp(-t * 0.9)
    return render_stars(xs, ys, fl, cs, sig=sig, thr=thr, spike_flux=spike_flux, ang=ang, spike_gain=spike_gain), (xs, ys, fl, cs)


def extra_stars(items, sig=1.30, ang=np.deg2rad(45)):
    """explicit bright stars: (fx, fy, flux, rgb, spike_gain) in frame fractions"""
    img = np.zeros((3, H, W), F32)
    for (u, v, f, c, sg) in items:
        stamp(img, u * W, v * H, f, np.array(c, F32), sig, spikes=sg > 0, ang=ang, spike_gain=sg)
    return img


# ----------------------------------------------------------------------------- dust
def dust_tau(seed, scale_min=1 / 1100, scale_max=1 / 14, thresh=0.15, gain=1.6, beta=2.5, mask=None, aniso=None, rot=None):
    n = fnoise((H, W), beta, seed, fmin=scale_min, fmax=scale_max, aniso=aniso, rot=rot)
    m = fnoise((H, W), 2.2, seed + 1, fmin=1 / 140, fmax=1 / 8)
    x = n + 0.35 * m
    t = smoothstep(thresh, thresh + 1.4, x) ** 1.3 * gain
    if mask is not None:
        t = t * mask
    return t.astype(F32)


# ----------------------------------------------------------------------------- shape helpers
def rot_coords(cx, cy, th, wx=None, wy=None):
    """(u, v) pixel coordinates in a frame rotated by th (u along the axis)"""
    x = XX - cx
    y = YY - cy
    if wx is not None:
        x = x + wx
        y = y + wy
    c, s = np.cos(th), np.sin(th)
    return (c * x + s * y).astype(F32), (-s * x + c * y).astype(F32)


def edge_glow(d, w):
    """thin bright line at signed distance d == 0 (gaussian of width w)"""
    return np.exp(-(d / w) ** 2).astype(F32)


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
    p = os.path.join(WORKB, '%s_%s.png' % (sid, tag))
    im.save(p)
    return p


# ----------------------------------------------------------------------------- wispy / fibrous textures
def wisps(seed, sigma, fmin, fmax, aniso=(1.0, 6.0), rot=0.0, warp_amp=40.0, warp_f=(1 / 800, 1 / 220), beta=2.3):
    """lognormal fibrous texture: stretched noise, gently curved by a domain warp; unit-ish median, positive."""
    n = fnoise((H, W), beta, seed, fmin=fmin, fmax=fmax, aniso=aniso, rot=rot)
    if warp_amp:
        wx, wy = warp_field(seed + 100, warp_amp, warp_f[0], warp_f[1])
        n = warp(n, wx, wy)
    return np.exp(sigma * np.clip(n, -3.2, 3.2)).astype(F32)


def strands(seed, width, fmin, fmax, aniso=(1.0, 8.0), rot=0.0, warp_amp=40.0, warp_f=(1 / 800, 1 / 220), beta=2.3):
    """thin fairly straight, gently curved strands (contours of a strongly stretched noise field)"""
    n = fnoise((H, W), beta, seed, fmin=fmin, fmax=fmax, aniso=aniso, rot=rot)
    if warp_amp:
        wx, wy = warp_field(seed + 100, warp_amp, warp_f[0], warp_f[1])
        n = warp(n, wx, wy)
    return thin_lines(n, width)


def norm99(a, pct=99.0):
    return (a / (np.percentile(a, pct) + 1e-9)).astype(F32)


def arc_family(seed, cxf, cyf, period, wd, warp_amp=70.0, jitter=0.35, clump_sigma=1.1, vary=0.30):
    """family of roughly parallel curved filaments (arcs of big circles around a far centre), wavy, with
    spacing that drifts and brightness that breaks them into segments. returns (H,W) ~0..1.5"""
    r = np.hypot(XX - cxf, YY - cyf)
    wx = fnoise((H, W), 2.6, seed, fmin=1 / 900, fmax=1 / 90) * warp_amp
    var = 1.0 + vary * fnoise((H, W), 3.0, seed + 1, fmin=1 / 1500, fmax=1 / 350)
    jit = fnoise((H, W), 2.4, seed + 2, fmin=1 / 260, fmax=1 / 25) * jitter
    ph = (r + wx) / (period * var) + jit
    fr = ph - np.floor(ph) - 0.5
    line = np.exp(-(fr / wd) ** 2)
    clump = np.exp(clump_sigma * np.clip(fnoise((H, W), 2.5, seed + 3, fmin=1 / 700, fmax=1 / 45, aniso=(1.0, 2.0), rot=np.arctan2(YY[0, 0] - cyf, XX[0, 0] - cxf)), -3, 3))
    clump = clump / np.percentile(clump, 97)
    return (line * np.clip(clump, 0, 1.6)).astype(F32)
