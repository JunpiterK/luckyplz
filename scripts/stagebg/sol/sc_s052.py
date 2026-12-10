# -*- coding: utf-8 -*-
"""s052 URANUS. Pale aqua globe lying on its side (spin axis nearly horizontal on screen, so the faint latitude bands
are *vertical* strips), a bright sunward polar cap with a darker collar, ten thin dark rings drawn analytically as
nearly vertical ellipses (dark where they cross the disc, faint grey against space), small moons trailing along
the ring plane. Blender Cycles for the disc."""
import os, sys, math
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib_solA as A
import lib
from lib_solA import W, H, S, PI, fbm, sstep, ll_grid

VER = 'v1'
OW = 3.95
CX, CY = 0.50, 0.248
LAT0 = 13.0                  # sub-viewer latitude == ring-plane elevation
ROLL_POLE = 76.0             # north pole points to the right, slightly up
SUN_CAM = (0.38, 0.22, 0.90)
EXPO = 1.85

RINGS = [(1.637, 0.0016, 0.55), (1.652, 0.0016, 0.55), (1.666, 0.0016, 0.55), (1.750, 0.0022, 0.7), (1.787, 0.0022, 0.7),
         (1.846, 0.0016, 0.55), (1.864, 0.0016, 0.55), (1.890, 0.0022, 0.6), (1.957, 0.0030, 0.5), (2.001, 0.0048, 1.0)]


def uranus_map():
    pa = A.tpath('ura_%s.png' % VER)
    if os.path.exists(pa):
        return pa
    shape = (2048, 4096)
    lat, lon = ll_grid(shape)
    la = lat[:, 0]
    # sunward (north) cap bright, darker collar near 45N, faint banding, very calm south
    prof = (0.60 + 0.15 * sstep(55, 85, la) - 0.06 * np.exp(-((la - 45) / 8.0) ** 2) + 0.025 * np.sin(la * 0.35 + 0.7)
            + 0.02 * np.exp(-((la + 20) / 12.0) ** 2) - 0.03 * np.exp(-((la - 15) / 6.0) ** 2) + 0.015 * np.sin(la * 0.9 + 2.0))
    base = np.repeat(prof[:, None], shape[1], 1).astype(np.float32)
    n1 = A.fbm(shape, 8, 4, 0.55, 3, stretch=8.0) - 0.5
    n2 = A.fbm(shape, 40, 4, 0.5, 4, stretch=4.0) - 0.5
    base = base + 0.020 * n1 + 0.010 * n2
    t = np.clip((base - 0.45) / 0.35, 0, 1)
    c0 = np.array([0.40, 0.69, 0.72], np.float32)
    c1 = np.array([0.60, 0.88, 0.89], np.float32)
    c2 = np.array([0.80, 0.97, 0.96], np.float32)
    col = np.where((t < 0.5)[..., None], c0 + (c1 - c0) * (t * 2)[..., None], c1 + (c2 - c1) * ((t - 0.5) * 2)[..., None]).astype(np.float32)
    # a few small bright methane clouds near 30N/35S
    rs = np.random.default_rng(52)
    for _ in range(9):
        la0 = rs.choice([-1, 1]) * rs.uniform(18, 42)
        e = A.blob(lat, lon, la0, rs.uniform(-180, 180), rs.uniform(0.7, 1.6), rs.uniform(2.0, 5.0), 0, 0.7)
        col = col * (1 - 0.35 * e[..., None]) + np.array([0.95, 1.0, 1.0], np.float32) * 0.35 * e[..., None]
    g = A.fbm(shape, 600, 3, 0.5, 31, stretch=3.0) - 0.5
    col = col * (1 + 0.014 * g[..., None])
    A.save_rgb(np.clip(col, 0, 1), 'ura_%s.png' % VER)
    return pa


def render(sid):
    pa = uranus_map()
    cam = A.ortho_cam(np.array([1.0, 0.0, 0.0]), 0.0, OW, CY, CX)
    to_sun = A.norm(SUN_CAM[0] * cam.right + SUN_CAM[1] * cam.up - SUN_CAM[2] * cam.fwd)
    rot = A.orient(cam, 40.0, LAT0, ROLL_POLE)
    cfg = dict(w=W * S, h=H * S, samples=140, denoise=False, adaptive=False, camera=cam.blender_dict(),
               sun=dict(to_sun=to_sun.tolist(), strength=PI * 1.0, angle=0.3),
               objects=[dict(kind='gas', center=[0, 0, 0], radius=1.0, scale=[1, 1, 0.977], rot=rot, tex=pa,
                             limb_a=0.34, limb_p=0.5, wrap_w=0.16, wrap_gain=0.05, ambient=0.0, haze_gain=0.20, haze_p=3.0,
                             haze_color=(0.60, 0.85, 0.88, 1), seg=512, rings=256)])
    r = A.run_bl(cfg, sid)
    lin = r[..., :3].copy()
    # ---- rings: major axis vertical on screen (RingFrame roll 90), tilted by the pole roll
    cxp, cyp, _ = A.world_to_px(cam, np.zeros(3))
    rp = A.px_per_unit(cam)
    rf = A.RingFrame(cxp, cyp, rp, LAT0, 90.0 - (ROLL_POLE - 90.0) * 1.0 + 0.0, flat=0.023)

    def prof(rr):
        out = 0.0
        for r0, wd, op in RINGS:
            out = out + A.gauss_ring(rr, r0, wd, op)
        out = out + A.gauss_ring(rr, 1.47, 0.05, 0.05) + A.gauss_ring(rr, 2.20, 0.30, 0.012)       # zeta / diffuse dust
        return np.clip(out, 0, 1)
    cov = rf.avg(prof, 8).astype(np.float32)
    front = (rf.t > rf.zs) | (~rf.in_disc)
    cov = np.clip(cov * 1.35, 0, 1) * front
    in_disc = rf.in_disc
    # ring material is very dark: it absorbs the globe behind it, and glows only faintly against space
    ring_ref = np.array([0.30, 0.27, 0.24], np.float32) * 0.17
    dark = np.where(in_disc, 1.0, 0.0).astype(np.float32)
    lin = lin * (1 - (cov * dark)[..., None]) + (cov[..., None] * ring_ref) * np.where(in_disc, 0.6, 1.0)[..., None]
    # ---- moons trailing along the ring plane (positions in frame fractions), tiny discs
    img = np.zeros_like(lin)
    for fx, fy, fl, cr in ((0.585, 0.585, 1.4, 0.9), (0.535, 0.745, 1.0, 0.8), (0.665, 0.905, 1.1, 0.85), (0.425, 0.66, 0.6, 0.75)):
        lib.psf_add(img, fx * W * S, fy * H * S, fl, np.array([0.92, 0.92, 0.9], np.float32) * cr, halo=0.25, halo_r=2.2, spikes=False, core=1.15)
    lin = lin + img
    lin = lib.bloom(lin, thresh=0.5, amount=(0.04, 0.035, 0.025))
    lin = lin + A.sky_glow((H * S, W * S), 91, 0.020, (0.45, 0.62, 0.8))
    st = A.stars(2052, n=5200, fmin=0.003, fmax=0.11, slope=1.15, n_bright=2)
    guard = A.star_guard(r[..., 3], lin, r=8)
    lin = lin + st * (1 - np.clip(r[..., 3:4], 0, 1)) * guard[..., None] * 3.2
    A.finish(lin, sid, exposure=EXPO, vig=0.14, sat=1.06)
