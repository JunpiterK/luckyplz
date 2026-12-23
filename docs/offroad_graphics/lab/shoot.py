"""그래픽 시안 사진기 — 실제 게임(public/games/offroad/index.html)에 lab/gfx.js 를 끼워, 같은 순간을 시안마다 다시 그려 찍는다.
게임 파일은 건드리지 않는다(메모리에서만 바꿔 띄운다).
  python docs/offroad_graphics/lab/shoot.py --out DIR [--only now,day] [--course 0] [--size 1600x900] [--views whole,close] [--cars] [--time]"""
import argparse,functools,json,re,runpy,threading,time
from http.server import ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright
R=Path(__file__).resolve().parents[3];LAB=Path(__file__).parent
base=runpy.run_path(str(R/'scripts/test-offroad-trucks.py'))
ap=argparse.ArgumentParser();ap.add_argument('--out',required=True);ap.add_argument('--only',default='');ap.add_argument('--course',type=int,default=0)
ap.add_argument('--size',default='1600x900');ap.add_argument('--dpr',type=float,default=1);ap.add_argument('--views',default='whole,close');ap.add_argument('--cars',action='store_true');ap.add_argument('--time',action='store_true')
ap.add_argument('--at',type=int,default=0,help='가까이 보기의 내 차 자리(코스 0~431)');ap.add_argument('--probe',help='시안을 켠 뒤 페이지에서 돌릴 JS 파일');ap.add_argument('--throttle',type=float,default=1)
A=ap.parse_args();OUT=Path(A.out);OUT.mkdir(parents=True,exist_ok=True)
s=base['GAME'].read_text('utf8').replace('\r\n','\n')
def sub(a,b,n=1):
    global s
    assert s.count(a)==n,(s.count(a),a);s=s.replace(a,b)
ON='(GFX&&window.GFXV)'
i=s.index('function buildCourse(idx){');j=s.index('// Paint the visible panels into the terrain',i);bc=s[i:j]
def subc(a,b):
    global bc
    assert bc.count(a)==1,(bc.count(a),a);bc=bc.replace(a,b)
subc("const off = document.createElement('canvas');","let off = document.createElement('canvas');")
subc("const g = off.getContext('2d');","let g = off.getContext('2d');")
subc("  g.putImageData(img, 0, 0);\n  dressCircuit(g,def,sp,hw,sampleH,idx,groundDepth,depthW);",
 "  if"+ON+"{const r=GFX.ground({def,sp,hw,N,totalLen,sampleH,distGrid,closest,GW,GH,occlusion,waterPools,muds,sandZones,gravelZones,iceZones});off=r.off;g=r.g;}\n  else{g.putImageData(img, 0, 0);\n  dressCircuit(g,def,sp,hw,sampleH,idx,groundDepth,depthW);}")
subc("bakeGuardrails(course,g,folds);","("+ON+"?GFX.rails:bakeGuardrails)(course,g,folds);")
s=s[:i]+bc+s[j:]
sub("const width=tr.off.width,field=tr.sceneryDepth;","const width=BAKE_W,field=tr.sceneryDepth;")
sub("y1=Math.min(tr.off.height-1,Math.ceil(bottom));","y1=Math.min(BAKE_H-1,Math.ceil(bottom));")
sub("ctx.drawImage(tr.off, 0, 0);","ctx.drawImage(tr.off, 0, 0,BAKE_W,BAKE_H);if("+ON+"&&window.GFXV.live0)window.GFXV.live0(ctx,tr);")
sub("  if(!frame){\n    if(!close && raceAtlas.complete","  if(!frame&&"+ON+"){frame=GFX.truck(type,paint,step,close);cache.set(key,frame);}\n  if(!frame){\n    if(!close && raceAtlas.complete")
sub("ctx.drawImage(softShadow,p[0]-24*s+3+air*.22,p[1]-12*s+3+air*.15,48*s,25*s);","if"+ON+"{GFX.shadow(c,p,s,a,air);window.GFXV.live?.(ctx,c,p,s,a);}else ctx.drawImage(softShadow,p[0]-24*s+3+air*.22,p[1]-12*s+3+air*.15,48*s,25*s);")
sub('  if(sprite){g.drawImage(sprite,x,y,w,h);return;}','  if(sprite){if('+ON+')g.imageSmoothingQuality="high";g.drawImage(sprite,x,y,w,h);return;}')
H='window.__offroad = {'
sub(H,'var GFX;'+(LAB/'gfx.js').read_text('utf8').replace('const GFX=(()=>{','GFX=(()=>{',1)+'\nwindow.lab={GFX,angle:(a,c)=>cameraAngle(a,viewDepth(c.x,c.y)),render,buildCourse,G,CAM,VIEW,BIOMES,PALETTE,proj,VEHICLES,truckSprite,sprites:[truckSprites,closeTruckSprites],bake:()=>[BAKE_W,BAKE_H]};'+H)
srv=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(base['LocalFiles'],directory=str(base['PUBLIC'])));threading.Thread(target=srv.serve_forever,daemon=True).start()
O='http://127.0.0.1:%d'%srv.server_port;W,Hh=map(int,A.size.split('x'));phone=W<1000
SCENE="""([course,at])=>{const {G,buildCourse}=lab,raf=window.requestAnimationFrame;window.requestAnimationFrame=()=>0;lab.t=performance.now();lab.nearAt=course?at:272;
 const tr=G.track=buildCourse(course),me=G.cars[G.mySlot];
 // 보기 좋은 자리에 차를 세운다: 내 앞뒤로 네 대, 나머지는 코스 곳곳
 const put=(c,k,side,da=0,v=190,z=0)=>{k=((k%tr.N)+tr.N)%tr.N;const s=tr.sp[k];Object.assign(c,{x:s.x+s.nx*side*tr.hw,y:s.y+s.ny*side*tr.hw,ang:s.ang+da,vx:Math.cos(s.ang)*v,vy:Math.sin(s.ang)*v,spIdx:k,z,pitch:z?-.10:0,roll:0,finished:false,retired:false,wheelspin:0,mudT:0,waterDepth:0});};
 lab.put=put;lab.near=()=>{const o=G.cars.filter(c=>c!==me),at=lab.nearAt;put(me,at,.05,.10);[[7,-.48,-.12],[-7,.52,.10],[15,.30,.06],[-14,-.35,.02],[23,-.15,-.05],[-22,.15,.05],[31,.42,0]].forEach((q,i)=>o[i]&&put(o[i],at+q[0],q[1],q[2]));if(o[0])o[0].nitroT=.5;};
 lab.far=()=>{const o=G.cars.filter(c=>c!==me);put(me,at,.05,.10);o.forEach((c,i)=>{c.nitroT=0;put(c,at+[9,-8,21,75,140,215,300][i],[-.45,.5,.2,-.3,.4,-.2,.3][i],0);});if(o[0])o[0].nitroT=.5;};
 G.parts.length=0;G.screen='race';G.raceElapsed=9;document.documentElement.classList.remove('start-tips');return G.cars.length;}"""
DRAW="""([view])=>{const {G,render,CAM}=lab;(view==='close'?lab.near:lab.far)();G.roundView=view;CAM.ready=false;const t0=performance.now();for(let i=0;i<3;i++)render(lab.t+=100);return performance.now()-t0;}"""
T0=time.time();tick=lambda n:print(f'  [{time.time()-T0:.1f}s] {n}',flush=True)
with sync_playwright() as pw:
    b=pw.chromium.launch(channel='chrome',args=['--mute-audio','--disable-renderer-backgrounding']);c=b.new_context(viewport={'width':W,'height':Hh},device_scale_factor=A.dpr,is_mobile=phone,has_touch=phone,locale='ko-KR')
    c.add_init_script("for(const v of [3,4])localStorage.setItem('offroad.driveGuide.v'+v,'1')")
    def route(r):
        u=r.request.url
        if u.split('?')[0].endswith('/games/offroad/'):r.fulfill(body=s,content_type='text/html; charset=utf-8')
        elif u.startswith(O):r.continue_()
        else:r.abort()
    c.route('**/*',route);p=c.new_page();errs=[];p.on('pageerror',lambda e:errs.append(str(e)))
    p.goto(O+'/games/offroad/',wait_until='load');p.wait_for_timeout(400)
    p.add_script_tag(content=(LAB/'variants.js').read_text('utf8'))
    (p.locator('#chooseSolo').tap if phone else p.locator('#chooseSolo').click)();p.wait_for_timeout(200)
    p.select_option('#soloRule','items');p.evaluate("()=>__offroad.startSoloMatch()")
    p.wait_for_function("()=>__offroad.G.screen==='race'&&__offroad.G.raceElapsed>1.5",timeout=20000)
    print('cars',p.evaluate(SCENE,[A.course,A.at]),'bake',p.evaluate('()=>lab.bake()'))
    tick('ready');names=p.evaluate("()=>['now',...Object.keys(VARIANTS)]");names=[n for n in names if not A.only or n in A.only.split(',')]
    for n in names:
        if phone and A.throttle>1:pass
        t=p.evaluate("""([n,course])=>{window.GFXV=n==='now'?null:VARIANTS[n](lab.GFX);lab.GFX.reset();const t=performance.now();lab.G.track=lab.buildCourse(course);return performance.now()-t;}""",[n,A.course])
        line=f'{n}: course {t:.0f}ms'
        for v in A.views.split(','):
            d=p.evaluate(DRAW,[v]);p.wait_for_timeout(60);p.evaluate("()=>{for(const e of document.querySelectorAll('body *'))if(!e.children.length&&/관전 중/.test(e.textContent))e.style.visibility='hidden';document.querySelector('#ctrl')?.classList.remove('off');const t=document.querySelector('#toast');if(t)t.style.display='none'}");p.screenshot(path=str(OUT/f'{n}_{v}.png'));line+=f' {v} {d:.0f}ms'
        if A.cars:
            p.evaluate("""()=>{const c=document.createElement('canvas');c.width=1500;c.height=300;const g=c.getContext('2d');g.imageSmoothingQuality='high';
              const paints=[0,2,1,4,5],ang=[.55,2.35,.95,-.6,2.75];for(let i=0;i<5;i++){const t=lab.truckSprite(i,paints[i],ang[i],true);g.drawImage(t,i*300,0,300,300);}
              window.carShot=c.toDataURL('image/png');}""")
            import base64;(OUT/f'{n}_cars.png').write_bytes(base64.b64decode(p.evaluate('()=>carShot').split(',')[1]))
        if A.probe:line+=' | '+json.dumps(p.evaluate(Path(A.probe).read_text('utf8')),ensure_ascii=False)
        if A.time: # 경기 중 한 장면을 그리는 데 드는 시간. 매 장면 끝에 1픽셀을 읽어 밀린 그리기까지 다 끝낸다
            FR='''([v,n])=>{const cv=[...document.querySelectorAll('canvas')].sort((a,b)=>b.width*b.height-a.width*a.height)[0],o=document.createElement('canvas').getContext('2d',{willReadFrequently:true}),r=[],A0=lab.A0||(lab.A0=lab.G.cars.map(c=>c.ang));lab.G.roundView=v;
                  for(let i=0;i<n;i++){lab.G.cars.forEach((c,j)=>{c.ang=A0[j]+.14*((i>>3)%2);});const t=performance.now();lab.render(lab.t+=16);o.drawImage(cv,0,0,1,1,0,0,1,1);o.getImageData(0,0,1,1);r.push(performance.now()-t);}
                  r.splice(0,n>>2);r.sort((a,b)=>a-b);return [r[r.length>>1],r[r.length*.95|0]].map(x=>+x.toFixed(1)).concat(cv.width,cv.height,lab.G.track.off.width,lab.G.track.off.height);}'''
            cdp=c.new_cdp_session(p)
            for v in A.views.split(','):
                p.evaluate(DRAW,[v]);p.evaluate("()=>{lab.A0=null}");p.evaluate(FR,[v,20]);cdp.send('Emulation.setCPUThrottlingRate',{'rate':A.throttle})
                m=p.evaluate(FR,[v,160]);line+=f' | {v} frame median/95% {m}';cdp.send('Emulation.setCPUThrottlingRate',{'rate':1})
            if n!='now' and not A.only.startswith('now,'): # 땅 그림을 미리 구워 내려받는 방식: 파일 크기와, 화면에 펴는 데 드는 시간
                d=p.evaluate('''async([course])=>{GFXV.record=1;lab.GFX.reset();const tr=lab.buildCourse(course),T=lab.GFX.last.tex,c=document.createElement('canvas');c.width=T.W;c.height=T.H;c.getContext('2d').putImageData(new ImageData(T.data,T.W,T.H),0,0);
                  const b=await new Promise(r=>c.toBlob(r,'image/webp',.82));const off=lab.GFX.project(tr,GFXV.q);window.proj=off.toDataURL('image/jpeg',.9);const L=lab.GFX.last;return [[T.W,T.H],Math.round(b.size/1024)+'KB','ground '+(L.ground|0),'project '+(L.project|0),'rails '+(L.rails|0),'decor '+(L.decor|0)];}''',[A.course]);line+=f' | file {d}'
                import base64;(OUT/f'{n}_proj.jpg').write_bytes(base64.b64decode(p.evaluate('()=>proj').split(',')[1]))
            cdp.send('Emulation.setCPUThrottlingRate',{'rate':1})
        print(line,errs[-1:] or '',flush=True);errs.clear()
    tick('shots');p.goto('about:blank');tick('blank');c.unroute_all(behavior='ignoreErrors');c.close()
    try:b.new_browser_cdp_session().send('Browser.close')
    except Exception:pass
    tick('closed')
srv.shutdown()
