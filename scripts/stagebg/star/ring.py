"""Ring Nebula (M57): thin bright barrel ring seen nearly end-on - green lip, yellow-orange body, red outer fringe,
subtle blue helium fill, dark dust knots on the inner edge, faint petal-like outer loops.

v2: no radial hair; thickness varies with azimuth (thick long sides, thin ends); colours ordered green->yellow->orange->red.
"""
from slib import *
from slib import _stamp
from helix import lanes

RING_RAMP = [(0.00, (0.30, 0.72, 0.40)), (0.10, (0.70, 0.78, 0.26)), (0.28, (0.92, 0.66, 0.18)), (0.52, (0.94, 0.40, 0.10)),
             (0.78, (0.74, 0.17, 0.07)), (1.00, (0.34, 0.07, 0.05))]


def render_ring(seed=11, T=None):
    T = T or Timer()
    cx, cy = 0.465 * W, 0.285 * H
    th = np.deg2rad(-62.0)
    A, B = 440.0, 326.0
    wx1, wy1 = warp_field(seed + 1, 5.0, 1 / 1000, 1 / 380)
    wx2, wy2 = warp_field(seed + 3, 1.3, 1 / 70, 1 / 9)
    rho, phi = ecoords(cx, cy, A, B, th, wx1 + wx2, wy1 + wy2)
    rhow, phiw = ecoords(cx, cy, A, B, th, wx1, wy1)
    c_, s_ = np.cos(th), np.sin(th)
    rng = np.random.default_rng(seed + 30)
    T.lap('geometry')

    patch = fnoise((H, W), 3.0, seed + 10, fmin=1 / 600, fmax=1 / 110)
    n_mid = lognorm(seed + 12, 0.40, 1 / 160, 1 / 12)
    n_fine = lognorm(seed + 20, 0.26, 1 / 50, 1 / 4.5, beta=2.0)
    edge_n = fnoise((H, W), 2.3, seed + 15, fmin=1 / 260, fmax=1 / 10)
    dust = np.clip(blur(lanes(seed + 21, 1 / 380, 1 / 60, 0.28), 2.5) * 1.4, 0, 1)
    T.lap('fields')

    # barrel: thick along the long sides (phi = +-pi/2 in ellipse frame), thin at the ends
    sn2 = np.sin(phi) ** 2
    r_in = 0.64 - 0.075 * sn2 + 0.006 * edge_n
    r_out = 1.00 + 0.012 * edge_n
    lobe = np.exp(0.30 * np.cos(2 * (phi - 0.35)) + 0.16 * np.cos(phi + 1.1))
    lobe = lobe / lobe.mean()
    t = (rho - r_in) / (r_out - r_in)                                    # 0 at inner lip .. 1 at outer rim
    body = smoothstep(-0.05, 0.06, t) * (1 - smoothstep(0.72, 1.02, t))
    body = body * (0.50 + 0.9 * np.exp(-t / 0.30)) * lobe
    body = body * n_mid * n_fine * np.exp(0.28 * np.clip(patch, -2.5, 2.5)) * (1 - 0.55 * dust * smoothstep(0.0, 0.25, t))
    lip = np.exp(-((t - 0.01) / 0.045) ** 2) * lobe * n_fine * (0.6 + 0.4 * n_mid)
    ct = np.clip(t + 0.05 * patch + 0.03 * fnoise((H, W), 2.5, seed + 24, fmin=1 / 160, fmax=1 / 18), 0, 1)
    rgb = ramp(ct, RING_RAMP)
    img = rgb * body[None] * 0.60 + col(np.array([0.30, 0.95, 0.62], F32), lip) * 0.28
    # outermost red fringe: thin, patchy, slightly beyond the ring
    fringe = np.exp(-((t - 1.04) / 0.07) ** 2) * (0.35 + 0.65 * smoothstep(-0.6, 1.0, patch)) * n_fine * lobe
    img = img + col(np.array([0.85, 0.16, 0.07], F32), fringe * 0.17)
    # subtle blue helium fill, brighter just inside the lip, with tiny structure
    fill = (1 - smoothstep(0.0, 0.10, t)) * (rho < 1.0) * (0.55 + 0.45 * np.exp(-(rho / 0.5) ** 2))
    fill = fill * lognorm(seed + 17, 0.20, 1 / 320, 1 / 16, beta=2.8)
    img = img + col(np.array([0.10, 0.34, 0.80], F32), fill * 0.075) + col(np.array([0.10, 0.62, 0.62], F32), fill * 0.04 * smoothstep(0.3, 0.6, rho))
    T.lap('ring body')

    # ----------------------------------------------------- faint outer petal loops
    halo = np.zeros((H, W), F32)
    for k, (rb, amp, ph0, nlobe) in enumerate([(1.40, 0.060, 0.3, 4.0), (1.78, 0.035, 1.9, 5.0), (1.16, 0.045, 4.2, 3.0)]):
        petal = rb + 0.11 * np.abs(np.sin(0.5 * nlobe * (phiw + ph0)))
        rarc = rhow + 0.012 * fnoise((H, W), 3.0, seed + 31 + k, fmin=1 / 600, fmax=1 / 120)
        win = 0.15 + 0.85 * smoothstep(-0.3, 0.9, fnoise((H, W), 3.0, seed + 35 + k, fmin=1 / 700, fmax=1 / 130))
        halo += amp * np.exp(-((rarc - petal) / 0.030) ** 2) * win
    halo = blur(halo, 1.4) * lognorm(seed + 38, 0.6, 1 / 240, 1 / 8, beta=2.2)
    diffuse = np.exp(-((rho - 1.18) / 0.34) ** 2) * lognorm(seed + 39, 0.5, 1 / 400, 1 / 24) * smoothstep(0.95, 1.1, rho) * 0.006
    img = img + col(np.array([0.20, 0.62, 0.55], F32), halo * 0.24) + col(np.array([0.85, 0.20, 0.10], F32), halo * 0.30 + diffuse)
    T.lap('halo')

    # ----------------------------------------------------- dark knots with bright rims (inner edge) and short tails
    nk = 520
    tk = rng.normal(0.02, 0.05, nk)
    pk = rng.random(nk) * 2 * np.pi
    rk = (0.64 - 0.075 * np.sin(pk) ** 2) + tk * 0.4 + 0.03
    u = rk * np.cos(pk) * A
    v = rk * np.sin(pk) * B
    kx = cx + c_ * u - s_ * v
    ky = cy + s_ * u + c_ * v
    dx, dy = kx - cx, ky - cy
    dn = np.hypot(dx, dy)
    dx, dy = dx / dn, dy / dn
    hd, tl, ab = stamp_comets(kx, ky, dx, dy, 2.0 + 2.4 * rng.random(nk) ** 1.5, 20 + 55 * rng.random(nk) ** 1.5,
                              0.20 * (0.4 + rng.random(nk)), 0.06 * (0.4 + rng.random(nk)), absorb_amp=0.9)
    img = img * (1 - np.clip(ab, 0, 0.6))[None] + col(np.array([0.60, 0.95, 0.50], F32), hd) + col(np.array([0.95, 0.40, 0.12], F32), tl)
    T.lap('knots')

    img = clarity(img, sigma=22, amount=0.14)
    img = clarity(img, sigma=6, amount=0.10)

    # ----------------------------------------------------- central star (+ close companion), field stars, galaxies, sky
    cs = np.zeros((3, H, W), F32)
    _stamp(cs, cx + 3, cy - 2, 4.5, np.array([0.85, 0.92, 1.0], F32), 1.35)
    _stamp(cs, cx + 22, cy + 15, 1.1, np.array([1.0, 0.9, 0.75], F32), 1.35)
    r2c = (XX - cx - 3) ** 2 + (YY - cy + 2) ** 2
    cs += col(np.array([0.35, 0.60, 1.0], F32), np.exp(-r2c / (2 * 8.0 ** 2)).astype(F32) * 0.28)
    dens = np.exp(0.5 * fnoise((H, W), 3.0, seed + 60, fmin=1 / 900, fmax=1 / 120)) * (0.8 + 0.5 * (YY / H) + 0.4 * (XX / W))
    bright = [(0.84, 0.065, 11.0, (0.85, 0.9, 1.0), 1.0), (0.10, 0.17, 4.5, (1.0, 0.9, 0.75), 0.0),
              (0.91, 0.28, 3.8, (1.0, 0.85, 0.65), 0.0), (0.16, 0.52, 6.5, (0.82, 0.88, 1.0), 0.5),
              (0.72, 0.58, 2.6, (1.0, 0.95, 0.9), 0.0), (0.35, 0.80, 7.0, (1.0, 0.9, 0.78), 0.0),
              (0.88, 0.86, 3.5, (0.9, 0.93, 1.0), 0.0), (0.55, 0.075, 2.6, (0.95, 0.95, 1.0), 0.0)]
    stars = starfield(seed + 61, n_faint=12000, n_mid=200, bright=bright, density=dens, spike_angle=np.deg2rad(18), slope=1.5)
    gal = galaxies(seed + 62, 90, 0.0, 0.8, amp=(0.07, 0.65), size=(1.8, 6.5))
    sky = sky_background(seed + 63, level=0.0150, cirrus=0.3)
    T.lap('stars')
    img = 0.95 * np.tanh(img / 0.95)
    ex = exposure_for(img, pct=93.0, target=0.74, sat=1.15)
    lin = img + cs + stars + gal + sky
    lin = bloom_soft(lin, thresh=0.7 / ex, strength=0.10)
    lin = vignette(lin, 0.18)
    lin = calm(lin, 0.50, 0.42)
    return lin, ex


def render(sid='s011', T=None):
    T = T or Timer()
    lin, ex0 = render_ring(11, T)
    p, ex = finish(lin, sid, exposure=ex0, sat=1.15)
    T.lap('finish exposure=%.3f' % ex)
    return p
