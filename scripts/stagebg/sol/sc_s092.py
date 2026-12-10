# -*- coding: utf-8 -*-
"""s092 ENCELADUS PLUMES.  Blender Cycles: a bright cratered ice moon (north heavily cratered, plains with fractures,
four blue-grey tiger stripes at the south pole), a thin sunlit crescent under a low back-light, Saturnshine on the dark
side, a huge Saturn crescent along the bottom. The plumes are a numpy particle simulation: ~130 collimated jets rising
from points along the stripes, ballistic grains, Henyey-Greenstein forward scattering, Enceladus's own shadow,
glittering large grains."""
import math
import os
import sys

import numpy as np
from scipy import ndimage as ndi
from scipy.spatial import cKDTree
from scipy.spatial.transform import Rotation as Rot

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import lib
import lib_solB as B
from lib import S, W, H

PI = math.pi
F32 = np.float32
RMOON = 0.86                    # frame units (frame width = 3)
OW = 3.0


def stripe_points(n=900):
    """four tiger stripes in the local frame (south pole = -z): gently curved parallel arcs ~130 km long"""
    out = []
    for i, dl in enumerate((-0.22, -0.075, 0.075, 0.22)):
        t = np.linspace(-0.27, 0.27, n)
        x = t
        y = dl + 0.55 * t * t * (1 if i % 2 == 0 else 0.7) + 0.02 * np.sin(t * 9 + i)
        p = np.stack([x, y, np.full(n, -1.0)], 1)
        p /= np.linalg.norm(p, axis=1, keepdims=True)
        out.append(p)
    return out


def enceladus_maps(seed=92):
    cp, bp = B.tp('enc92d_c.png'), B.tp('enc92d_h.png')
    if os.path.exists(cp) and os.path.exists(bp) and not os.environ.get('SOLB_FRESH'):
        return cp, bp
    h, w = 2048, 4096
    D = B.sphere_dirs(h, w)
    nz = B.N3(seed)
    lat = np.arcsin(D[..., 2])
    lon = np.arctan2(D[..., 1], D[..., 0])
    big = nz.fbm(D, 5, 1.6)
    mid = B.N3(seed + 1).fbm(D, 6, 8.0)
    fine = B.N3(seed + 2).fbm(D, 5, 60.0)
    hm = (0.18 * (B.N3(seed + 3).fbm(D, 6, 5.0) - 0.5)).astype(F32)
    # ---- craters, density by terrain zone: leading hemisphere cratered, trailing plains resurfaced, south pole smooth
    rng = np.random.default_rng(seed + 4)
    la, lo, rho, age = B.crater_population(seed + 5, 16000, 0.0055, 0.16, slope=1.85)
    dens = np.where(np.abs(((np.degrees(lo) + 180 + 90) % 360) - 180) < 100, 1.0, 0.16)
    dens = dens * np.where(la < math.radians(-52), 0.03, 1.0) * np.where(la > math.radians(60), 0.8, 1.0)
    acc = rng.random(len(la)) < dens
    la, lo, rho, age = la[acc], lo[acc], rho[acc], age[acc]
    B.paint_craters_equirect(hm, la, lo, rho, age)
    # ---- fractures (troughs with raised shoulders) in the plains
    from sc_s062 import lineae
    can = lineae(h, w, seed + 6)
    tr = np.zeros((h, w), F32)
    for c, sg, amp in ((0, 0.8, 0.5), (1, 1.4, 0.9), (2, 2.4, 1.0)):
        cv = ndi.gaussian_filter(can[c], (sg, sg), mode=('nearest', 'wrap'))
        tr += amp * cv / (cv.max() + 1e-6)
    plains = B.smoothstep(0.35, 0.55, nz.fbm(D, 3, 2.1)) * (np.abs(lat) < 1.15)
    hm = hm - 0.16 * tr * plains
    # ---- albedo: near-white frost with faint tonal variation
    col = np.array([0.965, 0.975, 0.985], F32)[None, None] * (0.94 + 0.08 * (mid[..., None] - 0.5) * 2 + 0.03 * (fine[..., None] - 0.5) * 2)
    col = col * (1 - 0.05 * tr[..., None])
    gr = np.array([0.74, 0.82, 0.90], F32)
    # ---- tiger stripes: distance to the polylines in 3-D
    pts = np.concatenate(stripe_points())
    tree = cKDTree(pts)
    d, _ = tree.query(D.reshape(-1, 3), k=1, workers=-1)
    d = d.reshape(h, w)
    core = np.exp(-(d / 0.0085) ** 2)
    halo = np.exp(-(d / 0.030) ** 2)
    sfn = 0.8 + 0.4 * B.N3(seed + 8).fbm(D, 5, 40.0)
    col = col * (1 - 0.55 * halo[..., None]) + np.array([0.62, 0.74, 0.86], F32) * 0.55 * halo[..., None] * 0.9
    col = col * (1 - 0.30 * core[..., None] * sfn[..., None]) + np.array([0.60, 0.74, 0.90], F32) * 0.30 * core[..., None] * sfn[..., None]
    hm = hm - 0.006 * core + 0.014 * np.exp(-((d - 0.016) / 0.008) ** 2)
    # bright frost blanket around the stripes (plume fallout)
    frost = np.exp(-(d / 0.18) ** 2) * (1 - halo)
    col = np.clip(col + 0.04 * frost[..., None], 0, 1)
    # south polar terrain: smooth, finely corrugated
    pol = B.smoothstep(-0.95, -1.15, lat)
    hm = hm + pol * 0.02 * (B.N3(seed + 9).fbm(D, 4, 30.0) - 0.5)
    hn = (hm - np.percentile(hm, 0.2)) / (np.percentile(hm, 99.8) - np.percentile(hm, 0.2) + 1e-9)
    B.save_rgb8(cp, np.clip(col, 0, 1))
    B.save_gray16(bp, np.clip(hn, 0, 1))
    return cp, bp


def moon_rot(pole_cam, spin_deg, cam):
    """Euler XYZ (deg) so that the local south pole (-z) points along pole_cam (camera-frame vector) in the world."""
    pw = B.cam_dir(cam, *pole_cam)
    pw = pw / np.linalg.norm(pw)
    zl = -pw                                      # local +z (north) in world
    tmp = np.array([1.0, 0.0, 0.0]) if abs(zl[0]) < 0.9 else np.array([0.0, 1.0, 0.0])
    xl = np.cross(tmp, zl); xl /= np.linalg.norm(xl)
    yl = np.cross(zl, xl)
    R0 = np.stack([xl, yl, zl], 1)                # columns = local axes in world
    a = math.radians(spin_deg)
    Rz = np.array([[math.cos(a), -math.sin(a), 0], [math.sin(a), math.cos(a), 0], [0, 0, 1]])
    R = R0 @ Rz
    return R, Rot.from_matrix(R).as_euler('xyz', degrees=True)


def plumes(cam, R, centre, rmoon, to_sun, seed=9201):
    rng = np.random.default_rng(seed)
    sp = np.concatenate(stripe_points(160)) if False else None
    pts = np.concatenate(stripe_points(400))
    nj = 170
    idx = rng.choice(len(pts), nj, replace=False)
    src_l = pts[idx]
    # jets are stronger toward the middle of the stripes and from a handful of hot spots
    power = np.exp(rng.normal(0, 0.9, nj))
    power *= 0.4 + np.exp(-(np.abs(src_l[:, 0]) / 0.17) ** 2)
    n_per = 22000
    N = nj * n_per
    J = np.repeat(np.arange(nj), n_per)
    nrm_w = (R @ src_l.T).T                       # surface normals in world (frame-unit axes = camera frame world)
    base = nrm_w[J]
    # jet axis: normal tilted by a few degrees, individual jets lean differently
    tilt = np.radians(rng.normal(0, 7.0, (nj, 2)))
    t1 = np.cross(base[::n_per], np.array([0, 0, 1.0]))
    t1 /= np.linalg.norm(t1, axis=1, keepdims=True) + 1e-9
    t2 = np.cross(base[::n_per], t1)
    axis = base[::n_per] + np.tan(tilt[:, :1]) * t1 + np.tan(tilt[:, 1:]) * t2
    axis /= np.linalg.norm(axis, axis=1, keepdims=True)
    ax = axis[J]
    # speed (fractions of the escape speed 1.0 = 239 m/s); lognormal, most grains too slow to leave
    v = np.exp(rng.normal(math.log(0.58), 0.42, N))
    # divergence: narrow cones (collimated jets)
    spread = np.radians(np.abs(rng.normal(0, 1.5, N)) + 0.35)
    az = rng.uniform(0, 2 * PI, N)
    e1 = np.cross(ax, np.array([0.3, 0.2, 1.0])); e1 /= np.linalg.norm(e1, axis=1, keepdims=True)
    e2 = np.cross(ax, e1)
    dirv = ax * np.cos(spread)[:, None] + (np.cos(az)[:, None] * e1 + np.sin(az)[:, None] * e2) * np.sin(spread)[:, None]
    # ballistic path with constant gravity (units: radius=1, escape speed 1 -> g = 0.5 along -normal)
    g = 0.5
    vn = (dirv * base).sum(1) * v
    Tfl = np.where(vn > 0, 2 * vn / g, 0)
    Tfl = np.minimum(Tfl, 3.0 + 0 * Tfl)
    t = rng.random(N) * Tfl
    p0 = (R @ src_l.T).T[J]
    pos = p0 + dirv * (v * t)[:, None] - 0.5 * g * (t * t)[:, None] * base
    ok = t > 0
    hgt = np.linalg.norm(pos, axis=1) - 1.0
    ok &= hgt > 0.003
    pos, J2, t, hgt = pos[ok], J[ok], t[ok], hgt[ok]
    # world positions in frame units
    world = centre[None, :] + pos * rmoon
    # sunlit? shadow cylinder behind the moon
    rel = world - centre[None, :]
    along = rel @ to_sun
    perp = np.linalg.norm(rel - along[:, None] * to_sun[None, :], axis=1)
    shadow = (along < 0) & (perp < rmoon * 0.995)
    # forward scattering (HG g=0.72) towards the camera
    to_cam = -cam.fwd
    cth = float(np.dot(-to_sun, to_cam))               # cos of scattering angle (light travels along -to_sun)
    g_hg = 0.72
    hg = (1 - g_hg ** 2) / (1 + g_hg ** 2 - 2 * g_hg * cth) ** 1.5
    wgt = power[J2] * hg * np.where(shadow, 0.0, 1.0)
    # density falls off with height since grains also thin out laterally (they are already sampled uniformly in time)
    # project to the frame
    cx = (world @ cam.right)
    cy = (world @ cam.up)
    cz = (world @ to_cam) - float(centre @ to_cam)
    px = (cx / OW + 0.5) * (W * S)
    py = (0.5 - cy / (OW * H / W)) * (H * S)
    # moon occludes what lies behind it
    cmx, cmy = float(centre @ cam.right), float(centre @ cam.up)
    d2 = np.hypot(cx - cmx, cy - cmy)
    hidden = (d2 < rmoon * 0.998) & (cz < 0)
    wgt = np.where(hidden, 0.0, wgt)
    img = np.zeros((H * S, W * S), np.float64)
    xi = np.floor(px).astype(np.int64); yi = np.floor(py).astype(np.int64)
    fx, fy = px - xi, py - yi
    for dx, dy, wt in ((0, 0, (1 - fx) * (1 - fy)), (1, 0, fx * (1 - fy)), (0, 1, (1 - fx) * fy), (1, 1, fx * fy)):
        xs, ys = xi + dx, yi + dy
        m = (xs >= 0) & (xs < W * S) & (ys >= 0) & (ys < H * S)
        img += np.bincount(ys[m] * (W * S) + xs[m], weights=(wgt * wt)[m], minlength=H * S * W * S).reshape(H * S, W * S)
    # a few big glittering grains
    ng = 2600
    sel = rng.choice(len(wgt), ng, replace=False)
    gl = np.zeros_like(img)
    gw = wgt[sel] * np.exp(rng.normal(0, 1.2, ng)) * 14.0
    gx = np.clip(px[sel].astype(int), 0, W * S - 1); gy = np.clip(py[sel].astype(int), 0, H * S - 1)
    np.add.at(gl, (gy, gx), gw)
    return img.astype(F32), gl.astype(F32), hg


def render(sid='s092'):
    sys.path.insert(0, HERE)
    cp, bp = enceladus_maps()
    cam = B.ortho_cam((1.0, 0.0, 0.0), -8.0, OW, 0.5, 0.5)
    to_sun = lib.norm(B.cam_dir(cam, -0.62, -0.22, -0.75))
    centre = B.cam_dir(cam, -0.10, 1.30, 0.0)
    pole = (0.05, -0.80, 0.42)
    Rm, eul = moon_rot(pole, float(os.environ.get('SPIN', 20.0)), cam)
    sat_c = B.cam_dir(cam, 8.5, -6.4, -8.0)
    samples = 80 if B.QUICK else 320
    cfg = dict(w=W * S, h=H * S, samples=samples, denoise=False, adaptive=False, camera=cam.blender_dict(),
               sun=dict(to_sun=to_sun.tolist(), strength=PI * 0.95, angle=0.3),
               fill=dict(strength=PI * float(os.environ.get('SSHINE', 0.075)), to_light=lib.norm(B.cam_dir(cam, -0.25, -0.85, 0.45)).tolist(), color=(0.90, 0.89, 0.88)),
               objects=[
                   dict(kind='surf', name='enc', center=centre.tolist(), radius=RMOON, rot=eul.tolist(), tex=cp, bump=bp, bump_strength=1.0, bump_dist=0.05,
                        rough=0.75, spec=0.10, seg=512, rings=256, noise_bump=[(450.0, 0.01)], grain=[(300.0, 0.02)]),
                   dict(kind='gas2', name='saturn', center=sat_c.tolist(), radius=9.0, rot=[0, 0, 0], tex=B.tp('../../sol/tex/sat3.png') if False else os.path.join(lib.OUTDIR, 'work', 'sol', 'tex', 'sat3.png'),
                        limb_a=0.55, limb_p=0.5, wrap_w=0.22, wrap_gain=0.12, ambient=0.002, haze_gain=0.5, haze_p=3.0,
                        haze_color=(0.80, 0.72, 0.55, 1), seg=512, rings=256),
               ])
    r = B.cached_bl(cfg, sid)
    lin = r[..., :3].copy()
    pl, gl, hg = plumes(cam, Rm, centre, RMOON, to_sun)
    print('plume hg', hg, 'max', float(pl.max()))
    gain = float(os.environ.get('PLG', 1.0))
    pls = ndi.gaussian_filter(pl, 1.1) * 1.6 + ndi.gaussian_filter(pl, 3.5) * 1.6 + ndi.gaussian_filter(pl, 12.0) * 2.0
    plum = (pls * 0.00045 * gain)[..., None] * np.array([0.90, 0.96, 1.0], F32)
    spark = ndi.gaussian_filter(gl, 0.8) * 0.03 * gain
    lin = lin + plum + spark[..., None] * np.array([0.92, 0.97, 1.0], F32)
    st = B.starlayer(9201, n=3600, fmin=0.0015, fmax=0.12, slope=1.12)
    lum = lib.luma(lin) + r[..., 3] * 0.5
    guard = 1 - lib.smoothstep(0.01, 0.12, lib.blur(lum, 9 * S))
    lin = lin + st * (1 - r[..., 3:4]) * guard[..., None] * 0.9
    lin = lib.bloom(lin, thresh=0.5, sigmas=(2.0, 8.0, 24.0), amount=(0.06, 0.05, 0.04))
    B.finish_lin(lin, sid, exposure=float(os.environ.get('EXPO', 1.6)), vig=0.15, seed=92)


if __name__ == '__main__':
    render('s092')
