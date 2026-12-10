"""lib_nebB - shared helpers for batch nebB (s069 s072 s077 s082 s086 s091 s096 s099).

Everything is hi-res (H=2400, W=1200) linear light, arrays (H,W) or (3,H,W).
Builds on nebulib / dustlib / base (read-only); anything changed lives here.
"""
import numpy as np
from scipy import ndimage as ndi
from base import *            # noqa
import base
from nebulib import (multi, warp_by, edge_sdf, normal_of, lit_factor, finish, draw_stars, HH, WH, workdir, OUT)
from dustlib import capsule_sd, smoke, light_scatter, starfield, bezier

H, W = HH, WH
_G = {}


def grid():
    if not _G:
        yy, xx = np.mgrid[0:H, 0:W].astype(F32)
        _G["y"], _G["x"] = yy, xx
    return _G["y"], _G["x"]


# ----------------------------------------------------------------------------------------- colour ramps
RAMPS = {
    "pink": [(0.0, (0.16, 0.0, 0.03)), (0.25, (0.55, 0.02, 0.09)), (0.55, (0.93, 0.07, 0.20)), (0.85, (1.0, 0.26, 0.38)),
             (1.2, (1.0, 0.55, 0.62)), (1.6, (1.0, 0.82, 0.86))],
    "red": [(0.0, (0.10, 0.0, 0.012)), (0.3, (0.45, 0.012, 0.04)), (0.65, (0.86, 0.045, 0.09)), (1.0, (1.0, 0.13, 0.15)),
            (1.4, (1.0, 0.36, 0.30)), (1.8, (1.0, 0.7, 0.6))],
    "orange": [(0.0, (0.16, 0.012, 0.01)), (0.3, (0.62, 0.09, 0.025)), (0.6, (0.98, 0.26, 0.05)), (0.9, (1.0, 0.52, 0.13)),
               (1.3, (1.0, 0.80, 0.42)), (1.8, (1.0, 0.96, 0.82))],
    "blue": [(0.0, (0.03, 0.06, 0.20)), (0.35, (0.13, 0.28, 0.78)), (0.7, (0.38, 0.58, 1.0)), (1.1, (0.74, 0.86, 1.0)),
             (1.6, (1.0, 1.0, 1.0))],
    "teal": [(0.0, (0.01, 0.12, 0.15)), (0.5, (0.05, 0.50, 0.55)), (1.0, (0.30, 0.90, 0.82)), (1.5, (0.8, 1.0, 0.95))],
    "magenta": [(0.0, (0.10, 0.0, 0.08)), (0.4, (0.50, 0.03, 0.30)), (0.8, (0.9, 0.12, 0.55)), (1.2, (1.0, 0.45, 0.8))],
}


def R(name, t):
    return ramp(np.clip(t, 0, None), RAMPS[name])


# ----------------------------------------------------------------------------------------- shapes
def edist(cx, cy, rx, ry=None, rot=0.0):
    """normalised elliptical distance (1.0 on the ellipse)"""
    yy, xx = grid()
    ry = rx if ry is None else ry
    c, s = np.cos(rot), np.sin(rot)
    dx, dy = xx - cx, yy - cy
    a = (c * dx + s * dy) / rx
    b = (-s * dx + c * dy) / ry
    return np.sqrt(a * a + b * b).astype(F32)


def path_sd(pts, radii, smooth=3, closed=False):
    """signed distance (px) to a tapered path through pts, Chaikin smoothed"""
    P = np.asarray(pts, float)
    Rr = np.asarray(radii, float)
    if smooth:
        for _ in range(smooth):
            Q, QR = [P[0]], [Rr[0]]
            for i in range(len(P) - 1):
                Q += [0.75 * P[i] + 0.25 * P[i + 1], 0.25 * P[i] + 0.75 * P[i + 1]]
                QR += [0.75 * Rr[i] + 0.25 * Rr[i + 1], 0.25 * Rr[i] + 0.75 * Rr[i + 1]]
            Q.append(P[-1]); QR.append(Rr[-1])
            P, Rr = np.array(Q), np.array(QR)
    return capsule_sd(H, W, [tuple(p) for p in P], list(Rr))


def env_from_sd(sd, soft):
    return (1 - smoothstep(-soft, soft, sd)).astype(F32)


# ----------------------------------------------------------------------------------------- textures
def lognoise(seed, amp=0.45, fine=0.10, big_scale=1 / 1400, mid=0.28):
    """multi-scale log-normal multiplier source (unit-ish), structure from the frame down to a few px"""
    a = multi((H, W), seed, [(3.0, big_scale, 1 / 160, 0.8), (2.6, 1 / 380, 1 / 50, 0.55), (2.2, 1 / 90, 1 / 10, mid)])
    f = fnoise((H, W), 1.5, seed + 77, fmin=1 / 20, fmax=0.5)
    return (amp * a + fine * f).astype(F32)


def filaments(seed, rot=0.0, aniso=3.0, sharp=0.32, warp_amp=26.0, fmin=1 / 600, fmax=1 / 5, beta=1.8, patch=0.8):
    """thin bright filaments (0..1) = zero crossings of anisotropic noise, wobbled, patchy in strength"""
    n = fnoise((H, W), beta, seed, fmin=fmin, fmax=fmax, aniso=(aniso, 1.0), rot=rot if rot else None)
    n = warp_by(n, seed + 9, warp_amp, fmin=1 / 520, fmax=1 / 70, amp2=warp_amp * 0.3, fmin2=1 / 90, fmax2=1 / 14)
    f = np.exp(-(n / sharp) ** 2)
    p = fnoise((H, W), 2.8, seed + 11, fmin=1 / 1200, fmax=1 / 120)
    return (f * (0.25 + 0.75 * smoothstep(-patch, patch, p))).astype(F32)


def lanes_tau(seed, amp=1.2, rot=0.0, aniso=4.0, width=0.45, patchy=0.9, fmin=1 / 800, fmax=1 / 34, warp_amp=22.0, thin_var=True):
    """optical depth of dark foreground lanes: soft threads of varying width, present only in patches"""
    n = fnoise((H, W), 2.0, seed, fmin=fmin, fmax=fmax, aniso=(aniso, 1.0), rot=rot if rot else None)
    n = warp_by(n, seed + 3, warp_amp, fmin=1 / 480, fmax=1 / 90)
    wv = 1.0
    if thin_var:
        wv = 0.55 + 0.9 * smoothstep(-1.0, 1.4, fnoise((H, W), 2.6, seed + 5, fmin=1 / 700, fmax=1 / 80))
    lane = np.exp(-(n / (width * wv)) ** 2)
    p = fnoise((H, W), 2.7, seed + 7, fmin=1 / 1100, fmax=1 / 100)
    return (amp * lane * smoothstep(-patchy, patchy, p)).astype(F32)


def dust_T(T, red=(0.85, 1.0, 1.28)):
    """per-channel transmittance (3,H,W): dust dims blue more than red (reddening)"""
    return np.stack([T ** r for r in red]).astype(F32)


def fan(seed, cx, cy, k=0.4, along=7.0, fmin=1 / 380, fmax=1 / 7, beta=1.9):
    """streaks that radiate (approximately) from (cx,cy): polar-noise elongated in r"""
    yy, xx = grid()
    dx, dy = xx - cx, yy - cy
    r = np.hypot(dx, dy)
    th = np.arctan2(dy, dx)
    PR, PT = 1700, 2048
    pn = fnoise((PR, PT), beta, seed, fmin=fmin, fmax=fmax, aniso=(along, 1.0))
    ri = np.clip(r, 0, PR - 1.001)
    ti = (th / (2 * np.pi) % 1.0) * PT
    return ndi.map_coordinates(pn, [ri, ti], order=1, mode="wrap").astype(F32)


# ----------------------------------------------------------------------------------------- stars
def sky(seed, T=None, n=60000, bright=(), density=None, gain=2.2, fade=(0.55, 0.9, 0.5), cluster=None, fmax=8.0,
        slope=1.5, fg=0.10, spike_thr=14.0, spike_len=0.8, fmin=0.03, psf=1.25):
    return starfield(seed, T, n=n, bright=bright, density=density, gain=gain, fade=fade, cluster=cluster, fmax=fmax,
                     slope=slope, fg=fg, spike_thr=spike_thr, spike_len=spike_len, fmin=fmin, psf=psf)


def milky_density(seed, lo=0.45, hi=1.0, angle=0.5):
    """gentle star-count gradient + patchiness"""
    yy, xx = grid()
    g = (np.cos(angle) * xx / W + np.sin(angle) * yy / H)
    p = fnoise((H, W), 2.8, seed, fmin=1 / 1500, fmax=1 / 260)
    return np.clip(lo + (hi - lo) * (0.5 + 0.8 * (g - 0.5)) + 0.18 * p, 0.08, 1.0).astype(F32)


def finish_scene(lin, sid, target, cap=(0.43, 0.66, 0.50), sat=1.05, desat=0.15, quiet=False, bloom=0.06, **kw):
    lin = base.bloom(lin, strength=bloom, sigmas=(5, 16, 50), weights=(0.45, 0.3, 0.25))
    return finish(lin, sid, target=target, sat=sat, desat=desat, cap=cap, quiet=quiet, **kw)


def lower_haze(seed, y0=0.52, col=(0.25, 0.12, 0.10), amp=0.020):
    """very faint structured dust/glow in the lower third so it is never a dead fill"""
    yy, xx = grid()
    v = yy / H
    t = multi((H, W), seed, [(3.0, 1 / 1000, 1 / 100, 0.9), (2.6, 1 / 260, 1 / 24, 0.5)])
    fil = fnoise((H, W), 2.0, seed + 3, fmin=1 / 700, fmax=1 / 12, aniso=(2.5, 1.0), rot=0.5)
    m = np.clip(0.5 + 0.5 * np.tanh(t + 0.5 * fil), 0, 1) ** 1.5
    ramp_in = smoothstep(y0 - 0.12, y0 + 0.12, v)
    return (np.array(col, F32)[:, None, None] * (amp * m * (0.35 + 0.65 * ramp_in))[None]).astype(F32)


# ----------------------------------------------------------------------------------------- ribbon coordinates
def ribbon_coords(pts, smooth=3):
    """curvilinear coordinates around a polyline: returns t (0..1 along), d (signed px distance, + on the right of travel
    direction when screen y is down), idx info. Used to make textures that follow curved structures."""
    from PIL import Image as _I, ImageDraw as _D
    P = np.asarray(pts, float)
    for _ in range(smooth):
        Q = [P[0]]
        for i in range(len(P) - 1):
            Q += [0.75 * P[i] + 0.25 * P[i + 1], 0.25 * P[i] + 0.75 * P[i + 1]]
        Q.append(P[-1])
        P = np.array(Q)
    n = len(P)
    img = _I.new("I", (W, H), 0)
    dr = _D.Draw(img)
    for i in range(n - 1):
        dr.line([(float(P[i][0]), float(P[i][1])), (float(P[i + 1][0]), float(P[i + 1][1]))], fill=i + 1, width=3)
    idx = np.asarray(img, dtype=np.int32)
    m = idx > 0
    dist, (iy, ix) = ndi.distance_transform_edt(~m, return_indices=True)
    k = np.clip(idx[iy, ix] - 1, 0, n - 2)
    tang = P[k + 1] - P[k]
    tang = tang / (np.hypot(tang[..., 0], tang[..., 1])[..., None] + 1e-9)
    yy, xx = grid()
    rx, ry = xx - P[k][..., 0], yy - P[k][..., 1]
    side = np.sign(tang[..., 0] * ry - tang[..., 1] * rx)
    # cumulative arc length for t
    seg = np.hypot(*(P[1:] - P[:-1]).T)
    cum = np.concatenate([[0], np.cumsum(seg)])
    t = (cum[k] + np.clip(rx * tang[..., 0] + ry * tang[..., 1], 0, seg[k])) / cum[-1]
    return t.astype(F32), (dist * np.where(side == 0, 1, side)).astype(F32), float(cum[-1])


def streak_tex(t, d, length, seed, along=14.0, fmin=1 / 500, fmax=1 / 6, beta=1.8, drange=900):
    """unit-std noise sampled in (arc length, signed distance) space -> streaks that follow a curved ribbon"""
    NT, ND = int(length) + 8, int(2 * drange)
    n = fnoise((NT, ND), beta, seed, fmin=fmin, fmax=fmax, aniso=(along, 1.0))
    return ndi.map_coordinates(n, [np.clip(t * length, 0, NT - 1.01), np.clip(d + drange, 0, ND - 1.01)], order=1, mode="nearest").astype(F32)
