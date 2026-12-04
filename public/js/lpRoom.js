/*
  Lucky Please — shared online room (host broadcasts, guests watch)
  -----------------------------------------------------------------
  Prevents single-device tampering on games that rely on trust
  (who pays coffee? who lost?). Host creates a room with a 4-digit
  PIN, shares the link, guests join with PIN + nickname and watch
  the host's screen live.

  Transport: Supabase Realtime broadcast channels — ephemeral, no DB
  writes, free-tier-friendly. Channel per room: `lp-room-<CODE>`.

  Trust model: password verified by host on join request. The channel
  itself is public (anyone who knows the code can subscribe), but only
  guests who complete the handshake appear in the host's roster and
  receive game state replays.

  Per-game integration:
    const room = await window.LpRoom.hostCreate({gameId:'roulette'});
    room.onGuestJoin(g => ...);
    room.broadcast('host:result', {winner:'Alice'});
    ...
    const guest = await window.LpRoom.guestJoin({code, pin, nickname, gameId});
    guest.on('host:result', payload => ...);

  ============ Latency / stability hardening (2026-04 pass) ============
  Improvements grounded in publicly documented multiplayer techniques:

  1. Pre-warming the Supabase WebSocket on /games/* page load —
     Discord/Slack desktop clients open their gateway WS at app launch.
     Saves the 200-500ms cold-handshake hit on the user's first
     "Create Room" / auto-join.

  2. Universal heartbeat (5s) — host fires host:heartbeat regardless of
     game state; guests reset a watchdog. If 12s pass with no host
     event of ANY kind, guests auto-fire requestSnapshot to recover.
     Adapted from Phoenix Channels' built-in 20s heartbeat (we tightened
     it because mobile WS often dies after ~30s and we want at least
     two heartbeats inside that window).

  3. visibilitychange auto-resync — Chrome Page Lifecycle docs:
     https://developer.chrome.com/docs/web-platform/page-lifecycle-api
     A backgrounded tab can miss broadcasts when supabase-js's WS is
     killed by the OS. We pull the latest snapshot on visibility-restore.

  4. Tick coalescing (50ms cap = 20 Hz) — Source engine's snapshot rate.
     Reference: https://developer.valvesoftware.com/wiki/Source_Multiplayer_Networking
     Centralised in roomApi.broadcast so games can naively tick at
     60Hz without flooding the channel.

  5. RTT measurement via host:ping / guest:pong (8s cadence since P0) —
     RFC 4585 RTCP feedback timing. Median across guests is exposed
     as room.rtt(); adaptive UI / tick rate can key off it.

  6. Host-clock skew sampling — host stamps every heartbeat + ping
     with Date.now(); guests collect 9 most-recent samples and expose
     the median as g.skew(). NTP-style sample-and-median (RFC 5905).
     Lets games interpolate animations against a shared "host time"
     even when phone clocks drift seconds apart.

  ============ Reliability hardening (2026-04 pass 2) ============

  7. Sequence numbering on every broadcast — host stamps _seq on each
     outbound event (monotonic, per-room). Guests track the highest
     _seq they've seen; a gap (received seq > expected) immediately
     fires guest:request_snapshot instead of waiting up to 12s for
     the silence watchdog. 50ms debounce coalesces close gaps into
     a single resync. Pattern: Source/Quake/Phoenix Channels all
     sequence-stamp every server frame for exactly this purpose.
     Tick events (host:tick / host:frame) are EXCLUDED from gap
     recovery — losing a tick is normal best-effort and the next
     tick re-establishes position; we don't want to spam snapshot
     requests for the 20Hz physics stream.

  8. Snapshot freshness guard — `room.snapshot()` records _seqAtSnap
     (= current broadcast seq) on every set. On the guest, an arriving
     host:snapshot is dropped if its _seqAtSnap < last seen seq (we
     already have newer state) or if it equals the last applied
     snapshot generation (watchdog re-fire dedupe). Without this, a
     reordered late snapshot would silently overwrite newer state.

  9. Critical-event retransmit — host:close is sent 3x at 200ms
     spacing with a shared _id. Guests dedupe redundant copies via
     a 100-entry LRU set keyed on _id. A single dropped packet no
     longer leaves guests stuck on a phantom-alive room (they get
     out within ~600ms even on lossy connections vs. 12s on the
     watchdog path). Same _id+retry pattern is available to game
     code for any other "must arrive" event.

 10. Per-guest action rate limit (token bucket: 10/s sustained,
     burst 20). The host's guest:action handler drops floods from a
     buggy/malicious guest before they can pin the host's main
     thread. Normal play (most games <5 actions/min per guest) is
     well below the limit.

 11. Per-guest RTT piggyback on heartbeat — host stamps the latest
     RTT it has measured for each guest into heartbeat.rtts[gid].
     Guest looks up its own gid and exposes via g.myRtt(), which the
     multiplayer panel surfaces as a colored "⚡ 23ms" pill (≤60 green,
     ≤150 yellow, >150 red). No extra round-trip vs the alternative
     of a dedicated host:rtt_for_you message; cost is one extra map
     in the heartbeat payload (~10 bytes per guest, negligible).

 12. roomApi.broadcastReliable(event, payload, {attempts, gapMs})
     — game-level helper for "must arrive" events. Stamps a shared
     _id, re-broadcasts attempts (default 3) at gapMs (default 200ms)
     spacing. Guest dispatch dedupes on _id. Lifted from the same
     pattern host:close uses internally; exposed so any game can
     opt-in for round-end / score-commit / final-result broadcasts
     without re-implementing the retry loop.

  ============ Roadmap (NOT yet implemented) ============

  A. WebRTC DataChannel fast-path for SAME-NETWORK / nearby peers.
     Same-LAN: 1-3 ms vs Supabase cloud: 50-150 ms. Plan:
       - New module public/js/lpRtc.js, gated behind feature flag
         (localStorage.lpRtcEnabled='1') so we can canary it.
       - Use the existing Supabase channel as the SIGNALING bus —
         exchange offer/answer/ICE candidates as broadcast events
         (`guest:rtc_offer`, `host:rtc_answer`, `*:rtc_ice`).
       - 1 host ↔ N guests star topology (NOT mesh). Host opens
         RTCPeerConnection per joined guest, two DataChannels each:
           'state'  ordered+reliable   — config/snapshot/result
           'tick'   unordered+lossy(maxRetransmits:0) — host:tick/frame
       - room.broadcast(event) routes high-frequency events through
         RTC when the DC is open for ALL guests; falls back to Supabase
         for state events and any guest still in negotiation.
       - ICE: stun:stun.l.google.com:19302 (free Google STUN). No TURN —
         we accept that ~5% of cellular users with symmetric NAT will
         silently fall through to the Supabase path.
     Reference samples: https://webrtc.github.io/samples/src/content/datachannel/

  B. Binary payload encoding (msgpack) for tick events. ~40% smaller
     wire size, but adds a 30KB lib + per-game decode hooks. ROI is
     marginal until WebRTC is in.

  C. ✅ DONE (item 11) — guest RTT piggyback on heartbeat.

  D. Per-game snapshot completeness audit — round-based games
     (lotto/team/ladder/bingo) currently snapshot their CONFIG only.
     A guest joining mid-draw or recovering from a long socket drop
     therefore sees the lobby state until the next phase broadcast.
     Each game should be reviewed and brought up to "snapshot
     captures full mid-game state" so request_snapshot recovery is
     self-sufficient.

  E. WebRTC fast-path (roadmap A) is the highest-value remaining
     improvement for SAME-NETWORK play (1-3ms vs 50-150ms via
     Supabase cloud). Designed but not implemented; should be a
     dedicated module gated behind localStorage.lpRtcEnabled='1' so
     it can be canaried without affecting baseline users.
*/
(function(){
    /* Bump this whenever the wire protocol or guest UI semantics change.
       Surfaced in the guest status bar so a user screenshotting a bug
       can tell at a glance whether they're on the latest build — if the
       status bar still says "Watching Host's room" (old label) or the
       version tag is missing, their browser is serving a stale copy
       from a legacy service-worker cache. */
    const LP_ROOM_VERSION='2026.09.30-p0';
    try{console.log('[LpRoom] version',LP_ROOM_VERSION)}catch(_){}

    /* Diagnostic log — console-only. The visible floating panel was
       helpful during the phone-cache investigation but now clutters the
       guest view; the user specifically asked for "only the status bar
       visible". Keep the fn so existing callsites don't break, but
       suppress the on-screen render. Filter enabled via
       localStorage.lpDebug='1' for future debugging if needed. */
    function dbgLog(msg){
        try{console.log('[LpRoom]',msg)}catch(_){}
    }

    const CODE_ALPHABET='23456789ABCDEFGHJKMNPQRSTVWXYZ'; // no 0/O/1/I/L
    function genCode(){
        let s='';
        for(let i=0;i<6;i++)s+=CODE_ALPHABET[Math.floor(Math.random()*CODE_ALPHABET.length)];
        return s;
    }
    function channelName(code){return 'lp-room-'+String(code).toUpperCase()}

    function waitForSupabase(timeout){
        return new Promise(function(resolve,reject){
            if(window.supabase&&typeof window.getSupabase==='function')return resolve(window.getSupabase());
            const t0=Date.now();
            const iv=setInterval(function(){
                if(window.supabase&&typeof window.getSupabase==='function'){
                    clearInterval(iv);
                    resolve(window.getSupabase());
                }else if(Date.now()-t0>(timeout||5000)){
                    clearInterval(iv);
                    reject(new Error('Supabase not loaded'));
                }
            },100);
        });
    }

    function shortId(){return Math.random().toString(36).slice(2,10)}

    /* ============ Presence / resume hardening (2026-09-25) ============
       13. Guest liveness — every accepted guest sends guest:hb every 4s
           (with vis:'visible'|'hidden') and a guest:leave{reason:'bye'}
           on pagehide. The host tracks lastSeen per guest from ANY guest
           message (hb, pong, action, request_snapshot) and drops a guest
           that has been silent for GUEST_STALE_MS (15s), or
           GUEST_HIDDEN_GRACE_MS (40s) when its last word was "I'm
           hidden" (phone switched apps — the OS may freeze the page).
           Dropping fires onGuestLeave({reason:'stale'}) so seats free
           up. Before this, only an explicit g.close() reported a leave,
           so a closed tab / crash kept its seat forever.
       14. Transparent rejoin — a guest the host no longer knows (dropped
           as stale, or the host reloaded) is told host:rejoin{gid}; the
           guest re-sends join_request with the SAME gid/pid/nickname and
           rejoin:true. Known pids are accepted even when the room is
           locked, and keep their nickname.
       15. Host epoch — every hostCreate() picks a random epoch stamped
           on heartbeat / join_ack / every broadcast (_ep). A guest that
           sees the epoch change knows the host page restarted: it resets
           its seq tracking (the new host counts from 0 — without the
           reset every new snapshot would be dropped as "stale") and
           rejoins.
       16. One host per room — the "I am hosting" marker lives in
           sessionStorage (per tab) and the room holds a Web Lock
           (lp-host-<CODE>) for the page lifetime. tryResumeHost only
           resumes when THIS tab was the host and no other live tab
           holds the lock. A second tab no longer silently becomes a
           second host; it gets an offer to join as a guest instead.
       17. Host snapshot persistence — room.saveSnapshot(obj) keeps a
           host-private restore blob in sessionStorage; after a reload
           tryResumeHost's room exposes it as room.restoredSnapshot().
       18. Realtime keep-alive while hidden — supabase-js (phoenix)
           refuses to reconnect a dropped socket while the page is
           hidden ("Not reconnecting as page is hidden!"), so a guest
           in a background tab that hit a network blip stayed offline
           (and an invite-link join in a background tab failed) until
           the user looked at the tab. While any room is active we
           reconnect it ourselves.
       19. Kick + ban (opt-in, 2026-09-29) — room.kick(gid|{gid,pid},opts)
           sends host:kicked (3x, _id-deduped) to that guest, drops it from
           the roster (onGuestLeave reason:'kicked') and, unless
           opts.ban===false, refuses that pid's join / rejoin for the rest
           of the room (join_ack reason:'kicked'; survives a host reload via
           the roster blob). room.ban/unban/banned manage the list. The
           kicked guest tears down its channel and emits 'room:kicked'.
           Games that never call kick() see no behaviour change. */
    const GUEST_HB_MS=4000;
    /* RTT probe period (P0 2026-09-30: 4s → 8s). Liveness does NOT depend
       on it — guest:hb (4s) and host:heartbeat (5s) carry that — so the
       stale thresholds below and the guest's 12s snapshot / 15s host-lost
       watchdogs are unchanged; only the pending-ping cleanup scales. */
    const HOST_PING_MS=8000;
    /* Guest-side "host is gone" threshold: 3 missed host heartbeats (5s). */
    const HOST_LOST_MS=15000;
    /* games that already draw their own host-lost band (no shared banner) */
    const OWN_HOST_LOST_UI=['yut'];
    const HOST_LOST_TXT={
        en:'Host disconnected · waiting…',
        ko:'방장 연결 끊김 · 기다리는 중…',
        ja:'ホストとの接続が切れました · 待機中…',
        zh:'房主连接中断 · 等待中…',
        es:'Anfitrión desconectado · esperando…',
        pt:'Anfitrião desconectado · aguardando…',
        de:'Host getrennt · warte…',
        fr:'Hôte déconnecté · en attente…',
        ru:'Связь с хостом потеряна · ждём…',
        ar:'انقطع اتصال المضيف · بانتظار…',
        hi:'होस्ट डिस्कनेक्ट · इंतज़ार…',
        th:'โฮสต์หลุดการเชื่อมต่อ · กำลังรอ…',
        id:'Host terputus · menunggu…',
        vi:'Chủ phòng mất kết nối · đang chờ…',
        tr:'Oda sahibinin bağlantısı koptu · bekleniyor…'
    };
    function _uiLang(){
        let l='en';try{l=(localStorage.getItem('luckyplz_lang')||'en').toLowerCase().split('-')[0]}catch(_){}
        return l==='gb'?'en':l;
    }
    function _hostLostBanner(on){
        const id='lpRoomHostLost';
        let el=document.getElementById(id);
        if(!on){if(el)try{el.remove()}catch(_){};return}
        if(!document.body)return;
        if(!el){
            el=document.createElement('div');
            el.id=id;
            el.setAttribute('role','status');el.setAttribute('aria-live','polite');
            el.style.cssText='position:fixed;left:50%;top:calc(env(safe-area-inset-top,0px) + 10px);transform:translateX(-50%);'
                +'z-index:9150;max-width:calc(100vw - 24px);box-sizing:border-box;padding:8px 14px;border-radius:999px;'
                +'background:rgba(120,20,30,.92);border:1px solid rgba(255,140,140,.55);color:#fff;'
                +'font:700 13px/1.3 -apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans KR",sans-serif;'
                +'box-shadow:0 8px 22px rgba(0,0,0,.45);pointer-events:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
            document.body.appendChild(el);
        }
        const l=_uiLang();
        el.dir=l==='ar'?'rtl':'ltr';
        el.textContent='📡 '+(HOST_LOST_TXT[l]||HOST_LOST_TXT.en);
    }
    const GUEST_STALE_MS=15000;
    const GUEST_HIDDEN_GRACE_MS=40000;
    const SS_HOST='lp_hostTab';       /* this tab hosts/hosted: {code,pin,hostName,gameId,t} */
    const SS_SNAP='lp_hostSnap';      /* {code,gameId,t,data} — room.saveSnapshot */
    const SS_ROSTER='lp_hostRoster';  /* {code,list:[{pid,nickname}],t} — known guests */
    function _ssGet(k){try{const r=sessionStorage.getItem(k);return r?JSON.parse(r):null}catch(_){return null}}
    function _ssSet(k,v){try{sessionStorage.setItem(k,JSON.stringify(v));return true}catch(_){return false}}
    function _ssDel(k){try{sessionStorage.removeItem(k)}catch(_){}}
    function _ssUsable(){try{sessionStorage.setItem('__lp_ss','1');sessionStorage.removeItem('__lp_ss');return true}catch(_){return false}}

    /* Fire-and-forget channel send — chan.send returns a promise that
       rejects when the socket is down; an unhandled rejection is just
       console noise, the caller never needs the result. */
    function _send(chan,event,payload){
        try{const r=chan.send({type:'broadcast',event:event,payload:payload});if(r&&typeof r.catch==='function')r.catch(function(){})}catch(_){}
    }

    /* ---- Realtime keep-alive (item 18) ---- */
    let _kaUsers=0,_kaTimer=null,_kaSb=null;
    function _kaCheck(){
        const rt=_kaSb&&_kaSb.realtime;
        if(!rt||typeof rt.connect!=='function')return;
        /* Visible pages: phoenix runs its own backoff reconnect — don't fight it. */
        if(!document.hidden)return;
        try{
            if(typeof rt.isConnected==='function'&&rt.isConnected())return;
            if(typeof rt.isConnecting==='function'&&rt.isConnecting())return;
            if(typeof rt.isDisconnecting==='function'&&rt.isDisconnecting())return;
            dbgLog('keepalive: realtime socket down while hidden → connect()');
            rt.connect();
        }catch(_){}
    }
    function _keepAliveAcquire(sb){
        _kaSb=sb;_kaUsers++;
        if(_kaTimer)return;
        _kaTimer=setInterval(_kaCheck,4000);
        try{window.addEventListener('online',_kaCheck)}catch(_){}
    }
    function _keepAliveRelease(){
        _kaUsers=Math.max(0,_kaUsers-1);
        if(_kaUsers||!_kaTimer)return;
        clearInterval(_kaTimer);_kaTimer=null;
        try{window.removeEventListener('online',_kaCheck)}catch(_){}
    }

    /* ---- One host per room (item 16) ---- */
    function _lockName(code){return 'lp-host-'+String(code).toUpperCase()}
    /* Resolves {ok, release}. waitMs=0 → ifAvailable (new rooms);
       waitMs>0 → wait that long for a previous holder to go away (a
       reloading tab's old document releases asynchronously). No Web
       Locks support → {ok:true} (falls back to the sessionStorage gate). */
    function _acquireHostLock(code,waitMs){
        return new Promise(function(resolve){
            const noop={ok:true,release:function(){}};
            if(!navigator.locks||typeof navigator.locks.request!=='function')return resolve(noop);
            let settled=false;
            const ac=(waitMs>0&&typeof AbortController!=='undefined')?new AbortController():null;
            const timer=waitMs>0?setTimeout(function(){
                if(settled)return;settled=true;
                try{ac&&ac.abort()}catch(_){}
                resolve({ok:false,release:function(){}});
            },waitMs):null;
            const lopts=waitMs>0?(ac?{signal:ac.signal}:{}):{ifAvailable:true};
            try{
                navigator.locks.request(_lockName(code),lopts,function(lock){
                    if(!lock){if(!settled){settled=true;if(timer)clearTimeout(timer);resolve({ok:false,release:function(){}})}return}
                    if(settled)return; /* timed out meanwhile — let it go */
                    settled=true;if(timer)clearTimeout(timer);
                    return new Promise(function(rel){resolve({ok:true,release:rel})});
                }).catch(function(){if(!settled){settled=true;if(timer)clearTimeout(timer);resolve(noop)}});
            }catch(_){if(!settled){settled=true;if(timer)clearTimeout(timer);resolve(noop)}}
        });
    }
    /* true = another live tab hosts this code, false = nobody, null = unknown */
    function _isHostLockHeld(code){
        if(!navigator.locks||typeof navigator.locks.query!=='function')return Promise.resolve(null);
        return navigator.locks.query().then(function(s){
            return (s&&s.held||[]).some(function(l){return l.name===_lockName(code)});
        }).catch(function(){return null});
    }

    /* ============ HOST ============ */
    /* Look up whether the caller is a logged-in Lucky Please user with
       a verified profile. Used to tag roster entries with a ✓ badge
       so participants can tell registered accounts from nickname-only
       guests. Fails silent — if supabase-config hasn't loaded yet or
       the user isn't authed, returns {authed:false}. */
    async function _lpAuthSignature(){
        try {
            if (typeof window.ensureProfile !== 'function') return {authed:false};
            const s = await window.ensureProfile();
            if (!s || !s.signedIn) return {authed:false};
            return {
                authed: !s.needsSetup,              /* only complete profiles get ✓ */
                // Legacy packet field used by the friend button; the roster displays nickname.
                authedName: s.profile && (s.profile.battle_tag || s.profile.nickname) || null,
                authUid: s.authUser && s.authUser.id || null
            };
        } catch(_) { return {authed:false}; }
    }

    async function hostCreate(opts){
        opts=opts||{};
        const gameId=opts.gameId||'roulette';
        const pin=String(opts.pin||'').padStart(4,'0');
        const hostName=opts.hostName||'Host';
        const sb=await waitForSupabase();
        const hostAuth=await _lpAuthSignature();
        const code=opts.code||genCode();
        /* resumed: true when tryResumeHost re-creates a room this tab
           was already hosting (reload / tab restore / game switch). */
        const resumed=!!opts.resumed;
        /* Host epoch (item 15) — changes every time a host page (re)creates
           the room, so guests can tell "host restarted" apart from noise. */
        const epoch=shortId().slice(0,6);
        dbgLog('host: create '+code+' game='+gameId+(resumed?' (resumed)':'')+' ep='+epoch);
        const chan=sb.channel(channelName(code),{config:{broadcast:{self:false,ack:false},presence:{key:'h-'+shortId()}}});

        /* Hold the per-room Web Lock for the page lifetime (item 16). */
        let _hostLock=opts._lock||null;
        if(!_hostLock){
            _acquireHostLock(code,0).then(function(l){
                if(closing){try{l.release()}catch(_){}return}
                _hostLock=l;
            });
        }
        _keepAliveAcquire(sb);
        let _resReleased=false;
        function _releaseHostResources(){
            if(_resReleased)return;_resReleased=true;
            try{_hostLock&&_hostLock.release()}catch(_){}
            _keepAliveRelease();
        }

        const guests=new Map(); /* guestId -> {nickname, pid, joinedAt, lastSeen, vis} */
        const guestJoinCbs=[];
        const guestLeaveCbs=[];
        const guestPresenceCbs=[];
        /* Everyone ever accepted into this room: pid → nickname. Lets a
           returning guest back in even after lock(), and keeps their
           nickname. Survives a host reload via sessionStorage. */
        const _knownPids=new Map();
        /* pid → nickname of guests the host kicked with a ban (item 19) */
        const _banned=new Map();
        /* game-level id claims (see guest:action): 'field:value' → device key */
        const _idClaims=new Map();
        /* this host tab's own device pid — no guest may act under it */
        let _hostPid='';try{_hostPid=(window.getLpPlayerId&&window.getLpPlayerId())||''}catch(_){}
        if(resumed){
            const rr=_ssGet(SS_ROSTER);
            if(rr&&rr.code===code&&Array.isArray(rr.list)){
                rr.list.forEach(function(e){if(e&&e.pid)_knownPids.set(e.pid,e.nickname||'')});
            }
            if(rr&&rr.code===code&&Array.isArray(rr.banned)){
                rr.banned.forEach(function(e){if(e&&e.pid)_banned.set(e.pid,e.nickname||'')});
            }
            if(rr&&rr.code===code&&Array.isArray(rr.claims)){
                rr.claims.forEach(function(e){if(e&&e[0]&&e[1])_idClaims.set(String(e[0]),String(e[1]))});
            }
        }
        function _persistRoster(){
            const list=[];_knownPids.forEach(function(n,p){list.push({pid:p,nickname:n})});
            const banned=[];_banned.forEach(function(n,p){banned.push({pid:p,nickname:n})});
            const claims=[];_idClaims.forEach(function(d,k){claims.push([k,d])});
            _ssSet(SS_ROSTER,{code:code,list:list.slice(-60),banned:banned.slice(-60),claims:claims.slice(-120),t:Date.now()});
        }
        /* Tell a kicked guest (by gid and/or pid) it's out — 3 copies, one _id. */
        function _sendKicked(gid,pid,reason){
            const id=shortId();let n=0;
            (function fire(){
                if(!subscribed||closing)return;
                roomApi.broadcast('host:kicked',{gid:gid||null,pid:pid||null,reason:reason||'kicked',_id:id});
                if(++n<3)setTimeout(fire,200);
            })();
        }
        /* host-private restore blob from before the reload (item 17) */
        let _restoredSnap=null;
        if(resumed){
            const sn=_ssGet(SS_SNAP);
            if(sn&&sn.code===code&&sn.gameId===gameId&&(Date.now()-(sn.t||0))<12*3600e3)_restoredSnap=sn.data;
        }
        let subscribed=false;
        /* Once the host presses the game's Start button, additional guest
           join_requests are rejected with reason:'locked'. This gives
           hosts a clear "no more spectators" checkpoint so late joiners
           can't land mid-spin with half-initialized state. */
        let locked=false;
        /* Set by room.close() so the CLOSED status that Supabase fires
           after sb.removeChannel() doesn't get interpreted as an
           unexpected socket drop and flip the pill to "reconnecting". */
        let closing=false;
        /* Connection-health state. Transitions from 'connecting' →
           'connected' on first SUBSCRIBED. If Supabase Realtime
           reports CHANNEL_ERROR / TIMED_OUT / CLOSED after we were
           already subscribed, this flips to 'reconnecting' and the
           status pill turns yellow so the host sees the socket
           dropped before broadcasts start silently failing. */
        let connStatus='connecting';
        const statusCbs=[];
        function _setConn(s){
            if(connStatus===s)return;
            connStatus=s;
            dbgLog('host: conn='+s);
            statusCbs.forEach(function(cb){try{cb(s)}catch(_){}});
        }

        /* Push the authoritative guest roster to everyone in the room.
           Called after any join/leave so each guest's status panel
           stays in sync without polling. Payload carries BOTH the
           legacy `nicknames` string array (old clients) and a new
           `roster` array of objects with authed flags + authedName
           so new clients can render verified badges + the "+ friend"
           shortcut on each row. */
        function broadcastGuestList(){
            if(!subscribed)return;
            const arr=Array.from(guests.values());
            const nicknames=arr.map(function(v){return v.nickname});
            const roster=arr.map(function(v){return {
                nickname:v.nickname,authed:!!v.authed,authedName:v.authedName||null
            }});
            chan.send({type:'broadcast',event:'host:guests',payload:{
                nicknames:nicknames,roster:roster,
                hostName:hostName,
                hostAuthed:!!hostAuth.authed,
                hostAuthedName:hostAuth.authedName||null,
                count:nicknames.length+1
            }});
        }

        /* ---- join_request throttling (P0 2026-09-30) ----
           • Throughput: at most JOIN_RATE_MAX requests/probes handled per
             second per room; the excess is ignored (no reply) — honest
             clients retry on their own (silent join 3s→6s→8s).
           • Wrong PINs: BAD_PIN_MAX within BAD_PIN_WIN_MS → the room
             refuses new PIN attempts for BAD_PIN_COOL_MS (reason 'rate').
             Guests the room already knows (pid seen before) are not
             locked out by someone else's brute force, but each such pid
             has its own small budget (PID_BAD_MAX per window) so a
             leaked pid can't be used to keep guessing. */
        const JOIN_RATE_MAX=20,BAD_PIN_MAX=10,BAD_PIN_WIN_MS=60000,BAD_PIN_COOL_MS=60000,PID_BAD_MAX=3;
        let _joinWinT=0,_joinWinN=0;
        const _badPinT=[];
        let _coolUntil=0;
        const _pidBad=new Map(); /* pid → [t,…] wrong-PIN times */
        function _joinBudgetOk(){
            const now=Date.now();
            if(now-_joinWinT>=1000){_joinWinT=now;_joinWinN=0}
            return ++_joinWinN<=JOIN_RATE_MAX;
        }
        function _pidBlocked(pid,now){
            const a=pid&&_pidBad.get(pid);
            if(!a)return false;
            while(a.length&&now-a[0]>BAD_PIN_WIN_MS)a.shift();
            if(!a.length){_pidBad.delete(pid);return false}
            return a.length>=PID_BAD_MAX;
        }
        function _noteBadPin(pid,now){
            _badPinT.push(now);
            while(_badPinT.length&&now-_badPinT[0]>BAD_PIN_WIN_MS)_badPinT.shift();
            if(_badPinT.length>=BAD_PIN_MAX){
                _coolUntil=now+BAD_PIN_COOL_MS;_badPinT.length=0;
                dbgLog('host: too many wrong PINs → cooldown '+(BAD_PIN_COOL_MS/1000)+'s');
            }
            if(pid){const a=_pidBad.get(pid)||[];a.push(now);if(a.length>8)a.shift();_pidBad.set(pid,a);
                if(_pidBad.size>200){_pidBad.delete(_pidBad.keys().next().value)}}
        }
        chan.on('broadcast',{event:'guest:join_request'},function(msg){
            const p=msg.payload||{};
            if(!p||!p.gid)return;
            if(!_joinBudgetOk()){dbgLog('host: join_request over '+JOIN_RATE_MAX+'/s — ignored');return}
            dbgLog('host: join_request gid='+String(p.gid).slice(0,6)+' pin_ok='+(p.pin===pin)+(p.rejoin?' [rejoin]':''));
            /* Kicked with a ban (item 19) — refuse join and rejoin alike. */
            if(p.pid&&_banned.has(p.pid)){
                chan.send({type:'broadcast',event:'host:join_ack',payload:{gid:p.gid,ok:false,reason:'kicked'}});
                return;
            }
            /* Someone already accepted into this room (same gid still
               listed, or a pid we've seen) gets back in even after lock() —
               with or without the rejoin flag: a page refresh is a brand-
               new document whose first join_request says rejoin:false,
               and that used to bounce the player to solo (P0). */
            const wasPresent=guests.has(p.gid);
            const isKnown=wasPresent||!!(p.pid&&_knownPids.has(p.pid));
            const now=Date.now();
            if(isKnown?_pidBlocked(p.pid,now):now<_coolUntil){
                chan.send({type:'broadcast',event:'host:join_ack',payload:{gid:p.gid,ok:false,reason:'rate',retryIn:Math.max(1,Math.ceil(((isKnown?BAD_PIN_WIN_MS:_coolUntil-now))/1000))}});
                return;
            }
            if(locked&&!isKnown){
                chan.send({type:'broadcast',event:'host:join_ack',payload:{gid:p.gid,ok:false,reason:'locked'}});
                return;
            }
            if(p.pin!==pin){
                /* wrong PIN */
                _noteBadPin(p.pid||'',now);
                chan.send({type:'broadcast',event:'host:join_ack',payload:{gid:p.gid,ok:false,reason:'bad_pin'}});
                return;
            }
            if(p.gameId&&p.gameId!==gameId){
                chan.send({type:'broadcast',event:'host:join_ack',payload:{gid:p.gid,ok:false,reason:'wrong_game'}});
                return;
            }
            /* Returning-player recognition. If the incoming pid
               matches an existing guest entry (stale/zombie from a
               tab crash that never broadcast guest:leave), drop
               that entry BEFORE dedupe so the returner gets their
               original nickname back instead of being bumped to
               nick+1. This keeps the roster stable across
               reconnects and matches what the client's pid-keyed
               card store expects. */
            var reusedNick=wasPresent?guests.get(p.gid).nickname:null;
            var zombieGone=false;
            if(p.pid){
                guests.forEach(function(g,k){
                    if(g.pid===p.pid&&k!==p.gid){
                        reusedNick=g.nickname;
                        guests.delete(k);
                        zombieGone=true;
                        dbgLog('host: cleared zombie '+k.slice(0,6)+' ('+g.nickname+') for returning pid');
                    }
                });
            }
            /* A known pid coming back after a host reload / stale drop:
               prefer the nickname they had in this room. */
            if(!reusedNick&&p.pid&&_knownPids.has(p.pid))reusedNick=_knownPids.get(p.pid)||null;
            /* Dedupe the nickname against the host + all current
               guests (case-insensitive). 진희 + 진희 → 진희 / 진희2,
               Alice + alice → Alice / alice2. Max 99 suffixes.
               The requester's own current entry (same gid) doesn't count —
               otherwise a rejoin would rename 진희 → 진희2. */
            var want=(p.nickname||'Guest').trim().slice(0,18)||'Guest';
            var taken={};
            taken[hostName.toLowerCase()]=1;
            guests.forEach(function(g,k){if(k!==p.gid)taken[(g.nickname||'').toLowerCase()]=1});
            var finalNick=want,i=2;
            /* If we just freed a slot for this returning pid AND the
               incoming base name matches the start of the old name,
               prefer the old name so 진희2 stays 진희2 on reconnect. */
            if(reusedNick&&!taken[reusedNick.toLowerCase()]&&reusedNick.toLowerCase().indexOf(want.toLowerCase())===0){
                finalNick=reusedNick;
            }else{
                while(taken[finalNick.toLowerCase()]&&i<=99){finalNick=want+i;i++}
            }
            const prevEntry=wasPresent?guests.get(p.gid):null;
            guests.set(p.gid,{
                nickname:finalNick,pid:p.pid||'',joinedAt:prevEntry?prevEntry.joinedAt:Date.now(),
                authed:!!p.authed,authedName:p.authedName||null,
                lastSeen:Date.now(),vis:p.vis==='hidden'?'hidden':'visible'
            });
            if(p.pid){_knownPids.set(p.pid,finalNick);_persistRoster()}
            _rejoinAskT.delete(p.gid);
            chan.send({type:'broadcast',event:'host:join_ack',payload:{gid:p.gid,ok:true,hostName:hostName,hostAuthed:!!hostAuth.authed,gameId:gameId,nickname:finalNick,ep:epoch}});
            dbgLog('host: sent join_ack (nick='+finalNick+(finalNick!==want?' from '+want:'')+(reusedNick?' [returning]':'')+')');
            /* Same gid still listed = a reconnect of someone we never lost:
               re-ack + snapshot, but don't announce a "new" guest. */
            if(!wasPresent){
                const rejoin=!!p.rejoin||zombieGone||!!(p.pid&&isKnown);
                guestJoinCbs.forEach(function(cb){try{cb({id:p.gid,nickname:finalNick,pid:p.pid||'',rejoin:rejoin})}catch(e){}});
            }else if(prevEntry.authedName!==guests.get(p.gid).authedName){
                guestPresenceCbs.forEach(function(cb){try{cb({id:p.gid,nickname:finalNick,pid:p.pid||'',vis:guests.get(p.gid).vis})}catch(_){}});
            }
            /* replay last snapshot so the newcomer catches up */
            if(currentSnapshot){
                chan.send({type:'broadcast',event:'host:snapshot',payload:_snapReplay(p.gid)});
                dbgLog('host: sent snapshot ('+Object.keys(currentSnapshot).length+' keys)');
            }else{
                dbgLog('host: NO snapshot to send (currentSnapshot null)');
            }
            /* Fire roster broadcast slightly after so the new joiner has
               time to register listeners — otherwise the same race that
               hit host:snapshot would drop this too. */
            setTimeout(broadcastGuestList,80);
        });

        /* Remove a guest and tell the game. reason: 'left' (g.close()),
           'bye' (tab closed / navigated away — pagehide), 'stale' (went
           silent past the grace window). */
        function _dropGuest(gid,reason){
            if(!guests.has(gid))return;
            const info=guests.get(gid);
            guests.delete(gid);
            /* Drop the RTT sample for the leaving guest so room.rtt()'s
               median doesn't include a ghost reading. */
            try{_rttByGuest&&_rttByGuest.delete(gid)}catch(_){}
            try{_guestActionBuckets&&_guestActionBuckets.delete(gid)}catch(_){}
            dbgLog('host: guest '+gid.slice(0,6)+' ('+info.nickname+') gone — '+reason);
            guestLeaveCbs.forEach(function(cb){try{cb({id:gid,nickname:info.nickname,pid:info.pid||'',reason:reason})}catch(e){}});
            broadcastGuestList();
        }
        /* Any word from a guest proves it's alive. Unknown gid = someone
           we dropped as stale, or who joined before this page reloaded —
           ask them to rejoin (throttled per gid). Returns true when the
           gid is a current guest. */
        const _rejoinAskT=new Map();
        function _touch(gid,vis){
            if(!gid)return false;
            const g=guests.get(gid);
            if(g){
                g.lastSeen=Date.now();
                if((vis==='hidden'||vis==='visible')&&g.vis!==vis){
                    g.vis=vis;
                    guestPresenceCbs.forEach(function(cb){try{cb({id:gid,nickname:g.nickname,pid:g.pid||'',vis:vis})}catch(_){}});
                }
                return true;
            }
            if(!subscribed||closing)return false;
            const now=Date.now();
            const ask=_rejoinAskT.get(gid)||{t:0,n:0};
            /* throttled per gid; an old-build guest that can't rejoin
               stops being asked after a few tries */
            if(now-ask.t>3000&&ask.n<6){
                _rejoinAskT.set(gid,{t:now,n:ask.n+1});
                dbgLog('host: unknown guest '+gid.slice(0,6)+' → host:rejoin');
                _send(chan,'host:rejoin',{gid:gid,ep:epoch});
            }
            return false;
        }

        chan.on('broadcast',{event:'guest:leave'},function(msg){
            const p=msg.payload||{};
            if(!p.gid||!guests.has(p.gid))return;
            _dropGuest(p.gid,p.reason==='bye'?'bye':'left');
        });

        /* Guest liveness beacon (item 13) — {gid,pid,vis}. */
        chan.on('broadcast',{event:'guest:hb'},function(msg){
            const p=msg.payload||{};
            if(p.pid&&_banned.has(p.pid)){if(!guests.has(p.gid))_sendKicked(p.gid,p.pid);return}
            _touch(p.gid,p.vis);
        });

        /* A guest returning from background (phone call / app switch)
           asks for a fresh snapshot. The Supabase socket reconnected
           on its own but the broadcasts that fired during the outage
           are lost, so we explicitly push current state to just that
           guest. Ignored if we have no snapshot yet. */
        chan.on('broadcast',{event:'guest:request_snapshot'},function(msg){
            const p=msg.payload||{};
            if(!p||!p.gid)return;
            _touch(p.gid);
            dbgLog('host: snapshot requested by '+p.gid.slice(0,6));
            if(currentSnapshot){
                chan.send({type:'broadcast',event:'host:snapshot',payload:_snapReplay(p.gid)});
            }
            /* Also re-push the guest roster so they know who's here. */
            broadcastGuestList();
        });

        /* Generic guest→host action channel. Games register a handler
           via `room.onGuestAction(cb)` to receive things like "a guest
           claims bingo". The payload carries `gid` + `nickname` so the
           host can validate the sender is actually in the room.
           Per-guest token-bucket rate limit (10/s, burst 20) drops
           floods from a buggy/malicious client without affecting normal
           play (most games send <5 actions/min per guest). */
        const guestActionCbs=[];
        /* ---- Sender identity (P0 2026-09-30) ----
           The payload is guest-controlled, so `nickname` / `pid` in it
           used to let anyone act as anyone (ludo seat by nickname, yut /
           prism-hex by pid — reproduced). Now:
             • nickname = the name the host assigned at join (roster).
             • devPid   = the device pid the host recorded at join.
             • pid (and the game-level ids cid / kid that reversi and
               mahjong-tw use) — a value equal to devPid passes; any other
               value is bound to the sender's device on first use
               (_idClaims) and rejected afterwards from a different device.
               A value that IS another guest's device pid is rejected
               outright. Game-level per-tab ids (prism-hex ph_pid, yut's
               same-browser test tab id) therefore keep working, but can't
               be borrowed by another phone.
             • no pid in the payload → devPid is filled in.
           Rejected actions are dropped (never delivered to the game). */
        const _ID_FIELDS=['pid','cid','kid'];
        function _isOtherDevicePid(v,devKey){
            if(!v)return false;
            if(_hostPid&&v===_hostPid)return true;
            let hit=false;
            guests.forEach(function(g){if(g.pid&&g.pid===v&&g.pid!==devKey)hit=true});
            if(!hit&&_knownPids.has(v)&&v!==devKey)hit=true;
            return hit;
        }
        function _bindIdentity(p,g){
            const devKey=g.pid||('gid:'+p.gid);
            let changed=false;
            for(let i=0;i<_ID_FIELDS.length;i++){
                const f=_ID_FIELDS[i];
                const v=p[f];
                if(v===undefined||v===null||v==='')continue;
                const s=String(v);
                if(g.pid&&s===g.pid)continue;
                if(_isOtherDevicePid(s,devKey))return false;
                const k=f+':'+s;
                const owner=_idClaims.get(k);
                if(owner&&owner!==devKey)return false;
                if(!owner){_idClaims.set(k,devKey);changed=true;
                    if(_idClaims.size>240){const first=_idClaims.keys().next().value;_idClaims.delete(first)}}
            }
            if(changed)_persistRoster();
            return true;
        }
        chan.on('broadcast',{event:'guest:action'},function(msg){
            const raw=msg.payload||{};
            /* ignore spoof — and an unknown gid gets asked to rejoin */
            if(!raw.gid||!_touch(raw.gid))return;
            if(!_guestActionAllowed(raw.gid)){
                dbgLog('host: rate-limited guest:action from '+raw.gid.slice(0,6));
                return;
            }
            const g=guests.get(raw.gid);
            if(!g)return;
            const p=Object.assign({},raw);
            if(!_bindIdentity(p,g)){
                dbgLog('host: dropped guest:action with a foreign identity from '+raw.gid.slice(0,6));
                return;
            }
            p.nickname=g.nickname;
            p.devPid=g.pid||'';
            if(p.pid===undefined||p.pid===null||p.pid==='')p.pid=g.pid||'';
            guestActionCbs.forEach(function(cb){try{cb(p)}catch(_){}});
        });

        /* Lightweight discovery — the home-page join flow uses this to
           look up which game a room code belongs to before redirecting
           the user. No PIN required; response includes gameId + lock
           state so the joiner can show a helpful error if the room is
           already closed. */
        chan.on('broadcast',{event:'guest:probe'},function(msg){
            const p=msg.payload||{};
            if(!p.pid)return;
            if(!_joinBudgetOk())return; /* shares the 20/s join budget */
            chan.send({type:'broadcast',event:'host:probe_ack',payload:{pid:p.pid,gameId:gameId,hostName:hostName,locked:locked,guestCount:guests.size}});
        });

        let currentSnapshot=null;
        /* Snapshot replay (join / request_snapshot) is stamped with the seq
           at SEND time (P0 2026-09-30). The snapshot is the only recovery a
           guest has, so it stands for "everything up to now": games call
           room.snapshot(x) and then room.broadcast('host:config',x), which
           left the snapshot one seq behind its own twin broadcast — every
           late joiner then saw a phantom 1-event gap and asked again for
           the very same snapshot. A replay arriving after a newer event is
           still dropped as stale by the guest (seq comparison unchanged). */
        function _snapReplay(toGid){
            let bs=0;try{bs=_bcastSeq}catch(_){} /* declared further down (after subscribe) */
            return Object.assign({gid:toGid},currentSnapshot,{_seqAtSnap:Math.max(currentSnapshot._seqAtSnap||0,bs)});
        }

        try{await new Promise(function(resolve,reject){
            const to=setTimeout(function(){reject(new Error('subscribe_timeout'))},10000);
            chan.subscribe(function(status){
                if(status==='SUBSCRIBED'){
                    const wasDown=connStatus==='reconnecting';
                    subscribed=true;
                    /* We couldn't hear anyone while the socket was down —
                       restart everyone's silence clock instead of mass-
                       dropping them on the next sweep. */
                    if(wasDown)guests.forEach(function(g){g.lastSeen=Date.now()});
                    _setConn('connected');
                    clearTimeout(to);
                    resolve();
                }else if(status==='CHANNEL_ERROR'||status==='TIMED_OUT'){
                    /* Pre-SUBSCRIBED: reject the create promise so
                       showHostModal's try/catch can surface the error.
                       Post-SUBSCRIBED: mark connection as degraded and
                       fire status callbacks so the UI can warn the host.
                       If we\'re in the middle of closing the room
                       (host clicked End), stay silent — the drop is
                       expected. */
                    if(closing)return;
                    if(!subscribed){clearTimeout(to);reject(new Error('channel_error'))}
                    else {subscribed=false;_setConn('reconnecting')}
                }else if(status==='CLOSED'){
                    if(closing)return;
                    if(subscribed){subscribed=false;_setConn('reconnecting')}
                }
            });
        })}catch(e){
            /* Creation failed — give back the lock + keep-alive slot and
               drop the half-open channel so a late SUBSCRIBED can't
               resurrect a room nobody holds. */
            closing=true;
            _releaseHostResources();
            try{sb.removeChannel(chan)}catch(_){}
            throw e;
        }

        /* ---- Tick coalescing + RTT tracking ----
           Source-engine "send-rate cap" pattern: high-frequency events
           (host:tick/host:frame) are throttled centrally so a game that
           naively calls broadcast() every requestAnimationFrame doesn't
           swamp the channel. 50ms = 20 Hz, the same cadence Source uses
           by default for snapshots and the value Valve's 2001 networking
           paper recommends for real-time multiplayer over WAN.
           Reference: https://developer.valvesoftware.com/wiki/Source_Multiplayer_Networking */
        const TICK_EVENT=/^host:(tick|frame)$/;
        let _lastTickT=0;

        /* ---- Broadcast sequence numbering ----
           Every outbound broadcast gets a monotonic _seq stamp so the
           guest can detect dropped events ("expected seq=42, got 44 →
           snapshot resync RIGHT NOW") instead of waiting for the 12s
           silence watchdog. Pattern: Source/Quake/Phoenix Channels all
           sequence-stamp every server frame for exactly this purpose.
           Snapshots also embed _seqAtSnap = _bcastSeq at the time the
           snapshot was set, so guests can drop stale snapshots whose
           generation is older than their current state. */
        let _bcastSeq=0;
        /* P0 2026-09-30 — two counters. Ticks (host:tick/frame, best-effort
           20 Hz) used to burn _bcastSeq too, but guests don't track seq for
           ticks, so the first state event after a spin looked like "40
           missed" → every guest asked for a snapshot (E7 storm: N requests
           + N snapshots + N rosters per spin). Ticks now carry their own
           _tseq and leave _seq alone. Retransmits of one logical event
           (same _id: broadcastReliable, host:close, host:kicked) reuse the
           seq of the first copy instead of taking a fresh one. */
        let _tickSeq=0;
        const _idSeq=new Map(); /* _id → _seq of its first copy */

        /* ---- Per-guest rate limit on guest:action ----
           Token bucket: 10 actions/sec sustained, burst up to 20.
           More than enough for normal play (most games send <5/min),
           tight enough that a bug or malicious flood can't pin the
           host's main thread. */
        const _guestActionBuckets=new Map(); /* gid → {tokens,lastRefillT} */
        function _guestActionAllowed(gid){
            const now=performance.now();
            let b=_guestActionBuckets.get(gid);
            if(!b){b={tokens:10,lastRefillT:now};_guestActionBuckets.set(gid,b)}
            const elapsed=now-b.lastRefillT;
            const refill=(elapsed/1000)*10;
            if(refill>0){b.tokens=Math.min(20,b.tokens+refill);b.lastRefillT=now}
            if(b.tokens>=1){b.tokens--;return true}
            return false;
        }

        /* RTT measurement via a lightweight ping/pong loop. The host
           sends host:ping every HOST_PING_MS (8s since P0 — was 4s; the
           ping + N pongs were ~45% of an idle room's traffic) with a unique pingId + monotonic
           timestamp; each guest replies guest:pong{pingId,gid}; the
           host computes RTT = now - sentAt for each pong. The latest
           sample per guest is exposed via room.rtt({gid}) and the
           median across all guests via room.rtt() (no args).
           Median (not avg) tracks the typical experience instead of
           being skewed by one phone on shaky LTE. Pattern lifted
           directly from RFC 4585 RTCP feedback timing. */
        const _pendingPings=new Map(); // pingId → sentAt(performance.now)
        const _rttByGuest=new Map();   // gid → latest RTT ms
        let _pingTimer=null;
        function _startPingLoop(){
            if(_pingTimer)return;
            _pingTimer=setInterval(function(){
                if(!subscribed||guests.size===0)return;
                const pingId=shortId();
                _pendingPings.set(pingId,performance.now());
                /* Stale ping cleanup — anything older than 2 ping periods
                   is a lost pong, drop it so the map doesn't grow unbounded. */
                const cutoff=performance.now()-HOST_PING_MS*2;
                _pendingPings.forEach(function(t,k){if(t<cutoff)_pendingPings.delete(k)});
                try{chan.send({type:'broadcast',event:'host:ping',payload:{pingId:pingId,t:Date.now()}})}catch(_){}
            },HOST_PING_MS);
        }
        chan.on('broadcast',{event:'guest:pong'},function(msg){
            const p=msg.payload||{};
            _touch(p.gid);
            const sentAt=_pendingPings.get(p.pingId);
            if(sentAt!=null&&p.gid&&guests.has(p.gid)){
                const rtt=Math.round(performance.now()-sentAt);
                _rttByGuest.set(p.gid,rtt);
                _pendingPings.delete(p.pingId);
            }
        });

        /* Universal heartbeat — broadcast a no-op host:heartbeat every
           5s while the channel is live. Guests use it as a liveness
           signal (independent of game-state events) so they can detect
           a silent socket drop and trigger requestSnapshot. Lifted from
           Phoenix Channels' built-in heartbeat (20s by default; we use
           5s because mobile WS often dies after ~30s and we want at least
           two heartbeats inside that window for a fast detect). */
        let _hbTimer=null;
        let _hbSeq=0;
        function _startHeartbeat(){
            if(_hbTimer)return;
            _hbTimer=setInterval(function(){
                if(!subscribed)return;
                /* Piggyback per-guest RTT map onto heartbeat. Guests
                   look up their own gid to surface "ping: 23ms" without
                   another round-trip. Map is only the gids we have a
                   pong from; absent entries mean "not yet measured". */
                const rttMap={};
                _rttByGuest.forEach(function(rtt,gid){rttMap[gid]=rtt});
                _send(chan,'host:heartbeat',{seq:++_hbSeq,t:Date.now(),rtts:rttMap,ep:epoch});
                /* keep this tab's "I'm hosting" marker fresh (24h TTL) */
                _writeHostMarker();
            },5000);
        }

        /* Stale-guest sweep (item 13). Skips while our own socket is down
           (we can't hear anyone) and after a long timer gap (tab was
           frozen/throttled — the silence is ours, not theirs). */
        let _sweepTimer=null,_lastSweepT=Date.now();
        function _startSweep(){
            if(_sweepTimer)return;
            _sweepTimer=setInterval(function(){
                const now=Date.now(),gap=now-_lastSweepT;
                _lastSweepT=now;
                if(!subscribed||closing)return;
                if(gap>8000){
                    guests.forEach(function(g){g.lastSeen=Math.max(g.lastSeen||0,now-GUEST_HB_MS)});
                    return;
                }
                const drop=[];
                guests.forEach(function(g,gid){
                    const lim=g.vis==='hidden'?GUEST_HIDDEN_GRACE_MS:GUEST_STALE_MS;
                    if(now-(g.lastSeen||g.joinedAt||now)>lim)drop.push(gid);
                });
                drop.forEach(function(gid){_dropGuest(gid,'stale')});
                _rejoinAskT.forEach(function(a,k){if(now-a.t>120000)_rejoinAskT.delete(k)});
            },2000);
        }

        function _writeHostMarker(){
            if(closing)return;
            _ssSet(SS_HOST,{code:code,pin:pin,hostName:hostName,gameId:gameId,t:Date.now()});
        }
        _writeHostMarker();
        _startHeartbeat();
        _startPingLoop();
        _startSweep();
        /* Host came back after a reload — tell guests still on the channel
           to re-register (item 14). Repeated because a guest's socket may
           itself be mid-reconnect. Not for a game-switch transit: those
           guests follow host:navigate and join the new page fresh. */
        if(resumed&&opts.resumed!=='transit'){
            [0,1500,4000].forEach(function(ms){
                setTimeout(function(){if(!closing&&subscribed)_send(chan,'host:rejoin',{ep:epoch})},ms);
            });
        }

        var roomApi={
            code:code,
            gameId:gameId,
            pin:pin,
            hostName:hostName,
            /* lastSeen = ms timestamp of the guest's last message; online =
               heard from within ~2.5 heartbeats; vis = what the guest last
               reported ('hidden' = tab in background / app switched). */
            guests:function(){
                const now=Date.now();
                return Array.from(guests.entries()).map(function(e){return{
                    id:e[0],nickname:e[1].nickname,pid:e[1].pid||'',joinedAt:e[1].joinedAt,
                    authed:!!e[1].authed,authedName:e[1].authedName||null,
                    lastSeen:e[1].lastSeen||e[1].joinedAt,vis:e[1].vis||'visible',
                    online:(now-(e[1].lastSeen||e[1].joinedAt))<GUEST_HB_MS*2.5
                }});
            },
            /* true when this room object was re-created by tryResumeHost
               (reload / tab restore / game switch) rather than freshly made. */
            resumed:resumed,
            epoch:epoch,
            /* Host-private restore blob (item 17). Persisted per tab in
               sessionStorage; after a host reload, tryResumeHost's room
               returns it from restoredSnapshot() so the game can pick up
               where it left off. Returns false if storage refused it
               (quota / private mode). Not broadcast — use snapshot() for
               what late-joining guests should see. */
            saveSnapshot:function(obj){
                if(closing)return false;
                return _ssSet(SS_SNAP,{code:code,gameId:gameId,t:Date.now(),data:obj});
            },
            restoredSnapshot:function(){return _restoredSnap},
            clearSnapshot:function(){_restoredSnap=null;_ssDel(SS_SNAP)},
            /* Guest visibility changes ({id,nickname,pid,vis}) — e.g. to
               show "away" next to a seat while the guest's app is hidden. */
            onGuestPresence:function(cb){if(typeof cb==='function')guestPresenceCbs.push(cb)},
            broadcast:function(event,payload){
                if(!subscribed){dbgLog('host: broadcast '+event+' DROPPED (not subscribed)');return false}
                /* Centralised tick throttle so games don't have to
                   re-implement the 50ms cap on every host:tick callsite.
                   Per-game throttles in roulette/car-racing remain (extra
                   safety, no harm). */
                if(TICK_EVENT.test(event)){
                    const now=performance.now();
                    if(now-_lastTickT<50)return false;
                    _lastTickT=now;
                }
                /* Stamp _seq so the guest can detect gaps and dedupe. We
                   wrap into a fresh object rather than mutating the
                   caller's payload — game code may reuse the same
                   payload reference (e.g. saved as snapshot input). */
                let stamp;
                if(TICK_EVENT.test(event)){
                    stamp={_tseq:++_tickSeq,_ep:epoch};
                }else{
                    const id=payload&&payload._id;
                    let sq=id?_idSeq.get(id):undefined;
                    if(sq===undefined){
                        sq=++_bcastSeq;
                        if(id){_idSeq.set(id,sq);if(_idSeq.size>64)_idSeq.delete(_idSeq.keys().next().value)}
                    }
                    stamp={_seq:sq,_ep:epoch};
                }
                const wrapped=Object.assign({},payload||{},stamp);
                try{chan.send({type:'broadcast',event:event,payload:wrapped})}
                catch(e){dbgLog('host: broadcast '+event+' THREW '+e.message);_setConn('reconnecting');return false}
                if(!TICK_EVENT.test(event))dbgLog('host: broadcast '+event+' (seq='+stamp._seq+')');
                return true;
            },
            /* Reliable variant — stamp an _id and re-emit `attempts`
               times at `gapMs` spacing. Guest's dispatch dedupes on
               _id so the listener fires exactly once. Use this for
               events whose loss has high consequence (game-end
               broadcasts, room-tear-down notices, money/score commits)
               but skip for high-frequency state events where the next
               broadcast naturally re-establishes truth.
               Defaults: 3 attempts at 200ms = first arrives ≤200ms,
               last attempt at +400ms. Adjust gapMs upward for very
               lossy networks at the cost of dedupe-window pressure. */
            broadcastReliable:function(event,payload,opts){
                opts=opts||{};
                const attempts=Math.max(1,Math.min(5,opts.attempts||3));
                const gapMs=Math.max(50,Math.min(2000,opts.gapMs||200));
                const id=shortId();
                let i=0;
                const fire=function(){
                    /* Wrap onto a NEW object each retry so we don't mutate
                       the caller's payload. _id stays constant so the guest
                       dedupes, and broadcast() gives every copy the SAME
                       _seq (P0) — a retransmit is not a new event. */
                    const p=Object.assign({},payload||{},{_id:id});
                    roomApi.broadcast(event,p);
                    i++;
                    if(i<attempts)setTimeout(fire,gapMs);
                };
                fire();
                return id;
            },
            /* Latest RTT(ms) to a specific guest, or median across all
               guests when called without args. Returns null when no
               sample is available yet (room just opened, or this guest
               hasn't pong'd back yet). */
            rtt:function(opts){
                opts=opts||{};
                if(opts.gid){return _rttByGuest.has(opts.gid)?_rttByGuest.get(opts.gid):null}
                const arr=Array.from(_rttByGuest.values()).filter(function(v){return typeof v==='number'});
                if(!arr.length)return null;
                arr.sort(function(a,b){return a-b});
                return arr[Math.floor(arr.length/2)];
            },
            /* Subscribe to connection-status transitions: 'connected',
               'reconnecting'. The status pill wires this up to surface
               a yellow indicator when the socket drops mid-game so the
               host knows to refresh rather than blindly keep playing. */
            onStatusChange:function(cb){if(typeof cb==='function'){statusCbs.push(cb);try{cb(connStatus)}catch(_){}}},
            connectionStatus:function(){return connStatus},
            snapshot:function(payload){
                /* Host tells lpRoom "this is the current game state". New
                   joiners will receive it as a host:snapshot so they can
                   render immediately without waiting for the next event.
                   _seqAtSnap pins the snapshot to a generation point so
                   late-arriving snapshots can be safely dropped if the
                   guest already has newer state (see guest dispatch). */
                currentSnapshot=Object.assign({},payload||{},{_seqAtSnap:_bcastSeq,_ep:epoch});
                dbgLog('host: snapshot set ('+Object.keys(currentSnapshot).length+' keys, seqAtSnap='+_bcastSeq+')');
            },
            onGuestJoin:function(cb){if(typeof cb==='function')guestJoinCbs.push(cb)},
            onGuestLeave:function(cb){if(typeof cb==='function')guestLeaveCbs.push(cb)},
            /* Game code subscribes here to receive guest:action events
               (e.g. "guest X claims bingo at draw #N"). Payload always
               includes gid + nickname. */
            onGuestAction:function(cb){if(typeof cb==='function')guestActionCbs.push(cb)},
            /* Called by game code when the host clicks Start. After this
               point, new guest:join_requests get reason:'locked'. */
            /* Kick (item 19, opt-in). target = gid string or {gid,pid}.
               opts.ban (default true) keeps that pid out of this room;
               opts.reason is passed to the guest. Returns guests dropped. */
            kick:function(target,opts){
                opts=opts||{};
                let gid=null,pid=null;
                if(typeof target==='string')gid=target;
                else if(target){gid=target.gid||null;pid=target.pid||null}
                if(gid&&!pid&&guests.has(gid))pid=guests.get(gid).pid||null;
                const drop=[];let nick=opts.nickname||'';
                guests.forEach(function(g,k){if(k===gid||(pid&&g.pid===pid)){drop.push(k);if(!nick)nick=g.nickname||''}});
                if(opts.ban!==false&&pid){_banned.set(pid,nick);_knownPids.delete(pid);_persistRoster()}
                dbgLog('host: kick '+(gid||'').slice(0,6)+' pid='+(pid||'').slice(0,8)+(opts.ban!==false?' +ban':''));
                _sendKicked(gid||drop[0]||null,pid,opts.reason);
                drop.forEach(function(k){_dropGuest(k,'kicked')});
                return drop.length;
            },
            ban:function(pid,nickname){if(!pid)return;_banned.set(pid,nickname||_banned.get(pid)||'');_knownPids.delete(pid);_persistRoster()},
            unban:function(pid){if(_banned.delete(pid))_persistRoster()},
            banned:function(){const a=[];_banned.forEach(function(n,p){a.push({pid:p,nickname:n})});return a},
            lock:function(){locked=true;dbgLog('host: room LOCKED')},
            unlock:function(){locked=false},
            isLocked:function(){return locked},
            close:function(){
                closing=true;
                /* Stop the keepalive timers BEFORE removing the channel so
                   the next tick doesn't try to send on a torn-down chan
                   and trip the reconnecting state. */
                if(_hbTimer){clearInterval(_hbTimer);_hbTimer=null}
                if(_pingTimer){clearInterval(_pingTimer);_pingTimer=null}
                if(_sweepTimer){clearInterval(_sweepTimer);_sweepTimer=null}
                /* This tab no longer hosts anything — forget the per-tab
                   resume marker, restore blob and known roster, and let
                   go of the room lock + keep-alive slot. */
                _ssDel(SS_HOST);_ssDel(SS_SNAP);_ssDel(SS_ROSTER);
                _releaseHostResources();
                /* Critical-event retransmit: send host:close 3x at 200ms
                   spacing. A single dropped packet would leave guests
                   stuck on a phantom-alive room until their watchdog
                   times out 12s later — this gets them out within ~600ms
                   even on lossy connections. _id stamps each retry so
                   the guest's dispatch dedupes redundant copies. */
                const closeId=shortId();
                let _closeAttempts=0;
                function _sendClose(){
                    /* Route through roomApi.broadcast so the seq stamp is
                       consistent with the rest of the protocol. _id rides
                       the payload as the dedupe key on the guest side. */
                    roomApi.broadcast('host:close',{_id:closeId});
                    _closeAttempts++;
                    if(_closeAttempts<3){
                        setTimeout(_sendClose,200);
                    }else{
                        /* Last retry sent — now actually tear down the channel. */
                        try{sb.removeChannel(chan)}catch(e){}
                    }
                }
                _sendClose();
                /* Explicit shutdown — wipe both the short handoff token and
                   the long-lived resume token so a later tab-reopen won't
                   silently re-create the channel for a room the host
                   already dismissed. These are independent of the
                   broadcast retry above (cleanup runs immediately). */
                try{localStorage.removeItem('lp_hostTransit')}catch(_){}
                try{localStorage.removeItem('lp_lastHostRoom')}catch(_){}
                /* Clear the global pointer so lpMultiplayer\'s late-mount
                   safety net doesn\'t resurrect a torn-down room. */
                try{if(window.LpRoom_currentHostRoom===roomApi)window.LpRoom_currentHostRoom=null}catch(_){}
                try{window.dispatchEvent(new CustomEvent('lp-room-closed',{detail:{mode:'host'}}))}catch(_){}
            },
            /* Transfer the room to a new URL — host navigates there, guests
               auto-follow via the host:navigate broadcast. The room code +
               pin are persisted to localStorage so the new page can silently
               re-create the host channel (same code = same logical room).
               Guests hit the target URL with ?room=&pin=&nick= appended so
               detectAutoJoinParams picks them up and auto-joins. */
            transferTo:function(targetUrl){
                try{
                    const hostUrl=new URL(targetUrl,location.href);
                    const guestUrl=new URL(targetUrl,location.href);
                    guestUrl.searchParams.set('room',code);
                    guestUrl.searchParams.set('pin',pin);
                    /* Fire host:navigate first with target for guests. */
                    chan.send({type:'broadcast',event:'host:navigate',payload:{url:guestUrl.toString()}});
                    /* Persist host context so the next page can resume
                       this exact room silently (same code, same pin,
                       same hostName). 60s TTL — any longer and a stray
                       localStorage entry would silently revive a room
                       the user meant to abandon. */
                    try{localStorage.setItem('lp_hostTransit',JSON.stringify({
                        code:code,pin:pin,hostName:hostName,gameId:gameId,t:Date.now()
                    }))}catch(_){}
                    /* Also refresh the 24h resume token so if the host tab
                       crashes mid-navigation we can still recover on
                       re-open (tryResumeHost falls back to lp_lastHostRoom
                       when the 60s transit is stale). */
                    try{localStorage.setItem('lp_lastHostRoom',JSON.stringify({
                        code:code,pin:pin,hostName:hostName,gameId:gameId,t:Date.now()
                    }))}catch(_){}
                    /* Give the broadcast ~250ms to actually flush over
                       the socket before the page unload kills it. */
                    setTimeout(function(){location.href=hostUrl.toString()},250);
                }catch(e){dbgLog('host: transferTo failed '+e.message)}
            },
            shareUrl:function(base){
                const root=(base||location.origin+location.pathname).replace(/\?.*$/,'').replace(/#.*$/,'');
                return root+'?room='+code;
            }
        };
        /* Persist a 24h "I was hosting this room" pointer so a host who
           accidentally closes the tab, reloads, or loses connection can
           silently rejoin the same logical room on return. Cleared by
           room.close() (explicit dismissal). tryResumeHost falls back to
           this when the short lp_hostTransit handoff is absent/stale. */
        try{localStorage.setItem('lp_lastHostRoom',JSON.stringify({
            code:code,pin:pin,hostName:hostName,gameId:gameId,t:Date.now()
        }))}catch(_){}

        /* Fire once the room is live so shared UI modules (e.g. lpMultiplayer)
           can attach without every game page wiring them manually. We ALSO
           stash the room on a global so a late-loading listener (e.g.
           lpMultiplayer.js still in flight when this fires) can pick it
           up on its own initialisation rather than miss the event entirely.
           Without this, transferTo on a slow network would sometimes
           land on the new page with hostCreate completing before
           lpMultiplayer.js finished downloading — the event would dispatch
           into nothing and the panel would never mount, leaving a
           non-interactive room from the user\'s POV. */
        try{window.LpRoom_currentHostRoom=roomApi}catch(_){}
        try{window.dispatchEvent(new CustomEvent('lp-room-host-ready',{detail:{room:roomApi}}))}catch(_){}
        return roomApi;
    }

    /* ============ GUEST ============ */
    /* Known host→guest events. We register an explicit chan.on() per event
       rather than {event:'*'} because wildcard broadcast subscriptions
       have been historically flaky across supabase-js versions (silently
       dropped messages in the wild). Add any new host event name here
       when a game starts using it. */
    const KNOWN_HOST_EVENTS=[
        'host:join_ack','host:snapshot','host:close','host:probe_ack',
        'host:config','host:state','host:start','host:spin_start',
        'host:tick','host:stop','host:result','host:reset','host:action',
        'host:guests','host:bingo_winners','host:heartbeat','host:navigate',
        /* RTT probe — host fires every 8s, guest replies guest:pong
           with the matching pingId so the host can compute round-trip
           latency per guest. Must be registered or supabase silently
           drops it (same wildcard-flakiness reason as the rest). */
        'host:ping',
        /* Live Quiz events — broadcast from host to all guests during
           a game session. Without explicit registration here, supabase
           realtime silently drops the payloads and guests stay stuck
           on the lobby view after the host presses "시작". */
        'host:quiz_question','host:quiz_reveal','host:quiz_leaderboard','host:quiz_final',
        /* Host control protocol (lpHostCtl.js). Same "must register or
           it's silently dropped" rule — guests wouldn't see the pause
           overlay or resume countdown without these. */
        'host:paused','host:resumed','host:ended','host:resume_countdown',
        /* "please re-register" — host reloaded, or dropped us as stale
           and then heard from us again (items 14/15). */
        'host:rejoin',
        /* host removed a guest (item 19) — only games that call room.kick() send it */
        'host:kicked'
    ];

    /* Look up a room without actually joining. Used by the home-page
       join flow so the user can enter just a code and we can figure out
       which game page to redirect them to. Times out at 4s if the host
       doesn't respond (bad code, host offline, different channel). */
    async function probeRoom(code){
        code=String(code||'').trim().toUpperCase();
        if(!code)return {ok:false,error:'no_code'};
        const sb=await waitForSupabase();
        const chan=sb.channel(channelName(code),{config:{broadcast:{self:false,ack:false}}});
        const pid=shortId()+'-'+shortId();
        let resolved=false;
        return new Promise(function(resolve){
            function done(result){
                if(resolved)return;resolved=true;
                try{sb.removeChannel(chan)}catch(e){}
                resolve(result);
            }
            chan.on('broadcast',{event:'host:probe_ack'},function(msg){
                const p=msg.payload||{};
                if(p.pid!==pid)return;
                done({ok:true,gameId:p.gameId,hostName:p.hostName,locked:!!p.locked,guestCount:p.guestCount||0});
            });
            chan.subscribe(function(status){
                if(status==='SUBSCRIBED'){
                    chan.send({type:'broadcast',event:'guest:probe',payload:{pid:pid}});
                    setTimeout(function(){done({ok:false,error:'not_found'})},4000);
                }else if(status==='CHANNEL_ERROR'||status==='TIMED_OUT'||status==='CLOSED'){
                    done({ok:false,error:'channel_error'});
                }
            });
            /* 구독이 어떤 상태 콜백도 안 주는 경우(오프라인 등)의 최후 안전망 —
               settle 안 되는 Promise 는 "방 확인 중…" 무한 고착이 된다. */
            setTimeout(function(){done({ok:false,error:'timeout'})},8000);
        });
    }

    async function guestJoin(opts){
        opts=opts||{};
        const code=String(opts.code||'').trim().toUpperCase();
        const pin=String(opts.pin||'').padStart(4,'0');
        const nickname=(opts.nickname||'Guest').trim().slice(0,20)||'Guest';
        const gameId=opts.gameId||null;
        dbgLog('guest: join '+code+' game='+gameId);
        const sb=await waitForSupabase();
        const chan=sb.channel(channelName(code),{config:{broadcast:{self:false,ack:false},presence:{key:'g-'+shortId()}}});
        const gid=shortId()+'-'+shortId();
        const listeners={}; /* event → [fn] */
        let accepted=false;
        let guestSubscribed=false;
        /* Keep the realtime socket up even while this tab is hidden
           (item 18) — covers the join handshake too. */
        _keepAliveAcquire(sb);
        let _kaHeld=true;
        function _kaDrop(){if(_kaHeld){_kaHeld=false;_keepAliveRelease()}}
        var _pid='';try{_pid=(window.getLpPlayerId&&window.getLpPlayerId())||''}catch(_){}
        /* Identity we (re)register with — the host may rename us on the
           first ack (진희 → 진희2); rejoins reuse that name. */
        let _myNick=nickname;
        let _authSig=null;
        let hostEpoch=null;
        let _navigating=false;
        let _rejoinPending=false;
        let _lastRejoinT=0;
        let _ackEp=null;      /* host epoch of our latest successful (re)join */
        let _guestHbTimer=null;
        function _sendJoinRequest(rejoin){
            const base={gid:gid,pid:_pid,pin:pin,nickname:_myNick,gameId:gameId,
                vis:document.hidden?'hidden':'visible'};
            if(rejoin)base.rejoin=true;
            if(_authSig){base.authed=!!_authSig.authed;base.authedName=_authSig.authedName||null}
            _send(chan,'guest:join_request',base);
        }
        function _sendHb(){
            if(guestClosing||_leaving||!accepted)return;
            _send(chan,'guest:hb',{gid:gid,pid:_pid,vis:document.hidden?'hidden':'visible'});
        }
        function _startGuestHb(){
            if(_guestHbTimer)return;
            _guestHbTimer=setInterval(_sendHb,GUEST_HB_MS);
        }
        /* Re-register with the host under the same gid/pid/nickname —
           after a host reload, a stale drop, a socket reconnect or a
           bfcache restore. Deferred until the channel is subscribed. */
        function _rejoin(reason){
            if(guestClosing||_navigating||_leaving||!accepted)return;
            if(!guestSubscribed){_rejoinPending=true;return}
            const now=Date.now();
            if(now-_lastRejoinT<1500)return;
            _lastRejoinT=now;_rejoinPending=false;
            dbgLog('guest: rejoin ('+reason+')');
            _sendJoinRequest(true);
        }
        /* Tab closing / navigating away: say goodbye right now so the host
           frees our seat immediately instead of after the stale window.
           Capture phase so it runs before supabase-js's own pagehide
           handler disconnects the socket. */
        let _leaving=false;
        function _sendBye(){
            if(guestClosing||!accepted)return;
            _send(chan,'guest:leave',{gid:gid,reason:'bye'});
        }
        /* beforeunload fires earlier than pagehide on desktop close/reload.
           If something cancels the unload we're still here: our next
           heartbeat makes the host ask us to rejoin, so it self-heals. */
        function _onBeforeUnload(){_sendBye()}
        function _onPageHide(){
            _sendBye();
            /* The page is going away (or into bfcache): don't let the
               keep-alive / rejoin logic re-register us on the way out. */
            _leaving=true;
            _kaDrop();
        }
        function _onPageShow(e){
            if(!(e&&e.persisted))return;
            _leaving=false;
            if(!_kaHeld&&!guestClosing){_keepAliveAcquire(sb);_kaHeld=true}
            _rejoin('pageshow');
        }
        try{window.addEventListener('beforeunload',_onBeforeUnload,true)}catch(_){}
        try{window.addEventListener('pagehide',_onPageHide,true)}catch(_){}
        try{window.addEventListener('pageshow',_onPageShow)}catch(_){}
        /* Stop every timer/listener this guest session owns (close, or a
           join that never completed). */
        function _guestTeardown(){
            if(_hostLost){_hostLost=false;_hostLostBanner(false)}
            if(_guestHbTimer){clearInterval(_guestHbTimer);_guestHbTimer=null}
            if(_watchdogTimer){clearInterval(_watchdogTimer);_watchdogTimer=null}
            try{document.removeEventListener('visibilitychange',_onVisibilityChange)}catch(_){}
            try{window.removeEventListener('beforeunload',_onBeforeUnload,true)}catch(_){}
            try{window.removeEventListener('pagehide',_onPageHide,true)}catch(_){}
            try{window.removeEventListener('pageshow',_onPageShow)}catch(_){}
            _kaDrop();
        }
        /* Set by g.close() so the CLOSED status that Supabase emits
           after removeChannel() doesn\'t flip the pill to
           "reconnecting" when the user intentionally left the room. */
        let guestClosing=false;
        /* Guest-side connection state mirrors the host's. Surfaces
           on the status pill so a user whose socket dropped mid-game
           sees "재연결 중" before the game silently desyncs. */
        let guestConnStatus='connecting';
        const guestStatusCbs=[];
        function _setGuestConn(s){
            if(guestConnStatus===s)return;
            guestConnStatus=s;
            dbgLog('guest: conn='+s);
            guestStatusCbs.forEach(function(cb){try{cb(s)}catch(_){}});
        }
        /* Event cache for late listeners. The host broadcasts host:snapshot
           (and the initial host:config) almost immediately after we send
           guest:join_request — often before the game-code callback has a
           chance to register its g.on(...) handlers. Without caching,
           those payloads would be dispatched to an empty listener array
           and lost, leaving the guest stuck on default setup. We store the
           latest payload per state-like event and replay it synchronously
           from g.on() when the listener finally arrives. */
        const cache={};
        /* STATEFUL events are cached on the guest side so a late
           `g.on(event, cb)` registration still receives the most recent
           value (the cb fires synchronously with the cached payload).
           This catches the listener-registration race: lpRoom resolves
           `guestJoin()` once the channel is SUBSCRIBED + join_ack
           landed, after which the game wires its handlers — but if a
           host broadcast arrives in the microtask gap between the
           guestJoin promise resolving and the .on() calls running, the
           event would otherwise be lost. Quiz needs the four phase
           events here so a guest who joined a fraction late, or whose
           browser was just slow registering listeners, still picks up
           the current question / reveal / leaderboard / final. */
        const STATEFUL=/^host:(snapshot|config|state|start|spin_start|result|guests|quiz_question|quiz_reveal|quiz_leaderboard|quiz_final)$/;

        /* ---- Liveness watchdog + host-clock skew ----
           Track the wall-clock time of the LAST host event we saw
           (anything in KNOWN_HOST_EVENTS counts — heartbeat, tick,
           config, etc). A 5s setInterval checks the gap; once it
           exceeds 12s we assume Supabase Realtime silently dropped
           a broadcast (or the socket was paused by mobile background
           scheduling) and call requestSnapshot to recover state.
           Threshold = 2.4 × the host's 5s heartbeat — false-positive
           safe but still recovers within a tight window.

           _hostClockSkew is the median diff between host's Date.now()
           (in event payloads) and ours, sampled from host:heartbeat
           and host:ping. Games can use it to interpolate timing
           consistently across devices with drifted clocks. Pattern
           taken from NTP's sample-and-median (RFC 5905). */
        let _lastHostSignalT=Date.now();
        let _watchdogTimer=null;
        let _lastWatchdogResync=0;
        const _skewSamples=[];
        let _hostClockSkew=null;
        /* Latest RTT (ms) from the host's perspective — measured by host
           via guest:pong, broadcast back in heartbeat.rtts[gid]. Used by
           lpMultiplayer panel to surface "ping: 23ms" on the guest. */
        let _myRtt=null;
        /* ---- Host-lost watchdog (P0 2026-09-30) ----
           A host that dies without host:close (app killed, phone locked,
           network gone) used to leave guests on a frozen "connected"
           screen forever (E5 / ludo 40s freeze). After HOST_LOST_MS with no
           host message while OUR socket is up and the page is visible:
             • window 'lp-room-host-lost' CustomEvent (cancelable —
               preventDefault() suppresses the shared banner) + g.on('room:host_lost')
             • a small shared banner (16 languages), unless the game draws
               its own (yut) or opts.hostBanner===false
           The first host message afterwards → 'lp-room-host-back' +
           g.on('room:host_back') and the banner goes away. */
        let _hostLost=false;
        function _noteHostSignal(){
            if(_hostLost)_setHostLost(false);
            _lastHostSignalT=Date.now();
        }
        function _setHostLost(v){
            if(_hostLost===v)return;
            _hostLost=v;
            const det={code:code,mode:'guest',since:Date.now()-_lastHostSignalT};
            dbgLog('guest: host '+(v?'LOST ('+det.since+'ms silent)':'back'));
            let banner=v&&opts.hostBanner!==false&&OWN_HOST_LOST_UI.indexOf(gameId||(guestApi&&guestApi.gameId)||'')<0;
            try{
                const ce=new CustomEvent(v?'lp-room-host-lost':'lp-room-host-back',{detail:det,cancelable:true});
                window.dispatchEvent(ce);
                if(v&&ce.defaultPrevented)banner=false;
            }catch(_){}
            try{emit(v?'room:host_lost':'room:host_back',det)}catch(_){}
            if(banner)_hostLostBanner(true);else if(!v)_hostLostBanner(false);
        }
        function _recordSkew(hostT){
            if(typeof hostT!=='number')return;
            const sample=hostT-Date.now();
            _skewSamples.push(sample);
            if(_skewSamples.length>9)_skewSamples.shift();
            const sorted=_skewSamples.slice().sort(function(a,b){return a-b});
            _hostClockSkew=sorted[Math.floor(sorted.length/2)];
        }
        function _startWatchdog(){
            if(_watchdogTimer)return;
            _watchdogTimer=setInterval(function(){
                if(guestClosing||!accepted)return;
                const since=Date.now()-_lastHostSignalT;
                if(!_hostLost&&since>HOST_LOST_MS&&guestSubscribed&&!_navigating&&!document.hidden)_setHostLost(true);
                if(since>12000){
                    /* Throttle to one resync per 8s so a long outage
                       doesn't spam guest:request_snapshot. */
                    if(Date.now()-_lastWatchdogResync<8000)return;
                    _lastWatchdogResync=Date.now();
                    try{chan.send({type:'broadcast',event:'guest:request_snapshot',payload:{gid:gid}})}catch(_){}
                    dbgLog('guest: watchdog fired ('+since+'ms silent) → request_snapshot');
                }
            },2500);
        }

        /* Visibility-restore auto-resync. Mobile browsers suspend the
           tab + may kill the WS socket on background; supabase auto-
           reconnects but missed broadcasts during the outage are GONE.
           Pulling the latest snapshot when the page becomes visible
           covers that gap. Pattern: Chrome dev guide on Page Lifecycle
           (https://developer.chrome.com/docs/web-platform/page-lifecycle-api). */
        function _onVisibilityChange(){
            if(guestClosing||!accepted)return;
            /* Tell the host right away whether we're in the background —
               it grants hidden guests a longer grace before dropping them. */
            _sendHb();
            if(document.hidden)return;
            try{chan.send({type:'broadcast',event:'guest:request_snapshot',payload:{gid:gid,reason:'visible'}})}catch(_){}
            _lastHostSignalT=Date.now(); /* avoid an immediate watchdog re-fire */
        }
        document.addEventListener('visibilitychange',_onVisibilityChange);

        /* ---- Gap detection + dedupe (sequence numbering on guest) ----
           Host stamps every broadcast with monotonic _seq. Guest tracks
           the highest seen seq and asks for a snapshot the moment a gap
           appears (instead of waiting 12s for the watchdog). Snapshots
           carry _seqAtSnap so a delayed snapshot whose generation point
           is older than current state is dropped instead of overwriting.
           Also: critical events (host:close at minimum) carry _id and
           are sent 3x by the host; this set dedupes redundant copies. */
        let _lastSeenSeq=0;
        let _lastSnapApplied=0;     /* highest _seqAtSnap we've applied */
        let _gapPending=false;
        let _lastGapRequestT=0;
        const _seenIds=new Set();
        const _seenIdsList=[];
        function _markSeenId(id){
            if(!id)return false;
            if(_seenIds.has(id))return true;
            _seenIds.add(id);_seenIdsList.push(id);
            if(_seenIdsList.length>100){
                const stale=_seenIdsList.shift();
                _seenIds.delete(stale);
            }
            return false;
        }
        /* P0 2026-09-30: wait GAP_WAIT_MS before asking — broadcasts sent
           back-to-back by the host were measured arriving swapped (config
           seq 4 after start seq 5), so a "gap" is often just a late packet.
           Only seqs still missing (and not covered by a snapshot applied
           meanwhile) trigger the request. */
        const GAP_WAIT_MS=250;
        const _seqSeen=new Set(),_seqSeenList=[];
        let _gapWant=[];
        function _markSeq(sq){
            if(_seqSeen.has(sq))return;
            _seqSeen.add(sq);_seqSeenList.push(sq);
            if(_seqSeenList.length>256)_seqSeen.delete(_seqSeenList.shift());
        }
        function _resetSeqTracking(){
            _lastSeenSeq=0;_lastSnapApplied=0;
            _seqSeen.clear();_seqSeenList.length=0;_gapWant=[];
        }
        function _maybeRequestSnapshotForGap(){
            if(_gapPending)return;
            const now=Date.now();
            if(now-_lastGapRequestT<1000)return; /* throttle to 1/s */
            _gapPending=true;
            setTimeout(function(){
                _gapPending=false;
                /* hostCreate 쪽 지역변수 `subscribed` 를 잘못 참조하면
                   ReferenceError 로 gap 복구가 통째로 죽는다(2026-08-20). */
                if(!guestSubscribed||guestClosing||!accepted){_gapWant=[];return}
                const still=_gapWant.filter(function(sq){return sq>_lastSnapApplied&&!_seqSeen.has(sq)});
                _gapWant=[];
                if(!still.length){dbgLog('guest: seq gap filled by late arrival — no snapshot needed');return}
                _lastGapRequestT=Date.now();
                try{chan.send({type:'broadcast',event:'guest:request_snapshot',payload:{gid:gid,reason:'seq_gap'}})}catch(_){}
                dbgLog('guest: seq gap ('+still.length+' still missing) → request_snapshot');
            },GAP_WAIT_MS);
        }

        function _trackSeq(ev,p){
            if(typeof p._seq!=='number'||/^host:(tick|frame)$/.test(ev))return;
            _markSeq(p._seq);
            if(_lastSeenSeq>0&&p._seq>_lastSeenSeq+1){
                const missed=p._seq-_lastSeenSeq-1;
                dbgLog('guest: seq gap detected ('+missed+' missed, current='+p._seq+', lastSeen='+_lastSeenSeq+')');
                for(let sq=_lastSeenSeq+1;sq<p._seq&&_gapWant.length<64;sq++)_gapWant.push(sq);
                _maybeRequestSnapshotForGap();
            }
            if(p._seq>_lastSeenSeq)_lastSeenSeq=p._seq;
        }
        function dispatch(ev,p){
            p=p||{};
            /* Critical-event dedupe: host:close (and any other event the
               host sends with _id stamped + retransmitted) arrives more
               than once. Suppress repeats so render-once semantics
               (location.href='/' on host_closed, ended overlay, etc) hold. */
            if(p._id&&_markSeenId(p._id))return;

            /* Kicked by the host (item 19) — leave for good. */
            if(ev==='host:kicked'){
                const mine=(p.gid&&p.gid===gid)||(p.pid&&_pid&&p.pid===_pid);
                /* someone else's kick still consumed a seq — track it or the
                   next event would look like a gap */
                if(!mine){if(accepted&&(!p._ep||p._ep===hostEpoch))_trackSeq(ev,p);return}
                if(guestClosing)return;
                dbgLog('guest: kicked by host');
                guestClosing=true;
                _guestTeardown();
                try{
                    var lk=JSON.parse(localStorage.getItem('lp_lastRoom')||'null');
                    if(lk&&lk.code===code)localStorage.removeItem('lp_lastRoom');
                }catch(_){}
                emit('room:kicked',{reason:p.reason||'kicked'});
                try{sb.removeChannel(chan)}catch(_){}
                try{if(window.LpRoom_currentGuestRoom===guestApi)window.LpRoom_currentGuestRoom=null}catch(_){}
                try{window.dispatchEvent(new CustomEvent('lp-room-closed',{detail:{mode:'guest',reason:'kicked'}}))}catch(_){}
                return;
            }

            if(ev==='host:join_ack'){
                if(p.gid!==gid)return; /* not for us */
                const wasAccepted=accepted;
                if(p.ok){
                    accepted=true;
                    _noteHostSignal();
                    if(p.ep){
                        /* New host page → its seq counter restarted at 0. */
                        if(hostEpoch&&p.ep!==hostEpoch)_resetSeqTracking();
                        hostEpoch=p.ep;
                    }
                    if(p.nickname)_myNick=p.nickname;
                    if(p.ep)_ackEp=p.ep;
                    _startWatchdog();
                    _startGuestHb();
                    if(wasAccepted){
                        dbgLog('guest: rejoined as '+_myNick);
                        if(guestApi)guestApi.nickname=_myNick;
                        emit('room:rejoined',{nickname:_myNick,hostName:p.hostName});
                        return;
                    }
                    /* Host may have renamed us to avoid collision
                       (진희 → 진희2). Fall back to our originally
                       requested nick if the host didn't include one
                       (older host builds). */
                    emit('_accepted',{hostName:p.hostName,gameId:p.gameId,nickname:p.nickname||nickname});
                }else{
                    if(wasAccepted){
                        /* Rejoin refused (e.g. a brand-new host that never
                           knew us and is locked). We keep watching the
                           public channel; the game can react. */
                        dbgLog('guest: rejoin refused ('+(p.reason||'rejected')+')');
                        emit('room:rejoin_failed',{reason:p.reason||'rejected'});
                        return;
                    }
                    emit('_rejected',{reason:p.reason||'rejected'});
                }
                return;
            }
            /* Host restart detection (item 15) — any stamped host event
               carrying a different epoch means the host page reloaded. */
            const _ep=p._ep||p.ep;
            if(_ep&&accepted){
                if(!hostEpoch)hostEpoch=_ep;
                else if(_ep!==hostEpoch){
                    dbgLog('guest: host epoch '+hostEpoch+' → '+_ep+' (host restarted)');
                    hostEpoch=_ep;
                    _resetSeqTracking();
                    _rejoin('host_epoch');
                }
            }
            if(ev==='host:rejoin'){
                _noteHostSignal();
                if(p.gid&&p.gid!==gid)return;
                /* The resumed host repeats its broadcast rejoin call; once
                   this epoch has acked us there's nothing more to do. */
                if(!p.gid&&p.ep&&p.ep===_ackEp)return;
                _rejoin(p.gid?'host_forgot_us':'host_resumed');
                return;
            }
            if(ev==='host:navigate')_navigating=true;
            /* Liveness signal — every host:* event resets the silence
               timer. Heartbeat is the catch-all for idle game states. */
            _noteHostSignal();
            /* Auto-respond to RTT probes — payload has pingId; we send
               guest:pong with our gid + the same id so the host can
               match it back. Fire-and-forget; errors caught silently. */
            if(ev==='host:ping'&&p&&p.pingId){
                if(typeof p.t==='number')_recordSkew(p.t);
                try{chan.send({type:'broadcast',event:'guest:pong',payload:{pingId:p.pingId,gid:gid,t:Date.now()}})}catch(_){}
                return;
            }
            if(ev==='host:heartbeat'){
                if(p&&typeof p.t==='number')_recordSkew(p.t);
                /* Pull our own RTT out of the per-guest map so we can
                   surface latency without an extra round-trip. */
                if(p&&p.rtts&&typeof p.rtts[gid]==='number')_myRtt=p.rtts[gid];
                /* Heartbeat is internal liveness — don't surface to
                   game code (bingo registers its own listener too,
                   which still works because we still emit below). */
            }
            /* Host:snapshot targeted replay to newly-joined guest.
               Freshness check: if the snapshot's generation is older
               than our current state, drop it. Re-application of the
               same generation is also suppressed so a watchdog double-
               request doesn't flicker the UI. */
            if(ev==='host:snapshot'){
                if(p.gid&&p.gid!==gid)return;
                const snapSeq=typeof p._seqAtSnap==='number'?p._seqAtSnap:0;
                if(snapSeq>0){
                    if(snapSeq<_lastSeenSeq){
                        dbgLog('guest: dropped stale snapshot ('+snapSeq+' < lastSeen '+_lastSeenSeq+')');
                        return;
                    }
                    if(snapSeq===_lastSnapApplied&&_lastSnapApplied>0){
                        dbgLog('guest: dropped redundant snapshot (already applied '+snapSeq+')');
                        return;
                    }
                    _lastSnapApplied=snapSeq;
                    _lastSeenSeq=Math.max(_lastSeenSeq,snapSeq);
                }
                cache['host:snapshot']=p;
                emit('host:snapshot',p);
                return;
            }
            /* Generic seq-based gap detection for everything else. Tick
               events are excluded — losing a host:tick is normal (UDP-
               style best-effort) and the next tick re-establishes
               position; we don't want to spam request_snapshot for the
               20Hz physics stream. */
            _trackSeq(ev,p);
            /* Host transferring the room to a new page — follow them
               there with our own nickname appended so we auto-join on
               arrival. The delay here is calibrated against the host's
               own setTimeout(250ms) before navigating — we wait LONGER
               so the host's new page has a head start to call
               tryResumeHost + finish chan.subscribe before our join
               request arrives. Without this gap, ~30% of transfers on
               cold connections raced the new host channel into a
               host_unreachable error on the guest. The silent fast-path
               on the new page additionally retries on host_unreachable
               as a backstop, so even pathologically slow page loads
               recover without showing a join error. */
            if(ev==='host:navigate'&&accepted&&p&&p.url){
                /* 2026-09-30 보안: 채널이 공개라 코드만 알면 누구나 이 이벤트를 보낼 수 있다.
                   같은 사이트의 /games/<id>/ 경로만 따라간다 — 외부 주소·javascript: 는 무시(오픈 리다이렉트·스크립트 실행 차단) */
                try{
                    const u=new URL(p.url,location.href);
                    const okNav=u.origin===location.origin&&(u.protocol==='https:'||u.protocol==='http:')&&/^\/games\/[a-z0-9-]+\/?$/.test(u.pathname);
                    if(!okNav){dbgLog('guest: navigate rejected '+String(p.url).slice(0,120));}
                    else{
                        if(nickname&&!u.searchParams.get('nick')){
                            u.searchParams.set('nick',nickname);
                        }
                        dbgLog('guest: following host to '+u.toString());
                        setTimeout(function(){location.href=u.toString()},600);
                    }
                }catch(_){ /* 해석할 수 없는 주소는 따라가지 않는다 */ }
                /* Fall through to emit so game code can hook too. */
            }
            /* Regular host events after acceptance */
            if(accepted){
                if(STATEFUL.test(ev))cache[ev]=p;
                emit(ev,p);
                /* Shared UI modules (lpMultiplayer) want to learn about
                   host-initiated room shutdown without having to listen
                   on every game's `g.on('host:close')`. Fire the unified
                   CustomEvent here — after the normal emit so any game
                   code hooks still run first. */
                if(ev==='host:close'){
                    /* Room is gone — stop our heartbeat / keep-alive. */
                    _guestTeardown();
                    /* Host tore down the room — any lp_lastRoom pointer for
                       this code is now dead, wipe it so the home modal
                       doesn't show a card that would just re-fail. */
                    try{
                        var lr=JSON.parse(localStorage.getItem('lp_lastRoom')||'null');
                        if(lr&&lr.code===code)localStorage.removeItem('lp_lastRoom');
                    }catch(_){}
                    try{if(window.LpRoom_currentGuestRoom===guestApi)window.LpRoom_currentGuestRoom=null}catch(_){}
                    try{window.dispatchEvent(new CustomEvent('lp-room-closed',{detail:{mode:'guest',reason:'host_closed'}}))}catch(_){}
                }
            }
        }

        KNOWN_HOST_EVENTS.forEach(function(evName){
            chan.on('broadcast',{event:evName},function(msg){
                if(evName!=='host:tick')dbgLog('guest: recv '+evName);
                dispatch(msg.event||evName,msg.payload||{});
            });
        });

        function emit(event,payload){
            (listeners[event]||[]).forEach(function(fn){try{fn(payload)}catch(e){}});
            (listeners['*']||[]).forEach(function(fn){try{fn(event,payload)}catch(e){}});
        }

        await new Promise(function(resolve,reject){
            /* Hidden tab: timers are throttled and the socket may need our
               keep-alive to come back — allow a longer first subscribe. */
            const to=setTimeout(function(){reject(new Error('subscribe_timeout'))},document.hidden?20000:10000);
            chan.subscribe(function(status){
                dbgLog('guest: subscribe status='+status);
                if(status==='SUBSCRIBED'){
                    const wasDown=guestConnStatus==='reconnecting';
                    guestSubscribed=true;
                    _setGuestConn('connected');
                    clearTimeout(to);
                    resolve();
                    /* Back from a socket drop (or a rejoin was queued while
                       offline): the host may have dropped us as stale
                       meanwhile — re-register. Harmless if it hadn't. */
                    if(accepted&&(wasDown||_rejoinPending))_rejoin('resubscribed');
                }else if(status==='CHANNEL_ERROR'||status==='TIMED_OUT'){
                    if(guestClosing)return;
                    if(!guestSubscribed){
                        /* Socket blip while the tab is hidden (invite link
                           opened in a background tab, or the user switched
                           away mid-join): supabase-js won't reconnect on its
                           own until the tab is shown. Kick the keep-alive
                           and let the channel rejoin — only the timeout
                           above fails the join. */
                        if(document.hidden){dbgLog('guest: pre-join channel error while hidden — waiting for keep-alive');setTimeout(_kaCheck,300);return}
                        clearTimeout(to);reject(new Error('channel_error'));
                    }
                    else {guestSubscribed=false;_setGuestConn('reconnecting')}
                }else if(status==='CLOSED'){
                    if(guestClosing)return;
                    if(guestSubscribed){guestSubscribed=false;_setGuestConn('reconnecting')}
                }
            });
        }).catch(function(e){
            /* never subscribed — this session is dead on arrival */
            guestClosing=true;
            _guestTeardown();
            try{sb.removeChannel(chan)}catch(_){}
            throw e;
        });

        /* Send join request, wait for ack (or timeout). Default 8s is
           generous for slow LTE; callers (e.g. _silentGuestJoin retry on
           transit) can shorten via opts.joinTimeout to fail fast and
           retry rather than block the user. */
        const _joinTimeoutMs=(typeof opts.joinTimeout==='number'&&opts.joinTimeout>0)?opts.joinTimeout:8000;
        const result=await new Promise(function(resolve){
            const timer=setTimeout(function(){resolve({ok:false,error:'host_unreachable'})},_joinTimeoutMs);
            listeners._accepted=[function(d){clearTimeout(timer);resolve({ok:true,hostName:d.hostName,gameId:d.gameId,nickname:d.nickname})}];
            listeners._rejected=[function(d){clearTimeout(timer);resolve({ok:false,error:d.reason})}];
            /* pid — persistent device ID (window.getLpPlayerId). The
               host uses it to recognize a returning guest whose old
               gid is still a zombie in the guests map, so they get
               their original nickname/slot back instead of being
               re-deduped to nick+1. */
            var pid='';try{pid=(window.getLpPlayerId&&window.getLpPlayerId())||''}catch(_){}
            /* Resolve authed state at join time. Fire-and-forget the
               lookup so we don't delay the join timer — worst case,
               authed tag shows up on the NEXT broadcastGuestList after
               the host processes our join_request with authed=false. */
            if(pid)_pid=pid;
            /* …but never let the auth lookup hold the join hostage: in a
               background tab supabase-auth can sit on its storage lock /
               session recovery for seconds, and the join timer (3s on the
               silent path) would expire before we even asked. Send after
               the lookup or 1.2s, whichever comes first. */
            let _joinSent=false;
            function _fireJoin(){if(_joinSent)return;_joinSent=true;_sendJoinRequest(false)}
            const _authWait=setTimeout(_fireJoin,1200);
            _lpAuthSignature().then(function(sig){
                const joinedWithoutContact=_joinSent;
                _authSig=sig||null;
                clearTimeout(_authWait);
                if(joinedWithoutContact&&_authSig&&_authSig.authed&&!guestClosing&&!_leaving)_sendJoinRequest(true);
                else _fireJoin();
            }).catch(function(){
                clearTimeout(_authWait);_fireJoin();
            });
        });

        if(!result.ok){
            guestClosing=true;
            _guestTeardown();
            try{sb.removeChannel(chan)}catch(e){}
            return {ok:false,error:result.error};
        }

        /* If the host renamed us, propagate — the rest of the code
           should treat result.nickname as the canonical identity. */
        const finalNick=result.nickname||nickname;

        /* Persist a 24h rejoin pointer the moment the host accepts us —
           NOT just when the guest voluntarily calls close(). This covers
           tab crashes, socket drops, mobile app-switching, and hard
           reloads: the home modal's "최근 방" card can still get the
           user back into the same room with one click. The pointer is
           wiped by host:close (room dismissed) or by any later
           guest.close() call. */
        try{
            localStorage.setItem('lp_lastRoom',JSON.stringify({
                code:code,pin:pin,hostName:result.hostName||'',
                gameId:result.gameId||gameId||'',nickname:finalNick,
                path:'/games/'+(result.gameId||gameId||'roulette')+'/',
                t:Date.now()
            }));
        }catch(_){}

        var guestApi={
            ok:true,
            code:code,
            pin:pin,
            gid:gid,
            /* persistent device id the host knows us by (kick/ban key) */
            pid:_pid,
            hostName:result.hostName,
            gameId:result.gameId,
            nickname:finalNick,
            on:function(event,cb){
                if(!listeners[event])listeners[event]=[];
                listeners[event].push(cb);
                /* Replay any cached payload synchronously. If the event
                   already fired during the join handshake (before the game
                   code had a chance to register this listener), the cache
                   still has it, so the listener won't miss the initial
                   state. host:config listeners also see the host:snapshot
                   payload since a snapshot is just a targeted-replay of
                   the current config. */
                if(cache[event]){
                    try{cb(cache[event])}catch(e){}
                }else if(event==='host:config'&&cache['host:snapshot']){
                    try{cb(cache['host:snapshot'])}catch(e){}
                }
            },
            /* Send a generic guest→host event. The host sees it via
               `room.onGuestAction(cb)`. Useful when a guest needs to
               tell the host "I just bingoed" or any other out-of-band
               claim that the host then authoritatively broadcasts to
               everyone. Always stamps gid + nickname so the host can
               attribute + validate. */
            /* Ask the host to re-broadcast the current snapshot at
               us. Used after the tab comes back from background —
               Supabase Realtime reconnects the socket but doesn't
               replay missed broadcasts, so we pull state ourselves. */
            requestSnapshot:function(){
                try{chan.send({type:'broadcast',event:'guest:request_snapshot',payload:{gid:gid}})}catch(_){}
            },
            action:function(type,payload){
                try{
                    chan.send({
                        type:'broadcast',
                        event:'guest:action',
                        /* Use host-assigned (deduped) nickname so
                           guest:action payloads match whatever the
                           host + DB store under. */
                        payload:Object.assign({gid:gid,nickname:_myNick||finalNick,type:type,t:Date.now()},payload||{})
                    });
                }catch(_){}
            },
            close:function(){
                guestClosing=true;
                /* Stop the watchdog + visibility hook BEFORE removing the
                   channel so a late tick doesn't try to send on a torn
                   socket. */
                _guestTeardown();
                /* Save a 24h rejoin pointer ONLY for voluntary leaves — the
                   home modal uses this to render a "최근 방" one-click
                   rejoin card. We intentionally omit this branch from the
                   host:close path downstream, because a host-closed room
                   is gone and rejoining would just re-fail. */
                try{
                    localStorage.setItem('lp_lastRoom',JSON.stringify({
                        code:code,pin:pin,hostName:result.hostName||'',
                        gameId:result.gameId||'',nickname:finalNick,
                        path:'/games/'+(result.gameId||'roulette')+'/',
                        t:Date.now()
                    }));
                }catch(_){}
                _send(chan,'guest:leave',{gid:gid,reason:'left'});
                try{sb.removeChannel(chan)}catch(e){}
                try{if(window.LpRoom_currentGuestRoom===guestApi)window.LpRoom_currentGuestRoom=null}catch(_){}
                try{window.dispatchEvent(new CustomEvent('lp-room-closed',{detail:{mode:'guest',reason:'self'}}))}catch(_){}
            },
            /* Median host-clock skew (host_t - guest_t) in ms, sampled
               from heartbeat + ping payloads. Null until the first
               sample arrives. Games can use it to display "what time
               does the HOST think it is" so animations stay in sync
               regardless of phone clock drift. */
            skew:function(){return _hostClockSkew},
            /* Latest RTT (host→us round-trip) in ms, computed by the
               host from our guest:pong responses and piggybacked on
               host:heartbeat under {rtts:{<gid>:ms}}. Null until the
               first heartbeat carrying our gid arrives — typically
               within 10s of join (one ping cycle + one heartbeat). */
            myRtt:function(){return _myRtt},
            /* Subscribe to connection-status transitions. Status pill
               uses this to flash "재연결 중" when the socket drops so
               users stop expecting live updates. Receives the current
               status synchronously on subscribe so late listeners
               catch up. */
            onStatusChange:function(cb){if(typeof cb==='function'){guestStatusCbs.push(cb);try{cb(guestConnStatus)}catch(_){}}},
            connectionStatus:function(){return guestConnStatus},
            /* Re-register with the host (same gid/pid/nickname). lpRoom
               already does this on host reload / stale drop / reconnect;
               exposed for games that want to force it. Listen for
               g.on('room:rejoined') / g.on('room:rejoin_failed'). */
            rejoin:function(){_lastRejoinT=0;_rejoin('manual')}
        };
        /* Same late-listener safety net as the host path — see comment
           there. Stash the live guest API globally so lpMultiplayer
           can pick it up on its own boot if the event fired before
           the script finished loading. */
        try{window.LpRoom_currentGuestRoom=guestApi}catch(_){}
        try{window.dispatchEvent(new CustomEvent('lp-room-guest-ready',{detail:{guest:guestApi}}))}catch(_){}
        return guestApi;
    }

    /* ============ UI MODALS ============ */
    function _t(ko,en){
        const lang=(localStorage.getItem('luckyplz_lang')||'en').toLowerCase().split('-')[0];
        return lang==='ko'?ko:en;
    }

    function injectStyles(){
        if(document.getElementById('lp-room-styles'))return;
        const s=document.createElement('style');
        s.id='lp-room-styles';
        s.textContent=
            '.lp-room-online-btn{display:inline-flex;align-items:center;gap:6px;padding:10px 18px;border-radius:12px;border:1.5px solid rgba(0,217,255,.4);background:rgba(0,217,255,.08);color:#00D9FF;font-family:"Noto Sans KR",sans-serif;font-weight:700;font-size:.86em;cursor:pointer;transition:background .2s,transform .15s;margin-left:8px}'
           +'.lp-room-online-btn:hover{background:rgba(0,217,255,.18);transform:translateY(-1px)}'
           +'.lp-room-backdrop{position:fixed;inset:0;background:rgba(5,5,15,.85);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);z-index:9500;display:flex;align-items:center;justify-content:center;padding:16px;font-family:"Noto Sans KR",sans-serif}'
           +'.lp-room-modal{background:linear-gradient(145deg,rgba(22,22,42,.98),rgba(14,14,28,.98));border:1px solid rgba(0,217,255,.25);border-radius:20px;padding:26px 24px;max-width:420px;width:100%;box-shadow:0 30px 80px rgba(0,0,0,.6);color:#fff;max-height:90vh;overflow-y:auto}'
           +'.lp-room-modal h3{font-family:"Orbitron","Noto Sans KR",sans-serif;font-size:1.15em;color:#00D9FF;margin:0 0 4px;letter-spacing:.02em}'
           +'.lp-room-modal .sub{font-size:.82em;color:rgba(255,255,255,.5);margin-bottom:18px;line-height:1.5}'
           +'.lp-room-modal label{display:block;font-size:.75em;color:rgba(255,255,255,.6);margin:10px 0 4px;letter-spacing:.05em;text-transform:uppercase;font-weight:700}'
           +'.lp-room-modal input{width:100%;padding:12px 14px;border-radius:10px;border:1.5px solid rgba(255,255,255,.12);background:rgba(255,255,255,.04);color:#fff;font-family:inherit;font-size:1em;box-sizing:border-box;transition:border-color .2s}'
           +'.lp-room-modal input:focus{outline:none;border-color:#00D9FF}'
           +'.lp-room-modal .pin-input{letter-spacing:8px;text-align:center;font-family:"Orbitron",monospace;font-size:1.35em;font-weight:700}'
           /* Room-code input is alphanumeric (uppercase A-Z + digits). Keep
              the monospace/uppercase feel so the 6-char code lines up
              visually, but tighten letter-spacing vs .pin-input (8px is
              too sparse for 6 chars) and skip the font-size bump so it
              reads as different from the numeric PIN below it. */
           +'.lp-room-modal .lp-room-code-input{letter-spacing:4px;text-align:center;font-family:"Orbitron",monospace;font-size:1.15em;font-weight:700;text-transform:uppercase}'
           +'.lp-room-modal .row{display:flex;gap:10px;margin-top:18px}'
           +'.lp-room-modal .btn{flex:1;padding:12px 14px;border-radius:10px;border:0;font-family:inherit;font-weight:700;font-size:.95em;cursor:pointer;transition:all .18s}'
           +'.lp-room-modal .btn.primary{background:linear-gradient(135deg,#00D9FF,#0099CC);color:#001220}'
           +'.lp-room-modal .btn.primary:hover{filter:brightness(1.1)}'
           +'.lp-room-modal .btn.ghost{background:rgba(255,255,255,.06);color:rgba(255,255,255,.75);border:1px solid rgba(255,255,255,.1)}'
           +'.lp-room-modal .btn.ghost:hover{background:rgba(255,255,255,.12)}'
           +'.lp-room-code{font-family:"Orbitron","Noto Sans KR",sans-serif;font-size:2.2em;font-weight:900;letter-spacing:.12em;text-align:center;padding:16px;border-radius:14px;background:rgba(0,217,255,.08);border:1.5px dashed rgba(0,217,255,.35);color:#00D9FF;margin:10px 0 4px}'
           +'.lp-room-pin-display{font-family:"Orbitron",monospace;font-size:1.6em;letter-spacing:6px;text-align:center;color:#FFE66D;font-weight:700;padding:10px;margin:6px 0 12px}'
           +'.lp-room-share{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}'
           +'.lp-room-share button{flex:1;padding:9px 12px;border:0;border-radius:8px;background:rgba(255,255,255,.06);color:#fff;font-size:.82em;font-weight:700;cursor:pointer;font-family:inherit;transition:background .15s}'
           +'.lp-room-share button:hover{background:rgba(255,255,255,.14)}'
           +'.lp-room-error{color:#FF6B8B;font-size:.82em;margin-top:8px;text-align:center;min-height:1.2em}'
           /* Recent-room rejoin card. Lives at the top of showHomeJoinModal
              when lp_lastRoom is valid (24h TTL). Visually distinct from
              the manual join inputs so it reads as a shortcut, not a
              required field. */
           +'.lp-room-last-card{position:relative;margin:4px 0 14px;padding:12px 14px 12px;border-radius:12px;background:linear-gradient(145deg,rgba(0,217,255,.10),rgba(79,195,247,.06));border:1px solid rgba(0,217,255,.28);box-shadow:0 0 0 1px rgba(0,217,255,.05) inset}'
           +'.lp-room-last-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:8px}'
           +'.lp-room-last-title{font-size:.72em;color:#7ee8ff;font-weight:700;letter-spacing:.08em;text-transform:uppercase}'
           +'.lp-room-last-x{background:transparent;border:0;color:rgba(255,255,255,.5);font-size:1.25em;line-height:1;cursor:pointer;padding:0 6px;border-radius:6px}'
           +'.lp-room-last-x:hover{background:rgba(255,255,255,.08);color:#fff}'
           +'.lp-room-last-body{display:flex;flex-direction:column;gap:4px;margin-bottom:10px}'
           +'.lp-room-last-code{font-family:"Orbitron","Noto Sans KR",monospace;font-size:1.35em;font-weight:800;letter-spacing:.14em;color:#00D9FF}'
           +'.lp-room-last-meta{font-size:.78em;color:rgba(255,255,255,.65)}'
           +'.lp-room-last-go{width:100%;padding:10px 14px!important;font-size:.92em!important}'
           +'.lp-room-guest-list{margin-top:14px;padding-top:14px;border-top:1px solid rgba(255,255,255,.08)}'
           +'.lp-room-guest-list .title{font-size:.72em;color:rgba(255,255,255,.45);letter-spacing:.12em;text-transform:uppercase;font-weight:700;margin-bottom:8px;display:flex;align-items:center;gap:8px}'
           +'.lp-room-guest-list .lp-room-guest-count{display:inline-flex;align-items:center;justify-content:center;min-width:22px;padding:2px 8px;border-radius:999px;background:rgba(0,217,255,.18);color:#00D9FF;font-family:"Orbitron","Noto Sans KR",sans-serif;font-size:.95em;font-weight:800;letter-spacing:0;text-transform:none}'
           +'.lp-room-guest-list .pill{display:inline-block;padding:4px 10px;border-radius:999px;background:rgba(0,217,255,.12);color:#00D9FF;font-size:.78em;font-weight:600;margin:0 4px 4px 0}'
           +'.lp-room-guest-list .empty{font-size:.78em;color:rgba(255,255,255,.3);font-style:italic}'
           /* Cyan-tinted translucent pill — matches the original palette
              the user was already used to. Background intentionally
              light so game visuals bleed through (user feedback:
              "원래 쓰던 하늘색 테마로"). */
           +'.lp-room-status{position:fixed;top:10px;left:50%;transform:translateX(-50%);background:rgba(0,217,255,.12);border:1px solid rgba(0,217,255,.4);color:#00D9FF;padding:6px 14px;border-radius:999px;font-family:"Noto Sans KR",sans-serif;font-size:.78em;font-weight:700;z-index:9000;backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);display:flex;align-items:center;gap:8px;max-width:92vw;cursor:pointer;transition:background .2s,padding .2s,border-color .2s}'
           +'.lp-room-status:hover{background:rgba(0,217,255,.2);border-color:rgba(0,217,255,.6)}'
           +'.lp-room-status .dot{width:8px;height:8px;border-radius:50%;background:#00D9FF;animation:lpRoomPulse 1.6s ease-in-out infinite;flex-shrink:0}'
           +'@keyframes lpRoomPulse{0%,100%{opacity:.4}50%{opacity:1}}'
           +'.lp-room-status.lp-room-flash{animation:lpRoomFlash .6s ease-out}'
           +'@keyframes lpRoomFlash{0%{background:rgba(255,230,109,.4);border-color:#FFE66D;transform:translateX(-50%) scale(1.05)}100%{background:rgba(0,217,255,.12);border-color:rgba(0,217,255,.4);transform:translateX(-50%) scale(1)}}'
           /* Reconnecting state — yellow dot + border so the user can
              see the socket dropped mid-session without us throwing an
              intrusive modal. Broadcasts keep trying via Supabase\'s
              built-in reconnect; this is purely a UI hint. */
           +'.lp-room-status.lp-reconnecting{background:rgba(255,230,109,.12);border-color:rgba(255,230,109,.5);color:#FFE66D}'
           +'.lp-room-status.lp-reconnecting .dot{background:#FFE66D}'
           +'.lp-room-status.lp-reconnecting .lp-count{background:rgba(255,230,109,.22);color:#FFE66D;border-color:rgba(255,230,109,.45)}'
           +'.lp-room-status.lp-reconnecting .lp-count .lp-count-n{color:#FFE66D}'
           +'.lp-room-status .lp-caret{margin-left:6px;cursor:pointer;opacity:.7;font-weight:700}'
           +'.lp-room-status .lp-caret:hover{opacity:1}'
           /* Always-visible participant count badge. Cyan-family so it
              reads as an extension of the pill (not a stranger theme).
              Number in bold Orbitron for fast glance-recognition. */
           +'.lp-room-status .lp-count{display:inline-flex;align-items:center;gap:3px;padding:2px 8px;border-radius:999px;background:rgba(0,217,255,.22);color:#00D9FF;font-weight:900;font-variant-numeric:tabular-nums;font-size:.95em;line-height:1.2;flex-shrink:0;border:1px solid rgba(0,217,255,.35)}'
           +'.lp-room-status .lp-count .lp-count-n{font-family:"Orbitron","Noto Sans KR",sans-serif;font-size:1.05em;color:#FFE66D}'
           /* Collapsed (mobile-default) state — strip everything except
              the pulse dot and the count badge so the pill is the size
              of a finger tap. Same cyan family as expanded. */
           +'.lp-room-status.lp-collapsed{padding:4px 9px;background:rgba(0,217,255,.1);border-color:rgba(0,217,255,.3);font-size:.7em;gap:5px}'
           +'.lp-room-status.lp-collapsed:hover{background:rgba(0,217,255,.18);border-color:rgba(0,217,255,.5)}'
           +'.lp-room-status.lp-collapsed .lp-room-main,'
           +'.lp-room-status.lp-collapsed .lp-caret,'
           +'.lp-room-status.lp-collapsed .x{display:none}'
           /* Expandable host-side guest list panel, pinned just under the
              status pill. Scrollable so a packed room with 30+ spectators
              doesn\'t push the toolbar off-screen. */
           +'.lp-room-guest-panel{position:fixed;top:48px;left:50%;transform:translateX(-50%);background:rgba(14,14,28,.98);border:1px solid rgba(0,217,255,.3);color:#fff;border-radius:12px;padding:10px 14px;font-family:"Noto Sans KR",sans-serif;font-size:.82em;z-index:8999;max-width:92vw;min-width:220px;max-height:55vh;overflow:auto;box-shadow:0 16px 40px rgba(0,0,0,.55);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px)}'
           +'.lp-room-guest-panel .title{color:#00D9FF;font-size:.78em;letter-spacing:.08em;text-transform:uppercase;margin-bottom:8px;font-weight:700}'
           +'.lp-room-guest-panel .lock-note{color:#FFE66D;font-size:.82em;margin-bottom:8px;padding:6px 8px;border-radius:6px;background:rgba(255,230,109,.08);border:1px solid rgba(255,230,109,.25)}'
           +'.lp-room-guest-panel .empty{color:rgba(255,255,255,.45);font-style:italic}'
           +'.lp-room-guest-panel .rows{display:flex;flex-direction:column;gap:4px}'
           +'.lp-room-guest-panel .row{display:flex;justify-content:space-between;align-items:center;padding:6px 10px;border-radius:8px;background:rgba(255,255,255,.04)}'
           +'.lp-room-guest-panel .row .nick{font-weight:700;display:inline-flex;align-items:center;gap:6px}'
           +'.lp-room-guest-panel .roster-name{min-width:0;overflow-wrap:anywhere}.lp-room-guest-panel .account-tag{display:block;font-size:.82em;color:#afd5dc}'
           /* Verified-user badge — a subtle cyan dot with a check next
              to the nickname. Distinguishes logged-in registered
              accounts from nickname-only drop-ins. Kept understated
              on purpose (no gold or sparkles) so the room doesn't
              feel class-segregated. */
           +'.lp-room-guest-panel .row .verified-badge{display:inline-flex;align-items:center;justify-content:center;width:14px;height:14px;border-radius:50%;background:rgba(0,217,255,.2);color:#00D9FF;font-size:.68em;font-weight:900;border:1px solid rgba(0,217,255,.5)}'
           +'.lp-room-guest-panel .row .guest-tag{font-size:.7em;color:rgba(255,255,255,.35);font-weight:500;margin-left:4px;font-style:italic}'
           /* Add-friend shortcut button on roster rows. Appears only
              for authed peers we\'re not already friends with. Small
              and understated so it doesn\'t clutter a busy room. */
           +'.lp-room-guest-panel .row .add-fr-btn{margin-left:6px;padding:3px 8px;border-radius:999px;border:1px solid rgba(0,217,255,.35);background:rgba(0,217,255,.1);color:#00D9FF;font-family:inherit;font-size:.78em;font-weight:700;cursor:pointer;transition:background .15s,border-color .15s,transform .12s;line-height:1.2;white-space:nowrap}'
           +'.lp-room-guest-panel .row .add-fr-btn:hover{background:rgba(0,217,255,.22);border-color:rgba(0,217,255,.6);transform:translateY(-1px)}'
           +'.lp-room-guest-panel .row .add-fr-btn.pending{background:rgba(255,230,109,.08);border-color:rgba(255,230,109,.35);color:#FFE66D;cursor:default}'
           +'.lp-room-guest-panel .row .add-fr-btn.friend{background:rgba(0,217,138,.1);border-color:rgba(0,217,138,.4);color:#00D98A;cursor:default}'
           +'.lp-room-guest-panel .row .add-fr-btn.err{background:rgba(255,51,102,.1);border-color:rgba(255,51,102,.35);color:#FF6B8B;cursor:default}'
           +'.lp-room-guest-panel .row .t{opacity:.5;font-size:.84em;font-variant-numeric:tabular-nums}'
           /* Pagination controls for host-side list (20/page) */
           +'.lp-room-guest-panel .pager{display:flex;align-items:center;justify-content:space-between;margin-top:10px;padding-top:8px;border-top:1px solid rgba(0,217,255,.15);font-size:.78em}'
           +'.lp-room-guest-panel .pager button{padding:4px 12px;border-radius:8px;border:1px solid rgba(0,217,255,.35);background:rgba(0,217,255,.1);color:#00D9FF;font-family:inherit;font-weight:700;cursor:pointer;transition:background .15s}'
           +'.lp-room-guest-panel .pager button:hover:not(:disabled){background:rgba(0,217,255,.2)}'
           +'.lp-room-guest-panel .pager button:disabled{opacity:.3;cursor:not-allowed}'
           +'.lp-room-guest-panel .pager .page-num{font-family:"Orbitron","Noto Sans KR",sans-serif;color:rgba(255,255,255,.65);font-variant-numeric:tabular-nums}'
           /* Overflow hint for guest-side list (12-cap). Sits below the
              visible rows in the same card, kept muted. */
           +'.lp-room-guest-panel .more{padding:6px 10px;font-size:.85em;color:rgba(0,217,255,.7);text-align:center;font-style:italic;margin-top:4px;border-top:1px dashed rgba(0,217,255,.15);padding-top:8px}'
           /* Join/leave toast — tiny banner that drops in near the status
              pill so the host notices a new spectator. */
           +'.lp-room-join-toast{position:fixed;top:52px;left:50%;transform:translate(-50%,0);background:rgba(0,217,255,.95);color:#001220;font-family:"Noto Sans KR",sans-serif;font-weight:700;font-size:.82em;padding:8px 16px;border-radius:999px;z-index:9100;box-shadow:0 6px 20px rgba(0,217,255,.35);animation:lpRoomToastIn .3s ease}'
           +'.lp-room-join-toast.leave{background:rgba(255,107,139,.95);color:#1a0004;box-shadow:0 6px 20px rgba(255,107,139,.35)}'
           +'.lp-room-join-toast.out{opacity:0;transform:translate(-50%,-10px);transition:opacity .6s,transform .6s}'
           +'@keyframes lpRoomToastIn{from{opacity:0;transform:translate(-50%,-10px)}to{opacity:1;transform:translate(-50%,0)}}'
           /* "This room is live in another tab" offer (tryResumeHost). */
           +'.lp-room-foreign{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:9120;max-width:min(92vw,380px);width:max-content;background:rgba(14,14,28,.97);border:1px solid rgba(0,217,255,.4);border-radius:14px;padding:12px 14px;color:#fff;font-family:"Noto Sans KR",sans-serif;font-size:.84em;box-shadow:0 14px 36px rgba(0,0,0,.5);animation:lpRoomToastIn .3s ease}'
           +'.lp-room-foreign-t{line-height:1.45;margin-bottom:10px}'
           +'.lp-room-foreign-row{display:flex;gap:8px}'
           +'.lp-room-foreign-row button{flex:1;padding:8px 12px;border-radius:9px;font-family:inherit;font-weight:700;font-size:.95em;cursor:pointer;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.06);color:rgba(255,255,255,.8)}'
           +'.lp-room-foreign-row .lp-room-foreign-join{background:linear-gradient(135deg,#00D9FF,#0099CC);color:#001220;border:0}'
           +'.lp-room-status .x{margin-left:6px;cursor:pointer;opacity:.5;font-weight:700}'
           +'.lp-room-status .x:hover{opacity:1}'
           /* QR in share modal */
           +'.lp-room-qr-wrap{position:relative;margin:14px auto 6px;max-width:220px}'
           +'.lp-room-qr{width:100%;aspect-ratio:1/1;display:flex;align-items:center;justify-content:center;border-radius:12px;overflow:hidden;background:rgba(255,255,255,.03);border:1px solid rgba(255,255,255,.08);min-height:220px}'
           +'.lp-room-qr-big{position:static;display:block;margin:10px auto 0;padding:7px 14px;border-radius:8px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.06);color:#fff;font-family:inherit;font-size:.78em;font-weight:700;cursor:pointer;transition:background .2s;top:auto;right:auto;bottom:auto;left:auto}'
           +'.lp-room-qr-big:hover{background:rgba(255,255,255,.14)}'
           /* Fullscreen QR overlay */
           +'.lp-room-qr-full{position:fixed;inset:0;background:rgba(5,5,15,.97);z-index:9800;display:flex;align-items:center;justify-content:center;flex-direction:column;padding:24px;font-family:"Noto Sans KR",sans-serif;color:#fff;animation:lpQrFadeIn .25s ease}'
           +'@keyframes lpQrFadeIn{from{opacity:0}to{opacity:1}}'
           +'.lp-room-qr-close{position:absolute;top:16px;right:20px;width:44px;height:44px;border-radius:50%;border:0;background:rgba(255,255,255,.08);color:#fff;font-size:1.5em;line-height:1;cursor:pointer;transition:background .2s}'
           +'.lp-room-qr-close:hover{background:rgba(255,255,255,.15)}'
           +'.lp-room-qr-inner{display:flex;flex-direction:column;align-items:center;gap:18px;max-width:560px;width:100%}'
           +'.lp-room-qr-label{font-family:"Orbitron","Noto Sans KR",sans-serif;font-size:1.2em;font-weight:700;color:#00D9FF;letter-spacing:.02em;text-align:center}'
           +'.lp-room-qr-big-canvas{width:min(75vmin,480px);height:min(75vmin,480px);display:flex;align-items:center;justify-content:center;background:#fff;border-radius:20px;padding:20px;box-shadow:0 30px 80px rgba(0,217,255,.25)}'
           +'.lp-room-qr-big-canvas img{width:100%;height:auto;max-width:100%;display:block}'
           +'.lp-room-qr-footer{text-align:center;width:100%}'
           +'.lp-room-qr-enter{font-size:.85em;color:rgba(255,255,255,.55);letter-spacing:.04em;margin-bottom:10px}'
           +'.lp-room-qr-codes{display:flex;flex-wrap:wrap;gap:10px 22px;justify-content:center;font-family:"Orbitron","Noto Sans KR",sans-serif;align-items:baseline}'
           +'.lp-room-qr-codes .lbl{font-size:.72em;color:rgba(255,255,255,.45);letter-spacing:.14em;font-weight:700;text-transform:uppercase}'
           +'.lp-room-qr-codes .val{font-size:1.9em;font-weight:900;letter-spacing:.1em;color:#fff}'
           +'.lp-room-qr-codes .val.pin{color:#FFE66D}'
           +'@media(max-width:500px){.lp-room-qr-codes .val{font-size:1.4em}.lp-room-qr-label{font-size:1em}}'
           /* Game-picker grid — replaces the single "Start" button when
              the host arrives via the home flow (fromHome=true). Lets the
              host wait for guests to join, then choose a game without a
              pre-selected default. Same 4-col grid + cyan tile language
              as the lpMultiplayer panel switcher so the host sees a
              consistent visual when they switch games later in-session. */
           +'.lp-room-game-picker{margin:14px 0 4px;padding-top:14px;border-top:1px solid rgba(0,217,255,.18)}'
           +'.lp-room-pick-label{font-size:.92em;font-weight:800;color:#00D9FF;margin-bottom:10px;letter-spacing:.04em;text-shadow:0 0 8px rgba(0,217,255,.3);text-align:center}'
           +'.lp-room-game-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}'
           +'.lp-room-game-btn{background:rgba(79,195,247,.12);border:1px solid rgba(79,195,247,.32);'
           +'  color:#E1F5FE;border-radius:12px;padding:12px 4px 9px;font-size:11.5px;font-weight:700;'
           +'  cursor:pointer;transition:all .15s ease;display:flex;flex-direction:column;'
           +'  align-items:center;gap:5px;line-height:1.1;font-family:inherit}'
           +'.lp-room-game-btn:hover:not([disabled]){background:rgba(79,195,247,.28);border-color:#4FC3F7;'
           +'  box-shadow:0 0 12px rgba(79,195,247,.35);transform:translateY(-1px)}'
           +'.lp-room-game-btn:active{transform:scale(.96)}'
           +'.lp-room-game-btn[disabled]{opacity:.4;cursor:not-allowed}'
           +'.lp-room-game-btn.transiting{background:rgba(79,195,247,.45);border-color:#4FC3F7;'
           +'  box-shadow:0 0 14px rgba(79,195,247,.55);animation:lpRoomPulse 1.1s infinite}'
           +'.lp-room-game-emoji{font-size:24px;line-height:1}'
           +'@media(max-width:520px){.lp-room-game-grid{grid-template-columns:repeat(4,1fr);gap:6px}.lp-room-game-emoji{font-size:21px}.lp-room-game-btn{padding:10px 2px 7px;font-size:10.5px}}';
        document.head.appendChild(s);
    }

    function closeBackdrop(){
        const bd=document.getElementById('lpRoomBackdrop');
        if(bd)bd.remove();
    }

    function mountBackdrop(innerHtml){
        closeBackdrop();
        injectStyles();
        const bd=document.createElement('div');
        bd.id='lpRoomBackdrop';
        bd.className='lp-room-backdrop';
        bd.innerHTML='<div class="lp-room-modal">'+innerHtml+'</div>';
        document.body.appendChild(bd);
        return bd;
    }

    /* Host creation modal: auto-generates a 4-digit PIN (matching the
       Quiz flow) and goes straight to the share screen that displays
       the generated room code, PIN, and one-tap copy/share. Calls
       onCreated(roomObj) as soon as the channel is live. */
    function showHostModal(opts){
        opts=opts||{};
        /* Game-page hosts (Create Room button on /games/<id>/) pass
           their own gameId. Home-page hosts (fromHome=true) get the
           special 'lobby' gameId so any guest who joins via the home
           modal lands on /lobby/ — a passive "waiting for host to
           pick a game" page — rather than seeing the roulette setup
           by accident. The host's modal here renders the picker grid
           which transferTo's everyone into the chosen game when ready. */
        const gameId=opts.gameId||(opts.fromHome?'lobby':'roulette');
        const hostName=opts.hostName||'Host';
        const pin=opts.pin||String(Math.floor(1000+Math.random()*9000));

        mountBackdrop(
            '<h3>'+_t('👥 같이 보기 방 만들기','👥 Create Watch-Together Room')+'</h3>'
           +'<div class="sub" id="lpRoomErr">'+_t('방 연결 중…','Connecting…')+'</div>'
        );
        const err=document.getElementById('lpRoomErr');

        (async function doCreate(){
            try{
                const room=await hostCreate({gameId:gameId,pin:pin,hostName:hostName});
                /* Fire onCreated as soon as the channel is live, before the
                   share modal shows. Games hook this to register their
                   snapshot provider and start live config broadcasting, so
                   any guest that joins via QR while the modal is still up
                   immediately sees the host's setup instead of defaults. */
                if(opts.onCreated)try{opts.onCreated(room)}catch(_){}
                showHostShare(room,opts);
            }catch(e){
                if(err)err.textContent=_t('연결 실패. 다시 시도해주세요','Connection failed. Try again');
            }
        })();
    }

    /* QR library loader — lazy load on first host-share view.
       Using qrcode-generator (qrcode.js by Kazuhiko Arase): pure JS,
       ~12KB, no dependencies, hundreds of millions of deploys, renders
       into an <img> with data URL so there's no canvas permission prompt
       on mobile Safari. */
    function _loadQrLib(){
        if(window.qrcode)return Promise.resolve();
        if(window._lpQrPromise)return window._lpQrPromise;
        window._lpQrPromise=new Promise(function(resolve,reject){
            const s=document.createElement('script');
            s.src='https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.min.js';
            s.onload=resolve;
            s.onerror=reject;
            document.head.appendChild(s);
        });
        return window._lpQrPromise;
    }
    function _renderQr(container,text,sizePx){
        _loadQrLib().then(function(){
            try{
                const qr=qrcode(0,'M'); /* type auto, error correction M (15%) */
                qr.addData(text);
                qr.make();
                const cell=Math.max(3,Math.floor(sizePx/(qr.getModuleCount()+4)));
                container.innerHTML=qr.createImgTag(cell,cell*2);
                const img=container.querySelector('img');
                if(img){img.alt='Room QR';img.style.cssText='display:block;width:100%;max-width:'+sizePx+'px;height:auto;border-radius:8px;background:#fff;padding:'+(cell*2)+'px;box-sizing:border-box'}
            }catch(e){container.innerHTML='<div style="color:rgba(255,255,255,.4);font-size:.75em">QR unavailable</div>'}
        }).catch(function(){container.innerHTML='<div style="color:rgba(255,255,255,.4);font-size:.75em">QR library failed</div>'});
    }

    /* Game catalogue used by the home-flow picker grid. Order mirrors
       the home-page priority (룰렛·사다리 먼저). Kept inline here rather
       than imported from lpMultiplayer.js because that module isn't
       guaranteed to load in time on the home page. */
    const _LP_PICKER_GAMES=[
        {id:'roulette',  ko:'룰렛',    en:'Roulette', emoji:'🎯', path:'/games/roulette/'},
        {id:'ladder',    ko:'사다리',  en:'Ladder',   emoji:'🪜', path:'/games/ladder/'},
        {id:'team',      ko:'팀뽑기',  en:'Teams',    emoji:'👥', path:'/games/team/'},
        {id:'lotto',     ko:'로또',    en:'Lotto',    emoji:'🎰', path:'/games/lotto/'},
        {id:'bingo',     ko:'빙고',    en:'Bingo',    emoji:'🎱', path:'/games/bingo/'},
        {id:'car-racing',ko:'레이싱',  en:'Racing',   emoji:'🏎️', path:'/games/car-racing/'},
        {id:'quiz',      ko:'퀴즈',    en:'Quiz',     emoji:'🎓', path:'/games/quiz/'}
    ];
    function _renderPickerGridHtml(){
        const lang=(localStorage.getItem('luckyplz_lang')||'en').toLowerCase().split('-')[0];
        const ko=lang==='ko';
        const tiles=_LP_PICKER_GAMES.map(function(g){
            const lbl=ko?g.ko:g.en;
            return '<button type="button" class="lp-room-game-btn" data-path="'+g.path+'" data-id="'+g.id+'">'
                +'<span class="lp-room-game-emoji">'+g.emoji+'</span>'
                +'<span>'+escapeHtml(lbl)+'</span>'
            +'</button>';
        }).join('');
        return '<div class="lp-room-game-picker">'
            +'<div class="lp-room-pick-label">'+_t('▼ 시작할 게임을 선택하세요','▼ Pick a game to start')+'</div>'
            +'<div class="lp-room-game-grid">'+tiles+'</div>'
        +'</div>';
    }

    function showHostShare(room,opts){
        opts=opts||{};
        const url=room.shareUrl();
        /* Home-flow: render the game-picker grid in place of the single
           "Start" button. No game is pre-selected — the host waits for
           guests, then picks. Game pages (NOT fromHome) keep the simple
           "Start!" button since their game is implicit. */
        const pickerHtml=opts.fromHome?_renderPickerGridHtml():'';
        const footerHtml=opts.fromHome
            ?'<div class="row" style="margin-top:14px"><button class="btn ghost" id="lpRoomEnd" style="flex:1">'+_t('방 닫기','End Room')+'</button></div>'
            :'<div class="row"><button class="btn ghost" id="lpRoomEnd">'+_t('방 닫기','End Room')+'</button>'
              +'<button class="btn primary" id="lpRoomStart">'+_t('시작!','Start!')+'</button></div>';
        mountBackdrop(
            '<h3>'+_t('👥 방 생성 완료','👥 Room Created')+'</h3>'
           +'<div class="sub">'+_t('카메라로 QR을 찍거나 링크를 공유하세요. 4자리 비밀번호도 같이 알려줘야 합니다.','Scan the QR with a camera, or share the link. Don\'t forget to share the 4-digit PIN too.')+'</div>'
           +'<div class="lp-room-qr-wrap">'
           +  '<div class="lp-room-qr" id="lpRoomQr"></div>'
           +  '<button class="lp-room-qr-big" id="lpRoomQrBig" type="button" title="Big QR">⛶ '+_t('큰 QR 보기','Fullscreen')+'</button>'
           +'</div>'
           +'<label>'+_t('방 코드','Room Code')+'</label>'
           +'<div class="lp-room-code">'+room.code+'</div>'
           +'<label>'+_t('비밀번호','PIN')+'</label>'
           +'<div class="lp-room-pin-display">'+room.pin.split('').join(' ')+'</div>'
           +'<label>'+_t('공유 링크','Invite Link')+'</label>'
           +'<input id="lpRoomUrl" readonly value="'+url+'" style="font-size:.82em">'
           +'<div class="lp-room-share">'
           +'<button id="lpRoomCopy">📋 '+_t('링크 복사','Copy Link')+'</button>'
           +'<button id="lpRoomKakao">💬 '+_t('카톡/메신저','Kakao/Chat')+'</button>'
           +(typeof window.lpOpenFriends==='function'?'<button id="lpRoomFriends">'+_t('친구 목록','Friends')+'</button>':'')
           +'</div>'
           +'<div class="lp-room-guest-list" id="lpRoomGuests"><div class="title">'+_t('접속자','Guests')+' <span class="lp-room-guest-count" id="lpRoomGuestCount">0</span></div><div class="empty" id="lpRoomGuestsBody">'+_t('아직 아무도 없음 · 친구 기다리는 중…','No one yet — waiting for friends…')+'</div></div>'
           +pickerHtml
           +footerHtml
        );
        _renderQr(document.getElementById('lpRoomQr'),url,220);
        const qrBigBtn=document.getElementById('lpRoomQrBig');
        if(qrBigBtn)qrBigBtn.addEventListener('click',function(){showQrFullscreen(room,url,opts)});
        const friendPicker=document.getElementById('lpRoomFriends');
        if(friendPicker)friendPicker.addEventListener('click',function(){window.lpOpenFriends()});
        const lobbyFriends=Object.create(null);

        function renderGuests(){
            const body=document.getElementById('lpRoomGuestsBody');
            if(!body)return;
            const gs=room.guests();
            const cnt=document.getElementById('lpRoomGuestCount');
            if(cnt)cnt.textContent=_t(gs.length+'명',String(gs.length));
            if(!gs.length){
                body.className='empty';
                body.textContent=_t('아직 아무도 없음 · 친구 기다리는 중…','No one yet — waiting for friends…');
            }else{
                body.className='';
                const lang=_t('ko','en');
                body.innerHTML=gs.map(function(g){
                    return '<span class="pill">'+escapeHtml(g.nickname)+' '+_lpAddFriendBtnHtml(g.authed,g.authedName,null,lobbyFriends,lang)+'</span>';
                }).join('');
                body.querySelectorAll('.add-fr-btn.active').forEach(function(button){
                    button.addEventListener('click',function(){_lpHandleAddFriendClick(button,lobbyFriends,renderGuests,lang)});
                });
            }
        }
        room.onGuestJoin(renderGuests);
        room.onGuestLeave(renderGuests);
        room.onGuestPresence(renderGuests);
        renderGuests();

        const shareText=_t(
            '👥 Lucky Please 같이 보기\n방 코드: '+room.code+'\n비밀번호: '+room.pin+'\n'+url,
            '👥 Lucky Please Watch Together\nRoom: '+room.code+'\nPIN: '+room.pin+'\n'+url
        );

        document.getElementById('lpRoomCopy').addEventListener('click',function(){
            (navigator.clipboard&&navigator.clipboard.writeText?navigator.clipboard.writeText(shareText):Promise.reject()).catch(function(){
                const ta=document.createElement('textarea');ta.value=shareText;document.body.appendChild(ta);ta.select();try{document.execCommand('copy')}catch(e){}document.body.removeChild(ta);
            });
            const btn=this;const orig=btn.textContent;btn.textContent='✅ '+_t('복사됨','Copied');setTimeout(function(){btn.textContent=orig},1500);
        });
        document.getElementById('lpRoomKakao').addEventListener('click',function(){
            if(window.LpShare&&window.LpShare.kakao){
                window.LpShare.kakao(shareText,url);
            }else if(navigator.share){
                navigator.share({title:document.title,text:shareText,url:url}).catch(function(){});
            }
        });
        document.getElementById('lpRoomEnd').addEventListener('click',function(){
            room.close();
            closeBackdrop();
            if(opts.onCancel)opts.onCancel();
        });
        if(opts.fromHome){
            /* Each picker tile is its own start button. Lock + transferTo
               mirrors the in-game lpMultiplayer panel switcher so a guest
               arriving via QR mid-pick gets reason:'locked' on the OLD room
               (the new room they land on is fresh + unlocked, so they can
               still join after the navigation completes). The visible
               "transiting" pulse gives the host immediate feedback that
               their tap registered before the page unloads ~600ms later. */
            const tiles=document.querySelectorAll('.lp-room-game-btn');
            tiles.forEach(function(btn){
                btn.addEventListener('click',function(){
                    if(btn.disabled)return;
                    /* Disable siblings so a frantic double-tap on a slow
                       phone can't queue two transferTo calls. */
                    tiles.forEach(function(b){b.disabled=true});
                    btn.classList.add('transiting');
                    try{if(room.lock&&!room.isLocked())room.lock()}catch(_){}
                    try{room.transferTo(btn.getAttribute('data-path'))}
                    catch(_){
                        /* If transferTo throws synchronously, restore the
                           buttons so the user can retry. */
                        tiles.forEach(function(b){b.disabled=false});
                        btn.classList.remove('transiting');
                    }
                });
            });
        }else{
            const startBtn=document.getElementById('lpRoomStart');
            if(startBtn)startBtn.addEventListener('click',function(){
                closeBackdrop();
                showHostStatus(room);
                if(opts.onReady)opts.onReady(room);
            });
        }
    }

    /* Fullscreen QR overlay — event hosts display this on a big screen /
       projector so attendees scan with their phone camera. Tap / ESC to
       close. Shows the room code + PIN underneath so audience can enter
       manually if they prefer. */
    function showQrFullscreen(room,url,opts){
        injectStyles();
        const prev=document.getElementById('lpRoomBackdrop');
        if(prev)prev.remove();
        const overlay=document.createElement('div');
        overlay.id='lpRoomQrFull';
        overlay.className='lp-room-qr-full';
        const lang=(localStorage.getItem('luckyplz_lang')||'en').toLowerCase().split('-')[0];
        const scanLabel=lang==='ko'?'📷 카메라로 QR을 찍으세요':(lang==='ja'?'📷 QRをスキャン':(lang==='zh'?'📷 用相机扫描':'📷 Scan with your camera'));
        const enterLabel=lang==='ko'?'직접 입력':(lang==='ja'?'手動で入力':(lang==='zh'?'手动输入':'Or enter manually'));
        const closeLabel=lang==='ko'?'닫기':(lang==='ja'?'閉じる':(lang==='zh'?'关闭':'Close'));
        overlay.innerHTML=
            '<button class="lp-room-qr-close" id="lpRoomQrClose" aria-label="'+closeLabel+'">×</button>'
           +'<div class="lp-room-qr-inner">'
           +'  <div class="lp-room-qr-label">'+scanLabel+'</div>'
           +'  <div class="lp-room-qr-big-canvas" id="lpRoomQrBigCanvas"></div>'
           +'  <div class="lp-room-qr-footer">'
           +'    <div class="lp-room-qr-enter">'+enterLabel+'</div>'
           +'    <div class="lp-room-qr-codes"><span class="lbl">Room</span><span class="val">'+room.code+'</span><span class="lbl">PIN</span><span class="val pin">'+room.pin+'</span></div>'
           +'  </div>'
           +'</div>';
        document.body.appendChild(overlay);
        /* Render QR at big size — 400px target but lets CSS scale down */
        _renderQr(document.getElementById('lpRoomQrBigCanvas'),url,400);
        /* opts 를 그대로 되돌려줘야 한다 — {} 로 복귀하면 onReady/fromHome 이
           사라져 "시작!" 이 게임 배선 없이 돌고 홈 게임 피커도 없어진다. */
        function close(){overlay.remove();document.removeEventListener('keydown',onKey);showHostShare(room,opts||{})}
        function onKey(e){if(e.key==='Escape')close()}
        document.addEventListener('keydown',onKey);
        document.getElementById('lpRoomQrClose').addEventListener('click',close);
        overlay.addEventListener('click',function(e){if(e.target===overlay)close()});
    }

    function showHostStatus(room){
        closeBackdrop();
        injectStyles();
        let bar=document.getElementById('lpRoomStatus');
        if(bar)bar.remove();
        bar=document.createElement('div');
        bar.id='lpRoomStatus';
        bar.className='lp-room-status';
        const lang=(localStorage.getItem('luckyplz_lang')||'en').toLowerCase().split('-')[0];

        function refresh(){
            const gs=room.guests();
            const count=gs.length;
            const total=count+1; /* +1 for the host themselves */
            const lockFlag=room.isLocked&&room.isLocked()?' 🔒':'';
            const reconn=(typeof room.connectionStatus==='function'&&room.connectionStatus()==='reconnecting');
            const reconLbl=reconn?(lang==='ko'?' · 🔌재연결 중':' · 🔌reconnecting'):'';
            const mainLbl=lang==='ko'?`👥 ${room.code}${lockFlag} · 방장${reconLbl}`:`👥 ${room.code}${lockFlag} · host${reconLbl}`;
            const caret=count>0?'<span class="lp-caret" id="lpRoomStatusCaret" title="'+(lang==='ko'?'접속자 목록':'Guest list')+'">▾</span>':'';
            /* Count badge is ALWAYS visible (even when the pill is
               collapsed to its minimum footprint on mobile) so both
               host and guests can glance at participant count at any
               time. */
            bar.innerHTML='<span class="dot"></span>'
                +'<span class="lp-count" title="'+(lang==='ko'?'접속 인원':'Participants')+'">👥<span class="lp-count-n">'+total+'</span></span>'
                +'<span class="lp-room-main">'+mainLbl+caret+'</span>'
                +'<span class="x" id="lpRoomStatusX" title="'+(lang==='ko'?'방 닫기':'End room')+'">×</span>';
            const x=document.getElementById('lpRoomStatusX');
            if(x)x.addEventListener('click',function(e){e.stopPropagation();room.close();bar.remove();const panel=document.getElementById('lpRoomGuestPanel');if(panel)panel.remove()});
            const c=document.getElementById('lpRoomStatusCaret');
            if(c)c.addEventListener('click',function(e){e.stopPropagation();toggleGuestPanel()});
            /* Auto-refresh the expanded list if it's open. */
            if(document.getElementById('lpRoomGuestPanel'))renderGuestPanel();
        }

        /* Pagination state — survives re-renders of the panel (new
           joiners, refresh triggers) so the host stays on the same
           page while scrolling through a large room. */
        let guestPageIdx=0;
        const GUEST_PAGE_SIZE=20;
        /* Cache of my current friend relationships keyed by the
           friend's BattleTag or legacy nickname (lowercase). Populated on panel open
           and after each add-friend click so the ＋ button shows
           the right state for everyone in the room without having
           to look up user_ids. */
        let friendStates={};
        let myAuthedName=null;
        async function refreshFriendState(){
            if(typeof window.LpSocial==='undefined')return;
            try{
                const r=await window.LpSocial.getFriends();
                if(!r.ok)return;
                friendStates={};
                r.rows.forEach(function(f){
                    friendStates[(f.battle_tag||f.nickname||'').toLowerCase()]=f.direction;
                });
                if(typeof window.ensureProfile==='function'){
                    const s=await window.ensureProfile();
                    myAuthedName=(s&&s.profile&&(s.profile.battle_tag||s.profile.nickname))||null;
                }
            }catch(_){}
        }
        function toggleGuestPanel(){
            const existing=document.getElementById('lpRoomGuestPanel');
            if(existing){existing.remove();return}
            const panel=document.createElement('div');
            panel.id='lpRoomGuestPanel';
            panel.className='lp-room-guest-panel';
            document.body.appendChild(panel);
            guestPageIdx=0; /* fresh panel starts at page 1 */
            renderGuestPanel();
            /* Re-render once friend state arrives so ＋ buttons flip
               to "Friend" / "Pending" for existing relationships. */
            refreshFriendState().then(renderGuestPanel);
        }
        function renderGuestPanel(){
            const panel=document.getElementById('lpRoomGuestPanel');
            if(!panel)return;
            /* Sort by nickname ascending (locale-aware) so the host can
               find a name predictably as the room fills. Empty/undefined
               names sink to the bottom. */
            const gs=room.guests().slice().sort(function(a,b){
                const na=(a.nickname||'').toLowerCase();
                const nb=(b.nickname||'').toLowerCase();
                if(!na&&nb)return 1;
                if(na&&!nb)return -1;
                return na.localeCompare(nb);
            });
            const title=lang==='ko'?'👀 접속자 ('+gs.length+'명)':'👀 Guests ('+gs.length+')';
            const lockNote=(room.isLocked&&room.isLocked())?(lang==='ko'?'<div class="lock-note">🔒 게임 시작됨 — 추가 참가 차단</div>':'<div class="lock-note">🔒 Game started — no new joiners</div>'):'';
            if(!gs.length){
                panel.innerHTML='<div class="title">'+title+'</div>'+lockNote+'<div class="empty">'+(lang==='ko'?'아직 접속자가 없어요':'No guests yet')+'</div>';
                return;
            }
            /* Paginate 20 per page. Clamp page index if guests left and
               the list shrunk below the current page. */
            const totalPages=Math.max(1,Math.ceil(gs.length/GUEST_PAGE_SIZE));
            if(guestPageIdx>=totalPages)guestPageIdx=totalPages-1;
            const start=guestPageIdx*GUEST_PAGE_SIZE;
            const slice=gs.slice(start,start+GUEST_PAGE_SIZE);
            const rows=slice.map(function(g){
                const when=new Date(g.joinedAt);
                const hh=String(when.getHours()).padStart(2,'0');
                const mm=String(when.getMinutes()).padStart(2,'0');
                const guestTag=g.authed?'':'<span class="guest-tag">'+(lang==='ko'?'게스트':'guest')+'</span>';
                const addBtn=_lpAddFriendBtnHtml(g.authed,g.authedName,myAuthedName,friendStates,lang);
                return '<div class="row">'+_lpRosterName(escapeHtml(g.nickname)+guestTag,g.authed&&g.authedName)+addBtn+'<span class="t">'+hh+':'+mm+'</span></div>';
            }).join('');
            /* Pager only renders when there's >1 page. Single-page rooms
               (most typical 2-10 user parties) skip the chrome entirely. */
            const pager=totalPages>1
                ?'<div class="pager">'
                    +'<button type="button" id="lpGuestPagePrev"'+(guestPageIdx===0?' disabled':'')+'>◀</button>'
                    +'<span class="page-num">'+(guestPageIdx+1)+' / '+totalPages+'</span>'
                    +'<button type="button" id="lpGuestPageNext"'+(guestPageIdx>=totalPages-1?' disabled':'')+'>▶</button>'
                +'</div>'
                :'';
            panel.innerHTML='<div class="title">'+title+'</div>'+lockNote+'<div class="rows">'+rows+'</div>'+pager;
            const prev=document.getElementById('lpGuestPagePrev');
            if(prev)prev.addEventListener('click',function(e){e.stopPropagation();guestPageIdx=Math.max(0,guestPageIdx-1);renderGuestPanel()});
            const next=document.getElementById('lpGuestPageNext');
            if(next)next.addEventListener('click',function(e){e.stopPropagation();guestPageIdx=Math.min(totalPages-1,guestPageIdx+1);renderGuestPanel()});
            /* Wire ＋ friend buttons via delegation — one listener for
               the whole panel handles pagination transitions cleanly. */
            panel.querySelectorAll('.add-fr-btn.active').forEach(function(btn){
                btn.addEventListener('click',function(e){
                    e.stopPropagation();
                    _lpHandleAddFriendClick(btn,friendStates,renderGuestPanel,lang);
                });
            });
        }

        refresh();
        /* Wire connection-status → status pill CSS so the host notices
           when the socket drops mid-session. On reconnect, the CSS
           class is removed and the pill reverts to cyan. */
        if(typeof room.onStatusChange==='function'){
            room.onStatusChange(function(s){
                if(s==='reconnecting')bar.classList.add('lp-reconnecting');
                else bar.classList.remove('lp-reconnecting');
                refresh();
            });
        }
        room.onGuestJoin(function(info){
            refresh();
            /* Brief toast-like inline announcement so the host notices a
               new joiner even when the list is collapsed. */
            const who=(info&&info.nickname)||(lang==='ko'?'새 접속자':'new guest');
            if(info&&info.rejoin)_lpStackedToast((lang==='ko'?'🔌 ':'')+who+(lang==='ko'?' 님 다시 연결':' reconnected'));
            else _lpStackedToast((lang==='ko'?'➕ ':'')+who+(lang==='ko'?' 님 입장':' joined'));
        });
        room.onGuestLeave(function(info){
            refresh();
            const who=(info&&info.nickname)||(lang==='ko'?'접속자':'guest');
            if(info&&info.reason==='stale')_lpStackedToast((lang==='ko'?'🔌 ':'')+who+(lang==='ko'?' 님 연결 끊김':' disconnected'),'leave');
            else _lpStackedToast((lang==='ko'?'➖ ':'')+who+(lang==='ko'?' 님 나감':' left'),'leave');
        });
        document.body.appendChild(bar);
        /* Mobile default = collapsed. Users can tap the pill to expand
           into full code/list/controls. Desktop stays expanded since
           screen real-estate is plentiful. */
        if(window.matchMedia&&window.matchMedia('(max-width:700px)').matches){
            bar.classList.add('lp-collapsed');
        }
        /* Whole-pill tap toggles collapse + guest list. Clicks on × or
           the explicit caret still work because those handlers
           stopPropagation. */
        bar.addEventListener('click',function(){
            const wasCollapsed=bar.classList.contains('lp-collapsed');
            if(wasCollapsed){
                bar.classList.remove('lp-collapsed');
                if(!document.getElementById('lpRoomGuestPanel'))toggleGuestPanel();
            }else{
                const p=document.getElementById('lpRoomGuestPanel');
                if(p)p.remove();
                if(window.matchMedia&&window.matchMedia('(max-width:700px)').matches){
                    bar.classList.add('lp-collapsed');
                }
            }
        });
        /* Outside click on mobile → re-collapse. */
        document.addEventListener('click',function(e){
            if(!window.matchMedia||!window.matchMedia('(max-width:700px)').matches)return;
            if(bar.contains(e.target))return;
            const panel=document.getElementById('lpRoomGuestPanel');
            if(panel&&panel.contains(e.target))return;
            if(panel)panel.remove();
            bar.classList.add('lp-collapsed');
        });
        /* Expose a refresh hook so game code can redraw after lock(). */
        bar._lpRefresh=refresh;

        /* Tear ourselves down when the room is closed via ANY path
           (lpMultiplayer panel "방 닫기", lpHostCtl ⏹, host:close from
           a transferTo timeout, etc). Without this the status pill
           lingers in the corner pointing at a dead channel — clicks
           on its × would call room.close() on an already-closed
           channel which is a silent no-op. */
        function _onClosed(){
            try{bar.remove()}catch(_){}
            const _gp=document.getElementById('lpRoomGuestPanel');
            if(_gp)try{_gp.remove()}catch(_){}
            try{window.removeEventListener('lp-room-closed',_onClosed)}catch(_){}
        }
        window.addEventListener('lp-room-closed',_onClosed);
    }

    /* Friendly text for known protocol errors. Used by both the form
       modal and the silent-join fallback to keep messaging consistent. */
    function _guestErrorText(err){
        return (err==='bad_pin')?_t('비밀번호가 틀렸어요','Wrong PIN')
            :(err==='host_unreachable')?_t('방장이 없어요. 방 코드 확인.','Host not responding. Check the room code.')
            :(err==='locked')?_t('이미 게임이 시작되어 참가할 수 없어요','Game already started — no more joiners')
            :(err==='kicked')?_t('방장이 내보내서 이 방에는 다시 들어갈 수 없어요','The host removed you from this room')
            :(err==='rate')?_t('비밀번호 시도가 너무 많아요 · 1분 뒤 다시','Too many PIN attempts — try again in a minute')
            :(err==='subscribe_timeout'||err==='channel_error')
                ?_t('연결 지연 · 인터넷 확인 후 다시 시도','Connection failed — check your network and try again')
            :_t('입장 실패. 다시 시도해주세요','Join failed — please try again');
    }

    /* Minimal "connecting" indicator that reuses the lp-room-status pill
       styling — small enough not to dim the page like a backdrop, big
       enough to make clear something is happening. Lives on its own
       div id so removal is trivial. */
    function _showConnectingPill(){
        injectStyles();
        const prev=document.getElementById('lpRoomConnPill');
        if(prev)prev.remove();
        const el=document.createElement('div');
        el.id='lpRoomConnPill';
        el.className='lp-room-status';
        el.style.cursor='default';
        el.innerHTML='<span class="dot"></span>'
            +'<span class="lp-room-main">'+_t('방 연결 중…','Connecting…')+'</span>';
        document.body.appendChild(el);
        return el;
    }

    function showGuestJoinModal(code,opts){
        opts=opts||{};
        const gameId=opts.gameId;

        /* ---- Silent fast-path ----
           When BOTH pin and nickname are already known (typical home-flow
           handoff: user filled the home modal, pressed Join, was redirected
           to /games/<id>/?room=CODE with creds in sessionStorage), the
           previous behavior briefly rendered this modal with the values
           prefilled and auto-submitted 250ms later. Users perceived that
           flash as "I have to press Join again", because they saw the same
           form + button they thought they already submitted on the home
           page. Skip the form entirely: show a small "Connecting…" pill
           and call guestJoin directly. If anything fails, fall back to the
           full form so the user can fix the input. */
        const _pinReady=opts.prefillPin&&String(opts.prefillPin).replace(/\D/g,'').length===4;
        const _nickReady=opts.prefillNick&&String(opts.prefillNick).trim();
        if(_pinReady&&_nickReady&&!opts._fallbackError){
            return _silentGuestJoin(code,opts);
        }

        mountBackdrop(
            '<h3>'+_t('👥 같이 보기 방 참가','👥 Join Watch-Together Room')+'</h3>'
           +'<div class="sub">'+_t('방장이 알려준 4자리 비밀번호와 닉네임을 입력하세요.','Enter the 4-digit PIN from the host and a nickname.')+'</div>'
           +'<label>'+_t('방 코드','Room Code')+'</label>'
           +'<div class="lp-room-code" style="font-size:1.4em">'+code.toUpperCase()+'</div>'
           +'<label>'+_t('닉네임','Nickname')+'</label>'
           +'<input id="lpGuestNick" maxlength="20" placeholder="'+_t('나','Your name')+'" autocomplete="off">'
           +'<label>'+_t('비밀번호 4자리','PIN')+'</label>'
           +'<input id="lpGuestPin" class="pin-input" type="tel" inputmode="numeric" maxlength="4" placeholder="0000" autocomplete="off">'
           +'<div class="lp-room-error" id="lpGuestErr"></div>'
           +'<div class="row">'
           +'<button class="btn ghost" id="lpGuestCancel">'+_t('취소','Cancel')+'</button>'
           +'<button class="btn primary" id="lpGuestJoin">'+_t('참가','Join')+'</button>'
           +'</div>'
        );
        const pin=document.getElementById('lpGuestPin');
        const nick=document.getElementById('lpGuestNick');
        const err=document.getElementById('lpGuestErr');
        const saved=localStorage.getItem('luckyplz_nick');if(saved)nick.value=saved;
        /* Accept prefills from URL params / home-page flow. With the
           silent fast-path above, we only land here when prefills are
           PARTIAL (e.g. QR with no nick) or after a silent attempt
           failed and is retrying as a form. */
        if(opts.prefillPin)pin.value=String(opts.prefillPin).slice(0,4);
        if(opts.prefillNick)nick.value=String(opts.prefillNick).slice(0,20);
        /* Surface fallback error so the user can see what was wrong
           with their silent attempt before retrying. */
        if(opts._fallbackError&&err)err.textContent=_guestErrorText(opts._fallbackError);
        setTimeout(function(){(nick.value?pin:nick).focus()},50);
        pin.addEventListener('input',function(){pin.value=pin.value.replace(/\D/g,'').slice(0,4)});
        pin.addEventListener('keydown',function(e){if(e.key==='Enter')doJoin()});
        document.getElementById('lpGuestCancel').addEventListener('click',function(){
            closeBackdrop();
            /* Strip the room/pin/nick query params so a page refresh
               after Cancel doesn't instantly re-prompt the same modal.
               Users who hit Cancel usually want to use the game solo,
               not wrestle with a stuck modal loop. */
            try{
                const u=new URL(location.href);
                let dirty=false;
                ['room','pin','nick'].forEach(function(k){if(u.searchParams.has(k)){u.searchParams.delete(k);dirty=true}});
                if(dirty)history.replaceState(null,'',u.toString());
            }catch(_){}
            if(opts.onCancel)opts.onCancel();
        });
        async function doJoin(){
            if(!nick.value.trim()){err.textContent=_t('닉네임을 입력해주세요','Enter a nickname');return}
            if(pin.value.length!==4){err.textContent=_t('4자리 숫자','4 digits');return}
            /* Private-mode Safari / iOS throws on setItem — don't let a
               storage failure abort the join. The remembered nickname
               is a UX convenience, not a correctness requirement. */
            try{localStorage.setItem('luckyplz_nick',nick.value.trim())}catch(_){}
            const joinBtn=document.getElementById('lpGuestJoin');
            if(joinBtn)joinBtn.disabled=true;
            err.textContent=_t('방 연결 중…','Connecting…');
            /* guestJoin resolves to {ok:false,error:'...'} for protocol
               failures (bad pin / locked room / host unreachable) and
               THROWS for transport failures (subscribe timeout, channel
               error, no Supabase). Both need surfacing — without the
               try/catch the modal used to stay stuck on "연결 중…"
               forever when the realtime socket failed to connect. */
            let g;
            try{
                g=await guestJoin({code:code,pin:pin.value,nickname:nick.value,gameId:gameId});
            }catch(e){
                const ec=(e&&e.message)||'transport_error';
                err.textContent=_guestErrorText(ec);
                if(joinBtn)joinBtn.disabled=false;
                return;
            }
            if(!g.ok){
                /* wrong_game: host moved to a different game after the
                   guest landed on this page (stale QR / bookmark). Re-probe
                   to find the correct game and redirect automatically rather
                   than showing a dead-end error. */
                if(g.error==='wrong_game'){
                    err.textContent=_t('게임 방을 찾는 중…','Finding the right game…');
                    probeRoom(code).then(function(p){
                        if(p&&p.ok){
                            try{sessionStorage.setItem('lp_guestTransit',JSON.stringify({
                                code:code,pin:pin.value,nick:nick.value.trim(),t:Date.now()
                            }))}catch(_){}
                            /* lobby rooms route to /lobby/ — see showHomeJoinModal
                               for the same branch + rationale. */
                            if(p.gameId==='lobby'){
                                location.href='/lobby/?room='+encodeURIComponent(code);
                                return;
                            }
                            const _v=['roulette','ladder','team','lotto','bingo','car-racing','quiz'];
                            const _gid=_v.includes(p.gameId)?p.gameId:'roulette';
                            location.href='/games/'+encodeURIComponent(_gid)+'/?room='+encodeURIComponent(code);
                        }else{
                            err.textContent=_t('방을 찾을 수 없어요','Room not found');
                            if(joinBtn)joinBtn.disabled=false;
                        }
                    }).catch(function(){
                        err.textContent=_t('입장 실패. 다시 시도해주세요','Join failed — try again');
                        if(joinBtn)joinBtn.disabled=false;
                    });
                    return;
                }
                err.textContent=_guestErrorText(g.error);
                if(joinBtn)joinBtn.disabled=false;
                return;
            }
            closeBackdrop();
            showGuestStatus(g);
            if(opts.onJoined)opts.onJoined(g);
        }
        document.getElementById('lpGuestJoin').addEventListener('click',doJoin);
        /* No auto-submit here — the silent fast-path at the top of
           showGuestJoinModal handles full-prefill cases without ever
           rendering this form. We only land in form mode when the
           user is expected to interact (partial prefill or explicit
           retry after an error). */
    }

    /* Silent guest join — used when both pin and nickname are known up
       front and the user has already implicitly consented (filled them
       on the home modal, scanned a QR with full creds, or rejoined via
       the recent-room shortcut). Renders a tiny "Connecting…" pill,
       attempts the join, and falls back to the full form modal with
       the underlying error if anything goes wrong.

       Retry strategy on host_unreachable:
         attempt 1 — 3s timeout (fast-fail to detect the transferTo race)
         attempt 2 — 6s timeout (host's new page should be live by now)
         attempt 3 — 8s timeout (last chance, full normal budget)
         800ms sleep between attempts.

       Why this matters: when a host clicks a different game from the
       lpMultiplayer panel switcher (or the home-flow picker grid), the
       OLD host's WS dies on page unload and the NEW host's chan needs
       ~500-2000ms to subscribe. The guest follows the host:navigate
       broadcast 600ms later but can still arrive before the new host's
       channel is up, which used to surface as a "방장이 없어요" form
       modal with no auto-recovery. The fast-fail + retry loop hides
       that race from users in nearly every case while keeping a 17s
       worst-case bound before the form modal takes over so a truly
       broken room still surfaces a recoverable UI. */
    async function _silentGuestJoin(code,opts){
        const pinVal=String(opts.prefillPin).replace(/\D/g,'').slice(0,4);
        const nickVal=String(opts.prefillNick).trim().slice(0,20);
        try{localStorage.setItem('luckyplz_nick',nickVal)}catch(_){}
        const pill=_showConnectingPill();
        const RETRY_TIMEOUTS=[3000,6000,8000];
        const RETRY_SLEEP=800;

        function _setPillText(text){
            if(!pill)return;
            const main=pill.querySelector('.lp-room-main');
            if(main)main.textContent=text;
        }

        /* Background tab (invite link opened with ctrl/middle-click, or the
           user switched away mid-join): browsers throttle timers and
           supabase-js won't reconnect a dropped socket while hidden, so a
           failure here usually just means "not now". Instead of parking an
           error form in a tab nobody is looking at, wait until the tab is
           shown and run the whole attempt sequence once more. */
        let hiddenRetryUsed=false;
        function _waitVisible(){
            return new Promise(function(r){
                if(!document.hidden)return r();
                function f(){if(!document.hidden){document.removeEventListener('visibilitychange',f);r()}}
                document.addEventListener('visibilitychange',f);
            });
        }
        let g=null,lastErr=null;
        for(let attempt=0;attempt<RETRY_TIMEOUTS.length;attempt++){
            if(attempt>0){
                _setPillText(_t('방장 연결 중… ('+(attempt+1)+'/'+RETRY_TIMEOUTS.length+')',
                              'Reconnecting to host… ('+(attempt+1)+'/'+RETRY_TIMEOUTS.length+')'));
                await new Promise(function(r){setTimeout(r,RETRY_SLEEP)});
            }
            try{
                g=await guestJoin({code:code,pin:pinVal,nickname:nickVal,gameId:opts.gameId,joinTimeout:RETRY_TIMEOUTS[attempt]});
            }catch(e){
                /* Transport-level fault (subscribe timeout, channel error).
                   Don't retry — a broken socket won't fix itself in 800ms.
                   Exception: hidden tab → retry once it's visible. */
                if(document.hidden&&!hiddenRetryUsed){
                    hiddenRetryUsed=true;
                    _setPillText(_t('방 연결 대기 중…','Waiting to connect…'));
                    await _waitVisible();
                    _setPillText(_t('방 연결 중…','Connecting…'));
                    g=null;attempt=-1;continue;
                }
                try{pill.remove()}catch(_){}
                return showGuestJoinModal(code,Object.assign({},opts,{_fallbackError:(e&&e.message)||'transport_error'}));
            }
            if(g.ok)break;
            lastErr=g.error;
            /* Only host_unreachable warrants a retry — bad_pin / locked /
               wrong_game won't change by waiting. */
            if(g.error!=='host_unreachable')break;
            if(attempt===RETRY_TIMEOUTS.length-1&&document.hidden&&!hiddenRetryUsed){
                hiddenRetryUsed=true;
                _setPillText(_t('방 연결 대기 중…','Waiting to connect…'));
                await _waitVisible();
                _setPillText(_t('방 연결 중…','Connecting…'));
                attempt=-1;
            }
        }

        if(!g||!g.ok){
            /* wrong_game: re-probe + redirect, same as the form path.
               Stay silent — the user already committed to joining and a
               flash of an error modal before redirect would be jarring. */
            if(lastErr==='wrong_game'){
                try{
                    const p=await probeRoom(code);
                    if(p&&p.ok){
                        try{sessionStorage.setItem('lp_guestTransit',JSON.stringify({
                            code:code,pin:pinVal,nick:nickVal,t:Date.now()
                        }))}catch(_){}
                        /* lobby rooms route to /lobby/ — keeps guests off
                           a misleading game setup screen while host picks. */
                        if(p.gameId==='lobby'){
                            location.href='/lobby/?room='+encodeURIComponent(code);
                            return;
                        }
                        const _v=['roulette','ladder','team','lotto','bingo','car-racing','quiz'];
                        const _gid=_v.includes(p.gameId)?p.gameId:'roulette';
                        location.href='/games/'+encodeURIComponent(_gid)+'/?room='+encodeURIComponent(code);
                        return;
                    }
                }catch(_){}
                /* Probe failed — fall through to form. */
            }
            try{pill.remove()}catch(_){}
            return showGuestJoinModal(code,Object.assign({},opts,{_fallbackError:lastErr||'unknown'}));
        }
        try{pill.remove()}catch(_){}
        showGuestStatus(g);
        if(opts.onJoined)opts.onJoined(g);
    }

    function showGuestStatus(g){
        injectStyles();
        let bar=document.getElementById('lpRoomStatus');
        if(bar)bar.remove();
        bar=document.createElement('div');
        bar.id='lpRoomStatus';
        bar.className='lp-room-status';
        const lang=(localStorage.getItem('luckyplz_lang')||'en').toLowerCase().split('-')[0];

        /* Local snapshot of the room's guest list, populated by the
           host:guests broadcast. Entries carry authed (✓ badge) alongside
           nickname. Host rendered separately; hostAuthed/Name tracked
           in scalar flags updated on each broadcast. */
        let roster=[{nickname:g.nickname||(lang==='ko'?'나':'me'),self:true,authed:false,authedName:null}];
        let hostAuthed=false;
        let hostAuthedName=null;
        /* Friend-state cache + own account identifier for the + friend
           shortcut on each peer row, same model as the host-side
           panel. Populated lazily when the panel opens. */
        let guestFriendStates={};
        let guestMyAuthedName=null;
        async function refreshGuestFriendState(){
            if(typeof window.LpSocial==='undefined')return;
            try{
                const r=await window.LpSocial.getFriends();
                if(r.ok){
                    guestFriendStates={};
                    r.rows.forEach(function(f){guestFriendStates[(f.battle_tag||f.nickname||'').toLowerCase()]=f.direction});
                }
                if(typeof window.ensureProfile==='function'){
                    const s=await window.ensureProfile();
                    guestMyAuthedName=(s&&s.profile&&(s.profile.battle_tag||s.profile.nickname))||null;
                }
            }catch(_){}
        }

        function countLbl(n){return lang==='ko'?n+'명 접속':n+' watching'}
        function roomLbl(){
            const reconn=(typeof g.connectionStatus==='function'&&g.connectionStatus()==='reconnecting');
            const reconLbl=reconn?(lang==='ko'?' · 🔌재연결':' · 🔌reconnecting'):'';
            return lang==='ko'?`👀 ${g.hostName} 님의 방 · ${g.code}${reconLbl}`:`👀 ${g.hostName}'s room · ${g.code}${reconLbl}`;
        }

        function render(){
            const total=roster.length+1; /* +1 for host */
            const caret=document.getElementById('lpRoomGuestPanel')?'▴':'▾';
            /* Same shape as host pill: always-visible count badge +
               expandable main section (room name + caret). */
            bar.innerHTML='<span class="dot"></span>'
                +'<span class="lp-count" title="'+(lang==='ko'?'접속 인원':'Participants')+'">👥<span class="lp-count-n">'+total+'</span></span>'
                +'<span class="lp-room-main" id="lpRoomStatusMain">'+roomLbl()
                +'<span class="lp-caret" id="lpRoomStatusCaret" title="'+(lang==='ko'?'접속자 목록':'Guest list')+'">'+caret+'</span>'
                +'<span style="opacity:.35;font-size:.72em;margin-left:6px">v'+LP_ROOM_VERSION+'</span></span>';
            const c=document.getElementById('lpRoomStatusCaret');
            if(c)c.addEventListener('click',function(e){e.stopPropagation();togglePanel()});
            if(document.getElementById('lpRoomGuestPanel'))renderPanel();
        }
        function togglePanel(){
            const existing=document.getElementById('lpRoomGuestPanel');
            if(existing){existing.remove();render();return}
            /* Refresh friend state on open so the ＋ button shows the
               right relationship label for every peer. */
            refreshGuestFriendState().then(function(){renderPanel();render()});
            const panel=document.createElement('div');
            panel.id='lpRoomGuestPanel';
            panel.className='lp-room-guest-panel';
            document.body.appendChild(panel);
            renderPanel();
            render();
        }
        /* Guests see at most 12 rows (incl. host) then an "외 N명"
           hint — the full roster lives on the host side. This keeps
           the popover tiny on a phone even when a party hits 30+
           people while still answering "who's here" at a glance. */
        const GUEST_MAX_VISIBLE=12;
        function renderPanel(){
            const panel=document.getElementById('lpRoomGuestPanel');
            if(!panel)return;
            const total=roster.length+1;
            const title=lang==='ko'?'👀 접속자 ('+total+'명)':'👀 Guests ('+total+')';
            /* Host always pinned at top. Remaining guests sorted
               alphabetically (case-insensitive, locale-aware), with
               the current user ("self") marked but still sorted in
               place — easier to find your own row than if it floats. */
            const sortedRoster=roster.slice().sort(function(a,b){
                const na=(a.nickname||'').toLowerCase();
                const nb=(b.nickname||'').toLowerCase();
                return na.localeCompare(nb);
            });
            const hostAddBtn=_lpAddFriendBtnHtml(hostAuthed,hostAuthedName,guestMyAuthedName,guestFriendStates,lang);
            const hostRow='<div class="row host">'+_lpRosterName('👑 '+escapeHtml(g.hostName||'Host'),hostAuthed&&hostAuthedName)+hostAddBtn+'<span class="t">'+(lang==='ko'?'방장':'host')+'</span></div>';
            /* Host row counts toward the 12-row cap. */
            const guestsToShow=sortedRoster.slice(0,GUEST_MAX_VISIBLE-1);
            const hidden=sortedRoster.length-guestsToShow.length;
            const guestRows=guestsToShow.map(function(r){
                const tag=r.self?(lang==='ko'?'나':'me'):'';
                const guestTag=r.authed||r.self?'':'<span class="guest-tag">'+(lang==='ko'?'게스트':'guest')+'</span>';
                const addBtn=r.self?'':_lpAddFriendBtnHtml(r.authed,r.authedName,guestMyAuthedName,guestFriendStates,lang);
                return '<div class="row'+(r.self?' self':'')+'">'+_lpRosterName(escapeHtml(r.nickname)+guestTag,r.authed&&r.authedName)+addBtn+'<span class="t">'+tag+'</span></div>';
            }).join('');
            const moreRow=hidden>0
                ?'<div class="more">'+(lang==='ko'?'외 '+hidden+'명':'and '+hidden+' more')+'</div>'
                :'';
            panel.innerHTML='<div class="title">'+title+'</div><div class="rows">'+hostRow+guestRows+'</div>'+moreRow;
            /* Wire ＋ friend clicks via delegation. */
            panel.querySelectorAll('.add-fr-btn.active').forEach(function(btn){
                btn.addEventListener('click',function(e){
                    e.stopPropagation();
                    _lpHandleAddFriendClick(btn,guestFriendStates,renderPanel,lang);
                });
            });
        }

        document.body.appendChild(bar);
        render();
        /* Surface guest-side socket drops on the pill — mirrors the
           host pill so both roles see the same "재연결 중" signal. */
        if(typeof g.onStatusChange==='function'){
            g.onStatusChange(function(s){
                if(s==='reconnecting')bar.classList.add('lp-reconnecting');
                else bar.classList.remove('lp-reconnecting');
                render();
                /* On reconnect, proactively re-request the host snapshot so
                   the guest catches up on any broadcasts they missed
                   while the socket was down. Cheap — just one ping. */
                if(s==='connected'&&typeof g.requestSnapshot==='function'){
                    try{g.requestSnapshot()}catch(_){}
                }
            });
        }

        /* Mobile default = collapsed. Tap pill → expand + show roster.
           Mirrors host-side behaviour so both roles get the same compact
           participant-count badge by default on phones. */
        if(window.matchMedia&&window.matchMedia('(max-width:700px)').matches){
            bar.classList.add('lp-collapsed');
        }
        bar.addEventListener('click',function(){
            const wasCollapsed=bar.classList.contains('lp-collapsed');
            if(wasCollapsed){
                bar.classList.remove('lp-collapsed');
                if(!document.getElementById('lpRoomGuestPanel'))togglePanel();
            }else{
                const p=document.getElementById('lpRoomGuestPanel');
                if(p)p.remove();
                if(window.matchMedia&&window.matchMedia('(max-width:700px)').matches){
                    bar.classList.add('lp-collapsed');
                }
            }
        });
        document.addEventListener('click',function(e){
            if(!window.matchMedia||!window.matchMedia('(max-width:700px)').matches)return;
            if(bar.contains(e.target))return;
            const panel=document.getElementById('lpRoomGuestPanel');
            if(panel&&panel.contains(e.target))return;
            if(panel)panel.remove();
            bar.classList.add('lp-collapsed');
        });

        /* Receive the host's authoritative guest list and rebuild local
           roster, preserving a "self" marker for the entry matching our
           own nickname so the list can render "(me)" next to it. */
        g.on('host:guests',function(p){
            if(!p)return;
            /* New hosts send `roster` with authed flags; fall back to
               string-only `nicknames` for older hosts so rooms during
               a rolling deploy still render. */
            if(Array.isArray(p.roster)){
                roster=p.roster.map(function(e){return{nickname:e.nickname,authed:!!e.authed,authedName:e.authedName||null,self:e.nickname===(g.nickname||'')}});
            }else if(Array.isArray(p.nicknames)){
                roster=p.nicknames.map(function(n){return{nickname:n,authed:false,authedName:null,self:n===(g.nickname||'')}});
            }else return;
            if(typeof p.hostAuthed==='boolean')hostAuthed=p.hostAuthed;
            if(typeof p.hostAuthedName!=='undefined')hostAuthedName=p.hostAuthedName;
            if(!roster.length)roster=[{nickname:g.nickname||(lang==='ko'?'나':'me'),self:true,authed:false,authedName:null}];
            render();
            /* Subtle flash so the host notices when somebody else joins
               or leaves — without the old noisy "(N)" event counter. */
            bar.classList.remove('lp-room-flash');
            void bar.offsetWidth;
            bar.classList.add('lp-room-flash');
        });

        /* Tear the pill down when the host closes the room (host:close
           → lp-room-closed) or when this guest leaves voluntarily. The
           ended overlay (lpHostCtl) covers everything visually, but
           leaving the pill underneath leaks DOM + a stale click target. */
        function _onClosed(){
            try{bar.remove()}catch(_){}
            const _gp=document.getElementById('lpRoomGuestPanel');
            if(_gp)try{_gp.remove()}catch(_){}
            try{window.removeEventListener('lp-room-closed',_onClosed)}catch(_){}
        }
        window.addEventListener('lp-room-closed',_onClosed);
    }

    function escapeHtml(s){return String(s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}

    function _lpRosterName(nicknameHtml,accountIdentifier){
        const tag=typeof window.normalizeBattleTag==='function'&&window.normalizeBattleTag(accountIdentifier);
        return '<span class="roster-name"><span class="nick">'+nicknameHtml+'</span>'
            +(tag?'<small class="account-tag">'+escapeHtml(tag)+'</small>':'')+'</span>';
    }

    /* Render the ＋ friend button for a single roster row. Returns
       empty string when: target isn't an authed member, we don't
       know their account identifier, they're us, or they're already
       a friend/pending. Returns a disabled chip showing the current
       relationship otherwise. */
    function _lpAddFriendBtnHtml(isAuthed,authedName,myAuthedName,stateMap,lang){
        if(!isAuthed||typeof authedName!=='string')return '';
        if(myAuthedName&&authedName.toLowerCase()===myAuthedName.toLowerCase())return '';
        const state=stateMap[authedName.toLowerCase()];
        if(state==='accepted') return '<span class="add-fr-btn friend" title="'+(lang==='ko'?'이미 친구':'already friends')+'">'+(lang==='ko'?'친구':'friend')+'</span>';
        if(state==='outgoing-pending') return '<span class="add-fr-btn pending">'+(lang==='ko'?'요청됨':'pending')+'</span>';
        if(state==='blocked-by-me'||state==='blocked-by-them') return '';
        /* Active ＋ button — actually clickable. */
        return '<button class="add-fr-btn active" data-authed-name="'+escapeHtml(authedName)+'" title="'+(lang==='ko'?'친구 추가':'add friend')+'">＋ '+(lang==='ko'?'친구':'add')+'</button>';
    }

    /* Handle a ＋ friend click in a roster panel. Sends the request,
       updates the button to its new state in place, and patches the
       local stateMap so any re-renders reflect the change. Status
       toast surfaces success/error. */
    async function _lpHandleAddFriendClick(btn,stateMap,rerender,lang){
        // Older room packets carry a self-reported contact. Confirm the
        // account from its public profile before acting on the shared tag.
        const hint=btn.getAttribute('data-authed-name');
        const tag=typeof window.normalizeBattleTag==='function'&&window.normalizeBattleTag(hint);
        if(tag&&!window.LpSocial&&window.lpGameSocialReady){
            try{await window.lpGameSocialReady()}catch(_){}
        }
        if(!tag||!window.LpSocial){
            if (typeof window.lpOpenFriends==='function') window.lpOpenFriends();
            return;
        }
        btn.disabled=true;
        let profile,viewer;
        try {
            viewer=await window.getUser();
            if(!viewer && typeof window.lpOpenFriends==='function'){btn.disabled=false;window.lpOpenFriends();return}
            profile=(await window.fetchPublicPlayer(tag)).profile;
        } catch (_) {}
        const target=profile&&profile.battle_tag;
        if(!viewer||!target||target.toLowerCase()!==tag.toLowerCase()){
            btn.disabled=false;_lpSimpleToast(lang==='ko'?'계정을 확인할 수 없어요':'Account unavailable','err');return;
        }
        if(!btn.isConnected||!window.confirm((lang==='ko'?'이 계정에 친구 요청을 보낼까요?':'Send a friend request to this account?')+'\n'+profile.nickname+' · '+target)){
            btn.disabled=false;return;
        }
        btn.textContent=lang==='ko'?'전송 중…':'sending…';
        window.LpSocial.sendFriendRequest(target,{expectedUserId:viewer.id}).then(function(r){
            if(r.ok){
                const newState=r.auto_accepted?'accepted':'outgoing-pending';
                stateMap[target.toLowerCase()]=newState;
                _lpSimpleToast((r.auto_accepted
                    ?(lang==='ko'?'✓ 친구가 되었어요!':'✓ Friends!')
                    :(lang==='ko'?'✓ 친구 요청 전송':'✓ Request sent')),'ok');
            }else{
                const map={
                    not_found:(lang==='ko'?'대상을 찾을 수 없어요':'User not found'),
                    ambiguous:(lang==='ko'?'같은 닉네임이 여러 명이에요. 메시지에서 배틀태그로 추가하세요.':'Several players share this nickname. Add your friend by BattleTag in Messages.'),
                    already_friends:(lang==='ko'?'이미 친구예요':'Already friends'),
                    already_requested:(lang==='ko'?'이미 요청됨':'Already requested'),
                    blocked:(lang==='ko'?'차단되어 전송 불가':'Blocked'),
                    cannot_friend_self:(lang==='ko'?'본인에겐 보낼 수 없어요':'Cannot friend self')
                };
                _lpSimpleToast(map[r.error]||(lang==='ko'?'전송 실패':'Failed')+': '+(r.error||'unknown'),'err');
                /* Reflect server truth even when client state was
                   stale — e.g. we thought 'none' but the other side
                   already requested us. */
                if(r.error==='already_friends')stateMap[target.toLowerCase()]='accepted';
                if(r.error==='already_requested')stateMap[target.toLowerCase()]='outgoing-pending';
            }
            if(typeof rerender==='function')rerender();
        }).catch(function(){
            _lpSimpleToast(lang==='ko'?'네트워크 오류':'Network error','err');
            if(typeof rerender==='function')rerender();
        });
    }

    /* Lightweight toast for friend-request feedback — reuses the
       join/leave toast styles so the panel doesn't need its own
       UI state surface. Delegates to the stacker so it doesn\'t
       cover earlier toasts. */
    function _lpSimpleToast(msg,tone){
        _lpStackedToast(msg,tone==='err'?'leave':'');
    }

    /* Stack-aware toast. When many guests join in a burst (10 people
       scanning the QR at once), the old single-position implementation
       would render all toasts on top of each other — only the last
       was visible. Each toast now picks the next free vertical slot
       below the status pill so a short queue scrolls down the screen
       and every joiner's name is actually seen. */
    const _lpToastSlots=[];
    function _lpStackedToast(msg,variant){
        /* Find the lowest unused slot so toasts don\'t leave gaps. */
        let slot=0;
        while(_lpToastSlots[slot])slot++;
        _lpToastSlots[slot]=true;
        const el=document.createElement('div');
        el.className='lp-room-join-toast'+(variant==='leave'?' leave':'');
        el.style.top=(52+slot*42)+'px';
        el.textContent=msg;
        document.body.appendChild(el);
        setTimeout(function(){el.classList.add('out')},2400);
        setTimeout(function(){el.remove();_lpToastSlots[slot]=false;/* shrink tail so indefinite join bursts don\'t leak */while(_lpToastSlots.length&&!_lpToastSlots[_lpToastSlots.length-1])_lpToastSlots.pop()},3000);
    }

    /* ============ Auto guest prompt when URL has ?room=XXX ============ */
    function detectGuestIntent(){
        const m=location.search.match(/[?&]room=([A-Za-z0-9]+)/);
        return m?m[1].toUpperCase():null;
    }

    /* Chip label is intentionally English-only + identical across every
       locale. Survey of Discord/Zoom/Skribbl/Among Us/Kahoot showed
       "Create Room" is the clearest universal phrasing — translating
       it into 14 languages only made it harder for users (especially
       kids + older folks) to recognize what the button does. The
       home-page twin uses "Join" for the same reason. */
    function normalizeOnlineBtn(){
        const lbls=document.querySelectorAll('.online-btn-label, #onlineBtnLabel');
        lbls.forEach(function(l){l.textContent='Create Room'});
    }
    if(document.readyState==='loading'){
        document.addEventListener('DOMContentLoaded',normalizeOnlineBtn);
    }else{
        normalizeOnlineBtn();
    }

    /* ============ HOME-PAGE JOIN FLOW ============
       Single entry the home page exposes via a "👥 같이 보기 참여"
       button. Collects a room code (typed, pasted link, or scanned QR)
       + PIN + nickname, probes the host to learn which game to open,
       then redirects the user into the correct /games/<id>/?room= URL
       with pin/nick prefills so the game page can auto-join without a
       redundant second prompt. */
    function showHomeJoinModal(opts){
        opts=opts||{};
        injectStyles();
        const ko=_t(true,false);
        const lbl={
            title:_t('👥 같이 보기 참여','👥 Join Watch-Together'),
            sub:_t('호스트가 알려준 방에 참가하세요. QR 코드 스캔, 공유 링크, 방 코드 중 하나를 사용할 수 있어요.','Join a room shared by the host. Use the QR code, a shared link, or the room code.'),
            qrBtn:_t('📷 QR 카메라로 스캔','📷 Scan QR with camera'),
            linkLabel:_t('공유 링크 붙여넣기','Paste shared link'),
            linkPh:_t('https://luckyplz.com/games/.../?room=...','https://luckyplz.com/games/.../?room=...'),
            codeLabel:_t('또는 방 코드','Or room code'),
            codePh:_t('예: ABCD12','e.g. ABCD12'),
            nickLabel:_t('닉네임','Nickname'),
            nickPh:_t('나','Your name'),
            pinLabel:_t('비밀번호 4자리','4-digit PIN'),
            cancel:_t('취소','Cancel'),
            join:_t('참가하기','Join'),
            connecting:_t('방 확인 중…','Looking up room…')
        };
        /* If the user left a room voluntarily within the last 24h, surface
           a one-click "최근 방" card at the top of the modal — spec call
           ("다시 join 버튼을 누르면 가장 최근 접속 정보가 보여서 재접속
           도 가능하도록"). Host:close wipes this pointer so dead rooms
           don't reappear. */
        const _esc=function(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})};
        let _lastRoom=null;
        const lastCard=(function(){
            try{
                const raw=localStorage.getItem('lp_lastRoom');
                if(!raw)return '';
                const lr=JSON.parse(raw);
                if(!lr||!lr.code)return '';
                if(Date.now()-(lr.t||0)>24*60*60*1000){localStorage.removeItem('lp_lastRoom');return ''}
                _lastRoom=lr;
                const gnames={roulette:'룰렛',ladder:'사다리',team:'팀뽑기',lotto:'로또',bingo:'빙고','car-racing':'레이싱',quiz:'퀴즈',yut:'윷놀이',ludo:'루도',reversi:'리버시',gummy:'구미 체인','prism-hex':'프리즘 헥스','mahjong-tw':'대만 마작'};
                const gameLabel=gnames[lr.gameId]||lr.gameId||'';
                const titleTxt=_t('최근 방','Recent room');
                const rejoinTxt=_t('재접속','Rejoin');
                return ''
                  +'<div class="lp-room-last-card" id="lpHomeLast">'
                    +'<div class="lp-room-last-head">'
                      +'<span class="lp-room-last-title">⚡ '+titleTxt+'</span>'
                      +'<button type="button" id="lpHomeLastDismiss" class="lp-room-last-x" aria-label="dismiss">×</button>'
                    +'</div>'
                    +'<div class="lp-room-last-body">'
                      +'<div class="lp-room-last-code">'+_esc(lr.code)+'</div>'
                      +'<div class="lp-room-last-meta">'
                        +(lr.hostName?('👑 '+_esc(lr.hostName)):'')
                        +(gameLabel?(' · '+_esc(gameLabel)):'')
                        +(lr.nickname?(' · '+_esc(lr.nickname)):'')
                      +'</div>'
                    +'</div>'
                    +'<button type="button" class="btn primary lp-room-last-go" id="lpHomeLastGo">↩ '+rejoinTxt+'</button>'
                  +'</div>';
            }catch(_){return ''}
        })();

        mountBackdrop(
            '<h3>'+lbl.title+'</h3>'
           +'<div class="sub">'+lbl.sub+'</div>'
           +lastCard
           +'<button class="btn primary" id="lpHomeQrBtn" style="width:100%;margin-top:4px">'+lbl.qrBtn+'</button>'
           +'<div id="lpHomeQrWrap" style="display:none;margin-top:12px;background:#000;border-radius:10px;overflow:hidden;position:relative"><video id="lpHomeQrVid" playsinline autoplay muted style="width:100%;display:block;aspect-ratio:1/1;object-fit:cover"></video><canvas id="lpHomeQrCv" style="display:none"></canvas><button id="lpHomeQrStop" style="position:absolute;top:6px;right:6px;padding:6px 10px;border:0;border-radius:8px;background:rgba(0,0,0,.6);color:#fff;font-weight:700;cursor:pointer">×</button></div>'
           +'<label>'+lbl.linkLabel+'</label>'
           +'<input id="lpHomeLink" placeholder="'+lbl.linkPh+'" autocomplete="off" style="font-size:.82em">'
           +'<label>'+lbl.codeLabel+'</label>'
           +'<input id="lpHomeCode" type="text" inputmode="text" class="lp-room-code-input" placeholder="'+lbl.codePh+'" autocomplete="off" spellcheck="false" autocapitalize="characters" maxlength="10">'
           +'<label>'+lbl.nickLabel+'</label>'
           +'<input id="lpHomeNick" maxlength="20" placeholder="'+lbl.nickPh+'" autocomplete="off">'
           +'<label>'+lbl.pinLabel+'</label>'
           +'<input id="lpHomePin" class="pin-input" type="tel" inputmode="numeric" maxlength="4" placeholder="0000" autocomplete="off">'
           +'<div class="lp-room-error" id="lpHomeErr"></div>'
           +'<div class="row">'
           +'<button class="btn ghost" id="lpHomeCancel">'+lbl.cancel+'</button>'
           +'<button class="btn primary" id="lpHomeJoin">'+lbl.join+'</button>'
           +'</div>'
        );

        const codeIn=document.getElementById('lpHomeCode');
        const linkIn=document.getElementById('lpHomeLink');
        const nickIn=document.getElementById('lpHomeNick');
        const pinIn=document.getElementById('lpHomePin');
        const err=document.getElementById('lpHomeErr');
        const saved=localStorage.getItem('luckyplz_nick');if(saved)nickIn.value=saved;

        codeIn.addEventListener('input',function(){
            codeIn.value=codeIn.value.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,10);
        });
        linkIn.addEventListener('input',function(){
            const c=parseRoomInput(linkIn.value);
            if(c)codeIn.value=c;
        });
        pinIn.addEventListener('input',function(){pinIn.value=pinIn.value.replace(/\D/g,'').slice(0,4)});
        pinIn.addEventListener('keydown',function(e){if(e.key==='Enter')doJoin()});

        document.getElementById('lpHomeCancel').addEventListener('click',function(){
            stopQr();closeBackdrop();
            if(opts.onCancel)opts.onCancel();
        });
        document.getElementById('lpHomeQrBtn').addEventListener('click',startQr);
        document.getElementById('lpHomeQrStop').addEventListener('click',stopQr);

        /* Recent-room rejoin: bypass the probe and jump straight to the
           game page with the saved code/pin/nick. detectAutoJoinParams on
           the game side will pick them up and auto-join, or fail loudly
           (e.g. host has since closed) — matching the normal join flow. */
        const lastGo=document.getElementById('lpHomeLastGo');
        if(lastGo)lastGo.addEventListener('click',function(){
            if(!_lastRoom)return;
            try{sessionStorage.setItem('lp_guestTransit',JSON.stringify({
                code:_lastRoom.code,pin:_lastRoom.pin,nick:_lastRoom.nickname,t:Date.now()
            }))}catch(_){}
            try{localStorage.setItem('luckyplz_nick',_lastRoom.nickname||'')}catch(_){}
            stopQr();
            const tgt=(_lastRoom.path||('/games/'+(_lastRoom.gameId||'roulette')+'/'))
              +'?room='+encodeURIComponent(_lastRoom.code);
            location.href=tgt;
        });
        const lastX=document.getElementById('lpHomeLastDismiss');
        if(lastX)lastX.addEventListener('click',function(){
            try{localStorage.removeItem('lp_lastRoom')}catch(_){}
            const card=document.getElementById('lpHomeLast');
            if(card)card.remove();
        });

        let qrStream=null,qrRaf=null,qrDetector=null;
        async function startQr(){
            const wrap=document.getElementById('lpHomeQrWrap');
            wrap.style.display='block';
            if(!('mediaDevices' in navigator)||!navigator.mediaDevices.getUserMedia){
                err.textContent=_t('이 브라우저는 카메라 API를 지원하지 않아요','Camera API unsupported in this browser');return;
            }
            try{
                qrStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'}});
                const vid=document.getElementById('lpHomeQrVid');
                vid.srcObject=qrStream;
                await vid.play().catch(function(){});
                if('BarcodeDetector' in window){
                    qrDetector=new window.BarcodeDetector({formats:['qr_code']});
                    scanLoop();
                }else{
                    err.textContent=_t('이 브라우저는 QR 자동 스캔을 지원하지 않아 링크를 붙여넣어 주세요','QR auto-scan not supported — paste the link instead');
                }
            }catch(e){
                err.textContent=_t('카메라 접근이 거부되었어요','Camera access denied');
                wrap.style.display='none';
            }
        }
        function scanLoop(){
            const vid=document.getElementById('lpHomeQrVid');
            if(!vid||!qrDetector||!qrStream)return;
            qrDetector.detect(vid).then(function(codes){
                if(codes&&codes.length){
                    const raw=codes[0].rawValue||'';
                    const c=parseRoomInput(raw);
                    if(c){
                        codeIn.value=c;
                        /* If scanned URL has pin/nick params, fill them too. */
                        try{
                            const u=new URL(raw,location.origin);
                            const p=u.searchParams.get('pin');if(p)pinIn.value=p.slice(0,4);
                            const n=u.searchParams.get('nick');if(n&&!nickIn.value)nickIn.value=n.slice(0,20);
                        }catch(_){}
                        stopQr();
                        setTimeout(function(){pinIn.focus()},50);
                        return;
                    }
                }
                qrRaf=requestAnimationFrame(scanLoop);
            }).catch(function(){qrRaf=requestAnimationFrame(scanLoop)});
        }
        function stopQr(){
            const wrap=document.getElementById('lpHomeQrWrap');
            if(wrap)wrap.style.display='none';
            if(qrRaf){cancelAnimationFrame(qrRaf);qrRaf=null}
            if(qrStream){qrStream.getTracks().forEach(function(t){try{t.stop()}catch(_){}});qrStream=null}
            qrDetector=null;
        }

        async function doJoin(){
            err.textContent='';
            const code=parseRoomInput(codeIn.value||linkIn.value);
            if(!code){err.textContent=_t('방 코드 또는 링크를 입력해주세요','Enter a room code or link');return}
            if(!nickIn.value.trim()){err.textContent=_t('닉네임을 입력해주세요','Enter a nickname');return}
            if(pinIn.value.length!==4){err.textContent=_t('비밀번호 4자리','4 digits');return}

            /* Private-mode Safari / iOS throws on setItem — fail soft so
               storage errors don't block the join. */
            try{localStorage.setItem('luckyplz_nick',nickIn.value.trim())}catch(_){}
            err.textContent=lbl.connecting;
            const probe=await probeRoom(code);
            if(!probe.ok){
                err.textContent=_t('방을 찾을 수 없어요. 코드 확인!','Room not found — check the code');return;
            }
            if(probe.locked){
                err.textContent=_t('이미 게임이 시작되어 참가할 수 없어요','Game already started — no more joiners');return;
            }
            stopQr();
            /* Hand credentials to the next page via sessionStorage instead
               of URL params — PINs in the location bar leak to browser
               history, HTTP referrers, and analytics payloads. Same-tab
               sessionStorage survives the navigation but dies the moment
               the tab closes, so a shared URL can't accidentally carry
               secrets. Fallback: URL params still accepted by
               detectAutoJoinParams for QR flows that explicitly encode
               them. 30-second TTL so stale handoffs don't haunt later
               navigations. */
            try{sessionStorage.setItem('lp_guestTransit',JSON.stringify({
                code:code,pin:pinIn.value,nick:nickIn.value.trim(),t:Date.now()
            }))}catch(_){}
            /* 'lobby' rooms (host hasn't picked a game yet) get their own
               dedicated waiting page so the guest doesn't see the wrong
               game's setup screen while they wait. /lobby/ auto-joins the
               same channel; when the host clicks a game in their picker,
               host:navigate broadcasts everywhere and the guest follows
               from /lobby/ to the chosen /games/<id>/. */
            if(probe.gameId==='lobby'){
                location.href='/lobby/?room='+encodeURIComponent(code);
                return;
            }
            /* Validate gameId — 'unknown' is truthy so the old fallback
               never fired; now we whitelist valid ids explicitly. */
            /* games with an lpRoom multiplayer mode ('bubble' removed — it has none) */
            const _validGames=['roulette','ladder','team','lotto','bingo','car-racing','quiz','ludo','yut','reversi','gummy','prism-hex','mahjong-tw'];
            const _gid=_validGames.includes(probe.gameId)?probe.gameId:'roulette';
            const target='/games/'+encodeURIComponent(_gid)+'/?room='+encodeURIComponent(code);
            location.href=target;
        }
        document.getElementById('lpHomeJoin').addEventListener('click',doJoin);

        /* If the page URL already has ?room=, prefill it so the user
           doesn't need to re-enter. (Handy when home-page is shared with
           the room query.) */
        const auto=detectAutoJoinParams();
        if(auto.code){codeIn.value=auto.code}
        if(auto.pin){pinIn.value=String(auto.pin).slice(0,4)}
        if(auto.nickname&&!nickIn.value){nickIn.value=String(auto.nickname).slice(0,20)}
        setTimeout(function(){(codeIn.value?(nickIn.value?pinIn:nickIn):codeIn).focus()},60);
    }

    /* Extract a room code from various inputs the home-page modal will
       accept: a full shared URL, a "luckyplz.com/games/.../?room=ABC"
       fragment, or just the 6-character code. Returns uppercase code or
       null. Used by the home-page join flow. */
    function parseRoomInput(raw){
        if(!raw)return null;
        const s=String(raw).trim();
        const m=s.match(/[?&]room=([A-Za-z0-9]+)/i);
        if(m)return m[1].toUpperCase();
        const code=s.toUpperCase().replace(/[^A-Z0-9]/g,'');
        if(code.length>=4&&code.length<=10)return code;
        return null;
    }

    /* Read PIN + nickname so a scanned QR with full credentials (or the
       home-join handoff) can skip the prompt. Primary source is
       sessionStorage (set by showHomeJoinModal.doJoin) — keeps PINs
       out of URL bars + history. Secondary source is URL params so
       QR codes that encode them still work. Consumed once: the
       sessionStorage entry is cleared after the first successful
       read so a back-nav doesn't auto-join with stale creds. */
    function detectAutoJoinParams(){
        const q=new URLSearchParams(location.search);
        const urlCode=q.get('room');
        const result={code:urlCode||null,pin:q.get('pin'),nickname:q.get('nick')};
        try{
            const raw=sessionStorage.getItem('lp_guestTransit');
            if(raw){
                const rec=JSON.parse(raw);
                /* 60s TTL — covers the slowest legitimate page nav.
                   Beyond that treat the handoff as stale. */
                const fresh=rec&&rec.t&&(Date.now()-rec.t)<60*1000;
                const codeMatch=rec&&rec.code&&urlCode&&String(rec.code).toUpperCase()===String(urlCode).toUpperCase();
                if(fresh&&codeMatch){
                    if(!result.pin&&rec.pin)result.pin=rec.pin;
                    if(!result.nickname&&rec.nick)result.nickname=rec.nick;
                    sessionStorage.removeItem('lp_guestTransit');
                }else if(!fresh){
                    sessionStorage.removeItem('lp_guestTransit');
                }
            }
        }catch(_){}
        return result;
    }

    /* Re-open the room THIS TAB was hosting (same code + pin + hostName)
       so guests re-attach to the same logical room. Returns the room or
       null.

       Sources, in order:
       1. lp_hostTransit (localStorage, 60s) — game-switcher handoff
          written by room.transferTo just before this same tab navigated.
       2. lp_hostTab (sessionStorage, 24h) — reload / tab restore.

       Both require the per-tab marker (sessionStorage lp_hostTab) to name
       the same code: localStorage is shared by every tab, so before
       2026-09-25 opening the same game in a second tab silently made it a
       SECOND host of the room (split state, guests talking to whichever
       answered first). On top of that the room's Web Lock must be free —
       a "Duplicate tab" copies sessionStorage, but the original tab still
       holds the lock. When the room is live in another tab we offer to
       join it as a guest instead (item 16).

       Browsers without sessionStorage fall back to the old localStorage
       behaviour. */
    async function tryResumeHost(opts){
        opts=opts||{};
        const targetGame=opts.gameId||null;
        const ssOk=_ssUsable();
        const marker=ssOk?_ssGet(SS_HOST):null;
        const DAY=24*60*60*1000;
        var rec=null;
        var fromTransit=false;

        /* Layer 1: short handoff (any gameId) */
        try{
            var rawT=localStorage.getItem('lp_hostTransit');
            if(rawT){
                var recT=JSON.parse(rawT);
                if(recT&&recT.code&&recT.pin&&(Date.now()-(recT.t||0))<=60*1000){
                    if(!ssOk||(marker&&marker.code===recT.code)){rec=recT;fromTransit=true}
                    /* else: another tab's handoff — leave it for that tab */
                }else{
                    /* Stale transit — clear */
                    try{localStorage.removeItem('lp_hostTransit')}catch(_){}
                }
            }
        }catch(_){}

        /* Layer 2: this tab's own hosting marker (must match gameId) */
        if(!rec){
            var cand=null;
            if(ssOk)cand=marker;
            else{try{cand=JSON.parse(localStorage.getItem('lp_lastHostRoom')||'null')}catch(_){cand=null}}
            if(cand&&cand.code&&cand.pin&&(Date.now()-(cand.t||0))<=DAY){
                const gameMatch=!targetGame||!cand.gameId||cand.gameId===targetGame;
                if(gameMatch)rec=cand;
            }else if(cand&&(Date.now()-(cand.t||0))>DAY){
                if(ssOk)_ssDel(SS_HOST);
            }
        }

        if(!rec){
            _offerForeignRoom(targetGame);
            return null;
        }
        /* The previous document of THIS tab releases the lock
           asynchronously during a reload — wait a little for it. If it
           never frees up, a different live tab owns the room. */
        const lock=await _acquireHostLock(rec.code,3000);
        if(!lock.ok){
            dbgLog('host: resume '+rec.code+' refused — another tab is hosting it');
            if(ssOk&&marker&&marker.code===rec.code)_ssDel(SS_HOST);
            _offerForeignRoom(targetGame,rec);
            return null;
        }
        /* Consume the transit entry so a page refresh doesn't keep
           re-resuming via the short handoff path. */
        if(fromTransit){
            try{localStorage.removeItem('lp_hostTransit')}catch(_){}
        }
        try{
            const room=await hostCreate({
                gameId:opts.gameId||rec.gameId,
                pin:rec.pin,
                hostName:rec.hostName||opts.hostName||'Host',
                code:rec.code,
                resumed:fromTransit?'transit':true,
                _lock:lock
            });
            return room;
        }catch(e){
            try{lock.release()}catch(_){}
            return null;
        }
    }

    /* The room recorded in lp_lastHostRoom is live in ANOTHER tab of this
       browser (it holds the room lock). Rather than silently becoming a
       second host, offer: join it as a guest, or dismiss (the game's own
       "create room" button makes a new one). Only shown when we can
       positively tell the other tab is alive (Web Locks). */
    function _offerForeignRoom(targetGame,rec){
        /* A page opened from an invite link is already joining as a guest. */
        try{if(new URLSearchParams(location.search).get('room'))return}catch(_){}
        let r=rec||null;
        if(!r){try{r=JSON.parse(localStorage.getItem('lp_lastHostRoom')||'null')}catch(_){r=null}}
        if(!r||!r.code||!r.pin)return;
        if((Date.now()-(r.t||0))>24*60*60*1000)return;
        if(targetGame&&r.gameId&&r.gameId!==targetGame)return;
        _isHostLockHeld(r.code).then(function(held){
            if(held!==true)return;
            if(window.LpRoom_currentHostRoom||window.LpRoom_currentGuestRoom)return;
            if(document.getElementById('lpRoomForeign'))return;
            injectStyles();
            const el=document.createElement('div');
            el.id='lpRoomForeign';
            el.className='lp-room-foreign';
            el.innerHTML='<div class="lp-room-foreign-t">'
                +_t('📡 방 '+escapeHtml(r.code)+' 이(가) 다른 탭에서 진행 중이에요','📡 Room '+escapeHtml(r.code)+' is open in another tab')
                +'</div><div class="lp-room-foreign-row">'
                +'<button type="button" class="lp-room-foreign-join">'+_t('게스트로 참가','Join as guest')+'</button>'
                +'<button type="button" class="lp-room-foreign-x" aria-label="close">'+_t('닫기','Dismiss')+'</button>'
                +'</div>';
            document.body.appendChild(el);
            el.querySelector('.lp-room-foreign-x').addEventListener('click',function(){el.remove()});
            el.querySelector('.lp-room-foreign-join').addEventListener('click',function(){
                let nick='';try{nick=(localStorage.getItem('luckyplz_nick')||'').trim()}catch(_){}
                if(!nick)nick=_t('나','Me');
                try{sessionStorage.setItem('lp_guestTransit',JSON.stringify({code:r.code,pin:r.pin,nick:nick,t:Date.now()}))}catch(_){}
                const gid=r.gameId||targetGame;
                const path=gid==='lobby'?'/lobby/':(gid?'/games/'+encodeURIComponent(gid)+'/':location.pathname);
                location.href=path+'?room='+encodeURIComponent(r.code);
            });
            setTimeout(function(){try{el.remove()}catch(_){}},30000);
        });
    }

    /* Public probe for the 24h guest resume token. Returns the stored
       record only when it's still within TTL and (if gameId is passed)
       matches the current game. Consumers use this to render a
       "이전 방으로 돌아가기" prompt without duplicating the TTL/gameId
       gating logic. Returns null otherwise. */
    function peekLastRoom(opts){
        opts=opts||{};
        try{
            var raw=localStorage.getItem('lp_lastRoom');
            if(!raw)return null;
            var rec=JSON.parse(raw);
            if(!rec||!rec.code||!rec.pin)return null;
            if(Date.now()-(rec.t||0)>24*60*60*1000){
                try{localStorage.removeItem('lp_lastRoom')}catch(_){}
                return null;
            }
            if(opts.gameId&&rec.gameId&&rec.gameId!==opts.gameId)return null;
            return rec;
        }catch(_){return null}
    }

    /* ============ WebSocket pre-warming ============
       Supabase Realtime opens its WebSocket lazily — on the first
       channel.subscribe(). On a fresh page load with cold DNS + TLS,
       that handshake takes 200-500ms on phones (more on flaky LTE),
       and it sits squarely on the critical path of "user clicks
       Create Room → modal can show the code". We can hide that latency
       by warming the socket as soon as the game page is parsed.

       Pattern adopted from Discord / Slack desktop apps, which
       open their gateway WS at app launch — long before the user
       clicks anything that needs it. Cost is one idle WS connection
       (Supabase free tier allows 200 concurrent, our peak is far
       below that), benefit is a hot path for the next channel.

       Only warms on /games/* — home page rarely triggers a real-time
       action, and /messages/ etc. have their own auth-gated boot. */
    function _prewarmRealtime(){
        if(!/^\/games\//.test(location.pathname))return;
        if(window._lpRtPrewarmed)return; window._lpRtPrewarmed=true;
        waitForSupabase(8000).then(function(sb){
            try{
                var warm=sb.channel('lp-warm-'+shortId(),{config:{broadcast:{self:false,ack:false}}});
                warm.subscribe(function(status){
                    if(status==='SUBSCRIBED'){
                        /* Free the channel quickly so we don't pin a
                           server-side slot. The underlying socket stays
                           connected for ~30s afterwards which is well
                           past when the user typically clicks Create. */
                        setTimeout(function(){try{sb.removeChannel(warm)}catch(_){}},800);
                    }
                });
            }catch(_){}
        }).catch(function(){});
    }
    if(document.readyState==='loading'){
        document.addEventListener('DOMContentLoaded',_prewarmRealtime);
    }else{
        _prewarmRealtime();
    }

    window.LpRoom={
        hostCreate:hostCreate,
        guestJoin:guestJoin,
        probeRoom:probeRoom,
        parseRoomInput:parseRoomInput,
        detectAutoJoinParams:detectAutoJoinParams,
        showHostModal:showHostModal,
        showGuestJoinModal:showGuestJoinModal,
        showHomeJoinModal:showHomeJoinModal,
        detectGuestIntent:detectGuestIntent,
        normalizeOnlineBtn:normalizeOnlineBtn,
        tryResumeHost:tryResumeHost,
        peekLastRoom:peekLastRoom,
        /* Exposed so games with their own join UI (e.g. quiz's vJoin
           view) can render the same minimal "Connecting…" pill instead
           of flashing a redundant join form. Returns the DOM element
           — caller is responsible for removing it (or just ignoring
           it; it's harmless to leave). */
        showConnectingPill:_showConnectingPill,
        hideConnectingPill:function(){var el=document.getElementById('lpRoomConnPill');if(el)try{el.remove()}catch(_){}},
        _injectStyles:injectStyles
    };
})();
