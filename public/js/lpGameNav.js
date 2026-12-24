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
    var listBar = document.querySelector('.lp-list-home-bar');
    var directory = listBar && listBar.classList.contains('lp-directory-toolbar');
    var listCards = '#gamesGrid a[href],[data-lp-catalog-directory] .grid a[href]';
    var storageKey = 'lp_game_list_trip';
    var returnParam = 'lpList';
    var returnTrip = null;
    var launchTrip = null;
    function lang() {
        var requested = new URLSearchParams(location.search).get('lang');
        var saved = '';
        try { saved = localStorage.getItem('luckyplz_lang') || ''; } catch (_) {}
        var pageLang = listBar ? document.documentElement.lang : '';
        var tag = (selectedLang || (!directory && pageLang) || requested || saved || pageLang || navigator.language || 'en').toLowerCase().replace(/_/g, '-');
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
    function catalogPath() {
        var pending = returnTrip && readTrip();
        if (!pending || pending.id !== returnTrip.id) return mainPath() + '#gamesGrid';
        var url = new URL(returnTrip.url, location.origin);
        url.searchParams.set(returnParam, returnTrip.id);
        return url.pathname + url.search + url.hash;
    }
    function goCatalog() { location.href = catalogPath(); }

    function listAddress(value) {
        if (typeof value !== 'string' || !value) return null;
        try {
            var url = new URL(value, location.origin);
            return url.origin === location.origin && /^\/(?:(?:ko|ja|es|pt|games)\/)?$/.test(url.pathname) ? url : null;
        } catch (_) { return null; }
    }
    function gameSlug(value) {
        try {
            var url = new URL(value, location.origin);
            var match = url.pathname.match(/^\/games\/([a-z0-9-]+)\/?$/);
            return url.origin === location.origin && match ? match[1] : null;
        } catch (_) { return null; }
    }
    function validTrip(trip) {
        return trip && typeof trip.id === 'string' && listAddress(trip.url);
    }
    function readTrip() {
        try {
            var trip = JSON.parse(sessionStorage.getItem(storageKey));
            return validTrip(trip) ? trip : null;
        } catch (_) { return null; }
    }
    function writeTrip(trip) {
        try {
            if (trip) sessionStorage.setItem(storageKey, JSON.stringify(trip));
            else sessionStorage.removeItem(storageKey);
        } catch (_) {}
    }
    function renderedCategory() {
        var grid = document.querySelector('#gamesGrid [data-cat]');
        return grid ? grid.dataset.cat : '';
    }
    function findCard(game) {
        return Array.from(document.querySelectorAll(listCards)).find(function (a) { return !a.hidden && gameSlug(a.href) === game; });
    }
    function cardPageTop(card) {
        var y = 0;
        for (var el = card; el; el = el.offsetParent) y += el.offsetTop;
        return y;
    }
    function captureListGame(target, card) {
        if (!listBar) return null;
        var game = gameSlug(target), url = listAddress(location.href);
        if (!game || !url) return null;
        var category = renderedCategory(), from = url.pathname, search = url.searchParams.get('q');
        if (category) {
            url = new URL(mainPath(), location.origin);
            url.hash = category === 'all' ? '#gamesGrid' : '#' + category;
        } else {
            url.search = '';
            url.searchParams.set('lang', lang());
        }
        if (search) url.searchParams.set('q', search);
        card = card || findCard(game);
        return {
            id: Date.now().toString(36) + Math.random().toString(36).slice(2),
            url: url.pathname + url.search + url.hash,
            category: category,
            from: from,
            game: game,
            y: window.scrollY,
            offset: card ? cardPageTop(card) - window.scrollY : null
        };
    }
    function rememberListGame(target, card) {
        var trip = !card && launchTrip && launchTrip.game === gameSlug(target)
            ? launchTrip : captureListGame(target, card);
        launchTrip = null;
        if (!trip) return;
        replaceState({ lpGameList: trip });
        writeTrip(trip);
    }
    function replaceState(patch, url) {
        try { history.replaceState(Object.assign({}, history.state, patch), '', url || location.href); } catch (_) {}
    }
    function claimTrip() {
        var game = gameSlug(location.href), saved = history.state && history.state.lpListTrip;
        if (validTrip(saved) && game === saved.game) {
            returnTrip = saved;
            writeTrip(saved);
            return;
        }
        var trip = readTrip();
        if (!trip || game !== trip.game) return;
        var previous = listAddress(document.referrer), source = listAddress(trip.url);
        if ((previous && (previous.pathname === trip.from || previous.pathname === source.pathname)) ||
            (trip.claimed && gameSlug(document.referrer) === game)) {
            trip.claimed = true;
            returnTrip = trip;
            writeTrip(trip);
            replaceState({ lpListTrip: trip });
        }
    }
    function updateDirectoryLinks() {
        if (!directory) return;
        var label = labels()[1];
        document.querySelectorAll('[data-lp-list-home]').forEach(function (a) {
            a.href = mainPath();
            (a.querySelector('[data-lp-home-label]') || a).textContent = label;
        });
        document.querySelectorAll('[data-lp-catalog-directory] .grid a[href]').forEach(function (a) {
            var url = new URL(a.href);
            url.searchParams.set('lang', lang());
            a.href = url.pathname + url.search + url.hash;
        });
    }
    function markDirectorySection() {
        var section = location.hash || '#all-games';
        document.querySelectorAll('.lp-directory-cats a').forEach(function (link) {
            if (link.hash === section) link.setAttribute('aria-current', 'location');
            else link.removeAttribute('aria-current');
        });
    }
    function restoreListTrip(event) {
        var current = new URL(location.href), token = current.searchParams.get(returnParam);
        var nav = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
        var back = event.persisted || (nav && nav.type === 'back_forward');
        var pending = readTrip(), snapshot = history.state && history.state.lpGameList;
        var trip = token && pending && token === pending.id ? pending : back ? snapshot : null;
        var source = trip && listAddress(trip.url);
        if (token) {
            current.searchParams.delete(returnParam);
            replaceState({}, current.href);
        }
        if (!source || (source.pathname !== current.pathname && trip.from !== current.pathname) || !Number.isFinite(trip.y)) return;
        if (trip.category && trip.category !== renderedCategory()) {
            current.hash = source.hash;
            replaceState({}, current.href);
            window.dispatchEvent(new Event('hashchange'));
        }
        replaceState({ lpGameList: trip });
        if (pending && pending.id === trip.id) writeTrip(null);

        // Restore after the list is laid out. Stop correcting as soon as the user interacts.
        var active = true, opts = { capture: true, passive: true, once: true };
        var interactions = ['pointerdown', 'touchstart', 'wheel', 'keydown'];
        function stop() {
            active = false;
            interactions.forEach(function (type) { window.removeEventListener(type, stop, true); });
        }
        interactions.forEach(function (type) { window.addEventListener(type, stop, opts); });
        function apply() {
            window.requestAnimationFrame(function () {
                if (!active) return;
                var card = findCard(trip.game);
                var y = trip.y, offset = trip.offset;
                if (card && Number.isFinite(offset)) {
                    // If rotation moves the saved position off-screen, bring the card into view.
                    var barHeight = listBar.offsetHeight;
                    if (offset >= window.innerHeight || offset + card.offsetHeight <= barHeight) {
                        offset = Math.max(barHeight, (window.innerHeight - card.offsetHeight) / 2);
                    }
                    y = cardPageTop(card) - offset;
                }
                window.scrollTo({ top: y, behavior: 'instant' });
            });
        }
        apply();
        if (document.fonts) document.fonts.ready.then(apply);
        window.setTimeout(apply, 140);
        window.setTimeout(stop, 320);
    }
    function plainClick(event) {
        return event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
    }
    if (listBar) {
        document.addEventListener('click', function (event) {
            if (!plainClick(event)) return;
            var link = event.target.closest && event.target.closest('a[href]');
            if (link && link.matches(listCards) && !link.target) {
                if (link.hasAttribute('data-game-id')) launchTrip = captureListGame(link.href, link);
                else rememberListGame(link.href, link);
            }
        }, true);
        window.addEventListener('pageshow', restoreListTrip);
        if (directory) {
            markDirectorySection();
            window.addEventListener('hashchange', markDirectorySection);
        }
    } else {
        claimTrip();
    }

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
        updateDirectoryLinks();
        if (window.LpChrome) window.LpChrome.refresh();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', refreshEntry);
    else refreshEntry();
    window.addEventListener('pageshow', function (event) {
        if (!listBar && event.persisted) claimTrip();
        refreshLabels();
    });
    window.addEventListener('storage', function (event) {
        if (event.key === 'luckyplz_lang') refreshLabels();
    });

    var st = document.createElement('style');
    st.textContent =
        (listBar ? 'body{overflow-x:clip}.lp-list-home-bar{position:sticky;top:env(safe-area-inset-top,0px);z-index:30;flex:0 0 auto;' +
        'display:grid;grid-template-columns:minmax(0,1fr) 44px;gap:clamp(3px,.7vw,7px);' +
        'width:100%;max-width:min(100%,820px);margin:0 auto 8px;padding:4px;background:#0e1124;border:1px solid #ffffff22;border-radius:11px}' +
        '.lp-list-home-bar.lp-directory-toolbar{grid-template-columns:fit-content(clamp(63px,17vw,108px)) minmax(0,1fr) 44px;max-width:none;margin-bottom:18px}' +
        '.lp-directory-cats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:inherit}' +
        '.lp-list-home-bar :is(.lp-list-home,.lp-section-link,.lp-list-search-button){display:flex;align-items:center;justify-content:center;min-height:44px;' +
        'padding:3px clamp(3px,.7vw,9px);border:1px solid #ffffff32;border-radius:9px;background:#14192c;color:#f8fafc;' +
        'font:750 clamp(.65rem,1.72vw,.8rem)/1.15 system-ui,sans-serif;text-align:center;text-decoration:none;overflow-wrap:anywhere;touch-action:manipulation}' +
        '.lp-list-home-bar .lp-list-home{gap:4px;word-break:keep-all}' +
        '.lp-list-home-bar .lp-list-search-button{padding:0;color:#ffe66d;cursor:pointer}' +
        '.lp-list-home-bar .lp-list-search-button[hidden]{visibility:hidden}' +
        '@media(max-width:360px){.lp-list-home-bar{gap:2px;padding-inline:3px}' +
        '.lp-list-home-bar.lp-directory-toolbar{grid-template-columns:44px minmax(0,1fr) 36px}' +
        '.lp-list-home-bar .lp-list-home-arrow{display:none}}' +
        '.lp-list-home-bar :is(a,button):hover,.lp-section-link[aria-current]{color:#ffe66d;border-color:#ffe66d}' +
        '.lp-list-home-bar :is(a,button):focus-visible{outline:2px solid #ffe66d;outline-offset:-3px}' +
        ':is(#gamesGrid,#all-games,.lp-game-search,[data-lp-catalog-directory] h2[id]){scroll-margin-top:calc(62px + env(safe-area-inset-top,0px))}' : '') +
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
        /* 놀이 중 ▦ 칸에 대화 단추가 앉는다(lpChrome.js navSpot) — 칸은 그대로 두고 ▦ 만 쉰다 */
        'html body .lp-game-entry-nav.lp-msg-slot>[data-lp-game-list]{display:inline-flex!important;visibility:hidden!important;pointer-events:none!important}' +
        'html body .lp-game-entry-nav.lp-msg-slot>[data-lp-site-home]{margin-right:0!important}' +   /* 프리즘 헥스: 음수 여백이 칸을 2px 덮는다 */
        /* 말이 긴 언어에서 그 칸이 모자라면 놀이 중에만 '← 전체 홈' 을 ← 로 줄인다(lpChrome roomFor) — 자리와 하는 일은 그대로 */
        'html body .lp-game-entry-nav.lp-msg-tight>[data-lp-site-home]{font-size:0!important;letter-spacing:0!important;gap:0!important;min-width:36px}' +
        'html body .lp-game-entry-nav.lp-msg-tight>[data-lp-site-home]::before{content:"←";font-size:16px}' +
        /* 폰의 아케이드 윗줄(제목 h1 이 바로 든 header.topbar — 버거·스페이스-Z·닷 러너·애벌레·테트로미노) — '← 전체 홈 | ▦' 와 순위·로그인 사이에서 제목이 석 줄로 꺾여 윗줄이 두꺼워지지 않게 */
        '@media(max-width:480px){header.topbar:has(>.lp-game-entry-nav):has(>h1){gap:6px;padding-inline:8px}header.topbar:has(>.lp-game-entry-nav)>h1{min-width:0;font-size:clamp(.72rem,3.4vw,1rem);line-height:1.15;word-break:keep-all;overflow-wrap:anywhere}}' +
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
    window.LpNav = { mount: mount, html: html, goGameHome: goGameHome, goMainHome: goMainHome, goCatalog: goCatalog, rememberListGame: rememberListGame, labels: labels };
    function mountSlots() {
        document.querySelectorAll('[data-lp-nav-slot]').forEach(function (el) { mount(el); });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountSlots);
    else mountSlots();
    document.dispatchEvent(new Event('lp:gamenav-ready'));
})();
