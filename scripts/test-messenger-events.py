"""Exercise real messenger UI, notifications and DM client using two local browser sessions."""
import hashlib
import json
import unittest
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit
from uuid import UUID, uuid4

from playwright.sync_api import Error, expect, sync_playwright

PUBLIC = Path(__file__).resolve().parents[1] / 'public'
SITE = 'https://luckyplz.test'
A = '10000000-0000-4000-8000-000000000001'
B = '20000000-0000-4000-8000-000000000002'
C = '30000000-0000-4000-8000-000000000003'
NAMES = {A: 'Blue Fox', B: 'Nova Moon', C: 'Harbor Owl'}
THREAD = str(UUID(hashlib.md5((A + '_' + B).encode()).hexdigest()))


def now():
    return datetime.now(timezone.utc).isoformat()


TRANSPORT = """
let listeners=[],channels=[],activities={},watchers=[],status='online';
const uid=()=>sessionStorage.uid||null;
async function getUser(){return uid()?{id:uid()}:null}
async function getSession(){return uid()?{user:{id:uid()},access_token:uid()}:null}
async function ensureProfile(){return {signedIn:!!uid(),authUser:await getUser(),profile:{nickname:'Test'}}}
function playerProfileUrl(){return '/profile/'}
function isMissingProfileColumn(){return false}
function getSupabase(){return {
 auth:{onAuthStateChange(cb){listeners.push(cb);queueMicrotask(()=>cb('INITIAL_SESSION',uid()?{user:{id:uid()}}:null));}},
 from(table){return query(table)}, rpc(name,args){return query(name,args)},
 channel(){const ch={events:[],on(type,filter,cb){this.events.push([filter,cb]);return this},
 subscribe(cb){channels.push(this);setTimeout(()=>cb?.('SUBSCRIBED'),5);return this},send(){}};return ch},
 removeChannel(ch){channels=channels.filter(c=>c!==ch)}
}}
function query(table,args={}){
 const q={table,args,uid:uid(),op:'select',filters:{}};
 return {
 select(){return this},eq(k,v){q.filters[k]=v;return this},lte(k,v){q.through=v;return this},
 in(k,values){q.any={k,values};return this},is(){return this},single(){return this},maybeSingle(){return this},
 order(){return this},limit(n){q.limit=n;return this},lt(k,v){q.less={k,v};return this},
 update(data){q.op='update';q.row=data;return this},insert(data){q.op='insert';q.row=data;return this},
 setHeader(k,v){q.token=v;return this},
 then(ok,fail){return fetch('/__db',{method:'POST',body:JSON.stringify(q)}).then(r=>r.json()).then(ok,fail)}
 };
}
function deliver(table,event,row){for(const ch of [...channels])for(const [f,cb] of ch.events){
 if(f.table!==table || (f.event!==event && f.event!=='*'))continue;
 const [key,id]=(f.filter||'').split('=eq.');
 if(!f.filter||row[key]===id)cb({eventType:event,new:event==='DELETE'?{}:row,old:event==='DELETE'?row:{}});
}}
function sessionChange(id){
 if(id)sessionStorage.uid=id;else sessionStorage.removeItem('uid');
 listeners.forEach(cb=>cb(id?'SIGNED_IN':'SIGNED_OUT',id?{user:{id}}:null));
}
window.lpMemberNotifyReady=async()=>{};
window.LpPresence={boot:async()=>{},watchFriendActivities(cb){watchers.push(cb);cb();return ()=>watchers=watchers.filter(w=>w!==cb)},
 onChange(cb){cb();return ()=>{}},getActivity:id=>activities[id],getMyStatus:()=>status,setMyStatus:async s=>{status=s;return {ok:true}},
 joinFriend:async(id,row,viewer)=>{window.joinAttempt=[id,row.activity_id,viewer];return {ok:false,error:'unavailable'}}};
function publish(rows){activities=rows;watchers.forEach(cb=>cb())}
window.fakeHidden=false;
Object.defineProperty(document,'hidden',{get:()=>window.fakeHidden});
document.hasFocus=()=>!window.fakeHidden;
function hideTab(hidden){window.fakeHidden=hidden;document.dispatchEvent(new Event('visibilitychange'))}
"""


class Messenger(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pw = sync_playwright().start()
        cls.addClassCleanup(cls.pw.stop)
        try:
            cls.browser = cls.pw.chromium.launch(channel='msedge', headless=True)
        except Error:
            cls.browser = cls.pw.chromium.launch(headless=True)
        cls.addClassCleanup(cls.browser.close)

    def setUp(self):
        self.messages = []
        self.errors = []
        self.queries = []
        self.rel = {'status':'accepted','user_a':A,'user_b':B,'requester_id':A,'created_at':now(),'accepted_at':now()}
        self.relations = [self.rel]
        self.rooms = {}

    def group_result(self,q):
        name,uid,args = q['table'],q['uid'],q['args']
        if name == 'group_chat_list':
            items = []
            for room_id, room in self.rooms.items():
                if uid not in room['reads']:
                    continue
                last = next(iter(room['log'][-1:]),{})
                items.append(dict(room_id=room_id,name=room['name'],icon_emoji='💬',owner_id=room['owner'],
                                  my_role='owner' if uid==room['owner'] else 'member',member_count=len(room['reads']),
                                  last_message_at=last.get('created_at',room['created_at']),last_body=last.get('body'),
                                  last_from_id=last.get('from_id'),last_from_nick=NAMES.get(last.get('from_id')),
                                  unread_count=sum(m['from_id']!=uid and m['created_at']>room['reads'][uid] for m in room['log'])))
            return {'data':items}
        if name == 'create_group_chat':
            room_id = str(uuid4())
            self.rooms[room_id] = {'name':args['p_name'],'owner':uid,'created_at':now(),'log':[],
                                   'reads':{member:now() for member in [uid]+args['p_member_ids']}}
            return {'data':{'ok':True,'room_id':room_id}}
        room_id = args.get('p_room') or q['filters'].get('room_id') or q.get('row',{}).get('room_id')
        room = self.rooms.get(room_id)
        if not room or uid not in room['reads']:
            return {'data':[]}
        if name == 'group_chat_members':
            return {'data':[dict(user_id=member,nickname=NAMES[member],profile_complete=True,
                                 role='owner' if member==room['owner'] else 'member') for member in room['reads']]}
        if name == 'chat_messages':
            if q['op']=='insert':
                self.assertEqual(q.get('token'),'Bearer '+uid)
                self.assertEqual(q['row']['from_id'],uid)
                msg=dict(q['row'],id=len(room['log'])+1,created_at=now())
                room['log'].append(msg)
                return {'data':msg}
            cutoff=q.get('less',{}).get('v')
            rows=[r for r in reversed(room['log']) if not cutoff or r['created_at']<cutoff]
            return {'data':rows[:q.get('limit',50)]}
        if name=='chat_members' and q['op']=='update':
            self.assertEqual(q['filters']['user_id'],uid)
            room['reads'][uid]=max(room['reads'][uid],q['row']['last_read_at'])
        return {'data':[]}

    def answer(self, route):
        path = urlsplit(route.request.url).path
        if not route.request.url.startswith(SITE + '/'):
            return route.abort()
        if path == '/__db':
            q = json.loads(route.request.post_data)
            self.queries.append(q)
            name, uid = q['table'], q['uid']
            if name in ('group_chat_list','create_group_chat','group_chat_members','chat_members','chat_messages'):
                return route.fulfill(json=self.group_result(q))
            other = A if uid == B else B
            data = []
            if name == 'friendships' and uid in NAMES:
                if q['op'] == 'update':
                    self.assertEqual(q['filters']['requester_id'], other)
                    self.rel.update(q['row'])
                data = [rel.copy() for rel in self.relations if uid in (rel['user_a'],rel['user_b'])]
            elif name == 'profiles':
                ids=q.get('any',{}).get('values',[other])
                data = [{'id':i,'nickname':NAMES[i],'battle_tag':'Nova#100001','profile_complete':True} for i in ids if i in NAMES]
            elif name == 'direct_messages' and q['op'] == 'insert':
                self.assertEqual(q['token'], 'Bearer ' + uid)
                self.assertEqual(q['row']['from_id'], uid)
                data = dict(q['row'], id=str(uuid4()), read_at=None, created_at=now(), thread_id=THREAD)
                self.messages.append(data)
            elif name == 'direct_messages' and q['op'] == 'update':
                for msg in self.messages:
                    if all(msg[k] == v for k,v in q['filters'].items()) and msg['created_at'] <= q['through']:
                        msg.update(q['row'])
            elif name == 'get_dm_thread_messages':
                pair={uid,q['args']['p_friend']}
                data = [m.copy() for m in self.messages if {m['from_id'],m['to_id']}==pair and self.rel['status']=='accepted']
            elif name == 'dm_inbox' and self.messages:
                peers={m['from_id'] if m['to_id']==uid else m['to_id'] for m in self.messages if uid in (m['from_id'],m['to_id'])}
                for peer in peers:
                    conversation=[m for m in self.messages if {m['from_id'],m['to_id']}=={uid,peer}]
                    last=conversation[-1]
                    data.append(dict(friend_id=peer,friend_nickname=NAMES[peer],last_created_at=last['created_at'],
                                     last_body=last['body'],last_from_me=last['from_id']==uid,
                                     unread_count=sum(m['to_id']==uid and not m['read_at'] for m in conversation)))
            return route.fulfill(json={'data':data})
        if path == '/messages/':
            return route.fulfill(path=PUBLIC / 'messages' / 'index.html',content_type='text/html; charset=utf-8')
        if path == '/css/lp-messenger.css':
            return route.fulfill(path=PUBLIC / path[1:],content_type='text/css')
        if path in ('/play/','/panel/'):
            panel='<script src="/js/lpMessengerBar.js"></script>' if path=='/panel/' else ''
            return route.fulfill(body='<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><body><button>Play</button><script src="/js/supabase-config.js"></script>'
                '<script src="/js/lpSocial.js"></script><script src="/js/lpNotify.js"></script>'+panel+'</body>',content_type='text/html; charset=utf-8')
        if path == '/build.json':
            return route.fulfill(path=PUBLIC / 'build.json',content_type='application/json')
        if path == '/js/supabase-config.js':
            return route.fulfill(body=TRANSPORT,content_type='text/javascript')
        if path in ('/js/lpSocial.js','/js/lpNotify.js','/js/lpGames.js') or (path.startswith('/js/lpMessenger') and path.endswith('.js') and (PUBLIC/path[1:]).is_file()):
            return route.fulfill(path=PUBLIC / path.lstrip('/'),content_type='text/javascript; charset=utf-8')
        return route.fulfill(body='',content_type='text/javascript')

    def visit(self,uid,path,size=(390,844),mobile=True):
        ctx=self.browser.new_context(viewport={'width':size[0],'height':size[1]},has_touch=mobile,is_mobile=mobile,locale='ko-KR')
        self.addCleanup(ctx.close)
        if uid:
            ctx.add_init_script('if (!sessionStorage.uid) sessionStorage.uid='+json.dumps(uid))
        ctx.route('**/*',self.answer)
        page=ctx.new_page()
        page.on('pageerror',lambda e:self.errors.append(str(e)))
        page.set_default_timeout(5000)
        page.goto(SITE+path)
        return page

    def test_chat_delivery_read_and_mobile_input(self):
        sender=self.visit(A,'/messages/?friend='+B)
        receiver=self.visit(B,'/messages/?tab=friends')
        expect(sender.locator('#peerName')).to_have_text(NAMES[B])
        sender.wait_for_function('currentThreadKey!==null')
        self.assertEqual(sender.evaluate('currentThreadKey'),THREAD)
        receiver.wait_for_function('LpNotify.getCounts().userId===sessionStorage.uid')
        # A friend can directly join the exact displayed activity.
        activity={'friend_id':A,'game_id':'offroad','can_join':True,'activity_id':'first','online_since':now(),'status':'online'}
        receiver.evaluate('row=>publish({[row.friend_id]:row})',activity)
        expect(receiver.locator('[data-join-friend]')).to_have_text('따라가기')
        receiver.locator('[data-join-friend]').click()
        self.assertEqual(receiver.evaluate('joinAttempt'),[A,'first',B])
        receiver.locator('.friend-entry [data-friend-id]').click()
        receiver.wait_for_function('currentThread?.loaded===true')
        receiver.evaluate('hideTab(true)')
        ta=sender.locator('#composerInput')
        ta.fill('친구와 hello')
        ta.dispatch_event('compositionstart')
        ta.press('Enter')
        self.assertFalse(self.messages)
        ta.dispatch_event('compositionend')
        sender.wait_for_timeout(60)
        ta.fill('친구와 hello')
        ta.press('Enter')
        ta.press('End')
        ta.press('x')
        self.assertFalse(self.messages)
        self.assertIn('\n',ta.input_value())
        sender.locator('#sendBtn').click()
        expect(sender.locator('.bubble-row.me:not(.pending)')).to_have_count(1)
        self.assertEqual(len(self.messages),1)
        row=self.messages[0].copy()
        receiver.evaluate("m=>{deliver('direct_messages','INSERT',m);deliver('direct_messages','INSERT',m)}",row)
        expect(receiver.locator('.bubble-row.them')).to_have_count(1)
        receiver.wait_for_function('LpNotify.getCounts().unread===1')
        self.assertIsNone(self.messages[0]['read_at'])
        receiver.evaluate('hideTab(false)')
        receiver.wait_for_function('LpNotify.getCounts().unread===0')
        self.assertTrue(self.messages[0]['read_at'])
        receiver.set_viewport_size({'width':390,'height':410})
        expect(receiver.locator('#sendBtn')).to_be_in_viewport()
        expect(receiver.locator('#composerInput')).to_be_in_viewport()
        self.assertEqual(self.errors,[])

    def test_status_picker_in_panel_header(self):
        page=self.visit(A,'/panel/')
        page.wait_for_function('LpNotify.getCounts().userId===sessionStorage.uid')
        page.locator('#lpMessengerLauncher').click()
        btn=page.locator('#lpMessengerStatus')
        expect(btn).to_be_visible()
        expect(btn).to_have_attribute('aria-expanded','false')
        btn.click()
        expect(page.locator('#lpMessengerStatusMenu .lp-m-statusitem')).to_have_count(3)
        expect(page.locator('#lpMessengerStatusMenu button[data-status="online"]')).to_have_attribute('aria-checked','true')
        page.keyboard.press('ArrowDown')
        page.keyboard.press('Enter')
        self.assertEqual(page.evaluate('LpPresence.getMyStatus()'),'dnd')
        expect(btn).to_be_focused()
        expect(btn.locator('.lp-m-dot')).to_have_attribute('data-status','dnd')
        btn.click()
        page.locator('#lpMessengerStatusMenu button[data-status="offline"]').click()
        self.assertEqual(page.evaluate('LpPresence.getMyStatus()'),'offline')
        btn.click()
        page.keyboard.press('Escape')
        expect(page.locator('#lpMessengerStatusMenu')).to_be_hidden()
        expect(page.locator('#lpMessengerSheet')).to_have_attribute('open','')
        self.assertEqual(self.errors,[])

    def test_notifications_privacy_deduplication_and_session_change(self):
        page=self.visit(A,'/play/')
        page.wait_for_function('watchers.length>0')
        row={'friend_id':B,'game_id':None,'status':'online','online_since':'epoch1'}
        page.evaluate('row=>publish({[row.friend_id]:row})',row)
        expect(page.locator('#lpNotifyToasts > div')).to_have_count(1)
        page.evaluate('row=>{publish({});publish({[row.friend_id]:row})}',row)
        expect(page.locator('#lpNotifyToasts > div')).to_have_count(1)
        page.evaluate('window.LpMessengerPanel={openChat:id=>window.chatOpened=id}')
        page.locator('#lpNotifyToasts > div').first.click()
        self.assertEqual(page.evaluate('window.chatOpened'),B)
        page.evaluate('LpNotify.setLoginAlerts(false)')
        row['online_since']='epoch2'
        page.evaluate('row=>publish({[row.friend_id]:row})',row)
        expect(page.locator('#lpNotifyToasts > div')).to_have_count(0)
        self.rel.update(status='pending',requester_id=B,accepted_at=None)
        page.evaluate("r=>deliver('friendships','UPDATE',r)",self.rel)
        page.wait_for_function('LpNotify.getCounts().requests===1')
        expect(page.locator('#lpNotifyToasts')).to_contain_text('친구 요청')
        page.evaluate('sessionChange(null)')
        self.assertEqual(page.evaluate('LpNotify.getCounts()'),{'userId':None,'unread':0,'requests':0})
        expect(page.locator('#lpNotifyToasts')).to_have_count(0)
        page.evaluate('sessionChange('+json.dumps(B)+')')
        page.wait_for_function('watchers.length && LpNotify.getCounts().userId===sessionStorage.uid')
        self.assertEqual(page.evaluate('LpNotify.getCounts().requests'),0)
        self.assertFalse(page.evaluate('([id,old])=>LpSocial.acceptFriendRequest(id,{expectedUserId:old}).then(r=>r.ok)',[A,A]))
        self.assertFalse(page.evaluate('([id,old])=>LpSocial.sendMessage(id,"stale",null,{expectedUserId:old}).then(r=>r.ok)',[A,A]))
        self.assertFalse(self.messages)
        self.assertEqual(self.errors,[])

    def test_overlay_chat_in_portrait(self):
        first=self.visit(A,'/panel/')
        second=self.visit(B,'/panel/')
        second.wait_for_function('LpNotify.getCounts().userId===sessionStorage.uid')
        first.locator('#lpMessengerLauncher').click()
        first.locator('[data-lp-tab="friends"]').click()
        first.locator('.lp-m-person').filter(has_text=NAMES[B]).click()
        expect(first.locator('#lpMessengerTitle')).to_have_text(NAMES[B])
        field=first.locator('.lp-m-compose textarea')
        field.fill('같이 play')
        field.dispatch_event('compositionstart')
        field.press('Enter')
        self.assertFalse(self.messages)
        field.dispatch_event('compositionend')
        field.fill('같이 play')
        first.wait_for_timeout(60)
        field.press('Enter')
        self.assertIn('\n',field.input_value())
        field.press('x')
        first.locator('.lp-m-compose .lp-m-send').click()
        expect(first.locator('.lp-m-bubble')).to_have_count(1)
        self.assertEqual(len(self.messages),1)
        second.evaluate("m=>deliver('direct_messages','INSERT',m)",self.messages[0])
        second.wait_for_function('LpNotify.getCounts().unread===1')
        expect(second.locator('#lpNotifyToasts > div')).to_contain_text('같이 play')
        second.locator('#lpNotifyToasts > div').click()
        expect(second.locator('#lpMessengerTitle')).to_have_text(NAMES[A])
        expect(second.locator('.lp-m-bubble')).to_have_text('같이 play\nx')
        second.wait_for_function('LpNotify.getCounts().unread===0')
        # Explicit Send on the last Korean syllable waits for the IME to commit.
        reply=second.locator('.lp-m-compose textarea')
        reply.fill('같이 해요')
        reply.dispatch_event('compositionstart')
        second.locator('.lp-m-compose .lp-m-send').click()
        self.assertEqual(len(self.messages),1)
        reply.dispatch_event('compositionend')
        expect(second.locator('.lp-m-bubble')).to_have_count(2)
        self.assertEqual(self.messages[-1]['body'],'같이 해요')
        second.locator('.lp-m-compose textarea').fill('저장된 draft')
        second.locator('.lp-m-head button').last.click()
        expect(second.locator('#lpMessengerSheet')).not_to_be_visible()
        self.assertEqual(second.url,SITE+'/panel/')
        second.locator('#lpMessengerLauncher').click()
        expect(second.locator('.lp-m-compose textarea')).to_have_value('저장된 draft')
        second.locator('.lp-m-head button').first.click()
        expect(second.locator('.lp-m-person')).to_contain_text(NAMES[A])
        self.assertIsNone(second.evaluate('window._lpPanelThread'))
        second.evaluate('sessionChange(null)')
        expect(second.locator('.lp-m-person')).to_have_count(0)
        self.assertEqual(self.errors,[])

    def test_maximized_library_and_three_member_conversation(self):
        self.relations.append(dict(self.rel,user_b=C))
        host=self.visit(A,'/panel/',size=(1280,800),mobile=False)
        chaser=self.visit(B,'/panel/')
        keeper=self.visit(C,'/panel/',size=(844,390))
        host.locator('#lpMessengerLauncher').click()
        sheet=host.locator('#lpMessengerSheet')
        before=sheet.bounding_box()
        host.locator('#lpMessengerMaximize').click()
        expect(sheet).to_have_attribute('data-maximized','true')
        after=sheet.bounding_box()
        self.assertGreater(after['height'],before['height'])
        self.assertLessEqual(after['width'],after['height'])
        host.locator('[data-lp-tab="group"]').click()
        host.locator('[data-lp-action="create-group"]').click()
        form=host.locator('.lp-m-group-form')
        form.locator('input[name="roomName"]').fill('Night Racers')
        for uid in (B,C):
            form.locator(f'input[value="{uid}"]').check()
        form.locator('button[type="submit"]').click()
        expect(host.locator('#lpMessengerTitle')).to_have_text('Night Racers')
        room_id=next(iter(self.rooms))
        room=self.rooms[room_id]
        self.assertEqual(set(room['reads']),{A,B,C})
        host_field=host.locator('.lp-m-compose textarea')
        host_field.fill('Meet at the starting line')
        host.locator('.lp-m-compose .lp-m-send').click()
        expect(host.locator('.lp-m-bubble')).to_contain_text('Meet at the starting line')
        self.assertEqual([m['from_id'] for m in room['log']],[A])
        host_field.fill('Group only draft')

        def choose_tab(page,tab):
            target=page.locator(f'[data-lp-tab="{tab}"]')
            if not target.is_visible():
                page.locator('.lp-m-head button').first.click()
            target.click()

        def group_row(page):
            return page.locator('.lp-m-library [data-thread-key="group:'+room_id+'"]')

        first_message=room['log'][0].copy()
        for uid,page in [(B,chaser),(C,keeper)]:
            page.evaluate("r=>deliver('chat_members','INSERT',r)",{'room_id':room_id,'user_id':uid})
            page.evaluate("r=>deliver('chat_messages','INSERT',r)",first_message)
            page.locator('#lpMessengerLauncher').click()
            choose_tab(page,'group')
            expect(group_row(page)).to_contain_text('Night Racers')
            expect(group_row(page)).to_have_attribute('data-unread','true')
            expect(group_row(page).locator('.lp-m-members')).to_have_text('3')
        search=chaser.locator('.lp-m-search input')
        search.fill('absent room')
        expect(group_row(chaser)).to_have_count(0)
        search.fill('racers')
        expect(group_row(chaser)).to_contain_text(first_message['body'])
        search.fill('')
        # The conversation stays unread for each recipient until they actually open it.
        self.assertLess(room['reads'][B],first_message['created_at'])
        self.assertLess(room['reads'][C],first_message['created_at'])
        group_row(chaser).click()
        expect(chaser.locator('.lp-m-bubble')).to_contain_text(first_message['body'])
        chaser.wait_for_function("() => !document.querySelector('.lp-m-compose .lp-m-send:enabled')")
        chaser.locator('.lp-m-compose textarea').fill('합류할게요')
        chaser.locator('.lp-m-compose .lp-m-send').click()
        expect(chaser.locator('.lp-m-bubble')).to_have_count(2)
        self.assertGreaterEqual(room['reads'][B],first_message['created_at'])
        reply=room['log'][-1]
        host.evaluate("r=>{ deliver('chat_messages','INSERT',r);deliver('chat_messages','INSERT',r) }",reply)
        expect(host.locator('.lp-m-bubble')).to_have_count(2)
        expect(host.locator('.lp-m-bubble').last).to_contain_text('합류할게요')
        self.assertEqual(self.messages,[])
        expect(host.locator('.lp-m-library')).to_be_hidden()
        expect(host.locator('.lp-m-thread')).to_be_visible()
        choose_tab(host,'friends')
        host.locator('.lp-m-library [data-thread-key="'+B+'"]').click()
        expect(host_field).to_have_value('')
        host_field.fill('Personal draft')
        choose_tab(host,'group')
        group_row(host).click()
        expect(host_field).to_have_value('Group only draft')
        choose_tab(host,'friends')
        host.locator('.lp-m-library [data-thread-key="'+B+'"]').click()
        expect(host_field).to_have_value('Personal draft')
        host_field.press('Enter')
        expect(host.locator('.lp-m-bubble')).to_have_text('Personal draft')
        self.assertEqual([m['to_id'] for m in self.messages],[B])
        self.assertEqual(len(room['log']),2)

        # Third member, landscape phone: narrow-height keyboard, then portrait rotation.
        group_row(keeper).click()
        expect(keeper.locator('.lp-m-bubble')).to_have_count(2)
        landscape=keeper.locator('#lpMessengerSheet').bounding_box()
        self.assertLessEqual(landscape['width'],landscape['height'])
        self.assertLessEqual(landscape['height'],391)
        keeper.set_viewport_size({'width':390,'height':380})
        expect(keeper.locator('.lp-m-compose textarea')).to_be_in_viewport()
        expect(keeper.locator('.lp-m-compose .lp-m-send')).to_be_in_viewport()
        keeper.locator('.lp-m-compose textarea').fill('secret draft')
        room['reads'].pop(C)
        keeper.evaluate("r=>deliver('chat_members','DELETE',r)",{'room_id':room_id,'user_id':C})
        keeper.evaluate("window.dispatchEvent(new Event('focus'))")
        expect(keeper.locator('.lp-m-thread')).to_be_hidden()
        expect(group_row(keeper)).to_have_count(0)
        self.assertNotEqual(keeper.locator('.lp-m-compose textarea').input_value(),'secret draft')
        self.assertEqual(self.errors,[])

    def test_signed_out_game_and_deep_link(self):
        guest=self.visit(None,'/play/')
        expect(guest.get_by_role('button',name='Play')).to_be_visible()
        self.assertEqual(guest.evaluate('channels.length'),0)
        self.assertEqual(self.queries,[])
        guest.goto(SITE+'/messages/?friend='+A)
        link=guest.locator('#signedOutRoot .primary')
        expect(link).to_be_visible()
        self.assertIn('%3Ffriend%3D'+A,link.get_attribute('href'))
        self.assertEqual(self.errors,[])


if __name__ == '__main__':
    unittest.main()
