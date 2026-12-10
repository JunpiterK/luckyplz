import sys
from PIL import Image
sid,x0,y0,x1,y1=sys.argv[1],*map(int,sys.argv[2:6])
sc=int(sys.argv[6]) if len(sys.argv)>6 else 2
im=Image.open(f"C:/code/python/luckyplz/scripts/stagebg/out/{sid}.png").crop((x0,y0,x1,y1))
im=im.resize(((x1-x0)*sc,(y1-y0)*sc),Image.LANCZOS)
im.save(f"C:/code/python/luckyplz/scripts/stagebg/out/work/gal/crop_{sid}.png")
