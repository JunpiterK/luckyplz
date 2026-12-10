# -*- coding: utf-8 -*-
"""s085 LUNAR ECLIPSE - total eclipse: copper-red Moon, bright turquoise limb on the side nearest the umbra's edge.

The Moon is the textured near-side disc lit by sunlight refracted through Earth's atmosphere: brightness and colour
depend on the distance from the centre of the umbra (deep red-brown at the core -> copper -> orange -> pale yellow
near the shadow edge, plus a thin turquoise fringe from ozone-filtered light). With the Moon dim, a dense star field
and the Milky Way appear around it.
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
SID = 's085'
W, H = ps.W, ps.H
sm = ps.smoothstep
MX, MY, MR = 0.50 * W, 0.305 * H, 0.172 * W
YH = int(0.775 * H)


def plate(fresh):
    def build():
        img, T, dens = milkyway2(W, H, seed=86, core=(0.06, 0.64), theta=-62.0, strength=0.70, width=0.10, bend=0.04,
                                 rift=1.0, hii=1.0, split=0.5)
        x, y, fl, col = stars_from_density(dens, 4_200_000, 87, slope=2.1, fmin=0.03, fmax=3.0)
        st = sk.render_stars(H, W, x, y, fl.astype(F32), col, psf=1.0, bright_thresh=2.5, spikes=False, scale=W / 600.0)
        return np.stack([np.moveaxis(img, 0, -1), np.moveaxis(st, 0, -1)]).astype(F32)
    return B.cached('s085_plate_b', fresh, build)


def eclipsed_moon(R, seed=85):
    alb, alpha, (px, py) = B.moon_disc(R, tilt_deg=-28.0, seed=seed)
    # soften the maria contrast a little and add a bright-ray / fine mottling variation; eclipsed Moon is smooth
    alb = 0.35 + 0.65 * alb / np.maximum(alb.max(), 1e-3) * 1.15
    # umbra geometry in units of the lunar radius: shadow centre offset to the lower left; umbra radius 2.35 R
    sx, sy = -0.86, -0.90
    ru = 2.22
    rho = np.hypot(px - sx, py - sy) / ru
    rho = np.clip(rho, 0, 1.2)
    # brightness (refracted sunlight) rises steeply toward the shadow edge
    Bt = 0.0060 + 0.56 * np.clip(rho, 0, 1.05) ** 5.0
    # colour ramp
    stops = [(0.00, (0.46, 0.055, 0.035)), (0.50, (0.78, 0.115, 0.050)), (0.74, (0.96, 0.23, 0.080)),
             (0.88, (1.00, 0.45, 0.17)), (0.95, (1.00, 0.72, 0.46)), (1.04, (1.00, 0.90, 0.78))]
    rs = np.array([s_[0] for s_ in stops])
    col = np.stack([np.interp(rho, rs, [s_[1][c] for s_ in stops]) for c in range(3)], -1).astype(F32)
    r = np.hypot(px, py)
    # turquoise fringe: ozone-filtered blue light on the limb that faces the shadow edge
    fr = sm(0.925, 0.995, r) * sm(0.80, 0.96, rho)
    turq = np.array([0.20, 0.80, 0.95], F32)
    img = (alb * Bt)[..., None] * col
    img = img * (1 - 0.70 * fr[..., None]) + (fr * (0.10 + 0.9 * Bt) * 1.0)[..., None] * turq
    # the whole limb is slightly darker/redder than the middle
    img = img * (1.0 - 0.08 * r[..., None] ** 4)
    return img.astype(F32), alpha


def render(sid=SID, out=None, fresh=False):
    pl = plate(fresh)
    mw, star = pl[0], pl[1]
    rows = np.arange(H, dtype=F32)[:, None]
    # night sky: deep blue-black, slight lift near the horizon (airglow, distant light)
    t = np.clip((YH - rows) / YH, 0, 1) ** 1.6
    zen = np.array([0.0018, 0.0034, 0.0100], F32)
    hor = np.array([0.0080, 0.0120, 0.0160], F32)
    sky = hor * (1 - t[..., None]) + zen * t[..., None]
    sky = np.broadcast_to(sky, (H, W, 3)).copy()
    ag = np.exp(-np.clip(YH - rows, 0, None) / (0.06 * H))
    sky = sky + ag[..., None] * np.array([0.006, 0.016, 0.010], F32) * 1.0
    ext = np.clip(1.0 - 0.75 * np.exp(-np.clip(YH - rows, 0, None) / (0.10 * H)), 0.15, 1.0)
    mwc = mw / (1.0 + 5.0 * ps.luma(mw)[..., None])
    lin = (sky + mwc * 1.7 * np.stack([ext ** 0.6, ext, ext ** 1.4], -1) + star * 0.55 * ext[..., None] ** 0.6) * 2.0
    br = ps.stars(85, n=9000, ymax=YH, slope=1.35, fmin=0.004, fmax=2.2,
                  bright=[(0.18, 0.09, 2.2), (0.84, 0.19, 1.6), (0.30, 0.50, 1.3), (0.70, 0.47, 1.0), (0.10, 0.34, 0.9)]) * 2.0
    lin = lin + br

    # ---- the Moon
    img, alpha = eclipsed_moon(MR)
    S = img.shape[0]
    (ya, yb, xa, xb), (ca, cb, da, db) = B.paste(lin, img, MX, MY)
    disc = np.zeros((H, W), F32)
    disc[ya:yb, xa:xb] = alpha[ca:cb, da:db]
    # faint scattered copper halo and a larger dim glow (dust in the air)
    halo = 0.020 * ps.blur(disc, 30) + 0.011 * ps.blur(disc, 110) + 0.005 * ps.blur(disc, 320)
    lin = lin + halo[..., None] * np.array([1.0, 0.42, 0.20], F32) * 1.5
    reg = lin[ya:yb, xa:xb]
    a3 = alpha[ca:cb, da:db][..., None]
    lin[ya:yb, xa:xb] = reg * (1 - a3) + img[ca:cb, da:db] * 2.0 * a3
    # stars stay visible right up to the limb

    # ---- horizon: low hills and a sliver of woodland, faintly lit
    base_c = lin[YH - 6: YH - 1].mean((0, 1))
    xs = np.arange(W)

    def ridge(seed, base, amp, lam, rough):
        big = ps.fnoise1(W, seed, beta=2.5, lmin=lam * 0.6, lmax=lam * 3.0)
        mid = ps.fnoise1(W, seed + 1, beta=2.1, lmin=lam * 0.14, lmax=lam * 0.9)
        fine = ps.fnoise1(W, seed + 2, beta=1.8, lmin=14, lmax=lam * 0.2)
        return base - amp * (big + rough * mid + rough * 0.10 * fine)
    for (sd, base, amp, lam, rough, hz) in ((860, YH - 4, 46, 520, 0.5, 0.60), (862, YH + 22, 52, 560, 0.55, 0.32),
                                            (864, YH + 80, 24, 650, 0.55, 0.0)):
        prof = B.rridge(W, sd, base, amp, lam) if hz > 0 else ridge(sd, base, amp, lam, rough)
        cov = sm(-0.6, 1.0, rows - prof[None, :])
        dep = np.clip((rows - prof[None, :]) / (50.0 + 110.0 * hz), 0, 1)
        gcol = np.array([0.0016, 0.0024, 0.0034], F32) * 2.0 * (1 - hz) + base_c * 0.34 * hz
        shade = gcol[None, None, :] * np.ones((H, W, 1), F32) + (base_c * 0.16 * hz)[None, None, :] * (dep[..., None] ** 0.8)
        lin = lin * (1 - cov[..., None]) + shade * cov[..., None]
        if sd == 862:
            rngf = np.random.default_rng(861)
            fm = B.forest_mask(rngf, 240, 40, 120, prof + 6.0, (0.17, 0.23), (8, 13),
                               clump=ps.fnoise1(W, 865, beta=2.0, lmin=100, lmax=700) + 0.15)
            fm = ndi.gaussian_filter(fm, 0.6) * (1 - sm(0.62, 0.9, xs / W))[None, :]
            lin = lin * (1 - fm[..., None]) + (np.array([0.0012, 0.0018, 0.0028], F32) * 2.0)[None, None, :] * fm[..., None]
    low = sm(YH + 60, YH + 300, rows)
    lin = lin * (1 - 0.7 * low[..., None])
    out = out or os.path.join(ps.OUT, sid + '.png')
    ps.finish(lin, out, exposure=1.0, white_mix=0.45, sat=1.10, vignette=0.26, grain=0.011, seed=85, band=(0.45, 0.65, 0.26))
    print('wrote', out, flush=True)
    return out


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    render(SID, args[0] if args else None, '--fresh' in sys.argv)
