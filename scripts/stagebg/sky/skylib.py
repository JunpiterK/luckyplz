"""vol.py - shared numpy toolkit for the volume-renderer pilot (p3).

Everything is deterministic (seeded) and numpy/scipy/Pillow only.

Pieces
  noise     fnoise()            FFT power-law noise, any dimension, anisotropic, one call = a whole fBm
  shapes    chaikin() poly_mask() sdf() smin() warp()
  volume    Marcher             far-to-near front-to-back marcher with sheared light-optical-depth
  stars     star_field() render_stars() bloom_layer()
  post      auto_expose() tonemap() grain() finalize()
  misc      ramp() smoothstep() Timer
Conventions: arrays are float32, RGB images are (3,H,W) linear light until tonemap().
Volume depth index z: 0 = nearest to viewer, D-1 = farthest. Screen x right, y down.
"""
import os
import time
import numpy as np
import scipy.fft as sfft
from scipy import ndimage as ndi
from PIL import Image, ImageDraw

F32 = np.float32


class Timer:
    def __init__(self):
        self.t0 = time.time()
        self.last = self.t0

    def lap(self, msg=""):
        now = time.time()
        print("  [%6.1fs] %s" % (now - self.last, msg), flush=True)
        self.last = now

    def total(self):
        return time.time() - self.t0


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return (t * t * (3 - 2 * t)).astype(F32)


def ramp(t, stops):
    """Colour ramp. stops=[(pos,(r,g,b)),...] ascending; t array -> (3,...) array."""
    t = np.asarray(t, dtype=F32)
    pos = [s[0] for s in stops]
    out = []
    for c in range(3):
        out.append(np.interp(t, pos, [s[1][c] for s in stops]).astype(F32))
    return np.stack(out)


# ----------------------------------------------------------------------------- noise
def fnoise(shape, beta=2.6, seed=0, fmin=0.0, fmax=0.5, aniso=None, rot=None):
    """Gaussian noise with power spectrum ~ f^-beta, unit std, any dimension.
    shape  : tuple (z,y,x) or (y,x)
    beta   : spectral slope (2 smooth clouds, 3 very smooth, 1.2 crisp/filamentary)
    fmin   : low cut, cycles/pixel (biggest feature ~ 1/fmin px)
    fmax   : high cut, cycles/pixel (0.5 = Nyquist)
    aniso  : per-axis feature stretch, e.g. (1,8,1): features 8x longer along y
    rot    : 2D only, radians, rotate the anisotropy axes
    """
    nd = len(shape)
    rng = np.random.default_rng(seed)
    w = rng.standard_normal(shape).astype(F32)
    Fk = sfft.rfftn(w, workers=-1)
    freqs = []
    for i, n in enumerate(shape):
        if i == nd - 1:
            freqs.append(np.fft.rfftfreq(n).astype(F32))
        else:
            freqs.append(np.fft.fftfreq(n).astype(F32))
    if aniso is None:
        aniso = (1,) * nd
    if rot is not None and nd == 2:
        fy = freqs[0][:, None]
        fx = freqs[1][None, :]
        c, s = np.cos(rot), np.sin(rot)
        gy = (c * fy + s * fx) * aniso[0]
        gx = (-s * fy + c * fx) * aniso[1]
        r2 = gy * gy + gx * gx
    else:
        r2 = 0
        for i in range(nd):
            sl = [None] * nd
            sl[i] = slice(None)
            r2 = r2 + (freqs[i][tuple(sl)] * aniso[i]) ** 2
    f = np.sqrt(r2).astype(F32)
    f0 = max(fmin, 1e-4)
    amp = (np.maximum(f, f0 * 0.5) ** (-beta / 2.0)).astype(F32)
    amp *= np.exp(-(f / fmax) ** 4).astype(F32)
    if fmin > 0:
        amp *= (1 - np.exp(-(f / fmin) ** 2)).astype(F32)
    amp.flat[0] = 0
    out = sfft.irfftn(Fk * amp, s=shape, workers=-1).astype(F32)
    out -= out.mean()
    out /= (out.std() + 1e-9)
    return out


def ridged(n, sharp=1.0):
    """billowy->ridged: 1-|n| style, 0..1"""
    r = 1.0 - np.abs(n) / 2.0
    return np.clip(r, 0, 1) ** sharp


# ----------------------------------------------------------------------------- shapes
def chaikin(pts, iters=3, closed=True):
    p = np.asarray(pts, dtype=np.float64)
    for _ in range(iters):
        q = []
        n = len(p)
        rng_ = range(n) if closed else range(n - 1)
        for i in rng_:
            a, b = p[i], p[(i + 1) % n]
            q.append(0.75 * a + 0.25 * b)
            q.append(0.25 * a + 0.75 * b)
        p = np.array(q)
    return p


def poly_mask(pts_px, H, W, ss=2):
    img = Image.new("L", (W * ss, H * ss), 0)
    d = ImageDraw.Draw(img)
    d.polygon([(float(x) * ss, float(y) * ss) for x, y in pts_px], fill=255)
    img = img.resize((W, H), Image.LANCZOS)
    return np.asarray(img, dtype=F32) / 255.0


def sdf(mask):
    """signed distance in px, negative inside (mask>0.5)."""
    m = mask > 0.5
    return (ndi.distance_transform_edt(~m) - ndi.distance_transform_edt(m)).astype(F32)


def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return (b * (1 - h) + a * h - k * h * (1 - h)).astype(F32)


def warp(img, dx, dy, order=1):
    """img (H,W) displaced by dx,dy px (arrays)"""
    H, W = img.shape
    yy, xx = np.mgrid[0:H, 0:W].astype(F32)
    return ndi.map_coordinates(img, [yy + dy, xx + dx], order=order, mode="nearest")


def resize(img, H, W, order=3):
    """float resize of (H,W) or (C,H,W)"""
    if img.ndim == 2:
        return ndi.zoom(img, (H / img.shape[0], W / img.shape[1]), order=order, mode="nearest").astype(F32)
    return np.stack([resize(c, H, W, order) for c in img])


def blur(img, s):
    if img.ndim == 3:
        return np.stack([ndi.gaussian_filter(c, s, mode="nearest") for c in img])
    return ndi.gaussian_filter(img, s, mode="nearest")


# ----------------------------------------------------------------------------- volume marcher
class Marcher:
    """Far-to-near emission/absorption marcher with optional light-optical-depth.

    Usage:
        m = Marcher(H, W, D, light_shear=(sy, sx))   # px shift of light ray per slice
        for z, in m.slices():                        # z runs D-1 .. 0
            tau   = ...  (H,W) or (3,H,W) extinction of this slice
            emit  = ...  (3,H,W) emission of this slice (already * slice thickness)
            tl    = m.light_tau()                    # optical depth from light to this slice (H,W)
            scat  = tau_scalar * exp(-k*tl) * albedo ...   (caller builds)
            m.add(tau, emit + scat, dust_scalar)
        img = m.img ; m.tau_total (H,W scalar)
    """

    def __init__(self, H, W, D, light_shear=(0.0, 0.0)):
        self.H, self.W, self.D = H, W, D
        self.img = np.zeros((3, H, W), F32)
        self.csh = np.zeros((H, W), F32)
        self.sy, self.sx = light_shear
        self.tau_total = np.zeros((H, W), F32)
        self.z = D
        self.tau_mid = None

    def slices(self):
        for z in range(self.D - 1, -1, -1):
            self.z = z
            yield z

    def light_tau(self):
        if self.sy == 0 and self.sx == 0:
            return self.csh
        return ndi.shift(self.csh, (-self.sy * self.z, -self.sx * self.z), order=1, mode="nearest")

    def add(self, tau, emit, dust_scalar):
        T = np.exp(-tau).astype(F32)
        self.img = self.img * T + emit
        self.tau_total += dust_scalar
        if self.sy == 0 and self.sx == 0:
            self.csh += dust_scalar
        else:
            self.csh += ndi.shift(dust_scalar, (self.sy * self.z, self.sx * self.z), order=1, mode="nearest")


# ----------------------------------------------------------------------------- stars
def star_colors(n, rng, warm=0.25):
    """natural star colours: mostly white/yellowish, some blue, a few orange/red"""
    t = rng.random(n) ** 1.55            # median ~0.35: mostly blue-white / white, few orange
    cols = ramp(t, [(0.0, (0.62, 0.74, 1.0)), (0.22, (0.82, 0.88, 1.0)), (0.5, (1.0, 0.97, 0.92)),
                    (0.75, (1.0, 0.86, 0.66)), (0.93, (1.0, 0.70, 0.45)), (1.0, (1.0, 0.55, 0.35))])
    return cols.T.astype(F32)  # (n,3)


def star_field(n, H, W, seed, slope=1.15, fmin=0.02, fmax=4.0, region=None):
    """returns x, y (px), flux, colour(n,3). flux ~ power law (many faint, few bright)."""
    rng = np.random.default_rng(seed)
    if region is None:
        x = rng.random(n) * W
        y = rng.random(n) * H
    else:
        x, y = region(rng, n)
    u = rng.random(n)
    flux = fmin * (1 - u * (1 - (fmin / fmax) ** slope)) ** (-1.0 / slope)
    return x.astype(F32), y.astype(F32), flux.astype(F32), star_colors(n, rng)


def _splat(img, x, y, val):
    """bilinear splat of val(n,3) into img(3,H,W)"""
    H, W = img.shape[1:]
    x0 = np.floor(x).astype(int)
    y0 = np.floor(y).astype(int)
    fx = x - x0
    fy = y - y0
    for dx, dy, w in ((0, 0, (1 - fx) * (1 - fy)), (1, 0, fx * (1 - fy)), (0, 1, (1 - fx) * fy), (1, 1, fx * fy)):
        xi = x0 + dx
        yi = y0 + dy
        ok = (xi >= 0) & (xi < W) & (yi >= 0) & (yi < H)
        idx = yi[ok] * W + xi[ok]
        for c in range(3):
            img[c].reshape(-1)[:] += np.bincount(idx, weights=(val[ok, c] * w[ok]), minlength=H * W).astype(F32)


def render_stars(H, W, x, y, flux, col, atten=None, psf=1.1, bright_thresh=1.2, spike_len=1.0,
                 spikes=True, halo=0.9, scale=1.0):
    """Hi-res star layer (3,H,W) linear.
    atten : optional (H,W) transmittance sampled at star position (dust extinction)
    scale : px scale factor of the target (1.0 = 1200x2400 hi-res image)"""
    if atten is not None:
        xi = np.clip(x.astype(int), 0, W - 1)
        yi = np.clip(y.astype(int), 0, H - 1)
        flux = flux * atten[yi, xi]
    val = col * flux[:, None]
    img = np.zeros((3, H, W), F32)
    faint = flux < bright_thresh
    _splat(img, x[faint], y[faint], val[faint])
    img = blur(img, psf * scale)
    # bright stars: explicit moffat core + halo + spikes
    bi = np.where(~faint)[0]
    for i in bi:
        _bright_star(img, x[i], y[i], flux[i], col[i], scale, spikes, spike_len, halo, psf)
    return img


def _bright_star(img, x, y, flux, col, scale, spikes, spike_len, halo, psf):
    H, W = img.shape[1:]
    L = int(min(260 * scale * spike_len * min(flux, 8) ** 0.5 / 2.0 + 30, 900))
    R = max(int(40 * scale * min(flux, 8) ** 0.4), 16)
    x0, y0 = int(round(x)), int(round(y))
    xa, xb = max(0, x0 - L), min(W, x0 + L + 1)
    ya, yb = max(0, y0 - L), min(H, y0 + L + 1)
    if xb <= xa or yb <= ya:
        return
    yy, xx = np.mgrid[ya:yb, xa:xb].astype(F32)
    dx, dy = xx - x, yy - y
    r = np.sqrt(dx * dx + dy * dy)
    s = psf * scale
    f = min(flux, 40.0)
    core = f * (1 + (r / (1.6 * s)) ** 2) ** -2.2          # moffat
    hal = f * halo * 0.035 * (1 + (r / (9 * s)) ** 2) ** -1.15
    lum = core + hal
    if spikes:
        sp = np.zeros_like(r)
        w = 0.8 * s + 0.0 * r
        for (ux, uy, k) in ((1, 0, 1.0), (0, 1, 1.0)):
            along = np.abs(dx * ux + dy * uy)
            perp = np.abs(-dx * uy + dy * ux)
            sp += k * np.exp(-(perp / (0.9 * s)) ** 2) / (1 + along / (6 * s)) ** 1.35
        sp *= f * 0.20 * np.exp(-(r / (L * 0.9)) ** 2)
        lum = lum + sp
    # blow-out: core goes toward white
    wh = np.clip(core / 3.0, 0, 1)[None]
    patch = (lum[None] * (col[:, None, None] * (1 - 0.55 * wh) + 0.55 * wh)).astype(F32)
    img[:, ya:yb, xa:xb] += patch


def bloom(img, strength=0.12, sigmas=(4, 12, 36), weights=(0.5, 0.3, 0.2), thresh=0.0):
    """soft photographic glow: add blurred copies of the bright part."""
    src = np.maximum(img - thresh, 0)
    acc = np.zeros_like(img)
    for s, w in zip(sigmas, weights):
        small = max(1, int(s // 6))
        sm = src[:, ::small, ::small] if small > 1 else src
        b = blur(sm, s / small)
        if small > 1:
            b = resize(b, img.shape[1], img.shape[2], order=1)
        acc += w * b
    return img + strength * acc


# ----------------------------------------------------------------------------- post
def luma(img):
    return 0.2126 * img[0] + 0.7152 * img[1] + 0.0722 * img[2]


def _aces(x):
    a, b, c, d, e = 2.51, 0.03, 2.43, 0.59, 0.14
    return np.clip((x * (a * x + b)) / (x * (c * x + d) + e), 0, 1)


def srgb(x):
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, 12.92 * x, 1.055 * np.power(x, 1 / 2.4) - 0.055).astype(F32)


def tonemap(lin, exposure=1.0, sat=1.0, black=0.0):
    x = np.maximum(lin * exposure - black, 0)
    y = _aces(x)
    if sat != 1.0:
        l = luma(y)
        y = l + (y - l) * sat
    return srgb(y)


def auto_expose(lin, target=0.17, sat=1.0, black=0.0, lo=0.01, hi=60.0):
    """pick exposure so mean encoded luma == target (bisection on a small copy)."""
    small = lin[:, ::6, ::6]
    for _ in range(18):
        mid = (lo * hi) ** 0.5
        m = luma(tonemap(small, mid, sat, black)).mean()
        if m > target:
            hi = mid
        else:
            lo = mid
    return (lo * hi) ** 0.5


def downsample(enc, H, W):
    """(3,Hh,Wh) -> (3,H,W) Lanczos in encoded space"""
    out = []
    for c in enc:
        im = Image.fromarray(c, mode="F").resize((W, H), Image.LANCZOS)
        out.append(np.asarray(im, dtype=F32))
    return np.stack(out)


def grain(enc, sigma=0.006, seed=7, luma_weight=True):
    rng = np.random.default_rng(seed)
    n = rng.standard_normal(enc.shape[1:]).astype(F32)
    n = ndi.gaussian_filter(n, 0.6) * 1.6
    l = luma(enc)
    w = (0.4 + 0.9 * np.sqrt(np.clip(l, 0, 1))) if luma_weight else 1.0
    chroma = rng.standard_normal(enc.shape).astype(F32) * 0.35
    out = enc + sigma * (n * w)[None] + sigma * 0.5 * ndi.gaussian_filter(chroma, (0, 0.7, 0.7)) * 1.5
    return np.clip(out, 0, 1)


def save_final(enc, outdir, name, quality=82):
    """enc (3,H,W) in 0..1 -> png + webp; returns webp bytes"""
    os.makedirs(outdir, exist_ok=True)
    arr = (np.clip(enc, 0, 1).transpose(1, 2, 0) * 255 + 0.5).astype(np.uint8)
    im = Image.fromarray(arr, "RGB")
    im.save(os.path.join(outdir, name + ".png"), optimize=True)
    p = os.path.join(outdir, name + ".webp")
    im.save(p, "WEBP", quality=quality, method=6)
    return os.path.getsize(p)


def finalize(lin_hi, outdir, name, target=0.17, sat=1.0, black=0.0, grain_sigma=0.006, H=1200, W=600,
             exposure=None, seed=7):
    """hi-res linear (3,2H,2W) -> tonemap -> Lanczos down -> grain -> save. returns (enc, bytes, exposure)"""
    if exposure is None:
        exposure = auto_expose(lin_hi, target, sat, black)
    enc = tonemap(lin_hi, exposure, sat, black)
    enc = downsample(enc, H, W)
    enc = grain(enc, grain_sigma, seed)
    nbytes = save_final(enc, outdir, name)
    return enc, nbytes, exposure


# ----------------------------------------------------------------------------- camera model (shared with Blender)
class Cam:
    """Pinhole camera.  World: X right, Y forward (north), Z up.  Pitched up by `pitch` degrees.
    f is in pixels of a (W,H) image.  rays() -> (dx, dy, dz) world direction (not normalised) per pixel."""

    def __init__(self, W, H, f, pitch_deg):
        self.W, self.H, self.f, self.pitch = W, H, f, np.deg2rad(pitch_deg)

    def scaled(self, s):
        return Cam(int(self.W * s), int(self.H * s), self.f * s, np.rad2deg(self.pitch))

    @property
    def horizon_row(self):
        return self.H / 2 + self.f * np.tan(self.pitch)

    def rays(self, rows=None, cols=None):
        cols = np.arange(self.W, dtype=F32) if cols is None else cols
        rows = np.arange(self.H, dtype=F32) if rows is None else rows
        xc = (cols - self.W / 2) / self.f
        yc = (self.H / 2 - rows) / self.f
        sp, cp = np.sin(self.pitch), np.cos(self.pitch)
        fwd = (cp - yc * sp).astype(F32)       # forward (north) component
        up = (sp + yc * cp).astype(F32)
        return xc.astype(F32), fwd, up          # a (W,), fwd (H,), up (H,)

    def elevation_row(self, elev_deg):
        """image row where an elevation angle (deg) at azimuth 0 appears"""
        return self.H / 2 - self.f * np.tan(np.deg2rad(elev_deg) - self.pitch)


def save_png(lin_or_enc, path, enc=False):
    a = lin_or_enc
    if a.shape[0] == 3:
        a = a.transpose(1, 2, 0)
    if not enc:
        a = srgb(np.clip(a, 0, 1))
    Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8), "RGB").save(path)


def tone_hue(lin, exposure=1.0, white_mix=0.30, toe=1.0, sat=1.0):
    """hue-preserving filmic: shoulder applied to the max channel, highlights bleed toward white, linear -> sRGB."""
    x = np.maximum(lin * exposure, 0)
    m = x.max(0) + 1e-9
    f = 1.0 - np.exp(-m)
    f = f ** toe if toe != 1.0 else f
    y = x * (f / m)[None]
    if sat != 1.0:
        l = luma(y)
        y = l + (y - l) * sat
    w = (white_mix * f ** 3)[None]
    y = y * (1 - w) + f[None] * w
    return srgb(np.clip(y, 0, 1))


def auto_expose_hue(lin, target=0.17, **kw):
    small = lin[:, ::6, ::6]
    lo, hi = 0.01, 200.0
    for _ in range(20):
        mid = (lo * hi) ** 0.5
        if luma(tone_hue(small, mid, **kw)).mean() > target:
            hi = mid
        else:
            lo = mid
    return (lo * hi) ** 0.5
