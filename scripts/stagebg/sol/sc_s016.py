# -*- coding: utf-8 -*-
"""s016 EARTHRISE, director's pass (2026-12-10): the Blender Earth is kept, the lunar ground is replaced.

    python sc_s016.py [out.png] [--fresh]

The first lunar ground was a field of identical black discs. This one is a crater height field with a real
size distribution and generations (craterlib.py), lit by a low Sun from the same side that lights the Earth,
with cast shadows, seen from 70 km up so the craters flatten into ellipses toward the curved limb.
The Earth plate comes from the family's Blender scene (sol/render.py s016); it is rendered once and cached.
"""
import math
import os
import shutil
import subprocess
import sys

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import craterlib as cl
ps = cl.ps

F32 = np.float32
WORK = os.path.join(ps.OUT, 'work', 'photoscape')
PLATE = os.path.join(WORK, 's016_blender_plate.png')
R_MOON, ALT = 1737.4, 70.0


def plate():
    """600x1200 Blender render (Earth + old ground). Rendered once, then cached."""
    os.makedirs(WORK, exist_ok=True)
    if not os.path.exists(PLATE):
        master = os.path.join(ps.OUT, 's016.png')
        subprocess.check_call([sys.executable, os.path.join(HERE, 'render.py'), 's016'])
        shutil.copyfile(master, PLATE)
    return np.asarray(Image.open(PLATE).convert('RGB')).astype(F32) / 255


def ground(cam, fresh):
    kpp = 0.105
    shape = (4000, 2300)
    x0, d0 = -shape[1] * kpp / 2, 100.0
    pth = os.path.join(WORK, 's016_ground.npz')
    if not fresh and os.path.exists(pth):
        z = np.load(pth)
        hkm, refl = z['h'], z['r']
    else:
        hkm, fr = cl.crater_field(shape, kpp, seed=1616)
        e, a = math.radians(13.0), math.radians(24.0)
        sun = (-math.cos(e) * math.cos(a), -math.cos(e) * math.sin(a), math.sin(e))   # from the left, a bit behind us
        refl = cl.sun_shade(hkm, fr, kpp, sun, seed=16)
        np.savez(pth, h=hkm, r=refl)
    return cl.ground_view(cam, hkm, refl, kpp, x0, d0, 104.0, 540.0, ALT, R_MOON, nd=2600)


def render(sid='s016', out=None, fresh=False):
    base = plate()
    limb_row = 0.695
    cam = ps.Cam(horizon=0.5, vfov=50.0)
    dip = math.atan(2 * ALT / math.sqrt(2 * R_MOON * ALT))
    pitch = math.atan((limb_row - 0.5) * cam.h / cam.F) - dip
    cam = ps.Cam(horizon=0.5 + math.tan(pitch) * cam.F / cam.h, vfov=50.0)
    mask, dist, refl = ground(cam, fresh)
    lin = refl[..., None] * np.array([1.0, 0.975, 0.94], F32) * 0.86
    # the play area: let the ground fall off gently toward the bottom of the frame
    k = (np.arange(cam.h, dtype=F32) / cam.h)[:, None, None]
    lin = lin * (1.0 - 0.42 * ps.smoothstep(0.80, 1.0, k))
    enc = ps.srgb(np.clip(1.0 - np.exp(-lin * 1.6), 0, 1) / (1.0 - math.exp(-1.6)) * 0.62)
    g2 = Image.fromarray((np.clip(enc, 0, 1) * 255 + 0.5).astype(np.uint8)).resize((600, 1200), Image.LANCZOS)
    a2 = Image.fromarray((mask * 255).astype(np.uint8)).resize((600, 1200), Image.LANCZOS)
    g = np.asarray(g2).astype(F32) / 255
    al = (np.asarray(a2).astype(F32) / 255)[..., None]
    # keep the Blender Earth and sky above the old ground, black below it, then the new ground on top
    rows = (np.arange(1200, dtype=F32) / 1200)[:, None, None]
    top = base * (1.0 - ps.smoothstep(0.610, 0.632, rows))
    img = top * (1 - al) + g * al
    rng = np.random.default_rng(16)
    img = np.clip(img + rng.normal(0, 0.006, img.shape[:2])[..., None] * np.sqrt(np.clip(ps.luma(img), 0.02, 1))[..., None], 0, 1)
    out = out or os.path.join(ps.OUT, sid + '.png')
    Image.fromarray((img * 255 + 0.5).astype(np.uint8)).save(out)
    print('wrote', out, flush=True)
    return out


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    render('s016', args[0] if args else None, '--fresh' in sys.argv)
