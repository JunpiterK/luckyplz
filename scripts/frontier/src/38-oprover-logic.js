/* 38-oprover-logic.js — 탐사차 길 긋기(Rover route): 상수 표 · 순수 규칙(SZFO.rover) · 저장 거래(SZF.outpostOps.rover).
 * 원천: docs/spacez_frontier/OUTPOST_PLAY.md 8.C(C3~C6)·3절(보상)·7절(계약). 화면은 55-oprover.js.
 * DOM·시계·무작위 호출 없음. 난수는 SZFO.play.mul / SZFO.play.fnv 뿐, 시계는 SZF.now() 뿐.
 * 36(SZFO)·37(SZF.outpostOps._play) 뒤에 실린다. SZFO 가 없는 페이지(온라인 전쟁 방)에서는 아무 일도 하지 않는다.
 *
 * 한눈에 (화면이 부르는 것)
 *   SZFO.rover.make(seed,{sec,bright,first}) → Board     판 만들기(순수)
 *   SZFO.rover.extend(board, route, cell)    → {status, route}   한 칸 긋기·지우기
 *   SZFO.rover.judge(board, route, {auto})   → {ok, why?, walk, cost, got, stars, vec}
 *   SZF.outpostOps.rover.view(id, now?)      → 오늘 슬롯 3개·현재 판
 *   SZF.outpostOps.rover.go(id,{d,k,route,auto}) → 저장 거래 1회
 */
(function () {
  'use strict';
  const root = (typeof window !== 'undefined') ? window : globalThis;
  const Z = root.SZFO;
  if (!Z || !Z.play) return;                                   // 규칙 파일이 없는 페이지
  const P = Z.play;

  /* ───────────────────────── 상수 표 (손잡이는 여기뿐) ───────────────────────── */
  const W = 7, H = 10, N = W * H, BASE = 66, INF = 1e9;
  const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];             // 위·오른쪽·아래·왼쪽 (타이브레이크 고정 순서)
  // sec 별: rough = 거친 땅 확률 바탕, walls = 벽 개수, slack = 전지 여유(B = opt + slack), aly/prp = 표본 하나의 보상
  const RV = {
    1: { rough: 0.16, walls: 3, slack: 3, aly: 4, prp: 4 },
    2: { rough: 0.20, walls: 4, slack: 3, aly: 4, prp: 5 },
    3: { rough: 0.24, walls: 4, slack: 3, aly: 5, prp: 5 },
    4: { rough: 0.28, walls: 5, slack: 3, aly: 5, prp: 6 },
    5: { rough: 0.32, walls: 5, slack: 3, aly: 6, prp: 7 },
    water: 8, food: 3, kitToAly: 12,                             // ★2↑ 물·식량, 키트 문이 막힐 때 대신 주는 합금
    firstSlack: 6,                                               // 첫 판 전지 여유
    kitTries: 2,                                                 // 키트는 그 슬롯의 첫 두 번의 ▶ 안에서만
    maxRoute: 64,                                                // 긋는 길 최대 길이(칸 수, 패드 포함)
    brightPhi: 0.1,                                              // φ 가 이 값 이상이면 밝은 곳
    darkRough: 0.05,                                             // 어두운 곳의 거친 땅 가산
    garB: 2,                                                     // 탐사차고: 전지 +2 (RV[1..5] 줄에는 키를 더하지 않는다 — 시험이 그 모양을 고정한다)
    garS: 1                                                      // 탐사차고: 별 셋 여유 +1 (opt + 1 + garS)
  };
  // 17곳 연출용 중력 g(m/s²) → 껑충뛰기 높이. 규칙에는 쓰이지 않는다
  const G = { m01: 1.62, m06: 1.62, m07: 0.0057, m08: 3.71, m09: 0.28, m12: 1.43, m13: 1.31, m14: 1.31, m16: 1.35, m17: 0.113, m18: 0.079, m19: 0.78, m20: 0.62, m21: 0.5, m23: 0.001, m24: 11, m25: 9.8 };
  const KINDS = ['rock', 'ice', 'chip'];
  const KIND_PERMS = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
  const PERMS = [[1, 2, 3], [1, 3, 2], [2, 1, 3], [2, 3, 1], [3, 1, 2], [3, 2, 1]];   // 점 번호: 0 = 패드, 1..3 = 표본
  const FALLBACK = [43, 40, 17];                                // (1,6) (5,5) (3,2)

  /* ───────────────────────── 작은 도우미 ───────────────────────── */
  const isInt = (n) => typeof n === 'number' && isFinite(n) && Math.floor(n) === n;
  const isCell = (c) => isInt(c) && c >= 0 && c < N;
  const cx = (c) => c % W;
  const cy = (c) => (c / W) | 0;
  const adj = (a, b) => Math.abs(cx(a) - cx(b)) + Math.abs(cy(a) - cy(b)) === 1;
  const manh = (a, b) => Math.abs(cx(a) - cx(b)) + Math.abs(cy(a) - cy(b));
  const cost1 = (t, i) => (t[i] === 1 ? 2 : 1);
  const clampSec = (s) => { s = Math.floor(+s); return s >= 1 && s <= 5 ? s : 1; };
  const dayOf = (ms) => P.dayOf(ms);
  const effDay = (rvd, ms) => { const dn = dayOf(ms); if (dn < 0) return -1; return Math.max(P.clampDay(rvd | 0, dn), dn); };
  const seedOf = (day, k, sec) => P.fnv('rv|' + day + '|' + k + '|' + sec);
  const seedPractice = (day, n, sec) => P.fnv('rvp|' + day + '|' + n + '|' + sec);
  const hopPx = (id) => { const g = G[id]; if (!(g > 0)) return 6; return Math.max(4, Math.min(16, Math.round(4 * Math.sqrt(4 / g)))); };

  /* ───────────────────────── 최단 거리 (Dijkstra, 배열 스캔 O(V²)) ─────────────────────────
   * 비용 = '들어가는 칸'의 값(평지 1·거친 땅 2). 막힌 칸(t>=2)은 못 지나간다. 엄격 부등호 + 낮은 번호 먼저라 타이브레이크가 고정이다. */
  function dij(t, src) {
    const d = new Array(N).fill(INF), prev = new Array(N).fill(-1), done = new Array(N).fill(false);
    d[src] = 0;
    for (;;) {
      let b = -1;
      for (let i = 0; i < N; i++) if (!done[i] && d[i] < INF && (b < 0 || d[i] < d[b])) b = i;
      if (b < 0) break;
      done[b] = true;
      const x = b % W, y = (b / W) | 0;
      for (let q = 0; q < 4; q++) {
        const nx = x + DIRS[q][0], ny = y + DIRS[q][1];
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const j = ny * W + nx;
        if (t[j] >= 2) continue;
        const nd = d[b] + (t[j] === 1 ? 2 : 1);
        if (nd < d[j]) { d[j] = nd; prev[j] = b; }
      }
    }
    return { d: d, prev: prev };
  }
  const pathTo = (R, src, dst) => {                              // src 다음 칸부터 dst 까지(dst 포함). 못 가면 null
    if (R.d[dst] >= INF) return null;
    const out = [];
    for (let c = dst; c !== src; c = R.prev[c]) { out.push(c); if (c < 0 || out.length > N) return null; }
    return out.reverse();
  };
  // 각 칸에서 패드까지의 최소 비용(역방향 Dijkstra). 전지 줄의 reserve 가 이것이다
  function homeCosts(t) {
    const d = new Array(N).fill(INF), done = new Array(N).fill(false);
    d[BASE] = 0;
    for (;;) {
      let b = -1;
      for (let i = 0; i < N; i++) if (!done[i] && d[i] < INF && (b < 0 || d[i] < d[b])) b = i;
      if (b < 0) break;
      done[b] = true;
      const x = b % W, y = (b / W) | 0, enter = cost1(t, b);
      for (let q = 0; q < 4; q++) {
        const nx = x + DIRS[q][0], ny = y + DIRS[q][1];
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const j = ny * W + nx;
        if (t[j] >= 2) continue;
        const nd = d[b] + enter;                                 // j → b 로 들어가는 값은 b 칸의 비용
        if (nd < d[j]) d[j] = nd;
      }
    }
    return d;
  }

  /* ───────────────────────── solve ───────────────────────── */
  function solveRaw(t, cells) {
    const pts = [BASE].concat(cells), R = pts.map((p) => dij(t, p));
    const M = (i, j) => R[i].d[pts[j]];
    const costs = PERMS.map((p) => M(0, p[0]) + M(p[0], p[1]) + M(p[1], p[2]) + M(p[2], 0));
    let bi = 0;
    for (let i = 1; i < 6; i++) if (costs[i] < costs[bi]) bi = i;
    // 욕심쟁이: 가장 가까운 표본부터(동률은 낮은 번호), 구간마다 최단 경로
    let cur = 0, left = [1, 2, 3], g = 0; const gorder = [];
    while (left.length) {
      const k = left.reduce((p, q) => (M(cur, q) < M(cur, p) ? q : p));
      g += M(cur, k); gorder.push(k - 1); cur = k; left = left.filter((x) => x !== k);
    }
    g += M(cur, 0);
    return { opt: costs[bi], cyc: [costs[0], costs[1], costs[2]], bestOrder: PERMS[bi].map((x) => x - 1), g: g, gorder: gorder, R: R, pts: pts };
  }
  const rawCache = new WeakMap();
  function rawOf(board) {
    let r = rawCache.get(board);
    if (!r) { r = solveRaw(board.t, board.s.map((s) => s.c)); rawCache.set(board, r); }
    return r;
  }
  const solveCache = new WeakMap();
  // {opt, cyc:[3 닫힌 순환 비용], bestOrder:[표본 번호 3], walk:[칸…] (패드에서 시작해 패드로 끝), greedy:{cost, order}}
  function solve(board) {
    let o = solveCache.get(board);
    if (o) return o;
    const r = rawOf(board);
    const walk = [BASE];
    const seq = [0].concat(r.bestOrder.map((i) => i + 1), [0]);
    for (let i = 0; i + 1 < seq.length; i++) {
      const a = seq[i], b = seq[i + 1], seg = pathTo(r.R[a], r.pts[a], r.pts[b]);
      if (seg) for (let q = 0; q < seg.length; q++) walk.push(seg[q]);
    }
    o = { opt: r.opt, cyc: r.cyc.slice(), bestOrder: r.bestOrder.slice(), walk: walk, greedy: { cost: r.g, order: r.gorder.slice() } };
    solveCache.set(board, o);
    return o;
  }
  function dist(board, src) { return dij(board.t, src); }
  const homeCache = new WeakMap();
  function distHome(board) {
    let d = homeCache.get(board);
    if (!d) { d = homeCosts(board.t); homeCache.set(board, d); }
    return d;
  }

  /* ───────────────────────── make ───────────────────────── */
  function freezeBoard(b) {
    Object.freeze(b.t); b.s.forEach((s) => Object.freeze(s)); Object.freeze(b.s); Object.freeze(b.order);
    return Object.freeze(b);
  }
  function make(seed, o) {
    seed = seed >>> 0;
    o = o || {};
    const sec = clampSec(o.sec), bright = !!o.bright, first = !!o.first, gar = (+o.gar > 0) ? 1 : 0, T = RV[sec];
    const trap = (seed % 100) < 70;
    const finish = (t, cells, raw, j, fb, kinds) => {
      const slack = first ? RV.firstSlack : T.slack;
      const b = {
        v: 1, w: W, h: H, t: t, base: BASE,
        s: cells.map((c, i) => ({ c: c, kind: KINDS[kinds[i]] })),
        B: raw.opt + (fb ? 3 : slack) + (gar ? RV.garB : 0), opt: raw.opt, slack: fb ? 3 : slack, order: raw.bestOrder.slice(),
        bright: bright, first: first, fb: fb, sec: sec, seed: seed
      };
      if (gar) b.gar = 1;                                          // 맨 끝 열쇠. 0 이면 지금 판과 같은 JSON
      rawCache.set(b, raw);
      return freezeBoard(b);
    };
    for (let j = 0; j < 60; j++) {
      const r = P.mul(P.fnv(seed + '|g' + j));
      const t = new Array(N).fill(0);
      const rp = T.rough + (bright ? 0 : RV.darkRough);
      const nb = 2 + (sec >= 3 ? 1 : 0);
      for (let n = 0; n < nb; n++) {
        const px = Math.floor(r() * 7), py = Math.floor(r() * 8);
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
          if (Math.abs(dx) + Math.abs(dy) > 2) continue;
          const x = px + dx, y = py + dy;
          if (x < 0 || y < 0 || x >= W || y >= H) continue;
          if (r() < Math.min(0.9, rp * 3.2)) t[y * W + x] = 1;
        }
      }
      const nw = first ? 1 : T.walls;
      for (let n = 0; n < nw; n++) {
        const hor = r() < 0.5, len = 2 + Math.floor(r() * 2), x = Math.floor(r() * 7), y = Math.floor(r() * 8), ty = r() < 0.5 ? 2 : 3;
        for (let k = 0; k < len; k++) {
          const xx = x + (hor ? k : 0), yy = y + (hor ? 0 : k);
          if (xx < W && yy < H - 1) t[yy * W + xx] = ty;         // 맨 아랫줄은 늘 비운다
        }
      }
      [66, 59, 65, 67].forEach((c) => { t[c] = 0; });
      const d = dij(t, BASE).d;
      const bands = first ? [[3, 5], [4, 7], [5, 8]] : [[3, 5], [4, 7], [5, 9]];
      const cells = []; let ok = true;
      for (let bi = 0; bi < bands.length; bi++) {
        const lo = bands[bi][0], hi = bands[bi][1], cand = [];
        for (let i = 0; i < N; i++) {
          if (t[i] < 2 && d[i] >= lo && d[i] <= hi && i !== BASE && cells.every((q) => manh(q, i) >= 3)) cand.push(i);
        }
        if (!cand.length) { ok = false; break; }
        cells.push(cand[Math.floor(r() * cand.length)]);
      }
      if (!ok) continue;
      const kp = KIND_PERMS[Math.floor(r() * 6)];
      const raw = solveRaw(t, cells);
      const spread = Math.max(raw.cyc[0], raw.cyc[1], raw.cyc[2]) - Math.min(raw.cyc[0], raw.cyc[1], raw.cyc[2]);
      if (raw.opt > (first ? 20 : 28)) continue;
      if (!first && j < 40) {
        if (spread < 3) continue;
        if (trap && raw.g <= raw.opt + 1) continue;
      }
      return finish(t, cells, raw, j, 0, kp);
    }
    // 폴백: 빈 들판 + 고정 표본 3개. 늘 유효하다
    const t = new Array(N).fill(0);
    const kp = KIND_PERMS[P.fnv(seed + '|fk') % 6];
    return finish(t, FALLBACK.slice(), solveRaw(t, FALLBACK), 60, 2, kp);
  }

  /* ───────────────────────── 길: 긋기 · 이음 · 심판 ───────────────────────── */
  const sampleAt = (board, c) => { for (let i = 0; i < 3; i++) if (board.s[i].c === c) return i; return -1; };
  function used(board, route) {
    let u = 0;
    for (let i = 1; i < route.length; i++) u += cost1(board.t, route[i]);
    return u;
  }
  // 한 번에 인접 칸 하나. status: far | blocked | erase | turn | add | over
  function extend(board, route, cell) {
    if (!Array.isArray(route) || !route.length) return { status: 'far', route: route };
    const tail = route[route.length - 1];
    if (!isCell(cell) || !adj(tail, cell)) return { status: 'far', route: route };
    if (board.t[cell] >= 2) return { status: 'blocked', route: route };
    const back = route.length >= 2 && route[route.length - 2] === cell;
    if (back && sampleAt(board, tail) < 0) return { status: 'erase', route: route.slice(0, -1) };
    if (route.length >= RV.maxRoute || used(board, route) + cost1(board.t, cell) > board.B) return { status: 'over', route: route };
    return { status: back ? 'turn' : 'add', route: route.concat([cell]) };
  }
  // 꼬리에서 패드까지 최단 길(꼬리 다음 칸부터 패드까지). 꼬리가 패드면 []. 못 가면 null
  function home(board, route) {
    const tail = route[route.length - 1];
    if (tail === BASE) return [];
    return pathTo(dij(board.t, tail), tail, BASE);
  }
  function validRoute(board, route) {
    if (!Array.isArray(route) || route.length < 1 || route.length > RV.maxRoute || route[0] !== BASE) return false;
    for (let i = 0; i < route.length; i++) {
      const c = route[i];
      if (!isCell(c) || board.t[c] >= 2) return false;
      if (i > 0 && !adj(route[i - 1], c)) return false;
    }
    return true;
  }
  function judge(board, route, o) {
    const auto = !!(o && o.auto);
    if (!validRoute(board, route)) return { ok: false, why: 'bad' };
    const hm = home(board, route);
    if (!hm) return { ok: false, why: 'bad' };
    const walk = route.concat(hm), cost = used(board, walk);
    if (cost > board.B) return { ok: false, why: 'over', cost: cost, walk: walk };
    const got = [];
    for (let i = 0; i < walk.length; i++) { const s = sampleAt(board, walk[i]); if (s >= 0 && got.indexOf(s) < 0) got.push(s); }
    if (!got.length) return { ok: false, why: 'none', cost: cost, walk: walk };
    const stars = auto ? 0 : (got.length === 3 ? (cost <= board.opt + 1 + (board.gar ? RV.garS : 0) ? 3 : 2) : 1);
    const T = RV[board.sec], has = (kind) => got.some((i) => board.s[i].kind === kind);
    const vec = { aly: 0, prp: 0, dat: 0, water: 0, food: 0, kit: 0 };
    if (auto) {                                                   // 자동: 줍은 표본의 절반(내림), 나머지는 없음
      if (has('rock')) vec.aly = Math.floor(T.aly / 2);
      if (has('ice')) vec.prp = Math.floor(T.prp / 2);
    } else {
      if (has('rock')) vec.aly = T.aly;
      if (has('ice')) vec.prp = T.prp;
      if (has('chip')) vec.dat = 1;
      if (stars >= 2) { vec.water = RV.water; vec.food = RV.food; }
      if (stars === 3) vec.kit = 1;
    }
    return { ok: true, walk: walk, cost: cost, got: got, stars: stars, vec: vec };
  }
  // 자동: 패드에서 가장 가까운(동률은 낮은 번호) '돌아올 전지가 남는' 표본을 차례로 간 뒤 귀환. 패드에서 끝나는 닫힌 길을 돌려준다
  function autoRoute(board) {
    const rd = distHome(board);
    let route = [BASE], u = 0;
    for (;;) {
      const cur = route[route.length - 1], R = dij(board.t, cur);
      let best = -1, bd = INF;
      for (let i = 0; i < 3; i++) {
        const c = board.s[i].c;
        if (route.indexOf(c) >= 0 || R.d[c] >= INF) continue;
        if (u + R.d[c] + rd[c] > board.B) continue;
        if (R.d[c] < bd) { bd = R.d[c]; best = i; }
      }
      if (best < 0) break;
      const seg = pathTo(R, cur, board.s[best].c);
      route = route.concat(seg); u += bd;
    }
    const hm = home(board, route);
    return hm ? route.concat(hm) : route;
  }

  /* ───────────────────────── 슬롯 기록 24비트 ───────────────────────── */
  const FIELDS = [['aly', 0, 5, 20], ['prp', 5, 5, 20], ['dat', 10, 1, 1], ['water', 11, 4, 12], ['food', 15, 3, 4], ['kit', 18, 1, 1], ['stars', 19, 2, 3], ['done', 21, 1, 1], ['tries', 22, 2, 3]];
  const zeroSlot = () => ({ aly: 0, prp: 0, dat: 0, water: 0, food: 0, kit: 0, stars: 0, done: 0, tries: 0 });
  function pack(r) {
    let n = 0;
    FIELDS.forEach((f) => {
      let v = Math.floor(+(r && r[f[0]]) || 0);
      if (v < 0) v = 0; if (v > f[3]) v = f[3];
      n += v * Math.pow(2, f[1]);
    });
    return n;
  }
  // 정수가 아니거나 24비트 밖이거나 필드가 표 범위(aly·prp>20, water>12, food>4)를 넘으면 '없는 슬롯'(전부 0)
  function unpack(n) {
    if (!isInt(n) || n < 0 || n > 16777215) return zeroSlot();
    const o = {};
    for (let i = 0; i < FIELDS.length; i++) {
      const f = FIELDS[i], v = Math.floor(n / Math.pow(2, f[1])) % Math.pow(2, f[2]);
      if (v > f[3]) return zeroSlot();
      o[f[0]] = v;
    }
    return o;
  }

  /* ───────────────────────── 지불 ───────────────────────── */
  const COMPS = ['aly', 'prp', 'dat', 'water', 'food', 'kit'];
  // 슬롯 기록만으로 '키트 대신 합금'을 받았는지 안다: 합금이 어느 구역의 표본 값보다도 크면 그 12 가 들어 있다(저장 비트를 더하지 않는다).
  // 슬롯은 계정 것이라 다른 구역의 개척지에서 낸 슬롯을 지금 구역 값과 견주면 틀린다 → 가장 큰 표본 값(MAXALY)과 견준다. 표본 값 + kitToAly 가 MAXALY 보다 커야 한다(지금 4+12 > 6)
  const MAXALY = Math.max(RV[1].aly, RV[2].aly, RV[3].aly, RV[4].aly, RV[5].aly);
  const swapPaid = (s) => (((s && s.aly) | 0) > MAXALY);
  // 이 슬롯이 하루 한 번의 '키트 또는 합금' 기회를 이미 썼나
  const bonusUsed = (s, sec) => !!(s && (s.kit || swapPaid(s, sec)));
  /* pay(board, res, auto, paid, ctx) → {vec, diff}
   *   res  = judge() 결과(ok)         paid = 그 슬롯에 이미 낸 값(unpack 한 것)
   *   ctx  = { tries: ▶ 를 누르기 전 수동 횟수, kitOk: SZFO.play.kitFree(bs, day), datOther / kitOther: 오늘 다른 슬롯이 이미 dat·kit 을 받았나 }
   * vec = 이 판이 줄 수 있는 총량, diff = max(0, vec − paid) = 이번에 새로 내는 양 */
  function pay(board, res, auto, paid, ctx) {
    paid = paid || zeroSlot(); ctx = ctx || {};
    const vec = { aly: res.vec.aly | 0, prp: res.vec.prp | 0, dat: 0, water: 0, food: 0, kit: 0 };
    if (!auto) {
      vec.water = res.vec.water | 0; vec.food = res.vec.food | 0;
      if (res.vec.dat && (paid.dat || !ctx.datOther)) vec.dat = 1;   // 하루 계정 전체 1회
      // 키트 '또는' 대신 합금은 하루 한 번의 기회다(세 슬롯 통틀어). 다른 슬롯이 이미 썼으면(kitOther) 이 슬롯은 못 받는다
      if (res.stars === 3 && (ctx.tries | 0) < RV.kitTries && !ctx.kitOther) {
        if (paid.kit) vec.kit = 1;                                 // 이미 받은 키트는 그대로
        else if (ctx.kitOk && !swapPaid(paid, board.sec)) vec.kit = 1;   // 하루 키트 문이 열려 있고 이 슬롯이 합금을 받은 적 없을 때만
        else vec.aly += RV.kitToAly;                               // 문이 막혔거나 이미 합금을 받았으면 합금으로(이미 낸 건 diff 0)
      }
    }
    const diff = {};
    COMPS.forEach((k) => { diff[k] = Math.max(0, (vec[k] | 0) - (paid[k] | 0)); });
    return { vec: vec, diff: diff };
  }

  /* ───────────────────────── 공개: SZFO.rover ───────────────────────── */
  const rover = {
    TABLE: RV, G: G, hopPx: hopPx,
    dayOf: dayOf, effDay: effDay, seedOf: seedOf, seedPractice: seedPractice,
    make: make, dist: dist, distHome: distHome, solve: solve, extend: extend, used: used, home: home, judge: judge, autoRoute: autoRoute,
    pay: pay, pack: pack, unpack: unpack, cost1: cost1, bonusUsed: bonusUsed
  };
  Z.rover = rover;

  /* ───────────────────────── SZF.outpostOps.rover (저장 거래) ───────────────────────── */
  const SZF = root.SZF;
  const OPS = SZF && SZF.outpostOps;
  if (OPS && OPS._play) {
    const play = OPS._play;
    const fail = (why) => ({ __opfail: true, r: { ok: false, why: why } });
    const S = () => SZF.save.get();
    const nowOf = (now) => ((now === undefined || now === null) ? SZF.now() : now);
    const bcache = new Map();
    // 같은 (seed,sec,밝기,첫 판)은 같은 판이라 메모리에 둔다(규칙은 순수). 판은 얼어 있어 돌려줘도 안전하다
    function boardOf(env, bs, day, k, gar) {
      gar = gar ? 1 : 0;
      const first = k === 0 && (((bs.rv_f | 0) === 0) || ((bs.rv_f | 0) === day));
      const bright = (+env.phi || 0) >= RV.brightPhi, sec = clampSec(env.sec);
      const seed = seedOf(day, k, sec), key = seed + '|' + sec + '|' + (bright ? 1 : 0) + '|' + (first ? 1 : 0) + '|' + gar;
      let b = bcache.get(key);
      if (!b) { b = make(seed, { sec: sec, bright: bright, first: first, gar: gar }); if (bcache.size >= 24) bcache.delete(bcache.keys().next().value); bcache.set(key, b); }
      return b;
    }
    const slotsOf = (bs, day) => {
      const live = (bs.rv_d | 0) >= day;                          // 저장된 날이 오늘보다 옛날이면 전부 비었다
      return [0, 1, 2].map((k) => (live ? unpack(bs['rv_' + k]) : zeroSlot()));
    };
    // 이 땅의 탐사차고가 일하고 있나(0/1). base 가 없으면 0
    const garOf = (base, env, now) => (base && Z.yard && Z.yard.gar ? (Z.yard.gar(base, env, now) ? 1 : 0) : 0);
    const hintOf = (s) => (s.tries | 0) >= RV.kitTries && (s.stars | 0) < 3;
    const paidOf = (s) => ({ aly: s.aly, prp: s.prp, dat: s.dat, water: s.water, food: s.food, kit: s.kit });

    function view(id, now) {
      now = nowOf(now);
      const day = effDay(S().bs.rv_d, now);
      if (day < 0) return null;
      const env = SZF.econ.outpostEnv(now)[id];
      if (!env) return null;
      const bs = S().bs, sl = slotsOf(bs, day);
      const gar = garOf(bs.b && bs.b[id], env, now);
      let cur = 3;
      for (let k = 0; k < 3; k++) if (!sl[k].done) { cur = k; break; }
      const slots = sl.map((s, k) => ({ k: k, open: k === 0 || !!sl[k - 1].done, done: !!s.done, stars: s.stars, tries: s.tries, hint: hintOf(s), paid: paidOf(s) }));
      const practice = cur === 3;
      const board = practice ? make(seedPractice(day, 0, clampSec(env.sec)), { sec: env.sec, bright: (+env.phi || 0) >= RV.brightPhi, first: false, gar: gar }) : boardOf(env, bs, day, cur, gar);
      return { id: id, day: day, until: P.untilMs(now), hours: P.hoursLeft(now), sec: board.sec, bright: board.bright, slots: slots, cur: cur, practice: practice, board: board, hintAuto: cur < 3 ? slots[cur].hint : false, hop: hopPx(id), gar: gar };
    }
    // 슬롯 k 의 판(다시 하기·구경용). 읽기 전용
    function boardFor(id, k, now) {
      now = nowOf(now);
      const day = effDay(S().bs.rv_d, now), env = SZF.econ.outpostEnv(now)[id];
      if (day < 0 || !env || !(k === 0 || k === 1 || k === 2)) return null;
      const bs = S().bs;
      return boardOf(env, bs, day, k, garOf(bs.b && bs.b[id], env, now));
    }
    // 연습 판: 세 슬롯이 다 끝났을 때. 저장·보상 없음, n 은 화면의 메모리 카운터
    function practice(id, n, now) {
      now = nowOf(now);
      const day = effDay(S().bs.rv_d, now), env = SZF.econ.outpostEnv(now)[id];
      if (day < 0 || !env) return null;
      n = Math.max(0, Math.floor(+n) || 0);
      return { day: day, n: n, board: make(seedPractice(day, n, clampSec(env.sec)), { sec: env.sec, bright: (+env.phi || 0) >= RV.brightPhi, first: false, gar: garOf(S().bs.b && S().bs.b[id], env, now) }) };
    }

    // go 의 계산(저장에 쓰지 않음). 저장 밖(같은 결과 미리 보기)과 거래 안(권위)이 같은 함수를 쓴다
    function plan(bs, env, now, a, gar) {
      const day = effDay(bs.rv_d, now);
      if (day < 0) return { ok: false, why: 'day' };
      if (!a || a.d !== day) return { ok: false, why: 'stale' };
      const k = a.k;
      if (!(k === 0 || k === 1 || k === 2)) return { ok: false, why: 'bad' };
      const sl = slotsOf(bs, day);
      if (k > 0 && !sl[k - 1].done) return { ok: false, why: 'locked' };
      const board = boardOf(env, bs, day, k, gar), auto = !!a.auto;
      const route = auto ? autoRoute(board) : a.route;
      const res = judge(board, route, { auto: auto });
      if (!res.ok) return { ok: false, why: res.why };
      const old = sl[k], paid = paidOf(old);
      const ctx = {
        tries: old.tries, kitOk: P.kitFree(bs, day),
        datOther: sl.some((s, i) => i !== k && s.dat), kitOther: sl.some((s, i) => i !== k && bonusUsed(s, board.sec))
      };
      const pv = pay(board, res, auto, paid, ctx);
      const nw = Object.assign({}, old);
      COMPS.forEach((c) => { nw[c] = Math.max(paid[c], pv.vec[c]); });
      nw.stars = Math.max(old.stars, res.stars); nw.done = 1;
      if (!auto) nw.tries = Math.min(3, old.tries + 1);
      const same = pack(nw) === pack(old);                         // 새로 내는 것도, 별도, 횟수도 그대로
      return { ok: true, same: same, day: day, k: k, board: board, res: res, vec: pv.vec, diff: pv.diff, old: old, nw: nw, sl: sl };
    }
    const resOf = (p) => ({ walk: p.res.walk, cost: p.res.cost, got: p.res.got, stars: p.res.stars, B: p.board.B, opt: p.board.opt });
    const zeroPay = () => ({ aly: 0, prp: 0, dat: 0, water: 0, food: 0, kit: 0 });

    function go(id, a) {
      const z = Z; const now = SZF.now();
      try { SZF.save.sync(); } catch (e) { /* 현재 캐시로 */ }
      const s = S();
      const env = SZF.econ.outpostEnv(now)[id];
      if (!env || !s.bs || typeof s.bs !== 'object' || (s.bs.v | 0) > z.V || !(s.bs.b && s.bs.b[id])) return { ok: false, why: 'none' };
      // 바뀔 게 없으면 쓰지 않는다(연출용으로 res 만)
      const p0 = plan(s.bs, env, now, a, garOf(s.bs.b[id], env, now));
      if (!p0.ok) return { ok: false, why: p0.why };
      if (p0.same) return { ok: true, res: resOf(p0), pay: zeroPay(), k: p0.k, same: true };
      const r = play.tx(id, true, (c) => {
        const p = plan(c.bs, c.env, c.now, a, garOf(c.base, c.env, c.now));
        if (!p.ok) throw fail(p.why);
        if (p.same) return { ok: true, res: resOf(p), pay: zeroPay(), k: p.k, same: true };
        let bs = Object.assign({}, c.bs);
        if ((bs.rv_d | 0) < p.day) { bs.rv_0 = 0; bs.rv_1 = 0; bs.rv_2 = 0; }   // 날이 정말 바뀌었다
        bs.rv_d = p.day;
        bs.rv_f = (bs.rv_f | 0) || p.day;
        bs['rv_' + p.k] = pack(p.nw);
        if (p.diff.kit) bs = P.kitTake(bs, p.day);                  // 키트 +1(상한 6)·하루 키트 문 닫기
        // 물·식량은 이 개척지 저장 상한까지만 들어간다. 받을 자격(paid)은 상한에 잘려도 그대로 적는다
        let base = null, gotW = 0, gotF = 0;
        if (p.diff.water || p.diff.food) {
          const st = z.steady(c.base, c.env, c.now);
          const roomW = Math.max(0, st.water.cap - Math.min(st.water.cap, +c.base.w || 0));
          const roomF = Math.max(0, st.food.cap - Math.min(st.food.cap, +c.base.f || 0));
          gotW = Math.min(p.diff.water, roomW); gotF = Math.min(p.diff.food, roomF);
          if (gotW > 0 || gotF > 0) { base = Object.assign({}, c.base); base.w = (+c.base.w || 0) + gotW; base.f = (+c.base.f || 0) + gotF; }
        }
        play.put(c, base, bs, { aly: p.diff.aly, prp: p.diff.prp, dat: p.diff.dat }, 0);
        return { ok: true, res: resOf(p), pay: { aly: p.diff.aly, prp: p.diff.prp, dat: p.diff.dat, water: gotW, food: gotF, kit: p.diff.kit }, k: p.k, same: false, slot: p.nw };
      });
      if (r && r.ok && !r.same) play.done(id, 'rover');
      return r;
    }

    function card(id, now) {
      now = nowOf(now);
      const bs = S().bs, day = effDay(bs.rv_d, now);
      const sl = day < 0 ? [zeroSlot(), zeroSlot(), zeroSlot()] : slotsOf(bs, day);
      const n = sl.reduce((m, s) => m + (s.done ? 1 : 0), 0);
      const stars = sl.reduce((m, s) => Math.max(m, s.done ? s.stars : 0), 0);
      return {
        play: 'rover', state: n >= 3 ? 'done' : (n > 0 ? 'doing' : 'ready'),
        fresh: !sl[0].done, isNew: (bs.rv_f | 0) === 0, n: n, m: 3, stars: stars, hint: ['aly', 'prp', 'dat']
      };
    }

    OPS.rover = { view: view, go: go, card: card, boardFor: boardFor, practice: practice };
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = rover;
})();
