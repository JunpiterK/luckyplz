# -*- coding: utf-8 -*-
"""s043 COMET WITH TWO TAILS. Pure numpy.
 * Dust tail: Finson-Probin style particle simulation. Particle of radiation-pressure ratio beta emitted T ago
   is displaced by  beta*G * e^{i phi0} * int_0^T s e^{i w s} ds  (acceleration away from the Sun whose direction
   rotates as the comet moves along its orbit) -> smooth, broad, curved fan with striae from emission bursts.
 * Ion tail: thin blue streaks straight along the anti-solar direction, structure from noise stretched along it.
 * Coma with spiral jets and green C2/CN tint, dense photographic star field."""
import os, sys, math
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib_solA as A
import lib
from lib_solA import W, H, S, PI, sstep

NUC = (0.215, 0.158)               # nucleus, fraction of frame
ION_DIR = (0.40, 0.917)            # straight, anti-solar (screen x right, y down)
PHI0 = math.atan2(0.84, 0.54)      # dust: initial anti-solar direction (a little off the ion tail)
OMEGA = -0.85                      # rotation of the anti-solar direction during the longest emission age
G = 5200.0 * S / 2.0


def dust_image(seed=7):
    h, w = H * S, W * S
    nx, ny = NUC[0] * w, NUC[1] * h
    rs = np.random.default_rng(seed)
    img = np.zeros((h, w, 3), np.float64)
    bursts = rs.uniform(0.08, 0.85, 22)
    bw = rs.uniform(0.003, 0.009, 22)
    bamp = rs.uniform(3.0, 9.0, 22)
    for chunk in range(8):
        n = 3_000_000
        beta = np.exp(rs.uniform(math.log(0.012), math.log(1.1), n))
        T = rs.random(n) ** 0.85
        wgt = np.ones(n)
        for b0, b1, a in zip(bursts, bw, bamp):
            wgt += a * np.exp(-((T - b0) / b1) ** 2)
        # production declines with age (older dust is more dispersed); big grains (small beta) dominate mass
        wgt *= np.exp(-1.2 * T) * (beta ** -0.35)
        om = OMEGA * (0.55 + 0.9 * rs.random(n))
        ph0 = PHI0 + (rs.random(n) - 0.5) * 0.16
        F = np.exp(1j * om * T) * (T / (1j * om) + 1.0 / om ** 2) - 1.0 / om ** 2
        d = beta * G * np.exp(1j * ph0) * F
        # ejection velocity dispersion and size sorting scatter
        d = d + (rs.standard_normal(n) + 1j * rs.standard_normal(n)) * (22.0 * S / 2 * (0.2 + T * 2.6))
        x = nx + d.real
        y = ny + d.imag
        ok = (x >= 0) & (x < w - 1) & (y >= 0) & (y < h - 1)
        xi, yi = x[ok].astype(int), y[ok].astype(int)
        # colour: large grains redder-yellow, small whiter-blue
        cb = np.clip((np.log(beta[ok]) - math.log(0.012)) / (math.log(1.1) - math.log(0.012)), 0, 1)
        col = np.stack([1.0 - 0.10 * cb, 0.86 + 0.10 * cb, 0.58 + 0.34 * cb], -1)
        for c in range(3):
            img[..., c] += np.bincount(yi * w + xi, weights=(wgt[ok] * col[:, c]), minlength=h * w).reshape(h, w)
    return img


def render(sid):
    h, w = H * S, W * S
    nx, ny = NUC[0] * w, NUC[1] * h
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float64)
    dx, dy = xx - nx, yy - ny
    rho = np.sqrt(dx * dx + dy * dy) + 1e-6
    # ------------------------------------------------------------------ dust tail
    dust = dust_image().astype(np.float32)
    # smooth the Poisson noise at three scales; keep the striae sharp
    ds = ndi.gaussian_filter(dust, (1.3 * S, 1.3 * S, 0)) * 0.85 + ndi.gaussian_filter(dust, (3.5 * S, 3.5 * S, 0)) * 0.30 + ndi.gaussian_filter(dust, (11.0 * S, 11.0 * S, 0)) * 0.10
    dn = A.fbm((h // 4, w // 4), 14, 6, 0.6, 77)
    dn = np.asarray(Image.fromarray(dn.astype(np.float32), 'F').resize((w, h), Image.BICUBIC))
    dn2 = A.fbm((h // 2, w // 2), 40, 4, 0.55, 78)
    dn2 = np.asarray(Image.fromarray(dn2.astype(np.float32), 'F').resize((w, h), Image.BICUBIC))
    dust_lin = ds * 0.00155 * ((0.45 + 1.2 * np.clip(dn, 0, 1) ** 1.3) * (0.8 + 0.4 * dn2))[..., None]
    dust_lin = 0.40 * (1.0 - np.exp(-dust_lin / 0.40))          # compress the dense root so it does not clip
    dust_lin = dust_lin * (0.62 + 0.38 * sstep(5.0 * S, 80.0 * S, rho))[..., None]
    # ------------------------------------------------------------------ ion tail (straight, streaky, blue)
    ux, uy = ION_DIR
    s_ = dx * ux + dy * uy                       # along
    u_ = -dx * uy + dy * ux                       # across
    sp = np.maximum(s_, 0.0)
    # slight wavy/kinked axis plus structure
    ax = 5.0 * S * np.sin(sp / (500.0 * S)) * np.minimum(sp / (400.0 * S), 1.0) + 6.0 * S * (sp / (1200.0 * S)) ** 2
    uu = u_ - ax
    wid = (1.4 + 0.016 * sp) * S
    # long streaks: noise stretched ~100x along the tail
    nh, nw = h // 2, w // 2
    s_c = np.asarray(Image.fromarray(sp.astype(np.float32), 'F').resize((nw, nh), Image.BILINEAR))
    u_c = np.asarray(Image.fromarray(uu.astype(np.float32), 'F').resize((nw, nh), Image.BILINEAR))
    rng = np.random.default_rng(43)
    def stretched(seed, du, ds_):
        g = np.random.default_rng(seed)
        a = g.standard_normal((64, 2048)).astype(np.float32)
        a = ndi.gaussian_filter(a, (1.2, 6.0))
        a = (a - a.mean()) / a.std()
        return a
    tex1 = stretched(1, 1, 1)
    def samp(tex, su, ss, scale_u, scale_s):
        # u across (scale_u px per cell), s along
        cu = (u_c / scale_u) % tex.shape[0]
        cs = (s_c / scale_s) % tex.shape[1]
        return ndi.map_coordinates(tex, [cu, cs], order=1, mode='wrap')
    r1 = samp(tex1, 0, 0, 1.3 * S, 18.0 * S)
    r2 = samp(stretched(2, 0, 0), 0, 0, 4.5 * S, 40.0 * S)
    r3 = samp(stretched(3, 0, 0), 0, 0, 0.8 * S, 10.0 * S)
    prof_c = np.exp(-(uu / (wid * 1.0)) ** 2)
    prof_w = np.exp(-(uu / (wid * 4.0)) ** 2)
    up = lambda a: np.asarray(Image.fromarray(a.astype(np.float32), 'F').resize((w, h), Image.BILINEAR))
    streak = up(np.clip(0.25 + 0.75 * np.maximum(r1, -0.3) + 0.55 * np.maximum(r2, -0.5) + 0.35 * r3, 0, 3.5))
    r1, r2 = up(r1), up(r2)
    fall = (1.0 / (1.0 + sp / (200.0 * S))) ** 1.35 * (sp > 0) * sstep(0.0, 25.0 * S, sp)
    fade_end = 1 - sstep(900.0 * S, 1700.0 * S, sp)
    ion = (prof_c * streak * 1.0 + prof_w * 0.35) * fall * fade_end
    # knots / disconnection fragments: brighter blobs travelling down the tail
    kn = np.clip(r2 * 0.8 + r1 * 0.3, 0, 3)
    ion = ion * (0.75 + 0.6 * sstep(0.7, 2.0, kn))
    ion_lin = ion[..., None].astype(np.float32) * np.array([0.30, 0.52, 1.0], np.float32) * 0.30
    # ------------------------------------------------------------------ coma and jets
    th = np.arctan2(dy, dx)
    rr = rho / S
    jets = (1.0 + 0.55 * np.sin(3.0 * th - 2.4 * np.log(1.0 + rr / 6.0) + 0.7) * np.exp(-rr / 140.0)
            + 0.30 * np.sin(5.0 * th + 1.5 * np.log(1.0 + rr / 4.0)) * np.exp(-rr / 70.0))
    jets = np.clip(jets, 0.3, 2.0)
    coma = jets / (1.0 + rr / 1.6) ** 1.5
    coma_out = 1.0 / (1.0 + rr / 55.0) ** 1.5
    green = np.exp(-(rr / 22.0) ** 1.2)
    cm = coma[..., None] * (np.array([1.0, 1.0, 0.92]) * (1 - 0.55 * green[..., None]) + np.array([0.45, 1.0, 0.78]) * 0.55 * green[..., None])
    cm = cm * 0.016 + coma_out[..., None] * np.array([1.0, 0.95, 0.80]) * 0.006
    # anti-tail glow sunward of the nucleus (sun is up-left)
    sun_side = np.clip(-(dx * ux + dy * uy) / np.maximum(rho, 1), 0, 1) ** 4
    cm = cm + (sun_side * np.exp(-rho / (60.0 * S)))[..., None] * np.array([1.0, 0.9, 0.7]) * 0.05
    lin = dust_lin + ion_lin + cm.astype(np.float32)
    # a gentle dust shroud around the coma broadening into the tail root
    root = np.exp(-(rho / (30.0 * S)) ** 1.1)[..., None] * np.array([1.0, 0.9, 0.7]) * 0.012
    lin = lin + root.astype(np.float32)
    # stars: rich, trailed-free field, colourful; faint dust-lane glow as a background
    st = A.stars(2043, n=16000, fmin=0.003, fmax=0.5, slope=1.18, n_bright=5)
    veil = 1.0 - 0.55 * np.clip(lib.luma(lin) / 0.10, 0, 1)
    lin = lin + st * veil[..., None] * 2.2
    sky = A.fbm((h // 2, w // 2), 4, 7, 0.6, 91, stretch=4.0)
    sky = np.asarray(Image.fromarray(sky.astype(np.float32), 'F').resize((w, h), Image.BICUBIC))
    lin = lin + (np.clip(sky - 0.46, 0, 1) ** 1.3 * 0.02)[..., None] * np.array([0.55, 0.62, 0.9])
    lin = lib.bloom(lin, thresh=0.12, sigmas=(2, 7, 24), amount=(0.10, 0.08, 0.06))
    A.finish(lin, sid, exposure=3.3, vig=0.16, sat=1.0)
