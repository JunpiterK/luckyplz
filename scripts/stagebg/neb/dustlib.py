"""dustlib - smoky dark-dust generators shared by the emission-nebula family (numpy only).

Why not a height-field relief: shading a noise height map reads as rock. Here dust is a *density* field.
  smoke()          soft-edged density from a clean signed-distance field: variable feather, wisps, mottling
  light_scatter()  single scattering of light that enters from above (tilted): every density bump is lit on its
                   top side and shadows what is below it -> smoky self-shadowed relief, never crater-like
  capsule_sd()     signed distance of a tapered swept capsule (pillar, finger, jet)
  starfield()      power-law star list -> hi-res star layer with dust attenuation, clustering, a few bright stars
Everything is hi-res (2400x1200) linear light; sd arrays are in px, negative inside.
"""
import numpy as np
from scipy import ndimage as ndi
from base import *   # noqa
import base
from nebulib import (multi, warp_by, edge_sdf, normal_of, lit_factor, rim_light, draw_stars, HH, WH)


# ------------------------------------------------------------------------------------------ shapes
def capsule_sd(H, W, pts, radii, chunk=None):
    """signed distance to a swept tapered capsule. pts: [(x,y)...] px polyline, radii: per-point px radius."""
    best = np.full((H, W), 4000.0, F32)
    M = 260
    for (ax, ay), (bx, by), ra, rb in zip(pts[:-1], pts[1:], radii[:-1], radii[1:]):
        x0, x1 = int(max(0, min(ax, bx) - max(ra, rb) - M)), int(min(W, max(ax, bx) + max(ra, rb) + M))
        y0, y1 = int(max(0, min(ay, by) - max(ra, rb) - M)), int(min(H, max(ay, by) + max(ra, rb) + M))
        if x1 <= x0 or y1 <= y0:
            continue
        yy, xx = np.mgrid[y0:y1, x0:x1].astype(F32)
        bax, bay = bx - ax, by - ay
        L2 = bax * bax + bay * bay + 1e-9
        t = np.clip(((xx - ax) * bax + (yy - ay) * bay) / L2, 0, 1)
        d = np.hypot(xx - (ax + t * bax), yy - (ay + t * bay)) - (ra + t * (rb - ra))
        best[y0:y1, x0:x1] = np.minimum(best[y0:y1, x0:x1], d.astype(F32))
    return best


def bezier(p0, p1, p2, n=24):
    t = np.linspace(0, 1, n)[:, None]
    P = (1 - t) ** 2 * np.array(p0) + 2 * (1 - t) * t * np.array(p1) + t ** 2 * np.array(p2)
    return [tuple(q) for q in P]


def pillar_sd(H, W, base, ctrl, top, r_base, r_top, fingers=(), shape=1.5, n=28):
    """one dust pillar: bezier centreline base->top (px), radius tapers r_base..r_top, optional fingers.
    fingers: [(angle_rad from straight-up, length_px, radius_px)] attached at the top; returns sd (H,W)."""
    pts = bezier(base, ctrl, top, n)
    t = np.linspace(0, 1, n)
    rad = r_top + (r_base - r_top) * (1 - t) ** shape
    sd = capsule_sd(H, W, pts, rad)
    for (ang, ln, rr) in fingers:
        dx, dy = np.sin(ang), -np.cos(ang)
        a = (top[0] - dx * rr, top[1] - dy * rr)
        b = (top[0] + dx * ln, top[1] + dy * ln)
        sd = smin(sd, capsule_sd(H, W, [a, b], [rr * 1.15, rr * 0.62]), 14.0)
    return sd


def blob_sd(H, W, cx, cy, r):
    yy, xx = np.mgrid[0:H, 0:W].astype(F32)
    return (np.hypot(xx - cx, yy - cy) - r).astype(F32)


# ------------------------------------------------------------------------------------------ dust
def smoke(sd0, seed, tau=9.0, feather=(4.0, 34.0), edge=(7.0, 4.5, 1.5), warp_amp=9.0, wisp_tau=1.5, wisp_reach=60.0,
          wisp_dir=(0.0, -1.0), dens_amp=0.30, dens_scales=(1 / 260, 1 / 20), wisp_aniso=4.0):
    """returns dict(T, rho, sde, nx, ny, body, depth, wisp).
    rho = unit-ish density used for lighting; T = exp(-tau-ish) transmittance toward the viewer."""
    H, W = sd0.shape
    sde = edge_sdf(sd0, seed, big=edge[0], mid=edge[1], fine=edge[2], warp_amp=warp_amp)
    nx, ny = normal_of(sde, 3.0)
    soft = fnoise((H, W), 2.4, seed + 120, fmin=1 / 200, fmax=1 / 14)
    w = feather[0] + (feather[1] - feather[0]) * smoothstep(0.1, 1.9, soft)     # crisp here, feathery there
    body = 1 - smoothstep(-w, w, sde)
    dens = np.clip(1 + dens_amp * multi((H, W), seed + 121, [(2.4, dens_scales[0], dens_scales[1], 1.0)]), 0.3, 2.0)
    rho = body * np.maximum(dens, 0.85)
    rot = np.arctan2(wisp_dir[0], -wisp_dir[1])
    wn = fnoise((H, W), 1.9, seed + 122, fmin=1 / 300, fmax=1 / 5, aniso=(wisp_aniso, 1.0), rot=rot + 0.30)
    wn2 = fnoise((H, W), 2.1, seed + 123, fmin=1 / 120, fmax=1 / 5, aniso=(2.5, 1.0), rot=rot - 0.4)
    out = np.maximum(sde, 0)
    up = smoothstep(-0.2, 0.5, -(nx * wisp_dir[0] + ny * wisp_dir[1]) * -1.0)
    wm = np.exp(-out / wisp_reach) * smoothstep(0.15, 1.7, 0.7 * wn + 0.5 * wn2) * (0.25 + 0.75 * up)
    T = np.exp(-(tau * rho + wisp_tau * wm)).astype(F32)
    return dict(T=T, rho=(rho + 0.35 * wm).astype(F32), sde=sde, nx=nx, ny=ny, body=body, depth=np.maximum(-sde, 0),
                wisp=wm.astype(F32))


def light_scatter(rho, shear=0.25, k=1 / 70.0, ambient=0.0):
    """single scattering of light travelling +y (tilted: x advances `shear` px per px of y).
    Each density element is lit by exp(-k * density accumulated above it along the ray)."""
    H, W0 = rho.shape
    P = int(abs(shear) * H) + 4
    rp = np.pad(rho, ((0, 0), (P, P)), mode="edge")
    W = W0 + 2 * P
    yy, xx = np.mgrid[0:H, 0:W].astype(F32)
    sh = ndi.map_coordinates(rp, [yy, xx + shear * yy], order=1, mode="nearest")
    cs = np.cumsum(sh, axis=0) * k
    inc = np.exp(-(cs - 0.5 * sh * k))
    sc = sh * inc
    out = ndi.map_coordinates(sc, [yy, xx - shear * yy], order=1, mode="nearest")[:, P:P + W0]
    return (out + ambient * rho).astype(F32)


def gated_rim(sde, nx, ny, seed, width=2.4, reach=18.0, light=(-0.25, -1.0), floor=0.15, seg_scale=(1 / 260, 1 / 30),
              seg_floor=0.15):
    """ionisation-front rim broken into segments by noise (never a constant stroke)"""
    H, W = sde.shape
    R = rim_light(sde, seed, nx, ny, width=width, reach=reach, light=light, floor=floor)
    seg = fnoise((H, W), 2.6, seed + 128, fmin=seg_scale[0], fmax=seg_scale[1])
    return (R * np.clip(seg_floor + smoothstep(-0.9, 0.9, seg), 0, 1.0)).astype(F32)


# ------------------------------------------------------------------------------------------ stars
def starfield(seed, T=None, n=34000, bright=(), H=HH, W=WH, slope=1.5, fmin=0.032, fmax=8.0, fg=0.10, density=None,
              psf=1.25, halo_thr=0.5, spike_thr=9.0, spike_len=0.7, gain=0.95, fade=None, cluster=None):
    """hi-res star layer (3,H,W) linear.
    T         optional transmittance; background stars are attenuated (a fraction `fg` are foreground, unattenuated)
    density   optional (H,W) acceptance map 0..1 (low-frequency galactic gradient / clustering)
    cluster   optional list of (cx,cy,sigma_px,count,flux_scale) compact clusters
    bright    explicit bright stars [(x_frac,y_frac,flux,(r,g,b) or None)]
    fade      optional (y0,y1,floor): thin the field toward the bottom"""
    rng = np.random.default_rng(seed + 200)
    x = rng.random(n) * W
    y = rng.random(n) * H
    keep = np.ones(n, bool)
    if density is not None:
        xi = np.clip(x.astype(int), 0, W - 1)
        yi = np.clip(y.astype(int), 0, H - 1)
        keep &= rng.random(n) < density[yi, xi]
    if fade is not None:
        keep &= rng.random(n) < (1.0 - (1 - fade[2]) * smoothstep(fade[0], fade[1], y / H))
    x, y = x[keep], y[keep]
    if cluster:
        cx_, cy_ = [x], [y]
        for (cx, cy, sg, cnt, _) in cluster:
            cx_.append(rng.normal(cx, sg, cnt))
            cy_.append(rng.normal(cy, sg * 1.2, cnt))
        x = np.concatenate(cx_)
        y = np.concatenate(cy_)
    x, y = x.astype(F32), y.astype(F32)
    nn = len(x)
    u = rng.random(nn)
    flux = (fmin * (1 - u * (1 - (fmin / fmax) ** slope)) ** (-1.0 / slope)).astype(F32)
    col = star_colors(nn, rng)
    if T is not None:
        xi = np.clip(x.astype(int), 0, W - 1)
        yi = np.clip(y.astype(int), 0, H - 1)
        Tl = T[yi, xi]
        d = rng.random(nn)
        att = np.where(d < fg, 1.0, np.where(d < 0.55, Tl ** 0.6, Tl))
        flux = (flux * att).astype(F32)
    if bright:
        bx = np.array([b[0] for b in bright], F32) * W
        by = np.array([b[1] for b in bright], F32) * H
        bf = np.array([b[2] for b in bright], F32)
        bc = star_colors(len(bright), np.random.default_rng(seed + 201))
        for i, b in enumerate(bright):
            if len(b) > 3 and b[3] is not None:
                bc[i] = b[3]
        x = np.concatenate([x, bx]); y = np.concatenate([y, by])
        flux = np.concatenate([flux, bf]); col = np.concatenate([col, bc])
    return draw_stars(H, W, x, y, flux, col, psf=psf, halo_thr=halo_thr, spike_thr=spike_thr, spike_len=spike_len, gain=gain)
