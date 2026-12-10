"""Cat's Eye Nebula (NGC 6543), v2 rebuild.

Compact nest of overlapping limb-brightened elliptical bubbles with crisp blue-white limbs and red-pink rims (the rims are
partly occluded by other bubbles' ionised interiors), twisted arcs, a bright central star and two opposite
low-ionisation knots (FLIERS); surrounded by ~11 smooth, evenly spaced, very faint complete rings and a ragged,
faint green halo.  No fibre / spider-web layer, no per-pixel polar noise.
"""
from slib import *
from slib import _stamp


def rot2(x, y, a):
    c, s = np.cos(a), np.sin(a)
    return c * x + s * y, -s * x + c * y


class Core:
    def __init__(self):
        self.fill = np.zeros((H, W), F32)      # ionised O III interior
        self.limb = np.zeros((H, W), F32)      # bright thin limbs
        self.rim = np.zeros((H, W), F32)       # red N II / H-alpha rims
        self.occ = np.zeros((H, W), F32)       # interior coverage (occludes rims of other bubbles)
        self.inside = []


def bubble(C, cx, cy, R, ax, ay, ang, wx, wy, fill=0.6, ri=0.80, limb=0.8, rim=0.7, nz=None, nzamp=0.0, limb_w=0.050, rim_w=0.060):
    rho, phi = ecoords(cx, cy, ax * R, ay * R, ang, wx, wy)
    if nz is not None:
        rho = rho + nzamp * nz
    inner = (1 - smoothstep(0.985, 1.015, rho))
    C.fill += fill * shell(rho, 1.0, ri, soft=0.02) * inner
    # limb: sharp bright line just inside the edge, slightly brighter on one side (phase) so bubbles look 3D
    side = 0.65 + 0.35 * np.cos(phi - 0.7 * ang - 1.0)
    C.limb += limb * np.exp(-((rho - 0.985) / limb_w) ** 2) * side
    C.rim += rim * np.exp(-((rho - (1.0 + 1.4 * rim_w)) / rim_w) ** 2)
    C.inside.append((inner, rim, rho))
    return rho, phi


def arc(C, cx, cy, R, ax, ay, ang, wx, wy, w, phi0, phiw, amp, red=0.7):
    rho, phi = ecoords(cx, cy, ax * R, ay * R, ang, wx, wy)
    dphi = np.angle(np.exp(1j * (phi - phi0)))
    win = smoothstep(phiw, phiw * 0.35, np.abs(dphi))
    sc = min(ax, ay) * R
    C.limb += amp * win * np.exp(-((rho - 1.0) * sc / w) ** 2)
    C.rim += amp * red * win * np.exp(-((rho - 1.0 - 1.8 * w / sc) * sc / (w * 1.5)) ** 2)


def render_cateye(seed=17, T=None):
    T = T or Timer()
    cx, cy = 600.0, 0.325 * H
    R = 215.0
    ax_ang = np.deg2rad(-38.0)         # symmetry axis (towards upper right)
    rng = np.random.default_rng(seed)
    wx1, wy1 = warp_field(seed + 1, 5.0, 1 / 700, 1 / 200)
    wx2, wy2 = warp_field(seed + 2, 1.2, 1 / 90, 1 / 14)
    wx, wy = wx1 + wx2, wy1 + wy2
    nz1 = fnoise((H, W), 2.4, seed + 3, fmin=1 / 300, fmax=1 / 25)
    C = Core()
    ca, sa = np.cos(ax_ang), np.sin(ax_ang)

    def off(t, s):
        return cx + R * (ca * t - sa * s), cy + R * (sa * t + ca * s)

    # ---- nested bubbles ----
    bubble(C, cx, cy, R, 1.00, 0.93, ax_ang + 0.35, wx, wy, fill=0.30, ri=0.88, limb=0.55, rim=0.85, nz=nz1, nzamp=0.008)
    for (t, s, a_, b_, an, f, l, r) in [(0.38, 0.04, 0.60, 0.47, 1.15, 0.80, 1.00, 0.90), (-0.36, -0.04, 0.57, 0.48, -1.05, 0.80, 1.00, 0.90),
                                        (0.10, 0.29, 0.42, 0.32, 0.65, 0.55, 0.85, 0.75), (-0.12, -0.30, 0.40, 0.31, -0.55, 0.55, 0.85, 0.75),
                                        (0.56, -0.22, 0.30, 0.22, 0.30, 0.45, 0.75, 0.70), (-0.56, 0.24, 0.29, 0.22, -0.30, 0.45, 0.75, 0.70)]:
        p = off(t, s)
        bubble(C, p[0], p[1], R, a_, b_, ax_ang + an, wx, wy, fill=f, ri=0.80, limb=l, rim=r, nz=nz1, nzamp=0.010)
    bubble(C, cx, cy, R, 0.68, 0.27, ax_ang + 0.05, wx, wy, fill=1.0, ri=0.70, limb=1.1, rim=0.6, nz=nz1, nzamp=0.006)
    T.lap('bubbles')

    # ---- twisted arcs ----
    for k in range(7):
        pc = off(rng.uniform(-0.40, 0.40), rng.uniform(-0.40, 0.40))
        a_ = rng.uniform(0.40, 0.95)
        arc(C, pc[0], pc[1], R, a_, a_ * rng.uniform(0.55, 0.92), rng.uniform(0, np.pi), wx, wy, rng.uniform(3.5, 6.0),
            rng.uniform(-np.pi, np.pi), rng.uniform(0.8, 1.7), rng.uniform(0.5, 0.9), rng.uniform(0.35, 0.75))
    for k in range(3):
        pc = off(rng.uniform(-0.3, 0.3), rng.uniform(-0.3, 0.3))
        a_ = rng.uniform(1.05, 1.22)
        arc(C, pc[0], pc[1], R, a_, a_ * rng.uniform(0.80, 0.95), rng.uniform(0, np.pi), wx, wy, rng.uniform(4.5, 7.0),
            rng.uniform(-np.pi, np.pi), rng.uniform(0.6, 1.0), 0.5, 0.9)
    T.lap('arcs')

    # ---- occlude rims by other bubbles' interiors, then smooth multi-scale mottling (clean, not cottony) ----
    occ = np.zeros((H, W), F32)
    for inner, _, _ in C.inside:
        occ = np.maximum(occ, inner)
    occ = blur(occ, 3.0)
    rim_vis = C.rim * (1 - 0.65 * occ)
    n_mid = lognorm(seed + 11, 0.50, 1 / 300, 1 / 24)
    n_fine = lognorm(seed + 12, 0.30, 1 / 80, 1 / 4.0, beta=2.2)
    fill = C.fill * n_mid * n_fine
    limb = C.limb * n_fine * n_mid * lognorm(seed + 14, 0.45, 1 / 120, 1 / 6, beta=2.2)
    rimv = rim_vis * lognorm(seed + 13, 0.50, 1 / 160, 1 / 9.0, beta=2.3) * n_mid
    rho0, _ = ecoords(cx, cy, 1.15 * R, 1.08 * R, 0.0, wx1, wy1)
    core_env = 1 - smoothstep(1.0, 1.25, rho0)
    haze = np.exp(-(rho0 / 0.85) ** 2) * 0.12 * lognorm(seed + 16, 0.25, 1 / 200, 1 / 12)
    T.lap('structure')

    # ---- jets / FLIERS: two opposite knot groups with bright heads and tails along the axis ----
    kx, ky, dx_, dy_, hs, tl, am = [], [], [], [], [], [], []
    for sgn in (1, -1):
        for j in range(7):
            t = sgn * (1.18 + 0.60 * rng.random() ** 1.3) if j else sgn * 1.34
            s = rng.normal(0, 0.14) if j else 0.0
            px, py = off(t, s)
            kx.append(px); ky.append(py)
            ddx, ddy = px - cx, py - cy
            dn = np.hypot(ddx, ddy)
            dx_.append(ddx / dn); dy_.append(ddy / dn)
            hs.append(6.5 if j == 0 else 1.6 + 2.6 * rng.random())
            tl.append(42 if j == 0 else 12 + 16 * rng.random())
            am.append(1.3 if j == 0 else 0.35 + 0.45 * rng.random())
    jh, jt, _ = stamp_comets(np.array(kx), np.array(ky), np.array(dx_), np.array(dy_), np.array(hs), np.array(tl),
                             0.45 * np.array(am), 0.12 * np.array(am))
    jh = blur(jh, 1.0)
    jt = blur(jt, 1.6)
    T.lap('jets')

    # ---- evenly spaced faint concentric rings: smooth, complete, slightly off-centre drift ----
    rings = np.zeros((H, W), F32)
    drift = np.array([0.0, 0.0])
    rho_s, phi_s = ecoords(cx, cy, R, R, 0.0, wx1 * 0.4, wy1 * 0.4)
    for k in range(11):
        drift = drift + rng.normal(0, 1.2, 2)
        rho_r, phi_r = ecoords(cx + drift[0], cy + drift[1], R, R * 0.985, 0.0, wx1 * 0.4, wy1 * 0.4)
        r0 = 1.34 + 0.082 * k
        ang = fnoise((2048,), 3.0, seed + 40 + k, fmin=1 / 1200, fmax=1 / 500)
        ai = ((phi_r + np.pi) / (2 * np.pi) * 2048).astype(int) % 2048
        am_ = 0.62 + 0.38 * np.tanh(ang)[ai]
        w_ = 0.034 + 0.0008 * k
        rings += (0.032 * np.exp(-0.07 * k)) * gring(rho_r, r0, w_) * am_
    rings = blur(rings, 1.5) * lognorm(seed + 70, 0.16, 1 / 500, 1 / 60)

    # ---- ragged faint halo: dense faint cloud with ragged outer edge ----
    rho_h, phi_h = ecoords(cx, cy, R, R, 0.0, wx1, wy1)
    hn = sample_polar(polar_noise(seed + 71, R=512, P=2048, beta=2.2, aniso=(1.0, 1.0), fmin=1 / 700, fmax=0.06), rho_h, phi_h, 4.0)
    edge_r = 2.45 + 0.34 * hn + 0.10 * fnoise((H, W), 2.6, seed + 73, fmin=1 / 400, fmax=1 / 40)
    halo = (1 - smoothstep(edge_r - 0.35, edge_r + 0.08, rho_h)) * smoothstep(1.0, 1.5, rho_h)
    halo = halo * np.exp(-0.55 * (rho_h - 1.2).clip(0)) * lognorm(seed + 72, 0.55, 1 / 320, 1 / 14, beta=2.6)
    halo = blur(halo, 2.0) * 0.017
    T.lap('rings+halo')

    # ---- assemble ----
    softc = lambda x, c: c * np.tanh(x / c)
    c_fill = np.array([0.05, 0.62, 0.50], F32)
    c_limb = np.array([0.40, 0.95, 0.92], F32)
    c_rim = np.array([1.0, 0.10, 0.15], F32)
    img = (col(c_fill, softc(fill, 0.9) * 0.55 + haze * core_env) + col(c_limb, softc(limb, 1.0) * 0.30) +
           col(c_rim, softc(rimv, 1.0) * 0.46) + col(np.array([0.55, 1.0, 0.92], F32), jh * 0.35) +
           col(np.array([1.0, 0.30, 0.28], F32), jt * 1.0 + jh * 0.45) + col(np.array([0.22, 0.72, 0.72], F32), rings) +
           col(np.array([0.22, 0.72, 0.52], F32), halo) + col(np.array([0.85, 0.30, 0.30], F32), halo * 0.22)).astype(F32)
    img = clarity(img, sigma=16, amount=0.12)
    img = clarity(img, sigma=5, amount=0.08)

    # ---- central star + sky ----
    cs = np.zeros((3, H, W), F32)
    _stamp(cs, cx, cy, 8.0, np.array([0.85, 0.92, 1.0], F32), 1.35, spikes=False)
    r2c = (XX - cx) ** 2 + (YY - cy) ** 2
    cs += col(np.array([0.40, 0.75, 1.0], F32), np.exp(-r2c / (2 * 10.0 ** 2)).astype(F32) * 0.30)
    dens = np.exp(0.5 * fnoise((H, W), 3.0, seed + 80, fmin=1 / 900, fmax=1 / 120)) * (0.8 + 0.6 * (YY / H) + 0.2 * (XX / W))
    bright = [(0.14, 0.085, 12.0, (0.85, 0.9, 1.0), 1.0), (0.88, 0.14, 5.0, (1.0, 0.9, 0.75), 0.0),
              (0.90, 0.56, 7.0, (0.82, 0.88, 1.0), 0.45), (0.08, 0.50, 4.0, (1.0, 0.85, 0.65), 0.0),
              (0.30, 0.79, 6.0, (1.0, 0.9, 0.8), 0.0), (0.73, 0.90, 3.6, (0.9, 0.93, 1.0), 0.0),
              (0.58, 0.07, 3.0, (1.0, 0.95, 0.9), 0.0), (0.80, 0.30, 2.6, (1.0, 0.9, 0.8), 0.0)]
    stars = starfield(seed + 81, n_faint=11000, n_mid=200, bright=bright, density=dens, spike_angle=np.deg2rad(32), slope=1.5)
    gal = galaxies(seed + 82, 60, 0.0, 0.85, amp=(0.05, 0.5), size=(1.8, 6.0))
    sky = sky_background(seed + 83, level=0.0150, cirrus=0.08)
    T.lap('stars')
    ex = exposure_for(img, pct=97.0, target=0.80, sat=1.18)
    lin = img + cs + stars + gal + sky
    lin = bloom_soft(lin, thresh=0.7 / ex, strength=0.10)
    lin = vignette(lin, 0.18)
    lin = calm(lin, 0.52, 0.42)
    return lin, ex


def render(sid='s017', T=None):
    T = T or Timer()
    lin, ex0 = render_cateye(17, T)
    p, ex = finish(lin, sid, exposure=ex0, sat=1.18)
    T.lap('finish exposure=%.3f' % ex)
    return p
