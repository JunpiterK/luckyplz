# -*- coding: utf-8 -*-
"""s068 RINGED EXOPLANET.  Blender Cycles: a banded blue-teal ice giant filling the upper frame, a wide icy ring system
cropped by both frame edges and laid diagonally, ring shadow across the globe, two moons (one pale cratered, one
tan). Own flow-advected band map, own ring strips, crater maps for the moons."""
import math
import os
import sys

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import lib
import lib_solB as B
from lib import S, W, H

PI = math.pi
F32 = np.float32
LUMA = np.array([0.2126, 0.7152, 0.0722], F32)


def planet_map(seed=680):
    out = B.tp('ice68c.png')
    if os.path.exists(out) and not os.environ.get('SOLB_FRESH'):
        return out
    h, w = 2048, 4096
    D = B.sphere_dirs(h, w)
    lat = np.degrees(np.arcsin(D[..., 2]))
    lon = np.arctan2(D[..., 1], D[..., 0])
    nz = B.N3(seed)
    # wavy, noisy band edges: latitude is displaced by a few degrees before the band lookup
    lat_w = (lat + 2.6 * (nz.fbm(D, 4, 5.0) - 0.5) * 2 + 0.9 * (B.N3(seed + 1).fbm(D, 4, 22.0) - 0.5) * 2
             + 1.6 * np.sin(lon * 6 + 2.0 * (nz.fbm(D, 3, 2.0) - 0.5) * 6) * np.exp(-((lat - 33) / 6) ** 2)
             + 1.2 * np.sin(lon * 9 + 1.0) * np.exp(-((lat + 15) / 5) ** 2))
    PALE, CY, TEAL, BLUE, MINT, DEEP, AQUA = ((0.70, 0.88, 0.90), (0.26, 0.60, 0.74), (0.11, 0.42, 0.57), (0.10, 0.30, 0.56),
                                              (0.50, 0.78, 0.72), (0.05, 0.22, 0.42), (0.40, 0.80, 0.86))
    tops = [90, 72, 63, 56, 49, 42, 36, 30, 24.5, 19, 13.5, 8, 3, -2.5, -8, -14, -20, -26.5, -33, -40, -47, -55, -64, -75, -91]
    cols = [DEEP, TEAL, MINT, CY, PALE, CY, BLUE, AQUA, PALE, MINT, TEAL, CY, PALE, AQUA, CY, BLUE, MINT, PALE, CY, TEAL, PALE, CY, TEAL, DEEP]
    tops_a = np.array(tops, np.float32)
    idx = np.clip(np.searchsorted(-tops_a, -lat_w, side='right') - 1, 0, len(cols) - 1)
    carr = np.array(cols, F32)
    col = carr[idx]
    # crisp but not razor edges: blend with the neighbour across the boundary
    nb = np.clip(idx + 1, 0, len(cols) - 1)
    edge_d = np.minimum(np.abs(lat_w - tops_a[idx]), np.abs(lat_w - tops_a[idx + 1]))
    t = B.smoothstep(2.4, 0.0, edge_d)[..., None] * 0.5
    nearer_up = (np.abs(lat_w - tops_a[idx]) < np.abs(lat_w - tops_a[idx + 1]))
    other = np.where(nearer_up, np.clip(idx - 1, 0, len(cols) - 1), nb)
    col = col * (1 - t) + carr[other] * t
    # tonal gradient inside every band (brighter toward the band centre, as haze thins) and streaks
    centre = ((tops_a[idx] + tops_a[idx + 1]) * 0.5)
    half = np.maximum((tops_a[idx] - tops_a[idx + 1]) * 0.5, 1e-3)
    grad = 1 + 0.10 * (1 - np.clip(np.abs(lat_w - centre) / half, 0, 1)) - 0.05
    col = col * grad[..., None]
    for (sxy, sz, amp, sd) in ((7.0, 30.0, 0.10, 11), (13.0, 62.0, 0.10, 12), (24.0, 120.0, 0.10, 13), (44.0, 230.0, 0.10, 14), (90.0, 360.0, 0.08, 15)):
        q = D * np.array([sxy, sxy, sz], F32)
        n = B.N3(seed + sd).fbm(q, 4, 1.0)
        col = col * (1 + amp * 2 * (n[..., None] - 0.5))
    # white methane cirrus: thin bright streaks hugging the band edges
    q = D * np.array([4.0, 4.0, 90.0], F32)
    cir = B.smoothstep(0.62, 0.78, B.N3(seed + 20).fbm(q, 5, 1.0)) * np.exp(-(np.minimum(np.abs(lat_w - tops_a[idx]), np.abs(lat_w - tops_a[idx + 1])) / 1.6) ** 2)
    col = col * (1 - 0.7 * cir[..., None]) + np.array([0.92, 0.97, 0.97], F32) * 0.7 * cir[..., None]
    # a dark oval with a bright companion and a wake
    def oval(la0, lo0, rl, rlon, rgb_, a_):
        dl = (lat - la0) / rl
        dn = ((np.degrees(lon) - lo0 + 180) % 360 - 180) * np.cos(np.radians(la0)) / rlon
        e = np.sqrt(dl * dl + dn * dn)
        m = (1 - B.smoothstep(0.75, 1.0, e))[..., None] * a_
        return m * np.array(rgb_, F32) , m
    for la0, lo0, rl, rlon, rgb_, a_ in ((-22.0, -20.0, 3.8, 9.0, (0.03, 0.12, 0.28), 0.9), (-31.0, 2.0, 0.9, 6.5, (0.93, 0.98, 0.98), 0.85),
                                        (-19.0, 6.0, 0.7, 4.0, (0.93, 0.98, 0.98), 0.8), (-28.5, -33.0, 0.8, 5.0, (0.92, 0.97, 0.97), 0.75)):
        c_, m_ = oval(la0, lo0, rl, rlon, rgb_, a_)
        col = col * (1 - m_) + c_
    # fine grain
    gn = B.N3(seed + 30).fbm(D * np.array([40.0, 40.0, 300.0], F32), 3, 1.0)
    col = col * (1 + 0.10 * (gn[..., None] - 0.5) * 2)
    B.save_rgb8(out, np.clip(col, 0, 1))
    return out


def ring_strips(width=16384, mu0=0.5, rin=1.25, rout=2.5):
    cp, ap = B.tp('ring68_c.png'), B.tp('ring68_a.png')
    if os.path.exists(cp) and os.path.exists(ap) and not os.environ.get('SOLB_FRESH'):
        return cp, ap
    r = rin + (rout - rin) * (np.arange(width) + 0.5) / width

    def pl(slope, lo, hi, seed):
        k = np.fft.rfftfreq(width, 1.0 / width)
        spec = np.zeros(k.size, complex)
        m = (k >= lo) & (k <= hi)
        rr = np.random.default_rng(seed)
        spec[m] = (k[m] ** (-slope)) * np.exp(2j * np.pi * rr.random(m.sum()))
        x = np.fft.irfft(spec, width)
        return x / (x.std() + 1e-9)
    big, mid, fine, tiny = pl(0.9, 6, 60, 31), pl(1.0, 60, 600, 32), pl(1.0, 600, 5000, 33), pl(0.8, 2000, 8000, 34)
    ln = 0.55 * big + 0.30 * mid + 0.20 * fine + 0.10 * tiny

    def seg(a, b):
        return (r >= a) & (r < b)
    tau = np.zeros(width)
    alb = np.full(width, 0.5)
    m = seg(1.25, 1.55); u = (r[m] - 1.25) / 0.30
    tau[m] = (0.05 + 0.10 * u) * np.exp(0.6 * big[m] + 0.5 * mid[m] + 0.3 * fine[m]); alb[m] = 0.32
    m = seg(1.55, 1.585); tau[m] = 0.02; alb[m] = 0.3
    m = seg(1.585, 2.03); u = (r[m] - 1.585) / 0.445
    base = np.interp(u, [0, 0.08, 0.2, 0.35, 0.5, 0.7, 0.85, 1.0], [0.7, 1.5, 2.1, 1.5, 2.6, 3.0, 2.3, 1.6])
    tau[m] = base * np.exp(0.40 * big[m] + 0.40 * mid[m] + 0.25 * fine[m] + 0.08 * tiny[m])
    alb[m] = np.interp(u, [0, 0.3, 0.7, 1], [0.62, 0.88, 0.93, 0.84])
    m = seg(2.03, 2.115); u = (r[m] - 2.03) / 0.085
    tau[m] = (0.035 + 0.05 * np.exp(-((u - 0.5) / 0.3) ** 2)) * np.exp(0.7 * mid[m]); alb[m] = 0.35
    tau[seg(2.066, 2.070)] += 0.35
    m = seg(2.115, 2.42); u = (r[m] - 2.115) / 0.305
    tau[m] = np.interp(u, [0, 0.1, 0.5, 0.9, 1], [1.2, 1.0, 0.8, 0.7, 0.75]) * np.exp(0.30 * big[m] + 0.28 * mid[m] + 0.2 * fine[m])
    alb[m] = np.interp(u, [0, 1], [0.66, 0.54])
    tau[np.abs(r - 2.325) < 0.007] *= 0.04
    tau[np.abs(r - 2.325) < 0.0016] += 0.05
    tau[np.abs(r - 2.39) < 0.003] *= 0.1
    tau += 0.35 * np.exp(-((r - 2.425) / 0.003) ** 2) * (1 + 0.3 * fine)
    m = seg(2.44, 2.5); tau[m] += 0.03 * np.exp(0.5 * mid[m])
    tau = np.clip(tau, 0, 12)
    alpha = 1 - np.exp(-tau / mu0)
    col = np.zeros((width, 3))
    ice = np.array([0.80, 0.90, 0.94]); dust = np.array([0.58, 0.52, 0.46]); cool = np.array([0.72, 0.82, 0.90])
    warm = 0.5 + 0.5 * np.clip(pl(0.8, 20, 200, 35) * 0.8, -1, 1)
    col[:] = cool
    col[seg(1.25, 1.585)] = dust
    mB = seg(1.585, 2.03); col[mB] = ice * (0.92 + 0.12 * warm[mB][:, None])
    col[seg(2.03, 2.115)] = np.array([0.50, 0.48, 0.46])
    mA = seg(2.115, 2.42); col[mA] = (ice * 0.6 + cool * 0.4) * (0.96 + 0.08 * warm[mA][:, None])
    col *= (alb * (0.80 + 0.14 * np.clip(ln, -2, 2)))[:, None] / 0.72
    col = np.clip(col, 0, 1)
    Image.fromarray((np.repeat(col[None].astype(np.float32), 4, axis=0) * 255 + 0.5).astype(np.uint8), 'RGB').save(cp)
    Image.fromarray((np.repeat(alpha[None], 4, axis=0) * 65535 + 0.5).astype(np.uint16)).save(ap)
    return cp, ap


def moon_map(name, seed, n, base_col, dark_col, rho_range, slope=1.9):
    cp, bp = B.tp(name + '_c.png'), B.tp(name + '_h.png')
    if os.path.exists(cp) and os.path.exists(bp) and not os.environ.get('SOLB_FRESH'):
        return cp, bp
    h, w = 1024, 2048
    D = B.sphere_dirs(h, w)
    nz = B.N3(seed)
    big = nz.fbm(D, 5, 2.0)
    mid = nz.fbm(D, 6, 9.0)
    hm = (0.25 * (nz.fbm(D, 6, 4.0) - 0.5)).astype(F32)
    la, lo, rho, age = B.crater_population(seed + 1, n, rho_range[0], rho_range[1], slope=slope)
    B.paint_craters_equirect(hm, la, lo, rho, age)
    gy = np.abs(np.gradient(ndi.gaussian_filter(hm, 1.0), axis=1))
    t = np.clip(0.5 + 1.1 * (big - 0.5) * 2 + 0.3 * (mid - 0.5), 0, 1)
    col = np.array(base_col, F32)[None, None] * (1 - t[..., None]) + np.array(dark_col, F32)[None, None] * t[..., None]
    fr = np.clip(hm - ndi.gaussian_filter(hm, 6.0), 0, None)
    col = col * (0.92 + 0.16 * (mid[..., None] - 0.5) * 2)
    col = col * (1 + 6.0 * np.clip(fr, 0, 0.03)[..., None])
    B.save_rgb8(cp, np.clip(col, 0, 1))
    lo_, hi_ = np.percentile(hm, 0.3), np.percentile(hm, 99.7)
    B.save_gray16(bp, np.clip((hm - lo_) / (hi_ - lo_ + 1e-9), 0, 1))
    return cp, bp


def render(sid='s068'):
    pm = planet_map()
    rc, ra = ring_strips()
    m1c, m1b = moon_map('m68a', 681, 5200, (0.80, 0.80, 0.78), (0.52, 0.52, 0.52), (0.006, 0.12))
    m2c, m2b = moon_map('m68b', 682, 2600, (0.72, 0.52, 0.34), (0.40, 0.28, 0.20), (0.008, 0.16))
    e = math.radians(float(os.environ.get('RING_E', 20.0)))
    az = math.radians(-35.0)
    d = np.array([math.cos(e) * math.cos(az), math.cos(e) * math.sin(az), math.sin(e)])
    cam = B.ortho_cam(d, float(os.environ.get('RING_ROLL', -24.0)), 3.1, 0.5, 0.5)
    # sun: above the ring plane, behind-left of the camera so the rings throw a shadow band onto the globe
    ph, el = math.radians(float(os.environ.get('SUN_PH', 50.0))), math.radians(float(os.environ.get('SUN_EL', 30.0)))
    left = np.array([math.sin(az), -math.cos(az), 0.0])
    to_sun = lib.norm(math.cos(el) * (math.cos(ph) * np.array([math.cos(az), math.sin(az), 0]) + math.sin(ph) * left) + np.array([0, 0, math.sin(el)]))
    # the planet sits at the frame position (px, py) -> shift the whole scene: world origin is the frame centre
    P = B.cam_dir(cam, 0.05, 1.28, 0.0)
    rs = 1.2
    samples = 80 if B.QUICK else 340
    # moons orbit in the ring plane (world xy): put them with polar coordinates around the planet
    def ring_pt(rad, ang_deg):
        a = math.radians(ang_deg)
        return (P + np.array([rs * rad * math.cos(a), rs * rad * math.sin(a), 0.0])).tolist()
    cfg = dict(w=W * S, h=H * S, samples=samples, denoise=False, adaptive=False, camera=cam.blender_dict(),
               sun=dict(to_sun=to_sun.tolist(), strength=PI, angle=0.3),
               objects=[
                   dict(kind='gas2', name='planet', center=P.tolist(), radius=rs, scale=[1, 1, 0.97], rot=[0, 0, 40], tex=pm,
                        limb_a=0.50, limb_p=0.5, wrap_w=0.22, wrap_gain=0.08, ambient=0.004, haze_gain=0.55, haze_p=3.2,
                        haze_color=(0.45, 0.80, 0.92, 1), seg=512, rings=256, detail=[(6.0, 50.0, 0.04, 0.5)]),
                   dict(kind='rings', rin=1.25, rout=2.5, radius=rs, center=P.tolist(), color=rc, alpha=ra, translucent=0.10),
                   dict(kind='surf', name='moonA', center=B.cam_dir(cam, 1.02, 0.62, 0.4).tolist(), radius=0.20, rot=[90, 0, 30], tex=m1c, bump=m1b,
                        bump_strength=1.0, bump_dist=0.03, rough=0.9, spec=0.05, seg=192, rings=96, noise_bump=[(300.0, 0.04)]),
                   dict(kind='surf', name='moonB', center=B.cam_dir(cam, -1.02, 2.72, 0.4).tolist(), radius=0.10, rot=[90, 0, 140], tex=m2c, bump=m2b,
                        bump_strength=1.0, bump_dist=0.03, rough=0.9, spec=0.05, seg=160, rings=80, noise_bump=[(300.0, 0.04)]),
               ])
    r = B.cached_bl(cfg, sid)
    lin = lib.bloom(r[..., :3], thresh=0.6, amount=(0.05, 0.04, 0.03))
    st = B.starlayer(6801, n=4200, fmin=0.0015, fmax=0.10, slope=1.15)
    lum = lib.luma(r[..., :3]) + r[..., 3]
    guard = 1 - lib.smoothstep(0.02, 0.25, lib.blur(lum, 8 * S))
    lin = lin + st * (1 - r[..., 3:4]) * guard[..., None] * 1.0
    B.finish_lin(lin, sid, exposure=float(os.environ.get('EXPO', 1.3)), vig=0.15, seed=68)


if __name__ == '__main__':
    render('s068')
