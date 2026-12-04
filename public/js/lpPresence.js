/*
  Lucky Please — Presence module
  ================================
  Tracks who is online / do-not-disturb / appear-offline in real time,
  matching the UX shipped by Kakao / Line / Discord:

    • online   — green dot. Normal available state. Can receive invites.
    • dnd      — orange dot. "방해금지". Shown as online to friends but
                 game invites are blocked + notifications suppressed.
    • offline  — grey dot. "숨김". Untracked from the presence channel
                 entirely, so other clients see us as fully offline even
                 while the tab is open. manual_status is still persisted
                 in the profiles row so the state survives tab close.

  Architecture:
    1. profiles.manual_status is the user's persistent intent.
    2. A single Supabase Realtime Presence channel (`lp_presence`) is
       joined by every authenticated tab. track() payload includes
       manual_status so other clients can colour the indicator
       correctly (online vs dnd). 'offline' mode UNTRACKS rather than
       tracking — the only way to truly disappear.
    3. A 45-second presence_heartbeat() RPC updates last_seen_at so we
       have a server-side freshness signal if the realtime channel
       flakes.
    4. Public API is observer-based — UI modules register a callback
       and get re-notified whenever the status map changes.

  Scale note: a single global channel means every client sees every
  other online user. Fine for now; at >5k concurrent users we'd
  partition by friendship (per-user channels instead). Defer.
*/
(function(){
    if (window.LpPresence) return;

    const HEARTBEAT_MS = 45 * 1000;

    let _channel       = null;
    let _hbTimer       = null;
    let _myStatus      = 'online';   /* persisted status, mirrored to UI */
    const _statusMap   = new Map();  /* user_id → 'online'|'dnd'|'offline' */
    let _listeners     = [];
    let _booted        = false;
    let _bootingPromise= null;
    let _accountId = null;
    let _generation = 0;
    const sessionKey = window.crypto?.randomUUID?.();
    let revision = 0, lastPublished = '', publishTimer, publishSoon, pageGone = false;
    let credential = null, roomApi = null, watchedRoom = null;
    let roomListeners = [];
    const activityListeners = new Set();
    let activities = new Map(), readPending = null, readTimer, lastRead = 0;
    const ACTIVITY_POLL = 10000;

    async function sessionFor(id) {
        if (!id || id !== _accountId) return null;
        const {data} = await getSupabase().auth.getSession();
        if (data?.session?.user.id !== id || id !== _accountId) return null;
        credential = data.session;
        return credential;
    }
    function rpc(session, name, args) {
        return getSupabase().rpc(name, args).setHeader('Authorization', 'Bearer ' + session.access_token);
    }
    function wireRooms() {
        const api = window.LpRooms;
        if (!api?.on || !api?.current || api === roomApi) return;
        roomApi = api;
        const follow = () => {
            const room = api.current();
            if (room !== watchedRoom) {
                roomListeners.forEach(off => off());
                watchedRoom = room;
                roomListeners = room ? ['roster','phase','state','net','hostlost','hostback','detached'].map(ev => room.on(ev, schedulePublish)) : [];
            }
            schedulePublish();
        };
        api.on('room', follow);
        api.on('left', follow);
        follow();
    }
    function schedulePublish() {
        if (!publishSoon && _accountId) publishSoon = setTimeout(() => {
            publishSoon = null;
            publish();
        }, 120);
    }
    function activityState(withdraw) {
        const online = !withdraw && !document.hidden && !pageGone && _myStatus !== 'offline';
        const match = online && /^\/games\/([a-z0-9-]+)(?:\/|$)/.exec(location.pathname);
        /* 방해 금지: 친구에게는 '방해 금지' 표시만 보인다 — 어느 게임인지도 올리지 않는다(방 코드는 어차피 online 일 때만) */
        const game = _myStatus === 'online' && match && window.LpGames?.has(match[1]) ? match[1] : null;
        const room = game && window.LpRooms?.current?.();
        const multiplayer = game && window.LpGames?.get(game)?.mp;
        const open = _myStatus === 'online' && multiplayer?.v === 'v2' && !multiplayer.later &&
            room && room.gameId === game && room.friendJoinable?.();
        return {p_online:online, p_game_id:game, p_room_code:open ? room.code : null, p_room_fp:open ? room.fp : null};
    }
    function publish(force = false, withdraw = false) {
        if (!credential || !sessionKey) return;
        wireRooms();
        const state = activityState(withdraw);
        const signature = JSON.stringify(state);
        if (signature === lastPublished && (!force || !state.p_online)) return;
        lastPublished = signature;
        const args = {...state, p_session:sessionKey, p_revision:++revision};
        const sent = revision;
        function retry() { if (sent === revision) lastPublished = ''; }
        // On mobile, the document may freeze before the client's normal request finishes.
        if (!state.p_online && typeof SUPABASE_URL !== 'undefined' && typeof SUPABASE_ANON_KEY !== 'undefined') {
            fetch(SUPABASE_URL + '/rest/v1/rpc/publish_friend_activity', {
                method:'POST', keepalive:true,
                headers:{apikey:SUPABASE_ANON_KEY, Authorization:'Bearer ' + credential.access_token, 'Content-Type':'application/json'},
                body:JSON.stringify(args)
            }).then(r => { if (!r.ok) retry(); }).catch(retry);
        } else {
            Promise.resolve(rpc(credential,'publish_friend_activity',args)).then(r => { if (r.error) retry(); }).catch(retry);
        }
    }
    async function refreshFriendActivities() {
        if (document.hidden || !_accountId) return false;
        if (readPending) return readPending;
        const id = _accountId, epoch = _generation;
        const work = (async () => {
            const session = await sessionFor(id);
            if (!session) return false;
            const {data,error} = await rpc(session,'get_friend_activities',{});
            if (error || !Array.isArray(data) || epoch !== _generation) return false;
            const next = new Map();
            for (const row of data) {
                if (row.friend_id && row.activity_id) {
                    // Do-not-disturb shows the status only. The server already withholds the game; this covers a server not yet migrated.
                    const masked = row.status === 'dnd' ? {...row, game_id:null, can_join:false} : row;
                    next.set(row.friend_id, Object.freeze({...masked}));
                }
            }
            activities = next;
            lastRead = Date.now();
            for (const cb of activityListeners) { try { cb(); } catch (_) {} }
            return true;
        })().catch(() => false);
        readPending = work;
        try { return await work; } finally { if (readPending === work) readPending = null; }
    }
    function getActivity(friendId) {
        if (Date.now() - lastRead > 75000) return null;
        return activities.get(friendId) || null;
    }
    function watchFriendActivities(cb) {
        activityListeners.add(cb);
        if (lastRead && Date.now() - lastRead < ACTIVITY_POLL) {
            try { cb(); } catch (_) {}
        } else refreshFriendActivities();
        if (!readTimer) readTimer = setInterval(refreshFriendActivities, ACTIVITY_POLL);
        return () => {
            activityListeners.delete(cb);
            if (!activityListeners.size) { clearInterval(readTimer); readTimer = null; }
        };
    }
    let loadingJoinTools = null;
    function ensureJoinTools() {
        if (window.LpRooms?.probeFriendRoom && window.LpGames?.url) return Promise.resolve();
        if (loadingJoinTools) return loadingJoinTools;
        const load = path => new Promise((resolve,reject) => {
            const node = document.createElement('script');
            const version = document.querySelector('meta[name="lp-build"]')?.content;
            node.src = '/js/' + path + '.js' + (version ? '?v=' + encodeURIComponent(version) : '');
            node.onload = resolve;
            node.onerror = () => { node.remove(); reject(new Error('load ' + path)); };
            document.head.appendChild(node);
        });
        const work = typeof window.lpRoomsLoad === 'function' ? window.lpRoomsLoad() : Promise.all([
            window.LpGames?.url ? null : load('lpGames'),
            window.LpRooms?.probeFriendRoom ? null : load('lpRoomsCore')
        ]);
        loadingJoinTools = Promise.resolve(work).finally(() => { loadingJoinTools = null; });
        return loadingJoinTools;
    }
    // What the follower is told before entering in anything other than a plain seat.
    const FOLLOW_NOTE = {
        ko:{bot:'게임이 진행 중이에요. 봇 자리를 이어받아 바로 참여합니다.',watch:'지금은 바로 참여할 수 없어 관전으로 들어갑니다.',next:'이번 판은 진행 중이에요. 들어가서 기다렸다가 다음 판부터 참여합니다.'},
        en:{bot:'A game is in progress. You will take over a bot seat and play right away.',watch:'You cannot play in this one right now, so you will join as a spectator.',next:'This round is in progress. You will wait inside and play from the next round.'},
        ja:{bot:'ゲームが進行中です。ボットの席を引き継いですぐに参加します。',watch:'いまはすぐに参加できないため、観戦で入ります。',next:'このラウンドは進行中です。中で待って、次のラウンドから参加します。'},
        zh:{bot:'游戏正在进行。你将接替一个机器人的座位并立即参加。',watch:'现在无法直接参加，你将以观战方式进入。',next:'本局正在进行。你将在房间内等待，从下一局开始参加。'},
        es:{bot:'La partida está en curso. Ocuparás el asiento de un bot y jugarás enseguida.',watch:'Ahora no puedes jugar en esta partida. Entrarás como espectador.',next:'Esta ronda está en curso. Esperarás dentro y jugarás desde la siguiente.'},
        pt:{bot:'A partida está em andamento. Você assume o lugar de um bot e joga na hora.',watch:'Agora não dá para jogar nesta partida. Você entra como espectador.',next:'Esta rodada está em andamento. Você espera lá dentro e joga a partir da próxima.'}
    };
    const FOLLOW_ASK = {ko:'따라갈까요?',en:'Follow?',ja:'ついていきますか？',zh:'要跟随加入吗？',es:'¿Seguir?',pt:'Seguir?'};
    let joining = false;
    async function joinFriend(friendId, activity, expectedUserId) {
        const id = _accountId, epoch = _generation;
        const fail = error => ({ok:false,error});
        if (joining || !id || (expectedUserId && expectedUserId !== id)) return fail('cancelled');
        if (!activity?.can_join || activity.friend_id !== friendId || !activity.activity_id) return fail('unavailable');
        joining = true;
        try {
            const session = await sessionFor(id);
            if (!session) return fail('cancelled');
            const {data,error} = await rpc(session,'get_friend_join_target',{p_friend_id:friendId,p_activity_id:activity.activity_id});
            if (epoch !== _generation) return fail('cancelled');
            if (error) return fail('network');
            const target = data?.[0];
            if (!target || target.game_id !== activity.game_id || !/^[2-9A-HJKMNP-TV-Z]{6}$/.test(target.room_code) ||
                !/[A-Z]/.test(target.room_code) || !/^[A-Za-z0-9_-]{22}$/.test(target.room_fp)) return fail('unavailable');
            await ensureJoinTools();
            const {room_code:code, room_fp:fp, game_id:game} = target;
            const url = window.LpGames?.url(game, code);
            if (!url || window.LpGames.get(game)?.mp?.v !== 'v2') return fail('unavailable');
            // The live host says what following means right now: sit down, take a bot seat, watch, or wait for the next round.
            const probed = await window.LpRooms.probeFriendRoom(code, fp, game);
            const mode = probed === true ? 'play' : probed;
            if (!['play','bot','watch','next'].includes(mode)) return fail('unavailable');
            if (!await sessionFor(id) || epoch !== _generation) return fail('cancelled');
            const room = window.LpRooms.current();
            if (room?.code === code && room.fp === fp) return {ok:true};
            const lang = (new URLSearchParams(location.search).get('lang') || localStorage.getItem('luckyplz_lang') || document.documentElement.lang || 'en').slice(0,2);
            const note = mode === 'play' ? '' : (FOLLOW_NOTE[lang] || FOLLOW_NOTE.en)[mode];
            if (note && !room && !window.confirm(note + ' ' + (FOLLOW_ASK[lang] || FOLLOW_ASK.en))) return fail('cancelled');
            if (room) {
                const prompt = {ko:'현재 방을 떠나 친구의 방에 참가할까요?',en:'Leave this room to join your friend?',ja:'今の部屋を退出してフレンドの部屋に参加しますか？',zh:'离开当前房间并加入好友的房间吗？',es:'¿Salir de esta sala para unirte a tu amigo?',pt:'Sair desta sala para entrar na sala do seu amigo?'};
                if (!window.confirm((note ? note + '\n' : '') + (prompt[lang] || prompt.en))) return fail('cancelled');
            }
            let nick;
            if (!window.LpRooms.profile.get().nick && window.ensureProfile) {
                const identity = await window.ensureProfile().catch(() => null);
                if (identity?.signedIn && !identity.needsSetup && identity.profile?.id === id) nick = identity.profile.nickname;
                if (!await sessionFor(id) || epoch !== _generation) return fail('cancelled');
            }
            sessionStorage.setItem('lp_friend_join', JSON.stringify({viewer:id, friend:friendId, activity:activity.activity_id, game, code, fp, nick, mode}));
            location.assign(url + '&fj=1#k=' + fp);
            return {ok:true};
        } catch (_) { return fail('network'); }
        finally { joining = false; }
    }

    /* ---- Boot ------------------------------------------------- */
    /* Idempotent — can be called multiple times (on auth change or
       manually from a page). Second call is a no-op. */
    async function boot() {
        if (_booted) return;
        if (_bootingPromise) return _bootingPromise;
        _bootingPromise = (async () => {
            const epoch = _generation;
            const user = await getUser();
            if (_generation !== epoch) return;
            if (!user) { _bootingPromise = null; return; }
            _accountId = user.id;
            const sb = getSupabase();

            /* Read persisted status. If the row doesn't have
               manual_status yet (migration ran but setup never saved),
               default to 'online'. */
            try {
                const { data: prof } = await sb.from('profiles')
                    .select('manual_status').eq('id', user.id).maybeSingle();
                if (_generation === epoch && prof && prof.manual_status) { _myStatus = prof.manual_status; _notify(); }
            } catch (_) { /* ignore — keep default 'online' */ }

            if (_generation !== epoch) return;
            const verified = await sessionFor(user.id);
            if (_generation !== epoch) return;
            if (!verified) {
                _teardown();
                const replacement = (await getSupabase().auth.getSession()).data?.session;
                if (replacement && replacement.user.id !== user.id) setTimeout(() => boot().catch(() => {}), 0);
                return;
            }
            publish();
            clearInterval(publishTimer);
            publishTimer = setInterval(() => publish(true), 25000);
            if (activityListeners.size) refreshFriendActivities();
            _startHeartbeat();
            // An unavailable realtime transport must not suspend DB-backed friend presence.
            _connect(user.id).catch(() => {});
            _booted = true;
        })();
        const work = _bootingPromise;
        try { await work; } finally { if (_bootingPromise === work) _bootingPromise = null; }
    }

    async function _connect(myId) {
        const sb = getSupabase();
        _channel = sb.channel('lp_presence', {
            config: { presence: { key: myId } }
        });
        const channel = _channel;
        channel.on('presence', { event: 'sync' }, () => {
            if (channel !== _channel) return;
            _statusMap.clear();
            const state = _channel.presenceState() || {};
            for (const [userId, entries] of Object.entries(state)) {
                /* Multiple entries = same user from multiple tabs.
                   If ANY tab reports dnd, we show dnd (stricter wins).
                   Otherwise online. */
                let status = 'online';
                for (const e of entries) {
                    const s = (e && e.manual_status) || 'online';
                    if (s === 'dnd') { status = 'dnd'; break; }
                }
                _statusMap.set(userId, status);
            }
            _notify();
        });
        await new Promise((resolve) => {
            channel.subscribe(async (status) => {
                if (channel !== _channel || status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') return resolve();
                if (status === 'SUBSCRIBED') {
                    await _track();
                    resolve();
                }
            });
        });
    }

    /* Track (or untrack) based on current _myStatus. 'offline' is the
       appear-offline mode — we explicitly untrack so other clients'
       presence state for us is empty. */
    async function _track() {
        if (!_channel) return;
        try {
            if (_myStatus === 'offline') {
                await _channel.untrack();
            } else {
                await _channel.track({
                    manual_status: _myStatus,
                    online_at: new Date().toISOString()
                });
            }
        } catch (_) { /* channel not subscribed yet — retry on next call */ }
    }

    function _startHeartbeat() {
        if (_hbTimer) clearInterval(_hbTimer);
        function beat() { Promise.resolve(getSupabase().rpc('presence_heartbeat')).catch(() => {}); }
        _hbTimer = setInterval(beat, HEARTBEAT_MS);
        /* Fire once immediately so last_seen_at reflects this session
           from the start. */
        beat();
    }

    function _notify() {
        for (const cb of _listeners) {
            try { cb({ statusMap: _statusMap, myStatus: _myStatus }); } catch (_) {}
        }
    }

    /* ---- Public API ------------------------------------------ */
    async function setMyStatus(status) {
        if (!['online','dnd','offline'].includes(status)) return { ok:false, error:'bad_status' };
        try {
            const account = _accountId, epoch = _generation, session = await sessionFor(account);
            if (!session) return {ok:false,error:'signed_out'};
            const { error } = await rpc(session,'set_manual_status', { p_status: status });
            if (_generation !== epoch) return {ok:false,error:'signed_out'};
            if (error) return { ok:false, error: error.message };
            _myStatus = status;
            publish();
            await _track();
            _notify();
            return { ok:true, status };
        } catch (e) {
            return { ok:false, error: String(e) };
        }
    }

    function getMyStatus() { return _myStatus; }

    /* Returns the live status of a given user id:
         'online' | 'dnd' | 'offline'
       'offline' is the default when the user isn't in the presence map
       — either they never connected, they disconnected, or they're in
       appear-offline mode. All three look the same to friends. */
    function getStatus(userId) {
        if (!userId) return 'offline';
        return _statusMap.get(userId) || 'offline';
    }

    /* Subscribe to status map changes. Returns an unsubscribe fn.
       Callback gets { statusMap, myStatus } — statusMap is a live
       reference so caller should snapshot values they need to keep. */
    function onChange(cb) {
        _listeners.push(cb);
        /* Fire once right away so the caller gets the current state
           without needing a separate read. */
        try { cb({ statusMap: _statusMap, myStatus: _myStatus }); } catch (_) {}
        return () => { _listeners = _listeners.filter(x => x !== cb); };
    }

    /* ---- Auto-boot / teardown -------------------------------- */
    /* Boot when supabase-config.js finishes loading and the user is
       authenticated. Also boot on SIGNED_IN events (login tab). On
       SIGNED_OUT, tear down — next login will reboot fresh. */
    function _wireAuth() {
        try {
            getSupabase().auth.onAuthStateChange((event, session) => {
                if (event === 'SIGNED_IN' || (event === 'INITIAL_SESSION' && session)) {
                    if (_accountId && session?.user?.id !== _accountId) _teardown();
                    setTimeout(() => boot().catch(() => {}), 0);
                }
                else if (event === 'SIGNED_OUT')  _teardown();
                if (session?.user?.id === _accountId && session.access_token) credential = session;
            });
        } catch (_) { setTimeout(_wireAuth, 200); }
    }

    function _teardown() {
        publish(false, true);
        clearInterval(publishTimer);
        clearTimeout(publishSoon);
        publishSoon = null;
        credential = null;
        lastPublished = '';
        activities.clear();
        readPending = null;
        lastRead = 0;
        _generation++;
        _bootingPromise = null;
        _accountId = null;
        _myStatus = 'online';
        if (_hbTimer) { clearInterval(_hbTimer); _hbTimer = null; }
        if (_channel) { try { getSupabase().removeChannel(_channel); } catch (_) {} _channel = null; }
        _statusMap.clear();
        _notify();
        _booted = false;
    }

    window.addEventListener('beforeunload', () => {
        if (_channel) { try { getSupabase().removeChannel(_channel); } catch (_) {} }
    });
    document.addEventListener('visibilitychange', () => {
        publish();
        if (!document.hidden && activityListeners.size) refreshFriendActivities();
    });
    window.addEventListener('pagehide', () => { pageGone = true; publish(false,true); });
    window.addEventListener('pageshow', () => { pageGone = false; publish(true); });
    window.addEventListener('online', () => { publish(true); if (activityListeners.size) refreshFriendActivities(); });
    window.addEventListener('lp:rooms-ready', wireRooms);

    /* Kick boot — non-fatal if called before auth is ready (getUser
       returns null, boot() no-ops). */
    _wireAuth();
    (async () => { try { await boot(); } catch (_) {} })();

    window.LpPresence = {
        boot, setMyStatus, getMyStatus, getStatus, onChange, refreshFriendActivities,
        watchFriendActivities, getActivity, joinFriend
    };
})();
