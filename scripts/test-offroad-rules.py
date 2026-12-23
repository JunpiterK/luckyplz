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
args.add_argument('--game',default='',help='test another copy of the game file')
args.add_argument('--only',default='',help='comma separated test names from the default list')
args=args.parse_args()
server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(base['LocalFiles'],directory=str(public)))
threading.Thread(target=server.serve_forever,daemon=True).start()
origin='https://luckyplz.com' if args.live else 'http://127.0.0.1:'+str(server.server_port)
suffix=uuid.uuid4().hex[:9]
errors=[]
def visit(b,land=False,mode='solo',compare=False):
 """compare: this test compares frames, so the race canvas stays in memory from the start. Otherwise Chrome
 moves it off the graphics card after a few read-backs, and the two resample a picture differently."""
 ctx=b.new_context(viewport={'width':844 if land else 390,'height':390 if land else 844},is_mobile=True,has_touch=True,locale='ko-KR',reduced_motion='reduce')
 ctx.add_init_script("try{localStorage.setItem('offroad.itemControls.v1','1')}catch(_){}")  # the item picture has its own test (test-offroad-guide.py)
 if compare:ctx.add_init_script("""{const real=HTMLCanvasElement.prototype.getContext;
   HTMLCanvasElement.prototype.getContext=function(kind,options){
     return real.call(this,kind,kind==='2d'&&this.id==='cv'?{...options,willReadFrequently:true}:options);};}""")
 p=ctx.new_page();p.set_default_timeout(14000)
 if not args.live:
  src=(Path(args.game) if args.game else base['GAME']).read_text('utf8').replace('window.__offroad = {','window.__offroad = {test:{driverVisibility,makeCar,placeGrid,stepAI,stepCarPhysics,resetRoundRules,checkLeases,raceClock,chooseItem,useGear,raceTick,grantPickup,syncBag,gearSave,impact,detonate,raceEffects,creditStop,drawItemFlight,drawTraps,drawTruck3D,art:ItemArt,get bursts(){return bursts},get traps(){return traps},dirs:()=>({adReady,adBusy,adAt,adKey,adRoom:!!adRoom,ad:adChan?.state,mode:K?.S()?.opts?.access,hostSig:adRoom?._hostPk===adRoom?._rpk?.sig,browseReady,browse:browseChan?.state,field:Object.values(browseChan?.presenceState()||{}).flat().map(x=>[Object.keys(x),x.card?.title]),hfield:Object.keys(adChan?.presenceState()||{}),msg:document.getElementById("roomMsg").textContent}),get shots(){return missiles},get gearStatus(){return [gearRev,gearSeen,G.screen,G.mySlot,G.cars.map(c=>[c.slot,c.bag,c.hit.stun,c.shield,c.retired,c.useAt,c.bagUseRev])]},leases:()=>leases},')
  src=src.replace('test:{driverVisibility','test:{truckArtJobs,get castShadows(){return castShadows},markControl,netLag,RTC,goldTarget,driverGone,launchItemShot,applyJackPose,jackEscape,gearReady,blockImpact,counterOpportunity,autoAttackTarget,shakeMissiles,landingGrace,lockEmps,aimAhead,noteMotion,calloutDodges,retargetShots,inRace,crossedLine,canTarget,canReceiveImpact,shotFlight,previewAim,botShotTarget,empStandIn,bagSlotIndices,itemInventoryRow,spawnCatchupGold,spawnPickup,restockPublicGold,catchupSite,rollPickupKind,updateCatchupRally,isRallySupply,'
    'queueGuestPickup,settleGuestPickups,pickupVisibleFor,truckFootprints,isStationCrate,stationRestocking,supplyKindForLap,canCollectDrop,canReachPickup,drawPickup,drawCrateBreak,ITEM_KEYS,airJetMist,airliftWash,trapPressSite,'
    'render,gearPoint,bakeToView,drawLocalDriverRing,view:VIEW,checkPickups,useBotGear,applyNetPacket,stepRemoteInterp,impactPosition,playMissileAudio,drawMissileBlast,drawDistantImpact,drawPuddleSpray,emitPuddleDrops,cameraAngle,viewDepth,TRUCK_DRAW_SCALE,restoreGear,get pickupEffects(){return pickupEffects},get puddles(){return puddles},driverVisibility')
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
  views=p.locator('#raceViews')
  assert views.locator('button:visible').evaluate_all('bs=>bs.map(b=>b.dataset.view)')==['whole','follow','close']
  assert views.locator('[aria-pressed="true"]').get_attribute('data-view')=='follow'
  nitro=p.evaluate('__offroad.G.cars[0].nitro')
  for mode,key in [('whole','Space'),('close','Enter'),('close','Space'),('follow',None)]:
   button=views.locator(f'button[data-view="{mode}"]')
   if key:button.press(key)
   else:button.click()
   p.wait_for_function('mode=>__offroad.CAM.mode===mode',arg=mode)
   assert views.locator('[aria-pressed="true"]').get_attribute('data-view')==mode
  assert not p.locator('#raceOptions').evaluate('d=>d.open')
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
  p.emulate_media(reduced_motion='no-preference')
  p.evaluate("""()=>{const {CAM,test:t}=__offroad,overview=CAM.scale;
    document.querySelector('#raceViews [data-view="close"]').click();
    t.render(performance.now());
    if(CAM.mode!=='close'||CAM.scale<overview*2.5)throw Error('close view did not apply on the first frame');
    document.querySelector('#raceViews [data-view="whole"]').click();
    t.render(performance.now());
    if(Math.abs(CAM.scale-overview)>1e-8)throw Error('overview did not apply on the first frame');
  }""")
  p.emulate_media(reduced_motion='reduce')
  for w,h in [(390,844),(844,390)]:
   p.set_viewport_size({'width':w,'height':h});p.wait_for_timeout(150)
   p.evaluate("""()=>{const {G:g,CAM:cam,test:t}=__offroad,me=g.cars[0],v=g.cars[1];
    g.cars=[me,v];g.pickups=[];v.bag=[];g.roundView=null;const tr=g.track,cv=document.querySelector('#cv');
    const frame=()=>t.render(performance.now()),ok=(v,m)=>{if(!v)throw Error(m)};
    const ready=k=>{me.bag=[k];me.useAt=0;v.hit={};v.shield={};v.guardUntil=0;t.shots.splice(0);t.puddles.splice(0);t.syncBag();};
    const pose=(c,i)=>Object.assign(c,{x:tr.sp[i].x,y:tr.sp[i].y,spIdx:i,ang:tr.sp[i].ang,z:0,vx:0,vy:0});
    const tap=(car=v)=>{const q=t.gearPoint(car,15),[x,y]=t.bakeToView(q[0],q[1]),r=cv.getBoundingClientRect(),rot=innerHeight>innerWidth;
      cv.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,clientX:rot?r.right-y:r.left+x,clientY:rot?r.top+x:r.top+y}));frame();};
    const choose=mode=>{const b=document.querySelector('#raceViews [data-view="'+mode+'"]');b.click();frame();
      ok(b.getAttribute('aria-pressed')==='true','selected camera '+mode);};
    pose(me,100);pose(v,104);frame();const whole=cam.scale;
    const shown=(mode,scale)=>cam.mode===mode&&Math.abs(cam.scale-scale)<1e-8;
    const bare=()=>!document.querySelector('#itemRack .quick-pending,#itemRack .aim,#itemRack [aria-pressed]');
    ready('stun');ok(shown('whole',whole)&&bare(),'full-course player stays put and the rack has no aim state');
    const emp=document.querySelector('[data-item="stun"]');
    ok(emp.title==='EMP탄'&&emp.getAttribute('aria-label').includes('EMP탄'),'accessible EMP slot in the attack row');
    tap();ok(!t.shots.length&&me.bag[0]==='stun'&&shown('whole',whole),'tapping the canvas never fires a weapon or moves the camera');
    document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));frame();ok(me.bag[0]==='stun'&&shown('whole',whole),'Escape does nothing for items');
    choose('follow');const follow=cam.scale;
    ok(cam.mode==='follow'&&follow>whole*1.6,'manual follow on the first frame');
    choose('close');const close=cam.scale;
    ok(cam.mode==='close'&&close>follow*1.5,'manual close framing on the first frame');
    const reach=Math.hypot(me.x-v.x,me.y-v.y);
    for(const mode of ['whole','follow','close']){
      choose(mode);const scale=cam.scale;
      for(const k of ['flip','stun','spin']){
        for(const how of ['click','key']){
          ready(k);
          if(how==='click')document.querySelector('[data-slot="0"]').click();
          else window.dispatchEvent(new KeyboardEvent('keydown',{code:'Digit1'}));
          frame();const shot=t.shots.at(-1);
          ok(shown(mode,scale)&&!me.bag.length&&bare(),'one press fires '+k+' by '+how+' without touching the '+mode+' view '+[cam.mode,cam.scale,scale]);
          if(k==='spin'&&reach>320)ok(!t.shots.length&&t.puddles.length===1,'out-of-range water leaves a puddle in '+mode+' view');
          else ok(shot?.k===k&&shot.dst===v.slot,'single press '+k+' hits the only rival in '+mode+' view');
        }
      }
      for(const k of ['oil','spike']){
        me.bag=[k];me.useAt=0;t.syncBag();const count=t.traps.length;
        if(k==='oil')document.querySelector('[data-slot="0"]').click();
        else window.dispatchEvent(new KeyboardEvent('keydown',{code:'Digit1'}));
        frame();const trap=t.traps.at(-1);
        ok(shown(mode,scale)&&!me.bag.length&&t.traps.length===count+1&&trap.k===k&&trap.x===me.x&&trap.y===me.y&&bare(),'single press places '+k+' in '+mode+' view');
      }
    }
    // Rivals carry no target ring: the canvas holds nothing a press could aim at.
    ready('flip');choose('whole');frame();ok(shown('whole',whole)&&me.bag[0]==='flip','selecting the overview leaves the weapon in the bag');
    choose('whole');ok(shown('whole',whole),'close returns to full course');
   }""")
  print('Three zoom levels, saved close view, keyboard controls and one-press weapons (camera never changes) passed in portrait and landscape.',flush=True)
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
     g.pickups=[drop(901,'medkit',76),drop(902,'baffle',84),drop(903,'ground',120)];
     const pulls=()=>t.pickupEffects.filter(e=>e.slot===car.slot&&e.magnetic&&e.x===g.pickups[0].x).length;
     car.bag=['magnet','oil','seal','rally','ground'];tap();t.checkPickups();t.checkPickups();
     check(car.bag.join()==='oil,seal,rally,ground,medkit'&&!g.pickups[0].alive&&g.pickups[1].alive,'magnet collects once into the one free support slot');
     check(pulls()===1,'one pull animation starts at the collected magnetic crate');
     car.bag=[];car.z=25;t.checkPickups();check(g.pickups[1].alive,'airborne magnet leaves the pickup');
     car.z=0;t.checkPickups();check(car.bag.join()==='baffle'&&g.pickups[2].alive,'ground range reaches the other lane');
     car.hit.magnetAt-=4100;g.pickups=[drop(904,'medkit',76)];t.checkPickups();
     check(g.pickups[0].alive,'distant pickup stays after magnet expires');
     g.pickups=[];car.bag=['jumpjack','jumpjack'];car.useAt=0;tap();
     const now=t.raceClock(),tick=frame=>t.stepCarPhysics(car,road,1/60,now+frame*1000/60);
     for(let i=1;i<=14;i++)tick(i);
     check(car.z>16&&car.bag.join()==='jumpjack','spring jack clears road traps');
     car.useAt=0;tap();check(car.bag.length===1,'airborne tap keeps second jack');
     const trap={id:99001,k:'spike',owner:'other',x:car.x,y:car.y,sp:car.spIdx,ang:car.ang,arm:0,end:now+9000,victims:[]};
     t.traps.push(trap);t.raceTick(.016);check(!trap.victims.length&&!car.hit.spike,'airborne car cleared the armed spike');
     for(let i=15;i<=140;i++)tick(i);
     check(car.z===0&&car.vz===0&&!car.jackLeap,'spring leap lands using car physics and ends the leap');
     trap.x=car.x;trap.y=car.y;t.raceTick(.016);check(car.hit.spike>now,'ground contact can hit the same spike after landing');
   }finally{
     const i=t.traps.findIndex(v=>v.id===99001);if(i>=0)t.traps.splice(i,1);
     Object.assign(g,original);t.syncBag();
   }
 }""")
 print('Pickup magnet range, capacity, expiration and spring-jack takeoff, trap clearance and landing passed.',flush=True)

def check_airlift_jets(p):
 settled_canvas(p)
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
 ctx,p=visit(b,compare=True)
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
      car.bag=['airlift','airlift','jumpjack'];tap(4);
      check(car.bag.join()==='airlift,jumpjack','rack consumes one hover unit');
      t.grantPickup(car,{kind:'medkit',x:car.x,y:car.y,k:car.spIdx});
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
      check(t.impact(car,'stun',t.raceClock()),'a stop applied directly still reaches a hovering car');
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
   const shields=['baffle','ground','seal','tread'];
   const reset=k=>{
     Object.assign(me,{bag:[k,...shields.filter(shield=>shield!==k).slice(0,2)],hit:{},shield:{},useAt:0,guardUntil:0});
     Object.assign(rival,{hit:{},shield:{},useAt:0,guardUntil:0});
     t.shots.length=0;t.syncBag();
   };
   try{
     G.cars=[me,rival];
     for(const car of G.cars)Object.assign(car,{x:line.x,y:line.y,ang:line.ang,spIdx:30,z:0,vx:0,vy:0});
     for(const [attack,shield,channel,flight] of [['flip','baffle','water',620],['stun','ground','pulse',1000],['spin','baffle','water',260]]){
       reset(shield);rival.bag=[attack];
       ok(!ready()&&t.useGear(rival,0,attack,0),'launch against player: '+attack);
       const shot=t.shots.at(-1);
       ok(shot.end-shot.at===flight&&ready()===shield,'available matching shields highlighted during flight: '+attack);
       ok(!t.counterOpportunity(me,shield,shot.end),'highlight ends at impact deadline');
       shot.dst=1;ok(!ready(),'another vehicle is the target');shot.dst=0;
       const button=document.querySelector('#itemRack [data-item="'+shield+'"]');
       t.syncBag();ok(button.getAttribute('aria-label').includes('지금 대응 가능'),'accessible counter prompt');button.click();
       ok(!me.bag.includes(shield)&&me.shield[channel]>now&&!ready(),'highlighted button arms one matching shield');
       t.detonate(shot,shot.end);
       ok(!me.hit[attack]&&(shield==='baffle'?me.shield.water-me.hit.baffleAt===5000:me.shield[channel]>shot.end),'shot absorbed, and the shield stays armed for its whole time');
     }
     for(const [effect,shield,channel] of [['spin','baffle','water'],['oil','tread','grip'],['spike','seal','tread']]){
       reset(shield);ok(t.impact(me,effect,t.raceClock())&&ready()===shield,'active effect highlights its recovery item');
       document.querySelector('#itemRack .counter-ready').click();
       ok(!me.hit[effect]&&!ready()&&(shield==='baffle'?me.shield.water-me.hit.baffleAt===5000:me.shield[channel]>t.raceClock()+10000),'matching shield clears '+effect+' and stands guard for its full time');
     }
     reset('baffle');me.bag=['baffle','ground','seal'];rival.bag=['flip'];
     ok(t.useGear(rival,0,'flip',0)&&ready()==='baffle','only the defense shield can counter a missile');
     document.querySelector('#itemRack [data-item="baffle"]').click();
     const expiry=me.shield.water,at=me.hit.baffleAt,shot=t.shots.at(-1);
     ok(expiry-at===5000&&!ready(),'armed shield suppresses a redundant counter hint');
     for(const offset of [620,1300,2000]){
       t.detonate(shot,at+offset);
       ok(me.hit.baffleBlockAt===at+offset&&!me.hit.flip&&!me.hit.missilePush&&me.shield.water===expiry,'dome survives repeat missile hits');
     }
     for(const effect of ['oil','spike','stun']){
       me.hit={baffleAt:at};me.guardUntil=0;
       ok(t.impact(me,effect,at+2200)&&me.hit[effect]>at+2200&&me.shield.water===expiry,'dome admits '+effect);
     }
     me.hit={baffleAt:at};me.guardUntil=0;
     ok(!t.impact(me,'spin',expiry-1)&&t.impact(me,'spin',expiry),'water hits resume at exactly the expiry');
   }finally{G.cars=original;t.shots.splice(0,t.shots.length,...priorShots);t.syncBag();}
 }""")

def settled_canvas(p):
 """Truck photographs arrive while the race runs. Compare frames only after the last one is in."""
 p.wait_for_function('__offroad.test.castShadows')
 p.evaluate('Promise.all([...__offroad.test.truckArtJobs.values()].map(j=>j.work))')

def check_splash_dome(p):
 settled_canvas(p)
 p.evaluate("""()=>{const {G,proj,test:t}=__offroad,road={...G.track,surfaceH:()=>0};
   const ctx=document.getElementById('cv').getContext('2d'),now=t.raceClock(),size=200,cx=100,ground=148;
   const frame=(c,expiry)=>{
     c.shield.water=expiry;const [x,y]=proj(c.x,c.y,0);
     ctx.save();ctx.setTransform(1,0,0,1,cx-x,ground-y);ctx.fillStyle='#171719';ctx.fillRect(x-cx,y-ground,size,size);
     t.drawTruck3D(c,road,1.5);ctx.restore();
     return ctx.getImageData(0,0,size,size).data;
   };
   const check=(s,m)=>{if(!s)throw Error(m)};
   for(const remote of [false,true]){
     const c=Object.assign(t.makeCar(remote?1:0,{isMe:!remote,isRemote:remote,vIdx:2}),{x:810,y:540,spIdx:30,ang:.3});
     c.hit.baffleAt=now-600;
     const tops=[];
     for(const z of [0,36]){
       c.z=z;const base=frame(c,0),dome=frame(c,now+4400),ended=frame(c,now-1);
       let left=0,right=0,rim=0,top=size,count=0;
       for(let i=0;i<base.length;i+=4){
         check(base[i]===ended[i]&&base[i+1]===ended[i+1]&&base[i+2]===ended[i+2],'expired dome should leave no pixels');
         if(dome[i+1]-base[i+1]<22||dome[i+2]-base[i+2]<22)continue;
         const x=i/4%size,y=Math.floor(i/4/size);count++;top=Math.min(top,y);
         if(x<cx-14)left++;if(x>cx+14)right++;if(y>=ground)rim++;
       }
       const rise=proj(c.x,c.y,0)[1]-proj(c.x,c.y,z)[1];
       check(count>160&&left>18&&right>18&&rim>24&&top<ground-rise-8,'visible dome spans roof, both sides and road rim: '+[remote,z,count,left,right,rim,top,rise]);
       tops.push(top);
     }
     check(tops[1]<tops[0]-6,'dome roof follows the rising truck: '+tops);
   }
 }""")
 print('Local and remote splash domes cover grounded and rising trucks, meet the road and disappear at expiry.',flush=True)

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
        ok(t.rollPickupKind([base],[{kind:occupied,catchupSlot:1},{kind:gold,catchupSlot:0}],()=>0)===gold,'the public box is independent of private supply');
        ok(t.rollPickupKind([base],[{kind:occupied}],()=>0)===base,'one public gold box at a time');
      }
    }
    ok(t.rollPickupKind(['spin'],[],()=>0)==='spin','other supplies retain their normal variant');
    const cars=g.cars,drops=g.pickups,shotCount=t.shots.length;
    try{
      const [me,second,first]=g.cars=[0,1,2].map(slot=>t.makeCar(slot,{id:'gold-'+slot,isMe:slot===0}));
      g.cars.forEach((c,i)=>Object.assign(c,{x:250+450*i,y:460,rank:1,progress:.3+i*.1,team:null}));
      const full=['oil','seal','spin','baffle','stun','rally','flip','ground'];
      me.bag=full.slice();me.useAt=t.raceClock()+2000;
      let id=5100;
      const collect=(kind)=>{
        const drop={id:id++,kind,x:me.x,y:me.y,k:me.spIdx,alive:true};g.pickups=[drop];
        t.checkPickups();t.checkPickups();return drop;
      };
      const shot=(gold,k,expected)=>{
        const n=t.shots.length,drop=collect(gold),m=t.shots.at(-1);
        ok(!drop.alive&&t.shots.length===n+1&&m.gold&&m.k===k&&m.src===0&&m.dst===expected.slot,'shoot actual leader once at any distance');
        // Both follow their target at launch, so neither has a landing point yet.
        ok(m.tx==null&&m.ty==null&&m.tk==null&&m.end-m.at===(k==='stun'?1000:620),'normal flight, following its target');
        const receipt=t.pickupEffects.at(-1);
        ok(receipt.kind===gold&&receipt.targetSlot===expected.slot&&receipt.rack===-1,'instant pickup receipt');
        ok(me.bag.join()===full.join(),'all eight items remain after the automatic shot');
      };
      shot('goldFlip','flip',first);
      const missile=t.shots.at(-1),expiry=missile.at+5000;
      first.shield.water=second.shield.water=expiry;
      const originalX=second.x;second.x=first.x+38;
      t.detonate(missile,missile.end);
      ok(first.hit.baffleBlockAt===missile.end&&!first.hit.flip&&first.shield.water===expiry,'the five-second dome blocks a golden direct hit');
      ok(second.hit.baffleBlockAt===missile.end&&!second.hit.missilePush&&second.shield.water===expiry,'same golden explosion cannot shove a domed bystander');
      second.x=originalX;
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
      ok(!t.restockPublicGold(stock,now+13501,()=>0),'a station under a driver stays stable');
      site.x+=2000;
      ok(!t.restockPublicGold(stock,now+13499,()=>0),'restock has a 13.5 s cooldown');
      ok(t.restockPublicGold(stock,now+13501,()=>0)&&stock[0].kind==='goldFlip'&&stock[0].id!==site.id,'public gold returns on an existing station');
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
      // The rest is over at 16 s. Only the prize still on the track holds the next one back.
      ok(!t.spawnCatchupGold(g.pickups,now+16500),'only one live private prize');
      ok(!t.grantPickup(second,{...first,catchupUntil:now-1}),'expired claim cannot fire');
      second.progress=.58;
      ok(!t.grantPickup(second,first),'new leader cannot turn a private prize on second place');
      second.progress=.46;g.pickups=[];
      ok(!t.spawnCatchupGold(g.pickups,now+15999),'ordinary runaway interval of 16 s');
      ok(t.spawnCatchupGold(g.pickups,now+16000)&&g.pickups[0].catchupSlot===2,'next chaser gets the next prize');
      g.pickups=[];fast.progress=.8;fast.team=second.team='red';third.team='blue';
      ok(!t.spawnCatchupGold(g.pickups,now+26999),'large runaway interval of 11 s');
      ok(t.spawnCatchupGold(g.pickups,now+27000)&&g.pickups[0].catchupSlot===2,'only trailing opponents eligible in team race');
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


def catchup_rally(b):
 ctx,p=visit(b,land=True)
 try:
  p.select_option('#soloRule','items');p.click('#btnSoloStart')
  p.wait_for_function("__offroad.G.screen==='race'")
  p.evaluate("""()=>{const {G:g,test:t,COURSES,buildCourse,sampleWaterDepth}=__offroad,me=g.cars[g.mySlot];
    const ok=(v,msg)=>{if(!v)throw Error(msg)};
    const actual=buildCourse(COURSES.findIndex(c=>c.id==='splitcreek')),site=actual.rallySupplySite;
    ok(site&&site.k===377&&sampleWaterDepth(actual.waterPools,site.x,site.y)<.015,'pilot crate is on the actual dry outside line');
    const line=Array.from({length:100},(_,i)=>({x:i*100,y:0,ang:0,tx:1,ty:0,nx:0,ny:1}));
    const pilot={...actual,id:'splitcreek',N:100,sp:line,totalLen:10000,rallySupplySite:{x:8700,y:-42,k:87}};
    g.track=pilot;g.lapsTotal=3;t.resetRoundRules();g.pickups=[];
    const place=(c,k,progress,vx=110)=>Object.assign(c,{x:k*100,y:-42,spIdx:k,lap:1,cp:4,progress,vx,vy:0,ang:0,
      hit:{},shield:{},guardUntil:0,rallyUntil:0,z:0,repair:0,finished:false,retired:false});
    const make=(slot,k,progress,vx)=>place(t.makeCar(slot,{id:'rally-'+slot}),k,progress,vx);
    const lead=make(1,94,.80),second=make(2,93,.78),stall=make(3,84,.52,0),peer=make(4,82,.57);
    g.cars=[place(me,82,.58),lead,second,stall,peer];
    const full=['flip','spin','stun','oil','baffle','medkit','seal','rally'];me.bag=full.slice();peer.bag=full.slice();
    const base=Math.ceil(performance.now()),step=ms=>{elapsed=ms;return t.updateCatchupRally(t.raceClock())};let elapsed=0;
    Object.defineProperty(performance,'now',{configurable:true,value:()=>base+elapsed});
    const owned=c=>g.pickups.filter(p=>p.alive&&p.rallyOwnerSlot===c.slot);
    try{
      g.rule='clean';step(0);ok(!g.supply.rally,'clean race is not eligible');
      g.rule='items';me.team='red';step(200);ok(!g.supply.rally,'teams are not eligible');me.team=null;
      step(400);me.progress=.655;peer.progress=.644;me.spIdx=peer.spIdx=84;
      step(8200);ok(!owned(me).length,'eight seconds are required even with forward progress');
      const gold={...pilot.rallySupplySite,id:750000,kind:'goldFlip',catchupSlot:me.slot,catchupUntil:t.raceClock()+1000,alive:true};
      g.pickups.push(gold);step(8400);
      ok(!owned(me).length&&owned(peer).length===1,'own gold at the site delays rally while another driver can see their own pickup');
      g.pickups=g.pickups.filter(p=>p!==gold);step(8600);
      const [drop]=owned(me),[remoteDrop]=owned(peer);
      ok(drop&&remoteDrop&&drop.id!==remoteDrop.id&&drop.rallyLap===1&&remoteDrop.rallyLap===1,'distinct offers even with the first two drivers almost tied');
      ok(!owned(stall).length&&!owned(second).length&&!t.spawnCatchupGold(g.pickups,t.raceClock()),'standing still, close chasers, and gold keep their own rules');
      const ahead={...me,spIdx:86,lap:1,y:-42},bare=t.catchupSite(ahead,[]);
      const otherSite=t.catchupSite(ahead,[{...bare,rallyOwnerSlot:peer.slot}]);
      const protectedSite=t.catchupSite(ahead,[{...bare,rallyOwnerSlot:me.slot}]);
      ok(otherSite.x===bare.x&&otherSite.y===bare.y&&Math.hypot(protectedSite.x-bare.x,protectedSite.y-bare.y)>=36,
        'dynamic gold avoids its own visible rally pickup only');
      ok(t.pickupVisibleFor(drop,me)&&!t.pickupVisibleFor(drop,peer)&&!t.pickupVisibleFor(drop,null),'personal paint visibility excludes everyone else');
      ok(t.canCollectDrop(me,drop)&&!t.canCollectDrop(me,{kind:'rally'}),'full support row allows the instant offer but cannot store a regular boost');
      me.progress=.70;step(8800);ok(owned(me)[0]===drop,'catching up does not erase an offered crate');
      Object.assign(me,{x:drop.x,y:drop.y+72,spIdx:drop.k,vx:110});me.hit.magnetAt=t.raceClock();
      t.checkPickups();ok(drop.alive&&!me.rallyUntil,'a magnet cannot collect an outside-line reward');
      me.y=drop.y;me.vx=0;t.checkPickups();ok(drop.alive&&!me.rallyUntil,'parked trucks cannot collect the boost');
      me.vx=110;me.rallyUntil=t.raceClock()+70;t.checkPickups();ok(drop.alive,'an active rally cannot be extended by the crate');
      step(9000);t.checkPickups();
      ok(!drop.alive&&me.rallyUntil-t.raceClock()===10000&&me.bag.join()===full.join()&&t.pickupEffects.at(-1).rallyOwnerSlot===me.slot,
        'physical contact grants the existing boost immediately without touching stock');
      const stamped=me.hit.rallyAt;t.checkPickups();ok(me.hit.rallyAt===stamped,'the claim cannot be consumed twice');

      peer.isRemote=true;peer.pickupClaims=new Map();
      t.queueGuestPickup(peer,remoteDrop.id,2);ok(!peer.pickupClaims.size,'wrong lap is discarded');
      t.queueGuestPickup(peer,remoteDrop.id,1);ok(peer.pickupClaims.size===1&&remoteDrop.alive,'valid claim waits for position');
      const packet=[peer.slot,1,remoteDrop.x*10,remoteDrop.y*10,1100,0,0,0,0,0,1,4,10,remoteDrop.k,0,0,1,0];
      t.applyNetPacket(packet,performance.now(),peer.id);t.settleGuestPickups(peer);
      ok(!remoteDrop.alive&&peer.rallyUntil-t.raceClock()===10000&&peer.bag.join()===full.join(),'guest requires its signed driving position and receives the same boost');
      t.queueGuestPickup(peer,remoteDrop.id,1);ok(!peer.pickupClaims.size,'an old guest request cannot grant another boost');

      const saved=JSON.parse(JSON.stringify(g.supply));g.supply={};
      t.restoreGear({gear:{rev:123,cars:[],bursts:[],shots:[],traps:[],puddles:[],drops:[],next:g.nextPickupId,supply:saved}});
      me.progress=.60;me.spIdx=84;step(11400);me.progress=.67;step(19400);
      ok(g.supply.rally[me.slot].offeredLap===1&&!owned(me).length,'authoritative snapshot prevents reissuance after host recovery');
      me.lap=2;lead.lap=second.lap=2;lead.progress=1.81;second.progress=1.79;me.progress=1.62;
      step(19600);ok(owned(me)[0]?.rallyLap===2,'next lap allows one new offer');
      const passed=owned(me)[0];me.spIdx=89;step(19800);me.spIdx=84;step(20000);
      ok(!passed.alive&&!owned(me).length,'driving back after passing the crate cannot regenerate it');
      me.lap=3;lead.lap=second.lap=3;lead.progress=2.89;second.progress=2.87;me.progress=2.60;
      step(20200);ok(!owned(me).length,'the final ten percent cannot issue the late-lap crate');
      t.resetRoundRules();ok(!g.supply.rally,'new round clears old eligibility and offers');
    }finally{delete performance.now;}
  }""")
  print('Split creek rally supply: personal qualification, motion and contact, full rack, guest replay, host recovery, per-lap and final-stretch limits.',flush=True)
 finally: ctx.close()


def automatic_attack(b):
 ctx,p=visit(b,land=True)
 try:
  p.select_option('#soloRule','items');p.click('#btnSoloStart')
  p.wait_for_function("__offroad.G.screen==='race'")
  p.evaluate("""()=>{const {G:g,test:t}=__offroad,me=g.cars[g.mySlot],original=g.track;
    const ok=(value,msg)=>{if(!value)throw Error(msg);};
    const line=Array.from({length:original.N},(_,i)=>({x:0,y:i*20,ang:Math.PI/2,tx:0,ty:1,nx:-1,ny:0}));
    g.track={...original,N:line.length,totalLen:line.length*20,sp:line,nearbyRails:null,junction:null,
      sampleH:()=>0,surfaceH:()=>0,waterPools:[]};
    const pose=(c,y,progress,team)=>Object.assign(c,{x:0,y,progress,team,spIdx:Math.round(y/20),ang:Math.PI/2,
      vx:0,vy:0,z:0,hit:{},shield:{},guardUntil:0,finished:false,retired:false,useAt:0});
    const rival=(slot,y,progress,team='blue')=>pose(t.makeCar(slot,{id:'quick-rival-'+slot}),y,progress,team);
    const teammate=rival(1,420,.302,'red'), immediate=rival(2,460,.31), farther=rival(3,690,.335);
    const behind=rival(4,150,.272), nextBehind=rival(5,100,.267);
    g.cars=[pose(me,400,.30,'red'),teammate,immediate,farther,behind,nextBehind];g.pickups=[];
    const rack=()=>document.querySelector('#itemRack [data-slot="0"]');
    const bare=()=>!document.querySelector('#itemRack .quick-pending,#itemRack .aim,#itemRack [aria-pressed]');
    const others=[teammate,immediate,farther,behind,nextBehind];
    const reset=()=>{pose(me,400,.30,'red');pose(teammate,420,.302,'red');pose(immediate,460,.31,'blue');pose(farther,690,.335,'blue');
      pose(behind,150,.272,'blue');pose(nextBehind,100,.267,'blue');for(const c of others){c.isRemote=false;c.netBuf=[];}
      document.getElementById('toast').classList.remove('on');document.getElementById('toast').textContent='';};
    const equip=k=>{t.shots.splice(0);t.traps.splice(0);t.puddles.splice(0);me.bag=[k];me.useAt=0;t.syncBag();};
    const quick=k=>{equip(k);rack().click();ok(bare(),'a press leaves no aim or pending state '+k);};
    const noTarget='지금은 맞힐 수 있는 상대가 없습니다.',toastText=()=>document.getElementById('toast').textContent;
    reset();
    for(const k of ['flip','spin']){
      t.shots.splice(0);ok(t.autoAttackTarget(me,k,t.raceClock())===immediate,'autoAttackTarget names the nearest rank ahead '+k);
      quick(k);ok(t.shots.length===1&&t.shots[0].dst===immediate.slot&&t.shots[0].k===k&&!me.bag.length,'one press shoots the nearest rank ahead '+k);
      // The cooldown (450 ms) is shorter than a missile flight (620 ms): the next shot must not chase the same rival.
      ok(t.autoAttackTarget(me,k,t.raceClock())===farther,'a rival with a '+k+' already on its way is passed over');
    }
    // A missile or EMP in flight covers its rival for every weapon. A water jet in flight covers it only for water.
    equip('flip');rack().click();
    ok(t.autoAttackTarget(me,'stun',t.raceClock())===farther&&t.autoAttackTarget(me,'spin',t.raceClock()+400)===farther,'an incoming missile covers its rival for EMP and water too');
    equip('spin');rack().click();
    ok(t.autoAttackTarget(me,'flip',t.raceClock())===immediate,'an incoming water jet does not hold back a missile');
    t.shots.splice(0);immediate.hit.spin=t.raceClock()+3000;
    ok(t.autoAttackTarget(me,'spin',t.raceClock())===farther&&t.autoAttackTarget(me,'flip',t.raceClock())===immediate,'a rival that is already spinning is passed over by water only');
    immediate.hit={};
    // In a duel the second missile is kept while the first is still in the air, and fires once that one has landed.
    for(const c of others)if(c!==immediate)c.retired=true;
    equip('flip');me.bag=['flip','flip'];t.syncBag();rack().click();me.useAt=0;t.syncBag();rack().click();
    ok(t.shots.length===1&&me.bag.join()==='flip'&&toastText()===noTarget,'a duel keeps the second missile while the first is in flight');
    t.shots[0].done=true;me.useAt=0;t.syncBag();rack().click();
    ok(t.shots.length===2&&!me.bag.length&&t.shots[1].dst===immediate.slot,'the kept missile fires once the first has landed');
    for(const c of others)c.retired=false;reset();
    for(const [k,armMs] of [['spike',300],['oil',600]]){
      equip(k);me.bag=[k,k];t.syncBag();const x=me.x,y=me.y,sp=me.spIdx,at=t.raceClock();
      rack().click();const trap=t.traps.at(-1);
      ok(me.bag.join()===k&&trap?.k===k&&trap.x===x&&trap.y===y&&trap.sp===sp&&
        trap.at>=at&&trap.arm-trap.at===armMs&&!trap.flight,'one tap places '+k+' at the press location');
      t.chooseItem(0);rack().click();
      ok(t.traps.length===1&&me.bag.join()===k&&bare(),'immediate second input cannot spend the second '+k);
    }
    // A trap slot is independent of a missile slot: pressing it leaves the missile in the bag.
    equip('flip');me.bag.push('oil');t.syncBag();
    document.querySelector('#itemRack [data-slot="1"]').click();
    ok(me.bag.join()==='flip'&&t.traps.length===1&&!t.shots.length&&bare(),'a trap press places the trap and keeps the missile');
    // A habitual second press on a second identical missile inside the 450 ms input cooldown spends nothing.
    equip('flip');me.bag=['flip','flip'];t.syncBag();rack().click();
    ok(t.shots.length===1&&me.bag.join()==='flip'&&rack().disabled,'the first press fires and the slot waits out its cooldown');
    rack().click();t.chooseItem(0);window.dispatchEvent(new KeyboardEvent('keydown',{code:'Digit1'}));
    ok(t.shots.length===1&&me.bag.join()==='flip','a second press inside 450 ms spends nothing');
    me.useAt=0;t.syncBag();ok(!rack().disabled,'the slot opens again once the cooldown ends');
    rack().click();ok(t.shots.length===2&&!me.bag.length&&t.shots[0].dst===immediate.slot&&t.shots[1].dst===farther.slot,
      'the next press after the cooldown fires the second missile at the next rank');
    const remote=rival(6,520,.312);remote.netSession=2;
    const packet=[6,3,0,4000,0,1000,157,0,0,0,1,2,10,20,0,0,2];
    const clock=t.raceClock(),site=t.trapPressSite(remote,packet,clock-300,clock);
    ok(site&&site.x===0&&site.y===400&&site.at===clock-300&&remote.y===520,'verified guest press remains at its original pose');
    ok(!t.trapPressSite(remote,packet,clock-1600,clock)&&!t.trapPressSite(remote,packet,clock+500,clock)&&
      !t.trapPressSite(remote,[...packet.slice(0,16),1],clock,clock)&&!t.trapPressSite(remote,[5,...packet.slice(1)],clock,clock),
      'too old, future, old-session and other-seat trap coordinates are rejected');
    // Skipped candidates: finished, teammate (always), locked or guarded at arrival.
    reset();immediate.finished=true;quick('flip');ok(t.shots.at(-1)?.dst===farther.slot,'finished rivals are skipped');
    reset();ok(teammate.team===me.team&&t.autoAttackTarget(me,'flip',t.raceClock())===immediate,'a teammate directly ahead is passed over');
    reset();immediate.hit.flip=t.raceClock()+5000;quick('flip');ok(t.shots.at(-1)?.dst===farther.slot,'a flipped rival is skipped');
    reset();immediate.hit.stun=t.raceClock()+5000;quick('stun');ok(t.shots.at(-1)?.dst===farther.slot,'a stunned rival is skipped');
    reset();immediate.guardUntil=t.raceClock()+5000;quick('flip');ok(t.shots.at(-1)?.dst===farther.slot,'a rival in its recovery guard is skipped');
    reset();immediate.hit.flip=t.raceClock()+100;quick('flip');ok(t.shots.at(-1)?.dst===immediate.slot,'a lock that ends before the missile lands does not skip the rival');
    reset();immediate.y=800;quick('spin');ok(t.puddles.length===1&&!t.shots.length&&!me.bag.length,'out-of-range water uses wake puddle');
    // The leader shoots the nearest rank behind.
    reset();pose(me,400,.40,'red');
    ok(t.autoAttackTarget(me,'flip',t.raceClock())===farther,'the leader target is the nearest rank behind');
    quick('flip');ok(t.shots.length===1&&t.shots[0].dst===farther.slot&&!me.bag.length,'the leader fires the missile at the car right behind');
    farther.hit={};quick('spin');ok(t.shots.length===1&&t.shots[0].k==='spin'&&t.shots[0].dst===farther.slot&&!t.puddles.length,'leader water jets the car behind when it is within 320');
    farther.y=800;quick('spin');ok(t.puddles.length===1&&!t.shots.length&&!me.bag.length,'leader water leaves a puddle when the car behind is farther than 320');
    farther.y=690;farther.hit.flip=t.raceClock()+5000;quick('flip');ok(t.shots.at(-1)?.dst===immediate.slot,'the leader skips a locked car behind and takes the next');
    // EMP: nearest rank ahead even point-blank, the shooter is immune to its own blast, teammates are not.
    reset();me.vy=230;farther.y=570;quick('stun');
    const emp=t.shots.at(-1);
    ok(t.shots.length===1&&emp.dst===immediate.slot&&emp.safeOwner&&emp.y===400&&Math.hypot(immediate.x-me.x,immediate.y-me.y)<110,'point-blank EMP still targets the nearest rank ahead with safeOwner');
    reset();me.z=29;quick('stun');
    const safe=t.shots.at(-1);ok(safe?.dst===immediate.slot&&safe.safeOwner&&safe.y===me.y&&safe.originZ===29,'airborne launch keeps its height and owner immunity');
    ok(safe.tx==null,'the EMP follows its target');
    pose(me,immediate.y,.30,'red');pose(teammate,immediate.y+8,.302,'red');teammate.spIdx=immediate.spIdx;
    t.detonate(safe,t.raceClock());
    ok(!me.hit.stun&&teammate.hit.stun>0&&immediate.hit.stun>0,'a blast that covers its source stuns teammates and the target but not the shooter');
    // A remote rival without a fresh position is passed over.
    reset();immediate.isRemote=true;immediate.netBuf=[];quick('flip');
    ok(t.shots.length===1&&t.shots.at(-1).dst===farther.slot,'a remote rival without a fresh position is skipped');
    reset();immediate.isRemote=true;immediate.netBuf=[];quick('stun');
    ok(t.shots.at(-1)?.dst===farther.slot&&t.shots.at(-1).safeOwner,'EMP skips an unverified remote rival too');
    // Nothing can be hit: missiles and EMPs stay in the bag, water still leaves a puddle.
    reset();for(const c of others)c.retired=true;
    for(const k of ['flip','stun']){
      quick(k);ok(!t.shots.length&&me.bag[0]===k&&me.useAt===0&&bare(),'no candidate keeps the '+k+' in the bag');
      ok(toastText()===noTarget&&document.getElementById('toast').classList.contains('on'),'no candidate shows the no-target toast for '+k);
    }
    document.getElementById('toast').textContent='';quick('spin');
    ok(t.puddles.length===1&&!t.shots.length&&!me.bag.length&&toastText()!==noTarget,'water with no candidate still leaves a puddle');
    // An explicit slot target keeps working unchanged, without owner immunity.
    reset();pose(me,690,.50,'red');pose(farther,715,.42,'blue');
    equip('stun');ok(t.useGear(me,0,'stun',farther.slot),'explicit EMP target works');
    const manual=t.shots.at(-1);ok(!manual.safeOwner&&manual.dst===farther.slot,'an explicit target is not owner-safe');
    t.detonate(manual,t.raceClock());
    ok(me.hit.stun>0,'explicit EMP keeps its existing source splash');
  }""")
  print('Quick attacks and one-press traps: original position and timing, 450 ms input cooldown, nearest-rank targeting (leader shoots behind), team and lock filters, wake fallback, EMP owner immunity.',flush=True)
 finally: ctx.close()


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
    Object.assign(me,{bag:['spin','spin','flip'],x:0,y:400,spIdx:20,progress:.3,ang:0,vx:0,vy:110,z:18,repair:0,useAt:0,hit:{}});
    Object.assign(rival,{x:0,y:1000,spIdx:50,progress:.2,vx:0,vy:0,bag:[]});
    const button=i=>document.querySelector('#itemRack [data-slot="'+i+'"]');
    const tap=i=>{t.syncBag();button(i).click();};
    const start=Math.ceil(performance.now());let elapsed=0;
    Object.defineProperty(performance,'now',{configurable:true,value:()=>start+elapsed});
    try{
      const bare=()=>!document.querySelector('#itemRack .quick-pending,#itemRack .aim,#itemRack [aria-pressed]');
      tap(0);ok(bare()&&me.bag.join()==='spin,flip'&&t.puddles.length===1&&!t.shots.length,'one press spends one water charge at once, with no aim state');
      tap(0);t.chooseItem(0);ok(me.bag.join()==='spin,flip'&&t.puddles.length===1,'a second press inside 450 ms spends nothing');
      elapsed=449;tap(0);ok(me.bag.join()==='spin,flip'&&t.puddles.length===1,'still inside the cooldown 1 ms early');
      elapsed=450;t.syncBag();ok(!button(0).disabled,'the slot is enabled exactly when the cooldown ends');
      const pool=t.puddles[0];
      ok(Math.abs(pool.x)<.01&&Math.abs(pool.y-358)<.01&&pool.end-pool.at===6000,'puddle follows travel direction behind the airborne truck for six seconds');
      elapsed=2200;Object.assign(me,{y:800,spIdx:40,ang:Math.PI/2,vx:0,vy:0,z:0});rival.y=1500;rival.spIdx=75;
      tap(0);elapsed=2260;tap(0);
      ok(t.puddles.length===2&&Math.abs(t.puddles[1].y-758)<.01,'stopped truck drops behind its heading '+JSON.stringify([t.puddles.length,t.puddles.map(q=>q.y),me.bag,me.useAt,t.raceClock()]));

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
  print('Water one-press use, input cooldown, behind-truck placement, wet grip and expiry:',result,flush=True)
  check_puddle_spray(p)
 finally:ctx.close()


def emp_supply(b):
 ctx,p=visit(b,land=True)
 try:
  p.select_option('#soloRule','items');p.click('#btnSoloStart')
  p.wait_for_function("__offroad.G.screen==='race'")
  result=p.evaluate("""()=>{const {G:g,test:t}=__offroad;
    const ok=(value,msg)=>{if(!value)throw Error(msg);};
    const script=(...v)=>{let i=0;return()=>{if(i>=v.length)throw Error('random() called more often than scripted');return v[i++];};};
    const kinds=['flip','spin','spike','oil'];
    // An EMP station names the attack that stands in for it and the laps that hand that out.
    let s=t.empStandIn([],script(0,0));
    ok(s.alt==='flip'&&s.altLap===0,'the first of the other four kinds on even laps '+JSON.stringify(s));
    s=t.empStandIn([],script(.99,.99));
    ok(s.alt==='oil'&&s.altLap===1,'the last of the other four kinds on odd laps '+JSON.stringify(s));
    s=t.empStandIn([{kind:'flip'},{kind:'spin'},{kind:'stun',alt:'oil',altLap:1}],script(0));
    ok(s.alt==='spike'&&s.altLap===0,'a second station takes a least stocked kind and the opposite laps '+JSON.stringify(s));
    const emp={kind:'stun',gate:0,alt:'spike',altLap:0};
    const laps=station=>[1,2,3,4].map(lap=>t.supplyKindForLap(station,lap)).join();
    ok(laps(emp)==='stun,spike,stun,spike','an EMP station alternates with its stand-in by lap');
    ok(laps({...emp,altLap:1})==='spike,stun,spike,stun','its twin covers the other laps');
    ok(laps({...emp,kind:'goldStun'})==='goldStun,goldStun,goldStun,goldStun','a gold EMP is never swapped');
    ok(laps({kind:'flip',alt:'spike',altLap:0})==='flip,flip,flip,flip','only EMP stations alternate');
    ok(laps({kind:'stun'})==='stun,stun,stun,stun','a snapshot from before the change keeps its EMP every lap');
    // A truck collects what its own lap shows.
    const me=g.cars[g.mySlot],cars=g.cars,pickups=g.pickups,next=g.nextPickupId;
    try{
      Object.assign(me,{bag:[],pickupLaps:{},hit:{},repair:0});
      const station={id:9001,gate:0,k:me.spIdx,x:me.x,y:me.y,val:1,alive:true,...emp};
      g.pickups=[station];
      ok(t.grantPickup(me,station,me,1)&&me.bag.join()==='stun','an odd lap hands out the EMP');
      ok(!t.grantPickup(me,station,me,2)&&me.bag.join()==='stun','an emptied station waits to restock');
      station.refillAt=t.raceClock()-1;
      ok(!t.grantPickup(me,station,me,1)&&me.bag.join()==='stun','once per lap');
      ok(t.grantPickup(me,station,me,2)&&me.bag.join()==='stun,spike','the next lap hands out the stand-in');
      ok(station.alive&&station.kind==='stun','the station itself stays an EMP station');
      // Starting layouts. Five attack stations stock one crate of each kind beside eight support crates,
      // the single EMP station carries a stand-in, and across the laps it offers an EMP on every other one.
      g.cars=[];
      const attackKinds=['flip','spin','stun','spike','oil'],base={goldFlip:'flip',goldStun:'stun'};
      let offered=0,upLaps=[0,0],layouts=300;
      for(let n=0;n<layouts;n++){
        g.pickups=[];g.nextPickupId=1;t.spawnPickup(true);
        const attacks=g.pickups.filter(q=>attackKinds.includes(base[q.kind]||q.kind));
        const emps=g.pickups.filter(q=>q.kind==='stun'||q.kind==='goldStun');
        ok(g.pickups.length===13&&attacks.length===5&&attacks.map(q=>q.gate).join()==='0,4,7,11,15','five attack crates among thirteen: '+[g.pickups.length,attacks.map(q=>q.gate)]);
        ok(new Set(attacks.map(q=>base[q.kind]||q.kind)).size===5&&emps.length===1,'one attack crate of each kind');
        ok(emps.every(q=>kinds.includes(q.alt)&&(q.altLap===0||q.altLap===1)),'the EMP station names a stand-in and its laps');
        ok(g.pickups.every(q=>emps.includes(q)||q.alt===undefined),'no other crate alternates');
        upLaps[emps[0].altLap]++;
        for(const q of emps)for(let lap=1;lap<=4;lap++)if(t.supplyKindForLap({...q,kind:'stun'},lap)==='stun')offered++;
      }
      ok(upLaps[0]>layouts*.3&&upLaps[1]>layouts*.3,'odd and even laps both get the EMP across races: '+upLaps);
      ok(offered===layouts*2,'an EMP is on offer on exactly half of the laps');
      return {layouts,attackCratesPerLap:5,empOffersPerLap:+(offered/4/layouts).toFixed(3)};
    }finally{g.cars=cars;g.pickups=pickups;g.nextPickupId=next;}
  }""")
  print('Five attack stations, one of each kind, and an EMP on offer every other lap:',result,flush=True)
  # The stand-in travels with the station through a gold crate being won on it.
  p.evaluate("""()=>{const {G:g,test:t}=__offroad,me=g.cars[g.mySlot],rival=g.cars.find(c=>c!==me);
    const ok=(value,msg)=>{if(!value)throw Error(msg);};
    const cars=g.cars,pickups=g.pickups;
    try{
      g.cars=[me,rival];Object.assign(rival,{retired:false,finished:false,team:null,hit:{},shield:{},guardUntil:0});
      Object.assign(me,{bag:[],pickupLaps:{},hit:{},repair:0,team:null});
      const gold={id:9100,gate:3,k:me.spIdx,x:me.x,y:me.y,val:1,alive:true,kind:'goldStun',alt:'oil',altLap:1};
      g.pickups=[gold];
      ok(t.grantPickup(me,gold,me,1),'the gold EMP fires on pickup');
      const back=g.pickups[0];
      ok(back.kind==='stun'&&back.alt==='oil'&&back.altLap===1&&back.gate===3&&back.id!==gold.id&&back.refillAt>t.raceClock(),
        'the station restocks as an EMP station with the same stand-in '+JSON.stringify(back));
    }finally{g.cars=cars;g.pickups=pickups;t.shots.splice(0);}
  }""")
 finally:ctx.close()


def local(b):
 ctx,p=visit(b,compare=True)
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
   for(const k of ['flip','baffle','oil','stun'])take(k);
   ok(t.pickupEffects.at(-1).rack===3&&t.pickupEffects.at(-1).kind==='stun','receipt retains the dense bag index for the third attack');
   ok(take('spike')&&!take('spin')&&take('seal')&&take('medkit')&&take('rally')&&!take('ground'),'each row accepts at most four items independently');
   ok(c.bag.join()==='flip,baffle,oil,stun,spike,seal,medkit,rally','dense inventory retains acquisition order');
   ok(t.bagSlotIndices(c.bag).join()==='0,2,3,4,1,5,6,7','visual slots map both rows to dense item indices');
   ok(t.bagSlotIndices(['rally','oil']).join()==='1,-1,-1,-1,0,-1,-1,-1','an incomplete row preserves the other row positions');
    ok(!document.querySelector('#itemRack [aria-pressed],#itemRack .aim,#itemRack .quick-pending'),'rack buttons carry no aim or pending state');
   const cars=g.cars,shieldPairs=[['flip','baffle'],['spin','baffle'],['stun','ground'],['oil','tread'],['spike','seal']];
   const reset=x=>{x.hit={};x.shield={};x.guardUntil=x.useAt=x.repair=x.z=0;};
   const itemKeys=['flip','spin','stun','spike','oil','baffle','ground','seal','tread','medkit','rally','magnet','jumpjack','airlift'];
   ok(itemKeys.every((k,i)=>t.itemInventoryRow(k)===(i<5?0:1))&&
     ['goldFlip','goldStun','cash'].every(k=>t.itemInventoryRow(k)===-1),'all normal items have the correct row and instant awards have none');
   ok(itemKeys.every(k=>t.art.sprites[k]?.complete&&t.art.sprites[k].naturalWidth>0),'all fourteen inventory item sprites decoded');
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
     // Every shield now stands guard for its whole time: the second hit is turned away too, and the timer is untouched.
     const held={baffle:['water',5000],ground:['pulse',12000],seal:['tread',15000],tread:['grip',15000]}[counter];
     ok(!t.impact(v,attack,now+1)&&!v.hit[attack]&&(counter==='baffle'?v.shield.water-v.hit.baffleAt===5000:Math.abs(v.shield[held[0]]-now-held[1])<1500),'remaining protection matches '+counter);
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
   ok(!t.traps.includes(trap)&&oilEnd-v.hit.oilAt===5400&&v2.hit.oil-v2.hit.oilAt===5400,'two oil victims');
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
    // An EMP lands on its marked point and can be driven out of.
    for(const z of cars)reset(z);
    Object.assign(v,{x:500,y:500,vx:0,vy:0});Object.assign(c,{x:260,y:500,bag:['stun']});
    ok(t.useGear(c,0,'stun',v.slot),'fire the EMP');const emp=t.shots.at(-1);
    ok(emp.tx==null&&!t.lockEmps(emp.end-251)&&emp.tx==null,'an EMP follows its target until a quarter second before it lands');
    ok(t.lockEmps(emp.end-250)&&emp.tx===500&&emp.ty===500&&!t.lockEmps(emp.end-100),'then its landing point is fixed once');
    v.x=790;v2.x=505;v2.y=500;t.detonate(emp,emp.end);
    ok(!v.hit.stun&&!c.hit.stun&&t.bursts.at(-1).x===500&&t.bursts.at(-1).dodged&&v2.hit.stun>emp.end&&v2.hit.empSplash,'a truck that left the blast is not stopped');
    // A missile has no marked point. It lands on its target wherever the target drove to.
    for(const z of cars)reset(z);
    Object.assign(v,{x:500,y:500,vx:0,vy:0});Object.assign(c,{x:260,y:500,bag:['flip']});
    ok(t.useGear(c,0,'flip',v.slot),'fire the missile');const shot=t.shots.at(-1);
    ok(shot.tx==null&&shot.ty==null&&shot.tk==null&&!shot.shaken,'a missile follows its target instead of a landing point');
    v.x=790;v.y=640;v2.x=795;v2.y=640;t.detonate(shot,now);
    ok(v.hit.flip>now&&!c.hit.flip&&t.bursts.at(-1).x===790&&t.bursts.at(-1).y===640&&!t.bursts.at(-1).dodged,'the missile lands on the truck after it drove away');
    ok(!v2.hit.flip&&v2.hit.missilePush,'missile pressure does not overturn nearby rivals');
   cars.forEach((z,j)=>{reset(z);[z.x,z.y]=original[j];});
   for(const [k,duration] of [['spike',4200],['spin',3600],['oil',5400]]){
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
      g.cars=[c];g.pickups=[drop];c.z=0;c.hit={};c.repair=0;c.bag=['flip','medkit','rally','baffle','ground'];
      c.guardUntil=clock()+600;c.useAt=0;t.syncBag();
      const receipts=()=>t.pickupEffects.filter(e=>e.slot===c.slot&&e.x===drop.x&&e.kind===drop.kind).length;
      const before=receipts();t.checkPickups();
      ok(drop.alive&&rack().join()==='flip,,,,medkit,rally,baffle,ground','full support row keeps a support crate available');
      ok(receipts()===before,'a full rack leaves the crate closed');
      const guard=c.guardUntil;
      document.querySelector('#itemRack [data-slot="4"]').click();
      ok(c.bag.join()==='flip,rally,baffle,ground'&&rack().join()==='flip,,,,rally,baffle,ground,','healthy kit frees its own row');
      ok(c.guardUntil===guard,'spending a healthy kit preserves existing protection');
      t.checkPickups();t.checkPickups();
      ok(!drop.alive&&c.bag.join()==='flip,rally,baffle,ground,seal'&&rack().join()==='flip,,,,rally,baffle,ground,seal','refill once in the matching row');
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
    const end=c.rallyUntil;c.useAt=0;ok(end-clock()>9900&&end-clock()<=10000&&!t.useGear(c,0,'rally',-1)&&c.bag.length===1,'boost lasts ten seconds and cannot stack');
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
    ok(speed(true,true,24)>1.15*speed(false,true,24),'a rally multiplies a nitro burst instead of being replaced by it');
    ok(speed(false,false,24)<speed(true,false,24)&&speed(true,false,24)<speed(false,true,24)&&speed(false,true,24)<speed(true,true,24),'plain < rally < nitro < rally + nitro after 24 steps');
    c.bag=['medkit'];c.repair=1;c.useAt=0;c.guardUntil=0;
    ok(t.useGear(c,0,'medkit',-1)&&!c.bag.length&&c.repair===1&&!c.guardUntil,'spending a kit during engine repair frees a slot');
    c.repair=0;c.bag=[];c.rallyUntil=c.useAt=c.guardUntil=0;c.hit={};t.syncBag();
    return 'kit, HUD, input cooldown, immunity, boost duration and stock';}"""))
  gold_pickups(p)
  catchup_supply(p)
  support_items(p)
  shield_prompts(p)
  check_splash_dome(p)
  p.evaluate("""()=>{const {G,test}=__offroad,c=G.cars[0];
    Object.assign(c,{bag:['medkit','spin','ground','flip','baffle','oil','rally','stun'],hit:{},shield:{},guardUntil:0,useAt:0,repair:0});
    test.syncBag();
  }""")
  p.keyboard.press('Digit9');p.keyboard.press('Digit0')
  assert p.evaluate("__offroad.G.cars[0].bag.join()==='medkit,spin,ground,flip,baffle,oil,rally,stun'")
  p.keyboard.press('Digit3')
  p.wait_for_function("!__offroad.G.cars[0].bag.includes('oil') && __offroad.test.traps.some(t=>t.k==='oil')")
  assert not p.locator('#itemRack .quick-pending,#itemRack .aim,#itemRack [aria-pressed]').count()
  p.wait_for_function("__offroad.G.cars[0].useAt<=__offroad.test.raceClock()")
  p.keyboard.press('Digit7')
  p.wait_for_function("!__offroad.G.cars[0].bag.includes('baffle') && __offroad.G.cars[0].shield.water>__offroad.test.raceClock()")
  p.wait_for_function("__offroad.G.cars[0].useAt<=__offroad.test.raceClock()")
  p.locator('#itemRack [data-slot="5"][data-item="ground"]').tap()
  p.wait_for_function("!__offroad.G.cars[0].bag.includes('ground') && __offroad.G.cars[0].shield.pulse>__offroad.test.raceClock()")
  for w,h in [(320,640),(640,320),(390,844),(844,390)]:
   p.set_viewport_size({'width':w,'height':h});p.wait_for_timeout(150)
   assert p.evaluate("window.firstGrid===__offroad.G.cars&&window.firstTrack===__offroad.G.track.id&&__offroad.G.screen==='race'&&__offroad.CAM.w>__offroad.CAM.h")
   p.evaluate("""()=>{
    const track=document.querySelector('#hudTrack'),cash=document.querySelector('#hudCash');
    const trackName=track.textContent,cashAmount=cash.textContent,cashHidden=cash.hidden;
    track.textContent='RED ROCK CANYON (14/14)';cash.textContent='$999,999';cash.hidden=false;
    const rect=el=>el.getBoundingClientRect(),rot=innerHeight>innerWidth;
    const logical=el=>{const r=rect(el);return rot?{x:r.top,y:innerWidth-r.right,w:r.height,h:r.width}:{x:r.x,y:r.y,w:r.width,h:r.height}};
    const slots=[...document.querySelectorAll('#itemRack button')].map(logical);
    if(!['attack','support'].every((row,i)=>[...document.querySelectorAll('#itemRack .rack-row.'+row+' button')].map(b=>b.dataset.slot).join()===
      (i===0?'0,1,2,3':'4,5,6,7')))throw Error('row group or slot order');
    const rack=logical(document.querySelector('#itemRack'));
    if(slots.length!==8||rack.x>20||rack.y>90||slots[4].y<slots[0].y+slots[0].h||
      slots.some((r,i)=>r.w<44||r.h<44||r.y!==slots[i<4?0:4].y||r.x!==slots[i%4].x||
        (i%4>0&&r.x<slots[i-1].x+slots[i-1].w)))throw Error('two accessible rows of four at the top left');
    const menu=logical(document.querySelector('#raceOptions summary'));
    const views=[...document.querySelectorAll('#raceViews button')].map(logical),width=rot?innerHeight:innerWidth;
    const laps=logical(document.querySelector('#sbBox')),rank=logical(document.querySelector('#hudPos'));
    if(Math.abs(laps.x-rank.x-rank.w)>10||Math.abs(laps.y-rank.y)>10)throw Error('time and laps beside rank on left');
    if(views.length!==3||views.some((v,i)=>v.w<44||v.h<44||v.y>20||v.y!==views[0].y||(i>0&&v.x<views[i-1].x+views[i-1].w))||
      width-views[2].x-views[2].w>20)throw Error('three camera targets at top right');
    const infoGap=views[0].x-(menu.x+menu.w);
    if(menu.w<44||menu.h<44||infoGap<0||infoGap>16||Math.abs(menu.y+menu.h/2-views[0].y-views[0].h/2)>4)
      throw Error('race info must sit immediately left of the cameras on the same row');
    const pedals=[...document.querySelectorAll('.grip button')].map(logical);
    if(pedals.length!==4||pedals.some(b=>Math.min(b.w,b.h)<=48))throw Error('four enlarged pedals');
    const nodes=[...document.querySelectorAll('#itemRack button,.grip button,#sbBox,#raceOptions summary,#raceViews button')].map(rect);
    for(const [i,r] of nodes.entries()){
      if(r.left<0||r.top<0||r.right>innerWidth+1||r.bottom>innerHeight+1)throw Error('control out of bounds');
      if(nodes.slice(i+1).some(s=>s.left<r.right&&s.right>r.left&&s.top<r.bottom&&s.bottom>r.top))throw Error('controls overlap');
    }
    track.textContent=trackName;cash.textContent=cashAmount;cash.hidden=cashHidden;
   }""")
   info=p.locator('#raceOptions summary')
   info.tap()
   p.locator('#raceOptions[open] .race-options-panel').wait_for()
   p.evaluate("""()=>{
    const panel=document.querySelector('.race-options-panel').getBoundingClientRect();
    const views=document.querySelector('#raceViews').getBoundingClientRect();
    const rotated=innerHeight>innerWidth;
    if(panel.left<0||panel.top<0||panel.right>innerWidth+1||panel.bottom>innerHeight+1||
       (rotated?panel.right>views.left+1:panel.top<views.bottom-1))throw Error('race info panel must open below the cameras within the viewport');
    for(const button of document.querySelectorAll('#btnSnd,#btnMenu')){
      const r=button.getBoundingClientRect(),hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
      if(Math.min(r.width,r.height)<44||!button.contains(hit))throw Error('race info action unreachable: '+button.id);
    }
   }""")
   p.locator('#btnSnd').press('Escape')
   assert not p.locator('#raceOptions').evaluate('d=>d.open')
   assert info.evaluate('el=>el===document.activeElement')
   p.keyboard.press('Tab')
   assert p.locator('#raceViews button').first.evaluate('el=>el===document.activeElement')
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
    const legacy=['oil','medkit','spin','seal'],full=['airlift','flip','ground','spin','rally','stun','medkit','oil','seal','spike','magnet'];
    t.restoreGear(snapshot(6005,303,[],legacy));
    if(c.bag.join()!==legacy.join()||t.bagSlotIndices(c.bag).join()!=='0,2,-1,-1,1,3,-1,-1')throw Error('legacy mixed four-item snapshot maps to two rows');
    t.restoreGear(snapshot(6006,303,[],full));t.syncBag();
    const restored=[...document.querySelectorAll('#itemRack button')].map(b=>b.dataset.item);
    if(c.bag.join()!=='airlift,flip,ground,spin,rally,stun,medkit,oil'||restored.join()!=='flip,spin,stun,oil,airlift,ground,rally,medkit')throw Error('legacy eleven-item snapshot keeps the first four acquisitions from each row');
    t.restoreGear(snapshot(6007,303,[],['spin','flip','oil','stun','spike']));
    if(c.bag.join()!=='spin,flip,oil,stun')throw Error('legacy five attacks keep the first four');
    t.restoreGear(snapshot(6008,303,[],['ground','seal','rally','medkit','tread','flip','stun','oil']));
    if(c.bag.join()!=='ground,seal,rally,medkit,flip,stun,oil'||c.bagWireIndices?.join()!=='0,1,2,3,5,6,7')throw Error('a fifth early support cannot displace a later attack or change its original network index');
    const oldShield=snapshot(6009,303,[],['medkit','cage','baffle','flip']);
    oldShield.gear.drops=['cage','baffle'].map((kind,i)=>({id:307+i,kind,alive:true,x:c.x,y:c.y,k:c.spIdx,rotateSupport:true}));
    t.restoreGear(oldShield);
    if(c.bag.join()!=='medkit,baffle,baffle,flip'||g.pickups.some(drop=>drop.kind!=='baffle')||
      document.querySelectorAll('#itemRack [data-item="baffle"]').length!==2)throw Error('old cage charge and unopened crate restore as defense shields');
    const rotation=()=>g.pickups.map(drop=>[1,2,3].map(lap=>t.supplyKindForLap(drop,lap)).join('/')).join(',');
    if(rotation()!=='baffle/rally/magnet,baffle/tread/jumpjack')throw Error('restoring old shield stations must keep their distinct supply cycles: '+rotation());
    const fresh=snapshot(6010,303,[],['baffle']);
    Object.assign(fresh.gear,{supportCycle:2,drops:[{...oldShield.gear.drops[1]}]});
    t.restoreGear(fresh);
    if(rotation()!=='baffle/rally/magnet')throw Error('new shield station must advance through the current rotation: '+rotation());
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
     ok(t.canReachPickup(c,drop,pose(0,56),now),'an outside tire over the painted pad takes the crate');
     ok(!t.canReachPickup(c,drop,pose(0,62),now),'empty neighbouring lane stays empty');
     // The pad on the road is the rule: the crate is taken exactly when some part of the truck lies over that ellipse.
     const hull=t.truckFootprints[c.vIdx];
     for(const ang of [0,.6,1.57,2.5,4])for(let dx=-80;dx<=80;dx+=8)for(let dy=-84;dy<=84;dy+=7){
       let inside=false,near=false;
       for(let a=-1;a<=1;a+=.05)for(let b=-1;b<=1;b+=.05){
         const x=dx+Math.cos(ang)*hull.length*a-Math.sin(ang)*hull.width*b,y=dy+Math.sin(ang)*hull.length*a+Math.cos(ang)*hull.width*b;
         const d=Math.hypot(x/34,y/44);inside||=d<=1;near||=d<=1.05;
       }
       const got=t.canReachPickup(c,drop,{...pose(dx,dy),ang},now);
       ok(!inside||got,'over the pad but not taken: '+[ang,dx,dy]);ok(!got||near,'taken without touching the pad: '+[ang,dx,dy]);
     }
     ok(!t.canReachPickup(c,drop,{...pose(4,0),z:29},now),'airborne vehicle misses the ground case');
     c.bag=['medkit','rally','ground','tread'];t.checkPickups();
     const toast=document.querySelector('#toast'),supportFull=toast.textContent;
     ok(c.bag.length===4&&drop.alive&&c.rackFullNotified===2&&supportFull.includes('수비·지원'),'full support row explains the missed pickup');
     drop.kind='oil';t.checkPickups();ok(c.bag.at(-1)==='oil','full support row still admits an attack');
     // Each pickup empties the station for everyone. Restock it between the steps below.
     c.bag.push('flip','spin','stun');c.pickupLaps={};delete drop.refillAt;t.checkPickups();
     ok(c.bag.length===8&&c.rackFullNotified===3&&toast.textContent!==supportFull&&toast.textContent.includes('공격'),'full attack row reports its own message');
     c.bag.splice(c.bag.indexOf('rally'),1);drop.kind='seal';t.checkPickups();
     ok(c.bag.at(-1)==='seal'&&c.rackFullNotified===1,'making space in support clears only its warning and accepts the crate');
     c.pickupLaps={};delete drop.refillAt;
     c.bag=[];Object.assign(c,pose(39,56));c.pickupFrom=pose(-39,56);
     ok(!t.canReachPickup(c,drop,c,now)&&!t.canReachPickup(c,drop,c.pickupFrom,now),'grazing endpoints alone are outside');
     t.checkPickups();t.checkPickups();ok(c.bag.join()==='seal'&&drop.alive,'swept graze grants once');
     const packet=(seq,x)=>t.applyNetPacket([1,seq,Math.round((s.x+x)*10),Math.round((s.y+56)*10),0,0,0,0,0,0,1,0,0,k,0,0,1],performance.now(),'rival');
     delete drop.refillAt;packet(1,-39);packet(2,39);t.queueGuestPickup(r,drop.id,1);t.queueGuestPickup(r,drop.id,1);
     ok(r.bag.join()==='seal','host accepts a continuous remote graze exactly once');

     const arc=ctx.arc,stroke=ctx.stroke,draw=ctx.drawImage,faces=[],circles=[];
     let latest;
     try{
       ctx.arc=function(x,y,r,start,end,...rest){latest={x,y,r,start,end,m:this.getTransform()};return arc.call(this,x,y,r,start,end,...rest)};
       ctx.stroke=function(...args){
         if(this.strokeStyle==='#82fff0'){
           const plane=this.getTransform().inverse().multiply(latest.m);
           circles.push({...latest,plane,width:this.lineWidth*cam.scale});
         }
         return stroke.apply(this,args);
       };
       const basis=ctx.getTransform().inverse();
       ctx.drawImage=function(image,...rect){
         if(rect.length===4&&rect[2]===44){
           const [x,y,w,h]=rect,m=basis.multiply(this.getTransform());
           faces.push({ratio:(w*Math.hypot(m.a,m.b))/(h*Math.hypot(m.c,m.d)),native:image.width/image.height,
             base:m.transformPoint({x:x+w/2,y:y+h*.75})});
         }
         return draw.call(this,image,...rect);
       };
       for(const kind of t.ITEM_KEYS){
         const pickup={...drop,kind,seq:1,heading:0};
         const road=__offroad.proj(drop.x,drop.y,tr.surfaceH(drop.x,drop.y,drop.k));
         faces.length=0;t.drawPickup(pickup,tr,.15);t.drawPickup(pickup,tr,1.5);t.drawCrateBreak(pickup,road,0);
         ok(faces.length===5&&faces.every(f=>Math.abs(f.ratio-f.native)<.001&&Math.hypot(f.base.x-road[0],f.base.y-road[1])<.01),
           'crate art retains its native proportions and road anchor at rest and at collection: '+kind);
       }
       Object.assign(c,pose(0,0));g.pickups=[];
       g.cars=[c,...Array.from({length:11},(_,i)=>Object.assign(t.makeCar(i+1,{isRemote:true}),pose(3+i,2+i)))];
       for(const mode of ['whole','follow','close']){
         g.roundView=mode;let groundY;
         for(const z of [0,29]){
           c.z=z;circles.length=0;t.render(performance.now());const one=circles[0];
           ok(circles.length===1&&one.start===0&&one.end===Math.PI*2&&Math.abs(one.width-2)<.01,'one complete local ring in a twelve-truck pack: '+mode);
           const m=one.plane,w=Math.hypot(m.a,m.c),h=Math.hypot(m.b,m.d);
           ok(w>h*1.12&&w*cam.scale>=11.98,'foreshortened road perspective at '+mode);
           if(!z)groundY=m.f;
           else{
             const floor=__offroad.proj(c.x,c.y,0),raised=__offroad.proj(c.x,c.y,z);
             ok(Math.abs((m.f-groundY)-(raised[1]-floor[1]))<.05,'marker travels with the hovering truck');
           }
           const matrix=one.m,cv=ctx.canvas;
           for(let j=0;j<8;j++){
             const a=j*Math.PI/4,pt=matrix.transformPoint({x:Math.cos(a),y:Math.sin(a)});
             const px=Math.floor(pt.x)-2,py=Math.floor(pt.y)-2;
             if(px<0||py<0||px+5>cv.width||py+5>cv.height)continue;
             const data=ctx.getImageData(px,py,5,5).data;
             ok(data.some((v,i)=>i%4===0&&Math.abs(v-130)<12&&data[i+1]>235&&data[i+2]>220),'crowd or nameplates cover ring sector '+j+' in '+mode);
           }
         }
       }
       const view=t.view,oldView={...view},flat={surfaceH:()=>0};
       const probe=(z,road)=>{
         circles.length=0;const bounds=t.drawLocalDriverRing({x:c.x,y:c.y,z},c,road);
         return {bounds,m:circles[0].plane};
       };
       const floor=probe(0,flat),deck=probe(40,{surfaceH:()=>40}),bank=probe(40,{
         surfaceH:(x,y,route)=>{ok(route===c.spIdx,'bridge samples stay on the driver route');return 40+.24*(x-c.x);}
       });
       const deckShift=__offroad.proj(c.x,c.y,40)[1]-__offroad.proj(c.x,c.y,0)[1];
       ok(Math.abs(deck.m.f-floor.m.f-deckShift)<.05&&Math.abs(bank.m.b-deck.m.b)>1,'marker follows a raised deck and its cross slope');
       // An equal-scale perpendicular projection turns the same road circle into a screen circle.
       try{
         Object.assign(view,{portrait:false,shear:0,sx:1,sy:1,z:0});
         const mid={x:view.w/2,y:view.h/2,z:0};
         // Match the two finite-distance projection axes using independent unit offsets.
         const a=__offroad.proj(mid.x+1,mid.y,0),b=__offroad.proj(mid.x-1,mid.y,0);
         const d=__offroad.proj(mid.x,mid.y+1,0),e=__offroad.proj(mid.x,mid.y-1,0);
         view.sy*=(a[0]-b[0])/(d[1]-e[1]);circles.length=0;
         const bounds=t.drawLocalDriverRing(mid,c,flat),m=circles[0].plane,w=Math.hypot(m.a,m.c),h=Math.hypot(m.b,m.d);
         ok(Math.abs(w-h)<w*.002&&Math.abs(m.b)+Math.abs(m.c)<.001,'top-down flat road gives a circle');
         ok(bounds.top<=t.bakeToView(m.e,m.f-h)[1]-1.9,'label bounds clear the ring');
       }finally{Object.assign(view,oldView);}
     }finally{ctx.arc=arc;ctx.stroke=stroke;ctx.drawImage=draw;}
   }finally{Object.assign(g,saved);}
 }""")
 print('Grounded crates, pickup contacts and the projected local marker across zoom, crowd, bridge and hover passed.',flush=True)

def shared_pickups(b):
 ctx,p=visit(b)
 try:
  p.select_option('#soloRule','items');p.click('#btnSoloStart')
  p.wait_for_function("__offroad.G.screen==='race'")
  pickup_contact_and_locator(p)
  p.evaluate("""()=>{const {G:g,test:t}=__offroad;
    const ok=(value,message)=>{if(!value)throw Error(message)};
    // An EMP station hands out another attack every other lap (emp_supply covers that). Use a station whose kind stays put.
    const drop=g.pickups.find(p=>p.alive&&t.isStationCrate(p)&&p.alt===undefined);
    ok(drop,'ordinary supply available from the starting grid');
    const {x,y,k,gate,kind}=drop,previousSeq=Math.max(0,...t.pickupEffects.map(e=>e.seq));
    const lead=t.makeCar(0,{isMe:true}),follower=t.makeCar(1,{isBot:true}),peer=t.makeCar(2,{id:'peer',isRemote:true});
    const place=(c,offset=0)=>Object.assign(c,{x:x+offset,y,z:0,spIdx:k,vx:0,vy:0});
    const restock=q=>{q.refillAt=t.raceClock()-1;};
    g.cars=[place(lead,200),place(follower),place(peer,200)];g.mySlot=0;g.pickups=[drop];
    t.checkPickups();
    ok(drop.alive&&follower.bag.join()===kind&&follower.pickupLaps[gate]===1&&drop.refillAt>t.raceClock(),
      'a bot takes the crate like a player and empties the station');
    ok(!t.pickupVisibleFor(drop,lead)&&!t.pickupVisibleFor(drop,follower)&&!t.pickupVisibleFor(drop,null)&&
      !t.canCollectDrop(lead,drop),'the emptied station is gone for every truck and every screen');
    const broke=t.pickupEffects.filter(e=>e.id===drop.id&&e.slot===follower.slot&&e.seq>previousSeq);
    ok(broke.length===1&&broke[0].face===kind,'the crate a bot takes breaks on my screen showing what I saw');
    place(lead);place(follower,200);t.checkPickups();t.checkPickups();
    ok(!lead.bag.length,'the player right behind finds the station empty');
    restock(drop);
    ok(t.pickupVisibleFor(drop,lead)&&!t.pickupVisibleFor(drop,follower),'a restocked station returns for trucks that have not used it this lap');
    t.checkPickups();
    ok(lead.bag.join()===kind&&lead.pickupLaps[gate]===1&&drop.refillAt>t.raceClock(),'the player takes the restocked crate and empties it for everyone');
    restock(drop);place(follower);lead.bag=[];follower.bag=[];t.checkPickups();t.checkPickups();
    ok(!lead.bag.length&&!follower.bag.length,'each truck still collects at a station once per lap');
    const replacement={...drop,id:g.nextPickupId++};
    g.pickups=[replacement];t.checkPickups();
    ok(!lead.bag.length&&!follower.bag.length,'the lap limit belongs to the location, independent of the object ID');
    lead.lap=2;ok(t.pickupVisibleFor(replacement,lead),'the player sees the gate again on the next lap');
    t.checkPickups();ok(lead.bag.join()===kind&&lead.pickupLaps[gate]===2&&!follower.bag.length,'the next lap is independently eligible');

    restock(replacement);g.pickups=[replacement];place(lead,200);place(follower,200);
    peer.pickupLaps[gate]=1;
    const packet=(seq,lap,dx)=>t.applyNetPacket([2,seq,(x+dx)*10,y*10,0,0,0,0,0,0,lap,1,0,k,0,0,1],performance.now(),'peer');
    packet(1,1,0);
    t.queueGuestPickup(peer,replacement.id,2);
    ok(peer.pickupClaims.size===1&&!peer.bag.length,'a signed next-lap claim can wait for the positional packet');
    packet(2,2,120);t.settleGuestPickups(peer);
    ok(!peer.bag.length,'a previous lap position cannot satisfy the pending next-lap claim');
    packet(3,2,0);t.settleGuestPickups(peer);
    ok(replacement.alive&&peer.bag.join()===kind&&peer.pickupLaps[gate]===2&&replacement.refillAt>t.raceClock(),
      'matching guest pose awards the crate and empties the station');
    peer.bag=[];
    for(const lap of [1,2,1,2])t.queueGuestPickup(peer,replacement.id,lap);
    ok(!peer.bag.length&&!peer.pickupClaims.size,'stale requests and duplicates leave the inventory intact');
    restock(replacement);t.queueGuestPickup(peer,replacement.id,2);t.settleGuestPickups(peer);
    ok(!peer.bag.length,'a restocked station still refuses a guest that used it this lap');
    const newGate={...replacement,gate:gate+1,id:g.nextPickupId++};
    restock(newGate);
    g.pickups=[replacement,newGate];t.queueGuestPickup(peer,newGate.id);
    t.queueGuestPickup(peer,newGate.id,2);
    ok(peer.bag.join()===kind,'a client without a lap field gets one award at a different gate from its confirmed pose');
    const schedule={publicAt:t.raceClock(),catchupAt:t.raceClock()-3000,lastSlot:0};
    const gear={rev:7100,cars:g.cars.map(c=>[c.bag,c.hit,c.shield,0,0,0,0,c.pickupLaps]),traps:[],drops:g.pickups,next:g.nextPickupId,supply:schedule};
    const snapshot={gear:JSON.parse(JSON.stringify(gear))};
    peer.pickupLaps={};t.restoreGear(snapshot,true);
    ok(!t.pickupVisibleFor(g.pickups[0],peer)&&peer.pickupLaps[gate+1]===2&&g.pickups.every(p=>p.alive),'rejoining restores the lap ledger and the stations');
    ok(g.pickups[1].refillAt===newGate.refillAt&&!t.pickupVisibleFor(g.pickups[1],lead),'rejoining keeps an emptied station empty until it restocks');
    ok(g.supply.catchupAt===schedule.catchupAt&&g.supply.publicAt===schedule.publicAt&&g.supply.lastSlot===0,'restoring a race preserves the next supply time and rotation');

    const sharedGold={...drop,kind:'goldFlip',gate:gate+2,id:g.nextPickupId++,refillAt:undefined};
    g.pickups=[sharedGold];place(lead);place(follower,300);
    lead.bag=[];follower.bag=[];peer.retired=true;
    t.checkPickups();
    const ordinary=g.pickups[0];
    ok(!sharedGold.alive&&ordinary.alive&&ordinary.id!==sharedGold.id&&ordinary.kind==='flip'&&ordinary.gate===sharedGold.gate&&
      ordinary.x===sharedGold.x&&ordinary.y===sharedGold.y&&ordinary.refillAt>t.raceClock(),'won gold leaves the station empty until its ordinary crate restocks');
    ok(lead.pickupLaps[ordinary.gate]===lead.lap&&!t.pickupVisibleFor(ordinary,lead),'gold uses the winner’s turn at that gate');
    place(follower);t.checkPickups();
    ok(!follower.bag.length,'a rival right behind the gold winner finds the station empty');
    restock(ordinary);t.checkPickups();
    ok(ordinary.alive&&follower.bag.join()==='flip'&&lead.bag.length===0,'rivals collect the ordinary crate once it restocks');
  }""")
  print('Shared supply stations: a bot or a player empties a crate for everyone, it restocks, laps stay limited, guests and rejoins agree, gold restocks as ordinary.',flush=True)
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
    ok(shielded.shield.roll===now+3000&&shielded.hit.blockAt===now&&!shielded.hit.missilePush,'previously armed roll cage still intercepts the wave, and stays armed');
    target.hit={};target.guardUntil=0;target.shield.roll=now+3000;target.x=x;target.y=y;target.z=0;
    g.cars=[source,target];
    t.detonate(shot,now+1);
    ok(target.hit.blockAt===now+1&&!target.hit.flip&&!target.hit.missilePush,'previously armed roll cage still intercepts one direct hit');
    // The cage now holds for its whole time, so take it down before testing the wave on its own.
    ok(target.shield.roll===now+3000,'the cage is still armed after the hit');delete target.shield.roll;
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

def missile_homing(b):
 ctx,p=visit(b,land=True)
 try:
  p.select_option('#soloRule','items');p.click('#btnSoloStart')
  p.wait_for_function("__offroad.G.screen==='race'")
  print('Homing missile',p.evaluate("""()=>{const {G:g,test:t,SND:snd}=__offroad,tr=g.track,point=tr.sp[24];
    const ok=(value,message)=>{if(!value)throw Error(message)};
    const cars=g.cars,mySlot=g.mySlot,pickups=g.pickups,blast=snd.missileBlast,launch=snd.missileLaunch;
    snd.missileBlast=snd.missileLaunch=()=>{};
    try{
      const make=(slot,d,team)=>Object.assign(t.makeCar(slot,{vIdx:0,id:'homing-'+slot,isMe:slot===0}),
        {x:point.x+d,y:point.y,spIdx:24,ang:point.ang,team,progress:.30+slot*.01});
      const shooter=make(0,-200,'red'),target=make(1,0,'blue'),bystander=make(2,30,'blue');
      g.cars=[shooter,target,bystander];g.mySlot=0;g.pickups=[];
      const fresh=()=>{t.shots.splice(0);
        for(const c of g.cars){Object.assign(c,{hit:{},shield:{},guardUntil:0,useAt:0,z:0,vx:0,vy:0,nitroT:0,nitro:5,repair:0,inBrk:false});
          delete c.boostAt;delete c.boostFrom;}
        Object.assign(target,{x:point.x,y:point.y,spIdx:24});Object.assign(bystander,{x:point.x+30,y:point.y});};
      const fire=(from=shooter,at=target)=>{from.bag=['flip'];from.useAt=0;ok(t.useGear(from,0,'flip',at.slot),'the missile launches');return t.shots.at(-1);};
      const land=m=>{t.detonate(m,m.end);return t.bursts.at(-1);};

      // It follows the truck, and nothing but a booster, an air hover or height keeps the truck out of it.
      fresh();let m=fire();
      ok(m.tx==null&&m.ty==null&&m.tk==null&&m.end-m.at===620,'no landing point at launch');
      const away=tr.sp[44];Object.assign(target,{x:away.x,y:away.y,spIdx:44});
      ok(Math.hypot(away.x-point.x,away.y-point.y)>120&&!t.shakeMissiles()&&m.tx==null,'a truck that only drives is still followed');
      let burst=land(m);
      ok(target.hit.flip-target.hit.flipAt===5000&&burst.x===away.x&&burst.y===away.y&&burst.struck.join()==='1'&&!burst.dodged,'driving away does not escape a direct hit');
      ok(!bystander.hit.flip&&!bystander.hit.missilePush,'the blast followed the truck away from a bystander');

      // A booster fired before the launch does not count.
      fresh();m=fire();target.boostAt=m.at-1;target.boostFrom={x:target.x,y:target.y,vx:0,vy:0,sp:24};
      ok(!t.shakeMissiles()&&m.tx==null,'a booster from before the launch keeps the missile on its target');
      land(m);ok(target.hit.flip>m.end,'that truck is still hit');

      // The booster records where the truck was and how fast it went before the kick.
      fresh();m=fire();target.vx=200*Math.cos(point.ang);target.vy=200*Math.sin(point.ang);
      const speed=()=>Math.hypot(target.vx,target.vy);
      ok(__offroad.triggerNitro(target)&&target.nitro===4&&speed()>320,'the booster fires and kicks the truck forward');
      ok(target.boostAt>=m.at&&Math.abs(Math.hypot(target.boostFrom.vx,target.boostFrom.vy)-200)<1e-6&&
        target.boostFrom.x===point.x&&target.boostFrom.sp===24,'the pre-kick position and speed are kept');
      target.boostAt=m.at+300;
      ok(t.shakeMissiles()&&m.shaken&&!t.shakeMissiles(),'a booster fired during the flight shakes the missile off exactly once');
      ok(Math.abs(m.tx-(point.x+target.boostFrom.vx*.32))<1e-6&&Math.abs(m.ty-(point.y+target.boostFrom.vy*.32))<1e-6&&
        Number.isInteger(m.tk)&&m.tk>=0&&m.tk<tr.N,'the missile is left aimed at where the truck would have been without the kick');
      // Even with the truck still on the marked point, a shaken missile cannot land a direct hit.
      Object.assign(target,{x:m.tx,y:m.ty});burst=land(m);
      ok(!target.hit.flip&&target.hit.missilePush&&burst.dodged&&burst.x===m.tx&&burst.y===m.ty&&burst.pushed.includes(1)&&!burst.struck.length,
        'the shaken truck takes the blast wave instead of the direct hit');

      // The last instant before impact still counts. The impact time itself is too late.
      fresh();m=fire();target.boostFrom={x:target.x,y:target.y,vx:0,vy:0,sp:24};target.boostAt=m.end-1;
      ok(t.shakeMissiles()&&m.shaken,'a booster fired just before impact still shakes the missile');
      fresh();m=fire();target.boostFrom={x:target.x,y:target.y,vx:0,vy:0,sp:24};target.boostAt=m.end;
      ok(!t.shakeMissiles()&&!m.shaken,'a booster at the moment of impact is too late');
      land(m);ok(target.hit.flip>m.end,'and that truck is hit');

      // An air hover escapes from its first moment. A jump does not: the missile reaches its truck in the air.
      fresh();m=fire();target.hit.airliftAt=m.end-10;burst=land(m);
      ok(!target.hit.flip&&burst.dodged&&!burst.struck.length,'a truck on an air hover escapes the direct hit');
      fresh();m=fire();target.z=40;burst=land(m);
      ok(target.hit.flip>m.end&&!burst.dodged&&burst.struck.join()==='1','a truck in mid-jump is still hit');

      // A bot fires boosters on its own schedule. Those do not shake a missile off.
      fresh();target.isBot=true;m=fire();
      ok(__offroad.triggerNitro(target)&&target.nitro===4&&target.boostAt==null&&!t.shakeMissiles()&&m.tx==null,'a bot booster leaves the missile following');
      land(m);ok(target.hit.flip>m.end,'and the bot is hit');target.isBot=false;

      // A shield or a truck that is already stopped is not reported as a dodge.
      fresh();m=fire();target.shield.water=m.end+5000;target.boostFrom={x:target.x,y:target.y,vx:0,vy:0,sp:24};target.boostAt=m.at+100;
      ok(t.shakeMissiles(),'a shielded truck can still shake the missile');burst=land(m);
      ok(!burst.dodged&&target.hit.baffleBlockAt===m.end&&!target.hit.flip&&!target.hit.missilePush,'the shield takes the credit, not the dodge');
      fresh();m=fire();target.guardUntil=m.end+1000;burst=land(m);
      ok(!burst.dodged&&!target.hit.flip&&!burst.struck.length,'a truck in its recovery guard is neither hit nor a dodge');

      // A remote driver's booster arrives as a packet with the kick already in its velocity.
      fresh();const peer=Object.assign(t.makeCar(1,{vIdx:0,id:'homing-peer',isRemote:true}),{team:'blue',progress:.31,spIdx:24});
      g.cars=[shooter,peer,bystander];
      const packet=(seq,flags,speed,stock=5)=>t.applyNetPacket([1,seq,Math.round(point.x*10),Math.round(point.y*10),speed*10,0,0,0,0,flags,1,0,stock,24,0,0,1],performance.now(),'homing-peer');
      packet(1,0,200);ok(peer.boostAt==null,'no booster yet');
      const before=t.raceClock();packet(2,1,333.8,4);const after=t.raceClock();
      ok(peer.boostAt<=after&&peer.boostAt>=before-120,'the booster time allows for the trip the packet made');
      ok(Math.abs(peer.boostFrom.vx-(333.8-152*.88))<1e-6&&peer.boostFrom.vy===0&&peer.boostFrom.x===Math.round(point.x*10)/10&&peer.boostFrom.sp===24,
        'the kick is taken back out of the reported speed');
      const first=peer.boostAt;packet(3,1,330,4);ok(peer.boostAt===first,'a booster that is still burning is one booster');
      // Fired again as the first burns out, the flag never drops. The stock does.
      packet(4,1,340,3);
      ok(peer.boostAt>=first&&Math.abs(peer.boostFrom.vx-(340-152*.88))<1e-6,'a second booster inside the same burn is seen by its falling stock');
      packet(5,1,340,6);packet(6,1,340,6);
      ok(Math.abs(peer.boostFrom.vx-(340-152*.88))<1e-6,'a refill is not a booster');
      m=fire(shooter,peer);
      ok(t.landingGrace(m)>0&&t.landingGrace(m)<=120,'a missile following a remote truck waits for a booster that is still on its way');
      peer.boostAt=m.at+200;
      ok(t.shakeMissiles()&&m.shaken&&t.landingGrace(m)===0,'a remote booster shakes the missile on the host');
      burst=land(m);ok(!peer.hit.flip&&burst.dodged,'and the remote truck escapes');
      // A stall in the network does not hide a truck the missile has followed all the way in.
      t.shots.splice(0);Object.assign(peer,{hit:{},guardUntil:0});delete peer.boostAt;delete peer.boostFrom;
      packet(7,0,0,6);m=fire(shooter,peer);peer.netBuf.at(-1).t=performance.now()-900;
      Object.assign(peer,{x:point.x,y:point.y,spIdx:24,z:0});
      ok(t.impactPosition(peer)===null,'the newest packet is stale');
      burst=land(m);ok(peer.hit.flip>m.end&&burst.struck.join()==='1'&&burst.x===point.x&&burst.y===point.y,'the missile lands where the host last saw the truck');
      g.cars=[shooter,target,bystander];
      fresh();m=fire();ok(t.landingGrace(m)===0,'a local truck needs no wait');
      // A target that finishes mid-flight is not hit, and the missile still goes off.
      target.finished=true;burst=land(m);target.finished=false;
      ok(burst.at===m.end&&burst.k==='flip'&&!burst.struck.length&&!burst.dodged&&!target.hit.flip&&bystander.hit.missilePush,'a missile whose target finished still explodes');

      // Targeting passes over a rival that will still be hovering when a missile lands. An EMP does not.
      fresh();Object.assign(bystander,{x:point.x+300});const now=t.raceClock();
      ok(t.autoAttackTarget(shooter,'flip',now)===target&&t.botShotTarget(shooter,'flip',now)===target,'the rank ahead is the target');
      target.hit.airliftAt=now;
      ok(t.autoAttackTarget(shooter,'flip',now)===bystander&&t.autoAttackTarget(shooter,'spin',now)===target,'a hovering rival is passed over by a missile, not by water');
      ok(t.botShotTarget(shooter,'flip',now)!==target,'bots hold a missile back from a hovering rival');
      target.hit.airliftAt=now-4500;
      ok(t.autoAttackTarget(shooter,'flip',now)===target,'a hover that ends before the missile lands does not protect');

      // The driver being followed sees the booster light up until the missile is shaken off or the boosters run out.
      fresh();const lit=()=>[...document.querySelectorAll('#ctrl .nitro-btn')].map(button=>button.classList.contains('dodge')).join();
      t.raceTick(.016);ok(lit()==='false,false','the booster is not lit without a missile');
      m=fire(target,shooter);t.raceTick(.016);ok(lit()==='true,true','both booster buttons light while a missile follows my truck');
      shooter.nitro=0;t.raceTick(.016);ok(lit()==='false,false','an empty booster is not offered');
      shooter.nitro=5;t.raceTick(.016);ok(lit()==='true,true','the light returns with a booster in stock');
      ok(__offroad.triggerNitro(shooter),'I fire my booster');shooter.boostAt=m.at+1;
      t.raceTick(.016);ok(m.shaken&&lit()==='false,false','the light goes out once the missile is shaken off');
      t.drawTraps(tr);t.drawItemFlight(tr,m.at+100);
      fresh();m=fire(target,shooter);t.drawTraps(tr);t.drawItemFlight(tr,m.at+100);t.shots.splice(0);t.raceTick(.016);

      // Every client shows the escape once, from the shared blast record.
      const floats=()=>g.floats.filter(f=>f.txt==='회피!').length,seenAt=t.raceClock()+900000,count=floats();
      const escaped={k:'flip',src:2,dst:1,x:target.x,y:target.y,sp:24,at:seenAt,struck:[],dodged:true};
      t.bursts.push(escaped);t.calloutDodges(seenAt+20);t.calloutDodges(seenAt+40);
      ok(floats()===count+1,'one dodge callout per blast');
      t.bursts.push({...escaped,at:seenAt+1000,dodged:false});t.calloutDodges(seenAt+1020);
      ok(floats()===count+1,'no callout for a hit');
      t.bursts.push({...escaped,k:'stun',at:seenAt+2000});t.calloutDodges(seenAt+2010);
      ok(floats()===count+2,'an EMP that its target got away from is called out too');
      t.bursts.splice(-3);
      return 'follows through steering and jumps, booster shake-off, air hover, bots, shield and guard, remote booster, stale packets, hover-aware targeting, booster light, dodge callout';
    }finally{g.cars=cars;g.mySlot=mySlot;g.pickups=pickups;t.shots.splice(0);snd.missileBlast=blast;snd.missileLaunch=launch;
      for(const button of document.querySelectorAll('#ctrl .nitro-btn'))button.classList.remove('dodge');}
  }"""),flush=True)
 finally:ctx.close()

def emp_following(b):
 ctx,p=visit(b,land=True)
 try:
  p.select_option('#soloRule','items');p.click('#btnSoloStart')
  p.wait_for_function("__offroad.G.screen==='race'")
  print('Following EMP',p.evaluate("""()=>{const {G:g,test:t,SND:snd}=__offroad,real=g.track;
    const ok=(value,message)=>{if(!value)throw Error(message)};
    const near=(a,b,slack=1e-6)=>Math.abs(a-b)<=slack;
    const cars=g.cars,mySlot=g.mySlot,pickups=g.pickups;
    // A straight flat road along x, so every distance below is exact.
    const line=Array.from({length:real.N},(_,i)=>({x:i*20,y:0,ang:0,tx:1,ty:0,nx:0,ny:1}));
    try{
      g.track={...real,N:line.length,totalLen:line.length*20,sp:line,nearbyRails:null,junction:null,sampleH:()=>0,surfaceH:()=>0,waterPools:[]};
      g.pickups=[];g.mySlot=0;
      const make=(slot,x,team)=>Object.assign(t.makeCar(slot,{vIdx:0,id:'emp-'+slot,isMe:slot===0}),
        {x,y:0,spIdx:Math.round(x/20),ang:0,team,progress:x/1e5});
      const shooter=make(0,200,'red'),target=make(1,1000,'blue'),bystander=make(2,1060,'blue');
      // The target leads, so the shooter in third finds it two places up.
      bystander.progress=(shooter.progress+target.progress)/2;g.cars=[shooter,target,bystander];
      const fresh=()=>{t.shots.splice(0);
        for(const c of g.cars){Object.assign(c,{y:0,hit:{},shield:{},guardUntil:0,useAt:0,z:0,vx:0,vy:0,nitroT:0,nitro:5,repair:0,inBrk:false,isBot:false});
          delete c.boostAt;delete c.boostFrom;delete c.motion;}
        Object.assign(shooter,{x:200,spIdx:10});Object.assign(target,{x:1000,spIdx:50});Object.assign(bystander,{x:1060,spIdx:53});};
      const fire=(from=shooter,at=target)=>{from.bag=['stun'];from.useAt=0;ok(t.useGear(from,0,'stun',at.slot),'the EMP launches');return t.shots.at(-1);};
      const land=(m,late=0)=>{t.detonate(m,m.end+late);return t.bursts.at(-1);};
      const radius=2.5*44.4,core=30;

      // It follows its target, then fixes the landing point 250 ms before it lands.
      fresh();let m=fire();
      ok(m.tx==null&&m.ty==null&&m.tk==null&&m.end-m.at===1000&&t.shotFlight('stun')===1000&&t.shotFlight('flip')===620&&!m.shaken,'no landing point at launch, and a full second in the air');
      target.vx=200;
      ok(!t.lockEmps(m.end-251)&&m.tx==null,'still following 251 ms out');
      ok(t.lockEmps(m.end-250)&&near(m.tx,1050)&&m.ty===0&&Number.isInteger(m.tk)&&Math.abs(m.tk-52.5)<=1,'fixed where the truck will be at its present speed: '+[m.tx,m.ty,m.tk]);
      target.x=1400;ok(!t.lockEmps(m.end-100)&&near(m.tx,1050),'and it does not move again');

      // The prediction carries on the truck's change of speed and direction, within reason.
      fresh();m=fire();Object.assign(target,{vx:200,vy:0,motion:[{t:m.end-250-120,vx:140,vy:-60}]});
      t.lockEmps(m.end-250);
      ok(near(m.tx,1000+200*.25+.5*500*.0625)&&near(m.ty,.5*500*.0625),'acceleration over the last tenth of a second is carried forward: '+[m.tx,m.ty]);
      fresh();m=fire();Object.assign(target,{vx:200,vy:0,motion:[{t:m.end-250-100,vx:-400,vy:0}]});
      t.lockEmps(m.end-250);
      ok(near(m.tx,1000+50+.5*1300*.0625),'a wall-stop rate is capped: '+m.tx);
      fresh();m=fire();Object.assign(target,{vx:200,vy:0,motion:[{t:m.end-250-20,vx:100,vy:0}]});
      t.lockEmps(m.end-250);
      ok(near(m.tx,1050),'too short a record is not a rate: '+m.tx);
      // Braking stops a truck, it does not send it backwards. A truck stopped by a wall stays where it is.
      fresh();m=fire();Object.assign(target,{vx:100,vy:0,motion:[{t:m.end-250-100,vx:240,vy:0}]});
      t.lockEmps(m.end-250);
      ok(near(m.tx,1000+100*100/(2*1300))&&m.tx>1000,'hard braking is carried forward only until the truck would stand: '+m.tx);
      fresh();m=fire();Object.assign(target,{vx:0,vy:0,motion:[{t:m.end-250-110,vx:300,vy:0}]});
      t.lockEmps(m.end-250);
      ok(near(m.tx,1000)&&near(m.ty,0),'a truck that has just been stopped is aimed at where it stands: '+m.tx);
      // A tick that only comes after the landing time leaves the shot following, and it lands on the truck.
      fresh();m=fire();target.vx=200;
      ok(!t.lockEmps(m.end)&&!t.lockEmps(m.end+60)&&m.tx==null,'no point is fixed once the landing time has passed');
      ok(t.lockEmps(m.end-1)&&near(m.tx,1000+200*.001),'up to the last moment it is');
      // The record keeps the newest sample that is at least 110 ms old in front.
      fresh();target.vx=10;
      for(const now of [1000,1040,1080,1120,1160,1200]){target.vx+=1;t.noteMotion(now);}
      ok(target.motion[0].t===1080&&target.motion.at(-1).t===1200&&target.motion.length===4,'velocity record trimmed to the look-back: '+target.motion.map(s=>s.t));
      // A booster kick is a step, not a rate.
      const before=target.motion.map(s=>target.vx-s.vx);
      ok(__offroad.triggerNitro(target)&&target.motion.every((s,i)=>near(target.vx-s.vx,before[i])),'the kick is added to the record too');

      // Judged on the marked point: the core stops the target for 3 s, the blast for 1.8 s, and outside it nothing.
      const marked=(dx,dy=0)=>{fresh();const shot=fire();t.lockEmps(shot.end-250);ok(near(shot.tx,1000)&&shot.ty===0,'marked on the standing truck');
        Object.assign(target,{x:1000+dx,y:dy});return shot;};
      m=marked(core);let burst=land(m);
      ok(target.hit.stun-target.hit.stunAt===3000&&!target.hit.empSplash&&burst.struck.includes(1)&&!burst.dodged,'inside the core: the full stop');
      m=marked(0,core+1);burst=land(m);
      ok(target.hit.stun-target.hit.stunAt===1800&&target.hit.empSplash===true&&!burst.dodged,'out of the core but in the blast: the shorter stop');
      m=marked(radius-1);burst=land(m);
      ok(target.hit.stun-target.hit.stunAt===1800&&!burst.dodged,'at the edge of the blast: still stopped');
      m=marked(-(radius+1));burst=land(m);
      ok(!target.hit.stun&&burst.dodged&&burst.x===1000&&near(burst.r,radius),'out of the blast: not stopped, and called a dodge');
      ok(bystander.hit.stun-bystander.hit.stunAt===1800&&bystander.hit.empSplash===true,'a bystander inside the blast takes the shorter stop');
      // The blast is an area on the ground. A truck over it is in it at any height.
      m=marked(0);target.z=40;burst=land(m);
      ok(target.hit.stun-target.hit.stunAt===3000,'a truck in mid-jump over the core takes the full stop');
      m=marked(radius-10);target.z=60;burst=land(m);
      ok(target.hit.stun-target.hit.stunAt===1800&&!burst.dodged,'nor does height take a truck out of the blast');

      // Positions are read at the landing time, not at the frame that comes after it.
      m=marked(38);target.vx=250;burst=land(m,40);
      ok(target.hit.stun-target.hit.stunAt===3000&&near(target.hit.pinX,1038),'a frame 40 ms late still finds the truck in the core it was in, and stops it where it is');
      m=marked(38);target.vx=250;burst=land(m,0);
      ok(target.hit.stun-target.hit.stunAt===1800,'and the same truck judged on time is outside the core');
      m=marked(0);bystander.x=1500;t.shots.splice(0);t.detonate({k:'stun',src:0,dst:1},t.raceClock());
      ok(target.hit.stun>0&&!bystander.hit.stun,'a shot record without a landing time is still judged by distance');

      // An air hover is above the pulse: target or bystander.
      m=marked(0);target.hit.airliftAt=m.end-10;bystander.x=1040;bystander.hit.airliftAt=m.end-3000;burst=land(m);
      ok(!target.hit.stun&&!bystander.hit.stun&&burst.dodged&&!burst.struck.length,'trucks riding an air hover are not stopped');
      // An insulator, a recovery guard or the shooter's own immunity is not a dodge.
      m=marked(0);target.shield.pulse=m.end+5000;burst=land(m);
      ok(!target.hit.stun&&!burst.dodged&&target.hit.blockAt===m.end&&target.shield.pulse===m.end+5000,'an insulator takes the hit and the credit, and stays armed');
      m=marked(0);target.guardUntil=m.end+1000;burst=land(m);
      ok(!target.hit.stun&&!burst.dodged,'a truck in its recovery guard is neither stopped nor a dodge');
      fresh();shooter.x=980;shooter.bag=['stun'];
      ok(t.useGear(shooter,0,'stun',-2),'a one-press EMP');m=t.shots.at(-1);
      ok(m.safeOwner&&m.dst===1,'its shooter is immune');t.lockEmps(m.end-250);burst=land(m);
      ok(!shooter.hit.stun&&target.hit.stun-target.hit.stunAt===3000,'and is not stopped inside its own blast');

      // An EMP that never got to fix its point lands on the truck itself.
      fresh();m=fire();target.x=1700;burst=land(m);
      ok(target.hit.stun-target.hit.stunAt===3000&&burst.x===1700&&!bystander.hit.stun,'a following EMP lands on its target');

      // A booster breaks its aim at once and the EMP drops on the spot the truck was on. The truck still has to
      // drive out of that circle before it lands.
      fresh();m=fire();target.vx=200;target.boostFrom={x:1000,y:0,vx:200,vy:0,sp:50};target.boostAt=m.at+120;
      ok(t.shakeMissiles()&&m.tx===1000&&m.ty===0&&m.tk===50&&!m.shaken&&!t.shakeMissiles()&&!t.lockEmps(m.end-250),'a booster drops the EMP on the spot the truck boosted from');
      target.x=1000+70;burst=land(m);
      ok(target.hit.stun-target.hit.stunAt===1800&&!burst.dodged,'70 px on, the truck is out of the core and still in the blast');
      fresh();m=fire();target.vx=200;target.boostFrom={x:1000,y:0,vx:200,vy:0,sp:50};target.boostAt=m.at+500;t.shakeMissiles();
      target.x=1000+160;burst=land(m);
      ok(!target.hit.stun&&burst.dodged&&burst.x===1000,'a truck that ran 160 px in the half second it had left is clear');
      // The circle rides on the truck while the EMP follows; the ball in the air leads it by the lock time at most.
      fresh();m=fire();target.vx=200;
      ok(t.previewAim(m,target,m.at).join()==='1000,0,50'&&near(t.previewAim(m,target,m.at,true)[0],1050)&&near(t.previewAim(m,target,m.end-100,true)[0],1020),'the circle is on the truck and the ball leads it by a quarter second at most');
      fresh();m=fire();target.boostFrom={x:1000,y:0,vx:0,vy:0,sp:50};target.boostAt=m.at+10;t.shakeMissiles();
      target.x=1000+radius+5;burst=land(m);
      ok(!target.hit.stun&&burst.dodged,'only clearing the blast avoids the stop');
      fresh();target.isBot=true;m=fire();
      ok(__offroad.triggerNitro(target)&&!t.shakeMissiles()&&m.tx==null,'a bot booster does not break the aim');

      // A remote truck: the point comes from its packets, and the host lands the shot a moment late to hear them.
      fresh();const peer=Object.assign(t.makeCar(1,{vIdx:0,id:'emp-peer',isRemote:true}),{team:'blue',progress:.01,spIdx:50,x:1000,y:0});
      g.cars=[shooter,peer,bystander];
      const packet=(seq,x,speed,age)=>{t.applyNetPacket([1,seq,x*10,0,speed*10,0,0,0,0,0,1,0,5,50,0,0,1],performance.now()-age,'emp-peer');};
      packet(1,1000,200,100);packet(2,1023,260,0);
      m=fire(shooter,peer);
      const grace=t.landingGrace(m);
      ok(grace>0&&grace<=120,'a shot at a remote truck lands late on the host');
      ok(!t.lockEmps(m.end+grace-251)&&t.lockEmps(m.end+grace-250),'and fixes its point that much later');
      const seen=t.impactPosition(peer);
      ok(near(m.tx,seen.x+260*.25+.5*600*.0625,3)&&near(m.ty,0,1e-6)&&t.landingGrace(m)===grace,'the point follows the packets, speed and change of speed: '+[m.tx,seen.x]);
      Object.assign(peer,{x:m.tx,y:0});peer.netBuf.length=0;packet(3,m.tx,0,0);
      burst=land(m,grace);
      ok(peer.hit.stun-peer.hit.stunAt===3000&&burst.struck.includes(1),'the remote truck is stopped where its packets put it');
      // Packets that stop coming do not hide the truck.
      fresh();Object.assign(peer,{hit:{},shield:{},guardUntil:0,x:1000,y:0});peer.netBuf.length=0;packet(4,1000,0,0);
      m=fire(shooter,peer);t.lockEmps(m.end+grace-250);peer.netBuf.at(-1).t=performance.now()-900;
      ok(t.impactPosition(peer)===null,'the newest packet is stale');burst=land(m,grace);
      ok(peer.hit.stun-peer.hit.stunAt===3000&&burst.struck.includes(1),'a stalled truck is judged where the host last saw it');
      // The same stall before the point is fixed: the shot is aimed at the truck as drawn, not ahead of it.
      fresh();Object.assign(peer,{hit:{},shield:{},guardUntil:0,x:1000,y:0,vx:250,vy:0});peer.netBuf.length=0;packet(5,1000,250,0);
      m=fire(shooter,peer);peer.netBuf.at(-1).t=performance.now()-900;
      ok(t.lockEmps(m.end+grace-250)&&m.tx===1000&&m.ty===0,'a truck whose packets stopped is aimed at where it was last seen');
      burst=land(m,grace+80);
      ok(peer.hit.stun-peer.hit.stunAt===3000,'and is not moved back by a speed it no longer has');
      g.cars=[shooter,target,bystander];fresh();m=fire();ok(t.landingGrace(m)===0,'a local truck needs no wait');

      // One-press targeting: two places up. Eight trucks, slot = rank, slot 0 leads.
      const field=Array.from({length:8},(_,i)=>Object.assign(t.makeCar(i,{vIdx:0,id:'rank-'+i,isMe:i===7}),
        {x:4000-i*300,y:0,spIdx:Math.round((4000-i*300)/20),ang:0,team:null,progress:.9-i*.1}));
      g.cars=field;g.mySlot=7;t.shots.splice(0);
      const clock=t.raceClock(),aim=(rank,k='stun')=>t.autoAttackTarget(field[rank],k,clock)?.slot;
      ok([7,6,5,4,3,2].every(rank=>aim(rank)===rank-2),'an EMP goes two places up: '+[7,6,5,4,3,2].map(r=>aim(r)));
      ok(aim(1)===0&&aim(0)===1,'second place shoots the leader and the leader shoots second place');
      ok([7,6,5,4,3,2,1].every(rank=>aim(rank,'flip')===rank-1)&&aim(0,'flip')===1,'a missile still goes one place up');
      // Fallbacks: farther ahead first, then the truck right ahead, then behind.
      field[5].hit.stun=clock+5000;ok(aim(7)===4,'eighth passes over a stopped sixth for fifth');
      for(const i of [4,3,2,1,0])field[i].guardUntil=clock+5000;ok(aim(7)===6,'with nobody farther ahead to hit, the truck right ahead');
      field[6].finished=true;ok(aim(7)===undefined,'and with nobody at all, no target');
      for(const c of field)Object.assign(c,{hit:{},guardUntil:0,finished:false,finishMs:0});
      field[1].hit.airliftAt=clock;ok(aim(3)===0&&aim(2)===0,'a hovering rival is passed over: fourth takes the leader');
      delete field[1].hit.airliftAt;
      for(const i of [0,1,2])field[i].guardUntil=clock+5000;ok(aim(3)===4&&aim(1)===3,'with nobody ahead to hit, the nearest rank behind that can be: '+[aim(3),aim(1)]);
      for(const c of field)c.guardUntil=0;
      // Teams: a team mate is never the target, wherever it ranks.
      field.forEach((c,i)=>{c.team=i%2?'red':'blue';});
      ok(aim(7)===4&&aim(3)===0&&aim(2)===1&&aim(1)===0&&aim(0)===1,'team mates are passed over in the same order: '+[7,3,2,1,0].map(r=>aim(r)));
      field.forEach(c=>{c.team=null;});
      // Small fields.
      g.cars=field.slice(0,3);ok(aim(2)===0&&aim(1)===0&&aim(0)===1,'three trucks: third shoots first');
      g.cars=field.slice(0,2);ok(aim(1)===0&&aim(0)===1,'a duel');
      // The press itself.
      g.cars=field;const me=field[7];me.bag=['stun'];me.useAt=0;t.syncBag();
      document.querySelector('#itemRack [data-slot="0"]').click();
      ok(t.shots.length===1&&t.shots[0].k==='stun'&&t.shots[0].dst===5&&t.shots[0].safeOwner&&!me.bag.length,'one press from eighth fires at sixth');

      // The driver it follows sees the blast circle and a lit booster, until the point is fixed.
      t.shots.splice(0);const lit=()=>[...document.querySelectorAll('#ctrl .nitro-btn')].some(button=>button.classList.contains('dodge'));
      Object.assign(me,{hit:{},nitro:5,nitroT:0,inBrk:false});field[5].bag=['stun'];field[5].useAt=0;
      ok(t.useGear(field[5],0,'stun',7),'an EMP at my truck');m=t.shots.at(-1);
      t.raceTick(.016);ok(lit()&&m.tx==null,'the booster lights while the EMP follows me');
      t.drawTraps(g.track);t.drawItemFlight(g.track,m.at+100);
      m.end=t.raceClock()+200;t.raceTick(.016);
      ok(m.tx!=null&&!lit(),'and goes out once the landing point is fixed');
      t.drawTraps(g.track);t.drawItemFlight(g.track,m.end-50);t.drawItemFlight(g.track,m.end+60);
      t.shots.splice(0);t.raceTick(.016);
      return 'follows then fixes its point 250 ms out, carries acceleration, core and blast and outside, landing-time positions, air hover, insulator and guard, booster, remote packets and stalls, two-places-up targeting with fallbacks, booster light';
    }finally{g.track=real;g.cars=cars;g.mySlot=mySlot;g.pickups=pickups;t.shots.splice(0);
      for(const button of document.querySelectorAll('#ctrl .nitro-btn'))button.classList.remove('dodge');}
  }"""),flush=True)
 finally:ctx.close()

def finished_trucks(b):
 ctx,p=visit(b,land=True)
 try:
  p.select_option('#soloRule','items');p.click('#btnSoloStart')
  p.wait_for_function("__offroad.G.screen==='race'")
  print('Finished trucks',p.evaluate("""()=>{const {G:g,test:t}=__offroad,real=g.track;
    const ok=(value,message)=>{if(!value)throw Error(message)};
    const near=(a,b,slack=1e-6)=>Math.abs(a-b)<=slack;
    const cars=g.cars,mySlot=g.mySlot,pickups=g.pickups,laps=g.lapsTotal;
    const line=Array.from({length:real.N},(_,i)=>({x:i*20,y:0,ang:0,tx:1,ty:0,nx:0,ny:1}));
    try{
      g.track={...real,N:line.length,totalLen:line.length*20,sp:line,nearbyRails:null,junction:null,sampleH:()=>0,surfaceH:()=>0,waterPools:[]};
      g.pickups=[];g.lapsTotal=3;
      // Eight trucks on the last lap. Slot = overall place, slot 0 ahead.
      const build=()=>{const field=Array.from({length:8},(_,i)=>Object.assign(t.makeCar(i,{vIdx:0,id:'fin-'+i,isMe:i===7}),
        {x:4000-i*300,y:0,spIdx:Math.round((4000-i*300)/20),ang:0,team:null,lap:3,cp:4,progress:2.9-i*.1,nitro:5}));
        g.cars=field;g.mySlot=7;t.shots.splice(0);return field;};
      let field=build();
      const clock=t.raceClock(),aim=(place,k)=>t.autoAttackTarget(field[place],k,clock)?.slot;
      const finish=(c,ms)=>Object.assign(c,{finished:true,finishMs:ms,lap:4,cp:0,progress:1e6-ms});

      // Places are counted among the trucks still racing.
      finish(field[0],60000);finish(field[1],61000);
      ok(!t.inRace(field[0])&&t.crossedLine(field[1])&&t.inRace(field[2])&&!t.inRace(null),'a finished truck is out of the race');
      ok(aim(7,'flip')===6&&aim(7,'stun')===5,'eighth overall, sixth of those racing: missile one place up, EMP two');
      ok(aim(4,'stun')===2&&aim(3,'stun')===2&&aim(3,'flip')===2,'third and second of those racing aim at the first of them, not at a finished truck');
      ok(aim(2,'flip')===3&&aim(2,'stun')===3&&aim(2,'spin')===3,'the first truck still racing leads for weapons and shoots behind');
      ok(aim(0,'flip')===undefined&&aim(1,'stun')===undefined,'a finished truck aims at nothing');
      ok(!t.canTarget(field[7],'flip',field[0])&&t.canTarget(field[7],'flip',field[2])&&!t.canReceiveImpact(field[1],clock),'and cannot be targeted or hit');
      field[0].bag=['flip'];ok(!t.useGear(field[0],0,'flip',-2)&&field[0].bag.length===1,'nor use an item');
      t.detonate({k:'stun',src:7,dst:1,end:clock},clock);
      ok(!field[1].hit.stun&&!field[0].hit.stun,'a blast on a finished truck does nothing to it');

      // The host hears of a remote driver's finish by a separate message. That driver's own lap count is enough.
      const peer=field[2];Object.assign(peer,{isRemote:true,lap:4,cp:0});
      peer.netBuf=[{t:performance.now(),x:peer.x,y:0,vx:0,vy:0,z:0,vz:0,ang:0,k:peer.spIdx,fl:16,lap:4,cp:0}];
      ok(!peer.finished&&t.crossedLine(peer)&&!t.inRace(peer),'a remote truck past its last lap has crossed the line before the host records it');
      ok(aim(7,'stun')===5&&aim(4,'stun')===3&&aim(4,'flip')===3&&aim(3,'flip')===4,'and is out of the order at once');
      t.detonate({k:'flip',src:7,dst:2,end:clock},clock);
      ok(!peer.hit.flip,'no shot lands on it in the meantime');
      for(const lap of [1,2,3]){peer.lap=lap;ok(t.inRace(peer),'a truck on lap '+lap+' of 3 is racing');}
      g.lapsTotal=5;peer.lap=4;ok(t.inRace(peer),'the last lap is whatever this race runs');g.lapsTotal=3;

      // A missile in the air when its target crosses the line goes on to the next truck by the same rule.
      field=build();const me=field[7];
      me.bag=['flip'];ok(t.useGear(me,0,'flip',-2),'eighth fires a missile');
      let m=t.shots[0];const launched=m.at,start={x:m.x,y:m.y};
      ok(m.dst===6&&!t.retargetShots(launched+100)&&m.dst===6,'it follows seventh while seventh is racing');
      finish(field[6],62000);
      const bursts=t.bursts.length,now=launched+310;
      ok(t.retargetShots(now)&&m.dst===5&&!m.done,'seventh finishes: the missile goes for sixth');
      ok(m.at===now&&m.end-m.at===620&&m.until===m.end&&m.tx==null,'with a full flight, still following');
      ok(near(m.x,start.x+(field[6].x-start.x)*.5)&&m.y===0&&t.bursts.length===bursts,'from where it was in the air, with no blast on the finished truck: '+m.x);
      ok(m.originZ>15&&m.originZ<32,'at the height its arc had reached, not back on the ground: '+m.originZ);
      ok(!t.retargetShots(now+50)&&m.dst===5,'and stays on its new target');
      t.detonate(m,m.end);
      ok(field[5].hit.flip>m.end&&!field[6].hit.flip,'it lands on the new target');
      // An EMP re-aims by its own rule: two places up among those racing.
      field=build();const shooter=field[7];shooter.bag=['stun'];
      ok(t.useGear(shooter,0,'stun',-2),'eighth fires an EMP');m=t.shots[0];
      ok(m.dst===5&&m.originZ===0,'at sixth');const from=m.x;field[5].vx=200;finish(field[5],62000);
      ok(t.retargetShots(m.at+400)&&m.dst===4&&m.end-m.at===1000&&m.safeOwner,'sixth finishes: the next truck two places up among those racing is fifth');
      // Its ball was drawn flying to a quarter second ahead of the truck, not to where the truck would be at landing.
      ok(near(m.x,from+(field[5].x+200*.25-from)*.4)&&m.y===0,'the ball goes on from where it was drawn: '+m.x);
      ok(m.originZ>30&&m.originZ<50,'at the height it had climbed to: '+m.originZ);
      // Once its landing point is fixed it lands there whatever the target does.
      field=build();field[7].bag=['stun'];t.useGear(field[7],0,'stun',-2);m=t.shots[0];
      t.lockEmps(m.end-250);const fixed=m.tx;finish(field[5],62000);
      ok(fixed!=null&&!t.retargetShots(m.end-100)&&m.dst===5&&m.tx===fixed,'a fixed landing point is not re-aimed');
      // A gold crate's shot goes for the next leader.
      field=build();t.shots.push({k:'flip',gold:true,src:7,dst:0,x:field[7].x,y:0,sp:field[7].spIdx,at:clock,end:clock+620,until:clock+620});
      m=t.shots[0];finish(field[0],60000);
      ok(t.retargetShots(clock+200)&&m.dst===1&&m.gold,'a gold missile goes for the new leader');
      // Nobody left to hit: the item goes back, when there is room for it.
      field=build();for(const c of field.slice(0,6))finish(c,60000+c.slot);
      const last=field[7],other=field[6];last.bag=['flip'];
      ok(t.useGear(last,0,'flip',-2)&&!last.bag.length,'two trucks left: eighth fires at seventh');m=t.shots[0];
      finish(other,70000);
      ok(t.retargetShots(m.at+200)&&m.done&&last.bag.join()==='flip','seventh finishes with nobody else racing: the missile comes back to the rack');
      ok(m.until===m.at+200&&!t.bursts.some(b=>b.at>=m.at&&b.dst===6),'and the shot ends there without a blast');
      field=build();for(const c of field.slice(0,6))finish(c,60000+c.slot);
      field[7].bag=['flip'];t.useGear(field[7],0,'flip',-2);m=t.shots[0];field[7].bag=['oil','spike','spin','flip'].slice(0,document.querySelectorAll('#itemRack .rack-row.attack button').length);
      const held=field[7].bag.join();finish(field[6],70000);
      ok(t.retargetShots(m.at+200)&&m.done&&field[7].bag.join()===held,'with the attack row full it cannot come back');
      // A shooter that has finished itself gets nothing back.
      field=build();field[7].bag=['flip'];t.useGear(field[7],0,'flip',-2);m=t.shots[0];
      finish(field[7],70000);finish(field[6],70500);
      ok(t.retargetShots(m.at+200)&&m.done&&!field[7].bag.length,'a finished shooter does not get its missile back');
      // A target that retires or leaves is treated the same way.
      field=build();field[7].bag=['flip'];t.useGear(field[7],0,'flip',-2);m=t.shots[0];field[6].retired=true;
      ok(t.retargetShots(m.at+200)&&m.dst===5,'a missile whose target retires goes for the next truck');
      // Water has no flight worth re-aiming.
      field=build();field[6].x=field[7].x+200;field[7].bag=['spin'];t.useGear(field[7],0,'spin',-2);m=t.shots[0];
      ok(m.k==='spin'&&m.dst===6,'a water jet');finish(field[6],70000);
      ok(!t.retargetShots(m.at+100)&&m.dst===6,'is left alone');
      // An EMP is in the air longer than a missile. One already on its way to a truck keeps the other weapon off that
      // truck whichever would land first: the second to land would hit a truck that is already stopped.
      field=build();field[5].bag=['stun'];ok(t.useGear(field[5],0,'stun',-2),'sixth fires an EMP');m=t.shots[0];
      ok(m.dst===3&&m.end-m.at===1000,'at fourth, landing in a second');
      const soon=m.at+150;
      ok(t.autoAttackTarget(field[4],'flip',soon)?.slot===2,'a missile that would land first passes fourth over');
      ok(t.autoAttackTarget(field[4],'spin',soon)?.slot===3,'water does not stop a truck and still goes for it');
      const total=g.track.totalLen;field[3].progress=field[4].progress+300/total;field[5].progress=field[4].progress-300/total;
      ok(t.botShotTarget(field[4],'flip',soon)?.slot!==3,'a bot holds its missile off that truck too');
      m.done=true;ok(t.botShotTarget(field[4],'flip',soon)?.slot===3&&t.autoAttackTarget(field[4],'flip',soon)?.slot===3,'with no EMP coming, fourth is the target');
      field=build();field[4].bag=['flip'];ok(t.useGear(field[4],0,'flip',-2)&&t.shots[0].dst===3,'fifth fires a missile at fourth');
      ok(t.autoAttackTarget(field[5],'stun',t.shots[0].at+150)?.slot===2,'an EMP that would land after it goes one place farther up');
      return 'places counted among racing trucks, finished and line-crossed trucks excluded, in-flight shots re-aimed by rule, returned when nobody is left, one stopping shot per truck';
    }finally{g.track=real;g.cars=cars;g.mySlot=mySlot;g.pickups=pickups;g.lapsTotal=laps;t.shots.splice(0);}
  }"""),flush=True)
 finally:ctx.close()

# Item rework tests: spring jack, oil, shields, rally boost, finished remote trucks.
# Every scenario drives the game clock by hand (performance.now) so that flight fractions are exact.
RW_PRE=r"""
const {G:g,test:t}=__offroad,real=g.track;
const ok=(v,m)=>{if(!v)throw Error(m)};
const near=(a,b,s=1e-6)=>Math.abs(a-b)<=s;
const flatRoad=pts=>({...real,sp:pts,nearbyRails:null,junction:null,biome:'dirt',sampleH:()=>0,surfaceH:()=>0,
  muds:[],iceZones:[],sandZones:[],gravelZones:[],washboards:[],waterPools:[]});
const straight=Array.from({length:real.N},(_,i)=>({x:i*20,y:0,ang:0,tx:1,ty:0,nx:0,ny:1}));
const saved={track:g.track,cars:g.cars,pickups:g.pickups,mySlot:g.mySlot,lapsTotal:g.lapsTotal};
const start=Math.ceil(performance.now());let elapsed=0;
Object.defineProperty(performance,'now',{configurable:true,value:()=>start+elapsed});
const setClock=ms=>{elapsed+=ms-t.raceClock();};
const clear=c=>{Object.assign(c,{hit:{},shield:{},guardUntil:0,useAt:0,repair:0,z:0,vx:0,vy:0,vz:0,nitroT:0,nitro:5,inBrk:false,inL:false,
  inR:false,inGas:false,jackLeap:false,jackFrom:null,jackKick:undefined,finished:false,retired:false,rallyUntil:0});
  delete c.boostAt;delete c.boostFrom;delete c.motion;};
const restore=()=>{delete performance.now;g.track=saved.track;g.cars=saved.cars;g.pickups=saved.pickups;g.mySlot=saved.mySlot;
  g.lapsTotal=saved.lapsTotal;t.shots.splice(0);t.traps.length=0;};
"""

def race_page(b,land=True):
 ctx,p=visit(b,land=land)
 p.select_option('#soloRule','items');p.click('#btnSoloStart')
 p.wait_for_function("__offroad.G.screen==='race'")
 return ctx,p

def jack_leap(b):
 ctx,p=race_page(b)
 try:
  print('Spring jack leap',p.evaluate("()=>{"+RW_PRE+r"""
   try{
    // A quarter circle of radius 250 px, 160 px of straight in front of it and a straight road after it.
    const bendPts=(()=>{const R=250,s0=160,arc=R*Math.PI/2,out=[];
      for(let i=0;i<real.N;i++){const s=i*20;let x,y,a;
        if(s<=s0){x=s;y=0;a=0;}
        else if(s<=s0+arc){const f=(s-s0)/R;x=s0+R*Math.sin(f);y=R-R*Math.cos(f);a=f;}
        else{x=s0+R;y=R+(s-s0-arc);a=Math.PI/2;}
        out.push({x,y,ang:a,tx:Math.cos(a),ty:Math.sin(a),nx:-Math.sin(a),ny:Math.cos(a)});}
      return out;})();
    const fly=(pts,{spIdx=4,speed=210,input=0,frames=220}={})=>{
      const road=flatRoad(pts),sp=pts[spIdx],car=t.makeCar(0,{vIdx:0,id:'leap-0'});clear(car);
      Object.assign(car,{x:sp.x,y:sp.y,ang:sp.ang,spIdx,vx:speed*sp.tx,vy:speed*sp.ty,bag:['jumpjack']});
      car.inR=input>0;car.inL=input<0;
      g.track=road;g.cars=[car];g.pickups=[];elapsed+=3000;const base=elapsed;
      ok(t.useGear(car,0,'jumpjack',-1),'the jack is used');
      const r={launch:Math.hypot(car.vx,car.vy),leap:car.jackLeap,top:0,above:0,frames:0,minSpeed:1e9,maxOff:0,landed:false};
      for(let i=1;i<=frames;i++){
        elapsed=base+i*1000/60;t.stepCarPhysics(car,road,1/60,t.raceClock());
        r.frames=i;r.top=Math.max(r.top,car.z);if(car.z>16)r.above++;
        if(car.z>0){r.minSpeed=Math.min(r.minSpeed,Math.hypot(car.vx,car.vy));
          let off=1e9;for(const q of pts)off=Math.min(off,Math.hypot(car.x-q.x,car.y-q.y));r.maxOff=Math.max(r.maxOff,off);}
        if(i>3&&car.z===0){r.landed=true;break;}
      }
      Object.assign(r,{time:r.frames/60,x:car.x,y:car.y,ang:car.ang,leapAfter:car.jackLeap,dx:car.x-sp.x,dy:car.y-sp.y});
      return r;};

    // On a straight: fired at 210 px/s, the spring throws the truck at 420 px/s along the road.
    const a=fly(straight);
    ok(near(a.launch,420,.5)&&a.leap===true,'fired at 210 px/s the spring throws the truck forward at 420 px/s: '+a.launch);
    ok(a.landed&&a.time>=1.4&&a.time<=1.7,'the leap takes 1.4 to 1.7 s: '+a.time);
    ok(a.dx>=600&&a.dx<=720,'and carries the truck 600 to 720 px along the road: '+a.dx);
    ok(a.top>=55&&a.top<=75,'to a top height of 55 to 75: '+a.top);
    ok(a.above/a.frames>.8,'above 16 (clear of road traps) for nearly all of the flight: '+a.above+' of '+a.frames);
    ok(near(a.y,0,.5)&&a.leapAfter===false,'it flies straight along the road, and landing ends the leap');
    const fast=fly(straight,{speed:500});
    ok(near(fast.launch,500,.5)&&fast.dx>a.dx,'a truck already faster than 420 px/s keeps its speed and goes farther: '+fast.launch+' '+fast.dx);

    // On a bend: the truck turns with the road, stays on it and keeps its speed.
    const bend=fly(bendPts);
    ok(bend.landed&&bend.maxOff<real.hw,'on a quarter circle of radius 250 px it stays within the road half width '+real.hw+': '+bend.maxOff);
    ok(bend.minSpeed>410,'and keeps its speed all the way round: '+bend.minSpeed);
    ok(bend.ang>1.2&&bend.ang<1.9,'having turned with the road: '+bend.ang);

    // Steering moves the line to one side, either way and equally.
    const left=fly(straight,{input:-1}),right=fly(straight,{input:1});
    ok(right.y>a.y+10&&left.y<a.y-10&&Math.abs(right.y+left.y)<4&&Math.abs(right.y)<real.hw,'steering picks a lane: '+left.y+' / '+right.y);
    ok(right.dx>550&&left.dx>550,'without losing the distance: '+left.dx+' / '+right.dx);

    // Ordinary gravity (540) outside a leap, 205 inside it, and a stale leap flag does not count.
    {const road=flatRoad(straight),car=t.makeCar(0,{vIdx:0,id:'leap-1'});clear(car);g.track=road;g.cars=[car];
     const fall=(leap,jumpAt)=>{Object.assign(car,{x:200,y:0,ang:0,spIdx:10,vx:200,vy:0,z:3,vz:250,jackLeap:leap});car.hit.jumpjackAt=jumpAt;
       t.stepCarPhysics(car,road,1/60,t.raceClock());return car.vz;};
     elapsed+=3000;const now=t.raceClock();
     ok(near(fall(false,now),250-540/60,.8),'a natural jump right after a leap falls under gravity 540: '+car.vz);
     ok(near(fall(true,now),250-205/60,.8),'a leap falls under gravity 205: '+car.vz);
     ok(near(fall(true,now-2200),250-540/60,.8),'a leap flag older than its flight does not slow the fall: '+car.vz);
    }

    // A remote truck gets the pose on the host, and no throw: its own game throws it.
    {const road=flatRoad(straight),peer=t.makeCar(1,{id:'leap-peer',isRemote:true,vIdx:0}),me=t.makeCar(0,{vIdx:0,id:'leap-me'});
     clear(peer);Object.assign(peer,{x:300,y:0,ang:0,spIdx:15,vx:210,vy:0,bag:['jumpjack']});g.track=road;g.cars=[me,peer];elapsed+=3000;
     ok(t.useGear(peer,0,'jumpjack',-1),'the host accepts a remote driver jack');
     ok(peer.z>1&&peer.vz>100&&peer.vx===210&&peer.vy===0&&!peer.jackLeap&&peer.jackKick===undefined,'a remote truck gets the pose and no throw');
     elapsed+=100;t.applyJackPose(peer,t.raceClock());ok(peer.vx===210&&!peer.jackLeap,'and none when the same pose is applied again');
    }

    // The throw happens once per jump time.
    {const road=flatRoad(straight),car=t.makeCar(0,{vIdx:0,id:'leap-2'});clear(car);g.track=road;g.cars=[car];
     Object.assign(car,{x:300,y:0,ang:0,spIdx:15,vx:210,vy:0,bag:['jumpjack']});elapsed+=3000;
     ok(t.useGear(car,0,'jumpjack',-1)&&near(car.vx,420,.01)&&car.jackLeap,'the use throws the truck');
     car.vx=100;car.vy=0;elapsed+=50;t.applyJackPose(car,t.raceClock());
     ok(car.vx===100,'the same jump time applied again (snapshot, packet) does not throw it twice');
     const was=car.hit.jumpjackAt;car.hit.jumpjackAt=was+1;t.applyJackPose(car,t.raceClock());
     ok(near(car.vx,420,.01),'a new jump time does');
    }
    // The forward throw is given only while the jack is fresh, for a truck this game drives, and along the road.
    {const road=flatRoad(straight);g.track=road;
     const pose=(elapsedS,{ang=0,rise=0,remote=false,speed=210,spIdx=15}={})=>{
       const car=t.makeCar(remote?1:0,{vIdx:0,id:'pose-'+Math.random(),isRemote:remote});clear(car);
       g.cars=[car];g.track=rise?{...road,surfaceH:()=>rise}:road;elapsed+=50;const now=t.raceClock();
       Object.assign(car,{x:300,y:0,ang,spIdx,vx:speed*Math.cos(ang),vy:speed*Math.sin(ang)});
       car.hit.jumpjackAt=now-elapsedS*1000;car.hit.jumpjackFloor=0;
       t.applyJackPose(car,now);g.track=road;
       return {car,speed:Math.hypot(car.vx,car.vy),z:car.z,vz:car.vz,leap:car.jackLeap,kick:car.jackKick,ang:car.ang};};
     for(const e of [.1,.5]){const r=pose(e);
       ok(r.leap===true&&r.kick!==undefined&&near(r.speed,420,.01)&&r.z>1&&near(r.vz,164-205*e,1e-6),'jack at elapsed '+e+' s: thrown at 420 px/s, in the air: '+JSON.stringify({leap:r.leap,speed:r.speed,z:r.z,vz:r.vz}));}
     for(const e of [.7,1.5]){const r=pose(e);
       ok(r.leap===false&&r.kick===undefined&&near(r.speed,210,1e-6)&&r.z===0&&r.vz===0,'a late snapshot at '+e+' s does nothing to a truck this game drives: '+JSON.stringify({leap:r.leap,speed:r.speed,z:r.z,vz:r.vz}));
       const far=pose(e,{remote:true});
       ok(!far.leap&&far.kick===undefined&&near(far.speed,210,1e-6)&&far.z>1&&near(far.vz,164-205*e,1e-6),'the same snapshot poses a truck another driver is flying by the formula: '+JSON.stringify({z:far.z,vz:far.vz}));}
     {const r=pose(.59);ok(r.leap===true,'.59 s is still fresh');const q=pose(.6);ok(q.leap===false&&near(q.speed,210,1e-6),'.6 s is not');}
     ok(pose(1.6).z===0&&pose(1.7).leap===false,'at the end of the flight (1.6 s) no pose is set at all');
     // A rise in the road since the host measured it.
     {const r=pose(.1,{rise:20});ok(r.leap===true&&r.z>=1.1&&near(r.speed,420,.01),'a rise of 20 in the floor at 0.1 s still leaps: '+JSON.stringify(r.z));
      const q=pose(.7,{rise:20});ok(q.leap===false&&q.z===0,'a late snapshot over the same rise leaves a local truck on the ground: '+q.z);
      const far=pose(.7,{rise:20,remote:true});ok(!far.leap&&far.z>1,'and gives a remote truck only the formula: '+far.z);
      const w=pose(.7,{rise:80});ok(w.z===0&&!w.leap,'a late pose that the road swallows sets nothing: '+w.z);}
     // A remote truck is never thrown here, whatever the time.
     {const r=pose(.1,{remote:true});ok(!r.leap&&r.kick===undefined&&near(r.speed,210,1e-6)&&r.z>1,'a remote truck gets the pose and no throw even when fresh: '+JSON.stringify([r.leap,r.speed,r.z]));}
     // Heading: along the road, or its own when it is within 60 degrees of it.
     const deg=Math.PI/180;
     for(const [name,ang] of [['backwards',Math.PI],['across the road (+90)',Math.PI/2],['across the road (-90)',-Math.PI/2],['61 degrees off',61*deg],['-120 degrees off',-120*deg]]){
       const r=pose(.1,{ang});ok(r.leap&&near(r.ang,0,1e-9)&&near(r.speed,420,.01)&&near(r.car.vx,420,.01)&&Math.abs(r.car.vy)<1e-6,'a truck facing '+name+' is thrown along the road at 420 px/s: '+JSON.stringify([r.ang,r.car.vx,r.car.vy]));}
     for(const [name,ang] of [['45 degrees',45*deg],['-45 degrees',-45*deg],['59 degrees',59*deg]]){
       const r=pose(.1,{ang});ok(r.leap&&near(r.ang,ang,1e-9)&&near(r.speed,420,.01)&&near(Math.atan2(r.car.vy,r.car.vx),ang,1e-9),'a truck '+name+' off the road keeps its own heading and 420 px/s: '+JSON.stringify([r.ang,r.speed]));}
     g.cars=[t.makeCar(0,{vIdx:0,id:'leap-x'})];}
    // A truck hit mid-leap is no longer leaping, and a natural jump afterwards falls under ordinary gravity.
    for(const k of ['flip','stun']){
      const road=flatRoad(straight),car=t.makeCar(0,{vIdx:0,id:'leap-hit-'+k,isMe:true});clear(car);g.track=road;g.cars=[car];g.mySlot=0;
      Object.assign(car,{x:300,y:0,ang:0,spIdx:15,vx:210,vy:0,bag:['jumpjack','medkit']});elapsed+=3000;
      ok(t.useGear(car,0,'jumpjack',-1)&&car.jackLeap===true,k+': leaping');
      for(let i=0;i<20;i++){elapsed+=1000/60;t.stepCarPhysics(car,road,1/60,t.raceClock());}
      ok(car.z>20&&car.jackLeap===true,k+': in the air still leaping: '+car.z);
      const now=t.raceClock();ok(t.impact(car,k,now)&&car.hit[k]>now,k+': hit mid-leap');
      ok(car.jackLeap===false,k+': a truck stopped in the air is no longer leaping');
      car.useAt=0;ok(t.useGear(car,0,'medkit',-1),k+': the repair kit is used');
      Object.assign(car,{z:3,vz:250,vx:200,vy:0,x:300,spIdx:15});car.hit.jumpjackAt=t.raceClock()-300;
      t.stepCarPhysics(car,road,1/60,t.raceClock());
      ok(near(car.vz,250-540/60,.8),k+': after the repair a natural jump falls with gravity 540, not 205: '+car.vz);
    }
    return 'straight '+[a.dx,a.time,a.top].map(Math.round)+', bend off-centre '+Math.round(bend.maxOff)+', lanes '+Math.round(left.y)+'/'+Math.round(right.y);
   }finally{restore();}
  }"""),flush=True)
 finally:ctx.close()

def jack_answer(b):
 ctx,p=race_page(b)
 try:
  print('Spring jack as an answer',p.evaluate("()=>{"+RW_PRE+r"""
   try{
    const road=flatRoad(straight);g.track=road;g.pickups=[];g.mySlot=0;
    const make=(slot,x,team,extra={})=>Object.assign(t.makeCar(slot,{vIdx:0,id:'ja-'+slot,...extra}),{x,y:0,spIdx:Math.round(x/20),ang:0,team,progress:x/1e5});
    const shooter=make(0,200,'red'),target=make(1,1000,'blue'),bystander=make(2,1040,'blue'),peer=make(1,1000,'blue',{isRemote:true});
    const flights={flip:t.shotFlight('flip'),stun:t.shotFlight('stun')},lag=t.netLag();
    ok(flights.flip===620&&flights.stun===1000&&lag>0&&lag<=120,'flight times '+JSON.stringify(flights)+' lag '+lag);
    const reset=()=>{t.shots.splice(0);
      for(const c of [shooter,target,bystander,peer])clear(c);
      Object.assign(shooter,{x:200,spIdx:10});Object.assign(target,{x:1000,spIdx:50,isBot:false});
      Object.assign(peer,{x:1000,spIdx:50});Object.assign(bystander,{x:1040,spIdx:52});
      elapsed+=5000;t.markControl();};
    // One scenario. frac = when the target fires its jack, as a share of the shot's flight.
    const run=(kind,frac,o={})=>{
      reset();const tgt=o.remote?peer:target;g.cars=[shooter,tgt,bystander];if(o.bot)tgt.isBot=true;
      const refresh=()=>{if(o.remote)tgt.netBuf=[{t:performance.now(),x:tgt.x,y:tgt.y,vx:0,vy:0,z:0,vz:0,ang:0,k:tgt.spIdx,fl:0,lap:1,cp:0}];};
      const jack=()=>{tgt.bag=['jumpjack'];tgt.useAt=0;refresh();ok(t.useGear(tgt,0,'jumpjack',-1),'the jack is used at '+frac);};
      const stepTo=until=>{
        while(t.raceClock()+1000/60<=until){elapsed+=1000/60;refresh();
          if(o.fly&&!tgt.isBot&&!tgt.isRemote)t.stepCarPhysics(tgt,road,1/60,t.raceClock());t.raceTick(1/60);}
        elapsed+=until-t.raceClock();refresh();t.raceTick(.001);};
      refresh();
      if(o.before!=null)jack(),stepTo(t.raceClock()+o.before);
      shooter.bag=[kind];shooter.useAt=0;refresh();ok(t.useGear(shooter,0,kind,tgt.slot),'the '+kind+' launches '+JSON.stringify({ready:t.gearReady(shooter,kind,t.raceClock()),canT:t.canTarget(shooter,kind,tgt),pos:!!t.impactPosition(tgt),bag:shooter.bag,use:shooter.useAt,now:t.raceClock(),inRace:t.inRace(shooter),tin:t.inRace(tgt),cars:g.cars.length}));
      const m=t.shots.at(-1);
      if(o.before==null){stepTo(m.at+frac*flights[kind]);jack();}
      const fromAt=tgt.jackFrom?.at;
      stepTo(m.end+400);
      const burst=t.bursts.filter(x=>x.at>=m.at&&x.k===kind).at(-1);
      return {m,burst,done:m.done,shaken:!!m.shaken,leapt:m.leapt,tx:m.tx,ty:m.ty,tk:m.tk,flipped:tgt.hit.flip>0,stunned:tgt.hit.stun>0,
        by:bystander.hit.stun>0,struck:burst?.struck||[],dodged:!!burst?.dodged,fromAt,launch:m.at,end:m.end,x:tgt.x,z:tgt.z};
    };
    const out=[];
    // Early enough: both shots lose the truck. Flying away, and not.
    for(const fly of [true,false])for(const frac of [.2,.5,.74]){
      let r=run('flip',frac,{fly});
      ok(r.done&&r.shaken&&r.leapt===1&&r.dodged&&!r.flipped&&!r.struck.length,'missile, jack at '+frac+' fly '+fly+': '+JSON.stringify(r));
      ok(near(r.tx,1000,.5)&&r.ty===0&&Number.isInteger(r.tk),'it flies on to where the truck would have driven (it was standing): '+r.tx);
      r=run('stun',frac,{fly});
      ok(r.done&&r.leapt===1&&!r.shaken&&near(r.tx,1000,.5)&&r.ty===0&&Number.isInteger(r.tk)&&r.tk===50,'EMP, jack at '+frac+' fly '+fly+' lands on the spot the truck sprang from: '+JSON.stringify(r));
      ok(r.dodged&&!r.stunned&&!r.struck.includes(1)&&r.by&&r.struck.includes(2),'the truck is not stopped, a bystander on that spot is: '+JSON.stringify(r));
      out.push(frac);
    }
    // A moving truck: the missile flies on to where it would have been at the moment it lands.
    {reset();g.cars=[shooter,target,bystander];target.vx=200;shooter.bag=['flip'];ok(t.useGear(shooter,0,'flip',1),'launch');
     const m=t.shots.at(-1);elapsed+=.3*620;target.bag=['jumpjack'];ok(t.useGear(target,0,'jumpjack',-1),'jack');t.raceTick(.016);
     ok(m.shaken&&near(m.tx,1000+200*(m.end-target.jackFrom.at)/1000,1e-6),'the missile is aimed where a truck at 200 px/s would have driven: '+m.tx);}
    // Too late: the shot is judged as before.
    for(const frac of [.8,.95]){
      let r=run('flip',frac,{fly:true});
      ok(r.done&&!r.shaken&&r.leapt===undefined&&r.flipped&&r.struck.includes(1)&&!r.dodged,'missile, jack at '+frac+' still hits: '+JSON.stringify(r));
      r=run('stun',frac,{fly:true});
      ok(r.done&&r.leapt===undefined&&r.stunned&&r.struck.includes(1)&&!r.dodged,'EMP, jack at '+frac+' still stops the truck: '+JSON.stringify(r));
      r=run('stun',frac,{fly:false});
      ok(r.stunned&&r.leapt===undefined,'and so does one that has not flown away: '+JSON.stringify(r));
    }
    // The window is closed by the shot, not by the clock alone: a jack fired before the shot, or in the same millisecond, is no answer.
    for(const kind of ['flip','stun']){
      let r=run(kind,0,{fly:true});
      ok(!r.shaken&&r.leapt===undefined&&(kind==='flip'?r.flipped:r.stunned),kind+' launched in the very millisecond of the jack is not escaped: '+JSON.stringify(r));
      r=run(kind,0,{fly:true,before:100});
      ok(r.fromAt<r.launch&&!r.shaken&&r.leapt===undefined&&(kind==='flip'?r.flipped:r.stunned),kind+' launched after the jack is not escaped: '+JSON.stringify(r));
    }
    // A bot does not use a jack as an answer.
    for(const kind of ['flip','stun']){
      const r=run(kind,.2,{bot:true,fly:false});
      ok(r.fromAt===undefined&&!r.shaken&&r.leapt===undefined&&(kind==='flip'?r.flipped:r.stunned),'a bot jack at 0.2 of a '+kind+' hits: '+JSON.stringify(r));
    }
    // A remote driver press reaches the host late and is dated back by that lag.
    for(const kind of ['flip','stun']){
      const f=flights[kind],esc=.75+lag/f*.5,late=.75+lag/f+.06;
      let r=run(kind,esc,{remote:true});
      ok(r.leapt===1&&(kind==='flip'?r.shaken&&!r.flipped:!r.stunned&&r.tx===1000)&&r.dodged,'remote '+kind+': a press '+(esc*f).toFixed(0)+' ms in reaches the host late and still counts: '+JSON.stringify(r));
      r=run(kind,esc,{});
      ok(r.leapt===undefined&&(kind==='flip'?r.flipped:r.stunned),'the same moment for a local truck is too late: '+JSON.stringify(r));
      r=run(kind,late,{remote:true});
      ok(r.leapt===undefined&&(kind==='flip'?r.flipped:r.stunned),'remote '+kind+': later than that it hits: '+JSON.stringify(r));
    }

    // With a 90 ms lag a press that reaches the host 50 ms after the launch was fired before it: no answer. 150 ms after: it was fired 60 ms after.
    {const was=t.RTC.rtt;t.RTC.rtt=180;
     try{ok(t.netLag()===90,'netLag is 90 with a 180 ms round trip: '+t.netLag());
      for(const kind of ['flip','stun']){
        const f=flights[kind];
        let r=run(kind,50/f,{remote:true});
        ok(r.leapt===undefined&&!r.shaken&&(kind==='flip'?r.flipped:r.stunned)&&!r.dodged,'remote '+kind+': a press 50 ms after the launch (lag 90) is not an answer: '+JSON.stringify(r));
        ok(near(r.fromAt-r.launch,50,.01),'(the press was recorded 50 ms after the launch: '+(r.fromAt-r.launch)+')');
        r=run(kind,89/f,{remote:true});
        ok(r.leapt===undefined&&(kind==='flip'?r.flipped:r.stunned),'remote '+kind+': 89 ms after is still not (fired 1 ms before the launch): '+JSON.stringify(r));
        r=run(kind,91/f,{remote:true});
        ok(r.leapt===1&&r.dodged&&(kind==='flip'?!r.flipped:!r.stunned),'remote '+kind+': 91 ms after is: '+JSON.stringify(r));
        r=run(kind,150/f,{remote:true});
        ok(r.leapt===1&&r.dodged&&(kind==='flip'?!r.flipped&&r.shaken:!r.stunned),'remote '+kind+': a press 150 ms after the launch (lag 90) is an answer: '+JSON.stringify(r));
        r=run(kind,50/f,{});
        ok(r.leapt===1&&r.dodged,'the same 50 ms press by a local truck is an answer (no lag to subtract): '+JSON.stringify(r));
        // The other end of the window: fired + lag may not pass three quarters of the flight.
        r=run(kind,.75+88/f,{remote:true});
        ok(r.leapt===1,'remote '+kind+': pressed so that it was fired 2 ms inside three quarters: '+JSON.stringify(r));
        r=run(kind,.75+92/f,{remote:true});
        ok(r.leapt===undefined,'remote '+kind+': 2 ms outside: '+JSON.stringify(r));
      }
     }finally{t.RTC.rtt=was;}}

    // counterOpportunity('jumpjack'): only while a following missile or EMP has a quarter of its flight left.
    reset();g.cars=[shooter,target,bystander];
    const fire=k=>{shooter.bag=[k];shooter.useAt=0;ok(t.useGear(shooter,0,k,1),'launch '+k);return t.shots.at(-1);};
    const co=(m,f)=>{setClock(m.at+f*(m.end-m.at));return t.counterOpportunity(target,'jumpjack',t.raceClock());};
    ok(!t.counterOpportunity(target,'jumpjack',t.raceClock()),'no shot, no prompt');
    for(const k of ['flip','stun']){
      reset();g.cars=[shooter,target,bystander];const m=fire(k);
      ok(co(m,0)&&co(m,.5)&&co(m,.75),k+': prompt from launch to three quarters of the flight');
      ok(!co(m,.76)&&!co(m,.95),k+': and not after');
      ok(co(m,.4)&&!(()=>{target.isBot=true;const v=co(m,.4);target.isBot=false;return v;})(),k+': never for a bot');
      ok(!(()=>{m.tx=1000;const v=co(m,.4);m.tx=null;return v;})(),k+': not once its landing point is fixed');
      ok(!(()=>{target.z=30;const v=co(m,.4);target.z=0;return v;})()&&!(()=>{target.guardUntil=m.end+9;const v=co(m,.4);target.guardUntil=0;return v;})(),k+': not while airborne or guarded');
      ok(!(()=>{target.hit.stun=m.end+5000;const v=co(m,.4);delete target.hit.stun;return v;})(),k+': not while stopped');
      const channel=k==='flip'?'water':'pulse';
      ok(!(()=>{target.shield[channel]=m.end+5000;const v=co(m,.4);target.shield={};return v;})(),k+': not when a shield already covers it');
      ok(co(m,.4)===true,k+': prompt is back after those');
    }
    reset();g.cars=[shooter,target,bystander];shooter.x=900;ok(t.useGear((shooter.bag=['spin'],shooter),0,'spin',1),'water cannon launches');
    ok(!co(t.shots.at(-1),.1),'a water cannon is no reason for a jack');
    // The rack lights the slot.
    reset();g.cars=[shooter,target,bystander];g.mySlot=1;target.bag=['jumpjack','medkit'];{const m=fire('flip');
      const lit=f=>{co(m,f);t.syncBag();return !!document.querySelector('#itemRack [data-item="jumpjack"].counter-ready:enabled');};
      ok(lit(.3)&&!lit(.8),'the rack slot is highlighted during the window only');}
    g.mySlot=0;

    // An air hover and a booster still work as before.
    reset();g.cars=[shooter,target,bystander];{const m=fire('flip');elapsed+=.5*620;target.bag=['airlift'];ok(t.useGear(target,0,'airlift',-1),'hover');
      t.raceTick(.016);setClock(m.end+10);t.raceTick(.016);
      const burst=t.bursts.filter(x=>x.at>=m.at&&x.k==='flip').at(-1);
      ok(m.done&&!m.leapt&&!target.hit.flip&&burst.dodged,'an air hover still escapes a missile');}
    reset();g.cars=[shooter,target,bystander];{const m=fire('flip');elapsed+=.3*620;ok(__offroad.triggerNitro(target)&&target.boostAt>m.at,'booster');
      t.raceTick(.016);ok(m.shaken&&!m.leapt,'a booster still shakes a missile off');setClock(m.end+10);t.raceTick(.016);
      ok(m.done&&!target.hit.flip,'and it escapes');}
    reset();g.cars=[shooter,target,bystander];{const m=fire('stun');elapsed+=.3*1000;target.vx=200;ok(__offroad.triggerNitro(target),'booster');
      t.raceTick(.016);ok(!m.leapt&&m.tx===1000&&m.tk===50,'a booster still drops an EMP on the spot the truck boosted from');}
    return 'early jacks escape a missile and an EMP, late ones do not, bots and earlier jacks do not, remote presses dated back, prompt window, hover and booster unchanged';
   }finally{restore();}
  }"""),flush=True)
 finally:ctx.close()

def jack_rack_timing(b):
 # Real time on purpose: the highlight must come on in the tick of the launch and go out on its own timer.
 ctx,p=race_page(b)
 try:
  print('Spring jack rack highlight',p.evaluate("async()=>{"+RW_PRE+r"""
   delete performance.now;
   const sleep=ms=>new Promise(r=>setTimeout(r,ms));
   try{
    const road=flatRoad(straight);g.track=road;g.pickups=[];
    const mk=(slot,x,extra={})=>Object.assign(t.makeCar(slot,{vIdx:0,id:'rk-'+slot,...extra}),{x,y:0,spIdx:Math.round(x/20),ang:0,team:null,lap:1,cp:0,progress:x/1e5});
    const shooter=mk(0,200),target=mk(1,1000,{isMe:true});
    const slot=()=>document.querySelector('#itemRack [data-item="jumpjack"]');
    const lit=()=>!!document.querySelector('#itemRack [data-item="jumpjack"].counter-ready:enabled');
    const out=[];
    for(const kind of ['flip','stun']){
      t.shots.splice(0);for(const c of [shooter,target])clear(c);
      g.cars=[shooter,target];g.mySlot=1;target.bag=['jumpjack'];t.markControl();t.syncBag();
      ok(slot()&&!lit(),kind+': idle, not highlighted');
      const now=t.raceClock();
      ok(t.launchItemShot(shooter,kind,target,now),kind+': launched at my truck');
      const m=t.shots.at(-1);
      ok(lit(),kind+': highlighted in the very tick of the launch, without waiting for the HUD');
      const close=m.at+.75*(m.end-m.at);
      let litBefore=false,off=null;
      while(off===null&&t.raceClock()<close+250){
        const c=t.raceClock(),l=lit();
        if(l&&c>=close-60&&c<close)litBefore=true;
        if(!l)off=c;
        await sleep(2);
      }
      ok(off!==null,kind+': the highlight goes out by itself');
      ok(litBefore,kind+': and it was still on in the last 60 ms of the window');
      ok(off-close>=-2&&off-close<=35,kind+': it goes out within ~20 ms of the window closing ('+(off-close).toFixed(1)+' ms, limit 35; the HUD alone would take up to 110)');
      out.push(kind+' '+(off-close).toFixed(1)+' ms after close');
    }
    // A shot at a rival's truck does not light my rack.
    t.shots.splice(0);for(const c of [shooter,target])clear(c);shooter.isMe=true;target.isMe=false;g.mySlot=0;shooter.bag=['jumpjack'];t.syncBag();
    ok(t.launchItemShot(target,'flip',shooter,t.raceClock())&&lit(),'a shot at my truck from the other side lights it');
    t.shots.splice(0);t.syncBag();ok(!lit(),'and a cleared shot puts it out');
    return out.join(', ');
   }finally{restore();t.syncBag();}
  }"""),flush=True)
 finally:ctx.close()

def oil_slick(b):
 ctx,p=race_page(b)
 try:
  print('Oil slick',p.evaluate("()=>{"+RW_PRE+r"""
   try{
    const road=flatRoad(straight);g.track=road;g.pickups=[];g.mySlot=0;
    const mk=(slot,extra={})=>Object.assign(t.makeCar(slot,{vIdx:0,id:'oil-'+slot,...extra}),{x:1000,y:0,spIdx:50,ang:0});
    const me=mk(0),a=mk(1),b2=mk(2),c3=mk(3);g.cars=[me,a,b2,c3];
    let tid=900;const slick=(x,y,extra={})=>{const s={id:++tid,k:'oil',owner:'someone-else',team:null,x,y,sp:50,ang:0,arm:0,end:t.raceClock()+30000,victims:[],...extra};t.traps.push(s);return s;};
    const reset=()=>{t.traps.length=0;for(const c of g.cars){clear(c);Object.assign(c,{x:300,y:300,spIdx:15,team:null});}elapsed+=1000;t.markControl();};
    const caught=(dx,dy)=>{reset();const s=slick(1000,0);Object.assign(a,{x:1000+dx,y:dy,spIdx:50});t.raceTick(.016);return a.hit.oil>0;};
    // Along its length: 64.5 px, across it: 34.5 px.
    for(const dx of [60,-60])ok(caught(dx,0),'a truck '+dx+' px along the slick is caught');
    for(const dy of [30,-30])ok(caught(0,dy),'a truck '+dy+' px to its side is caught');
    for(const dx of [68,-68])ok(!caught(dx,0),'a truck '+dx+' px along the slick is not');
    for(const dy of [37,-37])ok(!caught(0,dy),'a truck '+dy+' px to its side is not');
    ok(caught(0,0),'the middle is');
    // The ellipse is the old one, scaled: 43 x 23 became 64.5 x 34.5, a factor of 1.5.
    ok(caught(45,0)&&caught(0,25)&&!caught(46,25),'the corner of its bounding box is outside');
    // A slick turned across the road is turned in the same way.
    {reset();const s=slick(1000,0,{ang:Math.PI/2});Object.assign(a,{x:1000,y:60,spIdx:50});t.raceTick(.016);ok(a.hit.oil>0,'a slick turned a quarter round reaches 60 px along its own length');
     reset();slick(1000,0,{ang:Math.PI/2});Object.assign(a,{x:1000+30,y:0});t.raceTick(.016);ok(a.hit.oil>0,'and 30 px across it');
     reset();slick(1000,0,{ang:Math.PI/2});Object.assign(a,{x:1000+37,y:0});t.raceTick(.016);ok(!a.hit.oil,'but not 37');}
    // The effect lasts 5400 ms.
    reset();slick(1000,0);Object.assign(a,{x:1000,y:0});const hitAt=t.raceClock();t.raceTick(.016);
    ok(a.hit.oil-a.hit.oilAt===5400&&a.hit.oilAt===hitAt,'the slick lasts 5400 ms: '+(a.hit.oil-a.hit.oilAt));
    ok(t.raceEffects(a,.01).grip<1,'it takes the grip while it lasts');
    elapsed+=5399;ok(t.raceEffects(a,.01).grip<1,'to the last millisecond');
    elapsed+=1;ok(t.raceEffects(a,.01).grip===1,'and not after it');
    // Two victims use the slick up.
    reset();const two=slick(1000,0);for(const c of [a,b2,c3])Object.assign(c,{x:1000,y:0,spIdx:50});t.raceTick(.016);
    ok(!t.traps.includes(two)&&[a,b2,c3].filter(c=>c.hit.oil>0).length===2,'two victims end the slick and a third is not caught');
    ok(two.victims.length===2,'two victims recorded');
    // Not the owner, not a teammate.
    reset();const own=slick(1000,0,{owner:a.id,team:'red'});a.team='red';b2.team='red';c3.team='blue';
    for(const c of [a,b2,c3])Object.assign(c,{x:1000,y:0,spIdx:50});t.raceTick(.016);
    ok(!a.hit.oil&&!b2.hit.oil&&c3.hit.oil>0,'the owner and teammates drive through it; a rival does not');
    // It is drawn 1.5 times larger.
    reset();slick(1000,0);t.drawTraps(g.track);
    // Bots look for oil 72 px ahead, for spikes still 48.
    const bot=Object.assign(t.makeCar(1,{isBot:true,id:'oil-bot',vIdx:0}),{x:1000,y:0,spIdx:50,ang:0});g.cars=[me,bot];
    const botUses=(k,ahead)=>{t.traps.length=0;for(const c of g.cars){clear(c);}Object.assign(bot,{x:1000,y:0,vx:0,vy:0});elapsed+=1000;t.markControl();
      t.traps.push({id:++tid,k,owner:'x',team:null,x:1000+ahead,y:0,sp:51,ang:0,arm:0,end:t.raceClock()+30000,victims:[]});
      bot.bag=['jumpjack'];t.useBotGear(bot,t.raceClock());return bot.bag.length===0;};
    ok(botUses('oil',70)&&!botUses('oil',74),'a bot sees an oil slick 70 px ahead, not 74');
    ok(botUses('spike',46)&&!botUses('spike',52),'and spikes 46 px ahead, not 52');
    return 'reach 64.5 x 34.5, 5400 ms, two victims, owner and team exempt, bots look 72 px';
   }finally{restore();}
  }"""),flush=True)
 finally:ctx.close()

def shield_rules(b):
 ctx,p=race_page(b)
 try:
  print('Shields hold for their whole time',p.evaluate("()=>{"+RW_PRE+r"""
   try{
    const road=flatRoad(straight);g.track=road;g.pickups=[];g.mySlot=0;
    const mk=(slot,x,extra={})=>Object.assign(t.makeCar(slot,{vIdx:0,id:'sh-'+slot,...extra}),{x,y:0,spIdx:Math.round(x/20),ang:0,team:null});
    const me=mk(0,1000,{isMe:true}),rival=mk(1,1040),third=mk(2,200);g.cars=[me,rival,third];
    let tid=700;
    const reset=()=>{t.traps.length=0;t.shots.splice(0);for(const c of g.cars){clear(c);}Object.assign(me,{x:1000,spIdx:50});Object.assign(rival,{x:1040,spIdx:52});Object.assign(third,{x:200,spIdx:10});elapsed+=1000;t.markControl();};
    const use=(c,k)=>{c.bag=[k];c.useAt=0;ok(t.useGear(c,0,k,-1),'use '+k);return t.raceClock();};
    const trap=(k,x)=>{const s={id:++tid,k,owner:'someone-else',team:null,x,y:0,sp:Math.round(x/20),ang:0,arm:0,end:t.raceClock()+60000,victims:[]};t.traps.push(s);return s;};
    const emp=(src,dst,now)=>{t.detonate({k:'stun',src,dst},now);return t.bursts.at(-1);};

    // Sealant and grip pads: two sets of spikes or two slicks inside their time, none after.
    for(const [item,hit,channel,ms] of [['seal','spike','tread',15000],['tread','oil','grip',15000]]){
      reset();const at=use(me,item);
      ok(me.shield[channel]===at+ms,item+' lasts '+ms+' ms: '+(me.shield[channel]-at));
      trap(hit,me.x);t.raceTick(.016);ok(!me.hit[hit],item+': first '+hit+' is turned away');
      elapsed+=6000;trap(hit,me.x);t.raceTick(.016);ok(!me.hit[hit]&&me.shield[channel]===at+ms,item+': and the second, with the shield still armed');
      setClock(at+ms-1);ok(!t.impact(me,hit,t.raceClock())&&!me.hit[hit],item+': to the last millisecond');
      setClock(at+ms);ok(t.impact(me,hit,t.raceClock())&&me.hit[hit]>0,item+': and not after');
      // Used while the effect is on: it clears the effect and is still armed.
      reset();ok(t.impact(me,hit,t.raceClock())&&me.hit[hit]>t.raceClock(),'the '+hit+' lands first');
      const now=use(me,item);
      ok(!me.hit[hit]&&me.shield[channel]===now+ms,item+' used while hit clears the '+hit+' and is still armed');
      ok(!t.impact(me,hit,now+100)&&!t.impact(me,hit,now+8000),item+': the next ones are turned away');
    }
    // Grip pads: 1.25 times the cornering grip while armed.
    {const lateral=armed=>{const c=t.makeCar(0,{vIdx:0,id:'sh-grip'});clear(c);Object.assign(c,{x:400,y:0,ang:0,spIdx:20,vx:0,vy:100});
       if(armed)c.shield.grip=t.raceClock()+15000;g.cars=[c];t.stepCarPhysics(c,road,1/60,t.raceClock());return 100-Math.abs(c.vy);};
     const plain=lateral(false),pads=lateral(true);g.cars=[me,rival,third];
     ok(plain>0&&near(pads/plain,1.25,.05),'the lateral speed killed in one step is 1.25 times larger on grip pads: '+plain+' / '+pads);}

    // Insulator: direct and splash EMPs for 12 s.
    reset();{const at=use(me,'ground');
      ok(me.shield.pulse===at+12000,'the insulator lasts 12000 ms');
      let burst=emp(2,0,t.raceClock());
      ok(!me.hit.stun&&me.hit.blockAt===at&&!burst.struck.includes(0),'a direct EMP is turned away');
      elapsed+=2000;Object.assign(rival,{hit:{},guardUntil:0});burst=emp(2,1,t.raceClock());
      ok(!me.hit.stun&&burst.struck.includes(1)&&!burst.struck.includes(0)&&me.hit.blockAt===t.raceClock(),'a splash EMP aimed at a neighbour is turned away too: '+JSON.stringify(burst));
      ok(me.shield.pulse===at+12000,'and the shield is still armed');
      setClock(at+11999);emp(2,0,t.raceClock());ok(!me.hit.stun,'to the last millisecond');
      setClock(at+12000);emp(2,0,t.raceClock());ok(me.hit.stun>0,'and not after');}

    // Used while an EMP has stopped the truck: it starts again with the repair kit cover and arms the shield.
    reset();{ok(t.impact(me,'stun',t.raceClock()),'the EMP lands');ok(t.raceEffects(me,0).locked,'and stops the truck');
      ok(t.impact(rival,'stun',t.raceClock()),'a second truck is stopped');
      me.bag=['ground'];rival.bag=['medkit'];me.useAt=rival.useAt=0;
      ok(t.gearReady(me,'ground',t.raceClock()),'the insulator can be used by a stopped truck');
      const now=t.raceClock();ok(t.useGear(me,0,'ground',-1)&&t.useGear(rival,0,'medkit',-1),'both are used');
      ok(me.hit.stun<=now&&!t.raceEffects(me,0).locked,'the truck is running again at once');
      ok(me.guardUntil>now+1000&&me.guardUntil===rival.guardUntil,'with the same cover as a repair kit: '+(me.guardUntil-now));
      ok(me.shield.pulse===now+12000&&!me.bag.length,'and the insulator is armed for its full time');
      ok(me.hit.blockAt===now&&rival.hit.blockAt===undefined,'the restart sets the shield flash and block sound (hit.blockAt), a repair kit does not: '+me.hit.blockAt);
      ok(!t.impact(me,'stun',now+100),'in the cover it cannot be stopped');
      ok(!t.impact(me,'stun',me.guardUntil+10),'and when the cover ends the shield is still there');}
    // Not when overturned.
    reset();{ok(t.impact(me,'flip',t.raceClock()),'overturned');me.bag=['ground'];me.useAt=0;
      ok(!t.gearReady(me,'ground',t.raceClock())&&!t.useGear(me,0,'ground',-1)&&me.bag.length===1&&!me.shield.pulse,'an overturned truck cannot use an insulator');
      reset();ok(t.impact(me,'stun',t.raceClock()),'stopped');me.hit.flip=t.raceClock()+3000;me.bag=['ground'];
      ok(!t.useGear(me,0,'ground',-1)&&me.bag.length===1,'nor one that is stopped and overturned');}
    // Insulator in the rack: aid-ready for a stopped driver, not counter-ready.
    reset();{me.bag=['ground','medkit'];const slot=()=>document.querySelector('#itemRack [data-item="ground"]');
      t.syncBag();ok(!slot().classList.contains('aid-ready')&&!slot().classList.contains('counter-ready'),'idle: no highlight');
      ok(t.impact(me,'stun',t.raceClock()),'stopped');t.syncBag();
      ok(slot().classList.contains('aid-ready')&&!slot().classList.contains('counter-ready')&&!slot().disabled,'a stopped truck: the insulator is highlighted like the repair kit');
      ok(document.querySelector('#itemRack [data-item="medkit"]').classList.contains('aid-ready'),'next to the kit');
      reset();me.bag=['ground'];ok(t.impact(me,'flip',t.raceClock()),'overturned');t.syncBag();
      ok(!slot().classList.contains('aid-ready')&&slot().disabled,'overturned: not available');}
    // A bot holding one restarts itself.
    reset();{const bot=Object.assign(t.makeCar(1,{isBot:true,id:'sh-bot',vIdx:0}),{x:1040,y:0,spIdx:52,ang:0});g.cars=[me,bot];clear(bot);
      bot.bag=['ground'];ok(t.impact(bot,'stun',t.raceClock()),'the bot is stopped');
      t.useBotGear(bot,t.raceClock());ok(!bot.bag.length&&bot.hit.stun<=t.raceClock()&&bot.shield.pulse>t.raceClock()+11000,'the bot restarts itself and arms the shield');
      clear(bot);bot.bag=['ground'];ok(t.impact(bot,'flip',t.raceClock()),'the bot is overturned');
      t.useBotGear(bot,t.raceClock());ok(bot.bag.length===1&&bot.hit.flip>t.raceClock(),'an overturned bot cannot');
      g.cars=[me,rival,third];}
    // The race notice shows the time of an armed shield, after the rally timer.
    reset();{const notice=()=>{elapsed+=250;t.raceTick(.016);return document.getElementById('raceNotice').textContent;};
      const left=ms=>(ms/1000).toFixed(1)+'s';
      me.bag=['seal','ground'];me.useAt=0;t.useGear(me,0,'seal',-1);me.useAt=0;t.useGear(me,0,'ground',-1);
      let text=notice();
      ok(text.endsWith(' '+left(me.shield.pulse-t.raceClock()))&&text.length>6,'with two shields armed the insulator time is shown first: '+text);
      me.shield.pulse=0;text=notice();ok(text.endsWith(' '+left(me.shield.tread-t.raceClock())),'then the sealant: '+text);
      me.shield.tread=0;me.shield.grip=t.raceClock()+9000;text=notice();ok(text.endsWith(' '+left(me.shield.grip-t.raceClock())),'then the pads: '+text);
      me.shield.water=t.raceClock()+4000;text=notice();ok(text.endsWith(' '+left(me.shield.water-t.raceClock())),'the defense shield before all of them: '+text);
      me.rallyUntil=t.raceClock()+8000;text=notice();ok(text.endsWith(' '+left(me.rallyUntil-t.raceClock())),'but a rally boost is shown before any shield: '+text);
      me.rallyUntil=0;me.shield={};text=notice();ok(!/[0-9]s$/.test(text.replace(/ .*/,''))&&!text.endsWith('s')||text.length<3,'and nothing when none is armed: '+text);}
    // The deep-water warning and the idle countdown come before a shield's timer.
    reset();{const notice=()=>{elapsed+=250;t.raceTick(.016);return document.getElementById('raceNotice').textContent;};
      me.shield.pulse=t.raceClock()+90000;
      let text=notice();ok(/\d\.\ds$/.test(text)&&!text.includes('⚠'),'a shield alone shows its timer: '+text);
      me.flood=.5;text=notice();ok(text.includes('⚠')&&!/\d\.\ds$/.test(text),'deep water: the warning, not the shield timer: '+text);
      me.flood=.31;text=notice();ok(text.includes('⚠'),'just over the limit: still the warning: '+text);
      me.flood=.3;text=notice();ok(/\d\.\ds$/.test(text)&&!text.includes('⚠'),'at the limit the timer is back: '+text);
      me.flood=0;elapsed+=16000;text=notice();
      ok(/ \d+s$/.test(text)&&!/\.\ds$/.test(text)&&!text.includes('⚠'),'idle for 16 s: the countdown, not the shield timer: '+text);
      me.flood=.5;text=notice();ok(text.includes('⚠'),'deep water still comes before the idle countdown: '+text);
      me.flood=0;t.markControl();text=notice();ok(/\d\.\ds$/.test(text),'a touch of the controls brings the timer back: '+text);
      me.shield.pulse=0;me.flood=.5;text=notice();ok(text.includes('⚠'),'and the warning shows with no shield at all: '+text);me.flood=0;}
    // One-press shots pass over a rival whose matching shield is armed when the shot would land.
    {const field=Array.from({length:4},(_,i)=>Object.assign(t.makeCar(i,{vIdx:0,id:'aa-'+i,isMe:i===3}),
        {x:1600-i*300,y:0,spIdx:Math.round((1600-i*300)/20),ang:0,team:null,lap:1,cp:0,progress:.9-i*.1}));
      const [A,B,C,D]=field;
      const prep=(cars=field)=>{g.cars=cars;g.mySlot=cars.length-1;t.shots.splice(0);for(const c of cars){clear(c);c.bag=[];}elapsed+=1000;t.markControl();return t.raceClock();};
      const aim=(c,k,now)=>t.autoAttackTarget(c,k,now)?.slot;
      const flight={flip:t.shotFlight('flip'),stun:t.shotFlight('stun'),spin:t.shotFlight('spin')};
      let now=prep();
      ok(aim(D,'flip',now)===2&&aim(D,'stun',now)===1&&aim(D,'spin',now)===2,'with no shield: missile and water go one place up, the EMP two');
      // EMP and the insulator.
      B.shield.pulse=now+90000;
      ok(aim(D,'stun',now)===0,'second place under an armed insulator: the EMP goes to first');
      ok(aim(D,'flip',now)===2,'a missile does not care about an insulator');
      A.shield.pulse=now+90000;
      ok(aim(D,'stun',now)===2,'first and second both insulated: the EMP goes to the next rank, third');
      C.shield.pulse=now+90000;
      ok(aim(D,'stun',now)===undefined,'every rival insulated: no target');
      D.bag=['stun'];D.useAt=0;ok(!t.useGear(D,0,'stun',-2)&&D.bag.join()==='stun'&&!t.shots.length,'the press is refused and the EMP is kept');
      {t.syncBag();const toast=document.getElementById('toast');toast.textContent='';
       const btn=document.querySelector('#itemRack [data-item="stun"]');ok(btn&&!btn.disabled,'the EMP slot is in the rack');btn.click();
       ok(toast.textContent.includes('맞힐')&&D.bag.join()==='stun','the "no rival" notice is shown through the rack: '+toast.textContent);}
      // The insulator of a rival that is not the target of an EMP three places up does not matter.
      now=prep();A.shield.pulse=now+90000;ok(aim(D,'stun',now)===1,'an insulator on first place leaves the EMP at second');
      // Missile and water against the defense dome.
      now=prep();C.shield.water=now+90000;
      ok(aim(D,'flip',now)===1&&aim(D,'spin',now)===1,'a defense dome on third: missile and water go to second');
      ok(aim(D,'stun',now)===1,'and an EMP is not affected by a dome');
      B.shield.water=now+90000;A.shield.water=now+90000;
      ok(aim(D,'flip',now)===undefined&&aim(D,'spin',now)===undefined,'every rival under a dome: no target for a missile or for water');
      ok(aim(D,'stun',now)===1,'an EMP still has one');
      D.bag=['flip'];D.useAt=0;ok(!t.useGear(D,0,'flip',-2)&&D.bag.join()==='flip','the missile is refused and kept');
      // Time: judged at the landing moment.
      for(const [k,key] of [['stun','pulse'],['flip','water']]){
        now=prep();const arrival=now+flight[k],target=k==='stun'?B:C;
        const want=target.slot,other=k==='stun'?0:1;
        for(const [delta,expect] of [[-1,want],[0,want],[1,other],[500,other]]){
          for(const c of field)c.shield={};target.shield[key]=arrival+delta;
          ok(aim(D,k,now)===expect,k+': shield ending '+delta+' ms from the landing: '+aim(D,k,now));
        }
        for(const c of field)c.shield={};
      }
      // A lone rival under a shield: nothing to aim at.
      {const C2=Object.assign(t.makeCar(0,{vIdx:0,id:'aa-c2'}),{x:1000,y:0,spIdx:50,ang:0,team:null,lap:1,cp:0,progress:.9});
       const D2=Object.assign(t.makeCar(1,{vIdx:0,id:'aa-d2',isMe:true}),{x:700,y:0,spIdx:35,ang:0,team:null,lap:1,cp:0,progress:.8});
       now=prep([C2,D2]);ok(aim(D2,'stun',now)===0&&aim(D2,'flip',now)===0,'one rival and no shield: a target');
       C2.shield.pulse=now+90000;ok(aim(D2,'stun',now)===undefined&&aim(D2,'flip',now)===0,'a lone insulated rival: no EMP target, the missile still has one');
       D2.bag=['stun'];D2.useAt=0;ok(!t.useGear(D2,0,'stun',-2)&&D2.bag.join()==='stun','the lone shielded rival gives no target and the item stays');
       C2.shield={};C2.shield.pulse=now+flight.stun-1;ok(aim(D2,'stun',now)===0,'once the shield will have run out by the landing the rival is a target again');
       C2.shield={};C2.shield.water=now+90000;ok(aim(D2,'flip',now)===undefined&&aim(D2,'spin',now)===undefined,'a lone domed rival: no missile or water target');}
      g.cars=[me,rival,third];g.mySlot=0;}
    return 'seal, pads, insulator hold for 15/15/12 s, stopped insulator restarts, bots, rack aid, notice, auto-aim passes shielded rivals';
   }finally{restore();}
  }"""),flush=True)
 finally:ctx.close()

def rally_boost(b):
 ctx,p=race_page(b)
 try:
  print('Rally boost',p.evaluate("()=>{"+RW_PRE+r"""
   try{
    const straightRoad={...flatRoad(straight)};
    const me=t.makeCar(0,{vIdx:0,id:'ra-0',isMe:true});g.cars=[me];g.track=straightRoad;g.pickups=[];clear(me);elapsed+=3000;
    me.bag=['rally','rally'];me.useAt=0;const at=t.raceClock();
    ok(t.useGear(me,0,'rally',-1)&&me.rallyUntil===at+10000&&me.hit.rallyAt===at,'a rally lasts ten seconds');
    me.useAt=0;ok(!t.gearReady(me,'rally',at+9999)&&!t.useGear(me,0,'rally',-1)&&me.bag.length===1,'and cannot be started again while it runs');
    elapsed+=10000;me.useAt=0;ok(t.gearReady(me,'rally',t.raceClock())&&t.useGear(me,0,'rally',-1)&&me.rallyUntil===t.raceClock()+10000,'it can once it has run out');
    // Speed: plain < rally < nitro < rally + nitro. Drive and top speed are both multiplied.
    const sp=straightRoad.sp[20];
    const run=(rally,nitro,ticks)=>{const car=t.makeCar(0,{vIdx:0});clear(car);car.inGas=true;car.ang=sp.ang;
      car.rallyUntil=rally?t.raceClock()+10000:0;car.nitroT=nitro?.68:0;let peak=0;
      for(let j=0;j<ticks;j++){car.x=sp.x;car.y=sp.y;car.spIdx=20;t.stepCarPhysics(car,straightRoad,1/60,j*1000/60);peak=Math.max(peak,Math.hypot(car.vx,car.vy));}
      return {end:Math.hypot(car.vx,car.vy),peak};};
    const early={plain:run(0,0,24),rally:run(1,0,24),nitro:run(0,1,24),both:run(1,1,24)};
    ok(early.plain.end<early.rally.end&&early.rally.end<early.nitro.end&&early.nitro.end<early.both.end,'plain < rally < nitro < both after 24 steps: '+JSON.stringify(early));
    ok(near(early.rally.end/early.plain.end,1.25,.05)&&near(early.both.end/early.nitro.end,1.25,.05),'the drive is multiplied by 1.25, with or without nitro: '+[early.rally.end/early.plain.end,early.both.end/early.nitro.end]);
    const top={plain:run(0,0,180),rally:run(1,0,180),nitro:run(0,1,180),both:run(1,1,180)};
    ok(top.plain.peak<top.rally.peak&&top.rally.peak<top.nitro.peak&&top.nitro.peak<top.both.peak,'top speed: plain < rally < nitro < both: '+JSON.stringify(top));
    ok(top.rally.peak/top.plain.peak>1.10&&top.rally.peak/top.plain.peak<1.25,'a rally lifts the top speed by about 15%: '+top.rally.peak/top.plain.peak);
    ok(top.both.peak/top.nitro.peak>1.12&&top.both.peak/top.nitro.peak<1.30,'and a nitro burst during a rally by as much again: '+top.both.peak/top.nitro.peak);
    ok(top.rally.end>top.plain.end*1.10,'the speed it holds after the burst is higher too: '+top.rally.end+' / '+top.plain.end);
    return 'ten seconds, no stacking, plain/rally/nitro/both '+[top.plain,top.rally,top.nitro,top.both].map(x=>Math.round(x.peak));
   }finally{restore();}
  }"""),flush=True)
 finally:ctx.close()

def remote_finish(b):
 ctx,p=race_page(b)
 try:
  print('Finished remote truck held by the host',p.evaluate("()=>{"+RW_PRE+r"""
   try{
    const road=flatRoad(straight);g.track=road;g.pickups=[];g.mySlot=0;g.lapsTotal=3;
    const me=t.makeCar(0,{vIdx:0,id:'rf-0',isMe:true}),peer=t.makeCar(1,{vIdx:0,id:'rf-peer',isRemote:true}),other=t.makeCar(2,{vIdx:0,id:'rf-other',isRemote:true});
    g.cars=[me,peer,other];elapsed+=3000;t.markControl();
    for(const [c,x] of [[me,200],[peer,1000],[other,1400]]){clear(c);Object.assign(c,{x,y:0,spIdx:Math.round(x/20),ang:0,lap:3,cp:4,team:null});}
    other.netBuf=[{t:performance.now(),x:1400,y:0,vx:0,vy:0,z:0,vz:0,ang:0,k:70,fl:0,lap:3,cp:4}];
    const now=t.raceClock(),packet=(slot,sender,seq,x,lap)=>t.applyNetPacket([slot,seq,x*10,0,0,0,0,0,0,0,lap,0,5,Math.round(x/20),0,0,1,0],performance.now(),sender);
    ok(t.impact(peer,'flip',now)&&peer.hit.flip>now,'the host holds the peer overturned');
    ok(t.inRace(peer)&&!t.crossedLine(peer),'on its last lap it is still racing');
    packet(1,'rf-peer',1,500,3);
    ok(peer.lap===3&&peer.x===1000&&peer.netBuf.length===0,'a packet on the same lap changes nothing while it is held, and its position is not taken: '+[peer.lap,peer.x]);
    packet(1,'rf-peer',2,500,4);
    ok(peer.lap===4&&t.crossedLine(peer)&&!t.inRace(peer),'a packet with lap 4 of 3 puts it out of the race at once');
    ok(peer.x===1000&&peer.netBuf.length===0&&peer.hit.flip>now,'where it was stopped, still held');
    packet(1,'rf-peer',3,500,2);ok(peer.lap===4,'a lower lap never takes it back');
    ok(t.autoAttackTarget(me,'flip',now)?.slot===2&&!t.canTarget(me,'flip',peer),'it is not a target any more, the other truck is');
    ok(!t.canReceiveImpact(peer,now+8000)&&!t.impact(peer,'stun',now+8000),'and nothing lands on it');
    // A truck whose packet reaches only its last lap is still racing.
    ok(t.impact(other,'stun',now)&&other.hit.stun>now,'the other truck is held by an EMP');
    other.lap=2;packet(2,'rf-other',1,100,3);
    ok(other.lap===3&&t.inRace(other)&&other.x===1400,'a packet on the last lap lifts its lap count but not the truck out of the race');
    // Without a hold the same packet is an ordinary one.
    const free=t.makeCar(3,{vIdx:0,id:'rf-free',isRemote:true});clear(free);Object.assign(free,{x:1600,y:0,spIdx:80,lap:3,cp:4});g.cars=[me,peer,other,free];
    packet(3,'rf-free',1,1700,4);ok(free.netBuf.length===1&&free.netBuf[0].x===1700,'a truck that is not held has its position buffered as usual');
    return 'locked remote truck: lap taken, position not, out of the race at once';
   }finally{restore();}
  }"""),flush=True)
 finally:ctx.close()

def gold_targets(b):
 ctx,p=race_page(b)
 try:
  print('Gold targets',p.evaluate("()=>{"+RW_PRE+r"""
   const leases=t.leases();const leased=[];
   try{
    g.pickups=[];g.mySlot=0;
    const full=['oil','seal','spin','baffle','stun','rally','flip','ground'];
    const progress=[.3,.9,.8,.7];
    // Slot 0 is this page's own truck; 1 to 3 are first to third. o = {remote,bot,age (ms since the last packet),away}
    const build=(specs,mine=.3)=>{
      const cars=[];elapsed+=10;
      specs.forEach((o,i)=>{const slot=i;const c=t.makeCar(slot,{vIdx:0,id:'gt-'+slot,isMe:slot===0,isRemote:!!o.remote,isBot:!!o.bot});clear(c);
        Object.assign(c,{x:250+450*slot,y:460,spIdx:0,progress:slot===0?mine:o.progress??progress[slot],team:o.team??null,lap:1,cp:0});
        c.lastNetAt=performance.now()-(o.age??0);if(o.away){leases.set(c.id,{away:performance.now(),seen:performance.now(),act:performance.now()});leased.push(c.id);}
        cars.push(c);});
      g.cars=cars;t.shots.splice(0);return cars;};
    const drop=()=>{for(const id of leased.splice(0))leases.delete(id);};
    const tgt=(k='flip')=>t.goldTarget(g.cars[0],k)?.slot;
    const me={},R={remote:true},gone={remote:true,age:2000},away={remote:true,away:true};
    // driverGone
    {const c=build([me,{...R,age:0},{...R,age:1499},{...R,age:1501},{...gone,bot:true},{age:5000},away]);
     const [,a,b,d,botRemote,local,aw]=c;
     ok(!t.driverGone(a)&&!t.driverGone(b)&&t.driverGone(d),'a remote truck is gone after 1500 ms without a packet: '+[a,b,d].map(t.driverGone));
     ok(!t.driverGone(botRemote)&&!t.driverGone(local)&&!t.driverGone(c[0]),'never a bot, a local truck or my own');
     ok(t.driverGone(aw),'a lease that says away is gone, whatever the last packet');
     aw.isBot=true;ok(!t.driverGone(aw),'but not a bot with that lease');
     leases.delete(aw.id);aw.isBot=false;ok(!t.driverGone(aw),'and a lease without the flag is not');drop();}
    // goldTarget
    for(const k of ['flip','stun']){
      build([me,R,R,R].map((o,i)=>({...o,age:0})));
      ok(tgt(k)===1,k+': everybody driving: the leader');
      build([me,{...R,age:1000},R,R]);ok(tgt(k)===1,k+': a packet one second old is a driver who is there: the leader');
      build([me,{...R,age:1499},R,R]);ok(tgt(k)===1,k+': 1499 ms: still the leader');
      build([me,{...R,age:1501},R,R]);ok(tgt(k)===2,k+': 1501 ms: second place');
      build([me,gone,R,R]);ok(tgt(k)===2,k+': a leader whose last packet is 2 s old: second place');
      build([me,away,R,R]);ok(tgt(k)===2,k+': a leader whose lease says away: second place');drop();
      build([me,gone,away,R]);ok(tgt(k)===3,k+': first and second gone: third');drop();
      build([me,gone,away,gone]);ok(tgt(k)===1,k+': every candidate gone: the plain first');drop();
      build([me,R,gone,gone]);ok(tgt(k)===1,k+': the leader driving, the others gone: the leader');drop();
      build([me,gone]);ok(tgt(k)===1,k+': the only candidate is taken even when gone');
      build([me,{...gone,bot:true},R,R]);ok(tgt(k)===1,k+': a bot is never skipped, whatever its packet clock');
      build([me,{bot:true,age:9000,away:true},R,R]);ok(tgt(k)===1,k+': nor a bot with an away lease');drop();
      build([me,{age:9000,away:true},R,R]);ok(tgt(k)===1,k+': nor a local truck');drop();
      build([me,{...gone,team:'red'},R,R],.3);g.cars[0].team='red';ok(tgt(k)===2,k+': a teammate is no target, gone or not');
      build([me,R,gone,R]);g.cars[1].retired=true;ok(tgt(k)===3,k+': a retired leader is passed over, then the gone second is: third');
      build([me,R,gone,R]);g.cars[1].finished=true;g.cars[1].lap=4;ok(tgt(k)===3,k+': so is one that has finished');
    }
    // The leader collects the gold crate: the first rival is second place; gone, it is third.
    build([me,gone,R],.95);g.cars[1].progress=.8;g.cars[2].progress=.7;ok(tgt()===2,'the leader collecting gold with second place gone shoots third');
    build([me,R,R],.95);g.cars[1].progress=.8;g.cars[2].progress=.7;ok(tgt()===1,'and second place when it is driving');

    // grantPickup fires the gold shot at that truck.
    const collect=(kind)=>{const c=g.cars[0];c.bag=full.slice();c.useAt=t.raceClock()+2000;
      const d={id:7000+Math.floor(Math.random()*999),kind,x:c.x,y:c.y,k:c.spIdx,alive:true};g.pickups=[d];t.checkPickups();t.checkPickups();return d;};
    for(const [kind,k] of [['goldFlip','flip'],['goldStun','stun']]){
      build([me,R,R,R]);let d=collect(kind),m=t.shots.at(-1);
      ok(!d.alive&&m&&m.gold&&m.k===k&&m.dst===1,kind+': everybody driving: fired at the leader '+JSON.stringify(m&&[m.dst,m.k]));
      build([me,gone,R,R]);d=collect(kind);m=t.shots.at(-1);
      ok(!d.alive&&t.shots.length===1&&m.gold&&m.dst===2,kind+': the leader is gone: fired at the next live truck, not the empty one: '+(m&&m.dst));
      build([me,away,gone,R]);d=collect(kind);m=t.shots.at(-1);ok(t.shots.length===1&&m.dst===3,kind+': two gone: third: '+(m&&m.dst));drop();
      build([me,gone,R],.95);g.cars[1].progress=.8;g.cars[2].progress=.7;d=collect(kind);m=t.shots.at(-1);
      ok(t.shots.length===1&&m.dst===2&&t.pickupEffects.at(-1).targetSlot===2,kind+': the leader collects with second place gone: third, and the receipt says so: '+(m&&m.dst));
      build([me,gone]);d=collect(kind);m=t.shots.at(-1);ok(!d.alive&&m&&m.dst===1,kind+': the only rival is gone: still shot at, the box is not wasted');
    }

    // A gold shot whose target leaves the race goes to the next live truck by the same rule.
    const gold=(c,dst,k='flip')=>{const now=t.raceClock();t.shots.push({k,gold:true,src:0,dst,x:c.x,y:c.y,sp:c.spIdx,at:now,end:now+t.shotFlight(k),until:now+t.shotFlight(k)});return t.shots.at(-1);};
    {build([me,R,R,R]);let m=gold(g.cars[0],1);g.cars[1].retired=true;
     ok(t.retargetShots(t.raceClock()+100)&&m.dst===2&&m.gold,'the target retires: the next live truck, second');
     build([me,R,gone,R]);m=gold(g.cars[0],1);g.cars[1].retired=true;
     ok(t.retargetShots(t.raceClock()+100)&&m.dst===3,'the next one is gone: third');
     build([me,R,away,gone]);m=gold(g.cars[0],1);g.cars[1].retired=true;
     ok(t.retargetShots(t.raceClock()+100)&&m.dst===2&&!m.done,'every candidate gone: the plain first of them');drop();
     build([me,R,gone,R]);m=gold(g.cars[0],1);g.cars[1].finished=true;g.cars[1].lap=4;
     ok(t.retargetShots(t.raceClock()+100)&&m.dst===3,'the target finishes: the same');
     build([me,R,R,R]);m=gold(g.cars[0],1);
     ok(!t.retargetShots(t.raceClock()+100)&&m.dst===1,'a target still racing keeps the shot, even a gone one'); g.cars[1].lastNetAt=0;
     ok(!t.retargetShots(t.raceClock()+100)&&m.dst===1,'(a gone leader is not swapped out in flight; only the choice at launch)');}
    return 'goldTarget skips gone drivers, never bots or local trucks; grantPickup and retargetShots use it';
   }finally{for(const id of leased)leases.delete(id);restore();}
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
      page.wait_for_function("""()=>{const c=__offroad.G.cars[1];return c.hit.blockAt>0&&c.hit.baffleBlockAt===c.hit.blockAt&&c.shield.water-c.hit.baffleAt===5000}""")
      assert not page.evaluate("Boolean(__offroad.G.cars[1].hit.spin)")
     print('Host and guest retained the same five-second shield after it intercepted a water jet.',flush=True)
     g.wait_for_timeout(550)
     h.evaluate("""()=>{const {G:g,test:t}=__offroad;g.cars[1].bag=['stun'];t.gearSave();}""")
     g.wait_for_function("__offroad.G.cars[1].bag[0]==='stun'");g.locator('[data-slot="0"]').click()
     for p in [h,g]:p.wait_for_function("__offroad.G.cars[0].hit.stun>0 && !__offroad.G.cars[1].bag.includes('stun')",timeout=10000)
     clocks=lambda p:p.evaluate("__offroad.G.cars.map(c=>[c.hit.stunAt||0,c.hit.stun||0,c.guardUntil||0])")
     assert clocks(h)==clocks(g),'Every client must receive the same EMP draw and immunity deadlines'
     print('Host and guest agree on the EMP outcomes.',flush=True)
     h.wait_for_function("""()=>{const {G,test}=__offroad,c=G.cars[1];
       return (c.guardUntil||0)<=test.raceClock()&&!(c.shield.water>test.raceClock())&&!!test.impactPosition(c);}""")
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
   default_tests=[solo_opponents,local,shared_pickups,catchup_rally,missile_pressure,missile_homing,emp_following,finished_trucks,jack_leap,jack_answer,jack_rack_timing,oil_slick,shield_rules,rally_boost,remote_finish,gold_targets,airlift_item,water_puddle,automatic_attack,emp_supply,camera_rules]
   wanted=[n for n in args.only.split(',') if n]
   for test in default_tests:
    if not wanted or test.__name__ in wanted:test(b)
  if args.hosting:hosting(b)
  if args.capacity:capacity(b)
  if args.rooms or args.live:rooms(b)
  assert not errors,errors
  b.close()
finally:server.shutdown();server.server_close()
