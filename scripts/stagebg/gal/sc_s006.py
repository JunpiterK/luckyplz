# -*- coding: utf-8 -*-
"""s006 WHIRLPOOL GALAXY, director's pass (2026-12-10): same generator (spiral.py), new numbers.

The first version drew the arms as smooth beige ribbons with crisp edges (strong smooth old-star arm term,
almost no resolved grain), which read as a paper swirl. In photographs of M51 the arms are strings of knots:
blue clusters and pink H II beads, ragged on both sides, with dark feathered lanes on the inner edge and only a
faint disc in between.

    python sc_s006.py [sid]      (default writes out/s006.png)
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import render as R

TUNE = dict(sharp=4.2, oarm=1.5, k_old=0.50, old_grain=0.30, old_dyn=30, smooth=0.42, bead=1.35, clump=1.0,
            wob=(0.36, 0.09), old_arm_tex=0.09, disc_tex=0.09, tau=3.2, feather=0.85, n_hii=1700, gain=0.46,
            n_young=420000, young_blur=1.1, tau_blur=1.1)


def render(sid='s006'):
    R.SPEC['s006'].update(TUNE)
    lin = R.SCENES['s006']()
    return R.finish_scene(lin, sid, **R.GRADE['s006'])


if __name__ == '__main__':
    render(sys.argv[1] if len(sys.argv) > 1 else 's006')
