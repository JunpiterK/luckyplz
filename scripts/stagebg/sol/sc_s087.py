# -*- coding: utf-8 -*-
"""s087 ASTEROID FIELD.  Blender Cycles with real geometry: six irregular rock meshes (lumpy, bilobate, faceted, spindle,
blocky, one with a giant impact basin) displaced by a power-law crater population (hundreds of overlapping craters
of every size, old ones softened) plus micro-pit and boulder noise in the shader; ~40 instances at all distances,
hard sunlight from the upper left, cast shadows between rocks, a faint zodiacal band."""
import math
import os
import sys

import numpy as np
from scipy import ndimage as ndi

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import lib
import lib_solB as B
from lib import S, W, H

PI = math.pi
F32 = np.float32


def rock_mesh(kind, seed, subdiv=7):
    path = B.wp('mesh', 'rock_%s_%d_s%d.npz' % (kind, seed, subdiv))
    if os.path.exists(path) and not os.environ.get('SOLB_FRESH'):
        return path
    v, f = B.icosphere(subdiv)
    nz = B.N3(seed)
    rng = np.random.default_rng(seed)
    P = v.astype(F32)
    lump = nz.fbm(P * 1.3, 4, 1.0) - 0.5
    mid = nz.fbm(P, 5, 3.2) - 0.5
    fine = nz.fbm(P, 5, 11.0) - 0.5
    rad = 1.0 + 0.90 * lump + 0.32 * mid + 0.07 * fine
    ax = np.array([1.0, 0.85, 0.72], np.float64)
    if kind == 'peanut':
        ax = np.array([1.0, 0.55, 0.50])
        x = v[:, 0]
        rad = rad * (1 - 0.38 * np.exp(-(x / 0.16) ** 2)) * (0.72 + 0.28 * (1 - np.abs(x) * 0.0))
    elif kind == 'facet':
        # intersection of random half-spaces gives flat faces and sharp edges
        nrm = rng.normal(size=(30, 3)); nrm /= np.linalg.norm(nrm, axis=1, keepdims=True)
        dist = rng.uniform(0.80, 0.97, 30)
        r_pl = np.full(len(v), 10.0)
        for n_, d_ in zip(nrm, dist):
            c = v @ n_
            r_pl = np.where(c > 1e-3, np.minimum(r_pl, d_ / np.maximum(c, 1e-3)), r_pl)
        rad = np.minimum(rad * 1.2, r_pl * (1 + 0.04 * fine)) * 0.95
        ax = np.array([1.0, 0.9, 0.75])
    elif kind == 'spindle':
        ax = np.array([1.0, 0.46, 0.42])
        rad = rad * (0.78 + 0.22 * np.cos(v[:, 0] * 1.4))
    elif kind == 'block':
        p = 4.0
        rr = (np.abs(v[:, 0]) ** p + np.abs(v[:, 1]) ** p + np.abs(v[:, 2]) ** p) ** (1 / p)
        rad = (1.0 + 0.25 * lump + 0.10 * mid + 0.05 * fine) * (1.0 / np.maximum(rr, 1e-3)) * 0.80
        ax = np.array([1.0, 0.8, 0.7])
    elif kind == 'basin':
        rad = 1.0 + 0.22 * lump + 0.10 * mid + 0.03 * fine
        ax = np.array([1.0, 0.94, 0.9])
    la, lo, rho, age = B.crater_population(seed + 7, 480 if kind != 'basin' else 380, 0.022, 0.52, slope=2.0)
    if kind == 'basin':
        la = np.append(la, math.radians(18)); lo = np.append(lo, math.radians(35)); rho = np.append(rho, 0.78); age = np.append(age, 0.15)
        la = np.append(la, math.radians(-40)); lo = np.append(lo, math.radians(-110)); rho = np.append(rho, 0.36); age = np.append(age, 0.4)
    if kind == 'facet':
        rho = rho * 0.85
    disp = B.mesh_craters(v, la, lo, rho, age)
    rad = rad * (1.0 + 1.0 * disp)
    V = v * rad[:, None] * ax[None, :]
    V = V / np.abs(V).max()
    np.savez(path, v=V.astype(F32), f=f.astype(np.int32))
    return path


RING = None


def render(sid='s087'):
    kinds = [('lumpy', 871), ('peanut', 872), ('facet', 873), ('spindle', 874), ('block', 875), ('basin', 876)]
    meshes = {k: rock_mesh(k, sd) for k, sd in kinds}
    cam = lib.Cam((0, 0, 0), (0, 1, 0), up=(0, 0, 1), vfov=50.0, roll=0.0)
    Fpx = (H / 2) / math.tan(math.radians(25.0))             # focal length in final px
    to_sun = B.cam_dir(cam, -0.80, 0.46, 0.12)
    rng = np.random.default_rng(87)
    # (kind, fx, fy, r_px, depth, tint)
    spec = [
        ('basin', 0.16, 0.285, 175, 60, 'warm'),
        ('lumpy', 0.84, 0.50, 120, 80, 'grey'),
        ('peanut', 0.64, 0.115, 78, 130, 'grey'),
        ('peanut', 0.88, 0.205, 46, 170, 'warm'),
        ('spindle', 0.47, 0.375, 42, 210, 'cool'),
        ('block', 0.30, 0.595, 34, 260, 'grey'),
        ('lumpy', 0.07, 0.62, 52, 150, 'cool'),
        ('facet', 0.58, 0.58, 24, 300, 'warm'),
        ('peanut', 0.27, 0.05, 28, 280, 'grey'),
        ('block', 0.93, 0.36, 20, 320, 'cool'),
        ('lumpy', 0.38, 0.17, 17, 350, 'warm'),
        ('spindle', 0.74, 0.30, 15, 380, 'grey'),
        ('lumpy', 0.55, 0.50, 12, 420, 'grey'),
        ('basin', 0.12, 0.45, 13, 430, 'cool'),
        ('facet', 0.80, 0.07, 11, 450, 'warm'),
        ('block', 0.67, 0.43, 9, 480, 'grey'),
        ('peanut', 0.41, 0.64, 9, 500, 'cool'),
        ('lumpy', 0.95, 0.56, 8, 520, 'grey'),
        ('facet', 0.20, 0.50, 7, 560, 'warm'),
        ('spindle', 0.50, 0.08, 7, 560, 'grey'),
    ]
    # many tiny ones
    kk = [k for k, _ in kinds]
    for i in range(26):
        spec.append((kk[i % 6], rng.uniform(0.03, 0.97), rng.uniform(0.02, 0.62), rng.uniform(1.6, 6.0), rng.uniform(600, 1200),
                     ['grey', 'warm', 'cool'][i % 3]))
    tints = {'grey': (0.105, 0.100, 0.095, 1), 'warm': (0.150, 0.108, 0.080, 1), 'cool': (0.095, 0.102, 0.112, 1)}
    objs = []
    for i, (k, fx, fy, rpx, d, tn) in enumerate(spec):
        x = (fx * 2 - 1) * math.tan(math.radians(25.0)) * (W / H) * d
        z = (1 - fy * 2) * math.tan(math.radians(25.0)) * d
        R = rpx / Fpx * d
        pos = np.array([x, d, z])
        scl = float(rng.uniform(0.85, 1.15))
        big = rpx > 30
        objs.append(dict(kind='mesh', name='r%d' % i, npz=meshes[k], center=pos.tolist(), radius=R,
                         rot=[float(rng.uniform(0, 360)), float(rng.uniform(0, 360)), float(rng.uniform(0, 360))],
                         color=tints[tn], tint=None, rough=0.95, spec=0.03,
                         grain=[(2.5, 0.38), (12.0, 0.22), (60.0, 0.16), (300.0, 0.10)],
                         noise_bump=[(6.0, 0.5, (1, 1, 1)), (30.0, 0.30), (160.0, 0.16), (700.0, 0.08)] if big else [(8.0, 0.3), (40.0, 0.15)],
                         pits=[(9.0, 0.35, 0.8), (26.0, 0.30, 0.6), (80.0, 0.25, 0.4), (240.0, 0.2, 0.3)] if big else [(14.0, 0.3, 0.5)],
                         bump_strength=1.0, bump_dist=0.05))
    samples = 90 if B.QUICK else 260
    cfg = dict(w=W * S, h=H * S, samples=samples, denoise=True, camera=dict(cam.blender_dict(), near=1.0, far=5000.0),
               sun=dict(to_sun=lib.norm(to_sun).tolist(), strength=PI * 4.6, angle=0.35, color=(1.0, 0.96, 0.90)),
               fill=dict(strength=PI * 0.003, to_light=lib.norm(B.cam_dir(cam, 0.6, -0.3, 0.6)).tolist(), color=(0.75, 0.82, 1.0)),
               objects=objs)
    r = B.cached_bl(cfg, sid)
    lin = r[..., :3].copy()
    a = r[..., 3:4]
    # zodiacal band: a faint warm diagonal haze that brightens toward the Sun's side (upper left)
    yy, xx = np.mgrid[0:H * S, 0:W * S].astype(F32)
    u, v = xx / (W * S), yy / (H * S)
    ang = math.radians(-34)
    dist = (u - 0.0) * math.sin(ang) * 0.5 + (v - 0.08) * math.cos(ang) * 0.5
    along = (u * math.cos(ang) * 0.5 - (v - 0.08) * math.sin(ang) * 0.5)
    band = np.exp(-(dist / 0.115) ** 2) * (0.35 + 0.9 * np.exp(-np.maximum(along + 0.02, 0) / 0.42))
    fn = 1 + 0.18 * B.fnoise2((H * S, W * S), 87, beta=3.2, lmin=30, lmax=900)
    zod = (band * fn)[..., None] * np.array([1.0, 0.86, 0.66], F32) * float(os.environ.get('ZOD', 0.022))
    st = B.starlayer(8701, n=5200, fmin=0.0015, fmax=0.18, slope=1.12, n_bright=6)
    lin = lin + (zod + st) * (1 - a)
    lin = lib.bloom(lin, thresh=0.5, sigmas=(2.0, 8.0, 24.0), amount=(0.05, 0.04, 0.03))
    B.finish_lin(lin, sid, exposure=float(os.environ.get('EXPO', 2.9)), vig=0.16, seed=87)


if __name__ == '__main__':
    render('s087')
