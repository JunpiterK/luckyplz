"""nebulib - reusable generators for emission / dark nebula backdrops (numpy only).

Everything works in HI-RES linear light, arrays (H,W) or (3,H,W), H=2400, W=1200, then finish() grades,
downsamples to 600x1200 and writes out/<id>.png.

Building blocks
  multi()        sum of several fnoise bands (the 'structure at every scale' recipe)
  warp_by()      domain warp of any array by two noise displacement fields
  fan_streaks()  faint streamers that fan out of a convergence point (IC 434 curtain, jets)
  edge_sdf()     cauliflower-billowed dust edge from a clean signed distance field
  dust_opacity() soft, noise-modulated optical depth from an sdf (wisps outside, mottled inside)
  rim_light()    thin ionisation-front glow on the lit side of an sdf
  draw_stars()   power-law star field with psf, halos, 4-spike diffraction on the brightest few
  glow_ramp()    emission colour ramps by physical line (Halpha, OIII, reflection, dust scatter)
  finish()       exposure, filmic tonemap, band cap, vignette, lanczos downsample, grain, save
"""
import os
import numpy as np
from scipy import ndimage as ndi
from PIL import Image
from base import *   # noqa: F401,F403  (fnoise, ramp, smoothstep, blur, resize, star_field, star_colors, ...)
import base

ROOT = "C:/code/python/luckyplz/scripts/stagebg"
OUT = ROOT + "/out"
HH, WH = 2400, 1200


def workdir(fam="neb"):
    p = "%s/work/%s" % (OUT, fam)
    os.makedirs(p, exist_ok=True)
    return p


# ------------------------------------------------------------------------------------------ noise
def multi(shape, seed, bands, aniso=None, rot=None):
    """bands: list of (beta, fmin, fmax, amp). returns sum, roughly unit-ish."""
    acc = np.zeros(shape, F32)
    for i, (beta, fmin, fmax, amp) in enumerate(bands):
        acc += amp * fnoise(shape, beta, seed * 131 + i * 17 + 1, fmin=fmin, fmax=fmax, aniso=aniso, rot=rot)
    return acc


def warp_by(arrs, seed, amp, fmin=1 / 400, fmax=1 / 60, beta=2.6, amp2=0.0, fmin2=1 / 80, fmax2=1 / 12):
    """displace array(s) (H,W) or (C,H,W) by a smooth 2-D vector field (amp px, optional finer band amp2)."""
    single = isinstance(arrs, np.ndarray) and arrs.ndim == 2
    A = [arrs] if single else list(arrs)
    H, W = A[0].shape
    dx = amp * fnoise((H, W), beta, seed * 7 + 1, fmin=fmin, fmax=fmax)
    dy = amp * fnoise((H, W), beta, seed * 7 + 2, fmin=fmin, fmax=fmax)
    if amp2:
        dx = dx + amp2 * fnoise((H, W), beta, seed * 7 + 3, fmin=fmin2, fmax=fmax2)
        dy = dy + amp2 * fnoise((H, W), beta, seed * 7 + 4, fmin=fmin2, fmax=fmax2)
    yy, xx = np.mgrid[0:H, 0:W].astype(F32)
    co = [yy + dy, xx + dx]
    out = [ndi.map_coordinates(a, co, order=1, mode="reflect") for a in A]
    return out[0] if single else out


def fan_coords(H, W, cx, cy, k):
    """coordinates u,v so that sampling a vertically streaky noise at (v,u) gives streaks fanning from
    a convergence point. cx,cy in px; k = fan strength (0 = parallel)."""
    yy, xx = np.mgrid[0:H, 0:W].astype(F32)
    s = 1.0 + k * (yy - cy) / H
    u = cx + (xx - cx) / np.maximum(s, 0.2)
    return yy, u


def fan_streaks(H, W, seed, k=0.35, cx=None, cy=0.0, along=7.0, fmin=1 / 260, fmax=1 / 5, beta=1.9, rot=0.0):
    """unit-std streaky noise, streaks nearly vertical, fanning slightly. For other angles pass rot."""
    cx = W * 0.5 if cx is None else cx
    n = fnoise((H, W), beta, seed, fmin=fmin, fmax=fmax, aniso=(along, 1.0), rot=rot if rot else None)
    v, u = fan_coords(H, W, cx, cy, k)
    return ndi.map_coordinates(n, [v, u], order=1, mode="reflect")


# ------------------------------------------------------------------------------------------ dust shapes
def edge_sdf(sd, seed, big=34.0, mid=13.0, fine=3.6, warp_amp=26.0, near=None):
    """billow a clean signed distance field (px, <0 inside) into a cloud edge with cauliflower detail at
    every scale.  Domain-warp first (rolls), then add band-limited offsets."""
    H, W = sd.shape
    s = warp_by(sd, seed, warp_amp, fmin=1 / 420, fmax=1 / 70, amp2=warp_amp * 0.30, fmin2=1 / 90, fmax2=1 / 14)
    s = s + big * fnoise((H, W), 2.6, seed + 51, fmin=1 / 520, fmax=1 / 70)
    s = s + mid * fnoise((H, W), 2.2, seed + 52, fmin=1 / 110, fmax=1 / 16)
    s = s + fine * fnoise((H, W), 1.7, seed + 53, fmin=1 / 24, fmax=1 / 3.2)
    return s.astype(F32)


def normal_of(field, sigma=2.0):
    gy, gx = np.gradient(ndi.gaussian_filter(field, sigma))
    n = np.sqrt(gx * gx + gy * gy) + 1e-6
    return (gx / n).astype(F32), (gy / n).astype(F32)


def lit_factor(nx, ny, light=(-0.25, -1.0), floor=0.15, power=0.8):
    """how much an edge whose outward normal is (nx,ny) faces the light direction (dx,dy), 0..1"""
    l = np.hypot(*light)
    d = (nx * light[0] + ny * light[1]) / l
    return floor + (1 - floor) * np.clip(d, 0, 1) ** power


def rim_light(sde, seed, nx, ny, width=3.0, reach=16.0, light=(-0.25, -1.0), floor=0.25):
    """ionisation front hugging the outside of an sdf edge: thin hot line + soft shoulder; broken up by noise
    so it is not a uniform stroke."""
    H, W = sde.shape
    brk = fnoise((H, W), 2.0, seed + 61, fmin=1 / 140, fmax=1 / 6)
    gate = 0.55 + 0.45 * np.tanh(brk * 1.1)                     # 0.1..1 along the edge
    out = np.maximum(sde, 0)
    core = np.exp(-(out / width) ** 1.5)
    shoulder = np.exp(-out / reach)
    lit = lit_factor(nx, ny, light, floor)
    # a hair of light leaks just inside the edge (thin dust is translucent)
    inside = np.exp(-(np.maximum(-sde, 0) / (width * 1.6)) ** 2) * 0.5
    return ((core * 1.0 + shoulder * 0.30) * (sde >= 0) + inside * (sde < 0)) * gate * lit


# ------------------------------------------------------------------------------------------ colour
def glow_ramp(t, line="ha"):
    """emission colours (linear, peak ~1) by physical origin. t = 0..1.3 intensity-ish."""
    if line == "ha":      # hydrogen alpha: deep red -> pink-salmon at the hot end
        st = [(0.0, (0.30, 0.01, 0.03)), (0.30, (0.75, 0.03, 0.07)), (0.65, (1.0, 0.11, 0.13)),
              (1.0, (1.0, 0.30, 0.20)), (1.4, (1.0, 0.48, 0.32))]
    elif line == "ha2":   # hydrogen alpha as seen in broadband-ish photography: maroon -> red -> orange-red, never magenta
        st = [(0.0, (0.16, 0.004, 0.008)), (0.25, (0.50, 0.014, 0.022)), (0.5, (0.86, 0.05, 0.04)),
              (0.8, (1.0, 0.14, 0.07)), (1.1, (1.0, 0.30, 0.15)), (1.5, (1.0, 0.52, 0.32))]
    elif line == "oiii":  # teal
        st = [(0.0, (0.02, 0.18, 0.20)), (0.5, (0.08, 0.60, 0.62)), (1.0, (0.40, 0.95, 0.85)), (1.4, (0.85, 1.0, 0.95))]
    elif line == "refl":  # blue reflection
        st = [(0.0, (0.05, 0.10, 0.28)), (0.5, (0.25, 0.42, 0.85)), (1.0, (0.55, 0.75, 1.0)), (1.4, (0.9, 0.95, 1.0))]
    elif line == "dust":  # warm dust scattering
        st = [(0.0, (0.20, 0.07, 0.04)), (0.5, (0.65, 0.28, 0.14)), (1.0, (1.0, 0.55, 0.30)), (1.4, (1.0, 0.80, 0.55))]
    else:
        raise ValueError(line)
    return ramp(t, st)


# ------------------------------------------------------------------------------------------ stars
def _splat(img, x, y, val):
    base._splat(img, x, y, val)


def make_stars(n, H, W, seed, slope=1.45, fmin=0.03, fmax=6.0, clump=None):
    """power-law star list; clump(rng,n)->(x,y) optional for galactic-latitude style density gradients"""
    return star_field(n, H, W, seed, slope=slope, fmin=fmin, fmax=fmax, region=clump)


def draw_stars(H, W, x, y, flux, col, atten=None, psf=1.2, halo_thr=0.6, spike_thr=2.5, spike_len=1.0,
               spike_rot=0.12, gain=1.0):
    """3,H,W linear. faint stars: splat + psf. brighter: wide halo (downsampled blur). brightest: moffat + 4 spikes."""
    if atten is not None:
        xi = np.clip(x.astype(int), 0, W - 1)
        yi = np.clip(y.astype(int), 0, H - 1)
        flux = flux * atten[yi, xi]
    val = col * (flux * gain)[:, None]
    img = np.zeros((3, H, W), F32)
    _splat(img, x, y, val)
    img = blur(img, psf)
    # halos for the brighter half
    hm = flux * gain > halo_thr
    if hm.any():
        h = np.zeros((3, H, W), F32)
        _splat(h, x[hm], y[hm], val[hm])
        small = h[:, ::4, ::4]
        h1 = resize(blur(small, 5.0 / 4 * psf), H, W, 1) * 0.050
        h2 = resize(blur(small, 22.0 / 4 * psf), H, W, 1) * 0.020
        img += h1 + h2
    # brightest: explicit patches with moffat + spikes
    bi = np.where(flux * gain > spike_thr)[0]
    ca, sa = np.cos(spike_rot), np.sin(spike_rot)
    for i in bi:
        f = float(min(flux[i] * gain, 60.0))
        L = int(min(70 + 120 * f ** 0.5 * spike_len, 700))
        x0, y0 = int(round(x[i])), int(round(y[i]))
        xa, xb = max(0, x0 - L), min(W, x0 + L + 1)
        ya, yb = max(0, y0 - L), min(H, y0 + L + 1)
        if xb <= xa or yb <= ya:
            continue
        yy, xx = np.mgrid[ya:yb, xa:xb].astype(F32)
        dx, dy = xx - x[i], yy - y[i]
        r = np.sqrt(dx * dx + dy * dy)
        fw = psf * (1.6 + 0.35 * np.log1p(f))
        core = f * 0.11 * (1 + (r / fw) ** 2) ** -2.6
        sp = np.zeros_like(r)
        for (ux, uy) in ((ca, sa), (-sa, ca)):
            al = np.abs(dx * ux + dy * uy)
            pe = np.abs(-dx * uy + dy * ux)
            sp += np.exp(-(pe / (0.75 * psf + 0.012 * al)) ** 2) / (1 + al / (3.0 * psf)) ** 1.5
        sp *= f * 0.075 * np.exp(-(r / (0.9 * L)) ** 2)
        lum = core + sp
        wh = np.clip(core / 1.2, 0, 1)[None]
        c = col[i][:, None, None]
        img[:, ya:yb, xa:xb] += (lum[None] * (c * (1 - 0.6 * wh) + 0.6 * wh)).astype(F32)
    return img


def tex_to_atten(T, k=1.0):
    return np.clip(T, 0, 1) ** k


# ------------------------------------------------------------------------------------------ finishing
def tonemap_c(lin, exposure, sat=1.0, desat=0.40):
    """hue-preserving filmic curve on the max channel, highlights bleed toward white a little"""
    x = np.maximum(lin * exposure, 0)
    m = x.max(axis=0)
    f = base._aces(m)
    ratio = f / np.maximum(m, 1e-6)
    out = x * ratio[None]
    w = desat * smoothstep(0.55, 1.0, f)
    out = out * (1 - w)[None] + f[None] * w[None]
    if sat != 1.0:
        l = luma(out)
        out = np.clip(l[None] + (out - l[None]) * sat, 0, None)
    return base.srgb(out)


def auto_expose2(lin, target, sat=1.0, desat=0.3, lo=0.01, hi=80.0):
    small = lin[:, ::6, ::6]
    for _ in range(18):
        mid = (lo * hi) ** 0.5
        if luma(tonemap_c(small, mid, sat, desat)).mean() > target:
            hi = mid
        else:
            lo = mid
    return (lo * hi) ** 0.5


def vignette(enc, strength=0.16):
    H, W = enc.shape[1:]
    yy = (np.arange(H, dtype=F32)[:, None] / H - 0.45) / 0.75
    xx = (np.arange(W, dtype=F32)[None, :] / W - 0.5) / 0.62
    r2 = xx * xx + yy * yy
    return enc * (1 - strength * np.clip(r2, 0, 1.4))[None]


def soft_cap(enc, y0, y1, cap=0.50, feather=0.05, knee=0.85):
    """compress luma above cap*knee in the band y0..y1 (fractions of height), feathered"""
    H, W = enc.shape[1:]
    yy = np.arange(H, dtype=F32)[:, None] / H
    wband = smoothstep(y0 - feather, y0, yy) * (1 - smoothstep(y1, y1 + feather, yy))
    l = luma(enc)
    k0 = cap * knee
    over = np.maximum(l - k0, 0)
    lc = k0 + (cap - k0) * (1 - np.exp(-over / (cap - k0 + 1e-6)))
    lc = np.where(l > k0, lc, l)
    ratio = np.where(l > 1e-5, lc / np.maximum(l, 1e-5), 1.0)
    ratio = 1 - wband * (1 - ratio)
    return enc * ratio[None]


def finish(lin, sid, target=0.15, sat=1.1, desat=0.30, lift=(0.008, 0.004, 0.010), grain_sigma=0.0055, vig=0.14,
           cap=None, exposure=None, seed=11, shoulder_mix=0.0, quiet=False):
    """lin (3,2400,1200) linear. returns enc (3,1200,600), writes OUT/<sid>.png"""
    if exposure is None:
        exposure = auto_expose2(lin, target, sat, desat)
    enc = tonemap_c(lin, exposure, sat, desat)
    lf = np.array(lift, F32)[:, None, None]
    enc = enc * (1 - lf * 4) + lf                    # lifted, faintly tinted blacks (never crushed)
    enc = downsample(np.ascontiguousarray(enc.astype(F32)), 1200, 600)
    if vig:
        enc = vignette(enc, vig)
    if cap is not None:
        for c in (cap if isinstance(cap[0], (tuple, list)) else [cap]):
            enc = soft_cap(enc, *c)
    # grain: luminance-weighted away from the darks, and not chroma-heavy
    rng = np.random.default_rng(seed)
    n = ndi.gaussian_filter(rng.standard_normal(enc.shape[1:]).astype(F32), 0.55) * 1.7
    l = luma(enc)
    w = 0.25 + 1.6 * np.sqrt(np.clip(l, 0, 1))
    enc = enc + grain_sigma * (n * w)[None]
    # a hair of 1/f-ish ripple removal is not needed; dither to 8 bit
    enc = np.clip(enc, 0, 1)
    arr = (enc.transpose(1, 2, 0) * 255 + rng.random(enc.shape[1:] + (1,)).astype(F32) - 0.5 + 0.5).clip(0, 255).astype(np.uint8)
    os.makedirs(OUT, exist_ok=True)
    Image.fromarray(arr, "RGB").save("%s/%s.png" % (OUT, sid), optimize=True)
    if not quiet:
        print("  exposure %.3f  mean luma %.3f" % (exposure, luma(enc).mean()), flush=True)
    return enc


def crop_save(sid, name, x0, y0, x1, y1, scale=2, src=None):
    """debug crop of the master upscaled for inspection"""
    im = Image.open("%s/%s.png" % (OUT, sid)) if src is None else src
    c = im.crop((x0, y0, x1, y1))
    c = c.resize(((x1 - x0) * scale, (y1 - y0) * scale), Image.LANCZOS)
    p = "%s/%s_%s.png" % (workdir(), sid, name)
    c.save(p)
    return p


# ------------------------------------------------------------------------------------------ dust layer
RUST = [(0.0, (0.012, 0.008, 0.007)), (0.25, (0.07, 0.035, 0.020)), (0.6, (0.26, 0.11, 0.045)),
        (0.9, (0.62, 0.34, 0.12)), (1.3, (1.0, 0.68, 0.26))]


def dust_layer(sd0, seed, glow=None, big=22, mid=9, fine=3.2, warp_amp=16, tau=6.0, soft=(2.5, 9.0),
               light=(-0.62, -0.70, 0.46), relief=1.0, palette=RUST, translucency=0.22, trans_col=(0.95, 0.46, 0.14),
               rim_col=None, rim_gain=1.0, rim_light_dir=(-0.45, -1.0), amb=0.012, wisp_up=1.0, wisp_tau=1.3, tint=(1, 1, 1)):
    """A sculpted, softly edged dust sheet from a clean sdf. Returns T (H,W transmittance), E (3,H,W emission that is
    already attenuated-in: img = img*T + E), sde, normals.  glow = optional (H,W) luminance of the gas behind
    (used to scale translucent / rim light)."""
    H, W = sd0.shape
    sde = edge_sdf(sd0, seed, big=big, mid=mid, fine=fine, warp_amp=warp_amp)
    nx, ny = normal_of(sde, 3.0)
    s_ = fnoise((H, W), 2.4, seed + 20, fmin=1 / 220, fmax=1 / 14)
    w = soft[0] + soft[1] * smoothstep(0.3, 1.9, s_)
    body = 1 - smoothstep(-w, w, sde)
    dn = multi((H, W), seed + 21, [(2.4, 1 / 260, 1 / 14, 1.0)])
    tau_b = tau * body * np.maximum(1 + 0.25 * dn, 0.8)
    wn = fnoise((H, W), 1.9, seed + 22, fmin=1 / 300, fmax=1 / 5, aniso=(3.5, 1.0), rot=0.15)
    out = np.maximum(sde, 0)
    upv = smoothstep(-0.1, 0.6, -ny)
    wm = np.exp(-out / 55.0) * smoothstep(0.3, 1.8, wn) * (0.2 + 0.8 * upv)
    T = np.exp(-(tau_b + wisp_tau * wisp_up * wm)).astype(F32)
    alpha = 1 - T
    depth = np.maximum(-sde, 0)
    det = multi((H, W), seed + 30, [(2.6, 1 / 300, 1 / 26, 1.0), (2.2, 1 / 60, 1 / 12, 0.14)])
    rib = fnoise((H, W), 2.2, seed + 31, fmin=1 / 260, fmax=1 / 16, aniso=(3.2, 1.0), rot=0.05)
    cr = np.clip(1 - np.abs(fnoise((H, W), 2.2, seed + 32, fmin=1 / 140, fmax=1 / 14)), 0, 1) ** 3
    hgt = 95.0 * (1 - np.exp(-depth / 75.0)) + relief * (0.25 + 0.75 * smoothstep(0, 90, depth)) * np.exp(-depth / 220.0) * (7.0 * det + 3.5 * rib - 2.0 * cr)
    hgt = ndi.gaussian_filter(hgt, 3.5)
    gy, gx = np.gradient(hgt)
    Lv = np.array(light, F32)
    nl = np.sqrt(1.0 + (1.1 * gx) ** 2 + (1.1 * gy) ** 2)
    dot = (-1.1 * gx * Lv[0] - 1.1 * gy * Lv[1] + Lv[2]) / nl
    shade = np.clip((dot - 0.44) / 0.56, 0, 1) ** 1.2
    albedo = np.clip(0.75 + 0.30 * multi((H, W), seed + 33, [(2.5, 1 / 400, 1 / 12, 1.0)]), 0.3, 1.5)
    s2 = np.clip(shade * albedo, 0, 1.4)
    rust = ramp(s2, palette) * np.array(tint, F32)[:, None, None]
    mott = np.clip(1 + 0.40 * multi((H, W), seed + 34, [(2.4, 1 / 200, 1 / 10, 1.0), (1.8, 1 / 36, 1 / 3, 0.45)]), 0.3, 1.8)
    gl = np.ones((H, W), F32) if glow is None else np.clip(blur(glow, 6) / 0.35, 0.3, 1.6)
    transl = np.exp(-depth / 50.0) * lit_factor(nx, ny, rim_light_dir, 0.15, 0.9) * gl
    surface = np.array(trans_col, F32)[:, None, None] * (translucency * transl * mott)[None] + rust * 0.60 * mott[None]         + np.array([0.40, 0.25, 0.12], F32)[:, None, None] * ((amb + 0.018 * np.exp(-depth / 120.0)) * albedo)[None]
    R = rim_light(sde, seed, nx, ny, width=3.8, reach=22, light=rim_light_dir, floor=0.20)
    if rim_col is None:
        rim_col = [(0.0, (0.80, 0.45, 0.12)), (0.6, (1.0, 0.75, 0.32)), (1.0, (0.95, 0.95, 0.55)), (1.3, (1.0, 1.0, 0.8))]
    Gl = np.full((H, W), 0.3, F32) if glow is None else blur(glow, 4)
    rim = ramp(np.clip(0.4 + 0.6 * R, 0, 1.3), rim_col) * (rim_gain * (0.60 + 3.0 * Gl) * R)[None]
    E = (surface * alpha[None] + rim).astype(F32)
    return T, E, sde, nx, ny
