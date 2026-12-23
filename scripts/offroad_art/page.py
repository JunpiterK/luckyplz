"""그림 굽기 공용: 실제 게임 페이지를 메모리에서만 고쳐 띄운다(게임 파일은 안 건드린다).
화풍 엔진은 docs/offroad_graphics/lab/gfx.js, 고른 화풍은 1번 '선명한 한낮'."""
import functools
import json
import runpy
import threading
from contextlib import contextmanager
from http.server import ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
LAB = ROOT / 'docs/offroad_graphics/lab'
base = runpy.run_path(str(ROOT / 'scripts/test-offroad-trucks.py'))
PUBLIC, GAME = base['PUBLIC'], base['GAME']
HOOK = 'window.__offroad = {'


@contextmanager
def game(expose, patch=None, extra='', size=(1280, 720)):
    """expose = window.lab 에 내놓을 게임 안 이름들. patch(src) 로 원문을 더 고칠 수 있다."""
    src = GAME.read_text('utf8').replace('\r\n', '\n')
    if patch:
        src = patch(src)
    assert src.count(HOOK) == 1
    engine = 'var GFX;' + (LAB / 'gfx.js').read_text('utf8').replace('const GFX=(()=>{', 'GFX=(()=>{', 1)
    src = src.replace(HOOK, engine + '\nwindow.lab={GFX,' + expose + '};\n' + extra + '\n' + HOOK)
    server = ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(base['LocalFiles'], directory=str(PUBLIC)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    origin = 'http://127.0.0.1:%d' % server.server_port
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel='chrome', args=['--mute-audio', '--disable-renderer-backgrounding'])
            page = browser.new_page(viewport={'width': size[0], 'height': size[1]})
            page.set_default_timeout(170000)
            page.errors = []
            page.on('pageerror', lambda e: page.errors.append(str(e)))

            def route(r):
                url = r.request.url
                if url.split('?')[0].endswith('/games/offroad/'):
                    r.fulfill(body=src, content_type='text/html; charset=utf-8')
                elif url.startswith(origin):
                    r.continue_()
                else:
                    r.abort()
            page.route('**/*', route)
            page.goto(origin + '/games/offroad/', wait_until='load')
            page.wait_for_function('!!window.lab')
            page.add_script_tag(content=(LAB / 'variants.js').read_text('utf8'))
            yield page
            page.goto('about:blank')
            browser.close()
    finally:
        server.shutdown()
