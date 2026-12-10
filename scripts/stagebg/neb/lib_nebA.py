"""lib_nebA - shared helpers for batch nebA (reflection / emission / dark nebula backdrops).

Hi-res linear light (3,2400,1200) like nebulib; finish() from nebulib writes out/<sid>.png (600x1200).
New here (nothing below touches the older family files):
  lic()        line-integral convolution of noise along a flow field -> brushed fibres that really follow curves
  flow_*()     flow-angle fields (fan from a point, swirl, constant + noise)
  ridge()      thin bright filaments from noise
  shell()      thin luminous arc / bubble wall (supernova-remnant style)
  stars()      power-law field + explicit bright stars, attenuated by a transmittance map
  bez()        smooth centreline helper
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import numpy as np
from scipy import ndimage as ndi
from base import *          # noqa
import base
from nebulib import *       # noqa
from dustlib import starfield, capsule_sd, bezier, blob_sd, smoke, light_scatter, gated_rim  # noqa

H, W = HH, WH
WORK = OUT + "/work/nebA"
os.makedirs(WORK, exist_ok=True)

_YX = {}


def yx():
    if "a" not in _YX:
        _YX["a"] = np.mgrid[0:H, 0:W].astype(F32)
    return _YX["a"]


def fb(seed, beta=2.4, lo=1 / 600, hi=1 / 12, aniso=None, rot=None):
    return fnoise((H, W), beta, seed, fmin=lo, fmax=hi, aniso=aniso, rot=rot)


def ridge(n, p=2.0, k=1.0):
    """bright thin curves where noise n crosses zero (unit-std n)"""
    return np.clip(1.0 - np.abs(n) / k, 0, 1) ** p


def up2(a):
    """(h,w) or (c,h,w) at half-res -> hi-res by bilinear zoom"""
    if a.ndim == 2:
        return ndi.zoom(a, (H / a.shape[0], W / a.shape[1]), order=1, mode="nearest").astype(F32)
    return np.stack([up2(c) for c in a])


def down2(a):
    return a.reshape(a.shape[0] // 2, 2, a.shape[1] // 2, 2).mean(axis=(1, 3)).astype(F32)


# --------------------------------------------------------------------------------------------- LIC
def lic(ang_hi, seed, steps=26, h=1.1, beta=1.3, taper=True, grain_fmax=0.30):
    """Brushed fibres: white-ish noise smeared along the flow whose angle (radians) is ang_hi (hi-res array).
    Done at half resolution (= final resolution), returned hi-res, unit std."""
    ang = down2(ang_hi)
    h2, w2 = ang.shape
    vx, vy = np.cos(ang).astype(F32), np.sin(ang).astype(F32)
    nz = fnoise((h2, w2), beta, seed, fmin=0.0, fmax=grain_fmax)
    yy, xx = np.mgrid[0:h2, 0:w2].astype(F32)
    acc = nz.copy()
    ws = 1.0
    for sgn in (1.0, -1.0):
        px, py = xx.copy(), yy.copy()
        dxp = np.zeros_like(px)
        for i in range(steps):
            fx = ndi.map_coordinates(vx, [py, px], order=1, mode="nearest")
            fy = ndi.map_coordinates(vy, [py, px], order=1, mode="nearest")
            if i == 0:
                ref = (fx.copy(), fy.copy())
            s = np.sign(fx * ref[0] + fy * ref[1])
            s[s == 0] = 1
            px = px + sgn * h * fx * s
            py = py + sgn * h * fy * s
            wgt = (1 - i / steps) if taper else 1.0
            acc += wgt * ndi.map_coordinates(nz, [py, px], order=1, mode="reflect")
            ws += wgt
    acc /= ws
    acc -= acc.mean()
    acc /= acc.std() + 1e-9
    return up2(acc)


def flow_fan(cx, cy, noise_amp=0.25, seed=0, base_rot=0.0, lo=1 / 900, hi=1 / 200):
    """angle field: streamlines radiate from (cx,cy) (px) and wander with smooth noise"""
    yy, xx = yx()
    a = np.arctan2(yy - cy, xx - cx) + base_rot
    if noise_amp:
        a = a + noise_amp * fb(seed, 2.8, lo, hi)
    return a.astype(F32)


def flow_const(theta, noise_amp=0.5, seed=0, lo=1 / 1200, hi=1 / 250):
    a = np.full((H, W), theta, F32)
    if noise_amp:
        a = a + noise_amp * fb(seed, 2.8, lo, hi)
    return a


def flow_swirl(cx, cy, pitch=0.3, noise_amp=0.2, seed=0):
    yy, xx = yx()
    a = np.arctan2(yy - cy, xx - cx) + np.pi / 2 + pitch
    if noise_amp:
        a = a + noise_amp * fb(seed, 2.8, 1 / 900, 1 / 200)
    return a.astype(F32)


# --------------------------------------------------------------------------------------------- shapes
def poly_sd(pts, smooth=3, soften=0.0):
    """signed distance (px, <0 inside) of a closed polygon given in px; chaikin-smoothed"""
    p = chaikin(pts, smooth, True)
    m = poly_mask(p, H, W, ss=1)
    return sdf(m)


def shell(r, width, gate=None):
    """thin luminous wall: r is signed distance to the wall (px). asymmetric: sharp inside edge, soft outside"""
    inner = np.exp(-(np.maximum(-r, 0) / (width * 0.45)) ** 2)
    outer = np.exp(-np.maximum(r, 0) / (width * 1.6))
    return np.where(r < 0, inner, outer).astype(F32)


def bez(p0, p1, p2, n=40):
    return bezier(p0, p1, p2, n)


# --------------------------------------------------------------------------------------------- stars
def stars(seed, T=None, n=40000, bright=(), density=None, cluster=None, gain=0.95, spike_thr=9.0, spike_len=0.7,
          halo_thr=0.5, fade=(0.55, 0.9, 0.45), slope=1.5, fmax=8.0, fg=0.10, psf=1.25):
    return starfield(seed, T, n=n, bright=list(bright), density=density, cluster=cluster, gain=gain,
                     spike_thr=spike_thr, spike_len=spike_len, halo_thr=halo_thr, fade=fade, slope=slope, fmax=fmax,
                     fg=fg, psf=psf)


def lower_calm(v, start=0.55, end=0.92, floor=0.30):
    """multiplier (H,W) that quietens a field toward the bottom"""
    return (1 - (1 - floor) * smoothstep(start, end, v)).astype(F32)


def lum_stats(sid):
    from PIL import Image
    a = np.asarray(Image.open("%s/%s.png" % (OUT, sid)).convert("RGB"), dtype=np.float32) / 255.0
    l = 0.2126 * a[..., 0] + 0.7152 * a[..., 1] + 0.0722 * a[..., 2]
    return l.mean(), l[int(0.65 * 1200):].mean()


# --------------------------------------------------------------------------------------------- emission helpers
def struct(seed, big=0.32, mid=0.20, fil=0.9, fine=0.05, warp=60, fil_lo=1 / 380, fil_hi=1 / 50, mid_lo=1 / 300, mid_hi=1 / 40, fp=7.0):
    """multiplicative structure for glowing gas (mean ~1): smooth billows + sparse thin bright filaments"""
    b = warp_by(fb(seed, 2.8, 1 / 1400, 1 / 200), seed + 1, warp)
    m = fb(seed + 2, 2.6, mid_lo, mid_hi)
    n = fb(seed + 3, 2.2, fil_lo, fil_hi)
    n = warp_by(n, seed + 4, warp * 0.7, fmin=1 / 300, fmax=1 / 50, amp2=warp * 0.2, fmin2=1 / 70, fmax2=1 / 14)
    f = ridge(n, fp, 1.0)
    fi = fb(seed + 5, 1.8, 1 / 40, 0.5)
    return (np.exp(big * b + mid * m + fine * fi) * (0.75 + fil * f)).astype(F32)


def taper_sd(pts, radii, seed, big=14.0, mid=6.0, fine=2.0, warp_amp=12.0):
    """softly warped signed distance of a tapered capsule chain (dark lane / finger)"""
    sd = capsule_sd(H, W, pts, radii)
    return edge_sdf(sd, seed, big=big, mid=mid, fine=fine, warp_amp=warp_amp)


def lane_tau(sde, tau=3.0, soft=(5.0, 26.0), seed=0, dens=0.35):
    """optical depth from an edge sdf: crisp in places, feathery in others, mottled inside"""
    soft_n = fb(seed + 30, 2.4, 1 / 200, 1 / 14)
    w = soft[0] + (soft[1] - soft[0]) * smoothstep(0.1, 1.9, soft_n)
    body = 1 - smoothstep(-w, w, sde)
    d = np.clip(1 + dens * multi((H, W), seed + 31, [(2.4, 1 / 260, 1 / 16, 1.0)]), 0.35, 2.0)
    return (tau * body * d).astype(F32)


def ha_col(I, hot=None, pink=0.0):
    """Halpha-dominated colour: maroon -> red -> orange-red; hot core goes salmon-pink (pink>0 adds blue for hot gas)"""
    st = [(0.0, (0.10, 0.004, 0.010)), (0.25, (0.50, 0.020, 0.035)), (0.55, (0.95, 0.075, 0.075)),
          (0.85, (1.0, 0.20, 0.15)), (1.15, (1.0, 0.42, 0.33)), (1.5, (1.0, 0.68, 0.62))]
    c = ramp(np.clip(I, 0, 1.6), st)
    if pink:
        c = c + np.array([0.0, 0.05, 0.22], F32)[:, None, None] * (pink * np.clip(I - 0.4, 0, 1))[None]
    return c


def add_halos(img, items, xx, yy):
    """items: (u,v,flux,(r,g,b),radius_px, strength)"""
    for (su, sv, fl, col, rad, k) in items:
        r = np.hypot(xx - su * W, yy - sv * H)
        img += np.array(col, F32)[:, None, None] * (fl * k / (1.0 + (r / rad) ** 1.7))[None]
    return img


def run(render):
    import time
    t = time.time()
    render()
    print("total %.0fs" % (time.time() - t))


# ================================================================================ second pass additions
def turb(seed, lo=1 / 1500, hi=1 / 8, beta=2.5, w1=90.0, w2=28.0, f1=(1 / 900, 1 / 160), f2=(1 / 220, 1 / 40), aniso=None, rot=None):
    """unit-std noise that has been warped twice (large then small) -> cirrus-like filaments and sheets, not blobs"""
    n = fnoise((H, W), beta, seed, fmin=lo, fmax=hi, aniso=aniso, rot=rot)
    n = warp_by(n, seed + 1, w1, fmin=f1[0], fmax=f1[1], amp2=w2, fmin2=f2[0], fmax2=f2[1])
    n = n - n.mean()
    return (n / (n.std() + 1e-9)).astype(F32)


def sheet(n, k=1.0, p=1.0):
    """thin bright sheets where n crosses zero, with a soft skirt (unit-std n); a mix of ridge and body"""
    return (np.clip(1 - np.abs(n) / k, 0, 1) ** p).astype(F32)


def polar_noise(cx, cy, seed, rscale=(1 / 700, 1 / 20), ascale=60.0, beta=2.4, rmax=1500, aniso_r=1.0):
    """noise defined in (r, theta) so features run radially (fibres / petals). ascale = arc length px at r=ascale_r"""
    yy, xx = yx()
    r = np.hypot(xx - cx, yy - cy)
    th = np.arctan2(yy - cy, xx - cx)
    na = 1536
    nr = int(rmax)
    arr = fnoise((nr, na), beta, seed, fmin=rscale[0], fmax=rscale[1], aniso=(aniso_r, 1.0) if aniso_r != 1.0 else None)
    ai = (th + np.pi) / (2 * np.pi) * na
    return ndi.map_coordinates(arr, [np.clip(r, 0, nr - 1), ai], order=1, mode="wrap").astype(F32)


def unit(a):
    a = a - a.mean()
    return (a / (a.std() + 1e-9)).astype(F32)


def gas_S(seed, sheet_w=0.55, k1=0.75, k2=0.18, w1=45, w2=6):
    """pass-2 emission-gas structure (mean ~1): gently warped cirrus billows x thin bright sheets"""
    t1 = turb(seed, 1 / 1500, 1 / 9, 3.0, w1=w1, w2=w2)
    t2 = turb(seed + 1, 1 / 600, 1 / 5, 2.4, w1=w1 * 0.45, w2=3, aniso=(1.0, 2.2), rot=-0.9)
    t3 = turb(seed + 2, 1 / 500, 1 / 6, 2.6, w1=w1 * 0.8, w2=5)
    return (np.exp(k1 * t1 + k2 * t2) * (0.6 + sheet_w * sheet(t3, 0.6, 2.0))).astype(F32)
