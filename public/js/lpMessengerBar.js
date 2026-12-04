/* Site-wide friends and chat. The launcher stays in the physical viewport even
   when a game rotates its body or opens a native fullscreen dialog. */
(() => {
    if (window.LpMessengerBar) return;
    const version = new URL(document.currentScript.src).search;
    const style = document.createElement('link');
    style.rel = 'stylesheet';
    style.href = '/css/lp-messenger.css' + version;
    document.head.append(style);

    const words = {
        en: ['Messenger','Friends','Message','Join game','Online','Offline','Do not disturb','Friend requests','That room is no longer open.','Connection failed. Try again.','Minimize','Back to friends','Send','Write a message','Invite to a game','No friends yet.','Add friends','Sign in to chat','Loading…','No messages yet.','This message was deleted.','Attachment','All messages','Accept','Retry','See older messages','New messages'],
        ko: ['메신저','친구','대화','같이 플레이','온라인','오프라인','방해 금지','친구 요청','지금은 이 방에 참가할 수 없어요.','연결하지 못했어요. 다시 시도해 주세요.','접기','친구 목록으로','보내기','메시지 입력','게임 초대','아직 추가한 친구가 없어요.','친구 추가','로그인하고 대화하기','불러오는 중…','첫 메시지를 보내 보세요.','삭제된 메시지예요.','첨부 파일','전체 메시지','수락','다시 시도','이전 메시지 보기','새 메시지'],
        ja: ['メッセンジャー','フレンド','チャット','一緒に遊ぶ','オンライン','オフライン','取り込み中','フレンド申請','現在、このルームには参加できません。','接続に失敗しました。もう一度お試しください。','最小化','フレンド一覧へ','送信','メッセージを入力','ゲームに招待','フレンドはまだいません。','フレンドを追加','ログインしてチャット','読み込み中…','最初のメッセージを送りましょう。','削除されたメッセージです。','添付ファイル','すべてのメッセージ','承認','再試行','以前のメッセージ','新着メッセージ'],
        zh: ['聊天','好友','发消息','一起玩','在线','离线','请勿打扰','好友请求','当前无法加入这个房间。','连接失败，请重试。','收起','返回好友列表','发送','输入消息','邀请玩游戏','还没有好友。','添加好友','登录后聊天','正在加载…','发送第一条消息吧。','消息已删除。','附件','全部消息','接受','重试','查看更早的消息','新消息'],
        es: ['Mensajería','Amigos','Chat','Unirse','En línea','Sin conexión','No molestar','Solicitudes','Ya no se puede entrar en esta sala.','Error de conexión. Inténtalo de nuevo.','Minimizar','Volver a amigos','Enviar','Escribe un mensaje','Invitar a jugar','Todavía no tienes amigos.','Añadir amigos','Inicia sesión para chatear','Cargando…','Envía el primer mensaje.','Mensaje eliminado.','Archivo adjunto','Todos los mensajes','Aceptar','Reintentar','Ver mensajes anteriores','Mensajes nuevos'],
        pt: ['Mensagens','Amigos','Conversar','Jogar junto','Online','Offline','Não perturbe','Pedidos de amizade','Esta sala não está mais disponível.','Falha na conexão. Tente novamente.','Minimizar','Voltar aos amigos','Enviar','Escreva uma mensagem','Convidar para jogar','Você ainda não tem amigos.','Adicionar amigos','Entre para conversar','Carregando…','Envie a primeira mensagem.','Mensagem excluída.','Anexo','Todas as mensagens','Aceitar','Tentar de novo','Ver mensagens anteriores','Novas mensagens']
    };
    function locale() {
        const q = new URLSearchParams(location.search).get('lang');
        let saved;
        try { saved = localStorage.getItem('luckyplz_lang'); } catch (_) {}
        const code = (q || saved || document.documentElement.lang || navigator.language || 'en').toLowerCase().split('-')[0];
        return words[code] ? code : 'en';
    }
    const addCopy = {
        en:['BattleTag','Send request','Friend request sent.','Check the complete BattleTag and try again.'],
        ko:['배틀태그','요청 보내기','친구 요청을 보냈어요.','전체 배틀태그를 확인하고 다시 시도해 주세요.'],
        ja:['バトルタグ','申請する','フレンド申請を送りました。','タグ全体を確認してもう一度お試しください。'],
        zh:['玩家标签','发送请求','好友请求已发送。','请确认完整的玩家标签后重试。'],
        es:['BattleTag','Enviar solicitud','Solicitud enviada.','Comprueba el BattleTag completo y vuelve a intentarlo.'],
        pt:['BattleTag','Enviar pedido','Pedido enviado.','Confira a BattleTag completa e tente novamente.']
    };
    const t = i => words[locale()][i];
    function el(tag, cls, text) {
        const node = document.createElement(tag);
        if (cls) node.className = cls;
        if (text) node.textContent = text;
        return node;
    }
    function btn(text, action, cls) {
        const b = el('button', cls, text);
        b.type = 'button';
        b.addEventListener('click', action);
        return b;
    }
    function link(text, url) {
        const a = el('a','lp-m-link',text);
        a.href = url;
        return a;
    }
    const sources = new Map();
    function script(path, available) {
        if (available()) return Promise.resolve();
        if (sources.has(path)) return sources.get(path);
        const found = Array.from(document.scripts).find(s => s.src && new URL(s.src).pathname === path);
        const s = found || el('script');
        const pending = new Promise((resolve,reject) => {
            s.addEventListener('load', () => available() ? resolve() : reject(new Error(path)), {once:true});
            s.addEventListener('error', () => reject(new Error(path)), {once:true});
            if (!found) { s.src = path + (path.startsWith('/js/') ? version : ''); document.head.append(s); }
        }).catch(err => { if (!found) s.remove(); sources.delete(path); throw err; });
        sources.set(path,pending);
        return pending;
    }
    async function standaloneSocial() {
        await script('/vendor/supabase.min.js', () => !!window.supabase);
        await script('/js/supabase-config.js', () => typeof getSupabase === 'function');
        await Promise.all(['LpSocial','LpGames','LpPresence','LpInvite'].map(name =>
            script('/js/' + name[0].toLowerCase() + name.slice(1) + '.js', () => !!window[name])));
    }
    window.lpGameSocialReady ??= standaloneSocial;
    async function ready() {
        if (window.lpMemberNotifyReady) await window.lpMemberNotifyReady();
        else {
            await standaloneSocial();
            await script('/js/lpNotify.js', () => !!window.LpNotify);
        }
        updateCounts(LpNotify.getCounts());
    }
    function hasSession() {
        try { return Object.keys(localStorage).some(k => /^sb-.+-auth-token$/.test(k)); } catch (_) { return false; }
    }

    const launcher = btn('', () => expanded ? collapse() : open(), 'lp-m-launcher');
    launcher.id = 'lpMessengerLauncher';
    launcher.setAttribute('aria-controls','lpMessengerSheet');
    launcher.setAttribute('aria-haspopup','dialog');
    launcher.setAttribute('aria-expanded','false');
    const icon = el('span','lp-m-icon');
    icon.setAttribute('aria-hidden','true');
    icon.append(el('i'), el('b'), el('em'));
    const badge = el('span','lp-m-badge');
    launcher.append(icon,badge);
    const sheet = el('dialog','lp-m-sheet');
    sheet.id = 'lpMessengerSheet';
    sheet.setAttribute('aria-labelledby','lpMessengerTitle');
    const header = el('header','lp-m-head'), title = el('h2'), caption = el('small');
    title.id = 'lpMessengerTitle';
    const back = btn('‹', () => { select(null); back.hidden = true; close.focus(); }, 'lp-m-tool');
    const close = btn('−',collapse,'lp-m-tool');
    const heading = el('div','lp-m-title');
    heading.append(title,caption); header.append(back,heading,close);
    const list = el('section','lp-m-list');
    const thread = el('section','lp-m-thread');
    const log = el('div','lp-m-history');
    log.tabIndex = 0;
    const composer = el('form','lp-m-compose'), input = el('textarea'), send = el('button','lp-m-send');
    input.rows = 1; input.maxLength = 2000; input.enterKeyHint = 'enter';
    send.type = 'submit';
    composer.append(input,send); thread.append(log,composer);
    const status = el('div','lp-m-status');
    status.setAttribute('role','status');
    sheet.append(header,list,thread,status);
    document.documentElement.append(sheet);
    let owner = null, friends = [], counts = {unread:0,requests:0}, inbox = new Map();
    let expanded = false, selected = null, rosterReady = false, selectedIntent = null;
    let rowsVersion = 0, gen = 0, stopActivity = null, stopThread = null, poll = null;
    let loading = null, again = false, sending = false, lastRead = '', busyJoin = false;
    let composing = false, compositionEnd = -Infinity, previousFocus = null, rosterKey = '', homeKey = '';
    const drafts = new Map();
    let messages = new Map(), pendingRead = false, followTail = true, sendAfterComposition = false;
    const addForm = el('form','lp-m-add');
    const tagField = el('input');
    tagField.autocomplete = 'off'; tagField.autocapitalize = 'none'; tagField.spellcheck = false;
    tagField.placeholder = 'NovaFox#100001'; tagField.maxLength = 64; tagField.required = true;
    const requestButton = el('button'); requestButton.type = 'submit';
    addForm.append(tagField,requestButton);
    addForm.addEventListener('submit',async event=>{
        event.preventDefault();
        const uid = owner, tag = tagField.value.trim();
        if (!uid || !tag || requestButton.disabled) return;
        requestButton.disabled = true;
        try {
            const result = await LpSocial.sendFriendRequest(tag,{expectedUserId:uid});
            if (owner !== uid) return;
            report(addCopy[locale()][result.ok ? 2 : 3]);
            if (result.ok) { tagField.value = ''; await refreshFriends(); }
        } catch (_) { if (owner === uid) report(t(9)); }
        finally { if (owner === uid) requestButton.disabled = false; }
    });
    const home = document.getElementById('lpHomeFriends');

    function moveLauncher() {
        if (expanded) return;
        const dialogs = Array.from(document.querySelectorAll('dialog[open]')).filter(d => d !== sheet && d.matches(':modal'));
        const container = dialogs.at(-1) || document.fullscreenElement || document.webkitFullscreenElement || document.documentElement;
        if (launcher.parentElement !== container) container.append(launcher);
        if (launcher.showPopover) {
            launcher.setAttribute('popover','manual');
            try { if (!launcher.matches(':popover-open')) launcher.showPopover(); } catch (_) {}
        }
    }
    function updateViewport() {
        const v = window.visualViewport;
        if (!expanded || !v) return;
        sheet.style.setProperty('--lp-m-height', v.height + 'px');
        sheet.style.setProperty('--lp-m-top', v.offsetTop + 'px');
        sheet.style.setProperty('--lp-m-left', v.offsetLeft + 'px');
        sheet.style.setProperty('--lp-m-width', v.width + 'px');
        if (selected && followTail) log.scrollTop = log.scrollHeight;
    }
    function savedSelection() {
        try { return owner && sessionStorage.getItem('lp_chat_peer_' + owner); } catch (_) { return null; }
    }
    function remember() {
        if (!owner) return;
        try {
            if (selected) sessionStorage.setItem('lp_chat_peer_' + owner, selected);
            else sessionStorage.removeItem('lp_chat_peer_' + owner);
        } catch (_) {}
    }
    function topLayer(opened) {
        document.documentElement.toggleAttribute('data-lp-chat-open', opened);
        window.dispatchEvent(new CustomEvent('lp:messenger-visibility',{detail:{open:opened}}));
    }
    async function open(id) {
        selectedIntent = typeof id === 'string' ? id : selected || savedSelection();
        if (!expanded) {
            expanded = true;
            previousFocus = document.activeElement;
            if (launcher.hidePopover) try { launcher.hidePopover(); } catch (_) {}
            launcher.hidden = true;
            topLayer(true);
            const parent = document.fullscreenElement || document.webkitFullscreenElement || document.documentElement;
            if (sheet.parentElement !== parent) parent.append(sheet);
            if (!sheet.open) sheet.showModal();
            updateViewport();
            close.focus({preventScroll:true});
        }
        launcher.setAttribute('aria-expanded','true');
        paint(true);
        try {
            if (hasSession() || owner || window.LpNotify) await ready();
            if (!expanded) return;
            if (owner) {
                if (!rosterReady) await refreshFriends();
                if (!expanded) return;
                if (selectedIntent && accepted(selectedIntent)) select(selectedIntent);
                else if (selected) startThread();
                selectedIntent = null;
            }
        } catch (_) { if (expanded) report(t(9)); }
    }
    function collapse() {
        if (!expanded) return;
        if (selected) drafts.set(selected,input.value);
        expanded = false;
        stopConversation();
        selectedIntent = null;
        if (sheet.open) sheet.close();
        topLayer(false);
        launcher.hidden = false;
        launcher.setAttribute('aria-expanded','false');
        moveLauncher();
        const target = previousFocus?.isConnected && previousFocus !== document.body && previousFocus !== document.documentElement ? previousFocus : launcher;
        target.focus?.({preventScroll:true});
    }
    function report(text) { status.textContent = text || ''; }
    function accepted(id) { return friends.find(f => f.friend_id === id && f.direction === 'accepted'); }
    function activity(f) { return window.LpPresence?.getActivity?.(f.friend_id); }
    function detail(f) {
        const a = activity(f);
        const game = a?.game_id && window.LpGames?.name(a.game_id, locale());
        return [game, a?.status === 'dnd' ? t(6) : game ? '' : a ? t(4) : t(5)].filter(Boolean).join(' · ');
    }
    function sorted() {
        const rank = f => activity(f)?.can_join ? 0 : activity(f)?.game_id ? 1 : activity(f) ? 2 : 3;
        return friends.filter(f => f.direction === 'accepted').sort((a,b) => rank(a)-rank(b) || a.nickname.localeCompare(b.nickname,locale()));
    }
    async function invite(f) {
        const user = owner;
        try {
            if (window.lpMessengerInvitesReady) await window.lpMessengerInvitesReady();
            else { await standaloneSocial(); await script('/js/lpInviteButton.js', () => !!window.LpInviteButton); }
            if (user !== owner || !accepted(f.friend_id) || !expanded) return;
            collapse();
            await LpInviteButton.open({friendId:f.friend_id});
        } catch (_) { if (user === owner) { await open(); report(t(9)); } }
    }
    async function join(f, button, feedback) {
        if (busyJoin || !owner) return;
        const user = owner;
        busyJoin = true; button.disabled = true;
        try {
            const result = await LpPresence.joinFriend(f.friend_id, activity(f), user);
            if (owner === user && !result?.ok && result?.error !== 'cancelled') feedback.textContent = result?.error === 'network' ? t(9) : t(8);
        } catch (_) { if (owner === user) feedback.textContent = t(9); }
        finally { if (owner === user) { busyJoin = false; button.disabled = false; } }
    }
    function friendRow(f, feedback) {
        const row = el('div','lp-m-row');
        const chat = btn('', () => open(f.friend_id), 'lp-m-person');
        const dot = el('span','lp-m-dot'); dot.dataset.status = activity(f)?.status || 'offline';
        const text = el('span','lp-m-persontext');
        text.append(el('strong','',f.nickname),el('small','',detail(f)));
        chat.append(dot,text); chat.title = [f.battle_tag,t(2)].filter(Boolean).join(' · ');
        const unread = inbox.get(f.friend_id);
        if (unread) chat.append(el('b','lp-m-counter',String(Math.min(99,unread))));
        row.append(chat);
        if (activity(f)?.can_join) {
            const b = btn(t(3),() => join(f,b,feedback),'lp-m-join');
            row.append(b);
        }
        return row;
    }
    function drawFriends() {
        const sortedFriends = sorted(), requests = friends.filter(f => f.direction === 'incoming-pending');
        const signature = JSON.stringify([owner,locale(),rosterReady, sortedFriends.map(f =>
            [f.friend_id,f.nickname,f.battle_tag,detail(f),activity(f)?.can_join,activity(f)?.activity_id,inbox.get(f.friend_id)]),
            requests.map(f=>[f.friend_id,f.nickname])]);
        if (home && signature !== homeKey) {
            homeKey = signature;
            home.hidden = !owner || (!sortedFriends.length && !requests.length);
            home.replaceChildren();
            if (!home.hidden) {
                const h = el('div','lp-mf-heading');
                h.append(el('h2','',t(1)),btn(t(0),() => { select(null); open(); }));
                const feedback = el('div','lp-m-status'); feedback.setAttribute('role','status');
                home.append(h,...sortedFriends.slice(0,3).map(f=>friendRow(f,feedback)),feedback);
                if (requests.length) home.append(link(t(7)+' ('+requests.length+')','/messages/?tab=requests'));
            }
        }
        if (!expanded || selected || rosterKey === signature) return;
        const editingTag = document.activeElement === tagField;
        rosterKey = signature; list.replaceChildren();
        if (!owner) {
            const path = location.pathname+location.search+location.hash;
            list.append(link(t(17),'/auth/?return='+encodeURIComponent(path)));
            return;
        }
        if (!rosterReady) { list.append(btn(t(24),refreshFriends)); return; }
        for (const f of requests) {
            const row = el('div','lp-m-row'), user = owner;
            const accept = btn(t(23),async () => {
                if (owner !== user || accept.disabled) return;
                accept.disabled = true;
                try {
                    const r = await LpSocial.acceptFriendRequest(f.friend_id,{expectedUserId:user});
                    if (owner === user && !r.ok) report(t(9));
                    if (owner === user) await refreshFriends();
                } finally { accept.disabled = false; }
            });
            row.append(el('span','lp-m-persontext',f.nickname + ' · ' + t(7)),accept); list.append(row);
        }
        if (!sortedFriends.length && !requests.length) list.append(el('p','lp-m-empty',t(15)));
        for (const f of sortedFriends) list.append(friendRow(f,status));
        tagField.setAttribute('aria-label',addCopy[locale()][0]);
        requestButton.textContent = addCopy[locale()][1];
        list.append(addForm,link(t(22),'/messages/'));
        if (editingTag) tagField.focus({preventScroll:true});
    }
    function paint(force) {
        if (force) rosterKey = '';
        const total = (counts.unread || 0) + (counts.requests || 0);
        launcher.title = t(0);
        launcher.setAttribute('aria-label',t(0)+(total ? ' ('+total+')' : ''));
        badge.textContent = total > 99 ? '99+' : total ? String(total) : '';
        badge.hidden = !total;
        const homeBtn = document.getElementById('lpHomeMsgsBtn'), homeBadge = document.getElementById('lpHomeMsgsBadge');
        if (homeBtn) homeBtn.style.display = owner ? 'inline-flex' : 'none';
        if (homeBadge) { homeBadge.textContent = badge.textContent; homeBadge.style.display = total ? 'inline-flex' : 'none'; }
        const f = selected && accepted(selected);
        back.hidden = !f;
        const otherUnread = Math.max(0,total-(inbox.get(selected)||0));
        back.textContent = otherUnread ? '‹ •' : '‹';
        back.title = otherUnread ? t(26)+' ('+otherUnread+')' : t(11);
        back.setAttribute('aria-label',t(11)); close.setAttribute('aria-label',t(10));
        title.textContent = f ? f.nickname : t(0);
        caption.textContent = f ? detail(f) : t(1); list.hidden = !!f; thread.hidden = !f;
        input.placeholder = t(13); input.setAttribute('aria-label',t(13)); send.textContent = t(12);
        drawFriends();
    }
    async function refreshFriends() {
        if (!owner) return;
        const uid = owner, rev = rowsVersion;
        const result = await LpSocial.getFriends({force:true});
        if (owner !== uid || rev !== rowsVersion) return;
        if (result.ok) applyFriends(result.rows);
        else if (expanded) report(t(9));
    }
    function applyFriends(rows) {
        rowsVersion++; friends = rows; rosterReady = true;
        if (selected && !accepted(selected)) { drafts.delete(selected); select(null); }
        if (expanded && selectedIntent && accepted(selectedIntent)) {
            const id = selectedIntent; selectedIntent = null; select(id);
        }
        paint();
    }
    function updateCounts(next) {
        if (!next) return;
        counts = next;
        if (owner !== next.userId) {
            stopActivity?.();
            stopConversation();
            if (owner) { select(null); selectedIntent = null; }
            drafts.clear(); messages.clear(); input.value = ''; tagField.value = ''; requestButton.disabled = false; log.replaceChildren(); report('');
            owner = next.userId; selected = null; friends = []; inbox.clear(); rosterReady = false; rowsVersion++;
            if (owner && expanded && !selectedIntent) selectedIntent = savedSelection();
            stopActivity = owner ? window.LpPresence?.watchFriendActivities?.(() => paint()) : null;
            if (owner && (expanded || home)) refreshFriends().catch(() => {});
        }
        paint();
    }
    function select(id) {
        if (id && !accepted(id)) return;
        if (selected !== id) {
            if (selected && accepted(selected)) drafts.set(selected,input.value);
            stopConversation(); selected = id; remember(); messages = new Map(); log.replaceChildren();
            input.value = id ? drafts.get(id) || '' : '';
            report(''); rosterKey = '';
        }
        buttonState(); paint(); if (id && expanded) startThread();
    }
    function stopConversation() {
        gen++; stopThread?.(); stopThread = null; clearInterval(poll); poll = null;
        window._lpPanelThread = null;
        loading = null; again = false; sending = false; lastRead = ''; pendingRead = false; composing = false; sendAfterComposition = false; followTail = true;
    }
    function startThread() {
        if (stopThread || !expanded || !owner || !selected) return;
        const epoch = gen;
        window._lpPanelThread = 'dm:'+selected;
        stopThread = LpSocial.subscribeToThread(selected,event => {
            if (epoch !== gen) return;
            if (event.row) merge([event.row]);
            else history();
        });
        history();
        poll = setInterval(() => { if (!document.hidden) history(); },15000);
    }
    function merge(rows) {
        let dirty = !log.childElementCount;
        for (const r of rows) {
            if (!r?.id || !((r.from_id === selected && r.to_id === owner) || (r.from_id === owner && r.to_id === selected))) continue;
            const previous = messages.get(r.id);
            // A read receipt or deletion may arrive while an older history snapshot is in flight.
            const merged = {...previous,...r,read_at:r.read_at || previous?.read_at,deleted_at:r.deleted_at || previous?.deleted_at};
            if (!previous || previous.body !== merged.body || previous.deleted_at !== merged.deleted_at || previous.read_at !== merged.read_at) dirty = true;
            messages.set(r.id,merged);
        }
        if (dirty) {
            const atEnd = !log.childElementCount || log.scrollHeight-log.scrollTop-log.clientHeight < 55;
            const oldTop = log.scrollTop;
            log.replaceChildren();
            const ordered = [...messages.values()].sort((a,b)=>a.created_at.localeCompare(b.created_at)||String(a.id).localeCompare(String(b.id)));
            if (!ordered.length) log.append(el('p','lp-m-empty',t(19)));
            if (ordered.length >= 50) log.append(link(t(25),'/messages/?friend='+encodeURIComponent(selected)));
            for (const row of ordered) {
                const msg = el('p','lp-m-bubble',row.deleted_at ? t(20) : row.body || t(21));
                msg.dataset.mine = String(owner === row.from_id);
                log.append(msg);
            }
            log.scrollTop = atEnd ? log.scrollHeight : oldTop;
        }
        readVisible();
    }
    async function readVisible() {
        if (!expanded || document.hidden || !document.hasFocus() || !selected || !sheet.open || pendingRead || log.scrollHeight-log.scrollTop-log.clientHeight > 60) return;
        const latest = [...messages.values()].filter(r=>r.from_id === selected && !r.read_at).map(r=>r.created_at).sort().at(-1);
        if (!latest || latest <= lastRead) return;
        const epoch = gen;
        pendingRead = true;
        try {
            const r = await LpSocial.markThreadRead(selected,{through:latest,expectedUserId:owner});
            if (epoch === gen && r.ok) lastRead = latest;
        } finally { if (epoch === gen) pendingRead = false; }
    }
    async function history() {
        if (!expanded || !selected || !owner) return;
        if (loading) { again = true; return loading; }
        const epoch = gen;
        loading = (async () => {
            do {
                again = false;
                const result = await LpSocial.getThreadMessages(selected,{limit:50});
                if (epoch !== gen) return;
                if (result.ok) { merge(result.rows); }
                else report(t(9));
            } while (again);
        })().catch(()=>{ if (epoch === gen) report(t(9)); }).finally(()=>{ if (epoch === gen) loading = null; });
        return loading;
    }
    function buttonState() { send.disabled = sending || !input.value.trim(); }
    input.addEventListener('input',buttonState);
    input.addEventListener('compositionstart',()=>{ composing = true; buttonState(); });
    input.addEventListener('compositionend',()=>{
        composing = false; compositionEnd = performance.now(); buttonState();
        if (sendAfterComposition) { sendAfterComposition = false; queueMicrotask(()=>composer.requestSubmit()); }
    });
    // Tapping Send commits the syllable still underlined by the mobile IME.
    // The Enter key used to choose a character never takes this path.
    send.addEventListener('click',event=>{
        if (!composing) return;
        event.preventDefault();
        sendAfterComposition = true; input.blur();
    });
    input.addEventListener('keydown',e => {
        if (e.key !== 'Enter' || e.isComposing || composing || e.keyCode === 229 || performance.now()-compositionEnd < 80) return;
        if (!e.shiftKey && (e.ctrlKey || e.metaKey || !matchMedia('(pointer: coarse)').matches)) {
            e.preventDefault(); composer.requestSubmit();
        }
    });
    composer.addEventListener('submit',async e => {
        e.preventDefault();
        const body = input.value.trim(), epoch = gen, user = owner, peer = selected, original = input.value;
        if (!body || !accepted(peer) || composing || sending || !expanded) return;
        sending = true; buttonState(); report('');
        try {
            const r = await LpSocial.sendMessage(peer,body,null,{expectedUserId:user});
            if (owner !== user) return;
            if (r.ok && drafts.get(peer) === original) drafts.delete(peer);
            if (epoch !== gen) return;
            if (!r.ok) { report(t(9)); return; }
            if (input.value === original) input.value = '';
            if (r.message && typeof r.message === 'object') merge([r.message]);
            log.scrollTop = log.scrollHeight;
            await history();
        } catch (_) { if (epoch === gen) report(t(9)); }
        finally { if (epoch === gen) { sending = false; buttonState(); } }
    });
    const inviteAction = btn('',()=>{ const f = accepted(selected); if (f) invite(f); }, 'lp-m-invite');
    thread.prepend(inviteAction);
    function updateLanguage() { inviteAction.textContent = t(14); paint(true); }
    log.addEventListener('scroll',()=>{
        followTail = log.scrollHeight-log.scrollTop-log.clientHeight < 60;
        readVisible();
    },{passive:true});
    for (const event of ['keydown','keyup','keypress','pointerdown','pointerup','touchstart','touchend','click']) sheet.addEventListener(event,e=>e.stopPropagation());
    sheet.addEventListener('cancel',e => { e.preventDefault(); collapse(); });
    sheet.addEventListener('close',()=>{ if (expanded && !sheet.open) collapse(); });
    window.addEventListener('focus',()=>{ if (expanded && selected) history(); });
    document.addEventListener('visibilitychange',()=>{ if (!document.hidden && expanded && selected) history(); });
    window.addEventListener('lp:messenger-update',e=>updateCounts(e.detail));
    window.addEventListener('lp:friendships-changed',e=>{ if (owner && e.detail.userId === owner) applyFriends(e.detail.rows); });
    window.addEventListener('lp:messenger-inbox',e=>{
        if (!owner || e.detail.userId !== owner) return;
        inbox = new Map(e.detail.rows.map(r=>[r.friend_id,Number(r.unread_count)||0]));
        paint();
    });
    window.addEventListener('storage',e=>{ if (e.newValue && /^sb-.+-auth-token$/.test(e.key || '')) ready().catch(()=>{}); });
    document.addEventListener('lp:langchanged',updateLanguage);
    document.addEventListener('fullscreenchange',moveLauncher);
    document.addEventListener('webkitfullscreenchange',moveLauncher);
    document.addEventListener('close',moveLauncher,true);
    new MutationObserver(moveLauncher).observe(document.documentElement,{subtree:true,attributes:true,attributeFilter:['open']});
    window.visualViewport?.addEventListener('resize', updateViewport);
    window.visualViewport?.addEventListener('scroll', updateViewport);
    document.getElementById('lpHomeMsgsBtn')?.addEventListener('click',e=>{ e.preventDefault(); open(); });
    window.LpMessengerPanel = {open,openChat:open,collapse};
    window.LpMessengerBar = true;
    document.documentElement.classList.add('lp-has-messenger');
    updateLanguage(); buttonState(); moveLauncher();
    if (hasSession() || window.LpNotify) ready().catch(()=>{});
    if (!window.lpMemberNotifyReady && window.supabase && typeof getSupabase === 'function') {
        getSupabase().auth.onAuthStateChange((_event,session)=>{ if (session) setTimeout(()=>ready().catch(()=>{}),0); });
    }
})();
