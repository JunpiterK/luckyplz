"""Local browser checks for shared friends and cross-game invite handoff.

Uses the production social and invite scripts with a disposable in-memory
transport/room. No account, room or invitation is created on the live site.
Run with python scripts/test-crossgame-friends.py.
"""
import json
from pathlib import Path
import unittest
from urllib.parse import urlsplit

from playwright.sync_api import Error, expect, sync_playwright


PUBLIC = Path(__file__).resolve().parents[1] / "public"
ORIGIN = "https://luckyplz.test"
KEY = "abcdefghijklmnopqrstuv.abcdefghijklmnopqrstuv"
DEST = ORIGIN + "/r/K7M2QX?g=reversi#k=" + KEY
HOST, FRIEND = "host-fixture", "friend-fixture"

HARNESS = """
let room = null, callback = null;
function userId(){return sessionStorage.getItem('uid');}
async function getUser(){return userId() ? {id:userId()} : null;}
async function getSession(){return userId() ? {user:{id:userId()},access_token:'token-'+userId()} : null;}
function isMissingProfileColumn(){return false;}
function getSupabase(){return {
 auth:{onAuthStateChange(){}},
 from(table){
    const data=table==='friendships'?[{user_a:'host-fixture',user_b:'friend-fixture',status:'accepted'}]:
        table==='profiles'?[{id:'friend-fixture',nickname:'Racer',battle_tag:'PixelFox#100002',profile_complete:true}]:[];
    return {select(){return this},eq(){return this},gte(){return this},order(){return this},
        limit(){return Promise.resolve({data})},in(){return Promise.resolve({data})},
        maybeSingle(){return Promise.resolve({data:data[0]})},then(resolve){resolve({data})}};
 },
 channel(){return {on(_,filter,cb){if(filter.event==='INSERT')callback=cb;return this},subscribe(cb){cb('SUBSCRIBED')}}},
 rpc(name,payload){
    let token;
    return {setHeader(k,v){if(k==='Authorization')token=v;return this},then(resolve,reject){
        return fetch('/__rpc',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name,payload,token})})
           .then(r=>r.json()).then(resolve,reject);
    }};
 }
};}
window.emitInvite = row => callback({new:row});
window.LpPresence={getStatus:()=> 'online',getMyStatus:()=> 'online',onChange:()=>()=>{}};
window.lpGameSocialReady=()=>Promise.resolve();
window.LpRooms={current:()=>room};
window.lpRoomsLoad=async()=>({
 ready:async()=>{},toast:msg=>document.querySelector('#status').textContent=msg,
 openCreate:({gameId})=>new Promise(resolve=>{
    const go=document.querySelector('#make'),cancel=document.querySelector('#cancel');
    go.hidden=cancel.hidden=false;
    go.onclick=()=>{room={gameId,inviteUrl:()=>location.origin+'/r/K7M2QX?g='+gameId+'#k=abcdefghijklmnopqrstuv.abcdefghijklmnopqrstuv'};
        go.hidden=cancel.hidden=true;resolve(room)};
    cancel.onclick=()=>{go.hidden=cancel.hidden=true;resolve(null)};
 })
});
"""
HTML = """<!doctype html><html lang="en"><meta charset="utf-8"><body><button hidden id="make">Create room</button>
<button hidden id="cancel">Cancel</button><output id="status"></output><script>""" + HARNESS + """</script>
<script src="/js/lpChrome.js"></script><script src="/js/lpGames.js"></script><script src="/js/lpSocial.js"></script>
<script src="/js/lpInvite.js"></script><script src="/js/lpInviteButton.js"></script></body></html>"""


class GameFriends(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pw = sync_playwright().start()
        cls.addClassCleanup(cls.pw.stop)
        try:
            cls.browser = cls.pw.chromium.launch(channel="msedge", headless=True)
        except Error:
            cls.browser = cls.pw.chromium.launch(headless=True)
        cls.addClassCleanup(cls.browser.close)

    def setUp(self):
        self.calls = []
        self.destination = DEST

    def answer(self, route):
        path = urlsplit(route.request.url).path
        if not route.request.url.startswith(ORIGIN + "/"):
            return route.abort()
        if path.startswith("/js/"):
            return route.fulfill(path=str(PUBLIC / path.lstrip("/")), content_type="text/javascript; charset=utf-8")
        if path == "/__rpc":
            msg = route.request.post_data_json
            self.calls.append(msg)
            data = {"send_game_invite": "id-one", "respond_game_invite": {"ok": True, "game_url": self.destination},
                    "send_friend_request": {"ok": True}}[msg["name"]]
            return route.fulfill(json={"data": data})
        return route.fulfill(content_type="text/html", body=HTML)

    def page(self, who, game):
        ctx = self.browser.new_context(locale="en-US", viewport={"width":390,"height":844})
        self.addCleanup(ctx.close)
        if who:
            ctx.add_init_script("if (!sessionStorage.uid) sessionStorage.uid=" + json.dumps(who))
        ctx.route("**/*", self.answer)
        page = ctx.new_page()
        page.set_default_timeout(5000)
        page.goto(ORIGIN + "/games/" + game + "/")
        return page

    def choose_game(self):
        host = self.page(HOST, "snake")
        host.locator("#lpGameFriends").click()
        expect(host.locator("#lpIbBody")).to_contain_text("PixelFox#100002")
        self.assertEqual(host.locator('#lpIbGame option[value="snake"]').count(), 0)
        host.locator("#lpIbGame").select_option("reversi")
        host.locator("[data-invite-to]").click()
        expect(host.locator("#make")).to_be_visible()
        self.assertEqual(self.calls, [])
        return host

    def test_independent_games_share_friend_and_live_join_link(self):
        host = self.choose_game()
        guest = self.page(FRIEND, "bubble")
        host.locator("#make").click()
        expect(host.locator("#status")).to_have_text("Invitation sent.")
        self.assertEqual(self.calls,[{"name":"send_game_invite","payload":{"p_to_id":FRIEND,"p_game_type":"reversi","p_game_url":DEST[len(ORIGIN):]},
                                     "token":"Bearer token-" + HOST}])
        guest.evaluate("emitInvite", {"id":"id-one","from_id":HOST,"to_id":FRIEND,"game_type":"reversi","status":"pending"})
        guest.locator(".lp-iv-accept").click()
        guest.wait_for_url(DEST)
        self.assertEqual(self.calls[-1]["name"], "respond_game_invite")
        host.reload()
        expect(host.locator("#make")).to_be_hidden()
        self.assertEqual(len(self.calls), 2)

    def test_cancel_room_or_switch_account_never_sends(self):
        first = self.choose_game()
        first.locator("#cancel").click()
        expect(first.locator("#cancel")).to_be_hidden()
        second = self.choose_game()
        second.evaluate("sessionStorage.uid='other-fixture'")
        second.locator("#make").click()
        expect(second.locator("#status")).to_have_text("Retry")
        result = second.evaluate("() => LpSocial.sendFriendRequest('PixelFox#100002',{expectedUserId:'host-fixture'})")
        self.assertFalse(result["ok"])
        self.assertEqual(self.calls, [])

    def test_guest_access_and_untrusted_navigation(self):
        guest = self.page(None,"bubble")
        guest.locator("#lpGameFriends").click()
        expect(guest.locator("#lpIbBody a")).to_have_text("Sign in to see friends")
        page = self.page(FRIEND,"tetris")
        self.destination = "https://elsewhere.test/"
        page.evaluate("emitInvite", {"id":"bad","from_id":HOST,"to_id":FRIEND,"game_type":"offroad","status":"pending"})
        page.locator(".lp-iv-accept").click()
        expect(page.locator(".lp-invite-toast")).to_contain_text("Accept failed")
        self.assertIn("/games/tetris/", page.url)
        page.goto(ORIGIN + "/games/reversi/?friendRoom=untrusted")
        expect(page.locator("#make")).to_be_hidden()
        self.assertEqual(len(self.calls),1)

    def test_hidden_game_is_listed_only_inside_its_own_room(self):
        host = self.page(HOST, "frontier-war")
        host.locator("#lpGameFriends").click()
        expect(host.locator("#lpIbBody")).to_contain_text("PixelFox#100002")
        self.assertEqual(host.locator('#lpIbGame option[value="frontier-war"]').count(), 0)
        host.locator(".lp-ib-head .close").click()
        host.evaluate("room={gameId:'frontier-war',inviteUrl:()=>" + json.dumps(DEST) + "}")
        host.locator("#lpGameFriends").click()
        expect(host.locator("#lpIbGame")).to_have_value("frontier-war")
        expect(host.locator("[data-invite-to]")).to_have_text("Invite")

    def test_friend_control_in_compact_game_toolbar(self):
        page = self.page(None, "bubble")
        page.evaluate("LpChrome.setPlaying(true)")
        expect(page.locator(".lp-dock.is-compact #lpGameFriends")).to_be_hidden()
        page.locator(".lp-dock-handle").click()
        page.locator("#lpGameFriends").click()
        expect(page.locator("#lpIbBody a")).to_have_text("Sign in to see friends")


if __name__ == "__main__":
    unittest.main()
