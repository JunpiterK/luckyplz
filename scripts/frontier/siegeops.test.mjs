// 성채 컨트롤러(34-siegeops.js) 시험 — 가짜 시계 · 새 저장 · 한 시즌 통째.  node --test scripts/frontier/siegeops.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = (f) => path.join(here, 'src', f);
const H = 3600000, DAYMS = 24 * H;
/** 관제 시각(주, 요일 0=월, 시) → 에포크 ms. 관제 시각은 UTC+9 고정 */
const at = (week, dow = 0, hh = 12, mm = 0) => Date.UTC(2026, 0, 5) + week * 7 * DAYMS + dow * DAYMS + (hh - 9) * H + mm * 60000;

let clock = 0, store = null;
function mkStore() { const m = new Map(); return { m, get: (k) => (m.has(k) ? m.get(k) : null), set: (k, v) => { m.set(k, String(v)); }, remove: (k) => { m.delete(k); } }; }
function boot(opts = {}) {
  delete globalThis.SZF; delete globalThis.SZFS; delete globalThis.SZFR;
  for (const f of ['10-core.js', '20-data.js', '30-rules.js', '32-siege.js', '34-siegeops.js']) vm.runInThisContext(readFileSync(SRC(f), 'utf8'), { filename: f });
  const Z = globalThis.SZF;
  store = opts.store || mkStore();
  Z._setStore(store);
  clock = at(10, 0, 9);
  Z._setNow(() => clock);
  if (!opts.keep) Z.save.reset();
  return Z;
}
const setT = (w, d, h, m, s) => { clock = at(w, d, h, m) + (s || 0) * 1000; };
const S = (Z) => Z.save.get();
const resSum = (Z) => { const r = S(Z).res; return r.prp + r.aly + r.dat; };

let RUN = 0;
/** 비행 결과를 만든다: 계약 장부까지 쓰고 서명한 결과 */
function flyResult(Z, f, won = true, extra = {}) {
  const c = Z.econ.contractFor(f.spec, { cv: 2, dest: f.dest, meta: f.meta });
  const r = Object.assign({ t: 'szf:result', v: 1, run: c.run, id: c.id, seed: c.seed, won, reason: won ? 'win' : 'cap', relMs: 30000, goalMs: 30000, prog: won ? 1 : 0.4, hearts: 3, zone: 0,
    stats: { links: 3, graze: 40, comboMax: 20, fever: 1, hits: 0, tankers: 0, fuelEnd: 0.5, boss: 0 } }, extra);
  return Z.econ.sign(r);
}
const pledge = (Z, b = 'commons') => { assert.equal(Z.econ.setBloc(b).ok, true); };

test('loads: SZF.siege exposes the documented surface', () => {
  const Z = boot();
  for (const k of ['available', 'phase', 'tick', 'acceptClock', 'target', 'vote', 'fort', 'stock', 'fleetStart', 'fleetResult', 'flightStart', 'applyFlight', 'drillDone', 'noteAct', 'claimMuster', 'claimShare', 'ack', 'viewModel'])
    assert.equal(typeof Z.siege[k], 'function', k);
  assert.equal(Z.siege.available(), true);
  const vm0 = Z.siege.viewModel();
  assert.equal(vm0.ok, true); assert.equal(vm0.bloc, null); assert.equal(vm0.joinable, false);
  assert.equal(Z.siege.flightStart('a', 2).reason, 'not_pledged');
});

/** 한 날의 '꽉 채운' 하루: 비행 1+3, 함대 2, 비축 — 돌려주는 값은 각 호출 결과 */
function fullDay(Z, week, dow, side, sec) {
  const out = { flights: [], fleets: [], stock: null };
  setT(week, dow, 12); Z.siege.tick();
  for (let i = 0; i < 2; i++) { const f = Z.siege.fleetStart(side, sec); assert.equal(f.ok, true, 'fleetStart ' + JSON.stringify(f)); out.fleets.push(Z.siege.fleetResult(side, sec, true, false)); }
  out.stock = Z.siege.stock('prp', 200, { side, sec });
  for (let i = 0; i < 5; i++) { const f = Z.siege.flightStart(side, sec); if (!f.ok) { out.flights.push(f); break; } out.flights.push(Z.siege.applyFlight(flyResult(Z, f, true))); }
  return out;
}
const grant = (Z, r) => { Z.save.commit((x) => { x.res.prp += r; x.res.aly += r; x.res.dat += r; }); };

test('whole weekend: peace -> siege -> judged -> next week, caps hold, flights move resources by exactly 0', () => {
  const Z = boot();
  setT(10, 0, 9); pledge(Z); grant(Z, 900);
  const tgt = Z.siege.target(); assert.ok(tgt >= 2 && tgt <= 5);
  // 평일: 점수 칸이 닫혀 있다 (모의 공성만)
  assert.equal(Z.siege.phase().phase, 'peace');
  assert.equal(Z.siege.stock('prp', 80).ok, false);
  assert.equal(Z.siege.stock('prp', 80).reason, 'not_window');
  setT(10, 5, 0, 5); Z.siege.tick();
  assert.equal(Z.siege.phase().phase, 'siege');
  const before = resSum(Z);
  const d1 = fullDay(Z, 10, 5, 'a', tgt);
  // 비행은 자원을 바꾸지 않는다
  assert.equal(d1.flights.length, 5); assert.equal(d1.flights[4].reason, 'limit');       // 첫 번 + 반복 3 = 4, 다섯째는 거절
  d1.flights.slice(0, 4).forEach((r) => { assert.equal(r.ok, true); assert.deepEqual(r.gained, { prp: 0, aly: 0, dat: 0 }); });
  // 비축은 자원과 점수가 한 번에: 점수 = 쓴 양 / 40
  assert.equal(d1.stock.ok, true); assert.equal(d1.stock.spent, d1.stock.pts * 40);
  assert.equal(resSum(Z), before - d1.stock.spent);
  const vm1 = Z.siege.viewModel();
  assert.ok(vm1.points.today <= 24, 'day cap ' + vm1.points.today);
  assert.equal(vm1.points.fleet.n, 2); assert.equal(vm1.points.flight.n, 4);
  // 한도: 넷째 반복 뒤 또 시도하면 limit
  assert.equal(Z.siege.flightStart('a', tgt).reason, 'limit');
  assert.equal(Z.siege.fleetStart('a', tgt).reason, 'limit');
  const d2 = fullDay(Z, 10, 6, 'a', tgt);
  const vm2 = Z.siege.viewModel();
  assert.ok(vm2.points.weekPts <= 48, 'weekend cap ' + vm2.points.weekPts);
  assert.ok(vm2.points.today <= 24);
  assert.equal(d2.flights.filter((r) => r.ok).length, 4);
  // 판정 직전 — 아직 siege, 판정 뒤 judged
  setT(10, 6, 21, 59); assert.equal(Z.siege.phase().phase, 'siege');
  setT(10, 6, 22, 30); assert.equal(Z.siege.phase().phase, 'judged');
  const tk = Z.siege.tick(); assert.deepEqual(tk.judged, [10]);
  assert.equal(S(Z).sg.wk, 10);
  assert.equal(S(Z).sg.held[tgt].b, 'commons');            // 중립 성채를 혼자 이어받았다
  assert.equal(Z.siege.flightStart('a', tgt).reason, 'closed');
  assert.equal(Z.siege.stock('prp', 80).ok, false);
  const vm3 = Z.siege.viewModel();
  assert.equal(vm3.last.week, 10); assert.equal(vm3.last.unseen, true);
  assert.ok(vm3.last.results.some((r) => r.sec === tgt && r.line === 'takes'));
  assert.ok(vm3.claims.muster && vm3.claims.muster.pods >= 1);
  // 참가 포드: 한 번만, 장부로
  const r0 = resSum(Z);
  const c1 = Z.siege.claimMuster(); assert.equal(c1.ok, true);
  assert.equal(resSum(Z) - r0, c1.gained.prp + c1.gained.aly + c1.gained.dat);
  assert.equal(Z.siege.claimMuster().reason, 'claimed');
  assert.equal(Z.siege.viewModel().claims.muster, null);
  // 다음 주 월요일: 평일, 결과는 남고 새 주가 시작
  setT(11, 0, 9); Z.siege.tick();
  assert.equal(Z.siege.phase().phase, 'peace');
  assert.equal(S(Z).sg.wk, 10);
  assert.equal(Z.siege.viewModel().week, 11);
});

test('a player who plays nothing: judged without errors, no points, no pods, no resource change, nothing to see', () => {
  const Z = boot();
  setT(10, 0, 9); pledge(Z);
  const r0 = JSON.stringify(S(Z).res);
  for (const t of [[10, 5, 12], [10, 6, 23], [11, 2, 9], [11, 6, 23], [12, 0, 9], [13, 6, 23], [14, 0, 9]]) { setT(...t); const tk = Z.siege.tick(); assert.equal(tk.clock.ok, true); }
  assert.equal(JSON.stringify(S(Z).res), r0);
  const v = Z.siege.viewModel();
  assert.equal(v.claims.muster, null); assert.equal(v.last.unseen, false); assert.equal(v.points.weekPts, 0);
  assert.equal(Object.keys(S(Z).sg.pt).length, 0);
  assert.equal(Z.siege.claimMuster().ok, false);
});

test('a player who takes a neutral keep alone, then defends it the next weekend', () => {
  const Z = boot();
  setT(10, 0, 9); pledge(Z); grant(Z, 900);
  const tgt = Z.siege.target();
  fullDay(Z, 10, 5, 'a', tgt); fullDay(Z, 10, 6, 'a', tgt);
  setT(10, 6, 22, 30); Z.siege.tick();
  assert.equal(S(Z).sg.held[tgt].b, 'commons'); assert.equal(S(Z).sg.held[tgt].since, 10);
  Z.siege.claimMuster();
  // 새 주 평일: 보강(합금 60 = +1, 성채당 한도), 공격 목표는 다른 성채
  setT(11, 1, 9); Z.siege.tick();
  // 성채 몫(하루 한 번)과 맞춘 시계(+10%)는 가진 동안 이어진다
  assert.ok(Z.siege.syncedSectors().indexOf(tgt) >= 0);
  assert.equal(Z.hooks.rateMul.length >= 1, true);
  const sh = Z.siege.claimShare(); assert.equal(sh.ok, true);
  assert.equal(Z.siege.claimShare().reason, 'claimed');
  const vmP = Z.siege.viewModel();
  assert.equal(vmP.mineCount, 1); assert.equal(vmP.fort.canFort, true);
  const a0 = S(Z).res.aly;
  const fo = Z.siege.fort(tgt, 2); assert.equal(fo.ok, true); assert.equal(fo.added, 2); assert.equal(S(Z).res.aly, a0 - 120);
  const fo2 = Z.siege.fort(tgt, 99); assert.equal(fo2.ok, true); assert.equal(fo2.total, fo2.cap);     // 한도까지만
  assert.equal(Z.siege.fort(tgt, 1).reason, 'cap');
  const other = [2, 3, 4, 5].find((s) => s !== tgt);
  assert.equal(Z.siege.fort(other, 1).reason, 'not_owner');
  // 주말: 지키는 쪽(순찰)으로 낸다 — 공격 목표가 아닌 가진 성채만 허용
  setT(11, 5, 12); Z.siege.tick();
  assert.equal(Z.siege.flightStart('d', other).reason, 'not_owner');
  const dd = fullDay(Z, 11, 5, 'd', tgt); assert.ok(dd.flights[0].ok);
  fullDay(Z, 11, 6, 'd', tgt);
  setT(11, 6, 22, 30); const tk = Z.siege.tick(); assert.deepEqual(tk.judged, [11]);
  assert.equal(S(Z).sg.held[tgt].b, 'commons'); assert.equal(S(Z).sg.held[tgt].since, 10);      // 지켰다 — 처음 이어받은 주 그대로
  const lr = Z.siege.viewModel().last.results.find((r) => r.sec === tgt);
  assert.equal(lr.line, 'holds');
  // 시즌이 바뀌면 성채는 모두 비어 다시 시작한다(12주 = 새 시즌) — 성채 몫도 맞춘 시계도 없다
  setT(12, 1, 9); Z.siege.tick();
  assert.equal(Z.siege.claimShare().ok, false); assert.deepEqual(Z.siege.syncedSectors(), []);
  assert.equal(Z.siege.dev && typeof Z.siege.dev.fly, 'function');
});

test('caps and the stock sink: refused calls change nothing, accepted ones move resources and points together', () => {
  const Z = boot();
  setT(10, 0, 9); pledge(Z); grant(Z, 400);
  const tgt = Z.siege.target();
  setT(10, 5, 12); Z.siege.tick();
  const snap = () => JSON.stringify([S(Z).res, S(Z).sg.pt]);
  let s0 = snap();
  assert.equal(Z.siege.stock('prp', 39).ok, false); assert.equal(snap(), s0);                 // 40 미만
  assert.equal(Z.siege.stock('zzz', 80).ok, false); assert.equal(snap(), s0);
  assert.equal(Z.siege.stock('prp', 0).ok, false); assert.equal(snap(), s0);
  Z.save.commit((x) => { x.res.dat = 30; });
  s0 = snap();
  assert.equal(Z.siege.stock('dat', 400).ok, false); assert.equal(snap(), s0);                // 가진 것이 40 미만
  // 하루 비축 4점(= 160) — 400 을 내도 4점·160 만 나간다
  const p0 = S(Z).res.prp;
  const a = Z.siege.stock('prp', 400);
  assert.equal(a.ok, true); assert.equal(a.pts, 4); assert.equal(a.spent, 160); assert.equal(S(Z).res.prp, p0 - 160);
  // 하루 비축 한도에 닿으면 더는 안 나간다
  s0 = snap();
  const b = Z.siege.stock('prp', 80); assert.equal(b.pts, 0); assert.equal(b.spent, 0); assert.equal(snap(), s0);
  // 비축은 주말 6점까지 — 둘째 날 2점 뒤 끝
  setT(10, 6, 12); Z.siege.tick();
  const c = Z.siege.stock('prp', 400); assert.equal(c.pts, 2); assert.equal(c.spent, 80);
  const d = Z.siege.stock('prp', 80); assert.equal(d.spent, 0);
  // 하루 24점 한도에 닿으면 비축도 0 — 자원이 안 나간다
  setT(11, 5, 12); Z.siege.tick(); Z.siege.vote(0);
  const tgt2 = Z.siege.target();
  for (let i = 0; i < 2; i++) { Z.siege.fleetStart('a', tgt2); Z.siege.fleetResult('a', tgt2, true, true); }
  for (let i = 0; i < 4; i++) { const f = Z.siege.flightStart('a', tgt2); Z.siege.applyFlight(flyResult(Z, f, true)); }
  const todayPts = Z.siege.viewModel().points.today;
  s0 = snap();
  const e = Z.siege.stock('prp', 400);
  if (todayPts >= 24) { assert.equal(e.spent, 0); assert.equal(snap(), s0); } else { assert.ok(todayPts + e.pts <= 24); }
  assert.equal(S(Z).sg.pt[11] ? Z.siege.viewModel().points.today <= 24 : true, true);
  // 평일에는 모의 공성으로만
  setT(12, 2, 12); Z.siege.tick();
  assert.equal(Z.siege.stock('prp', 80).reason, 'not_window');
  assert.equal(Z.siege.fleetStart('a', 2).ok, true);               // 모의 공성은 열려 있다
  const dr = Z.siege.fleetResult('a', 2, true, false); assert.equal(dr.drill, true);
  assert.equal(Z.siege.fleetResult('a', 2, true, false).ok, false); // 하루 한 번
});

test('flight result after a reload is booked to the day it was flown, not the day it arrived', () => {
  const Z = boot();
  setT(10, 0, 9); pledge(Z);
  const tgt = Z.siege.target();
  setT(10, 5, 23, 50); Z.siege.tick();
  const f = Z.siege.flightStart('a', tgt); assert.equal(f.ok, true);
  const res = flyResult(Z, f, true);                       // 계약 장부(szf_run)가 저장소에 남는다
  const kdaySat = Z.siege.phase().kday;
  // 페이지가 죽었다 다시 열림 — 같은 저장소, 새 모듈
  const raw = store.get('szf_run'); assert.ok(raw);
  store.set('szf_result', JSON.stringify(res));
  const Z2 = boot({ store, keep: true });
  setT(10, 6, 0, 20);                                       // 자정을 넘겨서 도착
  Z2.siege.tick();
  const pend = Z2.econ.claimPending();                      // 부팅 때 하는 일 그대로 — k 로 시작하는 id 는 성채 컨트롤러가 받는다
  assert.ok(pend && pend.siege === true && pend.ok === true);
  const rec = S(Z2).sg.pt[10];
  assert.ok(rec && rec.d[kdaySat] && rec.d[kdaySat][3] === 1, 'attributed to Saturday');
  assert.equal(rec.d[kdaySat + 1], undefined);
  assert.equal(store.get('szf_result'), null);
  // 같은 결과를 또 받아도(두 탭·재전송) 점수는 한 번
  const again = Z2.siege.applyFlight(res);
  assert.equal(again.dup, true); assert.equal(S(Z2).sg.pt[10].d[kdaySat][3], 1);
});

/* ───────── 두 탭: 확인 전에 다른 탭의 저장부터 받는다 (묵은 탭이 같은 일을 두 번 하지 않는다) ───────── */
// 같은 장면을 두 번 만든다(가짜 시계·시드가 정해져 있어 같은 저장이 나온다). A 가 일을 끝낸 저장을 B 의 저장소에 넣으면 = 다른 탭이 이미 한 상태. B 의 캐시는 아직 모른다.
function judgedScene(stv) {
  const Z = boot({ store: stv });
  setT(10, 0, 9); pledge(Z); grant(Z, 900);
  const tgt = Z.siege.target();
  fullDay(Z, 10, 5, 'a', tgt);
  setT(10, 6, 22, 30); Z.siege.tick();
  return { Z, tgt };
}
test('two tabs: a stale tab cannot claim the muster pods a second time', () => {
  const sa = mkStore(); const A = judgedScene(sa).Z;
  assert.equal(A.siege.claimMuster().ok, true);
  const claimedRaw = sa.get('szf_save');
  const sb = mkStore(); const B = judgedScene(sb).Z;     // B 의 캐시는 수령 전
  sb.set('szf_save', claimedRaw);                          // 다른 탭이 이미 받았다
  const r = B.siege.claimMuster();
  assert.equal(r.ok, false); assert.equal(r.reason, 'claimed');
  assert.deepEqual(S(B).res, JSON.parse(claimedRaw).res);
});
test('two tabs: a stale tab books a delivered flight result once (dup), not twice', () => {
  const sa = mkStore();
  const ZA = boot({ store: sa });
  setT(10, 0, 9); pledge(ZA); grant(ZA, 900);
  const tgt = ZA.siege.target();
  setT(10, 5, 12); ZA.siege.tick();
  const f = ZA.siege.flightStart('a', tgt); const res = flyResult(ZA, f, true);
  assert.equal(ZA.siege.applyFlight(res).ok, true);
  const doneRaw = sa.get('szf_save');
  const sb = mkStore();
  const ZB = boot({ store: sb });
  setT(10, 0, 9); pledge(ZB); grant(ZB, 900);
  setT(10, 5, 12); ZB.siege.tick();
  ZB.siege.flightStart('a', tgt);
  sb.set('szf_save', doneRaw);                             // 다른 탭이 이미 이 결과를 넣었다
  const again = ZB.siege.applyFlight(res);
  assert.equal(again.dup, true); assert.equal(again.added, 0);
  assert.equal(S(ZB).sg.pt[10].d[ZB.siege.phase().kday][3], 1);
});

test('double delivery, bad signature, junk results: one booking, no crash, no resource change', () => {
  const Z = boot();
  setT(10, 0, 9); pledge(Z); grant(Z, 100);
  const tgt = Z.siege.target();
  setT(10, 5, 12); Z.siege.tick();
  const f = Z.siege.flightStart('a', tgt); const res = flyResult(Z, f, true);
  const r0 = JSON.stringify(S(Z).res);
  const x1 = Z.siege.applyFlight(res), x2 = Z.siege.applyFlight(JSON.parse(JSON.stringify(res)));
  assert.equal(x1.ok, true); assert.ok(x1.added > 0); assert.equal(x2.dup, true); assert.equal(x2.added, 0);
  assert.equal(JSON.stringify(S(Z).res), r0);
  const bad = Object.assign({}, flyResult(Z, Z.siege.flightStart('a', tgt), true), { won: false });   // 서명이 안 맞는다
  assert.equal(Z.siege.applyFlight(bad).invalid, true);
  for (const junk of [null, 5, 'x', {}, { run: 'a', id: 'k9', sig: 'zz' }, { run: 'a', id: 'm01', sig: 'zz' }]) assert.equal(Z.siege.applyFlight(junk).invalid, true);
  assert.equal(S(Z).sg.pt[10].d[Z.siege.phase().kday][3], 1);
  // 진 비행: 별 0, 점수는 참가만큼 — 자원은 그대로
  const lost = Z.siege.applyFlight(flyResult(Z, Z.siege.flightStart('a', tgt), false));
  assert.equal(lost.ok, true); assert.equal(lost.stars, 0); assert.equal(JSON.stringify(S(Z).res), r0);
  // 엔진이 계약을 거절(cv)했거나 스스로 나간 판은 세지 않는다
  const q = Z.siege.applyFlight(flyResult(Z, Z.siege.flightStart('a', tgt), false, { reason: 'quit' }));
  assert.equal(q.noop, true);
});

test('week boundary while a flight is in the air: a result after the 22:00 judgement or on Monday earns nothing and breaks nothing', () => {
  const Z = boot();
  setT(10, 0, 9); pledge(Z); grant(Z, 100);
  const tgt = Z.siege.target();
  setT(10, 6, 21, 40); Z.siege.tick();
  const f = Z.siege.flightStart('a', tgt); assert.equal(f.ok, true, JSON.stringify(f));
  const res = flyResult(Z, f, true);
  const r0 = JSON.stringify(S(Z).res);
  setT(10, 6, 22, 5);                                       // 비행 중에 판정 시각이 지났다
  Z.siege.tick();
  const x = Z.siege.applyFlight(res);
  assert.equal(x.ok, true); assert.equal(x.added, 0); assert.equal(x.reason, 'closed');
  assert.equal(JSON.stringify(S(Z).res), r0);
  assert.equal(S(Z).sg.pt[10], undefined);
  assert.equal(Z.siege.applyFlight(res).dup, true);
  // 월요일(다음 주)에 도착해도 전 주 점수가 되지 않는다
  setT(10, 6, 21, 10); const Zb = boot(); setT(10, 0, 9); pledge(Zb); setT(10, 6, 21, 10); Zb.siege.tick();
  const fb = Zb.siege.flightStart('a', Zb.siege.target()); const rb = flyResult(Zb, fb, true);
  setT(11, 0, 8); Zb.siege.tick();
  const xb = Zb.siege.applyFlight(rb); assert.equal(xb.added, 0);
  assert.equal(S(Zb).sg.pt[11], undefined);
});

test('22:00 judgement with the page open: the next tick judges at the minute, and the last week waits for a manual claim', () => {
  const Z = boot();
  setT(10, 0, 9); pledge(Z); grant(Z, 300);
  const tgt = Z.siege.target();
  fullDay(Z, 10, 5, 'a', tgt); fullDay(Z, 10, 6, 'a', tgt);
  setT(10, 6, 21, 59, 59);
  assert.equal(Z.siege.tick().judged.length, 0); assert.equal(S(Z).sg.wk, 9);
  setT(10, 6, 22, 0); clock += 1000;                        // 22:00:01
  const tk = Z.siege.tick();
  assert.deepEqual(tk.judged, [10]); assert.equal(S(Z).sg.wk, 10);
  assert.equal(Z.siege.phase().phase, 'judged');
  assert.ok(Z.siege.viewModel().claims.muster);
});

test('clock back one week and forward five weeks', () => {
  const Z = boot();
  setT(10, 0, 9); pledge(Z); grant(Z, 300);
  const tgt = Z.siege.target();
  fullDay(Z, 10, 5, 'a', tgt); fullDay(Z, 10, 6, 'a', tgt);
  setT(11, 5, 12); Z.siege.tick();                          // 한 주 앞 — 10 이 판정되고, 이번 주말에도 점수를 적는다(시계 최고값 = 11)
  assert.equal(S(Z).sg.wk, 10);
  const tg1 = Z.siege.target(); const f1 = Z.siege.flightStart('a', tg1); assert.equal(Z.siege.applyFlight(flyResult(Z, f1, true)).ok, true);
  assert.equal(S(Z).sg.hw, 11);
  const snap = JSON.stringify(S(Z).sg);
  // 시계가 한 주 뒤로 갔다: 점수·판정이 모두 막히고 저장은 그대로
  setT(10, 5, 12);
  const ph = Z.siege.phase(); assert.equal(ph.phase, 'clock'); assert.equal(ph.clock.reason, 'clock');
  assert.equal(Z.siege.tick().clock.ok, false);
  assert.equal(Z.siege.flightStart('a', tgt).ok, false);
  assert.equal(Z.siege.stock('prp', 80).ok, false);
  assert.equal(Z.siege.fleetStart('a', tgt).reason, 'clock');
  assert.equal(JSON.stringify(S(Z).sg), snap);
  assert.equal(Z.siege.viewModel().clock.ok, false);
  // 돌아오면 계속
  setT(12, 3, 9); assert.equal(Z.siege.phase().phase, 'peace'); Z.siege.tick(); assert.equal(S(Z).sg.wk, 11);
  // 다섯 주 앞으로: 12 → 17, 시즌 경계를 넘는다
  setT(17, 1, 9); const tk = Z.siege.tick();
  assert.equal(tk.clock.ok, true); assert.equal(S(Z).sg.wk, 16);
  assert.deepEqual(tk.judged, [16]);   // 12~15 는 통째로 지난 시즌 — SZFS.advance 는 지난 시즌을 건너뛰고 새 시즌 첫 주부터 판정한다
  assert.equal(Z.siege.phase().phase, 'peace');
  // 스물여섯 주 넘게 앞이면 사람에게 묻는다
  setT(60, 1, 9);
  assert.equal(Z.siege.phase().phase, 'clock'); assert.equal(Z.siege.phase().clock.reason, 'ahead');
  assert.equal(Z.siege.viewModel().canAcceptClock, true);
  assert.equal(Z.siege.acceptClock().ok, true);
  assert.equal(Z.siege.phase().clock.ok, true);
  Z.siege.tick(); assert.equal(S(Z).sg.wk, 59);
});

test('a clock that was ahead when the world was judged is rebuilt once the clock is right (never a stuck device)', () => {
  const Z = boot();
  setT(10, 0, 9); pledge(Z);
  setT(14, 0, 9); Z.siege.tick(); assert.equal(S(Z).sg.wk, 13);
  Z.save.commit((x) => { x.sg.hw = 10; });                  // 시계 최고값을 낮춰 '틀렸던 시계'를 흉내
  setT(11, 3, 9); const ph = Z.siege.phase();
  assert.equal(ph.clock.ok, true);                          // hw 10 이하라 시계 자체는 맞다
  Z.siege.tick();
  assert.ok(S(Z).sg.wk <= 10, 'world rebuilt, wk=' + S(Z).sg.wk);
});

test('export / import in the middle of a weekend keeps points, convoy, vote and the world; play continues after import', () => {
  const Z = boot();
  setT(10, 0, 9); pledge(Z); grant(Z, 300);
  const tgt = Z.siege.target();
  Z.siege.noteAct('t'); setT(10, 1, 9); Z.siege.noteAct('t');
  fullDay(Z, 10, 5, 'a', tgt);
  const code = Z.save.exportCode();
  const sg0 = JSON.stringify(S(Z).sg);
  const Z2 = boot();                                        // 다른 기기 — 새 저장
  setT(10, 6, 9);
  const im = Z2.save.importCode(code); assert.equal(im.ok, true, JSON.stringify(im));
  assert.equal(JSON.stringify(S(Z2).sg), sg0);
  Z2.siege.tick();
  const tg2 = Z2.siege.target(); assert.equal(tg2, tgt);
  const ph = Z2.siege.phase(); assert.equal(ph.phase, 'siege');
  const day2 = fullDay(Z2, 10, 6, 'a', tgt);
  assert.ok(day2.flights[0].ok);
  assert.ok(Z2.siege.viewModel().points.weekPts <= 48 + 5);
  setT(10, 6, 22, 30); assert.deepEqual(Z2.siege.tick().judged, [10]);
});

test('convoy pips: a peace-day action lights the day, the weekend start banks it as bonus points', () => {
  const Z = boot();
  setT(10, 0, 9); pledge(Z);
  assert.equal(Z.siege.noteAct('t').ok, true);
  assert.equal(Z.siege.noteAct('t').already, true);
  setT(10, 2, 9); Z.save.commit((x) => { x.stats.wins += 1; });           // 임무를 이겼다 — 스스로 알아챈다
  setT(10, 3, 9); Z.siege.tick();
  Z.save.commit((x) => { x.stats.wins += 1; }); Z.siege.tick();
  const cv = Z.siege.viewModel().points.convoy; assert.equal(cv.pips >= 2, true); assert.ok(cv.pips <= 5);
  setT(10, 5, 10); Z.siege.tick();
  const v = Z.siege.viewModel();
  assert.equal(v.points.convoy.banked, v.points.convoy.pips);
  Z.siege.tick(); assert.equal(Z.siege.viewModel().points.convoy.banked, v.points.convoy.banked);    // 두 번 은행하지 않는다
  assert.equal(Z.siege.noteAct('t').ok, false);                                                      // 주말에는 새 칸이 없다
});

test('vote and bloc rules: only the eligible vote, one per week, peace only; Link War fleet plays use an L2 bot', () => {
  const Z = boot();
  setT(10, 0, 9);
  assert.equal(Z.siege.vote(2).reason, 'not_pledged');
  pledge(Z); grant(Z, 300);
  assert.equal(Z.siege.vote(2).reason, 'no_vote');                       // 지난 성채전 3점 미만
  const tgt = Z.siege.target();
  fullDay(Z, 10, 5, 'a', tgt);
  setT(10, 6, 22, 30); Z.siege.tick();
  setT(11, 1, 9); Z.siege.tick();
  assert.equal(Z.siege.viewModel().vote.can, true);
  const o = Z.siege.viewModel().keeps.find((k) => !k.mine).sec;
  assert.equal(Z.siege.vote(o).ok, true); assert.equal(Z.siege.target(), o);
  assert.equal(Z.siege.vote(tgt).reason, 'own_keep');
  assert.equal(Z.siege.vote(9).reason, 'bad');
  setT(11, 5, 9); Z.siege.tick(); assert.equal(Z.siege.vote(o).reason, 'closed');
  const fs = Z.siege.fleetStart('a', o);
  assert.equal(fs.ok, true); assert.equal(fs.game.map, 'ms'); assert.equal(fs.game.seats.length, 2);
  assert.equal(fs.game.seats[1].bot, 2); assert.equal(fs.game.seats[0].bloc, 'commons'); assert.equal(fs.game.att, 0);
  const fd = Z.siege.fleetStart('d', tgt); assert.equal(fd.game.att, 1);
  assert.equal(JSON.stringify(Z.siege.fleetStart('a', o).game), JSON.stringify(fs.game));  // 같은 입력 = 같은 판
  assert.ok(Z.siege.fleetStart('a', o === 2 ? 3 : 2).reason === 'not_target');
});

test('calendar parity: SZFS and SZF.core agree on every boundary instant', () => {
  const Z = boot(); const F = globalThis.SZFS, C = Z.core;
  const ts = [];
  for (let w = 0; w < 9; w++) for (let d = 0; d < 7; d++) for (const [h, m] of [[0, 0], [0, 1], [23, 59], [22, 0], [21, 59], [12, 0]]) { ts.push(at(w, d, h, m)); ts.push(at(w, d, h, m) - 1); }
  for (const t of ts) {
    assert.equal(F.kdayOf(t), C.kdayOf(t), 'kday ' + t); assert.equal(F.weekOf(t), C.weekOf(t), 'week ' + t);
    assert.equal(F.dowOf(t), C.dowOf(t), 'dow ' + t); assert.equal(F.seasonOf(F.weekOf(t)), C.seasonOf(C.weekOf(t)));
  }
  assert.equal(F.phaseAt(at(10, 5, 0)).phase, 'siege'); assert.equal(F.phaseAt(at(10, 5, 0) - 1).phase, 'peace');
  assert.equal(F.phaseAt(at(10, 6, 22)).phase, 'judged'); assert.equal(F.phaseAt(at(10, 6, 22) - 1).phase, 'siege');
  assert.equal(F.phaseAt(at(11, 0, 0)).phase, 'peace');
});

test('hooks: the synced clock multiplies output by 1.1 only for held keep sectors; a throwing preBloc hook never blocks a bloc change', () => {
  const Z = boot();
  setT(10, 0, 9); pledge(Z); grant(Z, 300);
  const tgt = Z.siege.target();
  assert.equal(Z.hooks.rateMul.every((fn) => fn(tgt) === 1), true);
  fullDay(Z, 10, 5, 'a', tgt); fullDay(Z, 10, 6, 'a', tgt);
  setT(10, 6, 22, 30); Z.siege.tick();
  setT(11, 1, 9);
  assert.ok(Z.hooks.rateMul.some((fn) => fn(tgt) === 1.1));
  assert.equal(Z.hooks.rateMul.every((fn) => fn(tgt === 2 ? 3 : 2) === 1), true);
  Z.hooks.preBloc.push(() => { throw new Error('x'); });
  assert.equal(Z.econ.setBloc('league').ok, true);
});

test('stage 1 never calls the server and exposes a viewModel that is plain JSON', () => {
  const Z = boot();
  setT(10, 5, 12); pledge(Z); Z.siege.tick();
  const v = Z.siege.viewModel();
  assert.equal(JSON.stringify(v), JSON.stringify(JSON.parse(JSON.stringify(v))));
  assert.equal(v.mode, 'lo'); assert.equal(v.world, 'device');
  const src = readFileSync(SRC('34-siegeops.js'), 'utf8');
  assert.equal(/fetch\(|XMLHttpRequest|supabase|\.rpc\(/.test(src), false);
  assert.equal(/document\.|window\.|localStorage/.test(src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')), false, 'DOM-free');
  assert.equal(/KST/.test(src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')), false);
});

/* ───────── 검토 지적(R1·R2·R4·R5·R6) 재현 시험 ───────── */
function playWeekend(Z, week, tgt) {
  fullDay(Z, week, 5, 'a', tgt); fullDay(Z, week, 6, 'a', tgt);
  setT(week, 6, 22, 30); return Z.siege.tick();
}
const worldOf = (Z) => JSON.stringify({ wk: S(Z).sg.wk, held: S(Z).sg.held, kw: S(Z).sg.kw });

test('R1: a clock that jumps ahead a few weeks and comes back does not destroy held keeps, keep-weeks or points', () => {
  const Z = boot();
  setT(8, 0, 9); pledge(Z); grant(Z, 2000);
  setT(8, 1, 9); Z.siege.tick();
  for (const w of [8, 9, 10]) { setT(w, 0, 9); Z.siege.tick(); const t = Z.siege.target(); assert.ok(t); playWeekend(Z, w, t); }
  setT(11, 0, 9); Z.siege.tick();
  const world0 = worldOf(Z), pt0 = Object.keys(S(Z).sg.pt).sort().join(',');
  assert.ok(Object.keys(S(Z).sg.held).length >= 1, 'something is held');
  setT(16, 0, 9); Z.siege.tick();                 // 시계가 5주 앞으로 갔다
  setT(11, 0, 9); const tk = Z.siege.tick();       // 다시 맞췄다
  assert.equal(tk.clock.ok, true);
  assert.equal(worldOf(Z), world0, 'world restored');
  assert.equal(Object.keys(S(Z).sg.pt).sort().join(','), pt0, 'point records kept');
});

test('R2: the season reward is paid once per season even if the clock is walked back across the season end', () => {
  const Z = boot();
  setT(8, 0, 9); pledge(Z); grant(Z, 3000);
  for (const w of [8, 9, 10, 11]) { setT(w, 0, 9); Z.siege.tick(); const t = Z.siege.target() || 2; playWeekend(Z, w, t); }
  const after = resSum(Z);
  let extra = 0;
  for (let i = 0; i < 3; i++) {
    setT(11, 5, 9); Z.siege.tick();
    setT(11, 6, 22, 30); const r = Z.siege.tick(); extra += r.pods;
  }
  assert.equal(extra, 0, 'no pods on repeat');
  assert.equal(resSum(Z), after);
});

test('R4: a stale tab cannot book stock/fort points for resources it no longer has', () => {
  const Z = boot();
  setT(10, 0, 9); pledge(Z); grant(Z, 500);
  setT(10, 5, 12); Z.siege.tick();
  const t = Z.siege.target();
  // 다른 탭이 자원을 비웠다 — 저장소를 직접 고치고 이 탭의 캐시는 옛 값
  const key = 'szf_save';
  const o = JSON.parse(store.get(key)); o.res.prp = 0; o.rev = (o.rev | 0) + 5; store.set(key, JSON.stringify(o));
  const r = Z.siege.stock('prp', 200, { side: 'a', sec: t });
  assert.equal(r.ok, false, JSON.stringify(r));
  assert.equal(S(Z).res.prp, 0);
  assert.equal(JSON.stringify(S(Z).sg.pt[10] || {}).includes('"a' + t + '"'), false);
});

test('R6: stock and flight attribution refuse a keep that is not the target (attack) or not owned (defence)', () => {
  const Z = boot();
  setT(10, 0, 9); pledge(Z); grant(Z, 500);
  setT(10, 5, 12); Z.siege.tick();
  const t = Z.siege.target(), other = [2, 3, 4, 5].find((s) => s !== t);
  assert.equal(Z.siege.stock('prp', 80, { side: 'a', sec: other }).ok, false);
  assert.equal(Z.siege.stock('prp', 80, { side: 'd', sec: other }).ok, false);
  assert.equal(S(Z).res.prp, 500);
});

test('R5: a player who returns after skipped seasons is paid the old season reward once (prevSeasonKw is the same payout)', () => {
  const Z = boot();
  setT(8, 0, 9); pledge(Z); grant(Z, 3000);
  for (const w of [8, 9, 10]) { setT(w, 0, 9); Z.siege.tick(); playWeekend(Z, w, Z.siege.target() || 2); }
  const r0 = resSum(Z);
  setT(30, 0, 9); const tk = Z.siege.tick();
  assert.ok(tk.pods >= 2, 'season pods paid on return: ' + tk.pods);
  const r1 = resSum(Z);
  setT(30, 1, 9); Z.siege.tick(); setT(31, 0, 9); Z.siege.tick();
  assert.equal(resSum(Z), r1, 'nothing more');
  assert.ok(r1 > r0);
});

test('presets: a breach flight at a keep another bloc holds gets a deterministic preset (week, sector); patrol has none; explicit still wins', () => {
  const Z = boot();
  setT(10, 0, 9); pledge(Z); setT(10, 5, 12); Z.siege.tick();
  const t = Z.siege.target();
  const f = Z.siege.flightStart('a', t);
  assert.equal(f.ok, true);
  assert.equal(f.preset, Z.siege.flightStart('a', t).preset, 'same week + sector = same preset');
  assert.equal(f.preset, globalThis.SZFS.presetFor(10, t));
  // 같은 주 안 어느 성채든 0..2, 주마다 퍼진다
  const seen = new Set();
  for (let w = 0; w < 60; w++) for (const s of [2, 3, 4, 5]) { const p = globalThis.SZFS.presetFor(w, s); assert.ok(p >= 0 && p <= 2); seen.add(p); }
  assert.equal(seen.size, 3);
  const cnt = [0, 0, 0]; for (let w = 0; w < 300; w++) cnt[globalThis.SZFS.presetFor(w, 3)]++;
  assert.ok(cnt.every((n) => n > 70 && n < 130), 'roughly even ' + cnt);
  // 계약에 실제로 걸린다: 번호별 표식이 다르다
  const sp = f.spec;
  if (f.preset === 0) assert.equal(sp.mods.veil, 1); else if (f.preset === 1) assert.equal(sp.feat.fuel, 1); else assert.ok(sp.mods.floorMs > 0);
  assert.equal(Z.siege.flightStart('a', t, 2).preset, 2);
  assert.equal(Z.siege.flightStart('a', t, 0).spec.mods.veil, 1);
  // 순찰(내 성채): 방어진 없음
  Z.save.commit((x) => { x.sg.held = { 2: { b: 'commons', since: 10, k: 0, pre: '' } }; x.sg.wk = 10; });
  const pd = Z.siege.flightStart('d', 2);
  if (pd.ok) { assert.equal(pd.preset, -1); assert.equal(pd.spec.mods.veil, undefined); }
  // 화면 표: 내 성채 = 지키는 쪽 기본값, 나머지 = presetFor
  const vm = Z.siege.viewModel();
  vm.keeps.forEach((k) => assert.equal(k.preset, k.mine ? globalThis.SZFS.K.FLIGHT.defaultPreset : globalThis.SZFS.presetFor(vm.week, k.sec)));
});

test('judged phase keeps showing the keep that was actually contested; Monday shows the new week target', () => {
  const Z = boot();
  setT(10, 0, 9); pledge(Z); grant(Z, 900);
  const tgt = Z.siege.target();
  fullDay(Z, 10, 5, 'a', tgt); fullDay(Z, 10, 6, 'a', tgt);
  setT(10, 6, 21, 59); assert.equal(Z.siege.viewModel().target, tgt);
  setT(10, 6, 22, 30); Z.siege.tick();
  assert.equal(S(Z).sg.held[tgt].b, 'commons');                    // 방금 이어받았다
  const vj = Z.siege.viewModel();
  assert.equal(vj.cal, 'judged'); assert.equal(vj.target, tgt);
  assert.equal(Z.siege.target(), tgt);
  setT(11, 0, 9); Z.siege.tick();
  const vm = Z.siege.viewModel();
  assert.equal(vm.cal, 'peace'); assert.notEqual(vm.target, tgt); assert.ok(vm.target >= 2 && vm.target <= 5);
});

/* 두 탭: 확인하기 전에 저장을 먼저 받는다 — storage 이벤트가 오기 전에도 같은 보상을 두 번 받거나 같은 보강비를 두 번 내지 않는다 */
test('two tabs: keep share, fortify and the peace-day drill are paid once each', () => {
  const A = boot();
  setT(10, 0, 9); pledge(A); grant(A, 900);
  const tgt = A.siege.target();
  fullDay(A, 10, 5, 'a', tgt); fullDay(A, 10, 6, 'a', tgt);
  setT(10, 6, 22, 30); A.siege.tick(); A.siege.claimMuster();
  setT(11, 1, 9); A.siege.tick();
  const B = boot({ store, keep: true });                    // 같은 저장소의 두 번째 탭 — 캐시를 이 시점 상태로 채운다
  setT(11, 1, 9);
  B.save.get();
  // 성채 몫
  const sh = A.siege.claimShare(); assert.equal(sh.ok, true);
  const resA = JSON.stringify(S(A).res);
  const sh2 = B.siege.claimShare(); assert.equal(sh2.ok, false); assert.equal(sh2.reason, 'claimed');
  assert.equal(JSON.stringify(S(B).res), resA);
  // 보강: 한도 안에서 한 번만 낸다
  const a0 = S(A).res.aly;
  assert.equal(A.siege.fort(tgt, 2).ok, true); assert.equal(S(A).res.aly, a0 - 120);
  const fo = B.siege.fort(tgt, 2);                          // 이미 낸 2 를 알고 그 위에 2 — 낸 만큼만 합계에 오른다(덮어써 합금만 사라지는 일 없음)
  assert.equal(fo.ok, true); assert.equal(S(B).sg.fort.n, 4); assert.equal(S(B).res.aly, a0 - 240);
  // 모의 공성: 하루 한 번
  const d1 = A.siege.drillDone('flight', true, {}); assert.equal(d1.ok, true);
  const resA2 = JSON.stringify(S(A).res);
  const d2 = B.siege.drillDone('flight', true, {}); assert.equal(d2.ok, false); assert.equal(d2.reason, 'done');
  assert.equal(JSON.stringify(S(B).res), resA2);
});
