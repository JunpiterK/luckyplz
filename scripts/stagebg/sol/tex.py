# -*- coding: utf-8 -*-
"""Texture generation for the solar-system family. Reuses the proven numpy generators of
scripts/blender/planet_textures.py (output redirected into the work folder) and adds our own
rings / saturn / lunar height field."""
import os, sys, math
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
WORK = os.path.join(ROOT, 'scripts', 'stagebg', 'out', 'work', 'sol')
TEX = os.path.join(WORK, 'tex')
os.makedirs(TEX, exist_ok=True)
sys.path.insert(0, os.path.join(ROOT, 'scripts', 'blender'))
import planet_textures as pt  # noqa: E402
pt.OUT = TEX


def path(name):
    return os.path.join(TEX, name)


def have(*names):
    return all(os.path.exists(path(n)) for n in names)


def ensure_jupiter():
    if not have('tex_sz_jupiter.png'):
        pt.tex_jupiter_v2((2048, 4096))


def ensure_earth():
    if not have('tex_sz_earth.png', 'tex_sz_earth_clouds.png'):
        pt.tex_sz_earth((2048, 4096))


def ensure_io():
    if not have('tex_sz_io.png'):
        pt.tex_io((512, 1024))


def ensure_moon():
    if not have('tex_sz_moon.png'):
        pt.tex_sz_moon((1024, 2048))

if __name__ == '__main__':
    for f in (ensure_jupiter, ensure_earth, ensure_io, ensure_moon):
        f()
    print(os.listdir(TEX))


# ======================================================================= Saturn (own, finer than v2)
def _grad1d(n, scales, seed, wrap=False):
    """1-D fractal noise in [-1,1]: list of (cells, amp)."""
    r = np.random.default_rng(seed)
    out = np.zeros(n, np.float64)
    x = np.arange(n) / n
    for cells, amp in scales:
        k = r.standard_normal(int(cells) + 4)
        xi = x * cells
        i0 = np.floor(xi).astype(int)
        f = xi - i0
        f = f * f * (3 - 2 * f)
        out += amp * (k[i0 + 1] * (1 - f) + k[i0 + 2] * f)
    return out / max(1e-6, sum(a for _, a in scales))


def ensure_saturn(shape=(2048, 4096)):
    if have('saturn_c.png'):
        return
    h, w = shape
    lat, lon = pt._sz_ll(shape)
    # east-west flowing turbulence wobbles the band edges; fine anisotropic streaks inside the bands
    t1 = pt._sz_fbm(shape, 5, 5, seed=301, stretch=7.0)
    t2 = pt._sz_fbm(shape, 24, 5, seed=302, stretch=5.0)
    t3 = pt._sz_fbm(shape, 80, 4, seed=303, stretch=3.0)
    shear = np.cos(np.radians(lat)) ** 0.5
    latd = lat + ((t1 - 0.5) * 1.6 + (t2 - 0.5) * 0.9 + (t3 - 0.5) * 0.25) * shear
    # band profile along latitude: broad structure + many fine belts of varying contrast
    ys = np.linspace(90, -90, 4096)
    broad = [(90, 0.62), (80, 0.66), (68, 0.74), (58, 0.80), (48, 0.70), (40, 0.88), (33, 0.78), (24, 0.92), (14, 0.97),
             (6, 1.00), (0, 0.99), (-6, 0.97), (-14, 0.93), (-24, 0.80), (-34, 0.90), (-44, 0.78), (-56, 0.74), (-70, 0.66), (-90, 0.55)]
    bl = np.interp(-ys, [-b[0] for b in broad], [b[1] for b in broad])
    fine = _grad1d(4096, [(40, 1.0), (90, 0.8), (200, 0.55), (420, 0.35), (900, 0.2)], 304)
    amp = 0.11 + 0.05 * np.cos(np.radians(ys)) ** 2
    prof = bl * (1 + amp * fine)
    prof_img = np.repeat(prof[:, None].astype(np.float32), 4, axis=1)
    pi = Image.fromarray(prof_img, 'F')
    # sample profile at warped latitude
    yy = (90 - latd) / 180 * 4095
    p = np.asarray(ndi_map(prof, yy))
    # hue shift: warmer gold in the tropics, cooler grey-green toward the poles
    warm = np.clip((np.abs(latd) - 35) / 50.0, 0, 1)[..., None]
    c_hi = np.array([0.935, 0.780, 0.525], np.float32)        # butterscotch zones
    c_lo = np.array([0.735, 0.555, 0.340], np.float32)        # ochre belts
    c_pole = np.array([0.52, 0.56, 0.60], np.float32)
    k = np.clip((p - 0.50) / 0.50, 0, 1)[..., None]
    rgb = c_lo * (1 - k) + c_hi * k
    rgb = rgb * (1 - 0.0) + (c_pole * (0.55 + 0.6 * p[..., None]) - rgb) * np.clip((warm - 0.35) / 0.65, 0, 1) * 0.65
    rgb = rgb * (0.80 + 0.20 * p[..., None]) * 1.0
    # fine cloud mottling (very low contrast, Saturn is bland)
    m = pt._sz_fbm(shape, 160, 4, seed=305, stretch=4.0)
    rgb = rgb * (0.94 + 0.12 * m[..., None])
    # a few pale storm streaks / spots near 40N and 35S
    rs = np.random.default_rng(306)
    for la, lo, rr, c in [(40.5, 20, 3.0, 1.0), (41, 55, 1.6, 1.0), (-35.5, -90, 2.4, 1.0), (38, -130, 1.4, 0.9), (-29.5, 80, 2.0, 0.95)]:
        e = pt._sz_ellipse(lat, lon, la, lo, rr * 0.55, rr * 1.6)
        rgb = pt._sz_mix(rgb, pt._sz_col(shape, (0.95, 0.88, 0.72)), (1 - pt._sz_smoothstep(0.2, 1.0, e)) * 0.30 * c)
    # north-polar hexagon: very faint, slightly bluer and darker
    th = np.radians(lon)
    rr_ = 90 - lat
    hexr = 12.5 / np.cos(((th + math.pi / 6) % (math.pi / 3)) - math.pi / 6)
    ins = 1.0 - pt._sz_smoothstep(-2.5, 2.5, rr_ - hexr)
    rim = np.exp(-((rr_ - hexr) / 0.7) ** 2)
    rgb = pt._sz_mix(rgb, pt._sz_col(shape, (0.45, 0.53, 0.58)), ins * 0.10 * (lat > 60))
    rgb = pt._sz_mix(rgb, pt._sz_col(shape, (0.88, 0.84, 0.72)), rim * 0.04 * (lat > 60))
    rgb = np.clip(rgb, 0, 1)
    # shear billows along belt edges + fine zonal filaments (same trick as the Jupiter detail pass, gentler)
    from scipy import ndimage as ndi
    lum = rgb @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    g = np.abs(np.gradient(ndi.gaussian_filter(lum, (3, 6)), axis=0))
    edge = ndi.gaussian_filter(np.clip(g / np.percentile(g, 97), 0, 1), (2, 10))
    yy0, xx0 = np.mgrid[0:h, 0:w].astype(np.float32)
    for cells, amp, st, sd in ((50, 5.0, 3.0, 601), (130, 3.0, 2.4, 603), (300, 1.6, 1.8, 605)):
        nx = pt._sz_fbm(shape, cells, 4, seed=sd, stretch=st) - 0.5
        ny = pt._sz_fbm(shape, cells, 4, seed=sd + 1, stretch=st) - 0.5
        wgt = 0.2 + 0.8 * edge
        rgb = pt._sz_sample(rgb, yy0 + ny * amp * 1.4 * wgt, xx0 + nx * amp * 5.0 * wgt)
    f1 = pt._sz_fbm(shape, 380, 3, seed=611, stretch=9.0)
    rgb = np.clip(rgb * (0.94 + 0.10 * f1[..., None]), 0, 1)
    Image.fromarray((rgb * 255 + 0.5).astype(np.uint8), 'RGB').save(path('saturn_c.png'))


def ndi_map(prof, yy):
    from scipy import ndimage as ndi
    return ndi.map_coordinates(prof, [yy], order=1, mode='nearest') if yy.ndim == 1 else \
        ndi.map_coordinates(prof, [yy.reshape(-1)], order=1, mode='nearest').reshape(yy.shape)


def ensure_saturn_rings(width=8192, mu0=0.62):
    """Radial colour + opacity strips. Real structure (radii in Saturn radii): D, C (Maxwell gap), B (inner
    transparent, outer dense), Cassini Division (not empty), A with Encke + Keeler gaps, F ring.
    Thousands of ringlets: optical depth is multiplied by multi-scale log-normal noise."""
    if have('rings_c.png', 'rings_a.png'):
        return
    r = 1.11 + (2.35 - 1.11) * (np.arange(width) + 0.5) / width
    rs = np.random.default_rng(310)

    def seg(a, b):
        return (r >= a) & (r < b)

    tau = np.zeros(width)
    alb = np.full(width, 0.5)
    # fine structure at four scales; B ring is the most corrugated
    n_big = _grad1d(width, [(60, 1.0), (130, 0.8)], 311)
    n_mid = _grad1d(width, [(400, 1.0), (800, 0.9)], 312)
    n_fine = _grad1d(width, [(1700, 1.0), (3400, 0.9), (6800, 0.7)], 313)
    sharp = np.sign(_grad1d(width, [(900, 1.0), (2300, 0.8)], 314)) * 0.5
    st = n_mid * 0.55 + n_fine * 0.45
    # D ring
    m = seg(1.11, 1.236); tau[m] = 0.004 + 0.01 * (n_mid[m] > 0.2)
    # C ring: 0.05-0.25 with plateaus and the Maxwell gap
    m = seg(1.239, 1.527); u = (r[m] - 1.239) / (1.527 - 1.239)
    tau[m] = (0.14 + 0.2 * u) * np.exp(0.9 * n_big[m] + 0.7 * st[m])
    for gc, gw in ((1.4515, 0.004), (1.495, 0.006)):
        tau[np.abs(r - gc) < gw] *= 0.25
    tau[seg(1.285, 1.31)] *= 0.55
    alb[m] = 0.42
    # B ring: inner region ~0.4-1.0 rising to 1.5-3 in the dense middle; very strong ringlet structure
    m = seg(1.527, 1.951); u = (r[m] - 1.527) / (1.951 - 1.527)
    base = np.interp(u, [0, 0.08, 0.2, 0.32, 0.5, 0.72, 0.9, 1.0], [0.45, 0.8, 1.3, 1.1, 2.0, 2.6, 2.2, 1.7])
    tau[m] = base * np.exp(0.55 * n_big[m] + 0.75 * st[m] + 0.35 * sharp[m])
    alb[m] = np.interp(u, [0, 0.3, 0.7, 1], [0.62, 0.90, 0.92, 0.80])
    # Cassini division: gaps with a few dusty ringlets (optical depth 0.05-0.15)
    m = seg(1.951, 2.027); u = (r[m] - 1.951) / (2.027 - 1.951)
    tau[m] = (0.06 + 0.05 * np.exp(-((u - 0.5) / 0.3) ** 2)) * np.exp(0.8 * st[m])
    tau[seg(1.994, 1.996)] += 0.35       # Huygens ringlet
    alb[m] = 0.32
    # A ring: dense inner edge, 0.5-0.9; Encke & Keeler gaps; strong outer-edge cut
    m = seg(2.027, 2.269); u = (r[m] - 2.027) / (2.269 - 2.027)
    tau[m] = np.interp(u, [0, 0.1, 0.5, 0.9, 1], [1.4, 1.2, 0.95, 0.85, 0.8]) * np.exp(0.55 * n_big[m] + 0.55 * st[m] + 0.2 * sharp[m])
    alb[m] = np.interp(u, [0, 1], [0.62, 0.50])
    tau[np.abs(r - 2.2145) < 0.0028] *= 0.02          # Encke gap (+ Pan's empty lane)
    tau[np.abs(r - 2.2145) < 0.0007] += 0.15 * 0       # Pan wake ringlet omitted
    tau[np.abs(r - 2.2685) < 0.0010] *= 0.05          # Keeler gap
    tau[np.abs(r - 2.2145 + 0.006) < 0.0008] += 0.08
    # F ring: narrow, tau 0.3-0.5
    tau += 0.45 * np.exp(-((r - 2.3265) / 0.0016) ** 2) * (1 + 0.35 * n_fine)
    tau += 0.05 * np.exp(-((r - 2.345) / 0.012) ** 2)
    alb[r > 2.27] = 0.55
    tau = np.clip(tau, 0, 12)
    alpha = 1 - np.exp(-tau / mu0)
    # ringlet colour: the B ring warm cream, A greyer/tan, C grey-brown, with ringlet-to-ringlet tint noise
    col = np.zeros((width, 3))
    warmth = 0.5 + 0.5 * np.clip(_grad1d(width, [(300, 1)], 315) * 1.6, -1, 1)
    base_c = np.array([0.93, 0.85, 0.70]); cool_c = np.array([0.80, 0.79, 0.76])
    col[:] = cool_c
    mC = seg(1.239, 1.527); col[mC] = np.array([0.68, 0.62, 0.55])
    mB = seg(1.527, 1.951); col[mB] = base_c * (0.9 + 0.25 * warmth[mB][:, None]) * np.array([1.02, 0.98, 0.92])
    mA = seg(2.027, 2.269); col[mA] = (cool_c * 0.6 + base_c * 0.4) * np.array([0.97, 0.97, 0.98])
    mCD = seg(1.951, 2.027); col[mCD] = np.array([0.55, 0.52, 0.50])
    col *= (alb * (0.55 + 0.75 * np.clip(0.5 + 0.9 * n_fine + 0.7 * n_mid + 0.8 * n_big, 0, 1)))[:, None] / 0.72
    col = np.clip(col, 0, 1)
    img_c = np.repeat(col[None].astype(np.float32), 4, axis=0)
    Image.fromarray((img_c * 255 + 0.5).astype(np.uint8), 'RGB').save(path('rings_c.png'))
    a16 = (np.repeat(alpha[None], 4, axis=0) * 65535 + 0.5).astype(np.uint16)
    Image.fromarray(a16).save(path('rings_a.png'))


# ======================================================================= Galilean moons
def ensure_europa(shape=(512, 1024)):
    if have('europa.png'):
        return
    lat, lon = pt._sz_ll(shape)
    base = np.dstack([0.90 + 0 * lat, 0.88 + 0 * lat, 0.82 + 0 * lat]).astype(np.float32)
    n1 = pt._sz_fbm(shape, 6, 5, seed=401)
    base = base * (0.93 + 0.14 * n1[..., None])
    lines = np.zeros(shape, np.float32)
    for sd, cells, wd in ((402, 5, 0.010), (403, 9, 0.008), (404, 16, 0.006), (405, 28, 0.004)):
        f = pt._sz_fbm(shape, cells, 4, seed=sd, stretch=1.4)
        lines = np.maximum(lines, np.exp(-((f - 0.5) / wd) ** 2))
    mott = pt._sz_smoothstep(0.55, 0.75, pt._sz_fbm(shape, 12, 5, seed=406))
    brown = np.array([0.55, 0.38, 0.27], np.float32)
    base = pt._sz_mix(base, pt._sz_col(shape, tuple(brown)), np.clip(lines * 0.8 + mott * 0.35, 0, 1))
    Image.fromarray((np.clip(base, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGB').save(path('europa.png'))


def ensure_ganymede(shape=(512, 1024)):
    if have('ganymede.png'):
        return
    lat, lon = pt._sz_ll(shape)
    n1 = pt._sz_fbm(shape, 5, 5, seed=411)
    dark = pt._sz_smoothstep(0.48, 0.60, n1)
    base = pt._sz_mix(pt._sz_col(shape, (0.62, 0.60, 0.56)), pt._sz_col(shape, (0.36, 0.32, 0.28)), dark)
    rs = np.random.default_rng(412)
    for _ in range(60):
        la = math.degrees(math.asin(rs.uniform(-0.95, 0.95))); lo = rs.uniform(-180, 180); rad = rs.uniform(0.8, 3.5)
        d = pt._sz_gc(lat, lon, la, lo) / rad
        base = pt._sz_mix(base, pt._sz_col(shape, (0.88, 0.88, 0.86)), (1 - pt._sz_smoothstep(0.4, 1.0, d)) * 0.7)
    base = base * (0.9 + 0.2 * pt._sz_fbm(shape, 60, 4, seed=413)[..., None])
    Image.fromarray((np.clip(base, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGB').save(path('ganymede.png'))


def ensure_jupiter_detail():
    """Adds Kelvin-Helmholtz billows along belt/zone boundaries and fine zonal filaments to the base map."""
    if have('jup2.png'):
        return
    from scipy import ndimage as ndi
    ensure_jupiter()
    im = np.asarray(Image.open(path('tex_sz_jupiter.png')).convert('RGB'), np.float32) / 255.0
    h, w = im.shape[:2]
    shape = (h, w)
    lum = im @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    lat, lon = pt._sz_ll(shape)
    g = np.abs(np.gradient(ndi.gaussian_filter(lum, (3, 6)), axis=0))
    edge = np.clip(g / np.percentile(g, 97), 0, 1)
    edge = ndi.gaussian_filter(edge, (2, 10))
    # keep the Great Red Spot (lat -22, lon 0) and its collar calm
    e = pt._sz_ellipse(lat, lon, -22.0, 0.0, 9.0, 16.0)
    calm = pt._sz_smoothstep(0.9, 1.6, e)
    out = im.copy()
    yy0, xx0 = np.mgrid[0:h, 0:w].astype(np.float32)
    for k, (cells, amp, st, sd) in enumerate(((46, 9.0, 3.0, 501), (110, 5.0, 2.4, 503), (260, 2.6, 1.8, 505))):
        nx = pt._sz_fbm(shape, cells, 4, seed=sd, stretch=st) - 0.5
        ny = pt._sz_fbm(shape, cells, 4, seed=sd + 1, stretch=st) - 0.5
        wgt = (0.25 + 0.75 * edge) * calm
        dx = nx * amp * 2.0 * wgt * (w / 4096.0) * 4
        dy = ny * amp * 0.8 * wgt * (h / 2048.0) * 2
        out = pt._sz_sample(out, yy0 + dy, xx0 + dx)
    # fine zonal filaments (thin bright/dark streaks following the flow)
    f1 = pt._sz_fbm(shape, 420, 3, seed=511, stretch=9.0)
    f2 = pt._sz_fbm(shape, 900, 2, seed=512, stretch=9.0)
    out = out * (0.90 + 0.12 * f1[..., None] + 0.06 * f2[..., None]) 
    # Great Red Spot interior: spiral flow, darker rim, hotter core
    e2 = pt._sz_ellipse(lat, lon, -22.0, 0.0, 6.0, 11.5)
    dla = (lat + 22.0) / 6.0
    dlo = pt._sz_wrap(lon) / 11.5
    th = np.arctan2(dla, dlo)
    spir = np.sin(2.0 * th - 7.0 * e2 + 1.2 * (pt._sz_fbm(shape, 14, 3, seed=521) - 0.5) * 6)
    ins = 1.0 - pt._sz_smoothstep(0.78, 1.0, e2)
    out = out * (1 + 0.13 * spir[..., None] * ins[..., None] * (0.3 + e2[..., None]))
    ring = np.exp(-((e2 - 0.93) / 0.07) ** 2)
    out = out * (1 - 0.16 * ring[..., None])
    out = pt._sz_mix(out, pt._sz_col(shape, (0.62, 0.27, 0.17)), np.clip(0.30 * (1 - e2) * ins, 0, 1))
    out = np.clip(out, 0, 1)
    Image.fromarray((out * 255 + 0.5).astype(np.uint8), 'RGB').save(path('jup2.png'))


# ======================================================================= lunar ground mesh
def lunar_ground(seed=7, nu=900, nv=1500, dmin=1.1, half_angle=0.42, curv_r=8.0,
                 n_target=11000, rmin=0.0042, rmax=0.85, cam_h=1.0):
    """Vertex grid (nu, nv, 3) of a cratered lunar plain seen from a low camera at (0,0,cam_h).
    Vertices are laid out in (azimuth, log distance) so resolution follows the camera's pixels.
    Heights come from a crater population with N(>r) ~ r^-2 (fresh sharp small craters, degraded big ones),
    rims, ejecta aprons and a gentle undulation; a curvature drop gives the curved horizon."""
    from scipy.spatial import cKDTree
    dmax = math.sqrt(2 * curv_r * cam_h + cam_h ** 2) * 1.04
    key = path('lunar_%d_%d_%d_%g_v2.npy' % (seed, nu, nv, curv_r))
    if os.path.exists(key):
        return np.load(key)
    rs = np.random.default_rng(seed)
    az = np.linspace(-half_angle, half_angle, nu)
    dist = dmin * (dmax / dmin) ** (np.linspace(0, 1, nv))
    X = np.sin(az)[:, None] * dist[None, :]
    Y = np.cos(az)[:, None] * dist[None, :]
    pts = np.stack([X.ravel(), Y.ravel()], 1)
    h = np.zeros(pts.shape[0], np.float64)
    # gentle undulation (low frequency fbm via sum of sines)
    for k in range(7):
        f = 0.7 * 1.9 ** k
        th = rs.uniform(0, 2 * np.pi)
        ph = rs.uniform(0, 2 * np.pi)
        h += (0.9 / 1.8 ** k) * 0.5 * np.sin((np.cos(th) * pts[:, 0] + np.sin(th) * pts[:, 1]) * f * 2 * np.pi + ph) * 0.012
    tree = cKDTree(pts)
    # crater population, large first
    n = n_target
    u = rs.random(n)
    r = (rmin ** -2 - u * (rmin ** -2 - rmax ** -2)) ** -0.5
    order = np.argsort(-r)
    r = r[order]
    cx = rs.uniform(-dmax * math.sin(half_angle) * 1.1, dmax * math.sin(half_angle) * 1.1, n)
    cy = rs.uniform(0.5, dmax * 1.02, n)
    age = rs.random(n) ** 0.7
    big = np.clip(np.log(r / 0.05) / np.log(rmax / 0.05), 0, 1)
    for i in range(n):
        ri = r[i]
        d_c = math.hypot(cx[i], cy[i])
        if ri < 0.0022 * d_c:                 # invisible at this distance
            continue
        idx = tree.query_ball_point([cx[i], cy[i]], ri * 3.0)
        if not idx:
            continue
        idx = np.asarray(idx)
        dd = np.hypot(pts[idx, 0] - cx[i], pts[idx, 1] - cy[i]) / ri
        fresh = 1.0 - 0.75 * age[i] * (0.4 + 0.6 * big[i])          # big craters are older, shallower
        dep = ri * 0.21 * fresh * (1.0 if ri < 0.25 else 0.8)
        rim = ri * 0.045 * fresh
        # crater floor level = local ground at the centre
        base = h[idx[np.argmin(dd)]]
        w = 1 - np.clip((dd - 0.82) / 0.2, 0, 1)
        w = w * w * (3 - 2 * w)
        bowl = np.where(dd < 1.0, -dep * (1 - np.minimum(dd, 1.0) ** 2.0) + 0.0, 0.0)
        flat = ri > 0.14                                              # big craters: flat-ish floor, central peak
        if flat:
            bowl = bowl * np.where(dd < 0.55, 0.78 + 0.22 * (dd / 0.55), 1.0) + dep * 0.12 * np.exp(-(dd / 0.07) ** 2)
        h[idx] = h[idx] * (1 - w) + (base + bowl) * w
        rimp = rim * np.exp(-((dd - 1.0) / 0.16) ** 2) * (dd < 1.0) + rim * (dd >= 1.0) * (np.maximum(dd, 1.0) ** -2.6)
        # raised rim, inner wall already in the bowl; skip beyond 3r
        h[idx] += rimp * (dd < 3.0)
    H3 = h.reshape(nu, nv)
    D2 = np.minimum(X ** 2 + Y ** 2, curv_r ** 2 * 0.999)
    Z = H3 + (np.sqrt(curv_r ** 2 - D2) - curv_r)
    V = np.stack([X, Y, Z], -1).astype(np.float32)
    np.save(key, V)
    return V
