"""s001 Horsehead Nebula: B33 against IC 434, NGC 2023 reflection nebula at lower left."""
import numpy as np
from scipy import ndimage as ndi
from base import *
import base
from nebulib import *
from hh_shape import cloud_field

P = dict(seed=3, edge_y=0.515, tau_body=7.0)


def build_dust(seed, p=P):
    H, W = HH, WH
    sd0 = cloud_field(H, W, seed, edge_y=p["edge_y"])
    sde = edge_sdf(sd0, seed, big=7.0, mid=4.5, fine=1.5, warp_amp=9)
    nx, ny = normal_of(sde, 3.0)
    return sd0, sde, nx, ny


def gas_field(seed, sd0, nx, ny):
    """IC 434 intensity G (0..~1.4): big soft lumps, glow hugging the cloud, fanning streamers + other-angle filaments."""
    H, W = HH, WH
    yy = (np.arange(H, dtype=F32)[:, None] / H) * np.ones((1, W), F32)
    dcl = ndi.gaussian_filter(np.maximum(sd0, 0), 18)
    near = np.exp(-dcl / (0.085 * H))
    yfall = np.exp(-np.maximum(0.515 - yy, 0) / 0.21)
    near2 = np.exp(-dcl / (0.045 * H))
    g0 = 0.018 + 0.075 * yfall + 0.22 * near + 0.62 * near2
    big = multi((H, W), seed + 100, [(3.0, 1 / 1400, 1 / 160, 0.8), (2.6, 1 / 380, 1 / 50, 0.5)])
    big = warp_by(big, seed + 101, 18, fmin=1 / 600, fmax=1 / 150)
    sA = fan_streaks(H, W, seed + 102, k=0.28, cx=W * 0.55, cy=-0.25 * H, along=8.0, fmin=1 / 420, fmax=1 / 16, beta=1.8)
    sB = fan_streaks(H, W, seed + 103, k=0.0, along=4.5, fmin=1 / 300, fmax=1 / 14, beta=2.0, rot=0.80)
    sC = fan_streaks(H, W, seed + 104, k=0.0, along=3.5, fmin=1 / 260, fmax=1 / 14, beta=2.0, rot=-0.55)
    fine = fnoise((H, W), 1.3, seed + 105, fmin=1 / 18, fmax=0.5, aniso=(2.0, 1.0))
    # streamers are most visible near the bright part of the glow
    vis = 0.35 + 0.65 * np.clip(g0 / 0.9, 0, 1)
    fine2 = fnoise((H, W), 1.5, seed + 108, fmin=1 / 90, fmax=0.10, aniso=(2.6, 1.0), rot=0.25)
    fine3 = fnoise((H, W), 1.6, seed + 109, fmin=1 / 60, fmax=0.10, aniso=(2.2, 1.0), rot=-0.7)
    logf = 0.40 * big + vis * (0.075 * sA + 0.04 * sB + 0.035 * sC) + 0.02 * fine + vis * (0.055 * fine2 + 0.045 * fine3)
    G = g0 * np.exp(logf)
    # a few dark absorbing lanes in the curtain (foreground dust threads), several angles
    lane = fnoise((H, W), 2.0, seed + 106, fmin=1 / 500, fmax=1 / 10, aniso=(5.0, 1.0), rot=0.35)
    lane2 = fnoise((H, W), 2.2, seed + 107, fmin=1 / 380, fmax=1 / 12, aniso=(4.0, 1.0), rot=-0.9)
    tau_l = 0.12 * smoothstep(1.6, 2.8, lane) + 0.08 * smoothstep(1.7, 2.8, lane2)
    G = G * np.exp(-tau_l)
    G = 0.92 * np.tanh(G / 0.92)          # the ionisation front never exceeds a hot salmon-red; keeps hue instead of pastel
    return G.astype(F32), g0


def dust_layers(seed, sde, nx, ny, G):
    """returns transmission T, dust scattered light (3,H,W), rim emission (3,H,W)"""
    H, W = HH, WH
    soft = fnoise((H, W), 2.4, seed + 120, fmin=1 / 200, fmax=1 / 14)
    w = 4.0 + 34.0 * smoothstep(0.1, 1.9, soft)                     # crisp here, feathery there
    body = 1 - smoothstep(-w, w, sde)
    dens = np.clip(1 + 0.30 * multi((H, W), seed + 121, [(2.4, 1 / 260, 1 / 20, 1.0)]), 0.3, 2.0)
    tau = 9.0 * body * np.maximum(dens, 0.85)
    # evaporating wisps off the top of the head and the cloud edge: anisotropic, fading with distance
    wn = fnoise((H, W), 1.9, seed + 122, fmin=1 / 300, fmax=1 / 5, aniso=(4.0, 1.0), rot=0.30)
    wn2 = fnoise((H, W), 2.1, seed + 123, fmin=1 / 120, fmax=1 / 5, aniso=(2.5, 1.0), rot=-0.4)
    out = np.maximum(sde, 0)
    up = smoothstep(-0.2, 0.5, -ny)
    wm = np.exp(-out / 60.0) * smoothstep(0.15, 1.7, 0.7 * wn + 0.5 * wn2) * (0.25 + 0.75 * up)
    tau_w = 1.5 * wm
    T = np.exp(-(tau + tau_w)).astype(F32)
    alpha = 1 - T
    # --- scattered light inside / on the dust: lit from the glow, strongest near the lit edge
    depth = np.maximum(-sde, 0)
    mott = np.exp(0.55 * multi((H, W), seed + 125, [(2.8, 1 / 500, 1 / 36, 1.0)]))
    lit = lit_factor(nx, ny, (-0.25, -1.0), 0.30, 0.8)
    # thin translucent skin near the lit edge + faint deep umber body; NO concentric shells (they read as rock strata)
    amb = (0.050 * np.exp(-depth / 30.0) * lit + 0.012 * np.exp(-depth / 170.0) + 0.0035) * mott
    amb = amb * (0.5 + 0.5 * np.clip(blur(G, 40) / 0.6, 0, 1.6))
    rn = multi((H, W), seed + 127, [(3.0, 1 / 800, 1 / 60, 1.0)])
    hz = np.clip(0.55 + 0.5 * rn, 0, 1.6) ** 2.2
    amb = amb + 0.018 * hz * (0.35 + 0.65 * np.exp(-depth / 420.0)) * body
    lanes = fnoise((H, W), 2.0, seed + 129, fmin=1 / 900, fmax=1 / 70, aniso=(2.2, 1.0), rot=0.5)
    lanes2 = fnoise((H, W), 2.2, seed + 130, fmin=1 / 700, fmax=1 / 60, aniso=(1.8, 1.0), rot=-0.4)
    ridg = np.clip(1 - np.abs(0.7 * lanes + 0.5 * lanes2) / 1.6, 0, 1) ** 2.5
    low = smoothstep(0.52, 0.80, np.arange(H, dtype=F32)[:, None] / H)
    amb = amb + body * (0.016 * ridg * (0.4 + 0.6 * np.exp(-depth / 500.0)) * (1 - 0.6 * low) + 0.012 * np.exp(-depth / 140.0))
    scat = glow_ramp(np.clip(amb * 4.0, 0, 1.2), "dust") * np.array([1.0, 0.55, 0.45], F32)[:, None, None] * (amb * (alpha * 0.9 + 0.1 * body))[None]
    # --- rim: broken into segments, red-orange, not a constant gold stroke
    R = rim_light(sde, seed, nx, ny, width=3.4, reach=24, light=(-0.25, -1.0), floor=0.22)
    seg = fnoise((H, W), 2.6, seed + 128, fmin=1 / 260, fmax=1 / 30)
    R = R * np.clip(0.15 + 1.0 * smoothstep(-0.9, 0.9, seg), 0, 1.0)
    Gb = blur(G, 3)
    Ri = (2.0 + 6.0 * Gb) * R
    rim = ramp(np.clip(0.25 + 0.9 * R, 0, 1.4), [(0.0, (1.0, 0.10, 0.05)), (0.5, (1.0, 0.30, 0.15)), (0.9, (1.0, 0.55, 0.36)), (1.4, (1.0, 0.82, 0.66))]) * Ri[None]
    return T, scat.astype(F32), rim.astype(F32)


def ngc2023(seed, T, p=(0.185, 0.655)):
    """blue reflection nebula around a hot blue star: roundish glow with radial filaments, dark lanes, ragged rim.
    returns emission (3,H,W) and star position"""
    H, W = HH, WH
    cx, cy = p[0] * W, p[1] * H
    yy, xx = np.mgrid[0:H, 0:W].astype(F32)
    dx, dy = xx - cx, yy - cy
    r = np.hypot(dx, dy)
    th = np.arctan2(dy, dx)
    n = multi((H, W), seed + 140, [(2.8, 1 / 700, 1 / 120, 1.0), (2.4, 1 / 200, 1 / 40, 0.35)])
    rr = r * np.exp(-0.28 * n)
    # polar noise, features elongated along r: radial filaments that fan out of the star
    PR, PT = 1000, 1024
    pn = fnoise((PR, PT), 2.2, seed + 141, fmin=1 / 700, fmax=1 / 24, aniso=(2.6, 1.0))
    pn2 = fnoise((PR, PT), 2.4, seed + 142, fmin=1 / 500, fmax=1 / 30, aniso=(1.6, 1.0))
    ri = np.clip(r, 0, PR - 1.001)
    ti = (th / (2 * np.pi) % 1.0) * PT
    fil = ndi.map_coordinates(pn, [ri, ti], order=1, mode="wrap")
    fil2 = ndi.map_coordinates(pn2, [ri, ti], order=1, mode="wrap")
    core = 1.0 / (1 + (rr / 30.0) ** 2) ** 1.15
    shell = np.exp(-(rr / 150.0) ** 1.4)
    far = np.exp(-(rr / 420.0) ** 1.2)
    tex = fnoise((H, W), 2.4, seed + 143, fmin=1 / 260, fmax=1 / 18)
    fm = np.exp(0.20 * fil * smoothstep(40, 160, r) + 0.20 * fil2)
    I = (core * 0.85 + shell * 0.36 * fm + far * 0.06 * fm) * np.exp(0.18 * tex)
    lane = fnoise((H, W), 2.2, seed + 144, fmin=1 / 360, fmax=1 / 24, aniso=(2.2, 1.0), rot=0.7)
    I = I * (1 - 0.55 * smoothstep(0.5, 1.9, lane) * smoothstep(45, 150, r))
    I = I * smoothstep(-0.30, 0.65, 0.95 - rr / 360.0 + 0.16 * tex + 0.10 * fil)
    I = I * smoothstep(0.50, 0.58, yy / H)
    I = ndi.gaussian_filter(I, 5.0)
    t = np.clip(I * 1.25, 0, 1.4)
    E = ramp(t, [(0.0, (0.04, 0.08, 0.30)), (0.30, (0.12, 0.30, 0.90)), (0.7, (0.36, 0.58, 1.0)), (1.1, (0.78, 0.88, 1.0)), (1.4, (1.0, 1.0, 1.0))]) * (I * 0.32)[None]
    return E.astype(F32), (cx, cy)


def render(sid="s001", seed=3, quiet=False, grain_sigma=0.005):
    T0 = Timer()
    H, W = HH, WH
    sd0, sde, nx, ny = build_dust(seed)
    T0.lap("dust sdf")
    G, g0 = gas_field(seed, sd0, nx, ny)
    T0.lap("gas")
    T, scat, rim = dust_layers(seed, sde, nx, ny, G)
    T0.lap("dust layers")
    gas = glow_ramp(np.clip(G / 1.0, 0, 1.5), "ha2") * G[None] * 0.95
    refl, (sx0, sy0) = ngc2023(seed, T)
    img = gas * T[None] + scat + rim + refl * (1 - T)[None] * 1.0 + refl * T[None] * 0.15
    T0.lap("compose")
    # ---- stars
    rng = np.random.default_rng(seed + 200)
    n0 = 34000
    x = rng.random(n0) * W
    y = rng.random(n0) * H
    keep = rng.random(n0) < (1.0 - 0.45 * smoothstep(0.50, 0.62, y / H))
    x, y = x[keep].astype(F32), y[keep].astype(F32)
    n = len(x)
    u = rng.random(n)
    fmin, fmax, slope = 0.032, 8.0, 1.5
    flux = (fmin * (1 - u * (1 - (fmin / fmax) ** slope)) ** (-1.0 / slope)).astype(F32)
    col = star_colors(n, rng)
    depth = rng.random(n)
    xi = np.clip(x.astype(int), 0, W - 1)
    yi = np.clip(y.astype(int), 0, H - 1)
    Tl = T[yi, xi]
    att = np.where(depth < 0.10, 1.0, np.where(depth < 0.65, Tl ** 0.6, Tl))
    flux = (flux * att).astype(F32)
    # explicit bright stars
    bx = np.array([0.125, 0.83, 0.37, 0.70, 0.95, 0.06, 0.61, sx0 / W], F32) * W
    by = np.array([0.058, 0.115, 0.205, 0.095, 0.30, 0.34, 0.405, sy0 / H], F32) * H
    bf = np.array([13.0, 7.5, 3.8, 4.4, 3.0, 3.4, 2.6, 48.0], F32)
    bc = star_colors(len(bx), np.random.default_rng(seed + 201))
    bc[0] = (0.78, 0.86, 1.0)
    bc[-1] = (0.85, 0.92, 1.0)
    x = np.concatenate([x, bx])
    y = np.concatenate([y, by])
    flux = np.concatenate([flux, bf])
    col = np.concatenate([col, bc])
    stars = draw_stars(H, W, x, y, flux, col, psf=1.25, halo_thr=0.5, spike_thr=9.0, spike_len=0.7, gain=0.95)
    T0.lap("stars")
    lin = img + stars
    lin = base.bloom(lin, strength=0.07, sigmas=(5, 16, 50), weights=(0.45, 0.3, 0.25))
    T0.lap("bloom")
    enc = finish(lin, sid, target=0.122, sat=1.0, desat=0.0, cap=(0.43, 0.66, 0.50), grain_sigma=grain_sigma, quiet=quiet)
    T0.lap("finish")
    return enc


if __name__ == "__main__":
    render()
