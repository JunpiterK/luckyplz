"""What must survive trouble: a host who reloads or disappears, a phone that draws few frames, two tabs with one save.
--only pace|tabs|reload|crash runs one part (two or three at a time is fine). Rooms use the local relay only."""
import argparse
import json
import runpy
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

HERE = Path(__file__).parent
layout = runpy.run_path(str(HERE / 'test-offroad-room-layout.py'))
PUBLIC = layout['lib']['PUBLIC']
args = argparse.ArgumentParser()
args.add_argument('--only', choices=['pace', 'tabs', 'reload', 'crash'])
args = args.parse_args()
KNOWS = "try{localStorage.setItem('offroad.driveGuide.v4','1');localStorage.setItem('offroad.itemControls.v1','1');}catch(_){}"
CROSS = """()=>{const {G}=__offroad,c=G.cars[G.mySlot],tr=G.track,i=tr.N-3,s=tr.sp[i];
  Object.assign(c,{x:s.x,y:s.y,spIdx:i,ang:Math.atan2(s.ty,s.tx),vx:s.tx*260,vy:s.ty*260,lap:G.lapsTotal,cp:7,z:0,vz:0,hit:{}});}"""
STEER = """()=>{dispatchEvent(new KeyboardEvent('keydown',{code:'ArrowLeft'}));
  setTimeout(()=>dispatchEvent(new KeyboardEvent('keyup',{code:'ArrowLeft'})),60);}"""


def pace():
    """The same drive takes the same time whether the phone draws 60 frames a second or 8."""
    sys.path.insert(0, str(HERE / 'offroad_art'))
    from page import game
    clock = """window.VT={on:false,t:0,cb:null};{const real=performance.now.bind(performance),raf=window.requestAnimationFrame.bind(window);
      performance.now=()=>VT.on?VT.t:real();VT.real=real;
      window.requestAnimationFrame=f=>{if(VT.on&&f.name==='loop'){VT.cb=f;return 1;}return raf(f);};}"""

    def patch(src):
        assert src.count('else render(ts);\n}') == 1
        return src.replace('else render(ts);\n}', 'else if(!VT.on)render(ts);\n}').replace('<head>', '<head><script>' + clock + '</script>', 1)
    with game('loop', patch) as p:
        times = p.evaluate("""async()=>{const o=__offroad,G=o.G,out={};VT.t=VT.real();VT.on=true;await new Promise(r=>setTimeout(r,60));
          for(const fps of [60,20,12,8]){let s=5;Math.random=()=>((s=(Math.imul(s,1664525)+1013904223)>>>0)/4294967296);
            G.soloCount=2;G.lapsTotal=3;G.playlist=[0];G.mode='single';document.getElementById('soloRule').value='clean';o.startSoloMatch();G.cars[0].isBot=true;
            const from=VT.t;while(G.screen!=='result'&&VT.t-from<300000){VT.t+=1000/fps;const f=VT.cb;VT.cb=null;f(VT.t);}
            out[fps]=G.cars[0].finishMs;}
          return out;}""")
        assert not p.errors, p.errors
    base = times['60']
    assert base and all(ms and abs(ms - base) < base * .05 for ms in times.values()), times
    print('Pace passed: finish time by frame rate', times, flush=True)


def context(browser, touch=True):
    ctx = browser.new_context(viewport={'width': 844, 'height': 390}, is_mobile=touch, has_touch=touch, reduced_motion='reduce', locale='ko-KR')
    ctx.route('https://**/*', lambda r: r.abort())
    ctx.add_init_script(KNOWS)
    return ctx


def visit(ctx, origin, errors):
    page = ctx.new_page()
    page.set_default_timeout(20000)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(origin + '/games/offroad/?lang=ko', wait_until='domcontentloaded')
    page.wait_for_function('!!window.__offroad')
    return page


def tabs(browser, origin):
    """Two open tabs share one save: neither one's stars, experience or stamps are lost to the other."""
    errors = []
    ctx = context(browser)
    first, second = visit(ctx, origin, errors), visit(ctx, origin, errors)
    saved = lambda: json.loads(first.evaluate("localStorage.lp_offroad_career_v1||'null'"))

    def race(page, daily):
        page.bring_to_front()
        if daily:
            page.tap('#roadDaily')
        page.tap('.ri-go')
        page.wait_for_function("__offroad.G.screen==='race'")
        page.evaluate(CROSS.replace('hit:{}});', 'hit:{}});G.raceStartAt-=90000;'))
        page.wait_for_selector('#resOv.road.show')
    for page in (first, second):
        page.bring_to_front()
        page.tap('#chooseRoad')
        page.wait_for_selector('.ri-go')
    race(first, False)
    one = saved()
    assert one['ev']['a1']['n'] == 1, one
    race(second, True)
    two = saved()
    assert two['ev']['a1'] == one['ev']['a1'] and two['day']['on'] > 0, two
    assert sum(two['xp'].values()) > sum(one['xp'].values()), (one['xp'], two['xp'])
    assert not errors, errors
    ctx.close()
    print('Tabs passed: a challenge in one tab and the day in the other are both kept.', flush=True)


# The host's silence is waited out four times faster than in a real race.
def quick_core(route):
    src = (PUBLIC / 'js/lpRoomsCore.js').read_text('utf8')
    for a, b in (('wd1: 12000, wd2: 20000, wd3: 30000', 'wd1: 3000, wd2: 5000, wd3: 7500'), ("'starting' ? 60000 : 0)", "'starting' ? 15000 : 0)")):
        assert src.count(a) == 1, a
        src = src.replace(a, b)
    route.fulfill(body=src, content_type='application/javascript')


def race_room(browser, origin, errors, quick=False):
    pages = []
    for _ in range(3):
        ctx = context(browser)
        if quick:
            ctx.route('**/js/lpRoomsCore.js*', quick_core)
        pages.append(visit(ctx, origin, errors))
        pages[-1].tap('#chooseMulti')
    host = pages[0]
    host.tap('#btnMpCreate')
    host.select_option('#roomAccess', 'hidden')
    host.tap('#roomContinue')
    host.fill('.lpr-prof input', 'Host')
    host.tap('.lpr-create-sheet .go')
    host.wait_for_function('window.LpRoomsUI?.room()?.isHost')
    code = host.evaluate('LpRoomsUI.room().code')
    for page, name in zip(pages[1:], ('Ann', 'Ben')):
        page.tap('#btnMpJoin')
        page.fill('.lpr-cells input', code)
        page.fill('.lpr-prof input', name)
        page.tap('.lpr-join-sheet .pri')
        page.tap('.lpr-ft>button[aria-pressed="false"]')
    host.wait_for_function('__offroad.K.canStart()')
    host.tap('.lpr-ft>.go')
    for page in pages:
        page.wait_for_function("__offroad.G.screen==='race'")
        page.evaluate("()=>{window.hosts=[];LpRoomsUI.room().on('takeover',d=>hosts.push(d.pid));}")
    return pages


def drive(pages, seconds):
    for _ in range(int(seconds)):
        for page in pages:
            page.evaluate(STEER)
        pages[0].wait_for_timeout(1000)


GAME = """()=>{const g=__offroad.K.S().game,name=p=>g.racers.find(r=>r.pid===p).name,by=o=>Object.fromEntries(Object.entries(o||{}).map(([p,v])=>[name(p),v]));
  return {fin:by(g.fin),out:by(g.retired),mine:__offroad.G.cars[__offroad.G.mySlot].finishMs,st:g.st};}"""


def reload(browser, origin):
    """The host reloads in the middle of a race. Nobody is retired for it, and a finish it missed keeps its time."""
    errors = []
    host, ann, ben = pages = race_room(browser, origin, errors)
    # Well past the 20 seconds without a touch that retire a driver.
    drive(pages, 24)
    host.reload(wait_until='commit')
    ann.evaluate(CROSS)
    host.wait_for_function("window.__offroad&&__offroad.G.screen==='race'")
    drive([ben, host], 3)
    ben.evaluate(CROSS)
    host.wait_for_function("()=>Object.keys(__offroad.K.S().game.fin||{}).length===2")
    seen = host.evaluate(GAME)
    assert not seen['out'], seen
    for page, name in ((ann, 'Ann'), (ben, 'Ben')):
        assert abs(seen['fin'][name] - page.evaluate(GAME)['mine']) < 300, (name, seen, page.evaluate(GAME))
    host.evaluate(CROSS)
    for page in pages:
        page.wait_for_selector('#resOv.show')
    assert not errors, errors
    for page in pages:
        page.context.close()
    print('Reload passed: nobody retired, both finishes on time', seen['fin'], flush=True)


def crash(browser, origin):
    """The host disappears. One guest takes over, once, and both finishes made in the meantime keep their times."""
    errors = []
    host, ann, ben = race_room(browser, origin, errors, quick=True)
    drive([host, ann, ben], 9)
    host.context.close()
    drive([ann, ben], 4)
    ann.evaluate(CROSS)
    drive([ben], 4)
    ben.evaluate(CROSS)
    for page in (ann, ben):
        page.wait_for_selector('#resOv.show', timeout=45000)
    seen, hosts = ann.evaluate(GAME), [page.evaluate('hosts') for page in (ann, ben)]
    assert len(hosts[0]) == 1 and hosts[0] == hosts[1], hosts
    assert set(seen['fin']) == {'Ann', 'Ben'} and list(seen['out']) == ['Host'], seen
    for page, name in ((ann, 'Ann'), (ben, 'Ben')):
        assert abs(seen['fin'][name] - page.evaluate(GAME)['mine']) < 300, (name, seen, page.evaluate(GAME))
    assert not errors, errors
    ann.context.close()
    ben.context.close()
    print('Crash passed: one new host, both finishes on time', seen['fin'], flush=True)


if __name__ == '__main__':
    if args.only in (None, 'pace'):
        pace()
    parts = [part for part in (tabs, reload, crash) if args.only in (None, part.__name__)]
    if parts:
        with layout['local_relay']() as origin, sync_playwright() as pw:
            browser = pw.chromium.launch(channel='chrome', args=['--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--mute-audio'])
            try:
                for part in parts:
                    part(browser, origin)
            finally:
                browser.close()
