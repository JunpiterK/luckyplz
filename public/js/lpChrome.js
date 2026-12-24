/* lpChrome.js — 게임 페이지 공용 떠 있는 버튼 정리 ('코너 독', 2026-09-25)
 * ─────────────────────────────────────────────────────────────────
 * 23종 모바일 감사에서 나온 문제 4가지를 게임별이 아니라 여기 한 곳에서 푼다.
 *   1. 플레이 중 ⛶ 가 캔버스 왼쪽 위 모서리를 ~40px 가렸다 (스네이크·팩맨·블록스택·벽돌 …)
 *   2. 스크롤되는 설정 화면에서 고정 ⛶ / ? / 🎮 가 내용 위에 겹쳤다
 *   3. ? 가 🔊 에 겹쳤다 — lpHelp 가 400/1200/2500/5000ms 에 재서 늦게 붙는 🔊 를 놓쳤다
 *   4. 🎮 게임 전환 버튼이 게임 화면 위에 떠 있었다
 *
 * 구조
 *   - ⛶(lpFullscreen) · 🔊(lpBgm) · ?(lpHelp) 는 붙는 즉시(MutationObserver) 좌상단 세로 독
 *     `.lp-dock` 한 곳으로 옮겨진다. 순서는 CSS order(⛶ → 🔊 → ?)라 붙는 순서·시점과 무관하고,
 *     숨은 버튼은 flex 흐름에서 빠지므로 서로 겹칠 수 없다. 타이머로 재지 않는다.
 *   - 게임이 버튼을 자기 자리로 데려가면(윷놀이 상단 바 .tb-dock) 그대로 둔다 — body 의 직계 자식만 옮긴다.
 *   - 독 위치는 게임의 '← 홈' 링크·PC 상단 내비 아래(최소 56px). 현지화로 홈 글자가 길어져도 따라간다.
 *
 * 상태
 *   - 플레이 중 → 독이 28px 반투명 손잡이 하나로 접힌다. 누르면 펼쳐지고, 2.5초 손대지 않으면 다시 접힌다.
 *     🎮 는 플레이 중 숨는다. 일시정지·결과·설정 화면에서는 평소대로 보인다.
 *   - 스크롤하는 동안 독과 🎮 는 사라졌다가 멈추면 돌아온다. 화면을 아래로 내린 상태(>32px)면 독은 접힌다.
 *   - 설정 화면이라도 펼친 독이 누를 수 있는 것(버튼·입력칸·링크·칩) 위에 앉으면 접는다(사다리 모드 버튼 등).
 *     접힌 손잡이마저 버튼 위라면 손잡이도 감춘다 — 떠 있는 버튼이 누를 것을 가리는 일이 없게.
 *   - 🎮 아래에 버튼·입력칸·캔버스가 오면 🎮 를 숨긴다(시작 버튼 등 주 버튼을 가리지 않게).
 *
 * '플레이 중' 판정 (앞에서부터)
 *   1. LpChrome.setPlaying(true|false) — 게임이 직접 지정. setPlaying(null) 이면 자동으로 돌아간다
 *   2. body 클래스: lp-chrome-play(권장, 모듈 로드 전에도 된다) · lp-playing · cr-ingame · race-active
 *   3. lpAutoPause 에 등록된 게임의 isActive() — 조작형 아케이드 11종이 이미 등록돼 있어 게임 파일 수정 불필요
 *   4. (약한 판정) 큰 캔버스를 누른 지 6초 이내 + 펼친 독이 그 캔버스와 겹칠 때만
 *
 * 게임이 쓸 수 있는 body 클래스
 *   lp-chrome-play  플레이 중으로 취급          lp-no-swfab  🎮 를 이 페이지에서 끈다(우하단 주 버튼이 있는 게임)
 * 이 모듈이 다는 body 클래스
 *   lp-chrome-playing · lp-chrome-scrolling · lp-chrome-compact
 *
 * 주의
 *   - 독 안의 터치·클릭은 전파를 멈춘다(캔버스 게임의 touchstart preventDefault 가 click 을 삼키는 함정 방지,
 *     게임의 '아무 데나 탭' 입력으로 새지 않게). 문서 capture 리스너(lpFullscreen·lpBgm)는 그대로 받는다.
 *   - z-index 9040: 자동 일시정지 창(9500)·도움말 시트(9600) 아래.
 *   - 게임별 숨김 규칙(body.cr-ingame .lp-fs-btn{display:none!important} 등)은 그대로 먹는다 —
 *     보이는 버튼이 하나도 없으면 손잡이도 뜨지 않는다.
 *
 * 👥(.lp-rooms-btn, 2026-09-30) — Rooms v2 페이지에서 lpRoomsUI 가 붙이는 방 버튼. 독의 4번째 칸(⛶ → 🔊 → ? → 👥).
 *   방 HUD 알약(.lpr-hud)은 우상단 따로 — 'lp-chrome-change'(playing) 를 듣고 점 하나로 접힌다.
 * 💬(#lpMessengerLauncher, 2026-12-25) — 메신저 단추는 독 밖에 떠 있지만 '어디에 앉으면 아무것도 안 덮는가'는 여기서 고른다
 *   (아래 '대화 단추 자리'). 게임이 자기 CSS 로 자리를 정했거나 사용자가 끌어다 놓은 단추는 건드리지 않는다.
 * API: LpChrome.setPlaying(v) · isPlaying() · expand() · collapse() · refresh() · state()
 */
(function () {
    'use strict';
    if (window.LpChrome) return;

    var isGamePage = /^\/games\//.test(location.pathname) || /^\/lobby\/?/.test(location.pathname) || /^\/r\//.test(location.pathname);
    var MEMBER_SEL = '.lp-fs-btn,.lp-bgm-btn,.lp-help-fab,.lp-rooms-btn,.lp-game-friends';   /* 👥 = Rooms v2 방 버튼(lpRoomsUI, v2 페이지만) */
    var KIDS_SEL = ':scope>.lp-fs-btn,:scope>.lp-bgm-btn,:scope>.lp-help-fab,:scope>.lp-rooms-btn,:scope>.lp-game-friends';
    var HOME_SEL = '#homeBtn,#homeLink,.floating-home,a.home';
    var PLAY_CLASSES = ['lp-chrome-play', 'lp-playing', 'cr-ingame', 'race-active'];
    var EXPAND_MS = 2500;      /* 펼친 독이 다시 접히기까지 */
    var CANVAS_PLAY_MS = 6000; /* 캔버스를 누른 뒤 '플레이 중'으로 보는 시간 */
    var SCROLL_END_MS = 380;
    var SCROLLED_AWAY_PX = 32;

    var override = null;       /* setPlaying() 값. null = 자동 */
    var dock = null, handle = null;
    var expandedUntil = 0, expandTimer = 0;
    var scrolling = false, scrollTimer = 0, scrollEl = null;
    var lastCanvasAt = 0, lastCanvasEl = null;
    var lastPlaying = false, lastCompact = false, collide = false;
    var rafPending = false;
    /* 플레이 중에는 elementsFromPoint 격자 검사(강제 레이아웃)를 1.5초에 한 번만 — 입력 지연·프레임 튐 방지 */
    var ghost = false, ghostAt = 0;

    var HANDLE_LABEL = {
        ko: ['버튼 펼치기', '버튼 접기', '게임 버튼'], en: ['Show controls', 'Hide controls', 'Game controls'],
        ja: ['ボタンを表示', 'ボタンを隠す', 'ゲームボタン'], zh: ['显示按钮', '隐藏按钮', '游戏按钮'],
        es: ['Mostrar controles', 'Ocultar controles', 'Controles'], pt: ['Mostrar controles', 'Ocultar controles', 'Controles']
    };
    function label(i) {
        var l = 'en';
        try { l = (localStorage.getItem('luckyplz_lang') || 'en').toLowerCase(); } catch (_) {}
        return (HANDLE_LABEL[l] || HANDLE_LABEL.en)[i];
    }

    function api(fn) { return function () { try { return fn.apply(null, arguments); } catch (_) {} }; }
    if (!isGamePage) {
        window.LpChrome = { setPlaying: function () {}, isPlaying: function () { return false; }, expand: function () {},
            collapse: function () {}, refresh: function () {}, state: function () { return { enabled: false }; } };
        return;
    }

    /* ---------- CSS ---------- */
    var css = document.createElement('style');
    css.id = 'lp-chrome-style';
    css.textContent =
        '.lp-dock{position:fixed;z-index:9040;left:calc(10px + env(safe-area-inset-left,0px));' +
        'top:calc(56px + env(safe-area-inset-top,0px));top:max(calc(56px + env(safe-area-inset-top,0px)),var(--lp-dock-min,0px));' +
        'display:flex;flex-direction:column;align-items:center;gap:6px;width:40px;pointer-events:none;' +
        'transition:opacity .16s ease}' +
        '.lp-dock>*{pointer-events:auto}' +
        /* 게임 CSS 의 고정 좌표(top:56/102px, 인라인 top)를 독 안에서는 무효로 — 흐름이 자리를 정한다 */
        '.lp-dock>.lp-fs-btn,.lp-dock>.lp-bgm-btn,.lp-dock>.lp-help-fab,.lp-dock>.lp-rooms-btn,.lp-dock>.lp-game-friends{position:relative!important;top:auto!important;' +
        'left:auto!important;right:auto!important;bottom:auto!important;margin:0!important;z-index:auto!important;' +
        'width:38px;height:38px;flex:0 0 auto;box-sizing:border-box;' +
        'transition:opacity .16s ease,transform .16s ease,visibility 0s linear 0s,background .15s,border-color .15s}' +
        '.lp-dock>.lp-fs-btn{order:1}.lp-dock>.lp-bgm-btn{order:2}.lp-dock>.lp-help-fab{order:3}.lp-dock>.lp-rooms-btn{order:4}.lp-dock>.lp-game-friends{order:5}' +
        /* 접힘 — 자리(레이아웃)는 남기고 안 보이게. visibility:hidden 이라 포커스·탭도 안 된다 */
        '.lp-dock.is-compact>.lp-fs-btn,.lp-dock.is-compact>.lp-bgm-btn,.lp-dock.is-compact>.lp-help-fab,.lp-dock.is-compact>.lp-rooms-btn,.lp-dock.is-compact>.lp-game-friends{' +
        'visibility:hidden;opacity:0;transform:scale(.6);pointer-events:none;' +
        'transition:opacity .16s ease,transform .16s ease,visibility 0s linear .16s}' +
        '.lp-dock-handle{display:none;position:absolute;left:6px;top:5px;z-index:1;width:28px;height:28px;padding:0;margin:0;' +
        'border-radius:50%;border:1px solid rgba(255,255,255,.35);background:rgba(10,10,26,.55);color:#fff;cursor:pointer;' +
        'align-items:center;justify-content:center;opacity:.42;backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);' +
        'touch-action:manipulation;-webkit-tap-highlight-color:transparent;transition:opacity .16s ease}' +
        /* 28px 손잡이, 누르는 범위는 44px */
        '.lp-dock-handle::before{content:"";position:absolute;inset:-8px;border-radius:50%}' +
        '.lp-dock-handle:hover,.lp-dock-handle:focus-visible,.lp-dock-handle:active{opacity:1}' +
        '.lp-dock-handle svg{width:14px;height:14px;display:block;pointer-events:none}' +
        '.lp-dock.is-compact:not(.is-empty)>.lp-dock-handle{display:flex}' +
        /* 대화 단추가 손잡이 안에 접힌 동안의 새 메시지 수 */
        '.lp-dock-handle[data-n]{opacity:1}' +
        '.lp-dock-handle[data-n]::after{content:attr(data-n);position:absolute;top:-7px;left:15px;min-width:17px;height:17px;padding:0 4px;box-sizing:border-box;' +
        'border-radius:9px;background:#95e5ff;color:#06223e;font:700 11px/17px system-ui,sans-serif;text-align:center}' +
        '.lp-dock.is-scrolling{opacity:0}' +
        '.lp-dock.is-ghost>.lp-dock-handle{visibility:hidden;pointer-events:none}' +
        '.lp-dock.is-scrolling>*{pointer-events:none!important}' +
        /* 떠 있는 '← 홈' 이 스크롤된 내용의 버튼·입력칸 위에 겹치면 잠깐 숨긴다(맨 위로 돌아오면 다시 보인다) — 2026-10-01 QA */
        '.lp-home-obstructed{opacity:0!important;visibility:hidden!important;pointer-events:none!important;transition:opacity .16s ease,visibility 0s linear .16s}' +
        '@media(prefers-reduced-motion:reduce){.lp-dock,.lp-dock>*{transition:none!important}}';
    (document.head || document.documentElement).appendChild(css);

    /* ---------- 독 ---------- */
    function ensureDock() {
        if (dock) {
            if (!dock.isConnected && document.body) document.body.appendChild(dock);
            return dock;
        }
        if (!document.body) return null;
        dock = document.createElement('div');
        dock.className = 'lp-dock';
        dock.setAttribute('role', 'toolbar');
        dock.setAttribute('aria-orientation', 'vertical');
        dock.setAttribute('aria-label', label(2));
        handle = document.createElement('button');
        handle.type = 'button';
        handle.className = 'lp-dock-handle';
        handle.setAttribute('aria-expanded', 'false');
        handle.setAttribute('aria-label', label(0));
        handle.innerHTML = '<svg viewBox="0 0 14 14" aria-hidden="true"><circle cx="7" cy="2.2" r="1.6" fill="currentColor"/>' +
            '<circle cx="7" cy="7" r="1.6" fill="currentColor"/><circle cx="7" cy="11.8" r="1.6" fill="currentColor"/></svg>';
        handle.addEventListener('click', function (e) {
            e.preventDefault();
            if (dock.classList.contains('is-compact')) expand(); else collapse();
        });
        dock.appendChild(handle);
        /* 독 안의 입력은 게임까지 내려가지 않게 (버블 단계에서 멈춤 — 버튼 자체의 click 은 이미 처리된 뒤) */
        ['touchstart', 'touchend', 'touchmove', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click'].forEach(function (ev) {
            dock.addEventListener(ev, function (e) {
                e.stopPropagation();
                if (ev === 'pointerdown' || ev === 'touchstart') bump();
            }, { passive: true });
        });
        document.body.appendChild(dock);
        return dock;
    }

    function adopt() {
        if (!ensureDock()) return;
        var els = document.querySelectorAll(MEMBER_SEL);
        for (var i = 0; i < els.length; i++) {
            var el = els[i];
            /* body 직계만 — 게임이 자기 자리로 옮긴 버튼(윷놀이 .tb-dock)은 건드리지 않는다 */
            if (el.parentNode !== document.body && el.parentNode !== document.documentElement) continue;
            el.style.top = ''; el.style.left = '';
            dock.appendChild(el);
        }
    }

    /* ---------- 판정 ---------- */
    function visible(el) {
        if (!el || !el.isConnected) return false;
        var cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden') return false;
        var r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
    }
    function playingHard() {
        if (override !== null) return !!override;
        var b = document.body.classList;
        for (var i = 0; i < PLAY_CLASSES.length; i++) if (b.contains(PLAY_CLASSES[i])) return true;
        var ap = window.LpAutoPause;
        if (ap && ap.anyActive) {
            try { if (!(ap.isShowing && ap.isShowing()) && ap.anyActive()) return true; } catch (_) {}
        }
        return false;
    }
    function rectsOverlap(a, b) {
        return Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2;
    }
    /* 캔버스를 막 누른 경우 — 펼친 독이 그 캔버스를 가릴 때만 접는다(안 겹치면 접을 이유가 없다) */
    function playingSoft() {
        if (override !== null || !lastCanvasEl || Date.now() - lastCanvasAt > CANVAS_PLAY_MS) return false;
        if (!visible(lastCanvasEl)) return false;
        return rectsOverlap(dock.getBoundingClientRect(), lastCanvasEl.getBoundingClientRect());
    }
    function scrollTopOf(el) {
        if (!el) return 0;
        if (el === document.scrollingElement || el === document.documentElement || el === document.body)
            return window.pageYOffset || (document.scrollingElement || document.documentElement).scrollTop || 0;
        return el.scrollTop || 0;
    }
    function scrolledAway() {
        if (scrollEl && scrollEl !== document.scrollingElement && scrollEl !== document.documentElement && !visible(scrollEl)) scrollEl = null;
        return scrollTopOf(scrollEl || document.scrollingElement) > SCROLLED_AWAY_PX;
    }
    function effectivelyVisible(el) {
        for (var n = el; n && n.nodeType === 1; n = n.parentElement) {
            var cs = getComputedStyle(n);
            if (+cs.opacity < 0.05 || cs.visibility === 'hidden') return false;
        }
        return true;
    }
    var INTERACTIVE = 'button,a[href],input,select,textarea,label,[role="button"],canvas';
    /* div 로 만든 칩·카드(onclick) — cursor:pointer 가 시작되는 요소만 (상속받은 자식·body 전체 pointer 는 제외) */
    function isPointerRoot(el) {
        if (getComputedStyle(el).cursor !== 'pointer') return false;
        var p = el.parentElement;
        return !p || getComputedStyle(p).cursor !== 'pointer';
    }
    /* 🎮 아래(가운데 + 네 모서리 안쪽)에 누를 수 있는 것·캔버스가 있는가 */
    function fabObstructed(fab, rect) {
        var r = fab.getBoundingClientRect();
        if (!r.width) return false;
        /* 원형이라 모서리 바깥은 빼고, 원 안쪽 4x4 격자 (rect=true 면 알약·사각 버튼 — 격자 전체) */
        var pts = [];
        for (var gx = 0; gx < 4; gx++) for (var gy = 0; gy < 4; gy++) {
            var px = r.left + 6 + gx * (r.width - 12) / 3, py = r.top + 6 + gy * (r.height - 12) / 3;
            var dx = px - (r.left + r.width / 2), dy = py - (r.top + r.height / 2);
            if (rect || dx * dx + dy * dy <= (r.width / 2) * (r.width / 2)) pts.push([px, py]);
        }
        for (var i = 0; i < pts.length; i++) {
            var x = pts[i][0], y = pts[i][1];
            if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
            var stack = document.elementsFromPoint ? document.elementsFromPoint(x, y) : [];
            for (var j = 0; j < stack.length; j++) {
                var el = stack[j];
                if (el === document.body || el === document.documentElement) break;
                if (el === fab || fab.contains(el) || el.closest('.lp-dock,.lp-sw-modal')) continue;
                if ((el.matches(INTERACTIVE) || isPointerRoot(el)) && effectivelyVisible(el)) return true;
                if (opaqueBg(el)) break;
            }
        }
        return false;
    }

    function opaqueBg(el) {
        var m = getComputedStyle(el).backgroundColor.match(/rgba?\(([^)]+)\)/);
        if (!m) return false;
        var p = m[1].split(',');
        return (p.length > 3 ? +p[3] : 1) >= 0.85;
    }
    /* 펼친 독의 버튼이 누를 수 있는 것(버튼·입력칸·링크·칩) 위에 앉는가 — 설정 화면 겹침(사다리 모드 버튼 등).
       글자·캔버스는 세지 않는다(캔버스는 '플레이 중' 판정이 맡는다). 불투명 배경 아래 깔린 것은 보이지 않으므로 제외 */
    function rectCollides(r) {
        for (var gx = 0; gx < 4; gx++) for (var gy = 0; gy < 4; gy++) {
            var x = r.left + 4 + gx * (r.width - 8) / 3, y = r.top + 4 + gy * (r.height - 8) / 3;
            if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
            var stack = document.elementsFromPoint ? document.elementsFromPoint(x, y) : [];
            for (var j = 0; j < stack.length; j++) {
                var el = stack[j];
                if (el === document.body || el === document.documentElement) break;
                if (dock.contains(el) || el.closest('.lp-sw-fab,.lp-help-ov,.lp-sw-modal,.lp-ap-ov')) continue;
                if (el.tagName !== 'CANVAS' && (el.matches(INTERACTIVE) || isPointerRoot(el)) && effectivelyVisible(el)) return true;
                if (opaqueBg(el)) break;
            }
        }
        return false;
    }
    function dockCollides() {
        var kids = dock.querySelectorAll(KIDS_SEL);
        for (var i = 0; i < kids.length; i++) {
            if (getComputedStyle(kids[i]).display === 'none') continue;
            /* 접힘 상태의 scale(.6) 이 섞이지 않게 변형 전 자리로 잰다(안 그러면 접힘↔펼침이 깜박인다) */
            var d = dock.getBoundingClientRect(), k = kids[i];
            var r = { left: d.left + k.offsetLeft, top: d.top + k.offsetTop, width: k.offsetWidth, height: k.offsetHeight };
            r.right = r.left + r.width; r.bottom = r.top + r.height;
            if (r.width && (rectCollides(r) || textCollides(r))) return true;
        }
        return false;
    }
    /* 2026-10-02: 펼친 버튼이 '글자'를 가리는가 — 퀴즈 '참가하기'·프리즘 헥스 '인원' 라벨이 ⛶·? 아래 깔렸다.
       요소 박스가 아니라 글자 자체의 사각형(Range)으로 잰다 — 넓은 블록의 빈 자리 때문에 괜히 접히지 않게.
       접힌 손잡이(handleCollides)에는 쓰지 않는다: 글자 때문에 손잡이까지 사라지면 ⛶·? 에 갈 길이 없다 */
    function textCollides(r) {
        if (!document.createRange) return false;
        var seen = [], rng = document.createRange();
        for (var gx = 0; gx < 3; gx++) for (var gy = 0; gy < 3; gy++) {
            var x = r.left + 3 + gx * (r.width - 6) / 2, y = r.top + 3 + gy * (r.height - 6) / 2;
            if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
            var stack = document.elementsFromPoint ? document.elementsFromPoint(x, y) : [];
            for (var j = 0; j < stack.length; j++) {
                var el = stack[j];
                if (el === document.body || el === document.documentElement) break;
                if (dock.contains(el) || el.closest('.lp-sw-fab,.lp-help-ov,.lp-sw-modal,.lp-ap-ov')) continue;
                if (seen.indexOf(el) === -1) {
                    seen.push(el);
                    for (var c = el.firstChild; c; c = c.nextSibling) {
                        if (c.nodeType !== 3 || !/\S/.test(c.nodeValue)) continue;
                        rng.selectNodeContents(c);
                        var rs = rng.getClientRects();
                        for (var q = 0; q < rs.length; q++) {
                            var t = rs[q];
                            if (t.width > 1 && t.right > r.left + 2 && t.left < r.right - 2 && t.bottom > r.top + 2 && t.top < r.bottom - 2 && effectivelyVisible(el)) return true;
                        }
                    }
                }
                if (opaqueBg(el)) break;
            }
        }
        return false;
    }
    /* 접힌 손잡이(독 왼쪽 위 6,5 에서 28px)마저 버튼 위라면(스크롤로 내용이 밀려 올라온 경우) 손잡이도 감춘다.
       맨 위로 올리거나 스크롤을 멈춘 자리가 바뀌면 다시 판단한다 */
    function handleCollides() {
        var d = dock.getBoundingClientRect();
        return rectCollides({ left: d.left + 6, top: d.top + 5, right: d.left + 34, bottom: d.top + 33, width: 28, height: 28 });
    }

    /* ---------- 배치·상태 ---------- */
    function placeTop() {
        var min = 0;
        var homes = document.querySelectorAll(HOME_SEL);
        for (var i = 0; i < homes.length; i++) {
            var h = homes[i];
            if (dock.contains(h) || !visible(h)) continue;
            var r = h.getBoundingClientRect();
            if (r.left < 140 && r.top < 100 && r.bottom < 170) min = Math.max(min, r.bottom + 8);
        }
        var nav = document.getElementById('pcTopNav');
        if (nav && visible(nav)) min = Math.max(min, nav.getBoundingClientRect().bottom + 8);
        var v = Math.round(min) + 'px';
        if (dock.style.getPropertyValue('--lp-dock-min') !== v) dock.style.setProperty('--lp-dock-min', v);
    }

    function evaluate() {
        rafPending = false;
        if (!document.body || !ensureDock()) return;
        adopt();
        var heavy = heavyDirty || Date.now() - heavyAt > 2000;
        if (heavy) { heavyDirty = false; heavyAt = Date.now(); placeTop(); }

        var kids = dock.querySelectorAll(KIDS_SEL), any = false;
        for (var i = 0; i < kids.length; i++) if (getComputedStyle(kids[i]).display !== 'none') { any = true; break; }
        dock.classList.toggle('is-empty', !any);

        var hard = playingHard();
        if (!scrolling && heavy) collide = !hard && dockCollides();
        else if (hard) collide = false;
        var compactWanted = hard || scrolledAway() || playingSoft() || collide;
        var userOpen = Date.now() < expandedUntil;
        var compact = compactWanted && !userOpen;
        if (!compactWanted) expandedUntil = 0;

        dock.classList.toggle('is-compact', compact);
        if (!compact || scrolling) { ghost = false; ghostAt = 0; }
        else if ((heavy && !hard) || Date.now() - ghostAt > 1500) { ghost = handleCollides(); ghostAt = Date.now(); }
        dock.classList.toggle('is-ghost', ghost);
        dock.classList.toggle('is-scrolling', scrolling);
        handle.setAttribute('aria-expanded', compact ? 'false' : 'true');
        handle.setAttribute('aria-label', label(compact ? 0 : 1));

        var bc = document.body.classList;
        bc.toggle('lp-chrome-playing', hard);
        bc.toggle('lp-chrome-compact', compact);
        bc.toggle('lp-chrome-scrolling', scrolling);
        if (hard !== lastPlaying || compact !== lastCompact) {
            lastPlaying = hard; lastCompact = compact;
            try { window.dispatchEvent(new CustomEvent('lp-chrome-change', { detail: { playing: hard, compact: compact } })); } catch (_) {}
        }

        /* 🎮 — 플레이 중·스크롤 중에는 CSS 가 숨긴다. 그 밖에서는 아래에 누를 것이 있으면 숨긴다 */
        var fab = document.getElementById('lpSwFab');
        if (heavy && fab && !hard && !scrolling && getComputedStyle(fab).display !== 'none') {
            fab.classList.toggle('lp-obstructed', fabObstructed(fab));
        }
        /* 떠 있는 '← 홈'(position:fixed) — 스크롤해 내려간 상태에서 아래에 누를 것이 겹치면 숨긴다 */
        if (heavy && !scrolling) {
            var away = scrolledAway(), homes = document.querySelectorAll(HOME_SEL);
            for (var h = 0; h < homes.length; h++) {
                var hm = homes[h];
                if (dock && dock.contains(hm)) continue;
                var on = false;
                if (away && getComputedStyle(hm).position === 'fixed') {
                    hm.classList.remove('lp-home-obstructed');
                    on = visible(hm) && fabObstructed(hm, true);
                }
                hm.classList.toggle('lp-home-obstructed', on);
            }
        }
        try { placeMsg(hard, heavy); } catch (_) {}
    }
    /* ---------- 💬 대화 단추 자리 (2026-12-25) ----------
     * 기본 자리(오른쪽 가운데 46px)는 폰에서 거의 모든 게임의 판이나 누를 것 위였다. 게임마다 고치지 않고 여기서 빈 자리를 고른다.
     *   판이 열린 동안 · 좁은 화면   '← 전체 홈' 옆 ▦ 자리(놀이 중에는 ▦ 가 쉰다) → 윗줄 빈 틈 → 기본 자리 → 판 옆 여백 → ⋮ 손잡이 안
     *   판이 열린 동안 · 눕힌 폰     기본 자리 → ▦ 자리 → 윗줄 빈 틈 → 판 옆 여백 → ⋮ 손잡이 안
     *   판이 열린 동안 · PC          기본 자리 → 판 옆 여백(가장 가까운 높이) → ▦ 자리 → 윗줄 빈 틈 → ⋮ 손잡이 안
     *   첫 화면·설정·대기실          기본 자리가 누를 것 위일 때만 오른쪽 가장자리에서 가장 가까운 빈 높이로. 화면을 굴리는 것으로는 옮기지 않는다
     * 앞에서부터 '아무것도 안 덮는' 첫 자리를 쓴다. 고른 자리는 막히거나 화면이 바뀔 때까지 지키고, 결과·일시정지·확인 창이
     * 떠도 첫 화면으로 돌아가기 전까지는 그대로다 — 놀이 중에 단추가 돌아다니지 않게.
     * 공용 설정 화면을 쓰는 게임(html.st-kit)은 자기 규칙이 있어 제외한다. */
    var BOARD_CLASSES = ['ingame', 'qsolo-in', 'qlive-in'];   /* 큰 캔버스 없이 판을 그리는 게임(요트·퀴즈)이 판을 열 때 다는 body 클래스 */
    var MSG_SIZES = [36, 34, 32];
    var MSG_SETTLE_MS = 1400;                       /* 화면이 바뀐 직후 배치가 자리 잡는 동안은 다시 고를 수 있다 */
    var msgOn = false, msgMode = '', msgHard = false, msgOpen = false, msgW = 0, msgH = 0, msgLang = '', msgUntil = 0, msgBackAt = 0, msgAt = 0, msgCut = 0;
    var msgSpot = null, msgHome = null, msgDetour = false, msgNav = null, msgRow = null, msgCv = null;
    var msgRolls = [], msgSeen = [];                /* 사용자가 굴린 영역들 {el, h 그때의 전체 높이, t 굴린 때} · 굴리기를 멈춘 때 보이던 것 */
    var rollAt = 0, msgPushAt = 0;                  /* 손가락·휠·키로 굴린 때 · 단추가 창에 밀려 비킨 때 */

    function shownNow(el) {
        return el.checkVisibility ? el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) : effectivelyVisible(el);
    }
    function overlaps(r, z) { return r.left < z.right && r.right > z.left && r.top < z.bottom && r.bottom > z.top; }
    function box(x, y, size) { return { left: x, top: y, right: x + size, bottom: y + size }; }
    function isLauncher(el) { return el.id === 'lpMessengerLauncher' || !!(el.closest && el.closest('#lpMessengerLauncher')); }
    /* 거의 화면 전체를 덮는 것 — '아무 데나 누르기' 층이라 그 한구석을 덮는 것은 문제가 아니다 */
    function huge(r) { return r.width * r.height > innerWidth * innerHeight * 0.6; }
    function fillAlpha(cs) {
        var m = cs.backgroundColor.match(/rgba?\(([^)]+)\)/), p = m ? m[1].split(',') : [];
        return cs.backgroundImage !== 'none' ? 1 : p.length > 3 ? +p[3] : p.length ? 1 : 0;
    }
    function painted(cs) { return fillAlpha(cs) > 0.06 || (parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== 'none'); }
    /* 글자 모양으로만 칠한 배경(그라데이션 제목)은 상자가 아니라 글자다 */
    function textFill(cs) { return (cs.webkitBackgroundClip || cs.backgroundClip) === 'text'; }
    /* 화면 전체 효과 층(색종이 등) */
    function effectLayer(r, cs) { return cs.pointerEvents === 'none' && r.width >= innerWidth * 0.98 && r.height >= innerHeight * 0.98; }
    /* 놀이 중에 피할 것들의 사각형. elementsFromPoint 는 pointer-events:none 인 판·글자를 못 보므로(벽돌깨기 판) 직접 훑는다.
       row = 윗줄의 기준 단추: 그 줄을 담은 상자와 줄 뒤에 깔린 배경 캔버스는 세지 않는다 */
    function solids(z, row) {
        var out = [], W = innerWidth, rng = document.createRange(), all = document.body.getElementsByTagName('*');
        for (var i = 0; i < all.length; i++) {
            var el = all[i], r = el.getBoundingClientRect();
            if (r.width < 2 || r.height < 2 || !overlaps(r, z) || el.ownerSVGElement || isLauncher(el) || !shownNow(el)) continue;
            var cs = getComputedStyle(el);
            if (el.tagName === 'CANVAS') {
                if (!effectLayer(r, cs) && !(row && huge(r))) out.push(r);
                continue;
            }
            if (/^(IMG|VIDEO|svg)$/.test(el.tagName) || el.matches(INTERACTIVE) || isPointerRoot(el)) { if (!huge(r)) { out.push(r); continue; } }
            else if (r.width < W * 0.6 && !(row && el.contains(row)) && !textFill(cs) && painted(cs)) { out.push(r); continue; }
            for (var c = el.firstChild; c; c = c.nextSibling) {
                if (c.nodeType !== 3 || !/\S/.test(c.nodeValue)) continue;
                rng.selectNodeContents(c);
                for (var q = 0, rs = rng.getClientRects(); q < rs.length; q++) if (rs[q].width > 1 && overlaps(rs[q], z)) out.push(rs[q]);
            }
        }
        return out;
    }
    /* 그 점 맨 위에 보이는 것 — 2 누를 것·드러난 판, 1 글자·그림, 0 빈 곳 */
    function under(x, y, skip) {
        var stack = document.elementsFromPoint ? document.elementsFromPoint(x, y) : [], veiled = false, lv = 0;
        for (var i = 0; i < stack.length; i++) {
            var el = stack[i];
            if (el === document.body || el === document.documentElement) break;
            if (isLauncher(el)) continue;
            var r = el.getBoundingClientRect(), cs = getComputedStyle(el);
            if (el.tagName === 'CANVAS') { if (!veiled && !huge(r) && !(skip && skip(el))) return 2; }
            else if (!huge(r) && (el.matches(INTERACTIVE) || isPointerRoot(el)) && effectivelyVisible(el) && !(skip && skip(el))) return 2;
            else if (!lv && (/^(IMG|VIDEO|svg)$/.test(el.tagName) || textAt(el, x, y))) lv = 1;
            if (opaqueBg(el)) break;
            if (!veiled && fillAlpha(cs) >= (huge(r) ? 0.25 : 0.5)) veiled = true;
        }
        return lv;
    }
    function textAt(el, x, y) {
        var rng = document.createRange();
        for (var c = el.firstChild; c; c = c.nextSibling) {
            if (c.nodeType !== 3 || !/\S/.test(c.nodeValue)) continue;
            rng.selectNodeContents(c);
            for (var q = 0, rs = rng.getClientRects(); q < rs.length; q++) if (x >= rs[q].left - 2 && x <= rs[q].right + 2 && y >= rs[q].top && y <= rs[q].bottom) return true;
        }
        return false;
    }
    function covers(z, level, skip) {
        for (var i = 0; i < 4; i++) for (var j = 0; j < 4; j++) {
            var x = z.left + 2 + i * (z.right - z.left - 4) / 3, y = z.top + 2 + j * (z.bottom - z.top - 4) / 3;
            if (x >= 0 && y >= 0 && x < innerWidth && y < innerHeight && under(x, y, skip) >= level) return true;
        }
        return false;
    }
    function boardUnder(z) {
        for (var cv = document.getElementsByTagName('canvas'), i = 0; i < cv.length; i++) {
            var r = cv[i].getBoundingClientRect();
            if (overlaps(r, z) && shownNow(cv[i]) && !effectLayer(r, getComputedStyle(cv[i]))) return true;
        }
        return false;
    }
    /* 등록하지 않은 게임(루도 등) — 화면 폭을 채우는 캔버스가 창에 가리지 않고 드러나 있으면 판이 열린 것으로 본다.
       첫 화면의 장식 그림(프리즘 헥스의 보석 띠)은 짧은 변이 화면의 60% 에 못 미쳐 걸러진다 */
    function canvasOpen() {
        var cv = document.getElementsByTagName('canvas'), best = null, area = 0, side = Math.min(innerWidth, innerHeight) * 0.6;
        for (var i = 0; i < cv.length; i++) {
            var r = cv[i].getBoundingClientRect(), a = r.width * r.height;
            if (a > area && Math.min(r.width, r.height) >= side && r.bottom > 0 && r.top < innerHeight && getComputedStyle(cv[i]).pointerEvents !== 'none' && shownNow(cv[i])) { area = a; best = { el: cv[i], r: r }; }
        }
        if (!best) return false;
        for (var n = 0, k = 0; k < 5; k++) {
            var px = best.r.left + best.r.width * [0.5, 0.25, 0.75, 0.25, 0.75][k], py = best.r.top + best.r.height * [0.5, 0.25, 0.25, 0.75, 0.75][k];
            if (document.elementFromPoint(px, py) === best.el && ++n > 2) return true;
        }
        return false;
    }
    function onTop(cv) { var r = cv.getBoundingClientRect(); return r.width > 0 && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === cv; }
    /* 지금 맨 앞에 보이는 가장 큰 캔버스 = 놀고 있는 판 */
    function boardCanvas() {
        for (var cv = document.getElementsByTagName('canvas'), best = null, area = 0, i = 0; i < cv.length; i++) {
            var a = cv[i].clientWidth * cv[i].clientHeight;
            if (a > area && onTop(cv[i])) { area = a; best = cv[i]; }
        }
        return best;
    }
    /* 첫 화면으로 돌아왔는가 — '← 전체 홈' 줄이 창에 가리지 않고 다시 드러났을 때. 이동 줄([data-lp-nav2])이 있는 결과·일시정지 창은 아직 그 판이다 */
    function entryBack() {
        var ap = window.LpAutoPause;
        if (ap && ap.isShowing && ap.isShowing()) return false;
        var rows = document.querySelectorAll('[data-lp-nav2]'), homes = document.querySelectorAll('.lp-game-entry-nav>[data-lp-site-home]');
        for (var i = 0; i < rows.length; i++) if (shownNow(rows[i]) && rows[i].getBoundingClientRect().width) return false;
        /* 놀던 판이 아직 맨 앞에 보이면 끝난 뒤의 마무리 연출이다(테트로미노) — 결과 창은 아직 안 떴다 */
        if (msgCv && onTop(msgCv)) return false;
        for (i = 0; i < homes.length; i++) {
            var r = homes[i].getBoundingClientRect(), hit = r.width ? document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) : null;
            if (hit && homes[i].contains(hit)) return true;
        }
        return false;
    }

    /* 윗줄에서 잘린 것의 수 — 화면 밖으로 밀린 단추, 말줄임이 되거나 옆 단추 밑으로 들어간 제목 */
    function cutOff(nav) {
        var all = nav.parentElement.getElementsByTagName('*'), q = nav.getBoundingClientRect(), n = 0;
        for (var i = 0; i < all.length; i++) {
            var el = all[i], r = el.getBoundingClientRect();
            if (!r.width || r.bottom < q.top || r.top > q.bottom || !shownNow(el)) continue;
            if (r.right > innerWidth + 1 || (el.scrollWidth > el.clientWidth + 1 && (el.tagName === 'H1' || getComputedStyle(el).overflowX !== 'visible'))) n++;
        }
        return n;
    }
    /* ▦ 자리 — 놀이 중에는 목록 단추가 쉬므로 그 칸을 그대로 두고 대화 단추를 앉힌다 */
    function navSpot(recheck) {
        var navs = document.querySelectorAll('.lp-game-entry-nav:not(.lp-entry-card)');
        for (var i = 0; i < navs.length; i++) {
            var nav = navs[i], home = nav.querySelector('[data-lp-site-home]'), list = nav.querySelector('[data-lp-game-list]');
            if (!home || !list || !visible(home)) continue;
            if (recheck !== true && !roomFor(nav)) { nav.classList.remove('lp-msg-slot', 'lp-msg-tight'); continue; }
            var r = list.getBoundingClientRect(), size = Math.max(32, Math.min(36, Math.round(r.height)));
            if (r.width >= 30 && r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom < innerHeight && (recheck === true || !solids(r, nav).length)) {
                if (msgNav !== nav) dropNav();
                msgNav = nav;
                return { kind: 'nav', x: Math.round(r.width > size + 8 ? r.left : r.left + (r.width - size) / 2), y: Math.round(r.top + (r.height - size) / 2), size: size };
            }
            nav.classList.remove('lp-msg-slot', 'lp-msg-tight');
        }
        return null;
    }
    /* 칸을 남기느라 윗줄이 두꺼워지거나(긴 제목이 줄바꿈 → 판이 밀린다) 끝이 잘리면(요트 영어판) '← 전체 홈' 을 ← 로 줄여 본다.
       그래도 전보다 나빠지면 이 자리는 쓰지 않는다 */
    function roomFor(nav) {
        nav.classList.remove('lp-msg-slot', 'lp-msg-tight');
        var bar = nav.parentElement, had = bar.offsetHeight, cut = cutOff(nav);
        function flaw() { return (bar.offsetHeight > had + 1 ? 99 : 0) + cutOff(nav); }
        nav.classList.add('lp-msg-slot');
        var full = flaw(), tight = full;
        if (full) {
            nav.classList.add('lp-msg-tight');
            tight = flaw();
            if (tight >= full) nav.classList.remove('lp-msg-tight');
        }
        msgCut = Math.min(full, tight);
        return msgCut <= cut;
    }
    function dropNav() { if (msgNav) { msgNav.classList.remove('lp-msg-slot', 'lp-msg-tight'); msgNav = null; } }
    /* 윗줄 빈 틈 — 뒤로 가기 단추와 같은 줄에서 그 오른쪽의 첫 빈칸 */
    function rowSpot() {
        var backs = document.querySelectorAll('.lp-game-entry-nav>[data-lp-site-home],' + HOME_SEL + ',header>.back'), a = null, ar;
        for (var i = 0; i < backs.length && !a; i++) {
            ar = backs[i].getBoundingClientRect();
            if (visible(backs[i]) && ar.top < 64 && ar.left < innerWidth / 2) a = backs[i];
        }
        if (!a) return null;
        var mid = (ar.top + ar.bottom) / 2, z = { left: ar.right, right: innerWidth, top: mid - 19, bottom: mid + 19 };
        var s = solids(z, a).sort(function (p, q) { return p.left - q.left; });
        for (i = 0; i < MSG_SIZES.length; i++) {
            var size = MSG_SIZES[i], x = ar.right + 3;
            for (var j = 0; j < s.length && s[j].left - 2 < x + size; j++) x = Math.max(x, s[j].right + 2);
            if (x + size > innerWidth - 4) continue;
            msgRow = { el: a, right: ar.right, top: ar.top };
            return { kind: 'row', x: Math.round(x), y: Math.round(Math.max(3, mid - size / 2)), size: size };
        }
        return null;
    }
    /* 오른쪽 가장자리 여백 — 같은 높이에서 가까운 순, 조금 작아져도 된다 */
    function edgeSpot(base) {
        var W = innerWidth, H = innerHeight, mid = base.y + base.size / 2, best = null;
        var s = solids({ left: W - 60, right: W, top: 0, bottom: H });
        [base.size, 40].concat(MSG_SIZES).forEach(function (size) {
            var x = size === base.size ? base.x : W - size - (W < 700 ? 2 : 4);
            for (var d = 0; d < H; d += 4) for (var k = -1; k < 2; k += 2) {
                var y = mid - size / 2 + d * k, cost = d + (base.size - size) * 4, z = box(x - 1, y - 2, size + 2);
                if (y < 4 || y + size > H - 4 || (best && cost >= best.cost) || s.some(function (r) { return overlaps(r, z); })) continue;
                best = { cost: cost, spot: { kind: 'edge', x: Math.round(x), y: Math.round(y), size: size } };
            }
        });
        return best && best.spot;
    }
    /* 결과·일시정지 창에 가리지 않고 판이 그대로 보이는 동안인가 */
    function boardSeen() { return msgHard || !!(msgCv && onTop(msgCv)); }
    /* 접기는 놀고 있는데 정말 빈 자리가 없을 때만 — 창이 떠 있는 동안에는 가장자리로 비킨다(slideSpot) */
    function foldSpot() {
        return !boardSeen() || dock.classList.contains('is-empty') || !dock.classList.contains('is-compact') || ghost ? null : { kind: 'fold' };
    }
    function baseSpot(base) { return solids(box(base.x, base.y, base.size)).length ? null : { kind: 'base' }; }
    /* null = 기본 자리 그대로 · undefined = 빈 자리가 없다 */
    function boardSpot(base) {
        /* 폰은 윗줄이 먼저다 — 판 옆이 지금 비어 있어도 다음 장면(퀴즈의 보기 단추)이 그 자리에 올 수 있다.
           눕힌 폰은 기본 자리가 막혔을 때 옆 여백보다 윗줄이 먼저다 — 옆은 화면을 쥔 엄지가 닿는 곳이다 */
        var sp, order = innerWidth < 700 ? [navSpot, rowSpot, baseSpot, edgeSpot, foldSpot]
            : innerHeight < 521 ? [baseSpot, navSpot, rowSpot, edgeSpot, foldSpot] : [baseSpot, edgeSpot, navSpot, rowSpot, foldSpot];
        for (var i = 0; i < order.length; i++) {
            sp = order[i](base) || undefined;
            if (sp && (!sp.size || !covers(box(sp.x, sp.y, sp.size), 2))) break;
            sp = undefined;
        }
        if (!sp || sp.kind !== 'nav') dropNav();
        return sp && sp.kind === 'base' ? null : sp;
    }
    /* 고른 자리가 아직 비어 있는가 (가벼운 검사 — 손이 바쁜 게임은 2초에 한 번, 차례를 두는 게임은 0.45초마다) */
    function boardOk(base) {
        var k = msgSpot ? msgSpot.kind : 'edge', at = msgSpot || base, z;
        if (k === 'fold') return !!foldSpot() || (boardSeen() && !dock.classList.contains('is-compact'));
        /* 늦게 붙은 단추(요트의 👥)로 윗줄이 새로 넘치면 처음부터 다시 고른다 */
        if (k === 'nav') { at = navSpot(true); if (!at || cutOff(msgNav) > msgCut) return false; msgSpot = at; }
        if (k === 'row') { var r = msgRow.el.getBoundingClientRect(); if (!visible(msgRow.el) || Math.abs(r.right - msgRow.right) > 1 || Math.abs(r.top - msgRow.top) > 1) return false; }
        z = box(at.x, at.y, at.size);
        return !covers(z, k === 'row' && boardSeen() ? 1 : 2) && !(k === 'edge' && boardUnder(z));
    }
    /* 첫 화면·설정·결과 — 오른쪽 가장자리를 위아래로 훑어 누를 것이 없는 가장 가까운 높이(글자도 되도록 피하고, 그러느라 조금 작아져도 된다).
       null = 기본 자리 그대로 · undefined = 빈 높이가 없다 */
    function slideSpot(base) {
        var step = 6, H = innerHeight, best = null;
        [base.size, 40, 36].forEach(function (size) {
            var x = base.x + base.size - size, from = base.y + (base.size - size) / 2, small = (base.size - size) * 3, rows = [];
            function level(i) {
                if (rows[i] === undefined) for (var k = rows[i] = 0; k < 4 && rows[i] < 2; k++) rows[i] = Math.max(rows[i], under(x - 1 + k * (size + 2) / 3, 4 + i * step));
                return rows[i];
            }
            function cost(y) {
                for (var c = 0, i = Math.max(0, Math.floor((y - 6) / step)), e = Math.min(Math.floor((H - 8) / step), Math.ceil((y + size - 2) / step)); i <= e; i++) {
                    if (level(i) === 2) return Infinity;
                    c += level(i) * 20;
                }
                return c;
            }
            for (var d = 0; d < H; d += step) for (var k = -1; k < 2; k += 2) {
                var y = from + d * k;
                if ((best && d + small >= best.cost) || y < 4 || y + size > H - 4) continue;
                var c = d + small + cost(y);
                if (c < (best ? best.cost : Infinity)) best = { cost: c, x: x, y: y, size: size };
            }
        });
        return !best ? undefined : best.size === base.size && best.y === base.y ? null : { kind: 'edge', x: Math.round(best.x), y: Math.round(best.y), size: best.size };
    }

    /* 사용자가 굴린 영역에 실려 온 것인가 — 다시 굴리면 빠지므로 단추는 제자리를 지킨다(게임 목록을 굴릴 때마다 단추가 뛰었다).
       그 위에 뜬 창이나 화면에 붙박인 줄의 단추는 굴려도 안 빠지니 해당하지 않는다 */
    function rolledIn(el) {
        return msgRolls.some(function (k) {
            for (var n = el; n && n !== k.el; n = n.parentElement) if (/fixed|sticky/.test(getComputedStyle(n).position)) return false;
            return !!n;
        });
    }
    /* 굴리기를 멈춘 때 화면에 보이던 것 셋 — 모두 사라지면 다음 단계로 넘어간 것이다(퀴즈의 '혼자 풀기') */
    function lookAround() {
        msgSeen = !msgRolls.length ? [] : [0.3, 0.5, 0.7].map(function (f) { return document.elementFromPoint(innerWidth * 0.4, innerHeight * f); }).filter(function (e) {
            return e && !isLauncher(e) && !huge(e.getBoundingClientRect()) && !msgRolls.some(function (k) { return e.contains(k.el); });
        });
    }
    function blocked(sp, base) { sp = sp || base; return covers(box(sp.x, sp.y, sp.size), 2, msgRolls.length ? rolledIn : null); }
    function placeMsg(hard, heavy) {
        var M = window.LpMessengerPanel && window.LpMessengerPanel.spot, now = Date.now(), b = document.body.classList;
        var sheet = b.contains('lp-help-open') && document.querySelector('.lp-help-sheet');
        if (!M || document.documentElement.classList.contains('st-kit') || (scrolling && !hard)) return;
        if (hard !== msgHard) { msgHard = hard; heavy = true; }
        var folded = !!msgSpot && msgSpot.kind === 'fold';
        if (msgOn && now > msgUntil && !folded && !sheet) {
            if (!heavy && (hard || msgMode === 'menu')) return;
            /* 손이 바쁜 동안에는 신호(몸통 클래스·알림)가 잦아도 2초에 한 번만 잰다 */
            if (hard && msgMode === 'board' && now - msgAt < 1900 && innerWidth === msgW) return;
        }
        msgAt = now;
        var base = M.base();
        if (base === undefined) return;                /* 메신저가 열려 있거나 끄는 중 */
        if (!base) { msgOn = false; msgMode = ''; msgSpot = null; dropNav(); M.set(null); return; }

        if (heavy) {
            msgOpen = hard || canvasOpen();
            for (var i = 0; !msgOpen && i < BOARD_CLASSES.length; i++) msgOpen = b.contains(BOARD_CLASSES[i]);
            if (msgOpen) msgCv = boardCanvas() || msgCv;
        }
        /* 0.6초 넘게 첫 화면이어야 돌아온 것으로 친다 — 마지막 연출과 결과 창 사이의 틈에 단추가 튀지 않게 */
        if (msgMode !== 'board' || msgOpen || !entryBack()) msgBackAt = 0; else if (!msgBackAt) msgBackAt = now;
        var mode = msgOpen || (msgMode === 'board' && !(msgBackAt && now - msgBackAt > 600)) ? 'board' : 'menu';
        var W = innerWidth, H = innerHeight, lang = '';
        try { lang = localStorage.getItem('luckyplz_lang') || ''; } catch (_) {}
        /* 주소창이 접히며 높이만 조금 바뀐 것은 새 화면이 아니다 */
        var fresh = !msgOn || mode !== msgMode || W !== msgW || Math.abs(H - msgH) > 120 || lang !== msgLang;
        if (fresh) { msgOn = true; msgMode = mode; msgW = W; msgH = H; msgLang = lang; msgUntil = now + MSG_SETTLE_MS; msgRolls = []; msgSeen = []; }
        /* 보이던 것이 모두 사라졌거나, 굴린 영역이 없어졌거나, 더는 굴러가지 않거나, 길이가 크게 달라졌으면 다른 화면이다 */
        if (msgSeen.length && !msgSeen.some(visible)) { msgRolls = []; msgSeen = []; }
        msgRolls = msgRolls.filter(function (k) { return visible(k.el) && k.el.scrollHeight - k.el.clientHeight > 40 && Math.abs(k.el.scrollHeight - k.h) < H / 3; });
        /* 도움말이 떠 있는 동안은 다시 고르지 않는다 — 아래에서 잠깐 비키기만 하고, 닫으면 제자리다 */
        if (fresh || (!sheet && (heavy || now < msgUntil || mode === 'board'))) {
            if (mode === 'menu') {
                dropNav();
                if (fresh || now < msgUntil) msgHome = msgSpot = slideSpot(base) || null;
                else if (blocked(msgSpot, base)) { msgSpot = slideSpot(base) || null; msgPushAt = now; }
                /* 비키게 한 창(순위·언어 등)이 걷히면 제자리로. 비킨 뒤에 굴린 화면이 아직 떠 있으면 그대로 둔다 — 굴리는데 단추가 뛰지 않게 */
                else if (msgSpot !== msgHome && !msgRolls.some(function (k) { return k.t > msgPushAt; }) && !blocked(msgHome, base)) msgSpot = msgHome;
            } else if (fresh || now < msgUntil || msgDetour || !boardOk(base)) {
                msgSpot = boardSpot(base);
                /* 결과 창 단추 따위가 고른 자리까지 덮은 동안만 가장자리로 비켜 있는다 */
                msgDetour = msgSpot === undefined;
                if (msgDetour) msgSpot = slideSpot(base) || null;
            }
        }

        var use = msgSpot, d = dock.getBoundingClientRect();
        if (sheet) {   /* 도움말 시트가 단추 자리까지 올라오면 시트 바로 위로 잠깐 비킨다 */
            var top = sheet.getBoundingClientRect(), cur = use && use.size ? use : base, size = Math.min(cur.size, Math.round(top.top) - 8);
            if (top.width && size >= 30 && overlaps(top, box(cur.x, cur.y, cur.size))) use = { kind: 'edge', x: Math.round(cur.x + cur.size - size), y: Math.round(top.top) - size - 4, size: size };
        }
        folded = !!use && use.kind === 'fold';
        if (folded && !dock.classList.contains('is-compact')) {   /* 손잡이를 펼쳤다 → 독의 맨 아래 칸 */
            var kids = dock.querySelectorAll(KIDS_SEL), end = 0;
            for (var k = 0; k < kids.length; k++) if (visible(kids[k])) end = Math.max(end, kids[k].offsetTop + kids[k].offsetHeight);
            use = { kind: 'dock', x: Math.round(d.left) + 1, y: Math.round(d.top + end) + 6, size: 38 };
        }
        M.set(use);
        var n = folded ? M.count() : '';
        if (n) handle.setAttribute('data-n', n); else handle.removeAttribute('data-n');
    }
    /* rAF 로 한 프레임에 한 번 — 백그라운드 탭처럼 rAF 가 멈추는 곳을 위해 타이머 폴백도 건다 */
    /* 2026-10-01 성능: 0.45s 폴링은 '플레이 중인가'만 가볍게 본다. 겹침 검사(elementsFromPoint 격자·배치 강제 계산)는
       화면이 바뀐 신호(변형 관찰·리사이즈·스크롤·누름·언어·전체화면)가 있었거나 2초가 지났을 때만 — 4x 스로틀에서 한 번에 20~30ms 였다 */
    var heavyDirty = true, heavyAt = 0;
    function schedulePoll() { schedRun(); }
    function schedule() { heavyDirty = true; schedRun(); }
    function schedRun() {
        if (rafPending) return;
        rafPending = true;
        var done = false;
        function run() { if (done) return; done = true; evaluate(); }
        if (window.requestAnimationFrame) window.requestAnimationFrame(run);
        setTimeout(run, 120);
    }

    function bump() {
        if (Date.now() < expandedUntil) armCollapse();
    }
    function armCollapse() {
        expandedUntil = Date.now() + EXPAND_MS;
        clearTimeout(expandTimer);
        expandTimer = setTimeout(schedule, EXPAND_MS + 30);
    }
    function expand() {
        var hadFocus = document.activeElement === handle;
        armCollapse(); evaluate();
        /* 키보드로 펼쳤으면 사라진 손잡이 대신 첫 버튼으로 초점을 넘긴다 */
        if (hadFocus) {
            var kids = dock.querySelectorAll(KIDS_SEL), first = null;
            for (var i = 0; i < kids.length; i++) {
                if (getComputedStyle(kids[i]).display === 'none') continue;
                if (!first || getComputedStyle(kids[i]).order < getComputedStyle(first).order) first = kids[i];
            }
            if (first) try { first.focus({ preventScroll: true }); } catch (_) {}
        }
    }
    function collapse() { expandedUntil = 0; clearTimeout(expandTimer); evaluate(); }

    /* ---------- 신호 ---------- */
    function boot() {
        ensureDock();
        adopt();
        evaluate();
        /* 옮기기는 콜백 안에서 바로(그리기 전) — 버튼이 옛 자리에 한 프레임 비치지 않게 */
        var mo = new MutationObserver(function () { adopt(); schedule(); });
        /* 버튼이 body 에 붙는 순간 · 게임이 body 클래스를 바꾸는 순간 · 독에서 버튼이 빠지는 순간 */
        mo.observe(document.body, { childList: true, attributes: true, attributeFilter: ['class'] });
        mo.observe(dock, { childList: true });
    }

    document.addEventListener('scroll', function (e) {
        var t = e.target;
        var el = (t === document || t === document.documentElement || t === document.body) ? (document.scrollingElement || document.documentElement) : t;
        if (!el || el.nodeType !== 1) return;
        if (el.closest && el.closest('.lp-dock,.lp-help-ov,.lp-sw-modal,.lp-ap-ov')) return;
        /* 화면 대부분을 차지하는 스크롤 영역만 — 카드 안 작은 목록이 굴러가는 건 무시 */
        if (el !== document.scrollingElement && el !== document.documentElement && el.clientHeight < innerHeight * 0.45) return;
        scrollEl = el;
        /* 손가락·휠·키로 굴린 것만 적는다 — 게임이 스스로 굴린 것(scrollTo)은 새 화면이니 자리를 다시 볼 수 있어야 한다 */
        var byHand = Date.now() - rollAt < 400 || (scrolling && msgRolls.some(function (k) { return k.el === el; }));
        msgRolls = msgRolls.filter(function (k) { return k.el !== el; });
        if (byHand) { msgRolls.push({ el: el, h: el.scrollHeight, t: Date.now() }); if (msgMode === 'menu') msgUntil = 0; }
        if (el === document.scrollingElement || el === document.documentElement) msgHome = msgSpot;
        if (!scrolling) { scrolling = true; expandedUntil = 0; schedule(); }
        clearTimeout(scrollTimer);
        scrollTimer = setTimeout(function () { scrolling = false; lookAround(); schedule(); }, SCROLL_END_MS);
    }, { capture: true, passive: true });

    function onRoll() { rollAt = Date.now(); }
    document.addEventListener('touchmove', onRoll, { capture: true, passive: true });
    document.addEventListener('wheel', onRoll, { capture: true, passive: true });
    document.addEventListener('keydown', function (e) { if (/^(Page|Home$|End$|ArrowUp$|ArrowDown$| $)/.test(e.key || '')) onRoll(); }, true);

    function onPointer(e) {
        var t = e.target;
        if (!t || t.nodeType !== 1) return;
        if (dock && dock.contains(t)) return;
        if (t.tagName === 'CANVAS') {
            var r = t.getBoundingClientRect();
            if (r.width * r.height >= innerWidth * innerHeight * 0.2) { lastCanvasAt = Date.now(); lastCanvasEl = t; }
        }
        /* 펼쳐 둔 독 — 바깥을 누르면 바로 접는다 */
        var wasOpen = !!expandedUntil;
        if (expandedUntil) expandedUntil = 0;
        if (!lastPlaying || wasOpen) setTimeout(schedule, 60); /* 화면 전환(시작·결과) 직후 다시 판단 — 플레이 중 연타는 폴링에 맡긴다 */
    }
    document.addEventListener('pointerdown', onPointer, { capture: true, passive: true });
    if (!window.PointerEvent) document.addEventListener('touchstart', onPointer, { capture: true, passive: true });
    /* 플레이 중 키 입력마다 재판단하지 않는다(450ms 폴링이 맡음) — 연타 게임의 입력 경로를 가볍게 */
    document.addEventListener('keydown', function () { if (!lastPlaying) setTimeout(schedule, 60); }, true);
    window.addEventListener('resize', schedule);
    window.addEventListener('orientationchange', function () { setTimeout(schedule, 250); });
    window.addEventListener('lp-fullscreen-change', schedule);
    document.addEventListener('lp:langchanged', schedule);
    /* 게임 상태(isActive)는 이벤트가 없어서 가볍게 폴링 — 화면이 보일 때만 */
    setInterval(function () { if (document.visibilityState !== 'hidden') schedulePoll(); }, 450);

    if (document.body) boot();
    else document.addEventListener('DOMContentLoaded', boot);

    window.LpChrome = {
        setPlaying: api(function (v) { override = (v === null || v === undefined) ? null : !!v; if (v) expandedUntil = 0; schedule(); }),
        isPlaying: api(function () { return playingHard(); }),
        expand: api(expand),
        collapse: api(collapse),
        refresh: api(schedule),
        state: api(function () {
            return {
                enabled: true, override: override, playing: playingHard(), soft: dock ? playingSoft() : false,
                scrolling: scrolling, scrolledAway: scrolledAway(), collide: collide,
                compact: !!(dock && dock.classList.contains('is-compact')),
                msg: { mode: msgMode, spot: msgSpot, detour: msgDetour },
                members: dock ? [].map.call(dock.querySelectorAll(':scope>' + MEMBER_SEL.split(',').join(',:scope>')), function (b) { return b.className.split(' ')[0]; }) : []
            };
        })
    };
})();
