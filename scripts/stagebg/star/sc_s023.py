"""s023 Veil Nebula: shock-front sheets seen edge-on. Hand-traced curved ropes (persistent-curvature random walks that
follow the front's tangent, tapered ends, branches), blue O III leading and the same ropes re-seen as red H-alpha a
little behind; wide faint silk sheets; a second front crossing at a shallow angle; a bright star on the filament."""
from lib_starA import *


def front(seed, geom, T, k_rope, k_mid, k_fin, strength=1.0, wid0=(80, 170)):
    cx, cy, R, th0, th1 = geom
    x, y = XX - cx, YY - cy
    r = np.sqrt(x * x + y * y)
    th = np.arctan2(y, x)
    d = r - R
    inarc = smoothstep(th0 - 0.03, th0 + 0.10, th) * (1 - smoothstep(th1 - 0.10, th1 + 0.03, th))
    wid = wid0[0] + (wid0[1] - wid0[0]) * smoothstep(-1, 1, fnoise((H, W), 3.0, seed + 30, fmin=1 / 1400, fmax=1 / 300))
    env = (np.exp(-(d / wid) ** 2) * inarc).astype(F32)
    flare = 0.10 + 0.90 * smoothstep(-0.8, 0.9, fnoise((H, W), 3.0, seed + 31, fmin=1 / 1200, fmax=1 / 200))
    dens = env * flare
    tx, ty = (-y / (r + 1e-3)).astype(F32), (x / (r + 1e-3)).astype(F32)
    fld = vector_field(seed + 40, 1 / 500, 1 / 100, bias=(tx, ty), bias_w=0.72)
    rope = worm_layer(seed + 1, k_rope, dens, step=3.0, len_med=620, len_sig=0.4, curv_std=1 / 520, curv_corr=140,
                      width=(4.2, 7.0), branch_p=0.0018, branch_gen=2, field=fld, field_w=0.85, inten=(0.40, 0.85),
                      dens_gate=0.95, fade_pow=0.45, blur_s=1.0, max_steps=520, steer=0.10)
    T.lap('ropes')
    mid = worm_layer(seed + 2, k_mid, dens, step=3.0, len_med=260, len_sig=0.5, curv_std=1 / 300, curv_corr=90,
                     width=(2.4, 3.8), branch_p=0.004, branch_gen=2, field=fld, field_w=0.8, inten=(0.30, 0.8),
                     dens_gate=0.95, fade_pow=0.5, blur_s=0.9, steer=0.10)
    fin = worm_layer(seed + 3, k_fin, dens, step=3.0, len_med=130, len_sig=0.5, curv_std=1 / 170, curv_corr=70,
                     width=(1.6, 2.4), branch_p=0.006, branch_gen=1, field=fld, field_w=0.75, inten=(0.15, 0.55),
                     dens_gate=0.95, fade_pow=0.6, blur_s=0.8, steer=0.10)
    silk = worm_layer(seed + 4, int(k_mid * 0.35), dens, step=4.0, len_med=420, len_sig=0.4, curv_std=1 / 500, curv_corr=140,
                      width=(16, 30), branch_p=0.002, branch_gen=1, field=fld, field_w=0.85, inten=(0.10, 0.28),
                      dens_gate=0.95, fade_pow=0.5, blur_s=8.0, steer=0.10)
    T.lap('mid/fin/silk')
    blue = rope + mid + fin + silk * 0.35
    beads = lognorm(seed + 50, 0.55, 1 / 140, 1 / 12, beta=2.0)
    beads = np.clip(beads / np.percentile(beads, 65), 0.35, 2.0)
    blue = blue * beads
    nxn, nyn = (x / (r + 1e-3)).astype(F32), (y / (r + 1e-3)).astype(F32)
    sh = 34.0 + 12.0 * fnoise((H, W), 3.0, seed + 51, fmin=1 / 700, fmax=1 / 120)
    red = ndi.map_coordinates(blue, [YY - nyn * sh, XX - nxn * sh], order=1, mode='constant')
    red_own = worm_layer(seed + 5, int(k_mid * 0.6), dens, step=3.0, len_med=220, len_sig=0.5, curv_std=1 / 260, curv_corr=80,
                         width=(2.0, 3.4), branch_p=0.005, branch_gen=2, field=fld, field_w=0.8, inten=(0.2, 0.7),
                         dens_gate=0.95, fade_pow=0.5, blur_s=0.9, steer=0.10)
    red = red * 0.75 + red_own * 0.65
    wx, wy = warp_field(seed + 60, 34.0, 1 / 1000, 1 / 220)
    w2x, w2y = warp_field(seed + 61, 2.5, 1 / 120, 1 / 30)
    wx, wy = wx + w2x, wy + w2y
    blue = warp(blue, wx, wy)
    red = warp(red, wx, wy)
    return blue * strength, red * strength, env


def render(sid='s023'):
    T = Timer()
    seed = 23
    cA = circle3((-60, 1100), (380, 420), (1100, 95))
    th_a, th_c = sorted([np.arctan2(1100 - cA[1], -60 - cA[0]), np.arctan2(95 - cA[1], 1100 - cA[0])])
    gA = (cA[0], cA[1], cA[2], th_a - 0.02, th_c + 0.16)
    b1, r1, e1 = front(seed, gA, T, 11, 46, 110, 1.0, wid0=(50, 115))
    cB = circle3((1300, 820), (850, 470), (250, 240))
    tb = sorted([np.arctan2(820 - cB[1], 1300 - cB[0]), np.arctan2(240 - cB[1], 250 - cB[0])])
    gB = (cB[0], cB[1], cB[2], tb[0] - 0.05, tb[1] + 0.05)
    b2, r2, e2 = front(seed + 100, gB, T, 7, 34, 80, 0.6, wid0=(60, 120))
    keep = 1 - smoothstep(0.40 * H, 0.56 * H, YY)
    # the arc leaves the frame at the left edge as flat parallel bands: let it dissolve there
    B = (b1 + b2) * keep
    Rr = (r1 + r2) * keep
    e_all = np.clip(e1 + 0.6 * e2, 0, 1) * keep
    haze_b = lognorm(seed + 60, 0.8, 1 / 800, 1 / 30) * blur(e_all, 55) * 0.075
    haze_r = lognorm(seed + 61, 0.8, 1 / 700, 1 / 28) * blur(e_all, 90) * 0.060
    T.lap('haze')
    Bi = B * 1.0 + blur(B, 3.0) * 0.10 + blur(B, 12.0) * 0.10
    Ri = Rr * 0.9 + blur(Rr, 3.0) * 0.10 + blur(Rr, 12.0) * 0.10
    C_B = VEC(0.14, 0.48, 1.00)
    C_R = VEC(1.00, 0.08, 0.07)
    neb = col(C_B, 1 - np.exp(-1.1 * Bi)) + col(C_R, 1 - np.exp(-1.0 * Ri))
    hot = np.clip((Bi - 1.0) / 1.8, 0, 1)
    neb = neb + col(VEC(0.35, 0.60, 1.0), hot * 0.30)
    neb = neb + col(VEC(0.06, 0.26, 0.60), haze_b) + col(VEC(0.50, 0.04, 0.06), haze_r)
    neb = clarity(neb, sigma=5, amount=0.30, floor=3e-3)
    dens = np.exp(0.5 * fnoise((H, W), 3.0, seed + 70, fmin=1 / 900, fmax=1 / 110)) * (0.75 + 0.5 * (XX / W))
    bright = [(0.31, 0.275, 20.0, (0.95, 0.97, 1.0), 1.0),
              (0.83, 0.075, 7.0, (1.0, 0.90, 0.75), 0.0),
              (0.08, 0.60, 5.0, (0.85, 0.9, 1.0), 0.0),
              (0.90, 0.60, 9.0, (1.0, 0.94, 0.86), 0.6),
              (0.45, 0.80, 4.5, (1.0, 0.8, 0.6), 0.0),
              (0.65, 0.93, 5.5, (0.9, 0.93, 1.0), 0.0),
              (0.18, 0.88, 3.8, (1.0, 0.95, 0.88), 0.0)]
    stars = starfield(seed + 71, n_faint=34000, n_mid=140, bright=bright, density=dens, spike_angle=np.deg2rad(45), slope=1.85)
    gal = galaxies(seed + 72, 40, 0.0, 0.9, amp=(0.04, 0.35), size=(1.6, 5))
    sky = sky_background(seed + 73, level=0.0100, cirrus=0.12)
    T.lap('stars')
    lum_s = stars.mean(axis=0, keepdims=True)
    stars = stars * 0.45 + lum_s * 0.55          # fewer orange dots: faint field is nearly white
    nb = np.tanh(neb)
    ex = exposure_for(nb, pct=93.0, target=0.78, sat=1.12)
    lin = nb + stars + gal + sky
    p, ex = grade(lin, sid, exposure=ex, sat=1.14, vig=0.18, calm_start=0.52, calm_floor=0.45, bloom=0.08)
    T.lap('done ex=%.3f' % ex)
    return p
