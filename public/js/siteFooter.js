/* Shared site-wide footer. Mounted as a static element at the end of <body>
   so it flows naturally below scrollable content pages (home, about, privacy)
   and stays out of the way on game pages, where the page is covered by fixed
   #setupWrap/#gameWrap panels (the footer is still in the DOM for crawlers +
   AdSense review to find Privacy/About links).
   2026-08-18: 블로그·도구는 luckyplz_blog 로 분리됨. 이 사이트는 게임 전용. */
/* IMMEDIATELY capture beforeinstallprompt before anything else runs.
   Chrome fires this event exactly once per page load, and we don't
   want to miss it while pwaInstall.js is still being dynamically
   injected through the defer chain. We stash the event on window so
   pwaInstall.js (or anyone else) can consume it whenever they're
   ready. Doing this inside siteFooter (which is defer but loads on
   EVERY page before the deferred pwaInstall.js injection) is the
   earliest hook we have across the site without duplicating inline
   scripts in 18 HTML files. */
try{
    if('onbeforeinstallprompt' in window){
        window.addEventListener('beforeinstallprompt',function(e){
            try{e.preventDefault()}catch(_){}
            window._lpDeferredPrompt=e;
        });
        window.addEventListener('appinstalled',function(){
            window._lpDeferredPrompt=null;
        });
    }
}catch(_){}

/* In-app WebView exit helper 로더 (2026-09-25) — 카카오톡·LINE·인스타·페북·
   위챗·텔레그램 등 메신저/SNS 내장 브라우저에서 폰 기본 브라우저로 보낸다.
   본체·앱별 탈출 수단 표는 /js/lpInApp.js. 여기서는 UA 사전검사만 한다 —
   일반 브라우저(Chrome·Safari·삼성인터넷·Firefox·Edge·Whale)는 파일을 받지도
   않는다. 사전검사는 넓게(상위집합) 잡고 정밀 판정은 모듈이 한다.
   openExternalBrowser= 가 붙은 채 일반 브라우저에 도착한 경우(LINE 탈출 직후)도
   로드해서 주소창의 그 파라미터를 지운다. iframe 안에서는 모듈이 스스로 무시. */
try{
    (function(){
        if(window.LpInApp)return;
        var ua=window.__LP_IAB_UA||navigator.userAgent||'';
        var mobile=/Android|iPhone|iPad|iPod/i.test(ua);
        var hit=mobile&&(
            /KAKAO|\bLine\/|NAVER|Daum|\bBAND\/|everytime|Instagram|Barcelona|FBAN|FBAV|FB_IAB|FBIOS|FB4A|FBSS|Messenger|Orca-Android|MicroMessenger|\sQQ\/|Weibo|musical_ly|Bytedance|trill_|TikTok|Snapchat|Twitter|LinkedInApp|WhatsApp|WA4A|WAiOS|Telegram|Discord|Viber|Zalo|baiduboxapp|; wv\)/i.test(ua)
            ||(/iPhone|iPad|iPod/i.test(ua)&&!/Safari\//.test(ua))
            ||('TelegramWebview' in window)||('TelegramWebviewProxy' in window));
        if(!hit&&!/[?&]openExternalBrowser=1/.test(location.search))return;
        var s=document.createElement('script');
        s.src='/js/lpInApp.js?v=1796380847';
        (document.head||document.documentElement).appendChild(s);
    })();
}catch(_){}

(function(){
    if(document.querySelector('.lp-site-footer'))return;

    /* Game pages are fixed-overlay UIs (setupWrap / gameScreen). The global
       footer previously leaked into the mobile scroll area and the PWA
       install button overlapped in-game controls. Simplest fix: don't
       inject the footer or the PWA prompt at all on /games/*. Home and
       blog still get them. SEO on game pages is fine without the footer —
       crawl graph reaches Privacy/About/Blog from the home page. */
    /* Treat /lobby/ as a game-class page too — it's an interactive
       waiting room (not browseable content), so the global footer
       would just push the lobby card around, and the lp-fs-btn
       toggle should appear there for symmetry with /games/*. */
    var isGamePage=/^\/games\//.test(location.pathname)||/^\/lobby\/?/.test(location.pathname)||/^\/r\//.test(location.pathname);

    /* ── LuckyPlz Rooms v2 로더 (2026-09-30, DESIGN §1·§12) ─────────────────────
       게임별 기능 플래그는 레지스트리(lpGames.js mp.v) 한 곳. 판정:
         v1(기존 lpRoom·lpHostCtl·lpMultiplayer) — 홈·일반 페이지, ?rooms=v1, localStorage lpRoomsV='1',
                                                                   옛 링크 ?room=(새 ?r= 없음)
         v2(supabase → lpGames → lpRoomsCore → lpFair → lpRoomsUI) — /r/*, /lobby/, ?r=, ?lpr=, ?rooms=v2(이 탭 유지),
                                                                   lpRoomsV='2', 이 탭이 이 게임의 v2 방에 있음
         그 밖의 게임 페이지 — lpGames.js 를 먼저 싣고 LpGames.v(id)==='v2' 면 v2, 아니면 v1
       v2 페이지에는 v1 방 전용 UI(lpMultiplayer·lpHostCtl)와 lpRoom 을 싣지 않는다. 친구 목록은 두 버전이 공유한다.
       오버라이드 우선순위는 LpGames.v()/override() 와 같다: 링크 ?rooms= > 이 탭 lpr_v2 > 개인 lpRoomsV > 표.
       스크립트는 async=false 로 한꺼번에 붙여 병렬로 받고 순서대로 실행한다. */
    window.__lprHref=location.href;
    var lprMode=(function(){
        var P=location.pathname,q;
        try{q=new URLSearchParams(location.search)}catch(_){q={get:function(){return null}}}
        function ls(k){try{return localStorage.getItem(k)}catch(_){return null}}
        function ss(k){try{return sessionStorage.getItem(k)}catch(_){return null}}
        function ver(s){s=String(s==null?'':s).toLowerCase();return s==='v1'||s==='1'?'v1':s==='v2'||s==='2'?'v2':null}
        var qv=ver(q.get('rooms')),lv=ver(ls('lpRoomsV'));
        try{
            if(qv==='v2')sessionStorage.setItem('lpr_v2','1');
            if(qv==='v1')sessionStorage.removeItem('lpr_v2');
        }catch(_){}
        var tab=ss('lpr_v2')==='1';
        var isR=/^\/r\//.test(P),isLobby=/^\/lobby(\/|$)/.test(P);
        var gm=/^\/games\/([a-z0-9-]+)\//.exec(P),gid=gm?gm[1]:((isR||isLobby)?'lobby':null);
        if(!gid)return {mode:'v1',gid:null};
        if(isR)return {mode:'v2',gid:gid};
        var legacy=!!q.get('room')&&!q.get('r');
        /* 2026-10-01: 옛 ?room= 링크도 그 코드가 살아 있는 v2 방이면 v2 로 보낸다(아래 'legacy' 탐지). 강제 v1(?rooms=v1)은 그대로 v1 */
        if(qv==='v1'||(!qv&&!tab&&lv==='v1'))return {mode:'v1',gid:gid};
        if(legacy)return {mode:'legacy',gid:gid};
        var act=null,rec=null;try{act=JSON.parse(ss('lpr_active')||'null')}catch(_){}
        try{rec=JSON.parse(ls('lpr_recovery')||'null');if(rec&&Date.now()-(rec.t||0)>6e5)rec=null;}catch(_){}
        if(isLobby||q.get('r')||q.get('lpr')||qv==='v2'||tab||lv==='v2'||(act&&act.gameId===gid)||(rec&&rec.gameId===gid))return {mode:'v2',gid:gid};
        return {mode:'ask',gid:gid};
    })();
    function lprAdd(src,async){
        var s=document.createElement('script');s.src=src;if(!async)s.async=false;
        (document.body||document.head).appendChild(s);return s;
    }
    var lprP=null;
    function lprLoadV2(){
        if(lprP)return lprP;
        lprP=Promise.all([
            socialScript('/vendor/supabase.min.js',function(){return !!window.supabase;}),
            socialScript('/js/lpGames.js?v=1796380847',function(){return !!window.LpGames;})
        ]).then(function(){return new Promise(function(res,rej){
            var list=[];
            if(!(window.LpRooms&&window.LpRooms.version&&window.LpRooms.version.indexOf('stub')<0))list.push('/js/lpRoomsCore.js?v=1796380847');
            if(!(window.LpFair&&window.LpFair.version&&window.LpFair.version.indexOf('stub')<0))list.push('/js/lpFair.js?v=1796380847');
            if(!(window.LpRoomsUI&&window.LpRoomsUI.version&&window.LpRoomsUI.version.indexOf('stub')<0))list.push('/js/lpRoomsUI.js?v=1796380847&rev=3');
            if(!list.length){res(window.LpRoomsUI);return}
            var last=null,failed=false;
            list.forEach(function(u){last=lprAdd(u);last.onerror=function(){failed=true;rej(new Error('load '+u))}});
            last.onload=function(){if(!failed)res(window.LpRoomsUI)};
        });});
        lprP.catch(function(){lprP=null});
        return lprP;
    }
    /* 홈의 '방 참가'·허브 등에서 필요할 때만 v2 를 싣는다 */
    window.lpRoomsLoad=lprLoadV2;
    if(isGamePage)document.body.classList.add('lp-game-page');

    var style=document.createElement('style');
    style.textContent=
        /* 푸터 글자 사이즈 — 사용자 피드백 두 차례 누적. 0.76 → 0.92 →
           이제 1.02em (모바일 1.05em 으로 더 크게). 폰에서 읽히는
           가독성이 priority. 링크 패딩 7×11 로 터치 영역 ≥40px (Apple
           HIG 44 에 근접). */
        '.lp-site-footer{position:relative;z-index:1;padding:28px 16px 34px;text-align:center;'
        +'font-family:"Noto Sans KR",sans-serif;font-size:1.02em;line-height:1.95;'
        +'color:rgba(255,255,255,.55);background:transparent}'
        +'.lp-site-footer a{color:rgba(255,255,255,.82);margin:0 4px;padding:7px 11px;display:inline-block;text-decoration:none;border-radius:8px;transition:color .18s,background .18s;font-weight:600;letter-spacing:.005em;position:relative}'
        +'.lp-site-footer a:hover{color:#FFE66D;background:rgba(255,230,109,.06)}'
        +'.lp-site-footer .sep{opacity:.22;margin:0 0;display:inline-block}'
        +'.lp-site-footer .copy{display:block;margin-top:12px;opacity:.5;font-size:.78em;font-weight:400}'
        +'@media(max-width:600px){'
        +'.lp-site-footer{font-size:1.05em;line-height:1.9;padding:24px 12px 32px}'
        +'.lp-site-footer a{padding:8px 11px;margin:0 2px}'
        +'.lp-site-footer .copy{font-size:.74em;margin-top:14px}'
        +'}'
        /* Defense-in-depth: even if a stale cached script version still
           injects the footer or PWA button, hide them on game pages. */
        +'body.lp-game-page .lp-site-footer{display:none!important}'
        +'body.lp-game-page .lp-pwa-btn{display:none!important}'
        /* ========= UNIFIED BUTTON DESIGN SYSTEM =========
           Game pages still set their own accent gradients on #startBtn etc.
           so each game keeps its colour personality. These rules polish the
           geometry / micro-interactions / focus / typography across the
           whole site so the buttons look hand-crafted, not thrown-together. */
        /* Base: smoother easing everywhere + tighter active press */
        +'button,.btn{transition:transform .15s cubic-bezier(.2,.8,.4,1),box-shadow .22s ease,filter .18s ease,background .2s ease,border-color .2s ease;font-feature-settings:"tnum","cv11";-webkit-tap-highlight-color:transparent}'
        +'button:active,.btn:active{transform:translateY(1px) scale(.985);transition-duration:.08s}'
        +'button:focus-visible,.btn:focus-visible,input:focus-visible{outline:2px solid rgba(255,230,109,.75);outline-offset:3px}'
        /* Primary action — unified geometry + layered shadow + shimmer sweep on hover.
           Each game keeps its own background gradient (specificity wins) — we only
           tune radius, padding, letter-spacing, shadow depth, and add the sweep. */
        +'#startBtn{border-radius:14px!important;letter-spacing:.12em!important;text-transform:uppercase!important;position:relative!important;overflow:hidden!important;border:0!important;box-shadow:0 8px 24px -6px rgba(0,0,0,.5),inset 0 1px 0 rgba(255,255,255,.22)!important}'
        +'#startBtn::after{content:"";position:absolute;inset:0;background:linear-gradient(120deg,transparent 35%,rgba(255,255,255,.22) 50%,transparent 65%);transform:translateX(-120%);transition:transform .7s cubic-bezier(.2,.8,.4,1);pointer-events:none}'
        +'#startBtn:hover::after{transform:translateX(120%)}'
        +'#startBtn:hover{filter:brightness(1.06);transform:translateY(-2px)}'
        /* Replay / back-to-setup / modal primaries — calmer weight. */
        +'.btn-replay,.btn-primary,.lp-room-modal .btn.primary{border-radius:12px!important;letter-spacing:.04em!important;font-weight:700!important;box-shadow:0 6px 18px -6px rgba(0,0,0,.5),inset 0 1px 0 rgba(255,255,255,.2)!important}'
        +'.btn-replay:hover,.btn-primary:hover,.lp-room-modal .btn.primary:hover{filter:brightness(1.08);transform:translateY(-2px)}'
        /* Ghost / cancel in modals */
        +'.lp-room-modal .btn.ghost{border-radius:12px!important;background:rgba(255,255,255,.04)!important;border:1px solid rgba(255,255,255,.12)!important}'
        +'.lp-room-modal .btn.ghost:hover{background:rgba(255,255,255,.09)!important;border-color:rgba(255,255,255,.22)!important;transform:translateY(-1px)}'
        /* Watch-Together chip — only style the standalone-row version. When
           the class is combined with .pab-btn (the pc-action-bar variant),
           defer to pab-btn\'s column layout so it sits with its toolbar
           siblings. */
        +'.lp-room-online-btn:not(.pab-btn){padding:12px 18px!important;border-radius:14px!important;font-family:"Orbitron","Noto Sans KR",sans-serif!important;font-weight:700!important;letter-spacing:.08em!important;font-size:.82em!important;background:linear-gradient(145deg,rgba(0,217,255,.12),rgba(0,217,255,.04))!important;border:1.5px solid rgba(0,217,255,.4)!important;color:#00D9FF!important;box-shadow:0 4px 14px -4px rgba(0,217,255,.25)!important;position:relative;overflow:hidden}'
        +'.lp-room-online-btn:not(.pab-btn)::after{content:"";position:absolute;inset:0;background:linear-gradient(120deg,transparent 40%,rgba(0,217,255,.18) 50%,transparent 60%);transform:translateX(-120%);transition:transform .7s cubic-bezier(.2,.8,.4,1);pointer-events:none}'
        +'.lp-room-online-btn:not(.pab-btn):hover::after{transform:translateX(120%)}'
        +'.lp-room-online-btn:not(.pab-btn):hover{border-color:rgba(0,217,255,.75)!important;box-shadow:0 8px 22px -4px rgba(0,217,255,.4)!important;transform:translateY(-2px)}'
        /* Share buttons — add soft depth + firmer hover */
        +'.share-btn{padding:9px 14px!important;border-radius:12px!important;font-weight:700!important;letter-spacing:.015em!important;box-shadow:0 3px 10px -3px rgba(0,0,0,.3),inset 0 1px 0 rgba(255,255,255,.14)!important}'
        +'.share-btn:hover{transform:translateY(-2px);filter:brightness(1.1);box-shadow:0 8px 22px -4px rgba(0,0,0,.42),inset 0 1px 0 rgba(255,255,255,.2)!important}'
        /* Ladder 5-button toolbar */
        +'.pab-btn{border-radius:12px!important;letter-spacing:.02em!important}'
        +'.pab-btn:hover:not(:disabled){background:rgba(255,255,255,.08)!important;border-color:rgba(255,255,255,.28)!important;transform:translateY(-1px)!important;box-shadow:0 4px 12px -4px rgba(0,0,0,.35)!important}'
        +'.pab-start{box-shadow:0 6px 18px -6px rgba(255,107,53,.55),inset 0 1px 0 rgba(255,255,255,.22)!important}'
        /* Small chips / toggles — consistent radius + hover lift */
        +'.opt-chip,.add-chip,.preset-btn{border-radius:999px!important;letter-spacing:.02em!important;transition:background .2s,border-color .2s,transform .15s,box-shadow .2s}'
        +'.opt-chip:hover,.preset-btn:hover{transform:translateY(-1px);box-shadow:0 4px 10px -3px rgba(0,0,0,.3)}'
        /* Home page CTAs */
        +'.lp-site-footer a,.lp-pwa-btn,.auth-btn,.dl-cta{font-feature-settings:"tnum"}';
    document.head.appendChild(style);

    if(!isGamePage){
        var f=document.createElement('footer');
        f.className='lp-site-footer';
        f.innerHTML=
            '<a href="/">Home</a><span class="sep">·</span>'
            +'<a href="/about/">About</a><span class="sep">·</span>'
            +'<a href="/privacy/">Privacy</a><span class="sep">·</span>'
            +'<a href="/terms/">Terms</a><span class="sep">·</span>'
            +'<a href="/contact/">Contact</a>'
            +'<span class="copy">© 2026 Lucky Please · luckyplz.com</span>';
        document.body.appendChild(f);

        

        /* 2026-11-24 — 홈 하단 '오늘·누적' 카운터(관리자에게만 보이던 것) 제거. 통계는 /ops/ 상황판에서만 본다 */
    }

    /* Mobile fullscreen helper — autorun on every page so phone
       users get the address-bar-hidden experience on first tap.
       Loaded FIRST among the dynamic scripts so its meta-tag
       enforcement (viewport-fit, apple-mobile-web-app-status-bar-style)
       runs as early as possible. The module itself self-bootstraps
       and is idempotent across multiple loads. */
    if(!window.LpFullscreen){
        var fs=document.createElement('script');
        fs.src='/js/lpFullscreen.js?v=1796380847';
        document.body.appendChild(fs);
    }

    /* 공용 떠 있는 버튼 독 (2026-09-25) — ⛶·🔊·? 를 좌상단 한 줄로 모으고 플레이 중엔 손잡이로 접는다.
       🎮(topNav) 도 플레이·스크롤·주 버튼 겹침 때 숨긴다. 버튼 모듈보다 늦게 와도 붙어 있는 버튼을 옮긴다. */
    if(isGamePage && !window.LpChrome){
        var ch=document.createElement('script');
        ch.src='/js/lpChrome.js?v=1796380847';
        document.body.appendChild(ch);
    }

    /* 도움말 ? 버튼 (2026-09-24) — 게임 아래 긴 글을 화면에서 숨기고 ? 시트 안으로 옮긴다.
       운영자: '스크롤하면 쓸데없는 글이 보인다 — 게임 설정·선택만, 도움말은 버튼 하나로'.
       글은 DOM 에 남아 색인은 유지된다. */
    /* siteFooter 를 defer 없이 긴 글보다 먼저 싣는 게임(버거·행성·델타브이·스페이스-Z·퀴즈)이 있어
       문서를 다 읽은 뒤에 찾는다 */
    (function(){
        function addHelp(){
            if(!isGamePage || window.LpHelp || document.getElementById('lpHelpJs') || !document.querySelector('.lp-game-about'))return;
            var hp=document.createElement('script');
            hp.id='lpHelpJs';
            hp.src='/js/lpHelp.js?v=1796380847';
            document.body.appendChild(hp);
        }
        if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',addHelp);else addHelp();
    })();

    /* 정지·종료 화면 공통 이동 버튼(게임 홈 · 전체 홈 · 모든 게임) */
    if(isGamePage && !window.LpNav){
        var gn=document.createElement('script');
        gn.src='/js/lpGameNav.js?v=1796380847';
        document.body.appendChild(gn);
    }
    /* 자리 비움 자동 일시정지 + 계속하기/그만하기 — 조작형 게임이 LpAutoPauseQ 에 등록한다 */
    if(isGamePage && !window.LpAutoPause){
        var ap=document.createElement('script');
        ap.src='/js/lpAutoPause.js?v=1796380847';
        document.body.appendChild(ap);
    }

    /* In-app WebView exit helper → 파일 맨 위 'lpInApp.js 로더' 로 옮김 (2026-09-25).
       푸터 IIFE 를 기다리지 않고 가장 먼저 뜨게 하려는 것. */

    /* Random-shuffle BGM for /games/* pages. Self-skips if no
       /assets/bgm/<gameId>/track*.mp3 files exist, or if the gameId
       is in its internal SKIP_GAMES list (car-racing + dodge + tetris
       ship their own audio engines). 2026-06-11 정책: 페이지 진입
       시 자동재생하지 않는다. 각 게임의 시작 핸들러가 LpBgm.start()
       (모듈 로드 전이면 window.__lpBgmWanted=true) 를 호출할 때만
       재생 시작. */
    if(isGamePage&&!window.LpBgm){
        var bgm=document.createElement('script');
        bgm.src='/js/lpBgm.js?v=1796380847';
        bgm.defer=true;
        document.body.appendChild(bgm);
    }

    /* Screen Wake Lock + wall-clock phase scheduler — both shared
       across all multiplayer-capable games. Loaded on every game
       page; no-ops on browsers without the Wake Lock API. Must
       arrive before lpRoom resolves so per-game start handlers can
       call LpWakeLock.acquire / LpPhaseTimer.schedule synchronously
       without waiting on script-load. */
    if(isGamePage&&!window.LpWakeLock){
        var wl=document.createElement('script');
        wl.src='/js/lpWakeLock.js?v=1796380847';
        document.body.appendChild(wl);
    }
    if(isGamePage&&!window.LpPhaseTimer){
        var pt=document.createElement('script');
        pt.src='/js/lpPhaseTimer.js?v=1796380847';
        document.body.appendChild(pt);
    }

    /* AdSense slot injector: load only on pages that explicitly remain
       eligible for monetization. noindex/user-flow/risk pages carry
       <meta name="lp-ad-policy" content="off"> so stray placeholders do
       not become ad inventory. */
    var adPolicyMeta=document.querySelector('meta[name="lp-ad-policy"]');
    var adPolicyOff=adPolicyMeta&&String(adPolicyMeta.content||'').toLowerCase()==='off';
    var robotsMeta=document.querySelector('meta[name="robots"]');
    var robotsNoindex=robotsMeta&&/noindex/i.test(robotsMeta.content||'');
    if(!adPolicyOff&&!robotsNoindex&&document.querySelector('[data-lp-ad]')){
        var s=document.createElement('script');
        s.src='/js/adSlots.js?v=1796380847';
        s.defer=true;
        document.body.appendChild(s);
    }

    /* Recent-results memory — small module, loaded everywhere so game
       pages can write results on finish and home page can read them. */
    if(!window.LpRecent){
        var rr=document.createElement('script');
        rr.src='/js/recentResults.js?v=1796380847';
        document.body.appendChild(rr);
    }

    /* PWA install prompt — skip on game pages (overlaps in-game buttons
       and isn't useful mid-race anyway). Home/blog still get it. */
    if(!isGamePage){
        var pwa=document.createElement('script');
        pwa.src='/js/pwaInstall.js?v=1796380847';
        pwa.defer=true;
        document.body.appendChild(pwa);
    }

    /* Analytics event helper — delegated listeners + LpRecent bridge. */
    var tr=document.createElement('script');
    tr.src='/js/lpTrack.js?v=1796380847';
    tr.defer=true;
    document.body.appendChild(tr);

    /* Share helper — Web Share API + clipboard fallback for Kakao. */
    var sh=document.createElement('script');
    sh.src='/js/lpShare.js?v=1796380847';
    sh.defer=true;
    document.body.appendChild(sh);

    /* Online room (host/guest) — loaded on game pages AND the home page
       (so the home-page "Join Watch-Together" button can use LpRoom's
       probeRoom + join modal). Requires Supabase to already be on the
       page for the Realtime client.
       Query-string version is a defensive cache-bust — mobile browsers
       have been observed to ignore the no-cache header on /js/* for
       dynamically-injected scripts. Bump this on breaking changes. */
    function lprLoadV1(){
        if(window.supabase){
            var rr2=document.createElement('script');
            rr2.src='/js/lpRoom.js?v=1796380847';
            rr2.defer=true;
            document.body.appendChild(rr2);

            /* Shared host-control bar (pause/end/paused-overlay/ended-overlay)
               piggybacks on lpRoom — loaded everywhere lpRoom is loaded so
               every online game can `LpHostCtl.install({role,room,...})`
               without per-game script tag bookkeeping. */
            var hc=document.createElement('script');
            hc.src='/js/lpHostCtl.js?v=1796380847';
            hc.defer=true;
            document.body.appendChild(hc);

            /* Battle.net-style floating multiplayer panel. Listens for
               `lp-room-host-ready` / `lp-room-guest-ready` CustomEvents
               fired by lpRoom; auto-mounts without any per-game wiring. */
            var mp=document.createElement('script');
            mp.src='/js/lpMultiplayer.js?v=1796380847';
            mp.defer=true;
            document.body.appendChild(mp);
        }
    }
    // Every game, including standalone single-player pages, has the same account/social layer.
    // Load the shared SDK once even when a Rooms adapter requests it on the same page.
    var socialScripts = Object.create(null);
    function socialScript(src, present) {
        if (present()) return Promise.resolve();
        var path = new URL(src, location.href).pathname;
        if (socialScripts[path]) return socialScripts[path];
        var work = new Promise(function (resolve, reject) {
            var el = Array.prototype.find.call(document.scripts, function (s) {
                return s.src && new URL(s.src).pathname === path;
            });
            var existing = !!el;
            if (!el) { el = document.createElement('script'); el.src = src; }
            function failed() { if (!existing) el.remove(); reject(new Error('load ' + path)); }
            el.addEventListener('load', function () { if (present()) resolve(); else failed(); }, {once:true});
            el.addEventListener('error', failed, {once:true});
            if (!existing) (document.body || document.head).appendChild(el);
        });
        socialScripts[path] = work.catch(function (e) { delete socialScripts[path]; throw e; });
        return socialScripts[path];
    }
    function gameAuth() {
        return socialScript('/vendor/supabase.min.js', function () { return !!window.supabase; })
            .then(function () { return socialScript('/js/supabase-config.js?v=1796380847', function () { return typeof getSupabase === 'function'; }); });
    }
    if (isGamePage) {
        window.lpGameSocialReady = function () {
            return gameAuth().then(function () {
                return Promise.all([
                    socialScript('/js/lpSocial.js?v=1796380847', function () { return !!window.LpSocial; }),
                    socialScript('/js/lpPresence.js?v=1796380847', function () { return !!window.LpPresence; }),
                    socialScript('/js/lpInvite.js?v=1796380847', function () { return !!window.LpInvite; }),
                    socialScript('/js/lpGames.js?v=1796380847', function () { return !!window.LpGames; })
                ]);
            });
        };
        function loadFriendsPanel() {
            return socialScript('/js/lpInviteButton.js?v=1796380847', function () { return !!window.LpInviteButton; });
        }
        window.lpOpenFriends = function () {
            return loadFriendsPanel().then(function () { return window.LpInviteButton.open(); },
                function () { location.assign('/messages/?tab=friends'); });
        };
        loadFriendsPanel().catch(function () {});
    }
    /* 2026-10-02 CWV — 방·소셜 모듈(lpRoom·lpHostCtl·lpMultiplayer·lpSocial·lpActivity·lpPresence·lpInvite·lpNotify, ~120KB)
       묶음. 페이지가 window.__LP_LAZY_SOCIAL=1 로 옵트인하면(지금은 홈 5종만) '조용한 방문자'에 한해 첫 화면을 다 그린 뒤
       (load + idle) 또는 첫 터치·키 입력 때 싣는다 — 모바일 3G 에서 이 묶음이 첫 화면 타일 이미지와 대역폭을 다퉜다.
       로그인 세션·방 기록·방 링크가 있으면 지금처럼 바로 싣는다(그 사람에게는 시작 시 하는 일이 있다).
       게임 페이지(isGamePage)는 옵트인과 무관하게 항상 바로 — 동작 변화 없음. */
    function lprQuietVisitor(){
        try{
            if(/[?&](room|r|lpr|pin|rooms)=/.test(location.search))return false;
            for(var i=0;i<localStorage.length;i++){
                var k=localStorage.key(i)||'';
                if(/^sb-.+-auth-token$/.test(k)||k==='lp_profile_cache_v1'||k==='lp_lastHostRoom'||k==='lp_hostTransit'||k==='lpr_recovery')return false;
            }
            if(sessionStorage.getItem('lp_guestTransit')||sessionStorage.getItem('lpr_active')||sessionStorage.getItem('lpr_v2'))return false;
            return true;
        }catch(_){return false}
    }
    function lprSocialLoad(){
    if(lprMode.mode==='v1')lprLoadV1();
    else if(lprMode.mode==='v2')lprLoadV2();
    else if(lprMode.mode==='legacy'){
        /* 옛 ?room= 링크 — 코어만 실어 2초 안에 v2 방인지 확인 → 맞으면 그 방 주소로, 아니면 예전 v1 스택 */
        var lgFall=false,lgV1=function(){if(lgFall)return;lgFall=true;lprLoadV1();};
        var lgProbe=function(){
            try{
                if(!(window.LpRooms&&typeof window.LpRooms.resolve==='function'))return lgV1();
                Promise.resolve(window.LpRooms.resolve(location.href,{v2Only:true,ms:2000})).then(function(r){
                    if(r&&r.kind==='rooms'&&r.url&&!lgFall){lgFall=true;location.replace(r.url);}else lgV1();
                },lgV1);
            }catch(_){lgV1();}
        };
        setTimeout(lgV1,4500);
        var lgCore=function(){var c=lprAdd('/js/lpRoomsCore.js?v=1796380847',true);c.onload=lgProbe;c.onerror=lgV1;};
        if(window.supabase)lgCore();else{var lgSb=lprAdd('/vendor/supabase.min.js',true);lgSb.onload=lgCore;lgSb.onerror=lgV1;}
    }
    else{
        /* 레지스트리 판정 — lpGames.js 하나만 먼저 */
        var registryReady=socialScript('/js/lpGames.js?v=1796380847',function(){return !!window.LpGames;});
        var lgDone=false;
        var lgGo=function(){if(lgDone)return;lgDone=true;
            var v='v1';try{v=window.LpGames.v(lprMode.gid)}catch(_){}
            if(v==='v2')lprLoadV2();else{lprLoadV1();}
        };
        registryReady.then(lgGo,lgGo);
    }

    /* Social layer (friends + DM) — loaded EVERYWHERE including game
       pages, so the room-status "+ friend" shortcut (Phase 9) can call
       LpSocial.sendFriendRequest(). Bundle is ~8 KB gzipped. */
    if(!isGamePage&&window.supabase&&!window.LpSocial){
        var ls=document.createElement('script');
        ls.src='/js/lpSocial.js?v=1796380847';
        ls.defer=true;
        document.body.appendChild(ls);
    }
    /* Site-wide activity counter — logs one play per (game × device ×
       5-min window) to public.game_plays so the home page can render
       honest "⚡ 오늘 N번 · 누적 M번" social-proof stats. autoLog() only
       fires on /games/* URLs; home-page stats fetch is initiated from
       index.html's own script. */
    if(window.supabase&&!window.LpActivity){
        var la=document.createElement('script');
        la.src='/js/lpActivity.js?v=1796380847';
        la.defer=true;
        la.onload=function(){
            if(isGamePage&&window.LpActivity){
                try{ window.LpActivity.autoLog(); }catch(_){}
            }
        };
        document.body.appendChild(la);
    }
    /* Presence layer — online/dnd/offline status for the current user
       plus live friend presence map. Loaded everywhere so every page
       can colour avatar indicators and the invite modal can filter
       for online-only friends. Requires Supabase. */
    if(!isGamePage&&window.supabase&&!window.LpPresence){
        var lp=document.createElement('script');
        lp.src='/js/lpPresence.js?v=1796380847';
        lp.defer=true;
        document.body.appendChild(lp);
    }
    /* Game invite layer — listens for incoming invites and pops a
       cross-page toast with Accept/Decline. MUST be everywhere
       (including game pages) so a user in a different room still
       sees their friend's invite. Requires Supabase + LpPresence. */
    if(!isGamePage&&window.supabase&&!window.LpInvite){
        var li=document.createElement('script');
        li.src='/js/lpInvite.js?v=1796380847';
        li.defer=true;
        document.body.appendChild(li);
    }
    /* Notifications (in-page toast + foreground OS Notification API,
       no Service Worker — see CLAUDE.md SW policy). Skipped on game
       pages — a toast sliding in mid-race would be jarring. */
    if(window.supabase&&!isGamePage&&!window.LpNotify){
        var ln=document.createElement('script');
        ln.src='/js/lpNotify.js?v=1796380847';
        ln.defer=true;
        document.body.appendChild(ln);
    }
    }
    if(!isGamePage&&window.__LP_LAZY_SOCIAL===1&&lprQuietVisitor()){
        var lprSocialDone=false,lprSocialEv=['pointerdown','keydown','touchstart'];
        var lprSocialGo=function(){
            if(lprSocialDone)return;lprSocialDone=true;
            lprSocialEv.forEach(function(t){window.removeEventListener(t,lprSocialGo,true)});
            lprSocialLoad();
        };
        lprSocialEv.forEach(function(t){window.addEventListener(t,lprSocialGo,{capture:true,passive:true})});
        var lprSocialIdle=function(){if(window.requestIdleCallback)requestIdleCallback(lprSocialGo,{timeout:2000});else setTimeout(lprSocialGo,200)};
        if(document.readyState==='complete')lprSocialIdle();else window.addEventListener('load',lprSocialIdle);
    }else if (isGamePage) {
        // Begin listening immediately for members. Guests can open Friends on demand
        // without downloading the social stack just to play a standalone game.
        var authKey = /^sb-.+-auth-token$/;
        var hasSession = false;
        try { for (var sk = 0; sk < localStorage.length; sk++) {
            if (authKey.test(localStorage.key(sk))) { hasSession = true; break; }
        } } catch (_) {}
        if (hasSession) {
            gameAuth().then(lprSocialLoad, lprSocialLoad);
            window.lpGameSocialReady().catch(function () {});
        } else lprSocialLoad();
        window.addEventListener('storage',function (e) {
            if (e.newValue && authKey.test(e.key || '')) window.lpGameSocialReady().catch(function () {});
        });
    }else lprSocialLoad();

    /* Reading aids (sticky TOC + top progress bar) — only on blog post
       pages, not the blog index, games, or other pages. The script self-
       bails if fewer than 3 <h2> are present (auto-protects against
       short posts). Exists in a separate file so non-blog pages don't
       pay the JS payload cost. */

    /* 게임 페이지에만 문자열 현지화 모듈을 붙인다. 홈·랜딩은 이미 자체
       i18n 이 있어 필요 없고, 불필요한 요청을 만들지 않기 위해서다. */
    if (isGamePage && document.documentElement.dataset.gameText !== 'native' && !window.LpGameText) {
        var gt = document.createElement('script');
        gt.src = '/js/lpGameText.js?v=1796380847';
        gt.defer = true;
        document.body.appendChild(gt);
    }

    /* ── 공통 UI 현지화 (2026-08-19) ────────────────────────────────
       게임마다 좌상단 홈 링크를 `← 홈` 으로 하드코딩해 두어, 메인에서 고른
       언어가 게임에 들어가면 이 버튼에서만 깨졌다(17종 전부). 마크업이
       게임마다 달라(#homeBtn / #homeLink / .floating-home) 파일별로 고치면
       새 게임에서 또 빠지므로, 전 페이지가 로드하는 여기서 일괄 처리한다.

       텍스트 노드만 바꾸고 화살표는 유지한다 — 아이콘까지 건드리면 게임별
       스타일이 깨진다. */
    var LP_HOME_LABEL = {
        en:'Home', gb:'Home', ko:'홈',  ja:'ホーム', zh:'首页',
        es:'Inicio', de:'Start', fr:'Accueil', pt:'Início', ru:'Домой',
        ar:'الرئيسية', hi:'होम', th:'หน้าแรก', id:'Beranda',
        vi:'Trang chủ', tr:'Ana sayfa'
    };
    function lpLocalizeHome(){
        var lang, stored = null;
        try { stored = localStorage.getItem('luckyplz_lang'); } catch(e){}
        lang = stored || 'en';
        var label = LP_HOME_LABEL[lang] || LP_HOME_LABEL.en;
        /* 대만·홍콩 브라우저는 번체로 — 사이트 언어 코드는 늘리지 않는다(CLAUDE.md 언어 정책), 표시만 */
        try { if ((!stored || lang === 'zh') && /^zh-(tw|hk|mo)|hant/i.test(navigator.language || '')) label = '首頁'; } catch(e){}
        var sel = '#homeBtn, #homeLink, .floating-home, .home[href="/"], a.home';
        var seen = [];
        document.querySelectorAll(sel).forEach(function(a){
            if (a.hasAttribute('data-lp-site-home') || seen.indexOf(a) !== -1) return;
            seen.push(a);
            /* 화살표(←, ‹, ⟵)와 공백을 남기고 낱말만 교체 */
            var raw = (a.textContent || '').trim();
            var m = raw.match(/^([←‹⟵<]\s*)?(.*)$/);
            var arrow = (m && m[1]) ? m[1] : '';
            if (!raw) return;
            a.textContent = arrow + label;
            if (!a.getAttribute('aria-label')) a.setAttribute('aria-label', label);
        });
        /* 글자 길이가 바뀌면(예: 'Trang chủ') 홈 버튼 높이가 달라질 수 있다 — 좌상단 독(lpChrome)이 그 아래로 다시 선다 */
        if (window.LpChrome) window.LpChrome.refresh();
    }
    try { lpLocalizeHome(); } catch(e){}
    /* 게임이 자체 applyLanguage() 로 나중에 덮어쓰는 경우가 있어 한 번 더. */
    setTimeout(function(){ try { lpLocalizeHome(); } catch(e){} }, 600);
    window.addEventListener('storage', function(e){
        if (e && e.key === 'luckyplz_lang') { try { lpLocalizeHome(); } catch(err){} }
    });
    /* storage 이벤트는 타 탭 전용 — 같은 탭의 lang bar 전환은
       lp:langchanged (langBar.js/홈이 발행)로 받는다. */
    document.addEventListener('lp:langchanged', function(){
        try { lpLocalizeHome(); } catch(err){}
    });

})();
