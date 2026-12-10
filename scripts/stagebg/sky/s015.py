"""s015 FJORD AURORA - magenta/violet corona + S-ribbon over a steep fjord with still water (real 3D in Blender)."""
import os
import numpy as np
from skylib import *
from aurora import Curtain, march, ray_streaks
from milkyway import stars_from_density
from milkyway2 import milkyway2
from terrain import *
from fjord import *
from common import *
import blrun

SID = "s015"
F0, PITCH = 873.0, 30.0
CAM_H = 2.5
WATER_Y1 = 40000


def cam_for(scale):
    return Cam(1200, 2400, F0, PITCH).scaled(scale)


def curtains():
    S = 15
    kw = dict(base_wob=1.0, base_ray=1.0, ray_scale=2.2, red=0.05, ray_contrast=1.4, incl=83.0, lean=0.10,
              height_var=0.8, soft=1.6)
    return [
        # S-shaped ribbon, seen from below: a fold wavelength about as wide as the frame, so it reads as an S
        Curtain(165, [(95, 290, 0.9), (20, 92, 2.0), (6, 31, 1.0)], Xc=0, L=80, bright=0.85, Yb0=100, ut=140, seed=S,
                green=0.35, pink=1.1, pink_h=30.0, violet=1.3, alt_max=700.0, **kw),
        Curtain(250, [(70, 340, 3.0), (20, 130, 0.5), (6, 46, 2.0)], Xc=-70, L=120, bright=0.50, Yb0=100, ut=26, seed=S + 1,
                green=1.0, pink=0.75, pink_h=8.0, violet=0.30, **kw),
        Curtain(210, [(55, 190, 2.5), (11, 60, 0.3)], Xc=90, L=50, bright=0.55, Yb0=100, ut=30, seed=S + 2,
                green=0.30, pink=1.3, pink_h=26.0, violet=0.9, **kw),
    ]


def make_plate(cam):
    W, H = cam.W, cam.H
    au = march(cam, curtains())
    au = ray_streaks(au, 5, 0.10)
    gl = blur(au[:, ::4, ::4], 16.0 * W / 600.0 / 4)
    gl = np.stack([ndi.zoom(c, 4, order=1)[:H, :W] for c in gl])
    au = au + 0.12 * gl * np.array([0.8, 0.6, 1.0], F32)[:, None, None]       # violet scatter glow around the ribbons
    mw, T, dens = milkyway2(W, H, seed=9, core=(0.78, 1.15), theta=72.0, width=0.06, strength=0.14, hii=0.3)
    n_c = int(2_500_000 * (W * H) / (1200 * 2400))
    x, y, fl, col = stars_from_density(dens, n_c, 6, slope=2.2, fmin=0.03, fmax=3.0)
    fl = fl * np.clip((cam.horizon_row - y) / (0.18 * H) + 0.25, 0.25, 1.0)
    st = render_stars(H, W, x, y, fl, col, psf=1.0, bright_thresh=2.5, spikes=False, scale=W / 600.0)
    sf = sky_stars(cam, 21, n_faint=int(80000 * (W * H) / (1200 * 2400)), slope=2.3, fmin=0.010, fmax=1.2,
                   horizon_fade=lambda yy: np.clip((cam.horizon_row - yy) / (0.2 * H) + 0.2, 0.2, 1.0),
                   bright=[(0.2, 0.06, 0.8), (0.86, 0.12, 0.55), (0.70, 0.36, 0.4), (0.12, 0.42, 0.4)], spike_n=1)
    lum = luma(au)
    st = (st + sf) * (1.0 / (1.0 + 2.5 * lum))[None]
    base = sky_gradient(cam, (0.0020, 0.0030, 0.0085), (0.0050, 0.0070, 0.0110)) * 0.6
    base = base + horizon_glow(cam, (0.45, 0.35, 0.85), 0.12, 0.030)
    return dict(aurora=au.astype(F32), mw=mw.astype(F32), stars=st.astype(F32), base=base.astype(F32))


def make_terrain():
    seed = 500
    layers = []
    h1 = fjord_walls2(-2800, 2800, 60, 2300, 1.6, seed, hw0=950, hw1=1050, Hw=680, Lw=520, wl=520, erode_iters=10, amp=380.0,
                      bend=1200.0, gully=0.08, peak=0.5)
    L1 = Layer(h1, -2800, 60, 1.6, name="w1")
    fjord_colour(L1, seed + 1, snowline=450)
    layers.append(L1)
    h2 = fjord_walls2(-8000, 8000, 2000, 10500, 5.0, seed + 10, hw0=1050, hw1=1250, Hw=950, Lw=650, wl=1400, erode_iters=10,
                      amp=380.0, bend=1200.0, gully=0.08, peak=0.5)
    L2 = Layer(h2, -8000, 2000, 5.0, name="w2")
    fjord_colour(L2, seed + 11, snowline=560)
    layers.append(L2)
    p3 = skyline(seed + 31, -22, 24, 9, 4.0, 11.0, 9000, 14000, 3.5, 6.0, depth=1.6)
    h3 = massif_layer(-9000, 9000, 7000, 24000, 14.0, p3, seed + 30, wl=4000, octaves=11, detail=1.1, gain=2.5, sharp=1.3,
                      talus=44.0, erode_iters=24, flat_valley=18.0, warp=0.8, rm2=0.3)
    L3 = Layer(h3, -9000, 7000, 14.0, name="r3")
    colour_layer(L3, seed + 32, snowline=500.0, forest_top=200.0, steep=(52.0, 68.0))
    layers.append(L3)
    ys_, s_ = persp_axes(5.0, 26000.0, 1200, 0.72, 0.0035)
    P, col, aux = build_mesh(layers, ys_, s_, floor=-8.0)
    return dict(P=P, col=col, aux=aux)


def blender_fg(cam, plate_sum, mesh_file, samples, tag="fg"):
    soft = env_soft(plate_sum, cam, clamp=0.6, sigma=12.0)
    cfg = dict(size=[cam.W, cam.H], f=cam.f, pitch=PITCH, cam_h=CAM_H, samples=samples,
               plate_sharp=to_hwc(plate_sum), plate_soft=to_hwc(soft), env_gain=1.0, diffuse_gain=10.0,
               ambient=[0.0010, 0.0014, 0.0026],
               suns=[dict(dir=[-0.80, 0.15, 0.55], color=[0.80, 0.66, 1.0], strength=0.9, angle=3.0)],
               meshes=[dict(file=mesh_file, mat="terrain", spec=dict(bumps=[(0.012, 0.9, 40.0), (0.05, 0.8, 9.0), (0.25, 0.6, 1.8), (1.2, 0.35, 0.4), (7.0, 0.3, 0.05)], sheen=0.1))],
               water=dict(x0=-45000, x1=45000, y0=2, y1=WATER_Y1, z=0.0, roughness=0.02, color=(0.002, 0.003, 0.006),
                          ripple_gain=0.55))
    return blrun.render(SID, cfg, tag)


def run(scale=0.5, redo=(), samples=64):
    cam = cam_for(scale)
    pl = cached(SID, "plate_%g" % scale, redo, lambda: make_plate(cam))
    mesh = cached(SID, "mesh", redo, make_terrain)
    mf = cache_path(SID, "mesh_in.npz")
    if not os.path.exists(mf) or "mesh" in redo or "all" in redo:
        blrun.save_mesh(mf, mesh["P"], mesh["col"], mesh["aux"])
    plate = pl["aurora"] + pl["mw"] + pl["base"] + pl["stars"]
    bl = cached(SID, "bl_%g" % scale, redo, lambda: dict(zip(("rgba", "depth"), blender_fg(cam, plate, mf, samples))))
    rgba, depth = bl["rgba"], bl["depth"]
    lin = over(rgba, plate)
    lin = aerial_haze(lin, rgba, depth, plate, cam, length_m=20000.0, strength=0.8, tint=(1.4, 1.2, 1.8), min_d=600.0)
    lin = bloom(lin, 0.10, sigmas=(4 * scale * 2, 14 * scale * 2, 44 * scale * 2))
    return lin, cam


if __name__ == "__main__":
    import sys
    scale = float(sys.argv[1]) if len(sys.argv) > 1 else 0.5
    redo = set(sys.argv[2].split(",")) if len(sys.argv) > 2 and sys.argv[2] else set()
    lin, cam = run(scale, redo)
    enc, ex = finish(lin, SID, target=0.13)
    print("exposure", ex, "->", save_master(enc, SID))
