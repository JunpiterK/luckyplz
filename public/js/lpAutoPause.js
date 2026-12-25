/* lpAutoPause.js — 조작형 게임 공통 '자리 비움 자동 일시정지' (2026-09-25)
 *
 * 운영자: "혼자 하는 조작형 레트로 게임은 홈 버튼을 누르거나 다른 곳으로 가면 자동으로 Pause,
 *          돌아오면 Resume / Quit 을 골라 재개하거나 끝낼 수 있게."
 *
 * 사용 — 게임 초기화 때 한 번(모듈보다 먼저 실행돼도 되도록 큐에 넣는다):
 *   (window.LpAutoPauseQ = window.LpAutoPauseQ || []).push({
 *       isActive: function(){ return playing && !gameOver && !paused && !isMultiplayer },  // 지금 멈출 대상인가
 *       pause:    function(){ ... },   // 게임 자체 일시정지(루프 정지)
 *       resume:   function(){ ... },   // 게임 자체 재개
 *       quit:     function(){ ... },   // 생략하면 LpNav 게임 홈(없으면 /games/<id>/ 새로고침)
 *       anywhere: true                 // 생략 가능 — '계속하기' 위의 글자를 눌러도 이어 간다(제 일시정지 화면도 아무 데나 눌러 이어 가는 게임)
 *   });
 * - 화면이 숨겨지는 순간(visibilitychange·pagehide) isActive() 면 pause() 를 부르고,
 *   다시 보이면 '계속하기 / 그만하기' 창을 띄운다. 게임이 이미 자기 정지 화면을 띄웠어도 그 위에 뜬다.
 * - 2026-12-03: freeze·창 blur(다른 창 클릭·알림창·통화 배너)도 멈춘다. 창이 떠 있는 동안은 게임 <head> 의
 *   자리비움 가드(LpAway, scripts/lp_away_guard.js)로 소리를 막고, '계속하기'에서 푼다.
 * - 멀티·방장 모드는 게임이 isActive 에서 false 를 돌려 제외한다(남의 판을 멈추면 안 된다).
 * - 캔버스 게임의 touchstart preventDefault 함정을 피하려고 창 안 터치는 전파를 멈추고 pointerup 에서도 동작한다.
 */
(function () {
    'use strict';
    /* pointerup 으로 처리한 뒤 곧이어 오는 click 이, 방금 같은 자리에 새로 뜬 버튼(예: 시작 화면 Start)을
       눌러 버리는 문제(2026-09-25 실측) — 0.45초 동안 그 click 을 삼킨다. 공용(두 모듈이 같은 값을 쓴다) */
    if (!window.__lpClickGuard) {
        window.__lpClickGuard = 1;
        window.addEventListener('click', function (e) {
            if (Date.now() < (window.__lpSwallowClickUntil || 0)) { e.preventDefault(); e.stopImmediatePropagation(); }
        }, true);
    }
    if (window.LpAutoPause) return;
    var L = {
        ko: ['일시정지됨', '자리를 비운 사이 게임을 멈춰 두었어요', '계속하기', '그만하기'],
        en: ['Paused', 'We paused the game while you were away', 'Resume', 'Quit'],
        ja: ['一時停止中', '離れている間、ゲームを止めておきました', '再開', 'やめる'],
        zh: ['已暂停', '你离开时游戏已自动暂停', '继续', '退出'],
        es: ['En pausa', 'Pausamos el juego mientras no estabas', 'Continuar', 'Salir'],
        pt: ['Pausado', 'Pausamos o jogo enquanto você estava fora', 'Continuar', 'Sair'],
        de: ['Pausiert', 'Das Spiel wurde pausiert, während du weg warst', 'Weiter', 'Beenden'],
        fr: ['En pause', 'Le jeu a été mis en pause pendant ton absence', 'Reprendre', 'Quitter'],
        ru: ['Пауза', 'Игра на паузе, пока тебя не было', 'Продолжить', 'Выйти'],
        ar: ['متوقف مؤقتًا', 'أوقفنا اللعبة أثناء غيابك', 'متابعة', 'خروج'],
        hi: ['रुका हुआ', 'आपके जाने पर खेल रोक दिया गया', 'जारी रखें', 'छोड़ें'],
        th: ['หยุดชั่วคราว', 'เกมหยุดไว้ระหว่างที่คุณไม่อยู่', 'เล่นต่อ', 'ออก'],
        id: ['Dijeda', 'Game dijeda saat kamu pergi', 'Lanjut', 'Keluar'],
        vi: ['Tạm dừng', 'Trò chơi đã tạm dừng khi bạn rời đi', 'Tiếp tục', 'Thoát'],
        tr: ['Duraklatıldı', 'Sen yokken oyun duraklatıldı', 'Devam', 'Çık']
    };
    function t() {
        var l = 'en';
        try { l = (localStorage.getItem('luckyplz_lang') || 'en').toLowerCase(); } catch (_) {}
        if (l === 'gb') l = 'en';
        return L[l] || L.en;
    }
    var cfgs = [], pending = null, ov = null, lastAct = 0;

    var st = document.createElement('style');
    st.textContent =
        '.lp-ap-ov{position:fixed;inset:0;z-index:9500;display:none;align-items:center;justify-content:center;padding:20px;' +
        'box-sizing:border-box;overflow:auto;background:rgba(4,5,14,.72);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);touch-action:none}' +
        '.lp-ap-ov.on{display:flex}' +
        '.lp-ap-card{width:100%;box-sizing:border-box;max-width:390px;max-height:calc(100dvh - 40px);overflow:auto;text-align:center;padding:24px 20px 20px;border-radius:20px;color:#fff;' +
        'background:linear-gradient(180deg,#191b38,#0e0f24);border:1px solid rgba(255,255,255,.12);' +
        'box-shadow:0 20px 60px rgba(0,0,0,.55);font-family:"Noto Sans KR",sans-serif;animation:lpApIn .2s ease-out}' +
        '@keyframes lpApIn{from{transform:scale(.94);opacity:.4}to{transform:none;opacity:1}}' +
        '.lp-ap-ic{font-size:34px;line-height:1;margin-bottom:8px}' +
        '.lp-ap-t{font-size:1.25em;font-weight:900;color:#FFE66D;margin-bottom:6px}' +
        '.lp-ap-s{font-size:.86em;color:rgba(255,255,255,.66);line-height:1.5;margin-bottom:18px}' +
        '.lp-ap-b{display:flex;flex-direction:column;gap:9px}' +
        '.lp-ap-b button{padding:13px;border-radius:14px;font:800 1em "Noto Sans KR",sans-serif;cursor:pointer;' +
        'touch-action:manipulation;-webkit-tap-highlight-color:transparent}' +
        '.lp-ap-go{border:0;color:#10131f;background:linear-gradient(135deg,#FFE66D,#FF9A3C);box-shadow:0 6px 18px rgba(255,154,60,.3)}' +
        '.lp-ap-q{border:1px solid rgba(255,255,255,.18);color:rgba(255,255,255,.85);background:rgba(255,255,255,.06)}' +
        '.lp-ap-b button:active{transform:translateY(1px)}';
    (document.head || document.documentElement).appendChild(st);

    function build() {
        if (ov) return;
        ov = document.createElement('div');
        ov.className = 'lp-ap-ov';
        ov.setAttribute('role', 'dialog');
        ov.setAttribute('aria-modal', 'true');
        ov.innerHTML = '<div class="lp-ap-card"><div class="lp-ap-ic">⏸</div><div class="lp-ap-t"></div><div class="lp-ap-s"></div>' +
            '<div class="lp-ap-b"><button type="button" class="lp-ap-go" data-ap="go"></button>' +
            '<button type="button" class="lp-ap-q" data-ap="quit"></button></div></div>';
        document.body.appendChild(ov);
        ['touchstart', 'touchend', 'touchmove', 'mousedown', 'pointerdown'].forEach(function (ev) {
            ov.addEventListener(ev, function (e) { e.stopPropagation(); }, { passive: true });
        });
        function act(e) {
            var b = e.target && e.target.closest && e.target.closest('[data-ap]');
            if (!b && onWords(e)) b = ov.querySelector('[data-ap="go"]');
            if (!b) return;
            var now = Date.now();
            if (now - lastAct < 400) return;
            lastAct = now;
            if (e.type === 'pointerup') window.__lpSwallowClickUntil = now + 450;
            e.preventDefault(); e.stopPropagation();
            var c = pending; hideDialog(); pending = null; away(false);
            if (!c) return;
            if (b.getAttribute('data-ap') === 'go') { try { c.resume(); } catch (_) {} }
            else quit(c);
        }
        ov.addEventListener('click', act);
        ov.addEventListener('pointerup', act);
        if (window.LpNav) mountNav();
        else document.addEventListener('lp:gamenav-ready', mountNav, { once: true });
    }
    function mountNav() {
        var fallback = ov.querySelector('[data-ap="quit"]');
        fallback.hidden = true;
        window.LpNav.mount(ov.querySelector('.lp-ap-card'), { gameHome: function () {
            var c = pending;
            hideDialog();
            pending = null;
            away(false);
            if (c) quit(c);
        } });
    }
    function quit(c) {
        if (typeof c.quit === 'function') { try { c.quit(); return; } catch (_) {} }
        if (window.LpNav && window.LpNav.goGameHome) { window.LpNav.goGameHome(); return; }
        var m = location.pathname.match(/^\/games\/[a-z0-9-]+\/?/);
        location.href = m ? m[0].replace(/\/?$/, '/') : '/';
    }
    function showDialog() {
        build();
        var s = t();
        ov.querySelector('.lp-ap-t').textContent = s[0];
        ov.querySelector('.lp-ap-s').textContent = s[1];
        ov.querySelector('[data-ap="go"]').textContent = '▶ ' + s[2];
        ov.querySelector('[data-ap="quit"]').textContent = s[3];
        ov.classList.add('on'); shownAt = Date.now(); meant = !window.PointerEvent;
        try { ov.querySelector('[data-ap="go"]').focus({ preventScroll: true }); } catch (_) {}
    }
    function hideDialog() { if (ov) ov.classList.remove('on'); }
    /* 창이 막 뜬 0.5초 안에 닿은 손길은 이 창을 보고 누른 것이 아니다 — 게임판을 누르던 손이 마침 그 자리에 뜬 '전체 홈'에 걸려
       판을 버리고 나가던 것(2026-12-25). '계속하기'는 하려던 일이니 그대로 받는다.
       이동 단추(lpGameNav)가 document 캡처에서 먼저 받으므로 window 에 건다 */
    var shownAt = 0, meant = false, px = 0, py = 0;
    window.addEventListener('pointerdown', function (e) { meant = Date.now() - shownAt > 500; px = e.clientX; py = e.clientY; }, true);
    ['pointerup', 'click'].forEach(function (k) {
        window.addEventListener(k, function (e) {
            if (meant || !ov || !e.isTrusted || (k === 'click' && !e.detail) || !ov.contains(e.target) || e.target.closest('[data-ap="go"]')) return;
            e.preventDefault(); e.stopImmediatePropagation();
        }, true);
    });
    /* anywhere — 화면 한가운데는 '계속하기' 바로 위 글자라 눌러도 아무 일이 없었다. 이동 단추 줄과 그 틈·창 바깥은 그대로 둔다 */
    function onWords(e) {
        if (!pending || !pending.anywhere || !meant || e.type !== 'pointerup' || e.button || Math.hypot(e.clientX - px, e.clientY - py) > 24) return false;
        return !!e.target.closest('.lp-ap-card') && e.clientY < ov.querySelector('[data-ap="go"]').getBoundingClientRect().bottom;
    }
    /* 2026-12-03 — 일시정지 창이 떠 있는 동안 소리를 막는다(게임 <head> 의 자리비움 가드 LpAway).
       없으면(오프로드·가드 없는 페이지) 아무 일도 안 한다. 창을 닫을 때 게임 resume() 보다 먼저 풀어야
       게임이 다시 트는 BGM 이 바로 나온다 */
    function away(on) { try { if (window.LpAway) window.LpAway[on ? 'hold' : 'release']('pause'); } catch (_) {} }

    function onHide() {
        if (pending) return;
        for (var i = 0; i < cfgs.length; i++) {
            var c = cfgs[i], active = false;
            try { active = !!c.isActive(); } catch (_) {}
            if (active) {
                try { c.pause(); } catch (_) {}
                pending = c;
                away(true);
                return;
            }
        }
    }
    function onShow() {
        if (!pending) return;
        /* 복귀 직후 한 프레임 뒤에 — 게임이 자기 정지 화면을 그린 다음 그 위에 뜨게 */
        setTimeout(function () { if (pending && document.visibilityState !== 'hidden') showDialog(); }, 60);
    }
    document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'hidden') onHide(); else onShow();
    });
    document.addEventListener('freeze', onHide);
    window.addEventListener('pagehide', onHide);
    window.addEventListener('pageshow', function () { if (document.visibilityState !== 'hidden') onShow(); });
    /* 2026-12-03 — 창은 보이는데 포커스만 잃는 경우(데스크탑에서 다른 창 클릭, 폰 알림창 내리기·통화 배너)도
       멈춘다. 오프로드가 blur 로 1인 경주를 멈추는 것과 같다. 돌아오면(focus) 같은 '계속하기' 창 */
    /* 페이지 안을 누른 직후의 blur 는 무시 — 게임이 그 클릭으로 confirm()·공유 시트·새 창을 연 것이지 자리를 뜬 게 아니다
       (다른 창 클릭·알림창 내리기는 이 페이지에 포인터 이벤트가 오지 않는다) */
    var lastPtr = 0;
    ['pointerdown', 'click'].forEach(function (t) { window.addEventListener(t, function () { lastPtr = Date.now(); }, true); });
    window.addEventListener('blur', function (e) { if (e.target === window && Date.now() - lastPtr > 300) onHide(); });
    window.addEventListener('focus', function (e) { if (e.target === window && document.visibilityState !== 'hidden') onShow(); });
    /* Esc/Enter — PC 에서 창이 떠 있을 때만 */
    window.addEventListener('keydown', function (e) {
        if (!ov || !ov.classList.contains('on')) return;
        /* 창이 떠 있는 동안 키는 게임에 넘기지 않는다 — Enter/Space 가 게임까지 가면 다시 멈추거나 조작이 된다 */
        e.stopPropagation(); e.stopImmediatePropagation();
        if (e.key === 'Enter' || e.key === ' ') {
            if (ov.contains(e.target) && e.target.closest('button')) return;
            e.preventDefault();
            ov.querySelector('[data-ap="go"]').click();
        }
    }, true);

    function add(c) {
        if (!c || typeof c.isActive !== 'function' || typeof c.pause !== 'function' || typeof c.resume !== 'function') return;
        cfgs.push(c);
    }
    var q = window.LpAutoPauseQ;
    if (q && q.length) q.forEach(add);
    window.LpAutoPauseQ = { push: add };
    /* anyActive — 등록된 게임 중 지금 플레이 중인 것이 있는가. lpChrome(공용 버튼 독)이 '플레이 중이면 접기'에 쓴다 */
    function anyActive() {
        if (pending) return false;
        for (var i = 0; i < cfgs.length; i++) { try { if (cfgs[i].isActive()) return true; } catch (_) {} }
        return false;
    }
    /* resume — 창의 '계속하기'와 같다(자리를 비워 멈춘 판이면 true). 게임이 제 일시정지 화면을 눌러 이어 갈 때 먼저 부른다:
       게임만 이어 가면 곧 이미 도는 판 위로 창이 뜨고 소리도 막힌 채 남는다(다른 창을 보다가 게임판을 눌러 돌아올 때) */
    function resume() {
        var c = pending; if (!c) return false;
        hideDialog(); pending = null; away(false);
        try { c.resume(); } catch (_) {}
        return true;
    }
    window.LpAutoPause = { mount: add, anyActive: anyActive, resume: resume, isShowing: function () { return !!(ov && ov.classList.contains('on')); } };
})();
