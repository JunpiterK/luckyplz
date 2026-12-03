"""Offroad course regression. Requires Python Playwright and Chrome (or Playwright Chromium).
Run with python scripts/test-offroad-courses.py. All game code and traffic stay on localhost.
Use --refresh-previews after editing geometry or terrain art to update the inline course-picker thumbnails.
"""
import functools
import json
import threading
import sys
import re
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import Error, sync_playwright

PUBLIC = Path(__file__).resolve().parents[1] / 'public'
PREVIOUS=[4974,4295,3970,4684,4239,3922,4686,4910,4423,3967,4634,4490,3786,4456]
HOOK = 'window.__offroad = {'
INTERNALS = ('makeCar,placeGrid,stepAI,stepCarPhysics,nearestSpline,resolveCollisions,render,'
             'checkPickups,packCar,applyNetPacket,stepRemoteInterp,courseRoute,tireContact,TYRES,')

class Preview(SimpleHTTPRequestHandler):
    def copyfile(self, source, outputfile):
        try: super().copyfile(source,outputfile)
        except (ConnectionResetError,ConnectionAbortedError,BrokenPipeError): pass

    def log_message(self, *args):
        pass

def exercise(refresh=False):
    server = ThreadingHTTPServer(('127.0.0.1',0), functools.partial(Preview,directory=str(PUBLIC)))
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        with sync_playwright() as pw:
            try:
                browser = pw.chromium.launch(channel='chrome', args=['--mute-audio'])
            except Error:
                browser = pw.chromium.launch(args=['--mute-audio'])
            pg=browser.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
            src=(PUBLIC/'games/offroad/index.html').read_text(encoding='utf8')
            assert src.count(HOOK)==1
            origin='http://127.0.0.1:'+str(server.server_port)
            pg.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin+'/') else r.abort())
            pg.route('**/games/offroad/',lambda r:r.fulfill(body=src.replace(HOOK,HOOK+INTERNALS),content_type='text/html; charset=utf-8'))
            pg.add_init_script("let seed=72195;Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)")
            pg.goto(origin+'/games/offroad/',wait_until='domcontentloaded')
            pg.wait_for_function('!!window.__offroad')
            assert pg.locator('#courseGrid .c-item').count()==14
            if refresh:
                pg.set_viewport_size({'width':840,'height':450})
                pg.wait_for_function('__offroad.CAM.w===840')
                photos=pg.evaluate("""()=>Object.fromEntries(__offroad.COURSES.map((course,i)=>{
                  const out=document.createElement('canvas');out.width=240;out.height=128;const ctx=out.getContext('2d');
                  ctx.imageSmoothingQuality='high';ctx.drawImage(__offroad.buildCourse(i).off,0,0,240,128);
                  return [course.id,out.toDataURL('image/webp',.83).split(',')[1]];
                }))""")
                replacement='// course-photos:start\nconst COURSE_PHOTOS={\n'+',\n'.join('  '+json.dumps(k)+':'+json.dumps(v) for k,v in photos.items())+'\n};\n// course-photos:end'
                updated,n=re.subn(r'// course-photos:start.*?// course-photos:end',lambda m:replacement,src,count=1,flags=re.S)
                assert n==1 and len(photos)==14
                (PUBLIC/'games/offroad/index.html').write_bytes(updated.encode('utf8'))
                print('Refreshed 14 game-rendered course photographs.')
                browser.close()
                return
            assert pg.evaluate("""async()=>{const pics=[...document.querySelectorAll('#courseGrid .course-photo')];
                await Promise.all(pics.map(p=>p.decode()));return pics.length===14&&pics.every(p=>p.naturalWidth===240&&p.naturalHeight===128);}""")
            speed=pg.evaluate(STRAIGHT)
            assert all(abs(v-.88)<.001 for v in speed), speed
            print('Flat-road settled pace vs former handling, all five trucks:',speed,flush=True)
            print('Tire contact comparisons',pg.evaluate(ADHESION),flush=True)
            for i in range(14):
                row=pg.evaluate(LAP,i)
                print(json.dumps(row),flush=True)
                assert row['length']>PREVIOUS[i]*1.30 and row['halfWidth']>=[65,70,73,71,70,72,68,68,68,75,70,72,67,65][i]*1.07,row
                assert row['finishers']==12 and row['largestStep']<18,row
                assert row['minRadius']>=row['halfWidth']-1,row
                if i!=11: assert row['clearance']>=7,row
                assert len(row['crossings'])==(1 if i==11 else 0) and not any(row['crossings']),row
                assert row['heightRange']>25 and row['steep']>.3 and row['depth']>.30,row
                assert row['cover']>(.47 if i==9 else .50),row
                assert row['airborne']>0 and row['outerRise']>8,row
                assert row['railIntersections']==0 and row['hidden'][0]>0,row
                pg.evaluate(FRAME,i)
            print('Landscape overview on portrait phone',pg.evaluate(VIEW),flush=True)
            before=pg.evaluate('[__offroad.G.track.id,__offroad.G.track.totalLen,__offroad.G.track.sp[24].x]')
            pg.set_viewport_size({'width':844,'height':390})
            pg.wait_for_function('__offroad.CAM.w===844 && __offroad.G.track.off.width>__offroad.G.track.off.height')
            assert before==pg.evaluate('[__offroad.G.track.id,__offroad.G.track.totalLen,__offroad.G.track.sp[24].x]')
            for i in range(14):
                pg.evaluate(FRAME,i)
            print('All 14 circuits fit in portrait and landscape, from countdown to racing. Live rotation preserves the same course and coordinates.')
            print('Grade and camber response',pg.evaluate(GRADES),flush=True)
            browser.close()
    finally:
        server.shutdown();server.server_close();thread.join()

STRAIGHT = """()=>{
 const t=__offroad,N=432,sp=Array.from({length:N},(_,i)=>({x:(i-216)*40,y:0,tx:1,ty:0,nx:0,ny:1,ang:0}));
 const tr={N,sp,totalLen:N*40,hw:70,gravelZones:[],surfaceH:()=>0,sampleH:()=>0,biome:'dirt',waterPools:[],iceZones:[],sandZones:[],muds:[],washboards:[],mounds:[]};
 return t.VEHICLES.map((v,i)=>{
   const c=t.makeCar(i,{vIdx:i});c.inGas=true;c.spIdx=216;
   for(let j=0;j<600;j++){c.x=0;c.y=0;c.spIdx=216;t.stepCarPhysics(c,tr,1/60,j*1000/60);}
   // The previous soft speed cap converged to cap + accel * (1 - 6dt) / 6.
   return +(c.vx/(252*v.spdMul+400*v.accMul*.9/6)).toFixed(4);
 });
}"""

# A matched and mismatched tire get the same pedal, heading, upgrade and ground. Use
# coast/turn and launch separately so rolling resistance cannot masquerade as side slip.
ADHESION = """()=>{const t=__offroad,tr=t.buildCourse(0),out=[];
 const fields={sand:['sandZones',2,4],mud:['muds',3,4],gravel:['gravelZones',0,2],ice:['iceZones',1,4],water:['waterPools',3,4]};
 for(const [soil,[field,good,bad]] of Object.entries(fields)){
  const road={...tr,surfaceH:()=>0,sampleH:()=>0,biome:'dirt',waterPools:[],iceZones:[],sandZones:[],gravelZones:[],muds:[],washboards:[],mounds:[]};
  const point=tr.sp[20];road[field]=[{x:point.x,y:point.y,rx:300,ry:300,r:300,maxDepth:1,ang:0}];
  function run(id){
   const c=t.makeCar(0,{vIdx:id});Object.assign(c,{x:point.x,y:point.y,ang:point.ang,spIdx:20,inGas:true});
   for(let j=0;j<24;j++)t.stepCarPhysics(c,road,1/60,j*1000/60);
   const spin=c.wheelspin,speed=Math.hypot(c.vx,c.vy);
   Object.assign(c,{x:point.x,y:point.y,ang:point.ang,spIdx:20,vx:point.tx*120,vy:point.ty*120,inR:true});
   for(let j=0;j<8;j++)t.stepCarPhysics(c,road,1/60,j*1000/60);
   return [spin,speed,c.slide].map(v=>+v.toFixed(3));
  }
  const A=run(good),B=run(bad);
  if(!(A[0]+.07<B[0]&&A[1]>B[1]&&A[2]+.02<B[2]))throw Error(soil+' '+JSON.stringify([A,B]));
  out.push([soil,A,B]);
 }return out;}"""

LAP = """i=>{
 const t=__offroad,g=t.G,tr=t.buildCourse(i),sp=tr.sp,N=tr.N;
 const require=(ok,text)=>{if(!ok)throw Error(tr.id+' '+text);};
 g.track=tr;g.botLevel=10;g.trackIdx=i;g.lapsTotal=3;g.raceStartAt=0;g.pickups=[];g.parts=[];
 const cars=Array.from({length:12},(_,j)=>t.makeCar(j,{isBot:true}));
 g.cars=cars;t.placeGrid(tr,cars);
 require(cars.every((c,i)=>cars.slice(i+1).every(b=>Math.hypot(c.x-b.x,c.y-b.y)>=30)),'overlapping start slots');
 let largestStep=0,airborne=0;
 for(let tick=0;tick<240*60&&!cars.every(c=>c.finished);tick++){
   for(const c of cars){
     if(c.finished)continue;
     const old=c.spIdx;t.stepAI(c,tr,1/60);t.stepCarPhysics(c,tr,1/60,tick*1000/60);
     if(c.z>3)airborne++;
     const delta=Math.abs(c.spIdx-old);largestStep=Math.max(largestStep,Math.min(delta,N-delta));
   }
   t.resolveCollisions();g.parts.length=0;
 }
 let minRadius=Infinity,clearance=Infinity;const crossings=[];
 const det=(x,y,X,Y)=>x*Y-y*X;
 for(let j=0;j<N;j++){
   const a=sp[j],b=sp[(j+1)%N],prev=sp[(j-1+N)%N],vx=b.x-a.x,vy=b.y-a.y;
   const px=a.x-prev.x,py=a.y-prev.y;
   minRadius=Math.min(minRadius,Math.hypot(vx,vy)*Math.hypot(px,py)*Math.hypot(b.x-prev.x,b.y-prev.y)/(2*Math.abs(det(vx,vy,px,py))||1e-12));
   require(a.x>tr.hw&&a.y>tr.hw&&a.x<1620-tr.hw&&a.y<1272-tr.hw,'road edge outside world');
   for(let k=j+2;k<N;k++){
     if(!j&&k===N-1)continue;
     const c=sp[k],d=sp[(k+1)%N],sx=d.x-c.x,sy=d.y-c.y,z=det(vx,vy,sx,sy);
     if(Math.min(k-j,N-k+j)*tr.totalLen/N>3.5*tr.hw)clearance=Math.min(clearance,Math.hypot(a.x-c.x,a.y-c.y)-2*tr.hw);
     if(Math.abs(z)<.001)continue;
     const f=det(c.x-a.x,c.y-a.y,sx,sy)/z,u=det(c.x-a.x,c.y-a.y,vx,vy)/z;
     if(f<0||f>=1||u<0||u>=1)continue;
     const x=a.x+vx*f,y=a.y+vy*f,height=Math.abs(tr.surfaceH(x,y,j)-tr.surfaceH(x,y,k));
     crossings.push(Math.round(height));
     for(const branch of [j,k]){
       const key=t.nearestSpline(tr,x,y,branch).k;
       require(Math.abs(key-branch)<=1,'branch changed at crossing');
     }
     const A=t.makeCar(0,{}),B=t.makeCar(1,{});
     Object.assign(A,{x,y,spIdx:j});Object.assign(B,{x:x+6,y,spIdx:k});g.cars=[A,B];
     t.resolveCollisions();
     require(height<1 && Math.abs(A.x-x)>.1,'missing at-grade collision');
     Object.assign(A,{x,y,spIdx:j});g.cars=[A];g.pickups=[{id:1,alive:true,kind:'nitro',val:1,x,y,k}];
     t.checkPickups();require(!g.pickups[0].alive,'pickup missing at grade crossing');
     A.spIdx=k;
     B.slot=0;B.isRemote=true;B.netBuf=[];g.cars=[B];const packet=t.packCar(A);
     B.spIdx=j;t.applyNetPacket(packet,500);t.stepRemoteInterp(B,tr,1/60,582);
     require(Math.abs(B.spIdx-k)<=1,'remote took wrong branch');
   }
 }
 const heights=sp.map(p=>tr.sampleH(p.x,p.y)),grade=sp.map((p,j)=>Math.abs((heights[(j+1)%N]-heights[j])/(tr.totalLen/N)));
 const depth=Math.max(...tr.waterPools.map(p=>t.sampleWaterDepth(tr.waterPools,p.x,p.y)));
 let railIntersections=0;
 const orient=(a,b,c,d,e,f)=>(c-a)*(f-b)-(d-b)*(e-a);
 for(let j=0;j<tr.walls.length;j++)for(let k=j+1;k<tr.walls.length;k++){
   const a=tr.walls[j],b=tr.walls[k],kind=Math.abs(a.k-b.k);
   if(a.side===b.side&&Math.min(kind,N-kind)<=2)continue;
   if(Math.max(a.x1,a.x2)<Math.min(b.x1,b.x2)||Math.max(b.x1,b.x2)<Math.min(a.x1,a.x2)||Math.max(a.y1,a.y2)<Math.min(b.y1,b.y2)||Math.max(b.y1,b.y2)<Math.min(a.y1,a.y2))continue;
   const x=orient(a.x1,a.y1,a.x2,a.y2,b.x1,b.y1),y=orient(a.x1,a.y1,a.x2,a.y2,b.x2,b.y2);
   const z=orient(b.x1,b.y1,b.x2,b.y2,a.x1,a.y1),w=orient(b.x1,b.y1,b.x2,b.y2,a.x2,a.y2);
   if(x*y<=0 && z*w<=0)railIntersections++;
 }
 const rises=sp.filter(p=>Math.abs(p.camber)>.11).map(p=>{const n=Math.sign(p.camber)*tr.hw*.78;return tr.sampleH(p.x+p.nx*n,p.y+p.ny*n)-tr.sampleH(p.x-p.nx*n,p.y-p.ny*n);}).sort((a,b)=>a-b);
 return {railIntersections,hidden:tr.hiddenRailPixels,outerRise:+rises[Math.floor(rises.length*.5)].toFixed(1),airborne,heightRange:Math.round(Math.max(...heights)-Math.min(...heights)),steep:+Math.max(...grade).toFixed(2),depth:+depth.toFixed(2),cover:+(tr.totalLen*tr.hw*2/(1620*1272)).toFixed(3),id:tr.id,length:Math.round(tr.totalLen),halfWidth:tr.hw,minRadius:Math.round(minRadius),
   clearance:Math.round(clearance),finishers:cars.filter(c=>c.finished).length,largestStep,crossings};
}"""

FRAME = """i=>{
 const t=__offroad,g=t.G,C=t.CAM,tr=g.track=t.buildCourse(i);g.trackIdx=i;g.grid=[];g.pickups=[];g.parts=[];g.floats=[];
 const c=t.makeCar(0,{isMe:true});g.cars=[c];g.mySlot=0;g.viewMode='whole';g.shake=0;
 let before;
 for(const [screen,k,elapsed] of [['count',0,0],['race',180,.2],['race',329,6]]){
   Object.assign(c,{x:tr.sp[k].x,y:tr.sp[k].y,spIdx:k});g.screen=screen;g.countVal=3;g.raceElapsed=elapsed;
   C.ready=false;t.render(10000);
   const geom=[C.scale,C.cx,C.cy];if(before && geom.some((x,j)=>Math.abs(x-before[j])>1e-6))throw Error('overview follows truck '+tr.id+' '+[before,geom]);before=geom;
   const xs=[],ys=[];
   for(const w of tr.walls)for(const [x,y,z] of [[w.x1,w.y1,w.h1],[w.x2,w.y2,w.h2+10]]){
     const p=t.proj(x,y,z);xs.push(C.ox+(p[0]-C.cx)*C.scale);ys.push(C.oy+(p[1]-C.cy)*C.scale);
   }
   const left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys);
   if(left<0||right>C.w||top<0||bottom>C.h||(right-left)/C.w<.82||(bottom-top)/C.h<.79)
     throw Error('clipped or undersized overview '+tr.id+' '+[left,right,top,bottom,C.w,C.h]);
 }
 const far=t.proj(0,0,0)[2],near=t.proj(1620,1272,0)[2];if(!(far/near<.82))throw Error('flat perspective');
 const wide=C.scale,poses=[];
 for(const k of [80,210]){
   Object.assign(c,{x:tr.sp[k].x,y:tr.sp[k].y,spIdx:k,ang:tr.sp[k].ang,vx:100*tr.sp[k].tx,vy:100*tr.sp[k].ty});
   g.viewMode='follow';C.ready=false;t.render(11000);
   if(C.scale/wide<1.64||C.scale/wide>1.86)throw Error('driver view magnification '+tr.id);
   const pt=t.proj(c.x,c.y,tr.sampleH(c.x,c.y)),px=C.ox+(pt[0]-C.cx)*C.scale,py=C.oy+(pt[1]-C.cy)*C.scale;
   if(px<0||px>C.w||py<0||py>C.h)throw Error('truck outside driver camera '+tr.id);
   poses.push([C.cx,C.cy]);
 }
 if(Math.hypot(poses[0][0]-poses[1][0],poses[0][1]-poses[1][1])<3)throw Error('stuck follow camera');
 g.viewMode='whole';g.screen='menu';t.render(11016);return true;
}"""

GRADES = """()=>{
 const t=__offroad,tr=t.buildCourse(0),p=tr.sp[10];
 function run(up,cross){
   const height=(x,y)=>up*((x-p.x)*p.tx+(y-p.y)*p.ty)+cross*((x-p.x)*p.nx+(y-p.y)*p.ny);
   const road={...tr,sampleH:height,surfaceH:height,waterPools:[],iceZones:[],sandZones:[],gravelZones:[],muds:[],washboards:[]};
   const c=t.makeCar(0,{});Object.assign(c,{x:p.x,y:p.y,ang:p.ang,spIdx:10,vx:p.tx*62,vy:p.ty*62,inGas:true});
   for(let j=0;j<10;j++)t.stepCarPhysics(c,road,1/60,j*1000/60);
   return [c.vx*p.tx+c.vy*p.ty,c.vx*p.nx+c.vy*p.ny,c.pitch,c.roll];
 }
 const uphill=run(.36,0),flat=run(0,0),downhill=run(-.36,0),bank=run(0,.38);
 if(!(uphill[0]<flat[0]-5 && flat[0]<downhill[0]-5 && uphill[2]>0 && downhill[2]<0 && bank[1]<-4 && bank[3]>.15))throw Error('hill traction or chassis tilt');
 return [uphill,flat,downhill,bank].map(v=>v.map(a=>+a.toFixed(2)));
}"""

VIEW = """()=>{
 const t=__offroad,tr=t.G.track,wall=tr.walls,pts=wall.map(w=>t.proj(w.x1,w.y1,w.h1));
 const w=tr.off.width,h=tr.off.height,span=a=>Math.max(...a)-Math.min(...a);
 const fx=span(pts.map(p=>p[0]))/w,fy=span(pts.map(p=>p[1]))/h;
 if(w<=h||t.CAM.w<=t.CAM.h||fx<.82||fy<.79||t.CAM.follow)throw Error('portrait arena margins '+[fx,fy]);
 const s=tr.sp[0],p=t.proj(s.x,s.y,0),up=t.proj(s.x,s.y,35);
 if(Math.abs(up[0]-p[0])>.001||p[1]-up[1]<35)throw Error('height projection');
 return [w,h,fx,fy];}"""

if __name__=='__main__':
    if '--novice' in sys.argv:
        LAP=LAP.replace('g.botLevel=10','g.botLevel=1').replace('tick<240*60','tick<640*60')
    exercise('--refresh-previews' in sys.argv)
