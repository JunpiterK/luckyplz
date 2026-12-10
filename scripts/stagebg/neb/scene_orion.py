"""s007 Orion Nebula (M42): HDR-compressed emission (colour follows log-brightness: cream core -> teal ring ->
pink -> red -> blue haze), gull-wing arcs, soft Fish Mouth dust bay, M43 comma, brown filamentary dust below."""
import numpy as np
from scipy import ndimage as ndi
from base import *
import base
from nebulib import *
from dustlib import *

CX, CY = 610.0, 905.0


def wing(xx, yy, side, lift, sig_up, sig_dn, reach, seed, y_shift=0.0, start=30.0):
    """one gull-wing arc leaving the core to the left (side=-1) or right (+1); sharp underside, soft top side"""
    H, W = xx.shape
    dxs = (xx - CX) * side
    ax = np.maximum(dxs, 0)
    warp = 55 * fnoise((H, W), 2.8, seed + 7, fmin=1 / 900, fmax=1 / 160)
    yc = CY + y_shift - lift * (ax / 600.0) ** 1.45 + warp
    d = yy - yc
    sig = np.where(d < 0, sig_up * (1 + 0.9 * ax / 600.0), sig_dn * (1 + 0.5 * ax / 600.0))
    prof = np.exp(-(d / sig) ** 2)
    along = np.exp(-(ax / reach) ** 1.25) * smoothstep(start, 190, ax)
    return (prof * along).astype(F32)


def build_emission(seed):
    H, W = HH, WH
    yy, xx = np.mgrid[0:H, 0:W].astype(F32)
    dx, dy = xx - CX, yy - CY
    r = np.hypot(dx, dy)
    core = 1.0 / (1 + (r / 16.0) ** 2) ** 1.15
    inner = np.exp(-(np.hypot(dx / 1.25, dy) / 135.0) ** 1.35)
    halo = np.exp(-(np.hypot(dx / 1.7, dy / 1.0) / 330.0) ** 1.1)
    far = np.exp(-(np.hypot(dx / 2.1, dy / 1.0) / 800.0) ** 1.0)
    wl = wing(xx, yy, -1, 360, 95, 38, 520, seed + 1)
    wr = wing(xx, yy, +1, 300, 110, 42, 640, seed + 2, y_shift=30)
    wl2 = wing(xx, yy, -1, 560, 70, 30, 470, seed + 3, y_shift=-40)
    wr2 = wing(xx, yy, +1, 470, 80, 32, 540, seed + 4, y_shift=-30)
    # the Bright Bar: a sharp-edged ridge SE of the core
    bx, by = dx * np.cos(0.55) + dy * np.sin(0.55), -dx * np.sin(0.55) + dy * np.cos(0.55)
    bar = np.exp(-((by - 150) / 26.0) ** 2) * np.exp(-((bx - 40) / 210.0) ** 2) * smoothstep(-0.2, 0.2, by - 120)
    ring = np.exp(-((np.hypot(dx / 1.3, dy) - 245) / 70.0) ** 2) * (0.6 + 0.4 * np.clip(dy / 200 + 0.5, 0, 1))
    I = 14.0 * core + 3.4 * inner + 0.55 * ring + 0.26 * halo + 0.04 * far + 0.85 * wl + 0.80 * wr + 0.45 * wl2 + 0.40 * wr2 + 0.34 * bar
    # scooped cavity around the Trapezium
    I = I * (1 - 0.30 * np.exp(-((r - 95) / 34.0) ** 2))
    # filament texture: smooth near the core, filamentary and region-dependent outside (flow-aligned by a warp)
    a = multi((H, W), seed + 20, [(2.7, 1 / 1000, 1 / 120, 1.0), (2.5, 1 / 320, 1 / 40, 0.62), (2.1, 1 / 100, 1 / 12, 0.26)],
              aniso=(1.0, 1.5), rot=0.1)
    a = warp_by(a, seed + 21, 40, fmin=1 / 900, fmax=1 / 180, amp2=16, fmin2=1 / 140, fmax2=1 / 26)
    m = np.exp(0.38 * a)
    vary = 0.30 + 0.70 * smoothstep(90, 420, r)
    I = I * (1 + (m - 1) * vary)
    I = I * np.exp(0.05 * multi((H, W), seed + 23, [(1.8, 1 / 40, 0.25, 1.0)]) * (0.3 + 0.7 * vary))
    return I.astype(F32), r


def dust_bay(seed):
    """Fish Mouth: soft translucent wedge from the left pointing at the core, plus a thin lane between core and M43"""
    H, W = HH, WH
    pol = [(-60, 560), (150, 650), (330, 760), (470, 850), (535, 893), (468, 915), (350, 940), (210, 985), (-60, 1090)]
    pts = chaikin(pol, 3, closed=True)
    sd = sdf(poly_mask([(float(x), float(y)) for x, y in pts], H, W, ss=1))
    lane = capsule_sd(H, W, [(520, 800), (640, 815), (780, 800)], [9, 20, 9])
    sd = smin(sd, lane, 30.0)
    return smoke(sd, seed + 30, tau=2.3, feather=(40.0, 120.0), edge=(26.0, 12.0, 3.0), warp_amp=34.0, wisp_tau=0.5, wisp_reach=80.0,
                 dens_amp=0.5, dens_scales=(1 / 400, 1 / 30))


def lower_dust(seed):
    """brown filamentary dust, lit from above by the nebula, thickening toward the bottom"""
    H, W = HH, WH
    yy = np.arange(H, dtype=F32)[:, None]
    prof = fnoise((W,), 2.3, seed + 40, fmin=1 / 900, fmax=1 / 70)[None, :]
    sd = (0.58 * H + 0.05 * H * prof - yy).astype(F32) + 0 * np.zeros((1, W), F32)
    D = smoke(sd, seed + 41, tau=3.0, feather=(80.0, 260.0), edge=(40.0, 18.0, 4.0), warp_amp=60.0, wisp_tau=0.0, dens_amp=0.4,
              dens_scales=(1 / 500, 1 / 40))
    cl = multi((H, W), seed + 42, [(2.6, 1 / 800, 1 / 60, 1.0), (2.2, 1 / 200, 1 / 18, 0.5)], aniso=(1.0, 2.6), rot=0.08)
    rid = smoothstep(-0.9, 1.6, cl)
    rho = D["rho"] * (0.35 + 1.1 * rid) * (0.6 + 0.4 * smoothstep(0.55, 0.9, yy / H))
    return D, rho.astype(F32)


def m43(seed):
    """small comma-shaped reflection/emission nebula NE of the core with its own star and a tail"""
    H, W = HH, WH
    yy, xx = np.mgrid[0:H, 0:W].astype(F32)
    cx, cy = 705.0, 735.0
    dx, dy = xx - cx, yy - cy
    # comma: round head + tail curling up and to the right
    t = np.clip(dx / 150.0, 0, 1)
    tail_y = -70 * t ** 1.4
    head = np.exp(-(np.hypot(dx, dy) / 40.0) ** 1.6)
    tail = np.exp(-((dy - tail_y) / (16 + 14 * (1 - t))) ** 2) * np.exp(-(np.maximum(dx, 0) / 120.0) ** 1.5) * (dx > -10)
    I = head * 1.0 + tail * 0.55
    I = I * (0.75 + 0.45 * np.clip(fnoise((H, W), 2.2, seed + 50, fmin=1 / 200, fmax=1 / 8), -1.5, 1.5))
    return np.clip(I, 0, None).astype(F32)


def render(sid="s007", seed=7, quiet=False):
    T0 = Timer()
    H, W = HH, WH
    yy, xx = np.mgrid[0:H, 0:W].astype(F32)
    I, r = build_emission(seed)
    T0.lap("emission")
    Dm = dust_bay(seed)
    Dl, rho_l = lower_dust(seed)
    Tm, Tl = Dm["T"], np.exp(-3.2 * rho_l).astype(F32)
    Tdust = Tm * Tl
    M43 = m43(seed)
    T0.lap("dust")

    # --- HDR colour: hue follows compressed log brightness
    Iobs = I * Tdust
    Q = np.log1p(Iobs * 3.2) / np.log1p(3.2 * 16.0)
    Q = np.clip(Q, 0, 1.0)
    col = ramp(Q, [(0.0, (0.10, 0.12, 0.32)), (0.14, (0.34, 0.08, 0.26)), (0.30, (0.72, 0.09, 0.20)), (0.46, (0.92, 0.17, 0.26)),
                   (0.62, (0.96, 0.40, 0.42)), (0.76, (0.62, 0.80, 0.66)), (0.88, (0.80, 0.93, 0.80)), (1.0, (1.0, 0.92, 0.74))])
    lum = (Q ** 1.35) * 0.95
    img = col * lum[None]
    # blue reflection haze far from the core, strongest at the top (NGC 1977 side)
    top = np.exp(-((yy / H - 0.10) / 0.12) ** 2) * (0.5 + 0.5 * np.clip(fnoise((H, W), 2.6, seed + 60, fmin=1 / 900, fmax=1 / 60), -1.5, 1.5))
    refl = np.array([0.20, 0.32, 0.72], F32)[:, None, None] * (0.050 * top * Tdust)[None]
    ngc = np.exp(-(np.hypot((xx - 560) / 1.3, yy - 200) / 150.0) ** 1.5) * (0.7 + 0.3 * np.clip(fnoise((H, W), 2.4, seed + 61, fmin=1 / 200, fmax=1 / 10), -1.5, 1.5))
    refl = refl + np.array([0.30, 0.46, 0.95], F32)[:, None, None] * (0.075 * ngc)[None]
    img = img + refl
    # M43 (blue-white head, comma tail), separated from the core by the dust lane (Tm)
    m43c = ramp(np.clip(M43, 0, 1.2), [(0.0, (0.40, 0.14, 0.34)), (0.4, (0.55, 0.45, 0.85)), (0.8, (0.75, 0.82, 1.0)), (1.2, (1.0, 1.0, 1.0))])
    img = img * (1 - 0.6 * np.clip(M43, 0, 1))[None] + m43c * (0.40 * M43 * Tm)[None]
    # --- dust shading: brown, lit from above (the nebula is above it) with warm edge light on the Fish Mouth
    Sl = light_scatter(rho_l, shear=0.05, k=1 / 160.0)
    near = np.exp(-np.maximum(yy - CY, 0) / 900.0)
    brown = ramp(np.clip(Sl * 0.9, 0, 1.2), [(0.0, (0.0, 0.0, 0.0)), (0.2, (0.10, 0.04, 0.03)), (0.6, (0.40, 0.16, 0.08)), (1.0, (0.62, 0.20, 0.09))])
    img = img + brown * (0.30 * near)[None] * (1 - Tl)[None] * 0 + brown * (0.20 * near * (1 - Tl) * smoothstep(0.50, 0.60, yy / H))[None]
    Sm = light_scatter(Dm["rho"], shear=-0.1, k=1 / 90.0)
    img = img + np.array([0.55, 0.20, 0.10], F32)[:, None, None] * (0.05 * Sm * np.exp(-r / 500.0))[None]
    T0.lap("colour")
    # --- stars: dense ONC cluster at the core, Trapezium, gradient toward the nebula
    tz = [(CX - 9, CY - 6, 13.0), (CX + 7, CY - 9, 9.0), (CX + 4, CY + 8, 7.5), (CX - 6, CY + 10, 5.0)]
    bright = [(x / W, y / H, f, (0.80, 0.88, 1.0)) for x, y, f in tz]
    bright += [(0.14, 0.06, 9.0, (0.85, 0.9, 1.0)), (0.88, 0.16, 5.0, None), (0.34, 0.20, 4.0, None), (0.80, 0.52, 3.5, None),
               (0.24, 0.45, 3.0, None), (0.52, 0.083, 6.0, (0.75, 0.85, 1.0)), (0.57, 0.0835, 4.5, (0.75, 0.85, 1.0))]
    dens = np.clip(0.50 + 0.5 * np.exp(-((r / 700.0) ** 2)) + 0.15 * fnoise((H, W), 2.6, seed + 62, fmin=1 / 1500, fmax=1 / 300), 0.2, 1.0)
    stars = starfield(seed, Tdust, n=36000, bright=bright, density=dens, fade=(0.55, 0.92, 0.45),
                      cluster=[(CX, CY, 150, 520, 1.0), (CX + 20, CY - 40, 60, 140, 1.0)], spike_thr=7.0, spike_len=0.6)
    T0.lap("stars")
    lin = img + stars
    lin = base.bloom(lin, strength=0.07, sigmas=(5, 16, 50), weights=(0.45, 0.3, 0.25))
    enc = finish(lin, sid, target=0.13, sat=1.0, desat=0.0, cap=(0.43, 0.66, 0.50), quiet=quiet)
    T0.lap("finish")
    return enc


if __name__ == "__main__":
    render()
