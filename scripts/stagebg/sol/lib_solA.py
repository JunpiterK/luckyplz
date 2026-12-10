# -*- coding: utf-8 -*-
"""Batch solA helpers (s024 Mars, s028 Io, s034 Saturn backlit, s036 Neptune, s043 comet, s048 Titan,
s052 Uranus, s058 Pluto+Charon). Everything the scenes share lives here.

* crater_field()  - power-law crater population on an equirectangular map (great-circle correct for the
                    large ones, stamped by latitude band for the tiny ones), degradation by age, ejecta
                    rays and wind streaks. Returns height (texels) + log-albedo modifier.
* sphere orientation helper for the family's Blender runner (bl_scene.py is only *run*, never edited)
* analytic limb haze, planet-aligned ring drawing, comet dust-tail particle simulation, finish.
"""
import os, sys, math, json, subprocess
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import lib                                    # read-only family module
from lib import W, H, S, norm, luma, smoothstep, blur, Cam
ROOT = lib.ROOT
OUTDIR = lib.OUTDIR
WORK = os.path.join(OUTDIR, 'work', 'solA')
TEX = os.path.join(WORK, 'tex')
os.makedirs(TEX, exist_ok=True)
sys.path.insert(0, os.path.join(ROOT, 'scripts', 'blender'))
import planet_textures as pt                  # noqa: E402  (only its noise helpers are used)

LUMA = np.array([0.2126, 0.7152, 0.0722], np.float32)
PI = math.pi


def work(name):
    return os.path.join(WORK, name)


def tpath(name):
    return os.path.join(TEX, name)


def fbm(shape, base=4, octs=6, gain=0.5, seed=0, stretch=1.0):
    return pt._sz_fbm(shape, base, octs, gain, seed, stretch)


def sstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def save_rgb(a, name):
    a = np.clip(a, 0, 1)
    Image.fromarray((a * 255 + 0.5).astype(np.uint8), 'RGB').save(tpath(name))
    return tpath(name)


def save_h16(hgt_texels, name, hr=48.0):
    """Height in texels -> 16-bit grey (0.5 = datum). Returns path."""
    v = np.clip(0.5 + hgt_texels / (2.0 * hr), 0, 1)
    Image.fromarray((v * 65535 + 0.5).astype(np.uint16)).save(tpath(name))
    return tpath(name)


def bump_strength(width, hr=48.0, radius=1.0, gain=1.0):
    """strength*distance product so the bump node reproduces the true slope of the height map."""
    texel = 2 * PI * radius / width
    return 2.0 * hr * texel * gain


# ----------------------------------------------------------------------------- sphere orientation
BL_A_SIGN = 1.0          # set by calibration (see calibrate())
BL_A0 = 0.0


def local_vec(lon_deg, lat_deg):
    """Blender-local unit vector of the texel at (lon, lat) for the UV sphere mapping (calibrated)."""
    a = BL_A0 + BL_A_SIGN * math.radians(lon_deg)
    la = math.radians(lat_deg)
    return np.array([math.cos(la) * math.cos(a), math.cos(la) * math.sin(a), math.sin(la)])


def orient(cam, lon0, lat0, roll_deg=0.0, toward=None):
    """Euler (deg, Blender XYZ) for a sphere so the surface point (lon0, lat0) faces the camera and the north
    pole leans toward the viewer by lat0, with north pointing `roll_deg` clockwise from screen-up."""
    from scipy.spatial.transform import Rotation as Rot
    c = -cam.fwd if toward is None else np.asarray(toward, np.float64)      # planet -> camera
    r_ = math.radians(roll_deg)
    un = math.cos(r_) * cam.up + math.sin(r_) * cam.right
    s0 = math.sin(math.radians(lat0)); c0 = math.cos(math.radians(lat0))
    p = s0 * c + c0 * un
    xw = (c - s0 * p) / max(c0, 1e-6)
    yw = np.cross(p, xw)
    a0 = BL_A0 + BL_A_SIGN * math.radians(lon0)
    xl = np.array([math.cos(a0), math.sin(a0), 0.0])
    zl = np.array([0.0, 0.0, 1.0])
    yl = np.cross(zl, xl)
    Mw = np.stack([xw, yw, p], 1)
    Ml = np.stack([xl, yl, zl], 1)
    M = Mw @ Ml.T
    return Rot.from_matrix(M).as_euler('xyz', degrees=True).tolist()


# ----------------------------------------------------------------------------- blender
def run_bl(cfg, tag, timeout=2400):
    os.makedirs(WORK, exist_ok=True)
    cp = work('cfg_%s.json' % tag)
    cfg['out'] = work('render_%s.npy' % tag)
    if os.path.exists(cfg['out']):
        os.remove(cfg['out'])
    json.dump(cfg, open(cp, 'w'))
    cmd = [lib.BLENDER, '-b', '--factory-startup', '-P', os.path.join(HERE, 'bl_scene.py'), '--', cp]
    for attempt in range(2):
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
        if os.path.exists(cfg['out']) and r.returncode == 0:
            return np.load(cfg['out']).astype(np.float32)
        sys.stderr.write((r.stdout or '')[-2000:] + (r.stderr or '')[-1500:])
    raise RuntimeError('blender failed: ' + tag)


def ortho_cam(d, roll, ow, cy_frac, cx_frac=0.5):
    c0 = Cam(np.asarray(d) * 60, (0, 0, 0), up=(0, 0, 1), roll=roll, ortho_w=ow, vfov=1.0)
    oh = ow * H / W
    shift = -c0.up * (1 - 2 * cy_frac) * (oh / 2) + c0.right * (1 - 2 * cx_frac) * (ow / 2)
    cam = Cam(np.asarray(d) * 60 + shift, np.asarray(d) * 60 + shift + c0.fwd * 60, up=c0.up, ortho_w=ow, vfov=1.0)
    cam.right, cam.up = c0.right, c0.up
    return cam


def screen_to_world(cam, fx, fy, depth=0.0):
    """Ortho camera: world point at frame fraction (fx from left, fy from top) lying `depth` toward the viewer
    from the plane through the world origin."""
    ow = cam.ortho_w
    oh = ow * H / W
    p0 = cam.pos + cam.fwd * 60                       # point on the optical axis at the origin plane
    return p0 + cam.right * ((fx - 0.5) * ow) + cam.up * ((0.5 - fy) * oh) - cam.fwd * depth


def world_to_px(cam, p):
    """Ortho camera: world point -> (x, y) pixel in the supersampled frame, and depth (positive = toward viewer)."""
    ow = cam.ortho_w
    oh = ow * H / W
    d = np.asarray(p, np.float64) - (cam.pos + cam.fwd * 60)
    x = (d @ cam.right) / ow + 0.5
    y = 0.5 - (d @ cam.up) / oh
    return x * W * S, y * H * S, -(d @ cam.fwd)


def px_per_unit(cam):
    return W * S / cam.ortho_w


# ----------------------------------------------------------------------------- craters
def _prof(d, r, age, cplx, tr, dep0=0.21):
    """Height profile (texels) of one crater at normalised distance d (1 = rim crest)."""
    fr = 1.0 - age
    ratio = dep0 if not cplx else max(0.045, dep0 * (tr / r) ** 0.38)
    D = ratio * 2 * r * (1.0 - 0.72 * age)
    rimh = 0.052 * 2 * r * (1.0 - 0.9 * age) * (0.75 if cplx else 1.0)
    x = np.minimum(d, 1.0)
    if not cplx:
        bowl = -D * np.maximum(1 - x * x, 0) ** (1.0 + 0.35 * age)
        # flat-ish small floor for degraded ones
        bowl = np.where(d < 1, bowl, 0.0)
    else:
        t = np.clip((1 - x * x) / (1 - 0.30), 0, 1)
        bowl = -D * t ** 0.85
        # terraced wall
        wall = (x > 0.55) & (x < 0.98)
        bowl = bowl + wall * 0.055 * D * np.sin((x - 0.55) / 0.43 * 3 * 2 * PI) * fr
        if r > tr * 1.25:
            bowl = bowl + D * (0.30 * fr + 0.1) * np.exp(-(x / 0.10) ** 2)
        bowl = np.where(d < 1, bowl, 0.0)
    rim = np.where(d < 1, rimh * np.exp(-((d - 1) / 0.085) ** 2), rimh * np.maximum(d, 1.0) ** -3.1)
    rim = rim * (d < 3.2)
    return bowl, rim


def crater_field(shape, seed, n_ref=40000, r_ref=4.0, rmax=150.0, b=2.0, tr=26.0, region=None, age_pow=0.8,
                 rays=True, ray_gain=0.55, bright=0.30, streak=0.0, streak_dir=1.0, tiny=True, tiny_n=None,
                 rmin_tiny=1.1, lat_lim=72.0, flat_age=None, dep0=0.21, ray_frac=0.04, floor_dark=0.0, verbose=False):
    """Crater population with cumulative distribution N(>r) = n_ref * (r / r_ref)^-b over the whole sphere
    (r in map texels at the equator). region(lat, lon) -> 0..1 acceptance weight (e.g. fewer on young plains).
    Returns (height_texels, log_albedo_mod)."""
    h, w = shape
    degpx = 360.0 / w
    rs = np.random.default_rng(seed)
    Hh = np.zeros(shape, np.float32)
    A = np.zeros(shape, np.float32)
    # ---- large + medium craters, big first
    n_big = int(n_ref * ((rmax / r_ref) ** -b) * 0 + n_ref)
    u = rs.random(n_big)
    r = (r_ref ** -b - u * (r_ref ** -b - rmax ** -b)) ** (-1.0 / b)
    r = np.sort(r)[::-1]
    lat_all = np.degrees(np.arcsin(rs.uniform(-1, 1, n_big)))
    lon_all = rs.uniform(-180, 180, n_big)
    age_all = rs.random(n_big) ** age_pow
    ray_sel = rs.random(n_big)
    for i in range(n_big):
        ri = float(r[i]); la = float(lat_all[i]); lo = float(lon_all[i])
        if region is not None and rs.random() > region(la, lo):
            continue
        age = float(age_all[i])
        if flat_age is not None:
            age = flat_age(la, lo, age)
        rad = ri * degpx
        ext = rad * (3.0 if ri < 60 else 2.2)
        has_ray = bool(rays and age < 0.14 and ri >= 5.0 and ri < 90 and ray_sel[i] < ray_frac * 4)
        has_streak = bool(streak and ri >= 7.0)
        ext_far = rad * (14.0 if has_ray else (9.0 if has_streak else 0.0))
        ext = max(ext, ext_far)
        if abs(la) + ext > 86.0:
            continue
        y0 = max(0, int((90 - (la + ext)) / 180 * h)); y1 = min(h, int((90 - (la - ext)) / 180 * h) + 1)
        cosl = math.cos(math.radians(min(89.0, abs(la) + ext)))
        xext = min(180.0, ext / max(cosl, 0.05))
        xs0 = int(math.floor((lo - xext + 180) / 360 * w)); xs1 = int(math.ceil((lo + xext + 180) / 360 * w)) + 1
        if xs1 - xs0 >= w:
            xs0, xs1 = 0, w
        ys = np.arange(y0, y1); xs = np.arange(xs0, xs1)
        xm = np.mod(xs, w)
        lag = np.radians(90.0 - (ys + 0.5) / h * 180.0)[:, None]
        log_ = np.radians(-180.0 + (xs + 0.5) / w * 360.0)[None, :]
        la0, lo0 = math.radians(la), math.radians(lo)
        cd = np.sin(lag) * math.sin(la0) + np.cos(lag) * math.cos(la0) * np.cos(log_ - lo0)
        dist = np.arccos(np.clip(cd, -1, 1))
        d = (dist / math.radians(rad))
        cplx = ri > tr
        bowl, rim = _prof(d, ri, age, cplx, tr, dep0)
        sub = Hh[y0:y1][:, xm]
        wgt = 1 - sstep(0.86, 1.0, d)
        base = float(sub[sub.shape[0] // 2, sub.shape[1] // 2]) if sub.size else 0.0
        sub = sub * (1 - wgt) + (base + bowl) * wgt + rim
        Hh[y0:y1, xm] = sub
        # albedo: fresh craters have bright ejecta / rim, old ones none
        fresh = (1.0 - age) ** 2
        if ri > 2.0:
            amod = bright * fresh * np.exp(-(np.maximum(d, 0.7) / 2.3) ** 2) * (1 - sstep(2.2, 3.0, d))
            amod = amod - floor_dark * (0.4 + 0.6 * age) * (d < 0.85) * (1 - sstep(0.6, 0.85, d)) * min(1.0, ri / 6.0)
            if has_ray:
                # dust/ejecta rays: a few dozen great-circle streaks of random width
                dy_ = (lag - la0)
                dx_ = (log_ - lo0) * math.cos(la0)
                th = np.arctan2(dy_, dx_)
                nray = int(rs.integers(10, 30))
                ang = rs.uniform(-PI, PI, nray)
                wd = rs.uniform(0.02, 0.09, nray)
                amp = rs.uniform(0.3, 1.0, nray)
                rp = np.zeros_like(d)
                for k in range(nray):
                    dth = (th - ang[k] + PI) % (2 * PI) - PI
                    rp = rp + amp[k] * np.exp(-(dth / wd[k]) ** 2)
                rp = np.minimum(rp, 1.2) * (d > 1.1) * np.maximum(d, 1.0) ** -1.25 * (1 - sstep(8.0, 13.5, d))
                amod = amod + ray_gain * (1 - age / 0.14) * rp * 0.8
            if has_streak:
                # wind tail: soft elongated streak downwind (east/west), fading out before the window edge
                dxs = (log_ - lo0) * math.cos(la0) * streak_dir
                dys = (lag - la0)
                Lr = math.radians(rad)
                xr = dxs / Lr
                tail = np.exp(-(dys / (Lr * 0.55)) ** 2) * sstep(0.0, 1.2, xr) * np.exp(-np.maximum(xr, 0) / 3.2) * (1 - sstep(6.5, 8.8, xr))
                amod = amod - streak * tail * (1 - 0.5 * age)
            A[y0:y1, xm] += amod.astype(np.float32)
    if verbose:
        print('  big craters done', n_big)
    # ---- tiny craters: stamped per latitude band (kernel stretched by 1/cos(lat))
    if tiny:
        import scipy.fft as sfft
        n_t = n_ref * (r_ref / rmin_tiny) ** b if tiny_n is None else tiny_n
        bins = np.geomspace(rmin_tiny, r_ref, 5)
        edges = bins
        for bi in range(4):
            r0, r1 = edges[bi], edges[bi + 1]
            rc = math.sqrt(r0 * r1)
            cnt = int(n_ref * ((r0 / r_ref) ** -b - (r1 / r_ref) ** -b)) if tiny_n is None else int(tiny_n / (2 ** bi))
            for lb in np.arange(-lat_lim, lat_lim + 1, 18.0):
                cosb = math.cos(math.radians(lb))
                frac = (math.sin(math.radians(min(lb + 9, 89))) - math.sin(math.radians(max(lb - 9, -89)))) / 2.0
                m = int(cnt * frac)
                if m < 1:
                    continue
                la = np.degrees(np.arcsin(rs.uniform(math.sin(math.radians(lb - 9)), math.sin(math.radians(lb + 9)), m)))
                yy = ((90 - la) / 180 * h).astype(int) % h
                xx = rs.integers(0, w, m)
                amp = (1.0 - 0.75 * rs.random(m) ** 0.8)
                delta = np.zeros(shape, np.float32)
                np.add.at(delta, (yy, xx), amp.astype(np.float32))
                kh = int(math.ceil(rc * 3.2)) * 2 + 1
                kw = int(math.ceil(rc * 3.2 / cosb)) * 2 + 1
                ky = (np.arange(kh) - kh // 2)[:, None]
                kx = (np.arange(kw) - kw // 2)[None, :] * cosb
                d = np.sqrt(ky * ky + kx * kx) / rc
                bowl, rim = _prof(d, rc, 0.35, False, tr, dep0)
                ker = (bowl + rim).astype(np.float32)
                K = np.zeros(shape, np.float32)
                K[:kh, :kw] = ker
                K = np.roll(K, (-(kh // 2), -(kw // 2)), (0, 1))
                Hh += sfft.irfft2(sfft.rfft2(delta) * sfft.rfft2(K), s=shape).astype(np.float32)
    return Hh, A


def _vnoise3(P, seed, table):
    ip = np.floor(P).astype(np.int64)
    f = (P - ip).astype(np.float32)
    f = f * f * (3 - 2 * f)
    out = 0.0
    for dz in (0, 1):
        for dy in (0, 1):
            for dx in (0, 1):
                ix, iy, iz = ip[..., 0] + dx, ip[..., 1] + dy, ip[..., 2] + dz
                hh = ((ix * 73856093) ^ (iy * 19349663) ^ (iz * 83492791) ^ (seed * 374761393)) & 0xFFFFF
                v = table[hh]
                wx = f[..., 0] if dx else 1 - f[..., 0]
                wy = f[..., 1] if dy else 1 - f[..., 1]
                wz = f[..., 2] if dz else 1 - f[..., 2]
                out = out + v * wx * wy * wz
    return out


_TAB = np.random.default_rng(12345).random(1 << 20).astype(np.float32)


def sfbm(shape, f0=3.0, octs=6, gain=0.55, seed=0, low=(512, 1024), lac=2.0):
    """Isotropic fractal noise on the sphere (no polar pinching). f0 = cycles per radian-ish of the first octave.
    Computed on a coarse grid and bicubic-upsampled, so only features broader than ~8 low-res px are real."""
    lh, lw = low
    lat = np.radians(90.0 - (np.arange(lh) + 0.5) / lh * 180.0)[:, None]
    lon = np.radians(-180.0 + (np.arange(lw) + 0.5) / lw * 360.0)[None, :]
    P = np.stack([np.cos(lat) * np.cos(lon), np.cos(lat) * np.sin(lon), np.sin(lat) * np.ones_like(lon)], -1)
    P = np.broadcast_to(P, (lh, lw, 3)).astype(np.float64)
    tot, amp, f, norm_ = 0.0, 1.0, f0, 0.0
    for o in range(octs):
        tot = tot + amp * _vnoise3(P * f + 17.3 * o, seed + 31 * o, _TAB)
        norm_ += amp
        amp *= gain
        f *= lac
    tot = (tot / norm_).astype(np.float32)
    # value noise spans ~0.2..0.8; stretch to ~0..1
    tot = np.clip((tot - 0.5) * 1.55 + 0.5, 0, 1)
    im = Image.fromarray(tot, 'F').resize((shape[1], shape[0]), Image.BICUBIC)
    return np.asarray(im, np.float32)


def fine_relief(shape, seed, amp=1.0, base=700):
    """Regolith-scale roughness (texels): a few octaves from ~6 px down to 1 px."""
    f = fbm(shape, base, 3, 0.55, seed) - 0.5
    g = fbm(shape, base * 3, 2, 0.5, seed + 1) - 0.5
    return (f * 1.6 + g * 1.2) * amp


def ll_grid(shape):
    h, w = shape
    lat = (90.0 - (np.arange(h, dtype=np.float32) + 0.5) / h * 180.0)[:, None] * np.ones((1, w), np.float32)
    lon = (-180.0 + (np.arange(w, dtype=np.float32) + 0.5) / w * 360.0)[None, :] * np.ones((h, 1), np.float32)
    return lat, lon


def gc_deg(lat, lon, la0, lo0):
    la, lo = np.radians(lat), np.radians(lon)
    a0, b0 = math.radians(la0), math.radians(lo0)
    c = np.sin(la) * math.sin(a0) + np.cos(la) * math.cos(a0) * np.cos(lo - b0)
    return np.degrees(np.arccos(np.clip(c, -1, 1)))


def blob(lat, lon, la0, lo0, rla, rlo, rot=0.0, soft=0.4):
    """Smooth elliptical mask (1 inside, 0 outside) in degrees; rot rotates the ellipse (deg, counter-clockwise)."""
    dl = (lon - lo0 + 180) % 360 - 180
    dl = dl * math.cos(math.radians(la0))
    dp = lat - la0
    c, s = math.cos(math.radians(rot)), math.sin(math.radians(rot))
    x = (dl * c + dp * s) / rlo
    y = (-dl * s + dp * c) / rla
    e = np.sqrt(x * x + y * y)
    return 1 - sstep(1.0 - soft, 1.0, e)


# ----------------------------------------------------------------------------- limb haze
def disc_geometry(cam, center_world, radius_world):
    """Ortho camera. Returns (rho, nx, ny, nz) per supersampled pixel: distance from the disc centre in radii
    and the sphere normal components in camera axes (x right, y up, z toward viewer; nz is 0 outside)."""
    cx, cy, _ = world_to_px(cam, center_world)
    rp = radius_world * px_per_unit(cam)
    yy, xx = np.mgrid[0:H * S, 0:W * S].astype(np.float32)
    nx = (xx + 0.5 - cx) / rp
    ny = -(yy + 0.5 - cy) / rp
    rho = np.sqrt(nx * nx + ny * ny)
    nz = np.sqrt(np.clip(1 - rho * rho, 0, 1))
    return rho, nx, ny, nz, (cx, cy, rp)


def sun_cam(cam, to_sun):
    """Sun direction expressed in camera axes (x right, y up, z toward viewer)."""
    s = np.asarray(to_sun, np.float64)
    return np.array([s @ cam.right, s @ cam.up, -(s @ cam.fwd)])


def limb_haze(cam, center, radius, to_sun, color, height, gain_in=0.0, gain_out=1.0, p_in=3.0, wrap=0.15,
              inner_scale=None):
    """Thin atmosphere seen at the limb. Outside the disc: exp(-(rho-1)/height) glow, sunlit side only (with a
    soft falloff past the terminator); inside: (1-mu)^p_in reddening. Returns linear RGB image."""
    rho, nx, ny, nz, g = disc_geometry(cam, center, radius)
    sc = sun_cam(cam, to_sun)
    # for limb pixels outside the disc use the in-plane normal direction
    nxo = nx / np.maximum(rho, 1e-6); nyo = ny / np.maximum(rho, 1e-6)
    inside = rho < 1.0
    nxx = np.where(inside, nx, nxo); nyy = np.where(inside, ny, nyo); nzz = np.where(inside, nz, 0.0)
    lit = np.clip((nxx * sc[0] + nyy * sc[1] + nzz * sc[2]) + wrap, 0, 1) / (1 + wrap)
    lit = lit ** 0.8
    col = np.asarray(color, np.float32)
    out = np.zeros((H * S, W * S, 3), np.float32)
    # path length through a thin shell grows like 1/sqrt(1-rho^2) near the limb, from inside; outside uses exp falloff
    ext = np.exp(-np.maximum(rho - 1.0, 0) / height)
    glow_out = (~inside) * ext * gain_out
    mu = nz
    glow_in = inside * gain_in * (1 - mu) ** p_in
    # smooth the sharp onset at rho=1 (the shell has a finite extent)
    on = 1 - sstep(1.0, 1.0 + 0.8 * height, rho) * 0 
    out = (glow_out + glow_in)[..., None] * lit[..., None] * col[None, None, :]
    return out


# ----------------------------------------------------------------------------- stars
def stars(seed, n=2400, fmin=0.0015, fmax=0.05, slope=1.1, n_bright=0, density=None):
    return lib.starfield(seed, n=n, fmin=fmin, fmax=fmax, slope=slope, n_bright=n_bright, density=density)


def star_guard(lin_alpha_img, rgb, r=8, lo=0.02, hi=0.25):
    lum = luma(rgb) + lin_alpha_img
    return 1 - smoothstep(lo, hi, blur(lum, r * S))


def finish(lin, sid, **kw):
    return lib.finish(lin, sid, **kw)


# ----------------------------------------------------------------------------- ring plane (analytic)
class RingFrame:
    """Rings of a planet drawn analytically. Planet disc centre (cx, cy) px (supersampled), equatorial radius
    r_px. The ring plane is viewed at elevation e above it; `roll` tilts its major axis (deg, ccw on screen).
    Pixel -> ring radius (planet radii), depth toward the viewer, and planet-surface depth (oblate disc)."""
    def __init__(self, cx, cy, r_px, e_deg, roll_deg, flat=0.0):
        h_, w_ = H * S, W * S
        yy, xx = np.mgrid[0:h_, 0:w_].astype(np.float64)
        X0 = (xx + 0.5 - cx) / r_px
        Y0 = -(yy + 0.5 - cy) / r_px
        rr_ = math.radians(-roll_deg)
        c, s = math.cos(rr_), math.sin(rr_)
        self.Xr = X0 * c - Y0 * s
        self.Yr = X0 * s + Y0 * c
        self.e = math.radians(e_deg)
        self.se, self.ce = math.sin(self.e), math.cos(self.e)
        self.r_px = r_px
        self.b = math.sqrt(self.se ** 2 + ((1 - flat) * self.ce) ** 2)
        self.rho_e = np.sqrt(self.Xr ** 2 + (self.Yr / self.b) ** 2)
        self.zs = np.sqrt(np.clip(1 - self.rho_e ** 2, 0, 1)) * 0.97
        self.t = -self.Yr * self.ce / self.se
        self.in_disc = self.rho_e < 1.0
        self.hidden = self.in_disc & (self.t < self.zs)

    def radius(self, off=0.0):
        return np.sqrt(self.Xr ** 2 + ((self.Yr + off) / self.se) ** 2)

    def avg(self, fn, nsub=8):
        """Average fn(ring_radius) over sub-pixel vertical offsets (anti-aliases thin ringlets)."""
        acc = 0.0
        pix = 1.0 / self.r_px
        for k in range(nsub):
            off = ((k + 0.5) / nsub - 0.5) * pix
            acc = acc + fn(self.radius(off))
        return acc / nsub


def gauss_ring(r, r0, w, a=1.0):
    return a * np.exp(-((r - r0) / w) ** 2)


def sky_glow(shape_hw, seed, amp=0.02, color=(0.55, 0.62, 0.9), base=3, thr=0.46):
    """Very faint diffuse sky structure (portrait frame, isotropic) returned as linear RGB to ADD."""
    h_, w_ = shape_hw
    a = fbm((h_ // 2, w_ // 2), base, 7, 0.6, seed, stretch=4.0)
    b = fbm((h_ // 2, w_ // 2), base * 3, 6, 0.6, seed + 1, stretch=4.0)
    up = lambda x: np.asarray(Image.fromarray(x.astype(np.float32), 'F').resize((w_, h_), Image.BICUBIC))
    a, b = up(a), up(b)
    v = np.clip(a - thr, 0, 1) * amp + np.clip(b - (thr + 0.04), 0, 1) * amp * 0.6
    return (v[..., None] * np.array(color, np.float32)[None, None, :]).astype(np.float32)
