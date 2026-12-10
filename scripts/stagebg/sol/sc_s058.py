# -*- coding: utf-8 -*-
"""s058 PLUTO AND CHARON. Own maps: Pluto with the heart (smooth bright nitrogen-ice left lobe, rough bright right
lobe), tholin-brown provinces, dark Cthulhu band with its 'brass knuckle' spots and an old crater population;
Charon with a red-brown polar cap, smooth Vulcan plains, an equatorial canyon belt and ray craters.
Blender Cycles for both globes, analytic thin blue haze on Pluto's limb."""
import os, sys, math, time
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib_solA as A
import lib
from lib_solA import W, H, S, PI, fbm, sstep, blob, ll_grid

VER = 'v2'
HR = 40.0
SHAPE = (2048, 4096)
OW = 2.95
PL_PIX = (0.37, 0.205)
CH_PIX = (0.76, 0.415)
R_PL, R_CH = 1.0, 0.51
SUN_CAM = (-0.62, 0.30, 0.72)
EXPO = 1.35


def pluto_maps():
    pa, ph = A.tpath('pluto_%s_a.png' % VER), A.tpath('pluto_%s_h.png' % VER)
    if os.path.exists(pa) and os.path.exists(ph):
        return pa, ph
    lat, lon = ll_grid(SHAPE)
    sf = lambda f0, o, sd, g=0.55, low=(1024, 2048): A.sfbm(SHAPE, f0, o, g, sd, low)
    wl = (sf(2.0, 4, 11) - 0.5) * 2
    wm = (sf(2.0, 4, 12) - 0.5) * 2
    wf = (sf(10.0, 4, 13) - 0.5) * 2
    wg = (sf(10.0, 4, 14) - 0.5) * 2
    latw = lat + wl * 5.0 + wf * 2.2
    lonw = lon + (wm * 6.0 + wg * 2.5) / np.maximum(np.cos(np.radians(np.clip(lat, -70, 70))), 0.35)
    B = lambda la, lo, rla, rlo, rot=0.0, soft=0.4: blob(latw, lonw, la, lo, rla, rlo, rot, soft)
    # ---- the heart
    left = B(22, 164, 26, 22, -18, 0.22)
    right = B(26, 208, 20, 18, 22, 0.28)
    tip = B(-2, 188, 20, 11, 0, 0.35) * 0.0 + B(-6, 186, 17, 10, 10, 0.35)
    heart_r = np.maximum(right, tip * 0.85)
    heart = np.maximum(left, heart_r)
    # ---- base terrain (tholin browns), provinces and frost
    p1 = sf(2.4, 6, 21)
    p2 = sf(7.0, 6, 22)
    p3 = sf(20.0, 5, 23, 0.55, (1024, 2048))
    bright = np.array([0.80, 0.70, 0.58], np.float32)
    mid = np.array([0.62, 0.49, 0.38], np.float32)
    red = np.array([0.60, 0.36, 0.25], np.float32)
    dark = np.array([0.16, 0.075, 0.055], np.float32)
    ice = np.array([0.95, 0.91, 0.84], np.float32)
    t = np.clip(0.55 * p1 + 0.45 * p2, 0, 1)
    alb = mid[None, None, :] * (1 - sstep(0.35, 0.7, t)[..., None]) + bright[None, None, :] * sstep(0.35, 0.7, t)[..., None]
    rr_ = sstep(0.45, 0.70, sf(5.0, 5, 24))
    alb = alb * (1 - rr_[..., None] * 0.35) + red[None, None, :] * rr_[..., None] * 0.35
    alb = alb * (0.86 + 0.28 * p3)[..., None]
    # bright methane-frost belt at mid northern latitudes, dark polar caps
    frost = np.exp(-((lat - 44) / 14.0) ** 2) * sstep(0.35, 0.65, sf(4.0, 5, 25))
    alb = alb * (1 - 0.65 * frost[..., None]) + np.array([0.86, 0.80, 0.70], np.float32) * 0.65 * frost[..., None]
    polar = sstep(62, 86, lat)
    alb = alb * (1 - 0.55 * polar[..., None]) + np.array([0.33, 0.17, 0.12], np.float32) * 0.55 * polar[..., None]
    spol = sstep(-60, -86, lat)
    alb = alb * (1 - 0.35 * spol[..., None]) + np.array([0.38, 0.22, 0.16], np.float32) * 0.35 * spol[..., None]
    # Cthulhu Macula: a long dark equatorial band west of the heart, plus four dark 'brass knuckle' spots
    cth = np.maximum(B(-8, 96, 16, 56, 4, 0.45), B(-14, 36, 10, 30, -5, 0.45) * 0.95)
    cth = cth * (0.6 + 0.8 * sstep(0.30, 0.7, sf(12.0, 5, 26)))
    cth = np.clip(cth, 0, 1) * (1 - heart)
    alb = alb * (1 - 0.95 * cth[..., None]) + dark[None, None, :] * 0.95 * cth[..., None]
    for k, lo in enumerate((-70, -40, -12, 18)):
        sp = B(-3, lo, 5.5, 7.0, 0, 0.5) * (0.7 + 0.5 * sf(30.0, 3, 27 + k))
        alb = alb * (1 - 0.8 * np.clip(sp, 0, 1)[..., None]) + dark[None, None, :] * 0.8 * np.clip(sp, 0, 1)[..., None]
    # heart: smooth bright left lobe, rougher bright right lobe, darker ragged margin
    lobeL = np.clip(left - np.maximum(right * 0.7, 0) * 0.0, 0, 1)
    sm = lobeL * (1 - heart_r * 0.6)
    ice_t = ice[None, None, :] * (0.94 + 0.08 * sf(60.0, 3, 28, 0.5, (1024, 2048)))[..., None]
    # slightly yellow-cream edge, whiter core
    edge_ = np.clip(sm * 1.0, 0, 1)
    alb = alb * (1 - sm[..., None]) + ice_t * sm[..., None]
    rough_ice = np.array([0.88, 0.81, 0.72], np.float32)
    rt = np.clip(heart_r, 0, 1)
    alb = alb * (1 - 0.92 * rt[..., None]) + rough_ice[None, None, :] * (0.80 + 0.30 * p3)[..., None] * 0.92 * rt[..., None]
    # convection-cell polygons on the smooth plain: darker thin boundaries (subtle)
    from scipy.spatial import cKDTree
    rs = np.random.default_rng(58)
    pts = np.stack([rs.uniform(-12, 48, 5200), rs.uniform(140, 200, 5200)], 1)
    tree = cKDTree(pts)
    la_ = lat[::2, ::2]; lo_ = lon[::2, ::2]
    m = (np.abs(la_ - 20) < 30) & (np.abs(lo_ - 168) < 36)
    qq = np.stack([la_[m], lo_[m]], 1)
    dd, _ = tree.query(qq, k=2)
    bnd = np.zeros(la_.shape, np.float32)
    bnd[m] = np.exp(-((dd[:, 1] - dd[:, 0]) / 0.22) ** 2)
    bnd = np.asarray(Image.fromarray(bnd, 'F').resize((SHAPE[1], SHAPE[0]), Image.BICUBIC))
    alb = alb * (1 - 0.10 * (bnd * sm)[..., None])
    # ---- relief: old craters concentrated in Cthulhu / west, none on the smooth plain
    def region(la, lo):
        if 5 < la < 40 and 145 < lo < 192:
            return 0.0
        if -25 < la < 20 and 20 < lo < 140:
            return 1.0
        return 0.30
    ck = A.work('pluto_craters_v1.npz')
    if os.path.exists(ck):
        z = np.load(ck); Hh, Am = z['h'], z['a']
    else:
        Hh, Am = A.crater_field(SHAPE, 58, n_ref=7000, r_ref=4.0, rmax=60.0, b=1.9, tr=26.0, region=region, age_pow=0.45,
                                rays=True, bright=0.12, ray_gain=0.25, dep0=0.14, floor_dark=0.06)
        np.savez(ck, h=Hh, a=Am)
    alb = alb * np.exp(Am * (1 - heart))[..., None]
    Hh = Hh * (1 - 0.95 * sm)
    # mountains / bladed ridges along the heart's western margin and across the bright right lobe
    rid = 1 - np.abs(sf(14.0, 6, 29, 0.55) - 0.5) * 2
    mt = np.clip(rid - 0.6, 0, 1) * np.clip(B(18, 146, 24, 8, 0, 0.5) + rt * 0.6, 0, 1)
    Hh += mt * 34.0
    Hh += -3.0 * sm * (sf(40.0, 3, 30, 0.5, (1024, 2048)) - 0.5)
    Hh += A.fine_relief(SHAPE, 31, 0.8) * (1 - sm * 0.9)
    g = fbm(SHAPE, 900, 3, 0.5, 32) - 0.5
    alb = alb * (1 + 0.06 * g[..., None] * np.cos(np.radians(lat))[..., None])
    A.save_rgb(np.clip(alb, 0, 1), 'pluto_%s_a.png' % VER)
    A.save_h16(Hh, 'pluto_%s_h.png' % VER, HR)
    return pa, ph


def charon_maps():
    pa, ph = A.tpath('charon_%s_a.png' % VER), A.tpath('charon_%s_h.png' % VER)
    if os.path.exists(pa) and os.path.exists(ph):
        return pa, ph
    lat, lon = ll_grid(SHAPE)
    sf = lambda f0, o, sd, g=0.55, low=(1024, 2048): A.sfbm(SHAPE, f0, o, g, sd, low)
    p1, p2, p3 = sf(2.5, 6, 41), sf(8.0, 6, 42), sf(24.0, 4, 43)
    gray = np.array([0.55, 0.535, 0.525], np.float32)
    alb = gray[None, None, :] * (0.80 + 0.40 * (0.5 * p1 + 0.5 * p2))[..., None]
    alb = alb * (0.90 + 0.20 * p3)[..., None]
    # Vulcan Planum: smoother, slightly darker plains in the south
    vul = A.blob(lat, lon, -35, 40, 30, 70, 0, 0.5)
    vul = vul * (0.6 + 0.5 * sstep(0.35, 0.65, sf(5.0, 4, 44)))
    alb = alb * (1 - 0.10 * np.clip(vul, 0, 1)[..., None])
    # Mordor Macula: red-brown polar cap with ragged edge (north)
    edge = 58 + (sf(12.0, 5, 45) - 0.5) * 20 + (sf(3.0, 3, 46) - 0.5) * 8
    cap = sstep(edge - 3.5, edge + 3.5, lat)
    cap = cap * (0.80 + 0.35 * p2)
    cc = np.array([0.50, 0.26, 0.18], np.float32)
    alb = alb * (1 - 0.88 * np.clip(cap, 0, 1)[..., None]) + cc[None, None, :] * 0.88 * np.clip(cap, 0, 1)[..., None]
    def region(la, lo):
        return 0.45 if (la < -10 and 0 < lo < 100) else 1.0
    ck = A.work('charon_craters_v1.npz')
    if os.path.exists(ck):
        z = np.load(ck); Hh, Am = z['h'], z['a']
    else:
        Hh, Am = A.crater_field(SHAPE, 66, n_ref=9000, r_ref=3.4, rmax=70.0, b=1.95, tr=22.0, region=region, age_pow=0.6,
                                rays=True, bright=0.22, ray_gain=0.5, dep0=0.14, floor_dark=0.08, ray_frac=0.10)
        np.savez(ck, h=Hh, a=Am)
    alb = alb * np.exp(Am)[..., None]
    # Serenity Chasma: a long trough belt around the equator, with scarps
    belt = np.exp(-((lat - 14 - 6 * np.sin(np.radians(lon * 2.0))) / 2.2) ** 2) * sstep(0.30, 0.55, sf(5.0, 4, 47))
    Hh += -26.0 * belt + 5.0 * np.exp(-((lat - 20) / 3.0) ** 2) * belt
    alb = alb * (1 - 0.18 * belt[..., None])
    # bright ray crater (Organa)
    d = A.gc_deg(lat, lon, 18, -80)
    Hh += -14 * np.clip(1 - (d / 2.4) ** 2, 0, 1) ** 0.8
    alb = alb * (1 + 0.55 * np.exp(-(d / 3.0) ** 2))[..., None]
    Hh += A.fine_relief(SHAPE, 48, 0.9)
    g = fbm(SHAPE, 900, 3, 0.5, 49) - 0.5
    alb = alb * (1 + 0.07 * g[..., None] * np.cos(np.radians(lat))[..., None])
    A.save_rgb(np.clip(alb, 0, 1), 'charon_%s_a.png' % VER)
    A.save_h16(Hh, 'charon_%s_h.png' % VER, HR)
    return pa, ph


def render(sid):
    pa, ph = pluto_maps()
    ca, chh = charon_maps()
    cam = A.ortho_cam(np.array([1.0, 0.0, 0.0]), 0.0, OW, 0.5, 0.5)
    to_sun = A.norm(SUN_CAM[0] * cam.right + SUN_CAM[1] * cam.up - SUN_CAM[2] * cam.fwd)
    pc = A.screen_to_world(cam, PL_PIX[0], PL_PIX[1], 0.0)
    cc = A.screen_to_world(cam, CH_PIX[0], CH_PIX[1], 0.3)
    rotP = A.orient(cam, 176.0, 14.0, 16.0)
    rotC = A.orient(cam, 15.0, -8.0, -22.0)
    cfg = dict(w=W * S, h=H * S, samples=220, denoise=False, adaptive=False, camera=cam.blender_dict(),
               sun=dict(to_sun=to_sun.tolist(), strength=PI * 1.0, angle=0.30),
               objects=[
                   dict(kind='rock', name='pluto', center=pc.tolist(), radius=R_PL, tex=pa, bump=ph,
                        bump_strength=A.bump_strength(SHAPE[1], HR, R_PL, 1.2), bump_dist=1.0, rot=rotP, seg=512, rings=256, rough=0.95, spec=0.04),
                   dict(kind='rock', name='charon', center=cc.tolist(), radius=R_CH, tex=ca, bump=chh,
                        bump_strength=A.bump_strength(SHAPE[1], HR, R_CH, 1.2), bump_dist=1.0, rot=rotC, seg=512, rings=256, rough=0.97, spec=0.03),
               ])
    r = A.run_bl(cfg, sid)
    lin = r[..., :3].copy()
    # thin blue haze on Pluto's limb (several faint layers), sunlit side only
    for height, gain, col in ((0.010, 0.55, (0.42, 0.58, 0.95)), (0.030, 0.10, (0.5, 0.62, 0.9))):
        hz = A.limb_haze(cam, pc, R_PL, to_sun, color=col, height=height, gain_in=0.0, gain_out=gain, wrap=0.05)
        lin = lin + hz * 0.38
    rho, nx, ny, nz, _g = A.disc_geometry(cam, pc, R_PL)
    ld = np.where(rho < 1.0, 0.80 + 0.20 * nz ** 0.5, 1.0).astype(np.float32)
    lin = lin * ld[..., None]
    lin = lib.bloom(lin, thresh=0.40, amount=(0.04, 0.03, 0.02))
    st = A.stars(2058, n=4200, fmin=0.003, fmax=0.14, slope=1.15, n_bright=3)
    guard = A.star_guard(r[..., 3], lin, r=8)
    lin = lin + st * (1 - np.clip(r[..., 3:4], 0, 1)) * guard[..., None] * 2.8
    lin = lin + A.sky_glow((H * S, W * S), 95, 0.014, (0.55, 0.55, 0.8))
    A.finish(lin, sid, exposure=EXPO, vig=0.14, sat=1.05)
