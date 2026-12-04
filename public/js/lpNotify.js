/*
  Lucky Please — Notifications (in-page + foreground OS only)

  Why no Service Worker? CLAUDE.md explicitly forbids re-introducing
  one ("Stale-SW debugging cost hours during the April 2026 Lotto
  redesign"). Without an SW we cannot receive Web Push when the tab
  is closed — that's the trade-off. We DO support:
    • Foreground in-app toast      (no permission needed)
    • Native OS notification       (Notification API w/o SW — works
                                     when the tab is hidden but the
                                     browser process is still alive)
    • Click-to-open the thread     (window.focus() + URL handler)

  Suppression: if the user is currently viewing the relevant thread
  (window._lpActiveThread is set), we don't notify — they're already
  reading. The /messages/ page sets/clears this flag.

  Permission policy: never ask on page load. The /messages/ page
  shows an inline opt-in banner the first time they open it; clicking
  the banner triggers Notification.requestPermission. Everything
  works without permission via the in-app toast fallback.
*/
(function(){
    if (window.LpNotify) return;

    const PREF_KEY = 'luckyplz_notify_pref';

    function getPref(){
        try { return localStorage.getItem(PREF_KEY) || 'default'; } catch(_) { return 'default'; }
    }
    function setPref(v){
        try { localStorage.setItem(PREF_KEY, v); } catch(_) {}
    }

    function permissionState(){
        if (!('Notification' in window)) return 'unsupported';
        return Notification.permission; // 'default' | 'granted' | 'denied'
    }

    async function requestPermission(){
        if (!('Notification' in window)) return 'unsupported';
        if (Notification.permission === 'granted') { setPref('wants'); return 'granted'; }
        if (Notification.permission === 'denied')  { setPref('declined'); return 'denied'; }
        try {
            const r = await Notification.requestPermission();
            setPref(r === 'granted' ? 'wants' : 'declined');
            return r;
        } catch(_) { return 'denied'; }
    }

    /* ---- In-app toast ---------------------------------------- */
    /* Stack of slide-in cards in the top-right corner. Each carries
       its own onClick so multiple stacked toasts route correctly when
       tapped. Auto-dismiss after 5 s; manual dismiss via the × button
       or via tapping the body (which fires onClick first). */
    let toastWrap = null;
    function ensureToastWrap(){
        if (toastWrap && document.body.contains(toastWrap)) return toastWrap;
        toastWrap = document.createElement('div');
        toastWrap.id = 'lpNotifyToasts';
        toastWrap.style.cssText =
            'position:fixed;top:16px;right:16px;z-index:10000;'
            +'display:flex;flex-direction:column;gap:8px;'
            +'pointer-events:none;max-width:90vw;width:340px';
        document.body.appendChild(toastWrap);
        return toastWrap;
    }

    function _safeText(s){
        return String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    }

    function showToast({title, body, icon, onClick}){
        const wrap = ensureToastWrap();
        const t = document.createElement('div');
        t.style.cssText =
            'pointer-events:auto;cursor:pointer;'
            +'background:rgba(14,14,28,.95);border:1px solid rgba(0,217,255,.4);'
            +'border-radius:14px;padding:11px 12px;display:flex;gap:10px;align-items:center;'
            +'backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);'
            +'box-shadow:0 12px 30px rgba(0,0,0,.5);'
            +'transform:translateX(120%);transition:transform .25s cubic-bezier(.2,.8,.4,1);'
            +'font-family:"Noto Sans KR",sans-serif;color:#fff';
        const avatarHtml = icon
            ? `<img src="${_safeText(icon)}" referrerpolicy="no-referrer" alt="" style="width:36px;height:36px;border-radius:50%;flex-shrink:0;object-fit:cover;background:#000">`
            : `<div style="width:36px;height:36px;border-radius:50%;background:linear-gradient(135deg,#FF6B35,#FF6B8B);display:flex;align-items:center;justify-content:center;font-weight:900;color:#fff;flex-shrink:0;font-size:.92em">${_safeText((title||'?').charAt(0).toUpperCase())}</div>`;
        t.innerHTML = avatarHtml
            + `<div style="flex:1;min-width:0">
                <div style="font-size:.86em;font-weight:700;color:#FFE66D;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${_safeText(title)}</div>
                <div style="font-size:.78em;color:rgba(255,255,255,.78);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px">${_safeText(body)}</div>
            </div>
            <button class="lp-toast-x" style="background:none;border:0;color:rgba(255,255,255,.4);font-size:1.1em;cursor:pointer;padding:0 4px;line-height:1;font-weight:700">×</button>`;
        t.tabIndex = 0;
        t.setAttribute('role','group');
        t.setAttribute('aria-label',[title,body].filter(Boolean).join(' · '));
        t.querySelector('.lp-toast-x').setAttribute('aria-label',labels().close);
        t.addEventListener('keydown',e=>{ if (e.target===t && (e.key==='Enter' || e.key===' ')) { e.preventDefault(); t.click(); } });
        wrap.appendChild(t);
        requestAnimationFrame(() => { t.style.transform = 'translateX(0)'; });
        let dismissed = false;
        function dismiss(){
            if (dismissed) return; dismissed = true;
            t.style.transform = 'translateX(120%)';
            setTimeout(() => t.remove(), 280);
        }
        t.querySelector('.lp-toast-x').addEventListener('click', e => { e.stopPropagation(); dismiss(); });
        t.addEventListener('click', () => {
            if (onClick) try { onClick(); } catch(_) {}
            dismiss();
        });
        setTimeout(dismiss, 5000);
    }

    /* ---- Top-level show ------------------------------------- */
    /* threadKey: stable per-conversation string ('dm:<friend_id>' or
       'group:<room_id>'). Used both as Notification.tag (collapses
       stacked OS notifications for the same thread) and as the
       suppress-when-viewing check. */
    const activeNative = new Set();
    function show({title, body, privateBody, icon, onClick, threadKey}){
        const activeThread = window._lpPanelThread || (document.documentElement.hasAttribute('data-lp-chat-open') ? null : window._lpActiveThread);
        if (threadKey && activeThread === threadKey && !document.hidden && document.hasFocus()) return;
        const wantsOS = permissionState() === 'granted'
                     && (document.hidden || !document.hasFocus());
        if (wantsOS){
            try {
                const n = new Notification(title || 'Lucky Please', {
                    body: privateBody || body || '',
                    icon: icon || '/assets/icon-192.png',
                    tag: threadKey || 'lp-msg',
                    silent: false
                });
                activeNative.add(n);
                n.onclose = () => activeNative.delete(n);
                n.onclick = () => {
                    try { window.focus(); } catch(_) {}
                    if (onClick) try { onClick(); } catch(_) {}
                    try { n.close(); } catch(_) {}
                };
                return;
            } catch(_) { /* fall through to toast */ }
        }
        showToast({title, body, icon, onClick});
    }

    const words = {
        ko: { online:'접속했어요', request:'친구 요청을 보냈어요', accepted:'친구가 되었어요', photo:'사진', message:'새 메시지', inbox:'메신저', summary:(u,r)=>'읽지 않은 메시지 '+u+'개 · 친구 요청 '+r+'개', close:'닫기' },
        en: { online:'is online', request:'sent a friend request', accepted:'is now your friend', photo:'Photo', message:'New message', inbox:'Messenger', summary:(u,r)=>u+' unread · '+r+' friend requests', close:'Dismiss' },
        ja: { online:'がオンラインになりました', request:'から友達申請が届きました', accepted:'と友達になりました', photo:'写真', message:'新着メッセージ', inbox:'メッセンジャー', summary:(u,r)=>'未読 '+u+'件 · 友達申請 '+r+'件', close:'閉じる' },
        zh: { online:'已上线', request:'发来了好友申请', accepted:'已成为你的好友', photo:'照片', message:'新消息', inbox:'消息', summary:(u,r)=>u+' 条未读消息 · '+r+' 个好友申请', close:'关闭' }
    };
    function labels(){
        let lang = '';
        try { lang = localStorage.getItem('luckyplz_lang'); } catch (_) {}
        lang = new URLSearchParams(location.search).get('lang') || lang || navigator.language || 'en';
        return words[lang.toLowerCase().split('-')[0]] || words.en;
    }
    let scope = null, wired = false;
    let counts = {userId:null, unread:0, requests:0};
    function publishCounts(userId, unread, requests){
        if (counts.userId === userId && counts.unread === unread && counts.requests === requests) return;
        counts = {userId, unread, requests};
        window.dispatchEvent(new CustomEvent('lp:messenger-update', {detail:{...counts}}));
    }
    function friendLink(id){ return '/messages/?friend=' + encodeURIComponent(id); }
    function loginAlertsEnabled(){
        if (!scope) return true;
        try { return localStorage.getItem('lp_login_alerts_'+scope.uid) !== 'off'; } catch (_) { return true; }
    }
    function setLoginAlerts(enabled){
        if (scope) try { localStorage.setItem('lp_login_alerts_'+scope.uid, enabled?'on':'off'); } catch (_) {}
    }
    // Only event ids and expiration times cross tabs. Message bodies stay in memory.
    function announce(s, id, options, path, allowed = () => true){
        const deliver = () => {
            if (scope !== s || !allowed() || ['dnd','unknown'].includes(window.LpPresence?.getMyStatus?.())) return;
            const key = 'lp_messenger_seen_' + s.uid, now = Date.now();
            let recent = s.seen;
            try { recent = JSON.parse(localStorage.getItem(key) || '[]'); } catch (_) {}
            if (!Array.isArray(recent)) recent = [];
            if (recent.some(entry => entry[0] === id)) return;
            // Give the focused tab first chance at showing a toast. A hidden tab
            // without OS permission cannot usefully claim the event.
            if (document.hidden && permissionState() !== 'granted') return;
            recent = recent.filter(entry => entry[1] > now-86400000).slice(-127);
            recent.push([id,now]); s.seen = recent;
            try { localStorage.setItem(key,JSON.stringify(recent)); } catch (_) {}
            show({...options,onClick:() => {
                if (scope !== s || !allowed()) return;
                const params = new URL(path,location.origin).searchParams;
                const panel = !location.pathname.startsWith('/messages/') && window.LpMessengerPanel;
                if (params.has('friend') && panel?.openChat) panel.openChat(params.get('friend'));
                else if (params.has('room') && panel?.openGroup) panel.openGroup(params.get('room'));
                else location.href = path;
            }});
        };
        const once = () => {
            if (navigator.locks?.request) navigator.locks.request('lp_messenger_'+s.uid,deliver).catch(()=>{});
            else deliver();
        };
        if (document.hidden || !document.hasFocus()) setTimeout(once,250); else once();
    }
    function applyFriends(s, rows){
        const old = s.friends;
        s.friends = new Map(rows.map(r => [r.friend_id,r]));
        for (const id of s.epochs.keys()) if (s.friends.get(id)?.direction !== 'accepted') s.epochs.delete(id);
        const signature = JSON.stringify(rows.slice().sort((a,b)=>a.friend_id.localeCompare(b.friend_id)));
        if (s.friendSignature !== signature){
            s.friendSignature = signature;
            window.dispatchEvent(new CustomEvent('lp:friendships-changed', {detail:{userId:s.uid,rows}}));
        }
        if (!old) return;
        for (const f of rows) {
            if (old.get(f.friend_id)?.direction === f.direction) continue;
            const pending = f.direction === 'incoming-pending';
            if (!pending && f.direction !== 'accepted') continue;
            const body = pending ? labels().request : labels().accepted;
            const path = pending ? '/messages/?tab=requests' : friendLink(f.friend_id);
            announce(s,'friend:'+f.friend_id+':'+f.direction+':'+(f.accepted_at||f.created_at),
                {title:f.nickname,body,icon:f.avatar_url},path,
                () => s.friends.get(f.friend_id)?.direction === f.direction);
        }
    }
    function applyGroups(s, rows, recent) {
        s.groups = new Map(rows.map(row=>[row.room_id,row]));
        window.dispatchEvent(new CustomEvent('lp:messenger-groups',{detail:{userId:s.uid,rows}}));
        for (const msg of recent.values()) {
            s.groupMessages.delete(msg.id);
            const group = s.groups.get(msg.room_id);
            if (!group || msg.from_id === s.uid || msg.deleted_at) continue;
            const allowed = () => s.groups.has(msg.room_id) && !LpSocial.isMuted('group',msg.room_id);
            s.mutesReady.then(()=>announce(s,'group:'+msg.room_id+':'+msg.id,{title:group.name,body:msg.body || labels().photo,
                privateBody:labels().message,threadKey:'group:'+msg.room_id},'/messages/?room='+encodeURIComponent(msg.room_id),allowed));
        }
    }
    function sync(s, refreshFriends = true, refreshGroups = false){
        if (scope !== s) return Promise.resolve();
        s.needFriends ||= refreshFriends || !s.friends;
        s.needGroups ||= refreshGroups || !s.groups;
        if (s.fetching) { s.again = true; return s.fetching; }
        s.fetching = (async () => {
            do {
                s.again = false;
                const friends = s.needFriends ? LpSocial.getFriends({force:true}) : null;
                const recent = new Map(s.groupMessages);
                const groups = s.needGroups && LpSocial.getGroupChats ? LpSocial.getGroupChats({force:true}) : null;
                s.needFriends = s.needGroups = false;
                const [fri, inbox, groupList] = await Promise.all([friends,LpSocial.getInbox({force:true}),groups]);
                if (scope !== s) return;
                if (fri?.ok) applyFriends(s,fri.rows);
                if (groupList?.ok) applyGroups(s,groupList.rows,recent);
                if (inbox.ok) {
                    s.inbox = inbox.rows;
                    window.dispatchEvent(new CustomEvent('lp:messenger-inbox',{detail:{userId:s.uid,rows:inbox.rows}}));
                }
                if (s.friends && s.inbox) {
                    const threads = [...s.inbox,...(s.groups?.values() || [])];
                    const unread = threads.reduce((n,r)=>n+Number(r.unread_count||0),0);
                    const pending = [...s.friends.values()].filter(f=>f.direction==='incoming-pending');
                    publishCounts(s.uid,unread,pending.length);
                    if (!s.ready && (unread || pending.length) && !location.pathname.startsWith('/messages/')){
                        const last = threads.filter(r=>Number(r.unread_count)>0).map(r=>r.last_created_at || r.last_message_at).sort().pop()||'';
                        const req = pending.map(r=>r.created_at).sort().pop()||'';
                        announce(s,'summary:'+last+':'+req, {title:labels().inbox,body:labels().summary(unread,pending.length)},
                            pending.length && !unread ? '/messages/?tab=requests' : '/messages/');
                    }
                    s.ready = true;
                }
            } while (s.again && scope === s);
        })().catch(()=>{}).finally(()=>{ s.fetching=null; });
        return s.fetching;
    }
    function queueSync(s, refreshFriends = true, refreshGroups = true){
        if (scope !== s) return;
        s.needFriends ||= refreshFriends;
        s.needGroups ||= refreshGroups;
        if (!s.timer) s.timer = setTimeout(()=>{s.timer=null; sync(s,false);},120);
    }
    function activitiesChanged(s){
        if (scope !== s || !s.friends) return;
        for (const f of s.friends.values()){
            if (f.direction !== 'accepted') continue;
            const row = LpPresence.getActivity(f.friend_id);
            const previous = s.epochs.get(f.friend_id);
            if (!row?.online_since) {
                if (previous === undefined) s.epochs.set(f.friend_id,null);
                continue;
            }
            if (previous === row.online_since) continue;
            s.epochs.set(f.friend_id,row.online_since);
            if (previous === undefined || row.status !== 'online' || !loginAlertsEnabled()) continue;
            announce(s,'login:'+f.friend_id+':'+row.online_since, {title:f.nickname,body:labels().online,icon:f.avatar_url},friendLink(f.friend_id),
                () => s.friends.get(f.friend_id)?.direction === 'accepted' && !!LpPresence.getActivity(f.friend_id) && loginAlertsEnabled());
        }
    }
    function setUser(uid){
        if ((scope?.uid || null) === uid) return;
        if (scope){
            scope.stopIncoming?.(); scope.stopPresence?.();
            clearTimeout(scope.timer); clearInterval(scope.poll);
        }
        scope = null;
        toastWrap?.remove(); toastWrap=null;
        for (const n of activeNative) try { n.close(); } catch (_) {}
        activeNative.clear();
        publishCounts(uid,0,0);
        if (!uid) return;
        const s = scope = {uid,seen:[],friends:null,inbox:null,groups:null,groupMessages:new Map(),epochs:new Map()};
        // Never call a Supabase API from its synchronous auth callback.
        setTimeout(async () => {
            if (scope !== s) return;
            const mutedReady = s.mutesReady = LpSocial.getMutes();
            s.stopIncoming = LpSocial.subscribeToIncoming(async msg => {
                if (scope !== s || msg.to_id !== uid || !msg.id || !msg.from_id) return;
                await Promise.all([sync(s,!s.friends?.has(msg.from_id)),mutedReady]);
                if (scope !== s) return;
                const id = msg.from_id;
                const accepted = () => s.friends?.get(id)?.direction === 'accepted' && !LpSocial.isMuted('dm',id);
                if (!accepted() || msg.deleted_at) return;
                const friend = s.friends.get(id);
                announce(s,'dm:'+msg.id,{title:friend.nickname,body:msg.body || labels().photo,privateBody:labels().message,
                    icon:friend.avatar_url,threadKey:'dm:'+id},friendLink(id), accepted);
            });
            await sync(s);
            if (scope !== s) return;
            s.stopPresence = window.LpPresence?.watchFriendActivities?.(()=>activitiesChanged(s));
            s.poll = setInterval(()=>{if (!document.hidden) queueSync(s);},60000);
        },0);
    }
    function init(){
        if (wired || !window.LpSocial || typeof getSupabase !== 'function') return;
        wired = true;
        getSupabase().auth.onAuthStateChange((_event,session)=>setUser(session?.user?.id || null));
        const invalidated = e => {
            if (!scope || e.detail?.userId !== scope.uid) return;
            const msg = e.detail.message;
            if (msg?.id && msg.room_id && msg.from_id !== scope.uid) {
                scope.groupMessages.set(msg.id,msg);
                if (scope.groupMessages.size > 32) scope.groupMessages.delete(scope.groupMessages.keys().next().value);
            }
            queueSync(scope,e.type === 'lp:friendships-invalidated',e.type === 'lp:groups-invalidated');
        };
        window.addEventListener('lp:friendships-invalidated',invalidated);
        window.addEventListener('lp:inbox-invalidated',invalidated);
        window.addEventListener('lp:groups-invalidated',invalidated);
        window.addEventListener('focus',()=>{ if(scope) queueSync(scope); });
        document.addEventListener('visibilitychange',()=>{ if(scope && !document.hidden) queueSync(scope); });
    }
    window.LpNotify = {init,requestPermission,getPref,setPref,permissionState,show,showToast,loginAlertsEnabled,setLoginAlerts,getCounts:()=>({...counts})};
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',init); else init();
})();
