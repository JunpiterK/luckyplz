"""Exercise Offroad's landscape room UI, seven drivers and repeat races.

Local static files by default. --live uses the production site. --screens DIR saves previews.
"""
import argparse
from contextlib import contextmanager
import runpy
import socket
import subprocess
from pathlib import Path

from playwright.sync_api import sync_playwright

lib = runpy.run_path(str(Path(__file__).with_name('test-offroad-trucks.py')))
sizes = [(844, 390), (640, 320), (390, 844), (1280, 720)]

def visible_trucks(page):
    # Tint only the nontransparent pixels of each real race sprite for one frame.
    # Checking the final canvas catches bank clipping and foreground/nameplate occlusion.
    counts=page.evaluate("""async ()=>{
      const ctx=document.getElementById('cv').getContext('2d'),draw=ctx.drawImage;
      const mask=document.createElement('canvas'),g=mask.getContext('2d');
      let count=0;
      ctx.drawImage=function(img,...args){
        if(args.length===4 && img instanceof HTMLCanvasElement && [88,94,112,184].includes(img.width) && img.width===img.height){
          mask.width=mask.height=img.width;g.drawImage(img,0,0);
          g.globalCompositeOperation='source-in';g.fillStyle='rgb('+((++count)*29)+',1,217)';g.fillRect(0,0,mask.width,mask.height);
          return draw.call(this,mask,...args);
        }
        return draw.call(this,img,...args);
      };
      await new Promise(requestAnimationFrame);
      ctx.drawImage=draw;
      const rgba=ctx.getImageData(0,0,ctx.canvas.width,ctx.canvas.height).data,pixels=Array(count).fill(0);
      for(let i=0;i<rgba.length;i+=4)if(rgba[i+1]===1 && rgba[i+2]===217 && rgba[i]%29===0){
        const slot=rgba[i]/29-1;if(slot>=0&&slot<count)pixels[slot]++;
      }
      return pixels;
    }""")
    assert len(counts)==7 and min(counts)>=4,counts
    return counts


def visible_driver_ring(page):
    result=page.evaluate("""async ()=>{
      const cv=document.getElementById('cv'),ctx=cv.getContext('2d'),stroke=ctx.stroke;
      let rings=0;
      ctx.stroke=function(...args){
        if(this.strokeStyle==='#82fff0')rings++;
        return stroke.apply(this,args);
      };
      try{
        await new Promise(requestAnimationFrame);
        const rgba=ctx.getImageData(0,0,cv.width,cv.height).data;
        let pixels=0;
        for(let i=0;i<rgba.length;i+=4)
          if(rgba[i]===130&&rgba[i+1]===255&&rgba[i+2]===240)pixels++;
        return {rings,pixels};
      }finally{ctx.stroke=stroke;}
    }""")
    assert result['rings']==1 and result['pixels']>=35,result
    return result['pixels']


def no_stray_gold(host, guest):
    # A gold crate fires a missile or EMP at the other driver the moment a truck touches it, and a missile now lands
    # almost every time. The steps below set up their own crates and shots, so a crate that either truck happens to
    # drive over must not stop a driver in the middle of one. Turn gold back into ordinary crates and hold off new gold.
    host.evaluate("""()=>{const {G,K}=__offroad,later=K.room.clock()+900000;
      for(const p of G.pickups){
        if(p.catchupSlot!=null)p.alive=false;
        else if(p.kind==='goldFlip'||p.kind==='goldStun'){p.kind=p.regularKind||(p.kind==='goldFlip'?'flip':'stun');delete p.regularKind;}
      }
      G.pickups=G.pickups.filter(p=>p.alive);
      G.supply.publicAt=G.supply.catchupAt=later;
      K.commit(g=>{g.gear.rev++;g.gear.drops=G.pickups.map(p=>({...p}));g.gear.supply={...G.supply};return g;});
    }""")
    for page in (host,guest):
        page.wait_for_function("()=>!__offroad.G.pickups.some(p=>p.alive&&(p.kind==='goldFlip'||p.kind==='goldStun'||p.catchupSlot!=null))")


def guest_recovery(host, guest):
    # Seed a stopped guest on the authority; recover and accelerate through the real HUD.
    host.evaluate("""()=>{const {G,K}=__offroad,c=G.cars[1],now=K.room.clock();
      c.bag=['medkit','rally'];c.hit={stun:now+3000,stunAt:now,pinX:c.x,pinY:c.y,pinAng:c.ang,pinSp:c.spIdx};
      c.useAt=now+450;c.guardUntil=now+4800;
      K.commit(g=>{g.gear.rev++;g.gear.cars[1]=[c.bag,c.hit,{},c.guardUntil,c.useAt,0];return g;});
    }""")
    guest.locator('#itemRack button.aid-ready').click()
    for p in [host,guest]:
        p.wait_for_function("""()=>{const c=__offroad.G.cars[1],at=c.hit.medkitAt;
          return c.hit.stun===at && at<c.hit.stunAt+3000 && c.guardUntil===at+1800 && !c.bag.includes('medkit');
        }""")
    guest.wait_for_function('__offroad.G.cars[1].useAt<=__offroad.K.room.clock()')
    guest.locator('#itemRack button[title="Rally boost"]').first.click()
    for p in [host,guest]:
        p.wait_for_function('()=>{const c=__offroad.G.cars[1];return c.rallyUntil===c.hit.rallyAt+10000}')
    assert host.evaluate('__offroad.G.cars[1].rallyUntil')==guest.evaluate('__offroad.G.cars[1].rallyUntil')
    guest.evaluate('__offroad.G.cars[1].repair=1.5')
    host.wait_for_function('__offroad.G.cars[1].repair>0')
    host.wait_for_function('__offroad.G.cars[1].repair===0')
    print('Guest recovery, protection, rally boost and flood repair synchronized.',flush=True)


def guest_kit_pickup(host, guest):
    guest.keyboard.down('ArrowDown')
    try:
        position=guest.evaluate("""()=>{const {G}=__offroad,c=G.cars[G.mySlot],tr=G.track;
          const i=tr.sp.findIndex((s,i)=>i%12===0&&
            G.cars.every(v=>v===c||Math.hypot(s.x-v.x,s.y-v.y)>350)&&
            G.pickups.every(p=>Math.hypot(s.x-p.x,s.y-p.y)>90)&&Math.abs(tr.surfaceH(s.x,s.y,i))<10);
          if(i<0)throw Error('No empty stretch of track');
          const s=tr.sp[i];Object.assign(c,{x:s.x,y:s.y,spIdx:i,vx:0,vy:0,vz:0,z:0,ang:s.ang});
          return [s.x,s.y];
        }""")
        host.wait_for_function('([x,y])=>{const c=__offroad.G.cars[1];return Math.hypot(x-c.x,y-c.y)<8}',arg=position)
        setup=host.evaluate("""()=>{const {G,K}=__offroad,c=G.cars[1];
          Object.assign(c,{bag:['flip','medkit','medkit','oil','seal','spin','spike','rally'],hit:{},guardUntil:0,useAt:0});
          const drop=G.pickups.find(p=>p.alive&&Number.isInteger(p.gate)&&!p.shared&&p.catchupSlot==null&&
            (c.pickupLaps[p.gate]||0)<c.lap&&(G.cars[0].pickupLaps[p.gate]||0)<G.cars[0].lap);
          Object.assign(drop,{x:c.x,y:c.y,k:c.spIdx,kind:'tread',refillAt:0});
          K.commit(g=>{g.gear.rev++;g.gear.cars[1].splice(0,6,c.bag,{}, {},0,0,0);
            g.gear.drops=G.pickups.filter(p=>p.alive).map(p=>({...p}));return g});
          return {id:drop.id,gate:drop.gate,guestLap:c.lap,rev:K.S().game.gear.rev};
        }""")
        guest.wait_for_function("id=>__offroad.G.cars[1].bag.join()==='flip,medkit,medkit,oil,seal,spin,spike,rally'&&__offroad.G.pickups.some(p=>p.id===id)",arg=setup['id'])
        assert guest.locator('#itemRack button').evaluate_all("buttons=>buttons.map(b=>b.dataset.item)")==[
            'flip','oil','spin','spike','medkit','medkit','seal','rally']
        guest.evaluate("""()=>{const snd=__offroad.SND,play=snd.cratePickup;
          window.crateSounds=[];
          snd.cratePickup=(...args)=>{window.crateSounds.push(args);play.apply(snd,args);};
          window.restoreCrateSound=()=>{snd.cratePickup=play;};
        }""")
        guest.locator('#itemRack [data-slot="4"]').click()
        for page in (host,guest):
            page.wait_for_function("""({id,gate})=>{const {G,K}=__offroad,c=G.cars[1],receipts=K.S().game.gear.receipts||[];
              return c.bag.join()==='flip,medkit,oil,seal,spin,spike,rally,tread'&&!c.guardUntil&&G.pickups.some(p=>p.alive&&p.id===id&&p.refillAt>0)&&
                c.pickupLaps[gate]===c.lap&&G.cars[0].pickupLaps[gate]!==G.cars[0].lap&&
                receipts.filter(e=>e.slot===1&&e.kind==='tread'&&e.id===id).length===1;
            }""",arg=setup)
        # The guest's copy carries the accepted inventory version for a future host takeover.
        assert host.evaluate('__offroad.G.cars[1].bagUseRev')==guest.evaluate('__offroad.G.cars[1].bagUseRev')>setup['rev']
        guest.wait_for_function('__offroad.G.cars[1].useAt<=__offroad.K.room.clock()')
        # Deliver an old use request after the replacement kit has moved into the same slot.
        host.evaluate("""rev=>{const {K,G}=__offroad,c=G.cars[1];
          K.spec.client.x('gearUse',{r:K.S().game.r,rev,i:1,k:'medkit',dst:-1},c.id);
          if(c.bag.join()!=='flip,medkit,oil,seal,spin,spike,rally,tread')throw Error('Old request consumed the replacement kit');
        }""",setup['rev'])
        guest.keyboard.press('Digit5')
        for page in (host,guest):
            page.wait_for_function("__offroad.G.cars[1].bag.join()==='flip,oil,seal,spin,spike,rally,tread'")
        assert guest.evaluate('window.crateSounds.filter(([level])=>level===1).length')==1,'Guest should hear its crate exactly once across gear updates'
        print('Guest freed a full slot, opened the waiting crate once and used the next kit after a stale request.',flush=True)
        return setup
    finally:
        guest.evaluate('window.restoreCrateSound?.()')
        guest.keyboard.up('ArrowDown')


def host_collect_existing_station(host, guest, setup):
    guest.keyboard.down('ArrowDown')
    host.keyboard.down('ArrowDown')
    try:
        guest.evaluate("""()=>{const {G}=__offroad,c=G.cars[1],tr=G.track;
          const k=tr.sp.findIndex(p=>Math.hypot(p.x-c.x,p.y-c.y)>220&&G.pickups.every(v=>!v.alive||Math.hypot(p.x-v.x,p.y-v.y)>90));
          if(k<0)throw Error('No empty stretch of track after the shared station');
          const s=tr.sp[k];Object.assign(c,{x:s.x,y:s.y,spIdx:k,ang:s.ang,vx:0,vy:0,z:0});
        }""")
        host.wait_for_function("""id=>{const {G}=__offroad,p=G.pickups.find(v=>v.id===id),c=G.cars[1];
          return Math.hypot(c.x-p.x,c.y-p.y)>170;
        }""",arg=setup['id'])
        # Park the host truck on the station and hold it empty a little longer, so the truck arrives while the
        # station the guest emptied is still restocking. The brake keeps it on the crate until the crate returns.
        held=host.evaluate("""id=>{const {G,K}=__offroad,p=G.pickups.find(v=>v.id===id),c=G.cars[0];
          Object.assign(c,{x:p.x,y:p.y,spIdx:p.k,ang:G.track.sp[p.k].ang,bag:[],hit:{},repair:0,vx:0,vy:0,z:0});
          p.refillAt=Math.max(p.refillAt||0,K.room.clock()+1200);
          return p.refillAt;
        }""",setup['id'])
        host.wait_for_timeout(400)
        assert host.evaluate("__offroad.G.cars[0].bag.length")==0,'The host took a station the guest had just emptied'
        for page in (host,guest):
            page.wait_for_function("""({id,gate,guestLap,held})=>{const {G}=__offroad,[h,g]=G.cars;
              return h.bag.join()==='tread'&&h.pickupLaps[gate]===h.lap&&g.pickupLaps[gate]===guestLap&&
                G.pickups.some(p=>p.alive&&p.id===id&&p.refillAt>held);
            }""",arg={**setup,'held':held})
        print('The host found the station the guest emptied still restocking, then both drivers collected it once on their own lap.',flush=True)
    finally:
        host.keyboard.up('ArrowDown')
        guest.keyboard.up('ArrowDown')


def guest_aim_camera(host, guest):
    # One press fires the missile at the rival one place away. The camera never leaves the chosen view,
    # no aim mode exists, and a habitual second press inside the 0.45 s cooldown spends nothing.
    host.keyboard.down('ArrowDown')
    try:
        host.evaluate("""()=>{const {G,K}=__offroad,[h,c]=G.cars;
          Object.assign(h,{hit:{},shield:{},guardUntil:0,useAt:0});
          Object.assign(c,{bag:['flip','flip'],hit:{},guardUntil:0,useAt:0});
          K.commit(g=>{g.gear.rev++;
            g.gear.cars[0]=[h.bag,h.hit,h.shield,0,0,h.rallyUntil];
            g.gear.cars[1]=[c.bag,c.hit,c.shield,0,0,c.rallyUntil];return g;});
        }""")
        # The guest leads (lap 2), so the nearest rank is the host behind it.
        host.wait_for_function("()=>__offroad.G.cars[1].progress>__offroad.G.cars[0].progress")
        for p in (host,guest):
            # The guest is on lap 2 and free to drive over a crate, so count the missiles instead of matching the whole rack.
            p.wait_for_function("()=>__offroad.G.cars[1].bag.slice(0,2).join()==='flip,flip'&&!__offroad.G.cars[0].hit.stun&&!__offroad.G.cars[0].guardUntil")
        guest.wait_for_function("()=>(__offroad.G.cars[0].netBuf.at(-1)?.t||0)>performance.now()-300")
        assert guest.locator('#raceViews [aria-pressed="true"]').get_attribute('data-view')=='whole'
        guest.locator('#raceViews [data-view="close"]').tap()
        guest.wait_for_function("__offroad.CAM.mode==='close'")
        last=host.evaluate("Math.max(0,...__offroad.K.S().game.gear.bursts.map(b=>b.at))")
        guest.keyboard.press('Digit1')
        guest.keyboard.press('Digit1')
        guest.keyboard.press('Digit1')
        for p in [host,guest]:
            p.wait_for_function("""t=>{const s=__offroad.K.S().game.gear;
              return s.bursts.some(b=>b.k==='flip'&&b.src===1&&b.dst===0&&b.at>t)&&__offroad.G.cars[1].bag.filter(k=>k==='flip').length===1;
            }""",arg=last)
        # Nothing about the press changed the view or opened an aim state.
        for p in (host,guest):
            assert p.evaluate("""()=>!document.querySelector('#itemRack .aim,#itemRack .quick-pending,#itemRack [aria-pressed]')""")
        assert guest.evaluate("__offroad.CAM.mode")=='close'
        assert host.evaluate("__offroad.CAM.mode")=='whole'
        # The repeated presses hit the cooldown and then the empty slot: one charge was spent, one remains.
        guest.wait_for_timeout(900)
        flips="__offroad.G.cars[1].bag.filter(k=>k==='flip').length"
        for p in (host,guest):
            assert p.evaluate(flips)==1
            n=p.evaluate("t=>__offroad.K.S().game.gear.bursts.filter(b=>b.k==='flip'&&b.src===1&&b.at>t).length",last)
            assert n<=1,n
        # Tapping the canvas only steers; it never fires the remaining missile.
        guest.evaluate("""()=>{const cv=document.getElementById('cv'),r=cv.getBoundingClientRect();
          cv.dispatchEvent(new PointerEvent('pointerdown',{button:0,clientX:r.left+r.width/2,clientY:r.top+r.height/2}));
          cv.dispatchEvent(new PointerEvent('pointerup',{button:0,bubbles:true}));  // or the truck keeps turning through the next checks
        }""")
        guest.wait_for_timeout(500)
        assert guest.evaluate(flips)==1
    finally:
        host.keyboard.up('ArrowDown')
    print('First-place guest fired one missile at the trailing host with a single press; repeated presses spent one charge and the view never changed.',flush=True)


def guest_booster_dodge(host, guest):
    # The host fires at the guest one place ahead. A missile follows a truck that only drives, and is shaken off
    # by a booster fired while it is in the air. The guest fires that booster when its own booster button lights up.
    host.keyboard.down('ArrowDown')
    try:
        clear="""()=>{const {G,K}=__offroad,[h,c]=G.cars;
          Object.assign(h,{bag:['flip'],hit:{},shield:{},guardUntil:0,useAt:0});
          Object.assign(c,{hit:{},shield:{},guardUntil:0});
          K.commit(g=>{g.gear.rev++;
            g.gear.cars[0]=[h.bag,h.hit,h.shield,0,0,h.rallyUntil];
            g.gear.cars[1][1]=c.hit;g.gear.cars[1][2]=c.shield;g.gear.cars[1][3]=0;return g;});
          return Math.max(0,...K.S().game.gear.bursts.map(b=>b.at));
        }"""
        ready="""()=>{const {G,K}=__offroad,[h,c]=G.cars,now=K.room.clock();
          return h.bag.join()==='flip'&&!(c.hit.flip>now)&&!(c.hit.stun>now)&&!c.guardUntil&&c.nitro>0&&c.nitroT<=.12&&!c.inBrk&&c.repair<=0;}"""
        outcome="""t=>{const {G,K}=__offroad,burst=K.S().game.gear.bursts.find(b=>b.k==='flip'&&b.src===0&&b.dst===1&&b.at>t);
          return burst?{dodged:!!burst.dodged,struck:burst.struck.includes(1),flipped:G.cars[1].hit.flip>K.room.clock()}:null;}"""
        last=host.evaluate(clear)
        host.wait_for_function("()=>__offroad.G.cars[1].progress>__offroad.G.cars[0].progress")
        for p in (host,guest):
            p.wait_for_function(ready)
        guest.evaluate("""()=>{const {K}=__offroad,data=window.boostDodge={lit:false,fired:false};
          const tick=()=>{
            const chased=(K.S().game.gear?.shots||[]).some(m=>m.k==='flip'&&m.src===0&&m.dst===1&&!m.done);
            if(chased&&document.querySelectorAll('#ctrl .nitro-btn.dodge').length===2)data.lit=true;
            if(data.lit&&!data.fired){data.fired=true;window.dispatchEvent(new KeyboardEvent('keydown',{code:'Space',bubbles:true}));}
            if(!data.fired)requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        }""")
        host.keyboard.press('Digit1')
        for p in (host,guest):
            p.wait_for_function('t=>!!('+outcome+')(t)',arg=last)
            seen=p.evaluate(outcome,last)
            assert seen=={'dodged':True,'struck':False,'flipped':False},seen
        assert guest.evaluate('boostDodge')=={'lit':True,'fired':True}
        guest.wait_for_function("!document.querySelector('#ctrl .nitro-btn.dodge')")
        # The same shot without a booster lands on the guest wherever it has driven to.
        last=host.evaluate(clear)
        for p in (host,guest):
            p.wait_for_function(ready)
        host.keyboard.press('Digit1')
        for p in (host,guest):
            p.wait_for_function('t=>!!('+outcome+')(t)',arg=last)
            seen=p.evaluate(outcome,last)
            assert seen=={'dodged':False,'struck':True,'flipped':True},seen
        # Put the guest back on its wheels for the tests that follow.
        host.evaluate("""()=>{const {G,K}=__offroad,[h,c]=G.cars;
          Object.assign(c,{hit:{},guardUntil:0});h.bag=[];
          K.commit(g=>{g.gear.rev++;g.gear.cars[0][0]=h.bag;g.gear.cars[1][1]=c.hit;g.gear.cars[1][3]=0;return g;});
        }""")
        guest.wait_for_function("()=>{const c=__offroad.G.cars[1];return !c.hit.flip&&!c.guardUntil;}")
    finally:
        host.keyboard.up('ArrowDown')
    print('Host missile followed the leading guest: the guest shook one off with a booster fired when its button lit, and the next one landed.',flush=True)


def guest_jack_dodge(host, guest):
    # The host fires a missile and then an EMP at the guest. The guest answers with a spring jack from its own rack:
    # pressed early (inside the first half of the flight, while the slot shows the counter-ready highlight) the leap
    # carries the truck clear; pressed after three quarters of the flight it comes too late and the shot lands.
    # Every page has been steering left since the start. A leap is judged on a truck that runs straight.
    guest.evaluate("()=>{window.handsOff=true;window.dispatchEvent(new KeyboardEvent('keyup',{key:'ArrowLeft',code:'ArrowLeft'}));}")
    host.keyboard.down('ArrowDown')
    try:
        clear="""kind=>{const {G,K}=__offroad,[h,c]=G.cars;
          Object.assign(h,{bag:[kind],hit:{},shield:{},guardUntil:0,useAt:0});
          Object.assign(c,{bag:['jumpjack'],hit:{},shield:{},guardUntil:0,useAt:0});
          K.commit(g=>{g.gear.rev++;
            g.gear.cars[0]=[h.bag,h.hit,h.shield,0,0,h.rallyUntil||0];
            g.gear.cars[1].splice(0,6,c.bag,c.hit,c.shield,0,0,c.rallyUntil||0);return g;});
          return Math.max(0,...K.S().game.gear.bursts.map(b=>b.at));
        }"""
        ready="""kind=>{const {G,K}=__offroad,[h,c]=G.cars,now=K.room.clock();
          return h.bag.join()===kind&&c.bag.join()==='jumpjack'&&!(c.hit.flip>now)&&!(c.hit.stun>now)&&!c.guardUntil&&
            !(c.useAt>now)&&!(c.hit.jumpjackAt>now-2300)&&c.z<1&&c.repair<=0&&!c.inBrk;}"""
        outcome="""a=>{const {G,K}=__offroad,[t,kind]=a,burst=K.S().game.gear.bursts.find(b=>b.k===kind&&b.src===0&&b.dst===1&&b.at>t);
          if(!burst)return null;const now=K.room.clock(),c=G.cars[1];
          return {dodged:!!burst.dodged,struck:burst.struck.includes(1),flipped:c.hit.flip>now,stunned:c.hit.stun>now,
            x:burst.x,y:burst.y,gx:c.x,gy:c.y};}"""
        watch="""late=>{const {G,K}=__offroad,kind=window.jackKind;
          const run=window.jackRun={lit:false,fired:false,frac:null,press:null,maxZ:0,speed:0,t0:0,done:false,kind};
          const start=performance.now();
          const tick=()=>{
            const c=G.cars[1],now=K.room.clock(),btn=document.querySelector('#itemRack button[data-item="jumpjack"]');
            const shot=(K.S().game.gear?.shots||[]).find(m=>m.k===kind&&m.src===0&&m.dst===1&&!m.done);
            if(shot&&btn&&btn.classList.contains('counter-ready'))run.lit=true;
            if(!run.fired&&shot&&btn){
              const frac=(now-shot.at)/(shot.end-shot.at);
              if(late?frac>=.85:run.lit){
                run.fired=true;run.frac=frac;run.press={x:c.x,y:c.y};run.t0=performance.now();
                run.state={disabled:btn.disabled,z:c.z,useAt:c.useAt-now,bag:c.bag.join(),air:c.hit.jumpjackAt-now,rep:c.repair};btn.click();
              }
            }
            if(run.fired){
              if(run.delay==null&&c.jackKick!=null&&c.jackKick===c.hit.jumpjackAt)run.delay=(now-c.hit.jumpjackAt)/1000;
              run.maxZ=Math.max(run.maxZ,c.z);
              if(performance.now()-run.t0<600)run.speed=Math.max(run.speed,Math.hypot(c.vx,c.vy));
            }
            if(performance.now()-start<9000&&!(run.fired&&performance.now()-run.t0>3000))requestAnimationFrame(tick);
            else run.done=true;
          };
          requestAnimationFrame(tick);
        }"""
        spy="""()=>{const {G}=__offroad,run=window.jackHost={maxZ:0,done:false};
          const start=performance.now();
          const tick=()=>{run.maxZ=Math.max(run.maxZ,G.cars[1].z);
            if(performance.now()-start<9000)requestAnimationFrame(tick);else run.done=true;};
          requestAnimationFrame(tick);
        }"""
        # The guest's own page flies its truck. Put it on the straightest stretch just ahead, pointing along the road,
        # so the leap is judged on open ground and not against a wall or a bend.
        place="""async rank=>{const {G}=__offroad,c=G.cars[1],tr=G.track,N=tr.N;
          const bend=k=>{let sum=0;for(let j=0;j<24;j++){const a=tr.sp[(k+j)%N],b=tr.sp[(k+j+1)%N];
            sum+=Math.abs(Math.atan2(a.tx*b.ty-a.ty*b.tx,a.tx*b.tx+a.ty*b.ty));}return sum;};
          const list=[];
          for(let d=30;d<N/9;d+=1){const k=(c.spIdx+d)%N;list.push({k,b:bend(k)});}
          list.sort((a,b)=>a.b-b.b);
          rank=Math.min(rank*3,list.length-1);const s=tr.sp[list[rank].k];
          Object.assign(c,{x:s.x,y:s.y,spIdx:list[rank].k,ang:Math.atan2(s.ty,s.tx),vx:s.tx*200,vy:s.ty*200,z:0,vz:0});
          // Rolling freely means fast, pointing along the road, and not sliding sideways.
          const good=()=>{const q=c,road=tr.sp[q.spIdx],sp=Math.hypot(q.vx,q.vy);
            return sp>=170&&Math.cos(q.ang)*road.tx+Math.sin(q.ang)*road.ty>.97&&(q.vx*road.tx+q.vy*road.ty)/sp>.97;};
          for(let i=0;i<30;i++){await new Promise(r=>setTimeout(r,50));if(i>=6&&good())return true;}
          const road=tr.sp[c.spIdx],sp=Math.hypot(c.vx,c.vy);
          window.placeMiss=[rank,Math.round(sp),+(Math.cos(c.ang)*road.tx+Math.sin(c.ang)*road.ty).toFixed(2),+((c.vx*road.tx+c.vy*road.ty)/sp).toFixed(2),Object.keys(c.hit).join(),c.repair,Math.round(c.z)];
          return false;
        }"""
        restore="""()=>{const {G,K}=__offroad,[h,c]=G.cars;
          Object.assign(c,{hit:{},guardUntil:0});h.bag=[];
          K.commit(g=>{g.gear.rev++;g.gear.cars[0][0]=h.bag;g.gear.cars[1][1]=c.hit;g.gear.cars[1][3]=0;return g;});
        }"""
        landed="()=>__offroad.G.cars[1].z<1"
        report=[]
        refused=0
        def put_back():
            # Put both trucks back on their wheels for what follows.
            for p in (host,guest):
                p.wait_for_function(landed)
            host.evaluate(restore)
            guest.wait_for_function("()=>{const c=__offroad.G.cars[1];return !c.hit.flip&&!c.hit.stun&&!c.guardUntil;}")
        for kind,late in (('flip',False),('stun',False),('flip',True),('stun',True)):
            for attempt in range(5):
                last=host.evaluate(clear,kind)
                if not report:
                    host.wait_for_function("()=>__offroad.G.cars[1].progress>__offroad.G.cars[0].progress")
                for p in (host,guest):
                    p.wait_for_function('k=>('+ready+')(k)',arg=kind)
                # Before the shot nothing is highlighted.
                slot=guest.locator('#itemRack button[data-item="jumpjack"]')
                assert slot.count()==1 and 'counter-ready' not in (slot.get_attribute('class') or ''),(kind,late)
                # The truck must be rolling freely (not stuck in a ford or against a wall) when the shot is fired.
                misses=[]
                for rank in range(8):
                    rolling=guest.evaluate(place,rank)
                    if rolling:
                        break
                    misses.append(guest.evaluate('placeMiss'))
                assert rolling,('no open stretch for the guest',kind,misses)
                guest.evaluate('k=>{window.jackKind=k}',kind)
                guest.evaluate('('+watch+')',late)
                host.evaluate(spy)
                host.keyboard.press('Digit1')
                for p in (host,guest):
                    p.wait_for_function('a=>!!('+outcome+')(a)',arg=[last,kind])
                seen={}
                for name,p in (('host',host),('guest',guest)):
                    seen[name]=p.evaluate(outcome,[last,kind])
                guest.wait_for_function('()=>jackRun.done',timeout=12000)
                host.wait_for_function('()=>jackHost.done',timeout=12000)
                run=guest.evaluate('jackRun');spied=host.evaluate('jackHost')
                tag=f"{kind} {'late' if late else 'early'}"
                if not late and run['maxZ']==0 and 'jumpjack' in guest.evaluate('__offroad.G.cars[1].bag'):
                    # The host refuses a press while the newest packet still shows the truck off the ground (a crest
                    # on the way). That is the rule, not a fault: put everything back and press again on another stretch.
                    refused+=1
                    put_back()
                    continue
                assert run['lit'] and run['fired'],(tag,run)
                if not late:
                    # The jack really throws the truck: high in the air on its own page, seen in the air by the host.
                    assert run['maxZ']>30 and 400<=run['speed']<=520,(tag,run)
                    assert spied['maxZ']>30,(tag,spied)
                    assert run['frac']<=.55,(tag,run)
                    # The throw is given only to a fresh snapshot (under .6 s old): the approval must come back sooner.
                    assert run.get('delay') is not None and run['delay']<.45,(tag,run)
                    for name in ('host','guest'):
                        s=seen[name]
                        assert s['dodged'] and not s['struck'] and not s['flipped'] and not s['stunned'],(tag,name,s)
                    if kind=='stun':
                        # The circle stays where the guest sprang from while the truck is far down the road.
                        for name in ('host','guest'):
                            s=seen[name]
                            sprang=((s['x']-run['press']['x'])**2+(s['y']-run['press']['y'])**2)**.5
                            away=((s['x']-s['gx'])**2+(s['y']-s['gy'])**2)**.5
                            assert sprang<90,(tag,name,sprang,s,run['press'])
                            assert away>150,(tag,name,away,s)
                else:
                    assert run['frac']>=.85,(tag,run)
                    for name in ('host','guest'):
                        s=seen[name]
                        assert s['struck'],(tag,name,s)
                        assert (s['flipped'] if kind=='flip' else s['stunned']),(tag,name,s)
                report.append((tag,round(run['frac'],2),round(run['maxZ']),round(run['speed']),
                               None if run.get('delay') is None else round(run['delay'],3)))
                put_back()
                break
            else:
                raise AssertionError(('the guest jack was refused every time',kind,late))
    finally:
        host.keyboard.up('ArrowDown')
        guest.evaluate('()=>{window.handsOff=false}')
    print('Guest spring jack against a missile and an EMP (tag, press share, peak height, speed, seconds until the approval reached the guest; presses the host refused off a crest: %d):'%refused,report,flush=True)


def guest_support_items(host, guest):
    guest.keyboard.down('ArrowDown')
    try:
        drop_id=host.evaluate("""()=>{const {G,K}=__offroad,c=G.cars[1],s=G.track.sp[c.spIdx];
          Object.assign(c,{bag:['magnet','jumpjack','airlift'],hit:{},useAt:0});
          const p=G.pickups.find(p=>p.alive&&Number.isInteger(p.gate)&&!p.shared&&p.catchupSlot==null&&
            (c.pickupLaps[p.gate]||0)<c.lap);
          Object.assign(p,{kind:'seal',k:c.spIdx,x:c.x+s.tx*67,y:c.y+s.ty*67,refillAt:0});
          K.commit(g=>{g.gear.rev++;g.gear.cars[1].splice(0,6,c.bag,c.hit,{},0,0,0);
            g.gear.drops=G.pickups.filter(p=>p.alive).map(p=>({...p}));return g;});
          return p.id;
        }""")
        guest.locator('#itemRack [data-item="magnet"]').click()
        for page in (host,guest):
            page.wait_for_function("""id=>{const {G}=__offroad,c=G.cars[1],p=G.pickups.find(p=>p.alive&&p.id===id);
              return c.bag.join()==='jumpjack,airlift,seal'&&p&&c.pickupLaps[p.gate]===c.lap;
            }""",arg=drop_id)
            page.evaluate("""()=>{window.testJump={peak:0,landed:false};
              const start=performance.now();function sample(){
                const z=__offroad.G.cars[1].z;testJump.peak=Math.max(testJump.peak,z);
                if(testJump.peak>16&&z<.1)testJump.landed=true;
                else if(performance.now()-start<6000)requestAnimationFrame(sample);
              }sample();
            }""")
        guest.locator('#itemRack [data-item="jumpjack"]').click()
        for page in (host,guest):
            page.wait_for_function("testJump.landed&&__offroad.G.cars[1].bag.join()==='airlift,seal'",timeout=6500)
            page.evaluate("""()=>{const {SND,G,K}=__offroad,original=SND.airJet;
              const trace=window.hoverTrace={at:null,peak:0,endedAfter:null};
              SND.airJet=(slot,at,age,level,pan)=>{
                original(slot,at,age,level,pan);
                if(slot!==1)return;
                if(at!=null){
                  if(trace.at!=null&&at!==trace.at)throw Error('Duplicate hover activation');
                  trace.at=at;trace.peak=Math.max(trace.peak,G.cars[1].z);
                }else if(trace.at!=null){trace.endedAfter=K.room.clock()-trace.at;SND.airJet=original;}
              };
            }""")
        guest.locator('#itemRack [data-item="airlift"]').click()
        for page in (host,guest):
            page.wait_for_function("""()=>hoverTrace.endedAfter!==null&&hoverTrace.peak>16&&__offroad.G.cars[1].z<1&&
              !__offroad.G.cars[1].bag.includes('airlift')""",timeout=8500)
            duration=page.evaluate('hoverTrace.endedAfter')
            assert 5000<=duration<5750,duration
        assert host.evaluate('hoverTrace.at')==guest.evaluate('hoverTrace.at')
        print('Magnet pickup, spring jack and five-second air hover synchronized on both drivers, including jet audio and landing.',flush=True)
    finally:
        guest.keyboard.up('ArrowDown')


def guest_trap_feedback(host, guest):
    guest.keyboard.down('ArrowDown')
    try:
        guest.locator('#raceViews [data-view="close"]').tap()
        guest.wait_for_function("__offroad.CAM.mode==='close'")
        for kind, reject, route_index in [('oil', False, 100), ('spike', False, 125), ('spike', True, 145)]:
            guest.evaluate("""k=>{const {G}=__offroad,c=G.cars[G.mySlot],s=G.track.sp[k];
              Object.assign(c,{x:s.x,y:s.y,z:0,vx:0,vy:0,ang:s.ang,spIdx:k});
            }""",route_index)
            host.wait_for_function("""k=>{const {G}=__offroad,p=G.cars[1].netBuf.at(-1),s=G.track.sp[k];
              return p&&Math.hypot(p.x-s.x,p.y-s.y)<24;
            }""",arg=route_index)
            # The delayed request moves the guest eight spline points on, and a supply crate sits at one of those
            # landing spots. A crate of the same kind would refill the charge counted below, so mark every station
            # as already collected on this lap.
            host.evaluate("""kind=>{const {G,K}=__offroad,c=G.cars[1];
              const taken=Object.fromEntries(G.pickups.filter(p=>Number.isInteger(p.gate)&&p.gate>=0).map(p=>[p.gate,c.lap]));
              Object.assign(c,{bag:['medkit',kind,kind],useAt:0,hit:{},guardUntil:0,pickupLaps:{...c.pickupLaps,...taken}});
              K.commit(g=>{g.gear.rev++;g.gear.cars[1][0]=c.bag;g.gear.cars[1][1]=c.hit;
                g.gear.cars[1][3]=0;g.gear.cars[1][4]=0;g.gear.cars[1][7]=c.pickupLaps;return g;});
            }""",kind)
            guest.evaluate("""({kind,reject})=>{const {G,K,proj}=__offroad,room=K.room;
              const ctx=document.querySelector('#cv').getContext('2d');
              const c=G.cars[G.mySlot],original=room.x,translate=ctx.translate;
              const probe=window.trapFeedback={before:[],after:[],idle:[],press:null,draws:0,stop:false,viewChanged:false};
              const confirmed=()=>room.state().game.gear.traps.find(t=>t.owner===c.id&&t.requestAt===probe.press?.at);
              ctx.translate=function(x,y){
                const p=probe.press;
                if(p){const q=proj(p.x,p.y,G.track.surfaceH(p.x,p.y,p.sp)+1);
                  if(Math.hypot(q[0]-x,q[1]-y)<.20)probe.draws++;}
                return translate.call(this,x,y);
              };
              const frame=()=>{if(probe.stop)return;
                if(__offroad.CAM.mode!=='close')probe.viewChanged=true;
                if(probe.press){const phase=confirmed()?probe.after:probe.sent?probe.idle:probe.before;
                  phase.push(probe.draws);probe.draws=0;}
                requestAnimationFrame(frame);
              };
              requestAnimationFrame(frame);
              room.x=function(event,req){
                if(event!=='gearUse'||req.k!==kind||probe.press)return original.call(this,event,req);
                probe.press={x:c.x,y:c.y,sp:c.spIdx,at:req.trapAt,seq:req.pose[1]};
                const s=G.track.sp[(c.spIdx+8)%G.track.N];
                Object.assign(c,{x:s.x,y:s.y,z:0,vx:0,vy:0,ang:s.ang,spIdx:(c.spIdx+8)%G.track.N});
                setTimeout(()=>{probe.sent=performance.now();original.call(room,event,reject?{...req,rev:-1}:req);},270);
              };
              probe.restore=()=>{probe.stop=true;room.x=original;ctx.translate=translate;};
            }""",{'kind':kind,'reject':reject})
            try:
                guest.locator(f'#itemRack [data-slot="0"][data-item="{kind}"]').tap()
                guest.wait_for_function('trapFeedback.before.some(n=>n===1)')
                press=guest.evaluate('trapFeedback.press')
                if reject:
                    guest.wait_for_function("""()=>trapFeedback.sent&&trapFeedback.idle.slice(-3).every(x=>x===0)&&
                      trapFeedback.idle.length>=3&&performance.now()-trapFeedback.sent<1100""")
                    assert guest.evaluate("k=>__offroad.G.cars[1].bag.filter(item=>item===k).length",kind)==2
                    assert not host.evaluate('at=>__offroad.K.S().game.gear.traps.some(t=>t.requestAt===at)',press['at'])
                else:
                    for page in (host,guest):
                        # Exactly one charge is spent. Public crates can still add an unrelated item.
                        page.wait_for_function("""([at,kind])=>{const {G,K}=__offroad,bag=G.cars[1].bag;
                          return K.S().game.gear.traps.filter(t=>t.requestAt===at&&t.k===kind).length===1&&
                            bag.includes('medkit')&&bag.filter(item=>item===kind).length===1;}""",arg=[press['at'],kind])
                    guest.wait_for_function('trapFeedback.after.filter(n=>n===1).length>=3')
                    assert guest.evaluate('trapFeedback.after.every(n=>n<=1)')
                    installed=host.evaluate('at=>__offroad.K.S().game.gear.traps.find(t=>t.requestAt===at)',press['at'])
                    assert abs(installed['x']-press['x'])<=0.051 and abs(installed['y']-press['y'])<=0.051
                    assert installed['at']==press['at'] and installed['arm']-installed['at']=={'oil':600,'spike':300}[kind]
                    assert host.evaluate('seq=>{const n=(__offroad.G.cars[1].netSeq-seq+65536)%65536;return n>0&&n<32768;}',press['seq'])
                assert not guest.evaluate('trapFeedback.viewChanged')
            finally:
                guest.evaluate('trapFeedback.restore()')
        guest.locator('#raceViews [data-view="whole"]').tap()
        guest.wait_for_function("__offroad.CAM.mode==='whole'")
        print('Guest immediately sees each trap preview. The delayed approval replaces it at the press pose and rejection removes it without spending.',flush=True)
    finally:
        guest.keyboard.up('ArrowDown')


def guest_water_cannon(host, guest):
    host.keyboard.down('ArrowDown')
    guest.keyboard.down('ArrowDown')
    try:
        host.evaluate("""()=>{const {G,K}=__offroad,[shooter,target]=G.cars;
          Object.assign(shooter,{x:target.x-70,y:target.y,spIdx:target.spIdx,vx:0,vy:0,bag:['spin'],hit:{},useAt:0});
          Object.assign(target,{bag:['baffle'],hit:{},shield:{},useAt:0,guardUntil:0});
          K.commit(g=>{g.gear.rev++;
            g.gear.cars[0]=[shooter.bag,shooter.hit,shooter.shield,shooter.guardUntil,0,shooter.rallyUntil];
            g.gear.cars[1]=[target.bag,target.hit,target.shield,0,0,target.rallyUntil];return g;});
        }""")
        # One press fires at the nearest rival; there is no aim state to enter.
        host.locator('#itemRack [data-item="spin"]').click()
        assert host.evaluate("()=>!document.querySelector('#itemRack .aim,#itemRack .quick-pending')")
        for page in (guest,host):
            page.wait_for_function("""()=>{const {G}=__offroad,target=G.cars[1];
              return target.hit.spin-target.hit.spinAt===3600&&!G.cars[0].bag.includes('spin');
            }""")
        assert host.evaluate('__offroad.G.cars[1].hit.spinAt')==guest.evaluate('__offroad.G.cars[1].hit.spinAt')
        guest.locator('#itemRack [data-item="baffle"]').click()
        for page in (guest,host):
            page.wait_for_function("""()=>{const c=__offroad.G.cars[1];
              return !c.hit.spin&&!c.bag.includes('baffle')&&c.shield.water-c.hit.baffleAt===5000;
            }""")
        assert host.evaluate('__offroad.G.cars[1].shield.water')==guest.evaluate('__offroad.G.cars[1].shield.water')
        print('Both drivers received the water spin, its immediate removal and the same five-second shield expiry.',flush=True)
        host.evaluate("""()=>{const {G,K}=__offroad,[other,c]=G.cars;
          const far=G.track.sp.findIndex(s=>Math.hypot(s.x-c.x,s.y-c.y)>420),site=G.track.sp[far];
          Object.assign(other,{x:site.x,y:site.y,spIdx:far,vx:0,vy:0});
          c.bag=['spin','spin'];c.useAt=0;
          K.commit(g=>{g.gear.rev++;g.gear.cars[1][0]=c.bag;g.gear.cars[1][4]=0;return g;});
        }""")
        water_slot=guest.locator('#itemRack [data-slot="0"][data-item="spin"]')
        water_slot.tap()
        for page in (guest,host):
            page.wait_for_function("""()=>{const {G,K}=__offroad,pools=K.S().game.gear.puddles;
              return pools?.length===1&&pools[0].end-pools[0].at===6000&&G.cars[1].bag.filter(k=>k==='spin').length===1;
            }""")
        assert host.evaluate('__offroad.K.S().game.gear.puddles')==guest.evaluate('__offroad.K.S().game.gear.puddles')
        print('Guest single press left one water puddle behind (rival out of range), spent one charge and synchronized the six-second puddle.',flush=True)
        guest.evaluate("()=>{const {G}=__offroad,c=G.cars[G.mySlot];c.lap=2;c.cp=1;}")
        host.wait_for_function("()=>__offroad.G.cars[1].lap===2&&__offroad.G.cars[1].progress>__offroad.G.cars[0].progress")
        host.evaluate("""()=>{const {G,K}=__offroad,c=G.cars[1];c.bag=['stun','stun'];c.useAt=0;
          K.commit(g=>{g.gear.rev++;g.gear.cars[1][0]=c.bag;g.gear.cars[1][4]=0;return g;});
        }""")
        for page,is_holder in ((host,False),(guest,True)):
            page.evaluate("""holder=>{const {G,K}=__offroad;
              const data=window.quickEmpProof={shot:null,inside:false};
              const timer=setInterval(()=>{
                const shot=K.S().game.gear.shots.find(m=>m.k==='stun'&&m.src===1&&m.safeOwner);
                const c=G.cars[1],target=G.cars[0];
                // The EMP follows the host for its first 370 ms and has no landing point until then.
                if(shot&&!data.launch)data.launch={...shot};
                if(shot&&shot.tx!=null&&!data.shot){
                  data.shot={...shot};
                }
                // The host is standing on its brake, so the EMP will land on it. Keep the holder parked beside it,
                // inside the blast, from the launch until it has landed, so the other client sees it there.
                if(holder&&data.launch&&K.room.clock()<data.launch.end+160){const line=G.track.sp[target.spIdx];
                  Object.assign(c,{x:target.x-20*line.nx,y:target.y-20*line.ny,spIdx:target.spIdx,vx:0,vy:0,z:0,vz:0});}
                const pos=c.netBuf.at(-1);
                // Two trucks cannot overlap, so the parked holder settles about 35 px from the point. The blast reaches past 90.
                if(shot&&shot.tx!=null&&!holder&&pos&&Math.hypot(pos.x-shot.tx,pos.y-shot.ty)<70&&K.room.clock()<shot.end)data.inside=true;
              },10);
              // The press can wait on the rack for a while. The probe has to outlive it and the 620 ms flight.
              setTimeout(()=>clearInterval(timer),12000);
            }""",is_holder)
        emp_slot=guest.locator('#itemRack [data-slot="0"][data-item="stun"]')
        emp_slot.tap()
        for page in (host,guest):
            page.wait_for_function("""()=>{const {G,K}=__offroad,shot=window.quickEmpProof.shot;
              const burst=K.S().game.gear.bursts.find(b=>b.k==='stun'&&b.src===1&&b.dst===0);
              // The guest is on lap 2 and parked beside the blast, where a supply crate can be collected again.
              // Count the EMPs instead of requiring an otherwise empty rack.
              return shot?.dst===0&&shot.safeOwner&&Number.isFinite(shot.originZ)&&G.cars[1].bag.filter(k=>k==='stun').length===1&&
                window.quickEmpProof.launch?.tx==null&&burst?.struck?.includes(0)&&!burst.struck.includes(1)&&!G.cars[1].hit.stun&&
                G.cars[0].hit.stun-G.cars[0].hit.stunAt===3000&&!G.cars[0].hit.empSplash;
            }""")
        assert host.evaluate('quickEmpProof.shot')==guest.evaluate('quickEmpProof.shot')
        assert host.evaluate('quickEmpProof.inside')
        print('First-place guest pressed once: the EMP followed the trailing host, fixed its point, stopped the host for the full three seconds, and left the guest safe inside its blast.',flush=True)
    finally:
        host.keyboard.up('ArrowDown')
        guest.keyboard.up('ArrowDown')


def guest_gold_pickup(host, guest):
    guest.keyboard.down('ArrowDown')
    try:
        position=guest.evaluate("""()=>{const {G}=__offroad,[host,me]=G.cars,tr=G.track;
          const k=tr.sp.findIndex(s=>Math.hypot(s.x-host.x,s.y-host.y)>440&&G.pickups.every(p=>!p.alive||Math.hypot(s.x-p.x,s.y-p.y)>100));
          if(k<0)throw Error('No distant supply station');
          const s=tr.sp[k];Object.assign(me,{x:s.x,y:s.y,ang:s.ang,spIdx:k,vx:0,vy:0,vz:0,z:0});
          return [s.x,s.y];
        }""")
        host.wait_for_function('([x,y])=>{const c=__offroad.G.cars[1];return Math.hypot(x-c.x,y-c.y)<12}',arg=position)
        drop_id=host.evaluate("""()=>{const {G,K}=__offroad,c=G.cars[1],p=G.pickups.find(p=>p.alive&&p.catchupSlot==null);
          c.bag=['oil','seal','spin','baffle','stun','rally','spike','magnet'];c.useAt=K.room.clock()+2000;
          Object.assign(p,{kind:'goldFlip',x:c.x,y:c.y,k:c.spIdx,refillAt:0});
          K.commit(g=>{g.gear.rev++;g.gear.cars[1][0]=c.bag.slice();g.gear.cars[1][4]=c.useAt;
            g.gear.drops=G.pickups.filter(p=>p.alive).map(p=>({...p}));return g});
          return p.id;
        }""")
        for page in (guest,host):
            page.wait_for_function("""id=>{const {G,K}=__offroad,s=K.S().game.gear;
              const receipt=s.receipts.filter(e=>e.id===id);
              return receipt.length===1&&receipt[0].kind==='goldFlip'&&receipt[0].slot===1&&receipt[0].targetSlot===0&&receipt[0].rack===-1&&
                !s.drops.some(p=>p.id===id)&&G.cars[1].bag.join()==='oil,seal,spin,baffle,stun,rally,spike,magnet'&&
                [...s.shots,...s.bursts].some(m=>m.gold&&m.k==='flip'&&m.src===1&&m.dst===0);
            }""",arg=drop_id)
        guest.evaluate("""id=>{const {K}=__offroad;K.room.x('cl',{id,r:K.S().game.r})}""",drop_id)
        host.wait_for_function("""id=>{const s=__offroad.K.S().game.gear;
          return s.bursts.filter(b=>b.gold&&b.src===1&&b.dst===0).length===1&&s.receipts.filter(e=>e.id===id).length===1;
        }""",arg=drop_id)
        print('A full-rack guest automatically fired one gold missile across the course; both drivers received the same award and target.',flush=True)
    finally:
        guest.keyboard.up('ArrowDown')


def emp_round(pages):
    host,guest=pages[:2]
    host.keyboard.down('ArrowDown')
    for dodge in [True,False]:
        guest.wait_for_function("""()=>{const {G,K}=__offroad;
          return (G.cars[1].hit.stun||0)<=K.room.clock() && (G.cars[1].useAt||0)<=K.room.clock()}""")
        # Place a test pickup at the guest and use the normal claim/use messages.
        setup=host.evaluate("""dodge=>{
          const {G,K}=__offroad,driver=G.cars[1],me=G.cars[0];
          const pk=G.pickups.find(p=>p.alive&&Number.isInteger(p.gate)&&!p.shared&&p.catchupSlot==null&&
            (driver.pickupLaps[p.gate]||0)<driver.lap);driver.bag=[];
          Object.assign(pk,{kind:'stun',x:driver.x,y:driver.y,k:driver.spIdx,refillAt:0});
          Object.assign(me,{vx:0,vy:0,z:0,vz:0});
          if(dodge){
            const off=K.room.on('state',s=>{
              if(!s.game?.gear?.shots.some(m=>m.k==='stun'&&!m.done&&m.tx!=null))return;  // it follows its target until the point is fixed
              off();const i=G.track.sp.findIndex(p=>Math.hypot(p.x-me.x,p.y-me.y)>350);
              Object.assign(me,{x:G.track.sp[i].x,y:G.track.sp[i].y,spIdx:i,vx:0,vy:0,z:0});
            });
          }
          return {id:pk.id,last:Math.max(0,...K.S().game.gear.bursts.map(b=>b.at))};
        }""",dodge)
        guest.evaluate("id=>{const {G,K}=__offroad;K.room.x('cl',{id,r:K.S().game.r,lap:G.cars[G.mySlot].lap})}",setup['id'])
        guest.wait_for_function("__offroad.G.cars[1].bag.includes('stun')")
        guest.evaluate("""()=>{const {G,K}=__offroad,g=K.S().game;
          K.room.x('gearUse',{r:g.r,rev:g.gear.rev,i:G.cars[1].bag.indexOf('stun'),k:'stun',dst:0});
        }""")
        for p in pages:
            p.wait_for_function("t=>__offroad.K.S().game.gear.bursts.some(b=>b.k==='stun'&&b.at>t)",arg=setup['last'])
            hit=p.evaluate("__offroad.K.S().game.gear.bursts.at(-1).struck.includes(0)")
            assert hit != dodge,(dodge,hit)
    host.keyboard.up('ArrowDown')
    print('All seven clients agreed on an evaded EMP and a direct hit.',flush=True)


@contextmanager
def local_relay(game_file=None):
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0))
        port = s.getsockname()[1]
    program = """
        import {startRelay, ROOT} from './scripts/mp/relay.mjs';
        import path from 'node:path';
        const relay=await startRelay({port:Number(process.argv[1])});
        relay.pageFor=p=>p==='/games/offroad/'?(process.argv[2]||path.join(ROOT,'public/games/offroad/index.html')):null;
        console.log(relay.base);
    """
    proc = subprocess.Popen(['node','--input-type=module','-e',program,str(port),str(game_file or '')],
                            cwd=lib['PUBLIC'].parent,stdout=subprocess.PIPE,text=True)
    try:
        origin=proc.stdout.readline().strip()
        assert origin.startswith('http://127.0.0.1:'), origin
        yield origin
    finally:
        proc.terminate()
        proc.wait(timeout=10)


def visible(page, selectors):
    for selector in selectors:
        loc = page.locator(selector).first
        loc.wait_for(state='visible')
        result = loc.evaluate("""e=>{
          const r=e.getBoundingClientRect(), x=r.x+r.width/2, y=r.y+r.height/2;
          const hit=document.elementFromPoint(x,y);
          return {ok:r.left>=-1&&r.top>=-1&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1&&
              (hit===e||e.contains(hit)), rect:r.toJSON(),hit:hit?.outerHTML.slice(0,120)};
        }""")
        assert result['ok'], (selector, result)


def resize(p, w, h):
    p.set_viewport_size(dict(width=w, height=h))
    p.wait_for_timeout(180)


def garage_layout(page):
    # The menu shows the truck you have; the other nine are one press away.
    visible(page,['#btnGarage','#showroomCv','#courseMini img'])
    page.click('#btnGarage')
    page.wait_for_timeout(120)
    visible(page,['#mpVehGrid button:first-child','#mpVehGrid button:last-child','#garageStage #showroomCv','#btnMpCfgDone',
                  '.garage-stage [aria-controls="mainPaint"]'])
    fit=page.locator('#mpVehGrid button').evaluate_all("""cards=>cards.filter(c=>[...c.querySelectorAll('.vn,.vc')].some(e=>{
        const r=e.getBoundingClientRect(),o=c.getBoundingClientRect();return r.left<o.left-1||r.right>o.right+1||r.top<o.top||r.bottom>o.bottom+1;})).map(c=>c.textContent)""")
    assert not fit and page.locator('#mpVehGrid button').count()==10,fit
    page.click('#btnMpCfgDone')
    assert page.locator('#ridePane #showroomCv').is_visible() and page.evaluate("document.activeElement.id")=='btnGarage'
    actions=page.locator('.launch-actions button:visible').evaluate_all("""buttons=>buttons.map(b=>({
        left:b.offsetLeft,top:b.offsetTop,width:b.offsetWidth,height:b.offsetHeight
    }))""")
    first,last=actions[0],actions[-1]
    toolbar=page.locator('.launch-actions').evaluate("e=>e.clientWidth")
    assert len(actions)==(1 if page.locator('#btnSoloStart').is_visible() else 3) and first['width']>=44 and first['height']>=44,actions
    for i,button in enumerate(actions):
        assert button['top']==first['top'] and button['height']==first['height'],actions
        assert abs(button['width']-first['width'])<=1,actions
        if i:
            prev=actions[i-1]
            assert 0<=button['left']-prev['left']-prev['width']<=10,actions
    assert first['left']<toolbar*.06 and last['left']+last['width']<=toolbar,actions
    assert page.locator('#courseMini').evaluate("e=>e.offsetWidth>=e.parentElement.clientWidth*.36")
    assert page.locator('#btnCourseToggle').evaluate("e=>e.offsetHeight>=88")


def garage_selections(page):
    collision_notes=set()
    page.click('#btnGarage')
    for model,bars in enumerate(page.evaluate('__offroad.VEHICLES.map(v=>v.bars)')):
        page.locator(f'#mpVehGrid [data-veh="{model}"]').click()
        stats=page.locator('#mpVehMeta [role="meter"]').evaluate_all("""meters=>meters.map(m=>[
            Number(m.getAttribute('aria-valuenow')),m.querySelectorAll('i.on').length])""")
        assert stats==[[value,value] for value in bars],(model,stats)
        collision_notes.add(page.locator('#mpVehMeta .veh-contact span').inner_text())
        assert page.locator('#mpVehMeta .veh-courses span').count()
    assert len(collision_notes)==10 and all(note and 'Contact' not in note for note in collision_notes)
    page.click('#btnMpCfgDone')
    page.click('#btnCourseToggle')
    page.click('#courseGrid [data-course="1"]')
    assert page.locator('#soloCourseOrder button').evaluate_all("buttons=>buttons.map(b=>b.dataset.tourCourse)")==['0','1']
    page.click('#soloCourseOrder [data-tour-course="1"]')
    assert page.locator('#courseGrid [data-course="1"]').evaluate('e=>e===document.activeElement')
    page.click('#courseGrid [data-course="0"]')
    page.click('#courseDone')
    assert page.locator('#courseSum').inner_text()==page.evaluate('__offroad.COURSES[1].name')
    assert page.locator('#courseMini img').evaluate("""img=>img.naturalWidth>0 &&
        img.src===document.querySelector('#courseGrid [data-course="1"] img').src""")


def account_room_nickname(page):
    page.evaluate("""() => {
        window.originalRoomAuth = { ensureProfile, getSession };
        window.roomAccount = 'account-a';
        window.ensureProfile = () => new Promise(resolve => window.finishRoomProfile = resolve);
        window.getSession = async () => ({user:{id:window.roomAccount}});
    }""")
    def finish(nickname):
        page.evaluate("""nickname => window.finishRoomProfile({
            signedIn:true, needsSetup:false, profile:{id:'account-a', nickname}
        })""",nickname)
    field=page.locator('.lpr-prof input')
    try:
        page.click('#btnMpJoin')
        finish('계정닉네임')
        page.wait_for_function("document.querySelector('.lpr-prof input').value==='계정닉네임'")
        assert not page.evaluate('LpRooms.profile.get().nick')
        page.click('.lpr-x')
        page.click('#btnMpJoin')
        finish('변경한닉네임')
        page.wait_for_function("document.querySelector('.lpr-prof input').value==='변경한닉네임'")
        page.click('.lpr-x')
        page.click('#btnMpJoin')
        # The sheet moves focus to its own control 30 ms after it opens. Text typed before that is lost.
        page.wait_for_function("!!document.activeElement?.closest?.('.lpr-sheet')")
        field.fill('직접입력')
        field.fill('')
        finish('늦은닉네임')
        assert field.input_value()==''
        page.click('.lpr-x')
        page.click('#btnMpJoin')
        page.locator('.lpr-prof button').last.click()
        random_name=field.input_value()
        finish('늦은닉네임')
        assert random_name and field.input_value()==random_name
        page.click('.lpr-x')
        page.click('#btnMpJoin')
        page.evaluate("window.roomAccount='account-b'")
        finish('이전계정')
        assert field.input_value()==''
        page.click('.lpr-x')
        page.evaluate("LpRooms.profile.set({nick:'로컬별명'})")
        page.click('#btnMpCreate')
        page.select_option('#roomAccess','hidden')
        page.click('#roomContinue')
        assert field.input_value()=='로컬별명'
        page.click('.lpr-x')
    finally:
        page.evaluate("""() => {
            Object.assign(window,window.originalRoomAuth);
            localStorage.removeItem('lp_profile');
        }""")


def run(pw, origin, screens, seven=False):
    try:
        b = pw.chromium.launch(channel='chrome', args=['--mute-audio', '--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows'])
    except Exception:
        b = pw.chromium.launch(args=['--mute-audio', '--disable-background-timer-throttling'])
    errors = []
    def visit(lang, relay_only=False):
        c = b.new_context(viewport=dict(width=844,height=390), is_mobile=True, has_touch=True, locale=lang)
        if origin.startswith('http://127.0.0.1:'):
            c.route('https://**/*',lambda route:route.abort())
        if relay_only:
            c.add_init_script('window.RTCPeerConnection=undefined')
        c.add_init_script("try{localStorage.setItem('offroad.itemControls.v1','1')}catch(_){}")  # the item picture has its own test
        p = c.new_page()
        p.set_default_timeout(18000)
        p.on('pageerror',lambda e: errors.append(str(e)))
        p.goto(origin+'/games/offroad/?lang='+lang,wait_until='domcontentloaded')
        p.wait_for_function('!!window.__offroad')
        assert p.locator('#chooseSolo').is_visible() and p.locator('#chooseMulti').is_visible()
        assert not p.locator('#driveGuide').is_visible()
        p.click('#chooseMulti');p.click('#guideDone')
        if origin.startswith('http://127.0.0.1:'):
            # Hidden-room tests only browse an empty directory. The relay shim models broadcasts.
            p.evaluate("""()=>{const sb=getSupabase(),channel=sb.channel.bind(sb);
              sb.channel=(...args)=>{const ch=channel(...args);ch.presenceState??=()=>({});return ch};
            }""")
        return p
    h, g = visit('ko'), visit('en')
    def shot(p,name):
        if screens:
            screens.mkdir(parents=True,exist_ok=True)
            p.screenshot(path=str(screens/(name+'.png')))
    try:
        if origin.startswith('http://127.0.0.1:'):
            account_room_nickname(h)
        garage_selections(g)
        for w,height in sizes:
            resize(h,w,height)
            h.click('#chooseMode')
            visible(h,['#chooseSolo','#chooseMulti'])
            if w==844: shot(h,'mode-selection')
            h.click('#chooseSolo')
            assert not h.locator('#btnMpCreate').is_visible()
            visible(h,['#btnSoloStart','#openSettings','#btnHomeLink','#startView','#soloCount','#btnCourseToggle','.sr-paint .paint-toggle'])
            garage_layout(h)
            h.click('#openSettings')
            visible(h,['#botLevel','#engineSlider','#menuView','.settings-done'])
            h.click('.settings-done')
            if w==844: shot(h,'room-menu')
            h.click('[aria-controls="mainPaint"]')
            visible(h,['#mainPaint .paint-apply'])
            assert h.locator('#colorRow button').evaluate_all("bs=>bs.every(b=>b.offsetHeight>=44&&b.offsetTop===bs[0].offsetTop)")
            h.locator('#colorRow button').last.click()
            if w==844: shot(h,'room-paint')
            h.click('#mainPaint .paint-apply')
            h.click('#chooseMode');h.click('#chooseMulti')
            visible(h,['#btnMpCreate','#btnMpJoin','#browseRooms','#startView'])
            assert not h.locator('#soloCount').is_visible() and not h.locator('#btnSoloStart').is_visible()
            garage_layout(h)
            h.click('#openSettings')
            visible(h,['#engineSlider','#menuView'])
            assert not h.locator('#botLevel').is_visible() and not h.locator('#modeChips').is_visible()
            h.click('.settings-done')
            h.click('#btnMpCreate')
            h.select_option('#roomAccess','named')
            visible(h,['#roomAccess','#roomRule','#roomTeamSize','#roomTitle','#roomPin','#roomContinue','.room-close'])
            a=h.locator('#roomAccess').bounding_box(); r=h.locator('#roomRule').bounding_box()
            assert (abs(a['y']-r['y']) if w>height else abs(a['x']-r['x']))<2
            if w==844: shot(h,'room-create')
            h.click('#roomContinue')
            assert h.locator('#roomMsg').inner_text()
            h.select_option('#roomAccess','public')
            assert not h.locator('#roomPin').is_visible()
            h.select_option('#roomAccess','hidden')
            assert not h.locator('#roomTitle').is_visible()
            h.click('.room-close')
            h.click('#browseRooms')
            visible(h,['#roomFilter','#searchTitle','#findPrivate','#publicTab','.room-results h3'])
            h.click('.room-close')
            h.click('#btnMpJoin')
            h.locator('.lpr-cells input').fill('ABC452')
            visible(h,['.lpr-cells input','.lpr-prof input','.lpr-join-sheet .pri','.lpr-x'])
            assert ''.join(h.locator('.lpr-cell:not(.dash)').all_text_contents())=='ABC452'
            h.click('.lpr-x')
        print('Create, browse and six-character entry fit in all four orientations/sizes.',flush=True)
        resize(h,844,390)
        h.click('#btnMpCreate')
        h.select_option('#roomAccess','hidden')
        h.click('#roomContinue')
        h.locator('.lpr-prof input').fill('Host')
        visible(h,['.lpr-prof input','.lpr-create-sheet .go'])
        h.locator('.lpr-create-sheet .go').click()
        h.wait_for_function('window.LpRoomsUI?.room()?.isHost')
        h.wait_for_selector('.lpr-settings select')
        code=h.evaluate('LpRoomsUI.room().code')
        for w,height in sizes:
            resize(h,w,height)
            if w==640: shot(h,'room-small')
            visible(h,['.lpr-code','.lpr-tools button:nth-child(2)',
                '.lpr-tools button:last-child','.lpr-body .lpr-m','.lpr-chat-toggle','.lpr-ft>.wide','#btnMpVeh','#lobbyView','#lobbyItemGuide'])
            assert h.locator('.lpr-settings .lpr-ch').evaluate("""row=>{
              const options=[...row.querySelectorAll('select[data-key]')];
              const items=[...options.map(e=>e.closest('.lpr-field')),row.querySelector('#btnMpTour')];
              return options.map(e=>e.dataset.key).join()==='rule,teamSize,mode,laps,course'&&
                items.every(e=>e.offsetTop===items[0].offsetTop)&&row.scrollHeight<=row.clientHeight+1;
            }""")
            driver=h.locator('#mpDock').bounding_box()
            settings=h.locator('.lpr-settings').bounding_box()
            if w==1280:
                assert abs(driver['y']-settings['y'])<2 and driver['x']+driver['width']<settings['x']
                assert h.locator('.lpr-settings .lpr-ch').evaluate('e=>e.scrollWidth<=e.clientWidth+1')
                shot(h,'room-desktop')
            elif w>height:
                assert settings['y']>=driver['y']+driver['height']
            assert h.locator('#mpVehThumb').evaluate("c=>c.getContext('2d').getImageData(0,0,c.width,c.height).data.some((v,i)=>i%4===3&&v>0)")
            for key in ['rule','teamSize','mode','laps','course']:
                field=h.locator(f'.lpr-settings select[data-key="{key}"]')
                field.scroll_into_view_if_needed()
                visible(h,[f'.lpr-settings select[data-key="{key}"]'])
            h.locator('#btnMpTour').scroll_into_view_if_needed()
            h.locator('#btnMpTour').focus()
            visible(h,['#btnMpTour','#mpTourMap img'])
            h.click('.lpr-emotes summary')
            visible(h,['.lpr-emotes button:first-child','.lpr-emotes button:last-child'])
            h.click('.lpr-emotes button:last-child')
            h.locator('.lpr-tools button').nth(1).click()
            h.wait_for_selector('.lpr-qr svg')
            visible(h,['.lpr-qr svg','.lpr-invite-sheet .pri','.lpr-link input','.lpr-invite-sheet .lpr-x'])
            if w==844: shot(h,'room-invite')
            h.click('.lpr-invite-sheet .lpr-x')
            h.click('#btnMpVeh')
            visible(h,['#mpVehGrid button','#garageStage #showroomCv','[aria-controls="garagePaint"]','#btnMpCfgDone'])
            assert not h.locator('.mp-tour-panel').is_visible()
            if w==844: shot(h,'room-garage')
            if w==640: shot(h,'room-garage-small')
            h.click('#btnMpCfgDone')
            h.click('#btnMpTour')
            visible(h,['#mpPresets button','#mpCourseOrder button','#mpCourseGrid button','#btnMpCfgDone'])
            if w==844:
                h.click('#mpPresets [data-preset="rand3"]')
                h.locator('#mpRandomCount').fill('8')
                h.locator('#mpRandomCount').press('Enter')
                assert h.locator('#mpCourseGrid .c-item.on').count()==8
                assert h.locator('#mpCourseOrder button').count()==8
                shot(h,'room-courses')
                h.click('#mpPresets [data-preset="one"]')
            if w==640: shot(h,'room-courses-small')
            assert h.locator('#mpCourseGrid .c-item').first.evaluate("e=>e.offsetHeight>=100 && e.querySelector('.ci-map').offsetHeight>=60")
            h.click('#btnMpCfgDone')
        resize(h,844,390)
        h.select_option('.lpr-field select[data-key="course"]',index=2)
        g.click('#btnMpJoin')
        g.locator('.lpr-cells input').fill(code)
        g.locator('.lpr-prof input').fill('Guest')
        g.locator('.lpr-join-sheet .pri').click()
        g.wait_for_selector('.lpr-settings select:disabled')
        h.wait_for_function("document.querySelectorAll('.lpr-body .lpr-m').length===2")
        h.select_option('#lobbyView','whole')
        g.select_option('#lobbyView','close')
        assert g.locator('.lpr-settings select:disabled').count()==5
        assert g.locator('.lpr-field select[data-key="course"]').input_value()=='2'
        assert '03' in g.locator('.lpr-field select[data-key="course"] option:checked').inner_text()
        assert g.locator('#mpTourName').inner_text()==g.evaluate('__offroad.COURSES[2].name')
        g.click('#btnMpTour')
        assert not g.locator('#mpPresets').is_visible()
        assert g.locator('#mpCourseOrder button').evaluate_all("buttons=>buttons.map(b=>b.dataset.tourCourse)")==['2']
        assert g.locator('#mpCourseGrid [aria-disabled="true"]').count()==14
        g.click('#mpCourseOrder [data-tour-course="2"]')
        assert g.locator('#mpCourseGrid [data-course="2"]').evaluate('e=>e===document.activeElement')
        g.click('#btnMpCfgDone')
        assert g.locator('#btnMpTour').evaluate('e=>e===document.activeElement')
        h.select_option('.lpr-field select[data-key="rule"]',index=1)
        g.wait_for_function("document.querySelector('[data-key=rule]').selectedIndex===1")
        g.click('.lpr-chat-toggle')
        g.fill('.lpr-chat-in','Ready')
        g.click('.lpr-chat-toggle')
        assert not g.locator('.lpr-chat-in').is_visible()
        g.click('.lpr-chat-toggle')
        assert g.locator('.lpr-chat-in').input_value()=='Ready'
        g.fill('.lpr-chat-in','Ready to race')
        g.locator('.lpr-chat-form button').click()
        h.wait_for_function("document.querySelector('.lpr-chat-toggle').textContent.includes('(1)')")
        h.click('.lpr-chat-toggle')
        h.locator('.lpr-chat-log').get_by_text('Ready to race').wait_for()
        h.click('.lpr-chat-toggle')
        pages=[h,g]
        if seven:
            for i in range(2,7):
                p=visit('ko',relay_only=i==6)
                p.click('#btnMpJoin')
                p.locator('.lpr-cells input').fill(code)
                p.locator('.lpr-prof input').fill('Racer '+str(i))
                p.locator('.lpr-join-sheet .pri').click()
                p.locator('.lpr-ft > .wide').click()
                pages.append(p)
        g.locator('.lpr-ft > .wide').click()
        h.wait_for_function("!document.querySelector('.lpr-ft>.go').disabled")
        shot(h,'room-lobby')
        h.click('.lpr-tools button:last-child')
        visible(h,['.lpr-manage-sheet .danger','.lpr-manage-sheet .lpr-x'])
        h.click('.lpr-manage-sheet .lpr-x')
        for p in pages:
            p.evaluate("""()=>setInterval(()=>{
              if(__offroad.G.screen==='race'&&!window.handsOff)window.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',code:'ArrowLeft'}));
            },500)""")
        # Older rooms can retain the previous fill preference in their saved options.
        if origin.startswith('http://127.0.0.1:'): h.evaluate("__offroad.K.setOpt('bots',12)")
        h.click('.lpr-ft>.go')
        for p in pages:p.wait_for_function("__offroad.G.screen==='race'",timeout=45000)
        for p in pages: assert p.evaluate('__offroad.G.cars.every(c=>!c.isBot) && __offroad.G.cars.length')==len(pages)
        for page,mode in [(h,'whole'),(g,'close')]:
            page.wait_for_function("""mode=>__offroad.CAM.mode===mode &&
              document.querySelector('#raceViews [aria-pressed="true"]')?.dataset.view===mode""",arg=mode)
        marker_pages=[h,g,pages[-1]] if seven else [h,g]
        print('Local driver ring pixels:',[visible_driver_ring(p) for p in marker_pages],flush=True)
        visible(g,['#roomHudSlot .lpr-hud','#sbBox','#raceOptions summary',
                   *[f'#raceViews [data-view="{mode}"]' for mode in ('whole','follow','close')]])
        assert g.locator('.hud-left #roomHudSlot .lpr-hud').count()==1
        g.locator('#raceViews [data-view="whole"]').tap();g.wait_for_function("__offroad.CAM.mode==='whole'")
        assert h.locator('#raceViews [aria-pressed="true"]').get_attribute('data-view')=='whole'
        if origin.startswith('http://127.0.0.1:'):
            if not seven:
                elapsed=g.evaluate("""()=>{window.dispatchEvent(new Event('pagehide'));
                  window.dispatchEvent(new Event('pageshow'));return __offroad.G.raceElapsed;}""")
                g.wait_for_function('at=>__offroad.G.raceElapsed>at+.25',arg=elapsed)
                assert all(not p.locator('#soloResume').is_visible() for p in (h,g))
            no_stray_gold(h,g)
            guest_recovery(h,g)
            station=guest_kit_pickup(h,g)
            if not seven:
                host_collect_existing_station(h,g,station)
            guest_support_items(h,g)
            if not seven:
                guest_trap_feedback(h,g)
                guest_water_cannon(h,g)
                guest_aim_camera(h,g)
                guest_booster_dodge(h,g)
                guest_jack_dodge(h,g)
                guest_gold_pickup(h,g)
        if seven:
            for p in pages:
                assert p.evaluate("__offroad.G.cars.length===7&&__offroad.G.cars.every(c=>!c.isBot)")
                p.keyboard.down('ArrowLeft')
            h.wait_for_function("__offroad.G.cars.filter(c=>c.isRemote).every(c=>c.lastNetAt>0)")
            for p in pages[1:]:
                p.wait_for_function("__offroad.G.cars[0].lastNetAt>0")
            h.wait_for_function("Object.values(__offroad.RTC.peers).some(p=>p.open)")
            for p in [h,g,pages[-1]]:print('Truck body pixels:',visible_trucks(p),flush=True)
            emp_round(pages)
            # Finish the round together so the result UI is tested without waiting three laps.
            # The last truck may still be stopped by the EMP; the host records no finish until it can drive again.
            h.wait_for_function("()=>{const h=__offroad.G.cars.at(-1).hit;return Math.max(h.stun||0,h.flip||0)<__offroad.K.room.clock();}")
            h.evaluate("""()=>{const {K,G}=__offroad,last=G.cars.at(-1);
              K.commit(g=>{g.fin=Object.fromEntries(G.cars.slice(0,-1).map(c=>[c.id,60000+c.slot]));return g});
              last.lap=G.lapsTotal;G.raceElapsed=61;
              K.spec.client.x('fin',{r:K.S().game.r,ms:61000},last.id);
            }""")
            for p,idx in [(h,3),(g,4)]:
                p.locator('#btnResVeh').click()
                p.locator(f'#mpVehGrid [data-veh="{idx}"]').click()
                p.locator('[aria-controls="garagePaint"]').click()
                p.locator('#mpColorRow button').nth(idx).click()
                p.locator('#garagePaint .paint-apply').click()
                p.locator('.garage-options summary').click()
                p.select_option('#garageView','follow')
                p.locator('#garageVolume').press('End')
                assert p.locator('#engineSlider').input_value()=='200'
                p.locator('#btnMpCfgDone').click()
                p.wait_for_selector('#resOv.show')
            h.locator('#btnResNext').click()
            for p in pages:
                p.wait_for_function("__offroad.G.screen==='race'&&__offroad.G.cars[0].vIdx===3&&__offroad.G.cars[1].vIdx===4")
                assert p.evaluate('LpRoomsUI.room().code')==code
                assert p.evaluate('__offroad.K.S().game.racers.slice(0,2).map(c=>c.colorIdx)')==[3,4]
            print('Seven independent drivers, host and relay-only positions, and both rematch vehicle choices passed.',flush=True)
        assert not errors,errors
        print('Hidden room, QR, garage, host settings, late join, chat, ready and race start passed.',flush=True)
    except Exception as error:
        print('Room test failed:',type(error).__name__,error,'Browser errors:',errors,flush=True)
        try:
            print('Host screen:',h.locator('body').inner_text(timeout=2500)[-750:],flush=True)
            shot(h,'room-failure')
        except Exception as diagnostic:
            print('Host diagnostic failed:',diagnostic,flush=True)
        raise
    finally:
        try: h.evaluate('()=>{const r=window.LpRoomsUI?.room();if(r?.isHost)return r.close();}')
        finally: b.close()


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--live',action='store_true')
    parser.add_argument('--seven',action='store_true',help='Include a seven-driver rematch on the isolated relay')
    parser.add_argument('--screens',type=Path)
    args=parser.parse_args()
    with sync_playwright() as pw:
        if args.live:
            run(pw,'https://luckyplz.com',args.screens)
        else:
            with local_relay() as origin:run(pw,origin,args.screens,args.seven)
