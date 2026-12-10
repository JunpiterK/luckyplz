"""s081 Butterfly Nebula NGC 6302 (hero): two swept wing lobes spread horizontally, a dark dust torus lane across the
waist with warm lit rims, blue-white inner lobes, orange/red outer shells, fine filaments that follow the lobe surface,
a rich Scorpius star field."""
from lib_starB import *

LOBE_RAMP = [(0.00, (0.78, 0.90, 1.00)), (0.14, (0.30, 0.58, 1.00)), (0.32, (0.36, 0.62, 1.00)), (0.44, (0.80, 0.76, 0.78)),
             (0.56, (1.00, 0.62, 0.30)), (0.76, (0.95, 0.30, 0.14)), (1.00, (0.50, 0.08, 0.07))]


def width_profile(a, Wm, w0=20.0):
    a = np.clip(a, 0, 1.3)
    return (w0 + (Wm - w0) * (1 - np.exp(-a / 0.20)) * np.sqrt(np.clip(1 - (a / 1.0) ** 3, 0, 1))).astype(F32)


def lobe_space(seed, nq=1500, npp=1800):
    """texture defined in lobe coordinates (Q across, P along) so filaments follow the lobe surface"""
    n1 = fnoise((nq, npp), 2.0, seed, fmin=1 / 380, fmax=1 / 7, aniso=(1.0, 4.5))
    n2 = fnoise((nq, npp), 2.0, seed + 1, fmin=1 / 150, fmax=1 / 4, aniso=(1.0, 3.0))
    ln1 = thin_lines(n1, 0.60)
    ln2 = thin_lines(n2, 0.50)
    amp = np.exp(1.15 * np.clip(fnoise((nq, npp), 2.4, seed + 2, fmin=1 / 500, fmax=1 / 30, aniso=(1.0, 2.0)), -3, 3))
    return (ln1 * amp).astype(F32), (ln2 * amp).astype(F32), amp.astype(F32)


def sample_lobe(grid, P, Q):
    nq, npp = grid.shape
    return ndi.map_coordinates(grid, [np.clip(Q + nq / 2, 0, nq - 1.01), np.clip(P + npp / 2, 0, npp - 1.01)],
                               order=1, mode='nearest').astype(F32)



# wing = (phi deg from +u axis (y down), length, half width, bend, grid offset P, flip Q, brightness, warm)
WINGS = [(-23.0, 440, 150, 0.35, -300, 1, 1.00, 0.00),
         (21.0, 400, 138, -0.30, 250, -1, 0.95, 0.05),
         (203.0, 540, 190, -0.40, 80, 1, 1.05, 0.10),
         (155.0, 480, 170, 0.30, -150, -1, 1.00, 0.00)]


def render(sid='s081'):
    T = Timer()
    seed = 81
    rng = np.random.default_rng(seed)
    cx, cy = 590.0, 650.0
    th = np.deg2rad(-6.0)
    wx1, wy1 = warp_field(seed + 1, 14, 1 / 900, 1 / 260)
    wx2, wy2 = warp_field(seed + 3, 1.6, 1 / 160, 1 / 26)
    x = XX - cx
    y = YY - cy
    uc, vc = rot_coords(cx, cy, th, wx1, wy1)
    lf, l2, amp = lobe_space(seed + 5)
    pat_big = fnoise((H, W), 3.0, seed + 10, fmin=1 / 700, fmax=1 / 150)
    pat_mid = lognorm(seed + 11, 0.30, 1 / 130, 1 / 14)
    pat_fine = lognorm(seed + 12, 0.30, 1 / 60, 1 / 4.5, beta=2.0)
    cold = fnoise((H, W), 2.6, seed + 20, fmin=1 / 90, fmax=1 / 10)
    T.lap('fields')

    img = np.zeros((3, H, W), F32)
    for k, (phi, L, Wd, bend, poff, qf, br, warm) in enumerate(WINGS):
        ph = np.deg2rad(phi) + th
        c, s_ = np.cos(ph), np.sin(ph)
        xx_ = x + wx1 + wx2
        yy_ = y + wy1 + wy2
        S = c * xx_ + s_ * yy_
        Tt = -s_ * xx_ + c * yy_
        for lay, (sl, sw, lbr, ew, wob) in enumerate([(1.0, 1.0, 1.0, 4.5, 0.0), (0.70, 0.70, 0.85, 3.0, 0.25)]):
            a = S / (L * sl)
            ac = np.clip(a, 0, 1)
            rag = (10.0 * fnoise((H, W), 2.6, seed + 90 + 7 * k + lay, fmin=1 / 260, fmax=1 / 34)).astype(F32) * smoothstep(0.1, 0.5, ac)
            h = (34.0 * (1 - ac) ** 2 + Wd * sw * np.sin(np.pi * ac ** 0.78) ** 0.80).astype(F32)
            hq = h
            h = h + rag
            Tb = Tt - bend * Wd * sw * (ac ** 1.6) * (1 + wob)
            g = np.abs(Tb) / np.maximum(h, 1.0)
            ins = smoothstep(-0.02, 0.05, a) * smoothstep(1.02, 0.95, a)
            d = np.abs(Tb) - h
            brk = smoothstep(-0.7, 0.9, fnoise((H, W), 2.3, seed + 80 + 3 * k + lay, fmin=1 / 220, fmax=1 / 30))
            edge = edge_glow(d, ew) * ins * (0.25 + 0.75 * brk)
            edge_in = edge_glow(d + 3.0 * ew, 2.4 * ew) * ins * (0.3 + 0.7 * brk)
            soft = edge_glow(d + 2.0 * ew, 10.0 * ew) * ins * 0.5
            fill = np.clip(1 - g * g, 0, 1) ** 0.30 * ins
            env = 0.40 + 0.60 * np.exp(-ac / 0.55)
            P = S / sl + poff + 400 * lay
            Q = qf * Tb / np.maximum(hq, 1.0) * 230.0 * sw
            fil = sample_lobe(lf, P, Q)
            fil2 = sample_lobe(l2, P * 1.2, Q * 1.15)
            fil3 = sample_lobe(lf, Q * 1.5 + 300, P * 0.9 + 200)          # cross-wise ripples
            patch = np.exp(0.40 * np.clip(pat_big, -2.5, 2.5)) * pat_mid
            dk = sample_lobe(l2, Q * 1.1 - 200, P * 1.3 + 100)
            body = (fill * env * (0.16 + (0.60 * fil + 0.34 * fil2 + 0.14 * fil3) * (0.25 + 0.75 * smoothstep(0.05, 0.32, ac) * smoothstep(1.0, 0.78, ac))) * (1 - 0.45 * np.clip(dk, 0, 1.2)) + 0.09 * soft * env) * patch
            wall = edge * (0.35 + 0.8 * fil2) * pat_fine * patch + 0.35 * edge_in * (0.3 + 0.9 * fil) * pat_fine
            e = (body * 1.15 + wall * (0.85 if lay == 0 else 0.30)) * br * lbr
            t = 0.05 + 0.62 * ac + 0.22 * np.clip(g, 0, 1.2) + warm + 0.16 * np.clip(pat_big, -2, 2) + 0.06 * np.clip(cold, -2, 2)
            if lay == 1:
                t = t - 0.14
            rgb = ramp(np.clip(t, 0, 1), LOBE_RAMP)
            img += rgb * e[None]
        T.lap('wing %d' % k)

    # faint ghost envelope outside the bright walls
    rc = np.hypot(uc, vc)
    ghost = np.exp(-(rc / 520.0) ** 2) * lognorm(seed + 30, 0.7, 1 / 400, 1 / 18) * (0.5 + 0.5 * pat_mid)
    img += col(VEC(0.85, 0.28, 0.22), ghost * 0.010) + col(VEC(0.35, 0.50, 0.95), ghost * 0.006)

    # ------------------------------------------------------------ hot waist and the dust torus
    glow = (np.exp(-(rc / 16.0) ** 2) * 1.4 + np.exp(-(rc / 60.0) ** 2) * 0.35 + np.exp(-(rc / 170.0) ** 2) * 0.10).astype(F32)
    img += col(VEC(0.70, 0.85, 1.0), glow * 0.55)
    lane_s = uc + 0.22 * vc + 7.0 * fnoise((H, W), 2.5, seed + 50, fmin=1 / 400, fmax=1 / 60)
    vl = vc
    ws = (30.0 + 30.0 * np.exp(-(vl / 170.0) ** 2) + 10.0 * np.clip(fnoise((H, W), 2.3, seed + 51, fmin=1 / 300, fmax=1 / 7), -2, 2)).astype(F32)
    ws = np.maximum(ws, 10.0)
    ends = smoothstep(400, 170, np.abs(vl)) ** 0.8
    lane = np.exp(-(np.abs(lane_s) / ws) ** 2.2) * ends
    fibre = 0.70 + 0.30 * sample_lobe(l2, vl, lane_s * 3.0)
    tau = (4.6 * lane * fibre).astype(F32)
    rim = (np.exp(-((np.abs(lane_s) - ws * 1.05) / (ws * 0.30)) ** 2) * ends * (0.5 + 0.5 * pat_mid)).astype(F32)
    img += col(VEC(1.0, 0.50, 0.20), rim * 0.30 * (0.4 + 0.6 * np.exp(-(vl / 200.0) ** 2)) * (0.3 + 0.7 * smoothstep(0.0, 0.06, luma(img))))
    spill = thin_lines(fnoise((H, W), 2.4, seed + 55, fmin=1 / 300, fmax=1 / 8, aniso=(2.0, 1.0)), 0.06)
    tau += (0.8 * spill * np.exp(-(uc / 230.0) ** 2) * smoothstep(300, 100, np.abs(vc)) * (0.4 + 0.6 * pat_mid)).astype(F32)
    tau += (0.50 * dust_tau(seed + 60, 1 / 500, 1 / 16, 0.3, 1.0) * np.exp(-(uc / 260.0) ** 2) * smoothstep(420, 150, np.abs(vc)))
    img = img * np.exp(-tau * np.array([0.9, 1.0, 1.15], F32)[:, None, None])
    img += col(VEC(1.0, 0.55, 0.30), glow * 0.05 * lane)
    T.lap('torus')

    img = clarity(img, sigma=30, amount=0.16)
    img = clarity(img, sigma=7, amount=0.12)
    img = np.nan_to_num(np.maximum(img, 0))

    # ------------------------------------------------------------ stars, galaxies, sky
    dust_f = dust_tau(seed + 70, 1 / 1200, 1 / 40, 0.35, 0.8)
    dens = np.exp(0.55 * fnoise((H, W), 3.0, seed + 71, fmin=1 / 900, fmax=1 / 100)) * (0.8 + 0.4 * (YY / H)) / (1 + 1.6 * dust_f)
    stars, _ = field_stars(rng, 27000, dens, fmin=0.011, fmax=9.0, slope=1.62, tau=dust_f * 0.6, spike_flux=12.0,
                           ang=np.deg2rad(45))
    br = extra_stars([(0.10, 0.07, 12.0, (1.0, 0.82, 0.60), 1.0), (0.90, 0.24, 8.0, (0.85, 0.90, 1.0), 0.0),
                      (0.19, 0.46, 6.0, (1.0, 0.92, 0.80), 0.0), (0.83, 0.55, 5.5, (0.9, 0.93, 1.0), 0.0),
                      (0.45, 0.80, 7.0, (1.0, 0.86, 0.70), 0.0), (0.74, 0.07, 5.0, (1.0, 0.9, 0.8), 0.0),
                      (0.30, 0.90, 4.5, (0.9, 0.93, 1.0), 0.0)])
    gal = galaxies(seed + 72, 40, 0.0, 0.95, amp=(0.04, 0.4), size=(1.6, 5.0))
    sky = sky_background(seed + 73, level=0.0060, cirrus=0.03)
    T.lap('stars')

    img = np.nan_to_num(img)
    img = 0.95 * np.tanh(img / 0.95)
    ex = exposure_for(img, pct=93.0, target=0.74, sat=1.15) * 1.6
    lin = img + stars + br + gal + sky
    p, ex = grade(lin, sid, exposure=ex, sat=1.16, vig=0.18, calm_start=0.52, calm_floor=0.45, bloom=0.08, bloom_thr=0.75)
    T.lap('done ex=%.3f' % ex)
    return p
