# -*- coding: utf-8 -*-
"""s063 QUASAR JET (3C 273) - blazing point source with PSF halo and diffraction spikes, faint resolved host galaxy,
a thin curving jet made of discrete knots with a faint sheath, hooking at the far end."""
import numpy as np
from scipy.spatial import cKDTree
from scipy.interpolate import CubicSpline
from lib_galB import *
import galib

QX, QY = 255.0, 430.0


def jet_curve():
    pts = [(QX, QY), (330, 478), (470, 570), (610, 668), (760, 760), (905, 840), (1010, 902), (1100, 962)]
    P = np.array(pts, float)
    t = np.linspace(0, 1, len(P))
    sx, sy = CubicSpline(t, P[:, 0]), CubicSpline(t, P[:, 1])
    tt = np.linspace(0, 1, 7000)
    x, y = sx(tt), sy(tt)
    s = np.concatenate([[0], np.cumsum(np.hypot(np.diff(x), np.diff(y)))])
    return x, y, s


def render(sid="s063"):
    rng = np.random.default_rng(6301)
    X, Y = grids()
    lin = np.zeros((H, W, 3), F32)

    # ------------------------------------------------------------ host galaxy (faint, round-ish, grainy) around the quasar
    I = sersic((H, W), QX + 8, QY + 6, 0.5, 0.82, 120, 2.6, 0.075, soft=0.5)
    I = I * lognoise(1, 0.12, 1 / 260, 1 / 5)
    lin += stars_from(I, float(I.sum()) * 1.0, np.array([1.0, 0.88, 0.70], F32), "old", rng, 140000, alpha=1.6, dyn=20, tint=0.35, smooth_frac=0.80, smooth_sig=(2.0, 6.0))
    # faint tidal fan on the far side
    fan = np.exp(-0.5 * (((X - (QX - 60)) * 0.8 + (Y - (QY + 70)) * 0.6) / 60.0) ** 2 - 0.5 * (((Y - (QY + 70)) * 0.8 - (X - (QX - 60)) * 0.6) / 18.0) ** 2) * lognoise(2, 0.5, 1 / 120, 1 / 6)
    lin += (fan * 0.006)[..., None] * np.array([0.85, 0.9, 1.0], F32)

    # ------------------------------------------------------------ jet: knots along a curved path
    cx, cy, cs = jet_curve()
    tree = cKDTree(np.stack([cx, cy], 1))
    x0, x1, y0, y1 = 200, 1200, 380, 1180
    Yb, Xb = np.mgrid[y0:y1, x0:x1].astype(np.float32)
    d, idx = tree.query(np.stack([Xb.ravel(), Yb.ravel()], 1), workers=-1)
    s = cs[idx].reshape(Xb.shape).astype(np.float32)
    dd = d.reshape(Xb.shape).astype(np.float32)
    # signed lateral offset
    tx = np.gradient(cx)[idx]; ty = np.gradient(cy)[idx]
    nrm = np.hypot(tx, ty)
    sg = ((Xb.ravel() - cx[idx]) * (-ty / nrm) + (Yb.ravel() - cy[idx]) * (tx / nrm)).reshape(Xb.shape)
    L = cs[-1]
    wob = 2.8 * noise1d(len(cs), 9, (700, 220, 70), (1.0, 0.6, 0.3))
    sgw = sg - np.interp(s, cs, wob)
    # knot list: (fraction along jet, length sigma, amplitude)
    knots = [(0.05, 7, 1.7), (0.11, 12, 0.6), (0.17, 9, 0.9), (0.24, 14, 0.5), (0.31, 10, 0.8), (0.40, 16, 0.55),
             (0.49, 12, 0.7), (0.58, 20, 0.7), (0.66, 12, 1.1), (0.73, 16, 0.9), (0.80, 14, 1.3), (0.86, 12, 1.0),
             (0.92, 16, 2.0), (0.955, 9, 1.5), (0.98, 6, 1.0)]
    fs = s / L
    along = np.zeros_like(s)
    for f, sl, a in knots:
        along += a * np.exp(-0.5 * ((s - f * L) / sl) ** 2)
    base = 0.62 * (1 - 0.8 * fs) * np.exp(0.9 * np.interp(s, cs, noise1d(len(cs), 11, (180, 60, 20), (1, 0.8, 0.6))))
    along = along + base
    width = (2.3 + 5.5 * fs ** 1.2)
    core = np.exp(-0.5 * (sgw / (width * (0.8 + 0.4 * lognoise(3, 0.3, 1 / 90, 1 / 5)[y0:y1, x0:x1]))) ** 2)
    sheath = 0.5 * np.exp(-0.5 * (sgw / (width * 4.5)) ** 2) * (0.5 + 0.5 * smoothstep(-0.5, 1.2, fn((y1 - y0, x1 - x0), 2.6, 13, fmin=1 / 150, fmax=1 / 6)))
    jet = (core * along * (1 - 0.35 * fs) + sheath * (0.45 * 0.30 * (1 - 0.8 * fs))) * smoothstep(8, 40, s)
    jet = jet * (1 - smoothstep(0.993, 1.0, fs))
    # knots are brighter in the core and bluer
    colj = np.array([0.50, 0.68, 1.0], F32)
    colw = np.array([0.85, 0.92, 1.0], F32)
    jt = np.clip(along / 2.0, 0, 1)[..., None]
    jetrgb = (jet * 0.30)[..., None] * (colj * (1 - jt) + colw * jt)
    lin[y0:y1, x0:x1] += jetrgb
    # tiny stellar grain in the brightest knots (unresolved clumps)
    kn = np.maximum(jet - 0.4, 0)
    xs, ys = sample_cdf(np.pad(kn, ((y0, H - y1), (x0, W - x1))), 400, rng)
    lin += star_layer(xs, ys, float(kn.sum()) * 0.08, colw, "young", rng, alpha=1.0, dyn=12, tint=0.2)

    # ------------------------------------------------------------ the quasar: PSF
    dx, dy = X - QX, Y - QY
    r = np.sqrt(dx * dx + dy * dy)
    psf = 55.0 * np.exp(-0.5 * (r / 2.0) ** 2) + 6.0 / (1 + (r / 3.2) ** 2.3) + 1.1 / (1 + (r / 11.0) ** 2.0) + 0.12 / (1 + (r / 46.0) ** 1.8)
    qcol = np.array([0.80, 0.88, 1.0], F32)
    lin += (psf * 0.7)[..., None] * qcol
    lin += (0.010 / (1 + (r / 70.0) ** 1.6))[..., None] * np.array([0.65, 0.78, 1.0], F32)
    # airy ring hint
    lin += (0.22 * np.exp(-0.5 * ((r - 15.5) / 1.4) ** 2) + 0.10 * np.exp(-0.5 * ((r - 27.0) / 2.0) ** 2))[..., None] * qcol * 0.6
    galib._spikes(lin, QX, QY, np.array([0.80, 0.9, 1.0], F32), 85.0, 420, 0.30, 1.6)
    galib._spikes(lin, QX, QY, np.array([0.80, 0.9, 1.0], F32), 14.0, 140, 0.30 + np.pi / 4, 1.2)

    # ------------------------------------------------------------ field
    lin += bg_galaxies(63, n=44, ymax=0.9, bright_n=8, amp_scale=1.3)
    lin += sky_base(63)
    lin += field_stars(6302, n=16000, fmin=0.008, alpha=1.36, fmax=5.0, spike_ang=0.3, n_spike=5, zone=(0.35, 0.98, 0.03, 0.8))
    lin += field_stars(6303, n=240, fmin=0.12, alpha=0.9, fmax=2.5, n_spike=0)
    return grade_save(lin, sid, exposure=1.8, bloom_amt=0.12, bloom_thr=0.9, sat=1.1)


if __name__ == "__main__":
    render()
