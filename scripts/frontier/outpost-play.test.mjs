// outpost-play.test.mjs - 놀이 3종 기초(저장 키 20개·SZFO.play·_play 거래 틀·작전판 board) 시험.
// 실행: node --test scripts/frontier/outpost-play.test.mjs        (원천: docs/spacez_frontier/OUTPOST_PLAY.md 2·4.5·6.1·7.1절)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = (n) => path.join(here, 'src', n);
const H = 3600000, DAY = 86400000;
const J = (x) => JSON.stringify(x);
const T0 = Date.UTC(2026, 11, 12, 12, 0, 0);          // UTC 정오

const KEYS = ['pk_d', 'dyd', 'dyn', 'dys', 'dyb', 'dym', 'dyq', 'dyf', 'pod_n', 'pod_d', 'pod_dn', 'pod_kd', 'pod_dd', 'pod_st', 'pod_tu', 'rv_d', 'rv_f', 'rv_0', 'rv_1', 'rv_2'];

const pack = (f) => (f.aly | 0) | ((f.prp | 0) << 5) | ((f.dat | 0) << 10) | ((f.water | 0) << 11) | ((f.food | 0) << 15) | ((f.kit | 0) << 18) | ((f.stars | 0) << 19) | ((f.done | 0) << 21) | ((f.tries | 0) << 22);
const RV_A = pack({ aly: 7, prp: 4, dat: 1, water: 8, food: 2, stars: 2, done: 1, tries: 1 });
const RV_B = pack({ aly: 20, prp: 20, water: 12, food: 4, kit: 1, stars: 3, done: 1, tries: 3 });

/* ───────── 읽어 오기 (outpost-migrate.test.mjs 와 같은 방식) ───────── */
function loadHub(opts = {}) {
  delete globalThis.SZF; delete globalThis.SZFO; delete globalThis.SZF_SCN;
  const run = (name) => vm.runInThisContext(readFileSync(SRC(name), 'utf8'), { filename: SRC(name) });
  run('10-core.js'); run('20-data.js');
  if (opts.outpost !== false) { run('22-outpostdata.js'); run('36-outpostrules.js'); run('37-outpostops.js'); }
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
function withColony(Z) {
  Z.save.commit((s) => { s.col = [{ id: 'm01', b: 'ice', lv: 2 }]; s.claim = clock; });
  assert.equal(Z.outpostOps.ensure('m01').ok, true);
}

// 규칙만 필요한 시험은 가벼운 SZFO 를 한 번 읽는다
loadHub();
const Z0 = globalThis.SZFO;
const S = (o) => Z0.sanitize(o);

/* ───────── ① sanitize ───────── */
test('emptyBs: 새 키 20개가 전부 0 이고 숫자다, v 는 1', () => {
  const e = Z0.emptyBs();
  assert.equal(e.v, 1); assert.equal(Z0.V, 1);
  KEYS.forEach((k) => { assert.equal(e[k], 0, k); });
  assert.equal(KEYS.length, 20);
  KEYS.forEach((k) => assert.ok(k.length <= 16));
  assert.deepEqual(e.b, {}); assert.equal(e.ar, 1);
});

test('sanitize: 쓰레기 값은 전부 기본값 0 (문자열·배열·객체·null·NaN·무한대·음수·소수)', () => {
  const junk = ['x', '5', [], [3], {}, { a: 1 }, null, undefined, NaN, Infinity, -Infinity, -5, 1.5, true, false];
  KEYS.forEach((k) => {
    junk.forEach((v) => {
      const o = S({ v: 1, [k]: v });
      assert.equal(typeof o[k], 'number', k + ' ' + J(v));
      assert.ok(Number.isFinite(o[k]), k + ' ' + J(v));
      if (v === true && (k === 'dyf' || k === 'pod_tu')) assert.equal(o[k], 1);
      else if (k === 'dym' && typeof v === 'number' && Number.isFinite(v)) assert.equal(o[k], v >>> 0);   // (v>>>0) 규칙
      else assert.equal(o[k], 0, k + ' ' + J(v));
    });
  });
});

test('sanitize: 범위 — 거대한 수는 상한으로', () => {
  const big = {}; KEYS.forEach((k) => { big[k] = 1e15; });
  const o = S(Object.assign({ v: 1 }, big));
  assert.equal(o.pk_d, 1e6); assert.equal(o.dyd, 4000000); assert.equal(o.dyn, 100000);
  assert.equal(o.dyq, 3); assert.equal(o.dyf, 0);                              // 1 도 true 도 아니면 0
  assert.equal(o.pod_n, 1e6); assert.equal(o.pod_d, 1e6); assert.equal(o.pod_dn, 3); assert.equal(o.pod_kd, 1e6);
  assert.equal(o.pod_dd, 2); assert.equal(o.pod_st, 9); assert.equal(o.pod_tu, 0);
  assert.equal(o.rv_d, 1e6); assert.equal(o.rv_f, 1e6);
  assert.equal(o.rv_0, 0); assert.equal(o.rv_1, 0); assert.equal(o.rv_2, 0);      // 범위 밖은 clamp 가 아니라 0
  const m = S({ v: 1, pod_dn: 9, pod_dd: 9, pod_st: 99, dyq: 7, pod_n: -1, pk_d: -3 });
  assert.equal(m.pod_dn, 3); assert.equal(m.pod_dd, 2); assert.equal(m.pod_st, 9); assert.equal(m.dyq, 3); assert.equal(m.pod_n, 0); assert.equal(m.pk_d, 0);
  assert.equal(S({ v: 1, dyf: 1 }).dyf, 1); assert.equal(S({ v: 1, dyf: true }).dyf, 1); assert.equal(S({ v: 1, dyf: 2 }).dyf, 0);
  assert.equal(S({ v: 1, pod_tu: 1 }).pod_tu, 1);
});

test('sanitize: dys <= dyn, dyb 는 dys 이상 dyn 이하 (키 순서와 무관)', () => {
  let o = S({ v: 1, dys: 9, dyn: 4, dyb: 2 });
  assert.equal(o.dyn, 4); assert.equal(o.dys, 4); assert.equal(o.dyb, 4);
  o = S({ dyn: 4, dyb: 2, dys: 3, v: 1 });
  assert.equal(o.dys, 3); assert.equal(o.dyb, 3);
  o = S({ v: 1, dyb: 50, dyn: 10, dys: 1 });
  assert.equal(o.dyb, 10);
  o = S({ v: 1, dys: 5 });                                        // dyn 이 없으면 기본 0 → 전부 0
  assert.equal(o.dys, 0); assert.equal(o.dyb, 0);
  o = S({ v: 1, dyn: 20, dys: 3, dyb: 7 });
  assert.deepEqual([o.dyn, o.dys, o.dyb], [20, 3, 7]);          // 올바른 값은 그대로
  // 전체 무작위: 항상 dys <= dyb <= dyn
  let a = 12345; const r = () => { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; return a / 4294967296; };
  for (let i = 0; i < 500; i++) {
    const p = S({ v: 1, dyn: Math.floor(r() * 50), dys: Math.floor(r() * 60), dyb: Math.floor(r() * 70) });
    assert.ok(p.dys <= p.dyb && p.dyb <= p.dyn, J(p));
  }
});

test('sanitize: dym 은 uint32', () => {
  assert.equal(S({ v: 1, dym: 5 }).dym, 5);
  assert.equal(S({ v: 1, dym: 4294967295 }).dym, 4294967295);
  assert.equal(S({ v: 1, dym: 4294967296 }).dym, 0);
  assert.equal(S({ v: 1, dym: -1 }).dym, 4294967295);                // (v>>>0) — 표의 규칙 그대로
  assert.equal(S({ v: 1, dym: 'x' }).dym, 0);
  const o = S({ v: 1, dym: 3000000000 });
  assert.equal(o.dym, 3000000000); assert.ok(o.dym >= 0 && o.dym <= 4294967295);
});

test('sanitize: rv_0..2 는 24비트 정수, 필드가 표 범위를 넘으면 통째로 0', () => {
  const ok = pack({ aly: 20, prp: 20, dat: 1, water: 12, food: 4, kit: 1, stars: 3, done: 1, tries: 3 });
  assert.ok(ok > 0 && ok <= 16777215);
  assert.equal(S({ v: 1, rv_0: ok }).rv_0, ok);
  assert.equal(S({ v: 1, rv_1: 0 }).rv_1, 0);
  assert.equal(S({ v: 1, rv_2: 16777215 }).rv_2, 0, '모든 비트 1 = aly 31 이라 필드 범위 밖');
  assert.equal(S({ v: 1, rv_0: 16777216 }).rv_0, 0);
  assert.equal(S({ v: 1, rv_0: 1.5 }).rv_0, 0);
  assert.equal(S({ v: 1, rv_0: -1 }).rv_0, 0);
  assert.equal(S({ v: 1, rv_0: pack({ aly: 21 }) }).rv_0, 0);
  assert.equal(S({ v: 1, rv_0: pack({ prp: 21 }) }).rv_0, 0);
  assert.equal(S({ v: 1, rv_0: pack({ water: 13 }) }).rv_0, 0);
  assert.equal(S({ v: 1, rv_0: pack({ food: 5 }) }).rv_0, 0);
  assert.equal(S({ v: 1, rv_0: pack({ aly: 5, tries: 2, done: 1 }) }).rv_0, pack({ aly: 5, tries: 2, done: 1 }));
});

test('sanitize: 모르는 키는 보존(숫자·불린·64자 이하 문자열), 객체·배열·긴 이름·위험한 이름은 버림', () => {
  const o = S(JSON.parse('{"v":1,"zz_n":7,"zz_b":true,"zz_s":"hi","zz_long":"' + 'x'.repeat(65) + '","zz_o":{"a":1},"zz_a":[1],"averyveryverylongkeyname":3,"__proto__":{"x":1},"constructor":5,"prototype":6}'));
  assert.equal(o.zz_n, 7); assert.equal(o.zz_b, true); assert.equal(o.zz_s, 'hi');
  assert.ok(!('zz_long' in o)); assert.ok(!('zz_o' in o)); assert.ok(!('zz_a' in o)); assert.ok(!('averyveryverylongkeyname' in o));
  assert.equal(Object.getPrototypeOf(o), Object.prototype); assert.equal(o.x, undefined);
  assert.ok(!Object.prototype.hasOwnProperty.call(o, 'constructor')); assert.ok(!Object.prototype.hasOwnProperty.call(o, 'prototype'));
  // 새 키 20개는 모르는 키가 아니다 — 같은 입력에 섞여도 범위 검사를 받는다
  assert.equal(S({ v: 1, zz_n: 7, pod_dn: 99 }).pod_dn, 3);
});

test('sanitize: 입력이 객체가 아니면 emptyBs, 입력은 바뀌지 않고, 두 번 해도 같다(멱등)', () => {
  [null, undefined, 5, 'x', [], true].forEach((v) => assert.equal(J(S(v)), J(Z0.emptyBs())));
  const inp = { v: 1, dyn: 3, dys: 9, pod_dn: 7, rv_0: 99999999 };
  const before = J(inp);
  const a = S(inp);
  assert.equal(J(inp), before);
  assert.equal(J(S(a)), J(a));
  assert.equal(J(S({ v: 1 })), J(Z0.emptyBs()));
});

test('sanitize: bs.v > 1 (더 새 판)은 한 바이트도 안 바뀌고 같은 객체다', () => {
  const fut = { v: 2, dyn: 3, dys: 9, pod_dn: 7, rv_0: 99999999, zz: { a: 1 }, b: {} };
  const out = S(fut);
  assert.equal(out, fut); assert.equal(J(out), J({ v: 2, dyn: 3, dys: 9, pod_dn: 7, rv_0: 99999999, zz: { a: 1 }, b: {} }));
});

test('옛 safeExtra 규칙(숫자·불린·64자 이하 문자열만 통과)을 지나도 20개 키 값은 그대로', () => {
  // 개척지 코드가 없는 옛 페이지의 sanitize 를 흉내 낸다: 키 이름 16자 이하, 값은 위 규칙만 통과
  const oldPage = (bs) => {
    const out = {};
    Object.keys(bs).forEach((k) => {
      if (k.length > 16 || k === '__proto__' || k === 'constructor' || k === 'prototype') return;
      const v = bs[k];
      if (typeof v === 'number') { if (Number.isFinite(v)) out[k] = v; }
      else if (typeof v === 'boolean') out[k] = v;
      else if (typeof v === 'string') { if (v.length <= 64) out[k] = v; }
    });
    return out;
  };
  const full = { v: 1, pk_d: 20800, dyd: 20800, dyn: 40, dys: 7, dyb: 12, dym: 4026531839, dyq: 3, dyf: 1, pod_n: 77, pod_d: 20800, pod_dn: 2, pod_kd: 20799, pod_dd: 1, pod_st: 3, pod_tu: 1, rv_d: 20800, rv_f: 20700, rv_0: RV_A, rv_1: RV_B, rv_2: 0 };
  const s1 = S(full);
  KEYS.forEach((k) => assert.equal(s1[k], full[k], k));
  const viaOld = oldPage(s1);
  KEYS.forEach((k) => assert.equal(viaOld[k], s1[k], k));
  const back = S(viaOld);
  KEYS.forEach((k) => assert.equal(back[k], full[k], k));
  assert.ok(KEYS.every((k) => typeof s1[k] === 'number'), '구조 시험: 모두 number');
});

/* ───────── ② SZFO.play ───────── */
test('play.dayOf: UTC 경계(23:59:59.999 / 00:00:00.000)·음수·NaN·문자열', () => {
  const P = Z0.play;
  assert.equal(P.dayOf(0), 0);
  assert.equal(P.dayOf(DAY - 1), 0); assert.equal(P.dayOf(DAY), 1);
  const d = Date.UTC(2026, 11, 12);
  assert.equal(P.dayOf(d), d / DAY);
  assert.equal(P.dayOf(d - 1), d / DAY - 1);
  assert.equal(P.dayOf(d + DAY - 1), d / DAY); assert.equal(P.dayOf(d + DAY), d / DAY + 1);
  [-1, -1e12, NaN, Infinity, -Infinity, undefined, null, 'x', {}, '86400000'].forEach((v) => assert.equal(P.dayOf(v), -1, String(v)));
  /* 저장이 지키는 상한(1e6일)을 넘는 시계는 날짜 없음 — 넘는 날을 저장하면 다시 읽을 때 깎여 그날 보상을 또 받는다 */
  assert.equal(P.dayOf(1000000 * DAY + 5), 1000000); assert.equal(P.dayOf(1000001 * DAY), -1); assert.equal(P.dayOf(8.64e15), -1);
});

test('play.clampDay: 앞서간 저장은 최대 하루만', () => {
  const P = Z0.play;
  assert.equal(P.clampDay(100, 100), 100); assert.equal(P.clampDay(101, 100), 101); assert.equal(P.clampDay(102, 100), 101);
  assert.equal(P.clampDay(99999, 100), 101); assert.equal(P.clampDay(50, 100), 50); assert.equal(P.clampDay(0, 100), 0);
});

test('play.untilMs / hoursLeft: 다음 UTC 자정까지, 0 < r <= 86400000, 시간은 1..24', () => {
  const P = Z0.play;
  assert.equal(P.untilMs(0), DAY);                          // 자정 정각은 하루가 남은 것
  assert.equal(P.untilMs(DAY - 1), 1);
  assert.equal(P.untilMs(DAY), DAY);
  assert.equal(P.untilMs(T0), 12 * H);
  assert.equal(P.hoursLeft(T0), 12);
  assert.equal(P.hoursLeft(T0 + 1), 12);                    // 11h59m59.999s → 올림 12
  assert.equal(P.hoursLeft(T0 - 1), 13);
  assert.equal(P.hoursLeft(DAY - 1), 1); assert.equal(P.hoursLeft(DAY), 24);
  for (let i = 0; i < 2000; i++) {
    const now = T0 + i * 977123;
    const u = P.untilMs(now), h = P.hoursLeft(now);
    assert.ok(u > 0 && u <= DAY, String(now)); assert.ok(h >= 1 && h <= 24 && Number.isInteger(h));
    assert.equal(P.dayOf(now + u), P.dayOf(now) + 1, '경계가 정확히 다음 날');
    assert.equal(P.dayOf(now + u - 1), P.dayOf(now));
  }
  [NaN, -5, undefined].forEach((v) => { assert.equal(P.untilMs(v), DAY); assert.equal(P.hoursLeft(v), 24); });
});

test('play.kitFree / kitTake: 하루 1개·재고 6·새 객체', () => {
  const P = Z0.play;
  assert.equal(P.kitFree({ kit: 0, pk_d: 0 }, 100), true);
  assert.equal(P.kitFree({ kit: 5, pk_d: 99 }, 100), true);
  assert.equal(P.kitFree({ kit: 6, pk_d: 0 }, 100), false, '재고 6');
  assert.equal(P.kitFree({ kit: 0, pk_d: 100 }, 100), false, '오늘 이미');
  assert.equal(P.kitFree({}, 100), true, '없는 키는 0');
  const bs = Object.freeze({ kit: 2, pk_d: 5, x: 1 });
  const t = P.kitTake(bs, 100);
  assert.notEqual(t, bs); assert.equal(t.kit, 3); assert.equal(t.pk_d, 100); assert.equal(t.x, 1); assert.equal(bs.kit, 2);
  assert.equal(P.kitFree(t, 100), false); assert.equal(P.kitFree(t, 101), true);
  assert.equal(P.kitTake({ kit: 6, pk_d: 0 }, 7).kit, 6, '6 을 넘지 않는다');
  assert.equal(P.kitTake({}, 7).kit, 1);
});

test('play.mul / fnv: 기존 mulberry·fnv1a32 와 같다, Math.random·Date 는 쓰지 않는다', () => {
  const P = Z0.play;
  assert.equal(P.fnv('m01|sv|3'), Z0.fnv1a32('m01|sv|3'));
  assert.equal(P.fnv('가나'), Z0.fnv1a32('가나'));
  const r1 = P.mul(123), r2 = P.mul(123), r3 = P.mul(124);
  const a = [r1(), r1(), r1()], b = [r2(), r2(), r2()], c = [r3(), r3(), r3()];
  assert.deepEqual(a, b); assert.notDeepEqual(a, c);
  a.forEach((x) => assert.ok(x >= 0 && x < 1));
  assert.equal(P.mul(0x100000001)(), P.mul(1)(), '>>>0');
  const src = readFileSync(SRC('36-outpostrules.js'), 'utf8') + readFileSync(SRC('37-outpostops.js'), 'utf8');
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.ok(!/Math\.random/.test(code), '36·37 에 Math.random 없음');
  assert.ok(!/Date\./.test(code) && !/new Date/.test(code), '36·37 에 Date 없음');
});

/* ───────── ③ put() 확장 · _play ───────── */
test('_play: 노출 모양 — tx, put, done, emitDone / board', () => {
  const { Z } = boot();
  const P = Z.outpostOps._play;
  assert.equal(typeof P.tx, 'function'); assert.equal(typeof P.put, 'function'); assert.equal(typeof P.done, 'function'); assert.equal(typeof P.emitDone, 'function');
  assert.equal(typeof Z.outpostOps.board, 'function');
  const got = []; Z.on('outpost', (e) => got.push(e));
  P.done('m01', 'pod'); P.emitDone(null, 'daily');
  assert.deepEqual(got, [{ id: 'm01', kind: 'pod' }, { id: null, kind: 'daily' }]);
});

test('put: prp·aly·dat 는 res 에, kit 는 bs.kit 에 (상한 6), base 가 null 이면 b 불변 — 한 번의 commit', () => {
  const { Z } = boot(); withColony(Z);
  const O = Z.outpostOps, s0 = Z.save.get();
  const b0 = J(s0.bs.b), kit0 = s0.bs.kit | 0, res0 = Object.assign({}, s0.res), rev0 = s0.rev, tut0 = s0.bs.tut;
  let r = O._play.tx('m01', true, (c) => { O._play.put(c, null, c.bs, { aly: 10, dat: 2, prp: 7, kit: 1 }); return { ok: true }; });
  assert.equal(r.ok, true);
  let s = Z.save.get();
  assert.equal(s.rev, rev0 + 1, 'commit 한 번');
  assert.equal(s.res.aly, res0.aly + 10); assert.equal(s.res.dat, res0.dat + 2); assert.equal(s.res.prp, res0.prp + 7);
  assert.equal(s.bs.kit, Math.min(6, kit0 + 1));
  assert.equal(J(s.bs.b), b0, 'base null → 개척지 b 불변');
  assert.equal(s.bs.tut, tut0);
  // 상한 6
  r = O._play.tx(null, false, (c) => { O._play.put(c, null, c.bs, { kit: 5 }); return { ok: true }; });
  assert.equal(Z.save.get().bs.kit, 6);
  r = O._play.tx(null, false, (c) => { O._play.put(c, null, c.bs, { kit: 1 }); return { ok: true }; });
  assert.equal(Z.save.get().bs.kit, 6);
  // 키트 없이는 kit 불변, 0 은 아무것도 안 함
  const rv = Z.save.get().rev;
  O._play.tx(null, false, (c) => { O._play.put(c, null, c.bs, { aly: 0, dat: 0, prp: 0, kit: 0 }); return { ok: true }; });
  assert.equal(Z.save.get().bs.kit, 6); assert.equal(Z.save.get().rev, rv + 1);
});

test('put: 다섯 번째 인자(bits)와 base 지정은 기존대로 — 놀이 쪽이 base 를 주면 그 땅의 b 가 바뀐다', () => {
  const { Z } = boot(); withColony(Z);
  const O = Z.outpostOps;
  const r = O._play.tx('m01', true, (c) => {
    const base = Object.assign({}, c.base, { su: (c.base.su | 0) + 3 });
    O._play.put(c, base, c.bs, { aly: 1 }, 0);
    return { ok: true };
  });
  assert.equal(r.ok, true);
  assert.equal(Z.save.get().bs.b.m01.su, 3);
});

test('tx: 없는 땅은 none 으로 실패하고 저장은 바이트 그대로', () => {
  const { Z, st } = boot(); withColony(Z);
  const O = Z.outpostOps;
  const raw0 = st.get('szf_save');
  assert.equal(O._play.tx('nope', true, () => ({ ok: true })).ok, false);
  assert.equal(O._play.tx('m02', true, () => ({ ok: true })).why, 'none');
  assert.equal(st.get('szf_save'), raw0);
});

test('tx: 던진 오류는 되돌린다(자원이 반쯤 늘어난 채 남지 않는다)', () => {
  const { Z } = boot(); withColony(Z);
  const O = Z.outpostOps;
  const aly0 = Z.save.get().res.aly;
  assert.throws(() => O._play.tx(null, false, (c) => { O._play.put(c, null, c.bs, { aly: 999 }); throw new Error('boom'); }), /boom/);
  assert.equal(Z.save.get().res.aly, aly0);
});

test('기존 put 호출(d 에 aly·dat 만)은 prp·kit 를 건드리지 않는다 — 짓기·지층은 그대로', () => {
  const { Z } = boot(); withColony(Z);
  const O = Z.outpostOps;
  Z.save.commit((s) => { s.res.aly += 3000; s.res.dat += 50; s.res.prp = 123; });
  const kit0 = Z.save.get().bs.kit;
  const r = O.place('m01', 'sol', 2, 5);
  assert.equal(r.ok, true);
  assert.equal(Z.save.get().res.prp, 123);
  assert.equal(Z.save.get().bs.kit, kit0);
});

/* ───────── ④ v>1 · 전쟁 페이지 ───────── */
test('v>1 저장: _play.tx 는 none 으로 실패하고 저장은 바이트 그대로', () => {
  const { Z, st } = boot(); withColony(Z);
  Z.save.commit((s) => { s.bs = { v: 2, pod_dn: 9, dyn: 1, q: { a: 1 }, b: {} }; });
  const raw = st.get('szf_save'), bs0 = J(Z.save.get().bs);
  const r = Z.outpostOps._play.tx(null, false, (c) => { Z.outpostOps._play.put(c, null, c.bs, { aly: 5 }); return { ok: true }; });
  assert.deepEqual(r, { ok: false, why: 'none' });
  assert.equal(st.get('szf_save'), raw);
  assert.equal(J(Z.save.get().bs), bs0);
  const bs = Z.save.get().bs;
  assert.equal(bs.v, 2); assert.equal(bs.pod_dn, 9); assert.equal(bs.dyn, 1); assert.equal(J(bs.q), '{"a":1}');   // 값은 그대로(코어 fill 이 빠진 옛 키를 채울 뿐)
});

test('전쟁 페이지(22·36·37 없음): 20개 키가 있는 저장이 커밋을 지나도 bs 가 바이트 그대로', () => {
  const st = mkStore();
  const { Z } = boot({}, st); clock = T0; Z.save.reset();
  withColony(Z);
  const keys = { pk_d: 20800, dyd: 20800, dyn: 40, dys: 7, dyb: 12, dym: 4026531839, dyq: 3, dyf: 1, pod_n: 77, pod_d: 20800, pod_dn: 2, pod_kd: 20799, pod_dd: 1, pod_st: 3, pod_tu: 1, rv_d: 20800, rv_f: 20700, rv_0: RV_A, rv_1: RV_B, rv_2: 0 };
  Z.save.commit((s) => { s.bs = Object.assign({}, s.bs, keys); });
  KEYS.forEach((k) => assert.equal(Z.save.get().bs[k], keys[k], k + ' (허브)'));
  const bsRaw = J(Z.save.get().bs);
  assert.equal(J(JSON.parse(st.get('szf_save')).bs), bsRaw);

  const { Z: W } = boot({ outpost: false }, st);
  assert.equal(W.SZFO, undefined); assert.equal(W.outpostOps, undefined);
  assert.equal(J(W.save.get().bs), bsRaw);
  W.save.commit((s) => { s.war.seen = 3; });
  W.save.commit((s) => { s.stats.flights += 1; s.res.dat += 2; });
  assert.equal(J(JSON.parse(st.get('szf_save')).bs), bsRaw);
  assert.equal(J(W.save.get().bs), bsRaw);
  W.save.importCode(W.save.exportCode());
  assert.equal(J(W.save.get().bs), bsRaw);
  KEYS.forEach((k) => assert.equal(W.save.get().bs[k], keys[k], k + ' (전쟁)'));
  // 다시 허브로: 그대로 읽는다
  const { Z: H2 } = boot({}, st);
  KEYS.forEach((k) => assert.equal(H2.save.get().bs[k], keys[k], k + ' (허브 복귀)'));
});

test('옛 저장(키 10개짜리 bs)을 허브가 읽으면 20개가 기본값으로 채워진다, 개척지 b 는 그대로', () => {
  const st = mkStore();
  const { Z } = boot({}, st); withColony(Z);
  const raw = JSON.parse(st.get('szf_save'));
  KEYS.forEach((k) => { delete raw.bs[k]; });
  st.set('szf_save', JSON.stringify(raw));
  const b0 = J(raw.bs.b);
  const { Z: H2 } = boot({}, st);
  const bs = H2.save.get().bs;
  KEYS.forEach((k) => assert.equal(bs[k], 0, k));
  assert.equal(J(bs.b), b0); assert.equal(bs.v, 1);
});

/* ───────── ⑤ board ───────── */
test('board: 놀이 ops 가 하나도 없으면 전부 없음 — count 0, 카드 null, hours', () => {
  const { Z } = boot(); withColony(Z);
  const b = Z.outpostOps.board(T0);
  assert.deepEqual(b.fresh, { daily: false, pod: false, rover: false });
  assert.equal(b.count, 0); assert.deepEqual(b.cards, { daily: null, pod: null, rover: null });
  assert.equal(b.hours, 12);
});

// 스텁: 각 놀이가 저장 키로 '오늘 만졌나'를 판정하는 것을 흉내 낸다(1.5절 표)
function stubPlays(Z) {
  const P = globalThis.SZFO.play;
  const O = Z.outpostOps;
  const bsOf = () => Z.save.get().bs;
  const calls = { daily: 0, pod: 0, rover: 0, ids: [] };
  const mk = (play, fresh, extra) => (id, now) => {
    calls[play]++; calls.ids.push(id);
    return Object.assign({ play, state: 'ready', fresh: fresh(P.dayOf(now), bsOf()), isNew: false, n: null, m: null, stars: null, hint: ['aly'] }, extra || {});
  };
  O.daily = { card: mk('daily', (d, bs) => !(bs.dyf | 0) || !(bs.dyd === d && (bs.dym & 1))) };
  O.pod = { card: mk('pod', (d, bs) => !(bs.pod_d === d && (bs.pod_dn | 0) > 0), { n: 3, m: 3 }) };
  O.rover = { card: mk('rover', (d, bs) => !(bs.rv_d === d && (bs.rv_0 | 0) > 0)) };
  return calls;
}
const touch = (Z, k, v) => Z.save.commit((s) => { s.bs = Object.assign({}, s.bs, v); });

test('board: 안 만진 놀이 수(0~3) — 만진 놀이는 빠지고, 날이 바뀌면 되돌아온다', () => {
  const { Z } = boot(); withColony(Z);
  const O = Z.outpostOps; stubPlays(Z);
  const day = globalThis.SZFO.play.dayOf(clock);
  let b = O.board(clock);
  assert.equal(b.count, 3); assert.deepEqual(b.fresh, { daily: true, pod: true, rover: true });
  assert.equal(b.cards.pod.play, 'pod'); assert.equal(b.cards.daily.play, 'daily'); assert.equal(b.cards.rover.play, 'rover');
  // 지층 만짐: 저장이 바뀌면(rev) 캐시를 안 쓴다
  touch(Z, 0, { dyf: 1, dyd: day, dym: 1 });
  assert.equal(O.board(clock).count, 2); assert.equal(O.board(clock).fresh.daily, false);
  touch(Z, 0, { pod_d: day, pod_dn: 1 });
  assert.equal(O.board(clock).count, 1);
  touch(Z, 0, { rv_d: day, rv_0: 5 });
  b = O.board(clock);
  assert.equal(b.count, 0); assert.deepEqual(b.fresh, { daily: false, pod: false, rover: false });
  // 다음 UTC 날: 다시 3 (캐시 5초 넘어서)
  clock = (day + 1) * DAY + 1000;
  b = O.board(clock);
  assert.equal(b.count, 3); assert.equal(b.hours, 24);
  clock = T0;
});

test('board: 부분 배포 — card 가 없거나 던지거나 null 이면 그 놀이는 없음(세지 않는다)', () => {
  const { Z } = boot(); withColony(Z);
  const O = Z.outpostOps;
  O.daily = { card: () => ({ play: 'daily', state: 'ready', fresh: true, isNew: true, n: null, m: null, stars: null, hint: [] }) };
  O.pod = { card: () => { throw new Error('boom'); } };
  O.rover = { /* card 없음 */ };
  let b = O.board(clock);
  assert.equal(b.count, 1); assert.deepEqual(b.fresh, { daily: true, pod: false, rover: false });
  assert.equal(b.cards.pod, null); assert.equal(b.cards.rover, null); assert.equal(b.cards.daily.isNew, true);
  O.rover = { card: () => null };
  clock += 6000; b = O.board(clock);
  assert.equal(b.cards.rover, null); assert.equal(b.count, 1);
  clock = T0;
});

test('board: 5초 캐시 — 같은 저장·5초 안은 card 를 다시 부르지 않고, 5초 뒤나 저장이 바뀌면 다시 부른다. 읽기 전용', () => {
  const { Z, st } = boot(); withColony(Z);
  const O = Z.outpostOps; const calls = stubPlays(Z);
  const raw = st.get('szf_save'), rev = Z.save.get().rev;
  const a = O.board(clock);
  assert.equal(calls.pod, 1);
  assert.equal(O.board(clock + 4999), a); assert.equal(calls.pod, 1, '5초 안: 캐시');
  O.board(clock + 5001); assert.equal(calls.pod, 2, '5초 뒤');
  O.board(clock + 5001); assert.equal(calls.pod, 2);
  touch(Z, 0, { pod_tu: 1 }); O.board(clock + 5001); assert.equal(calls.pod, 3, '저장이 바뀜');
  O.board(clock); assert.equal(calls.pod, 4, '시계가 거꾸로: 캐시 안 씀');
  // 읽기 전용: board 만 불렀을 때 저장 불변
  const rawNow = st.get('szf_save'), revNow = Z.save.get().rev;
  for (let i = 0; i < 5; i++) O.board(clock + i * 7000);
  assert.equal(st.get('szf_save'), rawNow); assert.equal(Z.save.get().rev, revNow);
  void raw; void rev;
});

test('board: now 를 안 주면 SZF.now(), 카드에는 첫 열린 개척지 id 를 넘긴다', () => {
  const { Z } = boot(); withColony(Z);
  const O = Z.outpostOps; const calls = stubPlays(Z);
  O.board();
  assert.ok(calls.ids.includes('m01'), JSON.stringify(calls.ids));
  assert.equal(O.board().hours, 12);
});

test('board: 개척지가 없으면 id 는 null 이어도 던지지 않는다', () => {
  const { Z } = boot();
  const O = Z.outpostOps; stubPlays(Z);
  const b = O.board(clock);
  assert.equal(b.count, 3);
});

test('board 시험이 끝나도 board 는 기존 badge/anyReady/live 에 놀이를 섞지 않는다 (1.7절)', () => {
  const { Z } = boot(); withColony(Z);
  const O = Z.outpostOps; stubPlays(Z);
  const before = J([O.badge('m01'), O.anyReady(), O.live()]);
  O.board(clock);
  assert.equal(J([O.badge('m01'), O.anyReady(), O.live()]), before);
});

test('_play.put: 물·식량이 없는 놀이 거래도 앞으로 간 base 를 쓴다 — 첫 전기분해기 선물(fk 8 + acc.prp)이 사라지지 않는다', () => {
  const { Z } = boot(); withColony(Z);
  const O = Z.outpostOps, ZO = globalThis.SZFO;
  // 분해기가 자리를 비운 동안 끝난 저장: 6시간 전 base, 3시간 전에 분해기 완공, fk=0
  const b = ZO.newBase('m01', clock - 6 * H);
  b.m = [['so', 2, 5, 0, 0], ['so', 3, 5, 0, 0], ['so', 4, 5, 0, 0], ['ha', 1, 6, 0, 0], ['dr', 4, 6, 0, 0], ['el', 5, 6, clock - 3 * H, 0]];
  b.vg = 3; b.w = 40; b.f = 60;
  Z.save.commit((s) => { s.bs.b.m01 = b; s.bs.fk = 0; });
  const s0 = Z.save.get();
  const env = Z.econ.outpostEnv(clock).m01;
  const plain = ZO.advance({ base: s0.bs.b.m01, bs: s0.bs, env, now: clock });
  assert.equal(plain.bs.fk & 8, 8, '전제: 그냥 advance 는 선물을 준다');
  assert.ok(plain.base.acc.prp > s0.bs.b.m01.acc.prp, '전제: acc.prp 가 늘어난다');
  // 놀이 거래(물·식량 없음 = base null)
  const r = O._play.tx('m01', true, (c) => { O._play.put(c, null, c.bs, { aly: 1 }, 0); return { ok: true }; });
  assert.equal(r.ok, true);
  const s = Z.save.get();
  assert.equal(s.bs.fk & 8, 8);
  assert.ok(Math.abs(s.bs.b.m01.acc.prp - plain.base.acc.prp) < 1e-9, 'acc.prp ' + s.bs.b.m01.acc.prp + ' vs ' + plain.base.acc.prp);
  assert.equal(s.bs.b.m01.t, plain.base.t);
  assert.equal(s.bs.fk, plain.bs.fk);
});
