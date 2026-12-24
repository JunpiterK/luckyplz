/* lpModeration.js — player reports + sanction notices. Self-contained; load lazily.
 *
 *   LpModeration.report({ userId, name, context })  -> Promise<{ok, updated?, error?, cancelled?}>
 *   LpModeration.sanctions({ force })               -> Promise<{ok, active[], notices[], unavailable?}>
 *   LpModeration.notice()                           -> Promise<number>  (banner for restrictions / new warnings)
 *   LpModeration.chatBlockedReason(err?)            -> string  ('' when chat is allowed)
 *   LpModeration.mpBlockedReason(err?)              -> string  ('' when multiplayer is allowed)
 *
 * Server side: supabase/migrations/2026-12-05-reports-sanctions.sql. Before that migration is applied
 * every call degrades quietly: sanctions() resolves with unavailable:true, notice() shows nothing and
 * report() tells the player the feature is not ready instead of throwing.
 * Dialogs are modal <dialog>s, so one opened from the messenger sheet stacks above it (top layer). */
(function () {
    'use strict';
    if (window.LpModeration) return;

    var L = {
        reportTitle: { ko: '{name} 신고', en: 'Report {name}', ja: '{name} を通報', zh: '举报 {name}', es: 'Denunciar a {name}', pt: 'Denunciar {name}' },
        reportLead: { ko: '무엇이 문제였나요?', en: 'What went wrong?', ja: '何が問題でしたか？', zh: '发生了什么问题？', es: '¿Qué pasó?', pt: 'O que aconteceu?' },
        abuse: { ko: '욕설·도배', en: 'Abuse or spam', ja: '暴言・スパム', zh: '辱骂·刷屏', es: 'Insultos o spam', pt: 'Ofensas ou spam' },
        unsporting: { ko: '비매너 플레이', en: 'Unsporting play', ja: 'マナー違反', zh: '恶意游戏', es: 'Juego antideportivo', pt: 'Jogo antidesportivo' },
        cheating: { ko: '부정행위', en: 'Cheating', ja: '不正行為', zh: '作弊', es: 'Trampas', pt: 'Trapaça' },
        name: { ko: '부적절한 닉네임', en: 'Inappropriate nickname', ja: '不適切なニックネーム', zh: '不当昵称', es: 'Apodo inapropiado', pt: 'Apelido impróprio' },
        noteLabel: { ko: '추가 설명 (선택)', en: 'Details (optional)', ja: '補足（任意）', zh: '补充说明（可选）', es: 'Detalles (opcional)', pt: 'Detalhes (opcional)' },
        send: { ko: '신고하기', en: 'Send report', ja: '通報する', zh: '提交举报', es: 'Enviar', pt: 'Enviar' },
        cancel: { ko: '취소', en: 'Cancel', ja: 'キャンセル', zh: '取消', es: 'Cancelar', pt: 'Cancelar' },
        close: { ko: '닫기', en: 'Close', ja: '閉じる', zh: '关闭', es: 'Cerrar', pt: 'Fechar' },
        sending: { ko: '보내는 중…', en: 'Sending…', ja: '送信中…', zh: '发送中…', es: 'Enviando…', pt: 'Enviando…' },
        sent: { ko: '신고했어요. 확인 후 조치할게요.', en: 'Report sent. We will review it.', ja: '通報しました。確認します。', zh: '已提交，我们会审核。', es: 'Enviado. Lo revisaremos.', pt: 'Enviado. Vamos analisar.' },
        updated: { ko: '이전 신고를 업데이트했어요.', en: 'Your earlier report was updated.', ja: '以前の通報を更新しました。', zh: '已更新你之前的举报。', es: 'Se actualizó tu denuncia anterior.', pt: 'Sua denúncia anterior foi atualizada.' },
        needLogin: { ko: '로그인 후 신고할 수 있어요.', en: 'Sign in to report a player.', ja: 'ログインすると通報できます。', zh: '登录后才能举报。', es: 'Inicia sesión para denunciar.', pt: 'Entre para denunciar.' },
        signIn: { ko: '로그인', en: 'Sign in', ja: 'ログイン', zh: '登录', es: 'Iniciar sesión', pt: 'Entrar' },
        noAccount: { ko: '계정 없는 손님은 신고할 수 없어요.', en: 'Guests without an account cannot be reported.', ja: 'アカウントのないゲストは通報できません。', zh: '无账号的访客无法被举报。', es: 'No se puede denunciar a invitados sin cuenta.', pt: 'Convidados sem conta não podem ser denunciados.' },
        unavailable: { ko: '신고 기능을 아직 쓸 수 없어요.', en: 'Reporting is not available yet.', ja: '通報機能はまだ使えません。', zh: '举报功能暂未开放。', es: 'La función aún no está disponible.', pt: 'O recurso ainda não está disponível.' },
        rate_limited: { ko: '하루 5건까지 신고할 수 있어요.', en: 'Limit: 5 new reports per day.', ja: '通報は1日5件までです。', zh: '每天最多举报5次。', es: 'Máximo 5 denuncias nuevas al día.', pt: 'Máximo de 5 denúncias novas por dia.' },
        self: { ko: '내 계정은 신고할 수 없어요.', en: 'You cannot report yourself.', ja: '自分は通報できません。', zh: '不能举报自己。', es: 'No puedes denunciarte.', pt: 'Você não pode se denunciar.' },
        not_found: { ko: '이 플레이어는 신고할 수 없어요.', en: 'This player cannot be reported.', ja: 'このプレイヤーは通報できません。', zh: '无法举报该玩家。', es: 'No se puede denunciar a este jugador.', pt: 'Este jogador não pode ser denunciado.' },
        blocked: { ko: '지금은 신고할 수 없어요.', en: 'You cannot report right now.', ja: '今は通報できません。', zh: '目前无法举报。', es: 'No puedes denunciar ahora.', pt: 'Você não pode denunciar agora.' },
        note_too_long: { ko: '설명은 300자까지예요.', en: 'Details: 300 characters max.', ja: '補足は300文字までです。', zh: '说明最多300字。', es: 'Detalles: máximo 300 caracteres.', pt: 'Detalhes: máximo de 300 caracteres.' },
        generic: { ko: '보내지 못했어요. 다시 시도해 주세요.', en: 'Could not send. Please try again.', ja: '送信できませんでした。もう一度お試しください。', zh: '发送失败，请重试。', es: 'No se pudo enviar. Inténtalo de nuevo.', pt: 'Não foi possível enviar. Tente de novo.' },
        warning: { ko: '경고: {reason}', en: 'Warning: {reason}', ja: '警告：{reason}', zh: '警告：{reason}', es: 'Aviso: {reason}', pt: 'Aviso: {reason}' },
        rename: { ko: '닉네임을 바꿔 주세요. {reason}', en: 'Please change your nickname. {reason}', ja: 'ニックネームを変更してください。{reason}', zh: '请更改昵称。{reason}', es: 'Cambia tu apodo. {reason}', pt: 'Troque seu apelido. {reason}' },
        chat_mute: { ko: '{until}까지 채팅이 제한돼요. {reason}', en: 'Chat is restricted until {until}. {reason}', ja: '{until}までチャットが制限されます。{reason}', zh: '聊天受限至 {until}。{reason}', es: 'Chat restringido hasta {until}. {reason}', pt: 'Chat restrito até {until}. {reason}' },
        mp_suspend: { ko: '{until}까지 멀티플레이가 제한돼요. {reason}', en: 'Multiplayer is restricted until {until}. {reason}', ja: '{until}までマルチプレイが制限されます。{reason}', zh: '多人游戏受限至 {until}。{reason}', es: 'Multijugador restringido hasta {until}. {reason}', pt: 'Multijogador restrito até {until}. {reason}' },
        ban: { ko: '계정이 정지됐어요. {reason}', en: 'Your account is suspended. {reason}', ja: 'アカウントが停止されています。{reason}', zh: '账号已被封停。{reason}', es: 'Tu cuenta está suspendida. {reason}', pt: 'Sua conta está suspensa. {reason}' },
        ack: { ko: '확인했어요', en: 'Got it', ja: '確認しました', zh: '我知道了', es: 'Entendido', pt: 'Entendi' },
        chatMuted: { ko: '{until}까지 채팅할 수 없어요.', en: 'You cannot chat until {until}.', ja: '{until}までチャットできません。', zh: '{until}前无法聊天。', es: 'No puedes chatear hasta {until}.', pt: 'Você não pode conversar até {until}.' },
        chatMutedNow: { ko: '지금은 채팅할 수 없어요.', en: 'Chat is restricted right now.', ja: '現在チャットできません。', zh: '目前无法聊天。', es: 'El chat está restringido ahora.', pt: 'O chat está restrito agora.' },
        mpSuspended: { ko: '{until}까지 멀티플레이를 쓸 수 없어요.', en: 'Multiplayer is off until {until}.', ja: '{until}までマルチプレイを使えません。', zh: '{until}前无法使用多人游戏。', es: 'Multijugador desactivado hasta {until}.', pt: 'Multijogador desativado até {until}.' },
        mpSuspendedNow: { ko: '지금은 멀티플레이를 쓸 수 없어요.', en: 'Multiplayer is off right now.', ja: '現在マルチプレイを使えません。', zh: '目前无法使用多人游戏。', es: 'Multijugador desactivado ahora.', pt: 'Multijogador desativado agora.' }
    };
    var REASONS = ['abuse', 'unsporting', 'cheating', 'name'];

    function lang() {
        var code = '';
        try { code = (new URLSearchParams(location.search).get('lang') || localStorage.getItem('luckyplz_lang') || document.documentElement.lang || navigator.language || 'en'); } catch (_) { code = 'en'; }
        code = String(code).toLowerCase().split('-')[0];
        return L.send[code] ? code : 'en';
    }
    function t(key, vars) {
        var row = L[key] || {}, s = row[lang()] || row.en || key;
        if (vars) Object.keys(vars).forEach(function (k) { s = s.split('{' + k + '}').join(vars[k] == null ? '' : vars[k]); });
        return s.replace(/\s+/g, ' ').trim();
    }
    function whenText(iso) {
        if (!iso) return '';
        try { return new Date(iso).toLocaleString(lang() === 'zh' ? 'zh-CN' : lang(), { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }); }
        catch (_) { return String(iso).slice(0, 16).replace('T', ' '); }
    }

    /* ---------- Supabase client (already on the page in practice; load it if not) ---------- */
    var clientPromise = null;
    function loadScript(src, ready) {
        return new Promise(function (resolve, reject) {
            if (ready()) return resolve();
            var s = document.createElement('script'); s.src = src; s.async = true;
            s.onload = function () { ready() ? resolve() : reject(new Error('script')); };
            s.onerror = function () { reject(new Error('script')); };
            document.head.appendChild(s);
        });
    }
    function client() {
        try { return typeof window.getSupabase === 'function' ? window.getSupabase() : null; } catch (_) { return null; }
    }
    function ensureClient() {
        if (client()) return Promise.resolve(client());
        if (!clientPromise) {
            clientPromise = loadScript('/vendor/supabase.min.js', function () { return !!window.supabase; })
                .then(function () { return loadScript('/js/supabase-config.js', function () { return typeof window.getSupabase === 'function'; }); })
                .then(client, function () { clientPromise = null; return null; });
        }
        return clientPromise;
    }
    function uidOf(db) {
        return db.auth.getSession().then(function (r) { return r && r.data && r.data.session && r.data.session.user ? r.data.session.user.id : null; }, function () { return null; });
    }
    function missing(err) {
        var s = err ? [err.code, err.message, err.details, err.hint].join(' ') : '';
        return /PGRST202|42883|42703|42P01|schema cache|does not exist|Could not find the function/i.test(s);
    }

    /* ---------- styles, injected once ---------- */
    function style() {
        if (document.getElementById('lpmod-style')) return;
        var css = [
            '.lpmod-dlg,.lpmod-dlg *{box-sizing:border-box;font-family:system-ui,-apple-system,"Segoe UI","Malgun Gothic",sans-serif;letter-spacing:normal;text-transform:none}',
            '.lpmod-dlg{position:fixed;inset:0;margin:auto;height:fit-content;padding:0;border:1px solid #365874;border-radius:18px;background:#101c2b;color:#e7f3fe;color-scheme:dark;width:min(420px,calc(100vw - 24px));max-width:none;max-height:calc(100dvh - 24px);overflow:auto;box-shadow:0 20px 60px #020b1ca6,0 0 16px #00D9FF33;line-height:1.4;font-size:15px}',
            '.lpmod-dlg::backdrop{background:#030b19b0}',
            '.lpmod-dlg.lpmod-fb{position:fixed;inset:0;margin:auto;height:fit-content;z-index:2147483647}',
            '.lpmod-dlg:not([open]){display:none}',
            '.lpmod-h{display:flex;align-items:center;gap:8px;padding:14px 16px;background:#15283c;border-bottom:1px solid #29455d}',
            '.lpmod-h h2{margin:0;font:700 17px/1.3 system-ui,sans-serif;color:#e8f6ff;overflow-wrap:anywhere;flex:1}',
            '.lpmod-b{padding:14px 16px 16px;display:flex;flex-direction:column;gap:12px}',
            '.lpmod-b fieldset{margin:0;padding:0;border:0;min-width:0;display:flex;flex-direction:column;gap:6px}',
            '.lpmod-b legend{padding:0;margin:0 0 6px;color:#a2b7c9;font-size:13px}',
            '.lpmod-opt{display:flex;align-items:center;gap:10px;min-height:44px;padding:8px 12px;border:1px solid #29455d;border-radius:10px;background:#0c1b2b;color:#e7f3fe;cursor:pointer;font-size:15px}',
            '.lpmod-opt:has(input:checked){border-color:#00D9FF;background:#12304a}',
            '.lpmod-opt input{width:18px;height:18px;margin:0;accent-color:#00D9FF;flex:none}',
            '.lpmod-b label.lpmod-lbl{color:#a2b7c9;font-size:13px;display:block;margin-bottom:6px}',
            '.lpmod-b textarea{display:block;width:100%;min-height:76px;max-height:160px;margin:0;padding:10px 12px;resize:vertical;border:1px solid #426178;border-radius:10px;background:#0c1b2b;color:#fff;font:16px/1.4 system-ui,sans-serif}',
            '.lpmod-count{align-self:flex-end;color:#92b1c7;font-size:12px;margin-top:-6px}',
            '.lpmod-row{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap}',
            '.lpmod-btn{min-height:44px;min-width:44px;padding:8px 16px;border-radius:10px;border:1px solid #355470;background:#18314a;color:#a7e6ff;font:600 15px/1.3 system-ui,sans-serif;cursor:pointer;text-decoration:none;display:inline-flex;align-items:center;justify-content:center;margin:0;touch-action:manipulation}',
            '.lpmod-btn.lpmod-pri{background:#8cddff;color:#08243a;border-color:#8cddff}',
            '.lpmod-btn:disabled{opacity:.55;cursor:default}',
            '.lpmod-btn:focus-visible,.lpmod-dlg textarea:focus-visible,.lpmod-opt:has(input:focus-visible){outline:2px solid #98e6ff;outline-offset:2px}',
            '.lpmod-msg{margin:0;padding:10px 12px;border-radius:10px;background:#0c1b2b;border:1px solid #29455d;color:#e5f0fa;overflow-wrap:anywhere}',
            '.lpmod-msg.lpmod-err{color:#ffdfad;border-color:#7a5a2c}',
            '.lpmod-msg.lpmod-ok{border-color:#2f7d60;color:#c9f5df}',
            '.lpmod-msg:empty{display:none}',
            '#lpmod-notice{position:fixed;left:50%;transform:translateX(-50%);bottom:max(12px,env(safe-area-inset-bottom));z-index:2147483640;width:min(420px,calc(100vw - 24px));display:flex;flex-direction:column;gap:8px;margin:0;padding:0;border:0;background:none;color:#e7f3fe;overflow:visible;inset:auto auto max(12px,env(safe-area-inset-bottom)) 50%}',
            '#lpmod-notice,#lpmod-notice *{box-sizing:border-box;font-family:system-ui,-apple-system,"Segoe UI","Malgun Gothic",sans-serif}',
            '.lpmod-n{display:flex;gap:10px;align-items:flex-start;padding:10px 12px;border-radius:14px;background:#101c2b;border:1px solid #365874;border-left:4px solid #f7b263;box-shadow:0 8px 28px #020b1ca6;font-size:14px;line-height:1.4;color:#e7f3fe}',
            '.lpmod-n[data-kind=ban]{border-left-color:#ff8a80}.lpmod-n[data-kind=chat_mute],.lpmod-n[data-kind=mp_suspend]{border-left-color:#00D9FF}',
            '.lpmod-n p{margin:0;flex:1;min-width:0;overflow-wrap:anywhere}',
            '.lpmod-n .lpmod-btn{min-height:44px;padding:6px 12px;font-size:14px;flex:none}',
            '.ui-ko:is(.lpmod-dlg,#lpmod-notice){word-break:keep-all;overflow-wrap:break-word;overflow-wrap:anywhere}'   /* Korean breaks between words only */
        ].join('\n');
        var el = document.createElement('style'); el.id = 'lpmod-style'; el.textContent = css;
        (document.head || document.documentElement).appendChild(el);
    }
    function el(tag, cls, text) {
        var n = document.createElement(tag);
        if (cls) n.className = cls;
        if (text != null) n.textContent = text;
        return n;
    }

    /* ---------- report dialog ---------- */
    var openReport = null;
    function fsParent() { return document.fullscreenElement || document.webkitFullscreenElement || document.body; }
    function noticeParent() {
        return document.querySelector('dialog#lpMessengerSheet[open]') || document.fullscreenElement || document.webkitFullscreenElement || document.body;
    }
    /* Inside a live room or a game page, signing in must not navigate the room away: open a new tab there. */
    function signInLink() {
        var a = el('a', 'lpmod-btn lpmod-pri', t('signIn'));
        a.href = '/auth/?return=' + encodeURIComponent(location.pathname + location.search);
        var live = /^\/(games|r)\//.test(location.pathname) || /[?&]r=/.test(location.search);
        if (live) { a.target = '_blank'; a.rel = 'noopener'; }
        return a;
    }
    /* Check the session before showing the form so a signed-out viewer never types a report for nothing. */
    function report(opts) {
        if (openReport) return openReport;
        var gate = 'ok';
        var p = ensureClient().then(function (db) {
            if (!db) { gate = 'unavailable'; return null; }
            return uidOf(db).then(function (uid) { if (!uid) gate = 'signedout'; });
        }).catch(function () { gate = 'unavailable'; }).then(function () { return openDialog(opts, gate); });
        openReport = p;
        p.then(function () { if (openReport === p) openReport = null; });
        return p;
    }
    function openDialog(opts, gate) {
        opts = opts || {};
        style();
        var userId = typeof opts.userId === 'string' && /^[0-9a-f-]{36}$/i.test(opts.userId) ? opts.userId : '';
        var name = String(opts.name || '').slice(0, 40);
        var prevFocus = document.activeElement;
        var dlg = el('dialog', 'lpmod-dlg' + (lang() === 'ko' ? ' ui-ko' : ''));
        var uid = 'lpmod' + Math.random().toString(36).slice(2, 7);
        dlg.setAttribute('aria-labelledby', uid + 'h');
        var head = el('div', 'lpmod-h'), h2 = el('h2', '', t('reportTitle', { name: name || '' }));
        if (!name) h2.textContent = t('reportTitle', { name: '' });
        h2.id = uid + 'h'; head.appendChild(h2);
        var body = el('div', 'lpmod-b'); dlg.append(head, body);
        var done = null, result = { ok: false, cancelled: true };
        var promise = new Promise(function (resolve) { done = resolve; });

        function finish() {
            try { if (dlg.open && dlg.close) dlg.close(); } catch (_) {}
            if (dlg.parentNode) dlg.parentNode.removeChild(dlg);
            try { if (prevFocus && prevFocus.focus && document.contains(prevFocus)) prevFocus.focus(); } catch (_) {}
            done(result);
        }
        function message(text, kind, extra) {
            body.textContent = '';
            var p = el('p', 'lpmod-msg' + (kind ? ' lpmod-' + kind : ''), text);
            p.setAttribute('role', kind === 'err' ? 'alert' : 'status');
            body.appendChild(p);
            var row = el('div', 'lpmod-row');
            if (extra) row.appendChild(extra);
            var close = el('button', 'lpmod-btn' + (extra ? '' : ' lpmod-pri'), t('close')); close.type = 'button';
            close.onclick = finish; row.appendChild(close); body.appendChild(row);
            close.focus();
        }

        if (!userId) {
            result = { ok: false, error: 'no_account' };
            message(t('noAccount'), 'err');
        } else if (gate === 'signedout') {
            result = { ok: false, error: 'not_authenticated' };
            message(t('needLogin'), 'err', signInLink());
        } else if (gate === 'unavailable') {
            result = { ok: false, error: 'unavailable' };
            message(t('unavailable'), 'err');
        } else {
            var form = el('form'); form.style.cssText = 'display:flex;flex-direction:column;gap:12px;margin:0';
            var fs = el('fieldset'), lg = el('legend', '', t('reportLead')); fs.appendChild(lg);
            REASONS.forEach(function (r, i) {
                var lab = el('label', 'lpmod-opt'), inp = el('input'); inp.type = 'radio'; inp.name = uid; inp.value = r; if (i === 0) inp.checked = true;
                lab.append(inp, el('span', '', t(r))); fs.appendChild(lab);
            });
            var noteWrap = el('div'), noteLbl = el('label', 'lpmod-lbl', t('noteLabel')); noteLbl.htmlFor = uid + 'n';
            var note = el('textarea'); note.id = uid + 'n'; note.maxLength = 300; note.rows = 3;
            var count = el('div', 'lpmod-count', '0/300'); count.setAttribute('aria-hidden', 'true');
            note.addEventListener('input', function () { count.textContent = note.value.length + '/300'; });
            noteWrap.append(noteLbl, note);
            var status = el('p', 'lpmod-msg'); status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
            var row = el('div', 'lpmod-row');
            var cancel = el('button', 'lpmod-btn', t('cancel')); cancel.type = 'button'; cancel.onclick = finish;
            var send = el('button', 'lpmod-btn lpmod-pri', t('send')); send.type = 'submit';
            row.append(cancel, send); form.append(fs, noteWrap, count, status, row); body.appendChild(form);

            form.addEventListener('submit', async function (ev) {
                ev.preventDefault();
                var reason = (form.querySelector('input[name="' + uid + '"]:checked') || {}).value || 'abuse';
                send.disabled = cancel.disabled = true; send.textContent = t('sending');
                status.className = 'lpmod-msg'; status.textContent = '';
                var out = await submit(userId, reason, note.value.trim(), opts.context);
                if (out.ok) {
                    result = { ok: true, updated: !!out.updated };
                    message(t(out.updated ? 'updated' : 'sent'), 'ok');
                } else if (out.error === 'not_authenticated') {
                    result = { ok: false, error: out.error };
                    message(t('needLogin'), 'err', signInLink());
                } else {
                    result = { ok: false, error: out.error };
                    status.className = 'lpmod-msg lpmod-err';
                    status.textContent = t(L[out.error] ? out.error : (out.error === 'unavailable' ? 'unavailable' : 'generic'));
                    send.disabled = cancel.disabled = false; send.textContent = t('send');
                    if (out.error === 'unavailable') send.disabled = true;
                }
            });
        }

        dlg.addEventListener('cancel', function (e) { e.preventDefault(); finish(); });
        dlg.addEventListener('click', function (e) { if (e.target === dlg) finish(); });
        fsParent().appendChild(dlg);
        if (typeof dlg.showModal === 'function') { try { dlg.showModal(); } catch (_) { dlg.classList.add('lpmod-fb'); dlg.setAttribute('open', ''); } }
        else { dlg.classList.add('lpmod-fb'); dlg.setAttribute('open', ''); }
        var first = dlg.querySelector('input[type=radio]:checked') || dlg.querySelector('button');
        if (first) first.focus();
        return promise;
    }

    async function submit(userId, reason, note, context) {
        try {
            var db = await ensureClient();
            if (!db) return { ok: false, error: 'unavailable' };
            var uid = await uidOf(db);
            if (!uid) return { ok: false, error: 'not_authenticated' };
            var r = await db.rpc('submit_player_report', { p_target: userId, p_reason: reason, p_note: note || null, p_context: sanitizeContext(context) });
            if (r.error) return { ok: false, error: missing(r.error) ? 'unavailable' : 'generic' };
            var d = r.data || {};
            return d.ok ? { ok: true, updated: !!d.updated } : { ok: false, error: d.error || 'generic' };
        } catch (_) { return { ok: false, error: 'generic' }; }
    }
    /* Only short id-like strings; the server whitelists again and captures chat evidence itself. */
    function sanitizeContext(c) {
        var out = {};
        if (c && typeof c === 'object') ['game', 'room', 'conversation_id', 'source'].forEach(function (k) {
            if (typeof c[k] === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(c[k])) out[k] = c[k];
        });
        return out;
    }

    /* ---------- sanctions + notices ---------- */
    var S = { data: null, uid: null, at: 0, pending: null, missingUntil: 0 };
    var EMPTY = function (extra) { return Object.assign({ ok: true, active: [], notices: [] }, extra || {}); };
    function sanctions(o) {
        var force = o && o.force;
        if (!force && S.data && Date.now() - S.at < 60000) return Promise.resolve(S.data);
        if (!force && Date.now() < S.missingUntil) return Promise.resolve(EMPTY({ unavailable: true }));
        if (S.pending) return S.pending;
        S.pending = (async function () {
            try {
                var db = await ensureClient();
                if (!db) return EMPTY({ unavailable: true });
                var uid = await uidOf(db);
                if (!uid) { S.data = EMPTY({ anon: true }); S.uid = null; S.at = Date.now(); return S.data; }
                var r = await db.rpc('my_sanctions');
                if (r.error) {
                    if (missing(r.error)) S.missingUntil = Date.now() + 600000;
                    return EMPTY({ unavailable: true });
                }
                var d = r.data || {};
                S.data = d.ok ? { ok: true, active: d.active || [], notices: d.notices || [] } : EMPTY({ unavailable: true });
                S.uid = uid; S.at = Date.now();
                return S.data;
            } catch (_) { return EMPTY({ unavailable: true }); }
            finally { S.pending = null; }
        })();
        return S.pending;
    }
    function activeOf(kind) {
        var list = S.data && S.data.active || [];
        for (var i = 0; i < list.length; i++) if (list[i].kind === kind && (!list[i].ends_at || new Date(list[i].ends_at) > new Date())) return list[i];
        return null;
    }
    function errText(err) {
        if (!err) return '';
        return [err.message, err.code, err.details, err.hint].filter(Boolean).join(' ');
    }
    function chatBlockedReason(err) {
        var hit = /chat_muted|P0010/.test(errText(err)), cur = activeOf('chat_mute');
        if (!hit && !cur) return '';
        if (hit && !cur) sanctions({ force: true });
        return cur ? t('chatMuted', { until: whenText(cur.ends_at) }) : t('chatMutedNow');
    }
    function mpBlockedReason(err) {
        var hit = /mp_suspended|P0011/.test(errText(err)), cur = activeOf('mp_suspend');
        if (!hit && !cur) return '';
        if (hit && !cur) sanctions({ force: true });
        return cur ? t('mpSuspended', { until: whenText(cur.ends_at) }) : t('mpSuspendedNow');
    }

    function seenIds() { try { return JSON.parse(sessionStorage.getItem('lpmod_seen') || '[]'); } catch (_) { return []; } }
    function markSeen(id) { try { var a = seenIds(); if (a.indexOf(id) < 0) a.push(id); sessionStorage.setItem('lpmod_seen', JSON.stringify(a.slice(-30))); } catch (_) {} }

    /* The notice must live inside whatever is top-layer-modal right now (open messenger sheet, fullscreen game),
       otherwise the modal makes it inert. Re-parenting closes a popover, so show it again. */
    function place(host) {
        var want = noticeParent();
        if (!host || host.parentNode === want) return;
        want.appendChild(host);
        try { if (host.showPopover && !host.matches(':popover-open')) host.showPopover(); } catch (_) {}
    }
    function refit() { place(document.getElementById('lpmod-notice')); }

    async function notice() {
        var d = await sanctions();
        var seen = seenIds(), items = [];
        (d.notices || []).forEach(function (n) { items.push({ id: n.id, kind: n.kind, ack: true, text: t(n.kind, { reason: n.reason }) }); });
        (d.active || []).forEach(function (a) {
            if (seen.indexOf(a.id) >= 0) return;
            items.push({ id: a.id, kind: a.kind, ack: false, text: t(a.kind, { reason: a.reason, until: whenText(a.ends_at) }) });
        });
        var host = document.getElementById('lpmod-notice');
        if (!items.length) { if (host && host.parentNode) host.parentNode.removeChild(host); return 0; }
        style();
        if (!host) {
            host = el('div'); host.id = 'lpmod-notice'; host.setAttribute('role', 'region'); host.setAttribute('aria-label', 'Notice');
            if ('popover' in host) { host.setAttribute('popover', 'manual'); }
            noticeParent().appendChild(host);
        } else { host.textContent = ''; place(host); }
        host.classList.toggle('ui-ko', lang() === 'ko');
        items.slice(0, 3).forEach(function (it) {
            var card = el('div', 'lpmod-n'); card.dataset.kind = it.kind;
            card.setAttribute('role', it.kind === 'ban' ? 'alert' : 'status');
            var p = el('p', '', it.text), b = el('button', 'lpmod-btn', t(it.ack ? 'ack' : 'close')); b.type = 'button';
            b.onclick = function () {
                if (card.parentNode) card.parentNode.removeChild(card);
                if (!host.children.length && host.parentNode) host.parentNode.removeChild(host);
                if (!it.ack) { markSeen(it.id); return; }
                ensureClient().then(function (db) { return db && db.rpc('acknowledge_sanction', { p_id: it.id }); })
                    .then(function () { S.at = 0; }, function () {});
            };
            card.append(p, b); host.appendChild(card);
        });
        try { if (host.showPopover) host.showPopover(); } catch (_) {}
        return Math.min(items.length, 3);
    }

    window.LpModeration = { report: report, sanctions: sanctions, notice: notice, chatBlockedReason: chatBlockedReason, mpBlockedReason: mpBlockedReason, refit: refit };
})();
