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
INTERNALS = ('makeCar,placeGrid,stepAI,stepCarPhysics,nearestSpline,resolveCollisions,tumbling,tumbleSlide,truckFootprints,render,'
             'checkPickups,packCar,applyNetPacket,stepRemoteInterp,courseRoute,tireContact,TYRES,'
             'makeTruckModel,truckModels,truckArt,BUILT_TRUCKS,impactPosition,holdAtImpact,updateSlipstream,spawnPickup,canReachPickup,'
             'supplyKindForLap,grantPickup,pickupLayout,')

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
                photos=pg.evaluate("""async()=>{const o=__offroad,all={};
                  for(let i=0;i<o.COURSES.length;i++){
                    o.loadGround(i);let track;
                    for(let n=0;!(track=o.buildCourse(i)).painted;n++){if(n>200)throw Error('ground art missing: '+track.id);await new Promise(r=>setTimeout(r,50));}
                    const out=document.createElement('canvas');out.width=240;out.height=128;const ctx=out.getContext('2d');
                    ctx.imageSmoothingQuality='high';ctx.drawImage(track.off,0,0,240,128);
                    all[track.id]=out.toDataURL('image/webp',.83).split(',')[1];
                  }
                  return all;}""")
                replacement='// course-photos:start\nconst COURSE_PHOTOS={\n'+',\n'.join('  '+json.dumps(k)+':'+json.dumps(v) for k,v in photos.items())+'\n};\n// course-photos:end'
                updated,n=re.subn(r'// course-photos:start.*?// course-photos:end',lambda m:replacement,src,count=1,flags=re.S)
                assert n==1 and len(photos)==14
                (PUBLIC/'games/offroad/index.html').write_bytes(updated.encode('utf8'))
                print('Refreshed 14 game-rendered course photographs.')
                browser.close()
                return
            assert pg.evaluate("""async()=>{const t=__offroad;for(let i=t.BUILT_TRUCKS;i<t.VEHICLES.length;i++)if(!await t.truckArt(i,'mesh'))return false;return true;}""")
            assert pg.evaluate("""async()=>{const pics=[...document.querySelectorAll('#courseGrid .course-photo')];
                await Promise.all(pics.map(p=>p.decode()));return pics.length===14&&pics.every(p=>p.naturalWidth===240&&p.naturalHeight===128);}""")
            def check_supplies(i):
                row=pg.evaluate(SUPPLIES,i)
                positions=row.pop('positions')
                print('Supplies',row,flush=True)
                return positions
            if '--ford' in sys.argv:
                print('Split creek ford',pg.evaluate(FORD_LINES),flush=True)
                browser.close()
                return
            if '--pickups' in sys.argv:
                positions=[check_supplies(i) for i in range(14)]
                pg.set_viewport_size({'width':844,'height':390})
                pg.wait_for_function('__offroad.CAM.w===844')
                for i in range(14):
                    assert positions[i]==check_supplies(i)
                browser.close()
                return
            # --courses 0-5 drives only those circuits, so the slow part can run in several processes at once.
            span=next((a.split('=')[1] for a in sys.argv if a.startswith('--courses=')),'0-14').split('-')
            circuits=range(int(span[0]),int(span[1]))
            speed=pg.evaluate(STRAIGHT)
            assert all(abs(v-.88)<.001 for v in speed), speed
            print('Flat-road settled pace vs former handling, all ten trucks:',speed,flush=True)
            print('Collision handling and ten truck classes',pg.evaluate(COLLISIONS),flush=True)
            print('Slipstream',pg.evaluate(DRAFT),flush=True)
            print('Split creek ford lines',pg.evaluate(FORD_LINES),flush=True)
            print('Tire contact comparisons',pg.evaluate(ADHESION),flush=True)
            positions={}
            for i in circuits:
                positions[i]=check_supplies(i)
                guard=pg.evaluate(GUARDRAILS,i)
                print('Guardrails',i,guard,flush=True)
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
            print('Local-only driver ring',pg.evaluate(MARKER),flush=True)
            print('Ravine ridge and ford',pg.evaluate(RAVINE_VIEW),flush=True)
            before=pg.evaluate('[__offroad.G.track.id,__offroad.G.track.totalLen,__offroad.G.track.sp[24].x]')
            pg.set_viewport_size({'width':844,'height':390})
            pg.wait_for_function('__offroad.CAM.w===844 && __offroad.G.track.off.width>__offroad.G.track.off.height')
            assert before==pg.evaluate('[__offroad.G.track.id,__offroad.G.track.totalLen,__offroad.G.track.sp[24].x]')
            for i in circuits:
                assert positions[i]==check_supplies(i)
                pg.evaluate(FRAME,i)
            pg.evaluate(MARKER)
            pg.evaluate(RAVINE_VIEW)
            print('Circuits',list(circuits),'fit in portrait and landscape, from countdown to racing. Live rotation preserves the same course and coordinates.')
            print('Grade and camber response',pg.evaluate(GRADES),flush=True)
            browser.close()
    finally:
        server.shutdown();server.server_close();thread.join()

SUPPLIES = """i=>{
 const t=__offroad,g=t.G,tr=t.buildCourse(i),def=t.COURSES[i],step=tr.totalLen/tr.N;
 const saved={track:g.track,cars:g.cars,grid:g.grid,pickups:g.pickups,nextPickupId:g.nextPickupId,online:g.online,rule:g.rule};
 const require=(v,s)=>{if(!v)throw Error(tr.id+' '+s);};
 const centers=[],splits=[],fordLeads=[],screenSplits=[];
 try{
   Object.assign(g,{track:tr,online:false,rule:'items',pickups:[],nextPickupId:1});
   for(const count of [1,8,12]){
     g.cars=Array.from({length:count},(_,j)=>t.makeCar(j,{isBot:true}));
     t.placeGrid(tr,g.cars);g.pickups=[];t.spawnPickup(true);
     require(g.pickups.length===13,'missing box on '+count+'-car grid');
     require(g.pickups.every(p=>g.cars.every(c=>Math.hypot(p.x-c.x,p.y-c.y)>=115)),'box under grid');
   }
   // Eight stations of two lanes. Three of the attack lanes stay empty, so a lap offers five attack crates and eight support crates.
   const closed=[3,8,12],stocked=g.pickups.slice().sort((a,b)=>a.gate-b.gate),sites=t.pickupLayout(tr);
   require(stocked.map(p=>p.gate).join()===[0,1,2,4,5,6,7,9,10,11,13,14,15].join(),'stocked station slots');
   require(sites.length===16&&sites.every(Boolean),'every station keeps both lane sites');
   // The lane geometry below is checked at every site, stocked or not.
   const supplies=sites.map((site,gate)=>stocked.find(p=>p.gate===gate)||{...site,gate,kind:'spin',alive:true,closed:true});
   require(supplies.filter(p=>p.closed).map(p=>p.gate).join()===closed.join(),'closed attack lanes');
   for(const [j,kind] of [[1,'medkit'],[2,'airlift'],[5,'magnet'],[9,'medkit'],[13,'jumpjack']])
     require(supplies[j].kind===kind,'guaranteed '+kind);
   const variants={goldFlip:'flip',goldStun:'stun'};
   const attacks=[0,4,7,11,15].map(j=>variants[supplies[j].kind]||supplies[j].kind);
   require(new Set(attacks).size===5&&attacks.every(k=>['flip','spin','stun','spike','oil'].includes(k)),'one starting attack crate of each kind');
   require(supplies[6].kind!==supplies[10].kind&&[6,10].every(j=>['baffle','ground'].includes(supplies[j].kind)),
     'two distinct projectile counters available from the first lap');
   const rotation=[2,5,13].flatMap(j=>[1,2,3].map(lap=>t.supplyKindForLap(supplies[j],lap)));
   require(new Set(rotation).size===8&&!rotation.includes('cage')&&rotation.includes('baffle'),'all eight support and defense options across three laps');
   const [first,second]=g.cars;
   second.lap=2;
   // Stations are shared: a crate one truck takes is gone for everyone until the station restocks.
   require(t.grantPickup(second,supplies[2])&&second.bag.at(-1)===t.supplyKindForLap(supplies[2],2)&&
     supplies[2].refillAt>0&&!t.grantPickup(first,supplies[2]),'a taken station is empty for every truck until it restocks');
   supplies[2].refillAt=0;
   require(t.grantPickup(first,supplies[2])&&first.bag.at(-1)==='airlift'&&(supplies[2].refillAt=0,!t.grantPickup(second,supplies[2])),
     'each driver receives the displayed supply for their own lap exactly once');
   require(t.supplyKindForLap(supplies[1],2)==='medkit'&&t.supplyKindForLap({kind:'tread'},3)==='tread',
     'repair and older supply records stay fixed');
   const car=g.cars[0];g.cars=[car];
   for(let j=0;j<16;j+=2){
     const a=supplies[j],b=supplies[j+1],s=tr.sp[a.k],v=tr.sp[b.k];
     const d=Math.hypot(a.x-b.x,a.y-b.y);splits.push(Math.round(d));
     require(d>=65&&d<180&&Math.abs(a.k-b.k)*step>=45,'lane split '+j);
     const sideA=(a.x-s.x)*s.nx+(a.y-s.y)*s.ny,sideB=(b.x-v.x)*v.nx+(b.y-v.y)*v.ny;
     require(sideA*sideB<0,'both on same side');
     for(const p of [a,b]){
       const lane=tr.sp[p.k];
       require(Math.hypot(p.x-lane.x,p.y-lane.y)<=tr.hw-26,'rail clearance');
       require(t.sampleWaterDepth(tr.waterPools,p.x,p.y)<=.015,'submerged supply');
       require(!tr.junction||Math.hypot(p.x-tr.junction[0],p.y-tr.junction[1])>=tr.hw*2.5,'crossing');
       Object.assign(car,{x:p.x,y:p.y,z:0,spIdx:p.k});require(t.canReachPickup(car,p,car,1),'ordinary pickup');
     }
     const projected=[a,b].map(p=>t.proj(p.x,p.y,tr.surfaceH(p.x,p.y,p.k)));
     screenSplits.push(Math.round(Math.hypot(projected[0][0]-projected[1][0],projected[0][1]-projected[1][1])));
     const middle={x:(a.x+b.x)/2,y:(a.y+b.y)/2,z:0,spIdx:Math.round((a.k+b.k)/2)};
     car.hit.magnetAt=1;
     require(t.canReachPickup(car,a,middle,2)&&t.canReachPickup(car,b,middle,2),'magnet middle line');
     delete car.hit.magnetAt;
     // The pads are wide enough to see and hit, yet aiming at one crate never brings its neighbour:
     // follow each crate's own lane past both and only that crate comes aboard.
     const lane=(side,wanted,other)=>{
       let got=false,extra=false;
       for(let q=-14;q<=14;q++){
         const k=(wanted.k+q+tr.N)%tr.N,o=(other.k+q+tr.N)%tr.N,on=n=>({x:tr.sp[n].x+tr.sp[n].nx*side,y:tr.sp[n].y+tr.sp[n].ny*side,z:0,ang:tr.sp[n].ang,spIdx:n});
         got||=t.canReachPickup(car,wanted,on(k),2);extra||=t.canReachPickup(car,other,on(o),2);
       }
       return got&&!extra;
     };
     require(lane(sideA,a,b)&&lane(sideB,b,a),'each lane takes its own crate only');
     centers.push((a.k+b.k)/2);
   }
   require(centers.every((c,j)=>!j||(c-centers[j-1])*step>195),'stations too close');
   for(const [percent] of def.fords){
     let k=Math.round(tr.N*percent/100)%tr.N;
     while(t.sampleWaterDepth(tr.waterPools,tr.sp[k].x,tr.sp[k].y)>.18)k=(k-1+tr.N)%tr.N;
     const lead=(k-Math.max(...centers.filter(c=>c<k)))*step;
     require(lead>=75&&lead<=240,'missing ford approach '+lead);fordLeads.push(Math.round(lead));
   }
   // Drive over both repair slots, then wait at the first while the fifth refills.
   const repair=supplies[1],other=supplies[9];repair.alive=other.alive=false;
   Object.assign(car,{x:repair.x,y:repair.y,z:0,spIdx:repair.k});
   t.spawnPickup(false);
   require(!g.pickups.some(p=>p.gate===1)&&g.pickups.find(p=>p.gate===9)?.kind==='medkit','occupied refill');
   g.cars=[];t.spawnPickup(false);
   const fresh=g.pickups.find(p=>p.gate===1);
   require(fresh?.id>repair.id&&fresh.x===repair.x&&fresh.y===repair.y&&fresh.kind==='medkit','stable refill');
   require(g.pickups.length===13&&new Set(g.pickups.map(p=>p.id)).size===13&&!g.pickups.some(p=>closed.includes(p.gate)),'duplicate pickup or a refilled closed lane');
   fresh.alive=false;g.cars=[car];
   Object.assign(car,{x:other.x,y:other.y,isRemote:true,netBuf:[{x:fresh.x,y:fresh.y,t:performance.now()}]});
   t.spawnPickup(false);
   require(!g.pickups.some(p=>p.gate===1),'refill under a guest whose pose is still interpolating');
   require(Math.min(...screenSplits)>=43,'projected crates overlap '+Math.min(...screenSplits));
   return {id:tr.id,fordLeads,pair:[Math.min(...splits),Math.max(...splits)],minScreen:Math.min(...screenSplits),positions:supplies.map(p=>[p.k,p.x,p.y])};
 }finally{Object.assign(g,saved);}
}"""

DRAFT = """()=>{
 const t=__offroad,g=t.G,oldTrack=g.track,oldCars=g.cars,oldParts=g.parts;
 const tr={N:432,totalLen:432*20,hw:78,sp:Array.from({length:432},(_,i)=>({x:i*20,y:0,tx:1,ty:0,nx:0,ny:1,ang:0})),
   surfaceH:()=>0,sampleH:()=>0,biome:'dirt',waterPools:[],iceZones:[],sandZones:[],gravelZones:[],muds:[],washboards:[],mounds:[]};
 try{
   g.track=tr;const c=t.makeCar(0,{}),lead=t.makeCar(1,{});g.cars=[c,lead];
   function reset(){
     Object.assign(c,{x:800,y:0,vx:220,vy:0,ang:0,spIdx:40,inGas:true,inBrk:false,z:0,nitroT:0,rallyUntil:0,
       waterDepth:0,draftOn:false,draftCharge:0,draftGrace:0});
     Object.assign(lead,{x:885,y:0,vx:220,vy:0,ang:0,spIdx:44,finished:false});
   }
   const step=(frames,hz)=>{for(let i=0;i<frames;i++)t.updateSlipstream(c,tr,1/hz,220)};
   for(const hz of [30,60,120]){
     reset();step(Math.floor(hz*.45),hz);if(c.draftOn)throw Error('premature draft');
     step(Math.ceil(hz*.15),hz);if(!c.draftOn)throw Error('no draft');
     lead.y=90;step(Math.floor(hz*.4),hz);if(!c.draftOn)throw Error('no passing window');
     step(Math.ceil(hz*.3),hz);if(c.draftOn)throw Error('draft stuck on');
   }
   for(const change of [()=>lead.spIdx=247,()=>lead.y=85,()=>lead.ang=Math.PI,()=>lead.vx=0,()=>c.inBrk=true,
      ()=>c.z=7,()=>c.waterDepth=.5,()=>c.nitroT=.4,()=>c.rallyUntil=1e12]){
     reset();change();step(60,60);if(c.draftOn)throw Error('invalid wake '+change);
   }
   function run(inLine){
     reset();c.vx=280;
     for(let i=0;i<150;i++){
       lead.x=c.x+85;lead.spIdx=(c.spIdx+4)%tr.N;lead.y=inLine?0:85;
       t.stepCarPhysics(c,tr,1/60,i*1000/60);
     }
     return c.vx;
   }
   const solo=run(false),tow=run(true);
   if(tow/solo<1.06||tow/solo>1.12)throw Error('passing pace '+[solo,tow]);
   const snapshot=t.packCar(c);if(!(snapshot[9]&32))throw Error('slipstream missing on wire');
   const guest=t.makeCar(c.slot,{isRemote:true});g.cars=[guest];g.parts=[];
   t.applyNetPacket(snapshot,1000,'driver');
   if(!guest.draftOn||guest.nitroT)throw Error('remote lost draft');
   c.nitroT=.68;t.applyNetPacket(t.packCar(c),1050,'driver');const count=g.parts.length;
   if(guest.draftOn||guest.nitroT<=0||!count)throw Error('remote boost ignition');
   guest.nitroT=.22;t.applyNetPacket(t.packCar(c),1100,'driver');
   if(g.parts.length!==count||guest.nitroT!==.22)throw Error('duplicate remote ignition');
   c.draftOn=false;c.nitroT=0;t.applyNetPacket(t.packCar(c),1150,'driver');
   if(guest.draftOn||guest.nitroT)throw Error('remote boost did not end');
   return {solo,tow};
 }finally{g.track=oldTrack;g.cars=oldCars;g.parts=oldParts;}
}"""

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

COLLISIONS = """()=>{
 const t=__offroad,g=t.G,saved={track:g.track,cars:g.cars,parts:g.parts,online:g.online,pickups:g.pickups,botLevel:g.botLevel};
 const N=432,sp=Array.from({length:N},(_,i)=>({x:(i-216)*40,y:0,tx:1,ty:0,nx:0,ny:1,ang:0}));
 const tr={N,sp,totalLen:N*40,hw:78,gravelZones:[],surfaceH:()=>0,sampleH:()=>0,biome:'dirt',
   waterPools:[],iceZones:[],sandZones:[],muds:[],washboards:[],mounds:[]};
 const check=(value,message)=>{if(!value)throw Error(message)};
 const make=(slot,vIdx,setup)=>Object.assign(t.makeCar(slot,{vIdx}),{x:0,y:0,spIdx:216,...setup});
 const side=(id,online=false)=>[
   make(0,id,{vx:107}),
   make(1,3,{x:20,y:30,vy:-130,ang:-Math.PI/2,isRemote:online})
 ];
 const snapshot=c=>[c.x,c.y,c.ang,c.vx,c.vy,c.collisionYaw];
 const same=(a,b)=>a.every((v,i)=>Math.abs(v-b[i])<1e-6);
 const solve=(pair,now=100)=>{g.cars=pair;t.resolveCollisions(now);return pair;};
 const forward=v=>Math.hypot(v.vx,v.vy);
 try{
   Object.assign(g,{track:tr,parts:[],online:false,pickups:[],botLevel:7});
   for(const lane of [0,-20,20]){
     const parked=make(0,3,{repair:5});
     const bot=make(1,4,{isBot:true,x:-120,y:lane,spIdx:213,aiLine:lane,ang:0,vx:160});
     g.cars=[parked,bot];
     for(let i=0;i<180&&bot.x<30;i++){
       t.stepAI(bot,tr,1/60);
       t.stepCarPhysics(bot,tr,1/60,1000+i*1000/60);
       t.resolveCollisions(1000+i*1000/60);
       check(Math.abs(bot.y)<tr.hw,'passing truck stays on the road');
     }
     check(bot.x>=30,'driver steers around a stopped opponent on an open lane '+lane);
   }
   const results=t.VEHICLES.map((v,id)=>{
     const [a]=solve(side(id));
     const c=make(0,id,{inGas:true});
     for(let frame=0;frame<360;frame++){
       c.x=c.y=0;c.spIdx=216;
       t.stepCarPhysics(c,tr,1/60,frame*1000/60);
     }
     return {id:v.id,kick:a.vy,yaw:Math.abs(a.collisionYaw),speed:forward(c)};
   });
   const [raptor,arctic,dune,swamp,viper,stomper,marsh,octa,whiteout,rescue]=results;
   // On dry dirt the top speeds stand in the order of the table, and the heavy wading trucks pay for their water.
   const byTable=results.map((v,i)=>[v.speed,t.VEHICLES[i].spdMul]).sort((a,b)=>b[0]-a[0]);
   check(byTable.every((v,i)=>!i||v[1]<=byTable[i-1][1]+.02)&&[swamp,marsh].every(v=>[raptor,dune,viper,whiteout].every(q=>q.speed>v.speed)),'peak speeds match the class profiles '+JSON.stringify(results.map(v=>[v.id,v.speed])));
   check(viper.yaw>dune.yaw&&dune.yaw>raptor.yaw&&raptor.yaw>arctic.yaw&&arctic.yaw>swamp.yaw&&
     viper.yaw>swamp.yaw*3&&Math.abs(swamp.kick)<Math.abs(viper.kick)&&
     results.every(v=>v.yaw<=viper.yaw&&v.yaw>=octa.yaw)&&octa.yaw<swamp.yaw,'heavy trucks resist the same off-center side impact '+JSON.stringify(results));

   const [light]=solve(side(4));
   const initial=light.collisionYaw,coasting={...light};
   light.inR=true;
   t.stepCarPhysics(light,tr,1/60,116);
   t.stepCarPhysics(coasting,tr,1/60,116);
   check(light.ang>coasting.ang+.015&&Math.abs(light.collisionYaw)<Math.abs(initial),'steering works on the first frame of a side impact');
   light.inR=false;
   for(let i=2;i<50;i++)t.stepCarPhysics(light,tr,1/60,100+i*1000/60);
   check(Math.abs(light.collisionYaw)<.04,'spin damps quickly and gives the driver full control');
   const initialPose=side(4).map(snapshot),continuous=side(4);
   solve(continuous,400);
   const first=continuous.map(v=>v.collisionYaw);
   for(let i=1;i<=14;i++){
     for(let j=0;j<2;j++){
       const [x,y,ang,vx,vy]=initialPose[j];
       Object.assign(continuous[j],{x,y,ang,vx,vy});
     }
     solve(continuous,400+i*16);
   }
   check(same(first,continuous.map(v=>v.collisionYaw)),'continued contact cannot replay the collision turn');
   continuous.forEach((c,j)=>Object.assign(c,{x:initialPose[j][0],y:initialPose[j][1],vx:initialPose[j][3],vy:initialPose[j][4],collisionYaw:0}));
   solve(continuous,900);
   check(Math.abs(continuous[0].collisionYaw)>.3,'a distinct later impact can rotate the truck again');

   // What a hit does depends on where, how fast and by whom. No pair of trucks overturns by class alone.
   const strike=(hit,by,from,extra)=>{const pair=solve([make(0,hit,{vx:150,...extra}),make(1,by,{vx:0,...from})],5000);return pair.map(c=>({c,rolls:c.tumble&&c.tumble.turns>=1?c.tumble.turns:0,tip:!!c.tumble&&c.tumble.turns<1}));};
   const F=t.truckFootprints,across=v=>({x:0,y:32,vy:-v,vx:0,ang:-Math.PI/2});
   // Placed so that the two just overlap: in line, and standing across the road.
   const tail=(id,by)=>-F[id].length-F[by].length+3,broad=(id,by)=>F[id].length+F[by].width-3;
   for(let id=0;id<t.VEHICLES.length;id++)for(let by=0;by<t.VEHICLES.length;by++){
     check(!strike(id,by,{x:0,y:25,vx:170,vy:-20,ang:-.12})[0].rolls,'a scrape never overturns '+[id,by]);
     check(!strike(id,by,across(70))[0].rolls,'a slow hit on the side never overturns '+[id,by]);
     const chased=strike(id,by,{x:tail(id,by),vx:270})[0];
     check(!chased.rolls&&chased.c.vx>155&&Math.abs(chased.c.vy)<1&&!chased.c.collisionYaw,'a square hit from behind only throws the truck forward '+[id,by]);
     const nose=strike(id,by,{x:broad(id,by),vx:0,ang:Math.PI/2})[0];
     check(!nose.rolls&&(nose.c.vx<60||t.VEHICLES[by].mass<t.VEHICLES[id].mass),'driving nose first into a truck standing across the road stops without overturning '+[id,by]);
   }
   const fast=[strike(4,7,across(230)),strike(0,7,across(230)),strike(4,4,across(230)),strike(7,4,across(230))];
   check(fast[0][0].rolls>=1&&!fast[0][1].rolls,'an eight-wheeler at speed overturns a buggy it hits on the side '+JSON.stringify(fast.map(p=>p.map(v=>v.rolls))));
   check(!fast[3][0].rolls,'a buggy cannot overturn an eight-wheeler');
   check(strike(4,7,across(130))[0].rolls===1&&fast[0][0].rolls>1,'a harder hit rolls it further');
   const corner=strike(4,7,{x:tail(4,7),y:-14,vx:270})[0];
   check(Math.abs(corner.c.collisionYaw)>.5&&!corner.rolls,'a hit on the rear corner turns the truck '+corner.c.collisionYaw);
   const mates=strike(4,7,{...across(230),team:'blue'},{team:'blue'});
   check(!mates[0].rolls&&mates[0].tip,'team mates never overturn each other');
   const covered=strike(4,7,across(230),{shield:{water:1e9}});
   check(!covered[0].rolls,'the dome keeps a truck on its wheels');
   const wide=strike(4,7,{x:broad(4,7),vx:0,ang:Math.PI/2}),thin=strike(4,4,{x:broad(4,4),vx:0,ang:Math.PI/2});
   check(Math.abs(wide[1].c.vx)<Math.abs(thin[1].c.vx)*.6,'a heavy truck standing across the road holds its place better '+[wide[1].c.vx,thin[1].c.vx]);
   {
     // Overturned: no driving, no booster, no second roll, then back on its wheels facing down the road.
     const [{c:rolled}]=strike(4,7,across(230));g.cars=[rolled];g.rule='items';g.screen='race';rolled.inGas=true;rolled.nitro=5;
     const until=rolled.tumble.at+rolled.tumble.ms;
     check(until-5000>850&&until-5000<2500,'an overturned truck is out for one to two and a half seconds');
     check(!t.tumbling(rolled,until)&&t.tumbling(rolled,until-1),'the roll ends on time');
     let y=rolled.y;for(let ms=5000;ms<until;ms+=1000/60){t.tumbleSlide(rolled,tr,1/60,ms);check(Math.abs(rolled.y)<tr.hw,'a rolling truck stays between the walls');}
     check(Math.abs(rolled.y-y)>8&&Math.hypot(rolled.vx,rolled.vy)<45,'it slides along with the hit and slows '+[rolled.y-y,Math.hypot(rolled.vx,rolled.vy)]);
     check(Math.abs(rolled.ang)<.25,'it comes to rest facing down the road');
   }
   const [front,head]=solve([make(0,4,{vx:125}),make(1,3,{x:44,vx:-100,ang:Math.PI})]);
   check(Math.abs(front.collisionYaw)<.02&&Math.abs(head.collisionYaw)<.02&&front.vx<125&&head.vx>-100,'centered head-on collision slows both without spinning');
   const [still,creep]=solve([make(0,4,{}),make(1,3,{x:44.0,vx:-3})]);
   check(!still.collisionYaw&&!creep.collisionYaw&&forward(still)<4&&forward(creep)<4,'low-speed contact cannot launch a truck');
   const [passing,finished]=side(4);finished.finished=true;
   const beforeFinish=snapshot(passing);solve([passing,finished]);
   check(same(beforeFinish,snapshot(passing)),'a finished driver cannot block the next driver');
   const [ground,up]=side(4);up.z=25;
   const beforeAir=snapshot(ground);solve([ground,up]);
   check(same(beforeAir,snapshot(ground)),'vertically separated trucks do not collide');
   const [wallside,shove]=side(4);wallside.y=-63;shove.y=-33;
   solve([wallside,shove]);
   check(Math.abs(wallside.y)<70&&Math.abs(wallside.collisionYaw)<=4,'the wall keeps a pushed truck within the course');

   const local=side(4),rival=side(4,true),peer=side(4),peerSource=snapshot(peer[0]),remoteSource=snapshot(rival[1]);
   peer[0].isRemote=true;
   solve(local);g.online=true;solve(rival);solve(peer);
   check(same(remoteSource,snapshot(rival[1]))&&same(peerSource,snapshot(peer[0])),'peer poses stay untouched in the local collision solver');
   check(same(snapshot(local[0]).slice(3),snapshot(rival[0]).slice(3))&&same(snapshot(local[1]).slice(3),snapshot(peer[1]).slice(3)),
     'each multiplayer driver receives their own collision response exactly once');
   const stopped=()=>side(4).map(c=>Object.assign(c,{vx:0,vy:0}));
   const both=stopped(),host=stopped(),guest=stopped();host[1].isRemote=true;guest[0].isRemote=true;
   solve(both);solve(host);solve(guest);
   const offlineGap=Math.hypot(both[0].x-both[1].x,both[0].y-both[1].y);
   const onlineGap=Math.hypot(host[0].x-guest[1].x,host[0].y-guest[1].y);
   check(same(snapshot(both[0]),snapshot(host[0]))&&same(snapshot(both[1]),snapshot(guest[1])),
     'the two owners together separate by the same distance as offline '+[offlineGap,onlineGap]);
   const parked=stopped(),parkedPeer=stopped();
   parked[1].repair=parkedPeer[1].repair=2;parkedPeer[1].isRemote=true;
   solve(parked);solve(parkedPeer);
   check(same(snapshot(parked[0]),snapshot(parkedPeer[0])),'an immobile peer still gives the moving truck the full correction');
   {
     const sent=make(0,4,{tumble:{at:Math.round(performance.now()),ms:1460,turns:2,dir:-1,beat:0}}),seen=make(0,4,{isRemote:true});
     g.cars=[seen];t.applyNetPacket(t.packCar(sent),performance.now(),'rival');
     check(seen.tumble&&seen.tumble.turns===2&&seen.tumble.dir===-1&&seen.tumble.at===sent.tumble.at&&seen.tumble.ms===1460,'the other drivers see the same roll '+JSON.stringify(seen.tumble));
     const plain=t.packCar(make(0,4,{}));check(plain.length<20,'a truck on its wheels sends nothing extra '+plain.length);
   }
   const wire=t.packCar(rival[0]),observer=make(0,4,{isRemote:true});
   rival[0].ang+=rival[0].collisionYaw*.05;
   const turned=t.packCar(rival[0]),stamp=performance.now();
   g.cars=[observer];t.applyNetPacket(wire,stamp-100,'rival');t.applyNetPacket(turned,stamp-30,'rival');
   t.stepRemoteInterp(observer,tr,1/60,stamp+85);
   check(Math.abs(observer.ang-rival[0].ang)<.012&&!observer.collisionYaw,'remote rendering receives the angle and does not apply another spin');
   const classes=results.map(r=>({...r,kick:+r.kick.toFixed(2),yaw:+r.yaw.toFixed(2),speed:+r.speed.toFixed(1)}));
   return {classes,offlineGap:+offlineGap.toFixed(2),onlineGap:+onlineGap.toFixed(2)};
 }finally{Object.assign(g,saved);}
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

GUARDRAILS = """i=>{
 const t=__offroad,g=t.G,tr=g.track=t.buildCourse(i),dt=1/60;
 // Measure the tires and bumpers independently from the finished meshes.
 const boxes=window.testTruckBoxes??=t.VEHICLES.map((v,id)=>{
   const verts=(id<t.BUILT_TRUCKS?t.makeTruckModel(v,id):t.truckModels.get(id)).v,box=[Infinity,-Infinity,Infinity,-Infinity];
   for(let j=0;j<verts.length;j+=7){
     if(verts[j+2]>15)continue;
     box[0]=Math.min(box[0],verts[j]);box[1]=Math.max(box[1],verts[j]);
     box[2]=Math.min(box[2],verts[j+1]);box[3]=Math.max(box[3],verts[j+1]);
   }
   return box.map(x=>x*1.12);
 });
 let poses=0;
 function check(c,label){
   const [left,right,top,bottom]=boxes[c.vIdx],fx=Math.cos(c.ang),fy=Math.sin(c.ang);
   for(const w of tr.walls){
     if(Math.max(w.x1,w.x2)<c.x-34||Math.min(w.x1,w.x2)>c.x+34||
        Math.max(w.y1,w.y2)<c.y-34||Math.min(w.y1,w.y2)>c.y+34)continue;
     // Clip the finite rail segment to the truck rectangle in truck coordinates.
     const ax=w.x1-c.x,ay=w.y1-c.y,dx=w.x2-w.x1,dy=w.y2-w.y1;
     let lo=0,hi=1;
     for(const [p,d,mn,mx] of [[ax*fx+ay*fy,dx*fx+dy*fy,left,right],[ay*fx-ax*fy,dy*fx-dx*fy,top,bottom]]){
       if(Math.abs(d)<1e-9){if(p<mn||p>mx){hi=-1;break;}}
       else {const a=(mn-p)/d,b=(mx-p)/d;lo=Math.max(lo,Math.min(a,b));hi=Math.min(hi,Math.max(a,b));}
     }
     if(hi>lo+.001)throw Error([tr.id,label,'body crossed panel',w.k,w.side,c.vIdx,c.spIdx,c.x,c.y,c.ang]);
   }
   poses++;
 }
 function pose(c,w,inset,heading){
   const s=tr.sp[w.k];
   Object.assign(c,{x:(w.x1+w.x2)/2-w.nx*inset,y:(w.y1+w.y2)/2-w.ny*inset,ang:s.ang+heading,
     vx:w.tx*110+w.nx*160,vy:w.ty*110+w.ny*160,spIdx:w.k,lap:1,cp:0,finished:false,steerHold:0,lastSteer:0});
 }
 const grid=Array.from({length:12},(_,j)=>t.makeCar(j,{}));
 t.placeGrid(tr,grid);
 for(const c of grid)for(const travel of [13,6.5,0]){
   check({...c,x:c.x-Math.cos(c.ang)*travel,y:c.y-Math.sin(c.ang)*travel},'grid roll-in');
 }
 const cars=t.VEHICLES.map((_,vIdx)=>t.makeCar(vIdx,{vIdx}));
 let slide=false;
 for(let j=0;j<tr.walls.length;j++){
   const w=tr.walls[j];
   for(const c of cars){
     const angle=[0,.48,Math.PI/2,-.72,Math.PI][(j+c.vIdx)%5];
     pose(c,w,13,angle);
     c.z=j%3===0?.8:18;c.vz=j%3===0?-85:0;c.nitroT=.32;
     const x=c.x,y=c.y,carAngle=c.ang;
     t.stepCarPhysics(c,tr,dt,1000);
     check(c,'boost/landing');
     if(Math.hypot(c.x-x,c.y-y)>48)throw Error(tr.id+' excessive rail correction '+j);
     if(!slide && Math.abs(angle)<1e-6 && Math.abs(c.ang-carAngle)<.02 && c.vx*w.tx+c.vy*w.ty>90)slide=true;
   }
 }
 if(!slide)throw Error(tr.id+' no sliding contact preserved forward speed');
 const w=tr.walls[Math.floor(tr.walls.length*.6)],a=cars[0],b=cars[2];
 pose(a,w,16,Math.PI/2);pose(b,w,27,Math.PI/2);g.cars=[a,b];a.z=b.z=0;
 t.resolveCollisions();check(a,'pileup');check(b,'pileup');
 const s=tr.sp[24];
 for(const distance of [37,0]){
   Object.assign(a,{x:s.x,y:s.y,ang:s.ang,spIdx:24,z:0,vx:0,vy:0});
   Object.assign(b,{x:s.x+distance*s.tx,y:s.y+distance*s.ty,ang:s.ang,spIdx:24,z:0,vx:0,vy:0});
   t.resolveCollisions();const dx=b.x-a.x,dy=b.y-a.y;
   if(distance && dx*s.tx+dy*s.ty<boxes[a.vIdx][1]-boxes[b.vIdx][0])throw Error(tr.id+' bumpers overlap');
   if(!distance && Math.hypot(dx,dy)<24)throw Error(tr.id+' coincident trucks still stacked');
   check(a,'pack');check(b,'pack');
 }
 const remote=t.makeCar(1,{vIdx:1,isRemote:true}),now=performance.now();
 pose(remote,w,4,Math.PI/2);
 const snap={t:now-96,x:remote.x,y:remote.y,vx:w.nx*320,vy:w.ny*320,ang:remote.ang,z:3,vz:0,k:w.k};
 remote.netBuf=[{...snap,t:now-160},snap];t.stepRemoteInterp(remote,tr,dt,now+105);check(remote,'network drift');
 const pos=t.impactPosition(remote);check({...pos,vIdx:remote.vIdx,ang:remote.ang},'host impact prediction');
 remote.hit={pinX:snap.x,pinY:snap.y,pinAng:snap.ang,pinSp:snap.k};t.holdAtImpact(remote);check(remote,'legacy stun pin');
 const pin=[remote.x,remote.y];t.holdAtImpact(remote);
 if(Math.hypot(remote.x-pin[0],remote.y-pin[1])>.1)throw Error(tr.id+' drifting stun pin');
 remote.hit={pinX:3700,pinY:-2000,pinAng:.7,pinSp:w.k};t.holdAtImpact(remote);
 if(t.nearestSpline(tr,remote.x,remote.y,remote.spIdx).dist>tr.hw)throw Error(tr.id+' saved pose stayed off course');
 check(remote,'off-course saved pose');
 const end=tr.sp[120],start=tr.sp[72];
 remote.hit={};remote.netBuf=[{...snap,t:now-450,x:start.x,y:start.y,k:72},
   {...snap,t:now,x:end.x,y:end.y,ang:end.ang,k:120}];
 t.stepRemoteInterp(remote,tr,dt,now);
 if(remote.spIdx!==120||Math.hypot(remote.x-end.x,remote.y-end.y)>.1)throw Error(tr.id+' rejoin cut across infield');
 g.parts=[];g.cars=[];return poses;
}"""

LAP = """i=>{
 const t=__offroad,g=t.G,tr=t.buildCourse(i),sp=tr.sp,N=tr.N;
 const require=(ok,text)=>{if(!ok)throw Error(tr.id+' '+text);};
 g.track=tr;g.botLevel=10;g.trackIdx=i;g.lapsTotal=3;g.raceStartAt=0;g.pickups=[];g.parts=[];
 const cars=Array.from({length:12},(_,j)=>t.makeCar(j,{isBot:true}));
 g.cars=cars;t.placeGrid(tr,cars);
 require(cars.every((c,i)=>cars.slice(i+1).every(b=>Math.hypot(c.x-b.x,c.y-b.y)>=30)),'overlapping start slots');
 let largestStep=0,airborne=0,peakCollisionYaw=0;
 for(let tick=0;tick<240*60&&!cars.every(c=>c.finished);tick++){
   for(const c of cars){
     if(c.finished)continue;
     const old=c.spIdx;t.stepAI(c,tr,1/60);t.stepCarPhysics(c,tr,1/60,tick*1000/60);
     if(c.z>3)airborne++;
     const delta=Math.abs(c.spIdx-old);largestStep=Math.max(largestStep,Math.min(delta,N-delta));
   }
   t.resolveCollisions(tick*1000/60);
   for(const c of cars)peakCollisionYaw=Math.max(peakCollisionYaw,Math.abs(c.collisionYaw));
   g.parts.length=0;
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
     require(height<1 && Math.hypot(A.x-x,A.y-y)>.1,'missing at-grade collision');
     Object.assign(A,{x,y,spIdx:j});g.cars=[A];g.pickups=[{id:1,alive:true,kind:'nitro',val:1,x,y,k}];
     t.checkPickups();require(!g.pickups[0].alive,'pickup missing at grade crossing');
     const other=sp[(k+Math.round(70*N/tr.totalLen))%N];
     const opposite={x:other.x,y:other.y,k:(k+Math.round(70*N/tr.totalLen))%N};
     A.hit.magnetAt=1;
     require(!t.canReachPickup(A,opposite,A,2),'magnet reached across a separate route');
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
 return {railIntersections,hidden:tr.hiddenRailPixels,outerRise:+rises[Math.floor(rises.length*.5)].toFixed(1),airborne,peakCollisionYaw:+peakCollisionYaw.toFixed(2),heightRange:Math.round(Math.max(...heights)-Math.min(...heights)),steep:+Math.max(...grade).toFixed(2),depth:+depth.toFixed(2),cover:+(tr.totalLen*tr.hw*2/(1620*1272)).toFixed(3),id:tr.id,length:Math.round(tr.totalLen),halfWidth:tr.hw,minRadius:Math.round(minRadius),
   clearance:Math.round(clearance),finishers:cars.filter(c=>c.finished).length,largestStep,crossings};
}"""

RAVINE_VIEW = """()=>{
 const t=__offroad,g=t.G,C=t.CAM,tr=g.track=t.buildCourse(13),cv=document.querySelector('#cv'),ctx=cv.getContext('2d');
 const car=t.makeCar(0,{vIdx:0}),mask=document.createElement('canvas'),reference=document.createElement('canvas');
 const m=mask.getContext('2d'),ref=reference.getContext('2d',{willReadFrequently:true}),draw=ctx.drawImage,stroke=ctx.stroke;
 reference.width=cv.width;reference.height=cv.height;
 Object.assign(g,{trackIdx:13,cars:[car],screen:'race',rule:'items',mySlot:0,grid:null,parts:[],pickups:[],floats:[],roundView:null,shake:0});
 // Stamp the same opaque body pixels on a clear canvas without the scene clip.
 // The ratio measures how much of the real truck survives in the final race frame.
 ctx.drawImage=function(img,...args){
   if(args.length!==4||img.width!==img.height||![88,94,112,184].includes(img.width))return draw.call(this,img,...args);
   mask.width=mask.height=img.width;m.drawImage(img,0,0);m.globalCompositeOperation='source-in';
   m.fillStyle='#ff00e9';m.fillRect(0,0,img.width,img.height);
   ref.save();ref.setTransform(this.getTransform());ref.drawImage(mask,...args);ref.restore();
   return draw.call(this,mask,...args);
 };
 // This test measures only ridge and guardrail occlusion. The local locator is
 // painted over both after the depth pass; MARKER tests its actual rendered strokes.
 ctx.stroke=function(...args){
   if(this.strokeStyle==='#123a43'||this.strokeStyle==='#82fff0')return;
   return stroke.apply(this,args);
 };
 let checks=0,minRear=1;
 try{
   for(const mode of ['whole','follow']){
     g.viewMode=mode;
     // Approach and crest of the foreground ridge, then the rear straight into the ford.
     for(const [k,offset] of [[92,0],[100,0],[106,0],[250,0],[254,40],[258,40],[262,0],[266,0],[270,0]]){
       const s=tr.sp[k];Object.assign(car,{x:s.x+s.nx*offset,y:s.y+s.ny*offset,spIdx:k,ang:s.ang});
       const visible=[];
       for(const role of ['local','remote','bot']){
         Object.assign(car,{isMe:role==='local',isRemote:role==='remote',isBot:role==='bot'});
         ref.clearRect(0,0,cv.width,cv.height);C.ready=false;t.render(12000);
         const p=t.proj(car.x,car.y,tr.sampleH(car.x,car.y));
         const x=Math.round((C.ox+(p[0]-C.cx)*C.scale)*C.dpr),y=Math.round((C.oy+(p[1]-C.cy)*C.scale)*C.dpr);
         const r=Math.ceil(40*C.scale*C.dpr),box=[x-r,y-r,2*r,2*r];
         const pixels=c=>{const data=c.getImageData(...box).data;let n=0;
           for(let i=0;i<data.length;i+=4)if(data[i]===255&&data[i+1]===0&&data[i+2]===233&&data[i+3]>248)n++;
           return n;};
         const total=pixels(ref),fraction=pixels(ctx)/total;
         if(!total||fraction<(k<200?.85:.25))throw Error('Ravine truck obscured '+[mode,k,offset,role,fraction]);
         if(k>=250)minRear=Math.min(minRear,fraction);
         visible.push(fraction);checks++;
       }
       if(Math.max(...visible)-Math.min(...visible)>.06)throw Error('Ravine driver depth differs '+[mode,k,visible]);
       if(k===258 && visible[0]>.88)throw Error('Ravine foreground rail painted behind the truck '+mode);
     }
   }
   return {checks,minRear:+minRear.toFixed(2)};
 }finally{ctx.drawImage=draw;ctx.stroke=stroke;g.screen='menu';}
}"""

MARKER = """()=>{
 const t=__offroad,g=t.G,C=t.CAM,tr=g.track=t.buildCourse(0),cv=document.querySelector('#cv'),ctx=cv.getContext('2d');
 const w=tr.walls.find(w=>w.ny>.85 && w.y1>900 && w.x1>550),s=tr.sp[w.k],c=t.makeCar(0,{isMe:true});
 Object.assign(g,{cars:[c],trackIdx:0,mySlot:0,screen:'race',viewMode:'follow',roundView:null,parts:[],pickups:[],floats:[],shake:0});
 const stroke=ctx.stroke;let strokes=0;
 ctx.stroke=function(...args){
   if(this.strokeStyle==='#82fff0')strokes++;
   return stroke.apply(this,args);
 };
 try{
   const counts=[];
   for(const inset of [72,45,24]){
     Object.assign(c,{x:(w.x1+w.x2)/2-w.nx*inset,y:(w.y1+w.y2)/2-w.ny*inset,ang:s.ang+.28,spIdx:w.k});
     for(const role of ['local','remote','bot']){
       Object.assign(c,{isMe:role==='local',isRemote:role==='remote',isBot:role==='bot'});
       strokes=0;C.ready=false;t.render(20000);
       if(strokes!==(role==='local'?1:0))throw Error('driver ring '+[role,inset,strokes]);
       counts.push(strokes);
     }
   }
   return counts;
 }finally{ctx.stroke=stroke;g.screen='menu';}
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
 const {w,h}=t.bake,span=a=>Math.max(...a)-Math.min(...a);
 const fx=span(pts.map(p=>p[0]))/w,fy=span(pts.map(p=>p[1]))/h;
 if(w<=h||t.CAM.w<=t.CAM.h||fx<.82||fy<.79||t.CAM.follow)throw Error('portrait arena margins '+[fx,fy]);
 const s=tr.sp[0],p=t.proj(s.x,s.y,0),up=t.proj(s.x,s.y,35);
 if(Math.abs(up[0]-p[0])>.001||p[1]-up[1]<35)throw Error('height projection');
 return [w,h,fx,fy];}"""

FORD_LINES="""()=>{const {G,COURSES,makeCar,stepCarPhysics,buildCourse,pickupLayout,sampleWaterDepth}=__offroad;
 const tr=buildCourse(1),f=tr.fordLines,end=f.exit+3,sign=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
 const old={cars:G.cars,track:G.track,rule:G.rule};G.track=tr;G.rule='clean';
 if(COURSES.filter(c=>c.fordLines).map(c=>c.id).join()!=='splitcreek')throw Error('Pilot escaped its course');
 const site=tr.rallySupplySite,st=tr.sp[site.k];
 if(Math.abs((site.x-st.x)*st.nx+(site.y-st.y)*st.ny)>tr.hw-20||sampleWaterDepth(tr.waterPools,site.x,site.y)>.01||
    pickupLayout(tr).some(p=>p&&Math.hypot(p.x-site.x,p.y-site.y)<120))throw Error('Rally site overlaps the rail, ford or gate');
 const smooth=v=>{v=Math.min(1,Math.max(0,v));return v*v*(3-2*v)};
 function path(k,lane){
   const s=tr.sp[k],w=smooth((k-f.entry)/(f.split-f.entry))*smooth((f.exit-k)/(f.exit-f.merge));
   return {x:s.x+s.nx*lane*w,y:s.y+s.ny*lane*w};
 }
 function run(vIdx,lane,entrySpeed,hz){
   const c=makeCar(0,{vIdx}),a=tr.sp[f.entry],exit=tr.sp[end],dt=1/hz;
   G.cars=[c];Object.assign(c,{x:a.x,y:a.y,ang:a.ang,vx:a.tx*entrySpeed,vy:a.ty*entrySpeed,spIdx:f.entry});
   let wet=0,dist=0,error=0,ticks=0;
   for(let i=0;i<20/dt;i++){
     const k=c.spIdx,s=tr.sp[k],speed=Math.hypot(c.vx,c.vy),here=path(k,lane);
     // Pure pursuit along the chosen lane, looking the same physical distance ahead for every truck.
     let aim=here,remaining=Math.max(26,Math.min(48,speed*.20))+(c.x-here.x)*s.tx+(c.y-here.y)*s.ty;
     for(let j=k+1;j<=k+8;j++){
       const next=path(j,lane),len=Math.hypot(next.x-aim.x,next.y-aim.y);
       if(len>=remaining){const u=Math.max(0,remaining)/len;aim={x:aim.x+(next.x-aim.x)*u,y:aim.y+(next.y-aim.y)*u};break}
       remaining-=len;aim=next;
     }
     const angle=sign(Math.atan2(aim.y-c.y,aim.x-c.x),c.ang);
     const mid=path(k+2,lane),far=path(k+4,lane);
     const bend=Math.abs(sign(Math.atan2(far.y-mid.y,far.x-mid.x),Math.atan2(mid.y-here.y,mid.x-here.x)));
     const radius=(Math.hypot(mid.x-here.x,mid.y-here.y)+Math.hypot(far.x-mid.x,far.y-mid.y))/(2*Math.max(.01,bend));
     c.inL=angle<-.045;c.inR=angle>.045;c.inBrk=speed>Math.max(110,radius*2.8)||(Math.abs(angle)>.63&&speed>140);c.inGas=!c.inBrk;
     const x=c.x,y=c.y,z=(x-exit.x)*exit.tx+(y-exit.y)*exit.ty;
     stepCarPhysics(c,tr,dt,i*dt*1000);
     dist+=Math.hypot(c.x-x,c.y-y);wet+=Number(c.waterDepth>.1)*dt;
     if(k>=f.split&&k<=f.merge){error+=Math.abs((x-here.x)*s.nx+(y-here.y)*s.ny);ticks++}
     const crossed=(c.x-exit.x)*exit.tx+(c.y-exit.y)*exit.ty;
     if(c.spIdx>=end-1&&z<0&&crossed>=0)
       return {s:+((i-z/(crossed-z))*dt).toFixed(3),m:Math.round(dist),wet:+wet.toFixed(2),laneError:+(error/ticks).toFixed(1)};
   }
   throw Error('Ford driver failed to reach the common exit: '+[vIdx,lane,c.spIdx]);
 }
 try{
   const laps=[];
   for(const hz of [30,60,120])for(const speed of [130,155,180])for(const [v,id] of ['raptor','arctic','dune','swamp','viper'].entries()){
     const inner=run(v,f.inner,speed,hz),outer=run(v,f.outer,speed,hz);
     if(inner.wet<.5||outer.wet!==0||inner.m>=outer.m||inner.laneError>15||outer.laneError>15||
        (id==='swamp'&&outer.s-inner.s<.07)||(id==='viper'&&inner.s-outer.s<.07))
       throw Error('Ford line advantage or route lost: '+JSON.stringify({id,speed,hz,inner,outer}));
     laps.push({id,speed,hz,inner:inner.s,outer:outer.s});
   }
   return laps;
 }finally{Object.assign(G,old)}
}"""

if __name__=='__main__':
    if '--novice' in sys.argv:
        LAP=LAP.replace('g.botLevel=10','g.botLevel=1').replace('tick<240*60','tick<640*60')
    exercise('--refresh-previews' in sys.argv)
