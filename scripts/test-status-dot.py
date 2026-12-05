"""The own-status indicator must be neutral ("unknown"), never "online", when get_my_profile() cannot be read.

    SHOT_DIR=<dir> python scripts/test-status-dot.py

Real code: supabase-js, supabase-config.js, lpSocial/lpPresence/lpInvite/lpNotify, lpMessengerBar.js (the status picker in
the messenger sheet header) and the real /messages/ page (its own picker in the sidebar header). The Supabase host is the
PostgREST emulator from test-hidden-reads.py with get_my_profile answering 57014 (statement timeout) for every call.
Viewports: 360x740 phone and 1280x800 desktop. Screenshots go to $SHOT_DIR (default: system temp).
"""
import os
import re
import runpy
import sys
import tempfile
import unittest
from pathlib import Path

from playwright.sync_api import expect

H = runpy.run_path(str(Path(__file__).with_name('test-hidden-reads.py')))
Base, Fixture, ORIGIN = H['Base'], H['Fixture'], H['ORIGIN']
SHOTS = Path(os.environ.get('SHOT_DIR') or tempfile.gettempdir())
SIZES = {'phone-360x740': (360, 740, True), 'desktop-1280x800': (1280, 800, False)}


def rgb(css):
    return tuple(int(float(x)) for x in re.findall(r'[\d.]+', css)[:3])


def luminance(c):
    def lin(v):
        v /= 255
        return v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4
    r, g, b = (lin(v) for v in c)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contrast(a, b):
    la, lb = sorted((luminance(a), luminance(b)), reverse=True)
    return (la + 0.05) / (lb + 0.05)


def overlap(a, b):
    return not (a['x'] + a['width'] <= b['x'] or b['x'] + b['width'] <= a['x'] or a['y'] + a['height'] <= b['y'] or b['y'] + b['height'] <= a['y'])


class StatusDot(Base):
    def unreadable(self, name):
        w, h, mobile = SIZES[name]
        f = self.fx(status='online', size=(w, h), mobile=mobile)
        f.rpc_fail = True
        return f

    def test_messenger_sheet_picker_shows_unknown(self):
        for name in SIZES:
            with self.subTest(name):
                f = self.unreadable(name)
                f.open_site('/__panel/')
                f.page.wait_for_function("window.LpPresence&&LpPresence.getMyStatus()==='unknown'")
                f.page.wait_for_function("window.LpMessengerPanel")
                f.page.locator('#lpMessengerLauncher').click()
                button = f.page.locator('#lpMessengerStatus')
                expect(button).to_be_visible()
                dot = button.locator('.lp-m-dot')
                self.assertEqual(dot.get_attribute('data-status'), 'unknown')
                online = f.page.evaluate("(()=>{const d=document.createElement('span');d.className='lp-m-dot';d.dataset.status='online';document.querySelector('#lpMessengerSheet').append(d);const c=getComputedStyle(d).backgroundColor;d.remove();return c})()")
                shown = f.page.evaluate("getComputedStyle(document.querySelector('#lpMessengerStatus .lp-m-dot')).backgroundColor")
                self.assertNotEqual(shown, online, 'unknown is drawn in the "online" colour')
                sr, sg, sb = rgb(shown)
                self.assertLess(sg - max(sr, sb), 40, 'unknown dot is not neutral (green-dominant): ' + shown)
                self.assertEqual(button.locator('.lp-m-mystatus-text').inner_text(), '…')
                self.assertIn('…', button.get_attribute('title'))
                # nothing in the menu claims to be the current status
                button.click()
                items = f.page.locator('#lpMessengerStatusMenu .lp-m-statusitem')
                self.assertEqual([items.nth(i).get_attribute('aria-checked') for i in range(items.count())], ['false'] * 3)
                # geometry: inside the viewport, not overlapping its header neighbours, text not clipped
                vp = f.page.viewport_size
                box = button.bounding_box()
                self.assertTrue(0 <= box['x'] and box['x'] + box['width'] <= vp['width'] and 0 <= box['y'] and box['y'] + box['height'] <= vp['height'], box)
                for sel in ('#lpMessengerMaximize', '.lp-m-head .lp-m-tool:last-child', '.lp-m-title'):
                    other = f.page.locator(sel).first
                    if other.count() and other.is_visible():
                        ob = other.bounding_box()
                        self.assertFalse(overlap(box, ob), 'status button overlaps %s: %s vs %s' % (sel, box, ob))
                menu = f.page.locator('#lpMessengerStatusMenu').bounding_box()
                self.assertTrue(menu['x'] >= 0 and menu['x'] + menu['width'] <= vp['width'], 'menu leaves the viewport: %s' % menu)
                f.page.mouse.move(2, 2)
                f.page.wait_for_timeout(250)
                head_bg = rgb(f.page.evaluate("getComputedStyle(document.querySelector('#lpMessengerSheet .lp-m-head')).backgroundColor") or 'rgb(16,28,43)')
                btn_bg = rgb(f.page.evaluate("getComputedStyle(document.querySelector('#lpMessengerStatus')).backgroundColor"))
                txt = rgb(f.page.evaluate("getComputedStyle(document.querySelector('#lpMessengerStatus .lp-m-mystatus-text')).color"))
                print('    [%s] panel: dot %s on button bg %s -> %.2f:1; label %s on %s -> %.2f:1; button %dx%d' % (
                    name, shown, btn_bg, contrast(rgb(shown), btn_bg), txt, btn_bg, contrast(txt, btn_bg), box['width'], box['height']))
                path = SHOTS / ('status-dot-panel-%s.png' % name)
                f.page.screenshot(path=str(path))
                print('    screenshot:', path)
                self.assertClean(f)

    def test_messages_page_picker_shows_unknown(self):
        for name in SIZES:
            with self.subTest(name):
                f = self.unreadable(name)
                # /messages/ boots from the (fresh) profile cache; without it a failing get_my_profile sends the member to
                # /auth/setup/ (see test-hidden-reads.py: test_messages_page_profile_read_failure_does_not_open_setup)
                f.ctx.add_init_script(
                    "try{localStorage.setItem('lp_profile_cache_v1',JSON.stringify({userId:%r,savedAt:Date.now(),profile:"
                    "{id:%r,nickname:'BlueFox',battle_tag:'BlueFox#100001',profile_complete:true}}))}catch(_){}" % (H['A'], H['A']))
                f.open_site('/messages/')
                f.page.wait_for_function("window.LpPresence&&LpPresence.getMyStatus()==='unknown'")
                f.page.wait_for_function("getComputedStyle(document.getElementById('app')).display!=='none'")
                button = f.page.locator('#statusBtn')
                expect(button).to_be_visible()
                f.page.wait_for_function("document.getElementById('statusBtn').classList.contains('unknown')")
                classes = button.get_attribute('class').split()
                self.assertNotIn('online', classes)
                shown = f.page.evaluate("getComputedStyle(document.querySelector('#statusBtn .sd')).backgroundColor")
                sr, sg, sb = rgb(shown)
                self.assertLess(sg - max(sr, sb), 40, 'unknown dot is not neutral: ' + shown)
                box = button.bounding_box()
                vp = f.page.viewport_size
                self.assertTrue(box['x'] >= 0 and box['x'] + box['width'] <= vp['width'], box)
                for sel in ('#newGroupBtn', '#addFriendBtn', '#sidebarTitle'):
                    other = f.page.locator(sel)
                    if other.is_visible():
                        self.assertFalse(overlap(box, other.bounding_box()), 'status button overlaps ' + sel)
                label = f.page.locator('#statusBtnLabel').inner_text() if f.page.locator('#statusBtnLabel').is_visible() else '(hidden on this width)'
                print('    [%s] /messages/: classes=%s dot=%s label=%r button %dx%d' % (name, classes, shown, label, box['width'], box['height']))
                hdr_bg = rgb(f.page.evaluate("getComputedStyle(document.querySelector('.msg-header')).backgroundColor"))
                print('    [%s] /messages/: dot %s on header bg %s -> %.2f:1 (the button background is translucent white)' % (name, shown, hdr_bg, contrast(rgb(shown), hdr_bg)))
                f.page.mouse.move(2, 2)
                path = SHOTS / ('status-dot-messages-%s.png' % name)
                f.page.locator('.msg-header').screenshot(path=str(SHOTS / ('status-dot-messages-header-%s.png' % name)))
                button.click()
                f.page.wait_for_timeout(500)
                f.page.screenshot(path=str(path))
                print('    screenshot:', path)
                self.assertClean(f)


if __name__ == '__main__':
    unittest.main(verbosity=2)
