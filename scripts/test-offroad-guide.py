"""Controls shown as pictures: the keyboard on a computer, the live controls on a phone, and the start-light tips.
Every step uses real keys, clicks and touches. --shots DIR keeps screenshots, --only keys|start|touch runs one part."""
import argparse
import functools
import runpy
import threading
from http.server import ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright

base = runpy.run_path(str(Path(__file__).with_name('test-offroad-trucks.py')))
args = argparse.ArgumentParser()
args.add_argument('--shots', type=Path)
args.add_argument('--only', choices=['keys', 'start', 'touch'])
args = args.parse_args()
server = ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(base['LocalFiles'], directory=str(base['PUBLIC'])))
threading.Thread(target=server.serve_forever, daemon=True).start()
origin = 'http://127.0.0.1:' + str(server.server_port)
KEY, ITEM_KEY = 'offroad.driveGuide.v4', 'offroad.itemControls.v1'
TAGS = {'ko': ['공격', '수비', 'N₂O 가속', '브레이크', '조향'], 'en': ['Attack', 'Defend', 'N₂O boost', 'Brake', 'Steer'],
        'ja': ['攻撃', '防御', 'N₂O 加速', 'ブレーキ', 'ハンドル'], 'zh': ['攻击', '防御', 'N₂O 加速', '刹车', '转向']}
INSIDE = """q=>[...document.querySelectorAll(q)].filter(e=>getComputedStyle(e).display!=='none').map(e=>{const r=e.getBoundingClientRect();
  return [e.textContent.slice(0,20),Math.round(r.left),Math.round(r.top),Math.round(r.right),Math.round(r.bottom)]}).filter(v=>v[1]<0||v[2]<0||v[3]>innerWidth||v[4]>innerHeight)"""

TOUCH_CLASH = """()=>{const all=[...document.querySelectorAll('#driveGuide .guide-tag,#driveGuide .touch-rack i,#driveGuide .touch-grip>span,#driveGuide footer button,#driveGuide h2,#driveGuide svg.turn')],bad=[];
  const b=e=>e.getBoundingClientRect();all.forEach((x,i)=>all.slice(i+1).forEach(y=>{if(x.contains(y)||y.contains(x))return;const p=b(x),q=b(y);
    if(p.left<q.right-2&&q.left<p.right-2&&p.top<q.bottom-2&&q.top<p.bottom-2)bad.push((x.textContent||x.className.baseVal||x.tagName)+' / '+(y.textContent||y.className.baseVal||y.tagName));}));return bad}"""


def open_page(browser, w, h, lang, touch=False, seen=False, motion='no-preference'):
    ctx = browser.new_context(viewport={'width': w, 'height': h}, is_mobile=touch, has_touch=touch, reduced_motion=motion)
    ctx.route('**/*', lambda r: r.continue_() if r.request.url.startswith(origin + '/') else r.abort())
    if seen:
        ctx.add_init_script("for(const k of ['" + KEY + "','" + ITEM_KEY + "'])localStorage.setItem(k,'1')")
    page = ctx.new_page()
    page.errors = []
    page.set_default_timeout(20000)
    page.on('pageerror', lambda e: page.errors.append(str(e)))
    page.goto(origin + '/games/offroad/?lang=' + lang, wait_until='domcontentloaded')
    page.wait_for_function('!!window.__offroad')
    return page


def shot(page, name):
    if args.shots:
        args.shots.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(args.shots / (name + '.png')))


def pressed(page):
    return page.evaluate("[...new Set([...document.querySelectorAll('#guideStage .press')].map(e=>e.dataset.act))].join()")


def ink(page):
    return page.evaluate("""()=>{const c=document.querySelector('.guide-demo'),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
      let n=0,x=0;for(let i=0;i<d.length;i+=4)if(d[i]>150&&d[i+1]<60&&d[i+2]<60&&(i/4%c.width)>c.width*.16&&(i/4%c.width)<c.width*.84){n++;x+=i/4%c.width;}
      return [n,n?x/n/c.width:0]}""")


def read(page, key):
    return page.evaluate('k=>localStorage.getItem(k)', key)


def driving_first(page, lang, touch, clash='()=>[]'):
    """The first picture shows driving only. The item keys wait for the first race with items."""
    guide = page.locator('#driveGuide:modal')
    tags = guide.locator('.guide-tag').all_inner_texts()
    assert set(tags) == set(TAGS[lang][2:4] if touch else TAGS[lang][2:]), (lang, tags)
    assert not guide.locator('[data-act="atk"],[data-act="def"]').count() and not page.locator('#guideReference').is_visible()
    assert not page.evaluate(INSIDE, '#driveGuide .guide-tag,#driveGuide .cap,#driveGuide canvas,#driveGuide button')
    assert not page.evaluate(clash), (lang, page.evaluate(clash))
    shot(page, 'first_' + lang)
    (page.tap if touch else page.click)('#guideDone')
    page.locator('#btnSoloStart').wait_for()
    assert read(page, KEY) == '1' and read(page, ITEM_KEY) is None
    page.select_option('#soloRule', 'items')
    (page.tap if touch else page.click)('#btnSoloStart')
    guide.locator('[data-act="atk"]').first.wait_for()
    assert page.evaluate("__offroad.G.screen") == 'menu', 'the race waits behind the item picture'


def keys(browser):
    """A computer shows a keyboard; pressing the real key presses the drawn one and the truck answers."""
    for lang, w, h in (('ko', 1366, 768), ('en', 1024, 600), ('ja', 1920, 1080), ('zh', 800, 560)):
        page = open_page(browser, w, h, lang)
        page.click('#chooseSolo')
        guide = page.locator('#driveGuide:modal')
        guide.wait_for()
        driving_first(page, lang, False)
        assert guide.evaluate("d=>d.classList.contains('keys')&&d.querySelectorAll('.cap').length>40")
        assert guide.locator('.guide-tag').all_inner_texts() == TAGS[lang], lang
        assert not page.evaluate(INSIDE, '#driveGuide,#driveGuide .guide-tag,#driveGuide .cap,#driveGuide canvas,#driveGuide button'), (lang, w, h)
        # Labels point at their own keys and never sit on top of a key, a button or each other.
        clash = page.evaluate("""()=>{const box=e=>e.getBoundingClientRect(),hit=(a,b)=>a.left<b.right-1&&b.left<a.right-1&&a.top<b.bottom-1&&b.top<a.bottom-1;
          const tags=[...document.querySelectorAll('#driveGuide .guide-tag')],rest=[...document.querySelectorAll('#driveGuide .cap,#driveGuide canvas,#driveGuide button,#driveGuide h2')],bad=[];
          tags.forEach((t,i)=>{for(const o of [...rest,...tags.slice(i+1)])if(hit(box(t),box(o)))bad.push(t.textContent+' / '+(o.textContent||o.tagName));});
          for(const [act,from,to] of [['atk',0,3],['def',0,3],['brk',0,0],['n2o',0,0]]){
            const caps=[...document.querySelectorAll('.cap[data-act="'+act+'"]')],t=box(document.querySelector('.guide-tag[data-act="'+act+'"]')),mid=t.left+t.width/2;
            if(act==='atk'||act==='def'){ // the item label stands right beside its own four keys, in their row
              const last=box(caps[3]),row=t.top+t.height/2;
              if(caps.map(c=>c.textContent).join('')!==(act==='atk'?'QWER':'ASDF')||t.left<last.right||t.left-last.right>last.width||row<last.top||row>last.bottom)bad.push(act+' label is not beside its keys');continue;}
            if(mid<box(caps[from]).left||mid>box(caps[to]).right)bad.push(act+' label is not over its keys');}
          return bad}""")
        assert not clash, (lang, w, h, clash)
        for code, act in (('ArrowLeft', 'l'), ('ArrowDown', 'brk'), ('Space', 'n2o'), ('KeyW', 'atk'), ('KeyD', 'def'), ('KeyQ', 'atk'), ('KeyA', 'def'), ('ArrowRight', 'r')):
            page.keyboard.press(code)
            assert pressed(page) == act, (lang, code, pressed(page))
        if lang == 'ko':
            page.wait_for_timeout(650)
            right = ink(page)
            page.keyboard.press('ArrowLeft')
            page.wait_for_timeout(750)
            left = ink(page)
            assert right[0] > 40 and left[0] > 40 and right[1] - left[1] > .12, ('the truck follows the key', right, left)
            order = page.evaluate("""()=>new Promise(done=>{const seen=[],end=performance.now()+8600,step=()=>{
              const a=document.querySelector('#guideStage .press')?.dataset.act;if(a&&a!==seen.at(-1))seen.push(a);
              performance.now()<end&&new Set(seen).size<6?setTimeout(step,60):done(seen)};step()})""")
            assert set(order) == {'l', 'r', 'n2o', 'atk', 'def', 'brk'}, order
        shot(page, 'keys_' + lang)
        page.keyboard.press('Escape')
        assert guide.is_visible() and read(page, ITEM_KEY) is None
        page.keyboard.press('Enter')
        page.wait_for_function("__offroad.G.screen==='count'||__offroad.G.screen==='race'")
        assert not guide.count() and read(page, ITEM_KEY) == '1'
        # Both pictures were read: the next visit goes straight in.
        page.reload(wait_until='domcontentloaded')
        page.wait_for_function('!!window.__offroad')
        page.click('#chooseSolo')
        page.locator('#btnSoloStart').wait_for()
        assert not guide.count()
        # It can be opened again from the same place, and then Escape closes it.
        page.click('#openDriveGuide')
        assert guide.is_visible()
        page.keyboard.press('Escape')
        assert not guide.count()
        assert not page.errors, page.errors
        page.context.close()
    page = open_page(browser, 1366, 768, 'ko', motion='reduce')
    page.click('#chooseSolo')
    page.wait_for_timeout(400)
    assert pressed(page) == '' and ink(page)[0] > 40, 'still picture with less motion'
    page.keyboard.press('Space')
    assert pressed(page) == 'n2o'
    page.context.close()
    print('Keyboard picture passed: four languages and sizes, labels over their keys, real keys, answers, order, reduced motion.', flush=True)


def begin(page, rule, touch):
    if page.locator('#chooseSolo').is_visible():
        (page.tap if touch else page.click)('#chooseSolo')
    page.select_option('#soloRule', rule)
    (page.tap if touch else page.click)('#btnSoloStart')
    page.wait_for_function("document.documentElement.classList.contains('start-tips')")
    page.wait_for_timeout(420)


def start(browser):
    """While the lights count down the same marks sit on the live controls, and they leave at GO."""
    for lang, w, h, rule in (('ko', 1366, 768, 'items'), ('en', 1024, 640, 'items'), ('ja', 760, 620, 'items'), ('zh', 1366, 768, 'plain')):
        page = open_page(browser, w, h, lang, seen=True)
        rules = page.locator('#soloRule option').evaluate_all('v=>v.map(o=>o.value)')
        begin(page, 'items' if rule == 'items' else next(v for v in rules if v != 'items'), False)
        strip = page.locator('#keyHint')
        words = strip.locator('b').all_inner_texts()
        want = [TAGS[lang][i] for i in ((4, 3, 2, 0, 1) if rule == 'items' else (4, 3, 2))]
        assert strip.is_visible() and words == want, (lang, words, want)
        assert strip.locator('.cap').count() == (6 if rule == 'items' else 4)
        assert not page.evaluate(INSIDE, '#keyHint,#keyHint .cap,#keyHint b'), (lang, w, h)
        assert not page.locator('#startTips').is_visible()
        clear = page.evaluate("""()=>{const {G,proj}=__offroad,c=G.cars[G.mySlot],s=document.querySelector('#keyHint').getBoundingClientRect(),
          l=document.querySelector('#callout').getBoundingClientRect();return [Math.round(s.top),Math.round(s.bottom),Math.round(l.bottom),innerHeight]}""")
        assert clear[0] >= clear[2] - 2, ('the key row stays under the start lights', lang, clear)
        shot(page, 'start_' + lang)
        page.wait_for_function("__offroad.G.screen==='race'")
        page.wait_for_timeout(420)
        assert not page.evaluate("document.documentElement.classList.contains('start-tips')")
        assert strip.is_visible() == (w >= 900)
        before = page.evaluate('__offroad.G.cars[0].ang')
        page.keyboard.down('ArrowLeft'); page.wait_for_timeout(350); page.keyboard.up('ArrowLeft')
        assert page.evaluate('__offroad.G.cars[0].ang') != before
        assert not page.errors, page.errors
        page.context.close()
    print('Start tips on a computer passed: key row in four languages, item rule and plain rule, gone at GO.', flush=True)


def touch(browser):
    for lang, w, h in (('ko', 844, 390), ('ja', 360, 740), ('en', 568, 320), ('zh', 1180, 820)):
        page = open_page(browser, w, h, lang, touch=True)
        page.tap('#chooseSolo')
        guide = page.locator('#driveGuide:modal')
        guide.wait_for()
        assert guide.evaluate("d=>d.classList.contains('touch')")
        driving_first(page, lang, True, TOUCH_CLASH)
        parts = '#driveGuide .guide-tag,#driveGuide .touch-rack i,#driveGuide .touch-grip>span,#driveGuide svg.turn,#driveGuide svg.hand,#driveGuide footer button,#driveGuide h2'
        assert not page.evaluate(INSIDE, parts), (lang, w, h)
        clash = page.evaluate(TOUCH_CLASH)
        assert not clash, (lang, w, h, clash)
        # A real keyboard on a tablet brings up the keyboard picture instead.
        shot(page, 'touch_' + lang)
        if lang == 'zh':
            page.keyboard.press('ArrowLeft')
            assert guide.evaluate("d=>d.classList.contains('keys')") and not page.evaluate(INSIDE, '#driveGuide .cap,#driveGuide .guide-tag')
        page.tap('#guideDone')
        page.wait_for_function("document.documentElement.classList.contains('start-tips')")
        page.wait_for_timeout(420)
        assert page.locator('#startTips').is_visible() and not page.locator('#keyHint').is_visible()
        spots = page.evaluate("""()=>['l','r'].map(s=>{const r=document.querySelector('#startTips .steer-zone.'+s+' svg.hand').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})""")
        tips = page.evaluate("['rackAttack','rackSupport'].map(id=>getComputedStyle(document.getElementById(id),'::after').content)")
        assert tips == ['"' + TAGS[lang][0] + '"', '"' + TAGS[lang][1] + '"'], tips
        # The arrows and hands stay clear of the item slots, the pedals and the start lights.
        cover = page.evaluate("""()=>{const b=e=>e.getBoundingClientRect(),hit=(p,q)=>p.left<q.right-2&&q.left<p.right-2&&p.top<q.bottom-2&&q.top<p.bottom-2;
          return [...document.querySelectorAll('#startTips svg')].flatMap(m=>[...document.querySelectorAll('#itemRack button,#callout,.grip button')].filter(o=>hit(b(m),b(o))).map(o=>m.className.baseVal+' / '+(o.id||o.dataset.slot)))}""")
        assert not cover, (lang, w, h, cover)
        shot(page, 'touchstart_' + lang)
        page.wait_for_function("__offroad.G.screen==='race'")
        # Pressing where the hand was drawn really steers that way.
        cdp = page.context.new_cdp_session(page)
        for spot, side in zip(spots, ('left', 'right')):
            cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': spot[0], 'y': spot[1], 'id': 1}]})
            page.wait_for_timeout(60)
            a = page.evaluate('__offroad.G.cars[0].ang'); page.wait_for_timeout(260); b = page.evaluate('__offroad.G.cars[0].ang')
            cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
            delta = (b - a + 9.42477796) % 6.28318531 - 3.14159265
            assert (delta < 0) == (side == 'left') and abs(delta) > .01, (lang, side, delta)
        page.wait_for_timeout(300)
        assert not page.locator('#startTips').is_visible() and not page.errors, page.errors
        page.context.close()
    print('Phone picture passed: four sizes, nothing overlaps, start tips on the live controls, touches steer where the hand points.', flush=True)


try:
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', args=['--mute-audio'])
        for name, part in (('keys', keys), ('start', start), ('touch', touch)):
            if args.only in (None, name):
                part(browser)
        browser.close()
finally:
    server.shutdown()
