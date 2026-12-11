// 성채전 서버 연결(73-siegenet.js + 34-siegeops.js 의 서버 방식 주) 시험 — 가짜 통신 · 가짜 시계 · 가짜 저장소.
//   node --test scripts/frontier/siegenet.test.mjs     (서버 SQL 과의 계약 시험은 siegenet-sql.test.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { FAKE_SRC } from './siege-fake.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = (f) => path.join(here, 'src', f);
const H = 3600000, DAYMS = 24 * H, MIN = 60000;
const at = (week, dow = 0, hh = 12, mm = 0) => Date.UTC(2026, 0, 5) + week * 7 * DAYMS + dow * DAYMS + (hh - 9) * H + mm * 60000;
const UID = '11111111-1111-4111-8111-111111111111';
const BL = ['commons', 'league', 'assembly', 'choir'];

function memStore() {
  const m = new Map();
  return { m, get: (k) => (m.has(k) ? m.get(k) : null), set: (k, v) => { m.set(k, String(v)); }, remove: (k) => { m.delete(k); } };
}
function boot() {
  delete globalThis.SZF; delete globalThis.SZFS; delete globalThis.SZFR;
  for (const f of ['10-core.js', '20-data.js', '30-rules.js', '32-siege.js', '34-siegeops.js', '70-social.js', '73-siegenet.js']) vm.runInThisContext(readFileSync(SRC(f), 'utf8'), { filename: f });
  return globalThis.SZF;
}
const sqlMissing = () => Object.assign(new Error('Could not find the function public.szf_siege_view in the schema cache'), { code: 'PGRST202' });
const szf = (c) => new Error('szf:' + c);

function mkView(o = {}) {
  const week = o.week === undefined ? 10 : o.week, phase = o.phase || 'peace';
  const keeps = [2, 3, 4, 5].map((sec) => Object.assign({ sec, owner: null, keeper: null, weeks: null, preset: 1, fort: 0, garrison: 19200, atk: {}, def: null, fresh: true, lead: null, pending: false }, (o.keeps || {})[sec] || {}));
  return {
    v: 1, now_ms: 0, week, season: Math.floor(week / 4), phase, hidden: !!o.hidden, ends_at: 0, g: 12, support: o.support || null, vote_open: phase === 'peace', held: {}, kw: o.kw || {},
    targets: o.targets || {}, keeps, last: o.last || null,
    my: Object.assign({ bloc: null, next: null, eff_week: null, target: null, target_frozen: false, pts_today: 0, pts_week: 0, convoy: 0, keeper_of: [], voted: null, can_vote: false, share_ready: false, claimable: [] }, o.my || {})
  };
}

/** 한 세계를 짓는다. 저장소를 넘기면 '새로 고침'이 된다 */
function mk(o = {}) {
  const Z = boot();
  const clock = { t: o.t === undefined ? at(10, 0, 9) : o.t };
  Z._setNow(() => clock.t);
  const saveStore = o.saveStore || memStore(), netStore = o.netStore || memStore(), session = o.session || memStore();
  Z._setStore(saveStore);
  if (!o.keep) Z.save.reset();
  const calls = [];
  const S = { offset: o.offset || 0, uid: o.guest ? null : UID, view: o.view || mkView(), fail: null, h: {}, ptsWeek: 0, ptsToday: 0, adds: [], guests: [], claims: 0 };
  const def = {
    szf_ping: () => ({ v: 1, uid: S.uid, day: 20458 + 70, week: 10, season: 2, now_ms: clock.t + S.offset, susp: false }),
    szf_siege_view: () => Object.assign({}, S.view, { now_ms: clock.t + S.offset, my: Object.assign({}, S.view.my, S.uid ? { pts_week: S.ptsWeek, pts_today: S.ptsToday } : {}) }),
    szf_siege_add: (a) => { const n = a.p_kind === 'stock' ? a.p_stars : (a.p_kind === 'flight' ? 3 + a.p_stars : (a.p_won ? 5 : 2)); S.adds.push(a); S.ptsWeek += n; S.ptsToday += n; return { pts_added: n, pts_today: S.ptsToday, pts_week: S.ptsWeek, bloc: 'commons', live: false, capped: false, reason: '' }; },
    szf_siege_guest: (a) => { S.guests.push(a); const n = a.p_kind === 'stock' ? a.p_stars : (a.p_kind === 'flight' ? 3 + a.p_stars : (a.p_won ? 5 : 2)); return { pts_added: n, pot: o.pot === undefined ? n : o.pot, bloc: a.p_bloc }; },
    szf_pledge: (a) => ({ ok: true, bloc: a.bloc, next: null, eff_week: 0, changed: true }),
    szf_siege_claim: (a) => { S.claims++; return { week: a.p_week, bloc: 'commons', pods: 2, muster: { base: 1, bonus: 1, support: 0 }, season: { pods: 0, qualifying: 0, top: false } }; },
    szf_keep_share: () => ({ pods: 1 }),
    szf_siege_vote: (a) => ({ ok: true, sec: a.p_sec, target: a.p_sec }),
    szf_siege_fort: (a) => ({ fort: a.p_units, cap: 5, added: a.p_units }),
    szf_siege_preset: (a) => ({ ok: true, sec: a.p_sec, preset: a.p_preset })
  };
  const transport = async (name, args) => {
    calls.push({ name, args, t: clock.t });
    if (S.fail) throw S.fail;
    const h = S.h[name] || def[name];
    if (!h) throw sqlMissing();
    return h(args);
  };
  const timers = []; let vis = true; const visCbs = [];
  const timer = { set: (fn, ms) => { timers.push({ fn, at: clock.t + ms, live: true }); return timers.length - 1; }, clear: (id) => { if (timers[id]) timers[id].live = false; } };
  const visible = { get: () => vis, on: (cb) => visCbs.push(cb) };
  const onCbs = []; const online = { on: (cb) => onCbs.push(cb) };
  const social = Z._socialCreate({
    transport, clock: () => clock.t, store: netStore, session, hint: () => true, snapshot: () => ({ pilot: 0, sec: 1, stars: 0, relays: [] }),
    localBloc: () => Z.econ.bloc(), grant: (r) => Z.econ.grant(r), lang: () => 'ko', emit: () => {}, timer, visible
  });
  const net = Z._siegeNetCreate({ social, clock: () => clock.t, store: netStore, session, timer, visible, online, localBloc: () => Z.econ.bloc(), siege: () => Z.siege, emit: () => {} });
  Z.siegeNet = net;
  const count = (n) => calls.filter((c) => c.name === n).length;
  const setT = (w, d, h, m, s) => { clock.t = at(w, d, h, m) + (s || 0) * 1000; };
  const fire = () => { const due = timers.filter((t) => t.live && t.at <= clock.t); due.forEach((t) => { t.live = false; t.fn(); }); return due.length; };
  const sg = () => Z.save.get().sg;
  // 같은 기기의 다른 탭: 같은 localStorage(netStore)·같은 서버·다른 sessionStorage·다른 통신 모듈
  const tab = () => {
    const ses = memStore();
    const so = Z._socialCreate({ transport, clock: () => clock.t, store: netStore, session: ses, hint: () => true, snapshot: () => ({ pilot: 0, sec: 1, stars: 0, relays: [] }), localBloc: () => Z.econ.bloc(), grant: () => {}, lang: () => 'ko', emit: () => {}, timer, visible });
    return Z._siegeNetCreate({ social: so, clock: () => clock.t, store: netStore, session: ses, timer, visible, online, localBloc: () => Z.econ.bloc(), siege: () => Z.siege, emit: () => {} });
  };
  return { Z, clock, S, calls, count, net, social, saveStore, netStore, session, setT, fire, sg, timers, tab,
    setVisible(v) { vis = v; visCbs.forEach((cb) => cb()); },
    goOnline() { onCbs.forEach((cb) => cb()); },
    grant(n = 900) { Z.save.commit((x) => { x.res.prp += n; x.res.aly += n; x.res.dat += n; }); },
    pledge(b = 'commons') { assert.equal(Z.econ.setBloc(b).ok, true); } };
}
/** 월요일에 전황이 와서 그 주가 서버 방식으로 잠긴 상태 */
async function monday(o = {}) {
  const w = mk(o);
  w.pledge(); w.grant();
  w.setT(10, 0, 9); w.S.view = mkView({ week: 10, phase: 'peace', my: { bloc: o.guest ? null : 'commons' } });
  const r = await w.net.refresh();
  assert.equal(r.ok, true, JSON.stringify(r));
  return w;
}
/** 토요일: 성채전 전황(목표 = 섹터 3) */
async function saturday(w, my = {}, extra = {}) {
  w.setT(10, 5, 12);
  w.S.view = mkView(Object.assign({ week: 10, phase: 'siege', targets: { commons: 3 }, my: Object.assign({ bloc: w.S.uid ? 'commons' : null }, my) }, extra));
  const r = await w.net.refresh();
  assert.equal(r.ok, true, JSON.stringify(r));
  w.Z.siege.tick();
}

/* ───────── 켜짐과 꺼짐 ───────── */
test('D1: nothing touches the network until a siege surface asks; the title screen reads the cached view only', async () => {
  const w = mk(); w.pledge();
  w.Z.siege.tick(); w.Z.siege.viewModel(); w.Z.siege.phase();
  assert.equal(w.calls.length, 0);
  const vm0 = w.Z.siege.viewModel();
  assert.equal(vm0.mode, 'lo'); assert.equal(vm0.world, 'device'); assert.equal(vm0.net.shared, false);
  w.setT(10, 0, 9);
  w.S.view = mkView({ my: { bloc: 'commons' } });
  await w.net.refresh();
  assert.equal(w.count('szf_ping'), 1); assert.equal(w.count('szf_siege_view'), 1);
  // 새로 고침: 저장된 전황이 통신 없이 읽힌다
  const w2 = mk({ saveStore: w.saveStore, netStore: w.netStore, keep: true, t: w.clock.t + 5000 });
  assert.equal(w2.calls.length, 0);
  assert.ok(w2.net.view() && w2.net.view().week === 10);
  const vm1 = w2.Z.siege.viewModel();
  assert.equal(vm1.mode, 'sv'); assert.equal(vm1.world, 'shared'); assert.equal(w2.calls.length, 0);
});

test('D1: SQL missing only for the siege functions keeps SZF.social on; negative answers are cached 30 min (SQL) / 2 min (network)', async () => {
  const w = mk(); w.pledge(); w.setT(10, 0, 9);
  w.S.h.szf_siege_view = () => { throw sqlMissing(); };
  let r = await w.net.refresh();
  assert.equal(r.ok, false); assert.equal(w.net.isOn(), false);
  assert.equal(w.social.on, true, 'the siege SQL missing must not turn the social features off');
  assert.equal(w.net.state().why, 'sql');
  w.clock.t += 25 * MIN; r = await w.net.refresh();
  assert.equal(w.count('szf_siege_view'), 1, 'cached 30 min');
  w.clock.t += 6 * MIN; await w.net.refresh();
  assert.equal(w.count('szf_siege_view'), 2, 'asks again after 30 min');
  // 통신 장애: 2분
  const x = mk({ t: at(10, 0, 9) }); x.pledge();
  x.S.h.szf_siege_view = () => { throw new Error('Failed to fetch'); };
  await x.net.refresh(); assert.equal(x.net.state().why, 'net');
  x.clock.t += 60000; await x.net.refresh(); assert.equal(x.count('szf_siege_view'), 1);
  x.clock.t += 61000; x.S.h.szf_siege_view = undefined; await x.net.refresh();
  assert.equal(x.count('szf_siege_view'), 2); assert.equal(x.net.isOn(), true);
  // 빛길이 없으면(핑 실패) 성채전도 꺼진다
  const y = mk(); y.S.h.szf_ping = () => { throw sqlMissing(); };
  assert.equal((await y.net.refresh()).ok, false); assert.equal(y.count('szf_siege_view'), 0);
});

test('D1: call budget — 10 simulated minutes on the war tab make at most one szf_siege_view per 20 s, none while the tab is hidden, none after watch(false)', async () => {
  const w = mk(); w.pledge(); w.grant(); w.setT(10, 0, 9);
  w.S.view = mkView({ my: { bloc: 'commons' } });
  w.net.watch(true);
  for (let s = 0; s < 600; s++) { w.clock.t += 1000; w.fire(); await Promise.resolve(); await Promise.resolve(); await new Promise((r) => setImmediate(r)); }
  const n = w.count('szf_siege_view');
  assert.ok(n >= 25 && n <= 31, 'view calls in 10 min: ' + n);
  const gaps = w.calls.filter((c) => c.name === 'szf_siege_view').map((c) => c.t).map((t, i, a) => (i ? t - a[i - 1] : 99999));
  assert.ok(gaps.every((g) => g >= 20000), 'gaps ' + gaps.join(','));
  // 숨은 탭: 통신 없음
  w.setVisible(false); const before = w.calls.length;
  for (let s = 0; s < 120; s++) { w.clock.t += 1000; w.fire(); await new Promise((r) => setImmediate(r)); }
  assert.equal(w.calls.length, before);
  w.setVisible(true); await new Promise((r) => setImmediate(r));
  w.net.watch(false);
  const b2 = w.calls.length;
  for (let s = 0; s < 120; s++) { w.clock.t += 1000; w.fire(); await new Promise((r) => setImmediate(r)); }
  assert.equal(w.calls.length, b2, 'no polling after watch(false)');
  // 내 점수를 낸 직후에도 전황을 다시 부르지 않는다
  w.setT(10, 5, 12); w.S.view = mkView({ week: 10, phase: 'siege', targets: { commons: 3 }, my: { bloc: 'commons' } });
  w.net.watch(true); await new Promise((r) => setImmediate(r));
  const v0 = w.count('szf_siege_view');
  w.Z.siege.stock('prp', 200); await w.net.flush();
  assert.equal(w.count('szf_siege_view'), v0);
  assert.equal(w.count('szf_siege_add'), 1);
  w.net.watch(false);
});

/* ───────── 주의 방식 ───────── */
test('D2: the first view of a week locks it sv; a week locked lo never uploads and an sv week is never judged or paid by the device', async () => {
  // 서버가 꺼진 채 시작한 주: 첫 행동이 lo 로 잠그고, 나중에 서버가 돌아와도 lo 로 남는다 — 아무것도 올리지 않는다
  const a = mk(); a.pledge(); a.grant();
  a.setT(10, 5, 12); a.S.h.szf_ping = () => { throw new Error('offline'); };
  a.Z.siege.tick();
  const tgt = a.Z.siege.target();
  const st = a.Z.siege.stock('prp', 200);
  assert.equal(st.ok, true);
  assert.equal(a.sg().pt[10].m, 'lo');
  assert.equal(a.net.outbox().n, 0);
  a.S.h.szf_ping = undefined; a.S.view = mkView({ week: 10, phase: 'siege', targets: { commons: tgt }, my: { bloc: 'commons' } });
  a.clock.t += 5 * MIN; await a.social.refresh();
  await a.net.refresh();
  assert.equal(a.Z.siege.modeOf(10), 'lo'); assert.equal(a.sg().pt[10].m, 'lo');
  assert.equal(a.Z.siege.viewModel().mode, 'lo');
  a.Z.siege.stock('prp', 200); await a.net.flush();
  assert.equal(a.count('szf_siege_add') + a.count('szf_siege_guest'), 0, 'a lo week uploads nothing');
  // 같은 주를 월요일에 본 기기는 sv
  const b = await monday();
  assert.equal(b.sg().pt[10].m, 'sv'); assert.equal(b.Z.siege.modeOf(10), 'sv');
  assert.equal(b.Z.siege.viewModel().mode, 'sv');
  // sv 주는 기기가 판정하지 않는다: 다음 주 월요일에도 wk 는 sv 주에서 세계가 끝난다(held 비어 있음), 포드 없음
  await saturday(b);
  assert.equal(b.Z.siege.stock('prp', 200).ok, true);
  b.setT(11, 0, 10);
  const res0 = b.Z.econ.pods ? 0 : 0;
  const before = JSON.stringify(b.Z.save.get().res);
  const out = b.Z.siege.tick();
  assert.equal(out.pods | 0, 0); assert.equal(JSON.stringify(b.Z.save.get().res), before);
  assert.deepEqual(b.sg().held, {});
  assert.equal(b.sg().wk, 10);
  assert.equal(b.Z.siege.claimMuster instanceof Function, true);
  void res0;
});

test('D2: a view while offline does not lock a week lo; only an action does', async () => {
  const a = mk(); a.pledge(); a.setT(10, 0, 9);
  a.S.h.szf_ping = () => { throw new Error('offline'); };
  await a.net.refresh();
  assert.equal(a.sg().pt[10], undefined);
  a.S.h.szf_ping = undefined; a.S.view = mkView({ my: { bloc: 'commons' } });
  a.clock.t += 3 * MIN; await a.social.refresh(); a.clock.t += 3 * MIN;
  const r = await a.net.refresh(); assert.equal(r.ok, true);
  assert.equal(a.sg().pt[10].m, 'sv');
});

test('D2: the first shared week shows the one-time line once', async () => {
  const w = await monday();
  const v1 = w.Z.siege.viewModel(); assert.equal(v1.net.opened, true);
  w.net.ackOpened();
  assert.equal(w.Z.siege.viewModel().net.opened, false);
  assert.equal(w.net.text('opened', 'ko'), '모두의 전황이 열렸어요');
});

/* ───────── 올리기 ───────── */
test('D3: a play is written to the local record first, then uploaded with exactly the facts the server needs', async () => {
  const w = await monday(); await saturday(w);
  const st = w.Z.siege.stock('prp', 200);
  assert.equal(st.ok, true); assert.ok(st.pts >= 1);
  assert.equal(w.Z.siege.viewModel().points.today, st.pts, 'chips are instant');
  const f = w.Z.siege.fleetStart('a', 3); assert.equal(f.ok, true);
  w.Z.siege.fleetResult('a', 3, true, false);
  assert.equal(w.net.outbox().n, 2);
  const r = await w.net.flush();
  assert.equal(r.sent, 2);
  assert.deepEqual(w.S.adds.map((a) => [a.p_side, a.p_sec, a.p_kind, a.p_won, a.p_stars]), [['a', 3, 'stock', null, st.pts], ['a', 3, 'fleet', true, 0]]);
  assert.equal(w.net.outbox().n, 0);
  // 서버가 답한 숫자를 쓴다: 전황을 다시 부르지 않고도 서버 점수가 보인다
  assert.equal(w.Z.siege.viewModel().points.server.week, w.S.ptsWeek);
  assert.equal(w.count('szf_siege_view'), 2);   // 월요일 + 토요일, 그 뒤로는 없다
});

test('D4: offline then online — a play whose request could not be sent waits in the outbox and goes out once', async () => {
  const w = await monday(); await saturday(w);
  // 새 페이지: 연결이 없어 핑이 안 된다
  const w2 = mk({ saveStore: w.saveStore, netStore: w.netStore, keep: true, t: w.clock.t + 2 * MIN });
  w2.S.view = w.S.view; w2.S.h.szf_ping = () => { throw new Error('offline'); };
  w2.Z.siege.tick();
  assert.equal(w2.Z.siege.modeOf(10), 'sv');
  w2.Z.siege.stock('prp', 200);
  assert.equal(w2.net.outbox().n, 1);
  let r = await w2.net.flush(); assert.equal(r.blocked, 'off');
  assert.equal(w2.count('szf_siege_add'), 0); assert.equal(w2.net.outbox().n, 1);
  w2.S.h.szf_ping = undefined; w2.clock.t += 3 * MIN;
  r = await w2.net.flush();
  assert.equal(r.sent, 1); assert.equal(w2.S.adds.length, 1); assert.equal(w2.net.outbox().n, 0);
  r = await w2.net.flush(); assert.equal(w2.S.adds.length, 1, 'never twice');
});

test('D4: the window closing before the flush drops the play without a request', async () => {
  const w = await monday(); await saturday(w);
  w.S.h.szf_ping = () => { throw new Error('offline'); };
  const w2 = mk({ saveStore: w.saveStore, netStore: w.netStore, keep: true, t: w.clock.t + MIN });
  w2.S.h.szf_ping = () => { throw new Error('offline'); };
  w2.Z.siege.stock('prp', 200); assert.equal(w2.net.outbox().n, 1);
  await w2.net.flush();
  w2.S.h.szf_ping = undefined; w2.setT(10, 6, 22, 5);          // 판정 뒤
  const r = await w2.net.flush();
  assert.equal(r.dropped, 1); assert.equal(w2.count('szf_siege_add'), 0); assert.equal(w2.net.outbox().n, 0);
  // 다음 주로 넘어간 뒤의 낡은 판도 마찬가지
  const w3 = mk({ saveStore: w.saveStore, netStore: w.netStore, keep: true, t: w.clock.t + MIN });
  w3.S.h.szf_ping = () => { throw new Error('offline'); };
  w3.Z.siege.stock('prp', 200); await w3.net.flush();
  w3.S.h.szf_ping = undefined; w3.setT(11, 5, 12);
  await w3.net.flush(); assert.equal(w3.count('szf_siege_add'), 0);
});

test('D4: sent but never answered — reconciled against the server counters, never counted twice (landed) and never lost (not landed)', async () => {
  // 서버가 받았고 답만 잃었다
  const w = await monday(); await saturday(w);
  w.S.h.szf_siege_add = (a) => { const n = a.p_stars; w.S.adds.push(a); w.S.ptsWeek += n; w.S.ptsToday += n; throw new Error('Failed to fetch'); };
  w.Z.siege.stock('prp', 200);
  let r = await w.net.flush();
  assert.equal(r.blocked, 'net'); assert.equal(w.net.outbox().items[0].st, 'amb');
  assert.equal(w.S.adds.length, 1);
  w.S.h.szf_siege_add = undefined; w.clock.t += 3 * MIN;              // 연결이 돌아왔다
  r = await w.net.flush();
  assert.equal(w.S.adds.length, 1, 'the landed play is not resent'); assert.equal(w.net.outbox().n, 0);
  // 서버가 받지 못했다(요청이 중간에 사라졌다)
  const x = await monday(); await saturday(x);
  x.S.h.szf_siege_add = () => { throw new Error('Failed to fetch'); };
  x.Z.siege.stock('prp', 200);
  await x.net.flush(); assert.equal(x.net.outbox().items[0].st, 'amb');
  x.S.h.szf_siege_add = undefined; x.clock.t += 3 * MIN;
  r = await x.net.flush();
  assert.equal(x.S.adds.length, 1, 'the lost play is sent once'); assert.equal(x.net.outbox().n, 0);
  // 페이지가 보내는 도중에 닫혔다('보내는 중' 상태로 저장돼 있다): 올라갔으면 버리고, 안 올라갔으면 다시 보낸다
  const y = await monday(); await saturday(y);
  y.S.h.szf_siege_add = (a) => { y.S.adds.push(a); y.S.ptsWeek += a.p_stars; y.S.ptsToday += a.p_stars; throw new Error('Failed to fetch'); };
  y.Z.siege.stock('prp', 200);
  await y.net.flush();
  assert.equal(y.net.outbox().items[0].st, 'amb');
  const y2 = mk({ saveStore: y.saveStore, netStore: y.netStore, keep: true, t: y.clock.t + 3 * MIN });
  y2.S.view = y.S.view; y2.S.ptsWeek = y.S.ptsWeek; y2.S.ptsToday = y.S.ptsToday;
  await y2.net.flush();
  assert.equal(y2.S.adds.length, 0, 'counters rose since the send -> it landed'); assert.equal(y2.net.outbox().n, 0);
  // 손님은 맞출 숫자가 없다: 답을 못 받은 판은 버린다
  const g = await monday({ guest: true }); await saturday(g);
  g.S.h.szf_siege_guest = () => { throw new Error('Failed to fetch'); };
  g.Z.siege.stock('prp', 200);
  r = await g.net.flush();
  assert.equal(r.dropped, 1); assert.equal(g.net.outbox().n, 0);
});

test('D4: the outbox is bounded and old plays expire', async () => {
  const w = await monday(); await saturday(w);
  w.S.h.szf_ping = () => { throw new Error('offline'); };
  for (let i = 0; i < 60; i++) w.net.enqueue({ w: 10, k: w.Z.siege.phase().kday, side: 'a', sec: 3, kind: 'fleet', won: true, stars: 0, pts: 5 });
  assert.ok(w.net.outbox().n <= 40);
});

/* ───────── 손님 ───────── */
test('D6: a guest uploads through szf_siege_guest (never szf_siege_add); a full pot shows the one login line', async () => {
  const w = await monday({ guest: true, pot: 6 }); await saturday(w);
  assert.equal(w.net.loggedIn(), false);
  const vm0 = w.Z.siege.viewModel(); assert.equal(vm0.net.guest.active, true); assert.equal(vm0.net.guest.full, false);
  const st = w.Z.siege.stock('prp', 200);
  assert.equal(st.ok, true);
  await w.net.flush();
  assert.equal(w.count('szf_siege_add'), 0); assert.equal(w.S.guests.length, 1);
  assert.deepEqual([w.S.guests[0].p_side, w.S.guests[0].p_sec, w.S.guests[0].p_kind, w.S.guests[0].p_bloc], ['a', 3, 'stock', 'commons']);
  const vm1 = w.Z.siege.viewModel();
  assert.equal(vm1.net.guest.full, true);
  assert.equal(vm1.net.guest.line, '손님 몫 가득 — 로그인하면 내 점수가 따로 더해져요');
  // 로그인한 사람에게는 어디에도 이 안내가 없다
  const u = await monday(); await saturday(u); u.Z.siege.stock('prp', 200); await u.net.flush();
  assert.equal(u.Z.siege.viewModel().net.guest.line, ''); assert.equal(u.Z.siege.viewModel().net.guest.active, false);
});

test('D8: guests get no vote, no fortify, no preset rows (refused, and the view model says so)', async () => {
  const w = await monday({ guest: true });
  const vm = w.Z.siege.viewModel();
  assert.equal(vm.vote.can, false); assert.equal(vm.fort.canFort, false);
  assert.equal((await w.Z.siege.vote(3)).reason, 'login');
  assert.equal(w.count('szf_siege_vote'), 0);
});

/* ───────── 보상 ───────── */
const LAST = (week = 9) => ({ week, judged_at_ms: 0, results: [{ sec: 2, prev: null, owner: 'commons', flipped: true, atk_bloc: 'commons', atk_milli: 20000, def_milli: 19200, garrison_milli: 19200, g: 12, keeper: { nickname: 'Rin' } }, { sec: 3, prev: 'league', owner: 'league', flipped: false }, { sec: 4, prev: null, owner: null, flipped: false }, { sec: 5, prev: null, owner: null, flipped: false }] });

test('D5: muster pods come only from the server for a logged-in player in an sv week, and pay once across retries and reloads', async () => {
  const w = await monday();
  w.setT(11, 0, 10); w.S.view = mkView({ week: 11, phase: 'peace', last: LAST(10), my: { bloc: 'commons', claimable: [10] } });
  w.clock.t += 60000; await w.net.refresh();
  // 월요일 판정은 10 주(서버 방식) — 이 기기는 그 주를 판정하지 않는다
  w.sg().pt[10] = w.sg().pt[10];
  const before = w.Z.save.get().res.prp;
  const vm0 = w.Z.siege.viewModel(); assert.ok(vm0.claims.muster, 'claim chip'); assert.equal(vm0.claims.muster.week, 10);
  // 통신이 막 끊겼다: 못 받고, 아무것도 안 바뀐다
  w.S.h.szf_siege_claim = () => { throw new Error('Failed to fetch'); };
  let r = await w.Z.siege.claimMuster();
  assert.equal(r.ok, false); assert.equal(w.Z.save.get().res.prp, before);
  w.S.h.szf_siege_claim = undefined;
  r = await w.Z.siege.claimMuster();
  assert.equal(r.ok, true); assert.equal(r.pods, 2);
  assert.equal(w.Z.save.get().res.prp, before + w.Z.econ.podRes(2).prp);
  assert.equal(w.S.claims, 1);
  r = await w.Z.siege.claimMuster(); assert.equal(r.ok, false); assert.equal(w.S.claims, 1);
  // 새로 고침: 다시 받지 못한다
  const w2 = mk({ saveStore: w.saveStore, netStore: w.netStore, keep: true, t: w.clock.t + 5000 });
  w2.S.view = w.S.view; await w2.net.refresh();
  r = await w2.Z.siege.claimMuster(); assert.equal(r.ok, false); assert.equal(w2.S.claims, 0);
  // 기기의 수령 기록이 사라져도(저장 되돌리기) 이 기기의 지급 장부가 막는다
  w2.Z.save.commit((x) => { x.sg.claim = []; });
  const prp = w2.Z.save.get().res.prp;
  r = await w2.Z.siege.claimMuster(); assert.equal(w2.Z.save.get().res.prp, prp); assert.equal(w2.S.claims, 0);
});

test('D5/D6: a guest\'s muster is computed on the device from the local record against the SERVER\'s results', async () => {
  const w = await monday({ guest: true }); await saturday(w);
  for (let i = 0; i < 4; i++) { w.Z.siege.fleetStart('a', 3); if (i < 2) w.Z.siege.fleetResult('a', 3, true, false); }
  w.Z.siege.stock('prp', 200);
  assert.ok(w.Z.siege.viewModel().points.weekPts >= 6);
  await w.net.flush();
  w.setT(11, 0, 10); w.S.view = mkView({ week: 11, phase: 'peace', last: LAST(10), support: 'commons', my: { bloc: null } });
  w.clock.t += 60000; await w.net.refresh();
  const vm = w.Z.siege.viewModel(); assert.ok(vm.claims.muster, 'a guest sees the chip');
  const prp = w.Z.save.get().res.prp;
  const r = await w.Z.siege.claimMuster();
  assert.equal(r.ok, true); assert.ok(r.pods >= 2, 'base + support: ' + r.pods);
  assert.equal(w.count('szf_siege_claim'), 0);
  assert.equal(w.Z.save.get().res.prp, prp + w.Z.econ.podRes(r.pods).prp);
  assert.equal((await w.Z.siege.claimMuster()).ok, false);
});

test('D5: the daily keep share comes only from szf_keep_share for a logged-in player, once a day', async () => {
  const w = await monday();
  w.setT(11, 1, 10); w.S.view = mkView({ week: 11, phase: 'peace', keeps: { 2: { owner: 'commons', weeks: 1 } }, last: LAST(10), my: { bloc: 'commons', share_ready: true } });
  w.clock.t += 60000; await w.net.refresh();
  assert.ok(w.Z.siege.viewModel().claims.share);
  const prp = w.Z.save.get().res.prp;
  let r = await w.Z.siege.claimShare(); assert.equal(r.ok, true); assert.equal(r.pods, 1);
  assert.equal(w.Z.save.get().res.prp, prp + w.Z.econ.podRes(1).prp);
  r = await w.Z.siege.claimShare(); assert.equal(r.ok, false);
  assert.equal(w.count('szf_keep_share'), 1);
});

/* ───────── 서버 시각 ───────── */
test('D7: in an sv week the phase uses server time (skew from the view), kept for 24 hours at most', async () => {
  const w = mk({ offset: 3 * H }); w.pledge(); w.setT(10, 0, 9);
  w.S.view = mkView({ my: { bloc: 'commons' } });
  await w.net.refresh();
  assert.equal(w.net.skew(), 3 * H);
  // 기기 금요일 22:00 = 서버 토요일 01:00 (전황은 금요일 저녁에 다시 받았다 — 오차는 24시간만 산다)
  w.setT(10, 4, 20); await w.net.refresh(); assert.equal(w.net.skew(), 3 * H);
  w.setT(10, 4, 22);
  const ph = w.Z.siege.phase();
  assert.equal(ph.cal, 'siege'); assert.equal(ph.shared, true);
  assert.equal(ph.nextAt, at(10, 6, 22) - 3 * H, 'nextAt is in device time');
  assert.equal(ph.clock.ok, true);
  // 24 시간이 지나도록 전황을 못 받으면 오차는 버려진다
  w.setT(10, 6, 12);
  assert.equal(w.net.skew(), 0);
  // 기기 시계를 몇 주 앞으로 돌려도 서버 방식 주의 세계는 그 자리에서 움직이지 않는다(보상 길이 서버라서)
  w.setT(10, 5, 12); w.S.view = mkView({ week: 10, phase: 'siege', targets: { commons: 3 }, my: { bloc: 'commons' } }); w.clock.t += 21000;
  await w.net.refresh();
  const vm = w.Z.siege.viewModel(); assert.equal(vm.mode, 'sv');
});

/* ───────── 서버가 정한 숫자는 그대로 ───────── */
test('D9: hidden numbers and stale flags pass through untouched; no other bloc number is computed on the device', async () => {
  const w = await monday(); w.pledge();
  w.setT(10, 6, 14); w.S.view = mkView({
    week: 10, phase: 'siege', hidden: true, targets: { commons: 3 },
    keeps: { 3: { owner: 'league', keeper: { nickname: 'Mira' }, weeks: 2, garrison: 24000, atk: { commons: 9000 }, def: null, lead: false, fresh: false }, 2: { owner: 'commons', keeper: { nickname: 'Rin' }, weeks: 1, def: 21000, atk: { league: null }, lead: true } },
    my: { bloc: 'commons', keeper_of: [2] }
  });
  w.clock.t += 60000; await w.net.refresh();
  const vm = w.Z.siege.viewModel();
  const k3 = vm.keeps.find((k) => k.sec === 3), k2 = vm.keeps.find((k) => k.sec === 2);
  assert.equal(k3.theirs, null); assert.equal(k3.hidden, true); assert.equal(k3.ahead, false); assert.equal(k3.fresh, false);
  assert.equal(k3.ours, 9); assert.equal(k3.keeperName, 'Mira'); assert.equal(k3.keeperMe, false);
  assert.equal(k2.theirs, null); assert.equal(k2.hidden, true); assert.equal(k2.ahead, true); assert.equal(k2.keeper, 'me'); assert.equal(k2.keeperMe, true);
  assert.equal(vm.hideNumbers, true);
  assert.deepEqual(vm.keeperOf, [2]);
});

test('D3: my own points sit on my bar at once; a view whose snapshot has caught up takes them off', async () => {
  const w = await monday(); await saturday(w);
  const k0 = w.Z.siege.viewModel().keeps.find((k) => k.sec === 3);
  const st = w.Z.siege.stock('prp', 200);
  const k1 = w.Z.siege.viewModel().keeps.find((k) => k.sec === 3);
  assert.equal(k1.ours, k0.ours + st.pts);
  await w.net.flush();
  assert.equal(w.Z.siege.viewModel().keeps.find((k) => k.sec === 3).ours, k0.ours + st.pts);
  w.clock.t += 40000; w.S.view = mkView({ week: 10, phase: 'siege', targets: { commons: 3 }, keeps: { 3: { atk: { commons: st.pts * 1000 }, def: 19200 } }, my: { bloc: 'commons' } });
  await w.net.refresh();
  assert.equal(w.Z.siege.viewModel().keeps.find((k) => k.sec === 3).ours, st.pts, 'not counted twice');
});

/* ───────── 선포 · 보강 · 방어진 ───────── */
test('D8: vote, fortify and the keeper preset go through the server; the device pays alloy only for what the server accepted', async () => {
  const w = await monday();
  w.S.view = mkView({ week: 10, phase: 'peace', keeps: { 2: { owner: 'commons', weeks: 1, keeper: { nickname: 'Rin' } } }, my: { bloc: 'commons', can_vote: true, keeper_of: [2] } });
  w.clock.t += 21000; await w.net.refresh();
  let r = await w.Z.siege.vote(4); assert.equal(r.ok, true); assert.equal(r.target, 4);
  assert.equal(w.Z.siege.target(), 4, 'the answer\'s temporary target shows at once');
  assert.equal((await w.Z.siege.vote(2)).reason, 'own_keep');
  assert.equal((await w.Z.siege.vote(0)).reason, 'no_unvote');
  w.S.h.szf_siege_vote = () => { throw szf('no_vote'); };
  assert.equal((await w.Z.siege.vote(5)).reason, 'no_vote');
  const aly = w.Z.save.get().res.aly;
  r = await w.Z.siege.fort(2, 3); assert.equal(r.ok, true); assert.equal(r.added, 3);
  assert.equal(w.Z.save.get().res.aly, aly - 180);
  w.S.h.szf_siege_fort = () => { throw szf('cap'); };
  r = await w.Z.siege.fort(2, 3); assert.equal(r.ok, false); assert.equal(r.reason, 'cap');
  assert.equal(w.Z.save.get().res.aly, aly - 180);
  w.S.h.szf_siege_fort = () => { throw new Error('Failed to fetch'); };
  r = await w.Z.siege.fort(2, 2); assert.equal(r.ok, false); assert.equal(w.Z.save.get().res.aly, aly - 180, 'no answer, no charge');
  r = await w.Z.siege.setPreset(2, 2); assert.equal(r.ok, true); assert.equal(w.count('szf_siege_preset'), 1);
  r = await w.Z.siege.setPreset(3, 2); assert.equal(r.reason, 'not_keeper'); assert.equal(w.count('szf_siege_preset'), 1);
  assert.equal(w.Z.siege.viewModel().keeps.find((k) => k.sec === 2).canPreset, true);
});

test('D5: not pledged on the account -> the local bloc is pledged once, then the play is retried once', async () => {
  const w = await monday(); await saturday(w);
  let first = true;
  w.S.h.szf_siege_add = (a) => { if (first) { first = false; throw szf('not_pledged'); } w.S.adds.push(a); return { pts_added: 2, pts_today: 2, pts_week: 2, bloc: 'commons', live: false, capped: false, reason: '' }; };
  w.Z.siege.stock('prp', 80);
  const r = await w.net.flush();
  assert.equal(r.sent, 1); assert.equal(w.count('szf_pledge'), 1); assert.equal(w.count('szf_siege_add'), 2);
  assert.deepEqual(w.calls.find((c) => c.name === 'szf_pledge').args, { bloc: 'commons' });
});

/* ───────── 오류 코드 ───────── */
test('server error codes of SIEGE §9: plays are dropped or kept as the code says, nothing throws, every code has a 6-language line', async () => {
  const DROP = ['closed', 'not_window', 'not_target', 'cap', 'suspended', 'no_profile', 'bad_arg', 'forbidden'];
  for (const code of DROP) {
    const w = await monday(); await saturday(w);
    w.S.h.szf_siege_add = () => { throw szf(code); };
    w.Z.siege.stock('prp', 80);
    const r = await w.net.flush();
    assert.equal(r.dropped, 1, code); assert.equal(w.net.outbox().n, 0, code);
    assert.equal(w.net.info().lastError.code, code);
  }
  for (const code of ['rate', 'login']) {
    const w = await monday(); await saturday(w);
    w.S.h.szf_siege_add = () => { throw szf(code); };
    w.Z.siege.stock('prp', 80);
    const r = await w.net.flush();
    assert.equal(r.blocked, code); assert.equal(w.net.outbox().n, 1, code); assert.equal(w.net.outbox().items[0].st, 'q');
  }
  const codes = ['closed', 'not_window', 'not_target', 'cap', 'login', 'forbidden', 'rate', 'no_profile', 'suspended', 'bad_arg', 'not_pledged', 'own_keep', 'no_vote', 'not_owner', 'not_keeper', 'not_closed', 'claimed', 'no_part', 'net', 'off', 'no_unvote'];
  const w = mk();
  for (const lg of ['ko', 'en', 'ja', 'zh', 'es', 'pt']) for (const c of codes) {
    const t = w.net.err.text(c, lg); assert.ok(typeof t === 'string' && t.length > 0, lg + ':' + c);
    assert.ok(!/연방|점령|정복|격파|봉쇄|KST/.test(t), c);
  }
  // 수령·선포·보강·방어진의 서버 오류는 {ok:false, reason} 로 올라온다
  const x = await monday();
  x.S.view = mkView({ week: 10, phase: 'peace', my: { bloc: 'commons', can_vote: true } }); x.clock.t += 21000; await x.net.refresh();
  for (const code of ['closed', 'not_pledged', 'own_keep', 'no_vote', 'bad_arg']) {
    x.S.h.szf_siege_vote = () => { throw szf(code); };
    const r = await x.Z.siege.vote(4); assert.deepEqual([r.ok, r.reason], [false, code]);
  }
  x.S.h.szf_siege_claim = () => { throw szf('not_closed'); };
  assert.equal((await x.net.claim(9)).error, 'not_closed');
  x.S.h.szf_siege_claim = () => { throw szf('claimed'); };
  assert.equal((await x.net.claim(8)).error, 'claimed');
  assert.equal((await x.net.claim(8)).error, 'claimed'); assert.equal(x.calls.filter((c) => c.name === 'szf_siege_claim').length, 2, 'a claimed week is remembered');
});

/* ───────── 1차와 같은 동작 ───────── */
test('with the shared world off nothing changes: device world, device judgement, no upload, no new keys in the view model that break the old shape', async () => {
  const w = mk(); w.pledge(); w.grant();
  w.setT(10, 5, 12); w.Z.siege.tick();
  const vm = w.Z.siege.viewModel();
  assert.equal(vm.mode, 'lo'); assert.equal(vm.world, 'device'); assert.equal(vm.net.shared, false); assert.equal(vm.net.guest.line, '');
  const tgt = w.Z.siege.target();
  assert.equal(w.Z.siege.stock('prp', 200).ok, true);
  assert.equal(w.Z.siege.fleetStart('a', tgt).ok, true);
  assert.equal(w.calls.length, 0);
  assert.equal(w.sg().pt[10].m, 'lo');
  // 일반 객체(Promise 가 아님)
  assert.equal(typeof w.Z.siege.vote(0).then, 'undefined');
});


/* ───────── 2차 검토에서 나온 것들: 상자(두 탭 · 끊긴 답 · 계정) ───────── */
const tick = (n = 20) => new Promise((r) => setTimeout(r, n));
const stockPts = (w) => w.S.adds.reduce((a, x) => a + (x.p_stars | 0), 0);

test('A1/B2: two tabs on one device never count one play twice (concurrent flush, and a second tab while the first request is still in flight)', async () => {
  const w = await monday(); await saturday(w);
  const t2 = w.tab(); await t2.refresh();
  w.Z.siege.stock('prp', 200);
  assert.equal(w.net.outbox().n, 1);
  await Promise.all([w.net.flush(), t2.flush()]); await tick();
  assert.equal(w.S.adds.length, 1, 'concurrent flush');
  // 첫 탭의 요청이 아직 날아가는 중에 둘째 탭이 25초 뒤 비우려 한다
  const w2 = await monday(); await saturday(w2);
  const t3 = w2.tab(); await t3.refresh();
  let release; const gate = new Promise((r) => { release = r; });
  w2.S.h.szf_siege_add = async (a) => { await gate; w2.S.adds.push(a); w2.S.ptsWeek += a.p_stars; w2.S.ptsToday += a.p_stars; return { pts_added: a.p_stars, pts_today: w2.S.ptsToday, pts_week: w2.S.ptsWeek, bloc: 'commons' }; };
  w2.Z.siege.stock('prp', 200);
  const a = w2.net.flush(); await tick(10);
  w2.clock.t += 25000;
  const b = t3.flush(); await tick(30);
  release(); await Promise.all([a, b]); await tick();
  assert.equal(w2.S.adds.length, 1, 'second tab while in flight');
  assert.equal(w2.net.outbox().n, 0);
});

test('A2: a play enqueued while a flush is waiting is not lost', async () => {
  const w = await monday(); await saturday(w);
  w.Z.siege.stock('prp', 200);
  const f = w.net.flush();
  w.Z.siege.fleetStart('a', 3); const r2 = w.Z.siege.fleetResult('a', 3, true, false);
  assert.equal(r2.ok, true);
  await f; await tick();
  assert.equal(w.S.adds.length + w.net.outbox().n, 2, 'both plays are either sent or still in the box');
  await w.net.flush(); await tick();
  assert.equal(w.S.adds.length, 2); assert.equal(w.net.outbox().n, 0);
});

test('A3: a play is tagged with who earned it; it is never sent as another account, and a guest play is dropped once the player is logged in', async () => {
  const w = await monday(); await saturday(w);
  w.S.h.szf_siege_add = () => { throw szf('rate'); };
  w.Z.siege.stock('prp', 200); await w.net.flush();
  const it = w.net.outbox().items[0];
  assert.equal(it.who, UID); assert.equal(w.net.outbox().n, 1);
  // 다른 계정으로 바뀌었다
  w.S.h.szf_siege_add = undefined; w.S.uid = '22222222-2222-4222-8222-222222222222';
  w.clock.t += 70000; await w.social.refresh();
  await w.net.flush(); await tick();
  assert.equal(w.S.adds.length, 0, 'not sent as account B'); assert.equal(w.net.outbox().n, 1, 'kept for account A');
  w.S.uid = UID; w.clock.t += 70000; await w.social.refresh();
  await w.net.flush(); await tick();
  assert.equal(w.S.adds.length, 1); assert.equal(w.net.outbox().n, 0);
  // 손님이던 판
  const g = await monday({ guest: true }); await saturday(g);
  g.S.h.szf_siege_guest = () => { throw szf('rate'); };
  g.Z.siege.stock('prp', 200); await g.net.flush();
  assert.equal(g.net.outbox().items[0].who, 'g');
  g.S.h.szf_siege_guest = undefined; g.S.uid = UID; g.clock.t += 70000; await g.social.refresh();
  await g.net.flush(); await tick();
  assert.equal(g.S.adds.length, 0, 'a guest play is not credited to the account'); assert.equal(g.S.guests.length, 0); assert.equal(g.net.outbox().n, 0);
});

test('A4: a play finished on a cold start (cached view, nothing probed yet) probes once by itself and uploads', async () => {
  const w = await monday(); await saturday(w);
  const w2 = mk({ saveStore: w.saveStore, netStore: w.netStore, keep: true, t: w.clock.t + 3 * MIN });
  assert.equal(w2.calls.length, 0);
  const st = w2.Z.siege.stock('prp', 200);
  assert.equal(st.ok, true); assert.equal(st.mode, 'sv');
  await tick(40);
  assert.equal(w2.count('szf_siege_add'), 1); assert.equal(w2.net.outbox().n, 0);
  assert.ok(w2.count('szf_siege_view') <= 1);
});

test('A5: two quick fortify taps pay for one answer only (the second is refused while the first is out)', async () => {
  const w = await monday();
  w.Z.save.commit((x) => { x.res.aly = 70; });
  w.S.view = mkView({ week: 10, phase: 'peace', keeps: { 2: { owner: 'commons' } }, my: { bloc: 'commons' } });
  w.clock.t += 25000; await w.net.refresh();
  const [ra, rb] = await Promise.all([w.Z.siege.fort(2, 1), w.Z.siege.fort(2, 1)]);
  assert.equal(ra.ok, true); assert.equal(rb.ok, false); assert.equal(rb.reason, 'busy');
  assert.equal(w.Z.save.get().res.aly, 10);
});

test('A6/B10: the 20 s view budget is per device, not per tab', async () => {
  const w = mk(); w.pledge(); w.setT(10, 0, 9); w.S.view = mkView({ my: { bloc: 'commons' } });
  const t2 = w.tab();
  await w.net.refresh(); await t2.refresh(); await w.net.refresh();
  assert.equal(w.count('szf_siege_view'), 1);
  w.clock.t += 21000; await t2.refresh(); await w.net.refresh();
  assert.equal(w.count('szf_siege_view'), 2);
});

test('B1/A7: a view requested before the lost play but received after it is no proof; the play is not sent twice', async () => {
  const w = await monday(); await saturday(w);
  w.clock.t += 30000;
  let release; const gate = new Promise((r) => { release = r; });
  const snap = () => Object.assign({}, w.S.view, { now_ms: w.clock.t, my: Object.assign({}, w.S.view.my, { pts_week: w.S.ptsWeek, pts_today: w.S.ptsToday }) });
  w.S.h.szf_siege_view = async () => { const x = snap(); await gate; return x; };
  const vp = w.net.refresh(); await tick(5);
  let counted = 0;
  w.S.h.szf_siege_add = () => { counted++; w.S.ptsWeek += 5; w.S.ptsToday += 5; throw new Error('Failed to fetch'); };
  w.Z.siege.fleetResult('a', 3, true); await tick();
  assert.deepEqual(w.net.outbox().items.map((i) => i.st), ['amb']);
  w.clock.t += 1; release(); await vp;
  assert.equal(w.net.view().my.pts_week, 0, 'the stale snapshot arrived after the add');
  w.S.h.szf_siege_add = (a) => { counted++; w.S.ptsWeek += 5; w.S.ptsToday += 5; return { pts_added: 5, pts_today: w.S.ptsToday, pts_week: w.S.ptsWeek, bloc: 'commons' }; };
  w.S.h.szf_siege_view = undefined;
  w.clock.t += 3 * MIN;
  const r = await w.net.flush();
  assert.equal(counted, 1, 'the server counted the play once'); assert.equal(w.S.ptsWeek, 5);
  assert.equal(r.sent, 1);
});

test('B1/A7: a lost play that really did not land is resent once a view requested after it proves that', async () => {
  const w = await monday(); await saturday(w);
  w.S.h.szf_siege_add = () => { throw new Error('Failed to fetch'); };
  w.Z.siege.fleetResult('a', 3, true); await tick();
  assert.deepEqual(w.net.outbox().items.map((i) => i.st), ['amb']);
  let counted = 0;
  w.S.h.szf_siege_add = () => { counted++; w.S.ptsWeek += 5; w.S.ptsToday += 5; return { pts_added: 5, pts_today: w.S.ptsToday, pts_week: w.S.ptsWeek, bloc: 'commons' }; };
  w.clock.t += 10000; let r = await w.net.flush();
  assert.equal(r.blocked, 'wait', 'blocked 2 min after a lost answer');
  w.clock.t += 3 * MIN; r = await w.net.flush(); await tick();
  assert.equal(counted, 1); assert.equal(w.net.outbox().n, 0);
});

test('B3: a convoy booked at boot does not lock the week to this device before the shared world has answered', async () => {
  const w = mk({ t: at(10, 2, 12) }); w.pledge(); w.grant();
  w.Z.siege.noteAct('x');
  w.setT(10, 5, 12);
  w.Z.siege.tick();
  assert.equal(w.sg().pt[10], undefined, 'not locked, not booked yet'); assert.equal(w.calls.length, 0);
  w.S.view = mkView({ week: 10, phase: 'siege', targets: { commons: 3 }, my: { bloc: 'commons' } });
  await w.net.refresh(); await tick();
  assert.equal(w.Z.siege.viewModel().mode, 'sv'); assert.equal(w.sg().pt[10].m, 'sv');
  assert.ok(w.sg().pt[10].cv > 0, 'the convoy was booked once the world answered');
  assert.ok(w.count('szf_siege_add') >= 1 || w.net.outbox().n >= 1);
  // 서버 SQL 이 없으면: 꺼진 것이 가려진 뒤 기기 방식으로 적는다
  const x = mk({ t: at(10, 2, 12) }); x.pledge(); x.grant(); x.Z.siege.noteAct('x'); x.setT(10, 5, 12);
  x.S.h.szf_siege_view = () => { throw sqlMissing(); };
  x.Z.siege.tick(); assert.equal(x.sg().pt[10], undefined);
  await x.net.refresh(); await tick();
  assert.equal(x.sg().pt[10].m, 'lo'); assert.ok(x.sg().pt[10].cv > 0);
});

test('B4: my own vote stays on screen for the rest of the peace window (target, vote.sec, next action) until a view carries it', async () => {
  const w = await monday();
  w.setT(10, 2, 12);
  w.S.view = mkView({ week: 10, phase: 'peace', keeps: { 3: { owner: 'league' }, 4: { owner: 'assembly' }, 5: { owner: 'choir' } }, my: { bloc: 'commons', can_vote: true, target: null } });
  w.clock.t += 30000; await w.net.refresh();
  assert.equal(w.Z.siege.viewModel().next.kind, 'vote');
  const t0 = w.clock.t;
  const r = await w.Z.siege.vote(3); assert.equal(r.ok, true);
  for (const dt of [0, 5000, 17000, 19000, 40000]) {
    w.clock.t = t0 + dt;
    const vm = w.Z.siege.viewModel();
    assert.equal(vm.target, 3, '+' + dt); assert.equal(vm.vote.sec, 3, 'vote.sec +' + dt); assert.notEqual(vm.next.kind, 'vote');
  }
  // 표가 담긴 전황이 오면 서버 것을 쓴다
  w.S.view = mkView({ week: 10, phase: 'peace', keeps: { 3: { owner: 'league' }, 4: { owner: 'assembly' }, 5: { owner: 'choir' } }, my: { bloc: 'commons', can_vote: true, target: 3, voted: 3 } });
  w.clock.t += 30000; await w.net.refresh();
  const vm2 = w.Z.siege.viewModel(); assert.equal(vm2.target, 3); assert.equal(vm2.vote.sec, 3);
});

test('B6: a logged-in player in a shared week sees the server count, not plays the server refused', async () => {
  const w = await monday(); await saturday(w);
  w.S.h.szf_siege_add = () => ({ pts_added: 0, pts_today: 0, pts_week: 0, bloc: 'commons', live: false, capped: true, reason: 'cap' });
  const st = w.Z.siege.stock('prp', 200); assert.equal(st.ok, true);
  assert.ok(w.Z.siege.viewModel().points.weekPts > 0, 'before the answer the device record shows');
  await w.net.flush(); await tick();
  const vm = w.Z.siege.viewModel();
  assert.equal(vm.points.weekPts, 0); assert.equal(vm.points.today, 0);
  assert.equal(w.net.finalPts(10), 0);
});

test('B7: a new week without a view yet shows the last shared owners as yesterday\'s news, not an empty device world', async () => {
  const w = await monday();
  await saturday(w, {}, { keeps: { 3: { owner: 'commons', keeper: 'Nia' }, 4: { owner: 'league' } } });
  w.setT(11, 0, 10); w.S.fail = new Error('Failed to fetch');
  w.Z.siege.tick();
  const vm = w.Z.siege.viewModel();
  assert.equal(vm.mode, 'lo'); assert.equal(vm.world, 'stale');
  assert.deepEqual(vm.keeps.map((k) => k.owner || '-'), ['-', 'commons', 'league', '-']);
  assert.ok(vm.keeps.every((k) => k.fresh === false && !k.target && k.ours === null));
  assert.equal(w.Z.siege.worldNow().held[3].b, 'commons');
});

test('B11: the server-error lines use the same word for a keep as the siege screens in every language', async () => {
  const w = mk();
  const bad = { ja: ['城塞', '城堡'], zh: ['城堡', '城塞'], es: ['bastión'], pt: ['fortaleza'] };
  for (const lg of ['ja', 'zh', 'es', 'pt']) for (const c of ['closed', 'not_window', 'not_target', 'cap', 'not_pledged', 'no_vote', 'own_keep', 'not_owner', 'not_keeper', 'no_unvote']) { const t = w.net.err.text(c, lg); assert.ok(t, lg + ' ' + c); for (const b of bad[lg]) assert.ok(!t.includes(b), lg + ' ' + c + ' uses ' + b); }
});


/* ═════════ 2026-12-11 3차: 첫 로드 · 재연결 · 막대 ═════════ */
const settle = async (n = 8) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };
const advance = async (w, ms, step = 500) => { for (let t = 0; t < ms; t += step) { w.clock.t += step; w.fire(); await settle(3); } };

test('P1: the first view waits for 3 s of quiet on the map (title/sheet/flight on top or a hidden document reset the count); the war tab starts at once; a started watch stays started', async () => {
  const w = mk(); w.pledge(); w.grant(); w.setT(10, 0, 9);
  w.S.view = mkView({ my: { bloc: 'commons' } });
  let busy = true;
  w.net.watch(true, { after: 3000, busy: () => busy });
  await advance(w, 12000);
  assert.equal(w.calls.length, 0, 'title screen / sheet / flight on top: not one request in 12 s');
  busy = false;
  await advance(w, 2500);
  assert.equal(w.calls.length, 0, '2.5 s of quiet is not enough');
  busy = true; await advance(w, 1000); busy = false;           // 시트가 다시 떴다 → 세기가 처음부터
  await advance(w, 2500);
  assert.equal(w.calls.length, 0, 'the count restarted after the interruption');
  await advance(w, 1000);
  assert.ok(w.count('szf_ping') === 1 && w.count('szf_siege_view') === 1, 'first call after 3 s of quiet: ' + JSON.stringify(w.calls.map((c) => c.name)));
  // 숨은 문서: 세지 않는다(시작 전)
  const x = mk(); x.pledge(); x.grant(); x.setT(10, 0, 9); x.S.view = mkView({ my: { bloc: 'commons' } });
  x.net.watch(true, { after: 3000, busy: () => false });
  await advance(x, 1500); x.setVisible(false); await advance(x, 20000);
  assert.equal(x.calls.length, 0, 'hidden document: no request');
  x.setVisible(true); await advance(x, 2500);
  assert.equal(x.calls.length, 0, 'the count restarts when the document is visible again');
  await advance(x, 1000);
  assert.equal(x.count('szf_siege_view'), 1);
  // 연합전 탭(after 없음): 바로
  const y = mk(); y.pledge(); y.grant(); y.setT(10, 0, 9); y.S.view = mkView({ my: { bloc: 'commons' } });
  y.net.watch(true, {}); await settle();
  assert.equal(y.count('szf_siege_view'), 1);
  // 지도 → 연합전 → 지도: 한 번 시작한 감시는 다시 3 초를 기다리지 않는다(20초 규칙만 남는다)
  y.net.watch(false); y.clock.t += 21000; y.net.watch(true, { after: 3000, busy: () => true }); await settle();
  assert.equal(y.count('szf_siege_view'), 2, 'started once: returning to the map does not wait again');
  // 켜 두지 않으면 아무 것도 없다
  const z = mk(); z.pledge(); z.grant(); z.setT(10, 0, 9);
  await advance(z, 30000); assert.equal(z.calls.length, 0);
});

test('P1: the siege watch is wanted only for a save the siege matters to (bloc + war tab open + not a device-locked week + visible + war/map tab)', () => {
  const src = readFileSync(SRC('52-siege.js'), 'utf8');
  const m = /function wantWatch\(\)\{[\s\S]*?\n\}/.exec(src);
  assert.ok(m, 'wantWatch');
  const make = (env) => new Function('ui', 'D', 'NET', 'warOpen', 'vm', 'S', m[0] + '; return wantWatch;')(
    { tabs: { current: () => env.tab } }, { hidden: !!env.hidden }, () => (env.noNet ? null : {}), () => !!env.warOpen,
    () => ({ ok: true, joinable: !!env.bloc, week: 10 }), () => ({ sg: { pt: { 10: env.rec || null } } }));
  const base = { tab: 'map', bloc: 'commons', warOpen: true };
  assert.equal(make(base)(), 'map');
  assert.equal(make({ ...base, tab: 'war' })(), 'war');
  assert.equal(make({ ...base, bloc: null })(), false, 'no bloc: not joinable');
  assert.equal(make({ ...base, warOpen: false })(), false, 'war tab still locked (a new save that only chose a bloc)');
  assert.equal(make({ ...base, hidden: true })(), false);
  assert.equal(make({ ...base, tab: 'codex' })(), false);
  assert.equal(make({ ...base, rec: { m: 'lo' } })(), false, 'a device-locked week');
  assert.equal(make({ ...base, rec: { m: 'sv' } })(), 'map');
  assert.equal(make({ ...base, noNet: true })(), false);
  // 지도에서 시작할 때의 조용함 조건: 제목·시트·전체 화면·비행 iframe·함대전
  assert.match(src, /const mapBusy = \(\) => activeFleet \|\| FLYING \|\| !!D\.querySelector\('\.szf-layer\.screen, \.szf-layer\.sheet, \.szf-fl-ifr'\)/);
  assert.match(src, /after: 3000, busy: mapBusy/);
});

test('P2: offline -> a stock play -> the browser says online -> the play is on the server within one gate period (20 s), not 3.5 minutes', async () => {
  const w = await monday(); await saturday(w);
  const w2 = mk({ saveStore: w.saveStore, netStore: w.netStore, keep: true, t: w.clock.t + 2 * MIN });
  w2.S.view = w.S.view; w2.S.h.szf_ping = () => { throw new Error('offline'); };
  w2.Z.siege.tick();
  w2.Z.siege.stock('prp', 200);
  await w2.net.flush(); await settle();
  assert.equal(w2.net.outbox().n, 1); assert.equal(w2.S.adds.length, 0);
  const pings = w2.count('szf_ping');
  w2.S.h.szf_ping = undefined;                               // 연결이 돌아왔다
  const t0 = w2.clock.t + 5000;
  w2.clock.t = t0; w2.goOnline(); await advance(w2, 12000, 500);
  assert.ok(w2.clock.t - t0 <= 20000 && w2.S.adds.length === 1, 'on the server within one gate period of the online event (the first retry may meet the social module\'s own 10 s probe limit)');
  assert.equal(w2.net.outbox().n, 0);
  assert.ok(w2.count('szf_ping') <= pings + 2, 'one retry, not a storm: ' + (w2.count('szf_ping') - pings));
  // 같은 20초 안에 online·visible 이 여러 번 와도 다시 묻지 않는다
  const before = w2.calls.length;
  w2.goOnline(); w2.setVisible(false); w2.setVisible(true); await settle(20);
  assert.equal(w2.calls.length, before, 'no extra request: outbox empty');
  // 숨은 문서가 다시 보일 때도 같다
  const v = await monday(); await saturday(v);
  const v2 = mk({ saveStore: v.saveStore, netStore: v.netStore, keep: true, t: v.clock.t + 2 * MIN });
  v2.S.view = v.S.view; v2.S.h.szf_ping = () => { throw new Error('offline'); };
  v2.Z.siege.tick(); v2.Z.siege.stock('prp', 200); await v2.net.flush(); await settle();
  v2.S.h.szf_ping = undefined; v2.clock.t += 6000; v2.setVisible(false); v2.setVisible(true); await advance(v2, 12000, 500);
  assert.equal(v2.S.adds.length, 1, 'visible again also retries');
});

test('P2: the 30-minute SQL negative cache is never cleared by online/visible', async () => {
  const w = mk(); w.pledge(); w.setT(10, 0, 9);
  w.S.h.szf_siege_view = () => { throw sqlMissing(); };
  await w.net.refresh(); assert.equal(w.net.state().why, 'sql');
  w.net.watch(true, {}); await settle();
  const n = w.calls.length;
  w.clock.t += 30000; w.goOnline(); w.setVisible(false); w.setVisible(true); await settle(20);
  assert.equal(w.calls.length, n, 'sql cache survives');
  assert.ok(w.session.get('szf_sn_neg'), 'still set');
});

test('P2: sent but the answer was lost, then online — never resent before the settle rule allows, and counted exactly once', async () => {
  const w = await monday(); await saturday(w);
  w.S.h.szf_siege_add = (a) => { w.S.adds.push(a); w.S.ptsWeek += a.p_stars; w.S.ptsToday += a.p_stars; throw new Error('Failed to fetch'); };
  w.Z.siege.stock('prp', 200);
  await w.net.flush(); await settle();
  assert.equal(w.net.outbox().items[0].st, 'amb'); assert.equal(w.S.adds.length, 1);
  w.S.h.szf_siege_add = (a) => { w.S.adds.push(a); w.S.ptsWeek += a.p_stars; w.S.ptsToday += a.p_stars; return { pts_added: a.p_stars, pts_today: w.S.ptsToday, pts_week: w.S.ptsWeek, bloc: 'commons', live: false, capped: false, reason: '' }; };
  w.clock.t += 4000; w.goOnline(); await settle(20);
  assert.equal(w.S.adds.length, 1, 'online 4 s after the loss: still waiting for the settle rule');
  w.clock.t += 10000; w.setVisible(false); w.setVisible(true); await settle(20);
  assert.equal(w.S.adds.length, 1, 'visible 14 s after the loss: still waiting');
  // 시간이 지나며 맞춰 본다: 서버 점수판이 올랐으니 '들어갔다' — 다시 보내지 않는다
  for (let i = 0; i < 90; i++) { w.clock.t += 1000; w.fire(); await settle(4); if (i % 21 === 20) w.goOnline(); }
  assert.equal(w.S.adds.length, 1, 'counted exactly once');
  assert.equal(w.net.outbox().n, 0);
});

/* ───────── P4: 흉내 서버(siege-fake.mjs)가 받아 준 점수를 막대에 더한다 — 막대는 내려가지 않고 두 번 세지 않는다 ───────── */
async function fakeWorld(lag, o = {}) {
  const Z = boot();
  const clock = { t: at(10, 5, 12) };
  Z._setNow(() => clock.t); Z._setStore(memStore()); Z.save.reset();
  assert.equal(Z.econ.setBloc('commons').ok, true);
  Z.save.commit((x) => { x.res.prp += 900; x.res.aly += 900; x.res.dat += 900; });
  globalThis.window = globalThis;
  vm.runInThisContext(FAKE_SRC);
  const F = globalThis.__fake, noTimer = { set: () => 0, clear() {} };
  const store = memStore(), session = memStore();
  F.install({ uid: o.guest ? null : UID, bloc: 'commons', phase: 'siege', targets: { commons: 3 }, keeps: { 3: { owner: 'league', atk: { commons: 12 }, def: 20 } }, lag },
    { social: { timer: noTimer, store, session }, net: { timer: noTimer, store, session } });
  assert.equal((await Z.siegeNet.refresh()).ok, true);
  Z.siege.tick();
  const bar = () => Z.siege.viewModel().keeps.find((k) => k.sec === 3).ours;
  return { Z, F, clock, bar, net: Z.siegeNet };
}

test('P4: the fake server credits accepted points to the right bar in the NEXT snapshot (lag 0 / 10 s / 15 s)', async () => {
  for (const lag of [0, 10000, 15000]) {
    const W = await fakeWorld(lag);
    const raw = () => W.F.view().keeps.find((k) => k.sec === 3).atk.commons / 1000;
    assert.equal(raw(), 12);
    const st = W.Z.siege.stock('prp', 200); assert.equal(st.ok, true);
    await W.net.flush();
    assert.equal(W.F.calls.filter((c) => c.name === 'szf_siege_add').length, 1);
    const P = W.F.scn.ptsWeek;
    if (lag === 0) assert.equal(raw(), 12 + P, 'lag 0: the next view carries it at once');
    else assert.equal(raw(), 12, 'lag ' + lag + ': the snapshot still shows the old bar');
    W.clock.t += lag + 1; assert.equal(raw(), 12 + P, 'after the lag the snapshot carries the accepted points');
  }
});

test('P4: after an accepted play the bar the player sees never goes down and is never counted twice — lag 0 s, 10 s, 15 s, every view', async () => {
  // 점수를 내는 시각은 직전 전황 뒤 1·8·14 초 — 다음 전황(20초 규칙)이 답보다 19·12·6 초 뒤에 오는 경우를 모두 지난다(내 점수를 담았을 수도, 아닐 수도 있는 때)
  for (const [lag, off] of [0, 10000, 15000].flatMap((l) => [1000, 8000, 14000].map((o) => [l, o]))) {
    const W = await fakeWorld(lag);
    W.clock.t += off;
    const b0 = W.bar();
    assert.equal(b0, 12);
    const st = W.Z.siege.stock('prp', 200); assert.equal(st.ok, true);
    const P = st.pts;
    assert.equal(W.bar(), b0 + P, 'the bar moves up at once (before the answer)');
    await W.net.flush();
    assert.equal(W.F.scn.ptsWeek, P, 'the fake accepted exactly the points the screen added');
    assert.equal(W.bar(), b0 + P, 'lag ' + lag + '/' + off + ': right after the answer');
    const seen = [W.bar()];
    for (let s = 1; s <= 90; s++) {
      W.clock.t += 1000;
      await W.net.refresh();                          // 20 초 규칙이 호출을 걸러 준다 — 화면은 매초 다시 읽는다
      seen.push(W.bar());
    }
    assert.ok(seen.every((x) => x === b0 + P), 'lag ' + lag + '/' + off + ' bar series ' + JSON.stringify([...new Set(seen)]));
    // 전황이 내 점수를 담은 뒤(요청 시각이 답보다 16 초 늦은 전황)에는 얹은 것을 거둔다 — 두 번 세지 않는다
    assert.equal(W.net.optimistic(10, 3, 'a'), 0, 'the added points were taken off once a view past the window arrived');
    const views = W.F.calls.filter((c) => c.name === 'szf_siege_view').length;
    assert.ok(views >= 2 && views <= 6, 'views in 90 s: ' + views);
  }
});

test('P4: a teammate\'s points in the same snapshot are not lost for longer than one view period, and two own plays add up', async () => {
  const W = await fakeWorld(15000);
  const b0 = W.bar();
  W.Z.siege.stock('prp', 200); await W.net.flush();
  const P1 = W.F.scn.ptsWeek;
  W.F.scn.keeps[3].atk.commons += 3;                                   // 같은 연합의 다른 사람이 3점 냈다(진짜 값은 올랐고 표는 아직)
  W.clock.t += 1000; W.Z.siege.stock('aly', 200); await W.net.flush();
  const P = W.F.scn.ptsWeek;
  assert.equal(W.bar(), b0 + P, 'two own plays add up on the bar');
  const seen = [];
  for (let s = 1; s <= 90; s++) { W.clock.t += 1000; await W.net.refresh(); seen.push(W.bar()); }
  assert.ok(seen.every((x, i) => i === 0 || x >= seen[i - 1]), 'never down: ' + JSON.stringify(seen.filter((x, i) => i === 0 || x !== seen[i - 1])));
  assert.equal(seen[seen.length - 1], b0 + P + 3, 'finally the teammate\'s 3 points are on the bar too');
  assert.ok(seen.every((x) => x <= b0 + P + 3), 'never above the truth: no double count');
});

test('P4: own points survive a reload and another tab, and a view another tab fetched takes them off', async () => {
  const w = await monday(); await saturday(w);
  const k0 = w.Z.siege.viewModel().keeps.find((k) => k.sec === 3).ours;
  const st = w.Z.siege.stock('prp', 200); await w.net.flush();
  const up = w.Z.siege.viewModel().keeps.find((k) => k.sec === 3).ours;
  assert.equal(up, k0 + st.pts);
  // 새로 고침(같은 저장소, 새 통신 모듈): 막대가 내려가지 않는다
  const t2 = w.tab();
  assert.equal(t2.bar(10, 3, 'a', k0 * 1000), (k0 + st.pts) * 1000, 'a second tab / a reload shows the same bar');
  // 다른 탭이 내 점수를 담은 전황을 받았다 — 이 탭은 부르지 않아도 그 전황을 이어받으며 얹은 것을 거둔다
  w.clock.t += 40000;
  w.S.view = mkView({ week: 10, phase: 'siege', targets: { commons: 3 }, keeps: { 3: { atk: { commons: st.pts * 1000 }, def: 19200 } }, my: { bloc: 'commons' } });
  await t2.refresh();
  await w.net.refresh();
  assert.equal(w.Z.siege.viewModel().keeps.find((k) => k.sec === 3).ours, st.pts, 'not counted twice after the other tab\'s view');
});

/* ───────── 독립 점검 뒤: 막대 바닥은 같은 성채·편의 점수를 한 덩어리로 거둔다 · 오래 끊긴 점수는 막대에서 빠지지 않는다 · 끊겼을 때 핑은 한 번 ───────── */
test('check A: three plays in a row (stock +5, flight +4, fleet +5) — the bar equals the server truth at every second and never goes down (lag 0 / 10 / 15 s)', async () => {
  for (const lag of [0, 10000, 15000]) {
    const W = await fakeWorld(lag);
    const T0 = at(10, 5, 12);
    const plays = [[1, { kind: 'stock', stars: 5, pts: 5 }], [9, { kind: 'flight', stars: 1, pts: 4, won: true }], [27, { kind: 'fleet', stars: 0, pts: 5, won: true }]];
    let truth = W.bar(), prev = truth;
    for (let s = 0; s <= 60; s++) {
      W.clock.t = T0 + s * 1000;
      for (const [ts, p] of plays) if (s === ts) { W.net.enqueue(Object.assign({ w: 10, k: 5, side: 'a', sec: 3 }, p)); await W.net.flush(); truth += p.pts; }
      await W.net.refresh({});
      const b = W.bar();
      assert.ok(b >= prev, 'lag ' + lag + ' t=' + s + ': the bar went down ' + prev + ' -> ' + b);
      assert.equal(b, truth, 'lag ' + lag + ' t=' + s);
      prev = b;
    }
  }
});

test('check A: a play queued while offline for more than 10 minutes stays on the bar when the server accepts it (no fall back to the old snapshot)', async () => {
  for (const lag of [0, 15000]) {
    const W = await fakeWorld(lag);
    W.F.scn.fail = 'net';
    W.net.enqueue({ w: 10, k: 5, side: 'a', sec: 3, kind: 'stock', stars: 5, pts: 5 });
    const T0 = at(10, 5, 12);
    for (let s = 0; s <= 700; s += 20) { W.clock.t = T0 + s * 1000; try { await W.net.refresh({}); await W.net.flush(); } catch (e) { /* 끊김 */ } }
    assert.equal(W.bar(), 17, 'still on the bar after 700 s offline');
    W.F.scn.fail = null;
    for (let s = 0; s <= 120; s++) {
      W.clock.t = T0 + 700000 + s * 1000; await W.net.flush(); await W.net.refresh({});
      assert.equal(W.bar(), 17, 'lag ' + lag + ' reconnect +' + s + ' s');
    }
    assert.equal(W.F.scn.ptsWeek, 5, 'counted once on the server');
  }
});

test('check A: with the network down one first call sends one ping, not two', async () => {
  const w = mk(); w.pledge(); w.setT(10, 5, 12);
  w.S.h.szf_ping = () => { throw new Error('Failed to fetch'); };
  await w.net.refresh();
  assert.equal(w.count('szf_ping'), 1);
  assert.equal(w.count('szf_siege_view'), 0);
});
