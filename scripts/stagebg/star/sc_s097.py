"""s097 BETA LYRAE, director's version (2026-12-10), built with the nebula toolkit (neb/dirlib).

A close binary caught feeding: a swollen orange star pulled into a teardrop, a broad stream of its gas falling across
to the companion, which is buried in a thick, hot, blue-white disc that throws two faint jets along its axis. No
telescope resolves this as a picture, so it is drawn the way such systems are modelled: a limb-darkened star, a disc
whose colour runs from blue-white inside to orange at the rim, and a stream that brightens where it strikes the rim.

    python scripts/stagebg/render.py s097
"""
import os
import sys

import numpy as np
from scipy import ndimage as ndi
from scipy.spatial import cKDTree

HERE = os.path.dirname(os.path.abspath(__file__))
NEB = os.path.join(os.path.dirname(HERE), 'neb')
if NEB not in sys.path:
    sys.path.insert(0, NEB)
from dirlib import *        # noqa: F401,F403
import dirlib as dl


def ramp(t, stops):
    """piecewise-linear colour ramp; t in 0..1, stops = [(t0, rgb), ...]"""
    t = np.clip(t, 0, 1)
    out = np.zeros((3,) + t.shape, F32)
    for (t0, c0), (t1, c1) in zip(stops[:-1], stops[1:]):
        k = np.clip((t - t0) / max(t1 - t0, 1e-6), 0, 1)
        m = (t >= t0) & (t <= t1) if t1 < stops[-1][0] else (t >= t0)
        for i in range(3):
            out[i] = np.where(m, c0[i] + (c1[i] - c0[i]) * k, out[i])
    return out


def render(sid="s097", seed=97, quiet=False):
    T0 = Timer()
    H, W = HH, WH
    xx, yy = dl.grid()
    v = yy / H
    lo1 = fnoise((H, W), 2.8, seed + 1, fmin=1 / 1500, fmax=1 / 260)
    c1 = np.array([0.270 * W, 0.352 * H])                 # the donor
    c2 = np.array([0.700 * W, 0.212 * H])                 # the disc
    a = (c2 - c1) / np.linalg.norm(c2 - c1)
    # ---- donor: a teardrop pointing at the companion ----
    R = 205.0
    dx, dy = xx - c1[0], yy - c1[1]
    p = dx * a[0] + dy * a[1]
    q = -dx * a[1] + dy * a[0]
    th = np.arctan2(q, p)
    rad = R * (1.0 + 0.40 * np.exp(-(np.abs(th) / 0.40) ** 1.5) + 0.05 * np.cos(th))
    f = np.hypot(p, q) / rad
    mu = np.sqrt(np.clip(1.0 - f * f, 0, 1))
    star_m = 1 - smoothstep(0.988, 1.0, f)
    gran = dl.lognormal(seed + 3, sigma=0.11, warp=3.0, bands=((2.2, 1 / 44, 1 / 9, 1.0), (2.6, 1 / 300, 1 / 60, 0.6)))
    spots = 1 - 0.22 * smoothstep(0.75, 1.1, fnoise((H, W), 2.6, seed + 4, fmin=1 / 260, fmax=1 / 60)) * smoothstep(0.25, 0.7, mu)
    limb = 0.10 + 0.90 * mu ** 0.95
    heat = smoothstep(0.15, 1.25, p / R) * mu
    scol = ramp(mu, [(0.0, (0.72, 0.10, 0.015)), (0.45, (1.00, 0.34, 0.055)), (1.0, (1.00, 0.62, 0.20))])
    star = scol * (0.40 * limb * gran * spots * star_m)[None]
    star += np.array([1.00, 0.86, 0.62], F32)[:, None, None] * (0.085 * heat * star_m * (0.85 + 0.15 * gran))[None]
    outside = np.clip(f - 1.0, 0, None)
    star += np.array([1.00, 0.40, 0.12], F32)[:, None, None] * ((0.040 * np.exp(-outside / 0.035) + 0.009 * np.exp(-outside / 0.30)) * (1 - star_m))[None]
    T0.lap("donor")
    # ---- disc: thick, hot, tilted ----
    A, B = 205.0, 74.0
    phi = np.arctan2(a[1], a[0]) + 0.34
    ex, ey = xx - c2[0], yy - c2[1]
    u = ex * np.cos(phi) + ey * np.sin(phi)
    w = -ex * np.sin(phi) + ey * np.cos(phi)
    rho = np.hypot(u / A, w / B)
    psi = np.arctan2(w / B, u / A)
    tur = dl.lognormal(seed + 6, sigma=0.30, warp=4.0, bands=((2.4, 1 / 120, 1 / 9, 1.0),))
    spiral = 1 + 0.42 * np.sin(2 * psi - 6.0 * np.log(rho + 0.06) + 1.2 * lo1) + 0.16 * np.sin(5 * psi - 9.0 * np.log(rho + 0.06) + 0.7)
    face = np.clip(rho, 0.10, None) ** -1.15 * (1 - smoothstep(0.90, 1.02, rho)) * spiral * tur
    near = smoothstep(0.0, 0.7, w / B / np.maximum(rho, 1e-3))                 # the side tipped toward us
    face *= 1 - 0.50 * smoothstep(0.62, 0.95, rho) * near                        # its flared rim shades the face
    dcol = ramp(rho, [(0.0, (0.80, 0.90, 1.00)), (0.30, (0.92, 0.95, 1.00)), (0.62, (1.00, 0.86, 0.62)), (1.0, (1.00, 0.46, 0.14))])
    disc = dcol * (0.050 * face)[None]
    rimline = np.exp(-((rho - 0.975) / 0.030) ** 2) * (0.55 + 0.45 * near) * tur
    disc += np.array([1.00, 0.50, 0.18], F32)[:, None, None] * (0.11 * rimline)[None]
    core = np.exp(-(rho / 0.13) ** 1.6)
    disc += np.array([0.82, 0.90, 1.00], F32)[:, None, None] * (0.85 * core)[None]
    disc_m = 1 - smoothstep(0.97, 1.03, rho)
    # the outer wall of the flared disc, seen below its near edge
    TH = 15.0
    rho_s = np.hypot(u / A, (w - TH) / B)
    wall_m = (1 - smoothstep(0.97, 1.03, rho_s)) * (1 - disc_m)
    stri = dl.lognormal(seed + 7, sigma=0.30, warp=2.0, bands=((2.2, 1 / 40, 1 / 5, 1.0),))
    wall = np.array([0.80, 0.30, 0.09], F32)[:, None, None] * (0.055 * wall_m * stri * (0.5 + 0.5 * np.clip(1 - (u / A) ** 2, 0, 1)))[None]
    T0.lap("disc")
    # ---- jets along the disc axis, and a scattered glow ----
    jt = dl.lognormal(seed + 8, sigma=0.20, warp=3.0, bands=((2.6, 1 / 600, 1 / 70, 1.0),))
    aw = np.abs(w)
    jet = np.exp(-(u / (12.0 + 0.13 * aw)) ** 2) * np.exp(-aw / 210.0) * smoothstep(B * 0.25, B * 1.3, aw) * jt
    jet_far = np.where(w < 0, 1.0, 0.75)                                         # the far jet is partly behind the disc
    glow = np.exp(-(np.hypot(u / A, w / (B * 2.2)) / 1.35) ** 1.6)
    scat = np.array([0.50, 0.68, 1.00], F32)[:, None, None] * (0.060 * jet * jet_far + 0.012 * glow)[None]
    # ---- the stream ----
    tip = c1 + a * R * 1.44
    best = None
    for s in np.linspace(0, 2 * np.pi, 720, endpoint=False):
        pt = c2 + np.array([np.cos(phi) * A * np.cos(s) - np.sin(phi) * B * np.sin(s), np.sin(phi) * A * np.cos(s) + np.cos(phi) * B * np.sin(s)])
        d = np.linalg.norm(pt - tip)
        if best is None or d < best[0]:
            best = (d, s)
    def rim_pt(s, k=1.0):
        return c2 + np.array([np.cos(phi) * A * k * np.cos(s) - np.sin(phi) * B * k * np.sin(s), np.sin(phi) * A * k * np.cos(s) + np.cos(phi) * B * k * np.sin(s)])

    # the stream meets the rim on its upper (far) side, arriving along the rim's own direction
    dirn = 1.0 if rim_pt(best[1] + 0.9)[1] < rim_pt(best[1] - 0.9)[1] else -1.0
    s_hit = best[1] + dirn * 0.95
    hit = rim_pt(s_hit, 1.0)
    tang = rim_pt(s_hit + dirn * 0.02, 1.0) - hit
    tang /= np.linalg.norm(tang)
    ctrl = hit - tang * 0.62 * np.linalg.norm(hit - tip)
    tt = np.linspace(0, 1, 260)[:, None]
    bez = (1 - tt) ** 2 * tip + 2 * (1 - tt) * tt * ctrl + tt ** 2 * hit
    wrap = np.array([rim_pt(s_hit + dirn * k, 1.0 - 0.07 * k) for k in np.linspace(0.0, 1.7, 170)])
    pts = np.vstack([bez, wrap[1:]])
    nb = len(bez)
    wid = np.concatenate([np.linspace(15.0, 7.0, nb), np.linspace(7.0, 4.0, len(wrap) - 1)])
    bri = np.concatenate([np.linspace(0.34, 0.80, nb) ** 1.3, np.linspace(1.0, 0.0, len(wrap) - 1) ** 1.6 * 0.9])
    heatk = np.concatenate([np.linspace(0.0, 0.85, nb) ** 2, np.linspace(1.0, 0.5, len(wrap) - 1)])
    x0, x1 = int(pts[:, 0].min() - 70), int(pts[:, 0].max() + 70)
    y0, y1 = int(pts[:, 1].min() - 70), int(pts[:, 1].max() + 70)
    gy, gx = np.mgrid[y0:y1, x0:x1]
    dist, idx = cKDTree(pts).query(np.stack([gx.ravel(), gy.ravel()], 1))
    dist = dist.reshape(gx.shape)
    idx = idx.reshape(gx.shape)
    sw = wid[idx] * (1 + 0.10 * (tur[y0:y1, x0:x1] - 1))
    sb = bri[idx] * (np.exp(-(dist / sw) ** 2) + 0.20 * np.exp(-(dist / (sw * 2.6)) ** 2)) * (0.75 + 0.25 * tur[y0:y1, x0:x1])
    hk = heatk[idx][None]
    scolr = np.array([1.00, 0.52, 0.17], F32)[:, None, None] * (1 - hk) + np.array([1.00, 0.93, 0.84], F32)[:, None, None] * hk
    stream = np.zeros((3, H, W), F32)
    stream[:, y0:y1, x0:x1] = scolr * (0.36 * sb)[None]
    spot = np.exp(-(np.hypot(xx - hit[0], yy - hit[1]) / 17.0) ** 1.5)
    stream += np.array([1.00, 0.95, 0.88], F32)[:, None, None] * (0.55 * spot)[None]
    T0.lap("stream")
    light = star + disc * disc_m[None] + wall + scat * (1 - 0.85 * star_m)[None] * (1 - 0.8 * wall_m)[None] + stream * (1 - 0.6 * star_m * (p < R))[None]
    bloom = np.stack([ndi.gaussian_filter(light[i], 26.0) for i in range(3)])
    light = light + 0.22 * bloom
    dust = dl.dust_noise(seed + 30, level=0.85, soft=1.6, tau=1.0, warp=9.0, aniso=(1.0, 2.2), rot=0.9)
    tau = (9.0 * np.maximum(np.maximum(star_m, disc_m), wall_m) + dust).astype(F32)
    # far behind: the soft glow of the Milky Way's unresolved stars, broken by dust lanes
    band = np.exp(-(((xx - 0.5 * W) * 0.62 + (yy - 0.30 * H) * 0.78) / 520.0) ** 2)
    mw = 0.0055 * (0.35 + 0.65 * band) * dl.lognormal(seed + 31, sigma=0.45, warp=9.0)
    img = dl.compose(mw, None, tau, None, extra=light, ha_col=np.array([0.80, 0.84, 1.00], F32))
    img *= (1 - 0.93 * smoothstep(0.52, 0.70, v))[None]
    T0.lap("compose")
    bright = [(0.10, 0.058, 14.0, (0.86, 0.92, 1.0)), (0.91, 0.215, 4.0, (1.0, 0.84, 0.62)), (0.12, 0.47, 3.2, (1.0, 0.80, 0.58)),
              (0.88, 0.55, 3.4, None), (0.50, 0.575, 3.0, (0.80, 0.88, 1.0)), (0.86, 0.04, 2.6, None)]
    dens = np.clip(0.9 + 0.2 * lo1, 0.4, 1.0)
    st = dl.stars(seed, tau, n=110000, gain=1.0, bright=bright, density=dens)
    T0.lap("stars")
    enc = dl.done(img, st, sid, target=0.092, sat=1.04, desat=0.08, quiet=quiet)
    T0.lap("finish")
    return enc


if __name__ == "__main__":
    render(sys.argv[1] if len(sys.argv) > 1 else "s097")
