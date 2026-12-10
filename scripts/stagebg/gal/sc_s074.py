# -*- coding: utf-8 -*-
"""s074 COSMIC WEB - a real (2D) Zel'dovich-approximation structure-formation run: a Gaussian random potential displaces a
particle lattice until it has collapsed into pancakes, filaments and nodes. Rendered like a simulation visualisation:
log-density colour ramp (indigo voids -> violet -> cyan -> white nodes) plus galaxies sampled from the dense regions."""
import numpy as np
import scipy.fft as sfft
from lib_galB import *


def potential_disp(shape, beta, seed, fmin, fmax, amp):
    d = fn(shape, beta, seed, fmin=fmin, fmax=fmax)
    Fk = sfft.fft2(d)
    ky = np.fft.fftfreq(shape[0])[:, None] * 2 * np.pi
    kx = np.fft.fftfreq(shape[1])[None, :] * 2 * np.pi
    k2 = ky * ky + kx * kx
    k2[0, 0] = 1
    psi_y = np.real(sfft.ifft2(1j * ky / k2 * Fk))
    psi_x = np.real(sfft.ifft2(1j * kx / k2 * Fk))
    s = np.sqrt((psi_x ** 2 + psi_y ** 2).mean())
    return psi_x / s * amp, psi_y / s * amp


def cic(xs, ys, w, shape):
    h, wd = shape
    x0, y0 = np.floor(xs).astype(np.int64), np.floor(ys).astype(np.int64)
    fx, fy = xs - x0, ys - y0
    out = np.zeros(h * wd, np.float64)
    for dx, dy, wt in ((0, 0, (1 - fx) * (1 - fy)), (1, 0, fx * (1 - fy)), (0, 1, (1 - fx) * fy), (1, 1, fx * fy)):
        xi, yi = x0 + dx, y0 + dy
        ok = (xi >= 0) & (xi < wd) & (yi >= 0) & (yi < h)
        out += np.bincount(yi[ok] * wd + xi[ok], weights=(w * wt)[ok], minlength=h * wd)
    return out.reshape(h, wd).astype(np.float32)


def ramp(t):
    """t >= 0 log-density-ish -> rgb. dark indigo, violet, blue, cyan, white; warm tint only in the densest nodes."""
    stops = [(0.00, (0.000, 0.000, 0.000)), (0.10, (0.020, 0.012, 0.070)), (0.30, (0.080, 0.045, 0.300)),
             (0.52, (0.200, 0.150, 0.800)), (0.72, (0.200, 0.560, 1.000)), (0.88, (0.600, 0.920, 1.000)),
             (1.00, (1.000, 0.950, 0.900)), (1.30, (1.0, 0.85, 0.65))]
    xs = [s[0] for s in stops]
    out = np.zeros(t.shape + (3,), F32)
    for c in range(3):
        out[..., c] = np.interp(t, xs, [s[1][c] for s in stops])
    return out


def render(sid="s074"):
    rng = np.random.default_rng(7401)
    NY, NX = 1700, 850
    # large + small scale displacement (small scale gives wiggly, branching sub-filaments)
    px1, py1 = potential_disp((NY, NX), 1.6, 1, fmin=1 / 700, fmax=1 / 30, amp=105.0)
    px2, py2 = potential_disp((NY, NX), 1.2, 2, fmin=1 / 120, fmax=1 / 6, amp=15.0)
    qy, qx = np.mgrid[0:NY, 0:NX].astype(np.float32)
    sx, sy = W / NX, H / NY
    qx = (qx + rng.random(qx.shape).astype(np.float32) * 1.0) * sx
    qy = (qy + rng.random(qy.shape).astype(np.float32) * 1.0) * sy
    X = (qx + (px1 + px2) * 1.0).ravel()
    Y = (qy + (py1 + py2) * 1.0).ravel()
    X = np.mod(X + 60, W)
    Y = np.mod(Y + 40, H)
    env = (1 - 0.88 * smoothstep(0.40, 0.92, Y / H)) * (0.55 + 0.45 * smoothstep(0.0, 0.10, Y / H))
    w = env.astype(np.float32)
    dens = cic(X, Y, w, (H, W))
    d1 = blur(dens, 0.9)
    d2 = blur(dens, 2.6)
    d3 = blur(dens, 8.0)
    # pre-normalise to mean particle count per pixel
    m = dens.mean() * 4
    d4 = blur(dens, 3.2)
    lo = 1 - smoothstep(0.10, 0.55, d2 / m)           # void / sheet regions get the wide kernel (no lattice moire)
    d1a = d1 * (1 - lo) + d4 * lo
    t_fine = np.log1p(d1a / m * 1.4)
    t_wide = np.log1p(d2 / m * 1.0)
    t_glow = np.log1p(d3 / m * 0.8)
    T = 0.50 * t_fine + 0.34 * t_wide + 0.22 * t_glow
    T = T / np.percentile(T, 99.7)
    lin = ramp(np.clip(T * 0.94, 0, 1.0)) * 0.85
    lin = lin ** 1.0
    # galaxies: sampled where the density is high, dots of every size, warm in nodes, bluish in filaments
    gd = np.maximum(d2, 0) ** 1.7
    gd = gd + gd.mean() * 0.15
    xs, ys = sample_cdf(gd, 70000, rng)
    dloc = ndi.map_coordinates(T, [ys, xs], order=1)
    temps = np.where(dloc > 0.75, rng.uniform(4800, 7000, len(xs)), rng.uniform(6500, 16000, len(xs)))
    cols = kelvin(temps)
    fl = powerlaw_flux(len(xs), rng, 1.5, 1.0, 40.0) * 0.016
    gal = np.zeros((H, W, 3), F32)
    splat(gal, xs, ys, cols * fl[:, None])
    lin += blur(gal, 0.8) * 1.6
    # the biggest clusters: a few visible bright knots with a halo of member galaxies
    pk = ndi.maximum_filter(d3, size=90)
    nodes = np.argwhere((d3 == pk) & (d3 > np.percentile(d3, 99.93)))
    print("nodes", len(nodes))
    for (y, x) in nodes[:24]:
        lin[max(y - 1, 0):y + 2, max(x - 1, 0):x + 2] += np.array([1.0, 0.82, 0.55], F32) * 0.5
    lin += stars_from(np.maximum(d3 - np.percentile(d3, 99.6), 0), 1.0, np.array([1.0, 0.8, 0.55], F32), "old", rng, 3000, alpha=1.2, dyn=10, tint=0.3, smooth_frac=0.0)
    lin = lin * 1.0
    # very faint foreground stars (a few) so the frame reads as a picture of the sky, not a plot
    lin += field_stars(7402, n=900, fmin=0.01, alpha=1.5, fmax=1.2, n_spike=0, flux_gain=0.5)
    lin += sky_base(74, tint=(0.0016, 0.0014, 0.0046), haze=0.002)
    return grade_save(lin, sid, exposure=0.95, bloom_amt=0.13, bloom_thr=0.7, sat=1.1, vig=0.2)


if __name__ == "__main__":
    render()
