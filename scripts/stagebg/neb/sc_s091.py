"""s091 Swan Nebula (M17): a bright swan-shaped ribbon - a long body bar, a curved neck with a hooked head - hot white
pink core, red Halpha shoulders, teal OIII fringe on the hot side, a sharp edge against dark dust on the other,
Sagittarius star field with the young cluster in the bar."""
import numpy as np
from scipy import ndimage as ndi
from base import *
import base
from lib_nebB import *
from dustlib import gated_rim

PTS = [(110, 1010), (330, 930), (560, 820), (770, 690), (900, 560), (940, 420), (880, 300), (770, 240), (690, 270), (680, 340)]


def render(sid="s091", seed=91, quiet=False):
    T0 = Timer()
    yy, xx = grid()
    v = yy / H
    t, d, Ln = ribbon_coords(PTS, smooth=3)
    # d > 0 : right of travel direction (travel: lower-left -> up -> over to the left) i.e. outer/lower-right side
    d = np.where(t > 0.997, -np.abs(d), d).astype(F32)
    T0.lap("coords")
    # width along the ribbon: broad bar, thinner neck, small head
    wid = np.interp(t, [0, 0.25, 0.5, 0.62, 0.8, 1.0], [95, 110, 95, 62, 48, 36]).astype(F32)
    wid = wid * (1 + 0.28 * fnoise((H, W), 3.0, seed + 1, fmin=1 / 1200, fmax=1 / 250))
    dd = d + 38 * fnoise((H, W), 2.6, seed + 2, fmin=1 / 800, fmax=1 / 120) + 9 * fnoise((H, W), 2.2, seed + 3, fmin=1 / 150, fmax=1 / 20)
    # asymmetric profile: soft on the left/inner side, a sharp ionisation front on the right
    left = np.exp(-(np.maximum(-dd, 0) / (1.1 * wid)) ** 1.5)
    right = np.exp(-(np.maximum(dd, 0) / (0.45 * wid)) ** 2.2)
    prof = np.where(dd < 0, left, right)
    broad = np.exp(-(np.abs(dd + 40) / 330.0) ** 1.3)
    ln = lognoise(seed + 10, amp=0.45, fine=0.0, mid=0.08)
    s1 = streak_tex(t, d, Ln, seed + 11, along=6.0, fmax=1 / 16, beta=2.2, fmin=1 / 400)
    s2 = streak_tex(t, d, Ln, seed + 12, along=4.0, fmin=1 / 260, fmax=1 / 20, beta=2.2)
    f1 = filaments(seed + 13, rot=0.8, aniso=2.4, sharp=0.40)
    # brightness along the ribbon: brightest at the bar's upper end (the hot spot), fades to the head
    along = 0.55 + 0.75 * np.exp(-((t - 0.45) / 0.22) ** 2) + 0.2 * smoothstep(-1, 1, fnoise((H, W), 3.0, seed + 14, fmin=1 / 1500, fmax=1 / 300))
    near_r = np.exp(-np.abs(d) / 220.0)
    tex = 0.62 + (0.26 * np.tanh(s1 * 0.8) + 0.16 * np.tanh(s2)) * near_r + 0.20 * f1
    I = (prof * along * 1.15 + 0.22 * broad) * tex * np.exp(ln)
    # dark cross-lanes inside the bar and one dust lane just outside its sharp edge
    lane = lanes_tau(seed + 15, amp=0.9, rot=0.35, aniso=2.2, width=0.55, patchy=0.6)
    lane_s = np.exp(-((d - (0.62 * wid + 70)) / (0.5 * wid + 25)) ** 2) * smoothstep(0.02, 0.2, t) * (1 - smoothstep(0.78, 1.0, t))
    tau_lane = 0.9 * lane * smoothstep(0, 0.9, prof) + 1.7 * lane_s * (0.7 + 0.5 * smoothstep(-1, 1, fnoise((H, W), 2.8, seed + 16, fmin=1 / 700, fmax=1 / 60)))
    I = I * np.exp(-tau_lane)
    I = I * (1 - 0.35 * smoothstep(0.36, 0.50, v)) * (1 - 0.5 * smoothstep(0.75, 0.95, v))
    I = ndi.gaussian_filter(np.tanh(I / 1.5) * 1.5, 1.1)
    T0.lap("ribbon")

    # colours: red shoulders -> pink -> white-hot core; teal on the hot (left/inner) fringe
    gas = R("pink", I * 1.25) * (I * 0.95)[None]
    fringe = np.exp(-((dd + 0.95 * wid) / (0.55 * wid)) ** 2) * np.exp(-np.maximum(-d - 1.7 * wid, 0) / 30.0) * (dd < 0) * smoothstep(0.02, 0.15, t) * (1 - smoothstep(0.75, 1.0, t))
    fr_tex = np.clip(0.55 + 0.4 * np.tanh(s2) + 0.3 * f1, 0, 1.4)
    teal = R("teal", 0.55 * fringe) * (0.42 * ndi.gaussian_filter(fringe, 5.0) * fr_tex * np.exp(0.4 * ln))[None]
    gas = gas + teal
    # hot core tint: yellow-white where the ribbon is brightest
    core = np.clip((I - 0.9) / 0.6, 0, 1)
    gas = gas + np.array([1.0, 0.82, 0.78], F32)[:, None, None] * (0.45 * core * I)[None]
    # general faint red nebulosity over the field
    fld = 0.030 * np.exp(0.9 * lognoise(seed + 20, amp=0.7, fine=0.0, mid=0.1)) * (0.6 + 0.8 * f1) * (0.5 + 0.5 * np.exp(-(v / 0.5) ** 2))
    gas = gas + R("red", fld * 1.5) * fld[None]
    T0.lap("gas")

    # ---------------- dust bank (lower right side) with an irregular ridge, translucent
    prof_b = multi((1, W), seed + 30, [(2.4, 1 / 1000, 1 / 90, 1.0), (2.0, 1 / 260, 1 / 24, 0.4)])[0][None, :]
    ye = 1180 - 330 * (xx[0:1, :] / W) + 80 * prof_b
    sea = (ye - yy).astype(F32)
    DS = smoke(sea, seed + 31, tau=2.4, feather=(30.0, 150.0), edge=(30.0, 12.0, 2.0), warp_amp=40.0, wisp_tau=0.6, wisp_reach=120.0,
               dens_amp=0.9, dens_scales=(1 / 500, 1 / 16), wisp_aniso=3.0, wisp_dir=(0.6, -0.8))
    Td = DS["T"]
    # dust edge facing the ribbon glows pink-orange
    sed, nxd, nyd = DS["sde"], DS["nx"], DS["ny"]
    Rd = gated_rim(sed, nxd, nyd, seed, width=3.0, reach=26, light=(0.4, -0.9), floor=0.05, seg_floor=0.12)
    nearI = ndi.gaussian_filter(I, 30)
    rim = ramp(np.clip(0.2 + 0.9 * Rd, 0, 1.4), [(0.0, (1.0, 0.12, 0.18)), (0.5, (1.0, 0.38, 0.36)), (0.9, (1.0, 0.68, 0.6)), (1.4, (1.0, 0.9, 0.85))]) * (Rd * (0.35 + 2.2 * nearI))[None]
    S = light_scatter(DS["rho"], shear=-0.2, k=1 / 130.0)
    T3 = dust_T(Td, red=(0.85, 1.0, 1.25))
    img = gas * T3 + rim + np.array([0.40, 0.14, 0.18], F32)[:, None, None] * (0.018 * S * (0.4 + nearI))[None]
    img = img + lower_haze(seed + 40, y0=0.6, col=(0.40, 0.08, 0.12), amp=0.05)
    T0.lap("compose")

    # ---------------- stars: very rich Sagittarius field, dust-thinned, cluster in the bar
    dens = milky_density(seed + 50, lo=0.7, hi=1.0, angle=0.6)
    bright = [(0.30, 0.33, 7.0, (0.85, 0.9, 1.0)), (0.58, 0.31, 9.0, (0.8, 0.88, 1.0)), (0.40, 0.355, 6.0, None), (0.07, 0.12, 14.0, (1.0, 0.86, 0.66)),
              (0.90, 0.07, 9.0, (0.85, 0.9, 1.0)), (0.12, 0.42, 5.0, None), (0.80, 0.36, 4.5, (1.0, 0.88, 0.7)), (0.25, 0.08, 4.0, None),
              (0.94, 0.46, 4.0, None), (0.50, 0.08, 3.6, (0.9, 0.93, 1.0))]
    cl = [(520, 800, 70, 120, 1.0)]
    stars = sky(seed, np.sqrt(Td), n=150000, bright=bright, density=dens, gain=2.6, slope=1.8, fmin=0.022, spike_thr=14.0,
                fade=(0.6, 0.95, 0.55), cluster=cl)
    T0.lap("stars")
    lin = img + stars
    enc = finish_scene(lin, sid, target=0.150, cap=[(0.43, 0.66, 0.50)], quiet=quiet, sat=1.05)
    T0.lap("finish")
    return enc


if __name__ == "__main__":
    render()
