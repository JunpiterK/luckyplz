"""s033 Jewel Box: a loose handful of blue supergiants with one orange giant, in a rich Milky Way field cut by dark dust
lanes (which dim and redden what shines through them). Cluster sits in a clearing, upper right of centre."""
from lib_starA import *


def render(sid='s033'):
    T = Timer()
    rng = np.random.default_rng(33)
    cx, cy = 690.0, 610.0
    # ---- dust: lanes aligned roughly with the galactic plane (diagonal), clear window around the cluster
    plane = np.deg2rad(-28.0)
    tau = dust_tau(33010, 1 / 1100, 1 / 40, thresh=0.05, gain=2.0, beta=3.0, aniso=(1.0, 3.2), rot=plane)
    clear = 1.0 - 0.93 * np.exp(-(((XX - cx) / 330.0) ** 2 + ((YY - cy) / 300.0) ** 2) ** 1.0)
    band = np.exp(-(((XX - 600) * np.sin(-plane) + (YY - 900) * np.cos(-plane)) / 750.0) ** 2)    # milky way ridge
    tau = blur((tau * clear * (0.35 + 0.9 * band)).astype(F32), 5.0)
    T.lap('dust')
    # ---- field stars, density follows the galactic ridge, dust-extinguished and reddened
    nf = 80000
    dens = (0.25 + band) * np.exp(-0.25 * tau) * np.exp(0.35 * fnoise((H, W), 3.0, 33011, fmin=1 / 700, fmax=1 / 90))
    d = dens.astype(np.float64).ravel()
    d /= d.sum()
    idx = rng.choice(d.size, size=nf, p=d)
    fy, fx = np.divmod(idx, W)
    fx = fx + rng.random(nf)
    fy = fy + rng.random(nf)
    ff = pl_flux(rng, nf, 0.011, 6.0, 1.55)
    cols = star_colors(nf, rng)
    tt = tau[np.clip(fy.astype(int), 0, H - 1), np.clip(fx.astype(int), 0, W - 1)]
    ff = ff * np.exp(-0.9 * tt)
    cols = redden(cols, tt * 0.9)
    field = render_stars(fx, fy, ff, cols, sig=1.30, thr=0.45, spike_flux=11.0, ang=np.deg2rad(45), spike_gain=0.9)
    T.lap('field')
    # ---- diffuse glow of unresolved milky-way stars + brownish glint of the dust
    mw = np.exp(0.5 * fnoise((H, W), 2.8, 33012, fmin=1 / 800, fmax=1 / 20)) * band
    unres = col(VEC(0.95, 0.9, 0.85), mw * 0.011 * np.exp(-1.1 * tau))
    dustglow = col(VEC(0.55, 0.28, 0.14), blur(np.clip(tau, 0, 2.5), 10.0) * band * 0.0050 * (0.5 + lognorm(33013, 0.5, 1 / 300, 1 / 20)))
    # ---- the cluster
    n = 190
    dx, dy = plummer(rng, n, a=125.0, rmax=300.0, q=0.78, th=np.deg2rad(-32))
    xs, ys = cx + dx, cy + dy
    fl = pl_flux(rng, n, 0.8, 38.0, 1.25)
    fl = np.where(np.hypot(dx - 8, dy + 6) < 40, np.minimum(fl, 2.5), fl)
    t = rng.uniform(0.0, 0.22, n)
    t[rng.random(n) < 0.10] = rng.uniform(0.28, 0.42)       # a few white
    cs = temp_colors(t)
    cl = render_stars(xs, ys, fl, cs, sig=1.30, thr=0.45, spike_flux=34.0, ang=np.deg2rad(45), spike_gain=0.8)
    cl = cl + color_halo(xs, ys, fl, cs, 2.4, 0.09, 1.5)
    # named members: one big orange giant near the centre, a yellow one, three bright blue
    named = np.zeros((3, H, W), F32)
    for (ox, oy, f, c, sg) in [(8, -6, 13.0, (1.0, 0.50, 0.22), 0.0), (-60, 52, 8.0, (1.0, 0.86, 0.55), 0.0),
                               (-82, -38, 22.0, (0.66, 0.78, 1.0), 1.0), (70, 38, 15.0, (0.72, 0.83, 1.0), 0.0),
                               (22, -80, 11.0, (0.7, 0.8, 1.0), 0.0), (-20, 22, 9.0, (0.78, 0.87, 1.0), 0.0)]:
        stamp(named, cx + ox, cy + oy, f, np.array(c, F32), 1.30, spikes=sg > 0, ang=np.deg2rad(45), spike_gain=sg)
    gx_, gy_ = (XX - (cx + 8)) ** 2, (YY - (cy - 6)) ** 2
    named = named + col(VEC(1.0, 0.45, 0.16), 2.4 * np.exp(-(gx_ + gy_) / (2 * 4.5 ** 2)) + 0.55 * np.exp(-(gx_ + gy_) / (2 * 12.0 ** 2)))
    # a faint blue reflection haze in the clearing (cluster stars light the leftover gas)
    refl = col(VEC(0.25, 0.42, 1.0), np.exp(-(((XX - cx) / 260.0) ** 2 + ((YY - cy) / 210.0) ** 2)) *
               lognorm(33014, 0.7, 1 / 400, 1 / 20) * 0.012)
    bright_field = np.zeros((3, H, W), F32)
    for (u, v, f, c, sg) in [(0.10, 0.30, 12.0, (1.0, 0.85, 0.66), 1.0), (0.88, 0.80, 6.0, (0.85, 0.9, 1.0), 0.0),
                             (0.27, 0.70, 5.0, (1.0, 0.9, 0.8), 0.0), (0.06, 0.92, 4.5, (1.0, 0.8, 0.6), 0.0)]:
        stamp(bright_field, u * W, v * H, f, np.array(c, F32), 1.30, spikes=sg > 0, ang=np.deg2rad(45), spike_gain=sg)
    gal = galaxies(33015, 20, 0.0, 0.95, amp=(0.03, 0.25), size=(1.6, 4)) * np.exp(-2.0 * tau)[None]
    sky = sky_background(33016, level=0.0080, cirrus=0.14)
    T.lap('cluster')
    lin = field + cl + named + unres + dustglow + refl + bright_field + gal + sky
    ex = auto_expose(lin, 0.115, 1.1, 0.0)
    p, ex = grade(lin, sid, exposure=ex, sat=1.16, vig=0.17, calm_start=0.55, calm_floor=0.55, bloom=0.08, bloom_thr=0.8)
    T.lap('done ex=%.3f' % ex)
    return p
