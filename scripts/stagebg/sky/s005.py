"""s005 GREEN AURORA LAKE - hero.  Folded aurora over snowy alpine ranges and a still lake (real 3D in Blender)."""
import os
import numpy as np
from skylib import *
from aurora import Curtain, march, ray_streaks
from terrain import *
from common import *
import blrun

SID = "s005"
F0, PITCH = 1810.0, 18.0            # at 1200x2400
CAM_H = 6.0


def cam_for(scale):
    return Cam(1200, 2400, F0, PITCH).scaled(scale)


# ------------------------------------------------------------------ sky plate
def curtains():
    S = 5
    kw = dict(base_wob=1.2, base_ray=1.1, ray_scale=2.2, pink=0.28, pink_h=3.5, red=0.03, ray_contrast=1.5,
              lean=0.10, height_var=0.8, soft=1.6)
    return [
        # main arc: high and near, its lower border sits around 30-40% of the frame height
        Curtain(135, [(34, 210, 0.6), (13, 83, 2.0), (5, 31, 4.0)], Xc=-5, L=75, bright=1.35, Yb0=100, ut=26, seed=S, **kw),
        Curtain(205, [(46, 300, 3.0), (16, 120, 0.4), (6, 44, 1.0)], Xc=60, L=95, bright=0.60, Yb0=100, ut=30, seed=S + 1, **kw),
        Curtain(265, [(55, 430, 4.5), (20, 160, 2.2), (7, 55, 5.0)], Xc=-110, L=130, bright=0.42, Yb0=102, ut=28, seed=S + 2, **kw),
        # distant dim arc hugging the horizon: lights the far ranges, shows in the lake
        Curtain(400, [(60, 700, 1.5), (20, 210, 0.3)], Xc=10, L=240, bright=0.30, Yb0=100, ut=16, seed=S + 3, **dict(kw, ray_scale=6.0, ray_contrast=0.6)),
    ]


def make_stars(cam, au):
    rowfade = lambda y: np.clip((cam.horizon_row - y) / (0.30 * cam.H), 0.15, 1.0)
    st = sky_stars(cam, 41, n_faint=int(240000 * (cam.W * cam.H) / (1200 * 2400)), slope=2.0, fmin=0.010, fmax=1.4,
                   horizon_fade=rowfade,
                   bright=[(0.22, 0.07, 0.8), (0.80, 0.14, 0.55), (0.58, 0.30, 0.45), (0.92, 0.43, 0.4), (0.38, 0.50, 0.35), (0.10, 0.33, 0.3)], spike_n=1)
    lum = luma(au)
    return st * (1.0 / (1.0 + 1.5 * lum))[None]


def make_plate(cam):
    au = march(cam, curtains())
    au = ray_streaks(au, 3, 0.12)
    # faint scattered glow around the arcs: fills the sky under the borders instead of a hard black underside
    gl = blur(au[:, ::4, ::4], 14.0 * cam.W / 600.0 / 4)
    gl = np.stack([ndi.zoom(c, 4, order=1)[:cam.H, :cam.W] for c in gl])
    au = au + 0.10 * gl * np.array([0.7, 1.0, 0.8], F32)[:, None, None]
    base = sky_gradient(cam, (0.0015, 0.0030, 0.0070), (0.0040, 0.0075, 0.0100)) * 0.6
    base = base + horizon_glow(cam, (0.25, 0.9, 0.55), 0.17, 0.060)
    st = make_stars(cam, au)
    return dict(aurora=au.astype(F32), base=base.astype(F32), stars=st.astype(F32))


# ------------------------------------------------------------------ terrain
def make_terrain():
    seed = 100
    layers = []
    # lakebed + shore ramp + foothills
    res = 6.0
    x0, x1, y0, y1 = -4200, 4200, 1400, 9600
    ny, nx = grid_xy(x0, x1, y0, y1, res)
    X = (x0 + np.arange(nx, dtype=F32) * res)[None, :]
    Y = (y0 + np.arange(ny, dtype=F32) * res)[:, None]
    ys = 2300 + 380 * bandnoise((1, nx), res, 3000, seed + 1, 2.0)[0] + 110 * bandnoise((1, nx), res, 420, seed + 2)[0]
    ramp = 0.085 * (Y - ys[None, :])
    hill = ridged_mf((ny, nx), res, 900, 7, seed + 3, sharp=1.3) * 120.0 * smoothstep(0, 2500, Y - ys[None, :])
    low = np.where(ramp > 0, np.minimum(ramp, 30 + 0 * ramp) + hill * smoothstep(0, 400, ramp * 6), -8.0 + np.maximum(ramp, -8))
    low = np.maximum(low, -8.0)
    L0 = Layer(low, x0, y0, res, name="shore")
    colour_layer(L0, seed, snowline=15.0, forest_top=95.0)
    layers.append(L0)
    # range 1: the composition is directed by view angle (az, summit elevation, distance, angular width)
    gap = lambda az: 0.35 + 0.65 * smoothstep(2.0, 12.0, abs(az + 1.5))      # open the middle so range 2 shows through
    kwm = dict(octaves=11, detail=1.05, gain=2.4, sharp=1.25, talus=44.0, erode_iters=30, flat_valley=20.0, warp=0.9, rm2=0.35)
    p1 = skyline(seed + 11, -34, 34, 11, 5.0, 14.5, 4300, 7200, 6.0, 10.5, depth=1.9, skew=0.8, shape=gap)
    r1 = massif_layer(-5600, 5600, 1500, 10200, 5.0, p1, seed + 10, wl=2600, **kwm)
    L1 = Layer(r1, -5600, 1500, 5.0, name="r1")
    colour_layer(L1, seed + 1, snowline=300.0, forest_top=330.0, steep=(52.0, 68.0))
    layers.append(L1)
    # range 2
    p2 = skyline(seed + 21, -34, 34, 11, 8.0, 17.0, 12000, 18000, 6.0, 10.0, depth=1.8, skew=0.8)
    r2 = massif_layer(-15500, 15500, 8000, 30500, 16.0, p2, seed + 20, wl=6500, **kwm)
    L2 = Layer(r2, -15500, 8000, 16.0, name="r2")
    colour_layer(L2, seed + 2, snowline=520.0, forest_top=420.0, steep=(52.0, 68.0))
    layers.append(L2)
    # range 3: a long chain
    p3 = skyline(seed + 31, -36, 36, 10, 3.0, 8.5, 35000, 47000, 7.0, 11.0, depth=1.8, skew=0.9)
    r3 = massif_layer(-33000, 33000, 24000, 74000, 40.0, p3, seed + 30, wl=14000, **dict(kwm, erode_iters=14))
    L3 = Layer(r3, -33000, 24000, 40.0, name="r3")
    colour_layer(L3, seed + 3, snowline=800.0, forest_top=300.0, steep=(52.0, 68.0))
    layers.append(L3)

    # near foreground: snow banks + boulders + ice rim at the bottom corners
    nh = near_shore_layer(seed + 40, boulders=[(-9.5, 33.0, 2.6, 2.2, 1.2), (-14.0, 27.0, 1.6, 1.3, 1.0), (-6.0, 46.0, 1.9, 1.6, 1.1),
                                                (12.0, 30.0, 2.2, 1.9, 1.2), (16.5, 24.0, 1.4, 1.1, 1.0), (8.0, 58.0, 2.4, 2.3, 1.2)], flat=0.55)
    Ln = Layer(nh, -26.0, 16.0, 0.06, name="near")
    colour_near(Ln, seed + 41)
    layers.append(Ln)

    ys_, s_ = persp_axes(18.0, 70000.0, 1200, 0.37, 0.0035)
    P, col, aux = build_mesh(layers, ys_, s_, floor=-8.0)
    return dict(P=P, col=col, aux=aux)


# ------------------------------------------------------------------ foreground render + composite
def blender_fg(cam, plate_sum, mesh_file, samples, tag="fg"):
    soft = env_soft(plate_sum, cam, clamp=0.6, sigma=10.0)
    cfg = dict(size=[cam.W, cam.H], f=cam.f, pitch=PITCH, cam_h=CAM_H, samples=samples,
               plate_sharp=to_hwc(plate_sum), plate_soft=to_hwc(soft), env_gain=1.0, diffuse_gain=24.0, ambient=[0.0010, 0.0016, 0.0024],
               refl_k=2.2, suns=[dict(dir=[-0.85, -0.10, 0.30], color=[0.62, 0.78, 1.0], strength=3.0, angle=2.0)],
               meshes=[dict(file=mesh_file, mat="terrain", spec=dict(bumps=[(0.8, 0.3), (7.0, 0.35), (45.0, 0.3)], sheen=0.2))],
               water=dict(x0=-9000, x1=9000, y0=3, y1=2900, z=0.0, roughness=0.025, color=(0.003, 0.006, 0.009)))
    return blrun.render(SID, cfg, tag)


def run(scale=0.5, redo=(), samples=64, stage="all"):
    cam = cam_for(scale)
    pl = cached(SID, "plate_%g" % scale, redo, lambda: make_plate(cam))
    mesh = cached(SID, "mesh", redo, make_terrain)
    mf = cache_path(SID, "mesh_in.npz")
    if not os.path.exists(mf) or "mesh" in redo or "all" in redo:
        blrun.save_mesh(mf, mesh["P"], mesh["col"], mesh["aux"])
    plate = pl["aurora"] + pl["base"] + pl["stars"]
    bl = cached(SID, "bl_%g" % scale, redo, lambda: dict(zip(("rgba", "depth"), blender_fg(cam, plate, mf, samples))))
    rgba, depth = bl["rgba"], bl["depth"]
    lin = over(rgba, plate)
    lin = aerial_haze(lin, rgba, depth, plate, cam, length_m=26000.0, strength=0.85, tint=(0.7, 1.0, 0.9))
    lin = ground_mist(lin, rgba, cam, 0.735, 0.030, (0.020, 0.060, 0.040), 0.75, seed=9)
    lin = bloom(lin, 0.10, sigmas=(4 * scale * 2, 14 * scale * 2, 44 * scale * 2))
    return lin, cam


if __name__ == "__main__":
    import sys
    scale = float(sys.argv[1]) if len(sys.argv) > 1 else 0.5
    redo = set(sys.argv[2].split(",")) if len(sys.argv) > 2 else set()
    lin, cam = run(scale, redo)
    enc, ex = finish(lin, SID, target=0.12)
    print("exposure", ex, "->", save_master(enc, SID))
