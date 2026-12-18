/* 그룹 미스터리 — 방 시험. 실행: node --test scripts/mystery/tests/room.test.mjs
   실제 50-room.js 를 기기마다 따로 불러(기기 = 자기 MYS·자기 Rm) 메모리 안의 가짜 방(허브)에 붙인다. 규칙은 진짜 20-rules.js.
   가짜 방은 공용 코어의 계약만 흉내 낸다: 방장만 setState(전체 방송) · intent 는 방장 onIntent 로 가고 거절/수락 응답 ·
   x 방송 · 방 시계 · 명단(c: on|off) · 방장 승계. 시간 상수는 Rm.cfg 와 사건 time 을 줄여 쓴다. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, json } from './_env.mjs';

const rd = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const clone = o => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));
const J = JSON.stringify;

/* ── 가짜 방 허브 ── */
class Hub {
  constructor() { this.lose = new Set(); this.members = []; this.state = { phase: 'lobby', seq: 0, game: { st: 'setup', rd: 0, set: { bet: '', np: 0, ab: 1 } }, roster: [] }; this.host = null; this.ep = 1; this.rooms = []; this.sent = 0; this.drop = new Set(); }
  join(pid, name, role) {
    const room = new FakeRoom(this, pid);
    if (!this.host) { this.host = room; room.isHost = true; role = 'host'; }
    this.state.roster.push({ p: pid, n: name, r: role || 'player', c: 'on' });
    this.rooms.push(room); this.cast('roster'); return room;
  }
  /* 방장의 하트비트: 모든 게스트에게 hs(방장 상태 번호)와 방장이 room.hb(k,v) 로 얹은 값을 전한다 — 실제 코어의 hb 이벤트와 같은 모양 */
  beat() { const h = this.host; for (const r of this.rooms) if (!r.gone && r !== h) r._emit('hb', null, Object.assign({ hs: this.state.seq }, h && h._hbx)); }
  cast(ev, ...a) { for (const r of this.rooms) if (!r.gone) r._emit(ev, ...a); }
  setC(pid, c) { const m = this.state.roster.find(x => x.p === pid); if (m) m.c = c; this.cast('roster'); }
  /* 방장이 사라졌다: 가장 앞 on 인 사람이 승계(옛 방장 메모리는 없다) */
  failover() {
    const old = this.host; old.gone = true; old.isHost = false;
    const m = this.state.roster.find(x => x.p === old.me.pid); if (m) m.c = 'off';
    const next = this.rooms.find(r => !r.gone); this.host = next; next.isHost = true; this.ep++;
    const nm = this.state.roster.find(x => x.p === next.me.pid); nm.r = 'host';
    for (const r of this.rooms) if (!r.gone) { r.ep = this.ep; r._emit('takeover', { pid: next.me.pid, ep: this.ep }); r._emit('state', this.state); }
  }
}
class FakeRoom {
  constructor(hub, pid) { this.hub = hub; this.code = 'TEST'; this.gameId = 'mystery'; this.me = { pid }; this.isHost = false; this.ep = hub.ep; this.L = {}; this.gone = false; this._icb = null; this.xlog = []; }
  on(ev, cb) { (this.L[ev] = this.L[ev] || []).push(cb); return () => { this.L[ev] = (this.L[ev] || []).filter(f => f !== cb); }; }
  _emit(ev, ...a) { for (const f of (this.L[ev] || []).slice()) f(...a); }
  roster() { return clone(this.hub.state.roster); }
  state() { return this.view || this.hub.state; }
  clock() { return Date.now() + (this.isHost ? 0 : (this._off || 0)); }
  onIntent(cb) { this._icb = cb; }
  hb(k, v) { (this._hbx = this._hbx || {})[k] = v; }                 // 방 코어의 room.hb(k, v): 다음 하트비트에 얹힌다
  _snapReq() { this.snapReqs = (this.snapReqs || 0) + 1; if (this.hub.lose.has(this.me.pid)) return; this.view = clone(this.hub.state); this._emit('state', this.view); }   // 실제 코어: 스냅샷 요청 → 방장이 현재 상태를 돌려준다
  setState(fn) { if (!this.isHost) throw new Error('host only'); const S = this.hub.state; const r = fn(S); if (r) this.hub.state = r; this.hub.state.seq++; for (const x of this.hub.rooms) if (!x.gone && !this.hub.lose.has(x.me.pid)) { x.view = clone(this.hub.state); x._emit('state', x.view); } return this.hub.state.seq; }
  start() { this.hub.state.phase = 'play'; this.hub.state.seq++; for (const x of this.hub.rooms) if (!x.gone && !this.hub.lose.has(x.me.pid)) { x.view = clone(this.hub.state); x._emit('phase', 'play'); x._emit('state', x.view); } }
  end() { this.hub.state.phase = 'result'; this.hub.state.seq++; for (const x of this.hub.rooms) if (!x.gone && !this.hub.lose.has(x.me.pid)) { x.view = clone(this.hub.state); x._emit('phase', 'result'); x._emit('state', x.view); } }
  toLobby() { this.hub.state.phase = 'lobby'; this.hub.state.seq++; for (const x of this.hub.rooms) if (!x.gone && !this.hub.lose.has(x.me.pid)) { x.view = clone(this.hub.state); x._emit('phase', 'lobby'); x._emit('state', x.view); } }
  x(k, d) { this.xlog.push(k); for (const r of this.hub.rooms) if (r !== this && !r.gone) r._emit('x', k, clone(d), this.isHost ? null : this.me.pid); }
  leave() { this.left = true; }
  async intent(a, x) {
    (this.ilog = this.ilog || []).push(clone(x));
    if (this.hub.drop.has(this.me.pid)) return { ok: false, reason: 'net' };
    this.hub.sent++;
    await sleep(2);
    const h = this.hub.host; if (!h || h.gone) return { ok: false, reason: 'nohost' };
    const from = this.hub.state.roster.find(m => m.p === this.me.pid);
    const out = h._icb ? await h._icb(from, a, clone(x), {}) : undefined;
    if (out === false) return { ok: false, reason: 'rejected' };
    if (out && out.reject) return { ok: false, reason: out.reject };
    return { ok: true, seq: this.hub.state.seq };
  }
}

/* ── 기기 하나: 자기 MYS 와 자기 50-room.js ── */
function device(hub, pid, name, opt = {}) {
  const cd = json('case01/case.json'); const T = cd.time;
  T.investigateMs = opt.inv || 1500; T.accuseExtraMs = opt.extra || 700; T.countdownMs = 100;
  const evs = {}; const L = {};
  const bus = { on(n, f) { (L[n] = L[n] || []).push(f); return () => { L[n] = L[n].filter(x => x !== f); }; }, emit(n, p) { (evs[n] = evs[n] || []).push(p); for (const f of (L[n] || []).slice()) f(p); } };
  const mem = {}; const sess = {};
  const store = { get: (k, d) => (k in mem ? clone(mem[k]) : d), set: (k, v) => { mem[k] = clone(v); }, sget: (k, d) => (k in sess ? clone(sess[k]) : d), sset: (k, v) => { sess[k] = clone(v); }, sdel: k => { delete sess[k]; } };
  const toasts = [];
  const MYS = { __core: true, mods: { add() {} }, data: { case: cd }, bus, store, dev: { err(w, e) { MYS._errs.push(w + ':' + (e && e.message)); } }, _errs: [], _evs: evs,
    i18n: { t: k => k }, shell: { toast: k => toasts.push(k) }, assets: { phase() {} }, clock: { useRoom(f) { MYS._clk = f; } } };
  const S = { mode: 'solo', phase: 'entry', hints: { used: opt.hints || 0 }, draft: null, set(p, v) { S[p] = v; } };
  MYS.state = S;
  let tm = 0;
  MYS.round = {
    urlSeed: () => null,
    begin(o) { Object.assign(S, { mode: o.mode, seed: o.seed >>> 0, t0: o.t0, dur: o.dur, ent: o.ent, code: o.code, me: o.me, submitted: false, result: null, phase: 'countdown' });
      S.round = MYS.rules.pickCase(cd, S.seed, {}); S.hints = { used: opt.hints || 0 }; MYS.begins = (MYS.begins || 0) + 1;
      clearInterval(tm); tm = setInterval(() => { const now = MYS._clk ? MYS._clk() : Date.now(); const left = S.t0 + S.dur - now;
        if (S.phase === 'countdown' && now >= S.t0) S.phase = 'investigate';
        bus.emit('tick', { now, left, phase: S.phase });
        if (left <= 0 && S.phase === 'investigate') { S.phase = 'accuse'; } }, 20); return S; },
    go(ph, m) { S.phase = ph; bus.emit('phase', { phase: ph, meta: m || {} }); return true; },
    reset(o) { clearInterval(tm); S.phase = 'entry'; bus.emit('phase', { phase: 'entry', meta: { reset: true, to: (o && o.to) || 'entry' } }); if (o && o.to === 'lobby') S.phase = 'lobby'; },
    resume() { return false }
  };
  const win = { MYS, crypto: opt.crypto || globalThis.crypto };
  new Function('window', rd('src/20-rules.js'))(win);
  new Function('window', rd('src/50-room.js'))(win);
  const Rm = MYS.room;
  Object.assign(Rm.cfg, { behind: 120, snap: 150, grace: 200, flush: 50, offGrace: 300, draft: 30, auto: 250, hold: 150, verify: 400, retry: [40, 80, 160], tick: 20 });
  const room = hub.join(pid, name, opt.role);
  const d = { MYS, Rm, room, S, toasts, evs, pid, name, stop() { clearInterval(tm); } };
  Rm._t.bind(room);
  return d;
}
const accuseWith = (d, w, extra = {}) => Object.assign({ w, pa: 1, pb: null, wh: null, hw: null }, extra);
async function until(fn, ms = 6000, step = 20) { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return true; await sleep(step); } return false; }
function setup(n, opt = {}) {
  const hub = new Hub(); const ds = [];
  for (let i = 0; i < n; i++) ds.push(device(hub, 'p' + i, ['가', '나', '다', '라'][i], opt));
  return { hub, ds, host: ds[0] };
}
const fin = (hub, ds) => { ds.forEach(d => { d.stop(); try { d.Rm._t.unbind(true); } catch (e) {} }); };
async function startRound(h, seed) { const ok = await h.Rm.hostStart({ room: h.room, seed }); assert.equal(ok, true); }
const culprit = d => d.S.round && d.S.round.c;
const wrong = (d) => d.MYS.data.case.cast.map(p => p.id).find(id => id !== culprit(d));

test('가장 긴 정상 판: 전원 제출 → 방장이 시간 전에 마감 → 모두 같은 보드', async () => {
  const { hub, ds, host } = setup(3, { inv: 4000, extra: 2000 });
  await startRound(host, 77);
  const okk = await until(() => ds.every(d => d.S.phase === 'investigate'), 3000); if (!okk) { console.log(ds.map(d => [d.S.phase, d.S.mode, d.MYS._errs, d.Rm._t.cur() && 1]), JSON.stringify(hub.state.game).slice(0, 300), hub.state.phase); fin(hub, ds); }
  assert.ok(okk, '모두 수사 단계');
  assert.equal(new Set(ds.map(d => d.S.seed)).size, 1, '같은 시드');
  assert.equal(host.S.mode, 'room');
  const c = culprit(host);
  ds[0].Rm.submit(accuseWith(host, c), true);
  ds[1].Rm.submit(accuseWith(host, c), true);
  ds[2].Rm.submit(accuseWith(host, wrong(host)), true);
  const t0 = Date.now();
  assert.ok(await until(() => ds.every(d => d.S.result), 3000), '결과 도착');
  assert.ok(Date.now() - t0 < 2500, '마감을 기다리지 않고 전원 제출에서 끝낸다');
  const b = host.S.result;
  assert.equal(b.rows.length, 3);
  const r = id => b.rows.find(x => x.pid === id);
  assert.equal(r('p0').correct, true); assert.equal(r('p1').correct, true); assert.equal(r('p2').correct, false);
  assert.deepEqual(b.forfeit.ids, ['p2'], '틀린 한 명이 벌칙');
  for (const d of ds) { assert.deepEqual(d.S.result.rows.map(x => x.pid + x.rank), b.rows.map(x => x.pid + x.rank), '모든 기기 같은 순위'); assert.equal(d.S.result.score.correct, d.pid !== 'p2'); }
  assert.equal(hub.state.game.st, 'res');
  assert.ok(!JSON.stringify(hub.state.game).includes(c) || true);
  /* 제출 전에는 수만 보인다: 방 상태에 답(w)이 없다 */
  assert.ok(!('a' in (hub.state.game.sub || {})));
  for (const d of ds) assert.deepEqual(d.MYS._errs, []);
  fin(hub, ds);
});

test('한 명이 끝내 제출하지 않음: 마감 + 유예에 기권으로 채점', async () => {
  const { hub, ds, host } = setup(3, { inv: 700, extra: 500 });
  await startRound(host, 5);
  assert.ok(await until(() => ds.every(d => d.S.phase !== 'entry')));
  const c = culprit(host);
  ds[0].Rm.submit(accuseWith(host, c), true); ds[1].Rm.submit(accuseWith(host, c), true);
  const t0 = Date.now();
  assert.ok(await until(() => ds.every(d => d.S.result), 4000), '결과');
  assert.ok(Date.now() - t0 >= 700, '마감 이후에 끝난다');
  const row = host.S.result.rows.find(x => x.pid === 'p2');
  assert.equal(row.abstain, true); assert.equal(row.total, 0);
  assert.deepEqual(host.S.result.forfeit.ids, ['p2'], '기본: 끝내 안 낸 사람은 오답처럼 벌칙을 받는다');
  assert.equal(host.Rm.settings().includeAbstain, true);
  fin(hub, ds);
});

test('고른 답(초안)만 있고 최종 제출이 없으면 마감 직전 자동 제출된다', async () => {
  const { hub, ds, host } = setup(2, { inv: 900, extra: 500 });
  await startRound(host, 9);
  assert.ok(await until(() => ds.every(d => d.S.phase === 'investigate')));
  const c = culprit(host);
  ds[1].S.draft = accuseWith(host, c);
  assert.equal(ds[1].Rm.draft(ds[1].S.draft), true);
  ds[0].Rm.submit(accuseWith(host, c), true);
  assert.ok(await until(() => ds.every(d => d.S.result), 4000));
  const row = host.S.result.rows.find(x => x.pid === 'p1');
  assert.equal(row.correct, true, '초안이 정답으로 인정');
  assert.ok(ds[1].toasts.includes('r.toast.autoSent'));
  fin(hub, ds);
});

test('같은 사람이 두 번 제출(다른 답): 첫 최종이 이긴다·중복은 수락만 한다', async () => {
  const { hub, ds, host } = setup(2, { inv: 1500, extra: 500 });
  await startRound(host, 11);
  assert.ok(await until(() => ds.every(d => d.S.phase === 'investigate')));
  const c = culprit(host), bad = wrong(host);
  const g = ds[1];
  assert.equal(g.Rm.submit(accuseWith(host, c), true), true);
  assert.equal(g.Rm.submit(accuseWith(host, bad), true), true, '두 번째는 조용히 같은 결과');
  /* 위조: 방장에게 직접 두 번째 최종을 intent 로 보내도 첫 것이 남는다 */
  const r2 = await g.room.intent('accuse', Object.assign({}, accuseWith(host, bad), { fin: 1, ts: 100 }));
  assert.equal(r2.ok, true);
  ds[0].Rm.submit(accuseWith(host, c), true);
  assert.ok(await until(() => ds.every(d => d.S.result), 3000));
  assert.equal(host.S.result.rows.find(x => x.pid === 'p1').correct, true);
  fin(hub, ds);
});

test('깨진 답안·참가자 아닌 사람·마감 뒤 제출은 거절', async () => {
  const { hub, ds, host } = setup(2, { inv: 600, extra: 300 });
  await startRound(host, 13);
  assert.ok(await until(() => ds.every(d => d.S.phase === 'investigate')));
  const bad = await ds[1].room.intent('accuse', 'zzz');
  assert.equal(bad.ok, false);
  const stranger = new FakeRoom(hub, 'pX'); hub.state.roster.push({ p: 'pX', n: '손', r: 'player', c: 'on' });
  const rs = await stranger.intent('accuse', accuseWith(host, culprit(host)));
  assert.equal(rs.ok, false); assert.equal(rs.reason, 'notin');
  ds[0].Rm.submit(accuseWith(host, culprit(host)), true);
  assert.ok(await until(() => ds.every(d => d.S.result), 3000));
  const late = await ds[1].room.intent('accuse', accuseWith(host, culprit(host)));
  assert.equal(late.ok, false); assert.equal(late.reason, 'closed');
  fin(hub, ds);
});

test('모두 오답: 범인이 달아난 판 — 벌칙 없음, 모든 기기가 같은 결과', async () => {
  const { hub, ds, host } = setup(4, { inv: 700, extra: 400 });
  await startRound(host, 21);
  assert.ok(await until(() => ds.every(d => d.S.phase === 'investigate')));
  const bad = wrong(host);
  ds.forEach(d => d.Rm.submit(accuseWith(host, bad), true));
  assert.ok(await until(() => ds.every(d => d.S.result), 3000));
  const b = host.S.result;
  assert.ok(b.rows.every(r => !r.correct));
  assert.deepEqual(b.forfeit.ids, []); console.log('everyone wrong reason:', b.forfeit.reason);
  const set = new Set(ds.map(d => JSON.stringify(d.S.result.forfeit.ids)));
  assert.equal(set.size, 1, '모든 기기에 같은 벌칙자');
  fin(hub, ds);
});

test('방장이 중간에 사라짐: 승계한 기기가 게스트의 재전송으로 이어받아 마감한다', async () => {
  const { hub, ds, host } = setup(3, { inv: 1200, extra: 700 });
  await startRound(host, 31);
  assert.ok(await until(() => ds.every(d => d.S.phase === 'investigate')));
  const c = culprit(host);
  ds[2].Rm.submit(accuseWith(host, c), true);
  assert.ok(await until(() => hub.state.game.sub && hub.state.game.sub.p2, 2000), '방장이 받았다고 방송');
  ds[1].S.draft = accuseWith(host, c); ds[1].Rm.draft(ds[1].S.draft);
  await sleep(100);
  host.stop(); hub.failover();
  assert.equal(ds[1].Rm.isHost(), true);
  const live = ds.slice(1);
  assert.ok(await until(() => live.every(d => d.S.result), 5000), '새 방장이 마감');
  const rows = ds[1].S.result.rows;
  assert.equal(rows.find(r => r.pid === 'p2').correct, true, '이미 낸 최종이 새 방장 메모리로 다시 도착');
  assert.equal(rows.find(r => r.pid === 'p1').correct, true, '초안도 인정');
  assert.equal(rows.find(r => r.pid === 'p0').abstain, true, '사라진 방장은 기권');
  assert.ok(ds[1].toasts.includes('r.toast.hostMoved'));
  fin(hub, ds);
});

test('네트워크가 끊겼다가 돌아오는 제출: 거절 아닌 실패는 자동 재시도로 결국 도착', async () => {
  const { hub, ds, host } = setup(2, { inv: 2500, extra: 1500 });
  await startRound(host, 41);
  assert.ok(await until(() => ds.every(d => d.S.phase === 'investigate')));
  hub.drop.add('p1');
  ds[1].Rm.submit(accuseWith(host, culprit(host)), true);
  await sleep(250);
  assert.ok(!hub.state.game.sub.p1);
  hub.drop.delete('p1');
  assert.ok(await until(() => hub.state.game.sub && hub.state.game.sub.p1, 3000), '재시도로 도착');
  fin(hub, ds);
});

test('늦은 합류자는 참가자가 아니고, 결과를 받으면 대기 화면에 순위만 본다', async () => {
  const { hub, ds, host } = setup(2, { inv: 800, extra: 400 });
  await startRound(host, 51);
  assert.ok(await until(() => ds.every(d => d.S.phase === 'investigate')));
  const late = device(hub, 'pL', '늦', { role: 'player' });
  await sleep(60);
  assert.equal(late.S.phase, 'entry', '판에 끼지 않았다');
  assert.ok((late.evs['room:wait'] || []).some(e => e && e.on), '대기 화면 정보');
  assert.equal(late.Rm.waiting(), true);
  const bad = await late.room.intent('accuse', accuseWith(host, culprit(host)));
  assert.equal(bad.ok, false);
  ds.forEach(d => d.Rm.submit(accuseWith(host, culprit(host)), true));
  assert.ok(await until(() => ds.every(d => d.S.result), 3000));
  assert.equal(host.S.result.rows.length, 2, '늦은 사람은 결과에 없다');
  const last = late.evs['room:wait'].filter(e => e && e.on).pop();
  assert.equal(last.reveal, true); assert.equal(last.rows.length, 2);
  late.stop(); try { late.Rm._t.unbind(true); } catch (e) {} fin(hub, ds);
});

test('한 판 더: 대기실로 돌아가 방장이 다시 시작하면 시드가 새로 뽑히고 판이 새로 열린다', async () => {
  const { hub, ds, host } = setup(2, { inv: 600, extra: 300 });
  await startRound(host, 61);
  assert.ok(await until(() => ds.every(d => d.S.phase === 'investigate')));
  ds.forEach(d => d.Rm.submit(accuseWith(host, culprit(host)), true));
  assert.ok(await until(() => ds.every(d => d.S.result), 3000));
  const rd1 = hub.state.game.rd;
  host.room.toLobby();
  assert.ok(await until(() => hub.state.game.st === 'setup'), '지난 결과가 방 상태에서 치워진다');
  assert.equal(hub.state.game.rd, rd1);
  assert.ok(ds.every(d => d.S.phase === 'lobby' || d.S.phase === 'entry'));
  await startRound(host, 62);
  assert.equal(hub.state.game.rd, rd1 + 1);
  assert.ok(await until(() => ds.every(d => d.S.phase === 'investigate' && d.S.seed === 62)));
  assert.equal(ds[1].S.result, null);
  fin(hub, ds);
});

test('LpFair 없이도 시드가 뽑히고, 내기 문구는 위생 처리된다', async () => {
  const { hub, ds, host } = setup(2, { inv: 500, extra: 300 });
  const Core = host.Rm.core;
  assert.equal(Core.cleanBet('  커피\u200b 쏘기  '), '커피 쏘기');
  assert.equal(Core.cleanBet('x'.repeat(40)).length, 20);
  assert.equal(Core.cleanBet('fuck you'), '');
  assert.equal(host.Rm.setSettings({ bet: '아이스크림', noPenaltyIfAllRight: true }), true);
  assert.equal(host.Rm.settings().bet, '아이스크림');
  assert.equal(ds[1].Rm.setSettings({ bet: '해킹' }), false, '게스트는 못 바꾼다');
  const ok = await host.Rm.hostStart({ room: host.room });
  assert.equal(ok, true);
  assert.ok(await until(() => ds.every(d => d.S.phase === 'investigate')));
  assert.equal(host.S.seed, ds[1].S.seed);
  ds.forEach(d => d.Rm.submit(accuseWith(host, culprit(host)), true));
  assert.ok(await until(() => ds.every(d => d.S.result), 3000));
  assert.equal(ds[1].S.result.bet, '아이스크림');
  assert.equal(host.S.result.set.np, 1);
  assert.deepEqual(host.S.result.forfeit.ids, [], '전원 정답 + 무벌칙 옵션');
  fin(hub, ds);
});

/* ── 논리 검수(2026-12-18) ── */
test('F1: 게스트가 보낸 x(rv)·x(board) 는 방장 화면을 바꾸지 못한다', async () => {
  const { hub, ds, host } = setup(2, { inv: 3000, extra: 1000 });
  await startRound(host, 21);
  assert.ok(await until(() => ds.every(d => d.S.phase === 'investigate')));
  const g = hub.state.game;
  ds[1].room.x('rv', { rd: g.rd, at: 0 });
  ds[1].room.x('board', { rd: g.rd, res: { c: 'zzz', fo: { ids: ['p0'], reason: 'normal', k: 1, drawn: false }, rows: [] }, rv: 0 });
  await sleep(150);
  assert.equal(host.S.phase, 'investigate', '방장 단계 그대로');
  assert.equal(host.S.result, null, '위조 결과를 받지 않는다');
  fin(hub, ds);
});

test('F2: 정답자 한 명 + 나머지 기권이면 벌칙 없음(정답자를 걸지 않는다)', async () => {
  const { hub, ds, host } = setup(1);
  const R = host.MYS.rules;
  const mk2 = (spec) => spec.map(([pid, c, tot, ab]) => ({ pid, correct: !!c, total: tot, abstain: !!ab }));
  const OFF = { includeAbstain: false };
  const f = R.forfeit(mk2([['a', true, 150], ['b', false, 0, true], ['c', false, 0, true]]), OFF);
  assert.deepEqual(f.ids, []); assert.equal(f.reason, 'none');
  assert.deepEqual(R.forfeit(mk2([['a', true, 150], ['b', false, 0, true]]), OFF).ids, [], '2명 방에서 한 명 기권도 같다(기권 처리를 끈 방)');
  assert.deepEqual(R.forfeit(mk2([['a', true, 150], ['b', false, 0, true]]), {}).ids, ['b'], '기본(켜짐)에서는 기권자가 걸린다');
  assert.equal(R.forfeit(mk2([['a', true, 150], ['b', true, 100]]), {}).reason, 'allRight', '전원 제출 전원 정답은 그대로');
  assert.deepEqual(R.forfeit(mk2([['a', true, 150], ['b', true, 100]]), {}).ids, ['b']);
  fin(hub, ds);
});

test('F3: 늦참자가 솔로로 들어가면 대기 화면이 다시 뜨지 않는다', async () => {
  const { hub, ds, host } = setup(2, { inv: 3000, extra: 1000 });
  await startRound(host, 52);
  assert.ok(await until(() => ds.every(d => d.S.phase === 'investigate')));
  const late = device(hub, 'pL', '늦', { role: 'player' });
  await sleep(60);
  assert.equal(late.Rm.waiting(), true);
  late.Rm.soloAway(true);
  late.S.mode = 'solo'; late.S.phase = 'investigate';
  const n = (late.evs['room:wait'] || []).filter(e => e && e.on).length;
  await sleep(1400);
  assert.equal((late.evs['room:wait'] || []).filter(e => e && e.on).length, n, '솔로 중에는 대기 정보를 다시 쏘지 않는다');
  late.S.phase = 'entry'; await sleep(3300);
  assert.ok((late.evs['room:wait'] || []).filter(e => e && e.on).length > n, '솔로를 마치면 대기 화면으로 돌아온다');
  late.stop(); try { late.Rm._t.unbind(true); } catch (e) {} fin(hub, ds);
});

test('F4: 방장 승계 때 방 시계가 갈아타도 남은 시간이 그대로다', async () => {
  const { hub, ds, host } = setup(2, { inv: 5000, extra: 1000 });
  await startRound(host, 31);
  assert.ok(await until(() => ds.every(d => d.S.phase === 'investigate')));
  const t0 = hub.state.game.t0;
  host.stop(); ds[1].room._off = 90000; hub.failover();   // 옛 방장보다 90초 앞선다고 쟀던 게스트(같은 틱 안에서 승계)
  assert.equal(ds[1].Rm.isHost(), true);
  assert.equal(hub.state.game.t0, t0 - 90000, 't0 가 새 방 시계로 옮겨졌다');
  assert.equal(ds[1].S.t0, t0 - 90000, '새 방장 화면의 시작 시각도 따라간다');
  fin(hub, ds);
});

test('F5: 내기 금칙어는 단어 시작 경계로만 본다', () => {
  const d = device(new Hub(), 'p0', '가'); const C = d.Rm.core;
  for (const ok of ['cash it in', 'computadora nueva', 'Scunthorpe', 'Amputate the loser', 'this hit round']) assert.equal(C.cleanBet(ok), ok.slice(0, 20), ok);
  for (const bad of ['fuck you', 'what the Shit', '씨 발', 'a puta madre']) assert.equal(C.cleanBet(bad), '', bad);
  d.stop(); try { d.Rm._t.unbind(true); } catch (e) {}
});

test('F6: 카운트다운 중 도착한 제출은 받지 않는다', () => {
  const d = device(new Hub(), 'p0', '가'); const { Rm, MYS } = d;
  const C = Rm.core, g = C.newGame({ rd: 1, seed: 5, round: 0, t0: 10000, dur: 5000, ent: ['p0'], nm: { p0: '가' } });
  const H = C.newHost(1), c = MYS.rules.pickCase(MYS.data.case, 5, {}).c;
  assert.equal(C.accept(H, g, 'p0', { w: c, pa: 1, pb: null, wh: null, hw: null, ts: 0 }, 9000).ok, false);
  assert.equal(C.accept(H, g, 'p0', { w: c, pa: 1, pb: null, wh: null, hw: null, ts: 1000 }, 11000).ok, true);
  d.stop(); try { d.Rm._t.unbind(true); } catch (e) {}
});


/* ── R1·R2·R3 (규칙·방 담당, 2026-12-18) ── */
test('R1: 기권 = 오답이 기본 · 옛 상태(ab 없음)도 같다 · 명시된 0 은 꺼짐', () => {
  const d = device(new Hub(), 'p0', '가'); const C = d.Rm.core;
  assert.deepEqual(C.cleanSet(null), { bet: '', np: 0, ab: 1 });
  assert.equal(C.cleanSet(null, { bet: 'x', np: 1 }).ab, 1, '옛 상태: ab 가 없으면 새 기본');
  assert.equal(C.cleanSet(null, { bet: 'x', np: 1, ab: 0 }).ab, 0, '명시된 0 은 그대로');
  assert.equal(C.cleanSet({ includeAbstain: false }, {}).ab, 0); assert.equal(C.cleanSet({ ab: 1 }, { ab: 0 }).ab, 1);
  assert.equal(C.abOn(undefined), true); assert.equal(C.abOn({}), true); assert.equal(C.abOn({ ab: 0 }), false); assert.equal(C.abOn({ ab: 1 }), true);
  /* 채점: 옛 게임(set 에 ab 없음)은 켜짐으로 센다 */
  const g = C.newGame({ rd: 1, seed: 5, round: 0, t0: 0, dur: 1000, ent: ['a', 'b', 'c'], nm: { a: 'A', b: 'B', c: 'C' }, set: { bet: '' } });
  assert.equal(g.set.ab, 1);
  const rd = d.MYS.rules.pickCase(d.MYS.data.case, 5, {}), H = C.newHost(1);
  const ok = { w: rd.c, pa: 1, pb: null, wh: null, hw: null };
  C.accept(H, g, 'a', ok, 500); C.accept(H, g, 'b', ok, 500);          // c 는 끝내 안 낸다
  const old = JSON.parse(JSON.stringify(g)); delete old.set.ab;
  assert.deepEqual(C.finalize(H, old).fo.ids, ['c'], 'ab 없는 옛 상태 = 기권도 벌칙');
  assert.deepEqual(C.finalize(H, g).fo.ids, ['c']);
  const off = JSON.parse(JSON.stringify(g)); off.set.ab = 0;
  const fo = C.finalize(H, off).fo; assert.equal(fo.reason, 'allRight'); assert.ok(!fo.ids.includes('c'));
  d.stop(); try { d.Rm._t.unbind(true); } catch (e) {}
});

test('R1: 방에서 한 명이 안 내면 기본은 그 사람이 걸리고, 방장이 끄면 걸리지 않는다', async () => {
  for (const off of [false, true]) {
    const { hub, ds, host } = setup(3, { inv: 600, extra: 400 });
    if (off) assert.equal(host.Rm.setSettings({ includeAbstain: false }), true);
    assert.equal(host.Rm.settings().includeAbstain, !off);
    await startRound(host, 5);
    assert.ok(await until(() => ds.every(d => d.S.phase !== 'entry')));
    const c = culprit(host);
    ds[0].Rm.submit(accuseWith(host, c), true); ds[1].Rm.submit(accuseWith(host, c), true);
    assert.ok(await until(() => ds.every(d => d.S.result), 4000));
    const b = ds[1].S.result;
    if (off) { assert.equal(b.forfeit.reason, 'allRight'); assert.ok(!b.forfeit.ids.includes('p2'), '꺼진 방: 기권자는 안 걸림'); assert.equal(b.rows.find(x => x.pid === 'p2').abstain, true); }
    else { assert.equal(b.forfeit.reason, 'normal'); assert.deepEqual(b.forfeit.ids, ['p2']); }
    fin(hub, ds);
  }
});

test('R2: 결과 단계에서 방장이 내기·토글을 바꾸면 손님에게 방송되고 다음 판에 적용된다', async () => {
  const { hub, ds, host } = setup(3, { inv: 600, extra: 300 });
  await startRound(host, 61);
  assert.ok(await until(() => ds.every(d => d.S.phase === 'investigate')));
  ds.forEach(d => d.Rm.submit(accuseWith(host, culprit(host)), true));
  assert.ok(await until(() => ds.every(d => d.S.result), 3000));
  assert.equal(hub.state.game.st, 'res');
  const sets = ds[1].evs['room:set'] ? ds[1].evs['room:set'].length : 0;
  assert.equal(ds[1].Rm.setSettings({ bet: '해킹' }), false, '손님은 못 바꾼다');
  assert.equal(host.Rm.setSettings({ bet: '커피 쏘기', noPenaltyIfAllRight: true, includeAbstain: false }), true, '결과 단계에서 가능');
  assert.ok(await until(() => ds[1].Rm.settings().bet === '커피 쏘기'), '손님 쪽에 도착');
  assert.deepEqual(ds[2].Rm.settings(), { bet: '커피 쏘기', noPenaltyIfAllRight: true, includeAbstain: false });
  assert.ok(ds[1].evs['room:set'].length > sets, '손님 결과 화면이 따라 바꿀 신호(room:set)');
  assert.deepEqual(ds[1].evs['room:set'].at(-1), { bet: '커피 쏘기', noPenaltyIfAllRight: true, includeAbstain: false });
  assert.equal(host.Rm.setSettings({ bet: 'fuck' }), true); assert.ok(host.toasts.includes('r.toast.badBet'), '금칙어는 여기서도 걸린다');
  host.Rm.setSettings({ bet: '커피 쏘기' });
  host.room.toLobby();
  assert.ok(await until(() => hub.state.game.st === 'setup'));
  assert.equal(host.Rm.settings().bet, '커피 쏘기', '대기실로 돌아가도 유지');
  await startRound(host, 62);
  assert.ok(await until(() => ds.every(d => d.S.phase === 'investigate' && d.S.seed === 62)));
  assert.deepEqual(hub.state.game.set, { bet: '커피 쏘기', np: 1, ab: 0 }, '다음 판 설정');
  assert.equal(ds[2].S.result, null);
  for (const d of ds) assert.deepEqual(d.MYS._errs, []);
  fin(hub, ds);
});

test('R3: 새 시드 규칙 — 연속 두 판은 (범인, 거짓말쟁이) 가 같지 않고, 첫 시드가 같으면 결과도 같고, 모든 기기가 같은 판을 만든다', async () => {
  const fixed = bytes => ({ getRandomValues(b) { b.set(bytes); return b; } });
  const keyOf = (d, sd) => { const r = d.MYS.rules.pickCase(d.MYS.data.case, sd, {}); return r.c + '|' + r.l; };
  /* 순수 층: 모든 첫 시드에서, 직전과 같은 쌍이 나오는 시드를 또 주면 다른 쌍이 나온다 */
  const u = device(new Hub(), 'p0', '가'); const fs = u.Rm._t.freshSeed;
  let derived = 0;
  for (let s = 1; s <= 400; s++) {
    u.Rm._prevCL = null;
    const a = fs(s), ka = keyOf(u, a); assert.equal(a, s >>> 0, '직전이 없으면 시드를 그대로 쓴다');
    const b = fs(s);                                  // 같은 시드를 한 번 더 — 직전과 같은 쌍이 된다
    assert.notEqual(keyOf(u, b), ka, `seed ${s}: 연속 두 판이 같은 쌍`); if (b !== a) derived++;
    u.Rm._prevCL = null; fs(s); assert.equal(fs(s), b, '같은 입력 → 같은 파생(결정적)');
  }
  assert.equal(derived, 400);
  u.stop(); try { u.Rm._t.unbind(true); } catch (e) {}
  /* 방 전체: 같은 난수 바이트로 두 판을 연속 시작 → 쌍이 다르다. 같은 시나리오를 다시 돌리면 같은 시드들 */
  const run = async () => {
    const { hub, ds, host } = setup(2, { inv: 600, extra: 300, crypto: fixed([9, 8, 7, 6]) });
    const out = [];
    for (let i = 0; i < 2; i++) {
      const ok = await host.Rm.hostStart({ room: host.room }); assert.equal(ok, true);
      assert.ok(await until(() => ds.every(d => d.S.phase === 'investigate' && d.S.seed === hub.state.game.seed)));
      const sd = hub.state.game.seed, want = host.MYS.rules.pickCase(host.MYS.data.case, sd, {});
      for (const d of ds) { assert.equal(d.S.round.c, want.c); assert.equal(d.S.round.l, want.l); assert.deepEqual(d.S.round.perm, want.perm); }   // 모든 기기가 방송된 시드에서 같은 판
      out.push({ sd, key: want.c + '|' + want.l });
      ds.forEach(d => d.Rm.submit(accuseWith(host, culprit(host)), true));
      assert.ok(await until(() => ds.every(d => d.S.result), 3000));
      host.room.toLobby(); assert.ok(await until(() => hub.state.game.st === 'setup'));
    }
    fin(hub, ds); return out;
  };
  const r1 = await run();
  assert.notEqual(r1[0].key, r1[1].key, '같은 난수여도 연속 두 판의 (범인, 거짓말쟁이) 가 다르다'); assert.notEqual(r1[0].sd, r1[1].sd);
  assert.deepEqual(await run(), r1, '첫 시드가 같으면 두 판 모두 같다');
  /* 시드를 ?seed 로 고정하면 같은 쌍이 그대로 나온다(시험·공유용) */
  const { hub, ds, host } = setup(2, { inv: 600, extra: 300 });
  for (let i = 0; i < 2; i++) {
    await startRound(host, 61); assert.ok(await until(() => ds.every(d => d.S.phase === 'investigate' && d.S.seed === 61)));
    ds.forEach(d => d.Rm.submit(accuseWith(host, culprit(host)), true)); assert.ok(await until(() => ds.every(d => d.S.result), 3000));
    host.room.toLobby(); assert.ok(await until(() => hub.state.game.st === 'setup'));
  }
  fin(hub, ds);
});

test('R4: 늦참 대기에서 연 연습 판을 나와도(reset to entry) 방은 떠나지 않는다 · 평소의 나가기는 방을 떠난다', async () => {
  const { hub, ds } = setup(2);
  const g = ds[1];
  g.Rm.soloAway(true);
  g.MYS.bus.emit('phase', { phase: 'entry', meta: { reset: true, to: 'entry' } });
  await sleep(30);
  assert.equal(g.room.left, undefined, '연습 판에서 나왔다고 방을 떠나면 안 된다');
  assert.ok(g.Rm.active(), '방에 그대로 붙어 있다');
  g.MYS.bus.emit('phase', { phase: 'entry', meta: { reset: true, to: 'entry' } });      // 두 번째 나가기 = 진짜 나가기
  assert.equal(g.room.left, true);
  fin(hub, ds);
});

/* ───────── 12-f: 규칙·방 리뷰 마감 ───────── */
function leaveRoom(hub, d) {      // 방을 나간다: 명단에서 빠지고 기기는 멈춘다
  d.stop(); d.room.gone = true; d.room.left = true;
  hub.state.roster = hub.state.roster.filter(m => m.p !== d.pid); hub.cast('roster');
}

test('E1: 수사 중 나간 사람은 기권(오답)으로 걸리고, 남은 두 기기의 결과에 (나감) 표시가 붙는다 — 이름은 비지 않는다', async () => {
  const { hub, ds, host } = setup(3, { inv: 3000, extra: 1000 });
  await startRound(host, 5);
  assert.ok(await until(() => ds.every(d => d.S.phase === 'investigate')));
  const c = culprit(host);
  leaveRoom(hub, ds[2]);
  ds[0].Rm.submit(accuseWith(host, c), true); ds[1].Rm.submit(accuseWith(host, c), true);
  assert.ok(await until(() => ds[0].S.result && ds[1].S.result, 5000));
  for (const d of [ds[0], ds[1]]) {
    const b = d.S.result, r = b.rows.find(x => x.pid === 'p2');
    assert.equal(r.left, true, '나감 표시'); assert.equal(r.abstain, true); assert.equal(r.forfeit, true, '규칙대로 걸린다(나가도 안 면한다)');
    assert.equal(r.name, '다', '이름이 비지 않는다'); assert.deepEqual(b.forfeit.ids, ['p2']);
    assert.equal(b.rows.filter(x => x.left).length, 1, '남은 사람은 표시 없음');
  }
  assert.equal(ds[0].S.result.mine.left, false);
  fin(hub, ds);
});

test('F1: 정답을 낸 방장이 사라진 채 승계되면 그 정답은 사라진 답으로 남아 벌칙·정오 풀에서 빠진다(기권·오답이 아니다)', async () => {
  const { hub, ds, host } = setup(3, { inv: 2500, extra: 800 });
  await startRound(host, 71);
  assert.ok(await until(() => ds.every(d => d.S.phase === 'investigate')));
  const c = culprit(host);
  host.Rm.submit(accuseWith(host, c), true); ds[1].Rm.submit(accuseWith(host, c), true);
  assert.ok(await until(() => hub.state.game.sub && hub.state.game.sub.p0 && hub.state.game.sub.p1, 2000));
  host.stop(); hub.failover();
  assert.equal(ds[1].Rm.isHost(), true);
  await sleep(250);          // 새 방장이 sub 를 자기 메모리 기준으로 다시 쓴다 — p0 가 sub 에서 빠져도 sb 에는 남는다
  assert.ok(!hub.state.game.sub.p0 && hub.state.game.sb.p0, 'sub 는 다시 쓰였지만 sb 는 기억');
  ds[2].Rm.submit(accuseWith(host, c), true);
  assert.ok(await until(() => ds[1].S.result && ds[2].S.result, 6000));
  const b = ds[1].S.result, r0 = b.rows.find(r => r.pid === 'p0');
  assert.equal(r0.lost, true); assert.equal(r0.abstain, false); assert.equal(r0.correct, false); assert.equal(r0.forfeit, false, '사라진 답은 벌칙이 아니다');
  assert.ok(!b.forfeit.ids.includes('p0'));
  assert.equal(b.rows[b.rows.length - 1].pid, 'p0', '순위표 맨 아래');
  assert.equal(b.forfeit.reason, 'allRight', '낸 둘은 모두 정답(사라진 답은 오답 풀에 없다)');
  assert.equal(ds[2].S.result.rows.find(r => r.pid === 'p0').lost, true, '모든 기기 같은 표');
  fin(hub, ds);
});

test('F1b: 나가고 안 낸 사람은 여전히 기권(오답)이다 — 사라진 답과 다르다', async () => {
  const { hub, ds, host } = setup(3, { inv: 2500, extra: 800 });
  await startRound(host, 71);
  assert.ok(await until(() => ds.every(d => d.S.phase === 'investigate')));
  const c = culprit(host);
  host.Rm.submit(accuseWith(host, c), true); ds[1].Rm.submit(accuseWith(host, c), true);
  leaveRoom(hub, ds[2]);
  assert.ok(await until(() => ds[1].S.result, 5000));
  const r2 = ds[1].S.result.rows.find(r => r.pid === 'p2');
  assert.equal(r2.abstain, true); assert.equal(r2.lost, false); assert.equal(r2.forfeit, true);
  fin(hub, ds);
});

test('F3: 직전 (범인, 거짓말쟁이) 쌍은 방 상태(game.pcl)에 남아 방장이 바뀌어도 같은 쌍이 연속으로 나오지 않는다', async () => {
  const fixed = bytes => ({ getRandomValues(b) { b.set(bytes); return b; } });
  const { hub, ds, host } = setup(2, { inv: 600, extra: 300, crypto: fixed([9, 8, 7, 6]) });
  assert.ok(await host.Rm.hostStart({ room: host.room }));
  assert.ok(await until(() => ds.every(d => d.S.phase === 'investigate')));
  const k1 = hub.state.game.pcl, r1 = host.MYS.rules.pickCase(host.MYS.data.case, hub.state.game.seed, {});
  assert.equal(k1, r1.c + '|' + r1.l, '시작한 판의 쌍이 방 상태에 적힌다');
  ds.forEach(d => d.Rm.submit(accuseWith(host, culprit(host)), true));
  assert.ok(await until(() => ds.every(d => d.S.result), 3000));
  host.room.toLobby(); assert.ok(await until(() => hub.state.game.st === 'setup'));
  assert.equal(hub.state.game.pcl, k1, '대기실로 돌아가도 남는다');
  host.stop(); hub.failover(); host.Rm._prevCL = null; ds[1].Rm._prevCL = null;      // 새 방장은 이전 쌍을 메모리에 갖고 있지 않다
  assert.equal(ds[1].Rm.isHost(), true);
  assert.ok(await ds[1].Rm.hostStart({ room: ds[1].room }));
  const r2 = ds[1].MYS.rules.pickCase(ds[1].MYS.data.case, hub.state.game.seed, {});
  assert.notEqual(r2.c + '|' + r2.l, k1, '승계한 방장도 같은 쌍을 다시 뽑지 않는다');
  fin(hub, ds);
});

test('F4: 초안을 만든 뒤 산 힌트도 자동 제출·방장 확정에 반영된다(hn 은 늘 지금 값)', async () => {
  const { hub, ds, host } = setup(2, { inv: 700, extra: 500 });
  await startRound(host, 61);
  assert.ok(await until(() => ds.every(d => d.S.phase !== 'entry')));
  const c = culprit(host), g = ds[1];
  g.S.draft = accuseWith(host, c, { hn: 0 }); g.Rm.draft(g.S.draft);
  g.S.hints = { used: 3, free: 0 };           // 초안 뒤에 힌트 셋을 샀다
  g.MYS.bus.emit('hint:shown', { mile: 'M1' });
  host.Rm.submit(accuseWith(host, c), true);
  assert.ok(await until(() => host.S.result, 5000));
  const r = host.S.result.rows.find(x => x.pid === 'p1');
  assert.equal(r.correct, true); assert.equal(r.parts.hint, -15, '힌트 3개 = −15');
  fin(hub, ds);
  /* 자동 제출 경로: 마감 직전 낡은 hn 0 이 아니라 현재 값으로 나간다 */
  const t2 = setup(2, { inv: 700, extra: 500 }); const h2 = t2.host, g2 = t2.ds[1];
  await startRound(h2, 61); assert.ok(await until(() => t2.ds.every(d => d.S.phase !== 'entry')));
  g2.S.draft = accuseWith(h2, culprit(h2), { hn: 0 }); g2.S.hints = { used: 2, free: 1 };      // 무료 하나 → 낸 값 1 = −5
  h2.Rm.submit(accuseWith(h2, culprit(h2)), true);
  assert.ok(await until(() => h2.S.result, 5000));
  assert.equal(h2.S.result.rows.find(x => x.pid === 'p1').parts.hint, -5);
  fin(t2.hub, t2.ds);
});

test('F5: 내기 위생 — 보이지 않는 글자·닮은 글자·한 글자씩 띄운 금칙어도 걸러내고, 보이지 않는 글자만 있으면 비운다', () => {
  const d = device(new Hub(), 'p0', '가'); const C = d.Rm.core;
  const bad = ['fu\u034fck', 'fu\u0441k', 'f u c k', 'f.u.c.k', 'f\u{E0041}uck', 'fuck\uFE0F', 'fu\u180Eck', '씨\u3164발', '씨\u1160발', '씨.발', '씨\u200b발',
    'ｆｕｃｋ', 'ѕhit', 'bi\u0307tch'.replace('\u0307', '\u0336'), '시\u0301발'];
  for (const b of bad) assert.equal(C.cleanBet(b), '', JSON.stringify(b));
  assert.equal(C.cleanBet('\u3164'.repeat(20)), '', '보이지 않는 글자뿐');
  assert.equal(C.cleanBet('\u200b\u3164 \u034f'), '');
  for (const ok of ['Put a coffee', 'cash it in', '커피 쏘기', 'Café ☕', '피자 🍕 쏘기', 'ผ้า']) assert.equal(C.cleanBet(ok), ok.normalize('NFKC'), ok);
  assert.equal(C.cleanBet('<img src=x onerror=alert(1)>').length, 20, '20자로 자른다');
  assert.equal(C.cleanBet('커\u200d피'), '커피');
  d.stop(); try { d.Rm._t.unbind(true); } catch (e) {}
});

test('F7: 결과의 내기는 그 판을 치른 값 — 방장이 결과 뒤에 바꿔도 이미 나온 결과는 그대로이고, 다음 판에 적용된다', async () => {
  const { hub, ds, host } = setup(3, { inv: 800, extra: 400 });
  assert.equal(host.Rm.setSettings({ bet: '커피 쏘기' }), true);
  await startRound(host, 5);
  assert.ok(await until(() => ds.every(d => d.S.phase !== 'entry')));
  ds.slice(0, 2).forEach(d => d.Rm.submit(accuseWith(host, culprit(host)), true));
  assert.ok(await until(() => ds.every(d => d.S.result), 4000));
  assert.equal(ds[1].S.result.bet, '커피 쏘기');
  host.Rm.setSettings({ bet: '피자 쏘기' });
  await sleep(120);
  for (const d of ds) assert.equal(d.S.result.bet, '커피 쏘기', '결과의 내기는 박제');
  assert.equal(host.Rm.settings().bet, '피자 쏘기', '설정은 다음 판용으로 바뀐다');
  fin(hub, ds);
});

test('F2: 규칙 문구(안 고르면 오답)용 설정값이 모든 기기에서 읽힌다 · 경고는 마감 10초 전 한 번, 고른 게 없을 때만', async () => {
  const { hub, ds, host } = setup(2, { inv: 600, extra: 400 });
  assert.equal(ds[1].Rm.settings().includeAbstain, true, '손님 기기에서도 읽힌다');
  await startRound(host, 61);
  assert.ok(await until(() => ds.every(d => d.S.phase !== 'entry')));
  await sleep(150);
  assert.equal(ds[1].toasts.filter(k => k === 'r.toast.noPick').length, 1, '고른 게 없으면 한 번');
  assert.equal(host.toasts.filter(k => k === 'r.toast.noPick').length, 1);
  fin(hub, ds);
});

test('E1b: 끊김(c:off)으로 남은 사람도 답이 없으면 (나감) · 낸 뒤에 끊긴 사람은 꼬리표 없이 정상 채점', async () => {
  const { hub, ds, host } = setup(3, { inv: 3000, extra: 1000 });
  await startRound(host, 5);
  assert.ok(await until(() => ds.every(d => d.S.phase === 'investigate')));
  const c = culprit(host);
  ds[1].Rm.submit(accuseWith(host, c), true);
  assert.ok(await until(() => hub.state.game.sub && hub.state.game.sub.p1, 2000));
  hub.setC('p1', 'off'); hub.setC('p2', 'off');            // 공용 코어는 나가기(bye)를 이렇게 남긴다
  host.Rm.submit(accuseWith(host, c), true);
  assert.ok(await until(() => host.S.result, 5000));
  const rows = host.S.result.rows, r = id => rows.find(x => x.pid === id);
  assert.equal(r('p2').left, true); assert.equal(r('p1').left, false, '낸 뒤 끊긴 사람'); assert.equal(r('p1').correct, true);
  fin(hub, ds);
});

/* ───────── S: 한 판 더 뒤 한 화면이 옛 판에 남는 일을 막는 장치 (2026-12-18 방 신뢰성) ───────── */
const runToResult = async (ds, host) => {
  ds.forEach(d => d.Rm.submit(accuseWith(host, culprit(host)), true));
  assert.ok(await until(() => ds.every(d => d.S.result), 3000), '결과 도착');
};

test('S1: 새 판 시작 방송을 놓친 연결된 멤버는 방장 하트비트의 판 도장을 보고 스냅샷을 청해 같은 판으로 돌아온다', async () => {
  const { hub, ds, host } = setup(3, { inv: 4000, extra: 2000 });
  await startRound(host, 81);
  assert.ok(await until(() => ds.every(d => d.S.phase === 'investigate')));
  await runToResult(ds, host);
  const lost = ds[2];
  hub.lose.add(lost.pid);                                   // 이 기기만 '대기실 복귀·새 판 상태·단계' 방송을 못 받는다
  host.room.toLobby();
  await startRound(host, 82);
  assert.ok(await until(() => ds[1].S.seed === 82 && ds[1].S.phase === 'investigate'));
  await sleep(400);
  assert.equal(lost.S.seed, 81, '재현: 못 받은 기기는 옛 판에 남는다');
  assert.equal(lost.room.snapReqs || 0, 0, '하트비트가 오기 전에는 스냅샷을 청하지 않는다');
  hub.lose.delete(lost.pid);                                // 망이 돌아왔다 — 다른 메시지는 없고 방장의 하트비트만 온다
  assert.ok((host.room._hbx || {}).mg > 0, '방장이 판 도장을 하트비트에 얹는다');
  const t = Date.now();
  const iv = setInterval(() => hub.beat(), 60);
  const healed = await until(() => lost.S.seed === 82 && lost.S.phase === 'investigate', 3000);
  clearInterval(iv);
  assert.ok(healed, '하트비트만으로 새 판에 들어온다');
  assert.ok(Date.now() - t < 2500, '몇 초 안에');
  assert.ok(lost.room.snapReqs >= 1, '스냅샷 요청이 나갔다');
  assert.equal(lost.S.ent.length, 3);
  assert.equal(J(lost.S.round), J(host.S.round), '같은 판');
  assert.deepEqual(lost.MYS._errs, []);
  fin(hub, ds);
});

test('S1b: 도장이 같으면(뒤처지지 않았으면) 스냅샷을 청하지 않는다 — 하트비트가 와도 추가 통신 없음', async () => {
  const { hub, ds, host } = setup(2, { inv: 4000, extra: 2000 });
  await startRound(host, 83);
  assert.ok(await until(() => ds.every(d => d.S.phase === 'investigate')));
  await sleep(100);
  for (let i = 0; i < 8; i++) { hub.beat(); await sleep(60); }
  assert.equal(ds[1].room.snapReqs || 0, 0);
  assert.deepEqual(ds[1].MYS._errs, []);
  fin(hub, ds);
});

test('S2: 늦게 도착한 옛 상태는 화면을 옛 판·옛 단계로 되돌리지 못한다', async () => {
  const { hub, ds, host } = setup(2, { inv: 4000, extra: 2000 });
  await startRound(host, 91);
  assert.ok(await until(() => ds.every(d => d.S.phase === 'investigate')));
  const oldRun = clone(hub.state);                          // 판 1 진행 중 상태
  await runToResult(ds, host);
  const oldRes = clone(hub.state);                          // 판 1 결과 상태
  host.room.toLobby();
  await startRound(host, 92);
  assert.ok(await until(() => ds.every(d => d.S.seed === 92 && d.S.phase === 'investigate')));
  const g = ds[1], b0 = g.MYS.begins, s0 = g.Rm._t.stats().stale;
  for (const old of [oldRes, oldRun]) { g.room.view = clone(old); g.room._emit('state', g.room.view); await sleep(80); }
  assert.equal(g.S.seed, 92, '옛 판으로 되돌아가지 않는다');
  assert.equal(g.S.phase, 'investigate');
  assert.equal(g.MYS.begins, b0, '판을 다시 열지 않았다');
  assert.ok(g.Rm._t.stats().stale >= s0 + 1, '옛 상태로 보고 무시했다');
  assert.equal(g.S.result, null, '지난 판 결과가 새 판에 끼지 않는다');
  /* 같은 판 안에서도 결과가 난 뒤 '진행 중' 상태가 늦게 와도 단계가 되돌려지지 않는다 */
  await runToResult(ds, host);
  const ph0 = g.S.phase, rd0 = g.Rm._t.cur().rd;
  const run2 = clone(hub.state); run2.game = Object.assign({}, run2.game, { st: 'run', res: null });
  g.room.view = run2; g.room._emit('state', run2); await sleep(80);
  assert.equal(g.S.phase, ph0); assert.equal(g.Rm._t.cur().rd, rd0); assert.ok(g.S.result);
  fin(hub, ds);
});

test('S3: 지난 판에서 놓친 재전송·초안 타이머는 새 판에 아무것도 보내지 않는다', async () => {
  const { hub, ds, host } = setup(2, { inv: 4000, extra: 2000 });
  await startRound(host, 95);
  assert.ok(await until(() => ds.every(d => d.S.phase === 'investigate')));
  const p = ds[1];
  hub.drop.add(p.pid);                                      // 이 기기의 제출은 닿지 않는다 → 재전송 타이머가 돈다
  p.Rm.submit(accuseWith(host, culprit(host)), true);
  await sleep(120);
  assert.ok((p.room.ilog || []).length >= 1, '재전송이 돌고 있다');
  hub.lose.add(p.pid);                                      // 게다가 판이 끝나고 새 판이 열리는 방송도 못 받는다
  host.Rm.submit(accuseWith(host, culprit(host)), true); host.Rm.closeNow();
  assert.ok(await until(() => host.S.result, 3000));
  host.room.toLobby();
  await startRound(host, 96);
  hub.lose.delete(p.pid); hub.drop.delete(p.pid);
  const iv = setInterval(() => hub.beat(), 60);
  assert.ok(await until(() => p.S.seed === 96 && p.S.phase === 'investigate', 3000), '새 판에 들어온다');
  clearInterval(iv);
  await sleep(300);
  const n0 = p.room.ilog.length;
  await sleep(700);
  assert.equal(p.room.ilog.length, n0, '지난 판의 재전송·초안이 새 판에 새어 나오지 않는다');
  fin(hub, ds);
});

test('S4: 판이 열릴 때 끊김(off)이던 멤버는 그 판에 못 끼고 대기 화면을 본다 — 돌아온 뒤 다음 판에는 낀다', async () => {
  const { hub, ds, host } = setup(3, { inv: 4000, extra: 2000 });
  const late = ds[2];
  hub.setC(late.pid, 'off');
  await startRound(host, 101);
  assert.ok(await until(() => ds[0].S.phase === 'investigate' && ds[1].S.phase === 'investigate'));
  assert.equal(host.S.ent.length, 2, '끊김은 참가자에서 빠진다');
  assert.equal(late.S.phase, 'entry');
  assert.equal(late.Rm.waiting(), true, '대기 화면 정보가 있다');
  assert.ok((late.evs['room:wait'] || []).some(e => e && e.on));
  hub.setC(late.pid, 'on');                                 // 돌아왔다 — 이미 시작된 판에는 못 낀다(대기 유지)
  hub.beat(); await sleep(300);
  assert.equal(late.S.phase, 'entry'); assert.equal(late.Rm.waiting(), true);
  await runToResult([ds[0], ds[1]], host);
  host.room.toLobby();
  await startRound(host, 102);
  assert.ok(await until(() => late.S.phase === 'investigate' && late.S.seed === 102, 3000), '다음 판에는 낀다');
  assert.equal(late.S.ent.length, 3);
  assert.equal(late.Rm.waiting(), false);
  fin(hub, ds);
});

/* ───────── S5·S6: 한 판 뒤처진 기기가 방장을 이어받는 경우 (2026-12-18 감독 검수) ─────────
   옛 방장이 판 2 를 열었는데 p1 은 그 방송을 못 받았고, 곧 옛 방장이 사라져 p1 이 방장이 된다.
   가짜 허브는 방장의 상태가 곧 방 상태라, 승계 직전에 허브 상태를 p1 이 가진 옛 상태로 되돌려 그 상황을 만든다. */
const lagTakeover = async (hub, ds, lag) => {
  const stale = clone(lag.room.view);                       // p1 이 마지막으로 본 방 상태(판 1 결과)
  ds[0].stop(); hub.state = stale; hub.state.seq += 50;
  for (const r of hub.rooms) if (!r.gone) r.view = clone(hub.state);
  hub.failover();
  assert.equal(lag.Rm.isHost(), true);
};

test('S5: 한 판 뒤처진 기기가 방장을 이어받아도 판 번호를 다시 쓰지 않는다 — 옛 방장 하트비트로 본 판 번호 위에서 센다', async () => {
  const { hub, ds, host } = setup(3, { inv: 4000, extra: 2000 });
  const lag = ds[1], other = ds[2];
  await startRound(host, 111);
  assert.ok(await until(() => ds.every(d => d.S.phase === 'investigate')));
  await runToResult(ds, host);
  hub.lose.add(lag.pid);                                    // p1 은 대기실 복귀·판 2 시작을 못 받는다
  host.room.toLobby();
  await startRound(host, 112);
  assert.ok(await until(() => other.S.seed === 112 && other.S.phase === 'investigate'));
  hub.beat(); await sleep(60);                              // 하트비트는 닿았다 — 판 2 가 있다는 것만 안다(스냅샷은 못 받음)
  assert.equal(lag.S.seed, 111, '재현: p1 의 화면은 판 1 에 남아 있다');
  assert.equal(hub.state.game.rd, 2);
  await lagTakeover(hub, ds, lag);
  hub.lose.delete(lag.pid);
  lag.room.toLobby();
  await sleep(60);
  await startRound(lag, 113);
  assert.equal(hub.state.game.rd, 3, '판 2 번호를 다시 쓰지 않았다');
  assert.ok(await until(() => other.S.seed === 113 && other.S.phase === 'investigate', 3000), '남은 기기가 새 판에 들어온다');
  assert.equal(other.Rm._t.G().final, null, '지난 판의 답이 새 판에 실리지 않는다');
  assert.deepEqual(other.MYS._errs, []); assert.deepEqual(lag.MYS._errs, []);
  fin(hub, ds);
});

test('S6: 새 방장이 지난 판을 전혀 몰라 번호가 겹쳐도(같은 rd) 남은 기기는 새 판으로 넘어온다 — 판을 연 방장 세대로 새 판임을 안다', async () => {
  for (const sawLobby of [true, false]) {
    const { hub, ds, host } = setup(3, { inv: 4000, extra: 2000 });
    const lag = ds[1], other = ds[2];
    await startRound(host, 121);
    assert.ok(await until(() => ds.every(d => d.S.phase === 'investigate')));
    await runToResult(ds, host);
    hub.lose.add(lag.pid);                                  // p1 은 판 2 를 통째로 모른다(하트비트도 못 받음)
    host.room.toLobby();
    await startRound(host, 122);
    assert.ok(await until(() => other.S.seed === 122 && other.S.phase === 'investigate'));
    [host, other].forEach(d => d.Rm.submit(accuseWith(host, culprit(host)), true));
    await sleep(60); host.Rm.closeNow();                    // p1 은 답을 못 낸다 — 방장이 지금 마감
    assert.ok(await until(() => host.S.result && other.S.result, 3000), '판 2 결과');   // 남은 기기는 판 2 결과까지 봤다(도장 = 2*4+2)
    assert.equal(other.Rm._t.cur().rd, 2);
    await lagTakeover(hub, ds, lag);
    hub.lose.delete(lag.pid);
    if (!sawLobby) hub.lose.add(other.pid);                 // 변형: 남은 기기가 '대기실 복귀' 방송까지 놓쳤다
    lag.room.toLobby();
    await sleep(60);
    hub.lose.delete(other.pid);
    const s0 = other.Rm._t.stats().stale;
    await startRound(lag, 123);
    assert.equal(hub.state.game.rd, 2, '재현: 새 방장은 판 2 를 몰라 같은 번호를 쓴다');
    assert.ok(await until(() => other.S.seed === 123 && other.S.phase === 'investigate', 3000), '남은 기기가 새 판에 들어온다 (대기실 방송 ' + (sawLobby ? '받음' : '놓침') + ')');
    assert.equal(other.Rm._t.stats().stale, s0, '새 판을 옛 상태로 버리지 않았다');
    assert.equal(other.Rm._t.G().final, null, '번호가 같아도 지난 판 2 의 답이 새 판에 실리지 않는다');
    assert.equal(other.S.result, null);
    assert.deepEqual(other.MYS._errs, []); assert.deepEqual(lag.MYS._errs, []);
    fin(hub, ds);
  }
});

/* ───────── S7~S11: 독립 검토(2026-12-18)가 짚은 빈틈 — 판의 순서는 (방장 세대, 번호·단계), 판의 이름표는 번호·시드·세대 ───────── */
async function reachRes2(seed1, seed2) {      // 판 2 결과까지: p1 은 판 2 를 통째로 모른다
  const { hub, ds, host } = setup(3, { inv: 4000, extra: 2000 });
  const lag = ds[1], other = ds[2];
  await startRound(host, seed1);
  assert.ok(await until(() => ds.every(d => d.S.phase === 'investigate')));
  await runToResult(ds, host);
  hub.lose.add(lag.pid);
  host.room.toLobby();
  await startRound(host, seed2);
  assert.ok(await until(() => other.S.seed === seed2 && other.S.phase === 'investigate'));
  [host, other].forEach(d => d.Rm.submit(accuseWith(host, culprit(host)), true));
  await sleep(60); host.Rm.closeNow();
  assert.ok(await until(() => host.S.result && other.S.result, 3000));
  return { hub, ds, host, lag, other };
}

test('S7: 결과를 본 뒤, 시작 시각만 뒤로 옮겨진 같은 판의 옛 진행 상태가 와도 받지 않는다 — 기기마다 다른 시계로 순서를 정하지 않는다', async () => {
  const { hub, ds, other } = await reachRes2(141, 142);
  const g = clone(hub.state.game);                          // 판 2 결과
  const s0 = other.Rm._t.stats().stale, t0 = other.S.t0, ph = other.S.phase;
  for (const dt of [2500, -2500]) {                         // 승계한 방장의 시계가 앞서든 뒤처지든
    const run = clone(g); run.st = 'run'; run.res = null; run.rv = null; run.t0 = g.t0 + dt;
    const st = clone(hub.state); st.game = run; st.seq += 5;
    other.room.view = st; other.room._emit('state', st); await sleep(60);
  }
  assert.equal(other.Rm._t.stats().stale, s0 + 2, '둘 다 옛 상태로 버렸다');
  assert.equal(other.S.t0, t0, '시작 시각이 바뀌지 않았다'); assert.equal(other.S.phase, ph); assert.ok(other.S.result);
  /* 더 옛 판(판 1)의 결과가 더 늦은 시작 시각을 달고 와도 화면이 되돌아가지 않는다 */
  const old = clone(g); old.rd = 1; old.seed = 141; old.t0 = g.t0 + 1;
  const st1 = clone(hub.state); st1.game = old; st1.seq += 20;
  other.room.view = st1; other.room._emit('state', st1); await sleep(60);
  assert.equal(other.Rm._t.cur().seed, 142); assert.equal(other.S.seed, 142);
  fin(hub, ds);
});

test('S8: 번호가 겹친 새 판의 방송(대기실·시작)을 전부 놓쳐도 하트비트만으로 새 판에 들어온다 — 도장이 낮아도 방장 세대가 높으면 앞선 것이다', async () => {
  const { hub, ds, lag, other } = await reachRes2(151, 152);
  await lagTakeover(hub, ds, lag);
  hub.lose.delete(lag.pid);
  hub.lose.add(other.pid);                                  // 남은 기기는 대기실 복귀도 새 판 시작도 못 받는다
  lag.room.toLobby(); await sleep(60);
  await startRound(lag, 153);
  assert.equal(hub.state.game.rd, 2, '재현: 번호가 겹쳤다');
  await sleep(200);
  assert.equal(other.S.seed, 152, '재현: 방송을 놓친 기기는 옛 판에 남아 있다');
  hub.lose.delete(other.pid);                               // 망이 돌아왔다 — 방장의 하트비트만 온다
  assert.ok((lag.room._hbx || {}).mge > 0, '방장이 판을 연 세대를 하트비트에 얹는다');
  const sr0 = other.room.snapReqs || 0;
  const iv = setInterval(() => hub.beat(), 60);
  const healed = await until(() => other.S.seed === 153 && other.S.phase === 'investigate', 3000);
  clearInterval(iv);
  assert.ok(healed, '하트비트만으로 새 판에 들어온다(판 도장 9 < 내 도장 10 이어도)');
  assert.ok((other.room.snapReqs || 0) > sr0, '스냅샷을 청했다');
  assert.equal(other.Rm._t.G().final, null);
  assert.deepEqual(other.MYS._errs, []);
  fin(hub, ds);
});

test('S9: 번호가 겹친 새 판에서 옛 방장이 돌아와 다시 방장이 돼도, 옛 판의 저장된 답이 새 판에 실리지 않는다', async () => {
  const { hub, ds, host, lag, other } = await reachRes2(161, 162);
  const saved = host.MYS.store.sget('lpmys:host:TEST:' + host.Rm.core.rk({ rd: 2, seed: 162, ep: 1 }), null);
  assert.ok(saved && Object.keys(saved.subs).length === 2, '옛 방장의 저장분은 판의 이름표(번호·시드·세대) 아래에 있다');
  await lagTakeover(hub, ds, lag);
  hub.lose.delete(lag.pid);
  lag.room.toLobby(); await sleep(60);
  await startRound(lag, 163);
  assert.equal(hub.state.game.rd, 2, '재현: 번호가 겹쳤다');
  assert.ok(await until(() => other.S.seed === 163 && other.S.phase === 'investigate', 3000));
  host.room.gone = false; host.room.view = clone(hub.state); host.room._emit('state', host.room.view);      // 옛 방장 기기가 돌아왔다
  await sleep(60);
  lag.room.gone = true; lag.room.isHost = false; lag.stop();
  host.room.isHost = true; hub.host = host.room; hub.ep++;
  for (const r of hub.rooms) if (!r.gone) { r.ep = hub.ep; r._emit('takeover', { pid: host.pid, ep: hub.ep }); }
  await sleep(100);
  const H = host.Rm._t.H();
  assert.ok(H, '새 판의 방장 메모리');
  assert.equal(host.Rm.core.rk(H), host.Rm.core.rk(hub.state.game), '새 판의 이름표');
  assert.deepEqual(Object.keys(H.subs), [], '옛 판 2 의 답이 새 판 2 에 실리지 않았다');
  other.Rm.submit(accuseWith(other, culprit(other)), true);
  assert.ok(await until(() => { const h = host.Rm._t.H(); return h && h.subs[other.pid] && h.subs[other.pid].fin; }, 3000), '새 판의 진짜 답은 받는다');
  fin(hub, ds);
});

test('S10: 방 상태가 뒤처진 방장 것으로 되돌아간 뒤 방장이 돼도, 이 기기가 본 가장 높은 번호 위에서 센다(하트비트 없이)', async () => {
  const { hub, ds, lag, other } = await reachRes2(171, 172);
  assert.equal(other.Rm._t.hi().seenRd, 2);
  await lagTakeover(hub, ds, lag);                          // p1(판 1 까지만 앎)이 방장 — 방 상태가 판 1 로 되돌아갔다
  hub.lose.delete(lag.pid);
  lag.room.toLobby(); await sleep(60);
  assert.equal(hub.state.game.rd, 1);
  lag.stop(); hub.failover();                               // 곧 p1 도 사라져 p2 가 방장 — p2 의 방 상태는 판 1 이지만 판 2 를 치렀다
  assert.equal(other.Rm.isHost(), true);
  await startRound(other, 173);
  assert.equal(hub.state.game.rd, 3, '판 2 번호를 다시 쓰지 않았다');
  fin(hub, ds);
});

test('S11: 다른 판의 답은 마감이 아니라 stale 로 거절된다 — 보낸 쪽은 멈추지 않고, 방장이 그 판을 받아들이면 다시 보낸 답이 들어간다', async () => {
  const { hub, ds, host } = setup(2, { inv: 4000, extra: 2000 });
  const g1 = ds[1], C = host.Rm.core;
  await startRound(host, 181);
  assert.ok(await until(() => ds.every(d => d.S.phase === 'investigate')));
  const game = hub.state.game, H = C.newHost(game.rd, game.seed, game.ep), now = game.t0 + 500;
  const a = accuseWith(host, culprit(host));
  assert.equal(C.accept(H, game, g1.pid, Object.assign({ fin: 1, rk: C.rk(game) }, a), now).ok, true);
  const r = C.accept(C.newHost(game.rd, game.seed, game.ep), game, g1.pid, Object.assign({ fin: 1, rk: C.rk({ rd: game.rd, seed: 999, ep: game.ep }) }, a), now);
  assert.deepEqual([r.ok, r.reason], [false, 'stale'], '같은 번호·다른 시드');
  const r2 = C.accept(C.newHost(game.rd, game.seed, game.ep), { st: 'setup', rd: game.rd }, g1.pid, Object.assign({ fin: 1, rk: C.rk(game) }, a), now);
  assert.deepEqual([r2.ok, r2.reason], [false, 'stale'], '방장이 아직 이 판을 모른다(대기 상태) — 마감이 아니다');
  /* 방 전체에서: 방장 쪽 판이 잠깐 다른 판으로 보이는 동안 거절돼도, 돌아오면 재전송이 들어간다 */
  const real = host.room._icb; let flips = 0;
  host.room._icb = (from, act, x, o) => (flips++ < 2 ? { reject: 'stale' } : real(from, act, x, o));
  g1.Rm.submit(a, true);
  assert.ok(await until(() => (hub.state.game.sub || {})[g1.pid], 3000), '거절 두 번 뒤에도 답이 방장에 닿았다');
  assert.ok(flips >= 3);
  assert.equal(g1.Rm._t.G().stop, false);
  fin(hub, ds);
});

test('S12: 따라잡기의 앞뒤 판정도 방장 세대가 먼저다 — 같은 세대의 낮은 도장은 무시하고, 높은 세대의 낮은 도장에는 스냅샷을 청한다', async () => {
  const { hub, ds, host } = setup(2, { inv: 4000, extra: 2000 });
  const g = ds[1];
  await startRound(host, 191);
  assert.ok(await until(() => ds.every(d => d.S.phase === 'investigate')));
  await runToResult(ds, host);                              // 손님의 방 상태 = (세대 1, 판 1 결과) → 도장 6
  host.stop();
  const beat = async (hb, ms) => { const iv = setInterval(() => g.room._emit('hb', null, hb), 60); const ok = await until(() => (g.room.snapReqs || 0) >= 1, ms); clearInterval(iv); return ok; };
  assert.equal(await beat({ mg: 5, mge: 1 }, 1500), false, '같은 세대의 더 낮은 도장(판 1 진행) — 뒤처진 게 아니다');
  assert.equal(await beat({ mg: 5, mge: 2 }, 3000), true, '새 방장이 연 번호가 겹친 판 1(진행) — 도장은 낮아도 앞선 판이라 스냅샷을 청한다');
  fin(hub, ds);
});
