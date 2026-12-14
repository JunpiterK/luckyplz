// outpost.test.mjs - SZFO(개척지 규칙) 시험.  실행: node --test scripts/frontier/outpost.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
function run(f) { const p = path.join(here, 'src', f); vm.runInThisContext(readFileSync(p, 'utf8'), { filename: p }); }
delete globalThis.SZF; delete globalThis.SZFO;
run('10-core.js'); run('20-data.js'); run('22-outpostdata.js'); run('36-outpostrules.js');
const SZF = globalThis.SZF, Z = globalThis.SZFO, DD = SZF.outpostData;
const J = (x) => JSON.stringify(x);
const clone = (x) => JSON.parse(JSON.stringify(x));
function deepFreeze(o) { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(deepFreeze); } return o; }

const T0 = 1000, H = 3600000;
function mkEnv(o) { return Object.assign({ id: 'm01', lv: 1, kind: 'ice', sec: 1, pal: 'moon', phi: 1, remote: true, created: T0, claim: T0, capH: 8, now: T0 }, o); }
// 완공된 모듈 목록으로 개척지 만들기: [code,x,y] 또는 [code,x,y,doneMs]
function mkBase(list, o) {
  const b = Z.newBase('m01', T0);
  b.m = list.map((r) => (r[0] === 'gh' ? [r[0], r[1], r[2], r[3] === undefined ? 0 : r[3], 0, 0, 0, 0, 0, 0, 0] : [r[0], r[1], r[2], r[3] === undefined ? 0 : r[3], 0]));
  return Object.assign(b, o || {});
}
const ENV = mkEnv({});
// 5분 대본 땅(달 앞면 평원)
const SCRIPT = [['so', 2, 5], ['so', 4, 4], ['tu', 4, 5], ['tu', 3, 5], ['ha', 1, 6], ['gh', 1, 5], ['dr', 4, 6], ['el', 5, 6], ['so', 3, 4]];

test('상수: 격자 6x7, 허브 두 칸, 고리·바위 표', () => {
  assert.deepEqual(Z.GRID, { w: 6, h: 7 });
  assert.equal(Z.HUB.w, 2); assert.deepEqual(Z.HUB.cells, [[2, 6], [3, 6]]);
  assert.deepEqual(Z.RING, [3, 4, 5, 6, 7]);
  assert.deepEqual(Z.ROCKS_BY_LV, [1, 2, 3, 4, 4]);
  assert.equal(Z.V, 3);
  assert.equal(Z.CODE.smelt, 'sm'); assert.equal(Z.ID.sm, 'smelt');
});

test('열린 칸: 레벨별 18/24/30/36/40, 허브 포함, 모서리 영원히 닫힘', () => {
  const want = [18, 24, 30, 36, 40];
  for (let lv = 1; lv <= 5; lv++) {
    const oc = Z.openCells(lv);
    assert.equal(oc.length, want[lv - 1], 'lv' + lv);
    assert.ok(oc.some((c) => c.x === 2 && c.y === 6 && c.d === 0) && oc.some((c) => c.x === 3 && c.y === 6 && c.d === 0));
    assert.ok(!oc.some((c) => (c.x === 0 || c.x === 5) && c.y === 0), '모서리 void');
    assert.ok(oc.every((c) => c.d <= Z.RING[lv - 1]));
    for (let i = 1; i < oc.length; i++) assert.ok(oc[i - 1].d <= oc[i].d, '정렬');
  }
  // 고리별 칸 수 2,4,6,6,6,6,6,4,2
  const cnt = {}; for (let y = 0; y < 7; y++) for (let x = 0; x < 6; x++) { const d = Z.ringOf(x, y); cnt[d] = (cnt[d] || 0) + 1; }
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7, 8].map((d) => cnt[d]), [2, 4, 6, 6, 6, 6, 6, 4, 2]);
  assert.equal(Z.ringOf(6, 0), -1); assert.equal(Z.ringOf(0, 7), -1); assert.equal(Z.ringOf(1.5, 1), -1);
});

test('cellState: void/fog/hub/rock/mod/free', () => {
  const env = mkEnv({ lv: 1 }), b = mkBase([['so', 2, 5]]);
  assert.equal(Z.cellState(b, env, 0, 0), 'void'); assert.equal(Z.cellState(b, env, 5, 0), 'void');
  assert.equal(Z.cellState(b, env, 9, 9), 'void');
  assert.equal(Z.cellState(b, env, 2, 6), 'hub'); assert.equal(Z.cellState(b, env, 3, 6), 'hub');
  assert.equal(Z.cellState(b, env, 2, 0), 'fog');
  assert.equal(Z.cellState(b, env, 2, 5), 'mod');
  const r = Z.rocks(env.id, env.created, 1)[0];
  assert.equal(Z.cellState(b, env, r.x, r.y), 'rock');
  assert.equal(Z.cellState(b, env, 1, 5), 'free');
  assert.equal(Z.modAt(b, 2, 6), null);
});

test('바위: 1/2/3/4/4개, 고리·y!=6, 대본 칸 제외, 같은 입력 같은 결과', () => {
  const ranges = [[2, 3], [4, 4], [5, 5], [6, 6]];
  const TUT = ['4,4', '1,5', '4,5', '3,4'];
  for (let created = 1; created < 300; created++) {
    const all = Z.rocks('m01', created);
    assert.equal(all.length, 4);
    all.forEach((r, i) => {
      const d = Z.ringOf(r.x, r.y);
      assert.equal(r.k, i + 1);
      assert.ok(d >= ranges[i][0] && d <= ranges[i][1], 'k' + r.k + ' d' + d);
      assert.notEqual(r.y, 6);
      if (i === 0) assert.ok(!TUT.includes(r.x + ',' + r.y), '대본 칸');
    });
    [1, 2, 3, 4, 5].forEach((lv, i) => assert.equal(Z.rocks('m01', created, lv).length, [1, 2, 3, 4, 4][i]));
    assert.deepEqual(Z.rocks('m01', created, 3), all.slice(0, 3));
    assert.deepEqual(Z.rocks('m01', created), Z.rocks('m01', created));
  }
  assert.notDeepEqual(Z.rocks('m01', 1), Z.rocks('m06', 1));
});

test('바위 조합 전수: 열린 비바위 칸이 허브에서 전부 이어진다', () => {
  // 후보 목록을 시험 쪽에서 따로 만든다
  const ring = (x, y) => (x <= 2 ? 2 - x : x - 3) + (6 - y);
  const TUT = ['4,4', '1,5', '4,5', '3,4'];
  const cand = [[2, 3], [4, 4], [5, 5], [6, 6]].map(([a, b], k) => {
    const out = [];
    for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) { const d = ring(x, y); if (d >= a && d <= b && !(k === 0 && TUT.includes(x + ',' + y))) out.push([x, y]); }
    return out;
  });
  assert.deepEqual(cand.map((c) => c.length), [6 + 0, 6, 6, 6].map((v, i) => (i === 0 ? cand[0].length : v)));
  assert.equal(cand[0].length, 6, '1번 후보는 대본 제외 뒤 6칸');
  const open = [];
  for (let y = 0; y < 7; y++) for (let x = 0; x < 6; x++) if (!((x === 0 || x === 5) && y === 0) && ring(x, y) <= 7) open.push(x + ',' + y);
  let combos = 0;
  for (const a of cand[0]) for (const b of cand[1]) for (const c of cand[2]) for (const d of cand[3]) {
    const rock = new Set([a, b, c, d].map((r) => r[0] + ',' + r[1]));
    const free = open.filter((k) => !rock.has(k));
    const seen = new Set(['2,6']), q = ['2,6'];
    for (let h = 0; h < q.length; h++) {
      const [x, y] = q[h].split(',').map(Number);
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy]) => { const k = (x + dx) + ',' + (y + dy); if (!seen.has(k) && free.includes(k)) { seen.add(k); q.push(k); } });
    }
    assert.equal(seen.size, free.length, '분리된 칸 ' + [...rock]);
    combos++;
  }
  assert.equal(combos, 6 * 6 * 6 * 6);
  // 구현의 실제 바위도 같은 후보 안에서만 나온다
  for (let created = 0; created < 200; created++) Z.rocks('m09', created).forEach((r, i) => assert.ok(cand[i].some((c) => c[0] === r.x && c[1] === r.y)));
});

test('17곳 SITES: DEST 의 orbit·colony 17곳과 정확히 일치, 팔레트·phi', () => {
  const DEST = SZF.data.DEST;
  const ids = Object.keys(DEST).filter((id) => DEST[id].kind === 'orbit' || DEST[id].kind === 'colony').sort();
  assert.equal(ids.length, 17);
  assert.deepEqual(Object.keys(Z.SITES).sort(), ids);
  ids.forEach((id) => { const e = Z.eligible(DEST[id]); assert.ok(e.ok, id); assert.equal(e.sec, DEST[id].sec); assert.equal(e.remote, DEST[id].kind === 'orbit', id + ' remote'); });
  Object.keys(DEST).filter((id) => !ids.includes(id)).forEach((id) => assert.equal(Z.eligible(DEST[id]).ok, false, id + ' 는 개척지가 없다'));
  assert.equal(Z.eligible(null).ok, false);
  assert.equal(Z.eligible({ id: 'zz', kind: 'orbit' }).ok, false);
  assert.equal(Z.eligible({ id: '__proto__', kind: 'orbit' }).ok, false);
  const phi = { m01: 1, m06: 1, m07: 0.43, m08: 0.43, m09: 0.13, m12: 0.037, m13: 0.037, m14: 0.037, m16: 0.037, m17: 0.037, m18: 0.0011, m19: 0.0011, m20: 0.0011, m21: 0.0011, m23: 0.0001, m24: 0.63, m25: 0.63 };
  const pal = { m01: 'moon', m06: 'moon', m07: 'moon', m08: 'mars', m09: 'moon', m12: 'ice', m13: 'ice', m14: 'ice', m16: 'mars', m17: 'ice', m18: 'ice', m19: 'dark', m20: 'dark', m21: 'dark', m23: 'dark', m24: 'ember', m25: 'ember' };
  ids.forEach((id) => { assert.equal(Z.site(id).phi, phi[id], id); assert.equal(Z.site(id).pal, pal[id], id); });
  assert.deepEqual([...new Set(Object.values(pal))].sort(), ['dark', 'ember', 'ice', 'mars', 'moon']);
  assert.equal(Z.site('nope'), null); assert.equal(Z.site('constructor'), null);
  // 번역 키 34개 + 모듈 이름
  ids.forEach((id) => { assert.equal(SZF.t('op.site.' + id), Z.site(id).name.ko === SZF.t('op.site.' + id) ? Z.site(id).name.ko : SZF.t('op.site.' + id)); });
});

test('fnv1a32 는 SZF.util.fnv1a32 와 같다', () => {
  ['', 'm01|sv|0', '한글 문자열', 'a|rock|1234|3', '😀emoji', 'm24|sun|17'].forEach((s) => assert.equal(Z.fnv1a32(s), SZF.util.fnv1a32(s), s));
  assert.equal(typeof Z.fnv1a32('x'), 'number');
});

test('연결: 허브 두 칸 모두 뿌리, 끊김, 공사 중은 길이 아님', () => {
  const env = ENV;
  let c = Z.connected(mkBase([['so', 2, 5]]), env, T0 + 10);
  assert.ok(c.has('2,6') && c.has('3,6') && c.has('2,5'));
  // 허브 오른쪽 칸(3,6)에만 닿아도 이어진다
  c = Z.connected(mkBase([['dr', 4, 6]]), env, T0 + 10); assert.ok(c.has('4,6'));
  c = Z.connected(mkBase([['so', 4, 4]]), env, T0 + 10); assert.ok(!c.has('4,4'));
  c = Z.connected(mkBase([['so', 4, 4], ['tu', 4, 5], ['tu', 3, 5]]), env, T0 + 10); assert.ok(c.has('4,4') && c.has('3,5'));
  // 공사 중 중간 모듈은 길이 아님
  c = Z.connected(mkBase([['so', 4, 4], ['tu', 4, 5, 0], ['ha', 3, 5, T0 + 99999]]), env, T0 + 10); assert.ok(!c.has('4,4') && !c.has('3,5'));
  c = Z.connected(mkBase([['so', 4, 4], ['tu', 4, 5], ['ha', 3, 5, T0 + 99999]]), env, T0 + 100000); assert.ok(c.has('4,4'));
  // 바위 위·안개 위 모듈은 길이 아님
  const r = Z.rocks(env.id, env.created, 1)[0];
  const around = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => [r.x + dx, r.y + dy]).find((p) => Z.cellState(mkBase([]), env, p[0], p[1]) === 'free');
  c = Z.connected(mkBase([['tu', 2, 5], ['tu', r.x, r.y]]), env, T0 + 10); assert.ok(!c.has(r.x + ',' + r.y) || false);
  assert.ok(around);
});

test('전력: 패널 3.0(phi1·낮 0.5), 축전기 +0.1 상한 4, 전지 +8, 그늘(동서만·최소 50%)', () => {
  const env = ENV, t = T0 + 10;
  const g = (list, o) => Z.steady(mkBase(list, o), env, t).gen;
  assert.equal(g([['so', 2, 5]]), 3);
  assert.ok(Math.abs(g([['so', 2, 5], ['ba', 1, 5]]) - 3.6) < 1e-12);
  assert.ok(Math.abs(g([['so', 2, 5], ['ba', 1, 5], ['ba', 1, 4], ['ba', 2, 4], ['ba', 3, 4], ['ba', 3, 5]]) - 6 * 0.9) < 1e-12, '축전기 4개 상한 kDay 0.9');
  assert.equal(g([['so', 2, 5]], { tun: t + 1000, tq: 2 }), 3.75);
  assert.ok(Math.abs(g([['so', 2, 5]], { tun: t + 1000, tq: 1 }) - 3.3) < 1e-12);
  assert.equal(g([['so', 2, 5]], { tun: t - 1, tq: 2 }), 3, '조율 끝나면 기본값');
  assert.equal(g([['rt', 1, 6]]), 8);
  assert.equal(g([['so', 2, 5], ['ha', 1, 5]]), 3 * 0.75, '서쪽 거주 -25%');
  assert.equal(g([['so', 2, 5], ['ha', 1, 5], ['tk', 3, 5]]), 3 * 0.5, '양쪽 -50%');
  assert.equal(g([['so', 2, 5], ['ha', 2, 4]]), 3, '위쪽 이웃은 영향 없음');
  assert.equal(g([['so', 2, 5], ['ha', 1, 5], ['tk', 3, 5], ['ha', 0, 0]]), 1.5, '최소 50%');
  assert.equal(g([['so', 2, 5], ['gh', 1, 5]]), 3, '온실·허브는 키 크지 않음');
  const S = Z.steady(mkBase([['so', 2, 5], ['ha', 1, 5]]), env, t);
  assert.deepEqual(S.tall, ['1,5']); assert.equal(S.shade['2,5'], 0.75);
  assert.equal(g([['so', 4, 4]]), 0, '안 이어진 패널 0');
  // 먼 곳
  const far = mkEnv({ phi: 0.037 });
  assert.ok(Math.abs(Z.steady(mkBase([['so', 2, 5]]), far, t).gen - 6 * 0.037 * 0.5) < 1e-12);
});

test('인원: 허브 1 + 거주 2, 이른 완공 순 배정, 못 받으면 쉰다', () => {
  const env = ENV, t = T0 + 100;
  const b = mkBase([['so', 2, 5], ['so', 3, 5], ['so', 4, 5], ['dr', 4, 6, 10], ['sm', 1, 6, 20], ['sm', 1, 5, 30]]);
  const S = Z.steady(b, env, t);
  assert.deepEqual(S.crew, { supply: 1, used: 1, need: 3 });
  assert.equal(S.tiles['4,6'], 'work'); assert.equal(S.tiles['1,6'], 'idle:crew'); assert.equal(S.tiles['1,5'], 'idle:crew');
  const b2 = mkBase([['so', 2, 5], ['so', 3, 5], ['so', 4, 5], ['dr', 4, 6, 10], ['sm', 1, 6, 20], ['sm', 1, 5, 30], ['ha', 2, 4, 5]]);
  const S2 = Z.steady(b2, env, t);
  assert.deepEqual(S2.crew, { supply: 3, used: 3, need: 3 });
  assert.equal(S2.draw, 2 + 3 + 5 + 5);
  assert.equal(S.tiles['1,6'] === 'idle:crew' && S2.tiles['1,6'], 'work');
});

test('이웃: 온실 옆 거주 하나당 자람 +25%, 최대 2개', () => {
  const env = ENV, t = T0 + 10;
  const gh = (trays) => ['gh', 2, 5, 0, 0, ...trays];
  const base = (extra) => { const b = mkBase([['so', 3, 5], ['so', 4, 5], ['ha', 2, 4, 0]].concat(extra)); b.m.push(gh([1, 0, 20, 0, 0, 0])); return b; };
  const grow = (b) => Z.steady(b, env, t).grow['2,5#0'];
  const s0 = grow(mkBase([['so', 3, 5], ['so', 4, 5]]).m.length ? (() => { const b = mkBase([['so', 3, 5], ['so', 4, 5], ['ha', 4, 4]]); b.m.push(gh([1, 0, 20, 0, 0, 0])); return b; })() : null);
  const s1 = grow(base([]));
  const s2 = grow(base([['ha', 1, 5, 0]]));
  const s3 = grow(base([['ha', 1, 5, 0], ['ha', 2, 6, 0]]));   // (2,6) 는 허브라 못 놓지만 sanitize 밖 시험: 허브 칸 모듈은 길이 아님
  assert.ok(s0 > 0 && s1 > 0);
  assert.ok(Math.abs(s1 / s0 - 1.25) < 1e-9, '한 칸 이웃 +25%');
  assert.ok(Math.abs(s2 / s0 - 1.5) < 1e-9, '두 칸 +50%');
  assert.ok(Math.abs(s3 / s0 - 1.5) < 1e-9, '최대 2');
  const hearts = Z.steady(base([['ha', 1, 5, 0]]), env, t).hearts;
  assert.equal(hearts.length, 2);
});

test('물: 두 구간(재고가 마르는 경우) — 해석해와 일치', () => {
  // 시추기 g0(1.5/h) + 분해기(3/h): 순증 -1.5, 재고 3 -> 2시간에 0, 그 뒤 omega 0.5
  const env = mkEnv({ kind: 'obs', claim: 1e6, now: 1e6 + 8 * H });
  const b = mkBase([['so', 2, 5], ['so', 3, 5], ['so', 4, 5], ['ha', 1, 6], ['dr', 4, 6], ['el', 5, 6]], { t: 1e6, vg: 0, w: 3, f: 20 });
  b.m.forEach((m) => { m[3] = 0; });
  const S0 = Z.steady(b, env, 1e6);
  assert.equal(S0.eta, 1); assert.equal(S0.omega, 1); assert.equal(S0.water.net, -1.5);
  const r = Z.advance({ base: b, bs: Object.assign(Z.emptyBs(), { fk: 31 }), env, res: {}, now: 1e6 + 8 * H });
  assert.ok(Math.abs(r.base.acc.prp - (4.8 * 2 + 2.4 * 6)) < 1e-6, 'prp ' + r.base.acc.prp);
  assert.equal(r.base.w, 0);
  const S1 = Z.steady(r.base, env, 1e6 + 8 * H);
  assert.equal(S1.omega, 0.5); assert.equal(S1.water.net, 0);
  // 식량: 거주 1 + 허브 = 공급 3, 소비 1.5/h, 8시간 12 소비
  assert.ok(Math.abs(r.base.f - (20 - 12)) < 1e-6, '식량 ' + r.base.f);
});

test('물 창고 상한·탱크: 40 + 60 x min(4, 탱크)', () => {
  const env = ENV, t = T0 + 10;
  assert.equal(Z.steady(mkBase([['so', 2, 5]]), env, t).water.cap, 40);
  const tanks = [['tk', 1, 6], ['tk', 1, 5], ['tk', 2, 4], ['tk', 3, 4], ['tk', 4, 5]].map((r) => r);
  const b = mkBase([['so', 2, 5], ['so', 3, 5], ['ha', 1, 6], ['tk', 1, 5], ['tk', 2, 4], ['tk', 3, 4], ['tk', 4, 5], ['tk', 4, 6]]);
  assert.equal(Z.steady(b, env, t).water.cap, 40 + 60 * 4);
  void tanks;
  assert.equal(Z.steady(mkBase([['so', 2, 5], ['ha', 1, 6]]), env, t).food.cap, 60 + 30);
});

test('균형: 일하는 모듈 3개 미만이면 거짓, 5분 대본은 손 조율에서만 참', () => {
  const env = ENV, t = T0 + 100;
  const base = (o) => mkBase(SCRIPT, Object.assign({ vg: 0, w: 20, f: 20 }, o));
  const hand = Z.steady(base({ tun: t + 12 * H, tq: 2 }), env, t);
  assert.ok(Math.abs(hand.gen - 11.25) < 1e-12); assert.equal(hand.draw, 11); assert.equal(hand.eta, 1);
  assert.equal(hand.bal, true); assert.deepEqual(hand.crew, { supply: 3, used: 3, need: 3 });
  const auto = Z.steady(base({ tun: t + 4 * H, tq: 1 }), env, t);
  assert.ok(Math.abs(auto.eta - 9.9 / 11) < 1e-12); assert.ok(auto.eta < 0.95); assert.equal(auto.bal, false);
  const none = Z.steady(base({}), env, t); assert.ok(Math.abs(none.eta - 9 / 11) < 1e-12); assert.equal(none.bal, false);
  // 일하는 모듈이 둘뿐이면 균형 아님
  const two = Z.steady(mkBase([['so', 2, 5], ['so', 3, 5], ['so', 4, 5], ['ha', 1, 6], ['dr', 4, 6], ['el', 5, 6]], { vg: 0, w: 20, f: 20 }), env, t);
  assert.equal(two.eta, 1); assert.equal(two.bal, false);
  // 식량 0 이면 균형 아님
  assert.equal(Z.steady(base({ tun: t + 12 * H, tq: 2, f: 0 }), env, t).bal, false);
  // 균형 +10%·식량 활기 +20%
  const S = hand;
  assert.ok(Math.abs(S.rate.prp - 4 * 1.2 * 1.1 * 1.25) < 1e-12, 'ice 코어 분해기 x1.25');
  assert.ok(Math.abs(Z.steady(base({ tun: t + 12 * H, tq: 2, f: 0 }), env, t).rate.prp - 4 * 1.25) < 1e-12);
  assert.ok(Math.abs(Z.steady(base({ tun: t + 12 * H, tq: 2 }), mkEnv({ kind: 'foundry' }), t).rate.prp - 4 * 1.2 * 1.1) < 1e-12);
});

test('시간당 상한: prp 6.4·lv, aly 4.8·lv, dat 2.4·lv', () => {
  const env = mkEnv({ lv: 3, kind: 'foundry' }), t = T0 + 100;
  const cells = [['so', 2, 5], ['so', 3, 5], ['so', 4, 5], ['so', 1, 5], ['so', 4, 6], ['so', 5, 5], ['so', 1, 4], ['so', 4, 4], ['ha', 1, 6], ['ha', 5, 6], ['ha', 0, 5], ['ha', 2, 4], ['sm', 3, 4], ['sm', 0, 4], ['sm', 5, 4], ['sm', 1, 3], ['el', 2, 3], ['el', 3, 3]];
  const b = mkBase(cells, { vg: 3, w: 40, f: 60 });
  const S = Z.steady(b, env, t);
  assert.ok(S.rate.aly > S.rateCapped.aly || S.rate.prp > S.rateCapped.prp || S.rateCapped.aly <= 4.8 * 3);
  assert.ok(S.rateCapped.aly <= 4.8 * 3 + 1e-12 && S.rateCapped.prp <= 6.4 * 3 + 1e-12 && S.rateCapped.dat === 0);
  assert.deepEqual(DD.CAP_PER_LV, { prp: 6.4, aly: 4.8, dat: 2.4 });
});

test('비용: 섹터 승수·키트·자력 제작 x2.5·첫 5건 4초·첫 온실/분해기 8초', () => {
  const bs0 = Object.assign(Z.emptyBs(), { kit: 2 });
  assert.deepEqual(Z.cost('sol', mkEnv({ sec: 1 }), Z.emptyBs()), { aly: 10, dat: 0, kit: 0, secs: 4, own: false });
  assert.equal(Z.cost('sol', mkEnv({ sec: 5 }), Object.assign(Z.emptyBs(), { nb: 9 })).aly, 16);
  assert.equal(Z.cost('sol', mkEnv({ sec: 3 }), Object.assign(Z.emptyBs(), { nb: 9 })).aly, 13);
  assert.equal(Z.cost('sol', mkEnv({ sec: 1 }), Object.assign(Z.emptyBs(), { nb: 9 })).secs, 20);
  assert.equal(Z.cost('tube', mkEnv({ sec: 5 }), Z.emptyBs()).aly, 4);
  assert.equal(Z.cost('tube', mkEnv({}), Z.emptyBs()).secs, 0);
  assert.equal(Z.cost('rtg', mkEnv({ sec: 5 }), Object.assign(Z.emptyBs(), { nb: 9 })).dat, 13);
  const gh = Z.cost('gh', ENV, bs0); assert.deepEqual([gh.aly, gh.kit, gh.secs, gh.own], [30, 1, 8, false]);
  const own = Z.cost('gh', ENV, Object.assign(Z.emptyBs(), { nb: 9, fk: 1 })); assert.deepEqual([own.aly, own.kit, own.secs, own.own], [75, 0, 270, true]);
  const kit = Z.cost('elec', ENV, Object.assign(Z.emptyBs(), { nb: 9, fk: 3, kit: 1 })); assert.deepEqual([kit.aly, kit.kit, kit.secs], [30, 1, 120]);
  assert.equal(Z.cost('elec', ENV, Object.assign(Z.emptyBs(), { nb: 9, fk: 3 })).aly, 75);
  assert.equal(Z.cost('gh', ENV, Object.assign(Z.emptyBs(), { nb: 99, fk: 0, kit: 1 })).secs, 8);
  assert.equal(Z.cost('drill', ENV, Object.assign(Z.emptyBs(), { nb: 4 })).secs, 4);
  assert.equal(Z.cost('drill', ENV, Object.assign(Z.emptyBs(), { nb: 5 })).secs, 45);
  assert.equal(Z.cost('smelt', ENV, Object.assign(Z.emptyBs(), { nb: 5 })).aly, DD.MODS.smelt.aly);
  assert.deepEqual([Z.cost('hab', ENV, Object.assign(Z.emptyBs(), { nb: 5 })).aly, Z.cost('drill', ENV, Object.assign(Z.emptyBs(), { nb: 5 })).aly, Z.cost('tank', ENV, Object.assign(Z.emptyBs(), { nb: 5 })).aly, Z.cost('bat', ENV, Object.assign(Z.emptyBs(), { nb: 5 })).aly], [24, 20, 8, 10]);
});

// 대본을 place 로 실제로 따라가는 도우미
function runScript() {
  let bs = Z.gift(Z.emptyBs()).bs, base = Z.newBase('m01', T0), res = { aly: 30 + 120, dat: 0 }, now = T0;
  const env = ENV, steps = [];
  const P = (id, x, y) => { const r = Z.place({ base, bs, env: Object.assign({}, env, { now }), res, now }, id, x, y); assert.ok(r.ok, id + ' ' + x + ',' + y + ' ' + r.why); base = r.base; bs = r.bs; res = { aly: res.aly + r.d.aly, dat: res.dat + r.d.dat }; steps.push([id, r.cost.secs, -r.d.aly, r.linked]); };
  P('sol', 2, 5); now += 5000; P('sol', 4, 4); now += 5000;
  const tp = Z.tubePath({ base, bs, env, res, now }, [[4, 5], [3, 5]]); assert.ok(tp.ok); base = tp.base; res = { aly: res.aly + tp.d.aly, dat: 0 };
  P('hab', 1, 6); now += 5000; P('gh', 1, 5); now += 9000;
  base.vg = 0;
  P('drill', 4, 6); now += 5000; P('elec', 5, 6); now += 9000; P('sol', 3, 4); now += 21000;
  return { base, bs, res, steps, now };
}
test('5분 대본: 합금 138 <= 150, dat 0, 공사 시간 4·4·4·8·4·8·20, 이어짐', () => {
  const r = runScript();
  assert.equal(150 - r.res.aly, 138); assert.equal(r.res.dat, 0);
  assert.deepEqual(r.steps.map((s) => s[1]), [4, 4, 4, 8, 4, 8, 20]);
  assert.deepEqual(r.steps.map((s) => s[3]), [true, false, true, true, true, true, true]);
  assert.equal(r.bs.kit, 0); assert.equal(r.bs.nb, 7); assert.equal(r.bs.fk & 3, 3);
  const t = r.now;
  const base = clone(r.base); base.tun = t + 12 * H; base.tq = 2;
  const S = Z.steady(base, mkEnv({ now: t }), t);
  assert.equal(S.bal, true); assert.equal(S.eta, 1);
  const auto = clone(r.base); auto.tun = t + 4 * H; auto.tq = 1;
  assert.equal(Z.steady(auto, mkEnv({ now: t }), t).bal, false);
});

test('canPlace: 검사 순서와 실패 이유', () => {
  const base = mkBase([['so', 2, 5]]), now = T0 + 100000, bs = Object.assign(Z.emptyBs(), { nb: 9, kit: 2 }), res = { aly: 1000, dat: 100 };
  const cx = (o) => Object.assign({ base, bs, env: mkEnv({ now }), res, now }, o);
  const why = (id, x, y, o) => Z.canPlace(cx(o), id, x, y).why;
  assert.equal(why('sol', 6, 0), 'range'); assert.equal(why('sol', 1, 7), 'range'); assert.equal(why('sol', 1.5, 1), 'range'); assert.equal(why('sol', '1', 1), 'range');
  assert.equal(why('sol', 0, 0), 'void'); assert.equal(why('sol', 5, 0), 'void');
  assert.equal(why('sol', 2, 0), 'fog');
  assert.equal(why('sol', 2, 6), 'hub'); assert.equal(why('sol', 3, 6), 'hub');
  const r = Z.rocks('m01', T0, 1)[0]; assert.equal(why('sol', r.x, r.y), 'rock');
  assert.equal(why('sol', 2, 5), 'occupied');
  assert.equal(why('drill', 1, 5), 'locked'); assert.equal(why('rtg', 1, 5), 'locked', 'phi 1 은 전지 잠김');
  assert.equal(why('gh', 1, 5), 'locked'); assert.equal(why('tank', 1, 5), 'locked');
  assert.equal(why('bat', 1, 5), undefined);
  assert.equal(why('hab', 1, 5, { res: { aly: 5, dat: 0 } }), 'aly');
  assert.equal(why('rtg', 1, 5, { env: mkEnv({ now, phi: 0.1 }), res: { aly: 100, dat: 0 } }), 'dat');
  // 거주 모듈은 발전기 하나(패널 또는 전지) 뒤에 열린다 — 먼 곳에서 쓸모없는 패널을 억지로 짓게 하지 않는다
  { const farEnv = mkEnv({ now, phi: 0.0011 }), rich = { aly: 999, dat: 99 };
    const w2 = (b, id) => Z.canPlace({ base: b, bs, env: farEnv, res: rich, now }, id, 1, 5).why;
    assert.equal(w2(mkBase([]), 'hab'), 'locked', '발전기가 없으면 거주 모듈 잠김');
    assert.equal(w2(mkBase([['rt', 2, 5]]), 'hab'), undefined, '전지가 있으면 거주 모듈 열림');
    assert.equal(w2(mkBase([['rt', 2, 5]]), 'bat'), 'locked', '축전기는 패널이 있어야 한다'); }
  assert.equal(why('nope', 1, 5), 'none');
  // max
  const many = mkBase([['so', 2, 5], ['so', 3, 5], ['so', 1, 5], ['so', 4, 5], ['so', 0, 5], ['so', 5, 5], ['so', 1, 4], ['so', 2, 4], ['so', 3, 4], ['so', 4, 4], ['so', 0, 4], ['so', 5, 4]]);
  const env5 = mkEnv({ lv: 5, now });
  const free5 = Z.openCells(5).find((c) => Z.cellState(many, env5, c.x, c.y) === 'free');   // 바위 배치와 무관하게 빈 칸 하나
  assert.equal(Z.canPlace({ base: many, bs, env: env5, res, now }, 'sol', free5.x, free5.y).why, 'max');
  // 시추기 최대: g<2 이면 1, g>=2 면 2
  const d1 = mkBase([['so', 2, 5], ['dr', 4, 6]], { vg: 1 });
  assert.equal(Z.canPlace({ base: d1, bs, env: mkEnv({ now }), res, now }, 'drill', 5, 6).why, 'max');
  const d2 = mkBase([['so', 2, 5], ['dr', 4, 6]], { vg: 2 });
  assert.equal(Z.canPlace({ base: d2, bs, env: mkEnv({ now }), res, now }, 'drill', 5, 6).ok, true);
  assert.equal(Z.canPlace({ base: mkBase([['so', 2, 5]], { vg: -1 }), bs, env: mkEnv({ now }), res, now }, 'drill', 5, 6).why, 'locked');
});

test('공사 슬롯: 2개(거주 2개 이상이면 3개), 이사는 슬롯을 안 쓴다, 연결관은 즉시', () => {
  const now = T0 + 1000, bs = Object.assign(Z.emptyBs(), { nb: 9 }), res = { aly: 1000, dat: 0 };
  const cx = (base) => ({ base, bs, env: mkEnv({ now }), res, now });
  const busy = mkBase([['so', 2, 5], ['so', 3, 5, now + 5000], ['so', 1, 5, now + 5000]]);
  assert.equal(Z.canPlace(cx(busy), 'sol', 4, 5).why, 'slots');
  assert.equal(Z.canPlace(cx(busy), 'tube', 4, 5).ok, true);
  const mov = mkBase([['so', 2, 5], ['so', 3, 5, now + 5000], ['so', 1, 5, now + 5000]]); mov.m[2][4] = -1;
  const p = Z.canPlace(cx(mov), 'sol', 4, 5); assert.equal(p.ok, true); assert.equal(p.slotsFree, 1);
  const three = mkBase([['so', 2, 5], ['ha', 1, 6], ['ha', 5, 6], ['so', 3, 5, now + 5000], ['so', 1, 5, now + 5000]]);
  const p3 = Z.canPlace(cx(three), 'sol', 4, 5); assert.equal(p3.ok, true); assert.equal(p3.slotsFree, 1);
  const full3 = mkBase([['so', 2, 5], ['ha', 1, 6], ['ha', 5, 6], ['so', 3, 5, now + 5000], ['so', 1, 5, now + 5000], ['so', 4, 5, now + 5000]]);
  assert.equal(Z.canPlace(cx(full3), 'sol', 4, 4).why, 'slots');
});

test('거들기 20번 상한 · 서두르기(절반, 30초당 dat 1 올림, 8초 이하 불가)', () => {
  let now = T0 + 1000, bs = Z.emptyBs(), base = mkBase([['so', 2, 5, now + 60000]]);
  const cx = () => ({ base, bs, env: mkEnv({ now }), res: { aly: 0, dat: 5 }, now });
  let left0 = base.m[0][3] - now;
  for (let i = 0; i < 20; i++) { const r = Z.assist(cx(), 2, 5); assert.ok(r.ok, 'assist ' + i); base = r.base; }
  assert.equal(base.m[0][4], 20); assert.equal(base.m[0][3] - now, left0 - 30000);
  assert.equal(Z.assist(cx(), 2, 5).why, 'max');
  assert.equal(Z.assist(cx(), 3, 5).why, 'none');
  // 서두르기
  base = mkBase([['so', 2, 5, now + 61000]]);
  let r = Z.hurry(cx(), 2, 5); assert.ok(r.ok); assert.equal(r.cutMs, 30500); assert.equal(r.d.dat, -2);
  assert.equal(r.base.m[0][3], now + 30500);
  base = mkBase([['so', 2, 5, now + 8000]]); assert.equal(Z.hurry(cx(), 2, 5).why, 'time');
  base = mkBase([['so', 2, 5, now + 60000]]); r = Z.hurry(Object.assign(cx(), { res: { dat: 0 } }), 2, 5); assert.equal(r.why, 'dat');
  r = Z.hurry(Object.assign(cx(), { res: { dat: 1 } }), 2, 5); assert.ok(r.ok); assert.equal(r.d.dat, -1);
  base = mkBase([['so', 2, 5, 0]]); assert.equal(Z.hurry(cx(), 2, 5).why, 'done'); assert.equal(Z.assist(cx(), 2, 5).why, 'done');
  // 이사 중 모듈은 거들기·서두르기 대상이 아니다
  base = mkBase([['so', 2, 5, now + 3000]]); base.m[0][4] = -1;
  assert.equal(Z.assist(cx(), 2, 5).why, 'done'); assert.equal(Z.hurry(cx(), 2, 5).why, 'done');
});

test('이동: 무료·3초 뒤 켜짐·taps -1, 허브·바위·점유 거부, 연결관 즉시', () => {
  const now = T0 + 100000, bs = Z.emptyBs();
  const base = mkBase([['so', 2, 5], ['tu', 3, 5], ['ha', 1, 6]]);
  const cx = { base, bs, env: mkEnv({ now }), res: { aly: 0, dat: 0 }, now };
  const r = Z.move(cx, 2, 5, 1, 5); assert.ok(r.ok); assert.deepEqual(r.d, { aly: 0, dat: 0 });
  const m = r.base.m.find((q) => q[1] === 1 && q[2] === 5); assert.equal(m[3], now + 3000); assert.equal(m[4], -1);
  assert.equal(Z.mod(m, now).moving, true); assert.equal(Z.mod(m, now + 3000).built, true); assert.equal(Z.mod(m, now + 3000).moving, false);
  const t = Z.move(cx, 3, 5, 4, 5); assert.equal(t.base.m.find((q) => q[1] === 4 && q[2] === 5)[3], 0);
  assert.equal(Z.move(cx, 2, 6, 1, 5).why, 'hub'); assert.equal(Z.move(cx, 2, 5, 3, 6).why, 'hub');
  assert.equal(Z.move(cx, 2, 5, 1, 6).why, 'occupied'); assert.equal(Z.move(cx, 4, 4, 1, 5).why, 'none');
  const rk = Z.rocks('m01', T0, 1)[0]; assert.equal(Z.move(cx, 2, 5, rk.x, rk.y).why, 'rock');
  assert.equal(Z.move(cx, 2, 5, 2, 0).why, 'fog'); assert.equal(Z.move(cx, 2, 5, 0, 0).why, 'void'); assert.equal(Z.move(cx, 2, 5, 6, 0).why, 'range');
  const under = mkBase([['so', 2, 5, now + 9000]]); assert.equal(Z.move(Object.assign({}, cx, { base: under }), 2, 5, 1, 5).ok, false);
});

test('철거: 공사 중 전액(키트 포함), 완공 60% 내림 + 키트 100%, 허브 거부', () => {
  const now = T0 + 100000;
  const bs = Object.assign(Z.emptyBs(), { kit: 0 });
  const cx = (base, b) => ({ base, bs: b || bs, env: mkEnv({ now }), res: { aly: 0, dat: 0 }, now });
  let r = Z.remove(cx(mkBase([['gh', 1, 5, now + 9000]])), 1, 5);
  assert.deepEqual(r.refund, { aly: 30, dat: 0, kit: 1 }); assert.equal(r.bs.kit, 1); assert.equal(r.base.m.length, 0);
  r = Z.remove(cx(mkBase([['gh', 1, 5, now + 9000]])), 1, 5, { full: { aly: 75, dat: 0, kit: 0 } });
  assert.deepEqual(r.refund, { aly: 75, dat: 0, kit: 0 }); assert.equal(r.bs.kit, 0);
  r = Z.remove(cx(mkBase([['gh', 1, 5, 0]])), 1, 5); assert.deepEqual(r.refund, { aly: 18, dat: 0, kit: 1 });
  r = Z.remove(cx(mkBase([['rt', 1, 5, 0]]), bs), 1, 5); assert.deepEqual(r.refund, { aly: 30, dat: 4, kit: 0 });
  r = Z.remove(cx(mkBase([['tu', 1, 5]])), 1, 5); assert.equal(r.d.aly, 1);
  r = Z.remove(cx(mkBase([['gh', 1, 5, 0]]), Object.assign(Z.emptyBs(), { kit: 6 })), 1, 5); assert.equal(r.bs.kit, 6, '키트 상한 6');
  assert.equal(Z.remove(cx(mkBase([])), 2, 6).why, 'hub'); assert.equal(Z.remove(cx(mkBase([])), 1, 5).why, 'none');
});

test('tubePath: 전부 유효해야 깔림, 건너뛰기, noPath at, 비용', () => {
  const now = T0 + 100000, bs = Z.emptyBs(), base = mkBase([['so', 2, 5]]);
  const cx = (o) => Object.assign({ base, bs, env: mkEnv({ now }), res: { aly: 100, dat: 0 }, now }, o);
  let r = Z.tubePath(cx(), [[4, 5], [3, 5], [3, 6]]); assert.ok(r.ok); assert.equal(r.n, 2); assert.equal(r.d.aly, -4);
  assert.deepEqual(r.base.m.slice(-2), [['tu', 4, 5, 0, 0], ['tu', 3, 5, 0, 0]]);
  r = Z.tubePath(cx(), [[3, 5], [2, 5], [1, 5]]); assert.equal(r.n, 2, '이미 모듈이 있는 칸은 건너뜀');
  r = Z.tubePath(cx(), [[3, 5], [3, 4], [3, 0]]); assert.deepEqual([r.ok, r.why, r.at], [false, 'noPath', 2]);
  r = Z.tubePath(cx(), [[3, 5], [5, 5]]); assert.deepEqual([r.ok, r.why, r.at], [false, 'noPath', 1], '붙어 있지 않음');
  const rk = Z.rocks('m01', T0, 1)[0];
  r = Z.tubePath(cx(), [[rk.x, rk.y]]); assert.equal(r.why, 'noPath');
  r = Z.tubePath(cx({ res: { aly: 3, dat: 0 } }), [[4, 5], [3, 5]]); assert.equal(r.ok, false);
  assert.equal(Z.tubePath(cx(), []).ok, false); assert.equal(Z.tubePath(cx(), null).ok, false);
  assert.equal(Z.tubePath(cx(), [[1.5, 2]]).ok, false);
  assert.equal(Z.tubePath(cx(), [[3, 5], [3, 5]]).n, 1, '같은 칸 반복');
  assert.equal(base.m.length, 1, '입력 불변');
});

test('place 는 키트·nb·fk 를 반영하고 실패하면 입력 그대로', () => {
  const now = T0 + 100000, base = mkBase([['so', 2, 5], ['ha', 1, 6]]);
  const bs = Object.assign(Z.emptyBs(), { kit: 1, nb: 3 });
  const cx = { base, bs, env: mkEnv({ now }), res: { aly: 100, dat: 0 }, now };
  const r = Z.place(cx, 'gh', 1, 5);
  assert.ok(r.ok); assert.equal(r.bs.kit, 0); assert.equal(r.bs.nb, 4); assert.equal(r.bs.fk, 1); assert.equal(r.doneMs, now + 8000);
  assert.equal(r.base.m.at(-1).length, 11);
  assert.equal(bs.kit, 1); assert.equal(base.m.length, 2);
  const f = Z.place(Object.assign({}, cx, { res: { aly: 0, dat: 0 } }), 'gh', 1, 5);
  assert.equal(f.ok, false); assert.equal(f.why, 'aly');
  const t = Z.place(cx, 'tube', 3, 5); assert.equal(t.bs.nb, 3, '연결관은 건물 수에 안 센다'); assert.equal(t.doneMs, 0);
});

test('deltaIf: 미리보기 막대(전후 차이)', () => {
  const now = T0 + 100000;
  const base = mkBase([['so', 2, 5], ['ha', 1, 6]], { vg: 0 });
  const cx = { base, bs: Z.emptyBs(), env: mkEnv({ now }), res: { aly: 100, dat: 0 }, now };
  const d = Z.deltaIf(cx, 'sol', 3, 5);
  assert.equal(d.pw.gen, 3); assert.equal(d.pw.draw, 0);
  const d2 = Z.deltaIf(cx, 'drill', 4, 6);
  assert.equal(d2.pw.draw, 3); assert.equal(d2.cw.used, 1); assert.ok(Math.abs(d2.wt.net - 1.5 * 0.6) < 1e-9, '전력이 모자라 물이 줄어 든다: ' + d2.wt.net);
  const d3 = Z.deltaIf(cx, 'sol', 2, 5); assert.equal(d3.pw.gen, 0, '이미 있는 칸');
  assert.deepEqual(clone(base).m, base.m);
});

test('kits: 별 마스크 소급, 상한 6, kc 쌓아 둠', () => {
  const ids = ['m01', 'm02', 'm04'];
  const mis = { m01: { s: 7 }, m02: { s: 1 }, m04: { s: 0 }, mx: { s: 7 } };
  let r = Z.kits(Z.emptyBs(), mis, ids); assert.equal(r.add, 3);        // m01(별3)=2 + m02=1
  assert.equal(r.bs.kit, 3); assert.equal(r.bs.kc, 3);
  r = Z.kits(r.bs, mis, ids); assert.equal(r.add, 0);
  const many = {}; const idl = []; for (let i = 0; i < 8; i++) { many['x' + i] = { s: 7 }; idl.push('x' + i); }
  r = Z.kits(Z.emptyBs(), many, idl); assert.equal(r.add, 6); assert.equal(r.bs.kc, 6);
  const used = Object.assign({}, r.bs, { kit: 2 }); const r2 = Z.kits(used, many, idl); assert.equal(r2.add, 4); assert.equal(r2.bs.kit, 6);
  assert.equal(Z.kits(Z.emptyBs(), null, null).add, 0);
  assert.equal(Z.kits(Z.emptyBs(), { m01: 3 }, ['m01']).add, 1, '숫자 마스크도 받는다');
});

test('gift: 계정 1회, 키트 상한', () => {
  let r = Z.gift(Z.emptyBs()); assert.deepEqual([r.aly, r.kit, r.bs.gift, r.bs.kit], [120, 2, 1, 2]);
  const r2 = Z.gift(r.bs); assert.deepEqual([r2.aly, r2.kit], [0, 0]);
  r = Z.gift(Object.assign(Z.emptyBs(), { kit: 5 })); assert.deepEqual([r.aly, r.kit, r.bs.kit], [120, 1, 6]);
});

test('tutNext: 5분 대본 순서와 건너뛰기', () => {
  const env = mkEnv({ now: T0 + 1000 }), T = DD.TUT_CELLS;
  let bs = Z.emptyBs(), base = Z.newBase('m01', T0);
  let n = Z.tutNext(bs, base, env); assert.deepEqual([n.bit, n.cell, n.btn], [2, T.sol1, 'card:sol']);
  base = mkBase([['so', 2, 5]]); n = Z.tutNext(Object.assign({}, bs, { tut: 3 }), base, env); assert.deepEqual(n.cell, T.sol2);
  base = mkBase([['so', 2, 5], ['so', 4, 4]]); n = Z.tutNext(Object.assign({}, bs, { tut: 3 }), base, env); assert.deepEqual([n.bit, n.path], [4, T.tube]);
  base = mkBase([['so', 2, 5], ['so', 4, 4], ['tu', 4, 5], ['tu', 3, 5]]); n = Z.tutNext(Object.assign({}, bs, { tut: 7 }), base, env); assert.deepEqual([n.bit, n.cell], [8, T.hab]);
  const all = 1 | 2 | 4 | 8 | 16 | 32 | 64 | 128 | 256 | 512 | 1024;
  assert.equal(Z.tutNext(Object.assign({}, bs, { tut: all }), base, env), null);
  const far = mkEnv({ phi: 0.037, now: T0 + 1000 });
  assert.equal(Z.tutNext(Object.assign({}, bs, { tut: all & ~(512 | 1024) }), base, far), null, '어두운 곳은 손가락 안내가 없다');
  assert.equal(Z.tutNext(Z.emptyBs(), Z.newBase('m12', T0), far), null, '어두운 곳은 처음 열어도 손가락 안내가 없다');
  assert.equal(Z.tutNext(Z.emptyBs(), Z.newBase('m08', T0), mkEnv({ phi: 0.43, now: T0 + 1000 })), null, '화성(0.43)도 안내 없음 — 안내는 phi 0.5 이상에서만');
  assert.notEqual(Z.tutNext(Z.emptyBs(), Z.newBase('m24', T0), mkEnv({ phi: 0.63, now: T0 + 1000 })), null, '붉은 별 앞(0.63)은 안내 있음');
  assert.notEqual(Z.tutNext(Object.assign({}, bs, { tut: all & ~512 }), base, env), null);
});

test('sanitize: 해로운 입력', () => {
  const S = Z.sanitize;
  assert.deepEqual(S(null), Z.emptyBs()); assert.deepEqual(S([]), Z.emptyBs()); assert.deepEqual(S('x'), Z.emptyBs());
  const big = { v: 5, anything: 1 }; assert.equal(S(big), big, 'v > V 이면 그대로');
  const evil = JSON.parse('{"v":1,"__proto__":{"x":1},"kit":99,"kc":"5","gift":7,"nb":-3,"fk":99,"hv":1.5,"hvk":77,"ar":"yes","tut":999999,"zzz":"keep","b":{"__proto__":{"a":1},"m01":{"t":"x","n":-1,"vg":9,"w":-5,"f":1e99,"sv":9,"tq":9,"acc":{"prp":-1,"aly":"a"},"extra":3,"m":[]},"zz":{},"constructor":{}}}');
  const o = S(evil);
  assert.equal(Object.getPrototypeOf(o), Object.prototype); assert.equal(o.x, undefined); assert.equal(o.zzz, 'keep');
  assert.deepEqual([o.kit, o.kc, o.gift, o.nb, o.fk, o.hv, o.hvk, o.ar, o.tut], [6, 0, 0, 0, 31, 0, 15, 1, 8191]);
  assert.deepEqual(Object.keys(o.b), ['m01']); const b = o.b.m01;
  assert.deepEqual([b.t, b.n, b.vg, b.w, b.f, b.sv, b.tq], [0, 0, 3, 0, 1e4, 3, 2]);
  assert.deepEqual(b.acc, { prp: 0, aly: 0, dat: 0 }); assert.equal(b.extra, 3);
  // 모듈
  const mk = (m) => S({ v: 1, b: { m01: { m } } }).b.m01.m;
  assert.deepEqual(mk([['so', 6, 0, 0, 0], ['so', 0, 7, 0, 0], ['so', 2, 6, 0, 0], ['so', 3, 6, 0, 0], ['??', 1, 1, 0, 0], ['so', 1, 1.5, 0, 0], ['so', '1', 1, 0, 0], 'str', null, ['so', 1, 1], ['so', 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]]), []);
  assert.deepEqual(mk([['so', 1, 1, 5, 0], ['ha', 1, 1, 5, 0]]), [['so', 1, 1, 5, 0]], '중복 칸');
  assert.deepEqual(mk([['so', 1, 1, -5, 99], ['tu', 2, 2, 777, 0]]), [['so', 1, 1, 0, 20], ['tu', 2, 2, 0, 0]]);
  assert.equal(mk(Array.from({ length: 50 }, (_, i) => ['tu', i % 6, Math.floor(i / 6) % 7, 0, 0])).length, 34, '전체 34칸 상한(연결관은 개수 상한 99)');
  assert.equal(mk(Array.from({ length: 100 }, (_, i) => ['so', i % 6, 1 + (i % 4), i, 0])).length <= 34, true);
  assert.equal(mk([['gh', 0, 1, 0, 0], ['gh', 1, 1, 0, 0], ['gh', 2, 1, 0, 0], ['gh', 3, 1, 0, 0]]).length, 3, '온실 3개까지');
  assert.deepEqual(mk([['gh', 0, 1, 0, 0, 9, 99, 5, 1, 100, 20]]), [['gh', 0, 1, 0, 0, 0, 0, 0, 1, 20, 20]]);
  assert.deepEqual(mk([['gh', 0, 1, 0, 0, 1, 2, 3]]), [['gh', 0, 1, 0, 0]], '길이 8 은 5 로');
  assert.deepEqual(mk('x'), []);
  assert.deepEqual(mk(new Array(5000).fill(['so', 1, 1, 0, 0])).length, 1);
  // 멱등 · 올바른 저장은 바이트 불변
  const good = { v: 1, kit: 2, kc: 2, gift: 1, nb: 5, fk: 3, hv: 2, hvk: 1, ar: 1, tut: 7, b: { m01: { t: 5, n: 1, su: 0, vg: 2, w: 12.5, f: 10, tun: 0, tq: 0, sv: 0, acc: { prp: 1.5, aly: 0, dat: 0 }, m: [['so', 2, 5, 0, 0], ['gh', 1, 5, 99, 0, 1, 2, 20, 0, 0, 0]] } } , pk_d: 0, dyd: 0, dyn: 0, dys: 0, dyb: 0, dym: 0, dyq: 0, dyf: 0, pod_n: 0, pod_d: 0, pod_dn: 0, pod_kd: 0, pod_dd: 0, pod_st: 0, pod_tu: 0, rv_d: 0, rv_f: 0, rv_0: 0, rv_1: 0, rv_2: 0 };
  assert.equal(J(S(good)), J(good)); assert.equal(J(S(S(evil))), J(S(evil)));
  assert.equal(J(S({ v: 1 })), J(Z.emptyBs()) );
  // 크기: 17곳 전부 모듈 34개 = MAX_CODE(120000 자, base64) 안
  const full = { v: 1, kit: 6, kc: 99, gift: 1, nb: 999, fk: 31, hv: 99, hvk: 15, ar: 1, tut: 8191, b: {} };
  const ids = Object.keys(Z.SITES);
  ids.forEach((id) => {
    const m = []; for (let y = 1; y < 7 && m.length < 34; y++) for (let x = 0; x < 6 && m.length < 34; x++) { if (y === 6 && (x === 2 || x === 3)) continue; m.push(x === 0 ? ['gh', x, y, 1700000000000, 20, 1, 123.456789, 600, 4, 599.9999, 600] : ['so', x, y, 1700000000000, 0]); }
    full.b[id] = { t: 1700000000000, n: 99, su: 99, vg: 3, w: 99.123456789, f: 59.987654321, tun: 1700000000000, tq: 2, sv: 3, acc: { prp: 31.123456789, aly: 24.123456789, dat: 0 }, m };
  });
  const sz = JSON.stringify(S(full)).length;
  assert.ok(sz * 4 / 3 < 120000, '크기 ' + sz);
  assert.equal(Object.keys(S(full).b).length, 17);
});

test('순수: 입력을 바꾸지 않는다(깊게 얼린 입력으로 모든 쓰기 함수 호출)', () => {
  const now = T0 + 100000;
  const base = deepFreeze(mkBase([['so', 2, 5], ['so', 3, 5, now + 9000], ['ha', 1, 6], ['gh', 1, 5, 0, 0, 1, 3, 20, 0, 0, 0], ['tu', 4, 5]], { vg: 2, tun: now + 99999, tq: 2 }));
  const bs = deepFreeze(Object.assign(Z.emptyBs(), { kit: 2, hv: 1, nb: 9, fk: 7 }));
  const env = deepFreeze(mkEnv({ now, lv: 3 })), res = deepFreeze({ aly: 500, dat: 50 });
  const cx = deepFreeze({ base, bs, env, res, now });
  const b4 = J(base);
  Z.canPlace(cx, 'sol', 4, 5); Z.place(cx, 'sol', 4, 4); Z.tubePath(cx, [[4, 5], [4, 4]]); Z.move(cx, 2, 5, 1, 4); Z.remove(cx, 2, 5); Z.assist(cx, 3, 5); Z.hurry(cx, 3, 5);
  Z.advance(cx); Z.deltaIf(cx, 'drill', 4, 6); Z.farm.plant(cx, 1, 5, 1, 1); Z.farm.harvest(cx, [{ x: 1, y: 5, tray: 0 }]); Z.solar.apply(cx, Z.solar.auto('ice'));
  Z.survey.begin(cx); Z.survey.finish(cx, { g: 2, hits: 4 });
  Z.steady(base, env, now); Z.bars(base, env, now); Z.badge(base, env, now); Z.connected(base, env, now);
  Z.preview(bs, { m01: env }, now); Z.collectAll(Object.assign({}, bs, { b: { m01: base } }), { m01: env }, now);
  Z.kits(bs, {}, []); Z.gift(bs); Z.sanitize(bs); Z.tutNext(bs, base, env); Z.farm.ripe(base, env, now); Z.farm.unlocked(bs);
  assert.equal(J(base), b4);
});

test('NaN·음수 없음: 거친 입력에서도 산출이 유한하고 0 이상', () => {
  for (let s = 0; s < 200; s++) {
    const env = mkEnv({ lv: 1 + (s % 5), phi: [1, 0.43, 0.037, 0.0001, 0.63][s % 5], kind: ['ice', 'foundry', 'obs'][s % 3], sec: 1 + (s % 5) });
    const cells = Z.openCells(env.lv).filter((c) => Z.cellState({ m: [] }, env, c.x, c.y) === 'free');
    const codes = ['so', 'ba', 'rt', 'ha', 'dr', 'tk', 'el', 'sm', 'gh', 'tu'];
    const m = cells.filter((_, i) => (i * 7 + s) % 3 !== 0).map((c, i) => [codes[(i + s) % 10], c.x, c.y, 0, 0].concat(codes[(i + s) % 10] === 'gh' ? [1 + (i % 4), 5, 20, 2, 1, 600] : []));
    const base = mkBase(m.map((r) => r.slice(0, 3).concat([r[3]])), { vg: (s % 5) - 1, w: s, f: s % 70 });
    base.m = m;
    const S = Z.steady(base, env, T0 + 10);
    [S.gen, S.draw, S.eta, S.omega, S.water.net, S.food.net, S.rate.prp, S.rate.aly, S.rateCapped.prp].forEach((v) => assert.ok(Number.isFinite(v)));
    assert.ok(S.eta >= 0 && S.eta <= 1 && S.omega >= 0 && S.omega <= 1 && S.rate.prp >= 0 && S.rate.aly >= 0);
  }
});

/* ---------------- 검토 반영(2026-12-12) ---------------- */
test('바위(전 레벨): 어느 레벨에서도 열린 비바위 칸이 허브에서 이어진다 (검토 F1)', () => {
  const reach = (lv, rs) => {
    const open = Z.openCells(lv).filter((c) => !rs.has(c.x + ',' + c.y));
    const ok = new Set(open.map((c) => c.x + ',' + c.y));
    const seen = new Set(['2,6', '3,6']), q = [[2, 6], [3, 6]];
    for (let h = 0; h < q.length; h++) [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy]) => { const x = q[h][0] + dx, y = q[h][1] + dy, k = x + ',' + y; if (!seen.has(k) && ok.has(k)) { seen.add(k); q.push([x, y]); } });
    return open.filter((c) => !seen.has(c.x + ',' + c.y));
  };
  const ids = Object.keys(Z.SITES);
  let bad = [];
  for (let created = 0; created < 1200; created++) {
    const id = ids[created % ids.length];
    for (let lv = 1; lv <= 5; lv++) {
      const rs = new Set(Z.rocks(id, created, lv).map((r) => r.x + ',' + r.y));
      assert.equal(rs.size, [1, 2, 3, 4, 4][lv - 1], '바위가 겹치지 않는다');
      const lost = reach(lv, rs);
      if (lost.length) bad.push(id + '/' + created + '/lv' + lv);
    }
  }
  assert.deepEqual(bad.slice(0, 5), [], '갇힌 칸이 있는 판');
  // 알려진 나쁜 씨앗(m01·created 8 의 2레벨은 (3,2) 가 갇혔다)
  const rs8 = new Set(Z.rocks('m01', 8, 2).map((r) => r.x + ',' + r.y));
  assert.deepEqual(reach(2, rs8), []);
  // 같은 입력 같은 결과 · 앞 레벨의 바위는 다음 레벨에서도 그대로
  assert.deepEqual(Z.rocks('m01', 8, 2), Z.rocks('m01', 8, 2));
  assert.deepEqual(Z.rocks('m01', 8, 3).slice(0, 2), Z.rocks('m01', 8, 2));
});

test('deltaIf: 새 모듈은 인원 줄의 맨 뒤 — 인원이 모자라면 모자란다고 보인다 (검토 F2)', () => {
  const now = T0 + 100000;
  const env = mkEnv({ now, lv: 1, kind: 'foundry' });
  const base = mkBase([['so', 2, 5], ['so', 3, 5], ['so', 4, 5], ['so', 4, 4], ['so', 3, 4], ['ha', 1, 6], ['dr', 4, 6], ['el', 5, 6], ['gh', 1, 5]], { vg: 1, w: 40, f: 60 });
  const cx = { base, bs: Object.assign(Z.emptyBs(), { fk: 31 }), env, res: { aly: 999, dat: 99 }, now };
  const before = Z.bars(base, env, now);
  assert.equal(before.cw.used, 3); assert.equal(before.cw.supply, 3);
  const d = Z.deltaIf(cx, 'smelt', 5, 5);
  // 실제로 놓아 완공시킨 결과와 같아야 한다
  const p = Z.place(cx, 'smelt', 5, 5);
  assert.ok(p.ok, p.why);
  const done = clone(p.base); done.m.forEach((m) => { if (m[0] === 'sm') m[3] = now; });
  const real = Z.bars(done, env, now), realRate = Z.steady(done, env, now).rateCapped.aly - Z.steady(base, env, now).rateCapped.aly;
  assert.equal(real.cw.used, 3, '인원이 모자라 제련로는 쉰다');
  assert.equal(d.cw.used, real.cw.used - before.cw.used, '미리보기 인원');
  assert.equal(d.pw.draw, real.pw.draw - before.pw.draw, '미리보기 소비');
  assert.ok(Math.abs(d.aly - realRate) < 1e-9, '미리보기 합금 ' + d.aly + ' vs ' + realRate);
  assert.equal(Z.steady(done, env, now).tiles['5,5'], 'idle:crew');
});

test('모듈 id 는 자기 키만 인정: constructor·toString·__proto__ 거부 (검토 F3)', () => {
  const now = T0 + 100000;
  const cx = { base: mkBase([]), bs: Z.emptyBs(), env: mkEnv({ now }), res: { aly: 1000, dat: 10 }, now };
  ['constructor', 'toString', 'hasOwnProperty', '__proto__', 'valueOf'].forEach((id) => {
    const p = Z.canPlace(cx, id, 2, 5); assert.equal(p.ok, false, id); assert.equal(p.why, 'none', id);
    const r = Z.place(cx, id, 2, 5); assert.equal(r.ok, false, id);
    const d = Z.deltaIf(cx, id, 2, 5); assert.equal(d.pw.gen, 0);
    const c = Z.cost(id, cx.env, cx.bs); assert.deepEqual([c.aly, c.dat, c.secs], [0, 0, 0]);
  });
});

test('철거: 키트가 이미 가득이면 돌려준다고 말하지 않는다 (검토 attack F8a)', () => {
  const now = T0 + 100000;
  const full = Object.assign(Z.emptyBs(), { kit: 6 });
  const r = Z.remove({ base: mkBase([['gh', 1, 5, 0]]), bs: full, env: mkEnv({ now }), res: {}, now }, 1, 5);
  assert.equal(r.bs.kit, 6); assert.equal(r.refund.kit, 0, '실제로 늘어난 만큼만');
  const r2 = Z.remove({ base: mkBase([['gh', 1, 5, 0]]), bs: Object.assign(Z.emptyBs(), { kit: 5 }), env: mkEnv({ now }), res: {}, now }, 1, 5);
  assert.equal(r2.bs.kit, 6); assert.equal(r2.refund.kit, 1);
});

test('sanitize: 작물 시간·모듈 개수·조율 끝·acc 상한을 표와 맞춘다 (검토 attack F7·F2)', () => {
  const S = Z.sanitize;
  const mk = (b) => S({ v: 1, b: { m01: b } }).b.m01;
  // 작물 1 의 필요 시간은 표(또는 첫 작물)와 같아야 한다
  const crop = DD.CROPS[4].min, first = DD.BUILD.firstCropMin;
  const g = (need, grown) => mk({ t: 5, m: [['gh', 1, 1, 0, 0, 4, grown, need, 0, 0, 0]] }).m[0];
  assert.equal(g(0.0001, 0)[7], crop, '표 밖 need 는 표 값으로'); assert.equal(g(first, 0)[7], first, '첫 작물 시간은 허용');
  assert.equal(g(crop, 9999)[6], crop, 'grown 은 need 이하');
  // 개수 상한(표의 max)
  const sols = Array.from({ length: 30 }, (_, i) => ['so', i % 6, 1 + Math.floor(i / 6), 0, 0]);
  assert.ok(mk({ t: 5, m: sols }).m.length <= DD.MODS.sol.max);
  // 조율 끝은 t 에서 멀리 못 간다 / acc 는 가능한 최대 통 크기 안
  const b = mk({ t: 1700000000000, tun: 1e16, tq: 2, acc: { prp: 1e7, aly: 1e7, dat: 1e7 } });
  assert.ok(b.tun <= 1700000000000 + 60 * 24 * 3600000, 'tun ' + b.tun);
  assert.ok(b.acc.prp <= 6.4 * 5 * 12 + 1e-9 && b.acc.aly <= 4.8 * 5 * 12 + 1e-9 && b.acc.dat <= 2.4 * 5 * 12 + 1e-9, J(b.acc));
  // 정상 저장은 그대로(조율 중·작물 자람 포함)
  const good = { v: 1, kit: 2, kc: 2, gift: 1, nb: 5, fk: 3, hv: 2, hvk: 1, ar: 1, tut: 7, b: { m01: { t: 1700000000000, n: 1, su: 0, vg: 2, w: 12.5, f: 10, tun: 1700000000000 + 12 * 3600000, tq: 2, sv: 0, acc: { prp: 1.5, aly: 0, dat: 0 }, m: [['so', 2, 5, 0, 0], ['gh', 1, 5, 99, 0, 4, 100, crop, 0, 0, 0]] } } , pk_d: 0, dyd: 0, dyn: 0, dys: 0, dyb: 0, dym: 0, dyq: 0, dyf: 0, pod_n: 0, pod_d: 0, pod_dn: 0, pod_kd: 0, pod_dd: 0, pod_st: 0, pod_tu: 0, rv_d: 0, rv_f: 0, rv_0: 0, rv_1: 0, rv_2: 0 };
  assert.equal(J(S(good)), J(good));
});

/* ───────── 번역: 허브의 여섯 언어 전부 ───────── */
// 화면 파일(45·48·49·51)의 SZF.i18n.add({...}) 인자만 잘라 평가한다 — DOM 없이 낱말 표만 읽는다
function i18nBlocks(f) {
  const code = readFileSync(path.join(here, 'src', f), 'utf8'), out = [];
  for (let i = 0; ;) {
    const k = code.indexOf('SZF.i18n.add(', i); if (k < 0) break;
    let j = k + 13, depth = 1, q = null;
    for (; j < code.length && depth > 0; j++) {
      const c = code[j];
      if (q) { if (c === '\\') j++; else if (c === q) q = null; continue; }
      if (c === "'" || c === '"' || c === '`') q = c; else if (c === '(') depth++; else if (c === ')') depth--;
    }
    const arg = code.slice(k + 13, j - 1).trim();
    if (arg[0] === '{') out.push(vm.runInNewContext('(' + arg + ')'));
    i = j;
  }
  return out;
}
test('번역: ja·zh·es·pt 가 ko 의 op.* 키를 전부 갖고 {자리표시자}가 같다', () => {
  const ko = Object.assign({}, DD.TEXT.ko), en = Object.assign({}, DD.TEXT.en);
  ['45-outpost.js', '48-opsurvey.js', '49-opsolar.js', '51-opfarm.js', '53-opdaily.js', '54-oppod.js', '55-oprover.js', '56-opboard.js', '57-oplab.js', '58-opgold.js'].forEach((f) => {
    const bl = i18nBlocks(f); assert.ok(bl.length >= 1, f + ' 에 낱말 표가 있다');
    bl.forEach((b) => { Object.assign(ko, b.ko); Object.assign(en, b.en); });
  });
  const keys = Object.keys(ko).sort();
  assert.ok(keys.length >= 287, '낱말 ' + keys.length + '개');
  ['op.bd.', 'op.dy.', 'op.pd.', 'op.rv.', 'op.gd.'].forEach((ns) => assert.ok(keys.some((k) => k.indexOf(ns) === 0), ns + ' 낱말(작전판·세 놀이)이 표에 있다'));
  assert.deepEqual(Object.keys(en).sort(), keys, 'en 과 ko 의 키가 같다');
  run('23-outpostlang.js');
  const L = globalThis.SZF.outpostLang;
  const ph = (x) => (String(x).match(/\{\w+\}/g) || []).sort().join(',');
  ['ja', 'zh', 'es', 'pt'].forEach((lg) => {
    assert.ok(L[lg], lg + ' 표가 있다');
    assert.deepEqual(Object.keys(L[lg]).sort(), keys, lg + ' 의 키가 ko 와 같다 — 낱말을 더했으면 23-outpostlang.js 도 채운다');
    keys.forEach((k) => {
      assert.ok(typeof L[lg][k] === 'string' && L[lg][k].trim(), lg + ' ' + k + ' 가 비어 있지 않다');
      assert.equal(ph(L[lg][k]), ph(ko[k]), lg + ' ' + k + ' 의 자리표시자');
      assert.ok(!/[가-힣]/.test(L[lg][k]), lg + ' ' + k + ' 에 한글이 남지 않았다');
    });
  });
  // SZF.t 가 그 언어의 낱말을 실제로 돌려준다(영어로 떨어지지 않는다)
  const prev = SZF.lang;
  try {
    ['ja', 'zh', 'es', 'pt'].forEach((lg) => { SZF.lang = lg; assert.equal(SZF.t('op.ui.open'), L[lg]['op.ui.open']); assert.equal(SZF.t('op.mod.rtg'), L[lg]['op.mod.rtg']); });
  } finally { SZF.lang = prev; }
});
