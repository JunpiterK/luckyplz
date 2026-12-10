# -*- coding: utf-8 -*-
"""s098 EARTH NIGHT AURORA (hero).  Pure numpy, real geometry: a camera at ISS altitude looks at the night limb.
Per pixel ray-sphere test.  Surface = moonlit cloud deck (domain-warped 3-D fbm sampled on the sphere, ocean gaps,
directional relief shading).  Limb = Rayleigh shell lit by the Moon, 557 nm green + 630 nm red airglow bands with
gravity-wave ripples.  Aurora = a volumetric raymarch through the 100-480 km shell around an auroral oval: ray
structure (1-D noise in magnetic azimuth), folds, sharp lower border, green peak at 110 km and red crown at 250 km.
Stars only above the atmosphere."""
import math
import os
import sys

import numpy as np
from scipy import ndimage as ndi

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import lib
import lib_solB as B
from lib import S, W, H, smoothstep

F32 = np.float32
PI = math.pi
W2, H2 = W * S, H * S
RC = float(os.environ.get('RC', 1.085))
VFOV = 90.0
HOR = 0.64                      # horizon row fraction
DIP = math.degrees(math.acos(1.0 / RC))
TANV = math.tan(math.radians(VFOV / 2))
PITCH = -DIP - math.degrees(math.atan((1 - 2 * HOR) * TANV))


def rays(y0=0, y1=None):
    y1 = H2 if y1 is None else y1
    xn = ((np.arange(W2) + 0.5) / W2 * 2 - 1) * TANV * (W / H)
    yn = (1 - (np.arange(y0, y1) + 0.5) / H2 * 2) * TANV
    xn, yn = np.meshgrid(xn, yn)
    p = math.radians(float(os.environ.get('PITCH', PITCH)))
    f = np.array([0.0, math.cos(p), math.sin(p)])
    u = np.array([0.0, -math.sin(p), math.cos(p)])
    r = np.array([1.0, 0.0, 0.0])
    d = f[None, None, :] + xn[..., None] * r[None, None, :] + yn[..., None] * u[None, None, :]
    d /= np.linalg.norm(d, axis=-1, keepdims=True)
    return d.astype(np.float64)


CAM = np.array([0.0, 0.0, RC])
MOON = lib.norm((-0.72, 0.52, 0.46))


def noise1d(n=16384, seed=1, octs=((1, 1.0),)):
    rng = np.random.default_rng(seed)
    out = np.zeros(n)
    for f, a in octs:
        k = int(f)
        v = rng.random(k + 1)
        v[-1] = v[0]
        x = np.linspace(0, k, n, endpoint=False)
        i = np.floor(x).astype(int)
        t = x - i
        t = t * t * (3 - 2 * t)
        out += a * (v[i] * (1 - t) + v[i + 1] * t)
    return out / sum(a for _, a in octs)


class Ring:
    """periodic 1-D noise lookup over phi in [-pi, pi)"""
    def __init__(self, seed, freqs):
        self.t = noise1d(16384, seed, freqs).astype(F32)

    def __call__(self, phi):
        x = (phi / (2 * PI) + 0.5) % 1.0 * len(self.t)
        i = x.astype(np.int64)
        j = (i + 1) % len(self.t)
        f = (x - i).astype(F32)
        return self.t[i] * (1 - f) + self.t[j] * f


# magnetic pole / oval
PTH = math.radians(float(os.environ.get('PTH', 19.0)))
P = lib.norm((0.10, math.sin(PTH), math.cos(PTH)))
E1 = lib.norm(np.cross(P, [1.0, 0, 0]))
E2 = np.cross(P, E1)
C0 = math.radians(float(os.environ.get('OVAL', 6.0)))

R_FINE = Ring(98001, [(40, 0.35), (110, 0.35), (260, 0.30)])
R_MID = Ring(98002, [(9, 0.6), (23, 0.4)])
R_ENV = Ring(98003, [(3, 0.6), (7, 0.4)])
R_FOLD = Ring(98004, [(6, 0.6), (14, 0.4)])


def aurora(d, ok):
    """returns (rgb, n) emission integrated along each ray for pixels where ok. d: (h,w,3)"""
    Hh, Ww = ok.shape
    idx = np.flatnonzero(ok.reshape(-1))
    dd = d.reshape(-1, 3)[idx]
    cdot = dd @ CAM
    # closest approach
    b2 = RC * RC - cdot * cdot
    # shell radius
    RO = 1.075
    disc = cdot * cdot - (RC * RC - RO * RO)
    sq = np.sqrt(np.maximum(disc, 0))
    t1 = -cdot + sq
    t0 = np.maximum(-cdot - sq, 0.0)
    # planet hit
    disc_p = cdot * cdot - (RC * RC - 1.0)
    th = np.where(disc_p > 0, -cdot - np.sqrt(np.maximum(disc_p, 0)), 1e9)
    th = np.where(th > 0, th, 1e9)
    t1 = np.minimum(t1, th)
    N = int(os.environ.get('AURSTEPS', 90))
    acc = np.zeros((len(idx), 3), F32)
    span = np.maximum(t1 - t0, 0.0)
    dt = span / N
    Cg = np.array([0.10, 1.00, 0.30], F32)
    Cr = np.array([1.00, 0.10, 0.22], F32)
    Cb = np.array([0.32, 0.20, 1.0], F32)
    jit0 = np.random.default_rng(5).random(len(idx))
    for k in range(N):
        jit = (jit0 + k * 0.618034) % 1.0
        t = t0 + (k + jit) * dt
        p = CAM[None, :] + dd * t[:, None]
        r = np.sqrt((p * p).sum(1))
        h = r - 1.0
        pn = p / r[:, None]
        c = np.arccos(np.clip(pn @ P, -1, 1))
        phi = np.arctan2(pn @ E2, pn @ E1)
        # fold the oval: low-frequency waves plus a fine ripple
        ce = c + 0.045 * np.sin(2.7 * phi + 0.8) + 0.026 * np.sin(8.0 * phi + 2.0) + 0.070 * (R_FOLD(phi) - 0.5)
        w = np.exp(-((ce - C0) / 0.020) ** 2) + 0.55 * np.exp(-((ce - C0 - 0.075) / 0.016) ** 2)
        # rays lean slightly with height
        ph2 = phi + 1.2 * (h - 0.015)
        ray = R_FINE(ph2) * 0.62 + R_MID(ph2) * 0.38
        ray = np.clip((ray - 0.30) * 3.2, 0, 1.7) ** 2.1
        env = 0.25 + 1.1 * R_ENV(phi) ** 1.6
        hl = h - 0.0165
        gv = np.where(hl < 0, np.exp(-(hl / 0.0032) ** 2), np.exp(-(hl / 0.0105) ** 2))
        rv = 0.09 * np.exp(-((h - 0.040) / 0.014) ** 2) * (0.35 + 0.65 * smoothstep(0.02, 0.05, h))
        bv = 0.55 * np.exp(-((h - 0.009) / 0.0035) ** 2)       # pink/violet fringe at the very bottom
        e = (w * ray * env)
        acc += (e * gv * dt)[:, None] * Cg[None, :] + (e * rv * dt)[:, None] * Cr[None, :] + (e * bv * dt * 0.20)[:, None] * Cb[None, :]
        # weak diffuse arc glow around the oval
        wd = np.exp(-((ce - C0) / 0.16) ** 2) * 0.035
        acc += (wd * gv * dt)[:, None] * Cg[None, :] * 0.35
    out = np.zeros((Hh * Ww, 3), F32)
    out[idx] = acc
    return out.reshape(Hh, Ww, 3)


def surface(d, hit, th):
    pos = CAM[None, None, :] + d * th[..., None]
    n = pos / np.linalg.norm(pos, axis=-1, keepdims=True)
    sh = hit.shape
    q = n.astype(F32)
    nz = B.N3(98010)
    wq = np.stack([nz.fbm(q, 4, 12.0), nz.fbm(q + 5.3, 4, 12.0), nz.fbm(q + 11.7, 4, 12.0)], -1)
    qw = q + (wq - 0.5) * 0.065
    big = B.N3(98011).fbm(qw, 5, 7.0)
    mid = B.N3(98012).fbm(qw * 1.0, 6, 26.0)
    fine = B.N3(98013).fbm(qw, 5, 70.0)
    ultra = B.N3(98014).fbm(qw, 4, 170.0)
    cov = 0.52 * big + 0.34 * mid + 0.14 * fine
    dens = smoothstep(0.49, 0.585, cov)
    dens = np.clip(dens * (0.90 + 0.25 * (ultra - 0.5)), 0, 1)
    # cloud-top relief: sample slightly toward the Moon
    Lt = MOON - n * (n @ MOON)[..., None] if False else None
    return n, dens, fine, mid, ultra, big


def render(sid='s098'):
    d = rays()
    cdot = d @ CAM
    disc_p = cdot * cdot - (RC * RC - 1.0)
    hit = disc_p > 0
    th = np.where(hit, -cdot - np.sqrt(np.maximum(disc_p, 0)), 1e9)
    hit &= th > 0
    b2 = RC * RC - cdot * cdot
    bimp = np.sqrt(np.maximum(b2, 0))
    h_imp = np.where(cdot < 0, bimp - 1.0, 9.0)
    print('hit frac', hit.mean())
    # ------------------------------------------------------------- surface radiance
    lin = np.zeros((H2, W2, 3), F32)
    rows = np.flatnonzero(hit.any(1))
    r0 = rows[0] if len(rows) else H2
    ys = slice(r0, H2)
    dh, hh, tt = d[ys], hit[ys], th[ys]
    n, dens, fine, mid, ultra, big = surface(dh, hh, np.where(hh, tt, 0.0))
    nmoon = np.clip(n @ MOON, 0, 1)
    # cloud relief: the gradient of density along the Moon's horizontal direction
    gy, gx = np.gradient(ndi.gaussian_filter(dens, 3.0))
    relief = np.clip(0.5 + (-gx * 0.9 + gy * 0.6) * 9.0, 0.15, 1.5)
    cloud_alb = np.array([0.52, 0.62, 0.80], F32)
    ocean = np.array([0.020, 0.032, 0.060], F32)
    moon_i = float(os.environ.get('MOONI', 0.115))
    cloudtop = cloud_alb[None, None, :] * (0.55 + 0.75 * relief[..., None] * 0.7) * (0.45 + 0.55 * mid[..., None])
    surf = ocean[None, None, :] * (1 - dens[..., None]) + cloudtop * dens[..., None] * (0.78 + 0.22 * (ultra[..., None]))
    # sea glint: a faint streak of moon-reflection in the gaps
    surf = surf * (moon_i * (0.25 + 0.9 * nmoon[..., None] ** 0.8))
    # grazing haze toward the limb: surface radiance is replaced by in-scattered Rayleigh light
    cosi = np.clip(-(dh * n).sum(-1), 0, 1)
    haze = np.exp(-cosi / 0.075)
    lit = smoothstep(-0.1, 0.55, nmoon)
    rayl = np.array([0.20, 0.42, 1.0], F32)
    surf = surf * (1 - 0.75 * haze[..., None]) + (haze * lit * 0.20)[..., None] * rayl[None, None, :] * moon_i * 5.0
    surf = np.where(hh[..., None], surf, 0).astype(F32)
    lin[ys] = surf
    # ------------------------------------------------------------- atmosphere above the limb
    hi = np.where(hit, -1.0, h_imp)
    # point of closest approach for lighting
    tc = -cdot
    qc = CAM[None, None, :] + d * tc[..., None]
    qn = qc / np.maximum(np.linalg.norm(qc, axis=-1, keepdims=True), 1e-6)
    litl = 0.18 + 0.82 * smoothstep(-0.25, 0.65, qn @ MOON)
    # Rayleigh limb: thin, bright, blue-white at the base, deep blue higher
    hp = np.maximum(hi, 0)
    ray_i = np.exp(-hp / 0.0055) * 1.00 + np.exp(-hp / 0.016) * 0.22
    ray_i = np.where(hi >= 0, ray_i, 0)
    limb = ray_i[..., None] * np.array([0.42, 0.62, 1.0], F32)[None, None, :] * (litl * 0.55)[..., None] * 0.55
    # airglow bands with gravity-wave ripples along the limb
    ang = np.arctan2(qc[..., 0], qc[..., 1] + 1e-9)
    rip = 0.80 + 0.40 * (R_MID(ang * 0.6 + 1.7) - 0.5) * 2.0 + 0.35 * (R_FINE(ang * 3.0 + 0.3) - 0.5)
    g1 = np.exp(-((hp - 0.0165) / 0.0034) ** 2) * rip
    g2 = np.exp(-((hp - 0.0300) / 0.0070) ** 2) * 0.22
    r1 = np.exp(-((hp - 0.0440) / 0.0100) ** 2) * 0.12
    g1 = np.where(hi >= 0, g1, 0)
    air = g1[..., None] * np.array([0.10, 0.62, 0.25], F32) * 0.34 + (g2 * 0.5)[..., None] * np.array([0.10, 0.5, 0.2], F32) * 0.18 + r1[..., None] * np.array([0.50, 0.12, 0.05], F32) * 0.16
    air = np.where((hi >= 0)[..., None], air, 0)
    lin = lin + limb + air.astype(F32)
    # ------------------------------------------------------------- aurora
    ok = (bimp < 1.075) & (cdot < 0)
    ok |= hit
    aur = aurora(d, ok)
    pf = float(os.environ.get('AURG', 11.0))
    aurw = aur * pf
    # aurora light on the cloud tops below
    cl = ndi.gaussian_filter(aurw, (14 * S / 2, 14 * S / 2, 0))
    lin = lin + aurw
    lin[hit] += (cl[hit] * (dens_full(dens, r0)[hit] if False else 0.0))
    dens_full_arr = np.zeros((H2, W2), F32)
    dens_full_arr[ys] = dens
    lin += cl * (0.9 * dens_full_arr * hit)[..., None] * 0.35
    # ------------------------------------------------------------- stars only above the atmosphere
    st = B.starlayer(98020, n=14000, fmin=0.004, fmax=0.30, slope=1.18, n_bright=9)
    above = (~hit) & (h_imp > 0.012)
    clear = smoothstep(0.016, 0.07, np.where(hit, 0, h_imp))
    lum = lib.luma(lin)
    guard = 1 - smoothstep(0.02, 0.30, lib.blur(lum, 3 * S))
    lin = lin + st * (clear * guard * above)[..., None] * 2.2
    # faint zodiacal / milky band so the black above is not dead
    yy, xx = np.mgrid[0:H2, 0:W2].astype(F32)
    t = ((xx / W2 - 0.5) * 0.9 + (yy / H2 - 0.18) * 1.0)
    band = np.exp(-(t / 0.20) ** 2)
    mw = B.N3(98030).fbm(np.stack([xx / W2 * 2.0, yy / H2 * 4.0, np.zeros_like(xx)], -1), 6, 3.0)
    mwv = band * (0.5 + 1.0 * (mw - 0.45)) * smoothstep(0.014, 0.06, np.where(hit, 0, h_imp)) * (~hit)
    lin = lin + np.clip(mwv, 0, None)[..., None] * np.array([0.0060, 0.0062, 0.0075], F32)[None, None, :]
    lin = lib.bloom(lin, thresh=0.22, sigmas=(2.0, 8.0, 26.0), amount=(0.10, 0.09, 0.07))
    B.finish_lin(lin, sid, exposure=float(os.environ.get('EXPO', 1.55)), vig=0.16, sat=1.06, seed=98, grain=0.006)


def dens_full(*a):
    return 0


if __name__ == '__main__':
    render('s098')
