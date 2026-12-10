# -*- coding: utf-8 -*-
"""s084 OCEAN WORLD MOONS.  Blender Cycles: a planet with no land, ocean colour fields + glinting seas under a
swirling cloud shell (own weather map), blue limb haze; a large pale cratered moon crossing the lower-left limb and a
small dark moon beyond the upper right."""
import math
import os
import sys

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import lib
import lib_solB as B
from lib import S, W, H

PI = math.pi
F32 = np.float32


def ocean_maps(seed=84):
    cp, hp, op, lp = B.tp('oc84_c.png'), B.tp('oc84_h.png'), B.tp('oc84_o.png'), B.tp('oc84_l.png')
    if all(os.path.exists(p) for p in (cp, hp, op, lp)) and not os.environ.get('SOLB_FRESH'):
        return cp, hp, op, lp
    h, w = 2048, 4096
    D = B.sphere_dirs(h, w)
    nz = B.N3(seed)
    g1 = nz.fbm(D, 6, 2.0)
    g2 = B.N3(seed + 1).fbm(D, 6, 7.0)
    g3 = B.N3(seed + 2).fbm(D, 6, 28.0)
    lat = np.arcsin(D[..., 2])
    deep = np.array([0.012, 0.075, 0.26], F32)
    mid = np.array([0.018, 0.17, 0.40], F32)
    shallow = np.array([0.03, 0.34, 0.50], F32)
    t = np.clip(0.55 * (g1 - 0.5) * 2.0 + 0.35 * (g2 - 0.5) * 2.0 + 0.5, 0, 1)
    a = B.smoothstep(0.30, 0.62, t)[..., None]
    b = B.smoothstep(0.62, 0.90, t)[..., None]
    col = deep * (1 - a) + mid * a
    col = col * (1 - b) + shallow * b
    # phytoplankton-like swirls: thin turquoise filaments following a stretched warp
    sw = B.N3(seed + 3).fbm(D * np.array([1.0, 1.0, 3.0], F32), 6, 6.0)
    fil = B.smoothstep(0.58, 0.70, sw) * B.smoothstep(0.40, 0.62, g1)
    col = col * (1 - 0.5 * fil[..., None]) + np.array([0.05, 0.42, 0.45], F32) * 0.5 * fil[..., None]
    col = col * (0.88 + 0.24 * g3[..., None])
    # polar caps slightly paler (sea ice haze)
    pol = B.smoothstep(1.15, 1.45, np.abs(lat))[..., None]
    col = col * (1 - 0.6 * pol) + np.array([0.72, 0.80, 0.86], F32) * 0.6 * pol
    # swell pattern for the bump / glint breakup
    sw2 = B.N3(seed + 4).fbm(D * np.array([1.0, 1.0, 1.0], F32), 6, 110.0)
    hh = np.clip(0.5 + 0.5 * (sw2 - 0.5) * 2, 0, 1)
    B.save_rgb8(cp, np.clip(col, 0, 1))
    B.save_gray16(hp, hh)
    B.save_rgb8(op, np.ones((8, 16, 3), F32))
    B.save_rgb8(lp, np.zeros((8, 16, 3), F32))
    return cp, hp, op, lp


def cloud_map():
    import tex2
    return tex2.earth_clouds2(seed=8400, name='oc84_cloud.png')


def render(sid='s084'):
    import scenes
    from sc_s068 import moon_map
    cp, hp, op, lp = ocean_maps()
    cl = cloud_map()
    m1c, m1b = moon_map('m84a', 841, 6200, (0.84, 0.82, 0.78), (0.56, 0.54, 0.52), (0.006, 0.12), slope=1.8)
    m2c, m2b = moon_map('m84b', 842, 3000, (0.26, 0.23, 0.21), (0.12, 0.11, 0.10), (0.008, 0.15))
    import atmo
    P = atmo.default_params()
    tx = dict(tex=cp, ocean=op, height=hp, lights=lp, clouds=cl)
    cam = B.ortho_cam((1.0, 0.0, 0.0), -14.0, 3.0, 0.5, 0.5)
    to_sun = B.cam_dir(cam, -0.62, 0.42, 0.66)
    Pc = B.cam_dir(cam, 0.0, 1.50, 0.0)
    rad = 1.22
    objs = scenes.earth_objects(tx, P, rot=[float(os.environ.get('OTILT', 92)), 0, 140], lights_gain=0.0, tw_gain=0.012, ocean_tex_gain=1.0, ocean_rough=0.34, ocean_spec=0.34, tw_w=0.1,
                                cloud_kw=dict(lo=float(os.environ.get('CLO', 0.48)), hi=float(os.environ.get('CHI', 0.80)), a1=0.30, a2=0.16, a3=0.05, bump=0.8))
    for o in objs:
        o['center'] = Pc.tolist()
        o['radius'] = rad * (1.0016 if o['kind'] == 'cloud' else 1.0)
        o['bump_strength'] = 0.18 if o['kind'] == 'earth' else o.get('bump_strength', 0.4)
    objs.append(dict(kind='rim', name='orim', center=Pc.tolist(), radius=rad, shell=1.07, hs=0.016, q=7.0, inside=0.10, lit_k=1.3, lit_b=0.18,
                     gain=1.0, color=(0.30, 0.55, 1.0, 1), boost=1.2))
    mpos1 = B.cam_dir(cam, -1.02, 0.52, 0.55)
    mpos2 = B.cam_dir(cam, 1.20, 2.62, 0.30)
    objs.append(dict(kind='surf', name='moonA', center=mpos1.tolist(), radius=0.30, rot=[90, 0, 70], tex=m1c, bump=m1b, bump_strength=1.0, bump_dist=0.03,
                     rough=0.9, spec=0.05, seg=256, rings=128, noise_bump=[(300.0, 0.04)]))
    objs.append(dict(kind='surf', name='moonB', center=mpos2.tolist(), radius=0.10, rot=[90, 0, 10], tex=m2c, bump=m2b, bump_strength=1.0, bump_dist=0.03,
                     rough=0.9, spec=0.05, seg=160, rings=80, noise_bump=[(300.0, 0.04)]))
    samples = 80 if B.QUICK else 300
    cfg = dict(w=W * S, h=H * S, samples=samples, denoise=True, camera=cam.blender_dict(),
               sun=dict(to_sun=lib.norm(to_sun).tolist(), strength=PI, angle=0.5), objects=objs)
    cfg['camera']['near'] = 0.01
    r = B.cached_bl(cfg, sid)
    lin = r[..., :3]
    lin = lib.bloom(lin, thresh=0.6, amount=(0.06, 0.05, 0.04))
    st = B.starlayer(8401, n=4200, fmin=0.0015, fmax=0.10, slope=1.15)
    lum = lib.luma(r[..., :3]) + r[..., 3]
    guard = 1 - lib.smoothstep(0.02, 0.25, lib.blur(lum, 8 * S))
    lin = lin + st * (1 - r[..., 3:4]) * guard[..., None] * 1.0
    B.finish_lin(lin, sid, exposure=float(os.environ.get('EXPO', 1.4)), vig=0.15, sat=1.05, seed=84)


if __name__ == '__main__':
    render('s084')
