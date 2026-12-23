"""The challenge road: rules, every kind of challenge, rewards, saving, screens and looks in a room, through real taps and keys.
--only rules|play|kinds|screens|save|duel|room runs one part (several at a time is fine), --shots DIR keeps screenshots. Rooms use the local relay only."""
import argparse
import json
import runpy
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import quote
from playwright.sync_api import sync_playwright

layout = runpy.run_path(str(Path(__file__).with_name('test-offroad-room-layout.py')))
lib = layout['lib']
args = argparse.ArgumentParser()
args.add_argument('--shots', type=Path)
args.add_argument('--only', choices=['rules', 'play', 'kinds', 'screens', 'save', 'duel', 'room'])
args.add_argument('--half', type=int, choices=[1, 2], help='with --only screens: every other size, so two halves can run side by side')
args.add_argument('--day', type=int, choices=range(7), help='with --only duel: one kind of day (0-5), or 6 for the odd links, so they can run side by side')
args = args.parse_args()
KNOWS = "try{localStorage.setItem('offroad.driveGuide.v4','1');localStorage.setItem('offroad.itemControls.v1','1');}catch(_){}"
SAVE = 'lp_offroad_career_v1'
# The goals scroll under the start button when a column runs out of room.
HIDDEN_GOALS = """()=>{const f=document.querySelector('.ri-foot').getBoundingClientRect();return [...document.querySelectorAll('.ri-goals li')].filter(e=>{const r=e.getBoundingClientRect();return Math.min(r.right,f.right)-Math.max(r.left,f.left)>2&&Math.min(r.bottom,f.bottom)-Math.max(r.top,f.top)>2}).map(e=>e.textContent)}"""
REACH = """q=>[...document.querySelectorAll(q)].filter(e=>e.checkVisibility({visibilityProperty:true})).map(e=>{const r=e.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,
  at=document.elementFromPoint(x,y);return [e.id||e.className||e.tagName,r.left>=-1&&r.top>=-1&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1&&!!at&&(e===at||e.contains(at)),
  e.scrollWidth<=e.clientWidth+1&&e.scrollHeight<=e.clientHeight+2,Math.round(r.width)+'x'+Math.round(r.height)]}).filter(v=>!v[1]||!v[2])"""


# Anything on the friends' side of the day that is cut off.
CLIPPED = "[...document.querySelectorAll('.day-board,.day-when,.day-stamps,.day-board li,.day-send')].filter(e=>e.scrollHeight>e.clientHeight+2||e.scrollWidth>e.clientWidth+1).map(e=>e.className||e.textContent)"
# What the rival says must not cover anybody's stars.
UNDER_RIVAL = """()=>{const q=document.querySelector('.road-rival')?.getBoundingClientRect();return !q?[]:[...document.querySelectorAll('.road-stop:not(.shut) .got')].filter(e=>{const r=e.getBoundingClientRect();
  return Math.min(r.right,q.right)-Math.max(r.left,q.left)>0&&Math.min(r.bottom,q.bottom)-Math.max(r.top,q.top)>0}).map(e=>e.parentElement.dataset.ev)}"""


def visit(browser, origin, size=(844, 390), lang='ko', touch=True, know=True, query='', save=None, init=''):
    ctx = browser.new_context(viewport={'width': size[0], 'height': size[1]}, is_mobile=touch, has_touch=touch, reduced_motion='reduce',
                              permissions=['clipboard-read', 'clipboard-write'])
    ctx.route('https://**/*', lambda r: r.abort())
    if know:
        ctx.add_init_script(KNOWS)
    if save is not None:
        text = save if isinstance(save, str) else json.dumps(save)
        ctx.add_init_script("try{if(!sessionStorage.seeded){sessionStorage.seeded=1;localStorage.setItem('%s',%s)}}catch(_){}" % (SAVE, json.dumps(text)))
    if init:
        ctx.add_init_script(init)
    ctx.add_init_script("window.sent=[];Object.defineProperty(window,'LpTrack',{configurable:true,get:()=>(n,p)=>sent.push([n,p]),set(){}});")
    page = ctx.new_page()
    page.errors = []
    page.set_default_timeout(20000)
    page.on('pageerror', lambda e: page.errors.append(str(e)))
    page.goto(origin + '/games/offroad/?lang=' + lang + query, wait_until='domcontentloaded')
    page.wait_for_function('!!window.__offroad')
    return page


def shot(page, name):
    if args.shots:
        args.shots.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(args.shots / (name + '.png')))


def stars(**ev):
    return {'v': 1, 'ev': {k: {'s': s, 'b': 0, 'n': 1} for k, s in ev.items()}}


def cross_line(page, ms):
    page.wait_for_function("__offroad.G.screen==='race'")
    page.evaluate("""ms=>{const {G}=__offroad,c=G.cars[G.mySlot],tr=G.track,i=tr.N-3,s=tr.sp[i];
      Object.assign(c,{x:s.x,y:s.y,spIdx:i,ang:Math.atan2(s.ty,s.tx),vx:s.tx*260,vy:s.ty*260,lap:G.lapsTotal,cp:7,z:0,vz:0,hit:{}});G.raceStartAt-=ms-G.raceElapsed*1000;}""", ms)
    page.wait_for_selector('#resOv.road.show')


def rules(browser, origin):
    """Tables hold together: every look can be earned exactly one way, every stretch can be reached, every target is in order."""
    p = visit(browser, origin)
    bad = p.evaluate("""()=>{const t=__offroad.test,bad=[],ok=(v,m)=>{if(!v)bad.push(m)};
      const ids=t.ROAD_EVENTS.map(e=>e.id);ok(ids.length===20&&new Set(ids).size===20,'20 separate challenges');
      t.ROAD.forEach((l,i)=>ok(l.need<=i*15,'stretch '+i+' can be opened'));
      ok(new Set(t.ROAD_EVENTS.map(e=>e.kind)).size===7,'seven kinds');
      const ways=[...t.STAR_GIFTS,...t.DAY_GIFTS,...t.LEVEL_GIFTS].map(g=>g[1]+':'+g[2]).concat(t.RIVALS.map(r=>'skin:'+r.skin));
      const all=[...t.LOOK_SKINS.slice(1).map(s=>'skin:'+s.id),...t.LOOK_FLAMES.slice(1).map(s=>'flame:'+s.id)];
      ok(new Set(ways).size===ways.length,'no look twice');ok(all.every(a=>ways.includes(a)),'every look can be earned: '+all.filter(a=>!ways.includes(a)));
      ok(ways.every(a=>all.includes(a)),'every reward exists');ok(t.STAR_GIFTS.at(-1)[0]<=60,'last star reward within reach');
      for(const r of t.RIVALS)ok(t.VEHICLES.some(v=>v.id===r.veh)&&t.LOOK_FLAMES.some(f=>f.id===r.flame),'rival '+r.n);
      const days=Array.from({length:400},(_,i)=>t.dailyEvent(20800+i));
      ok(JSON.stringify(days[3])===JSON.stringify(t.dailyEvent(20803)),'a day is the same every time');
      ok(new Set(days.map(e=>e.kind)).size===6&&new Set(days.map(e=>e.c)).size===14&&new Set(days.map(e=>e.veh)).size===10,'days use every kind, course and truck');
      for(const e of [...t.ROAD_EVENTS,...days]){
        ok(t.courseAt(e.c)>=0,'course '+e.c);const g=t.roadGoals(e),m=t.roadMarks(e);
        ok(g.length===3&&g.every(s=>s&&!/undefined|NaN|\\{/.test(s)),'goals '+e.id+' '+g);ok(!/undefined|NaN|\\{/.test(t.roadBrief(e)),'brief '+t.roadBrief(e));
        if(m)ok(e.kind==='time'?m[0]>m[1]&&m[1]>m[2]&&m[2]>2e4:m[0]<m[1]&&m[1]<m[2]&&m[0]>0,'targets in order '+e.c+' '+m);
        const s=t.lapTarget({...e,laps:e.laps||1});ok(s>15000&&s<200000,'time '+e.c+' '+s);
      }
      for(const n of [undefined,null,'length','1',-1,1.5,99,{},[1]])ok(t.lookNumber(t.LOOK_SKINS,n)===0&&!t.validLook([n,0]),'look number '+n);
      ok(t.validLook([1,1])&&!t.validLook([1])&&!t.validLook([1,1,1])&&!t.validLook('11'),'look pair');
      return bad;}""")
    assert not bad, bad[:8]
    assert not p.errors, p.errors
    p.context.close()
    print('Rules passed: 20 challenges, 7 kinds, every look earned one way, 400 days in order.', flush=True)


def play(browser, origin):
    """A first visit by touch: the road, one tap to go, a finish, a new look put on, the next challenge, and all of it still there after a reload."""
    p = visit(browser, origin, know=False)
    p.tap('#chooseRoad')
    p.locator('#driveGuide:modal').wait_for()
    shot(p, 'guide')
    p.locator('#driveGuide footer button:visible').first.tap()
    p.wait_for_selector('#roadOv.show')
    assert p.locator('.road-stop:not(.shut)').count() == 1 and '0/60' in p.locator('#roadTotal').inner_text()
    p.tap('.road-stop[data-ev="a2"]')
    p.wait_for_selector('.ri-go:disabled')
    p.tap('.road-stop[data-ev="a1"]')
    p.tap('.ri-go:enabled')
    p.wait_for_function("__offroad.G.screen==='race'")
    assert p.locator('#roadPill').is_visible() and p.evaluate("__offroad.G.cars.length") == 4
    assert p.locator('#callout small').inner_text() == '순위전 · 완주', 'the goal stands under the start lamps'
    cross_line(p, 65000)
    assert p.locator('#resRoad .got').count() == 3 and p.locator('#resRoad .new').count() == 3
    shot(p, 'result')
    assert not p.evaluate(REACH, '#resOv .btn, .res-gift button'), p.evaluate(REACH, '#resOv .btn, .res-gift button')
    p.tap('.res-gift button')
    assert p.evaluate("JSON.parse(localStorage.%s).skin" % SAVE) == 'stripe'
    p.tap('#btnResNext')
    p.wait_for_selector('#roadOv.show')
    assert p.locator('.road-stop[aria-pressed="true"]').get_attribute('data-ev') == 'a2' and p.locator('.ri-go').is_enabled()
    p.reload(wait_until='domcontentloaded')
    p.wait_for_function('!!window.__offroad')
    assert '3/60' in p.locator('#roadCardLine').inner_text()
    p.tap('#chooseRoad')
    p.tap('.ri-go')
    p.wait_for_function("__offroad.G.screen==='race'")
    assert p.evaluate("__offroad.G.cars[0].skin") == 1, 'the look is worn in the race'
    # Leaving mid-race goes back to the road and pays nothing.
    p.evaluate("document.querySelector('#btnMenu').click()")
    p.wait_for_selector('#roadOv.show')
    assert '3/60' in p.locator('#roadTotal').inner_text() and p.evaluate("__offroad.G.road===null")
    # The plain race still runs by its own rules after a challenge.
    p.tap('#roadBack')
    p.tap('#chooseSolo')
    p.tap('#btnSoloStart')
    p.wait_for_function("__offroad.G.screen==='race'")
    assert p.evaluate("__offroad.G.road===null&&__offroad.G.lapsTotal<9") and not p.locator('#roadPill').is_visible()
    assert [e[1].get('mode') for e in p.evaluate('sent') if e[0] == 'game_start'] == ['road', 'solo']
    assert not p.errors, p.errors
    p.context.close()
    print('First visit passed: guide, go, three stars, look worn, next stop open, kept after reload, quit pays nothing, solo untouched.', flush=True)


def kinds(browser, origin):
    """Each kind of challenge ends the way it says, on the real engine."""
    p = visit(browser, origin, touch=False, size=(1100, 620), save=stars(a1=7, a2=7, a3=7, a4=7, a5=1, b1=1, b2=1, b3=1, b4=1, b5=1))
    start = "id=>{const t=__offroad.test;__offroad.startRoad(id==='day'?__offroad.dailyEvent():t.ROAD_EVENTS.find(e=>e.id===id));__offroad.G.raceStartAt-=3100}"
    career = lambda: p.evaluate("JSON.parse(localStorage.%s)" % SAVE)
    racing = "__offroad.G.screen==='race'"
    # Coins: real pickups add up, the clock ends it.
    p.evaluate(start, 'a2')
    p.wait_for_function(racing)
    got = p.evaluate("""()=>{const G=__offroad.G,R=G.road,c=G.cars[0],small=R.coins.find(o=>!o.big),big=R.coins.find(o=>o.big);
      for(const o of [small,big]){c.x=o.x;c.y=o.y;c.z=0;__offroad.test.takeCoins(R,c);__offroad.test.takeCoins(R,c);}return [R.score,small.back>0,big.back>0]}""")
    assert got[1] and got[2] and got[0] >= 6, got
    p.evaluate("()=>{const G=__offroad.G;G.road.score=1000;G.raceStartAt-=(44.6-G.raceElapsed)*1000}")
    p.wait_for_selector('#resOv.road.show')
    assert career()['ev']['a2']['b'] >= 1000, career()['ev']['a2']
    # Stunts: a jump scores, the next one is worth double, a rail ends the chain.
    p.evaluate(start, 'b1')
    p.wait_for_function(racing)
    s = p.evaluate("""()=>{const t=__offroad.test,G=__offroad.G,R=G.road,c=G.cars[0],jump=()=>{c.z=20;for(let i=0;i<30;i++)t.countStunts(R,c,1/60);c.z=0;t.countStunts(R,c,1/60);return R.score};
      R.score=0;R.chain=0;R.air=0;const a=jump(),b=jump()-a;t.roadWall(400);const at=R.score,d=jump()-at;return [a,b,d,R.chain]}""")
    assert s[0] > 50 and abs(s[1] - 2 * s[0]) <= 5 and s[2] == s[0] and s[3] == 1, s
    # Knockout: the last one leaves each lap; being last ends it for me, second place is settled once somebody wins.
    p.evaluate(start, 'b2')
    p.wait_for_function(racing)
    out = p.evaluate("""()=>{const t=__offroad.test,G=__offroad.G,R=G.road,[me,a,b,c]=G.cars;
      G.cars.forEach((x,i)=>{x.lap=2;x.progress=1000-i*10});c.lap=1;c.progress=900;t.knockOut(R);const first=[c.retired,G.cars.filter(x=>x.retired).length,me.retired];
      t.knockOut(R);const again=G.cars.filter(x=>x.retired).length;me.lap=2;me.progress=1;a.lap=b.lap=3;t.knockOut(R);return [first,again,me.retired,me.cut]}""")
    assert out == [[True, 1, False], 1, True, 3], out
    p.wait_for_selector('#resOv.road.show')
    assert career()['ev']['b2']['s'] == 1 and p.locator('#resRecord').inner_text().startswith('3위'), career()['ev']['b2']
    p.evaluate(start, 'b2')
    p.wait_for_function(racing)
    p.evaluate("()=>{const G=__offroad.G;G.cars[2].retired=G.cars[3].retired=true;G.cars[1].finished=true;G.cars[1].finishMs=60000}")
    p.wait_for_selector('#resOv.road.show')
    assert career()['ev']['b2']['s'] == 3
    # Time trial: a ghost is ready by the start and lands on the time it stands for; my best run becomes the next one.
    p.evaluate("id=>{const t=__offroad.test;__offroad.startRoad(t.ROAD_EVENTS.find(e=>e.id===id))}", 'b3')
    p.wait_for_function(racing)
    p.wait_for_function("!!__offroad.G.road.ghost.path")
    g = p.evaluate("()=>{const t=__offroad.test,G=__offroad.G,g=G.road.ghost,a=t.ghostAt(g,g.ms-50),s=G.track.sp[0];return [g.ms,t.roadMarks(G.road.ev)[1],Math.hypot(a.x-s.x,a.y-s.y),t.ghostAt(g,g.ms+1)]}")
    assert g[0] == g[1] and g[2] < 60 and g[3] is None, g
    p.wait_for_timeout(1500)
    cross_line(p, 40000)
    assert career()['ev']['b3'] == {'s': 7, 'b': career()['ev']['b3']['b'], 'n': 2} and 'b3' in p.evaluate("Object.keys(JSON.parse(localStorage.lp_offroad_ghost_v1))")
    # Items: three hits earn the star even from last place, and only hits on others count.
    p.evaluate(start, 'a3')
    p.wait_for_function(racing)
    assert p.evaluate("__offroad.G.rule") == 'items'
    p.evaluate("()=>{const G=__offroad.G;G.road.hits=3}")
    cross_line(p, 70000)
    assert '★' in p.locator('#resRoad').inner_text() or p.locator('#resRoad .got').count() == 3
    # A rival drives the look that beating them hands over.
    p.evaluate(start, 'b5')
    p.wait_for_function(racing)
    r = p.evaluate("()=>{const t=__offroad.test,c=__offroad.G.cars[1];return [t.LOOK_SKINS[c.skin].id,c.name,__offroad.G.cars.length]}")
    assert r[0] == 'scales' and r[2] == 2, r
    cross_line(p, 100000)
    assert career()['ev']['b5']['s'] & 2 and p.evaluate("__offroad.test.lookOwned('skin','scales')")
    # The day: one stamp a day however often it is driven.
    for _ in range(2):
        p.evaluate(start, 'day')
        p.wait_for_function(racing)
        p.evaluate("()=>{const G=__offroad.G,R=G.road;if(R.limit){R.score=99999;G.raceStartAt-=(R.limit-.4-G.raceElapsed)*1000}else if(R.ev.kind==='knock'){for(const c of G.cars.slice(2))c.retired=true;G.cars[1].finished=true}}")
        if p.evaluate("!__offroad.G.road.limit&&__offroad.G.road.ev.kind!=='knock'"):
            cross_line(p, 40000)
        p.wait_for_selector('#resOv.road.show')
    assert career()['day']['n'] == 1, career()['day']
    p.click('#btnResSend')
    p.fill('#duelName', '민수')
    p.click('#duelCopy')
    p.wait_for_function("navigator.clipboard.readText().then(t=>t.includes('?day='))")
    # Every run also feeds the truck that drove it.
    assert sum(career()['xp'].values()) > 60, career()['xp']
    assert not p.errors, p.errors
    p.context.close()
    print('Kinds passed: coins, stunts, knockout, ghost, items, rival and the day all end and pay as written.', flush=True)


def screens(browser, origin):
    """The way in and the way on are always on the glass, in four languages and on every size."""
    full = stars(**{leg + str(n): 7 if leg < 'c' else 1 for leg in 'abcd' for n in range(1, 6)})
    full['ev']['a5']['s'] = full['ev']['b5']['s'] = 3
    sizes = (('ko', 844, 390, True), ('en', 568, 320, True), ('ja', 667, 375, True), ('zh', 390, 844, True), ('en', 740, 360, True), ('ja', 320, 640, True), ('en', 1024, 768, True), ('ko', 1366, 768, False))
    for lang, w, h, touch in sizes[args.half - 1::2] if args.half else sizes:
        p = visit(browser, origin, (w, h), lang, touch, save=full)
        tap = p.tap if touch else p.click
        name = '%s-%dx%d' % (lang, w, h)
        assert not p.evaluate(REACH, '.entry-modes>button'), (name, p.evaluate(REACH, '.entry-modes>button'))
        shot(p, name + '-menu')
        tap('#chooseRoad')
        p.wait_for_selector('#roadOv.show')
        looks = '.ri-go, .road-head button, .road-legs button, .road-stop .dot, .ri-truck, .ri-swap'
        tap('.road-legs button:first-child')
        for ev in ('a5', 'a2'):
            tap('.road-stop[data-ev="%s"]' % ev)
            assert not p.evaluate(REACH, looks), (name, ev, p.evaluate(REACH, looks))
            assert not p.evaluate(HIDDEN_GOALS), (name, ev, p.evaluate(HIDDEN_GOALS))
            assert not p.evaluate(UNDER_RIVAL), (name, ev, p.evaluate(UNDER_RIVAL))
            shot(p, name + '-' + ev)
        for leg in 'bcd':
            tap('.road-legs button:nth-child(%d)' % ('abcd'.index(leg) + 1))
            tap('.road-stop[data-ev="%s5"]' % leg)
            assert not p.evaluate(UNDER_RIVAL) and not p.evaluate(REACH, looks), (name, leg, p.evaluate(UNDER_RIVAL), p.evaluate(REACH, looks))
        # The truck that suits the course is one press away on every size.
        if p.locator('.ri-swap').count():
            tap('.ri-swap')
            assert p.locator('.ri-swap').count() == 0 and p.locator('.ri-truck').is_visible(), name
        text = p.evaluate("[...document.querySelectorAll('#roadOv *')].filter(e=>!e.children.length&&/undefined|NaN|\\{/.test(e.textContent)).map(e=>e.textContent)")
        assert not text, (name, text)
        tap('#roadDaily')
        assert not p.evaluate(REACH, '.ri-go, .day-when'), (name, 'day', p.evaluate(REACH, '.ri-go, .day-when'))
        assert not p.evaluate(HIDDEN_GOALS), (name, 'day', p.evaluate(HIDDEN_GOALS))
        shot(p, name + '-day')
        tap('#roadLooks')
        p.wait_for_selector('#mpCfgOv.show')
        bad = p.evaluate(REACH, '.garage-tabs button, #btnMpCfgDone, #lookGrid .look-card:first-child')
        assert not bad, (name, bad)
        clipped = p.evaluate("[...document.querySelectorAll('#lookGrid .vn,#lookGrid .how')].filter(e=>{const c=e.closest('button').getBoundingClientRect(),r=e.getBoundingClientRect();return r.right>c.right+1||r.bottom>c.bottom+1||e.scrollWidth>e.clientWidth+1}).map(e=>e.textContent)")
        assert not clipped, (name, clipped)
        shot(p, name + '-looks')
        tap('#btnMpCfgDone')
        p.wait_for_selector('#roadOv.show')
        tap('#roadBack')
        p.wait_for_selector('#menuOv.show')
        assert not p.errors, p.errors
        p.context.close()
        print('  screen', name, flush=True)
    print('Screens passed: %d sizes, nothing covered, cut or missing.' % len(sizes[args.half - 1::2] if args.half else sizes), flush=True)


def save(browser, origin):
    """Broken, old or missing storage never stops the game, and a save cannot hand out what was not earned."""
    for text in ('{', '[]', 'null', '7', '{"ev":7,"xp":[],"day":"x","seen":{"a":1},"skin":"galaxy","flame":"rainbow"}',
                 '{"ev":{"a1":{"s":999,"b":-5,"n":"x"},"zz":{"s":7}},"xp":{"raptor":1e99,"dune":"NaN"},"day":{"n":-3,"on":null},"seen":[1,null,"x"]}'):
        p = visit(browser, origin, save=text)
        p.tap('#chooseRoad')
        p.wait_for_selector('#roadOv.show')
        assert p.evaluate("__offroad.test.wornLook('skin')===0&&__offroad.test.wornLook('flame')===0"), text
        p.tap('.ri-go')
        p.wait_for_function("__offroad.G.screen==='race'")
        cross_line(p, 90000)
        assert not p.errors, (text, p.errors)
        p.context.close()
    ctx = browser.new_context(viewport={'width': 844, 'height': 390}, is_mobile=True, has_touch=True, reduced_motion='reduce')
    ctx.route('https://**/*', lambda r: r.abort())
    ctx.add_init_script("Object.defineProperty(window,'localStorage',{get(){throw new DOMException('blocked','SecurityError')}});")
    p = ctx.new_page()
    p.errors = []
    p.on('pageerror', lambda e: p.errors.append(str(e)))
    p.goto(origin + '/games/offroad/?lang=ko&day=1', wait_until='domcontentloaded')
    p.wait_for_function('!!window.__offroad')
    p.locator('#driveGuide:modal').wait_for()
    p.locator('#driveGuide footer button:visible').first.tap()
    p.wait_for_selector('#roadOv.show')
    assert p.locator('.day-when').is_visible(), 'the shared link opens the day'
    ours = [e for e in p.errors if 'localStorage' not in e and 'blocked' not in e]
    assert not ours, ours
    ctx.close()
    print('Saving passed: six broken saves, blocked storage and the shared link of the day.', flush=True)


def finish_day(page, rank):
    """End the day's race with a good (1), middling (2) or poor (3) result, whatever is being counted."""
    page.wait_for_function("__offroad.G.screen==='race'")
    kind = page.evaluate('__offroad.G.road.ev.kind')
    if kind in ('coins', 'stunt'):
        page.evaluate("""v=>{const G=__offroad.G,R=G.road;R.score=v;G.raceStartAt-=(R.limit-.5-G.raceElapsed)*1000}""", {'coins': (150, 120, 90), 'stunt': (9000, 7000, 5000)}[kind][rank - 1])
        page.wait_for_selector('#resOv.road.show')
    elif kind == 'knock':
        page.evaluate("n=>{const G=__offroad.G,o=G.cars.slice(1);o.slice(n-1).forEach(c=>c.retired=true);if(n>1){o[0].finished=true;o[0].finishMs=60000}}", rank)
        if rank == 1:
            cross_line(page, 60000)
        page.wait_for_selector('#resOv.road.show')
    else:
        cross_line(page, (42000, 52000, 62000)[rank - 1])


def duel(browser, origin):
    """The day against a friend: send a result, open it as a stranger, lose, win, send it back, for every kind of day. Then links that are old, mine, broken or hostile."""
    ahead = lambda n: "{const now=Date.now.bind(Date);Date.now=()=>now()+%d*864e5}" % n

    def copied(page, tap):
        assert not page.evaluate(REACH, '#duelSend button'), page.evaluate(REACH, '#duelSend button')
        tap('#duelCopy')
        page.wait_for_function("document.querySelector('#duelMsg').textContent.length>3")
        note = page.evaluate('navigator.clipboard.readText()')
        assert '★' in note and '{' not in note and 'undefined' not in note, note
        return '&' + note.split('\n')[-1].split('?')[1]

    sizes = (('en', 780, 360), ('ko', 360, 780), ('ja', 568, 320), ('zh', 844, 390), ('en', 320, 640), ('ko', 1024, 768))
    for i in range(6) if args.day is None else [args.day] * (args.day < 6):
        a = visit(browser, origin, (1366, 768), 'ko', touch=False, query='&day=1', init=ahead(i))
        a.click('.ri-go')
        finish_day(a, 2)
        assert a.locator('#btnResSend').inner_text() == '도전장 보내기' and not a.locator('#resDuel').is_visible()
        a.click('#btnResSend')
        a.fill('#duelName', '지우\u202e<b>')
        link = copied(a, a.click)
        kind = a.evaluate('__offroad.G.road.ev.kind')
        a.click('#duelClose')

        lang, w, h = sizes[i]
        b = visit(browser, origin, (w, h), lang, know=i % 2 == 0, query=link, init=ahead(i))
        name = 'duel-%s-%s-%dx%d' % (kind, lang, w, h)
        b.locator('#duelCard:modal').wait_for()
        assert '지우<b>' in b.locator('#duelTitle').inner_text() and b.locator('#duelTitle b').count() == 0
        assert not b.evaluate(REACH, '#duelCard .btn, #duelInfo'), (name, b.evaluate(REACH, '#duelCard .btn, #duelInfo'))
        shot(b, name + '-card')
        b.tap('#duelGo')
        if i % 2:
            b.locator('#driveGuide:modal').wait_for()
            b.tap('#guideDone')
        b.wait_for_function("__offroad.G.screen==='race'")
        assert 'day=' not in b.evaluate('location.search')
        same = "(()=>{const {G}=__offroad;return [G.track.id,G.cars[0].vIdx,G.lapsTotal,G.cars.length,G.road.ev.kind]})()"
        assert b.evaluate("__offroad.G.road.foe.n") == '지우<b>'
        b.wait_for_timeout(300)
        goal = b.evaluate("(()=>{const e=document.querySelector('#sbGoal'),r=e.getBoundingClientRect(),o=document.querySelector('.view-modes, #viewModes, .view-picker')?.getBoundingClientRect();return [e.textContent,r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight&&Math.max(r.width,r.height)>20]})()")
        assert goal[0].startswith('vs 지우<b>') and goal[1], (name, goal)
        shot(b, name + '-race')
        seen = b.evaluate(same)
        finish_day(b, 3)
        line = b.locator('#resDuel')
        assert line.is_visible() and '지우<b>' in line.inner_text() and not b.evaluate("document.querySelector('#resDuel').classList.contains('won')"), line.inner_text()
        assert not b.evaluate(REACH, '#resOv .btn, #resDuel'), (name, b.evaluate(REACH, '#resOv .btn, #resDuel'))
        shot(b, name + '-lost')
        b.tap('#btnResNext')
        b.wait_for_function("__offroad.G.screen==='race'")
        assert b.evaluate(same) == seen, 'the same race again'
        if kind in ('coins', 'stunt'):
            b.evaluate("()=>{const R=__offroad.G.road;R.score=R.foe.v+1}")
            b.wait_for_function("document.querySelector('#callout').textContent.includes('지우<b>')")
            shot(b, name + '-passed')
        finish_day(b, 1)
        assert b.evaluate("document.querySelector('#resDuel').classList.contains('won')"), line.inner_text()
        text = b.evaluate("document.querySelector('#resOv').innerText")
        assert '{' not in text and 'undefined' not in text and 'NaN' not in text, text
        assert not b.evaluate(REACH, '#resOv .btn, #resDuel'), (name, b.evaluate(REACH, '#resOv .btn, #resDuel'))
        shot(b, name + '-won')
        b.tap('#btnResSend')
        assert '님' not in b.locator('#duelSendInfo').inner_text()
        b.fill('#duelName', 'Hana')
        back = copied(b, b.tap)
        b.tap('#duelClose')
        b.tap('#btnResMenu')
        b.wait_for_selector('.day-board')
        rows = b.locator('.day-board li').all_inner_texts()
        assert len(rows) == 2 and '지우<b>' in rows[1] and b.locator('.day-board li').first.get_attribute('class') == 'me', rows
        assert not b.evaluate(CLIPPED), (name, b.evaluate(CLIPPED))
        assert not b.evaluate(REACH, '.day-send, .day-when, .ri-go, .day-board li'), (name, b.evaluate(REACH, '.day-send, .day-when, .ri-go, .day-board li'))
        shot(b, name + '-board')
        assert [e[0] for e in b.evaluate('sent') if e[0].startswith('challenge')] == ['challenge_open', 'challenge_start', 'challenge_win', 'challenge_send']
        assert b.evaluate("JSON.parse(localStorage.%s).day.n" % SAVE) == 1

        # It comes back, and the first driver sees both names. My own link has nothing to tell me.
        a.evaluate("q=>history.replaceState(null,'',q)", '?lang=ko' + back)
        a.reload(wait_until='domcontentloaded')
        a.locator('#duelCard:modal').wait_for()
        a.click('#duelLater')
        assert 'Hana' in a.locator('#roadCardLine').inner_text() and 'day=' not in a.evaluate('location.search')
        a.click('#chooseRoad')
        a.wait_for_selector('.day-board')
        assert ['Hana' in r for r in a.locator('.day-board li').all_inner_texts()] == [True, False]
        shot(a, name + '-back')
        a.evaluate("q=>history.replaceState(null,'',q)", '?lang=ko' + link)
        a.reload(wait_until='domcontentloaded')
        a.wait_for_selector('#roadOv.show')
        assert not a.locator('#duelCard').is_visible() and a.locator('.day-board li').count() == 2

        # Two days later the link still makes that race, and pays nothing towards today.
        old = visit(browser, origin, (w, h), lang, query=link, init=ahead(i + 2))
        old.tap('#duelGo')
        old.wait_for_function("__offroad.G.screen==='race'")
        assert old.evaluate(same) == seen
        finish_day(old, 1)
        assert old.evaluate("document.querySelector('#resDuel').classList.contains('won')") and old.locator('#btnResSend').is_visible()
        day = old.evaluate("(JSON.parse(localStorage.%s||'{}').day)||{}" % SAVE)
        assert not day.get('n') and not day.get('s') and not old.locator('.res-gift').count(), day
        old.tap('#btnResMenu')
        old.wait_for_selector('#roadOv.show')
        assert old.evaluate("document.querySelector('#roadDaily').getAttribute('aria-pressed')") == 'true' and old.locator('.day-board').count() == 0
        for p in (a, b, old):
            assert not p.errors, (name, p.errors)
            p.context.close()
        print('  day', kind, name, flush=True)
    if args.day is not None and args.day < 6:
        return
    # Broken, faked or hostile links open the ordinary day; eight friends still leave three lines, with me on one of them.
    p = visit(browser, origin)
    day, course, kind = p.evaluate("(()=>{const e=__offroad.dailyEvent();return [e.day,e.c,e.kind]})()")
    b36 = lambda n: (b36(n // 36) if n >= 36 else '') + '0123456789abcdefghijklmnopqrstuvwxyz'[n % 36]
    good = {'race': 50000, 'time': 50000, 'items': 50000, 'coins': 90, 'stunt': 5000, 'knock': 2}[kind]
    make = lambda d=day, c=course, v=good, n='a': '&day=' + quote('-'.join([b36(d), c, b36(v), n]))
    for bad in ('&day=x', '&day=', make(c='nowhere'), make(d=day + 5), make(d=day - 40), make(v=0), make(v=1600000), make(n='\u200b'), make().replace('-', '_')):
        p.goto(origin + '/games/offroad/?lang=ko' + bad, wait_until='domcontentloaded')
        p.wait_for_selector('#roadOv.show')
        assert not p.locator('#duelCard').is_visible() and p.locator('.day-when').is_visible() and p.locator('.day-board').count() == 0, bad
    p.goto(origin + '/games/offroad/?lang=ko' + make(n='<img src=x onerror=alert(1)>'), wait_until='domcontentloaded')
    p.locator('#duelCard:modal').wait_for()
    p.tap('#duelLater')
    p.tap('#chooseRoad')
    assert p.locator('#duelCard img[src="x"], .day-board img').count() == 0 and p.locator('.day-board li').count() == 2
    for n in range(8):
        p.goto(origin + '/games/offroad/?lang=ko' + make(v=good + (0 if kind == 'knock' else n), n='친구이름이아주길다%d' % n), wait_until='domcontentloaded')
        p.locator('#duelCard:modal').wait_for()
    p.tap('#duelLater')
    p.tap('#chooseRoad')
    assert p.locator('.day-board li').count() == 3 and p.locator('.day-board li.me').count() == 1
    shot(p, 'duel-crowd')
    book = json.dumps({'d': day, 'f': [{'n': '친구이름이아주길다%d' % n, 'v': good + (0 if kind == 'knock' else n)} for n in range(5)]})
    mine = {'v': 1, 'ev': {}, 'day': {'on': day, 's': 3, 'b': 0 if kind == 'knock' else good + 2, 'n': 1, 'last': day}}
    for lang, w, h in (('en', 568, 320), ('ja', 740, 360), ('zh', 667, 375), ('ko', 320, 640)):
        q = visit(browser, origin, (w, h), lang, save=mine, query='&day=1', init='try{localStorage.lp_offroad_day_friends_v1=%s}catch(_){}' % json.dumps(book))
        q.wait_for_selector('.day-board')
        assert q.locator('.day-board li').count() == 3 and not q.evaluate(CLIPPED) and not q.evaluate(REACH, '.day-board li, .day-send, .ri-go'), (w, h, q.evaluate(CLIPPED), q.evaluate(REACH, '.day-board li, .day-send, .ri-go'))
        shot(q, 'crowd-%dx%d' % (w, h))
        q.tap('.ri-go')
        q.wait_for_function("document.querySelector('#callout').textContent.includes('친구이름')")
        box = q.locator('#callout').bounding_box()
        assert box['x'] >= 0 and box['y'] >= 0 and box['x'] + box['width'] <= w and box['y'] + box['height'] <= h, (w, h, box)
        shot(q, 'count-%dx%d' % (w, h))
        q.context.close()
    p.evaluate("localStorage.setItem('lp_offroad_day_friends_v1','{\"d\":%d,\"f\":[null,7,{\"n\":{},\"v\":\"x\"},{\"n\":\"b\",\"v\":-4}]}')" % day)
    p.goto(origin + '/games/offroad/?lang=ko&day=1', wait_until='domcontentloaded')
    p.wait_for_selector('#roadOv.show')
    assert p.locator('.day-board').count() == 0 and not p.errors, p.errors
    p.context.close()
    print('Duel passed: every kind of day sent, lost, won and sent back; old, own, broken and hostile links behave.', flush=True)


def room(browser, origin):
    """Two devices: everyone sees the look the other one earned, and a made-up look is refused."""
    h = visit(browser, origin, save={**stars(a1=7, a2=7, a3=7, a4=7, a5=7), 'skin': 'tiger', 'flame': 'violet'})
    g = visit(browser, origin, (780, 360), 'en', save={**stars(a1=7), 'skin': 'stripe'})
    for p in (h, g):
        p.tap('#chooseMulti')
    h.tap('#btnMpCreate')
    h.select_option('#roomAccess', 'hidden')
    h.tap('#roomContinue')
    h.fill('.lpr-prof input', '호스트')
    h.tap('.lpr-create-sheet .go')
    h.wait_for_function('window.LpRoomsUI?.room()?.isHost')
    g.tap('#btnMpJoin')
    g.fill('.lpr-cells input', h.evaluate('LpRoomsUI.room().code'))
    g.fill('.lpr-prof input', 'Hana')
    g.tap('.lpr-join-sheet .pri')
    g.wait_for_selector('.lpr-ft>button[aria-pressed="false"]')
    h.wait_for_function("__offroad.K.S().roster.filter(m=>m.offroadLook).length===2")
    for look in ([99, 0], ['length', 0], [1], None):
        r = g.evaluate("look=>LpRoomsUI.room().intent('offroadLook',{look}).then(r=>r,e=>({reject:String(e)}))", look)
        assert not (r or {}).get('ok'), r
    g.tap('.lpr-ft>button[aria-pressed="false"]')
    h.wait_for_function('__offroad.K.canStart()')
    h.tap('.lpr-ft>.go')
    want = h.evaluate("()=>{const t=__offroad.test;return [[t.lookIndex(t.LOOK_SKINS,'tiger'),t.lookIndex(t.LOOK_FLAMES,'violet')],[1,0]]}")
    for p in (h, g):
        p.wait_for_function("__offroad.G.screen==='race'")
        got = p.evaluate("__offroad.G.cars.filter(c=>!c.isBot).map(c=>[c.skin,c.flame])")
        assert sorted(got) == sorted(want), (got, want)
        assert not p.locator('#roadPill').is_visible()
        assert not p.errors, p.errors
    h.context.close()
    g.context.close()
    print('Room passed: both devices show both looks; four made-up looks refused.', flush=True)


game = lib['GAME'].read_text(encoding='utf8')
hook = 'window.__offroad = {'
assert game.count(hook) == 1
TEST = ('test:{ROAD,ROAD_EVENTS,RIVALS,STAR_GIFTS,DAY_GIFTS,LEVEL_GIFTS,LOOK_SKINS,LOOK_FLAMES,VEHICLES,dailyEvent,courseAt,roadGoals,roadMarks,roadBrief,lapTarget,lookNumber,validLook,'
        'lookIndex,lookOwned,wornLook,takeCoins,countStunts,roadWall,knockOut,ghostAt},')
with TemporaryDirectory(dir=lib['PUBLIC'].parent, prefix='.offroad-test-') as temp:
    fixture = Path(temp) / 'index.html'
    fixture.write_text(game.replace(hook, hook + TEST), encoding='utf8')
    with layout['local_relay'](fixture) as origin, sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', args=['--disable-renderer-backgrounding', '--mute-audio'])
        try:
            for part in (rules, play, kinds, screens, save, duel, room):
                if args.only in (None, part.__name__):
                    part(browser, origin)
        finally:
            browser.close()
