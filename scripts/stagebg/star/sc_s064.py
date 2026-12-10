"""s064 Globular cluster M13: ~100k stars with a Plummer/King-like density profile, unresolved glowing core that resolves
into individual stars outward, mass-segregated orange giants, blue horizontal-branch stars and a few blue stragglers,
chains of stars spiralling out, the dark 'propeller' lanes, and the small spiral galaxy NGC 6207 in the upper-right corner."""
from lib_starB import *


def spiral_galaxy(seed, cx, cy, a, q, th, amp):
    """small inclined spiral: yellow bulge, blue-white clumpy arms, dark lane on the near side of the major axis"""
    rng = np.random.default_rng(seed)
    img = np.zeros((3, H, W), F32)
    R = int(a * 3.6)
    x0, y0 = int(cx), int(cy)
    xa, xb = max(0, x0 - R), min(W, x0 + R)
    ya, yb = max(0, y0 - R), min(H, y0 + R)
    gy, gx = np.mgrid[ya:yb, xa:xb].astype(F32)
    dx, dy = gx - cx, gy - cy
    c, s = np.cos(th), np.sin(th)
    u = c * dx + s * dy
    v = (-s * dx + c * dy) / q
    r = np.sqrt(u * u + v * v) + 1e-3
    phi = np.arctan2(v, u)
    nz = fnoise(r.shape, 2.3, seed + 1, fmin=1 / 90, fmax=1 / 3)
    bulge = np.exp(-(r / (0.16 * a)) ** 0.55 * 2.4)
    disc = np.exp(-r / (0.42 * a))
    arms = 0.5 + 0.5 * np.cos(2 * (phi - 1.7 * np.log(r / (0.2 * a))) + 1.4 * nz)
    disc = disc * (0.35 + 0.9 * arms ** 1.2) * np.exp(0.25 * nz)
    lane = 1.0 - 0.72 * np.exp(-((v * q - 0.02 * a) / (0.05 * a * (0.4 + q))) ** 2) * (np.abs(u) < 0.75 * a)
    cb = VEC(1.0, 0.82, 0.55)
    cd = VEC(0.62, 0.76, 1.0)
    L = (bulge[None] * cb[:, None, None] * 1.4 + disc[None] * cd[:, None, None] * 0.62) * lane[None]
    knots = np.clip(nz - 0.9, 0, None) * np.exp(-r / (0.5 * a)) * arms
    L += knots[None] * VEC(1.0, 0.55, 0.6)[:, None, None] * 0.25
    L = L * (1 - smoothstep(2.2 * a, 3.4 * a, r))[None]
    img[:, ya:yb, xa:xb] += amp * L
    return img


def render(sid='s064'):
    T = Timer()
    seed = 64
    rng = np.random.default_rng(seed)
    cx, cy = 840.0, 600.0
    a_core, rmax, q, th = 235.0, 800.0, 0.95, np.deg2rad(28)

    # ---- main population
    n = 300000
    dx, dy = plummer(rng, n, a_core, rmax, q, th)
    fl = pl_flux(rng, n, 0.016, 3.4, 1.30)
    # mass segregation: the bright giants sit closer in
    gi = fl > 0.55
    ng = int(gi.sum())
    gdx, gdy = plummer(rng, ng, a_core * 0.72, rmax * 0.8, q, th)
    dx[gi], dy[gi] = gdx, gdy
    r = np.hypot(dx, dy)
    phi = np.arctan2(dy, dx)

    # ---- chains of stars spiralling out (a few thin curved streams) + the three dark 'propeller' lanes
    chain_x, chain_y, chain_f = [], [], []
    for k in range(5):
        m = int(rng.integers(900, 1500))
        u = rng.random(m)
        rr = 55.0 * np.exp(2.15 * u)
        ph = k * 2 * np.pi / 5 + 0.7 + 2.3 * np.log(rr / 55.0) * (1 if k % 2 == 0 else 0.8) + rng.normal(0, 0.030 + 0.04 * u, m)
        chain_x.append(rr * np.cos(ph))
        chain_y.append(rr * np.sin(ph))
        chain_f.append(pl_flux(rng, m, 0.02, 1.8, 1.3))
    chain_x = np.concatenate(chain_x)
    chain_y = np.concatenate(chain_y) * q
    chain_f = np.concatenate(chain_f)
    c_, s_ = np.cos(th), np.sin(th)
    cxr = c_ * chain_x - s_ * chain_y
    cyr = s_ * chain_x + c_ * chain_y
    dx = np.concatenate([dx, cxr])
    dy = np.concatenate([dy, cyr])
    fl = np.concatenate([fl, chain_f])
    r = np.hypot(dx, dy)
    phi = np.arctan2(dy, dx)
    keep = np.ones(len(dx), bool)
    for ang in (np.deg2rad(40), np.deg2rad(160), np.deg2rad(280)):
        angr = ang + 0.85 * np.log(np.maximum(r, 20.0) / 30.0)          # lanes curl like a propeller
        dphi = (phi - angr + np.pi) % (2 * np.pi) - np.pi
        perp = np.abs(r * np.sin(dphi)) + (np.abs(dphi) > 1.6) * 999
        wid = 5.0 + 0.035 * r
        p_out = 0.55 * np.exp(-(perp / wid) ** 2) * smoothstep(20, 55, r) * (1 - smoothstep(150, 250, r))
        keep &= rng.random(len(dx)) > p_out
    dx, dy, fl = dx[keep], dy[keep], fl[keep]
    r = np.hypot(dx, dy)
    nn = len(dx)

    # ---- colours: turnoff / subgiants yellow-white, giants orange, horizontal branch blue-white, a few blue stragglers
    t = 0.44 + 0.20 * np.clip(np.log10(fl / 0.03) / 1.9, 0, 1) + rng.normal(0, 0.045, nn)
    giants = fl > 0.9
    t[giants] = rng.uniform(0.72, 0.98, giants.sum())
    hb = (~giants) & (fl > 0.35) & (fl < 1.0) & (rng.random(nn) < 0.07)
    t[hb] = rng.uniform(0.0, 0.16, hb.sum())
    fl[hb] *= 1.15
    bs = (rng.random(nn) < 0.0016) & (r < 220)
    t[bs] = rng.uniform(0.02, 0.2, bs.sum())
    fl[bs] = rng.uniform(0.35, 1.1, bs.sum())
    cs = temp_colors(t)
    xs, ys = cx + dx, cy + dy
    T.lap('population n=%d' % nn)
    cl = render_stars(xs, ys, fl, cs, sig=1.28, thr=0.40, spike_flux=60.0)
    cl += color_halo(xs, ys, fl, cs, 2.0, 0.06, 1.1)
    # the unresolved glow between the stars (scattered/very faint members)
    rho = np.hypot(XX - cx, (YY - cy) / q)
    glow = (1 + (rho / (a_core * 1.1)) ** 2) ** -1.9
    cl += col(VEC(1.0, 0.86, 0.62), glow * 0.035)
    T.lap('cluster render')

    # ---- NGC 6207 in the upper-right corner
    gal6207 = spiral_galaxy(6207, 190.0, 215.0, 105.0, 0.30, np.deg2rad(28), 0.65)
    gal4617 = spiral_galaxy(4617, 120.0, 520.0, 26.0, 0.45, np.deg2rad(62), 0.28)

    # ---- field stars: modest density, warm; a handful of bright foreground stars with spikes
    fdens = np.exp(0.45 * fnoise((H, W), 3.0, seed + 5, fmin=1 / 900, fmax=1 / 120)) * (0.8 + 0.35 * YY / H)
    field, _ = field_stars(rng, 62000, fdens, fmin=0.016, fmax=6.0, slope=1.45, spike_flux=11.0)
    br = extra_stars([(0.10, 0.06, 11.0, (1.0, 0.86, 0.68), 1.0), (0.93, 0.40, 6.0, (0.88, 0.92, 1.0), 0.0),
                      (0.16, 0.30, 4.2, (1.0, 0.92, 0.82), 0.0), (0.72, 0.50, 5.0, (1.0, 0.8, 0.6), 0.0),
                      (0.30, 0.86, 5.0, (0.9, 0.93, 1.0), 0.0), (0.82, 0.93, 4.0, (1.0, 0.9, 0.8), 0.0)])
    gal = galaxies(seed + 7, 34, 0.0, 0.95, amp=(0.04, 0.35), size=(1.6, 4.5))
    sky = sky_background(seed + 8, level=0.0050, cirrus=0.05)
    mw = lognorm(seed + 9, 0.20, 1 / 1400, 1 / 220) * (0.55 + 0.45 * np.exp(-(((XX - 500) * 0.35 + (YY - 1000) * 0.94) / 900.0) ** 2))
    sky = sky + col(VEC(0.95, 0.84, 0.72), mw * 0.030)
    T.lap('field')

    lin = cl + gal6207 + gal4617 + field + br + gal + sky
    Lc = luma(cl)[: int(H * 0.5)]
    lo, hi = 0.05, 40.0
    for _ in range(30):
        mid = (lo * hi) ** 0.5
        if luma(tonemap(np.full((3, 1, 1), np.percentile(Lc, 99.3), F32), mid, 1.0, 0.0)).mean() > 0.86:
            hi = mid
        else:
            lo = mid
    ex = (lo * hi) ** 0.5
    p, ex = grade(lin, sid, exposure=ex, sat=1.18, vig=0.17, calm_start=0.55, calm_floor=0.50, bloom=0.07, bloom_thr=0.9)
    T.lap('done ex=%.3f' % ex)
    return p
