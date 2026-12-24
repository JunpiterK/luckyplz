/* 10분 사건부 시즌 1 — 같이 하기 규칙(67-s1-group.js 의 Gp.core)과 방 두 대의 상태 흐름.
     node --test scripts/mystery/tests/s1_group.test.mjs            (몇 초)
   앞 절반은 순수 규칙, 뒤 절반은 가짜 방(FakeRoom) 위에서 실제 모듈을 두세 벌 띄워 본다 — 화면은 최소 DOM 흉내. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', '67-s1-group.js');
const CODE = fs.readFileSync(SRC, 'utf8');

/* ── 최소 DOM ── */
function mkEl(tag) {
  const e = { tag, kids: [], attrs: {}, style: { setProperty(k, v) { e.style[k] = v; } }, _cls: new Set(), _on: {}, parentNode: null, textContent: '', dataset: {}, disabled: false, value: '', offsetWidth: 1, clientWidth: 390 };
  e.classList = { add: (...a) => a.forEach(x => e._cls.add(x)), remove: (...a) => a.forEach(x => e._cls.delete(x)), toggle: (x, b) => { const v = b === undefined ? !e._cls.has(x) : !!b; v ? e._cls.add(x) : e._cls.delete(x); return v; }, contains: x => e._cls.has(x) };
  e.appendChild = k => { if (k.remove) k.remove(); e.kids.push(k); k.parentNode = e; return k; };
  e.insertBefore = (k, r) => { if (k.remove) k.remove(); const i = r ? e.kids.indexOf(r) : -1; if (i < 0) e.kids.push(k); else e.kids.splice(i, 0, k); k.parentNode = e; return k; };
  e.remove = () => { if (e.parentNode) { e.parentNode.kids = e.parentNode.kids.filter(x => x !== e); e.parentNode = null; } };
  e.setAttribute = (k, v) => { e.attrs[k] = String(v); }; e.getAttribute = k => e.attrs[k] ?? null; e.addEventListener = (n, f) => { (e._on[n] ||= []).push(f); };
  const all = () => e.kids.flatMap(k => (k.kids ? [k, ...k._all()] : [])); e._all = all;
  const hit = (n, s) => { const m = /^\[data-([a-z]+)="?([^"\]]+)"?\]$/.exec(s); if (m) return n.attrs['data-' + m[1]] === m[2]; if (s[0] === '.') return s.slice(1).split('.').every(c => n._cls.has(c)); return n.tag === s; };
  e.querySelector = s => all().find(n => hit(n, s.split(' ').pop())) || null; e.querySelectorAll = s => all().filter(n => hit(n, s.split(' ').pop()));
  Object.defineProperty(e, 'firstChild', { get: () => e.kids[0] || null });
  Object.defineProperty(e, 'text', { get: () => e.textContent + e.kids.map(k => k.text ?? k).join(' ') });
  return e;
}

/* 한 기기: 자기 저장소·벽시계 오프셋을 가진 창 */
function device(name, wallOff = 0) {
  const T = { now: 1_700_000_000_000 + wallOff, q: [], id: 1 };
  const html = mkEl('html'), body = mkEl('body'), host = mkEl('div'), sess = {}, runs = [], saves = { ep: {}, env: {}, at: null };
  const el = (tag, at, kids) => { const e = mkEl(tag); for (const k in at || {}) { const v = at[k]; if (v == null) continue; if (k === 'class') String(v).split(/\s+/).filter(Boolean).forEach(c => e._cls.add(c)); else if (k === 'text') e.textContent = v; else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v); else if (k === 'style') Object.assign(e.style, v); else e.attrs[k] = String(v); } for (const c of [].concat(kids ?? [])) if (c != null) { if (typeof c === 'string') e.textContent += c; else e.appendChild(c); } return e; };
  const eps = [1, 2, 3, 4, 5, 6].map(n => ({ n, ko: '제목' + n, en: 'T' + n, accent: '#fff' }));
  const run = { on: false, prog: 0, miss: 0, start(n, o) { run.on = true; run.o = o; run.ep = n; run.miss = o.miss || 0; run.prog = 0; runs.push([n, o.mode, o.scene || null]); }, stop() { run.on = false; }, toSolo() { run.solo = true; } };
  const S = {
    el, L: ko => ko, tx: o => o.ko, lang: () => 'ko', eps, ep: n => eps.find(e => e.n === n), sfx() {}, preload() { return Promise.resolve(); }, clock: { dur: ms => Math.round(ms / 1000) + '초' }, host: () => host,
    run, stage: { d: { root: mkEl('div') }, mount() {}, unmount() {} }, hud: { menu: mkEl('button') },
    menu: { TEASE: { 1: ['a', 'a'], 2: ['b', 'b'], 3: ['c', 'c'], 4: ['d', 'd'], 5: ['e', 'e'], 6: ['f', 'f'] }, _s: true, shown() { return this._s; }, show() { this._s = true; }, hide() { this._s = false; }, icon: () => mkEl('i'), end() {}, envelope: n => { if (dev.env) saves.env[n] = dev.env; return Promise.resolve(); } },
    save: { get: () => saves, put(f) { f(saves); }, next: () => 1, open: n => n === 1 || !!saves.ep[n - 1], done: () => {} }
  };
  const dev = { name, T, S, run, runs, saves, sess, html, env: '' };
  const document = { documentElement: html, body, hidden: false, _on: {}, addEventListener(n, f) { (document._on[n] ||= []).push(f); }, querySelector: () => null };
  const MYS = { s1: S, mods: { add() {} }, dev: { on: true, err(w, e) { (dev.errs ||= []).push(w + ' ' + (e && e.stack || e)); }, reg() {} }, ui: { vib() {} }, bus: { on() {}, emit() {} }, store: { sget: (k, d) => (k in sess ? JSON.parse(sess[k]) : d), sset: (k, v) => { sess[k] = JSON.stringify(v); } } };
  const setT = (f, ms) => { const id = T.id++; T.q.push({ id, at: T.now + (ms || 0), f }); return id; }, clr = id => { T.q = T.q.filter(x => x.id !== id); };
  const FakeDate = class extends Date { constructor(...a) { super(...(a.length ? a : [T.now])); } static now() { return T.now; } };
  const win = { MYS, LpRoomsQ: [], addEventListener() {} };
  const ctx = vm.createContext({ window: win, document, location: { search: '', hash: '' }, setTimeout: setT, clearTimeout: clr, setInterval: (f, ms) => { const id = T.id++; const g = () => { T.q.push({ id, at: T.now + ms, f: () => { g(); f(); } }); }; g(); return id; }, clearInterval: clr, Date: FakeDate, console, Promise, Math, JSON, Object, Array, String, Number, isFinite, RegExp, Error });
  vm.runInContext(CODE, ctx, { filename: '67-s1-group.js' });
  dev.Gp = S.group; dev.win = win; return dev;
}
const Core = device('core').Gp.core;

const mk = o => Object.assign(Core.newGame({ rd: 1, ep: 1000, n: 2, t0: 5000, ent: ['a', 'b', 'c'], nm: { a: 'A', b: 'B', c: 'C' }, bet: '커피', ev: {} }), o || {});

test('이름표와 앞뒤: 번호·화·방장 세대, 순서는 (세대, 번호·단계)', () => {
  const g = mk(); assert.equal(Core.rk(g), '1:2:1000');
  assert.ok(Core.cmp(Core.ord(mk({ st: 'res' })), Core.ord(g)) > 0);
  assert.ok(Core.cmp(Core.ord(mk({ rd: 2 })), Core.ord(mk({ st: 'res' }))) > 0);
  assert.ok(Core.cmp(Core.ord(mk({ ep: 2000, rd: 1 })), Core.ord(mk({ rd: 9, st: 'res' }))) > 0, '세대가 먼저');
  assert.equal(Core.stamp({ st: 'setup', rd: 0 }), 0);
});
test('끝낸 소식 받기: 다른 판·모르는 사람·이상한 값은 거절, 두 번째는 조용히 dup', () => {
  const g = mk(), ok = { rk: Core.rk(g), m: 1, s: 90000, e: 'clock' };
  assert.deepEqual({ ...Core.accept(g, 'a', ok).v }, { m: 1, s: 90000, e: 'clock' });
  assert.equal(Core.accept(g, 'a', { ...ok, rk: '1:3:1000' }).reason, 'stale');
  assert.equal(Core.accept(g, 'z', ok).reason, 'notin');
  assert.equal(Core.accept(g, 'a', { ...ok, s: 'x' }).reason, 'bad');
  assert.equal(Core.accept(g, 'a', { ...ok, e: '<img>' }).v.e, '');
  g.fin.a = { m: 0, s: 1, e: '' }; assert.equal(Core.accept(g, 'a', ok).dup, true);
  assert.equal(Core.accept({ ...g, st: 'setup' }, 'b', ok).reason, 'closed');
  assert.ok(Core.accept({ ...g, st: 'res' }, 'b', ok).ok, '마감 뒤에도 받되 순위는 안 바뀐다');
});
test('순위: 끝낸 사람 먼저(헛다리 → 시간), 그다음 멀리 온 사람, 나간 사람이 맨 뒤', () => {
  const g = mk({ ent: ['a', 'b', 'c', 'd', 'e'], nm: { a: 'A', b: 'B', c: 'C', d: 'D', e: 'E' } });
  g.fin = { a: { m: 2, s: 60000 }, b: { m: 0, s: 300000 } };
  const r = Core.rank(g, { c: { p: 40, m: 0 }, d: { p: 70, m: 3 }, e: { p: 90, m: 0 } }, { e: 1 });
  assert.equal(r.map(x => x.p).join(''), 'badce');
  assert.equal(r.map(x => x.r).join(''), '12345');
  g.fin.a = { m: 0, s: 300000 }; assert.equal(Core.rank(g).slice(0, 2).map(x => x.r).join(''), '11', '완전히 같으면 공동');
});
test('마감: 꼴찌 한 명만 벌칙, 혼자면 없음, 전원 공동이면 없음, 봉투가 화별로 모인다', () => {
  const g = mk(); g.fin = { a: { m: 0, s: 1000, e: 'clock' }, b: { m: 1, s: 1000, e: '' }, c: { m: 0, s: 2000, e: 'piano' } };
  const c = Core.close(g); assert.deepEqual([...c.lose], ['b']); assert.deepEqual({ ...c.ev[2] }, { a: 'clock', c: 'piano' });
  assert.deepEqual([...Core.close(mk({ ent: ['a'], fin: { a: { m: 9, s: 1 } } })).lose], []);
  assert.deepEqual([...Core.close(mk({ ent: ['a', 'b'], fin: { a: { m: 1, s: 5 }, b: { m: 1, s: 5 } } })).lose], []);
  const q = mk({ fin: { a: { m: 0, s: 1 } } }), d = Core.close(q, { b: { p: 50, m: 0 }, c: { p: 10, m: 0 } }, {}); assert.deepEqual([...d.lose], ['c'], '못 끝낸 사람 가운데 덜 온 쪽');
  assert.equal(Core.early({ 2: { a: 'chicken' }, 3: { b: 'clock', c: 'star' } }).who.join(), 'b');
});
test('기다림: 앱 전환(away)은 기다리고, 끊긴 지 20초·나간 사람은 기다리지 않는다', () => {
  const g = mk({ fin: { a: { m: 0, s: 1 } } }), off = {};
  assert.equal(Core.complete(g, { a: { c: 'on' }, b: { c: 'away' }, c: { c: 'on' } }, off, 0), false);
  assert.equal(Core.complete(g, { a: { c: 'on' }, b: { c: 'off' } }, off, 1000), false);
  assert.equal(Core.complete(g, { a: { c: 'on' }, b: { c: 'off' } }, off, 22000), true);
});
test('벌칙 문구 위생', () => {
  assert.equal(Core.cleanBet('  커피\u200b   사기  '), '커피 사기'); assert.equal(Core.cleanBet('시\u200b발'), ''); assert.equal(Array.from(Core.cleanBet('가'.repeat(50))).length, 20);
});

/* ═══ 가짜 방: 방장 상태가 진실, 배달은 큐로 늦출 수 있다 ═══ */
class Net {
  constructor() { this.m = new Map(); this.st = { phase: 'lobby', roster: [], game: null }; this.ep = 1000; this.t = 0; this.q = []; this.off = {}; }
  join(dev, pid, role) {
    const net = this, on = {}, r = {
      code: 'ABC123', gameId: 'mystery', me: { pid }, get isHost() { return net.host === pid; }, get ep() { return net.view(pid).ep; }, _off: 0,
      state: () => net.view(pid).st, roster: () => net.view(pid).st.roster, clock: () => dev.T.now + (net.off[pid] || 0),
      setState(f) { if (net.host !== pid) return; const s = structuredClone(net.st); f(s); net.st = s; net.push(); },
      start({ countdownMs }) { if (net.host !== pid) return; r.setState(s => { s.phase = 'starting'; }); r.setState(s => { s.phase = 'playing'; }); void countdownMs; },
      end() { r.setState(s => { s.phase = 'result'; }); }, toLobby() { r.setState(s => { s.phase = 'lobby'; }); }, leave() {},
      intent(a, x) { return new Promise(res => { net.post(pid, () => { const h = net.m.get(net.host); if (!h || net.cut.has(pid)) { res({ ok: false, reason: 'timeout' }); return; } const q = h.intent && h.intent({ p: pid }, a, x); res(q && q.reject ? { ok: false, reason: q.reject } : { ok: true }); }); }); },
      onIntent(f) { net.m.get(pid).intent = f; }, hb(k, v) { const me = net.m.get(pid); me.hb[k] = v; }, _snapReq() { net.view(pid, true); r._emit('state'); },
      on(n, f) { (on[n] ||= []).push(f); return () => { on[n] = on[n].filter(x => x !== f); }; }, _emit(n, ...a) { (on[n] || []).slice().forEach(f => f(...a)); }
    };
    this.cut ||= new Set(); this.m.set(pid, { dev, r, hb: {}, v: null }); this.st = structuredClone(this.st); this.st.roster.push({ p: pid, n: dev.name, r: role, c: 'on' }); if (role === 'host') this.host = pid; this.push(); return r;
  }
  view(pid, fresh) { const m = this.m.get(pid); if (!m.v || fresh || pid === this.host) m.v = { st: structuredClone(this.st), ep: this.ep }; return m.v; }
  post(pid, f) { this.q.push(f); }
  push() { for (const [pid, m] of this.m) { if (this.cut?.has(pid)) continue; m.v = { st: structuredClone(this.st), ep: this.ep }; m.r._emit('state'); } }
  beat() { for (const [pid, m] of this.m) { if (this.cut.has(pid)) continue; for (const [o, k] of this.m) if (o !== pid && !this.cut.has(o)) k.r._emit('hb', pid === this.host ? null : pid, { ...m.hb }); } }
}
async function adv(net, devs, ms) {
  const end = devs[0].T.now + ms;
  while (devs[0].T.now < end) {
    for (const d of devs) { d.T.now += 50; for (;;) { const i = d.T.q.findIndex(x => x.at <= d.T.now); if (i < 0) break; const [x] = d.T.q.splice(i, 1); x.f(); } }
    if ((net.k = (net.k || 0) + 1) % 20 === 0) net.beat();
    for (const f of net.q.splice(0)) f(); await new Promise(r => setImmediate(r));
  }
}
function attach(dev, room) { const UI = { on() { return () => {}; }, config() {}, room: () => room, openHub() {} }; for (const f of dev.win.LpRoomsQ) f({ adapter(a) { dev.adapter = a; } }, UI); }
function trio(offs = [0, 0, 0]) {
  const net = new Net(), H = device('방장', offs[0]), A = device('아리', offs[1]), B = device('보노', offs[2]);
  net.off = { a: offs[0] - offs[1], b: offs[0] - offs[2] };
  const rh = net.join(H, 'h', 'host'), ra = net.join(A, 'a', 'player'), rb = net.join(B, 'b', 'player');
  attach(H, rh); rh.setState(s => { s.game = H.adapter.initGame(); }); attach(A, ra); attach(B, rb);
  return { net, H, A, B, devs: [H, A, B], rh, ra, rb };
}
const fin = (d, miss, ms) => d.run.o.onend({ ep: d.run.ep, miss, ms, stars: Math.max(1, 3 - miss), choices: {} });
const noErr = (...d) => d.forEach(x => assert.deepEqual(x.errs || [], [], x.name));

test('세 사람이 같은 화를 동시에 시작하고, 모두 끝나면 순위가 굳고 꼴찌가 벌칙', async () => {
  const { net, H, A, B, devs } = trio([0, 90000, -40000]);        // 벽시계가 제각각이어도
  assert.equal(H.Gp.start(2), true); await adv(net, devs, 4200);
  for (const d of devs) assert.deepEqual(d.runs, [[2, 'room', null]], d.name);
  A.env = 'clock'; fin(A, 0, 200000); await adv(net, devs, 1200); assert.equal(net.st.game.fin.a.e, 'clock');
  fin(H, 2, 150000); fin(B, 0, 260000); await adv(net, devs, 1500);
  assert.equal(net.st.game.st, 'res'); assert.equal(net.st.phase, 'result');
  assert.deepEqual(net.st.game.res.rows.map(r => r[0]), ['a', 'b', 'h']); assert.deepEqual(net.st.game.res.lose, ['h']); assert.deepEqual(net.st.game.ev, { 2: { a: 'clock' } });
  assert.equal(A.saves.ep[2].s, 3); assert.equal(H.saves.ep[2].s, 1); noErr(...devs);
});
test('다음 화: 결과에서 바로 열리고, 옛 판의 끝낸 소식은 새 판에 안 실린다', async () => {
  const { net, H, A, B, devs } = trio(); H.Gp.start(1); await adv(net, devs, 4200); [H, A, B].forEach((d, i) => fin(d, i, 100000)); await adv(net, devs, 1500);
  assert.equal(net.st.game.st, 'res'); assert.equal(H.Gp.start(2), true); await adv(net, devs, 4200);
  assert.equal(net.st.game.rd, 2); assert.deepEqual(net.st.game.fin, {}); for (const d of devs) assert.deepEqual(d.runs.at(-1), [2, 'room', null]); noErr(...devs);
});
test('답이 안 닿는 동안 계속 다시 보내고, 이어지면 적힌다', async () => {
  const { net, H, A, B, devs } = trio(); H.Gp.start(1); await adv(net, devs, 4200); net.cut.add('a'); fin(A, 0, 90000); await adv(net, devs, 9000);
  assert.ok(!net.st.game.fin.a); net.cut.delete('a'); net.push(); await adv(net, devs, 7000); assert.equal(net.st.game.fin.a.m, 0); void B; noErr(...devs);
});
test('방장이 끊겨 다음 사람이 이어받아도 판이 이어지고, 마감이 된다', async () => {
  const { net, H, A, B, devs, ra } = trio([0, 120000, 0]); H.Gp.start(1); await adv(net, devs, 4200); fin(H, 0, 80000); await adv(net, devs, 600);
  const t0 = net.st.game.t0; net.cut.add('h'); net.st = structuredClone(net.st); net.st.roster.find(m => m.p === 'h').c = 'off'; net.host = 'a'; net.ep = 2000;
  ra._off = net.off.a; net.off = { b: 120000 }; net.push(); ra._emit('takeover'); await adv(net, devs, 400);
  assert.equal(net.st.game.t0, t0 - (0 - 120000), '판의 시각이 새 방장 시계로 옮겨진다'); assert.equal(net.st.game._sh, 2000);
  fin(A, 1, 90000); fin(B, 0, 95000); await adv(net, devs, 4000);
  assert.equal(net.st.game.st, 'res'); assert.deepEqual(net.st.game.res.rows.map(r => r[0]), ['h', 'b', 'a']); noErr(A, B);
});
test('늦게 온 사람: 순위판에서 끼어들 수 있고, 새로고침하면 보던 장면부터', async () => {
  const { net, H, A, B, devs } = trio(); H.Gp.start(1); await adv(net, devs, 4200);
  const C = device('늦이'), rc = net.join(C, 'c', 'player'); attach(C, rc); devs.push(C); C.T.now = H.T.now; await adv(net, devs, 600); assert.deepEqual(C.runs, [], '들어오자마자 시작하지 않는다');
  await rc.intent && rc.intent('join', { rk: C.Gp.core.rk(net.st.game) }); await adv(net, devs, 900); assert.deepEqual(C.runs, [[1, 'room', null]]); assert.equal(net.st.game.nm.c, '늦이');
  A.run.o.onscene({ ep: 1, scene: 'two', miss: 1, ms: 40000, ch: {} });
  const A2 = device('아리'); Object.assign(A2.sess, A.sess); A2.T.now = A.T.now; net.m.delete('a'); net.st.roster = net.st.roster.filter(m => m.p !== 'a'); const ra2 = net.join(A2, 'a', 'player'); attach(A2, ra2); await adv(net, [H, A2, B, C], 900);
  assert.deepEqual(A2.runs, [[1, 'room', 'two']]); assert.equal(A2.run.miss, 1); noErr(H, A2, B, C);
});
test('못 들은 손님: 하트비트 도장을 보고 최신 상태를 청해 새 판으로 넘어온다', async () => {
  const { net, H, A, B, devs } = trio(); net.cut.add('b'); H.Gp.start(1); await adv(net, devs, 1000); net.cut.delete('b'); assert.deepEqual(B.runs, []);
  await adv(net, devs, 6000); assert.deepEqual(B.runs, [[1, 'room', null]]); void A; noErr(...devs);
});
test('방장만 마감·시작할 수 있고, 첫 완주 뒤 8분이면 저절로 마감', async () => {
  const { net, H, A, B, devs } = trio(); assert.equal(A.Gp.start(1), false); H.Gp.start(1); await adv(net, devs, 4200); A.Gp.close(); assert.equal(net.st.game.st, 'run');
  fin(A, 0, 60000); await adv(net, devs, 600); for (const d of devs) d.T.now += H.Gp.cfg.limit; await adv(net, devs, 1500); assert.equal(net.st.game.st, 'res'); assert.equal(net.st.game.res.rows[0][0], 'a'); assert.equal(net.st.game.res.lose.length, 1); void B; noErr(...devs);
});
