/* 38-oppod-logic.js - 보급 포드 착륙(Supply Pod): 규칙(SZFO.pod) + 저장 거래(SZF.outpostOps.pod).
 * 원천: docs/spacez_frontier/OUTPOST_PLAY.md 8.B (보상 수치는 3절이 이긴다). DOM·시계·난수 호출 없음 — 시각과 씨앗은 전부 인자.
 * 36(SZFO)·37(SZF.outpostOps._play) 뒤에 읽는다. 36 처럼 클래식 스크립트이고 module.exports 가 있다.
 *
 * 구현 메모(설계서가 말하지 않은 곳)
 *  - tick 규약: 로그 [t,thr,side8] 은 t 번째 step 호출(0 부터)부터 그 입력이 적용된다는 뜻. 기록기(SZFO.pod.recorder)가 그 규약을 지킨다.
 *  - ps.bump: 한 틱마다 0 으로 지우고 천장이면 1, 벽이면 2(화면의 찌그러짐·스파크용). 판정에는 안 쓴다.
 *  - 완벽인데 키트가 '이 놀이의 3일 간격으로는 줄 차례'인데 못 주면(하루 키트 문 pk_d==오늘 · 재고 6) 합금 +15 로 대신 준다.
 *    대신 준 날도 키트를 준 것과 똑같이 간격을 쓴다(pod_kd=오늘) — 그래서 3일에 한 번뿐이다. 간격이 안 찬 날의 완벽은 짐 ×1.5 와 자료만 준다(2026-12-12 운영자 결정).
 *  - 물·식량 짐인데 창고가 물·식량 둘 다 가득이면 그 포드는 합금 상자를 싣는다(같은 등급 배율). view 와 land 가 같은 함수(cargoFor)로 정한다.
 *  - 물·식량 짐도 등급 배율을 곱한다(내림). 창고 상한까지만 들어간다.
 *  - land() 가 돌려주는 bs 는 이미 kit +1 과 pk_d 가 들어 있다(SZFO.play.kitTake). 그래서 거래가 _play.put 에 넘기는 d.kit 는 0 이다
 *    (d.kit 를 또 넘기면 두 번 더해진다). 돌려주는 d.kit 는 화면에 보여 줄 양일 뿐이다.
 *  - view/start 의 tu: true = 연습 비행을 이미 끝냄(pod_tu==1). practice = !tu.
 */
(function () {
  'use strict';
  const root = (typeof window !== 'undefined') ? window : globalThis;
  const SZF = root.SZF = root.SZF || {};

  /* ------------------------------------------------------------------ 표 (숫자는 여기에만) */
  // G: id -> [g, ga, aM, vP, vS]  (ga = clamp(round(9+7*sqrt(g)),9,30), aM = round(26+1.3*ga), vP = 9+0.3*ga, vS = 22+0.5*ga — 리터럴로 박는다)
  const G = {
    m23: [0.0001, 9, 38, 11.7, 26.5],
    m07: [0.0057, 10, 39, 12.0, 27.0],
    m18: [0.079, 11, 40, 12.3, 27.5],
    m17: [0.113, 11, 40, 12.3, 27.5],
    m09: [0.28, 13, 43, 12.9, 28.5],
    m21: [0.40, 13, 43, 12.9, 28.5],
    m20: [0.62, 15, 46, 13.5, 29.5],
    m19: [0.78, 15, 46, 13.5, 29.5],
    m13: [1.31, 17, 48, 14.1, 30.5],
    m14: [1.31, 17, 48, 14.1, 30.5],
    m16: [1.35, 17, 48, 14.1, 30.5],
    m12: [1.43, 17, 48, 14.1, 30.5],
    m01: [1.62, 18, 49, 14.4, 31.0],
    m06: [1.62, 18, 49, 14.4, 31.0],
    m08: [3.71, 22, 55, 15.6, 33.0],
    m25: [8.2, 29, 64, 17.7, 36.5],
    m24: [10.5, 30, 65, 18.0, 37.0]
  };
  const POD = {
    W: 360, H: 470, D: 400, groundY: 446, padX: 180, padHalf: 32, wall: [14, 346],
    dt: 1 / 60, maxTicks: 2400, logMax: 1200, side: 8, podPx: 44,
    aS: 44, rM: 18, rS: 5, fuel: 100,
    vxP: 8, vxS: 20, dxP: 12, dxS: 32,
    start: { offMin: 30, offSpan: 60, vxMin: 6, vxSpan: 16 },
    assist: {
      streakAt: [2, 4, 6], scale: 1.25, fuelMul: 1.2,
      guideDec: 0.6, safeY: 260, safeDec: 0.8, safeSlack: 10, safeVmin: 10,
      dampY: 160, dampMax: 30, dampKx: 0.5, dampDead: 3
    },
    auto: { dec: 0.6, floor: 8, vmax: 45, dead: 3, gain: 20, ticksPerFrame: 2 },
    eco: {
      dayMax: 3, kitGapDays: 3, datDay: 2, datG: [0, 1, 2], mul: [1, 1.25, 1.5],
      alyBase: 8, alyLv: 1, prpBase: 6, prpLv: 1, water: 20, food: 6, kitToAly: 15,
      odds: [0.4, 0.7], streakMax: 9
    },
    bea: { ctr: 6, ctrAly: 2, ctrLv: 1 },   // 착륙 신호등(OUTPOST_YARD.md 3): 과녁 반지름(논리 px) · 과녁 상자 합금 = ctrAly + ctrLv * 레벨
    G: G
  };

  const fin = (n) => typeof n === 'number' && isFinite(n);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const int = (v) => (fin(v) ? Math.floor(v) : 0);
  const PLAY = () => root.SZFO.play;
  const dayOf = (ms) => PLAY().dayOf(ms);
  const seedOf = (n) => PLAY().fnv('pod|' + int(n));
  const seedPractice = (id, k) => PLAY().fnv('prac|' + id + '|' + int(k));

  /* ------------------------------------------------------------------ 세계 */
  function world(id) {
    if (typeof id !== 'string' || !Object.prototype.hasOwnProperty.call(G, id)) return null;
    const r = G[id];
    return { id: id, g: r[0], ga: r[1], aM: r[2], fuel: POD.fuel, vP: r[3], vS: r[4], vxP: POD.vxP, vxS: POD.vxS, dxP: POD.dxP, dxS: POD.dxS };
  }
  const assistInt = (a) => clamp(int(a), 0, 3);
  const scaleOf = (assist) => (assistInt(assist) >= 1 ? POD.assist.scale : 1);

  /* ------------------------------------------------------------------ 짐 */
  function cargoKind(seed) {
    const r = PLAY().mul((seed ^ 0x5bd1e995) >>> 0)();
    return r < POD.eco.odds[0] ? 'aly' : (r < POD.eco.odds[1] ? 'prp' : 'wet');
  }
  // 창고에 더 들어갈 물·식량(상한 − 현재). base 가 없으면 null(모름)
  function wetRoom(base, env, now) {
    if (!base || !env || !root.SZFO || !root.SZFO.steady) return null;
    try {
      const S = root.SZFO.steady(base, env, now);
      const wOld = Math.min(S.water.cap, Math.max(0, +base.w || 0)), fOld = Math.min(S.food.cap, Math.max(0, +base.f || 0));
      return { water: Math.max(0, S.water.cap - wOld), food: Math.max(0, S.food.cap - fOld), wOld: wOld, fOld: fOld };
    } catch (e) { return null; }
  }
  // 실제로 싣는 짐: 물·식량인데 둘 다 넣을 자리가 없으면 합금 상자. view·land 가 같이 쓴다
  function cargoFor(seed, lv, base, env, now) {
    const c = cargo(seed, lv);
    if (c.kind !== 'wet') return c;
    const room = wetRoom(base, env, now);
    if (room && room.water <= 0 && room.food <= 0) {
      const E = POD.eco, l = Math.max(1, int(lv) || 1);
      return { kind: 'aly', amt: E.alyBase + E.alyLv * l, swapped: true };
    }
    return c;
  }
  function cargo(seed, lv) {
    const E = POD.eco, l = Math.max(1, int(lv) || 1), k = cargoKind(seed);
    if (k === 'aly') return { kind: 'aly', amt: E.alyBase + E.alyLv * l };
    if (k === 'prp') return { kind: 'prp', amt: E.prpBase + E.prpLv * l };
    return { kind: 'wet', amt: 0, water: E.water, food: E.food };
  }

  /* ------------------------------------------------------------------ 비행 */
  function make(seed, id, assist, fuelMul) {
    const w = world(id);
    if (!w) return null;
    const a = assistInt(assist);
    const r = PLAY().mul((seed ^ 0xA5A5A5A5) >>> 0);
    const S = POD.start;
    const sgn = r() < 0.5 ? -1 : 1;
    const x0 = POD.padX + sgn * (S.offMin + r() * S.offSpan);
    const sv = r() < 0.5 ? -1 : 1;
    const vx0 = sv * (S.vxMin + r() * S.vxSpan);
    const fm = (typeof fuelMul === 'number' && fuelMul > 0) ? fuelMul : 1;
    const f0 = POD.fuel * (a >= 1 ? POD.assist.fuelMul : 1) * fm;
    return { x: x0, y: POD.D, vx: vx0, vy: 0, fuel: f0, fuel0: f0, tick: 0, done: false, ga: w.ga, aM: w.aM, assist: a, cargo: { kind: cargoKind(seed) }, bump: 0 };
  }

  // 한 틱. ps 를 제자리에서 바꾼다(유일한 변이 함수). 도우미 3단계의 보정도 여기 안에서.
  function step(ps, thr, side8) {
    if (!ps || ps.done) return ps;
    const A = POD.assist, dt = POD.dt;
    let t = thr ? 1 : 0;
    let s = clamp(Math.round(fin(side8) ? side8 : 0), -POD.side, POD.side);
    ps.bump = 0;
    if (ps.assist >= 3) {
      if (ps.fuel > 0 && ps.y < A.safeY && ps.vy > A.safeVmin && ps.vy * ps.vy >= 2 * A.safeDec * (ps.aM - ps.ga) * (ps.y - A.safeSlack)) t = 1;
      if (ps.fuel > 0 && ps.y < A.dampY && s === 0) {
        const vd = clamp(A.dampKx * (POD.padX - ps.x), -A.dampMax, A.dampMax);
        const e = vd - ps.vx;
        if (Math.abs(e) > A.dampDead) s = Math.round(clamp(e / 20, -1, 1) * POD.side);
      }
    }
    const thrOn = t && ps.fuel > 0;
    ps.vy += (ps.ga - (thrOn ? ps.aM : 0)) * dt;
    if (thrOn) ps.fuel -= POD.rM * dt;
    const sd = s / POD.side;
    if (ps.fuel > 0 && sd !== 0) { ps.vx += sd * POD.aS * dt; ps.fuel -= POD.rS * Math.abs(sd) * dt; }
    if (ps.fuel < 0) ps.fuel = 0;
    ps.x += ps.vx * dt;
    ps.y -= ps.vy * dt;
    if (ps.y > POD.D) { ps.y = POD.D; if (ps.vy < 0) ps.vy = 0; ps.bump = 1; }
    if (ps.x < POD.wall[0]) { ps.x = POD.wall[0]; ps.vx = 0; if (!ps.bump) ps.bump = 2; }
    if (ps.x > POD.wall[1]) { ps.x = POD.wall[1]; ps.vx = 0; if (!ps.bump) ps.bump = 2; }
    ps.tick++;
    if (ps.y <= 0) { ps.y = 0; ps.done = true; }
    return ps;
  }

  // 판정 문턱(도우미 1단 이상이면 ×1.25. dxS 는 그대로)
  function limits(w, assist) {
    const sc = scaleOf(assist);
    return { sc: sc, vyP: w.vP * sc, vyS: w.vS * sc, vxP: POD.vxP * sc, vxS: POD.vxS * sc, dxP: POD.dxP * sc, dxS: POD.dxS };
  }
  function grade(ps, assist) {
    const a = assistInt(assist === undefined ? ps.assist : assist);
    const L = limits(gaOf(ps), a);
    const vy = ps.vy, vx = Math.abs(ps.vx), dx = Math.abs(ps.x - POD.padX);
    let g = 0;
    if (dx <= L.dxP && vx <= L.vxP && vy <= L.vyP) g = 2;
    else if (dx <= L.dxS && vx <= L.vxS && vy <= L.vyS) g = 1;
    if (a >= 3 && g === 2) g = 1;
    return { g: g, vy: vy, vx: vx, dx: dx, onPad: dx <= POD.dxS };
  }
  // ps 에는 ga·aM 만 들어 있어서 vP·vS 는 ga 로 되살린다(표의 리터럴과 같은 값: 9+0.3ga / 22+0.5ga 를 표에서 찾는다)
  const PBY = {};
  Object.keys(G).forEach((k) => { const r = G[k]; if (!PBY[r[1]]) PBY[r[1]] = { vP: r[3], vS: r[4] }; });
  function gaOf(ps) {
    const e = PBY[ps.ga];
    if (e) return e;
    return { vP: 9 + 0.3 * ps.ga, vS: 22 + 0.5 * ps.ga };
  }

  // 화면 신호의 유일한 계산. grade 와 같은 문턱. opts.guide 가 참이면(연습 비행) 도우미 없이도 가이드 높이를 준다
  function cues(ps, opts) {
    const L = limits(gaOf(ps), ps.assist);
    const vy = ps.vy, vx = Math.abs(ps.vx), dx = Math.abs(ps.x - POD.padX);
    let cvy = vy <= L.vyP ? 'g' : (vy <= L.vyS ? 'y' : 'r');
    let cvx = vx <= L.vxP ? 'g' : (vx <= L.vxS ? 'y' : 'r');
    let gold = dx <= L.dxP && vx <= L.vxP;
    if (ps.assist >= 3) { gold = false; if (cvy === 'g') cvy = 'y'; if (cvx === 'g') cvx = 'y'; }   // 3단은 grade 가 완벽을 부드러움으로 깎는다 — 신호도 완벽을 약속하지 않는다
    const wantGuide = ps.assist >= 2 || !!(opts && opts.guide);
    const a = (ps.aM - ps.ga) * POD.assist.guideDec;
    const guideY = wantGuide ? (vy > 0 ? (vy * vy) / (2 * a) : 0) : null;
    const o = { vy: cvy, vx: cvx, gold: gold, guideY: guideY, danger: ps.y < 90 && cvy === 'r' };
    if (opts && opts.bw === 1) o.ctr = ps.assist < 3 && dx <= POD.bea.ctr;   // 3단은 상자가 없으니 금빛도 약속하지 않는다   // 신호등이 있을 때만 키가 생긴다(없으면 지금과 같은 모양)
    return o;
  }

  /* ------------------------------------------------------------------ 착륙 신호등 (규칙은 36 의 SZFO.yard) */
  // 이 땅에 '일하는' 신호등이 있으면 1. SZFO.yard 가 없으면(전쟁 방·옛 판) 0
  function beaNow(base, env, now) {
    const Y = root.SZFO && root.SZFO.yard;
    if (!Y || typeof Y.bea !== 'function') return 0;
    try { return Y.bea(base, env, now) === 1 ? 1 : 0; } catch (e) { return 0; }
  }
  // 과녁 상자 합금 수. 쿵(0)·자동('auto')·신호등 없음은 0. dx 는 재생이 낸 값만 쓴다
  // 도우미 3단(assist, 선택 인자)은 스스로 내려앉는 단이라 과녁 상자가 없다 — 입력 없이 보너스를 받지 못하게
  function ctrOf(g, dx, bw, lv, assist) {
    if (assistInt(assist) >= 3) return 0;
    if (bw !== 1 || (g !== 1 && g !== 2) || !fin(dx) || dx > POD.bea.ctr) return 0;
    return POD.bea.ctrAly + POD.bea.ctrLv * Math.max(1, int(lv) || 1);
  }

  /* ------------------------------------------------------------------ 입력 로그 */
  // 라이브 기록기: 값이 바뀔 때만 한 줄. 1,200줄이 차면 마지막 값에 고정된다(라이브도 이 기록기가 돌려주는 값을 쓴다).
  function recorder() {
    const log = [];
    let cthr = 0, cside = 0;
    return {
      log: log,
      feed: function (tick, thr, side8) {
        const t = thr ? 1 : 0;
        const s = clamp(Math.round(fin(side8) ? side8 : 0), -POD.side, POD.side);
        if (t !== cthr || s !== cside) {
          const last = log.length ? log[log.length - 1] : null;
          if (last && last[0] === tick) { last[1] = t; last[2] = s; cthr = t; cside = s; }
          else if (log.length < POD.logMax) { log.push([tick, t, s]); cthr = t; cside = s; }
        }
        return { thr: cthr, side8: cside };
      }
    };
  }
  function logValid(log) {
    if (!Array.isArray(log) || log.length > POD.logMax) return false;
    let prev = -1;
    for (let i = 0; i < log.length; i++) {
      const e = log[i];
      if (!Array.isArray(e) || e.length !== 3) return false;
      const t = e[0], th = e[1], sd = e[2];
      if (!Number.isInteger(t) || t <= prev || t >= POD.maxTicks) return false;
      if (th !== 0 && th !== 1) return false;
      if (!Number.isInteger(sd) || sd < -POD.side || sd > POD.side) return false;
      prev = t;
    }
    return true;
  }
  function replay(seed, id, assist, log, fuelMul) {
    if (!logValid(log)) return { ok: false };
    const ps = make(seed, id, assist, fuelMul);
    if (!ps) return { ok: false };
    let i = 0, thr = 0, side = 0;
    while (!ps.done && ps.tick < POD.maxTicks) {
      while (i < log.length && log[i][0] === ps.tick) { thr = log[i][1]; side = log[i][2]; i++; }
      step(ps, thr, side);
    }
    if (!ps.done) return { ok: false };
    const g = grade(ps, ps.assist);
    return { ok: true, g: g.g, vy: g.vy, vx: g.vx, dx: g.dx, x: ps.x, fuelLeft: ps.fuel, ticks: ps.tick };
  }

  // 자동조종(입력 생성기 — sqrt 를 쓰므로 결과는 로그에 기록해 재생한다)
  function autopilot(ps) {
    const U = POD.auto;
    const a = (ps.aM - ps.ga) * U.dec;
    const vt = Math.max(U.floor, Math.sqrt(2 * a * Math.max(0, ps.y)));
    const thr = ps.vy > vt ? 1 : 0;
    const dx = POD.padX - ps.x;
    const vd = Math.abs(dx) < U.dead ? 0 : (dx < 0 ? -1 : 1) * Math.min(U.vmax, Math.sqrt(2 * POD.aS * 0.5 * Math.abs(dx)));
    const e = vd - ps.vx;
    const side = Math.abs(e) > U.dead ? (e < 0 ? -1 : 1) * Math.min(1, Math.abs(e) / U.gain) : 0;
    return { thr: thr, side8: Math.round(side * POD.side) };
  }

  /* ------------------------------------------------------------------ 하루 · 도우미 · 보상 */
  function fields(bs) {
    return { pod_d: int(bs.pod_d), pod_dn: int(bs.pod_dn), pod_dd: int(bs.pod_dd), pod_kd: int(bs.pod_kd) };
  }
  // f = {pod_d,pod_dn,pod_dd,pod_kd,…}. 유효하지 않은 시각이면 null
  function dayRoll(f, now) {
    const dn = dayOf(now);
    if (dn < 0) return null;
    const o = Object.assign({}, f);
    o.pod_d = PLAY().clampDay(int(o.pod_d), dn);
    o.pod_dn = int(o.pod_dn); o.pod_dd = int(o.pod_dd);
    if (dn > o.pod_d) { o.pod_d = dn; o.pod_dn = 0; o.pod_dd = 0; }
    o.pod_kd = int(o.pod_kd);
    if (o.pod_kd > dn) o.pod_kd = dn;
    return o;
  }
  // 정밀 노즐 연구(jet) 단계의 연료 배율. 0 단계 = 1(바이트 동일). SZFO.research 가 없으면 1
  function fuelMul(bs) {
    const R = root.SZFO && root.SZFO.research;
    if (!R || !bs) return 1;
    return 1 + R.eff(bs.ot | 0).jet;
  }
  function assistOf(st) {
    const s = int(st), at = POD.assist.streakAt;
    return s >= at[2] ? 3 : (s >= at[1] ? 2 : (s >= at[0] ? 1 : 0));
  }
  // a = {g:0|1|2|'auto', cargo, lv, f, kit, now, kitFree}
  function reward(a) {
    const E = POD.eco, f = a.f || {}, dn = dayOf(a.now), cg = a.cargo || { kind: 'aly', amt: 0 };
    const gi = a.g === 2 ? 2 : (a.g === 1 ? 1 : 0);
    const mul = E.mul[gi];
    const o = { aly: 0, prp: 0, dat: 0, kit: 0, water: 0, food: 0, kitToAly: false, mul: mul };
    if (cg.kind === 'aly') o.aly = Math.floor(cg.amt * mul);
    else if (cg.kind === 'prp') o.prp = Math.floor(cg.amt * mul);
    else { o.water = Math.floor((cg.water || 0) * mul); o.food = Math.floor((cg.food || 0) * mul); }
    o.dat = Math.min(E.datG[gi], Math.max(0, E.datDay - int(f.pod_dd)));
    if (a.g === 2) {
      const kd = int(f.pod_kd);
      const gap = dn >= 0 && (kd === 0 || dn - kd >= E.kitGapDays);
      const free = a.kitFree !== false && int(a.kit) < 6;
      if (gap && free) o.kit = 1;
      else if (gap) { o.aly += E.kitToAly; o.kitToAly = true; }   // 줄 차례였는데 문이 닫혀 못 줬다 — 합금으로 대신(간격도 키트처럼 쓴다: land 가 pod_kd 를 적는다)
    }
    return o;
  }

  /* ------------------------------------------------------------------ 읽기 · 정산 (순수) */
  function view(bs, env, now, base) {
    if (!bs || !env) return null;
    const w = world(env.id);
    if (!w) return null;
    const dn = dayOf(now);
    const f = dn < 0 ? null : dayRoll(fields(bs), now);
    const left = f ? Math.max(0, POD.eco.dayMax - f.pod_dn) : 0;
    const n = int(bs.pod_n), seed = seedOf(n);
    const kd = f ? f.pod_kd : 0;
    const tu = int(bs.pod_tu) === 1;
    return {
      left: left, n: n, seed: seed, cargo: cargoFor(seed, env.lv, base, env, now), world: w, assist: assistOf(bs.pod_st), tu: tu, practice: !tu,
      streak: int(bs.pod_st), canReward: left > 0,
      kitOk: !!f && (kd === 0 || dn - kd >= POD.eco.kitGapDays) && PLAY().kitFree(bs, dn)
    };
  }
  // 시간 초과: 2400틱(40초)이 지나도 못 닿았다 — 화면이 이때 강제 착지(쿵)시킨다. 규칙 상수는 TABLE.maxTicks 한 곳
  function timedOut(ps) { return !!ps && !ps.done && ps.tick >= POD.maxTicks; }
  const STATS0 = () => ({ vy: 0, vx: 0, dx: 0, fuelLeft: 0 });
  // cx = {id, base, bs, env, now}, res = {n, log, auto}
  function land(cx, res) {
    if (!cx || !cx.bs || !cx.env || !res || typeof res !== 'object') return { ok: false, why: 'none' };
    const bs = cx.bs, env = cx.env, now = cx.now;
    const w = world(env.id);
    if (!w) return { ok: false, why: 'none' };
    const dn = dayOf(now);
    if (dn < 0) return { ok: false, why: 'day' };
    const f = dayRoll(fields(bs), now);
    const n = int(bs.pod_n);
    if (res.n !== n) return { ok: false, why: 'stale' };
    if (f.pod_dn >= POD.eco.dayMax) return { ok: false, why: 'day' };
    const assist = assistOf(bs.pod_st);
    const seed = seedOf(n);
    let g, stats;
    if (res.auto) { g = 'auto'; stats = STATS0(); }
    else {
      const r = Array.isArray(res.log) ? replay(seed, env.id, assist, res.log, fuelMul(bs)) : { ok: false };
      if (r.ok) { g = r.g; stats = { vy: r.vy, vx: r.vx, dx: r.dx, fuelLeft: r.fuelLeft }; }
      else { g = 0; stats = STATS0(); }
    }
    const tu = int(bs.pod_tu) === 1;
    if (!tu && g === 0) return { ok: true, retry: true, grade: 0, stats: stats, base: cx.base, bs: bs, d: { aly: 0, dat: 0, prp: 0, kit: 0 }, got: null, left: Math.max(0, POD.eco.dayMax - f.pod_dn), assist: assist };
    const cg = cargoFor(seed, env.lv, cx.base, env, now);
    // 화면이 시작 때 본 신호등(res.bw === 1)이고 지금 땅도 허락할 때만. 그 밖의 값은 전부 0
    const bw = (res.bw === 1 && beaNow(cx.base, env, now) === 1) ? 1 : 0;
    const ctr = ctrOf(g, stats.dx, bw, env.lv, assist);
    const rw = reward({ g: g, cargo: cg, lv: env.lv, f: f, kit: bs.kit, now: now, kitFree: PLAY().kitFree(bs, dn) });
    let nbs = rw.kit ? PLAY().kitTake(bs, dn) : Object.assign({}, bs);
    nbs.pod_n = n + 1;
    nbs.pod_d = f.pod_d; nbs.pod_dn = f.pod_dn + 1; nbs.pod_dd = f.pod_dd + rw.dat;
    nbs.pod_kd = (rw.kit || rw.kitToAly) ? dn : f.pod_kd;
    nbs.pod_tu = 1;
    if (g === 0) nbs.pod_st = Math.min(POD.eco.streakMax, int(bs.pod_st) + 1);
    else if (g !== 'auto') nbs.pod_st = 0;
    // 물·식량은 창고 상한까지만
    let base = null, water = 0, food = 0;
    if (cg.kind === 'wet' && cx.base) {
      const room = wetRoom(cx.base, env, now);
      if (room) {
        water = Math.min(rw.water, room.water);
        food = Math.min(rw.food, room.food);
        if (water > 0 || food > 0) { base = Object.assign({}, cx.base); base.w = room.wOld + water; base.f = room.fOld + food; }
      }
    }
    const got = { aly: rw.aly, prp: rw.prp, dat: rw.dat, kit: rw.kit, water: water, food: food, kitToAly: rw.kitToAly };
    if (ctr > 0) got.ctr = ctr;
    return {
      ok: true, base: base, bs: nbs, d: { aly: rw.aly + ctr, dat: rw.dat, prp: rw.prp, kit: rw.kit }, grade: g, got: got, stats: stats,
      left: Math.max(0, POD.eco.dayMax - nbs.pod_dn), assist: assist, cargo: cg.kind
    };
  }
  function emptyFields() { return { pod_n: 0, pod_d: 0, pod_dn: 0, pod_kd: 0, pod_dd: 0, pod_st: 0, pod_tu: 0 }; }

  const pod = {
    TABLE: POD, dayOf: dayOf, world: world, seedOf: seedOf, seedPractice: seedPractice, make: make, step: step, grade: grade, cues: cues,
    replay: replay, fuelMul: fuelMul, beaNow: beaNow, ctrOf: ctrOf, recorder: recorder, autopilot: autopilot, dayRoll: dayRoll, assistOf: assistOf, cargo: cargo, reward: reward,
    view: view, land: land, emptyFields: emptyFields, timedOut: timedOut
  };
  if (root.SZFO) root.SZFO.pod = pod;

  /* ------------------------------------------------------------------ 저장 거래 (SZF.outpostOps.pod) */
  // 던지면 _play.tx 의 commit 이 되돌린다(저장 불변·rev 불변). 37 의 fail() 과 같은 모양
  const bail = (r) => ({ __opfail: true, r: r });

  function opsView(id, now) {
    const Z = root.SZFO;
    if (!Z || !Z.pod || !SZF.save || !SZF.econ) return null;
    now = (now === undefined || now === null) ? SZF.now() : now;
    const s = SZF.save.get();
    if (!s || !s.bs || typeof s.bs !== 'object' || (s.bs.v | 0) > Z.V) return null;
    const env = SZF.econ.outpostEnv(now)[id];
    if (!env) return null;
    let base = null, raw = null;
    try {   // 물·식량 짐이 들어갈 자리가 있는지 보려면 '지금' 시점의 개척지가 필요하다(거래와 같은 advance)
      const have = s.bs.b && s.bs.b[id];
      raw = have || null;
      if (have && Z.advance) base = Z.advance({ base: have, bs: s.bs, env: env, now: now }).base;
    } catch (e) { base = null; }
    const v = Z.pod.view(s.bs, env, now, base);
    if (v) v.bw = beaNow(base || raw, env, now);   // 굴린 땅이 없으면 날것으로(신호등은 일꾼·재고에 기대지 않는다)
    return v;
  }
  function opsStart(id) {
    const v = opsView(id);
    if (!v) return { ok: false, why: 'none' };
    if (v.left <= 0) return { ok: false, why: 'day' };
    return { ok: true, n: v.n, seed: v.seed, world: v.world, cargo: v.cargo, assist: v.assist, tu: v.tu, practice: v.practice, left: v.left, bw: v.bw };
  }
  function opsCard(id, now) {
    const v = opsView(id, now);
    if (!v) return null;
    const t = (now === undefined || now === null) ? SZF.now() : now;
    const s = SZF.save.get();
    const f = dayRoll(fields(s.bs), t);
    const state = v.left >= POD.eco.dayMax ? 'ready' : (v.left > 0 ? 'doing' : 'wait');
    return {
      play: 'pod', state: state, fresh: !!f && f.pod_dn === 0, isNew: !v.tu, n: v.left, m: POD.eco.dayMax, stars: null,
      hint: state === 'wait' ? [] : ['aly', 'prp', 'dat']
    };
  }
  function opsDone(id, res) {
    const O = SZF.outpostOps, Z = root.SZFO;
    if (!O || !O._play || !Z || !Z.pod) return { ok: false, why: 'none' };
    if (!res || typeof res !== 'object') return { ok: false, why: 'none' };
    const out = O._play.tx(id, true, (c) => {
      if (c.bs && (c.bs.v | 0) > Z.V) throw bail({ ok: false, why: 'none' });
      const r = Z.pod.land({ id: id, base: c.base, bs: c.bs, env: c.env, now: c.now }, res);
      if (!r.ok) throw bail({ ok: false, why: r.why });
      if (r.retry) throw bail({ ok: true, retry: true, grade: 0, stats: r.stats });   // 연습 비행의 쿵: 아무것도 쓰지 않는다(commit 이 되돌려 rev 도 그대로)
      O._play.put(c, r.base, r.bs, { aly: r.d.aly, dat: r.d.dat, prp: r.d.prp, kit: 0 });   // 키트는 land 가 bs 에 이미 넣었다
      return { ok: true, grade: r.grade, got: r.got, stats: r.stats, left: r.left, assist: r.assist, cargo: r.cargo };
    });
    if (out && out.ok && !out.retry) O._play.done(id, 'pod');
    return out;
  }

  if (SZF.outpostOps) SZF.outpostOps.pod = { view: opsView, card: opsCard, start: opsStart, done: opsDone };
  if (typeof module !== 'undefined' && module.exports) module.exports = pod;
})();
