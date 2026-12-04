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
NAMES = {A: 'Blue Fox', B: 'Nova Moon'}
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
 in(){return this},is(){return this},single(){return this},maybeSingle(){return this},
 update(data){q.op='update';q.row=data;return this},insert(data){q.op='insert';q.row=data;return this},
 setHeader(k,v){q.token=v;return this},
 then(ok,fail){return fetch('/__db',{method:'POST',body:JSON.stringify(q)}).then(r=>r.json()).then(ok,fail)}
 };
}
function deliver(table,event,row){for(const ch of [...channels])for(const [f,cb] of ch.events){
 if(f.table!==table || (f.event!==event && f.event!=='*'))continue;
 const [key,id]=f.filter.split('=eq.');if(row[key]===id)cb({new:row,old:{}});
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

    def answer(self, route):
        path = urlsplit(route.request.url).path
        if not route.request.url.startswith(SITE + '/'):
            return route.abort()
        if path == '/__db':
            q = json.loads(route.request.post_data)
            self.queries.append(q)
            name, uid = q['table'], q['uid']
            other = A if uid == B else B
            data = []
            if name == 'friendships' and uid in NAMES:
                if q['op'] == 'update':
                    self.assertEqual(q['filters']['requester_id'], other)
                    self.rel.update(q['row'])
                data = [self.rel.copy()]
            elif name == 'profiles':
                data = [{'id':other,'nickname':NAMES[other],'battle_tag':'Nova#100001','profile_complete':True}]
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
                data = self.messages if self.rel['status'] == 'accepted' else []
            elif name == 'dm_inbox' and self.messages:
                last = self.messages[-1]
                data = [dict(friend_id=other,friend_nickname=NAMES[other],last_created_at=last['created_at'],
                             last_body=last['body'],last_from_me=last['from_id']==uid,
                             unread_count=sum(m['to_id']==uid and not m['read_at'] for m in self.messages))]
            return route.fulfill(json={'data':data})
        if path == '/messages/':
            return route.fulfill(path=PUBLIC / 'messages' / 'index.html',content_type='text/html; charset=utf-8')
        if path == '/css/lp-messenger.css':
            return route.fulfill(path=PUBLIC / path[1:],content_type='text/css')
        if path in ('/play/','/panel/'):
            panel='<script src="/js/lpMessengerBar.js"></script>' if path=='/panel/' else ''
            return route.fulfill(body='<body><button>Play</button><script src="/js/supabase-config.js"></script>'
                '<script src="/js/lpSocial.js"></script><script src="/js/lpNotify.js"></script>'+panel+'</body>',content_type='text/html')
        if path == '/build.json':
            return route.fulfill(path=PUBLIC / 'build.json',content_type='application/json')
        if path == '/js/supabase-config.js':
            return route.fulfill(body=TRANSPORT,content_type='text/javascript')
        if path in ('/js/lpSocial.js','/js/lpNotify.js','/js/lpGames.js','/js/lpMessengerBar.js'):
            return route.fulfill(path=PUBLIC / path.lstrip('/'),content_type='text/javascript; charset=utf-8')
        return route.fulfill(body='',content_type='text/javascript')

    def visit(self,uid,path):
        ctx=self.browser.new_context(viewport={'width':390,'height':844},has_touch=True,is_mobile=True,locale='ko-KR')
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
        expect(receiver.locator('[data-join-friend]')).to_have_text('같이 플레이')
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
        first.locator('.lp-m-send').click()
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
        second.locator('.lp-m-send').click()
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
