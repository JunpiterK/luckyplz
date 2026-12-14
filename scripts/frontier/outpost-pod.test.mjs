// outpost-pod.test.mjs - 보급 포드 착륙(규칙 SZFO.pod + 저장 거래 SZF.outpostOps.pod) 시험.
// 실행: node --test scripts/frontier/outpost-pod.test.mjs     (원천: docs/spacez_frontier/OUTPOST_PLAY.md 8.B B12, 6.1, 7절)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { IDS, autoFlight, freeFall, holdThrust, hoverFlight, humanFlight } from './outpost-pod-sim.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = (n) => path.join(here, 'src', n);
const DAY = 86400000;
const J = (x) => JSON.stringify(x);
const T0 = Date.UTC(2026, 11, 12, 12, 0, 0);          // UTC 정오
const D0 = Math.floor(T0 / DAY);
const POD_KEYS = ['pod_n', 'pod_d', 'pod_dn', 'pod_kd', 'pod_dd', 'pod_st', 'pod_tu'];

/* ───────── 읽어 오기 (outpost-play.test.mjs 와 같은 방식 + 38) ───────── */
function loadHub(opts = {}) {
  delete globalThis.SZF; delete globalThis.SZFO; delete globalThis.SZF_SCN;
  const run = (name) => vm.runInThisContext(readFileSync(SRC(name), 'utf8'), { filename: SRC(name) });
  run('10-core.js'); run('20-data.js');
  if (opts.outpost !== false) { run('22-outpostdata.js'); run('36-outpostrules.js'); run('37-outpostops.js'); if (opts.pod !== false) run('38-oppod-logic.js'); }
  return globalThis.SZF;
}
function mkStore() {
  const m = new Map();
  return { m, get: (k) => (m.has(k) ? m.get(k) : null), set: (k, v) => { m.set(k, String(v)); }, remove: (k) => { m.delete(k); } };
}
let clock = T0;
function boot(opts = {}, store) {
  const Z = loadHub(opts);
  const st = store || mkStore();
  Z._setStore(st);
  Z._setNow(() => clock);
  if (!store) { clock = T0; Z.save.reset(); }
  return { Z, st };
}
function withColony(Z, id = 'm01') {
  Z.save.commit((s) => { s.col = [{ id, b: 'ice', lv: 2 }]; s.claim = clock; });
  assert.equal(Z.outpostOps.ensure(id).ok, true);
}
loadHub();
const P = () => globalThis.SZFO.pod;
const PP = P();
const rng = (seed) => globalThis.SZFO.play.mul(seed);

/* ───────── 도우미: 비행 만들기 ───────── */
const BONK = () => [];                                      // 입력 없이 떨어진다 → 쿵
function perfectRes(Z, id) {                                // 자동조종 입력을 기록한 로그 = 완벽
  const v = Z.outpostOps.pod.view(id);
  const f = autoFlight(P(), v.seed, id, v.assist);
  assert.equal(P().grade(f.ps, v.assist).g, 2);
  return { n: v.n, log: f.log, auto: false };
}
function softRes(Z, id) {
  const v = Z.outpostOps.pod.view(id);
  for (let k = 0; k < 4000; k++) {
    const h = humanFlight(P(), v.seed, id, v.assist, 2, k + 1);
    if (P().grade(h.ps, v.assist).g === 1) return { n: v.n, log: h.log, auto: false };
  }
  throw new Error('부드러움 로그를 못 찾음');
}
const bonkRes = (Z, id) => ({ n: Z.outpostOps.pod.view(id).n, log: BONK(), auto: false });
const autoRes = (Z, id) => ({ n: Z.outpostOps.pod.view(id).n, log: null, auto: true });

/* ═════════════════════════ 규칙(순수) ═════════════════════════ */
test('world 표: 17곳 전부 ga∈[9,30], aM/ga≥2.1, 리터럴이 공식과 일치, 모르는 id → null', () => {
  assert.equal(IDS.length, 17);
  IDS.forEach((id) => {
    const w = PP.world(id);
    assert.ok(w, id);
    assert.ok(w.ga >= 9 && w.ga <= 30, id + ' ga');
    assert.ok(w.aM / w.ga >= 2.1, id + ' TWR');
    assert.equal(w.ga, Math.min(30, Math.max(9, Math.round(9 + 7 * Math.sqrt(w.g)))), id + ' ga 공식');
    assert.equal(w.aM, Math.round(26 + 1.3 * w.ga), id + ' aM 공식');
    assert.ok(Math.abs(w.vP - (9 + 0.3 * w.ga)) < 1e-9, id + ' vP');
    assert.ok(Math.abs(w.vS - (22 + 0.5 * w.ga)) < 1e-9, id + ' vS');
    assert.equal(w.fuel, 100);
  });
  assert.equal(Object.keys(PP.TABLE.G).length, 17);
  // 사이트 표의 17곳과 정확히 같은 id 집합
  const sites = Object.keys(globalThis.SZF.outpostData.SITES).sort();
  assert.deepEqual(Object.keys(PP.TABLE.G).sort(), sites);
  assert.equal(PP.world('m99'), null); assert.equal(PP.world(null), null); assert.equal(PP.world('__proto__'), null); assert.equal(PP.world('constructor'), null);
  assert.equal(PP.make(1, 'nope', 0), null);
  assert.equal(PP.world('m23').ga, 9); assert.equal(PP.world('m24').ga, 30);
});

test('결정성: make 두 번 같음 · 같은 로그의 replay 두 번 같음 · 씨앗은 n 으로만', () => {
  for (let n = 0; n < 50; n++) {
    const s = PP.seedOf(n);
    assert.equal(s, globalThis.SZFO.play.fnv('pod|' + n));
    assert.equal(J(PP.make(s, 'm01', 0)), J(PP.make(s, 'm01', 0)));
  }
  const s = PP.seedOf(5), f = autoFlight(PP, s, 'm08', 0);
  assert.equal(J(PP.replay(s, 'm08', 0, f.log)), J(PP.replay(s, 'm08', 0, f.log)));
  // 시작 조건 범위: x0 = 180 ± (30..90), |vx0| = 6..22, y0 = D, vy0 = 0
  for (let n = 0; n < 500; n++) {
    const ps = PP.make(PP.seedOf(n), 'm01', 0);
    const off = Math.abs(ps.x - 180), vx = Math.abs(ps.vx);
    assert.ok(off >= 30 && off <= 90, 'off ' + off); assert.ok(vx >= 6 && vx <= 22, 'vx ' + vx);
    assert.equal(ps.y, 400); assert.equal(ps.vy, 0); assert.equal(ps.fuel, 100); assert.equal(ps.tick, 0); assert.equal(ps.done, false);
    assert.ok(['aly', 'prp', 'wet'].includes(ps.cargo.kind));
  }
  // 사이트는 씨앗에 영향이 없다(중력만 바뀐다)
  const a = PP.make(PP.seedOf(3), 'm01', 0), b = PP.make(PP.seedOf(3), 'm24', 0);
  assert.equal(a.x, b.x); assert.equal(a.vx, b.vx); assert.equal(a.cargo.kind, b.cargo.kind); assert.notEqual(a.ga, b.ga);
  // 짐 확률 40/30/30 (큰 표본)
  const cnt = { aly: 0, prp: 0, wet: 0 };
  for (let n = 0; n < 20000; n++) cnt[PP.make(PP.seedOf(n), 'm01', 0).cargo.kind]++;
  assert.ok(Math.abs(cnt.aly / 20000 - 0.4) < 0.02 && Math.abs(cnt.prp / 20000 - 0.3) < 0.02 && Math.abs(cnt.wet / 20000 - 0.3) < 0.02, J(cnt));
});

test('라이브 = 재생: 임의 입력 200판(도우미 0·1·3 모두)을 step 으로 돌려 로그를 기록 → replay 가 틱·x·vy·fuel 까지 일치', () => {
  let n = 0;
  [0, 1, 3].forEach((assist) => {
    for (let k = 0; k < 200; k++, n++) {
      const r = rng(1000 + n);
      const id = IDS[Math.floor(r() * IDS.length)];
      const seed = PP.seedOf(Math.floor(r() * 5000));
      const ps = PP.make(seed, id, assist);
      const rec = PP.recorder();
      let thr = 0, side = 0;
      const pThr = 0.02 + r() * 0.15;
      while (!ps.done && ps.tick < 2400) {
        if (r() < pThr) thr = r() < 0.5 ? 1 : 0;
        if (r() < 0.04) side = Math.floor(r() * 17) - 8;
        const e = rec.feed(ps.tick, thr, side);
        PP.step(ps, e.thr, e.side8);
      }
      assert.ok(ps.done, '2400틱 안에 접지');
      const rp = PP.replay(seed, id, assist, rec.log);
      assert.equal(rp.ok, true);
      assert.equal(rp.ticks, ps.tick); assert.equal(rp.x, ps.x); assert.equal(rp.vy, ps.vy); assert.equal(rp.fuelLeft, ps.fuel);
      assert.equal(rp.vx, Math.abs(ps.vx));
      const g = PP.grade(ps, assist);
      assert.equal(rp.g, g.g); assert.equal(rp.dx, g.dx);
    }
  });
});

test('천장: 시작부터 분사를 끝까지 눌러도 y ≤ D, vy ≥ 0 이고 연료가 끝나면 떨어져 쿵', () => {
  IDS.forEach((id) => {
    const h = holdThrust(PP, PP.seedOf(7), id, 0);
    assert.ok(h.maxY <= 400 + 1e-9, id + ' maxY'); assert.ok(h.minVy >= 0, id + ' minVy ' + h.minVy);
    assert.ok(h.ps.done);
    const g = PP.grade(h.ps, 0);
    assert.equal(g.g, 0, id + ' 쿵');
  });
  // 천장에서 bump 신호가 나오고 연료는 5.5초 분량
  const ps = PP.make(PP.seedOf(1), 'm01', 0); let bumped = 0, lastThr = 0;
  while (!ps.done && ps.fuel > 0) { PP.step(ps, 1, 0); if (ps.bump === 1) bumped++; lastThr = ps.tick; }
  assert.ok(bumped > 100); assert.ok(Math.abs(lastThr / 60 - 100 / 18) < 0.05, '연료 ' + lastThr / 60 + 's');
});

test('입력 없는 자유낙하: 절대 부드럽게 못 닿고 x 는 벽 안', () => {
  IDS.forEach((id) => {
    for (let n = 0; n < 100; n++) {
      const f = freeFall(PP, PP.seedOf(n), id);
      assert.ok(f.ps.done);
      assert.equal(PP.grade(f.ps, 0).g, 0, id);
      assert.ok(f.ps.x >= 14 && f.ps.x <= 346);
    }
  });
  // 자유낙하 시간 = sqrt(2D/ga)
  const f = freeFall(PP, 1, 'm23'); assert.ok(Math.abs(f.ticks / 60 - Math.sqrt(800 / 9)) < 0.05);
});

test('모든 세계 착륙 가능: autopilot 이 17곳 × 500씨앗에서 전부 완벽급, 연료 ≤ 85, 시간 ≤ 13초', () => {
  IDS.forEach((id) => {
    let maxFuel = 0, maxT = 0;
    for (let n = 0; n < 500; n++) {
      const f = autoFlight(PP, PP.seedOf(n), id, 0);
      assert.ok(f.ps.done, id + ' ' + n + ' 접지');
      assert.equal(PP.grade(f.ps, 0).g, 2, id + ' ' + n + ' 완벽급');
      maxFuel = Math.max(maxFuel, 100 - f.ps.fuel); maxT = Math.max(maxT, f.ticks / 60);
    }
    assert.ok(maxFuel <= 85, id + ' 연료 ' + maxFuel); assert.ok(maxT <= 13, id + ' 시간 ' + maxT);
  });
});

test('비행 시간: 자동 평균 7~12초, 정지 비행 ≤ 25초 (17곳)', () => {
  IDS.forEach((id) => {
    let sum = 0, hov = 0;
    for (let n = 0; n < 200; n++) { sum += autoFlight(PP, PP.seedOf(n), id, 0).ticks / 60; hov = Math.max(hov, hoverFlight(PP, PP.seedOf(n), id, 0).ticks / 60); }
    const avg = sum / 200;
    assert.ok(avg >= 7 && avg <= 12, id + ' 평균 ' + avg);
    assert.ok(hov <= 25, id + ' 정지 ' + hov);
  });
});

test('사람 모델 경계: skill 1 봇이 ga 9·18·30 에서 쿵 ≤ 0.20, 완벽 ≥ 0.08', () => {
  [['m23', 9], ['m01', 18], ['m24', 30]].forEach(([id, ga]) => {
    const c = [0, 0, 0], N = 600;
    for (let n = 0; n < N; n++) { const h = humanFlight(PP, PP.seedOf(n), id, 0, 1, n * 7919 + 101); c[PP.grade(h.ps, 0).g]++; }
    assert.equal(PP.world(id).ga, ga);
    assert.ok(c[0] / N <= 0.20, id + ' 쿵 ' + c[0] / N); assert.ok(c[2] / N >= 0.08, id + ' 완벽 ' + c[2] / N);
  });
});

test('도우미: 1단 문턱 ×1.25·연료 ×1.2 정확, 2단은 물리 불변(가이드만), 3단은 skill 3 쿵 ≤ 0.15 이고 완벽은 부드러움으로 깎임', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 9].map(PP.assistOf), [0, 0, 1, 1, 2, 2, 3, 3]);
  const w = PP.world('m01');
  // 문턱: vy 가 vP 를 약간 넘는 ps 는 0단에서 부드러움, 1단에서 완벽
  const mk = (assist, vy) => { const ps = PP.make(PP.seedOf(1), 'm01', assist); ps.x = 180; ps.vx = 0; ps.vy = vy; return ps; };
  assert.equal(PP.grade(mk(0, w.vP + 0.5), 0).g, 1); assert.equal(PP.grade(mk(1, w.vP + 0.5), 1).g, 2);
  assert.equal(PP.grade(mk(0, w.vP * 1.25 + 0.01), 0).g, 1); assert.equal(PP.grade(mk(1, w.vP * 1.25 - 0.01), 1).g, 2); assert.equal(PP.grade(mk(1, w.vP * 1.25 + 0.01), 1).g, 1);
  assert.equal(PP.grade(mk(1, w.vS * 1.25 + 0.01), 1).g, 0); assert.equal(PP.grade(mk(1, w.vS * 1.25 - 0.01), 1).g, 1);
  const side = (assist, vx, dx) => { const ps = mk(assist, 5); ps.vx = vx; ps.x = 180 + dx; return ps; };
  assert.equal(PP.grade(side(0, 8.5, 0), 0).g, 1); assert.equal(PP.grade(side(1, 8.5, 0), 1).g, 2);
  assert.equal(PP.grade(side(0, 0, 12.5), 0).g, 1); assert.equal(PP.grade(side(1, 0, 12.5), 1).g, 2); assert.equal(PP.grade(side(1, 0, 15.1), 1).g, 1);
  assert.equal(PP.grade(side(1, 0, 32.01), 1).g, 0);          // dxS 는 그대로 32
  assert.equal(PP.grade(side(0, 20.5, 0), 0).g, 0); assert.equal(PP.grade(side(1, 20.5, 0), 1).g, 1);
  // 연료
  assert.equal(PP.make(1, 'm01', 0).fuel, 100); assert.equal(PP.make(1, 'm01', 1).fuel, 120); assert.equal(PP.make(1, 'm01', 3).fuel0, 120);
  // 2단 물리 = 1단 물리 (같은 입력 → 같은 궤적), 가이드만 다르다
  for (let k = 0; k < 40; k++) {
    const r = rng(77 + k), seed = PP.seedOf(k), a = PP.make(seed, 'm08', 1), b = PP.make(seed, 'm08', 2);
    let thr = 0, sd = 0;
    while (!a.done && a.tick < 2400) { if (r() < 0.05) thr = r() < 0.5 ? 1 : 0; if (r() < 0.03) sd = Math.floor(r() * 17) - 8; PP.step(a, thr, sd); PP.step(b, thr, sd); }
    const A = Object.assign({}, a, { assist: 0 }), B = Object.assign({}, b, { assist: 0 });
    assert.equal(J(A), J(B));
    assert.equal(PP.cues(a).guideY, null); assert.notEqual(PP.cues(b).guideY, null);
  }
  const g2 = PP.make(PP.seedOf(2), 'm01', 2); g2.vy = 20; const gw = PP.world('m01');
  assert.ok(Math.abs(PP.cues(g2).guideY - 400 / (2 * 0.6 * (gw.aM - gw.ga))) < 1e-9);
  // 3단: 서툰 사람(skill 3)도 쿵 ≤ 0.15, 완벽 0
  let bonk = 0, perf = 0; const N = 500;
  for (let n = 0; n < N; n++) {
    const h = humanFlight(PP, PP.seedOf(n), 'm01', 3, 3, n * 31 + 7);
    const g = PP.grade(h.ps, 3).g; if (g === 0) bonk++; if (g === 2) perf++;
    const rp = PP.replay(PP.seedOf(n), 'm01', 3, h.log); assert.equal(rp.ok, true); assert.equal(rp.g, g);
  }
  assert.equal(perf, 0, '3단은 완벽이 나오지 않는다'); assert.ok(bonk / N <= 0.15, '3단 쿵 ' + bonk / N);
  // 3단 안전망은 자동조종처럼 완벽 궤적이어도 부드러움으로 깎는다
  const f = autoFlight(PP, PP.seedOf(3), 'm01', 3);
  assert.equal(PP.grade(f.ps, 3).g, 1); assert.equal(PP.grade(f.ps, 0).g, 2);
  // 도우미가 켜지면 쿵 비율이 줄어든다(방향)
  const rate = (as) => { let c = 0; for (let n = 0; n < 300; n++) if (PP.grade(humanFlight(PP, PP.seedOf(n), 'm01', as, 3, n * 13 + 5).ps, as).g === 0) c++; return c / 300; };
  const r0 = rate(0), r1 = rate(1), r3 = rate(3);
  assert.ok(r1 < r0 && r3 < r1, [r0, r1, r3].join(' '));
});

test('cues: 화살표·가로 화살표·금빛 띠가 grade 문턱과 정확히 일치 (경계값 ± 0.01)', () => {
  [0, 1].forEach((assist) => {
    ['m23', 'm01', 'm24'].forEach((id) => {
      const w = PP.world(id), sc = assist ? 1.25 : 1;
      const mk = (o) => { const ps = PP.make(PP.seedOf(1), id, assist); Object.assign(ps, { x: 180, vx: 0, vy: 5, y: 100 }, o); return ps; };
      [[w.vP * sc, 'g', 'y'], [w.vS * sc, 'y', 'r']].forEach(([edge, lo, hi]) => {
        assert.equal(PP.cues(mk({ vy: edge - 0.01 })).vy, lo); assert.equal(PP.cues(mk({ vy: edge + 0.01 })).vy, hi);
        // grade 와 같은 경계: vy 가 edge 위 → 같은 등급 단계로 떨어진다
        const pg = (vy) => PP.grade(mk({ vy }), assist).g;
        if (lo === 'g') { assert.equal(pg(edge - 0.01), 2); assert.equal(pg(edge + 0.01), 1); } else { assert.equal(pg(edge - 0.01), 1); assert.equal(pg(edge + 0.01), 0); }
      });
      [[8 * sc, 'g', 'y'], [20 * sc, 'y', 'r']].forEach(([edge, lo, hi]) => {
        assert.equal(PP.cues(mk({ vx: edge - 0.01 })).vx, lo); assert.equal(PP.cues(mk({ vx: edge + 0.01 })).vx, hi);
        assert.equal(PP.cues(mk({ vx: -(edge - 0.01) })).vx, lo);
      });
      // 금빛 띠 = |dx| ≤ 12·sc 이고 |vx| ≤ 8·sc
      assert.equal(PP.cues(mk({ x: 180 + 12 * sc - 0.01 })).gold, true); assert.equal(PP.cues(mk({ x: 180 + 12 * sc + 0.01 })).gold, false);
      assert.equal(PP.cues(mk({ x: 180 - 12 * sc + 0.01 })).gold, true);
      assert.equal(PP.cues(mk({ vx: 8 * sc - 0.01 })).gold, true); assert.equal(PP.cues(mk({ vx: 8 * sc + 0.01 })).gold, false);
      // 위험: 땅이 가깝고(y<90) 화살표가 빨강
      assert.equal(PP.cues(mk({ y: 89, vy: w.vS * sc + 1 })).danger, true); assert.equal(PP.cues(mk({ y: 91, vy: w.vS * sc + 1 })).danger, false);
      assert.equal(PP.cues(mk({ y: 89, vy: 5 })).danger, false);
    });
  });
  // 연습 비행: opts.guide 로 가이드 높이를 준다(물리·문턱 불변)
  const ps = PP.make(1, 'm01', 0); ps.vy = 10;
  assert.equal(PP.cues(ps).guideY, null); assert.ok(PP.cues(ps, { guide: true }).guideY > 0);
});

test('로그 기록기: 값이 바뀔 때만 기록 · 1,200줄에서 마지막 값 고정 · 라이브와 재생이 같음', () => {
  const rec = PP.recorder();
  const seq = [[0, 0, 0], [1, 0, 0], [2, 1, 0], [3, 1, 0], [4, 1, 3], [5, 1, 3], [6, 0, 3]];
  seq.forEach(([t, th, sd]) => rec.feed(t, th, sd));
  assert.deepEqual(rec.log, [[2, 1, 0], [4, 1, 3], [6, 0, 3]]);
  // 같은 틱 두 번 → 덮어쓴다(틱은 오름차순)
  const r2 = PP.recorder(); r2.feed(5, 1, 0); r2.feed(5, 0, 4);
  assert.deepEqual(r2.log, [[5, 0, 4]]);
  // 값 클램프
  const r3 = PP.recorder(); const e = r3.feed(0, 7, 99); assert.deepEqual(e, { thr: 1, side8: 8 });
  // 1,200 에서 고정(표의 logMax)
  const r4 = PP.recorder(); let last = null;
  for (let t = 0; t < 3000; t++) last = r4.feed(t, t % 2, 0);
  assert.equal(r4.log.length, 1200);
  assert.deepEqual(last, { thr: r4.log[1199][1], side8: 0 });
  // 라이브와 재생: logMax 를 낮춰(표를 잠깐 바꿔) 같은 고정 규칙으로 두 쪽이 같은 궤적을 만드는지
  const T = PP.TABLE, keep = T.logMax; T.logMax = 40;
  try {
    for (let k = 0; k < 20; k++) {
      const r = rng(500 + k), seed = PP.seedOf(k), ps = PP.make(seed, 'm23', 0), rc = PP.recorder();
      while (!ps.done && ps.tick < 2400) { const e2 = rc.feed(ps.tick, r() < 0.5 ? 1 : 0, Math.floor(r() * 17) - 8); PP.step(ps, e2.thr, e2.side8); }
      assert.ok(rc.log.length <= 40);
      const rp = PP.replay(seed, 'm23', 0, rc.log);
      assert.equal(rp.ok, true); assert.equal(rp.ticks, ps.tick); assert.equal(rp.x, ps.x); assert.equal(rp.vy, ps.vy); assert.equal(rp.fuelLeft, ps.fuel);
    }
    assert.equal(PP.replay(1, 'm23', 0, Array.from({ length: 41 }, (_, i) => [i, i % 2, 0])).ok, false);
  } finally { T.logMax = keep; }
});

test('replay: 형식 위반·정렬 위반·접지 못 함 → ok:false', () => {
  const s = PP.seedOf(1), id = 'm01';
  assert.equal(PP.replay(s, id, 0, []).ok, true);                       // 빈 로그 = 자유낙하 → 접지(쿵)
  assert.equal(PP.replay(s, id, 0, []).g, 0);
  const bad = [null, undefined, 'x', {}, [[0]], [[0, 1]], [[0, 2, 0]], [[0, 1, 9]], [[0, 1, 0.5]], [[-1, 1, 0]], [[1.5, 1, 0]], [[5, 1, 0], [5, 0, 0]], [[5, 1, 0], [4, 0, 0]], [['0', 1, 0]], [[2400, 1, 0]], [[0, 1, 0, 9]], [[0, true, 0]]];
  bad.forEach((l) => assert.equal(PP.replay(s, id, 0, l).ok, false, J(l)));
  assert.equal(PP.replay(s, id, 0, Array.from({ length: 1201 }, (_, i) => [i, i % 2, 0])).ok, false);   // 길이 > 1200
  assert.equal(PP.replay(s, 'nope', 0, []).ok, false);
});

test('dayRoll: UTC 경계 · 시계가 뒤로 가도 카운터 유지 · 앞서간 pod_d 는 dNow+1 로 · pod_kd 는 dNow 로', () => {
  const t1 = Date.UTC(2026, 11, 12, 23, 59, 59, 999), t2 = Date.UTC(2026, 11, 13, 0, 0, 0, 0);
  assert.equal(PP.dayOf(t1), D0); assert.equal(PP.dayOf(t2), D0 + 1);
  const f = { pod_d: D0, pod_dn: 3, pod_dd: 2, pod_kd: D0 - 1 };
  assert.deepEqual(PP.dayRoll(f, t1), f);                                    // 같은 날: 그대로
  assert.deepEqual(PP.dayRoll(f, t2), { pod_d: D0 + 1, pod_dn: 0, pod_dd: 0, pod_kd: D0 - 1 });
  // 뒤로: 카운터 유지 (pod_d = D0 + 5 였는데 지금이 D0 → D0+1 로 묶임, dn 유지)
  assert.deepEqual(PP.dayRoll({ pod_d: D0 + 5, pod_dn: 2, pod_dd: 1, pod_kd: 0 }, T0), { pod_d: D0 + 1, pod_dn: 2, pod_dd: 1, pod_kd: 0 });
  // 한 해 앞으로 갔다 되돌린 뒤: 최대 하루만 막힌다
  const far = { pod_d: D0 + 365, pod_dn: 3, pod_dd: 2, pod_kd: D0 + 365 };
  const back = PP.dayRoll(far, T0);
  assert.equal(back.pod_d, D0 + 1); assert.equal(back.pod_dn, 3); assert.equal(back.pod_kd, D0);
  assert.equal(PP.dayRoll(back, T0 + DAY - 1).pod_dn, 3, '내일 직전까지는 막힌다');
  assert.equal(PP.dayRoll(back, T0 + DAY).pod_dn, 3, '묶인 날(dNow+1) 동안은 그대로 — 잠금은 최대 하루 더');
  assert.equal(PP.dayRoll(back, T0 + 2 * DAY).pod_dn, 0, '이틀 뒤엔 풀린다');
  // 유효하지 않은 시각
  [NaN, -1, Infinity, undefined, 'x', null].forEach((bad) => assert.equal(PP.dayRoll(f, bad), null, String(bad)));
  assert.equal(PP.dayOf(NaN), -1); assert.equal(PP.dayOf(-5), -1);
  // 입력을 바꾸지 않는다
  const fr = Object.freeze({ pod_d: D0 - 3, pod_dn: 2, pod_dd: 1, pod_kd: 0 }); PP.dayRoll(fr, T0);
});

test('reward: 키트는 3일에 1개 · 재고 6 / 자격 없음 / kitFree 거짓이면 합금 +15 · 자료 하루 2 · 배율 내림 · 짐 양 lv 별 · 자동은 쿵과 같고 자료·키트 0', () => {
  const R = (o) => PP.reward(Object.assign({ g: 2, cargo: { kind: 'aly', amt: 9 }, lv: 1, f: { pod_dd: 0, pod_kd: 0 }, kit: 0, now: T0, kitFree: true }, o));
  assert.equal(PP.cargo(PP.seedOf(0), 1).kind, PP.make(PP.seedOf(0), 'm01', 0).cargo.kind);
  [1, 2, 3, 4, 5].forEach((lv) => {
    let a = null, p = null, w = null;
    for (let n = 0; n < 200 && !(a && p && w); n++) { const c = PP.cargo(PP.seedOf(n), lv); if (c.kind === 'aly') a = c; else if (c.kind === 'prp') p = c; else w = c; }
    assert.equal(a.amt, 8 + lv); assert.equal(p.amt, 6 + lv); assert.equal(w.water, 20); assert.equal(w.food, 6);
  });
  // 배율(내림): 합금 짐 9 → 쿵 9 / 부드러움 11 / 완벽 13
  assert.equal(R({ g: 0 }).aly, 9); assert.equal(R({ g: 1 }).aly, 11); assert.equal(R({ g: 2 }).aly, 13 + 0);   // 9*1.5=13.5→13 (kit 이 오면 +0)
  assert.equal(R({ g: 'auto' }).aly, 9); assert.equal(R({ g: 'auto' }).dat, 0); assert.equal(R({ g: 'auto' }).kit, 0); assert.equal(R({ g: 'auto' }).kitToAly, false);
  assert.equal(R({ g: 0 }).dat, 0); assert.equal(R({ g: 0 }).kit, 0);
  assert.equal(R({ g: 1 }).dat, 1); assert.equal(R({ g: 1 }).kit, 0); assert.equal(R({ g: 2 }).dat, 2);
  assert.equal(R({ cargo: { kind: 'prp', amt: 7 }, g: 2 }).prp, 10); assert.equal(R({ cargo: { kind: 'prp', amt: 7 }, g: 1 }).prp, 8);
  const wet = R({ cargo: { kind: 'wet', amt: 0, water: 20, food: 6 }, g: 2 }); assert.equal(wet.water, 30); assert.equal(wet.food, 9);
  assert.equal(R({ cargo: { kind: 'wet', amt: 0, water: 20, food: 6 }, g: 1 }).water, 25); assert.equal(R({ cargo: { kind: 'wet', amt: 0, water: 20, food: 6 }, g: 1 }).food, 7);
  // 자료 하루 2
  assert.equal(R({ g: 2, f: { pod_dd: 1, pod_kd: 0 } }).dat, 1); assert.equal(R({ g: 2, f: { pod_dd: 2, pod_kd: 0 } }).dat, 0); assert.equal(R({ g: 1, f: { pod_dd: 2, pod_kd: 0 } }).dat, 0);
  // 키트: 완벽 + (pod_kd=0 또는 오늘−pod_kd ≥ 3) + kitFree + 재고<6
  assert.equal(R({}).kit, 1); assert.equal(R({}).kitToAly, false);
  const d0 = PP.dayOf(T0);
  assert.equal(R({ f: { pod_dd: 0, pod_kd: d0 - 3 } }).kit, 1); assert.equal(R({ f: { pod_dd: 0, pod_kd: d0 - 2 } }).kit, 0);
  assert.equal(R({ f: { pod_dd: 0, pod_kd: d0 - 2 } }).kitToAly, false); assert.equal(R({ f: { pod_dd: 0, pod_kd: d0 - 2 } }).aly, 13);   // 간격이 안 찼다 = 줄 차례가 아니다 → 합금 대신도 없다
  assert.equal(R({ f: { pod_dd: 0, pod_kd: d0 } }).kit, 0); assert.equal(R({ f: { pod_dd: 0, pod_kd: d0 } }).kitToAly, false);
  assert.equal(R({ f: { pod_dd: 0, pod_kd: d0 - 2 }, kitFree: false }).aly, 13);                                   // 간격 안 참 + 문 닫힘 → 짐 ×1.5 뿐
  assert.equal(R({ kit: 6 }).kit, 0); assert.equal(R({ kit: 6 }).aly, 13 + 15);
  assert.equal(R({ kitFree: false }).kit, 0); assert.equal(R({ kitFree: false }).aly, 13 + 15);
  assert.equal(R({ g: 1, kitFree: false }).aly, 11);                         // 완벽이 아니면 +15 도 없다
  assert.equal(R({ cargo: { kind: 'prp', amt: 7 }, kitFree: false }).aly, 15);
  assert.equal(R({ now: NaN }).kit, 0);
});

test('cargo/reward 순수: 입력을 바꾸지 않고 같은 입력 = 같은 결과', () => {
  const a = Object.freeze({ g: 2, cargo: Object.freeze({ kind: 'aly', amt: 10 }), lv: 2, f: Object.freeze({ pod_dd: 0, pod_kd: 0 }), kit: 0, now: T0, kitFree: true });
  assert.equal(J(PP.reward(a)), J(PP.reward(a)));
  assert.equal(J(PP.cargo(5, 2)), J(PP.cargo(5, 2)));
});

test('sanitize: 7개 키 범위 · __proto__ 거부 · 모든 값이 number · 옛 저장에 기본값 · v>V 는 바이트 그대로', () => {
  const Zr = globalThis.SZFO, S = (o) => Zr.sanitize(o);
  const e = PP.emptyFields();
  assert.equal(Object.keys(e).length, 7); POD_KEYS.forEach((k) => { assert.equal(typeof e[k], 'number'); assert.equal(e[k], 0); assert.ok(k.length <= 16); });
  const big = {}; POD_KEYS.forEach((k) => { big[k] = 1e15; });
  const o = S(Object.assign({ v: 1 }, big));
  assert.equal(o.pod_n, 1e6); assert.equal(o.pod_d, 1e6); assert.equal(o.pod_dn, 3); assert.equal(o.pod_kd, 1e6); assert.equal(o.pod_dd, 2); assert.equal(o.pod_st, 9); assert.equal(o.pod_tu, 0);
  const junk = S({ v: 1, pod_n: 'x', pod_dn: [], pod_kd: {}, pod_dd: NaN, pod_st: -4, pod_tu: 'a', ['__proto__']: { pod_n: 9 } });
  POD_KEYS.forEach((k) => { assert.equal(typeof junk[k], 'number'); assert.equal(junk[k], 0, k); });
  assert.equal(Object.getPrototypeOf(junk), Object.prototype);
  const ok = S({ v: 1, pod_n: 12, pod_d: 20800, pod_dn: 2, pod_kd: 20799, pod_dd: 1, pod_st: 4, pod_tu: 1 });
  assert.deepEqual(POD_KEYS.map((k) => ok[k]), [12, 20800, 2, 20799, 1, 4, 1]);
  const old = S({ v: 1, kit: 2 }); POD_KEYS.forEach((k) => assert.equal(old[k], 0));          // 옛 저장
  const fut = { v: 4, pod_n: 5, q: { a: 1 } }; assert.equal(S(fut), fut);
  // 20 개 키 구조 시험: 전부 number (옛 safeExtra 호환)
  POD_KEYS.concat(['pk_d']).forEach((k) => assert.equal(typeof S({ v: 1 })[k], 'number', k));
});

test('저장 크기: 17곳 전부 가득 + pod 키가 MAX_CODE 안', () => {
  const Zr = globalThis.SZFO, ids = Object.keys(Zr.SITES);
  const full = { v: 1, kit: 6, kc: 99, gift: 1, nb: 999, fk: 31, hv: 99, hvk: 15, ar: 1, tut: 8191, pk_d: 1e6, pod_n: 1e6, pod_d: 1e6, pod_dn: 3, pod_kd: 1e6, pod_dd: 2, pod_st: 9, pod_tu: 1, b: {} };
  ids.forEach((id) => {
    const m = []; for (let y = 1; y < 7 && m.length < 34; y++) for (let x = 0; x < 6 && m.length < 34; x++) { if (y === 6 && (x === 2 || x === 3)) continue; m.push(x === 0 ? ['gh', x, y, 1700000000000, 20, 1, 123.456789, 600, 4, 599.9999, 600] : ['so', x, y, 1700000000000, 0]); }
    full.b[id] = { t: 1700000000000, n: 99, su: 99, vg: 3, w: 99.123456789, f: 59.987654321, tun: 1700000000000, tq: 2, sv: 3, acc: { prp: 31.123456789, aly: 24.123456789, dat: 0 }, m };
  });
  const out = Zr.sanitize(full);
  assert.ok(JSON.stringify(out).length * 4 / 3 < 120000);
  assert.equal(out.pod_n, 1e6); assert.equal(Object.keys(out.b).length, 17);
});

test('소스 규칙: 38-oppod-logic.js 에 Math.random · Date · 시계 호출이 없다, module.exports 가 있다', () => {
  const src = readFileSync(SRC('38-oppod-logic.js'), 'utf8');
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.ok(!/Math\.random/.test(code)); assert.ok(!/\bDate\b/.test(code)); assert.ok(!/performance\.now/.test(code));
  assert.ok(!/\bdocument\b/.test(code) && !/\bwindow\.(?!SZF)/.test(code.replace(/typeof window !== 'undefined'\) \? window/g, '')));
  assert.ok(/module\.exports/.test(src));
  // step 은 sqrt·sin 을 쓰지 않는다(B3.1) — step 함수 본문만 본다
  const m = code.match(/function step\([\s\S]*?\n  \}\n/); assert.ok(m, 'step 본문'); assert.ok(!/Math\.(sqrt|sin|cos|pow|exp|log)/.test(m[0]));
});

/* ═════════════════════════ 저장 거래 ═════════════════════════ */
test('card-shape: pod.card 가 7.2절 모양이고 view·card·start 는 저장을 쓰지 않는다', () => {
  const { Z, st } = boot(); withColony(Z);
  const raw = st.get('szf_save'), rev = Z.save.get().rev;
  const c = Z.outpostOps.pod.card('m01', clock);
  assert.deepEqual(c, { play: 'pod', state: 'ready', fresh: true, isNew: true, n: 3, m: 3, stars: null, hint: ['aly', 'prp', 'dat'] });
  const v = Z.outpostOps.pod.view('m01');
  assert.deepEqual(Object.keys(v).sort(), ['assist', 'bw', 'canReward', 'cargo', 'kitOk', 'left', 'n', 'practice', 'seed', 'streak', 'tu', 'world'].sort());
  assert.equal(v.left, 3); assert.equal(v.n, 0); assert.equal(v.seed, PP.seedOf(0)); assert.equal(v.assist, 0); assert.equal(v.tu, false); assert.equal(v.canReward, true); assert.equal(v.kitOk, true);
  assert.equal(v.world.id, 'm01'); assert.equal(v.bw, 0);
  const s = Z.outpostOps.pod.start('m01');
  assert.deepEqual(Object.keys(s).sort(), ['assist', 'bw', 'cargo', 'left', 'n', 'ok', 'practice', 'seed', 'tu', 'world'].sort());
  assert.equal(s.ok, true); assert.equal(s.left, 3);
  assert.equal(Z.outpostOps.pod.view('nope'), null); assert.equal(Z.outpostOps.pod.card('nope'), null); assert.deepEqual(Z.outpostOps.pod.start('nope'), { ok: false, why: 'none' });
  assert.equal(Z.outpostOps.pod.card(null), null);
  assert.equal(st.get('szf_save'), raw); assert.equal(Z.save.get().rev, rev);
  // board 가 이 카드를 모은다
  const b = Z.outpostOps.board(clock);
  assert.equal(b.cards.pod.play, 'pod'); assert.equal(b.fresh.pod, true);
});

test('card 상태: ready(3) → doing(1~2) → wait(0), fresh 는 오늘 pod_dn==0, 날이 바뀌면 되돌아온다, wait 은 힌트 없음', () => {
  const { Z } = boot(); withColony(Z);
  const O = Z.outpostOps.pod;
  assert.equal(O.done('m01', perfectRes(Z, 'm01')).ok, true);
  let c = O.card('m01', clock); assert.equal(c.state, 'doing'); assert.equal(c.n, 2); assert.equal(c.fresh, false); assert.equal(c.isNew, false);
  O.done('m01', bonkRes(Z, 'm01')); c = O.card('m01', clock); assert.equal(c.n, 1); assert.equal(c.state, 'doing');
  O.done('m01', bonkRes(Z, 'm01')); c = O.card('m01', clock);
  assert.equal(c.state, 'wait'); assert.equal(c.n, 0); assert.deepEqual(c.hint, []); assert.equal(c.fresh, false);
  c = O.card('m01', clock + DAY); assert.equal(c.state, 'ready'); assert.equal(c.fresh, true); assert.equal(c.n, 3);
  assert.equal(O.card('m01', Date.UTC(2026, 11, 13, 0, 0, 0)).state, 'ready'); assert.equal(O.card('m01', Date.UTC(2026, 11, 12, 23, 59, 59, 999)).state, 'wait');
});

test('ops.done: 완벽 정산 — 지급·pod_* 갱신·키트·이벤트, 바뀐 키는 pod 키·pk_d·kit·tut·res 뿐, 개척지 b 불변(물식량 짐 제외)', () => {
  const { Z, st } = boot(); withColony(Z);
  const O = Z.outpostOps.pod;
  // 마른 짐(합금·추진제)이 나오는 n 을 고른다
  const pick = (kind) => { for (let n = 0; n < 99; n++) if (PP.cargo(PP.seedOf(n), 2).kind === kind) return n; };
  Z.save.commit((s) => { s.bs.pod_n = pick('aly'); });
  const s0 = JSON.parse(J(Z.save.get())); const evs = []; Z.on('outpost', (e) => evs.push(e));
  const res = perfectRes(Z, 'm01');
  const r = O.done('m01', res);
  assert.equal(r.ok, true); assert.equal(r.grade, 2); assert.equal(r.left, 2); assert.equal(r.assist, 0);
  assert.deepEqual(Object.keys(r.got).sort(), ['aly', 'dat', 'food', 'kit', 'kitToAly', 'prp', 'water']);
  assert.equal(r.got.aly, Math.floor(10 * 1.5)); assert.equal(r.got.dat, 2); assert.equal(r.got.kit, 1); assert.equal(r.got.kitToAly, false);
  assert.ok(r.stats.vy > 0 && r.stats.fuelLeft > 0 && r.stats.dx >= 0);
  const s1 = Z.save.get();
  assert.equal(s1.rev, s0.rev + 1, 'commit 한 번');
  assert.equal(s1.res.aly - s0.res.aly, r.got.aly); assert.equal(s1.res.dat - s0.res.dat, 2); assert.equal(s1.res.prp - s0.res.prp, 0);
  assert.equal(s1.bs.kit, Math.min(6, s0.bs.kit + 1)); assert.equal(s1.bs.pk_d, D0);
  assert.deepEqual(POD_KEYS.map((k) => s1.bs[k]), [s0.bs.pod_n + 1, D0, 1, D0, 2, 0, 1]);
  assert.equal(J(s1.bs.b), J(s0.bs.b), '마른 짐은 개척지 b 불변');
  const changed = Object.keys(s1.bs).filter((k) => J(s1.bs[k]) !== J(s0.bs[k])).sort();
  assert.deepEqual(changed.filter((k) => !POD_KEYS.includes(k)).sort(), ['kit', 'pk_d']);
  assert.deepEqual(evs, [{ id: 'm01', kind: 'pod' }]);
  // 추진제 짐
  Z.save.commit((x) => { x.bs.pod_n = pick('prp'); });
  const p0 = Z.save.get().res.prp; const rp = O.done('m01', perfectRes(Z, 'm01'));
  assert.equal(rp.ok, true); assert.equal(Z.save.get().res.prp - p0, Math.floor(8 * 1.5)); assert.equal(rp.got.prp, 12);
  // 키트는 방금 받았다(간격 안 참) → 완벽이어도 키트도, 합금 대신도 없다 — 짐 ×1.5 와 자료뿐
  assert.equal(rp.got.kit, 0); assert.equal(rp.got.kitToAly, false); assert.equal(rp.got.aly, 0);
});

test('kit-gate: 줄 차례인데 문이 닫혀 키트를 못 주면 합금 +15 로 대신하고 그 날로 간격이 소비된다 · 키트를 주면 pk_d·pod_kd 가 오늘 · 3일에 1개', () => {
  const { Z } = boot(); withColony(Z);
  const O = Z.outpostOps.pod;
  const nonWet = () => { for (let n = Z.save.get().bs.pod_n; n < 999; n++) if (PP.cargo(PP.seedOf(n), 2).kind !== 'wet') return n; };
  const setN = () => Z.save.commit((s) => { s.bs.pod_n = nonWet(); });
  Z.save.commit((s) => { s.bs.pk_d = D0; });                                        // 다른 놀이가 오늘 키트를 줬다
  setN(); const kit0 = Z.save.get().bs.kit; const aly0 = Z.save.get().res.aly;
  let r = O.done('m01', perfectRes(Z, 'm01'));
  assert.equal(r.got.kit, 0); assert.equal(r.got.kitToAly, true); assert.equal(Z.save.get().bs.kit, kit0);
  assert.ok(r.got.aly >= 15); assert.equal(Z.save.get().res.aly - aly0, r.got.aly); assert.equal(Z.save.get().bs.pod_kd, D0, '합금으로 대신 줬으면 간격은 키트처럼 소비된다');
  // 다음 날: 간격 안 참 → 키트도 합금 대신도 없다. 사흘째(D0+3): 줄 차례, 문은 열려 있다 → 키트, pk_d·pod_kd = 오늘
  [1, 2].forEach((d) => {
    clock = T0 + d * DAY; setN();
    const k = Z.save.get().bs.kit; r = O.done('m01', perfectRes(Z, 'm01'));
    assert.equal(r.got.kit, 0, 'day +' + d); assert.equal(r.got.kitToAly, false, 'day +' + d); assert.equal(Z.save.get().bs.kit, k);
  });
  clock = T0 + 3 * DAY; setN();
  r = O.done('m01', perfectRes(Z, 'm01'));
  assert.equal(r.got.kit, 1); assert.equal(Z.save.get().bs.pk_d, D0 + 3); assert.equal(Z.save.get().bs.pod_kd, D0 + 3); assert.equal(Z.save.get().bs.kit, Math.min(6, kit0 + 1));
  // 재고 6 이면 키트 대신 합금(줄 차례인 D0+6)
  clock = T0 + 6 * DAY; setN(); Z.save.commit((s) => { s.bs.kit = 6; });
  r = O.done('m01', perfectRes(Z, 'm01')); assert.equal(r.got.kit, 0); assert.equal(r.got.kitToAly, true); assert.equal(Z.save.get().bs.kit, 6); assert.equal(Z.save.get().bs.pod_kd, D0 + 6);
});

test('합금 대신(경제 상한): 문이 닫힌 날 완벽 3번 = +15 정확히 한 번 · 다음 이틀 없음 · 사흘째 다시 · 레벨별 하루 합금 최대', () => {
  [1, 5].forEach((lv) => {
    const { Z } = boot(); withColony(Z); Z.save.commit((s) => { s.col[0].lv = lv; });
    const O = Z.outpostOps.pod;
    const aly = (n) => { for (let k = n; k < 999; k++) if (PP.cargo(PP.seedOf(k), lv).kind === 'aly') return k; };
    const dayRun = (d, closed) => {
      clock = T0 + d * DAY;
      if (closed) Z.save.commit((s) => { s.bs.pk_d = D0 + d; });                 // 오늘 다른 놀이가 키트를 이미 줬다
      let swaps = 0, aly0 = Z.save.get().res.aly;
      for (let i = 0; i < 3; i++) {
        Z.save.commit((s) => { s.bs.pod_n = aly(s.bs.pod_n); s.bs.pod_tu = 1; });  // 연습 비행 면제 · 합금 짐만 골라 최대치를 잰다
        const r = O.done('m01', perfectRes(Z, 'm01'));
        assert.equal(r.ok, true); if (r.got.kitToAly) swaps++;
      }
      return { swaps, aly: Z.save.get().res.aly - aly0 };
    };
    const per = Math.floor((8 + lv) * 1.5);
    let d = dayRun(0, true); assert.equal(d.swaps, 1, 'lv' + lv + ' day0'); assert.equal(d.aly, 3 * per + 15);
    d = dayRun(1, true); assert.equal(d.swaps, 0, 'day1'); assert.equal(d.aly, 3 * per);
    d = dayRun(2, true); assert.equal(d.swaps, 0, 'day2'); assert.equal(d.aly, 3 * per);
    d = dayRun(3, true); assert.equal(d.swaps, 1, 'day3 다시 줄 차례'); assert.equal(d.aly, 3 * per + 15);
    // 문이 열린 날의 완벽 3번: 키트 한 번 + 합금 대신 0번(간격 소비는 키트가)
    d = dayRun(6, false); assert.equal(d.swaps, 0); assert.equal(d.aly, 3 * per); assert.equal(Z.save.get().bs.pod_kd, D0 + 6);
  });
});

test('cues 3단: 신호는 grade 가 주는 것보다 더 약속하지 않는다 (금빛 없음 · 초록 없음)', () => {
  ['m23', 'm01', 'm24'].forEach((id) => {
    for (let n = 0; n < 60; n++) {
      const ps = PP.make(PP.seedOf(n), id, 3); const r = rng(n + 7);
      for (let k = 0; k < 40; k++) {
        Object.assign(ps, { x: 180 + (r() - .5) * 90, vx: (r() - .5) * 50, vy: r() * 45, y: r() * 200 });
        const c = PP.cues(ps), g = PP.grade(ps, 3);
        assert.equal(c.gold, false); assert.notEqual(c.vy, 'g'); assert.notEqual(c.vx, 'g');
        assert.ok(g.g < 2);
        const c2 = PP.cues(Object.assign({}, ps, { assist: 1 }));              // 1단은 그대로 약속할 수 있다
        if (c2.vy === 'g' && c2.vx === 'g' && c2.gold) assert.equal(PP.grade(Object.assign({}, ps, { assist: 1 }), 1).g, 2);
      }
    }
  });
});

test('물·식량 짐: 창고가 물·식량 둘 다 가득이면 그 포드는 합금 상자 — view 가 미리 알리고 land 도 같다 · 한쪽이라도 자리가 있으면 물·식량 그대로', () => {
  const { Z } = boot(); withColony(Z);
  const O = Z.outpostOps.pod;
  const wet = () => { for (let n = Z.save.get().bs.pod_n; n < 9999; n++) if (PP.cargo(PP.seedOf(n), 2).kind === 'wet') return n; };
  const sd = globalThis.SZFO.steady(Z.save.get().bs.b.m01, Z.outpostOps.view('m01').env, clock);
  Z.save.commit((s) => { s.bs.pod_n = wet(); s.bs.pod_tu = 1; s.bs.b.m01.w = sd.water.cap; s.bs.b.m01.f = sd.food.cap - 1; });   // 식량이 조금 비어 있다
  assert.equal(O.view('m01').cargo.kind, 'wet'); assert.equal(O.start('m01').cargo.kind, 'wet');
  Z.save.commit((s) => { s.bs.b.m01.f = sd.food.cap; });
  const v = O.view('m01'); assert.equal(v.cargo.kind, 'aly'); assert.equal(v.cargo.amt, 8 + 2); assert.equal(O.start('m01').cargo.kind, 'aly');
  assert.equal(PP.view(Z.save.get().bs, Z.outpostOps.view('m01').env, clock).cargo.kind, 'wet', '창고를 안 주면 순수 함수는 물·식량 그대로(모름)');
  const a0 = Z.save.get().res.aly, b0 = J(Z.save.get().bs.b);
  const r = O.done('m01', perfectRes(Z, 'm01'));
  assert.equal(r.ok, true); assert.equal(r.cargo, 'aly'); assert.equal(r.got.water, 0); assert.equal(r.got.food, 0);
  assert.equal(r.got.aly, Math.floor(10 * 1.5) + (r.got.kitToAly ? 15 : 0)); assert.equal(Z.save.get().res.aly - a0, r.got.aly); assert.equal(J(Z.save.get().bs.b), b0);
  // 물·식량이 들어갔을 땐 land 가 wet 을 돌려준다
  Z.save.commit((s) => { s.bs.pod_n = wet(); s.bs.b.m01.w = 5; s.bs.b.m01.f = 3; });
  const r2 = O.done('m01', perfectRes(Z, 'm01')); assert.equal(r2.cargo, 'wet'); assert.ok(r2.got.water > 0);
});

test('timedOut: 2400틱 안 닿은 비행만 참 (화면이 규칙 상수를 복사하지 않는다)', () => {
  const ps = PP.make(1, 'm01', 0);
  assert.equal(PP.timedOut(ps), false); ps.tick = PP.TABLE.maxTicks - 1; assert.equal(PP.timedOut(ps), false);
  ps.tick = PP.TABLE.maxTicks; assert.equal(PP.timedOut(ps), true); ps.done = true; assert.equal(PP.timedOut(ps), false); assert.equal(PP.timedOut(null), false);
});

test('ops.done: 부드러움·쿵·자동 정산과 도우미 연속 쿵(pod_st)', () => {
  const { Z } = boot(); withColony(Z);
  const O = Z.outpostOps.pod;
  const bs = () => Z.save.get().bs;
  // 첫 판은 연습: 부드러움으로 pod_tu=1
  let r = O.done('m01', softRes(Z, 'm01'));
  assert.equal(r.ok, true); assert.equal(r.grade, 1); assert.equal(r.got.dat, 1); assert.equal(r.got.kit, 0); assert.equal(bs().pod_tu, 1); assert.equal(bs().pod_st, 0);
  Z.save.commit((s) => { s.bs.pod_dn = 0; s.bs.pod_dd = 0; });
  // 쿵 두 번 → pod_st 2 → 도우미 1단
  r = O.done('m01', bonkRes(Z, 'm01')); assert.equal(r.ok, true); assert.equal(r.grade, 0); assert.equal(r.got.dat, 0); assert.equal(bs().pod_st, 1);
  r = O.done('m01', bonkRes(Z, 'm01')); assert.equal(bs().pod_st, 2); assert.equal(Z.outpostOps.pod.view('m01').assist, 1);
  // 자동: pod_st 불변, 자료·키트 0, 짐은 쿵 몫
  const a0 = Z.save.get().res.aly;
  r = O.done('m01', autoRes(Z, 'm01'));
  assert.equal(r.ok, true); assert.equal(r.grade, 'auto'); assert.equal(r.got.dat, 0); assert.equal(r.got.kit, 0); assert.equal(bs().pod_st, 2); assert.equal(bs().pod_dn, 3);
  assert.equal(r.assist, 1);
  // 부드러움이면 연속이 0 으로
  clock = T0 + DAY;
  r = O.done('m01', softRes(Z, 'm01')); assert.equal(r.grade, 1); assert.equal(bs().pod_st, 0); assert.ok(Z.save.get().res.aly >= a0);
  // pod_st 상한 9
  clock = T0 + 2 * DAY; Z.save.commit((s) => { s.bs.pod_st = 9; }); O.done('m01', { n: Z.save.get().bs.pod_n, log: null, auto: false }); assert.equal(bs().pod_st, 9);   // 3단 안전망은 빈 입력도 살리므로 로그 없음(=쿵)으로 상한을 본다
  assert.equal(Z.outpostOps.pod.view('m01').assist, 3);
});

test('ops.done 로그: 형식 위반·정렬 위반·접지 못 함 → 쿵. 클라가 보낸 등급은 무시', () => {
  const { Z } = boot(); withColony(Z);
  Z.save.commit((s) => { s.bs.pod_tu = 1; });
  const O = Z.outpostOps.pod;
  const bads = [undefined, null, 'x', [[5, 1, 0], [4, 0, 0]], [[0, 3, 0]], [[0, 1, 99]], [[-1, 1, 0]], { length: 3 }];
  bads.forEach((l) => {
    const n = Z.save.get().bs.pod_n;
    if (Z.save.get().bs.pod_dn >= 3) Z.save.commit((s) => { s.bs.pod_dn = 0; });
    const r = O.done('m01', { n, log: l, auto: false, g: 2, grade: 2 });
    assert.equal(r.ok, true, J(l)); assert.equal(r.grade, 0, J(l)); assert.equal(r.got.dat, 0);
  });
  // 올바른 완벽 로그에 g:0 을 붙여도 완벽 (연속 쿵으로 켜진 도우미는 끈다 — 3단은 완벽이 안 나온다)
  Z.save.commit((s) => { s.bs.pod_dn = 0; s.bs.pod_st = 0; });
  const res = perfectRes(Z, 'm01'); res.grade = 0; res.g = 0;
  assert.equal(O.done('m01', res).grade, 2);
  // 다른 포드의 완벽 로그를 가져와도(씨앗이 다르다) 같은 등급이 보장되지 않는다 — 재생 결과만 쓴다
  Z.save.commit((s) => { s.bs.pod_dn = 0; });
  const v = O.view('m01'), other = autoFlight(P(), PP.seedOf(v.n + 50), 'm01', v.assist);
  const rr = O.done('m01', { n: v.n, log: other.log, auto: false });
  assert.equal(rr.grade, PP.replay(v.seed, 'm01', v.assist, other.log).g);
  // 인자가 이상하면 none
  assert.deepEqual(O.done('m01', null), { ok: false, why: 'none' });
  assert.deepEqual(O.done('nope', { n: 0, log: [] }), { ok: false, why: 'none' });
});

test('ops.done 원자성: 같은 n 두 번 → stale, 지급 두 번 안 됨 · 상한 → day · 실패하면 저장 바이트 불변', () => {
  const { Z, st } = boot(); withColony(Z);
  const O = Z.outpostOps.pod;
  const res = perfectRes(Z, 'm01');
  const r1 = O.done('m01', res);
  assert.equal(r1.ok, true);
  const raw = st.get('szf_save'), rev = Z.save.get().rev;
  assert.deepEqual(O.done('m01', res), { ok: false, why: 'stale' });                // 더블탭·다른 탭
  assert.equal(st.get('szf_save'), raw); assert.equal(Z.save.get().rev, rev);
  O.done('m01', bonkRes(Z, 'm01')); O.done('m01', bonkRes(Z, 'm01'));
  assert.equal(Z.save.get().bs.pod_dn, 3);
  const raw2 = st.get('szf_save');
  assert.deepEqual(O.done('m01', bonkRes(Z, 'm01')), { ok: false, why: 'day' });
  assert.equal(st.get('szf_save'), raw2);
  assert.deepEqual(O.start('m01'), { ok: false, why: 'day' });
  // 시계가 유효하지 않으면 day
  const prev = clock; clock = NaN;
  assert.deepEqual(O.done('m01', { n: Z.save.get().bs.pod_n, log: [] }), { ok: false, why: 'day' });
  clock = prev;
  // 경계: 00:00:00.000 에 풀린다
  clock = Date.UTC(2026, 11, 13, 0, 0, 0, 0);
  assert.equal(O.start('m01').ok, true); assert.equal(O.done('m01', bonkRes(Z, 'm01')).ok, true);
  // v>V 저장: none, 바이트 불변
  Z.save.commit((s) => { s.bs = { v: 4, pod_n: 3, b: {} }; });
  const raw3 = st.get('szf_save');
  assert.deepEqual(O.done('m01', { n: 3, log: [] }), { ok: false, why: 'none' }); assert.equal(st.get('szf_save'), raw3);
  assert.equal(O.view('m01'), null); assert.equal(O.card('m01'), null);
});

test('연습 비행: pod_tu=0 의 쿵은 아무것도 쓰지 않는다(retry:true, rev 불변) · 부드러움·자동은 정산하고 pod_tu=1', () => {
  const { Z, st } = boot(); withColony(Z);
  const O = Z.outpostOps.pod;
  const raw = st.get('szf_save'), rev = Z.save.get().rev; const evs = []; Z.on('outpost', (e) => evs.push(e));
  const r = O.done('m01', bonkRes(Z, 'm01'));
  assert.equal(r.ok, true); assert.equal(r.retry, true); assert.equal(r.grade, 0); assert.ok(r.stats);
  assert.equal(st.get('szf_save'), raw); assert.equal(Z.save.get().rev, rev); assert.equal(Z.save.get().bs.pod_n, 0); assert.equal(Z.save.get().bs.pod_dn, 0); assert.equal(evs.length, 0);
  // 같은 포드를 다시: 같은 씨앗·같은 시작
  assert.equal(O.view('m01').seed, PP.seedOf(0));
  // 여러 번 쿵이어도 횟수 제한 없음
  for (let i = 0; i < 5; i++) assert.equal(O.done('m01', bonkRes(Z, 'm01')).retry, true);
  assert.equal(Z.save.get().rev, rev);
  // 자동 착륙은 정상 정산
  const a = O.done('m01', autoRes(Z, 'm01'));
  assert.equal(a.ok, true); assert.equal(a.grade, 'auto'); assert.equal(Z.save.get().bs.pod_tu, 1); assert.equal(Z.save.get().bs.pod_n, 1); assert.equal(evs.length, 1);
  // 부드러움이 정산하는 경로는 위 'ops.done: 부드러움…' 시험이 본다. 연습 뒤의 쿵은 정산된다
  const k = O.done('m01', bonkRes(Z, 'm01')); assert.equal(k.retry, undefined); assert.equal(k.grade, 0); assert.equal(Z.save.get().bs.pod_n, 2);
});

test('새로고침: 저장을 다시 읽어도 pod_n·씨앗 불변, 착륙 뒤 읽으면 다음 씨앗', () => {
  const st = mkStore();
  const { Z } = boot({}, st); clock = T0; Z.save.reset(); withColony(Z);
  const s0 = Z.outpostOps.pod.start('m01');
  const { Z: Z2 } = boot({}, st);
  const s1 = Z2.outpostOps.pod.start('m01');
  assert.equal(J(s1), J(s0)); assert.equal(s1.n, 0);
  assert.equal(Z2.outpostOps.pod.done('m01', autoRes(Z2, 'm01')).ok, true);
  const { Z: Z3 } = boot({}, st);
  const s2 = Z3.outpostOps.pod.start('m01');
  assert.equal(s2.n, 1); assert.equal(s2.seed, PP.seedOf(1)); assert.equal(s2.left, 2); assert.notEqual(s2.seed, s0.seed);
});

test('물·식량 짐: 창고 상한까지만 들어가고 가득이면 0', () => {
  const { Z } = boot(); withColony(Z);
  const O = Z.outpostOps.pod;
  const wet = () => { for (let n = Z.save.get().bs.pod_n; n < 9999; n++) if (PP.cargo(PP.seedOf(n), 2).kind === 'wet') return n; };
  Z.save.commit((s) => { s.bs.pod_n = wet(); s.bs.pod_tu = 1; s.bs.b.m01.w = 5; s.bs.b.m01.f = 3; });
  const v = O.view('m01'); assert.equal(v.cargo.kind, 'wet');
  const sd = globalThis.SZFO.steady(Z.save.get().bs.b.m01, Z.outpostOps.view('m01').env, clock);
  const w0 = Z.save.get().bs.b.m01.w, f0 = Z.save.get().bs.b.m01.f;
  const r = O.done('m01', perfectRes(Z, 'm01'));
  assert.equal(r.ok, true); assert.equal(r.got.aly, r.got.kitToAly ? 15 : 0);
  const b = Z.save.get().bs.b.m01;
  const capW = sd.water.cap, capF = sd.food.cap;
  assert.equal(r.got.water, Math.min(30, capW - w0)); assert.equal(r.got.food, Math.min(9, capF - f0));
  assert.ok(b.w <= capW + 1e-9 && b.f <= capF + 1e-9);
  assert.ok(Math.abs((b.w - w0) - r.got.water) < 1e-6 && Math.abs((b.f - f0) - r.got.food) < 1e-6);
  // 가득 차 있으면 이 포드는 합금 상자를 싣는다 — 개척지 b 는 바뀌지 않고 물·식량 0
  Z.save.commit((s) => { s.bs.pod_n = wet(); s.bs.pod_dn = 0; s.bs.b.m01.w = capW; s.bs.b.m01.f = capF; });
  const bb = J(Z.save.get().bs.b);
  const r2 = O.done('m01', autoRes(Z, 'm01'));
  assert.equal(r2.ok, true); assert.equal(r2.got.water, 0); assert.equal(r2.got.food, 0); assert.equal(r2.cargo, 'aly'); assert.equal(r2.got.aly, 10); assert.equal(J(Z.save.get().bs.b), bb);
});

test('전쟁 페이지(22·36·37·38 없음): pod_* 값이 커밋을 지나도 bs 가 바이트 그대로', () => {
  const st = mkStore();
  const { Z } = boot({}, st); clock = T0; Z.save.reset(); withColony(Z);
  const keys = { pk_d: D0, pod_n: 77, pod_d: D0, pod_dn: 2, pod_kd: D0 - 1, pod_dd: 1, pod_st: 3, pod_tu: 1 };
  Z.save.commit((s) => { s.bs = Object.assign({}, s.bs, keys); });
  const bsRaw = J(Z.save.get().bs);
  const { Z: W } = boot({ outpost: false }, st);
  assert.equal(W.SZFO, undefined); assert.equal(W.outpostOps, undefined);
  assert.equal(J(W.save.get().bs), bsRaw);
  W.save.commit((s) => { s.war.seen = 3; }); W.save.commit((s) => { s.stats.flights += 1; s.res.dat += 2; });
  assert.equal(J(JSON.parse(st.get('szf_save')).bs), bsRaw);
  Object.keys(keys).forEach((k) => assert.equal(W.save.get().bs[k], keys[k], k));
  // 38 이 없는 허브(옛 캐시 페이지): 22·36·37 만 있어도 값이 그대로
  const { Z: H } = boot({ pod: false }, st);
  assert.equal(H.outpostOps.pod, undefined); assert.equal(globalThis.SZFO.pod, undefined);
  Object.keys(keys).forEach((k) => assert.equal(H.save.get().bs[k], keys[k], k));
  assert.equal(J(H.save.get().bs), bsRaw);
});

test('17곳 전부에서 거래가 돈다: 모든 사이트에서 start·done 이 성공하고 중력이 view 에 맞게 실린다', () => {
  IDS.forEach((id) => {
    const { Z } = boot(); withColony(Z, id);
    const v = Z.outpostOps.pod.view(id);
    assert.equal(v.world.id, id); assert.equal(v.world.ga, PP.world(id).ga);
    const r = Z.outpostOps.pod.done(id, perfectRes(Z, id));
    assert.equal(r.ok, true, id); assert.equal(r.grade, 2, id);
  });
});

/* ═════════════════════════ 정밀 노즐(연구 jet) — OUTPOST_LAB.md 3.4 ═════════════════════════ */
const jetOt = (lv) => globalThis.SZFO.research.set(0, 'jet', lv);
// 연료가 다하면 떨어지는 '정지 비행'을 연료 배율 fm 으로 굴려 로그를 기록한다(연료에 결과가 달린다)
function hoverLog(seed, id, assist, fm) {
  const ps = PP.make(seed, id, assist, fm); const rec = PP.recorder();
  while (!ps.done && ps.tick < 2400) { const thr = ps.vy > 0 ? 1 : 0; const e = rec.feed(ps.tick, thr, 0); PP.step(ps, e.thr, e.side8); }
  return { ps, log: rec.log };
}

test('노즐 0단계: make 넷째 인자 없음 = 1 = undefined 와 바이트 동일, fuelMul(bs) 는 ot 없음·jet 0 모두 1', () => {
  for (let k = 0; k < 60; k++) {
    const id = IDS[k % IDS.length], seed = PP.seedOf(k), as = k % 4;
    const a = J(PP.make(seed, id, as)), b = J(PP.make(seed, id, as, 1)), c = J(PP.make(seed, id, as, undefined));
    assert.equal(a, b); assert.equal(a, c);
  }
  assert.equal(PP.fuelMul({}), 1); assert.equal(PP.fuelMul({ ot: 0 }), 1); assert.equal(PP.fuelMul(null), 1);
  assert.equal(PP.fuelMul({ ot: globalThis.SZFO.research.set(globalThis.SZFO.research.set(0, 'cell', 3), 'mold', 2) }), 1, '다른 연구는 연료와 무관');
  // 같은 로그의 재생도 4번째 인자 유무와 무관
  const f = autoFlight(PP, PP.seedOf(5), 'm08', 0);
  assert.equal(J(PP.replay(PP.seedOf(5), 'm08', 0, f.log)), J(PP.replay(PP.seedOf(5), 'm08', 0, f.log, 1)));
});

test('노즐 1·2단: 시작 연료 100×(1+0.1·단계), 도움 단계와 곱, 연료 이외 칸은 그대로', () => {
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + ' vs ' + b);
  assert.equal(PP.fuelMul({ ot: jetOt(1) }), 1.1); near(PP.fuelMul({ ot: jetOt(2) }), 1.2);
  const seed = PP.seedOf(3);
  near(PP.make(seed, 'm01', 0, PP.fuelMul({ ot: jetOt(1) })).fuel, 110);
  near(PP.make(seed, 'm01', 0, PP.fuelMul({ ot: jetOt(2) })).fuel0, 120);
  near(PP.make(seed, 'm01', 1, 1.2).fuel, 100 * 1.2 * 1.2);       // 도움 1단 ×1.2 와 곱
  near(PP.make(seed, 'm01', 3, 1.1).fuel0, 100 * 1.2 * 1.1);
  const a = PP.make(seed, 'm01', 0), b = PP.make(seed, 'm01', 0, 1.2);
  assert.equal(J(Object.assign({}, a, { fuel: 0, fuel0: 0 })), J(Object.assign({}, b, { fuel: 0, fuel0: 0 })));
});

test('노즐: 연료가 많으면 정지 비행이 더 오래 간다, replay 는 4번째 인자의 연료로 같은 궤적을 다시 만든다', () => {
  const seed = PP.seedOf(7), id = 'm01';
  const h1 = hoverLog(seed, id, 0, 1), h2 = hoverLog(seed, id, 0, 1.2);
  assert.ok(h2.ps.tick > h1.ps.tick, h1.ps.tick + ' → ' + h2.ps.tick);
  const r2 = PP.replay(seed, id, 0, h2.log, 1.2);
  assert.equal(r2.ok, true); assert.equal(r2.ticks, h2.ps.tick); assert.equal(r2.vy, PP.grade(h2.ps, 0).vy);
  const r1 = PP.replay(seed, id, 0, h2.log);              // 노즐 없이 재생하면 연료가 먼저 끝난다
  assert.equal(r1.ok, true); assert.ok(r1.ticks < r2.ticks);
});

test('노즐: fuelMul(bs) 가 저장의 노즐 단계를 읽고, land 의 권위 재생이 저장의 노즐 단계로 같은 연료를 쓴다', () => {
  const id = 'm01', seed0 = PP.seedOf(0);
  const run = (lv) => {
    const { Z } = boot(); withColony(Z, id);
    Z.save.commit((s) => { s.bs.pod_tu = 1; if (lv) s.bs.ot = jetOt(lv); });
    const O = Z.outpostOps.pod;
    const v = O.view(id), st = O.start(id);
    const fm = PP.fuelMul(Z.save.get().bs); assert.equal(fm, 1 + 0.1 * lv);
    const h = hoverLog(v.seed, id, v.assist, fm);
    const exp = PP.replay(v.seed, id, v.assist, h.log, fm);
    const r = O.done(id, { n: v.n, log: h.log, auto: false });
    assert.equal(r.ok, true);
    assert.equal(r.stats.vy, exp.vy); assert.equal(r.stats.dx, exp.dx); assert.equal(r.stats.fuelLeft, exp.fuelLeft);
    return { r, ticks: exp.ticks };
  };
  const r0 = run(0), r2 = run(2);
  assert.ok(r2.ticks > r0.ticks, '노즐 2단은 더 오래 뜬다');
  assert.equal(PP.seedOf(0), seed0);
  // 노즐 0: 저장에 ot 가 없어도 view 의 fuelMul 은 1
  const { Z } = boot(); withColony(Z, id);
  assert.equal(Z.save.get().bs.ot, undefined); assert.equal(PP.fuelMul(Z.save.get().bs), 1);
});

test('노즐: 도움 단계와 곱해 land 가 재생한다(pod_st 2 → 도움 1단 × 노즐 2단)', () => {
  const id = 'm01';
  const { Z } = boot(); withColony(Z, id);
  Z.save.commit((s) => { s.bs.pod_tu = 1; s.bs.pod_st = 2; s.bs.ot = jetOt(2); });
  const O = Z.outpostOps.pod, v = O.view(id);
  assert.equal(v.assist, 1);
  const fmv = PP.fuelMul(Z.save.get().bs);
  const ps0 = PP.make(v.seed, id, v.assist, fmv);
  assert.ok(Math.abs(ps0.fuel - 100 * 1.2 * 1.2) < 1e-9);
  const h = hoverLog(v.seed, id, v.assist, fmv);
  const exp = PP.replay(v.seed, id, v.assist, h.log, fmv);
  const r = O.done(id, { n: v.n, log: h.log, auto: false });
  assert.equal(r.ok, true); assert.equal(r.stats.vy, exp.vy); assert.equal(r.stats.fuelLeft, exp.fuelLeft);
});


/* ═════════════════════════ 착륙 신호등 — OUTPOST_YARD.md 3 ═════════════════════════ */
const D1 = () => globalThis.SZFO;
// 지어진 신호등을 허브 옆(3,5)에 둔다. doneMs 가 미래면 공사 중
function addBeacon(Z, id = 'm01', doneMs = 0) {
  Z.save.commit((s) => { s.bs.pod_tu = 1; s.bs.b[id].m.push(['be', 3, 5, doneMs, 0]); });
  assert.ok(Z.save.get().bs.b[id].m.some((m) => m[0] === 'be'), '신호등이 저장에 남아야 한다');
}
// 합금 짐이 나오는 포드 번호를 고른다(합금 칩이 '과녁 합금' 과 섞여 보이게)
const alyN = () => { for (let n = 0; n < 99; n++) if (PP.cargo(PP.seedOf(n), 2).kind === 'aly') return n; };
function bwRun(withBea, res, mut) {
  const { Z } = boot(); withColony(Z);
  if (withBea) addBeacon(Z);
  Z.save.commit((s) => { s.bs.pod_tu = 1; s.bs.pod_n = alyN(); });
  if (mut) mut(Z);
  const a0 = Z.save.get().res.aly;
  const r = Z.outpostOps.pod.done('m01', res(Z));
  return { Z, r, d: Z.save.get().res.aly - a0 };
}
const perfBw = (bw) => (Z) => Object.assign(perfectRes(Z, 'm01'), { bw });

test('POD.bea 표와 ctrOf: 쿵 0 · 자동 0 · 부드러움/완벽 + dx 6 경계 · bw 1 만 · 레벨 1~5 = 3~7', () => {
  assert.deepEqual(PP.TABLE.bea, { ctr: 6, ctrAly: 2, ctrLv: 1 });
  [1, 2, 3, 4, 5].forEach((lv) => { assert.equal(PP.ctrOf(2, 0, 1, lv), 2 + lv); assert.equal(PP.ctrOf(1, 6, 1, lv), 2 + lv); });
  assert.equal(PP.ctrOf(2, 6, 1, 1), 3); assert.equal(PP.ctrOf(2, 6.0001, 1, 1), 0); assert.equal(PP.ctrOf(1, 31.9, 1, 3), 0);
  assert.equal(PP.ctrOf(0, 0, 1, 3), 0, '쿵'); assert.equal(PP.ctrOf('auto', 0, 1, 3), 0, '자동');
  [0, 2, -1, 0.5, '1', true, null, undefined, NaN].forEach((bw) => assert.equal(PP.ctrOf(2, 0, bw, 3), 0, 'bw ' + String(bw)));
  assert.equal(PP.ctrOf(2, NaN, 1, 3), 0); assert.equal(PP.ctrOf(2, undefined, 1, 3), 0);
  assert.equal(PP.ctrOf(2, 0, 1, 0), 3, '레벨 0·모름은 1 로'); assert.equal(PP.ctrOf(2, 0, 1, NaN), 3);
  assert.equal(PP.beaNow(null, {}, 0), 0); assert.equal(PP.beaNow(undefined, undefined, 0), 0);
});

test('cues: opts.bw 가 없으면 지금과 같은 키 · bw 1 이면 ctr(dx <= 6) 만 더해진다', () => {
  const ps = PP.make(PP.seedOf(1), 'm01', 0);
  const base = Object.keys(PP.cues(ps)).sort();
  assert.deepEqual(base, ['danger', 'gold', 'guideY', 'vx', 'vy']);
  assert.deepEqual(Object.keys(PP.cues(ps, { guide: true })).sort(), base);
  [0, 2, '1', true, undefined].forEach((bw) => assert.deepEqual(Object.keys(PP.cues(ps, { bw })).sort(), base));
  const at = (dx) => { const q = PP.make(PP.seedOf(1), 'm01', 0); q.x = 180 + dx; return q; };
  assert.equal(PP.cues(at(0), { bw: 1 }).ctr, true); assert.equal(PP.cues(at(6), { bw: 1 }).ctr, true); assert.equal(PP.cues(at(-6), { bw: 1 }).ctr, true);
  assert.equal(PP.cues(at(6.01), { bw: 1 }).ctr, false); assert.equal(PP.cues(at(-20), { bw: 1 }).ctr, false);
  // ctr 를 빼면 bw 유무와 결과가 같다
  const a = PP.cues(at(3), { bw: 1 }); delete a.ctr; assert.equal(J(a), J(PP.cues(at(3))));
  assert.equal(J(PP.cues(at(3), { guide: true, bw: 1 }).guideY), J(PP.cues(at(3), { guide: true }).guideY));
});

test('17곳: 자동조종 비행은 어느 세계에서도 dx<=6(과녁 안) — ctrOf 가 레벨별 합금을, cues.ctr 이 참을 준다(자동 등급만 0)', () => {
  IDS.forEach((id) => {
    for (let n = 0; n < 40; n++) {
      const f = autoFlight(PP, PP.seedOf(n), id, 0), g = PP.grade(f.ps, 0);
      assert.equal(g.g, 2, id); assert.ok(g.dx <= 6, id + ' dx ' + g.dx);
      assert.equal(PP.ctrOf(g.g, g.dx, 1, 2), 4, id); assert.equal(PP.cues(f.ps, { bw: 1 }).ctr, true, id);
      assert.equal(PP.ctrOf('auto', g.dx, 1, 2), 0);
    }
  });
});

test('view·start 의 bw: 신호등 없음 0 · 일하는 신호등 1 · 공사 중 0 · 완성되면 1 · 땅 기록이 없으면 날것/0', () => {
  const { Z } = boot(); withColony(Z);
  const O = Z.outpostOps.pod;
  assert.equal(O.view('m01').bw, 0); assert.equal(O.start('m01').bw, 0);
  addBeacon(Z, 'm01', clock + 60000);
  assert.equal(O.view('m01').bw, 0, '공사 중'); assert.equal(O.start('m01').bw, 0);
  clock += 60000;
  assert.equal(O.view('m01').bw, 1, '완성'); assert.equal(O.start('m01').bw, 1);
  // 고정 열쇠
  assert.equal(typeof O.view('m01').bw, 'number');
  // 땅 기록이 없으면(base 가 없다) 0
  Z.save.commit((s) => { delete s.bs.b.m01; });
  assert.equal(O.view('m01').bw, 0);
  // 보기·시작은 저장을 쓰지 않는다
  const raw = Z.save.get().rev; O.view('m01'); O.start('m01'); assert.equal(Z.save.get().rev, raw);
});

test('land bw: 화면 1/땅 1 → 과녁 상자 · 1/0 · 0/1 · 이상한 값 → 없음 · got.aly 는 화물 그대로, 저장 합금 = got.aly + got.ctr', () => {
  const lv = 2, ctr = 2 + lv;
  const none = bwRun(false, perfBw(0)), ref = none.r;
  assert.equal(ref.ok, true); assert.equal(ref.grade, 2); assert.equal(ref.got.ctr, undefined);
  assert.deepEqual(Object.keys(ref.got).sort(), ['aly', 'dat', 'food', 'kit', 'kitToAly', 'prp', 'water']);
  const yes = bwRun(true, perfBw(1));
  assert.equal(yes.r.ok, true); assert.equal(yes.r.got.ctr, ctr);
  assert.equal(yes.r.got.aly, ref.got.aly, '화물 상자 값은 그대로'); assert.equal(yes.d, yes.r.got.aly + yes.r.got.ctr); assert.equal(none.d, ref.got.aly);
  assert.deepEqual(Object.keys(yes.r.got).sort(), ['aly', 'ctr', 'dat', 'food', 'kit', 'kitToAly', 'prp', 'water']);
  // 화면이 1 이라고 해도 땅에 신호등이 없으면 없다
  const lie = bwRun(false, perfBw(1)); assert.equal(lie.r.got.ctr, undefined); assert.equal(lie.d, lie.r.got.aly);
  // 땅에 있어도 화면이 0 이면 없다
  const zero = bwRun(true, perfBw(0)); assert.equal(zero.r.got.ctr, undefined); assert.equal(zero.d, zero.r.got.aly);
  // bw 를 아예 안 보내도 없다
  const omit = bwRun(true, (Z) => perfectRes(Z, 'm01')); assert.equal(omit.r.got.ctr, undefined);
  // 이상한 값
  [2, -1, 0.5, '1', true, null, [], {}, NaN].forEach((bw) => { const x = bwRun(true, perfBw(bw)); assert.equal(x.r.ok, true); assert.equal(x.r.got.ctr, undefined, String(bw)); assert.equal(x.d, x.r.got.aly); });
});

test('land bw: 자동은 과녁 없음 · 쿵 없음 · 부드러움은 dx<=6 일 때만 · 완벽이라도 dx>6 이면 없음 · 도움 3단은 dx<=6 이어도 없다(입력 없이 받는 보너스 금지)', () => {
  const autoR = bwRun(true, (Z) => Object.assign(autoRes(Z, 'm01'), { bw: 1 })); assert.equal(autoR.r.grade, 'auto'); assert.equal(autoR.r.got.ctr, undefined);
  const bonk = bwRun(true, (Z) => Object.assign(bonkRes(Z, 'm01'), { bw: 1 })); assert.equal(bonk.r.grade, 0); assert.equal(bonk.r.got.ctr, undefined);
  // 부드러움 + 중앙 / 부드러움 + 중앙 밖 / 완벽 + dx 6~12 를 사람 모형으로 찾는다
  const find = (pred) => {
    for (let n = 0; n < 4000; n++) {
      const { Z } = boot(); withColony(Z); Z.save.commit((s) => { s.bs.pod_tu = 1; s.bs.pod_n = alyN(); });
      const v = Z.outpostOps.pod.view('m01');
      const h = humanFlight(PP, v.seed, 'm01', v.assist, 1 + (n % 3), n + 1), g = PP.grade(h.ps, v.assist);
      if (pred(g)) return { log: h.log, g };
    }
    throw new Error('못 찾음');
  };
  const cases = [
    [(g) => g.g === 1 && g.dx <= 6, true], [(g) => g.g === 1 && g.dx > 6, false], [(g) => g.g === 2 && g.dx > 6, false], [(g) => g.g === 2 && g.dx <= 6, true]
  ];
  cases.forEach(([pred, want]) => {
    const f = find(pred);
    const x = bwRun(true, (Z) => ({ n: Z.outpostOps.pod.view('m01').n, log: f.log, auto: false, bw: 1 }));
    assert.equal(x.r.grade, f.g.g); assert.equal(x.r.got.ctr, want ? 4 : undefined, 'dx ' + f.g.dx + ' g ' + f.g.g);
    assert.equal(x.d, x.r.got.aly + (want ? 4 : 0));
  });
  // 도움 3단: 스스로 내려앉는 단이라 dx<=6 이어도 과녁 상자가 없다(POD-A3-1)
  const { Z } = boot(); withColony(Z); addBeacon(Z);
  Z.save.commit((s) => { s.bs.pod_tu = 1; s.bs.pod_st = 6; s.bs.pod_n = alyN(); });
  const v = Z.outpostOps.pod.view('m01'); assert.equal(v.assist, 3);
  const f = autoFlight(PP, v.seed, 'm01', 3), g = PP.grade(f.ps, 3);
  const r = Z.outpostOps.pod.done('m01', { n: v.n, log: f.log, auto: false, bw: 1 });
  assert.equal(r.ok, true); assert.equal(r.grade, g.g); assert.equal(r.got.ctr, undefined);
});

test('land bw: 비행 중에 공사가 끝나도 화면이 시작에 본 0 으로 판정 · 시작에 1 이었는데 그 사이 치웠으면 없음 · 거짓 1 도 땅이 허락해야', () => {
  const { Z } = boot(); withColony(Z);
  Z.save.commit((s) => { s.bs.pod_tu = 1; s.bs.pod_n = alyN(); });
  addBeacon(Z, 'm01', clock + 20000);                              // 비행 중에 끝난다
  const O = Z.outpostOps.pod, st = O.start('m01'); assert.equal(st.bw, 0);
  const res = perfectRes(Z, 'm01'); clock += 30000;
  assert.equal(O.view('m01').bw, 1, '이제는 완성');
  const r = O.done('m01', Object.assign({}, res, { bw: st.bw }));
  assert.equal(r.ok, true); assert.equal(r.got.ctr, undefined, '시작에 0 이었다 → 이번 판은 과녁 없음');
  // 다음 판은 1 이고 받는다
  Z.save.commit((s) => { s.bs.pod_n = alyN() === s.bs.pod_n ? alyN() + 1 : alyN(); });
  while (PP.cargo(PP.seedOf(Z.save.get().bs.pod_n), 2).kind !== 'aly') Z.save.commit((s) => { s.bs.pod_n++; });
  const st2 = O.start('m01'); assert.equal(st2.bw, 1);
  const r2 = O.done('m01', Object.assign(perfectRes(Z, 'm01'), { bw: st2.bw })); assert.equal(r2.got.ctr, 4);
  // 시작에 1 이었는데 비행 중에 치웠다 → 지금 땅이 허락하지 않으므로 없음
  while (PP.cargo(PP.seedOf(Z.save.get().bs.pod_n), 2).kind !== 'aly') Z.save.commit((s) => { s.bs.pod_n++; });
  const st3 = O.start('m01'); assert.equal(st3.bw, 1);
  const res3 = perfectRes(Z, 'm01');
  Z.save.commit((s) => { s.bs.b.m01.m = s.bs.b.m01.m.filter((m) => m[0] !== 'be'); });
  const r3 = O.done('m01', Object.assign(res3, { bw: 1 })); assert.equal(r3.ok, true); assert.equal(r3.got.ctr, undefined);
});

test('land bw: 과녁 상자는 하루 포드 3대 안에서만(새 상한 없음) · 거래가 바꾸는 키는 그대로 + 합금 · 이벤트 한 번', () => {
  const { Z } = boot(); withColony(Z); addBeacon(Z);
  const O = Z.outpostOps.pod; const evs = []; Z.on('outpost', (e) => evs.push(e));
  Z.save.commit((s) => { s.bs.pod_n = alyN(); });
  const s0 = JSON.parse(J(Z.save.get()));
  const r = O.done('m01', Object.assign(perfectRes(Z, 'm01'), { bw: 1 }));
  assert.equal(r.got.ctr, 4);
  const s1 = Z.save.get();
  const changed = Object.keys(s1.bs).filter((k) => J(s1.bs[k]) !== J(s0.bs[k])).sort();
  assert.deepEqual(changed.filter((k) => !POD_KEYS.includes(k)).sort(), ['kit', 'pk_d'], '새 저장 키 없음');
  assert.equal(s1.res.aly - s0.res.aly, r.got.aly + r.got.ctr); assert.deepEqual(evs, [{ id: 'm01', kind: 'pod' }]);
  [1, 2].forEach(() => { while (PP.cargo(PP.seedOf(Z.save.get().bs.pod_n), 2).kind !== 'aly') Z.save.commit((s) => { s.bs.pod_n++; }); assert.equal(O.done('m01', Object.assign(perfectRes(Z, 'm01'), { bw: 1 })).ok, true); });
  assert.equal(Z.save.get().bs.pod_dn, 3);
  assert.deepEqual(O.done('m01', Object.assign(perfectRes(Z, 'm01'), { bw: 1 })), { ok: false, why: 'day' });
  assert.equal(O.start('m01').ok, false);
});

test('17곳 전부에서 신호등이 있으면 과녁 합금 = 2 + 코어 레벨', () => {
  IDS.forEach((id) => {
    const { Z } = boot(); withColony(Z, id); addBeacon(Z, id);
    Z.save.commit((s) => { s.bs.pod_n = alyN(); });
    const v = Z.outpostOps.pod.view(id); assert.equal(v.bw, 1, id);
    const r = Z.outpostOps.pod.done(id, Object.assign(perfectRes(Z, id), { bw: v.bw }));
    assert.equal(r.ok, true, id); assert.equal(r.got.ctr, 2 + 2, id);
  });
});

test('소스: 38 에 신호등 규칙이 SZFO.yard 가 없으면(전쟁 방·옛 판) 0 으로 접힌다 — beaNow 는 던지지 않는다', () => {
  const saved = globalThis.SZFO.yard;
  try {
    delete globalThis.SZFO.yard; assert.equal(PP.beaNow({ m: [['be', 3, 5, 0, 0]] }, {}, 0), 0);
    globalThis.SZFO.yard = { bea() { throw new Error('x'); } }; assert.equal(PP.beaNow({}, {}, 0), 0);
    globalThis.SZFO.yard = { bea() { return 7; } }; assert.equal(PP.beaNow({}, {}, 0), 0, '1 이 아니면 0');
  } finally { globalThis.SZFO.yard = saved; }
});

test('도움 3단: ctrOf 5번째 인자 · cues.ctr · 아무 입력 없는 비행(빈 로그)은 과녁 상자를 못 받는다 (POD-A3-1)', () => {
  [0, 1, 2].forEach((a) => { assert.equal(PP.ctrOf(2, 0, 1, 2, a), 4, 'assist ' + a); assert.equal(PP.ctrOf(1, 6, 1, 2, a), 4); });
  assert.equal(PP.ctrOf(2, 0, 1, 2, 3), 0); assert.equal(PP.ctrOf(1, 0, 1, 5, 3), 0); assert.equal(PP.ctrOf(2, 0, 1, 2, 9), 0, '이상한 값은 3 으로 눌린다');
  assert.equal(PP.ctrOf(2, 0, 1, 2), 4, '인자를 안 주면 지금과 같다'); assert.equal(PP.ctrOf(2, 0, 1, 2, NaN), 4);
  const at = (a) => { const q = PP.make(PP.seedOf(1), 'm01', a); q.x = 180; return q; };
  [0, 1, 2].forEach((a) => assert.equal(PP.cues(at(a), { bw: 1 }).ctr, true, 'assist ' + a));
  assert.equal(PP.cues(at(3), { bw: 1 }).ctr, false);
  // 빈 로그 재생: 어느 세계·시드에서도 도움 3단은 보너스 0
  const { Z } = boot(); withColony(Z); addBeacon(Z);
  Z.save.commit((s) => { s.bs.pod_tu = 1; s.bs.pod_st = 6; s.bs.pod_n = alyN(); });
  const v = Z.outpostOps.pod.view('m01'); assert.equal(v.assist, 3);
  const r = Z.outpostOps.pod.done('m01', { n: v.n, log: [], auto: false, bw: 1 });
  assert.equal(r.ok, true); assert.equal(r.got === null || r.got.ctr === undefined, true);
  let wouldPay = 0;      // 옛 규칙(도우미 무시)이었다면 입력 없이 받았을 판 수 — 0 이면 이 시험이 아무것도 못 지킨다
  for (let n = 0; n < 60; n++) IDS.forEach((id) => {
    const q = PP.replay(PP.seedOf(n), id, 3, []);
    if (!q.ok) return;
    if (q.g >= 1 && q.dx <= 6) wouldPay++;
    assert.equal(PP.ctrOf(q.g, q.dx, 1, 3, 3), 0, id + ' ' + n);
  });
  assert.ok(wouldPay > 100, '입력 없는 3단 비행이 과녁 안에 닿는 경우가 충분히 있다(' + wouldPay + ')');
});
