"""s010 MILKY WAY DESERT - galactic centre band over dunes and rock buttes (real 3D in Blender)."""
import os
import numpy as np
from skylib import *
from milkyway import stars_from_density
from milkyway2 import milkyway2
from terrain import *
from desert import *
from common import *
import blrun

SID = "s010"
F0, PITCH = 960.0, 29.0
CAM_H = 10.0
WATER_Y1 = 0


def cam_for(scale):
    return Cam(1200, 2400, F0, PITCH).scaled(scale)


def make_plate(cam):
    W, H = cam.W, cam.H
    img, T, dens = milkyway2(W, H, seed=3, core=(0.32, 0.70), theta=56.0, strength=1.5, width=0.105)
    n_c = int(9_000_000 * (W * H) / (1200 * 2400))
    x, y, fl, col = stars_from_density(dens, n_c, 5, slope=2.2, fmin=0.03, fmax=3.0)
    fade = np.clip((cam.horizon_row - y) / (0.18 * H) + 0.25, 0.25, 1.0)
    fl = fl * fade
    st = render_stars(H, W, x, y, fl, col, psf=1.0, bright_thresh=2.5, spikes=False, scale=W / 600.0)
    # a sparse field everywhere, independent of the band, so the dark sky is not empty
    sf = sky_stars(cam, 21, n_faint=int(70000 * (W * H) / (1200 * 2400)), slope=2.4, fmin=0.012, fmax=1.2,
                   horizon_fade=lambda yy: np.clip((cam.horizon_row - yy) / (0.2 * H) + 0.2, 0.2, 1.0),
                   bright=[(0.78, 0.12, 0.55), (0.15, 0.20, 0.40), (0.90, 0.46, 0.30), (0.55, 0.58, 0.25)], spike_n=1)
    base = sky_gradient(cam, (0.0020, 0.0038, 0.0090), (0.0070, 0.0100, 0.0115)) * 0.6
    base = base + horizon_glow(cam, (0.20, 0.70, 0.32), 0.09, 0.045) + horizon_glow(cam, (0.90, 0.42, 0.12), 0.05, 0.050)
    rr = np.arange(H, dtype=F32)[:, None]
    bandmod = 1 + 0.45 * fnoise((H, W), 2.4, 7, fmin=1 / 500.0, fmax=1 / 30.0, aniso=(0.12, 1.0))
    near = np.exp(-np.maximum(cam.horizon_row - rr, 0) / (0.16 * H)) * (rr < cam.horizon_row)
    base = base + near[None] * (bandmod - 1)[None] * np.array([0.08, 0.20, 0.10], F32)[:, None, None] * 0.06
    return dict(mw=img.astype(F32), stars=(st + sf).astype(F32), base=base.astype(F32))


def make_terrain():
    seed = 300
    layers = []
    sand = np.array([0.34, 0.26, 0.17], F32)
    ra = np.array([0.36, 0.17, 0.10], F32)
    rb = np.array([0.20, 0.11, 0.08], F32)

    def mk(h, x0, y0, res, sd, name):
        L = Layer(h, x0, y0, res, name=name)
        sl = slope_deg(h, res)
        L.col, L.aux = strata_colour(h * (1.0 if res < 1 else 1.0), sl, sd, sand, ra, rb)
        return L

    bt = lambda az, el, dist, rx, ry, rot=0, tr=1.0: (dist * np.tan(np.deg2rad(az)), dist,
                                                      rx, ry, dist * np.tan(np.deg2rad(el)) + CAM_H, rot, tr)
    # near dunes (fine)
    res = 0.14
    x0, x1, y0, y1 = -120, 120, 14.0, 230
    shape = grid_xy(x0, x1, y0, y1, res)
    X = (x0 + np.arange(shape[1], dtype=F32) * res)[None, :]
    Y = (y0 + np.arange(shape[0], dtype=F32) * res)[:, None]
    h = dune_height(X, Y, 8.5, 74.0, seed, shape, res, angle_deg=-8.0, meander=0.14) - 4.0 + 0.06 * fnoise(shape, 2.4, seed + 3, fmin=res / 12.0, fmax=res / 0.5)
    rocks = [(-14, 38, 3.4, 3.0, 1.1), (-26, 62, 2.4, 2.2, 1.0), (19, 30, 2.6, 2.4, 1.2), (31, 52, 4.8, 4.2, 1.1),
             (-8, 96, 3.0, 2.8, 1.0), (10, 84, 2.0, 1.8, 1.1), (4, 54, 1.4, 1.1, 1.0)]
    hr = blobs_field(X, Y, shape, res, seed + 5, rocks)
    gnd = h.copy()
    h = np.maximum(h, hr + np.minimum(gnd, 0.0) * 0 + 0.0)
    layers.append(mk(h, x0, y0, res, seed + 4, "dunes_near"))
    # mid field: big dunes + anchors + mesas (the nearest visible ground is ~190 m away: pitch 29 deg, camera 10 m up)
    res = 0.9
    x0, x1, y0, y1 = -800, 800, 150, 1900
    shape = grid_xy(x0, x1, y0, y1, res)
    X = (x0 + np.arange(shape[1], dtype=F32) * res)[None, :]
    Y = (y0 + np.arange(shape[0], dtype=F32) * res)[:, None]
    base = (dune_height(X, Y, 16.0, 300.0, seed + 10, shape, res, angle_deg=-12.0, meander=0.22) - 7.0)
    rip = 0.22 * dune_height(X, Y, 1.0, 14.0, seed + 13, shape, res, angle_deg=-30.0, meander=0.5, lee=0.55)   # wind ripples
    base = base + rip
    # (x, y, rx, ry, height, rot, ledges): anchors close by, then mesas toward the horizon
    mesas = [(-80, 232, 24, 17, 20, 25, 3), (150, 215, 20, 14, 15, -10, 3),
             (-230, 430, 55, 34, 60, 15, 5), (250, 520, 70, 40, 75, -20, 5), (-20, 700, 55, 38, 190, 8, 8),
             (-420, 790, 120, 55, 120, 12, 6), (400, 880, 60, 36, 230, -6, 9), (210, 760, 38, 30, 130, 20, 6),
             (80, 1250, 300, 90, 150, 4, 7), (-640, 1100, 90, 55, 210, 10, 8), (700, 1350, 300, 90, 130, -8, 6)]
    mf = mesa_field(X, Y, mesas, seed + 11, shape, res)
    h = np.maximum(base * smoothstep(100, 400, Y) + base * 0.0, mf + np.minimum(base, 0) * 0)
    h = np.maximum(h, base)
    h = thermal(h, res, 58.0, 14, 0.4)
    layers.append(mk(h, x0, y0, res, seed + 12, "mid"))
    # far mesas
    res = 7.0
    x0, x1, y0, y1 = -9000, 9000, 1500, 11000
    shape = grid_xy(x0, x1, y0, y1, res)
    X = (x0 + np.arange(shape[1], dtype=F32) * res)[None, :]
    Y = (y0 + np.arange(shape[0], dtype=F32) * res)[:, None]
    far = [(-2600, 3000, 700, 260, 150, 10, 6), (0, 2400, 360, 160, 110, -6, 5), (1200, 3500, 600, 200, 200, 20, 7),
           (3800, 2900, 500, 250, 140, 0, 6), (-4200, 3500, 420, 180, 120, 15, 5), (2800, 6000, 1400, 500, 160, 0, 6),
           (-1500, 5600, 1100, 400, 130, 0, 6), (-6000, 7000, 1800, 500, 140, 5, 6)]
    h = mesa_field(X, Y, far, seed + 21, shape, res)
    h = h + (dune_height(X, Y, 45.0, 1500.0, seed + 22, shape, res, angle_deg=5.0) - 20.0) * smoothstep(1400, 2600, Y)
    layers.append(mk(h, x0, y0, res, seed + 23, "far"))
    ys_, s_ = persp_axes(15.0, 9400.0, 1200, 0.66, 0.0035)
    P, col, aux = build_mesh(layers, ys_, s_, floor=-2.0)
    col[(P[..., 2] <= -1.99)] = sand
    return dict(P=P, col=col, aux=aux)


def blender_fg(cam, plate_sum, mesh_file, samples, tag="fg"):
    soft = env_soft(plate_sum, cam, clamp=0.5, sigma=14.0)
    cfg = dict(size=[cam.W, cam.H], f=cam.f, pitch=PITCH, cam_h=CAM_H, samples=samples,
               plate_sharp=to_hwc(plate_sum), plate_soft=to_hwc(soft), env_gain=1.0, diffuse_gain=7.0,
               ambient=[0.0008, 0.0011, 0.0016],
               suns=[dict(dir=[-0.40, 0.88, 0.14], color=[1.0, 0.72, 0.45], strength=0.30, angle=6.0)],
               meshes=[dict(file=mesh_file, mat="terrain",
                            spec=dict(bumps=[(3.0, 0.07), (14.0, 0.08), (60.0, 0.08)], wave=(2.6, 4.0, 0.20), sheen=0.0))])
    return blrun.render(SID, cfg, tag)


def run(scale=0.5, redo=(), samples=64):
    cam = cam_for(scale)
    pl = cached(SID, "plate_%g" % scale, redo, lambda: make_plate(cam))
    mesh = cached(SID, "mesh", redo, make_terrain)
    mf = cache_path(SID, "mesh_in.npz")
    if not os.path.exists(mf) or "mesh" in redo or "all" in redo:
        blrun.save_mesh(mf, mesh["P"], mesh["col"], mesh["aux"])
    plate = pl["mw"] + pl["base"] + pl["stars"]
    bl = cached(SID, "bl_%g" % scale, redo, lambda: dict(zip(("rgba", "depth"), blender_fg(cam, plate, mf, samples))))
    rgba, depth = bl["rgba"], bl["depth"]
    lin = over(rgba, plate)
    lin = aerial_haze(lin, rgba, depth, plate, cam, length_m=60000.0, strength=0.7, tint=(1.0, 0.9, 0.8), min_d=300.0)
    lin = bloom(lin, 0.06, sigmas=(3 * scale * 2, 10 * scale * 2, 34 * scale * 2))
    return lin, cam


if __name__ == "__main__":
    import sys
    scale = float(sys.argv[1]) if len(sys.argv) > 1 else 0.5
    redo = set(sys.argv[2].split(",")) if len(sys.argv) > 2 and sys.argv[2] else set()
    lin, cam = run(scale, redo)
    enc, ex = finish(lin, SID, target=0.115, white_mix=0.2)
    print("exposure", ex, "->", save_master(enc, SID))
