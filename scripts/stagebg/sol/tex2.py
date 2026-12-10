# -*- coding: utf-8 -*-
"""Second-generation texture generators for the solar-system family.

giant_map()      gas-giant cloud map by *flow advection*: a flat zone/belt colour map is carried by a zonal jet
                 profile plus stream-function eddies concentrated on the shear lines (Kelvin-Helmholtz curls,
                 festoons, wakes behind vortices). The displacement field is composed once (2 channels) and the
                 colour map is resampled a single time, so fine detail is not blurred by the iteration.
earth_clouds()   cloud cover with swirls, fronts, cellular decks, cirrus and a thickness channel.
io_map(), europa_map(), ganymede_map()  moons.
All maps are equirectangular, longitude-periodic, saved under tex.TEX.
"""
import os, sys, math
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import tex
pt = tex.pt
fbm = pt._sz_fbm
sstep = pt._sz_smoothstep
path = tex.path
LUMA = np.array([0.2126, 0.7152, 0.0722], np.float32)


def _sigmoid(x):
    return 1.0 / (1.0 + np.exp(-x))


def band_profile(lat1d, regions, edge=0.35):
    """regions: [(lat_top, rgb), ...] north to south; region i spans lat_top[i] .. lat_top[i+1] (last runs to -90).
    Returns (n,3) with sharp, slightly soft edges `edge` degrees wide."""
    out = np.zeros((lat1d.size, 3), np.float32)
    tops = [r[0] for r in regions] + [-91.0]
    for i, (top, c) in enumerate(regions):
        bot = tops[i + 1]
        wgt = _sigmoid((top - lat1d) * -1 / edge * 0 + (top - lat1d) / edge) if i > 0 else np.ones_like(lat1d)
        w_top = _sigmoid((top - lat1d) / edge) if i > 0 else np.ones_like(lat1d)
        w_bot = _sigmoid((bot - lat1d) / edge) if i < len(regions) - 1 else np.zeros_like(lat1d)
        w = np.clip(w_top - w_bot, 0, 1)
        out += w[:, None] * np.array(c, np.float32)[None, :]
    return out


def zonal_velocity(lat1d, regions, amp, eq_boost=1.0, soft=1.4):
    """Alternating zone/belt jet profile: zones (bright regions) eastward, belts westward, smooth over `soft` deg."""
    v = np.zeros(lat1d.size, np.float32)
    tops = [r[0] for r in regions] + [-91.0]
    for i, (top, c) in enumerate(regions):
        bot = tops[i + 1]
        lum = float(np.dot(np.array(c), LUMA))
        s = 1.0 if lum > 0.62 else -1.0
        w_top = _sigmoid((top - lat1d) / (soft * 0.35)) if i > 0 else np.ones_like(lat1d)
        w_bot = _sigmoid((bot - lat1d) / (soft * 0.35)) if i < len(regions) - 1 else np.zeros_like(lat1d)
        v += s * np.clip(w_top - w_bot, 0, 1)
    v = ndi.gaussian_filter1d(v, soft * lat1d.size / 180.0, mode='nearest')
    v = v + eq_boost * np.exp(-(lat1d / 7.0) ** 2) * 0.9
    return v * amp


def _stream(shape, seed, base, octs, stretch, lat, mask_y):
    p = fbm(shape, base, octs, gain=0.55, seed=seed, stretch=stretch) - 0.5
    return p * mask_y[:, None]


def advect_map(shape, regions, vel_amp, eddy_amp, steps, seed, edge_mask_gain=3.0, vortices=(), eq_boost=1.0,
               eddy_base=(20, 56), eddy_stretch=2.0, zonal_soft=1.4):
    """Returns the displacement field (dy, dx) in pixels (what to add to the pixel coordinate to find where the
    colour came from)."""
    h, w = shape
    sc = w / 4096.0
    lat1d = np.linspace(90, -90, h, dtype=np.float32)
    U = zonal_velocity(lat1d, regions, vel_amp, eq_boost, zonal_soft) * sc               # px per unit time
    dU = np.abs(np.gradient(ndi.gaussian_filter1d(U, 1.0 * h / 180.0)))
    edge = dU / (dU.max() + 1e-6)
    edge = ndi.gaussian_filter1d(edge, 1.4 * h / 180.0)
    mask = (0.25 + edge_mask_gain * edge / (edge.max() + 1e-6)) * np.cos(np.radians(lat1d)).clip(0.05, 1) ** 0.6
    mask = (mask / mask.max()).astype(np.float32)
    psis = []
    for k, (b, so) in enumerate(((eddy_base[0], 1), (eddy_base[1], 2))):
        psis.append(_stream(shape, seed + 11 * k, b, 4, eddy_stretch, lat1d, mask) * (eddy_amp * (w / 4096.0) * (4096.0 / (b * 4))))
    for (la, lo, rla, rlo, A) in vortices:
        yy = (90 - la) / 180 * h
        xx = (lo + 180) / 360 * w
        Y, X = np.mgrid[0:h, 0:w].astype(np.float32)
        dx = ((X - xx + w / 2) % w - w / 2) / (w / 360.0 * math.cos(math.radians(la)))
        dy = (Y - yy) / (h / 180.0)
        e2 = (dx / rlo) ** 2 + (dy / rla) ** 2
        psis[0] = psis[0] + (A * sc * 60.0 * np.exp(-e2 * 0.7)).astype(np.float32)
        psis[1] = psis[1] + (A * sc * 60.0 * np.exp(-e2 * 0.7)).astype(np.float32)
    vel = []
    for p in psis:
        gy, gx = np.gradient(p)
        vel.append((gx.astype(np.float32), (-gy).astype(np.float32)))      # vx = dpsi/dy -> gy (rows), vy = -dpsi/dx
    # vx = d psi / d y ; vy = - d psi / d x
    vel = [(np.gradient(p, axis=0).astype(np.float32), (-np.gradient(p, axis=1)).astype(np.float32)) for p in psis]
    Y, X = np.mgrid[0:h, 0:w].astype(np.float32)
    Dx = np.zeros(shape, np.float32)
    Dy = np.zeros(shape, np.float32)
    dt = 1.0 / steps
    Ucol = (U * 1.0)[:, None]
    for k in range(steps):
        t = k / max(1, steps - 1)
        wa, wb = math.cos(t * math.pi / 2) ** 2, math.sin(t * math.pi / 2) ** 2
        vx = Ucol + wa * vel[0][0] + wb * vel[1][0]
        vy = wa * vel[0][1] + wb * vel[1][1]
        sx, sy = X - vx * dt, Y - vy * dt
        Dx = pt._sz_sample(Dx, sy, sx) - vx * dt
        Dy = pt._sz_sample(Dy, sy, sx) - vy * dt
    return Dy, Dx


def _paint_ellipse(rgb, lat, lon, la, lo, rla, rlo, color, strength, soft=0.35):
    e = pt._sz_ellipse(lat, lon, la, lo, rla, rlo)
    m = (1 - sstep(1.0 - soft, 1.0, e)) * strength
    return pt._sz_mix(rgb, pt._sz_col(rgb.shape[:2], color), m)


# =========================================================================== Jupiter
JUP_REGIONS = [
    (90, (0.47, 0.46, 0.47)), (72, (0.58, 0.51, 0.46)), (62, (0.66, 0.54, 0.44)), (57, (0.60, 0.47, 0.38)),
    (53, (0.86, 0.80, 0.70)), (47, (0.64, 0.50, 0.40)), (43, (0.88, 0.82, 0.72)),
    (37, (0.70, 0.54, 0.42)), (31.5, (0.89, 0.84, 0.74)), (28, (0.66, 0.49, 0.36)), (24, (0.93, 0.88, 0.78)),
    (17.5, (0.55, 0.36, 0.25)), (13.0, (0.66, 0.44, 0.31)), (8.5, (0.54, 0.35, 0.25)),
    (6.5, (0.93, 0.85, 0.70)), (-1.0, (0.95, 0.88, 0.75)), (-6.0, (0.92, 0.84, 0.70)),
    (-7.5, (0.60, 0.40, 0.29)), (-12.5, (0.67, 0.46, 0.33)), (-17.5, (0.58, 0.39, 0.28)),
    (-20.0, (0.93, 0.88, 0.78)), (-26.5, (0.94, 0.89, 0.80)), (-28.0, (0.70, 0.54, 0.42)), (-31.0, (0.76, 0.62, 0.50)),
    (-35.0, (0.89, 0.84, 0.74)), (-40.0, (0.67, 0.53, 0.43)), (-44.0, (0.87, 0.81, 0.71)),
    (-51.0, (0.66, 0.54, 0.45)), (-56.0, (0.80, 0.72, 0.63)), (-62.0, (0.66, 0.58, 0.50)),
    (-70.0, (0.55, 0.51, 0.49)), (-90, (0.46, 0.45, 0.46))]


def giant_jupiter(shape=(2048, 4096), seed=700, steps=48, name='jup3.png', grs_lon=0.0):
    out = path(name)
    if os.path.exists(out):
        return out
    h, w = shape
    sc = w / 4096.0
    lat, lon = pt._sz_ll(shape)
    lat1d = np.linspace(90, -90, h, dtype=np.float32)
    prof = band_profile(lat1d, JUP_REGIONS, edge=0.32)
    rgb = np.repeat(prof[:, None, :], w, axis=1)
    # zone-to-zone brightness drift + slow tint wander along the belts (broad, E-W elongated)
    drift = fbm(shape, 5, 4, seed=seed + 1, stretch=6.0) - 0.5
    rgb = rgb * (1.0 + 0.16 * drift[..., None])
    tint = fbm(shape, 7, 3, seed=seed + 2, stretch=4.0) - 0.5
    rgb = rgb * (1.0 + np.stack([0.10 * tint, 0.0 * tint, -0.12 * tint], -1))
    # NEB hot spots / festoon seeds: dark blue-grey knots on the equatorial edge of the NEB, ~every 11 deg
    rs = np.random.default_rng(seed + 3)
    for k in range(33):
        lo = -180 + k * 360 / 33 + rs.uniform(-3, 3)
        rgb = _paint_ellipse(rgb, lat, lon, 6.9, lo, 1.1, rs.uniform(2.2, 3.4), (0.34, 0.33, 0.38), 0.75, 0.5)
        rgb = _paint_ellipse(rgb, lat, lon, 8.7, lo + 5.5, 1.0, 2.2, (0.93, 0.88, 0.80), 0.55, 0.5)     # bright plumes between
    # barges, ovals, string of pearls, brown spots
    for _ in range(9):
        rgb = _paint_ellipse(rgb, lat, lon, rs.uniform(13.5, 16.0), rs.uniform(-180, 180), 1.0, rs.uniform(2.0, 3.6), (0.40, 0.25, 0.17), 0.6)
    for k in range(7):
        rgb = _paint_ellipse(rgb, lat, lon, -40.0, -150 + k * 48 + rs.uniform(-5, 5), 0.9, 1.4, (0.98, 0.97, 0.95), 0.95, 0.5)
    rgb = _paint_ellipse(rgb, lat, lon, -33.0, 62.0, 2.0, 3.2, (0.97, 0.86, 0.80), 0.95, 0.5)     # Oval BA
    rgb = _paint_ellipse(rgb, lat, lon, -33.0, -112.0, 1.5, 2.4, (0.97, 0.95, 0.92), 0.9, 0.5)
    for _ in range(26):
        la = rs.choice([-1, 1]) * rs.uniform(20, 58)
        rr = rs.uniform(0.5, 1.3)
        wh = rs.random() < 0.7
        rgb = _paint_ellipse(rgb, lat, lon, la, rs.uniform(-180, 180), rr, rr * 1.5, (0.97, 0.95, 0.9) if wh else (0.48, 0.33, 0.25), 0.7, 0.5)
    # fine zonal streaks multiplied in (before advection so the shear bends them)
    for base, amp, st, sd in ((60, 0.10, 8.0, 710), (160, 0.09, 8.0, 711), (420, 0.07, 6.0, 712)):
        s = fbm(shape, base, 3, seed=sd, stretch=st) - 0.5
        rgb = rgb * (1.0 + amp * 2.0 * s[..., None])
    # --- flow
    vort = [(-22.0, grs_lon, 8.0, 15.0, -2.2)]
    for la, lo, rla, rlo in ((-33.0, 62.0, 2.5, 4.0), (-33.0, -112.0, 2.0, 3.0)):
        vort.append((la, lo, rla, rlo, -0.35))
    Dy, Dx = advect_map(shape, JUP_REGIONS, vel_amp=150.0, eddy_amp=150.0, steps=steps, seed=seed + 20, vortices=vort,
                        edge_mask_gain=4.0, eq_boost=1.4, eddy_base=(14, 44), eddy_stretch=1.6)
    Y, X = np.mgrid[0:h, 0:w].astype(np.float32)
    rgb = pt._sz_sample(rgb, Y + Dy, X + Dx)
    # --- Great Red Spot, painted after the flow so it stays crisp. Elliptical, spiral arms, bright collar.
    e = pt._sz_ellipse(lat, lon, -22.0, grs_lon, 6.0, 12.0)
    dla = (lat + 22.0) / 6.0
    dlo = pt._sz_wrap(lon - grs_lon) / 12.0
    th = np.arctan2(dla, dlo)
    swirl = fbm(shape, 40, 4, seed=seed + 30, stretch=1.4) - 0.5
    spir = np.sin(2.0 * th + 5.0 * e + 6.0 * swirl)
    core = 1 - sstep(0.80, 1.0, e)
    gst = fbm(shape, 120, 4, seed=seed + 31, stretch=2.5) - 0.5
    grs_col = np.stack([0.74 + 0.13 * spir, 0.43 + 0.10 * spir, 0.32 + 0.08 * spir], -1) * (0.88 + 0.22 * (1 - e) + 0.5 * gst)[..., None]
    rgb = pt._sz_mix(rgb, grs_col.astype(np.float32), (core * 0.88)[..., None] if False else core * 0.88)
    collar = np.exp(-((e - 1.16) / 0.13) ** 2)
    rgb = pt._sz_mix(rgb, pt._sz_col(shape, (0.93, 0.89, 0.80)), collar * 0.55)
    rim = np.exp(-((e - 0.95) / 0.07) ** 2)
    rgb = rgb * (1 - 0.18 * rim[..., None])
    # --- post detail: cloud granules, anisotropic, stronger in belts than zones
    lum = rgb @ LUMA
    belt = np.clip((0.80 - lum) / 0.3, 0, 1)
    for base, amp, st, sd in ((260, 0.13, 3.0, 731), (700, 0.12, 2.0, 732), (1500, 0.08, 1.5, 733)):
        s = fbm(shape, base * sc * 0 + base * min(1, sc * 1.0) + 2, 3, seed=sd, stretch=st) - 0.5
        rgb = rgb * (1.0 + amp * 2.0 * s[..., None] * (0.65 + 0.35 * belt[..., None]))
    # polar darkening for the map (poles are seen edge-on; keep them calm)
    pf = sstep(78, 90, np.abs(lat))
    rgb = pt._sz_mix(rgb, np.broadcast_to(np.array([0.46, 0.45, 0.46], np.float32), rgb.shape), pf * 0.5)
    rgb = np.clip(rgb, 0, 1)
    Image.fromarray((rgb * 255 + 0.5).astype(np.uint8), 'RGB').save(out)
    return out


# =========================================================================== Saturn
SAT_REGIONS = [
    (90, (0.72, 0.66, 0.52)), (84, (0.70, 0.64, 0.51)), (74, (0.72, 0.65, 0.51)), (66, (0.76, 0.67, 0.51)), (60, (0.80, 0.69, 0.50)),
    (53, (0.90, 0.80, 0.60)), (48, (0.78, 0.67, 0.49)), (44, (0.92, 0.83, 0.64)), (38, (0.82, 0.70, 0.50)), (33, (0.91, 0.81, 0.60)),
    (28, (0.80, 0.68, 0.48)), (23, (0.92, 0.83, 0.62)), (17, (0.88, 0.78, 0.57)), (11.5, (0.80, 0.67, 0.47)), (8.5, (0.93, 0.84, 0.62)),
    (-8.0, (0.94, 0.85, 0.64)), (-10.5, (0.83, 0.70, 0.49)), (-16, (0.91, 0.82, 0.60)), (-22, (0.85, 0.73, 0.52)),
    (-26, (0.92, 0.83, 0.62)), (-32, (0.82, 0.69, 0.48)), (-37, (0.90, 0.80, 0.59)), (-43, (0.80, 0.68, 0.48)),
    (-50, (0.87, 0.77, 0.56)), (-57, (0.78, 0.66, 0.47)), (-64, (0.74, 0.66, 0.52)), (-75, (0.62, 0.62, 0.58)), (-90, (0.56, 0.58, 0.58))]


def giant_saturn(shape=(2048, 4096), seed=800, steps=40, name='sat3.png'):
    out = path(name)
    if os.path.exists(out):
        return out
    h, w = shape
    lat, lon = pt._sz_ll(shape)
    lat1d = np.linspace(90, -90, h, dtype=np.float32)
    prof = band_profile(lat1d, SAT_REGIONS, edge=0.7)
    rgb = np.repeat(prof[:, None, :], w, axis=1)
    drift = fbm(shape, 4, 4, seed=seed + 1, stretch=6.0) - 0.5
    rgb = rgb * (1.0 + 0.07 * drift[..., None])
    # warm/cool mottling inside the zones: ochre vs paler cream, slightly different on each side of the equator
    tint = fbm(shape, 9, 4, seed=seed + 2, stretch=5.0) - 0.5
    rgb = rgb * (1.0 + np.stack([0.05 * tint, 0.0 * tint, -0.09 * tint], -1))
    for base, amp, st, sd in ((80, 0.10, 9.0, 810), (220, 0.09, 9.0, 811), (560, 0.07, 7.0, 812)):
        s = fbm(shape, base, 3, seed=sd, stretch=st) - 0.5
        rgb = rgb * (1.0 + amp * 2.0 * s[..., None])
    rs = np.random.default_rng(seed + 3)
    # white storm with a turbulent tail near 40N (2010-style) + small ovals
    rgb = _paint_ellipse(rgb, lat, lon, 40.0, 30.0, 1.6, 3.5, (0.98, 0.94, 0.84), 0.85, 0.5)
    rgb = _paint_ellipse(rgb, lat, lon, 40.5, 12.0, 1.3, 5.0, (0.96, 0.92, 0.82), 0.5, 0.6)
    for _ in range(12):
        la = rs.choice([-1, 1]) * rs.uniform(18, 52)
        rr = rs.uniform(0.5, 1.1)
        rgb = _paint_ellipse(rgb, lat, lon, la, rs.uniform(-180, 180), rr, rr * 1.6, (0.97, 0.93, 0.83) if rs.random() < 0.7 else (0.66, 0.54, 0.38), 0.6, 0.5)
    # north-polar hexagon: darker bluish interior, crisp edge
    th = np.radians(lon)
    rr_ = 90 - lat
    hexr = 14.0 / np.cos(((th + math.pi / 6) % (math.pi / 3)) - math.pi / 6)
    ins = 1.0 - sstep(-0.35, 0.35, rr_ - hexr)
    rgb = pt._sz_mix(rgb, pt._sz_col(shape, (0.40, 0.47, 0.54)), ins * 0.04 * (lat > 60))
    rim = np.exp(-((rr_ - hexr) / 0.35) ** 2)
    rgb = pt._sz_mix(rgb, pt._sz_col(shape, (0.86, 0.83, 0.74)), rim * 0.35 * (lat > 60))
    vort = [(40.0, 30.0, 2.5, 5.0, 0.6)]
    Dy, Dx = advect_map(shape, SAT_REGIONS, vel_amp=105.0, eddy_amp=60.0, steps=steps, seed=seed + 20, vortices=vort,
                        edge_mask_gain=3.0, eq_boost=1.0, eddy_base=(26, 72), eddy_stretch=2.5, zonal_soft=2.0)
    Y, X = np.mgrid[0:h, 0:w].astype(np.float32)
    rgb = pt._sz_sample(rgb, Y + Dy, X + Dx)
    lum = rgb @ LUMA
    for base, amp, st, sd in ((300, 0.06, 4.0, 831), (900, 0.05, 2.5, 832)):
        s = fbm(shape, base, 3, seed=sd, stretch=st) - 0.5
        rgb = rgb * (1.0 + amp * 2.0 * s[..., None])
    rgb = np.clip(rgb, 0, 1)
    Image.fromarray((rgb * 255 + 0.5).astype(np.uint8), 'RGB').save(out)
    return out


# =========================================================================== moons
def io_map(shape=(1024, 2048), seed=900, name='io2.png'):
    out = path(name)
    if os.path.exists(out):
        return out
    lat, lon = pt._sz_ll(shape)
    n1 = fbm(shape, 6, 6, seed=seed, gain=0.55)
    n2 = fbm(shape, 30, 5, seed=seed + 1, gain=0.55)
    base = np.stack([0.84 + 0 * n1, 0.78 + 0 * n1, 0.52 + 0 * n1], -1)
    frost = sstep(0.55, 0.72, n1)
    base = pt._sz_mix(base, pt._sz_col(shape, (0.93, 0.92, 0.82)), frost * 0.7)
    ochre = sstep(0.50, 0.70, fbm(shape, 9, 5, seed=seed + 2))
    base = pt._sz_mix(base, pt._sz_col(shape, (0.78, 0.55, 0.28)), ochre * 0.55)
    rs = np.random.default_rng(seed + 3)
    for _ in range(46):                       # volcanic centres: dark caldera, red-orange halo
        la = math.degrees(math.asin(rs.uniform(-0.95, 0.95))); lo = rs.uniform(-180, 180)
        r = rs.uniform(1.0, 3.2)
        d = pt._sz_gc(lat, lon, la, lo) / r
        base = pt._sz_mix(base, pt._sz_col(shape, (0.80, 0.30, 0.16)), (1 - sstep(0.8, 2.6, d)) * 0.5 * (rs.random() < 0.6))
        base = pt._sz_mix(base, pt._sz_col(shape, (0.12, 0.09, 0.07)), (1 - sstep(0.15, 0.5, d)) * 0.9)
    base = base * (0.88 + 0.24 * n2[..., None])
    Image.fromarray((np.clip(base, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGB').save(out)
    return out


def europa_map(shape=(1024, 2048), seed=910, name='europa2.png'):
    out = path(name)
    if os.path.exists(out):
        return out
    base = np.stack([0.90 + 0 * fbm(shape, 4, 1, seed=1)] * 1 + [0.87 + 0 * fbm(shape, 4, 1, seed=1)] + [0.80 + 0 * fbm(shape, 4, 1, seed=1)], -1).astype(np.float32)
    n1 = fbm(shape, 6, 6, seed=seed, gain=0.55)
    base = base * (0.90 + 0.18 * n1[..., None])
    lines = np.zeros(shape, np.float32)
    for sd, cells, wd in ((912, 5, 0.007), (913, 9, 0.006), (914, 16, 0.005), (915, 30, 0.0045), (916, 60, 0.004)):
        f = fbm(shape, cells, 4, seed=sd, stretch=1.3)
        lines = np.maximum(lines, np.exp(-((f - 0.5) / wd) ** 2))
    mott = sstep(0.52, 0.72, fbm(shape, 12, 5, seed=seed + 7))
    base = pt._sz_mix(base, pt._sz_col(shape, (0.58, 0.40, 0.28)), np.clip(lines * 0.85 + mott * 0.30, 0, 1))
    Image.fromarray((np.clip(base, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGB').save(out)
    return out


def ganymede_map(shape=(1024, 2048), seed=920, name='gany2.png'):
    out = path(name)
    if os.path.exists(out):
        return out
    lat, lon = pt._sz_ll(shape)
    n1 = fbm(shape, 4, 5, seed=seed)
    dark = sstep(0.47, 0.58, n1)
    base = pt._sz_mix(pt._sz_col(shape, (0.66, 0.63, 0.58)), pt._sz_col(shape, (0.33, 0.29, 0.25)), dark)
    rs = np.random.default_rng(seed + 1)
    for _ in range(90):
        la = math.degrees(math.asin(rs.uniform(-0.95, 0.95))); lo = rs.uniform(-180, 180); rad = rs.uniform(0.6, 3.5)
        d = pt._sz_gc(lat, lon, la, lo) / rad
        base = pt._sz_mix(base, pt._sz_col(shape, (0.90, 0.90, 0.88)), (1 - sstep(0.4, 1.0, d)) * rs.uniform(0.4, 0.9))
    g = fbm(shape, 90, 4, seed=seed + 2, stretch=2.0)
    base = base * (0.86 + 0.28 * g[..., None])
    Image.fromarray((np.clip(base, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGB').save(out)
    return out


if __name__ == '__main__':
    import time
    t = time.time()
    which = sys.argv[1] if len(sys.argv) > 1 else 'jup'
    if which == 'jup':
        print(giant_jupiter())
    elif which == 'sat':
        print(giant_saturn())
    print('%.0fs' % (time.time() - t))


# =========================================================================== rings v2
def rings2(width=16384, mu0=0.45, name='rings2'):
    """Radial colour + opacity strips from a 1/f-style ringlet model. Large plateaus carry most of the contrast; the
    ringlet noise is a power law (strong at 1/f, weak at pixel scale) instead of alternating stripes."""
    cp, ap = path(name + '_c.png'), path(name + '_a.png')
    if os.path.exists(cp) and os.path.exists(ap):
        return cp, ap
    r = 1.11 + (2.35 - 1.11) * (np.arange(width) + 0.5) / width
    rs = np.random.default_rng(1310)

    def pl(slope, lo, hi, seed):           # power-law 1-D noise, cycles per ring-width between lo..hi
        k = np.fft.rfftfreq(width, 1.0 / width)
        spec = np.zeros(k.size, complex)
        m = (k >= lo) & (k <= hi)
        rr = np.random.default_rng(seed)
        spec[m] = (k[m] ** (-slope)) * np.exp(2j * np.pi * rr.random(m.sum()))
        x = np.fft.irfft(spec, width)
        return x / (x.std() + 1e-9)

    big = pl(0.9, 6, 60, 1311)           # plateaus
    mid = pl(1.0, 60, 600, 1312)
    fine = pl(1.0, 600, 5000, 1313)
    tiny = pl(0.8, 2000, 8000, 1314)
    ln = 0.55 * big + 0.30 * mid + 0.20 * fine + 0.10 * tiny

    def seg(a, b):
        return (r >= a) & (r < b)
    tau = np.zeros(width)
    alb = np.full(width, 0.5)
    m = seg(1.11, 1.236); tau[m] = 0.004 + 0.006 * np.clip(mid[m], 0, 3)
    m = seg(1.239, 1.527); u = (r[m] - 1.239) / (1.527 - 1.239)
    tau[m] = (0.20 + 0.25 * u) * np.exp(0.55 * big[m] + 0.45 * mid[m] + 0.2 * fine[m])
    for gc, gw in ((1.4515, 0.004), (1.495, 0.006)):
        tau[np.abs(r - gc) < gw] *= 0.2
    tau[seg(1.285, 1.31)] *= 0.5
    alb[m] = 0.40
    m = seg(1.527, 1.951); u = (r[m] - 1.527) / (1.951 - 1.527)
    base = np.interp(u, [0, 0.07, 0.18, 0.30, 0.45, 0.62, 0.8, 0.92, 1.0], [0.55, 0.95, 1.5, 1.2, 2.2, 2.8, 2.4, 1.9, 1.6])
    tau[m] = base * np.exp(0.40 * big[m] + 0.38 * mid[m] + 0.22 * fine[m] + 0.08 * tiny[m])
    alb[m] = np.interp(u, [0, 0.3, 0.7, 1], [0.60, 0.88, 0.92, 0.82])
    m = seg(1.951, 2.027); u = (r[m] - 1.951) / (2.027 - 1.951)
    tau[m] = (0.11 + 0.10 * np.exp(-((u - 0.5) / 0.3) ** 2)) * np.exp(0.7 * mid[m] + 0.3 * fine[m])
    tau[seg(1.993, 1.9965)] += 0.35
    alb[m] = 0.34
    m = seg(2.027, 2.269); u = (r[m] - 2.027) / (2.269 - 2.027)
    tau[m] = np.interp(u, [0, 0.1, 0.5, 0.9, 1], [1.3, 1.1, 0.85, 0.75, 0.7]) * np.exp(0.30 * big[m] + 0.28 * mid[m] + 0.2 * fine[m])
    alb[m] = np.interp(u, [0, 1], [0.60, 0.48])
    tau[np.abs(r - 2.2166) < 0.0042] *= 0.03          # Encke gap, widened so it survives downsampling
    tau[np.abs(r - 2.2166) < 0.0010] += 0.05
    tau[np.abs(r - 2.2685) < 0.0016] *= 0.08          # Keeler
    tau += 0.40 * np.exp(-((r - 2.3265) / 0.0020) ** 2) * (1 + 0.3 * fine)
    tau += 0.04 * np.exp(-((r - 2.345) / 0.012) ** 2)
    alb[r > 2.27] = 0.52
    tau = np.clip(tau, 0, 12)
    alpha = 1 - np.exp(-tau / mu0)
    col = np.zeros((width, 3))
    warm = 0.5 + 0.5 * np.clip(pl(0.8, 20, 200, 1315) * 0.8, -1, 1)
    base_c = np.array([0.93, 0.85, 0.70]); cool_c = np.array([0.82, 0.80, 0.77])
    col[:] = cool_c
    col[seg(1.239, 1.527)] = np.array([0.66, 0.60, 0.53])
    mB = seg(1.527, 1.951); col[mB] = base_c * (0.92 + 0.16 * warm[mB][:, None])
    mA = seg(2.027, 2.269); col[mA] = (cool_c * 0.55 + base_c * 0.45) * (0.96 + 0.08 * warm[mA][:, None])
    col[seg(1.951, 2.027)] = np.array([0.56, 0.53, 0.50])
    col *= (alb * (0.80 + 0.14 * np.clip(ln, -2, 2)))[:, None] / 0.70
    col = np.clip(col, 0, 1)
    Image.fromarray((np.repeat(col[None].astype(np.float32), 4, axis=0) * 255 + 0.5).astype(np.uint8), 'RGB').save(cp)
    Image.fromarray((np.repeat(alpha[None], 4, axis=0) * 65535 + 0.5).astype(np.uint16)).save(ap)
    return cp, ap


# =========================================================================== Earth clouds v2
def earth_clouds2(shape=(2048, 4096), seed=1000, name='ec2.png'):
    """Cloud-cover field (0..1, ~0.5 = edge) with cyclones, frontal streaks, cellular decks and cirrus.
    Thresholded in the renderer. Written as an 8-bit grey map."""
    out = path(name)
    if os.path.exists(out):
        return out
    h, w = shape
    lat, lon = pt._sz_ll(shape)
    al = np.abs(lat)
    yy = np.arange(h, dtype=np.float32)[:, None].repeat(w, 1)
    xx = np.arange(w, dtype=np.float32)[None, :].repeat(h, 0)
    rs = np.random.default_rng(seed)
    # large-scale warp field so that the whole deck flows (zonal shear + meanders)
    wy = (fbm(shape, 6, 4, seed=seed + 1, stretch=2.0) - 0.5) * (h / 180.0) * 10.0
    wx = (fbm(shape, 8, 4, seed=seed + 2, stretch=2.0) - 0.5) * (w / 360.0) * 24.0
    wx += (fbm(shape, 40, 4, seed=seed + 3, stretch=1.5) - 0.5) * (w / 360.0) * 5.0
    wy += (fbm(shape, 40, 4, seed=seed + 4, stretch=1.5) - 0.5) * (h / 180.0) * 2.0
    yy = yy + wy; xx = xx + wx
    cyc = [(rs.uniform(35, 62) * sg, rs.uniform(-180, 180), rs.uniform(6, 11)) for sg in (1, -1) for _ in range(11)]
    cyc += [(rs.uniform(10, 22) * sg, rs.uniform(-180, 180), rs.uniform(3, 6)) for sg in (1, -1) for _ in range(3)]
    for la0, lo0, rad in cyc:
        cy0 = (90 - la0) / 180 * h; cx0 = (lo0 + 180) / 360 * w
        dx = xx - cx0; dx = (dx + w / 2) % w - w / 2
        dx = dx * math.cos(math.radians(la0))
        dy = yy - cy0
        rp = rad / 180 * h
        d2 = (dx ** 2 + dy ** 2) / (rp ** 2)
        ang = (3.4 if la0 > 0 else -3.4) * np.exp(-d2 * 0.55)
        m = d2 < 12
        c, s = np.cos(ang[m]), np.sin(ang[m])
        ndx = dx[m] * c - dy[m] * s; ndy = dx[m] * s + dy[m] * c
        xx[m] = cx0 + ndx / math.cos(math.radians(la0)); yy[m] = cy0 + ndy
    base = pt._sz_sample(fbm(shape, 5, 8, gain=0.60, seed=seed + 5), yy, xx)
    streak = pt._sz_sample(fbm(shape, 14, 6, gain=0.6, seed=seed + 6, stretch=4.0), yy, xx)
    fine = pt._sz_sample(fbm(shape, 60, 5, gain=0.6, seed=seed + 7, stretch=1.3), yy, xx)
    cells = pt._sz_sample(fbm(shape, 150, 3, gain=0.6, seed=seed + 8, stretch=1.0), yy, xx)
    band = (0.20 * np.exp(-((lat - 5) / 7.0) ** 2) - 0.20 * np.exp(-((al - 24) / 7.0) ** 2) + 0.20 * np.exp(-((al - 53) / 12.0) ** 2)
            + 0.06 * sstep(65, 80, al))
    cov = 0.52 * base + 0.20 * streak + 0.16 * fine + 0.04 * cells + band
    cov = (cov - 0.52) * 1.9 + 0.50
    # subtropical stratocumulus cells over the oceans: a mottled bright deck
    sc_mask = np.exp(-((al - 24) / 8.0) ** 2)
    cov = cov + 0.28 * sc_mask * (cells - 0.5) * 2.0
    # cirrus filaments (kept as thin separate structure in the upper range)
    cir = pt._sz_sample(fbm(shape, 12, 6, seed=seed + 9, stretch=7.0), yy, xx)
    cov = np.maximum(cov, 0.30 + 0.55 * sstep(0.60, 0.78, cir) * np.exp(-((al - 40) / 22.0) ** 2))
    cov = np.clip(cov, 0, 1)
    Image.fromarray((cov * 255 + 0.5).astype(np.uint8), 'L').save(out)
    return out
