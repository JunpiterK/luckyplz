"""Exercise signed room member cards through the shared lobby with three browsers.

Game code, browser crypto and Realtime room traffic are real. The account RPC
is a local fixture; DB permissions and ownership are tested in supabase/tests.
"""
from pathlib import Path
import runpy
import uuid

from playwright.sync_api import sync_playwright, expect


local_relay = runpy.run_path(str(Path(__file__).with_name('test-offroad-room-layout.py')))['local_relay']


def run():
    tags = {'a': 'PixelPilot#100001', 'b': 'VelvetFox#100002'}
    cards = {}
    requests = []
    sessions = {}
    errors = []

    def visit(browser, origin, actor):
        ctx = browser.new_context(viewport={'width': 844, 'height': 390}, is_mobile=True)
        ctx.route('https://**/*', lambda route: route.abort())
        page = ctx.new_page()
        page.on('pageerror', lambda error: errors.append(str(error)))
        sessions[actor] = actor if actor in tags else None

        def rpc(name, args):
            uid = sessions[actor]
            if name == 'issue_room_member_card' and uid in tags:
                key = str(uuid.uuid4())
                cards[key] = dict(card_id=key, user_id=uid, player_id=args['p_player'],
                                  nickname='Shared', battle_tag=tags[uid], room=args['p_room'])
                return {'data': key}
            if name == 'resolve_room_member_cards' and uid in tags:
                return {'data': [cards[key] for key in set(args['p_cards'])
                                 if key in cards and cards[key]['room'] == args['p_room']]}
            return {'error': 'not_authenticated'}

        page.expose_function('roomCardRpc', rpc)
        page.expose_function('recordRequest', lambda tag, uid: requests.append([actor, tag, uid]))
        page.goto(origin + '/games/offroad/?lang=en', wait_until='domcontentloaded')
        page.wait_for_function('window.__offroad && window.LpRoomsUI && window.LpRooms')
        page.evaluate("""uid=>{
          const sb=getSupabase(), rpc=sb.rpc.bind(sb);
          let callbacks=[];
          window.changeRoomSession=id=>{
            session=id&&{user:{id},access_token:'local-only-'+id};
            callbacks.forEach(cb=>cb(id?'SIGNED_IN':'SIGNED_OUT',session));
          };
          let session;changeRoomSession(uid);
          sb.auth.getSession=async()=>({data:{session}});
          sb.auth.onAuthStateChange=cb=>{
            callbacks.push(cb);queueMicrotask(()=>cb('INITIAL_SESSION',session));
            return {data:{subscription:{unsubscribe(){callbacks=callbacks.filter(x=>x!==cb)}}}};
          };
          sb.rpc=(name,args)=>{
            if(name==='issue_room_member_card')return {setHeader(header,value){
              if(header!=='Authorization'||value!=='Bearer '+session.access_token)throw Error('wrong account token');
              return Promise.resolve(window.holdNewCard).then(()=>roomCardRpc(name,args));
            }};
            if(name==='resolve_room_member_cards')return roomCardRpc(name,args);
            return rpc(name,args);
          };
          window.LpSocial={getFriends:async()=>({ok:true,rows:[]}),sendFriendRequest:async(tag,opts)=>{
            await recordRequest(tag,opts.expectedUserId);return {ok:true};
          }};
          LpRooms.profile.set({nick:uid?'Shared':'Guest', av:1});
        }""", sessions[actor])
        return page

    def legacy_lobby(browser, origin):
        pages = []
        for nick, tag in [('Owner', tags['a']), ('Visitor', tags['b'])]:
            ctx = browser.new_context(viewport={'width': 844, 'height': 390})
            ctx.route('https://**/*', lambda route: route.abort())
            page = ctx.new_page()
            page.goto(origin+'/games/roulette/index.html?rooms=v1&lang=en', wait_until='domcontentloaded')
            page.wait_for_function('window.getSupabase && window.LpRoom')
            page.evaluate("""([nick,tag])=>{
                window.ensureProfile=async()=>{
                  // Let the visitor enter on the timeout before its account lookup finishes.
                  if(nick==='Visitor') await new Promise(resolve=>setTimeout(resolve,1600));
                  return {signedIn:true,needsSetup:false,profile:{nickname:nick,battle_tag:tag},authUser:{id:nick}};
                };
                window.getUser=async()=>({id:nick});
                window.fetchPublicPlayer=async wanted=>({profile:{nickname:'Visitor',battle_tag:wanted}});
                window.LpSocial={getFriends:async()=>({ok:true,rows:[]}),
                  sendFriendRequest:async(tag,opts)=>{window.lastLegacyTarget=[tag,opts.expectedUserId];return {ok:true}}};
            }""", [nick, tag])
            pages.append(page)
        host, guest = pages
        host.evaluate("LpRoom.showHostModal({gameId:'roulette',hostName:'Owner',pin:'4321'})")
        host.wait_for_selector('#lpRoomGuestsBody')
        code = host.evaluate('LpRoom_currentHostRoom.code')
        guest.evaluate("async code=>{await LpRoom.guestJoin({code,pin:'4321',nickname:'Visitor',gameId:'roulette'})}", code)
        add = host.locator('#lpRoomGuestsBody .add-fr-btn.active')
        expect(add).to_be_visible()
        def decline(dialog):
            assert 'Visitor' in dialog.message and tags['b'] in dialog.message
            dialog.dismiss()
        host.once('dialog', decline)
        add.click()
        expect(add).to_be_enabled()
        assert not host.evaluate('!!window.lastLegacyTarget')
        host.once('dialog', lambda dialog: dialog.accept())
        add.click()
        expect(host.locator('#lpRoomGuestsBody .pending')).to_be_visible()
        assert host.evaluate('window.lastLegacyTarget') == [tags['b'], 'Owner']

    with local_relay() as origin, sync_playwright() as pw:
        try:
            browser = pw.chromium.launch(channel='chrome', args=['--mute-audio'])
        except Exception:
            browser = pw.chromium.launch(args=['--mute-audio'])
        try:
            host, peer, guest = [visit(browser, origin, name) for name in ('a', 'b', 'guest')]
            invite = host.evaluate("""async()=>{
              const r=await LpRooms.create({gameId:'offroad'});
              return {code:r.code, fp:r.fp, tok:r.inviteUrl().split('#k=')[1].split('.')[1]};
            }""")
            peer.evaluate("()=>{window.holdNewCard=new Promise(resolve=>window.releaseNewCard=resolve)}")
            for visitor in (peer, guest):
                visitor.evaluate("""async inv=>{await LpRooms.join({code:inv.code,inv,gameId:'offroad'})}""", invite)
            host_pid = host.evaluate('LpRoomsUI.room().me.pid')
            guest_pid = guest.evaluate('LpRoomsUI.room().me.pid')
            peer_pid = peer.evaluate('LpRoomsUI.room().me.pid')
            host_row = peer.locator(f'.lpr-body [data-pid="{host_pid}"]')
            peer_row = host.locator(f'.lpr-body [data-pid="{peer_pid}"]')
            # Open the freshly joined driver's detail before the account RPC returns.
            peer_row.locator('.lpr-act').click()
            expect(host.locator('.lpr-sheet')).to_be_visible()
            expect(host.locator('[data-room-friend-action]')).to_have_count(0)
            peer.evaluate('releaseNewCard()')
            expect(host.locator('[data-room-battle-tag]')).to_have_text(tags['b'])
            expect(host.locator('[data-room-friend-action]')).to_be_enabled()
            host.locator('.lpr-sheet .lpr-x').click()
            expect(host_row.locator('.lpr-mn')).to_contain_text('#100001')
            expect(peer_row.locator('.lpr-mn')).to_contain_text('#100002')
            expect(peer.locator(f'.lpr-body [data-pid="{guest_pid}"] .lpr-act')).to_have_count(0)

            # The guest sends a signed intent containing another driver's card.
            # Resolving it must not grant this guest an account or friend action.
            copied = host.evaluate('LpRoomsUI.room().roster().find(m=>m.p===LpRoomsUI.room().me.pid).card')
            guest.evaluate("async card=>{await LpRoomsUI.room().intent('memberCard',card)}", copied)
            peer.wait_for_function("([pid,card])=>LpRoomsUI.room().roster().some(m=>m.p===pid&&m.card===card)",
                                   arg=[guest_pid, copied])
            host_row.locator('.lpr-act').click()
            expect(peer.locator('[data-room-battle-tag]')).to_have_text(tags['a'])
            expect(peer.get_by_role('button', name='Make host')).to_have_count(0)
            peer.locator('[data-room-friend-action]').click()
            expect(peer.locator('[data-room-friend-action]')).to_have_text('Request sent')
            assert requests == [['b', tags['a'], 'b']], requests
            peer.locator('.lpr-sheet .lpr-x').click()
            expect(peer.locator(f'.lpr-body [data-pid="{guest_pid}"] .lpr-act')).to_have_count(0)

            # If a member signs out after opening their card, the other tab's
            # still-open sheet cannot submit a request using the stale card.
            peer_row.locator('.lpr-act').click()
            expect(host.locator('[data-room-battle-tag]')).to_have_text(tags['b'])
            sessions['b'] = None
            peer.evaluate('changeRoomSession(null)')
            host.wait_for_function("pid=>!LpRoomsUI.room().roster().find(m=>m.p===pid).card", arg=peer_pid)
            expect(host.locator('[data-room-friend-action]')).to_have_count(0)
            expect(host.locator('[data-room-battle-tag]')).to_have_count(0)
            assert len(requests) == 1 and not errors, (requests, errors)
            legacy_lobby(browser, origin)
        finally:
            browser.close()


if __name__ == '__main__':
    run()
    print('Passed signed room membership, duplicate names, guest and stale-card checks, and legacy lobby confirmation.')
