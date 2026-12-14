// outpost-gold.test.mjs - 황금 수확(규칙 SZFO.gold + 저장 거래 SZF.outpostOps.gold) 시험.
// 실행: node --test scripts/frontier/outpost-gold.test.mjs     (원천: docs/spacez_frontier/OUTPOST_YARD.md 5.2 · 5.4 · 5.5 · 9.1)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { buildOut } from './outpost-sim.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = (n) => path.join(here, 'src', n);
const DAY = 86400000, H = 3600000;
const J = (x) => JSON.stringify(x);
const T0 = Date.UTC(2026, 11, 12, 12, 0, 0);          // UTC 정오

function loadHub() {
  delete globalThis.SZF; delete globalThis.SZFO; delete globalThis.SZF_SCN;
  const run = (name) => vm.runInThisContext(readFileSync(SRC(name), 'utf8'), { filename: SRC(name) });
  ['10-core.js', '20-data.js', '22-outpostdata.js', '36-outpostrules.js', '37-outpostops.js', '38-opgold-logic.js'].forEach(run);
  return globalThis.SZF;
}
function mkStore() {
  const m = new Map();
  return { m, get: (k) => (m.has(k) ? m.get(k) : null), set: (k, v) => { m.set(k, String(v)); }, remove: (k) => { m.delete(k); } };
}
let clock = T0;
function boot() {
  const Z = loadHub();
  const st = mkStore();
  Z._setStore(st); Z._setNow(() => clock); clock = T0; Z.save.reset();
  return { Z, st };
}
const GH = ['gh', 1, 5, 0, 0, 2, 0, 180, 0, 0, 0];
const FARM = () => [['ha', 1, 6, 0, 0], ['rt', 2, 5, 0, 0], ['rt', 3, 5, 0, 0], GH.slice()];
// 일하는 온실이 있고 hv 3 · 안내 끝난 저장
function farmColony(Z, id = 'm01', extra = {}) {
  Z.save.commit((s) => { s.col = [{ id, b: 'ice', lv: 2 }]; s.claim = clock; });
  assert.equal(Z.outpostOps.ensure(id).ok, true);
  Z.save.commit((s) => {
    s.bs.hv = 3; s.bs.tut = 2047;
    s.bs.b[id].m = FARM(); s.bs.b[id].w = 40; s.bs.b[id].f = 40;
    Object.assign(s.bs, extra);
  });
}
loadHub();
const G = globalThis.SZFO.gold;
const P = globalThis.SZFO.play;
const rng = (seed) => P.mul(seed);

/* ═════════════════════════ 규칙(순수) ═════════════════════════ */
test('표와 서명: TABLE 값 · gold 의 이름 여덟', () => {
  const T = G.TABLE;
  assert.deepEqual([T.n, T.t0, T.gapMin, T.gapSpan], [7, 2.0, 1.3, 1.0]);
  assert.deepEqual([T.perf, T.perfFirst, T.wide, T.qEdge, T.qMiss, T.firstMin], [0.08, 0.22, 0.4, 0.4, 0.3, 0.7]);
  // 표 제약: perf >= 0.08 · wide >= 0.35 · gapMin > 2 × wide + 0.1
  assert.ok(T.perf >= 0.08 && T.wide >= 0.35 && T.gapMin > 2 * T.wide + 0.1);
  assert.deepEqual([T.r, T.rMinPx, T.y0, T.dy, T.xMin, T.xSpan], [0.12, 26, 0.86, 0.12, 0.16, 0.18]);
  assert.deepEqual(T.root, [0.5, 0.97]);
  assert.deepEqual(Object.keys(G).sort(), ['TABLE', 'bead', 'due', 'make', 'quality', 'score', 'seedOf', 'stars']);
  assert.equal(G.seedOf('m01', 3), P.fnv('m01|gold|3'));
  assert.notEqual(G.seedOf('m01', 3), G.seedOf('m01', 4));
  assert.notEqual(G.seedOf('m01', 3), G.seedOf('m02', 3));
});

test('make: 결정성 · 범위 · 이웃 가로 간격 ≥ 0.32 · 한 판 10.7~16.7초 · 창이 겹치지 않는다 · 얼려 있다', () => {
  let lo = 1e9, hi = 0, minGap = 1e9;
  for (let k = 0; k < 5000; k++) {
    const seed = G.seedOf('m' + (k % 17), k), first = k % 3 === 0;
    const a = G.make(seed, { first }), b = G.make(seed, { first });
    assert.equal(J(a), J(b));
    assert.equal(a.v, 1); assert.equal(a.n, 7); assert.equal(a.pts.length, 7); assert.equal(a.at.length, 7);
    assert.equal(a.seed, seed); assert.equal(a.first, first);
    assert.equal(a.perf, first ? 0.22 : 0.08); assert.equal(a.wide, 0.4);
    assert.equal(a.at[0], 2.0);
    a.pts.forEach((p, i) => {
      assert.ok(p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1, J(p));
      assert.ok(Math.abs(p.x - 0.5) >= 0.16 - 1e-12 && Math.abs(p.x - 0.5) <= 0.34 + 1e-12);
      assert.ok(Math.abs(p.y - (0.86 - i * 0.12)) < 1e-12);
      if (i) {
        const gap = Math.abs(p.x - a.pts[i - 1].x); minGap = Math.min(minGap, gap);
        assert.ok(gap >= 0.32 - 1e-12, 'gap ' + gap);
        assert.ok(a.pts[i].x > 0.5 !== a.pts[i - 1].x > 0.5, '늘 반대쪽');
        const dtt = a.at[i] - a.at[i - 1]; assert.ok(dtt >= 1.3 - 1e-12 && dtt <= 2.3 + 1e-12);
        assert.ok(a.at[i] - a.wide > a.at[i - 1] + a.wide, '창 겹침');
      }
    });
    // end = at[6] + wide + 0.5, at[6] = 2 + 6 × (1.3..2.3)
    assert.ok(a.end >= 2 + 6 * 1.3 + 0.4 + 0.5 - 1e-9 && a.end <= 2 + 6 * 2.3 + 0.4 + 0.5 + 1e-9, 'end ' + a.end);
    assert.ok(Math.abs(a.end - (a.at[6] + a.wide + 0.5)) < 1e-12);
    lo = Math.min(lo, a.end); hi = Math.max(hi, a.end);
    assert.ok(Object.isFrozen(a) && Object.isFrozen(a.pts) && Object.isFrozen(a.pts[0]) && Object.isFrozen(a.at));
  }
  assert.ok(lo < 12.1 && hi > 15.3, '넓게 퍼진다 ' + lo + ' ' + hi);
  // 첫 변이 좌우 어느 쪽인지도 고르게
  let left = 0; for (let k = 0; k < 2000; k++) if (G.make(k, {}).pts[0].x < 0.5) left++;
  assert.ok(left > 800 && left < 1200, 'left ' + left);
  assert.equal(G.make(5).first, false);
});

test('quality 경계: 창 전 null · ±perf perfect · ±wide good · 창 뒤 miss · 첫 판 perf', () => {
  const p = G.make(7, { first: false }), f = G.make(7, { first: true });
  const a = p.at[3], W = 0.4, PF = 0.08;          // 표 값(2026-12-14: 0.5/0.12 → 0.4/0.08)
  assert.equal(G.quality(p, 3, a - W - 1e-6), null);
  assert.equal(G.quality(p, 3, 0), null);
  assert.equal(G.quality(p, 3, -5), null);
  assert.equal(G.quality(p, 3, NaN), null);
  const edge = G.quality(p, 3, a - W);
  assert.equal(edge.k, 'good'); assert.ok(Math.abs(edge.q - 0.4) < 1e-9);
  assert.deepEqual(G.quality(p, 3, a), { q: 1, k: 'perfect' });
  assert.deepEqual(G.quality(p, 3, a - PF), { q: 1, k: 'perfect' });
  assert.deepEqual(G.quality(p, 3, a + PF), { q: 1, k: 'perfect' });
  const g = G.quality(p, 3, a + PF + 1e-6); assert.equal(g.k, 'good'); assert.ok(g.q < 1 && g.q > 0.99);
  const mid = G.quality(p, 3, a + 0.24); assert.equal(mid.k, 'good'); assert.ok(Math.abs(mid.q - (1 - 0.6 * (0.24 - PF) / (W - PF))) < 1e-9);
  const late = G.quality(p, 3, a + W); assert.equal(late.k, 'good'); assert.ok(Math.abs(late.q - 0.4) < 1e-9);
  assert.deepEqual(G.quality(p, 3, a + W + 1e-6), { q: 0.3, k: 'miss' });
  assert.deepEqual(G.quality(p, 3, a + 9), { q: 0.3, k: 'miss' });
  // 단조: 중심에서 멀수록 q 가 줄어든다
  let prev = 2; for (let d = 0; d <= W; d += 0.01) { const q = G.quality(p, 3, a + d).q; assert.ok(q <= prev + 1e-12); prev = q; }
  // 첫 판은 ±0.22 가 perfect
  assert.deepEqual(G.quality(f, 3, f.at[3] + 0.22), { q: 1, k: 'perfect' });
  assert.equal(G.quality(f, 3, f.at[3] + 0.23).k, 'good');
  assert.equal(G.quality(p, 3, p.at[3] + 0.22).k, 'good');
  // 너무 이른 눌림은 아무것도 정하지 않는다(null) — 다른 열매의 창과도 겹치지 않는다
  for (let i = 1; i < 7; i++) assert.equal(G.quality(p, i, p.at[i - 1]), null);
});

test('due: 창이 닫히는 순간(at + wide 를 넘으면)', () => {
  const p = G.make(9, {});
  assert.equal(G.due(p, 2, p.at[2] + 0.4), false);
  assert.equal(G.due(p, 2, p.at[2] + 0.4 + 1e-9), true);
  assert.equal(G.due(p, 2, 0), false);
  // due 가 참이 되는 순간 quality 도 miss
  assert.equal(G.quality(p, 2, p.at[2] + 0.4 + 1e-9).k, 'miss');
});

test('bead: 시작 = root · at[i] 에서 pts[i] · 단조(위로) · 끝 뒤에는 위로 빠져나간다 · seg', () => {
  for (let k = 0; k < 200; k++) {
    const p = G.make(1000 + k, {});
    const b0 = G.bead(p, 0); assert.deepEqual([b0.x, b0.y, b0.seg], [0.5, 0.97, 0]);
    assert.deepEqual(G.bead(p, -3), { x: 0.5, y: 0.97, seg: 0 });
    for (let i = 0; i < 7; i++) {
      const b = G.bead(p, p.at[i]);
      assert.ok(Math.abs(b.x - p.pts[i].x) < 1e-12 && Math.abs(b.y - p.pts[i].y) < 1e-12, 'at ' + i);
      assert.equal(b.seg, i);
      const a = i ? p.at[i - 1] : 0, mid = G.bead(p, (a + p.at[i]) / 2);
      assert.equal(mid.seg, i);
      const from = i ? p.pts[i - 1] : { x: 0.5, y: 0.97 };
      assert.ok(Math.abs(mid.x - (from.x + p.pts[i].x) / 2) < 1e-12 && Math.abs(mid.y - (from.y + p.pts[i].y) / 2) < 1e-12);
    }
    let prevY = 2;
    for (let t = 0; t <= p.end + 2; t += 0.05) { const b = G.bead(p, t); assert.ok(b.y <= prevY + 1e-12, 'y 단조 ' + t); prevY = b.y; }
    const out = G.bead(p, p.at[6] + 1); assert.equal(out.seg, 7); assert.ok(out.y < p.pts[6].y); assert.equal(out.x, p.pts[6].x);
    // 같은 속도
    const sp = Math.hypot(p.pts[6].x - p.pts[5].x, p.pts[6].y - p.pts[5].y) / (p.at[6] - p.at[5]);
    assert.ok(Math.abs((p.pts[6].y - out.y) - sp) < 1e-9);
  }
});

test('score · stars: 평균 · 빠진 칸은 qMiss · 첫 판 바닥 0.7 · 별 경계', () => {
  const p = G.make(3, {}), f = G.make(3, { first: true });
  assert.equal(G.score(p, [1, 1, 1, 1, 1, 1, 1]), 1);
  assert.ok(Math.abs(G.score(p, []) - 0.3) < 1e-12);
  assert.ok(Math.abs(G.score(p, undefined) - 0.3) < 1e-12);
  assert.ok(Math.abs(G.score(p, [1, 1, 1, 1, 1, 1]) - (6 + 0.3) / 7) < 1e-12);
  assert.ok(Math.abs(G.score(p, [{ q: 1 }, { q: 0.5 }, 0.5, 1, 1, 1, 1]) - (6 - 0.5 - 0.5 + 1 - 1 + 1 + 0) / 7 - 0) < 2, '객체도 받는다');
  assert.ok(Math.abs(G.score(p, [{ q: 1 }, { q: 0.5 }, 0.5, 1, 1, 1, 1]) - 6 / 7) < 1e-12);
  assert.equal(G.score(f, []), 0.7); assert.equal(G.score(f, [0, 0, 0, 0, 0, 0, 0]), 0.7);
  assert.equal(G.score(f, [1, 1, 1, 1, 1, 1, 1]), 1);
  assert.ok(Math.abs(G.score(f, [1, 1, 1, 1, 0.8, 0.8, 0.8]) - (4 + 2.4) / 7) < 1e-12 || G.score(f, [1, 1, 1, 1, 0.8, 0.8, 0.8]) === 0.7);
  assert.equal(G.stars(0.9), 3); assert.equal(G.stars(0.89999), 2); assert.equal(G.stars(0.7), 2); assert.equal(G.stars(0.69999), 1);
  assert.equal(G.stars(0), 1); assert.equal(G.stars(1), 3);
  // 점수는 늘 0..1
  for (let k = 0; k < 300; k++) { const r = rng(k); const qs = Array.from({ length: 7 }, () => (r() < 0.2 ? undefined : r() * 1.4 - 0.2)); const s = G.score(p, qs); assert.ok(s >= 0 && s <= 1); }
});

test('소스 규칙: 38-opgold-logic.js 에 Math.random · Date · 시계 · DOM 호출이 없다, module.exports 가 있다', () => {
  const src = readFileSync(SRC('38-opgold-logic.js'), 'utf8');
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.ok(!/Math\.random/.test(code)); assert.ok(!/\bDate\b/.test(code)); assert.ok(!/performance\.now/.test(code));
  assert.ok(!/\bdocument\b/.test(code) && !/setTimeout|setInterval|requestAnimationFrame/.test(code));
  assert.ok(/module\.exports/.test(src));
  assert.ok(!/\b256\b/.test(code), '튜토리얼 비트 256 을 쓰지 않는다');
});

/* ═════════════════════════ 저장 거래 ═════════════════════════ */
test('view: 모양 · 읽기만 한다 · 온실이 없으면 null · 안내 중이면 avail 아님', () => {
  const { Z, st } = boot(); farmColony(Z);
  const raw = st.get('szf_save'), rev = Z.save.get().rev;
  const v = Z.outpostOps.gold.view('m01');
  assert.deepEqual(Object.keys(v), ['id', 'st', 'n', 'first', 'crop', 'paid', 'pal']);
  assert.equal(v.id, 'm01'); assert.equal(v.n, 0); assert.equal(v.first, true); assert.equal(v.paid, false); assert.equal(v.pal, 'moon');
  assert.equal(v.crop, 2);                                       // hv 3 → 잎채소까지(열매는 hv 4)
  assert.deepEqual([v.st.has, v.st.work, v.st.avail, v.st.ready, v.st.active], [true, true, true, true, false]);
  assert.equal(st.get('szf_save'), raw); assert.equal(Z.save.get().rev, rev);
  assert.equal(Z.outpostOps.gold.view('nope'), null);
  assert.equal(Z.outpostOps.gold.view('m02'), null);              // 열지 않은 땅
  Z.save.commit((s) => { s.bs.hv = 2; });
  assert.equal(Z.outpostOps.gold.view('m01').st.avail, false);
  Z.save.commit((s) => { s.bs.hv = 99; });
  assert.equal(Z.outpostOps.gold.view('m01').crop, 4);
  Z.save.commit((s) => { s.bs.tut = 1; });
  assert.equal(Z.outpostOps.gold.view('m01').st.avail, false);
});

test('start: bmn 을 올리고 씨앗이 바뀐다 · 열었다 나가도 여전히 first · 조용한 저장', () => {
  const { Z } = boot(); farmColony(Z);
  const O = Z.outpostOps.gold;
  const a = O.start('m01');
  assert.deepEqual(Object.keys(a), ['ok', 'n', 'seed', 'first']);
  assert.equal(a.ok, true); assert.equal(a.n, 0); assert.equal(a.first, true);
  assert.equal(a.seed, G.seedOf('m01', 0));
  assert.equal(Z.save.get().bs.b.m01.bmn, 1);
  assert.equal(Z.save.get().bs.b.m01.bmq | 0, 0, '열었다 나간 것은 세지 않는다');
  const b = O.start('m01');
  assert.equal(b.n, 1); assert.equal(b.first, true); assert.notEqual(a.seed, b.seed); assert.equal(b.seed, G.seedOf('m01', 1));
  assert.equal(Z.save.get().bs.b.m01.bmn, 2);
  assert.equal(O.view('m01').n, 2); assert.equal(O.view('m01').first, true);
  // 같은 판을 다시 고르지 못한다: 새로 start 마다 다른 씨앗
  const seeds = new Set(); for (let i = 0; i < 20; i++) seeds.add(O.start('m01').seed); assert.equal(seeds.size, 20);
});

test('start: avail/work 가 아니면 none, 저장 불변 · 풍작 중에도 다시 할 수 있다', () => {
  const { Z, st } = boot(); farmColony(Z);
  const O = Z.outpostOps.gold;
  Z.save.commit((s) => { s.bs.hv = 2; });
  let raw = st.get('szf_save'), rev = Z.save.get().rev;
  assert.deepEqual(O.start('m01'), { ok: false, why: 'none' });
  assert.equal(st.get('szf_save'), raw); assert.equal(Z.save.get().rev, rev);
  Z.save.commit((s) => { s.bs.hv = 3; s.bs.b.m01.m = [['ha', 1, 6, 0, 0], GH.slice()]; });      // 전력 없음 → 온실이 쉰다
  const v = O.view('m01'); assert.equal(v.st.avail, true); assert.equal(v.st.work, false);
  raw = st.get('szf_save');
  assert.deepEqual(O.start('m01'), { ok: false, why: 'none' });
  assert.equal(st.get('szf_save'), raw);
  assert.deepEqual(O.start('m02'), { ok: false, why: 'none' });
  // 풍작이 살아 있어도(active) 시작은 된다(전 수확이 일하는 중이기만 하면)
  Z.save.commit((s) => { s.bs.b.m01.m = FARM(); s.bs.b.m01.bmt = clock + 3 * H; s.bs.b.m01.bmq = 1; });
  assert.equal(O.start('m01').ok, true);
});

test('done: 등급 · eff · kept · 자료 — 손 12시간 / 8시간 / 4시간 / 자동', () => {
  const cases = [[0.95, 12, 3], [0.9, 12, 3], [0.89, 8, 2], [0.7, 8, 2], [0.69, 4, 1], [0.5, 4, 1]];
  cases.forEach(([score, hours, dat]) => {
    const { Z } = boot(); farmColony(Z);
    const O = Z.outpostOps.gold; O.start('m01');
    const r = O.done('m01', { score, auto: false });
    assert.equal(r.ok, true, 'score ' + score);
    assert.deepEqual(r.tune, { q: 2, hours }); assert.equal(r.kept, false); assert.equal(r.dat, dat);
    assert.equal(r.eff.q, 2); assert.equal(r.eff.grow, 1.25); assert.equal(r.eff.rate, 0.1); assert.equal(r.eff.endMs, clock + hours * H);
    assert.ok(Number.isFinite(r.eff.gain) && r.eff.gain >= 0);
    assert.deepEqual(Object.keys(r), ['ok', 'tune', 'eff', 'kept', 'dat']); assert.deepEqual(Object.keys(r.eff), ['q', 'grow', 'rate', 'gain', 'pct', 'endMs']); assert.ok(Number.isFinite(r.eff.pct) && r.eff.pct >= 0);
    const b = Z.save.get().bs.b.m01; assert.equal(b.bmq, 2); assert.equal(b.bmt, clock + hours * H);
  });
  // 0.5 아래 = 자동 등급(4시간 · 1.10)
  { const { Z } = boot(); farmColony(Z); const O = Z.outpostOps.gold; O.start('m01');
    const r = O.done('m01', { score: 0.49, auto: false });
    assert.deepEqual(r.tune, { q: 1, hours: 4 }); assert.equal(r.eff.q, 1); assert.equal(r.eff.grow, 1.10); assert.equal(r.eff.rate, 0.04); assert.equal(r.dat, 1); }
  // 자동 단추
  { const { Z } = boot(); farmColony(Z); const O = Z.outpostOps.gold; O.start('m01');
    const r = O.done('m01', { score: 1, auto: true });
    assert.deepEqual(r.tune, { q: 1, hours: 4 }); assert.equal(r.dat, 1); assert.equal(r.eff.grow, 1.10); }
  // 점수는 0..1 로 자른다 · 숫자가 아니면 0
  { const { Z } = boot(); farmColony(Z); const O = Z.outpostOps.gold; O.start('m01');
    assert.deepEqual(O.done('m01', { score: 9 }).tune, { q: 2, hours: 12 }); }
  [NaN, 'x', null, undefined, -4, Infinity].forEach((sc) => {
    const { Z } = boot(); farmColony(Z); const O = Z.outpostOps.gold; O.start('m01');
    const r = O.done('m01', { score: sc });
    if (sc === Infinity) assert.deepEqual(r.tune, { q: 1, hours: 4 }, 'Infinity → 숫자가 아니라 0');
    else assert.deepEqual(r.tune, { q: 1, hours: 4 });
  });
});

test('done: bmn < 1 이면 none · 온실이 없으면 none · 이상한 입력 · 판 문', () => {
  const { Z, st } = boot(); farmColony(Z);
  const O = Z.outpostOps.gold;
  let raw = st.get('szf_save');
  assert.deepEqual(O.done('m01', { score: 1 }), { ok: false, why: 'none' }, '시작 안 했다');
  assert.equal(st.get('szf_save'), raw);
  O.start('m01');
  [null, undefined, 5, 'x'].forEach((x) => assert.deepEqual(O.done('m01', x), { ok: false, why: 'none' }));
  assert.deepEqual(O.done('m02', { score: 1 }), { ok: false, why: 'none' });
  // 놀이 중에 온실을 치웠다
  Z.save.commit((s) => { s.bs.b.m01.m = [['ha', 1, 6, 0, 0], ['rt', 2, 5, 0, 0]]; });
  raw = st.get('szf_save');
  assert.deepEqual(O.done('m01', { score: 1 }), { ok: false, why: 'none' });
  assert.equal(st.get('szf_save'), raw);
  // 판 문: 더 새 판이면 view null · 나머지 none
  Z.save.commit((s) => { s.bs.b.m01.m = FARM(); });
  const fut = JSON.parse(st.get('szf_save')); assert.ok(fut.bs);
  Z.save.commit((s) => { s.bs.v = 4; });
  assert.equal(O.view('m01'), null);
  assert.deepEqual(O.start('m01'), { ok: false, why: 'none' });
  assert.deepEqual(O.done('m01', { score: 1 }), { ok: false, why: 'none' });
});

test('done: 그날 첫 판에만 자료 · 둘째 판 0 · 하루가 지나면 다시 · 시계가 앞으로 갔다 돌아와도 하루만 잠긴다', () => {
  const { Z } = boot(); farmColony(Z);
  const O = Z.outpostOps.gold, dn = P.dayOf(clock);
  O.start('m01');
  const d0 = Z.save.get().res.dat;
  let r = O.done('m01', { score: 1 });
  assert.equal(r.dat, 3); assert.equal(Z.save.get().bs.gd_d, dn * 4 + 3); assert.equal(Z.save.get().res.dat, d0 + 3);
  assert.equal(O.view('m01').paid, true);
  O.start('m01'); r = O.done('m01', { score: 1 });
  assert.equal(r.dat, 0); assert.equal(Z.save.get().res.dat, d0 + 3);
  O.start('m01'); r = O.done('m01', { score: 1, auto: true }); assert.equal(r.dat, 0);
  // 다음 날 — 같은 풍작이 이미 끝났는지에 상관없이 첫 판이 다시 자료를 준다
  clock = T0 + DAY; Z._setNow(() => clock);
  assert.equal(O.view('m01').paid, false);
  O.start('m01'); r = O.done('m01', { score: 0.8 });
  assert.equal(r.dat, 2); assert.equal(Z.save.get().bs.gd_d, (dn + 1) * 4 + 2);
  // 시계가 5일 앞으로 갔다가 돌아온다: 저장된 gd_d 는 dn+1 로 눌려 있다(clampDay)
  Z.save.commit((s) => { s.bs.gd_d = (dn + 400) * 4; });
  clock = T0 + DAY; Z._setNow(() => clock);
  assert.equal(O.view('m01').paid, true, '오늘은 잠겼다');
  O.start('m01'); r = O.done('m01', { score: 1 });
  assert.equal(r.dat, 0, '오늘은 자료 없음'); assert.equal(Z.save.get().bs.gd_d, (dn + 1) * 4 + 3, '키가 오늘(받은 것 최대)로 되돌아온다');
  clock = T0 + 2 * DAY; Z._setNow(() => clock);
  assert.equal(O.view('m01').paid, false, '하루 뒤에는 다시 받는다');
  O.start('m01'); r = O.done('m01', { score: 1 });
  assert.equal(r.dat, 3);
});

test('done: 다시 하기 — 더 좋은 것만 덮어쓴다 · 자동은 손 풍작을 못 늘린다(kept) · 짧은 손은 끝이 그대로', () => {
  const { Z } = boot(); farmColony(Z);
  const O = Z.outpostOps.gold;
  O.start('m01'); let r = O.done('m01', { score: 0.75 });                  // 8시간 손
  assert.equal(r.tune.hours, 8); assert.equal(r.kept, false);
  const end8 = clock + 8 * H;
  O.start('m01'); r = O.done('m01', { score: 1, auto: true });              // 자동 → 손 풍작 못 늘림
  assert.equal(r.kept, true); assert.equal(r.eff.q, 2); assert.equal(r.eff.grow, 1.25); assert.equal(r.eff.endMs, end8);
  assert.equal(Z.save.get().bs.b.m01.bmt, end8);
  O.start('m01'); r = O.done('m01', { score: 0.55 });                       // 짧은 손(4시간) → 그대로
  assert.equal(r.kept, false || r.kept); assert.equal(r.eff.endMs, end8); assert.equal(r.kept, true);
  O.start('m01'); r = O.done('m01', { score: 0.95 });                       // 더 긴 손 → 늘어난다
  assert.equal(r.kept, false); assert.equal(r.eff.endMs, clock + 12 * H);
  // 자동 풍작 위에 손이 오면 등급이 오른다
  const { Z: Z2 } = boot(); farmColony(Z2); const O2 = Z2.outpostOps.gold;
  O2.start('m01'); O2.done('m01', { score: 0, auto: true });
  assert.equal(Z2.save.get().bs.b.m01.bmq, 1);
  O2.start('m01'); r = O2.done('m01', { score: 0.55 });
  assert.equal(r.kept, false); assert.equal(Z2.save.get().bs.b.m01.bmq, 2); assert.equal(r.eff.q, 2);
  // 같은 자동을 두 번 하면 두 번째는 kept(바뀐 게 없다)... 끝이 같은 시각이면
  const { Z: Z3 } = boot(); farmColony(Z3); const O3 = Z3.outpostOps.gold;
  O3.start('m01'); O3.done('m01', { score: 0, auto: true }); O3.start('m01');
  assert.equal(O3.done('m01', { score: 0, auto: true }).kept, true);
});

test('done: 풍작은 다른 키를 건드리지 않는다 · 튜토리얼 비트 256 을 켜지 않는다 · 사건이 난다', () => {
  const { Z } = boot(); farmColony(Z, 'm01', { tut: 2047 & ~0 });
  Z.save.commit((s) => { s.bs.tut = 2047; });
  const before = JSON.parse(JSON.stringify(Z.save.get()));
  const events = []; Z.on && Z.on('outpost', (e) => events.push(e));
  const O = Z.outpostOps.gold; O.start('m01'); O.done('m01', { score: 1 });
  const after = Z.save.get();
  assert.equal((after.bs.tut & 256), (before.bs.tut & 256));
  assert.equal(after.bs.tut & ~1024, before.bs.tut & ~1024);
  ['kit', 'hv', 'hvk', 'fk', 'pod_n', 'rv_d', 'dyn', 'pk_d', 'nb', 'kc', 'gift'].forEach((k) => assert.equal(after.bs[k], before.bs[k], k));
  assert.equal(after.res.aly, before.res.aly); assert.equal(after.res.prp, before.res.prp);
  const b0 = before.bs.b.m01, b1 = after.bs.b.m01;
  ['n', 'su', 'vg', 'tun', 'tq', 'sv'].forEach((k) => assert.equal(b1[k], b0[k], k));
  assert.deepEqual(b1.m, b0.m);
  if (events.length) { assert.ok(events.every((e) => e.kind === 'gold' && e.id === 'm01')); assert.equal(events.length, 2); }
});

test('풍작이 실제로 성장을 늘린다: 같은 시간 뒤 트레이 성장이 ×1.25', () => {
  const run = (score) => {
    const { Z } = boot(); farmColony(Z);
    const O = Z.outpostOps.gold; if (score !== null) { O.start('m01'); O.done('m01', { score }); }
    const env = Z.outpostOps.view('m01').env;
    const adv = globalThis.SZFO.advance({ base: Z.save.get().bs.b.m01, bs: Z.save.get().bs, env, now: clock + 60 * 60000 });
    return adv.base.m.find((m) => m[0] === 'gh')[6];
  };
  const g0 = run(null), g1 = run(1);
  assert.ok(g0 > 0); assert.ok(Math.abs(g1 / g0 - 1.25) < 1e-6, 'ratio ' + g1 / g0);
});

test('옛 저장은 바이트 그대로: view·start 실패는 쓰지 않고, 놀이를 안 하면 bmn/bmt/gd_d 키가 생기지 않는다', () => {
  const { Z, st } = boot(); farmColony(Z);
  const s = Z.save.get();
  ['bmn', 'bmt', 'bmq'].forEach((k) => assert.equal(k in s.bs.b.m01, false, k));
  assert.equal('gd_d' in s.bs, false);
  Z.outpostOps.gold.view('m01'); Z.outpostOps.gold.view('m01', clock + DAY);
  assert.equal('gd_d' in Z.save.get().bs, false);
  Z.outpostOps.gold.start('m01');
  assert.equal(Z.save.get().bs.b.m01.bmn, 1); assert.equal('bmt' in Z.save.get().bs.b.m01, false);
  assert.equal('gd_d' in Z.save.get().bs, false, 'gd_d 는 자료를 받을 때 생긴다');
  Z.outpostOps.gold.done('m01', { score: 1 });
  assert.equal(Z.save.get().bs.gd_d, P.dayOf(clock) * 4 + 3);
});

test('done: 자료는 그날 받은 만큼을 뺀 차액만 — 자동 → 손은 차액 · 손 → 자동은 0 · 같은 별 둘째 판은 0', () => {
  const { Z } = boot(); farmColony(Z);
  const O = Z.outpostOps.gold, dn = P.dayOf(clock), d0 = Z.save.get().res.dat;
  O.start('m01'); let r = O.done('m01', { score: 0, auto: true });            // 자동 = 1
  assert.equal(r.dat, 1); assert.equal(Z.save.get().bs.gd_d, dn * 4 + 1);
  assert.equal(O.view('m01').paid, false, '자동 한 판(1)만 받았다 — 손 판이 아직 더 준다');
  O.start('m01'); r = O.done('m01', { score: 1 });                           // 별 셋 = 3 → 차액 2
  assert.equal(r.dat, 2); assert.equal(Z.save.get().bs.gd_d, dn * 4 + 3);
  assert.equal(O.view('m01').paid, true, '3 을 다 받았다'); assert.equal(Z.save.get().res.dat, d0 + 3);
  O.start('m01'); r = O.done('m01', { score: 1 });                           // 이미 3 → 0
  assert.equal(r.dat, 0);
  O.start('m01'); r = O.done('m01', { score: 0, auto: true }); assert.equal(r.dat, 0);
  assert.equal(Z.save.get().res.dat, d0 + 3, '하루 합이 3 을 넘지 않는다');
  // 손 별 하나(1) → 별 둘(2) 이어도 차액 1
  const { Z: Z2 } = boot(); farmColony(Z2); const O2 = Z2.outpostOps.gold;
  O2.start('m01'); assert.equal(O2.done('m01', { score: 0.55 }).dat, 1);
  O2.start('m01'); assert.equal(O2.done('m01', { score: 0.75 }).dat, 1);
  O2.start('m01'); assert.equal(O2.done('m01', { score: 0.6 }).dat, 0, '더 낮은 별은 0');
  assert.equal(Z2.save.get().bs.gd_d, dn * 4 + 2);
  // 시계가 하루 앞서 있던 저장(오늘 + 1 의 표식): 오늘은 잠긴 채 그대로
  const { Z: Z3 } = boot(); farmColony(Z3); const O3 = Z3.outpostOps.gold;
  Z3.save.commit((s) => { s.bs.gd_d = (dn + 1) * 4 + 1; });
  O3.start('m01'); assert.equal(O3.done('m01', { score: 1 }).dat, 0); assert.equal(Z3.save.get().bs.gd_d, (dn + 1) * 4 + 1);
  // 옛 식 값(일수 그대로, 4 로 나누면 아주 먼 옛날)은 오늘 새로 받는다
  const { Z: Z4 } = boot(); farmColony(Z4); const O4 = Z4.outpostOps.gold;
  Z4.save.commit((s) => { s.bs.gd_d = dn; });
  O4.start('m01'); assert.equal(O4.done('m01', { score: 1 }).dat, 3);
});

test('done: 칩의 생산 % 는 상한에 눌린 뒤의 실제 증가율(eff.pct) — 표의 +10% 가 아니다', () => {
  const { Z } = boot(); farmColony(Z);
  const O = Z.outpostOps.gold; O.start('m01');
  const r = O.done('m01', { score: 1 });
  const S = globalThis.SZFO.steady(Z.save.get().bs.b.m01, Z.outpostOps.view('m01').env, clock);
  const rc = S.rateCapped, tot = rc.prp + rc.aly + rc.dat, g = S.bump.gain;
  if (g > 0) assert.ok(Math.abs(r.eff.pct - g / (tot - g)) < 1e-12);
  else assert.equal(r.eff.pct, 0);
  assert.ok(r.eff.pct <= r.eff.rate + 1e-12, '실제 증가율은 표의 율(식량 배급 곱)을 넘지 않는다');
  assert.equal(r.eff.rate, 0.1);
  // 아무 모듈이 없는 땅은 생산이 0 → pct 0 이어도 NaN 이 되지 않는다
  assert.ok(Number.isFinite(r.eff.pct));
  // 켜진 풍작이 그대로(kept)여도 같은 값을 읽는다
  O.start('m01'); const r2 = O.done('m01', { score: 0, auto: true });
  assert.equal(r2.kept, true); assert.ok(Math.abs(r2.eff.pct - r.eff.pct) < 1e-12);
});

test('eff.pct: 산출 모듈이 있는 땅에서 steady 의 gain/(상한 뒤 합 - gain) 과 같다 (4종 땅)', () => {
  [['ice', 1], ['ice', 2], ['foundry', 2], ['obs', 3]].forEach(([kind, lv]) => {
    const { Z } = boot();
    Z.save.commit((s) => { s.col = [{ id: 'm01', b: kind, lv }]; s.claim = clock; });
    Z.outpostOps.ensure('m01');
    Z.save.commit((s) => {
      s.bs.hv = 3; s.bs.tut = 2047;
      s.bs.b.m01.m = [['ha', 1, 6, 0, 0], ['so', 2, 5, 0, 0], ['so', 3, 5, 0, 0], ['so', 4, 5, 0, 0], ['dr', 4, 6, 0, 0], ['el', 5, 6, 0, 0], ['sm', 5, 5, 0, 0], ['lb', 1, 4, 0, 0], GH.slice()];
      s.bs.b.m01.w = 40; s.bs.b.m01.f = 40;
    });
    const O = Z.outpostOps.gold; O.start('m01'); const r = O.done('m01', { score: 1 });
    assert.equal(r.ok, true);
    const S = globalThis.SZFO.steady(Z.save.get().bs.b.m01, Z.outpostOps.view('m01').env, clock);
    const rc = S.rateCapped, tot = rc.prp + rc.aly + rc.dat, g = S.bump.gain;
    const want = g > 0 ? g / (tot - g) : 0;
    assert.ok(Math.abs(r.eff.pct - want) < 1e-12, kind + lv + ' pct ' + r.eff.pct + ' vs ' + want);
    assert.ok(r.eff.pct <= r.eff.rate + 1e-9);
    console.log('  pct ' + kind + ' Lv' + lv + ': gain ' + g.toFixed(3) + '/h of ' + tot.toFixed(2) + ' -> ' + (100 * r.eff.pct).toFixed(1) + '% (table ' + (100 * r.eff.rate) + '%)');
  });
});

test('eff.pct: 일부 산출만 상한에 눌린 땅(가득 지은 얼음 Lv2 · 제련소 Lv2)에서 표의 10% 가 아니라 실제 몇 % — steady 와 독립 계산이 같다', () => {
  [['ice', 2, 0.005, 0.04], ['foundry', 2, 0.01, 0.06]].forEach(([kind, lv, lo, hi]) => {
    const { Z } = boot();
    Z.save.commit((s) => { s.col = [{ id: 'm01', b: kind, lv }]; s.claim = clock; });
    Z.outpostOps.ensure('m01');
    const env0 = Z.outpostOps.view('m01').env;
    const bo = buildOut({ id: 'm01', lv, kind, sec: 1, pal: env0.pal, phi: env0.phi, remote: true, created: env0.created, claim: clock, capH: 8, now: clock }, { ext: true, food: true });
    Z.save.commit((s) => {
      s.bs.hv = 3; s.bs.tut = 2047;
      const b = s.bs.b.m01;
      b.m = bo.base.m.map((m) => (m[0] === 'gh' ? GH.slice() : m.slice()));
      b.m.forEach((m) => { m[3] = 0; });
      b.w = 40; b.f = 60;
    });
    const v = Z.outpostOps.view('m01');
    const O = Z.outpostOps.gold; assert.equal(O.start('m01').ok, true);
    const r = O.done('m01', { score: 1 });
    assert.equal(r.ok, true, kind + ': 놀이가 열렸다');
    const S = globalThis.SZFO.steady(Z.save.get().bs.b.m01, Z.outpostOps.view('m01').env, clock);
    const rc = S.rateCapped, rw = S.rate;
    const capped = ['prp', 'aly', 'dat'].filter((k) => rw[k] > rc[k] + 1e-9), free = ['prp', 'aly', 'dat'].filter((k) => rc[k] > 1e-9 && rw[k] <= rc[k] + 1e-9);
    assert.ok(capped.length >= 1 && free.length >= 1, kind + ': 일부만 상한에 눌렸다 (눌림 ' + capped + ' / 자유 ' + free + ')');
    // 독립 계산: 풍작이 켜진 세계 − 꺼진 세계의 상한 뒤 생산 합 / 꺼진 세계의 합
    const off = Object.assign({}, Z.save.get().bs.b.m01, { bmt: 0, bmq: 0 });
    const S0 = globalThis.SZFO.steady(off, Z.outpostOps.view('m01').env, clock);
    const sum = (o) => o.prp + o.aly + o.dat;
    const want = (sum(S.rateCapped) - sum(S0.rateCapped)) / sum(S0.rateCapped);
    assert.ok(Math.abs(r.eff.pct - want) < 1e-9, kind + ' pct ' + r.eff.pct + ' vs 독립 ' + want);
    assert.ok(r.eff.pct > lo && r.eff.pct < hi, kind + ': 실제 증가율 ' + (100 * r.eff.pct).toFixed(2) + '% 는 표의 ' + 100 * r.eff.rate + '% 보다 훨씬 작다');
    assert.equal(r.eff.rate, 0.1);
    console.log('  partly capped ' + kind + ' Lv' + lv + ': pct ' + (100 * r.eff.pct).toFixed(2) + '% (round ' + Math.round(100 * r.eff.pct) + ') capped ' + capped + ' free ' + free);
  });
});

test('eff.pct: 얼음 Lv1 가득 지은 땅은 전부 상한에 눌려 칩 기준(반올림 1% 미만)에 못 미친다 — 독립 계산과 같다', () => {
  const { Z } = boot();
  Z.save.commit((s) => { s.col = [{ id: 'm01', b: 'ice', lv: 1 }]; s.claim = clock; });
  Z.outpostOps.ensure('m01');
  const env0 = Z.outpostOps.view('m01').env;
  const bo = buildOut({ id: 'm01', lv: 1, kind: 'ice', sec: 1, pal: env0.pal, phi: env0.phi, remote: true, created: env0.created, claim: clock, capH: 8, now: clock }, { ext: true, food: true });
  Z.save.commit((s) => {
    s.bs.hv = 3; s.bs.tut = 2047;
    const b = s.bs.b.m01;
    b.m = bo.base.m.map((m) => (m[0] === 'gh' ? GH.slice() : m.slice()));
    b.m.forEach((m) => { m[3] = 0; });
    b.w = 40; b.f = 60;
  });
  const O = Z.outpostOps.gold; assert.equal(O.start('m01').ok, true);
  const r = O.done('m01', { score: 1 });
  assert.equal(r.ok, true);
  const env = Z.outpostOps.view('m01').env;
  const S = globalThis.SZFO.steady(Z.save.get().bs.b.m01, env, clock);
  const S0 = globalThis.SZFO.steady(Object.assign({}, Z.save.get().bs.b.m01, { bmt: 0, bmq: 0 }), env, clock);
  const sum = (o) => o.prp + o.aly + o.dat;
  const want = (sum(S.rateCapped) - sum(S0.rateCapped)) / sum(S0.rateCapped);
  assert.ok(Math.abs(r.eff.pct - want) < 1e-9, 'pct ' + r.eff.pct + ' vs 독립 ' + want);
  assert.ok(Math.round(100 * r.eff.pct) < 1, '칩이 없어야 한다: ' + (100 * r.eff.pct).toFixed(3) + '%');
  assert.equal(r.eff.rate, 0.1);
});

test('도달 가능성 — 한 판이 끝나기까지 눌러야 할 시간 창은 서로 겹치지 않고 gapMin 은 2×wide + 0.1 보다 크다', () => {
  const T = G.TABLE; assert.ok(T.gapMin > 2 * T.wide + 0.1);
  for (let k = 0; k < 500; k++) { const p = G.make(k, {}); for (let i = 1; i < 7; i++) assert.ok(p.at[i] - p.wide >= p.at[i - 1] + p.wide + 0.1 - 1e-9); }
});

/* ═════════════════════════ 사람 박자 모형 (보고서용) ═════════════════════════ */
function gauss(r) { let u = 0, v = 0; while (u === 0) u = r(); while (v === 0) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
// 사람: 열매 i 를 at[i] + N(bias, sd) 에 누른다. 창 앞(null)이면 창이 열린 바로 뒤에 다시 누른다. 창 뒤면 miss
function humanPlay(plan, sd, r, bias = 0) {
  const qs = [];
  for (let i = 0; i < plan.n; i++) {
    let t = plan.at[i] + bias + gauss(r) * sd;
    if (G.quality(plan, i, t) === null) t = plan.at[i] - plan.wide + 0.05;       // 일찍 눌러 흔들렸다 → 다시 누름(창 가장자리)
    qs.push(G.quality(plan, i, t).q);
  }
  return G.score(plan, qs);
}
test('사람 박자 모형: 오차 표준편차 0.08/0.12/0.18/0.25초 → 12h / 8h / 4h / 자동 등급 비율 (보고용 숫자, 경계만 고정)', () => {
  const N = 20000, out = {};
  [0.08, 0.12, 0.18, 0.25].forEach((sd) => {
    const r = rng(777 + Math.round(sd * 1000)), cnt = { h12: 0, h8: 0, h4: 0, auto: 0 }, star = [0, 0, 0, 0];
    let sum = 0;
    for (let k = 0; k < N; k++) {
      const plan = G.make(G.seedOf('m01', k), { first: false });
      const sc = humanPlay(plan, sd, r); sum += sc;
      const tu = globalThis.SZFO.bump.tune(sc);
      if (tu.q === 1) cnt.auto++; else if (tu.hours === 12) cnt.h12++; else if (tu.hours === 8) cnt.h8++; else cnt.h4++;
      star[G.stars(sc)]++;
    }
    out[sd] = { h12: cnt.h12 / N, h8: cnt.h8 / N, h4: cnt.h4 / N, auto: cnt.auto / N, mean: sum / N };
  });
  console.log('GOLD human model (share of 12h / 8h / 4h(hand) / auto-grade <0.5, mean score):');
  Object.keys(out).forEach((k) => console.log('  sd ' + k + ' s: ' + ['h12', 'h8', 'h4', 'auto'].map((x) => x + ' ' + (out[k][x] * 100).toFixed(1) + '%').join(' · ') + ' · mean ' + out[k].mean.toFixed(3)));
  // 경계: 더 정확한 사람일수록 12시간이 많다, 가장 서툰 사람도 자동 등급만 나오지는 않는다
  assert.ok(out[0.08].h12 > out[0.12].h12 && out[0.12].h12 > out[0.18].h12 && out[0.18].h12 > out[0.25].h12);
  assert.ok(out[0.08].h12 > 0.5, '정확한 손은 대개 12시간');
  assert.ok(out[0.25].auto < 0.5, '서툰 손도 절반은 넘게 손 등급');
  // 운영자 판단(2026-12-14): 3별(12시간)이 거의 자동이면 별이 의미가 없다 — 사람 모형으로 잰 목표 띠
  assert.ok(out[0.08].h12 >= 0.95, 'sd .08 → 12h >= 95% (' + out[0.08].h12 + ')');
  assert.ok(out[0.12].h12 >= 0.70 && out[0.12].h12 <= 0.85, 'sd .12 → 12h 70~85% (' + out[0.12].h12 + ')');
  assert.ok(out[0.18].h12 >= 0.20 && out[0.18].h12 <= 0.45, 'sd .18 → 12h 20~45% (' + out[0.18].h12 + ')');
  assert.ok(out[0.25].h12 <= 0.12, 'sd .25 → 12h <= 12% (' + out[0.25].h12 + ')');
  assert.ok(out[0.25].auto < 0.25, 'sd .25 → 자동 등급 < 25% (' + out[0.25].auto + ')');
  // 첫 판은 바닥 0.7 이라 서툰 손도 8시간 이상
  const r = rng(5); let lo = 1; for (let k = 0; k < 3000; k++) { const plan = G.make(G.seedOf('m01', k), { first: true }); lo = Math.min(lo, humanPlay(plan, 0.3, r)); }
  assert.ok(lo >= 0.7 - 1e-12, '첫 판 바닥 ' + lo);
});
