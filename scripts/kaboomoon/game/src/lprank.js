/* lprank.js — 카붐문의 계급
 * Bronze, Silver, Gold, Platinum, Diamond(각 IV~I) → Master, Grandmaster, Challenger. 한 단계 100점, 한 등급 400점.
 *   - 감춰 두는 배치 경기가 없다. 첫 판이 끝나면 바로 첫 계급이 나온다. 처음 다섯 판은 오르기만 한다.
 *   - Silver·Gold 는 오르는 재미(내려가도 등급은 안 떨어진다), Platinum 부터가 실력이다(0점에서 한 번 버틴 뒤에야 떨어진다).
 *   - 로봇뿐인 판은 0.6배이고 Platinum 까지만 오른다. Diamond 부터는 사람이 있는 방에서만 오른다. 팀전은 0.6배로 같은 계급에 쌓인다.
 *   - 시즌은 진짜 달이다. 보름달 뒤 첫 20:00 UTC(한국 새벽 5시)에 모두 함께 넘어가고, 한 등급 내려앉은 뒤 옛 자리까지는 두 배로 오른다.
 * 서버가 없어서 localStorage 에 둔다. 계산(calc*)은 저장을 건드리지 않는 순수 함수다. 숫자의 근거와 시험은 tests/rank.test.mjs.
 */
(function (global) {
  'use strict';

  var _t = global._t || function (s) { var a = arguments; return String(s).replace(/\{(\d)\}/g, function (m, d) { return a[+d + 1]; }); };

  /* ------------------------------------------------------------ 등급 표 */
  var DIV_RP = 100, DIVS = ['IV', 'III', 'II', 'I'];
  /* divs: 단계 수(0 이면 단계 없음). body 몸통, trim 테두리와 날개, gem 보석 [색상, 채도] */
  var TIERS = [
    { key: 'bronze',      name: 'Bronze',      min: 0,    divs: 4, hue: 24,  body: [20, 60],  trim: [22, 96],  gem: [34, 100] },
    { key: 'silver',      name: 'Silver',      min: 400,  divs: 4, hue: 212, body: [214, 50], trim: [206, 78], gem: [188, 100] },
    { key: 'gold',        name: 'Gold',        min: 800,  divs: 4, hue: 45,  body: [43, 84],  trim: [50, 95],  gem: [32, 100] },
    { key: 'platinum',    name: 'Platinum',    min: 1200, divs: 4, hue: 172, body: [172, 60], trim: [165, 92], gem: [150, 100] },
    { key: 'diamond',     name: 'Diamond',     min: 1600, divs: 4, hue: 205, body: [214, 74], trim: [200, 95], gem: [190, 100] },
    { key: 'master',      name: 'Master',      min: 2000, divs: 0, hue: 284, body: [274, 58], trim: [285, 100], gem: [46, 100] },
    { key: 'grandmaster', name: 'Grandmaster', min: 2400, divs: 0, hue: 352, body: [350, 68], trim: [346, 100], gem: [42, 100] },
    { key: 'challenger',  name: 'Challenger',  min: 2800, divs: 0, hue: 48,  body: [224, 62], trim: [48, 100], gem: [188, 100] }
  ];
  var MASTER_MIN = 2000;

  var START = 340;                     /* 새 사람의 시작 점수(Bronze I). 대개 한두 판이면 Silver 다 */
  var SCALE = 600;                     /* 이만큼 앞서면 이길 확률을 열에 아홉으로 본다 */
  var PLACE_GAMES = 1, FRESH = 5;      /* 첫 판만 지나면 계급이 보인다. 통산 다섯 판까지는 지지 않는다 */
  var K_PLACE = 200, K_BASE = 100, FIN = 20;
  /* 등급마다 [오를 때, 내릴 때] 배율. 위로 갈수록 엄격하다 */
  var ZONE = [[1.3, 0], [1.5, 0.5], [1.3, 0.7], [1.1, 0.9], [1, 1], [1, 1], [1, 1], [1, 1]];
  var BOT_W = 0.6, TEAM_W = 0.6, SOLO_TOP = 1599, RESET_LOW = 400, RESET_DROP = 400, LATE_DAYS = 10;
  var D_MIN = -35, D_MAX = 120;         /* 한 판에 움직일 수 있는 폭 */
  var GUARD_GAMES = 3;                 /* 새 등급에 오른 뒤 지켜 주는 판 수 */
  var LAST_MAX = 10, H2H_MAX = 64, PAST_MAX = 60;
  var BOTS = [445, 600, 770, 890];     /* 네온 규칙(카드·달·색칠)에서 로봇끼리 258판을 겨뤄 잰 값(2026-12-25) */
  var KEY = ((global.LPSITE && global.LPSITE.prefix) ? global.LPSITE.prefix + 'kbm_rank' : 'kbm_rank');
  var BADGE_H = 40;

  var K = global.LPK || null;
  var TAU = Math.PI * 2;
  var hasOwn = Object.prototype.hasOwnProperty;

  /* ------------------------------------------------------------- 작은 도구 */
  function has(o, k) { return hasOwn.call(o, k); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function frac(v) { return v - Math.floor(v); }
  function num(v, d) {
    if (typeof v !== 'number') v = parseFloat(v);
    return (v === v && v !== Infinity && v !== -Infinity) ? v : d;
  }
  function toInt(v, d, lo, hi) { return clamp(Math.round(num(v, d)), lo, hi); }
  /* 객체 열쇠로 써도 안전한 문자열. '__proto__' 는 대입하면 원형이 바뀌므로 피한다. */
  function safeKey(k) {
    k = String(k);
    if (k.length > 48) k = k.slice(0, 48);
    return k === '__proto__' ? '_proto_' : k;
  }
  function mainKey(game) { return safeKey(game === undefined || game === null || game === '' ? 'game' : game); }
  function queueKey(game) { return mainKey(game); }     /* 개인전과 팀전이 한 계급을 쓴다 */

  /* --------------------------------------------------------------- 등급 */
  function tierIndex(rating) {
    var r = num(rating, START), i;
    for (i = TIERS.length - 1; i > 0; i--) if (r >= TIERS[i].min) return i;
    return 0;
  }
  /* 점수 → 등급. div: 'IV'~'I' 또는 '', rp: 화면에 보이는 점수, next: 다음 단계나 등급이 시작하는 점수(맨 위면 null) */
  function tierOf(rating) {
    var r = Math.max(0, num(rating, START)), i = tierIndex(r), T = TIERS[i], d = -1, base = T.min, next, rp;
    if (T.divs) {
      d = clamp(Math.floor((r - T.min) / DIV_RP), 0, T.divs - 1);
      base = T.min + d * DIV_RP; next = base + DIV_RP; rp = r - base;
    } else {
      next = i + 1 < TIERS.length ? TIERS[i + 1].min : null; rp = r - MASTER_MIN;
    }
    return {
      index: i, key: T.key, name: T.name, min: T.min, hue: T.hue, sat: T.trim[1],
      div: d < 0 ? '' : DIVS[d], divIndex: d, step: i * 10 + Math.max(0, d), rp: Math.round(rp),
      base: base, next: next, progress: next === null ? 1 : clamp((r - base) / (next - base), 0, 1)
    };
  }
  function label(rating) { var T = tierOf(rating); return _t(T.name) + (T.div ? ' ' + T.div : ''); }

  /* ---------------------------------------------- 계산(저장과 무관한 순수 함수) */
  function expected(ra, rb) {
    var d = clamp((num(rb, START) - num(ra, START)) / SCALE, -20, 20);   /* 10^d 가 무한대로 넘치지 않게 */
    return 1 / (1 + Math.pow(10, d));
  }
  function kFactor(games) { return num(games, 0) < FRESH ? K_PLACE : K_BASE; }
  function climb(r, x) { return x * ZONE[tierIndex(r)][x > 0 ? 0 : 1]; }
  /* opts.human: 끝까지 남은 다른 사람이 있었나 · opts.back: 지난 시즌 자리(거기까지는 두 배) */
  function weightOf(opts, games) { return (opts && opts.human ? 1 : num(games, 0) < FRESH ? 1 : BOT_W) * (opts && opts.teamPlace ? TEAM_W : 1); }
  /* 0에서 멀어지는 쪽으로 반올림한 뒤 한 판 폭으로 자른다(이길 때와 질 때를 똑같이 다루려고). */
  function capDelta(x) {
    var d;
    if (x !== x) return 0;
    d = x < 0 ? -Math.round(-x) : Math.round(x);
    return clamp(d, D_MIN, D_MAX) + 0;               /* +0: -0 을 0 으로 */
  }
  function teamOf(p) { return (p && p.team !== undefined && p.team !== null && p.team !== '') ? String(p.team) : null; }
  /* 비교에 쓸 순위. 팀이 있고 팀 순위표가 있으면 팀 순위. 알 수 없으면 -1. */
  function placeOf(p, opts) {
    var v = -1, t;
    if (!p) return -1;
    t = teamOf(p);
    if (t !== null && opts && opts.teamPlace && typeof opts.teamPlace === 'object' && has(opts.teamPlace, t)) v = num(opts.teamPlace[t], -1);
    if (!(v > 0)) v = num(p.place, -1);
    return v > 0 ? v : -1;
  }
  function rivalCount(me, field) {
    var mt = teamOf(me), n = 0, i, len = (field && field.length) ? field.length : 0;
    for (i = 0; i < len; i++) if (field[i] && !(mt !== null && teamOf(field[i]) === mt)) n++;
    return n;
  }
  /* 여러 명이 겨룬 한 판의 변화량. 상대 한 명 한 명과 1대1을 한 것으로 보고 평균 낸다. */
  function calcPlacement(rating, games, me, field, opts) {
    var r = num(rating, START), mp = placeOf(me, opts), mt = teamOf(me);
    var sum = 0, cnt = 0, i, o, op, s, d, len = (field && field.length) ? field.length : 0;
    for (i = 0; i < len; i++) {
      o = field[i];
      if (!o || (mt !== null && teamOf(o) === mt)) continue;   /* 같은 편과는 겨루지 않았다 */
      op = placeOf(o, opts);
      s = (mp < 0 || op < 0 || mp === op) ? 0.5 : (mp < op ? 1 : 0);
      sum += s - expected(r, o.rating);
      cnt++;
    }
    if (!cnt) return 0;
    sum = climb(r, kFactor(games) * weightOf(opts, games) * sum / cnt);
    if (sum > 0 && opts && r < num(opts.back, 0)) sum *= 2;
    d = capDelta(sum);
    return num(games, 0) < FRESH ? Math.max(FIN, d) : d;
  }
  /* 여러 명이 겨룬 판의 승패: 혼자 1등이면 승(1), 1등이 아니면 패(0). 순위를 모르거나 공동 1등이면 무(0.5) */
  function outcomeOfPlace(me, field, opts) {
    var mp = placeOf(me, opts), mt = teamOf(me), i, o, len = (field && field.length) ? field.length : 0;
    if (mp < 0) return 0.5;
    if (mp !== 1) return 0;
    for (i = 0; i < len; i++) {
      o = field[i];
      if (o && !(mt !== null && teamOf(o) === mt) && placeOf(o, opts) === 1) return 0.5;
    }
    return 1;
  }
  function outcomeOf(result) {
    var s;
    if (result === true) return 1;
    if (result === false) return 0;
    s = num(result, 0.5);
    return s >= 1 ? 1 : s <= 0 ? 0 : 0.5;
  }
  /* 변화량을 적용한 뒤의 점수. 보호 중이면 보호선 아래로는 내려가지 않는다. */
  function calcAfter(rating, delta, guardLeft, guardFloor, human) {
    var r = Math.max(0, Math.round(num(rating, START))), d = Math.round(num(delta, 0)), a = r + d, f = num(guardFloor, 0), i = tierIndex(r), m = TIERS[i].min;
    if (num(guardLeft, 0) > 0 && d < 0 && a < f) a = r < f ? r : f;
    if (d < 0 && i > 0 && a < m && (i <= 2 || r > m)) a = m;            /* Silver·Gold 는 바닥이 있고, 그 위는 0점에서 한 번 버틴다 */
    if (!human && d > 0 && a > SOLO_TOP) a = Math.max(r, SOLO_TOP);     /* Diamond 부터는 사람과 */
    return a < 0 ? 0 : a;
  }

  /* --------------------------------------------------------------- 상태 */
  /* r 점수, n 통산 판, sn 이번 시즌 판, w 승, peak 배치가 끝난 뒤의 최고점(0 이면 아직 없음), past 지난 시즌들의 최고점 */
  function newGame() { return { r: START, n: 0, sn: 0, w: 0, streak: 0, bestStreak: 0, peak: 0, back: 0, last: [], h2h: {}, guard: 0, floor: 0, past: [] }; }
  function newState() { return { v: 2, season: seasonCode(), clock: 0, games: {} }; }

  /* k 번째 보름달의 때(ms, UTC). Meeus 49장의 큰 항만 쓴다 — 실제와 몇 분 안쪽이고, 모든 기기가 같은 답을 낸다 */
  function fullMoon(k) {
    var D = Math.PI / 180, s = Math.sin, T, E, M, m, F, j;
    k += 0.5; T = k / 1236.85; E = 1 - 0.002516 * T; M = (2.5534 + 29.1053567 * k) * D; m = (201.5643 + 385.81693528 * k + 0.0107582 * T * T) * D; F = (160.7108 + 390.67050284 * k - 0.0016118 * T * T) * D;
    j = 2451550.09766 + 29.530588861 * k + 0.00015437 * T * T - 0.40614 * s(m) + 0.17302 * E * s(M) + 0.01614 * s(2 * m) + 0.01043 * s(2 * F) + 0.00734 * E * s(m - M) - 0.00515 * E * s(m + M) + 0.00209 * E * E * s(2 * M) - 0.00111 * s(m - 2 * F);
    return (j - 2440587.5) * 864e5 - 70e3;
  }
  /* 시즌 k 는 k 번째 보름달까지다. 끝은 보름달 뒤 첫 20:00 UTC(한국 새벽 5시) — 저녁에 놀던 사람들이 판 사이에 갈리지 않게 */
  function seasonEnd(k) { var f = fullMoon(k), d = Math.floor((f - 72e6) / 864e5) * 864e5 + 72e6; return d < f ? d + 864e5 : d; }
  function lunation(ms) { var k = Math.floor((ms - 947182440000) / 2551442877) - 1; while (seasonEnd(k) <= ms) k++; return k; }
  var CODE = 30000;
  function seasonCode(ms) { return CODE + lunation(ms === undefined ? Date.now() : ms); }
  /* 달의 이름은 보름달이 뜨는 달이다(한국 시각). { y, m } */
  function seasonName(code) { var d = new Date(fullMoon(code - CODE) + 324e5); return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1 }; }
  function seasonInfo(ms) {
    if (ms === undefined) ms = Date.now();
    var k = lunation(ms), end = seasonEnd(k), a = fullMoon(k - 1), b = fullMoon(k);
    return { code: CODE + k, name: seasonName(CODE + k), end: end, days: Math.max(1, Math.ceil((end - ms) / 864e5)), age: clamp((ms - a) / (b - a), 0, 1) };     /* age 0 보름 → 0.5 그믐 → 1 보름 */
  }
  /* 저장값은 남이 고쳤을 수도, 옛 모양일 수도 있다. 읽을 때와 쓸 때 모두 한 번 걸러 낸다. */
  function fixGame(g) {
    var o = (g && typeof g === 'object') ? g : {}, out = newGame(), i, k, e;
    out.r = Math.max(0, Math.round(num(o.r, START)));
    out.n = toInt(o.n, 0, 0, 1e9);
    out.sn = toInt(o.sn, 0, 0, out.n);
    out.w = toInt(o.w, 0, 0, out.n);
    out.streak = toInt(o.streak, 0, 0, out.w);
    out.bestStreak = toInt(o.bestStreak, 0, out.streak, 1e9);
    out.peak = out.sn > 0 ? Math.max(out.r, Math.round(num(o.peak, 0))) : 0;
    out.back = clamp(Math.round(num(o.back, 0)), 0, 4000);
    if (o.seen !== undefined) out.seen = toInt(o.seen, 0, 0, 1e6);
    out.guard = toInt(o.guard, 0, 0, GUARD_GAMES);
    out.news = toInt(o.news, 0, 0, 1);     /* 지난 시즌 성적을 아직 보여 주지 않았으면 1 */
    out.floor = out.guard > 0 ? Math.max(0, Math.round(num(o.floor, 0))) : 0;
    if (Array.isArray(o.last)) for (i = Math.max(0, o.last.length - LAST_MAX); i < o.last.length; i++) out.last.push(Math.round(num(o.last[i], 0)));
    if (Array.isArray(o.past)) {
      for (i = Math.max(0, o.past.length - PAST_MAX); i < o.past.length; i++) {
        e = o.past[i];
        if (e && typeof e === 'object') out.past.push({ s: toInt(e.s, 1, 1, 1e6), peak: Math.max(0, Math.round(num(e.peak, 0))), end: Math.max(0, Math.round(num(e.end, 0))), n: toInt(e.n, 1, 1, 1e6) });
      }
    }
    if (o.h2h && typeof o.h2h === 'object') {
      for (k in o.h2h) {
        if (!has(o.h2h, k)) continue;
        e = o.h2h[k];
        if (!e || typeof e !== 'object') continue;
        out.h2h[safeKey(k)] = {
          w: toInt(e.w, 0, 0, 1e9), l: toInt(e.l, 0, 0, 1e9),
          name: String(e.name === undefined || e.name === null ? '' : e.name).slice(0, 24), t: toInt(e.t, 0, 0, 1e9)
        };
      }
    }
    return out;
  }
  function fixState(s) {
    var o = (s && typeof s === 'object') ? s : {}, og = (o.games && typeof o.games === 'object') ? o.games : {};
    var out = { v: 2, season: toInt(o.season, 1, 1, 1e6), back: toInt(o.back, 0, 0, 1e6), early: toInt(o.early, 0, 0, 1e6), clock: toInt(o.clock, 0, 0, 1e9), games: {} }, k;
    for (k in og) if (has(og, k)) out.games[safeKey(k)] = fixGame(og[k]);
    return out;
  }

  /* --------------------------------------------------------------- 저장 */
  var mem = null;        /* 지금 쓰는 상태. 저장소가 막혀 있으면 이것만 남는다. */
  var memOnly = false;   /* 쓰기가 한 번이라도 막히면 그 뒤로는 메모리만 믿는다(옛 값을 다시 읽어 덮지 않게) */
  var dirty = false;     /* 다른 창(다른 게임 페이지)이 저장값을 바꿨다 */

  function load() {
    var raw = null, ok = false;
    if (!memOnly) { try { raw = global.localStorage.getItem(KEY); ok = true; } catch (err) { ok = false; } }
    if (ok) {
      if (raw) { try { mem = fixState(JSON.parse(raw)); } catch (err2) { mem = newState(); } } else mem = newState();
    } else if (!mem) mem = newState();
    dirty = false;
    return mem;
  }
  function cur() { return (mem && !dirty) ? mem : load(); }     /* 그리기처럼 자주 부르는 쪽은 매번 저장소를 읽지 않는다 */
  function save(state) {
    /* 인자가 없거나 모양이 아니면 '지금 상태'를 저장한다. 빈 상태로 덮어써 기록을 날리지 않게 한다(지우기는 reset). */
    if (!state || typeof state !== 'object' || !state.games || typeof state.games !== 'object') state = cur();
    mem = fixState(state);
    dirty = false;
    try { global.localStorage.setItem(KEY, JSON.stringify(mem)); return true; } catch (err) { memOnly = true; return false; }
  }
  function reset() {
    mem = newState();
    dirty = false;
    try { global.localStorage.removeItem(KEY); } catch (err) { /* 저장 불가 환경 */ }
    return mem;
  }
  /* 방의 창들이 거의 같은 순간에 적으면 한 창이 다른 창의 새 결과를 덮을 수 있다. 내가 방금 적은 것이 빠져 있으면 다시 넣는다(lprecord.js 와 같은 방식) */
  var mine = null;
  function keep(ks) { var i; mine = { t: Date.now(), g: {} }; for (i = 0; i < ks.length; i++) if (has(mem.games, ks[i])) mine.g[ks[i]] = mem.games[ks[i]]; }
  function total(g) { var s = g.n, k; for (k in g.h2h) if (has(g.h2h, k)) s += g.h2h[k].w + g.h2h[k].l; return s; }
  if (global.addEventListener) global.addEventListener('storage', function (e) {
    var st, k, lost = false;
    if (e && e.key !== KEY && e.key !== null) return;
    dirty = true;
    if (!mine || !e || !e.newValue || Date.now() - mine.t > 5000) return;
    st = load();
    for (k in mine.g) if (has(mine.g, k) && (!has(st.games, k) || total(st.games[k]) < total(mine.g[k]))) { st.games[k] = mine.g[k]; lost = true; }
    if (lost) save(st);
  });
  function gameAt(st, k) { if (!has(st.games, k)) st.games[k] = newGame(); return st.games[k]; }

  /* ------------------------------------------------------- 결과 반영 */
  /* outcome: 1 승 | 0 패 | 0.5 무(연승을 끊지도 늘리지도 않는다). g 를 고치고 결과를 돌려준다. 저장은 하지 않는다. */
  function applyResult(g, delta, outcome, human) {
    var wasPlaced = g.n >= PLACE_GAMES, before = g.r, after = calcAfter(before, delta, g.guard, g.floor, human);
    var tb = tierOf(before), ta = tierOf(after), placed, just, want = before + Math.round(num(delta, 0)), held = after > want, capped = after < want;     /* held: 바닥이나 보호가 막은 판 · capped: 사람이 있어야 오르는 자리 */
    g.r = after; g.n += 1; g.sn += 1;
    placed = g.n >= PLACE_GAMES; just = placed && !wasPlaced;
    if (g.back && after >= g.back) g.back = 0;
    if (outcome === 1) { g.w += 1; g.streak += 1; if (g.streak > g.bestStreak) g.bestStreak = g.streak; }
    else if (outcome === 0) g.streak = 0;
    if (placed && after > g.peak) g.peak = after;
    if (wasPlaced && ta.index > tb.index) { g.guard = GUARD_GAMES; g.floor = TIERS[ta.index].min; }      /* 방금 오른 등급을 3판 동안 지켜 준다 */
    else if (ta.index < tb.index) { g.guard = 0; g.floor = 0; }
    else if (g.guard > 0) { g.guard -= 1; if (g.guard === 0) g.floor = 0; }
    g.last.push(after - before);
    while (g.last.length > LAST_MAX) g.last.shift();
    return {
      before: before, after: after, delta: after - before, tierBefore: tb, tierAfter: ta,
      label: placed ? label(after) : _t('Unranked'), labelBefore: wasPlaced ? label(before) : _t('Unranked'),
      promoted: wasPlaced && ta.index > tb.index, demoted: wasPlaced && ta.index < tb.index, held: held, capped: capped, back: g.back,
      divUp: wasPlaced && ta.index === tb.index && ta.divIndex > tb.divIndex, divDown: wasPlaced && ta.index === tb.index && ta.divIndex < tb.divIndex,
      placed: placed, justPlaced: just, placeLeft: Math.max(0, PLACE_GAMES - g.n), streak: g.streak, guard: g.guard
    };
  }
  /* 한 판을 반영한 '다음 상태'(game)와 결과를 돌려준다. 넘겨받은 G 는 건드리지 않고 저장도 하지 않는다(서버 검증용). */
  function calcResult(G, delta, outcome, human) {
    var g = fixGame(G), res = applyResult(g, delta, outcomeOf(outcome), human);
    res.game = g;
    return res;
  }
  function unchanged(g, queue) {
    var T = tierOf(g.r), placed = g.n >= PLACE_GAMES, L = placed ? label(g.r) : _t('Unranked');
    return {
      before: g.r, after: g.r, delta: 0, tierBefore: T, tierAfter: T, label: L, labelBefore: L, promoted: false, demoted: false, divUp: false, divDown: false,
      placed: placed, justPlaced: false, placeLeft: Math.max(0, PLACE_GAMES - g.n), streak: g.streak, guard: g.guard, queue: queue
    };
  }
  /* 맞대결 전적 한 줄을 고친다. 마지막으로 만난 차례(t)를 적어 두고, 넘치면 가장 오래 안 만난 상대부터 지운다. */
  function note(st, g, key, name, s) {
    var k = safeKey(key), e = has(g.h2h, k) ? g.h2h[k] : null, cnt = 0, old = null, kk;
    if (!e) { e = { w: 0, l: 0, name: '', t: 0 }; g.h2h[k] = e; }
    if (s === 1) e.w += 1; else if (s === 0) e.l += 1;
    if (name !== undefined && name !== null && name !== '') e.name = String(name).slice(0, 24);
    e.t = st.clock;
    for (kk in g.h2h) {
      if (!has(g.h2h, kk)) continue;
      cnt++;
      if (kk !== k && (old === null || g.h2h[kk].t < g.h2h[old].t)) old = kk;
    }
    if (cnt > H2H_MAX && old !== null) delete g.h2h[old];
    return e;
  }
  function hasKey(o) { return !!o && o.key !== undefined && o.key !== null && o.key !== ''; }

  /* 여럿이 겨룬 한 판. opts: { teamPlace, human, h2h } */
  function placement(game, me, field, opts) {
    var st = load(), g = gameAt(st, mainKey(game)), mp, mt, res, i, o, op, code = seasonCode(), op2 = opts || {};
    if (!rivalCount(me, field)) return unchanged(g, 'solo');     /* 겨룬 상대가 없으면 판으로 세지 않는다 */
    if (!g.n) { i = seasonInfo(); if ((i.end - Date.now()) / 864e5 <= LATE_DAYS) st.early = code + 1; }     /* 시즌 끝 무렵에 처음 온 사람은 다음 시즌 사람으로 친다 */
    mp = placeOf(me, opts); st.clock += 1;
    res = applyResult(g, calcPlacement(g.r, g.n, me, field, { teamPlace: op2.teamPlace, human: op2.human, back: g.back }), outcomeOfPlace(me, field, opts), !!op2.human);
    res.queue = 'solo';
    if (opts && opts.h2h) {                               /* 원할 때만: 여럿이 한 판에서도 상대별 전적을 남긴다 */
      mt = teamOf(me);
      for (i = 0; i < field.length; i++) {
        o = field[i];
        if (!hasKey(o) || (mt !== null && teamOf(o) === mt)) continue;
        op = placeOf(o, opts);
        if (mp > 0 && op > 0 && mp !== op) note(st, g, o.key, o.name, mp < op ? 1 : 0);
      }
    }
    save(st); keep([mainKey(game)]);
    return res;
  }
  function get(game, queue) {
    queue = 'solo';
    var g = gameAt(cur(), mainKey(game)), T = tierOf(g.r), placed = g.n >= PLACE_GAMES;
    return {
      rating: g.r, tier: T, div: T.div, rp: T.rp, label: placed ? label(g.r) : _t('Unranked'), ranked: placed, placed: placed, placeLeft: Math.max(0, PLACE_GAMES - g.n), back: g.back,
      games: g.n, wins: g.w, streak: g.streak, bestStreak: g.bestStreak, peak: g.peak, peakLabel: g.peak ? label(g.peak) : '',
      guard: g.guard, last: g.last.slice(), past: g.past.slice(), queue: queue, season: cur().season
    };
  }
  function h2h(game, key) {
    var g = gameAt(cur(), mainKey(game)), k = (key === undefined || key === null) ? '' : safeKey(key);
    var e = (k !== '' && has(g.h2h, k)) ? g.h2h[k] : null;
    return e ? { w: e.w, l: e.l, name: e.name } : { w: 0, l: 0 };
  }
  /* 점수는 그대로 두고 맞대결 전적만 남긴다. list: [{ key, name, result: 1 승 | 0 패 | 0.5 무 }] */
  function meet(game, list) {
    var st = load(), g = gameAt(st, mainKey(game)), i;
    st.clock += 1;
    for (i = 0; list && i < list.length; i++) if (hasKey(list[i])) note(st, g, list[i].key, list[i].name, outcomeOf(list[i].result));
    save(st);
  }
  /* 라이벌 목록. 많이 겨룬 순서, 같으면 최근에 만난 순서 */
  function rivals(game) {
    var g = gameAt(cur(), mainKey(game)), k, out = [];
    for (k in g.h2h) if (has(g.h2h, k)) out.push({ key: k, name: g.h2h[k].name, w: g.h2h[k].w, l: g.h2h[k].l, t: g.h2h[k].t });
    out.sort(function (a, b) { return (b.w + b.l) - (a.w + a.l) || b.t - a.t || (a.key < b.key ? -1 : 1); });
    return out;
  }
  /* 봇 실력 0~3 을 점수로. base 를 주면 그 점수를 '보통(1)' 봇으로 삼아 같은 간격으로 옮긴다. */
  function botRating(level, base) {
    var b = BOTS[toInt(level, 1, 0, BOTS.length - 1)];
    if (base === undefined || base === null) return b;
    return Math.max(0, Math.round(num(base, START) + (b - BOTS[1])));
  }
  /* 새 시즌: 한 등급 내려앉는다(단계는 그대로, Silver 아래로는 안 내려간다). 옛 등급이 시작하는 점수(back)까지는 오르는 점수가 두 배다.
   * 열 판도 안 한 사람은 그대로 둔다. 여러 시즌을 쉬었어도 한 번만 내린다. 지난 시즌은 past 에 달 하나로 남는다 */
  function newSeason(code) {
    var st = load(), k, g, was;
    for (k in st.games) {
      if (!has(st.games, k)) continue;
      g = st.games[k]; was = g.r;
      if (g.sn > 0) { g.past.push({ s: st.season, peak: g.peak, end: was, n: g.sn }); g.news = 1; while (g.past.length > PAST_MAX) g.past.shift(); }
      if (g.sn >= 10 && was > RESET_LOW) { g.r = Math.max(RESET_LOW, was - RESET_DROP); g.back = TIERS[tierIndex(was)].min > g.r ? TIERS[tierIndex(was)].min : 0; }
      g.sn = 0; g.peak = 0; g.guard = 0; g.floor = 0; g.last = [];
    }
    st.back = 0; st.early = 0; st.season = code;
    save(st);
    return code;
  }
  /* 게임을 열 때 한 번만 부른다(판 사이에는 부르지 않는다). 시즌이 지났으면 넘기고, 아직 안 보여 준 지난 시즌이 있으면 돌려준다. 없으면 null.
   * 기기 시계가 뒤로 갔으면 점수는 두고 번호만 맞춘다. back 은 그때 떠나온 시즌이다 — 시계가 바로잡혀 돌아온 것을 새 시즌으로 보지 않는다 */
  function rollSeason(game, ms) {
    var st = load(), code = seasonCode(ms), was = st.season, g, p;
    if (was !== code && (was < CODE || was > code || st.back === code)) { st.back = was > code ? was : 0; st.season = code; save(st); }
    else if (was < code) { if (st.early === code) { st.season = code; st.early = 0; save(st); } else { newSeason(code); st = load(); } }
    g = has(st.games, mainKey(game)) ? st.games[mainKey(game)] : null; p = g && g.news && g.past.length ? g.past[g.past.length - 1] : null;
    if (g && g.news) { g.news = 0; save(st); }
    return p ? { name: seasonName(p.s), label: label(p.end), peak: label(Math.max(p.peak, p.end)), tierIndex: tierOf(Math.max(p.peak, p.end)).index, now: label(g.r), back: g.back } : null;
  }
  /* ------------------------------------------------------------- 그리기 */
  function hsl(h, s, l, a) {
    h = ((h % 360) + 360) % 360;
    return 'hsla(' + h.toFixed(1) + ',' + s.toFixed(1) + '%,' + l.toFixed(1) + '%,' + (a === undefined ? 1 : a).toFixed(3) + ')';
  }
  var PAL = [], GREY = { body: [222, 30], trim: [190, 90], gem: [190, 90], hue: 190 };
  (function () {
    var i, T;
    for (i = 0; i < TIERS.length; i++) {
      T = TIERS[i];
      PAL.push({ bar: hsl(T.trim[0], T.trim[1], T.trim[1] < 40 ? 74 : 60), text: hsl(T.trim[0], Math.min(92, T.trim[1]), 80), edge: hsl(T.trim[0], T.trim[1], 62, 0.45), dot: hsl(T.gem[0], T.gem[1], 72) });
    }
  })();
  var WINGS = [0, 0, 2, 3, 4, 5, 6, 7], WLEN = [0, 0, 0.72, 0.84, 0.95, 1.02, 1.1, 1.18];

  /* 방패 윤곽. 반지름 1 기준, s 로 키운다. 등급이 오를수록 어깨가 넓고 위가 뾰족하다 */
  function shieldPath(c, i, s) {
    var peak = i >= 5 ? -0.98 : i >= 2 ? -0.9 : -0.8, sh = i >= 4 ? 0.72 : 0.66;
    c.beginPath();
    c.moveTo(0, peak * s);
    c.lineTo(0.3 * s, -0.7 * s);
    c.lineTo(sh * s, (i >= 3 ? -0.78 : -0.68) * s);
    c.lineTo((sh + 0.02) * s, -0.05 * s);
    c.quadraticCurveTo(0.6 * s, 0.55 * s, 0, 0.98 * s);
    c.quadraticCurveTo(-0.6 * s, 0.55 * s, -(sh + 0.02) * s, -0.05 * s);
    c.lineTo(-sh * s, (i >= 3 ? -0.78 : -0.68) * s);
    c.lineTo(-0.3 * s, -0.7 * s);
    c.closePath();
  }
  function poly(c, pts) {
    var k;
    c.beginPath(); c.moveTo(pts[0], pts[1]);
    for (k = 2; k < pts.length; k += 2) c.lineTo(pts[k], pts[k + 1]);
    c.closePath();
  }
  function star(c, x, y, n, r1, r2, rot) {
    var k, a, r;
    c.beginPath();
    for (k = 0; k < n * 2; k++) { a = rot + k * Math.PI / n; r = k % 2 ? r2 : r1; if (k) c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); else c.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
    c.closePath();
  }
  function lin(c, x0, y0, x1, y1, stops) {
    var g = c.createLinearGradient(x0, y0, x1, y1), k;
    for (k = 0; k < stops.length; k += 2) g.addColorStop(stops[k], stops[k + 1]);
    return g;
  }
  /* 네온관 한 줄: 번진 빛 → 색 유리 → 하얀 심. 게임 속 대포와 같은 그림체다 */
  function tube(c, col, w, px) {
    c.lineJoin = c.lineCap = 'round'; c.shadowColor = hsl(col[0], col[1], 58);
    c.strokeStyle = hsl(col[0], col[1], 60); c.lineWidth = w; c.shadowBlur = px * 0.075; c.stroke(); c.shadowBlur = px * 0.03; c.stroke();
    c.shadowBlur = 0; c.strokeStyle = hsl(col[0], col[1], 95); c.lineWidth = w * 0.42; c.stroke();
  }
  function wing(c, i, L, side, px) {
    var n = WINGS[i], k, u, a, len, bx, by, tx, ty;
    for (k = 0; k < n; k++) {
      u = n > 1 ? k / (n - 1) : 0.5; a = (12 - 74 * u) * Math.PI / 180; len = WLEN[i] * (0.62 + 0.38 * u) * 0.92;
      bx = 0.84 - 0.06 * u; by = 0.3 - 0.74 * u; tx = bx + Math.cos(a) * len * 0.62; ty = by + Math.sin(a) * len * 0.62;
      c.save(); c.scale(side, 1); c.beginPath(); c.moveTo(bx, by); c.quadraticCurveTo((bx + tx) / 2 + Math.sin(a) * 0.1, (by + ty) / 2 + 0.1, tx, ty); c.restore(); tube(c, L.trim, 0.055, px);
    }
  }
  function crown(c, i, L, px) {
    var y = -1.1, h = i >= 7 ? 0.4 : i >= 6 ? 0.34 : 0.28, w = i >= 7 ? 0.46 : i >= 6 ? 0.4 : 0.32;
    poly(c, [-w, y, -w * 1.1, y - h * 0.8, -w * 0.42, y - h * 0.32, 0, y - h * 1.15, w * 0.42, y - h * 0.32, w * 1.1, y - h * 0.8, w, y]); tube(c, [48, 100], 0.055, px);
  }
  /* 가운데 문양: 등급마다 모양이 다르다. 작게 줄여도 구분되게 굵은 선 몇 개로만 만든다 */
  function charge(c, i, L, px) {
    var k, w = 0.085, y0, n;
    if (i <= 1) { for (k = 0; k <= i; k++) { y0 = (i ? -0.12 : 0.04) + k * 0.36; c.beginPath(); c.moveTo(-0.36, y0 + 0.16); c.lineTo(0, y0 - 0.14); c.lineTo(0.36, y0 + 0.16); tube(c, L.gem, w * 1.25, px); } return; }      /* Bronze 한 겹, Silver 두 겹 갈매기 */
    if (i === 2) { star(c, 0, 0.03, 5, 0.46, 0.21, -Math.PI / 2); tube(c, L.gem, w, px); return; }                                                  /* Gold 별 */
    if (i === 3) { poly(c, [0, -0.46, 0.4, -0.23, 0.4, 0.23, 0, 0.46, -0.4, 0.23, -0.4, -0.23]); tube(c, L.gem, w, px); star(c, 0, 0, 4, 0.2, 0.08, 0); tube(c, L.trim, 0.05, px); return; }      /* Platinum 육각 보석 */
    if (i === 4) { poly(c, [-0.28, -0.34, 0.28, -0.34, 0.5, -0.08, 0, 0.5, -0.5, -0.08]); tube(c, L.gem, w, px); c.beginPath(); c.moveTo(-0.5, -0.08); c.lineTo(0.5, -0.08); c.moveTo(-0.17, -0.08); c.lineTo(0, 0.5); c.lineTo(0.17, -0.08); tube(c, L.gem, 0.045, px); return; }      /* Diamond */
    n = i === 5 ? 4 : i === 6 ? 6 : 8;                    /* Master 네 갈래, Grandmaster 여섯, Challenger 여덟 갈래 별과 둥근 보석 */
    star(c, 0, 0.02, n, 0.52, i === 5 ? 0.17 : 0.26, -Math.PI / 2); tube(c, L.trim, 0.065, px); c.beginPath(); c.arc(0, 0.02, 0.12, 0, TAU); tube(c, L.gem, 0.07, px);
  }
  /* 움직이지 않는 바탕(날개, 방패, 문양, 관). 크기마다 한 번만 그려 두고 돌려 쓴다 */
  var EXT = 1.75, cache = {}, cacheN = 0;
  function base(i, px) {
    var key = i + '|' + px, cv, c, s, L;
    if (has(cache, key)) return cache[key];
    if (cacheN > 60) { cache = {}; cacheN = 0; }
    cv = global.document.createElement('canvas'); cv.width = cv.height = px;
    c = cv.getContext('2d'); s = px / (EXT * 2); L = i < 0 ? GREY : TIERS[i];
    c.translate(px / 2, px / 2); c.scale(s, s); c.translate(0, 0.08);
    c.lineJoin = 'round';
    var g = c.createRadialGradient(0, 0, 0.1, 0, 0, 1);
    shieldPath(c, i, 0.95); g.addColorStop(0, hsl(L.trim[0], L.trim[1] * 0.8, 24, 0.92)); g.addColorStop(1, hsl(L.trim[0], L.trim[1] * 0.7, 7, 0.95)); c.fillStyle = g; c.fill();
    if (i >= 0 && WINGS[i]) { wing(c, i, L, 1, px); wing(c, i, L, -1, px); }
    shieldPath(c, i, 0.95); tube(c, L.trim, 0.085, px);
    if (i < 0) {                                           /* 배치 전: 빈 방패에 물음표 */
      c.save(); c.scale(0.01, 0.01); c.font = '400 96px Jua,system-ui,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.shadowColor = '#4fe6ff'; c.shadowBlur = px * 0.05; c.fillStyle = '#fff'; c.fillText('?', 0, 6); c.restore();
    } else { charge(c, i, L, px); if (i >= 5) crown(c, i, L, px); }
    cache[key] = cv; cacheN++;
    return cv;
  }
  function softGlow(c, x, y, r, h, s, l, a) {
    if (!(a > 0) || !(r > 0)) return;
    if (K && K.drawGlow) { K.drawGlow(c, x, y, r, h, a, s, l); return; }
    var g = c.createRadialGradient(x, y, 0, x, y, r * 1.8);
    g.addColorStop(0, hsl(h, s, l, 0.7)); g.addColorStop(0.4, hsl(h, s, l, 0.25)); g.addColorStop(1, hsl(h, s, l, 0));
    c.globalAlpha = a; c.fillStyle = g; c.fillRect(x - r * 1.8, y - r * 1.8, r * 3.6, r * 3.6);
  }
  function twinkle(c, x, y, r, col, a) {
    if (!(a > 0.02)) return;
    c.globalAlpha = a; c.fillStyle = col;
    star(c, x, y, 4, r, r * 0.16, 0); c.fill();
  }
  /* 등급 휘장. (x, y)가 한가운데, size 가 방패의 반지름쯤(날개와 관은 1.6배까지 나간다). tierIdx 가 음수면 배치 전의 빈 방패. t 는 초. */
  function drawEmblem(ctx, x, y, size, tierIdx, t) {
    var i, R, tt, ga, px, sc = 1, m, L, u, k, a, r, cv, br;
    if (!ctx) return;
    i = num(tierIdx, 0) < 0 ? -1 : toInt(tierIdx, 0, 0, TIERS.length - 1);
    R = num(size, 24); tt = num(t, 0);
    if (!(R > 0.5)) return;
    L = i < 0 ? GREY : TIERS[i];
    ga = clamp(num(ctx.globalAlpha, 1), 0, 1);
    try { m = ctx.getTransform(); sc = Math.sqrt(m.a * m.a + m.b * m.b) || 1; } catch (err) { sc = 1; }
    br = 0.5 + 0.5 * Math.sin(tt * 1.6 + i);
    ctx.save();
    try {
      ctx.translate(num(x, 0), num(y, 0));
      if (i >= 0) {                                        /* 뒤의 빛: 등급이 오를수록 세다 */
        ctx.globalCompositeOperation = 'lighter';
        softGlow(ctx, 0, 0, R * (0.85 + 0.05 * i), L.trim[0], L.trim[1], 58, (0.1 + 0.045 * i) * (0.75 + 0.25 * br) * ga);
        if (i >= 5) {                                      /* 도는 빛살 */
          r = i === 7 ? 16 : i === 6 ? 12 : 8;
          ctx.fillStyle = hsl(i === 7 ? L.gem[0] : L.trim[0], 100, 72);
          for (k = 0; k < r; k++) {
            a = tt * 0.16 * (i === 6 ? -1 : 1) + k * TAU / r;
            u = (k % 2 ? 1.35 : 1.66) * R; px = 0.09 * R;   /* 끝으로 갈수록 가늘어지는 빛살. 두 번 겹쳐 뿌리가 밝다 */
            ctx.globalAlpha = ga * (0.12 + 0.16 * (0.5 + 0.5 * Math.sin(tt * 1.7 + k * 2.3)));
            poly(ctx, [-Math.sin(a) * px, Math.cos(a) * px, Math.cos(a) * u, Math.sin(a) * u, Math.sin(a) * px, -Math.cos(a) * px]); ctx.fill();
            poly(ctx, [-Math.sin(a) * px, Math.cos(a) * px, Math.cos(a) * u * 0.8, Math.sin(a) * u * 0.8, Math.sin(a) * px, -Math.cos(a) * px]); ctx.fill();
          }
        }
      }
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = ga;
      cv = base(i, clamp(Math.ceil(R * EXT * 2 * sc / 16) * 16, 32, 1024));
      ctx.drawImage(cv, -R * EXT, -R * EXT, R * EXT * 2, R * EXT * 2);
      if (i >= 0) {
        u = frac(tt / (4.2 - 0.25 * i));                   /* 방패를 훑고 지나가는 윤기 */
        if (u < 0.3) {
          ctx.save(); ctx.translate(0, R * 0.08); shieldPath(ctx, i, R * 0.98); ctx.clip();
          ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = ga * 0.55 * Math.sin(u / 0.3 * Math.PI);
          a = -1.4 + u / 0.3 * 2.8;
          ctx.fillStyle = '#fff';
          poly(ctx, [(a - 0.12) * R + R * 0.35, -R * 1.1, (a + 0.14) * R + R * 0.35, -R * 1.1, (a + 0.14) * R - R * 0.35, R * 1.1, (a - 0.12) * R - R * 0.35, R * 1.1]); ctx.fill();
          ctx.restore();
        }
        ctx.globalCompositeOperation = 'lighter';
        for (k = 0; k < Math.min(6, i); k++) {             /* 반짝임: 등급마다 하나씩 는다 */
          u = frac(tt * 0.37 + k * 0.381);
          a = k * 2.4 + Math.floor(tt * 0.37 + k * 0.381) * 1.7; r = 0.55 + 0.6 * frac(k * 0.618 + Math.floor(tt * 0.37 + k * 0.381) * 0.27);
          twinkle(ctx, Math.cos(a) * r * R, Math.sin(a) * r * R * 0.85, R * 0.2, hsl(L.gem[0], L.gem[1] * 0.6, 88), ga * Math.pow(Math.sin(u * Math.PI), 3));
        }
      }
    } finally { ctx.restore(); }
  }

  /* 휘장 + 등급 이름 + RP + 진행 막대 한 줄. (x, y)는 왼쪽 위, w 는 전체 너비, 높이는 BADGE_H. 그린 높이를 돌려준다. */
  var FONT_B = '700 14px ' + ((K && K.FONT) ? K.FONT : 'system-ui, sans-serif');
  function rrect(ctx, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath(); ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function drawBadge(ctx, x, y, w, game, t, queue) {
    var g, T, P, nm, pts, tx, bw, cy, a, b;
    if (!ctx) return 0;
    g = get(game, queue); T = g.tier; P = g.placed ? PAL[T.index] : { edge: 'rgba(160,170,200,0.4)', text: '#c9d2ea', bar: '#aab3cc' };
    nm = g.placed ? g.label : ''; pts = g.placed ? _t('{0} RP', g.rp) : _t('Placement {0}/{1}', PLACE_GAMES - g.placeLeft, PLACE_GAMES);
    x = num(x, 0); y = num(y, 0); cy = y + BADGE_H / 2;
    ctx.save();
    try {
      ctx.font = FONT_B; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      a = ctx.measureText(nm).width; b = ctx.measureText(pts).width;
      w = Math.max(num(w, 240), BADGE_H + 4 + a + 8 + b + 14);
      rrect(ctx, x, y, w, BADGE_H, BADGE_H / 2);
      ctx.fillStyle = 'rgba(8,10,22,0.72)'; ctx.fill(); ctx.strokeStyle = P.edge; ctx.lineWidth = 1; ctx.stroke();
      drawEmblem(ctx, x + BADGE_H / 2 + 2, cy, BADGE_H * 0.32, g.placed ? T.index : -1, t);
      tx = x + BADGE_H + 4;
      if (nm) { ctx.fillStyle = P.text; ctx.fillText(nm, tx, cy + 1); tx += a + 8; }
      ctx.fillStyle = '#ffffff'; ctx.fillText(pts, tx, cy + 1); tx += b + 10;
      bw = x + w - 14 - tx;
      if (bw >= 20) {
        rrect(ctx, tx, cy - 3, bw, 6, 3); ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fill();
        a = bw * (g.placed ? T.progress : 1 - g.placeLeft / PLACE_GAMES);
        if (a > 0.5) { rrect(ctx, tx, cy - 3, Math.max(6, a), 6, 3); ctx.fillStyle = P.bar; ctx.fill(); }
      }
    } finally { ctx.restore(); }
    return BADGE_H;
  }

  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  /* 배지와 같은 내용을 DOM 문자열로. 바깥 스타일 없이도 보이게 인라인 style 만 쓴다. */
  function html(game, queue) {
    var g = get(game, queue), T = g.tier, P = g.placed ? PAL[T.index] : { edge: 'rgba(160,170,200,.4)', text: '#c9d2ea', bar: '#aab3cc', dot: '#c9d2ea' };
    var prog = g.placed ? T.progress : 1 - g.placeLeft / PLACE_GAMES, pct = Math.round(prog * 1000) / 10;
    var pts = g.placed ? _t('{0} RP', g.rp) : _t('Placement {0}/{1}', PLACE_GAMES - g.placeLeft, PLACE_GAMES), q = g.queue === 'team' ? _t('Team Rank') : _t('Solo Rank');
    var tip = q + ' · ' + g.label + (!g.placed ? '' : T.next === null ? ' · ' + _t('Top rank') : ' · ' + _t('{0} RP to {1}', T.next - g.rating, label(T.next)));
    return '<span class="lprank" data-tier="' + (g.placed ? T.key : 'unranked') + '" data-queue="' + g.queue + '" title="' + esc(tip) + '" style="display:inline-flex;align-items:center;gap:7px;' +
      'padding:4px 12px 4px 9px;border-radius:999px;background:rgba(8,10,22,.72);border:1px solid ' + P.edge + ';' +
      'font:400 15.5px/1.2 Jua,&quot;Noto Sans KR&quot;,system-ui,sans-serif;color:#fff;white-space:nowrap;vertical-align:middle">' +
      '<i style="width:9px;height:9px;transform:rotate(45deg);border-radius:2px;background:' + P.dot + ';box-shadow:0 0 6px 1px ' + P.bar + '"></i>' +
      (g.placed ? '<b style="color:' + P.text + '">' + esc(g.label) + '</b>' : '') +     /* 배치 중에는 '배치 2/5' 한 마디면 된다 */
      '<span style="font-variant-numeric:tabular-nums">' + esc(pts) + '</span>' +
      '<span style="display:inline-block;width:52px;height:6px;border-radius:3px;background:rgba(255,255,255,.14);overflow:hidden">' +
      '<span style="display:block;width:' + pct + '%;height:100%;border-radius:3px;background:' + P.bar + '"></span></span></span>';
  }
  /* 등급의 제 색을 CSS 색 문자열로 */
  function color(tierIdx, lum, alpha) {
    var T = num(tierIdx, 0) < 0 ? GREY : TIERS[toInt(tierIdx, 0, 0, TIERS.length - 1)];
    return hsl(T.trim[0], T.trim[1], clamp(num(lum, 66), 0, 100), clamp(num(alpha, 1), 0, 1));
  }

  /* ---- 방에서 서로의 등급 보여 주기 ----
   * share 는 내 점수를 [개인, 팀] 두 칸으로 내준다(배치 중이면 null). shared 는 받은 두 칸에서 한 쪽을 꺼내되 숫자가 아니면 null 이다.
   * 시험판은 창이 스스로 말한 값을 쓴다. 실제 서비스에서는 꾸밀 수 없게 서버가 자리표에 적어 주어야 한다. */
  function share(game) { var a = get(game), v = a.placed ? a.rating : null; return [v, v]; }
  function shared(rk, queue) { var v = rk && rk[queue === 'team' ? 1 : 0]; return typeof v === 'number' && isFinite(v) ? clamp(Math.round(v), 1, 4000) : null; }     /* 0 은 '모름'으로 읽히기 쉬워 1 로 올린다 */
  /* 자리표 한 줄에 붙이는 작은 등급 글. 아직 모르면 빈 글 */
  function tag(rk, queue) { var v = shared(rk, queue); return v === null ? '' : '<small style="font-weight:700;white-space:nowrap;color:' + color(tierOf(v).index, 80) + '">' + esc(label(v)) + '</small>'; }

  global.LPRANK = {
    share: share, shared: shared, tag: tag,
    TIERS: TIERS, DIVS: DIVS, START: START, KEY: KEY, BADGE_H: BADGE_H, PLACE_GAMES: PLACE_GAMES, DIV_RP: DIV_RP,
    tierOf: tierOf, label: label,
    load: load, save: save, reset: reset, get: get, newSeason: newSeason, rollSeason: rollSeason, seasonInfo: seasonInfo, seasonName: seasonName, seasonCode: seasonCode, fullMoon: fullMoon,
    expected: expected, kFactor: kFactor,
    calcPlacement: calcPlacement, calcAfter: calcAfter,
    calcOutcome: outcomeOfPlace, calcResult: calcResult,
    placement: placement, h2h: h2h, meet: meet, rivals: rivals, botRating: botRating,
    drawEmblem: drawEmblem, drawBadge: drawBadge, html: html, color: color
  };
})(typeof window !== 'undefined' ? window : this);
