# -*- coding: utf-8 -*-
"""s048 TITAN HAZE. Analytic: soft-terminator orange haze globe with faint latitude mottling and a darker polar hood,
a stack of limb layers (thick orange main haze, a crisp blue detached layer at ~500 km, finer purple/orange layers)
that stays visible past the terminator through forward scattering, Saturn's rings edge-on as a hairline behind."""
import os, sys, math
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib_solA as A
import lib
from lib_solA import W, H, S, PI, sstep

R_PX = 198.0 * S
CX, CY = 0.50 * W * S, 0.268 * H * S
SUN = np.array([-0.80, -0.22, -0.56])          # camera axes: x right, y up, z toward viewer
SUN = SUN / np.linalg.norm(SUN)
ROLL, LAT0 = 14.0, 14.0


def surface_noise(h, w):
    sh = (1024, 2048)
    n1 = A.sfbm(sh, 2.2, 5, 0.55, 5, (512, 1024))
    n2 = A.sfbm(sh, 7.0, 5, 0.55, 6, (512, 1024))
    # banded structure: stretched in longitude
    nb = A.fbm(sh, 18, 4, 0.55, 7, stretch=7.0)
    return n1, n2, nb


def render(sid):
    h, w = H * S, W * S
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float64)
    X = (xx + 0.5 - CX) / R_PX
    Y = -(yy + 0.5 - CY) / R_PX
    rho = np.sqrt(X * X + Y * Y)
    inside = rho < 1.0
    nz = np.sqrt(np.clip(1 - rho * rho, 0, 1))
    mu0 = X * SUN[0] + Y * SUN[1] + nz * SUN[2]
    # ------------------------------------------------------------------ disc
    lit = np.clip((mu0 + 0.16) / 1.16, 0, 1) ** 1.4 + 0.02
    # planet-frame lat/lon of each disc pixel for the faint mottling
    rr = math.radians(ROLL); la0 = math.radians(LAT0)
    c_ = np.array([0.0, 0.0, 1.0])
    right = np.array([1.0, 0.0, 0.0]); up = np.array([0.0, 1.0, 0.0])
    un = math.cos(rr) * up + math.sin(rr) * right
    p = math.sin(la0) * c_ + math.cos(la0) * un
    xw = (c_ - math.sin(la0) * p) / math.cos(la0)
    yw = np.cross(p, xw)
    npx = X * xw[0] + Y * xw[1] + nz * xw[2]
    npy = X * yw[0] + Y * yw[1] + nz * yw[2]
    npz = X * p[0] + Y * p[1] + nz * p[2]
    lat = np.degrees(np.arcsin(np.clip(npz, -1, 1)))
    lon = np.degrees(np.arctan2(npy, npx))
    n1, n2, nb = surface_noise(h, w)
    def smp(arr):
        yy_ = (90 - lat) / 180 * (arr.shape[0] - 1)
        xx_ = (lon + 180) / 360 * (arr.shape[1] - 1)
        return ndi.map_coordinates(arr, [yy_, xx_], order=1, mode='wrap')
    m1, m2, mb = smp(n1), smp(n2), smp(nb)
    mott = 1.0 + 0.10 * (m1 - 0.5) + 0.06 * (m2 - 0.5) + 0.05 * (mb - 0.5)
    hood = 1 - 0.24 * sstep(52, 80, lat)    # darker north polar hood
    south = 1 + 0.07 * sstep(10, -50, lat)
    ld = 0.60 + 0.40 * nz ** 0.55
    base_col = np.array([1.0, 0.47, 0.13])
    # near the limb the haze scatters redder and thicker
    limb_t = (1 - nz) ** 2.2
    col = base_col[None, None, :] * (1 - limb_t[..., None]) + np.array([0.95, 0.36, 0.10])[None, None, :] * limb_t[..., None]
    disc = col * (lit * ld * mott * hood * south * 0.42)[..., None]
    # forward-scattered glow of the dark side near the limb (haze is lit above the terminator)
    nightglow = np.exp(-np.maximum(mu0, 0) * 0) * (mu0 < 0.2) * limb_t * 0.06
    disc = disc + nightglow[..., None] * np.array([0.55, 0.36, 0.30])
    # blue-violet cast of the very top of the haze right at the limb (inside the disc)
    topblue = (limb_t ** 1.6) * np.clip(lit * 1.1, 0.0, 1)
    disc = disc + ((1 - nz) ** 3 * lit)[..., None] * np.array([1.0, 0.55, 0.18]) * 0.16
    disc = disc + topblue[..., None] * np.array([0.05, 0.07, 0.14]) * 0.8
    # ------------------------------------------------------------------ limb layers (outside the disc)
    b = rho
    ux = X / np.maximum(rho, 1e-6); uy = Y / np.maximum(rho, 1e-6)
    cosf = ux * SUN[0] + uy * SUN[1]
    fwd = 0.42 + 0.58 * sstep(-0.75, 0.85, cosf)
    d = np.maximum(b - 1.0, 0)
    out = (b >= 1.0)
    main = np.exp(-d / 0.07) * 0.9 + np.exp(-d / 0.016) * 0.6
    L_main = main[..., None] * np.array([1.0, 0.46, 0.13]) * 0.50
    det = np.exp(-((d - 0.186) / 0.0045) ** 2) * 0.16 + np.exp(-((d - 0.186) / 0.030) ** 2) * 0.050
    L_det = det[..., None] * np.array([0.42, 0.58, 1.0])
    lay = 0.3 * (np.exp(-((d - 0.072) / 0.0055) ** 2) * 0.07 + np.exp(-((d - 0.118) / 0.005) ** 2) * 0.05
           + np.exp(-((d - 0.148) / 0.006) ** 2) * 0.045 + np.exp(-((d - 0.262) / 0.012) ** 2) * 0.03)
    L_lay = lay[..., None] * np.array([0.78, 0.55, 0.78])
    halo = np.exp(-d / 0.45)[..., None] * np.array([0.9, 0.5, 0.25]) * 0.035
    shell = (L_main + L_det + L_lay) * fwd[..., None] * out[..., None] + halo * (0.4 + 0.6 * fwd[..., None]) * out[..., None]
    shell = shell * (1 - sstep(0.0, 0.0012, -(b - 1.0)))[..., None]
    lin = np.where(inside[..., None], disc, shell)
    # soften the disc edge into the shell (anti-aliased limb)
    edge = sstep(-0.0016, 0.0016, 1.0 - rho)
    lin = disc * edge[..., None] + shell * (1 - edge[..., None])
    # ------------------------------------------------------------------ rings edge-on (behind Titan, seen through the haze)
    ang = math.radians(-2.6)
    ly = CY + 0.20 * R_PX + math.tan(ang) * (xx - CX)
    dl = (yy - ly)
    wd = (1.5 + 1.0 * (1 - xx / w)) * S / 2.0
    ring = np.exp(-(dl / wd) ** 2) * 0.55 + np.exp(-(dl / (wd * 5.0)) ** 2) * 0.04
    rn = A.fbm((h // 8, w // 8), 3, 6, 0.6, 33, stretch=8.0)
    rn = np.asarray(Image.fromarray(rn.astype(np.float32), 'F').resize((w, h), Image.BILINEAR))
    ring = ring * (0.62 + 0.9 * np.clip(rn, 0, 1) ** 1.5)
    # fine structure along the line (ring corrugation / ringlets edge-on)
    rr_ = np.asarray(Image.fromarray(np.random.default_rng(9).random((1, 1200)).astype(np.float32), 'F').resize((w, 1), Image.BICUBIC))
    ring = ring * (0.80 + 0.40 * rr_[0][None, :])
    tau_h = 3.2 * np.exp(-d / 0.030) * (b >= 1.0)
    ring_t = np.exp(-tau_h) * (b >= 1.0)
    ring_lin = ring[..., None] * ring_t[..., None] * np.array([1.0, 0.86, 0.66], np.float32) * 0.24
    lin = lin + ring_lin
    # a few faint small moons riding the ring line
    img = np.zeros((h, w, 3), np.float32)
    for fx, off, fl in ((0.10, 0.0, 0.30), (0.93, 0.0, 0.22)):
        x_ = fx * w
        y_ = CY + 0.20 * R_PX + math.tan(ang) * (x_ - CX) - 0.8 * S
        lib.psf_add(img, x_, y_, fl, np.array([0.95, 0.92, 0.88], np.float32), halo=0.3, halo_r=2.5, spikes=False, core=0.9)
    lin = lin + img
    st = A.stars(2048, n=2600, fmin=0.003, fmax=0.10, slope=1.15, n_bright=3)
    lum = lib.luma(lin)
    guard = 1 - lib.smoothstep(0.01, 0.15, lib.blur(lum, 7 * S))
    lin = lin + st * guard[..., None] * 1.6
    lin = lib.bloom(lin, thresh=0.30, sigmas=(2, 8, 26), amount=(0.07, 0.05, 0.04))
    A.finish(lin, sid, exposure=2.2, vig=0.14, sat=1.06)
