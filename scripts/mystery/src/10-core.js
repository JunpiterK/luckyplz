/* 그룹 미스터리 — core: 네임스페이스·bus·clock·rng·store·i18n·ui·dev (ENGINE.md §6).
   다른 영역은 이 파일이 만든 MYS 위에 자기 이름(MYS.rules / views / shell / room / entry)만 얹는다. */
(function () {
  'use strict';
  if (window.MYS && window.MYS.__core) return;
  var MYS = window.MYS = window.MYS || {};
  MYS.__core = true;
  MYS.v = 1;

  /* ── 모듈 자기 등록 ── */
  var modSet = {};
  MYS.mods = {
    add: function (n) { modSet[n] = 1; },
    has: function (n) { return !!modSet[n]; },
    list: function () { return Object.keys(modSet); }
  };

  /* ── dev(시험 고리) ── */
  var regs = {};
  MYS.dev = {
    on: /[?&]dev=1(&|$)/.test(location.search),
    errors: [],
    err: function (where, e) {
      var m = where + ': ' + (e && e.stack ? e.stack.split('\n').slice(0, 2).join(' | ') : String(e));
      if (MYS.dev.errors.length < 100) MYS.dev.errors.push(m);
      try { console.error('[mys] ' + m); } catch (_) {}
    },
    log: function () { if (MYS.dev.on) try { console.log.apply(console, ['[mys]'].concat([].slice.call(arguments))); } catch (_) {} },
    reg: function (name, x) { regs[name] = x; },
    el: function (name) { var x = regs[name]; return typeof x === 'function' ? x() : x; },
    where: function (name) {
      var x = regs[name]; if (!x) return null;
      var el = typeof x === 'function' ? x() : x; if (!el) return null;
      if (el.getBoundingClientRect) {
        var r = el.getBoundingClientRect();
        if (!r.width && !r.height) return null;
        var cs = window.getComputedStyle(el);
        if (cs.visibility === 'hidden' || cs.display === 'none') return null;
        return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
      }
      if (typeof el.x === 'number') return el;
      return null;
    },
    names: function () { return Object.keys(regs).filter(function (n) { return MYS.dev.where(n); }); }
  };
  window.addEventListener('error', function (e) { MYS.dev.err('window', e.error || e.message); });
  window.addEventListener('unhandledrejection', function (e) { MYS.dev.err('promise', e.reason); });

  /* ── bus ── */
  var L = {}, ring = [], cnt = {};
  MYS.bus = {
    on: function (name, fn) { (L[name] || (L[name] = [])).push(fn); return function () { MYS.bus.off(name, fn); }; },
    once: function (name, fn) { var off = MYS.bus.on(name, function (p) { off(); fn(p); }); return off; },
    off: function (name, fn) { var a = L[name]; if (!a) return; var i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); },
    emit: function (name, p) {
      ring.push({ t: Date.now(), n: name, p: p }); if (ring.length > 200) ring.shift();
      cnt[name] = (cnt[name] || 0) + 1;
      var a = L[name]; if (!a) return;
      a = a.slice();
      for (var i = 0; i < a.length; i++) { try { a[i](p); } catch (e) { MYS.dev.err('bus:' + name, e); } }
    },
    /* 이름별 누적 발행 수. 링(200개)은 tick 이 4번/초 넘쳐 몇 초 만에 밀려나므로 '정확히 한 번'을 세는 시험은 이쪽을 쓴다 */
    count: function (name) { return cnt[name] || 0; },
    log: function (n) { return ring.slice(-(n || 50)).map(function (r) { var s; try { s = JSON.stringify(r.p); } catch (e) { s = '?'; } return { t: r.t, n: r.n, p: s && s.length > 160 ? s.slice(0, 160) + '…' : s }; }); }
  };

  /* ── clock: 라운드 공용 시간축(솔로 Date.now, 방 room.clock()) ── */
  var clockSrc = null, skew = 0;
  MYS.clock = {
    now: function () { return (clockSrc ? clockSrc() : Date.now()) + skew; },
    wall: function () { return Date.now(); },
    useRoom: function (fn) { clockSrc = typeof fn === 'function' ? fn : null; },
    skew: function (ms) { skew += +ms || 0; return skew; }
  };

  /* ── rng ── */
  var rng = MYS.rng = {
    mulberry32: function (a) {
      a = a >>> 0;
      return function () {
        a = (a + 0x6D2B79F5) | 0;
        var t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    },
    hash: function (str) { var h = 0x811c9dc5; str = String(str); for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); } return h >>> 0; },
    stream: function (seed, xor) { return rng.mulberry32(((seed >>> 0) ^ (xor >>> 0)) >>> 0); },
    int: function (r, n) { return Math.floor(r() * n); },
    pick: function (r, arr) { return arr[Math.floor(r() * arr.length)]; },
    shuffle: function (r, arr) { var a = arr.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(r() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  };

  /* ── store ── */
  function jget(st, k, def) { try { var v = st.getItem(k); return v == null ? def : JSON.parse(v); } catch (e) { return def; } }
  function jset(st, k, v) { try { st.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  function jdel(st, k) { try { st.removeItem(k); } catch (e) {} }
  MYS.store = {
    get: function (k, d) { return jget(window.localStorage, k, d); },
    set: function (k, v) { return jset(window.localStorage, k, v); },
    del: function (k) { jdel(window.localStorage, k); },
    sget: function (k, d) { return jget(window.sessionStorage, k, d); },
    sset: function (k, v) { return jset(window.sessionStorage, k, v); },
    sdel: function (k) { jdel(window.sessionStorage, k); }
  };

  /* ── 데이터(페이지에 인라인된 JSON) ── */
  function J(id) {
    var e = document.getElementById('mys-' + id); if (!e) return null;
    try { return JSON.parse(e.textContent); } catch (err) { MYS.dev.err('data:' + id, err); return null; }
  }
  function freeze(o) { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.keys(o).forEach(function (k) { freeze(o[k]); }); } return o; }
  var caseData = J('case');
  /* 시험용(?dev=1&mt=수사ms,지목추가ms): 판 시간을 줄여 그룹 시험이 몇 분이 아니라 몇십 초에 돈다. dev 가 아니면 읽지 않는다(그룹 시험 담당 추가) */
  if (MYS.dev.on && caseData && caseData.time) {
    var mt = /[?&]mt=(\d+),(\d+)/.exec(location.search);
    if (mt) { caseData.time.investigateMs = +mt[1]; caseData.time.accuseExtraMs = +mt[2]; }
  }
  MYS.data = freeze({
    case: caseData, geom: J('geom'), plan: J('plan'), assets: J('assets'),
    strings: { ko: J('strings-ko') || {}, en: J('strings-en') || {} }
  });

  /* ── i18n ── */
  var lang = 'en';
  function detectLang() {
    var q = /[?&]lang=([a-zA-Z-]+)/.exec(location.search);
    var l = q ? q[1] : '';
    if (!l) { try { l = window.localStorage.getItem('luckyplz_lang') || ''; } catch (e) {} }
    if (!l) l = navigator.languages && navigator.languages[0] || navigator.language || '';      // 언어를 고른 적 없는 사람(링크로 처음 온 친구)은 기기 언어로
    return /^ko/i.test(l) ? 'ko' : 'en';
  }
  lang = detectLang();
  function fmt(s, vars) {
    if (!vars) return s;
    return String(s).replace(/\{(\w+)\}/g, function (m, k) { return vars[k] != null ? vars[k] : m; });
  }
  MYS.i18n = {
    lang: function () { return lang; },
    setLang: function (l) { l = /^ko/i.test(l) ? 'ko' : 'en'; if (l === lang) return; lang = l; MYS.bus.emit('lang', { lang: lang }); }, // <html lang> 은 ko 고정
    has: function (k) { var S = MYS.data.strings; return S[lang][k] != null || S.en[k] != null; },
    fmt: fmt,
    t: function (key, vars) {
      var S = MYS.data.strings, s = S[lang][key];
      if (s == null) s = S.en[key];
      if (s == null) { if (MYS.dev.on) MYS.dev.log('missing string', key); return key; }
      return fmt(s, vars);
    },
    /* 용의자의 말 문장: say.<person> 틀에 자리·대상(주격) 을 끼운다 */
    say: function (personId, slotId) {
      var t = MYS.i18n.t;
      return t('say.' + personId, { place: t('place.' + slotId), tgt: t('tgt.' + slotId + '.subj') });
    },
    apply: function (root) {
      root = root || document;
      [].forEach.call(root.querySelectorAll('[data-i18n]'), function (e) { e.textContent = MYS.i18n.t(e.getAttribute('data-i18n')); });
      [].forEach.call(root.querySelectorAll('[data-i18n-aria]'), function (e) { e.setAttribute('aria-label', MYS.i18n.t(e.getAttribute('data-i18n-aria'))); });
    }
  };

  /* ── ui ── */
  var rootEl = null;
  function root() { return rootEl || (rootEl = document.getElementById('mys')); }
  MYS.ui = {
    el: function (tag, attrs, kids) {
      var e = document.createElement(tag);
      if (attrs) Object.keys(attrs).forEach(function (k) {
        var v = attrs[k]; if (v == null || v === false) return;
        if (k === 'class') e.className = v;
        else if (k === 'text') e.textContent = v;
        else if (k === 'style' && typeof v === 'object') Object.keys(v).forEach(function (s) { if (s.charAt(0) === '-') e.style.setProperty(s, v[s]); else e.style[s] = v[s]; });   /* '--nc' 같은 색 변수는 setProperty 로만 들어간다 */
        else if (k.slice(0, 2) === 'on' && typeof v === 'function') e.addEventListener(k.slice(2), v);
        else e.setAttribute(k, v === true ? '' : v);
      });
      if (kids != null) [].concat(kids).forEach(function (c) { if (c != null) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
      return e;
    },
    $: function (sel, r) { return (r || document).querySelector(sel); },
    $$: function (sel, r) { return [].slice.call((r || document).querySelectorAll(sel)); },
    layer: function (name) {
      var r = root(), e = r && r.querySelector(':scope > .mys-layer[data-layer="' + name + '"]');
      if (!e && r) { e = MYS.ui.el('div', { class: 'mys-layer', 'data-layer': name }); r.appendChild(e); }
      return e;
    },
    isOverlay: function (el) { return !!(el && el.closest && el.closest('.mys-sheet,.mys-modal')); },
    vib: function (ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) {} },
    reduceMotion: function () { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } },
    dpr: function () { return Math.min(2, window.devicePixelRatio || 1); },
    root: root
  };

  /* ── 작은 수학 도우미(영역 공용) ── */
  MYS.util = {
    clamp: function (v, a, b) { return v < a ? a : v > b ? b : v; },
    deg: function (r) { return r * 180 / Math.PI; },
    rad: function (d) { return d * Math.PI / 180; },
    /* 요(−180..180)로 정규화 */
    wrapYaw: function (y) { y = ((y + 180) % 360 + 360) % 360 - 180; return y; },
    yawDiff: function (a, b) { return MYS.util.wrapYaw(a - b); },
    /* 파노 픽셀 ↔ 각(plan.pano: 9px/°, 위 +45) */
    panoX: function (yaw) { var p = MYS.data.plan.pano || { ppd: 9 }; return (yaw + 180) * p.ppd; },
    panoY: function (pitch) { var p = MYS.data.plan.pano || { ppd: 9, pitchTop: 45 }; return (p.pitchTop - pitch) * p.ppd; },
    yawOfX: function (x) { var p = MYS.data.plan.pano || { ppd: 9 }; return x / p.ppd - 180; },
    pitchOfY: function (y) { var p = MYS.data.plan.pano || { ppd: 9, pitchTop: 45 }; return p.pitchTop - y / p.ppd; }
  };
})();
