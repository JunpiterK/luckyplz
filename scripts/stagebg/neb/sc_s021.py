"""s021 Pleiades: blue stars wrapped in smooth brushed-looking blue reflection fibres, faint brown dust, dark gaps."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib_nebA import *

SEED = 21

# (u, v, flux, colour, nebula weight, nebula scale px)
STARS = [
    (0.470, 0.255, 46.0, (0.80, 0.88, 1.0), 0.45, 70),    # Alcyone
    (0.575, 0.325, 30.0, (0.78, 0.86, 1.0), 0.30, 60),    # Atlas
    (0.395, 0.150, 34.0, (0.74, 0.84, 1.0), 0.95, 80),    # Electra
    (0.285, 0.265, 33.0, (0.78, 0.86, 1.0), 1.15, 85),    # Maia
    (0.355, 0.385, 30.0, (0.76, 0.85, 1.0), 1.70, 95),    # Merope
    (0.330, 0.315, 15.0, (0.80, 0.88, 1.0), 0.45, 55),    # Taygeta
    (0.600, 0.300, 13.0, (0.85, 0.90, 1.0), 0.25, 45),    # Pleione
    (0.425, 0.335, 10.0, (0.82, 0.88, 1.0), 0.30, 45),    # Celaeno
    (0.380, 0.425, 8.5, (0.85, 0.9, 1.0), 0.45, 45),      # Asterope
    (0.505, 0.205, 6.0, (0.9, 0.93, 1.0), 0.0, 1),
    (0.545, 0.395, 5.0, (1.0, 0.9, 0.78), 0.0, 1),
    (0.200, 0.150, 5.5, (1.0, 0.88, 0.72), 0.0, 1),
    (0.700, 0.120, 4.5, (0.85, 0.9, 1.0), 0.0, 1),
    (0.150, 0.420, 4.0, (1.0, 0.9, 0.8), 0.0, 1),
    (0.780, 0.250, 3.6, (0.8, 0.88, 1.0), 0.0, 1),
    (0.620, 0.470, 3.4, (1.0, 0.85, 0.65), 0.0, 1),
    (0.080, 0.080, 3.4, (1.0, 0.93, 0.85), 0.0, 1),
]


def render(sid="s021", quiet=False):
    T0 = Timer()
    yy, xx = yx()
    u, v = xx / W, yy / H
    # ---- fibre flow: streams down and to the right out of the cluster, wandering; second family crossing at a shallow angle
    ang1 = flow_const(1.00, 0.40, SEED + 1, lo=1/1400, hi=1/300)
    ang1 = ang1 + 0.35 * np.arctan2(yy - 0.30 * H, xx - 0.28 * W) * 0.0   # keep global direction coherent
    ang1 = ang1 + 0.30 * np.exp(-((u - 0.33) ** 2 + (v - 0.33) ** 2) / 0.05) * (np.arctan2(yy - 0.33 * H, xx - 0.33 * W) - 1.0)
    f1 = lic(ang1, SEED + 2, steps=34, h=1.25)
    ang2 = flow_const(0.55, 0.45, SEED + 3, lo=1/1400, hi=1/300)
    f2 = lic(ang2, SEED + 4, steps=24, h=1.1)
    f3 = lic(flow_const(1.25, 0.4, SEED + 5, lo=1/1400, hi=1/300), SEED + 6, steps=44, h=1.5, beta=0.8)
    T0.lap("lic")
    # ---- nebula strength: each bright star lights the dust around it
    S = np.zeros((H, W), F32)
    for (su, sv, fl, col, wgt, sc) in STARS:
        if wgt <= 0:
            continue
        r = np.hypot(xx - su * W, yy - sv * H)
        S += wgt * fl ** 0.55 / (1.0 + (r / (0.60 * sc)) ** 1.65)
    # a trailing streamer of lit dust running to the lower right out of Merope / Maia
    tx, ty = 0.36 * W, 0.40 * H
    ca, sa = np.cos(1.0), np.sin(1.0)
    al = (xx - tx) * ca + (yy - ty) * sa
    pe = -(xx - tx) * sa + (yy - ty) * ca
    S += 0.9 * np.exp(-(pe / (110 + 0.18 * np.maximum(al, 0))) ** 2) * np.exp(-np.maximum(al, 0) / 620.0) * (al > -80)
    S = S / 14.0
    big = fb(SEED + 7, 2.8, 1 / 1500, 1 / 220)
    big = warp_by(big, SEED + 8, 40, fmin=1 / 700, fmax=1 / 150)
    pat = smoothstep(-0.9, 0.9, big)                       # dust is present here / absent there
    pat2 = smoothstep(-0.2, 1.2, fb(SEED + 9, 2.6, 1 / 900, 1 / 90))
    fine = fb(SEED + 10, 1.6, 1 / 60, 0.5, aniso=(2.5, 1.0), rot=0.9)
    fil = 0.60 * f1 + 0.28 * f2 + 0.20 * f3
    tq = turb(SEED + 40, 1 / 1200, 1 / 9, 2.8, w1=40, w2=5)
    I = S * (0.40 + 0.60 * pat) * np.exp(0.20 * fil + 0.04 * fine + 0.55 * tq)
    # extended haze: very faint, brushed, mostly toward the lower right
    drift = smoothstep(0.1, 0.9, 0.55 * u + 0.45 * v)
    haze = 0.012 * (0.35 + 0.65 * pat2) * np.exp(0.5 * f1 + 0.3 * f3) * (0.3 + 0.7 * drift) * np.exp(-((v - 0.42) / 0.38) ** 2)
    I = I + haze
    # dark gaps: foreground dust threads absorbing the blue
    lane = fb(SEED + 11, 2.1, 1 / 700, 1 / 18, aniso=(3.5, 1.0), rot=-1.15)
    tau_l = 0.9 * smoothstep(1.1, 2.4, lane) * smoothstep(0.1, 0.7, 0.6 * u + 0.4 * v)
    I = I * np.exp(-tau_l)
    I = I * lower_calm(v, 0.48, 0.90, 0.40)
    I = ndi.gaussian_filter(I, 0.8)
    I = I / np.percentile(I, 99.7) * 1.0
    I = I / (1 + 0.55 * I)                       # soft shoulder, stays blue
    t = np.clip(I * 1.0, 0, 1.4)
    E = glow_ramp(t, "refl") * (I * 0.85)[None]
    # whiter, less saturated right next to the stars
    # ---- brown dust (IFN): barely scattering, warm grey, patchy
    dpat = smoothstep(-0.1, 1.3, fb(SEED + 12, 2.7, 1 / 1100, 1 / 70))
    dfib = lic(flow_const(0.75, 0.25, SEED + 13, lo=1/2400, hi=1/900), SEED + 14, steps=40, h=1.4, beta=0.7)
    D = 0.0035 * dpat * np.exp(0.7 * dfib) * (0.25 + 0.75 * smoothstep(0.35, 0.9, v)) * np.exp(-((v - 0.78) / 0.35) ** 2)
    Ed = np.array([0.55, 0.42, 0.36], F32)[:, None, None] * D[None]
    Tdust = np.exp(-1.2 * D / 0.01 * 0.15)
    img = E + Ed
    T0.lap("nebula")
    # ---- stars
    Tstar = np.exp(-tau_l).astype(F32)
    dens = np.clip(0.80 - 0.15 * smoothstep(0.4, 0.8, v) + 0.25 * fb(SEED + 15, 2.6, 1 / 1500, 1 / 300), 0.3, 1.0)
    clus = [(0.43 * W, 0.28 * H, 190, 140, 1.0)]
    bright = [(a, b, c, d) for (a, b, c, d, _, _) in STARS]
    st = stars(SEED, Tstar, n=48000, bright=bright, density=dens, cluster=clus, gain=1.25, spike_thr=14.0, spike_len=0.34,
               halo_thr=0.4, fade=(0.55, 0.92, 0.5), slope=1.75, fmax=7.0)
    T0.lap("stars")
    lin = img + st
    lin = base.bloom(lin, strength=0.20, sigmas=(5, 16, 55), weights=(0.45, 0.3, 0.25), thresh=1.2)
    for (su, sv, fl, col, wgt, sc) in STARS[:9]:
        r = np.hypot(xx - su * W, yy - sv * H)
        img += np.array(col, F32)[:, None, None] * (fl * 0.010 / (1.0 + (r / 24.0) ** 1.7))[None] * np.array([0.55, 0.75, 1.0], F32)[:, None, None]
    lin = img + st
    ex = 1.25
    enc = finish(lin, sid, exposure=ex, target=0.125, sat=1.05, desat=0.15, cap=(0.43, 0.66, 0.50), lift=(0.006, 0.006, 0.014), quiet=quiet)
    T0.lap("finish")
    return enc


if __name__ == "__main__":
    render()
