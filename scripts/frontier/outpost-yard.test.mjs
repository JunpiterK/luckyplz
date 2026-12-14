// outpost-yard.test.mjs - 개척지 네 번째 조각(착륙 신호등 · 탐사차고 · 풍작) 규칙·저장 층 시험.
//   실행: node --test scripts/frontier/outpost-yard.test.mjs      설계: docs/spacez_frontier/OUTPOST_YARD.md (2 · 5.4 · 5.5 · 9.1)
// 이 파일은 규칙(22·36)과 저장 거래(37)만 본다. 포드·탐사차·황금 수확의 규칙은 각자의 시험 파일이 본다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { loadOutpost, fuzzOne } from './outpost-sim.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = (n) => path.join(here, 'src', n);
const Z = loadOutpost();
const DD = globalThis.SZF.outpostData;
const H = 3600000, CL = 1e6;
const J = (x) => JSON.stringify(x);
const clone = (x) => JSON.parse(JSON.stringify(x));
function deepFreeze(o) { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(deepFreeze); } return o; }
function near(a, b, tol = 1e-9, msg = '') { assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b)), msg + ' ' + a + ' vs ' + b); }
function mkEnv(o) { return Object.assign({ id: 'm01', lv: 2, kind: 'ice', sec: 1, pal: 'moon', phi: 1, remote: true, created: 1000, claim: CL, capH: 8, now: CL }, o); }
function mkBase(list, o) {
  const b = Z.newBase('m01', CL);
  b.m = list.map((r) => (r[0] === 'gh' ? [r[0], r[1], r[2], r[3] || 0, 0, 0, 0, 0, 0, 0, 0] : [r[0], r[1], r[2], r[3] || 0, r[4] || 0]));
  return Object.assign(b, o || {});
}
const BSQ = () => Object.assign(Z.emptyBs(), { fk: 31 });
const adv = (base, env, now, bs) => Z.advance({ base, bs: bs || BSQ(), env, res: {}, now });
const S = (o) => Z.sanitize(o);
const mkBs = (extra, m) => Object.assign(Z.emptyBs(), extra || {}, { b: m ? { m01: Object.assign(Z.newBase('m01', CL), { m: m }) } : {} });
// 허브 둘레의 안 막히는 칸 — 어느 id·레벨에서도 바위가 아니다(3.4 · 3.5 · 1.6 · 2.5 · 1.5)
const NEAR = [['rt', 2, 5], ['ha', 1, 6]];
const FULL_TUT = 2047;

/* ═════════════════════════ 표 ═════════════════════════ */
test('표: 모듈 둘(신호등 be · 차고 ga)의 코드와 값 · 판 3 · 풍작 표', () => {
  assert.equal(Z.V, 3); assert.equal(DD.V, 3);
  assert.deepEqual(DD.V2_CODES, ['lb', 'fb', 'mi'], 'V2_CODES 는 그대로');
  assert.deepEqual(DD.V3_CODES, ['be', 'ga']);
  assert.equal(Z.CODE.bea, 'be'); assert.equal(Z.CODE.gar, 'ga'); assert.equal(Z.ID.be, 'bea'); assert.equal(Z.ID.ga, 'gar');
  assert.deepEqual(DD.V3_CODES.map((c) => Z.ID[c]), ['bea', 'gar']);
  const M = DD.MODS;
  assert.deepEqual([M.bea.aly, M.bea.dat, M.bea.kit, M.bea.secs, M.bea.max, M.bea.crew, M.bea.tall, M.bea.draw], [24, 0, 0, 60, 1, 0, 0, 0]);
  assert.deepEqual([M.gar.aly, M.gar.dat, M.gar.kit, M.gar.secs, M.gar.max, M.gar.crew, M.gar.tall, M.gar.draw], [40, 0, 0, 120, 1, 0, 0, 0]);
  assert.equal(DD.MAX_MODS, 34);
  // 모든 코드는 서로 달라야 하고 2글자다
  const codes = Object.values(DD.CODE); assert.equal(new Set(codes).size, codes.length); codes.forEach((c) => assert.equal(c.length, 2));
  // 이름 낱말(ko · en)
  const T = DD.TEXT;
  assert.equal(T.ko['op.mod.bea'], '착륙 신호등'); assert.equal(T.en['op.mod.bea'], 'Landing Beacon');
  assert.equal(T.ko['op.mod.gar'], '탐사차고'); assert.equal(T.en['op.mod.gar'], 'Rover Garage');
  assert.equal(T.ko['op.why.needPod'], '포드를 한 번 내려 보면 열려요'); assert.equal(T.en['op.why.needPod'], 'Land a pod once to unlock');
  assert.equal(T.ko['op.why.needRover'], '탐사차를 한 번 보내 보면 열려요'); assert.equal(T.en['op.why.needRover'], 'Send the rover once to unlock');
  // 풍작 표
  const B = DD.BUMP;
  assert.equal(B.minScore, 0.5); assert.equal(B.autoHours, 4); assert.equal(B.minHv, 3);
  assert.deepEqual(B.hours, [[0.9, 12], [0.7, 8], [0.5, 4]]);
  assert.deepEqual(B.grow, [1, 1.10, 1.25]); assert.deepEqual(B.rate, [0, 0.04, 0.10]); assert.deepEqual(B.dat, [1, 2, 3]);
  // 새 키는 빈 저장·새 땅에 들어가지 않는다(옛 저장이 바이트 그대로 남는 장치)
  ['nw2', 'gd_d'].forEach((k) => assert.equal(k in Z.emptyBs(), false, k));
  ['bmt', 'bmq', 'bmn'].forEach((k) => assert.equal(k in Z.newBase('m01', 1), false, k));
  assert.equal(Object.keys(Z.emptyBs()).length, 31); assert.equal(Z.emptyBs().v, 1);
});

/* ═════════════════════════ 잠금 ═════════════════════════ */
test('isLocked: bea 는 포드를 한 번 내린 뒤 · gar 는 탐사차를 한 번 보낸 뒤 — bs 없음 · 안내 중 · 놀이 전 · 놀이 뒤 · 먼 곳', () => {
  const env = mkEnv({ lv: 2 }), far = mkEnv({ lv: 2, phi: 0.0011, sec: 4 });
  const base = mkBase(NEAR);
  const can = (id, bs, e) => Z.canPlace({ base, env: e || env, now: CL, bs, res: { aly: 9999, dat: 99 } }, id, 3, 5);
  const why = (r) => (r.ok ? 'ok' : r.why);
  // bs 가 없으면 잠긴 것
  assert.equal(why(can('bea', undefined)), 'locked'); assert.equal(why(can('gar', undefined)), 'locked');
  assert.equal(why(can('bea', undefined, far)), 'locked', '먼 곳도 bs 가 없으면 잠김');
  // 안내 중(tut 0, 햇빛 넉넉): 놀이를 해 봤어도 잠긴다
  const guided = Object.assign(BSQ(), { tut: 0, pod_tu: 1, rv_f: 20000 });
  assert.equal(why(can('bea', guided)), 'locked'); assert.equal(why(can('gar', guided)), 'locked');
  assert.equal(Z.tutPending(guided, env), true);
  // 안내는 끝났지만 놀이 전
  const before = Object.assign(BSQ(), { tut: FULL_TUT });
  assert.equal(why(can('bea', before)), 'locked'); assert.equal(why(can('gar', before)), 'locked');
  // 한쪽만 해 봤다: 그쪽만 열린다
  const podOnly = Object.assign(BSQ(), { tut: FULL_TUT, pod_tu: 1 });
  assert.equal(why(can('bea', podOnly)), 'ok'); assert.equal(why(can('gar', podOnly)), 'locked');
  const rvOnly = Object.assign(BSQ(), { tut: FULL_TUT, rv_f: 20500 });
  assert.equal(why(can('bea', rvOnly)), 'locked'); assert.equal(why(can('gar', rvOnly)), 'ok');
  // 놀이 뒤: 둘 다
  const after = Object.assign(BSQ(), { tut: FULL_TUT, pod_tu: 1, rv_f: 20500 });
  assert.equal(why(can('bea', after)), 'ok'); assert.equal(why(can('gar', after)), 'ok');
  // 먼 곳(φ<0.5)은 안내가 없다 → 안내 비트와 상관없이 놀이만 본다
  const farNo = Object.assign(BSQ(), { tut: 0 });
  assert.equal(Z.tutPending(farNo, far), false);
  assert.equal(why(can('bea', farNo, far)), 'locked');
  assert.equal(why(can('bea', Object.assign({}, farNo, { pod_tu: 1 }), far)), 'ok');
  assert.equal(why(can('gar', Object.assign({}, farNo, { rv_f: 20500 }), far)), 'ok');
  // 햇빛·패널 조건은 없다: 패널이 없는 땅에서도 열린다
  assert.equal(Z.isLocked('bea', base, far, [], after), false); assert.equal(Z.isLocked('gar', base, env, [], after), false);
  // 놓은 뒤 둘째는 max 1
  const b2 = mkBase(NEAR.concat([['be', 3, 5]]));
  const r2 = Z.canPlace({ base: b2, env, now: CL, bs: after, res: { aly: 9999 } }, 'bea', 3, 4);
  assert.deepEqual([r2.ok, r2.why], [false, 'max']);
  // 값: 합금 24 / 40, 섹터 배수를 탄다
  assert.equal(Z.cost('bea', mkEnv({ sec: 1 }), after).aly, 24); assert.equal(Z.cost('gar', mkEnv({ sec: 1 }), after).aly, 40);
  assert.equal(Z.cost('gar', mkEnv({ sec: 3 }), after).aly, Math.ceil(40 * 1.3 - 1e-9));
  assert.equal(Z.cost('bea', mkEnv({ sec: 1 }), after).dat, 0);
});

/* ═════════════════════════ yard.bea / yard.gar ═════════════════════════ */
test('yard: 지어지고 이어진 건물만 1 — 공사 중 0 · 끊김 0 · 옮기는 중 0 · base 없음 0 · 날것과 굴린 땅이 같다', () => {
  const env = mkEnv({ lv: 2 }), now = CL;
  const ok = mkBase(NEAR.concat([['be', 3, 5], ['ga', 3, 4]]));
  assert.equal(Z.yard.bea(ok, env, now), 1); assert.equal(Z.yard.gar(ok, env, now), 1);
  // 하나만 있으면 그것만
  assert.deepEqual([Z.yard.bea(mkBase(NEAR.concat([['be', 3, 5]])), env, now), Z.yard.gar(mkBase(NEAR.concat([['be', 3, 5]])), env, now)], [1, 0]);
  // 공사 중(doneMs 가 미래) → 0, 완공 시각에 1
  const building = mkBase(NEAR.concat([['be', 3, 5, now + 60000], ['ga', 3, 4, now + 120000]]));
  assert.equal(Z.yard.bea(building, env, now), 0); assert.equal(Z.yard.gar(building, env, now), 0);
  assert.equal(Z.yard.bea(building, env, now + 60000), 1); assert.equal(Z.yard.gar(building, env, now + 60000), 0); assert.equal(Z.yard.gar(building, env, now + 120000), 1);
  // 허브에 안 이어짐(바로 옆 칸이 비었다) → 0
  const lone = mkBase([['be', 3, 4], ['ga', 4, 5]]);
  assert.equal(Z.yard.bea(lone, env, now), 0); assert.equal(Z.yard.gar(lone, env, now), 0);
  // 이어주는 칸이 사라지면 0, 이으면 1
  const viaTube = mkBase([['tu', 3, 5], ['be', 3, 4]]);
  assert.equal(Z.yard.bea(viaTube, env, now), 1);
  assert.equal(Z.yard.bea(mkBase([['be', 3, 4]]), env, now), 0);
  // 옮기는 중(taps -1, doneMs 미래) → 0
  const moving = mkBase(NEAR.concat([['be', 3, 5, now + 3000, -1], ['ga', 3, 4, now + 3000, -1]]));
  assert.equal(Z.yard.bea(moving, env, now), 0); assert.equal(Z.yard.gar(moving, env, now), 0);
  assert.equal(Z.yard.bea(moving, env, now + 3000), 1);
  // base 없음 · 이상한 값
  [null, undefined, {}, { m: 5 }].forEach((b) => { assert.equal(Z.yard.bea(b, env, now), 0); assert.equal(Z.yard.gar(b, env, now), 0); });
  assert.equal(Z.yard.bea(ok, undefined, now), 1, 'env 가 없어도 던지지 않는다');
  // 일꾼·전력이 0 이라 전력이 없어도 일한다(어두운 곳 포함)
  const dark = mkEnv({ lv: 2, phi: 0.0011, sec: 4 });
  const noPow = mkBase([['be', 3, 5], ['ga', 3, 4]]);
  assert.equal(Z.yard.bea(noPow, dark, now), 1); assert.equal(Z.yard.gar(noPow, dark, now), 1);
  assert.equal(Z.steady(noPow, dark, now).tiles['3,5'], 'work');
  assert.equal(Z.steady(noPow, dark, now).draw, 0);
  // 날것 base 와 굴린 base(advance) 가 같다 — 일꾼 0 건물은 재고에 기대지 않는다
  [ok, building, moving, lone].forEach((b, i) => {
    [now, now + 30000, now + 3 * H].forEach((t) => {
      const e = mkEnv({ lv: 2, claim: CL, now: t });
      const rolled = adv(b, e, t).base;
      assert.equal(Z.yard.bea(b, e, t), Z.yard.bea(rolled, e, t), 'bea #' + i + ' @' + t);
      assert.equal(Z.yard.gar(b, e, t), Z.yard.gar(rolled, e, t), 'gar #' + i + ' @' + t);
    });
  });
  // 입력을 바꾸지 않는다
  const fr = deepFreeze(clone(ok)); assert.equal(Z.yard.bea(fr, deepFreeze(clone(env)), now), 1);
  // 두 건물은 거주 일꾼 수·전력 수지를 건드리지 않는다(첫 5분의 '균형'을 지킨다)
  const a = Z.steady(mkBase(NEAR), env, now), b = Z.steady(ok, env, now);
  ['gen', 'draw', 'eta', 'omega'].forEach((k) => assert.equal(a[k], b[k], k));
  assert.deepEqual(a.crew, b.crew);
});

/* ═════════════════════════ 판 3/2/1 ═════════════════════════ */
test('sanitize 의 게으른 판: be/ga 가 있으면 3, lb/fb/mi 만 있으면 2, 없으면 1 — 공사 중 · 옮기는 중도 센다 · 철거하면 내려간다', () => {
  assert.equal(S(mkBs({}, [['so', 2, 5, 0, 0]])).v, 1);
  assert.equal(S(mkBs({}, [['so', 2, 5, 0, 0], ['lb', 1, 5, 0, 0]])).v, 2);
  assert.equal(S(mkBs({}, [['so', 2, 5, 0, 0], ['be', 3, 5, 0, 0]])).v, 3);
  assert.equal(S(mkBs({}, [['ga', 3, 5, 0, 0]])).v, 3);
  assert.equal(S(mkBs({}, [['lb', 1, 5, 0, 0], ['ga', 3, 5, 0, 0]])).v, 3, '둘 다 있으면 높은 쪽');
  assert.equal(S(mkBs({}, [['ga', 3, 5, 0, 0], ['lb', 1, 5, 0, 0]])).v, 3, '순서와 상관없다');
  assert.equal(S(mkBs({}, [['be', 3, 5, 1e15, 0]])).v, 3, '공사 중');
  assert.equal(S(mkBs({}, [['ga', 3, 5, CL + 3000, -1]])).v, 3, '옮기는 중');
  assert.equal(S(mkBs({ v: 3 }, [['lb', 1, 5, 0, 0]])).v, 2, '3 짜리를 다 철거하면 2 로 내려간다');
  assert.equal(S(mkBs({ v: 3 }, [['so', 2, 5, 0, 0]])).v, 1, '다 철거하면 1');
  assert.equal(S(mkBs({ v: 1 }, [['be', 3, 5, 0, 0]])).v, 3);
  // 여러 땅 중 한 곳에만 있어도
  const two = Object.assign(Z.emptyBs(), { b: { m01: Object.assign(Z.newBase('m01', CL), { m: [['so', 2, 5, 0, 0]] }), m06: Object.assign(Z.newBase('m06', CL), { m: [['ga', 3, 5, 0, 0]] }) } });
  assert.equal(S(two).v, 3);
  // 이웃 키 순서: v 는 그대로 맨 앞
  assert.equal(Object.keys(S(mkBs({}, [['be', 3, 5, 0, 0]])))[0], 'v');
  // 멱등: 다시 정리해도 같다
  const once = S(mkBs({ nw2: 3, gd_d: 20000 }, [['be', 3, 5, 0, 0], ['ga', 3, 4, 0, 0], ['lb', 1, 5, 0, 0]]));
  assert.equal(J(S(once)), J(once)); assert.equal(once.v, 3);
  const once2 = S(mkBs({}, [['lb', 1, 5, 0, 0]])); assert.equal(J(S(once2)), J(once2));
  // v 4 이상(더 새 판)은 같은 참조 · 한 바이트도 안 바뀐다
  const fut = { v: 4, nw2: 99, gd_d: -5, zz: { a: 1 }, b: { m01: { m: [['be', 1, 5, 0, 0], ['zz', 1, 4, 0, 0]] } } };
  const keep = J(fut); assert.equal(S(fut), fut); assert.equal(J(fut), keep);
  const fut9 = { v: 9, b: {} }; assert.equal(S(fut9), fut9);
  // 신호등·차고는 개수 상한 1 로 깎인다(표)
  const many = S(mkBs({}, [['be', 3, 5, 0, 0], ['be', 3, 4, 0, 0], ['ga', 4, 5, 0, 0], ['ga', 4, 4, 0, 0]]));
  assert.deepEqual(many.b.m01.m.map((r) => r[0]), ['be', 'ga']);
});

test('옛 페이지 흉내: V=2 규칙은 v:3 저장을 한 바이트도 안 건드리고, 판 문이 없으면 새 코드가 지워진다', () => {
  // 옛 판의 22·36 을 따로 읽는다: V=2 · be/ga 를 모르는 CODE
  const ctx = vm.createContext({});
  const old22 = readFileSync(SRC('22-outpostdata.js'), 'utf8')
    .replace('const V = 3;', 'const V = 2;')
    .replace("const V3_CODES = ['be', 'ga'];", 'const V3_CODES = [];')
    .replace(", bea: 'be', gar: 'ga' }", ' }')
    .replace(/\n\s*bea: \{[^\n]*\},\n\s*gar: \{[^\n]*\}\n/, '\n');
  assert.ok(!/bea: 'be'/.test(old22), '옛 판 표본이 만들어졌다');
  vm.runInContext(old22, ctx, { filename: 'old-22' });
  vm.runInContext(readFileSync(SRC('36-outpostrules.js'), 'utf8'), ctx, { filename: 'old-36' });
  const O = ctx.SZFO;
  assert.equal(O.V, 2); assert.equal(O.CODE.bea, undefined);
  // 새 판이 쓴 v:3 저장
  const mine = S(mkBs({ nw2: 1, gd_d: 20000 }, [['lb', 1, 5, 0, 0], ['be', 3, 5, 0, 0], ['ga', 3, 4, 0, 0]]));
  assert.equal(mine.v, 3);
  const bytes = J(mine);
  const seen = O.sanitize(mine);
  assert.equal(seen, mine, '같은 참조');
  assert.equal(J(seen), bytes, '한 바이트도 안 바뀐다');
  assert.ok(seen.b.m01.m.some((r) => r[0] === 'be') && seen.b.m01.m.some((r) => r[0] === 'ga'));
  // 판 문이 없다고 치면(v 2 로 속인 같은 저장) 옛 규칙은 새 코드를 지운다 — 그래서 판 3 이 필요하다
  const liar = clone(mine); liar.v = 2;
  const cleaned = O.sanitize(liar);
  assert.ok(!cleaned.b.m01.m.some((r) => r[0] === 'be' || r[0] === 'ga'), '게이트가 없으면 데이터가 사라진다');
  assert.ok(cleaned.b.m01.m.some((r) => r[0] === 'lb'), '아는 코드는 남는다');
  // 새 계정 키(nw2·gd_d)는 옛 규칙에서도 숫자라 살아남는다(v 2 저장일 때)
  const v2save = S(mkBs({ nw2: 2, gd_d: 20001 }, [['lb', 1, 5, 0, 0]]));
  assert.equal(v2save.v, 2);
  const through = O.sanitize(v2save);
  assert.equal(through.nw2, 2); assert.equal(through.gd_d, 20001);
});

test('옛 저장은 바이트 그대로: 새 키(nw2 · gd_d · bmt · bmq · bmn)는 처음 쓸 때만 생긴다', () => {
  const m = [['so', 2, 5, 0, 0], ['gh', 1, 5, 99, 0, 1, 2, 20, 0, 0, 0], ['lb', 1, 4, 0, 0], ['fb', 4, 6, 0, 0], ['mi', 3, 5, 0, 0]];
  const good = Object.assign(Z.emptyBs(), { v: 2, kit: 2, hv: 5, tut: 2047, ot: 5, nw: 7, b: { m01: Object.assign(Z.newBase('m01', 1700000000000), { w: 12.5, f: 10, kq: 1.25, m: m, acc: { prp: 1.5, aly: 0, dat: 0 } }) } });
  const out = S(good);
  assert.equal(J(out), J(good));
  assert.equal(J(S(out)), J(out));
  ['nw2', 'gd_d'].forEach((k) => assert.equal(k in out, false, k));
  ['bmt', 'bmq', 'bmn'].forEach((k) => assert.equal(k in out.b.m01, false, k));
  // 빈 저장도 안 생긴다
  const e = S(Z.emptyBs()); ['nw2', 'gd_d'].forEach((k) => assert.equal(k in e, false, k));
  assert.equal(J(e), J(Z.emptyBs()));
  // 열쇠가 없던 땅에 조율·공방 키만 있어도 풍작 키는 안 생긴다
  const t2 = S(mkBs({}, [['so', 2, 5, 0, 0]])); assert.equal('bmt' in t2.b.m01, false);
});

/* ═════════════════════════ nw2 · gd_d ═════════════════════════ */
test('sanitize: nw2 는 0..3 정수, gd_d 는 0..1e7 정수 — 아니면 0, 처음 쓸 때 생긴다', () => {
  const nw2 = (v) => S(mkBs({ nw2: v })).nw2;
  assert.equal(nw2(0), 0); assert.equal(nw2(1), 1); assert.equal(nw2(2), 2); assert.equal(nw2(3), 3);
  assert.equal(nw2(99), 3, '넘치면 3 으로 깎인다'); assert.equal(nw2(-1), 0); assert.equal(nw2(2.5), 0); assert.equal(nw2('a'), 0);
  assert.equal(nw2(NaN), 0); assert.equal(nw2(null), 0); assert.equal(nw2(Infinity), 0);
  const gd = (v) => S(mkBs({ gd_d: v })).gd_d;
  assert.equal(gd(0), 0); assert.equal(gd(20000), 20000); assert.equal(gd(1e7), 1e7); assert.equal(gd(1e8), 1e7); assert.equal(gd(-3), 0);
  assert.equal(gd(1.5), 0); assert.equal(gd('x'), 0); assert.equal(gd(NaN), 0);
  // 기존 nw 규칙은 그대로(0..15)
  assert.equal(S(mkBs({ nw: 99 })).nw, 15); assert.equal(S(mkBs({ nw: 9 })).nw, 9);
  // 키 길이 규칙: 16자 이하 + 숫자
  ['nw2', 'gd_d'].forEach((k) => assert.ok(k.length <= 16));
});

/* ═════════════════════════ 풍작: tune · auto · dat ═════════════════════════ */
test('bump.tune: 0.5 · 0.7 · 0.9 경계 · 점수가 이상해도 던지지 않는다 · auto · dat', () => {
  const t = Z.bump.tune;
  assert.deepEqual(t(0.9), { q: 2, hours: 12 }); assert.deepEqual(t(1), { q: 2, hours: 12 }); assert.deepEqual(t(0.95), { q: 2, hours: 12 });
  assert.deepEqual(t(0.8999), { q: 2, hours: 8 }); assert.deepEqual(t(0.7), { q: 2, hours: 8 }); assert.deepEqual(t(0.75), { q: 2, hours: 8 });
  assert.deepEqual(t(0.6999), { q: 2, hours: 4 }); assert.deepEqual(t(0.5), { q: 2, hours: 4 }); assert.deepEqual(t(0.55), { q: 2, hours: 4 });
  // 0.5 미만은 자동과 같은 등급·시간
  assert.deepEqual(t(0.4999), { q: 1, hours: 4 }); assert.deepEqual(t(0.4), { q: 1, hours: 4 }); assert.deepEqual(t(0.3), { q: 1, hours: 4 }); assert.deepEqual(t(0), { q: 1, hours: 4 });
  assert.deepEqual(t(0.3), Z.bump.auto()); assert.deepEqual(Z.bump.auto(), { q: 1, hours: 4 });
  [NaN, undefined, null, 'x', -1, {}, [], Infinity].forEach((v) => { assert.doesNotThrow(() => t(v)); });
  assert.deepEqual(t(NaN), { q: 1, hours: 4 }); assert.deepEqual(t(-1), { q: 1, hours: 4 }); assert.deepEqual(t(7), { q: 2, hours: 12 });
  // 그날 첫 판 자료
  assert.equal(Z.bump.dat(1, false), 1); assert.equal(Z.bump.dat(2, false), 2); assert.equal(Z.bump.dat(3, false), 3);
  assert.equal(Z.bump.dat(3, true), 1, '자동이면 별과 상관없이 1'); assert.equal(Z.bump.dat(1, true), 1);
  assert.equal(Z.bump.dat(0, false), 1); assert.equal(Z.bump.dat(9, false), 3);
});

/* ═════════════════════════ 풍작: apply 다섯 경우 ═════════════════════════ */
test('bump.apply: 없음→손 · 손→더 긴 손 · 손→짧은 손(끝 그대로) · 자동→손(등급 오름) · 손 살아 있음+자동=변화 없음', () => {
  const now = CL;
  const mk = (extra) => deepFreeze(Object.assign(mkBase(NEAR), { t: now }, extra || {}));
  const ap = (base, tune, at) => Z.bump.apply({ base, now: at === undefined ? now : at }, tune);
  // ① 없음 → 손
  let r = ap(mk(), Z.bump.tune(0.8));
  assert.equal(r.ok, true); assert.equal(r.changed, true); assert.equal(r.base.bmq, 2); assert.equal(r.base.bmt, now + 8 * H);
  // 입력은 그대로(얼려 있어도 던지지 않는다 · 새 키는 결과에만)
  assert.equal('bmt' in mk(), false);
  // ② 손(8h) → 더 긴 손(12h)
  const live8 = mk({ bmt: now + 8 * H, bmq: 2 });
  r = ap(live8, Z.bump.tune(0.95));
  assert.deepEqual([r.changed, r.base.bmq, r.base.bmt], [true, 2, now + 12 * H]);
  // ③ 손(8h) → 짧은 손(4h): 끝 그대로, 변화 없음
  r = ap(live8, Z.bump.tune(0.55));
  assert.deepEqual([r.ok, r.changed, r.base.bmq, r.base.bmt], [true, false, 2, now + 8 * H]);
  // 시간이 지나 남은 시간이 4h 보다 짧아지면 4h 짜리가 더 길다 → 늘어난다
  r = ap(mk({ bmt: now + 8 * H, bmq: 2 }), Z.bump.tune(0.55), now + 6 * H);
  assert.deepEqual([r.changed, r.base.bmt], [true, now + 6 * H + 4 * H]);
  // ④ 자동(4h) → 손(4h): 끝은 같아도 등급이 오르니 changed
  const liveAuto = mk({ bmt: now + 4 * H, bmq: 1 });
  r = ap(liveAuto, Z.bump.tune(0.55));
  assert.deepEqual([r.changed, r.base.bmq, r.base.bmt], [true, 2, now + 4 * H]);
  // ⑤ 손 살아 있음 + 자동: 아무것도 안 바뀐다
  r = ap(live8, Z.bump.auto());
  assert.deepEqual([r.ok, r.changed, r.base.bmq, r.base.bmt], [true, false, 2, now + 8 * H]);
  r = ap(live8, Z.bump.tune(0.3));
  assert.deepEqual([r.changed, r.base.bmq, r.base.bmt], [false, 2, now + 8 * H], '0.5 미만 점수도 자동 등급이라 같다');
  // 자동 살아 있음 + 자동: 끝이 늘지 않으면 changed false
  r = ap(liveAuto, Z.bump.auto()); assert.equal(r.changed, false);
  r = ap(liveAuto, Z.bump.auto(), now + H); assert.deepEqual([r.changed, r.base.bmt], [true, now + 5 * H]);
  // 끝난 풍작(bmt <= now): 새로 시작 — 등급이 낮아져도 새 판의 등급
  const dead = mk({ bmt: now - H, bmq: 2 });
  r = ap(dead, Z.bump.auto());
  assert.deepEqual([r.changed, r.base.bmq, r.base.bmt], [true, 1, now + 4 * H], '끝난 손 등급은 새 자동 등급을 막지 못한다');
  // 끝나는 순간(bmt === now)은 끝난 것
  r = ap(mk({ bmt: now, bmq: 2 }), Z.bump.auto()); assert.deepEqual([r.changed, r.base.bmq], [true, 1]);
  // 결과 base 는 clone 이라 입력과 다른 객체이고 모듈 배열도 복제다
  assert.notEqual(r.base, live8); assert.notEqual(r.base.m, live8.m);
  // 풍작 끝은 한 번에 24시간을 넘지 않는다(최대 12h)
  assert.ok(DD.BUMP.hours.every((h) => h[1] <= 12));
});

test('bump.apply: 이상한 tune 도 저장을 망가뜨리지 않는다(q 1..2 · 끝 유한 · 12h 상한)', () => {
  const now = CL;
  const base = deepFreeze(Object.assign(mkBase(NEAR), { t: now }));
  const ap = (tune) => Z.bump.apply({ base, now }, tune).base;
  let b = ap({});
  assert.ok(Number.isFinite(b.bmt) && b.bmt === now && b.bmq === 1, 'hours 없음 → 0 시간, q 1');
  b = ap({ q: 5, hours: 1e9 });
  assert.equal(b.bmq, 2); assert.equal(b.bmt, now + 12 * H);
  b = ap({ q: -3, hours: -4 });
  assert.equal(b.bmq, 1); assert.equal(b.bmt, now);
  b = ap(undefined);
  assert.ok(Number.isFinite(b.bmt));
});

/* ═════════════════════════ 풍작: calc 의 성장·생산 배율 ═════════════════════════ */
const GH = ['gh', 1, 5, 0, 0, 2, 0, 180, 0, 0, 0];              // 열매(작물 2, 180분) 트레이 하나
const FARM = [['ha', 1, 6], ['rt', 2, 5], ['rt', 3, 5], GH];     // 일꾼 3 · 전력 16 > 쓰는 4: eta 1
test('calc: 성장 ×1.10 / ×1.25 (등급 번호로) · 끝나면 1 · 생산 배율은 일하는 일꾼이 먹고 있을 때만', () => {
  const env = mkEnv({ lv: 2 });
  const base = (extra) => { const b = mkBase(FARM, Object.assign({ w: 40 }, extra || {})); b.m[3] = GH.slice(); return b; };
  const g = (b, t) => { const S0 = Z.steady(b, env, t || CL); return S0.grow['1,5#0']; };
  const g0 = g(base());
  assert.ok(g0 > 0, '성장이 돈다');
  near(g(base({ bmt: CL + H, bmq: 2 })) / g0, 1.25, 1e-12, 'grow 손');
  near(g(base({ bmt: CL + H, bmq: 1 })) / g0, 1.10, 1e-12, 'grow 자동');
  assert.equal(g(base({ bmt: CL + H, bmq: 0 })), g0, '등급 0 이면 그대로');
  assert.equal(g(base({ bmt: CL, bmq: 2 })), g0, 'bmt === t 는 끝난 것');
  assert.equal(g(base({ bmt: CL - H, bmq: 2 })), g0, '끝난 풍작');
  assert.equal(g(base({ bmt: CL + H, bmq: 2 }), CL + H), g0, '끝나는 시각에는 꺼진다');
  // 이웃 거주 하트와 곱한다(1 + 0.25 × 이웃 수 가 먼저, 그 다음 ×1.25)
  const withHeart = mkBase([['ha', 1, 6], ['rt', 2, 5], ['rt', 3, 5], GH, ['ha', 0, 5]], { w: 40, bmt: CL + H, bmq: 2 });
  withHeart.m[3] = GH.slice();
  const withHeart0 = mkBase([['ha', 1, 6], ['rt', 2, 5], ['rt', 3, 5], GH, ['ha', 0, 5]], { w: 40 }); withHeart0.m[3] = GH.slice();
  near(Z.steady(withHeart, env, CL).grow['1,5#0'] / Z.steady(withHeart0, env, CL).grow['1,5#0'], 1.25, 1e-12, '하트와 곱');
  // St.bump 모양
  const Sb = Z.steady(base({ bmt: CL + H, bmq: 2 }), env, CL).bump;
  assert.deepEqual(Object.keys(Sb), ['q', 'grow', 'rate', 'gain']);
  assert.equal(Sb.q, 2); assert.equal(Sb.grow, 1.25); assert.equal(Sb.rate, 0.10);
  assert.deepEqual(Z.steady(base(), env, CL).bump, { q: 0, grow: 1, rate: 0, gain: 0 });
  // 식량이 없으면(배급 0) 생산 배율도 0: rate 0
  const hungry = Z.steady(base({ bmt: CL + H, bmq: 2, f: 0 }), env, CL).bump;
  assert.equal(hungry.rate, 0); assert.equal(hungry.gain, 0); assert.equal(hungry.grow, 1.25, '성장은 식량과 상관없다');
  // 숫자가 아닌 풍작 키는 0 취급
  assert.equal(Z.steady(base({ bmt: 'x', bmq: 2 }), env, CL).bump.q, 0); assert.equal(Z.steady(base({ bmt: CL + H, bmq: 7 }), env, CL).bump.q, 2, '등급은 2 로 깎인다');
});

test('calc: 생산 ×(1 + 4%|10% × 배급) · gain = 풍작이 실제로 더한 /h · 상한에 닿은 땅은 0', () => {
  const env2 = mkEnv({ lv: 2, kind: 'ice' }), env1 = mkEnv({ lv: 1, kind: 'ice' });
  const ONE = [['ha', 1, 6], ['rt', 2, 5], ['rt', 3, 5], ['lb', 1, 5]];      // 분석실 하나(일꾼 3 중 1)
  const mk = (extra) => mkBase(ONE, Object.assign({ w: 40, f: 20 }, extra || {}));
  const S0 = Z.steady(mk(), env2, CL), S1 = Z.steady(mk({ bmt: CL + H, bmq: 1 }), env2, CL), S2 = Z.steady(mk({ bmt: CL + H, bmq: 2 }), env2, CL);
  assert.ok(S0.rateCapped.dat > 0 && S0.rateCapped.dat < DD.CAP_PER_LV.dat * 2, '상한 아래');
  near(S1.rate.dat / S0.rate.dat, 1.04, 1e-12); near(S2.rate.dat / S0.rate.dat, 1.10, 1e-12);
  near(S2.rateCapped.dat - S0.rateCapped.dat, S2.bump.gain, 1e-12, 'gain = 상한 안의 차이');
  near(S1.bump.gain, S0.rateCapped.dat * 0.04, 1e-12);
  assert.equal(S0.rate.aly, S2.rate.aly, '제련 없음'); assert.equal(S2.fabRate, S0.fabRate, '공방 속도에는 안 곱한다');
  // 합금·추진제·자료 셋의 합: 제련로·분해기도 같이 오른다
  const MIX = [['ha', 1, 6], ['rt', 2, 5], ['rt', 3, 5], ['sm', 4, 5], ['el', 3, 4]];
  const mixB = (extra) => mkBase(MIX, Object.assign({ w: 40, f: 20, vg: 3 }, extra || {}));
  const M0 = Z.steady(mixB(), env2, CL), M2 = Z.steady(mixB({ bmt: CL + H, bmq: 2 }), env2, CL);
  near(M2.rate.aly / M0.rate.aly, 1.10, 1e-12); near(M2.rate.prp / M0.rate.prp, 1.10, 1e-12);
  near(M2.bump.gain, (M2.rateCapped.aly + M2.rateCapped.prp + M2.rateCapped.dat) - (M0.rateCapped.aly + M0.rateCapped.prp + M0.rateCapped.dat), 1e-12);
  assert.ok(M2.bump.gain > 0);
  // 상한에 이미 닿은 땅(Lv1: 분석실 둘이 자료 상한 2.4 를 넘는다): 생산은 안 늘고 gain 은 0
  const CAPD = [['ha', 1, 6], ['rt', 2, 5], ['rt', 3, 5], ['lb', 1, 5], ['lb', 3, 4]];
  const c0 = Z.steady(mkBase(CAPD, { w: 40, f: 20 }), env1, CL), c2 = Z.steady(mkBase(CAPD, { w: 40, f: 20, bmt: CL + H, bmq: 2 }), env1, CL);
  assert.equal(c0.rateCapped.dat, DD.CAP_PER_LV.dat * 1, '상한에 닿았다'); assert.equal(c2.rateCapped.dat, c0.rateCapped.dat);
  assert.equal(c2.bump.gain, 0); assert.ok(c2.rate.dat > c0.rate.dat, '날것 산출은 늘었지만 상한이 막는다');
  assert.equal(c2.bump.rate, 0.10, 'rate 는 표의 값(상한과 상관없이)');
  // 풍작이 끝나면 gain 0
  assert.equal(Z.steady(mk({ bmt: CL, bmq: 2 }), env2, CL).bump.gain, 0);
});

test('풍작이 없으면 숫자가 비트까지 같다: bmt 없음 · 끝난 bmt · 등급 0 — steady 와 advance 가 JSON 으로 같다', () => {
  let live = 0, moved = 0;
  for (let s = 1; s <= 400; s++) {
    const { env, base, bs } = fuzzOne(s);
    const clean = clone(base); delete clean.bmt; delete clean.bmq;
    const t = base.t + 0.7 * H, a = base.t;
    const ref = J(Z.steady(clean, env, t));
    [{ bmt: a - H, bmq: 2 }, { bmt: 0, bmq: 1 }, { bmt: a + 5 * H, bmq: 0 }, { bmt: t, bmq: 2 }].forEach((k, i) => {
      const b2 = Object.assign(clone(clean), k);
      assert.equal(J(Z.steady(b2, env, t)), ref, 'steady seed ' + s + ' #' + i);
    });
    // 안 살아 있는 풍작은 advance 도 같다(끝난 bmt, 등급 0)
    const c = a + (1 + (s % 11)) * H * 0.8;
    const A = Z.advance({ base: clean, bs, env, res: {}, now: c });
    [{ bmt: a - H, bmq: 2 }, { bmt: a + 9 * H, bmq: 0 }].forEach((k, i) => {
      const B = Z.advance({ base: Object.assign(clone(clean), k), bs, env, res: {}, now: c });
      const strip = (r) => { const o = clone(r.base); delete o.bmt; delete o.bmq; return J({ b: o, a: r.add }); };
      if (i === 0) assert.equal(strip(B), strip(A), 'advance 끝난 풍작 seed ' + s);
      else near(B.base.acc.aly, A.base.acc.aly, 1e-9, 'advance 등급 0 seed ' + s);   // 등급 0 은 분할 점만 더 생긴다
    });
    // 살아 있는 풍작은 실제로 무언가를 바꾼다
    const lv = Object.assign(clone(clean), { bmt: a + 6 * H, bmq: 2 });
    live++;
    if (J(Z.steady(lv, env, a).bump) !== J(Z.steady(clean, env, a).bump)) moved++;
  }
  assert.ok(moved > 100, '무작위 땅 400 중 풍작이 켜진 것 ' + moved);
});

test('풍작은 분할 점이다: 끝 시각에서 쪼개 굴려도 한 번에 굴린 것과 같고, 풍작이 끝나기 전·후 속도가 다르다', () => {
  const env = mkEnv({ lv: 2, claim: CL, now: CL });
  const ONE = [['ha', 1, 6], ['rt', 2, 5], ['rt', 3, 5], ['lb', 1, 5]];
  const mk = (extra) => mkBase(ONE, Object.assign({ w: 40, f: 90 }, extra || {}));
  const S0 = Z.steady(mk(), env, CL), S2 = Z.steady(mk({ bmt: CL + H, bmq: 2 }), env, CL);
  // 풍작이 1시간 뒤에 끝나는 땅을 2시간 굴린다: 첫 1시간은 빠르고 둘째 1시간은 보통
  const out = adv(mk({ bmt: CL + H, bmq: 2 }), env, CL + 2 * H).base.acc.dat;
  const expect = S2.rateCapped.dat * 1 + S0.rateCapped.dat * 1;
  near(out, expect, 1e-9, '분할 적분');
  // 쪼개 굴려도 같다 — 풍작 끝 앞·뒤·한가운데에서
  [0.3, 0.999, 1, 1.0001, 1.5].forEach((f) => {
    const x1 = adv(mk({ bmt: CL + H, bmq: 2 }), env, CL + f * H);
    const x2 = adv(x1.base, env, CL + 2 * H, x1.bs);
    near(x2.base.acc.dat, out, 1e-9, 'f ' + f);
  });
  // nextEvt 가 풍작 끝 시각을 가리킨다
  const e0 = adv(mk({ bmt: CL + H, bmq: 2 }), env, CL + 0.5 * H);
  assert.equal(e0.nextEvt, CL + H);
  // 끝난 뒤에는 사건이 아니다
  assert.equal(adv(mk({ bmt: CL + H, bmq: 2 }), env, CL + 2 * H).nextEvt, null);
  // 성장도 같은 식으로 풍작 구간에서만 빠르다: 열매 180분 트레이
  const farm = (extra) => { const b = mkBase(FARM, Object.assign({ w: 40, f: 90 }, extra || {})); b.m[3] = GH.slice(); return b; };
  const gSlow = adv(farm(), env, CL + 0.5 * H).base.m[3][6], gFast = adv(farm({ bmt: CL + 2 * H, bmq: 2 }), env, CL + 0.5 * H).base.m[3][6];
  near(gFast / gSlow, 1.25, 1e-9, '성장 1.25 배');
  const part = adv(farm({ bmt: CL + 0.25 * H, bmq: 2 }), env, CL + 0.5 * H).base.m[3][6];
  near(part, gSlow * (0.25 * 1.25 + 0.25) / 0.5, 1e-9, '성장 분할');
});

/* ═════════════════════════ cleanBase: bmt · bmq · bmn ═════════════════════════ */
test('cleanBase: bmt 는 t 에서 24시간 · bmq 는 0..2 · bmn 은 0..1e7 정수 — 키가 없던 땅에는 안 생긴다', () => {
  const T = 1700000000000;
  const withKeys = (k) => S(Object.assign(Z.emptyBs(), { b: { m01: Object.assign(Z.newBase('m01', T), { m: [['so', 2, 5, 0, 0]] }, k) } })).b.m01;
  // 없으면 안 생긴다
  const none = withKeys({});
  ['bmt', 'bmq', 'bmn'].forEach((k) => assert.equal(k in none, false, k));
  // bmt: 24 시간 한도(조율 60일 한도와 별개)
  assert.equal(withKeys({ bmt: T + 10 * H }).bmt, T + 10 * H);
  assert.equal(withKeys({ bmt: T + 24 * H }).bmt, T + 24 * H);
  assert.equal(withKeys({ bmt: T + 25 * H }).bmt, T + 24 * H, '24시간으로 깎인다');
  assert.equal(withKeys({ bmt: 1e17 }).bmt, T + 24 * H);
  assert.equal(withKeys({ bmt: -5 }).bmt, 0); assert.equal(withKeys({ bmt: 'x' }).bmt, 0); assert.equal(withKeys({ bmt: NaN }).bmt, 0);
  assert.equal(withKeys({ tun: T + 40 * 24 * H }).tun, T + 40 * 24 * H, '조율 60일 한도는 그대로');
  assert.equal(withKeys({ tun: T + 99 * 24 * H }).tun, T + 60 * 24 * H);
  // 한쪽 키만 있어도 다른 키는 안 생긴다
  const onlyQ = withKeys({ bmq: 2 }); assert.equal(onlyQ.bmq, 2); assert.equal('bmt' in onlyQ, false); assert.equal('bmn' in onlyQ, false);
  const onlyN = withKeys({ bmn: 3 }); assert.equal(onlyN.bmn, 3); assert.equal('bmt' in onlyN, false);
  // bmq: 0..2 정수
  assert.equal(withKeys({ bmq: 5 }).bmq, 2); assert.equal(withKeys({ bmq: -1 }).bmq, 0); assert.equal(withKeys({ bmq: 1.5 }).bmq, 0); assert.equal(withKeys({ bmq: 'a' }).bmq, 0); assert.equal(withKeys({ bmq: 1 }).bmq, 1);
  // bmn: 0..1e7 정수
  assert.equal(withKeys({ bmn: 1e8 }).bmn, 1e7); assert.equal(withKeys({ bmn: -3 }).bmn, 0); assert.equal(withKeys({ bmn: 2.5 }).bmn, 0); assert.equal(withKeys({ bmn: 12 }).bmn, 12);
  // 멱등 · 키 순서 보존(JSON 바이트)
  const full = S(Object.assign(Z.emptyBs(), { b: { m01: Object.assign(Z.newBase('m01', T), { m: [['gh', 1, 5, 0, 0, 2, 3, 180, 0, 0, 0]], bmt: T + 7 * H, bmq: 2, bmn: 4 }) } }));
  assert.equal(J(S(full)), J(full));
  assert.deepEqual([full.b.m01.bmt, full.b.m01.bmq, full.b.m01.bmn], [T + 7 * H, 2, 4]);
  // 키가 여러 땅 중 한 곳에만 있어도 다른 곳엔 안 생긴다
  const two = S(Object.assign(Z.emptyBs(), { b: { m01: Object.assign(Z.newBase('m01', T), { bmt: T + H, bmq: 1 }), m06: Z.newBase('m06', T) } }));
  assert.equal('bmt' in two.b.m06, false);
  // 안전: __proto__ 같은 키는 거절
  const evil = JSON.parse('{"v":1,"b":{"m01":{"t":5,"__proto__":{"bmt":1},"bmt":7}}}');
  assert.equal(S(evil).b.m01.bmt, 7); assert.equal(({}).bmt, undefined);
});

/* ═════════════════════════ bump.state ═════════════════════════ */
test('bump.state: has · work · avail(hv ≥ 3, 안내 끝) · ready(avail && work && !active) · active 값', () => {
  const env = mkEnv({ lv: 2 }), now = CL;
  const bsOk = Object.assign(BSQ(), { tut: FULL_TUT, hv: 3 });
  const farm = (extra, list) => { const b = mkBase(list || FARM, Object.assign({ w: 40, f: 40 }, extra || {})); const i = b.m.findIndex((r) => r[0] === 'gh'); if (i >= 0) { const d = b.m[i][3]; b.m[i] = GH.slice(); b.m[i][3] = d; } return b; };
  // 기본: 일하는 온실 + hv 3 + 안내 끝 → ready
  let s = Z.bump.state(farm(), env, now, bsOk);
  assert.deepEqual(Object.keys(s), ['has', 'work', 'avail', 'ready', 'active', 'q', 'grow', 'rate', 'endMs']);
  assert.deepEqual([s.has, s.work, s.avail, s.ready, s.active, s.q, s.grow, s.rate, s.endMs], [true, true, true, true, false, 0, 1, 0, 0]);
  // hv 2 → avail 아님, hv 3 → 됨
  s = Z.bump.state(farm(), env, now, Object.assign({}, bsOk, { hv: 2 }));
  assert.deepEqual([s.has, s.work, s.avail, s.ready], [true, true, false, false]);
  s = Z.bump.state(farm(), env, now, Object.assign({}, bsOk, { hv: 3 })); assert.equal(s.avail, true);
  assert.equal(Z.bump.state(farm(), env, now, Object.assign({}, bsOk, { hv: 99 })).avail, true);
  // 안내가 남았으면 avail 아님
  s = Z.bump.state(farm(), env, now, Object.assign({}, bsOk, { tut: 0 })); assert.deepEqual([s.avail, s.ready], [false, false]);
  assert.equal(Z.bump.state(farm(), env, now, Object.assign({}, bsOk, { tut: 2045 })).avail, false);
  // 먼 곳(안내 없음)은 안내 비트와 상관없이 hv 만 본다
  const far = mkEnv({ lv: 2, phi: 0.0011, sec: 4 });
  s = Z.bump.state(farm({}, [['ha', 1, 6], ['rt', 2, 5], GH]), far, now, Object.assign({}, bsOk, { tut: 0 })); assert.equal(s.avail, true);
  // bs 가 없으면 avail 아님
  assert.equal(Z.bump.state(farm(), env, now, undefined).avail, false);
  // 온실이 쉬는 중(전력 없음): has 는 있고 work 아님 → ready 아님
  s = Z.bump.state(farm({}, [['ha', 1, 6], GH]), env, now, bsOk);
  assert.deepEqual([s.has, s.work, s.avail, s.ready], [true, false, true, false]);
  // 온실이 없다 / 공사 중 → has 아님
  s = Z.bump.state(farm({}, NEAR), env, now, bsOk); assert.deepEqual([s.has, s.work, s.avail, s.ready], [false, false, false, false]);
  const bld = farm({}, [['ha', 1, 6], ['rt', 2, 5], ['rt', 3, 5], ['gh', 1, 5, now + 5000]]);
  s = Z.bump.state(bld, env, now, bsOk); assert.deepEqual([s.has, s.avail], [false, false]);
  assert.equal(Z.bump.state(bld, env, now + 5000, bsOk).has, true);
  // 풍작 중: active, ready 아님, 살아 있는 값
  s = Z.bump.state(farm({ bmt: now + 7 * H, bmq: 2 }), env, now, bsOk);
  assert.deepEqual([s.active, s.ready, s.avail, s.q, s.grow, s.rate, s.endMs], [true, false, true, 2, 1.25, 0.10, now + 7 * H]);
  s = Z.bump.state(farm({ bmt: now + 3 * H, bmq: 1 }), env, now, bsOk);
  assert.deepEqual([s.q, s.grow, s.rate], [1, 1.10, 0.04]);
  // 끝난 풍작은 active 아님 · 값은 기본
  s = Z.bump.state(farm({ bmt: now - 1, bmq: 2 }), env, now, bsOk);
  assert.deepEqual([s.active, s.ready, s.q, s.grow, s.rate, s.endMs], [false, true, 0, 1, 0, 0]);
  // base 없음
  [null, undefined, {}].forEach((b) => assert.deepEqual(Z.bump.state(b, env, now, bsOk), { has: false, work: false, avail: false, ready: false, active: false, q: 0, grow: 1, rate: 0, endMs: 0 }));
  // 풍작은 badge().ready 에 넣지 않는다(콜로니 카드가 조르지 않게)
  const bd = Z.badge(farm(), env, now); assert.equal(bd.ready, false);
  assert.deepEqual(Object.keys(bd).sort(), ['dust', 'done', 'idle', 'ready', 'ripe'].sort());
  // 입력을 안 바꾼다
  const fb = deepFreeze(farm({ bmt: now + H, bmq: 2 })); assert.doesNotThrow(() => Z.bump.state(fb, deepFreeze(clone(env)), now, deepFreeze(clone(bsOk))));
});

/* ═════════════════════════ 저장 거래: nw2 · seen(bit, key) ═════════════════════════ */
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
const T0 = new Date(2026, 11, 14, 9, 0, 0).getTime();
let clock = T0;
function boot(store) {
  const HZ = loadHub();
  const st = store || mkStore();
  HZ._setStore(st); HZ._setNow(() => clock);
  if (!store) { clock = T0; HZ.save.reset(); }
  return { Z: HZ, st };
}
const SZFO = () => globalThis.SZFO;
function setup(HZ, spec, opts = {}) {
  const o = Object.assign({ aly: 2000, tut: FULL_TUT }, opts);
  HZ.save.commit((s) => {
    s.col = spec.map((p) => ({ id: p.id, b: p.b || 'ice', lv: p.lv || 2 }));
    s.claim = clock; s.sec.open = 5; s.res.aly = o.aly; s.res.dat = o.dat || 100;
    s.bs.tut = o.tut; s.bs.fk = 31;
    if (o.pod) s.bs.pod_tu = 1;
    if (o.rv) s.bs.rv_f = 20500;
    spec.forEach((p) => { const b = SZFO().newBase(p.id, clock); b.m = p.m.map((r) => [r[0], r[1], r[2], 0, 0]); s.bs.b[p.id] = b; });
  });
}
const bsOf = (HZ) => HZ.save.get().bs;
const rawSave = (st) => st.get('szf_save');

test('seen(bit, key): key 가 없으면 nw 에 지금과 똑같이 · "nw2" 면 비트 1·2 만 받아 nw2 에 쓴다 · view 가 nw2 를 돌려준다', () => {
  const { Z: HZ } = boot();
  setup(HZ, [{ id: 'm01', m: NEAR }]);
  const O = HZ.outpostOps;
  assert.equal(O.view('m01').nw2, 0); assert.equal(bsOf(HZ).nw2, undefined, '처음엔 키가 없다');
  assert.equal(O.view('m01').nw, 0);
  // 키 없는 호출은 예전 그대로: nw 만 바뀐다
  assert.deepEqual(O.seen(8), { ok: true }); assert.equal(bsOf(HZ).nw, 8); assert.equal(bsOf(HZ).nw2, undefined, 'nw2 는 안 생긴다');
  [0, 3, 5, 16, -1, 'x', null, undefined, 1.5].forEach((b) => assert.equal(O.seen(b).ok, false, 'nw ' + String(b)));
  assert.deepEqual(O.seen(4), { ok: true }); assert.equal(bsOf(HZ).nw, 12);
  // nw2 키: 비트 1 · 2 만
  const rev0 = HZ.save.get().rev;
  assert.deepEqual(O.seen(1, 'nw2'), { ok: true });
  assert.equal(bsOf(HZ).nw2, 1); assert.equal(bsOf(HZ).nw, 12, 'nw 는 그대로'); assert.equal(HZ.save.get().rev, rev0 + 1);
  assert.deepEqual(O.seen(1, 'nw2'), { ok: true }); assert.equal(HZ.save.get().rev, rev0 + 1, '이미 켜졌으면 쓰지 않는다');
  assert.deepEqual(O.seen(2, 'nw2'), { ok: true }); assert.equal(bsOf(HZ).nw2, 3);
  [0, 3, 4, 8, 16, -1, 'x', null, undefined, 1.5].forEach((b) => assert.equal(O.seen(b, 'nw2').ok, false, 'nw2 ' + String(b)));
  assert.equal(bsOf(HZ).nw2, 3); assert.equal(bsOf(HZ).nw, 12);
  assert.equal(O.view('m01').nw2, 3); assert.equal(O.view('m01').nw, 12);
  // 모르는 키는 거절
  [['nw3'], ['b'], ['kit'], ['__proto__']].forEach(([k]) => assert.equal(O.seen(1, k).ok, false, k));
});

test('seen(…, nw2) 는 옛 저장을 건드리지 않는다: 처음 쓸 때만 키가 생기고 v 는 그대로', () => {
  const { Z: HZ, st } = boot();
  setup(HZ, [{ id: 'm01', m: NEAR }]);
  const before = JSON.parse(rawSave(st)).bs;
  ['nw2', 'gd_d', 'bmt'].forEach((k) => assert.equal(k in before, false, k));
  assert.equal(before.v, 1);
  HZ.outpostOps.seen(2, 'nw2');
  const after = JSON.parse(rawSave(st)).bs;
  assert.equal(after.nw2, 2); assert.equal(after.v, 1, '새 모듈이 없으니 v 는 그대로');
  // nw2 말고는 바뀐 것이 없다
  const strip = (o) => { const c = clone(o); delete c.nw2; return J(c); };
  assert.equal(strip(after), J(before));
});

test('신호등을 놓으면 저장의 bs.v 가 3, 차고를 놓아도 3, 모두 철거하면 2(분석실이 남아 있으면) 또는 1 — 저장 거래 끝에서 끝까지', () => {
  const { Z: HZ, st } = boot();
  const stored = () => JSON.parse(rawSave(st)).bs;
  setup(HZ, [{ id: 'm01', m: [['ha', 1, 6], ['rt', 2, 5], ['lb', 1, 5]] }], { pod: true, rv: true });
  assert.equal(stored().v, 2, '분석실이 있다');
  const O = HZ.outpostOps;
  const p = O.place('m01', 'bea', 3, 5);
  assert.equal(p.ok, true, p.why);
  assert.equal(stored().v, 3, '신호등(공사 중)');
  assert.equal(bsOf(HZ).v, 3);
  // 판 3 저장에서도 거래는 돈다(V=3 이 지금 판이다)
  const g = O.place('m01', 'gar', 3, 4); assert.equal(g.ok, true, g.why);
  assert.equal(stored().v, 3);
  assert.equal(O.remove('m01', 3, 5).ok, true); assert.equal(stored().v, 3, '차고가 남아 있다');
  assert.equal(O.remove('m01', 3, 4).ok, true); assert.equal(stored().v, 2, '분석실이 남았다');
  assert.equal(O.remove('m01', 1, 5).ok, true); assert.equal(stored().v, 1);
  // 놀이를 안 해 본 저장은 놓을 수 없다
  const b = boot(); setup(b.Z, [{ id: 'm01', m: NEAR }], { aly: 2000 });
  const r = b.Z.outpostOps.place('m01', 'bea', 3, 5); assert.deepEqual([r.ok, r.why], [false, 'locked']);
  const r2 = b.Z.outpostOps.place('m01', 'gar', 3, 5); assert.deepEqual([r2.ok, r2.why], [false, 'locked']);
  assert.equal(JSON.parse(rawSave(b.st)).bs.v, 1);
});

test('판 4 이상의 저장은 거래가 none 으로 거절하고 바이트가 그대로다(seen 의 nw2 도)', () => {
  const b = boot(); const HZ = b.Z;
  setup(HZ, [{ id: 'm01', m: NEAR }]);
  HZ.save.commit((s) => { s.bs.v = 4; });
  const raw = rawSave(b.st), rev = HZ.save.get().rev;
  const O = HZ.outpostOps;
  assert.deepEqual(O.seen(1, 'nw2'), { ok: false, why: 'none' }); assert.deepEqual(O.seen(8), { ok: false, why: 'none' });
  assert.deepEqual(O.place('m01', 'bea', 3, 5).ok, false);
  assert.equal(rawSave(b.st), raw); assert.equal(HZ.save.get().rev, rev);
  assert.equal(bsOf(HZ).v, 4);
});

test('무작위 땅 400 곳: 새 모듈 코드가 섞여도 sanitize 는 멱등이고 판은 3/2/1 중 하나다', () => {
  let n3 = 0;
  for (let s = 1; s <= 400; s++) {
    const { env, base } = fuzzOne(s);
    const x = S(Object.assign(Z.emptyBs(), { ot: env.ot, b: { m01: base } }));
    assert.equal(J(S(x)), J(x), 'seed ' + s);
    assert.ok([1, 2, 3].includes(x.v));
    const codes = x.b.m01.m.map((r) => r[0]);
    const want = codes.some((c) => c === 'be' || c === 'ga') ? 3 : codes.some((c) => ['lb', 'fb', 'mi'].includes(c)) ? 2 : 1;
    assert.equal(x.v, want, 'seed ' + s);
    if (x.v === 3) n3++;
  }
  assert.ok(n3 > 100, '새 코드가 섞인 씨앗 ' + n3);
});
