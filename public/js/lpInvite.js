/*
  Lucky Please — Game Invite module
  ==================================
  End-to-end flow for "host invites a friend to an opened game":

    Host side:                              Guest side:
    ----------                              -----------
    LpInvite.sendInvite(to, type, url) ──►  inbox channel INSERT
           │                                     │
           │                                     ▼
           │                                GLOBAL TOAST with
           │                                [수락] [거절] buttons
           │                                     │
           │    respond_game_invite RPC  ◄───────┘
           ▼
    onInviteResponse(cb) fires {action, ...}
    Host shows "XXX가 수락했어요" and knows the guest
    is about to join the room.

  Design choices:
    • The toast lives on EVERY page (via siteFooter.js) so the guest
      sees it whether they're on /games/lotto/, /messages/, /me/, or
      the home page. Accept navigates to the host's game URL.
    • One active toast at a time — if a second invite arrives while
      the first is on screen, the first is auto-dismissed (latest
      wins). Stale invites are less confusing than a queue.
    • 2-minute server-side TTL; the client shows a 60-second countdown
      so the user knows it'll disappear. Server-side expiry is
      authoritative — late Accept returns {ok:false, error:'expired'}.
    • Sender presence gate: the UI only offers friends that
      get_friend_activities reports online. The server does NOT refuse an
      invite to a hidden friend (that would reveal "appear offline"); it
      stores it and the hidden friend's client stays silent.
    • Self-invite guard on server so host-clicking-themselves is a
      no-op.
*/
(function(){
    if (window.LpInvite) return;

    let _channel       = null;
    let _booted        = false;
    let _bootingPromise= null;
    let _listeners     = { incoming: [], response: [] };
    let _toastEl       = null;
    let _toastTimer    = null;
    let _toastCountdown= null;
    let _recipientId = null;
    let _latestId = null;
    let _generation = 0;

    /* ---- Boot --------------------------------------------- */
    async function boot() {
        if (_booted) return;
        if (_bootingPromise) return _bootingPromise;
        _bootingPromise = (async () => {
            const epoch = _generation;
            const user = await getUser();
            if (epoch !== _generation) return;
            if (!user) { _bootingPromise = null; return; }
            _recipientId = user.id;
            const sb = getSupabase();

            /* Two subscriptions piggybacked on one channel.
               INSERT where to_id=me   → toast
               UPDATE where from_id=me → "friend responded" callback */
            _channel = sb.channel('lp_invite_' + user.id.slice(0,8));

            _channel.on('postgres_changes', {
                event: 'INSERT', schema: 'public', table: 'game_invites',
                filter: 'to_id=eq.' + user.id
            }, (payload) => {
                _handleIncoming(payload.new);
            });

            _channel.on('postgres_changes', {
                event: 'UPDATE', schema: 'public', table: 'game_invites',
                filter: 'from_id=eq.' + user.id
            }, (payload) => {
                const row = payload.new;
                /* Only fire for terminal states — pending→pending updates
                   would be noise. */
                if (row && row.status && row.status !== 'pending') {
                    for (const cb of _listeners.response) {
                        try { cb(row); } catch (_) {}
                    }
                }
            });

            const channel = _channel;
            channel.subscribe(status => {
                if (_channel === channel && status === 'SUBSCRIBED') catchUp();
            });
            _booted = true;
            _wirePresence();
        })();
        try { await _bootingPromise; } finally { _bootingPromise = null; }
    }

    async function catchUp() {
        const id = _recipientId;
        if (!id) return;
        try {
            const { data } = await getSupabase().from('game_invites')
                .select('id,from_id,to_id,game_type,status,created_at')
                .eq('to_id',id).eq('status','pending')
                .gte('created_at',new Date(Date.now()-120000).toISOString())
                .order('created_at',{ascending:false}).limit(1);
            if (id === _recipientId && data?.length) _handleIncoming(data[0]);
        } catch (_) {}
    }
    document.addEventListener('visibilitychange', () => { if (!document.hidden) catchUp(); });
    /* A hidden member going online: a still-fresh invite (<2 min) is shown now, not only after the next tab switch. */
    let _presWired = false;
    function _wirePresence() {
        if (_presWired || !window.LpPresence || !window.LpPresence.onChange) return;
        _presWired = true;
        window.LpPresence.onChange(() => {
            if (window.LpPresence.hiddenNow && window.LpPresence.hiddenNow()) return;
            catchUp();
        });
    }

    async function _handleIncoming(row) {
        if (!row || row.status !== 'pending' || row.to_id !== _recipientId || _latestId === row.id) return;
        /* Appear offline: an invitation is neither shown nor answered, so the sender sees what an offline friend
           looks like (a pending invite nobody answers). The server stores it for hidden friends on purpose
           (2026-12-06) — a missing row would be the tell. A still-fresh one shows when the member is visible. */
        /* Take the dedupe slot BEFORE the await: realtime and catchUp() can deliver the same row together. */
        const previousId = _latestId;
        _latestId = row.id;
        if (window.LpPresence && window.LpPresence.isHidden && await window.LpPresence.isHidden()) {
            // Hidden: nothing was shown, so release the slot — the same row may be shown once the member is visible.
            if (_latestId === row.id) _latestId = previousId;
            return;
        }

        /* Fire onIncoming listeners first — pages can suppress the
           default toast if they want to show their own UI. */
        let suppressed = false;
        for (const cb of _listeners.incoming) {
            try { if (cb(row) === true) suppressed = true; } catch (_) {}
        }
        if (suppressed) return;

        /* DND mode — persist no toast + auto-decline after a tick so
           the host gets a fast signal. */
        if (window.LpPresence && ['dnd','unknown'].includes(LpPresence.getMyStatus())) {
            respond(row.id, 'decline');
            return;
        }

        _showToast(row);
    }

    /* ---- Toast UI ---------------------------------------- */
    /* Built from scratch (no library) so it works on every page
       without extra CSS dependencies. Lives at the top-right, slides
       in, dismisses on click outside / escape / timeout. */
    function _ensureToastStyles() {
        if (document.getElementById('lp-invite-toast-css')) return;
        const css = `
        .lp-invite-toast{
            position:fixed;top:18px;right:18px;z-index:9999;
            min-width:280px;max-width:360px;
            background:linear-gradient(160deg,rgba(22,22,42,.95),rgba(12,12,28,.98));
            border:1px solid rgba(0,217,255,.35);border-radius:14px;
            box-shadow:0 16px 40px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,255,255,.05);
            backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);
            color:#fff;font-family:'Noto Sans KR',sans-serif;
            padding:14px 16px;animation:lpIvSlide .22s ease-out;
        }
        @keyframes lpIvSlide{from{opacity:0;transform:translateX(24px)}to{opacity:1;transform:translateX(0)}}
        .lp-invite-toast .lp-iv-head{display:flex;align-items:center;gap:8px;margin-bottom:6px;font-size:.72em;letter-spacing:.08em;text-transform:uppercase;color:rgba(0,217,255,.85);font-weight:800}
        .lp-invite-toast .lp-iv-body{font-size:.96em;line-height:1.45;margin-bottom:4px;font-weight:600}
        .lp-invite-toast .lp-iv-nick{color:#FFE66D;font-weight:900;overflow-wrap:anywhere}
        .lp-invite-toast .lp-iv-game{color:#00D9FF;font-weight:900}
        .lp-invite-toast .lp-iv-timer{font-size:.72em;color:rgba(255,255,255,.35);margin-bottom:10px}
        .lp-invite-toast .lp-iv-actions{display:flex;gap:8px}
        .lp-invite-toast button{
            flex:1;padding:9px 12px;border-radius:10px;border:0;cursor:pointer;
            font-family:inherit;font-size:.88em;font-weight:800;letter-spacing:.02em;
            transition:filter .15s,transform .12s;
        }
        .lp-invite-toast button:active{transform:translateY(1px)}
        .lp-invite-toast .lp-iv-accept{background:linear-gradient(135deg,#00FF88,#00D9FF);color:#00201A}
        .lp-invite-toast .lp-iv-accept:hover{filter:brightness(1.08)}
        .lp-invite-toast .lp-iv-decline{background:rgba(255,255,255,.07);color:rgba(255,255,255,.85);border:1px solid rgba(255,255,255,.1)}
        .lp-invite-toast .lp-iv-decline:hover{background:rgba(255,255,255,.12)}
        @media (max-width:560px){
            .lp-invite-toast{top:auto;bottom:86px;right:10px;left:10px;max-width:none}
        }
        `;
        const style = document.createElement('style');
        style.id = 'lp-invite-toast-css';
        style.textContent = css;
        document.head.appendChild(style);
    }

    function _dismissToast() {
        if (_toastTimer)      { clearTimeout(_toastTimer);   _toastTimer = null; }
        if (_toastCountdown)  { clearInterval(_toastCountdown); _toastCountdown = null; }
        if (_toastEl)         { _toastEl.remove(); _toastEl = null; }
    }

    async function _showToast(inv) {
        _ensureToastStyles();
        _dismissToast();

        let fromNick = IVT().friend, fromTag = null;
        try {
            const load = fields => getSupabase().from('profiles').select(fields).eq('id', inv.from_id).maybeSingle();
            let result = await load('nickname, battle_tag');
            if (isMissingProfileColumn(result.error)) result = await load('nickname');
            if (result.data) {
                fromNick = result.data.nickname || fromNick;
                fromTag = result.data.battle_tag;
            }
        } catch (_) {}

        if (inv.id !== _latestId || inv.to_id !== _recipientId) return;
        const game = _humanGame(inv.game_type);
        const el = document.createElement('div');
        el.className = 'lp-invite-toast';
        el.setAttribute('role', 'alert');
        const ivt = IVT();
        el.innerHTML =
            '<div class="lp-iv-head">' + ivt.head + '</div>' +
            '<div class="lp-iv-body">' + ivt.bodyFmt
                .replace('{nick}', '<span class="lp-iv-nick">' + _esc(fromNick) + (fromTag ? ' (' + _esc(fromTag) + ')' : '') + '</span>')
                .replace('{game}', '<span class="lp-iv-game">' + _esc(game) + '</span>') + '</div>' +
            '<div class="lp-iv-timer" data-remaining="60">' + ivt.timerFmt.replace('{s}', 60) + '</div>' +
            '<div class="lp-iv-actions">' +
                '<button class="lp-iv-decline" type="button">' + ivt.decline + '</button>' +
                '<button class="lp-iv-accept" type="button">' + ivt.accept + '</button>' +
            '</div>';
        document.body.appendChild(el);
        _toastEl = el;

        const timerEl = el.querySelector('[data-remaining]');
        let left = Math.min(120, Math.max(0, Math.ceil((Date.parse(inv.created_at) + 120000 - Date.now()) / 1000)));
        if (!Number.isFinite(left)) left = 60;
        if (!left) { _dismissToast(); return; }
        timerEl.textContent = IVT().timerFmt.replace('{s}', left);
        _toastCountdown = setInterval(() => {
            left -= 1;
            if (left <= 0) { _dismissToast(); return; }
            if (timerEl) timerEl.textContent = IVT().timerFmt.replace('{s}', left);
        }, 1000);

        el.querySelector('.lp-iv-accept').addEventListener('click', async () => {
            _dismissToast();
            const r = await respond(inv.id, 'accept');
            const destination = r.ok && safeInviteUrl(r.game_url, inv.game_type);
            if (destination) {
                location.assign(destination);
            } else if (r.error === 'expired') {
                _flash(IVT().expired);
            } else {
                _flash(IVT().acceptFail + (r.error || 'unknown'));
            }
        });
        el.querySelector('.lp-iv-decline').addEventListener('click', async () => {
            _dismissToast();
            respond(inv.id, 'decline');
        });

        _toastTimer = setTimeout(_dismissToast, left * 1000);
    }

    /* ── UI i18n (2026-08-20) — 토스트가 한국어 고정이라 비한국어
       사용자에게 초대 UI 가 한국어로 노출됐다. SEO 5개 언어 + en 폴백. */
    const IV_I18N = {
        zh:{friend:'好友',head:'🎮 游戏邀请',bodyFmt:'{nick} 邀请你一起玩{game}！',timerFmt:'剩余 {s} 秒',
            decline:'拒绝',accept:'接受',expired:'邀请已过期。',acceptFail:'无法接受邀请：',game:'游戏',games:{}},
        ko:{friend:'친구',head:'🎮 게임 초대',bodyFmt:'{nick}님이 {game} 에 초대했어요!',
            timerFmt:'{s}초 남음',decline:'거절',accept:'수락',
            expired:'초대가 만료됐어요.',acceptFail:'수락 실패: ',game:'게임',
            games:{lotto:'로또',roulette:'룰렛',ladder:'사다리',dice:'주사위',team:'팀 나누기',bingo:'빙고','car-racing':'카레이싱',yut:'윷놀이',ludo:'루도',reversi:'리버시','prism-hex':'프리즘 헥스','mahjong-tw':'대만 마작'}},
        en:{friend:'A friend',head:'🎮 Game invite',bodyFmt:'{nick} invited you to {game}!',
            timerFmt:'{s}s left',decline:'Decline',accept:'Accept',
            expired:'The invite expired.',acceptFail:'Accept failed: ',game:'a game',
            games:{lotto:'Lotto',roulette:'Roulette',ladder:'Ladder',dice:'Dice',team:'Team Picker',bingo:'Bingo','car-racing':'Car Racing',yut:'Yut Nori',ludo:'Ludo',reversi:'Reversi','prism-hex':'Prism Hex','mahjong-tw':'Taiwanese Mahjong'}},
        ja:{friend:'友だち',head:'🎮 ゲーム招待',bodyFmt:'{nick}さんが{game}に招待しました！',
            timerFmt:'残り{s}秒',decline:'断る',accept:'参加する',
            expired:'招待の期限が切れました。',acceptFail:'参加に失敗: ',game:'ゲーム',
            games:{lotto:'ロト',roulette:'ルーレット',ladder:'あみだくじ',dice:'サイコロ',team:'チーム分け',bingo:'ビンゴ','car-racing':'カーレース',yut:'ユンノリ',ludo:'ルドー',reversi:'リバーシ','prism-hex':'プリズムヘックス','mahjong-tw':'台湾麻雀'}},
        es:{friend:'Un amigo',head:'🎮 Invitación a jugar',bodyFmt:'¡{nick} te invita a jugar {game}!',
            timerFmt:'Quedan {s} s',decline:'Rechazar',accept:'Aceptar',
            expired:'La invitación caducó.',acceptFail:'Error al aceptar: ',game:'un juego',
            games:{lotto:'Lotería',roulette:'Ruleta',ladder:'Escalera',dice:'Dados',team:'Equipos',bingo:'Bingo','car-racing':'Carrera',yut:'Yut Nori',ludo:'Ludo',reversi:'Reversi','prism-hex':'Prism Hex','mahjong-tw':'Mahjong Taiwanés'}},
        pt:{friend:'Um amigo',head:'🎮 Convite de jogo',bodyFmt:'{nick} está te chamando pra jogar {game}!',
            timerFmt:'Faltam {s} s',decline:'Recusar',accept:'Aceitar',
            expired:'O convite expirou.',acceptFail:'Falha ao aceitar: ',game:'um jogo',
            games:{lotto:'Loteria',roulette:'Roleta',ladder:'Escada',dice:'Dados',team:'Times',bingo:'Bingo','car-racing':'Corrida',yut:'Yut Nori',ludo:'Ludo',reversi:'Reversi','prism-hex':'Prism Hex','mahjong-tw':'Mahjong Taiwanês'}}
    };
    function IVT() {
        let l; try { l = new URLSearchParams(location.search).get('lang') || localStorage.getItem('luckyplz_lang') || document.documentElement.lang || 'en'; } catch (_) { l = 'en'; }
        l = l.toLowerCase().slice(0,2);
        if (l === 'gb') l = 'en';
        return IV_I18N[l] || IV_I18N.en;
    }

    /* Super-simple flash for inline errors (after accept/decline). */
    function _flash(msg) {
        _ensureToastStyles();
        const el = document.createElement('div');
        el.className = 'lp-invite-toast';
        el.innerHTML = '<div class="lp-iv-body">' + _esc(msg) + '</div>';
        document.body.appendChild(el);
        setTimeout(() => el.remove(), 2500);
    }

    function _esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
            .replace(/"/g,'&quot;').replace(/'/g,'&#39;');
    }

    /* game_type → human-readable Korean label. If we ship a new game,
       add an entry here. Fallback is the raw type string. */
    function _humanGame(type) {
        const t = IVT();
        return window.LpGames?.name(type) || t.games[type] || type || t.game;
    }

    // Hosts can share a signed room link, or a legacy same-game lobby address.
    function safeInviteUrl(value, gid) {
        if (typeof value !== 'string' || !/^[a-z0-9-]{1,30}$/.test(gid || '')) return null;
        try {
            const u = new URL(value, location.origin);
            if (!/^https?:$/.test(u.protocol) || u.username || u.password) return null;
            const official = origin => /^https:\/\/(?:www\.)?luckyplz\.com$/.test(origin);
            if (u.origin !== location.origin && !(official(u.origin) && official(location.origin))) return null;
            if (/^\/r\/[2-9A-HJKMNP-TV-Z]{6}\/?$/.test(u.pathname)) {
                if ((u.searchParams.get('g') || 'lobby') !== gid) return null;
            } else if (u.pathname !== (gid === 'lobby' ? '/lobby/' : '/games/' + gid + '/')) return null;
            return u.pathname + u.search + u.hash;
        } catch (_) { return null; }
    }

    /* ---- Public API ----------------------------------------- */
    /* Create a new invite. Returns { ok, id? , error? }. Client is
       expected to offer only online friends; the server accepts an invite
       to an offline or hidden friend alike (nobody answers it). */
    async function sendInvite(targetId, gameType, gameUrl, expectedUserId) {
        const destination = safeInviteUrl(gameUrl, gameType);
        if (!targetId || !destination) return { ok:false, error:'missing_params' };
        try {
            const session = await getSession();
            if (!session?.access_token || (expectedUserId && session.user?.id !== expectedUserId)) return { ok:false, error:'not_authenticated' };
            const { data, error } = await getSupabase().rpc('send_game_invite', {
                p_to_id: targetId, p_game_type: gameType, p_game_url: destination
            }).setHeader('Authorization', 'Bearer ' + session.access_token);
            if (error) {
                const m = (error.message || '').toLowerCase();
                if (m.includes('not_friends'))      return { ok:false, error:'not_friends' };
                if (m.includes('recipient_offline'))return { ok:false, error:'offline' };
                if (m.includes('self_invite'))      return { ok:false, error:'self' };
                return { ok:false, error: error.message };
            }
            return { ok:true, id: data };
        } catch (e) {
            return { ok:false, error: String(e) };
        }
    }

    async function respond(inviteId, action) {
        try {
            const { data, error } = await getSupabase().rpc('respond_game_invite', {
                p_invite_id: inviteId, p_action: action
            });
            if (error) return { ok:false, error: error.message };
            return data || { ok:true };
        } catch (e) { return { ok:false, error: String(e) }; }
    }

    async function cancel(inviteId) {
        try {
            const { data, error } = await getSupabase().rpc('cancel_game_invite', {
                p_invite_id: inviteId
            });
            if (error) return { ok:false, error: error.message };
            return { ok:true, cancelled: !!data };
        } catch (e) { return { ok:false, error: String(e) }; }
    }

    /* Subscribe to incoming invites — return true from the callback
       to SUPPRESS the default toast (e.g. a page might want its own
       dialog). */
    function onIncoming(cb) {
        _listeners.incoming.push(cb);
        return () => { _listeners.incoming = _listeners.incoming.filter(x => x !== cb); };
    }

    /* Subscribe to responses for invites I sent. Callback receives the
       updated game_invites row (status = accepted / declined /
       cancelled / expired). */
    function onResponse(cb) {
        _listeners.response.push(cb);
        return () => { _listeners.response = _listeners.response.filter(x => x !== cb); };
    }

    /* ---- Auto-boot ------------------------------------------- */
    function _wireAuth() {
        try {
            getSupabase().auth.onAuthStateChange((event, session) => {
                if (event === 'SIGNED_IN') {
                    if (_recipientId && session?.user?.id !== _recipientId) _teardown();
                    boot();
                }
                else if (event === 'SIGNED_OUT') _teardown();
            });
        } catch (_) { setTimeout(_wireAuth, 200); }
    }

    function _teardown() {
        _generation++;
        _bootingPromise = null;
        _latestId = _recipientId = null;
        if (_channel) { try { getSupabase().removeChannel(_channel); } catch (_) {} _channel = null; }
        _dismissToast();
        _booted = false;
    }

    _wireAuth();
    (async () => { try { await boot(); } catch (_) {} })();

    window.LpInvite = { boot, sendInvite, respond, cancel, onIncoming, onResponse };
})();
