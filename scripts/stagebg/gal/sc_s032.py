# -*- coding: utf-8 -*-
"""s032 BARRED SPIRAL (NGC 1300) - straight golden bar with dust lanes on its leading edges, two open arms
starting at the bar ends, a tiny nuclear spiral, blue-pink clumpy arms."""
import numpy as np
from lib_galA import *

CX, CY, PA, INC = 600, 770, 0.36, 42.0
BA, BB = 240.0, 56.0       # bar semi-axes


def plane(X, Y):
    return sky_to_plane(X, Y, CX, CY, PA, INC)


def arm_curve(sign, n=600, p0=0.0, tanp=0.31, th_max=3.0, wob=0.0):
    th = np.linspace(0, th_max, n)
    r = (BA * 0.98) * np.exp(tanp * th)
    # arm leaves the bar end tangentially-ish: start at the end of the bar, bending away from the axis
    ang = th * 1.0 + (0.0 if sign > 0 else np.pi)
    # blend in a quick initial turn so the arm leaves perpendicular to the bar
    x = r * np.cos(ang)
    y = r * np.sin(ang)
    return th, x, y


def project_pts(xp, yp):
    return project(xp, yp, CX, CY, PA, INC)


def render(sid="s032"):
    rng = np.random.default_rng(3201)
    X, Y = grids()
    u, v = plane(X, Y)           # plane coords of each sky pixel (bar along u)
    rr = np.hypot(u, v)
    lin = np.zeros((H, W, 3), F32)

    # ---------------------------------------------------------------- the bar: smooth golden glow with a Ferrers edge
    s2 = (u / BA) ** 2 + (v / BB) ** 2
    bar = np.where(s2 < 1, (1 - np.minimum(s2, 1)) ** 1.35, 0.0) * 0.85
    bar += 0.20 * np.exp(-(np.abs(u) / (BA * 1.05)) ** 3 - (np.abs(v) / (BB * 1.9)) ** 2)      # fat envelope
    bar += 0.28 * np.exp(-(rr / 66.0) ** 1.4)                                                   # bulge
    bar = bar * lognoise(1, 0.20, 1 / 140, 1 / 5)
    lin += stars_from(bar, float(bar.sum()) * 1.0, np.array([1.0, 0.80, 0.50], F32), "old", rng, 220000, alpha=1.6, dyn=20, tint=0.35, smooth_frac=0.75)
    # lens: faint oval disc around the bar, yellower than the arms
    lens = np.exp(-(np.hypot(u / 380.0, v / 270.0)) ** 2.2) * 0.05 * lognoise(2, 0.25, 1 / 200, 1 / 6)
    lin += stars_from(lens, float(lens.sum()), np.array([1.0, 0.84, 0.62], F32), "old", rng, 120000, alpha=1.5, dyn=15, tint=0.4, smooth_frac=0.7)

    # ---------------------------------------------------------------- outer disc glow (blue-white, very faint, grainy)
    disc = np.exp(-rr / 330.0) * (1 - smoothstep(560, 720, rr)) * 0.06 * lognoise(3, 0.45, 1 / 160, 1 / 6)
    lin += stars_from(disc, float(disc.sum()), np.array([0.82, 0.86, 1.0], F32), "old", rng, 220000, alpha=1.5, dyn=20, tint=0.45, smooth_frac=0.6)

    # ---------------------------------------------------------------- arms (young blue ridge + older underlay + HII)
    cl_n = fn((H, W), 2.3, 11, fmin=1 / 200, fmax=1 / 4)
    cl_m = fn((H, W), 2.0, 12, fmin=1 / 40, fmax=1 / 4)
    ridge_pts = []
    for sign, seed in ((1, 5), (-1, 6)):
        th, x0, y0 = arm_curve(sign, tanp=0.40, th_max=2.85)
        # outward spread and the bar-end 'knee': the arm first runs out along the bar then turns
        x0 = x0 + sign * 0 + (BA * 0.0)
        # smooth centreline in plane coords with slight waviness
        w = noise1d(len(th), seed, (200, 60), (1.0, 0.5))
        r = np.hypot(x0, y0) * (1 + 0.025 * w)
        ang = np.arctan2(y0, x0)
        cx_, cy_ = r * np.cos(ang), r * np.sin(ang)
        s = (th - th[0]) / (th[-1] - th[0])
        width = 40 + 75 * s ** 0.9
        # particles
        n = 260000
        idx = rng.random(n)
        # density along the arm: strong at the root and mid, fading to a thin outer tail
        dens_t = (0.30 + 0.9 * np.exp(-((s - 0.15) / 0.20) ** 2) + 0.6 * np.exp(-((s - 0.5) / 0.25) ** 2)) * (1 - 0.92 * s ** 2.2)
        c = np.cumsum(dens_t); c /= c[-1]
        k = np.minimum(np.searchsorted(c, idx), len(th) - 1)
        kf = k + rng.random(n)
        k1 = np.minimum(k + 1, len(th) - 1)
        frac = rng.random(n)
        px = cx_[k] * (1 - frac) + cx_[k1] * frac
        py = cy_[k] * (1 - frac) + cy_[k1] * frac
        # normal direction
        tx = np.gradient(cx_)[k]; ty = np.gradient(cy_)[k]
        nn = np.hypot(tx, ty) + 1e-9
        nx, ny = -ty / nn, tx / nn
        off = rng.standard_normal(n) * width[k] * 0.45
        px, py = px + nx * off, py + ny * off
        sx, sy = project_pts(px, py)
        # 2D clumpiness: accept by a noise field defined on the sky
        ix, iy = np.clip(sx.astype(int), 0, W - 1), np.clip(sy.astype(int), 0, H - 1)
        wacc = np.clip(np.exp(1.2 * cl_n[iy, ix] + 0.6 * cl_m[iy, ix]) / 3.6, 0.02, 1.0)
        keep = rng.random(n) < wacc
        sx, sy = sx[keep], sy[keep]
        lin += pts_layer(sx, sy, 6500.0, np.array([0.62, 0.75, 1.0], F32), "young", rng, alpha=1.4, dyn=60, tint=0.5, smooth_frac=0.55, smooth_sig=(1.5, 4.0, 10.0))
        # older, broader underlay
        off2 = rng.standard_normal(120000) * width[k[:120000]] * 0.9
        ux, uy = project_pts(px[:120000] + nx[:120000] * off2, py[:120000] + ny[:120000] * off2)
        lin += pts_layer(ux, uy, 2300.0, np.array([0.92, 0.88, 0.86], F32), "old", rng, alpha=1.5, dyn=15, tint=0.35, smooth_frac=0.75, smooth_sig=(3.0, 9.0, 22.0))
        # HII regions along the arm
        sel = rng.random(len(px)) < 0.0004
        hx, hy = project_pts(px[sel], py[sel])
        hn = len(hx)
        blobs(lin, hx, hy, rng.uniform(1.2, 4.0, hn), rng.uniform(0.5, 3.0, hn) * 7.0 * np.clip(1 - 0.6 * s[k[sel]], 0.3, 1),
              [np.array([1.0, 0.36, 0.52], F32) * rng.uniform(0.6, 1.0) for _ in range(hn)])
        # ridge line (dust sits on the inner/leading edge)
        inx = cx_ - nx[0] * 0  # placeholder
        ridge_pts.append((cx_, cy_, width))

    # ---------------------------------------------------------------- nuclear spiral + ring
    nth = np.linspace(0, 2 * np.pi * 1.1, 3000)
    npts = []
    for ph in (0.0, np.pi):
        rn = 8.5 * np.exp(0.33 * nth)
        px = rn * np.cos(nth + ph + 1.1); py = rn * np.sin(nth + ph + 1.1)
        npts.append((px, py))
    xs, ys = [], []
    for px, py in npts:
        sel = rng.integers(0, len(px), 30000)
        wd = 2.0 + 0.09 * np.hypot(px[sel], py[sel])
        xs.append(px[sel] + rng.standard_normal(30000) * wd); ys.append(py[sel] + rng.standard_normal(30000) * wd)
    sx, sy = project_pts(np.concatenate(xs), np.concatenate(ys))
    lin += pts_layer(sx, sy, 140.0, np.array([0.78, 0.84, 1.0], F32), "young", rng, alpha=1.3, dyn=30, tint=0.45, smooth_frac=0.6, smooth_sig=(1.0, 2.5))
    lin += (2.2 * np.exp(-rr ** 2 / (2 * 3.0 ** 2)) + 0.4 * np.exp(-rr ** 2 / (2 * 10.0 ** 2)))[..., None] * np.array([1.0, 0.84, 0.58], F32)

    # ---------------------------------------------------------------- dust
    tau = np.zeros((H, W), F32)
    taper = smoothstep(BA * 1.15, BA * 0.7, np.abs(u)) * smoothstep(18, 55, np.abs(u))
    for sgn in (1, -1):
        yc = sgn * (20 + 11 * (u / BA) ** 2 * np.sign(u) * sgn * sgn) * 1.0
        yc = np.where(sgn * u > -1e9, sgn * 24.0 + 0.0 * u, 0)
        # lanes on opposite sides, slightly curved, leading edge: sign flips with the side of the nucleus
        side = np.sign(u + 1e-3)
        yc = -side * (22.0 + 14.0 * (np.abs(u) / BA) ** 2)
        if sgn == -1:
            continue
        lane = np.exp(-0.5 * ((v - yc) / (10.0 + 7 * np.abs(u) / BA)) ** 2)
        tau += 1.1 * lane * taper * (0.55 + 0.8 * smoothstep(-0.5, 1.5, fn((H, W), 2.4, 21, fmin=1 / 100, fmax=1 / 5, aniso=(1.0, 2.0), rot=PA)))
    # dust blobs at the bar ends where the arms start
    for sgn in (1, -1):
        ex, ey = BA * 1.02 * sgn, 0.0
        d2 = np.exp(-(((u - ex) / 45.0) ** 2 + ((v - ey) / 55.0) ** 2))
        tau += 1.5 * d2 * thread(fn((H, W), 2.6, 22 + sgn, fmin=1 / 60, fmax=1 / 4), 0.5)
    # flocculent dust along the inner edge of the arms
    arm_img = np.zeros((H, W, 3), F32)
    for cx_, cy_, width in ridge_pts:
        r_in = np.hypot(cx_, cy_) - width * 0.55
        ang = np.arctan2(cy_, cx_)
        sx, sy = project_pts(r_in * np.cos(ang), r_in * np.sin(ang))
        splat(arm_img, sx, sy, np.ones((len(sx), 3), F32))
    ar = blur(arm_img[..., 0], 9.0)
    ar = ar / (ar.max() + 1e-9)
    tf = fn((H, W), 2.8, 31, fmin=1 / 120, fmax=1 / 4, aniso=(1.0, 2.0), rot=0.3)
    tau += 1.1 * smoothstep(0.05, 0.4, ar) * thread(tf, 0.5) * (0.5 + 0.5 * smoothstep(-0.3, 1.0, fn((H, W), 3.0, 32, fmin=1 / 150, fmax=1 / 20)))
    tau = blur(tau.astype(F32), 1.2)
    lin = lin * np.exp(-tau[..., None] * np.array([0.85, 1.0, 1.2], F32))

    # ---------------------------------------------------------------- field
    lin += bg_galaxies(32, n=28)
    lin += sky_base(32)
    lin += field_stars(3202, n=17000, fmin=0.008, alpha=1.38, fmax=5.0, spike_ang=0.3, n_spike=4, zone=(0.05, 0.95, 0.03, 0.8))
    lin += field_stars(3203, n=240, fmin=0.12, alpha=0.9, fmax=2.5, n_spike=0)
    return grade_save(lin, sid)


if __name__ == "__main__":
    render()
