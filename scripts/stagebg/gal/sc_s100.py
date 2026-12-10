# -*- coding: utf-8 -*-
"""s100 GALACTIC CENTER - the finale. Wide field toward Sgr A*: a boxy golden bulge packed with ~1.5 million resolved
stars (power-law fluxes, per-star dust reddening through a layered dark-lane model), a thin blue-white disc, ragged dust
lanes and snaking dark filaments, pink/violet H-alpha complexes with blue reflection halos, faint radio-filament arcs and
bubbles, a flare of light at the nucleus with a tiny lensed ring (the black hole) and a thin one-sided jet."""
import numpy as np
from lib_galB import *
import galib

CX, CY = 575.0, 680.0
TH = -0.30
CT, ST = np.cos(TH), np.sin(TH)
SC = 1.6


def coords(X, Y):
    dx, dy = X - CX, Y - CY
    return dx * CT + dy * ST, -dx * ST + dy * CT


def lane_geometry(a, b):
    """centre line of the main dust lane (b offset) and its width as functions of a."""
    wob = 34 * np.sin(a / 230.0 + 0.6) + 18 * np.sin(a / 83.0 + 2.0) + 0.000045 * a * a * np.sign(a)
    return 28 + wob


def render(sid="s100"):
    rng = np.random.default_rng(10001)
    X, Y = grids()
    ar, br = coords(X, Y)
    a, b = ar / SC, br / SC

    # ------------------------------------------------------------------ dust optical depth (layered)
    rag = fn((H, W), 2.4, 1, fmin=1 / 420, fmax=1 / 18, aniso=(1.0, 2.6), rot=TH)
    rag2 = fn((H, W), 2.2, 2, fmin=1 / 160, fmax=1 / 5, aniso=(1.0, 2.4), rot=TH)
    cl = fn((H, W), 2.8, 3, fmin=1 / 700, fmax=1 / 60)
    bl = b - lane_geometry(a, b) + 38 * rag + 10 * rag2
    sig = 30 + 22 * smoothstep(0, 600, np.abs(a)) + 10 * np.sin(a / 140.0)
    lane = np.exp(-0.5 * (bl / sig) ** 2) * (0.55 + 0.9 * smoothstep(-0.9, 1.1, rag2))
    T0 = 3.6 * np.exp(-np.abs(a) / 1100.0) + 0.5
    tau = T0 * lane * (0.8 + 0.6 * smoothstep(-1, 1, cl))
    # a second, thinner, broken lane above the plane and thick ragged outer dust
    bl2 = b + 95 - 25 * np.sin(a / 190.0 + 1.0) + 28 * rag
    tau += 1.5 * np.exp(-0.5 * (bl2 / 17.0) ** 2) * smoothstep(-0.2, 1.1, rag2) * np.exp(-np.abs(a) / 900.0)
    # dark filaments / snakes leaning away from the plane (Pipe-Nebula style): contour threads of large-scale noise, gated
    sn = fn((H, W), 2.5, 4, fmin=1 / 380, fmax=1 / 7, aniso=(2.4, 1.0), rot=TH)
    snk = thread(sn, 0.33) * smoothstep(-0.4, 1.0, fn((H, W), 2.8, 5, fmin=1 / 500, fmax=1 / 80)) * np.exp(-0.5 * (np.abs(b + 20) / 210.0) ** 2) * np.exp(-np.abs(a) / 750.0)
    tau += 1.45 * snk
    # extended dark clouds
    cloud = smoothstep(0.35, 1.5, fn((H, W), 3.0, 6, fmin=1 / 600, fmax=1 / 14, aniso=(1.0, 1.6), rot=TH)) * np.exp(-0.5 * (np.abs(b - 30) / 190.0) ** 2) * np.exp(-np.abs(a) / 1000.0)
    tau += 1.1 * cloud
    # fine fibrous texture everywhere near the plane
    fib = thread(fn((H, W), 2.4, 7, fmin=1 / 90, fmax=1 / 3, aniso=(1.0, 3.2), rot=TH), 0.30) * np.exp(-0.5 * (bl / (sig * 2.4)) ** 2) * 0.45
    tau += fib
    tau = blur(tau.astype(F32), 1.0)
    # dust is thin well off the plane at the lower edge
    tau *= (1 - 0.8 * smoothstep(0.62, 0.86, Y / H))
    np.save(os.path.join(WORK, "s100_tau.npy"), tau)

    # ------------------------------------------------------------------ stellar density (before extinction)
    rb = ((np.abs(a) / 250.0) ** 2.4 + (np.abs(b + 6) / 128.0) ** 2.4) ** (1 / 2.4)
    bulge = np.exp(-8.5 * (rb ** 0.40 - 1.0)) * 0.50
    nuc = 2.0 * np.exp(-np.sqrt(a * a + b * b) / 7.0) + 0.6 * np.exp(-np.sqrt(a * a + b * b) / 30.0)
    disc = np.exp(-np.abs(a) / 1050.0) * (np.exp(-np.abs(b + 4 * np.sin(a / 300.0)) / 52.0) * 0.85 + 0.2 * np.exp(-np.abs(b) / 170.0))
    disc = disc * (0.6 + 0.4 * smoothstep(-1.5, 1.2, fn((H, W), 2.6, 8, fmin=1 / 500, fmax=1 / 12)))
    halo = 0.035 * np.exp(-np.sqrt((a / 700.0) ** 2 + (b / 520.0) ** 2))
    env = 1 - 0.55 * smoothstep(0.58, 0.95, Y / H)
    old_d = (bulge + nuc * 0.25 + 0.35 * disc + halo) * env
    yng_d = (0.9 * disc + 0.25 * bulge * 0.2) * env

    ext = lambda c: np.exp(-tau * c)
    lin = np.zeros((H, W, 3), F32)

    # unresolved glow
    glow_old = blur(old_d.astype(F32), 2.4) * 0.5 + blur(old_d.astype(F32), 9.0) * 0.5
    glow_yng = blur(yng_d.astype(F32), 2.4) * 0.5 + blur(yng_d.astype(F32), 9.0) * 0.5
    col_old = np.array([1.0, 0.70, 0.36], F32)
    col_yng = np.array([0.72, 0.82, 1.0], F32)
    ext_rgb = np.stack([ext(0.75), ext(1.1), ext(1.6)], -1)
    lin += (glow_old * 0.030)[..., None] * col_old * ext_rgb
    lin += (glow_yng * 0.022)[..., None] * col_yng * ext_rgb

    # ------------------------------------------------------------------ resolved stars with per-star extinction
    def stars_resolved(dens, n, total, color, kind, alpha, dyn, tint, seed, frontfrac=0.75):
        r_ = np.random.default_rng(seed)
        xs, ys = sample_cdf(np.maximum(dens, 0), n, r_)
        tx = ndi.map_coordinates(tau, [ys, xs], order=1, mode="nearest")
        f = np.where(r_.random(n) < frontfrac, 1.0, r_.random(n))           # most stars sit behind the lane, some in front
        fl = powerlaw_flux(n, r_, alpha, 1.0, dyn)
        fl = fl * (total / fl.sum())
        cols = kelvin(star_temps(n, r_, kind))
        cols = (1 - tint) * np.asarray(color, F32)[None, :] + tint * cols
        red = np.exp(-(tx * f)[:, None] * np.array([0.75, 1.1, 1.6], F32)[None, :])
        img = np.zeros((H, W, 3), F32)
        splat(img, xs, ys, cols * red * fl[:, None])
        return blur(img, 0.78)

    lin += stars_resolved(old_d, 1300000, float(old_d.sum()) * 0.075, col_old, "old", 1.18, 220.0, 0.45, 11)
    lin += stars_resolved(yng_d, 700000, float(yng_d.sum()) * 0.050, col_yng, "young", 1.2, 160.0, 0.55, 12)
    # extremely faint far-field MW stars everywhere (including the lower third), thin out away from the plane
    dens_far = (0.05 + 0.95 * np.exp(-np.abs(b) / 420.0) * (1 - 0.5 * smoothstep(0.62, 1.0, Y / H))) * lognoise(51, 0.9, 1 / 500, 1 / 14)
    lin += stars_resolved(dens_far, 260000, 0.9, (1.0, 0.9, 0.8), "field", 1.3, 80.0, 0.7, 13, frontfrac=0.5)

    # ------------------------------------------------------------------ emission nebulae along the plane
    def nebula(cx, cy, s, seed, col_ha, col_blue=None, amp=1.0, stretch=1.0, rot=0.0, blue_off=(0, 0)):
        rg = np.random.default_rng(seed)
        dx, dy = X - cx, Y - cy
        c_, s_ = np.cos(rot), np.sin(rot)
        u = (dx * c_ + dy * s_) / stretch
        v = -dx * s_ + dy * c_
        env_ = np.exp(-0.5 * (u * u + v * v) / (s * s))
        n1 = fn((H, W), 2.5, seed, fmin=1 / (s * 3.0), fmax=1 / 3.0)
        n2 = fn((H, W), 2.2, seed + 1, fmin=1 / (s * 1.2), fmax=1 / 2.5, aniso=(1.0, 2.0), rot=rot)
        d_ = env_ * (0.25 + 0.75 * smoothstep(-0.7, 1.4, n1)) * (0.5 + 1.3 * thread(n2, 0.45) + 0.4 * smoothstep(0.0, 1.5, n2))
        d_ = blur(d_.astype(F32), 0.9) * amp
        out = d_[..., None] * np.array(col_ha, F32)
        if col_blue is not None:
            bu = np.exp(-0.5 * (((X - cx - blue_off[0]) ** 2 + (Y - cy - blue_off[1]) ** 2) / ((s * 1.15) ** 2)))
            bd = bu * (0.3 + 0.7 * smoothstep(-0.5, 1.5, fn((H, W), 2.4, seed + 5, fmin=1 / (s * 2.0), fmax=1 / 4.0))) * (1 - 0.6 * smoothstep(0.1, 0.9, d_ / max(d_.max(), 1e-6)))
            out += (blur(bd.astype(F32), 2.0) * amp * 0.65)[..., None] * np.array(col_blue, F32)
        return out

    neb = np.zeros((H, W, 3), F32)
    # (centre on the sky, size, seed, ...): complexes strung along the plane, off-centre in b
    def on_plane(a0, b0):
        return CX + SC * (a0 * CT - b0 * ST), CY + SC * (a0 * ST + b0 * CT)
    x_, y_ = on_plane(-520, -55)
    neb += nebula(x_, y_, 70 * SC, 21, (1.0, 0.20, 0.34), (0.35, 0.50, 1.0), amp=0.16, stretch=1.2, rot=TH, blue_off=(35, -30))
    x_, y_ = on_plane(-300, 70)
    neb += nebula(x_, y_, 48 * SC, 22, (1.0, 0.28, 0.40), None, amp=0.13, stretch=1.0, rot=TH)
    x_, y_ = on_plane(345, -70)
    neb += nebula(x_, y_, 82 * SC, 23, (1.0, 0.22, 0.42), (0.40, 0.55, 1.0), amp=0.18, stretch=0.9, rot=TH, blue_off=(-30, 38))
    x_, y_ = on_plane(560, 60)
    neb += nebula(x_, y_, 60 * SC, 24, (0.95, 0.24, 0.50), (0.45, 0.52, 1.0), amp=0.13, stretch=1.1, rot=TH, blue_off=(18, -25))
    x_, y_ = on_plane(-740, 40)
    neb += nebula(x_, y_, 56 * SC, 25, (0.85, 0.22, 0.60), None, amp=0.10, stretch=1.0, rot=TH)
    x_, y_ = on_plane(-110, -165)
    neb += nebula(x_, y_, 50 * SC, 26, (0.78, 0.30, 0.85), (0.5, 0.4, 1.0), amp=0.07, stretch=1.0, rot=TH, blue_off=(0, 20))
    x_, y_ = on_plane(150, 130)
    neb += nebula(x_, y_, 44 * SC, 27, (1.0, 0.30, 0.45), None, amp=0.10, stretch=1.0, rot=TH)
    # diffuse Halpha cirrus along the plane, violet-pink, broken by dust
    cir = thread(fn((H, W), 2.5, 31, fmin=1 / 300, fmax=1 / 6, aniso=(1.0, 2.4), rot=TH), 0.55) * np.exp(-0.5 * (np.abs(b - 10) / 150.0) ** 2) * np.exp(-np.abs(a) / 900.0)
    cir *= 0.5 + 0.8 * smoothstep(-0.5, 1.2, fn((H, W), 2.8, 32, fmin=1 / 400, fmax=1 / 40))
    neb += (cir * 0.030)[..., None] * np.array([0.95, 0.28, 0.55], F32)
    # violet haze in the wider bulge region
    vh = np.exp(-0.5 * ((a / 420.0) ** 2 + (b / 240.0) ** 2)) * lognoise(33, 0.6, 1 / 400, 1 / 20)
    neb += (vh * 0.010)[..., None] * np.array([0.60, 0.22, 0.95], F32)
    neb *= np.stack([ext(0.45), ext(0.80), ext(1.1)], -1) ** 0.6 * (1 - 0.0)
    lin += neb * env[..., None]

    # soft luminance compression of the stellar light so the bulge keeps a gradient instead of a white plateau
    Lc = luma(lin)
    lin = lin / (1 + 1.6 * blur(Lc, 3.0))[..., None] * (1 + 0.0)
    lin *= 1.6

    # ------------------------------------------------------------------ nuclear region: radio arc, bubbles, flare, ring, jet
    Rn = np.sqrt(ar * ar + br * br)
    # radio-arc style non-thermal filaments: nearly straight, parallel, perpendicular to the plane, slightly bowed
    for k in range(9):
        off = 40 + 14 * k + rng.uniform(-3, 3)
        bow = rng.uniform(-0.0006, 0.0006)
        rel = (ar - off - bow * br * br) / (1.4 + 0.3 * rng.random())
        fil_ = np.exp(-0.5 * rel * rel) * np.exp(-0.5 * (br / (150 + 40 * rng.random())) ** 2) * (0.5 + 0.5 * rng.random()) * (1 - np.exp(-np.abs(br) / 12.0))
        lin += (fil_ * 0.030)[..., None] * np.array([0.55, 0.62, 1.0], F32)
    # the two giant faint bubbles above and below the centre (rim-brightened), violet-blue
    for sgn in (-1, 1):
        cb = (br + sgn * 215) / 210.0
        ca_ = ar / 150.0
        rr_ = np.sqrt(cb * cb + ca_ * ca_)
        rim = np.exp(-0.5 * ((rr_ - 1.0) / 0.07) ** 2) * smoothstep(-0.2, 0.9, fn((H, W), 2.5, 41 + sgn, fmin=1 / 200, fmax=1 / 6))
        lin += (rim * 0.016)[..., None] * np.array([0.60, 0.32, 1.0], F32) * (1 - 0.45 * (sgn > 0))
        lin += (np.exp(-0.5 * (rr_ / 0.8) ** 2) * 0.004)[..., None] * np.array([0.50, 0.30, 0.95], F32)
    # radial thin filaments radiating from the nucleus
    ang = np.arctan2(br, ar)
    fil_ang = np.zeros_like(Rn)
    for k in range(22):
        a0 = rng.uniform(-np.pi, np.pi)
        wdt = rng.uniform(0.006, 0.016)
        ln = rng.uniform(70, 230)
        d_ = np.abs(((ang - a0 + np.pi) % (2 * np.pi)) - np.pi)
        fil_ang += np.exp(-0.5 * (d_ / wdt) ** 2) * np.exp(-Rn / ln) * smoothstep(8, 30, Rn) * rng.uniform(0.4, 1.0)
    lin += (fil_ang * 0.045)[..., None] * np.array([1.0, 0.78, 0.55], F32) * ext_rgb ** 0.3
    # circumnuclear dust cocoon: dims the plateau right around the nucleus so the ring has something to stand against
    cocoon = 0.45 * np.exp(-0.5 * (Rn / 30.0) ** 2) * (0.7 + 0.3 * fn((H, W), 2.4, 61, fmin=1 / 60, fmax=1 / 4))
    lin *= (1 - np.clip(cocoon, 0, 0.85))[..., None]
    # nucleus flare: steep core + halo, then PSF spikes
    flare = 2.2 * np.exp(-0.5 * (Rn / 4.0) ** 2) + 1.3 / (1 + (Rn / 9.0) ** 2) + 0.55 / (1 + (Rn / 30.0) ** 1.6) + 0.04 / (1 + (Rn / 120.0) ** 1.4)
    lin += (flare * 0.62)[..., None] * np.array([1.0, 0.80, 0.50], F32)
    # the ring: radius ~8 px, brighter on one side, dark shadow inside
    rel = Rn - 7.5
    ring = np.exp(-0.5 * (rel / 2.4) ** 2) * (0.25 + 0.75 * np.maximum(0, np.cos(ang + 0.55)) ** 2)
    lin += (ring * 3.2)[..., None] * np.array([1.0, 0.70, 0.35], F32)
    galib._spikes(lin, CX, CY, np.array([1.0, 0.85, 0.6], F32), 9.0, 300, TH + 0.3, 1.5)
    galib._spikes(lin, CX, CY, np.array([1.0, 0.85, 0.6], F32), 3.0, 130, TH + 0.3 + np.pi / 4, 1.2)
    shadow = np.exp(-0.5 * (Rn / 6.0) ** 3)
    lin *= (1 - 0.70 * shadow)[..., None]
    # jet: thin one-sided streak from the nucleus perpendicular-ish to the plane, knotty and fading
    jang = TH - np.pi / 2 + 0.28
    jx, jy = np.cos(jang), np.sin(jang)
    ja = (X - CX) * jx + (Y - CY) * jy
    jb = -(X - CX) * jy + (Y - CY) * jx
    kn = 0.45 + 0.55 * np.maximum(0, np.sin(ja / 13.0 + 1.0)) ** 2 * (0.6 + 0.4 * np.sin(ja / 31.0))
    jet = np.exp(-0.5 * (jb / (1.1 + ja * 0.004)) ** 2) * (ja > 12) * np.exp(-ja / 60.0) * kn
    lin += (jet * 0.22)[..., None] * np.array([0.65, 0.78, 1.0], F32)
    lin += (np.exp(-0.5 * (jb / (7 + 0.05 * ja)) ** 2) * (ja > 12) * np.exp(-ja / 100.0) * 0.004)[..., None] * np.array([0.6, 0.7, 1.0], F32)

    # ------------------------------------------------------------------ foreground bright stars (none behind the dust)
    lin += field_stars(10002, n=7000, fmin=0.010, alpha=1.35, fmax=6.0, spike_ang=TH + 0.3, n_spike=6, zone=(0.05, 0.95, 0.05, 0.7), spike_flux=2.4)
    lin += field_stars(10003, n=260, fmin=0.14, alpha=0.9, fmax=2.6, n_spike=0)
    lin += bg_galaxies(100, n=10, ymax=0.97, amp_scale=0.8)
    lin += sky_base(100, tint=(0.0020, 0.0022, 0.0042), haze=0.006)
    return grade_save(lin, sid, exposure=1.0, bloom_amt=0.14, bloom_thr=0.9, sat=1.15, vig=0.2)


if __name__ == "__main__":
    render()
