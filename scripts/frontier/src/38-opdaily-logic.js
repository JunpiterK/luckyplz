/* 38-opdaily-logic.js - 오늘의 지층(Daily Strata): 규칙(SZFO.daily)과 저장 거래(SZF.outpostOps.daily). 화면은 53-opdaily.js.
 * 원천: docs/spacez_frontier/OUTPOST_PLAY.md 8.A (보상 수치는 3절이 이긴다). DOM·시계 호출·기기 난수 없음. 난수는 SZFO.play.mul 하나뿐.
 * 37 뒤에 읽는다(SZFO·SZF.outpostOps._play 가 있어야 한다). 둘 중 하나가 없으면(전쟁 페이지) 아무 일도 하지 않는다.
 *
 * 구현 메모
 *  - 판은 가로 W 세로 H, 결정 k개(8방향으로 서로 안 닿음), 줄 단서 rc[h]·cc[w], 처음부터 열린 코어 샘플 rev.
 *  - 풀이기: propagate(level) — 1: 줄(필요 0 → 전부 바위 / 필요 = 남은 칸 → 전부 결정) 2: + 연속 구간 용량 R3 / 3: + 한 칸 가정 R4.
 *  - 생성기는 풀이기(lv)가 판을 끝까지 풀고(= 해가 하나) lv-1 로는 못 푸는 판만 내놓는다. 풀이기에는 난수가 없다.
 *  - 저장은 bs 직속 평평한 숫자 키(dyd dyn dys dyb dym dyq dyf)와 공용 pk_d 뿐. 거래는 _play.tx(null,false,..) 한 번의 commit.
 */
(function () {
  'use strict';
  const root = (typeof window !== 'undefined') ? window : globalThis;
  const Z = root.SZFO;
  const SZF = root.SZF;
  if (!Z || !Z.play || !SZF) return;

  /* ------------------------------------------------------------------ 표 (균형 손잡이는 여기뿐) */
  const DAILY = {
    day0: 20799,                      // 2026-12-12 UTC = #1
    tries: 400,                       // 한 단계(relax)당 시도 수
    outline: '#1d1b2e',               // 결정 외곽선(가독성 시험 14)
    // luck·minUnk: 눈감고 찍어도 풀리는 판을 거르는 생성 조건(시작 상태의 모름 칸 ≥ minUnk, 그중 '근거 있는 칸' ≤ luck 비율). 시험 22 가 정한 손잡이
    tiers: {                          // 키: UTC 요일 0=일
      1: { w: 6, h: 6, k: 5, lv: 1, minTap: 4, g2: 1, bonus: 0, pips: 1, luck: 0.2, minUnk: 10 },
      2: { w: 6, h: 6, k: 6, lv: 1, minTap: 5, g2: 1, bonus: 0, pips: 2, luck: 0.15, minUnk: 9 },
      3: { w: 5, h: 6, k: 5, lv: 2, minTap: 4, g2: 1, bonus: 0, pips: 2, luck: 0.2, minUnk: 8 },
      4: { w: 6, h: 6, k: 6, lv: 2, minTap: 5, g2: 1, bonus: 3, pips: 3, luck: 0.2, minUnk: 8 },
      5: { w: 6, h: 6, k: 7, lv: 2, minTap: 5, g2: 2, bonus: 3, pips: 3, luck: 0.2, minUnk: 8 },
      6: { w: 6, h: 6, k: 7, lv: 3, minTap: 5, g2: 2, bonus: 6, pips: 5, luck: 0.2, minUnk: 8 },
      0: { w: 6, h: 7, k: 8, lv: 2, minTap: 6, g2: 2, bonus: 6, pips: 4, luck: 0.2, minUnk: 8 }
    },
    tutorial: { w: 5, h: 5, k: 4, lv: 1, minRev: 1, minTap: 3, g2: 1, bonus: 0, pips: 1 },
    reward: { tut: 8, auto: 6, s1: 8, s2: 12, s3: 16, dat3: 1, kitEvery: 7, kitAly: 20 },
    share: { url: 'luckyplz.com/games/frontier/', logMax: 24, titleMax: 40 }
  };

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const toInt = (v, a, b) => { v = Number(v); return (isFinite(v) ? clamp(Math.floor(v), a, b) : a); };
  const DAY = Z.play.dayOf;
  const dowOf = (day) => (((day + 4) % 7) + 7) % 7;
  const numOf = (day) => Math.max(1, day - DAILY.day0 + 1);

  /* ------------------------------------------------------------------ 격자 위상(이웃·줄)은 크기마다 한 번 */
  const TOPO = {};
  function topo(w, h) {
    const key = w + 'x' + h;
    if (TOPO[key]) return TOPO[key];
    const n = w * h, nb = [], lines = [];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const a = [];
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const X = x + dx, Y = y + dy;
          if (X >= 0 && Y >= 0 && X < w && Y < h) a.push(Y * w + X);
        }
        nb.push(a);
      }
    }
    for (let y = 0; y < h; y++) { const L = []; for (let x = 0; x < w; x++) L.push(y * w + x); lines.push(L); }
    for (let x = 0; x < w; x++) { const L = []; for (let y = 0; y < h; y++) L.push(y * w + x); lines.push(L); }
    return (TOPO[key] = { w, h, n, nb, lines });
  }
  const CTX = new WeakMap();
  function ctxOf(puz) {
    let c = CTX.get(puz);
    if (c) return c;
    const t = topo(puz.w, puz.h), clue = new Int8Array(puz.h + puz.w);
    for (let y = 0; y < puz.h; y++) clue[y] = puz.rc[y] | 0;
    for (let x = 0; x < puz.w; x++) clue[puz.h + x] = puz.cc[x] | 0;
    c = { w: t.w, h: t.h, n: t.n, nb: t.nb, lines: t.lines, clue, k: puz.k | 0 };
    CTX.set(puz, c);
    return c;
  }
  const lineRef = (cx, li) => (li < cx.h ? ['r', li] : ['c', li - cx.h]);

  /* ------------------------------------------------------------------ 풀이기 */
  // g: 0 모름 1 결정 2 바위. 모순이면 false. level 0 = 자동 정리(이웃 → 바위, 필요 0 → 바위)뿐
  function prop(cx, g, level) {
    const n = cx.n, nb = cx.nb, lines = cx.lines, clue = cx.clue;
    let ch = true;
    while (ch) {
      ch = false;
      for (let i = 0; i < n; i++) {
        if (g[i] !== 1) continue;
        const a = nb[i];
        for (let q = 0; q < a.length; q++) {
          const v = g[a[q]];
          if (v === 1) return false;
          if (v === 0) { g[a[q]] = 2; ch = true; }
        }
      }
      for (let li = 0; li < lines.length; li++) {
        const L = lines[li], m = L.length;
        let need = clue[li], u = 0;
        for (let t = 0; t < m; t++) { const v = g[L[t]]; if (v === 1) need--; else if (v === 0) u++; }
        if (need < 0) return false;
        if (u === 0) { if (need > 0) return false; continue; }
        if (need === 0) { for (let t = 0; t < m; t++) if (g[L[t]] === 0) g[L[t]] = 2; ch = true; continue; }
        if (level <= 0) continue;
        if (need > u) return false;
        if (level === 1) {
          if (need === u) { for (let t = 0; t < m; t++) if (g[L[t]] === 0) g[L[t]] = 1; ch = true; }
          continue;
        }
        let cap = 0, run = 0;
        for (let t = 0; t <= m; t++) { if (t < m && g[L[t]] === 0) run++; else { cap += (run + 1) >> 1; run = 0; } }
        if (need > cap) return false;
        if (need === cap) {
          run = 0;
          for (let t = 0; t <= m; t++) {
            if (t < m && g[L[t]] === 0) { run++; continue; }
            if (run & 1) { for (let s = t - run; s < t; s += 2) g[L[s]] = 1; ch = true; }
            run = 0;
          }
        }
      }
    }
    return true;
  }
  const count1 = (g) => { let c = 0; for (let i = 0; i < g.length; i++) if (g[i] === 1) c++; return c; };
  // R4: 모름 칸마다 '결정이라면 / 바위라면' 을 propagate(2) 로 본다. [index, 확정값] 목록
  function look(cx, g) {
    const out = [];
    for (let i = 0; i < g.length; i++) {
      if (g[i] !== 0) continue;
      const a = g.slice(); a[i] = 1;
      if (!prop(cx, a, 2)) { out.push([i, 2]); continue; }
      const b = g.slice(); b[i] = 2;
      if (!prop(cx, b, 2)) out.push([i, 1]);
    }
    return out;
  }
  // level 로 판을 끝까지 풀 수 있나(g 를 고정점까지 바꾼다)
  function solve(cx, g, level) {
    for (;;) {
      if (!prop(cx, g, Math.min(level, 2))) return false;
      if (count1(g) === cx.k) return true;
      if (level < 3) return false;
      const set = look(cx, g);
      if (!set.length) return false;
      for (let q = 0; q < set.length; q++) g[set[q][0]] = set[q][1];
    }
  }

  /* ------------------------------------------------------------------ 생성 */
  const shuffle = (r, a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; } return a; };
  function fresh(cx, rev, truth) {
    const g = new Int8Array(cx.n);
    for (let q = 0; q < rev.length; q++) g[rev[q][1] * cx.w + rev[q][0]] = rev[q][2];
    void truth;
    return g;
  }
  function attempt(r, w, h, k, lv, minRev, minTap, checkDown, luck, minUnk) {
    const t = topo(w, h), n = t.n;
    const order = shuffle(r, Array.from({ length: n }, (_, i) => i));
    const blocked = new Uint8Array(n), truth = new Uint8Array(n);
    let got = 0;
    for (let q = 0; q < n && got < k; q++) {
      const i = order[q];
      if (blocked[i]) continue;
      truth[i] = 1; got++; blocked[i] = 1;
      const a = t.nb[i]; for (let s = 0; s < a.length; s++) blocked[a[s]] = 1;
    }
    if (got < k) return null;
    const rc = new Array(h).fill(0), cc = new Array(w).fill(0), gems = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (truth[y * w + x]) { rc[y]++; cc[x]++; gems.push([x, y]); }
    const puz = { w, h, k, lv, gems, rc, cc, rev: [] };
    const cx = ctxOf(puz), pl = Math.min(lv, 2);
    let rev = [];
    // 코어 샘플: 풀이기가 끝까지 풀 때까지, 후보 8개 중 가장 많이 채워지는 칸을 연다
    for (let guard = 0; guard < n; guard++) {
      if (rev.length >= minRev && solve(cx, fresh(cx, rev), lv)) break;
      const g2 = fresh(cx, rev); prop(cx, g2, pl);
      const unk = []; for (let i = 0; i < n; i++) if (g2[i] === 0) unk.push(i);
      if (!unk.length) {                 // 풀이기가 이미 다 알지만 코어 샘플이 한 칸은 있어야 한다 → 아직 안 연 칸 아무거나
        const open = new Set(rev.map((e) => e[1] * w + e[0]));
        for (let i = 0; i < n; i++) if (!open.has(i)) unk.push(i);
      }
      if (!unk.length) break;
      let best = -1, bestFill = -1;
      for (let c = 0; c < 8; c++) {
        const i = unk[Math.floor(r() * unk.length)];
        const cg = g2.slice(); cg[i] = truth[i] ? 1 : 2;
        prop(cx, cg, pl);
        let fill = 0; for (let q = 0; q < n; q++) if (cg[q]) fill++;
        if (fill > bestFill) { bestFill = fill; best = i; }
      }
      rev.push([best % w, (best / w) | 0, truth[best] ? 1 : 2]);
    }
    // 가지치기: 빼도 풀리면 뺀다
    for (let i = 0; i < rev.length && rev.length > minRev;) {
      const trial = rev.slice(0, i).concat(rev.slice(i + 1));
      if (solve(cx, fresh(cx, trial), lv)) rev = trial; else i++;
    }
    if (!solve(cx, fresh(cx, rev), lv)) return null;
    let rg = 0; for (let q = 0; q < rev.length; q++) if (rev[q][2] === 1) rg++;
    if (k - rg < minTap) return null;
    if (checkDown && lv >= 2 && solve(cx, fresh(cx, rev), lv - 1)) return null;
    if (luck < 1) {                       // 눈감고 찍어도 풀리는 판을 거른다: 시작 상태에서 '근거 있는 칸' 비율이 luck 이하
      const g0 = fresh(cx, rev); prop(cx, g0, 0);
      const f0 = forced(cx, g0, lv);
      let u = 0, f = 0; for (let i = 0; i < n; i++) if (g0[i] === 0) { u++; if (f0[i]) f++; }
      if (u < minUnk || f > luck * u) return null;
    }
    puz.rev = rev.map((e) => [e[0], e[1], e[2]]);
    return puz;
  }
  // 낮은 규칙 단계(relax)로 내려가도 '눈감고 찍어도 풀리는 판 거르기'(luck·minUnk)는 그대로다. 깎는 것은 결정 최소 수(minTap)뿐
  function search(r, w, h, k, lv, minRev, minTap, luck, minUnk, tries, tag, out) {
    for (let relax = 0; relax <= 2; relax++) {
      for (let q = 0; q < tries; q++) {
        out.att++;
        const p = attempt(r, w, h, k, lv, minRev, minTap - relax, true, luck, minUnk);
        if (p) { p.relax = relax; p.down = 0; p.round = tag; return p; }
      }
    }
    if (lv > 1) {
      for (let q = 0; q < tries; q++) {
        out.att++;
        const p = attempt(r, w, h, k, lv - 1, minRev, minTap - 2, true, luck, minUnk);
        if (p) { p.relax = 2; p.down = 1; p.round = tag; return p; }
      }
    }
    return null;
  }
  // 마지막 안전망 — 크기별로 미리 구워 둔 판(생성기가 그 크기에서 만든 것. gems·rev 만 두고 줄 단서는 gems 에서 다시 센다). 시험이 모든 표 크기에 있는지, 풀리는지 본다
  /*lp-daily-baked:start*/
  const BAKED = {};
  BAKED['6x7k8l2'] = { w: 6, h: 7, lv: 2, gems: [[3,1],[5,1],[1,2],[5,3],[0,4],[2,4],[5,5],[1,6]], rev: [[1,2,1]] };
  BAKED['6x6k5l1'] = { w: 6, h: 6, lv: 1, gems: [[5,1],[4,3],[0,5],[2,5],[5,5]], rev: [[5,3,2]] };
  BAKED['6x6k6l1'] = { w: 6, h: 6, lv: 1, gems: [[4,0],[0,1],[2,2],[4,2],[0,3],[3,4]], rev: [[3,4,1]] };
  BAKED['5x6k5l2'] = { w: 5, h: 6, lv: 2, gems: [[2,0],[2,2],[4,3],[1,5],[3,5]], rev: [[2,2,1]] };
  BAKED['6x6k6l2'] = { w: 6, h: 6, lv: 2, gems: [[2,0],[4,0],[3,2],[0,3],[5,3],[3,4]], rev: [[5,3,1]] };
  BAKED['6x6k7l2'] = { w: 6, h: 6, lv: 2, gems: [[1,0],[5,1],[1,2],[3,3],[0,4],[5,4],[3,5]], rev: [[3,5,1],[1,4,2]] };
  BAKED['6x6k7l3'] = { w: 6, h: 6, lv: 3, gems: [[0,0],[5,1],[3,2],[1,3],[4,4],[0,5],[2,5]], rev: [[3,2,1],[0,0,1]] };
  BAKED['5x5k4l1'] = { w: 5, h: 5, lv: 1, gems: [[0,1],[3,1],[2,3],[0,4]], rev: [[2,3,1]] };
  /*lp-daily-baked:end*/
  function baked(tier) {
    const key = tier.w + 'x' + tier.h + 'k' + tier.k + 'l' + tier.lv;
    const b = BAKED[key] || BAKED[Object.keys(BAKED).filter((q) => q.indexOf(tier.w + 'x' + tier.h + 'k') === 0)[0]];
    if (!b) return null;
    const rc = new Array(b.h).fill(0), cc = new Array(b.w).fill(0);
    b.gems.forEach((q) => { rc[q[1]]++; cc[q[0]]++; });
    return { w: b.w, h: b.h, k: b.gems.length, lv: b.lv, gems: b.gems.map((q) => [q[0], q[1]]), rc, cc, rev: b.rev.map((q) => [q[0], q[1], q[2]]) };
  }
  function make(seed, tier) {
    const w = tier.w, h = tier.h, k = tier.k, lv = tier.lv, minRev = tier.minRev || 1, minTap = tier.minTap | 0;
    const luck = tier.luck || 1, minUnk = tier.minUnk | 0;
    const out = { att: 0 };
    let p = search(Z.play.mul(seed >>> 0), w, h, k, lv, minRev, minTap, luck, minUnk, DAILY.tries, 0, out);
    // 같은 날의 같은 판이 되도록: 씨앗에 라운드 번호를 섞어 다시 뽑는다(날마다 결정적, 실제로는 거의 오지 않는다)
    for (let round = 1; !p && round <= 6; round++) {
      p = search(Z.play.mul(Z.play.fnv('daily|re|' + (seed >>> 0) + '|' + round)), w, h, k, lv, minRev, minTap, luck, minUnk, DAILY.tries >> 1, round, out);
    }
    if (!p) { p = baked(tier); if (p) { p.relax = 4; p.down = 0; p.round = 99; } }
    if (!p) {                                  // 구운 판도 없는 크기(표를 바꾸고 굽지 않았다): 조건 없이 풀리는 판
      const r = Z.play.mul(Z.play.fnv('daily|re|' + (seed >>> 0) + '|free'));
      for (let q = 0; q < 20000 && !p; q++) { out.att++; p = attempt(r, w, h, k, Math.max(1, lv - 1), minRev, 0, false, 1, 0); }
      if (p) { p.relax = 3; p.down = 1; p.round = 100; }
    }
    if (!p) return null;
    p.att = out.att; p.seed = seed >>> 0;
    return p;
  }

  /* ------------------------------------------------------------------ 시간·씨앗·표 */
  const seedOf = (day) => Z.play.fnv('daily|' + day + '|v1');
  const seedPractice = (day, k) => Z.play.fnv('daily|' + day + '|pr|' + k);
  const seedTutorial = () => Z.play.fnv('daily|tutorial|v1');
  function tier(dow) {
    const t = DAILY.tiers[((((dow | 0) % 7) + 7) % 7)];
    return { w: t.w, h: t.h, k: t.k, lv: t.lv, minRev: 1, minTap: t.minTap, g2: t.g2, bonus: t.bonus, pips: t.pips, luck: t.luck || 1, minUnk: t.minUnk | 0 };
  }
  const tierTutorial = () => Object.assign({}, DAILY.tutorial);

  // (mode, day, k) → 판. 같은 키는 메모리에 캐시한다(생성은 화면을 열 때 한 번)
  const PCACHE = new Map();
  function puzzle(mode, day, k) {
    const key = mode === 'tutorial' ? 'T' : (mode === 'practice' ? 'P' + day + '|' + (k | 0) : 'D' + day);
    let p = PCACHE.get(key);
    if (p) return p;
    if (mode === 'tutorial') p = make(seedTutorial(), tierTutorial());
    else if (mode === 'practice') p = make(seedPractice(day, k | 0), tier(dowOf(day)));
    else p = make(seedOf(day), tier(dowOf(day)));
    if (!p) return null;
    PCACHE.set(key, p);
    if (PCACHE.size > 48) PCACHE.delete(PCACHE.keys().next().value);
    return p;
  }

  /* ------------------------------------------------------------------ 상태·다음 한 칸·자동 풀이·추측 */
  const gemSet = (puz) => { const s = new Uint8Array(puz.w * puz.h); puz.gems.forEach((q) => { s[q[1] * puz.w + q[0]] = 1; }); return s; };
  const dig = (puz, x, y) => (gemSet(puz)[y * puz.w + x] ? 1 : 2);
  const rows2d = (cx, g) => { const out = []; for (let y = 0; y < cx.h; y++) { const row = []; for (let x = 0; x < cx.w; x++) row.push(g[y * cx.w + x]); out.push(row); } return out; };
  const flat2d = (cx, rows) => { const g = new Int8Array(cx.n); for (let y = 0; y < cx.h; y++) for (let x = 0; x < cx.w; x++) g[y * cx.w + x] = (rows && rows[y] && rows[y][x]) | 0; return g; };

  // rev + dug(플레이어가 판 칸: [x,y] 또는 [x,y,v] — 값은 진실로 다시 정한다) → 자동 정리(이웃 → 바위, 필요 0 → 바위)까지. 결정은 절대 안 채운다
  function state(puz, dug) {
    const cx = ctxOf(puz), truth = gemSet(puz), g = new Int8Array(cx.n);
    puz.rev.forEach((e) => { g[e[1] * cx.w + e[0]] = e[2]; });
    (dug || []).forEach((e) => {
      if (!e) return;
      const x = e[0] | 0, y = e[1] | 0;
      if (x < 0 || y < 0 || x >= cx.w || y >= cx.h) return;
      g[y * cx.w + x] = truth[y * cx.w + x] ? 1 : 2;
    });
    prop(cx, g, 0);
    const found = count1(g);
    return { g: rows2d(cx, g), found, left: cx.k - found, done: found === cx.k };
  }
  function next(puz, st) {
    const cx = ctxOf(puz), g = flat2d(cx, st && st.g);
    if (count1(g) === cx.k) return null;
    const lv = puz.lv | 0, truth = gemSet(puz), w = cx.w;
    const mk = (i, v, rule, lines) => ({ x: i % w, y: (i / w) | 0, v, rule, lines });
    const need = (L, li) => { let nd = cx.clue[li], u = 0; for (let t = 0; t < L.length; t++) { const v = g[L[t]]; if (v === 1) nd--; else if (v === 0) u++; } return [nd, u]; };
    // A. 줄: 필요 = 남은 칸 → 전부 결정
    for (let li = 0; li < cx.lines.length; li++) {
      const L = cx.lines[li], nu = need(L, li);
      if (nu[1] > 0 && nu[0] === nu[1]) { for (let t = 0; t < L.length; t++) if (g[L[t]] === 0) return mk(L[t], 1, 'line', [lineRef(cx, li)]); }
    }
    // B. 용량 R3
    if (lv >= 2) {
      for (let li = 0; li < cx.lines.length; li++) {
        const L = cx.lines[li], nd = need(L, li)[0];
        if (nd <= 0) continue;
        let cap = 0, run = 0;
        for (let t = 0; t <= L.length; t++) { if (t < L.length && g[L[t]] === 0) run++; else { cap += (run + 1) >> 1; run = 0; } }
        if (nd !== cap) continue;
        run = 0;
        for (let t = 0; t <= L.length; t++) {
          if (t < L.length && g[L[t]] === 0) { run++; continue; }
          if (run & 1) return mk(L[t - run], 1, 'cap', [lineRef(cx, li)]);
          run = 0;
        }
      }
    }
    // C. 줄에서 남은 바위(필요 0)
    for (let li = 0; li < cx.lines.length; li++) {
      const L = cx.lines[li], nu = need(L, li);
      if (nu[1] > 0 && nu[0] === 0) { for (let t = 0; t < L.length; t++) if (g[L[t]] === 0) return mk(L[t], 2, 'line', [lineRef(cx, li)]); }
    }
    // D. 한 칸 가정(lv3 판. 안전망으로 낮은 판에서도 막히면 쓴다)
    const set = look(cx, g);
    if (set.length) {
      const pick = set.find((e) => e[1] === 1) || set[0];
      return mk(pick[0], pick[1], 'look', []);
    }
    for (let i = 0; i < cx.n; i++) if (g[i] === 0) return mk(i, truth[i] ? 1 : 2, 'look', []);
    return null;
  }
  function script(puz) {
    const steps = [], dug = [];
    for (let guard = 0; guard < puz.w * puz.h + 2; guard++) {
      const nx = next(puz, state(puz, dug));
      if (!nx) break;
      steps.push(nx); dug.push([nx.x, nx.y]);
    }
    return steps;
  }
  // 지금 상태에서 규칙 한 번으로 곧바로 확정되는 칸(값 1 결정 / 2 바위). 연쇄(다른 칸을 먼저 열어야 알 수 있는 칸)는 안 센다
  function forced(cx, g, lv) {
    const out = new Int8Array(cx.n), lines = cx.lines;
    for (let li = 0; li < lines.length; li++) {
      const L = lines[li], m = L.length;
      let need = cx.clue[li], u = 0;
      for (let t = 0; t < m; t++) { const v = g[L[t]]; if (v === 1) need--; else if (v === 0) u++; }
      if (u === 0) continue;
      if (need === 0) { for (let t = 0; t < m; t++) if (g[L[t]] === 0) out[L[t]] = 2; continue; }
      if (need === u) { for (let t = 0; t < m; t++) if (g[L[t]] === 0) out[L[t]] = 1; continue; }
      if (lv < 2) continue;
      let cap = 0, run = 0;
      for (let t = 0; t <= m; t++) { if (t < m && g[L[t]] === 0) run++; else { cap += (run + 1) >> 1; run = 0; } }
      if (need !== cap) continue;
      run = 0;
      for (let t = 0; t <= m; t++) {
        if (t < m && g[L[t]] === 0) { run++; continue; }
        if (run & 1) for (let s = t - run, o = 0; s < t; s++, o++) out[L[s]] = (o & 1) ? 2 : 1;
        run = 0;
      }
    }
    if (lv >= 3) {                         // 한 칸 가정은 쉬운 근거가 하나도 없을 때만 '근거'로 센다(풀이기가 막혔을 때만 R4 를 쓰는 것과 같다)
      let any = false; for (let i = 0; i < out.length; i++) if (out[i]) { any = true; break; }
      if (!any) { const set = look(cx, g); for (let q = 0; q < set.length; q++) out[set[q][0]] = set[q][1]; }
    }
    return out;
  }
  // (x,y) 가 모름 칸이고 규칙 한 번(줄 R2·용량 R3·lv3 의 한 칸 가정 R4)으로 확정되면 true — 칸을 눌러도 벌점 없는 '풀이 탭'
  // 판 전체를 끝까지 푸는 풀이기가 아니다: 전부 true 이면 별 3 이 공짜라서, 지금 눈에 보이는 근거가 있는 칸만 센다
  function isDeduced(puz, st, x, y) {
    const cx = ctxOf(puz);
    if (!(x >= 0 && y >= 0 && x < cx.w && y < cx.h)) return false;
    const g = flat2d(cx, st && st.g), i = y * cx.w + x;
    if (g[i] !== 0) return false;
    return forced(cx, g, puz.lv | 0)[i] === (gemSet(puz)[i] ? 1 : 2);
  }

  /* ------------------------------------------------------------------ 판정·보상·마스크 */
  function grade(o) {
    o = o || {};
    if (o.auto) return 1;
    const g = toInt(o.guess, 0, 99), hc = toInt(o.hintCell, 0, 99), g2 = toInt(o.g2, 0, 99);
    if (g === 0 && hc === 0) return 3;
    return (g + hc <= g2) ? 2 : 1;
  }
  function reward(stars, auto, bonus, nAfter, kitFree, kitNow) {
    const R = DAILY.reward, b = Math.max(0, bonus | 0);
    let aly, dat = 0;
    if (auto) aly = R.auto;
    else if (stars >= 3) { aly = R.s3 + b; dat = R.dat3; }
    else if (stars === 2) aly = R.s2 + b;
    else aly = R.s1;
    let kit = 0, aly2 = 0;
    if (nAfter > 0 && nAfter % R.kitEvery === 0) {
      if (kitFree && (kitNow | 0) < 6) kit = 1; else aly2 = R.kitAly;
    }
    return { aly, dat, kit, aly2 };
  }
  // 시계가 한참 앞섰다가 바로잡힌 기기: dyd 가 오늘보다 31일 넘게 앞이면 '오늘 + 30'으로 당기고 마스크를 그만큼 민다(읽기만 — 새 객체).
  // 마스크(32일)가 기억하는 날은 그대로 받은 날이고, 기억 밖으로 밀려난 '오늘'은 다시 받을 수 있다(잠기지 않는다).
  // '어제'(비트 31)는 받은 날로 친다 — 앞선 기기는 유예 하루를 잃는다(딱 31일 앞선 기기도 어제가 기억 밖이라 같다).
  // 이렇게 한 까닭: 예전 규칙 둘 — 마스크·연속을 지우기(같은 날을 몇 번이고), 기억 밖을 전부 '받은 날'로 막기(정직한 사람이 몇 달씩 잠김) — 보다 낫다.
  // 시계를 32일 넘게 오갈 때마다 얻는 것은 '먼 날 한 판 + 오늘 한 판' = 시계를 한 번 옮길 때마다 한 판이라,
  // 시계를 하루씩 앞당겨 받는 길(A14 에서 받아들인 한계)과 같은 빠르기다. 어제까지 열어 두면 그보다 빨라져서 닫았다. 연속(dys)은 건드리지 않는다
  function norm(dy, today) {
    const dyd = (dy && dy.dyd) | 0;
    if (today === undefined || today === null || !(today >= 0) || dyd - today <= 31) return dy;
    const sh = dyd - today - 30;
    return Object.assign({}, dy, { dyd: today + 30, dym: (((sh >= 32 ? 0 : ((dy.dym >>> 0) >>> sh)) | 0x80000000) >>> 0) });
  }
  // today 를 주면 norm 을 먼저 거친다(보기·카드·끝내기는 모두 준다)
  function claimed(dy, day, today) {
    dy = norm(dy, today);
    const dyd = (dy && dy.dyd) | 0;
    if (dyd === 0) return false;
    const g = dyd - day;
    if (g < 0) return false;
    // 마스크는 dyd 포함 32일만 기억한다. 그보다 오래된 날(정확히 31일 앞선 기기의 '어제' 같은 가장자리)은 받은 날로 본다 — 비트를 둘 자리가 없다
    if (g > 31) return true;
    return ((((dy.dym >>> 0) >>> g) & 1) === 1);
  }
  function streak(dy, today) {
    dy = norm(dy, today);
    const dyd = (dy && dy.dyd) | 0, anchor = Math.max(today, dyd), week = [];
    for (let j = 0; j < 7; j++) week.push(claimed(dy, anchor - 6 + j));
    return { run: (dy && dy.dys) | 0, best: (dy && dy.dyb) | 0, total: (dy && dy.dyn) | 0, week, showRun: dyd >= today - 1 && dyd > 0 };
  }
  const foundOf = (cells) => (cells || []).map((c) => [c[0] | 0, c[1] | 0]).sort((a, b) => (a[1] - b[1]) || (a[0] - b[0])).map((c) => c[0] + ',' + c[1]).join(';');
  function parseFound(s) {
    if (typeof s !== 'string' || s.length > 400) return null;
    const out = [];
    const parts = s.split(';');
    for (let i = 0; i < parts.length; i++) {
      const m = /^(\d{1,2}),(\d{1,2})$/.exec(parts[i]);
      if (!m) return null;
      out.push([+m[1], +m[2]]);
    }
    return out;
  }

  // 한 판을 끝냈을 때의 순수 판정. cx = {bs, now}, r = {mode:'daily'|'tutorial'|'practice', day, guess, wrong, hintCell, hintLine, auto, found, log}
  // 돌려주는 bs 는 dy*·pk_d·kit 가 이미 반영된 새 객체(보상이 없으면 cx.bs 그대로). d 는 이번에 늘어난 양(자원 합금·자료, kit 는 안내용 — bs 에 이미 들어 있다)
  function finish(cx, r) {
    const bs = cx.bs || {};
    r = r || {};
    const none = (why, extra) => Object.assign({ ok: false, why, bs, d: { aly: 0, dat: 0, kit: 0 }, kit: 0, rewarded: false, stars: 0, n: bs.dyn | 0, run: bs.dys | 0, best: bs.dyb | 0 }, extra || {});
    const today = DAY(cx.now);
    if (today < 0) return none('day');
    const mode = r.mode === 'tutorial' ? 'tutorial' : (r.mode === 'practice' ? 'practice' : 'daily');
    const day = mode === 'daily' ? Math.floor(Number(r.day)) : today;
    const auto = !!r.auto;
    const ti = mode === 'tutorial' ? tierTutorial() : tier(dowOf(isFinite(day) ? day : today));
    const stars = grade({ guess: r.guess, hintCell: r.hintCell, auto, g2: ti.g2 });
    const ok = (why, extra) => Object.assign({ ok: true, why, bs, d: { aly: 0, dat: 0, kit: 0 }, kit: 0, rewarded: false, stars, n: bs.dyn | 0, run: bs.dys | 0, best: bs.dyb | 0 }, extra || {});
    if (mode === 'practice') return ok('practice');
    const got = parseFound(r.found);
    const same = (p) => !!got && foundOf(got) === foundOf(p.gems);
    if (mode === 'tutorial') {
      if (!same(puzzle('tutorial'))) return none('none');
      if ((bs.dyf | 0) === 1) { const o = ok(); delete o.why; return o; }
      const nb = Object.assign({}, bs); nb.dyf = 1;
      return { ok: true, bs: nb, d: { aly: DAILY.reward.tut, dat: 0, kit: 0 }, kit: 0, rewarded: true, stars, n: bs.dyn | 0, run: bs.dys | 0, best: bs.dyb | 0, tutorial: true };
    }
    if (day !== today && day !== today - 1) return ok('old');
    if (!same(puzzle('daily', day))) return none('none');
    let nb = norm(Object.assign({}, bs), today);                    // 시계가 바로잡힌 기기는 당긴 dyd·민 마스크로 판정하고, 받을 때 그대로 저장한다
    if (claimed(nb, day)) return ok('claimed');
    const dyd = nb.dyd | 0;
    if (day > dyd) {
      const gap = day - dyd;
      nb.dym = gap >= 32 ? 1 : (((nb.dym >>> 0) << gap) | 1) >>> 0;
      nb.dys = (dyd !== 0 && gap === 1) ? (nb.dys | 0) + 1 : 1;
      nb.dyd = day;
    } else {
      nb.dym = ((nb.dym >>> 0) | ((1 << (dyd - day)) >>> 0)) >>> 0;
    }
    nb.dyn = Math.min(100000, (nb.dyn | 0) + 1);
    nb.dys = Math.min(nb.dys | 0, nb.dyn);
    nb.dyb = Math.max(nb.dyb | 0, nb.dys);
    nb.dyq = stars;
    const free = Z.play.kitFree(nb, today);
    const rw = reward(stars, auto, ti.bonus, nb.dyn, free, nb.kit | 0);
    if (rw.kit) nb = Z.play.kitTake(nb, today);
    return { ok: true, bs: nb, d: { aly: rw.aly + rw.aly2, dat: rw.dat, kit: rw.kit }, kit: rw.kit, rewarded: true, stars, n: nb.dyn, run: nb.dys, best: nb.dyb, aly2: rw.aly2, kit7: rw.kit > 0 || rw.aly2 > 0 };
  }

  // 공유문 3줄(120자 이하). 위치·줄 개수는 담지 않는다. info = {title, n, stars, log, auto}
  function share(info) {
    info = info || {};
    const title = String(info.title == null ? 'Daily Strata' : info.title).replace(/[^\p{L}\p{N} ]/gu, '').trim().slice(0, DAILY.share.titleMax) || 'Daily Strata';
    const n = toInt(info.n, 1, 999999), s = toInt(info.stars, 1, 3);
    let line2;
    if (info.auto) line2 = 'AUTO';
    else {
      let log = Array.from(String(info.log == null ? '' : info.log)).filter((c) => '◆◇·?'.indexOf(c) >= 0).join('');
      const a = Array.from(log);
      if (a.length > DAILY.share.logMax) log = a.slice(0, DAILY.share.logMax - 1).join('') + '…';
      line2 = log || '·';
    }
    return [title + ' #' + n + ' ' + '★'.repeat(s) + '☆'.repeat(3 - s), line2, DAILY.share.url].join('\n');
  }

  // 칸 크기(7.1~7.4절 공식, 칸 사이 2px). 세로: 머리 52 + 열 단서 28 + 규칙·바닥 128. 가로 폰: 판을 전치(rows=W, cols=H)
  function layout(vw, vh, W, H, wide) {
    if (wide) {
      const rows = W, cols = H;
      let c = Math.floor((vh - 4 - 24 - (rows - 1) * 2) / rows);
      c = clamp(c, vh < 300 ? 40 : 44, 52);
      return { c, rows, cols, transposed: true, bw: cols * c + (cols - 1) * 2 + 24, bh: rows * c + (rows - 1) * 2 + 24, clueW: 24 };
    }
    const m = vw >= 360 ? 12 : 8, cl = vw >= 360 ? 28 : 24;
    const cw = Math.floor((vw - 2 * m - cl - (W - 1) * 2) / W), cmax = vw >= 700 ? 64 : 58;
    const c = clamp(Math.min(cw, Math.floor((vh - 52 - 28 - 128 - (H - 1) * 2) / H)), 44, cmax);
    const bh = H * c + (H - 1) * 2 + 52 + 28 + 128;
    const base = { rows: H, cols: W, transposed: false, clueW: cl };
    if (bh <= vh) return Object.assign(base, { c, bw: W * c + (W - 1) * 2 + cl + 2 * m, bh, compact: false, scroll: false });
    // 짧은 세로 화면(브라우저 막대가 떠 있는 폰): 규칙 줄을 감추고 머리 48·바닥 64 로 줄인다. 칸은 44 밑으로 안 간다. 그래도 안 들어가면 판 기둥이 세로로 스크롤
    const c2 = clamp(Math.min(cw, Math.floor((vh - 48 - 28 - 64 - 14 - (H - 1) * 2) / H)), 44, cmax);   // 14 = 층 위아래 여백(4 + 10)
    const bh2 = H * c2 + (H - 1) * 2 + 48 + 28 + 64 + 14;
    return Object.assign(base, { c: c2, bw: W * c2 + (W - 1) * 2 + cl + 2 * m, bh: bh2, compact: true, scroll: bh2 > vh });
  }

  Z.daily = {
    TABLE: DAILY,
    dayOf: DAY, dowOf, numOf, seedOf, seedPractice, seedTutorial, tier, tierTutorial,
    make, puzzle, baked, state, next, script, dig, isDeduced,
    grade, reward, claimed, streak, finish, share, foundOf, layout,
    _forced: forced, _ctx: ctxOf,
    _solve: function (puz, level) { const cx = ctxOf(puz), g = fresh(cx, puz.rev); return solve(cx, g, level); },
    _topo: topo
  };

  /* ------------------------------------------------------------------ 저장 거래 (SZF.outpostOps.daily) */
  const O = SZF.outpostOps;
  if (!O || !O._play) { if (typeof module !== 'undefined' && module.exports) module.exports = Z.daily; return; }
  const P = O._play;
  const S = () => SZF.save.get();
  const bsOk = (bs) => !!bs && typeof bs === 'object' && (bs.v | 0) <= Z.V;

  function view(now) {
    now = (now === undefined || now === null) ? SZF.now() : now;
    const bs = S().bs || {}, day = DAY(now);
    if (day < 0) return null;
    const cl = claimed(bs, day, day), tut = (bs.dyf | 0) === 0;
    return {
      day, num: numOf(day), tier: tier(dowOf(day)), seed: seedOf(day), tutorial: tut,
      claimed: cl, canReward: !cl, streak: streak(bs, day), practiceOnly: false
    };
  }
  const pack = (r) => {
    const o = { ok: !!r.ok, rewarded: !!r.rewarded, stars: r.stars | 0, aly: r.d ? r.d.aly | 0 : 0, dat: r.d ? r.d.dat | 0 : 0, kit: r.kit | 0, n: r.n | 0, run: r.run | 0, best: r.best | 0 };
    if (r.why) o.why = r.why;
    if (r.aly2) o.aly2 = r.aly2 | 0;
    if (r.kit7) o.kit7 = true;
    if (r.tutorial) o.tutorial = true;
    return o;
  };
  function finishOp(res) {
    res = res || {};
    try { SZF.save.sync(); } catch (e) { /* 현재 캐시로 */ }
    if (!bsOk(S().bs)) return { ok: false, why: 'none' };
    const pre = finish({ bs: S().bs, now: SZF.now() }, res);
    if (!pre.ok || !pre.rewarded) return pack(pre);          // 쓸 것이 없으면 commit 도 없다(저장 불변)
    const out = P.tx(null, false, (c) => {
      const r = finish({ bs: c.bs, now: c.now }, res);       // 다른 탭이 먼저 받았을 수 있어 거래 안에서 다시 판정
      if (!r.ok || !r.rewarded) throw { __opfail: true, r: pack(r) };
      P.put(c, null, r.bs, { aly: r.d.aly, dat: r.d.dat }, 0);   // kit 는 r.bs 에 이미 들어 있다(put 에 또 주지 않는다)
      return pack(r);
    });
    if (out && out.ok && out.rewarded) P.done(null, 'daily');
    return out;
  }
  function card(id, now) {
    void id;
    now = (now === undefined || now === null) ? SZF.now() : now;
    const bs = S().bs || {}, day = DAY(now);
    const base = { play: 'daily', n: null, m: null, hint: ['aly', 'dat'] };
    if (day < 0) return Object.assign(base, { state: 'wait', fresh: false, isNew: false, stars: null, hint: [] });
    const cl = claimed(bs, day, day), isNew = (bs.dyf | 0) === 0;
    return Object.assign(base, { state: cl ? 'done' : 'ready', fresh: isNew || !cl, isNew, stars: cl ? (bs.dyq | 0) || null : null });
  }
  O.daily = { view, finish: finishOp, card };
  if (typeof module !== 'undefined' && module.exports) module.exports = Z.daily;
})();
