# -*- coding: utf-8 -*-
"""s019 PINWHEEL GALAXY, director's pass (2026-12-10): same generator (spiral.py), new numbers - see sc_s006.py.
M101 is loose and lopsided: broad ragged arms made of knots, a small core, a faint disc in between.

    python sc_s019.py [sid]      (default writes out/s019.png)
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import render as R

TUNE = dict(sharp=3.4, oarm=1.0, k_old=0.42, old_grain=0.30, old_dyn=30, smooth=0.40, bead=1.25, clump=1.0,
            wob=(0.44, 0.10), lop=0.09, old_arm_tex=0.09, disc_tex=0.09, tau=2.6, feather=0.7, n_hii=1900,
            gain=0.48, n_young=460000, young_blur=1.1, tau_blur=1.1)


def render(sid='s019'):
    R.SPEC['s019'].update(TUNE)
    lin = R.SCENES['s019']()
    return R.finish_scene(lin, sid, **R.GRADE['s019'])


if __name__ == '__main__':
    render(sys.argv[1] if len(sys.argv) > 1 else 's019')
