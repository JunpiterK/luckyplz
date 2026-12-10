"""Crab Nebula (M1): luminous blue synchrotron body, caged by a heavy-tailed population of tangled filaments
(few thick bundled hero filaments, many thin threads), a defined lobed rim, per-filament colour, dust shadows.

v2: smooth lobed outline r = r0 (1 + 0.08 sin 5t + 0.05 sin(9t+p)); filament widths/brightness heavy-tailed;
saturating additive blend (overlaps turn yellow-white); visible pulsar pair + inner wisp arcs; no pointed tail.
"""
from slib import *
from slib import _stamp


def render_crab(seed=9, T=None):
    T = T or Timer()
    cx, cy = 600.0, 0.300 * H
    th = np.deg2rad(60.0)          # long axis 30 degrees off vertical
    a, b = 462.0, 330.0
    wx, wy = warp_field(seed + 1, 7.0, 1 / 900, 1 / 200)
    rho, phi = ecoords(cx, cy, a, b, th, wx, wy)
    lobes = 0.035 * np.sin(5 * phi + 0.6) + 0.022 * np.sin(9 * phi + 2.1) + 0.012 * np.sin(14 * phi + 4.0)
    edge_hi = 0.010 * fnoise((H, W), 2.4, seed + 4, fmin=1 / 200, fmax=1 / 12)
    rho_e = np.maximum(rho + lobes + edge_hi, 0.0).astype(F32)
    T.lap('geometry')

    # ------------------------------------------------------------ synchrotron glow (blue-white, structured)
    prof = np.exp(-(rho_e / 0.66) ** 2.4) * 0.80 + 0.70 * np.exp(-(rho_e / 0.20) ** 2)
    prof *= 1 - smoothstep(0.84, 1.00, rho_e)
    w1 = np.exp(0.26 * np.clip(fnoise((H, W), 2.6, seed + 10, fmin=1 / 260, fmax=1 / 12), -3, 3))
    w2 = np.exp(0.14 * np.clip(fnoise((H, W), 2.2, seed + 11, fmin=1 / 90, fmax=1 / 5), -3, 3))
    blobs = lognorm(seed + 13, 0.30, 1 / 520, 1 / 50)
    glow = prof * w1 * w2 * blobs
    xx, yy = XX - cx, YY - cy
    c_, s_ = np.cos(np.deg2rad(-25)), np.sin(np.deg2rad(-25))
    uu, vv = (c_ * xx + s_ * yy), (-s_ * xx + c_ * yy)
    for k, (ra, rb, wd, am) in enumerate([(30, 17, 3.0, 1.1), (52, 31, 3.4, 0.80), (78, 48, 4.0, 0.55), (108, 70, 4.6, 0.40), (140, 94, 5.2, 0.28)]):
        rr = np.sqrt((uu / ra) ** 2 + (vv / rb) ** 2)
        arc = np.exp(-((rr - 1.0) * min(ra, rb) / wd) ** 2) * smoothstep(-0.5, 0.9, fnoise((H, W), 3.0, seed + 14 + ra, fmin=1 / 200, fmax=1 / 20))
        glow = glow + arc * am * 0.9 * prof
    # polar jet streaks around the pulsar axis (one narrow jet, one diffuse counter-jet)
    jet = np.exp(-(vv / 8.0) ** 2) * np.exp(-np.abs(uu) / 140.0) * 0.55 * (1 + 0.5 * np.sign(uu))
    glow = glow + jet * prof.clip(0, 1) * w2
    wdens = (1 - smoothstep(0.55, 0.95, rho_e)) * (0.25 + 0.75 * np.exp(-(rho_e / 0.4) ** 2))
    wfld = vector_field(seed + 15, 1 / 400, 1 / 100)
    wis = worm_layer(seed + 16, 900, wdens, len_med=120, width=(1.6, 2.8), inten=(0.2, 0.8), curv_std=1 / 80,
                     field=wfld, field_w=0.4, branch_p=0.006, blur_s=0.9)
    glow = glow * (0.75 + 0.55 * wis)
    T.lap('glow')

    # ------------------------------------------------------------ filaments: heavy-tailed populations
    dens_all = (0.22 + 0.78 * smoothstep(0.35, 0.92, rho_e)) * (1 - smoothstep(0.98, 1.08, rho_e))
    gy_, gx_ = np.gradient(ndi.gaussian_filter(rho_e, 6.0))
    gn = np.sqrt(gx_ ** 2 + gy_ ** 2) + 1e-6
    tang = (-gy_ / gn, gx_ / gn)
    fld = vector_field(seed + 19, 1 / 600, 1 / 130, bias=tang, bias_w=0.40)
    fld_rim = vector_field(seed + 25, 1 / 600, 1 / 130, bias=tang, bias_w=0.92)
    dens_rim = smoothstep(0.78, 0.92, rho_e) * (1 - smoothstep(0.97, 1.05, rho_e))
    dens_mid = (0.20 + 0.80 * smoothstep(0.35, 0.88, rho_e)) * (1 - smoothstep(0.96, 1.06, rho_e))
    layers = [   # density, n, len, width, inten, curv, branch, field, field_w
        ('hero', dens_mid, 70, 420, (5.0, 9.0), (1.1, 1.8), 1 / 260, 0.005, fld, 0.55),
        ('rim', dens_rim, 95, 300, (3.0, 6.0), (0.5, 1.0), 1 / 300, 0.004, fld_rim, 0.9),
        ('mid', dens_all, 330, 200, (2.6, 4.2), (0.55, 1.0), 1 / 170, 0.008, fld, 0.5),
        ('thin', dens_all, 1300, 100, (1.5, 2.2), (0.28, 0.65), 1 / 90, 0.007, fld, 0.4),
    ]
    Fs = {}
    for k, (nm, dn, n_, ln_, wd_, in_, cv_, br_, fl_, fw_) in enumerate(layers):
        Fs[nm] = worm_layer(seed + 20 + k, n_, dn, len_med=ln_, len_sig=0.45, width=wd_, inten=in_, curv_std=cv_, branch_p=br_,
                            field=fl_, field_w=fw_, curv_corr=90, steer=0.30 if nm == 'rim' else 0.12)
        T.lap('worm %s' % nm)
    F = Fs['hero'] + Fs['rim'] + Fs['mid'] + Fs['thin']
    beads = lognorm(seed + 36, 0.50, 1 / 120, 1 / 14, beta=2.2)
    F = F * np.clip(beads / np.percentile(beads, 70), 0.25, 2.2)
    F = F * (1 - smoothstep(1.00, 1.10, rho_e))
    patch = np.exp(0.9 * np.clip(fnoise((H, W), 2.4, seed + 30, fmin=1 / 450, fmax=1 / 25), -3, 3))
    patch = patch / np.percentile(patch, 85)
    F = F * np.clip(patch, 0.20, 2.2)
    # soft glow around threads + faint gas haze in the cage
    Fg = blur(F, 4.0) * 0.14 + blur(F, 14.0) * 0.07
    haze = smoothstep(0.35, 0.95, rho_e) * (1 - smoothstep(0.98, 1.10, rho_e)) * lognorm(seed + 31, 0.6, 1 / 300, 1 / 20) * 0.012
    # per-line colour: dim = deep red, mid = orange-red, bright = orange -> yellow-white core; green [OIII] on some rim threads
    inten = np.clip(F, 0, 2.4)
    lin_rgb = ramp(inten / 2.4, [(0.0, (0.55, 0.06, 0.03)), (0.20, (0.95, 0.16, 0.05)), (0.45, (1.0, 0.42, 0.10)),
                                 (0.75, (1.0, 0.72, 0.30)), (1.0, (1.0, 0.92, 0.70))])
    gm = smoothstep(0.8, 1.7, fnoise((H, W), 3.0, seed + 32, fmin=1 / 520, fmax=1 / 90)) * smoothstep(0.35, 0.80, rho_e) * 0.85
    gm = np.maximum(gm, 0.55 * smoothstep(0.5, 1.4, fnoise((H, W), 3.0, seed + 34, fmin=1 / 220, fmax=1 / 40)) * dens_rim)
    grn = np.array([0.50, 0.78, 0.42], F32)[:, None, None] * (0.4 + 0.6 * np.clip(inten / 1.2, 0, 1))[None]
    lin_rgb = lin_rgb * (1 - gm)[None] + grn * gm[None]
    # inside the glow, threads pick up cyan-blue (blend with synchrotron / [OIII])
    inner = (1 - smoothstep(0.35, 0.75, rho_e))
    lin_rgb = lin_rgb * (1 - 0.22 * inner)[None] + np.array([0.55, 0.78, 1.0], F32)[:, None, None] * (0.22 * inner)[None]
    sat_f = 1 - np.exp(-1.15 * (F + Fg + haze))             # saturating additive blend: overlaps trend to white
    fil_rgb = lin_rgb * sat_f[None] * 1.10
    T.lap('filament colour')

    # ------------------------------------------------------------ compose with dust shadows beside threads
    shadow = np.clip(blur(F, 3.5) * 0.9, 0, 1)
    glow_rgb = col(np.array([0.30, 0.46, 1.0], F32), glow)
    glow_rgb = glow_rgb * (1 - 0.42 * shadow)[None]
    neb = glow_rgb * 0.75 + fil_rgb
    neb = clarity(neb, sigma=18, amount=0.18)
    T.lap('compose')

    # ------------------------------------------------------------ stars: pulsar pair + sky
    cs = np.zeros((3, H, W), F32)
    _stamp(cs, cx + 5, cy + 3, 3.4, np.array([0.85, 0.92, 1.0], F32), 1.35)      # pulsar
    _stamp(cs, cx - 12, cy - 14, 4.0, np.array([1.0, 0.92, 0.78], F32), 1.35)    # neighbouring field star
    dens_s = np.exp(0.5 * fnoise((H, W), 3.0, seed + 60, fmin=1 / 900, fmax=1 / 120)) * (0.7 + 0.5 * (YY / H))
    bright = [(0.12, 0.10, 15.0, (0.85, 0.9, 1.0), 1.0), (0.88, 0.085, 5.0, (1.0, 0.92, 0.8), 0.0),
              (0.09, 0.52, 4.5, (1.0, 0.85, 0.65), 0.0), (0.93, 0.64, 8.0, (0.82, 0.88, 1.0), 0.45),
              (0.27, 0.77, 3.5, (1.0, 0.95, 0.9), 0.0), (0.66, 0.89, 6.0, (0.9, 0.93, 1.0), 0.0),
              (0.80, 0.27, 2.6, (1.0, 0.9, 0.78), 0.0)]
    stars = starfield(seed + 61, n_faint=9500, n_mid=180, bright=bright, density=dens_s, spike_angle=np.deg2rad(8), slope=1.5)
    gal = galaxies(seed + 62, 55, 0.0, 0.9, amp=(0.05, 0.45), size=(1.8, 5.5))
    sky = sky_background(seed + 63, level=0.0150, cirrus=0.3)
    T.lap('stars')
    neb = 1.0 * np.tanh(neb / 1.0)
    ex = exposure_for(neb, pct=90.0, target=0.74, sat=1.12)
    lin = neb + cs + stars + gal + sky
    lin = bloom_soft(lin, thresh=0.7 / ex, strength=0.10)
    lin = vignette(lin, 0.18)
    lin = calm(lin, 0.52, 0.42)
    return lin, ex


def render(sid='s009', T=None):
    T = T or Timer()
    lin, ex0 = render_crab(9, T)
    p, ex = finish(lin, sid, exposure=ex0, sat=1.12)
    T.lap('finish exposure=%.3f' % ex)
    return p
