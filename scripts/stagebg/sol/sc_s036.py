# -*- coding: utf-8 -*-
"""s036 NEPTUNE. Cobalt-azure globe, Great Dark Spot with bright companion cirrus, thin methane-ice streaks,
faint ring arcs (analytic), Triton as a small pinkish globe. Blender Cycles for the disc."""
import os, sys, math
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib_solA as A
import lib
from lib_solA import W, H, S, PI, fbm, sstep, ll_grid

VER = 'v2'
OW = 2.86                     # ortho width in planet radii -> planet diameter = 0.70 W
CX, CY = 0.47, 0.250
LON0, LAT0, ROLL = 20.0, -18.0, 16.0
SUN_CAM = (-0.20, 0.16, 0.96)
EXPO = 1.95
TRITON = (0.805, 0.640)


def neptune_map():
    pa = A.tpath('nep_%s.png' % VER)
    if os.path.exists(pa):
        return pa
    shape = (2048, 4096)
    lat, lon = ll_grid(shape)
    la = lat[:, 0]
    sf = lambda f0, o, sd, g=0.55, low=(512, 1024): A.sfbm(shape, f0, o, g, sd, low)
    # latitudinal brightness profile: darker equator, brighter mid-southern bands, calmer pole
    prof = (0.50 - 0.16 * np.exp(-(la / 14.0) ** 2) + 0.12 * np.exp(-((la + 42) / 11.0) ** 2) + 0.08 * np.exp(-((la - 38) / 9.0) ** 2)
            + 0.10 * np.exp(-((la + 68) / 6.0) ** 2) - 0.05 * np.exp(-((la + 22) / 6.0) ** 2))
    prof = prof + 0.012 * np.sin(la * 0.55) * np.exp(-(la / 70.0) ** 2) + 0.010 * np.sin(la * 1.4 + 1.0) * np.exp(-(la / 50.0) ** 2)
    base = np.repeat(prof[:, None], shape[1], 1).astype(np.float32)
    n1 = A.fbm(shape, 6, 5, 0.55, 3, stretch=6.0) - 0.5
    n2 = A.fbm(shape, 24, 5, 0.55, 4, stretch=5.0) - 0.5
    base = base + 0.07 * n1 + 0.045 * n2
    # colour ramp: deep cobalt -> azure (no cyan)
    t = np.clip((base - 0.30) / 0.45, 0, 1)
    c0 = np.array([0.06, 0.20, 0.56], np.float32)
    c1 = np.array([0.12, 0.37, 0.80], np.float32)
    c2 = np.array([0.28, 0.58, 0.97], np.float32)
    col = np.where((t < 0.5)[..., None], c0 + (c1 - c0) * (t * 2)[..., None], c1 + (c2 - c1) * ((t - 0.5) * 2)[..., None]).astype(np.float32)
    # Great Dark Spot (GDS-89 style) with a darker core, soft lighter rim
    e = A.blob(lat, lon, -22.0, 12.0, 6.5, 13.0, 8.0, 0.75)
    gds_n = sf(40.0, 4, 11, 0.55, (1024, 2048))
    col = col * (1 - 0.62 * e[..., None] * (0.85 + 0.3 * gds_n[..., None])) + np.array([0.04, 0.10, 0.36], np.float32) * 0.62 * e[..., None] * (0.85 + 0.3 * gds_n[..., None])
    halo = A.blob(lat, lon, -22.0, 12.0, 9.0, 19.0, 8.0, 0.8) - e
    col = col + np.clip(halo, 0, 1)[..., None] * np.array([0.05, 0.08, 0.10], np.float32)
    # second, smaller dark spot in the north
    e2 = A.blob(lat, lon, 32.0, -110.0, 3.4, 7.0, -5.0, 0.4)
    col = col * (1 - 0.55 * e2[..., None]) + np.array([0.05, 0.10, 0.4], np.float32) * 0.55 * e2[..., None]
    # high-altitude methane-ice cirrus: long thin white streaks, E-W aligned, concentrated at mid latitudes
    lat_w = (np.exp(-((la + 42) / 15.0) ** 2) * 0.9 + np.exp(-((la + 24) / 8.0) ** 2) * 0.6 + np.exp(-((la - 38) / 10.0) ** 2) * 0.5
             + np.exp(-((la + 66) / 7.0) ** 2) * 0.5).astype(np.float32)[:, None]
    s1 = A.fbm(shape, 110, 4, 0.6, 21, stretch=26.0)
    s2 = A.fbm(shape, 260, 3, 0.6, 22, stretch=18.0)
    s3 = A.fbm(shape, 60, 4, 0.55, 23, stretch=14.0)
    cl = sstep(0.64, 0.78, s1) * 0.7 + sstep(0.66, 0.80, s2) * 0.4
    cl = cl * np.clip(lat_w, 0, 1) * (0.35 + 0.9 * sstep(0.42, 0.62, s3))
    # companion cloud: a dense bright bank on the south-east flank of the spot and Scooter further south
    comp = A.blob(lat, lon, -33.0, 32.0, 3.2, 17.0, -10.0, 0.7) * (0.45 + 0.55 * sstep(0.40, 0.7, s1 * 0.5 + s3 * 0.7))
    comp2 = A.blob(lat, lon, -39.0, -40.0, 2.0, 9.0, -6.0, 0.7) * (0.35 + 0.65 * sstep(0.40, 0.7, s2))
    cl = np.clip(cl + comp * 0.9 + comp2 * 0.8, 0, 1)
    white = np.array([0.93, 0.97, 1.0], np.float32)
    col = col * (1 - 0.62 * cl[..., None]) + white * 0.62 * cl[..., None]
    # fine granulation, pole fade
    g = A.fbm(shape, 700, 3, 0.5, 31, stretch=3.0) - 0.5
    col = col * (1 + 0.06 * g[..., None])
    col = np.clip(col, 0, 1)
    A.save_rgb(col, 'nep_%s.png' % VER)
    return pa


def triton_map():
    pa = A.tpath('triton_%s.png' % VER)
    if os.path.exists(pa):
        return pa
    shape = (1024, 2048)
    lat, lon = ll_grid(shape)
    n1 = A.sfbm(shape, 3.0, 5, 0.55, 5, (512, 1024))
    n2 = A.sfbm(shape, 12.0, 5, 0.55, 6, (512, 1024))
    base = np.array([0.84, 0.70, 0.64], np.float32)
    col = base[None, None, :] * (0.88 + 0.22 * n1[..., None])
    # cantaloupe terrain: dimpled darker mottling at mid latitudes; pink-white south cap
    cant = sstep(0.5, 0.65, n2) * (np.abs(lat) < 60)
    col = col * (1 - 0.22 * cant[..., None]) + np.array([0.55, 0.45, 0.42], np.float32) * 0.22 * cant[..., None]
    cap = sstep(-10, -35, lat * -1)  # placeholder (kept simple)
    capm = 1 - sstep(-70, -40, lat)
    col = col * (1 - 0.5 * capm[..., None]) + np.array([0.97, 0.88, 0.84], np.float32) * 0.5 * capm[..., None]
    # dark wind streaks
    st = sstep(0.62, 0.74, A.fbm(shape, 160, 3, 0.55, 7, stretch=10.0)) * (lat < -10) * 0.35
    col = col * (1 - st[..., None] * 0.7)
    A.save_rgb(np.clip(col, 0, 1), 'triton_%s.png' % VER)
    return pa


def render(sid):
    pa = neptune_map()
    ta = triton_map()
    cam = A.ortho_cam(np.array([1.0, 0.0, 0.0]), 0.0, OW, CY, CX)
    to_sun = A.norm(SUN_CAM[0] * cam.right + SUN_CAM[1] * cam.up - SUN_CAM[2] * cam.fwd)
    rot = A.orient(cam, LON0, LAT0, ROLL)
    tc = A.screen_to_world(cam, TRITON[0], TRITON[1], depth=0.5)
    cfg = dict(w=W * S, h=H * S, samples=160, denoise=False, adaptive=False, camera=cam.blender_dict(),
               sun=dict(to_sun=to_sun.tolist(), strength=PI * 1.0, angle=0.3),
               objects=[
                   dict(kind='gas', center=[0, 0, 0], radius=1.0, scale=[1, 1, 0.983], rot=rot, tex=pa,
                        limb_a=0.50, limb_p=0.5, wrap_w=0.18, wrap_gain=0.05, ambient=0.0, haze_gain=0.34, haze_p=3.2,
                        haze_color=(0.45, 0.62, 1.0, 1), seg=512, rings=256),
                   dict(kind='rock', name='triton', center=tc.tolist(), radius=0.046, tex=ta, rot=A.orient(cam, 30.0, -12.0, 25.0),
                        seg=128, rings=64, rough=0.9, spec=0.05),
               ])
    r = A.run_bl(cfg, sid)
    lin = r[..., :3].copy()
    # ---- faint rings (Le Verrier, Adams with its brighter arcs, Galle) as a thin analytic layer
    cxp, cyp, _ = A.world_to_px(cam, np.zeros(3))
    rp = A.px_per_unit(cam)
    rf = A.RingFrame(cxp, cyp, rp, 22.0, ROLL + 4.0, flat=0.017)
    ang = np.arctan2(rf.Yr / rf.se, rf.Xr)                      # azimuth in the ring plane
    arc = np.exp(-(((ang - 0.6 + PI) % (2 * PI) - PI) / 0.55) ** 2)

    def prof(r):
        out = A.gauss_ring(r, 2.54, 0.0045, 0.010 + 0.085 * arc)        # Adams + bright arcs
        out = out + A.gauss_ring(r, 2.15, 0.004, 0.012) + A.gauss_ring(r, 1.69, 0.03, 0.006) + A.gauss_ring(r, 2.00, 0.12, 0.003)
        return out
    ring_l = rf.avg(prof, 8)
    ring_l = ring_l * (~rf.hidden)
    # rings of a distant ice world: faint grey-blue
    lin = lin + ring_l[..., None].astype(np.float32) * np.array([0.62, 0.72, 0.95], np.float32) * 0.55
    # Triton: nothing else needed; stars (faint, so the globe is exposed for a bright target)
    lin = lib.bloom(lin, thresh=0.45, amount=(0.05, 0.04, 0.03))
    st = A.stars(2036, n=3600, fmin=0.003, fmax=0.12, slope=1.15, n_bright=3)
    guard = A.star_guard(r[..., 3], lin, r=8)
    lin = lin + st * (1 - np.clip(r[..., 3:4], 0, 1)) * guard[..., None] * 2.5
    lin = lin + A.sky_glow((H * S, W * S), 77, 0.022, (0.30, 0.45, 0.95))
    A.finish(lin, sid, exposure=EXPO, vig=0.14, sat=1.08)
