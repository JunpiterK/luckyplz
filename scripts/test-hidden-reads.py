"""Hidden ("appear offline") client behaviour against the REAL browser client code.

    python scripts/test-hidden-reads.py          (needs Python Playwright + Edge/Chromium; no network)

What runs for real: public/vendor/supabase.min.js (supabase-js 2.x), supabase-config.js, lpSocial.js,
lpPresence.js, lpInvite.js, lpNotify.js, lpMessengerBar.js and the /me/ and /auth/setup/ pages.
What is faked: (a) every request to the Supabase host is answered by a PostgREST emulator in this file (so the
real client produces real HTTP, real error shapes and real header handling), (b) Realtime is a recording stub
(channel.send / track / untrack / postgres_changes callbacks are captured, no websocket is ever opened),
(c) every other host is aborted. Nothing leaves the machine.

Covered:
  1. appear offline: no typing ping, no read mark (DM + group), badges stay; going online or dnd flushes the held
     marks exactly once per conversation
  2. the same invite delivered twice at once is handled once; hidden = no toast + no decline; dnd = one decline
  4. column-lock world (direct select of private columns -> 42501, get_my_profile works) and pre-lock world
     (get_my_profile -> PGRST202, direct select works): boot, status restore, /me/ save, nickname setup;
     the missing RPC is not probed on every heartbeat
(3, the status dot, lives in scripts/test-status-dot.py and re-uses the fixture below.)
"""
import json
import mimetypes
import re
import time
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import Error, expect, sync_playwright

PUBLIC = Path(__file__).resolve().parents[1] / 'public'
ORIGIN = 'https://luckyplz.test'
CONFIG = (PUBLIC / 'js/supabase-config.js').read_text(encoding='utf-8')
HOST = re.search(r"const SUPABASE_URL\s*=\s*'https://([^']+)'", CONFIG)[1]
SESSION_KEY = 'sb-' + HOST.split('.')[0] + '-auth-token'
A = '10000000-0000-4000-8000-000000000001'      # the signed-in user under test
B = '20000000-0000-4000-8000-000000000002'      # DM friend
C = '30000000-0000-4000-8000-000000000003'      # group member
ROOM = '40000000-0000-4000-8000-000000000004'
THREAD = '50000000-0000-4000-8000-000000000005'
NAMES = {A: 'Blue Fox', B: 'Nova Moon', C: 'Harbor Owl'}
PUBLIC_PROFILE_COLUMNS = {'id', 'nickname', 'battle_tag', 'avatar_url', 'bio', 'profile_complete', 'created_at', 'nickname_key'}


def iso(offset_seconds=0):
    return (datetime.now(timezone.utc) + timedelta(seconds=offset_seconds)).isoformat()


# Realtime is a recording stub; the websocket class is dead so nothing can connect anywhere.
INIT = r"""
(()=>{
  window.__rt={sent:[],tracked:[],handlers:[],channels:[]};
  window.WebSocket=class{constructor(){this.readyState=3;setTimeout(()=>{try{this.onerror&&this.onerror({})}catch(_){}},0)}send(){}close(){}addEventListener(){}removeEventListener(){}};
  document.hasFocus=()=>true;
  const wrap=sb=>{
    if(!sb||sb.__lpw)return sb; sb.__lpw=1;
    sb.channel=function(name,opts){
      const ch={name,opts,
        on(type,filter,cb){__rt.handlers.push({name,type,filter,cb});return this},
        subscribe(cb){setTimeout(()=>cb&&cb('SUBSCRIBED'),0);return this},
        async send(m){__rt.sent.push({name,m});return 'ok'},
        async track(p){__rt.tracked.push(['track',p&&p.manual_status]);return 'ok'},
        async untrack(){__rt.tracked.push(['untrack']);return 'ok'},
        presenceState(){return {}},unsubscribe(){}};
      __rt.channels.push(ch);return ch};
    sb.removeChannel=()=>Promise.resolve('ok');
    return sb};
  // diagnostics: status transitions and auth events with timestamps (printed when an assertion fails)
  window.__tl=[];const t0=performance.now(),note=x=>__tl.push(Math.round(performance.now()-t0)+':'+x);
  setInterval(()=>{try{const s=window.LpPresence&&LpPresence.getMyStatus();if(window.__lastS!==s){window.__lastS=s;note('status='+s)}}catch(_){}},10);
  let real;
  Object.defineProperty(window,'supabase',{configurable:true,get(){return real},set(v){
    real=v;const cc=v.createClient;v.createClient=function(){const c=wrap(cc.apply(this,arguments));
      try{c.auth.onAuthStateChange((e,s)=>note('auth '+e))}catch(_){}return c}}});
})();
"""


class Fixture:
    """One browser context + a PostgREST emulator. World switches are plain attributes."""

    def __init__(self, browser, size=(390, 844), mobile=True, signed_in=True, status='online'):
        self.browser = browser
        self.status = status               # profile_presence.manual_status (server truth)
        self.lock = False                  # column lock: direct select of private profile columns -> 42501
        self.rpc_missing = False           # get_my_profile does not exist (PGRST202)
        self.rpc_fail = False              # get_my_profile answers 57014 (statement timeout)
        self.profile_exists = True
        self.log = []                      # every request to the Supabase host
        self.unexpected = []
        self.invites = []                  # rows of game_invites (pending)
        self.bio = ''
        self.nickname = 'BlueFox'      # no space: the client nickname rules refuse 'Blue Fox'
        self.dms = [
            dict(id='dm1', thread_id=THREAD, from_id=B, to_id=A, body='hello one', created_at=iso(-90), read_at=None, deleted_at=None),
            dict(id='dm2', thread_id=THREAD, from_id=B, to_id=A, body='hello two', created_at=iso(-60), read_at=None, deleted_at=None),
        ]
        self.room_log = [dict(id=1, room_id=ROOM, from_id=C, body='group hello', created_at=iso(-50), deleted_at=None, edited_at=None)]
        self.room_read = {A: iso(-3600)}
        self.ctx = browser.new_context(viewport={'width': size[0], 'height': size[1]}, has_touch=mobile, is_mobile=mobile,
                                       locale='en-US', service_workers='block')
        self.ctx.add_init_script(INIT)
        if signed_in:
            self.ctx.add_init_script('try{if(!localStorage.getItem(%s))localStorage.setItem(%s,%s)}catch(_){}' % (
                json.dumps(SESSION_KEY), json.dumps(SESSION_KEY), json.dumps(json.dumps(self.session()))))
        self.ctx.route('**/*', self.respond)
        self.page = self.ctx.new_page()
        self.page.set_default_timeout(6000)
        self.errors = []
        self.page.on('pageerror', lambda e: self.errors.append(str(e)))

    def close(self):
        self.ctx.close()

    @staticmethod
    def session():
        return {'access_token': 'fixture-access-A', 'refresh_token': 'fixture-refresh-A', 'token_type': 'bearer', 'expires_in': 3600,
                'expires_at': int(time.time()) + 3600,
                'user': {'id': A, 'aud': 'authenticated', 'email': 'a@example.test', 'app_metadata': {'provider': 'google'},
                         'user_metadata': {'nickname': 'Blue Fox'}}}

    # ---- helpers for assertions -------------------------------------------------------------------------
    def calls(self, name=None, method=None):
        return [e for e in self.log if (name is None or e['name'] == name) and (method is None or e['method'] == method)]

    def dm_marks(self):
        return [e for e in self.calls('direct_messages', 'PATCH') if e['body'] and 'read_at' in e['body']]

    def group_marks(self):
        return self.calls('chat_members', 'PATCH') + self.calls('rpc/mark_group_chat_read', 'POST')

    def wait_booted(self):
        # isStatusKnown() is true for a page that has not booted yet (no account), so also wait for the presence channel,
        # which lpPresence opens only after its own status was read.
        self.page.wait_for_function(
            "(s)=>window.LpPresence&&LpPresence.isStatusKnown()&&LpPresence.getMyStatus()===s&&__rt.handlers.some(h=>h.type==='presence')", arg=self.status)

    def status_is(self, expected, test):
        got = self.page.evaluate('LpPresence.getMyStatus()')
        test.assertEqual(got, expected, 'timeline: %s' % self.page.evaluate('__tl'))

    def typing(self):
        return self.page.evaluate("__rt.sent.filter(s=>s.m&&s.m.event==='typing')")

    def unread_dm(self):
        return sum(1 for m in self.dms if m['to_id'] == A and not m['read_at'])

    def unread_group(self):
        return sum(1 for m in self.room_log if m['from_id'] != A and m['created_at'] > self.room_read[A])

    def my_profile_row(self):
        if not self.profile_exists:
            return None
        return {'id': A, 'nickname': self.nickname, 'email': 'a@example.test', 'avatar_url': None, 'bio': self.bio, 'role': 'user',
                'profile_complete': True, 'created_at': '2026-01-01T00:00:00Z', 'updated_at': '2026-01-01T00:00:00Z',
                'battle_tag': 'BlueFox#100001', 'terms_agreed_at': '2026-01-01T00:00:00Z', 'privacy_agreed_at': '2026-01-01T00:00:00Z',
                'marketing_agreed_at': None, 'nickname_needs_change': False, 'manual_status': self.status, 'last_seen_at': iso()}

    def open_site(self, path):
        self.page.goto(ORIGIN + path)

    # ---- PostgREST emulator ------------------------------------------------------------------------------
    def respond(self, route):
        req = route.request
        url = urlsplit(req.url)
        if url.hostname == 'luckyplz.test':
            return self.static(route, url)
        if url.hostname != HOST:
            return route.abort()
        cors = {'Access-Control-Allow-Origin': ORIGIN,
                'Access-Control-Allow-Headers': req.headers.get('access-control-request-headers', '*'),
                'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS', 'Access-Control-Expose-Headers': '*'}
        if req.method == 'OPTIONS':
            return route.fulfill(status=204, headers=cors)
        path = url.path
        q = {k: v[0] for k, v in parse_qs(url.query, keep_blank_values=True).items()}
        try:
            body = req.post_data_json if req.post_data else None
        except Exception:
            body = None
        if path == '/auth/v1/user':
            return route.fulfill(headers=cors, json=self.session()['user'])
        if not path.startswith('/rest/v1/'):
            self.unexpected.append((req.method, path))
            return route.fulfill(status=404, headers=cors, json={'error': 'fixture: unexpected'})
        name = path[len('/rest/v1/'):]
        entry = {'method': req.method, 'name': name, 'q': q, 'body': body, 'auth': req.headers.get('authorization'),
                 'accept': req.headers.get('accept', ''), 't': time.time()}
        self.log.append(entry)
        status, data = self.emulate(entry)
        if data is None:
            return route.fulfill(status=204 if status == 200 else status, headers=cors)
        if 'pgrst.object' in entry['accept'] and isinstance(data, list):
            data = data[0] if data else None
            if data is None:
                return route.fulfill(status=406, headers=cors, json={'code': 'PGRST116', 'message': 'no rows'})
        return route.fulfill(status=status, headers=cors, json=data)

    def static(self, route, url):
        path = url.path
        pages = {'/me/': 'me/index.html', '/auth/setup/': 'auth/setup/index.html', '/messages/': 'messages/index.html'}
        if path == '/__panel/':
            return route.fulfill(content_type='text/html; charset=utf-8', body=PANEL)
        if path in pages:
            return route.fulfill(content_type='text/html; charset=utf-8', body=(PUBLIC / pages[path]).read_bytes())
        if path == '/__blank/':
            return route.fulfill(content_type='text/html; charset=utf-8', body='<!doctype html><meta charset=utf-8><body></body>')
        target = PUBLIC / path.lstrip('/')
        if path.startswith(('/js/', '/css/', '/vendor/', '/assets/')) or path == '/build.json':
            if target.is_file():
                return route.fulfill(content_type=mimetypes.guess_type(str(target))[0] or 'application/octet-stream', body=target.read_bytes())
        return route.fulfill(status=200, content_type='text/plain', body='')

    def emulate(self, e):
        n, m, q, b = e['name'], e['method'], e['q'], e['body']
        if n == 'rpc/get_my_profile':
            if self.rpc_missing:
                return 404, {'code': 'PGRST202', 'message': 'Could not find the function public.get_my_profile'}
            if self.rpc_fail:
                return 500, {'code': '57014', 'message': 'canceling statement due to statement timeout'}
            return 200, self.my_profile_row()
        if n == 'rpc/set_manual_status':
            if b.get('p_status') not in ('online', 'dnd', 'offline'):
                return 400, {'code': 'P0001', 'message': 'bad_status'}
            self.status = b['p_status']
            return 200, self.status
        if n in ('rpc/presence_heartbeat', 'rpc/publish_friend_activity'):
            return 200, None
        if n == 'rpc/get_friend_activities':
            return 200, []
        if n == 'rpc/my_sanctions':
            return 200, {'ok': True, 'notices': [], 'active': []}
        if n == 'rpc/dm_inbox':
            mine = [d for d in self.dms if A in (d['from_id'], d['to_id'])]
            if not mine:
                return 200, []
            last = mine[-1]
            return 200, [dict(friend_id=B, friend_nickname=NAMES[B], friend_avatar=None, friend_authed=True, last_created_at=last['created_at'],
                              last_body=last['body'], last_from_me=last['from_id'] == A,
                              unread_count=sum(1 for d in mine if d['to_id'] == A and not d['read_at']))]
        if n == 'rpc/get_dm_thread_messages':
            return 200, [dict(d, attachment_url=None, attachment_type=None, attachment_size=None, attachment_name=None, reply_to_id=None) for d in self.dms]
        if n == 'rpc/group_chat_list':
            last = self.room_log[-1]
            return 200, [dict(room_id=ROOM, name='Night Racers', icon_emoji='x', owner_id=C, my_role='member', member_count=2,
                              last_message_at=last['created_at'], last_body=last['body'], last_from_id=last['from_id'],
                              last_from_nick=NAMES[last['from_id']], unread_count=self.unread_group())]
        if n == 'rpc/group_chat_members':
            return 200, [dict(user_id=A, nickname=NAMES[A], profile_complete=True, role='member'),
                         dict(user_id=C, nickname=NAMES[C], profile_complete=True, role='owner')]
        if n == 'rpc/mark_group_chat_read':
            self.room_read[A] = iso()
            return 200, None
        if n == 'chat_messages' and m == 'GET':
            return 200, [dict(r, attachment_url=None, attachment_type=None, attachment_size=None, attachment_name=None, reply_to_id=None)
                         for r in reversed(self.room_log)]
        if n == 'chat_members' and m == 'PATCH':
            self.room_read[A] = max(self.room_read[A], b['last_read_at'])
            return 200, None
        if n == 'direct_messages' and m == 'PATCH':
            through = q.get('created_at', '').replace('lte.', '')
            for d in self.dms:
                if d['to_id'] == A and not d['read_at'] and (not through or d['created_at'] <= through):
                    d['read_at'] = b['read_at']
            return 200, None
        if n == 'friendships' and m == 'GET':
            return 200, [dict(user_a=A, user_b=B, requester_id=A, status='accepted', blocked_by=None, created_at=iso(-9999), accepted_at=iso(-9999)),
                         dict(user_a=A, user_b=C, requester_id=A, status='accepted', blocked_by=None, created_at=iso(-9999), accepted_at=iso(-9999))]
        if n in ('thread_mutes', 'message_reactions') and m == 'GET':
            return 200, []
        if n == 'game_invites' and m == 'GET':
            return 200, list(self.invites)
        if n == 'rpc/respond_game_invite':
            return 200, {'ok': True}
        if n == 'profiles':
            return self.profiles(e)
        if n == 'rpc/get_my_battle_tag':
            return 200, 'BlueFox#100001'
        if n == 'rpc/suggest_battle_tag_name':
            return 200, 'MistyLynx'
        if n == 'rpc/check_nickname_available':
            return 200, [{'available': True, 'reason': None}]
        if n == 'rpc/nickname_cooldown_remaining':
            return 200, 0
        if n == 'rpc/finish_player_setup':
            self.profile_exists = True
            self.nickname = b['p_nickname']
            return 200, self.my_profile_row()
        self.unexpected.append((m, n))
        return 404, {'code': 'PGRST202', 'message': 'fixture: unexpected ' + n}

    def profiles(self, e):
        m, q, b = e['method'], e['q'], e['body']
        if m == 'GET':
            cols = [c.strip() for c in q.get('select', '*').split(',')]
            if self.lock and (any(c not in PUBLIC_PROFILE_COLUMNS for c in cols)):
                return 403, {'code': '42501', 'message': 'permission denied for table profiles'}
            ids = [i for i in re.findall(r'[0-9a-f-]{36}', q.get('id', ''))]
            pool = {A: dict(id=A, nickname=self.nickname, battle_tag='BlueFox#100001', avatar_url=None, bio=self.bio, profile_complete=True,
                            created_at='2026-01-01T00:00:00Z', email='a@example.test', role='user', updated_at='x',
                            manual_status=self.status, terms_agreed_at='x', privacy_agreed_at='x', marketing_agreed_at=None),
                    B: dict(id=B, nickname=NAMES[B], battle_tag='NovaMoon#100002', avatar_url=None, bio='', profile_complete=True, created_at='x'),
                    C: dict(id=C, nickname=NAMES[C], battle_tag='HarborOwl#100003', avatar_url=None, bio='', profile_complete=True, created_at='x')}
            if not self.profile_exists:
                pool.pop(A)
            rows = [pool[i] for i in (ids or list(pool)) if i in pool]
            if cols != ['*']:
                rows = [{c: r.get(c) for c in cols} for r in rows]
            return 200, rows
        if m == 'PATCH':
            if (b or {}).get('bio') is not None:
                self.bio = b['bio'] or ''
            if (b or {}).get('nickname'):
                self.nickname = b['nickname']
            return 200, [{'id': A}] if self.profile_exists else []
        if m == 'POST':
            self.profile_exists = True
            self.nickname = (b or {}).get('nickname', self.nickname)
            return 201, None
        return 200, []


PANEL = """<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<body style="background:#101c2b;min-height:100vh"><button>Play</button>
<script src="/vendor/supabase.min.js"></script><script src="/js/supabase-config.js"></script>
<script src="/js/lpSocial.js"></script><script src="/js/lpGames.js"></script><script src="/js/lpPresence.js"></script>
<script src="/js/lpInvite.js"></script><script src="/js/lpNotify.js"></script><script src="/js/lpMessengerBar.js"></script></body>"""


def launch(pw):
    for opts in ({'channel': 'msedge'}, {}):
        try:
            return pw.chromium.launch(headless=True, **opts)
        except Error:
            pass
    raise unittest.SkipTest('Install Edge or Playwright Chromium')


class Base(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pw = sync_playwright().start()
        cls.addClassCleanup(cls.pw.stop)
        cls.browser = launch(cls.pw)
        cls.addClassCleanup(cls.browser.close)

    def fx(self, **kw):
        f = Fixture(self.browser, **kw)
        self.addCleanup(f.close)
        return f

    def boot_panel(self, f, known=True):
        f.open_site('/__panel/')
        if known:
            f.wait_booted()
        f.page.wait_for_function("window.LpNotify && window.LpMessengerPanel")

    def assertClean(self, f, allow_lock=False):
        # supabase-js navigator.locks time out when a fake clock jumps 46 s at once: a test-harness artefact
        errors = [e for e in f.errors if not (allow_lock and re.search(r'Lock "lock:sb-', e))]
        self.assertEqual(errors, [], 'page errors')


# ======================================================================================================
# 1. appear offline: no typing ping, no read mark, badges stay; flush exactly once on online / dnd
# ======================================================================================================
class HiddenReads(Base):
    def open_conversations(self, f):
        """Open the real messenger sheet: the DM with B, then (via the list) the group room."""
        page = f.page
        page.locator('#lpMessengerLauncher').click()
        page.wait_for_function("document.querySelector('#lpMessengerSheet').open")
        page.evaluate("LpMessengerPanel.openChat(%s)" % json.dumps(B))
        expect(page.locator('.lp-m-bubble')).to_have_count(2)
        page.wait_for_timeout(400)      # readVisible() would have written by now
        dm_calls = len(f.dm_marks())
        page.evaluate("LpMessengerPanel.openGroup(%s)" % json.dumps(ROOM))
        expect(page.locator('.lp-m-bubble')).to_have_count(1)
        page.wait_for_timeout(400)
        return dm_calls

    def typing_probe(self, f):
        """Type the way /messages/ does (composer input -> LpSocial.sendTyping(threadKey)) in a DM thread and in the group."""
        f.page.evaluate("""([thread,room])=>{
            window.__off=[LpSocial.subscribeToTyping(thread,()=>{}),LpSocial.subscribeToTyping(room,()=>{})];
        }""", [THREAD, ROOM])
        f.page.evaluate("async([thread,room])=>{await LpSocial.sendTyping(thread);await LpSocial.sendTyping(room)}", [THREAD, ROOM])
        f.page.wait_for_timeout(150)
        return len(f.typing())

    def test_offline_holds_everything_then_online_flushes_once(self):
        f = self.fx(status='offline')
        self.boot_panel(f)
        self.assertEqual(f.page.evaluate('LpPresence.getMyStatus()'), 'offline')
        f.page.wait_for_function('LpNotify.getCounts().userId===%s&&LpNotify.getCounts().unread===3' % json.dumps(A))
        before = f.page.evaluate('LpNotify.getCounts()')
        self.open_conversations(f)

        self.assertEqual(f.dm_marks(), [], 'DM read mark sent while hidden')
        self.assertEqual(f.group_marks(), [], 'group read mark sent while hidden')
        self.assertEqual(f.unread_dm(), 2)
        self.assertEqual(f.unread_group(), 1)
        self.assertEqual(self.typing_probe(f), 0, 'typing ping sent while hidden')
        self.assertEqual(f.page.evaluate('LpNotify.getCounts().unread'), before['unread'], 'unread badge changed while hidden')
        self.assertEqual(f.page.evaluate("__rt.tracked.filter(t=>t[0]==='track').length"), 0, 'a hider was tracked in the presence channel')
        self.assertEqual(f.calls('rpc/publish_friend_activity') and [c['body']['p_online'] for c in f.calls('rpc/publish_friend_activity')
                                                                     if c['body']['p_online']], [], 'online activity published')
        # leave the conversation and use the real picker in the header
        f.page.locator('.lp-m-head button').first.click()
        f.page.locator('#lpMessengerStatus').click()
        f.page.locator('#lpMessengerStatusMenu button[data-status="online"]').click()
        f.page.wait_for_function("LpPresence.getMyStatus()==='online'")
        f.page.wait_for_timeout(700)
        self.assertEqual(len(f.dm_marks()), 1, 'held DM read mark must flush exactly once')
        self.assertEqual(len(f.group_marks()), 1, 'held group read mark must flush exactly once')
        self.assertEqual(f.unread_dm(), 0)
        self.assertEqual(f.unread_group(), 0)
        self.assertEqual(f.dm_marks()[0]['body'].keys(), {'read_at'})
        # nothing more happens later (no second flush, no repeated mark from heartbeat / re-render)
        f.page.evaluate("document.dispatchEvent(new Event('visibilitychange'));window.dispatchEvent(new Event('focus'))")
        f.page.wait_for_timeout(700)
        self.assertEqual((len(f.dm_marks()), len(f.group_marks())), (1, 1))
        # positive control: the same probe sends once online, so the zero above means something
        f.page.evaluate("async([t,r])=>{await new Promise(x=>setTimeout(x,3000));await LpSocial.sendTyping(t);await LpSocial.sendTyping(r)}", [THREAD, ROOM])
        f.page.wait_for_timeout(150)
        self.assertEqual(len(f.typing()), 2, 'positive control: typing must be sent once visible')
        self.assertClean(f)

    def test_dnd_also_flushes_once(self):
        f = self.fx(status='offline')
        self.boot_panel(f)
        f.page.wait_for_function('LpNotify.getCounts().unread===3')
        self.open_conversations(f)
        self.assertEqual((f.dm_marks(), f.group_marks()), ([], []))
        f.page.evaluate("LpPresence.setMyStatus('dnd')")
        f.page.wait_for_function("LpPresence.getMyStatus()==='dnd'")
        f.page.wait_for_timeout(700)
        self.assertEqual((len(f.dm_marks()), len(f.group_marks())), (1, 1))
        self.assertEqual((f.unread_dm(), f.unread_group()), (0, 0))
        f.page.evaluate("LpPresence.setMyStatus('online')")
        f.page.wait_for_function("LpPresence.getMyStatus()==='online'")
        f.page.wait_for_timeout(500)
        self.assertEqual((len(f.dm_marks()), len(f.group_marks())), (1, 1), 'dnd -> online must not flush again')
        self.assertClean(f)

    def test_offline_to_offline_noop_and_unknown_status_also_holds(self):
        """An unreadable own status is treated as hidden: nothing sent; when the read recovers the marks go out once."""
        f = self.fx(status='online')
        f.rpc_fail = True
        f.open_site('/__panel/')
        f.page.wait_for_function("window.LpPresence&&window.LpNotify&&window.LpMessengerPanel")
        f.page.wait_for_function("LpPresence.getMyStatus()==='unknown'")
        f.page.wait_for_function('LpNotify.getCounts().unread===3')
        self.open_conversations(f)
        self.assertEqual((f.dm_marks(), f.group_marks()), ([], []), 'read marks sent while the own status is unknown')
        self.assertEqual(self.typing_probe(f), 0, 'typing sent while the own status is unknown')
        self.assertEqual(f.page.evaluate("__rt.tracked.filter(t=>t[0]==='track').length"), 0)
        f.rpc_fail = False                 # the read recovers on the next retry; fire the retry through the storage hook
        f.page.evaluate("window.dispatchEvent(Object.assign(new Event('storage'),{key:'lp_status_sync'}))")
        f.page.wait_for_function("LpPresence.getMyStatus()==='online'")
        f.page.wait_for_timeout(700)
        self.assertEqual((len(f.dm_marks()), len(f.group_marks())), (1, 1))
        self.assertClean(f)

    def test_messages_page_typing_and_read_marks_while_hidden(self):
        """The real /messages/ page: typing into the composer of a DM while hidden sends no ping and no read mark."""
        f = self.fx(status='offline', size=(1280, 800), mobile=False)
        f.open_site('/messages/?friend=' + B)
        f.page.wait_for_function("window.LpPresence && LpPresence.isStatusKnown()")
        f.page.wait_for_function("document.querySelectorAll('.bubble-row.them').length>0")
        f.page.wait_for_timeout(500)
        self.assertEqual(f.dm_marks(), [], 'messages page wrote a read mark while hidden')
        f.page.locator('#composerInput').click()
        f.page.keyboard.type('typing while hidden', delay=20)
        f.page.wait_for_timeout(300)
        self.assertEqual(len(f.typing()), 0, 'messages page sent a typing ping while hidden')
        self.assertEqual(f.unread_dm(), 2)
        f.page.evaluate("LpPresence.setMyStatus('online')")
        f.page.wait_for_function("LpPresence.getMyStatus()==='online'")
        f.page.wait_for_timeout(700)
        self.assertEqual(len(f.dm_marks()), 1)
        f.page.wait_for_timeout(3000)          # sendTyping is throttled to one per 2.8 s, hidden attempts included
        f.page.locator('#composerInput').fill('')
        f.page.keyboard.type('now visible', delay=20)
        f.page.wait_for_timeout(300)
        self.assertGreaterEqual(len(f.typing()), 1, 'positive control: typing ping is sent once visible')


# ======================================================================================================
# 2. incoming invites
# ======================================================================================================
class Invites(Base):
    INVITE = None

    def invite_row(self):
        return dict(id='inv-1', from_id=B, to_id=A, game_type='roulette', status='pending', created_at=iso(-2))

    def deliver_twice(self, f, row):
        """Realtime INSERT twice in one tick + the catch-up path (visibilitychange -> select) racing them."""
        f.invites = [row]
        f.page.evaluate("""row=>{
            const h=__rt.handlers.filter(x=>x.type==='postgres_changes'&&x.filter.table==='game_invites'&&x.filter.event==='INSERT');
            if(h.length!==1)throw new Error('expected one INSERT handler, got '+h.length);
            h[0].cb({new:row});h[0].cb({new:row});
            document.dispatchEvent(new Event('visibilitychange'));
        }""", row)
        f.page.wait_for_timeout(900)

    def responses(self, f):
        return [c for c in f.calls('rpc/respond_game_invite')]

    def toasts(self, f):
        return f.page.locator('.lp-invite-toast').count()

    def test_visible_user_sees_one_toast(self):
        f = self.fx(status='online')
        self.boot_panel(f)
        self.deliver_twice(f, self.invite_row())
        self.assertEqual(self.toasts(f), 1)
        self.assertEqual(self.responses(f), [])
        # a later redelivery (reconnect catch-up) of the same invite is still ignored
        f.page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
        f.page.wait_for_timeout(500)
        self.assertEqual(self.toasts(f), 1)
        self.assertClean(f)

    def test_hidden_user_gets_no_toast_and_no_decline(self):
        f = self.fx(status='offline')
        self.boot_panel(f)
        self.deliver_twice(f, self.invite_row())
        self.assertEqual(self.toasts(f), 0, 'hidden user saw an invite toast')
        self.assertEqual(self.responses(f), [], 'hidden user auto-declined (that would tell the sender)')
        # still fresh and now visible: the slot was released, so a catch-up shows it once
        f.page.evaluate("LpPresence.setMyStatus('online')")
        f.page.wait_for_function("LpPresence.getMyStatus()==='online'")
        f.page.wait_for_timeout(400)
        shown_without_catchup = self.toasts(f)
        f.page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
        f.page.wait_for_timeout(700)
        self.assertEqual(self.toasts(f), 1, 'a still-fresh invite is shown once after going visible (needs a catch-up trigger)')
        self.assertEqual(self.responses(f), [])
        print('    info: toast count right after going online, before any catch-up trigger: %d' % shown_without_catchup)
        self.assertClean(f)

    def test_unknown_status_is_silent_too(self):
        f = self.fx(status='online')
        f.rpc_fail = True
        f.open_site('/__panel/')
        f.page.wait_for_function("window.LpPresence&&window.LpInvite&&LpPresence.getMyStatus()==='unknown'")
        f.page.wait_for_function("__rt.handlers.some(x=>x.filter&&x.filter.table==='game_invites')")
        self.deliver_twice(f, self.invite_row())
        self.assertEqual((self.toasts(f), len(self.responses(f))), (0, 0))
        self.assertClean(f)

    def test_dnd_declines_exactly_once_and_shows_nothing(self):
        f = self.fx(status='dnd')
        self.boot_panel(f)
        self.deliver_twice(f, self.invite_row())
        self.assertEqual(self.toasts(f), 0)
        rs = self.responses(f)
        self.assertEqual(len(rs), 1, 'dnd must auto-decline exactly once, got %d' % len(rs))
        self.assertEqual(rs[0]['body'], {'p_invite_id': 'inv-1', 'p_action': 'decline'})
        # a different invite is declined separately
        row2 = dict(self.invite_row(), id='inv-2')
        f.invites = [row2]
        f.page.evaluate("row=>__rt.handlers.find(x=>x.filter&&x.filter.table==='game_invites'&&x.filter.event==='INSERT').cb({new:row})", row2)
        f.page.wait_for_timeout(500)
        self.assertEqual([r['body']['p_invite_id'] for r in self.responses(f)], ['inv-1', 'inv-2'])
        self.assertClean(f)

    def test_catchup_then_realtime_order_is_also_deduped(self):
        f = self.fx(status='dnd')
        self.boot_panel(f)
        row = self.invite_row()
        f.invites = [row]
        f.page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")      # catch-up first ...
        f.page.evaluate("row=>__rt.handlers.find(x=>x.filter&&x.filter.table==='game_invites'&&x.filter.event==='INSERT').cb({new:row})", row)
        f.page.wait_for_timeout(900)
        self.assertEqual(len(self.responses(f)), 1)


# ======================================================================================================
# 4. column-lock world and pre-lock world
# ======================================================================================================
class Worlds(Base):
    def private_selects(self, f):
        bad = []
        for c in f.calls('profiles', 'GET'):
            cols = [x.strip() for x in c['q'].get('select', '*').split(',')]
            if any(x not in PUBLIC_PROFILE_COLUMNS for x in cols):
                bad.append(c['q'].get('select'))
        return bad

    def probes(self, f):
        return len(f.calls('rpc/get_my_profile'))

    def heartbeats(self, f, n):
        # the interval is registered a moment after the status is known: wait for the first (immediate) beat
        f.page.wait_for_function("true")
        deadline = time.time() + 5
        while not f.calls('rpc/presence_heartbeat') and time.time() < deadline:
            f.page.wait_for_timeout(50)
        for _ in range(n):
            f.page.clock.run_for(46000)
            f.page.wait_for_timeout(250)

    # ---- column lock: SQL applied --------------------------------------------------------------------
    def test_locked_world_boot_restore_and_heartbeat(self):
        for status in ('offline', 'dnd', 'online'):
            f = self.fx(status=status)
            f.lock = True
            f.page.clock.install()
            self.boot_panel(f)
            f.status_is(status, self)
            self.assertEqual(f.page.evaluate("__rt.tracked.filter(t=>t[0]==='track').map(t=>t[1])"), [] if status == 'offline' else [status])
            self.assertEqual(self.private_selects(f), [], 'client selected a private profile column (42501 in production)')
            self.heartbeats(f, 2)
            f.status_is(status, self)
            self.assertEqual(f.page.evaluate("LpPresence.isStatusKnown()"), True)
            self.assertEqual(self.private_selects(f), [])
            self.assertGreaterEqual(len(f.calls('rpc/presence_heartbeat')), 3, 'timeline: %s' % f.page.evaluate('__tl'))
            # status restore after a reload (fresh page, same server truth)
            f.page.reload()
            f.wait_booted()
            f.status_is(status, self)
            self.assertClean(f, allow_lock=True)
            f.close()

    def test_locked_world_me_page_save_and_setup(self):
        f = self.fx(status='dnd', size=(1280, 800), mobile=False)
        f.lock = True
        f.open_site('/me/')
        expect(f.page.locator('#nicknameInput')).to_have_value('BlueFox')
        f.page.wait_for_function("window.LpPresence&&LpPresence.isStatusKnown()")
        self.assertEqual(f.page.evaluate('LpPresence.getMyStatus()'), 'dnd')
        f.page.locator('#bioInput').fill('hello from the locked world')
        expect(f.page.locator('#saveBtn')).to_be_enabled()
        f.page.locator('#saveBtn').click()
        f.page.wait_for_function("document.getElementById('nicknameMsg').textContent.length>0 || true")
        f.page.wait_for_timeout(900)
        patches = f.calls('profiles', 'PATCH')
        self.assertEqual(len(patches), 1)
        self.assertEqual(patches[0]['q'].get('select'), 'id', 'UPDATE must not RETURN private columns')
        self.assertEqual(f.bio, 'hello from the locked world')
        self.assertEqual(self.private_selects(f), [])
        self.assertEqual(f.page.locator('#nicknameMsg.err, .field-msg.err:visible').count(), 0, 'an error message is showing after save')
        self.assertEqual(f.page.evaluate('LpPresence.getMyStatus()'), 'dnd', 'saving the profile disturbed the status')
        self.assertClean(f)

    def test_locked_world_nickname_setup_for_a_new_member(self):
        f = self.fx(status='online', size=(390, 844))
        f.lock = True
        f.profile_exists = False
        f.open_site('/auth/setup/?next=%2F__blank%2F')
        expect(f.page.locator('#nicknameInput')).to_be_visible()
        f.page.locator('#nicknameInput').fill('FreshFox')
        expect(f.page.locator('#nicknameStatus')).to_have_class(re.compile(r'\bok\b'))
        expect(f.page.locator('#submitBtn')).to_be_enabled()
        f.page.locator('#submitBtn').click()
        f.page.wait_for_url(ORIGIN + '/__blank/')
        self.assertEqual(len(f.calls('rpc/finish_player_setup')), 1)
        self.assertEqual(self.private_selects(f), [])
        self.assertClean(f)

    # ---- pre-lock world: client deployed first, SQL not applied --------------------------------------
    def test_prelock_world_boot_restore_and_single_probe(self):
        for status in ('offline', 'dnd'):
            f = self.fx(status=status)
            f.rpc_missing = True
            f.page.clock.install()
            self.boot_panel(f)
            f.status_is(status, self)
            self.assertEqual(f.page.evaluate("__rt.tracked.filter(t=>t[0]==='track').length"), 0 if status == 'offline' else 1)
            after_boot = self.probes(f)
            self.assertLessEqual(after_boot, 2, 'at most one probe per module (supabase-config + lpPresence) per page load')
            self.heartbeats(f, 4)
            self.assertEqual(self.probes(f), after_boot, 'get_my_profile probed again on a heartbeat (%d -> %d)' % (after_boot, self.probes(f)))
            f.status_is(status, self)
            self.assertGreaterEqual(len([c for c in f.calls('profiles', 'GET') if c['q'].get('select') == 'manual_status']), 5, 'fallback read missing')
            self.assertClean(f, allow_lock=True)
            f.close()

    def test_prelock_world_me_page_save_and_setup(self):
        f = self.fx(status='online', size=(1280, 800), mobile=False)
        f.rpc_missing = True
        f.open_site('/me/')
        expect(f.page.locator('#nicknameInput')).to_have_value('BlueFox')
        f.page.locator('#bioInput').fill('hello from the old world')
        f.page.locator('#saveBtn').click()
        f.page.wait_for_timeout(900)
        self.assertEqual(f.bio, 'hello from the old world')
        self.assertEqual(f.page.locator('.field-msg.err:visible').count(), 0)
        probes = self.probes(f)
        self.assertLessEqual(probes, 2, 'RPC probed %d times on /me/ (missing RPC must be remembered per page)' % probes)
        self.assertClean(f)
        g = self.fx(status='online')
        g.rpc_missing = True
        g.profile_exists = False
        g.open_site('/auth/setup/?next=%2F__blank%2F')
        g.page.locator('#nicknameInput').fill('OldWorld')
        expect(g.page.locator('#nicknameStatus')).to_have_class(re.compile(r'\bok\b'))
        g.page.locator('#submitBtn').click()
        g.page.wait_for_url(ORIGIN + '/__blank/')
        self.assertClean(g)

    def test_messages_page_profile_read_failure_does_not_open_setup(self):
        """FIXED 2026-12-06 (public/messages/index.html boot): ensureProfile() without throwOnError turns a transient
        get_my_profile failure (statement timeout) into 'no profile', and the page sends a complete member to
        /auth/setup/. Flip this to a normal test once the page passes {throwOnError:true} and shows a retry instead."""
        f = self.fx(status='online')
        f.rpc_fail = True
        f.open_site('/messages/')
        f.page.wait_for_timeout(2500)
        self.assertNotIn('/auth/setup/', f.page.url)

    def test_the_lock_arrives_while_a_prelock_page_is_open(self):
        f = self.fx(status='dnd')
        f.rpc_missing = True
        f.page.clock.install()
        self.boot_panel(f)
        f.lock, f.rpc_missing, f.status = True, False, 'offline'     # SQL applied, status changed meanwhile
        self.heartbeats(f, 1)
        self.assertEqual(f.page.evaluate('LpPresence.getMyStatus()'), 'offline')
        self.assertEqual(f.page.evaluate('LpPresence.isStatusKnown()'), True)
        self.assertEqual(f.page.evaluate("__rt.tracked.at(-1)[0]"), 'untrack')
        self.assertClean(f, allow_lock=True)


if __name__ == '__main__':
    unittest.main(verbosity=2)
