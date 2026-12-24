/* 10분 사건부 — 「한 획 도둑」 링크·씨앗·점수. DOM 없음(node 로도 읽는다). 링크에는 사건(판과 말)만 들어 있고 답은 들어 있지 않다 — 받은 쪽이 규칙으로 찾는다. */
(function (root) {
  'use strict';
  var node = typeof module !== 'undefined' && module.exports, G = node ? require('./80-ring-rules.js') : root.MYS && root.MYS.ringRules, K = {}; if (!G) return;
  var A = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ-_', CAP = K.CAP = 20000;

  /* ── 사건 ↔ 글자 40개 안팎 ── cs = { b, say, th: 방 그림 번호, im: 훔친 물건 번호 } */
  function sum(s) { var h = G.hash('ring' + s) % 4096; return A[h >> 6] + A[h & 63]; }
  K.pack = function (cs) {
    var b = cs.b, s = A[G.VER] + A[b.c] + A[b.r] + A[b.L] + A[b.it] + A[b.x.length] + b.x.map(function (i) { return A[i]; }).join('') + A[b.g.length];
    b.g.forEach(function (g, i) { var v = cs.say[i], k = G.KINDS.indexOf(g.k); s += A[G.WHO.indexOf(g.w)] + A[g.at] + A[k] + (k ? A[v] : A[v >> 12 & 63] + A[v >> 6 & 63] + A[v & 63]); });
    s += A[cs.th | 0] + A[cs.im | 0]; return s + sum(s);
  };
  K.unpack = function (s) {
    s = String(s || ''); if (!/^[0-9A-Za-z_-]{14,90}$/.test(s) || sum(s.slice(0, -2)) !== s.slice(-2)) return null;
    var p = 0, bad = false, used = {}, b = { x: [], g: [] }, say = [], n, i, N; function get() { var v = p < s.length - 2 ? A.indexOf(s[p]) : -1; p++; if (v < 0) bad = true; return v; }
    if (get() !== G.VER) return null; b.c = get(); b.r = get(); b.L = get(); b.it = get(); N = b.c * b.r;
    if (bad || b.c < 3 || b.c > 6 || b.r < 3 || b.r > 8 || N > 42 || b.L < 4 || b.L > 14 || b.L % 2 || b.it >= N) return null; used[b.it] = 1;
    n = get(); if (n > 8) return null; for (i = 0; i < n; i++) { var c = get(); if (bad || c >= N || used[c]) return null; used[c] = 1; b.x.push(c); }
    n = get(); if (n < 2 || n > 7) return null; var seen = {};
    for (i = 0; i < n; i++) {
      var w = G.WHO[get()], at = get(), k = G.KINDS[get()], v; if (bad || !w || seen[w] || !k || at >= N || used[at]) return null; seen[w] = 1; used[at] = 1;
      v = k === 't' ? get() << 12 | get() << 6 | get() : get(); if (bad || k === 't' && (v & 1 || v >> b.L) || k === 'd' && v > 15 || 'nfl'.indexOf(k) >= 0 && v >= b.L) return null; b.g.push({ w: w, at: at, k: k }); say.push(v);
    }
    var th = get(), im = get(); if (bad || p !== s.length - 2) return null; return { b: b, say: say, th: th, im: im };
  };
  /* 받은 사건이 진짜 판인가: 도둑이 될 수 있는 사람이 꼭 한 명. → { ok, thief, rate } */
  K.check = function (cs) {
    var tab = G.table(cs.b, CAP); if (tab.some(function (r) { return r.length >= CAP; })) return { ok: false };
    var s = G.suspects(G.count(cs.b, cs.say, tab)); if (s.length !== 1) return { ok: false, n: s.length }; return { ok: true, thief: s[0], rate: G.rate(cs.b, cs.say, tab, s[0]) };
  };

  /* ── 날마다 같은 판 ── 1호 = 2026-12-24. 그 사람의 달력 날짜로 바뀐다(자정) */
  var D0 = Date.UTC(2026, 11, 24) / 864e5, WEEK = [[3, 4, 5], [1, 2, 3], [1, 2, 4], [1, 3, 4], [2, 3, 4], [2, 3, 5], [2, 4, 6]];   // 일 월 화 수 목 금 토
  K.dayOf = function (d) { return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5 - D0 + 1; };
  K.date = function (n) { return new Date((D0 + n - 1) * 864e5); };            // UTC 자정으로 만든 날짜(getUTC* 로 읽는다)
  K.daily = function (n) { var w = WEEK[K.date(n).getUTCDay()]; return w.map(function (lv, i) { return { seed: G.hash('dark:' + G.VER + ':' + n + ':' + i), lv: lv }; }); };
  /* 야간 순찰: 1밤부터 끝없이 */
  K.nightLv = function (n) { return n <= 2 ? 1 : n <= 5 ? 2 : n <= 10 ? 3 : n <= 18 ? 4 : n <= 28 ? 5 : [3, 5, 4, 5, 6][n % 5]; };   // 29밤부터는 다섯 밤에 한 번 숨 돌리고 한 번 가장 어렵다
  K.night = function (n) { return { seed: G.hash('night8:' + G.VER + ':' + n), lv: K.nightLv(n) }; };
  /* 씨앗 → 사건(방 그림·물건 번호까지) */
  K.make = function (q) { var z = G.make(q.seed, q.lv); if (!z) return null; z.th = G.hash('th' + q.seed) % 64; z.im = G.hash('im' + q.seed) % 64; return z; };

  /* ── 점수는 시간이다 ── 도둑은 언제나 10분을 훔친다. 잡으면 남은 만큼 되찾고, 쓴 만큼(+헛다리 1분씩) 도둑 것이 된다 */
  K.STAKE = 600000;
  /* 헛다리 값은 점점 비싸진다: 1분, 2분, 3분… (판돈의 1/10 씩) → 아무나 찍어 보는 게 이득이 되지 않는다 */
  K.fine = function (miss, stake) { miss = miss | 0; return miss * (miss + 1) / 2 * ((stake || K.STAKE) / 10); };
  K.sec = function (ms) { return Math.floor(Math.max(0, ms) / 1000 + 0.02) * 1000; };                         // 화면의 모든 수가 맞아떨어지게 초로 센다
  K.lost = function (ms, miss, stake) { stake = stake || K.STAKE; return Math.min(stake, K.sec(ms) + K.fine(miss, stake)); };
  K.back = function (ms, miss, stake) { stake = stake || K.STAKE; return stake - K.lost(ms, miss, stake); };
  var M = 60000;
  K.RANKS = [[0, '투숙객', 'Guest'], [9, '분실물 조수', 'Lost & Found Temp'], [60, '야간 당직', 'Night Clerk'], [180, '복도의 눈', 'Eyes of the Hall'], [420, '시계 담당', 'Clock Keeper'], [900, '금고지기', 'Vault Keeper'], [1800, '총지배인', 'General Manager'], [3600, '자정지기', 'Keeper of Midnight']];
  K.HANDS = [[0, '서툰 손', 'Clumsy Hands'], [5, '소심한 손', 'Shy Hands'], [30, '빠른 손', 'Quick Hands'], [120, '소리 없는 손', 'Silent Hands'], [420, '그림자', 'Shadow'], [1200, '자정 도둑', 'Midnight Thief']];
  K.rank = function (ms, tab) { tab = tab || K.RANKS; var i = 0; while (i + 1 < tab.length && ms >= tab[i + 1][0] * M) i++; var a = tab[i][0] * M, z = tab[i + 1] ? tab[i + 1][0] * M : null; return { i: i, ko: tab[i][1], en: tab[i][2], at: a, next: z, k: z ? Math.min(1, (ms - a) / (z - a)) : 1 }; };

  /* ── 이름: 보이지 않는 글자를 빼고 10자. 욕설이면 빈 이름 ── */
  var INVIS = new RegExp('[\\u0000-\\u001F\\u007F-\\u009F\\u034F\\u061C\\u115F\\u1160\\u17B4\\u17B5\\u180B-\\u180F\\u200B-\\u200F\\u202A-\\u202E\\u2060-\\u206F\\u3164\\uFE00-\\uFE0F\\uFEFF\\uFFA0\\uFFF9-\\uFFFB]|\\uDB40[\\uDC00-\\uDFFF]', 'g'), BADL = /(fuck|shit|bitch|cunt|nigger|faggot|puta|mierda|caralho|porra)/, BADC = ['씨발', '시발', '병신', '좆', '개새끼', '느금', 'ちんこ', 'まんこ'];
  K.name = function (s) {
    s = String(s == null ? '' : s); try { s = s.normalize('NFKC'); } catch (e) {}
    s = Array.from(s.replace(INVIS, '').replace(/[<>&"'`\\]/g, '').replace(/\s+/g, ' ').trim()).slice(0, 10).join('').trim(); var low = s.toLowerCase().replace(/[^a-z0-9\u00c0-\uffff]/g, '');
    if (BADL.test(low)) return ''; for (var i = 0; i < BADC.length; i++) if (low.indexOf(BADC[i]) >= 0) return ''; return s;
  };

  /* ── 주소 ── c=사건 n=훔친 사람 | c=…&a=결과(돌려받은 도둑이 연다) | d=날짜-기록(오늘의 어둠 겨루기) */
  function enc(s) { return encodeURIComponent(s); }
  function n36(v) { return Math.max(0, Math.round(v)).toString(36); }
  function p36(s, max) { if (!/^[0-9a-z]{1,8}$/.test(s || '')) return -1; var v = parseInt(s, 36); return v <= max ? v : -1; }
  /* 갚아 주기: 새 사건(c)에 지난 사건의 답장(b=지난 사건 꼬리표.시간.헛다리.내 번호)을 붙인다 */
  /* k = 보낸 사람의 계급(사건은 손버릇, 답장·도전장은 되찾은 시간의 계급) — 보여 주기만 한다. 0 이면 안 싣는다 */
  function kq(k) { return k > 0 ? '&k=' + n36(k) : ''; }
  K.tagOf = function (code) { return G.hash('made' + code).toString(36); };
  K.qCase = function (code, by, back, k) { return '?c=' + code + (back ? '&b=' + [K.tagOf(back.code), n36(back.ms / 100), n36(back.miss), back.id].join('.') : '') + kq(k) + (by ? '&n=' + enc(by) : ''); };
  K.qAns = function (code, r) { return '?c=' + code + '&a=' + [n36(r.ms / 100), n36(r.miss), r.id].join('.') + kq(r.k) + (r.by ? '&n=' + enc(r.by) : ''); };
  K.qDay = function (n, r) { return '?d=' + [n36(n), n36(r.ms / 100), n36(r.miss)].join('.') + kq(r.k) + (r.by ? '&n=' + enc(r.by) : ''); };
  K.fromUrl = function (search) {
    var q = {}, o = {}; String(search || '').replace(/^\?/, '').split('&').forEach(function (kv) { var i = kv.indexOf('='); if (i > 0) { try { q[kv.slice(0, i)] = decodeURIComponent(kv.slice(i + 1).replace(/\+/g, ' ')); } catch (e) {} } });
    o.by = K.name(q.n); var rk = q.k ? p36(q.k, 9) : 0; if (rk > 0) o.rk = rk;
    if (q.c) { var cs = K.unpack(q.c); o.code = q.c; o.cs = cs; if (!cs) o.broken = true; }
    if (q.a && o.cs) { var a = q.a.split('.'), ms = p36(a[0], 864000), mi = p36(a[1], 99); if (ms >= 0 && mi >= 0 && /^[0-9a-z]{4}$/.test(a[2] || '')) o.ans = { ms: ms * 100, miss: mi, id: a[2], by: o.by }; }
    if (q.b && o.cs && !o.ans) { var b = q.b.split('.'), bt = p36(b[1], 864000), bm = p36(b[2], 99); if (/^[0-9a-z]{1,7}$/.test(b[0]) && bt >= 0 && bm >= 0 && /^[0-9a-z]{4}$/.test(b[3] || '')) o.back = { tag: b[0], ms: bt * 100, miss: bm, id: b[3], by: o.by }; }
    if (q.d) { var d = q.d.split('.'), n = p36(d[0], 99999), t = p36(d[1], 864000), m = p36(d[2], 99); if (n > 0 && t >= 0 && m >= 0) o.day = { n: n, ms: t * 100, miss: m, by: o.by }; }
    return o.cs || o.broken || o.day ? o : null;
  };

  if (node) module.exports = K; else root.MYS.ringCode = K;
})(typeof window !== 'undefined' ? window : this);
