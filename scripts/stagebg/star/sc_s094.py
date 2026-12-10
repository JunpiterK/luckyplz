"""s094 MIRA'S TAIL, director's version (2026-12-10), built with the nebula toolkit (neb/dirlib).

Mira is a red giant ploughing through space at 130 km/s. Ultraviolet cameras found what no one expected: a bow
shock ahead of it and a 13-light-year wake of its own cast-off gas behind, like a comet's. The wake here is a
streaky, clumpy ribbon that meanders, widens and fades - turbulence stretched along the flow - and the shock is
a thin paraboloid seen edge-on.

    python scripts/stagebg/render.py s094
"""
import os
import sys

import numpy as np
from scipy import ndimage as ndi

HERE = os.path.dirname(os.path.abspath(__file__))
NEB = os.path.join(os.path.dirname(HERE), 'neb')
if NEB not in sys.path:
    sys.path.insert(0, NEB)
from dirlib import *        # noqa: F401,F403
import dirlib as dl

UV = np.array([0.46, 0.70, 1.00], F32)


def render(sid="s094", seed=94, quiet=False):
    T0 = Timer()
    H, W = HH, WH
    xx, yy = dl.grid()
    v = yy / H
    lo1 = fnoise((H, W), 2.8, seed + 1, fmin=1 / 1500, fmax=1 / 260)
    head = np.array([0.285 * W, 0.135 * H])
    end = np.array([0.690 * W, 0.540 * H])
    L = float(np.linalg.norm(end - head))
    a = (end - head) / L
    dx, dy = xx - head[0], yy - head[1]
    p = dx * a[0] + dy * a[1]                      # down the wake
    q = -dx * a[1] + dy * a[0]                     # across it
    # the wake's centre line wanders more the farther it gets from the star
    N = 4096
    wav = fnoise((8, N), 2.6, seed + 2, fmin=1 / 1400, fmax=1 / 180)[0]
    knot = fnoise((8, N), 2.0, seed + 3, fmin=1 / 420, fmax=1 / 40)[0]
    pi_ = np.clip(p, 0, N - 1).astype(int)
    grow = smoothstep(40.0, 700.0, p)
    q0 = 46.0 * wav[pi_] * grow
    qq = q - q0
    sig = 22.0 + 0.105 * np.clip(p, 0, None)
    along = smoothstep(-6.0, 70.0, p) * np.exp(-np.clip(p, 0, None) / 440.0) * (1 - smoothstep(0.45 * L, 1.0 * L, p))
    # turbulence stretched along the flow: read one noise texture in wake coordinates, squeezed across
    tex = fnoise((1024, 1024), 2.3, seed + 5, fmin=1 / 300, fmax=1 / 3)
    tex2 = fnoise((1024, 1024), 2.0, seed + 6, fmin=1 / 90, fmax=1 / 3)
    n1 = ndi.map_coordinates(tex, [(qq * 0.55 + 300.0) % 1024, (p / 3.2) % 1024], order=1, mode='wrap')
    n2 = ndi.map_coordinates(tex2, [(qq * 1.0 + 100.0) % 1024, (p / 2.2 + 400.0) % 1024], order=1, mode='wrap')
    tur = np.exp(0.70 * n1 + 0.22 * n2 + 0.60 * knot[pi_])
    prof = np.exp(-(qq / sig) ** 2) + 0.42 * np.exp(-((np.abs(qq) - 1.05 * sig) / (0.30 * sig)) ** 2) * np.exp(-np.clip(p, 0, None) / 260.0)
    tail = along * prof * tur
    tail = 0.55 * tail + 0.45 * ndi.gaussian_filter(tail, 7.0)
    sheath = np.exp(-(q / (66.0 + 0.16 * np.clip(p, 0, None))) ** 2) * smoothstep(-40.0, 30.0, p) * np.exp(-np.clip(p, 0, None) / 230.0)
    # bow shock: a paraboloid seen from the side - bright nose, fading wings; a fainter second front inside it
    def bow(d0, rc, wd, reach):
        f = p + d0 - q * q / (2.0 * rc)
        g = np.sqrt(1.0 + (q / rc) ** 2)                                  # turns distance along p into distance to the curve
        return np.exp(-((f / g) / wd) ** 2) * np.exp(-(np.abs(q) / reach) ** 2.2)

    wob = dl.lognormal(seed + 8, sigma=0.28, warp=4.0, bands=((2.4, 1 / 220, 1 / 22, 1.0),))
    shock = (0.95 * bow(58.0, 84.0, 6.0, 92.0) + 0.35 * bow(38.0, 60.0, 8.0, 60.0)) * wob
    shock = 0.6 * shock + 0.4 * ndi.gaussian_filter(shock, 5.0) + 0.5 * ndi.gaussian_filter(shock, 16.0)
    inside = smoothstep(-6.0, 10.0, p + 58.0 - q * q / (2.0 * 84.0)) * np.exp(-(np.abs(q) / 150.0) ** 2) * np.exp(-np.clip(p + 58.0, 0, None) / 170.0)
    X = 0.21 * tail + 0.040 * sheath * (0.7 + 0.3 * wob) + 0.27 * shock + 0.040 * inside
    light = UV[:, None, None] * X[None] + np.array([1.0, 1.0, 1.0], F32)[:, None, None] * (0.45 * X ** 2)[None]
    # the giant itself: a warm glow around the star (the star is added with the others below)
    rr = np.hypot(dx, dy)
    light += np.array([1.00, 0.46, 0.20], F32)[:, None, None] * (0.22 * np.exp(-(rr / 26.0) ** 1.3) + 0.030 * np.exp(-rr / 70.0))[None]
    T0.lap("wake")
    tau = dl.dust_noise(seed + 30, level=0.80, soft=1.5, tau=1.0, warp=9.0, aniso=(1.0, 2.0), rot=0.7).astype(F32)
    mw = 0.0050 * dl.lognormal(seed + 31, sigma=0.45, warp=9.0)
    img = dl.compose(mw, None, tau * 0.6, None, extra=light, ha_col=np.array([0.80, 0.84, 1.00], F32))
    img *= (1 - 0.93 * smoothstep(0.54, 0.72, v))[None]
    T0.lap("compose")
    bright = [(head[0] / W, head[1] / H, 15.0, (1.0, 0.60, 0.34)), (0.90, 0.060, 11.0, (0.88, 0.93, 1.0)), (0.60, 0.13, 3.2, (1.0, 0.84, 0.62)),
              (0.12, 0.44, 3.4, (1.0, 0.82, 0.60)), (0.92, 0.30, 3.6, None), (0.20, 0.60, 2.8, None), (0.86, 0.47, 2.6, (0.80, 0.88, 1.0))]
    dens = np.clip(0.9 + 0.2 * lo1, 0.4, 1.0)
    st = dl.stars(seed, tau, n=100000, gain=1.0, bright=bright, density=dens)
    T0.lap("stars")
    enc = dl.done(img, st, sid, target=0.092, sat=1.04, desat=0.08, quiet=quiet)
    T0.lap("finish")
    return enc


if __name__ == "__main__":
    render(sys.argv[1] if len(sys.argv) > 1 else "s094")
