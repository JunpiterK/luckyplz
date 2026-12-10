# -*- coding: utf-8 -*-
"""s050 ZODIACAL LIGHT - pale gold cone of sunlight scattered by interplanetary dust, leaning up from the dawn
horizon along the ecliptic; Venus inside it, the Milky Way crossing on the right, dark hills.

    python sc_s050.py [out.png] [--fresh]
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
import skylib as sk
from milkyway import stars_from_density
from milkyway2 import milkyway2

F32 = np.float32
SID = 's050'
BASE = 2.0
sm = ps.smoothstep


def unit(v):
    v = np.asarray(v, np.float64)
    return v / np.linalg.norm(v)


def geometry(cam):
    h, w = cam.h, cam.w
    xs = ((np.arange(w) + 0.5 - w / 2.0) / cam.F)[None, :]
    ys = ((h / 2.0 - (np.arange(h) + 0.5)) / cam.F)[:, None]
    vx = np.broadcast_to(xs, (h, w))
    vy = cam.cp - ys * cam.sp + 0 * xs
    vz = cam.sp + ys * cam.cp + 0 * xs
    n = np.sqrt(vx * vx + vy * vy + vz * vz)
    return np.stack([vx / n, vy / n, vz / n], -1).astype(F32)


def zodiacal(cam, S, phi_deg, strength):
    v = geometry(cam)
    Z = np.array([0.0, 0.0, 1.0])
    S = unit(S)
    up = unit(Z - S * np.dot(Z, S))                  # local 'up' tangent at the Sun
    hor = unit(np.cross(S, Z))                       # horizontal tangent (to the right of the sun, seen from above)
    # choose the tangent that points toward the centre of the picture (+X side if the sun is left of centre)
    if np.dot(hor, np.array([1.0, 0, 0])) < 0:
        hor = -hor
    phi = math.radians(phi_deg)
    T = unit(math.cos(phi) * hor + math.sin(phi) * up)
    N = unit(np.cross(S, T))
    cs = v @ S.astype(F32)
    eps = np.degrees(np.arccos(np.clip(cs, -1, 1)))
    beta = np.degrees(np.arcsin(np.clip(v @ N.astype(F32), -1, 1)))
    side = (v @ T.astype(F32)) > 0
    # brightness along the ecliptic (steep near the Sun, ~r^-2.3) and width across it (grows with elongation)
    I_e = (1.0 + eps / 10.0) ** -2.1
    b0 = 4.0 + 0.16 * eps
    I_b = np.exp(-(np.abs(beta) / b0) ** 1.7)
    zl = strength * I_e * I_b * np.where(side, 1.0, 0.0) * sm(0.0, 6.0, eps)
    return zl.astype(F32), T, N


def render(sid=SID, out=None, fresh=False):
    cam = ps.Cam(horizon=0.70, vfov=80.0)
    h, w = cam.h, cam.w
    yh = int(round(cam.yh))
    az, el = math.radians(-30.0), math.radians(-16.0)
    S = np.array([math.sin(az) * math.cos(el), math.cos(az) * math.cos(el), math.sin(el)])
    # screen-space cone: apex region at the Sun (below the left horizon), axis leaning up and to the right
    yy0, xx0 = np.mgrid[0:h, 0:w].astype(F32)
    sx, sy = 0.04 * w, yh + 0.10 * h
    ang = math.radians(68.0)
    dvec = np.array([math.cos(ang), -math.sin(ang)], F32)
    nvec = np.array([math.sin(ang), math.cos(ang)], F32)
    px_, py_ = xx0 - sx, yy0 - sy
    s_ = px_ * dvec[0] + py_ * dvec[1]
    t_ = px_ * nvec[0] + py_ * nvec[1]
    # slightly curved axis and a ragged, slowly varying edge
    t_ = t_ - 0.00006 * s_ * s_ * 0.0
    wid = 38.0 + 0.25 * np.maximum(s_, 0)
    wid = wid * (1.0 + 0.045 * ps.fnoise2((h, w), 5003, beta=3.2, lmin=120, lmax=900))
    along = (1.0 + np.maximum(s_, 0) / 230.0) ** -2.0
    zl = along * np.exp(-(np.abs(t_) / wid) ** 2.2) * sm(-40.0, 120.0, s_) * 2.4
    zl = zl.astype(F32)
    T = N = None
    mod = 1.0 + 0.05 * ps.fnoise2((h, w), 5001, beta=3.0, lmin=60, lmax=900)
    zl = zl * mod
    ZCOL = np.array([1.00, 0.84, 0.52], F32)
    lin = ps.sky_gradient(cam, zenith=(0.0014, 0.0032, 0.0130), horizon=(0.0050, 0.0085, 0.0150)) * BASE
    lin += zl[..., None] * ZCOL * BASE
    # Milky Way, crossing steeply on the right (cool arms, a little rift)
    def build_mw():
        img, Tt, dens = milkyway2(w, h, seed=50, core=(0.86, 0.50), theta=79.0, strength=0.42, width=0.055, bend=0.03,
                                  rift=1.0, hii=0.6, split=0.3)
        x, y, fl, col = stars_from_density(dens, 3_000_000, 51, slope=2.2, fmin=0.03, fmax=2.4)
        st = sk.render_stars(h, w, x, y, fl.astype(F32), col, psf=1.0, bright_thresh=2.5, spikes=False, scale=w / 600.0)
        return np.stack([np.moveaxis(img, 0, -1), np.moveaxis(st, 0, -1)]).astype(F32)
    mw = L.cached('s050_mw', fresh, build_mw)
    zfade = 1.0 / (1.0 + 1.2 * zl[..., None])
    horfade = (0.25 + 0.75 * sm(yh - 0.28 * h, yh - 0.04 * h, np.arange(h)[:, None]))[..., None]
    lin += (mw[0] * 0.95 + mw[1] * 0.9) * BASE * horfade * zfade
    st = ps.stars(52, n=6500, ymax=yh, slope=1.4, fmin=0.004, fmax=2.0,
                  bright=[(0.22, 0.12, 1.8), (0.70, 0.07, 1.3), (0.48, 0.32, 0.9), (0.90, 0.20, 0.9)]) * BASE
    lin += st * zfade * horfade
    # Venus on the axis of the cone
    px = np.array([sx + 330.0 * dvec[0] + 14]); py = np.array([sy + 330.0 * dvec[1]])
    yy, xx = np.mgrid[0:h, 0:w].astype(F32)
    r = np.sqrt((xx - px[0]) ** 2 + (yy - py[0]) ** 2)
    vflux = 22.0 * (1 + (r / 2.2) ** 2) ** -2.2 + 0.9 * (1 + (r / 14.0) ** 2) ** -1.25 + 0.09 * np.exp(-r / 120.0)
    lin += vflux[..., None] * np.array([1.0, 0.95, 0.86], F32) * 1.5 * BASE
    # dawn horizon: faint warm glow centred on the Sun's azimuth, thin teal airglow elsewhere
    rows = np.arange(h, dtype=F32)[:, None]
    ang = np.arctan2(cam.F * 0 + (np.arange(w)[None, :] - w / 2.0), cam.F)           # azimuth offset of each column
    sun_col = np.exp(-((np.arange(w)[None, :] / w - 0.0) / 0.30) ** 2)
    glow = np.exp(-np.clip(yh - rows, 0, None) / (0.050 * h))
    lin += (glow * (0.25 + 0.75 * sun_col))[..., None] * np.array([0.050, 0.026, 0.012], F32) * BASE
    lin += (np.exp(-np.clip(yh - rows, 0, None) / (0.11 * h)))[..., None] * np.array([0.004, 0.011, 0.013], F32) * BASE
    # hills: three layers, far lit by the glow, near black
    x = np.arange(w)
    layers = []
    for (amp, y0, lm, sd, tone) in [(90, 0.690, 700, 5011, 0.55), (120, 0.715, 520, 5012, 0.28), (160, 0.760, 380, 5013, 0.06)]:
        prof = ps.fnoise1(w * 2, sd, beta=3.8, lmin=lm * 0.25, lmax=lm * 1.8)[:w] * amp * 0.24
        prof += ps.fnoise1(w * 2, sd + 4, beta=2.8, lmin=14, lmax=80)[:w] * amp * 0.012
        layers.append((y0 * h - prof, tone))
    hzc = np.array([0.036, 0.030, 0.030], F32) * BASE
    for li, (prof, tone) in enumerate(layers):
        m = sm(0.0, 1.6, rows - prof[None, :])
        depth = (rows - prof[None, :])
        # relief: faint ridges / gullies in the body, brighter toward the crest (haze + sky glow), rim-lit crest
        tex = ps.fnoise2((h, w), 5100 + li, beta=3.0, lmin=8, lmax=300, aniso=(0.3, 1.0))
        rim = np.exp(-np.clip(depth, 0, None) / (14.0 + 10 * li))
        gx = np.gradient(prof)[None, :] * np.ones_like(rows)
        shade = 1.0 + 0.16 * tex * (0.4 + tone) + 0.25 * np.tanh(-gx * 0.35) * (1 - 0.6 * li / 2)
        base = (hzc * tone + np.array([0.0022, 0.0030, 0.0058], F32) * BASE * (1 - tone))[None, None, :]
        col = base * np.clip(shade, 0.3, 2.2)[..., None] * (1.0 + 0.5 * rim[..., None] * tone)
        lin = lin * (1 - m[..., None]) + col * m[..., None]
    lin *= (1.0 - 0.40 * sm(0.74 * h, h, rows))[..., None]
    out = out or os.path.join(ps.OUT, sid + '.png')
    ps.finish(lin, out, exposure=1.0, white_mix=0.45, sat=1.35, vignette=0.22, grain=0.011, band=(0.45, 0.65, 0.26))
    print('wrote', out, flush=True)
    return out


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    render(SID, args[0] if args else None, '--fresh' in sys.argv)
