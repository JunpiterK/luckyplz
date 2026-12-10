"""Helix Nebula (NGC 7293): an open double ring with a dark blue pupil, dusty lanes, thousands of cometary knots.

v2 (second pass): thin open torus (not a filled disc), a second inclined annulus, sparse resolved comet knots instead of
radial 'fur', dust lanes + magenta / brown / yellow-green colour variation, asymmetric lobes, sharp outer arcs.
"""
from slib import *
from slib import _stamp


def lanes(seed, fmin, fmax, width, aniso=None, rot=None, beta=2.3):
    """winding dark lanes: |noise| small -> lane. returns 0..1 (1 on the lane centre)"""
    n = fnoise((H, W), beta, seed, fmin=fmin, fmax=fmax, aniso=aniso, rot=rot)
    return np.exp(-(n / width) ** 2).astype(F32)


def ring_geometry(P, seed):
    cx, cy = P['cx'], P['cy']
    th1 = np.deg2rad(P['tilt'])
    wx1, wy1 = warp_field(seed + 1, P['warp_big'], 1 / 1000, 1 / 320)
    wx2, wy2 = warp_field(seed + 3, P['warp_small'], 1 / 70, 1 / 9)
    G = {}
    G['rho1'], G['phi1'] = ecoords(cx, cy, P['A'], P['B'], th1, wx1 + wx2, wy1 + wy2)
    G['rho1w'], G['phi1w'] = ecoords(cx, cy, P['A'], P['B'], th1, wx1, wy1)
    th2 = th1 + np.deg2rad(P['tilt2'])
    A2, B2 = P['A2'] * P['A'], P['B2'] * P['B']
    G['rho2'], G['phi2'] = ecoords(cx + P['dx2'], cy + P['dy2'], A2, B2, th2, (wx1 + wx2) * 0.8, (wy1 + wy2) * 0.8)
    G['rho2w'], G['phi2w'] = ecoords(cx + P['dx2'], cy + P['dy2'], A2, B2, th2, wx1 * 0.8, wy1 * 0.8)
    G.update(th1=th1, th2=th2, A2=A2, B2=B2)
    return G


# colour ramps (linear rgb, deliberately not fully saturated)
HELIX_RAMP = [(0.46, (0.08, 0.55, 0.58)), (0.53, (0.26, 0.66, 0.42)), (0.59, (0.62, 0.66, 0.20)), (0.66, (0.86, 0.46, 0.11)),
              (0.76, (0.88, 0.25, 0.07)), (0.88, (0.58, 0.11, 0.06)), (1.04, (0.26, 0.07, 0.05))]


def render_helix(seed=4, T=None):
    T = T or Timer()
    P = dict(cx=600.0, cy=0.315 * H, tilt=-26.0, A=450.0, B=410.0, A2=0.50, B2=0.33, tilt2=38.0,
             dx2=-14.0, dy2=10.0, warp_big=16.0, warp_small=1.1)
    G = ring_geometry(P, seed)
    rho1, phi1, rho2, phi2 = G['rho1'], G['phi1'], G['rho2'], G['phi2']
    rng = np.random.default_rng(seed + 50)
    T.lap('geometry')

    # ---------------- structure fields at several scales
    patch = fnoise((H, W), 3.0, seed + 10, fmin=1 / 700, fmax=1 / 120)           # big colour / brightness patches
    n_mid = lognorm(seed + 12, 0.50, 1 / 200, 1 / 14)
    n_fine = lognorm(seed + 20, 0.30, 1 / 60, 1 / 5.0, beta=2.0)
    edge_n = fnoise((H, W), 2.3, seed + 15, fmin=1 / 300, fmax=1 / 12)
    ps = polar_noise(seed + 13, R=512, P=3072, beta=2.0, aniso=(2.2, 1.0), fmax=0.20)
    s2 = sample_polar(ps, G['rho1w'], G['phi1w'], 1.7)
    hair = sample_polar(polar_noise(seed + 18, R=512, P=4096, beta=1.9, aniso=(5.0, 1.0), fmax=0.30), G['rho1w'], G['phi1w'], 1.7)
    dust = np.maximum(lanes(seed + 21, 1 / 420, 1 / 70, 0.30) * 0.9, lanes(seed + 22, 1 / 220, 1 / 40, 0.22, aniso=(1.0, 2.0), rot=0.6) * 0.6)
    dust = blur(dust, 3.0) * 1.5
    dust = np.clip(dust, 0, 1)
    T.lap('noise fields')

    # ---------------- main torus (red/orange disc seen as an open ring)
    r1e = rho1 + 0.020 * edge_n + 0.012 * s2 * smoothstep(0.7, 1.1, rho1)
    az = np.exp(0.42 * np.cos(phi1 - 0.9) + 0.22 * np.cos(2 * phi1 + 0.6) + 0.10 * np.cos(3 * phi1 - 1.7))
    az = az / az.mean()
    prof = smoothstep(0.47, 0.57, r1e) * (1 - smoothstep(0.80, 1.00, r1e))
    prof = prof * (1.0 - 0.50 * smoothstep(0.55, 0.95, r1e)) + 0.35 * gring(r1e, 0.575, 0.035)   # bright inner lip
    absorb = 1 - 0.80 * dust * smoothstep(0.52, 0.66, r1e)
    body = prof * az * absorb * n_mid * n_fine * np.exp(0.40 * np.clip(patch, -2.5, 2.5)) * np.exp(0.10 * np.clip(hair, -3, 3))
    # colour: radius + patchy shift  (teal inside, yellow-green, orange, red, brown out)
    magenta = smoothstep(0.7, 1.7, fnoise((H, W), 3.0, seed + 23, fmin=1 / 600, fmax=1 / 100)) * smoothstep(0.66, 0.9, r1e)
    cr = r1e + 0.05 * patch + 0.03 * fnoise((H, W), 2.5, seed + 24, fmin=1 / 150, fmax=1 / 18)
    rgb = ramp(cr, HELIX_RAMP)
    rgb = rgb * (1 - 0.40 * magenta)[None] + col(np.array([0.62, 0.15, 0.26], F32), 0.40 * magenta)
    img = rgb * body[None] * 0.55
    T.lap('torus')

    # ---------------- second inclined ring (thin, teal-green, segmented)
    r2e = rho2 + 0.012 * edge_n
    segm = 0.25 + 0.75 * smoothstep(-0.7, 0.9, fnoise((H, W), 3.0, seed + 16, fmin=1 / 600, fmax=1 / 90))
    ring2 = np.exp(-((r2e - 1.0) / 0.095) ** 2) * (0.7 + 0.3 * np.cos(phi2 - 2.0)) * segm
    ring2 = ring2 * n_fine * n_mid * (1 - 0.6 * dust)
    c_r2 = ramp(np.clip(0.50 + 0.25 * (r2e - 0.9) / 0.3 + 0.08 * patch, 0.46, 0.80), HELIX_RAMP)
    img = img + col(np.array([0.10, 0.50, 0.70], F32), ring2) * 0.30 + c_r2 * ring2[None] * 0.12

    # ---------------- dark blue-violet pupil haze with power-law mottling + embedded cores
    haze = np.exp(-(rho1 / 0.62) ** 3) * (0.55 + 0.45 * np.exp(-(rho1 / 0.28) ** 2))
    haze = haze * lognorm(seed + 17, 0.42, 1 / 300, 1 / 22, beta=2.8) * (1 - 0.7 * smoothstep(0.38, 0.55, rho1))
    img = img + col(np.array([0.14, 0.22, 0.62], F32), haze * 0.14) + col(np.array([0.10, 0.50, 0.62], F32), haze * smoothstep(0.30, 0.52, rho1) * 0.07)
    T.lap('ring2+haze')

    # ---------------- outer arcs (sharp, partial) and dusty wisps
    arcs = np.zeros((H, W), F32)
    rarc = G['rho1w'] + 0.010 * fnoise((H, W), 3.0, seed + 29, fmin=1 / 1000, fmax=1 / 250)
    for k, (r0, w, amp, a0, aw) in enumerate([(1.16, 0.030, 0.050, 0.7, 0.9), (1.27, 0.026, 0.040, 3.5, 0.7), (1.40, 0.034, 0.032, 5.3, 0.75),
                                              (1.56, 0.040, 0.026, 2.0, 0.6), (1.31, 0.020, 0.03, 1.6, 0.45)]):
        dphi = np.angle(np.exp(1j * (phi1 - a0)))
        win = smoothstep(aw, aw * 0.4, np.abs(dphi)) * (0.25 + 0.75 * smoothstep(-0.6, 0.8, fnoise((H, W), 3.0, seed + 33 + k, fmin=1 / 500, fmax=1 / 60)))
        arcs += amp * np.exp(-((rarc - r0) / w) ** 2) * win
    arcs = blur(arcs, 1.2) * lognorm(seed + 38, 0.75, 1 / 260, 1 / 7, beta=2.2)
    wl = np.exp(0.9 * np.clip(fnoise((H, W), 2.5, seed + 40, fmin=1 / 380, fmax=1 / 14, aniso=(1.6, 1.0), rot=0.9), -3, 3))
    outside = smoothstep(0.88, 1.20, rho1) * np.exp(-((rho1 - 1.05) / 0.55) ** 2)
    wisps = wl / wl.mean() * outside * smoothstep(-0.5, 1.2, fnoise((H, W), 3.0, seed + 42, fmin=1 / 500, fmax=1 / 100))
    img = img + col(np.array([0.70, 0.22, 0.13], F32), arcs * 0.7) + col(np.array([0.50, 0.16, 0.09], F32), wisps * 0.0075)
    T.lap('arcs')

    # ---------------- resolved cometary knots
    c1_, s1_ = np.cos(G['th1']), np.sin(G['th1'])

    def knots(n, r_lo, r_hi, r_mode, sig_rng, tail_rng, head_amp, tail_amp, pw=1.5):
        rk = np.clip(rng.normal(r_mode, 0.018, n), r_lo, r_hi) if r_mode is not None else rng.uniform(r_lo, r_hi, n)
        pk = rng.random(n) * 2 * np.pi
        u = rk * np.cos(pk) * P['A']
        v = rk * np.sin(pk) * P['B']
        kx = P['cx'] + c1_ * u - s1_ * v
        ky = P['cy'] + s1_ * u + c1_ * v
        dx, dy = kx - P['cx'], ky - P['cy']
        dn = np.hypot(dx, dy) + 1e-6
        dx, dy = dx / dn, dy / dn
        ok = (kx > 20) & (kx < W - 20) & (ky > 20) & (ky < H - 20)
        ix, iy = np.clip(kx.astype(int), 0, W - 1), np.clip(ky.astype(int), 0, H - 1)
        gate = np.clip(body[iy, ix] * 1.6, 0, 1) * (1 - 0.7 * dust[iy, ix])
        sel = np.where(ok & (rng.random(n) < gate))[0]
        am = (0.30 + 0.9 * rng.random(n) ** 2.0)[sel] * (0.6 + 0.6 * np.clip(az[iy[sel], ix[sel]], 0, 1.8))
        hs = sig_rng[0] + (sig_rng[1] - sig_rng[0]) * rng.random(len(sel)) ** pw
        tl = tail_rng[0] + (tail_rng[1] - tail_rng[0]) * rng.random(len(sel)) ** pw
        h, t, _ = stamp_comets(kx[sel], ky[sel], dx[sel], dy[sel], hs, tl, head_amp * am, tail_amp * am)
        return h, t

    hA, tA = knots(2200, 0.46, 0.66, 0.545, (1.3, 2.6), (22, 70), 0.42, 0.075, pw=2.0)      # inner-edge comets, long tails
    hB, tB = knots(3200, 0.58, 0.84, None, (1.0, 1.8), (8, 26), 0.15, 0.05, pw=2.0)      # fainter scattered through the band
    img = img + col(np.array([0.35, 0.95, 0.80], F32), hA) + col(np.array([0.95, 0.40, 0.14], F32), tA) \
        + col(np.array([1.0, 0.50, 0.20], F32), hB) + col(np.array([0.85, 0.22, 0.09], F32), tB)
    T.lap('knots')

    img = clarity(img, sigma=24, amount=0.14)
    img = clarity(img, sigma=6, amount=0.10)

    # ---------------- central star with a small glow
    cs = np.zeros((3, H, W), F32)
    _stamp(cs, P['cx'] + 4, P['cy'] + 2, 8.0, np.array([0.80, 0.90, 1.0], F32), 1.35, spikes=False)
    r2c = (XX - P['cx'] - 4) ** 2 + (YY - P['cy'] - 2) ** 2
    cs += col(np.array([0.45, 0.65, 1.0], F32), np.exp(-r2c / (2 * 7.0 ** 2)).astype(F32) * 0.45)
    cs += col(np.array([0.25, 0.45, 1.0], F32), np.exp(-r2c / (2 * 30.0 ** 2)).astype(F32) * 0.06)

    # ---------------- sky
    dens = np.exp(0.55 * fnoise((H, W), 3.0, seed + 60, fmin=1 / 900, fmax=1 / 120)) * (0.7 + 0.5 * (1 - XX / W) + 0.35 * (YY / H))
    bright = [(0.13, 0.095, 12.0, (0.85, 0.9, 1.0), 1.0), (0.86, 0.17, 5.5, (1.0, 0.93, 0.8), 0.0),
              (0.24, 0.255, 3.6, (1.0, 0.82, 0.62), 0.0), (0.90, 0.60, 7.5, (0.82, 0.88, 1.0), 0.55),
              (0.08, 0.66, 4.0, (1.0, 0.95, 0.9), 0.0), (0.72, 0.075, 3.0, (0.9, 0.93, 1.0), 0.0),
              (0.31, 0.83, 5.0, (1.0, 0.88, 0.7), 0.0), (0.62, 0.94, 3.0, (0.85, 0.9, 1.0), 0.0)]
    stars = starfield(seed + 61, n_faint=15000, n_mid=240, bright=bright, density=dens, spike_angle=np.deg2rad(52), slope=1.5)
    T.lap('stars')
    gal = galaxies(seed + 62, 60, 0.0, 0.85, amp=(0.06, 0.55), size=(1.8, 6.0))
    sky = sky_background(seed + 63, level=0.0150, cirrus=0.30)
    img = 0.95 * np.tanh(img / 0.95)
    ex = exposure_for(img, pct=93.0, target=0.76, sat=1.1)
    lin = img + cs + stars + gal + sky
    lin = bloom_soft(lin, thresh=0.7, strength=0.10)
    lin = vignette(lin, 0.20)
    lin = calm(lin, 0.52, 0.42)
    return lin, ex


def render(sid='s004', T=None):
    T = T or Timer()
    lin, ex0 = render_helix(4, T)
    p, ex = finish(lin, sid, exposure=ex0, sat=1.1)
    T.lap('finish exposure=%.3f' % ex)
    return p
