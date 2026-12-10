# -*- coding: utf-8 -*-
"""s065 SEA CLIFF AURORA (hero of batch skyB).

Observer on a low rock shelf at the foot of tall sea cliffs (lower-left). Real height-field geometry: cliffs with
near-vertical walls, stacks, a far headland; mirror-world pass for the cliff reflections in the sea; swell + surf
foam from a land-distance map. Sky: folded green curtain with pink/crimson crown over a faint Milky Way.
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
import lib_skyB as B
import skylib as sk
from milkyway import stars_from_density
from milkyway2 import milkyway2

F32 = np.float32
SID = 's065'
W, H = ps.W, ps.H
sm = ps.smoothstep
CAMH = 0.012          # km above sea level
HOR = 0.640
BASE = 2.4

N = 3072
KPP = 0.0025
X0, D0 = -2.6, 0.012


# --------------------------------------------------------------------------- sky plate
def sky_plate(fresh):
    def build():
        img, T, dens = milkyway2(W, H, seed=66, core=(0.50, 0.60), theta=63.0, strength=0.85, width=0.085, bend=0.06,
                                 rift=1.0, hii=1.0, split=0.5)
        x, y, fl, col = stars_from_density(dens, 3_200_000, 67, slope=2.2, fmin=0.03, fmax=3.0)
        st = sk.render_stars(H, W, x, y, fl.astype(F32), col, psf=1.0, bright_thresh=2.5, spikes=False, scale=W / 600.0)
        return np.stack([np.moveaxis(img, 0, -1), np.moveaxis(st, 0, -1)]).astype(F32)
    return B.cached('s065_plate', fresh, build)


def aurora(cam, fresh):
    def build():
        ends = lambda t: sm(0.0, 0.10, t) * (1 - sm(0.92, 1.0, t))
        # main folded curtain: sweeps from the far left over the viewer's right shoulder with an S fold
        K = 0.74
        pts = [(-1100, 820), (-640, 610), (-300, 505), (60, 450), (360, 410), (560, 340), (600, 250), (470, 175)]
        a = B.curtain2(cam, [(x * K, y * K) for x, y in pts],
                       seed=651, bright=1.15, hs=(13, 32), tail=(0.05, 46.0), dip=13, edge_boost=1.4, lean=0.06, lean_fine=0.006, ray_gain=0.95,
                       wiggle=((70, 13.0), (19, 3.0), (6, 0.7), (2.2, 0.2)),
                       rays=[((0.3, 1.2), 0.50), ((1.2, 4.0), 0.62), ((4.0, 12.0), 0.48), ((12.0, 45.0), 0.34)],
                       ray_depth=0.75, pink=0.30, red=0.008, violet=0.0, hi_scale=90.0, env=ends, gaps=0.14)
        # a second fainter arc far out over the sea
        b = B.curtain2(cam, [(-900, 900), (-400, 800), (50, 760), (500, 800), (1000, 980)], seed=652, bright=0.07,
                       hs=(8, 18), tail=(0.06, 40.0), dip=13, wiggle=((80, 12.0), (18, 2.0)), ray_depth=0.5, pink=0.2,
                       red=0.05, env=ends)
        return np.stack([np.stack(a), np.stack(b)])
    return B.cached('s065_aurora_v9', fresh, build)


# --------------------------------------------------------------------------- terrain
def heightfield(fresh):
    def build():
        yy, xx = np.mgrid[0:N, 0:N].astype(F32)
        X = X0 + xx * KPP
        D = D0 + yy * KPP
        fn = ps.fnoise2
        # --- coastline: sd > 0 is land (km)
        xb = -0.5 * D - 0.05
        xc = xb
        for (Di, tip, wi) in ((0.30, -0.100, 0.17), (0.85, -0.13, 0.30), (1.80, -0.05, 0.50), (3.30, 0.30, 0.70), (5.40, 1.00, 0.90), (7.40, 1.90, 0.9)):
            Ai = tip - (-0.5 * Di - 0.05)
            xc = np.maximum(xc, xb + Ai * np.exp(-((D - Di) / wi) ** 2))
        c1 = fn((N, N), 11, beta=2.6, lmin=40, lmax=900, aniso=(1.0, 3.0))
        c2 = fn((N, N), 12, beta=2.4, lmin=14, lmax=140, aniso=(1.0, 5.0))      # varies fast along the coast: vertical grooves
        c3 = fn((N, N), 13, beta=2.0, lmin=10, lmax=40, aniso=(1.0, 3.0))
        c2b = fn((N, N), 18, beta=2.0, lmin=12, lmax=50, aniso=(1.0, 4.0))
        sd = xc - X + 0.045 * c1 + 0.026 * c2 + 0.009 * c2b + 0.0035 * c3
        # --- cliff height profile: low shelf near the camera, tall wall behind
        cm = 0.0045 + (0.050 + 0.014 * fn((N, N), 14, beta=3.0, lmin=100, lmax=1200) + 0.040 * np.exp(-((D - 0.62) / 0.45) ** 2)) * sm(0.10, 0.42, D + 0.05 * c1)
        far = 1.0 - 0.30 * sm(3.0, 7.0, D)
        wc = 0.013 + 0.010 * (0.5 + 0.5 * np.tanh(fn((N, N), 15, beta=2.6, lmin=30, lmax=500, aniso=(1.0, 3.0))))
        wall = sm(0.0, 1.0, np.clip(sd / wc, 0, 1))
        inland = 1.0 + 0.30 * sm(0.0, 0.8, sd)
        hland = cm * far * wall * inland
        # strata terraces on the wall and fine rock relief
        ter = 0.0030 * np.sin(hland / 0.0055 * 2 * np.pi + 2.5 * c1 + 5.0 * c3) * (wall * (1 - wall) * 4.0)
        rough = fn((N, N), 16, beta=2.2, lmin=9, lmax=60)
        rid = 1.0 - np.abs(fn((N, N), 17, beta=2.4, lmin=14, lmax=140))
        h = hland + ter + (0.0030 * rough + 0.0032 * rid * rid) * np.clip(hland / 0.01, 0, 1) * (0.8 + 1.4 * wall * (1 - wall))
        h = np.where(sd > 0, np.maximum(h, 0.0009 + 0.0004 * rough), 0.0)
        # --- sea stacks: steep towers
        stacks = [(0.075, 0.46, 0.012, 0.036, 1), (0.40, 0.95, 0.019, 0.056, 2), (0.05, 1.35, 0.013, 0.046, 3),
                  (0.62, 1.60, 0.012, 0.030, 4), (0.95, 2.35, 0.024, 0.075, 5), (-0.15, 2.75, 0.015, 0.050, 6),
                  (1.40, 3.20, 0.030, 0.085, 7), (0.70, 4.20, 0.022, 0.055, 8), (2.30, 5.0, 0.040, 0.075, 9)]
        for (sx, sdd, R, ht, sdn) in stacks:
            if sdd + 3 * R > D0 + N * KPP:
                continue
            r = np.hypot(X - sx, (D - sdd)) / R
            ang = np.arctan2(D - sdd, X - sx)
            rw = r * (1.0 + 0.20 * np.sin(3 * ang + sdn) + 0.12 * np.sin(7 * ang + 2 * sdn)) + 0.20 * c2 + 0.08 * c3
            top = ht * (1.0 + 0.22 * c1 + 0.10 * rough + 0.10 * c2b)
            body = sm(0.0, 1.0, np.clip((1.18 - rw) / 0.20, 0, 1))
            ts = 0.0013 * np.sin(top * body / 0.0055 * 2 * np.pi + sdn) * (body * (1 - body) * 4)
            hs = (top * body + ts + 0.0012 * rough * body) * (1.0 + 0.15 * sm(0.4, 1.0, 1 - rw))
            h = np.maximum(h, np.where(rw < 1.4, hs, 0.0))
        h = ndi.gaussian_filter(h, 1.3)
        return h.astype(F32)
    return B.cached('s065_h', fresh, build)


def land_distance(hkm, fresh):
    def build():
        land = hkm > 0.0006
        dist = ndi.distance_transform_edt(~land) * KPP
        dl = ndi.distance_transform_edt(land) * KPP
        return np.stack([dist, dl]).astype(F32)
    return B.cached('s065_dist', fresh, build)


def terrain_attrs(hkm):
    gy, gx = np.gradient(ndi.gaussian_filter(hkm, 1.6), KPP)
    inv = 1.0 / np.sqrt(1.0 + gx * gx + gy * gy)
    nx, nd_, nz = -gx * inv, -gy * inv, inv
    yy, xx = np.mgrid[0:N, 0:N].astype(F32)
    XX = X0 + xx * KPP
    DD = D0 + yy * KPP
    cav = hkm - ndi.gaussian_filter(hkm, 7)
    occ = np.clip(1.0 + 0.9 * cav / (np.abs(cav).std() * 2.5 + 1e-9), 0.35, 1.3)
    return nx.astype(F32), nd_.astype(F32), nz.astype(F32), XX.astype(F32), DD.astype(F32), occ.astype(F32)


def view_terrain(cam, hkm, sign, nd=2400):
    nx, nd_, nz, XX, DD, occ = terrain_attrs(hkm)
    hv = hkm * sign
    return ps.terrain_view(cam, hv, KPP, X0, D0, 0.014, 7.5, nd=nd, cam_h=CAMH, attrs=(nx, nd_, nz, XX, DD, hkm, occ), y_bottom=cam.h)


def shade_rock(cam, mask, dist, at, sky_lum, aur_col):
    """colour of the rock in linear light (night: sky dome + aurora glow + a little sea bounce)"""
    nx, nd_, nz, XX, DD, HH, occ = at
    # triplanar fine texture from world coordinates
    fp = (dist / cam.F)
    t1 = B.tile(31, 1024, beta=2.0, lmin=3, lmax=300)
    t2 = B.tile(32, 1024, beta=1.6, lmin=2.5, lmax=60)
    wx = np.abs(nx) + 0.05
    wd = np.abs(nd_) + 0.05
    wz = np.abs(nz) * 0.8 + 0.02
    s = wx + wd + wz
    # coarse (0.60 km tile) and fine (0.055 km tile)
    def tri(t, lam):
        a = B.sample(t, DD, HH, lam, fp)          # wall facing +-X: coordinates (d, height)
        b = B.sample(t, XX, HH, lam, fp)          # wall facing +-d: (x, height)
        c = B.sample(t, XX, DD, lam, fp)          # top surfaces
        return (a * wx + b * wd + c * wz) / s
    coarse = tri(t1, 0.60)
    fine = tri(t2, 0.055)
    mid = tri(t2, 0.40)
    # strata bands from height
    strata = np.sin(HH / 0.0040 * 2 * np.pi + 3.0 * coarse + 1.4 * mid)
    crack = np.clip(fine, -2, 2)
    alb = 0.060 * (1.0 + 0.40 * coarse + 0.30 * mid + 0.24 * fine + 0.16 * strata * np.clip(1 - nz, 0, 1) * 1.2)
    # wet, darker at the foot, lichen-pale on the upper ledges
    alb = alb * (0.45 + 0.55 * sm(0.0, 0.012, HH)) * (1.0 + 0.55 * sm(0.04, 0.09, HH) * np.clip(nz, 0, 1) * 0.5)
    # aurora glow arrives from +d (the sea side, in front of the observer); walls face away from it
    L = np.array([0.0, 0.82, 0.57], F32)
    lam = np.clip(nx * L[0] + nd_ * L[1] + nz * L[2], 0, 1)
    hemi = (0.10 + 0.90 * np.clip(nz, 0, 1) ** 1.4) * (0.55 + 0.45 * np.clip(occ, 0, 1.3))
    rim = 0.5 * (nx < 0.35) * 0.0
    light = sky_lum * (0.85 * hemi + 0.9 * lam * np.clip(occ, 0.3, 1.2)) + 0.010
    # faint cool bounce off the sea on the lower faces
    bounce = 0.55 * np.exp(-HH / 0.020) * (1.0 - nz) * 0.03
    col = alb[..., None] * (light[..., None] * aur_col + bounce[..., None] * np.array([0.5, 0.9, 0.8], F32))
    return col.astype(F32)


# --------------------------------------------------------------------------- sea
def swell(X, Y, seed=5):
    """water surface height (km) as a sum of swell trains travelling toward the shore (toward -Y), world metres."""
    rng = np.random.default_rng(seed)
    lams = [0.075, 0.046, 0.030, 0.019, 0.012, 0.0075]
    slope = [0.050, 0.046, 0.042, 0.038, 0.034, 0.028]
    z = np.zeros_like(X)
    for i, (lam, sl) in enumerate(zip(lams, slope)):
        ang = rng.uniform(-0.55, 0.55)
        kx, ky = math.sin(ang) * 2 * math.pi / lam, math.cos(ang) * 2 * math.pi / lam
        ph = rng.uniform(0, 2 * math.pi)
        # slow phase warp so crests meander
        warp = 0.9 * np.sin(X * 2 * math.pi / (lam * 9.0) + rng.uniform(0, 6)) + 0.7 * np.sin(Y * 2 * math.pi / (lam * 11.0) + rng.uniform(0, 6))
        z += (sl * lam / (2 * math.pi)) * np.cos(kx * X + ky * Y + ph + warp)
    return z


def render(sid=SID, out=None, fresh=False, quick=False, fresh_t=None):
    cam = ps.Cam(horizon=HOR, vfov=84.0)
    yh = int(round(cam.yh))
    # ------------------------------------------------------------------ sky layer
    pl = sky_plate(fresh)
    mw, star = pl[0], pl[1]
    sky = ps.sky_gradient(cam, zenith=(0.0030, 0.0055, 0.0135), horizon=(0.0070, 0.0140, 0.0170)) * BASE
    rows = np.arange(H, dtype=F32)[:, None]
    ext = np.clip(1.0 - 0.94 * np.exp(-np.clip(yh - rows, 0, None) / (0.17 * H)), 0.06, 1.0)
    red = np.stack([ext ** 0.6, ext, ext ** 1.5], -1)
    sky = sky + (mw * red * 0.62 + star * ext[..., None] ** 0.6) * BASE * 0.80
    br = ps.stars(65, n=2500, ymax=yh, slope=1.4, fmin=0.004, fmax=2.0,
                  bright=[(0.84, 0.075, 2.4), (0.10, 0.20, 1.5), (0.60, 0.04, 1.3), (0.93, 0.36, 1.0)]) * BASE
    sky = sky + br
    if not quick:
        A = aurora(cam, fresh)
        col_main = dict(g=np.array([0.10, 0.98, 0.42], F32), r=np.array([0.95, 0.16, 0.50], F32),
                        p=np.array([1.00, 0.26, 0.58], F32), v=np.array([0.5, 0.3, 1.0], F32))
        col_far = dict(g=np.array([0.12, 0.95, 0.52], F32), r=np.array([0.95, 0.15, 0.45], F32),
                       p=np.array([1.00, 0.25, 0.55], F32), v=np.array([0.5, 0.3, 1.0], F32))
        au = B.colorize2(A[0], col_main, soft=(1.3, 1.7), glow=(26, 0.26), crown_soft=(14, 40), pink_soft=(7, 5)) + B.colorize2(A[1], col_far, soft=(1.6, 2.4), glow=(30, 0.3), crown_soft=(14, 40))
        au = au * 1.7
        if os.environ.get('DBG')=='1': au = au*0
        if os.environ.get('DBG')=='2': sky = sky*0
        att = 1.0 / (1.0 + 2.0 * ps.luma(au)[..., None])
        # stars and Milky Way dim behind bright aurora
        skyonly = (sky - 0.0) * (0.35 + 0.65 * att)
        skyonly = skyonly + au
        # airglow lit by the aurora near the horizon
        e = cam.elev_rows()
        skyonly = skyonly + (np.exp(-np.clip(e, 0, None) / 0.16)[:, None, None] * np.array([0.004, 0.014, 0.010], F32)) * BASE
        sky_lum = float(0.05 + 0.5 * ps.luma(au[: yh - 40]).mean() * 6)
        aur_col = np.array([0.55, 1.0, 0.78], F32)
    else:
        skyonly = sky
        sky_lum = 0.08
        aur_col = np.array([0.55, 1.0, 0.78], F32)
    sky_lum = min(max(sky_lum, 0.06), 0.22) * BASE * 1.1
    print('sky_lum', sky_lum, flush=True)

    # ------------------------------------------------------------------ terrain (real pass + mirror pass)
    ft = fresh if fresh_t is None else fresh_t
    hk = heightfield(ft)
    dm = land_distance(hk, ft)
    mask, dist, at = view_terrain(cam, hk, +1)
    h_at = at[5]
    is_land = mask & (h_at > 0.0008)
    rock = shade_rock(cam, is_land, dist, at, sky_lum, aur_col)
    # aerial haze: far headlands melt into the sea mist
    dkm = np.maximum(dist, 0.03)
    haze = (1.0 - np.exp(-np.clip(dkm - 0.25, 0, None) / 6.5))[..., None]
    zc_col = np.array([0.0095, 0.0210, 0.0190], F32) * BASE
    horizon_c = skyonly[yh - 6: yh + 1].mean((0, 1))
    hz_col = 0.14 * horizon_c + 0.30 * zc_col
    haze = np.minimum(haze, 0.72)
    rock = rock * (1 - haze) + hz_col * haze
    # rock silhouettes catch a thin rim of aurora light on their upper edges
    m_land = ps.blur(is_land.astype(F32), 0.7)
    lin = skyonly * (1 - m_land[..., None]) + rock * m_land[..., None]
    # sea-spray mist at the cliff foot (a low band that thickens toward the base)
    mist_h = np.exp(-np.clip(h_at, 0, None) / 0.006) * is_land
    lin = lin + (ps.blur(mist_h, 6.0) * (dkm < 3.0))[..., None] * np.array([0.05, 0.10, 0.09], F32) * 0.20

    # ------------------------------------------------------------------ sea
    Xg, Yg, okg = B.ground_rays(cam, CAMH)
    sea = (~is_land) & (np.arange(H)[:, None] >= yh - 1)
    # mirror image: sky mirrored about the horizon + terrain from the mirror pass
    mir = np.zeros_like(lin)
    src_rows = np.clip(2 * yh - np.arange(H), 0, H - 1)
    mir[:] = skyonly[src_rows]
    # cliffs and stacks reflect about their own foot line (column-wise mirror of every land run)
    cl = lin * m_land[..., None]
    for x in range(W):
        col = np.flatnonzero(is_land[:, x])
        if col.size == 0:
            continue
        br = np.flatnonzero(np.diff(col) > 1)
        starts = np.concatenate([[col[0]], col[br + 1]])
        ends = np.concatenate([col[br], [col[-1]]])
        for s_, e_ in sorted(zip(starts, ends), key=lambda t: t[1]):
            Ln = int(min(e_ - s_ + 1, H - e_ - 1))
            if Ln <= 2 or e_ < yh - 80:
                continue
            ys = e_ + 1 + np.arange(Ln)
            src = e_ - np.arange(Ln)
            wgt = np.clip(Ln - np.arange(Ln), 0, 8) / 8.0
            mir[ys, x] = mir[ys, x] * (1 - wgt[:, None]) + cl[src, x] * wgt[:, None]
    Ysafe = np.where(okg, Yg, 1.0)
    z = swell(Xg, Ysafe)
    eps = 0.0015
    zY = (swell(Xg, Ysafe + eps) - z) / eps
    zX = (swell(Xg + eps, Ysafe) - z) / eps
    # reflection lookups are displaced by the local wave slope (a tilted facet shows a different piece of sky)
    yy_, xx_ = np.mgrid[0:H, 0:W].astype(F32)
    kk = sm(0.0, 1.0, (yy_ - yh) / (H - yh))
    dy = np.clip(F32(cam.F) * 2.0 * zY * 0.20, -70, 70) * (0.25 + 0.75 * kk)
    dx = np.clip(F32(cam.F) * 2.0 * zX * 0.10, -22, 22) * (0.25 + 0.75 * kk)
    sy = np.clip(yy_ - dy, 0, H - 1)
    sx = np.clip(xx_ - dx, 0, W - 1)
    mir_w = np.stack([ndi.map_coordinates(mir[..., c], [sy, sx], order=1, mode='nearest') for c in range(3)], -1)
    mir = np.where((np.arange(H)[:, None, None] >= yh), mir_w, mir)
    wat = B.water_mirror(mir, yh, fade=(0.50, 0.050), tint=(0.80, 0.98, 1.0), seed=651, smear=(1.5, 5, 14, 34), streaks=0.65,
                         ripple=5.0, kpow=0.62)
    glint = np.clip(1.0 + 3.0 * zY * (0.4 + 0.6 * sm(0, 0.8, Yg)), 0.40, 2.2)
    wmod = 1.0 + (glint - 1.0) * (0.75 * (1 - sm(0.6, 5.0, Yg)) + 0.3)
    wat = wat * wmod[..., None]
    # dark glossy water body between the mirror streaks: deep teal-blue sea colour lit by the sky
    sea_col = np.array([0.0030, 0.0075, 0.0095], F32) * BASE
    wat = wat + sea_col * (0.5 + 0.5 * kk[..., None])
    # ---- foam (only where the surf actually breaks: at the feet of cliffs and stacks)
    ix = np.clip(((Xg - X0) / KPP), 0, N - 1).astype(np.float64)
    iy = np.clip(((Yg - D0) / KPP), 0, N - 1).astype(np.float64)
    ud = ndi.map_coordinates(dm[0], [iy, ix], order=1, mode='nearest')
    inside = (Xg > X0 + 0.02) & (Xg < X0 + N * KPP - 0.02) & (Yg < D0 + N * KPP - 0.1)
    fpp = np.maximum(Yg / cam.F, 1e-6)
    tf = B.tile(41, 1024, beta=1.5, lmin=2.2, lmax=80)
    tf2 = B.tile(42, 1024, beta=1.9, lmin=2.5, lmax=200)
    lacy = np.clip(0.55 + 0.45 * B.sample(tf, Xg, Yg, 0.060, fpp) + 0.40 * B.sample(tf2, Xg * 0.7 + Yg * 0.3, Yg * 0.7 - Xg * 0.3, 0.30, fpp), 0, 1.6)
    ph = ud / 0.020 + 0.20 * B.sample(tf2, Xg, Yg, 0.9, fpp * 0.2) + 0.10 * z / 0.0004
    lines = np.clip(np.sin(ph * 2 * math.pi) * 0.5 + 0.5, 0, 1) ** 8.0
    wash = np.exp(-ud / 0.0035)
    surf = np.exp(-ud / 0.030) * lines
    foam = (1.0 * wash + 0.75 * surf) * lacy * inside * sm(0.0, 0.006, ud + 0.002) * (1 - sm(0.04, 0.10, ud))
    foam = np.clip(foam, 0, 1.3) * (1.0 - 0.45 * sm(0.5, 4.0, Yg))
    foam_col = np.array([0.50, 0.82, 0.74], F32)
    wat = wat + foam[..., None] * foam_col * 0.13 * (0.4 + 0.6 * sky_lum / 0.2) + ps.blur(foam, 4.0)[..., None] * foam_col * 0.05
    sea3 = np.where(np.arange(H)[:, None, None] >= yh, 1.0 - m_land[..., None], 0.0)
    wat = wat * (1.0 - 0.82 * sm(0.62, 0.95, (np.arange(H, dtype=F32) / H))[:, None, None])
    lin = lin * (1 - sea3) + wat * sea3
    # rock foreground keeps its own surf glow where it meets the sea
    out = out or os.path.join(ps.OUT, sid + '.png')
    ps.finish(lin, out, exposure=0.86, white_mix=0.50, sat=1.05, vignette=0.24, grain=0.011, seed=65, band=(0.45, 0.65, 0.26))
    print('wrote', out, flush=True)
    return out


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    render(SID, args[0] if args else None, '--fresh' in sys.argv, '--quick' in sys.argv, fresh_t=('--ft' in sys.argv) or None)
