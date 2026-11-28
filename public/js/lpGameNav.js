/* lpGameNav.js — 게임 시작·일시정지·종료 화면 공통 이동 (2026-09-24)
 *
 * 일시정지와 결과 카드의 마지막 줄에 게임 홈 · 전체 홈 · 모든 게임을 표시한다.
 * LpNav.mount(card, {gameHome: fn}) 은 시작 화면으로 돌아가는 게임별 함수를 받을 수 있다.
 * 정적 카드에 data-lp-nav-slot 을 지정하면 로드 시 미리 붙인다. LpNav.html()은 동적 카드에서도 쓸 수 있다.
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
    function labels() {
        var l = lang();
        return [L[l][0], L[l][1], CATALOG[l]];
    }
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
    function catalogPath() { return mainPath() + '#gamesGrid'; }
    function goCatalog() { location.href = catalogPath(); }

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
            list.href = catalogPath();
            list.title = catalog;
            list.setAttribute('aria-label', catalog);
            list.querySelector('[data-lp-list-label]').textContent = catalog;
        });
        if (window.LpChrome) window.LpChrome.refresh();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', refreshEntry);
    else refreshEntry();
    window.addEventListener('pageshow', refreshLabels);
    window.addEventListener('storage', function (event) {
        if (event.key === 'luckyplz_lang') refreshLabels();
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
        '.lp-nav2{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));flex:0 0 auto;gap:6px;box-sizing:border-box;width:100%;max-width:390px;margin:12px auto 0}' +
        '.lp-nav2>button{min-width:0;min-height:44px;display:flex;align-items:center;justify-content:center;padding:6px 5px;' +
        'border-radius:10px;border:1px solid #ffffff42;background:#181e32;color:#f8fafc;font:750 13px/1.2 system-ui,sans-serif;letter-spacing:normal;text-transform:none;' +
        'cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent;white-space:normal;overflow-wrap:anywhere;text-align:center;pointer-events:auto}' +
        '.lp-nav2>button:hover{background:#262d45;border-color:#ffe66d;color:#ffe66d}' +
        '.lp-nav2>button:focus-visible{outline:2px solid #ffe66d;outline-offset:2px}' +
        '.lp-nav2>button:active{transform:translateY(1px)}';
    (document.head || document.documentElement).appendChild(st);

    var actions = ['game', 'main', 'catalog'];
    function html() {
        var t = labels();
        return '<div class="lp-nav2" data-lp-nav2="1" role="group">' + actions.map(function (action, i) {
            return '<button type="button" data-lp-nav="' + action + '"><span>' + t[i] + '</span></button>';
        }).join('') + '</div>';
    }
    function localizeRow(row, t) {
        actions.forEach(function (action, i) {
            var label = row.querySelector('[data-lp-nav="' + action + '"] span:last-child');
            if (label) label.textContent = t[i];
        });
    }
    function refreshLabels() {
        refreshEntry();
        var t = labels();
        document.querySelectorAll('[data-lp-nav2]').forEach(function (row) { localizeRow(row, t); });
    }
    /* 위임 처리 — innerHTML 로 다시 그려도 동작. click 과 pointerup 중 먼저 온 쪽 하나만 */
    var fns = new WeakMap();
    var lastAt = 0;
    function handle(e) {
        var b = e.target && e.target.closest && e.target.closest('[data-lp-nav]');
        if (!b || (e.type === 'pointerup' && e.button !== 0)) return;
        var now = Date.now();
        if (now - lastAt < 400) return;
        lastAt = now;
        if (e.type === 'pointerup') window.__lpSwallowClickUntil = now + 450;
        e.preventDefault(); e.stopPropagation();
        var row = b.closest('[data-lp-nav2]');
        var action = b.getAttribute('data-lp-nav');
        if (action === 'main') goMainHome();
        else if (action === 'catalog') goCatalog();
        else if (action === 'game') goGameHome(row && fns.get(row));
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
            localizeRow(row, labels());
        }
        if (opts) {
            if (typeof opts.gameHome === 'function') fns.set(row, opts.gameHome);
            else fns.delete(row);
        }
        return row;
    }
    document.addEventListener('lp:langchanged', function (event) {
        selectedLang = event.detail && event.detail.lang || '';
        refreshLabels();
    });
    window.LpNav = { mount: mount, html: html, goGameHome: goGameHome, goMainHome: goMainHome, goCatalog: goCatalog, labels: labels };
    function mountSlots() {
        document.querySelectorAll('[data-lp-nav-slot]').forEach(function (el) { mount(el); });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountSlots);
    else mountSlots();
    document.dispatchEvent(new Event('lp:gamenav-ready'));
})();
