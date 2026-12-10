# -*- coding: utf-8 -*-
"""s024 MARS FROM ORBIT. Own albedo+height maps (power-law craters, wind streaks, Valles Marineris, Tharsis,
spiral-trough polar cap), Blender Cycles sunlight, analytic thin dust haze at the limb, Phobos."""
import os, sys, math
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib_solA as A
from lib_solA import W, H, S, PI, fbm, sstep, blob, ll_grid

SHAPE = (2048, 4096)
HR = 48.0
VER = 'v6'

# view
LON0, LAT0, ROLL = -26.0, 22.0, 10.0
OW = 2.30
CX, CY = 0.50, 0.265
SUN_CAM = (0.52, 0.26, 0.80)        # sun in camera axes (x right, y up, z toward viewer)
EXPO = 1.55


def mars_maps():
    pa, ph = A.tpath('mars_%s_a.png' % VER), A.tpath('mars_%s_h.png' % VER)
    if os.path.exists(pa) and os.path.exists(ph):
        return pa, ph
    import time
    h, w = SHAPE
    lat, lon = ll_grid(SHAPE)
    sf = lambda f0, octs, seed, g=0.55, low=(512, 1024): A.sfbm(SHAPE, f0, octs, g, seed, low)
    # --- domain warp so every albedo boundary is ragged at all scales (spherical noise: no polar pinching)
    wl = (sf(1.4, 5, 11) - 0.5) * 2
    wm = (sf(1.2, 5, 12) - 0.5) * 2
    wf = (sf(9.0, 4, 13, 0.55, (1024, 2048)) - 0.5) * 2
    wg = (sf(9.0, 4, 14, 0.55, (1024, 2048)) - 0.5) * 2
    latw = lat + wl * 7.0 + wf * 2.6
    lonw = lon + (wm * 9.0 + wg * 3.2) / np.maximum(np.cos(np.radians(np.clip(lat, -75, 75))), 0.3)
    B = lambda la, lo, rla, rlo, rot=0.0, soft=0.55: blob(latw, lonw, la, lo, rla, rlo, rot, soft)
    dark = np.zeros(SHAPE, np.float32)
    feats = [  # lat, lon, half-height, half-width (deg), rot, weight
        (8, 69, 15, 7, 15, 1.0), (19, 72, 7, 5, 20, 0.8),            # Syrtis Major
        (-3, -2, 6, 20, 0, 0.7), (-8, 18, 6, 13, 0, 0.8), (-2, 38, 5, 9, 0, 0.6),   # Meridiani / Sabaeus
        (46, -24, 16, 26, 8, 0.75), (30, -45, 9, 14, 0, 0.55),       # Acidalia
        (-26, -48, 13, 20, 0, 0.8), (-12, -52, 6, 10, 0, 0.6),       # Erythraeum / Aurorae
        (-34, -150, 10, 40, 5, 0.85), (-24, 148, 14, 28, 0, 0.85),   # Sirenum / Cimmerium
        (-26, -88, 8, 12, 0, 0.7),                                   # Solis Lacus
        (5, 150, 9, 22, 0, 0.45), (46, 108, 14, 26, 0, 0.5),         # Elysium plain / Utopia
        (-56, 35, 5, 25, 0, 0.45), (58, -60, 8, 40, 0, 0.55), (60, 60, 8, 50, 0, 0.5),
    ]
    for la, lo, rla, rlo, rot, wt in feats:
        dark = np.maximum(dark, B(la, lo, rla, rlo, rot) * wt)
    bright = np.zeros(SHAPE, np.float32)
    for la, lo, rla, rlo in ((-42, 70, 17, 20), (-50, -43, 10, 13), (22, 18, 14, 24), (20, -158, 12, 22), (1, -108, 16, 26),
                             (25, 140, 10, 16), (-62, -10, 7, 30), (5, 110, 6, 10)):
        bright = np.maximum(bright, B(la, lo, rla, rlo, 0, 0.6))
    nrg = sf(5.0, 6, 21, 0.6, (1024, 2048))
    dmask = sstep(0.28, 0.62, dark + (nrg - 0.5) * 1.15 - bright * 0.45)
    dcore = sf(9.0, 5, 22, 0.55, (1024, 2048))
    dmask = dmask * (0.55 + 0.60 * dcore)
    veil = sf(4.0, 5, 23)
    dmask = np.clip(dmask * (1.0 - 0.35 * sstep(0.5, 0.85, veil)), 0, 1)
    sf_ = np.clip(np.cos(np.radians(lat)) * 1.15, 0, 1)             # fades E-W-stretched 2D noise toward the poles

    # --- relief --------------------------------------------------------------------------------------
    def region(la, lo):
        if la > 15:
            return 0.12 + 0.35 * (abs(la) < 25)
        if -8 < la < 28 and -135 < lo < -80:                        # Tharsis: young
            return 0.25
        return 1.0 if la < 0 else 0.65
    t0 = time.time()
    ck = A.work('mars_craters_v1.npz')
    if os.path.exists(ck):
        z = np.load(ck); Hh, Am = z['h'], z['a']
    else:
        Hh, Am = A.crater_field(SHAPE, 4, n_ref=16000, r_ref=3.6, rmax=170.0, b=1.95, tr=24.0, region=region,
                                age_pow=0.55, streak=0.20, streak_dir=-1.0, ray_gain=0.45, bright=0.20, dep0=0.15, floor_dark=0.10)
        np.savez(ck, h=Hh, a=Am)
    print('craters %.0fs' % (time.time() - t0))
    # large basins (Hellas, Argyre, Isidis): shallow bowls with raised rims
    for la, lo, r, dep in ((-42, 70, 15.0, 26.0), (-50, -43, 8.5, 14.0), (13, 88, 7.0, 10.0)):
        d = A.gc_deg(lat, lon, la, lo) / r
        Hh += -dep * np.clip(1 - d * d, 0, 1) ** 0.7 + 5.0 * np.exp(-((d - 1.1) / 0.18) ** 2)
    # Tharsis rise + shield volcanoes + Olympus Mons
    for la, lo, r, ht in ((18.4, -133.8, 3.6, 17.0), (1.0, -113.4, 3.0, 13.0), (9.2, -104.6, 3.0, 13.0),
                          (11.0, -112.5, 3.0, 11.0), (25.0, -100.0, 3.0, 8.0)):
        d = A.gc_deg(lat, lon, la, lo) / r
        Hh += ht * np.exp(-(d / 0.62) ** 2.2)
        Hh -= ht * 0.12 * np.exp(-(d / 0.14) ** 2)                  # caldera
    d = A.gc_deg(lat, lon, 8.0, -105.0) / 26.0
    Hh += 14.0 * np.exp(-(d / 0.85) ** 2)                            # Tharsis bulge
    # Valles Marineris: one long ragged trough, widest in the middle, with side canyons
    t = (lon + 92.0) / 60.0                                          # 0 at Noctis, 1 at Capri/Eos
    cj = (sf(30.0, 3, 31, 0.5, (1024, 2048)) - 0.5)
    cen = -11.5 + 2.6 * np.sin(t * 3.1) + cj * 3.2
    wj = 0.75 + 0.55 * sf(40.0, 3, 32, 0.5, (1024, 2048))
    wid = (0.9 + 3.6 * np.exp(-((t - 0.52) / 0.26) ** 2) + 1.4 * np.exp(-((t - 0.22) / 0.10) ** 2)) * wj
    ends = sstep(0.0, 0.05, t) * (1 - sstep(0.93, 1.03, t))
    dv = np.abs(lat - cen) / np.maximum(wid, 0.2)
    canyon = ends * (1 - sstep(0.62, 1.0, dv))
    for off, a0, a1, wd in ((-2.5, 0.16, 0.46, 1.3), (2.3, 0.28, 0.60, 1.1), (-4.0, 0.5, 0.80, 0.9), (4.0, 0.55, 0.82, 0.8), (-1.2, 0.62, 0.9, 0.7)):
        tt = (t - a0) / (a1 - a0)
        ins = (tt > 0) & (tt < 1)
        sn = np.maximum(np.sin(np.clip(tt, 0, 1) * PI), 0)
        dvv = np.abs(lat - (cen + off * sn)) / (wd * (0.4 + 0.8 * sn) + 0.15)
        canyon = np.maximum(canyon, 0.85 * ins * (1 - sstep(0.55, 1.0, dvv)) * sn ** 0.5)
    chaos = np.exp(-((lon + 33) / 5.5) ** 2 - ((lat + 3) / 4.5) ** 2) * sstep(0.4, 0.6, sf(60.0, 3, 33, 0.5, (1024, 2048)))
    Hh += -38.0 * canyon - 9.0 * chaos
    Hh += A.fine_relief(SHAPE, 41, 0.9) * sf_
    # --- albedo --------------------------------------------------------------------------------------
    brt = np.array([0.84, 0.56, 0.37], np.float32)
    drk = np.array([0.37, 0.28, 0.25], np.float32)
    mid = np.array([0.73, 0.46, 0.30], np.float32)
    ph_ = sf(5.0, 6, 51, 0.55, (1024, 2048))
    reg = sstep(0.30, 0.70, sf(3.0, 4, 52))
    base = brt[None, None, :] * (1 - reg[..., None]) + mid[None, None, :] * reg[..., None]
    base = base * (0.88 + 0.24 * ph_[..., None])
    stk = A.fbm(SHAPE, 220, 3, 0.55, 53, 9.0)
    base = base * (1.0 + 0.05 * (stk[..., None] - 0.5) * sf_[..., None])
    dm = dmask * (0.85 + 0.30 * (stk - 0.5) * sf_ + 0.0)
    alb = base * (1 - dm[..., None]) + drk[None, None, :] * dm[..., None] * (0.82 + 0.4 * (ph_[..., None] - 0.4))
    alb[..., 2] += sstep(0.7, 1.0, dmask) * 0.02
    # Valles: darker, redder walls, with bright dust on the rim
    alb = alb * (1 - 0.46 * canyon[..., None]) + np.array([0.20, 0.12, 0.09], np.float32) * 0.46 * canyon[..., None]
    alb = alb * (1 - 0.5 * np.clip(chaos, 0, 1)[..., None])
    # orographic cloud streamers around the Tharsis volcanoes and morning fog in Valles
    cl = np.zeros(SHAPE, np.float32)
    for la, lo, r in ((18.4, -133.8, 4.6), (1.0, -113.4, 4.2), (9.2, -104.6, 4.2), (11.0, -112.5, 4.0)):
        cl = np.maximum(cl, 1 - sstep(0.25, 1.0, A.gc_deg(lat, lon, la, lo) / r))
    cn = A.fbm(SHAPE, 80, 5, 0.6, 61, 3.0)
    cl = cl * sstep(0.40, 0.75, cn)
    fog = canyon * sstep(0.45, 0.8, A.fbm(SHAPE, 120, 4, 0.55, 62, 2.0)) * 0.30
    cl = np.maximum(cl * 0.8, fog)
    alb = alb * np.exp(Am)[..., None]
    # --- polar caps ----------------------------------------------------------------------------------
    colat = 90 - lat
    edgen = sf(40.0, 3, 71, 0.55, (1024, 2048)) - 0.5
    edge_n = 11.5 + (sf(2.5, 3, 76) - 0.5) * 8.0 + edgen * 4.4
    cap = 1 - sstep(edge_n - 0.6, edge_n + 0.35, colat)
    th = np.radians(lon)
    phs = 5.0 * th + 0.55 * colat * 3.0 + 4.0 * (sf(10.0, 3, 72, 0.5, (1024, 2048)) - 0.5)
    trough = ((1 + np.cos(phs)) * 0.5) ** 14
    ice = np.array([0.90, 0.875, 0.85], np.float32)
    ice_c = ice[None, None, :] * (1 - (0.13 * trough * sstep(1.0, 3.5, colat) + 0.10 * (1 - sf(25.0, 4, 77, 0.55, (1024, 2048))) * 0.6)[..., None])
    ice_c = ice_c * (0.95 + 0.07 * sf(25.0, 3, 73, 0.5, (1024, 2048))[..., None])
    collar = sstep(edge_n, edge_n + 1.0, colat) * (1 - sstep(edge_n + 3.0, edge_n + 8.0, colat)) * sstep(0.30, 0.62, sf(9.0, 5, 74, 0.55, (1024, 2048)))
    alb = alb * (1 - 0.52 * collar[..., None])
    # Chasma Boreale: a dark canyon notch cutting into the cap, plus dusty lanes
    dl_ = ((lon + 28 + 180) % 360 - 180) * np.sin(np.radians(np.clip(colat, 1, 90))) + (sf(30.0, 3, 78, 0.5, (1024, 2048)) - 0.5) * 3.0
    chas = np.exp(-(dl_ / 2.2) ** 2) * sstep(edge_n - 9.0, edge_n - 7.0, colat) * (colat < edge_n + 0.5)
    lanes = sstep(0.62, 0.8, sf(14.0, 4, 79, 0.55, (1024, 2048))) * 0.35
    ice_c = ice_c * (1 - lanes[..., None] * 0.5)
    ice_c = ice_c * (1 - chas[..., None] * 0.55) + np.array([0.45, 0.36, 0.31], np.float32) * chas[..., None] * 0.55
    alb = alb * (1 - cap[..., None]) + ice_c * cap[..., None]
    Hh += -6.0 * chas * cap
    Hh += cap * (3.0 + 2.0 * (1 - trough) - 5.0 * trough)
    ecs = 4.2 + (sf(20.0, 3, 75, 0.5, (1024, 2048)) - 0.5) * 3.0
    cs = 1 - sstep(ecs - 0.5, ecs + 0.4, 90 + lat)
    alb = alb * (1 - cs[..., None]) + np.array([0.95, 0.93, 0.9], np.float32) * cs[..., None]
    alb = alb * (1 - 0.65 * cl[..., None]) + np.array([0.93, 0.92, 0.90], np.float32) * 0.65 * cl[..., None]
    g = A.fbm(SHAPE, 900, 3, 0.5, 81) - 0.5
    alb = alb * (1 + 0.09 * g[..., None] * sf_[..., None])
    alb = np.clip(alb, 0, 1)
    A.save_rgb(alb, 'mars_%s_a.png' % VER)
    A.save_h16(Hh, 'mars_%s_h.png' % VER, HR)
    return pa, ph


def phobos_maps():
    pa, ph = A.tpath('phobos_a.png'), A.tpath('phobos_h.png')
    if os.path.exists(pa) and os.path.exists(ph):
        return pa, ph
    shape = (1024, 2048)
    lat, lon = ll_grid(shape)
    Hh, Am = A.crater_field(shape, 77, n_ref=1500, r_ref=5.0, rmax=60.0, b=1.7, tr=300.0, age_pow=0.5, rays=False, bright=0.1, dep0=0.2, tiny=True, rmin_tiny=1.2)
    # Stickney: one big crater with raised rim
    d = A.gc_deg(lat, lon, 8.0, 200.0 - 360.0) / 30.0
    Hh += -60 * np.clip(1 - d * d, 0, 1) ** 0.8 + 14 * np.exp(-((d - 1.0) / 0.12) ** 2)
    # grooves: parallel shallow channels
    gr = np.sin(np.radians(lon * 2.0 + 20 * np.sin(np.radians(lat * 3)))) * 0.5 + 0.5
    Hh += -4.0 * (gr > 0.96) * (np.abs(lat) < 50)
    Hh += A.fine_relief(shape, 78, 1.2)
    n = fbm(shape, 12, 5, 0.55, 79)
    alb = np.stack([0.17 + 0 * n, 0.15 + 0 * n, 0.13 + 0 * n], -1) * (0.8 + 0.5 * n[..., None])
    alb = alb * np.exp(Am)[..., None]
    alb = alb * (1 + 0.5 * np.clip(Hh / 40, -1, 0.2)[..., None] * 0.3)
    A.save_rgb(np.clip(alb * 1.3, 0, 1), 'phobos_a.png')
    A.save_h16(Hh, 'phobos_h.png', HR)
    return pa, ph


def render(sid):
    import lib
    pa, ph = mars_maps()
    qa, qh = phobos_maps()
    cam = A.ortho_cam(np.array([1.0, 0.0, 0.0]), 0.0, OW, CY, CX)
    to_sun = A.norm(SUN_CAM[0] * cam.right + SUN_CAM[1] * cam.up - SUN_CAM[2] * cam.fwd)
    rot = A.orient(cam, LON0, LAT0, ROLL)
    bs = A.bump_strength(SHAPE[1], HR, 1.0, 1.15)
    # Phobos: lower right, slightly in front
    pc = A.screen_to_world(cam, 0.80, 0.505, depth=0.9)
    prot = A.orient(cam, 20.0, 10.0, 30.0)
    cfg = dict(w=W * S, h=H * S, samples=220, denoise=False, adaptive=False, camera=cam.blender_dict(),
               sun=dict(to_sun=to_sun.tolist(), strength=PI * 1.0, angle=0.35),
               objects=[
                   dict(kind='rock', name='mars', center=[0, 0, 0], radius=1.0, tex=pa, bump=ph, bump_strength=bs, bump_dist=1.0,
                        rot=rot, seg=512, rings=256, rough=0.97, spec=0.03),
                   dict(kind='rock', name='phobos', center=pc.tolist(), radius=0.050, scale=[1.0, 0.84, 0.72], tex=qa, bump=qh,
                        bump_strength=A.bump_strength(2048, HR, 0.05, 1.0), bump_dist=1.0, rot=prot, seg=192, rings=96, rough=1.0, spec=0.02),
               ])
    r = A.run_bl(cfg, sid)
    lin = r[..., :3].copy()
    rho, nx_, ny_, nz_, _g = A.disc_geometry(cam, np.zeros(3), 1.0)
    ld = np.where(rho < 1.0, 0.66 + 0.34 * nz_ ** 0.55, 1.0).astype(np.float32)       # mild limb darkening
    lin = lin * ld[..., None]
    # thin, brownish dust haze hugging the limb (only on the lit side), a hint of reddening inside the limb
    hz = A.limb_haze(cam, np.zeros(3), 1.0, to_sun, color=(0.80, 0.50, 0.40), height=0.011, gain_in=0.10, gain_out=0.30, p_in=3.5)
    lin = lin + hz * 0.9
    # a faint detached dust layer a little higher up
    hz2 = A.limb_haze(cam, np.zeros(3), 1.0, to_sun, color=(0.70, 0.60, 0.62), height=0.030, gain_in=0.0, gain_out=0.05)
    lin = lin + hz2
    lin = lib.bloom(lin, thresh=0.45, amount=(0.04, 0.03, 0.02))
    st = A.stars(2024, n=1300, fmin=0.0012, fmax=0.04, slope=1.15)
    guard = A.star_guard(r[..., 3], lin, r=10)
    lin = lin + st * (1 - np.clip(r[..., 3:4], 0, 1)) * guard[..., None] * 0.7
    A.finish(lin, sid, exposure=EXPO, vig=0.14, sat=1.05)
