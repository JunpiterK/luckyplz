import sys,os
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from common import *
import s005
cam=s005.cam_for(1.0)
p=cache_path("s005","plate_1.npz")
z=dict(np.load(p))
z["stars"]=s005.make_stars(cam,z["aurora"]).astype(F32)
np.savez(p,**z)
print("patched")
