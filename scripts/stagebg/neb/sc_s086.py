"""s086 Flame Nebula (NGC 2024): an orange-gold glow cut by a dark, branching dust tree, intricate filaments, dark
dust bank below, Alnitak blazing in the upper right corner with a blue halo."""
import numpy as np
from scipy import ndimage as ndi
from base import *
import base
from lib_nebB import *
from dustlib import gated_rim

AL = (1040, 150)          # Alnitak
CORE = (610, 700)


def render(sid="s086", seed=86, quiet=False):
    T0 = Timer()
    yy, xx = grid()
    v = yy / H
    # ---------------- dust tree
    trunk = path_sd([(640, 1360), (625, 1180), (610, 1020), (600, 900)], [100, 70, 50, 38], smooth=3)
    br = [
        ([(600, 930), (520, 820), (440, 700), (395, 560)], [38, 30, 22, 12]),
        ([(600, 930), (640, 790), (700, 660), (720, 520)], [36, 28, 20, 10]),
        ([(500, 840), (400, 800), (300, 730), (210, 690)], [20, 15, 10, 6]),
        ([(690, 700), (790, 650), (880, 560), (960, 530)], [18, 13, 9, 5]),
        ([(440, 700), (470, 600), (500, 500), (520, 430)], [16, 12, 8, 4]),
        ([(640, 800), (560, 700), (540, 600)], [14, 10, 5]),
        ([(395, 600), (330, 520), (300, 440)], [12, 8, 4]),
        ([(715, 560), (770, 470), (830, 400)], [12, 8, 4]),
    ]
    sd = trunk
    for pts, rad in br:
        sd = smin(sd, path_sd(pts, rad, smooth=3), 16.0)
    # a dust bank at the bottom that the trunk grows out of: ragged, translucent, structured
    prof = multi((1, W), seed + 3, [(2.4, 1 / 1000, 1 / 90, 1.0), (2.0, 1 / 260, 1 / 24, 0.4)])[0][None, :]
    ye = 1100 + 90 * prof - 80 * ((xx[0:1, :] / W) - 0.5) ** 2 * 4
    sea = (ye - yy).astype(F32)
    sdT = sd
    DT = smoke(sdT, seed + 5, tau=3.6, feather=(22.0, 80.0), edge=(14.0, 7.0, 0.6), warp_amp=12.0, wisp_tau=1.4, wisp_reach=90.0,
               dens_amp=0.9, dens_scales=(1 / 300, 1 / 34), wisp_aniso=3.0)
    DS = smoke(sea, seed + 6, tau=1.5, feather=(60.0, 240.0), edge=(30.0, 12.0, 2.0), warp_amp=50.0, wisp_tau=0.6,
               wisp_reach=140.0, dens_amp=0.9, dens_scales=(1 / 500, 1 / 16), wisp_aniso=3.0)
    lane = lanes_tau(seed + 7, amp=0.9, rot=0.3, aniso=3.0, width=0.60, patchy=0.5) * smoothstep(0.0, 0.2, 1 - np.hypot((xx - CORE[0]) / 560, (yy - CORE[1]) / 640))
    lane2 = lanes_tau(seed + 8, amp=0.7, rot=-0.6, aniso=2.6, width=0.7, patchy=0.6) * smoothstep(0.0, 0.2, 1 - np.hypot((xx - CORE[0]) / 560, (yy - CORE[1]) / 640))
    T = (DT["T"] * DS["T"] * np.exp(-(lane + lane2))).astype(F32)
    sde, nx, ny = DT["sde"], DT["nx"], DT["ny"]
    T0.lap("dust")

    # ---------------- the glow
    d = np.hypot((xx - CORE[0]) / 520.0, (yy - CORE[1]) / 640.0)
    env = np.exp(-d ** 2.0) * 1.0 + 0.35 * np.exp(-(d / 1.6) ** 2)
    ln = lognoise(seed + 10, amp=0.50, fine=0.0, mid=0.05)
    f1 = filaments(seed + 11, rot=0.2, aniso=3.0, sharp=0.28)
    f2 = filaments(seed + 12, rot=-0.7, aniso=2.4, sharp=0.28)
    f3 = filaments(seed + 13, rot=1.2, aniso=2.6, sharp=0.28)
    fil = 0.42 * f1 + 0.34 * f2 + 0.28 * f3
    I = env * np.exp(ln) * (0.62 + 0.80 * fil)
    # the gas piles up along the dust edges (ionisation fronts)
    near = np.exp(-np.maximum(sde, 0) / 55.0) * (sde > -10) * env
    I = I + 0.35 * near * (0.5 + 0.5 * fil)
    # IC 434-like faint red curtain on the right
    curt = np.exp(-((xx - 1090 - 0.16 * (yy - 600)) / 150.0) ** 2) * smoothstep(0.1, 0.35, v) * (1 - smoothstep(0.55, 0.8, v)) * 0.35
    cf = fan(seed + 14, 700, -400, along=6.0, fmin=1 / 380, fmax=1 / 10)
    I = I + curt * np.exp(0.5 * ln) * (0.7 + 0.25 * cf)
    I = I + 0.07 * np.exp(0.8 * ln) * (0.6 + 0.6 * fil) * smoothstep(0.3, 0.6, v)
    I = I * (1 - 0.45 * smoothstep(0.36, 0.50, v)) * (1 - 0.5 * smoothstep(0.75, 0.95, v))
    I = ndi.gaussian_filter(np.tanh(I / 1.2) * 1.2, 1.3)
    gas = R("orange", I * 0.62) * (I * 0.95)[None]
    # blue reflection haze around Alnitak
    ra = np.hypot(xx - AL[0], yy - AL[1])
    rb = 0.34 * np.exp(-(ra / 260.0) ** 1.2) * np.exp(0.5 * ln)
    gas = gas + np.array([0.20, 0.38, 0.95], F32)[:, None, None] * (rb)[None]
    gl = 1.4 / (1 + (ra / 30.0) ** 2) + 0.20 / (1 + (ra / 150.0) ** 1.6)
    gas = gas + np.array([0.75, 0.85, 1.0], F32)[:, None, None] * gl[None]
    T0.lap("gas")

    # ---------------- dust light
    S = light_scatter(DT["rho"], shear=0.1, k=1 / 90.0)
    facing_core = np.clip((nx * (CORE[0] - xx) + ny * (CORE[1] - yy)) / (np.hypot(CORE[0] - xx, CORE[1] - yy) + 1e-3), 0, 1) ** 0.7
    Rm = gated_rim(sde, nx, ny, seed, width=2.4, reach=18, light=(0, 1), floor=0.0, seg_floor=0.10)
    Rm = Rm * 0 + gated_rim(sde, nx, ny, seed, width=2.4, reach=18, light=(0.0, -1.0), floor=1.0, seg_floor=0.10) * (0.2 + 0.8 * facing_core)
    rim = ramp(np.clip(0.2 + 0.9 * Rm, 0, 1.4), [(0.0, (1.0, 0.25, 0.04)), (0.5, (1.0, 0.45, 0.10)), (0.9, (1.0, 0.72, 0.30)), (1.4, (1.0, 0.92, 0.65))]) * (Rm * (0.45 + 1.6 * I))[None]
    skin = np.array([0.8, 0.28, 0.08], F32)[:, None, None] * (0.05 * np.exp(-DT["depth"] / 30.0) * facing_core * DT["body"])[None]
    T3 = dust_T(T, red=(0.85, 1.0, 1.25))
    sc_s = light_scatter(DS["rho"], shear=0.12, k=1 / 160.0)
    img = gas * T3 + rim + skin + np.array([0.45, 0.18, 0.08], F32)[:, None, None] * (0.010 * S + 0.030 * sc_s * smoothstep(0.4, 0.6, v))[None]
    img = (img + lower_haze(seed + 30, y0=0.62, col=(0.40, 0.12, 0.06), amp=0.05)) * 0.40
    T0.lap("compose")

    # ---------------- stars: Alnitak blazing with halo, Orion belt field
    dens = milky_density(seed + 40, lo=0.5, hi=0.9, angle=0.8)
    bright = [(AL[0] / W, AL[1] / H, 110.0, (0.78, 0.86, 1.0)), (0.14, 0.12, 6.0, (1.0, 0.86, 0.68)), (0.30, 0.31, 4.0, None),
              (0.86, 0.38, 4.5, (0.85, 0.9, 1.0)), (0.10, 0.45, 3.6, None), (0.55, 0.06, 3.4, None), (0.93, 0.48, 3.2, None),
              (0.22, 0.20, 3.0, None), (0.70, 0.22, 3.0, (1.0, 0.9, 0.8))]
    stars = sky(seed, np.sqrt(T), n=130000, bright=bright, density=dens, gain=3.4, slope=1.7, fmin=0.024, spike_thr=24.0, spike_len=1.6,
                fade=(0.6, 0.95, 0.55))
    T0.lap("stars")
    lin = img + stars
    enc = finish_scene(lin, sid, target=0.150, cap=[(0.43, 0.66, 0.50)], quiet=quiet, sat=1.05)
    T0.lap("finish")
    return enc


if __name__ == "__main__":
    render()
