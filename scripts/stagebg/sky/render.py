"""DIRECTOR NOTE (2026-12-10): for NEW scenes use photoscape.py - see sc_s005.py and sc_s015.py, which replaced
the Blender versions of stages 5 and 15 (plastic low-polygon terrain, comb-like aurora). photoscape gives a
physically projected aurora, pixel-detail snow mountains and a calm-water mirror in plain numpy. The Blender
path below is kept only because s010 and s020 still use it.
New scenes: write sky/sc_<id>.py with render(sid); python scripts/stagebg/render.py <id> finds it."""
"""CLI: python sky/render.py s005 [s010 s015 s020] [--scale 1.0] [--redo plate_1,bl_1]
Renders each scene at full quality (2x supersample, Lanczos down) and writes out/<id>.png (600x1200 RGB)."""
import os
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import importlib
import skylib
from common import finish, save_master

FIN = {"s005": dict(target=0.14, sat=1.12), "s010": dict(target=0.15, white_mix=0.25, sat=1.1), "s015": dict(target=0.13)}


def render(sid, scale=1.0, redo=()):
    m = importlib.import_module(sid)
    lin, cam = m.run(scale, set(redo))
    if sid == "s020":
        ex = 0.78 * skylib.auto_expose_hue(lin, 0.12, white_mix=0.25)
        lin = m.paste_moon(lin, cam, ex, peak=1.7)
        enc, ex = finish(lin, sid, target=0.12, exposure=ex, white_mix=0.25)
    else:
        enc, ex = finish(lin, sid, **FIN[sid])
    return save_master(enc, sid)


if __name__ == "__main__":
    a = sys.argv[1:]
    scale, redo, ids = 1.0, [], []
    i = 0
    while i < len(a):
        if a[i] == "--scale":
            scale = float(a[i + 1]); i += 2
        elif a[i] == "--redo":
            redo = a[i + 1].split(","); i += 2
        else:
            ids.append(a[i]); i += 1
    for sid in ids:
        print(sid, "->", render(sid, scale, redo), flush=True)
