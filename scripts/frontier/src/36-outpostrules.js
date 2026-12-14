/* 36-outpostrules.js - SZFO: 개척지(Outpost) 순수 규칙.
 * 시계·난수·DOM 없음. 시각(ms)과 씨앗은 전부 인자. 입력을 바꾸지 않고 새 객체를 돌려준다.
 * 숫자는 SZF.outpostData(22-outpostdata.js)에서만 읽는다. 원천: docs/spacez_frontier/OUTPOST.md (계약 5.2).
 * 클래식 스크립트(import/export 없음). 전쟁 페이지처럼 이 파일이 없어도 다른 쪽은 아무 일도 안 한다.
 *
 * 구현 메모(계약에서 해석한 곳)
 *  - 시뮬은 ms 시각, 재고(물·식량)는 '개'·시간당 양은 /h, 작물 자람은 '분'(자람 분).
 *  - advance 는 사건(완공·조율 끝·작물 익음·물/식량 재고가 0 또는 상한)에서 조각내 적분한다. 쪼개 불러도 같다.
 *  - 시뮬 창 = [claim, claim + capH h]. 창 밖 시간은 조용히 사라지고 t 만 now 로 당겨진다.
 */
(function () {
  'use strict';
  const root = (typeof window !== 'undefined') ? window : globalThis;

  const H = 3600000;
  const EPS = 1e-9;
  function D() { return root.SZF && root.SZF.outpostData; }
  const isObj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
  const fin = (n) => typeof n === 'number' && isFinite(n);
  const K = (x, y) => x + ',' + y;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const ceil9 = (v) => Math.ceil(v - 1e-9);
  const floor9 = (v) => Math.floor(v + 1e-9);
  const popc = (n) => { let c = 0; n = n | 0; while (n) { c += n & 1; n >>>= 1; } return c; };
  const hasOwn = (o, k) => !!o && typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
  const UNSAFE = { '__proto__': 1, 'constructor': 1, 'prototype': 1 };

  /* ------------------------------------------------------------------ utf8 + fnv1a32 (10-core.js 와 같다) */
  function utf8(str) {
    const out = [];
    for (let i = 0; i < str.length; i++) {
      let c = str.charCodeAt(i);
      if (c >= 0xd800 && c < 0xdc00 && i + 1 < str.length) {
        const d = str.charCodeAt(i + 1);
        if (d >= 0xdc00 && d < 0xe000) { c = 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00); i++; }
      }
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
      else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
      else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return out;
  }
  function fnv1a32(str) {
    const bytes = utf8(String(str));
    let h = 0x811c9dc5;
    for (let i = 0; i < bytes.length; i++) { h ^= bytes[i]; h = Math.imul(h, 0x01000193) >>> 0; }
    return h >>> 0;
  }
  function mulberry(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ------------------------------------------------------------------ 조회 */
  let _ID = null, _IDsrc = null;
  function IDmap() {
    const C = D().CODE;
    if (_IDsrc !== C) { _ID = {}; Object.keys(C).forEach((k) => { _ID[C[k]] = k; }); _IDsrc = C; }
    return _ID;
  }
  const lvOf = (env) => clamp((env && env.lv | 0) || 1, 1, 5);
  const ringMax = (env) => D().RING[lvOf(env) - 1];

  function ringOf(x, y) {
    const g = D().GRID;
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= g.w || y >= g.h) return -1;
    const dx = x <= 2 ? 2 - x : x - 3;
    return dx + (6 - y);
  }
  const isHub = (x, y) => y === 6 && (x === 2 || x === 3);
  const isVoidCell = (x, y) => D().VOID_CELLS.some((c) => c[0] === x && c[1] === y) || ringOf(x, y) < 0;

  function openCells(lv) {
    lv = clamp(lv | 0 || 1, 1, 5);
    const dmax = D().RING[lv - 1], out = [];
    for (let y = 0; y < 7; y++) for (let x = 0; x < 6; x++) {
      if (isVoidCell(x, y)) continue;
      const d = ringOf(x, y);
      if (d <= dmax) out.push({ x: x, y: y, d: d });
    }
    out.sort((a, b) => a.d - b.d || b.y - a.y || a.x - b.x);
    return out;
  }

  const _rockCache = new Map();
  function rocksAll(id, created) {
    const key = id + '|' + created;
    let r = _rockCache.get(key);
    if (r) return r;
    const DD = D(); r = [];
    const excl = [[4, 4], [1, 5], [4, 5], [3, 4]];
    // k번째 바위가 마지막 바위인 레벨들(레벨 L 의 바위 수 == k): 그 레벨마다 열린 비바위 칸이 전부 허브에서 이어져야 한다
    const lvsOf = (k) => { const o = []; DD.ROCKS_BY_LV.forEach((n, i) => { if (n === k) o.push(i + 1); }); return o; };
    const trapped = (lv, rs) => {
      const ok = new Set(), dmax = DD.RING[lv - 1];
      for (let y = 0; y < 7; y++) for (let x = 0; x < 6; x++) { if (!isVoidCell(x, y) && ringOf(x, y) <= dmax && !rs.has(K(x, y))) ok.add(K(x, y)); }
      const seen = new Set(['2,6', '3,6']), q = [[2, 6], [3, 6]];
      for (let h = 0; h < q.length; h++) neighbors(q[h][0], q[h][1]).forEach((n) => { const kk = K(n[0], n[1]); if (!seen.has(kk) && ok.has(kk)) { seen.add(kk); q.push(n); } });
      return [...ok].some((kk) => !seen.has(kk));
    };
    for (let k = 1; k <= 4; k++) {
      const rg = DD.ROCK_RINGS[k - 1], cand = [];
      for (let y = 0; y < 7; y++) for (let x = 0; x < 6; x++) {
        if (y === 6) continue;
        const d = ringOf(x, y);
        if (d < rg[0] || d > rg[1] || isVoidCell(x, y)) continue;
        if (k === 1 && excl.some((e) => e[0] === x && e[1] === y)) continue;
        cand.push([x, y]);
      }
      const h = fnv1a32(id + '|rock|' + created + '|' + k);
      // 해시가 가리킨 칸부터 앞으로 걸으며, 칸을 막아 가두지 않는 첫 후보를 쓴다(결정적 · 가두는 후보가 하나뿐이면 해시 칸)
      let c = cand[h % cand.length];
      const lvs = lvsOf(k);
      for (let j = 0; j < cand.length; j++) {
        const t = cand[(h + j) % cand.length];
        const rs = new Set(r.map((q) => K(q.x, q.y))); rs.add(K(t[0], t[1]));
        if (!lvs.some((lv) => trapped(lv, rs))) { c = t; break; }
      }
      r.push({ x: c[0], y: c[1], k: k });
    }
    if (_rockCache.size > 2000) _rockCache.clear();
    _rockCache.set(key, r);
    return r;
  }
  function rocks(id, created, lv) {
    const all = rocksAll(String(id), created);
    if (lv === undefined || lv === null) return all.map((r) => ({ x: r.x, y: r.y, k: r.k }));
    const n = D().ROCKS_BY_LV[clamp(lv | 0 || 1, 1, 5) - 1];
    return all.slice(0, n).map((r) => ({ x: r.x, y: r.y, k: r.k }));
  }
  function rockSet(env) {
    const s = new Set();
    rocks(env.id, env.created, lvOf(env)).forEach((r) => s.add(K(r.x, r.y)));
    return s;
  }

  function modAt(base, x, y) {
    const m = base && base.m;
    if (!Array.isArray(m)) return null;
    for (let i = 0; i < m.length; i++) if (m[i][1] === x && m[i][2] === y) return m[i];
    return null;
  }
  function parseMod(m, now) {
    const ID = IDmap();
    const code = m[0], id = ID[code] || null;
    const doneMs = +m[3] || 0, taps = (m[4] | 0);
    const built = doneMs <= now;
    const o = { id: id, code: code, x: m[1], y: m[2], doneMs: doneMs, taps: taps, built: built, moving: taps === -1 && !built, trays: null };
    if (code === 'gh') {
      o.trays = [0, 1].map((i) => {
        const c = m[5 + i * 3];
        if (m.length < 11 || !(c > 0)) return null;
        return { crop: c | 0, grown: +m[6 + i * 3] || 0, need: +m[7 + i * 3] || 0 };
      });
    }
    return o;
  }
  function mods(base, now) {
    const out = [];
    const m = base && base.m;
    if (!Array.isArray(m)) return out;
    for (let i = 0; i < m.length; i++) {
      const p = parseMod(m[i], now);
      if (p.id) { p.i = i; out.push(p); }
    }
    return out;
  }

  function cellState(base, env, x, y) {
    if (isVoidCell(x, y)) return 'void';
    if (isHub(x, y)) return 'hub';
    if (ringOf(x, y) > ringMax(env)) return 'fog';
    if (rockSet(env).has(K(x, y))) return 'rock';
    if (modAt(base, x, y)) return 'mod';
    return 'free';
  }

  /* ------------------------------------------------------------------ 연결 · 분석 */
  function neighbors(x, y) { return [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]; }

  function connectedFrom(ms, env) {
    const rs = rockSet(env), dmax = ringMax(env);
    const path = new Map();
    ms.forEach((m) => {
      if (!m.built) return;
      if (isVoidCell(m.x, m.y) || isHub(m.x, m.y) || ringOf(m.x, m.y) > dmax || rs.has(K(m.x, m.y))) return;
      path.set(K(m.x, m.y), m);
    });
    const seen = new Set(['2,6', '3,6']);
    const q = [[2, 6], [3, 6]];
    for (let h = 0; h < q.length; h++) {
      const c = q[h];
      neighbors(c[0], c[1]).forEach((n) => {
        const k = K(n[0], n[1]);
        if (!seen.has(k) && path.has(k)) { seen.add(k); q.push(n); }
      });
    }
    return { conn: seen, path: path };
  }
  function connected(base, env, now) { return connectedFrom(mods(base, now), env).conn; }

  const sortKey = (a, b) => a.doneMs - b.doneMs || a.y - b.y || a.x - b.x;

  // 한 시각의 정상 상태. 내부 객체 A = {St, ...} 를 돌려준다
  function calc(base, env, t) {
    const DD = D(), E = DD.ECON, O = DD.OUT, M = DD.MODS;
    const ms = mods(base, t);
    const cn = connectedFrom(ms, env);
    const conn = cn.conn, path = cn.path;
    const cm = ms.filter((m) => m.built && path.has(K(m.x, m.y)) && conn.has(K(m.x, m.y)));
    const byId = (id) => cm.filter((m) => m.id === id);
    const habs = byId('hab'), tanks = byId('tank'), bats = byId('bat'), panels = byId('sol'), rtgs = byId('rtg');
    const R = researchEff(env.ot | 0);     // 연구 효과(계정 것 — 모든 개척지). ot 가 0 이면 전부 0 이라 아래 식은 옛 값과 비트까지 같다
    const tallK = [];
    const tallSet = new Set();
    path.forEach((m, k) => { if (m.id === 'hab' || m.id === 'tank') { tallK.push(k); tallSet.add(k); } });
    const tuned = (+base.tun || 0) > t;
    const tune = tuned ? (base.tq === 2 ? E.tuneHand : base.tq === 1 ? E.tuneAuto : 1) : 1;
    // 풍작(OUTPOST_YARD.md 5.4): 살아 있는 동안만 bq 1|2. 0 이면 아래 곱셈은 정확히 1 이라 옛 값과 비트까지 같다
    const BP = DD.BUMP, bq = (+base.bmt || 0) > t ? clamp(base.bmq | 0, 0, 2) : 0;
    const kDay = E.kDayBase + E.kDayBat * Math.min(E.batMax, bats.length);
    const shade = {};
    let gen = 0;
    const phi = +env.phi || 0;
    path.forEach((m, k) => {
      if (m.id !== 'sol') return;
      const tc = (tallSet.has(K(m.x - 1, m.y)) ? 1 : 0) + (tallSet.has(K(m.x + 1, m.y)) ? 1 : 0);
      shade[k] = Math.max(E.shadeMin, 1 - E.shadeEach * tc);
    });
    // 집광 거울: 변이 닿은 패널은 거울이 몇 개든 한 번만 +50% (그늘과 곱한다). 거울은 키가 크지 않아 그늘을 만들지 않는다
    const mirSet = new Set(byId('mir').map((m) => K(m.x, m.y)));
    const boost = {}, glints = [];
    panels.forEach((m) => {
      const k = K(m.x, m.y);
      let b = 1;
      if (mirSet.size) neighbors(m.x, m.y).forEach((n) => { const nk = K(n[0], n[1]); if (mirSet.has(nk)) { b = 1 + E.mirBoost; glints.push([k, nk]); } });
      boost[k] = b;
      gen += O.solPower * phi * kDay * tune * shade[k] * (1 + R.cell) * b;
    });
    gen += rtgs.length * O.rtgPower;

    // 인원
    const humans = E.hubCrew + E.habCrew * habs.length;     // 먹는 사람
    const supply = humans + R.auto;                          // 일꾼 = 사람 + 작업 로봇(먹지 않는다)
    const need = cm.filter((m) => M[m.id].crew).sort(sortKey);
    const crewed = new Set();
    need.forEach((m, i) => { if (i < supply) crewed.add(K(m.x, m.y)); });
    const crewedMods = need.filter((m) => crewed.has(K(m.x, m.y)));
    // 시추기 수 상한(맥 등급)
    const g = clamp(base.vg | 0, 0, 3);
    let draw = habs.length * M.hab.draw;
    crewedMods.forEach((m) => { draw += M[m.id].draw; });
    const eta = draw <= 0 ? 1 : Math.min(1, gen / draw);

    // 물
    const capW = E.waterBase + E.waterTank * Math.min(E.tankMax, tanks.length);
    const w = clamp(+base.w || 0, 0, capW);
    let sup = 0, nElec = 0;
    crewedMods.forEach((m) => { if (m.id === 'drill') sup += O.drillWater[g] * eta; else if (m.id === 'elec') nElec++; });
    // 트레이
    const growTr = []; // {mi, x, y, tray, crop, grown, need, K}
    let trayWater = 0;
    crewedMods.forEach((m) => {
      if (m.id !== 'gh' || !m.trays) return;
      m.trays.forEach((tr, ti) => {
        if (tr && tr.grown < tr.need - EPS) { growTr.push({ m: m, tray: ti, crop: tr.crop, grown: tr.grown, need: tr.need }); trayWater += (DD.CROPS[tr.crop] || { water: 1 }).water; }
      });
    });
    const dem = (O.elecWater * nElec + trayWater) * eta;
    let omega, netW;
    if (w > EPS) { omega = 1; netW = sup - dem; } else { omega = dem > 0 ? Math.min(1, sup / dem) : 1; netW = Math.max(0, sup - dem); }
    if (w >= capW - EPS && netW > 0) netW = 0;

    // 식량
    const capF = E.foodBase ? (DD.ECON.foodBase + E.foodHab * habs.length) : 0;
    const f = clamp(+base.f || 0, 0, capF);
    const use = O.crewFood * humans;
    const ration = f > EPS ? 1 : 0;
    const netF = ration ? -use : 0;

    // 모듈 상태
    const tiles = {};
    const hearts = [];
    const crewOkAll = need.length === crewedMods.length;
    let work = 0, idle = 0;
    const workSet = new Set();
    ms.forEach((m) => {
      const k = K(m.x, m.y);
      let st;
      const valid = path.has(k) || !m.built;
      if (!m.built) st = 'build';
      else if (!path.has(k)) st = 'off';
      else if (!conn.has(k)) st = 'link';
      else if (!M[m.id].crew) st = 'work';
      else if (!crewed.has(k)) st = 'idle:crew';
      else if (eta <= EPS) st = 'idle:power';
      else if ((m.id === 'elec' || m.id === 'gh') && omega <= EPS) st = 'idle:water';
      else st = 'work';
      if (!valid && m.built) st = 'off';
      tiles[k] = st;
      if (M[m.id].crew) { if (st === 'work') { work++; workSet.add(k); } else if (st.indexOf('idle') === 0) idle++; }
    });
    // 이웃(온실-거주)
    const habK = new Set(habs.map((m) => K(m.x, m.y)));
    const grow = {};
    ms.forEach((m) => {
      if (m.id !== 'gh') return;
      const k = K(m.x, m.y);
      if (!conn.has(k) || !m.built) return;
      let nh = 0;
      neighbors(m.x, m.y).forEach((n) => { const nk = K(n[0], n[1]); if (habK.has(nk)) { nh++; hearts.push([k, nk]); } });
      m._nh = Math.min(E.heartMax, nh);
    });
    growTr.forEach((tr) => {
      const k = K(tr.m.x, tr.m.y);
      if (!workSet.has(k)) { tr.s = 0; return; }
      tr.s = Math.min(eta, omega) * (1 + E.heartGrow * (tr.m._nh || 0)) * BP.grow[bq];
      grow[k + '#' + tr.tray] = tr.s;
    });

    const bal = eta >= E.balEta && omega >= 1 - EPS && ration === 1 && crewOkAll && work >= E.balMinWork;
    // 산출
    const rate = { prp: 0, aly: 0, dat: 0 }, rate0 = { prp: 0, aly: 0, dat: 0 };     // rate0 = 풍작 배율 없이 계산한 값(gain 을 재귀 없이 구하려고)
    const mulA0 = (1 + O.ration * ration) * (1 + O.bal * (bal ? 1 : 0));
    const mulA = mulA0 * (1 + BP.rate[bq] * ration);
    let labN = 0, fabRate = 0;
    ms.forEach((m) => {
      const k = K(m.x, m.y);
      if (!workSet.has(k)) return;
      if (m.id === 'elec') { rate.prp += O.elecPrp * eta * omega * mulA * (env.kind === 'ice' ? O.iceElec : 1); rate0.prp += O.elecPrp * eta * omega * mulA0 * (env.kind === 'ice' ? O.iceElec : 1); }
      else if (m.id === 'smelt') { rate.aly += O.smeltAly * eta * mulA * (env.kind === 'foundry' ? O.foundrySmelt : 1); rate0.aly += O.smeltAly * eta * mulA0 * (env.kind === 'foundry' ? O.foundrySmelt : 1); }
      else if (m.id === 'lab') { labN++; rate.dat += O.labDat * eta * mulA * (env.kind === 'obs' ? O.obsLab : 1); rate0.dat += O.labDat * eta * mulA0 * (env.kind === 'obs' ? O.obsLab : 1); }
      else if (m.id === 'fab') fabRate += eta * (1 + R.mold) / O.fabHours;     // 키트/시간. 활기·균형은 안 곱한다
    });
    const capR = DD.CAP_PER_LV, lv = lvOf(env);
    const rateCapped = { prp: Math.min(rate.prp, capR.prp * lv), aly: Math.min(rate.aly, capR.aly * lv), dat: Math.min(rate.dat, capR.dat * lv) };
    const cap0 = { prp: Math.min(rate0.prp, capR.prp * lv), aly: Math.min(rate0.aly, capR.aly * lv), dat: Math.min(rate0.dat, capR.dat * lv) };
    const gain = (rateCapped.prp + rateCapped.aly + rateCapped.dat) - (cap0.prp + cap0.aly + cap0.dat);   // 풍작이 실제로 더한 생산(/h) — 상한에 닿은 땅은 0

    const St = {
      gen: gen, draw: draw, eta: eta, omega: omega,
      crew: { supply: supply, used: crewedMods.length, need: need.length },
      tall: tallK, shade: shade,
      water: { stock: w, cap: capW, sup: sup, dem: dem, net: netW },
      food: { stock: f, cap: capF, use: use, net: netF },
      ration: ration, bal: bal, rate: rate, rateCapped: rateCapped,
      tiles: tiles, grow: grow, hearts: hearts,
      boost: boost, glints: glints, fabRate: fabRate, lab: labN, labRate: rate.dat,
      bump: { q: bq, grow: BP.grow[bq], rate: BP.rate[bq] * ration, gain: gain }
    };
    return { St: St, growTr: growTr, idle: idle, work: work, ms: ms, conn: conn, cm: cm, habs: habs.length };
  }
  function steady(base, env, t) { return calc(base, env, t).St; }

  /* ------------------------------------------------------------------ 마당 건물 · 풍작 (OUTPOST_YARD.md 2.3 · 5.4) */
  // 지어졌고(doneMs <= now) 허브에 이어져 'work' 인 id 모듈이 있으면 1. 옮기는 중이면 doneMs 가 미래라 0. base 가 없으면 0
  function yardOn(id, base, env, now) {
    if (!base || !Array.isArray(base.m)) return 0;
    const ms = mods(base, now).filter((m) => m.id === id && m.built);
    if (!ms.length) return 0;
    const tiles = calc(base, env || {}, now).St.tiles;
    return ms.some((m) => tiles[K(m.x, m.y)] === 'work') ? 1 : 0;
  }
  const yard = {
    bea: function (base, env, now) { return yardOn('bea', base, env, now); },
    gar: function (base, env, now) { return yardOn('gar', base, env, now); }
  };

  function bumpTune(score) {
    const B = D().BUMP;
    score = fin(+score) ? clamp(+score, 0, 1) : 0;
    if (!(score >= B.minScore - 1e-12)) return { q: 1, hours: B.autoHours };
    const row = B.hours.find((h) => score >= h[0] - 1e-12) || B.hours[B.hours.length - 1];
    return { q: 2, hours: row[1] };
  }
  function bumpAuto() { return { q: 1, hours: D().BUMP.autoHours }; }
  // cx = {base, now}. 살아 있는 손 등급 풍작은 자동 등급으로 늘릴 수 없다(changed:false). 그 밖에는 더 긴 끝 · 더 높은 등급만 남긴다
  function bumpApply(cx, tune) {
    const base = cloneBase(cx.base), now = cx.now;
    const B = D().BUMP;
    let hmax = B.autoHours; B.hours.forEach((h) => { if (h[1] > hmax) hmax = h[1]; });
    tune = { q: clamp((tune && +tune.q) | 0, 1, 2), hours: tune && fin(+tune.hours) ? clamp(+tune.hours, 0, hmax) : 0 };
    const t0 = +base.bmt || 0, q0 = base.bmq | 0, active = t0 > now;
    if (active && tune.q < q0) return { ok: true, base: base, changed: false };
    const end = Math.max(active ? t0 : 0, now + tune.hours * H);
    const q = active ? Math.max(q0, tune.q) : tune.q;
    const changed = end !== t0 || q !== q0;
    base.bmt = end; base.bmq = q;
    return { ok: true, base: base, changed: changed };
  }
  function bumpState(base, env, now, bs) {
    const B = D().BUMP;
    const out = { has: false, work: false, avail: false, ready: false, active: false, q: 0, grow: 1, rate: 0, endMs: 0 };
    if (!base || !Array.isArray(base.m)) return out;
    const ghs = mods(base, now).filter((m) => m.id === 'gh' && m.built);
    out.has = ghs.length > 0;
    if (out.has) { const tiles = calc(base, env || {}, now).St.tiles; out.work = ghs.some((m) => tiles[K(m.x, m.y)] === 'work'); }
    out.avail = out.has && !!bs && !tutPending(bs, env) && ((bs.hv | 0) >= B.minHv);
    const bmt = +base.bmt || 0;
    out.active = bmt > now;
    out.ready = out.avail && out.work && !out.active;
    if (out.active) { out.q = clamp(base.bmq | 0, 0, 2); out.grow = B.grow[out.q]; out.rate = B.rate[out.q]; out.endMs = bmt; }
    return out;
  }
  function bumpDat(stars, auto) {
    const d = D().BUMP.dat;
    return auto ? d[0] : d[clamp(stars | 0, 1, 3) - 1];
  }

  /* ------------------------------------------------------------------ 연구 (OUTPOST_LAB.md 3.1) */
  // 단계 묶음 ot: id 마다 2비트(ORDER 순서). 규칙은 전부 22 의 RESEARCH 표에서 읽는다
  function RT() { return D().RESEARCH; }
  function rIdx(id) { return (typeof id === 'string' && hasOwn(RT().T, id)) ? RT().ORDER.indexOf(id) : -1; }
  function researchMax(id) { return rIdx(id) < 0 ? 0 : RT().T[id].max; }
  function researchLv(ot, id) {
    const i = rIdx(id);
    if (i < 0) return 0;
    return Math.min(((ot | 0) >> (2 * i)) & 3, RT().T[id].max);
  }
  function researchSet(ot, id, lv) {
    const i = rIdx(id);
    ot = ot | 0;
    if (i < 0) return ot;
    const v = clamp(lv | 0, 0, RT().T[id].max);
    return (ot & ~(3 << (2 * i))) | (v << (2 * i));
  }
  function researchClean(ot) {
    if (!fin(ot) || Math.floor(ot) !== ot || ot < 0 || ot > 1023) return 0;
    let o = 0;
    RT().ORDER.forEach((id, i) => { o |= researchLv(ot, id) << (2 * i); });
    return o;
  }
  function researchCost(id, lv) {
    const i = rIdx(id);
    if (i < 0) return null;
    const T = RT().T[id];
    lv = lv | 0;
    return (lv >= 0 && lv < T.max) ? T.cost[lv] : null;
  }
  function researchEff(ot) {
    ot = ot | 0;
    const T = RT().T;
    return {
      cell: T.cell.per * researchLv(ot, 'cell'), auto: T.auto.per * researchLv(ot, 'auto'), thump: T.thump.per * researchLv(ot, 'thump'),
      jet: T.jet.per * researchLv(ot, 'jet'), mold: T.mold.per * researchLv(ot, 'mold')
    };
  }
  // 이 땅 분석실들 중 가장 좋은 상태. 분석실이 없으면 'none'
  const LAB_RANK = ['work', 'idle:power', 'idle:crew', 'link', 'off', 'build'];
  function labState(base, env, now) {
    if (!base) return 'none';
    const labs = mods(base, now).filter((m) => m.id === 'lab');
    if (!labs.length) return 'none';
    const tiles = calc(base, env || {}, now).St.tiles;
    let best = LAB_RANK.length + 1, name = 'off';
    labs.forEach((m) => {
      const st = tiles[K(m.x, m.y)], r = LAB_RANK.indexOf(st);
      const rr = r < 0 ? LAB_RANK.length : r;
      if (rr < best) { best = rr; name = r < 0 ? 'off' : st; }
    });
    return name;
  }
  function researchCanBuy(cx, id) {
    const bs = cx.bs || {};
    if (rIdx(id) < 0) return { ok: false, why: 'none', cost: null, lv: 0 };
    const lv = researchLv(bs.ot | 0, id), c = researchCost(id, lv);
    if (c === null) return { ok: false, why: 'max', cost: null, lv: lv };
    if (labState(cx.base, cx.env, cx.now) !== 'work') return { ok: false, why: 'lab', cost: c, lv: lv };
    if ((+(cx.res || {}).dat || 0) < c) return { ok: false, why: 'dat', cost: c, lv: lv };
    return { ok: true, why: null, cost: c, lv: lv };
  }
  function researchBuy(cx, id) {
    const p = researchCanBuy(cx, id);
    if (!p.ok) return { ok: false, why: p.why, cost: p.cost, lv: p.lv };
    const bs = cloneBs(cx.bs);
    bs.ot = researchSet(bs.ot | 0, id, p.lv + 1);
    return { ok: true, bs: bs, d: { dat: 0 - p.cost }, lv: p.lv + 1 };
  }

  /* ------------------------------------------------------------------ 키트 공방 (OUTPOST_LAB.md 2.3) */
  const readyOf = (kq) => Math.floor(kq + 1e-6);
  const kqOf = (base) => clamp(+(base && base.kq) || 0, 0, D().OUT.fabShelf);
  function fabState(base, env, now) {
    const O = D().OUT, ms = mods(base, now), fabs = ms.filter((m) => m.id === 'fab');
    const out = { has: fabs.length > 0, built: fabs.some((m) => m.built), work: false, ready: 0, kq: kqOf(base), rate: 0, nextMs: null, full: false, stalled: false, prog: 0 };
    out.ready = readyOf(out.kq);
    out.full = out.kq >= O.fabShelf - 1e-6;
    if (!out.has) return out;
    const A = calc(base, env, now);
    out.work = fabs.some((m) => A.St.tiles[K(m.x, m.y)] === 'work');
    out.rate = out.work ? A.St.fabRate : 0;
    out.prog = clamp(out.kq - Math.floor(out.kq + 1e-6), 0, 1);   // 다음 온전한 키트까지 차오른 정도 0..1
    // stalled = 일할 수 있는데(rate>0·선반 여유) 수령 창이 지금 닫혀 있다. 일하는 중인데 이 창 안에 다음 키트가 안 끝나면 stalled 아님·nextMs null
    if (out.rate > 0 && !out.full) {
      const claim = +env.claim || 0, winEnd = claim + (+env.capH || 8) * H;
      if (!(claim > 0) || now >= winEnd) out.stalled = true;
      else {
        const need = readyOf(out.kq) + 1 - out.kq;                 // 다음 온전한 키트까지 남은 양
        const ms2 = need / out.rate * H;
        if (now + ms2 <= winEnd + 1e-6) out.nextMs = ms2;
      }
    }
    return out;
  }
  // cx = {base, bs, env, now}. 선반의 온전한 키트를 재고(상한 6)로 옮긴다
  function fabTake(cx) {
    const DD = D(), base = cx.base;
    const has = mods(base, cx.now).some((m) => m.id === 'fab' && m.built);
    if (!has) return { ok: false, why: 'none' };
    const kq = kqOf(base), ready = readyOf(kq);
    if (ready < 1) return { ok: false, why: 'empty' };
    const n = Math.min(ready, DD.BUILD.kitMax - ((cx.bs && cx.bs.kit) | 0));
    if (n < 1) return { ok: false, why: 'kit' };
    const nb = cloneBase(base);
    nb.kq = Math.max(0, kq - n);
    const bs = cloneBs(cx.bs);
    bs.kit = (bs.kit | 0) + n;
    return { ok: true, base: nb, bs: bs, n: n };
  }
  // 수령 없이 모든 개척지를 now 까지 굴린다(acc 유지). 연구를 살 때 지나간 시간을 옛 배율로 굳히려고 쓴다
  function advanceAll(bs, envs, now) {
    let cur = bs;
    Object.keys(envs || {}).forEach((id) => {
      const base = cur.b && cur.b[id], env = envs[id];
      if (!base || !env) return;
      const b0 = (+base.t || 0) > now ? Object.assign({}, base, { t: Math.min(+base.t, Math.max(0, Math.min(now, +env.claim || now))) }) : base;
      const r = advanceRaw(b0, cur, env, now);
      cur = withBs(r.bs, id, r.base);
    });
    return cur;
  }

  /* ------------------------------------------------------------------ base 복제 · 새로 만들기 */
  function cloneBase(b) {
    const o = {};
    Object.keys(b).forEach((k) => {
      if (k === 'm') o.m = b.m.map((r) => r.slice());
      else if (k === 'acc') o.acc = { prp: +b.acc.prp || 0, aly: +b.acc.aly || 0, dat: +b.acc.dat || 0 };
      else o[k] = b[k];
    });
    if (!o.m) o.m = [];
    if (!o.acc) o.acc = { prp: 0, aly: 0, dat: 0 };
    return o;
  }
  const cloneBs = (bs) => Object.assign({}, bs);
  // 놀이 3종(OUTPOST_PLAY.md 2.2절)의 평평한 숫자 키 20개. 객체가 아니라 숫자인 이유: 옛 페이지의 safeExtra 가 숫자는 그대로 남긴다. bs.v 는 1 그대로.
  function emptyBs() {
    return { v: 1, kit: 0, kc: 0, gift: 0, nb: 0, fk: 0, hv: 0, hvk: 0, ar: 1, tut: 0,
      pk_d: 0, dyd: 0, dyn: 0, dys: 0, dyb: 0, dym: 0, dyq: 0, dyf: 0,
      pod_n: 0, pod_d: 0, pod_dn: 0, pod_kd: 0, pod_dd: 0, pod_st: 0, pod_tu: 0,
      rv_d: 0, rv_f: 0, rv_0: 0, rv_1: 0, rv_2: 0, b: {} };
  }
  function newBase(id, now) { return { t: now, n: 0, su: 0, vg: -1, w: 20, f: 20, tun: 0, tq: 0, sv: 0, acc: { prp: 0, aly: 0, dat: 0 }, m: [] }; }
  function withBs(bs, id, base) { const o = cloneBs(bs); o.b = Object.assign({}, bs.b); o.b[id] = base; return o; }

  /* ------------------------------------------------------------------ 비용 */
  function secMul(env) { return 1 + D().BUILD.secMulPer * ((env.sec | 0 || 1) - 1); }
  function cost(id, env, bs) {
    const DD = D(), B = DD.BUILD, M = hasOwn(DD.MODS, id) ? DD.MODS[id] : null;
    if (!M) return { aly: 0, dat: 0, kit: 0, secs: 0, own: false };
    const mul = secMul(env);
    let aly = ceil9(M.aly * mul), dat = M.dat ? ceil9(M.dat * mul) : 0;
    let secs = M.secs, kit = 0, own = false;
    const fk = bs ? bs.fk | 0 : 0, nb = bs ? bs.nb | 0 : 0;
    if (M.kit) {
      if (bs && (bs.kit | 0) > 0) kit = 1;
      else { own = true; aly = ceil9(M.aly * mul * B.ownAlyMul); secs = ceil9(secs * B.ownSecsMul); }
    }
    if (id !== 'tube') {
      if (id === 'gh' && !(fk & 1)) secs = B.firstGhElecSecs;
      else if (id === 'elec' && !(fk & 2)) secs = B.firstGhElecSecs;
      else if (nb < B.quickN) secs = B.quickSecs;
    }
    return { aly: aly, dat: dat, kit: kit, secs: secs, own: own };
  }
  function keyCost(id, env) { const c = cost(id, env, { kit: 1, fk: 31, nb: 99 }); return c; }   // 키트 값(환불·표시 기준)

  /* ------------------------------------------------------------------ 놓기 */
  function slotLimit(ms, now) {
    const B = D().BUILD;
    const habs = ms.filter((m) => m.id === 'hab' && m.built).length;
    return habs >= B.slots3Habs ? B.slots3 : B.slots;
  }
  const constructing = (ms) => ms.filter((m) => !m.built && m.taps !== -1);
  function maxFor(id, base) {
    const M = D().MODS[id];   // 호출자가 own 으로 걸러 온 id
    if (id === 'drill') return D().OUT.drillMax[clamp(base.vg | 0, 0, 3)];
    return M.max;
  }
  // 손가락 안내가 아직 남았는가 — 안내는 햇빛 넉넉한 곳(phi >= rtgPhiBelow)에서만 돈다(tutNext 와 같은 조건). 비트 2..1024 가 다 켜지면 끝
  function tutPending(bs, env) {
    const DD = D();
    if (!((+(env && env.phi) || 0) >= DD.ECON.rtgPhiBelow)) return false;
    let need = 0;
    Object.keys(DD.TUT_BITS).forEach((k) => { if (k !== 'open') need |= DD.TUT_BITS[k]; });
    return (((bs && bs.tut) | 0) & need) !== need;
  }
  function isLocked(id, base, env, ms, bs) {
    const builtN = (i) => ms.filter((m) => m.id === i && m.built).length;
    switch (id) {
      // 세 번째 조각 건물은 안내가 끝나야 열린다(대본의 합금 150 과 마지막 '균형' 단계를 깨지 않게). bs 가 없으면 안내 중으로 본다
      case 'lab': return tutPending(bs, env) || builtN('hab') < 1;
      case 'fab': return tutPending(bs, env) || builtN('smelt') < 1;
      case 'mir': return tutPending(bs, env) || builtN('sol') < D().ECON.mirNeedSol || (+env.phi || 0) < D().ECON.mirPhiMin;
      // 네 번째 조각(OUTPOST_YARD.md 2.2): 그 놀이를 한 번 해 본 뒤에 열린다. bs 가 없으면 잠긴 것으로 본다
      case 'bea': return tutPending(bs, env) || !(((bs && bs.pod_tu) | 0) > 0);
      case 'gar': return tutPending(bs, env) || !(((bs && bs.rv_f) | 0) > 0);
      case 'bat': return builtN('sol') < 1;
      // 거주 모듈은 '발전기 하나' 뒤에 열린다 — 햇빛이 없는 먼 곳에서는 패널이 아니라 전지가 그 발전기다
      case 'hab': return builtN('sol') + builtN('rtg') < 1;
      case 'rtg': return !((+env.phi || 0) < D().ECON.rtgPhiBelow);
      case 'drill': return !((base.vg | 0) >= 0);
      case 'tank': case 'elec': return builtN('drill') < 1;
      case 'smelt': case 'gh': return builtN('hab') < 1;
      default: return false;
    }
  }
  function canPlace(cx, id, x, y) {
    const DD = D(), M = hasOwn(DD.MODS, id) ? DD.MODS[id] : null, base = cx.base, env = cx.env, now = cx.now, bs = cx.bs, res = cx.res || {};
    if (!M) return { ok: false, why: 'none' };
    const c = cost(id, env, bs);
    const fail = (why) => ({ ok: false, why: why, cost: c });
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= 6 || y >= 7) return fail('range');
    if (isVoidCell(x, y)) return fail('void');
    if (ringOf(x, y) > ringMax(env)) return fail('fog');
    if (isHub(x, y)) return fail('hub');
    if (rockSet(env).has(K(x, y))) return fail('rock');
    if (modAt(base, x, y)) return fail('occupied');
    const ms = mods(base, now);
    if (isLocked(id, base, env, ms, cx.bs)) return fail('locked');
    if (ms.filter((m) => m.id === id).length >= maxFor(id, base) || base.m.length >= DD.MAX_MODS) return fail('max');
    const lim = slotLimit(ms, now), used = constructing(ms).length;
    if (id !== 'tube' && used >= lim) return fail('slots');
    if ((+res.aly || 0) < c.aly) return fail('aly');
    if ((+res.dat || 0) < c.dat) return fail('dat');
    const conn = connectedFrom(ms, env).conn;
    const linked = neighbors(x, y).some((n) => conn.has(K(n[0], n[1])));
    return { ok: true, cost: c, linked: linked, slotsFree: lim - used };
  }
  function newModArr(id, x, y, doneMs) {
    const code = D().CODE[id];
    return id === 'gh' ? [code, x, y, doneMs, 0, 0, 0, 0, 0, 0, 0] : [code, x, y, doneMs, 0];
  }
  function place(cx, id, x, y) {
    const p = canPlace(cx, id, x, y);
    if (!p.ok) return p;
    const c = p.cost, B = D().BUILD, now = cx.now;
    const doneMs = id === 'tube' ? 0 : now + c.secs * 1000;
    const base = cloneBase(cx.base);
    base.m.push(newModArr(id, x, y, doneMs));
    const bs = cloneBs(cx.bs);
    if (c.kit) bs.kit = (bs.kit | 0) - 1;
    if (id !== 'tube') {
      bs.nb = (bs.nb | 0) + 1;
      if (id === 'gh') bs.fk = bs.fk | 1;
      if (id === 'elec') bs.fk = bs.fk | 2;
    }
    return { ok: true, base: base, bs: withBsKeep(bs, cx), d: { aly: 0 - c.aly, dat: 0 - c.dat }, cost: c, doneMs: doneMs, linked: p.linked };
  }
  function withBsKeep(bs) { return bs; }

  function tubePath(cx, cells) {
    const DD = D(), env = cx.env;
    if (!Array.isArray(cells) || !cells.length || cells.length > 80) return { ok: false, why: 'noPath', at: 0 };
    const seen = new Set();
    const lay = [];
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      if (!Array.isArray(c) || !Number.isInteger(c[0]) || !Number.isInteger(c[1])) return { ok: false, why: 'noPath', at: i };
      if (i > 0) {
        const p = cells[i - 1];
        if (Math.abs(c[0] - p[0]) + Math.abs(c[1] - p[1]) > 1) return { ok: false, why: 'noPath', at: i };
      }
      const st = cellState(cx.base, env, c[0], c[1]);
      const k = K(c[0], c[1]);
      if (st === 'mod' || st === 'hub' || seen.has(k)) { seen.add(k); continue; }
      if (st !== 'free') return { ok: false, why: 'noPath', at: i };
      seen.add(k);
      lay.push([c[0], c[1]]);
    }
    const n = lay.length;
    const c1 = cost('tube', env, cx.bs).aly;
    if (!n) return { ok: true, base: cloneBase(cx.base), bs: cloneBs(cx.bs), d: { aly: 0, dat: 0 }, n: 0 };
    if (cx.base.m.length + n > DD.MAX_MODS) return { ok: false, why: 'max', at: 0 };
    if ((+(cx.res || {}).aly || 0) < c1 * n) return { ok: false, why: 'aly', at: 0 };
    const base = cloneBase(cx.base);
    lay.forEach((c) => base.m.push(['tu', c[0], c[1], 0, 0]));
    return { ok: true, base: base, bs: cloneBs(cx.bs), d: { aly: -c1 * n, dat: 0 }, n: n };
  }

  /* ------------------------------------------------------------------ 옮기기 · 철거 · 거들기 · 서두르기 */
  function findIdx(base, x, y) { for (let i = 0; i < base.m.length; i++) if (base.m[i][1] === x && base.m[i][2] === y) return i; return -1; }
  function move(cx, fx, fy, tx, ty) {
    const base = cx.base, env = cx.env, now = cx.now, B = D().BUILD;
    if (isHub(fx, fy)) return { ok: false, why: 'hub' };
    const i = findIdx(base, fx, fy);
    if (i < 0) return { ok: false, why: 'none' };
    const p = parseMod(base.m[i], now);
    if (!p.built) return { ok: false, why: p.moving ? 'none' : 'time' };
    if (!Number.isInteger(tx) || !Number.isInteger(ty) || tx < 0 || ty < 0 || tx >= 6 || ty >= 7) return { ok: false, why: 'range' };
    if (isVoidCell(tx, ty)) return { ok: false, why: 'void' };
    if (ringOf(tx, ty) > ringMax(env)) return { ok: false, why: 'fog' };
    if (isHub(tx, ty)) return { ok: false, why: 'hub' };
    if (rockSet(env).has(K(tx, ty))) return { ok: false, why: 'rock' };
    if (modAt(base, tx, ty)) return { ok: false, why: 'occupied' };
    const nb = cloneBase(base), arr = nb.m[i];
    arr[1] = tx; arr[2] = ty;
    if (p.id !== 'tube') { arr[3] = now + B.moveMs; arr[4] = -1; }
    return { ok: true, base: nb, bs: cloneBs(cx.bs), d: { aly: 0, dat: 0 } };
  }
  function remove(cx, x, y, opts) {
    if (isHub(x, y)) return { ok: false, why: 'hub' };
    const i = findIdx(cx.base, x, y);
    if (i < 0) return { ok: false, why: 'none' };
    const DD = D(), B = DD.BUILD, M = DD.MODS;
    const p = parseMod(cx.base.m[i], cx.now);
    if (!p.id) return { ok: false, why: 'none' };
    const kc = keyCost(p.id, cx.env);
    const building = !p.built && p.taps !== -1;
    let refund;
    if (building) {
      const f = (opts && opts.full) || null;
      refund = f ? { aly: f.aly | 0, dat: f.dat | 0, kit: f.kit | 0 } : { aly: kc.aly, dat: kc.dat, kit: M[p.id].kit ? 1 : 0 };
    } else {
      refund = { aly: floor9(kc.aly * B.refundPct), dat: floor9(kc.dat * B.refundPct), kit: M[p.id].kit ? 1 : 0 };
    }
    const base = cloneBase(cx.base);
    base.m.splice(i, 1);
    const bs = cloneBs(cx.bs);
    if (refund.kit) { const k0 = bs.kit | 0; bs.kit = Math.min(B.kitMax, k0 + refund.kit); refund.kit = bs.kit - k0; }   // 상한이 차 있으면 실제로 늘어난 만큼만 말한다
    return { ok: true, base: base, bs: bs, d: { aly: refund.aly, dat: refund.dat }, refund: refund };
  }
  function assist(cx, x, y) {
    const i = findIdx(cx.base, x, y);
    if (i < 0) return { ok: false, why: 'none' };
    const B = D().BUILD, p = parseMod(cx.base.m[i], cx.now);
    if (p.built || p.taps === -1) return { ok: false, why: 'done' };
    if (p.taps >= B.assistMax) return { ok: false, why: 'max' };
    const base = cloneBase(cx.base);
    base.m[i][3] = Math.max(cx.now, p.doneMs - B.assistMs);
    base.m[i][4] = p.taps + 1;
    return { ok: true, base: base, left: Math.max(0, base.m[i][3] - cx.now) };
  }
  function hurry(cx, x, y) {
    const i = findIdx(cx.base, x, y);
    if (i < 0) return { ok: false, why: 'none' };
    const B = D().BUILD, p = parseMod(cx.base.m[i], cx.now);
    if (p.built || p.taps === -1) return { ok: false, why: 'done' };
    const left = p.doneMs - cx.now;
    if (left <= B.hurryMinLeftMs) return { ok: false, why: 'time' };
    const cut = Math.floor(left / 2), k = Math.ceil(cut / B.hurryDatMs - 1e-9);
    if ((+(cx.res || {}).dat || 0) < k) return { ok: false, why: 'dat' };
    const base = cloneBase(cx.base);
    base.m[i][3] = p.doneMs - cut;
    return { ok: true, base: base, bs: cloneBs(cx.bs), d: { aly: 0, dat: -k }, cutMs: cut };
  }

  /* ------------------------------------------------------------------ 시뮬: advance */
  function capTotal(env, res) { return D().CAP_PER_LV[res] * lvOf(env) * (+env.capH || 8); }

  function nextEventAfter(base, env, t) {
    let best = Infinity;
    (base.m || []).forEach((m) => { const d = +m[3] || 0; if (d > t && d < best) best = d; });
    if ((+base.tun || 0) > t && base.tun < best) best = base.tun;
    if ((+base.bmt || 0) > t && base.bmt < best) best = base.bmt;
    const A = calc(base, env, t);
    A.growTr.forEach((tr) => { if (tr.s > EPS) { const e = t + (tr.need - tr.grown) * 60000 / tr.s; if (e < best) best = e; } });
    return best === Infinity ? null : best;
  }

  function advanceRaw(base0, bs0, env, now) {
    const DD = D(), B = DD.BUILD;
    const base = cloneBase(base0);
    let bs = bs0;
    const capMs = (+env.capH || 8) * H, claim = +env.claim || 0;
    const full = claim > 0 && now - claim >= capMs;
    const add = { prp: 0, aly: 0, dat: 0 };
    const clampAcc = () => ['prp', 'aly', 'dat'].forEach((r) => { const cap = capTotal(env, r); if (base.acc[r] > cap) base.acc[r] = cap; });
    const zero = () => { clampAcc(); return { base: base, bs: bs, add: add, full: full, nextEvt: nextEventAfter(base, env, Math.max(now, +base.t || 0)) }; };
    if (!(claim > 0) && !(+base.t > 0)) { /* 시계 없음: 적분 없이 t 만 */ }
    if (now < claim || (+base.t || 0) > now) return zero();   // 시계 역행: 아무것도 안 쌓인다
    const start = Math.max(+base.t || 0, claim), end = Math.min(now, claim + capMs);
    const acc0 = { prp: base.acc.prp, aly: base.acc.aly, dat: base.acc.dat };
    if (claim > 0 && start < end) {
      let cur = start, guard = 0;
      while (cur < end - 1e-6 && guard++ < 4000) {
        const A = calc(base, env, cur), S = A.St;
        let nxt = end;
        base.m.forEach((m) => { const d = +m[3] || 0; if (d > cur + 1e-9 && d < nxt) nxt = d; });
        if ((+base.tun || 0) > cur + 1e-9 && base.tun < nxt) nxt = base.tun;
        if ((+base.bmt || 0) > cur + 1e-9 && base.bmt < nxt) nxt = base.bmt;
        A.growTr.forEach((tr) => { if (tr.s > EPS) { const e = cur + (tr.need - tr.grown) * 60000 / tr.s; if (e < nxt) nxt = e; } });
        const w = S.water;
        if (w.net < -EPS && w.stock > EPS) { const e = cur + w.stock / (-w.net) * H; if (e < nxt) nxt = e; }
        else if (w.net > EPS && w.stock < w.cap - EPS) { const e = cur + (w.cap - w.stock) / w.net * H; if (e < nxt) nxt = e; }
        const fd = S.food;
        if (fd.net < -EPS && fd.stock > EPS) { const e = cur + fd.stock / (-fd.net) * H; if (e < nxt) nxt = e; }
        let dt = Math.min(nxt, end) - cur;
        if (dt < 1e-3) dt = Math.min(1e-3, end - cur);
        const hrs = dt / H;
        ['prp', 'aly', 'dat'].forEach((r) => { base.acc[r] += S.rateCapped[r] * hrs; });
        // 공방 선반: 같은 수령 창 안에서만 쌓이고 선반(fabShelf)에서 멈춘다. 깎는 덧셈이라 쪼개 굴려도 같다. bs 는 건드리지 않는다
        if (S.fabRate > 0) base.kq = Math.min(DD.OUT.fabShelf, (+base.kq || 0) + S.fabRate * hrs);
        base.w = clamp(w.stock + w.net * hrs, 0, w.cap);
        if (base.w < 1e-7) base.w = 0;
        if (base.w > w.cap - 1e-7) base.w = w.cap;
        base.f = Math.max(0, fd.stock + fd.net * hrs);
        if (base.f < 1e-7) base.f = 0;
        A.growTr.forEach((tr) => {
          if (!(tr.s > 0)) return;
          const arr = base.m[tr.m.i], gi = 6 + tr.tray * 3;
          let g = arr[gi] + tr.s * dt / 60000;
          if (g > tr.need - 1e-7) g = tr.need;
          arr[gi] = g;
        });
        cur += dt;
      }
    }
    base.t = now;
    // 첫 분해기 가동 선물 (한 번, 1시간 분량 = 분해기 하나의 시간당 추진제)
    const fk = bs.fk | 0;
    if (!(fk & 8) && base.m.some((m) => m[0] === 'el' && (+m[3] || 0) <= now)) {
      bs = cloneBs(bs); bs.fk = fk | 8;
      base.acc.prp += DD.OUT.elecPrp * B.firstElecGiftHours;
    }
    ['prp', 'aly', 'dat'].forEach((r) => {
      const cap = capTotal(env, r);
      if (base.acc[r] > cap) base.acc[r] = cap;
      add[r] = base.acc[r] - acc0[r];
      if (add[r] < 0) add[r] = 0;
    });
    return { base: base, bs: bs, add: add, full: full, nextEvt: nextEventAfter(base, env, now) };
  }
  function advance(cx) { return advanceRaw(cx.base, cx.bs, cx.env, cx.now); }

  function bars(base, env, now) {
    const S = steady(base, env, now);
    return { pw: { gen: S.gen, draw: S.draw, eta: S.eta }, wt: { stock: S.water.stock, cap: S.water.cap, net: S.water.net },
      fd: { stock: S.food.stock, cap: S.food.cap, net: S.food.net }, cw: { used: S.crew.used, supply: S.crew.supply }, bal: S.bal };
  }
  function deltaIf(cx, id, x, y) {
    const DD = D();
    const before = bars(cx.base, cx.env, cx.now);
    const st0 = steady(cx.base, cx.env, cx.now);
    const zero = { pw: { gen: 0, draw: 0 }, wt: { net: 0 }, fd: { net: 0 }, cw: { used: 0, supply: 0 }, prp: 0, aly: 0, dat: 0, fab: 0, after: before };
    if (!hasOwn(DD.MODS, id) || cellState(cx.base, cx.env, x, y) !== 'free') return zero;
    const b2 = cloneBase(cx.base);
    b2.m.push(newModArr(id, x, y, cx.now));   // 막 끝난 것으로 본다 = 인원 줄(완공 순)의 맨 뒤
    const after = bars(b2, cx.env, cx.now);
    const st1 = steady(b2, cx.env, cx.now);
    return {
      pw: { gen: after.pw.gen - before.pw.gen, draw: after.pw.draw - before.pw.draw },
      wt: { net: after.wt.net - before.wt.net }, fd: { net: after.fd.net - before.fd.net },
      cw: { used: after.cw.used - before.cw.used, supply: after.cw.supply - before.cw.supply },
      prp: st1.rateCapped.prp - st0.rateCapped.prp, aly: st1.rateCapped.aly - st0.rateCapped.aly,
      dat: st1.rateCapped.dat - st0.rateCapped.dat, fab: st1.fabRate - st0.fabRate, after: after
    };
  }

  const FK_ALL = 31;
  function badge(base, env, now) {
    const r = advanceRaw(base, { fk: FK_ALL }, env, now);
    const ms = mods(r.base, now);
    const ripe = farmRipe(r.base, env, now).length;
    const t0 = +base.t || 0;
    const done = (base.m || []).filter((m) => (+m[3] || 0) > t0 && (+m[3] || 0) <= now && m[0] !== 'tu' && (m[4] | 0) !== -1).length;   // 옮긴 것은 완공이 아니다
    const A = calc(r.base, env, now);
    const dust = (+env.phi || 0) >= D().ECON.solarPhiMin && ms.some((m) => m.id === 'sol' && m.built && A.conn.has(K(m.x, m.y))) && !((+r.base.tun || 0) > now);
    return { ripe: ripe, done: done, dust: dust, idle: A.idle, ready: ripe > 0 || done > 0 || dust };
  }
  function preview(bs, envs, now) {
    const out = { add: { prp: 0, aly: 0, dat: 0 }, per: [], full: false, badges: {} };
    let cur = bs;   // 첫 분해기 선물은 계정에 한 번 — 수령(collectAll)과 같이 bs 를 이어 넘긴다
    Object.keys(envs || {}).forEach((id) => {
      const base = bs.b && bs.b[id], env = envs[id];
      if (!base || !env) return;
      const r = advanceRaw(base, cur, env, now);
      cur = r.bs;
      const a = { prp: r.base.acc.prp, aly: r.base.acc.aly, dat: r.base.acc.dat };
      out.per.push({ id: id, sec: env.sec, add: a });
      ['prp', 'aly', 'dat'].forEach((k) => { out.add[k] += a[k]; });
      if (r.full) out.full = true;
      out.badges[id] = badge(base, env, now);
    });
    return out;
  }
  function collectAll(bs, envs, now) {
    let cur = bs;
    const out = { bs: null, per: [], add: { prp: 0, aly: 0, dat: 0 }, full: false };
    Object.keys(envs || {}).forEach((id) => {
      const base = cur.b && cur.b[id], env = envs[id];
      if (!base || !env) return;
      const r = advanceRaw(base, cur, env, now);
      const a = { prp: r.base.acc.prp, aly: r.base.acc.aly, dat: r.base.acc.dat };
      out.per.push({ id: id, sec: env.sec, add: a });
      ['prp', 'aly', 'dat'].forEach((k) => { out.add[k] += a[k]; });
      if (r.full) out.full = true;
      const nb = r.base;
      nb.acc = { prp: 0, aly: 0, dat: 0 };
      nb.t = Math.max(now, 0);
      cur = withBs(r.bs, id, nb);
    });
    out.bs = cur;
    return out;
  }

  /* ------------------------------------------------------------------ 선물 · 키트 · 튜토리얼 */
  function kits(bs, mis, ids) {
    const B = D().BUILD;
    let units = 0;
    (ids || []).forEach((id) => {
      const m = mis && mis[id];
      const s = isObj(m) ? (m.s | 0) : (typeof m === 'number' ? m | 0 : 0);
      const n = popc(s);
      if (n >= 1) units++;
      if (n >= 3) units++;
    });
    const kc = bs.kc | 0, kit = bs.kit | 0;
    const add = Math.max(0, Math.min(units - kc, B.kitMax - kit));
    const out = cloneBs(bs);
    out.kit = kit + add; out.kc = kc + add;
    return { bs: out, add: add };
  }
  function gift(bs) {
    const B = D().BUILD;
    if (bs.gift) return { bs: cloneBs(bs), aly: 0, kit: 0 };
    const out = cloneBs(bs);
    const kit = Math.max(0, Math.min(B.giftKit, B.kitMax - (bs.kit | 0)));
    out.gift = 1; out.kit = (bs.kit | 0) + kit;
    return { bs: out, aly: B.giftAly, kit: kit };
  }
  function tutNext(bs, base, env) {
    const DD = D(), T = DD.TUT_CELLS, tut = bs.tut | 0, bit = DD.TUT_BITS;
    const lowPhi = (+env.phi || 0) < DD.ECON.rtgPhiBelow;
    // 손가락 안내는 햇빛이 넉넉한 곳에서만 한다 — 대본이 패널 3장 기준이라 어두운 곳에서는 전력이 모자라 작물이 몇 분씩 안 익는다.
    // 어두운 곳을 먼저 연 사람은 안내 없이 짓고, 햇빛이 닿는 개척지를 처음 열 때 안내를 받는다(비트는 그대로 남는다).
    if (lowPhi) return null;
    const need = bit.first | bit.tube | bit.hab | bit.plant | bit.survey | bit.drill | bit.elec | bit.harvest | bit.tune | bit.bal;
    if ((tut & need) === need) return null;
    const now = +env.now || 0;
    const ms = mods(base, now >= 0 ? Math.max(now, 1e15) : 1e15);   // 공사 중이어도 '있음'으로 센다
    const has = (id) => ms.some((m) => m.id === id);
    const cnt = (id) => ms.filter((m) => m.id === id).length;
    const gh = ms.find((m) => m.id === 'gh');
    const S = steady(base, env, now || 0);
    if (!cnt('sol')) return { bit: bit.first, cell: T.sol1, btn: 'card:sol' };
    if (!(tut & bit.tube) && cnt('sol') < 2) return { bit: bit.first, cell: T.sol2, btn: 'card:sol' };
    if (!(tut & bit.tube) && !has('tube')) return { bit: bit.tube, path: T.tube, btn: 'tube' };
    if (!(tut & bit.hab) && !has('hab')) return { bit: bit.hab, cell: T.hab, btn: 'card:hab' };
    if (!(tut & bit.plant)) {
      if (!gh) return { bit: bit.plant, cell: T.gh, btn: 'card:gh' };
      return { bit: bit.plant, cell: [gh.x, gh.y], btn: 'tray' };
    }
    if (!(tut & bit.survey)) return { bit: bit.survey, btn: 'survey' };
    if (!(tut & bit.drill) && !has('drill')) return { bit: bit.drill, cell: T.drill, btn: 'card:drill' };
    if (!(tut & bit.elec) && !has('elec')) return { bit: bit.elec, cell: T.elec, btn: 'card:elec' };
    if (!(tut & bit.harvest) && has('elec') && S.eta < 1 && cnt('sol') < 3) return { bit: bit.elec, cell: T.sol3, btn: 'card:sol' };
    if (!(tut & bit.harvest)) return { bit: bit.harvest, btn: 'harvest' };
    if (!(tut & bit.tune)) return { bit: bit.tune, btn: 'solar' };
    if (!(tut & bit.bal)) return { bit: bit.bal, btn: 'collect' };
    return null;
  }

  /* ------------------------------------------------------------------ sanitize */
  function cleanInt(v, lo, hi, def) { return (fin(v) && Math.floor(v) === v) ? clamp(v, lo, hi) : def; }
  function cleanNum(v, lo, hi, def) { return fin(v) ? clamp(v, lo, hi) : def; }
  // 탐사차 슬롯 24비트 기록: 정수·범위 밖이면 0, 필드가 표 범위를 넘으면(aly·prp>20, water>12, food>4) 통째로 0
  function cleanRv(v) {
    if (!fin(v) || Math.floor(v) !== v || v < 0 || v > 16777215) return 0;
    if ((v & 31) > 20 || ((v >>> 5) & 31) > 20 || ((v >>> 11) & 15) > 12 || ((v >>> 15) & 7) > 4) return 0;
    return v;
  }
  function safeExtra(v) {
    if (typeof v === 'number') return fin(v) ? v : undefined;
    if (typeof v === 'boolean') return v;
    if (typeof v === 'string') return v.length <= 64 ? v : undefined;
    return undefined;
  }
  function cleanMods(m) {
    const DD = D(), ID = IDmap(), out = [], seen = new Set(), count = {};
    const maxOf = (id) => id === 'drill' ? Math.max.apply(null, DD.OUT.drillMax) : DD.MODS[id].max;
    let gh = 0;
    if (!Array.isArray(m)) return out;
    for (let i = 0; i < m.length && out.length < DD.MAX_MODS; i++) {
      const r = m[i];
      if (!Array.isArray(r) || r.length < 5 || r.length > 11) continue;
      const code = r[0], id = typeof code === 'string' ? ID[code] : null;
      if (!id) continue;
      const x = r[1], y = r[2];
      if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || x > 5 || y < 0 || y > 6 || isHub(x, y)) continue;
      const k = K(x, y);
      if (seen.has(k)) continue;
      if ((count[id] | 0) >= maxOf(id)) continue;   // 표의 개수 상한 (연결관 99 포함)
      let doneMs = cleanNum(r[3], 0, 1e16, 0);
      const taps = cleanInt(r[4], -1, 20, 0);
      let o;
      if (id === 'gh') {
        if (gh >= 3) continue;
        gh++;
        o = [code, x, y, doneMs, taps];
        if (r.length === 11) {
          for (let t = 0; t < 2; t++) {
            const c0 = r[5 + t * 3], c = (Number.isInteger(c0) && c0 >= 0 && c0 <= 4) ? c0 : 0;
            let n = cleanNum(r[7 + t * 3], 0, 1e5, 0);
            if (c && n !== DD.CROPS[c].min && n !== DD.BUILD.firstCropMin) n = DD.CROPS[c].min;   // 자람 시간은 작물 표(또는 첫 작물)의 값만
            const g = cleanNum(r[6 + t * 3], 0, n, 0);
            o.push(c, c ? g : 0, c ? n : 0);
          }
        }
      } else {
        if (id === 'tube') doneMs = 0;
        o = [code, x, y, doneMs, taps];
      }
      seen.add(k);
      count[id] = (count[id] | 0) + 1;
      out.push(o);
    }
    return out;
  }
  function cleanBase(b, now0) {
    if (!isObj(b)) return null;
    const out = {};
    const def = newBase('x', cleanNum(b.t, 0, 1e16, 0));
    Object.keys(b).forEach((k) => {
      if (UNSAFE[k] || k.length > 16) return;
      const v = b[k];
      switch (k) {
        case 't': out.t = cleanNum(v, 0, 1e16, 0); break;
        case 'n': out.n = cleanInt(v, 0, 1e7, 0); break;
        case 'su': out.su = cleanInt(v, 0, 1e7, 0); break;
        case 'vg': out.vg = cleanInt(v, -1, 3, -1); break;
        case 'w': out.w = cleanNum(v, 0, 1e4, 20); break;
        case 'f': out.f = cleanNum(v, 0, 1e4, 20); break;
        case 'tun': out.tun = cleanNum(v, 0, 1e16, 0); break;
        case 'tq': out.tq = cleanInt(v, 0, 2, 0); break;
        case 'sv': out.sv = cleanInt(v, 0, 3, 0); break;
        case 'kq': out.kq = cleanNum(v, 0, D().OUT.fabShelf, 0); break;   // 공방 선반(있을 때만 — newBase 에는 없다)
        case 'bmt': out.bmt = cleanNum(v, 0, 1e16, 0); break;             // 풍작 끝 ms · 등급 · 놀이 시작 횟수(셋 다 있을 때만 — newBase 에는 없다)
        case 'bmq': out.bmq = cleanInt(v, 0, 2, 0); break;
        case 'bmn': out.bmn = cleanInt(v, 0, 1e7, 0); break;
        case 'acc': {
          // 가능한 가장 큰 통: 상한/h x 5레벨 x 12시간
          const a = isObj(v) ? v : {}, cp = D().CAP_PER_LV;
          out.acc = { prp: cleanNum(a.prp, 0, cp.prp * 60, 0), aly: cleanNum(a.aly, 0, cp.aly * 60, 0), dat: cleanNum(a.dat, 0, cp.dat * 60, 0) };
          break;
        }
        case 'm': out.m = cleanMods(v); break;
        default: { const e = safeExtra(v); if (e !== undefined) out[k] = e; }
      }
    });
    Object.keys(def).forEach((k) => { if (!(k in out)) out[k] = def[k]; });
    out.tun = Math.min(out.tun, (+out.t || 0) + 60 * 24 * H);   // 조율 끝은 t 에서 멀리 못 간다
    if ('bmt' in out) out.bmt = Math.min(out.bmt, (+out.t || 0) + 24 * H);   // 풍작 끝은 일부러 24시간(키가 없던 땅에는 만들지 않는다)
    return out;
  }
  function sanitize(bs, opts) {
    const DD = D();
    if (!isObj(bs)) return emptyBs();
    if (fin(bs.v) && bs.v > DD.V) return bs;
    const out = {};
    Object.keys(bs).forEach((k) => {
      if (UNSAFE[k] || k.length > 16) return;
      const v = bs[k];
      switch (k) {
        case 'v': out.v = 1; break;     // 자리만 잡는다 — 아래에서 새 모듈이 있으면 2 로 올린다(키 순서를 지키려고)
        case 'kit': out.kit = cleanInt(v, 0, 6, 0); break;
        case 'kc': out.kc = cleanInt(v, 0, 1e6, 0); break;
        case 'gift': out.gift = v === 1 || v === true ? 1 : 0; break;
        case 'nb': out.nb = cleanInt(v, 0, 1e6, 0); break;
        case 'fk': out.fk = cleanInt(v, 0, 31, 0); break;
        case 'hv': out.hv = cleanInt(v, 0, 1e6, 0); break;
        case 'hvk': out.hvk = cleanInt(v, 0, 15, 0); break;
        case 'ar': out.ar = v === 0 || v === false ? 0 : 1; break;
        case 'tut': out.tut = cleanInt(v, 0, 8191, 0); break;
        case 'ot': out.ot = researchClean(v); break;
        case 'nw': out.nw = cleanInt(v, 0, 15, 0); break;
        case 'nw2': out.nw2 = cleanInt(v, 0, 3, 0); break;       // 네 번째 조각 카드 본 것 비트(1 신호등 · 2 차고). 없으면 0 — emptyBs 에 넣지 않는다
        case 'gd_d': out.gd_d = cleanInt(v, 0, 1e7, 0); break;   // 황금 수확: UTC 일수 × 4 + 그날 받은 자료 0..3(없으면 0)
        case 'pk_d': out.pk_d = cleanInt(v, 0, 1e6, 0); break;
        case 'dyd': out.dyd = cleanInt(v, 0, 4000000, 0); break;
        case 'dyn': out.dyn = cleanInt(v, 0, 100000, 0); break;
        case 'dys': out.dys = cleanInt(v, 0, 100000, 0); break;
        case 'dyb': out.dyb = cleanInt(v, 0, 100000, 0); break;
        case 'dym': out.dym = fin(v) ? (v >>> 0) : 0; break;
        case 'dyq': out.dyq = cleanInt(v, 0, 3, 0); break;
        case 'dyf': out.dyf = v === 1 || v === true ? 1 : 0; break;
        case 'pod_n': out.pod_n = cleanInt(v, 0, 1e6, 0); break;
        case 'pod_d': out.pod_d = cleanInt(v, 0, 1e6, 0); break;
        case 'pod_dn': out.pod_dn = cleanInt(v, 0, 3, 0); break;
        case 'pod_kd': out.pod_kd = cleanInt(v, 0, 1e6, 0); break;
        case 'pod_dd': out.pod_dd = cleanInt(v, 0, 2, 0); break;
        case 'pod_st': out.pod_st = cleanInt(v, 0, 9, 0); break;
        case 'pod_tu': out.pod_tu = v === 1 || v === true ? 1 : 0; break;
        case 'rv_d': out.rv_d = cleanInt(v, 0, 1e6, 0); break;
        case 'rv_f': out.rv_f = cleanInt(v, 0, 1e6, 0); break;
        case 'rv_0': out.rv_0 = cleanRv(v); break;
        case 'rv_1': out.rv_1 = cleanRv(v); break;
        case 'rv_2': out.rv_2 = cleanRv(v); break;
        case 'b': {
          const nb = {};
          if (isObj(v)) Object.keys(v).forEach((id) => {
            if (UNSAFE[id] || id.length > 16 || !Object.prototype.hasOwnProperty.call(DD.SITES, id)) return;
            const c = cleanBase(v[id]);
            if (c) nb[id] = c;
          });
          out.b = nb; break;
        }
        default: { const e = safeExtra(v); if (e !== undefined) out[k] = e; }
      }
    });
    const def = emptyBs();
    Object.keys(def).forEach((k) => { if (!(k in out)) out[k] = def[k]; });
    // 지층 칸끼리의 관계: 연속 ≤ 누적, 최고 연속 ≥ 연속 · ≤ 누적 (키 순서가 어떻든 채운 뒤에 맞춘다)
    out.dys = Math.min(out.dys, out.dyn);
    out.dyb = Math.min(Math.max(out.dyb, out.dys), out.dyn);
    // 게으른 판 올림: 판 3 모듈(신호등·차고)이 있으면 3, 판 2 모듈(분석실·공방·거울)이 있으면 2, 없으면 1. 공사 중·옮기는 중도 센다. 안 지은 저장은 옛 페이지에서도 그대로 쓴다
    const v2 = DD.V2_CODES || [], v3 = DD.V3_CODES || [];
    let vv = 1;
    Object.keys(out.b).forEach((id) => out.b[id].m.forEach((r) => {
      if (v3.indexOf(r[0]) >= 0) vv = 3;
      else if (vv < 2 && v2.indexOf(r[0]) >= 0) vv = 2;
    }));
    out.v = vv;
    return out;
  }

  /* ------------------------------------------------------------------ 놀이 3종 공용 순수 함수 (OUTPOST_PLAY.md 4.5절) */
  const DAY_MS = 86400000;
  const play = {
    // 저장이 지키는 날짜 상한(1e6일 ≈ 서기 4707년)을 넘는 시계는 '날짜 없음'(-1) — 넘는 날을 저장하면 다시 읽을 때 깎여서 그날 보상을 또 받을 수 있다
    dayOf: function (ms) { if (!(typeof ms === 'number' && isFinite(ms) && ms >= 0)) return -1; const d = Math.floor(ms / DAY_MS); return d > 1000000 ? -1 : d; },
    clampDay: function (stored, dn) { return stored > dn + 1 ? dn + 1 : stored; },
    untilMs: function (now) {
      if (typeof now !== 'number' || !isFinite(now) || now < 0) return DAY_MS;
      return DAY_MS - (now % DAY_MS);
    },
    hoursLeft: function (now) { return Math.max(1, Math.min(24, Math.ceil(play.untilMs(now) / 3.6e6))); },
    kitFree: function (bs, day) { return ((bs.kit | 0) < 6) && ((bs.pk_d | 0) !== day); },
    kitTake: function (bs, day) { const o = Object.assign({}, bs); o.kit = Math.min(6, (bs.kit | 0) + 1); o.pk_d = day; return o; },
    mul: function (seed) { return mulberry(seed); },
    fnv: function (str) { return fnv1a32(str); }
  };

  /* ------------------------------------------------------------------ 지층 두드리기 */
  function shapeOf(frame, flip, kind) {
    const S = D().SURVEY;
    const f = S.frames[frame];
    const maxx = Math.max.apply(null, f.map((c) => c[0]));
    let cells = f.map((c) => [flip ? maxx - c[0] : c[0], c[1]]);
    const bbox = (cs) => {
      const xs = cs.map((c) => c[0]), ys = cs.map((c) => c[1]);
      return { x0: Math.min.apply(null, xs), y0: Math.min.apply(null, ys), w: Math.max.apply(null, xs) - Math.min.apply(null, xs) + 1, h: Math.max.apply(null, ys) - Math.min.apply(null, ys) + 1 };
    };
    const rg = S.region, rw = rg.x1 - rg.x0 + 1, rh = rg.y1 - rg.y0 + 1;
    if (kind === 'ice') {
      const first = cells[0];
      for (let i = 0; i < S.extraOrder.length; i++) {
        const o = S.extraOrder[i], c = [first[0] + o[0], first[1] + o[1]];
        if (cells.some((q) => q[0] === c[0] && q[1] === c[1])) continue;
        const t = cells.concat([c]), bb = bbox(t);
        if (bb.w > rw || bb.h > rh) continue;
        cells = t; break;
      }
    }
    const bb = bbox(cells);
    cells = cells.map((c) => [c[0] - bb.x0, c[1] - bb.y0]);
    return { cells: cells, w: bb.w, h: bb.h };
  }
  function surveyMake(seed, opts) {
    const S = D().SURVEY, r = mulberry(seed >>> 0), rg = S.region;
    const frame = Math.floor(r() * S.frames.length) % S.frames.length;
    const flip = r() < 0.5 ? 1 : 0;
    const sh = shapeOf(frame, flip, opts && opts.kind);
    const nx = (rg.x1 - rg.x0 + 1) - sh.w + 1, ny = (rg.y1 - rg.y0 + 1) - sh.h + 1;
    const ox = rg.x0 + Math.floor(r() * nx) % nx, oy = rg.y0 + Math.floor(r() * ny) % ny;
    return { w: S.w, h: S.h, cells: sh.cells.map((c) => [c[0] + ox, c[1] + oy]), frame: frame, flip: flip };
  }
  function surveyHyp(kind) {
    const S = D().SURVEY, rg = S.region, out = [];
    for (let fr = 0; fr < S.frames.length; fr++) for (let fl = 0; fl < 2; fl++) {
      const sh = shapeOf(fr, fl, kind);
      const nx = (rg.x1 - rg.x0 + 1) - sh.w + 1, ny = (rg.y1 - rg.y0 + 1) - sh.h + 1;
      for (let a = 0; a < nx; a++) for (let b = 0; b < ny; b++) {
        out.push({ cells: sh.cells.map((c) => [c[0] + rg.x0 + a, c[1] + rg.y0 + b]), p: 1 / (S.frames.length * 2 * nx * ny) });
      }
    }
    return out;
  }
  function surveyPing(sv, x, y) {
    let best = Infinity;
    for (let i = 0; i < sv.cells.length; i++) {
      const c = sv.cells[i], d = Math.abs(c[0] - x) + Math.abs(c[1] - y);
      if (d < best) best = d;
    }
    if (best === 0) return { hit: true, d: 0, bucket: 0, dots: 0 };
    const b = best === 1 ? 1 : best <= 3 ? 2 : 3;
    return { hit: false, d: best, bucket: b, dots: b };
  }
  function surveyLimits(o) {
    o = o || {};
    const S = D().SURVEY;
    if (o.first) return { miss: S.missFirst, taps: S.tapsFirst };
    return { miss: S.miss + (o.kind === 'obs' ? S.missObs : 0) + (o.tech ? S.missTech : 0) + (o.retry ? S.missRetry : 0), taps: S.taps + (o.retry ? S.tapsRetry : 0) };
  }
  function surveyGrade(h) {
    const at = D().SURVEY.gradeAt;
    h = h | 0;
    return h >= at[3] ? 3 : h >= at[2] ? 2 : h >= at[1] ? 1 : 0;
  }
  const surveySeed = (id, n) => fnv1a32(id + '|sv|' + n);
  function surveyPre(bs, base, env) {
    const first = !((bs.tut | 0) & 32);
    if (!(first || (env.kind === 'ice' && (base.n | 0) === 0))) return null;
    const sv = surveyMake(surveySeed(env.id, base.n | 0), { kind: env.kind });
    const i = fnv1a32(env.id + '|sv|' + (base.n | 0) + '|pre') % sv.cells.length;
    return [sv.cells[i][0], sv.cells[i][1]];
  }
  function surveyCost(base) { return { aly: (base.n | 0) >= D().SURVEY.freeTries ? D().SURVEY.retryAly : 0 }; }
  function surveyBegin(cx) {
    const S = D().SURVEY, base = cx.base, env = cx.env, bs = cx.bs;
    const c = surveyCost(base);
    if ((+(cx.res || {}).aly || 0) < c.aly) return { ok: false, why: 'aly' };
    const first = !((bs.tut | 0) & 32);
    const seed = surveySeed(env.id, base.n | 0);
    const limits = surveyLimits({ first: first, kind: env.kind, tech: !!cx.tech, retry: (base.sv | 0) === 2 });
    const pre = surveyPre(bs, base, env);
    const nb = cloneBase(base);
    nb.n = (base.n | 0) + 1;
    if (nb.sv === 2) nb.sv = 3;
    return { ok: true, base: nb, bs: cloneBs(bs), d: { aly: 0 - c.aly, dat: 0 }, seed: seed, limits: limits, cost: c, pre: pre, first: first };
  }
  function surveyFinish(cx, r) {
    const base = cloneBase(cx.base);
    // 계약은 {g, auto}, 실제 호출은 {hits, auto}: g 가 정수면 그것을, 아니면 맞힌 수(hits)로 매긴다
    let g = r && r.auto ? 1 : (r && Number.isInteger(r.g)) ? clamp(r.g, 0, 3) : surveyGrade(r && r.hits);
    const improved = g > (base.vg | 0) || (base.vg === -1 && g >= 0);
    if (improved) base.vg = g;
    if (!(r && r.auto)) {
      if (g === 0) { if ((base.sv | 0) < 2) base.sv = (base.sv | 0) + 1; }
      else if ((base.sv | 0) === 1) base.sv = 0;
    }
    return { ok: true, base: base, bs: cloneBs(cx.bs), improved: improved, g: g };
  }

  /* ------------------------------------------------------------------ 햇빛 맞추기 */
  const solarSeed = (id, su) => fnv1a32(id + '|sun|' + su);
  function solarSun(seed, tSec, o) {
    const S = D().SOLAR, r = mulberry(seed >>> 0);
    const c0 = (r() * 2 - 1) * S.c0, p0 = r(), p1 = r();
    const first = !!(o && o.first);
    const amp = first ? S.ampFirst : S.ampNorm, per = first ? S.perFirst : S.perNorm;
    return c0 + amp * Math.sin(2 * Math.PI * (tSec / per + p0)) + S.amp2 * Math.sin(2 * Math.PI * (tSec / S.per2 + p1));
  }
  function solarAlign(sun, user) { return clamp(1 - Math.abs(sun - user) / D().SOLAR.tol, 0, 1); }
  function solarScore(track, clean, o) {
    const S = D().SOLAR;
    let m = 0;
    if (track && track.length) { for (let i = 0; i < track.length; i++) m += clamp(+track[i] || 0, 0, 1); m /= track.length; }
    const sc = m * (S.cleanMin + S.cleanWeight * clamp(+clean || 0, 0, 1));
    return o && o.first ? Math.max(sc, S.firstMin) : sc;
  }
  function solarTune(score, kind) {
    const S = D().SOLAR;
    score = fin(+score) ? clamp(+score, 0, 1) : 0;
    const row = S.hours.find((h) => score >= h[0] - 1e-12) || S.hours[S.hours.length - 1];
    let hours = row[1];
    if (kind === 'obs') { const o = S.obsHours.find((h) => score >= h[0] - 1e-12); if (o) hours = o[1]; }
    return { q: 2, hours: hours, mul: D().ECON.tuneHand };
  }
  function solarAuto() { return { q: 1, hours: D().SOLAR.autoHours, mul: D().ECON.tuneAuto }; }
  function solarApply(cx, tune) {
    const base = cloneBase(cx.base), now = cx.now;
    const active = (+base.tun || 0) > now;
    const end = now + tune.hours * H;
    base.tq = active ? Math.max(base.tq | 0, tune.q) : tune.q;
    base.tun = Math.max(active ? base.tun : 0, end);
    return { ok: true, base: base };
  }

  /* ------------------------------------------------------------------ 온실 */
  function farmUnlocked(bs) {
    const C = D().CROPS, hv = bs.hv | 0, out = [];
    Object.keys(C).forEach((k) => { if (hv >= C[k].hv) out.push(+k); });
    return out;
  }
  function farmPlant(cx, x, y, tray, crop) {
    const i = findIdx(cx.base, x, y), DD = D();
    if (i < 0 || cx.base.m[i][0] !== 'gh' || !(+cx.base.m[i][3] <= cx.now)) return { ok: false, why: 'none' };
    if (tray !== 0 && tray !== 1) return { ok: false, why: 'tray' };
    if (farmUnlocked(cx.bs).indexOf(crop) < 0) return { ok: false, why: 'crop' };
    const base = cloneBase(cx.base), arr = base.m[i];
    while (arr.length < 11) arr.push(0);
    const ci = 5 + tray * 3;
    if (arr[ci] > 0) return { ok: false, why: 'tray' };
    const bs = cloneBs(cx.bs);
    const first = !((bs.fk | 0) & 4);
    arr[ci] = crop; arr[ci + 1] = 0; arr[ci + 2] = first ? DD.BUILD.firstCropMin : DD.CROPS[crop].min;
    if (first) bs.fk = (bs.fk | 0) | 4;
    return { ok: true, base: base, bs: bs };
  }
  function farmRipe(base, env, now) {
    const out = [];
    mods(base, now).forEach((m) => {
      if (m.id !== 'gh' || !m.built || !m.trays) return;
      m.trays.forEach((tr, ti) => {
        if (tr && tr.grown >= tr.need - 1e-6) out.push({ x: m.x, y: m.y, tray: ti, crop: tr.crop, food: D().CROPS[tr.crop].food });
      });
    });
    return out;
  }
  function farmHarvest(cx, picks) {
    const DD = D();
    if (!Array.isArray(picks) || !picks.length) return { ok: false, why: 'none' };
    const base = cloneBase(cx.base), bs = cloneBs(cx.bs);
    const S = steady(base, cx.env, cx.now);
    let room = S.food.cap - Math.min(S.food.cap, +base.f || 0);
    let food = 0, dat = 0;
    const got = [], blocked = [], seen = new Set();
    picks.forEach((p) => {
      if (!p) return;
      const i = findIdx(base, p.x, p.y);
      const key = p.x + ',' + p.y + '#' + p.tray;
      if (i < 0 || base.m[i][0] !== 'gh' || seen.has(key) || (p.tray !== 0 && p.tray !== 1)) return;
      seen.add(key);
      const arr = base.m[i];
      if (!(+arr[3] <= cx.now) || arr.length < 11) return;
      const ci = 5 + p.tray * 3, crop = arr[ci];
      if (!(crop > 0) || arr[ci + 1] < arr[ci + 2] - 1e-6) return;
      const f = DD.CROPS[crop].food;
      if (f > room + 1e-9) { blocked.push({ x: p.x, y: p.y, tray: p.tray }); return; }
      room -= f; food += f;
      got.push({ x: p.x, y: p.y, tray: p.tray, crop: crop, food: f });
      bs.hv = (bs.hv | 0) + 1;
      const bit = 1 << (crop - 1);
      if (!((bs.hvk | 0) & bit)) { bs.hvk = (bs.hvk | 0) | bit; dat += 1; }
      if (bs.ar === 0) { arr[ci] = 0; arr[ci + 1] = 0; arr[ci + 2] = 0; }
      else { arr[ci + 1] = 0; arr[ci + 2] = DD.CROPS[crop].min; }
    });
    if (!got.length) return { ok: false, why: blocked.length ? 'cap' : 'none' };
    base.f = (+base.f || 0) + food;
    return { ok: true, base: base, bs: bs, food: food, dat: dat, got: got, blocked: blocked };
  }

  /* ------------------------------------------------------------------ 대상 */
  function eligible(dest) {
    const DD = D();
    if (!dest || (dest.kind !== 'orbit' && dest.kind !== 'colony')) return { ok: false };
    const s = Object.prototype.hasOwnProperty.call(DD.SITES, dest.id) ? DD.SITES[dest.id] : null;
    if (!s) return { ok: false };
    return { ok: true, site: s, pal: s.pal, phi: s.phi, sec: dest.sec || s.sec, remote: s.remote };
  }
  function site(id) {
    const s = Object.prototype.hasOwnProperty.call(D().SITES, id) ? D().SITES[id] : null;
    return s ? { id: s.id, name: s.name, body: s.body, pal: s.pal, phi: s.phi, remote: s.remote, sec: s.sec } : null;
  }

  /* ------------------------------------------------------------------ 공개 */
  const SZFO = {
    mod: function (m, now) { return parseMod(m, now); },
    modAt: modAt, ringOf: ringOf, openCells: openCells, rocks: rocks, cellState: cellState, connected: connected,
    fnv1a32: fnv1a32, eligible: eligible, site: site,
    cost: cost, canPlace: canPlace, place: place, tubePath: tubePath, move: move, remove: remove, assist: assist, hurry: hurry,
    steady: steady, advance: advance, bars: bars, deltaIf: deltaIf, preview: preview, collectAll: collectAll, badge: badge,
    kits: kits, gift: gift, tutNext: tutNext, tutPending: tutPending, isLocked: isLocked, advanceAll: advanceAll, emptyBs: emptyBs, newBase: newBase, sanitize: sanitize, play: play,
    survey: {
      seedOf: surveySeed, make: surveyMake, pre: surveyPre, ping: surveyPing, limits: surveyLimits, grade: surveyGrade,
      cost: surveyCost, finish: surveyFinish, begin: surveyBegin, hypotheses: surveyHyp
    },
    solar: { seedOf: solarSeed, sun: solarSun, align: solarAlign, score: solarScore, tune: solarTune, auto: solarAuto, apply: solarApply },
    farm: { unlocked: farmUnlocked, plant: farmPlant, ripe: farmRipe, harvest: farmHarvest },
    research: {
      ids: function () { return RT().ORDER.slice(); }, max: researchMax, lv: researchLv, set: researchSet, clean: researchClean,
      cost: researchCost, eff: researchEff, labState: labState, canBuy: researchCanBuy, buy: researchBuy
    },
    fab: { state: fabState, take: fabTake },
    yard: yard,
    bump: { tune: bumpTune, auto: bumpAuto, apply: bumpApply, state: bumpState, dat: bumpDat }
  };
  const getters = {
    V: () => D().V, GRID: () => D().GRID, HUB: () => D().HUB, RING: () => D().RING, ROCKS_BY_LV: () => D().ROCKS_BY_LV,
    CODE: () => D().CODE, ID: () => IDmap(), SITES: () => D().SITES
  };
  Object.keys(getters).forEach((k) => { Object.defineProperty(SZFO, k, { get: getters[k], enumerable: true }); });
  root.SZFO = SZFO;
  if (typeof module !== 'undefined' && module.exports) module.exports = SZFO;
})();
