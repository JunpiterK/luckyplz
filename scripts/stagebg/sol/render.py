# -*- coding: utf-8 -*-
"""CLI:  python render.py s002 [s008 ...]   ->  scripts/stagebg/out/<id>.png (600x1200 RGB, graded)
Scene recipes live in scenes.py (one function per scene, built from the reusable generators in
tex.py / lib.py / bl_scene.py)."""
import sys, os, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import scenes

if __name__ == '__main__':
    ids = [a for a in sys.argv[1:] if not a.startswith('-')]
    flags = [a for a in sys.argv[1:] if a.startswith('-')]
    for sid in ids:
        t = time.time()
        fn = scenes.SCENES[sid]
        fn(sid, quick='--quick' in flags, reuse='--reuse' in flags)
        print(sid, 'done in %.0fs' % (time.time() - t))
