/* lpGameNav.js — 게임 시작·일시정지·종료 화면 공통 이동 (2026-09-24)
 *
 * 운영자: "모든 게임은 정지 및 종료 때 해당 게임의 메인 페이지로 가는 버튼과
 *          luckyplz.com 메인으로 가는 버튼을 모두 제공해야 해 — 게임홈, 전체홈"
 *
 * 사용(각 게임에서 정지·결과 화면을 띄울 때):
 *   LpNav.mount(containerEl)                      // 버튼 줄을 container 끝에 붙인다(멱등)
 *   LpNav.mount(containerEl, {gameHome: fn})      // 게임 홈을 페이지 새로고침 대신 fn 으로
 *   LpNav.html()                                  // innerHTML 로 그리는 게임용 문자열(클릭은 위임 처리)
 * - 게임 홈 = 이 게임의 첫 화면(설정·시작). 기본은 /games/<id>/ 로 다시 연다(방·도전장 같은 쿼리는 뗀다)
 * - 전체 홈 = 사이트 메인. 고른 언어의 홈(/ko/ /ja/ /es/ /pt/, 그 밖은 /)
 * - 캔버스 게임의 touchstart preventDefault 가 클릭을 삼키는 함정(mobile_canvas_click_trap)을 피하려고
 *   버튼은 pointerup 에서도 동작하고, 터치 이벤트 전파를 멈춘다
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
    if (window.LpNav) return;
    var L = {
        ko: ['게임 홈', '전체 홈'], en: ['Game home', 'Main home'], ja: ['ゲームホーム', 'トップへ'],
        zh: ['游戏首页', '网站首页'], es: ['Juego', 'Inicio'], pt: ['Jogo', 'Início'],
        de: ['Spielstart', 'Startseite'], fr: ['Accueil du jeu', 'Accueil'], ru: ['Меню игры', 'Главная'],
        ar: ['بداية اللعبة', 'الرئيسية'], hi: ['गेम होम', 'मुख्य पेज'], th: ['หน้าเกม', 'หน้าหลัก'],
        id: ['Beranda game', 'Beranda'], vi: ['Trang game', 'Trang chủ'], tr: ['Oyun ana sayfası', 'Ana sayfa']
    };
    var HOME = { ko: '/ko/', ja: '/ja/', es: '/es/', pt: '/pt/' };
    var CATALOG = {
        ko:'모든 게임', en:'All games', ja:'すべてのゲーム', zh:'全部游戏', es:'Todos los juegos',
        pt:'Todos os jogos', de:'Alle Spiele', fr:'Tous les jeux', ru:'Все игры', ar:'كل الألعاب',
        hi:'सभी गेम', th:'ทุกเกม', id:'Semua game', vi:'Tất cả trò chơi', tr:'Tüm oyunlar'
    };
    L.gb = L.en;
    CATALOG.gb = CATALOG.en;
    var selectedLang = '';
    function lang() {
        var requested = new URLSearchParams(location.search).get('lang');
        var saved = '';
        try { saved = localStorage.getItem('luckyplz_lang') || ''; } catch (_) {}
        var tag = (selectedLang || requested || saved || navigator.language || 'en').toLowerCase().replace(/_/g, '-');
        var l = /^en-(gb|uk)(-|$)/.test(tag) ? 'gb' : tag.split('-')[0];
        return Object.prototype.hasOwnProperty.call(L, l) ? l : 'en';
    }
    function labels() { return L[lang()] || L.en; }
    function gamePath() {
        var m = location.pathname.match(/^\/games\/[a-z0-9-]+\/?/);
        return m ? m[0].replace(/\/?$/, '/') : '/';
    }
    function goGameHome(fn) {
        if (typeof fn === 'function') { try { fn(); return; } catch (_) {} }
        location.href = gamePath() + '?lang=' + lang();
    }
    function mainPath() {
        var l = lang();
        return HOME[l] || '/?lang=' + l;
    }
    function goMainHome() { location.href = mainPath(); }

    function refreshEntry() {
        var catalog = CATALOG[lang()] || CATALOG.en;
        document.querySelectorAll('.lp-game-entry-nav').forEach(function (nav) {
            var home = nav.querySelector('[data-lp-site-home]');
            var list = nav.querySelector('[data-lp-game-list]');
            var text = labels()[1];
            nav.setAttribute('aria-label', text + ' · ' + catalog);
            home.textContent = '← ' + text;
            home.title = text;
            home.href = mainPath();
            home.setAttribute('aria-label', text);
            list.href = mainPath() + '#gamesGrid';
            list.title = catalog;
            list.setAttribute('aria-label', catalog);
            list.querySelector('[data-lp-list-label]').textContent = catalog;
        });
        if (window.LpChrome) window.LpChrome.refresh();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', refreshEntry);
    else refreshEntry();
    window.addEventListener('pageshow', refreshEntry);
    window.addEventListener('storage', function (event) {
        if (event.key === 'luckyplz_lang') refreshEntry();
    });

    var st = document.createElement('style');
    st.textContent =
        '.lp-game-entry-nav{display:inline-flex;flex:0 0 auto;gap:4px;align-items:center;max-width:100%;white-space:nowrap}' +
        '.lp-game-entry-nav.lp-entry-fixed{position:fixed;z-index:1000;top:calc(8px + env(safe-area-inset-top,0px));left:calc(8px + env(safe-area-inset-left,0px))}' +
        '.lp-game-entry-nav.lp-entry-inset{align-self:center;margin:0 0 8px}.lp-game-entry-nav.lp-entry-card{display:flex;width:max-content;margin:0 auto 10px}' +
        '.lp-game-entry-nav>a:where([data-lp-site-home],[data-lp-game-list]){box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:5px;' +
        'min-height:36px;padding:4px 8px;border-radius:8px;border:1px solid #ffffff35;background:#12182b;color:#fff;font:700 12px/1.2 system-ui,sans-serif;text-decoration:none;touch-action:manipulation}' +
        '.lp-game-entry-nav.lp-entry-fixed>[data-lp-site-home]{position:static!important;margin:0!important}' +
        '.lp-game-entry-nav>[data-lp-game-list]{min-width:34px;font-size:15px}' +
        '.lp-game-entry-nav [data-lp-list-label]{font-size:12px}' +
        '.lp-game-entry-nav>a:hover{border-color:#ffe66d;color:#ffe66d}.lp-game-entry-nav>a:focus-visible{outline:2px solid #ffe66d;outline-offset:2px}' +
        '.lp-game-entry-nav:has(>[data-lp-site-home].lp-home-obstructed)>[data-lp-game-list],body.lp-chrome-playing .lp-game-entry-nav>[data-lp-game-list]{display:none!important}' +
        '@media(min-width:900px){body.has-top-nav .lp-game-entry-nav.lp-entry-fixed{display:none}}' +
        '@media(max-width:899px){.lp-game-entry-nav [data-lp-list-label]{display:none}.lp-game-entry-nav>a:where([data-lp-site-home],[data-lp-game-list]){min-height:34px;padding-inline:6px}.lp-game-entry-nav.lp-entry-card>a{min-width:38px;min-height:38px}}' +
        '.lp-nav2{display:flex;gap:8px;width:100%;max-width:340px;margin:12px auto 0;justify-content:center}' +
        '.lp-nav2 button{flex:1;min-width:0;display:flex;align-items:center;justify-content:center;gap:6px;padding:11px 10px;' +
        'border-radius:12px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.07);color:#fff;' +
        'font:800 14px/1.2 "Noto Sans KR",sans-serif;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent;' +
        /* 320px·긴 언어('🎮 Inicio del juego')에서 말줄임이 났다 — 두 줄까지 허용(2026-10-01 QA) */
        'white-space:normal;overflow-wrap:break-word;text-align:center;overflow:hidden;pointer-events:auto}' +
        '.lp-nav2 button:hover{background:rgba(255,255,255,.14);border-color:rgba(255,230,109,.5)}' +
        '.lp-nav2 button:active{transform:translateY(1px)}' +
        '.lp-nav2 .ic{font-size:15px;line-height:1}';
    (document.head || document.documentElement).appendChild(st);

    function html() {
        var t = labels();
        return '<div class="lp-nav2" data-lp-nav2="1">' +
            '<button type="button" data-lp-nav="game"><span class="ic">🎮</span><span>' + t[0] + '</span></button>' +
            '<button type="button" data-lp-nav="main"><span class="ic">🏠</span><span>' + t[1] + '</span></button></div>';
    }
    /* 위임 처리 — innerHTML 로 다시 그려도 동작. click 과 pointerup 중 먼저 온 쪽 하나만 */
    var fns = new WeakMap();
    var lastAt = 0;
    function handle(e) {
        var b = e.target && e.target.closest && e.target.closest('[data-lp-nav]');
        if (!b) return;
        var now = Date.now();
        if (now - lastAt < 400) return;
        lastAt = now;
        if (e.type === 'pointerup') window.__lpSwallowClickUntil = now + 450;
        e.preventDefault(); e.stopPropagation();
        var row = b.closest('[data-lp-nav2]');
        if (b.getAttribute('data-lp-nav') === 'main') goMainHome();
        else goGameHome(row && fns.get(row));
    }
    document.addEventListener('click', handle, true);
    document.addEventListener('pointerup', handle, true);
    ['touchstart', 'touchend', 'mousedown'].forEach(function (ev) {
        document.addEventListener(ev, function (e) {
            if (e.target && e.target.closest && e.target.closest('[data-lp-nav2]')) e.stopPropagation();
        }, true);
    });
    function mount(el, opts) {
        if (!el) return null;
        var row = el.querySelector(':scope > [data-lp-nav2]');
        if (!row) {
            var w = document.createElement('div');
            w.innerHTML = html();
            row = w.firstChild;
            el.appendChild(row);
        } else {
            var t = labels(), sp = row.querySelectorAll('button span:last-child');
            if (sp[0]) sp[0].textContent = t[0];
            if (sp[1]) sp[1].textContent = t[1];
        }
        if (opts && typeof opts.gameHome === 'function') fns.set(row, opts.gameHome);
        return row;
    }
    document.addEventListener('lp:langchanged', function (event) {
        selectedLang = event.detail && event.detail.lang || '';
        refreshEntry();
        var t = labels();
        document.querySelectorAll('[data-lp-nav2]').forEach(function (row) {
            var sp = row.querySelectorAll('button span:last-child');
            if (sp[0]) sp[0].textContent = t[0];
            if (sp[1]) sp[1].textContent = t[1];
        });
    });
    window.LpNav = { mount: mount, html: html, goGameHome: goGameHome, goMainHome: goMainHome, labels: labels };
})();
