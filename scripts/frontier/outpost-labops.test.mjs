// outpost-labops.test.mjs - 개척지 세 번째 조각의 저장 거래(SZF.outpostOps.research · fab · seen · view 필드) 시험.
//   실행: node --test scripts/frontier/outpost-labops.test.mjs      설계: docs/spacez_frontier/OUTPOST_LAB.md 3.3 · 7절
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = (n) => path.join(here, 'src', n);
const H = 3600000;
const J = (x) => JSON.stringify(x);
const T0 = new Date(2026, 11, 14, 9, 0, 0).getTime();

/* ───────── 읽어 오기 (outpost-pod.test.mjs 와 같은 방식, 38 없이) ───────── */
function loadHub() {
  delete globalThis.SZF; delete globalThis.SZFO; delete globalThis.SZF_SCN;
  const run = (name) => vm.runInThisContext(readFileSync(SRC(name), 'utf8'), { filename: SRC(name) });
  run('10-core.js'); run('20-data.js'); run('22-outpostdata.js'); run('36-outpostrules.js'); run('37-outpostops.js');
  return globalThis.SZF;
}
function mkStore() {
  const m = new Map();
  return { m, get: (k) => (m.has(k) ? m.get(k) : null), set: (k, v) => { m.set(k, String(v)); }, remove: (k) => { m.delete(k); } };
}
let clock = T0;
function boot(store) {
  const Z = loadHub();
  const st = store || mkStore();
  Z._setStore(st);
  Z._setNow(() => clock);
  if (!store) { clock = T0; Z.save.reset(); }
  return { Z, st };
}
const SZFO = () => globalThis.SZFO;
// 균형 땅: 거주 1 · 전지 2 · 분석실 · 제련로 · 공방 (전력 16 = 쓰는 16). outpost-lab.test.mjs 의 BAL 과 같다
const BAL = [['ha', 1, 6], ['rt', 2, 5], ['rt', 3, 5], ['lb', 1, 5], ['sm', 4, 5], ['fb', 4, 6]];
// 패널 하나로 전력이 모자라는 땅 — 효과(셀 +5%)가 산출에 그대로 보인다
const POOR = [['ha', 1, 6], ['so', 2, 5], ['lb', 1, 5]];
// 거점 목록을 정하고 각 땅에 완공된 모듈을 곧바로 적는다(짓는 시간·합금 없이) — 규칙·저장 거래만 보려고
function setup(Z, spec, opts = {}) {
  const o = Object.assign({ dat: 500, aly: 500, tut: 2047 }, opts);
  Z.save.commit((s) => {
    s.col = spec.map((p) => ({ id: p.id, b: p.b || 'ice', lv: p.lv || 2 }));
    s.claim = clock; s.sec.open = 5;
    s.res.dat = o.dat; s.res.aly = o.aly;
    s.bs.tut = o.tut; s.bs.fk = 31;
    spec.forEach((p) => {
      const b = SZFO().newBase(p.id, clock);
      b.m = p.m.map((r) => [r[0], r[1], r[2], 0, 0]);
      if (p.kq !== undefined) b.kq = p.kq;
      s.bs.b[p.id] = b;
    });
  });
}
const bs = (Z) => Z.save.get().bs;
const rawSave = (st) => st.get('szf_save');
const evsOf = (Z) => { const a = []; Z.on('outpost', (e) => a.push(e)); return a; };

/* ═════════════════════════ env 의 ot (10-core 한 줄) ═════════════════════════ */
test('outpostEnv: 모든 땅의 env 에 ot 가 실리고 저장의 bs.ot 를 따른다(없으면 0)', () => {
  const { Z } = boot();
  setup(Z, [{ id: 'm01', m: BAL }, { id: 'm06', b: 'foundry', m: BAL }]);
  let envs = Z.econ.outpostEnv(clock);
  assert.deepEqual(Object.keys(envs).sort(), ['m01', 'm06']);
  assert.equal(envs.m01.ot, 0); assert.equal(envs.m06.ot, 0);
  assert.equal(bs(Z).ot, undefined, '키는 처음 쓸 때 생긴다');
  const ot = SZFO().research.set(SZFO().research.set(0, 'cell', 2), 'jet', 1);
  Z.save.commit((s) => { s.bs.ot = ot; });
  envs = Z.econ.outpostEnv(clock);
  assert.equal(envs.m01.ot, ot); assert.equal(envs.m06.ot, ot);
  assert.equal(SZFO().research.lv(envs.m01.ot, 'cell'), 2);
});

/* ═════════════════════════ research.view ═════════════════════════ */
test('research.view: 개척지 없음 → null · 줄 5개의 모양 · 값 · 살 수 있나 · v(사면 얻는 누적 값)', () => {
  const { Z } = boot();
  const O = Z.outpostOps;
  assert.equal(O.research.view('m01'), null);
  assert.equal(O.research.view('zzz'), null);
  setup(Z, [{ id: 'm01', m: BAL }], { dat: 100 });
  const v = O.research.view('m01');
  assert.equal(v.dat, 100); assert.equal(v.lab, 'work');
  assert.deepEqual(v.rows.map((r) => r.id), ['cell', 'auto', 'thump', 'jet', 'mold']);
  v.rows.forEach((r) => assert.deepEqual(Object.keys(r).sort(), ['cost', 'id', 'lv', 'max', 'ok', 'v', 'why']));
  const by = (id) => v.rows.find((r) => r.id === id);
  assert.deepEqual([by('cell').cost, by('auto').cost, by('thump').cost, by('jet').cost, by('mold').cost], [30, 60, 40, 35, 45]);
  assert.deepEqual([by('cell').max, by('auto').max, by('thump').max, by('jet').max, by('mold').max], [3, 2, 1, 2, 2]);
  assert.deepEqual([by('cell').v, by('auto').v, by('thump').v, by('jet').v, by('mold').v], [5, 1, 1, 10, 20]);
  assert.deepEqual(v.rows.map((r) => [r.ok, r.why]), [[true, null], [true, null], [true, null], [true, null], [true, null]]);
  // 자료 모자람
  Z.save.commit((s) => { s.res.dat = 59; });
  const w = O.research.view('m01');
  assert.deepEqual([w.rows[0].ok, w.rows[0].why], [true, null]); assert.deepEqual([w.rows[1].ok, w.rows[1].why], [false, 'dat']);
  assert.equal(w.rows[1].cost, 60, '모자라도 값은 그대로');
  // 쉬는 분석실: 전력 없는 땅
  setup(Z, [{ id: 'm01', m: [['ha', 1, 6], ['lb', 1, 5]] }], { dat: 999 });
  const x = O.research.view('m01');
  assert.equal(x.lab, 'idle:power'); x.rows.forEach((r) => assert.deepEqual([r.ok, r.why], [false, 'lab']));
  // 분석실 없음
  setup(Z, [{ id: 'm01', m: [['ha', 1, 6], ['rt', 2, 5]] }], { dat: 999 });
  assert.equal(O.research.view('m01').lab, 'none');
  // 읽기만 한다
  const rev = Z.save.get().rev; O.research.view('m01'); assert.equal(Z.save.get().rev, rev);
});

test('research.view: 단계가 오르면 cost·v 가 다음 단계로, 최대면 cost null · v 는 지금 값 · why max', () => {
  const { Z } = boot();
  setup(Z, [{ id: 'm01', m: BAL }], { dat: 1000 });
  const O = Z.outpostOps;
  [30, 70, 150].forEach((c, i) => {
    const row = O.research.view('m01').rows[0];
    assert.equal(row.lv, i); assert.equal(row.cost, c); assert.equal(row.v, 5 * (i + 1));
    assert.equal(O.research.buy('m01', 'cell').ok, true);
  });
  const m = O.research.view('m01').rows[0];
  assert.deepEqual([m.lv, m.cost, m.v, m.ok, m.why], [3, null, 15, false, 'max']);
  assert.equal(O.research.view('m01').dat, 1000 - 250);
});

/* ═════════════════════════ research.buy ═════════════════════════ */
test('research.buy: commit 한 번 · 자료 차감 · ot 만 바뀜 · 이벤트 · 돌려주는 값', () => {
  const { Z } = boot();
  setup(Z, [{ id: 'm01', m: BAL }], { dat: 100 });
  const O = Z.outpostOps; const evs = evsOf(Z);
  const s0 = JSON.parse(J(Z.save.get()));
  const r = O.research.buy('m01', 'cell');
  assert.deepEqual(r, { ok: true, lv: 1, cost: 30 });
  const s1 = Z.save.get();
  assert.equal(s1.rev, s0.rev + 1, 'commit 한 번');
  assert.equal(s1.res.dat, 70);
  assert.equal(SZFO().research.lv(s1.bs.ot, 'cell'), 1);
  const diff = Object.keys(s1.bs).filter((k) => J(s1.bs[k]) !== J(s0.bs[k])).sort();
  assert.deepEqual(diff.filter((k) => k !== 'b'), ['ot'], '바뀐 맨 위 키는 ot 뿐(굴린 땅은 b 안)');
  assert.deepEqual(evs, [{ id: 'm01', kind: 'research' }]);
  // 다음 단계 · 다른 연구
  assert.deepEqual(O.research.buy('m01', 'jet'), { ok: true, lv: 1, cost: 35 });
  assert.equal(Z.save.get().res.dat, 35);
  assert.deepEqual(O.research.buy('m01', 'cell'), { ok: false, why: 'dat' }, '둘째 단계 70 은 자료 35 로 못 산다');
});

test('research.buy 실패: 자료 모자람 · 최대 · 분석실 쉼 · 모르는 연구 · 없는 땅 — 저장 바이트·rev 불변, 이벤트 없음', () => {
  const { Z, st } = boot();
  setup(Z, [{ id: 'm01', m: BAL }], { dat: 29 });
  const O = Z.outpostOps; const evs = evsOf(Z);
  const check = (call, why) => {
    const raw = rawSave(st), rev = Z.save.get().rev;
    assert.deepEqual(call(), { ok: false, why });
    assert.equal(rawSave(st), raw, why + ' 바이트 불변'); assert.equal(Z.save.get().rev, rev);
  };
  check(() => O.research.buy('m01', 'cell'), 'dat');
  check(() => O.research.buy('m01', 'zzz'), 'none');
  check(() => O.research.buy('m01', null), 'none');
  check(() => O.research.buy('m01', '__proto__'), 'none');
  check(() => O.research.buy('m99', 'cell'), 'none');
  check(() => O.research.buy('m06', 'cell'), 'none');                 // 거점이 아니다
  Z.save.commit((s) => { s.res.dat = 9999; s.bs.ot = SZFO().research.set(0, 'thump', 1); });
  check(() => O.research.buy('m01', 'thump'), 'max');
  setup(Z, [{ id: 'm01', m: [['ha', 1, 6], ['lb', 1, 5]] }], { dat: 9999 });
  check(() => O.research.buy('m01', 'cell'), 'lab');
  setup(Z, [{ id: 'm01', m: [['ha', 1, 6], ['rt', 2, 5]] }], { dat: 9999 });
  check(() => O.research.buy('m01', 'cell'), 'lab');
  assert.deepEqual(evs, []);
});

test('research.buy: 모든 개척지를 먼저 굴린다 — 두 땅의 acc 는 옛 배율로 굳고, 산 뒤 시간만 새 배율', () => {
  const { Z } = boot();
  setup(Z, [{ id: 'm01', m: POOR }, { id: 'm06', b: 'foundry', m: POOR }], { dat: 100 });
  const base0 = { m01: JSON.parse(J(bs(Z).b.m01)), m06: JSON.parse(J(bs(Z).b.m06)) };
  const bs0 = JSON.parse(J(bs(Z)));
  const t1 = clock + 4 * H, t2 = clock + 6 * H;
  // 기준: 산 시각까지는 ot 0 으로, 그 뒤는 새 ot 로 굴린 값
  const envAt = (id, now, ot) => Object.assign({}, Z.econ.outpostEnv(now)[id], { ot });
  const ref = {};
  ['m01', 'm06'].forEach((id) => {
    const a = SZFO().advance({ base: base0[id], bs: bs0, env: envAt(id, t1, 0), now: t1 });
    const naive = SZFO().advance({ base: base0[id], bs: bs0, env: envAt(id, t1, SZFO().research.set(0, 'cell', 1)), now: t1 });
    ref[id] = { a, naive };
    assert.notEqual(J(a.base.acc), J(naive.base.acc), id + ': 시험이 의미 있으려면 배율이 acc 를 바꿔야 한다');
  });
  clock = t1;
  assert.equal(Z.outpostOps.research.buy('m01', 'cell').ok, true);
  const nb = bs(Z).b;
  ['m01', 'm06'].forEach((id) => {
    assert.equal(nb[id].t, t1, id + ' 굴러서 t 가 산 시각');
    assert.equal(J(nb[id].acc), J(ref[id].a.base.acc), id + ' acc = 옛 배율로 굳은 값');
  });
  // 산 뒤 2시간은 새 배율: 두 땅 모두 ot 1 환경으로 굴린 값과 같다
  clock = t2;
  ['m01', 'm06'].forEach((id) => {
    const env = Z.econ.outpostEnv(t2)[id];
    assert.equal(SZFO().research.lv(env.ot, 'cell'), 1);
    const want = SZFO().advance({ base: nb[id], bs: bs(Z), env, now: t2 }).base.acc;
    const got = Z.outpostOps.view(id, t2).base.acc;
    assert.equal(J(got), J(want), id);
    assert.ok(want.dat !== nb[id].acc.dat || want.aly !== nb[id].acc.aly || want.prp !== nb[id].acc.prp, id + ' 새 배율로 더 쌓였다');
  });
});

test('research.buy: 앞서간(미래) base.t 는 당겨서 굴린다 · 두 번 눌러도 한 단계(두 번째는 값이 올라 자료가 모자라면 dat)', () => {
  const { Z } = boot();
  setup(Z, [{ id: 'm01', m: BAL }], { dat: 35 });
  Z.save.commit((s) => { s.bs.b.m01.t = clock + 5 * H; });
  const O = Z.outpostOps;
  assert.equal(O.research.buy('m01', 'cell').ok, true);
  assert.ok(bs(Z).b.m01.t <= clock, '미래 t 는 지금 이하로');
  assert.deepEqual(O.research.buy('m01', 'cell'), { ok: false, why: 'dat' });
  assert.equal(SZFO().research.lv(bs(Z).ot, 'cell'), 1);
});

test('읽기 전용·더 새 판: research.buy · fab.take · seen 은 why none 으로 실패하고 저장 바이트가 그대로', () => {
  // ① 더 새 판의 저장(v 3): 이 판은 읽기만 한다
  const { Z, st } = boot();
  setup(Z, [{ id: 'm01', m: BAL, kq: 1.5 }], { dat: 500 });
  const o = JSON.parse(rawSave(st)); o.v = 3;
  const newer = J(o);
  st.set('szf_save', newer);
  const { Z: N } = boot(st);
  const raw = rawSave(st);
  assert.equal(raw, newer);
  const O = N.outpostOps;
  assert.deepEqual(O.research.buy('m01', 'cell'), { ok: false, why: 'none' });
  assert.deepEqual(O.fab.take('m01'), { ok: false, why: 'none' });
  assert.deepEqual(O.seen(8), { ok: false, why: 'none' });
  assert.equal(rawSave(st), raw);
  // ② 더 새 개척지 판(bs.v 3): 규칙이 모르는 bs 는 읽지도 쓰지도 않는다
  const b = boot(); const Y = b.Z;
  setup(Y, [{ id: 'm01', m: BAL, kq: 1.5 }], { dat: 500 });
  Y.save.commit((s) => { s.bs.v = 4; });
  const raw2 = rawSave(b.st), rev2 = Y.save.get().rev;
  const P = Y.outpostOps;
  assert.deepEqual(P.research.buy('m01', 'cell'), { ok: false, why: 'none' });
  assert.deepEqual(P.fab.take('m01'), { ok: false, why: 'none' });
  assert.deepEqual(P.seen(8), { ok: false, why: 'none' });
  assert.equal(P.research.view('m01'), null);
  assert.equal(rawSave(b.st), raw2); assert.equal(Y.save.get().rev, rev2);
  assert.equal(bs(Y).v, 4, 'sanitize 는 더 새 판 bs 를 그대로 둔다');
});

/* ═════════════════════════ fab.take ═════════════════════════ */
test('fab.take: 선반의 온전한 키트만 · 한 번의 commit · kq 는 남는 만큼 · 이벤트', () => {
  const { Z } = boot();
  setup(Z, [{ id: 'm01', m: BAL, kq: 1.5 }]);
  const O = Z.outpostOps; const evs = evsOf(Z);
  assert.equal(O.view('m01').fab.ready, 1);
  const rev0 = Z.save.get().rev, kit0 = bs(Z).kit | 0;
  assert.deepEqual(O.fab.take('m01'), { ok: true, n: 1 });
  assert.equal(Z.save.get().rev, rev0 + 1);
  assert.equal(bs(Z).kit, kit0 + 1);
  assert.ok(Math.abs(bs(Z).b.m01.kq - 0.5) < 1e-9, 'kq ' + bs(Z).b.m01.kq);
  assert.deepEqual(evs, [{ id: 'm01', kind: 'fab' }]);
  assert.deepEqual(O.fab.take('m01'), { ok: false, why: 'empty' });
  assert.equal(bs(Z).kit, kit0 + 1); assert.equal(Z.save.get().rev, rev0 + 1, '실패는 쓰지 않는다');
  // 선반 2 개 → 한 번에 둘
  Z.save.commit((s) => { s.bs.b.m01.kq = 2; s.bs.kit = 0; });
  assert.deepEqual(O.fab.take('m01'), { ok: true, n: 2 });
  assert.equal(bs(Z).kit, 2); assert.equal(bs(Z).b.m01.kq, 0);
});

test('fab.take: 재고 상한 6 — 5 면 하나만 꺼내고 선반에 남기며, 6 이면 kit 로 거절 · 공방 없음 · 공사 중이면 none', () => {
  const { Z, st } = boot();
  setup(Z, [{ id: 'm01', m: BAL, kq: 2 }]);
  const O = Z.outpostOps;
  Z.save.commit((s) => { s.bs.kit = 5; });
  assert.deepEqual(O.fab.take('m01'), { ok: true, n: 1 });
  assert.equal(bs(Z).kit, 6); assert.ok(Math.abs(bs(Z).b.m01.kq - 1) < 1e-9);
  const raw = rawSave(st);
  assert.deepEqual(O.fab.take('m01'), { ok: false, why: 'kit' });
  assert.equal(rawSave(st), raw);
  setup(Z, [{ id: 'm01', m: without(BAL, 'fb'), kq: 2 }]);
  assert.deepEqual(O.fab.take('m01'), { ok: false, why: 'none' });
  assert.deepEqual(O.fab.take('m99'), { ok: false, why: 'none' });
  // 공사 중인 공방
  setup(Z, [{ id: 'm01', m: BAL, kq: 2 }]);
  Z.save.commit((s) => { s.bs.b.m01.m = s.bs.b.m01.m.map((r) => (r[0] === 'fb' ? [r[0], r[1], r[2], clock + 10 * H, 0] : r)); });
  assert.deepEqual(O.fab.take('m01'), { ok: false, why: 'none' });
});
function without(list, ...codes) { return list.filter((r) => !codes.includes(r[0])); }

test('fab.take 와 view().fab: 가동 중인 공방은 수령 창 안에서 시간이 지나면 선반이 찬다', () => {
  const { Z } = boot();
  setup(Z, [{ id: 'm01', m: BAL }]);
  const O = Z.outpostOps;
  assert.equal(O.view('m01', clock).fab.ready, 0);
  const f4 = O.view('m01', clock + 4 * H).fab;
  assert.equal(f4.work, true); assert.ok(f4.kq > 0.45 && f4.kq < 0.55, 'kq ' + f4.kq);
  clock += 8 * H;
  const f8 = O.view('m01').fab;
  assert.equal(f8.ready, 1);
  assert.deepEqual(O.fab.take('m01'), { ok: true, n: 1 });
});

/* ═════════════════════════ seen ═════════════════════════ */
test('seen: 비트를 켠다 · 이미 켜졌으면 쓰지 않는다 · 잘못된 비트는 거절 · view().nw 로 보인다', () => {
  const { Z } = boot();
  setup(Z, [{ id: 'm01', m: BAL }]);
  const O = Z.outpostOps; const evs = evsOf(Z);
  assert.equal(O.view('m01').nw, 0); assert.equal(bs(Z).nw, undefined);
  const rev0 = Z.save.get().rev;
  assert.deepEqual(O.seen(8), { ok: true });
  assert.equal(bs(Z).nw, 8); assert.equal(Z.save.get().rev, rev0 + 1);
  assert.deepEqual(O.seen(8), { ok: true }); assert.equal(Z.save.get().rev, rev0 + 1, '이미 켜졌다 → 쓰지 않는다');
  assert.deepEqual(O.seen(1), { ok: true }); assert.equal(bs(Z).nw, 9);
  assert.deepEqual(O.seen(2), { ok: true }); assert.deepEqual(O.seen(4), { ok: true }); assert.equal(bs(Z).nw, 15);
  [0, 3, 5, 16, -1, 'x', null, undefined, 1.5].forEach((b) => assert.equal(O.seen(b).ok, false, String(b)));
  assert.equal(bs(Z).nw, 15);
  assert.equal(O.view('m01').nw, 15);
  assert.ok(evs.length >= 1 && evs.every((e) => e.kind === 'seen'));
  // 바깥 키: nw 는 15 를 넘지 못한다(sanitize)
  Z.save.commit((s) => { s.bs.nw = 99; });
  assert.ok(bs(Z).nw >= 0 && bs(Z).nw <= 15);
});

/* ═════════════════════════ view 의 새 필드 ═════════════════════════ */
test('view: fab · lab · gate · nw 필드(안내 중이면 gate 참, 먼 곳은 안내 문이 없다)', () => {
  const { Z } = boot();
  setup(Z, [{ id: 'm01', m: BAL, kq: 1 }], { tut: 0 });
  const O = Z.outpostOps;
  let v = O.view('m01');
  assert.equal(v.gate, true); assert.equal(v.lab, 'work'); assert.equal(v.nw, 0);
  assert.deepEqual(Object.keys(v.fab).sort(), ['built', 'full', 'has', 'kq', 'nextMs', 'prog', 'rate', 'ready', 'stalled', 'work']);
  assert.equal(v.fab.has, true); assert.equal(v.fab.ready, 1);
  Z.save.commit((s) => { s.bs.tut = 2047; });
  assert.equal(O.view('m01').gate, false);
  // 열지 않은 땅도 필드가 있다
  const { Z: Y } = boot();
  Y.save.commit((s) => { s.col = [{ id: 'm01', b: 'ice', lv: 1 }]; });
  const u = Y.outpostOps.view('m01');
  assert.equal(u.opened, false); assert.equal(u.lab, 'none'); assert.equal(u.fab.has, false); assert.equal(u.nw, 0);
  // 햇빛이 약한 곳(phi < 0.5)은 안내가 돌지 않는다
  const ids = Object.keys(globalThis.SZF.outpostData.SITES);
  const far = ids.find((id) => { const e = Y.econ; Y.save.commit((s) => { s.col = [{ id, b: 'ice', lv: 1 }]; }); const env = Y.econ.outpostEnv(clock)[id]; return env && env.phi < 0.5; });
  assert.ok(far, '먼 곳 하나');
  Y.save.commit((s) => { s.col = [{ id: far, b: 'ice', lv: 1 }]; s.bs.tut = 0; });
  assert.equal(Y.outpostOps.view(far).gate, false);
});

/* ═════════════════════════ cxOf.tech (진동 탐침) ═════════════════════════ */
test('thump 연구: 지층 두드리기 한도의 빗나감이 한 번 늘어난다(없으면 그대로)', () => {
  const missOf = (lv) => {
    const { Z } = boot();
    setup(Z, [{ id: 'm01', m: BAL }]);
    if (lv) Z.save.commit((s) => { s.bs.ot = SZFO().research.set(0, 'thump', lv); });
    const r = Z.outpostOps.survey.start('m01');
    assert.equal(r.ok, true, r.why);
    return r.limits;
  };
  const a = missOf(0), b = missOf(1);
  assert.equal(b.miss, a.miss + globalThis.SZF.outpostData.SURVEY.missTech);
  assert.equal(b.taps, a.taps);
});

/* ═════════════════════════ 게으른 v 올림 ═════════════════════════ */
test('분석실을 놓은 commit 뒤 저장의 bs.v 는 2, 철거하면 다시 1 (새 모듈이 없으면 처음부터 1)', () => {
  const { Z, st } = boot();
  const stored = () => JSON.parse(rawSave(st)).bs;
  setup(Z, [{ id: 'm01', m: [['ha', 1, 6], ['rt', 2, 5]] }], { aly: 2000 });
  assert.equal(stored().v, 1, '새 모듈 없음');
  const O = Z.outpostOps;
  const p = O.place('m01', 'lab', 1, 5);
  assert.equal(p.ok, true, p.why);
  assert.equal(stored().v, 2, '공사 중이어도 2');
  assert.equal(bs(Z).v, 2);
  const r = O.remove('m01', 1, 5);
  assert.equal(r.ok, true, r.why);
  assert.equal(stored().v, 1, '다 철거하면 1');
  // 직접 적은 새 코드도 같은 규칙
  setup(Z, [{ id: 'm01', m: BAL }]);
  assert.equal(stored().v, 2);
  setup(Z, [{ id: 'm01', m: without(BAL, 'lb', 'fb') }]);
  assert.equal(stored().v, 1);
});

test('안내 중에는 분석실을 못 놓고(locked), 안내를 끝내면 놓인다 — 저장 거래도 같은 문', () => {
  const { Z } = boot();
  setup(Z, [{ id: 'm01', m: [['ha', 1, 6], ['rt', 2, 5]] }], { aly: 2000, tut: 0 });
  const O = Z.outpostOps;
  const a = O.place('m01', 'lab', 1, 5);
  assert.deepEqual([a.ok, a.why], [false, 'locked']);
  Z.save.commit((s) => { s.bs.tut = 2047; });
  assert.equal(O.place('m01', 'lab', 1, 5).ok, true);
});
