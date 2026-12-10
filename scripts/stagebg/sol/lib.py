# -*- coding: utf-8 -*-
"""Shared helpers for the solar-system family: camera maths, stars, bloom, tonemap/finish,
and an analytic single-scattering atmosphere (Rayleigh + Mie) evaluated per pixel ray."""
import os, math, json, subprocess, sys
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
STAGE = os.path.join(ROOT, 'scripts', 'stagebg')
OUTDIR = os.path.join(STAGE, 'out')
WORK = os.path.join(OUTDIR, 'work', 'sol')
BLENDER = 'C:/tools/blender-4.2.5-windows-x64/blender.exe'
W, H, S = 600, 1200, 2          # final size and supersample
LUMA = np.array([0.2126, 0.7152, 0.0722], np.float32)


def work(*p):
    d = os.path.join(WORK, *p[:-1]) if len(p) > 1 else WORK
    os.makedirs(d, exist_ok=True)
    return os.path.join(d, p[-1])


def luma(a):
    return a @ LUMA


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def blur(a, sigma):
    if a.ndim == 3:
        return ndi.gaussian_filter(a, (sigma, sigma, 0), mode='nearest')
    return ndi.gaussian_filter(a, sigma, mode='nearest')


# ----------------------------------------------------------------- camera maths
def norm(v):
    v = np.asarray(v, np.float64)
    return v / np.linalg.norm(v)


class Cam:
    """Pinhole camera. vfov in degrees (vertical). roll in degrees about the view axis."""
    def __init__(self, pos, look, up=(0, 0, 1), vfov=40.0, roll=0.0, w=W * S, h=H * S, ortho_w=None):
        self.pos = np.asarray(pos, np.float64)
        self.fwd = norm(np.asarray(look, np.float64) - self.pos)
        right = norm(np.cross(self.fwd, up))
        upv = np.cross(right, self.fwd)
        r = math.radians(roll)
        self.right = right * math.cos(r) + upv * math.sin(r)
        self.up = -right * math.sin(r) + upv * math.cos(r)
        self.vfov = vfov
        self.w, self.h = w, h
        self.ortho_w = ortho_w

    def rays(self, y0=0, y1=None):
        """Unit ray directions (rows y0..y1, all columns) -> (n,w,3)."""
        y1 = self.h if y1 is None else y1
        ty = math.tan(math.radians(self.vfov) / 2)
        tx = ty * self.w / self.h
        u = ((np.arange(self.w) + 0.5) / self.w * 2 - 1) * tx
        v = (1 - (np.arange(y0, y1) + 0.5) / self.h * 2) * ty
        d = (self.fwd[None, None, :] + u[None, :, None] * self.right[None, None, :]
             + v[:, None, None] * self.up[None, None, :])
        return d / np.linalg.norm(d, axis=-1, keepdims=True)

    def ray_at(self, fx, fy):
        """Unit ray through the frame position (fx from left, fy from top, 0..1)."""
        ty = math.tan(math.radians(self.vfov) / 2)
        tx = ty * self.w / self.h
        d = self.fwd + (fx * 2 - 1) * tx * self.right + (1 - fy * 2) * ty * self.up
        return d / np.linalg.norm(d)

    def project(self, p):
        """World point -> pixel (x, y) in the supersampled frame."""
        d = np.asarray(p, np.float64) - self.pos
        z = d @ self.fwd
        ty = math.tan(math.radians(self.vfov) / 2)
        tx = ty * self.w / self.h
        x = (d @ self.right) / z / tx
        y = (d @ self.up) / z / ty
        return (x * 0.5 + 0.5) * self.w, (0.5 - y * 0.5) * self.h

    def blender_dict(self):
        return dict(pos=self.pos.tolist(), fwd=self.fwd.tolist(), up=self.up.tolist(),
                    right=self.right.tolist(), vfov=self.vfov, w=self.w, h=self.h,
                    ortho_w=self.ortho_w)


def run_blender(script, cfg, tag, timeout=1500):
    """Runs a Blender script with a json config, returns path of the linear EXR/npy output."""
    cp = work('cfg_%s.json' % tag)
    json.dump(cfg, open(cp, 'w'))
    cmd = [BLENDER, '-b', '--factory-startup', '-P', os.path.join(HERE, script), '--', cp]
    for attempt in range(2):
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
        ok = os.path.exists(cfg['out'])
        if ok and r.returncode == 0:
            return r.stdout
        sys.stderr.write((r.stdout or '')[-2500:] + (r.stderr or '')[-1500:])
    raise RuntimeError('blender failed for ' + tag)


def load_render(npy):
    a = np.load(npy)
    return a.astype(np.float32)           # (h,w,4) linear RGBA, straight alpha


# ----------------------------------------------------------------- stars
def kelvin_rgb(T):
    t = np.clip(np.asarray(T, np.float64), 2500, 30000) / 100.0
    r = np.where(t <= 66, 255, 329.698727446 * np.power(np.maximum(t - 60, 1e-3), -0.1332047592))
    g = np.where(t <= 66, 99.4708025861 * np.log(t) - 161.1195681661,
                 288.1221695283 * np.power(np.maximum(t - 60, 1e-3), -0.0755148492))
    b = np.where(t >= 66, 255, np.where(t <= 19, 0, 138.5177312231 * np.log(np.maximum(t - 10, 1e-3)) - 305.0447927307))
    rgb = (np.clip(np.stack([r, g, b], -1), 0, 255) / 255.0) ** 2.2
    return (rgb / (rgb @ LUMA.astype(np.float64))[..., None]).astype(np.float32)


def starfield(seed, n=9000, fmin=0.004, fmax=2.0, slope=1.25, density=None, h=H * S, w=W * S,
              sigma=0.85 * S, n_bright=14):
    """Linear RGB star image. Power-law flux (many faint, few bright); bright ones get a soft halo and
    4 diffraction spikes at one common angle."""
    rng = np.random.default_rng(seed)
    if density is not None:
        d = density.astype(np.float64).ravel()
        d /= d.sum()
        idx = rng.choice(d.size, size=n, p=d)
        ys, xs = np.divmod(idx, w)
        xs = xs + rng.random(n)
        ys = ys + rng.random(n)
    else:
        xs, ys = rng.random(n) * w, rng.random(n) * h
    u = rng.random(n)
    a, b = fmin ** -slope, fmax ** -slope
    flux = (a - u * (a - b)) ** (-1.0 / slope)
    T = np.exp(rng.normal(np.log(5600), 0.38, n))
    rgb = kelvin_rgb(T)
    img = np.zeros((h * w, 3), np.float32)
    x0, y0 = np.floor(xs).astype(int), np.floor(ys).astype(int)
    fx, fy = xs - x0, ys - y0
    for dx, dy, wt in ((0, 0, (1 - fx) * (1 - fy)), (1, 0, fx * (1 - fy)), (0, 1, (1 - fx) * fy), (1, 1, fx * fy)):
        xi, yi = x0 + dx, y0 + dy
        ok = (xi >= 0) & (xi < w) & (yi >= 0) & (yi < h)
        li = yi[ok] * w + xi[ok]
        for c in range(3):
            img[:, c] += np.bincount(li, weights=(flux * wt * rgb[:, c])[ok], minlength=h * w).astype(np.float32)
    img = blur(img.reshape(h, w, 3), sigma)
    # sort so the brightest few get PSF halos
    order = np.argsort(-flux)[:n_bright]
    for i in order:
        psf_add(img, xs[i], ys[i], float(flux[i]) * 0.9, rgb[i], spikes=flux[i] > fmax * 0.25)
    return img


def psf_add(img, x, y, flux, rgb, halo=0.6, halo_r=7.0, spike_len=60.0, spikes=True, angle=0.45, core=0.9):
    """Bright star: gaussian core + soft halo + optional thin diffraction spikes (final-pixel units * S)."""
    h, w = img.shape[:2]
    R = int((spike_len if spikes else halo_r * 5) * S * 1.1)
    xa, xb = max(int(x) - R, 0), min(int(x) + R + 1, w)
    ya, yb = max(int(y) - R, 0), min(int(y) + R + 1, h)
    if xa >= xb or ya >= yb:
        return
    yy, xx = np.mgrid[ya:yb, xa:xb].astype(np.float32)
    dx, dy = xx - x, yy - y
    r2 = (dx * dx + dy * dy) / (S * S)
    prof = np.exp(-r2 / (2 * core * core)) + halo * (1 + r2 / halo_r ** 2) ** -1.7 * 0.5
    if spikes:
        for k in range(2):
            th = angle + k * math.pi / 2
            par = (dx * math.cos(th) + dy * math.sin(th)) / S
            per = (-dx * math.sin(th) + dy * math.cos(th)) / S
            prof = prof + 0.35 * np.exp(-per * per / (2 * 0.5 ** 2)) * np.exp(-np.abs(par) / (spike_len * 0.22)) / (1 + 0.05 * np.abs(par))
    win = 1 - smoothstep(0.6 * R / S, R / S, np.sqrt(r2))
    prof = prof * win / (2 * math.pi * core * core) * 0.6
    cr = np.exp(-r2 / (2 * (core * 1.7) ** 2))[..., None]
    col = rgb[None, None] * (1 - 0.6 * cr) + 0.6 * cr
    img[ya:yb, xa:xb] += flux * prof[..., None] * col


# ----------------------------------------------------------------- tonemap / finish
def aces(x):
    return np.clip((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0, 1)


def srgb(x):
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, 12.92 * x, 1.055 * np.power(x, 1 / 2.4) - 0.055)


def bloom(lin, thresh=0.7, sigmas=(2.0, 7.0, 22.0), amount=(0.10, 0.07, 0.05)):
    br = np.maximum(lin - thresh, 0)
    out = lin.copy()
    for s, a in zip(sigmas, amount):
        out += a * blur(br, s * S)
    return out


def finish(lin, sid, exposure=1.0, grain=0.006, seed=1, vig=0.18, sat=1.0, black=0.0, dither=True):
    """lin: (H*S, W*S, 3) linear. Tone map, downsample (Lanczos), vignette, grain -> uint8 (H,W,3)."""
    x = lin * exposure
    if sat != 1.0:
        y = (x @ LUMA)[..., None]
        x = np.maximum(y + (x - y) * sat, 0)
    enc = srgb(aces(x)).astype(np.float32)
    enc = np.clip(enc - black, 0, 1) / (1 - black)
    ch = []
    for c in range(3):
        ch.append(np.asarray(Image.fromarray(enc[..., c], 'F').resize((W, H), Image.LANCZOS)))
    img = np.stack(ch, -1)
    fx = (np.arange(W)[None, :] / W - 0.5) * 2
    fy = (np.arange(H)[:, None] / H - 0.5) * 2
    img = img * (1 - vig * np.clip(fx * fx * 0.9 + fy * fy * 0.5, 0, 1.4))[..., None]
    rng = np.random.default_rng(seed)
    g = ndi.gaussian_filter(rng.standard_normal((H, W, 3)).astype(np.float32), (0.55, 0.55, 0))
    g /= g.std()
    lum = np.sqrt(np.clip(luma(img), 0, 1))[..., None]
    img = np.clip(img + grain * g * (0.25 + 0.75 * lum), 0, 1)
    u8 = (img * 255 + 0.5).astype(np.uint8)
    Image.fromarray(u8, 'RGB').save(os.path.join(OUTDIR, sid + '.png'))
    return u8


# ----------------------------------------------------------------- atmosphere (single scattering)
BETA_R = np.array([5.8e-3, 13.5e-3, 33.1e-3], np.float64)   # 1/km at sea level (Rayleigh, per channel)
BETA_M = 21e-3                                               # 1/km (Mie scattering, grey)


def atmosphere(ro, rd, sun, R=6371.0, top=110.0, hR=8.0, hM=1.6, n_view=40, n_light=10,
               sun_rgb=(1.0, 1.0, 1.0), g=0.76, mie_gain=1.0, ozone=True, planet_c=(0, 0, 0)):
    """Radiance (linear) seen along rays rd (n,3) from origin ro (3,) through a spherical atmosphere around
    planet_c with radius R (km). Also returns the view transmittance (n,3) and the ray's hit-planet flag.
    Standard Nishita/O'Neil integration, wavelength-dependent Rayleigh, grey Mie with Henyey-Greenstein,
    plus a thin ozone absorption layer that gives the deep-violet upper rim."""
    rd = rd.reshape(-1, 3).astype(np.float64)
    ro = (np.asarray(ro, np.float64) - np.asarray(planet_c, np.float64))
    sun = norm(sun)
    Ra = R + top
    b = rd @ ro
    c0 = ro @ ro
    # atmosphere shell intersection
    disc = b * b - (c0 - Ra * Ra)
    hit_a = disc > 0
    sq = np.sqrt(np.maximum(disc, 0))
    t0 = np.maximum(-b - sq, 0.0)
    t1 = -b + sq
    discp = b * b - (c0 - R * R)
    hit_p = discp > 0
    tp = -b - np.sqrt(np.maximum(discp, 0))
    hit_p &= tp > 0
    t1 = np.where(hit_p, np.minimum(t1, tp), t1)
    n = rd.shape[0]
    L = np.zeros((n, 3))
    odR = np.zeros(n)
    odM = np.zeros(n)
    odO = np.zeros(n)
    ds = np.maximum(t1 - t0, 0) / n_view
    mu = rd @ sun
    phR = 3 / (16 * math.pi) * (1 + mu * mu)
    gg = g * g
    phM = 3 / (8 * math.pi) * ((1 - gg) * (1 + mu * mu)) / ((2 + gg) * np.power(np.maximum(1 + gg - 2 * g * mu, 1e-4), 1.5))
    sumR = np.zeros((n, 3))
    sumM = np.zeros((n, 3))
    OZ = np.array([0.65, 1.88, 0.085]) * 0.0007    # per-km ozone absorption (red,green,blue) rough Chappuis band
    for i in range(n_view):
        t = t0 + (i + 0.5) * ds
        p = ro[None, :] + rd * t[:, None]
        r = np.linalg.norm(p, axis=1)
        h = r - R
        dR = np.exp(-h / hR) * ds
        dM = np.exp(-h / hM) * ds
        dO = np.exp(-((h - 25.0) / 9.0) ** 2) * ds
        odR += dR
        odM += dM
        odO += dO
        # light ray to the sun
        pb = p @ sun
        pc = (r * r) - Ra * Ra
        ls = -pb + np.sqrt(np.maximum(pb * pb - pc, 0))
        # sun blocked by the planet?
        dpl = pb * pb - (r * r - R * R)
        blocked = (pb < 0) & (dpl > 0) & ((-pb - np.sqrt(np.maximum(dpl, 0))) > 0)
        lds = ls / n_light
        lR = np.zeros(n)
        lM = np.zeros(n)
        lO = np.zeros(n)
        for j in range(n_light):
            q = p + sun[None, :] * ((j + 0.5) * lds)[:, None]
            hq = np.linalg.norm(q, axis=1) - R
            lR += np.exp(-hq / hR) * lds
            lM += np.exp(-hq / hM) * lds
            lO += np.exp(-((hq - 25.0) / 9.0) ** 2) * lds
        tau = (BETA_R[None, :] * (odR + lR)[:, None] + 1.1 * BETA_M * (odM + lM)[:, None]
               + (OZ[None, :] * (odO + lO)[:, None] if ozone else 0))
        att = np.exp(-tau) * (~blocked)[:, None]
        sumR += dR[:, None] * att
        sumM += dM[:, None] * att
    sunc = np.asarray(sun_rgb)[None, :]
    L = (sumR * BETA_R[None, :] * phR[:, None] + mie_gain * sumM * BETA_M * phM[:, None]) * sunc
    L = np.where(hit_a[:, None], L, 0.0)
    trans = np.exp(-(BETA_R[None, :] * odR[:, None] + 1.1 * BETA_M * odM[:, None] + (OZ[None, :] * odO[:, None] if ozone else 0)))
    return L, trans, hit_p
