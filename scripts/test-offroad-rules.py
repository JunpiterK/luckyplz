"""Offroad rules and room integration. Default tests are local. --rooms uses isolated
test clients with live Rooms transport and a dedicated test directory namespace.
--live targets production and leaves the temporary test rooms on exit.
"""
import argparse, functools, json, runpy, threading, time, uuid
from http.server import ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright
base=runpy.run_path(str(Path(__file__).with_name('test-offroad-trucks.py')))
public=base['PUBLIC']
args=argparse.ArgumentParser()
args.add_argument('--rooms',action='store_true')
args.add_argument('--live',action='store_true')
args.add_argument('--hosting',action='store_true')
args.add_argument('--capacity',action='store_true')
args=args.parse_args()
server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(base['LocalFiles'],directory=str(public)))
threading.Thread(target=server.serve_forever,daemon=True).start()
origin='https://luckyplz.com' if args.live else 'http://127.0.0.1:'+str(server.server_port)
suffix=uuid.uuid4().hex[:9]
errors=[]
def visit(b,land=False,mode='solo'):
 ctx=b.new_context(viewport={'width':844 if land else 390,'height':390 if land else 844},is_mobile=True,has_touch=True,locale='ko-KR',reduced_motion='reduce')
 p=ctx.new_page();p.set_default_timeout(14000)
 if not args.live:
  src=base['GAME'].read_text('utf8').replace('window.__offroad = {','window.__offroad = {test:{driverVisibility,makeCar,placeGrid,stepAI,stepCarPhysics,resetRoundRules,checkLeases,raceClock,chooseItem,useGear,raceTick,grantPickup,syncBag,gearSave,impact,detonate,raceEffects,creditStop,drawItemFlight,drawTraps,drawTruck3D,art:ItemArt,get bursts(){return bursts},get traps(){return traps},dirs:()=>({adReady,adBusy,adAt,adKey,adRoom:!!adRoom,ad:adChan?.state,mode:K?.S()?.opts?.access,hostSig:adRoom?._hostPk===adRoom?._rpk?.sig,browseReady,browse:browseChan?.state,field:Object.values(browseChan?.presenceState()||{}).flat().map(x=>[Object.keys(x),x.card?.title]),hfield:Object.keys(adChan?.presenceState()||{}),msg:document.getElementById("roomMsg").textContent}),get shots(){return missiles},get gearStatus(){return [gearRev,gearSeen,targetSlot,targetKey,G.screen,G.mySlot,G.cars.map(c=>[c.slot,c.bag,c.hit.stun,c.shield,c.retired,c.useAt,c.bagUseRev])]},leases:()=>leases},')
  src=src.replace('test:{driverVisibility','test:{counterOpportunity,bagSlotIndices,itemInventoryRow,spawnCatchupGold,spawnPickup,restockPublicGold,catchupSite,rollPickupKind,'
    'queueGuestPickup,settleGuestPickups,pickupVisibleFor,isPersonalPickup,canCollectDrop,canReachPickup,drawPickup,airJetMist,airliftWash,'
    'render,gearPoint,bakeToView,checkPickups,useBotGear,applyNetPacket,stepRemoteInterp,impactPosition,playMissileAudio,drawMissileBlast,drawDistantImpact,drawPuddleSpray,emitPuddleDrops,cameraAngle,viewDepth,TRUCK_DRAW_SCALE,restoreGear,get pickupEffects(){return pickupEffects},get puddles(){return puddles},driverVisibility')
  src=src.replace("dirPublic='offroad-paddock-v1'","dirPublic='offroad-paddock-qa-"+suffix+"'")
  p.route('**/games/offroad/**',lambda route:route.fulfill(body=src,content_type='text/html; charset=utf-8'))
 p.on('pageerror',lambda e:errors.append(str(e)))
 p.goto(origin+'/games/offroad/?lang=ko',wait_until='domcontentloaded',timeout=65000)
 p.wait_for_function('!!window.__offroad')
 if mode:
  p.click('#chooseSolo' if mode=='solo' else '#chooseMulti')
  p.click('#guideDone')
 return ctx,p
def solo_opponents(b):
 ctx,p=visit(b)
 try:
  ctx.route('https://**/*',lambda route:route.abort())
  p.evaluate("localStorage.setItem('offroad.setup',JSON.stringify({count:1}))")
  p.reload(wait_until='domcontentloaded')
  assert p.locator('#chooseSolo').is_visible() and not p.locator('#btnSoloStart').is_visible()
  p.click('#chooseSolo')
  assert p.locator('#soloCount').input_value()=='1'
  for n in (1,11):
   p.fill('#soloCount',str(n));p.locator('#soloCount').press('Enter')
   p.click('#btnSoloStart')
   p.wait_for_function("__offroad.G.screen==='count'")
   assert p.evaluate("""n=>{const {G}=__offroad;return !G.online && G.cars.length===n+1 &&
     G.cars[0].isMe && G.cars.slice(1).every(c=>c.isBot&&!c.isRemote)}""",n)
   p.click('#raceOptions summary');p.click('#btnMenu')
  print('Solo starts with 1 or 11 computer rivals, including a saved one-car setup.',flush=True)
 finally:ctx.close()
def camera_rules(b):
 ctx,p=visit(b)
 try:
  view=p.locator('#menuView')
  assert view.input_value()=='auto'
  for old,mode in [('1','follow'),('0','whole')]:
   p.evaluate("v=>localStorage.setItem('lp_offroad_view3_follow',v)",old)
   p.reload(wait_until='domcontentloaded');p.click('#chooseSolo');assert view.input_value()==mode
  p.click('#openSettings');view.select_option('auto');p.click('.settings-done')
  p.reload(wait_until='domcontentloaded');p.click('#chooseSolo');assert view.input_value()=='auto'
  p.select_option('#soloRule','clean');p.click('#btnSoloStart')
  p.wait_for_function("__offroad.G.screen==='count'&&__offroad.CAM.mode==='whole'")
  p.wait_for_function("__offroad.G.screen==='race'&&__offroad.CAM.mode==='follow'")
  zoom=p.locator('#btnZoom')
  assert zoom.inner_text()=='++' and zoom.get_attribute('title')=='근접 추적'
  assert zoom.get_attribute('aria-label').endswith('→ 근접 추적')
  zoom.click();p.wait_for_function("__offroad.CAM.mode==='close'")
  assert zoom.inner_text()=='−' and not p.locator('#raceOptions').evaluate('d=>d.open')
  nitro=p.evaluate('__offroad.G.cars[0].nitro')
  zoom.press('Space');p.wait_for_function("__offroad.CAM.mode==='whole'")
  assert zoom.inner_text()=='+'
  zoom.press('Space');p.wait_for_function("__offroad.CAM.mode==='follow'")
  assert p.evaluate('__offroad.G.cars[0].nitro')==nitro
  p.click('#raceOptions summary');p.click('#btnMenu');assert view.input_value()=='auto'
  start_view=p.locator('#startView')
  start_view.select_option('close')
  p.reload(wait_until='domcontentloaded');p.click('#chooseSolo')
  assert p.evaluate("['startView','menuView','lobbyView','garageView'].every(id=>document.getElementById(id).value==='close')")
  p.select_option('#soloRule','items');p.click('#btnSoloStart')
  p.wait_for_function("__offroad.G.screen==='count'&&__offroad.CAM.mode==='close'")
  p.wait_for_function("__offroad.G.screen==='race'&&__offroad.CAM.mode==='close'")
  p.click('#raceOptions summary');p.click('#btnMenu')
  start_view.select_option('whole')
  p.select_option('#soloRule','items');p.click('#btnSoloStart')
  p.wait_for_function("__offroad.G.screen==='race'&&__offroad.CAM.mode==='whole'")
  for w,h in [(390,844),(844,390)]:
   p.set_viewport_size({'width':w,'height':h});p.wait_for_timeout(150)
   p.evaluate("""()=>{const {G:g,CAM:cam,test:t}=__offroad,me=g.cars[0],v=g.cars[1];
    g.cars=[me,v];g.roundView=null;const tr=g.track,cv=document.querySelector('#cv');
    const frame=()=>t.render(performance.now()),ok=(v,m)=>{if(!v)throw Error(m)};
    const arm=k=>{me.bag=[k];me.useAt=0;t.syncBag();document.querySelector('[data-slot="0"]').click();frame();};
    const pose=(c,i)=>Object.assign(c,{x:tr.sp[i].x,y:tr.sp[i].y,spIdx:i,ang:tr.sp[i].ang,z:0,vx:0,vy:0});
    const tap=()=>{const q=t.gearPoint(v,15),[x,y]=t.bakeToView(q[0],q[1]),r=cv.getBoundingClientRect(),rot=innerHeight>innerWidth;
      cv.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,clientX:rot?r.right-y:r.left+x,clientY:rot?r.top+x:r.top+y}));frame();};
    const zoom=document.querySelector('#btnZoom');
    const cycle=()=>{zoom.click();frame();};
    pose(me,100);pose(v,104);frame();const whole=cam.scale;
    const shown=(mode,scale)=>cam.mode===mode&&Math.abs(cam.scale-scale)<1e-8;
    arm('stun');ok(shown('whole',whole),'full-course player stays put');
    const emp=document.querySelector('[data-item="stun"]');
    ok(emp.title==='EMP탄'&&emp.getAttribute('aria-label').includes('EMP탄'),'accessible EMP slot in the attack row');tap();
    cycle();const follow=cam.scale;
    ok(cam.mode==='follow'&&zoom.dataset.view==='follow'&&follow>whole*1.6,'manual follow');
    cycle();const close=cam.scale;
    ok(cam.mode==='close'&&zoom.dataset.view==='close'&&close>follow*1.5,'manual close framing');
    for(const k of ['flip','stun']){
      arm(k);ok(shown('whole',whole),'aim overview '+k+' '+[cam.mode,cam.scale,whole]);
      document.querySelector('[data-slot="0"]').click();frame();ok(shown('close',close),'cancel restores close view');
      arm(k);tap();ok(cam.mode==='close'&&!me.bag.length,'fire restores close view');
    }
    arm('oil');ok(cam.mode==='close'&&!me.bag.length,'trap stays in close view');
    // Find two real positions on this course at cannon range, one tappable and one hidden.
    let visible,hidden;
    for(let i=0;i<tr.N&&(!visible||!hidden);i+=8){
      pose(me,i);frame();
      for(let j=0;j<tr.N;j+=4){
        pose(v,j);const d=Math.hypot(me.x-v.x,me.y-v.y);if(d<35||d>319)continue;
        const q=t.gearPoint(v,15),[x,y]=t.bakeToView(q[0],q[1]),r=cv.getBoundingClientRect(),rot=innerHeight>innerWidth;
        const hit=document.elementFromPoint(rot?r.right-y:r.left+x,rot?r.top+x:r.top+y);
        if(x<0||y<0||x>cam.w||y>cam.h)hidden=[i,j];
        else if(x>20&&y>20&&x<cam.w-20&&y<cam.h-20&&hit===cv)visible=[i,j];
      }
    }
    ok(visible&&hidden,'on-course, in-range camera fixtures');
    pose(me,visible[0]);pose(v,visible[1]);frame();arm('spin');ok(cam.mode==='close','visible water target');
    pose(me,hidden[0]);pose(v,hidden[1]);frame();ok(cam.mode==='whole','moving rival goes out of view');
    pose(me,visible[0]);pose(v,visible[1]);frame();ok(cam.mode==='whole','aiming stays steady');
    tap();ok(cam.mode==='close'&&!me.bag.length&&t.shots.at(-1)?.k==='spin'&&t.shots.at(-1)?.dst===v.slot,'water cannon fires at the tapped rival and restores close view');
    pose(me,hidden[0]);pose(v,hidden[1]);frame();arm('spin');ok(cam.mode==='whole','hidden target on selection');
    document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));frame();ok(cam.mode==='close','Escape restores close view');
    v.x=me.x+500;frame();arm('spin');ok(cam.mode==='close','out-of-range rivals do not change view');
    document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));frame();
    cycle();ok(shown('whole',whole)&&zoom.dataset.view==='whole','close returns to full course');
   }""")
  print('Three zoom levels, saved close view, keyboard controls and aiming passed in portrait and landscape.',flush=True)
  print('EMP discharge',p.evaluate("""()=>{const {G:g,proj,test:t}=__offroad,tr=g.track,s=tr.sp[0];
    const burst={x:s.x,y:s.y,sp:0,r:110,at:800,struck:[]},h=tr.surfaceH(s.x,s.y,0),p=proj(s.x,s.y,h+1.5);
    const canvas=document.createElement('canvas');canvas.width=canvas.height=400;const ctx=canvas.getContext('2d');
    const aboveTruck=200+proj(s.x,s.y,h+46)[1]-p[1];
    const upperRim=Math.min(...Array.from({length:48},(_,i)=>{
      const a=i*Math.PI/24,x=s.x+burst.r*Math.cos(a),y=s.y+burst.r*Math.sin(a);
      return 200+proj(x,y,tr.surfaceH(x,y,0)+1.5)[1]-p[1];
    }));
    function pixels(age,still,dome=false){
      ctx.clearRect(0,0,400,400);ctx.save();ctx.translate(200-p[0],200-p[1]);
      t.art[dome?'empBurst':'empFloor'](ctx,tr,burst,age,still);ctx.restore();
      const data=ctx.getImageData(0,0,400,400).data;let lit=0,violet=0,core=0,elevated=0,airCore=0;
      for(let i=0;i<data.length;i+=4){
        if(data[i+3]<50)continue;lit++;
        if(data[i+2]>data[i+1]+35 && data[i]>65)violet++;
        const y=Math.floor(i/1600);
        if(data[i]>200&&data[i+1]>145&&data[i+2]>225){core++;if(y<aboveTruck)airCore++;}
        if(y<upperRim-6)elevated++;
      }
      return [lit,violet,core,elevated,airCore];
    }
    const beforeGround=pixels(.12,false),formingFloor=pixels(.33,false),fullFloor=pixels(.60,false);
    const quietFloor=pixels(.60,true),expiredFloor=pixels(1.26,false);
    if(beforeGround[0]||formingFloor[0]<=0||fullFloor[0]<=formingFloor[0]||fullFloor[1]<1000||quietFloor[1]<800||expiredFloor[0]){
      throw Error('EMP ground timing '+JSON.stringify([beforeGround,formingFloor,fullFloor,quietFloor,expiredFloor]));
    }
    const air=pixels(.10,false,true),dome=pixels(.60,false,true),quietDome=pixels(.60,true,true),expiredDome=pixels(1.26,false,true);
    if(air[4]<30||dome[3]<150||quietDome[3]<100||expiredDome[0])throw Error('EMP plasma volume '+JSON.stringify([air,dome,quietDome,expiredDome]));
    return {beforeGround,formingFloor,fullFloor,air,dome,quietDome,expiredDome};
  }"""),flush=True)
  for motion in ['reduce','no-preference']:
   p.emulate_media(reduced_motion=motion)
   result=p.evaluate("""()=>{const {G:g,proj,CAM:cam,test:t}=__offroad,tr=g.track,s=tr.sp[0];
     const b={x:s.x,y:s.y,sp:0,at:800},q=proj(s.x,s.y,tr.surfaceH(s.x,s.y,0)+1);
     const cv=document.createElement('canvas');cv.width=cv.height=200;const c=cv.getContext('2d');
     const scale=cam.scale;cam.scale=.44;
     function frame(age){
       c.clearRect(0,0,200,200);c.save();c.translate(100,100);c.scale(cam.scale,cam.scale);c.translate(-q[0],-q[1]);
       t.drawMissileBlast(c,tr,b,age);c.restore();const data=c.getImageData(0,0,200,200).data;
       let fire=0,whiteHot=0,smoke=0;
       for(let i=0;i<data.length;i+=4){
         const r=data[i],g=data[i+1],b=data[i+2];if(data[i+3]<25)continue;
         if(r>200&&r-b>75)fire++;
         if(r>234&&g>221&&b>137&&r-b>30)whiteHot++;
         if(b>=r&&r<195)smoke++;
       }
       return [fire,whiteHot,smoke];
     }
     try{return [.16,.48,.85,1.13].map(frame);}finally{cam.scale=scale;}
   }""")
   peak,decay,smoke,end=result
   assert peak[0]>340 and peak[1]>28 and decay[0]>180 and smoke[2]>70 and end==[0,0,0],(motion,result)
   print('Missile fireball, hot core and smoke at phone overview scale',motion,result,flush=True)
  p.evaluate("""()=>{const {G:g,proj,CAM:cam,test:t}=__offroad,tr=g.track,me=g.cars[0],s=tr.sp[0],now=t.raceClock();
    const old={...cam},oldBursts=t.bursts.splice(0),q=proj(s.x,s.y,tr.surfaceH(s.x,s.y,0)+12);
    const cv=document.createElement('canvas');cv.width=400;cv.height=240;const ctx=cv.getContext('2d');
    function marker(offset,owner,elapsed){
      cam.cx=q[0]-offset;
      t.bursts.splice(0,t.bursts.length,{k:'flip',src:owner,at:now-elapsed,x:s.x,y:s.y,sp:0});
      ctx.clearRect(0,0,400,240);t.drawDistantImpact(ctx,me,tr,now);
      const data=ctx.getImageData(0,0,400,240).data;let left=0,right=0;
      for(let j=3;j<data.length;j+=4){if(data[j]>30){if(((j>>2)%400)<200)left++;else right++;}}
      return [left,right];
    }
    try{
      Object.assign(cam,{w:400,h:240,ox:200,oy:120,cy:q[1],scale:1});
      const left=marker(-500,me.slot,120),right=marker(500,me.slot,120);
      if(left[0]<350||left[1]||right[0]||right[1]<350)throw Error('wrong impact direction');
      if([...marker(5,me.slot,120),...marker(500,me.slot,800),...marker(500,me.slot+1,120)].some(Boolean))throw Error('unexpected impact marker');
    }finally{Object.assign(cam,old);t.bursts.splice(0,t.bursts.length,...oldBursts);}
  }""")
 finally:ctx.close()

def support_items(p):
 p.evaluate("""()=>{
   const {G:g,test:t}=__offroad,original={cars:g.cars,pickups:g.pickups,track:g.track};
   const road={...g.track,sampleH:()=>0,surfaceH:()=>0,biome:'dirt',waterPools:[],muds:[],sandZones:[],gravelZones:[],iceZones:[],washboards:[]};
   const car=t.makeCar(0,{isMe:true}),s=road.sp[32],check=(v,m)=>{if(!v)throw Error(m);};
   const drop=(id,kind,distance)=>({id,kind,alive:true,k:32,x:s.x+s.tx*distance,y:s.y+s.ty*distance});
   const tap=()=>{t.syncBag();document.querySelector('#itemRack [data-slot="4"]').click();};
   try{
     g.track=road;g.cars=[car];Object.assign(car,{x:s.x,y:s.y,spIdx:32,ang:s.ang});
     g.pickups=[drop(901,'medkit',65),drop(902,'cage',80),drop(903,'ground',120)];
     const pulls=()=>t.pickupEffects.filter(e=>e.slot===car.slot&&e.magnetic&&e.x===g.pickups[0].x).length;
     car.bag=['magnet','oil','seal','rally','tread'];tap();t.checkPickups();t.checkPickups();
     check(car.bag.join()==='oil,seal,rally,tread,medkit'&&!g.pickups[0].alive&&g.pickups[1].alive,'magnet collects once into the one free support slot');
     check(pulls()===1,'one pull animation starts at the collected magnetic crate');
     car.bag=[];car.z=25;t.checkPickups();check(g.pickups[1].alive,'airborne magnet leaves the pickup');
     car.z=0;t.checkPickups();check(car.bag.join()==='cage'&&g.pickups[2].alive,'ground range reaches the other lane');
     car.hit.magnetAt-=4100;g.pickups=[drop(904,'medkit',65)];t.checkPickups();
     check(g.pickups[0].alive,'distant pickup stays after magnet expires');
     g.pickups=[];car.bag=['jumpjack','jumpjack'];car.useAt=0;tap();
     const now=t.raceClock(),tick=frame=>t.stepCarPhysics(car,road,1/60,now+frame*1000/60);
     for(let i=1;i<=14;i++)tick(i);
     check(car.z>16&&car.bag.join()==='jumpjack','spring jack clears road traps');
     car.useAt=0;tap();check(car.bag.length===1,'airborne tap keeps second jack');
     const trap={id:99001,k:'spike',owner:'other',x:car.x,y:car.y,sp:car.spIdx,ang:car.ang,arm:0,end:now+9000,victims:[]};
     t.traps.push(trap);t.raceTick(.016);check(!trap.victims.length&&!car.hit.spike,'airborne car cleared the armed spike');
     for(let i=15;i<=65;i++)tick(i);
     check(car.z===0&&car.vz===0,'spring jump lands using car physics');
     trap.x=car.x;trap.y=car.y;t.raceTick(.016);check(car.hit.spike>now,'ground contact can hit the same spike after landing');
   }finally{
     const i=t.traps.findIndex(v=>v.id===99001);if(i>=0)t.traps.splice(i,1);
     Object.assign(g,original);t.syncBag();
   }
 }""")
 print('Pickup magnet range, capacity, expiration and spring-jack takeoff, trap clearance and landing passed.',flush=True)

def check_airlift_jets(p):
 frames="""()=>{const {G,CAM:cam,proj,test:t}=__offroad;
   const road={...G.track,surfaceH:()=>0,waterPools:[]},ctx=document.querySelector('#cv').getContext('2d');
   const width=280,height=225,cx=width/2,groundY=154,old={scale:cam.scale,mode:cam.mode};
   function truckFrame(c,scale,hoverAge,surface){
     const now=t.raceClock(),[x,y]=proj(c.x,c.y,0);
     c.hit=hoverAge==null?{}:{airliftAt:now-hoverAge};
     ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.globalAlpha=1;ctx.fillStyle='#000';ctx.fillRect(0,0,width,height);
     ctx.translate(cx-scale*x,groundY-scale*y);ctx.scale(scale,scale);
     t.drawTruck3D(c,surface,1.4);ctx.restore();
     return ctx.getImageData(0,0,width,height).data;
   }
   function probe({scale=.42,angle=0,speed=70,remote=false,age=1000,bank=0}={}){
     cam.scale=scale;cam.mode=scale<.6?'whole':'close';
     const c=Object.assign(t.makeCar(0,{isMe:!remote,isRemote:remote,vIdx:0}),
       {x:810,y:540,z:29,spIdx:0,ang:angle,vx:speed*Math.cos(angle),vy:speed*Math.sin(angle)});
     const surface=bank?{...road,surfaceH:x=>(x-c.x)*bank}:road;
     const plain=truckFrame(c,scale,null,surface),hover=truckFrame(c,scale,age,surface);
     const bodyY=groundY+(proj(c.x,c.y,c.z)[1]-proj(c.x,c.y,0)[1])*scale;
     let pixels=0,left=0,right=0,below=0,spread=0,pattern=0,groundX=0,groundPixels=0,leftBottom=0,rightBottom=0;
     for(let i=0;i<plain.length;i+=4){
       // Compare the light added by the jet against the same truck without thrust.
       const delta=hover[i]-plain[i]+hover[i+1]-plain[i+1]+hover[i+2]-plain[i+2];
       if(delta<36)continue;
       const x=(i/4)%width,y=Math.floor(i/4/width);
       pixels++;pattern=(Math.imul(pattern,31)+i+delta)>>>0;
       if(y>bodyY+2*scale)below++;
       if(x<cx-5*scale)leftBottom=Math.max(leftBottom,y);
       if(x>cx+5*scale)rightBottom=Math.max(rightBottom,y);
       if(Math.abs(y-groundY)<=8*scale+1){
         if(x<cx-2)left++;
         if(x>cx+2)right++;
         spread=Math.max(spread,Math.abs(x-cx));
         groundX+=x-cx;groundPixels++;
       }
     }
     return {pixels,left,right,below,spread,pattern,groundX:groundX/(groundPixels||1),leftBottom,rightBottom};
   }
   try{
     return {whole:probe(),close:probe({scale:1.1}),rival:probe({remote:true}),
       turned:probe({angle:Math.PI/2}),later:probe({age:1240}),expired:probe({age:5000}),
       forward:probe({scale:1.1,speed:240}),reverse:probe({scale:1.1,speed:-240}),banked:probe({scale:1.1,bank:.5})};
   }finally{Object.assign(cam,old);}
 }"""
 for motion in ('no-preference','reduce'):
  p.emulate_media(reduced_motion=motion)
  report=p.evaluate(frames)
  whole,near,rival,turned=(report[k] for k in ('whole','close','rival','turned'))
  for frame in (whole,near,rival,turned):
   assert frame['pixels']>50 and frame['below']>frame['pixels']*.6,report
   assert min(frame['left'],frame['right'])>4 and frame['spread']>8,report
  assert whole['pixels']>=185 and whole['spread']>=15,report
  assert near['pixels']>whole['pixels']*2 and near['spread']>whole['spread'],report
  assert whole['pattern']!=turned['pattern'] and report['expired']['pixels']==0,report
  assert (whole['pattern']!=report['later']['pattern'])==(motion=='no-preference'),report
  assert report['reverse']['groundX']-report['forward']['groundX']>3,report
  banked=report['banked']
  assert banked['leftBottom']>near['leftBottom']+2 and banked['rightBottom']<near['rightBottom']-2,report
  print('Air hover jets',motion,'overview, close and remote pixels',
        whole['pixels'],near['pixels'],rival['pixels'],'ground spread',whole['spread'],
        'wake displacement',round(report['forward']['groundX'],1),round(report['reverse']['groundX'],1),flush=True)
 restored=p.evaluate("""async()=>{
   const {airJetMist,airliftWash}=__offroad.test,tiles=[airJetMist,...Object.values(airliftWash)];
   const read=tile=>tile.getContext('2d').getImageData(0,0,tile.width,tile.height).data;
   const visible=pixels=>pixels.some((value,i)=>i%4===3&&value>0);
   const original=tiles.map(read);
   if(!original.every(visible))throw Error('Missing air jet or ground wash texture');
   for(const tile of tiles)tile.width=tile.width;
   if(tiles.map(read).some(visible))throw Error('The texture test did not clear its canvases');
   window.dispatchEvent(new Event('pageshow'));
   await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
   for(const [index,tile] of tiles.entries()){
     const before=original[index],after=read(tile);
     let alphaDelta=0,colorDelta=0;
     for(let i=0;i<before.length;i+=4){
       const alphaBefore=before[i+3],alphaAfter=after[i+3];
       alphaDelta=Math.max(alphaDelta,Math.abs(alphaBefore-alphaAfter));
       // Canvas promotion can round RGB differently. Compare the visible premultiplied color.
       for(let ch=0;ch<3;ch++)colorDelta=Math.max(colorDelta,Math.abs(before[i+ch]*alphaBefore-after[i+ch]*alphaAfter)/255);
     }
     if(alphaDelta>1||colorDelta>3)throw Error('Foreground changed airlift texture '+index+': '+[alphaDelta,colorDelta]);
   }
   return tiles.length;
 }""")
 print('Air hover textures restored after foreground return:',restored,flush=True)


def airlift_item(b):
 ctx,p=visit(b)
 try:
  p.select_option('#soloRule','items');p.click('#btnSoloStart')
  p.wait_for_function("__offroad.G.screen==='race'")
  result=p.evaluate("""()=>{
    const {G:g,test:t}=__offroad,check=(ok,msg)=>{if(!ok)throw Error(msg);};
    const line=Array.from({length:g.track.N},(_,i)=>({x:i*20,y:0,ang:0,tx:1,ty:0,nx:0,ny:1}));
    const s=line[20],road={...g.track,sp:line,nearbyRails:null,junction:null,sampleH:()=>0,surfaceH:()=>0,
      muds:[],iceZones:[],sandZones:[],gravelZones:[],washboards:[],waterPools:[{...s,rx:1e4,ry:1e4,maxDepth:1.2}]};
    const car=t.makeCar(0,{vIdx:4});Object.assign(car,{x:s.x,y:s.y,ang:s.ang,spIdx:20});
    g.track=road;g.cars=[car];g.pickups=[];t.traps.length=0;
    const start=Math.ceil(performance.now());let elapsed=0;
    // Advance the same pause-aware clock used by item activation, physics and contact tests.
    Object.defineProperty(performance,'now',{configurable:true,value:()=>start+elapsed});
    const tick=(ms,dt=.02)=>{elapsed=ms;t.stepCarPhysics(car,road,dt,t.raceClock());t.raceTick(dt);};
    const tap=i=>{t.syncBag();document.querySelector('#itemRack [data-slot="'+i+'"]').click();};
    try{
      tick(0);const flood=car.flood;
      check(car.inWater&&flood>0,'fixture starts standing in deep water');
      car.bag=['airlift','airlift','jumpjack','medkit'];tap(4);
      check(car.bag.join()==='airlift,jumpjack,medkit','rack consumes one hover unit');
      const traps=['spike','oil'].map((k,i)=>({id:9810+i,k,owner:'other',x:car.x,y:car.y,sp:20,ang:0,
        arm:0,end:t.raceClock()+10000,victims:[]}));
      t.traps.push(...traps);t.raceTick(.001);
      check(traps.every(v=>!v.victims.length),'protected at ignition before the first physics frame');
      for(let ms=20;ms<=1000;ms+=20)tick(ms);
      check(car.z>16&&!car.inWater&&car.flood<=flood&&!car.repair,'hover holds stationary car above the ford');
      tap(4);tap(5);
      check(car.bag.join()==='airlift,jumpjack,medkit','second hover and spring jack stay in the rack');
      const dry={...car,hit:{...car.hit}},dryRoad={...road,waterPools:[]};
      car.inGas=dry.inGas=true;
      for(let ms=1020;ms<=2000;ms+=20){
        car.inR=dry.inR=ms<=1120;tick(ms);t.stepCarPhysics(dry,dryRoad,.02,t.raceClock());
      }
      const distance=Math.hypot(car.x-s.x,car.y-s.y);
      check(car.ang>.08&&distance>55&&car.z>16&&!car.inWater&&car.flood<=flood&&!car.repair,'steers and drives across deep water');
      check(Math.hypot(car.x-dry.x,car.y-dry.y)<1,'hovering over water has the same handling and drag as hovering over dry ground');
      car.inGas=false;car.vx=car.vy=0;
      for(const trap of traps){trap.x=car.x;trap.y=car.y;}
      // A long frame near the end cannot shorten or extend protection.
      tick(4999);
      check(!car.inWater&&!car.repair&&traps.every(v=>!v.victims.length),'still clears oil, spikes and water at 4999 ms');
      tick(5000,.001);
      check(car.z===0&&car.inWater&&car.flood>0&&car.hit.spike>t.raceClock()&&car.hit.oil>t.raceClock(),'ground and water contacts resume after five seconds');
      tap(4);
      check(car.bag.join()==='jumpjack,medkit','fresh hover is available after landing');
      tick(5500);check(car.z>16,'second hover takes off');
      check(t.impact(car,'stun',t.raceClock()),'EMP can reach a hovering car');
      tap(5);tick(5520);
      check(car.z===0&&car.inWater&&car.bag.join()==='jumpjack','emergency repair recovers from EMP without restarting the jets');
      const remote=Object.assign(t.makeCar(1,{id:'remote-hover',isRemote:true}),{x:s.x,y:s.y,spIdx:20,bag:['airlift','airlift']});
      g.cars.push(remote);
      const pose=(seq,z,flags=0)=>t.applyNetPacket([1,seq,s.x*10,s.y*10,0,0,0,z*10,0,flags,1,0,6,20,0,0,1,0],
        performance.now(),'remote-hover');
      pose(1,14);
      check(!t.useGear(remote,0,'airlift',-1),'host still refuses an airborne support request');
      remote.z=14;pose(2,0);
      check(t.useGear(remote,0,'airlift',-1)&&remote.hit.airliftAt===t.raceClock()&&remote.bag.length===1,
        'a fresh grounded packet enables a guest hover even while its render pose is elevated');
      elapsed+=5000;pose(3,22,64);
      check(t.useGear(remote,0,'airlift',-1)&&!remote.bag.length,'previous hover traffic does not block a second use after the deadline');
      return {distance:Math.round(distance),durationMs:5000};
    }finally{delete performance.now;}
  }""")
  print('Air hover across a flooded straight and both armed ground traps:',result,flush=True)
  check_airlift_jets(p)
 finally:ctx.close()

def shield_prompts(p):
 p.evaluate("""()=>{const {G,test:t}=__offroad,original=G.cars,priorShots=t.shots.splice(0);
   const me=t.makeCar(0,{isMe:true}),rival=t.makeCar(1,{}),line=G.track.sp[30],now=t.raceClock();
   const ok=(v,m)=>{if(!v)throw Error(m)},ready=()=>{t.syncBag();return [...document.querySelectorAll('#itemRack .counter-ready')].map(b=>b.dataset.item).join()};
   const shields=['cage','ground','baffle','seal','tread'];
   const reset=k=>{
     Object.assign(me,{bag:[k,...shields.filter(shield=>shield!==k).slice(0,3)],hit:{},shield:{},useAt:0,guardUntil:0});
     Object.assign(rival,{hit:{},shield:{},useAt:0,guardUntil:0});
     t.shots.length=0;t.syncBag();
   };
   try{
     G.cars=[me,rival];
     for(const car of G.cars)Object.assign(car,{x:line.x,y:line.y,ang:line.ang,spIdx:30,z:0,vx:0,vy:0});
     for(const [attack,shield,channel,flight] of [['flip','cage','roll',620],['stun','ground','pulse',620],['spin','baffle','water',260]]){
       reset(shield);rival.bag=[attack];
       ok(!ready()&&t.useGear(rival,0,attack,0),'launch against player: '+attack);
       const shot=t.shots.at(-1);
       ok(shot.end-shot.at===flight&&ready()===shield,'only matching shield highlighted during flight: '+attack);
       ok(!t.counterOpportunity(me,shield,shot.end),'highlight ends at impact deadline');
       shot.dst=1;ok(!ready(),'another vehicle is the target');shot.dst=0;
       const button=document.querySelector('#itemRack [data-item="'+shield+'"]');
       t.syncBag();ok(button.getAttribute('aria-label').includes('지금 대응 가능'),'accessible counter prompt');button.click();
       ok(!me.bag.includes(shield)&&me.shield[channel]>now&&!ready(),'highlighted button arms one matching shield');
       t.detonate(shot,shot.end);
       ok(!me.hit[attack]&&!me.shield[channel],'shield absorbed the shot once');
     }
     for(const [effect,shield,channel] of [['spin','baffle','water'],['oil','tread','grip'],['spike','seal','tread']]){
       reset(shield);ok(t.impact(me,effect,t.raceClock())&&ready()===shield,'active effect highlights its recovery item');
       document.querySelector('#itemRack .counter-ready').click();
       ok(!me.hit[effect]&&!me.shield[channel]&&!ready(),'matching shield clears '+effect+' without granting another block');
     }
   }finally{G.cars=original;t.shots.splice(0,t.shots.length,...priorShots);t.syncBag();}
 }""")

def check_puddle_spray(p):
 frames="""()=>{const {G:g,CAM:cam,proj,test:t}=__offroad,road={...g.track,surfaceH:()=>0};
   const x=810,y=540,sp=27,now=t.raceClock(),width=300,height=220;
   const pool={x,y,sp,ang:Math.PI/2,ca:0,sa:1,rx:33,ry:20,at:now-1000,end:now+5000};
   const ctx=document.querySelector('#cv').getContext('2d'),old=t.puddles.splice(0),scale=cam.scale,parts=g.parts;
   const car=({speed=215,offset=0,z=0,hover=false,remote=false}={})=>
     Object.assign(t.makeCar(0,{vIdx:0,isMe:!remote,isRemote:remote}),
       {x:x+offset,y,spIdx:sp,ang:Math.PI/2,vx:0,vy:speed,z,hit:hover?{airliftAt:now}:{}});
   const paint=(c,draw,localSpace=false)=>{
     const [cx,cy]=localSpace?[0,0]:proj(c.x,c.y,0);
     ctx.save();ctx.setTransform(1,0,0,1,0,0);
     ctx.globalAlpha=1;ctx.fillStyle='#000';ctx.fillRect(0,0,width,height);
     ctx.translate(width/2-cx,height/2-cy);
     draw();
     ctx.restore();
     return ctx.getImageData(0,0,width,height).data;
   };
   const coverage=(pixels,baseline)=>{
     let left=0,right=0,reach=0,lit=0,pattern=0;
     for(let i=0;i<pixels.length;i+=4){
       if(pixels[i]+pixels[i+1]+pixels[i+2]<24)continue;
       if(baseline&&baseline[i]+baseline[i+1]+baseline[i+2]>=24)continue;
       const horizontal=(i/4)%width-width/2;
       lit++;
       if(horizontal<-4)left++;
       if(horizontal>4)right++;
       reach=Math.max(reach,Math.abs(horizontal));
       pattern=(Math.imul(pattern,31)+i+pixels[i+2])>>>0;
     }
     return {left,right,reach,lit,pattern};
   };
   const frame=(options={})=>{
     const c=car(options),time=options.expired?pool.end:now;
     const angle=t.cameraAngle(c.ang,t.viewDepth(c.x,c.y)),spriteScale=proj(c.x,c.y,0)[2]*t.TRUCK_DRAW_SCALE;
     const pixels=paint(c,()=>t.drawPuddleSpray(c,1.4+(options.phase||0),time,angle,spriteScale),true);
     t.emitPuddleDrops(c,time);t.emitPuddleDrops(c,time);
     const drops=g.parts.splice(0);
     const outward=drops.every(d=>d.kind==='spray'&&d.vz>0&&d.vx*(d.x-c.x)>0);
     return {...coverage(pixels),drops:drops.length,outward};
   };
   try{
     g.parts=[];cam.scale=1;t.puddles.push(pool);
     const frames={slow:frame({speed:65}),fast:frame(),later:frame({phase:.23}),
       oneLeft:frame({offset:22}),oneRight:frame({offset:-22}),remote:frame({remote:true}),
       dry:frame({offset:90}),stopped:frame({speed:0}),airborne:frame({z:18}),
       hovering:frame({hover:true}),expired:frame({expired:true})};
     const c=Object.assign(car({remote:true}),{pitch:.2,roll:.15}),drawTruck=()=>t.drawTruck3D(c,road,1.4);
     const wetTruck=paint(c,drawTruck);
     t.puddles.pop();
     const dryTruck=paint(c,drawTruck);
     return {frames,truck:coverage(wetTruck,dryTruck)};
   }finally{g.parts=parts;cam.scale=scale;t.puddles.splice(0,t.puddles.length,...old);}
 }"""
 for motion in ('no-preference','reduce'):
  p.emulate_media(reduced_motion=motion)
  sample=p.evaluate(frames)
  result,truck=sample['frames'],sample['truck']
  assert min(truck['left'],truck['right'])>0,sample
  slow,fast,remote=(result[key] for key in ('slow','fast','remote'))
  assert min(fast['left'],fast['right'],remote['left'],remote['right'])>0,result
  assert slow['lit']>0,result
  animated=fast['pattern']!=result['later']['pattern']
  if motion=='no-preference':
   assert animated and fast['lit']>slow['lit'] and fast['reach']>slow['reach'],result
   assert all(frame['outward'] for frame in result.values()),result
   assert [result[key]['drops'] for key in ('slow','fast','remote','oneLeft','oneRight')]==[4,4,4,2,2],result
   normal_reach=fast['reach']
  else:
   assert not animated and fast['reach']<normal_reach and not any(frame['drops'] for frame in result.values()),result
  left,right=result['oneLeft'],result['oneRight']
  assert left['left']>0 and left['right']==0 and right['left']==0 and right['right']>0,result
  assert all(not result[key]['lit'] and not result[key]['drops'] for key in ('dry','stopped','airborne','hovering','expired')),result
  print('Puddle spray',motion,'slow and fast width',slow['reach'],fast['reach'],
        'fast pixels and drops',fast['lit'],fast['drops'],'truck left and right',truck['left'],truck['right'],flush=True)


def gold_pickups(p):
  p.evaluate("""()=>{
    const {G:g,test:t}=__offroad;
    const ok=(value,message)=>{if(!value)throw Error(message)};
    const kinds=[['flip','goldFlip'],['stun','goldStun']];
    for(const [base,gold] of kinds){
      ok(t.rollPickupKind([base],[],()=>.44999)===gold,'gold just below 45%');
      ok(t.rollPickupKind([base],[],()=>.45)===base,'ordinary from 45% onward');
      for(const [,occupied] of kinds){
        ok(t.rollPickupKind([base],[{kind:occupied},{kind:gold,catchupSlot:0}],()=>0)===gold,'second public box independent of private supply');
        ok(t.rollPickupKind([base],[{kind:occupied},{kind:gold}],()=>0)===base,'two public gold boxes maximum');
      }
    }
    ok(t.rollPickupKind(['spin'],[],()=>0)==='spin','other supplies retain their normal variant');
    const cars=g.cars,drops=g.pickups,shotCount=t.shots.length;
    try{
      const [me,second,first]=g.cars=[0,1,2].map(slot=>t.makeCar(slot,{id:'gold-'+slot,isMe:slot===0}));
      g.cars.forEach((c,i)=>Object.assign(c,{x:250+450*i,y:460,rank:1,progress:.3+i*.1,team:null}));
      const full=['oil','seal','spin','cage','stun','rally','spike','airlift'];
      me.bag=full.slice();me.useAt=t.raceClock()+2000;
      let id=5100;
      const collect=(kind)=>{
        const drop={id:id++,kind,x:me.x,y:me.y,k:me.spIdx,alive:true};g.pickups=[drop];
        t.checkPickups();t.checkPickups();return drop;
      };
      const shot=(gold,k,expected)=>{
        const n=t.shots.length,drop=collect(gold),m=t.shots.at(-1);
        ok(!drop.alive&&t.shots.length===n+1&&m.gold&&m.k===k&&m.src===0&&m.dst===expected.slot,'shoot actual leader once at any distance');
        ok(m.tx===expected.x&&m.ty===expected.y&&m.end-m.at===620,'normal flight and dodge window');
        const receipt=t.pickupEffects.at(-1);
        ok(receipt.kind===gold&&receipt.targetSlot===expected.slot&&receipt.rack===-1,'instant pickup receipt');
        ok(me.bag.join()===full.join(),'all eight items remain after the automatic shot');
      };
      shot('goldFlip','flip',first);
      me.progress=.9;shot('goldStun','stun',first);
      first.team=me.team='red';second.team='blue';shot('goldFlip','flip',second);
      const n=t.shots.length;second.finished=true;
      ok(collect('goldStun').alive&&t.shots.length===n,'no active opponent keeps box on the track');
      second.finished=false;second.retired=true;first.team='blue';shot('goldStun','stun',first);
      ok(collect('flip').alive&&t.shots.length===n+1,'ordinary missile still requires an empty inventory slot');
    }finally{t.shots.splice(shotCount);g.cars=cars;g.pickups=drops;t.syncBag();}
  }""")
  print('Gold boxes: spawn odds and cap, full inventory, leader and second place, teams, finish and exactly-once collection.',flush=True)


def catchup_supply(p):
  p.evaluate("""()=>{const {G:g,test:t}=__offroad,tr=g.track;
    const saved={cars:g.cars,pickups:g.pickups,supply:g.supply,nextPickupId:g.nextPickupId,rule:g.rule};
    const ok=(v,msg)=>{if(!v)throw Error(msg)};
    const car=(slot,f)=>{
      const c=t.makeCar(slot,{id:'catchup-'+slot}),k=Math.floor(f*tr.N);
      return Object.assign(c,{x:tr.sp[k].x,y:tr.sp[k].y,spIdx:k,cp:Math.floor(f*8),lap:1,progress:f});
    };
    try{
      const [fast,second,third]=g.cars=[car(0,.52),car(1,.46),car(2,.42)];
      const now=t.raceClock();
      g.supply={publicAt:now,lastSlot:null,catchupAt:null};g.pickups=[];
      const site={id:10,gate:0,kind:'spin',x:fast.x,y:fast.y,k:fast.spIdx,alive:true},stock=[site];
      ok(!t.restockPublicGold(stock,now+6001,()=>0),'a station under a driver stays stable');
      site.x+=2000;
      ok(!t.restockPublicGold(stock,now+5999,()=>0),'restock has a cooldown');
      ok(t.restockPublicGold(stock,now+6001,()=>0)&&stock[0].kind==='goldFlip'&&stock[0].id!==site.id,'public gold returns on an existing station');
      g.pickups=stock;
      const shots=t.shots.length;
      ok(t.grantPickup(fast,stock[0])&&stock[0].kind==='spin','gold collection restores original water cannon for other drivers');
      t.shots.splice(shots);g.pickups=[];
      ok(!t.spawnCatchupGold(g.pickups,now),'no private bonus for a close pack');
      fast.progress=.57;
      ok(t.spawnCatchupGold(g.pickups,now),'clear leader triggers a private prize');
      const first=g.pickups[0],ahead=(first.k-second.spIdx+tr.N)%tr.N;
      ok(first.catchupSlot===1&&ahead>0&&ahead<tr.N/6&&first.catchupUntil>now,'first prize on runner-up route');
      ok(!t.grantPickup(fast,first)&&!t.grantPickup(third,first),'other racers cannot steal prize');
      ok(!t.spawnCatchupGold(g.pickups,now+9500),'only one live private prize');
      ok(!t.grantPickup(second,{...first,catchupUntil:now-1}),'expired claim cannot fire');
      second.progress=.58;
      ok(!t.grantPickup(second,first),'new leader cannot turn a private prize on second place');
      second.progress=.46;g.pickups=[];
      ok(!t.spawnCatchupGold(g.pickups,now+8999),'ordinary runaway interval');
      ok(t.spawnCatchupGold(g.pickups,now+9000)&&g.pickups[0].catchupSlot===2,'next chaser gets the next prize');
      g.pickups=[];fast.progress=.8;fast.team=second.team='red';third.team='blue';
      ok(!t.spawnCatchupGold(g.pickups,now+14999),'large runaway interval');
      ok(t.spawnCatchupGold(g.pickups,now+15000)&&g.pickups[0].catchupSlot===2,'only trailing opponents eligible in team race');
      const expired=g.pickups[0];expired.catchupUntil=now-1;
      const atLine=car(2,1-1/tr.N);
      atLine.lap=g.lapsTotal;
      ok(t.catchupSite(atLine,[])===null,'no private prize past final finish');
      third.retired=true;t.spawnPickup(false);
      ok(!g.pickups.some(p=>p.id===expired.id||p.catchupSlot!=null),'maintenance removes expired prize and skips retired rivals');
      g.pickups=[];g.rule='clean';third.retired=false;t.spawnPickup(false);
      ok(!g.pickups.length,'clean race never spawns supplies');
    }finally{Object.assign(g,saved);}
  }""")
  print('Catch-up supply: close and runaway races, personal ownership, expiry, rotation, teams and clean mode.',flush=True)


def water_puddle(b):
 ctx,p=visit(b,land=True)
 try:
  p.select_option('#soloRule','items');p.click('#btnSoloStart')
  p.wait_for_function("__offroad.G.screen==='race'")
  result=p.evaluate("""()=>{const {G:g,test:t}=__offroad,[me,rival]=g.cars;
    const ok=(value,msg)=>{if(!value)throw Error(msg);};
    const line=Array.from({length:g.track.N},(_,i)=>({x:0,y:i*20,ang:Math.PI/2,tx:0,ty:1,nx:-1,ny:0}));
    const road={...g.track,sp:line,nearbyRails:null,junction:null,biome:'dirt',sampleH:()=>0,surfaceH:()=>0,
      muds:[],iceZones:[],sandZones:[],gravelZones:[],washboards:[],waterPools:[]};
    g.track=road;g.cars=[me,rival];g.pickups=[];
    Object.assign(me,{bag:['spin','spin','flip'],x:0,y:400,spIdx:20,ang:0,vx:0,vy:110,z:18,repair:0,useAt:0,hit:{}});
    Object.assign(rival,{x:0,y:1000,spIdx:50,vx:0,vy:0,bag:[]});
    const button=i=>document.querySelector('#itemRack [data-slot="'+i+'"]');
    const tap=i=>{t.syncBag();button(i).click();};
    const armed=i=>button(i).getAttribute('aria-pressed')==='true';
    const escape=()=>document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));
    const start=Math.ceil(performance.now());let elapsed=0;
    Object.defineProperty(performance,'now',{configurable:true,value:()=>start+elapsed});
    try{
      tap(0);ok(armed(0)&&me.bag.length===3&&!t.puddles.length,'first tap aims without spending when no rival is in range');
      elapsed=701;tap(0);ok(!armed(0)&&me.bag.length===3&&!t.puddles.length,'a later same-slot tap cancels aim');
      elapsed=800;tap(0);tap(1);
      ok(armed(1)&&me.bag.length===3&&!t.puddles.length,'another water slot switches aim without dropping');
      escape();elapsed=850;tap(0);escape();elapsed=900;tap(0);
      ok(armed(0)&&me.bag.length===3&&!t.puddles.length,'Escape cancels the pending double tap');
      elapsed=1600;tap(0);
      ok(me.bag.join()==='spin,flip'&&!armed(0)&&t.puddles.length===1&&!t.shots.length,'quick same-slot double tap spends exactly one water charge');
      const pool=t.puddles[0];
      ok(Math.abs(pool.x)<.01&&Math.abs(pool.y-358)<.01&&pool.end-pool.at===6000,'puddle follows travel direction behind the airborne truck for six seconds');
      elapsed=2200;Object.assign(me,{y:800,spIdx:40,ang:Math.PI/2,vx:0,vy:0,z:0});
      tap(0);elapsed=2260;tap(0);
      ok(t.puddles.length===2&&Math.abs(t.puddles[1].y-758)<.01,'stopped truck drops behind its heading');

      const sample=(vIdx,wet,z=0)=>{
        const y=wet?pool.y:pool.y+140;
        const car=Object.assign(t.makeCar(3,{vIdx,id:me.id,team:me.team}),
          {x:0,y,spIdx:Math.round(y/20),ang:Math.PI/2,vx:0,vy:95,z,inGas:true,inR:true});
        for(let i=0;i<10;i++)t.stepCarPhysics(car,road,.02,t.raceClock());
        return {speed:Math.hypot(car.vx,car.vy),angle:car.ang,clean:!car.repair&&!car.flood&&Object.keys(car.hit).length===0};
      };
      const loss=vIdx=>{
        const wet=sample(vIdx,true),dry=sample(vIdx,false);
        ok(wet.clean&&Math.abs(wet.angle-Math.PI/2)>.05,'crossing leaves steering available and causes no direct-hit or flood state');
        return 1-wet.speed/dry.speed;
      };
      const resistant=loss(3),susceptible=loss(4);
      ok(resistant>0&&susceptible>resistant&&susceptible<.38,'mild speed loss varies with water resistance: '+[resistant,susceptible]);
      ok(Math.abs(sample(4,true,35).speed-sample(4,false,35).speed)<.001,'airborne trucks ignore the puddle');
      elapsed=pool.end-start-1;t.raceTick(.02);
      ok(t.puddles.includes(pool)&&sample(4,true).speed<sample(4,false).speed,'puddle affects handling through its final millisecond');
      elapsed++;t.raceTick(.02);
      ok(!t.puddles.includes(pool)&&sample(4,true).speed===sample(4,false).speed,'expired puddle disappears and restores dry handling');
      return {resistantLoss:resistant,susceptibleLoss:susceptible};
    }finally{delete performance.now;}
  }""")
  print('Water double-tap aiming, behind-truck placement, wet grip and expiry:',result,flush=True)
  check_puddle_spray(p)
 finally:ctx.close()


def local(b):
 ctx,p=visit(b)
 try:
  for w,h in [(320,640),(390,844),(844,390)]:
   p.set_viewport_size({'width':w,'height':h});p.locator('#btnCourseToggle').click()
   assert p.evaluate('__offroad.CAM.w>__offroad.CAM.h')
   box=p.locator('#courseDrawer').bounding_box();assert box['width']>w*.90 and box['height']>h*.90,box
   p.locator('#courseGrid [data-course="13"]').click();p.locator('#courseDone').click()
  p.click('#chooseMode');p.click('#chooseMulti')
  for w,h in [(390,844),(844,390)]:
   p.set_viewport_size({'width':w,'height':h});p.locator('#btnMpJoin').click()
   inp=p.locator('.lpr-cells input');cells=p.locator('.lpr-cell:not(.dash)');inp.fill('')
   inp.press_sequentially('abc');assert ''.join(cells.all_text_contents())=='ABC'
   inp.press_sequentially('452');assert ''.join(cells.all_text_contents())=='ABC452'
   box=cells.nth(3).bounding_box();p.touchscreen.tap(box['x']+box['width']/2,box['y']+box['height']/2)
   p.keyboard.insert_text('9');assert ''.join(cells.all_text_contents())=='ABC952'
   p.locator('.lpr-sheet .lpr-x').first.click()
  p.click('#chooseMode');p.click('#chooseSolo')
  assert not p.locator('#botLevel').is_visible() and p.locator('#soloCount').input_value()=='3'
  p.click('#openSettings')
  assert p.locator('#botLevel').input_value()=='5'
  p.select_option('#botLevel','7')
  p.locator('#engineSlider').press('End')
  p.click('.settings-done')
  count=p.locator('#soloCount')
  # A queued close event must not steal focus after the driver selects the next setting.
  count.focus()
  p.locator('#gameSettings').evaluate("dialog=>dialog.dispatchEvent(new Event('close'))")
  assert count.evaluate("input=>document.activeElement===input")
  count.fill('21');count.press('Enter');assert count.input_value()=='11'
  p.locator('.count-field [data-step="-1"]').click();assert count.input_value()=='10'
  count.fill('2');count.press('Enter')
  p.locator('.count-field [data-step="1"]').click()
  p.click('#btnCourseToggle');p.click('#coursePresets [data-preset="rand3"]')
  random_count=p.locator('#soloRandomCount');random_count.fill('7');random_count.press('Enter')
  assert p.locator('#courseGrid .on').count()==7
  p.click('#courseDone');p.reload(wait_until='domcontentloaded');p.click('#chooseSolo')
  assert p.locator('#botLevel').input_value()=='7' and p.locator('#engineSlider').input_value()=='200'
  assert p.evaluate('new Set(__offroad.G.playlist).size===7 && __offroad.G.soloCount===4')
  p.click('#btnCourseToggle');p.click('#coursePresets [data-preset="one"]');p.click('#courseDone')
  p.select_option('#soloRule','items');p.locator('#btnSoloStart').click();p.wait_for_function("__offroad.G.screen==='race'")
  p.evaluate('window.firstGrid=__offroad.G.cars;window.firstTrack=__offroad.G.track.id')
  print('Rules',p.evaluate("""()=>{const {G:g,test:t}=__offroad,c=g.cars[0],v=g.cars[1],now=t.raceClock();
   function ok(x,m){if(!x)throw Error(m)}
   for(const gate of [1,9])ok(g.pickups.some(p=>p.gate===gate&&p.kind==='medkit'),'repair kit station '+gate);
   for(const kind of ['magnet','jumpjack','airlift'])ok(g.pickups.some(p=>p.kind===kind),'new item available on the initial grid: '+kind);
   const take=k=>t.grantPickup(c,{kind:k,x:c.x,y:c.y,k:c.spIdx});
   c.bag=[];
   for(const k of ['flip','cage','oil','stun','spike'])take(k);
   ok(t.pickupEffects.at(-1).rack===4&&t.pickupEffects.at(-1).kind==='spike','receipt retains the dense bag index for the fourth attack');
   ok(!take('spin')&&take('seal')&&take('medkit')&&take('airlift')&&!take('ground'),'each row accepts at most four items independently');
   ok(c.bag.join()==='flip,cage,oil,stun,spike,seal,medkit,airlift','dense inventory retains acquisition order');
   ok(t.bagSlotIndices(c.bag).join()==='0,2,3,4,1,5,6,7','visual slots map both rows to dense item indices');
   ok(t.bagSlotIndices(['rally','oil']).join()==='1,-1,-1,-1,0,-1,-1,-1','an incomplete row preserves the other row positions');
    t.chooseItem(0);ok(document.querySelector('#itemRack .aim'),'target UI');
   const cars=g.cars,shieldPairs=[['flip','cage'],['spin','baffle'],['stun','ground'],['oil','tread'],['spike','seal']];
   const reset=x=>{x.hit={};x.shield={};x.guardUntil=x.useAt=x.repair=x.z=0;};
   const itemKeys=['flip','spin','stun','spike','oil','cage','baffle','ground','seal','tread','medkit','rally','magnet','jumpjack','airlift'];
   ok(itemKeys.every((k,i)=>t.itemInventoryRow(k)===(i<5?0:1))&&
     ['goldFlip','goldStun','cash'].every(k=>t.itemInventoryRow(k)===-1),'all normal items have the correct row and instant awards have none');
   ok(itemKeys.every(k=>t.art.sprites[k]?.complete&&t.art.sprites[k].naturalWidth>0),'all fifteen item sprites decoded');
   ok([...document.querySelectorAll('#itemRack button')].every(b=>b.querySelector('svg,img')&&b.getAttribute('aria-label')),'rack artwork and accessible names');
   v.vx=v.vy=v.z=0; // A stationary target stays at the missile's predicted impact point.
   ok(t.useGear(c,0,'flip',1)&&t.shots.length===1,'projectile');t.drawItemFlight(g.track,now+100);t.shots[0].end=now;t.raceTick(.016);
   ok(v.hit.flip-v.hit.flipAt===5000,'missile clock');const until=v.hit.flip;
   const before=[v.x,v.y,v.ang];v.inL=v.inGas=true;t.stepCarPhysics(v,g.track,1/30,now+60);
   ok(before.every((n,i)=>n===[v.x,v.y,v.ang][i])&&!v.vx&&!v.vy,'immobilizes steering and propulsion');
   ok(!t.impact(v,'stun',until-1)&&!t.impact(v,'stun',until+1799)&&v.hit.flip===until,'no overlap or immediate chain');
   ok(t.creditStop(v,until+500,now-18000,now)===now-18000+5000,'idle exemption');
   for(const z of cars)reset(z);
   for(const [attack,counter] of shieldPairs){
     reset(v);v.bag=[counter];ok(t.useGear(v,0,counter,-1),'armed '+counter);
     ok(!t.impact(v,attack,now)&&!v.hit[attack],'blocked '+attack);
     ok(t.impact(v,attack,now+1),'consumed shield '+counter);
   }
   for(const z of cars)reset(z);
   c.bag=['spin'];const savedX=v.x;v.x=c.x+321;
   ok(!t.useGear(c,0,'spin',1)&&c.bag[0]==='spin','out-of-range water shot keeps its charge');v.x=savedX;
   ok(t.useGear(c,0,'spin',1),'water mount');let w=t.shots.find(m=>m.k==='spin');
   t.drawItemFlight(g.track,w.at+100);w.end=now;t.raceTick(.016);
   ok(v.hit.spin-v.hit.spinAt===3600&&w.done&&t.shots.includes(w),'water jet persists after hit');
   c.useAt=0;c.bag=['oil'];ok(t.useGear(c,0,'oil',-1),'trap');let trap=t.traps[0];
   ok(trap.end-trap.arm===26000-600,'oil spreads for 600 ms before it can affect two cars');trap.arm=0;
   cars.forEach((z,j)=>{reset(z);z.x=trap.x+200+j*70;z.y=trap.y;});
   v.x=trap.x;t.drawTraps(g.track);t.raceTick(.016);const oilEnd=v.hit.oil;
   t.raceTick(.016);ok(trap.victims.length===1&&v.hit.oil===oilEnd,'same wheels do not consume twice');
   const v2=cars[2];v2.x=trap.x;t.raceTick(.016);
   ok(!t.traps.includes(trap)&&oilEnd-v.hit.oilAt===3600&&v2.hit.oil-v2.hit.oilAt===3600,'two oil victims');
   reset(c);c.bag=['spike'];t.useGear(c,0,'spike',-1);trap=t.traps[0];
   ok(trap.end-trap.arm===26000-300,'road spikes arm in 300 ms for one victim');trap.arm=0;
   v.x=v2.x=trap.x;v.y=v2.y=trap.y;t.drawTraps(g.track);t.raceTick(.016);
   ok(!t.traps.includes(trap)&&[v,v2].filter(z=>z.hit.spike>now).length===1,'one punctured victim');
   const original=cars.map(z=>[z.x,z.y]);for(const z of cars)reset(z);
   // Put the center of the blast on this course, including when the tour is randomized.
   const center=g.track.sp[24];c.x=v.x=Math.round(center.x);c.y=v.y=Math.round(center.y);
   c.spIdx=v.spIdx=24;v2.x=v.x+200;v2.y=v.y;
   t.detonate({k:'stun',src:0,dst:1},now);const burst=t.bursts.at(-1);
   ok(v.hit.stun-v.hit.stunAt===3000&&c.hit.stun-c.hit.stunAt===1800,'direct hit and area duration');
   ok(burst.r>90&&burst.r<120&&burst.struck.includes(0)&&burst.struck.includes(1)&&!burst.struck.includes(2),'EMP target and shooter, outside unaffected');
   cars.forEach(z=>reset(z));v2.x=v.x+burst.r;v2.y=v.y;
   v.bag=['ground'];t.useGear(v,0,'ground',-1);t.detonate({k:'stun',src:0,dst:1},now+1);
   const last=t.bursts.at(-1);ok(!v.hit.stun&&last.struck.includes(2)&&last.struck.includes(0),'insulated target propagates to radius boundary');
   for(const z of [c,v2]){const d=z.hit.stun-z.hit.stunAt;ok(d===1800,'EMP splash duration');}
   t.drawTraps(g.track);t.drawItemFlight(g.track,now+200);t.drawTruck3D(c,g.track,now/1000);
    for(const k of ['flip','stun']){
      for(const z of cars)reset(z);
      Object.assign(v,{x:500,y:500,vx:0,vy:0});Object.assign(c,{x:260,y:500,bag:[k]});
      ok(t.useGear(c,0,k,v.slot),'fire fixed shot');const shot=t.shots.at(-1);
      ok(shot.tx===500&&shot.ty===500,'fixed landing point');
      v.x=790;v2.x=505;v2.y=500;t.detonate(shot,now);
      ok(!v.hit[k]&&!c.hit[k]&&t.bursts.at(-1).x===500,'dodged the marked blast');
      ok(k==='stun'?v2.hit.stun>now&&v2.hit.empSplash:!v2.hit.flip&&v2.hit.missilePush,'missile pressure does not overturn nearby rivals');
    }
   cars.forEach((z,j)=>{reset(z);[z.x,z.y]=original[j];});
   for(const [k,duration] of [['spike',4200],['spin',3600],['oil',3600]]){
     const states=[3,4].map(id=>{const z=t.makeCar(id,{vIdx:id});t.impact(z,k,now);ok(z.hit[k]-z.hit[k+'At']===duration,'fixed timer');return t.raceEffects(z,.01);});
     ok(k==='oil'?states[0].grip>states[1].grip:states[0].speed>states[1].speed,'class resistance '+k);
   }
    const remote=t.makeCar(1,{id:'peer',isRemote:true});cars[1]=remote;
    const packet=(seq,x,session)=>t.applyNetPacket([1,seq,x*10,0,0,0,0,0,0,0,1,0,10,0,0,0,session],performance.now(),'peer');
    packet(65535,200,1);packet(0,220,1);packet(65535,200,1);packet(0,220,1);
    ok(remote.netBuf.length===2&&remote.netBuf.at(-1).x===220,'late relay duplicate and 16-bit wrap');
    packet(0,300,2);packet(1,240,1);
    ok(remote.netBuf.length===1&&remote.netBuf[0].x===300,'rejoined driver rejects previous session');
    cars[1]=v;
    // A miss and a shielded shot still explode. Replayed network state must not replay audio.
    const snd=__offroad.SND,launch=snd.missileLaunch,blast=snd.missileBlast,heard=[];
    snd.missileLaunch=(level,pan)=>heard.push(['launch',level,pan]);
    snd.missileBlast=(level,pan)=>heard.push(['blast',level,pan]);
    try{
      const shot={k:'flip',src:c.slot,dst:v.slot,x:v.x,y:v.y,sp:v.spIdx,at:now+60};
      const landed={...shot,at:now+680,struck:[]};
      for(let repeat=0;repeat<2;repeat++){t.playMissileAudio([shot],false,c,shot.at+40);t.playMissileAudio([landed],true,c,landed.at+30);}
      t.playMissileAudio([{...landed,at:now+1000}],true,c,now+2000);
      ok(heard.length===2&&heard[0][0]==='launch'&&heard[1][0]==='blast'&&heard.every(a=>a[1]===1&&Number.isFinite(a[2])),'missile flight/impact sound once per event');
    }finally{snd.missileLaunch=launch;snd.missileBlast=blast;}
    return 'two rows of four, counters, EMP boundary, dodged shots, missile audio, stale and duplicate positions';}"""))
  print('Water cannon handling',p.evaluate("""()=>{const {G:g,test:t}=__offroad,tr=g.track;
    const check=(ok,msg)=>{if(!ok)throw Error(msg);};
    const line=Array.from({length:tr.N},(_,i)=>({x:i*20,y:0,ang:0,tx:1,ty:0,nx:0,ny:1}));
    const road={...tr,sp:line,nearbyRails:null,junction:null,biome:'dirt',sampleH:()=>0,surfaceH:()=>0,
      muds:[],iceZones:[],sandZones:[],gravelZones:[],washboards:[],waterPools:[]};
    const make=()=>Object.assign(t.makeCar(1,{vIdx:4}),{x:line[20].x,spIdx:20,vx:230,inGas:true,inR:true});
    const hit=make(),noSteer=make(),clean=make();
    noSteer.inR=false;clean.inR=false;
    const base=Math.ceil(performance.now()),speed=c=>Math.hypot(c.vx,c.vy);let elapsed=0;
    Object.defineProperty(performance,'now',{configurable:true,value:()=>base+elapsed});
    try{
      const now=t.raceClock();
      for(const car of [hit,noSteer])check(t.impact(car,'spin',now),'water cannon hits a moving rival');
      for(elapsed=20;elapsed<=600;elapsed+=20){
        for(const car of [hit,noSteer,clean])t.stepCarPhysics(car,road,.02,t.raceClock());
      }
      const affected=speed(hit),clear=speed(clean);
      check(affected<clear*.5,'water cannon sharply cuts actual speed: '+affected+' / '+clear);
      check(Math.abs(hit.ang)>.4&&Math.abs(hit.ang-noSteer.ang)<.001,'hit spins the car and suppresses steering input');
      elapsed=1199;
      check(t.raceEffects(hit,.02).steer===0,'full steering suppression lasts 1200 ms');
      elapsed=1200;
      const skid=t.raceEffects(hit,.02);
      check(skid.steer>0&&Math.max(skid.steer,skid.drive,skid.speed,skid.grip)<.7,'controls stay weak during the skid');
      hit.bag=['baffle'];
      check(t.useGear(hit,0,'baffle',-1)&&t.raceEffects(hit,.02).steer===1,'splash shield immediately clears an active skid');
      elapsed=3599;
      check(t.raceEffects(noSteer,.02).speed<1,'skid lasts until the final millisecond');
      elapsed=3600;
      const recovery=t.raceEffects(noSteer,.02);
      check([recovery.speed,recovery.drive,recovery.grip,recovery.steer].every(n=>n===1),'full handling returns after 3600 ms');
      return {hitSpeed:Math.round(affected),normalSpeed:Math.round(clear)};
    }finally{delete performance.now;}
  }"""))
  print('Recovery and rally',p.evaluate("""()=>{const {G:g,test:t}=__offroad,c=g.cars[g.mySlot],clock=t.raceClock;
    const ok=(v,msg)=>{if(!v)throw Error(msg);};
    const rack=()=>Array.from(document.querySelectorAll('#itemRack button'),btn=>btn.dataset.item);
    const cars=g.cars,drops=g.pickups;
    try{
      const drop={id:901,kind:'seal',x:c.x,y:c.y,k:c.spIdx,alive:true};
      g.cars=[c];g.pickups=[drop];c.z=0;c.hit={};c.repair=0;c.bag=['flip','medkit','rally','cage','tread'];
      c.guardUntil=clock()+600;c.useAt=0;t.syncBag();
      const receipts=()=>t.pickupEffects.filter(e=>e.slot===c.slot&&e.x===drop.x&&e.kind===drop.kind).length;
      const before=receipts();t.checkPickups();
      ok(drop.alive&&rack().join()==='flip,,,,medkit,rally,cage,tread','full support row keeps a support crate available');
      ok(receipts()===before,'a full rack leaves the crate closed');
      const guard=c.guardUntil;
      document.querySelector('#itemRack [data-slot="4"]').click();
      ok(c.bag.join()==='flip,rally,cage,tread'&&rack().join()==='flip,,,,rally,cage,tread,','healthy kit frees its own row');
      ok(c.guardUntil===guard,'spending a healthy kit preserves existing protection');
      t.checkPickups();t.checkPickups();
      ok(!drop.alive&&c.bag.join()==='flip,rally,cage,tread,seal'&&rack().join()==='flip,,,,rally,cage,tread,seal','refill once in the matching row');
      ok(receipts()===before+1,'crate opens exactly once for an accepted pickup');
      const bot=t.makeCar(1,{isBot:true});g.cars=[c,bot];
      bot.bag=Array(4).fill('medkit');t.useBotGear(bot,clock());
      ok(bot.bag.length===3,'bot can free a full rack of kits');
      bot.useAt=0;t.useBotGear(bot,clock());ok(bot.bag.length===3,'bot keeps spare kits when space is available');
    }finally{g.cars=cars;g.pickups=drops;}
    for(const k of ['flip','stun']){
      c.hit={};c.shield={};c.guardUntil=0;c.useAt=clock()+450;c.bag=['medkit','rally'];c.repair=0;
      ok(!t.useGear(c,0,'medkit',-1)&&c.bag.length===2,'healthy kit observes item cooldown');
      ok(t.impact(c,k,clock()),'apply stop');t.syncBag();
      ok(document.querySelector('#itemRack [data-slot="4"].aid-ready:enabled')&&document.querySelector('#itemRack [data-slot="5"]:disabled'),'only kit available');
      document.querySelector('#itemRack [data-slot="4"]').click();
      ok(c.hit[k]<=clock()&&!t.raceEffects(c,0).locked&&c.bag.join()==='rally','immediate recovery');
      ok(!t.impact(c,'flip',clock()+1700),'recovery guard');
    }
    const road={...g.track,surfaceH:()=>0,washboards:[]},point=road.sp[30];
    for(const stop of ['stun','flip','repair']){
      const car=t.makeCar(0,{});
      Object.assign(car,{x:point.x,y:point.y,ang:point.ang,spIdx:30,inGas:true,inR:true});
      if(stop==='repair'){car.repair=1.6;car.repairUntil=clock()-1;}
      else ok(t.impact(car,stop,clock()-20,car,10),'apply naturally expired attack');
      const heading=car.ang;
      t.stepCarPhysics(car,road,1/60,clock());
      ok(car.ang>heading&&Math.hypot(car.vx,car.vy)>0,'held steering and gas resume after '+stop);
    }
    c.useAt=0;c.bag=['rally','rally'];ok(t.useGear(c,0,'rally',-1),'use boost');
    const end=c.rallyUntil;c.useAt=0;ok(end-clock()>2400&&!t.useGear(c,0,'rally',-1)&&c.bag.length===1,'boost cannot stack');
    const straight={...g.track,sampleH:()=>0,surfaceH:()=>0,biome:'dirt',waterPools:[],muds:[],sandZones:[],gravelZones:[],iceZones:[],washboards:[]};
    const sp=straight.sp[20];
    function speed(boost,nitro,ticks){
      const car=t.makeCar(0,{vIdx:0});car.inGas=true;car.ang=sp.ang;
      car.rallyUntil=boost?end:0;car.nitroT=nitro?.68:0;
      for(let j=0;j<ticks;j++){car.x=sp.x;car.y=sp.y;car.spIdx=20;t.stepCarPhysics(car,straight,1/60,j*1000/60);}
      return Math.hypot(car.vx,car.vy);
    }
    ok(speed(true,false,24)>1.15*speed(false,false,24),'boost acceleration');
    ok(speed(true,false,180)>1.10*speed(false,false,180),'boost top speed');
    ok(Math.abs(speed(true,true,24)-speed(false,true,24))<.001,'nitro speed does not stack');
    c.bag=['medkit'];c.repair=1;c.useAt=0;c.guardUntil=0;
    ok(t.useGear(c,0,'medkit',-1)&&!c.bag.length&&c.repair===1&&!c.guardUntil,'spending a kit during engine repair frees a slot');
    c.repair=0;c.bag=[];c.rallyUntil=c.useAt=c.guardUntil=0;c.hit={};t.syncBag();
    return 'kit, HUD, input cooldown, immunity, boost duration and stock';}"""))
  gold_pickups(p)
  catchup_supply(p)
  support_items(p)
  shield_prompts(p)
  p.evaluate("""()=>{const {G,test}=__offroad,c=G.cars[0];
    Object.assign(c,{bag:['medkit','spin','rally','oil','ground','flip','baffle','stun'],hit:{},shield:{},guardUntil:0,useAt:0,repair:0});
    test.syncBag();
  }""")
  p.keyboard.press('Digit4')
  assert p.locator('#itemRack [data-slot="3"][data-item="stun"]').get_attribute('aria-pressed')=='true'
  p.keyboard.press('Escape')
  p.keyboard.press('Digit8')
  p.wait_for_function("!__offroad.G.cars[0].bag.includes('baffle') && __offroad.G.cars[0].shield.water>__offroad.test.raceClock()")
  p.wait_for_function("__offroad.G.cars[0].useAt<=__offroad.test.raceClock()")
  p.locator('#itemRack [data-slot="6"][data-item="ground"]').tap()
  p.wait_for_function("!__offroad.G.cars[0].bag.includes('ground') && __offroad.G.cars[0].shield.pulse>__offroad.test.raceClock()")
  for w,h in [(320,640),(390,844),(844,390)]:
   p.set_viewport_size({'width':w,'height':h});p.wait_for_timeout(150)
   assert p.evaluate("window.firstGrid===__offroad.G.cars&&window.firstTrack===__offroad.G.track.id&&__offroad.G.screen==='race'&&__offroad.CAM.w>__offroad.CAM.h")
   p.evaluate("""()=>{
    const rect=el=>el.getBoundingClientRect(),rot=innerHeight>innerWidth;
    const logical=el=>{const r=rect(el);return rot?{x:r.top,y:innerWidth-r.right,w:r.height,h:r.width}:{x:r.x,y:r.y,w:r.width,h:r.height}};
    const slots=[...document.querySelectorAll('#itemRack button')].map(logical);
    if(!['attack','support'].every((row,i)=>[...document.querySelectorAll('#itemRack .rack-row.'+row+' button')].map(b=>b.dataset.slot).join()===
      (i===0?'0,1,2,3':'4,5,6,7')))throw Error('row group or slot order');
    const rack=logical(document.querySelector('#itemRack'));
    if(slots.length!==8||rack.x>20||rack.y>90||slots[4].y<slots[0].y+slots[0].h||
      slots.some((r,i)=>r.w<44||r.h<44||r.y!==slots[i<4?0:4].y||r.x!==slots[i%4].x||
        (i%4>0&&r.x<slots[i-1].x+slots[i-1].w)))throw Error('two accessible rows of four at the top left');
    const menu=logical(document.querySelector('#raceOptions summary')),zoom=logical(document.querySelector('#btnZoom'));
    const laps=logical(document.querySelector('#sbBox')),rank=logical(document.querySelector('#hudPos'));
    if(Math.abs(laps.x-rank.x-rank.w)>10||Math.abs(laps.y-rank.y)>10)throw Error('time and laps beside rank on left');
    if(menu.w<44||zoom.w<44||zoom.x!==menu.x||zoom.y<menu.y+menu.h||(rot?innerHeight:innerWidth)-menu.x-menu.w>20)throw Error('zoom below settings on right');
    const nodes=[...document.querySelectorAll('#itemRack button,.grip button,#sbBox,#raceOptions summary,#btnZoom')].map(rect);
    for(const [i,r] of nodes.entries()){
      if(r.left<0||r.top<0||r.right>innerWidth+1||r.bottom>innerHeight+1)throw Error('control out of bounds');
      if(nodes.slice(i+1).some(s=>s.left<r.right&&s.right>r.left&&s.top<r.bottom&&s.bottom>r.top))throw Error('controls overlap');
    }
   }""")
  p.evaluate("""()=>{const {G:g,test:t}=__offroad,c=g.cars[0];
    Object.assign(c,{bag:['airlift','medkit'],useAt:0,repair:0,z:0,hit:{}});
    t.syncBag();document.querySelector('#itemRack [data-item="airlift"]').click();
    if(c.hit.airliftAt==null)throw Error('expected active hover');
    Object.defineProperty(document,'hidden',{configurable:true,value:true});
    document.dispatchEvent(new Event('visibilitychange'));
    window.parkedClock=t.raceClock();window.parkedElapsed=g.raceElapsed;
    window.parkedCars=g.cars.map(c=>[c.x,c.y,c.z,c.progress]);
  }""")
  p.wait_for_timeout(100)
  p.evaluate("""()=>{window.dispatchEvent(new Event('pagehide'));delete document.hidden;
    window.dispatchEvent(new Event('pageshow'));window.dispatchEvent(new Event('focus'));
    document.dispatchEvent(new Event('visibilitychange'));document.dispatchEvent(new Event('resume'));}""")
  resume=p.locator('#soloResume')
  assert resume.is_visible() and p.locator('#soloPauseTitle').inner_text()=='경기 일시정지'
  p.keyboard.press('Digit5');p.keyboard.press('Escape')
  p.wait_for_timeout(600)
  assert p.evaluate("""()=>{const {G:g,test:t}=__offroad;
    return !__offroad.SND.active&&__offroad.BGM._state().decks.every(d=>d.paused&&!d.want)&&
      parkedClock===t.raceClock()&&parkedElapsed===g.raceElapsed&&g.cars[0].bag.join()==='medkit'&&
      JSON.stringify(parkedCars)===JSON.stringify(g.cars.map(c=>[c.x,c.y,c.z,c.progress]));
  }""")
  # Measure immediately inside the click event so polling and browser load cannot consume the allowance.
  p.evaluate("""()=>document.querySelector('#soloResume').addEventListener('click',()=>{
    window.resumedAt=__offroad.test.raceClock();
  },{once:true})""")
  resume.click()
  assert p.evaluate('resumedAt-parkedClock>=0&&resumedAt-parkedClock<100')
  p.wait_for_function('__offroad.G.raceElapsed>parkedElapsed && __offroad.G.cars[0].z>16 && !__offroad.G.cars[0].retired')
  print('Responsive attack and support rows, pedals and race options passed.')
  # Isolate the ford. A driver holding the gas without steering can otherwise hit a bend.
  print('Hazards',p.evaluate("""()=>{const {G:g,test:t}=__offroad,tr=g.track;
   const line=Array.from({length:tr.N},(_,i)=>({x:i*20,y:0,ang:0,tx:1,ty:0,nx:0,ny:1})),sp=line[20];
   const road={...tr,sp:line,nearbyRails:null,junction:null,biome:'dirt',muds:[],iceZones:[],sandZones:[],gravelZones:[],washboards:[],sampleH:()=>0,surfaceH:()=>0,waterPools:[{...sp,rx:1e4,ry:1e4,maxDepth:1.2}]};
   const result=[3,4].map(id=>{const c=t.makeCar(id,{vIdx:id});Object.assign(c,{x:sp.x,y:sp.y,ang:sp.ang,spIdx:20,inGas:true});let repair=0,dist=0;
   for(let j=0;j<300;j++){let x=c.x,y=c.y;t.stepCarPhysics(c,road,1/60,j*1000/60);dist+=Math.hypot(c.x-x,c.y-y);repair=Math.max(repair,c.repair);}return [repair,dist];});
   if(result[0][0]!==0||result[1][0]<1.6||result[1][0]>2||result[0][1]<result[1][1]*1.4)throw Error(JSON.stringify(result));return result;}"""))
  print('AI',p.evaluate("""()=>{const {G:g,test:t}=__offroad,tr=g.track;const rows=[];for(let lv=1;lv<=10;lv++){g.botLevel=lv;const c=t.makeCar(1,{isBot:true});t.placeGrid(tr,[c]);let coasts=0;for(let i=0;i<450;i++){t.stepAI(c,tr,1/60);if(!c.inGas)coasts++;}rows.push([c.aiSkill,coasts]);}if(rows.some((r,i)=>i&&r[0]<=rows[i-1][0])||rows[0][1]<20||rows[9][1])throw Error(JSON.stringify(rows));return rows;}"""))
  p.evaluate("""()=>{const {G:g,test:t}=__offroad,c=g.cars[0],now=t.raceClock();
    const receipt=seq=>({seq,id:seq,at:now,x:c.x,y:c.y,sp:c.spIdx,heading:c.ang,kind:'airlift',slot:0,rack:0});
    const snapshot=(rev,seq,receipts,bag)=>({gear:{rev,pickupSeq:seq,receipts,
      cars:g.cars.map(()=>[bag||['airlift'],{},{},0,0,0]),traps:[],drops:[],next:307}});
    const recent=()=>t.pickupEffects.filter(e=>e.seq>=300).map(e=>e.seq).join();
    t.restoreGear(snapshot(6000,300,[receipt(300)]),true);
    if(recent()||c.bag[0]!=='airlift')throw Error('joining a race should restore only the inventory');
    const events=[receipt(300),receipt(301),receipt(302)];
    t.restoreGear(snapshot(6002,302,events));
    t.restoreGear(snapshot(6003,302,events));
    t.restoreGear(snapshot(6001,301,events.slice(0,2)));
    t.restoreGear(snapshot(6004,303,[{...receipt(303),at:now-9000}]));
    const legacy=['oil','medkit','spin','seal'],full=['airlift','flip','ground','spin','rally','stun','medkit','oil'];
    t.restoreGear(snapshot(6005,303,[],legacy));
    if(c.bag.join()!==legacy.join()||t.bagSlotIndices(c.bag).join()!=='0,2,-1,-1,1,3,-1,-1')throw Error('legacy four-item snapshot maps to two rows');
    t.restoreGear(snapshot(6006,303,[],full));t.syncBag();
    const restored=[...document.querySelectorAll('#itemRack button')].map(b=>b.dataset.item);
    if(c.bag.join()!==full.join()||restored.join()!=='flip,spin,stun,oil,airlift,ground,rally,medkit')throw Error('eight items roundtrip through the gear snapshot and HUD');
    if(recent()!=='301,302')throw Error('skipped, duplicate, stale or expired crate receipts: '+recent());
  }""")
  p.evaluate("""()=>{const {G:g,test:t}=__offroad;t.checkLeases(t.raceClock()+20002);if(!g.cars[0].retired)throw Error('idle');}""")
 finally:ctx.close()
def pickup_contact_and_locator(p):
 p.evaluate("""()=>{const {G:g,test:t,CAM:cam}=__offroad;
   const ok=(v,msg)=>{if(!v)throw Error(msg)};
   const saved={cars:g.cars,pickups:g.pickups,roundView:g.roundView,mySlot:g.mySlot},tr=g.track,k=40,s=tr.sp[k];
   const c=t.makeCar(0,{isMe:true}),r=t.makeCar(1,{isRemote:true,id:'rival'});
   const drop={id:90001,gate:0,k,x:s.x,y:s.y,kind:'seal',alive:true};
   const pose=(dx,dy)=>({x:s.x+dx,y:s.y+dy,ang:0,z:0,k,spIdx:k,lap:1});
   const now=t.raceClock(),ctx=document.querySelector('#cv').getContext('2d');
   try{
     Object.assign(c,pose(0,0));Object.assign(r,pose(150,0));g.cars=[c,r];g.mySlot=0;g.pickups=[drop];
     ok(t.canReachPickup(c,drop,pose(44,11),now),'front bumper clips the crate');
     ok(t.canReachPickup(c,drop,{...pose(11,44),ang:Math.PI/2},now),'pickup footprint follows the heading');
     ok(!t.canReachPickup(c,drop,pose(0,42),now),'empty neighbouring lane stays empty');
     ok(!t.canReachPickup(c,drop,{...pose(4,0),z:29},now),'airborne vehicle misses the ground case');
     c.bag=['medkit','rally','ground','tread'];t.checkPickups();
     const toast=document.querySelector('#toast'),supportFull=toast.textContent;
     ok(c.bag.length===4&&drop.alive&&c.rackFullNotified===2&&supportFull.includes('수비·지원'),'full support row explains the missed pickup');
     drop.kind='oil';t.checkPickups();ok(c.bag.at(-1)==='oil','full support row still admits an attack');
     c.bag.push('flip','spin','spike');c.pickupLaps={};t.checkPickups();
     ok(c.bag.length===8&&c.rackFullNotified===3&&toast.textContent!==supportFull&&toast.textContent.includes('공격'),'full attack row reports its own message');
     c.bag.splice(c.bag.indexOf('rally'),1);drop.kind='seal';t.checkPickups();
     ok(c.bag.at(-1)==='seal'&&c.rackFullNotified===1,'making space in support clears only its warning and accepts the crate');
     c.pickupLaps={};
     c.bag=[];Object.assign(c,pose(39,33));c.pickupFrom=pose(-39,33);
     ok(!t.canReachPickup(c,drop,c,now)&&!t.canReachPickup(c,drop,c.pickupFrom,now),'grazing endpoints alone are outside');
     t.checkPickups();t.checkPickups();ok(c.bag.join()==='seal'&&drop.alive,'swept graze grants once');
     const packet=(seq,x)=>t.applyNetPacket([1,seq,Math.round((s.x+x)*10),Math.round((s.y+33)*10),0,0,0,0,0,0,1,0,0,k,0,0,1],performance.now(),'rival');
     packet(1,-39);packet(2,39);t.queueGuestPickup(r,drop.id,1);t.queueGuestPickup(r,drop.id,1);
     ok(r.bag.join()==='seal','host accepts a continuous remote graze exactly once');

     const arc=ctx.arc,stroke=ctx.stroke,draw=ctx.drawImage,faces=[],circles=[];
     let latest;
     try{
       ctx.arc=function(x,y,r,start,end,...rest){latest={x,y,r,start,end};return arc.call(this,x,y,r,start,end,...rest)};
       ctx.stroke=function(...args){if(this.strokeStyle==='#82fff0')circles.push({...latest,width:this.lineWidth*cam.scale});return stroke.apply(this,args)};
       ctx.drawImage=function(...args){if(args.length===5&&args[3]===44)faces.push(args.slice(1));return draw.apply(this,args)};
       t.drawPickup(drop,tr,.15);t.drawPickup(drop,tr,1.5);
       ok(faces.length===2&&faces[0][1]===faces[1][1]&&faces[0][1]+faces[0][3]*.85>0,'case footprint rests on the road in both frames');
       for(const [mode,z] of [['whole',0],['close',29]]){
         g.roundView=mode;c.z=z;g.pickups=[];circles.length=0;t.render(performance.now());
         const one=circles[0];
         ok(circles.length===1&&one.start===0&&one.end===Math.PI*2&&one.r*cam.scale>=11.99&&Math.abs(one.width-2)<.01,'one complete local ring in '+mode);
       }
     }finally{ctx.arc=arc;ctx.stroke=stroke;ctx.drawImage=draw;}
   }finally{Object.assign(g,saved);}
 }""")
 print('Grounded crate rendering, oriented bumpers, local and network grazing pickups, full rack and full-circle driver locator passed.',flush=True)

def personal_pickups(b):
 ctx,p=visit(b)
 try:
  p.select_option('#soloRule','items');p.click('#btnSoloStart')
  p.wait_for_function("__offroad.G.screen==='race'")
  pickup_contact_and_locator(p)
  p.evaluate("""()=>{const {G:g,test:t}=__offroad;
    const ok=(value,message)=>{if(!value)throw Error(message)};
    const drop=g.pickups.find(p=>p.alive&&t.isPersonalPickup(p));
    ok(drop,'ordinary supply available from the starting grid');
    const {x,y,k,gate,kind}=drop,previousSeq=Math.max(0,...t.pickupEffects.map(e=>e.seq));
    const lead=t.makeCar(0,{isMe:true}),follower=t.makeCar(1,{isBot:true}),peer=t.makeCar(2,{id:'peer',isRemote:true});
    const place=(c,offset=0)=>Object.assign(c,{x:x+offset,y,z:0,spIdx:k,vx:0,vy:0});
    g.cars=[place(lead),place(follower,200),place(peer,200)];g.mySlot=0;g.pickups=[drop];
    t.checkPickups();
    ok(drop.alive&&lead.bag.join()===kind&&lead.pickupLaps[gate]===1,'leader gets a private award and the crate stays on the course');
    ok(!t.pickupVisibleFor(drop,lead)&&t.pickupVisibleFor(drop,follower)&&t.canCollectDrop(follower,drop),'the AI still sees and seeks the same gate');
    lead.bag=[];place(follower);t.checkPickups();t.checkPickups();
    ok(!lead.bag.length&&follower.bag.join()===kind&&drop.alive,'follower can collect once while the leader cannot claim again');
    const replacement={...drop,id:g.nextPickupId++};
    g.pickups=[replacement];t.checkPickups();
    ok(!lead.bag.length&&follower.bag.length===1,'the lap limit belongs to the location, independent of the object ID');
    lead.lap=2;ok(t.pickupVisibleFor(replacement,lead),'the player sees the gate again on the next lap');
    t.checkPickups();ok(lead.bag.join()===kind&&lead.pickupLaps[gate]===2&&follower.bag.length===1,'the next lap is independently eligible');
    const effects=t.pickupEffects.filter(e=>e.id===drop.id&&e.lap===1&&e.seq>previousSeq);
    ok(effects.length===1&&effects[0].slot===lead.slot,'other racers do not break your visible crate');

    g.pickups=[replacement];place(lead,200);place(follower,200);
    peer.pickupLaps[gate]=1;
    const packet=(seq,lap,dx)=>t.applyNetPacket([2,seq,(x+dx)*10,y*10,0,0,0,0,0,0,lap,1,0,k,0,0,1],performance.now(),'peer');
    packet(1,1,0);
    t.queueGuestPickup(peer,replacement.id,2);
    ok(peer.pickupClaims.size===1&&!peer.bag.length,'a signed next-lap claim can wait for the positional packet');
    packet(2,2,120);t.settleGuestPickups(peer);
    ok(!peer.bag.length,'a previous lap position cannot satisfy the pending next-lap claim');
    packet(3,2,0);t.settleGuestPickups(peer);
    ok(replacement.alive&&peer.bag.join()===kind&&peer.pickupLaps[gate]===2,'matching guest pose awards the private crate');
    peer.bag=[];
    for(const lap of [1,2,1,2])t.queueGuestPickup(peer,replacement.id,lap);
    ok(!peer.bag.length&&!peer.pickupClaims.size,'stale requests and duplicates leave the inventory intact');
    const newGate={...replacement,gate:gate+1,id:g.nextPickupId++};
    g.pickups=[replacement,newGate];t.queueGuestPickup(peer,newGate.id);
    t.queueGuestPickup(peer,newGate.id,2);
    ok(peer.bag.join()===kind,'a client without a lap field gets one award at a different gate from its confirmed pose');
    const schedule={publicAt:t.raceClock(),catchupAt:t.raceClock()-3000,lastSlot:0};
    const gear={rev:7100,cars:g.cars.map(c=>[c.bag,c.hit,c.shield,0,0,0,0,c.pickupLaps]),traps:[],drops:g.pickups,next:g.nextPickupId,supply:schedule};
    const snapshot={gear:JSON.parse(JSON.stringify(gear))};
    peer.pickupLaps={};t.restoreGear(snapshot,true);
    ok(!t.pickupVisibleFor(g.pickups[0],peer)&&peer.pickupLaps[gate+1]===2&&g.pickups.every(p=>p.alive),'rejoining restores the personal ledger and shared physical crates');
    ok(g.supply.catchupAt===schedule.catchupAt&&g.supply.publicAt===schedule.publicAt&&g.supply.lastSlot===0,'restoring a race preserves the next supply time and rotation');

    const sharedGold={...drop,kind:'goldFlip',gate:gate+2,id:g.nextPickupId++};
    g.pickups=[sharedGold];place(lead);place(follower,300);
    lead.bag=[];follower.bag=[];peer.retired=true;
    t.checkPickups();
    const ordinary=g.pickups[0];
    ok(!sharedGold.alive&&ordinary.alive&&ordinary.id!==sharedGold.id&&ordinary.kind==='flip'&&ordinary.gate===sharedGold.gate&&
      ordinary.x===sharedGold.x&&ordinary.y===sharedGold.y,'shared gold is replaced immediately by a new ordinary box');
    ok(lead.pickupLaps[ordinary.gate]===lead.lap&&!t.pickupVisibleFor(ordinary,lead),'gold uses the winner’s personal turn at that gate');
    place(follower);t.checkPickups();
    ok(ordinary.alive&&follower.bag.join()==='flip'&&lead.bag.length===0,'rivals inherit the normal supply after the gold is won');
  }""")
  print('Personal supply gates stay open for each racer, restore correctly, reject stale laps and replace shared gold.',flush=True)
 finally:ctx.close()

def missile_pressure(b):
 ctx,p=visit(b)
 try:
  p.select_option('#soloRule','items');p.click('#btnSoloStart')
  p.wait_for_function("__offroad.G.screen==='race'")
  print('Missile pressure',p.evaluate("""()=>{const {G:g,test:t}=__offroad,tr=g.track,now=t.raceClock();
    const point=tr.sp[24],x=point.x,y=point.y;
    const ok=(value,message)=>{if(!value)throw Error(message)};
    const make=(slot,d,z=0,team='blue')=>Object.assign(t.makeCar(slot,{vIdx:0}),
      {x:x+d,y,z,spIdx:24,ang:point.ang,team});
    const source=make(0,-20,0,'red'),target=make(1,0),near=make(2,30),far=make(3,-64);
    const outside=make(4,90),ally=make(5,42,0,'red'),airborne=make(6,5,64),shielded=make(7,40),recovering=make(8,36);
    shielded.shield.roll=now+3000;recovering.guardUntil=now+1500;
    g.cars=[source,target,near,far,outside,ally,airborne,shielded,recovering];
    const shot={k:'flip',src:0,dst:1,x:x-200,y,tx:x,ty:y,tk:24};
    t.detonate(shot,now);
    const blast=t.bursts.at(-1),push=near.hit.missilePush;
    ok(blast.r===86&&blast.struck.join()==='1'&&blast.pushed.join()==='2,3','separate direct and wave outcomes');
    ok(target.hit.flip-target.hit.flipAt===5000&&!target.hit.missilePush,'direct hit cannot take pressure too');
    ok(push.dx>far.hit.missilePush.dx*-1&&far.hit.missilePush.dx<0&&Math.abs(push.dy)<1e-5&&push.at<far.hit.missilePush.at,
      'outward distance falloff and a nearer arrival');
    ok(!near.hit.flip&&!near.guardUntil&&!t.raceEffects(near,0).locked,'mild push preserves controls');
    ok(!shielded.shield.roll&&shielded.hit.blockAt===now&&!shielded.hit.missilePush,'roll cage intercepts wave');
    target.hit={};target.guardUntil=0;target.shield.roll=now+3000;target.x=x;target.y=y;target.z=0;
    g.cars=[source,target];
    t.detonate(shot,now+1);
    ok(target.hit.blockAt===now+1&&!target.hit.flip&&!target.hit.missilePush,'roll cage intercepts direct hit once');
    target.x=x+38;t.detonate(shot,now+2);
    ok(!target.hit.flip&&target.hit.missilePush?.dx>0,'dodging the direct hit leaves only a mild wave');

    const car=t.makeCar(0,{vIdx:0,isMe:false}),peer=t.makeCar(1,{id:'test-peer',isRemote:true});
    const place=c=>Object.assign(c,{x,y,z:0,ang:point.ang,spIdx:24,vx:0,vy:0,inGas:false,inBrk:false});
    g.cars=[place(car),place(peer)];g.mySlot=0;
    const snapshot=(rev,hit)=>({gear:{rev,cars:[[[],hit,{},0,0,0],[[],hit,{},0,0,0]],
      traps:[],drops:[],next:1}});
    const flat={...tr,surfaceH:()=>0,waterPools:[],washboards:[],muds:[],sandZones:[],iceZones:[],gravelZones:[],nearbyRails:new Map()};
    const record=JSON.parse(JSON.stringify({missilePush:push}));
    t.restoreGear(snapshot(7100,record),true);
    for(let frame=1;frame<=15;frame++)t.stepCarPhysics(car,flat,.016,push.at+16*frame);
    const partial=car.x-x;
    t.restoreGear(snapshot(7101,record));t.restoreGear(snapshot(7099,{}));
    for(let frame=16;frame<=38;frame++)t.stepCarPhysics(car,flat,.016,push.at+16*frame);
    ok(partial>0&&partial<push.dx&&Math.abs(car.x-x-push.dx)<1e-5,'serializing and replaying restores remaining movement without doubling');
    const stamp=performance.now(),netX=Math.round((x+push.dx)*10)/10;
    peer.x=netX;peer.y=Math.round(y*10)/10;
    t.applyNetPacket([1,1,netX*10,peer.y*10,0,0,point.ang*100,0,0,0,1,0,0,24,0,0,1],stamp,'test-peer');
    t.stepRemoteInterp(peer,tr,.016,stamp);
    ok(peer.netBuf.length===1&&Math.abs(peer.x-netX)<1e-5,'remote view consumes reported movement without adding a second wave');
    return {directMs:5000,near:Math.hypot(push.dx,push.dy),far:Math.hypot(far.hit.missilePush.dx,far.hit.missilePush.dy)};
  }"""),flush=True)
 finally:ctx.close()

def rooms(b):
 for access in ['public','named','hidden']:
  ch,h=visit(b,mode='multi');cg,g=visit(b,mode='multi')
  title='QA '+suffix+' '+access
  try:
   h.locator('#btnMpCreate').click();h.select_option('#roomAccess',access);h.select_option('#roomRule','items')
   if access!='hidden':h.fill('#roomTitle',title)
   if access=='named':h.fill('#roomPin','7542')
   h.click('#roomContinue');h.locator('.lpr-prof input').fill('Test Host');h.locator('.lpr-sheet .lpr-btn.go').click()
   h.wait_for_function('window.LpRoomsUI?.room()?.isHost')
   code=h.evaluate('LpRoomsUI.room().code');assert h.evaluate("LpRoomsUI.room().state().opts.access")==access
   g.click('#browseRooms')
   if access=='public':
    g.locator('#roomRows button',has_text=title).wait_for(timeout=22000)
    g.select_option('#roomFilter','clean');g.wait_for_timeout(1200);assert not g.locator('#roomRows button',has_text=title).count()
    g.select_option('#roomFilter','items')
   elif access=='named':
    g.wait_for_timeout(1000);assert not g.locator('#roomRows button',has_text=title).count()
    g.fill('#searchTitle',title);g.click('#findPrivate')
   else:
    g.wait_for_timeout(1000);g.locator('#raceRooms .room-close').click();g.click('#btnMpJoin');g.locator('.lpr-cells input').fill(code)
    if not args.live:
     # A slow lobby discovery must never block direct six-character admission.
     g.evaluate("()=>{window.discoveryCalls=0;LpRooms.resolve=async()=>{discoveryCalls++;return {kind:'none'};};}")
   if access!='hidden':g.locator('#roomRows button',has_text=title).click(timeout=22000)
   g.locator('.lpr-prof input').fill('Test Guest');g.locator('.lpr-sheet .lpr-btn.pri.wide').click()
   if access=='named':
    pin=g.locator('.lpr-sheet .lpr-cells input').last;pin.fill('1111');g.wait_for_timeout(1300);assert not g.evaluate("!!window.LpRoomsUI?.room()")
    g.locator('.lpr-sheet .lpr-cells input').last.fill('7542')
   g.wait_for_function("!!window.LpRoomsUI?.room()?.me",timeout=18000)
   if access=='hidden' and not args.live:assert g.evaluate('discoveryCalls===0 && LpRoomsUI.room().code')==code
   for w,hgt in [(844,390),(390,844)]:
    g.set_viewport_size({'width':w,'height':hgt});g.wait_for_function('code=>__offroad.CAM.w>__offroad.CAM.h && LpRoomsUI.room()?.code===code',arg=code)
   g.locator('.lpr-ft .lpr-btn.go').click();h.locator('.lpr-ft .lpr-btn.go:enabled').click()
   for p in [h,g]:p.wait_for_function("__offroad.G.screen==='race' && __offroad.G.rule==='items'",timeout=30000)
   if access=='public':
    if not args.live:
     h.evaluate("()=>{const {G:g,test:t}=__offroad;g.cars[0].bag=['spin'];g.cars[1].bag=['baffle'];t.gearSave();}")
     g.wait_for_function("__offroad.G.cars[1].bag[0]==='baffle'");g.locator('#itemRack [data-slot="4"]').click()
     h.wait_for_function("__offroad.G.cars[1].shield.water>__offroad.test.raceClock()")
     assert h.evaluate("__offroad.test.useGear(__offroad.G.cars[0],0,'spin',1)")
     for page in [h,g]:
      page.wait_for_function("__offroad.G.cars[1].hit.blockAt>0&&!__offroad.G.cars[1].shield.water")
      assert not page.evaluate("Boolean(__offroad.G.cars[1].hit.spin)")
     print('Water cannon was intercepted once on host and guest.',flush=True)
     g.wait_for_timeout(550)
     h.evaluate("""()=>{const {G:g,test:t}=__offroad;g.cars[1].bag=['stun'];t.gearSave();}""")
     g.wait_for_function("__offroad.G.cars[1].bag[0]==='stun'");g.locator('[data-slot="0"]').click();g.wait_for_selector('#itemRack button.aim')
     g.evaluate("""()=>{const {G:g,CAM,proj}=__offroad,c=g.cars[0],p=proj(c.x,c.y,g.track.surfaceH(c.x,c.y,c.spIdx)+15);
      const cv=document.getElementById('cv'),r=cv.getBoundingClientRect(),x=CAM.ox+(p[0]-CAM.cx)*CAM.scale,y=CAM.oy+(p[1]-CAM.cy)*CAM.scale,rot=innerHeight>innerWidth;cv.dispatchEvent(new PointerEvent('pointerdown',{clientX:rot?r.right-y:r.left+x,clientY:rot?r.top+x:r.top+y}));}""")
     for p in [h,g]:p.wait_for_function("__offroad.G.cars[0].hit.stun>0 && !__offroad.G.cars[1].bag.includes('stun')",timeout=10000)
     clocks=lambda p:p.evaluate("__offroad.G.cars.map(c=>[c.hit.stunAt||0,c.hit.stun||0,c.guardUntil||0])")
     assert clocks(h)==clocks(g),'Every client must receive the same EMP draw and immunity deadlines'
     print('Host and guest agree on the EMP outcomes.',flush=True)
     h.wait_for_function("""()=>{const {G,test}=__offroad,c=G.cars[1];
       return (c.guardUntil||0)<=test.raceClock()&&!!test.impactPosition(c);}""")
     expected=h.evaluate("""()=>{const {G,test}=__offroad,c=G.cars[1],pos=test.impactPosition(c);
       test.detonate({k:'flip',src:0,dst:1,x:G.cars[0].x,y:G.cars[0].y,
         tx:pos.x-36,ty:pos.y,tk:pos.spIdx},test.raceClock());
       test.gearSave();return c.hit.missilePush;}""")
     assert expected and expected['dx']>0
     g.wait_for_function("""at=>__offroad.G.cars[1].hit.missilePush?.at===at""",arg=expected['at'])
     assert g.evaluate("__offroad.G.cars[1].hit.missilePush")==expected and not g.evaluate("Boolean(__offroad.G.cars[1].hit.flip)")
     print('Host and guest agree on the missile pressure receipt.',flush=True)
    # Keep the host active; the guest's auto-gas is not human input.
    for _ in range(11):h.keyboard.press('ArrowLeft');h.wait_for_timeout(2850)
    h.wait_for_function('__offroad.G.cars[1].retired===true');assert not h.evaluate('__offroad.G.cars[0].retired')
    g.wait_for_function('__offroad.G.cars[1].retired')
    if not args.live:
     h.evaluate("()=>{const c=__offroad.G.cars[0];__offroad.test.checkLeases(__offroad.test.raceClock()+21000);}")
     for p in [h,g]:p.wait_for_function("__offroad.G.screen==='result'")
     h.select_option('#nextRule','clean');g.wait_for_function("document.querySelector('#nextRule').value==='clean'")
     h.locator('#btnResNext').click();g.wait_for_function("__offroad.G.screen==='race' && __offroad.G.rule==='clean'",timeout=18000)
     assert g.evaluate('__offroad.G.pickups.length')==0
   if access in ['named','hidden'] and not args.live:
    away,active=(g,h) if access=='named' else (h,g)
    slot=away.evaluate('__offroad.G.mySlot')
    away.evaluate('__offroad.test.driverVisibility(true)')
    assert not away.locator('#soloResume').is_visible()
    for i in range(29 if access=='hidden' else 5):
     active.keyboard.press('ArrowRight');active.wait_for_timeout(2200)
     if access=='hidden' and i in (4,10,24):
      assert not away.evaluate('__offroad.G.cars[__offroad.G.mySlot].retired') and away.evaluate('__offroad.K.isHost===true')
    for p in [h,g]:p.wait_for_function('slot=>__offroad.G.cars[slot].retired',arg=slot)
    if access=='hidden':
     g.wait_for_function('__offroad.K.isHost===true',timeout=14000)
     assert g.evaluate('!__offroad.G.cars[__offroad.G.mySlot].retired')
   print('PASS room',access,flush=True)
  except Exception:
   if not args.live:
    for page in [h,g]:print('Room diagnostic',page.evaluate('[__offroad.test.dirs(),__offroad.test.gearStatus]'),page.locator('.lpr-sheet').all_inner_texts(),page.url,flush=True)
   raise
  finally:
   for p in [g,h]:
    try:p.evaluate('()=>window.LpRoomsUI?.room()?.close()')
    except Exception:pass
   cg.close();ch.close()
def hosting(b):
 ch,h=visit(b,mode='multi');cg=None
 try:
  h.click('#btnMpCreate');h.select_option('#roomAccess','hidden');h.click('#roomContinue')
  h.locator('.lpr-prof input').fill('Host policy QA');h.locator('.lpr-sheet .lpr-btn.go').click()
  h.wait_for_function('window.LpRoomsUI?.room()?.isHost')
  code=h.evaluate('LpRoomsUI.room().code')
  h.evaluate("window.r=LpRoomsUI.room();r.offroadLobbyStatus();r._lobbyVisibility(true);r._H.lobbyLease.away=Date.now()-295000;r._lobbyCheck(Date.now());")
  assert h.evaluate('r.isHost&&!r._left&&r.offroadLobbyStatus().away')
  h.evaluate("r._lobbyVisibility(false);r._save()");h.reload(wait_until='domcontentloaded',timeout=60000)
  h.wait_for_function('c=>window.LpRoomsUI?.room()?.isHost&&LpRoomsUI.room().code===c',arg=code,timeout=25000)
  cg,g=visit(b,mode=None)
  # Visit the real short-link entry while the host browser is genuinely frozen.
  from urllib.parse import urlsplit
  invite=urlsplit(h.evaluate('LpRoomsUI.room().inviteUrl()'))
  if not args.live:g.route('**/r/*',lambda route:route.fulfill(body=(public/'lobby/index.html').read_bytes(),content_type='text/html; charset=utf-8'))
  cdp=h.context.new_cdp_session(h);h.evaluate('()=>{const r=LpRoomsUI.room();r._lobbyVisibility(true);window.qaSend=r._rawSend;r._rawSend=()=>{};}');cdp.send('Page.setWebLifecycleState',{'state':'frozen'})
  try:
   g.goto(origin+invite.path+'?'+invite.query+'#'+invite.fragment,wait_until='domcontentloaded',timeout=60000)
   g.wait_for_url('**/games/offroad/**',timeout=22000)
   g.click('#guideDone')
   assert g.locator('#menuOv').get_attribute('data-entry')=='multi'
   g.locator('.lpr-prof input').fill('Successor');g.locator('.lpr-sheet .lpr-btn.go.wide,.lpr-sheet .lpr-btn.pri.wide').first.click()
   g.wait_for_function("() => [...document.querySelectorAll('.lpr-msg,.lpr-card .tt')].some(x=>/메신저|reconnecting automatically/i.test(x.textContent))",timeout=55000)
  finally:cdp.send('Page.setWebLifecycleState',{'state':'active'})
  h.evaluate('()=>{const r=LpRoomsUI.room();r._rawSend=window.qaSend;r._lobbyVisibility(false);r._sendHello();}')
  g.wait_for_function('c=>window.LpRoomsUI?.room()?.code===c',arg=code,timeout=50000)
  print('PASS signed invite waits for frozen host, admits guest on return without retyping',flush=True)
  g.wait_for_function('!!window.LpRoomsUI.room()');g.locator('.lpr-ft .lpr-btn.go').click()
  h.wait_for_function('LpRoomsUI.room().roster().some(m=>m.rd)')
  h.evaluate("""()=>{const r=window.r=LpRoomsUI.room();r._lobbyCheck(Date.now());const q=r._H.lobbyLease;q.act=q.waiting=Date.now()-245000;r._save();}""")
  h.locator('#offroadLease button:visible').click()
  assert h.evaluate('r.offroadLobbyStatus().left>285000')
  # Repeated guest ready/unready and roster updates never extend the host deadline.
  h.evaluate("window.anchor=r._H.lobbyLease.act");g.locator('.lpr-ft button[aria-pressed=true]').click();g.locator('.lpr-ft button[aria-pressed=false]').click()
  assert h.evaluate('r._H.lobbyLease.act===anchor')
  h.evaluate("r._H.lobbyLease.act=r._H.lobbyLease.waiting=Date.now()-301000;r._lobbyCheck(Date.now());r._lobbyCheck(Date.now()+10);")
  g.wait_for_function('window.LpRoomsUI?.room()?.isHost',timeout=22000)
  g.wait_for_function('LpRoomsUI.room().roster().filter(m=>m.r==="player"&&m.c!=="off").length===0')
  assert g.evaluate('LpRoomsUI.room().code')==code
  print('PASS lobby grace, same code after reload, host warning/keep, churn and actual transfer',flush=True)
  g.evaluate("""()=>{const r=window.r=LpRoomsUI.room();r.offroadLobbyStatus();r._H.lobbyLease={act:Date.now()-721000,away:0,waiting:0};r._lobbyCheck(Date.now());}""")
  try:g.wait_for_function('r._left',timeout=20000)
  except Exception:
   print('expiry state',g.evaluate('()=>[r._left,r.isHost,r._S.phase,r.offroadLobbyStatus(),r._H?.lobbyLease,r.roster().map(m=>[m.r,m.c])]'),flush=True);raise
  assert g.evaluate('sessionStorage.getItem("lpr_host_"+r.code)===null && localStorage.getItem("lpr_host_bak_"+r.code)===null')
  g.reload(wait_until='domcontentloaded',timeout=65000);g.wait_for_function('!!window.LpRoomsUI');g.wait_for_timeout(2500);assert not g.evaluate('!!LpRoomsUI.room()')
  print('PASS expired empty room removed and not resurrected by refresh',flush=True)
 finally:
  for p0 in ([g,h] if cg else [h]):
   try:p0.evaluate('()=>window.LpRoomsUI?.room()?.close()')
   except Exception:pass
  if cg:cg.close()
  ch.close()

def capacity(b):
 ch,h=visit(b,mode='multi');guests=[]
 try:
  h.click('#btnMpCreate');h.select_option('#roomAccess','hidden');h.click('#roomContinue')
  h.locator('.lpr-prof input').fill('Capacity Host');h.locator('.lpr-sheet .lpr-btn.go').click()
  h.wait_for_function('window.LpRoomsUI?.room()?.isHost');code=h.evaluate('LpRoomsUI.room().code')
  for i in range(11):
   ctx=b.new_context();g=ctx.new_page();guests.append((ctx,g))
   g.route('**/offroad-qa-seat',lambda r:r.fulfill(content_type='text/html; charset=utf-8',body='<!doctype html><meta charset="utf-8"><title>QA network seat</title>'))
   g.goto(origin+'/offroad-qa-seat')
   for file in ['vendor/supabase.min.js','js/supabase-config.js','js/lpGames.js','js/lpRoomsCore.js']:g.add_script_tag(path=str(public/file))
   g.evaluate("""async ([code,i])=>{await LpRooms.ready();LpRooms.adapter({gameId:'offroad',seats:[2,12]});LpRooms.profile.set({nick:'Capacity '+i});window.seat=await LpRooms.join({code});await seat.intent('ready',true);}""",[code,i])
  h.wait_for_function('LpRoomsUI.room().state().roster.length===12')
  h.locator('.lpr-ft .lpr-btn.go:enabled').click()
  h.wait_for_function("__offroad.G.screen==='race' && __offroad.G.cars.length===12",timeout=35000)
  for _,g in guests:g.wait_for_function('seat.state().game?.racers?.length===12')
  assert h.evaluate('__offroad.G.cars.every(c=>!c.isBot)');print('12 independent network identities admitted, readied and received the same race start.',flush=True)
 finally:
  try:h.evaluate('()=>window.LpRoomsUI?.room()?.close()')
  except Exception:pass
  for ctx,_ in guests:ctx.close()
  ch.close()

try:
 with sync_playwright() as pw:
  b=pw.chromium.launch(channel='chrome',args=['--mute-audio','--disable-background-timer-throttling','--disable-backgrounding-occluded-windows'])
  if not (args.live or args.rooms or args.capacity or args.hosting):
   solo_opponents(b);local(b);personal_pickups(b);missile_pressure(b);airlift_item(b);water_puddle(b);camera_rules(b)
  if args.hosting:hosting(b)
  if args.capacity:capacity(b)
  if args.rooms or args.live:rooms(b)
  assert not errors,errors
  b.close()
finally:server.shutdown();server.server_close()
