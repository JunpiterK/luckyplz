/* 「한 획 도둑」 같이 하기(84-ring-room.js) — 순수 규칙 + 가짜 방 2~4대의 흐름.
     node --test scripts/mystery/tests/ring_room.test.mjs
   화면(S.ring.steal/solve)은 가짜: 연 것을 기록해 두고 시험이 onDone 을 부른다. 방 흉내는 s1_group.test.mjs 와 같은 모양이다. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');
const CODE = ['67-s1-group.js', '80-ring-rules.js', '81-ring-code.js', '84-ring-room.js'].map(f => [f, fs.readFileSync(path.join(DIR, f), 'utf8')]);
const J = x => JSON.parse(JSON.stringify(x));      // 다른 vm 의 객체를 비교할 수 있게

function mkEl(tag) {
  const e = { tag, kids: [], attrs: {}, _text: '', style: { setProperty(k, v) { e.style[k] = v; } }, _cls: new Set(), _on: {}, parentNode: null, dataset: {}, disabled: false, value: '', offsetWidth: 1, clientWidth: 390 };
  Object.defineProperty(e, 'textContent', { get: () => e._text, set: v => { e._text = v; e.kids.forEach(k => { k.parentNode = null; }); e.kids = []; } });
  e.classList = { add: (...a) => a.forEach(x => e._cls.add(x)), remove: (...a) => a.forEach(x => e._cls.delete(x)), toggle: (x, b) => { const v = b === undefined ? !e._cls.has(x) : !!b; v ? e._cls.add(x) : e._cls.delete(x); return v; }, contains: x => e._cls.has(x) };
  e.appendChild = k => { if (k.remove) k.remove(); e.kids.push(k); k.parentNode = e; return k; };
  e.insertBefore = (k, r) => { if (k.remove) k.remove(); const i = r ? e.kids.indexOf(r) : -1; if (i < 0) e.kids.push(k); else e.kids.splice(i, 0, k); k.parentNode = e; return k; };
  e.remove = () => { if (e.parentNode) { e.parentNode.kids = e.parentNode.kids.filter(x => x !== e); e.parentNode = null; } };
  e.setAttribute = (k, v) => { e.attrs[k] = String(v); }; e.getAttribute = k => e.attrs[k] ?? null; e.addEventListener = (n, f) => { (e._on[n] ||= []).push(f); };
  const all = () => e.kids.flatMap(k => (k.kids ? [k, ...k._all()] : [])); e._all = all;
  const hit = (n, s) => { const m = /^\[data-([a-z]+)="?([^"\]]+)"?\]$/.exec(s); if (m) return n.attrs['data-' + m[1]] === m[2]; if (s[0] === '.') return s.slice(1).split('.').every(c => n._cls.has(c)); return n.tag === s; };
  e.querySelector = s => all().find(n => hit(n, s.split(' ').pop())) || null; e.querySelectorAll = s => all().filter(n => hit(n, s.split(' ').pop()));
  Object.defineProperty(e, 'firstChild', { get: () => e.kids[0] || null });
  return e;
}

function device(name, wallOff = 0) {
  const T = { now: 1_700_000_000_000 + wallOff, q: [], id: 1 };
  const html = mkEl('html'), body = mkEl('body'), host = mkEl('div'), lobbyEl = mkEl('div'), sess = {}, runs = [], saves = { ep: {}, env: {} };
  const el = (tag, at, kids) => { const e = mkEl(tag); for (const k in at || {}) { const v = at[k]; if (v == null) continue; if (k === 'class') String(v).split(/\s+/).filter(Boolean).forEach(c => e._cls.add(c)); else if (k === 'text') e.textContent = v; else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v); else if (k === 'style') Object.assign(e.style, v); else e.attrs[k] = String(v); } for (const c of [].concat(kids ?? [])) if (c != null) { if (typeof c === 'string') e.textContent += c; else e.appendChild(c); } return e; };
  const eps = [1, 2, 3, 4, 5, 6].map(n => ({ n, ko: '제목' + n, en: 'T' + n, accent: '#fff' }));
  const run = { on: false, prog: 0, miss: 0, start(n, o) { run.on = true; run.o = o; run.ep = n; run.miss = 0; runs.push([n, o.mode]); }, stop() { run.on = false; }, toSolo() {} };
  const dev = { name, T, run, runs, saves, sess, html, host, lobbyEl, screens: [] };
  const screen = kind => (h, o) => { const s = { kind, o, stopped: false, done: false }; dev.screens.push(s); return { stop() { s.stopped = true; } }; };
  const S = {
    el, L: ko => ko, tx: o => o.ko, lang: () => 'ko', eps, ep: n => eps.find(e => e.n === n), sfx() {}, preload() { return Promise.resolve(); }, clock: { dur: ms => Math.round(ms / 1000) + '초' }, host: () => host,
    run, stage: { d: { root: mkEl('div') }, mount() {}, unmount() {} }, hud: { menu: mkEl('button') }, ring: { steal: screen('steal'), solve: screen('solve') },
    menu: { TEASE: { 1: ['a', 'a'], 2: ['b', 'b'], 3: ['c', 'c'], 4: ['d', 'd'], 5: ['e', 'e'], 6: ['f', 'f'] }, _s: true, shown() { return this._s; }, show() { this._s = true; }, hide() { this._s = false; }, icon: () => mkEl('i'), end() {}, envelope: () => Promise.resolve() },
    save: { get: () => saves, put(f) { f(saves); }, next: () => 1, open: n => n === 1, done: () => {} }
  };
  const document = { documentElement: html, body, hidden: false, addEventListener() {}, querySelector: s => (s.includes('lpr-lb') ? lobbyEl : null) };
  const MYS = { s1: S, mods: { add() {} }, dev: { on: true, err(w, e) { (dev.errs ||= []).push(w + ' ' + (e && e.stack || e)); }, reg() {} }, ui: { vib() {} }, bus: { on() {}, emit() {} }, store: { sget: (k, d) => (k in sess ? JSON.parse(sess[k]) : d), sset: (k, v) => { sess[k] = JSON.stringify(v); } } };
  const setT = (f, ms) => { const id = T.id++; T.q.push({ id, at: T.now + (ms || 0), f }); return id; }, clr = id => { T.q = T.q.filter(x => x.id !== id && x.of !== id); };
  const FakeDate = class extends Date { constructor(...a) { super(...(a.length ? a : [T.now])); } static now() { return T.now; } };
  const win = { MYS, LpRoomsQ: [], addEventListener() {} };
  const ctx = vm.createContext({ window: win, document, location: { search: '', hash: '' }, setTimeout: setT, clearTimeout: clr, setInterval: (f, ms) => { const id = T.id++; const g = () => { T.q.push({ id: T.id++, of: id, at: T.now + ms, f: () => { g(); f(); } }); }; g(); return id; }, clearInterval: clr, Date: FakeDate, console });
  for (const [f, c] of CODE) vm.runInContext(c, ctx, { filename: f });
  dev.S = S; dev.MYS = MYS; dev.Gp = S.group; dev.RR = S.ringRoom; dev.G = MYS.ringRules; dev.K = MYS.ringCode; dev.win = win; return dev;
}

const D0 = device('core'), { G, K } = D0, Core = D0.RR.core, STAKE = D0.RR.cfg.stake;

/* 빈 판에서 실제로 훔친다(화면이 하는 일) */
function theft(g, b, who = 0) {
  for (let k = 0; k < b.g.length; k++) {
    const c = (who + k) % b.g.length;
    for (const p of g.loops(b, b.g[c].at, b.L, 60)) { const th = g.theft(b, p); if (th) { const z = g.seal(th, th.opts[0].v); return { b: z.b, say: z.say, th: 0, im: 0 }; } }
  }
  throw new Error('훔칠 길이 없다');
}
const seeded = (ent, extra) => { const g = Core.newGame({ rd: 1, ep: 1000, t0: 5000, ent, nm: {}, seed: 12345, lv: 2 }); return Object.assign(g, extra); };
const codeFor = (g, who) => K.pack(theft(G, J(Core.board(g)), who));
const withCases = (ent, who = ent) => { const g = seeded(ent); who.forEach((p, i) => { g.cs[p] = codeFor(g, i); }); return g; };

test('나누기: 내 것은 없고 셋씩, 모두 냈으면 사건마다 푸는 사람 수가 같다', () => {
  for (const n of [2, 3, 4, 7, 12]) {
    const ent = Array.from({ length: n }, (_, i) => 'p' + String(i).padStart(2, '0')), a = Core.assign(withCases(ent)), by = {};
    for (const p of ent) { assert.equal(a.as[p].length, 3); assert.ok(!a.as[p].includes(p)); assert.equal(new Set(a.as[p]).size, 3); a.as[p].forEach(k => { if (k[0] !== 'h') by[k] = (by[k] || 0) + 1; assert.ok(a.cs[k], k); }); }
    assert.deepEqual(Object.values(by), ent.map(() => Math.min(3, n - 1)), 'n=' + n);
  }
});
test('안 낸 사람의 자리는 집 사건이 채우고, 집 사건은 모두 같고 풀 수 있는 판이다', () => {
  const g = withCases(['a', 'b', 'c', 'd'], ['a']), a = Core.assign(g);
  assert.deepEqual(J(a.as.a), ['h0', 'h1', 'h2']); assert.deepEqual(J(a.as.b), ['a', 'h0', 'h1']); assert.equal(a.cs.b, undefined);
  for (const k of ['h0', 'h1', 'h2']) { assert.ok(K.check(K.unpack(a.cs[k])).ok); assert.equal(a.cs[k], device('x').RR.core.house(g.seed, g.lv, +k[1]), '다른 기기도 같은 사건'); }
  assert.deepEqual(J(Core.assign(seeded(['a'])).as.a), ['h0', 'h1', 'h2'], '혼자여도 셋');
});
test('사건 받기: 망가진 글자·남의 판·남의 말버릇·답 없는 판은 거절', () => {
  const g = seeded(['a', 'b']), good = codeFor(g, 0), x = c => ({ rk: Core.rk(g), code: c });
  assert.equal(Core.submit(g, 'a', x(good)).ok, true);
  for (const bad of ['', 'x'.repeat(40), good.slice(0, -1) + (good.endsWith('a') ? 'b' : 'a'), 7, null, { length: 40 }]) assert.equal(Core.submit(g, 'a', x(bad)).reason, 'bad');
  const other = seeded(['a', 'b'], { seed: 999 }); assert.equal(Core.submit(g, 'a', x(codeFor(other, 0))).reason, 'bad', '다른 빈 판');
  const cs = K.unpack(good);
  const moved = J(cs); moved.b.x = []; assert.equal(Core.submit(g, 'a', x(K.pack(moved))).reason, 'bad', '가구를 치운 판');
  const kinds = J(cs); kinds.b.g.forEach((q, i) => { q.k = 'd'; kinds.say[i] = 0; }); assert.equal(Core.submit(g, 'a', x(K.pack(kinds))).reason, 'bad', '말버릇을 바꾼 판');
  const loud = J(cs); loud.say = loud.b.g.map(q => ({ t: (1 << loud.b.L) - 2, d: 15 }[q.k] ?? loud.b.L - 1)); assert.equal(Core.submit(g, 'a', x(K.pack(loud))).reason, 'bad', '도둑이 될 수 있는 사람이 없는 판');
  assert.equal(Core.submit(g, 'z', x(good)).reason, 'notin'); assert.equal(Core.submit(g, 'a', { rk: 'no', code: good }).reason, 'stale');
  g.cs.a = good; assert.equal(Core.submit(g, 'a', x('garbage')).dup, true);
  g.ph = 'solve'; assert.equal(Core.submit(g, 'b', x(good)).reason, 'closed');
});
test('결과 받기: 중복은 첫 것이 남고, 마감 뒤·이상한 값·없는 사건은 거절', () => {
  const g = withCases(['a', 'b']); Object.assign(g, Core.assign(g), { ph: 'solve' }); const x = o => ({ rk: Core.rk(g), i: 1, ok: true, ms: 30000, miss: 0, ...o });
  const r = Core.result(g, 'a', x()); assert.deepEqual(J(r.v), [1, 30000, 0]); Core.record(g, 'a', r.i, r.v); assert.deepEqual(J(g.fin.a), [null, [1, 30000, 0]]);
  assert.equal(Core.result(g, 'a', x({ ms: 1 })).dup, true); Core.record(g, 'a', 1, [1, 1, 0]); assert.equal(g.fin.a[1][1], 30000);
  for (const bad of [{ i: 3 }, { i: -1 }, { i: 0.5 }, { i: '0' }, { i: 0, ms: 'x' }, { i: 0, ms: NaN }, { i: 0, miss: null }]) assert.equal(Core.result(g, 'a', x(bad)).reason, 'bad', JSON.stringify(bad));
  assert.deepEqual(J(Core.result(g, 'b', x({ ms: 9e9, miss: -4 })).v), [1, STAKE, 0]);
  assert.equal(Core.result(g, 'z', x()).reason, 'notin'); g.st = 'res'; assert.equal(Core.result(g, 'b', x({ i: 0 })).reason, 'closed');
});
test('점수: 되찾은 것 + 훔친 것, 합이 맞고 꼴찌가 벌칙, 나간 사람이 손 못 댄 것은 안 센다', () => {
  const g = withCases(['a', 'b', 'c', 'd']); Object.assign(g, Core.assign(g), { ph: 'solve' });
  g.fin = { a: [[1, 20000, 0], [1, 30000, 2], [0, STAKE, 0]], b: [[1, 50000, 0], [1, 50000, 0], [1, 50000, 0]], c: [[1, 90000, 3], null, null] };
  const s = Core.score(g, {}), by = Object.fromEntries(J(s.rows).map(r => [r[0], r]));
  assert.equal(by.a[3], 80000 + 40000 + 0); assert.equal(by.b[3], 150000); assert.equal(by.c[3], K.back(90000, 3, STAKE)); assert.equal(by.d[3], 0);
  const back = s.rows.reduce((n, r) => n + r[3], 0), stole = s.rows.reduce((n, r) => n + r[4], 0);
  assert.equal(back + stole, 12 * STAKE, '사건마다 걸린 시간은 되찾거나 빼앗기거나');
  s.rows.forEach(r => assert.equal(r[2], r[3] + r[4])); assert.deepEqual(J(s.lose), [s.rows[3][0]]); assert.ok(s.best[1] > 0);
  const gone = Core.score(g, { c: 1, d: 1 }), total = gone.rows.reduce((n, r) => n + r[3] + r[4], 0);
  assert.equal(total, 7 * STAKE, 'c 는 낸 것 하나, d 는 없음'); assert.deepEqual(J(gone.rows.slice(-2).map(r => [r[0], r[6]])).map(x => x[1]), [1, 1]);
});
test('12명의 방 상태 크기', () => {
  const ent = Array.from({ length: 12 }, (_, i) => 'pid-' + String(i).padStart(8, '0')), g = withCases(ent); g.nm = Object.fromEntries(ent.map((p, i) => [p, '열두글자이름' + i])); g.bet = '커피 사기';
  Object.assign(g, Core.assign(g), { ph: 'solve' }); ent.forEach(p => { g.fin[p] = [[1, 99999, 12], [1, 99999, 12], [1, 99999, 12]]; }); g.res = Core.score(g, {}); g.st = 'res';
  const n = Buffer.byteLength(JSON.stringify(g)); console.log('  state bytes (12 players, finished):', n); assert.ok(n < 6000, String(n));
});

/* ═══ 가짜 방 ═══ */
class Net {
  constructor() { this.m = new Map(); this.st = { phase: 'lobby', roster: [], game: null }; this.ep = 1000; this.q = []; this.off = {}; this.cut = new Set(); }
  join(dev, pid, role) {
    const net = this, on = {}, r = {
      code: 'ABC123', gameId: 'mystery', me: { pid }, get isHost() { return net.host === pid; }, get ep() { return net.view(pid).ep; }, _off: 0,
      state: () => net.view(pid).st, roster: () => net.view(pid).st.roster, clock: () => dev.T.now + (net.host === pid ? 0 : net.off[pid] || 0),
      setState(f) { if (net.host !== pid) return; const s = structuredClone(net.st); f(s); net.st = J(s); net.push(); },
      start() { if (net.host !== pid) return; r.setState(s => { s.phase = 'starting'; }); r.setState(s => { s.phase = 'playing'; }); },
      end() { r.setState(s => { s.phase = 'result'; }); }, toLobby() { r.setState(s => { s.phase = 'lobby'; }); }, leave() {},
      intent(a, x) { return new Promise(res => { net.q.push(() => { const h = net.m.get(net.host); if (!h || net.cut.has(pid) || net.cut.has(net.host)) { res({ ok: false, reason: 'timeout' }); return; } const q = h.intent && h.intent({ p: pid }, a, J(x)); res(q && q.reject ? { ok: false, reason: q.reject } : { ok: true }); }); }); },
      onIntent(f) { net.m.get(pid).intent = f; }, hb(k, v) { net.m.get(pid).hb[k] = v; }, _snapReq() { net.view(pid, true); r._emit('state'); },
      on(n, f) { (on[n] ||= []).push(f); return () => { on[n] = on[n].filter(x => x !== f); }; }, _emit(n, ...a) { (on[n] || []).slice().forEach(f => f(...a)); }
    };
    this.m.set(pid, { dev, r, hb: {}, v: null }); this.st = structuredClone(this.st); this.st.roster.push({ p: pid, n: dev.name, r: role, c: 'on' }); if (role === 'host') this.host = pid; this.push(); return r;
  }
  view(pid, fresh) { const m = this.m.get(pid); if (!m.v || fresh || pid === this.host) m.v = { st: structuredClone(this.st), ep: this.ep }; return m.v; }
  push() { for (const [pid, m] of this.m) { if (this.cut.has(pid)) continue; m.v = { st: structuredClone(this.st), ep: this.ep }; m.r._emit('state'); } }
  beat() { for (const [pid] of this.m) { if (this.cut.has(pid)) continue; for (const [o, k] of this.m) if (o !== pid && !this.cut.has(o)) k.r._emit('hb', pid === this.host ? null : pid, { ...this.m.get(pid).hb }); } }
}
async function adv(net, devs, ms, step = 100) {
  const end = devs[0].T.now + ms;
  while (devs[0].T.now < end) {
    for (const d of devs) { d.T.now += step; for (;;) { const i = d.T.q.findIndex(x => x.at <= d.T.now); if (i < 0) break; const [x] = d.T.q.splice(i, 1); x.f(); } }
    if ((net.k = (net.k || 0) + 1) % 10 === 0) net.beat();
    for (const f of net.q.splice(0)) f(); await new Promise(r => setImmediate(r));
  }
}
function attach(dev, room) { const UI = { on() { return () => {}; }, config(c) { dev.cfg = c; }, room: () => room, openHub() {} }; for (const f of dev.win.LpRoomsQ) f({ adapter(a) { dev.adapter = a; } }, UI); }
function party(n, offs = []) {
  const net = new Net(), devs = [], rooms = [], ids = ['a', 'b', 'c', 'd'].slice(0, n), names = ['방장', '보노', '초코', '단비'];
  ids.forEach((p, i) => { const d = device(names[i], offs[i] || 0); net.off[p] = (offs[0] || 0) - (offs[i] || 0); const r = net.join(d, p, i ? 'player' : 'host'); if (!i) { attach(d, r); r.setState(s => { s.game = d.adapter.initGame(); }); } else attach(d, r); devs.push(d); rooms.push(r); });
  return { net, devs, rooms };
}
const ringStart = async (net, devs) => { net.m.get(net.host).r.setState(s => { s.game.kind = 'ring'; }); devs[0].cfg.onStart(net.m.get(net.host).r); await adv(net, devs, 4200); };
const live = d => d.screens.filter(s => !s.stopped && !s.done).at(-1);
const stealNow = (d, who = 0) => { const s = live(d); assert.equal(s && s.kind, 'steal', d.name + ' 훔치는 화면'); s.done = true; s.o.onDone(theft(d.G, J(s.o.b), who)); };
const solveNow = (d, ok = true, ms = 20000, miss = 0) => { const s = live(d); assert.equal(s && s.kind, 'solve', d.name + ' 잡는 화면'); s.done = true; s.o.onDone({ ok, ms, miss }); };
async function solveAll(net, devs, who, f = () => [true, 20000, 0]) { for (let i = 0; i < 3; i++) { for (const d of who) solveNow(d, ...f(d, i)); await adv(net, devs, 900); } }
const board = d => d.host.kids.find(k => k._cls.has('s1-rb'));
const press = (d, k) => { const b = board(d).querySelector('[data-k=' + k + ']'); assert.ok(b, k); b._on.click[0](); };
const noErr = devs => devs.forEach(d => assert.deepEqual(d.errs || [], [], d.name));
const G3 = net => net.st.game;

for (const n of [2, 4]) test(n + '대: 훔치고 → 나눠 받아 풀고 → 결과, 그다음 한 번 더', async () => {
  const { net, devs } = party(n, [0, 90000, -40000, 7000]);
  await ringStart(net, devs);
  assert.equal(G3(net).v, 3); assert.equal(G3(net).ph, 'steal'); for (const d of devs) { assert.equal(live(d).kind, 'steal', d.name); assert.deepEqual(J(live(d).o.b), J(live(devs[0]).o.b), '모두 같은 판'); assert.ok(live(d).o.left() > 65000 && live(d).o.left() <= 75000, String(live(d).o.left())); }
  devs.forEach((d, i) => stealNow(d, i)); await adv(net, devs, 5200);
  assert.equal(G3(net).ph, 'solve'); assert.equal(Object.keys(G3(net).cs).filter(k => k[0] !== 'h').length, n);
  for (const d of devs) { assert.equal(live(d).kind, 'solve'); assert.equal(live(d).o.stake, STAKE); assert.ok(live(d).o.left() > 90000 && live(d).o.left() <= STAKE); }
  await solveAll(net, devs, devs, (d, i) => [true, 10000 * (devs.indexOf(d) + 1), 0]);
  assert.equal(G3(net).st, 'res'); assert.equal(net.st.phase, 'result'); assert.equal(G3(net).res.rows.length, n);
  // 남의 사건은 되찾거나 빼앗기거나(합 = 한 건), 집 사건에서 잃은 시간은 누구 것도 아니다
  let want = 0; devs.forEach((d, i) => { const p = 'abcd'[i]; G3(net).as[p].forEach(k => { want += k[0] === 'h' ? STAKE - 10000 * (i + 1) : STAKE; }); });
  assert.equal(G3(net).res.rows.reduce((a, r) => a + r[2], 0), want);
  for (const d of devs) assert.ok(board(d), d.name + ' 결과판');
  press(devs[0], 'again'); await adv(net, devs, 4200);
  assert.equal(G3(net).rd, 2); assert.equal(G3(net).ph, 'steal'); assert.deepEqual(G3(net).fin, {}); for (const d of devs) { assert.equal(live(d).kind, 'steal'); assert.ok(!board(d)); } noErr(devs);
});
test('한 사람이 끝내 안 훔치면: 시간이 다 된 뒤 3초에 넘어가고 집 사건이 채운다', async () => {
  const { net, devs } = party(4); await ringStart(net, devs); devs.slice(0, 3).forEach((d, i) => stealNow(d, i));
  await adv(net, devs, 70000); assert.equal(G3(net).ph, 'steal'); const s = live(devs[3]); assert.ok(s.o.left() < 5000); await adv(net, devs, 5000);
  assert.equal(G3(net).ph, 'steal', '유예 3초'); s.done = true; s.o.onDone(null); await adv(net, devs, 3000);
  assert.equal(G3(net).ph, 'solve'); assert.equal(G3(net).cs.d, undefined); assert.ok(Object.values(G3(net).as).every(a => a.length === 3)); assert.ok(G3(net).as.a.includes('h0'), 'd 의 자리');
  await adv(net, devs, 4000); assert.equal(live(devs[3]).kind, 'solve', '안 낸 사람도 푼다'); noErr(devs);
});
test('잡는 중에 한 사람이 나가면 20초 뒤에는 기다리지 않는다', async () => {
  const { net, devs } = party(4); await ringStart(net, devs); devs.forEach((d, i) => stealNow(d, i)); await adv(net, devs, 5200);
  solveNow(devs[3], true, 5000); await adv(net, devs, 1200); net.cut.add('d'); net.st.roster.find(m => m.p === 'd').c = 'off'; net.push();
  await solveAll(net, devs, devs.slice(0, 3)); assert.equal(G3(net).st, 'run'); await adv(net, devs, 21000); assert.equal(G3(net).st, 'res');
  const last = G3(net).res.rows.at(-1); assert.equal(last[0], 'd'); assert.equal(last[6], 1); assert.equal(G3(net).res.rows.reduce((a, r) => a + r[2], 0), 10 * STAKE); noErr(devs.slice(0, 3));
});
for (const when of ['steal', 'solve']) test('방장이 ' + when + ' 중에 끊기면 다음 사람이 이어받아 끝낸다', async () => {
  const { net, devs, rooms } = party(4, [0, 120000, -30000, 0]); await ringStart(net, devs);
  if (when === 'solve') { devs.forEach((d, i) => stealNow(d, i)); await adv(net, devs, 5200); solveNow(devs[0]); await adv(net, devs, 1000); }
  const t0 = G3(net).t0; net.cut.add('a'); net.st = structuredClone(net.st); net.st.roster.find(m => m.p === 'a').c = 'off'; net.host = 'b'; net.ep = 2000;
  rooms[1]._off = net.off.b; net.off = { c: -30000 - 120000 * -1 - 0, d: 120000 }; net.off.c = 120000 + 30000; net.push(); rooms[1]._emit('takeover'); await adv(net, devs, 600);
  assert.equal(G3(net).t0, t0 + 120000, '판의 시각이 새 방장 시계로'); assert.equal(G3(net)._sh, 2000);
  const rest = devs.slice(1);
  if (when === 'steal') { rest.forEach(d => assert.ok(Math.abs(live(d).o.left() - (75000 - 600 - 600)) < 3000, d.name + live(d).o.left())); rest.forEach((d, i) => stealNow(d, i)); await adv(net, devs, 25000); assert.equal(G3(net).ph, 'solve'); await adv(net, devs, 4000); }
  await solveAll(net, devs, rest); await adv(net, devs, 22000); assert.equal(G3(net).st, 'res');
  assert.equal(G3(net).res.rows.length, 4); if (when === 'solve') assert.equal(G3(net).res.rows.find(r => r[0] === 'a')[5], 1, '옛 방장이 푼 것은 남는다'); noErr(rest);
});
function reload(net, devs, i, pid) {
  const old = devs[i], d = device(old.name); Object.assign(d.sess, old.sess); d.T.now = old.T.now; net.m.delete(pid); net.st.roster = net.st.roster.filter(m => m.p !== pid); attach(d, net.join(d, pid, 'player')); devs[i] = d; return d;
}
test('새로고침: 낸 사건과 받아들여진 결과가 남고, 보던 사건의 시간은 이어 간다', async () => {
  const { net, devs } = party(2); await ringStart(net, devs); stealNow(devs[1]); await adv(net, devs, 900); const mine = G3(net).cs.b; assert.ok(mine);
  let B = reload(net, devs, 1, 'b'); await adv(net, devs, 900); assert.equal(live(B), undefined, '다시 훔치지 않는다'); assert.ok(board(B)); assert.equal(G3(net).cs.b, mine);
  stealNow(devs[0]); await adv(net, devs, 5200); solveNow(B, true, 12000); await adv(net, devs, 30000); live(B).o.onMiss(1); live(B).o.onMiss(2);
  B = reload(net, devs, 1, 'b'); await adv(net, devs, 900); const s = live(B); assert.equal(s.o.title, '사건 2/3'); assert.equal(s.o.miss, 2, '헛다리도 그대로'); assert.ok(s.o.left() < 72000 && s.o.left() > 60000, '둘째 사건 시계가 이어진다 ' + s.o.left());
  /* 진짜 잡는 화면은 '판돈 − 남은 시간'을 쓴 시간으로 알려 준다(새로고침 앞의 시간이 이미 들어 있다) */
  { const spent = STAKE - s.o.left(); solveNow(B, true, spent); await adv(net, devs, 900); assert.ok(G3(net).fin.b[1][1] > 30000 && G3(net).fin.b[1][1] < 34000, '새로고침 앞의 시간을 한 번만 센다 ' + G3(net).fin.b[1][1]); assert.equal(G3(net).fin.b[0][1], 12000); }
  await adv(net, devs, STAKE + 25000, 200); assert.equal(G3(net).fin.b[2][0], 0, '화면이 끝을 안 알려도 그 사건은 잃는다'); assert.ok(B.screens.at(-1).stopped); noErr([devs[0], B]);
});
test('끊긴 동안의 결과는 다시 보내고, 마감 뒤의 것은 버려진다', async () => {
  const { net, devs, rooms } = party(2); await ringStart(net, devs); devs.forEach((d, i) => stealNow(d, i)); await adv(net, devs, 5200);
  net.cut.add('b'); solveNow(devs[1], true, 9000); await adv(net, devs, 6000); assert.ok(!G3(net).fin.b); net.cut.delete('b'); net.push(); await adv(net, devs, 8000); assert.equal(G3(net).fin.b[0][1], 9000);
  devs[0].RR.close(); await adv(net, devs, 600); assert.equal(G3(net).st, 'res'); const r = await Promise.all([rooms[1].intent('caught', { rk: devs[0].RR.core.rk(G3(net)), i: 1, ok: true, ms: 1, miss: 0 }), adv(net, devs, 300)]);
  assert.equal(r[0].reason, 'closed'); assert.ok(live(devs[1]) === undefined && board(devs[1])); noErr(devs);
});
test('늦게 온 사람은 구경하고 다음 판부터, 못 들은 손님은 도장을 보고 따라온다', async () => {
  const { net, devs } = party(2); net.cut.add('b'); await ringStart(net, devs); assert.equal(devs[1].screens.length, 0); net.cut.delete('b'); await adv(net, devs, 5000); assert.equal(live(devs[1]).kind, 'steal');
  const C = device('늦이'); C.T.now = devs[0].T.now; attach(C, net.join(C, 'c', 'player')); devs.push(C); await adv(net, devs, 900); assert.equal(C.screens.length, 0); assert.ok(board(C));
  devs[0].RR.close(); await adv(net, devs, 4500); devs[0].RR.close(); await adv(net, devs, 900); press(devs[0], 'again'); await adv(net, devs, 4200); assert.equal(live(C).kind, 'steal'); noErr(devs);
});
test('대기실로 → 이야기 한 판 → 다시 대기실 → 한 획 도둑', async () => {
  const { net, devs, rooms } = party(2); const [H, B] = devs;
  await ringStart(net, devs); devs[0].RR.close(); await adv(net, devs, 4500); devs[0].RR.close(); await adv(net, devs, 900); assert.equal(G3(net).st, 'res');
  press(H, 'lobby'); await adv(net, devs, 900);
  assert.deepEqual([G3(net).v, G3(net).st, G3(net).kind, G3(net).rd], [2, 'setup', 'ring', 1]); for (const d of devs) { assert.ok(!board(d), d.name); assert.ok(d.S.menu.shown()); }
  const box = () => H.lobbyEl.querySelector('.s1-lob'); assert.ok(box().querySelector('[data-k=kring]')._cls.has('on')); assert.ok(!box().querySelector('.eps'));
  box().querySelector('[data-k=kstory]')._on.click[0](); await adv(net, devs, 300); assert.equal(G3(net).kind, undefined); assert.ok(box().querySelector('.eps'));
  H.cfg.onStart(rooms[0]); await adv(net, devs, 4200); assert.equal(G3(net).v, 2); assert.equal(G3(net).rd, 2); for (const d of devs) assert.deepEqual(d.runs.at(-1), [1, 'room'], d.name);
  for (const d of devs) d.run.o.onend({ ep: 1, miss: 0, ms: 60000, stars: 3, choices: {} }); await adv(net, devs, 1500); assert.equal(G3(net).st, 'res');
  rooms[0].toLobby(); await adv(net, devs, 900); box().querySelector('[data-k=kring]')._on.click[0](); await adv(net, devs, 300);
  const before = B.screens.length; H.cfg.onStart(rooms[0]); await adv(net, devs, 4200); assert.equal(G3(net).v, 3); assert.equal(G3(net).rd, 3); assert.equal(B.screens.length, before + 1); assert.equal(live(B).kind, 'steal'); assert.ok(!B.run.on); noErr(devs);
});
test('이야기를 먼저 한 방에서도 한 획 도둑이 열린다', async () => {
  const { net, devs, rooms } = party(2); const [H] = devs; H.cfg.onStart(rooms[0]); await adv(net, devs, 4200); for (const d of devs) d.run.o.onend({ ep: 1, miss: 0, ms: 60000, stars: 3, choices: {} }); await adv(net, devs, 1500);
  rooms[0].toLobby(); await adv(net, devs, 900); await ringStart(net, devs); assert.equal(G3(net).rd, 2); for (const d of devs) assert.equal(live(d).kind, 'steal', d.name); noErr(devs);
});
