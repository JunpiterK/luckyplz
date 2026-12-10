"""s009 CRAB NEBULA, director's pass (2026-12-10) on top of crab.py.

The first version had the right ingredients (blue synchrotron glow caged in red-orange filaments) inside an outline
as clean as a cut-out oval: the glow stopped at one radius and a belt of rim filaments ran around it like a frame.
Photographs show a ragged edge: lobes and bays, filaments poking out as fingers, the blue glow dying away well
inside the cage, a faint halo outside. The scene function is long and only a dozen numbers change, so this file
patches the source text of crab.render_crab (every replacement must match exactly once) instead of copying it.

    python sc_s009.py [sid]      (default writes out/s009.png)
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

PATCH = [
    # a ragged outline: bigger lobes, low-frequency bays
    ("lobes = 0.035 * np.sin(5 * phi + 0.6) + 0.022 * np.sin(9 * phi + 2.1) + 0.012 * np.sin(14 * phi + 4.0)",
     "lobes = 0.060 * np.sin(5 * phi + 0.6) + 0.040 * np.sin(9 * phi + 2.1) + 0.024 * np.sin(14 * phi + 4.0)"),
    ("edge_hi = 0.010 * fnoise((H, W), 2.4, seed + 4, fmin=1 / 200, fmax=1 / 12)",
     "edge_hi = 0.060 * fnoise((H, W), 2.6, seed + 4, fmin=1 / 420, fmax=1 / 30) + 0.012 * fnoise((H, W), 2.2, seed + 5, fmin=1 / 60, fmax=1 / 8)"),
    # the glow dies away inside the cage
    ("prof *= 1 - smoothstep(0.84, 1.00, rho_e)", "prof *= 1 - smoothstep(0.66, 1.02, rho_e)"),
    # filaments thin out gradually instead of stopping at a line
    ("dens_all = (0.22 + 0.78 * smoothstep(0.35, 0.92, rho_e)) * (1 - smoothstep(0.98, 1.08, rho_e))",
     "dens_all = (0.22 + 0.78 * smoothstep(0.35, 0.92, rho_e)) * (1 - smoothstep(0.92, 1.16, rho_e))"),
    ("fld_rim = vector_field(seed + 25, 1 / 600, 1 / 130, bias=tang, bias_w=0.92)",
     "fld_rim = vector_field(seed + 25, 1 / 600, 1 / 130, bias=tang, bias_w=0.50)\n"
     "    fld_out = vector_field(seed + 26, 1 / 500, 1 / 110, bias=(gx_ / gn, gy_ / gn), bias_w=0.85)\n"
     "    dens_out = smoothstep(0.84, 0.98, rho_e) * (1 - smoothstep(1.06, 1.26, rho_e))"),
    ("dens_rim = smoothstep(0.78, 0.92, rho_e) * (1 - smoothstep(0.97, 1.05, rho_e))",
     "dens_rim = smoothstep(0.74, 0.90, rho_e) * (1 - smoothstep(0.95, 1.12, rho_e))"),
    ("dens_mid = (0.20 + 0.80 * smoothstep(0.35, 0.88, rho_e)) * (1 - smoothstep(0.96, 1.06, rho_e))",
     "dens_mid = (0.20 + 0.80 * smoothstep(0.35, 0.88, rho_e)) * (1 - smoothstep(0.90, 1.12, rho_e))"),
    ("        ('rim', dens_rim, 95, 300, (3.0, 6.0), (0.5, 1.0), 1 / 300, 0.004, fld_rim, 0.9),",
     "        ('rim', dens_rim, 60, 220, (2.6, 5.0), (0.45, 0.9), 1 / 220, 0.006, fld_rim, 0.6),\n"
     "        ('out', dens_out, 150, 110, (1.6, 3.2), (0.35, 0.85), 1 / 160, 0.004, fld_out, 0.85),"),
    ("    F = Fs['hero'] + Fs['rim'] + Fs['mid'] + Fs['thin']", "    F = Fs['hero'] + Fs['rim'] + Fs['mid'] + Fs['thin'] + Fs['out']"),
    ("    F = F * (1 - smoothstep(1.00, 1.10, rho_e))", "    F = F * (1 - smoothstep(1.02, 1.30, rho_e))"),
    ("haze = smoothstep(0.35, 0.95, rho_e) * (1 - smoothstep(0.98, 1.10, rho_e)) * lognorm(seed + 31, 0.6, 1 / 300, 1 / 20) * 0.012",
     "haze = smoothstep(0.35, 0.95, rho_e) * (1 - smoothstep(0.95, 1.40, rho_e)) * lognorm(seed + 31, 0.6, 1 / 300, 1 / 20) * 0.020"),
]


def _module():
    import types
    src = open(os.path.join(HERE, 'crab.py'), encoding='utf-8').read()
    for a, b in PATCH:
        assert src.count(a) == 1, 'crab.py changed, patch no longer applies: ' + a[:60]
        src = src.replace(a, b)
    m = types.ModuleType('crab_directed')
    m.__file__ = os.path.join(HERE, 'crab.py')
    exec(compile(src, m.__file__, 'exec'), m.__dict__)
    return m


def render(sid='s009'):
    return _module().render(sid)


if __name__ == '__main__':
    render(sys.argv[1] if len(sys.argv) > 1 else 's009')
