// outpost-sim.mjs - 개척지(Outpost) 균형 시뮬레이터 (헤드리스). war-sim.mjs 와 같은 방식.
//   node scripts/frontier/outpost-sim.mjs [--n 10000] [--only survey|steady|persona|first5|fuzz|all] [--md]
// 원천 규칙은 src/36-outpostrules.js(SZFO), 숫자는 src/22-outpostdata.js. 여기서는 SZFO 공개 API 만 쓴다.
// 이 파일은 import 해도 된다(지층 전략 함수를 시험이 쓴다). 직접 실행했을 때만 보고서를 찍는다.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
export function loadOutpost() {
  if (globalThis.SZFO && globalThis.SZF && globalThis.SZF.outpostData) return globalThis.SZFO;
  if (!globalThis.SZF) globalThis.SZF = {};
  for (const f of ['22-outpostdata.js', '36-outpostrules.js']) {
    const p = path.join(here, 'src', f);
    vm.runInThisContext(readFileSync(p, 'utf8'), { filename: p });
  }
  return globalThis.SZFO;
}
const Z = loadOutpost();
const DATA = globalThis.SZF.outpostData;
const H = 3600000;

/* ================================================================ 지층 두드리기 전략 */
function lcg(seed) { let a = seed >>> 0; return () => { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; return a / 4294967296; }; }
const NC = 48;                       // 6 x 8
const idx = (x, y) => y * 6 + x;
const man = (a, b) => Math.abs(a % 6 - b % 6) + Math.abs(Math.floor(a / 6) - Math.floor(b / 6));

const hypCache = {};
function hyps(kind) {
  const key = kind === 'ice' ? 'ice' : 'std';
  if (hypCache[key]) return hypCache[key];
  const list = Z.survey.hypotheses(kind === 'ice' ? 'ice' : 'x');
  const H_ = list.map((h) => {
    const cells = new Uint8Array(NC), bucket = new Uint8Array(NC);
    h.cells.forEach((c) => { cells[idx(c[0], c[1])] = 1; });
    for (let i = 0; i < NC; i++) {
      if (cells[i]) { bucket[i] = 0; continue; }
      let best = 99;
      h.cells.forEach((c) => { const d = man(i, idx(c[0], c[1])); if (d < best) best = d; });
      bucket[i] = best === 1 ? 1 : best <= 3 ? 2 : 3;
    }
    return { cells, bucket, p: h.p };
  });
  return (hypCache[key] = H_);
}

// 한 판을 끝까지 둔다. strat(ctx) -> 다음에 두드릴 칸 index. 반환 {hits, taps, miss, g}
export function playSurvey(seed, kind, limits, strat, opts) {
  const sv = Z.survey.make(seed, { kind });
  const truth = new Uint8Array(NC);
  sv.cells.forEach((c) => { truth[idx(c[0], c[1])] = 1; });
  const tapped = new Uint8Array(NC), obs = [];            // obs: [cell, bucket]
  let hits = 0, miss = 0, taps = 0;
  if (opts && opts.pre) { const i = idx(opts.pre[0], opts.pre[1]); tapped[i] = 1; hits++; obs.push([i, 0]); }
  const rng = lcg(seed ^ 0x9e3779b9);
  while (miss < limits.miss && taps < limits.taps && hits < sv.cells.length) {
    const i = strat({ tapped, obs, kind, rng, sv });
    if (i < 0) break;
    tapped[i] = 1; taps++;
    const r = Z.survey.ping(sv, i % 6, Math.floor(i / 6));
    if (r.hit) hits++; else miss++;
    obs.push([i, r.hit ? 0 : r.bucket]);
  }
  return { hits, taps, miss, g: Z.survey.grade(hits) };
}
export const stratRandom = (c) => {
  const free = []; for (let i = 0; i < NC; i++) if (!c.tapped[i]) free.push(i);
  return free.length ? free[Math.floor(c.rng() * free.length)] : -1;
};
// 최적: 지금까지의 단서와 맞는 모든 가설(틀 x 뒤집기 x 위치)에서 칸이 얼음일 확률이 가장 큰 곳
export const stratOptimal = (c) => {
  const hs = hyps(c.kind), prob = new Float64Array(NC);
  for (const h of hs) {
    let ok = true;
    for (const [i, b] of c.obs) { if (b === 0 ? !h.cells[i] : (h.cells[i] || h.bucket[i] !== b)) { ok = false; break; } }
    if (!ok) continue;
    for (let i = 0; i < NC; i++) if (h.cells[i]) prob[i] += h.p;
  }
  let best = -1, bp = -1;
  for (let i = 0; i < NC; i++) if (!c.tapped[i] && prob[i] > bp + 1e-12) { bp = prob[i]; best = i; }
  return best;
};
// 사람 휴리스틱: 가설을 모르고 단서만 쓴다. 점 1개 = 바로 옆, 점 2개 = 2~3칸, 점 3개 = 4칸 이상.
// 후보 칸 = 모든 오답 두드림에서 '그 단서가 허용하는 거리 구간' 안에 있는 칸. 가까울수록 가산.
export const stratHuman = (c) => {
  const lo = [0, 1, 2, 4], hi = [0, 1, 3, 99];
  const sc = new Float64Array(NC).fill(-1);
  let any = false;
  for (let i = 0; i < NC; i++) {
    if (c.tapped[i]) continue;
    const x = i % 6, y = Math.floor(i / 6);
    if (!c.edge && (x < 1 || x > 4 || y < 1 || y > 6)) { sc[i] = -0.5; continue; }       // c.edge: 가장자리 지식 없는 사람은 모든 칸을 같게 본다
    let s = 1, ok = true;
    for (const [j, b] of c.obs) {
      if (b === 0) { s += Math.max(0, 3 - man(i, j)) * 0.7; continue; }      // 맞힌 칸 가까이
      const d = man(i, j);
      if (d < lo[b]) { ok = false; break; }
      if (d <= hi[b]) s += (b === 1 ? 2 : b === 2 ? 1 : 0.2); else s -= b === 1 ? 1 : 0.2;
    }
    if (!ok) continue;
    // 중앙 쪽 칸이 평균적으로 맥을 많이 덮는다
    s += 0.3 - 0.05 * (Math.abs(x - 2.5) + Math.abs(y - 3.5));
    sc[i] = s + c.rng() * 0.05; any = true;
  }
  let best = -1, bs = -1e9;
  for (let i = 0; i < NC; i++) if (!c.tapped[i] && sc[i] > bs) { bs = sc[i]; best = i; }
  return best;
};
// 가장자리 규칙을 모르는 사람(첫 판들)
export const stratHumanNaive = (c) => stratHuman(Object.assign({}, c, { edge: true }));
export function surveyStats(strat, n, kind, limits, seed0) {
  const dist = [0, 0, 0, 0];
  for (let s = 0; s < n; s++) dist[playSurvey(Z.fnv1a32('sim|' + (seed0 || 0) + '|' + s), kind, limits, strat).g]++;
  return dist.map((v) => v / n);
}

/* ================================================================ 건설 봇 */
const KIND_RATE = { ice: ['prp', 8], foundry: ['aly', 6], obs: ['dat', 3] };
const FAR = 1e15;
function mkEnv(o) { return Object.assign({ id: 'm01', lv: 1, kind: 'ice', sec: 1, pal: 'moon', phi: 1, remote: true, created: 1000, claim: 1000, capH: 8, now: 1000 }, o); }
function countCode(base, code) { return base.m.filter((m) => m[0] === code).length; }

function candidates(base, env, id) {
  const conn = Z.connected(base, env, FAR);
  const tall = (x, y) => { const m = Z.modAt(base, x, y); return !!m && (m[0] === 'ha' || m[0] === 'tk'); };
  const out = [];
  for (const c of Z.openCells(env.lv)) {
    if (Z.cellState(base, env, c.x, c.y) !== 'free') continue;
    const adj = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => conn.has((c.x + dx) + ',' + (c.y + dy)));
    if (!adj) continue;
    let s = -c.d * 0.01;
    const ew = (tall(c.x - 1, c.y) ? 1 : 0) + (tall(c.x + 1, c.y) ? 1 : 0);
    if (id === 'sol') s -= ew * 2;
    if (id === 'hab' || id === 'tank') { const pw = [[-1, 0], [1, 0]].some(([dx]) => { const m = Z.modAt(base, c.x + dx, c.y); return m && m[0] === 'so'; }); if (pw) s -= 2; }
    if (id === 'gh') { const nh = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => { const m = Z.modAt(base, c.x + dx, c.y + dy); return m && m[0] === 'ha'; }).length; s += nh * 1.5; }
    // 거울: 패널이 많이 닿는 칸(옆에 패널 3장 이상이면 가장 좋다). 거울끼리 붙지 않게 한다
    if (id === 'mir') {
      const np = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => { const m = Z.modAt(base, c.x + dx, c.y + dy); return m && m[0] === 'so'; }).length;
      const nm = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => { const m = Z.modAt(base, c.x + dx, c.y + dy); return m && m[0] === 'mi'; }).length;
      s += np * 3 - nm * 4;
    }
    out.push({ x: c.x, y: c.y, s });
  }
  out.sort((a, b) => b.s - a.s || a.y - b.y || a.x - b.x);
  return out;
}

// 다음에 지을 모듈. opts.food 가 true 면 온실도 짓는다
export function nextModule(base, env, bs, res, opts) {
  const o = Object.assign({ food: true, wantKinds: [env.kind] }, opts || {});
  const S = Z.steady(base, env, FAR);
  const n = (c) => countCode(base, c);
  const phi = env.phi;
  const nSol = n('so'), nHab = n('ha'), nDr = n('dr');
  const maxDr = DATA.OUT.drillMax[Math.max(0, base.vg)];
  const crewNeed = (base.m.filter((m) => ['dr', 'el', 'sm', 'gh', 'lb', 'fb'].includes(m[0]))).length;
  const supply = 1 + 2 * nHab;
  // 1) 첫 전력
  if (nSol === 0) return 'sol';                         // 거주·축전기가 패널 1개 완공을 요구한다(먼 곳에선 장식)
  if (phi < 0.5 && n('rt') === 0) return 'rtg';
  if (nHab === 0) return 'hab';
  if (o.food && n('gh') === 0 && nHab >= 1) return 'gh';
  if (base.vg < 0) return null;                         // 지층 분석 먼저
  if (nDr === 0) return 'drill';
  // 1b) 세 번째 조각(opts.ext = {lab, fab, mir} 개수): 안내를 끝낸 저장(tut 2047)에서만 열린다. 공방은 제련로 뒤, 거울은 패널 3장 뒤
  if (o.ext) {
    if (o.ext.lab && n('lb') < o.ext.lab && nHab >= 1) return 'lab';
    if (o.ext.fab && n('fb') < 1 && n('sm') >= 1) return 'fab';
    if (o.ext.mir && n('mi') < o.ext.mir && nSol >= 3 && phi >= DATA.ECON.mirPhiMin) return 'mir';
  }
  // 2) 전력이 모자라면 전력
  if (S.eta < 0.99) {
    if (phi >= 0.3 && n('ba') < 2 && nSol >= 3) return 'bat';
    if (phi >= 0.3 && nSol < 12) return 'sol';
    if (phi < 0.5 && n('rt') < 3) return 'rtg';
    if (phi >= 0.05 && nSol < 12) return 'sol';
    return null;
  }
  // 3) 일꾼이 모자라면 거주
  if (crewNeed >= supply && nHab < 6) return 'hab';
  // 4) 물
  if (S.water.net < 0 && nDr < maxDr) return 'drill';
  if (S.water.stock >= S.water.cap - 1e-9 && S.water.net > 0 && n('tk') < 1 && false) return 'tank';
  // 5) 생산
  const want = o.wantKinds[(n('el') + n('sm')) % o.wantKinds.length];
  const kindOrder = want === 'ice' ? ['elec', 'smelt'] : want === 'foundry' ? ['smelt', 'elec'] : ['smelt', 'elec'];
  for (const id of kindOrder) {
    if (id === 'elec' && S.water.sup < DATA.OUT.elecWater * (n('el') + 1) - 1e-9 && nDr >= maxDr) continue;     // 물이 안 되면 분해기는 쉰다(트레이 물은 무시)
    if (n(DATA.CODE[id]) < DATA.MODS[id].max) return id;
  }
  return null;
}

// 즉시 완공 모드로 칸이 찰 때까지 짓는다(정상 상태 측정용). 반환 {base, bs, spent:{aly,dat}, kits}
export function buildOut(env, opts) {
  opts = opts || {};
  let bs = Z.emptyBs(); bs.kit = 6; bs.nb = 99; bs.fk = 31;
  if (opts.ext) bs.tut = 2047;
  let base = Z.newBase(env.id, 1000);
  base.vg = opts.vg === undefined ? 2 : opts.vg;
  let res = { aly: 1e9, dat: 1e9 }, spent = { aly: 0, dat: 0 }, kitsUsed = 0;
  const limitMods = Math.min(34, Z.openCells(env.lv).length - 2 - Z.rocks(env.id, env.created, env.lv).length);
  for (let guard = 0; guard < 80; guard++) {
    const id = nextModule(base, env, bs, res, opts);
    if (!id) break;
    const cs = candidates(base, env, id);
    let placed = false;
    for (const c of cs) {
      if (id === 'tube') break;
      const r = Z.place({ base, bs, env, res, now: 1000 }, id, c.x, c.y);
      if (!r.ok) { if (r.why === 'slots') { /* 즉시 완공 모드: 슬롯은 비운다 */ base.m.forEach((m) => { m[3] = 0; }); const r2 = Z.place({ base, bs, env, res, now: 1000 }, id, c.x, c.y); if (!r2.ok) continue; apply(r2); placed = true; break; } continue; }
      apply(r); placed = true; break;
    }
    function apply(r) {
      base = r.base; bs = r.bs; spent.aly -= r.d.aly; spent.dat -= r.d.dat; if (r.cost.kit) kitsUsed++;
      bs.kit = 6; bs.nb = 99; bs.fk = 31;
      if (opts.ext) bs.tut = 2047;
      base.m.forEach((m) => { m[3] = 0; });
      base.f = 60; base.w = 40;
    }
    if (!placed && id !== 'tube') {
      // 이어 붙일 자리가 없으면 연결관을 깔아 자리를 만든다(사람도 이렇게 한다)
      const free = Z.openCells(env.lv).filter((c) => Z.cellState(base, env, c.x, c.y) === 'free');
      const conn = Z.connected(base, env, FAR);
      const q = [], prev = new Map();
      conn.forEach((k) => { q.push(k); prev.set(k, null); });
      let goal = null;
      for (let h = 0; h < q.length && !goal; h++) {
        const [cx, cy] = q[h].split(',').map(Number);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = cx + dx, ny = cy + dy, k = nx + ',' + ny;
          if (prev.has(k) || Z.cellState(base, env, nx, ny) !== 'free') continue;
          prev.set(k, q[h]); q.push(k);
          if (free.length > 1 && q.length > 1) { /* 목표: 둘레에 빈 칸이 둘 이상인 칸 */ }
        }
      }
      // 가장 가까운 빈 칸(연결에서 2칸 이상 떨어진 것) 앞까지 관을 깐다
      let best = null;
      q.forEach((k) => { if (!conn.has(k)) { const d = (() => { let n = 0, c = k; while (c && !conn.has(c)) { c = prev.get(c); n++; } return n; })(); if (d >= 2 && (!best || d < best.d)) best = { k, d }; } });
      if (best) {
        const path = []; let c = prev.get(best.k);
        while (c && !conn.has(c)) { path.push(c.split(',').map(Number)); c = prev.get(c); }
        const tp = Z.tubePath({ base, bs, env, res, now: 1000 }, path.concat([]).reverse().length ? [...path].reverse() : path);
        if (tp.ok && tp.n > 0) { base = tp.base; spent.aly -= tp.d.aly; continue; }
      }
    }
    if (!placed) break;
    if (base.m.length >= limitMods) break;
  }
  return { base, bs, spent, kitsUsed };
}

function steadyReport(lv, kind, phi, opts) {
  const env = mkEnv({ lv, kind, phi, sec: opts && opts.sec || 1 });
  const b = buildOut(env, opts);
  const base = b.base;
  base.tun = 1e18; base.tq = 2;                    // 손으로 조율한 상태(손 1.25)
  const S = Z.steady(base, env, 5000);
  const S0 = (() => { const c = JSON.parse(JSON.stringify(base)); c.tun = 0; c.tq = 0; return Z.steady(c, env, 5000); })();
  const coreRes = KIND_RATE[kind][0], coreRate = KIND_RATE[kind][1] * lv;
  const capR = DATA.CAP_PER_LV[coreRes] * lv;
  const mine = { prp: S.rate.prp, aly: S.rate.aly, dat: S.rate.dat };
  return {
    lv, kind, phi, mods: base.m.length, free: Z.openCells(lv).length - 2 - Z.rocks(env.id, env.created, lv).length, spent: b.spent.aly,
    prp: S.rateCapped.prp, aly: S.rateCapped.aly, rawPrp: mine.prp, rawAly: mine.aly, ownRes: S.rateCapped[coreRes],
    coreRes, coreRate, ratio: S.rateCapped[coreRes] / coreRate, capped: mine[coreRes] > capR + 1e-9,
    eta: S.eta, etaNoTune: S0.eta, bal: S.bal, crew: S.crew,
    dat: S.rateCapped.dat, rawDat: S.rate.dat, labs: S.lab, fabRate: S.fabRate, boost: Object.keys(S.boost).filter((k) => S.boost[k] > 1).length,
    nLb: countCode(base, 'lb'), nFb: countCode(base, 'fb'), nMi: countCode(base, 'mi'), nSo: countCode(base, 'so')
  };
}

/* ================================================================ 사람(페르소나) 시뮬 */
// 방문 시각(시간 단위), 방문마다 하는 일: 수령 -> (돈이 되면) 다음 모듈 짓기 -> 작물 심기/수확 -> 가끔 조율/지층
function runPersona(P) {
  const env0 = mkEnv({ lv: P.lv0, kind: P.kind, phi: P.phi, sec: P.sec || 1 });
  let env = env0;
  const g0 = Z.gift(Z.emptyBs()); let bs = g0.bs;
  let base = Z.newBase(env.id, env.created);
  let res = { aly: 30 + g0.aly, dat: P.dat0 === undefined ? 4 : P.dat0, prp: 0 };      // 첫 미션 보상 ~ aly 30
  let now = env.created;
  const log = { spent: 0, earnedOp: 0, earnedCore: 0, built: 0, firstPrpH: null, kitDemand: 0, kitGot: 2, visits: 0, surveys: 0, harvests: 0, hand: 0 };
  let claim = env.claim, lastTune = -1e9;
  const coreOf = (hours) => KIND_RATE[P.kind][1] * env.lv * Math.min(hours, 8);
  const sched = P.visits.slice();
  const missionAly = P.missionAly || 0;
  for (const vh of sched) {
    now = env0.created + vh * H;
    env = Object.assign({}, env, { now, claim, lv: lvAt(P, vh) });
    // 수령: 개척지 + 코어
    const col = Z.collectAll(bs, { [env.id]: env }, now);
    bs = col.bs; base = bs.b[env.id] || base;   // (처음 방문: bs.b 가 비어 있으면 아래에서 새 땅)
    const coreHours = (now - claim) / H;
    const core = coreOf(coreHours);
    const got = { prp: col.add.prp, aly: col.add.aly, dat: col.add.dat };
    log.earnedOp += got.aly; res.aly += got.aly; res.prp += got.prp; res.dat += got.dat;
    if (KIND_RATE[P.kind][0] === 'aly') { log.earnedCore += core; res.aly += core; } else if (KIND_RATE[P.kind][0] === 'dat') res.dat += core; else res.prp += core;
    claim = now;
    res.aly += missionAly; log.visits++;
    // 접속해 있는 동안(세션): 라운드마다 시간이 흐르고 짓는다. 모든 쓰기는 advance 를 먼저 한다.
    const rounds = P.rounds || 8, gap = (P.gapSec || 25) * 1000;
    for (let rd = 0; rd < rounds; rd++) {
      const tNow = now + rd * gap;
      const e2 = Object.assign({}, env, { now: tNow });
      const ad = Z.advance({ base, bs, env: e2, res, now: tNow }); base = ad.base; bs = ad.bs;
      if (log.firstPrpH === null && ((bs.fk | 0) & 8)) log.firstPrpH = +(((tNow - env0.created) / H)).toFixed(2);
      if (base.vg < 0 || (P.hand && base.vg < 2 && log.surveys < 3)) {
        const b0 = Z.survey.begin({ base, bs, env: e2, res, now: tNow });
        if (b0.ok) { base = b0.base; bs = b0.bs; res.aly += b0.d.aly; const f = Z.survey.finish({ base, bs, env: e2, res, now: tNow }, { auto: !P.hand, hits: P.hand ? 4 : 0 }); base = f.base; bs = Object.assign({}, bs, { tut: (bs.tut | 0) | 32 }); log.surveys++; }
      }
      if (e2.phi >= 0.1 && (base.tun || 0) <= tNow + 1) {
        const T = P.hand ? Z.solar.tune(0.85, e2.kind) : Z.solar.auto(e2.kind);
        base = Z.solar.apply({ base, bs, env: e2, res, now: tNow }, T).base;
      }
      base = tendFarm(base, bs, e2, tNow, P, (b, s2) => { bs = s2; base = b; log.harvests++; });
      for (let guard = 0; guard < 6; guard++) {
        const cx = { base, bs, env: e2, res, now: tNow };
        const id = nextModule(adv(base, bs, e2, tNow), e2, bs, res, { food: P.food !== false, wantKinds: P.wantKinds || [e2.kind] });
        if (!id) break;
        let ok = false;
        for (const c of candidates(base, e2, id)) {
          const r = Z.place(cx, id, c.x, c.y);
          if (r.ok) { base = r.base; bs = r.bs; res.aly += r.d.aly; res.dat += r.d.dat; log.spent += -r.d.aly; log.built++; if (r.cost.kit) log.kitDemand++; ok = true; break; }
          if (r.why === 'aly' || r.why === 'dat' || r.why === 'slots' || r.why === 'locked' || r.why === 'max') break;
        }
        if (!ok) break;
      }
    }
    bs = withB(bs, env.id, base);
  }
  // 마지막 결산
  const last = P.visits[P.visits.length - 1];
  return { log, res, base, bs, env, last };
}
function lvAt(P, vh) { let lv = P.lv0; (P.lvUp || []).forEach(([h, l]) => { if (vh >= h) lv = l; }); return lv; }
function adv(base, bs, env, now) { return Z.advance({ base, bs, env, res: {}, now }).base; }
function withB(bs, id, base) { const o = Object.assign({}, bs); o.b = Object.assign({}, bs.b); o.b[id] = base; return o; }
function tendFarm(base, bs, env, now, P, onHarvest) {
  const rip = Z.farm.ripe(base, env, now);
  let b = base;
  if (rip.length) {
    const h = Z.farm.harvest({ base: b, bs, env, res: {}, now }, rip.map((r) => ({ x: r.x, y: r.y, tray: r.tray })));
    if (h.ok) { b = h.base; bs = h.bs; onHarvest(b, bs, h.food); }
  }
  // 빈 트레이에 가장 좋은 작물
  b.m.forEach((m, i) => {
    if (m[0] !== 'gh' || (+m[3]) > now) return;
    for (let t = 0; t < 2; t++) {
      if (m.length >= 11 && m[5 + t * 3] > 0) continue;
      const un = Z.farm.unlocked(bs), crop = P.hand ? un[un.length - 1] : 1;
      const r = Z.farm.plant({ base: b, bs, env, res: {}, now }, m[1], m[2], t, crop);
      if (r.ok) { b = r.base; bs = r.bs; }
    }
  });
  return b;
}

/* ================================================================ 5분 대본 */
export function firstFive() {
  const env = mkEnv({});
  let bs = Z.gift(Z.emptyBs()).bs;
  let base = Z.newBase('m01', 1000);
  let res = { aly: 30 + 120, dat: 0, prp: 0 };
  let now = 1000, spent = 0, datSpent = 0, t0 = now;
  const steps = [];
  const wait = (ms) => { now += ms; };
  function P(id, x, y, tag) {
    const e = Object.assign({}, env, { now });
    const r = Z.place({ base, bs, env: e, res, now }, id, x, y);
    if (!r.ok) throw new Error('script fail ' + id + ' ' + x + ',' + y + ' ' + r.why);
    base = r.base; bs = r.bs; res.aly += r.d.aly; res.dat += r.d.dat; spent -= r.d.aly; datSpent -= r.d.dat;
    steps.push({ id, x, y, secs: r.cost.secs, aly: -r.d.aly, kit: r.cost.kit, linked: r.linked });
  }
  P('sol', 2, 5); wait(5000);
  P('sol', 4, 4); wait(5000);
  const e = Object.assign({}, env, { now });
  const tp = Z.tubePath({ base, bs, env: e, res, now }, [[4, 5], [3, 5]]);
  base = tp.base; res.aly += tp.d.aly; spent -= tp.d.aly; steps.push({ id: 'tube', n: tp.n, aly: -tp.d.aly });
  P('hab', 1, 6); wait(5000);
  P('gh', 1, 5); wait(9000);
  base.vg = 0;                                    // 지층 분석 마침(g0 이상)
  P('drill', 4, 6); wait(5000);
  P('elec', 5, 6); wait(9000);
  P('sol', 3, 4); wait(21000);
  const fe = Object.assign({}, env, { now });
  const adv_ = Z.advance({ base, bs, env: Object.assign({}, fe, { claim: 1000, capH: 8 }), res, now });
  const hand = JSON.parse(JSON.stringify(adv_.base)); hand.tun = now + 12 * H; hand.tq = 2;
  const auto = JSON.parse(JSON.stringify(adv_.base)); auto.tun = now + 4 * H; auto.tq = 1;
  const sH = Z.steady(hand, fe, now), sA = Z.steady(auto, fe, now);
  return { steps, spent, datSpent, etaHand: sH.eta, etaAuto: sA.eta, balHand: sH.bal, balAuto: sA.bal, gen: sH.gen, draw: sH.draw, giftBs: bs, giftAcc: adv_.base.acc, secs: (now - t0) / 1000 };
}

/* ================================================================ 분할 불변 퍼징 */
export function fuzzOne(seed) {
  const r = lcg(seed);
  const ri = (n) => Math.floor(r() * n);
  const lv = 1 + ri(5), kinds = ['ice', 'foundry', 'obs'], phis = [1, 0.43, 0.13, 0.037, 0.0011, 0.63];
  const env = mkEnv({ lv, kind: kinds[ri(3)], phi: phis[ri(6)], sec: 1 + ri(5), capH: 8 + ri(5), claim: 1e6, created: 1000 + ri(5000) });
  const cells = Z.openCells(lv).filter((c) => Z.cellState({ m: [] }, env, c.x, c.y) === 'free');
  const codes = ['tu', 'so', 'so', 'so', 'ba', 'rt', 'ha', 'ha', 'dr', 'tk', 'el', 'sm', 'gh', 'lb', 'fb', 'mi', 'mi'];
  const m = [];
  const used = new Set();
  const nm = 4 + ri(18);
  for (let i = 0; i < nm; i++) {
    const c = cells[ri(cells.length)]; const k = c.x + ',' + c.y;
    if (used.has(k)) continue; used.add(k);
    const code = codes[ri(codes.length)];
    const done = code === 'tu' ? 0 : 1e6 + (r() < 0.6 ? 0 : ri(10 * H) - 2 * H);
    if (code === 'gh') { const tr = [0, 1].map(() => { const cr = ri(5); if (!cr) return [0, 0, 0]; const need = [0, 20, 180, 360, 600][cr]; return [cr, r() * need * 0.9, need]; }); m.push(['gh', c.x, c.y, done, 0, ...tr[0], ...tr[1]]); }
    else m.push([code, c.x, c.y, done, 0]);
  }
  const base = { t: 1e6 + ri(3 * H), n: 0, su: 0, vg: ri(4) - 1, w: r() * 60, f: r() * 40, tun: r() < 0.5 ? 1e6 + ri(14 * H) : 0, tq: ri(3), sv: 0, acc: { prp: 0, aly: 0, dat: 0 }, m };
  const bs = Object.assign(Z.emptyBs(), { fk: ri(2) ? 31 : ri(32), hv: ri(12) });
  env.ot = Z.research.clean(ri(1024));            // 연구 단계(계정 것 — env 로 들어온다)
  if (ri(2)) base.kq = r() * DATA.OUT.fabShelf;   // 공방 선반(공방이 없어도 있을 수 있다 — 안 바뀌어야 한다)
  // 네 번째 조각(OUTPOST_YARD.md 9.1): 풍작 키와 새 모듈 코드. 위의 뽑기 순서는 그대로 두려고 kq 줄 뒤에만 덧붙이고,
  // 새 모듈 코드는 자기 씨앗의 별도 뽑기로 넣는다(codes 배열을 늘리면 모든 씨앗의 뒤 뽑기가 밀린다)
  if (ri(2)) { base.bmt = Math.max(0, base.t + ri(16 * H) - 2 * H); base.bmq = ri(3); }   // 살아 있거나 이미 끝난 풍작
  const r4 = lcg((seed * 2654435761 + 40503) >>> 0), ri4 = (n) => Math.floor(r4() * n);
  ['be', 'ga'].forEach((code) => {
    if (ri4(2)) return;
    const c = cells[ri4(cells.length)]; const k = c.x + ',' + c.y;
    if (used.has(k)) return; used.add(k);
    m.push([code, c.x, c.y, 1e6 + (ri4(10) < 6 ? 0 : ri4(10 * H) - 2 * H), 0]);
  });
  return { env, base, bs };
}

/* ================================================================ 세 번째 조각: 분석실 · 공방 · 거울 (OUTPOST_LAB.md 7절) */
const ALY_PER_DAT = 2;     // 코어 환산: 관측 3 dat ≈ 제련 6 aly (OUTPOST_LAB.md 3.2)
// 손으로 만든 균형 땅: 거주 1 · 전지 2 · 분석실 · 제련로 · 공방. 일하는 일꾼 3(= 허브 1 + 거주 2), 전력 16 = 쓰는 16, 균형(+10%)이 켜진다
export function labLayout(extra, withFab) {
  const list = [['ha', 1, 6], ['rt', 2, 5], ['rt', 3, 5], ['lb', 1, 5], ['sm', 4, 5]].concat(withFab === false ? [] : [['fb', 4, 6]]).concat(extra || []);
  const b = Z.newBase('m01', 1000);
  b.m = list.map((r) => [r[0], r[1], r[2], r[3] || 0, 0]);
  return b;
}
// 하루에 n 번 수령하는 사람: 수령 사이 간격 24/n 시간, 창은 8시간. 7일 평균 하루 키트 · 자료
export function dayRun(n, days) {
  days = days || 7;
  const env0 = mkEnv({ lv: 2, kind: 'ice', phi: 1, claim: 1000, capH: 8 });
  let bs = Object.assign(Z.emptyBs(), { fk: 31, tut: 2047 });
  bs.b = { m01: labLayout() };
  let claim = 1000, kits = 0, dat = 0, taken = 0;
  const gap = 24 / n * H;
  for (let k = 1; k <= days * n; k++) {
    const now = 1000 + k * gap;
    const env = Object.assign({}, env0, { claim, now });
    bs.b = Object.assign({}, bs.b, { m01: Object.assign({}, bs.b.m01, { f: 90 }) });   // 온실이 식량을 대는 땅으로 본다(배급 +20% 유지)
    const col = Z.collectAll(bs, { m01: env }, now);
    bs = col.bs; dat += col.add.dat; claim = now;
    bs.kit = 0;
    const t = Z.fab.take({ base: bs.b.m01, bs, env, now });
    if (t.ok) { bs = Object.assign({}, bs, { b: Object.assign({}, bs.b, { m01: t.base }), kit: t.bs.kit }); taken += t.n; }
  }
  return { kitsPerDay: taken / days, datPerDay: dat / days };
}
// 먼 곳(트리톤 m19, phi 0.0011, 섹터 4)에서 분석실을 먼저 지은 사람: 수령 간격 gapH 마다 들를 때, 첫 연구(cell 30 dat)를 살 수 있게 되는 시각(분석실 완공 뒤 h)
export function farFirstResearch(gapH, lv, fed) {
  const env0 = mkEnv({ id: 'm19', lv: lv || 1, kind: 'ice', phi: 0.0011, sec: 4, pal: 'dark', claim: 1000, capH: 8 });
  const b = Z.newBase('m19', 1000);
  b.m = [['rt', 2, 5, 0, 0], ['ha', 1, 6, 0, 0], ['lb', 1, 5, 0, 0]];
  let bs = Object.assign(Z.emptyBs(), { fk: 31 }); bs.b = { m19: b };
  let claim = 1000, dat = 0;
  const first = Z.research.cost('cell', 0);
  for (let k = 1; k <= 40; k++) {
    const now = 1000 + k * gapH * H;
    const env = Object.assign({}, env0, { claim, now });
    if (fed) bs.b = Object.assign({}, bs.b, { m19: Object.assign({}, bs.b.m19, { f: 90 }) });   // fed: 온실이 식량을 댄다고 본다
    const col = Z.collectAll(bs, { m19: env }, now);
    bs = col.bs; dat += col.add.dat; claim = now;
    if (dat >= first - 1e-9) return { hours: k * gapH, visits: k, dat: dat };
  }
  return null;
}
// 분석실 한 채의 회수 시간(합금 환산): 지은 뒤 늘어난 자료/h x ALY_PER_DAT 로 비용을 나눈다
export function labPayback(kind, sec) {
  const env = mkEnv({ lv: 2, kind: kind, phi: 1, sec: sec || 1 });
  const base = labLayout([], true);
  base.m = base.m.filter((m) => m[0] !== 'lb');            // 분석실만 뺀 땅
  const r = Z.deltaIf({ base, bs: Object.assign(Z.emptyBs(), { tut: 2047 }), env, res: {}, now: 5000 }, 'lab', 1, 5);
  const c = Z.cost('lab', env, Object.assign(Z.emptyBs(), { nb: 99, tut: 2047 }));
  const power = r.pw.draw;                                  // 쓰는 전력(전지 8 = 합금 ~50 이므로 1 전력 ~ 6 aly)
  return { dat: r.dat, aly: c.aly, bare: c.aly / (r.dat * ALY_PER_DAT), withPower: (c.aly + power * 50 / 8) / (r.dat * ALY_PER_DAT) };
}

/* ================================================================ 보고서 */
const fmt = (v, d = 2) => (typeof v === 'number' ? v.toFixed(d) : String(v));
const pct = (v) => (v * 100).toFixed(1) + '%';
function row(cells) { return '| ' + cells.join(' | ') + ' |'; }
function table(head, rows) { return [row(head), row(head.map(() => '---')), ...rows.map(row)].join('\n'); }

function main() {
  const args = process.argv.slice(2);
  const argv = (k, d) => { const i = args.indexOf(k); return i < 0 ? d : args[i + 1]; };
  const N = +argv('--n', 10000);
  const ONLY = argv('--only', 'all');
  const want = (k) => ONLY === 'all' || ONLY === k;
  const out = [];
  const p = (s) => out.push(s);
  const t0 = Date.now();

  if (want('survey')) {
    p('## 지층 두드리기 (씨앗 ' + N + '개, 한도 = 평소 빗나감 ' + DATA.SURVEY.miss + ' / 두드림 ' + DATA.SURVEY.taps + ')');
    const rows = [];
    for (const kind of ['std', 'ice']) {
      const lim = Z.survey.limits({ first: false, kind: kind === 'ice' ? 'ice' : 'x' });
      for (const [nm, st, n] of [['무작위', stratRandom, N], ['사람 휴리스틱(이웃 탭, 가장자리 모름)', stratHumanNaive, N], ['익숙한 사람(가장자리 규칙을 앎)', stratHuman, N], ['최적(베이즈)', stratOptimal, Math.min(N, 4000)]]) {
        const d = surveyStats(st, n, kind === 'ice' ? 'ice' : 'x', lim, 1);
        rows.push([kind === 'ice' ? 'ice 코어(7칸)' : '그 밖(6칸)', nm, n, pct(d[0]), pct(d[1]), pct(d[2]), pct(d[3]), pct(d[2] + d[3]), pct(1 - d[0])]);
      }
    }
    p(table(['코어', '전략', '판 수', 'g0', 'g1', 'g2', 'g3', 'P(g>=2)', 'P(g>=1)'], rows));
    const lf = Z.survey.limits({ first: true });
    const dF = surveyStats(stratHumanNaive, 3000, 'x', lf, 2);
    p('\n계정 첫 판(빗나감 ' + lf.miss + ' / 두드림 ' + lf.taps + ', 사람 휴리스틱, 미리 터진 칸 없이): g0 ' + pct(dF[0]) + ' g1 ' + pct(dF[1]) + ' g2 ' + pct(dF[2]) + ' g3 ' + pct(dF[3]));
    p('');
  }

  if (want('steady')) {
    p('## 정상 상태 산출 대 코어 (욕심 많은 건설 봇, 모두 즉시 완공·손 조율 x1.25·맥 g2·식량 재고 있음)');
    const rows = [];
    let capN = 0, tot = 0;
    for (const kind of ['ice', 'foundry', 'obs']) for (const phi of [1.0, 0.43, 0.037]) for (let lv = 1; lv <= 5; lv++) {
      const rp = steadyReport(lv, kind, phi, { wantKinds: kind === 'obs' ? ['foundry', 'ice'] : [kind] });
      tot++; if (rp.capped) capN++;
      rows.push([kind, phi, lv, rp.mods + '/' + rp.free, fmt(rp.prp), fmt(rp.aly), fmt(rp.coreRate, 1) + ' ' + rp.coreRes, '+' + pct(rp.ratio) + (rp.capped ? ' (상한)' : ''), fmt(rp.eta), fmt(rp.etaNoTune), rp.bal ? '균형' : '-']);
    }
    p(table(['코어', 'phi', 'Lv', '모듈/칸', '개척지 prp/h', '개척지 aly/h', '코어 산출', '개척지 / 코어(같은 종류)', 'eta(손조율)', 'eta(조율 없음)', '균형'], rows));
    p('\n상한에 닿은 구성: ' + capN + ' / ' + tot + ' (' + pct(capN / tot) + ')');
    // 맥 등급별(얼음 코어, phi 1.0)
    const gr = [];
    for (let g = 0; g <= 3; g++) for (const lv of [1, 3, 5]) {
      const rp = steadyReport(lv, 'ice', 1.0, { vg: g, wantKinds: ['ice'] });
      gr.push(['g' + g, lv, rp.mods + '/' + rp.free, fmt(rp.prp), '+' + pct(rp.ratio) + (rp.capped ? ' (상한)' : ''), fmt(rp.eta), rp.bal ? '균형' : '-']);
    }
    p('\n### 맥 등급별 (얼음 코어, phi 1.0)');
    p(table(['맥', 'Lv', '모듈/칸', '개척지 prp/h', '개척지 / 코어', 'eta', '균형'], gr));
    // 비용
    const cr = [];
    for (let lv = 1; lv <= 5; lv++) {
      const env = mkEnv({ lv, kind: 'foundry', phi: 1 });
      const b = buildOut(env, { wantKinds: ['foundry', 'ice'] });
      const rp = steadyReport(lv, 'foundry', 1, { wantKinds: ['foundry', 'ice'] });
      const upkeep = rp.aly;
      cr.push([lv, b.base.m.length, b.spent.aly, b.kitsUsed, fmt(rp.aly), upkeep > 0 ? fmt(b.spent.aly / upkeep, 1) + ' 시간' : '-']);
    }
    p('\n### 합금 수지 (제련로 코어, phi 1.0, 봇이 지은 전체)');
    p(table(['Lv', '모듈 수', '건설 총액 aly', '쓴 키트', '합금 산출/h', '회수 시간(합금만)'], cr));
    p('');
  }

  if (want('first5')) {
    const f = firstFive();
    p('## 처음 5분 대본 (OUTPOST.md 1, 달 앞면 평원, 좌표 그대로)');
    p(table(['모듈', '칸', '공사(초)', '합금', '키트', '이어짐'], f.steps.map((s) => s.id === 'tube' ? ['연결관 ' + s.n + '칸', '(4,5)(3,5)', 0, s.aly, 0, '-'] : [s.id, '(' + s.x + ',' + s.y + ')', s.secs, s.aly, s.kit, s.linked])));
    p('\n- 합금 총합 ' + f.spent + ' (선물 120 + 첫 미션 보상 ~30 = 150) / dat 지출 ' + f.datSpent);
    p('- 전력 gen ' + fmt(f.gen) + ' / draw ' + f.draw + ' -> 손 조율 eta ' + fmt(f.etaHand, 3) + ' 균형 ' + f.balHand + ', 자동 조율 eta ' + fmt(f.etaAuto, 3) + ' 균형 ' + f.balAuto);
    p('- 첫 분해기 가동 선물: 추진제 +' + fmt(f.giftAcc.prp) + ' (fk 비트 8: ' + ((f.giftBs.fk | 0) & 8) + ')');
    p('');
  }

  if (want('persona')) {
    p('## 사람 유형별 (개척지 하나, 달 앞면, 합금은 코어 제련 + 미션 수입 가정)');
    const personas = [
      { name: '새 사람 첫 5분(방문 1번, 세션 5분)', visits: [0], lv0: 1, kind: 'ice', phi: 1, missionAly: 0, rounds: 12, gapSec: 25 },
      { name: '캐주얼 하루(방문 3번: 0·4·12h)', visits: [0, 4, 12, 24], lv0: 1, kind: 'ice', phi: 1, missionAly: 25 },
      { name: '캐주얼 3일(하루 2번)', visits: [0, 9, 24, 33, 48, 57, 72], lv0: 2, kind: 'ice', phi: 1, missionAly: 25, lvUp: [[24, 2]] },
      { name: '캐주얼 7일(하루 2번)', visits: [0, 9, 24, 33, 48, 57, 72, 81, 96, 105, 120, 129, 144, 153, 168], lv0: 1, lvUp: [[24, 2], [72, 3]], kind: 'ice', phi: 1, missionAly: 25 },
      { name: '최적화 7일(하루 4번, 손 조율)', visits: Array.from({ length: 28 }, (_, i) => i * 6), lv0: 1, lvUp: [[12, 2], [48, 3], [96, 4]], kind: 'ice', phi: 1, missionAly: 30, hand: true },
      { name: '제련 코어 캐주얼 7일', visits: [0, 9, 24, 33, 48, 57, 72, 81, 96, 105, 120, 129, 144, 153, 168], lv0: 1, lvUp: [[24, 2], [72, 3]], kind: 'foundry', phi: 1, missionAly: 25 },
      { name: '먼 곳(phi 0.037, 섹터 3) 캐주얼 7일', visits: [0, 9, 24, 33, 48, 57, 72, 81, 96, 105, 120, 129, 144, 153, 168], lv0: 2, kind: 'ice', phi: 0.037, sec: 3, missionAly: 40, dat0: 40 }
    ];
    const rows = [];
    for (const P of personas) {
      const r = runPersona(P);
      const S = Z.steady(adv(r.base, r.bs, r.env, r.env.created + r.last * H), Object.assign({}, r.env, { now: r.env.created + r.last * H }), r.env.created + r.last * H);
      rows.push([P.name, r.log.visits, r.log.built, r.log.spent, fmt(r.log.earnedOp, 1), r.log.firstPrpH === null ? '-' : r.log.firstPrpH + 'h', fmt(S.rateCapped.prp, 1) + ' prp + ' + fmt(S.rateCapped.aly, 1) + ' aly', r.log.kitDemand + ' / ' + (r.log.kitGot + 0) + '+미션', r.log.harvests]);
    }
    p(table(['유형', '방문', '지은 수', '쓴 aly', '개척지가 번 aly', '첫 prp', '끝 시점 산출/h', '키트 쓴 수 / 선물', '수확'], rows));
    p('');
  }

  if (want('lab')) {
    p('## 세 번째 조각 (분석실 · 키트 공방 · 집광 거울 · 연구)');
    // 1) 관측 코어 줄 + 상한 접촉 (욕심 많은 봇, 안내 끝난 저장, 즉시 완공)
    const rows1 = [];
    for (const kind of ['obs', 'ice']) for (let lv = 1; lv <= 5; lv++) for (const nl of [1, 3]) {
      const rp = steadyReport(lv, kind, 1.0, { wantKinds: kind === 'obs' ? ['foundry', 'ice'] : [kind], ext: { lab: nl, fab: 1, mir: 4 } });
      const coreDat = 3 * lv;
      rows1.push([kind, lv, nl, rp.nLb + '/' + rp.nFb + '/' + rp.nMi, fmt(rp.rawDat), fmt(rp.dat), fmt(DATA.CAP_PER_LV.dat * lv, 1), rp.rawDat > DATA.CAP_PER_LV.dat * lv + 1e-9 ? '닿음' : '-',
        kind === 'obs' ? '+' + pct(rp.dat / coreDat) : '-', fmt(rp.eta, 3), rp.bal ? '균형' : '-']);
    }
    p('### 분석실 자료와 상한 접촉 (phi 1.0, 봇이 지은 땅, 관측 코어 줄 = 개척지 자료 / 코어 자료 3 x Lv)');
    p(table(['코어', 'Lv', '분석실 목표', '분석실/공방/거울', '자료 raw/h', '자료 상한 뒤/h', '상한', '상한 접촉', '관측 코어 대비', 'eta', '균형'], rows1));
    // 2) 손으로 만든 균형 땅
    const L = labLayout();
    const envI = mkEnv({ lv: 2, kind: 'ice', phi: 1 }), envO = mkEnv({ lv: 1, kind: 'obs', phi: 1 }), envO2 = mkEnv({ lv: 2, kind: 'obs', phi: 1 });
    const sI = Z.steady(L, envI, 5000), sO = Z.steady(L, envO, 5000), sO2 = Z.steady(L, envO2, 5000);
    p('\n### 균형 잡힌 한 채 (거주 1 · 전지 2 · 분석실 · 제련로 · 공방, 일꾼 3, eta ' + fmt(sI.eta, 3) + ', 균형 ' + sI.bal + ')');
    p(table(['코어/Lv', '자료 raw/h', '상한 뒤/h', '상한', '공방 키트/h'], [
      ['ice Lv2', fmt(sI.rate.dat, 3), fmt(sI.rateCapped.dat, 3), fmt(DATA.CAP_PER_LV.dat * 2, 1), fmt(sI.fabRate, 4)],
      ['obs Lv1', fmt(sO.rate.dat, 3), fmt(sO.rateCapped.dat, 3), fmt(DATA.CAP_PER_LV.dat * 1, 1) + (sO.rate.dat > 2.4 + 1e-9 ? ' (닿음)' : ''), '-'],
      ['obs Lv2', fmt(sO2.rate.dat, 3), fmt(sO2.rateCapped.dat, 3), fmt(DATA.CAP_PER_LV.dat * 2, 1), '-']
    ]));
    // 3) 회수 시간
    const pbI = labPayback('ice'), pbO = labPayback('obs'), pbI3 = labPayback('ice', 3);
    p('\n### 분석실 회수 시간 (자료 1 = 합금 ' + ALY_PER_DAT + ' 환산, 균형 땅에 한 채 더했을 때)');
    p(table(['코어/섹터', '비용 aly', '늘어난 자료/h', '회수 시간(분석실만)', '회수 시간(전력 몫 포함)'], [
      ['ice 섹터 1', pbI.aly, fmt(pbI.dat, 3), fmt(pbI.bare, 1) + ' 시간', fmt(pbI.withPower, 1) + ' 시간'],
      ['obs 섹터 1', pbO.aly, fmt(pbO.dat, 3), fmt(pbO.bare, 1) + ' 시간', fmt(pbO.withPower, 1) + ' 시간'],
      ['ice 섹터 3', pbI3.aly, fmt(pbI3.dat, 3), fmt(pbI3.bare, 1) + ' 시간', fmt(pbI3.withPower, 1) + ' 시간']
    ]));
    // 4) 하루 수령 횟수별 키트·자료
    const RS = DATA.RESEARCH.ORDER.reduce((a, id) => a + DATA.RESEARCH.T[id].cost.reduce((x, y) => x + y, 0), 0);
    const dr = [1, 2, 3].map((n) => { const d = dayRun(n, 7); return [n + ' 번', fmt(d.kitsPerDay, 2), fmt(d.datPerDay, 1), fmt(RS / d.datPerDay, 0) + ' 일']; });
    p('\n### 하루 수령 횟수별 (균형 한 채, ice Lv2, 창 8시간, 7일 평균 — 꺼내기는 수령마다)');
    p(table(['하루 수령', '키트/일', '자료/일', '연구 전부(' + RS + ' dat)까지'], dr));
    // 5) 먼 곳: 트리톤에서 분석실을 먼저
    const fr = [];
    for (const g of [8, 12, 24]) for (const fed of [false, true]) { const r = farFirstResearch(g, 1, fed); fr.push([g + ' 시간마다', fed ? '식량 있음(온실)' : '식량 20 뿐(분석실 먼저)', r ? r.visits + ' 번째 수령(' + r.hours + ' 시간 뒤)' : '못 삼', r ? fmt(r.dat, 1) : '-']); }
    p('\n### 먼 곳(트리톤, phi 0.0011, 섹터 4)에서 전지 + 거주 + 분석실만 있을 때 첫 연구(고효율 셀 30 dat)');
    p(table(['수령 간격', '식량', '첫 연구를 살 수 있는 때', '그때까지 쌓인 자료'], fr));
    p('');
  }

  if (want('fuzz')) {
    const n = Math.min(N, 10000);
    let bad = 0, worst = 0;
    for (let s = 1; s <= n; s++) {
      const { env, base, bs } = fuzzOne(s);
      const a = base.t, c = a + (1 + (s % 15)) * H * 0.9, b = a + (c - a) * ((s % 7) / 7 + 0.07);
      const one = Z.advance({ base, bs, env, res: {}, now: c });
      const x1 = Z.advance({ base, bs, env, res: {}, now: b });
      const x2 = Z.advance({ base: x1.base, bs: x1.bs, env, res: {}, now: c });
      let e = 0;
      ['prp', 'aly', 'dat'].forEach((k) => { e = Math.max(e, Math.abs(one.base.acc[k] - x2.base.acc[k])); });
      e = Math.max(e, Math.abs(one.base.w - x2.base.w), Math.abs(one.base.f - x2.base.f), Math.abs((one.base.kq || 0) - (x2.base.kq || 0)));
      worst = Math.max(worst, e);
      if (e > 1e-5) bad++;
    }
    p('## 분할 불변 퍼징 ' + n + '건: 어긋남 ' + bad + ' 건, 최대 오차 ' + worst.toExponential(2));
    p('식량->합금 변환: 코드에 없음(SZFO 공개 API 어디에도 식량을 자원으로 바꾸는 함수가 없다): ' + (Object.keys(Z).concat(Object.keys(Z.farm)).some((k) => /sell|convert|trade/i.test(k)) ? '있음?' : '없음'));
    p('');
  }

  console.log(out.join('\n'));
  console.error('(' + ((Date.now() - t0) / 1000).toFixed(1) + '초)');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
