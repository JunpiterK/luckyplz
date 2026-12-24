/* 10분 사건부 — 「한 획 도둑」 규칙. DOM·시계·난수 함수 없음(같은 입력 = 같은 결과). node 로도 그대로 읽는다(tests/ring.test.mjs).

   판: 칸(c×r) · 못 가는 칸(x) · 손님(g: 누구 w, 자리 at, 말버릇 k) · 물건 자리(it) · 불이 꺼진 시간(L초).
   도둑은 손님 가운데 한 사람이다. 불이 꺼지면 1초에 한 칸(위·아래·옆) 걸어 물건을 집고 제자리로 돌아온다.
     · 밟은 칸은 다시 밟지 않는다 → 길은 언제나 '고리' 하나다(한 획). 남이 앉은 자리·가구는 지나지 못한다.
     · 불이 켜지기 전에(L초 안에) 제자리에 앉아야 한다.
   제자리에 있던 손님은 바로 옆 칸(위·오른쪽·아래·왼쪽)을 지나간 사람을 느낀다. 불이 켜지면 저마다 아는 만큼만 말한다.
     자리를 비웠던 도둑만 그걸 모른다 → 도둑의 말은 지어낸 말이다. 거짓말은 딱 하나.
   풀이: 어느 자리에서 고리를 그었을 때 '나머지 모두의 말'이 맞으면 그 사람이 도둑이다. 그런 사람이 둘이면 판이 아니다(uniq 가 막는다).

   말버릇(k): t 스친 초를 전부 센다 · d 어느 쪽인지만 안다 · n 몇 번인지만 안다 · f 처음 스친 초만 안다 · l 마지막 스친 초만 안다
     말버릇은 사람에게 붙어 있다(CAST). 정각·은하·연은 초를 세고, 주 씨는 어느 쪽인지, 강 셰프는 몇 번인지, 차 실장은 처음, 천 회장은 마지막만 안다.
     새 사람 = 새 규칙이다. 다만 훔친 길이 너무 흐릿하면(용의자가 둘 이상) 몇 사람은 '이번엔 세고 있었다'(k → t).
   말(s): t = 초의 비트 묶음 · d = 쪽의 비트 묶음(위1 오른쪽2 아래4 왼쪽8) · n·f·l = 수. 0 이면 누구에게나 '조용했다'. */
(function (root) {
  'use strict';
  var G = {}, DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0];
  G.VER = 1; G.KINDS = 'tdnfl';
  G.WHO = ['jg', 'eh', 'yeon', 'ju', 'chef', 'cha', 'ch'];            // 링크에 번호로 들어간다: 순서를 바꾸지 말고 뒤에만 붙인다
  G.CAST = { jg: 't', eh: 't', yeon: 't', ju: 'd', chef: 'n', cha: 'f', ch: 'l' };

  /* ── 난수: 씨앗 하나로 되풀이된다 ── */
  G.rng = function (seed) { var a = seed >>> 0; return function () { a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
  G.hash = function (s) { var h = 2166136261, i; for (i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
  function pick(rnd, a) { return a[Math.floor(rnd() * a.length)]; }
  function shuffle(rnd, a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rnd() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }

  /* ── 칸 ── */
  G.step = function (b, i, d) { var x = i % b.c + DX[d], y = (i / b.c | 0) + DY[d]; return x < 0 || y < 0 || x >= b.c || y >= b.r ? -1 : y * b.c + x; };
  G.dirOf = function (b, from, to) { for (var d = 0; d < 4; d++) if (G.step(b, from, d) === to) return d; return -1; };
  G.dist = function (b, i, j) { return Math.abs(i % b.c - j % b.c) + Math.abs((i / b.c | 0) - (j / b.c | 0)); };
  G.dark = function (b, i) { return (i % b.c + (i / b.c | 0)) % 2; };          // 바둑판 무늬. 한 걸음마다 밝은 칸 ↔ 어두운 칸
  function free(b) { var f = [], i; for (i = 0; i < b.c * b.r; i++) f[i] = 1; (b.x || []).forEach(function (k) { f[k] = 0; }); b.g.forEach(function (g) { f[g.at] = 0; }); return f; }

  /* 길 하나를 걸었을 때 손님마다 느끼는 것: { t: 초의 비트, d: 쪽의 비트 }. 제자리(처음과 끝)는 세지 않는다 */
  G.sense = function (b, path) {
    var out = [], n = path.length - 1, k, i, d;
    for (k = 0; k < b.g.length; k++) { var t = 0, s = 0; for (i = 1; i < n; i++) { d = G.dirOf(b, b.g[k].at, path[i]); if (d >= 0) { t |= 1 << i; s |= 1 << d; } } out.push({ t: t, d: s }); }
    return out;
  };
  function bits(m) { var n = 0; while (m) { m &= m - 1; n++; } return n; }
  function low(m) { var i = 0; if (!m) return 0; while (!(m >> i & 1)) i++; return i; }
  function high(m) { var i = 0; while (m >> (i + 1)) i++; return m ? i : 0; }
  G.list = function (m) { var a = [], i; for (i = 0; i < 31; i++) if (m >> i & 1) a.push(i); return a; };
  /* 느낀 것을 그 사람의 말버릇대로 말한다 */
  G.tell = function (k, s) { return k === 't' ? s.t : k === 'd' ? s.d : k === 'n' ? bits(s.t) : k === 'f' ? low(s.t) : high(s.t); };

  /* 긋는 중에 남긴 말 v 와 손님 말 s: 2 딱 맞음 · 1 아직 이어질 수 있음 · 0 이미 틀린 길 */
  G.fit = function (k, v, s) { return v === s ? 2 : !v ? 1 : k === 't' || k === 'd' ? (v & ~s ? 0 : 1) : k !== 'f' && v < s ? 1 : 0; };

  /* ── 길 전부 ── 자리 s 에서 물건을 지나 제자리로 오는 고리(길이 ≤ L). cap 을 넘으면 거기까지만 */
  G.loops = function (b, s, L, cap) {
    var f = free(b), out = [], path = [s], seen = [], N = b.c * b.r, i; for (i = 0; i < N; i++) seen[i] = 0;
    (function go(at, t, got) {
      if (out.length >= (cap || 1e9)) return;
      for (var d = 0; d < 4; d++) {
        var to = G.step(b, at, d); if (to < 0) continue;
        if (to === s) { if (got && t >= 3) out.push(path.concat(s)); continue; }
        if (!f[to] || seen[to]) continue; var g2 = got || to === b.it;
        if (t + 1 + (g2 ? G.dist(b, to, s) : G.dist(b, to, b.it) + G.dist(b, b.it, s)) > L) continue;
        seen[to] = 1; path.push(to); go(to, t + 1, g2); path.pop(); seen[to] = 0;
      }
    })(s, 0, false);
    return out;
  };
  /* 손님마다 가능한 길과 그때 모두가 느끼는 것. 한 번만 세어 두고 되풀이해 쓴다 */
  G.table = function (b, cap) { return b.g.map(function (g) { return G.loops(b, g.at, b.L, cap).filter(function (p) { return !b.dt || p[b.dt] === b.it; }).map(function (p) { return { p: p, s: G.sense(b, p) }; }); }); };

  /* c 가 도둑이라고 할 때 말들이 모두 맞는 길인가 (skip 비트의 말은 빼고 본다) */
  function fits(b, say, c, s, skip) { for (var k = 0; k < b.g.length; k++) if (k !== c && !(skip >> k & 1) && G.tell(b.g[k].k, s[k]) !== say[k]) return false; return true; }
  G.count = function (b, say, tab, skip) { return tab.map(function (rows, c) { var n = 0; for (var i = 0; i < rows.length; i++) if (fits(b, say, c, rows[i].s, skip || 0)) n++; return n; }); };
  G.suspects = function (cnt) { var a = []; cnt.forEach(function (n, i) { if (n) a.push(i); }); return a; };

  /* 그은 길 하나를 말과 맞춰 본다: 첫 번째로 어긋나는 사람과 그 순간. ok 면 { ok:true } */
  G.judge = function (b, say, path) {
    var c = -1, i, k; for (i = 0; i < b.g.length; i++) if (b.g[i].at === path[0]) c = i;
    if (c < 0 || path[path.length - 1] !== path[0]) return { ok: false, why: 'open' };
    if (path.indexOf(b.it) < 0) return { ok: false, why: 'item' };
    if (path.length - 1 > b.L) return { ok: false, why: 'late' };
    if (b.dt && path[b.dt] !== b.it) return { ok: false, why: 'ding', t: Math.min(b.dt, path.indexOf(b.it)) };
    var s = G.sense(b, path), best = null, n = path.length - 1;
    for (k = 0; k < b.g.length; k++) {
      if (k === c) continue; var kd = b.g[k].k, got = G.tell(kd, s[k]), at; if (got === say[k]) continue;
      if (kd === 't') at = low(got ^ say[k]);
      else if (kd === 'd') { at = n; for (i = 1; i < n; i++) { var d = G.dirOf(b, b.g[k].at, path[i]); if (d >= 0 && !(say[k] >> d & 1)) { at = i; break; } } }
      else if (kd === 'f') at = got && say[k] ? Math.min(got, say[k]) : got || say[k];
      else if (kd === 'n') { var l = G.list(s[k].t); at = l.length > say[k] ? l[say[k]] : n; }
      else at = got > say[k] ? G.list(s[k].t).filter(function (x) { return x > say[k]; })[0] : say[k];   // 말한 마지막보다 뒤에 처음 스친 순간
      if (!best || at < best.t) best = { ok: false, why: 'say', who: k, t: Math.min(at, n) };
    }
    return best || { ok: true, c: c };
  };

  /* 한마디 · 한 순간 · 거리(와 짝홀)만으로 c 가 지워지는가. 길을 그려 보지 않아도 보이는 지우기 */
  function direct(b, say, c, f) {
    var cs = b.g[c].at, k, d, u, i, q, can;
    for (k = 0; k < b.g.length; k++) {
      if (k === c) continue; var kd = b.g[k].k, v = say[k];
      if (!v) { if (G.dist(b, b.it, b.g[k].at) === 1) return true; continue; }      // 물건 바로 옆에 앉은 사람이 조용했다
      var sec = kd === 't' ? G.list(v) : kd === 'f' || kd === 'l' ? [v] : [];
      for (q = 0; q < sec.length; q++) {
        i = sec[q]; can = false;
        for (d = 0; d < 4 && !can; d++) { u = G.step(b, b.g[k].at, d); if (u < 0 || !f[u]) continue; var m = G.dist(b, cs, u); can = m <= i && m <= b.L - i && (i - m) % 2 === 0; }
        if (!can) return true;
      }
    }
    return false;
  }
  /* ── 얼마나 어려운가 ── 사람이 한 사람씩 지워 가는 길을 흉내 낸다.
     1 = 한 사람의 말만 봐도 지워진다 · 2 = 두 말을 겹쳐야 지워진다 · 3 = 셋 이상. near = 한마디만 빼면 도둑이 될 뻔한 사람 수 */
  /* 말 하나와 거리·칸 색만으로는 지워지지 않는 다른 용의자의 수(잰 값으로 가장 잘 맞는 '헷갈림') */
  G.open = function (r) { return r.lv.filter(function (v, i) { return v && !r.easy[i]; }).length; };
  G.rate = function (b, say, tab, thief) {
    var n = b.g.length, lv = [], easy = [], f = free(b), near = 0, sum = 0, c, i, j, k, rows, all, ok = 0;
    for (c = 0; c < n; c++) {
      easy[c] = false; if (c === thief) { lv[c] = 0; continue; } rows = tab[c]; lv[c] = 3;
      if (!rows.length) { lv[c] = 1; easy[c] = true; sum += 1; continue; }
      var m = rows.map(function (r) { var x = 0; for (k = 0; k < n; k++) if (k !== c && G.tell(b.g[k].k, r.s[k]) === say[k]) x |= 1 << k; return x; });
      out: for (i = 0; i < n; i++) if (i !== c) { if (!m.some(function (x) { return x >> i & 1; })) { lv[c] = 1; break out; } }
      if (lv[c] === 3) out2: for (i = 0; i < n; i++) for (j = i + 1; j < n; j++) if (i !== c && j !== c && !m.some(function (x) { return x >> i & 1 && x >> j & 1; })) { lv[c] = 2; break out2; }
      if (lv[c] === 1) easy[c] = direct(b, say, c, f);
      all = (1 << n) - 1 & ~(1 << c); if (m.some(function (x) { return bits(all & ~x) === 1; })) near++;
      sum += [0, 1, 2.4, 4][lv[c]];
    }
    tab[thief].forEach(function (r) { if (fits(b, say, thief, r.s, 0)) ok++; });
    return { lv: lv, easy: easy, near: near, ok: ok, all: tab[thief].length, pt: Math.round((sum + Math.log(tab[thief].length / Math.max(1, ok)) / Math.LN2 * 0.55 + (n - 3) * 0.6) * 10) / 10 };
  };

  /* 도둑이 지어낸 말: 다른 사람을 도둑으로 만들지는 않으면서(판이 깨진다), 그럴듯하고 가장 헷갈리는 것.  lies → [{v, near}] 좋은 순서 */
  var MAXLIE = 4;
  G.lies = function (b, tab, say, thief) {
    var k = b.g[thief].k, seen = {}, vals = [0], c, i, v; seen[0] = 1;
    for (c = 0; c < b.g.length; c++) if (c !== thief) for (i = 0; i < tab[c].length; i++) { v = G.tell(k, tab[c][i].s[thief]); if (!seen[v] && (k !== 't' || bits(v) <= MAXLIE)) { seen[v] = 1; vals.push(v); } }
    var out = []; vals.forEach(function (x) { var s2 = say.slice(); s2[thief] = x; if (G.suspects(G.count(b, s2, tab)).length !== 1) return; var r = G.rate(b, s2, tab, thief); out.push({ v: x, pt: r.pt, near: r.near, open: G.open(r) }); });
    out.sort(function (p, q) { return q.open - p.open || q.near - p.near || q.pt - p.pt || p.v - q.v; });
    var good = out.filter(function (p) { return p.open; }).length; return good > 1 ? out.slice(0, good) : out.slice(0, 3);       // 쓸 만한 거짓말이 둘은 있을 때만 뻔한 것을 뺀다 — 고를 것이 하나뿐이면 고르기가 아니다
  };
  /* 도둑이 이 길로 갔을 때의 말들. 도둑의 자리는 비워 둔다(null) */
  G.says = function (b, path, thief) { var s = G.sense(b, path); return b.g.map(function (g, i) { return i === thief ? null : G.tell(g.k, s[i]); }); };

  /* 그은 길이 진짜 한 획인가: 4~14걸음 · 한 칸씩 · 다시 밟지 않고 · 남의 자리와 가구를 안 지나고 · 물건을 지나 제자리로 */
  function legal(b, p) {
    var f = free(b), n = p.length - 1, i, seen = {};
    if (n < 4 || n > 14 || p[n] !== p[0] || p.indexOf(b.it) < 0) return false;
    for (i = 1; i <= n; i++) { if (G.dirOf(b, p[i - 1], p[i]) < 0 || i < n && (!f[p[i]] || seen[p[i]])) return false; seen[p[i]] = 1; }
    return true;
  }
  /* 훔치기: 플레이어가 그은 길로 사건을 만든다. 불이 꺼진 시간 = 길의 길이. 말이 모자라 용의자가 둘 이상이면 가장 많이 가르는 사람부터 '이번엔 세고 있었다'(k → t).
     → { b, say(도둑 자리는 null), thief, more: 세고 있던 사람들, opts: 도둑이 지어낼 수 있는 말들[{v, near, pt}] 헷갈리는 순서 } · 안 되면 null. 고른 말은 G.seal 로 넣는다 */
  G.theft = function (b, path, cap) {
    var B = JSON.parse(JSON.stringify(b)), thief = -1, more = [], T, tries; delete B.dt; B.L = path.length - 1;
    B.g.forEach(function (g, i) { if (g.at === path[0]) thief = i; }); if (thief < 0 || !legal(B, path)) return null;
    cap = cap || 20000; T = G.table(B, cap); if (T.some(function (r) { return r.length >= cap; })) return null;   // 다 세지 못하면 '하나뿐'이라고 말할 수 없다
    for (tries = 0; tries < 9; tries++) {
      var say = G.says(B, path, thief), l = G.lies(B, T, say, thief);
      if (l.length) return { b: B, say: say, thief: thief, more: more, opts: l, tab: T };
      var best = -1, bn = 1e9; B.g.forEach(function (g, i) { if (i === thief || g.k === 't') return; var k0 = g.k; g.k = 't'; var s2 = G.says(B, path, thief); s2[thief] = 0; var n = G.count(B, s2, T, 1 << thief).filter(function (x) { return x; }).length; g.k = k0; if (n < bn) { bn = n; best = i; } });
      if (best < 0) return null; B.g[best].k = 't'; more.push(best);
    }
    return null;
  };
  G.seal = function (th, v) { var say = th.say.slice(); say[th.thief] = v; return { b: th.b, say: say, thief: th.thief, rate: G.rate(th.b, say, th.tab, th.thief) }; };

  /* ── 판 뽑기 ── lv 1..6. q = 도둑이 '조용했다'고 말하는 비율(남은 손님들이 조용한 비율에 맞춘 값: '조용한 사람이 범인'이 통하지 않게) */
  G.LV = [null,
    { c: 4, r: 5, t: 3, w: [], x: 1, L: [6, 8], q: 0.13 },
    { c: 5, r: 5, t: 3, w: ['chef'], x: 1, L: [8, 10], q: 0.30 },
    { c: 5, r: 5, t: 2, w: ['ju', 'chef'], x: 2, L: [8, 12], q: 0.25 },
    { c: 5, r: 6, t: 2, w: ['ju', 'chef', 'cha'], x: 2, L: [10, 12], q: 0.42 },
    { c: 5, r: 6, t: 1, w: ['ju', 'chef', 'cha', 'ch'], x: 3, L: [10, 14], q: 0.28 },
    { c: 5, r: 7, t: 1, w: ['ju', 'chef', 'cha', 'ch'], x: 2, L: [12, 14], q: 0.36 }];
  /* 레벨이 요구하는 추리에서 모자란 만큼(0 = 합격).  two = 두 마디 이상 겹쳐야 지워지는 사람, three = 셋 이상, think = 거리만으로는 안 보이는 사람 */
  function short(lv, r) {
    var two = 0, three = 0, think = 0; r.lv.forEach(function (v, i) { if (v >= 2) two++; if (v === 3) three++; if (v >= 2 || v === 1 && !r.easy[i]) think++; });
    function need(a, n) { return Math.max(0, n - a); }
    if (lv === 1) return two * 3 + think;
    if (lv === 2) return need(think, 1) * 3 + need(two, 1) * 0 + Math.max(0, two - 1) + three * 3;
    if (lv === 3) return need(two, 1) * 3 + three;
    if (lv === 4) return need(two, 1) * 3 + need(r.near, 2) + three;
    if (lv === 5) return need(two, 2) * 3;
    return need(three, 1) * 4 + need(two, 2) * 3;
  }
  G.short = short;
  var T3 = ['jg', 'eh', 'yeon'];
  function cast(rnd, o) { return shuffle(rnd, T3.slice()).slice(0, o.t).concat(o.w); }
  /* 가구와 손님 자리를 뺀 칸이 하나로 이어져 있는가(갇힌 빈칸이 있으면 판이 망가져 보인다) */
  function whole(b) {
    var f = free(b), todo = [b.it], n = 1, i, d, to; f[b.it] = 0;
    while (todo.length) { i = todo.pop(); for (d = 0; d < 4; d++) { to = G.step(b, i, d); if (to >= 0 && f[to]) { f[to] = 0; n++; todo.push(to); } } }
    return n === b.c * b.r - b.x.length - b.g.length;
  }
  /* 자리: 손님끼리·물건과 붙지 않게, 물건 둘레는 트이게 */
  G.layout = function (rnd, o, set) {
    var N = o.c * o.r, b = { c: o.c, r: o.r, x: [], g: [], it: -1, L: 0 }, cells = [], i, who = shuffle(rnd, set ? set.slice() : cast(rnd, o)); for (i = 0; i < N; i++) cells.push(i); shuffle(rnd, cells);
    function near(a, i) { return a.some(function (j) { return G.dist(b, i, j) < 2; }); }
    b.it = cells.filter(function (i) { var x = i % o.c, y = i / o.c | 0; return x > 0 && x < o.c - 1 && y > 0 && y < o.r - 1; })[0];
    var seats = []; cells.forEach(function (i) { if (seats.length < who.length && G.dist(b, i, b.it) >= 2 && !near(seats, i)) seats.push(i); }); if (seats.length < who.length) return null;
    cells.forEach(function (i) { if (b.x.length < o.x && i !== b.it && !near(seats, i) && !near(b.x, i)) b.x.push(i); }); if (b.x.length < o.x) return null;
    seats.forEach(function (at, j) { b.g.push({ w: who[j], at: at, k: G.CAST[who[j]] }); }); return whole(b) ? b : null;
  };
  /* 훔치기용 빈 판: 누구 자리에서든 물건까지 다녀올 길이 있어야 한다. L = 가장 길게 켤 수 있는 어둠 */
  G.board = function (seed, lv) {
    var rnd = G.rng(seed), o = G.LV[lv], n, b; for (n = 0; n < 400; n++) { b = G.layout(rnd, o); if (!b) continue; b.L = o.L[1]; if (b.g.every(function (g) { return G.loops(b, g.at, b.L, 6).length >= 6; })) return b; } return null;
  };
  /* 도둑(누구)과 '조용했다고 할지'·'몇 초를 말할지'를 판보다 먼저 정해 두고, 거기 맞으면서 레벨의 추리가 나오는 판을 찾는다 → 도둑은 고르게 나온다.
     한 판(자리 배치)의 길 표는 비싸니, 한 번 세면 길 여러 개를 시험한다. 시계를 보지 않고 세는 횟수로 끊는다(같은 씨앗 = 같은 판) */
  G.make = function (seed, lv) {
    var rnd = G.rng(seed), o = G.LV[lv], set = cast(rnd, o), want = pick(rnd, set), quiet = rnd() < o.q, u = rnd(), secs = u < (lv > 1 ? 0.7 : 0.94) ? 1 : u < (lv > 1 ? 0.88 : 1) ? 2 : u < 0.95 ? 3 : 4, best = null, bad = 1e9, tries, work = 0;
    for (tries = 0; tries < 400; tries++) {
      if (best && (work > 1.6e6 || tries > 390)) break;
      if (tries === 150 || work > 8e5) secs = 0;
      var b = G.layout(rnd, o, set); if (!b) continue; b.L = o.L[1];
      var tab0 = G.table(b, 4000), n = b.g.length, th = 0, j; for (j = 0; j < n; j++) if (b.g[j].w === want) th = j;
      var rows = tab0[th].filter(function (r) { var m = r.p.length - 1; return m >= o.L[0] && m <= o.L[1]; }); if (!rows.length) continue;
      var told = tab0.map(function (a) { work += a.length; return a.map(function (r) { return { n: r.p.length - 1, v: r.s.map(function (s, i) { return G.tell(b.g[i].k, s); }) }; }); });
      for (var p = 0; p < 6; p++) {
        var way = pick(rnd, rows); b.L = way.p.length - 1;
        var say = G.says(b, way.p, th), loud = 0; for (j = 0; j < n; j++) if (j !== th && say[j]) loud++;
        if (loud < (quiet ? 2 : 1)) continue;                                   // 조용한 말뿐인 판은 읽을 것이 없다
        /* 도둑의 말 v 가 남을 도둑으로 만들면 못 쓴다(banned). 그럴듯한 말(seen)은 '남이 도둑이었다면 이 자리에서 느꼈을 것' */
        var banned = {}, seen = {}, ok = 0; seen[0] = 1;
        told.forEach(function (a, c) {
          for (var i = 0; i < a.length; i++) {
            var r = a[i]; if (r.n > b.L) continue; var miss = 0, k; for (k = 0; k < n && !miss; k++) if (k !== c && k !== th && r.v[k] !== say[k]) miss = 1;
            if (c === th) { if (!miss) ok++; continue; }
            seen[r.v[th]] = 1; if (!miss) banned[r.v[th]] = 1;
          }
          work += a.length;
        });
        if (ok > 6) continue;
        var vals = Object.keys(seen).map(Number).filter(function (v) { return !banned[v] && (quiet ? v === 0 : v !== 0 && (b.g[th].k !== 't' || bits(v) <= MAXLIE)); }); if (!vals.length) continue;
        if (!quiet && b.g[th].k === 't' && secs) {                             // 몇 초를 말할지도 먼저 정해 둔다(참말과 같은 비율): 길게 말한 사람은 참말이라는 티가 안 나게
          vals = vals.filter(function (v) { return bits(v) === secs; }); if (!vals.length) continue;
        }
        var tab = tab0.map(function (a) { return a.filter(function (r) { return r.p.length - 1 <= b.L; }); });
        shuffle(rnd, vals);
        for (var q = 0; q < vals.length && q < 3; q++) {
          var s2 = say.slice(); s2[th] = vals[q];
          var r = G.rate(b, s2, tab, th), miss2 = short(lv, r) + Math.max(0, r.ok - (tries < 60 ? 3 : 6));
          work += 500;
          if (miss2 < bad) { bad = miss2; best = { b: JSON.parse(JSON.stringify(b)), say: s2, thief: th, path: way.p, rate: r, tries: tries }; }
          if (!miss2) return best;
        }
      }
      if (!best && tries > 120) { quiet = false; secs = 0; }                                 // 조용한 거짓말이 끝내 안 되는 판: 말하는 거짓말로
    }
    return best;
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = G; else { root.MYS = root.MYS || {}; root.MYS.ringRules = G; }
})(typeof window !== 'undefined' ? window : this);
