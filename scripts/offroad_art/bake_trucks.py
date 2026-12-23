"""차 그림 굽기 — 차마다 48각도를 '선명한 한낮' 화풍으로 찍어 webp 로 둔다.
  python scripts/offroad_art/bake_trucks.py [--only raptor,stomper] [--mesh 폴더] [--look OUT.png]   (한 대 약 15초, 나눠 동시에 돌려도 된다)
  python scripts/offroad_art/bake_trucks.py --shadows     땅 그림자 (모든 차 한 장)
  python scripts/offroad_art/bake_trucks.py --maps [--only raptor]   무늬를 입힐 자리표 (한 대 약 4초)
  python scripts/offroad_art/bake_trucks.py --pin         파일 지문을 게임 HTML 의 lp-truck-art 울타리에 적는다 (굽고 나면 꼭)
한 장 = 가로 12칸 × 세로 8줄. 위 4줄은 페인트를 뺀 바탕, 아래 4줄은 페인트가 비치는 세기(회색). 게임이 바탕 + 페인트색×세기로 칠한다.
새 차 5종의 3D 모델은 public/assets/offroad/trucks/<id>.bin (scripts/blender/offroad_trucks.py). 굽기에는 줄이지 않은 .full.bin 을 --mesh 폴더에서 읽는다."""
import argparse
import base64
import hashlib
import json
import re
import struct
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

from page import GAME, PUBLIC, game

OUT = PUBLIC / 'assets/offroad/trucks'
RACE, CLOSE, SHADE, PLACE = 112, 184, 56, 96
NEW = ('stomper', 'marsh', 'octa', 'whiteout', 'rescue')

SHOOT = """([type,size,step])=>{const {GFX,truckModels,makeTruckModel,VEHICLES}=lab,v=window.GFXV;
  if(!truckModels.has(type))truckModels.set(type,makeTruckModel(VEHICLES[type],type));
  const cols=lab.truckPaints[0].map(c=>c.map(x=>GFX.lin[x|0]));for(const m of [15,16])cols[m]=GFX.hex(v.metal);
  const one=g=>{cols[0]=[g,g,g];return GFX.shoot(truckModels.get(type),cols,step*Math.PI/24,56,size,{truck:true,decal:GFX.decals(type,0,size>150)}).data;};
  const a=one(0),b=one(GFX.lin[158]),n=size*size,base=new Uint8Array(n*4),gain=new Uint8Array(n);
  for(let i=0;i<n;i++){const q=i*4;for(let k=0;k<4;k++)base[q+k]=a[q+k];gain[i]=Math.max(0,Math.min(255,Math.round((b[q+1]-a[q+1])/158*170)));}
  const s=u=>{let t='';for(let i=0;i<u.length;i+=8192)t+=String.fromCharCode.apply(null,u.subarray(i,i+8192));return btoa(t);};
  return [s(base),s(gain)];}"""


MESH = """i=>{const {truckModels,makeTruckModel,VEHICLES}=lab;if(!truckModels.has(i))truckModels.set(i,makeTruckModel(VEHICLES[i],i));
  const {v,indices,solidCount}=truckModels.get(i),s=a=>{const u=new Uint8Array(a.buffer,a.byteOffset,a.byteLength);let t='';for(let k=0;k<u.length;k+=8192)t+=String.fromCharCode.apply(null,u.subarray(k,k+8192));return btoa(t);};
  return [s(v),s(Uint32Array.from(indices.subarray(0,solidCount))),window.GFXV.sun];}"""


def shadow_cells(page, i):
    """해 쪽에서 누운 그림자 48각도. 차 겉면에 점을 촘촘히 뿌려 바닥에 눕힌다(짙기만)."""
    v, idx, sun = page.evaluate(MESH, i)
    v = np.frombuffer(base64.b64decode(v), np.float32).reshape(-1, 7)[:, :3]
    t = v[np.frombuffer(base64.b64decode(idx), np.uint32).reshape(-1, 3)]
    e1, e2 = t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]
    area = np.linalg.norm(np.cross(e1, e2), axis=1)
    rng = np.random.default_rng(7)
    pick = rng.choice(len(t), 90000, p=area / area.sum())
    a, b = rng.random(90000), rng.random(90000)
    a, b = np.where(a + b > 1, 1 - a, a), np.where(a + b > 1, 1 - b, b)
    x, y, z = (t[pick, 0] + e1[pick] * a[:, None] + e2[pick] * b[:, None]).T
    sun = np.array(sun) / np.linalg.norm(sun)
    flat = np.hypot(sun[0], sun[1])
    lean = min(1.5, flat / sun[2]) / flat
    n = SHADE * 2
    for step in range(48):
        c, s = np.cos(step * np.pi / 24), np.sin(step * np.pi / 24)
        px = ((n / 2 + (c * x - s * y - z * sun[0] * lean) * n / 96)).astype(int).clip(0, n - 1)
        py = ((n / 2 + (s * x + c * y - z * sun[1] * lean) * n / 96)).astype(int).clip(0, n - 1)
        m = np.zeros((n, n), np.uint8)
        m[py, px] = 255
        yield Image.fromarray(m).filter(ImageFilter.MedianFilter(3)).filter(ImageFilter.GaussianBlur(1.3)).resize((SHADE, SHADE), Image.LANCZOS)


# 보이는 점마다 그 점이 차의 어디인지(앞뒤·좌우·높이)를 회색 셋으로 적는다. 게임은 이 자리표로 무늬를 칠한다(차 그림은 그대로).
WHERE = """([type,size,step])=>{const {truckModels,makeTruckModel,VEHICLES}=lab;if(!truckModels.has(type))truckModels.set(type,makeTruckModel(VEHICLES[type],type));
 const {v,indices:ix}=truckModels.get(type),t0=step*Math.PI/24,a=Math.cos(t0),b=Math.sin(t0),up=Math.cos(Math.PI/6),dn=Math.sin(Math.PI/6),sc=size/56,oy=size*.5+8.5*sc,n=size*size;
 const z=new Float32Array(n).fill(-1e5),o=new Uint8Array(n*4),cnt=v.length/7,P=new Float32Array(cnt*3),hold=x=>Math.max(0,Math.min(255,Math.round(x)));
 for(let i=0;i<cnt;i++){const j=i*7,Y=b*v[j]+a*v[j+1];P[i*3]=size*.5+(a*v[j]-b*v[j+1])*sc;P[i*3+1]=oy+(Y*dn-v[j+2]*up)*sc;P[i*3+2]=Y*up+v[j+2]*dn;}
 for(let j=0;j<ix.length;j+=3){const q=ix[j],r=ix[j+1],s=ix[j+2];if(v[q*7+6]===14)continue;
  const x=P[q*3],y=P[q*3+1],ax=P[r*3]-x,ay=P[r*3+1]-y,bx=P[s*3]-x,by=P[s*3+1]-y,det=ax*by-ay*bx;if(Math.abs(det)<1e-4)continue;
  const x0=Math.max(0,Math.ceil(Math.min(x,x+ax,x+bx)-.5)),x1=Math.min(size-1,Math.floor(Math.max(x,x+ax,x+bx)-.5)),y0=Math.max(0,Math.ceil(Math.min(y,y+ay,y+by)-.5)),y1=Math.min(size-1,Math.floor(Math.max(y,y+ay,y+by)-.5));
  for(let Y=y0;Y<=y1;Y++)for(let X=x0;X<=x1;X++){const u=((X+.5-x)*by-(Y+.5-y)*bx)/det,w=(ax*(Y+.5-y)-ay*(X+.5-x))/det;if(u<-1e-4||w<-1e-4||u+w>1.0001)continue;
   const t=1-u-w,i=Y*size+X,d=P[q*3+2]*t+P[r*3+2]*u+P[s*3+2]*w;if(d<z[i])continue;z[i]=d;const at=k=>v[q*7+k]*t+v[r*7+k]*u+v[s*7+k]*w;
   o[i*4]=hold((at(0)+26)*4.9);o[i*4+1]=hold((at(1)+13)*9.8);o[i*4+2]=hold(at(2)*9.8);o[i*4+3]=255;}}
 let t='';for(let i=0;i<o.length;i+=8192)t+=String.fromCharCode.apply(null,o.subarray(i,i+8192));return btoa(t);}"""


def spread(a, m):
    """차 바깥은 가장 가까운 값으로 채운다: 압축이 잘 되고 가장자리 값이 번지지 않는다."""
    a, m = a.astype(np.float32), m.copy()
    while not m.all():
        s, w = np.zeros_like(a), np.zeros(m.shape, np.float32)
        for shift in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            s += np.roll(a * m, shift, (0, 1))
            w += np.roll(m.astype(np.float32), shift, (0, 1))
        new = ~m & (w > 0)
        a[new] = s[new] / w[new]
        m |= new
    return a


def maps(only):
    with game('truckModels,makeTruckModel,VEHICLES,truckArt') as page:
        for i, car in enumerate(page.evaluate('lab.VEHICLES.map(v=>v.id)')):
            if only and car not in only:
                continue
            if car in NEW:
                page.evaluate("i=>lab.truckArt(i,'mesh')", i)
            sheet = np.zeros((PLACE * 12, PLACE * 12), np.uint8)
            for step in range(48):
                c = np.frombuffer(base64.b64decode(page.evaluate(WHERE, [i, PLACE, step])), np.uint8).reshape(PLACE, PLACE, 4)
                x, y = step % 12 * PLACE, step // 12 * PLACE
                for k in range(3):
                    sheet[y + k * PLACE * 4:y + k * PLACE * 4 + PLACE, x:x + PLACE] = spread(c[..., k], c[..., 3] > 0)
            Image.fromarray(sheet).convert('RGB').save(OUT / (car + '-map.webp'), 'WEBP', quality=72, method=6)
            print(car + '-map', (OUT / (car + '-map.webp')).stat().st_size // 1024, 'KB', flush=True)
        assert not page.errors, page.errors


def pin():
    """지문 = 파일 내용 앞 8자. 빌드 스탬프를 쓰면 배포할 때마다 모두가 다시 받게 된다."""
    mark = lambda name: hashlib.sha1((OUT / name).read_bytes()).hexdigest()[:8] if (OUT / name).exists() else None
    ids = re.findall(r"^    id:'(\w+)', icon:", GAME.read_text('utf8'), re.M)
    art = {}
    for car in ids:
        parts = {'race': mark(car + '.webp'), 'close': mark(car + '-close.webp'), 'mesh': mark(car + '.bin'), 'map': mark(car + '-map.webp')}
        assert parts['race'] and parts['close'] and parts['map'] and (parts['mesh'] or car not in NEW), (car, parts)
        art[car] = {k: v for k, v in parts.items() if v}
    art['shadows'] = {'all': mark('shadows.webp')}
    src = GAME.read_bytes().decode('utf8')
    new = re.sub(r'/\*lp-truck-art:start\*/.*?/\*lp-truck-art:end\*/', lambda _: '/*lp-truck-art:start*/' + json.dumps(art, separators=(',', ':')) + '/*lp-truck-art:end*/', src, count=1, flags=re.S)
    assert '/*lp-truck-art:start*/{"raptor"' in new
    GAME.write_bytes(new.encode('utf8'))
    print('pinned', len(ids), 'trucks,', sum(f.stat().st_size for f in OUT.iterdir()) // 1024, 'KB in all')


def full_mesh(path):
    b = Path(path).read_bytes()
    _, nv, ni, solid = struct.unpack('<4sIII', b[:16])
    return {'v': base64.b64encode(b[16:16 + nv * 28]).decode(), 'i': base64.b64encode(b[16 + nv * 28:]).decode(), 'solid': solid}


SET = """m=>{const f=s=>{const t=atob(s),u=new Uint8Array(t.length);for(let i=0;i<t.length;i++)u[i]=t.charCodeAt(i);return u.buffer;};
  window.fullMesh=m&&{v:new Float32Array(f(m.v)),indices:new Uint32Array(f(m.i)),solidCount:m.solid};}"""


def cell(page, i, size, step):
    base, gain = (base64.b64decode(x) for x in page.evaluate(SHOOT, [i, size, step]))
    rgba = np.frombuffer(base, np.uint8).reshape(size, size, 4)
    g = np.frombuffer(gain, np.uint8).reshape(size, size)
    return rgba, np.dstack([g, g, g, rgba[..., 3]])


def load(page, folder, i, car):
    full = folder and Path(folder) / (car + '.full.bin')
    assert car not in NEW or (full and full.exists()), car + ': --mesh 폴더에 .full.bin 이 있어야 한다'
    page.evaluate(SET, full_mesh(full) if full and full.exists() else None)
    page.evaluate('i=>{lab.truckModels.delete(i);if(window.fullMesh)lab.truckModels.set(i,window.fullMesh);}', i)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--only', default='')
    ap.add_argument('--mesh', help='줄이지 않은 모델(.full.bin) 폴더. 없으면 게임용 모델로 굽는다')
    ap.add_argument('--look', help='굽지 않고 고른 차들을 세 각도로 크게 찍어 본다')
    ap.add_argument('--shadows', action='store_true')
    ap.add_argument('--maps', action='store_true')
    ap.add_argument('--pin', action='store_true')
    a = ap.parse_args()
    if a.pin:
        return pin()
    if a.maps:
        return maps([x for x in a.only.split(',') if x])
    OUT.mkdir(parents=True, exist_ok=True)
    with game('truckPaints,truckModels,makeTruckModel,VEHICLES,PALETTE') as page:
        page.evaluate('()=>{window.GFXV=VARIANTS.noon(lab.GFX)}')
        ids = page.evaluate('lab.VEHICLES.map(v=>v.id)')
        if a.shadows:
            sheet = np.zeros((SHADE * 4 * len(ids), SHADE * 12, 4), np.uint8)
            for i, car in enumerate(ids):
                load(page, a.mesh, i, car)
                for step, cell_image in enumerate(shadow_cells(page, i)):
                    x, y = step % 12 * SHADE, (i * 4 + step // 12) * SHADE
                    sheet[y:y + SHADE, x:x + SHADE, 3] = np.asarray(cell_image)
            Image.fromarray(sheet).save(OUT / 'shadows.webp', 'WEBP', quality=60, method=6, alpha_quality=70)
            return print('shadows', (OUT / 'shadows.webp').stat().st_size // 1024, 'KB')
        only = [x for x in a.only.split(',') if x] or ids
        rows = []
        for i, car in enumerate(ids):
            if car not in only:
                continue
            load(page, a.mesh, i, car)
            if a.look:
                row = []
                for n, step in enumerate((4, 19, 40, 12)):
                    b, g = cell(page, i, 300, step)
                    color = np.array([(214, 50, 38), (44, 104, 214), (240, 190, 40), (60, 170, 90)][n], np.float32)
                    rgb = np.clip(b[..., :3] + g[..., :3] * (color / 170), 0, 255)
                    al = b[..., 3:] / 255
                    row.append((rgb * al + np.array([176, 118, 72]) * (1 - al)).astype(np.uint8))
                rows.append(np.hstack(row))
                continue
            for size, name in ((RACE, ''), (CLOSE, '-close')):
                sheet = np.zeros((size * 8, size * 12, 4), np.uint8)
                for step in range(48):
                    x, y = step % 12 * size, step // 12 * size
                    b, g = cell(page, i, size, step)
                    sheet[y:y + size, x:x + size] = b
                    sheet[y + size * 4:y + size * 5, x:x + size] = g
                Image.fromarray(sheet).save(OUT / (car + name + '.webp'), 'WEBP', quality=84, method=6, alpha_quality=75)
                print(car + name, (OUT / (car + name + '.webp')).stat().st_size // 1024, 'KB', flush=True)
        assert not page.errors, page.errors
    if a.look:
        Image.fromarray(np.vstack(rows)).save(a.look)


main()
