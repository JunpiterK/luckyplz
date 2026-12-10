import sys,os,time
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import importlib
from common import *
sid=sys.argv[1]; scale=float(sys.argv[2])
m=importlib.import_module(sid)
cam=m.cam_for(scale)
t=time.time()
pl=m.make_plate(cam)
print("plate",time.time()-t)
lin=sum(pl.values())
ex=auto_expose_hue(lin,0.12)
enc=tone_hue(lin,ex)
im=Image.fromarray((enc.transpose(1,2,0)*255).astype('uint8'))
if im.size[0]>600: im=im.resize((600,1200),Image.LANCZOS)
im.save(os.path.join(blrun.workdir(sid),"plate_dev.png"))
