# -*- coding: utf-8 -*-
"""s078 TWIN SUNSET WORLD.  Pure numpy, per-pixel physics-flavoured sky: two suns (large reddened orange, small
blue-white) each with a Mie-like aureole and a reddening that depends on elevation, layered violet / teal / amber
bands, thin stratus streaks lit from below, a ringed crescent moon ray-traced against the same two lights, and a
perspective height-field of backlit ridges with aerial perspective over a dark plain."""
import math
import os
import sys

import numpy as np
from scipy import ndimage as ndi

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
SKY = os.path.join(os.path.dirname(HERE), 'sky')
if SKY not in sys.path:
    sys.path.insert(0, SKY)
import lib
import lib_solB as B
import photoscape as ps
from lib import S, W, H, smoothstep

F32 = np.float32
PI = math.pi
W2, H2 = W * S, H * S
VFOV = 72.0
HORIZON = 0.72
F = (H2 / 2) / math.tan(math.radians(VFOV / 2))
PITCH = math.atan((HORIZON * H2 - H2 / 2) / F)


def rays(y0=0, y1=None, x0=0, x1=None):
    y1 = H2 if y1 is None else y1
    x1 = W2 if x1 is None else x1
    xc = (np.arange(x0, x1) + 0.5 - W2 / 2) / F
    yc = (H2 / 2 - (np.arange(y0, y1) + 0.5)) / F
    xc, yc = np.meshgrid(xc, yc)
    sp, cp = math.sin(PITCH), math.cos(PITCH)
    X = xc
    Y = cp - yc * sp
    Z = sp + yc * cp
    n = np.sqrt(X * X + Y * Y + Z * Z)
    return np.stack([X / n, Y / n, Z / n], -1).astype(np.float64)


def dir_of(az_deg, el_deg):
    a, e = math.radians(az_deg), math.radians(el_deg)
    return np.array([math.sin(a) * math.cos(e), math.cos(a) * math.cos(e), math.sin(e)])


def to_pix(d):
    sp, cp = math.sin(PITCH), math.cos(PITCH)
    y_c = d[2] * cp - d[1] * sp          # inverse rotation about X
    z_c = d[1] * cp + d[2] * sp
    return W2 / 2 + F * d[0] / z_c, H2 / 2 - F * y_c / z_c


SUN1 = dir_of(-8.0, 2.9)          # large orange
SUN2 = dir_of(11.5, 5.2)           # small blue-white
R1, R2 = math.radians(2.3), math.radians(0.55)
C1 = np.array([1.0, 0.40, 0.10])
C2 = np.array([0.55, 0.74, 1.0])


def sky(dirs):
    """linear RGB radiance (h,w,3) for unit direction vectors dirs (h,w,3)"""
    e = np.degrees(np.arcsin(np.clip(dirs[..., 2], -1, 1)))
    az = np.degrees(np.arctan2(dirs[..., 0], dirs[..., 1]))
    eu = np.clip(e, 0, 90)
    # base: amber near the horizon -> green-teal -> violet -> indigo, twilight-like arch
    stops_e = [0.0, 1.5, 3.2, 5.5, 9.0, 14.0, 22.0, 34.0, 50.0, 90.0]
    cols = np.array([(0.90, 0.30, 0.08), (0.80, 0.38, 0.10), (0.42, 0.42, 0.14), (0.08, 0.36, 0.34), (0.05, 0.24, 0.40),
                     (0.13, 0.10, 0.34), (0.11, 0.04, 0.22), (0.035, 0.02, 0.11), (0.012, 0.010, 0.05), (0.004, 0.005, 0.02)], np.float64)
    base = np.stack([np.interp(eu, stops_e, cols[:, k]) for k in range(3)], -1)
    amp = np.interp(eu, [0, 3, 6, 12, 25, 90], [0.30, 0.26, 0.22, 0.18, 0.09, 0.03])[..., None]
    pool = np.exp(-(((az - 0.5) / 60.0) ** 2))[..., None]
    base = base * amp * (0.62 + 0.55 * pool)
    out = base.copy()
    for D, R, Cc, A, th0, th1, Ac in ((SUN1, R1, C1, 1.0, 8.0, 36.0, 1.0), (SUN2, R2, C2, 0.30, 2.4, 14.0, 0.55)):
        cth = np.clip(dirs @ D, -1, 1)
        th = np.degrees(np.arccos(cth))
        aur = A * (0.9 / (1 + (th / th0) ** 1.7) + 0.14 / (1 + (th / th1) ** 1.2))
        # the glow hugs the horizon: air mass makes it redder, thinner air above makes it fainter
        hz = np.exp(-eu / 14.0) * 0.8 + 0.2
        out = out + (aur * hz)[..., None] * Cc[None, None, :] * Ac * 0.55
    return out


def clouds(dirs, lightdirs):
    """thin stratus streaks: returns (opacity, emission rgb). Lit from below by whichever sun is near."""
    e = np.degrees(np.arcsin(np.clip(dirs[..., 2], -1, 1)))
    az = np.degrees(np.arctan2(dirs[..., 0], dirs[..., 1]))
    # perspective: coordinates on a cloud deck at constant altitude -> x = az/ tan(e) style stretching
    tane = np.tan(np.radians(np.clip(e, 0.35, 80)))
    u = np.radians(az) / tane
    v = 1.0 / tane
    sh = e.shape
    n1 = B.N3(78).fbm(np.stack([u * 0.8, v * 0.35, np.zeros_like(u)], -1).reshape(-1, 3).astype(F32), 6, 1.0, gain=0.55).reshape(sh)
    n2 = B.N3(79).fbm(np.stack([u * 2.6, v * 1.1 + 4.0, np.full_like(u, 2.0)], -1).reshape(-1, 3).astype(F32), 5, 1.0, gain=0.55).reshape(sh)
    dens = smoothstep(0.50, 0.66, 0.65 * n1 + 0.35 * n2)
    # layered: a few distinct decks
    decks = smoothstep(2.0, 5.0, e) * (1 - smoothstep(20.0, 34.0, e)) * (0.45 + 0.55 * np.sin(e * 0.9 + 3 * n1))
    dens = np.clip(dens * np.clip(decks, 0, 1.4), 0, 1)
    # light from below: evaluate the aureole at an elevation offset downward
    em = np.zeros(sh + (3,))
    for D, Cc, A, th0 in ((SUN1, C1, 1.0, 9.0), (SUN2, C2, 0.28, 5.0)):
        cth = np.clip(dirs @ D, -1, 1)
        th = np.degrees(np.arccos(cth))
        em = em + (A / (1 + (th / th0) ** 1.6))[..., None] * Cc[None, None, :]
    return dens, em


def sun_discs(h, w):
    """photospheres (linear rgb) with limb darkening, refraction squash near the horizon"""
    out = np.zeros((H2, W2, 3), np.float32)
    for D, R, Cc, I in ((SUN1, R1, np.array([1.0, 0.27, 0.03]), 1.25), (SUN2, R2, np.array([0.80, 0.90, 1.0]), 140.0)):
        px, py = to_pix(D)
        half = int(R * F * 3 + 40)
        x0, x1 = max(int(px) - half, 0), min(int(px) + half, W2)
        y0, y1 = max(int(py) - half, 0), min(int(py) + half, H2)
        if x0 >= x1 or y0 >= y1:
            continue
        yy, xx = np.mgrid[y0:y1, x0:x1].astype(np.float64)
        el = math.degrees(math.asin(D[2]))
        squash = 1.0 - 0.14 * math.exp(-max(el, 0) / 2.0)
        rx = (xx + 0.5 - px) / (R * F)
        ry = (yy + 0.5 - py) / (R * F * squash)
        r = np.hypot(rx, ry)
        mu = np.sqrt(np.clip(1 - r * r, 0, 1))
        ld = 1 - 0.65 * (1 - mu)
        disc = (1 - smoothstep(0.96, 1.02, r)) * ld
        out[y0:y1, x0:x1] += (disc[..., None] * Cc[None, None, :] * I).astype(np.float32)
    return out


def moon_layer(seed=7):
    """ringed crescent moon ray-traced against the two suns; returns (rgb premult, alpha) full frame"""
    az, el = -12.0, 40.0
    Dm = dir_of(az, el)
    Rm = math.tan(math.radians(2.3))
    cen = Dm * 1.0
    px, py = to_pix(Dm)
    half = int(Rm * F * 2.9)
    x0, x1 = max(int(px) - half, 0), min(int(px) + half, W2)
    y0, y1 = max(int(py) - half, 0), min(int(py) + half, H2)
    d = rays(y0, y1, x0, x1)
    sh = d.shape[:2]
    # sphere intersection (origin at the camera)
    b = d @ cen
    disc = b * b - (cen @ cen - Rm * Rm)
    hit = disc > 0
    ts = np.where(hit, b - np.sqrt(np.maximum(disc, 0)), 1e9)
    P = d * ts[..., None]
    nrm = (P - cen) / Rm
    # surface: maria/highlands + craters, fbm on the sphere
    nz = B.N3(seed)
    sdir = nrm.astype(F32)
    n1 = nz.fbm(sdir * 1.3, 4, 1.0)
    n2 = B.N3(seed + 1).fbm(sdir * 7.0, 5, 1.0)
    alb = 0.16 + 0.12 * smoothstep(0.42, 0.62, n1) + 0.05 * (n2 - 0.5)
    # a few craters through the height-less trick: ring-shaped albedo marks
    vor = B.N3(seed + 2).fbm(sdir * 9.0, 2, 1.0)
    # lighting
    L1, L2 = SUN1, SUN2
    lam1 = np.clip(nrm @ L1, 0, 1)
    lam2 = np.clip(nrm @ L2, 0, 1)
    # ring: plane through the centre
    v = Dm / np.linalg.norm(Dm)
    u1 = np.cross(np.array([0, 0, 1.0]), v); u1 /= np.linalg.norm(u1)
    w1 = np.cross(v, u1)
    inc, phi = math.radians(72.0), math.radians(62.0)
    nr = math.cos(inc) * v + math.sin(inc) * (math.cos(phi) * u1 + math.sin(phi) * w1)
    nr /= np.linalg.norm(nr)
    den = d @ nr
    tp = np.where(np.abs(den) > 1e-9, (cen @ nr) / den, 1e9)
    Pp = d * tp[..., None]
    rr = np.linalg.norm(Pp - cen, axis=-1) / Rm
    vis_ring = (tp > 0) & (rr > 1.5) & (rr < 2.45) & (tp < ts)
    # ring opacity profile
    u = (rr - 1.5) / 0.95
    prof = np.interp(u, [0, 0.04, 0.08, 0.3, 0.34, 0.38, 0.62, 0.66, 0.9, 1.0], [0.0, 0.5, 0.65, 0.7, 0.12, 0.7, 0.75, 0.2, 0.55, 0.0])
    fine = 1 + 0.35 * np.sin(rr * 90 + 3 * np.sin(rr * 21)) * 0.5 + 0.2 * np.sin(rr * 260)
    alpha_r = np.clip(prof * fine, 0, 0.92) * vis_ring
    # ring shading: lit by the suns from below; shadowed where the moon blocks the light
    def shadow(Pt, L):
        oc = Pt - cen
        bb = oc @ L if Pt.ndim == 1 else (oc * L[None, None, :]).sum(-1)
        cc = (oc * oc).sum(-1) - Rm * Rm
        dd = bb * bb - cc
        return ~((dd > 0) & ((-bb - np.sqrt(np.maximum(dd, 0))) > 0))
    sh1 = ndi.gaussian_filter(shadow(Pp, L1).astype(np.float64), 2.5) * 0.92 + 0.08
    sh2 = ndi.gaussian_filter(shadow(Pp, L2).astype(np.float64), 2.5) * 0.92 + 0.08
    rl1 = np.abs(nr @ L1)
    rl2 = np.abs(nr @ L2)
    ring_col = np.array([0.78, 0.66, 0.52])
    ring_rad = ring_col[None, None, :] * (sh1 * rl1 * 1.3)[..., None] * C1[None, None, :] + ring_col[None, None, :] * (sh2 * rl2 * 0.45)[..., None] * C2[None, None, :]
    ring_rad = ring_rad * 2.6 + np.array([0.010, 0.006, 0.016])
    # moon shading: wrapped Lambert (soft terminator), strong key from the low suns, violet skyshine fill
    lw1 = np.clip((nrm @ L1 + 0.10) / 1.10, 0, 1) ** 1.15
    lw2 = np.clip((nrm @ L2 + 0.10) / 1.10, 0, 1) ** 1.15
    crater = (B.N3(seed + 3).fbm(sdir * 16.0, 4, 1.0) - 0.5)
    alb = alb * (1 + 0.8 * crater)
    sky_fill = np.array([0.20, 0.10, 0.26])
    mrad = (alb * lw1 * 10.0)[..., None] * C1[None, None, :] + (alb * lw2 * 3.4)[..., None] * C2[None, None, :]
    mrad = mrad + alb[..., None] * sky_fill[None, None, :] * (0.4 + 0.6 * np.clip(nrm[..., 2], 0, 1))[..., None]
    rim = np.clip(1 - np.abs(nrm @ (-d.reshape(-1, 3)[0] * 0 + d.mean((0, 1)))), 0, 1)
    a_m = hit & (ts < tp * 1.0 + 1e9)
    a_m = hit.astype(np.float64)
    # ring in front of the moon where it crosses
    ring_front = vis_ring
    # composite: moon, then ring over it where the ring is closer
    a_edge = a_m * (1.0)
    rgb = mrad * a_m[..., None]
    a = a_m.copy()
    rf = alpha_r * (tp < ts)
    rgb = rgb * (1 - rf[..., None]) + ring_rad * rf[..., None]
    a = a * (1 - rf) + rf
    # rings behind the moon were excluded by (tp < ts); rings where there is no moon are already visible
    out = np.zeros((H2, W2, 3), np.float32)
    oa = np.zeros((H2, W2), np.float32)
    out[y0:y1, x0:x1] = rgb
    oa[y0:y1, x0:x1] = a
    # soften the disc edge a little (we render at 2x)
    return out, oa


def terrain(cam, sky_img):
    n = 2048
    kpp = 0.032
    hm = ps.make_heightmap(n, 7801, lam0=360.0, octaves=10, warp=0.25, hexp=0.95)
    dist_km = (np.arange(n) * kpp)[:, None]
    wgt = smoothstep(9.0, 45.0, dist_km)
    far = smoothstep(2.0, 12.0, dist_km)
    hk = hm ** 1.15 * 4.6 * wgt + 0.06 * hm * far
    # mesas / hoodoo stacks in the middle distance
    hs = ps.ridged_mf((n, n), 7802, 90.0, octaves=6, warp=0.2)
    hs = (hs - hs.min()) / (hs.max() - hs.min())
    mesa = smoothstep(0.62, 0.82, hs) * smoothstep(0.8, 3.0, dist_km) * (1 - smoothstep(22.0, 40.0, dist_km))
    hk = hk + 0.16 * mesa
    hk = hk + 0.004 * ps.fnoise2((n, n), 7803, beta=2.0, lmin=2, lmax=40)
    x0 = -n * kpp / 2
    gy, gx = np.gradient(hk, kpp)
    inv = 1.0 / np.sqrt(1 + gx * gx + gy * gy)
    nx, ny, nzv = -gx * inv, -gy * inv, inv
    L1h = SUN1; L2h = SUN2
    lam1 = np.clip(nx * L1h[0] + ny * L1h[1] + nzv * L1h[2], 0, 1).astype(F32)
    lam2 = np.clip(nx * L2h[0] + ny * L2h[1] + nzv * L2h[2], 0, 1).astype(F32)
    cav = hk - ndi.gaussian_filter(hk, 12)
    occ = np.clip(1.0 + 0.9 * cav / (np.abs(cav).std() * 2.5 + 1e-9), 0.35, 1.2).astype(F32)
    alb = (1 + 0.5 * ps.fnoise2((n, n), 7804, beta=2.4, lmin=2, lmax=60)).astype(F32)
    mask, dist, (l1, l2, oc, al) = ps.terrain_view(cam, hk.astype(F32), kpp, x0, 0.0, 0.004, 70.0, nd=1900, cam_h=0.0022,
                                                    attrs=(lam1, lam2, occ, alb), radius=ps.RE, y_bottom=cam.h)
    return mask, dist, l1, l2, oc, al


def render(sid='s078'):
    cam = ps.Cam(horizon=HORIZON, vfov=VFOV, w=W2, h=H2)
    dirs = rays()
    sky_lin = sky(dirs).astype(F32)
    sky_base = sky_lin.copy()
    dens, em = clouds(dirs, None)
    # clouds: opacity darkens the sky behind, and glow from below
    cloud_rgb = em * 0.55 * np.array([1.0, 0.75, 0.85])[None, None, :] + np.array([0.012, 0.006, 0.022])[None, None, :]
    dens = ndi.gaussian_filter(dens.astype(F32), 1.2)
    sky_lin = sky_lin * (1 - 0.70 * dens[..., None]) + (cloud_rgb * dens[..., None]).astype(F32)
    # suns, their sky glare
    sd = sun_discs(H2, W2)
    # stars where the sky is dark
    el = np.degrees(np.arcsin(np.clip(dirs[..., 2], -1, 1)))
    st = ps.stars(7805, n=11000, w=W2, h=H2, slope=1.3, fmin=0.004, fmax=0.9)
    vis = smoothstep(8.0, 34.0, el)[..., None] * (1 - 0.8 * dens[..., None])
    sky_lin = sky_lin + st * vis * 0.55
    # ringed moon
    mo, ma = moon_layer()
    sky_lin = sky_lin * (1 - ma[..., None]) + mo
    sky_lin = sky_lin + sd * (1 - 0.0)
    # horizon glare: unresolved bright air near the suns
    # terrain
    mask, dist, l1, l2, oc, al = terrain(cam, sky_lin)
    # reflectance and lighting (suns behind the ridges: mostly rim light and ambient violet)
    amb = np.array([0.020, 0.016, 0.034], F32)
    I1, I2 = 5.5, 2.2
    lit = (l1 * I1)[..., None] * C1[None, None, :].astype(F32) * 0.55 + (l2 * I2)[..., None] * C2[None, None, :].astype(F32) * 0.55
    rock = np.array([0.085, 0.062, 0.066], F32)
    ground = rock[None, None, :] * (1.0 + 0.8 * (al[..., None] - 1)) * (amb[None, None, :] * 6 + lit) * oc[..., None]
    # near plane micro detail so the foreground is not a flat fill
    # world position on the plane
    cond = mask
    # aerial perspective toward the colour of the sky just above the horizon at the same azimuth
    hz_row = int(HORIZON * H2) - 10
    hz_line = sky_base[hz_row - 20:hz_row + 4].mean(0)
    hz_line = ndi.gaussian_filter1d(hz_line, 30, axis=0)
    hz_col = np.broadcast_to(hz_line[None], (H2, W2, 3))
    fog = 1 - np.exp(-dist / 22.0)
    ground = ground * (1 - fog[..., None]) + hz_col * (fog[..., None] * 0.85)
    # near-plane texture: world noise on the ground plane
    ndst = np.clip(dist, 0, 0.5)
    nearw = (1 - smoothstep(0.02, 0.5, dist))
    rowsy, colsx = np.mgrid[0:H2, 0:W2]
    xw = ((colsx + 0.5 - W2 / 2) / F) * (dist * 1000.0) * 1.0       # metres across
    zw = dist * 1000.0
    q = np.stack([xw * 0.9, zw * 0.9, np.zeros_like(xw)], -1).astype(F32)
    sel = (nearw > 0.01) & cond
    tex = np.ones((H2, W2), F32)
    if sel.any():
        qs = q[sel]
        t1 = B.N3(7810).fbm(qs, 5, 0.8)
        t2 = B.N3(7811).fbm(qs * 9.0, 4, 1.0)
        tex[sel] = 0.55 + 0.9 * t1 + 0.5 * (t2 - 0.5)
    ground = ground * (1 + (tex[..., None] - 1) * nearw[..., None] * 0.9)
    # glossy dry-lake sheen: the horizon glow mirrored faintly in the plain, broken up by the ground texture
    yrow = np.arange(H2, dtype=F32)[:, None]
    rb = np.clip((yrow - hz_row - 24) / (H2 * 0.30), 0, None)
    sheen = np.exp(-rb * 4.5) * 0.11 * smoothstep(0, 30, yrow - hz_row - 4) * (0.35 + 0.65 * smoothstep(0.35, 1.2, tex))
    ground = ground + hz_col * sheen[..., None]
    lin = sky_lin * (1 - mask[..., None]) + ground * mask[..., None]
    # atmospheric bloom around the suns (light scattered in the camera)
    lin = lib.bloom(lin, thresh=0.9, sigmas=(2.0, 9.0, 40.0), amount=(0.10, 0.10, 0.10))
    B.finish_lin(lin, sid, exposure=float(os.environ.get('EXPO', 1.0)), vig=0.20, sat=1.05, seed=78, grain=0.007)


if __name__ == '__main__':
    render('s078')
