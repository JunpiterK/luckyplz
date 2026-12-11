/* 30-rules.js - SZFR: Link War (링크 워) rules engine, bots, maps.
 * Pure + deterministic: nothing random from the platform, no clock, no DOM. Classic script (no import/export).
 * State is plain JSON. resolve() never mutates its input.
 * Rule layers (state.rules bitmask) are described in DESIGN.md section 6.
 *
 * Event log state.L = [[round, [event...]], ...] (last 2 rounds). Event kinds:
 *   ['m',seat,from,to,n]            move executed
 *   ['l',seat,from,to,n]            order lagged one round (LAG, node was cut off)
 *   ['b',seat,node,'R'|'Y']         built
 *   ['a',seat,node,n]               armed (+n fleet at a Yard)
 *   ['g',seat,node,n]               home auto-reinforcement (no BUILD layer)
 *   ['x',node,[[seat,A,die,dmg]..],winnerSeat|-1(neutral guard)|null(stand-off),mode]
 *                                    clash; mode 'b' bounce, 'p' protected push-out, 'o' open-space damage;
 *                                    seat -1 = neutral guard, A = strength after defender bonus
 *   ['f',node,seat,prevOwner]       node flipped / claimed
 *   ['c',seat,[nodes]]              nodes that lost their link this round
 *   ['u',seat,n,at,to]              pushed back to a safe node
 *   ['r',seat,n,at,to]              recalled home (half returns)
 *   ['o',seat,n]                    fleet lost (open space or nowhere to go)
 *   ['y',seat,n,node]               strand: cut-off fleet cannibalised parts
 *   ['d',node]                      debris left (no building for 2 rounds)
 *   ['t',seat,node,n]               tow-back drop after elimination
 *   ['e',seat]                      eliminated for good
 *
 * 성채 시나리오(지도 ms, SIEGE.md 3.2): 지도에 setup 블록이 있을 때만 켜진다. 다른 지도는 한 글자도 달라지지 않는다.
 *   newGame 옵션: { map:'ms', att:0|1 }  att = 공격 좌석 번호(기본 0). 나머지 한 좌석이 수비. 사람은 어느 쪽이든 앉을 수 있고 봇도 양쪽을 한다.
 *                 { hold:n }  성채를 마지막 n 라운드 연속 쥐어야 공격 승(기본 setup.hold = 1). 측정용 변형.
 *   state.sc = { t:'siege', c:성채 노드, att:공격 좌석, inc:[좌석별 소득], hold:n, k:공격이 성채를 연속으로 쥔 라운드 수 }
 *   승패: winner() -> { seat, why }  why = 'taken' 공격 승(마지막 라운드 끝에 성채를 쥐었거나 수비가 전멸) /
 *         'held' 시간이 다 됐는데 공격이 성채를 못 쥠(수비 승) / 'repelled' 공격이 전멸(수비 승, 중간에 끝남).
 *   거점 과반 2라운드(link)와 허브 점수 판정(score)은 이 시나리오에서 평가하지 않는다. 재건(rec) 없음.
 */
(function () {
  'use strict';
  const root = (typeof window !== 'undefined') ? window : globalThis;

  const RULE = Object.freeze({ NET: 1, BUILD: 2, KESSLER: 4, LAG: 8, DICE: 16, UPKEEP: 32, ALL: 63 });

  // 조정 가능한 수치는 전부 여기 한 곳. 온라인 방은 같은 파일을 쓰므로 호스트·게스트가 같다.
  const CFG = {
    orders: 3,        // 라운드당 명령 수
    range: 3,         // 중계기 한 칸이 덮는 '빛 지연 예산'
    startFleet: 4, startP: 6, baseIncome: 3,
    costR: 6, costY: 8, armMax: 4,
    garr: 1, garrHome: 2,     // 구조물 수비대(피해 없음)
    defMul: 1.0,              // 구조물 노드의 주인이 방어할 때 곱(1.0 = 수비대 가산만)
    dmg: 0.6,                 // 열린 공간 피해 계수
    upkeepDiv: 6,             // UPKEEP: floor(함대합/6)
    strand: 0.25,             // LAG: 끊긴 노드 함대 손실
    reinforce: 2,             // BUILD 없을 때 본거지 자동 증원
    lateRounds: 3, lateStyle: 0.4, lateMin: 0.4,   // L2: 막판(남은 라운드 이하) 앞서지 못하면 위험 감수 배율
    botSlip: 0.1,             // L2 가 명령 한 칸을 건너뛸 확률
    spareY: 3, spareG: 3,     // 3인전의 빈 본거지 '자유 항구'
    debris: 2, tow: 3, hubWin: 2
  };

  const BLOCS = ['commons', 'league', 'assembly', 'choir', 'free', 'lantern'];

  // ---------------------------------------------------------------- maps
  function nd(ko, en, x, y, hub, orbit, yld, guard, vista, home) {
    return { name: { ko: ko, en: en }, x: x, y: y, hub: !!hub, orbit: !!orbit, yield: yld, guard: guard, vista: vista, home: home === undefined ? -1 : home };
  }
  function finish(id, seats, rounds, nodes, lanes) {
    nodes.forEach(function (n, i) { n.id = i; });
    return { id: id, seats: seats, rounds: rounds, nodes: nodes, lanes: lanes, homes: nodes.filter(function (n) { return n.home >= 0; }).sort(function (a, b) { return a.home - b.home; }).map(function (n) { return n.id; }) };
  }

  // m0: 앞마당 (7노드) — m1 을 줄인 것. 점대칭.
  const M0 = finish('m0', [2, 2], 6, [
    nd('새벽 닻', 'Dawn Anchor', 50, 90, 0, 1, 2, 0, 's008', 0),
    nd('자갈 길목', 'Rubble Reach', 22, 72, 0, 0, 1, 0, 's087'),
    nd('고리 궁정', 'Ring Court', 18, 50, 1, 1, 3, 1, 's002'),
    nd('유리 달', 'Glass Moon', 50, 50, 1, 0, 2, 2, 's062'),
    nd('푸른 모루', 'Blue Anvil', 82, 50, 1, 1, 3, 1, 's036'),
    nd('불똥 길', 'Spark Lane', 78, 28, 0, 0, 1, 0, 's060'),
    nd('저녁 닻', 'Dusk Anchor', 50, 10, 0, 1, 2, 0, 's090', 1)
  ], [[0, 1, 1], [1, 2, 1], [0, 3, 1], [3, 2, 1], [6, 5, 1], [5, 4, 1], [6, 3, 1], [3, 4, 1]]);

  // m1: 요람 (12노드, 2인) — war.md 좌표 그대로. 점대칭 sigma(i)=11-i.
  const M1 = finish('m1', [2, 2], 8, [
    nd('새벽 닻', 'Dawn Anchor', 50, 90, 0, 1, 2, 0, 's008', 0),
    nd('자갈 길목', 'Rubble Reach', 22, 76, 0, 1, 1, 0, 's087'),
    nd('쌍꼬리 길목', 'Twin-Tail Pass', 78, 76, 0, 1, 1, 0, 's043'),
    nd('달지기 관문', 'Moonmaker Gate', 50, 66, 0, 0, 2, 0, 's014'),
    nd('고리 궁정', 'Ring Court', 15, 50, 1, 1, 3, 1, 's002'),
    nd('유리 달', 'Glass Moon', 38, 50, 1, 0, 2, 1, 's062'),
    nd('물기둥 정원', 'Plume Garden', 62, 50, 1, 0, 2, 1, 's092'),
    nd('푸른 모루', 'Blue Anvil', 85, 50, 1, 1, 3, 1, 's036'),
    nd('물결 쌍둥이', 'Tide Pair', 50, 34, 0, 0, 2, 0, 's084'),
    nd('불똥 길', 'Spark Lane', 22, 24, 0, 1, 1, 0, 's060'),
    nd('먼지 장막', 'Dust Veil', 78, 24, 0, 1, 1, 0, 's050'),
    nd('저녁 닻', 'Dusk Anchor', 50, 10, 0, 1, 2, 0, 's090', 1)
  ], [[0, 1, 1], [0, 2, 1], [0, 3, 1], [1, 3, 1], [2, 3, 1], [1, 4, 2], [2, 7, 2], [3, 5, 1], [3, 6, 1], [4, 5, 1], [5, 6, 1], [6, 7, 1],
      [11, 10, 1], [11, 9, 1], [11, 8, 1], [10, 8, 1], [9, 8, 1], [10, 7, 2], [9, 4, 2], [8, 6, 1], [8, 5, 1]]);

  // m2: 얼음 띠 (16노드, 3~4인) — 회전·거울 대칭(블록 4개씩, k -> k+1). 3인이면 3번 본거지는 빈 '자유 항구'.
  // 0-3 본거지 | 4-7 관문 | 8-11 가장자리 길목 | 12-15 허브
  const M2 = (function () {
    const nodes = [
      nd('요람 부두', 'Cradle Quay', 12, 90, 0, 1, 2, 0, 's016', 0),
      nd('붉은 부두', 'Red Quay', 88, 90, 0, 1, 2, 0, 's024', 1),
      nd('안개 부두', 'Haze Dock', 88, 10, 0, 1, 2, 0, 's048', 2),
      nd('먼 항구', 'Far Harbor', 12, 10, 0, 1, 2, 0, 's058', 3),
      nd('불씨 달', 'Ember Moon', 30, 78, 0, 1, 1, 0, 's028'),
      nd('슬래그 섬', 'Slag Isle', 70, 78, 0, 1, 1, 0, 's071'),
      nd('간헐천 계단', 'Geyser Step', 70, 22, 0, 1, 1, 0, 's092'),
      nd('물결 쌍둥이', 'Tide Pair', 30, 22, 0, 1, 1, 0, 's084'),
      nd('자갈 길목', 'Rubble Reach', 50, 90, 0, 0, 2, 0, 's087'),
      nd('쌍꼬리 길목', 'Twin-Tail Pass', 86, 50, 0, 0, 2, 0, 's043'),
      nd('불똥 길', 'Spark Lane', 50, 10, 0, 0, 2, 0, 's060'),
      nd('먼지 장막', 'Dust Veil', 14, 50, 0, 0, 2, 0, 's050'),
      nd('고리 궁정', 'Ring Court', 38, 62, 1, 0, 3, 1, 's002'),
      nd('달지기', 'Moonmaker', 62, 62, 1, 0, 3, 1, 's014'),
      nd('유리 달', 'Glass Moon', 62, 38, 1, 0, 3, 1, 's062'),
      nd('푸른 모루', 'Blue Anvil', 38, 38, 1, 0, 3, 1, 's036')
    ];
    const lanes = [];
    for (let k = 0; k < 4; k++) {
      const k1 = (k + 1) % 4;
      lanes.push([k, 4 + k, 1]);            // 본거지 - 관문
      lanes.push([k, 8 + k, 1]);            // 본거지 - 양옆 가장자리 길목(거울 대칭을 위해 둘 다)
      lanes.push([k, 8 + (k + 3) % 4, 1]);
      lanes.push([4 + k, 8 + k, 1]);        // 관문 - 가장자리
      lanes.push([8 + k, 4 + k1, 1]);       // 가장자리 - 다음 관문
      lanes.push([12 + k, 4 + k, 1]);       // 허브 - 관문
      lanes.push([12 + k, 12 + k1, 1]);     // 허브 사각형
    }
    return finish('m2', [3, 4], 8, nodes, lanes);
  })();

  // ms: 성채 지도 (11노드·19길, 2인 비대칭 — 공격 좌석 대 수비 좌석). 유일한 허브 = 가운데 성채(노드 5).
  // 비대칭 시작이 균형의 핵심: 성채에 조선소를 두면 수비가 무적이 되므로 성채는 중계만, 공격이 더 많이 들고 시작한다.
  // 본거지 0 = 공격(아래), 1 = 수비(위). setup.slot[역할] = { p:시작 추진제, inc:라운드 소득, own:[[노드, 구조물비트, 함대], ...] }
  const MS = (function () {
    const nodes = [
      nd('출격 부두', 'Launch Quay', 16, 90, 0, 1, 2, 0, 's008', 0),
      nd('둘째 초소', 'Second Post', 84, 90, 0, 1, 1, 0, 's087'),
      nd('서쪽 길목', 'West Reach', 24, 68, 0, 1, 1, 1, 's043'),
      nd('동쪽 길목', 'East Reach', 76, 68, 0, 1, 1, 1, 's060'),
      nd('남쪽 갈림길', 'South Fork', 50, 76, 0, 0, 2, 1, 's014'),
      nd('성채', 'The Keep', 50, 50, 1, 1, 3, 0, 's002'),
      nd('서쪽 초소', 'West Picket', 20, 46, 0, 1, 1, 0, 's062'),
      nd('동쪽 초소', 'East Picket', 80, 46, 0, 1, 1, 0, 's036'),
      nd('북서 길목', 'North-West Reach', 32, 26, 0, 0, 1, 0, 's084'),
      nd('북동 길목', 'North-East Reach', 68, 26, 0, 0, 1, 0, 's050'),
      nd('수비대 부두', 'Garrison Quay', 50, 10, 0, 1, 2, 0, 's090', 1)
    ];
    const lanes = [[0, 2, 1], [1, 3, 1], [0, 4, 1], [1, 4, 1], [2, 4, 1], [3, 4, 1], [4, 5, 1], [2, 5, 1], [3, 5, 1], [2, 6, 1], [3, 7, 1],
      [6, 5, 1], [7, 5, 1], [6, 8, 1], [7, 9, 1], [8, 5, 1], [9, 5, 1], [8, 10, 1], [9, 10, 1]];
    const m = finish('ms', [2, 2], 8, nodes, lanes);
    m.setup = { c: 5, hold: 1, slot: [
      { p: 10, inc: 5, own: [[0, 3, 6], [1, 0, 6]] },
      { p: 6, inc: 3, own: [[10, 3, 3], [5, 1, 3], [6, 0, 1], [7, 0, 1], [8, 0, 0], [9, 0, 0]] }
    ] };
    return m;
  })();

  const MAPS = { m0: M0, m1: M1, m2: M2, ms: MS };

  const _G = {};
  function G(id) {
    if (_G[id]) return _G[id];
    const m = MAPS[id], n = m.nodes.length, adj = [];
    for (let i = 0; i < n; i++) adj.push([]);
    const len = {};
    m.lanes.forEach(function (l) {
      adj[l[0]].push([l[1], l[2]]); adj[l[1]].push([l[0], l[2]]);
      len[l[0] + ',' + l[1]] = l[2]; len[l[1] + ',' + l[0]] = l[2];
    });
    adj.forEach(function (a) { a.sort(function (p, q) { return p[0] - q[0]; }); });
    const hubs = [];
    m.nodes.forEach(function (x, i) { if (x.hub) hubs.push(i); });
    return (_G[id] = { m: m, n: n, adj: adj, len: len, hubs: hubs });
  }

  // ---------------------------------------------------------------- rng
  function hash32(s) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
    return h >>> 0;
  }
  function mulberry(a) {
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  // rng(seed)(label) -> 라벨마다 독립 스트림. 같은 (seed,label) 이면 항상 같은 수열.
  function rng(seed) {
    const s = String(seed);
    return function (label) { return mulberry(hash32(s + '|' + label)); };
  }

  // ---------------------------------------------------------------- helpers
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function F(st, i, seat) { return st.N[i].f[seat] | 0; }
  function nodeYield(st, i) { const m = G(st.map).m.nodes[i]; return (m.home >= st.n) ? CFG.spareY : m.yield; }
  function nodeGuard(st, i) {
    const nn = st.N[i]; if (nn.gl || nn.o >= 0) return 0;
    const m = G(st.map).m.nodes[i]; return (m.home >= st.n) ? CFG.spareG : m.guard;
  }
  function garrisonOf(nn) { return nn.s === 3 ? CFG.garrHome : (nn.s > 0 ? CFG.garr : 0); }
  function totalFleet(st, seat) { let t = 0; for (let i = 0; i < st.N.length; i++) t += st.N[i].f[seat] | 0; return t; }
  function ownedCount(st, seat) { let t = 0; for (let i = 0; i < st.N.length; i++) if (st.N[i].o === seat) t++; return t; }

  // 연결 계산: rem[i] >= 0 이면 연결. own/relay 는 Uint8Array. 가상 변경 검토용으로 분리했다.
  function linkRem(g, own, relay, home) {
    const n = g.n, rem = new Int8Array(n).fill(-1), q = [];
    let src = -1;
    if (home >= 0 && own[home] && relay[home]) src = home;
    else for (let i = 0; i < n; i++) if (own[i] && relay[i]) { src = i; break; }
    const srcs = [];
    if (src >= 0) { rem[src] = CFG.range; q.push(src); srcs.push(src); }
    while (q.length) {
      const u = q.pop(), r = rem[u], a = g.adj[u];
      for (let k = 0; k < a.length; k++) {
        const v = a[k][0], l = a[k][1];
        if (!own[v] || l > r) continue;
        let nr = r - l; if (relay[v]) nr = CFG.range;
        if (nr > rem[v]) { rem[v] = nr; q.push(v); }
      }
    }
    return rem;
  }
  function ownFlags(st, seat) {
    const n = st.N.length, own = new Uint8Array(n);
    for (let i = 0; i < n; i++) if (st.N[i].o === seat) own[i] = 1;
    return own;
  }
  function relayFlags(st) {
    const n = st.N.length, rl = new Uint8Array(n);
    for (let i = 0; i < n; i++) if (st.N[i].s & 1) rl[i] = 1;
    return rl;
  }
  // 좌석별 연결 플래그(Uint8Array) 배열. NET 이 꺼져 있으면 가진 노드 전부가 연결이다.
  function computeNet(st) {
    const g = G(st.map), relay = relayFlags(st), out = [];
    for (let s = 0; s < st.n; s++) {
      const own = ownFlags(st, s);
      if (!(st.rules & RULE.NET)) { out.push(own); continue; }
      const rem = linkRem(g, own, relay, st.S[s].h), lk = new Uint8Array(g.n);
      for (let i = 0; i < g.n; i++) if (rem[i] >= 0) lk[i] = 1;
      out.push(lk);
    }
    return out;
  }
  function flagsToList(f) { const o = []; for (let i = 0; i < f.length; i++) if (f[i]) o.push(i); return o; }

  function scoreFrom(st, lk) {
    const g = G(st.map), out = [];
    for (let s = 0; s < st.n; s++) {
      let hubs = 0, nodes = 0;
      for (let i = 0; i < g.n; i++) if (lk[s][i]) { nodes++; if (g.m.nodes[i].hub) hubs++; }
      out.push({ hubs: hubs, nodes: nodes, fleet: totalFleet(st, s) });
    }
    return out;
  }
  function cmpScore(a, b) { return (a.hubs - b.hubs) || (a.nodes - b.nodes) || (a.fleet - b.fleet); }

  function aliveCount(st) { let c = 0; for (let s = 0; s < st.n; s++) if (st.S[s].a) c++; return c; }

  // ---------------------------------------------------------------- newGame
  function newGame(o) {
    o = o || {};
    const m = MAPS[o.map] || M1, id = m.id;
    let seats = (o.seats && o.seats.length) ? o.seats.slice() : [{}, {}];
    const lo = (id === 'm2' && !o.free) ? 4 : m.seats[0], hi = m.seats[1];   // 3인전은 4번째 자리를 봇이 채운다(자유 항구판은 free:true)
    while (seats.length < lo) seats.push({ bot: 1 });
    if (seats.length > hi) seats.length = hi;
    const rules = (o.rules === undefined || o.rules === null) ? RULE.ALL : (o.rules & RULE.ALL);
    const R = Math.max(1, Math.min(30, (o.rounds | 0) || 8));
    const st = { v: 1, map: id, n: seats.length, r: 0, R: R, rules: rules, seed: (o.seed === undefined ? 1 : o.seed), mods: null, S: [], N: [], q: [], L: [] };
    seats.forEach(function (sd, i) {
      sd = sd || {};
      const S = { b: sd.bloc || BLOCS[i], h: m.homes[i], p: (rules & RULE.BUILD) ? CFG.startP : 0, a: 1, rec: 1, hs: 0, bot: sd.bot ? (sd.bot | 0) : 0 };
      if (sd.name) S.nm = String(sd.name).slice(0, 24);
      st.S.push(S);
    });
    m.nodes.forEach(function () { st.N.push({ o: -1, s: 0, d: 0, gl: 0, f: {} }); });
    if (m.setup) {
      // 성채 시나리오: 좌석 att 가 공격(setup.slot[0]), 다른 좌석이 수비(setup.slot[1]). 재건 없음.
      const att = (o.att | 0) === 1 ? 1 : 0, hold = Math.max(1, Math.min(R, (o.hold | 0) || (m.setup.hold | 0) || 1));
      st.sc = { t: 'siege', c: m.setup.c, att: att, inc: [0, 0], hold: hold, k: 0 };
      st.S.forEach(function (S, i) {
        const sp = m.setup.slot[i === att ? 0 : 1];
        S.h = m.homes[i === att ? 0 : 1]; S.rec = 0;
        S.p = (rules & RULE.BUILD) ? sp.p : 0;
        st.sc.inc[i] = sp.inc;
        sp.own.forEach(function (x) { const nn = st.N[x[0]]; nn.o = i; nn.s = x[1]; nn.gl = 1; if (x[2]) nn.f[i] = x[2]; });
      });
      return st;
    }
    st.S.forEach(function (S, i) { const nn = st.N[S.h]; nn.o = i; nn.s = 3; nn.gl = 1; nn.f[i] = CFG.startFleet; });
    return st;
  }

  // ---------------------------------------------------------------- orders
  function lanesOk(g, a, b) { return g.len[a + ',' + b] !== undefined; }
  function isInt(x) { return typeof x === 'number' && isFinite(x) && Math.floor(x) === x; }

  // 명령 정리: 앞의 3칸만 보고, 불법은 버린다. 절대 던지지 않는다.
  function valid(st, seat, orders) {
    const out = [];
    try {
      if (!st || !Array.isArray(orders) || !st.S[seat] || !st.S[seat].a || winnerOf(st)) return out;
      const g = G(st.map), rules = st.rules, S = st.S[seat];
      const net = (rules & RULE.NET) ? computeNet(st)[seat] : null;
      let P = S.p;
      const gone = {}, armed = {}, built = {};
      const list = orders.slice(0, CFG.orders);
      for (let k = 0; k < list.length; k++) {
        const o = list[k];
        if (!Array.isArray(o)) continue;
        if (o[0] === 'm') {
          const from = o[1], to = o[2], n = o[3];
          if (!isInt(from) || !isInt(to) || !isInt(n) || n < 1 || from < 0 || to < 0 || from >= g.n || to >= g.n) continue;
          if (!lanesOk(g, from, to)) continue;
          const have = F(st, from, seat) - (gone[from] || 0);
          if (n > have) continue;
          gone[from] = (gone[from] || 0) + n;
          out.push(['m', from, to, n]);
        } else if (o[0] === 'b' && (rules & RULE.BUILD)) {
          const node = o[1], kind = o[2];
          if (!isInt(node) || node < 0 || node >= g.n || (kind !== 'R' && kind !== 'Y')) continue;
          const nn = st.N[node], cost = kind === 'R' ? CFG.costR : CFG.costY;
          if (nn.o !== seat || nn.s !== 0 || nn.d > 0 || built[node] || P < cost) continue;
          if (net && !net[node]) continue;
          built[node] = 1; P -= cost;
          out.push(['b', node, kind]);
        } else if (o[0] === 'a' && (rules & RULE.BUILD)) {
          const node = o[1], n = o[2];
          if (!isInt(node) || !isInt(n) || node < 0 || node >= g.n || n < 1 || n > CFG.armMax) continue;
          const nn = st.N[node];
          if (nn.o !== seat || !(nn.s & 2) || P < n || (armed[node] || 0) + n > CFG.armMax) continue;
          if (net && !net[node]) continue;
          armed[node] = (armed[node] || 0) + n; P -= n;
          out.push(['a', node, n]);
        }
      }
    } catch (e) { /* 방어: 불법 입력은 조용히 버린다 */ }
    return out;
  }

  function legal(st, seat) {
    const g = G(st.map), S = st.S[seat];
    const res = { seat: seat, budget: CFG.orders, alive: !!(S && S.a), over: false, p: S ? S.p : 0, rules: st.rules, cost: { R: CFG.costR, Y: CFG.costY }, move: [], build: [], arm: [], linked: [] };
    if (!S || !S.a || winnerOf(st)) { res.over = !!winnerOf(st); return res; }
    const lk = computeNet(st)[seat];
    res.linked = flagsToList(lk);
    for (let i = 0; i < g.n; i++) {
      const f = F(st, i, seat);
      if (f > 0) res.move.push({ from: i, n: f, linked: !!lk[i], lag: !!(st.rules & RULE.LAG) && !lk[i], to: g.adj[i].map(function (a) { return a[0]; }) });
    }
    if (st.rules & RULE.BUILD) {
      for (let i = 0; i < g.n; i++) {
        const nn = st.N[i];
        if (nn.o !== seat || !lk[i]) continue;
        if (nn.s === 0 && nn.d === 0) {
          const kinds = [];
          if (S.p >= CFG.costR) kinds.push('R');
          if (S.p >= CFG.costY) kinds.push('Y');
          res.build.push({ node: i, kinds: kinds });
        }
        if (nn.s & 2) res.arm.push({ node: i, max: Math.min(CFG.armMax, S.p) });
      }
    }
    return res;
  }

  // ---------------------------------------------------------------- preview
  // 현재 눈에 보이는 세기만 본다(주사위·상대 명령 무시).
  function visibleDefense(st, to, seat) {
    const nn = st.N[to], fort = nn.s > 0 && nn.o >= 0;
    let best = -1, any = false;
    for (let s = 0; s < st.n; s++) {
      if (s === seat) continue;
      let S = F(st, to, s);
      if (nn.o === s && fort) S += garrisonOf(nn);
      if (S <= 0 && !(nn.o === s && fort)) continue;
      const A = (nn.o === s && fort) ? Math.ceil(CFG.defMul * S) : S;
      any = true; if (A > best) best = A;
    }
    const gd = nodeGuard(st, to);
    if (gd > 0) { any = true; if (gd > best) best = gd; }
    return any ? best : -1;
  }
  function preview(st, seat, order) {
    try {
      if (!order || order[0] !== 'm' || !st.S[seat]) return null;
      const g = G(st.map), from = order[1], to = order[2], n = order[3];
      if (!isInt(from) || !isInt(to) || !isInt(n) || n < 1 || !st.N[from] || !st.N[to] || !lanesOk(g, from, to)) return null;
      if (st.N[to].o === seat) return null;
      const mine = n + F(st, to, seat), opp = visibleDefense(st, to, seat);
      if (opp < 0) return 'win';
      return mine > opp ? 'win' : (mine === opp ? 'even' : 'lose');
    } catch (e) { return null; }
  }

  // ---------------------------------------------------------------- resolve
  function resolve(state, ordersBySeat, rngf) {
    const st = clone(state);
    if (winnerOf(st)) return st;
    rngf = rngf || rng(st.seed);
    ordersBySeat = ordersBySeat || [];
    const g = G(st.map), rules = st.rules, n = st.n, r = st.r, N = st.N, ev = [];
    const net0 = computeNet(st);
    const hasLag = !!(rules & RULE.LAG);

    // 0. 명령 모으기: 지난 라운드에 늦춘 명령 먼저, 그다음 새 명령.
    const lists = [], q2 = [];
    for (let s = 0; s < n; s++) lists.push([]);
    st.q.forEach(function (it) {
      if (it[0] <= r) { if (st.S[it[1]] && st.S[it[1]].a) lists[it[1]].push(it[2]); } else q2.push(it);
    });
    for (let s = 0; s < n; s++) {
      if (!st.S[s].a) continue;
      let raw = ordersBySeat[s];
      if (raw && !Array.isArray(raw) && Array.isArray(raw.o)) raw = raw.o;
      const ok = valid(state, s, raw);
      ok.forEach(function (o) {
        if (o[0] === 'm' && hasLag && !net0[s][o[1]]) { q2.push([r + 1, s, o]); ev.push(['l', s, o[1], o[2], o[3]]); }
        else lists[s].push(o);
      });
    }
    st.q = q2;

    // 1. 건설·증강·자동 증원 (이동 전에 놓여 수비에 참여한다)
    for (let s = 0; s < n; s++) {
      const S = st.S[s]; if (!S.a) continue;
      if (!(rules & RULE.BUILD)) {
        const h = N[S.h];
        if (h.o === s) { h.f[s] = (h.f[s] | 0) + CFG.reinforce; ev.push(['g', s, S.h, CFG.reinforce]); }
        continue;
      }
      lists[s].forEach(function (o) {
        if (o[0] === 'b') {
          const nn = N[o[1]], cost = o[2] === 'R' ? CFG.costR : CFG.costY;
          if (nn.o !== s || nn.s !== 0 || S.p < cost) return;
          S.p -= cost; nn.s = o[2] === 'R' ? 1 : 2; ev.push(['b', s, o[1], o[2]]);
        } else if (o[0] === 'a') {
          const nn = N[o[1]];
          if (nn.o !== s || !(nn.s & 2) || S.p < o[2]) return;
          S.p -= o[2]; nn.f[s] = (nn.f[s] | 0) + o[2]; ev.push(['a', s, o[1], o[2]]);
        }
      });
    }

    // 2. 이동 (동시 출발, 도착 합류)
    const moves = [];
    for (let s = 0; s < n; s++) {
      lists[s].forEach(function (o) {
        if (o[0] !== 'm') return;
        const have = N[o[1]].f[s] | 0, take = Math.min(o[3], have);
        if (take <= 0 || !lanesOk(g, o[1], o[2])) return;
        N[o[1]].f[s] = have - take; moves.push([s, o[1], o[2], take]);
      });
    }
    const arr = {};
    moves.forEach(function (m) {
      N[m[2]].f[m[0]] = (N[m[2]].f[m[0]] | 0) + m[3];
      const key = m[2] + ':' + m[0];
      (arr[key] = arr[key] || []).push([m[1], m[3]]);
      ev.push(['m', m[0], m[1], m[2], m[3]]);
    });

    // 3. 전투 (노드 번호 순, 서로 독립)
    const retreats = [];
    const debris = {};
    for (let i = 0; i < g.n; i++) {
      const nn = N[i], o = nn.o, fort = nn.s > 0 && o >= 0, gar = fort ? garrisonOf(nn) : 0;
      const ids = [];
      for (const k in nn.f) if (nn.f[k] > 0) ids.push(+k);
      if (fort && ids.indexOf(o) < 0) ids.push(o);
      ids.sort(function (a, b) { return a - b; });
      const parties = ids.map(function (id) { return { id: id, S: F(st, i, id) + (id === o ? gar : 0) }; });
      const gd = nodeGuard(st, i);
      if (gd > 0) parties.push({ id: -1, S: gd });
      if (parties.length === 0) continue;
      if (parties.length === 1) {
        const p = parties[0];
        if (p.id >= 0 && p.id !== o) { nn.o = p.id; nn.gl = 1; ev.push(['f', i, p.id, o]); }
        continue;
      }
      const dice = !!(rules & RULE.DICE);
      let top = -1;
      parties.forEach(function (p) {
        p.A = (p.id === o && fort) ? Math.ceil(CFG.defMul * p.S) : p.S;
        p.d = dice ? (p.id === -1 ? 1 : Math.floor(rngf('b' + r + ':' + i + ':' + p.id)() * 3)) : 0;
        p.P = p.A + p.d; if (p.P > top) top = p.P;
      });
      const winners = parties.filter(function (p) { return p.P === top; });
      const defId = o >= 0 ? o : -1;
      let w = null;
      if (winners.length === 1) w = winners[0].id;
      else if (winners.some(function (p) { return p.id === defId; })) w = defId;
      const open = !fort && !G(st.map).m.nodes[i].orbit;
      const kinetic = !!(rules & RULE.KESSLER) && open;
      const before = {};
      parties.forEach(function (p) { if (p.id >= 0) before[p.id] = F(st, i, p.id); });
      parties.forEach(function (p) {
        p.dmg = 0;
        if (!kinetic || p.id < 0) return;
        let other = 0; parties.forEach(function (q) { if (q !== p && q.P > other) other = q.P; });
        const D = Math.ceil(CFG.dmg * other), have = F(st, i, p.id), lost = Math.min(have, D);
        p.dmg = lost; if (lost > 0) { nn.f[p.id] = have - lost; debris[i] = 1; }
      });
      ev.push(['x', i, parties.map(function (p) { return p.dmg ? [p.id, p.A, p.d, p.dmg] : [p.id, p.A, p.d]; }), w, kinetic ? 'o' : ((rules & RULE.KESSLER) ? 'p' : 'b')]);
      if (kinetic) {
        parties.forEach(function (p) { if (p.dmg > 0) ev.push(['o', p.id, p.dmg]); });
      }
      // 승자 처리
      if (w !== null && w >= 0 && w !== o && F(st, i, w) > 0) { nn.o = w; nn.gl = 1; ev.push(['f', i, w, o]); }
      // 패자 후퇴
      parties.forEach(function (p) {
        if (p.id < 0 || p.id === w) return;
        const left = F(st, i, p.id);
        if (left <= 0) return;
        const grp = arr[i + ':' + p.id] || [];
        let arrTot = 0, bestFrom = -1, bestN = -1;
        grp.forEach(function (a) { arrTot += a[1]; if (a[1] > bestN || (a[1] === bestN && a[0] < bestFrom)) { bestN = a[1]; bestFrom = a[0]; } });
        const stationed = before[p.id] - arrTot;
        nn.f[p.id] = 0;
        retreats.push({ seat: p.id, n: left, at: i, origin: stationed > 0 ? -1 : bestFrom });
      });
    }

    // 4. 후퇴 착륙: 출발지 -> 이웃한 내 노드 -> 본거지 회수(절반) -> 소실
    function enemyAt(d, seat) { for (const k in N[d].f) if (+k !== seat && N[d].f[k] > 0) return true; return false; }
    function safeNode(d, seat) {
      const nn = N[d];
      if (enemyAt(d, seat)) return false;
      if (nn.o === seat) return true;
      return nn.o < 0 && nodeGuard(st, d) === 0;
    }
    retreats.forEach(function (rt) {
      const seat = rt.seat;
      let dest = -1;
      // 도착지 고르기에 번호(id) 순서를 쓰면 거울 맵에서 한쪽 좌석이 유리해진다: 가치(함대·구조물·산출)로 고르고 번호는 마지막 동점만.
      const pref = function (d) { return ((N[d].f[seat] | 0) > 0 ? 1000 : 0) + (N[d].s ? 100 : 0) + nodeYield(st, d) * 10 + (g.m.nodes[d].hub ? 5 : 0); };
      const best = function (list) { let b = -1; list.forEach(function (d) { if (b < 0 || pref(d) > pref(b)) b = d; }); return b; };
      if (rt.origin >= 0 && safeNode(rt.origin, seat)) dest = rt.origin;
      if (dest < 0) dest = best(g.adj[rt.at].map(function (a) { return a[0]; }).filter(function (d) { return N[d].o === seat && safeNode(d, seat); }));
      if (dest >= 0) { N[dest].f[seat] = (N[dest].f[seat] | 0) + rt.n; ev.push(['u', seat, rt.n, rt.at, dest]); return; }
      const h = st.S[seat].h;
      if (N[h].o === seat && !enemyAt(h, seat)) dest = h;
      else { const own = []; for (let d = 0; d < g.n; d++) if (N[d].o === seat && !enemyAt(d, seat)) own.push(d); dest = best(own); }
      if (dest >= 0) {
        const amt = Math.ceil(rt.n / 2);
        N[dest].f[seat] = (N[dest].f[seat] | 0) + amt; ev.push(['r', seat, amt, rt.at, dest]);
        if (rt.n - amt > 0) ev.push(['o', seat, rt.n - amt]);
      } else ev.push(['o', seat, rt.n]);
    });

    // 5. 청소, 연결, 보급 끊김(strand), 소득
    for (let i = 0; i < g.n; i++) { for (const k in N[i].f) if (N[i].f[k] <= 0) delete N[i].f[k]; }
    const net1 = computeNet(st);
    if (rules & RULE.NET) {
      for (let s = 0; s < n; s++) {
        const lost = [];
        for (let i = 0; i < g.n; i++) if (net0[s][i] && !net1[s][i] && N[i].o === s) lost.push(i);
        if (lost.length) ev.push(['c', s, lost.slice(0, 6)]);
      }
    }
    if (hasLag && (rules & RULE.NET)) {
      for (let s = 0; s < n; s++) {
        for (let i = 0; i < g.n; i++) {
          if (N[i].o !== s || net1[s][i]) continue;
          const have = N[i].f[s] | 0; if (have <= 0) continue;
          const loss = Math.round(have * CFG.strand);
          if (loss > 0) { N[i].f[s] = have - loss; if (N[i].f[s] <= 0) delete N[i].f[s]; ev.push(['y', s, loss, i]); }
        }
      }
    }
    if (rules & RULE.BUILD) {
      for (let s = 0; s < n; s++) {
        const S = st.S[s]; if (!S.a) continue;
        let y = 0;
        for (let i = 0; i < g.n; i++) if (net1[s][i] && N[i].o === s) y += nodeYield(st, i);
        const up = (rules & RULE.UPKEEP) ? Math.floor(totalFleet(st, s) / CFG.upkeepDiv) : 0;
        S.p = Math.max(0, S.p + (st.sc ? st.sc.inc[s] : CFG.baseIncome) + y - up);
      }
    }
    // 열린 공간 파편
    for (let i = 0; i < g.n; i++) {
      if (debris[i]) { N[i].d = CFG.debris; ev.push(['d', i]); }
      else if (N[i].d > 0) N[i].d--;
    }

    // 6. 탈락과 회수 투하
    for (let s = 0; s < n; s++) {
      const S = st.S[s]; if (!S.a) continue;
      if (ownedCount(st, s) > 0 || totalFleet(st, s) > 0) continue;
      let spot = -1;
      if (S.rec > 0) {
        S.rec = 0;
        // 선두의 영토에서 가장 먼 빈 노드
        const sc = scoreFrom(st, computeNet(st));
        let lead = -1;
        for (let t = 0; t < n; t++) if (t !== s && st.S[t].a && (lead < 0 || cmpScore(sc[t], sc[lead]) > 0)) lead = t;
        const dist = new Int16Array(g.n).fill(-1), qq = [];
        if (lead >= 0) for (let i = 0; i < g.n; i++) if (N[i].o === lead) { dist[i] = 0; qq.push(i); }
        for (let h = 0; h < qq.length; h++) { const u = qq[h]; g.adj[u].forEach(function (a) { if (dist[a[0]] < 0) { dist[a[0]] = dist[u] + 1; qq.push(a[0]); } }); }
        let bd = -2;
        for (let i = 0; i < g.n; i++) {
          if (N[i].o >= 0 || nodeGuard(st, i) > 0 || Object.keys(N[i].f).length) continue;
          if (dist[i] > bd) { bd = dist[i]; spot = i; }
        }
      }
      if (spot >= 0) { N[spot].o = s; N[spot].gl = 1; N[spot].f[s] = CFG.tow; ev.push(['t', s, spot, CFG.tow]); }
      else { S.a = 0; ev.push(['e', s]); }
    }

    // 7. 마감: 라운드, 연결 허브 연속 카운트, 로그
    st.r = r + 1;
    const net2 = computeNet(st), sc2 = scoreFrom(st, net2), total = g.hubs.length;
    for (let s = 0; s < n; s++) {
      const S = st.S[s];
      S.hs = (!st.sc && S.a && total > 0 && sc2[s].hubs * 2 > total) ? S.hs + 1 : 0;
    }
    if (st.sc) st.sc.k = (N[st.sc.c].o === st.sc.att) ? (st.sc.k | 0) + 1 : 0;
    st.L.push([r, ev]);
    while (st.L.length > 2) st.L.shift();
    return st;
  }

  // ---------------------------------------------------------------- score / winner
  function net(st) { return computeNet(st).map(flagsToList); }
  function score(st) { return scoreFrom(st, computeNet(st)); }
  // 성채 시나리오 판정: 연결 허브·점수 규칙은 쓰지 않는다. 공격이 전멸 -> 수비 승(repelled), 수비가 전멸 -> 공격 승(taken),
  // 마지막 라운드 뒤 공격이 성채를 (hold 라운드 연속) 쥐고 있으면 공격 승(taken), 아니면 수비 승(held).
  function siegeWinner(st) {
    const sc = st.sc, a = sc.att, d = 1 - a;
    if (!st.S[a].a) return { seat: d, why: 'repelled' };
    if (!st.S[d].a) return { seat: a, why: 'taken' };
    if (st.r >= st.R) {
      const hold = sc.hold | 0;
      if (st.N[sc.c].o === a && (hold <= 1 || (sc.k | 0) >= hold)) return { seat: a, why: 'taken' };
      return { seat: d, why: 'held' };
    }
    return null;
  }
  function winnerOf(st) {
    if (!st || !st.S) return null;
    if (st.sc && st.sc.t === 'siege') return siegeWinner(st);
    for (let s = 0; s < st.n; s++) if (st.S[s].a && st.S[s].hs >= CFG.hubWin) return { seat: s, why: 'link' };
    const al = aliveCount(st);
    if (st.r >= st.R || (st.n > 1 && al <= 1)) {
      const sc = scoreFrom(st, computeNet(st));
      let best = 0;
      for (let s = 1; s < st.n; s++) if (cmpScore(sc[s], sc[best]) > 0) best = s;
      const tie = [];
      for (let s = 0; s < st.n; s++) if (cmpScore(sc[s], sc[best]) === 0) tie.push(s);
      const res = { seat: best, why: 'score' };
      if (tie.length > 1) res.tie = tie;
      return res;
    }
    return null;
  }
  function over(st) { return !!winnerOf(st); }

  // ---------------------------------------------------------------- bots
  // 봇은 사람이 그 자리에서 볼 수 있는 정보(상태 전체는 공개)만 쓴다. 미리보기 주사위는 'look:' 라벨 전용.
  function analyze(st, seat) {
    const g = G(st.map), n = g.n, lk = computeNet(st);
    const me = { own: ownFlags(st, seat), relay: relayFlags(st), lk: lk[seat], fl: new Int16Array(n), enemyAt: new Int16Array(n), enemyAdj: new Int16Array(n) };
    for (let i = 0; i < n; i++) {
      me.fl[i] = F(st, i, seat);
      let e = 0; for (let s = 0; s < st.n; s++) if (s !== seat && st.S[s].a) e += F(st, i, s);
      me.enemyAt[i] = e;
    }
    me.enemyAdjMax = new Int16Array(n);
    for (let i = 0; i < n; i++) {
      let t = me.enemyAt[i], mx = 0;
      g.adj[i].forEach(function (a) {
        t += me.enemyAt[a[0]];
        for (let s = 0; s < st.n; s++) if (s !== seat && st.S[s].a) { const f = F(st, a[0], s); if (f > mx) mx = f; }
      });
      me.enemyAdj[i] = t; me.enemyAdjMax[i] = mx;
    }
    return me;
  }
  function baseValue(st, g, seat, i) {
    const nn = st.N[i], m = g.m.nodes[i];
    let v = 1 + 0.7 * nodeYield(st, i) + (m.hub ? 3 : 0) + (nn.s ? 1.5 : 0);
    if (nn.o >= 0 && nn.o !== seat && st.S[nn.o].h === i) v += 3;
    if (nn.o >= 0 && nn.o !== seat) v += 1;
    return v;
  }
  function netVal(st, g, lkrem) {
    let v = 0; for (let i = 0; i < g.n; i++) if (lkrem[i] >= 0) v += 1 + nodeYield(st, i) * 0.5 + (g.m.nodes[i].hub ? 3 : 0);
    return v;
  }
  function jitter(rf) { return (rf() - 0.5) * 0.3; }

  function botL1(st, seat, rngf) {
    const g = G(st.map), rf = rngf('bot:' + st.r + ':' + seat), S = st.S[seat], me = analyze(st, seat), orders = [];
    let P = S.p; const used = {};
    function pick(a) { return a[Math.floor(rf() * a.length)]; }
    let armedOnce = false;
    for (let slot = 0; slot < CFG.orders; slot++) {
      if ((st.rules & RULE.BUILD) && P >= 2 && !armedOnce) {
        const yards = [];
        for (let i = 0; i < g.n; i++) if (st.N[i].o === seat && (st.N[i].s & 2) && me.lk[i]) yards.push(i);
        if (yards.length) {
          yards.sort(function (a, b) { return me.fl[b] - me.fl[a] || a - b; });
          const nA = Math.min(CFG.armMax, P - 1);
          if (nA >= 1) { orders.push(['a', yards[0], nA]); P -= nA; armedOnce = true; continue; }
        }
      }
      const srcs = [];
      for (let i = 0; i < g.n; i++) if (me.fl[i] >= 2 && !used[i]) srcs.push(i);
      if (!srcs.length) break;
      const u = pick(srcs);
      const tg = [], neu = [];
      g.adj[u].forEach(function (a) {
        const v = a[0], nn = st.N[v];
        if (nn.o === seat) return;
        const send = me.fl[u] - (st.S[seat].h === u ? 1 : 0);
        if (send < 1) return;
        const def = visibleDefense(st, v, seat);
        if (def >= send) return;       // 지는 곳은 안 간다
        (nn.o < 0 ? neu : tg).push(v);
      });
      const cands = neu.length ? neu : tg;
      if (!cands.length) continue;
      const v = pick(cands);
      const send = me.fl[u] - (st.S[seat].h === u ? 1 : 0);
      used[u] = 1;
      orders.push(['m', u, v, send]);
    }
    return valid(st, seat, orders);
  }

  function botL2(st, seat, rngf) {
    const g = G(st.map), rf = rngf('bot:' + st.r + ':' + seat), S = st.S[seat], rules = st.rules;
    const me = analyze(st, seat), n = g.n, orders = [];
    const vf = Array.prototype.slice.call(me.fl);
    const own = Uint8Array.from(me.own), relay = Uint8Array.from(me.relay);
    const lkrem0 = (rules & RULE.NET) ? linkRem(g, own, relay, S.h) : null;
    const base0 = lkrem0 ? netVal(st, g, lkrem0) : 0;
    const homeOf = []; for (let s = 0; s < st.n; s++) homeOf.push(st.S[s].h);
    // 목표까지의 거리장(내가 갖지 못한 가치 있는 노드)
    const dist = new Int16Array(n).fill(99), qq = [];
    for (let i = 0; i < n; i++) {
      const nn = st.N[i];
      if (nn.o !== seat && (g.m.nodes[i].hub || nn.s || homeOf.indexOf(i) >= 0 || nodeYield(st, i) >= 2)) { dist[i] = 0; qq.push(i); }
    }
    for (let h = 0; h < qq.length; h++) { const u = qq[h]; g.adj[u].forEach(function (a) { if (dist[a[0]] > dist[u] + 1) { dist[a[0]] = dist[u] + 1; qq.push(a[0]); } }); }

    // 판마다 정해지는 성향(0.5~1.5): 같은 급 봇끼리 똑같이 망설이다 서로 튕기는 교착을 풀어 준다. 라운드가 바뀌어도 같은 값.
    let style = 0.5 + rngf('bot:style:' + seat)(), minScore = 0.4;
    // 막판에 앞서고 있지 않으면 위험을 더 감수한다(사람도 그렇게 한다)
    if (st.R - st.r <= CFG.lateRounds) {
      const sc = scoreFrom(st, computeNet(st)); let lead = true;
      for (let t = 0; t < st.n; t++) if (t !== seat && st.S[t].a && cmpScore(sc[t], sc[seat]) >= 0) lead = false;
      if (!lead) { style *= CFG.lateStyle; minScore = CFG.lateMin; }
    }
    const claimed = {}, used = {};
    let P = S.p, armedHere = {}, built = {};

    function defHere(i) { const d = visibleDefense(st, i, seat); return d < 0 ? 0 : d; }
    function pwin(nTroops, i) {
      // 같은 칸에 적도 동시에 들어올 수 있다: 이웃한 가장 큰 적 무리를 0.6 로 반영(동점은 둘 다 튕긴다)
      const D = defHere(i), cw = 0.8 * style, reinf = cw * me.enemyAdjMax[i];
      const De = Math.max(D, 0) + reinf;
      if (D <= 0 && reinf <= 0) return { p: 1, D: 0 };
      const slope = (rules & RULE.DICE) ? 0.2 : 0.3;
      const p = Math.max(0.02, Math.min(0.98, 0.5 + slope * (nTroops - De - 0.5)));
      return { p: p, D: De };
    }
    function moveScore(u, v, amt) {
      const nn = st.N[v], m = g.m.nodes[v];
      let sc = 0;
      if (nn.o === seat) {
        const need = Math.max(0, me.enemyAdj[v] - (vf[v] + garrisonOf(nn)));
        if (need > 0) sc += Math.min(amt, need) * 0.6 * (baseValue(st, g, seat, v) / 3);
        if (dist[u] > dist[v]) sc += 0.8 * (dist[u] - dist[v]);
        else if (dist[u] <= dist[v]) sc -= 1.5;
        if (vf[v] > 0 && dist[u] >= dist[v]) sc += 0.2;
      } else {
        const bv = baseValue(st, g, seat, v), pw = pwin(amt, v);
        const fort = nn.s > 0 && nn.o >= 0, open = !fort && !m.orbit && (rules & RULE.KESSLER);
        let net = 0;
        if (rules & RULE.NET) {
          // 점령으로 내 연결이 늘면 / 적 연결이 끊기면
          const own2 = Uint8Array.from(own); own2[v] = 1;
          net += 0.9 * (netVal(st, g, linkRem(g, own2, relay, S.h)) - base0);
          if (nn.o >= 0 && nn.o !== seat) {
            const eo = ownFlags(st, nn.o), er = relayFlags(st), eh = st.S[nn.o].h;
            const b0 = netVal(st, g, linkRem(g, eo, er, eh)); eo[v] = 0; er[v] = 0;
            const b1 = netVal(st, g, linkRem(g, eo, er, eh));
            net += 0.8 * (b0 - b1);
          }
          if (nn.s & 1) net += 1.5;
        }
        const expLoss = open ? Math.ceil(CFG.dmg * (pw.D + 1)) : 0;
        sc += pw.p * (bv + net) - 0.45 * expLoss - (1 - pw.p) * 0.25 * amt - (claimed[v] ? 1.2 : 0);
        if (pw.p < 0.35) sc -= 1;
      }
      // 떠난 자리가 위험한가
      const rem = vf[u] - amt, nu = st.N[u], gu = garrisonOf(nu);
      const Du = (nu.s > 0 && nu.o === seat) ? Math.ceil(CFG.defMul * (rem + gu)) : rem;
      const T = me.enemyAdj[u];
      if (T > 0 && T >= Du - 0.5) {
        const k = Math.max(0, Math.min(1, (T - Du + 2) / 3));
        sc -= k * baseValue(st, g, seat, u) * (st.S[seat].h === u ? 2.2 : 1) * (nu.o === seat ? 1 : 0.3) / style;
      }
      return sc + jitter(rf);
    }

    for (let slot = 0; slot < CFG.orders; slot++) {
      const pool = [], MIN = minScore;   // 이보다 낮은 명령은 내지 않는다
      function offer(o, sc) { if (sc > MIN) pool.push([o, sc]); }
      for (let u = 0; u < n; u++) {
        if (vf[u] < 1 || used[u]) continue;
        g.adj[u].forEach(function (a) {
          const v = a[0], f = vf[u], cands = {};
          cands[f] = 1;
          const D = defHere(v); if (D > 0) { const need = Math.min(f, Math.ceil(D) + ((rules & RULE.DICE) ? 2 : 1)); if (need >= 1) cands[need] = 1; }
          const home = st.S[seat].h === u;
          if (f > 1) cands[home ? Math.max(1, f - 2) : Math.max(1, f - 1)] = 1;
          Object.keys(cands).forEach(function (k) {
            const amt = +k, s = moveScore(u, v, amt);
            offer(['m', u, v, amt], s);
          });
        });
      }
      if (rules & RULE.BUILD) {
        // 증강
        const yards = []; for (let i = 0; i < n; i++) if (st.N[i].o === seat && (st.N[i].s & 2) && me.lk[i] && !armedHere[i]) yards.push(i);
        if (yards.length && P >= 2) {
          yards.sort(function (a, b) { return dist[a] - dist[b] || a - b; });
          const nA = Math.min(CFG.armMax, P - (slot === 0 && P >= 10 ? 0 : 0));
          const s = 2.0 + 0.8 * nA + jitter(rf);
          offer(['a', yards[0], nA], s);
        }
        // 건설: 중계기
        if (P >= CFG.costR) {
          for (let i = 0; i < n; i++) {
            const nn = st.N[i];
            if (nn.o !== seat || nn.s !== 0 || nn.d > 0 || built[i] || ((rules & RULE.NET) && !me.lk[i])) continue;
            let sc = 0;
            if (rules & RULE.NET) {
              const r2 = Uint8Array.from(relay); r2[i] = 1;
              sc += 1.0 * (netVal(st, g, linkRem(g, own, r2, S.h)) - base0);
              let rel = 0; for (let k = 0; k < n; k++) if (own[k] && relay[k]) rel++;
              if (rel <= 1) sc += 0.8;
            }
            if (g.m.nodes[i].hub) sc += 1.8 + (me.enemyAdj[i] > 0 ? 1.5 : 0);
            else sc += 0.4 * nodeYield(st, i) + (me.enemyAdj[i] > 0 ? 0.6 : 0);
            sc += jitter(rf);
            if (P - CFG.costR < 2) sc -= 1.2;
            if (sc > 2.2) offer(['b', i, 'R'], sc);
          }
        }
        if (P >= CFG.costY + 4) {
          let yc = 0; for (let k = 0; k < n; k++) if (st.N[k].o === seat && (st.N[k].s & 2)) yc++;
          if (yc < 2) {
            for (let i = 0; i < n; i++) {
              const nn = st.N[i];
              if (nn.o !== seat || nn.s !== 0 || nn.d > 0 || built[i] || ((rules & RULE.NET) && !me.lk[i])) continue;
              let sc = 2.2 + (g.m.nodes[i].hub ? 1.2 : 0) - 0.3 * dist[i] + jitter(rf);
              offer(['b', i, 'Y'], sc);
            }
          }
        }
      }
      if (!pool.length) break;
      // 최고점 근처에서 무작위로 고른다: 동급 봇끼리 같은 수를 두며 영원히 튕기는 것을 막는다
      let top = -1e9; pool.forEach(function (c) { if (c[1] > top) top = c[1]; });
      const near = pool.filter(function (c) { return c[1] >= top - Math.max(0.5, 0.15 * Math.abs(top)); });
      // 개척자는 완벽하지 않다: 명령 칸 하나를 가끔(CFG.botSlip) 건너뛴다
      if (rf() < CFG.botSlip) continue;   // 이번 칸은 놓친다(명령 하나 덜 냄)
      const best = near[Math.floor(rf() * near.length)][0];
      orders.push(best);
      if (best[0] === 'm') { vf[best[1]] -= best[3]; used[best[1]] = 1; claimed[best[2]] = (claimed[best[2]] || 0) + best[3]; }
      else if (best[0] === 'a') { P -= best[2]; armedHere[best[1]] = 1; }
      else if (best[0] === 'b') {
        P -= best[2] === 'R' ? CFG.costR : CFG.costY; built[best[1]] = 1;
        if (best[2] === 'R') relay[best[1]] = 1;
      }
    }
    return valid(st, seat, orders);
  }

  function bot(level) {
    level = level | 0;
    return level >= 2 ? botL2 : botL1;
  }

  const SZFR = {
    V: 1, RULE: RULE, MAPS: MAPS, CFG: CFG, BLOCS: BLOCS,
    newGame: newGame, legal: legal, valid: valid, resolve: resolve, net: net, score: score,
    winner: winnerOf, over: over, preview: preview, bot: bot, rng: rng,
    // 화면용 보조: 좌석별 {src, linked, edges} — 연결선을 그릴 때 쓴다.
    netInfo: function (st) {
      const g = G(st.map), relay = relayFlags(st), lk = computeNet(st), out = [];
      for (let s = 0; s < st.n; s++) {
        const own = ownFlags(st, s), edges = [], rl = [];
        for (let i = 0; i < g.n; i++) if (own[i] && relay[i]) rl.push(i);
        g.m.lanes.forEach(function (l) { if (lk[s][l[0]] && lk[s][l[1]]) edges.push([l[0], l[1]]); });
        out.push({ linked: flagsToList(lk[s]), relays: rl, edges: edges });
      }
      return out;
    },
    graph: function (id) { return G(id); }
  };
  root.SZFR = SZFR;
  if (typeof module !== 'undefined' && module.exports) module.exports = SZFR;
})();
