"""CLI for the emission / dark nebula family.

    python C:/code/python/luckyplz/scripts/stagebg/neb/render.py s001 [s007 ...]

writes C:/code/python/luckyplz/scripts/stagebg/out/<id>.png (600x1200 RGB, graded).
Add a scene: write scene_<name>.py with render(sid, seed=..., quiet=False) and register it in SCENES.
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

SCENES = {
    "s001": ("scene_horsehead", {}),
    "s007": ("scene_orion", {}),
    "s012": ("scene_pillars", {}),
    "s018": ("scene_carina", {}),
}


def main(argv):
    import importlib
    ids = argv or sorted(SCENES)
    for sid in ids:
        if sid not in SCENES:
            print("unknown scene", sid, "(known: %s)" % ", ".join(sorted(SCENES)))
            return 2
        mod, kw = SCENES[sid]
        print("== %s (%s)" % (sid, mod), flush=True)
        importlib.import_module(mod).render(sid, **kw)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
