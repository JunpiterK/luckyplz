"""s082 Heart Nebula (IC 1805): a heart-shaped shell of ruby Halpha with a hollowed-out core where the young blue
cluster Melotte 15 sits, ragged bright inner walls, dust pillars pointing at the cluster, dark internal lanes,
faint nebulosity outside."""
import numpy as np
from scipy import ndimage as ndi
from base import *
import base
from lib_nebB import *
from dustlib import gated_rim

CL = (560, 690)       # cluster centre


def heart_mask(cx, cy, s, rot):
    t = np.linspace(0, 2 * np.pi, 600)
    x = 16 * np.sin(t) ** 3
    y = -(13 * np.cos(t) - 5 * np.cos(2 * t) - 2 * np.cos(3 * t) - np.cos(4 * t))     # screen y down
    # fatter, softer heart: blend with an ellipse-ish radius profile so lobes are round
    c, sn = np.cos(rot), np.sin(rot)
    px = cx + s * (c * x - sn * (y + 1.5))
    py = cy + s * (sn * x + c * (y + 1.5))
    return poly_mask(list(zip(px, py)), H, W, ss=2) > 0.5


def render(sid="s082", seed=82, quiet=False):
    T0 = Timer()
    yy, xx = grid()
    v = yy / H
    m = heart_mask(600, 700, 30.5, -0.10)
    sd0 = sdf(m)
    sde = edge_sdf(sd0, seed, big=26.0, mid=13.0, fine=4.0, warp_amp=26.0)
    nx, ny = normal_of(sde, 4.0)
    din = np.maximum(-sde, 0)
    dout = np.maximum(sde, 0)
    T0.lap("shape")

    # ---------------- dust: pillars from the wall pointing at the cluster, lanes inside
    pil = []
    for (bx, by, ex, ey, r0) in [(120, 640, 360, 720, 30), (1060, 600, 830, 700, 30), (330, 1130, 450, 960, 28), (850, 1100, 740, 940, 26)]:
        mx, my = (bx + ex) / 2 + (ey - by) * 0.10, (by + ey) / 2 - (ex - bx) * 0.10
        pil.append(path_sd([(bx, by), (mx, my), (ex, ey)], [r0, r0 * 0.7, r0 * 0.28], smooth=3))
    sdp = pil[0]
    for p_ in pil[1:]:
        sdp = np.minimum(sdp, p_)
    DP = smoke(sdp, seed + 5, tau=2.0, feather=(34.0, 120.0), edge=(6.0, 3.0, 0.6), warp_amp=6.0, wisp_tau=1.0, wisp_reach=80.0,
               dens_amp=0.7, dens_scales=(1 / 300, 1 / 14), wisp_aniso=3.0)
    # a dark knot field: scattered small cometary globules in the hollow
    rng = np.random.default_rng(seed)
    glob = np.full((H, W), 5000, F32)
    for _ in range(9):
        ang = rng.uniform(0, 6.28)
        rr = rng.uniform(160, 430)
        cx, cy = CL[0] + rr * np.cos(ang) * 1.0, CL[1] + rr * np.sin(ang) * 1.1
        r = rng.uniform(9, 30)
        dxv, dyv = cx - CL[0], cy - CL[1]
        dl = np.hypot(dxv, dyv)
        ex, ey = cx + dxv / dl * r * rng.uniform(2.0, 4.0), cy + dyv / dl * r * rng.uniform(2.0, 4.0)
        glob = np.minimum(glob, path_sd([(cx, cy), ((cx + ex) / 2, (cy + ey) / 2), (ex, ey)], [r, r * 0.7, r * 0.2], smooth=2))
    DG = smoke(glob, seed + 6, tau=2.2, feather=(10.0, 34.0), edge=(5.0, 3.0, 0.8), warp_amp=5.0, wisp_tau=0.4, wisp_reach=30.0)
    lane = lanes_tau(seed + 7, amp=0.8, rot=0.7, aniso=3.0, width=0.75, patchy=0.5) * smoothstep(-40, 160, -sde)
    lane2 = lanes_tau(seed + 8, amp=0.7, rot=-0.5, aniso=2.5, width=0.85, patchy=0.6) * smoothstep(-40, 160, -sde)
    # thick dark dust band at the lower tip of the heart: structure, not a flat fill
    bank_n = multi((H, W), seed + 9, [(3.0, 1 / 1000, 1 / 100, 1.0), (2.4, 1 / 260, 1 / 20, 0.5)])
    bank = smoothstep(0.60, 0.86, v + 0.05 * bank_n) * 1.3
    T = (DP["T"] * DG["T"] * np.exp(-(lane + lane2 + bank))).astype(F32)
    T0.lap("dust")

    # ---------------- emission: wall + outer glow + hollow interior
    ln = lognoise(seed + 10, amp=0.50, fine=0.0, mid=0.12)
    f1 = filaments(seed + 11, rot=0.5, aniso=2.6, sharp=0.28)
    f2 = filaments(seed + 12, rot=-0.8, aniso=2.2, sharp=0.28)
    f3 = filaments(seed + 13, rot=1.6, aniso=2.8, sharp=0.28)
    fil = 0.22 * f1 + 0.16 * f2 + 0.12 * f3
    wn = 52 + 40 * smoothstep(-1, 1, fnoise((H, W), 2.5, seed + 14, fmin=1 / 700, fmax=1 / 90))
    wall = np.exp(-din / wn) * (sde < 0)
    glow_out = np.exp(-dout / 30.0) * (sde >= 0) * 0.55
    r_c = np.hypot(xx - CL[0], yy - CL[1])
    interior = (sde < 0) * (0.10 + 0.12 * smoothstep(0, 260, din)) * (1 - 0.7 * np.exp(-(r_c / 200.0) ** 2))
    far = 0.045 * np.exp(-dout / 330.0) * (sde >= 0)
    I = (0.85 * wall + glow_out + interior + far) * np.exp(ln) * (0.85 + 0.40 * fil)
    # sharp bright front hugging the inner wall edge
    front = np.exp(-(din / 9.0) ** 1.5) * (sde < 0) * (0.30 + 0.70 * smoothstep(-0.8, 0.9, fnoise((H, W), 2.4, seed + 15, fmin=1 / 400, fmax=1 / 30)))
    I = I + 0.30 * front * (0.6 + 0.4 * fil)
    I = I * (1 - 0.40 * smoothstep(0.36, 0.50, v)) * (1 - 0.5 * smoothstep(0.68, 0.9, v))
    I = ndi.gaussian_filter(np.tanh(I / 1.25) * 1.25, 1.4)
    gas = R("red", I * 1.1) * (I * 0.92)[None]
    # warm-white ionised haze right around the cluster, small blue reflection patches on the wall
    gas = gas + np.array([1.0, 0.62, 0.40], F32)[:, None, None] * (0.07 * np.exp(-(r_c / 220.0) ** 1.4) * np.exp(0.4 * ln))[None]
    refl = np.exp(-(edist(1000, 1010, 230, 150, 0.4) ** 2)) + 0.8 * np.exp(-(edist(160, 1130, 210, 150, 0.2) ** 2))
    gas = gas + np.array([0.18, 0.34, 0.85], F32)[:, None, None] * (0.045 * refl * np.exp(0.9 * ln) * (0.4 + 1.2 * fil))[None]
    T0.lap("gas")

    # ---------------- dust light: rims face the cluster
    S = light_scatter(DP["rho"], shear=0.0, k=1 / 80.0)
    sdp_e, nxp, nyp = DP["sde"], DP["nx"], DP["ny"]
    tcx, tcy = (CL[0] - xx), (CL[1] - yy)
    tl = np.hypot(tcx, tcy) + 1e-3
    facing = np.clip((nxp * tcx + nyp * tcy) / tl, 0, 1) ** 0.8
    Rp = gated_rim(sdp_e, nxp, nyp, seed, width=2.4, reach=22, light=(0, 1), floor=0.0, seg_floor=0.10)
    Rp = Rp * (0.15 + 0.85 * facing) / np.maximum(lit_factor(nxp, nyp, (0, 1), 0.0, 0.8) * 0 + 1, 1)
    rim = ramp(np.clip(0.2 + 0.9 * Rp, 0, 1.4), [(0.0, (1.0, 0.12, 0.18)), (0.5, (1.0, 0.35, 0.35)), (0.9, (1.0, 0.65, 0.58)), (1.4, (1.0, 0.9, 0.85))]) * (Rp * (0.55 + 1.6 * I))[None]
    skin = np.array([0.8, 0.18, 0.2], F32)[:, None, None] * (0.05 * np.exp(-DP["depth"] / 30.0) * facing * DP["body"])[None]
    T3 = dust_T(T, red=(0.85, 1.0, 1.22))
    img = gas * T3 + rim + skin + np.array([0.4, 0.1, 0.12], F32)[:, None, None] * (0.010 * S)[None]
    img = img + lower_haze(seed + 30, y0=0.62, col=(0.40, 0.07, 0.12), amp=0.03)
    T0.lap("compose")

    # ---------------- stars: Cassiopeia rich field + the cluster
    dens = milky_density(seed + 40, lo=0.6, hi=1.0, angle=0.4)
    bright = [(0.462, 0.288, 30.0, (0.8, 0.88, 1.0)), (0.50, 0.300, 14.0, (0.82, 0.9, 1.0)), (0.43, 0.275, 10.0, (0.85, 0.9, 1.0)),
              (0.47, 0.31, 8.0, (0.8, 0.88, 1.0)), (0.52, 0.275, 7.0, (0.85, 0.9, 1.0)), (0.44, 0.30, 6.0, (0.8, 0.88, 1.0)),
              (0.90, 0.08, 7.0, (1.0, 0.86, 0.66)), (0.10, 0.07, 5.0, None), (0.92, 0.50, 4.0, None), (0.06, 0.50, 4.5, (0.85, 0.9, 1.0)),
              (0.60, 0.08, 3.5, None), (0.30, 0.50, 3.0, None)]
    cl = [(CL[0] - 40, CL[1] - 30, 70, 160, 1.0)]
    stars = sky(seed, T, n=95000, bright=bright, density=dens, gain=2.0, slope=1.8, fmin=0.024, spike_thr=24.0,
                fade=(0.6, 0.95, 0.55), cluster=cl)
    T0.lap("stars")
    lin = img + stars
    enc = finish_scene(lin, sid, target=0.145, cap=[(0.43, 0.66, 0.50)], quiet=quiet, sat=1.05)
    T0.lap("finish")
    return enc


if __name__ == "__main__":
    render()
