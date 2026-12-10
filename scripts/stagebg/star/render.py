"""CLI: python render.py s004 [s009 ...]  ->  scripts/stagebg/out/<id>.png (600x1200 master)."""
import importlib
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from slib import Timer

SCENES = {'s004': 'helix', 's009': 'crab', 's011': 'ring', 's017': 'cateye'}


def main(ids):
    for sid in ids:
        if sid not in SCENES:
            print('unknown scene', sid)
            continue
        print('==', sid, SCENES[sid], flush=True)
        T = Timer()
        mod = importlib.import_module(SCENES[sid])
        p = mod.render(sid, T)
        print('wrote', p, '%.0fs' % T.total(), flush=True)


if __name__ == '__main__':
    main(sys.argv[1:] or list(SCENES))
