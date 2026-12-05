"""Mobile Chromium integration test. Install playwright, Pillow and zxing-cpp<3.

The game, invitation router, QR image and guests all use an isolated local relay.
"""
from contextlib import contextmanager
from io import BytesIO
from pathlib import Path
import json
import socket
import subprocess
from urllib.parse import urlsplit

from PIL import Image
from playwright.sync_api import sync_playwright
import zxingcpp

ROOT = Path(__file__).resolve().parents[1]
MEMBER = 'window.__bv2 && __bv2.room && __bv2.room.me.pid'
PLAYING = 'window.__bv2 && __bv2.dbg().run?.ready && !__bv2.dbg().run.bad'
ROOM_SCRIPTS = {('/js/' + f): (ROOT / 'public/js' / f).read_bytes() for f in
                ('lpRoomsCore.js', 'lpRoomsUI.js', 'lpGames.js', 'lpFair.js')}


@contextmanager
def local_relay():
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        port = sock.getsockname()[1]
    program = """
        import {startRelay, ROOT} from './scripts/mp/relay.mjs';
        import path from 'node:path';
        const r = await startRelay({port: Number(process.argv[1])});
        r.pageFor = p => p === '/games/bingo/' ? path.join(ROOT, 'public/games/bingo/index.html')
            : p === '/lobby/' || p.startsWith('/r/') ? path.join(ROOT, 'public/lobby/index.html') : null;
        console.log(r.base);
    """
    with subprocess.Popen(['node', '--input-type=module', '-e', program, str(port)],
                          cwd=ROOT, stdout=subprocess.PIPE, text=True) as proc:
        try:
            origin = proc.stdout.readline().strip()
            assert origin.startswith('http://127.0.0.1:'), origin
            yield origin
        finally:
            proc.terminate()


def visit(browser, origin, nickname, url):
    ctx = browser.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True,
                              has_touch=True, device_scale_factor=2, reduced_motion='reduce')
    def local_request(route):
        if not route.request.url.startswith(origin + '/'):
            return route.abort()
        source = ROOM_SCRIPTS.get(urlsplit(route.request.url).path)
        if source is not None:
            return route.fulfill(body=source, content_type='application/javascript; charset=UTF-8')
        return route.continue_()
    ctx.route('**/*', local_request)
    ctx.add_init_script("""(name => {
        localStorage.setItem('luckyplz_lang','en');
        if (name) localStorage.setItem('lp_profile', JSON.stringify({nick:name,av:0,v:1}));
    })(""" + json.dumps(nickname) + """)""")
    pg = ctx.new_page()
    pg.set_default_timeout(18000)
    pg.goto(url, wait_until='domcontentloaded')
    return pg


def identity(page):
    return page.evaluate('({pid:__bv2.room.me.pid, round:__bv2.dbg().run.id, grid:__bv2.myCard()?.grid || null})')


def wait_playing(page, timeout=35000):
    try:
        page.wait_for_function(PLAYING, timeout=timeout)
    except Exception:
        print(page.url.split('#')[0], page.evaluate("({room:window.__bv2?.room?.code, state:window.__bv2?.dbg(), message:document.querySelector('.lpr-card,.lpr-sheet')?.textContent})"), flush=True)
        raise


def run(browser, origin):
    game = origin + '/games/bingo/'
    host = visit(browser, origin, 'Caller', game)
    host.locator('#bingoCreateRoom').click()
    capacity = host.locator('.lpr-create-sheet select')
    assert capacity.input_value() == '50'
    assert capacity.locator('option').evaluate_all('options=>options.map(o=>o.value)') == ['30', '50', '100']
    capacity.select_option('100')
    host.locator('.lpr-create-sheet .go').click()
    host.wait_for_function(MEMBER)
    assert host.evaluate('__bv2.room.state().roomMax') == 100
    code = host.evaluate('__bv2.room.code')
    host.evaluate('LpRoomsUI.openInvite(__bv2.room)')
    sheet = host.locator('.lpr-invite-sheet')
    qr = sheet.locator('.lpr-qr svg')
    qr.wait_for()
    decoded = zxingcpp.read_barcode(Image.open(BytesIO(qr.screenshot())))
    link = sheet.locator('input[readonly]').input_value()
    assert decoded and decoded.text == link, 'QR should encode the displayed invitation exactly'
    assert link.startswith(origin + '/'), link
    print('Decoded the rendered invitation QR.', flush=True)
    close = sheet.locator('.lpr-x')
    if close.count():
        close.click()
    if sheet.is_visible():
        host.keyboard.press('Escape')
    link_guest = visit(browser, origin, 'SharedLink', link)
    qr_guest = visit(browser, origin, 'ScannedQR', decoded.text)
    code_guest = visit(browser, origin, '', game)
    code_guest.locator('#bingoJoinCode').click()
    join = code_guest.locator('.lpr-join-sheet')
    join.locator('.lpr-cells input').fill(code[:3] + '-' + code[3:])
    join.locator('input.lpr-in').fill('TypedCode')
    join.locator('button.pri.wide').click()
    pages = [host, link_guest, qr_guest, code_guest]
    for page in pages:
        page.wait_for_function('window.__bv2?.room?.roster().length === 4')
    print('Link, scanned QR and formatted code joined one room.', flush=True)

    host.locator('.variant-chip[data-size="4"]').click()
    early_context = link_guest.context
    early_pid = link_guest.evaluate('__bv2.room.me.pid')
    # Let the browser's departure notification reach the host before closing its document.
    link_guest.evaluate("window.dispatchEvent(new Event('pagehide'))")
    host.wait_for_function("p=>__bv2.room.roster().some(m=>m.p===p && m.c==='off')", arg=early_pid)
    link_guest.close()
    host.locator('#startBtn').click()
    for page in [host, qr_guest, code_guest]:
        wait_playing(page)
    late = early_context.new_page()
    late.goto(link, wait_until='domcontentloaded')
    wait_playing(late)
    early_card = identity(late)
    assert early_card['pid'] == early_pid and len(early_card['grid']) == 4
    print('A guest disconnected at round start received their reserved card.', flush=True)
    card = identity(qr_guest)
    assert len(card['grid']) == 4
    # Closing the entire tab also clears its sessionStorage. Its context keeps IndexedDB.
    guest_context = qr_guest.context
    qr_guest.close()
    for _ in range(2):
        host.evaluate('__bv2.hostCall()')
    host.wait_for_function('__bv2.dbg().cs === 2')
    resumed = guest_context.new_page()
    resumed.goto(decoded.text, wait_until='domcontentloaded')
    wait_playing(resumed)
    resumed.wait_for_function('__bv2.dbg().cs === 2 && __bv2.dbg().run.shown === 2', timeout=25000)
    assert identity(resumed) == card
    host_card = identity(host)
    host.reload(wait_until='domcontentloaded')
    wait_playing(host)
    assert identity(host) == host_card
    assert host.evaluate('__bv2.room.isHost && __bv2.dbg().cs === 2 && __bv2.room.state().roomMax === 100')
    host.evaluate('__bv2.hostCall()')
    resumed.wait_for_function('__bv2.dbg().cs === 3')
    # A reopened attendee may arrive before a suspended caller can answer.
    host_context = host.context
    host.close()
    resumed.reload(wait_until='domcontentloaded')
    resumed.wait_for_timeout(11000)
    host = host_context.new_page()
    host.goto(game, wait_until='domcontentloaded')
    wait_playing(host)
    wait_playing(resumed, timeout=60000)
    assert identity(host) == host_card and identity(resumed) == card
    assert host.evaluate('__bv2.room.isHost && __bv2.dbg().cs === 3 && __bv2.room.state().roomMax === 100')
    for _ in range(40):
        if host.evaluate('__bv2.dbg().end'):
            break
        host.evaluate('__bv2.hostCall()')
    assert host.evaluate('!!__bv2.dbg().end'), 'Round must reach a winner'
    resumed.reload(wait_until='domcontentloaded')
    resumed.wait_for_function('window.__bv2?.dbg().ended && __bv2.lastCert', timeout=45000)
    assert identity(resumed) == card
    assert resumed.evaluate('__bv2.dbg().run.ok && __bv2.dbg().w.length > 0')
    assert resumed.evaluate('__bv2.dbg().run.calls') == host.evaluate('__bv2.dbg().run.calls')
    print('Guest tab closure, host reload, concurrent closures and final standings recovered.', flush=True)


if __name__ == '__main__':
    with local_relay() as local, sync_playwright() as pw:
        try:
            browser = pw.chromium.launch(channel='chrome', args=['--mute-audio'])
        except Exception:
            browser = pw.chromium.launch(args=['--mute-audio'])
        try:
            run(browser, local)
        finally:
            browser.close()
