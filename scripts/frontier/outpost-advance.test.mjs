// outpost-advance.test.mjs - SZFO.advance · 창 · 상한 · 작물 · 수령 시험.  실행: node --test scripts/frontier/outpost-advance.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadOutpost, fuzzOne } from './outpost-sim.mjs';

const Z = loadOutpost();
const DD = globalThis.SZF.outpostData;
const H = 3600000, CL = 1e6;
const clone = (x) => JSON.parse(JSON.stringify(x));
const J = (x) => JSON.stringify(x);
function mkEnv(o) { return Object.assign({ id: 'm01', lv: 1, kind: 'ice', sec: 1, pal: 'moon', phi: 1, remote: true, created: 1000, claim: CL, capH: 8, now: CL }, o); }
function mkBase(list, o) {
  const b = Z.newBase('m01', CL);
  b.m = list.map((r) => (r[0] === 'gh' ? [r[0], r[1], r[2], r[3] || 0, 0].concat(r.length > 4 ? r.slice(4) : [0, 0, 0, 0, 0, 0]) : [r[0], r[1], r[2], r[3] || 0, 0]));
  return Object.assign(b, o || {});
}
const BSQ = () => Object.assign(Z.emptyBs(), { fk: 31 });      // 선물·첫 규칙 영향 없음
const adv = (base, env, now, bs) => Z.advance({ base, bs: bs || BSQ(), env, res: {}, now });
// 분해기 하나 + 시추기 + 패널 3 + 거주: 전력 9 = 쓰는 9, 물 g0 1.5 (분해기 3) -> 적자. 시험마다 따로 만든다
const POWER = [['so', 2, 5], ['so', 3, 5], ['so', 4, 5]];

function near(a, b, tol = 1e-6, msg = '') { assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b)), msg + ' ' + a + ' vs ' + b); }
function same(A, B, msg) {
  ['prp', 'aly', 'dat'].forEach((k) => near(A.base.acc[k], B.base.acc[k], 1e-6, msg + ' acc.' + k));
  near(A.base.w, B.base.w, 1e-6, msg + ' w'); near(A.base.f, B.base.f, 1e-6, msg + ' f');
  assert.equal(A.base.t, B.base.t, msg + ' t');
  assert.equal(A.bs.fk, B.bs.fk, msg + ' fk');
  near(A.base.kq || 0, B.base.kq || 0, 1e-9, msg + ' kq');      // 공방 선반(세 번째 조각) — 쪼개 굴려도 같다
  A.base.m.forEach((m, i) => { if (m[0] === 'gh') [6, 9].forEach((k) => near(m[k], B.base.m[i][k], 1e-6, msg + ' tray')); });
}

test('분할 불변: advance(a->c) = advance(a->b) 뒤 advance(b->c) (무작위 800건, 세 조각도)', () => {
  for (let s = 1; s <= 800; s++) {
    const { env, base, bs } = fuzzOne(s);
    const a = base.t, c = a + (0.5 + (s % 17)) * H * 0.9, b = a + (c - a) * (((s * 7) % 11) / 11 + 0.04), b2 = b + (c - b) * 0.37;
    const one = Z.advance({ base, bs, env, res: {}, now: c });
    const x1 = Z.advance({ base, bs, env, res: {}, now: b });
    const x2 = Z.advance({ base: x1.base, bs: x1.bs, env, res: {}, now: c });
    same(one, x2, 'seed ' + s + ' 2조각');
    const y2 = Z.advance({ base: x1.base, bs: x1.bs, env, res: {}, now: b2 });
    const y3 = Z.advance({ base: y2.base, bs: y2.bs, env, res: {}, now: c });
    same(one, y3, 'seed ' + s + ' 3조각');
  }
});

test('불변식: 산출은 줄지 않고 NaN·음수 없고, 재고는 0..창고 안', () => {
  for (let s = 1; s <= 300; s++) {
    const { env, base, bs } = fuzzOne(s * 31);
    let cur = base, curBs = bs, prev = cur.acc;
    for (let k = 1; k <= 6; k++) {
      const r = Z.advance({ base: cur, bs: curBs, env, res: {}, now: base.t + k * 1.7 * H });
      ['prp', 'aly', 'dat'].forEach((q) => { assert.ok(Number.isFinite(r.base.acc[q]) && r.base.acc[q] >= prev[q] - 1e-12, '줄지 않음 ' + q); assert.ok(r.add[q] >= 0); });
      const S = Z.steady(r.base, env, r.base.t);
      assert.ok(r.base.w >= 0 && r.base.w <= S.water.cap + 1e-9, 'w ' + r.base.w); assert.ok(r.base.f >= 0 && r.base.f <= S.food.cap + 1e-9);
      r.base.m.forEach((m) => { if (m[0] === 'gh') { assert.ok(m[6] <= m[7] + 1e-9 && m[9] <= m[10] + 1e-9 && m[6] >= 0); } });
      assert.ok(!('kq' in r.base) || (Number.isFinite(r.base.kq) && r.base.kq >= 0 && r.base.kq <= DD.OUT.fabShelf + 1e-9), '선반 0..2');
      assert.ok(('kq' in r.base) === ('kq' in cur) || r.base.m.some((m) => m[0] === 'fb'), 'kq 키는 공방이 일할 때만 새로 생긴다');
      cur = r.base; curBs = r.bs; prev = cur.acc;
    }
  }
});

test('창: 8시간을 넘긴 부재는 창만큼만 쌓이고, 창 밖 시간은 되살아나지 않는다', () => {
  const env = mkEnv({});
  const base = mkBase(POWER.concat([['ha', 1, 6], ['dr', 4, 6], ['el', 5, 6]]), { vg: 3, w: 40, f: 60 });
  const S = Z.steady(base, env, CL);
  assert.ok(S.rateCapped.prp > 0 && S.eta === 1);
  const r8 = adv(base, env, CL + 8 * H), r20 = adv(base, env, CL + 20 * H);
  near(r8.base.acc.prp, S.rateCapped.prp * 8, 1e-9); near(r20.base.acc.prp, r8.base.acc.prp, 1e-12);
  assert.equal(r20.full, true); assert.equal(r8.full, true); assert.equal(adv(base, env, CL + 7 * H).full, false);
  assert.equal(r20.base.t, CL + 20 * H);
  // 창이 닫힌 뒤 한 번 더 굴려도 늘지 않는다
  const again = adv(r20.base, env, CL + 40 * H); near(again.base.acc.prp, r20.base.acc.prp, 1e-12);
  // 같은 claim 으로 쪼개도 같다
  const x = adv(adv(base, env, CL + 3 * H).base, env, CL + 20 * H); near(x.base.acc.prp, r20.base.acc.prp, 1e-9);
  // 창 길이(capH)가 12 면 12시간
  const e12 = mkEnv({ capH: 12 }); near(adv(base, e12, CL + 30 * H).base.acc.prp, S.rateCapped.prp * 12, 1e-9);
  // 수령(claim 이 now 로) 뒤에는 다시 쌓인다
  const e2 = mkEnv({ claim: CL + 20 * H }); const nb = clone(r20.base); nb.acc = { prp: 0, aly: 0, dat: 0 };
  near(adv(nb, e2, CL + 25 * H).base.acc.prp, S.rateCapped.prp * 5, 1e-9);
});

test('시계 역행: now < claim 이거나 t > now 이면 아무것도 안 쌓인다', () => {
  const env = mkEnv({});
  const base = mkBase(POWER.concat([['ha', 1, 6], ['dr', 4, 6], ['el', 5, 6]]), { vg: 3, w: 40, f: 60, t: CL + 5 * H });
  const r = adv(base, env, CL + 2 * H);
  assert.deepEqual(r.add, { prp: 0, aly: 0, dat: 0 }); assert.equal(r.base.acc.prp, 0); assert.equal(r.base.t, CL + 5 * H);
  const r2 = adv(mkBase([], { t: CL }), env, CL - 5000);
  assert.deepEqual(r2.add, { prp: 0, aly: 0, dat: 0 }); assert.equal(r2.base.t, CL);
  assert.equal(J(r.base.m), J(base.m));
});

test('시간당 상한: acc 는 capH x 상한을 넘지 못한다 (모든 레벨)', () => {
  for (let lv = 1; lv <= 5; lv++) {
    const env = mkEnv({ lv, kind: 'foundry' });
    const cells = [['so', 2, 5], ['so', 3, 5], ['so', 4, 5], ['so', 1, 5], ['so', 4, 6], ['so', 5, 5], ['so', 1, 4], ['so', 4, 4], ['so', 2, 4], ['ba', 3, 4],
      ['ha', 1, 6], ['ha', 5, 6], ['ha', 0, 5], ['sm', 0, 6], ['sm', 5, 4], ['sm', 3, 3], ['sm', 2, 3], ['dr', 0, 4], ['el', 1, 3], ['el', 4, 3]].filter((r) => Z.cellState({ m: [] }, env, r[1], r[2]) === 'free' || r[1] === 0 && r[2] === 6);
    const base = mkBase(cells, { vg: 3, w: 40, f: 60 });
    const r = adv(base, env, CL + 8 * H);
    assert.ok(r.base.acc.aly <= 4.8 * lv * 8 + 1e-9, 'aly lv' + lv); assert.ok(r.base.acc.prp <= 6.4 * lv * 8 + 1e-9); assert.equal(r.base.acc.dat, 0);
    // 시간당(1시간)도 넘지 않는다
    const r1 = adv(base, env, CL + H); assert.ok(r1.base.acc.aly <= 4.8 * lv + 1e-9);
  }
});

test('코어 종류 친화: 얼음 x1.25 분해기, 제련 x1.25 제련로', () => {
  const list = POWER.concat([['ha', 1, 6], ['dr', 4, 6], ['el', 5, 6], ['sm', 1, 5]]);
  const base = mkBase(list, { vg: 3, w: 40, f: 60, tun: CL + 99 * H, tq: 2 });
  const prp = (kind) => Z.steady(base, mkEnv({ kind }), CL).rate.prp, aly = (kind) => Z.steady(base, mkEnv({ kind }), CL).rate.aly;
  near(prp('ice') / prp('obs'), 1.25, 1e-12); near(aly('foundry') / aly('obs'), 1.25, 1e-12); near(prp('foundry'), prp('obs'), 1e-12);
});

test('작물: 이웃 거주 +25%, 익으면 멈춤(안 시듦), 첫 작물 1.5분, 자동 재배', () => {
  const env = mkEnv({});
  const gh = ['gh', 1, 5, 0, 0, 1, 0, 20, 0, 0, 0];
  const base = mkBase(POWER.concat([['ha', 1, 6], ['dr', 4, 6]]), { vg: 0, w: 20, f: 50 });
  base.m.push(gh);
  const S = Z.steady(base, env, CL); near(S.grow['1,5#0'], 1.25, 1e-12); near(S.eta, 1, 1e-12);
  const half = adv(base, env, CL + 10 * 60000);
  const g = half.base.m.find((m) => m[0] === 'gh'); near(g[6], 12.5, 1e-9);
  const done = adv(base, env, CL + 4 * H);
  const gd = done.base.m.find((m) => m[0] === 'gh'); assert.equal(gd[6], 20, '익으면 need 에서 멈춘다');
  assert.equal(Z.farm.ripe(done.base, env, CL + 4 * H).length, 1);
  const later = adv(done.base, env, CL + 8 * H); assert.equal(later.base.m.find((m) => m[0] === 'gh')[6], 20, '시들지 않는다');
  assert.equal(Z.farm.ripe(later.base, env, CL + 8 * H)[0].food, 2);
  // 물 수요가 익은 뒤에는 사라진다
  assert.equal(Z.steady(done.base, env, CL + 4 * H).water.dem, 0);
  // 심기: 첫 작물은 1.5분, 둘째부터 20분
  const empty = mkBase(POWER.concat([['ha', 1, 6]]), {}); empty.m.push(['gh', 1, 5, 0, 0, 0, 0, 0, 0, 0, 0]);
  const bs0 = Z.emptyBs();
  const cx = (b, bs) => ({ base: b, bs, env, res: {}, now: CL + 1000 });
  let r = Z.farm.plant(cx(empty, bs0), 1, 5, 0, 1); assert.ok(r.ok);
  assert.equal(r.base.m.at(-1)[7], 1.5); assert.equal(r.bs.fk & 4, 4);
  const r2 = Z.farm.plant(cx(r.base, r.bs), 1, 5, 1, 1); assert.equal(r2.base.m.at(-1)[10], 20);
  assert.equal(Z.farm.plant(cx(r2.base, r2.bs), 1, 5, 1, 1).why, 'tray');
  assert.equal(Z.farm.plant(cx(empty, bs0), 1, 5, 0, 2).why, 'crop');
  assert.equal(Z.farm.plant(cx(empty, bs0), 1, 5, 2, 1).why, 'tray');
  assert.equal(Z.farm.plant(cx(empty, bs0), 2, 5, 0, 1).why, 'none');
  assert.equal(Z.farm.plant(cx(mkBase([['gh', 1, 5, CL + 99999]]), bs0), 1, 5, 0, 1).why, 'none', '공사 중 온실');
  // 수확: 식량·dat+1(처음)·hv·자동 재배·잠금 해제
  const ripe = clone(done.base);
  let h = Z.farm.harvest({ base: ripe, bs: Z.emptyBs(), env, res: {}, now: CL + 4 * H }, [{ x: 1, y: 5, tray: 0 }]);
  assert.ok(h.ok); assert.equal(h.food, 2); assert.equal(h.dat, 1); assert.equal(h.bs.hv, 1); assert.equal(h.bs.hvk, 1);
  near(h.base.f, done.base.f + 2, 1e-12);
  assert.deepEqual(h.base.m.find((m) => m[0] === 'gh').slice(5, 8), [1, 0, 20], '자동 재배');
  assert.deepEqual(Z.farm.unlocked(h.bs), [1, 2]); assert.deepEqual(Z.farm.unlocked(Z.emptyBs()), [1]);
  assert.deepEqual(Z.farm.unlocked(Object.assign(Z.emptyBs(), { hv: 4 })), [1, 2, 3]); assert.deepEqual(Z.farm.unlocked(Object.assign(Z.emptyBs(), { hv: 10 })), [1, 2, 3, 4]);
  const h2 = Z.farm.harvest({ base: h.base, bs: h.bs, env, res: {}, now: CL + 4 * H }, [{ x: 1, y: 5, tray: 0 }]); assert.equal(h2.ok, false);
  // 두 번째 같은 작물은 dat 0
  const rp = clone(h.base); rp.m.find((m) => m[0] === 'gh')[6] = 20;
  assert.equal(Z.farm.harvest({ base: rp, bs: h.bs, env, res: {}, now: CL + 4 * H }, [{ x: 1, y: 5, tray: 0 }]).dat, 0);
  // 자동 재배 끄기
  const off = Z.farm.harvest({ base: clone(done.base), bs: Object.assign(Z.emptyBs(), { ar: 0 }), env, res: {}, now: CL + 4 * H }, [{ x: 1, y: 5, tray: 0 }]);
  assert.deepEqual(off.base.m.find((m) => m[0] === 'gh').slice(5, 8), [0, 0, 0]);
  // 식량 창고가 가득이면 익은 채 기다린다
  const full = clone(done.base); full.f = 90 - 1;     // 거주 1 -> 창고 90
  const bl = Z.farm.harvest({ base: full, bs: Z.emptyBs(), env, res: {}, now: CL + 4 * H }, [{ x: 1, y: 5, tray: 0 }]);
  assert.equal(bl.ok, false); assert.equal(bl.why, 'cap');
  assert.equal(Z.farm.ripe(full, env, CL + 4 * H).length, 1);
  assert.equal(Z.farm.harvest({ base: full, bs: Z.emptyBs(), env, res: {}, now: CL + 4 * H }, []).why, 'none');
  assert.equal(Z.farm.harvest({ base: full, bs: Z.emptyBs(), env, res: {}, now: CL + 4 * H }, [{ x: 9, y: 9, tray: 0 }, null]).why, 'none');
  // 한 번의 훑기에 여러 트레이
  const two = clone(done.base); const g2 = two.m.find((m) => m[0] === 'gh'); g2[8] = 1; g2[9] = 20; g2[10] = 20;
  const multi = Z.farm.harvest({ base: two, bs: Z.emptyBs(), env, res: {}, now: CL + 4 * H }, [{ x: 1, y: 5, tray: 0 }, { x: 1, y: 5, tray: 1 }, { x: 1, y: 5, tray: 1 }]);
  assert.equal(multi.food, 4); assert.equal(multi.got.length, 2); assert.equal(multi.bs.hv, 2);
});

test('식량: 소비는 0 아래로 안 내려가고, 0 이면 활기 +20% 만 빠진다', () => {
  const env = mkEnv({});
  const base = mkBase(POWER.concat([['ha', 1, 6], ['dr', 4, 6], ['el', 5, 6]]), { vg: 3, w: 40, f: 1, tun: CL + 99 * H, tq: 2 });
  const r = adv(base, env, CL + 6 * H);
  assert.equal(r.base.f, 0);
  const S1 = Z.steady(base, env, CL), S0 = Z.steady(r.base, env, CL + 6 * H);
  near(S1.rate.prp / S0.rate.prp, 1.2, 1e-12);
  // 소비 1.5/h 이므로 1/1.5 시간 뒤에 마른다: 처음 40분은 +20%
  const r40 = adv(base, env, CL + H * (2 / 3)); assert.ok(r40.base.f < 1e-6);
  const exact = S1.rateCapped.prp * (2 / 3) + S0.rateCapped.prp * (6 - 2 / 3);
  near(r.base.acc.prp, exact, 1e-9);
});

test('첫 분해기 가동 선물: 한 번만(fk 비트 8), 1시간 분량', () => {
  const env = mkEnv({});
  const base = mkBase(POWER.concat([['ha', 1, 6], ['dr', 4, 6], ['el', 5, 6]]), { vg: 3, w: 40, f: 60 });
  const bs = Object.assign(Z.emptyBs(), { fk: 7 });
  const r = Z.advance({ base, bs, env, res: {}, now: CL + 600000 });
  assert.equal(r.bs.fk & 8, 8); const S = Z.steady(base, env, CL);
  near(r.base.acc.prp, S.rateCapped.prp / 6 + 4, 1e-9);
  const r2 = Z.advance({ base: r.base, bs: r.bs, env, res: {}, now: CL + 1200000 });
  near(r2.base.acc.prp - r.base.acc.prp, S.rateCapped.prp / 6, 1e-9);
  assert.equal(bs.fk, 7, '입력 불변');
  // 분해기가 아직 공사 중이면 선물 없음
  const pend = mkBase(POWER.concat([['ha', 1, 6], ['dr', 4, 6], ['el', 5, 6, CL + 5 * H]]), { vg: 3 });
  assert.equal(Z.advance({ base: pend, bs, env, res: {}, now: CL + H }).bs.fk & 8, 0);
});

test('수령: collectAll 이 acc 를 비우고 t=now, 두 번째는 0, preview 와 같은 양', () => {
  const env = mkEnv({});
  const base = mkBase(POWER.concat([['ha', 1, 6], ['dr', 4, 6], ['el', 5, 6]]), { vg: 3, w: 40, f: 60 });
  const bs = Object.assign(Z.emptyBs(), { fk: 31, b: { m01: base } });
  const now = CL + 5 * H;
  const pv = Z.preview(bs, { m01: env }, now);
  const S = Z.steady(base, env, CL); near(pv.add.prp, S.rateCapped.prp * 5, 1e-9); assert.equal(pv.full, false); assert.equal(pv.per[0].sec, 1);
  const col = Z.collectAll(bs, { m01: env }, now);
  near(col.add.prp, pv.add.prp, 1e-12); assert.deepEqual(col.bs.b.m01.acc, { prp: 0, aly: 0, dat: 0 }); assert.equal(col.bs.b.m01.t, now);
  // claim 이 now 로 당겨진 뒤의 두 번째 수령은 0
  const col2 = Z.collectAll(col.bs, { m01: mkEnv({ claim: now }) }, now); assert.equal(col2.add.prp, 0);
  // 같은 claim 으로 다시 불러도 이미 비워서 (창 안에서 이어 쌓일 뿐) 이중 지급이 없다
  const col3 = Z.collectAll(col.bs, { m01: env }, now); assert.equal(col3.add.prp, 0);
  // 입력 bs 불변
  assert.equal(bs.b.m01, base); assert.ok(bs.b.m01.acc.prp === 0);
  // 개척지가 없는 env 는 건너뜀, 모르는 id 는 무시
  assert.deepEqual(Z.collectAll(bs, { m06: mkEnv({ id: 'm06' }), zz: env }, now).per, []);
  // 창 밖 시간은 사라진다: 20시간 뒤 수령이 8시간만큼
  near(Z.collectAll(bs, { m01: env }, CL + 20 * H).add.prp, S.rateCapped.prp * 8, 1e-9);
  assert.equal(Z.collectAll(bs, { m01: env }, CL + 20 * H).full, true);
  // 배지
  const bg = Z.preview(bs, { m01: env }, now).badges.m01; assert.equal(typeof bg.ready, 'boolean'); assert.equal(bg.ripe, 0);
});

test('badge: 익은 작물·완공·먼지', () => {
  const env = mkEnv({});
  const b = mkBase(POWER.concat([['ha', 1, 6], ['dr', 4, 6, CL + 1000]]), { vg: 0, w: 20, f: 20 });
  b.m.push(['gh', 1, 5, 0, 0, 1, 20, 20, 0, 0, 0]);
  const bg = Z.badge(b, env, CL + 2000);
  assert.equal(bg.ripe, 1); assert.equal(bg.done, 1); assert.equal(bg.dust, true); assert.equal(bg.ready, true);
  const tuned = clone(b); tuned.tun = CL + 99 * H; tuned.tq = 2; assert.equal(Z.badge(tuned, env, CL + 2000).dust, false);
  assert.equal(Z.badge(b, mkEnv({ phi: 0.037 }), CL + 2000).dust, false, 'phi<0.1 은 먼지 없음');
  assert.equal(Z.badge(mkBase([]), env, CL + 2000).ready, false);
});

test('nextEvt: 다음 사건 시각(완공)과 bars', () => {
  const env = mkEnv({});
  const b = mkBase([['so', 2, 5], ['so', 3, 5, CL + 30000]], { vg: 0 });
  assert.equal(adv(b, env, CL + 1000).nextEvt, CL + 30000);
  assert.equal(adv(b, env, CL + 60000).nextEvt, null);
  const bar = Z.bars(b, env, CL + 60000);
  assert.equal(bar.pw.gen, 6); assert.equal(bar.pw.draw, 0); assert.equal(bar.cw.supply, 1); assert.equal(bar.wt.cap, 40); assert.equal(bar.fd.cap, 60); assert.equal(bar.bal, false);
});

test('조율: 점수 표·끝 시각 max·배율 높은 쪽·obs 시간', () => {
  const S = Z.solar;
  assert.deepEqual(S.tune(0.95, 'ice'), { q: 2, hours: 12, mul: 1.25 }); assert.equal(S.tune(0.9, 'ice').hours, 12); assert.equal(S.tune(0.8, 'ice').hours, 8);
  assert.equal(S.tune(0.7, 'ice').hours, 8); assert.equal(S.tune(0.69, 'ice').hours, 4); assert.equal(S.tune(0, 'ice').hours, 4);
  assert.equal(S.tune(0.95, 'obs').hours, 15); assert.equal(S.tune(0.75, 'obs').hours, 10); assert.equal(S.tune(0.5, 'obs').hours, 4);
  assert.deepEqual(S.auto('ice'), { q: 1, hours: 4, mul: 1.1 });
  const env = mkEnv({}), now = CL + H;
  let base = mkBase([]);
  const cx = (b) => ({ base: b, bs: Z.emptyBs(), env, res: {}, now });
  base = S.apply(cx(base), S.tune(0.8, 'ice')).base; assert.equal(base.tun, now + 8 * H); assert.equal(base.tq, 2);
  const a = S.apply(cx(base), S.auto('ice')).base; assert.equal(a.tun, now + 8 * H, '끝 시각은 max'); assert.equal(a.tq, 2, '배율은 높은 쪽');
  const b2 = S.apply(cx(S.apply(cx(mkBase([])), S.auto('ice')).base), S.tune(0.5, 'ice')).base; assert.equal(b2.tq, 2); assert.equal(b2.tun, now + 4 * H);
  const expired = mkBase([], { tun: now - 5, tq: 2 }); assert.equal(S.apply(cx(expired), S.auto('ice')).base.tq, 1, '끝난 조율의 배율은 남지 않는다');
  // 정렬도·점수
  assert.equal(S.align(10, 10), 1); assert.equal(S.align(0, 25), 0); assert.equal(S.align(0, 12.5), 0.5); assert.equal(S.align(0, 100), 0);
  assert.ok(Math.abs(S.score([1, 1, 1], 1) - 1) < 1e-12); assert.ok(Math.abs(S.score([1, 1], 0) - 0.6) < 1e-12);
  assert.equal(S.score([0, 0], 0, { first: true }), 0.7); assert.equal(S.score([], 1), 0);
  // 해 각도: 같은 씨앗 같은 곡선, 첫 판은 진폭 18
  const sd = S.seedOf('m01', 0); assert.equal(sd, Z.fnv1a32('m01|sun|0'));
  assert.equal(S.sun(sd, 3.3), S.sun(sd, 3.3)); assert.notEqual(S.seedOf('m01', 1), sd);
  let lo = 1e9, hi = -1e9; for (let t = 0; t < 120; t += 0.1) { const v = S.sun(sd, t, { first: true }); lo = Math.min(lo, v); hi = Math.max(hi, v); }
  assert.ok(hi - lo <= 2 * (18 + 6) + 1e-9 && hi - lo > 20);
  for (let k = 0; k < 200; k++) for (let t = 0; t < 12; t += 0.5) assert.ok(Math.abs(S.sun(S.seedOf('m' + k, k), t)) < 70, '다이얼 범위');
});

/* ---------------- 검토 반영(2026-12-12) ---------------- */
test('badge: 옮긴 모듈은 완공이 아니다 — 3초 뒤에도 알림이 안 켜진다 (검토 F3)', () => {
  const env = mkEnv({ phi: 0.037 });   // 먼지(조율) 알림이 섞이지 않게
  const now = CL + 10 * H;
  const base = mkBase([['so', 2, 5], ['so', 3, 5]], { t: now });
  const cx = { base, bs: BSQ(), env, res: {}, now };
  const mv = Z.move(cx, 3, 5, 4, 5);
  assert.ok(mv.ok, mv.why);
  assert.equal(mv.base.m.find((m) => m[1] === 4)[4], -1);
  const mvBase = Object.assign({}, mv.base, { t: now });
  assert.equal(Z.badge(mvBase, env, now + 1000).done, 0);
  const later = Z.badge(mvBase, env, now + 4000);
  assert.equal(later.done, 0, '옮겨진 모듈은 완공으로 세지 않는다'); assert.equal(later.ready, false);
  // 진짜 공사 중이던 건 그대로 센다
  const real = mkBase([['so', 2, 5], ['so', 3, 5, now + 2000]], { t: now });
  assert.equal(Z.badge(real, env, now + 3000).done, 1);
});

test('preview: 첫 분해기 선물은 계정에 한 번 — 곳이 셋이어도 수령과 같은 양 (검토 attack F4)', () => {
  const ids = ['m01', 'm06', 'm07'];
  const mk = (id) => { const b = mkBase(POWER.concat([['ha', 1, 6], ['dr', 4, 6], ['el', 5, 6]]), { vg: 3, w: 40, f: 60 }); return b; };
  const envs = {}; const bsb = {};
  ids.forEach((id) => { envs[id] = mkEnv({ id }); bsb[id] = mk(id); });
  const bs = Object.assign(Z.emptyBs(), { fk: 0, b: bsb });
  const now = CL + 2 * H;
  const pv = Z.preview(bs, envs, now), col = Z.collectAll(bs, envs, now);
  ['prp', 'aly', 'dat'].forEach((k) => near(pv.add[k], col.add[k], 1e-12, 'add.' + k));
  assert.deepEqual(pv.per.map((p) => p.add.prp.toFixed(6)), col.per.map((p) => p.add.prp.toFixed(6)));
  assert.equal(bs.fk, 0, '입력 불변');
});

test('시계 역행에서도 acc 는 통 크기 안으로 깎인다 (검토 attack F2)', () => {
  const env = mkEnv({ claim: CL + H });
  const base = mkBase([], { t: CL + 1000 * H, acc: { prp: 1e7, aly: 1e7, dat: 1e7 } });
  const r = Z.advance({ base, bs: BSQ(), env, res: {}, now: CL - 5 });
  assert.ok(r.base.acc.prp <= 6.4 * 8 + 1e-9 && r.base.acc.aly <= 4.8 * 8 + 1e-9 && r.base.acc.dat <= 2.4 * 8 + 1e-9, J(r.base.acc));
  const col = Z.collectAll(Object.assign(BSQ(), { b: { m01: base } }), { m01: env }, CL - 5);
  assert.ok(col.add.prp <= 6.4 * 8 + 1e-9 && col.add.aly <= 4.8 * 8 + 1e-9 && col.add.dat <= 2.4 * 8 + 1e-9, J(col.add));
});

test('solar.tune: NaN·음수·범위 밖 점수에도 던지지 않는다 (검토 attack F6)', () => {
  [NaN, -1, undefined, null, 'x', Infinity, 7].forEach((v) => {
    const t = Z.solar.tune(v, 'ice'); assert.equal(t.q, 2); assert.ok(t.hours >= 4, String(v));
    assert.ok(Z.solar.tune(v, 'obs').hours >= 4);
  });
  assert.equal(Z.solar.tune(NaN, 'ice').hours, Z.solar.tune(0, 'ice').hours);
  assert.equal(Z.solar.tune(7, 'ice').hours, Z.solar.tune(1, 'ice').hours);
});

test('풍작(bmt/bmq): 무작위 땅에 창 한가운데서 끝나는 풍작을 넣어도 쪼개 굴린 것이 같고, 풍작이 실제로 결과를 바꾼다 (네 번째 조각)', () => {
  let changed = 0, withKey = 0;
  for (let s = 1; s <= 800; s++) {
    const { env, base, bs } = fuzzOne(s);
    const a = base.t, c = a + (0.5 + (s % 17)) * H * 0.9;
    if ('bmt' in base) withKey++;
    base.bmt = a + (c - a) * (0.2 + (s % 5) * 0.15); base.bmq = 1 + (s % 2);     // 창 안에서 끝나는 살아 있는 풍작
    const plain = clone(base); delete plain.bmt; delete plain.bmq;
    const b = a + (c - a) * (((s * 7) % 11) / 11 + 0.04), b2 = b + (c - b) * 0.37;
    const one = Z.advance({ base, bs, env, res: {}, now: c });
    const x1 = Z.advance({ base, bs, env, res: {}, now: b });
    const x2 = Z.advance({ base: x1.base, bs: x1.bs, env, res: {}, now: c });
    same(one, x2, 'seed ' + s + ' 풍작 2조각');
    const y2 = Z.advance({ base: x1.base, bs: x1.bs, env, res: {}, now: b2 });
    const y3 = Z.advance({ base: y2.base, bs: y2.bs, env, res: {}, now: c });
    same(one, y3, 'seed ' + s + ' 풍작 3조각');
    // 풍작이 시간을 멈추거나 되돌리지 않는다: 산출은 풍작 없는 쪽 이상
    const p = Z.advance({ base: plain, bs, env, res: {}, now: c });
    ['prp', 'aly', 'dat'].forEach((k) => assert.ok(one.base.acc[k] >= p.base.acc[k] - 1e-9, k + ' seed ' + s));
    if (['prp', 'aly', 'dat'].some((k) => one.base.acc[k] > p.base.acc[k] + 1e-9) || one.base.m.some((m, i) => m[0] === 'gh' && (m[6] !== p.base.m[i][6] || m[9] !== p.base.m[i][9]))) changed++;
    assert.equal(one.base.bmt, base.bmt, '풍작 키는 굴려도 그대로'); assert.equal(one.base.bmq, base.bmq);
  }
  assert.ok(withKey > 200, 'fuzzOne 이 이미 bmt 를 싣는다 ' + withKey);
  assert.ok(changed > 100, '풍작이 결과를 바꾼 씨앗 ' + changed);
});
