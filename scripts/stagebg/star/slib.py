"""slib - shared toolkit for the 'dying stars' family (planetary nebulae, supernova remnant).

Hi-res working frame is 1200 x 2400 (final master is 600 x 1200, Lanczos downsampled).
All images are float32 linear light; an emission image is (3,H,W).

Building blocks
  frame        H, W, XX, YY, ecoords()                elliptical / rotated coordinate frames
  noise        fnoise (vol.py), lognorm(), warp_field(), polar_noise()/sample_polar()
  shapes       shell() limb-brightened spherical shell column, smooth_sqrt()
  lines        thin_lines()  constant-width contour lines of a noise field (tangled filaments)
  knots        stamp_comets() cometary knots with tails pointing away from a centre
  stars        starfield()  power-law field + aligned diffraction spikes;  galaxies()
  sky          sky_background()  faint cirrus + gradient
  post         clarity(), finish()
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import numpy as np
from scipy import ndimage as ndi
from PIL import Image
from vol import (fnoise, blur, resize, ramp, smoothstep, Timer, star_colors, luma, tonemap, auto_expose,
                 downsample, F32)

H, W = 2400, 1200
OUTDIR = os.path.normpath(os.path.join(HERE, '..', 'out'))
WORK = os.path.join(OUTDIR, 'work', 'star')
YY, XX = np.mgrid[0:H, 0:W].astype(F32)

# ion colours (linear RGB, unit-ish). HOO-style palette consistent with the physics:
# H-alpha deep red, [N II] slightly deeper red, [O III] 500.7 teal-green, He II / H-beta blue, synchrotron blue-white
C_HA = np.array([1.00, 0.095, 0.045], F32)
C_NII = np.array([0.95, 0.045, 0.03], F32)
C_OIII = np.array([0.06, 0.88, 0.66], F32)
C_HEII = np.array([0.18, 0.50, 1.00], F32)
C_SYN = np.array([0.42, 0.55, 1.00], F32)


def col(c, m):
    """colour vector c (3,) times map m (H,W) -> (3,H,W)"""
    return c[:, None, None] * m[None]


# ----------------------------------------------------------------------------- coordinates
def ecoords(cx, cy, a, b, th, wx=None, wy=None):
    """elliptical radius rho (1 on the ellipse a x b rotated by th) and angle phi in that frame."""
    x = XX - cx
    y = YY - cy
    if wx is not None:
        x = x + wx
        y = y + wy
    c, s = np.cos(th), np.sin(th)
    u = (c * x + s * y) / a
    v = (-s * x + c * y) / b
    return np.sqrt(u * u + v * v).astype(F32), np.arctan2(v, u).astype(F32)


def warp_field(seed, amp, fmin, fmax, beta=2.4):
    """(dx,dy) in hi-res px: smooth domain warp"""
    dx = fnoise((H, W), beta, seed, fmin=fmin, fmax=fmax) * amp
    dy = fnoise((H, W), beta, seed + 1, fmin=fmin, fmax=fmax) * amp
    return dx.astype(F32), dy.astype(F32)


def lognorm(seed, sigma, fmin, fmax, beta=2.4, aniso=None, rot=None):
    """exp(sigma * n): intermittent, positive structure with unit-ish median"""
    n = fnoise((H, W), beta, seed, fmin=fmin, fmax=fmax, aniso=aniso, rot=rot)
    return np.exp(sigma * np.clip(n, -3.2, 3.2)).astype(F32)


def smooth_sqrt(x, k):
    return np.sqrt(0.5 * (x + np.sqrt(x * x + k * k)))


def shell(rho, ro, ri, soft=0.02):
    """column density through a thick spherical shell (outer ro, inner ri), limb-brightened, peak ~1."""
    k = soft
    so = smooth_sqrt(ro * ro - rho * rho, k)
    si = smooth_sqrt(ri * ri - rho * rho, k)
    out = so - si
    return (out / max(np.sqrt(ro * ro - ri * ri), 1e-3)).astype(F32)


def gring(rho, r0, w):
    return np.exp(-((rho - r0) / w) ** 2).astype(F32)


# ----------------------------------------------------------------------------- polar noise
def polar_noise(seed, R=512, P=4096, beta=2.2, aniso=(10.0, 1.0), fmin=0.0, fmax=0.5):
    """noise on a (rho, phi) grid, periodic in phi. aniso>1 on axis 0 = features long along rho (radial streaks)."""
    return fnoise((R, P), beta, seed, fmin=fmin, fmax=fmax, aniso=aniso)


def sample_polar(field, rho, phi, rmax):
    R, P = field.shape
    ri = np.clip(rho / rmax, 0, 0.9999) * (R - 1)
    pi_ = (phi + np.pi) / (2 * np.pi) * P
    return ndi.map_coordinates(field, [ri, pi_], order=1, mode='grid-wrap').astype(F32)


# ----------------------------------------------------------------------------- thin lines (filaments)
def thin_lines(n, width, gmin=None):
    """Constant-width lines along the zero contour of a smooth noise field n.
    distance-to-contour estimate d = |n| / |grad n|; line = exp(-(d/width)^2)."""
    gy, gx = np.gradient(n)
    g = np.sqrt(gx * gx + gy * gy)
    gm = np.percentile(g, 8) if gmin is None else gmin
    d = np.abs(n) / np.maximum(g, gm)
    return np.exp(-(d / width) ** 2).astype(F32)


# ----------------------------------------------------------------------------- comets / knots
def stamp_comets(xs, ys, dxs, dys, head_sigma, tail_len, head_amp, tail_amp, shape_hw=None, absorb_amp=0.0):
    """Cometary knots. Returns (head, tail, absorb) maps (H,W).
    (dxs,dys): unit vector pointing from knot AWAY from the star (tails go this way). Per-knot arrays."""
    head = np.zeros((H, W), F32)
    tail = np.zeros((H, W), F32)
    absb = np.zeros((H, W), F32)
    n = len(xs)
    for i in range(n):
        L = tail_len[i]
        hs = head_sigma[i]
        R = int(L * 1.25 + hs * 4 + 4)
        x0, y0 = int(round(xs[i])), int(round(ys[i]))
        xa, xb = max(0, x0 - R), min(W, x0 + R + 1)
        ya, yb = max(0, y0 - R), min(H, y0 + R + 1)
        if xb <= xa or yb <= ya:
            continue
        gy, gx = np.mgrid[ya:yb, xa:xb].astype(F32)
        ddx, ddy = gx - xs[i], gy - ys[i]
        t = ddx * dxs[i] + ddy * dys[i]        # along tail (+ away from star)
        s = -ddx * dys[i] + ddy * dxs[i]       # across
        # head: bright, slightly crescent facing the star (t<0 side brighter)
        hr2 = (t / (1.25 * hs)) ** 2 + (s / hs) ** 2
        hd = np.exp(-0.5 * hr2) * (1.0 + 0.55 * np.tanh(-t / hs))
        head[ya:yb, xa:xb] += head_amp[i] * np.maximum(hd, 0)
        tpos = np.maximum(t, 0)
        wid = hs * (1.0 + 0.25 * tpos / L)
        tl = np.exp(-tpos / L) * np.exp(-0.5 * (s / wid) ** 2) * (t > -hs * 0.5)
        tail[ya:yb, xa:xb] += tail_amp[i] * tl * smoothstep(-hs, hs * 1.5, t)
        if absorb_amp > 0:
            sh = np.exp(-np.maximum(t - hs, 0) / (L * 1.3)) * np.exp(-0.5 * (s / (hs * 1.1)) ** 2) * (t > hs * 0.3)
            absb[ya:yb, xa:xb] += absorb_amp * sh
    return head, tail, absb


# ----------------------------------------------------------------------------- stars
def _psf_profile(r2, sig, wing=0.06, alpha=2.6):
    core = np.exp(-r2 / (2 * sig * sig))
    wings = (1 + r2 / (alpha * sig) ** 2) ** -2.1
    return (1 - wing) * core + wing * wings


def starfield(seed, n_faint=26000, n_mid=900, bright=None, slope=1.25, fmin=0.012, fmax=3.0, sig=1.35,
              density=None, spike_angle=np.deg2rad(45.0), n_super=7, atten=None, region_boost=None, spike_flux=14.0):
    """returns (3,H,W) linear star light.
    flux = peak amplitude of the star profile. Power law N(>f) ~ f^-slope between fmin..fmax (clumped by density).
    `bright`: optional list of explicit (fx, fy, flux, (r,g,b)) in frame fractions."""
    rng = np.random.default_rng(seed)
    n = n_faint + n_mid
    if density is not None:
        d = density.astype(np.float64).ravel()
        d /= d.sum()
        idx = rng.choice(d.size, size=n, p=d)
        ys, xs = np.divmod(idx, W)
        xs = xs + rng.random(n)
        ys = ys + rng.random(n)
    else:
        xs = rng.random(n) * W
        ys = rng.random(n) * H
    u = rng.random(n)
    a, b = fmin ** -slope, fmax ** -slope
    flux = (a - u * (a - b)) ** (-1.0 / slope)
    cols = star_colors(n, rng)
    if atten is not None:
        xi = np.clip(xs.astype(int), 0, W - 1)
        yi = np.clip(ys.astype(int), 0, H - 1)
        flux = flux * atten[yi, xi]
    img = np.zeros((3, H, W), F32)
    # --- faint: bilinear splat then gaussian
    thr = 0.55
    fa = flux < thr
    _splat(img, xs[fa], ys[fa], cols[fa] * (flux[fa] * 2 * np.pi * sig * sig)[:, None])
    img = np.stack([ndi.gaussian_filter(c, sig, mode='constant') for c in img])
    # --- medium: analytic stamps (psf wings)
    mid = np.where(~fa & (flux < 2.2))[0]
    for i in mid:
        _stamp(img, xs[i], ys[i], flux[i], cols[i], sig, spikes=False)
    # --- bright: spikes
    br = np.where(flux >= 2.2)[0]
    for i in br:
        _stamp(img, xs[i], ys[i], flux[i], cols[i], sig, spikes=flux[i] > spike_flux, ang=spike_angle, spike_gain=0.7)
    if bright:
        for b_ in bright:
            fx, fy, f, c = b_[:4]
            sg = b_[4] if len(b_) > 4 else 1.0          # 0 = halo only, no spikes
            _stamp(img, fx * W, fy * H, f, np.array(c, F32), sig, spikes=sg > 0, ang=spike_angle, spike_gain=sg)
    return img


def _splat(img, x, y, val):
    x0 = np.floor(x).astype(int)
    y0 = np.floor(y).astype(int)
    fx = x - x0
    fy = y - y0
    for dx, dy, w in ((0, 0, (1 - fx) * (1 - fy)), (1, 0, fx * (1 - fy)), (0, 1, (1 - fx) * fy), (1, 1, fx * fy)):
        xi, yi = x0 + dx, y0 + dy
        ok = (xi >= 0) & (xi < W) & (yi >= 0) & (yi < H)
        idx = yi[ok] * W + xi[ok]
        for c in range(3):
            img[c].reshape(-1)[:] += np.bincount(idx, weights=val[ok, c] * w[ok], minlength=H * W).astype(F32)


def _stamp(img, x, y, f, color, sig, spikes=False, ang=0.0, spike_gain=1.0):
    ff = min(f, 60.0)
    R = int(min(max(sig * 7 * (ff ** 0.33), 12), 90))
    if spikes:
        L = int(min(45 * ff ** 0.55 + 40, 420))
    else:
        L = 0
    RR = max(R, L)
    x0, y0 = int(round(x)), int(round(y))
    xa, xb = max(0, x0 - RR), min(W, x0 + RR + 1)
    ya, yb = max(0, y0 - RR), min(H, y0 + RR + 1)
    if xb <= xa or yb <= ya:
        return
    gy, gx = np.mgrid[ya:yb, xa:xb].astype(F32)
    dx, dy = gx - x, gy - y
    r2 = dx * dx + dy * dy
    prof = _psf_profile(r2, sig, wing=0.05 + 0.02 * min(ff, 10))
    lum = f * prof
    rr_ = np.sqrt(r2)
    if f > 1.2 and not spikes:
        RR = max(RR, 70)
        xa, xb = max(0, x0 - RR), min(W, x0 + RR + 1)
        ya, yb = max(0, y0 - RR), min(H, y0 + RR + 1)
        gy, gx = np.mgrid[ya:yb, xa:xb].astype(F32)
        dx, dy = gx - x, gy - y
        r2 = dx * dx + dy * dy
        prof = _psf_profile(r2, sig, wing=0.05 + 0.02 * min(ff, 10))
        lum = f * prof
    if f > 1.2:                                         # soft glow halo of bright stars (two scales)
        lum = lum + f * 0.010 * (1 + r2 / (7 * sig) ** 2) ** -1.25 + f * 0.0035 * (1 + r2 / (22 * sig) ** 2) ** -1.4
    if spikes:
        c, s = np.cos(ang), np.sin(ang)
        sp = np.zeros_like(r2)
        for (ux, uy) in ((c, s), (-s, c)):
            along = np.abs(dx * ux + dy * uy)
            perp = np.abs(-dx * uy + dy * ux)
            sp += np.exp(-(perp / (0.75 * sig)) ** 2) / (1 + along / (5 * sig)) ** 1.5
        sp *= 0.16 * ff * spike_gain * np.exp(-(np.sqrt(r2) / (L * 0.85 * (0.6 + 0.4 * min(spike_gain, 1.2)))) ** 2)
        lum = lum + sp
    lum = lum * np.clip(1 - np.sqrt(r2) / (RR + 1.0), 0, 1) ** 1.5 if False else lum
    taper = np.clip(1.0 - r2 / float(RR * RR), 0, 1) ** 2 if f > 1.2 else 1.0
    lum = lum * taper
    wh = np.clip(prof * f / 3.0, 0, 1)                    # saturated core -> white
    cc = color[:, None, None] * (1 - 0.6 * wh[None]) + 0.6 * wh[None]
    img[:, ya:yb, xa:xb] += (lum[None] * cc).astype(F32)


def galaxies(seed, n, fmin_y=0.0, fmax_y=1.0, amp=(0.05, 0.5), size=(2.0, 7.0), keepout=None):
    """tiny distant galaxies: elliptical sersic-ish smudges with random orientation. (3,H,W)"""
    rng = np.random.default_rng(seed)
    img = np.zeros((3, H, W), F32)
    for i in range(n):
        x = rng.random() * W
        y = (fmin_y + rng.random() * (fmax_y - fmin_y)) * H
        a = size[0] + (size[1] - size[0]) * rng.random() ** 2
        q = 0.25 + 0.75 * rng.random()
        th = rng.random() * np.pi
        A = amp[0] + (amp[1] - amp[0]) * rng.random() ** 2
        R = int(a * 5) + 3
        x0, y0 = int(x), int(y)
        xa, xb = max(0, x0 - R), min(W, x0 + R + 1)
        ya, yb = max(0, y0 - R), min(H, y0 + R + 1)
        if xb <= xa or yb <= ya:
            continue
        gy, gx = np.mgrid[ya:yb, xa:xb].astype(F32)
        dx, dy = gx - x, gy - y
        c, s = np.cos(th), np.sin(th)
        u = (c * dx + s * dy)
        v = (-s * dx + c * dy) / q
        r = np.sqrt(u * u + v * v) / a
        n_ = 1.0 + 2.5 * rng.random()
        prof = np.exp(-(r ** (1.0 / n_)) * 3.2)
        warm = rng.random()
        cc = np.array([1.0, 0.85 + 0.1 * warm, 0.65 + 0.3 * (1 - warm)], F32)
        img[:, ya:yb, xa:xb] += (A * prof)[None] * cc[:, None, None]
    return img


# ----------------------------------------------------------------------------- sky
def sky_background(seed, level=0.0035, cirrus=0.35):
    """faint sky glow with a slight colour gradient and extremely faint galactic cirrus (brownish dust, reddish scatter)."""
    yy = YY / H
    xx = XX / W
    base = level * (0.85 + 0.25 * yy + 0.10 * xx)
    sky = np.stack([base * 0.92, base * 1.0, base * 1.22]).astype(F32)
    c1 = fnoise((H, W), 3.0, seed, fmin=1 / 900, fmax=1 / 25)
    c2 = fnoise((H, W), 2.2, seed + 1, fmin=1 / 300, fmax=1 / 6, aniso=(2.5, 1.0), rot=0.7)
    cir = np.exp(0.9 * np.clip(c1, -3, 3) + 0.45 * np.clip(c2, -3, 3))
    cir = (cir / cir.mean() - 1.0).clip(0, None)
    sky = sky + col(np.array([0.78, 0.55, 0.62], F32), cirrus * level * 0.9 * cir)
    return sky


# ----------------------------------------------------------------------------- post
def clarity(lin, sigma=26.0, amount=0.35, floor=1e-4, mask=None):
    """local-contrast boost in log space (what astrophotographers do with wavelets / unsharp on luminance)."""
    L = luma(lin)
    Lb = blur(L, sigma)
    ratio = ((L + floor) / (Lb + floor)) ** amount
    if mask is not None:
        ratio = 1 + (ratio - 1) * mask
    return lin * ratio[None]


def vignette(lin, strength=0.22):
    fx = (XX / W - 0.5) * 2
    fy = (YY / H - 0.42) * 2
    r2 = fx * fx * 0.9 + fy * fy * 0.45
    return lin * (1 - strength * np.clip(r2, 0, 1.4))[None]


def calm(lin, start=0.50, floor=0.40):
    """darken the lower part (block stack zone) smoothly"""
    fy = YY[:, :1] / H
    m = 1.0 - (1.0 - floor) * smoothstep(start, 1.0, fy)
    return lin * m[None]


def bloom_soft(lin, thresh=0.5, strength=0.14, sigmas=(3, 9, 28), weights=(0.45, 0.33, 0.22)):
    src = np.maximum(lin - thresh, 0)
    acc = np.zeros_like(lin)
    for s, w in zip(sigmas, weights):
        k = max(1, int(s // 4))
        sm = src[:, ::k, ::k]
        b = blur(sm, s / k)
        if k > 1:
            b = resize(b, H, W, order=1)
        acc += w * b
    return lin + strength * acc


def finish(lin, sid, target=0.125, sat=1.12, grain_sigma=0.0035, exposure=None, seed=11, black=0.0, lift=0.012):
    """linear hi-res -> exposure -> tonemap -> Lanczos -> subtle grain -> out/<sid>.png.
    `lift` raises the very darkest values a touch so blacks are deep but not crushed."""
    if exposure is None:
        exposure = auto_expose(lin, target, sat, black)
    enc = tonemap(lin, exposure, sat, black)
    enc = downsample(enc, 1200, 600)
    # gentle film-like toe lift (keeps blacks from crushing, preserves colour)
    enc = enc * (1 - lift) + lift * np.array([0.55, 0.78, 1.0], F32)[:, None, None] * 0.55 * (1 - enc)
    rng = np.random.default_rng(seed)
    g = ndi.gaussian_filter(rng.standard_normal(enc.shape[1:]).astype(F32), 0.55)
    g /= g.std()
    l = luma(enc)
    gw = 0.25 + 0.75 * np.sqrt(np.clip(l * 2.5, 0, 1))      # grain only really shows in lit areas (bytes!)
    enc = np.clip(enc + grain_sigma * (g * gw)[None], 0, 1)
    arr = (enc.transpose(1, 2, 0) * 255 + 0.5).astype(np.uint8)
    os.makedirs(OUTDIR, exist_ok=True)
    p = os.path.join(OUTDIR, sid + '.png')
    Image.fromarray(arr, 'RGB').save(p, optimize=True)
    return p, exposure


# ----------------------------------------------------------------------------- LIC threads (thin tangled filaments)
def _gather(a, px, py):
    """bilinear gather of array a (h,w) at float coords, clamped"""
    h, w = a.shape
    x0 = np.floor(px).astype(np.int32)
    y0 = np.floor(py).astype(np.int32)
    fx = (px - x0).astype(F32)
    fy = (py - y0).astype(F32)
    x0c = np.clip(x0, 0, w - 1)
    x1c = np.clip(x0 + 1, 0, w - 1)
    y0c = np.clip(y0, 0, h - 1)
    y1c = np.clip(y0 + 1, 0, h - 1)
    return (a[y0c, x0c] * (1 - fx) * (1 - fy) + a[y0c, x1c] * fx * (1 - fy) +
            a[y1c, x0c] * (1 - fx) * fy + a[y1c, x1c] * fx * fy)


def vector_field(seed, fmin, fmax, bias=None, bias_w=0.0, beta=2.6, curl_mix=0.0):
    """smooth unit vector field (vx,vy) at hi-res; optional bias field (bx,by) blended with weight bias_w"""
    vx = fnoise((H, W), beta, seed, fmin=fmin, fmax=fmax)
    vy = fnoise((H, W), beta, seed + 1, fmin=fmin, fmax=fmax)
    if bias is not None:
        vx = vx * (1 - bias_w) + bias[0] * bias_w * 1.4
        vy = vy * (1 - bias_w) + bias[1] * bias_w * 1.4
    n = np.sqrt(vx * vx + vy * vy) + 1e-3
    return (vx / n).astype(F32), (vy / n).astype(F32)


def lic_threads(seed, vx, vy, density, L, p, amp_sigma=0.8, ds=1.0, taper=0.65, stride=2):
    """Sparse random seeds smeared along the streamlines of (vx,vy): each seed becomes a thin thread of length ~2*L*ds*stride px.
    computed at 1/stride resolution, returned at full resolution. Threads cross, branch, curl: tangled filaments."""
    h, w = H // stride, W // stride
    dxv = vx[::stride, ::stride].copy()
    dyv = vy[::stride, ::stride].copy()
    rng = np.random.default_rng(seed)
    dens = density[::stride, ::stride]
    seeds = ((rng.random((h, w)) < p * dens) * np.exp(amp_sigma * rng.standard_normal((h, w)))).astype(F32)
    out = seeds.copy()
    yy, xx = np.mgrid[0:h, 0:w].astype(F32)
    for sgn in (1.0, -1.0):
        px, py = xx.copy(), yy.copy()
        for i in range(1, L + 1):
            ax = _gather(dxv, px, py)
            ay = _gather(dyv, px, py)
            px += sgn * ax * ds
            py += sgn * ay * ds
            wgt = 1.0 if i < taper * L else 0.5 * (1 + np.cos(np.pi * (i - taper * L) / ((1 - taper) * L)))
            out += wgt * _gather(seeds, px, py)
    big = ndi.zoom(out, stride, order=1)[:H, :W]
    return big.astype(F32)


# ----------------------------------------------------------------------------- worms: branching curved threads
def worm_layer(seed, n, dens, step=3.0, len_med=160.0, len_sig=0.55, curv_std=1 / 110.0, curv_corr=60.0,
               width=(2, 4), branch_p=0.010, branch_gen=2, field=None, field_w=0.0, inten=(0.35, 1.0),
               dens_gate=0.9, fade_pow=0.6, blur_s=0.8, max_steps=400, steer=0.08):
    """Random-walk curved threads with persistent curvature, tapered ends and side branches.
    dens (H,W) 0..1: where threads start, and (dens_gate) how strongly they fade where it is low.
    field=(vx,vy): preferred direction, field_w how hard threads follow it."""
    from PIL import ImageDraw
    rng = np.random.default_rng(seed)
    img = Image.new('F', (W, H), 0.0)
    d = ImageDraw.Draw(img)
    st = 8
    dsm = dens[::st, ::st].astype(np.float64)
    p = dsm.ravel() / dsm.sum()
    idx = rng.choice(p.size, n, p=p)
    sy, sx = np.divmod(idx, dsm.shape[1])
    sx = sx * st + rng.random(n) * st
    sy = sy * st + rng.random(n) * st
    stack = []
    for i in range(n):
        th0 = rng.random() * 2 * np.pi
        if field is not None:
            xi, yi = int(min(sx[i], W - 1)), int(min(sy[i], H - 1))
            th0 = np.arctan2(field[1][yi, xi], field[0][yi, xi]) + (0.0 if rng.random() < 0.5 else np.pi) + rng.normal(0, 0.5)
        L = len_med * np.exp(len_sig * rng.standard_normal())
        stack.append((sx[i], sy[i], th0, L, rng.uniform(*width), rng.uniform(*inten), 0))
    corr = np.exp(-step / curv_corr)
    sig = np.sqrt(1 - corr * corr) * curv_std
    while stack:
        x, y, th, L, wd, amp, gen = stack.pop()
        kap = rng.normal(0, curv_std)
        ns = int(min(L / step, max_steps))
        for s in range(ns):
            kap = kap * corr + sig * rng.standard_normal()
            th += kap * step
            if field is not None and field_w > 0:
                xi, yi = int(min(max(x, 0), W - 1)), int(min(max(y, 0), H - 1))
                ft = np.arctan2(field[1][yi, xi], field[0][yi, xi])
                dt = (ft - th + np.pi / 2) % np.pi - np.pi / 2
                th += field_w * dt * steer
            x2 = x + np.cos(th) * step
            y2 = y + np.sin(th) * step
            if not (-30 < x2 < W + 30 and -30 < y2 < H + 30):
                break
            xi, yi = int(min(max(x2, 0), W - 1)), int(min(max(y2, 0), H - 1))
            env = (np.sin(np.pi * (s + 0.5) / ns)) ** fade_pow
            g = (1 - dens_gate) + dens_gate * min(1.0, dens[yi, xi] * 1.6)
            val = amp * env * g
            if val > 0.01:
                w_ = max(1, int(round(wd * (0.55 + 0.45 * env))))
                d.line([(x, y), (x2, y2)], fill=float(val), width=w_)
            x, y = x2, y2
            if gen < branch_gen and rng.random() < branch_p:
                off = rng.choice([-1, 1]) * rng.uniform(0.35, 1.0)
                stack.append((x, y, th + off, max(L * rng.uniform(0.15, 0.5), 30.0), wd * 0.75, amp * 0.8, gen + 1))
    a = np.asarray(img, dtype=F32)
    return ndi.gaussian_filter(a, blur_s) if blur_s > 0 else a


def exposure_for(neb, pct=98.5, target=0.74, sat=1.2, thr_frac=0.02):
    """exposure such that the `pct` percentile of the nebula's own (non-star) luminance lands at `target` after the tonemap.
    Keeps the bright core from blowing to white while the mean-luma rule is satisfied by faint structure."""
    L = luma(neb)
    top = L[: int(H * 0.62)]
    m = top > thr_frac * top.max()
    v = float(np.percentile(top[m], pct))
    lo, hi = 0.01, 100.0
    for _ in range(40):
        mid = (lo * hi) ** 0.5
        g = np.full((3, 1, 1), v, F32)
        y = luma(tonemap(g, mid, 1.0, 0.0)).mean()
        if y > target:
            hi = mid
        else:
            lo = mid
    return (lo * hi) ** 0.5
