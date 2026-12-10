# -*- coding: utf-8 -*-
"""s042 CENTAURUS A (NGC 5128) - giant elliptical crossed by a ragged warped dust lane, pink/blue knots on the lane edge,
faint orange false-colour radio lobes on a diagonal axis."""
import numpy as np
from lib_galA import *

CX, CY = 600, 850
LANE = 0.16           # dust lane direction (rad, y down)
AXIS = -1.02          # radio axis


def render(sid="s042"):
    rng = np.random.default_rng(4201)
    X, Y = grids()
    dx, dy = X - CX, Y - CY
    cl, sl = np.cos(LANE), np.sin(LANE)
    a = dx * cl + dy * sl          # along lane
    b = -dx * sl + dy * cl         # across lane
    lin = np.zeros((H, W, 3), F32)

    # ---------------------------------------------------------------- the elliptical: sersic n=4 + shells + resolved-star grain
    I = sersic((H, W), CX, CY, -0.35, 0.86, 150, 4.0, 0.16, soft=1.6)
    I = I * lognoise(1, 0.10, 1 / 300, 1 / 4)
    # faint shells (ripples) at large radii
    rr = np.hypot((dx * np.cos(-0.35) + dy * np.sin(-0.35)), (-dx * np.sin(-0.35) + dy * np.cos(-0.35)) / 0.86)
    shells = 1 + 0.22 * np.exp(-((rr - 330) / 20) ** 2) + 0.16 * np.exp(-((rr - 470) / 26) ** 2) + 0.12 * np.exp(-((rr - 250) / 14) ** 2)
    ang = np.arctan2(dy, dx)
    shells = 1 + (shells - 1) * smoothstep(-0.2, 0.6, np.cos(ang - 0.4 + 0.0))
    I = I * shells
    lin += stars_from(I, float(I.sum()) * 1.0, np.array([1.0, 0.86, 0.66], F32), "old", rng, 380000, alpha=1.6, dyn=25, tint=0.35, smooth_frac=0.82, smooth_sig=(1.5, 4.5))
    # globular clusters around it
    lin += globulars(42, 160, CX, CY, -0.35, 0.9, 520, amp=0.10)
    lin += (1.3 * np.exp(-(dx ** 2 + dy ** 2) / (2 * 3.2 ** 2)))[..., None] * np.array([1.0, 0.86, 0.62], F32)

    # ---------------------------------------------------------------- dust lane: ragged, warped, layered
    sw = 26.0 * np.sin(a / 210.0 + 0.5) + 0.00006 * a * a * np.sign(a)
    rag = 16 * fn((H, W), 2.4, 3, fmin=1 / 260, fmax=1 / 25, aniso=(1.0, 2.2), rot=LANE)
    bp = b - sw + rag
    sig = 26 + 24 * smoothstep(0, 340, np.abs(a)) + 8 * np.sin(a / 90.0)
    sig = np.maximum(sig, 12)
    tex = 0.40 + 0.75 * smoothstep(-0.7, 1.3, fn((H, W), 2.5, 4, fmin=1 / 160, fmax=1 / 4, aniso=(1.0, 3.0), rot=LANE))
    ext = 1 - smoothstep(250, 400, np.abs(a))
    tau = 2.0 * np.exp(-0.5 * (bp / sig) ** 2) * tex * ext
    # secondary thin lane + filaments
    bp2 = b - sw + 40 + 12 * fn((H, W), 2.4, 5, fmin=1 / 200, fmax=1 / 20, aniso=(1.0, 2.4), rot=LANE)
    tau += 1.5 * np.exp(-0.5 * (bp2 / 12.0) ** 2) * ext * (0.3 + smoothstep(-0.3, 1.2, fn((H, W), 2.6, 6, fmin=1 / 120, fmax=1 / 4, aniso=(1.0, 3.0), rot=LANE)))
    tau += 1.2 * thread(fn((H, W), 2.6, 7, fmin=1 / 90, fmax=1 / 4, aniso=(1.0, 3.5), rot=LANE), 0.30) * np.exp(-0.5 * (bp / (sig * 1.6)) ** 2) * ext
    # faint dust arcs outside the lane
    tau += 0.5 * smoothstep(0.3, 1.5, fn((H, W), 3.0, 8, fmin=1 / 200, fmax=1 / 20, aniso=(1.0, 2.0), rot=LANE)) * np.exp(-0.5 * (bp / (sig * 2.8)) ** 2) * ext
    tau = blur(tau.astype(F32), 1.3)

    # young stars and HII on the lane edges (in front of / beside the dust, not absorbed fully)
    edge = np.exp(-0.5 * ((np.abs(bp) - sig * 1.0) / (sig * 0.35)) ** 2) * ext * smoothstep(-0.2, 1.0, fn((H, W), 2.4, 9, fmin=1 / 120, fmax=1 / 6))
    edge = edge * (0.5 + 0.5 * (bp < 0))      # more on the upper edge
    lin_y = stars_from(edge * 0.05, float(edge.sum()) * 0.05, np.array([0.62, 0.74, 1.0], F32), "young", rng, 80000, alpha=1.3, dyn=50, tint=0.5, smooth_frac=0.35, smooth_sig=(1.2, 3.0))
    lin += lin_y
    field_blobs(edge, 70, rng, sig=(2.5, 8.0), flux=(0.5, 3.0), color=(1.0, 0.34, 0.52), img=lin, gain=4.5)
    field_blobs(edge, 60, rng, sig=(1.2, 3.5), flux=(0.5, 3.0), color=(0.62, 0.76, 1.0), img=lin, gain=4.0)
    lin *= np.exp(-tau[..., None] * np.array([0.62, 0.95, 1.5], F32))
    # reddened glow seen through the thinner edges of the lane
    lin += (blur(edge, 6) * 0.04)[..., None] * np.array([1.0, 0.45, 0.35], F32)

    # ---------------------------------------------------------------- radio lobes (orange, false colour) + jet
    ca, sa = np.cos(AXIS), np.sin(AXIS)
    ax_ = dx * ca + dy * sa            # along the axis
    pp = -dx * sa + dy * ca            # across
    for sgn, L, Wd, amp in ((1, 560, 150, 1.0), (-1, 700, 190, 0.8)):
        s = ax_ * sgn / L
        wprof = Wd * np.clip(np.sin(np.pi * np.clip(s, 0, 1) ** 0.8), 0, None) ** 0.65 + 1e-3
        t = pp / wprof
        body = (s > 0.0) & (s < 1.0)
        rimmed = (0.55 + 0.45 * np.clip(np.abs(t), 0, 1) ** 2.0) * np.exp(-np.maximum(np.abs(t) - 0.8, 0) ** 2 * 7) * (np.abs(t) < 1.8)
        lobe = body * rimmed * (0.35 + 0.65 * (1 - s)) * smoothstep(0.0, 0.12, s)
        lobe = lobe.astype(F32) * lognoise(10 + sgn, 0.55, 1 / 250, 1 / 14, aniso=(1.0, 2.5), rot=AXIS)
        lobe = blur(lobe, 26.0)
        lin += (lobe * 0.050 * amp)[..., None] * np.array([1.0, 0.42, 0.14], F32)
    # inner lobes + jet (brighter, small)
    for sgn in (1, -1):
        s = ax_ * sgn
        inner = np.exp(-(((s - 120) / 90.0) ** 2) - (pp / (28 + 0.12 * s)) ** 2) * (s > 20)
        lin += (inner * 0.05)[..., None] * np.array([1.0, 0.5, 0.2], F32)
    jet = np.exp(-(pp / 2.2) ** 2) * (ax_ > 8) * np.exp(-ax_ / 130.0) * lognoise(15, 0.6, 1 / 60, 1 / 4)
    lin += (jet * 0.10)[..., None] * np.array([0.6, 0.72, 1.0], F32)

    # ---------------------------------------------------------------- field
    lin += bg_galaxies(42, n=40, ymax=0.95)
    lin += sky_base(42)
    lin += field_stars(4202, n=18000, fmin=0.008, alpha=1.38, fmax=5.0, spike_ang=0.3, n_spike=4, zone=(0.05, 0.95, 0.03, 0.8))
    lin += field_stars(4203, n=260, fmin=0.12, alpha=0.9, fmax=2.5, n_spike=0)
    return grade_save(lin, sid, exposure=1.35)


if __name__ == "__main__":
    render()
