"""s079 Southern Ring Nebula NGC 3132 (Webb-style): a FILLED pale-blue oval bubble with a bright sharp-edged shell and a second
offset sheet, wrapped in orange-red outer layers with radial finger streaks and faint concentric ripples, an outer cyan haze;
a bright star beside a dim blue central star; a sparse field with many tiny background galaxies."""
from lib_starB import *

ORANGE = VEC(1.0, 0.50, 0.16)
RED = VEC(0.90, 0.22, 0.10)
BLUEW = VEC(0.55, 0.78, 1.0)
CYANH = VEC(0.25, 0.62, 0.95)


def render(sid='s079'):
    T = Timer()
    seed = 79
    rng = np.random.default_rng(seed)
    cx, cy = 760.0, 560.0
    th = np.deg2rad(-68.0)
    A, B = 290.0, 215.0
    wx1, wy1 = warp_field(seed + 1, 9, 1 / 800, 1 / 260)
    wx2, wy2 = warp_field(seed + 2, 2.0, 1 / 120, 1 / 20)
    rho, phi = ecoords(cx, cy, A, B, th, wx1 + wx2, wy1 + wy2)
    rhow, _ = ecoords(cx, cy, A, B, th, wx1, wy1)
    # a second, slightly rotated and offset sheet (the bright inner structure is not a single oval)
    rho2, phi2 = ecoords(cx + 14, cy - 10, A * 0.93, B * 0.90, th + 0.10, wx1 + wx2, wy1 + wy2)
    T.lap('geometry')

    pn = polar_noise(seed + 3, R=384, P=4096, beta=2.2, aniso=(8.0, 1.0), fmin=1 / 120, fmax=0.4)
    streak = np.exp(0.95 * np.clip(sample_polar(pn, rhow, phi, 2.4), -3, 3))
    streak = norm99(streak)
    pat = lognorm(seed + 4, 0.45, 1 / 300, 1 / 18)
    fine = lognorm(seed + 5, 0.28, 1 / 50, 1 / 4.5, beta=2.0)
    brk = smoothstep(-0.8, 0.8, fnoise((H, W), 2.3, seed + 6, fmin=1 / 260, fmax=1 / 25))
    big = fnoise((H, W), 3.0, seed + 7, fmin=1 / 700, fmax=1 / 150)
    wsp = norm99(wisps(seed + 8, 0.9, 1 / 260, 1 / 5, (1.0, 2.5), 0.8, 18.0, (1 / 300, 1 / 100)))

    # ---- inside: filled, pale blue, brighter toward the wall, with soft wisps
    fill = np.clip(rho, 0, 1) ** 1.6 * (rho < 1.02) * (0.55 + 0.45 * wsp) * pat
    # ---- bright shell: limb-brightened, with a sharp bright outer edge and ridges
    sh = shell(rho, 1.0, 0.76, 0.02)
    edge = gring(rho, 0.995, 0.011) * (0.20 + 0.80 * brk) * (0.6 + 0.4 * fine)
    sh2 = shell(rho2, 1.0, 0.84, 0.02) * smoothstep(-0.6, 0.8, np.cos(phi2 - np.deg2rad(-70.0)))
    edge2 = gring(rho2, 0.99, 0.010) * smoothstep(-0.2, 0.9, np.cos(phi2 - np.deg2rad(-70.0))) * (0.3 + 0.7 * brk)
    ridges = 0.5 + 0.5 * np.cos(2 * np.pi * rho * 17.0 + 3.0 * fnoise((H, W), 2.5, seed + 9, fmin=1 / 400, fmax=1 / 60))
    shell_t = (0.35 + 0.65 * wsp) * (0.7 + 0.3 * ridges ** 3) * pat * fine
    inner = fill * 0.16 + sh * shell_t * 0.52 + edge * 0.50 + sh2 * shell_t * 0.26 + edge2 * 0.40
    img = col(BLUEW, inner)
    img += col(VEC(0.85, 0.95, 1.0), np.clip(inner - 0.55, 0, None) * 0.55)

    # ---- outer orange-red layers: radial fingers + faint concentric ripples, ragged outer boundary
    t = np.clip((rho - 1.0) / 0.55, 0, 1.5)
    ragged = 1.0 + 0.16 * np.clip(streak - 1.0, -1, 1.5) + 0.10 * big
    layer = np.exp(-(np.maximum(rho - 0.98, 0) / (0.20 * ragged)) ** 1.6) * (rho > 0.97)
    layer = layer * (0.30 + 0.70 * np.clip(streak, 0, 2.0) * 0.8) * (0.55 + 0.45 * wsp) * pat * fine
    rip = (0.5 + 0.5 * np.cos(2 * np.pi * (rho - 1.0) * 6.5 + 3.4 * fnoise((H, W), 2.4, seed + 10, fmin=1 / 500, fmax=1 / 70))) ** 3
    ripples = rip * np.exp(-((rho - 1.28) / 0.28) ** 2) * (rho > 1.04) * (0.4 + 0.6 * brk) * pat
    oc = ramp(np.clip(t * 0.85, 0, 1), [(0.0, (1.0, 0.72, 0.38)), (0.35, (1.0, 0.50, 0.16)), (0.75, (0.90, 0.24, 0.10)), (1.0, (0.55, 0.10, 0.07))])
    img += oc * (layer * 0.52 + ripples * 0.025)[None]
    # outer cyan haze + a couple of faint arcs (previous mass-loss episodes)
    haze = np.exp(-((rhow - 1.75) / 0.50) ** 2) * (rhow > 1.1) * norm99(wisps(seed + 11, 1.3, 1 / 500, 1 / 6, (1.0, 4.0), 1.0, 40.0, (1 / 900, 1 / 350))) * (0.3 + 0.7 * brk)
    img += col(CYANH, haze * 0.016) + col(VEC(0.9, 0.35, 0.2), haze * 0.010)
    arcs = np.zeros((H, W), F32)
    for r0, amp, ph0 in [(1.62, 0.035, 0.4), (2.0, 0.02, 2.6)]:
        arcs += amp * gring(rhow, r0, 0.020) * smoothstep(-0.2, 0.9, np.cos(phi - ph0)) * (0.4 + 0.6 * brk)
    img += col(VEC(0.85, 0.45, 0.30), arcs)
    T.lap('nebula')

    img = clarity(img, sigma=26, amount=0.18)
    img = clarity(img, sigma=6, amount=0.12)
    img = np.nan_to_num(np.maximum(img, 0))

    # ---- stars: a bright star slightly off-centre and the dim blue central star beside it
    cs = np.zeros((3, H, W), F32)
    stamp(cs, cx - 34, cy - 20, 14.0, VEC(1.0, 0.95, 0.88), 1.30, spikes=True, ang=np.deg2rad(45), spike_gain=1.0)
    stamp(cs, cx + 14, cy + 9, 1.6, VEC(0.62, 0.78, 1.0), 1.30, spikes=False)
    dens = np.exp(0.4 * fnoise((H, W), 3.0, seed + 20, fmin=1 / 900, fmax=1 / 120)) * (0.9 + 0.3 * YY / H)
    stars, _ = field_stars(rng, 14000, dens, fmin=0.012, fmax=8.0, slope=1.7, spike_flux=11.0)
    br = extra_stars([(0.88, 0.07, 10.0, (0.9, 0.93, 1.0), 1.0), (0.10, 0.17, 6.0, (1.0, 0.85, 0.65), 0.0),
                      (0.93, 0.38, 5.0, (1.0, 0.9, 0.8), 0.0), (0.18, 0.50, 4.6, (0.9, 0.93, 1.0), 0.0),
                      (0.70, 0.62, 5.5, (1.0, 0.88, 0.7), 0.0), (0.40, 0.84, 6.0, (1.0, 0.92, 0.82), 0.0),
                      (0.85, 0.90, 4.0, (0.9, 0.93, 1.0), 0.0)])
    gal = galaxies(seed + 21, 150, 0.0, 0.97, amp=(0.06, 0.8), size=(1.5, 7.5))
    sky = sky_background(seed + 22, level=0.0055, cirrus=0.06)
    T.lap('stars')

    img = 0.95 * np.tanh(img / 0.95)
    ex = exposure_for(img, pct=93.0, target=0.72, sat=1.15) * 1.75
    lin = img + cs + stars + br + gal + sky
    p, ex = grade(lin, sid, exposure=ex, sat=1.18, vig=0.17, calm_start=0.52, calm_floor=0.45, bloom=0.09, bloom_thr=0.7)
    T.lap('done ex=%.3f' % ex)
    return p
