# -*- coding: utf-8 -*-
"""s054 LENSING CLUSTER (Abell 370 style): yellow cluster ellipticals + background galaxies that are really ray-traced
through a two-clump lens, so the arcs are tangential, tangled and multiply imaged rather than drawn circles."""
import numpy as np
from scipy.spatial import cKDTree
from lib_galA import *

M1 = (548.0, 790.0)
M2 = (702.0, 900.0)
WIN = (140, 1060, 300, 1420)      # x0,x1,y0,y1 of the lensed window (image plane)


def deflect(x, y):
    ax = np.zeros_like(x); ay = np.zeros_like(y)
    for (cx, cy), te, rc, q in ((M1, 165.0, 22.0, 0.80), (M2, 118.0, 18.0, 0.85)):
        dx, dy = x - cx, y - cy
        r = np.sqrt(dx * dx + (dy / q) ** 2 * 0 + dy * dy + rc * rc)
        # pseudo-elliptical: stretch the potential along one axis by rotating
        ca, sa = np.cos(0.55), np.sin(0.55)
        xr, yr = dx * ca + dy * sa, (-dx * sa + dy * ca) / q
        rr = np.sqrt(xr * xr + yr * yr + rc * rc)
        axr, ayr = te * xr / rr, te * yr / rr / q * q
        ax += axr * ca - ayr * sa
        ay += axr * sa + ayr * ca
    # external shear
    g, ph = 0.075, 0.35
    dx, dy = x - 625.0, y - 840.0
    ax += g * (np.cos(2 * ph) * dx + np.sin(2 * ph) * dy)
    ay += g * (np.sin(2 * ph) * dx - np.cos(2 * ph) * dy)
    return ax, ay


def src_image(bx, by, S, out, col):
    """add one analytic source (evaluated at beta coords bx,by arrays) into out (h,w,3)."""
    dx, dy = bx - S["x"], by - S["y"]
    c, s = np.cos(S["pa"]), np.sin(S["pa"])
    xr, yr = dx * c + dy * s, (-dx * s + dy * c) / S["q"]
    r = np.sqrt(xr * xr + yr * yr) + 0.05
    rs = S["rs"]
    m = r < rs * 7
    if not m.any():
        return
    r_ = r[m]; xr_ = xr[m]; yr_ = yr[m]
    th = np.arctan2(yr_, xr_)
    I = S["amp"] * np.exp(-r_ / rs)
    if S.get("arms"):
        I = I * (0.55 + 0.45 * np.cos(2 * (th - np.log(r_ / rs + 0.1) / 0.45) + S["ph"]))
    I = I + S["amp"] * S.get("bulge", 0.6) * np.exp(-(r_ / (rs * 0.28)) ** 1.2)
    for (kx, ky, ks, ka) in S["knots"]:
        I = I + ka * np.exp(-((xr_ - kx) ** 2 + (yr_ - ky) ** 2) / (2 * ks * ks))
    cmask = np.asarray(col, F32)
    kn = np.zeros_like(I)
    out[m] += I[:, None].astype(F32) * cmask[None, :]


def make_source(rng, x, y, rs, amp, kind):
    S = dict(x=x, y=y, rs=rs, amp=amp, q=rng.uniform(0.35, 0.9), pa=rng.uniform(0, np.pi), ph=rng.uniform(0, 6.28), arms=kind != "ell")
    nk = int(3 + rs) if kind != "ell" else 0
    kn = []
    for _ in range(nk):
        r = rs * rng.uniform(0.3, 2.6)
        t = rng.uniform(0, 6.28)
        kn.append((r * np.cos(t), r * np.sin(t), rs * rng.uniform(0.07, 0.17), amp * rng.uniform(0.8, 3.5) * np.exp(-r / (3.0 * rs))))
    S["knots"] = kn
    S["bulge"] = 0.2 if kind == "blue" else 0.9
    return S


def render(sid="s054"):
    rng = np.random.default_rng(5401)
    X, Y = grids()
    lin = np.zeros((H, W, 3), F32)
    x0, x1, y0, y1 = WIN
    SS = 2                                   # supersample for the lensed arcs
    gx = np.linspace(x0, x1, (x1 - x0) * SS, endpoint=False) + 0.5 / SS
    gy = np.linspace(y0, y1, (y1 - y0) * SS, endpoint=False) + 0.5 / SS
    GX, GY = np.meshgrid(gx.astype(F32), gy.astype(F32))
    ax, ay = deflect(GX, GY)
    BXg, BYg = GX - ax, GY - ay
    # candidates -> choose well-magnified source positions
    sub = (slice(None, None, 3), slice(None, None, 3))
    pts = np.c_[BXg[sub].ravel(), BYg[sub].ravel()]
    kd = cKDTree(pts)
    bxs = BXg[sub]; bys = BYg[sub]
    cand = np.c_[rng.uniform(bxs.min() * 0 + 380, 780, 4000), rng.uniform(560, 1080, 4000)]
    cnt = np.array(kd.query_ball_point(cand, 5.0, return_length=True), float)
    ok = np.nonzero((cnt > 380) & (cnt < 1150))[0]
    rng.shuffle(ok)
    chosen = []
    for i in ok:
        p = cand[i]
        if all(np.hypot(*(p - q)) > 55 for q in chosen):
            chosen.append(p)
        if len(chosen) >= 7:
            break
    print("candidates in range:", len(ok), "chosen", len(chosen), flush=True)
    # sources: the giants on the caustics + many fainter ones spread through the window
    blue = np.array([0.50, 0.68, 1.0], F32)
    srcs = []
    for k, p in enumerate(chosen):
        kind = ["blue", "blue", "spiral", "blue", "red", "blue", "spiral", "blue"][k % 8]
        rs = rng.uniform(5, 9)
        col = {"blue": blue, "spiral": np.array([0.72, 0.80, 1.0], F32), "red": np.array([1.0, 0.62, 0.45], F32)}[kind]
        srcs.append((make_source(rng, p[0], p[1], rs, 0.55, kind), col))
    for k in range(55):
        t = rng.random()
        kind = "ell" if t < 0.25 else ("spiral" if t < 0.5 else "blue")
        col = np.array([1.0, 0.70, 0.5], F32) if kind == "ell" else (blue if t > 0.75 else np.array([0.75, 0.82, 1.0], F32))
        S_ = make_source(rng, rng.uniform(300, 900), rng.uniform(450, 1180), rng.uniform(2.0, 5.0), rng.uniform(0.15, 0.5), kind)
        S_["arms"] = False
        S_["knots"] = S_["knots"][:2]
        srcs.append((S_, col))
    win = np.zeros((GX.shape[0], GX.shape[1], 3), F32)
    flat = win.reshape(-1, 3)
    bxf, byf = BXg.ravel(), BYg.ravel()
    for S, col in srcs:
        # coarse mask first
        near = (np.abs(bxf - S["x"]) < S["rs"] * 7) & (np.abs(byf - S["y"]) < S["rs"] * 7)
        idx = np.nonzero(near)[0]
        if len(idx) == 0:
            continue
        tmp = np.zeros((len(idx), 3), F32)
        src_image(bxf[idx], byf[idx], S, tmp, col)
        flat[idx] += tmp
    win = flat.reshape(win.shape)
    # downsample the supersampled window to work resolution
    win = win.reshape(y1 - y0, SS, x1 - x0, SS, 3).mean((1, 3))
    # lens seam fade
    fy = smoothstep(0, 60, np.arange(y1 - y0))[:, None] * (1 - smoothstep(y1 - y0 - 60, y1 - y0, np.arange(y1 - y0)))[:, None]
    fx = smoothstep(0, 60, np.arange(x1 - x0))[None, :] * (1 - smoothstep(x1 - x0 - 60, x1 - x0, np.arange(x1 - x0)))[None, :]
    lin[y0:y1, x0:x1] += win * (fy * fx)[..., None] * 0.9

    # ---------------------------------------------------------------- the cluster: ICL + cDs + many yellow ellipticals
    icl = (np.exp(-np.hypot((X - 620) / 330.0, (Y - 830) / 250.0) ** 1.1) * 0.020) * lognoise(2, 0.3, 1 / 300, 1 / 20)
    lin += icl[..., None] * np.array([1.0, 0.86, 0.66], F32)
    gal_stamp(lin, M1[0], M1[1], 52, 0.78, 0.5, 3.2, 0.14, (1.0, 0.86, 0.64), soft=1.2, trunc=6)
    gal_stamp(lin, M1[0], M1[1], 10, 0.85, 0.5, 3.0, 0.9, (1.0, 0.84, 0.60), soft=1.5)
    gal_stamp(lin, M2[0], M2[1], 36, 0.72, 0.9, 3.0, 0.12, (1.0, 0.86, 0.64), soft=1.2, trunc=6)
    gal_stamp(lin, M2[0], M2[1], 8, 0.8, 0.9, 3.0, 0.8, (1.0, 0.84, 0.60), soft=1.5)
    cat = []
    for i in range(110):
        # radially concentrated, elongated along the cluster axis
        r = 340 * rng.random() ** 0.9 + 30
        t = rng.uniform(0, 6.28)
        px = 625 + r * np.cos(t) * 1.15
        py = 840 + r * np.sin(t) * 0.85
        if any(np.hypot(px - mx, py - my) < 24 for mx, my in (M1, M2)):
            continue
        lum = rng.pareto(1.6) * 0.4 + 0.35
        lum = min(lum, 4.5)
        re = 2.2 + 2.8 * lum ** 0.7 + rng.uniform(0, 1.5)
        q = rng.uniform(0.45, 0.95)
        pa = 0.5 + rng.normal(0, 0.55)
        n_ = rng.uniform(2.0, 4.0)
        warm = rng.uniform(0.0, 1.0)
        col = np.array([1.0, 0.80 + 0.1 * warm, 0.55 + 0.25 * warm], F32)
        gal_stamp(lin, px, py, re, q, pa, n_, 0.40 * lum ** 0.6, col, soft=1.4, trunc=5)
        if lum > 1.4:
            gal_stamp(lin, px, py, re * 3.2, min(q + 0.1, 1), pa, 1.5, 0.014 * lum, col, soft=0.4, trunc=3)
    # a few blue/late-type cluster members and one or two with dust threads
    for i in range(10):
        r = 360 * rng.random() ** 0.7 + 60
        t = rng.uniform(0, 6.28)
        bg_spiral_gal(lin, 625 + r * np.cos(t), 840 + r * np.sin(t) * 0.9, rng.uniform(5, 11), rng.uniform(0.3, 1.2), rng.uniform(0, 3), 0.5, (0.95, 0.88, 0.8), (0.65, 0.76, 1.0), rng)

    # ---------------------------------------------------------------- field
    lin += bg_galaxies(54, n=40, ymax=0.97, amp_scale=0.9)
    lin += sky_base(54)
    lin += field_stars(5402, n=14000, fmin=0.008, alpha=1.38, fmax=5.0, spike_ang=0.3, n_spike=4, zone=(0.05, 0.95, 0.03, 0.8))
    lin += field_stars(5403, n=220, fmin=0.12, alpha=0.9, fmax=2.5, n_spike=0)
    return grade_save(lin, sid)


if __name__ == "__main__":
    render()
