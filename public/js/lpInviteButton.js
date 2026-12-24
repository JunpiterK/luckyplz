/* One friends list on every game. Invitations carry the join link of a live room. */
(function(){
    if (window.LpInviteButton) return;
    let _pillEl = null;
    let _modalEl = null;
    /* ── UI i18n (2026-08-20) — 모달 전체가 한국어 고정이었다.
       SEO 5개 언어 + en 폴백. 게임명은 lpInvite 와 동일 표기. */
    const IB_I18N = {
        zh:{invite:'邀请好友',loading:'加载中…',noSocial:'暂时无法打开好友列表。',loadFail:'好友列表加载失败。',noFriends:'还没有好友，可在「管理好友」中添加。',
            secOnline:'在线 · 可邀请',secDnd:'请勿打扰',secOffline:'离线',subDnd:'请勿打扰',subOffline:'离线',
            act:'邀请',actDisabled:'无法邀请',sending:'发送中…',waiting:'等待回应…',errOffline:'离线',errNotFriends:'对方还不是好友',
            errSelf:'不能邀请自己',errRetry:'重试',accepted:'已接受 ✓',declined:'已拒绝',expiredLbl:'已过期'},
        ko:{invite:'친구 초대',loading:'불러오는 중…',noSocial:'소셜 모듈을 불러올 수 없어요.',
            loadFail:'친구 목록을 불러오지 못했어요.',
            noFriends:'아직 친구가 없어요.<br><a style="color:#00D9FF" href="/messages/">/messages/</a> 에서 추가해보세요.',
            secOnline:'온라인 · 초대 가능',secDnd:'방해금지',secOffline:'오프라인',
            subDnd:'방해금지 중',subOffline:'오프라인',
            act:'초대',actDisabled:'초대 불가',sending:'전송 중…',waiting:'대기 중…',
            errOffline:'오프라인',errNotFriends:'친구 아님',errSelf:'본인 초대 불가',errRetry:'재시도',
            accepted:'수락함 ✓',declined:'거절함',expiredLbl:'만료',game:'게임',
            games:{lotto:'로또',roulette:'룰렛',ladder:'사다리',dice:'주사위',team:'팀 나누기',bingo:'빙고','car-racing':'카레이싱'}},
        en:{invite:'Invite friends',loading:'Loading…',noSocial:'Could not load the social module.',
            loadFail:'Could not load your friends list.',
            noFriends:'No friends yet.<br>Add some at <a style="color:#00D9FF" href="/messages/">/messages/</a>.',
            secOnline:'Online · can invite',secDnd:'Do not disturb',secOffline:'Offline',
            subDnd:'Do not disturb',subOffline:'Offline',
            act:'Invite',actDisabled:'Unavailable',sending:'Sending…',waiting:'Waiting…',
            errOffline:'Offline',errNotFriends:'Not friends',errSelf:'That is you',errRetry:'Retry',
            accepted:'Accepted ✓',declined:'Declined',expiredLbl:'Expired',game:'Game',
            games:{lotto:'Lotto',roulette:'Roulette',ladder:'Ladder',dice:'Dice',team:'Team Picker',bingo:'Bingo','car-racing':'Car Racing'}},
        ja:{invite:'友だちを招待',loading:'読み込み中…',noSocial:'ソーシャルモジュールを読み込めません。',
            loadFail:'フレンド一覧を読み込めませんでした。',
            noFriends:'まだフレンドがいません。<br><a style="color:#00D9FF" href="/messages/">/messages/</a> で追加できます。',
            secOnline:'オンライン · 招待可能',secDnd:'おやすみモード',secOffline:'オフライン',
            subDnd:'おやすみモード中',subOffline:'オフライン',
            act:'招待',actDisabled:'今は招待できません',sending:'送信中…',waiting:'待機中…',
            errOffline:'オフライン',errNotFriends:'フレンドではありません',errSelf:'自分には送れません',errRetry:'再試行',
            accepted:'参加しました ✓',declined:'断りました',expiredLbl:'期限切れ',game:'ゲーム',
            games:{lotto:'ロト',roulette:'ルーレット',ladder:'あみだくじ',dice:'サイコロ',team:'チーム分け',bingo:'ビンゴ','car-racing':'カーレース'}},
        es:{invite:'Invitar amigos',loading:'Cargando…',noSocial:'No se pudo cargar el módulo social.',
            loadFail:'No se pudo cargar tu lista de amigos.',
            noFriends:'Aún no tienes amigos.<br>Agrégalos en <a style="color:#00D9FF" href="/messages/">/messages/</a>.',
            secOnline:'En línea · se puede invitar',secDnd:'No molestar',secOffline:'Desconectado',
            subDnd:'No molestar',subOffline:'Desconectado',
            act:'Invitar',actDisabled:'No disponible',sending:'Enviando…',waiting:'Esperando…',
            errOffline:'Desconectado',errNotFriends:'No es tu amigo',errSelf:'Eres tú',errRetry:'Reintentar',
            accepted:'Aceptó ✓',declined:'Rechazó',expiredLbl:'Caducado',game:'Juego',
            games:{lotto:'Lotería',roulette:'Ruleta',ladder:'Escalera',dice:'Dados',team:'Equipos',bingo:'Bingo','car-racing':'Carrera'}},
        pt:{invite:'Convidar amigos',loading:'Carregando…',noSocial:'Não foi possível carregar o módulo social.',
            loadFail:'Não foi possível carregar sua lista de amigos.',
            noFriends:'Ainda sem amigos.<br>Adicione em <a style="color:#00D9FF" href="/messages/">/messages/</a>.',
            secOnline:'Online · pode convidar',secDnd:'Não perturbe',secOffline:'Offline',
            subDnd:'Não perturbe',subOffline:'Offline',
            act:'Convidar',actDisabled:'Indisponível',sending:'Enviando…',waiting:'Aguardando…',
            errOffline:'Offline',errNotFriends:'Não são amigos',errSelf:'É você',errRetry:'Tentar de novo',
            accepted:'Aceitou ✓',declined:'Recusou',expiredLbl:'Expirado',game:'Jogo',
            games:{lotto:'Loteria',roulette:'Roleta',ladder:'Escada',dice:'Dados',team:'Times',bingo:'Bingo','car-racing':'Corrida'}}
    };
    function locale() {
        const requested = new URLSearchParams(location.search).get('lang');
        let saved; try { saved = localStorage.getItem('luckyplz_lang'); } catch (_) {}
        return (requested || saved || document.documentElement.lang || 'en').toLowerCase().slice(0, 2);
    }
    function IBT() { return IB_I18N[locale()] || IB_I18N.en; }

    let _pendingByFriend = new Map();
    const intentKey = 'lp_game_friend_invite_v1';
    let accountId = null;
    let legacyRoom = null;
    let filledRoom;
    let listVersion = 0;
    const activeSends = new Set();
    const extra = {
        ko:{friends: '친구', manage: '친구 관리', chooseGame: '초대할 게임', openInvite: '게임방을 열고 초대', newRoomHint: '게임방을 열면 선택한 친구에게 초대가 전송됩니다.', signIn: '로그인하고 친구 목록 열기', leaveRoom: '이 탭에서 현재 방을 떠나 새 게임의 방을 여시겠어요?', sent: '친구에게 초대를 보냈어요.', roomFailed: '방을 만든 뒤 다시 초대해 주세요.'},
        en:{friends: 'Friends', manage: 'Manage friends', chooseGame: 'Game to invite to', openInvite: 'Open room & invite', newRoomHint: 'Create a game room to send your invitation.', signIn: 'Sign in to see friends', leaveRoom: 'Leave this room in this tab and open a room for the other game?', sent: 'Invitation sent.', roomFailed: 'Open a room and try again.'},
        ja:{friends: 'フレンド', manage: 'フレンド管理', chooseGame: '招待するゲーム', openInvite: '部屋を開いて招待', newRoomHint: '部屋を作成するとフレンドに招待が届きます。', signIn: 'ログインしてフレンドを表示', leaveRoom: 'このタブで今の部屋を離れ、別のゲームの部屋を開きますか？', sent: '招待を送信しました。', roomFailed: '部屋を開いてもう一度お試しください。'},
        zh:{friends: '好友', manage: '管理好友', chooseGame: '选择邀请游戏', openInvite: '开房并邀请', newRoomHint: '创建房间后将向好友发送邀请。', signIn: '登录查看好友', leaveRoom: '要在此标签页离开当前房间，打开另一款游戏的房间吗？', sent: '邀请已发送。', roomFailed: '请打开房间后重试。'},
        es:{friends: 'Amigos', manage: 'Gestionar amigos', chooseGame: 'Juego de la invitación', openInvite: 'Abrir sala e invitar', newRoomHint: 'Crea una sala para enviar la invitación.', signIn: 'Inicia sesión para ver tus amigos', leaveRoom: '¿Salir de esta sala en esta pestaña y abrir una para el otro juego?', sent: 'Invitación enviada.', roomFailed: 'Abre una sala e inténtalo de nuevo.'},
        pt:{friends: 'Amigos', manage: 'Gerenciar amigos', chooseGame: 'Jogo para convidar', openInvite: 'Abrir sala e convidar', newRoomHint: 'Crie uma sala para enviar o convite.', signIn: 'Entre para ver seus amigos', leaveRoom: 'Sair desta sala nesta aba e abrir uma para o outro jogo?', sent: 'Convite enviado.', roomFailed: 'Abra uma sala e tente de novo.'}
    };
    function words() { return extra[locale()] || extra.en; }
    const friendActions = {
        ko:['메시지','따라가기','지금은 참가할 수 없는 방이에요.','서버 연결을 확인하고 다시 시도해 주세요.'],
        en:['Message','Follow','This room is no longer available.','Check your connection and try again.'],
        ja:['メッセージ','ついていく','この部屋には現在参加できません。','接続を確認してもう一度お試しください。'],
        zh:['发消息','跟随加入','当前无法加入此房间。','请检查网络连接并重试。'],
        es:['Mensaje','Seguir','Esta sala ya no está disponible.','Comprueba tu conexión e inténtalo de nuevo.'],
        pt:['Mensagem','Seguir','Esta sala não está mais disponível.','Confira a conexão e tente novamente.']
    };
    function actions() { return friendActions[locale()] || friendActions.en; }
    let acceptedRows = null, authoritative = false, selectedFriend = null, returnFocus = null;
    let lastFriendMarkup = '';
    let _responseUnsub = null;
    let _presenceUnsub = null;
    let watchingAccount = false;


    function _gameTypeFromPath() {
        const m = location.pathname.match(/^\/games\/([^\/]+)/);
        return m ? m[1] : 'game';
    }

    function _ensureStyles() {
        if (document.getElementById('lp-invite-button-css')) return;
        const css = `
        .lp-game-friends{position:fixed;left:10px;top:245px;width:38px;height:38px;padding:0;display:grid;place-items:center;
            border-radius:50%;border:1px solid rgba(255,255,255,.4);background:#15242d;color:white;font-size:18px;z-index:9040;cursor:pointer}
        .lp-ib-game{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:12px 14px;color:#eee;font-size:.85rem}
        .lp-ib-game[hidden]{display:none}.lp-ib-game select{min-width:0;max-width:66%;border-radius:8px;padding:6px;color:white;background:#182231}
        .lp-ib-card a{color:#69e3fa;text-decoration:underline}.lp-ib-card [role=status]:not(:empty){padding:8px 16px;color:#ccdce4;font-size:.8rem}
        .lp-ib-modal{
            position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;border:none;box-sizing:border-box;background:rgba(5,5,15,.72);
            display:none;align-items:center;justify-content:center;
            z-index:9996;padding:16px;backdrop-filter:blur(4px);
            animation:lpibFade .18s ease-out;
        }
        .lp-ib-modal.on{display:flex}
        .lp-ib-modal::backdrop{background:transparent}
        @keyframes lpibFade{from{opacity:0}to{opacity:1}}
        .lp-ib-card{font-family:system-ui,sans-serif;
            width:100%;max-width:420px;max-height:80vh;overflow:hidden;
            background:linear-gradient(160deg,rgba(22,22,42,.98),rgba(12,12,28,1));
            border:1px solid rgba(255,255,255,.1);border-radius:18px;
            box-shadow:0 24px 60px rgba(0,0,0,.6),inset 0 1px 0 rgba(255,255,255,.06);
            color:#fff;font-family:'Noto Sans KR',sans-serif;
            display:flex;flex-direction:column;
        }
        .lp-ib-head{padding:18px 20px 10px;display:flex;align-items:center;gap:10px;border-bottom:1px solid rgba(255,255,255,.06)}
        .lp-ib-head h3{font-size:1.04em;font-weight:800;letter-spacing:-.01em;flex:1}
        .lp-ib-head .close{width:28px;height:28px;border-radius:8px;border:0;background:rgba(255,255,255,.06);color:#fff;cursor:pointer;font-size:1em}
        .lp-ib-head .close:hover{background:rgba(255,255,255,.12)}
        .lp-ib-body{overflow-y:auto;max-height:60vh;padding:6px 8px}
        .lp-ib-section-label{padding:10px 14px 4px;font-size:.68em;letter-spacing:.1em;text-transform:uppercase;color:rgba(255,255,255,.35);font-weight:800}
        .lp-ib-empty{padding:22px 16px;text-align:center;color:rgba(255,255,255,.45);font-size:.9em;line-height:1.55}
        .lp-ib-row{display:grid;grid-template-columns:38px minmax(0,1fr);align-items:center;gap:6px 11px;padding:10px 12px;border-radius:12px;transition:background .15s}
        .lp-ib-row:hover{background:rgba(255,255,255,.04)}
        .lp-ib-actions{grid-column:2;display:flex;flex-wrap:wrap;gap:6px;align-items:center}
        .lp-ib-actions a{padding:6px 2px;font-size:.8em;font-weight:600}
        .lp-ib-av{
            width:38px;height:38px;border-radius:50%;flex-shrink:0;position:relative;overflow:hidden;
            background:linear-gradient(135deg,#FF6B35,#FF6B8B);
            display:flex;align-items:center;justify-content:center;
            font-family:'Orbitron',sans-serif;font-weight:900;font-size:.88em;color:#fff;
        }
        .lp-ib-av img{width:100%;height:100%;object-fit:cover}
        .lp-ib-av .sd{
            position:absolute;bottom:-1px;right:-1px;width:11px;height:11px;border-radius:50%;
            border:2px solid rgba(12,12,28,1);background:#6b6f7a;
        }
        .lp-ib-av .sd.online{background:#00E676;box-shadow:0 0 6px rgba(0,230,118,.55)}
        .lp-ib-av .sd.dnd{background:#FF9A3C}
        .lp-ib-av .sd.offline{background:transparent;border-color:rgba(255,255,255,.25)}
        .lp-ib-meta{flex:1;min-width:0}
        .lp-ib-nick{font-weight:700;font-size:.92em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .lp-ib-sub{font-size:.72em;color:rgba(255,255,255,.42);margin-top:2px;overflow-wrap:anywhere}
        .lp-ib-act{
            padding:7px 14px;border-radius:999px;border:0;cursor:pointer;
            background:linear-gradient(135deg,#00D9FF,#0099CC);color:#001220;
            font-family:inherit;font-size:.78em;font-weight:800;letter-spacing:.04em;
            transition:transform .15s,filter .15s;
        }
        .lp-ib-act:hover{transform:translateY(-1px);filter:brightness(1.08)}
        .lp-ib-act:disabled{opacity:.55;cursor:default;transform:none;filter:none}
        .lp-ib-act.sent{background:rgba(255,255,255,.07);color:rgba(255,255,255,.75)}
        .lp-ib-act.accepted{background:linear-gradient(135deg,#00FF88,#00C97A);color:#003322}
        .lp-ib-act.declined{background:rgba(255,51,102,.15);color:#FF6B8B}
        `;
        const style = document.createElement('style');
        style.id = 'lp-invite-button-css';
        style.textContent = css;
        document.head.appendChild(style);
    }

    function _mountPill() {
        if (_pillEl || !/^\/(games\/|lobby(?:\/|$))/.test(location.pathname)) return;
        _ensureStyles();
        const btn = document.createElement('button');
        btn.id = 'lpGameFriends';
        btn.type = 'button';
        btn.className = 'lp-game-friends';
        btn.textContent = '🤝';
        btn.title = words().friends;
        btn.setAttribute('aria-label', words().friends);
        btn.addEventListener('click', _openModal);
        document.body.appendChild(btn);
        _pillEl = btn;
        window.dispatchEvent(new Event('lp:friends-ready'));
    }

    async function _openModal(options) {
        selectedFriend = typeof options?.friendId === 'string' ? options.friendId : null;
        _ensureStyles();
        _buildModalShell();
        if (!_modalEl.open) {
            returnFocus = document.activeElement;
            _modalEl.showModal();
        }
        _modalEl.classList.add('on');
        _modalEl.querySelector('.close').focus();
        const body = _modalEl.querySelector('#lpIbBody');
        body.textContent = IBT().loading;
        try {
            await window.lpGameSocialReady();
            _watchAccount();
            const user = await getUser();
            if (!user) {
                const link = document.createElement('a');
                link.href = '/auth/?return=' + encodeURIComponent(location.pathname + location.search + location.hash);
                link.textContent = words().signIn;
                body.replaceChildren(link);
                return;
            }
            accountId = user.id;
            acceptedRows = null;
            authoritative = false;
            _subscribe();
            _fillGames();
            await _renderFriendsList();
        } catch (_) { body.textContent = IBT().loadFail; }
    }

    function _closeModal() {
        if (_modalEl) {
            _modalEl.classList.remove('on');
            if (_modalEl.open) _modalEl.close();
        }
        if (_presenceUnsub) _presenceUnsub();
        _presenceUnsub = null;
        if (returnFocus?.isConnected) returnFocus.focus();
        returnFocus = null;
    }

    function _buildModalShell() {
        if (_modalEl) return;
        const wrap = document.createElement('dialog');
        wrap.className = 'lp-ib-modal';
        wrap.setAttribute('role','dialog');
        wrap.setAttribute('aria-modal','true');
        wrap.setAttribute('aria-labelledby','lpIbTitle');
        wrap.innerHTML = '<div class="lp-ib-card"><div class="lp-ib-head"><h3 id="lpIbTitle">' + words().friends + '</h3>'
            + '<a href="/messages/?tab=friends">' + words().manage + '</a><button class="close" type="button" aria-label="Close">✕</button></div>'
            + '<label class="lp-ib-game" hidden>' + words().chooseGame + '<select id="lpIbGame"></select></label>'
            + '<div class="lp-ib-body" id="lpIbBody"></div><div id="lpIbNote" role="status"></div></div>';
        wrap.addEventListener('keydown', e => {
            e.stopPropagation();
            if (e.key === 'Escape') { e.preventDefault(); _closeModal(); }
        });
        wrap.addEventListener('keyup', e => e.stopPropagation());
        wrap.addEventListener('cancel', e => { e.preventDefault(); _closeModal(); });
        wrap.querySelector('select').addEventListener('change', () => { if (acceptedRows) paintFriends(); });
        wrap.addEventListener('click', (e) => { if (e.target === wrap) _closeModal(); });
        wrap.querySelector('.close').addEventListener('click', _closeModal);
        document.documentElement.appendChild(wrap);
        _modalEl = wrap;
    }

    function currentRoom() {
        return window.LpRooms?.current?.() || null;
    }
    function roomAddress(gid) {
        const r = currentRoom();
        if (r && r.gameId === gid && typeof r.inviteUrl === 'function') return r.inviteUrl();
        if (legacyRoom && gid === _gameTypeFromPath() && typeof legacyRoom.shareUrl === 'function') return legacyRoom.shareUrl();
        return null;
    }
    function _fillGames() {
        const select = _modalEl.querySelector('#lpIbGame'), room = currentRoom()?.gameId, here = room || _gameTypeFromPath();
        const prev = room === filledRoom ? select.value : '';   /* 그사이 방에 들어왔거나 나갔으면 앞서 골라 둔 게임은 잊는다 */
        filledRoom = room;
        select.replaceChildren();
        /* 숨긴 게임(later)은 목록에 없다 — 단, 지금 그 게임의 방 안이면 그 방으로 부를 수 있어야 한다 */
        const games = LpGames.all().filter(g => g.mp && (!g.mp.later || g.id === room) && g.mp.v !== 'off' && (g.id !== 'lobby' || here === 'lobby'));
        for (const g of games) select.add(new Option(LpGames.name(g.id), g.id));
        if (games.some(g => g.id === (prev || here))) select.value = prev || here;
        select.closest('label').hidden = false;
    }

    async function _renderFriendsList() {
        const version = ++listVersion;
        const body = _modalEl.querySelector('#lpIbBody');
        delete body.dataset.ready;
        body.innerHTML = '<div class="lp-ib-empty">' + IBT().loading + '</div>';
        if (!window.LpSocial) { body.innerHTML = '<div class="lp-ib-empty">' + IBT().noSocial + '</div>'; return; }
        const r = await LpSocial.getFriends();
        if (version !== listVersion || !_modalEl) return;
        if (!r.ok) { body.innerHTML = '<div class="lp-ib-empty">' + IBT().loadFail + '</div>'; return; }
        acceptedRows = (r.rows || []).filter(f => f.direction === 'accepted' && (!selectedFriend || f.friend_id === selectedFriend));
        paintFriends();
    }

    function paintFriends() {
        const body = _modalEl.querySelector('#lpIbBody');
        if (!acceptedRows.length) {
            _modalEl.querySelector('#lpIbNote').textContent = '';
            body.innerHTML = '<div class="lp-ib-empty">' + IBT().noFriends + '</div>';
            return;
        }

        /* Group by presence — online first (invitable), then greyed. */
        const buckets = { online: [], dnd: [], offline: [] };
        for (const f of acceptedRows) {
            const s = authoritative ? LpPresence.getActivity(f.friend_id)?.status || 'offline' :
                (window.LpPresence && LpPresence.getStatus(f.friend_id)) || 'offline';
            buckets[s] = buckets[s] || [];
            buckets[s].push(f);
        }

        const sameRoom = !!roomAddress(_modalEl.querySelector('select').value);
        _modalEl.querySelector('#lpIbNote').textContent = sameRoom ? '' : words().newRoomHint;
        let html = '';
        if (buckets.online.length) {
            html += '<div class="lp-ib-section-label">' + IBT().secOnline + '</div>';
            html += buckets.online.map(f => _friendRowHtml(f, 'online', false)).join('');
        }
        if (buckets.dnd.length) {
            html += '<div class="lp-ib-section-label">' + IBT().secDnd + '</div>';
            html += buckets.dnd.map(f => _friendRowHtml(f, 'dnd', true)).join('');
        }
        if (buckets.offline.length) {
            html += '<div class="lp-ib-section-label">' + IBT().secOffline + '</div>';
            html += buckets.offline.map(f => _friendRowHtml(f, 'offline', true)).join('');
        }
        if (body.dataset.ready === '1' && html === lastFriendMarkup) return;
        body.innerHTML = html;
        body.dataset.ready = '1';
        lastFriendMarkup = html;
        body.querySelectorAll('[data-invite-to]').forEach(btn => {
            btn.addEventListener('click', () => _sendOne(btn.dataset.inviteTo, btn));
        });
        body.querySelectorAll('[data-message-friend]').forEach(link => {
            link.addEventListener('click', e => {
                if (!window.LpMessengerPanel?.openChat || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
                e.preventDefault();
                _closeModal();
                window.LpMessengerPanel.openChat(link.dataset.messageFriend);
            });
        });
        body.querySelectorAll('[data-join-friend]').forEach(btn => {
            const id = btn.dataset.joinFriend, snapshot = LpPresence.getActivity(id);
            btn.addEventListener('click', async () => {
                btn.disabled = true;
                const owner = accountId, result = await LpPresence.joinFriend(id, snapshot, owner);
                if (!owner || owner !== accountId || !_modalEl) return;
                if (result.ok) { _closeModal(); return; }
                if (result.error === 'unavailable') await LpPresence.refreshFriendActivities();
                if (_modalEl && accountId === owner && result.error !== 'cancelled')
                    _modalEl.querySelector('#lpIbNote').textContent = actions()[result.error === 'unavailable' ? 2 : 3];
                btn.disabled = false;
            });
        });
    }

    function _friendRowHtml(f, status, disabled) {
        const av = f.avatar_url
            ? '<div class="lp-ib-av"><img src="' + _esc(f.avatar_url) + '" referrerpolicy="no-referrer" alt=""><span class="sd ' + status + '"></span></div>'
            : '<div class="lp-ib-av">' + _esc((f.nickname || '?').trim()[0] || '?').toUpperCase() + '<span class="sd ' + status + '"></span></div>';
        const sub = status === 'dnd' ? IBT().subDnd : status === 'offline' ? IBT().subOffline : '';
        const activity = window.LpPresence?.getActivity?.(f.friend_id);
        const detail = [f.battle_tag, activity?.game_id && LpGames.name(activity.game_id,locale()), sub].filter(Boolean).join(' · ');
        const pending = _pendingByFriend.has(f.friend_id) || activeSends.has(f.friend_id);
        const action = pending ? IBT().waiting : roomAddress(_modalEl.querySelector('select').value) ? IBT().act : words().openInvite;
        const btn = disabled
            ? '<button class="lp-ib-act" disabled>' + IBT().actDisabled + '</button>'
            : '<button class="lp-ib-act" type="button" data-invite-to="' + _esc(f.friend_id) + '"' + (pending ? ' disabled' : '') + '>' + action + '</button>';
        return '<div class="lp-ib-row' + (disabled ? ' disabled' : '') + '">'
            + av
            + '<div class="lp-ib-meta">'
                + '<div class="lp-ib-nick">' + _esc(f.nickname || '(deleted)') + '</div>'
                + (detail ? '<div class="lp-ib-sub">' + _esc(detail) + '</div>' : '')
            + '</div>'
            + '<div class="lp-ib-actions">'
            + '<a data-message-friend="' + _esc(f.friend_id) + '" href="/messages/?friend=' + encodeURIComponent(f.friend_id) + '">' + actions()[0] + '</a>'
            + (activity?.can_join ? '<button type="button" class="lp-ib-act" data-join-friend="' + _esc(f.friend_id) + '" data-activity="' + _esc(activity.activity_id) + '">' + actions()[1] + '</button>' : '')
            + btn + '</div>'
            + '</div>';
    }

    async function sendToRoom(friendId, gid, roomUrl, expectedUser) {
        if (!roomUrl || activeSends.has(friendId)) return;
        activeSends.add(friendId);
        try {
            const r = await LpInvite.sendInvite(friendId, gid, roomUrl, expectedUser);
            if (r.ok) {
                _pendingByFriend.set(friendId, r.id);
                setTimeout(() => {
                    if (_pendingByFriend.get(friendId) !== r.id) return;
                    _pendingByFriend.delete(friendId);
                    if (_modalEl?.classList.contains('on')) _renderFriendsList();
                }, 120000);
            }
            return r;
        } finally { activeSends.delete(friendId); }
    }

    async function _sendOne(friendId, btn) {
        if (btn.disabled) return;
        const gid = _modalEl.querySelector('select').value;
        const url = roomAddress(gid);
        btn.disabled = true;
        try {
            if (!url) {
                if (!LpGames.get(gid)?.mp || LpGames.get(gid).mp.later) throw new Error();
                if ((currentRoom() || legacyRoom) && !window.confirm(words().leaveRoom)) { btn.disabled = false; return; }
                const nonce = crypto.randomUUID();
                sessionStorage.setItem(intentKey, JSON.stringify({ nonce, gid, friendId, uid: accountId, at: Date.now() }));
                const target = new URL(LpGames.path(gid), location.origin);
                target.searchParams.set('rooms', 'v2');
                target.searchParams.set('friendRoom', nonce);
                location.assign(target.href);
                return;
            }
            btn.textContent = IBT().sending;
            const r = await sendToRoom(friendId, gid, url, accountId);
            btn.textContent = r?.ok ? IBT().waiting : _errToLabel(r?.error);
            btn.disabled = !!r?.ok;
            if (!r?.ok && /mp_suspended|P0011/.test(String(r?.error || ''))) explainSuspension(r.error, btn);
        } catch (_) { btn.textContent = IBT().errRetry; btn.disabled = false; }
    }

    // A URL alone cannot send an invitation. The originating button creates a
    // single-use, tab-local intent tied to both the signed-in account and game.
    async function resumeInvite() {
        const path = new URL(location.href), nonce = path.searchParams.get('friendRoom');
        if (!nonce) return;
        const raw = sessionStorage.getItem(intentKey);
        let pending;
        try { pending = JSON.parse(raw); } catch (_) {}
        if (pending && pending.nonce === nonce) sessionStorage.removeItem(intentKey);
        path.searchParams.delete('friendRoom');
        history.replaceState(history.state, '', path.pathname + path.search + path.hash);
        if (!pending || pending.nonce !== nonce || pending.gid !== _gameTypeFromPath()
            || !pending.friendId || !Number.isFinite(pending.at) || Math.abs(Date.now() - pending.at) > 300000) return;
        const ui = await window.lpRoomsLoad();
        await Promise.all([ui.ready(), window.lpGameSocialReady()]);
        const user = await getUser();
        if (!user || user.id !== pending.uid) return;
        let room = currentRoom();
        if (!room) room = await ui.openCreate({gameId: pending.gid, roomSetup: {access: 'hidden'}});
        if (!room || room.gameId !== pending.gid || currentRoom() !== room) return;
        accountId = user.id;
        _subscribe();
        _watchAccount();
        const r = await sendToRoom(pending.friendId, room.gameId, room.inviteUrl(), user.id);
        ui.toast(r?.ok ? words().sent : _errToLabel(r?.error));
    }

    // A multiplayer suspension is explained with its end time. lpModeration.js loads only when this error actually happens.
    function explainSuspension(error, btn) {
        const node = document.createElement('script'), meta = document.querySelector('meta[name="lp-build"]');
        node.src = '/js/lpModeration.js' + (meta?.content ? '?v=' + encodeURIComponent(meta.content) : '');
        node.onload = async () => {
            const why = window.LpModeration?.mpBlockedReason?.({ message: String(error) });
            if (!why) return;
            btn.title = why;
            try { const ui = await window.lpRoomsLoad?.(); ui?.toast?.(why); } catch (_) {}
        };
        node.onerror = () => node.remove();
        document.head.appendChild(node);
    }

    function _errToLabel(err) {
        const t = IBT();
        switch (err) {
            case 'offline':     return t.errOffline;
            case 'not_friends': return t.errNotFriends;
            case 'self':        return t.errSelf;
            default:            return t.errRetry;
        }
    }

    /* Incoming response for one of MY invites — update the row's button
       to accepted / declined / expired / cancelled. */
    function _handleResponse(row) {
        if (!row || _pendingByFriend.get(row.to_id) !== row.id) return;
        const btn = _modalEl && _modalEl.querySelector('[data-invite-to="' + row.to_id + '"]');
        if (!btn) { _pendingByFriend.delete(row.to_id); return; }
        btn.classList.remove('sent','accepted','declined');
        if (row.status === 'accepted') {
            btn.classList.add('accepted');
            btn.textContent = IBT().accepted;
        } else if (row.status === 'declined') {
            btn.classList.add('declined');
            btn.textContent = IBT().declined;
        } else if (row.status === 'expired') {
            btn.classList.add('declined');
            btn.textContent = IBT().expiredLbl;
        } else {
            btn.textContent = IBT().act;
            btn.disabled = false;
        }
        _pendingByFriend.delete(row.to_id);
    }

    function _esc(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');}
    function _subscribe() {
        if (!_responseUnsub && window.LpInvite) _responseUnsub = LpInvite.onResponse(_handleResponse);
        if (!_presenceUnsub && window.LpPresence && _modalEl?.classList.contains('on')) {
            const watch = LpPresence.watchFriendActivities || LpPresence.onChange;
            _presenceUnsub = watch(() => {
                authoritative = !!LpPresence.watchFriendActivities;
                if (_modalEl?.classList.contains('on') && accountId && acceptedRows) paintFriends();
            });
        }
    }
    function _resetAccount() {
        accountId = null;
        acceptedRows = null;
        authoritative = false;
        selectedFriend = null;
        _pendingByFriend.clear();
        listVersion++;
        if (_responseUnsub) _responseUnsub();
        if (_presenceUnsub) _presenceUnsub();
        _responseUnsub = _presenceUnsub = null;
        if (_modalEl) { _modalEl.remove(); _modalEl = null; }
    }
    window.addEventListener('lp-room-host-ready', e => { legacyRoom = e.detail?.room || null; });
    window.addEventListener('lp-room-closed', () => { legacyRoom = null; });
    window.LpInviteButton = { open: _openModal, _open: _openModal, boot: _mountPill };
    _mountPill();
    function _watchAccount() {
        if (watchingAccount) return;
        watchingAccount = true;
        getSupabase().auth.onAuthStateChange((ev, session) => {
            if (ev === 'SIGNED_OUT' || (accountId && session?.user?.id !== accountId)) _resetAccount();
        });
    }
    resumeInvite().catch(() => window.LpRoomsUI?.toast(words().roomFailed));
})();
