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
src = base['GAME'].read_text('utf8').replace('window.__offroad = {', 'window.driveTest={drivePedal,createBrakePedal,stepCarPhysics,makeCar,resetControls};window.__offroad = {')
try:
    with sync_playwright() as pw:
        b = pw.chromium.launch(channel='chrome', args=['--mute-audio'])
        ctx = b.new_context(viewport={'width':844,'height':390},device_scale_factor=2,is_mobile=True,has_touch=True,locale='ko-KR',reduced_motion='reduce')
        ctx.add_init_script("localStorage.setItem('lp_offroad_autogas','0')")
        ctx.route('**/*', lambda route: route.fulfill(body=src,content_type='text/html; charset=utf-8') if route.request.url.startswith(origin+'/games/offroad/?') else route.continue_() if route.request.url.startswith(origin+'/') else route.abort())
        page=ctx.new_page()
        errors=[]
        page.on('pageerror',lambda err: errors.append(str(err)))
        for lang,label in [('en','Booster'),('ja','ブースター'),('zh','加速器'),('ko','부스터')]:
            page.goto(origin+'/games/offroad/?lang='+lang,wait_until='domcontentloaded')
            page.wait_for_function('!!window.__offroad')
            assert page.locator('.ni-lbl').all_text_contents()==[label,label]
            assert not page.locator('#btnAutoGas,#btnGas').count()
        page.locator('#btnSoloStart').click()
        page.wait_for_function("__offroad.G.screen==='race' && __offroad.G.cars[0].inGas && Math.hypot(__offroad.G.cars[0].vx,__offroad.G.cars[0].vy)>8")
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
        center=lambda id:page.locator('#'+id).evaluate("el=>{const r=el.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}}")
        cdp=ctx.new_cdp_session(page)
        def touch(kind,*contacts):
            cdp.send('Input.dispatchTouchEvent',{'type':kind,'touchPoints':[dict(center(id),id=n) for n,id in contacts]})
        for side,opposite,steering in [('L','R','btnRight'),('R','L','btnLeft')]:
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
        touch('touchStart',(1,'brakeR'));touch('touchCancel');assert state()[2:4]==[False,True]
        page.keyboard.down('s');page.evaluate("window.dispatchEvent(new Event('blur'))");assert state()[2:4]==[False,True];page.keyboard.up('s')
        page.evaluate("window.dispatchEvent(new Event('focus'))")
        for id in ['btnNitroLeft','btnNitro']:
            n=state()[-1];page.locator('#'+id).tap();assert state()[-1]==n-1
            page.wait_for_function('__offroad.G.cars[0].nitroT<=0.12')
        if preview:
            preview.parent.mkdir(parents=True,exist_ok=True)
            touch('touchStart',(1,'brakeL'));page.wait_for_timeout(480)
            page.screenshot(path=str(preview));touch('touchEnd')
        assert not errors,errors
        print('Passed legacy preference, 4 languages, acceleration, partial taps, 30/60/120 Hz, stop, restart, mirrored multitouch, keyboard overlap, cancellation and booster charges.')
        ctx.close();b.close()
finally:
    server.shutdown()
