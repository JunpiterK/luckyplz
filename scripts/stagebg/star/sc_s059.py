"""s059 Double Cluster: two swarms of blue-white supergiants side by side (NGC 869 left-up, NGC 884 right-down),
a handful of red supergiants in each, faint unresolved haze, a plain deep field with a faint star ridge. No dust."""
from lib_starA import *


def swarm(rng, cx, cy, n, a, rmax, q, th, n_red, fmax):
    dx, dy = plummer(rng, n, a, rmax, q, th)
    xs, ys = cx + dx, cy + dy
    fl = pl_flux(rng, n, 0.22, fmax, 1.18)
    t = np.clip(rng.normal(0.06, 0.07, n), 0.0, 0.30)
    t[rng.random(n) < 0.07] = rng.uniform(0.28, 0.45)
    # the red supergiants: a handful, bright, mid-radius
    red_i = rng.choice(n, n_red, replace=False)
    t[red_i] = rng.uniform(0.82, 1.0, n_red)
    fl[red_i] = rng.uniform(7.0, 15.0, n_red)
    return xs, ys, fl, temp_colors(t), red_i


def render(sid='s059'):
    T = Timer()
    rng = np.random.default_rng(59)
    c1 = (410.0, 500.0)
    c2 = (800.0, 640.0)
    x1, y1, f1, k1, r1 = swarm(rng, c1[0], c1[1], 820, 78.0, 330.0, 0.88, np.deg2rad(20), 5, 30.0)
    x2, y2, f2, k2, r2 = swarm(rng, c2[0], c2[1], 720, 68.0, 300.0, 0.80, np.deg2rad(-40), 4, 26.0)
    xs = np.concatenate([x1, x2])
    ys = np.concatenate([y1, y2])
    fl = np.concatenate([f1, f2])
    cs = np.concatenate([k1, k2])
    cl = render_stars(xs, ys, fl, cs, sig=1.30, thr=0.45, spike_flux=27.0, ang=np.deg2rad(45), spike_gain=0.8)
    cl = cl + color_halo(xs, ys, fl, cs, 2.2, 0.07, 1.2)
    # red supergiants get a visible orange body
    off = len(x1)
    rr = np.concatenate([r1, r2 + off])
    cl = cl + color_halo(xs[rr], ys[rr], fl[rr], cs[rr], 3.4, 0.30, 1.0, pw=0.8)
    T.lap('clusters')
    # unresolved blue haze + faint outer members (the clusters have no sharp edge)
    haze = np.zeros((H, W), F32)
    for (cx, cy, a_, q_) in [(c1[0], c1[1], 150.0, 0.88), (c2[0], c2[1], 130.0, 0.80)]:
        rho = np.hypot(XX - cx, (YY - cy) / q_)
        haze += (1.0 + (rho / a_) ** 2) ** -1.8
    haze = haze * (0.8 + 0.4 * lognorm(59001, 0.3, 1 / 160, 1 / 8)) * 0.045
    haze = col(VEC(0.55, 0.70, 1.0), haze)
    # field: plain, with a faint diagonal ridge of denser stars (opposite slant to s033)
    ridge = np.exp(-(((XX - 600) * np.sin(np.deg2rad(35)) + (YY - 1000) * np.cos(np.deg2rad(35))) / 650.0) ** 2)
    dens = (0.30 + 1.3 * ridge) * np.exp(0.4 * fnoise((H, W), 3.0, 59002, fmin=1 / 800, fmax=1 / 100))
    nf = 70000
    d = dens.astype(np.float64).ravel()
    d /= d.sum()
    idx = rng.choice(d.size, size=nf, p=d)
    fy, fx = np.divmod(idx, W)
    fx = fx + rng.random(nf)
    fy = fy + rng.random(nf)
    ff = pl_flux(rng, nf, 0.011, 7.0, 1.7)
    field = render_stars(fx, fy, ff, star_colors(nf, rng), sig=1.30, thr=0.45, spike_flux=12.0, ang=np.deg2rad(45), spike_gain=0.9)
    extra = np.zeros((3, H, W), F32)
    for (u, v, f, c, sg) in [(0.07, 0.07, 11.0, (1.0, 0.85, 0.65), 1.0), (0.92, 0.37, 7.0, (0.85, 0.9, 1.0), 0.0),
                             (0.20, 0.83, 6.0, (1.0, 0.93, 0.85), 0.0), (0.80, 0.90, 5.0, (0.9, 0.93, 1.0), 0.0)]:
        stamp(extra, u * W, v * H, f, np.array(c, F32), 1.30, spikes=sg > 0, ang=np.deg2rad(45), spike_gain=sg)
    gal = galaxies(59003, 26, 0.0, 0.95, amp=(0.03, 0.28), size=(1.6, 4.5))
    sky = sky_background(59004, level=0.0065, cirrus=0.10)
    T.lap('field')
    lin = cl + haze + field + extra + gal + sky
    ex = auto_expose(lin, 0.105, 1.1, 0.0)
    p, ex = grade(lin, sid, exposure=ex, sat=1.18, vig=0.17, calm_start=0.55, calm_floor=0.55, bloom=0.08, bloom_thr=0.8)
    T.lap('done ex=%.3f' % ex)
    return p
