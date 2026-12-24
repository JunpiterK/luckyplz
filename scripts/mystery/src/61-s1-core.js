/* 10분 사건부 시즌 1 — core: 데이터·말·저장·그림 받기·호텔 시계.
   대본은 scripts/mystery/season1/ep*.txt, 여기서는 규칙만. 이름은 전부 MYS.s1(S) 아래에 둔다. */
(function () {
  'use strict';
  var MYS = window.MYS; if (!MYS || !MYS.__core) return;
  var S = MYS.s1 = MYS.s1 || {};
  var el = MYS.ui.el;

  /* ── 데이터 ── */
  var raw = document.getElementById('mys-s1');
  try { S.D = raw ? JSON.parse(raw.textContent) : null; } catch (e) { MYS.dev.err('s1:data', e); S.D = null; }
  if (!S.D) return;
  S.meta = S.D.meta;
  S.eps = S.D.eps;
  S.ep = function (n) { for (var i = 0; i < S.eps.length; i++) if (S.eps[i].n === n) return S.eps[i]; return null; };

  /* ── 말 ── */
  S.lang = function () { return MYS.i18n.lang(); };
  S.L = function (ko, en) { return S.lang() === 'ko' ? ko : (en == null ? ko : en); };
  S.tx = function (o) { return S.L(o.ko, o.en); };
  S.el = el;

  /* ── 저장: 화별 최고 기록·봉투·이어 하기 ── */
  var KEY = 'lp_mys_s1';
  function blank() { return { v: 1, ep: {}, env: {}, guess: null, at: null }; }
  S.save = {
    get: function () { var d = MYS.store.get(KEY, null); return d && d.v === 1 && d.ep ? d : blank(); },
    put: function (fn) { var d = S.save.get(); fn(d); MYS.store.set(KEY, d); return d; },
    done: function (n) { return !!S.save.get().ep[n]; },
    /* 다음에 할 화(1~6). 다 했으면 0 */
    next: function () { var d = S.save.get(); for (var i = 1; i <= S.eps.length; i++) if (!d.ep[i]) return i; return 0; },
    open: function (n) { return n === 1 || S.save.done(n) || S.save.done(n - 1); },
    reset: function () { MYS.store.set(KEY, blank()); }
  };

  /* ── 그림: art.json 의 id → 파일(내용 지문이 주소 뒤에 붙는다) ── */
  var BASE = '/assets/mystery/s1/', cache = {};
  S.art = function (id) { return S.D.art[id] || null; };
  S.url = function (id) { var a = S.D.art[id]; return a ? BASE + a.f + '?v=' + a.v : ''; };
  S.img = function (id) {
    if (cache[id]) return cache[id];
    var u = S.url(id);
    if (!u) return (cache[id] = Promise.resolve(null));
    return (cache[id] = new Promise(function (ok) {
      var im = new Image(), done = false, tries = 0;
      function fin(v) { if (done) return; done = true; ok(v); }
      im.decoding = 'async';
      im.onload = function () {
        /* decode() 는 숨은 탭·일부 웹뷰에서 끝내 답하지 않는다 → 0.4초 뒤 그냥 쓴다 */
        var t = setTimeout(function () { fin(im); }, 400);
        if (im.decode) im.decode().then(function () { clearTimeout(t); fin(im); }, function () { clearTimeout(t); fin(im); }); else fin(im);
      };
      im.onerror = function () {
        if (tries++ < 2) { setTimeout(function () { im.src = u + '&r=' + tries; }, 500 * tries); return; }
        delete cache[id]; MYS.dev.err('s1:img', id); fin(null);
      };
      im.src = u;
    }));
  };
  S.bgArt = function (id) { var m = S.meta.bg[id]; return 'bg_' + (m && m.art || id); };
  S.whoArt = function (who, ex) { var w = S.meta.who[who]; return w && w.ex[ex] ? 'c_' + w.ex[ex] : null; };
  S.bgMeta = function (id) { var m = S.meta.bg[id] || {}; return m.same ? S.meta.bg[m.same] : m; };

  /* 소품 그림 id: 대개 p_<이름> 한 장이고, 두 장이 드는 것·다른 소품의 종이를 같이 쓰는 것만 여기에 */
  var PROP2 = { lever: ['p_lever', 'p_handle'], named: ['p_score'] };
  S.propArt = function (id) { return PROP2[id] || ['p_' + id]; };
  function walk(ops, fn) { (ops || []).forEach(function (o) { fn(o); (o.items || []).forEach(function (it) { walk(it.ops, fn); }); (o.slots || []).forEach(function (s) { s.opts.forEach(function (x) { if (x.re) fn(x.re); }); }); }); }
  S.walk = walk;
  /* 이 화에 쓰이는 그림 id 전부(나오는 순서) */
  S.epArt = function (n) {
    var ep = S.ep(n), out = [], seen = {};
    function add(id) { if (id && !seen[id] && S.D.art[id]) { seen[id] = 1; out.push(id); } }
    walk(ep.ops, function (o) {
      if (o.op === 'bg' && o.a[0] !== 'black') add(S.bgArt(o.a[0]));
      if (o.op === 'say' && o.ex !== 'off') add(S.whoArt(o.who, o.ex));
      if (o.op === 'prop' || o.op === 'inspect') S.propArt(o.a ? o.a[0] : o.id).forEach(add);
      if (o.op === 'toy') ((S.toyArt && S.toyArt[o.a[0]]) || []).forEach(add);
    });
    return out;
  };
  /* 앞의 몇 장은 기다리고 나머지는 뒤에서 두 장씩 받는다. onp(0~1) */
  S.preload = function (n, onp) {
    var ids = S.epArt(n), first = ids.slice(0, 5), rest = ids.slice(5), k = 0;
    function lane() { var id = rest.shift(); return id ? S.img(id).then(lane) : null; }
    return Promise.all(first.map(function (id) { return S.img(id).then(function () { k++; if (onp) onp(k / first.length); }); })).then(function () { lane(); lane(); });
  };

  /* ── 호텔 시계 ──
     값은 '그날 0시부터의 초'(자정 뒤는 86400 을 넘는다). 2화의 (딸깍)부터 벽시계는 진짜의 7/6 배로 간다: H = P + 7/6 (R − P), P = 22:50.
     화면 시계는 연이 로비 시계에 물려 놓아서 같이 빨라진다. 6화에서 손으로 되돌리면 진짜 시각(mode 'real')이 된다. */
  var PIV = 22 * 3600 + 50 * 60, FAST = 7 / 6;
  var C = { on: false, rate: 1, mode: 'wall', v0: PIV, t0: 0, cap: Infinity, paused: true, lagFix: null };
  function pnow() { return performance.now() / 1000; }
  function val() { var v = C.paused ? C.v0 : C.v0 + (pnow() - C.t0) * C.rate; return v > C.cap ? C.cap : v; }
  function rebase() { C.v0 = val(); C.t0 = pnow(); }
  S.clock = {
    PIV: PIV, FAST: FAST,
    now: val,
    rate: function () { return C.rate; },
    mode: function () { return C.mode; },
    on: function (b) { if (b != null) { C.on = !!b; MYS.bus.emit('s1:clock', {}); } return C.on; },
    set: function (v, cap) { C.v0 = v; C.t0 = pnow(); C.cap = cap == null ? Infinity : Math.max(v, cap); MYS.bus.emit('s1:clock', { jump: 1 }); },
    setRate: function (r) { rebase(); C.rate = r; MYS.bus.emit('s1:clock', { rate: r }); },
    setMode: function (m) { C.mode = m; MYS.bus.emit('s1:clock', { jump: 1 }); },
    setCap: function (c) { rebase(); C.cap = c == null ? Infinity : c; },
    pause: function () { if (C.paused) return; C.v0 = val(); C.paused = true; },
    resume: function () { if (!C.paused) return; C.paused = false; C.t0 = pnow(); },
    paused: function () { return C.paused; },
    /* 진짜 시각 ↔ 벽시계 */
    toReal: function (h) { return h <= PIV ? h : PIV + (h - PIV) / FAST; },
    toWall: function (r) { return r <= PIV ? r : PIV + (r - PIV) * FAST; },
    /* 지금 벽이 가리키는 시각. 손잡이를 되돌린 뒤에는 앞선 만큼 고정 */
    wall: function () { if (C.mode === 'wall') return val(); return C.lagFix == null ? S.clock.toWall(val()) : val() + C.lagFix; },
    freezeLag: function () { C.lagFix = S.clock.toWall(val()) - val(); return C.lagFix; },
    setLag: function (x) { C.lagFix = x; },
    lag: function () { return C.lagFix != null ? C.lagFix : S.clock.toWall(C.mode === 'wall' ? S.clock.toReal(val()) : val()) - (C.mode === 'wall' ? S.clock.toReal(val()) : val()); },
    fmt: function (v, sec) { v = Math.floor(v + 1e-6); v = ((v % 86400) + 86400) % 86400; var h = Math.floor(v / 3600), m = Math.floor(v / 60) % 60, s = v % 60; return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m + (sec === false ? '' : ':' + (s < 10 ? '0' : '') + s); },
    dur: function (ms) { var s = Math.max(0, Math.round(ms / 1000)), m = Math.floor(s / 60); return m ? S.L(m + '분 ' + (s % 60) + '초', m + 'm ' + (s % 60) + 's') : S.L(s + '초', s + 's'); }
  };

  /* ── 놀이 시간(화면이 보이고 멈추지 않은 동안) ── */
  var T = { ms: 0, t: 0, run: false };
  S.timer = {
    start: function (ms) { T.ms = ms || 0; T.t = performance.now(); T.run = true; },
    ms: function () { return T.ms + (T.run ? performance.now() - T.t : 0); },
    pause: function () { if (T.run) { T.ms += performance.now() - T.t; T.run = false; } },
    resume: function () { if (!T.run) { T.t = performance.now(); T.run = true; } }
  };

  /* ── 기다림: 취소할 수 있는 시간. S.gen 이 바뀌면(나가기·새 화) 끝나지 않는다 ── */
  S.gen = 0;
  S.wait = function (ms) { var g = S.gen; return new Promise(function (ok) { setTimeout(function () { if (g === S.gen) ok(); }, S.fast ? Math.min(ms, 30) : S.quick ? ms * 0.34 : ms); }); };
  S.guard = function (fn) { var g = S.gen; return function () { if (g === S.gen) return fn.apply(null, arguments); }; };
  S.fast = false;
  S.quick = false;      // 이미 푼 화를 다시 볼 때의 '빨리 넘기기'(65 의 ≫ 단추)

  /* ── 시계 얼굴(여러 곳이 같이 쓴다): 빈 판 위에 바늘만. SVG 문자열 ── */
  S.hands = function (v, o) {
    o = o || {}; var s = v % 60, m = (v / 60) % 60, h = (v / 3600) % 12, ink = o.ink || '#1a1c2e', sec = o.sec === false ? '' : '<line x1="50" y1="61" x2="50" y2="15" stroke="' + (o.red || '#c23b2a') + '" stroke-width="1.5" stroke-linecap="round" transform="rotate(' + (Math.floor(s + 1e-6) * 6) + ' 50 50)"/>';
    return '<line x1="50" y1="55" x2="50" y2="28" stroke="' + ink + '" stroke-width="5" stroke-linecap="round" transform="rotate(' + (h * 30) + ' 50 50)"/><line x1="50" y1="56" x2="50" y2="14" stroke="' + ink + '" stroke-width="3.2" stroke-linecap="round" transform="rotate(' + (m * 6) + ' 50 50)"/>' + sec + '<circle cx="50" cy="50" r="3.4" fill="' + ink + '"/>';
  };
  S.ticks = function (o) {
    o = o || {}; var out = '', i, big;
    for (i = 0; i < 12; i++) { big = i % 3 === 0; out += '<line x1="50" y1="' + (big ? 5 : 6) + '" x2="50" y2="' + (big ? 13 : 10.5) + '" stroke="' + (o.ink || '#1a1c2e') + '" stroke-width="' + (big ? 2.6 : 1.4) + '" stroke-linecap="round" transform="rotate(' + (i * 30) + ' 50 50)"/>'; }
    return out;
  };
  S.faceSvg = function (v, o) { o = o || {}; return '<svg class="s1-face" viewBox="0 0 100 100" aria-hidden="true">' + (o.plate === false ? '' : '<circle cx="50" cy="50" r="47" fill="' + (o.paper || '#f4ead2') + '" stroke="' + (o.rim || '#b98a3a') + '" stroke-width="' + (o.rimw || 5) + '"/>') + S.ticks(o) + '<g class="h">' + S.hands(v, o) + '</g></svg>'; };

  MYS.mods.add('s1.core');
})();
