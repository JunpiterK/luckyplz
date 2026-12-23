"""찍어 둔 장면(shoot.py --cars)으로 비교판을 만든다: 시안마다 한 장(왼쪽 지금 · 오른쪽 시안)과 한눈에 보는 판 한 장.
  python docs/offroad_graphics/lab/sheets.py <찍은 폴더> <저장 폴더>"""
import sys
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
S,O=Path(sys.argv[1]),Path(sys.argv[2]);O.mkdir(parents=True,exist_ok=True)
F=lambda n,b=True:ImageFont.truetype('C:/Windows/Fonts/'+('malgunbd.ttf' if b else 'malgun.ttf'),n)
V=[('noon','선명한 한낮','지금 분위기 그대로, 흙·그림자·난간만 선명하게'),('gold','노을 들판','낮은 해, 긴 그림자, 마른 풀, 은빛 가드레일'),
('wet','비 갠 진흙길','젖은 흙이 하늘을 비추고, 폐타이어 난간, 흙 묻은 차'),('night','야간 경기장','조명탑 불빛, 관중석, 차마다 전조등'),
('green','초록 언덕','잔디와 나무, 파랑·흰색 난간'),('canyon','붉은 협곡','층진 바위와 선인장, 청록 난간'),
('toy','장난감 세상','매끈한 플라스틱 트랙과 장난감 나무'),('comic','만화책','굵은 먹선, 단순한 명암, 망점'),
('neon','네온 밤거리','빛나는 난간, 전조등, 차 바닥 불빛'),('festa','축제 경기장','관중석·천막·깃발, 두 색 난간')]
W,H,G,T=1200,675,14,92;BG=(24,26,30)
def shot(n,k,w=W,h=H):return Image.open(S/f'{n}_{k}.png').convert('RGB').resize((w,h),Image.LANCZOS)
def cars(n,bg):
    c=Image.open(S/f'{n}_cars.png').convert('RGBA');c=c.crop((0,24,1500,262)).resize((W,190),Image.LANCZOS);p=Image.new('RGB',(W,190),bg);p.paste(c,(0,0),c);return p
def tag(d,x,y,t,f,bg,fg=(255,255,255)):
    b=d.textbbox((0,0),t,font=f);w=b[2]-b[0]+28;d.rounded_rectangle((x-w,y,x,y+f.size+18),12,fill=bg);d.text((x-w+14,y+6-b[1]*.25),t,font=f,fill=fg)
for i,(n,name,line) in enumerate(V,1):
    if not (S/f'{n}_whole.png').exists():continue
    im=Image.new('RGB',(W*2+G*3,T+H*2+190+G*4),BG);d=ImageDraw.Draw(im)
    d.text((G+4,16),f'{i}. {name}',font=F(46),fill=(255,214,102));x=G+4+d.textlength(f'{i}. {name}',font=F(46))+28;d.text((x,32),line,font=F(28,False),fill=(222,226,232))
    for q,m in enumerate(('now',n)):
        X=G+q*(W+G);im.paste(shot(m,'whole'),(X,T));im.paste(shot(m,'close'),(X,T+H+G));im.paste(cars(m,(150,142,128)),(X,T+H*2+G*2))
        for y in (T,T+H+G,T+H*2+G*2):tag(d,X+W-(120 if y<T+H*2 else 16),y+H-62 if y<T+H*2 else y+10,'지금' if q==0 else '시안',F(26),(70,74,82) if q==0 else (196,58,38))
    im.save(O/f'{i:02d}_{n}.jpg',quality=88)
w,h=800,450;im=Image.new('RGB',(w*3+G*4,(h+52+G)*4+G),BG);d=ImageDraw.Draw(im)
for i,(n,name) in enumerate([('now','지금 게임')]+[(a,f'{k}. {b}') for k,(a,b,_) in enumerate(V,1)]):
    if not (S/f'{n}_whole.png').exists():continue
    x,y=G+(i%3)*(w+G),G+(i//3)*(h+52+G);d.text((x+4,y+2),name,font=F(32),fill=(255,255,255) if n=='now' else (255,214,102));im.paste(shot(n,'whole',w,h),(x,y+52))
x,y=G+2*(w+G),G+3*(h+52+G)
d.text((x+30,y+90),'같은 코스·같은 순간을',font=F(34),fill=(222,226,232));d.text((x+30,y+140),'실제 게임으로 다시 그렸습니다.',font=F(34),fill=(222,226,232))
d.text((x+30,y+214),'길 모양·조작·속도·카메라는 그대로입니다.',font=F(28,False),fill=(170,178,188))
im.save(O/'00_overview.jpg',quality=88);print('ok')
