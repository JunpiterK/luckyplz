"""s096 Pelican Nebula (IC 5070): a dark dust 'pelican' - rounded head, long hooked beak pointing left, thick neck column
below - cut out of a salmon-pink H II region; the bright ionisation front hugs the side facing the hot stars (upper right),
streamers fan away from them, teal-blue haze on the far left."""
import numpy as np
from scipy import ndimage as ndi
from base import *
import base
from lib_nebB import *
from dustlib import gated_rim

STAR = (1330, -260)
SALMON = [(0.0, (0.15, 0.01, 0.04)), (0.28, (0.62, 0.05, 0.14)), (0.58, (0.98, 0.18, 0.28)), (0.88, (1.0, 0.46, 0.44)),
          (1.25, (1.0, 0.76, 0.66)), (1.7, (1.0, 0.95, 0.9))]


def render(sid="s096", seed=96, quiet=False):
    T0 = Timer()
    yy, xx = grid()
    v = yy / H
    Lx, Ly = (STAR[0] - xx), (STAR[1] - yy)
    Ll = np.hypot(Lx, Ly) + 1e-3
    Lx, Ly = Lx / Ll, Ly / Ll                       # unit vector toward the star, per pixel

    # ---------------- the pelican (dust)
    head = edist(610, 560, 135, 112, -0.3)
    sd = ((head - 1.0) * 112).astype(F32)
    beak = path_sd([(520, 620), (390, 665), (250, 720), (70, 800)], [66, 44, 22, 5], smooth=3)
    neck = path_sd([(640, 680), (690, 820), (730, 1000), (760, 1200), (780, 1420)], [78, 70, 80, 105, 140], smooth=3)
    pouch = path_sd([(470, 700), (440, 770), (390, 800)], [42, 32, 14], smooth=2)
    sd = smin(smin(sd, beak, 30.0), smin(neck, pouch, 20.0), 36.0)
    col2 = path_sd([(120, 1500), (190, 1330), (270, 1180)], [70, 50, 26], smooth=3)
    #sd = smin(sd, col2, 40.0)
    DP = smoke(sd, seed + 5, tau=2.5, feather=(26.0, 80.0), edge=(18.0, 8.0, 0.6), warp_amp=14.0, wisp_tau=0.7,
               wisp_reach=90.0, dens_amp=1.1, dens_scales=(1 / 300, 1 / 36), wisp_dir=(-0.4, 0.9), wisp_aniso=3.0)
    # translucent dust sheet lower down: gives the lower third structure
    bank_n = multi((H, W), seed + 9, [(3.0, 1 / 1000, 1 / 100, 1.0), (2.4, 1 / 260, 1 / 20, 0.5)])
    bank = 1.1 * smoothstep(0.52, 0.85, v + 0.05 * bank_n) * (0.7 + 0.5 * smoothstep(-1, 1, bank_n))
    lane = lanes_tau(seed + 7, amp=0.30, rot=0.6, aniso=3.0, width=0.7, patchy=0.5)
    lane2 = lanes_tau(seed + 8, amp=0.25, rot=-0.3, aniso=2.6, width=0.8, patchy=0.6)
    T = (DP["T"] * np.exp(-(lane + lane2 + bank))).astype(F32)
    sde, nx, ny = DP["sde"], DP["nx"], DP["ny"]
    T0.lap("dust")

    # ---------------- gas: broad glow weighted to the lit side + the ionisation front on the dust edge
    gcen = np.exp(-(edist(800, 520, 600, 800, 0.35) ** 1.8))
    ncx, ncy = normal_of(ndi.gaussian_filter(sd, 6.0), 18.0)
    facing = np.clip(ncx * Lx + ncy * Ly, 0, 1)
    near = np.exp(-np.maximum(sde, 0) / 85.0) * (sde > -8) * (0.15 + 0.85 * facing ** 0.8)
    ln = lognoise(seed + 10, amp=0.30, fine=0.0, mid=0.03)
    fr = fan(seed + 11, STAR[0], STAR[1], along=9.0, fmin=1 / 520, fmax=1 / 14, beta=2.0)
    f1 = filaments(seed + 12, rot=-0.55, aniso=3.0, sharp=0.40)
    f2 = filaments(seed + 13, rot=0.4, aniso=2.4, sharp=0.34)
    tex = 0.78 + 0.14 * np.tanh(fr) + 0.26 * f1 + 0.18 * f2
    I = (0.70 * gcen + 2.0 * near + 0.05) * np.exp(ln) * tex
    # sharp bright ridge right on the lit edge
    ridge = np.exp(-(np.maximum(sde, 0) / 26.0) ** 1.4) * (sde > -4) * facing ** 1.1 * (0.4 + 0.6 * smoothstep(-1, 1, fnoise((H, W), 2.4, seed + 14, fmin=1 / 500, fmax=1 / 24)))
    I = I + 1.4 * ridge
    I = I * (1 - 0.40 * smoothstep(0.36, 0.50, v)) * (1 - 0.5 * smoothstep(0.7, 0.95, v))
    I = ndi.gaussian_filter(np.tanh(I / 1.3) * 1.3, 1.3)
    gas = ramp(np.clip(I * 0.62, 0, None), SALMON) * (I * 0.95)[None]
    # teal-blue haze far from the stars (left / lower left), faint
    haze = np.exp(-(edist(-80, 1100, 650, 900, 0.2) ** 2)) * np.exp(0.6 * ln) * (0.6 + 0.3 * f2)
    gas = gas + np.array([0.06, 0.40, 0.52], F32)[:, None, None] * (0.15 * haze)[None]
    T0.lap("gas")

    # ---------------- dust light + rim
    S = light_scatter(DP["rho"], shear=-0.3, k=1 / 90.0)
    Rm = gated_rim(sde, nx, ny, seed, width=2.6, reach=16, light=(0.0, -1.0), floor=1.0, seg_floor=0.12) * (0.1 + 0.9 * facing)
    rim = ramp(np.clip(0.3 + 0.9 * Rm, 0, 1.6), SALMON) * (Rm * (0.5 + 1.7 * I))[None]
    skin = np.array([0.9, 0.28, 0.22], F32)[:, None, None] * (0.03 * np.exp(-DP["depth"] / 32.0) * facing * DP["body"])[None]
    T3 = dust_T(T, red=(0.85, 1.0, 1.25))
    img = gas * T3 + rim + skin + np.array([0.45, 0.12, 0.14], F32)[:, None, None] * (0.010 * S)[None]
    img = img + lower_haze(seed + 30, y0=0.6, col=(0.40, 0.10, 0.12), amp=0.05)
    T0.lap("compose")

    # ---------------- stars: Cygnus, rich
    dens = milky_density(seed + 40, lo=0.65, hi=1.0, angle=0.2)
    bright = [(0.88, 0.065, 40.0, (0.80, 0.88, 1.0)), (0.62, 0.20, 5.0, (0.85, 0.9, 1.0)), (0.08, 0.10, 8.0, (1.0, 0.86, 0.68)),
              (0.20, 0.42, 4.0, None), (0.93, 0.36, 5.0, None), (0.40, 0.05, 4.0, (0.9, 0.93, 1.0)), (0.74, 0.46, 3.4, (1.0, 0.9, 0.78)),
              (0.12, 0.28, 3.6, None), (0.55, 0.37, 3.0, None)]
    stars = sky(seed, np.sqrt(T), n=170000, bright=bright, density=dens, gain=3.0, slope=1.8, fmin=0.022, spike_thr=14.0,
                fade=(0.6, 0.95, 0.55), cluster=[(920, 300, 60, 70, 1.0)])
    T0.lap("stars")
    lin = np.ascontiguousarray((img + stars)[:, :, ::-1])      # mirror: beak points right, stars upper left
    enc = finish_scene(lin, sid, target=0.145, cap=[(0.43, 0.66, 0.50)], quiet=quiet, sat=1.35, desat=0.03)
    T0.lap("finish")
    return enc


if __name__ == "__main__":
    render()
