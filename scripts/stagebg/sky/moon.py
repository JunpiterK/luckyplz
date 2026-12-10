"""Procedural full Moon: maria with ragged coasts, mottled highlands, power-law craters (foreshortened toward the limb),
bright rayed craters (Tycho, Copernicus, Kepler, Aristarchus), faint limb darkening.  Disk coordinates: x right, y up, radius 1.

moon_disk(R, seed) -> (3, 2R, 2R) linear albedo-ish radiance (about 0.35 highlands / 0.2 maria), alpha (2R,2R)
"""
import numpy as np
from skylib import *

# approximate near-side layout (x right, y up, unit disk): (x, y, radius, strength)
MARIA = [
    (-0.30, 0.40, 0.255, 1.00),   # Imbrium
    (0.17, 0.44, 0.175, 0.95),    # Serenitatis
    (0.40, 0.12, 0.215, 0.95),    # Tranquillitatis
    (0.70, 0.30, 0.095, 1.00),    # Crisium
    (0.66, -0.13, 0.12, 0.70),    # Fecunditatis
    (0.42, -0.15, 0.085, 0.80),   # Nectaris
    (-0.66, 0.06, 0.26, 0.85),    # Oceanus Procellarum
    (-0.50, -0.30, 0.13, 0.85),   # Humorum / Nubium region
    (-0.22, -0.34, 0.13, 0.80),   # Nubium
    (0.02, 0.22, 0.075, 0.85),    # Vaporum / Medii
    (-0.10, 0.82, 0.07, 0.75),    # Frigoris (patchy)
    (-0.34, 0.85, 0.055, 0.7),
    (0.10, 0.83, 0.05, 0.6),
    (-0.80, 0.30, 0.10, 0.7),     # Procellarum north lobe
    (0.60, 0.56, 0.06, 0.6),      # Lacus
]
RAYED = [  # (x, y, radius, ray length, strength)
    (-0.12, -0.80, 0.030, 1.9, 1.0),   # Tycho
    (-0.34, 0.12, 0.028, 0.75, 0.8),   # Copernicus
    (-0.52, 0.10, 0.018, 0.40, 0.6),   # Kepler
    (-0.66, 0.28, 0.020, 0.40, 0.8),   # Aristarchus
    (0.64, -0.28, 0.018, 0.55, 0.5),   # Langrenus-ish
    (-0.10, 0.70, 0.030, 0.0, 0.0),    # Plato (dark floor handled as a mare blob)
]


def _warp_noise(n, seed, scale):
    return fnoise((n, n), 2.6, seed, fmin=1.0 / (scale * n), fmax=0.5)


def moon_disk(R, seed=7, ss=3):
    n = int(2 * R * ss)
    Rs = n / 2.0
    yy, xx = np.mgrid[0:n, 0:n].astype(F32)
    x = (xx - Rs + 0.5) / Rs
    y = -(yy - Rs + 0.5) / Rs
    r2 = x * x + y * y
    inside = r2 < 1.0
    rng = np.random.default_rng(seed)

    # highland mottling at several scales
    hi = 0.355
    mott = (0.10 * fnoise((n, n), 2.8, seed + 1, fmin=1 / (0.5 * n), fmax=1 / 8.0) +
            0.06 * fnoise((n, n), 2.0, seed + 2, fmin=1 / (0.1 * n), fmax=0.5) +
            0.025 * fnoise((n, n), 1.2, seed + 3, fmin=1 / 24.0, fmax=0.5))
    alb = hi * (1 + mott)

    # maria: union of blobs with warped, ragged coasts
    wn1 = fnoise((n, n), 2.5, seed + 4, fmin=1 / (0.9 * n), fmax=1 / (0.03 * n))
    wn2 = fnoise((n, n), 2.0, seed + 5, fmin=1 / (0.2 * n), fmax=1 / 6.0)
    xw, yw = x + 0.045 * wn1 + 0.008 * wn2, y + 0.045 * np.roll(wn1, 137, 0) + 0.008 * np.roll(wn2, 91, 1)
    M = np.zeros((n, n), F32)
    for (mx, my, mr, ms) in MARIA:
        d = np.sqrt((xw - mx) ** 2 + (yw - my) ** 2) / mr
        M = np.maximum(M, ms * np.exp(-(d ** 2.6) * 0.9))
    M = smoothstep(0.30, 0.55, M)
    mare_tone = 0.60 + 0.07 * fnoise((n, n), 2.4, seed + 6, fmin=1 / (0.4 * n), fmax=1 / (0.02 * n)) \
        + 0.03 * fnoise((n, n), 1.6, seed + 7, fmin=1 / 40.0, fmax=0.5)
    alb = alb * (1 - M) + alb * (0.50 + 0.30 * mare_tone / 0.6) * M

    # craters (power law), foreshortened by cos(limb angle) along the radial direction
    delta = np.zeros((n, n), F32)
    relief = np.zeros((n, n), F32)
    ncr = 5200
    u = rng.random(ncr)
    rad = 0.0016 * (1 - u * (1 - (0.0016 / 0.075) ** 1.7)) ** (-1 / 1.7)     # radius in disk units, 0.0016..0.075
    cx = rng.uniform(-1, 1, ncr)
    cy = rng.uniform(-1, 1, ncr)
    ok = (cx * cx + cy * cy) < 0.97
    cx, cy, rad = cx[ok], cy[ok], rad[ok]
    fresh = rng.random(len(cx)) ** 3.5
    for i in range(len(cx)):
        px, py, pr = cx[i], cy[i], rad[i]
        rr_ = np.hypot(px, py)
        mu = np.sqrt(max(1 - rr_ * rr_, 0.02))
        # ellipse: compressed along radial direction by mu
        ux, uy = (px / rr_, py / rr_) if rr_ > 1e-4 else (1.0, 0.0)
        half = int(min(pr * Rs * 2.6, 190)) + 2
        ix, iy = int(px * Rs + Rs), int(-py * Rs + Rs)
        x0_, x1_, y0_, y1_ = max(ix - half, 0), min(ix + half + 1, n), max(iy - half, 0), min(iy + half + 1, n)
        if x1_ <= x0_ or y1_ <= y0_:
            continue
        gx = (x[y0_:y1_, x0_:x1_] - px)
        gy = (y[y0_:y1_, x0_:x1_] - py)
        a = (gx * ux + gy * uy) / (pr * mu)
        b = (-gx * uy + gy * ux) / pr
        q = np.sqrt(a * a + b * b)
        mareq = M[min(max(iy, 0), n - 1), min(max(ix, 0), n - 1)]
        f = fresh[i]
        floor = -(0.06 + 0.10 * f) * smoothstep(1.0, 0.7, q) * (1 - 0.4 * mareq)
        rim = (0.05 + 0.20 * f) * np.exp(-((q - 1.0) / 0.20) ** 2)
        ej = (0.02 + 0.22 * f) * np.clip(1 - (q - 1.0) / 1.3, 0, 1) * (q > 1.0) * smoothstep(1.0, 1.1, q)
        delta[y0_:y1_, x0_:x1_] += (floor + rim + ej).astype(F32)
        # shallow relief for edge shading (light from the upper left)
        hh = -(1 - np.clip(q, 0, 1) ** 2) * (q < 1) * 0.5 + 0.35 * np.exp(-((q - 1.0) / 0.22) ** 2)
        relief[y0_:y1_, x0_:x1_] += (hh * min(pr * 18, 1.2)).astype(F32)
    alb = alb * (1 + np.clip(delta, -0.5, 0.9))

    # rayed craters
    for (rx, ry, rr_, L, st) in RAYED:
        if L <= 0:
            continue
        dx, dy = x - rx, y - ry
        dist = np.sqrt(dx * dx + dy * dy)
        th = np.arctan2(dy, dx)
        ang = np.linspace(-np.pi, np.pi, 720)
        rn = fnoise((720,), 0.5, seed + 40 + int(abs(rx) * 100), fmin=1 / 60.0, fmax=0.5)
        rn = np.clip(0.5 + 0.9 * rn, 0, 1.6) ** 1.8
        rays = np.interp(th, ang, rn).astype(F32)
        fall = np.exp(-np.maximum(dist - rr_ * 1.3, 0) / (0.22 * L)) * (dist > rr_ * 1.2)
        bright = st * (0.30 * rays * fall + 0.8 * np.exp(-(np.maximum(dist - rr_, 0) / (0.9 * rr_)) ** 1.5) * (dist > rr_ * 0.6))
        alb = alb * (1 + 0.60 * bright) + 0.10 * st * bright * (dist < rr_ * 1.5)
    # dark floor of Plato-like craters + a few dark halo craters inside maria
    # relief shading: very mild (a full moon is flat lit); stronger toward the limb
    gy_, gx_ = np.gradient(ndi.gaussian_filter(relief, 1.2))
    shade = 1.0 + 0.9 * (-gx_ * 0.7 + gy_ * 0.7) * (0.25 + 1.2 * r2)
    alb = alb * np.clip(shade, 0.6, 1.5)
    # limb: slight darkening, slightly warmer
    mu_g = np.sqrt(np.clip(1 - r2, 0, 1))
    alb = alb * (0.80 + 0.20 * mu_g ** 0.35)
    alb = alb * inside
    # colour: warm grey; maria slightly bluer/greyer, highlands slightly yellow
    tint = np.array([1.0, 0.93, 0.80], F32)
    mareT = np.array([0.98, 0.96, 0.95], F32)
    colr = (tint[:, None, None] * (1 - 0.55 * M)[None] + mareT[:, None, None] * 0.55 * M[None]) * alb[None]
    # downsample (area)
    def ds(a):
        if ss == 1:
            return a
        return a.reshape(a.shape[0] // ss, ss, a.shape[1] // ss, ss).mean((1, 3))
    rgb = np.stack([ds(colr[c]) for c in range(3)])
    alpha = ds(inside.astype(F32))
    return rgb.astype(F32), alpha.astype(F32)
