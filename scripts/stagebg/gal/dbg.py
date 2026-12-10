import sys, numpy as np
from PIL import Image
sys.path.insert(0,'.')
import render, spiral
from galib import *
sid=sys.argv[1]
S=render.SPEC[sid]
P=spiral.build(S)
def sv(a,name,crop=None,gain=1.0):
    s=spiral.project_map(a.astype(F32),S)
    if crop: s=s[crop[1]:crop[3],crop[0]:crop[2]]
    s=np.clip(s*gain,0,1)**0.6
    Image.fromarray((s*255).astype(np.uint8)).save(f"C:/code/python/luckyplz/scripts/stagebg/out/work/gal/dbg_{sid}_{name}.png")
crop=tuple(map(int,sys.argv[2:6])) if len(sys.argv)>5 else None
sv(P['young'],'young',crop,1/ max(P['young'].max()*0.3,1e-6)); sv(P['old'],'old',crop,1/P['old'].max()); sv(1-np.exp(-P['tau']),'tau',crop,1.0); sv(P['hii_d'],'hii',crop,1/P['hii_d'].max())
a=P['a']; sv(a,'a',crop,1.0)
