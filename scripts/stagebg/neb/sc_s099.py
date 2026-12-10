"""s099 Cat's Paw Nebula (NGC 6334): overlapping wind-blown bubbles with ragged bright rims, red Halpha haze,
blue reflection pockets, dark lanes between the 'pads', dense Scorpius star field, young cluster in the biggest pocket."""
import numpy as np
from scipy import ndimage as ndi
from base import *
import base
from lib_nebB import *

# (cx, cy, r, interior_ha, interior_blue, rim_gain, seed)
BUB = [
    (395, 755, 205, 0.06, 0.95, 1.00, 1),     # pad A  (blue pocket)
    (655, 825, 232, 0.09, 0.00, 1.15, 2),     # pad B  (big, holds the cluster)
    (885, 735, 190, 0.17, 0.00, 1.0, 3),     # pad C
    (238, 500, 118, 0.04, 1.0, 0.85, 4),     # toe 1  (blue)
    (448, 320, 142, 0.20, 0.00, 1.1, 5),     # toe 2
    (705, 290, 132, 0.10, 0.6, 0.95, 6),     # toe 3
    (940, 448, 112, 0.22, 0.00, 0.95, 7),     # toe 4
    (640, 540, 80, 0.04, 0.9, 0.70, 8),      # small bubble in the web between
]


def bubble_fields(seed, wx, wy):
    yy, xx = grid()
    X, Y = xx + wx, yy + wy
    Ha = np.zeros((H, W), F32)
    Bl = np.zeros((H, W), F32)
    for (cx, cy, r, iha, ibl, rg, sd) in BUB:
        rng = np.random.default_rng(seed * 100 + sd)
        dx, dy = X - cx, Y - cy
        th = np.arctan2(dy, dx)
        mod = 1.0
        for k in (2, 3, 5, 8):
            mod = mod + rng.normal(0, 0.10 / (k ** 0.6)) * np.cos(k * th + rng.random() * 6.28)
        d = np.hypot(dx, dy)
        s = d / (r * mod)
        # ragged rim: radial streak texture + angular gate
        gate = fnoise((H, W), 2.2, seed * 7 + sd * 13, fmin=1 / 420, fmax=1 / 40)
        gate = 0.30 + 0.70 * smoothstep(-0.9, 0.9, gate)
        win = 0.085 + 0.03 * np.clip(fnoise((H, W), 2.5, seed * 7 + sd * 13 + 1, fmin=1 / 500, fmax=1 / 80), -1, 1)
        wout = 0.20
        rim = np.where(s < 1.0, np.exp(-((s - 1.0) / win) ** 2), np.exp(-(s - 1.0) / wout) * 0.55) * gate
        veil = smoothstep(1.02, 0.15, s) ** 0.9
        Ha += (rg * rim * 1.0 + iha * veil).astype(F32)
        Bl += (ibl * (np.exp(-(s / 0.78) ** 2) * 0.9 + 0.5 * rim * np.exp(-np.maximum(1 - s, 0) / 0.2) * (s < 1.0))).astype(F32)
    return Ha, Bl


def render(sid="s099", seed=99, quiet=False):
    T0 = Timer()
    yy, xx = grid()
    v = yy / H
    # ----- global warp so bubbles are not circles
    wx = 30 * fnoise((H, W), 2.6, seed + 1, fmin=1 / 560, fmax=1 / 90) + 9 * fnoise((H, W), 2.2, seed + 2, fmin=1 / 110, fmax=1 / 16)
    wy = 30 * fnoise((H, W), 2.6, seed + 3, fmin=1 / 560, fmax=1 / 90) + 9 * fnoise((H, W), 2.2, seed + 4, fmin=1 / 110, fmax=1 / 16)
    Ha, Bl = bubble_fields(seed, wx, wy)
    T0.lap("bubbles")

    # ----- Halpha haze around the whole group + structure at every scale
    haze = np.zeros((H, W), F32)
    for (cx, cy, r, *_r) in BUB:
        haze += np.exp(-(np.hypot(xx - cx, yy - cy) / (1.7 * r)) ** 2).astype(F32)
    haze = 0.20 * np.tanh(haze)
    haze *= np.exp(-np.maximum(v - 0.5, 0) / 0.18)
    ln = lognoise(seed + 10, amp=0.55, fine=0.025)
    fa = filaments(seed + 20, rot=0.6, aniso=2.4, sharp=0.30)
    fb = filaments(seed + 21, rot=-0.5, aniso=2.0, sharp=0.28)
    fc = filaments(seed + 22, rot=1.5, aniso=2.6, sharp=0.30)
    fil = 0.55 * fa + 0.40 * fb + 0.30 * fc
    # filaments mostly live on the bubble walls and in the haze
    wall = np.clip(Ha * 1.2, 0, 1.2)
    I = (Ha * (0.62 + 0.75 * fil) + haze * (0.50 + 0.70 * fil)) * np.exp(ln)
    # hot knots on the rims
    kn = fnoise((H, W), 2.0, seed + 30, fmin=1 / 300, fmax=1 / 8)
    I = I * (1 + 0.9 * smoothstep(1.3, 2.4, kn) * np.clip(wall, 0, 1))
    I = I * (1 - 0.55 * smoothstep(0.38, 0.50, v))
    I = ndi.gaussian_filter(I, 0.9)
    T0.lap("gas")

    # ----- blue pockets (reflection / scattered light): smooth, brushed, a few dark threads
    br = fan(seed + 40, 300, 700, along=3.0)
    bt = np.exp(0.9 * multi((H, W), seed + 41, [(3.0, 1 / 700, 1 / 90, 0.8), (2.4, 1 / 160, 1 / 12, 0.4)]))
    bl = 0.62 * Bl * (0.82 + 0.10 * br) * bt * (0.75 + 0.5 * fil)
    bl = 0.80 * np.tanh(bl / 0.80)
    bl = ndi.gaussian_filter(bl, 3.0)

    # ----- dust: lanes in the gas + a few soft dark pillars between the pads, patchy bank low
    tau_l = lanes_tau(seed + 50, amp=1.1, rot=0.4, aniso=3.0, width=0.5, patchy=0.7)
    tau_l2 = lanes_tau(seed + 51, amp=0.8, rot=-0.9, aniso=2.5, width=0.55, patchy=0.8)
    sdp = path_sd([(560, 350), (575, 450), (600, 540), (610, 640)], [26, 38, 52, 70], smooth=3)
    sdp2 = path_sd([(180, 640), (260, 710), (300, 810), (330, 900)], [18, 28, 44, 60], smooth=3)
    sdp3 = path_sd([(1040, 570), (990, 670), (960, 750), (940, 850)], [22, 34, 48, 64], smooth=3)
    sd0 = np.minimum(np.minimum(sdp, smin(sdp2, sdp3, 30.0)), 1e4)
    D = smoke(sd0, seed + 60, tau=2.2, feather=(10.0, 70.0), edge=(18.0, 9.0, 2.2), warp_amp=20.0, wisp_tau=0.8,
              wisp_reach=80.0, dens_amp=0.5, dens_scales=(1 / 320, 1 / 14))
    # dark bank that thickens toward the bottom, patchy, never flat
    bank_n = multi((H, W), seed + 61, [(3.0, 1 / 1000, 1 / 100, 1.0), (2.5, 1 / 250, 1 / 20, 0.5)])
    bank = smoothstep(0.50, 0.80, v + 0.07 * bank_n) * (0.8 + 0.5 * smoothstep(-1, 1, bank_n))
    tau_tot = tau_l + tau_l2 * 0.8 + 1.2 * bank
    T_l = np.exp(-tau_tot).astype(F32)
    T = (T_l * D["T"]).astype(F32)
    T3 = dust_T(T)
    T0.lap("dust")

    # ----- colour
    ha_c = R("pink", I) * (I * 0.95)[None]
    # hotter (O III-ish teal) hint only inside the biggest pocket
    d2 = edist(655, 825, 232)
    hint = np.exp(-(d2 / 0.45) ** 2) * (0.55 + 0.45 * br)
    teal = R("teal", hint) * (0.10 * hint)[None]
    bl_c = R("blue", bl * 1.1) * (bl * 0.95)[None]
    gas = ha_c + teal + bl_c
    # dusty lane scattered light (faint warm-blue) so the lanes have edges, not holes
    sc = light_scatter(D["rho"], shear=0.25, k=1 / 90.0)
    scat = np.array([0.38, 0.20, 0.22], F32)[:, None, None] * (0.05 * sc)[None]
    img = gas * T3 + scat
    img = img + lower_haze(seed + 70, y0=0.55, col=(0.30, 0.10, 0.14), amp=0.040)
    T0.lap("compose")

    # ----- stars: dense Milky-Way field, cluster in the big pocket, bright blue stars at pocket centres
    dens = milky_density(seed + 80, lo=0.7, hi=1.0, angle=0.3)
    bright = [(0.545, 0.343, 20.0, (0.78, 0.86, 1.0)), (0.50, 0.333, 3.0, (0.85, 0.9, 1.0)), (0.58, 0.356, 3.0, (0.8, 0.88, 1.0)),
              (0.33, 0.316, 3.4, (0.8, 0.88, 1.0)), (0.74, 0.308, 3.2, (0.85, 0.9, 1.0)), (0.37, 0.134, 3.6, (1.0, 0.9, 0.8)),
              (0.59, 0.121, 3.0, (0.85, 0.9, 1.0)), (0.78, 0.19, 3.0, None), (0.07, 0.12, 12.0, (1.0, 0.82, 0.62)),
              (0.90, 0.06, 7.0, (0.8, 0.88, 1.0)), (0.17, 0.40, 3.0, None), (0.93, 0.40, 5.0, (1.0, 0.85, 0.7)),
              (0.20, 0.21, 3.0, None), (0.84, 0.15, 4.0, None), (0.48, 0.06, 4.5, (0.9, 0.93, 1.0))]
    cl = [(655, 825, 55, 90, 1.0), (395, 755, 40, 40, 1.0), (885, 735, 40, 40, 1.0), (448, 320, 35, 30, 1.0)]
    stars = sky(seed, T, n=100000, bright=bright, density=dens, gain=2.4, slope=1.75, fmin=0.025, cluster=cl, fade=(0.60, 0.95, 0.55), spike_thr=17.0)
    T0.lap("stars")
    lin = img + stars
    enc = finish_scene(lin, sid, target=0.150, cap=[(0.43, 0.66, 0.50)], quiet=quiet)
    T0.lap("finish")
    return enc


if __name__ == "__main__":
    render()
