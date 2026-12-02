"""Offroad course regression. Requires Python Playwright and Chrome (or Playwright Chromium).
Run with python scripts/test-offroad-courses.py. All game code and traffic stay on localhost.
"""
import functools
import json
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import Error, sync_playwright

PUBLIC = Path(__file__).resolve().parents[1] / 'public'
ORIGINAL = [(3889,56),(3374,60),(3399,62),(3688,60),(3460,60),(3542,62),
            (3899,58),(3822,58),(3790,58),(3502,64),(3778,60)]
HOOK = 'window.__offroad = {'
INTERNALS = ('makeCar,placeGrid,stepAI,stepCarPhysics,nearestSpline,resolveCollisions,'
             'checkPickups,packCar,applyNetPacket,stepRemoteInterp,coursePoint,')

class Preview(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

def exercise():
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
            pg.goto(origin+'/games/offroad/',wait_until='domcontentloaded')
            pg.wait_for_function('!!window.__offroad')
            assert pg.locator('#courseGrid .c-item').count()==14
            speed=pg.evaluate(STRAIGHT)
            assert all(abs(v-.88)<.001 for v in speed), speed
            print('Flat-road settled pace vs former handling, all five trucks:',speed,flush=True)
            for i in range(14):
                row=pg.evaluate(LAP,i)
                if i<len(ORIGINAL):
                    length,half_width=ORIGINAL[i]
                    assert row['length']>length*1.10 and row['halfWidth']>half_width*1.14,row
                    assert row['clearance']>12,row
                assert row['finishers']==12 and row['largestStep']<18,row
                assert row['minRadius']>row['halfWidth']+1,row
                assert len(row['crossings'])=={11:1,12:1,13:3}.get(i,0),row
                for h in row['crossings']:
                    assert h>45 if i in (12,13) else h<2,row
                print(json.dumps(row),flush=True)
            browser.close()
    finally:
        server.shutdown();server.server_close();thread.join()

STRAIGHT = """()=>{
 const t=__offroad,N=432,sp=Array.from({length:N},(_,i)=>({x:(i-216)*40,y:0,tx:1,ty:0,nx:0,ny:1,ang:0}));
 const tr={N,sp,totalLen:N*40,hw:70,bridges:[],surfaceH:()=>0,sampleH:()=>0,biome:'dirt',waterPools:[],iceZones:[],sandZones:[],muds:[],washboards:[],mounds:[]};
 return t.VEHICLES.map((v,i)=>{
   const c=t.makeCar(i,{vIdx:i});c.inGas=true;c.spIdx=216;
   for(let j=0;j<600;j++){c.x=0;c.y=0;c.spIdx=216;t.stepCarPhysics(c,tr,1/60,j*1000/60);}
   // The previous soft speed cap converged to cap + accel * (1 - 6dt) / 6.
   return +(c.vx/(252*v.spdMul+400*v.accMul*.9/6)).toFixed(4);
 });
}"""

LAP = """i=>{
 const t=__offroad,g=t.G,tr=t.buildCourse(i),sp=tr.sp,N=tr.N;
 const require=(ok,text)=>{if(!ok)throw Error(tr.id+' '+text);};
 g.track=tr;g.trackIdx=i;g.lapsTotal=3;g.raceStartAt=0;g.pickups=[];g.parts=[];
 const cars=Array.from({length:12},(_,j)=>t.makeCar(j,{isBot:true}));
 g.cars=cars;t.placeGrid(tr,cars);
 require(cars.every((c,i)=>cars.slice(i+1).every(b=>Math.hypot(c.x-b.x,c.y-b.y)>=30)),'overlapping start slots');
 let largestStep=0;
 for(let tick=0;tick<150*60&&!cars.every(c=>c.finished);tick++){
   for(const c of cars){
     if(c.finished)continue;
     const old=c.spIdx;t.stepAI(c,tr,1/60);t.stepCarPhysics(c,tr,1/60,tick*1000/60);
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
   require(a.x>tr.hw&&a.y>tr.hw&&a.x<1404-tr.hw&&a.y<988-tr.hw,'road edge outside world');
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
     require((Math.abs(A.x-x)>.1)===(height<18),'crossing collision layer');
     Object.assign(A,{x,y,spIdx:j});g.cars=[A];g.pickups=[{id:1,alive:true,kind:'nitro',val:1,x,y,k}];
     t.checkPickups();require(g.pickups[0].alive===(height>18),'pickup from wrong deck');
     A.spIdx=k;t.checkPickups();require(!g.pickups[0].alive,'pickup missing on same deck');
     B.slot=0;B.isRemote=true;B.netBuf=[];g.cars=[B];const packet=t.packCar(A);
     B.spIdx=j;t.applyNetPacket(packet,500);t.stepRemoteInterp(B,tr,1/60,582);
     require(Math.abs(B.spIdx-k)<=1,'remote took wrong branch');
   }
 }
 return {id:tr.id,length:Math.round(tr.totalLen),halfWidth:tr.hw,minRadius:Math.round(minRadius),
   clearance:Math.round(clearance),finishers:cars.filter(c=>c.finished).length,largestStep,crossings};
}"""

if __name__=='__main__':
    exercise()
