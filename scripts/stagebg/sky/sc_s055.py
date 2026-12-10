"""s055 CORONA AURORA, director's version (2026-12-10).

Standing under the aurora and looking up toward the magnetic zenith: every curtain is seen from below, so its rays
(which follow the field lines) appear to burst out of one point. Nothing radial is drawn - the same curtain
model as the other aurora scenes is simply looked at from underneath. Treetops close the bottom of the frame.

    python scripts/stagebg/render.py s055
"""
import math
import os
import sys
import time

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import photoscape as ps

F32 = np.float32
W, H = ps.W, ps.H
DIP = -12.0                                           # ray tops lean away: the camera faces the magnetic zenith


def render(sid="s055", seed=55):
    t0 = time.time()
    cam = ps.Cam(horizon=1.4175, vfov=80.0)           # optical axis 57 deg up; frame spans ~17..97 deg elevation
    ends = lambda t: ps.smoothstep(0.0, 0.12, t) * (1 - ps.smoothstep(0.88, 1.0, t))
    specs = [
        dict(pts=[(-420, 70), (-160, 38), (0, 24), (150, 30), (420, 76)], seed=1, bright=0.50, violet=0.10, pink=0.30),
        dict(pts=[(-210, -90), (-70, -24), (0, 18), (42, 62), (24, 112), (-60, 164), (-230, 226)], seed=2, bright=0.42, violet=0.16, pink=0.22),
        dict(pts=[(310, -130), (124, -34), (22, 14), (-18, 72), (62, 142), (270, 204)], seed=3, bright=0.38, violet=0.06, pink=0.34),
        dict(pts=[(-520, 250), (-130, 205), (190, 220), (600, 300)], seed=4, bright=0.26, violet=0.04, pink=0.16),
    ]
    lin_au = np.zeros((H, W, 3), F32)
    for sp in specs:
        lay = ps.curtain(cam, sp['pts'], seed=seed * 10 + sp['seed'], bright=sp['bright'], hs=(11, 34), tail=(0.16, 85.0),
                         dip=DIP, wiggle=((50, 7.0), (13, 1.4), (3.5, 0.3)), ray=(0.9, 9.0), ray_depth=0.78,
                         pink=sp['pink'], red=0.04, violet=sp['violet'], hi_scale=85.0, env=ends, quiet=True)
        lin_au += ps.colorize(lay, soft=(2.2, 2.2), glow=(30, 0.32))
        print('curtain', sp['seed'], '%.0fs' % (time.time() - t0), flush=True)
    BASE = 2.2
    yy, xx = np.mgrid[0:H, 0:W].astype(F32)
    v = yy / H
    sky = (np.array([0.0030, 0.0052, 0.0130], F32)[None, None, :] * (1 + 0.6 * v)[..., None]) * BASE
    st = ps.stars(seed + 5, n=6500, slope=1.35, fmin=0.004, fmax=2.0,
                  bright=[(0.14, 0.08, 1.8), (0.86, 0.33, 1.4), (0.70, 0.52, 1.0), (0.10, 0.44, 1.1)]) * BASE
    fall = (1 - 0.86 * ps.smoothstep(0.34, 0.70, v))[..., None]        # keep the playfield's lower half dark
    lin_au = lin_au * 0.36 * fall
    lin = sky + lin_au + st * (1.0 / (1.0 + 4.0 * ps.luma(lin_au)[..., None]))
    # treetops seen from below: tall near spires at the sides, lower ones across the middle
    xs = np.arange(W)
    side = 0.30 + 0.70 * np.clip(np.abs(xs - W * 0.52) / (W * 0.50), 0, 1) ** 1.3
    far = ps.tree_line(W, seed + 11, base=0.0, height=260.0, density=0.95) * (0.55 + 0.45 * side)
    near = ps.tree_line(W, seed + 12, base=0.0, height=470.0, density=0.60) * side ** 1.2
    hgt = 0.30 * H
    top_far = H - hgt * 0.42 - far
    top_near = H - hgt * 0.10 - near
    m_far = ps.smoothstep(-1.2, 1.2, yy - top_far[None, :])
    m_near = ps.smoothstep(-1.2, 1.2, yy - top_near[None, :])
    lin = lin * (1 - m_far[..., None]) + np.array([0.0014, 0.0026, 0.0030], F32)[None, None, :] * BASE * m_far[..., None]
    lin = lin * (1 - m_near[..., None]) + np.array([0.0007, 0.0012, 0.0015], F32)[None, None, :] * BASE * m_near[..., None]
    out_path = os.path.join(ps.OUT, sid + '.png')
    ps.finish(lin, out_path, exposure=1.0, white_mix=0.50, sat=1.03, vignette=0.24, grain=0.010, seed=seed,
              band=(0.45, 0.65, 0.24))
    print('wrote', out_path, '%.0fs' % (time.time() - t0), flush=True)
    return out_path


if __name__ == "__main__":
    render(sys.argv[1] if len(sys.argv) > 1 else "s055")
