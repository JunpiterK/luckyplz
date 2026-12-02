"""Exercise Offroad's landscape room UI. Uses an unlisted, temporary room for two browsers.

Local static files by default. --live uses the production site. --screens DIR saves previews.
"""
import argparse
import functools
import runpy
import threading
from http.server import ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright

lib = runpy.run_path(str(Path(__file__).with_name('test-offroad-trucks.py')))
sizes = [(844, 390), (640, 320), (390, 844), (1280, 720)]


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


def run(pw, origin, screens):
    try:
        b = pw.chromium.launch(channel='chrome', args=['--mute-audio', '--disable-background-timer-throttling'])
    except Exception:
        b = pw.chromium.launch(args=['--mute-audio', '--disable-background-timer-throttling'])
    errors = []
    def visit(lang):
        c = b.new_context(viewport=dict(width=844,height=390), is_mobile=True, has_touch=True, locale=lang)
        p = c.new_page()
        p.set_default_timeout(18000)
        p.on('pageerror',lambda e: errors.append(str(e)))
        p.goto(origin+'/games/offroad/?lang='+lang,wait_until='domcontentloaded')
        p.wait_for_function('!!window.__offroad')
        return p
    h, g = visit('ko'), visit('en')
    def shot(p,name):
        if screens:
            screens.mkdir(parents=True,exist_ok=True)
            p.screenshot(path=str(screens/(name+'.png')))
    try:
        for w,height in sizes:
            resize(h,w,height)
            visible(h,['#btnMpCreate','#btnMpJoin','#browseRooms','#btnSoloStart'])
            if w==844: shot(h,'room-menu')
            h.click('#btnMpCreate')
            h.select_option('#roomAccess','named')
            visible(h,['#roomAccess','#roomRule','#roomTitle','#roomPin','#roomContinue','.room-close'])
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
                '.lpr-body .lpr-m','.lpr-chat-in','.lpr-ft>.wide','#btnMpVeh','#btnMpTour']+
                [f'.lpr-settings select[data-key="{k}"]' for k in ['rule','botLevel','mode','course','laps','bots']])
            h.click('.lpr-emotes summary')
            visible(h,['.lpr-emotes button:first-child','.lpr-emotes button:last-child'])
            h.click('.lpr-emotes button:last-child')
            h.locator('.lpr-tools button').nth(1).click()
            h.wait_for_selector('.lpr-qr svg')
            visible(h,['.lpr-qr svg','.lpr-invite-sheet .pri','.lpr-link input','.lpr-invite-sheet .lpr-x'])
            if w==844: shot(h,'room-invite')
            h.click('.lpr-invite-sheet .lpr-x')
            h.click('#btnMpVeh')
            visible(h,['#mpVehGrid button','#mpCourseGrid button','#btnMpCfgDone'])
            assert h.locator('#mpCourseGrid .c-item').first.evaluate("e=>e.offsetHeight>=100 && e.querySelector('.ci-map').offsetHeight>=60")
            if w==844: shot(h,'room-garage')
            h.click('#btnMpCfgDone')
            h.click('#btnMpTour')
            visible(h,['#mpPresets button','#mpCourseGrid button','#btnMpCfgDone'])
            h.click('#btnMpCfgDone')
        resize(h,844,390)
        h.select_option('.lpr-field select[data-key="course"]',index=2)
        g.click('#btnMpJoin')
        g.locator('.lpr-cells input').fill(code)
        g.locator('.lpr-prof input').fill('Guest')
        g.locator('.lpr-join-sheet .pri').click()
        g.wait_for_selector('.lpr-settings select:disabled')
        h.wait_for_function("document.querySelectorAll('.lpr-body .lpr-m').length===2")
        assert g.locator('.lpr-settings select:disabled').count()==6
        assert g.locator('.lpr-field select[data-key="course"]').input_value()=='2'
        assert '03' in g.locator('.lpr-field select[data-key="course"] option:checked').inner_text()
        h.select_option('.lpr-field select[data-key="rule"]',index=1)
        g.wait_for_function("document.querySelector('[data-key=rule]').selectedIndex===1")
        g.fill('.lpr-chat-in','Ready to race')
        g.locator('.lpr-chat-form button').click()
        h.locator('.lpr-chat-log').get_by_text('Ready to race').wait_for()
        g.locator('.lpr-ft > .wide').click()
        h.wait_for_function("!document.querySelector('.lpr-ft>.go').disabled")
        shot(h,'room-lobby')
        h.click('.lpr-tools button:last-child')
        visible(h,['.lpr-manage-sheet .danger','.lpr-manage-sheet .lpr-x'])
        h.click('.lpr-manage-sheet .lpr-x')
        h.click('.lpr-ft>.go')
        for p in (h,g):p.wait_for_function("__offroad.G.screen==='race'")
        assert not errors,errors
        print('Hidden room, QR, garage, host settings, late join, chat, ready and race start passed.',flush=True)
    finally:
        try: h.evaluate('()=>window.LpRoomsUI?.room()?.close()')
        finally: b.close()


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--live',action='store_true')
    parser.add_argument('--screens',type=Path)
    args=parser.parse_args()
    server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(lib['LocalFiles'],directory=str(lib['PUBLIC'])))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    try:
        with sync_playwright() as pw:
            run(pw,'https://luckyplz.com' if args.live else 'http://127.0.0.1:'+str(server.server_port),args.screens)
    finally: server.shutdown()
