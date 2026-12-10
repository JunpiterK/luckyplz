# -*- coding: utf-8 -*-
"""s089 TRIANGULUM GALAXY (M33) - flocculent, low surface brightness spiral seen ~55 deg: no bright bulge, patchy arm
fragments traced by blue resolved stars, hundreds of pink HII regions of every size, the giant NGC 604 complex with a
bubble, faint thin dust. Built from log-spiral phase textures (patchy, not ribbons) rather than the spiral.py arms."""
import numpy as np
from scipy import ndimage as ndi
from lib_galB import *

CX, CY = 600.0, 590.0
PA = -1.17            # major axis direction in the sky (rad, y down)
INC = 56.0
R = 500.0


def lp_tex(seed, beta, fmin, fmax, aniso=(1, 1), NP=2048, NL=1800):
    return fn((NP, NL), beta, seed, fmin=fmin, fmax=fmax, aniso=aniso)


def lp_get(tex, r, phase, rin=8.0, rout=900.0):
    NP, NL = tex.shape
    l0, l1 = np.log(rin), np.log(rout)
    iL = np.clip((np.log(np.maximum(r, rin)) - l0) / (l1 - l0), 0, 1) * (NL - 1)
    iP = np.mod(phase, 2 * np.pi) / (2 * np.pi) * NP
    return ndi.map_coordinates(tex, [iP, iL], order=1, mode="grid-wrap")


def render(sid="s089"):
    rng = np.random.default_rng(8901)
    X, Y = grids()
    xp, yp = sky_to_plane(X, Y, CX, CY, PA, INC)
    r = np.sqrt(xp * xp + yp * yp) + 1.0
    th = np.arctan2(yp, xp)
    pitch = np.tan(np.radians(21.0))
    # spiral phase: log spiral, two main arms
    psi = th - np.log(r / 60.0) / pitch
    arm2 = 0.5 + 0.5 * np.cos(2 * psi + 0.4 * np.sin(th + 1.0))
    arm3 = 0.5 + 0.5 * np.cos(3 * (th - np.log(r / 60.0) / np.tan(np.radians(15.0))) + 1.0)
    arms = 0.55 * arm2 ** 1.6 + 0.25 * arm3 ** 2
    # patchy clumps stretched along the arms (texture lives in (phase, ln r))
    t1 = lp_tex(1, 2.4, 1 / 400, 1 / 6, aniso=(2.2, 1.0))
    t2 = lp_tex(2, 2.2, 1 / 160, 1 / 4, aniso=(1.5, 1.0))
    c1 = lp_get(t1, r, psi * 1.0)
    c2 = lp_get(t2, r, psi * 1.0)
    clump = np.exp(0.95 * c1 + 0.55 * c2)
    edge = 1 - smoothstep(0.80 * R, 1.08 * R, r)
    disc = np.exp(-r / (0.62 * R)) * edge
    young = disc * (0.10 + arms * 1.6) * clump * smoothstep(0.04 * R, 0.22 * R, r)
    young = young / young.max()
    old = np.exp(-r / (0.50 * R)) * edge * lognoise(21, 0.22, 1 / 220, 1 / 5) * (1 - 0.05 * arms)
    old = old / old.max()

    # dust: thin, weak, along the inner arms
    th_ = thread(fn((H, W), 2.6, 5, fmin=1 / 120, fmax=1 / 5, aniso=(1.0, 3.0), rot=PA + 1.5), 0.30)
    tau = 0.16 * th_ * smoothstep(0.0, 1.0, arm2 + 0.3 * c1) * np.exp(-r / (0.30 * R)) * smoothstep(0.05 * R, 0.2 * R, r)
    tau = blur(tau.astype(F32), 1.2)
    att = np.exp(-tau[..., None] * np.array([0.9, 1.1, 1.4], F32))

    lin = np.zeros((H, W, 3), F32)
    # old disc: smooth yellowish-white with resolved grain (this galaxy is close enough to be grainy)
    lin += stars_from(old * 0.10, float(old.sum()) * 0.10, np.array([0.95, 0.90, 0.80], F32), "old", rng, 300000, alpha=1.5, dyn=18, tint=0.4, smooth_frac=0.55, smooth_sig=(1.6, 5.0))
    # young blue population
    lin += stars_from(young * 1.0, float(young.sum()) * 1.0, np.array([0.42, 0.62, 1.0], F32), "young", rng, 420000, alpha=1.25, dyn=50, tint=0.55, smooth_frac=0.55, smooth_sig=(1.5, 5.0))
    # tiny nucleus (barely there)
    lin += (0.35 * np.exp(-(r / 3.2) ** 2))[..., None] * np.array([1.0, 0.85, 0.65], F32) + (0.04 * np.exp(-(r / 22.0) ** 2))[..., None] * np.array([1.0, 0.86, 0.66], F32)

    # HII regions: pink, sampled from the young light ^ 2 (they trace the brightest arm segments)
    hd = young ** 1.7 * smoothstep(0.05 * R, 0.2 * R, r)
    n_h = 900
    field_blobs(hd, n_h, rng, sig=(1.2, 4.2), flux=(0.25, 1.4), color=(1.0, 0.34, 0.50), cjit=0.15, img=lin, gain=1.0)
    # faint diffuse Halpha glow around them
    glow = blur(hd, 5.0)
    lin += (glow / glow.max() * 0.035)[..., None] * np.array([1.0, 0.32, 0.50], F32)
    # OB associations: blue-white knots
    field_blobs(young ** 1.5, 320, rng, sig=(1.0, 3.2), flux=(0.5, 2.5), color=(0.60, 0.76, 1.0), cjit=0.1, img=lin, gain=1.5)
    # filamentary HII: shell fragments (bubbles) near bright clumps
    for _ in range(12):
        xs_, ys_ = sample_cdf(hd, 1, rng)
        rad = rng.uniform(5, 16)
        ang0, span = rng.uniform(0, 6.28), rng.uniform(1.8, 5.0)
        tt = ang0 + np.linspace(0, span, 90)
        bx, by = xs_[0] + rad * np.cos(tt), ys_[0] + rad * np.sin(tt) * 0.75
        tmp = np.zeros((H, W, 3), F32)
        splat(tmp, bx, by, np.tile(np.array([1.0, 0.34, 0.5], F32) * rng.uniform(0.02, 0.05), (90, 1)))
        lin += blur(tmp, 0.9)

    # NGC 604: a giant HII complex with a cavity on the outer edge of a northern arm
    ang = PA + np.pi * 0.0
    cx604, cy604 = None, None
    rr604, th604 = 0.74 * R, 0.5
    xs604 = rr604 * np.cos(th604); ys604 = rr604 * np.sin(th604) * np.cos(np.radians(INC))
    ca, sa = np.cos(PA), np.sin(PA)
    cx604, cy604 = CX + xs604 * ca - ys604 * sa, CY + xs604 * sa + ys604 * ca
    print("NGC604 at", cx604, cy604)
    yy, xx = np.mgrid[int(cy604) - 60:int(cy604) + 61, int(cx604) - 60:int(cx604) + 61].astype(F32)
    d = np.hypot(xx - cx604, yy - cy604)
    shell604 = np.exp(-0.5 * ((d - 17.0) / 5.0) ** 2) * (0.6 + 0.4 * ndi.zoom(fn((16, 16), 2.0, 9), 121 / 16, order=1)[:121, :121]) * 0.9
    shell604 += 1.6 * np.exp(-0.5 * (d / 7.0) ** 2) * 0.0
    lin[int(cy604) - 60:int(cy604) + 61, int(cx604) - 60:int(cx604) + 61] += shell604[..., None] * np.array([1.0, 0.30, 0.46], F32) * 0.16
    sx_ = cx604 + rng.normal(0, 8, 45); sy_ = cy604 + rng.normal(0, 8, 45)
    blobs(lin, sx_, sy_, rng.uniform(1.0, 3.2, 45), rng.uniform(0.6, 2.4, 45) * 1.2, [np.array([1.0, 0.36, 0.5], F32)] * 45)
    blobs(lin, [cx604 - 3], [cy604 + 1], [6.5], [3.0], [np.array([1.0, 0.55, 0.65], F32)])
    lin += stars_from(np.exp(-(d.__class__(0)) * 0) * 0 + 0, 0, (1, 1, 1), "young", rng, 1) if False else 0

    lin = lin * att

    # field
    lin += bg_galaxies(89, n=34, ymax=0.95)
    lin += sky_base(89)
    lin += field_stars(8902, n=15000, fmin=0.008, alpha=1.38, fmax=5.0, spike_ang=0.3, n_spike=5, zone=(0.05, 0.95, 0.03, 0.8))
    lin += field_stars(8903, n=220, fmin=0.12, alpha=0.9, fmax=2.5, n_spike=0)
    return grade_save(lin, sid, exposure=1.95, bloom_amt=0.09, bloom_thr=0.9, sat=1.2)


if __name__ == "__main__":
    render()
