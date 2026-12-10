"""Shared pieces for the sky-family scenes: stars, caching, compositing a Blender foreground over a plate, finishing."""
import os
import numpy as np
from skylib import *
import blrun

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "out")


def cache_path(sid, name):
    return os.path.join(blrun.workdir(sid), name)


def cached(sid, name, redo, fn):
    """npz cache: fn() returns dict of arrays"""
    p = cache_path(sid, name + ".npz")
    if os.path.exists(p) and name not in redo and "all" not in redo:
        z = np.load(p)
        return {k: z[k] for k in z.files}
    d = fn()
    np.savez(p, **d)
    return d


# ---------------------------------------------------------------------------- stars
def sky_stars(cam, seed, n_faint=16000, slope=1.45, fmin=0.012, fmax=1.2, bright=None, horizon_fade=None,
              region=None, psf=1.0, spike_n=4):
    """Photographic star layer in camera pixels.  Power-law flux (many invisible, few bright), natural colours.
    bright: optional list of (xfrac, yfrac, flux) for hand-placed bright stars (they get a halo and, for the first
    few, diffraction spikes at one shared angle).  horizon_fade(y_px)->0..1 multiplies flux."""
    H, W = cam.H, cam.W
    s = W / 600.0
    x, y, fl, col = star_field(n_faint, H, W, seed, slope=slope, fmin=fmin, fmax=fmax, region=region)
    if horizon_fade is not None:
        fl = fl * horizon_fade(y)
    img = render_stars(H, W, x, y, fl.astype(F32), col, psf=psf, bright_thresh=0.35, spikes=False, scale=s)
    if bright:
        rng = np.random.default_rng(seed + 77)
        bx = np.array([b[0] for b in bright], F32) * W
        by = np.array([b[1] for b in bright], F32) * H
        bf = np.array([b[2] for b in bright], F32)
        bc = star_colors(len(bright), rng)
        k = min(spike_n, len(bright))
        img += render_stars(H, W, bx[:k], by[:k], bf[:k], bc[:k], psf=psf * 1.15, bright_thresh=0.0, spikes=True,
                            spike_len=0.25, scale=s)
        if len(bright) > k:
            img += render_stars(H, W, bx[k:], by[k:], bf[k:], bc[k:], psf=psf * 1.1, bright_thresh=0.0, spikes=False,
                                scale=s)
    return img


def horizon_glow(cam, color, height_frac=0.10, strength=0.02, elev0=0.0):
    """faint airglow: exponential brightening toward the horizon, in camera rows"""
    H, W = cam.H, cam.W
    rows = np.arange(H, dtype=F32)
    hr = cam.horizon_row
    d = np.maximum(hr - rows, 0) / (height_frac * H)
    g = np.exp(-d) * strength
    c = np.array(color, F32)[:, None, None]
    return (c * g[None, :, None] * np.ones((1, 1, W), F32)).astype(F32)


def sky_gradient(cam, zenith, horizon, power=1.6):
    """dark blue zenith -> slightly lighter horizon (linear colours)"""
    H, W = cam.H, cam.W
    a, fwd, up = cam.rays()
    elev = np.arctan2(up, fwd)               # radians above horizon-ish (per row)
    t = np.clip(elev / (np.pi / 2), 0, 1) ** (1 / power)
    zc = np.array(zenith, F32)[:, None]
    hc = np.array(horizon, F32)[:, None]
    row = hc * (1 - t)[None] + zc * t[None]
    return np.broadcast_to(row[:, :, None], (3, H, W)).astype(F32).copy()


# ---------------------------------------------------------------------------- compositing
def env_soft(plate_lin, cam, clamp=None, sigma=6.0):
    """blurred, star-free-ish copy of the plate for diffuse sky lighting"""
    c = plate_lin if clamp is None else np.minimum(plate_lin, clamp)
    return blur(c[:, ::2, ::2], sigma / 2.0).repeat(2, 1).repeat(2, 2)[:, :plate_lin.shape[1], :plate_lin.shape[2]]


def to_hwc(a):
    return np.ascontiguousarray(a.transpose(1, 2, 0))


def over(fg_rgba, plate_lin):
    """fg_rgba (H,W,4) premultiplied linear over plate (3,H,W) -> (3,H,W)"""
    a = fg_rgba[..., 3]
    fg = fg_rgba[..., :3].transpose(2, 0, 1)
    return fg + (1 - a)[None] * plate_lin


def aerial_haze(lin, rgba, depth, plate_lin, cam, length_m=22000.0, strength=0.9, tint=None, min_d=800.0,
                height_scale=None, sigma=40.0):
    """aerial perspective for the terrain/water: blend toward the local sky colour with distance."""
    d = np.where(depth > 1e8, 1e6, depth).astype(F32)
    T = np.exp(-np.maximum(d - min_d, 0) / length_m)
    sky = blur(plate_lin[:, ::2, ::2], sigma / 2.0).repeat(2, 1).repeat(2, 2)[:, :lin.shape[1], :lin.shape[2]]
    if tint is not None:
        sky = sky * np.array(tint, F32)[:, None, None]
    a = rgba[..., 3]
    k = (1 - T) * strength * a
    return lin * (1 - k)[None] + sky * k[None]


def vignette(enc_hwc_or_chw, strength=0.22):
    a = enc_hwc_or_chw
    C, H, W = a.shape
    y = (np.arange(H, dtype=F32) / H - 0.5) * 2
    x = (np.arange(W, dtype=F32) / W - 0.5) * 2
    r2 = (x[None, :] ** 2 * 0.8 + y[:, None] ** 2 * 0.45)
    return a * (1 - strength * np.clip(r2, 0, 1.2) ** 1.2)[None]


def finish(lin, sid, target=0.14, exposure=None, white_mix=0.28, sat=1.0, vig=0.18, grain_sigma=0.004,
           lift=0.0, low_cap=0.17, seed=3, tag=""):
    """linear hi-res (3,H,W) -> exposure -> tone -> Lanczos to 600x1200 -> vignette -> grain -> png master.
    returns (enc (3,1200,600), exposure)"""
    if exposure is None:
        exposure = auto_expose_hue(lin, target, white_mix=white_mix, sat=sat)
    enc = tone_hue(lin, exposure, white_mix=white_mix, sat=sat)
    if lift:
        enc = enc + lift * (1 - enc) ** 3          # gentle shadow lift (keeps blacks deep but not crushed)
    enc = downsample(enc.astype(F32), 1200, 600)
    enc = vignette(enc, vig)
    # grain weighted away from the darks (keeps webp small, blacks clean)
    rng = np.random.default_rng(seed)
    n = ndi.gaussian_filter(rng.standard_normal(enc.shape[1:]).astype(F32), 0.55) * 1.7
    l = luma(enc)
    w = np.clip(np.sqrt(np.clip(l, 0, 1)) * 1.4, 0.0, 1.0)
    enc = np.clip(enc + grain_sigma * (n * w)[None], 0, 1)
    return enc, exposure


def save_master(enc, sid):
    os.makedirs(OUT, exist_ok=True)
    p = os.path.join(OUT, sid + ".png")
    arr = (np.clip(enc, 0, 1).transpose(1, 2, 0) * 255 + 0.5).astype(np.uint8)
    Image.fromarray(arr, "RGB").save(p, optimize=True)
    return p


def ground_mist(lin, rgba, cam, row0_frac, width_frac, color, strength, seed=5, wl_x=0.35, wl_y=0.02, below=0.25):
    """thin ground mist hugging a row (e.g. the far shore): horizontal-streaky noise, only over geometry (alpha)."""
    H, W = cam.H, cam.W
    rows = np.arange(H, dtype=F32)[:, None]
    r0 = row0_frac * H
    d = (rows - r0) / (width_frac * H)
    prof = np.exp(-np.where(d < 0, d * d, (d * below) ** 2))
    nz = fnoise((H, W), 2.2, seed, fmin=1.0 / (wl_x * W), fmax=1.0 / (wl_y * H * 0.5), aniso=(5.0, 1.0))
    nz = np.clip(0.55 + 0.35 * nz, 0.0, 1.4)
    m = np.clip(strength * prof * nz, 0, 0.95) * np.clip(rgba[..., 3], 0, 1)
    c = np.array(color, F32)[:, None, None]
    return lin * (1 - m)[None] + c * m[None]
