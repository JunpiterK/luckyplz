"""s039 The Sun up close, H-alpha. Textured chromosphere disc (supergranule network, mottles, swirling fibrils,
plage, dark filaments, a sunspot pair with radial penumbra fibres) under a tilted limb; spicule fringe;
prominence arches drawn as twisted bundles of thin strands on a polar strip. The lower disc is kept dark for the stack."""
from lib_starA import *
from PIL import ImageDraw

CX, CY, RS = 200.0, 3400.0, 1800.0
A0 = -0.20          # strip origin angle (from straight up), radians


def disc_texture(T):
    dx, dy = XX - CX, YY - CY
    r = np.sqrt(dx * dx + dy * dy)
    mu = np.sqrt(np.clip(1 - (r / RS) ** 2, 0, 1))
    seed = 3901
    # supergranule network: bright borders of ~100-170 px cells, plus finer mottles
    n1 = fnoise((H, W), 2.4, seed, fmin=1 / 420, fmax=1 / 40)
    cell = np.clip(1 - np.abs(n1) / 1.1, 0, 1) ** 2.2
    mott = lognorm(seed + 1, 0.26, 1 / 70, 1 / 6, beta=2.2)
    mott2 = lognorm(seed + 2, 0.09, 1 / 14, 1 / 3.5, beta=1.6)
    base = (0.50 + 0.50 * mu ** 0.5) * (0.78 + 0.55 * cell) * mott * mott2
    T.lap('network')
    # spots (hi-res image coordinates)
    spots = [(455.0, 2150.0, 30.0, 105.0), (655.0, 2240.0, 20.0, 66.0), (790.0, 2090.0, 9.0, 27.0)]
    plage = np.zeros((H, W), F32)
    umb = np.zeros((H, W), F32)
    pen = np.zeros((H, W), F32)
    fx = np.zeros((H, W), F32)
    fy = np.zeros((H, W), F32)
    wsum = np.zeros((H, W), F32)
    pn = fnoise((H, W), 1.4, seed + 3, fmin=1 / 120, fmax=1 / 2.0, aniso=(1.0, 1.0))
    for (sx, sy, ru, rp) in spots:
        ddx, ddy = XX - sx, YY - sy
        rho = np.sqrt(ddx * ddx + ddy * ddy) + 1e-3
        ang = np.arctan2(ddy, ddx)
        edge = 1.0 + 0.10 * np.sin(5 * ang + sx) + 0.07 * np.sin(11 * ang + sy)
        um = 1 - smoothstep(0.80, 1.10, rho / (ru * edge))
        pe = 1 - smoothstep(0.85, 1.12, rho / (rp * edge))
        umb = np.maximum(umb, um)
        pen = np.maximum(pen, pe)
        plage += np.exp(-(rho / (rp * 3.3)) ** 2) * (1 - pe)
        # penumbral fibres run radially, inward-curling (spiral); outside they feed the swirl field
        w = np.exp(-(rho / (rp * 3.0)) ** 2)
        rx, ry = ddx / rho, ddy / rho
        sx_, sy_ = -ry, rx
        vx_ = rx * 0.8 + sx_ * 0.6
        vy_ = ry * 0.8 + sy_ * 0.6
        outer = smoothstep(0.9, 1.6, rho / rp)               # beyond the penumbra: swirl more tangential (fibril vortex)
        vx_ = vx_ * (1 - outer) + sx_ * outer
        vy_ = vy_ * (1 - outer) + sy_ * outer
        fx += (vx_ * w).astype(F32)
        fy += (vy_ * w).astype(F32)
        wsum += w.astype(F32)
    T.lap('spots geometry')
    nvx = fnoise((H, W), 2.6, seed + 4, fmin=1 / 700, fmax=1 / 120)
    nvy = fnoise((H, W), 2.6, seed + 5, fmin=1 / 700, fmax=1 / 120)
    wn = np.clip(wsum, 0, 1.2)
    vx = nvx * 0.8 * (1 - np.clip(wn, 0, 1)) + fx * 2.0
    vy = nvy * 0.8 * (1 - np.clip(wn, 0, 1)) + fy * 2.0
    nn = np.sqrt(vx * vx + vy * vy) + 1e-3
    vx, vy = (vx / nn).astype(F32), (vy / nn).astype(F32)
    dens = np.ones((H, W), F32) * (0.5 + 0.5 * np.clip(wn, 0, 1)) * (r < RS).astype(F32)
    thr_dark = lic_threads(3911, vx, vy, dens, L=26, p=0.040, amp_sigma=0.7, ds=1.4, taper=0.6, stride=2)
    thr_br = lic_threads(3912, vx, vy, dens, L=18, p=0.022, amp_sigma=0.7, ds=1.2, taper=0.6, stride=2)
    T.lap('fibrils')
    thr_dark = np.clip(thr_dark / np.percentile(thr_dark, 98), 0, 1.4)
    thr_br = np.clip(thr_br / np.percentile(thr_br, 98), 0, 1.4)
    I = base * (1 - 0.34 * thr_dark) + 0.20 * thr_br * base
    # active-region plage (bright patches around the spots), with its own mottles
    pl = plage * (0.55 + 0.9 * lognorm(seed + 6, 0.5, 1 / 160, 1 / 6))
    I = I + 0.55 * pl * mu
    # dark filaments (long, sinuous)
    fdens = np.clip(0.2 + 0.8 * lognorm(seed + 7, 0.6, 1 / 500, 1 / 120), 0, 1) * (r < RS * 0.985)
    fil = worm_layer(3920, 26, fdens.astype(F32), step=3.0, len_med=360, len_sig=0.45, curv_std=1 / 260, curv_corr=110,
                     width=(4.5, 8.0), branch_p=0.003, branch_gen=1, inten=(0.5, 1.0), dens_gate=0.6, fade_pow=0.5, blur_s=2.0)
    I = I * (1 - 0.55 * np.clip(fil, 0, 1))
    # sunspots
    fibre = 0.65 + 0.35 * np.clip(pn, -2, 2) / 2
    I = I * (1 - 0.62 * pen * fibre) * (1 - 0.92 * umb)
    # chromospheric rim + soft limb
    disc = 1 - smoothstep(RS - 2.5, RS + 1.5, r)
    rim = np.exp(-((r - RS + 6.0) / 7.0) ** 2) * 0.35
    I = (I + rim) * disc
    return I.astype(F32), r, disc


def spicules(r, T):
    dx, dy = XX - CX, YY - CY
    alpha = np.arctan2(dx, -dy)
    P = 14000
    ua = np.linspace(-0.4, 1.0, P)
    rng = np.random.default_rng(3930)
    g = np.zeros(P)
    for s, a in ((2.0, 1.0), (5.0, 0.8), (14.0, 0.7)):
        g += a * ndi.gaussian_filter1d(rng.standard_normal(P), s) * np.sqrt(s)
    g = g / g.std()
    sp = np.exp(0.85 * g)
    L = 28 + 55 * (0.5 + 0.5 * np.tanh(ndi.gaussian_filter1d(rng.standard_normal(P), 40) * 7))
    spv = np.interp(alpha, ua, sp).astype(F32)
    Lv = np.interp(alpha, ua, L).astype(F32)
    h = np.maximum(r - RS, 0)
    out = spv * np.exp(-h / Lv) * (r > RS - 2) * smoothstep(0, 3, h + 2)
    glow = np.exp(-h / 420.0) * (r > RS - 2) * 0.035 + np.exp(-h / 140.0) * (r > RS - 2) * 0.06 + np.exp(-h / 18.0) * (r > RS - 2) * 0.18
    T.lap('spicules')
    return (out * 0.55 + glow).astype(F32)


def prominences(r, T):
    Nv, Nu = 1200, 1720
    img = Image.new('F', (Nu, Nv), 0.0)
    d = ImageDraw.Draw(img)
    rng = np.random.default_rng(3940)

    def u_of(a):
        return (a - A0) * RS

    def bundle(u0, u1, hgt, n, amp, wlo, whi, skew=0.0, twist=14.0, spread=0.10):
        for k in range(n):
            a0 = u0 + rng.normal(0, spread * (u1 - u0) * 0.5)
            a1 = u1 + rng.normal(0, spread * (u1 - u0) * 0.5)
            hh = hgt * (1 + rng.normal(0, 0.15))
            ph = rng.random() * 6.28
            tw = twist * (0.5 + rng.random())
            nseg = 140
            pts = []
            for i in range(nseg + 1):
                s = i / nseg
                uu = a0 + (a1 - a0) * s + skew * hh * np.sin(np.pi * s) * (s - 0.5)
                vv = hh * np.sin(np.pi * s) ** 0.85
                # strands braid around the arch axis
                off = tw * np.sin(2 * np.pi * (2.2 * s) + ph) * np.sin(np.pi * s) ** 0.6
                uu += off * 0.6
                vv += off * 0.4 * np.sin(np.pi * s)
                pts.append((uu, 60.0 + vv))
            w_ = rng.uniform(wlo, whi)
            base_amp = amp * rng.uniform(0.45, 1.0)
            for i in range(nseg):
                s = (i + 0.5) / nseg
                b = base_amp * (0.55 + 0.75 * (1 - np.sin(np.pi * s)) ** 1.5) * (0.7 + 0.3 * np.sin(23 * s + ph))
                d.line([pts[i], pts[i + 1]], fill=float(b), width=max(1, int(round(w_))))

    # big arch (the hero), bright feet
    bundle(u_of(0.065), u_of(0.335), 960, 40, 1.0, 1.5, 3.4, skew=0.10, twist=18)
    bundle(u_of(0.085), u_of(0.300), 640, 24, 0.9, 1.4, 3.0, skew=-0.05, twist=14)
    bundle(u_of(0.110), u_of(0.250), 300, 24, 1.0, 1.2, 2.6, skew=0.0, twist=9)
    # a smaller second arch on the right and a tall thin plume on the left
    bundle(u_of(0.455), u_of(0.585), 430, 30, 0.9, 1.3, 2.8, skew=0.08, twist=10)
    bundle(u_of(0.500), u_of(0.560), 170, 16, 0.9, 1.2, 2.2, skew=0.0, twist=6)
    bundle(u_of(-0.050), u_of(-0.020), 780, 22, 0.75, 1.3, 2.4, skew=0.25, twist=7)
    # loose ropes streaming up from the crest of the big arch (an eruptive wisp), fading with height
    def rope(p0, p1, p2, n, amp, w0, w1):
        for k in range(n):
            q0 = (p0[0] + rng.normal(0, 14), p0[1] + rng.normal(0, 12))
            q1 = (p1[0] + rng.normal(0, 40), p1[1] + rng.normal(0, 30))
            q2 = (p2[0] + rng.normal(0, 55), p2[1] + rng.normal(0, 45))
            ph = rng.random() * 6.28
            pts = []
            for i in range(121):
                t_ = i / 120
                bx = (1 - t_) ** 2 * q0[0] + 2 * (1 - t_) * t_ * q1[0] + t_ * t_ * q2[0] + 9 * np.sin(8 * t_ + ph)
                by = (1 - t_) ** 2 * q0[1] + 2 * (1 - t_) * t_ * q1[1] + t_ * t_ * q2[1]
                pts.append((bx, by))
            wd = rng.uniform(w0, w1)
            for i in range(120):
                t_ = (i + 0.5) / 120
                b = amp * rng.uniform(0.6, 1.0) * (1 - t_) ** 0.9 * (0.8 + 0.2 * np.sin(17 * t_ + ph))
                d.line([pts[i], pts[i + 1]], fill=float(b), width=max(1, int(round(wd))))
    rope((u_of(0.20), 60 + 930), (u_of(0.25), 60 + 1060), (u_of(0.42), 60 + 1130), 22, 0.55, 1.2, 2.2)
    rope((u_of(0.15), 60 + 900), (u_of(0.12), 60 + 1040), (u_of(0.02), 60 + 1140), 12, 0.45, 1.2, 2.0)
    # hanging drops / rain along the legs of the big arch
    for k in range(70):
        ux = u_of(0.07 + rng.random() * 0.02) if rng.random() < 0.5 else u_of(0.32 + rng.random() * 0.02)
        ux += rng.normal(0, 6)
        top = 60 + rng.uniform(40, 360)
        ln = rng.uniform(30, 150)
        d.line([(ux, top), (ux + rng.normal(0, 4), top - ln)], fill=float(rng.uniform(0.25, 0.7)), width=int(rng.integers(1, 3)))
    a = np.asarray(img, dtype=F32)
    T.lap('strip drawn')
    fine = np.exp(0.38 * np.clip(fnoise((Nv, Nu), 2.0, 3941, fmin=1 / 50, fmax=1 / 5), -3, 3))
    # diffuse prominence body: the strands smeared, so each arch has a hazy mass behind it
    # tangle: warp the strip with large-scale noise so the arches stop being clean symmetric bundles
    wu = 9.0 * fnoise((Nv, Nu), 3.0, 3942, fmin=1 / 700, fmax=1 / 90)
    wv = 7.0 * fnoise((Nv, Nu), 3.0, 3943, fmin=1 / 700, fmax=1 / 90)
    gyy, gxx = np.mgrid[0:Nv, 0:Nu].astype(F32)
    a = ndi.map_coordinates(a, [gyy + wv, gxx + wu], order=1, mode='constant').astype(F32)
    cloud = np.exp(0.5 * np.clip(fnoise((Nv, Nu), 2.6, 3944, fmin=1 / 260, fmax=1 / 18), -3, 3))
    cloud = cloud / np.percentile(cloud, 60)
    body = blur(a, 14.0) * 1.5 * np.clip(cloud, 0.3, 2.0) + blur(a, 4.5) * 0.7
    a = a * 0.9
    vt = 1 - smoothstep(0.72 * Nv, 0.97 * Nv, gyy)
    strip = vt * (ndi.gaussian_filter(a, 1.0) + body * 0.55) * np.clip(fine / np.percentile(fine, 55), 0.5, 1.8)
    dx, dy = XX - CX, YY - CY
    alpha = np.arctan2(dx, -dy)
    gv = r - RS + 60.0
    gu = (alpha - A0) * RS
    out = ndi.map_coordinates(strip, [gv, gu], order=1, mode='constant').astype(F32)
    T.lap('prominence mapped')
    return out * (r > RS - 4)


def render(sid='s039'):
    T = Timer()
    I, r, disc = disc_texture(T)
    sp = spicules(r, T)
    pr = prominences(r, T)
    # --- colour: H-alpha, deep red -> orange -> pale gold only where hottest
    disc_rgb = ramp(np.clip(I, 0, 2.2) / 2.2, [(0.0, (0.05, 0.004, 0.0)), (0.12, (0.45, 0.06, 0.012)), (0.30, (0.85, 0.17, 0.035)),
                                               (0.55, (1.0, 0.36, 0.08)), (0.80, (1.0, 0.58, 0.20)), (1.0, (1.0, 0.82, 0.50))])
    disc_gain = 0.115
    rgb = disc_rgb * (np.clip(I, 0, 2.2) * disc_gain)[None] * (disc > 0)[None]
    # prominences and spicules: brighter, redder-orange than the disc; whiten only at the hottest bits
    P = (pr * 0.95 + sp * 0.40) * (1 - 0.55 * smoothstep(0.42 * H, 0.50 * H, YY))
    prom_rgb = ramp(np.clip(P, 0, 2.0) / 2.0, [(0.0, (0.5, 0.05, 0.01)), (0.20, (1.0, 0.20, 0.05)), (0.5, (1.0, 0.42, 0.12)),
                                               (0.8, (1.0, 0.65, 0.30)), (1.0, (1.0, 0.85, 0.6))])
    outside = (r > RS - 3).astype(F32)
    rgb = rgb + prom_rgb * (np.clip(P, 0, 2.0) * 0.80)[None] * outside[None]
    # photographic: gentle bloom handled in grade; fine grain in finish
    lin = rgb + col(VEC(0.12, 0.012, 0.004), 0.004 * np.ones((H, W), F32))
    p, ex = grade(lin, sid, exposure=1.0, sat=1.08, vig=0.12, calm_start=0.55, calm_floor=0.62, bloom=0.10, bloom_thr=0.6, lift=0.006)
    T.lap('done')
    return p
