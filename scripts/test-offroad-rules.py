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
args.add_argument('--capacity',action='store_true')
args=args.parse_args()
server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(base['LocalFiles'],directory=str(public)))
threading.Thread(target=server.serve_forever,daemon=True).start()
origin='https://luckyplz.com' if args.live else 'http://127.0.0.1:'+str(server.server_port)
suffix=uuid.uuid4().hex[:9]
errors=[]
def visit(b,land=False):
 ctx=b.new_context(viewport={'width':844 if land else 390,'height':390 if land else 844},is_mobile=True,has_touch=True,locale='ko-KR',reduced_motion='reduce')
 p=ctx.new_page();p.set_default_timeout(14000)
 if not args.live:
  src=base['GAME'].read_text('utf8').replace('window.__offroad = {','window.__offroad = {test:{driverVisibility,makeCar,placeGrid,stepAI,stepCarPhysics,resetRoundRules,checkLeases,raceClock,chooseItem,useGear,raceTick,grantPickup,syncBag,gearSave,impact,get traps(){return traps},dirs:()=>({adReady,adBusy,adAt,adKey,adRoom:!!adRoom,ad:adChan?.state,mode:K?.S()?.opts?.access,hostSig:adRoom?._hostPk===adRoom?._rpk?.sig,browseReady,browse:browseChan?.state,field:Object.values(browseChan?.presenceState()||{}).flat().map(x=>[Object.keys(x),x.card?.title]),hfield:Object.keys(adChan?.presenceState()||{}),msg:document.getElementById("roomMsg").textContent}),get shots(){return missiles},leases:()=>leases},')
  src=src.replace("dirPublic='offroad-paddock-v1'","dirPublic='offroad-paddock-qa-"+suffix+"'")
  p.route('**/games/offroad/**',lambda route:route.fulfill(body=src,content_type='text/html; charset=utf-8'))
 p.on('pageerror',lambda e:errors.append(str(e)))
 p.goto(origin+'/games/offroad/?lang=ko',wait_until='domcontentloaded',timeout=65000)
 p.wait_for_function('!!window.__offroad')
 return ctx,p
def local(b):
 ctx,p=visit(b)
 try:
  for w,h in [(320,640),(390,844),(844,390)]:
   p.set_viewport_size({'width':w,'height':h});p.locator('#btnCourseToggle').click()
   assert p.evaluate('__offroad.CAM.w>__offroad.CAM.h')
   box=p.locator('#courseDrawer').bounding_box();assert box['width']>w*.90 and box['height']>h*.90,box
   p.locator('#courseGrid [data-course="13"]').click();p.locator('#courseDone').click()
  for w,h in [(390,844),(844,390)]:
   p.set_viewport_size({'width':w,'height':h});p.locator('#btnMpJoin').click()
   inp=p.locator('.lpr-cells input');cells=p.locator('.lpr-cell:not(.dash)');inp.fill('')
   inp.press_sequentially('abc');assert ''.join(cells.all_text_contents())=='ABC'
   inp.press_sequentially('452');assert ''.join(cells.all_text_contents())=='ABC452'
   box=cells.nth(3).bounding_box();p.touchscreen.tap(box['x']+box['width']/2,box['y']+box['height']/2)
   p.keyboard.insert_text('9');assert ''.join(cells.all_text_contents())=='ABC952'
   p.locator('.lpr-sheet .lpr-x').first.click()
  assert p.locator('#botLevel').input_value()=='1'
  p.select_option('#soloRule','items');p.locator('#btnSoloStart').click();p.wait_for_function("__offroad.G.screen==='race'")
  p.evaluate('window.firstGrid=__offroad.G.cars;window.firstTrack=__offroad.G.track.id')
  print('Rules',p.evaluate("""()=>{const {G:g,test:t}=__offroad,c=g.cars[0],v=g.cars[1],now=t.raceClock();
   function ok(x,m){if(!x)throw Error(m)}
   for(const k of ['flip','oil','stun','cage','seal','spike','spin'])t.grantPickup(c,{kind:k,x:c.x,y:c.y,k:c.spIdx});
   ok(c.bag.length===6&&c.bag[5]==='spike','six slots');
   t.chooseItem(0);ok(document.querySelector('.item-arc .aim'),'target UI');
   ok(t.useGear(c,0,'flip',1)&&t.shots.length===1,'projectile');t.shots[0].end=now;t.raceTick(.016);ok(v.hit.flip>now,'impact');
   c.useAt=0;ok(t.useGear(c,0,'oil',-1),'trap');let trap=t.traps[0];v.x=trap.x;v.y=trap.y;v.z=0;v.guardUntil=0;trap.arm=0;t.raceTick(.016);ok(v.hit.oil-now>=9900,'10s oil');
   t.grantPickup(v,{kind:'tread'});v.useAt=0;t.useGear(v,v.bag.indexOf('tread'),'tread',-1);ok(!v.hit.oil,'oil cured');t.impact(v,'oil',now);ok(!v.hit.oil,'oil blocked');
   for(const [a,sh] of [['stun','ground'],['spike','seal'],['spin','cage'],['flip','cage']]){v.shield={};v.guardUntil=0;t.impact(v,a,now);ok(v.hit[a]>=now+(a==='spike'?10000:1300),'status');v.bag=[sh];v.useAt=0;t.useGear(v,0,sh,-1);ok(!v.hit[a],'cure '+a);}
   return 'capacity, targeting, projectile, traps, four counters';}"""))
  for w,h in [(320,640),(390,844),(844,390)]:
   p.set_viewport_size({'width':w,'height':h});p.wait_for_timeout(150)
   assert p.evaluate("window.firstGrid===__offroad.G.cars&&window.firstTrack===__offroad.G.track.id&&__offroad.G.screen==='race'&&__offroad.CAM.w>__offroad.CAM.h")
   p.evaluate("""()=>{const rect=id=>document.getElementById(id).getBoundingClientRect(),a=rect('btnLeft'),b=rect('btnRight');if(Math.abs(a.width-a.height)>1||a.width<74||(innerHeight>innerWidth?Math.abs(a.y+b.bottom-innerHeight):Math.abs(a.x+b.right-innerWidth))>2)throw Error('steering circles');
   const nodes=[...document.querySelectorAll('.item-arc button,.grip .steer-btn,.grip .nitro-btn,.grip .side-brake')].map(el=>el.getBoundingClientRect());
   const ends=nodes.map(r=>[r.x+r.width/2,r.y+r.height/2,r.width/2]);for(let i=0;i<ends.length;i++){const [x,y,r]=ends[i];if(x-r<0||y-r<0||x+r>innerWidth||y+r>innerHeight)throw Error('out of bounds');for(let j=i+1;j<ends.length;j++){const [a,b,s]=ends[j];if(Math.hypot(x-a,y-b)<r+s-1)throw Error('overlapping controls '+[i,j]);}}}""")
  print('Responsive layout and symmetric touch circles passed.')
  print('Hazards',p.evaluate("""()=>{const {G:g,test:t}=__offroad,tr=g.track,sp=tr.sp[20],road={...tr,biome:'dirt',muds:[],iceZones:[],sandZones:[],gravelZones:[],washboards:[],sampleH:()=>0,surfaceH:()=>0,waterPools:[{...sp,rx:1e4,ry:1e4,maxDepth:1.2}]};
   const result=[3,4].map(id=>{const c=t.makeCar(id,{vIdx:id});Object.assign(c,{x:sp.x,y:sp.y,ang:sp.ang,spIdx:20,inGas:true});let repair=0,dist=0;
   for(let j=0;j<300;j++){let x=c.x,y=c.y;t.stepCarPhysics(c,road,1/60,j*1000/60);dist+=Math.hypot(c.x-x,c.y-y);repair=Math.max(repair,c.repair);}return [repair,dist];});
   if(result[0][0]!==0||result[1][0]<2||result[0][1]<result[1][1]*1.7)throw Error(JSON.stringify(result));return result;}"""))
  print('AI',p.evaluate("""()=>{const {G:g,test:t}=__offroad,tr=g.track;const rows=[];for(let lv=1;lv<=10;lv++){g.botLevel=lv;const c=t.makeCar(1,{isBot:true});t.placeGrid(tr,[c]);let coasts=0;for(let i=0;i<450;i++){t.stepAI(c,tr,1/60);if(!c.inGas)coasts++;}rows.push([c.aiSkill,coasts]);}if(rows.some((r,i)=>i&&r[0]<=rows[i-1][0])||rows[0][1]<20||rows[9][1])throw Error(JSON.stringify(rows));return rows;}"""))
  p.evaluate("""()=>{const {G:g,test:t}=__offroad;t.checkLeases(t.raceClock()+20002);if(!g.cars[0].retired)throw Error('idle');}""")
 finally:ctx.close()
def rooms(b):
 for access in ['public','named','hidden']:
  ch,h=visit(b);cg,g=visit(b)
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
   if access!='hidden':g.locator('#roomRows button',has_text=title).click(timeout=22000)
   g.locator('.lpr-prof input').fill('Test Guest');g.locator('.lpr-sheet .lpr-btn.pri.wide').click()
   if access=='named':
    pin=g.locator('.lpr-sheet .lpr-cells input').last;pin.fill('1111');g.wait_for_timeout(1300);assert not g.evaluate("!!window.LpRoomsUI?.room()")
    g.locator('.lpr-sheet .lpr-cells input').last.fill('7542')
   g.wait_for_function("!!window.LpRoomsUI?.room()?.me",timeout=18000)
   for w,hgt in [(844,390),(390,844)]:
    g.set_viewport_size({'width':w,'height':hgt});g.wait_for_function('code=>__offroad.CAM.w>__offroad.CAM.h && LpRoomsUI.room()?.code===code',arg=code)
   g.locator('.lpr-ft .lpr-btn.go').click();h.locator('.lpr-ft .lpr-btn.go:enabled').click()
   for p in [h,g]:p.wait_for_function("__offroad.G.screen==='race' && __offroad.G.rule==='items'",timeout=30000)
   if access=='public':
    if not args.live:
     h.evaluate("""()=>{const {G:g,test:t}=__offroad;g.cars[1].bag=['stun'];t.gearSave();}""")
     g.wait_for_function("__offroad.G.cars[1].bag[0]==='stun'");g.locator('[data-slot="0"]').click()
     g.evaluate("""()=>{const {G:g,CAM,proj}=__offroad,c=g.cars[0],p=proj(c.x,c.y,g.track.surfaceH(c.x,c.y,c.spIdx)+15);
      const cv=document.getElementById('cv'),r=cv.getBoundingClientRect(),x=CAM.ox+(p[0]-CAM.cx)*CAM.scale,y=CAM.oy+(p[1]-CAM.cy)*CAM.scale,rot=innerHeight>innerWidth;cv.dispatchEvent(new PointerEvent('pointerdown',{clientX:rot?r.right-y:r.left+x,clientY:rot?r.top+x:r.top+y}));}""")
     for p in [h,g]:p.wait_for_function("__offroad.G.cars[0].hit.stun>0 && __offroad.G.cars[1].bag.length===0",timeout=5500)
    # Keep the host active; the guest's auto-gas is not human input.
    for _ in range(8):h.keyboard.press('ArrowLeft');h.wait_for_timeout(2850)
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
    for _ in range(5):active.keyboard.press('ArrowRight');active.wait_for_timeout(2200)
    for p in [h,g]:p.wait_for_function('slot=>__offroad.G.cars[slot].retired',arg=slot)
    if access=='hidden':
     g.wait_for_function('__offroad.K.isHost===true',timeout=14000)
     assert g.evaluate('!__offroad.G.cars[__offroad.G.mySlot].retired')
   print('PASS room',access,flush=True)
  except Exception:
   if not args.live:
    for page in [h,g]:print('Room diagnostic',page.evaluate('__offroad.test.dirs()'),page.locator('.lpr-sheet').all_inner_texts(),page.url,flush=True)
   raise
  finally:
   for p in [g,h]:
    try:p.evaluate('()=>window.LpRoomsUI?.room()?.close()')
    except Exception:pass
   cg.close();ch.close()
def capacity(b):
 ch,h=visit(b);guests=[]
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
  if not (args.live or args.rooms or args.capacity):local(b)
  if args.capacity:capacity(b)
  if args.rooms or args.live:rooms(b)
  assert not errors,errors
  b.close()
finally:server.shutdown();server.server_close()
