"""Local browser regression tests for the Offroad pedals. --preview writes a race HUD screenshot."""
import argparse
import functools
import runpy
import threading
from http.server import ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright

base = runpy.run_path(str(Path(__file__).with_name('test-offroad-trucks.py')))
args = argparse.ArgumentParser()
args.add_argument('--preview', type=Path)
preview = args.parse_args().preview
server = ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(base['LocalFiles'], directory=str(base['PUBLIC'])))
threading.Thread(target=server.serve_forever, daemon=True).start()
origin = 'http://127.0.0.1:' + str(server.server_port)
src = base['GAME'].read_text('utf8').replace('window.__offroad = {', 'window.driveTest={drivePedal,createBrakePedal,stepCarPhysics,containTruck,makeCar,resetRoundRules,syncBag,render,gearPoint,bakeToView,GOLD_UPGRADE_CHANCE,MAX_PUBLIC_GOLD,pickupVisibleFor,drawPickup,raceClock};window.__offroad = {')
try:
    with sync_playwright() as pw:
        b = pw.chromium.launch(channel='chrome', args=['--mute-audio'])
        ctx = b.new_context(viewport={'width':844,'height':390},device_scale_factor=2,is_mobile=True,has_touch=True,locale='ko-KR',reduced_motion='reduce')
        ctx.add_init_script("localStorage.setItem('lp_offroad_autogas','0')")
        ctx.route('**/*', lambda route: route.fulfill(body=src,content_type='text/html; charset=utf-8') if route.request.url.startswith(origin+'/games/offroad/?') else route.continue_() if route.request.url.startswith(origin+'/') else route.abort())
        page=ctx.new_page()
        errors=[]
        page.on('pageerror',lambda err: errors.append(str(err)))
        gold_guide={
            'en':('Golden missile','Golden EMP','second place','team race','once per lap','up to {}','starred'),
            'ja':('金のミサイル','金のEMP弾','2位','チーム戦','1周につき1回','最大{}個','星付き'),
            'zh':('黄金导弹','黄金 EMP 弹','第二名','团队赛','每圈','最多 {} 个','星标'),
            'ko':('황금 미사일','황금 EMP탄','2위','팀전','랩당 한 번','최대 {}개','별표'),
        }
        for lang,label,heading in [('en','Booster','Race controls'),('ja','ブースター','レースの操作'),('zh','加速器','比赛操作'),('ko','부스터','레이스 조작법')]:
            page.goto(origin+'/games/offroad/?lang='+lang,wait_until='domcontentloaded')
            page.wait_for_function('!!window.__offroad')
            assert page.locator('#chooseSolo').is_visible() and page.locator('#chooseMulti').is_visible()
            assert not page.locator('#driveGuide').is_visible()
            page.evaluate("sessionStorage.removeItem('offroad.driveGuide.v1')")
            page.click('#chooseSolo')
            assert page.locator('#driveGuide:modal h2').inner_text()==heading
            assert page.locator('#driveGuide .guide-columns p:visible').count()==2
            assert page.locator('.ni-lbl').all_text_contents()==[label,label]
            assert not page.locator('#btnAutoGas,#btnGas').count()
            page.click('#guideDone')
            page.click('#openItemGuide')
            guide=page.locator('#itemGuide:modal')
            missile,emp,second,team,per_lap,limit,star=gold_guide[lang]
            assert per_lap in guide.locator('#itemGuideHint').inner_text()
            guide.locator('[data-guide-group="attack"]').click()
            for usual,gold,name in [('flip','goldFlip',missile),('stun','goldStun',emp)]:
                card=guide.locator(f'[data-guide-item="{gold}"]')
                assert card.locator('h3').inner_text()==name
                description=card.locator('p').inner_text()
                assert second in description and team in description
                original=guide.locator(f'[data-guide-item="{usual}"] svg image')
                assert card.locator('svg image').get_attribute('href')==original.get_attribute('href')
            chance,cap=page.evaluate('[Math.round(driveTest.GOLD_UPGRADE_CHANCE*1000)/10,driveTest.MAX_PUBLIC_GOLD]')
            hint=guide.locator('#itemGuideHint').inner_text()
            assert all(part in hint for part in (f'{chance:g}%',limit.format(cap),star))
            page.keyboard.press('Escape')
        page.click('#openItemGuide')
        guide=page.locator('#itemGuide:modal')
        items=set()
        for group in ('support','attack','defense'):
            guide.locator(f'[data-guide-group="{group}"]').click()
            cards=guide.locator('[data-guide-item]:visible').evaluate_all("""cards=>cards.map(c=>[
              c.dataset.guideItem,c.querySelector('h3').textContent,c.querySelector('p').textContent,!!c.querySelector('svg,img')
            ])""")
            assert cards and all(name and 'undefined' not in description and description and artwork for _,name,description,artwork in cards)
            items.update(k for k,_,_,_ in cards)
        assert len(items)==17 and {'airlift','magnet','jumpjack','medkit','goldFlip','goldStun'}<=items,items
        page.keyboard.press('Escape')
        assert not guide.count() and page.locator('#openItemGuide').evaluate('e=>e===document.activeElement')
        page.reload(wait_until='domcontentloaded');page.click('#chooseSolo')
        assert not page.locator('#driveGuide').is_visible()
        page.select_option('#soloRule','items')
        page.locator('#btnSoloStart').click()
        page.wait_for_function("__offroad.G.screen==='race' && __offroad.G.cars[0].inGas && Math.hypot(__offroad.G.cars[0].vx,__offroad.G.cars[0].vy)>8")
        print('Visible catch-up star pixels at overview scale:',page.evaluate("""()=>{
          const {G,CAM,proj}=__offroad,t=driveTest,road={surfaceH:()=>0};
          const shared={kind:'goldFlip',alive:true,id:91,x:810,y:560,k:0};
          const now=t.raceClock(),privateCrate={...shared,catchupSlot:0,catchupUntil:now+5000};
          const owner=t.makeCar(0,{isMe:true}),other=t.makeCar(1,{}),cars=G.cars;
          owner.progress=.15;other.progress=.30;
          const ctx=document.querySelector('#cv').getContext('2d'),scale=CAM.scale,overview=.42;
          function frame(p,time){
            const [x,y]=proj(p.x,p.y,0);
            ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.fillStyle='#000';ctx.fillRect(0,0,140,112);
            ctx.translate(70-x*overview,80-y*overview);ctx.scale(overview,overview);
            t.drawPickup(p,road,time);ctx.restore();
            return ctx.getImageData(0,0,140,112).data;
          }
          try{
            G.cars=[owner,other];
            if(!t.pickupVisibleFor(privateCrate,owner)||t.pickupVisibleFor(privateCrate,other)||
              t.pickupVisibleFor(privateCrate,null)||t.pickupVisibleFor({...privateCrate,catchupUntil:now-1},owner)||
              !t.pickupVisibleFor(shared,other)){
              throw Error('Incorrect visibility for personal or shared gold at slot zero');
            }
            CAM.scale=overview;
            const plain=frame(shared,1),marked=frame(privateCrate,1),later=frame(privateCrate,2);
            let changed=0;
            for(let i=0;i<plain.length;i+=4){
              const distance=Math.abs(plain[i]-marked[i])+Math.abs(plain[i+1]-marked[i+1])+Math.abs(plain[i+2]-marked[i+2]);
              if(distance>45)changed++;
              if(marked[i]!==later[i]||marked[i+1]!==later[i+1]||marked[i+2]!==later[i+2])throw Error('Reduced-motion marker moved');
            }
            if(changed<30)throw Error('Catch-up marker not visible at overview scale: '+changed);
            return changed;
          }finally{CAM.scale=scale;G.cars=cars;}
        }"""),flush=True)
        print('Dry dirt sample speeds from 200 world units/s:',page.evaluate("""()=>{
          const {G:g}=__offroad,{makeCar,stepCarPhysics,drivePedal:p,createBrakePedal}=driveTest;
          const q=createBrakePedal();q.reset(0);q.set(true,3);q.set(false,13);
          const sub=q.sample(20);if(Math.abs(sub.duty-.5)>1e-8||Math.abs(sub.pressure-.085)>1e-8)throw Error('sub-frame tap');
          const tr=g.track,idx=216,sp=tr.sp[idx],road={...tr,biome:'dirt',muds:[],iceZones:[],sandZones:[],gravelZones:[],washboards:[],waterPools:[],surfaceH:()=>0};
          const speeds=[30,60,120].map(hz=>[100,300,500,800,1200].map(ms=>{
            const c=makeCar(0,{vIdx:0,isMe:true});Object.assign(c,{x:sp.x,y:sp.y,spIdx:idx,ang:sp.ang,vx:sp.tx*200,vy:sp.ty*200,inGas:false,inBrk:true});
            p.reset(0,true);let elapsed=0;while(elapsed<ms-.00001){let m=Math.min(ms-elapsed,1000/hz);elapsed+=m;stepCarPhysics(c,road,m/1000,elapsed,elapsed);}
            let v=c.vx*Math.cos(c.ang)+c.vy*Math.sin(c.ang);
            if(ms>=800){if(Math.abs(v)>.01)throw Error('failed to stop '+v);p.set(false,elapsed);c.inBrk=false;c.inGas=true;stepCarPhysics(c,road,1/hz,elapsed+1000/hz,elapsed+1000/hz);if(Math.hypot(c.vx,c.vy)<1)throw Error('no restart');}
            return +v.toFixed(2);
          }));
          p.reset(performance.now());if(speeds.some(a=>!(a[0]>180&&a[0]<200&&a[0]>a[1]&&a[1]>a[2]&&a[2]>a[3]))||speeds[0].some((v,j)=>Math.abs(v-speeds[2][j])>1))throw Error(JSON.stringify(speeds));
          return speeds;
        }"""))
        state=lambda:page.evaluate("()=>{const c=__offroad.G.cars[0];return [c.inL,c.inR,c.inBrk,c.inGas,c.nitro]}")
        page.evaluate("""()=>{
          const {makeCar,stepCarPhysics,containTruck}=driveTest;
          const road=__offroad.buildCourse(0),point=road.sp[9];
          // From a standstill against either Sidewinder rail, the driver can turn across it.
          for(const side of [-1,1]){
            const c=makeCar(0,{isMe:true}),heading=point.ang+side*1.1;
            Object.assign(c,{x:point.x+point.nx*side*road.hw,y:point.y+point.ny*side*road.hw,spIdx:9,ang:heading,
              inGas:true,inR:side>0,inL:side<0,steerHold:0,lastSteer:0});
            c.spIdx=containTruck(c,road);
            for(let j=0;j<18;j++)stepCarPhysics(c,road,1/60,performance.now());
            if((c.ang-heading)*side<.3)throw Error('rail overrode steering input on side '+side);
          }
        }""")
        center=lambda id:page.locator('#'+id).evaluate("el=>{const r=el.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}}")
        cdp=ctx.new_cdp_session(page)
        def touch(kind,*contacts):
            cdp.send('Input.dispatchTouchEvent',{'type':kind,'touchPoints':[dict(center(pos) if isinstance(pos,str) else pos,id=n) for n,pos in contacts]})
        for w,h in [(844,390),(390,844)]:
            page.set_viewport_size({'width':w,'height':h})
            page.wait_for_function('__offroad.CAM.w===844')
            def track_point(x,y):
                return {'x':x,'y':y} if w>h else {'x':w-y,'y':x}
            for x,y in [(421,95),(422,195),(423,320),(90,300),(750,120)]:
                p=(1,track_point(x,y))
                touch('touchStart',p)
                assert state()[:2]==[x<422,x>=422],(w,h,x,y,state())
                touch('touchEnd')
                assert state()[:2]==[False,False]
            left,right=(1,track_point(200,196)),(2,track_point(630,196))
            touch('touchStart',left);touch('touchStart',left,right)
            assert state()[:2]==[False,True]
            touch('touchEnd',right);assert state()[:2]==[True,False]
            zoom=(2,'btnZoom')
            for mode in ('follow','close','whole'):
                touch('touchStart',left,zoom);touch('touchEnd',zoom)
                page.wait_for_function('mode=>__offroad.CAM.mode===mode',arg=mode)
                assert state()[:2]==[True,False]
            touch('touchCancel');assert state()[:2]==[False,False]
        page.set_viewport_size({'width':844,'height':390})
        page.locator('#raceOptions summary').tap()
        page.wait_for_selector('#raceOptions .lp-dock')
        sound=page.locator('#btnSnd')
        was=sound.get_attribute('aria-pressed');sound.tap()
        assert sound.get_attribute('aria-pressed')!=was
        assert state()[:2]==[False,False]
        page.touchscreen.tap(600,200)
        assert not page.locator('#raceOptions').evaluate('el=>el.open')
        for side,opposite,steering in [('L','R',{'x':620,'y':195}),('R','L',{'x':220,'y':195})]:
            p1=(1,'brake'+side); p2=(2,steering); p3=(3,'brake'+opposite)
            touch('touchStart',p1);touch('touchStart',p1,p2);page.wait_for_timeout(200)
            assert state()[:4]==[side=='R',side=='L',True,False]
            touch('touchStart',p1,p2,p3);touch('touchEnd',p1);page.wait_for_timeout(550)
            assert state()[2:4]==[True,False] and page.evaluate("getComputedStyle(document.getElementById('ctrl')).getPropertyValue('--brake-rest').trim()==='0'")
            touch('touchEnd',p3);assert state()[:4]==[side=='R',side=='L',False,True]
            touch('touchEnd')
        page.keyboard.down('ArrowDown');page.keyboard.down('s');page.keyboard.up('ArrowDown')
        assert state()[2:4]==[True,False]
        n=state()[-1];page.keyboard.press('Shift');assert state()[-1]==n
        page.keyboard.up('s');assert state()[2:4]==[False,True]
        page.keyboard.down('ArrowLeft');page.keyboard.down('a');page.keyboard.up('ArrowLeft')
        assert state()[:2]==[True,False]
        page.keyboard.down('ArrowRight');assert state()[:2]==[False,True]
        page.keyboard.up('ArrowRight');assert state()[:2]==[True,False]
        touch('touchStart',(1,{'x':620,'y':195}));assert state()[:2]==[False,True]
        touch('touchEnd');assert state()[:2]==[True,False]
        page.keyboard.up('a');assert state()[:2]==[False,False]
        touch('touchStart',(1,'brakeR'));touch('touchCancel');assert state()[2:4]==[False,True]
        page.keyboard.down('s');page.evaluate("window.dispatchEvent(new Event('blur'))");page.keyboard.up('s')
        page.evaluate("window.dispatchEvent(new Event('focus'))")
        resume=page.locator('#soloResume')
        assert resume.is_visible() and resume.inner_text().strip()=='RESUME' and not state()[2]
        n=state()[-1]
        page.keyboard.down('ArrowRight');page.keyboard.press('Shift');page.touchscreen.tap(750,145)
        assert state()[:2]==[False,False] and state()[-1]==n and resume.is_visible()
        resume.tap()
        assert not resume.is_visible() and state()[:2]==[False,False]
        page.keyboard.up('ArrowRight')
        # A solo driver can turn the phone upright to chat, then resume explicitly.
        page.locator('#lpMessengerLauncher').tap()
        sheet=page.locator('#lpMessengerSheet:modal')
        assert sheet.is_visible() and resume.is_visible()
        page.set_viewport_size({'width':390,'height':844})
        sheet.locator('.lp-m-tool').last.tap()
        assert resume.is_visible() and not sheet.is_visible()
        page.set_viewport_size({'width':844,'height':390})
        resume.tap()
        assert not resume.is_visible() and state()[:2]==[False,False]
        for id in ['btnNitroLeft','btnNitro']:
            n=state()[-1];page.locator('#'+id).tap();assert state()[-1]==n-1
            page.wait_for_function('__offroad.G.cars[0].nitroT<=0.12')
        page.evaluate("""()=>{
          const {G:g}=__offroad,t=driveTest,[me,oldRival]=g.cars;
          const rival=t.makeCar(1,{vIdx:oldRival.vIdx});
          Object.assign(rival,{x:oldRival.x,y:oldRival.y,spIdx:oldRival.spIdx,ang:oldRival.ang,inBrk:true});
          g.cars=[me,rival];g.pickups=[];g.pickupTimer=60;
          t.resetRoundRules();
          me.hit={};me.bag=['flip'];me.useAt=0;t.syncBag();
        }""")
        hold=(1,{'x':240,'y':160})
        slot=(2,page.locator('[data-slot="0"]').evaluate("e=>{const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}}"))
        touch('touchStart',hold);touch('touchStart',hold,slot);touch('touchEnd',slot)
        assert page.locator('[data-slot="0"]').get_attribute('aria-pressed')=='true'
        touch('touchEnd')
        miss=(1,{'x':832,'y':199})
        touch('touchStart',miss);assert state()[:2]==[False,True]
        touch('touchEnd');assert state()[:2]==[False,False]
        assert page.locator('[data-slot="0"]').get_attribute('aria-pressed')=='true'
        touch('touchStart',hold);assert state()[:2]==[True,False]
        second_miss=(2,{'x':832,'y':199})
        touch('touchStart',hold,second_miss);assert state()[:2]==[True,False]
        touch('touchEnd',second_miss)
        # Find the rival's tappable screen point with steering held and the aiming camera active.
        aim=page.evaluate("""()=>{
          const {G:g,CAM}=__offroad,t=driveTest,[me,rival]=g.cars,tr=g.track;
          for(let i=0;i<tr.N;i+=8){
            const lane=tr.sp[i];
            if(Math.hypot(me.x-lane.x,me.y-lane.y)<90)continue;
            Object.assign(rival,{x:lane.x,y:lane.y,spIdx:i,ang:lane.ang,vx:0,vy:0});
            t.render(performance.now());
            const [x,y]=t.bakeToView(...t.gearPoint(rival,15));
            if(CAM.mode==='whole'&&x>450&&y>95&&document.elementFromPoint(x,y)?.id==='cv')return {x,y};
          }
          throw Error('No visible rival on the right in the aiming overview');
        }""")
        second=(2,aim)
        touch('touchStart',hold,second);assert state()[:2]==[True,False]
        touch('touchEnd',second)
        assert page.evaluate('!__offroad.G.cars[0].bag.length'),page.evaluate("""tap=>{const {G:g}=__offroad,r=g.cars[1];
          return {bag:g.cars[0].bag,tap,target:driveTest.bakeToView(...driveTest.gearPoint(r,15)),phase:g.screen};
        }""",aim)
        touch('touchEnd');assert state()[:2]==[False,False]
        if preview:
            preview.parent.mkdir(parents=True,exist_ok=True)
            touch('touchStart',(1,'brakeL'));page.wait_for_timeout(480)
            page.screenshot(path=str(preview));touch('touchEnd')
        assert not errors,errors
        print('Passed four-language entry guide, exact midline in both orientations, multitouch aim and steering, race options, pedals, keyboard and booster charges.')
        ctx.close();b.close()
finally:
    server.shutdown()
