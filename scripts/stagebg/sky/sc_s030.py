# -*- coding: utf-8 -*-
"""s030 SOLAR ECLIPSE - totality: black lunar disc, pearly corona with helmet streamers and polar plumes,
pink prominences, a bead of light on the limb, Venus, a 360-degree twilight horizon behind dark hills.

    python sc_s030.py [out.png] [--fresh]
"""
import math
import os
import sys

import numpy as np
from scipy import ndimage as ndi

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import photoscape as ps
import lib_skyA as L

F32 = np.float32
SID = 's030'
W, H = 1200, 2400
CX, CY = 0.50 * W, 0.295 * H
R = 92.0                                          # radius of the lunar disc in 2x pixels
sm = ps.smoothstep


def polar_noise(fresh):
    """radially elongated noise on a (log r, theta) grid: the fine filaments of the corona"""
    def build():
        nr, nt = 1400, 4096
        a = ps.fnoise2((nr, nt), 11, beta=1.7, lmin=2.2, lmax=900, aniso=(7.0, 1.0))
        b = ps.fnoise2((nr, nt), 12, beta=1.9, lmin=2.0, lmax=500, aniso=(3.0, 1.0))
        c = ps.fnoise2((nr, nt), 13, beta=2.4, lmin=3.0, lmax=1500, aniso=(14.0, 1.0))     # broad bundles
        return np.stack([a, b, c])
    return L.cached('s030_pn', fresh, build)


def corona(fresh):
    yy, xx = np.mgrid[0:H, 0:W].astype(F32)
    dx, dy = xx - CX, CY - yy                      # y up
    r = np.sqrt(dx * dx + dy * dy) / R              # in lunar radii
    th = np.arctan2(dy, dx)                         # 0 = right, counter-clockwise
    rr = np.maximum(r, 1.0)
    # equatorial axis of the Sun is tilted a little from horizontal
    tilt = math.radians(-14.0)
    ph = th - tilt
    lat = np.arcsin(np.clip(np.sin(ph), -1, 1))     # solar latitude of the pixel's direction (radians)
    # --- smooth radial components (K corona: steep near the limb)
    base = 1.9 * rr ** -6.2 + 0.52 * rr ** -3.3 + 0.075 * rr ** -1.85
    # --- helmet streamers: wide at the base, pinching into long needles (equator, plus off-axis ones)
    def streamer(angle_deg, amp, length, w0, w_far, drift=0.0):
        a0 = math.radians(angle_deg)
        d = np.angle(np.exp(1j * (th - a0 - drift * np.log(rr))))
        w = w_far + (w0 - w_far) * np.exp(-(rr - 1.0) / 1.6)
        return amp * np.exp(-(d / w) ** 2) * rr ** -1.55 * np.exp(-np.maximum(rr - 1.2, 0) / length)
    st = (streamer(-14, 1.00, 10.5, 0.66, 0.085, 0.035) + streamer(166, 0.95, 8.5, 0.64, 0.090, -0.03) +
          streamer(-44, 0.40, 4.6, 0.46, 0.11, 0.05) + streamer(138, 0.46, 5.2, 0.48, 0.11, -0.05) +
          streamer(24, 0.34, 3.8, 0.42, 0.10, -0.06) + streamer(203, 0.30, 4.0, 0.44, 0.10, 0.04) +
          streamer(-70, 0.22, 3.0, 0.34, 0.12, 0.02) + streamer(100, 0.25, 3.2, 0.34, 0.12, -0.02) +
          streamer(58, 0.16, 2.6, 0.30, 0.10) + streamer(-118, 0.15, 2.4, 0.30, 0.10))
    # --- polar plumes: short, thin, divergent brushes around the poles (angles from the solar axis)
    pol = np.abs(np.abs(lat) - math.pi / 2)         # distance from the pole (radians)
    plumes = 0.55 * np.exp(-(pol / 0.38) ** 2) * rr ** -2.9 * np.exp(-np.maximum(rr - 1.1, 0) / 2.0)
    # --- radial filament structure
    pn = polar_noise(fresh)
    lr = np.log(rr) / math.log(14.0)                # 0..1 over r = 1..14
    ri = np.clip(lr * (pn.shape[1] - 1), 0, pn.shape[1] - 1)
    ti = ((th / (2 * math.pi)) % 1.0) * pn.shape[2]
    ri_ = np.clip(lr * (pn.shape[1] - 1), 0, pn.shape[1] - 1)
    smp = [ndi.map_coordinates(pn[k], [ri_, ti], order=1, mode='wrap') for k in range(3)]
    fil = np.exp(0.30 * smp[0] + 0.16 * smp[1])
    bun = np.exp(0.45 * smp[2])
    fil_far = 1.0 + (fil - 1.0) * (0.5 + 0.5 * sm(1.0, 3.0, rr))
    inten = (base * (0.8 + 0.4 * bun) + (st + plumes) * fil_far * bun) * (0.92 + 0.16 * fil)
    # pearly body: blend in a softened copy away from the limb (real corona is fibrous but not hairy)
    soft = ndi.gaussian_filter(inten, 3.2)
    inten = inten * (1 - 0.65 * sm(1.4, 2.6, rr)) + soft * 0.65 * sm(1.4, 2.6, rr)
    # dark gaps between streamers fall out of the angular widths; keep the corona off the disc
    return inten.astype(F32), r.astype(F32), th.astype(F32)


def prominences(r, th):
    """pink H-alpha prominences and a thin chromospheric rim, in lunar radii above the limb"""
    rng = np.random.default_rng(30)
    h = np.maximum(r - 1.0, 0.0)
    out = 0.12 * np.exp(-h / 0.012) * (r >= 1.0)
    for ang, hgt, wid, amp in [(38, 0.30, 0.060, 1.0), (63, 0.13, 0.045, 0.7), (-118, 0.20, 0.040, 0.8),
                               (-152, 0.10, 0.035, 0.6), (172, 0.16, 0.030, 0.55), (-37, 0.07, 0.05, 0.5)]:
        a0 = math.radians(ang)
        d = np.angle(np.exp(1j * (th - a0)))
        # arch: height profile peaks off the limb, filamentary base
        arch = np.exp(-(d / wid) ** 2) * np.exp(-h / hgt)
        loop = np.exp(-((d / (wid * 1.6)) ** 2)) * np.exp(-((h - 0.6 * hgt) / (0.22 * hgt)) ** 2)
        out = out + amp * (arch + 0.7 * loop) * (r >= 1.0)
    return out.astype(F32)


def hills(cam_h, fresh):
    """three layers of hill silhouettes: row of the skyline per column, far to near"""
    x = np.arange(W)
    lay = []
    for k, (amp, y0, lm, sd) in enumerate([(70, 0.775, 900, 3001), (110, 0.800, 600, 3002), (150, 0.830, 420, 3003)]):
        prof = ps.fnoise1(W * 2, sd, beta=3.6, lmin=lm * 0.20, lmax=lm * 1.6)[:W] * amp * 0.30
        prof2 = ps.fnoise1(W * 2, sd + 5, beta=2.2, lmin=10, lmax=60)[:W] * amp * 0.03
        # a few spruce-like points on the nearest hill
        lay.append(y0 * H - prof - prof2)
    return lay


def render(sid=SID, out=None, fresh=False):
    inten, r, th = corona(fresh)
    # sky: deep twilight blue, a little paler right around the Sun
    yy = np.arange(H, dtype=F32)[:, None]
    hor = 0.80 * H
    zen = np.array([0.0030, 0.0056, 0.0190], F32)
    mid = np.array([0.0080, 0.0120, 0.0300], F32)
    t = np.clip((yy / hor), 0, 1) ** 1.6
    sky = zen[None, None, :] * (1 - t[..., None]) + mid[None, None, :] * t[..., None]
    sky = np.broadcast_to(sky, (H, W, 3)).copy()
    # 360 degree twilight: warm band hugging the horizon
    tw = np.exp(-np.clip(hor - yy, 0, None) / (0.055 * H))
    tw2 = np.exp(-np.clip(hor - yy, 0, None) / (0.14 * H))
    sky += tw[..., None] * np.array([0.260, 0.108, 0.038], F32) + tw2[..., None] * np.array([0.020, 0.018, 0.034], F32)
    sky += (np.exp(-np.clip(r - 1, 0, None) / 6.0) * 0.0035)[..., None] * np.array([0.5, 0.6, 1.0], F32)
    GAIN = 2.0
    # corona colour: pearly white, bluish-lilac streamers far out, faint warm tint very near the limb
    mixc = sm(1.0, 6.0, r)[..., None]
    ccol = np.array([1.0, 0.97, 0.93], F32) * (1 - mixc) + np.array([0.80, 0.84, 1.0], F32) * mixc
    cor = inten[..., None] * ccol * GAIN * 0.85
    pro = prominences(r, th)[..., None] * np.array([1.0, 0.18, 0.30], F32) * 7.0
    lin = sky + cor * (r >= 1.0)[..., None] + pro
    # scattered sky light around the corona (glare), wide and soft
    glow = ndi.gaussian_filter(np.minimum(inten, 3.0) * (r >= 1.0), 40) * 0.8
    lin += glow[..., None] * np.array([0.55, 0.62, 1.0], F32) * GAIN * 0.35
    # lunar disc with a trace of earthshine, antialiased
    disc = sm(0.0, 1.0, (r - 1.0) * R + 0.7)           # 0 inside, 1 outside (1.4px ramp)
    lin = lin * disc[..., None] + (1 - disc)[..., None] * np.array([0.0020, 0.0026, 0.0048], F32)
    # bead of light on the limb (lower right) with a short chromosphere arc and glare
    a0 = math.radians(-33.0)
    bx, by = CX + math.cos(a0) * R * 1.005, CY - math.sin(a0) * R * 1.005
    yy2, xx2 = np.mgrid[0:H, 0:W].astype(F32)
    d2 = np.sqrt((xx2 - bx) ** 2 + (yy2 - by) ** 2)
    ang = np.angle(np.exp(1j * (th - a0)))
    arc = np.exp(-(ang / 0.075) ** 2) * np.exp(-np.maximum(r - 1.0, 0) / 0.010) * (r >= 1.0)
    bead = 7.0 * np.exp(-(d2 / 3.2) ** 2) + 1.4 * np.exp(-d2 / 14.0) + 0.30 * np.exp(-d2 / 70.0) + 0.05 * np.exp(-d2 / 260.0)
    spk = 0.0
    for k in range(6):                                  # faint lens-diffraction streaks, all at fixed angles
        ak = math.radians(8 + 60 * k)
        u = (xx2 - bx) * math.cos(ak) + (yy2 - by) * math.sin(ak)
        v = -(xx2 - bx) * math.sin(ak) + (yy2 - by) * math.cos(ak)
        spk = spk + np.exp(-(v / 1.6) ** 2) * np.exp(-np.abs(u) / 150.0)
    lin += (arc * 2.2 * disc + bead * (0.30 + 0.70 * disc) + 0.0 * spk)[..., None] * np.array([1.0, 0.96, 0.92], F32)
    # stars: Venus bright and warm-white, Jupiter-ish second planet, a handful of bright stars, faint field
    bright = [(0.835, 0.115, 14.0), (0.13, 0.50, 1.2), (0.30, 0.10, 0.7), (0.66, 0.50, 0.55), (0.93, 0.40, 0.5),
              (0.07, 0.08, 0.5)]
    stf = ps.stars(30, n=3500, ymax=int(0.77 * H), slope=1.6, fmin=0.004, fmax=1.2, bright=bright) * 2.0
    stf *= 1.0 / (1.0 + 7.0 * np.minimum(inten, 6.0))[..., None] * (1 - 0.0)
    stf *= (disc[..., None]) * (1.0 - 0.6 * np.exp(-np.clip(hor - yy, 0, None) / (0.06 * H)))[..., None]
    lin += stf
    # hills: haze-lit far ridge, dark near ridges
    lay = hills(H, fresh)
    xs = np.arange(W)
    hz = np.array([0.060, 0.032, 0.026], F32)
    for k, (prof, tone) in enumerate(zip(lay, (0.50, 0.22, 0.04))):
        m = sm(0.0, 1.6, yy - prof[None, :])               # below the skyline
        col = (hz * tone + np.array([0.0020, 0.0028, 0.0060], F32) * (1 - tone))[None, None, :]
        lin = lin * (1 - m[..., None]) + col * m[..., None]
    # foreground slope fading to black
    lin *= (1.0 - 0.45 * sm(0.80 * H, H, yy))[..., None]
    out = out or os.path.join(ps.OUT, sid + '.png')
    ps.finish(lin, out, exposure=1.0, white_mix=0.42, sat=1.05, vignette=0.22, grain=0.010, band=(0.45, 0.65, 0.30))
    print('wrote', out, flush=True)
    return out


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    render(SID, args[0] if args else None, '--fresh' in sys.argv)
