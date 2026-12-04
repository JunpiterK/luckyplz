"""Real pointer captures and native top-layer ordering for the shared messenger launcher."""
import asyncio
import mimetypes
import unittest
from pathlib import Path
from urllib.parse import urlsplit

from playwright.async_api import Error, async_playwright, expect

SITE = 'https://luckyplz.test'
PUBLIC = Path(__file__).resolve().parents[1] / 'public'
FIXTURE = """<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{margin:0}.cover{position:fixed;inset:0;margin:0;width:100vw;height:100vh;max-width:none;max-height:none;
 padding:0;border:0;z-index:2147483647;background:#112}</style></head><body>
<div class="cover"></div><dialog id="last" class="cover"></dialog><dialog id="first" class="cover"></dialog>
<div id="game-tools" popover="manual" class="cover"></div><script src="/js/lpMessengerBar.js"></script></body></html>"""


class Launcher(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        asyncio.get_running_loop().set_debug(False)
        self.pw = await async_playwright().start()
        self.addAsyncCleanup(self.pw.stop)
        try:
            self.browser = await self.pw.chromium.launch(channel='chrome')
        except Error:
            self.browser = await self.pw.chromium.launch()
        self.addAsyncCleanup(self.browser.close)
        self.ctx = await self.browser.new_context(viewport={'width':390,'height':844}, is_mobile=True, has_touch=True, service_workers='block')
        self.addAsyncCleanup(self.ctx.close)
        self.page = await self.ctx.new_page()
        self.page.set_default_timeout(6500)
        await self.ctx.route('**/*',self.route)
        self.launcher = self.page.locator('#lpMessengerLauncher')
        self.sheet = self.page.locator('#lpMessengerSheet')
        self.cdp = await self.ctx.new_cdp_session(self.page)

    async def route(self, route):
        req = urlsplit(route.request.url)
        if req.netloc != 'luckyplz.test':
            await route.abort()
            return
        if req.path == '/fixture/':
            await route.fulfill(content_type='text/html',body=FIXTURE)
            return
        file = (PUBLIC / req.path.lstrip('/')).resolve()
        if file.is_dir():
            file = file/'index.html'
        if PUBLIC in file.parents and file.is_file():
            await route.fulfill(path=file, content_type=mimetypes.guess_type(file.name)[0] or 'application/octet-stream')
        else:
            await route.fulfill(status=404, body='')

    async def enter(self,path):
        await self.page.goto(SITE+path,wait_until='domcontentloaded')
        await self.launcher.locator('.lp-m-icon').wait_for()

    async def touch(self,kind,point=None):
        points = [{'x':point[0],'y':point[1],'id':1}] if point else []
        await self.cdp.send('Input.dispatchTouchEvent',dict(type=kind,touchPoints=points))

    async def center(self):
        rect=await self.launcher.bounding_box()
        return rect['x']+rect['width']/2,rect['y']+rect['height']/2

    async def drag(self,dest,cancel=False):
        await self.touch('touchStart',await self.center())
        await expect(self.launcher).to_have_attribute('data-dragging','true')
        await self.touch('touchMove',dest)
        await self.touch('touchCancel' if cancel else 'touchEnd')
        await expect(self.sheet).to_be_hidden()

    async def test_portrait_requires_fullscreen_then_restores_only_owned_screen(self):
        await self.enter('/fixture/')
        await self.page.set_viewport_size({'width':844,'height':390})
        await self.page.evaluate("""() => {
            window.locks=[];
            Object.defineProperty(screen.orientation,'lock',{configurable:true,value:async direction=>{
                locks.push(direction);
                if(!document.fullscreenElement) throw new DOMException('Fullscreen required','SecurityError');
            }});
            Object.defineProperty(screen.orientation,'unlock',{configurable:true,value:()=>locks.push('unlock')});
        }""")
        await self.launcher.tap()
        await self.page.wait_for_function("document.fullscreenElement && locks.join(',')==='portrait,portrait'")
        rect=await self.sheet.bounding_box()
        self.assertLess(rect['width'],rect['height'])
        await self.sheet.locator('.lp-m-tool').last.tap()
        await self.page.wait_for_function("!document.fullscreenElement && locks.at(-1)==='unlock'")
        # A game that was already fullscreen keeps that ownership on collapse.
        await self.page.evaluate("document.documentElement.requestFullscreen()")
        await self.launcher.tap()
        await expect(self.sheet).to_be_visible()
        await self.sheet.locator('.lp-m-tool').last.tap()
        self.assertTrue(await self.page.evaluate("!!document.fullscreenElement"))

    async def test_drag_capture_and_saved_position(self):
        await self.enter('/fixture/')
        await self.page.evaluate("""()=>{window.leaks=[]; for(const type of ['click','pointerdown','touchstart','pointerup','touchend'])
            document.addEventListener(type,()=>leaks.push(type),true)}""")
        target=(93,276)
        await self.drag(target)
        x,y=await self.center()
        self.assertAlmostEqual(x,target[0],delta=2)
        self.assertAlmostEqual(y,target[1],delta=2)
        self.assertEqual(await self.page.evaluate('leaks'),[])
        await self.page.reload()
        await self.launcher.locator('.lp-m-icon').wait_for()
        await self.page.wait_for_function("""()=>Math.abs(document.querySelector('#lpMessengerLauncher').getBoundingClientRect().x-70)<2""")
        await self.drag((260,603),cancel=True)
        await self.page.wait_for_function("""()=>Math.abs(document.querySelector('#lpMessengerLauncher').getBoundingClientRect().x-70)<2""")
        await self.drag((0,0))
        self.assertGreaterEqual((await self.launcher.bounding_box())['x'],7)
        self.assertGreaterEqual((await self.launcher.bounding_box())['y'],7)
        await self.page.set_viewport_size(dict(width=844,height=390))
        await self.page.wait_for_function("""()=>document.querySelector('#lpMessengerLauncher').getBoundingClientRect().x>730""")
        await self.drag((321,183))
        await self.page.set_viewport_size(dict(width=390,height=844))
        await self.page.wait_for_function("""()=>document.querySelector('#lpMessengerLauncher').getBoundingClientRect().x<16""")
        await self.launcher.tap()
        await expect(self.sheet).to_be_visible()
        await self.sheet.locator('.lp-m-tool').last.tap()
        await expect(self.sheet).to_be_hidden()
        # Keyboard users can reposition the launcher and open it with Enter.
        await self.launcher.focus()
        before=await self.center()
        await self.page.keyboard.press('ArrowRight')
        after=await self.center()
        self.assertAlmostEqual(after[0]-before[0],16,delta=2)
        await self.page.keyboard.press('Enter')
        await expect(self.sheet).to_be_visible()

    async def test_above_popovers_modals_and_dynamic_removal(self):
        await self.enter('/fixture/')
        hit="""() => { const l=document.querySelector('#lpMessengerLauncher'),r=l.getBoundingClientRect();
            return l.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)); }"""
        await self.page.evaluate("document.querySelector('#game-tools').showPopover()")
        await self.page.wait_for_function(hit)
        await self.page.evaluate("document.querySelector('#first').showModal()")
        await expect(self.page.locator('#first > #lpMessengerLauncher')).to_be_visible()
        await self.page.evaluate("document.querySelector('#last').showModal()")
        await expect(self.page.locator('#last > #lpMessengerLauncher')).to_be_visible()
        await self.page.wait_for_function(hit)
        await self.launcher.tap()
        await expect(self.sheet).to_be_visible()
        await self.sheet.locator('.lp-m-tool').last.tap()
        await expect(self.page.locator('#last:modal > #lpMessengerLauncher')).to_be_visible()
        await self.page.evaluate("document.querySelector('#last').remove()")
        await expect(self.page.locator('#first:modal > #lpMessengerLauncher')).to_be_visible()
        await self.page.evaluate("document.querySelector('#first').close()")
        await expect(self.page.locator('html > #lpMessengerLauncher')).to_be_visible()
        await self.page.wait_for_function(hit)
        # Fullscreen is itself a top-layer entry, even when the target is not <html>.
        await self.page.evaluate("document.body.requestFullscreen()")
        await expect(self.page.locator('body:fullscreen > #lpMessengerLauncher')).to_be_visible()
        await self.page.wait_for_function(hit)
        await self.page.evaluate('document.exitFullscreen()')
        await expect(self.page.locator('html > #lpMessengerLauncher')).to_be_visible()

    async def test_real_and_emulated_landscape(self):
        for path in ('/games/offroad/','/games/mahjong-solitaire/'):
            with self.subTest(path=path):
                await self.page.set_viewport_size(dict(width=390,height=844))
                if path=='/games/mahjong-solitaire/':
                    await self.page.add_init_script("localStorage.setItem('lp_mjs_set',JSON.stringify({vl:true}))")
                await self.enter(path)
                await self.page.wait_for_function("""()=>getComputedStyle(document.querySelector('#lpMessengerLauncher'))
                    .getPropertyValue('--lp-m-turn')==='90deg' && document.querySelector('.lp-m-icon').getBoundingClientRect().height>document.querySelector('.lp-m-icon').getBoundingClientRect().width""")
                icon=await self.launcher.locator('.lp-m-icon').bounding_box()
                self.assertGreater(icon['height'],icon['width'])
                if path=='/games/offroad/':
                    await self.drag((165,528))
                    await self.launcher.tap()
                    await expect(self.sheet).to_be_visible()
                    await self.page.wait_for_function("""()=>document.querySelector('#lpMessengerSheet').getBoundingClientRect().width===390""")
                    await self.sheet.locator('.lp-m-tool').last.tap()
                await self.page.set_viewport_size(dict(width=844,height=390))
                await self.page.wait_for_function("""()=>getComputedStyle(document.querySelector('#lpMessengerLauncher'))
                    .getPropertyValue('--lp-m-turn')==='0deg' && document.querySelector('.lp-m-icon').getBoundingClientRect().width>document.querySelector('.lp-m-icon').getBoundingClientRect().height""")
                icon=await self.launcher.locator('.lp-m-icon').bounding_box()
                self.assertGreater(icon['width'],icon['height'])
                if path=='/games/offroad/':
                    x,y=await self.center()
                    self.assertAlmostEqual(x,528,delta=3)
                    self.assertAlmostEqual(y,390-165,delta=3)


if __name__ == '__main__':
    unittest.main()
