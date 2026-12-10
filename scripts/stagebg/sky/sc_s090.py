"""s090 DUSK CONJUNCTION, director's version (2026-12-10).

Twenty minutes after sunset over a calm sea: the glow still orange on the horizon, the sky going from pale teal to
deep blue, a thin crescent Moon with earthshine and two bright planets strung along the line the Sun took.
Headlands are plain dark shapes because at this hour a camera sees them that way.

    python scripts/stagebg/render.py s090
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

F32 = np.float32
W, H = ps.W, ps.H


def moon(cx, cy, r, sun_dir, phase=0.14, seed=9):
    """thin crescent with earthshine. sun_dir = unit vector (dx, dy) in the image pointing at the Sun."""
    pad = int(r * 6)
    yy, xx = np.mgrid[-pad:pad + 1, -pad:pad + 1].astype(F32)
    rr = np.hypot(xx, yy) / r
    disc = 1 - ps.smoothstep(0.985, 1.015, rr)
    z = np.sqrt(np.clip(1 - rr * rr, 0, 1))
    u = xx / r * sun_dir[0] + yy / r * sun_dir[1]              # toward the Sun, in the plane of the sky
    k = math.cos(math.pi * (1 - phase))                         # Sun is almost behind the Moon
    s = math.sqrt(max(1 - k * k, 0))
    lit = np.clip(u * s + z * k, 0, 1) ** 0.8                   # Lambert term for a Sun far off-axis
    tex = ps.fnoise2(xx.shape, seed, beta=2.6, lmin=3, lmax=r * 1.6)
    mare = 1 - 0.35 * ps.smoothstep(0.2, 1.1, tex)
    img = disc * (2.6 * lit * mare + 0.020 * mare * (0.6 + 0.4 * z))
    return img.astype(F32), pad


def render(sid="s090", seed=90):
    cam = ps.Cam(horizon=0.635, vfov=80.0)
    yh = int(round(cam.yh))
    yy, xx = np.mgrid[0:H, 0:W].astype(F32)
    e = np.clip(cam.elev_rows(), 0, None)[:, None] * np.ones((1, W), F32)
    xs = 0.30 * W                                              # the Sun went down here
    az = np.exp(-((xx - xs) / (0.85 * W)) ** 2)
    sky = (np.array([0.0060, 0.0120, 0.0400], F32)[None, None, :]
           + np.array([0.0200, 0.0550, 0.1200], F32)[None, None, :] * np.exp(-e / 0.45)[..., None]
           + np.array([0.0500, 0.1000, 0.1000], F32)[None, None, :] * (np.exp(-e / 0.17) * (0.6 + 0.4 * az))[..., None]
           + np.array([0.5000, 0.2400, 0.0600], F32)[None, None, :] * (np.exp(-e / 0.070) * (0.35 + 0.65 * az))[..., None]
           + np.array([0.6000, 0.1600, 0.0200], F32)[None, None, :] * (np.exp(-e / 0.028) * az ** 2)[..., None])
    lin = sky.astype(F32)
    st = ps.stars(seed + 3, n=1500, ymax=int(0.36 * H), fmax=0.4)
    lin += st * (0.6 * (1 - ps.smoothstep(0.14, 0.36, yy / H)))[..., None]
    # a few thin cloud bars low in the glow: dark against it, edged pink where the light still reaches
    n1 = ps.fnoise2((H, W), seed + 10, beta=2.4, lmin=10, lmax=900, aniso=(1.0, 14.0))
    n2 = ps.fnoise2((H, W), seed + 11, beta=2.6, lmin=60, lmax=1400, aniso=(1.0, 5.0))
    band = np.exp(-((e - 0.105) / 0.055) ** 2)
    cl = ps.smoothstep(0.75, 1.55, n1 + 0.7 * n2) * band
    edge = np.clip(ndi.gaussian_filter(cl, (5, 2)) - ndi.gaussian_filter(np.roll(cl, -7, axis=0), (5, 2)), 0, 1)
    lin = lin * (1 - 0.62 * cl[..., None]) + np.array([0.030, 0.022, 0.040], F32) * (0.62 * cl[..., None])
    lin += np.array([0.55, 0.17, 0.13], F32) * (edge * (0.4 + 0.6 * az))[..., None] * 0.9
    # Moon and planets along the ecliptic, which climbs to the right from the sunset point
    mx, my, mr = 0.735 * W, 0.150 * H, 27.0
    sd = np.array([xs - mx, (yh + 240) - my])
    sd = sd / np.hypot(*sd)
    mimg, pad = moon(mx, my, mr, sd, seed=seed + 20)
    y0, x0 = int(my) - pad, int(mx) - pad
    disc = (mimg > 0)[..., None]
    sub = lin[y0:y0 + mimg.shape[0], x0:x0 + mimg.shape[1]]
    sub[...] = sub * (1 - 0.0 * disc) + mimg[..., None] * np.array([1.0, 0.96, 0.88], F32)
    glow = ndi.gaussian_filter(np.pad(mimg, 0), 22.0)
    lin[y0:y0 + mimg.shape[0], x0:x0 + mimg.shape[1]] += glow[..., None] * np.array([0.9, 0.9, 1.0], F32) * 0.9
    pl = ps.stars(seed + 4, n=0, fmax=40.0, bright=[(0.455, 0.292, 26.0), (0.585, 0.222, 7.0), (0.20, 0.07, 0.9), (0.88, 0.33, 0.7)])
    lin += pl * np.array([1.0, 0.97, 0.90], F32)
    # land: a far low coast on the left, a nearer headland with a stack on the right
    far = 10 + 9 * ps.fnoise1(W, seed + 30, beta=2.8, lmin=120, lmax=2400) + 3 * ps.fnoise1(W, seed + 31, beta=2.0, lmin=10, lmax=120)
    far = np.maximum(far, 0) * ps.smoothstep(0.62 * W, 0.05 * W, np.arange(W, dtype=F32))
    xn = np.arange(W, dtype=F32)
    head = (150 * ps.smoothstep(0.52 * W, 0.92 * W, xn) ** 1.4 * (1 + 0.10 * ps.fnoise1(W, seed + 32, beta=2.4, lmin=30, lmax=500))
            + 7 * ps.fnoise1(W, seed + 33, beta=1.8, lmin=6, lmax=80) * ps.smoothstep(0.50 * W, 0.70 * W, xn))
    stack = (44 * np.exp(-(np.abs(xn - 0.47 * W) / 26.0) ** 2.6) * (1 + 0.16 * ps.fnoise1(W, seed + 34, beta=2.0, lmin=4, lmax=40))
             + 20 * np.exp(-(np.abs(xn - 0.405 * W) / 15.0) ** 2.4))
    m_far = ps.smoothstep(-1.0, 1.0, yy - (yh - far)[None, :]) * (far > 0.5)[None, :]
    m_near = ps.smoothstep(-1.0, 1.0, yy - (yh + 6 - np.maximum(head, stack))[None, :]) * (np.maximum(head, stack) > 1.0)[None, :]
    lin = lin * (1 - m_far[..., None]) + np.array([0.030, 0.022, 0.030], F32) * m_far[..., None]
    lin = lin * (1 - m_near[..., None]) + np.array([0.0050, 0.0050, 0.0080], F32) * m_near[..., None]
    lin = ps.water_reflect(lin, yh + 6, fade=(0.62, 0.03), seed=seed + 40, streaks=0.26, smear=(3, 12, 36, 100))
    out_path = os.path.join(ps.OUT, sid + '.png')
    ps.finish(lin, out_path, exposure=1.0, white_mix=0.45, sat=1.10, vignette=0.22, grain=0.009, seed=seed,
              band=(0.45, 0.65, 0.25))
    print('wrote', out_path, flush=True)
    return out_path


if __name__ == "__main__":
    render(sys.argv[1] if len(sys.argv) > 1 else "s090")
