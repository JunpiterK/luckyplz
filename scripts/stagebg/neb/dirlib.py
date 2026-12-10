"""Director's emission-nebula toolkit (2026-12-10). Used by the sc_<id>.py scenes that replaced the first
agent-made red nebulae, which read as painted blobs (cross-hatched brush texture, wood-grain rings, outlines).

What photographs of H II regions have in common, and what each helper is for:
  * the glow is one hue family and changes brightness, not colour, with every ripple  -> lognormal(), compose()
    adds H-alpha red and [O III] teal as separate lights, so bright cores turn pink-white by themselves;
  * the structure is dust in front of the glow, not holes in it                       -> dust_noise(), threads()
    give an optical depth, the glow is multiplied by exp(-tau), stars behind it fade too;
  * dust edges that face the hot stars carry a thin bright rim (ionisation front)     -> fronts();
  * a dense field of pin-point stars over everything.
All arrays are the hi-res nebula canvas (HH, WH) of base.py; colours are (3, H, W) linear.
"""
import numpy as np
from scipy import ndimage as ndi

from base import *          # noqa: F401,F403
import base
from nebulib import *       # noqa: F401,F403
from dustlib import *       # noqa: F401,F403

HA = np.array([1.00, 0.150, 0.190], F32)        # H-alpha (+ a little H-beta): the red of emission nebulae
O3 = np.array([0.16, 0.80, 0.70], F32)          # [O III]: teal, only close to the hottest stars
REFL = np.array([0.30, 0.50, 1.00], F32)        # starlight scattered by dust
RIMC = np.array([1.00, 0.62, 0.50], F32)


def grid():
    yy, xx = np.mgrid[0:HH, 0:WH].astype(F32)
    return xx, yy


def lognormal(seed, sigma=0.5, warp=18.0, bands=((3.0, 1 / 1400, 1 / 160, 1.0), (2.6, 1 / 300, 1 / 30, 0.50), (2.2, 1 / 60, 1 / 6, 0.20))):
    """turbulent brightness multiplier exp(sigma * n): soft clouds at every scale, no contours."""
    n = multi((HH, WH), seed, list(bands))
    if warp:
        n = warp_by(n, seed + 1, warp, fmin=1 / 900, fmax=1 / 200)
    return np.exp(sigma * n).astype(F32)


def threads(seed, fmin=1 / 320, fmax=1 / 14, width=0.40, power=2.5, aniso=(1.0, 2.0), rot=0.3, warp=30.0, beta=2.2):
    """thin curved filaments in 0..1 (zero crossings of a warped noise): shock fronts when added, dust when subtracted."""
    n = fnoise((HH, WH), beta, seed, fmin=fmin, fmax=fmax, aniso=aniso, rot=rot)
    if warp:
        n = warp_by(n, seed + 1, warp, fmin=1 / 900, fmax=1 / 180)
    return (np.clip(1 - np.abs(n) / width, 0, 1) ** power).astype(F32)


def dust_noise(seed, level=0.9, soft=0.6, tau=3.0, warp=40.0, aniso=None, rot=None,
               bands=((2.9, 1 / 900, 1 / 110, 1.0), (2.5, 1 / 220, 1 / 24, 0.55), (2.1, 1 / 50, 1 / 6, 0.22))):
    """optical depth of patchy foreground dust: smoky clouds covering the part of the frame where noise > level."""
    n = multi((HH, WH), seed, list(bands), aniso=aniso, rot=rot)
    if warp:
        n = warp_by(n, seed + 1, warp, fmin=1 / 800, fmax=1 / 160, amp2=warp * 0.25, fmin2=1 / 120, fmax2=1 / 20)
    return (tau * smoothstep(level, level + soft, n)).astype(F32)


def tau_of(sd, seed, tau=7.0, feather=(2.0, 9.0), edge=(6.0, 2.2, 0.7), warp_amp=10.0, wisp_tau=0.5):
    """optical depth of a drawn dust shape (signed distance, < 0 inside) with a smoky edge."""
    D = smoke(sd, seed, tau=tau, feather=feather, edge=edge, warp_amp=warp_amp, wisp_tau=wisp_tau, wisp_reach=70.0,
              dens_amp=0.25, dens_scales=(1 / 400, 1 / 40))
    return (-np.log(np.clip(D["T"], 1e-5, 1.0))).astype(F32)


def fronts(tau, sx, sy, xx, yy, sigma=2.5, reach=None):
    """ionisation fronts: where the dust thins out *toward* the star at (sx, sy) its surface glows. 0..~1."""
    t = ndi.gaussian_filter(np.minimum(tau, 4.0), sigma)
    gy, gx = np.gradient(t)
    dx, dy = sx - xx, sy - yy
    d = np.sqrt(dx * dx + dy * dy) + 1e-3
    f = np.maximum(-(gx * dx + gy * dy) / d, 0) * sigma * 1.6
    if reach:
        f = f * np.exp(-d / reach)
    return np.clip(f, 0, 1.5).astype(F32)


def compose(ha, o3=None, tau=None, rim=None, refl=None, extra=None, ha_col=HA, o3_col=O3, rim_col=RIMC, refl_col=REFL):
    """(3,H,W) linear nebula light. Dust dims the red a little less than the teal and blue (reddening)."""
    z = np.zeros_like(ha) if tau is None else tau
    img = ha_col[:, None, None] * (ha * np.exp(-0.85 * z))[None]
    if o3 is not None:
        img = img + o3_col[:, None, None] * (o3 * np.exp(-1.15 * z))[None]
    if refl is not None:
        img = img + refl_col[:, None, None] * (refl * np.exp(-1.25 * z))[None]
    if rim is not None:
        img = img + rim_col[:, None, None] * rim[None]
    if extra is not None:
        img = img + extra
    return img.astype(F32)


def stars(seed, tau, n=80000, gain=1.5, bright=(), cluster=None, density=None, fade=(0.55, 0.92, 0.5), **kw):
    T = np.exp(-1.1 * (np.zeros((HH, WH), F32) if tau is None else tau)).astype(F32)
    return starfield(seed, T, n=n, gain=gain, bright=list(bright), density=density, fade=fade, cluster=cluster, **kw)


def done(img, st, sid, target=0.13, sat=1.0, desat=0.10, bloom=0.07, cap=(0.43, 0.66, 0.50), quiet=False):
    lin = img + st
    lin = base.bloom(lin, strength=bloom, sigmas=(5, 16, 50), weights=(0.45, 0.3, 0.25))
    return finish(lin, sid, target=target, sat=sat, desat=desat, cap=cap, quiet=quiet)
