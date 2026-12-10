"""s026 Omega Centauri: a ball made only of stars. 150k Plummer-distributed point sources (slightly flattened) with a steep
luminosity function, warm turnoff colours, orange red-giant tail, blue stragglers / hot horizontal branch; unresolved
glow from the faint ones piles up into a blazing core. Sparse field stars around it."""
from lib_starA import *


def render(sid='s026'):
    T = Timer()
    rng = np.random.default_rng(26)
    cx, cy = 440.0, 700.0
    N = 170000
    dx, dy = plummer(rng, N, a=165.0, rmax=1100.0, q=0.80, th=np.deg2rad(-35))
    xs, ys = cx + dx, cy + dy
    r = np.hypot(dx, dy)
    flux = pl_flux(rng, N, 0.012, 60.0, 1.12)
    t = np.clip(rng.normal(0.50, 0.09, N), 0.30, 0.72)
    bright = flux > 0.9
    nb = bright.sum()
    # red giant branch: the bright stars are mostly orange
    giant = bright & (rng.random(N) < 0.62)
    t[giant] = rng.uniform(0.68, 1.0, giant.sum())
    # blue stragglers / hot HB: bluish and moderately bright, a bit more concentrated
    blue = (~giant) & (rng.random(N) < 0.012) & (flux > 0.08)
    t[blue] = rng.uniform(0.0, 0.2, blue.sum())
    flux[blue] *= 2.5
    cols = temp_colors(t)
    T.lap('population %d, bright %d' % (N, nb))
    # tiny positional jitter breaks any residual lattice from the sampler
    stars = render_stars(xs, ys, flux * 0.5, cols, sig=1.30, thr=0.45, spike_flux=34.0, ang=np.deg2rad(45), spike_gain=0.8)
    T.lap('cluster stars')
    # unresolved light underneath: the millions of stars far below the detection limit
    rho = np.hypot(XX - cx, (YY - cy) / 0.80)
    under = (1.0 + (rho / 150.0) ** 2) ** -1.5
    under = under * (0.8 + 0.4 * lognorm(26001, 0.25, 1 / 120, 1 / 6)) * 0.075
    glow = col(VEC(1.0, 0.86, 0.62), under)
    # field stars (foreground / background): sparse, uniform, steep
    nf = 26000
    ridge = np.exp(-(((XX - 700) * np.sin(np.deg2rad(40)) + (YY - 1500) * np.cos(np.deg2rad(40))) / 520.0) ** 2)
    dd = ((0.25 + ridge) * np.exp(0.4 * fnoise((H, W), 3.0, 26005, fmin=1 / 800, fmax=1 / 100))).astype(np.float64).ravel()
    dd /= dd.sum()
    ii = rng.choice(dd.size, size=nf, p=dd)
    fy, fx = np.divmod(ii, W)
    fx = fx + rng.random(nf)
    fy = fy + rng.random(nf)
    ff = pl_flux(rng, nf, 0.012, 14.0, 1.55)
    fcols = star_colors(nf, rng)
    field = render_stars(fx, fy, ff, fcols, sig=1.30, thr=0.45, spike_flux=9.0, ang=np.deg2rad(45), spike_gain=0.9)
    # a couple of named bright foreground stars
    extra = np.zeros((3, H, W), F32)
    for (u, v, f, c, sg) in [(0.88, 0.07, 16.0, (1.0, 0.9, 0.75), 1.0), (0.10, 0.50, 7.0, (0.85, 0.9, 1.0), 0.0),
                             (0.90, 0.60, 6.0, (1.0, 0.95, 0.88), 0.0), (0.22, 0.86, 5.0, (1.0, 0.85, 0.7), 0.0)]:
        stamp(extra, u * W, v * H, f, np.array(c, F32), 1.30, spikes=sg > 0, ang=np.deg2rad(45), spike_gain=sg)
    gal = galaxies(26002, 38, 0.0, 0.95, amp=(0.04, 0.3), size=(1.6, 5))
    sky = sky_background(26003, level=0.0075, cirrus=0.10)
    T.lap('field')
    cl = stars + glow
    Lc = 0.75
    L0 = luma(cl)
    cl = cl * ((Lc * np.tanh(L0 / Lc)) / (L0 + 1e-6))[None]
    lin = cl + field + extra + gal + sky
    # exposure from the cluster body, not the saturating centre
    ex = auto_expose(lin, 0.13, 1.1, 0.0)
    p, ex = grade(lin, sid, exposure=ex, sat=1.12, vig=0.16, calm_start=0.55, calm_floor=0.55, bloom=0.10, bloom_thr=0.8)
    T.lap('done ex=%.3f' % ex)
    return p
