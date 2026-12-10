"""s088 Red Spider Nebula NGC 6537: a near-vertical hourglass (axis tilted ~15 deg), two glossy blue-white inner lobes wrapped in
crimson outer shells, a blazing blue-white core, S-shaped swirling arms and arcing 'legs' of red filament; set in a very dense,
dusty, reddened Sagittarius star field with dark dust patches."""
from lib_starB import *
from sc_s081 import lobe_space, sample_lobe

CORE = VEC(0.55, 0.78, 1.0)
CRIM = VEC(0.95, 0.16, 0.20)

LOBES = [  # (direction deg, length, half-width, bend, grid offset, flip)
    (-100.0, 400, 170, 0.30, -250, 1),
    (80.0, 350, 150, -0.30, 200, -1),
]
SPI = [(0.0, 1.0), (np.pi, 0.85)]


def render(sid='s088'):
    T = Timer()
    seed = 88
    rng = np.random.default_rng(seed)
    cx, cy = 600.0, 650.0
    wx1, wy1 = warp_field(seed + 1, 12, 1 / 900, 1 / 260)
    wx2, wy2 = warp_field(seed + 3, 1.5, 1 / 160, 1 / 26)
    x = XX - cx + wx1 + wx2
    y = YY - cy + wy1 + wy2
    xc = XX - cx + wx1
    yc = YY - cy + wy1
    rc = np.hypot(xc, yc)
    lf, l2, amp = lobe_space(seed + 5)
    pat_big = fnoise((H, W), 3.0, seed + 10, fmin=1 / 700, fmax=1 / 150)
    pat_mid = lognorm(seed + 11, 0.30, 1 / 130, 1 / 14)
    pat_fine = lognorm(seed + 12, 0.30, 1 / 60, 1 / 4.5, beta=2.0)
    T.lap('fields')

    img = np.zeros((3, H, W), F32)
    for k, (phi, L, Wd, bend, poff, qf) in enumerate(LOBES):
        ph = np.deg2rad(phi)
        c, s_ = np.cos(ph), np.sin(ph)
        S = c * x + s_ * y
        Tt = -s_ * x + c * y
        for lay, (sl, sw, lbr, ew) in enumerate([(1.0, 1.0, 0.9, 6.0), (0.62, 0.58, 0.50, 3.2)]):
            a = S / (L * sl)
            ac = np.clip(a, 0, 1)
            h = (30.0 * (1 - ac) ** 2 + Wd * sw * np.sin(np.pi * ac ** 0.70) ** 0.85).astype(F32)
            Tb = Tt - bend * Wd * sw * (ac ** 1.6)
            g = np.abs(Tb) / np.maximum(h, 1.0)
            ins = smoothstep(-0.02, 0.05, a) * smoothstep(1.02, 0.95, a)
            d = np.abs(Tb) - h
            brk = smoothstep(-0.7, 0.9, fnoise((H, W), 2.3, seed + 80 + 3 * k + lay, fmin=1 / 220, fmax=1 / 30))
            edge = edge_glow(d, ew) * ins * (0.15 + 0.85 * brk)
            soft = edge_glow(d + 3.0 * ew, 9.0 * ew) * ins
            fill = np.clip(1 - g * g, 0, 1) ** 0.45 * ins
            env = 0.35 + 0.65 * np.exp(-ac / 0.50)
            P = S / sl + poff + 400 * lay
            Q = qf * Tb / np.maximum(h, 1.0) * 230.0 * sw
            fil = sample_lobe(lf, P, Q)
            fil2 = sample_lobe(l2, P * 1.2, Q * 1.15)
            patch = np.exp(0.35 * np.clip(pat_big, -2.5, 2.5)) * pat_mid
            fade = (0.25 + 0.75 * smoothstep(0.05, 0.30, ac) * smoothstep(1.0, 0.78, ac))
            if lay == 0:
                fill = fill * (0.20 + 0.80 * smoothstep(0.35, 0.92, g))
            body = (fill * env * (0.22 + (0.55 * fil + 0.30 * fil2) * fade) + 0.18 * soft * env) * patch
            wall = edge * (0.35 + 0.8 * fil2) * pat_fine * patch
            e = (body + wall * (0.55 if lay == 0 else 0.30)) * lbr
            if lay == 0:      # outer shell: crimson, hotter pink toward the walls
                t = 0.62 + 0.20 * np.clip(g, 0, 1.2) + 0.08 * np.clip(pat_big, -2, 2)
                rgb = ramp(np.clip(t, 0, 1), [(0.0, (0.95, 0.45, 0.45)), (0.5, (0.95, 0.20, 0.22)), (0.8, (0.78, 0.10, 0.16)), (1.0, (0.45, 0.05, 0.10))])
                e = e * 0.85
            else:             # inner lobe: glossy blue-white
                t = 0.10 + 0.55 * np.clip(g, 0, 1.2) + 0.10 * np.clip(pat_big, -2, 2)
                rgb = ramp(np.clip(t, 0, 1), [(0.0, (0.40, 0.66, 1.0)), (0.35, (0.22, 0.46, 1.0)), (0.7, (0.42, 0.34, 0.88)), (1.0, (0.85, 0.25, 0.35))])
            img += rgb * e[None]
        T.lap('lobe %d' % k)

    # ---- S-shaped swirling arms (point-symmetric), made of beaded red/pink filament, with a hotter blue inner start
    ang = np.arctan2(yc, xc)
    swirl = np.zeros((H, W), F32)
    bead = norm99(lognorm(seed + 40, 1.0, 1 / 160, 1 / 8, aniso=(1.0, 2.5), rot=0.6))
    for off, gain in SPI:
        arm = off + 2.1 * np.log(np.maximum(rc, 20.0) / 40.0) - 0.9
        dph = (ang - arm + np.pi) % (2 * np.pi) - np.pi
        perp = np.abs(dph) * rc
        wd = 9.0 + 0.060 * rc
        ln = np.exp(-(perp / wd) ** 2) * smoothstep(40, 110, rc) * (1 - smoothstep(330, 500, rc))
        swirl += gain * ln * (0.15 + 1.0 * np.clip(bead, 0, 2.0)) * (0.35 + 0.65 * smoothstep(-0.8, 0.8, fnoise((H, W), 2.4, seed + 41, fmin=1 / 200, fmax=1 / 25)))
    img += col(VEC(0.95, 0.32, 0.38), swirl * 0.36 * pat_mid) + col(VEC(0.55, 0.65, 1.0), swirl * 0.07 * np.exp(-(rc / 160.0) ** 2))
    # ---- 'legs': arcing red filament families around the lobes, faint and broken
    legs = (arc_family(seed + 50, 600.0, 1200.0, 70.0, 0.08, 55.0) * 0.8 + arc_family(seed + 51, 1500.0, 300.0, 90.0, 0.07, 70.0) * 0.6)
    near = np.exp(-(rc / 430.0) ** 2) * (1 - np.exp(-(rc / 120.0) ** 2))
    img += col(VEC(0.90, 0.20, 0.28), blur(legs, 0.9) * near * 0.12 * pat_mid)

    # ---- hot core
    glow = (np.exp(-(rc / 11.0) ** 2) * 1.6 + np.exp(-(rc / 40.0) ** 2) * 0.55 + np.exp(-(rc / 120.0) ** 2) * 0.16).astype(F32)
    img += col(CORE, glow * 0.6)
    # compact dark dust ring seen edge-on across the waist
    wlane = np.exp(-((xc * 0.2 + yc * -0.98 * 0 + (-s_ * 0)) / 1.0) ** 2) * 0  # placeholder (kept for clarity: no torus here)
    # soft scattered halo of faint pink beyond the shells
    halo = np.exp(-(rc / 520.0) ** 2) * lognorm(seed + 30, 0.7, 1 / 400, 1 / 18) * (0.5 + 0.5 * pat_mid)
    img += col(VEC(0.9, 0.25, 0.35), halo * 0.006)
    T.lap('core+swirl')

    img = clarity(img, sigma=30, amount=0.16)
    img = clarity(img, sigma=7, amount=0.12)
    img = np.nan_to_num(np.maximum(img, 0))

    # ---- very dense, dusty, reddened star field
    tau = dust_tau(seed + 60, 1 / 1100, 1 / 30, 0.25, 1.4)
    tau = tau * (0.35 + 0.65 * smoothstep(0.28, 0.9, YY / H)) * (1 - 0.8 * np.exp(-(rc / 520.0) ** 2) * (YY < cy + 500))
    dens = np.exp(0.5 * fnoise((H, W), 3.0, seed + 61, fmin=1 / 900, fmax=1 / 100)) * (0.9 + 0.5 * YY / H) / (1 + 2.0 * tau)
    stars, _ = field_stars(rng, 62000, dens, fmin=0.011, fmax=8.0, slope=1.5, tau=tau * 0.8, spike_flux=12.0, warm=0.4)
    br = extra_stars([(0.09, 0.06, 11.0, (1.0, 0.80, 0.58), 1.0), (0.92, 0.20, 7.0, (0.9, 0.92, 1.0), 0.0),
                      (0.12, 0.45, 5.0, (1.0, 0.85, 0.65), 0.0), (0.88, 0.55, 5.0, (1.0, 0.82, 0.62), 0.0),
                      (0.52, 0.80, 6.0, (1.0, 0.86, 0.7), 0.0), (0.26, 0.93, 4.5, (0.95, 0.9, 0.85), 0.0)])
    sky = sky_background(seed + 62, level=0.0065, cirrus=0.10)
    dk = np.exp(-tau[None] * np.array([0.5, 0.8, 1.0], F32)[:, None, None] * 0.8)
    T.lap('stars')

    img = 0.95 * np.tanh(img / 0.95)
    ex = exposure_for(img, pct=93.0, target=0.72, sat=1.15) * 1.35
    ex = min(ex, 1.75)
    lin = img + (stars + br + sky) * dk
    p, ex = grade(lin, sid, exposure=ex, sat=1.18, vig=0.18, calm_start=0.52, calm_floor=0.45, bloom=0.09, bloom_thr=0.75)
    T.lap('done ex=%.3f' % ex)
    return p
