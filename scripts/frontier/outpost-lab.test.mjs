// outpost-lab.test.mjs - 개척지 세 번째 조각(분석실·키트 공방·집광 거울·연구) 규칙 시험.
//   실행: node --test scripts/frontier/outpost-lab.test.mjs      설계: docs/spacez_frontier/OUTPOST_LAB.md
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadOutpost, fuzzOne } from './outpost-sim.mjs';

const Z = loadOutpost();
const DD = globalThis.SZF.outpostData;
const H = 3600000, CL = 1e6;
const J = (x) => JSON.stringify(x);
function deepFreeze(o) { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(deepFreeze); } return o; }
const clone = (x) => JSON.parse(JSON.stringify(x));
function near(a, b, tol = 1e-9, msg = '') { assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b)), msg + ' ' + a + ' vs ' + b); }
function mkEnv(o) { return Object.assign({ id: 'm01', lv: 1, kind: 'ice', sec: 1, pal: 'moon', phi: 1, remote: true, created: 1000, claim: CL, capH: 8, now: CL }, o); }
// [코드, x, y, 완공 시각(없으면 0)] 목록으로 개척지 만들기. 쓰는 칸은 전부 허브 둘레(고리 1~2)라 어느 id·레벨에서도 바위가 아니다
function mkBase(list, o) {
  const b = Z.newBase('m01', CL);
  b.m = list.map((r) => [r[0], r[1], r[2], r[3] || 0, 0]);
  return Object.assign(b, o || {});
}
const BSQ = () => Object.assign(Z.emptyBs(), { fk: 31 });
const adv = (base, env, now, bs) => Z.advance({ base, bs: bs || BSQ(), env, res: {}, now });
// 균형 땅: 거주 1 · 전지 2 · 분석실 · 제련로 · 공방. 일꾼 3(허브 1 + 거주 2), 전력 16 = 쓰는 16(거주 2 + 4 + 5 + 5) -> eta 1, 균형 켜짐
const BAL = [['ha', 1, 6], ['rt', 2, 5], ['rt', 3, 5], ['lb', 1, 5], ['sm', 4, 5], ['fb', 4, 6]];
const without = (list, ...codes) => list.filter((r) => !codes.includes(r[0]));

test('표: 코드·V·모듈 값·연구 합계(790)', () => {
  assert.equal(Z.V, 3); assert.deepEqual(DD.V2_CODES, ['lb', 'fb', 'mi']);
  assert.equal(Z.CODE.lab, 'lb'); assert.equal(Z.CODE.fab, 'fb'); assert.equal(Z.CODE.mir, 'mi');
  assert.equal(Z.ID.lb, 'lab'); assert.equal(Z.ID.fb, 'fab'); assert.equal(Z.ID.mi, 'mir');
  const M = DD.MODS;
  assert.deepEqual([M.lab.aly, M.lab.secs, M.lab.draw, M.lab.crew, M.lab.max, M.lab.tall], [60, 180, 4, 1, 3, 0]);
  assert.deepEqual([M.fab.aly, M.fab.secs, M.fab.draw, M.fab.crew, M.fab.max, M.fab.tall], [80, 300, 5, 1, 1, 0]);
  assert.deepEqual([M.mir.aly, M.mir.secs, M.mir.draw, M.mir.crew, M.mir.max, M.mir.tall], [16, 30, 0, 0, 4, 0]);
  [M.lab, M.fab, M.mir].forEach((m) => { assert.equal(m.dat, 0); assert.equal(m.kit, 0); });
  assert.equal(DD.MAX_MODS, 34);
  assert.deepEqual([DD.OUT.labDat, DD.OUT.obsLab, DD.OUT.fabHours, DD.OUT.fabShelf], [1.6, 1.25, 8, 2]);
  assert.deepEqual([DD.ECON.mirBoost, DD.ECON.mirNeedSol, DD.ECON.mirPhiMin], [0.5, 1, 0.4]);
  let sum = 0; DD.RESEARCH.ORDER.forEach((id) => { sum += DD.RESEARCH.T[id].cost.reduce((a, b) => a + b, 0); });
  assert.equal(sum, 790);
  assert.deepEqual(Z.research.ids(), ['cell', 'auto', 'thump', 'jet', 'mold']);
  // 섹터 승수는 일반 규칙: 섹터 3 이면 60 -> 78, 처음 5건은 4초
  const bs = Object.assign(Z.emptyBs(), { nb: 99 });
  assert.equal(Z.cost('lab', mkEnv({ sec: 1 }), bs).aly, 60); assert.equal(Z.cost('lab', mkEnv({ sec: 3 }), bs).aly, 78);
  assert.equal(Z.cost('fab', mkEnv({}), bs).secs, 300); assert.equal(Z.cost('mir', mkEnv({}), bs).secs, 30);
  assert.equal(Z.cost('lab', mkEnv({}), Z.emptyBs()).secs, 4);
  // 한국어·영어 이름
  ['lab', 'fab', 'mir'].forEach((id) => { assert.ok(DD.TEXT.ko['op.mod.' + id]); assert.ok(DD.TEXT.en['op.mod.' + id]); });
});

test('분석실: 자료 1.6/h x 활기 1.2 x 균형 1.1 = 2.112 · 관측 코어 x1.25 는 Lv1 상한 2.4 에서 잘린다', () => {
  const b = mkBase(BAL);
  const S = Z.steady(b, mkEnv({ lv: 2 }), CL);
  assert.equal(S.lab, 1); assert.equal(S.bal, true); assert.equal(S.eta, 1);
  near(S.rate.dat, 1.6 * 1.2 * 1.1); near(S.labRate, S.rate.dat); near(S.rateCapped.dat, 2.112);
  const O1 = Z.steady(b, mkEnv({ lv: 1, kind: 'obs' }), CL), O2 = Z.steady(b, mkEnv({ lv: 2, kind: 'obs' }), CL);
  near(O1.rate.dat, 2.64); near(O1.rateCapped.dat, 2.4);                   // 상한 = CAP_PER_LV.dat x lv
  near(O2.rate.dat, 2.64); near(O2.rateCapped.dat, 2.64);
  // 균형이 없으면(일하는 일꾼 < 3) 1.6 x 1.2
  const U = Z.steady(mkBase(without(BAL, 'sm', 'fb')), mkEnv({ lv: 2 }), CL);
  assert.equal(U.bal, false); near(U.rate.dat, 1.92);
  // 두 채 · 세 채는 Lv 상한 안(2.11 x 2 = 4.22 <= 4.8)
  const two = Z.steady(mkBase(BAL.concat([['lb', 3, 4]]), {}), mkEnv({ lv: 2 }), CL);
  assert.equal(two.lab, 2, '일꾼 3 을 분석실 둘 + 제련로가 쓴다');
  assert.equal(two.tiles['4,6'], 'idle:crew', '가장 늦게 지은 공방이 일꾼을 못 받는다(완공 순 배정)');
  assert.equal(two.bal, false, '쉬는 일꾼 모듈이 있으면 균형이 꺼진다');
  near(two.rate.dat, 2 * 1.6 * 1.2); near(two.rateCapped.dat, 3.84);
  // 분석실 말고는 자료를 못 만든다: 분석실이 없으면 dat 0
  assert.equal(Z.steady(mkBase(without(BAL, 'lb')), mkEnv({ lv: 2 }), CL).rate.dat, 0);
});

test('분석실이 쉬는 이유: 전력 · 일꾼 · 이어짐 · 공사 · 없음 — labState 순위는 work 가 가장 좋다', () => {
  const st = (list, env) => Z.research.labState(mkBase(list), env || mkEnv({}), CL);
  assert.equal(st([['ha', 1, 6]]), 'none');
  assert.equal(Z.research.labState(null, mkEnv({}), CL), 'none');
  assert.equal(st(BAL), 'work');
  assert.equal(st([['ha', 1, 6], ['lb', 1, 5]]), 'idle:power');                              // 발전이 없다
  assert.equal(st([['rt', 3, 5], ['sm', 4, 6, 0], ['lb', 4, 5, 100]]), 'idle:crew');           // 허브 일꾼 1 은 먼저 지은 제련로가 쓴다
  const rk = Z.rocks('m01', 1000, 1)[0], lone = (rk.x === 0 && rk.y === 5) ? [5, 5] : [0, 5];
  assert.equal(st([['rt', 3, 5], ['lb', lone[0], lone[1]]]), 'link');                          // 고리 안이지만 이어지지 않은 칸
  assert.equal(st([['rt', 3, 5], ['lb', 0, 3]]), 'off');                                       // 안개 속(열리지 않은 고리) 칸
  assert.equal(st([['rt', 3, 5], ['lb', 4, 5, CL + H]]), 'build');
  // 두 채 중 하나만 일해도 work
  assert.equal(st(BAL.concat([['lb', 3, 4]])), 'work');
  // 분석실이 일 못 하면 자료도 0
  assert.equal(Z.steady(mkBase([['ha', 1, 6], ['lb', 1, 5]]), mkEnv({}), CL).rate.dat, 0);
});

test('공방: 선반은 8시간에 1개 · 2 에서 멈춘다 · 창 밖에서는 안 쌓인다 · 금형 +20%/단계', () => {
  const env = mkEnv({});
  const b = mkBase(BAL);
  const S = Z.steady(b, env, CL);
  near(S.fabRate, 1 / 8);
  const bs = BSQ();
  const a8 = adv(b, env, CL + 8 * H, bs);
  near(a8.base.kq, 1, 1e-9); assert.equal(a8.bs, bs, 'bs 는 건드리지 않는다');
  near(adv(b, env, CL + 20 * H).base.kq, 1, 1e-9, '창 8시간이 닫히면 거기서 멈춘다');
  near(adv(b, mkEnv({ capH: 12 }), CL + 30 * H).base.kq, 1.5, 1e-9, '창 12시간');
  // 선반 2 칸에서 멈춘다
  assert.equal(adv(Object.assign(mkBase(BAL), { kq: 1.9 }), env, CL + 8 * H).base.kq, 2);
  assert.equal(adv(Object.assign(mkBase(BAL), { kq: 2 }), env, CL + 8 * H).base.kq, 2);
  // 창 밖(수령 시각 이전)에는 안 쌓이고 키도 안 생긴다
  const late = adv(mkBase(BAL, { t: CL + 9 * H }), env, CL + 12 * H);
  assert.equal(late.base.kq, undefined);
  assert.equal(adv(mkBase(BAL, { t: CL + 9 * H, kq: 0.5 }), env, CL + 12 * H).base.kq, 0.5);
  // 금형: 단계마다 +20%
  const e2 = mkEnv({ ot: Z.research.set(0, 'mold', 2) });
  near(adv(b, e2, CL + 8 * H).base.kq, 1.4, 1e-9); near(Z.steady(b, e2, CL).fabRate, 1.4 / 8);
  near(adv(b, mkEnv({ ot: Z.research.set(0, 'mold', 1) }), CL + 8 * H).base.kq, 1.2, 1e-9);
  // 공방이 없으면 쌓이지도 않고 있던 선반은 그대로
  assert.equal(adv(mkBase(without(BAL, 'fb')), env, CL + 8 * H).base.kq, undefined);
  assert.equal(adv(mkBase(without(BAL, 'fb'), { kq: 0.7 }), env, CL + 8 * H).base.kq, 0.7);
  // 일꾼·전력이 모자라 쉬면 안 쌓인다
  assert.equal(adv(mkBase([['ha', 1, 6], ['fb', 4, 6]]), env, CL + 8 * H).base.kq, undefined);
  // 수령(collectAll)은 선반을 건드리지 않는다
  const bs2 = BSQ(); bs2.b = { m01: Object.assign(mkBase(BAL), { kq: 1.3 }) };
  const col = Z.collectAll(bs2, { m01: env }, CL + 2 * H);
  assert.ok(col.bs.b.m01.kq >= 1.3 + 0.25 - 1e-9 && col.bs.b.m01.kq <= 2);
});

test('공방: ready 는 1e-6 눈금 · 선반이 쪼개 굴려도 같다 · 8시간 x 1/8 이 열린다', () => {
  const env = mkEnv({});
  const s = (kq) => Z.fab.state(mkBase(BAL, { kq }), env, CL);
  assert.equal(s(0.9999995).ready, 1); assert.equal(s(0.99999).ready, 0); assert.equal(s(1.5).ready, 1); assert.equal(s(2).ready, 2);
  // 8 번 쪼개 굴려도 정확히 하나가 열린다
  let cur = mkBase(BAL), t = CL;
  for (let i = 0; i < 8; i++) { const r = adv(cur, env, t + H); cur = r.base; t += H; }
  assert.equal(Z.fab.state(cur, env, t).ready, 1);
  const one = adv(mkBase(BAL), env, CL + 8 * H).base.kq;
  near(cur.kq, one, 1e-9);
});

test('공방 state: has/built/work/rate/full/nextMs/stalled', () => {
  const env = mkEnv({});
  const none = Z.fab.state(mkBase(without(BAL, 'fb')), env, CL);
  assert.deepEqual([none.has, none.built, none.work, none.ready, none.rate, none.nextMs, none.full, none.stalled], [false, false, false, 0, 0, null, false, false]);
  const building = Z.fab.state(mkBase(without(BAL, 'fb').concat([['fb', 4, 6, CL + H]])), env, CL);
  assert.equal(building.has, true); assert.equal(building.built, false); assert.equal(building.work, false); assert.equal(building.rate, 0);
  // 일하는 중, 창 안에서 다음 키트가 나온다: 1시간 뒤 0.125 -> 7시간 남음 = 창 끝(8h)과 같음
  const w = Z.fab.state(mkBase(BAL, { kq: 0.125 }), env, CL + H);
  assert.equal(w.work, true); near(w.rate, 1 / 8); assert.equal(w.full, false); assert.equal(w.stalled, false);
  near(w.nextMs, 7 * H, 1e-9);
  // (a) 창이 열려 있고 일하는 중인데 이 창 안에 다음 키트가 안 끝난다 -> 멈춤 아님 · nextMs null · prog = 차오른 정도
  const st = Z.fab.state(mkBase(BAL, { kq: 0.3 }), env, CL + 6 * H);
  assert.equal(st.work, true); assert.equal(st.stalled, false); assert.equal(st.nextMs, null); near(st.prog, 0.3);
  const st0 = Z.fab.state(mkBase(BAL, { kq: 0 }), env, CL + 4 * H);
  assert.equal(st0.stalled, false); assert.equal(st0.nextMs, null); assert.equal(st0.prog, 0);
  // (b) 창이 이미 닫혔다 -> 멈춤(수령해야 다시 돈다)
  const cl = Z.fab.state(mkBase(BAL, { kq: 0.5 }), env, CL + 9 * H);
  assert.equal(cl.stalled, true); assert.equal(cl.nextMs, null); near(cl.prog, 0.5);
  // (c) 창 안에서 키트가 끝난다 -> nextMs 는 정확한 밀리초, 멈춤 아님 (kq 0.75 -> 2시간 뒤, 창은 6시간 남음)
  const fin = Z.fab.state(mkBase(BAL, { kq: 0.75 }), env, CL + 2 * H);
  assert.equal(fin.stalled, false); near(fin.nextMs, 2 * H, 1e-9); near(fin.prog, 0.75);
  // prog 는 온전한 키트를 뺀 나머지: kq 1.4 -> 0.4
  near(Z.fab.state(mkBase(BAL, { kq: 1.4 }), env, CL + H).prog, 0.4);
  // (d) 선반이 가득이면 멈춤도 nextMs 도 아니다 (창이 닫힌 뒤에도)
  const fu = Z.fab.state(mkBase(BAL, { kq: 2 }), env, CL + H);
  assert.equal(fu.full, true); assert.equal(fu.stalled, false); assert.equal(fu.nextMs, null); assert.equal(fu.ready, 2); assert.equal(fu.prog, 0);
  assert.equal(Z.fab.state(mkBase(BAL, { kq: 2 }), env, CL + 9 * H).stalled, false);
  // 일을 못 하면(전력 없음) rate 0 · stalled 아님
  const idle = Z.fab.state(mkBase([['ha', 1, 6], ['fb', 4, 6]]), env, CL + H);
  assert.equal(idle.work, false); assert.equal(idle.rate, 0); assert.equal(idle.stalled, false); assert.equal(idle.nextMs, null);
  // 수령 창이 없는(claim 0) env 에서도 안전: 쌓이지 않으므로 stalled
  assert.equal(Z.fab.state(mkBase(BAL), mkEnv({ claim: 0 }), CL).stalled, true);
});

test('fab.take: 온전한 키트만 · 재고 상한 6 · 이유 none/empty/kit · 입력은 안 바뀐다', () => {
  const env = mkEnv({});
  const base = deepFreeze(mkBase(BAL, { kq: 1.7 })), bs = deepFreeze(Object.assign(Z.emptyBs(), { kit: 2 }));
  const r = Z.fab.take({ base, bs, env, now: CL });
  assert.equal(r.ok, true); assert.equal(r.n, 1); near(r.base.kq, 0.7); assert.equal(r.bs.kit, 3);
  assert.equal(base.kq, 1.7); assert.equal(bs.kit, 2);
  // 둘 다 꺼내기
  const r2 = Z.fab.take({ base: mkBase(BAL, { kq: 2 }), bs: Object.assign(Z.emptyBs(), { kit: 1 }), env, now: CL });
  assert.equal(r2.n, 2); assert.equal(r2.base.kq, 0); assert.equal(r2.bs.kit, 3);
  // 재고 5 면 하나만
  const r3 = Z.fab.take({ base: mkBase(BAL, { kq: 2 }), bs: Object.assign(Z.emptyBs(), { kit: 5 }), env, now: CL });
  assert.equal(r3.n, 1); assert.equal(r3.base.kq, 1); assert.equal(r3.bs.kit, 6);
  // 재고 6 이면 kit, 선반 비면 empty, 공방 없으면 none
  assert.deepEqual(Z.fab.take({ base: mkBase(BAL, { kq: 2 }), bs: Object.assign(Z.emptyBs(), { kit: 6 }), env, now: CL }), { ok: false, why: 'kit' });
  assert.deepEqual(Z.fab.take({ base: mkBase(BAL, { kq: 0.99 }), bs: Z.emptyBs(), env, now: CL }), { ok: false, why: 'empty' });
  assert.deepEqual(Z.fab.take({ base: mkBase(BAL), bs: Z.emptyBs(), env, now: CL }), { ok: false, why: 'empty' });
  assert.deepEqual(Z.fab.take({ base: mkBase(without(BAL, 'fb'), { kq: 1 }), bs: Z.emptyBs(), env, now: CL }), { ok: false, why: 'none' });
  assert.deepEqual(Z.fab.take({ base: mkBase(without(BAL, 'fb').concat([['fb', 4, 6, CL + H]]), { kq: 1 }), bs: Z.emptyBs(), env, now: CL }), { ok: false, why: 'none' }, '공사 중인 공방에서는 못 꺼낸다');
  // 0.9999995 는 온전한 1
  const r4 = Z.fab.take({ base: mkBase(BAL, { kq: 0.9999995 }), bs: Z.emptyBs(), env, now: CL });
  assert.equal(r4.ok, true); assert.equal(r4.base.kq, 0);
  // 철거해도 선반은 땅에 남는다: 공방을 remove 해도 kq 는 그대로
  const rm = Z.remove({ base: mkBase(BAL, { kq: 1.2 }), bs: Z.emptyBs(), env, now: CL }, 4, 6);
  assert.equal(rm.ok, true); assert.equal(rm.base.kq, 1.2);
});

test('거울: 닿은 패널 전력 +50% (겹쳐도 한 번) · 그늘과 곱 · 안 이어지면 0 · 공사 중이면 0', () => {
  const env = mkEnv({});
  const P3 = [['so', 2, 5], ['so', 4, 5], ['so', 3, 4]];
  const S0 = Z.steady(mkBase(P3.concat([['so', 3, 5]])), env, CL);      // 거울 자리에 패널을 둔 비교용: 4장 12
  near(S0.gen, 12);
  const M1 = Z.steady(mkBase(P3.concat([['mi', 3, 5]])), env, CL);      // 거울 하나가 패널 3장에 닿는다
  near(M1.gen, 3 * 3 * 1.5);
  assert.equal(M1.glints.length, 3);
  M1.glints.forEach((g) => { assert.equal(g[1], '3,5'); assert.ok(['2,5', '4,5', '3,4'].includes(g[0])); assert.equal(M1.boost[g[0]], 1.5); });
  // 거울 둘이 같은 패널에 닿아도 +50% 는 한 번
  const M2 = Z.steady(mkBase(P3.concat([['mi', 3, 5], ['mi', 2, 4]])), env, CL);
  near(M2.gen, 13.5); assert.equal(M2.glints.length, 5); assert.equal(M2.boost['2,5'], 1.5);
  // 거울이 없는 패널은 1
  const M0 = Z.steady(mkBase(P3), env, CL);
  Object.keys(M0.boost).forEach((k) => assert.equal(M0.boost[k], 1)); assert.deepEqual(M0.glints, []);
  // 그늘과 곱: 거주 모듈이 서쪽에 있으면 패널 그늘 0.75 에 거울 1.5
  const SH = Z.steady(mkBase([['so', 2, 5], ['ha', 1, 5], ['mi', 2, 4]]), env, CL);
  near(SH.gen, 3 * 0.75 * 1.5); near(SH.shade['2,5'], 0.75);
  assert.equal(Z.steady(mkBase([['so', 2, 5], ['ha', 1, 5], ['mi', 2, 4]]), env, CL).tall.length, 1, '거울은 키가 크지 않아 그늘을 만들지 않는다');
  // 이어지지 않은 거울 · 공사 중 거울 · 이어지지 않은 패널은 효과 없음
  near(Z.steady(mkBase([['so', 2, 5], ['mi', 0, 3]]), env, CL).gen, 3);
  near(Z.steady(mkBase([['so', 2, 5], ['mi', 2, 4, CL + H]]), env, CL).gen, 3);
  near(Z.steady(mkBase([['so', 2, 5], ['mi', 2, 4, CL + H]]), env, CL + 2 * H).gen, 4.5, 1e-9, '완공되면 켜진다');
  // 거울은 일꾼·전력을 안 쓴다
  const mi = Z.steady(mkBase(P3.concat([['mi', 3, 5]])), env, CL);
  assert.equal(mi.draw, 0); assert.equal(mi.crew.need, 0);
  // 낮은 햇빛에서도 곱셈은 그대로(잠금은 놓기 규칙이 한다)
  near(Z.steady(mkBase([['so', 2, 5], ['mi', 2, 4]]), mkEnv({ phi: 0.43 }), CL).gen, 6 * 0.43 * 0.5 * 1.5);
});

test('연구: set/lv/clean 왕복 · 범위 밖 · 비용 · eff', () => {
  const R = Z.research;
  const max = { cell: 3, auto: 2, thump: 1, jet: 2, mold: 2 };
  let ot = 0;
  R.ids().forEach((id) => { for (let l = 0; l <= max[id]; l++) { assert.equal(R.lv(R.set(0, id, l), id), l); } assert.equal(R.max(id), max[id]); });
  // 서로 다른 필드는 안 섞인다
  ot = R.set(R.set(R.set(0, 'cell', 3), 'auto', 2), 'mold', 1);
  assert.deepEqual(R.ids().map((id) => R.lv(ot, id)), [3, 2, 0, 0, 1]);
  assert.equal(R.lv(R.set(ot, 'auto', 0), 'cell'), 3);
  // set 은 max 로 깎고 모르는 id 는 그대로
  assert.equal(R.lv(R.set(0, 'thump', 3), 'thump'), 1); assert.equal(R.set(5, 'nope', 2), 5); assert.equal(R.lv(7, 'nope'), 0); assert.equal(R.max('nope'), 0);
  // clean: 정수·0..1023 이 아니면 0, 필드마다 max 로 깎는다
  [-1, 1024, 1.5, NaN, Infinity, '5', null, undefined, {}].forEach((v) => assert.equal(R.clean(v), 0, String(v)));
  assert.equal(R.clean(1023), 3 | (2 << 2) | (1 << 4) | (2 << 6) | (2 << 8));
  assert.equal(R.clean(ot), ot); assert.equal(R.clean(0), 0);
  // 비용: 다음 단계 값(현재 단계를 받는다), 최대면 null
  assert.equal(R.cost('cell', 0), 30); assert.equal(R.cost('cell', 1), 70); assert.equal(R.cost('cell', 2), 150); assert.equal(R.cost('cell', 3), null);
  assert.equal(R.cost('auto', 1), 160); assert.equal(R.cost('thump', 0), 40); assert.equal(R.cost('thump', 1), null);
  assert.equal(R.cost('jet', 1), 90); assert.equal(R.cost('mold', 0), 45); assert.equal(R.cost('nope', 0), null);
  // eff
  assert.deepEqual(R.eff(0), { cell: 0, auto: 0, thump: 0, jet: 0, mold: 0 });
  const e = R.eff(R.clean(1023));
  near(e.cell, 0.15); assert.equal(e.auto, 2); assert.equal(e.thump, 1); near(e.jet, 0.2); near(e.mold, 0.4);
  near(R.eff(R.set(0, 'cell', 1)).cell, 0.05);
});

test('연구 canBuy/buy: 분석실 쉼 · 자료 모자람 · 최대 · 입력 불변', () => {
  const R = Z.research, env = mkEnv({});
  const cx = (list, ot, dat) => ({ base: mkBase(list), bs: deepFreeze(Object.assign(Z.emptyBs(), ot === undefined ? {} : { ot })), env, res: { dat }, now: CL });
  let p = R.canBuy(cx(BAL, 0, 100), 'cell');
  assert.deepEqual([p.ok, p.why, p.cost, p.lv], [true, null, 30, 0]);
  p = R.canBuy(cx(BAL, 0, 29.9), 'cell'); assert.deepEqual([p.ok, p.why, p.cost], [false, 'dat', 30]);
  p = R.canBuy(cx(BAL, R.set(0, 'cell', 3), 999), 'cell'); assert.deepEqual([p.ok, p.why, p.cost, p.lv], [false, 'max', null, 3]);
  p = R.canBuy(cx(without(BAL, 'lb'), 0, 999), 'cell'); assert.deepEqual([p.ok, p.why], [false, 'lab']);
  p = R.canBuy(cx([['ha', 1, 6], ['lb', 1, 5]], 0, 999), 'cell'); assert.deepEqual([p.ok, p.why], [false, 'lab'], '쉬는 분석실로는 못 산다');
  p = R.canBuy(cx(BAL, 0, 999), 'nope'); assert.deepEqual([p.ok, p.why], [false, 'none']);
  // 순서: max 가 lab 보다 먼저, lab 이 dat 보다 먼저
  assert.equal(R.canBuy(cx(without(BAL, 'lb'), R.set(0, 'thump', 1), 0), 'thump').why, 'max');
  assert.equal(R.canBuy(cx(without(BAL, 'lb'), 0, 0), 'cell').why, 'lab');
  // 사기
  const c = cx(BAL, 0, 100);
  const b = R.buy(c, 'cell');
  assert.equal(b.ok, true); assert.equal(b.lv, 1); assert.deepEqual(b.d, { dat: -30 }); assert.equal(R.lv(b.bs.ot, 'cell'), 1);
  assert.equal(c.bs.ot, 0, '입력은 안 바뀐다');
  Object.keys(c.bs).forEach((k) => { if (k !== 'ot') assert.equal(J(b.bs[k]), J(c.bs[k]), k); });
  const b2 = R.buy({ base: mkBase(BAL), bs: b.bs, env, res: { dat: 100 }, now: CL }, 'cell');
  assert.equal(b2.lv, 2); assert.deepEqual(b2.d, { dat: -70 }); assert.equal(R.lv(b2.bs.ot, 'cell'), 2);
  assert.deepEqual(R.buy(cx(BAL, 0, 5), 'cell'), { ok: false, why: 'dat', cost: 30, lv: 0 });
  assert.equal(R.buy(cx(BAL, 0, 100), 'nope').ok, false);
  // ot 가 없는 옛 bs 에서도 첫 구매가 ot 를 만든다
  const old = Z.emptyBs(); assert.equal('ot' in old, false);
  assert.equal(R.buy({ base: mkBase(BAL), bs: old, env, res: { dat: 100 }, now: CL }, 'auto').bs.ot, 1 << 2);
});

test('연구 효과: 셀 = 패널 전력 · 로봇 = 일꾼(식량 소비는 그대로) · 탐침 = eff', () => {
  const R = Z.research;
  // 셀: 패널 전력만 +5%/단계 (전지·거울 곱셈과 섞이지 않는다)
  const P = mkBase([['so', 2, 5], ['so', 3, 5], ['so', 4, 5], ['rt', 3, 4]]);
  const g0 = Z.steady(P, mkEnv({}), CL).gen;
  for (let l = 1; l <= 3; l++) near(Z.steady(P, mkEnv({ ot: R.set(0, 'cell', l) }), CL).gen, 9 * (1 + 0.05 * l) + 8, 1e-9, 'cell ' + l);
  near(g0, 17);
  // 셀 + 거울 + 그늘은 곱
  const Q = mkBase([['so', 2, 5], ['ha', 1, 5], ['mi', 2, 4]]);
  near(Z.steady(Q, mkEnv({ ot: R.set(0, 'cell', 2) }), CL).gen, 3 * 0.75 * 1.1 * 1.5);
  // 로봇: 일꾼 +1/단계, 먹지 않는다
  const W = mkBase([['rt', 3, 5], ['sm', 4, 6], ['lb', 4, 5, 100]]);
  const s0 = Z.steady(W, mkEnv({}), CL), s1 = Z.steady(W, mkEnv({ ot: R.set(0, 'auto', 1) }), CL), s2 = Z.steady(W, mkEnv({ ot: R.set(0, 'auto', 2) }), CL);
  assert.deepEqual([s0.crew.supply, s1.crew.supply, s2.crew.supply], [1, 2, 3]);
  assert.equal(s0.tiles['4,5'], 'idle:crew'); assert.equal(s1.tiles['4,5'], 'work');
  assert.equal(s0.food.use, s1.food.use); assert.equal(s0.food.use, s2.food.use); near(s0.food.use, 0.5);
  // 거주 모듈이 있어도 소비는 사람 수(허브 1 + 거주 2)만
  const Hh = mkBase([['ha', 1, 6], ['rt', 3, 5]]);
  near(Z.steady(Hh, mkEnv({ ot: R.set(0, 'auto', 2) }), CL).food.use, 1.5); near(Z.steady(Hh, mkEnv({}), CL).food.use, 1.5);
  // 탐침·노즐·금형은 calc 가 아니라 eff 가 말한다
  const e = R.eff(R.set(R.set(R.set(0, 'thump', 1), 'jet', 2), 'mold', 2));
  assert.equal(e.thump, 1); near(e.jet, 0.2); near(e.mold, 0.4);
});

test('advanceAll: 두 땅(하나는 미래 t) — 산 뒤에도 지나간 시간은 옛 배율로 남는다', () => {
  const R = Z.research;
  const L = [['so', 2, 5], ['ha', 1, 6], ['sm', 3, 5]];                  // 패널 하나 gen 3 / draw 7 -> eta 3/7: 셀이 산출을 바꾼다
  const envs0 = { m01: mkEnv({ id: 'm01' }), m06: mkEnv({ id: 'm06' }) };
  const b1 = mkBase(L), b2 = mkBase(L, { t: CL + 100 * H });
  const bs0 = deepFreeze(Object.assign(BSQ(), { b: { m01: b1, m06: b2 } }));
  const r0 = Z.steady(b1, envs0.m01, CL).rateCapped.aly;
  const ot3 = R.set(0, 'cell', 3), envs3 = { m01: mkEnv({ id: 'm01', ot: ot3 }), m06: mkEnv({ id: 'm06', ot: ot3 }) };
  const r3 = Z.steady(b1, envs3.m01, CL).rateCapped.aly;
  assert.ok(r3 > r0 * 1.1, '셀이 산출을 바꾼다 ' + r0 + ' ' + r3);
  const A = Z.advanceAll(bs0, envs0, CL + 4 * H);
  assert.equal(bs0.b.m01.t, CL, '입력은 안 바뀐다');
  assert.equal(A.b.m01.t, CL + 4 * H); assert.equal(A.b.m06.t, CL + 4 * H, '미래 t 는 당겨서 굴린다');
  near(A.b.m01.acc.aly, r0 * 4); near(A.b.m06.acc.aly, r0 * 4);
  const A2 = Object.assign({}, A, { ot: ot3 });
  const C = Z.advanceAll(A2, envs3, CL + 8 * H);
  near(C.b.m01.acc.aly, r0 * 4 + r3 * 4); near(C.b.m06.acc.aly, r0 * 4 + r3 * 4);
  const N = Z.advanceAll(Object.assign({}, bs0, { ot: ot3 }), envs3, CL + 8 * H);
  near(N.b.m01.acc.aly, r3 * 8);
  assert.ok(Math.abs(C.b.m01.acc.aly - N.b.m01.acc.aly) > 0.01, '굴리지 않고 사면 지나간 시간이 새 배율로 다시 계산된다');
  // envs 에 없는 땅·bs 에 없는 땅은 건드리지 않는다
  const only = Z.advanceAll(bs0, { m01: envs0.m01, m99: mkEnv({ id: 'm99' }) }, CL + 4 * H);
  assert.equal(only.b.m06, bs0.b.m06); assert.equal(only.b.m99, undefined);
  // 첫 분해기 선물 비트는 이어서 넘긴다(두 땅이 같은 선물을 두 번 받지 않는다)
  const E = [['so', 2, 5], ['so', 3, 5], ['so', 4, 5], ['ha', 1, 6], ['dr', 4, 6], ['el', 5, 6]];
  const gs = Object.assign(Z.emptyBs(), { fk: 0, b: { m01: mkBase(E, { vg: 3, w: 40 }), m06: mkBase(E, { vg: 3, w: 40 }) } });
  const G = Z.advanceAll(gs, { m01: mkEnv({ id: 'm01' }), m06: mkEnv({ id: 'm06' }) }, CL + H);
  assert.equal(G.fk & 8, 8);
  const gifts = ['m01', 'm06'].filter((id) => G.b[id].acc.prp > Z.steady(gs.b[id], mkEnv({}), CL).rateCapped.prp * 1 + 1e-6);
  assert.equal(gifts.length, 1, '선물은 한 번만');
});

test('잠금: 안내가 끝나야 열린다(밝은 곳) · 먼 곳은 안내 문 없음 · bs 가 없으면 닫힌다', () => {
  const res = { aly: 5000, dat: 5000 };
  const can = (id, list, env, bs, x, y) => Z.canPlace({ base: mkBase(list), bs, env, res, now: CL + 1 }, id, x, y);
  const tut = (n) => Object.assign(Z.emptyBs(), { tut: n });
  // 분석실: 거주 모듈 + 안내
  assert.equal(can('lab', [['ha', 1, 6]], mkEnv({}), tut(0), 1, 5).why, 'locked');
  assert.equal(can('lab', [['ha', 1, 6]], mkEnv({}), tut(2045), 1, 5).why, 'locked', '비트 하나라도 빠지면 안내 중');
  assert.equal(can('lab', [['ha', 1, 6]], mkEnv({}), tut(2047), 1, 5).ok, true);
  assert.equal(can('lab', [['ha', 1, 6]], mkEnv({}), tut(2046), 1, 5).ok, true, '비트 1(open)은 안 센다');
  assert.equal(can('lab', [['ha', 1, 6]], mkEnv({}), undefined, 1, 5).why, 'locked', 'bs 가 없으면 닫힌 쪽');
  assert.equal(can('lab', [['so', 2, 5]], mkEnv({}), tut(2047), 1, 5).why, 'locked', '거주 모듈이 먼저');
  assert.equal(can('lab', [['ha', 1, 6, CL + H]], mkEnv({}), tut(2047), 1, 5).why, 'locked', '공사 중인 거주는 안 센다');
  // 먼 곳(phi < 0.5)은 안내가 안 도니 안내 문이 없다
  const far = mkEnv({ id: 'm19', phi: 0.0011, sec: 4 });
  assert.equal(can('lab', [['ha', 1, 6]], far, tut(0), 1, 5).ok, true);
  assert.equal(can('lab', [['ha', 1, 6]], mkEnv({ phi: 0.43 }), tut(0), 1, 5).ok, true);
  assert.equal(can('lab', [['ha', 1, 6]], far, undefined, 1, 5).ok, true);
  assert.equal(can('lab', [], far, tut(0), 1, 5).why, 'locked');
  // 공방: 제련로
  assert.equal(can('fab', [['ha', 1, 6]], mkEnv({}), tut(2047), 4, 6).why, 'locked');
  assert.equal(can('fab', [['ha', 1, 6], ['sm', 4, 5]], mkEnv({}), tut(2047), 4, 6).ok, true);
  assert.equal(can('fab', [['ha', 1, 6], ['sm', 4, 5]], mkEnv({}), tut(1000), 4, 6).why, 'locked');
  assert.equal(can('fab', [['ha', 1, 6], ['sm', 4, 5]], far, tut(0), 4, 6).ok, true);
  // 거울: 패널 + phi >= 0.4 + 안내
  assert.equal(can('mir', [], mkEnv({}), tut(2047), 2, 4).why, 'locked');
  assert.equal(can('mir', [['so', 2, 5]], mkEnv({}), tut(2047), 2, 4).ok, true);
  assert.equal(can('mir', [['so', 2, 5]], mkEnv({}), tut(0), 2, 4).why, 'locked');
  assert.equal(can('mir', [['so', 2, 5]], mkEnv({ phi: 0.43 }), tut(0), 2, 4).ok, true, 'phi 0.43 은 안내가 없다');
  assert.equal(can('mir', [['so', 2, 5]], mkEnv({ phi: 0.13 }), tut(2047), 2, 4).why, 'locked', '세레스(0.13)는 거울 없음');
  assert.equal(can('mir', [['so', 2, 5]], mkEnv({ phi: 0.037 }), tut(2047), 2, 4).why, 'locked');
  assert.equal(can('mir', [['so', 2, 5, CL + H]], mkEnv({}), tut(2047), 2, 4).why, 'locked', '공사 중인 패널은 안 센다');
  // 개수 상한: 분석실 3 · 공방 1 · 거울 4
  assert.equal(can('lab', [['ha', 1, 6], ['lb', 1, 5], ['lb', 3, 4], ['lb', 4, 4]], mkEnv({}), tut(2047), 2, 4).why, 'max');
  assert.equal(can('fab', [['ha', 1, 6], ['sm', 4, 5], ['fb', 4, 6]], mkEnv({}), tut(2047), 3, 4).why, 'max');
  assert.equal(can('mir', [['so', 2, 5], ['mi', 1, 5], ['mi', 3, 4], ['mi', 4, 4], ['mi', 2, 4]], mkEnv({}), tut(2047), 4, 5).why, 'max');
  // 비용: 분석실 60, 공방 80, 거울 16
  const p = can('lab', [['ha', 1, 6]], mkEnv({}), Object.assign(tut(2047), { nb: 9 }), 1, 5);
  assert.equal(p.cost.aly, 60); assert.equal(p.cost.secs, 180); assert.equal(p.cost.kit, 0); assert.equal(p.cost.dat, 0);
});

test('tutPending: 밝은 곳(phi >= 0.5)에서 비트 2..1024 가 다 켜지기 전', () => {
  const T = (tut, phi) => Z.tutPending(Object.assign(Z.emptyBs(), { tut }), mkEnv({ phi }));
  assert.equal(T(0, 1), true); assert.equal(T(2046, 1), false); assert.equal(T(2047, 1), false); assert.equal(T(2046 & ~512, 1), true);
  assert.equal(T(0, 0.43), false); assert.equal(T(0, 0.0011), false); assert.equal(T(0, 0.5), true); assert.equal(T(0, 0.63), true);
  assert.equal(Z.tutPending(undefined, mkEnv({})), true); assert.equal(Z.tutPending(undefined, mkEnv({ phi: 0.1 })), false);
  assert.equal(Z.tutPending(Z.emptyBs(), undefined), false);
});

test('sanitize: ot · nw · kq 깎기, 없으면 안 생긴다, v 는 게으르게 올린다', () => {
  const S = (o) => Z.sanitize(o);
  const mk = (extra, m) => Object.assign(Z.emptyBs(), extra || {}, { b: m ? { m01: Object.assign(Z.newBase('m01', CL), { m: m }) } : {} });
  // 없으면 안 생긴다
  const base0 = S(Z.emptyBs());
  assert.equal('ot' in base0, false); assert.equal('nw' in base0, false); assert.equal(base0.v, 1);
  assert.equal('kq' in S(mk({}, [['so', 2, 5, 0, 0]])).b.m01, false);
  assert.equal('ot' in Z.emptyBs(), false); assert.equal('kq' in Z.newBase('m01', 1), false);
  // ot
  assert.equal(S(mk({ ot: 1023 })).ot, 667); assert.equal(S(mk({ ot: 1024 })).ot, 0); assert.equal(S(mk({ ot: -3 })).ot, 0);
  assert.equal(S(mk({ ot: 2.5 })).ot, 0); assert.equal(S(mk({ ot: 'x' })).ot, 0); assert.equal(S(mk({ ot: Z.research.set(0, 'cell', 2) })).ot, 2);
  // nw
  assert.equal(S(mk({ nw: 99 })).nw, 15); assert.equal(S(mk({ nw: 9 })).nw, 9); assert.equal(S(mk({ nw: -1 })).nw, 0); assert.equal(S(mk({ nw: 2.5 })).nw, 0); assert.equal(S(mk({ nw: 'a' })).nw, 0);
  // kq (공방 선반)
  const withKq = (v) => { const b = mk({}, [['fb', 4, 6, 0, 0]]); b.b.m01.kq = v; return S(b).b.m01.kq; };
  assert.equal(withKq(5), 2); assert.equal(withKq(-1), 0); assert.equal(withKq('x'), 0); assert.equal(withKq(NaN), 0); assert.equal(withKq(1.25), 1.25); assert.equal(withKq(2), 2);
  // 개수 상한(표): 분석실 3 · 공방 1 · 거울 4
  const many = [['lb', 1, 5], ['lb', 3, 4], ['lb', 4, 4], ['lb', 2, 4], ['fb', 4, 6], ['fb', 4, 5], ['mi', 0, 5], ['mi', 1, 4], ['mi', 5, 5], ['mi', 5, 4], ['mi', 0, 4]].map((r) => [r[0], r[1], r[2], 0, 0]);
  const cnt = S(mk({}, many)).b.m01.m.reduce((a, r) => { a[r[0]] = (a[r[0]] | 0) + 1; return a; }, {});
  assert.deepEqual(cnt, { lb: 3, fb: 1, mi: 4 });
  // v: 새 모듈이 하나라도 있으면(공사 중 · 옮기는 중 포함) 2, 다 없으면 1
  assert.equal(S(mk({}, [['so', 2, 5, 0, 0]])).v, 1);
  assert.equal(S(mk({}, [['so', 2, 5, 0, 0], ['lb', 1, 5, 0, 0]])).v, 2);
  assert.equal(S(mk({}, [['mi', 2, 4, 1e15, 0]])).v, 2, '공사 중');
  assert.equal(S(mk({}, [['fb', 4, 6, CL + 3000, -1]])).v, 2, '옮기는 중');
  assert.equal(S(mk({ v: 2 }, [['so', 2, 5, 0, 0]])).v, 1, '다 철거하면 다시 1');
  assert.equal(S(mk({ v: 1 }, [['lb', 1, 5, 0, 0]])).v, 2);
  // 다시 정리해도 같다(멱등)
  const once = S(mk({ ot: 5, nw: 3 }, [['lb', 1, 5, 0, 0], ['fb', 4, 6, 0, 0]]));
  assert.equal(J(S(once)), J(once)); assert.equal(once.v, 2);
  // v4 이상은 같은 참조 · 한 바이트도 안 바뀐다
  const fut = { v: 4, ot: 99999, nw: 77, zz: { a: 1 }, b: { m01: { m: [['lb', 1, 5, 0, 0]] } } };
  const keep = J(fut); assert.equal(S(fut), fut); assert.equal(J(fut), keep);
  // 키 순서: v 는 그대로 맨 앞 (옛 저장의 바이트 동일)
  assert.equal(Object.keys(S(Z.emptyBs()))[0], 'v');
});

test('deltaIf: dat · fab · 거울의 전력 미리보기', () => {
  const env = mkEnv({ lv: 2 });
  const cx = (list) => ({ base: mkBase(list), bs: BSQ(), env, res: {}, now: CL });
  const dl = Z.deltaIf(cx(without(BAL, 'lb')), 'lab', 1, 5);
  near(dl.dat, 2.112); assert.equal(dl.fab, 0); near(dl.pw.draw, 4); assert.equal(dl.cw.used, 1);
  const df = Z.deltaIf(cx(without(BAL, 'fb')), 'fab', 4, 6);
  near(df.fab, 1 / 8); near(df.dat, 2.112 - 1.92, 1e-9, '공방이 셋째 일하는 모듈이 되어 균형(+10%)이 켜진다'); near(df.pw.draw, 5);
  const dm = Z.deltaIf(cx([['so', 2, 5], ['so', 3, 5]]), 'mir', 2, 4);
  near(dm.pw.gen, 1.5); assert.equal(dm.pw.draw, 0); assert.equal(dm.dat, 0); assert.equal(dm.fab, 0);
  // 거울을 두 패널 사이에: +3
  near(Z.deltaIf(cx([['so', 2, 5], ['so', 3, 4], ['so', 3, 5]]), 'mir', 2, 4).pw.gen, 3);
  // 막힌 칸이면 0
  const z = Z.deltaIf(cx(BAL), 'lab', 1, 5);
  assert.equal(z.dat, 0); assert.equal(z.fab, 0);
  assert.equal(Z.deltaIf(cx(BAL), 'lab', 2, 6).dat, 0);
  // 기존 필드는 그대로
  const old = Z.deltaIf(cx([['so', 2, 5]]), 'sol', 3, 5);
  near(old.pw.gen, 3); assert.equal(old.dat, 0); assert.equal(old.fab, 0);
});

test('ot = 0 · 새 모듈 없음: steady 의 옛 필드는 env.ot 가 있든 없든 같고, 새 필드는 중립이다', () => {
  const SCRIPT = [['so', 2, 5], ['so', 4, 4], ['tu', 4, 5], ['tu', 3, 5], ['ha', 1, 6], ['gh', 1, 5], ['dr', 4, 6], ['el', 5, 6], ['so', 3, 4]];
  const sc = mkBase(SCRIPT, { vg: 0, tun: CL + 12 * H, tq: 2 });
  sc.m = sc.m.map((r) => (r[0] === 'gh' ? ['gh', 1, 5, 0, 0, 0, 0, 0, 0, 0, 0] : r));
  const A = Z.steady(sc, mkEnv({}), CL + 1000), B = Z.steady(sc, mkEnv({ ot: 0 }), CL + 1000);
  assert.equal(J(A), J(B));
  assert.equal(A.fabRate, 0); assert.equal(A.lab, 0); assert.equal(A.labRate, 0); assert.deepEqual(A.glints, []);
  Object.keys(A.boost).forEach((k) => assert.equal(A.boost[k], 1));
  assert.equal(Z.advance({ base: sc, bs: BSQ(), env: mkEnv({}), res: {}, now: CL + 5 * H }).base.kq, undefined, '공방이 없으면 kq 키가 안 생긴다');
  for (let s = 1; s <= 200; s++) {
    const { env, base } = fuzzOne(s);
    const b = clone(base); b.m = b.m.filter((m) => !['lb', 'fb', 'mi'].includes(m[0])); delete b.kq;
    const e1 = Object.assign({}, env); delete e1.ot; const e2 = Object.assign({}, env, { ot: 0 });
    assert.equal(J(Z.steady(b, e1, b.t + H)), J(Z.steady(b, e2, b.t + H)), 'seed ' + s);
  }
});

// 위 시험은 새 코드끼리 비교라 '옛 값과 같다'를 보장하지 못한다. 이쪽은 진짜 가드다.
// 아래 숫자 리터럴은 HEAD dd9089a0296 의 22-outpostdata.js·36-outpostrules.js(조각 3 이전)로 같은 땅 6곳(그늘 · 균형 포함)을 돌려 얻었다.
// 새 코드는 연구가 없고(ot 없음) 새 모듈이 없는 땅에서 이 값을 비트 단위로 그대로 내야 한다 — 근사 비교 없음.
test('HEAD(dd9089a0296) 고정값: 새 모듈·연구가 없는 땅 6곳(그늘 있는 땅 · 균형 켜진 땅 포함)의 steady·advance 가 옛 숫자와 정확히 같다', () => {
  const GH = ['gh', 1, 5, 0, 0, 0, 0, 0, 0, 0, 0];
  const BASES = {
    bright: { e: mkEnv({ lv: 1 }), m: [['so', 2, 5], ['so', 3, 5], ['ha', 1, 6], ['el', 4, 6], ['tu', 4, 5], ['so', 4, 4]] },
    mixed: { e: mkEnv({ lv: 3, kind: 'foundry', phi: 0.43, pal: 'mars' }), m: [['so', 2, 5], ['so', 3, 5], ['tu', 4, 5], ['so', 4, 4], ['ha', 1, 6], ['ha', 4, 6], GH, ['sm', 5, 6], ['el', 3, 4], ['tk', 1, 4], ['ba', 2, 4]] },
    far: { e: mkEnv({ lv: 2, kind: 'ice', phi: 0.0011, pal: 'dark' }), m: [['rt', 2, 5], ['rt', 3, 5], ['ha', 1, 6], ['dr', 4, 6], ['rt', 4, 5], ['el', 1, 5]] },
    under: { e: mkEnv({ lv: 2, kind: 'obs', phi: 0.3 }), m: [['so', 2, 5], ['ha', 1, 6], ['dr', 4, 6], ['sm', 3, 5], ['el', 4, 5]] },
    shade: { e: mkEnv({ lv: 2, kind: 'ice', phi: 1 }), m: [['so', 2, 5], ['so', 3, 5], ['ha', 1, 5], ['ha', 4, 5], ['tk', 3, 4], ['el', 1, 6], ['tu', 4, 6]] },
    bal: { e: mkEnv({ lv: 2, kind: 'ice', phi: 1 }), m: [['so', 2, 5], ['so', 3, 5], ['so', 4, 4], ['so', 4, 6], ['so', 2, 4], ['ha', 1, 6], ['tu', 4, 5], ['el', 3, 4], ['sm', 5, 6], ['dr', 5, 4]] }
  };
  const PIN = {
    bright: {tiles:{'2,5':'work','3,5':'work','1,6':'work','4,6':'work','4,5':'work','4,4':'work'},gen:9,draw:6,eta:1,supply:3,used:1,foodUse:1.5,rate:[6,0,0],rateCapped:[6,0,0],bal:false,acc:[34,0,0],w:5,f:12.5},
    mixed: {tiles:{'2,5':'work','3,5':'work','4,5':'work','4,4':'work','1,6':'work','4,6':'work','1,5':'work','5,6':'work','3,4':'work','1,4':'work','2,4':'work'},gen:4.644,draw:15,eta:0.3096,supply:5,used:3,foodUse:2.5,rate:[1.4860799999999998,1.0216800000000001,0],rateCapped:[1.4860799999999998,1.0216800000000001,0],bal:false,acc:[11.430399999999999,5.1084000000000005,0],w:15.356,f:7.5},
    far: {tiles:{'2,5':'work','3,5':'work','1,6':'work','4,6':'work','4,5':'work','1,5':'work'},gen:24,draw:9,eta:1,supply:3,used:2,foodUse:1.5,rate:[6,0,0],rateCapped:[6,0,0],bal:false,acc:[34,0,0],w:12.5,f:12.5},
    under: {tiles:{'2,5':'work','1,6':'work','4,6':'work','3,5':'work','4,5':'work'},gen:0.8999999999999999,draw:14,eta:0.06428571428571428,supply:3,used:3,foodUse:1.5,rate:[0.30857142857142855,0.1697142857142857,0],rateCapped:[0.30857142857142855,0.1697142857142857,0],bal:false,acc:[5.542857142857143,0.8485714285714285,0],w:19.517857142857142,f:12.5},
    shade: {tiles:{'2,5':'work','3,5':'work','1,5':'work','4,5':'work','3,4':'work','1,6':'work','4,6':'work'},gen:4.5,draw:8,eta:0.5625,supply:5,used:1,foodUse:2.5,rate:[3.3749999999999996,0,0],rateCapped:[3.3749999999999996,0,0],bal:false,acc:[20.874999999999996,0,0],w:11.5625,f:7.5},
    bal: {tiles:{'2,5':'work','3,5':'work','4,4':'work','4,6':'work','2,4':'work','1,6':'work','4,5':'work','3,4':'work','5,6':'work','5,4':'work'},gen:15,draw:14,eta:1,supply:3,used:3,foodUse:1.5,rate:[6.6000000000000005,2.9040000000000004,0],rateCapped:[6.6000000000000005,2.9040000000000004,0],bal:true,acc:[37,14.520000000000001,0],w:12.5,f:12.5}
  };
  Object.keys(BASES).forEach((k) => {
    const b = Z.newBase('m01', CL); b.m = BASES[k].m.map((r) => (r.length > 3 ? r.slice() : [r[0], r[1], r[2], 0, 0]));
    const S = Z.steady(b, BASES[k].e, CL + 1000);
    const a = Z.advance({ base: b, bs: Z.emptyBs(), env: BASES[k].e, res: {}, now: CL + 5 * H });
    const got = {
      tiles: S.tiles, gen: S.gen, draw: S.draw, eta: S.eta, supply: S.crew.supply, used: S.crew.used, foodUse: S.food.use,
      rate: [S.rate.prp, S.rate.aly, S.rate.dat], rateCapped: [S.rateCapped.prp, S.rateCapped.aly, S.rateCapped.dat], bal: S.bal,
      acc: [a.base.acc.prp, a.base.acc.aly, a.base.acc.dat], w: a.base.w, f: a.base.f
    };
    assert.equal(J(got), J(PIN[k]), k);
    if (k === 'shade') assert.ok(Object.values(S.shade).some((v) => v < 1), '그늘 땅은 어느 패널이 그늘이어야 한다');
    if (k === 'bal') assert.equal(S.bal, true, '균형 땅은 균형이 켜져 있어야 한다');
    // 숫자 하나하나도 정확히 (JSON 문자열은 같아도 -0 같은 것을 놓칠 수 있다)
    ['gen', 'draw', 'eta', 'supply', 'used', 'foodUse', 'w', 'f'].forEach((f) => assert.equal(Object.is(got[f], PIN[k][f]), true, k + '.' + f));
    ['rate', 'rateCapped', 'acc'].forEach((f) => got[f].forEach((v, i) => assert.equal(Object.is(v, PIN[k][f][i]), true, k + '.' + f + '[' + i + ']')));
  });
});

test('퍼징: 새 모듈·연구·선반이 섞인 땅은 NaN·음수 없이 쪼개 굴려도 같다', () => {
  for (let s = 1; s <= 400; s++) {
    const { env, base, bs } = fuzzOne(s * 13);
    const a = base.t, c = a + (1 + (s % 13)) * H * 0.8, b = a + (c - a) * (((s * 5) % 9) / 9 + 0.05);
    const one = Z.advance({ base, bs, env, res: {}, now: c });
    const x1 = Z.advance({ base, bs, env, res: {}, now: b });
    const x2 = Z.advance({ base: x1.base, bs: x1.bs, env, res: {}, now: c });
    near(one.base.kq || 0, x2.base.kq || 0, 1e-9, 'kq seed ' + s);
    ['prp', 'aly', 'dat'].forEach((k) => { near(one.base.acc[k], x2.base.acc[k], 1e-6, k + ' seed ' + s); assert.ok(Number.isFinite(one.base.acc[k]) && one.base.acc[k] >= 0); });
    assert.ok((one.base.kq || 0) >= 0 && (one.base.kq || 0) <= DD.OUT.fabShelf + 1e-9);
    const S = Z.steady(one.base, env, c);
    [S.gen, S.draw, S.eta, S.fabRate, S.labRate].forEach((v) => assert.ok(Number.isFinite(v) && v >= 0));
    Object.keys(S.boost).forEach((k) => assert.ok(S.boost[k] === 1 || S.boost[k] === 1.5));
    const cl = Z.sanitize(Object.assign(Z.emptyBs(), { ot: env.ot, b: { m01: one.base } }));
    assert.ok(cl.v === 1 || cl.v === 2 || cl.v === 3);
  }
});
