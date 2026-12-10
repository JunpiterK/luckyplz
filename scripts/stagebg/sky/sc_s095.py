# -*- coding: utf-8 -*-
"""s095 MOON HALO - a bright Moon inside a 22-degree ice-crystal halo with moon dogs, over a moonlit snow plain and
spruce forest (second pass: rebuilt).

Geometry: a real pitched pinhole camera (vfov 95) looks at the sky; each pixel gets a true world direction, and the
angle to the Moon is exact, so the 22 degree ring is a circle on the sky (a mild oval only at the frame edge, as in
a real wide photograph).  The ring has a sharp red inner edge, a soft white-to-blue outer side, patchy brightness
from the cirrostratus that makes it, fine azimuthal structure, moon dogs with horizontal tails, a faint tangent
arc.  Ground: perspective snow with drift shading (light = Moon) and sparkle; spruces drawn tier by tier.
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

F32 = np.float32
SID = 's095'
W, H = ps.W, ps.H
sm = ps.smoothstep
HOR = 0.735
MEL, MAZ = 49.0, -3.0
CAMH = 0.0017


def draw_spruce(dr, x, base, h, hw, nt, rng):
    """one spruce as a polygon: slender leader, tiers of drooping boughs with notches between them, short trunk"""
    dh = h / nt
    lean = rng.normal(0, 0.01) * h

    def side(sg):
        pts = []
        for k in range(nt):
            yt = base - h + (k + 1) * dh * (0.92 + 0.16 * rng.uniform())
            wk = hw * ((k + 1) / nt) ** 0.85 * rng.uniform(0.78, 1.12)
            xl = x + lean * (1 - (k + 1) / nt) * 0.0
            pts.append((xl + sg * wk, min(yt + dh * 0.28, base)))
            pts.append((xl + sg * wk * rng.uniform(0.30, 0.46), yt - dh * rng.uniform(0.05, 0.22)))
        return pts
    right = side(1)
    left = side(-1)
    top = (x + lean, base - h)
    tw = max(1.2, hw * 0.07)
    poly = [top] + right + [(x + tw, base), (x - tw, base)] + left[::-1]
    dr.polygon(poly, fill=255)


def forest_mask(rng, n, hmin, hmax, base_arr, hw_ratio, tiers, xs=None, clump=None):
    from PIL import Image, ImageDraw
    im = Image.new('L', (W, H), 0)
    dr = ImageDraw.Draw(im)
    order = []
    for i in range(n):
        x = rng.uniform(-30, W + 30) if xs is None else xs[i]
        if clump is not None and clump[int(np.clip(x, 0, W - 1))] < 0:
            continue
        h = rng.uniform(hmin, hmax)
        order.append((x, h, rng.uniform(*hw_ratio), int(rng.integers(*tiers))))
    for (x, h, r, nt) in order:
        base = float(base_arr[int(np.clip(x, 0, W - 1))]) + rng.uniform(-2, 5)
        draw_spruce(dr, x, base, h, h * r, nt, rng)
    return np.asarray(im, F32) / 255.0


def render(sid=SID, out=None, fresh=False):
    cam = ps.Cam(horizon=HOR, vfov=95.0)
    yh = int(round(cam.yh))
    F = float(cam.F)
    yy, xx = np.mgrid[0:H, 0:W].astype(F32)
    xc = (xx - W / 2) / F
    yc = (H / 2 - yy) / F
    dY = cam.cp - yc * cam.sp
    dZ = cam.sp + yc * cam.cp
    nrm = np.sqrt(xc * xc + dY * dY + dZ * dZ)
    d = np.stack([xc / nrm, dY / nrm, dZ / nrm], -1).astype(F32)
    e, a = math.radians(MEL), math.radians(MAZ)
    m = np.array([math.cos(e) * math.sin(a), math.cos(e) * math.cos(a), math.sin(e)], F32)
    cth = np.clip((d * m).sum(-1), -1, 1)
    theta = np.degrees(np.arccos(cth)).astype(F32)
    el = np.degrees(np.arcsin(np.clip(d[..., 2], -1, 1))).astype(F32)
    # position angle around the Moon (0 = straight up on the sky, + toward the right)
    up_ref = np.array([0, 0, 1], F32)
    ux = up_ref - m * m[2]
    ux /= np.linalg.norm(ux)
    rx = np.cross(m, ux)
    ptan = d - cth[..., None] * m
    pu = (ptan * ux).sum(-1)
    pr = (ptan * rx).sum(-1)
    phi = np.arctan2(pr, pu)                                     # radians
    # ---- sky: cold deep blue, slightly brighter at the horizon; moonlight scattering
    zen = np.array([0.0032, 0.0070, 0.0190], F32)
    hor = np.array([0.0105, 0.0185, 0.0380], F32)
    t = np.clip(el / 75.0, 0, 1)[..., None] ** 0.8
    sky = hor * (1 - t) + zen * t
    sky = sky + (0.026 / (1.0 + (theta / 7.0) ** 1.5))[..., None] * np.array([0.52, 0.72, 1.0], F32)
    sky = sky + (0.0060 / (1.0 + (theta / 38.0) ** 2) + 0.0050 * sm(21.0, 24.0, theta) * np.exp(-np.clip(theta - 22.0, 0, None) / 9.0))[..., None] * np.array([0.55, 0.75, 1.0], F32)
    lin = sky.astype(F32) * 1.55

    # ---- cirrostratus veil in angle space (this is what makes the halo patchy and soft)
    az = np.degrees(np.arctan2(d[..., 0], d[..., 1])).astype(F32)
    vA = ps.fnoise2((H, W), 951, beta=2.6, lmin=40, lmax=900, aniso=(1.0, 1.3))
    vB = ps.fnoise2((H, W), 952, beta=2.2, lmin=14, lmax=160, aniso=(1.0, 1.4))
    veil = np.clip(1.0 + 0.30 * vA + 0.08 * vB, 0.45, 1.6)
    cirr = np.clip(0.8 + 0.35 * ps.fnoise2((H, W), 953, beta=3.0, lmin=60, lmax=500, aniso=(1.0, 1.5)), 0.3, 1.4)
    lin = lin + (0.012 * cirr * np.exp(-theta / 34.0) * sm(-2, 14, el))[..., None] * np.array([0.60, 0.76, 1.0], F32) * 2.2

    # ---- stars, suppressed by the moonlit haze
    st = ps.stars(95, n=3000, ymax=yh, slope=1.5, fmin=0.003, fmax=1.8)
    lin = lin + st * (sm(6, 55, theta) * sm(-1, 10, el) * (1.0 - 0.45 * np.clip(veil - 0.8, 0, 1)))[..., None] * 1.1

    # ---- 22 degree halo: sharp red inner edge, soft pale outer side, patchy brightness, fine azimuth structure
    r_in = 21.95 + 0.07 * ps.fnoise2((H, W), 954, beta=2.4, lmin=60, lmax=900)
    u = (theta - r_in)
    prof_in = sm(-0.95, 0.12, u)                                   # rises sharply to the inner edge
    prof_out = np.exp(-np.clip(u, 0, None) / 1.15) * 0.74 + np.exp(-np.clip(u, 0, None) / 3.6) * 0.30
    h22 = prof_in * np.where(u < 0, 1.0, prof_out)
    ang1 = ps.fnoise1(2048, 955, beta=1.8, lmin=30, lmax=520)
    ang2 = ps.fnoise1(2048, 956, beta=1.6, lmin=10, lmax=90)
    ia = ((phi + math.pi) / (2 * math.pi) * 2047).astype(np.int32)
    azmod = np.clip(0.72 + 0.34 * ang1[ia] + 0.12 * ang2[ia], 0.2, 1.6)
    side = 0.80 + 0.20 * np.abs(np.sin(phi))
    h22 = h22 * azmod * side * np.clip(0.45 + 0.7 * veil, 0.2, 1.8)
    uu = np.clip(u / 3.2, 0, 1)
    c0 = np.array([1.00, 0.28, 0.12], F32)
    c1 = np.array([1.00, 0.80, 0.46], F32)
    c2 = np.array([0.92, 0.96, 0.98], F32)
    c3 = np.array([0.45, 0.66, 1.00], F32)

    def ramp(x):
        xs = np.array([0.0, 0.10, 0.32, 0.9], F32)
        return np.stack([np.interp(x, xs, np.array([c0[k], c1[k], c2[k], c3[k]], F32)) for k in range(3)], -1)
    col = ramp(uu)
    col = np.where((u < 0)[..., None], c0 * 0.9 + 0.1, col)
    lin = lin + (h22 * 0.11)[..., None] * col
    # ---- faint 46 degree ring (only the corners of the frame reach it)
    h46 = np.exp(-((theta - 46.0) / 1.2) ** 2) * 0.40 + np.exp(-((theta - 46.0) / 5.0) ** 2) * 0.08
    lin = lin + (h46 * 0.030 * np.clip(veil, 0.3, 1.5))[..., None] * np.array([0.8, 0.9, 1.0], F32)

    # ---- moon dogs: plate crystals, a little outside the ring at the Moon's height, with horizontal tails
    # work in local sky coordinates relative to the Moon: dx along the horizon, dy vertical
    dxs = ((az - MAZ) * math.cos(math.radians(MEL))).astype(F32)       # angular offset along the circle of latitude
    dys = (el - MEL).astype(F32)
    for sgn in (-1.0, 1.0):
        cx = sgn * 22.6 / 1.0 * 0.99
        # position of the dog in (dx, dy) near the Moon (offset 22.1 deg on the sky -> in az at that latitude)
        rad = np.hypot(dxs - sgn * 22.4, dys * 1.0)
        core = np.exp(-(((dxs - sgn * 22.5) / 0.85) ** 2 + (dys / 1.7) ** 2))
        tail = np.exp(-np.clip(sgn * dxs - 22.5, 0, None) / 4.2) * np.exp(-(dys / 1.0) ** 2) * sm(21.0, 22.8, sgn * dxs) * (1 - sm(0, 1, 0))
        halo = np.exp(-(rad / 3.2) ** 2) * 0.35
        dcol = np.stack([np.clip(1.0 - 0.5 * sm(22.0, 27.0, sgn * dxs), 0, 1) * 1.0 + 0.0 * dxs,
                         0.70 + 0.22 * sm(21.5, 24.0, sgn * dxs), 0.55 + 0.45 * sm(21.5, 27.0, sgn * dxs)], -1)
        inten = (0.95 * core + 0.40 * tail + halo) * np.clip(0.55 + 0.6 * veil, 0.3, 1.5)
        lin = lin + (inten * 0.20)[..., None] * dcol * np.array([1.0, 0.97, 0.93], F32)
    # ---- upper tangent / circumscribed arc: a faint wide arc hugging the top of the ring
    rarc = 22.0 + 5.0 * np.sin(np.clip(np.abs(phi), 0, 1.35)) ** 2
    arc = np.exp(-((theta - rarc - 1.0) / 0.9) ** 2) * np.exp(-(phi / 0.95) ** 2) * (np.cos(phi) > 0)
    lin = lin + (arc * 0.05 * np.clip(veil, 0.4, 1.4))[..., None] * np.array([1.0, 0.82, 0.70], F32)
    # ---- parhelic-style white horizontal arc through the Moon is not drawn (would need a cleaner sky)

    # ---- the Moon, over-exposed: small disc, strong glare
    px, py, _ = cam.project(np.array([m[0]]), np.array([m[1]]), np.array([m[2]]))
    mx, my = float(px[0]), float(py[0])
    R = 15.0
    alb, alpha, _ = B.moon_disc(R, tilt_deg=18.0, seed=95, rays=True)
    img = (alb * 7.0)[..., None] * np.array([1.0, 0.97, 0.90], F32)
    r = np.hypot(xx - mx, yy - my)
    glare = (3.4 / (1 + (r / 17.0) ** 2) ** 1.25 + 0.42 / (1 + (r / 70.0) ** 2) ** 1.4 + 0.075 / (1 + (r / 300.0) ** 2) ** 1.2)
    lin = lin + glare[..., None] * np.array([0.62, 0.74, 1.0], F32) * 0.55
    (ya, yb, xa, xb), (ca, cb, da, db) = B.paste(lin, img, mx, my)
    a3 = alpha[ca:cb, da:db][..., None]
    lin[ya:yb, xa:xb] = lin[ya:yb, xa:xb] * (1 - a3) + img[ca:cb, da:db] * a3

    # ---- diamond dust: sparse glints that follow the ring
    rng = np.random.default_rng(951)
    n = 4200
    gx = rng.uniform(0, W, n)
    gy = rng.uniform(0, yh - 10, n)
    gi = np.clip(gy.astype(int), 0, H - 1)
    gj = np.clip(gx.astype(int), 0, W - 1)
    wgt = np.exp(-theta[gi, gj] / 26.0) * (0.25 + 0.75 * (h22[gi, gj] > 0.15)) * rng.uniform(0.2, 1.0, n)
    keep = rng.uniform(0, 1, n) < np.clip(wgt * 1.4, 0, 1)
    dust = np.zeros((H, W), F32)
    np.add.at(dust, (gi[keep], gj[keep]), (rng.uniform(0.25, 1.0, keep.sum()) * wgt[keep]).astype(F32))
    dust = ps.blur(dust, 1.0) * 10.0
    lin = lin + dust[..., None] * np.array([0.85, 0.92, 1.0], F32) * 0.45

    # ---- ground: snow plain lit by the Moon, drifts from a height field, sparkle
    Xg, Yg, okg = B.ground_rays(cam, CAMH)
    Ys = np.where(okg, Yg, 1.0)
    fp = np.maximum(Ys / cam.F, 1e-6)
    ta = B.tile(951, 1024, beta=2.6, lmin=3, lmax=380)
    tb = B.tile(952, 1024, beta=1.8, lmin=2.5, lmax=120)
    # height (km): drifts ~25 m wavelength 1 m high, rippled crust, fine wind texture
    def hfun(X, Y):
        return (0.0010 * B.sample(ta, X, Y, 0.16, fp * 0.5) + 0.00018 * B.sample(tb, X * 0.8 + Y * 0.2, Y, 0.07, fp)
                + 0.0016 * B.sample(ta, X, Y, 0.6, fp * 0.2))
    eps = 0.0004
    h_ = hfun(Xg, Ys)
    h_x = (hfun(Xg + eps, Ys) - h_) / eps
    h_y = (hfun(Xg, Ys + eps) - h_) / eps
    nz_ = 1.0 / np.sqrt(1 + h_x ** 2 + h_y ** 2)
    nx_, ny_ = -h_x * nz_, -h_y * nz_
    lam = np.clip(nx_ * m[0] + ny_ * m[1] + nz_ * m[2], 0, 1)
    lamflat = float(m[2])
    shade = 0.95 + 0.45 * (lam - lamflat) / lamflat
    shade = np.clip(shade, 0.25, 1.4)
    # distance: nearer snow is brighter in detail but the game needs a dark foreground; far snow gets bluer haze
    grow = np.clip((yy - yh) / (H - yh), 0, 1)
    base_lum = 0.15 * np.exp(-grow * 6.0) + 0.0040
    spark_rng = ps.fnoise2((H, W), 957, beta=0.0, lmin=1.2, lmax=3.0) if False else None
    rr = np.random.default_rng(958)
    sp = (rr.uniform(0, 1, (H, W)) > 0.9992).astype(F32) * rr.uniform(0.3, 1.0, (H, W)).astype(F32)
    sp = ps.blur(sp, 0.7) * 9.0 * np.exp(-grow * 2.2) * np.clip(1.2 - 4.0 * np.abs(grow - 0.18), 0.2, 1.2)
    cold = np.array([0.52, 0.70, 1.0], F32)
    snow = (base_lum * shade)[..., None] * cold * 2.2 + sp[..., None] * np.array([0.7, 0.85, 1.0], F32) * 0.02
    # far snow takes on the horizon colour (mist); near snow darkens (the stack of blocks lives there)
    hz_c = lin[yh - 20: yh - 4].mean((0, 1))
    far = np.exp(-grow / 0.035)[..., None]
    snow = snow * (1 - 0.45 * far) + (hz_c * 0.55)[None, None, :] * far * 0.45
    snow = snow * (1 - 0.55 * sm(0.30, 1.0, grow))[..., None]

    # snow rises a little above the flat horizon as gentle swells (rows above yh copy the first snow row)
    rise = 5.0 + 26.0 * sm(-0.9, 1.1, ps.fnoise1(W, 962, beta=2.6, lmin=120, lmax=900)) 
    rise = np.clip(rise, 3.0, 40.0).astype(F32)
    snow_row = snow[yh + 2: yh + 3]
    above = (yy >= (yh - rise)[None, :]) & (yy < yh + 2)
    # crest catches the moonlight, falling away into the hollow behind
    cr = np.exp(-np.clip(yy - (yh - rise)[None, :], 0, None) / 10.0)
    snow = np.where(above[..., None], snow_row * (1.0 + 0.35 * cr[..., None]), snow)
    snow_top = (yh - rise).astype(F32)
    # ---- forests: far dense line, mid clumps, a few big spruces at the left and right edges
    rng2 = np.random.default_rng(959)
    cov = np.zeros((H, W), F32)
    lay_cols = []

    lin_sky = np.where((yy < yh)[..., None], lin, snow)

    def put_mask(msk, colour):
        nonlocal lin_sky
        msk = ndi.gaussian_filter(msk, 0.6)
        lin_sky = lin_sky * (1 - msk[..., None]) + colour[None, None, :] * msk[..., None]
    far_col = (lin[yh - 8: yh - 2].mean((0, 1)) * 0.30 + np.array([0.0012, 0.0026, 0.0062], F32) * 2.0)
    far_base = snow_top + 3.0
    # a continuous low band of forest, then individual spires on top of it
    fm = forest_mask(rng2, 620, 28, 88, far_base, (0.17, 0.22), (7, 12))
    band = sm(-0.5, 0.8, yy - (far_base - 24.0 * (0.7 + 0.3 * ps.fnoise1(W, 961, beta=1.5, lmin=3, lmax=40)))[None, :]) * (yy < far_base[None, :] + 6)
    put_mask(np.maximum(fm, band), far_col.astype(F32))
    mid_base = snow_top + 12.0
    clump = ps.fnoise1(W, 960, beta=2.0, lmin=90, lmax=700)
    mm = forest_mask(rng2, 420, 60, 170, mid_base, (0.20, 0.25), (9, 14), clump=clump + 0.35)
    put_mask(mm, np.array([0.0007, 0.0016, 0.0040], F32) * 2.0)
    big_x = [rng2.uniform(-10, 40), rng2.uniform(60, 130), rng2.uniform(150, 215), rng2.uniform(1070, 1130), rng2.uniform(1140, 1215)]
    bm = forest_mask(rng2, 5, 240, 430, np.full(W, yh + 110.0), (0.21, 0.26), (13, 19), xs=big_x)
    put_mask(bm, np.array([0.0004, 0.0010, 0.0026], F32) * 2.0)
    lin = lin_sky
    # snow lit rim along the near spruces' feet: slight dark drift fills under all trees (done via mist band)

    out = out or os.path.join(ps.OUT, sid + '.png')
    ps.finish(lin, out, exposure=1.0, white_mix=0.50, sat=1.05, vignette=0.26, grain=0.010, seed=95, band=(0.45, 0.65, 0.40))
    print('wrote', out, flush=True)
    return out


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    render(SID, args[0] if args else None, '--fresh' in sys.argv)
