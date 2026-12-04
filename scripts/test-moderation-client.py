"""Client-side moderation behaviour: soft multiplayer-suspension gate, notice placement, report dialog.

Supabase is a local fixture (my_sanctions answers from the page); no database is touched.
"""
from pathlib import Path
import runpy

from playwright.sync_api import sync_playwright, expect


local_relay = runpy.run_path(str(Path(__file__).with_name('test-offroad-room-layout.py')))['local_relay']

SUSPENDED = {'ok': True, 'notices': [], 'active': [
    {'id': 's1', 'kind': 'mp_suspend', 'reason': 'x', 'ends_at': '2099-01-01T00:00:00Z'}]}
NOTICE = {'ok': True, 'active': [], 'notices': [{'id': 'n1', 'kind': 'warning', 'reason': 'be nice'}]}

SETUP = """async state=>{
  window.__rpcCalls=[];
  const sb=getSupabase();
  sb.auth.getSession=async()=>({data:{session:window.__signedIn?{user:{id:'00000000-0000-4000-8000-000000000001'}}:null}});
  sb.rpc=async(name)=>{window.__rpcCalls.push(name);
    if(name==='my_sanctions')return window.__missing?{error:{code:'PGRST202',message:'Could not find the function'}}:{data:state};
    if(name==='acknowledge_sanction'){window.__acked=true;return {data:{ok:true}}}
    return {data:{ok:true}};};
  window.__signedIn=true;
}"""


def run():
    errors = []
    with local_relay() as origin, sync_playwright() as pw:
        try:
            browser = pw.chromium.launch(channel='chrome', args=['--mute-audio'])
        except Exception:
            browser = pw.chromium.launch(args=['--mute-audio'])
        try:
            ctx = browser.new_context(viewport={'width': 844, 'height': 390})
            ctx.route('https://**/*', lambda route: route.abort())
            page = ctx.new_page()
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.goto(origin + '/games/offroad/?lang=en', wait_until='domcontentloaded')
            page.wait_for_function('window.LpRoomsUI && window.LpRooms && window.getSupabase')
            page.evaluate("""()=>new Promise((ok,no)=>{const s=document.createElement('script');s.src='/js/lpModeration.js';s.onload=ok;s.onerror=no;document.head.appendChild(s)})""")

            # 1. suspended + signed in: create / join / finder refuse with the localized reason
            page.evaluate(SETUP, SUSPENDED)
            # RPC missing (before the migration): nothing is gated
            page.evaluate("localStorage.setItem('sb-test-auth-token','{}')")
            page.evaluate("window.__missing=true")
            page.evaluate("LpModeration.sanctions({force:true})")
            opened = page.evaluate("(()=>{LpRoomsUI.openJoin({gameId:'offroad'});return document.querySelectorAll('.lpr-sheet').length})()")
            assert opened == 1 and page.locator('.lpr-toast').count() == 0, 'gated although my_sanctions is missing'
            page.evaluate("document.querySelectorAll('.lpr-bd').forEach(n=>n.remove())")

            page.evaluate("window.__missing=false")
            page.evaluate("localStorage.setItem('sb-test-auth-token','{}')")
            page.evaluate("LpModeration.sanctions({force:true})")
            for call in ("LpRoomsUI.openCreate({gameId:'offroad'})", "LpRoomsUI.openJoin({gameId:'offroad'})",
                         "LpRoomsUI.openBrowse({gameId:'offroad'})"):
                page.evaluate(call)
                expect(page.locator('.lpr-toast')).to_contain_text('Multiplayer is off until')
                assert page.locator('.lpr-sheet').count() == 0, call
                page.evaluate("document.querySelectorAll('.lpr-toast').forEach(n=>n.remove())")

            # anonymous (no session key): never gated, even with a stale cache
            page.evaluate("localStorage.removeItem('sb-test-auth-token')")
            opened = page.evaluate("(()=>{LpRoomsUI.openJoin({gameId:'offroad'});return document.querySelectorAll('.lpr-sheet').length})()")
            assert opened == 1 and page.locator('.lpr-toast').count() == 0, 'guest was gated'
            page.evaluate("document.querySelectorAll('.lpr-bd').forEach(n=>n.remove())")

            # 2. notice inside an open modal messenger dialog is clickable (not inert)
            page.evaluate(SETUP, NOTICE)
            page.evaluate("""()=>{const d=document.createElement('dialog');d.id='lpMessengerSheet';
              d.innerHTML='<button id=dummy>x</button>';document.body.appendChild(d);d.showModal()}""")
            page.evaluate("LpModeration.sanctions({force:true}).then(()=>LpModeration.notice())")
            assert page.evaluate("!!document.getElementById('lpmod-notice').closest('dialog#lpMessengerSheet')")
            page.locator('#lpmod-notice button').click(timeout=3000)
            assert page.evaluate('window.__acked') is True
            page.evaluate("document.getElementById('lpMessengerSheet').close();document.getElementById('lpMessengerSheet').remove()")

            # 3. report dialog parent follows fullscreen; 5. signed out never shows the form, link opens a new tab in a game
            page.evaluate("""()=>{window.__fs=document.createElement('div');document.body.appendChild(window.__fs);
              Object.defineProperty(document,'fullscreenElement',{configurable:true,get:()=>window.__fs})}""")
            page.evaluate("window.__signedIn=false")
            page.evaluate("void LpModeration.report({userId:'00000000-0000-4000-8000-000000000002',name:'Bob',context:{source:'room'}})")
            dlg = page.locator('dialog.lpmod-dlg')
            expect(dlg).to_be_visible()
            assert page.evaluate("document.querySelector('dialog.lpmod-dlg').parentNode===window.__fs")
            assert dlg.locator('textarea').count() == 0
            link = dlg.locator('a.lpmod-btn')
            expect(link).to_have_attribute('target', '_blank')
            dlg.locator('button', has_text='Close').click()
            expect(dlg).to_have_count(0)

            # 4. Escape closes only the report dialog, not the room sheet beneath it
            page.evaluate("window.__signedIn=true")
            page.evaluate("window.__rec=LpRoomsUI.sheet({title:'Member',body:'x'})")
            page.evaluate("void LpModeration.report({userId:'00000000-0000-4000-8000-000000000002',name:'Bob',context:{source:'room'}})")
            expect(dlg).to_be_visible()
            expect(dlg.locator('textarea')).to_be_visible()
            page.keyboard.press('Escape')
            expect(dlg).to_have_count(0)
            assert page.locator('.lpr-sheet').count() == 1, 'room sheet closed by the same Escape'
            page.keyboard.press('Escape')
            expect(page.locator('.lpr-sheet')).to_have_count(0)
        finally:
            try:
                ctx.close()
                browser.close()
            except Exception:
                pass
    assert not errors, errors
    print('Passed suspension gate (create/join/finder, guest, missing RPC), notice in modal, report dialog host/sign-in/Escape.')


if __name__ == '__main__':
    run()
