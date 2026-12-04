"""Exercise friend presence, stale joins and a signed room handshake with two browsers."""
from pathlib import Path
import runpy
import tempfile
import uuid

from playwright.sync_api import sync_playwright

local_relay = runpy.run_path(str(Path(__file__).with_name('test-offroad-room-layout.py')))['local_relay']

# Keep account RPCs local. The relay supplies real room channels and each browser creates its own keys.
HTML = """<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body>
<script src="/vendor/supabase.min.js"></script><script>
if(location.search==='?fixtureProfile') history.replaceState(null,'','/me/');
const sb=supabase.createClient();
const currentSession=()=>sessionStorage.uid&&{user:{id:sessionStorage.uid},access_token:sessionStorage.uid};
const authListeners=[];
sb.auth.getSession=async()=>({data:{session:currentSession()}});
sb.auth.onAuthStateChange=cb=>{authListeners.push(cb)};
window.switchAccount=id=>{if(id)sessionStorage.uid=id;else delete sessionStorage.uid;
  authListeners.forEach(cb=>cb(id?'SIGNED_IN':'SIGNED_OUT',currentSession()));};
function getSupabase(){return sb}
async function getUser(){return currentSession()?.user}
async function ensureProfile(){return {signedIn:true,needsSetup:false,profile:{id:sessionStorage.uid,nickname:'Member '+sessionStorage.uid}}}
sb.from=()=>({select(){return this},eq(){return this},maybeSingle:async()=>({data:{manual_status:'online'}})});
const relayChannel=sb.channel.bind(sb);
sb.channel=(name,...rest)=>name==='lp_presence'?{on(){return this},subscribe(cb){cb('SUBSCRIBED')},track(){},untrack(){},
  unsubscribe:async()=>{}}:relayChannel(name,...rest);
sb.rpc=(name,args)=>name==='presence_heartbeat'?Promise.resolve({}):{
  async setHeader(k,v){const result=await friendRpc(name,args,v);if(name==='publish_friend_activity') window.published=args;return result;}
};
</script><script src="/js/lpGames.js"></script><script>
if(location.pathname.startsWith('/games/')) document.write('<scr'+'ipt src="/js/lpRoomsCore.js"></scr'+'ipt>');
</script>
<script src="/js/lpPresence.js"></script>
<script>window.lpGameSocialReady=async()=>{};window.LpSocial={getFriends:async()=>({ok:true,
  rows:[{friend_id:'room-owner',nickname:'Room owner',direction:'accepted'}]})};</script>
<script src="/js/lpInviteButton.js"></script>
<script>const code=new URLSearchParams(location.search).get('r');
if(code) LpRooms.join({code}).then(r=>window.entered=r.me.role).catch(e=>window.failed=e.reason);</script>"""


def run():
    host_id, viewer_id = 'room-owner', 'viewer'
    sessions = {}
    actions = []
    lookup = {'allowed': True}

    def rpc(name, args, token):
        uid = token.removeprefix('Bearer ')
        if name == 'publish_friend_activity':
            key = (uid, args['p_session'])
            old = sessions.get(key, {})
            if args['p_revision'] > old.get('p_revision', -1):
                changed = any(old.get(k) != args[k] for k in ('p_online','p_game_id','p_room_code','p_room_fp'))
                sessions[key] = dict(args, activity=str(uuid.uuid4()) if changed else old['activity'])
            return {'data': None}
        other = next((v for (owner, _), v in sessions.items() if owner == host_id and v['p_online']), None)
        if name == 'get_friend_activities':
            data = [] if uid != viewer_id or not other else [dict(friend_id=host_id, game_id=other['p_game_id'],
                activity_id=other['activity'], status='online', online_since='2026-01-01', can_join=bool(other['p_room_fp']))]
        elif name == 'get_friend_join_target':
            actions.append((uid, args))
            ok = uid == viewer_id and other and args['p_friend_id'] == host_id and args['p_activity_id'] == other['activity']
            data = [dict(game_id=other['p_game_id'], room_code=other['p_room_code'], room_fp=other['p_room_fp'])] if ok and lookup['allowed'] else []
        elif name == 'set_manual_status':
            data = None
        else:
            raise ValueError(name)
        return {'data': data}

    with tempfile.TemporaryDirectory(dir=Path(__file__).resolve().parent) as folder:
        fixture = Path(folder) / 'activity.html'
        fixture.write_text(HTML, encoding='utf-8')
        with local_relay(fixture) as origin, sync_playwright() as pw:
            exercise(origin, pw, rpc, sessions, actions, lookup, host_id, viewer_id)


def exercise(origin, pw, rpc, sessions, actions, lookup, host_id, viewer_id):
    try:
        browser = pw.chromium.launch(channel='chrome')
    except Exception:
        browser = pw.chromium.launch()
    try:
        def page_for(uid, path):
            ctx = browser.new_context(viewport={'width':390,'height':844}, is_mobile=True)
            ctx.add_init_script("if(!sessionStorage.uid)sessionStorage.uid=" + repr(uid))
            ctx.expose_function('friendRpc', rpc)
            page = ctx.new_page()
            page.set_default_timeout(9000)
            page.goto(origin + path)
            page.evaluate('LpPresence.boot()')
            return page

        host = page_for(host_id, '/games/offroad/')
        viewer = page_for(viewer_id, '/games/offroad/?fixtureProfile')
        owner = lambda: next(v for (uid, _), v in sessions.items() if uid == host_id)
        assert owner()['p_game_id'] == 'offroad' and not owner()['p_room_code']
        assert any(k[0] == viewer_id and v['p_online'] and v['p_game_id'] is None for k, v in sessions.items())
        assert viewer.locator('#lpGameFriends').count() == 0
        viewer.evaluate("""async()=>{document.body.style.transform='rotate(90deg)';
            const pause=document.createElement('dialog');pause.id='pause';document.body.append(pause);pause.showModal();
            window.gameKeys=0;window.addEventListener('keydown',()=>gameKeys++);
            await LpInviteButton.open({friendId:'room-owner'});}""")
        assert viewer.locator('.lp-ib-modal').evaluate("""el=>{
            const btn=el.querySelector('.close'),r=btn.getBoundingClientRect();
            return el.matches(':modal') && el.parentNode===document.documentElement &&
                document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===btn;
        }""")
        viewer.keyboard.press('Escape')
        assert viewer.locator('#pause').evaluate("e=>e.open") and viewer.evaluate('gameKeys') == 0
        viewer.evaluate("()=>{document.querySelector('#pause').close();document.body.style.transform='';delete window.LpGames}")
        room = host.evaluate("""async()=>{const r=await LpRooms.create({gameId:'offroad',opts:{access:'public'},max:2});
            return {code:r.code,fp:r.fp}}""")
        read = """async()=>{await LpPresence.refreshFriendActivities();return LpPresence.getActivity('room-owner')}"""
        host.wait_for_function('window.published?.p_room_code')
        assert not viewer.evaluate('!!(window.LpRooms || window.lpRoomsLoad || window.LpGames)')
        initial = viewer.evaluate(read)
        assert owner()['p_room_code'] == room['code'] and owner()['p_room_fp'] == room['fp'], (sessions, initial, room)
        assert len(room['fp']) == 22 and 'tok' not in owner()

        for command in ["S.opts.access='hidden'", "S.opts.access='named'", "S.lock=true", "S.appr=true", "S.phase='play'"]:
            host.evaluate(f"()=>LpRooms.current().setState(S=>{{S.opts.access='public';S.lock=false;S.appr=false;S.phase='lobby';{command}}})")
            assert not host.evaluate('LpRooms.current().friendJoinable()'), command
        # 'friends' (open to the host's friends) is advertised like 'public' but is not a listing access.
        host.evaluate("()=>LpRooms.current().setState(S=>{S.opts.access='friends';S.lock=false;S.appr=false;S.phase='lobby'})")
        assert host.evaluate('LpRooms.current().friendJoinable()'), 'friends access'
        host.evaluate("()=>LpRooms.current().setState(S=>{S.opts.access='public';S.phase='play'})")
        host.wait_for_function('window.published?.p_room_code===null')
        attempt = "snap=>LpPresence.joinFriend('room-owner',snap,'viewer')"
        assert viewer.evaluate(attempt, initial) == {'ok': False, 'error': 'unavailable'}
        host.evaluate("()=>LpRooms.current().setState(S=>{S.phase='lobby'})")
        host.wait_for_function('window.published?.p_room_code')
        snap = viewer.evaluate(read)
        # The resolver may still advertise a room after it has locked. Require a fresh host response.
        host.evaluate("LpRooms.current()._S.lock=true")
        assert viewer.evaluate(attempt, snap) == {'ok': False, 'error': 'unavailable'}
        host.evaluate("()=>LpRooms.current().setState(S=>{S.lock=false})")
        host.wait_for_function('window.published?.p_room_code')
        snap = viewer.evaluate(read)
        lookup['allowed'] = False
        assert viewer.evaluate(attempt, snap) == {'ok': False, 'error': 'unavailable'}
        lookup['allowed'] = True
        assert viewer.evaluate("snap=>LpPresence.joinFriend('room-owner',snap,'wrong-account')", snap)['error'] == 'cancelled'
        result = viewer.evaluate(attempt, snap)
        assert result == {'ok': True}, (result, owner(), actions)
        viewer.wait_for_function("window.entered==='player' || window.failed")
        assert viewer.evaluate("window.entered") == 'player'
        assert 'fj=' not in viewer.url and '#' not in viewer.url and '/games/offroad/?r=' in viewer.url
        assert host.evaluate("LpRooms.current().roster().length") == 2
        assert host.evaluate("LpRooms.current().roster().some(m=>m.n===LpRooms.util.cleanNick('Member viewer'))")
        assert not host.evaluate("LpRooms.current().friendJoinable()")
        assert len(actions) >= 5
        viewer.evaluate("switchAccount('different')")
        assert not viewer.evaluate(read)
        print('Passed two-browser presence, stale/private/full rooms, account switching and public player admission.')
    finally:
        browser.close()


if __name__ == '__main__':
    run()
