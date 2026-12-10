"""Fjord terrain: a glacially carved channel with steep cliff walls on both sides (heightfield on its own grid)."""
import numpy as np
from skylib import *
from terrain import *


def channel_centre(Y, amp=110.0, bend=700.0):
    return amp * np.sin(Y / 2600.0) + bend * (np.clip(Y, 0, None) / 9000.0) ** 2.2


def fjord_walls(x0, x1, y0, y1, res, seed, hw0=370.0, hw1=520.0, Hw=720.0, plateau=0.0, wl=600.0, detail=1.0,
                talus=60.0, erode_iters=20, amp=110.0, bend=700.0):
    shape = grid_xy(x0, x1, y0, y1, res)
    ny, nx = shape
    X = (x0 + np.arange(nx, dtype=F32) * res)[None, :]
    Y = (y0 + np.arange(ny, dtype=F32) * res)[:, None]
    xc = channel_centre(Y, amp, bend)
    hw = hw0 + (hw1 - hw0) * smoothstep(0, 5000, Y)
    wob = fnoise(shape, 2.3, seed + 1, fmin=res / 900.0, fmax=res / 25.0)
    wob2 = fnoise(shape, 2.0, seed + 2, fmin=res / 60.0, fmax=res / 3.0)
    d = np.abs(X - xc) - hw + 26.0 * wob + 5.0 * wob2
    t = np.maximum(d, 0)
    mass = fnoise(shape, 2.6, seed + 3, fmin=res / 3200.0, fmax=res / 500.0)
    mass = np.clip(0.80 + 0.30 * mass, 0.3, 1.5)
    rm = ridged_mf(shape, res, wl, 11, seed + 4, gain=2.4, sharp=1.4)
    rm = rm / max(float(np.percentile(rm, 99.5)), 1e-6)
    prof = (1.0 - np.exp(-t / 120.0)) ** 0.8
    h = Hw * mass * prof * (0.55 + detail * 0.75 * rm)
    h = h + 0.28 * t * smoothstep(0, 600, t) * (0.6 + 0.8 * rm)          # the plateau keeps rising inland
    h = np.where(d <= 0, -6.0 + 0.002 * d, h)
    h = thermal(h, res, talus, erode_iters, 0.45)
    h = smooth_valleys(h, res, 2.5 * res, 24.0, fill=0.08)
    return h.astype(F32)


def fjord_colour(L, seed, snowline=330.0):
    """very dark cliffs, snow only where it can lie (gentle ledges, plateau), water-washed black rock at the foot"""
    colour_layer(L, seed, snowline=snowline, forest_top=60.0, steep=(58.0, 76.0))
    h = L.h
    sl = slope_deg(h, L.res)
    wet = smoothstep(14.0, 2.0, h) * smoothstep(40.0, 65.0, sl)
    L.col = L.col * (1 - 0.5 * wet[..., None])
    L.col = L.col * np.array([0.9, 0.95, 1.0], F32)[None, None, :]
    return L


def fjord_walls2(x0, x1, y0, y1, res, seed, hw0=330.0, hw1=420.0, Hw=1000.0, Lw=260.0, wl=700.0, talus=56.0,
                 erode_iters=8, amp=110.0, bend=700.0, gully=0.12, peak=0.80):
    """glacially carved valley: U cross-section (near-vertical foot easing to a shoulder), gullies running up the
    walls, ridged peaks only on the upper part, plateau that keeps rising inland."""
    shape = grid_xy(x0, x1, y0, y1, res)
    ny, nx = shape
    X = (x0 + np.arange(nx, dtype=F32) * res)[None, :]
    Y = (y0 + np.arange(ny, dtype=F32) * res)[:, None]
    xc = channel_centre(Y, amp, bend)
    hw = hw0 + (hw1 - hw0) * smoothstep(0, 5000, Y)
    bay = fnoise((ny, 1), 2.2, seed + 12, fmin=res / 2600.0, fmax=res / 500.0) * 0.0
    wob = fnoise(shape, 2.3, seed + 1, fmin=res / 1400.0, fmax=res / 30.0)
    wob2 = fnoise(shape, 2.0, seed + 2, fmin=res / 80.0, fmax=res / 4.0)
    bays = fnoise(shape, 2.6, seed + 13, fmin=res / 3000.0, fmax=res / 500.0)
    d = np.abs(X - xc) - hw + 28.0 * wob + 4.0 * wob2 - 140.0 * bays * smoothstep(0, 300, np.abs(X - xc) - hw + 300)
    t = np.maximum(d, 0)
    mass = np.clip(0.80 + 0.65 * fnoise(shape, 2.0, seed + 3, fmin=res / 2200.0, fmax=res / 180.0), 0.22, 1.9)
    base = Hw * mass * (1.0 - np.exp(-t / Lw)) ** 0.95 + 0.22 * t * smoothstep(0, 900, t)
    rm = ridged_mf(shape, res, wl, 11, seed + 4, gain=2.4, sharp=1.35)
    rm = rm / max(float(np.percentile(rm, 99.5)), 1e-6)
    g = smoothstep(0.22 * Hw, 0.85 * Hw, base)
    h = base * (0.70 + 0.45 * rm * g) + peak * Hw * rm * g * mass
    gn = fnoise(shape, 1.4, seed + 6, fmin=res / 260.0, fmax=res / (4.0 * res), aniso=(1.0, 0.16))
    gr = np.clip(1 - np.abs(gn) / 1.4, 0, 1) ** 2.2
    h = h - gully * Hw * gr * smoothstep(0.08 * Hw, 0.5 * Hw, base) * (1 - 0.6 * g)
    h = np.where(d <= 0, -6.0 + 0.002 * d, h)
    h = thermal(h, res, talus, erode_iters, 0.45)
    h = smooth_valleys(h, res, 2.5 * res, 26.0, fill=0.05)
    return h.astype(F32)
