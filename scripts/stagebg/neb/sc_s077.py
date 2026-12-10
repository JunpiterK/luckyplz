"""s077 California Nebula (NGC 1499): a long, faint, filamentary Halpha band across the upper half, a sharp
'coastline' edge on one side that fades slowly on the other, lanes running along the band, Menkib with a small blue
halo at the lower end, rich Perseus star field.  Deliberately soft and low-contrast."""
import numpy as np
from scipy import ndimage as ndi
from base import *
import base
from lib_nebB import *

P0 = np.array([1110.0, 90.0])
P1 = np.array([150.0, 1300.0])
A = (P1 - P0) / np.hypot(*(P1 - P0))
N = np.array([-A[1], A[0]]) * -1.0          # across, + toward lower right
ANG = float(np.arctan2(A[0], A[1]))         # angle off vertical


def render(sid="s077", seed=77, quiet=False):
    T0 = Timer()
    yy, xx = grid()
    v = yy / H
    L = float(np.hypot(*(P1 - P0)))
    t = ((xx - P0[0]) * A[0] + (yy - P0[1]) * A[1]) / L
    s = (xx - P0[0]) * N[0] + (yy - P0[1]) * N[1]
    # --- coastline: displaced edge, crisp
    coast = 70 * fnoise((H, W), 2.5, seed + 1, fmin=1 / 900, fmax=1 / 120) + 20 * fnoise((H, W), 2.2, seed + 2, fmin=1 / 160, fmax=1 / 24) \
        + 5 * fnoise((H, W), 1.8, seed + 3, fmin=1 / 30, fmax=1 / 4)
    s2 = s + coast
    e0 = -120.0
    edge = 1.0 / (1.0 + np.exp(-(s2 - e0) / 7.0))
    prof = edge * (0.30 + 0.70 * np.exp(-np.maximum(s2 - e0, 0) / 110.0)) * np.exp(-np.maximum(s2 - e0, 0) / 330.0)
    # width of the band varies along its length
    wv = 1 + 0.35 * fnoise((H, W), 3.0, seed + 4, fmin=1 / 1500, fmax=1 / 400)
    prof = prof * np.exp(-np.maximum(s2 - e0, 0) * 0.0) * wv
    win = smoothstep(-0.10, 0.06, t) * (1 - smoothstep(0.86, 1.06, t))
    win = win * (0.7 + 0.5 * smoothstep(-1, 1, fnoise((H, W), 3.0, seed + 5, fmin=1 / 1500, fmax=1 / 300)))
    env = prof * win
    T0.lap("shape")

    # --- structure: long filaments parallel to the band, cross filaments, soft lumps
    ln = lognoise(seed + 10, amp=0.38, fine=0.0, mid=0.08)
    fpar = filaments(seed + 11, rot=-ANG, aniso=6.0, sharp=0.30, patch=0.6)
    fpar2 = filaments(seed + 12, rot=-ANG + 0.25, aniso=4.5, sharp=0.28, patch=0.7)
    fcr = filaments(seed + 13, rot=-ANG + 1.3, aniso=3.0, sharp=0.28, patch=0.9)
    fil = 0.45 * fpar + 0.35 * fpar2 + 0.18 * fcr
    I = env * np.exp(ln) * (0.38 + 1.25 * fil)
    # faint broad halo around the whole band
    halo = np.exp(-np.maximum(np.abs(s - 60) - 120, 0) / 260.0) * win * 0.10 * np.exp(0.7 * ln)
    I = I + halo * (0.6 + 0.6 * fpar)
    # lanes of foreground dust, parallel to the band and across it
    lane = lanes_tau(seed + 14, amp=0.9, rot=-ANG, aniso=5.0, width=0.8, patchy=0.5) + lanes_tau(seed + 15, amp=0.6, rot=-ANG + 1.2, aniso=3.0, width=1.0, patchy=0.6)
    I = I * np.exp(-lane)
    I = I * (1 - 0.55 * smoothstep(0.58, 0.85, v))
    I = ndi.gaussian_filter(np.tanh(I / 0.80) * 0.80, 0.8)
    gas = R("red", I * 1.15) * (I * 0.80)[None]
    T0.lap("gas")

    # --- Menkib: blue star with a small reflection haze at the lower end of the band
    MX, MY = 700, 1420
    r = np.hypot(xx - MX, yy - MY)
    fr = fan(seed + 20, MX, MY, along=4.0, fmin=1 / 300, fmax=1 / 8)
    rb = (0.20 / (1 + (r / 60.0) ** 1.5) + 0.06 * np.exp(-(r / 340.0) ** 1.1)) * np.exp(0.35 * ln) * (0.95 + 0.05 * fr)
    refl = R("blue", rb * 1.1) * (rb * 0.6)[None]
    # broad faint dust (brown-grey translucent) drifting across the field: gives depth + lower-third structure
    dust_n = multi((H, W), seed + 30, [(3.0, 1 / 1400, 1 / 140, 1.0), (2.4, 1 / 340, 1 / 30, 0.45)])
    dust_t = 0.50 * smoothstep(0.2, 1.4, dust_n + 0.5 * fnoise((H, W), 2.0, seed + 31, fmin=1 / 700, fmax=1 / 20, aniso=(2.6, 1.0), rot=-ANG))
    Td = np.exp(-dust_t).astype(F32)
    T3 = dust_T(Td, red=(0.9, 1.0, 1.2))
    img = (gas + refl) * T3
    img = img + np.array([0.30, 0.17, 0.12], F32)[:, None, None] * (0.020 * dust_t * np.exp(0.5 * ln))[None]
    img = img + lower_haze(seed + 40, y0=0.6, col=(0.40, 0.08, 0.10), amp=0.040)
    T0.lap("compose")

    # --- stars: Perseus, rich, plus a loose cluster
    dens = milky_density(seed + 50, lo=0.65, hi=1.0, angle=0.9)
    bright = [(MX / W, MY / H, 70.0, (0.78, 0.86, 1.0)), (0.88, 0.065, 8.0, (1.0, 0.88, 0.7)), (0.14, 0.085, 6.0, (0.85, 0.9, 1.0)),
              (0.42, 0.14, 4.0, None), (0.70, 0.31, 4.5, (1.0, 0.9, 0.78)), (0.08, 0.35, 5.0, None), (0.92, 0.42, 4.0, (0.85, 0.9, 1.0)),
              (0.30, 0.52, 3.6, None), (0.55, 0.075, 3.5, None), (0.80, 0.52, 3.2, None)]
    cl = [(300, 380, 90, 70, 1.0)]
    stars = sky(seed, T3[1] * 0 + Td, n=115000, bright=bright, density=dens, gain=1.9, slope=1.85, fmin=0.022, spike_thr=18.0,
                fade=(0.6, 0.95, 0.6), cluster=cl)
    T0.lap("stars")
    lin = img + stars
    enc = finish_scene(lin, sid, target=0.125, cap=[(0.43, 0.66, 0.50)], quiet=quiet, sat=1.0)
    T0.lap("finish")
    return enc


if __name__ == "__main__":
    render()
