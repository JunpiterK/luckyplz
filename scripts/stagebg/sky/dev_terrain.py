"""terrain-only preview under a neutral bright sky: python dev_terrain.py s005 [redo]"""
import sys, os, importlib
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from skylib import *
from common import *
import blrun
mod = importlib.import_module(sys.argv[1])
redo = set(sys.argv[2].split(',')) if len(sys.argv) > 2 else set()
scale = 0.5
cam = mod.cam_for(scale)
mesh = cached(mod.SID, "mesh", redo, mod.make_terrain)
mf = cache_path(mod.SID, "mesh_in.npz")
if "mesh" in redo or not os.path.exists(mf):
    blrun.save_mesh(mf, mesh["P"], mesh["col"], mesh["aux"])
H, W = cam.H, cam.W
yy = np.linspace(0, 1, H, dtype=np.float32)[:, None]
plate = np.broadcast_to((0.05 + 0.25 * (1 - yy))[None], (3, H, W)).copy() * np.array([0.7, 0.85, 1.0], np.float32)[:, None, None]
cfg = dict(size=[W, H], f=cam.f, pitch=mod.PITCH, cam_h=mod.CAM_H, samples=24,
           plate_sharp=to_hwc(plate), plate_soft=to_hwc(plate), env_gain=1.0, diffuse_gain=0.3, ambient=[0.0, 0.0, 0.0],
           meshes=[dict(file=mf, mat="terrain", spec=dict(bumps=[(0.8, 0.3), (7.0, 0.35), (45.0, 0.3)]))],
           water=dict(x0=-9000, x1=9000, y0=3, y1=getattr(mod, 'WATER_Y1', 2900), z=0.0, roughness=0.025, color=(0.003, 0.006, 0.009)))
rgba, depth = blrun.render(mod.SID, cfg, "dev")
lin = over(rgba, plate)
enc = tone_hue(lin, 3.0)
save_png(enc, os.path.join(OUT, "work", "sky", mod.SID + "_dev.png"), enc=True)
print("ok")
