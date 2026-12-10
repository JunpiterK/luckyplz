# -*- coding: utf-8 -*-
"""s008 ORBITAL SUNRISE, director's pass (2026-12-10): same physically based scene (scenes.sunrise) with three
changes made at composite time (the cached Blender render and atmosphere are re-used):
  * the night side under the spacecraft is no longer a grey noise floor: the cloud deck is softened, cooled to
    moonlight blue and dimmed toward the bottom, where the blocks pile up;
  * the empty upper sky gets a faint Milky Way and three times the stars (still masked by the sun's glare);
  * nothing else moves: limb, airglow, sun and starburst are the originals.

    python sc_s008.py [sid]
"""
import os
import sys

import numpy as np
from scipy import ndimage as ndi

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, '..', 'sky'))
import scenes
import lib
import photoscape as ps

DIM, SOFT = 0.40, 2.4                      # how far the lower clouds are dimmed / blurred (final-pixel sigma)
TINT = (0.80, 0.95, 1.24)                  # moonlight
MW_GAIN, STAR_GAIN = 0.031, 1.2


def _rows(h):
    k = (np.arange(h, dtype=np.float32) / h)[:, None]
    t = np.clip((k - 0.50) / (0.76 - 0.50), 0, 1)
    return t * t * (3 - 2 * t)


def milky_way(h, w, seed=808):
    """faint band from the upper left corner down toward the limb: glow, knots, dust lanes."""
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    u, v = x / w, y / w
    ang = np.radians(-58.0)
    dx, dy = u - 0.26, v - 0.42
    across = dx * np.cos(ang) + dy * np.sin(ang)
    along = -dx * np.sin(ang) + dy * np.cos(ang)
    big = ps.fnoise2((h, w), seed, beta=2.9, lmin=w / 10.0)
    mid = ps.fnoise2((h, w), seed + 1, beta=2.5, lmin=6.0, lmax=w / 3.0)
    lane = ps.fnoise2((h, w), seed + 2, beta=2.7, lmin=10.0, lmax=w / 2.0, aniso=(1.0, 2.6))
    lane = ndi.rotate(lane, 32.0, reshape=False, mode='reflect', order=1)
    prof = np.exp(-(across / (0.16 + 0.03 * big)) ** 2) * np.exp(-(np.abs(along) / 1.25) ** 3)
    glow = prof * np.exp(0.55 * big + 0.42 * mid)
    dust = np.exp(-2.6 * np.clip(0.5 + 0.75 * lane, 0, 1.4) * np.exp(-(across / 0.060) ** 2))
    core = np.exp(-(across / 0.085) ** 2)
    col = np.array([0.80, 0.86, 1.0], np.float32) * (1 - core[..., None]) + np.array([1.0, 0.90, 0.74], np.float32) * core[..., None]
    return (col * (glow * dust)[..., None]).astype(np.float32)


def render(sid='s008'):
    h, w, S = scenes.H * scenes.S, scenes.W * scenes.S, scenes.S
    t = _rows(h)
    gain = (1.0 - DIM * t)[..., None] * (1 - t[..., None] * (1 - np.array(TINT, np.float32)))
    scenes.AG_SURF_GAIN = np.broadcast_to(gain[:, None, :] if gain.ndim == 2 else gain, (h, w, 3)).astype(np.float32)

    go0 = scenes._go

    def go(cfg, tag, reuse):
        r = go0(cfg, tag, reuse).copy()
        soft = np.stack([ndi.gaussian_filter(r[..., c], SOFT * S) for c in range(3)], -1)
        m = t[..., None] * 0.85
        r[..., :3] = r[..., :3] * (1 - m) + soft * m
        return r
    scenes._go = go

    sf0 = lib.starfield

    def starfield(seed, **kw):
        kw['n'] = 26000
        st = sf0(seed, **kw) * STAR_GAIN
        mw = milky_way(h, w)
        dens = lib.luma(mw); dens = dens / dens.max()
        st = st + sf0(seed + 5, n=42000, fmin=0.0015, fmax=0.05, slope=1.3, density=0.03 + dens, n_bright=0) * 0.8
        return st + mw * (MW_GAIN / 3.0)          # the caller multiplies stars by 3
    lib.starfield = starfield
    os.environ['LP_ATMO'] = '1'
    try:
        scenes.sunrise(sid, quick=False, reuse=True)
    finally:
        scenes._go, lib.starfield = go0, sf0


if __name__ == '__main__':
    render(sys.argv[1] if len(sys.argv) > 1 else 's008')
