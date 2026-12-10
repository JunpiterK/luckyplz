"""s001 HORSEHEAD NEBULA, director's pass (2026-12-10) on top of scene_horsehead.py.

What changed and why (compare with photographs of B33 / IC 434):
  * IC 434 is a curtain: thousands of fine, nearly vertical striations flowing off the ridge, brightest in a band
    just above the dark cloud and fading smoothly upward. The first version had cottony red lumps and a bright
    aura that followed the outline of the head (emission does not know where the silhouette is).
  * the ridge of the dark cloud is a thin glowing line with mist above it.

    python sc_s001.py [sid]      (default writes out/s001.png)
"""
import os
import sys

import numpy as np
from scipy import ndimage as ndi

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
from base import *          # noqa: F401,F403
from nebulib import *       # noqa: F401,F403
import scene_horsehead as hh


def gas_field(seed, sd0, nx, ny):
    """IC 434 as a striated curtain. returns G (0..~0.92) and the smooth envelope g0."""
    H, W = HH, WH
    ey = hh.P["edge_y"]
    yy = (np.arange(H, dtype=F32)[:, None] / H) * np.ones((1, W), F32)
    up = np.maximum(ey + 0.03 - yy, 0)                       # height above the ridge (fraction of the frame)
    dcl = ndi.gaussian_filter(np.maximum(sd0, 0), 14)         # px outside the cloud
    xx = (np.arange(W, dtype=F32)[None, :] / W) * np.ones((H, 1), F32)
    side = 1.0 - 0.30 * smoothstep(0.55, 1.0, np.abs(xx - 0.52) * 2)      # a little dimmer toward the sides
    # bright band above the ridge + long smooth fall-off + a thin mist right at the cloud surface
    g0 = (0.020 + 0.30 * np.exp(-up / 0.30) + 0.40 * np.exp(-up / 0.085)) * side + 0.09 * np.exp(-dcl / (0.020 * H))
    big = multi((H, W), seed + 100, [(3.0, 1 / 1400, 1 / 200, 0.8), (2.6, 1 / 420, 1 / 70, 0.4)])
    big = warp_by(big, seed + 101, 14, fmin=1 / 600, fmax=1 / 150)
    # striations at three widths, all fanning from a point far above the frame
    fan = dict(k=0.22, cx=W * 0.52, cy=-0.6 * H)
    s1 = fan_streaks(H, W, seed + 102, along=16.0, fmin=1 / 360, fmax=1 / 28, beta=1.7, **fan)
    s2 = fan_streaks(H, W, seed + 110, along=30.0, fmin=1 / 90, fmax=1 / 9, beta=1.4, **fan)
    s3 = fan_streaks(H, W, seed + 111, along=46.0, fmin=1 / 26, fmax=1 / 4, beta=1.2, **fan)
    cross = fnoise((H, W), 2.2, seed + 108, fmin=1 / 420, fmax=1 / 40, aniso=(1.0, 3.5))   # faint horizontal banding
    vis = 0.45 + 0.55 * np.clip(g0 / 0.6, 0, 1)
    logf = 0.26 * big + vis * (0.15 * s1 + 0.12 * s2 + 0.065 * s3) + 0.05 * cross
    G = g0 * np.exp(logf)
    # dark dust threads in front of the curtain, mostly along the flow
    lane = fan_streaks(H, W, seed + 106, along=9.0, fmin=1 / 500, fmax=1 / 14, beta=2.0, **fan)
    lane2 = fnoise((H, W), 2.2, seed + 107, fmin=1 / 380, fmax=1 / 12, aniso=(4.0, 1.0), rot=-0.9)
    G = G * np.exp(-(0.20 * smoothstep(1.3, 2.6, lane) + 0.07 * smoothstep(1.7, 2.8, lane2)))
    G = 0.92 * np.tanh(G / 0.92)
    return G.astype(F32), g0


hh.gas_field = gas_field
_dust_layers = hh.dust_layers


def dust_layers(seed, sde, nx, ny, G):
    """same dust, thinner rim: the first version's rim plus bloom read as a ring of fire around the head."""
    T, scat, rim = _dust_layers(seed, sde, nx, ny, G)
    return T, scat, rim * 0.55


hh.dust_layers = dust_layers


def render(sid="s001", **kw):
    return hh.render(sid, **kw)


if __name__ == "__main__":
    render(sys.argv[1] if len(sys.argv) > 1 else "s001")
