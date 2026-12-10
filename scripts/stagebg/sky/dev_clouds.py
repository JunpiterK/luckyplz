import sys,os,time,json
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from common import *
import s020, blrun
scale=float(sys.argv[1]); samples=int(sys.argv[2])
cam=s020.cam_for(scale)
cfg=s020.cloud_cfg(cam, samples)
for k,v in [a.split('=') for a in sys.argv[3:]]:
    cfg[k]=float(v)
t=time.time()
rgba=blrun.render_clouds("s020",cfg,"dev")
print("t",time.time()-t)
a=rgba[...,3]
lin=rgba[...,:3].transpose(2,0,1)
bgc=np.array([0.02,0.03,0.06],np.float32)[:,None,None]
img=lin+(1-a)[None]*bgc
enc=tone_hue(img,2.0)
Image.fromarray((enc.transpose(1,2,0)*255).astype('uint8')).save(os.path.join(blrun.workdir("s020"),"cl_dev.png"))
print("alpha mean",a.mean(), "lum", luma(lin).mean())
