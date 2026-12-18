/* 그룹 미스터리 — views: 라우터 · 스테이지(3인칭) · 평면도 (ENGINE.md §6 views).
   - 스테이지·평면 함수는 round.variants 를 받지 않는다(원칙 10): 가림막 표식은 변형 구분 없는 하나.
   - 좌표·크기는 geom.json·assets.json 에서만 읽는다(여기에 좌표를 박지 않는다).
   - 1인칭(31 pano · 32 zoom · 33 closeup · 34 camera · 35 ambient)은 같은 V._ (views 내부 공용)로 이어진다. */
(function () {
  'use strict';
  var MYS = window.MYS; if (!MYS || !MYS.__core) return;
  var V = MYS.views = MYS.views || {};
  var U = V._ = V._ || {};
  var el = MYS.ui.el;
  function T(k, v) { return MYS.i18n.t(k, v); }
  function C() { return MYS.data.case; }
  function G() { return MYS.data.geom; }
  function S() { return MYS.state; }
  var NS = 'http://www.w3.org/2000/svg';

  /* ───────── 공용 도우미 (다른 views 파일이 U 로 쓴다) ───────── */
  var PATHS = {
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.2 2"/>',
    scope: '<path d="M4 9l11-4 2 5-11 4z"/><path d="M17 10l3 1M10 14l-3 7M12 14l3 7M11 14v7"/>',
    chest: '<rect x="4" y="10" width="16" height="9" rx="1"/><path d="M4 10a8 5 0 0 1 16 0M12 12v3"/>',
    mag: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5.5 5.5"/>',
    drop: '<path d="M12 3.5c3 4 6 7 6 10.5a6 6 0 0 1-12 0C6 10.5 9 7.5 12 3.5z"/>',
    foot: '<path d="M8 4c2 0 3 2 3 4.5S10 13 8 13 5 11 5 8.5 6 4 8 4zM16 11c2 0 3 2 3 4.5S18 20 16 20s-3-2-3-4.5 1-4.5 3-4.5z"/>',
    rain: '<path d="M7 5l-2 6M12 4l-2 6M17 6l-2 6M9 14l-2 6M15 15l-2 6"/>',
    eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    back: '<path d="M14 5l-7 7 7 7M7 12h13"/>',
    left: '<path d="M14 6l-6 6 6 6"/>',
    right: '<path d="M10 6l6 6-6 6"/>',
    cam: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.6"/>',
    plus: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5.5 5.5M10.5 8v5M8 10.5h5"/>',
    minus: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5.5 5.5M8 10.5h5"/>',
    stand: '<circle cx="12" cy="6" r="2.6"/><path d="M12 9v7M8 12h8M12 16l-3 5M12 16l3 5"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    book: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M8 4v16M11 9h5"/>'
  };
  U.icon = function (name, size) {
    var s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', size || 20); s.setAttribute('height', size || 20);
    s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '2');
    s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round'); s.setAttribute('aria-hidden', 'true');
    s.innerHTML = PATHS[name] || '';
    return s;
  };
  U.el = el; U.T = T; U.C = C; U.G = G;
  /* 저사양 기기: 코어 4개 이하 또는 메모리 2GB 이하. 앰비언트(비)의 다시 그리기 빈도를 낮춘다 */
  U.lowEnd = (function () { try { return (navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 4) || (navigator.deviceMemory > 0 && navigator.deviceMemory <= 2); } catch (e) { return false; } })();
  /* 개발 전용 추적(?dev=1): 장면 전환 순서를 남겨 레이스를 눈으로 본다. MYS.dev.trace 에 최근 200줄 */
  U.trace = function (what, data) {
    if (!MYS.dev.on) return;
    var a = MYS.dev.trace || (MYS.dev.trace = []);
    a.push(Math.round(performance.now()) + ' ' + what + (data == null ? '' : ' ' + (typeof data === 'string' ? data : JSON.stringify(data))));
    if (a.length > 200) a.shift();
  };
  U.castOf = function (id) { var r = null; (C().cast || []).forEach(function (c) { if (c.id === id) r = c; }); return r; };
  U.binColor = { S: '#6fb7d6', T: '#b9a2f5', toby: '#f2b441' };
  U.assetByState = function (state) {
    var r = null; ((MYS.data.plan && MYS.data.plan.items) || []).forEach(function (it) { if (it.state === state && !r) r = it.id; });
    return r;
  };
  /* 그림 하나 — img 의 src 를 바로 쓰고, 실패하면 로더가 만든 자리표시 캔버스로 바꾼다 */
  U.imgFor = function (id, cls) {
    var u = MYS.assets.url(id), im = el('img', { class: cls || '', alt: '', draggable: 'false' });
    if (u) { im.src = u; im.addEventListener('error', function () { MYS.assets.load(id).then(function (r) { if (r && r.img && r.img.nodeType === 1 && r.img.tagName === 'CANVAS' && im.parentNode) { r.img.className = im.className; im.parentNode.replaceChild(r.img, im); } }); }); }
    return im;
  };
  U.face = function (id, size) {
    var d = el('span', { class: 'fc', style: { width: size + 'px', height: size + 'px' } });
    var c = U.castOf(id), pid = null;
    if (c) pid = c.portrait.calm; else if (id === 'toby') pid = C().witness.portrait;
    d.appendChild(document.createTextNode(T('name.' + id).slice(0, 1)));
    if (pid && MYS.assets.url(pid)) {
      var im = el('img', { alt: '', draggable: 'false' }); im.addEventListener('load', function () { d.textContent = ''; d.appendChild(im); });
      im.src = MYS.assets.url(pid);
    }
    return d;
  };
  U.hasCard = function (id) { return S().cards.some(function (c) { return c.id === id; }); };
  /* 단서 발견: 이벤트를 보내고, core 가 카드를 안 만들었으면 addCard 가 받는다(중복은 addCard 가 막는다) */
  U.found = function (id, via, extra) {
    var p = { id: id, via: via }; if (extra) Object.keys(extra).forEach(function (k) { p[k] = extra[k]; });
    var had = U.hasCard(id);
    MYS.bus.emit('evidence:found', p);
    if (!U.hasCard(id) && S().addCard) { var c = { id: id }; if (extra && extra.hide) c.hide = extra.hide; c.via = via; S().addCard(c); }
    return !had;
  };
  /* 사진 한 장을 눈 칩·자리에서 읽기 쉬운 방식으로 */
  U.rec = function (id) { return MYS.assets.rec(id); };
  U.dpr = function () { return MYS.ui.dpr(); };

  U.clamp = MYS.util.clamp;
  U.reduce = function () { return MYS.ui.reduceMotion(); };
  U.raf = function (fn) { return window.requestAnimationFrame(fn); };
  U.ease = function (x) { return x < .5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2; };


  /* ───────── 순수 배치 (DOM 없음) ─────────
     시험(tests/views-geom.test.mjs)이 이 울타리 안만 잘라 같은 함수를 부른다. 크기 상수는 없다 — 모든 크기는 assets.json(w,h) · geom.zoom 에서 온다.
     좌표 규약: 그림 픽셀(image px) → 화면 CSS px 는 s = 화면 px / 그림 px 한 가지 배율뿐. */
  /*mys-layout:start*/
  var LAY = U.lay = {
    VIS_DEG: 12,       /* 폰에서 확대 창이 한눈에 보여 주는 가로 시야각(°). 그림 크기가 아니라 각도 */
    /* 상자 안에 비율을 지키며 넣기 → { w, h, left, top }(상자 좌표). rw·rh 가 없으면 상자 전체 */
    fit: function (rw, rh, bw, bh, padX, padY) {
      var aw = Math.max(1, bw - 2 * padX), ah = Math.max(1, bh - 2 * padY);
      if (!(rw > 0 && rh > 0)) return { w: Math.round(aw), h: Math.round(ah), left: Math.round(padX), top: Math.round(padY) };
      var k = Math.min(aw / rw, ah / rh), w = Math.round(rw * k), h = Math.round(rh * k);
      return { w: w, h: h, left: Math.round((bw - w) / 2), top: Math.round((bh - h) / 2) };
    },
    /* 클로즈업·정지 그림 상자: 한 변이 side 인 정사각 안에 그림 비율 그대로(자르지 않는다) */
    aspectBox: function (rw, rh, side) {
      if (!(rw > 0 && rh > 0)) return { w: side, h: side };
      var k = side / Math.max(rw, rh);
      return { w: Math.round(rw * k), h: Math.round(rh * k) };
    },
    /* 확대 창: 보이는 배율. 화면 폭 W 에 그림 가로 몇 px 를 넣는가 = min(전체, VIS_DEG × ppd) — 전체 보기면 그림 전체 */
    zoomScale: function (g, W, whole) {
      var iw = g.px[0], vis = whole ? iw : Math.min(iw, LAY.VIS_DEG * (g.ppd || 30));
      return W / vis;
    },
    /* 확대 창: 그림이 화면보다 작으면 가운데, 크면 중심(cx,cy)을 따라가되 가장자리 밖으로 안 나가게 */
    zoomOrigin: function (g, W, H, cx, cy, s) {
      var iw = g.px[0] * s, ih = g.px[1] * s;
      var ox = W / 2 - cx * s, oy = H / 2 - cy * s;
      function cl(v, a, b) { return Math.max(a, Math.min(b, v)); }
      return { x: iw <= W ? (W - iw) / 2 : cl(ox, W - iw, 0), y: ih <= H ? (H - ih) / 2 : cl(oy, H - ih, 0) };
    },
    /* 확대 창의 모든 것을 한 번에: 그림 사각형 · 가로대 줄 · 그림자 · 사람 윤곽 · 머리 눈금 줄(전부 화면 CSS px) */
    zoomPlace: function (g, W, H, cx, cy, whole, K) {
      var s = LAY.zoomScale(g, W, whole), o = LAY.zoomOrigin(g, W, H, cx, cy, s);
      var out = { s: s, ox: o.x, oy: o.y, img: { x: o.x, y: o.y, w: g.px[0] * s, h: g.px[1] * s }, crossY: o.y + g.crossbar.y * s, sil: {}, shadow: null };
      Object.keys(g.sil || {}).forEach(function (p) {
        var q = g.sil[p], r = q.rect;
        out.sil[p] = { x: o.x + r[0] * s, y: o.y + r[1] * s, w: r[2] * s, h: r[3] * s, headY: o.y + q.headY * s, headRow: q.headY - r[1] };
      });
      var sh = K && g.shadow && g.shadow[K];
      if (sh) out.shadow = { x: o.x + sh.rect[0] * s, y: o.y + sh.rect[1] * s, w: sh.rect[2] * s, h: sh.rect[3] * s };
      /* 화면 한가운데가 가리키는 그림 픽셀(사진 크롭·시험용) */
      out.src = { x0: -o.x / s, y0: -o.y / s, x1: (W - o.x) / s, y1: (H - o.y) / s };
      return out;
    },
    ov: function (a, b) { var x = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), y = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y); return x > 0 && y > 0 ? x * y : 0; },
    /* 표식 이름표: 아래·위·오른쪽·왼쪽 중 겹침이 가장 적은 곳. m = {x,y}(표식 중심, 장면 좌표), sz = {w,h}(이름표),
       box = 그림 사각형, avoid = [{x,y,w,h,k}] k: 'zone'(토스트 구역 — 절대 안 됨) · 'tok'(토큰) · 'lbl'(다른 이름표) · 'dot'(다른 표식 점) */
    labelPlace: function (m, sz, box, avoid) {
      var rad = 12, W = sz.w, H = sz.h, c = [], n = 0;
      /* 후보: 네 방향 × 맞춤(가운데·왼 끝·오른 끝 / 가운데·위 끝·아래 끝) × 거리 네 단계. 앞쪽(아래 가운데 가까이)일수록 선호 */
      [6, 16, 30, 48].forEach(function (gap) {
        [['b', 0], ['t', 0], ['r', 0], ['l', 0], ['b', -1], ['b', 1], ['t', -1], ['t', 1], ['r', -1], ['r', 1], ['l', -1], ['l', 1]].forEach(function (d) {
          var side = d[0], al = d[1], x, y;
          if (side === 'b' || side === 't') {
            y = side === 'b' ? m.y + rad + gap : m.y - rad - gap - H;
            x = al === 0 ? m.x - W / 2 : al < 0 ? m.x - 14 : m.x + 14 - W;
          } else {
            x = side === 'r' ? m.x + rad + gap : m.x - rad - gap - W;
            y = al === 0 ? m.y - H / 2 : al < 0 ? m.y - 6 : m.y + 6 - H;
          }
          c.push({ side: side, x: x, y: y, pen: n++ * 0.05 + gap * 0.01 });
        });
      });
      /* 가까운 곳이 모두 막힌 빽빽한 경우를 위한 먼 후보: 표식 둘레 고리(반지름 3단계 × 12방향). 벌점이 커서 정말 막혔을 때만 뽑힌다 */
      [56, 80, 108].forEach(function (rr) {
        for (var a = 0; a < 12; a++) c.push({ side: 'o', x: m.x + Math.cos(a * Math.PI / 6) * rr - W / 2, y: m.y + Math.sin(a * Math.PI / 6) * rr - H / 2, pen: 3 + rr * 0.02 });
      });
      var WT = { zone: 4000, tok: 600, lbl: 800, dot: 3 }, best = null;
      c.forEach(function (q) {
        /* 상자 밖으로 나간 만큼 벌점(밀어 넣지 않는다 — 밀면 점을 가린다) */
        var out = Math.max(0, box.x + 2 - q.x) + Math.max(0, q.x + W - (box.x + box.w - 2)) + Math.max(0, box.y + 2 - q.y) + Math.max(0, q.y + H - (box.y + box.h - 2));
        var r = { x: q.x, y: q.y, w: W, h: H }, sc = q.pen + out * 30000;
        avoid.forEach(function (a) { var o = LAY.ov(r, a); if (o > 0) sc += o * (WT[a.k] || 100) + (a.k === 'dot' ? 0 : 2000); });   /* 닿기만 해도 큰 벌점(스치는 겹침도 안 된다) */
        sc += LAY.ov(r, { x: m.x - rad, y: m.y - rad, w: rad * 2, h: rad * 2 }) * 5000;   /* 자기 점을 가리면 안 된다 */
        if (!best || sc < best.sc) best = { side: q.side, x: q.x, y: q.y, sc: sc };
      });
      return best;
    },
    /* 여럿을 한꺼번에: 놓는 순서에 따라 결과가 달라지므로 정해진 순서 + 결정적 섞기 여러 번을 해 보고 벌점 합이 가장 작은 배치를 쓴다.
       items = [{ id, m, sz }] → { id: { side, x, y } } (놓은 이름표는 다음 이름표의 'lbl' 장애물) */
    labelPlaceAll: function (items, box, avoid, tries) {
      var best = null, seed = 12345;
      function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
      for (var t = 0; t < (tries || 24); t++) {
        var ord = items.slice();
        if (t) for (var i = ord.length - 1; i > 0; i--) { var j = Math.floor(rnd() * (i + 1)), x = ord[i]; ord[i] = ord[j]; ord[j] = x; }
        var obs = avoid.slice(), out = {}, total = 0;
        ord.forEach(function (it) {
          var r = LAY.labelPlace(it.m, it.sz, box, obs.filter(function (a) { return !(a.k === 'dot' && a.id === it.id); }));
          out[it.id] = r; total += r.sc; obs.push({ x: r.x, y: r.y, w: it.sz.w, h: it.sz.h, k: 'lbl' });
        });
        if (!best || total < best.total) best = { total: total, out: out };
        if (best.total < 1) break;
      }
      return best.out;
    },
    /* 가장자리 평균색 → CSS 세로 그라데이션(그림 위·아래 빈 띠가 그림의 연장처럼 보이게). top·bot = [r,g,b] */
    edgeGradient: function (top, bot, boxTop, boxH, sceneH) {
      function c(a) { return 'rgb(' + a[0] + ',' + a[1] + ',' + a[2] + ')'; }
      var y0 = Math.round(boxTop), y1 = Math.round(boxTop + boxH);
      return 'linear-gradient(180deg,' + c(top) + ' 0,' + c(top) + ' ' + y0 + 'px,' + c(bot) + ' ' + y1 + 'px,' + c(bot) + ' ' + Math.round(sceneH) + 'px)';
    },
    /* 스테이지 표식 누르기. 손가락에서 각 표식 점 중심까지의 거리 d(CSS px)와 막이 여부(blk)만 받는다.
       - 막이(점선 상자, 설명만 보여 주는 장식)는 24px 안에 자리·단서가 하나라도 있으면 진다.
       - 24px 안에 둘 이상이고 가장 가까운 것이 둘째보다 10px 이상 가깝지 않으면 찍어 맞히지 않고 고르게 한다(최대 3개).
       - 그 밖에는 가장 가까운 것(자리·단서가 없으면 30px 안의 막이)이 받는다. 결과 i/set 은 list 의 인덱스. */
    TAP: { near: 24, reach: 30, ambig: 10, maxSet: 3, narrow: 480 },
    tapPick: function (list) {
      var T = LAY.TAP, idx = list.map(function (_, i) { return i; }).sort(function (a, b) { return list[a].d - list[b].d; });
      var near = idx.filter(function (i) { return !list[i].blk && list[i].d <= T.near; });
      if (near.length >= 2 && list[near[1]].d - list[near[0]].d < T.ambig) {
        return { kind: 'choose', set: near.filter(function (i) { return list[i].d < list[near[0]].d + T.ambig; }).slice(0, T.maxSet) };
      }
      if (near.length) return { kind: 'one', i: near[0] };
      var reach = idx.filter(function (i) { return list[i].d <= T.reach; });
      return reach.length ? { kind: 'one', i: reach[0] } : { kind: 'none' };
    },
    /* 사진 썸네일 한 변(px) = min(320, 160 × 화면 밀도 올림), 최소 160 */
    thumbPx: function (dpr) { var d = +dpr || 1; return Math.max(160, Math.min(320, Math.ceil(160 * d))); },
    /* 판이 좁으면(<480px) 막이 표식을 그리지 않는다 */
    narrowBoard: function (w) { return w < LAY.TAP.narrow; }
  };
  /*mys-layout:end*/

  /* ───────── 상태 ───────── */
  var st = U.st = {
    inited: false, view: 'stage', scene: 'stage', board: 'stage', spot: null, eye: null, glideTimer: 0, gliding: false, busy: false,
    visited: {}, glow: {}, info: {}, hotMap: {}, boards: {}, markers: {}, tokens: {}, vis: false, capTimer: 0, groupP: {}
  };
  var scenes = U.scenes = {};

  /* 자리 종류: 파노가 있는 자리(말 자리·토비) · 탐정 1인칭 정지(숨김) · 클로즈업(유리 조각 …) */
  function indexSpots() {
    var c = C(), info = {}, hot = {};
    function sp(id) { return info[id] || (info[id] = { id: id }); }
    (c.slots || []).forEach(function (s) { var i = sp(s.spot); i.pano = true; i.slot = s.id; });
    sp(c.witness.spot).pano = true; sp(c.witness.spot).toby = true;
    (c.hides || []).forEach(function (h) { sp(h.spot).still = h.id; hot[h.id] = { spot: h.spot, kind: 'still', id: h.id }; });
    (c.evidence || []).forEach(function (e) {
      if (e.from === 'closeup' && e.spot) { sp(e.spot).closeup = e.id; hot[e.id.replace(/^ev\./, '')] = { spot: e.spot, kind: 'closeup', id: e.id }; }
    });
    st.info = info; st.hotMap = hot;
  }
  U.spotInfo = function (id) { return st.info[id] || null; };
  U.hasSpot = function (id) { var g = G(); return !!(id && g.stage.spots[id]); };

  /* ───────── 레이아웃 ───────── */
  /* 스테이지 장면이 숨겨져 있으면(1인칭·확대 중) 폭이 0 이라 레이아웃이 통째로 건너뛰어졌다 — 폰을 돌리거나 창 폭이 바뀌어도 시야 창이 옛 크기(360)로 남아 단추가 화면 밖으로 나갔다(시험 6.3).
     숨겨져 있으면 루트 크기에서 위·아래 바를 뺀 값으로 같은 상자를 계산한다. */
  function sceneBox(e) {
    var r = e.getBoundingClientRect();
    if (r.width) return { w: r.width, h: r.height };
    var root = MYS.ui.root(); if (!root) return { w: 0, h: 0 };
    var rr = root.getBoundingClientRect(), cs = getComputedStyle(root);
    var bt = parseFloat(cs.getPropertyValue('--mys-bar-top')) || 44, bb = parseFloat(cs.getPropertyValue('--mys-bar-bot')) || 72;
    return { w: rr.width, h: Math.max(0, rr.height - bt - bb) };
  }
  U.sceneBox = function () { return sceneBox(scenes.stage); };
  /* 판(스테이지·평면)을 장면에 비율대로 넣는다. 크기는 assets.json 의 w·h 에서만 온다(기본값은 기록이 없을 때의 마지막 수단).
     스테이지는 좌우·위아래 여백 없이 꽉 채워 그림이 화면 가장자리까지 이어지고, 남는 위·아래 띠는 backdrop 이 그림 가장자리 색으로 잇는다. */
  var LAST_RESORT = { stage: { w: 900, h: 1300 }, plan: { w: 680, h: 900 } };   /* assets.json 에도 geom 에도 없을 때만 */
  function fitBoard(kind) {
    var b = st.boards[kind]; if (!b) return;
    var box = sceneBox(scenes.stage); if (!box.w) return;
    var id = b.dataset.asset, gp = G()[kind] && G()[kind].px, r = MYS.assets.rec(id) || (gp ? { w: gp[0], h: gp[1] } : LAST_RESORT[kind]);
    var pad = kind === 'stage' ? 0 : 8, f = LAY.fit(r.w, r.h, box.w, box.h, pad, pad);
    b.style.width = f.w + 'px'; b.style.height = f.h + 'px';
    b.style.left = f.left + 'px'; b.style.top = f.top + 'px';
    b._w = f.w; b._h = f.h; b._t = f.top; b._l = f.left;
    b.classList.toggle('mys-v-narrow', LAY.narrowBoard(f.w));   /* 좁은 판에서는 막이 표식을 그리지 않는다(그림에 병풍·걸이 지도가 그대로 보이고 평면이 표시한다) */
    if (kind === st.board) backdrop();
  }
  /* ───────── 장면 배경: 그림 위·아래 가장자리 평균색으로 이은 세로 그라데이션 ─────────
     그림 위쪽 3%·아래쪽 3% 띠를 작은 캔버스(16×1)에 줄여 평균을 읽는다. 결과는 숫자로 캐시한다(캔버스는 쓰고 버린다 → 브라우저가 캔버스를 버려도 잃을 것이 없다).
     읽은 값이 전부 투명(0)이면 캔버스를 잃은 것이라 캐시하지 않고 다음에 다시 읽는다. */
  var edgeCache = {};
  function sampleEdges(img) {
    var iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height; if (!iw || !ih) return null;
    var band = Math.max(1, Math.round(ih * 0.03)), out = {};
    try {
      var cv = document.createElement('canvas'); cv.width = 16; cv.height = 1;
      var g = cv.getContext('2d', { willReadFrequently: true }); if (!g) return null;
      g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
      ['top', 'bot'].forEach(function (k) {
        g.clearRect(0, 0, 16, 1);
        g.drawImage(img, 0, k === 'top' ? 0 : ih - band, iw, band, 0, 0, 16, 1);
        var d = g.getImageData(0, 0, 16, 1).data, r = 0, gg = 0, b = 0, n = 0;
        for (var i = 0; i < 16; i++) { if (d[i * 4 + 3] < 8) continue; r += d[i * 4]; gg += d[i * 4 + 1]; b += d[i * 4 + 2]; n++; }
        if (!n) throw new Error('lost');
        out[k] = [Math.round(r / n), Math.round(gg / n), Math.round(b / n)];
      });
      cv.width = 1;
    } catch (e) { return null; }
    return out;
  }
  function backdrop() {
    var b = st.boards[st.board]; if (!b || !scenes.stage || !b._h) return;
    var id = b.dataset.asset, e = edgeCache[id];
    if (!e) {
      var im = b.querySelector('img.mys-v-bg');
      if (im && im.complete && im.naturalWidth) { e = sampleEdges(im); if (e) edgeCache[id] = e; }
      if (!e && im && !im._edgeHook) { im._edgeHook = 1; im.addEventListener('load', function () { backdrop(); }); }
    }
    var bx = sceneBox(scenes.stage);
    if (!e) { scenes.stage.style.background = ''; return; }
    scenes.stage.style.background = LAY.edgeGradient(e.top, e.bot, b._t, b._h, bx.h);
    if (!MYS.dev.edge) MYS.dev.edge = {};
    MYS.dev.edge[id] = e;
  }
  /* 캔버스·그림이 사라졌다 돌아온 뒤(탭 복귀)에도 다시 읽을 수 있게 */
  U.backdrop = function (forget) { if (forget) edgeCache = {}; backdrop(); };
  /* 첫 사람 시점 뷰 크기. 위·아래 바 사이 공간을 거의 다 쓴다: 폭 = 장면 폭(PC 는 FP_MAXW 로 제한), 높이 = 남은 높이(셔터·눈 칩 줄을 뺀 값).
     너무 키 큰 화면에서는 높이를 폭의 FP_MAXAR 배로 자르고 가운데에 둔다(세로 시야가 파노 띠 +45..-65° 를 넘지 않게).
     PC 폭 제한은 원본 해상도 때문이다 — 가로 시야 75° 를 그대로 두고 폭만 키우면 파노(실제 폭/360 px/°)를 확대해서 보게 되어 흐려지고 확대 단추가 의미를 잃는다.
     확대 창(--mys-zh)도 같은 폭을 쓰되 높이는 남는 공간 전부(위 줄·트레이 높이를 뺀 값). */
  var FP_MAXW = 500, FP_MAXAR = 1.4, FP_CTL = 146, FP_MINH = 220;
  function layoutFP() {
    var box = sceneBox(scenes.stage), root = MYS.ui.root(); if (!box.w) return;
    var ctlH = FP_CTL, ctl = V.camera && V.camera.ctlEl && V.camera.ctlEl();
    if (ctl && ctl.offsetHeight > 60) ctlH = ctl.offsetHeight;
    var vw = Math.round(Math.min(box.w, FP_MAXW));
    var vh = Math.round(Math.max(FP_MINH, Math.min(box.h - ctlH, vw * FP_MAXAR)));
    root.style.setProperty('--mys-vw', vw + 'px');
    root.style.setProperty('--mys-vh', vh + 'px');
    root.style.setProperty('--mys-vf', vw + 'px');
    root.style.setProperty('--mys-zh', Math.round(Math.max(200, Math.min(box.h - 76 - 84 - 6, vw * FP_MAXAR))) + 'px');
    U.csPx = Math.round(Math.max(220, Math.min(box.w, box.h - 150)));
    root.style.setProperty('--mys-cs', U.csPx + 'px');
    U.vfPx = vw; U.vhPx = vh;
  }
  U.thumbPx = function () { return LAY.thumbPx(window.devicePixelRatio); };
  U.layout = function () {
    U.pickClose();
    layoutFP(); fitBoard('stage'); fitBoard('plan'); placeAll(); refreshMarkers();
    if (V.pano && V.pano.resize) V.pano.resize();
    if (V.zoomWindow && V.zoomWindow._resize) V.zoomWindow._resize();
    if (V.closeup && V.closeup.relayout) V.closeup.relayout();
  };

  /* ───────── 스테이지·평면 만들기 ───────── */
  var START_DV = { stage: 0.07, plan: 0.08 };
  function startPos(kind) {
    var g = G()[kind], s = g.start || (function () { var c = g.spots[C().witness.spot] || { u: .2, v: .8 }; return { u: c.u, v: Math.min(.97, c.v + START_DV[kind]) }; })();
    return { u: s.u, v: s.v };
  }
  function posOf(kind, spot) { var g = G()[kind]; var s = spot && g.spots[spot]; return s ? { u: s.u, v: s.v } : startPos(kind); }
  function pct(x) { return (Math.round(x * 10000) / 100) + '%'; }
  function place(node, p) { node.style.left = pct(p.u); node.style.top = pct(p.v); }

  var TOKEN_SVG = '<svg viewBox="0 0 36 50" aria-hidden="true">' +
    '<ellipse cx="18" cy="45" rx="11" ry="3.4" fill="rgba(5,6,14,.55)"/>' +
    '<path d="M9 44c0-12 2-21 9-21s9 9 9 21z" fill="#25305a" stroke="#0d0f1c" stroke-width="2.4" stroke-linejoin="round"/>' +
    '<path d="M13.5 31l4.5 6 4.5-6" fill="none" stroke="#f1e7d0" stroke-width="1.6" stroke-linejoin="round" opacity=".8"/>' +
    '<circle cx="18" cy="17" r="7.4" fill="#f1e7d0" stroke="#0d0f1c" stroke-width="2.4"/>' +
    '<path d="M10.4 15.5c.6-6 4-9.5 7.6-9.5s7 3.5 7.6 9.5c-3.4-2.2-12-2.2-15.2 0z" fill="#141627" stroke="#0d0f1c" stroke-width="1.8" stroke-linejoin="round"/>' +
    '<path d="M8.4 16.6c3-2.8 16.2-2.8 19.2 0" fill="none" stroke="#0d0f1c" stroke-width="3" stroke-linecap="round"/>' +
    '<path d="M11 13.4c4-1.6 10-1.6 14 0" fill="none" stroke="#f2b441" stroke-width="1.3" stroke-linecap="round"/>' +
    '<g class="lamp"><circle cx="28.5" cy="34.5" r="6.5" fill="#f2b441" opacity=".28"/><rect x="26" y="32" width="5" height="6.4" rx="1.2" fill="#f2b441" stroke="#0d0f1c" stroke-width="1.5"/></g></svg>';
  var BLK_SVG = '<svg viewBox="0 0 22 30" aria-hidden="true"><rect x="2.5" y="3" width="17" height="24" rx="2" fill="rgba(37,48,90,.55)" stroke="#f1e7d0" stroke-width="2" stroke-dasharray="4 3"/>' +
    '<path d="M11 3v24M6 9h0M16 9h0" stroke="#f1e7d0" stroke-width="1.4" opacity=".55"/></svg>';


  /* ───────── 표식 누르기 판정 · 고르기 창 ───────── */
  function tapList(board, x, y) {
    var out = [];
    [].forEach.call(board.querySelectorAll('.mys-v-spot,.mys-v-hot,.mys-v-blk'), function (b) {
      if (b.disabled) return;
      var r = b.getBoundingClientRect(); if (!r.width) return;
      out.push({ el: b, blk: b.classList.contains('mys-v-blk'), d: Math.hypot(x - (r.left + r.width / 2), y - (r.top + r.height / 2)) });
    });
    return out.sort(function (a, c) { return a.d - c.d; });
  }
  /* → {kind:'none'} | {kind:'one', el} | {kind:'choose', set:[{el,d}…]} — 판정은 순수 함수 LAY.tapPick */
  U.tapResolve = function (board, x, y) {
    var all = tapList(board, x, y), r = LAY.tapPick(all);
    if (r.kind === 'one') return { kind: 'one', el: all[r.i].el };
    if (r.kind === 'choose') return { kind: 'choose', set: r.set.map(function (i) { return all[i]; }) };
    return { kind: 'none' };
  };
  var pick = { box: null, off: null };
  U.pickClose = function () {
    if (!pick.box) return;
    pick.box.remove(); pick.box = null;
    if (pick.off) { pick.off(); pick.off = null; }
  };
  U.pickOpen = function () { return !!pick.box; };
  function labelOfMark(b) { return b.getAttribute('aria-label') || ''; }
  U.pickShow = function (board, set, ev) {
    U.pickClose();
    var br = board.getBoundingClientRect(), bw = br.width, bh = br.height;
    var box = el('div', { class: 'mys-v-pick', role: 'group', 'aria-label': T('v.pick') });
    box.style.maxWidth = Math.max(120, bw - 16) + 'px';
    set.forEach(function (t, i) {
      var b = el('button', { type: 'button', class: 'mys-v-pickb', 'data-i': String(i) }, [el('span', { text: labelOfMark(t.el) })]);
      b.addEventListener('click', function () { var target = t.el; U.pickClose(); target.click(); });
      box.appendChild(b);
    });
    board.appendChild(box); pick.box = box;
    var w = box.offsetWidth, h = box.offsetHeight, x = ev.clientX - br.left, y = ev.clientY - br.top;
    var left = Math.max(8, Math.min(bw - w - 8, x - w / 2));
    var top = y + 22 + h <= bh - 8 ? y + 22 : Math.max(8, y - 22 - h);
    box.style.left = Math.round(left) + 'px'; box.style.top = Math.round(top) + 'px';
    function onDown(e) { if (!box.contains(e.target)) U.pickClose(); }
    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); U.pickClose(); return; }
      var k = e.key, bs = [].slice.call(box.querySelectorAll('button')), i = bs.indexOf(document.activeElement);
      if (k === 'ArrowDown' || k === 'ArrowRight') { e.preventDefault(); bs[(i + 1) % bs.length].focus(); }
      else if (k === 'ArrowUp' || k === 'ArrowLeft') { e.preventDefault(); bs[(i - 1 + bs.length) % bs.length].focus(); }
      else if (k === 'Tab') { e.preventDefault(); bs[(i + (e.shiftKey ? -1 : 1) + bs.length) % bs.length].focus(); }
    }
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    pick.off = function () { window.removeEventListener('pointerdown', onDown, true); window.removeEventListener('keydown', onKey, true); };
    var f = box.querySelector('button'); if (f) { try { f.focus({ preventScroll: true }); } catch (x2) {} }
    if (MYS.dev.on) U.trace('pick ' + set.map(function (t) { return t.el.dataset.spot || t.el.dataset.hot || t.el.dataset.mk; }).join('|'));
  };

  function spotName(id) { return T('v.spot.' + id); }
  function buildBoard(kind) {
    var g = G()[kind], assetId = U.assetByState(kind === 'stage' ? 'stage' : 'plan');
    var board = el('div', { class: 'mys-v-board', 'data-board': kind, 'data-asset': assetId || '' });
    board.appendChild(U.imgFor(assetId, 'mys-v-bg'));
    if (kind === 'plan') {
      /* 위에서만 읽히는 흔적: 평면에서만 보이고, 평면을 열 때 천천히 떠오른다 */
      ['puddle', 'prints'].forEach(function (state, i) {
        var id = U.assetByState(state); if (!id) return;
        var im = U.imgFor(id, 'mys-v-ov' + (i ? ' late' : '')); im.dataset.ov = state; board.appendChild(im);
      });
    }
    var mk = st.markers[kind] = {};
    Object.keys(g.spots).forEach(function (id) {
      var info = st.info[id] || {};
      var b = el('button', { type: 'button', class: 'mys-v-spot', 'data-spot': id, 'aria-label': spotName(id) });
      var dot = el('span', { class: 'dot' });
      var glyph = info.toby ? 'clock' : info.still === 'scope' ? 'scope' : info.still === 'chest' ? 'chest' : (!info.pano && info.closeup) ? 'mag' : info.pano ? 'eye' : null;
      if (glyph) dot.appendChild(U.icon(glyph, 14));
      b.appendChild(dot); b.appendChild(el('span', { class: 'pulse' }));
      b.appendChild(el('span', { class: 'mys-v-lbl', text: spotName(id), hidden: true }));
      place(b, g.spots[id]);
      b.addEventListener('click', function () { onSpotTap(id); });
      board.appendChild(b); mk[id] = b;
    });
    if (kind === 'stage') {
      Object.keys(g.markers || {}).forEach(function (k) {
        if (!/^blocker\./.test(k)) return;
        var b = el('button', { type: 'button', class: 'mys-v-blk', 'data-mk': k, 'aria-label': T('v.blocker') });
        b.innerHTML = BLK_SVG; place(b, g.markers[k]);
        b.addEventListener('click', function () { caption(kind, g.markers[k], null, 'v.blocker'); });
        board.appendChild(b);
      });
    }
    var hot = st.hotItems[kind] = {};
    Object.keys(g.hot || {}).forEach(function (k) {
      var spec = hotSpec(kind, k), b = el('button', { type: 'button', class: 'mys-v-hot', 'data-hot': k, 'aria-label': spec.label });
      var dot = el('span', { class: 'dot' }); dot.appendChild(U.icon(spec.icon, 16)); b.appendChild(dot);
      place(b, g.hot[k]); b.addEventListener('click', function () { spec.tap(); });
      board.appendChild(b); hot[k] = b;
    });
    /* 표식 44px 터치 상자가 서로 겹친다(점 사이 15~24px). 브라우저가 고른 단추 대신 손가락에서 점 중심이 가장 가까운 표식이 받는다(U.tapResolve).
       막이(점선 상자)는 설명만 보여 주는 장식이라 24px 안에 자리·단서가 하나라도 있으면 지고, 좁은 판(<480px)에서는 아예 그리지 않는다.
       24px 안에 둘 이상이 있고 가장 가까운 것이 둘째보다 10px 이상 가깝지 않으면 찍어 맞히지 않고 작은 고르기 창을 낸다. 키보드(detail 0)는 그대로. */
    var rerouting = false;
    board.addEventListener('click', function (e) {
      if (rerouting || !e.detail) return;
      if (e.target && e.target.closest && e.target.closest('.mys-v-pick')) return;
      var rs = U.tapResolve(board, e.clientX, e.clientY);
      if (rs.kind === 'none') { U.pickClose(); return; }
      var tgt = e.target && e.target.closest && e.target.closest('.mys-v-spot,.mys-v-hot,.mys-v-blk');
      if (rs.kind === 'one' && tgt === rs.el) return;
      e.stopPropagation(); e.preventDefault();
      if (rs.kind === 'choose') { U.pickShow(board, rs.set, e); return; }
      U.pickClose();
      rerouting = true; try { rs.el.click(); } finally { rerouting = false; }
    }, true);
    var tok = el('div', { class: 'mys-v-token', 'aria-hidden': 'true' }); tok.innerHTML = TOKEN_SVG;
    board.appendChild(tok); st.tokens[kind] = tok;
    scenes.stage.appendChild(board); st.boards[kind] = board;
    return board;
  }
  st.hotItems = {};

  /* 단서 아이콘(스테이지: 클로즈업·정지 / 평면: 웅덩이·발자국) */
  function hotSpec(kind, k) {
    if (kind === 'stage') {
      var h = st.hotMap[k] || { spot: null };
      return {
        icon: h.kind === 'still' ? (k === 'scope' ? 'scope' : 'chest') : 'mag',
        label: T('v.hot.' + k),
        tap: function () {
          var open = function () { if (h.kind === 'still') V.closeup.openStill(h.id); else V.closeup.open(h.id); };
          if (st.spot === h.spot && !st.gliding) open(); else V.stand(h.spot, { glide: true, then: open });
        }
      };
    }
    var ev = { puddle: 'ev.puddle', puddle2: 'ev.puddle', prints_start: 'ev.prints', prints_end: 'ev.prints' }[k];
    return {
      icon: ev === 'ev.prints' ? 'foot' : k === 'rain' ? 'rain' : 'drop',
      label: T(ev === 'ev.prints' ? 'v.hot.prints' : k === 'rain' ? 'v.rain' : 'v.hot.puddle'),
      tap: function () {
        var p = G().plan.hot[k];
        if (!ev) { caption('plan', p, null, 'v.rain'); return; }
        U.found(ev, 'plan'); markHot(); caption('plan', p, ev, ev + '.l');
      }
    };
  }
  function markHot() {
    ['stage', 'plan'].forEach(function (kind) {
      var hot = st.hotItems[kind] || {};
      Object.keys(hot).forEach(function (k) {
        var done = false;
        if (kind === 'plan') done = U.hasCard({ puddle: 'ev.puddle', puddle2: 'ev.puddle', prints_start: 'ev.prints', prints_end: 'ev.prints' }[k] || '-');
        else { var h = st.hotMap[k]; done = !!h && U.hasCard(h.kind === 'still' ? 'ev.' + h.id : h.id); }
        hot[k].classList.toggle('done', done);
      });
    });
  }
  U.markHot = markHot;

  /* 말풍선 한 줄(자리·단서를 눌렀을 때) */
  function caption(kind, p, titleKey, lineKey) {
    var board = st.boards[kind]; if (!board) return;
    clearTimeout(st.capTimer); [].forEach.call(board.querySelectorAll('.mys-v-cap'), function (n) { n.remove(); });
    var node = el('div', { class: 'mys-v-cap', role: 'status' });
    if (titleKey) node.appendChild(el('b', { text: T(titleKey) }));
    node.appendChild(document.createTextNode(T(lineKey)));
    node.style.left = Math.max(26, Math.min(74, p.u * 100)) + '%'; node.style.top = 'calc(' + pct(p.v) + ' - 26px)';
    board.appendChild(node);
    st.capTimer = setTimeout(function () { node.remove(); }, 3200);
  }
  function clearCap() { clearTimeout(st.capTimer); [].forEach.call(document.querySelectorAll('.mys-v-cap'), function (n) { n.remove(); }); }

  /* 토큰·표식 배치 */
  function setTokenPos(pos) {   /* pos = {stage:{u,v}, plan:{u,v}} */
    ['stage', 'plan'].forEach(function (k) { if (st.tokens[k]) place(st.tokens[k], pos[k]); });
  }
  function posBoth(spot) { return { stage: posOf('stage', spot), plan: posOf('plan', spot) }; }
  function placeAll() { setTokenPos(st.cur || posBoth(st.spot)); }
  function refreshMarkers() {
    ['stage', 'plan'].forEach(function (k) {
      var mk = st.markers[k] || {};
      Object.keys(mk).forEach(function (id) {
        var b = mk[id], cur = id === st.spot;
        b.classList.toggle('cur', cur); b.classList.toggle('glow', !!st.glow[id] && st.glow[id] > Date.now());
        var l = b.querySelector('.mys-v-lbl'); if (l) l.hidden = !((cur && !st.gliding) || st.lblAll);
      });
      placeLabels(k);
    });
  }
  U.refreshMarkers = refreshMarkers;
  /* 표식 이름표 배치: 판 안에서만, 위쪽 토스트 구역(장면 위 LBL_ZONE px)·토큰·다른 이름표를 피해 아래→위→오른쪽→왼쪽 중 고른다(U.lay.labelPlace) */
  var LBL_ZONE = 76;
  function placeLabels(kind) {
    var b = st.boards[kind], mk = st.markers[kind], g = G()[kind]; if (!b || !mk || b.hidden || !b._w) return;
    var sb = sceneBox(scenes.stage), box = { x: 0, y: 0, w: b._w, h: b._h };
    var avoid = [{ x: -(b._l || 0) - 50, y: -(b._t || 0) - 50, w: sb.w + 100, h: LBL_ZONE + 50, k: 'zone' }];
    var cur = st.cur && st.cur[kind], tok = st.tokens[kind];
    if (cur && tok && !tok.hidden) avoid.push({ x: cur.u * b._w - 18, y: cur.v * b._h - 42, w: 36, h: 50, k: 'tok' });
    var ids = Object.keys(mk).filter(function (id) { var l = mk[id].querySelector('.mys-v-lbl'); return l && !l.hidden; });
    ids.sort(function (a, c) { return (g.spots[a].v - g.spots[c].v) || (g.spots[a].u - g.spots[c].u); });
    Object.keys(g.spots).forEach(function (id) { avoid.push({ x: g.spots[id].u * b._w - 11, y: g.spots[id].v * b._h - 11, w: 22, h: 22, k: 'dot', id: id }); });
    ['hot', 'markers'].forEach(function (grp) { Object.keys(g[grp] || {}).forEach(function (k) { var q = g[grp][k]; if (q && q.u != null) avoid.push({ x: q.u * b._w - 14, y: q.v * b._h - 14, w: 28, h: 28, k: 'dot' }); }); });
    var items = [];
    ids.forEach(function (id) {
      var l = mk[id].querySelector('.mys-v-lbl'), p = g.spots[id], sz = { w: l.offsetWidth, h: l.offsetHeight };
      if (sz.w) items.push({ id: id, m: { x: p.u * b._w, y: p.v * b._h }, sz: sz });
    });
    var res = LAY.labelPlaceAll(items, box, avoid);
    if (MYS.dev.on) st.lblDbg = { kind: kind, items: items, avoid: avoid, box: box, res: res };
    items.forEach(function (it) {
      var l = mk[it.id].querySelector('.mys-v-lbl'), r = res[it.id];
      l.style.left = Math.round(r.x - (it.m.x - 22)) + 'px'; l.style.top = Math.round(r.y - (it.m.y - 22)) + 'px'; l.setAttribute('data-side', r.side);
    });
  }
  U.placeLabels = placeLabels; U.lblDbg = function () { return st.lblDbg || null; };
  /* 시험 전용(?dev=1): 모든 표식의 이름표를 한꺼번에 켜 본다 */
  U.labelsAll = function (on) { if (!MYS.dev.on) return; st.lblAll = !!on; refreshMarkers(); };
  U.glow = function (spot) {
    st.glow[spot] = Date.now() + 8000; refreshMarkers();
    setTimeout(refreshMarkers, 8100);
  };

  /* ───────── 이동(직선 미끄럼 350ms) ───────── */
  function glide(toSpot, anim, done) {
    var from = st.cur || posBoth(st.spot), to = posBoth(toSpot);
    clearTimeout(st.glideTimer); if (st.glideRaf) { cancelAnimationFrame(st.glideRaf); st.glideRaf = 0; }
    clearCap(); U.pickClose();
    var dist = Math.abs(from.stage.u - to.stage.u) + Math.abs(from.stage.v - to.stage.v);
    var dur = (!anim || U.reduce() || dist < 0.002) ? 0 : 350;
    st.gliding = true; st.targetSpot = toSpot; refreshMarkers();
    function fin() {
      st.cur = to; setTokenPos(to); st.gliding = false; st.spot = toSpot; st.visited[toSpot] = 1;
      Object.keys(st.tokens).forEach(function (k) { st.tokens[k].classList.remove('walk'); });
      S().setAt({ spot: toSpot }); refreshMarkers(); U.trace('arrive ' + toSpot);
      MYS.bus.emit('spot:arrive', { spot: toSpot });
      if (done) done();
    }
    if (!dur) { st.glideTimer = setTimeout(fin, 16); return; }
    Object.keys(st.tokens).forEach(function (k) { st.tokens[k].classList.add('walk'); });
    var t0 = performance.now();
    (function step(now) {
      var x = Math.min(1, (now - t0) / dur), e = U.ease(x);
      var cur = {
        stage: { u: from.stage.u + (to.stage.u - from.stage.u) * e, v: from.stage.v + (to.stage.v - from.stage.v) * e },
        plan: { u: from.plan.u + (to.plan.u - from.plan.u) * e, v: from.plan.v + (to.plan.v - from.plan.v) * e }
      };
      st.cur = cur; setTokenPos(cur);
      if (x < 1) st.glideRaf = requestAnimationFrame(step); else { st.glideRaf = 0; fin(); }
    })(t0);
  }

  /* ───────── 자리 누르기 ───────── */
  function onSpotTap(id) {
    if (st.gliding || st.busy) { U.trace('spot tap ignored ' + id + ' gliding=' + st.gliding + ' busy=' + st.busy); return; }
    U.trace('spot tap ' + id);
    if (id === st.spot) { if (V.canLook(id)) V.stand(id, { look: true }); return; }
    V.stand(id, { glide: true });
  }
  V.canLook = function (id) { var i = st.info[id]; return !!(i && (i.pano || i.still || i.closeup)); };

  /* 자리로 가는 순간, 그 자리에서 열릴 파노 한 장(+가림막 레이어 두 변형 전부)만 받는다. 다른 눈높이·다른 자리는 파노 쪽 미리받기(31-pano)가 맡는다 */
  function warmSpot(spot, eye) {
    var i = st.info[spot]; if (!i || !i.pano) return;
    var info = U.panoFor ? U.panoFor(spot, eye || defaultEye(spot)) : null;
    if (info && info.panoId) MYS.assets.load(MYS.assets.panoSet(info.panoId), { prio: 3 });
  }
  U.warm = warmSpot;

  /* ───────── 장면 전환 ───────── */
  function showScene(name, o) {
    o = o || {};
    var order = ['stage', 'pano', 'zoom', 'closeup'], map = scenes;
    var prev = st.scene; st.scene = name; U.trace('scene ' + prev + '>' + name);
    var target = map[name];
    if (target.hidden) { target.hidden = false; target.classList.add('pre'); void target.offsetWidth; }
    target.classList.remove('pre');
    order.forEach(function (n) {
      if (n === name || !map[n]) return;
      if (n === 'pano' && name === 'zoom') return;     /* 확대 창 아래에 파노를 그대로 둔다 */
      var s = map[n]; if (s.hidden) return;
      s.classList.add('pre');
      setTimeout(function () { if (st.scene !== n && !(n === 'pano' && st.scene === 'zoom')) { s.hidden = true; s.classList.remove('pre'); U.trace('hide ' + n + ' (scene=' + st.scene + ')'); } }, o.quick ? 0 : 420);
    });
    return prev;
  }
  U.showScene = showScene;

  function boardOrigin(kind, spot) {
    var b = st.boards[kind], p = posOf(kind, spot);
    b.style.setProperty('--ox', pct(p.u)); b.style.setProperty('--oy', pct(p.v));
  }
  /* 스테이지 → 1인칭: 0.4초 확대 다이브 */
  U.diveIn = function (spot) {
    var kind = st.board; boardOrigin(kind, spot);
    var b = st.boards[kind]; b.classList.add('dive');
    setTimeout(function () { if (st.scene !== 'stage') { b.classList.add('nt'); b.classList.remove('dive'); void b.offsetWidth; b.classList.remove('nt'); } }, 450);
  };
  /* 1인칭 → 스테이지: 확대된 채 보이다가 풀린다 */
  U.diveOut = function (spot) {
    var kind = st.board, b = st.boards[kind]; boardOrigin(kind, spot);
    b.classList.add('nt', 'dive'); void b.offsetWidth; b.classList.remove('nt'); void b.offsetWidth; b.classList.remove('dive');
  };

  /* 보드 전환(스테이지 ↔ 평면) */
  function setBoard(kind) {
    if (st.board === kind) return;
    var from = st.boards[st.board], to = st.boards[kind];
    st.board = kind; clearCap(); backdrop();
    from.classList.add('off'); to.hidden = false; to.classList.add('off'); void to.offsetWidth; to.classList.remove('off');
    setTimeout(function () { if (st.board !== kind) { from.hidden = true; } else { /* 이미 돌아온 경우 */ } }, 280);
    var ovs = st.boards.plan.querySelectorAll('.mys-v-ov');
    [].forEach.call(ovs, function (o) { o.classList.toggle('on', kind === 'plan'); });
    refreshMarkers();
  }

  function setView(v) {
    var prev = st.view; st.view = v;
    S().setAt({ view: v, spot: st.spot, eye: st.eye });
    U.trace('view ' + prev + '>' + v + ' spot=' + st.spot);
    if (prev !== v) MYS.bus.emit('view:changed', { view: v, spot: st.spot, eye: st.eye, prev: prev });
  }
  U.setView = setView;
  U.setEyeState = function (eye) { st.eye = eye; S().setAt({ eye: eye }); };

  /* ───────── 공개 API ───────── */
  V.current = function () { return { view: st.view, spot: st.spot, eye: st.eye }; };
  V.look = function () { return V.pano && V.pano.look ? V.pano.look() : { yaw: S().at.yaw, pitch: S().at.pitch, target: null, inFrame: false }; };

  /* 1인칭에서 스테이지로(보드는 stage|plan) */
  function backToBoard(kind, o) {
    o = o || {};
    var fromFP = st.view === 'pano' || st.view === 'zoom' || st.view === 'closeup' || st.view === 'still';
    if (V.zoomWindow && V.zoomWindow.isOpen()) V.zoomWindow.close(true);
    if (fromFP) {
      if (st.view === 'pano' || st.view === 'zoom') V.pano.close();
      if (st.view === 'closeup' || st.view === 'still') V.closeup.close(true);
      if (kind === 'plan') { st.boards.plan.hidden = false; st.boards.stage.hidden = true; st.board = 'plan'; [].forEach.call(st.boards.plan.querySelectorAll('.mys-v-ov'), function (x) { x.classList.add('on'); }); }
      else if (st.board === 'plan') { st.boards.stage.hidden = false; st.boards.plan.hidden = true; st.board = 'stage'; }
      showScene('stage'); U.diveOut(st.spot);
    } else setBoard(kind);
    setView(kind);
    refreshMarkers();
    return true;
  }

  V.show = function (name, o) {
    o = o || {};
    if (!st.inited || !MYS.state.round) return false;
    if (name === 'stage' || name === 'plan') return backToBoard(name, o);
    if (name === 'pano') {
      var sp = o.spot || st.spot; if (!sp || !V.canPano(sp)) return false;
      return V.stand(sp, { look: true, eye: o.eye, yaw: o.yaw, pitch: o.pitch, from: o.from, glide: o.glide });
    }
    if (name === 'zoom') {
      var ws = C().witness.spot;
      if (st.view === 'pano' && st.spot === ws) { V.zoomWindow.open(); return true; }
      return V.stand(ws, { look: true, eye: 'toby', then: function () { V.zoomWindow.open(); } });
    }
    if (name === 'closeup' || name === 'still') {
      var id = o.id || o.spot; if (!id) return false;
      if (st.hotMap[id] || /^ev\./.test(id)) {
        var key = id.replace(/^ev\./, ''), h = st.hotMap[key];
        if (!h) return false;
        var open = function () { if (h.kind === 'still') V.closeup.openStill(h.id); else V.closeup.open(h.id); };
        if (st.spot === h.spot) open(); else V.stand(h.spot, { glide: true, then: open });
        return true;
      }
    }
    return false;
  };
  V.canPano = function (spot) { var i = st.info[spot]; return !!(i && i.pano); };

  /* 서서 보기: 자리로 가고(미끄럼), look 이면 1인칭으로 */
  V.stand = function (spotId, o) {
    o = o || {};
    if (!st.inited || !V.hasSpotId(spotId)) return false;
    var look = !!o.look, fp = st.view === 'pano' || st.view === 'zoom' || st.view === 'closeup' || st.view === 'still';
    warmSpot(spotId, o.eye);
    function after() { if (o.then) o.then(); }
    function lookHere() {
      var i = st.info[spotId] || {};
      if (i.pano) {
        var eye = o.eye || defaultEye(spotId);
        V.pano.open({ spot: spotId, eye: eye, yaw: o.yaw, pitch: o.pitch, from: o.from, fromView: fp ? 'fp' : 'stage' });
        after();
      } else if (i.still) { V.closeup.openStill(i.still); after(); }
      else if (i.closeup) { V.closeup.open(i.closeup); after(); }
      else { setView('stage'); after(); }
    }
    /* 이미 그 자리 */
    if (spotId === st.spot && !st.gliding) {
      if (!look) { if (fp) backToBoard('stage'); after(); return true; }
      if (st.view === 'pano' && (V.canPano(spotId))) {
        if (o.eye) V.setEye(o.eye);
        if (o.yaw != null || o.from) V.pano.lookAtTarget(null, o);
        after(); return true;
      }
      lookHere(); return true;
    }
    if (fp) {
      /* 1인칭 → 다른 자리: 스테이지를 거치지 않고 토큰만 옮겨 둔다(말 목록에서 바로 건너뛰기) */
      if (V.zoomWindow && V.zoomWindow.isOpen()) V.zoomWindow.close(true);
      if (look) {
        st.cur = posBoth(spotId); st.spot = spotId; st.visited[spotId] = 1; setTokenPos(st.cur); S().setAt({ spot: spotId });
        refreshMarkers(); MYS.bus.emit('spot:arrive', { spot: spotId });
        if (st.view === 'closeup' || st.view === 'still') V.closeup.close(true);
        lookHere(); return true;
      }
      backToBoard('stage');
    }
    if (st.view === 'plan' || st.view === 'stage' || fp) {
      glide(spotId, o.glide !== false, function () { if (look) lookHere(); else after(); });
    }
    return true;
  };
  V.hasSpotId = function (id) { return U.hasSpot(id); };
  function defaultEye(spot) {
    var i = st.info[spot] || {};
    if (i.toby) return 'toby';
    var cur = st.eye, c = cur && U.castOf(cur);
    if (c) return cur;
    var r = S().round, first = (C().cast || [])[0];
    return first ? first.id : null;
  }
  U.defaultEye = defaultEye;

  V.setEye = function (eyeId) { return V.pano && V.pano.setEye ? V.pano.setEye(eyeId) : false; };
  V.lookAt = function (yaw, pitch) { if (V.pano && V.pano.lookAt) V.pano.lookAt(yaw, pitch); };
  V.lookAtTarget = function (slotId) { if (V.pano && V.pano.lookAtTarget) V.pano.lookAtTarget(slotId); };
  V.hit = function (name) { return MYS.dev.where(name); };

  /* ───────── 초기화 ───────── */
  V.init = function (rootEl) {
    if (st.inited) return;
    var c = C(), g = G(); if (!c || !g) return;
    indexSpots();
    scenes.stage = el('div', { class: 'mys-v-scene mys-v-stagescene mys-v-fade', hidden: true });
    scenes.pano = el('div', { class: 'mys-v-scene mys-v-pscene mys-v-fade', hidden: true });
    scenes.zoom = el('div', { class: 'mys-v-scene mys-v-zscene mys-v-fade', hidden: true });
    scenes.closeup = el('div', { class: 'mys-v-scene mys-v-cscene mys-v-fade', hidden: true });
    MYS.ui.layer('stage').appendChild(scenes.stage);
    MYS.ui.layer('pano').appendChild(scenes.pano);
    MYS.ui.layer('pano').appendChild(scenes.zoom);
    MYS.ui.layer('pano').appendChild(scenes.closeup);
    MYS.ui.layer('ambient');
    buildBoard('stage'); buildBoard('plan');
    if (V.ambient && V.ambient.stageInit) V.ambient.stageInit(scenes.stage);
    st.boards.plan.hidden = true;
    if (V.pano && V.pano.build) V.pano.build(scenes.pano);
    if (V.zoomWindow && V.zoomWindow.build) V.zoomWindow.build(scenes.zoom);
    if (V.closeup && V.closeup.build) V.closeup.build(scenes.closeup);
    Object.keys(g.stage.spots).forEach(function (id) {
      MYS.dev.reg('spot.' + id, function () { var b = (st.markers[st.board] || {})[id]; return st.scene === 'stage' && !st.boards[st.board].hidden ? b : null; });
    });
    Object.keys(g.stage.hot || {}).forEach(function (k) { MYS.dev.reg('hot.' + k, function () { return st.scene === 'stage' && st.board === 'stage' ? (st.hotItems.stage || {})[k] : null; }); });
    Object.keys(g.plan.hot || {}).forEach(function (k) { MYS.dev.reg('plan.' + k, function () { return st.scene === 'stage' && st.board === 'plan' ? (st.hotItems.plan || {})[k] : null; }); });
    Object.keys(g.stage.markers || {}).forEach(function (k) { MYS.dev.reg(k.replace(/^blocker\./, 'blk.'), function () { var b = scenes.stage.querySelector('.mys-v-blk[data-mk="' + k + '"]'); return b && b.getBoundingClientRect().width ? b : null; }); });
    [0, 1, 2].forEach(function (i) { MYS.dev.reg('pick.' + i, function () { return pick.box ? pick.box.querySelectorAll('button')[i] || null : null; }); });
    MYS.dev.reg('pick.box', function () { return pick.box; });
    MYS.dev.reg('token', function () { return st.tokens[st.board]; });
    st.inited = true;
    if (MYS.dev.on) document.addEventListener('click', function (e) { var t = e.target, n = t && t.closest ? t.closest('.mys') : null; U.trace('click ' + (n ? (t.className && t.className.baseVal != null ? t.className.baseVal : t.className || t.tagName) : 'OUTSIDE:' + (t && (t.className || t.tagName)))); }, true);
    st.cur = posBoth(null); setTokenPos(st.cur);
    if (window.ResizeObserver) new ResizeObserver(function () { U.layout(); }).observe(rootEl);
    window.addEventListener('resize', function () { U.layout(); });
    document.addEventListener('visibilitychange', function () { if (V.pano && V.pano.visibility) V.pano.visibility(!document.hidden); });
    refreshMarkers(); markHot();
  };

  /* 판 시작: 처음 모습으로(토큰은 문 쪽 시작점, 스테이지) */
  function reset(resumed) {
    if (!st.inited) return;
    if (V.pano && V.pano.close) V.pano.close(true);
    if (V.zoomWindow && V.zoomWindow.isOpen && V.zoomWindow.isOpen()) V.zoomWindow.close(true);
    if (V.closeup && V.closeup.close) V.closeup.close(true);
    if (V.pano && V.pano.forgetRound) V.pano.forgetRound();
    st.spot = null; st.eye = null; st.cur = posBoth(null); st.visited = {}; st.glow = {}; st.groupP = {}; st.board = 'stage';
    st.boards.stage.hidden = false; st.boards.plan.hidden = true; st.boards.stage.classList.remove('dive', 'off'); st.boards.plan.classList.remove('dive', 'off');
    [].forEach.call(st.boards.plan.querySelectorAll('.mys-v-ov'), function (o) { o.classList.remove('on'); });
    setTokenPos(st.cur); refreshMarkers(); markHot(); clearCap();
    st.view = 'stage'; st.scene = 'stage';
    Object.keys(scenes).forEach(function (k) { scenes[k].hidden = k !== 'stage'; scenes[k].classList.remove('pre'); });
    U.layout();
  }
  function restore() {
    var at = S().at || {}, spot = at.spot;
    if (spot && U.hasSpot(spot)) { st.spot = spot; st.cur = posBoth(spot); st.visited[spot] = 1; setTokenPos(st.cur); S().setAt({ spot: spot }); }
    refreshMarkers(); markHot();
    if (at.eye) st.eye = at.eye;
    if (at.view === 'plan') { backToBoard('plan'); return; }
    if (at.view === 'pano' && spot && V.canPano(spot)) { warmSpot(spot, at.eye); V.pano.open({ spot: spot, eye: at.eye || defaultEye(spot), yaw: at.yaw, pitch: at.pitch, fromView: 'stage', quick: true, keepYaw: true }); return; }
    if (at.view === 'zoom' && spot && V.canPano(spot)) { warmSpot(spot, 'toby'); V.pano.open({ spot: spot, eye: 'toby', quick: true, keepYaw: true, yaw: at.yaw, pitch: at.pitch }); setTimeout(function () { V.zoomWindow.open(true); }, 60); return; }
  }

  MYS.bus.on('round:ready', function (p) {
    if (!st.inited) return;
    var resumed = !!(p && p.resumed);
    reset(resumed);
    U.layout();
    MYS.bus.emit('view:changed', { view: 'stage', spot: null, eye: null, prev: null });
    if (resumed) restore();
    else S().setAt({ view: 'stage', spot: null, eye: null, yaw: 0, pitch: 0, standing: [] });
  });
  MYS.bus.on('phase', function (p) {
    if (!st.inited) return;
    var playing = p.phase === 'investigate' || p.phase === 'accuse';
    var show = p.phase === 'investigate' || p.phase === 'accuse' || p.phase === 'countdown';
    if (scenes.stage) {
      var fresh = st.vis === false && show;
      st.vis = show;
      U.trace('phase ' + p.phase + ' show=' + show);
      if (!show) { scenes.stage.hidden = true; scenes.pano.hidden = true; scenes.zoom.hidden = true; scenes.closeup.hidden = true; if (V.pano.pause) V.pano.pause(true); }
      else {
        if (!scenes[st.scene]) st.scene = 'stage';
        scenes[st.scene].hidden = false; if (st.scene === 'zoom') scenes.pano.hidden = false;
        U.layout(); if (V.pano.pause) V.pano.pause(false);
      }
    }
  });
  MYS.bus.on('view:go', function (p) { if (p) V.show(p.view, p); });
  MYS.bus.on('lang', function () {
    [].forEach.call(document.querySelectorAll('.mys-v-spot'), function (b) { b.setAttribute('aria-label', spotName(b.dataset.spot)); var l = b.querySelector('.mys-v-lbl'); if (l) l.textContent = spotName(b.dataset.spot); });
    refreshMarkers();
    if (V.camera && V.camera.relabel) V.camera.relabel();
  });
  MYS.bus.on('card:added', function () { markHot(); });
  MYS.bus.on('hint:shown', function (p) {
    if (!p) return;
    [].concat(p.fx || []).forEach(function (f) {
      if (typeof f !== 'string') return;
      var m = /^glow:(.+)$/.exec(f);
      if (m) {
        if (m[1] === 'plan') { st.glow.__plan = Date.now() + 8000; [].forEach.call(st.boards.plan.querySelectorAll('.mys-v-hot'), function (h) { h.classList.add('glow'); setTimeout(function () { h.classList.remove('glow'); }, 8000); }); }
        else if (U.hasSpot(m[1])) U.glow(m[1]);
        return;
      }
      m = /^eye:(.+)$/.exec(f);
      if (m && m[1] !== 'talker' && st.view === 'pano') V.setEye(m[1]);
    });
  });
  MYS.mods.add('views');
})();
