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
src = base['GAME'].read_text('utf8').replace('window.__offroad = {', 'window.driveTest={drivePedal,createBrakePedal,stepCarPhysics,containTruck,makeCar,resetRoundRules,syncBag,render,gearPoint,bakeToView,GOLD_UPGRADE_CHANCE,MAX_PUBLIC_GOLD,pickupVisibleFor,drawPickup,presentCratePickup,raceClock};window.__offroad = {')
try:
    with sync_playwright() as pw:
        b = pw.chromium.launch(channel='chrome', args=['--mute-audio'])
        ctx = b.new_context(viewport={'width':844,'height':390},device_scale_factor=2,is_mobile=True,has_touch=True,locale='ko-KR',reduced_motion='reduce')
        ctx.add_init_script("localStorage.setItem('lp_offroad_autogas','0')")
        ctx.route('**/*', lambda route: route.fulfill(body=src,content_type='text/html; charset=utf-8') if route.request.url.startswith(origin+'/games/offroad/?') else route.continue_() if route.request.url.startswith(origin+'/') else route.abort())
        page=ctx.new_page()
        errors=[]
        page.on('pageerror',lambda err: errors.append(str(err)))
        guide_key='offroad.driveGuide.v4'
        page.goto(origin+'/build.json')
        page.evaluate("""()=>{sessionStorage.setItem('offroad.driveGuide.v1','1');localStorage.setItem('offroad.driveGuide.v2','1');localStorage.setItem('offroad.driveGuide.v3','1');
            sessionStorage.setItem('lp_friend_join',JSON.stringify({
              code:'ABCD23',fp:'abcdefghijklmnopqrstuv',activity:'race',friend:'host',viewer:'guest'
            }));}""")
        for query in ('r=ABCD23','r=ABCD23&fj=1'):
            page.goto(origin+'/games/offroad/?lang=en&'+query,wait_until='domcontentloaded')
            page.locator('#driveGuide:modal').wait_for()
            assert not page.locator('.lpr-lobby:visible,.lpr-sheet:visible').count()
            assert page.evaluate('key=>localStorage.getItem(key)',guide_key) is None
        page.evaluate("sessionStorage.removeItem('lp_friend_join')")
        gold_guide={
            'en':('Golden missile','Golden EMP','next truck','team race','once per lap','up to {}','starred'),
            'ja':('金のミサイル','金のEMP弾','次の車','チーム戦','1周につき1回','最大{}個','星付き'),
            'zh':('黄金导弹','黄金 EMP 弹','下一名','团队赛','每圈','最多 {} 个','星标'),
            'ko':('황금 미사일','황금 EMP탄','바로 다음 차','팀전','랩당 한 번','최대 {}개','별표'),
        }
        contact_labels={'en':'Contact','ja':'車両接触','zh':'车辆碰撞','ko':'차량 충돌'}
        # Item help text for the reworked items: a phrase that only the new rule has, and the duration in the
        # language's own unit ({s} replaced from ITEMS[k][4]): rally 10, sealant 15, grip pads 15, insulator 12, oil 5.4.
        rework_text={
            'en':{'jumpjack':'long leap','rally':'10 s','oil':'5.4 s','seal':'15 s','tread':'15 s','ground':'12 s'},
            'ja':{'jumpjack':'大きく前へ跳び','rally':'10秒間','oil':'5.4秒間','seal':'15秒間','tread':'15秒間','ground':'12秒間'},
            'zh':{'jumpjack':'大幅跃出','rally':'10 秒','oil':'5.4 秒','seal':'15 秒','tread':'15 秒','ground':'12 秒'},
            'ko':{'jumpjack':'길게 앞으로 뛰어','rally':'10초','oil':'5.4초','seal':'15초','tread':'15초','ground':'12초'},
        }
        rework_extra={
            'en':{'rally':'Nitro stacks','tread':'barely slides on ice','ground':'restarts the truck at once','seal':'every set of road spikes'},
            'ja':{'rally':'掛け合わさり','tread':'氷の上でもほとんど滑りません','ground':'すぐに走り出せます','seal':'何度踏んでも'},
            'zh':{'rally':'效果相乘','tread':'冰面上也几乎不打滑','ground':'立刻重新起步','seal':'抵挡所有路钉'},
            'ko':{'rally':'두 효과가 곱해져','tread':'얼음에서도 거의 미끄러지지','ground':'바로 다시 달립니다','seal':'몇 번 밟아도'},
        }
        rack_labels={'en':['Attack','Defense / support'],'ja':['攻撃','防御・支援'],
                     'zh':['攻击','防御与辅助'],'ko':['공격','수비·지원']}
        rack_ranges=dict.fromkeys(('en','ja','zh','ko'),('Q W E R','A S D F'))
        trap_single_tap={'en':'Tap once','ja':'1回押すと','zh':'点一次','ko':'한 번 누르면'}
        trap_terms={'en':('oil','spikes','once'),'ja':('オイル','スパイク','1回'),
                    'zh':('油','路钉','点一下'),'ko':('기름','스파이크','한 번')}
        shields={'en':('Defense shield','missile','water'),'ja':('防御シールド','ミサイル','放水'),
                 'zh':('防护盾','导弹','水炮'),'ko':('방어 실드','미사일','물대포')}
        touch_tags={'en':['Attack','Defend','Brake','N₂O boost','Brake','N₂O boost'],'ja':['攻撃','防御','ブレーキ','N₂O 加速','ブレーキ','N₂O 加速'],
                    'zh':['攻击','防御','刹车','N₂O 加速','刹车','N₂O 加速'],'ko':['공격','수비','브레이크','N₂O 가속','브레이크','N₂O 가속']}
        camera_labels={'en':['Wide','Follow','Close'],'ja':['全景','追尾','接写'],
                       'zh':['全景','跟车','近景'],'ko':['전체','추적','근접']}
        for lang,label,heading in [('en','Booster','Controls'),('ja','ブースター','操作方法'),
                                   ('zh','加速器','操作方法'),('ko','부스터','조작법')]:
            page.evaluate('key=>localStorage.removeItem(key)',guide_key)
            w,h=(320,640) if lang in ('ja','ko') else (640,320)
            page.set_viewport_size({'width':w,'height':h})
            page.goto(origin+'/games/offroad/?lang='+lang,wait_until='domcontentloaded')
            page.wait_for_function('!!window.__offroad')
            assert page.locator('#chooseSolo').is_visible() and page.locator('#chooseMulti').is_visible()
            assert page.locator('#raceViews button').evaluate_all(
                'buttons=>buttons.map(b=>b.textContent.trim())'
            )==[f'{i} {name}' for i,name in enumerate(camera_labels[lang],1)]
            assert not page.locator('#driveGuide').is_visible()
            multiplayer_entry=lang=='en'
            page.click('#chooseMulti' if multiplayer_entry else '#chooseSolo')
            instructions=page.locator('#driveGuide:modal')
            assert instructions.locator('h2').inner_text()==heading
            assert not page.locator('#btnMpCreate' if multiplayer_entry else '#btnSoloStart').is_visible()
            for key in ('steerGuide','pedalControls','viewControls','rackGuide','aimControls','supportControls','trapControls'):
                message=instructions.locator('[data-rtext="'+key+'"]')
                assert message.inner_text().strip() not in ('',key)
            # On screen the lesson is a picture: the sentences stay for screen readers only.
            words=instructions.locator('.guide-text').bounding_box()
            assert words['width']<=1 and words['height']<=1,words
            assert instructions.evaluate("d=>d.classList.contains('touch')&&!d.querySelector('.cap')")
            # The first picture is about driving alone. The item rows come with the first race that has items.
            assert instructions.locator('.guide-tag').all_inner_texts()==touch_tags[lang][2:],instructions.locator('.guide-tag').all_inner_texts()
            assert not instructions.locator('[data-act="atk"],[data-act="def"]').count()
            assert instructions.evaluate("""d=>[...d.querySelectorAll('.guide-tag,.touch-rack i,.touch-grip>span,svg.turn,svg.hand,#guideDone,h2')].every(e=>{
                const r=e.getBoundingClientRect();return r.width>10&&r.height>10&&r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight})"""),lang
            # A finger on a half, a pedal or an item row plays that control.
            across=lambda x,y:(w*(1-y),h*x) if h>w else (w*x,h*y)
            for spot,act in ((across(.3,.62),'l'),(across(.7,.62),'r')):
                page.touchscreen.tap(*spot)
                assert instructions.locator('.press').first.get_attribute('data-act')==act,(lang,act)
            for act in ('brk','n2o'):
                instructions.locator('[data-act="'+act+'"]').first.tap()
                assert instructions.locator('.press').evaluate_all('v=>[...new Set(v.map(e=>e.dataset.act))]')==[act]
            page.keyboard.press('Escape')
            page.touchscreen.tap(1,1)
            assert instructions.is_visible() and page.evaluate('key=>localStorage.getItem(key)',guide_key) is None
            page.click('#guideDone')
            if multiplayer_entry:
                page.locator('#btnMpCreate').wait_for()
                page.click('#chooseMode')
                page.click('#chooseSolo')
            page.locator('#btnSoloStart').wait_for()
            assert page.evaluate('key=>localStorage.getItem(key)',guide_key)=='1'
            # With items chosen, the same button shows the item rows as well.
            page.select_option('#soloRule','items')
            page.locator('#openDriveGuide').tap()
            instructions.wait_for()
            assert instructions.locator('.guide-tag').all_inner_texts()==touch_tags[lang]
            assert instructions.evaluate("""d=>[...d.querySelectorAll('.guide-tag,.touch-rack i,.touch-grip>span,svg.turn,svg.hand,footer button,h2')].every(e=>{
                const r=e.getBoundingClientRect();return r.width>10&&r.height>10&&r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight})"""),lang
            for act in ('atk','def'):
                instructions.locator('[data-act="'+act+'"]').first.tap()
                assert instructions.locator('.press').evaluate_all('v=>[...new Set(v.map(e=>e.dataset.act))]')==[act]
            assert 'noAttackTarget' not in instructions.inner_text()
            trap_tip=instructions.locator('[data-rtext="trapControls"]')
            assert all(term in trap_tip.inner_text() for term in trap_terms[lang])
            box=instructions.bounding_box()
            assert box['x']>=-1 and box['y']>=-1 and box['x']+box['width']<=w+1 and box['y']+box['height']<=h+1,box
            instructions.locator('#guideReference').tap()
            catalog=page.locator('#itemGuide:modal')
            catalog.locator('[data-guide-group="defense"]').tap()
            shield_name,missile_name,water_name=shields[lang]
            defense_kinds=catalog.locator('[data-guide-item]').evaluate_all('cards=>cards.map(c=>c.dataset.guideItem)')
            assert sorted(defense_kinds)==['baffle','ground','seal','tread'],defense_kinds
            shield_card=catalog.locator('[data-guide-item="baffle"]')
            assert shield_card.locator('h3').inner_text()==shield_name
            for text in (shield_card.locator('p').inner_text(), instructions.locator('[data-rtext="supportControls"]').inner_text()):
                assert all(term in text.lower() for term in ('5',missile_name,water_name)),(lang,text)
            assert shield_name.lower() in instructions.locator('[data-rtext="supportControls"]').inner_text().lower()
            badge=shield_card.locator('svg').evaluate('svg=>svg.outerHTML')
            catalog.locator('#itemGuideDone').tap()
            tip_box=instructions.locator('.touch-rack [data-act="def"] i svg').first.bounding_box()
            assert tip_box and min(tip_box['width'],tip_box['height'])>=24,tip_box
            assert instructions.locator('.touch-rack [data-act="def"] svg').evaluate_all('icons=>icons.map(i=>i.outerHTML)').count(badge)==1
            assert instructions.is_visible()
            assert page.locator('.touch-rack>div').evaluate_all(
                "rows=>rows.map(row=>Array.from(row.querySelectorAll('b'),b=>b.textContent).join(''))"
            )==['1234','5678']
            assert page.locator('#itemRack .rack-row').evaluate_all(
                "rows=>rows.map(row=>row.getAttribute('aria-label'))"
            )==rack_labels[lang]
            assert not page.locator('#itemRack .rack-row-label').count()
            assert page.locator('.ni-lbl').all_text_contents()==[label,label]
            assert not page.locator('#btnAutoGas,#btnGas').count()
            page.click('#guideDone')
            page.select_option('#soloRule','clean')
            # The garage: every truck explains a collision, and closing it returns to the button that opened it.
            page.click('#btnGarage')
            assert page.locator('#mpVehMeta .veh-contact strong').inner_text()==contact_labels[lang]
            note=page.locator('#mpVehMeta .veh-contact span').inner_text()
            assert len(note)>12 and not note.endswith('Contact')
            page.click('#btnMpCfgDone')
            assert page.evaluate("document.activeElement.id")=='btnGarage' and not page.locator('#mpCfgOv').is_visible()
            page.click('#openItemGuide')
            guide=page.locator('#itemGuide:modal')
            missile,emp,second,team,per_lap,limit,star=gold_guide[lang]
            assert per_lap in guide.locator('#itemGuideHint').inner_text()
            assert rack_ranges[lang][1] in guide.locator('#itemGuideHint').inner_text()
            guide.locator('[data-guide-group="attack"]').click()
            assert rack_ranges[lang][0] in guide.locator('#itemGuideHint').inner_text()
            for kind in ('spike','oil'):
                assert trap_single_tap[lang] in guide.locator(f'[data-guide-item="{kind}"] p').inner_text()
            for usual,gold,name in [('flip','goldFlip',missile),('stun','goldStun',emp)]:
                card=guide.locator(f'[data-guide-item="{gold}"]')
                assert card.locator('h3').inner_text()==name
                description=card.locator('p').inner_text()
                assert second in description and team in description
                original=guide.locator(f'[data-guide-item="{usual}"] svg image')
                assert card.locator('svg image').get_attribute('href')==original.get_attribute('href')
            # Reworked items: the help card shows the new rule with the real duration, no unreplaced placeholder.
            texts={}
            for group in ('support','defense','attack'):
                guide.locator(f'[data-guide-group="{group}"]').click()
                texts.update(guide.locator('[data-guide-item]:visible').evaluate_all(
                    "cards=>Object.fromEntries(cards.map(c=>[c.dataset.guideItem,c.querySelector('p').textContent]))"))
            for kind,needle in rework_text[lang].items():
                assert kind in texts,(lang,kind,sorted(texts))
                assert needle in texts[kind] and '{' not in texts[kind],(lang,kind,needle,texts[kind])
            for kind,needle in rework_extra[lang].items():
                assert needle in texts[kind],(lang,kind,needle,texts[kind])
            chance,cap=page.evaluate('[Math.round(driveTest.GOLD_UPGRADE_CHANCE*1000)/10,driveTest.MAX_PUBLIC_GOLD]')
            hint=guide.locator('#itemGuideHint').inner_text()
            assert all(part in hint for part in (f'{chance:g}%',limit.format(cap),star))
            page.keyboard.press('Escape')
        second_tab=ctx.new_page()
        second_tab.goto(origin+'/games/offroad/?lang=ko',wait_until='domcontentloaded')
        second_tab.click('#chooseMulti')
        second_tab.locator('#btnMpCreate').wait_for()
        assert not second_tab.locator('#driveGuide').is_visible()
        second_tab.close()
        page.set_viewport_size({'width':844,'height':390})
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
        assert len(items)==16 and {'airlift','magnet','jumpjack','medkit','goldFlip','goldStun'}<=items,items
        page.keyboard.press('Escape')
        assert not guide.count() and page.locator('#openItemGuide').evaluate('e=>e===document.activeElement')
        page.reload(wait_until='domcontentloaded');page.click('#chooseSolo')
        assert not page.locator('#driveGuide').is_visible()
        page.evaluate("localStorage.setItem('offroad.itemControls.v1','1')")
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
            ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';
            ctx.fillStyle='#000';ctx.fillRect(0,0,140,112);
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
            let changed=0,moved=0;
            for(let i=0;i<plain.length;i+=4){
              const distance=Math.abs(plain[i]-marked[i])+Math.abs(plain[i+1]-marked[i+1])+Math.abs(plain[i+2]-marked[i+2]);
              if(distance>45)changed++;
              if(Math.abs(marked[i]-later[i])+Math.abs(marked[i+1]-later[i+1])+Math.abs(marked[i+2]-later[i+2])>12)moved++;
            }
            if(changed<30)throw Error('Catch-up marker not visible at overview scale: '+changed);
            if(moved>2)throw Error('Reduced-motion marker moved: '+moved+' pixels');
            return changed;
          }finally{CAM.scale=scale;G.cars=cars;}
        }"""),flush=True)
        fixture="""()=>{const {G:g}=__offroad,me=g.cars[g.mySlot];
          Object.assign(me,{bag:['medkit','flip','baffle','spin','tread','oil','spike','rally'],
            useAt:0,repair:0,hit:{},shield:{}});
          driveTest.syncBag();
        }"""
        page.evaluate(fixture)
        rack=page.locator('#itemRack button')
        assert rack.evaluate_all("buttons=>buttons.map(b=>b.dataset.item)") == [
            'flip','spin','oil','spike','medkit','baffle','tread','rally']
        assert rack.evaluate_all("buttons=>buttons.map(b=>b.getAttribute('aria-keyshortcuts'))")==list('QWERASDF')
        assert rack.locator('.rack-item-name:visible').count()==8
        for w,h in [(640,320),(390,844),(1280,720)]:
            page.set_viewport_size({'width':w,'height':h})
            page.wait_for_function("""()=>Array.from(document.querySelectorAll('#itemRack .rack-row-buttons')).every(row=>{
              const landscape=innerWidth>=innerHeight,buttons=Array.from(row.children,b=>b.getBoundingClientRect());
              return buttons.length===4&&(landscape?buttons[0].left:buttons[0].top)<=20&&
                buttons.every(r=>r.width>=44&&r.height>=44&&r.left>=0&&r.top>=0&&
                r.right<=innerWidth&&r.bottom<=innerHeight&&
                (landscape?r.y===buttons[0].y:r.x===buttons[0].x)&&
                document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('button')?.parentElement===row);
            })""",timeout=5000)
        # A race toast keeps clear of the rack, which ends one slot farther right than it did with three, and is
        # centred on the screen wherever the screen is wide enough for that.
        for w,h,centred in [(568,320,False),(640,360,False),(667,375,False),(360,640,False),(844,390,True),(932,430,True),(390,844,True),(1280,720,True)]:
            page.set_viewport_size({'width':w,'height':h})
            page.wait_for_timeout(120)
            for text in ['Defense and support row full · use an item from the bottom row','OK']:
                seen=page.evaluate("""text=>{const toast=document.getElementById('toast'),held=[toast.textContent,toast.className];
                  toast.textContent=text;toast.classList.add('on');
                  try{
                    const a=toast.getBoundingClientRect(),r=document.getElementById('itemRack').getBoundingClientRect();
                    // A portrait phone shows the race turned a quarter: the race's left-to-right runs down the screen.
                    const wide=innerWidth>=innerHeight,span=wide?innerWidth:innerHeight;
                    const start=wide?a.left:a.top,end=wide?a.right:a.bottom,rackEnd=wide?r.right:r.bottom;
                    return {racing:!document.getElementById('hud').classList.contains('off'),gap:start-rackEnd,
                      off:Math.abs((start+end)/2-span/2),room:span-end,
                      inside:a.left>=0&&a.top>=0&&a.right<=innerWidth&&a.bottom<=innerHeight,lines:Math.round(a.height/(wide?1:1))};
                  }finally{toast.textContent=held[0];toast.className=held[1];}
                }""",text)
                assert seen['racing'] and seen['inside'] and seen['gap']>=6 and seen['room']>=58, ('race toast covers the rack or leaves the screen',w,h,text,seen)
                assert not centred or seen['off']<=1, ('race toast is off centre on a wide screen',w,h,text,seen)
        page.set_viewport_size({'width':844,'height':390})
        page.wait_for_function('__offroad.CAM.ready')
        assert page.evaluate("""()=>{const t=driveTest,{G:g,CAM}=__offroad,me=g.cars[g.mySlot];
          const button=document.querySelector('#itemRack [data-slot="0"]'),label=button.getAttribute('aria-label');
          const canvas=document.getElementById('cv').getBoundingClientRect(),r=button.getBoundingClientRect();
          const original=[CAM.cx,CAM.cy],[bx,by]=t.gearPoint(me,15);
          try{
            const x=r.left+r.width/2,y=r.top+r.height/2;
            CAM.cx=bx-(x-canvas.left-CAM.ox)/CAM.scale;
            CAM.cy=by-(y-canvas.top-CAM.oy)/CAM.scale;
            t.syncBag();
            const overlap=button.classList.contains('over-driver')&&Number(getComputedStyle(button).opacity)<1;
            const accessible=document.elementFromPoint(x,y)?.closest('button')===button&&
              !button.disabled&&button.getAttribute('aria-label')===label&&button.getAttribute('aria-keyshortcuts')==='Q';
            CAM.cx=bx-(canvas.width-60-CAM.ox)/CAM.scale;
            t.syncBag();
            return overlap&&accessible&&!document.querySelector('#itemRack .over-driver');
          }finally{[CAM.cx,CAM.cy]=original;t.syncBag();}
        }""")
        assert page.evaluate("""()=>{const t=driveTest,{G:g}=__offroad,me=g.cars[g.mySlot],slots=[];
          const buttons=Array.from(document.querySelectorAll('#itemRack button'));
          for(const button of buttons)button.animate=()=>slots.push(Number(button.dataset.slot));
          try{t.presentCratePickup({slot:me.slot,kind:'tread',rack:4,x:me.x,y:me.y,sp:me.spIdx});}
          finally{for(const button of buttons)delete button.animate;}
          return slots;
        }""")==[6]
        # One tap fires at once: there is no pending state, aim mode or pressed state on any rack button.
        fire_water="""()=>{const {G:g}=__offroad,me=g.cars[g.mySlot],before=me.bag.join();
          window.dispatchEvent(new KeyboardEvent('keydown',{key:'w',code:'KeyW'}));
          const button=document.querySelector('#itemRack [data-slot="1"]'),style=getComputedStyle(button);
          return {before,after:me.bag.join(),aimed:!!document.querySelector('#itemRack .aim,#itemRack .quick-pending'),
                  pressed:Array.from(document.querySelectorAll('#itemRack button')).some(b=>b.hasAttribute('aria-pressed')),
                  animation:style.animationName,spent:me.useAt>driveTest.raceClock()-1};
        }"""
        for motion in ('reduce','no-preference'):
            page.emulate_media(reduced_motion=motion)
            page.evaluate(fixture)
            fired=page.evaluate(fire_water)
            assert fired['before']=='medkit,flip,baffle,spin,tread,oil,spike,rally' and 'spin' not in fired['after'].split(','),fired
            assert not fired['aimed'] and not fired['pressed'] and fired['animation']=='none',fired
            page.keyboard.press('Escape')
            assert not page.locator('#itemRack .aim,#itemRack .quick-pending').count()
            assert not page.locator('#itemRack button[aria-pressed]').count()
        page.emulate_media(reduced_motion='reduce')
        # Pressing a missile slot spends it immediately too (a rival is always ahead or behind in this solo race).
        page.evaluate(fixture)
        page.evaluate("()=>{const c=__offroad.G.cars[__offroad.G.mySlot];c.useAt=0;}")
        page.wait_for_function("document.querySelector('#itemRack [data-slot=\"0\"]:not([disabled])')")
        # The second press comes from inside the page, so a busy computer cannot push it past the cooldown unnoticed.
        page.evaluate("""()=>{window.secondPress=null;addEventListener('keydown',()=>setTimeout(()=>{
          const me=__offroad.G.cars[__offroad.G.mySlot],before=me.bag.join(),left=me.useAt-driveTest.raceClock();
          dispatchEvent(new KeyboardEvent('keydown',{key:'w',code:'KeyW'}));
          window.secondPress={before,after:me.bag.join(),left};
        },60),{once:true});}""")
        page.keyboard.press('KeyQ')
        page.wait_for_function('!!window.secondPress')
        second=page.evaluate('secondPress');bag=second['before']
        notice=page.evaluate("document.body.innerText.includes('맞힐 수 있는 상대가 없')")
        assert 'flip' not in bag.split(',') or notice,(bag,notice)
        assert not page.locator('#itemRack .aim,#itemRack .quick-pending,#itemRack button[aria-pressed]').count()
        # A habitual second press inside the 450 ms cooldown spends nothing.
        if 'flip' not in bag.split(','):
            assert 0<second['left']<=450 and second['after']==bag,second
        page.evaluate(fixture)
        page.evaluate("""()=>{const now=driveTest.raceClock(),{G:g}=__offroad;
          g.cars[g.mySlot].hit={oil:now+3600,oilAt:now};driveTest.syncBag();
        }""")
        ready=page.locator('#itemRack .counter-ready')
        assert ready.count()==1 and ready.get_attribute('data-item')=='tread'
        assert '지금 대응 가능' in ready.get_attribute('aria-label')
        page.keyboard.press('KeyD')
        assert page.evaluate("""()=>{const me=__offroad.G.cars[0];
          return !me.hit.oil&&me.bag.join()==='medkit,flip,baffle,spin,oil,spike,rally';
        }""")
        # The used kit leaves the last support slot empty: the rally boost moves up into its place.
        assert not ready.count() and rack.nth(7).is_disabled() and rack.nth(7).get_attribute('data-item')==''
        assert rack.nth(6).get_attribute('data-item')=='rally'
        assert rack.evaluate_all("buttons=>buttons.slice(0,4).map(b=>b.dataset.item)")==['flip','spin','oil','spike']
        page.evaluate("()=>{const me=__offroad.G.cars[0];me.bag=[];me.useAt=0;driveTest.syncBag();}")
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
          // From a standstill against either Switchback rail, the driver can turn across it.
          for(const side of [-1,1]){
            const c=makeCar(0,{isMe:true}),heading=point.ang+side*1.1;
            Object.assign(c,{x:point.x+point.nx*side*road.hw,y:point.y+point.ny*side*road.hw,spIdx:9,ang:heading,
              inGas:true,inR:side>0,inL:side<0,steerHold:0,lastSteer:0});
            c.spIdx=containTruck(c,road);
            for(let j=0;j<18;j++)stepCarPhysics(c,road,1/60,performance.now());
            if((c.ang-heading)*side<.3)throw Error('rail overrode steering input on side '+side);
          }
        }""")
        def center(locator):
            return locator.evaluate("el=>{const r=el.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}}")
        cdp=ctx.new_cdp_session(page)
        def touch(kind,*contacts):
            cdp.send('Input.dispatchTouchEvent',{'type':kind,'touchPoints':[dict(center(page.locator('#'+pos)) if isinstance(pos,str) else pos,id=n) for n,pos in contacts]})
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
            for mode in ('close','follow','follow','whole'):
                button=page.locator(f'#raceViews button[data-view="{mode}"]')
                zoom=(2,center(button))
                touch('touchStart',left,zoom);touch('touchEnd',zoom)
                page.wait_for_function('mode=>__offroad.CAM.mode===mode',arg=mode)
                assert page.locator('#raceViews [aria-pressed="true"]').get_attribute('data-view')==mode
                assert state()[:2]==[True,False]
            touch('touchCancel');assert state()[:2]==[False,False]
        page.set_viewport_size({'width':844,'height':390})
        page.locator('#raceOptions summary').tap()
        page.wait_for_selector('#raceOptions .lp-dock')
        sound=page.locator('#btnSnd')
        was=sound.get_attribute('aria-pressed');sound.tap()
        assert sound.get_attribute('aria-pressed')!=was
        assert state()[:2]==[False,False]
        page.touchscreen.tap(425,192)
        assert not page.locator('#raceOptions').evaluate('el=>el.open')
        for side,opposite,steering in [('L','R',{'x':620,'y':195}),('R','L',{'x':220,'y':195})]:
            p1=(1,'brake'+side); p2=(2,steering); p3=(3,'brake'+opposite)
            touch('touchStart',p1);touch('touchStart',p1,p2);page.wait_for_timeout(200)
            assert state()[:4]==[side=='R',side=='L',True,False]
            touch('touchStart',p1,p2,p3);touch('touchEnd',p1);page.wait_for_timeout(550)
            assert state()[2:4]==[True,False] and page.evaluate("getComputedStyle(document.getElementById('ctrl')).getPropertyValue('--brake-rest').trim()==='0'")
            touch('touchEnd',p3);assert state()[:4]==[side=='R',side=='L',False,True]
            touch('touchEnd')
        touch('touchStart',(1,'brakeL'));page.keyboard.down('ArrowDown');touch('touchEnd')
        assert state()[2:4]==[True,False]
        n=state()[-1];page.keyboard.press('Space');assert state()[-1]==n
        page.keyboard.up('ArrowDown');assert state()[2:4]==[False,True]
        # The letters belong to the items now: none of them steers, brakes or boosts.
        for letter in ('a','s','d','z','c','Shift'):
            page.keyboard.down(letter);assert state()[:4]==[False,False,False,True],letter
            page.keyboard.up(letter)
        assert state()[-1]==n
        page.keyboard.down('ArrowLeft')
        assert state()[:2]==[True,False]
        page.keyboard.down('ArrowRight');assert state()[:2]==[False,True]
        page.keyboard.up('ArrowRight');assert state()[:2]==[True,False]
        touch('touchStart',(1,{'x':620,'y':195}));assert state()[:2]==[False,True]
        touch('touchEnd');assert state()[:2]==[True,False]
        page.keyboard.up('ArrowLeft');assert state()[:2]==[False,False]
        touch('touchStart',(1,'brakeR'));touch('touchCancel');assert state()[2:4]==[False,True]
        page.keyboard.down('ArrowDown');page.evaluate("window.dispatchEvent(new Event('blur'))");page.keyboard.up('ArrowDown')
        page.evaluate("window.dispatchEvent(new Event('focus'))")
        resume=page.locator('#soloResume')
        assert resume.is_visible() and resume.inner_text().strip()=='RESUME' and not state()[2]
        n=state()[-1]
        page.keyboard.down('ArrowRight');page.keyboard.press('ArrowDown');page.touchscreen.tap(750,145)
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
            # AI attacks and repairs can temporarily prevent an otherwise valid button press.
            page.wait_for_function("""()=>{const c=__offroad.G.cars[0],now=driveTest.raceClock();
              return c.repair<=0&&!(c.hit?.stun>now||c.hit?.flip>now)&&c.nitroT<=.12&&!c.inBrk;}""")
            n=state()[-1];page.locator('#'+id).tap();assert state()[-1]==n-1,(id,n,state())
            page.wait_for_function('__offroad.G.cars[0].nitroT<=0.12')
        page.evaluate("""()=>{
          const {G:g}=__offroad,t=driveTest,[me,oldRival]=g.cars;
          const rival=t.makeCar(1,{vIdx:oldRival.vIdx});
          Object.assign(rival,{x:oldRival.x,y:oldRival.y,spIdx:oldRival.spIdx,ang:oldRival.ang,inBrk:true});
          g.cars=[me,rival];g.pickups=[];g.pickupTimer=60;
          t.resetRoundRules();
          me.hit={};me.bag=['medkit','flip'];me.useAt=0;t.syncBag();
        }""")
        hold=(1,{'x':240,'y':160})
        slot=(2,page.locator('[data-slot="0"]').evaluate("e=>{const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}}"))
        # A second finger on a weapon slot fires at once and leaves the first finger's steering hold alone.
        page.evaluate("""()=>{const {G:g}=__offroad,[me,rival]=g.cars,idx=(me.spIdx+12)%g.track.N,lane=g.track.sp[idx];
          Object.assign(rival,{x:lane.x,y:lane.y,spIdx:idx,ang:lane.ang,vx:0,vy:0});
          me.useAt=0;driveTest.syncBag();
        }""")
        cam_mode=page.evaluate("__offroad.CAM.mode")
        touch('touchStart',hold);assert state()[:2]==[True,False]
        touch('touchStart',hold,slot)
        page.wait_for_function("__offroad.G.cars[0].bag.join()==='medkit'")
        assert state()[:2]==[True,False]
        touch('touchEnd',slot)
        assert state()[:2]==[True,False]
        assert not page.locator('#itemRack .aim,#itemRack .quick-pending,#itemRack button[aria-pressed]').count()
        assert page.evaluate("__offroad.CAM.mode")==cam_mode
        touch('touchEnd');assert state()[:2]==[False,False]
        # Tapping the rival on the canvas only steers; it never fires a weapon.
        page.evaluate("""()=>{const me=__offroad.G.cars[0];me.bag=['medkit','flip'];me.useAt=0;driveTest.syncBag();}""")
        aim=page.evaluate("""()=>{
          const {G:g}=__offroad,t=driveTest,rival=g.cars[1];
          t.render(performance.now());
          const [x,y]=t.bakeToView(...t.gearPoint(rival,15));
          return {x,y};
        }""")
        touch('touchStart',(1,aim));touch('touchEnd')
        assert state()[:2]==[False,False]
        assert page.evaluate("__offroad.G.cars[0].bag.join()==='medkit,flip'")
        miss=(1,{'x':832,'y':199})
        touch('touchStart',miss);assert state()[:2]==[False,True]
        touch('touchEnd');assert state()[:2]==[False,False]
        assert page.evaluate("__offroad.G.cars[0].bag.join()==='medkit,flip'")
        if preview:
            preview.parent.mkdir(parents=True,exist_ok=True)
            page.evaluate("""()=>{const {G:g,proj}=__offroad,t=driveTest;
              t.resetRoundRules();g.parts=[];g.shake=0;g.viewMode='whole';t.render(performance.now());
              document.getElementById('callout').classList.remove('on');
              for(const [i,c] of g.cars.entries()){
                const [viewX,viewY]=i?[410,105]:[610,300];
                let closest=Infinity,index=0;
                g.track.sp.forEach((p,j)=>{
                  const [x,y]=t.bakeToView(...proj(p.x,p.y,g.track.surfaceH(p.x,p.y,j)));
                  const distance=Math.hypot(x-viewX,y-viewY);
                  if(distance<closest){closest=distance;index=j;}
                });
                const p=g.track.sp[index];
                Object.assign(c,{x:p.x,y:p.y,spIdx:index,ang:p.ang,vx:0,vy:0,wrongT:0});
              }
            }""")
            page.evaluate(fixture)
            page.evaluate("""()=>{const {G:g}=__offroad,now=driveTest.raceClock();
              g.cars[g.mySlot].hit={oil:now+3600,oilAt:now};driveTest.syncBag();
            }""")
            assert page.locator('#itemRack [data-item="tread"].counter-ready').is_visible()
            touch('touchStart',(1,'brakeL'));page.wait_for_timeout(480)
            page.screenshot(path=str(preview));touch('touchEnd')
        assert not errors,errors
        print('Passed four-language guide, eight-slot HUD, one-tap item use (no aim mode), pickup feedback, counter highlights, multitouch item use, race options, steering, pedals and boosters.')
        ctx.close();b.close()
finally:
    server.shutdown()
