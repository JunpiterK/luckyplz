"""Results, personal bests, challenge links and calling the last crew back, all through real taps and clicks.
--only solo|duel|crew runs one part, --size 1-5|out runs one screen of the solo part, --shots DIR keeps screenshots. Rooms use the local relay only."""
import argparse
import re
import runpy
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import quote
from playwright.sync_api import sync_playwright

layout = runpy.run_path(str(Path(__file__).with_name('test-offroad-room-layout.py')))
lib = layout['lib']
args = argparse.ArgumentParser()
args.add_argument('--shots', type=Path)
args.add_argument('--only', choices=['solo', 'duel', 'crew'])
args.add_argument('--size', choices=['1', '2', '3', '4', '5', 'out'])
args = args.parse_args()
KNOWS = "try{localStorage.setItem('offroad.driveGuide.v4','1');localStorage.setItem('offroad.itemControls.v1','1');}catch(_){}"
# Every control must be inside the window and be the thing a finger lands on.
REACH = """q=>[...document.querySelectorAll(q)].filter(e=>e.checkVisibility({visibilityProperty:true})).map(e=>{const r=e.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,
  at=document.elementFromPoint(x,y);return [e.id||e.className||e.tagName,r.left>=-1&&r.top>=-1&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1&&!!at&&(e===at||e.contains(at)),
  e.scrollWidth<=e.clientWidth+1&&e.scrollHeight<=e.clientHeight+2]}).filter(v=>!v[1]||!v[2])"""


def visit(browser, origin, size, lang, touch=True, know=True, query='', stored=''):
    ctx = browser.new_context(viewport={'width': size[0], 'height': size[1]}, is_mobile=touch, has_touch=touch, reduced_motion='reduce',
                              permissions=['clipboard-read', 'clipboard-write'])
    ctx.route('https://**/*', lambda r: r.abort())
    if know:
        ctx.add_init_script(KNOWS)
    if stored:
        ctx.add_init_script("try{if(!sessionStorage.seeded){sessionStorage.seeded=1;" + stored + "}}catch(_){}")
    # Record what would be reported, whichever script defines the reporter.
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


def events(page):
    return [e[0] for e in page.evaluate('sent')]


def cross_line(page, ms):
    """Put the truck just before the line on its last lap, moving, with the clock at the wanted time. The engine finishes the race."""
    page.wait_for_function("__offroad.G.screen==='race'")
    page.evaluate("""ms=>{const {G}=__offroad,c=G.cars[G.mySlot],tr=G.track,i=tr.N-3,s=tr.sp[i];
      Object.assign(c,{x:s.x,y:s.y,spIdx:i,ang:Math.atan2(s.ty,s.tx),vx:s.tx*260,vy:s.ty*260,lap:G.lapsTotal,cp:7,z:0,vz:0,hit:{}});G.raceStartAt-=ms-G.raceElapsed*1000;}""", ms)
    page.wait_for_selector('#resOv.show')


def start(page, tap, course=None):
    tap('#chooseSolo')
    tap('#btnSoloStart')


def solo(browser, origin):
    """Race again is always on screen, only the standings scroll, and the record line tells the truth."""
    sizes = (('ko', 780, 360, True, 12), ('en', 568, 320, True, 12), ('zh', 360, 780, True, 4), ('ja', 320, 640, True, 12), ('en', 1366, 768, False, 12))
    for lang, w, h, touch, racers in [s for i, s in enumerate(sizes, 1) if args.size in (None, str(i))]:
        page = visit(browser, origin, (w, h), lang, touch, stored="localStorage.setItem('offroad.setup',JSON.stringify({count:%d}))" % racers)
        tap = page.tap if touch else page.click
        start(page, tap)
        cross_line(page, 60000)
        assert page.locator('#resList .res-row').count() == racers
        controls = '#resOv .btn,#nextRule'
        assert not page.evaluate(REACH, controls), (lang, w, h, page.evaluate(REACH, controls))
        shot(page, 'result-%s-%dx%d' % (lang, w, h))
        assert page.evaluate("document.querySelector('#resOv>.card').scrollHeight<=document.querySelector('#resOv>.card').clientHeight+1"), 'the card itself must not scroll'
        if racers == 12:
            page.evaluate("document.querySelector('#resList').scrollTop=1e5")
            assert not page.evaluate(REACH, '#resOv .btn')
            box = page.evaluate("(()=>{const l=document.querySelector('#resList').getBoundingClientRect(),r=document.querySelector('#resList').lastElementChild.getBoundingClientRect();return [r.left>=l.left-1&&r.right<=l.right+1&&r.top>=l.top-1&&r.bottom<=l.bottom+1]})()")
            assert box == [True], 'the last row must scroll into view'
        first = page.evaluate("[document.querySelector('#resRecord').innerText,document.querySelector('#resRecord').classList.contains('new'),localStorage.lp_offroad_best_v1]")
        best = int(re.search(r'"switchback\|3\|clean":(\d+)', first[2])[1])
        assert first[1] and abs(best - 60000) < 400, first
        # A slower lap keeps the record, a faster one replaces it.
        tap('#btnResNext')
        page.wait_for_function("__offroad.G.screen==='count'")
        cross_line(page, 64000)
        text = page.locator('#resRecord').inner_text()
        assert '%.2f' % (best / 1000) in text and not page.evaluate("document.querySelector('#resRecord').classList.contains('new')"), text
        tap('#btnResNext')
        page.wait_for_function("__offroad.G.screen==='count'")
        cross_line(page, 51000)
        new = page.evaluate("JSON.parse(localStorage.lp_offroad_best_v1)['switchback|3|clean']")
        assert new < 51500 and '%.2f' % ((best - new) / 1000) in page.locator('#resRecord').inner_text()
        assert events(page) == ['game_start', 'game_end', 'race_again'] * 2 + ['game_start', 'game_end'], events(page)
        # The course list shows the same time, and leaving mid-race is not a finish.
        tap('#btnResMenu')
        tap('#btnCourseToggle')
        assert '%.2f' % (new / 1000) in page.locator('#courseGrid [data-course="0"] .ci-best').inner_text()
        assert page.locator('.ci-best').count() == 1
        shot(page, 'courses-%s-%dx%d' % (lang, w, h))
        tap('#courseDone')
        tap('#btnSoloStart')
        page.wait_for_function("__offroad.G.screen==='race'")
        page.evaluate("document.querySelector('#raceOptions').open=true")
        page.click('#btnMenu')
        page.wait_for_selector('#menuOv.show')
        assert events(page)[-2:] == ['game_start', 'race_quit'] and not page.errors, (events(page)[-2:], page.errors)
        page.context.close()
    if args.size not in (None, 'out'):
        return print('Results passed for size', args.size, flush=True)
    # A driver who is out sees plain words and no record.
    page = visit(browser, origin, (780, 360), 'ko')
    start(page, page.tap)
    page.wait_for_function("__offroad.G.screen==='race'")
    page.evaluate("()=>{__offroad.G.cars[0].retired=true}")
    page.wait_for_selector('#resOv.show')
    shown = page.locator('#resOv').inner_text()
    assert '경기에서 빠졌어요' in shown and '탈락' in shown and 'RET' not in shown and 'DNF' not in shown, shown
    assert not page.locator('#resRecord').is_visible() and not page.locator('#btnResSend').is_visible()
    assert events(page) == ['game_start', 'race_retire'] and not page.errors
    page.context.close()
    print('Results passed: five sizes with up to 12 trucks, buttons always on screen, best times, plain words, events.', flush=True)


def duel(browser, origin):
    """Send a time, open the link as a stranger, race the same race, and send it back."""
    a = visit(browser, origin, (1366, 768), 'ko', touch=False, stored="localStorage.setItem('offroad.setup',JSON.stringify({rule:'items',laps:5,count:6,level:8,playlist:[3]}))")
    start(a, a.click)
    cross_line(a, 70000)
    a.click('#btnResSend')
    assert a.evaluate("document.activeElement.id") == 'duelName'
    a.keyboard.type('지우‮<b>')
    shot(a, 'send')
    assert not a.locator('#duelShare').is_visible()
    a.click('#duelCopy')
    a.wait_for_function("document.querySelector('#duelMsg').textContent.includes('복사')")
    note = a.evaluate('navigator.clipboard.readText()')
    link = note.split('\n')[-1]
    assert '지우<b>' in note and '?ch=frostbite-5-i-' in link and not a.errors, (note, a.errors)
    a.context.close()
    for size, lang, know in (((780, 360), 'en', False), ((360, 780), 'ko', True)):
        b = visit(browser, origin, size, lang, know=know, query='&' + link.split('?')[1])
        b.locator('#duelCard:modal').wait_for()
        text = b.locator('#duelCard').inner_text()
        assert '지우<b>' in text and '70.' in text and 'FROSTBITE' in text, text
        assert not b.evaluate(REACH, '#duelCard .btn')
        shot(b, 'card-%dx%d' % size)
        b.tap('#duelGo')
        if not know:  # A newcomer to an item race sees the whole picture once, items included.
            b.locator('#driveGuide:modal').wait_for()
            assert not b.evaluate("document.querySelector('#driveGuide').classList.contains('plain')")
            b.tap('#guideDone')
        b.wait_for_function("__offroad.G.screen==='count'")
        assert b.evaluate("(()=>{const {G}=__offroad;return [G.track.id,G.lapsTotal,G.rule,G.cars.length,G.botLevel,location.search.includes('ch=')]})()") == ['frostbite', 5, 'items', 6, 8, False]
        b.wait_for_function("__offroad.G.screen==='race'&&!document.querySelector('#sbGoal').hidden")
        assert '🎯 70.' in b.locator('#sbGoal').inner_text()
        shot(b, 'goal-%dx%d' % size)
        cross_line(b, 80000)
        assert b.locator('#resDuel').is_visible() and not b.evaluate("document.querySelector('#resDuel').classList.contains('won')")
        assert not b.evaluate(REACH, '#resOv .btn,#nextRule'), b.evaluate(REACH, '#resOv .btn,#nextRule')
        b.tap('#btnResNext')
        b.wait_for_function("__offroad.G.screen==='count'")
        cross_line(b, 66000)
        assert b.evaluate("document.querySelector('#resDuel').classList.contains('won')")
        shot(b, 'won-%dx%d' % size)
        assert b.locator('#btnResSend').inner_text() == {'en': 'Challenge back', 'ko': '되갚기 도전장'}[lang]
        names = events(b)
        assert names == ['challenge_open', 'challenge_start', 'game_start', 'game_end', 'race_again', 'game_start', 'game_end', 'challenge_win'], names
        # The visitor's own saved setup is untouched, and the target is gone after the menu.
        b.tap('#btnResMenu')
        assert b.evaluate("[__offroad.G.duel,__offroad.G.lapsTotal,document.querySelector('#soloRule').value,localStorage.getItem('offroad.setup')]") == [None, 3, 'clean', None]
        assert not b.errors, b.errors
        b.context.close()
    # Links that were edited or cut short open the normal menu.
    page = visit(browser, origin, (780, 360), 'ko')
    for bad in ('x', 'switchback-3-c-1-5-4-a', 'nowhere-3-c-zzz-5-4-a', 'switchback-4-c-zzz-5-4-a', 'switchback-3-c-zzz-99-4-a', 'switchback-3-c-zzz-5-40-a', 'switchback-3-c-zzz-5-4-', 'switchback-3-c-zzz-5-4-​ '):
        page.goto(origin + '/games/offroad/?lang=ko&ch=' + quote(bad), wait_until='domcontentloaded')
        page.wait_for_function('!!window.__offroad')
        assert not page.evaluate("document.querySelector('#duelCard').open"), bad
    page.goto(origin + '/games/offroad/?lang=ko&ch=' + quote('switchback-3-c-zzz-5-4-<img src=x onerror=alert(1)>'), wait_until='domcontentloaded')
    page.locator('#duelCard:modal').wait_for()
    assert page.locator('#duelTitle img').count() == 0
    page.tap('#duelLater')
    assert not page.locator('#duelCard').is_visible() and page.evaluate("!location.search.includes('ch=')") and not page.errors
    page.context.close()
    print('Challenge passed: link sent, opened as a new visitor, same race, target on screen, lost, won, sent back; bad links ignored.', flush=True)


def crew(browser, origin):
    """Two drivers finish a room race, everybody leaves, and one press opens the same room again."""
    h = visit(browser, origin, (844, 390), 'ko')
    g = visit(browser, origin, (780, 360), 'en')
    for p in (h, g):
        p.tap('#chooseMulti')
        assert not p.locator('#crewStrip').is_visible()
    h.tap('#btnMpCreate')
    h.select_option('#roomAccess', 'hidden')
    h.select_option('#roomRule', 'items')
    h.tap('#roomContinue')
    h.fill('.lpr-prof input', '호스트')
    h.tap('.lpr-create-sheet .go')
    h.wait_for_function('window.LpRoomsUI?.room()?.isHost')
    h.evaluate("()=>{__offroad.K.setOpt('laps',5)}")
    g.tap('#btnMpJoin')
    g.fill('.lpr-cells input', h.evaluate('LpRoomsUI.room().code'))
    g.fill('.lpr-prof input', 'Hana')
    g.tap('.lpr-join-sheet .pri')
    g.wait_for_selector('.lpr-ft>button[aria-pressed="false"]')
    g.tap('.lpr-ft>button[aria-pressed="false"]')
    h.wait_for_function('__offroad.K.canStart()')
    h.tap('.lpr-ft>.go')
    for p in (h, g):
        p.wait_for_function("__offroad.G.screen==='race'")
    ids = h.evaluate('__offroad.G.cars.map(c=>c.id)')
    h.evaluate("ids=>{const {K}=__offroad;K.commit(x=>{x.fin={[ids[0]]:81230,[ids[1]]:83450};return x})}", ids)
    h.evaluate("()=>{const {G}=__offroad;G.cars[0].finished=true;G.cars[0].finishMs=81230}")
    # The engine closes the race when the host's own finish is recorded again.
    h.evaluate("()=>__offroad.test.mpCheckAllFinished()")
    for p, mine in ((h, '81.23'), (g, '83.45')):
        p.wait_for_selector('#resOv.show')
        assert mine in p.locator('#resRecord').inner_text() and not p.evaluate(REACH, '#resOv .btn'), p.evaluate(REACH, '#resOv .btn')
        assert events(p) == ['game_start', 'game_end'], events(p)
    assert g.locator('#btnResNext').is_disabled() and not h.locator('#btnResNext').is_disabled()
    shot(h, 'room-host')
    shot(g, 'room-guest')
    old = h.evaluate('LpRoomsUI.room().code')
    h.tap('#btnResMenu')
    h.wait_for_selector('.lpr-ft>.go')
    g.evaluate('()=>{__offroad.K.leave()}')
    h.evaluate('()=>{LpRoomsUI.room().close()}')
    for p, names in ((h, 'Hana'), (g, '호스트')):
        p.wait_for_selector('#menuOv.show')
        p.wait_for_selector('#crewStrip', state='visible')
        assert p.locator('#crewNames').inner_text() == names
        if p.locator('.lpr-root[role="alertdialog"]').count():  # "the room was closed"
            p.tap('.lpr-root[role="alertdialog"] .lpr-row>button:first-child')
        assert not p.evaluate(REACH, '#menuOv .launch-deck button'), p.evaluate(REACH, '#menuOv .launch-deck button')
    shot(h, 'crew')
    # The guest calls: same rules, laps and course in a fresh private room, with the invite already open.
    g.tap('#crewCall')
    g.tap('.lpr-create-sheet .go')
    g.wait_for_function('window.LpRoomsUI?.room()?.isHost')
    g.wait_for_selector('.lpr-invite-sheet')
    o = g.evaluate('__offroad.K.S().opts')
    assert [o['rule'], o['laps'], o['mode'], o['access'], o['tour']] == ['items', 5, 'single', 'hidden', [0]], o
    assert g.evaluate('LpRoomsUI.room().code') != old and events(g)[-1] == 'crew_call'
    shot(g, 'crew-invite')
    g.evaluate('()=>{LpRoomsUI.room().close()}')
    assert not h.errors and not g.errors, (h.errors, g.errors)
    h.context.close()
    g.context.close()
    print('Crew passed: both drivers keep the names, one press opens the same setup with the invite ready.', flush=True)


game = lib['GAME'].read_text(encoding='utf8')
hook = 'window.__offroad = {'
assert game.count(hook) == 1
with TemporaryDirectory(dir=lib['PUBLIC'].parent, prefix='.offroad-test-') as temp:
    fixture = Path(temp) / 'index.html'
    fixture.write_text(game.replace(hook, hook + 'test:{mpCheckAllFinished},'), encoding='utf8')
    with layout['local_relay'](fixture) as origin, sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', args=['--disable-renderer-backgrounding', '--mute-audio'])
        try:
            for name, part in (('solo', solo), ('duel', duel), ('crew', crew)):
                if args.only in (None, name):
                    part(browser, origin)
        finally:
            browser.close()
