// 개척지 저장 연결 시험 — node --test scripts/frontier/outpost-migrate.test.mjs
// 10-core.js(v2 판·수령 접점) + 37-outpostops.js 가 OUTPOST.md 4·5.3 대로 동작하는지, 옛 저장이 안 깎이는지 본다.
//  · 옛 v1 저장 → v2 (코어 칸 불변, 옛 사본 한 번)   · 17곳 × 3종류 × 레벨 5 = 255 경우에서 코어 산출 불변
//  · 무작위 행동열 뒤에도 '절대 안 깎임'              · v2 저장은 옛 페이지에서 읽기 전용
//  · 전쟁 페이지(SZFO 없음)에서 bs 가 바이트 단위로 보존  · 내보내기·가져오기·이중 지급 없음·시계 역행·pending 캐시·키트 소급
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = (n) => path.join(here, 'src', n);
const H = 3600000;
const T0 = new Date(2026, 11, 12, 9, 0, 0).getTime();

/* ───────── 읽어 오기 ───────── */
function gitHeadCore() {
  try { return execFileSync('git', ['show', 'HEAD:scripts/frontier/src/10-core.js'], { cwd: path.join(here, '..', '..'), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch (e) { return null; }
}
// opts.cur1: 판 번호만 1 로 되돌린 '옛 페이지' · opts.core: 코어 소스 직접 지정(커밋 전 판) · opts.outpost: false = 전쟁 페이지(규칙 파일 없음)
function loadHub(opts = {}) {
  delete globalThis.SZF; delete globalThis.SZFO; delete globalThis.SZF_SCN;
  const run = (name, text) => vm.runInThisContext(text !== undefined ? text : readFileSync(SRC(name), 'utf8'), { filename: SRC(name) });
  let core = opts.core;
  if (core === undefined) { core = readFileSync(SRC('10-core.js'), 'utf8'); if (opts.cur1) { assert.ok(core.includes('const CUR = 2;')); core = core.replace('const CUR = 2;', 'const CUR = 1;'); } }
  run('10-core.js', core);
  run('20-data.js');
  if (opts.outpost !== false) { if (!opts.noData) run('22-outpostdata.js'); run('36-outpostrules.js'); run('37-outpostops.js'); }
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
const mkCode = (Z, obj) => {
  const b64 = Buffer.from(JSON.stringify(obj), 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return 'SZF1.' + b64 + '.' + Z.util.fnv1a32(b64).toString(36);
};
const KINDS = ['ice', 'foundry', 'obs'];

/* 코어 산출의 기준식(10-core.js 의 rates/accr 를 시험 안에서 다시 쓴 것 — 이 변경 전과 같은 값이어야 한다) */
function refRates(Z, s) {
  const D = Z.data; const B = D.BUILD;
  const relays = s.col.filter((c) => c.b === 'relay').length;
  const mul = 1 + Math.min(0.10, relays * (B.relay.bonus || 0.02));
  const out = { prp: 0, aly: 0, dat: 0 };
  s.col.forEach((c) => {
    const b = B[c.b]; if (!b || !b.res) return;
    const d = D.DEST[c.id];
    const eff = (!d || !d.lean || d.lean === c.b) ? 1 : D.LEAN_OFF;
    out[b.res] += b.rate * c.lv * eff * mul;
  });
  return out;
}
function refCapH(Z, s) {
  const R = Z.data.BUILD.relay;
  const relays = s.col.filter((c) => c.b === 'relay').length;
  return Math.min(12, 8 + Math.min(4, relays * (R.capH || 1)) + (s.tech.relay ? 4 : 0));
}
const refPending = (Z, now) => {
  const s = Z.save.get(); const r = refRates(Z, s);
  const h = Math.min(now - s.claim, refCapH(Z, s) * H) / H;
  const f = (k) => Math.floor(r[k] * h + (s.carry[k] || 0) + 1e-9);
  return { prp: f('prp'), aly: f('aly'), dat: f('dat') };
};

/* 개척지를 실제로 지어 본다: 패널·거주·제련로·온실·시추기·분해기 (시계를 앞으로 돌리며) */
function buildStarter(Z, id, aly = 3000) {
  const O = Z.outpostOps;
  Z.save.commit((s) => { s.res.aly += aly; s.res.dat += 50; });
  assert.equal(O.ensure(id).ok, true);
  const go = (code, x, y) => { const r = O.place(id, code, x, y); assert.equal(r.ok, true, code + ' ' + x + ',' + y + ' ' + r.why); clock += 10 * 60000; return r; };
  go('sol', 2, 5); go('sol', 4, 5); go('sol', 3, 5);
  go('hab', 1, 6); go('smelt', 2, 4);
  assert.equal(O.survey.start(id).ok, true); assert.equal(O.survey.done(id, { auto: true }).ok, true);
  go('drill', 4, 6); go('elec', 5, 6); go('gh', 1, 5);
  assert.equal(O.plant(id, 1, 5, 0, 1).ok, true);
}
const corePending = (Z) => { const s = Z.save.get(); return refPending(Z, clock); };

/* ───────── ① 옛 v1 저장 → v2 ───────── */
test('v1 save migrates to v2: every core field unchanged, bs appears with defaults, one v1 backup', () => {
  // 진짜 옛 저장을 만든다: 판 번호만 1 인 옛 페이지로 쓴 것
  const st = mkStore();
  const { Z: A } = boot({ cur1: true }, st);
  clock = T0;
  A.save.reset();
  A.save.commit((s) => {
    s.res = { prp: 77, aly: 345, dat: 12 }; s.tech.hull = 1; s.sec.open = 2; s.claim = T0 - 3 * H; s.carry = { prp: 0.5, aly: 0, dat: 0.25 };
    s.mis.m01 = { s: 7, b: 1200, t: 3, f: 1 }; s.mis.m02 = { s: 1, b: 10, t: 1, f: 0 };
    s.col = [{ id: 'm01', b: 'ice', lv: 3 }, { id: 'm06', b: 'foundry', lv: 2 }];
    s.bloc = { id: 'league', since: 4, n: 1, chg: 2, next: '', eff: 0 }; s.set.pilot = 'kai'; s.set.lang = 'ko';
    s.codex = [5, 9]; s.stats.flights = 8;
  });
  { const o1 = JSON.parse(st.get('szf_save')); delete o1.bs; st.set('szf_save', JSON.stringify(o1)); }   // 진짜 옛 모양: bs 칸이 없다
  const raw1 = st.get('szf_save');
  const old = JSON.parse(raw1);
  assert.equal(old.v, 1);
  assert.equal(old.bs, undefined);
  assert.equal(st.get('szf_save_v1bak'), null);                               // 옛 페이지는 사본을 안 만든다

  const { Z } = boot({}, st);                                                 // 새 페이지가 같은 저장소를 연다
  const s = Z.save.get();
  assert.equal(s.v, 2);
  ['res', 'tech', 'sec', 'mis', 'col', 'claim', 'carry', 'bloc', 'codex', 'stats', 'earth', 'daily', 'cl', 'war', 'sg', 'created', 'rev'].forEach((k) => assert.deepEqual(s[k], old[k], k));
  assert.equal(s.set.pilot, 'kai'); assert.equal(s.set.lang, 'ko');
  assert.equal(s.bs.v, 1); assert.equal(s.bs.kit, 0); assert.equal(s.bs.gift, 0); assert.equal(s.bs.ar, 1); assert.deepEqual(s.bs.b, {});
  assert.equal(st.get('szf_save_v1bak'), raw1);                               // 옛 원본을 한 번 복사
  // 저장하면 v2 가 쓰이고, 사본은 덮이지 않는다
  Z.save.commit((x) => { x.res.dat += 1; });
  assert.equal(JSON.parse(st.get('szf_save')).v, 2);
  assert.equal(st.get('szf_save_v1bak'), raw1);
  boot({}, st); assert.equal(st.get('szf_save_v1bak'), raw1);                 // 다시 열어도 그대로
});

test('v1 backup: not written for fresh/v2 saves and never overwrites an existing copy', () => {
  const st = mkStore();
  boot({}, st);                                                               // 저장 없음
  assert.equal(st.get('szf_save_v1bak'), null);
  const { Z } = boot({}, st); Z.save.reset(); Z.save.commit((x) => { x.res.dat = 3; });
  boot({}, st); assert.equal(st.get('szf_save_v1bak'), null);                 // 이미 v2
  const st2 = mkStore(); st2.set('szf_save_v1bak', 'KEEP'); st2.set('szf_save', JSON.stringify({ v: 1, res: { prp: 1, aly: 2, dat: 3 } }));
  boot({}, st2); assert.equal(st2.get('szf_save_v1bak'), 'KEEP');
});

test('migrate(): v0 and v1 both reach v2, unknown fields survive, v3 is left alone', () => {
  const { Z } = boot();
  assert.equal(Z.save.migrate({ v: 0, x: 1 }).v, 2);
  assert.equal(Z.save.migrate({ v: 1, x: 1 }).x, 1);
  assert.equal(Z.save.migrate({ v: 1 }).v, 2);
  assert.equal(Z.save.migrate({ v: 3, y: 2 }).v, 3);
  assert.equal(Z.save.cur, 2);
});

/* ───────── ③ 255 경우: 코어 산출은 한 글자도 안 바뀐다 ───────── */
test('255 cases (17 sites x 3 kinds x lv 1..5): rates/pending/collect equal the core-only formula, an empty outpost adds nothing', () => {
  const { Z } = boot();
  const sites = Object.keys(Z.outpostData.SITES);
  assert.equal(sites.length, 17);
  let n = 0;
  sites.forEach((id) => {
    assert.equal(Z.data.DEST[id].kind === 'orbit' || Z.data.DEST[id].kind === 'colony', true, id);
    KINDS.forEach((kind) => {
      for (let lv = 1; lv <= 5; lv++) {
        clock = T0; Z.save.reset();
        Z.save.commit((s) => { s.col = [{ id, b: kind, lv }]; s.claim = T0; s.sec.open = 5; });
        const T = T0 + 5 * H;
        const s = Z.save.get();
        const want = refRates(Z, s);
        const got = Z.econ.rates();
        ['prp', 'aly', 'dat'].forEach((k) => assert.equal(got[k], want[k], id + kind + lv + k));
        const before = Z.econ.pending(T);
        const ref = refPending(Z, T);
        ['prp', 'aly', 'dat'].forEach((k) => assert.equal(before[k], ref[k], 'pending ' + id + kind + lv + k));
        const e = Z.outpostOps.ensure(id);
        assert.equal(e.ok && e.first, true, id);
        assert.deepEqual(Z.econ.rates(), got);
        const after = Z.econ.pending(T);
        assert.deepEqual(after, before, 'empty outpost adds nothing ' + id + kind + lv);
        clock = T;
        const col = Z.econ.collect(T);
        ['prp', 'aly', 'dat'].forEach((k) => assert.equal(col[k], ref[k], 'collect ' + id + kind + lv + k));
        n++;
      }
    });
  });
  assert.equal(n, 255);
});

test('saves without outposts: rates/pending/collect are identical to the previous core (HEAD copy when it is still v1) and to the formula', () => {
  const old = gitHeadCore();
  const scenarios = [
    (s) => { s.col = [{ id: 'm01', b: 'ice', lv: 2 }, { id: 'm06', b: 'obs', lv: 1 }, { id: 'm07', b: 'relay', lv: 1 }]; s.claim = T0; s.carry = { prp: 0.4, aly: 0.1, dat: 0.9 }; },
    (s) => { s.col = [{ id: 'm08', b: 'foundry', lv: 5 }, { id: 'm12', b: 'ice', lv: 4 }, { id: 'm13', b: 'relay', lv: 1 }, { id: 'm16', b: 'relay', lv: 1 }]; s.claim = T0; s.tech.relay = 1; },
    (s) => { s.col = []; s.claim = 0; }
  ];
  const run = (Z) => scenarios.map((sc) => {
    clock = T0; Z.save.reset(); Z.save.commit(sc);
    const T = [T0 - H, T0, T0 + 90 * 60000, T0 + 7 * H, T0 + 40 * H].map((t) => ({ t, p: Z.econ.pending(t) }));
    const r = Z.econ.rates(); const cap = Z.econ.capH();
    clock = T0 + 9 * H; const g = Z.econ.collect(clock);
    return JSON.stringify({ r, cap, T, g, claim: Z.save.get().claim, carry: Z.save.get().carry, res: Z.save.get().res });
  });
  const { Z } = boot();
  const now = run(Z);
  if (old && old.includes('const CUR = 1;')) {
    const { Z: P } = boot({ core: old });
    assert.deepEqual(now, run(P));
  }
  // 어느 쪽이든 기준식과도 같다
  clock = T0; Z.save.reset(); Z.save.commit(scenarios[0]);
  const pp = Z.econ.pending(T0 + 3 * H); delete pp.full; assert.deepEqual(pp, refPending(Z, T0 + 3 * H));
});

/* ───────── ④ 절대 안 깎임 (속성 시험) ───────── */
function mulberry(a) { return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const CODES = ['sol', 'bat', 'rtg', 'hab', 'drill', 'tank', 'elec', 'smelt', 'gh', 'tube'];
function script(seed, steps) {
  const r = mulberry(seed);
  const ev = []; let t = T0;
  for (let i = 0; i < steps; i++) {
    t += Math.floor(r() * 3 * H) + 1000;
    const k = r();
    if (k < 0.45) ev.push({ t, op: 'place', code: CODES[Math.floor(r() * CODES.length)], x: Math.floor(r() * 6), y: 2 + Math.floor(r() * 5) });
    else if (k < 0.55) ev.push({ t, op: 'remove', x: Math.floor(r() * 6), y: 2 + Math.floor(r() * 5) });
    else if (k < 0.62) ev.push({ t, op: 'tube', cells: [[2, 5], [2, 4], [3, 4], [3, 5]] });
    else if (k < 0.7) ev.push({ t, op: 'harvest' });
    else if (k < 0.75) ev.push({ t, op: 'survey' });
    else if (k < 0.8) ev.push({ t, op: 'solar' });
    else if (k < 0.85) ev.push({ t, op: 'assist', x: Math.floor(r() * 6), y: 2 + Math.floor(r() * 5) });
    else ev.push({ t, op: 'collect' });
  }
  ev.push({ t: t + 20 * H, op: 'collect' });
  return ev;
}
function play(Z, ev, withOutposts) {
  clock = T0; Z.save.reset();
  Z.save.commit((s) => { s.col = [{ id: 'm01', b: 'ice', lv: 4 }, { id: 'm06', b: 'foundry', lv: 3 }]; s.claim = T0; s.res.aly = 4000; s.res.dat = 100; s.sec.open = 3; });
  const O = Z.outpostOps; const id = 'm01';
  if (withOutposts) O.ensure(id);
  let opAly = 0; let opDat = 0; const marks = [];
  const track = (fn) => { const a = Z.save.get().res; const b0 = [a.aly, a.dat]; fn(); const c = Z.save.get().res; opAly += c.aly - b0[0]; opDat += c.dat - b0[1]; };
  ev.forEach((e) => {
    clock = e.t;
    if (e.op === 'collect') {
      Z.econ.collect(clock);
      const r = Z.save.get().res;
      marks.push({ t: clock, prp: r.prp, aly: r.aly - opAly, dat: r.dat - opDat });
      return;
    }
    if (!withOutposts) return;
    track(() => {
      if (e.op === 'place') O.place(id, e.code, e.x, e.y);
      else if (e.op === 'remove') O.remove(id, e.x, e.y);
      else if (e.op === 'tube') O.tube(id, e.cells);
      else if (e.op === 'harvest') { const v = O.view(id); const ripe = globalThis.SZFO.farm.ripe(v.base, v.env, clock); if (ripe.length) O.harvest(id, ripe); else { const gh = v.base.m.find((m) => m[0] === 'gh'); if (gh) O.plant(id, gh[1], gh[2], 0, 1); } }
      else if (e.op === 'survey') { const s0 = O.survey.start(id); if (s0.ok) O.survey.done(id, { hits: 2, auto: false }); }
      else if (e.op === 'solar') { if (O.solar.start(id).ok) O.solar.done(id, { score: 0.8 }); }
      else if (e.op === 'assist') O.assist(id, e.x, e.y);
    });
  });
  return marks;
}
test('property: after random place/remove/harvest/collect sequences nothing is ever lower than a core-only run (ignoring what the player spent)', () => {
  const { Z } = boot();
  let withOps = 0;
  for (let seed = 1; seed <= 24; seed++) {
    const ev = script(seed * 7919, 28);
    const a = play(Z, ev, true);
    const b = play(Z, ev, false);
    assert.equal(a.length, b.length);
    a.forEach((m, i) => {
      assert.equal(m.t, b[i].t);
      ['prp', 'aly', 'dat'].forEach((k) => assert.ok(m[k] >= b[i][k], 'seed ' + seed + ' step ' + i + ' ' + k + ' ' + m[k] + ' < ' + b[i][k]));
    });
    if (a.some((m, i) => m.prp > b[i].prp || m.aly > b[i].aly)) withOps++;
  }
  assert.ok(withOps >= 3, 'the random scripts should actually exercise outposts (' + withOps + ')');
});

/* ───────── ⑤ v2 저장은 옛 페이지에서 읽기 전용 ───────── */
test('a v2 save with outposts is read-only on a page that only knows v1 (bytes untouched, one notice)', () => {
  const st = mkStore();
  const { Z } = boot({}, st); clock = T0; Z.save.reset();
  Z.save.commit((s) => { s.col = [{ id: 'm01', b: 'ice', lv: 2 }]; s.claim = T0; });
  buildStarter(Z, 'm01');
  const raw = st.get('szf_save');
  assert.equal(JSON.parse(raw).v, 2); assert.ok(Object.keys(JSON.parse(raw).bs.b).length === 1);
  const variants = [{ cur1: true }];
  const head = gitHeadCore(); if (head && head.includes('const CUR = 1;')) variants.push({ core: head });
  variants.forEach((v) => {
    const { Z: P } = boot(Object.assign({ outpost: false }, v), st);
    const seen = []; P.on('savefail', (w) => seen.push(w));
    P.save.commit((s) => { s.res.dat += 5; });
    P.save.commit((s) => { s.res.prp += 5; });
    assert.equal(st.get('szf_save'), raw);                                   // 한 글자도 덮어쓰지 않았다
    assert.deepEqual(seen, ['newer']);
    assert.equal(P.save.get().v, 2);
    assert.ok(P.save.get().bs && Object.keys(P.save.get().bs.b).length === 1);   // 메모리의 개척지도 안 지워졌다
    assert.equal(P.save.importCode(mkCode(P, { v: 2, rev: 1, res: { prp: 1, aly: 1, dat: 1 } })).why, 'newer');
    assert.equal(st.get('szf_save_v1bak'), null);                              // v2 였으니 v1 사본이 생기지 않는다
  });
});

/* ───────── ⑥ 전쟁 페이지 모의: SZFO 없이 10-core 만 ───────── */
test('war page (no SZFO): a v2 save with outposts keeps bs byte-for-byte through commits, and settles only the core share', () => {
  const st = mkStore();
  const { Z } = boot({}, st); clock = T0; Z.save.reset();
  Z.save.commit((s) => { s.col = [{ id: 'm01', b: 'ice', lv: 2 }]; s.claim = T0; });
  buildStarter(Z, 'm01');
  const bsRaw = JSON.stringify(Z.save.get().bs);
  const rawSave = JSON.parse(st.get('szf_save'));
  assert.equal(JSON.stringify(rawSave.bs), bsRaw);
  assert.ok(Z.save.get().bs.b.m01.m.length >= 8);

  const { Z: W } = boot({ outpost: false }, st);                              // 전쟁 페이지: 규칙 파일 없음
  assert.equal(W.SZFO, undefined); assert.equal(globalThis.SZFO, undefined); assert.equal(W.outpostOps, undefined);
  assert.equal(JSON.stringify(W.save.get().bs), bsRaw);
  W.save.commit((s) => { s.war.seen = 3; });
  W.save.commit((s) => { s.stats.flights += 1; s.res.dat += 2; });
  assert.equal(JSON.stringify(JSON.parse(st.get('szf_save')).bs), bsRaw);
  assert.equal(JSON.stringify(W.save.get().bs), bsRaw);
  // 정산은 코어만: 개척지 몫이 새어 들어오지 않고 bs 는 그대로
  const T = clock + 6 * H;
  const p = W.econ.pending(T);
  delete p.full; assert.deepEqual(p, refPending(W, T));
  // 가져오기·내보내기도 bs 를 그대로 나른다(손대지 않은 쪽이 이기지 않는 한)
  const code = W.save.exportCode();
  W.save.importCode(code);
  assert.equal(JSON.stringify(W.save.get().bs), bsRaw);
  // 망가진 bs 는 기본값으로, 그럴듯하면 그대로
  const bad = JSON.parse(st.get('szf_save')); bad.bs = { v: 1, b: 7 }; st.set('szf_save', JSON.stringify(bad));
  const { Z: W2 } = boot({ outpost: false }, st);
  assert.deepEqual(W2.save.get().bs.b, {});
  bad.bs = '__proto__'; st.set('szf_save', JSON.stringify(bad));
  assert.deepEqual(boot({ outpost: false }, st).Z.save.get().bs.b, {});
});

/* ───────── ⑦ 내보내기·가져오기 ───────── */
function fullBs(Z, ids) {
  // 17곳 모두 모듈 34개(온실은 3개까지)로 가득 채운 bs
  const cells = [];
  for (let y = 0; y < 7; y++) for (let x = 0; x < 6; x++) { if ((x === 0 || x === 5) && y === 0) continue; if (y === 6 && (x === 2 || x === 3)) continue; cells.push([x, y]); }
  const codes = ['so', 'ba', 'rt', 'ha', 'dr', 'tk', 'el', 'sm', 'gh', 'tu'];
  const bs = globalThis.SZFO.emptyBs(); bs.gift = 1; bs.kit = 6; bs.kc = 9; bs.nb = 99; bs.fk = 31; bs.hv = 40; bs.hvk = 15; bs.tut = 8191;
  ids.forEach((id) => {
    const b = globalThis.SZFO.newBase(id, T0);
    b.vg = 3; b.w = 77.123456789; b.f = 33.987654321; b.acc = { prp: 12.123456789, aly: 9.5, dat: 1.25 };
    for (let i = 0; i < 34; i++) { const c = codes[i % codes.length]; const [x, y] = cells[i]; b.m.push(c === 'gh' ? [c, x, y, T0 + i, 0, 1, 12.5, 20, 2, 99, 180] : [c, x, y, T0 + i, 0]); }
    bs.b[id] = b;
  });
  return bs;
}
test('export/import: bs survives a round trip, 17 full outposts fit MAX_CODE, v3 is refused', () => {
  const { Z } = boot();
  const ids = Object.keys(Z.outpostData.SITES);
  const bs = fullBs(Z, ids);
  Z.save.commit((s) => { s.bs = bs; s.col = [{ id: 'm01', b: 'ice', lv: 5 }]; s.sec.open = 4; });
  const mine = JSON.parse(JSON.stringify(Z.save.get().bs));
  assert.equal(Object.keys(mine.b).length, 17);
  mine.b.m01.m.forEach((m) => assert.ok(m.length === 5 || m.length === 11));
  assert.ok(mine.b.m01.m.length > 20, 'sanitize kept most modules: ' + mine.b.m01.m.length);
  const code = Z.save.exportCode();
  assert.ok(code.length <= 120000, 'code length ' + code.length);
  const { Z: B } = boot();                                                    // 새 기기
  const r = B.save.importCode(code);
  assert.equal(r.ok, true); assert.equal(r.took, 'incoming');
  assert.deepEqual(B.save.get().bs, mine);
  // 같은 코드를 또 가져와도 그대로(중복 지급 없음)
  B.save.importCode(code);
  assert.deepEqual(B.save.get().bs, mine);
  assert.equal(B.save.importCode(mkCode(B, { v: 3, rev: 9, res: { prp: 1, aly: 1, dat: 1 } })).why, 'newer');
  assert.deepEqual(B.save.get().bs, mine);
});

test('import: a v1 code never wipes the current bs; an untouched winner inherits the loser\'s bs; a touched winner is not merged', () => {
  const { Z } = boot(); clock = T0; Z.save.reset();
  Z.save.commit((s) => { s.col = [{ id: 'm01', b: 'ice', lv: 2 }]; s.claim = T0; });
  buildStarter(Z, 'm01');
  const mine = JSON.parse(JSON.stringify(Z.save.get().bs));
  assert.ok(mine.b.m01.m.length > 5);
  // 옛(v1) 코드 — 더 멀리 간 진행(섹터 4)이라 그쪽이 이긴다. bs 는 없다
  const v1 = mkCode(Z, { v: 1, rev: 500, sec: { open: 4 }, res: { prp: 9, aly: 9, dat: 9 }, col: [{ id: 'm01', b: 'ice', lv: 1 }], mis: {} });
  const r = Z.save.importCode(v1);
  assert.equal(r.ok, true); assert.equal(r.took, 'incoming');
  assert.equal(Z.save.get().sec.open, 4);
  assert.deepEqual(Z.save.get().bs, mine);                                     // 지은 개척지가 사라지지 않았다
  assert.equal(Z.save.get().bs.gift, 1);
  // 둘 다 개척지가 있으면 이긴 쪽 것만(합치지 않는다)
  const { Z: Y } = boot(); clock = T0; Y.save.reset();
  Y.save.commit((s) => { s.col = [{ id: 'm06', b: 'foundry', lv: 1 }]; s.claim = T0; s.sec.open = 6; });
  buildStarter(Y, 'm06');
  const codeY = Y.save.exportCode();
  const theirs = JSON.parse(JSON.stringify(Y.save.get().bs));
  const { Z: X } = boot(); clock = T0 + 5 * 60000 * 60; X.save.reset();
  X.save.commit((s) => { s.col = [{ id: 'm01', b: 'ice', lv: 2 }]; s.claim = clock; });
  buildStarter(X, 'm01');
  const xs = JSON.parse(JSON.stringify(X.save.get().bs));
  assert.equal(X.save.importCode(codeY).took, 'incoming');                    // 섹터 6 이 이긴다
  assert.deepEqual(X.save.get().bs, theirs);
  assert.notDeepEqual(X.save.get().bs, xs);
  assert.deepEqual(Object.keys(X.save.get().bs.b), ['m06']);
});

test('import: no double payment — re-importing an older code after collecting does not bring the paid output back', () => {
  const { Z } = boot(); clock = T0; Z.save.reset();
  Z.save.commit((s) => { s.col = [{ id: 'm01', b: 'ice', lv: 3 }]; s.claim = T0; });
  buildStarter(Z, 'm01');
  clock += 6 * H;
  Z.outpostOps.ensure('m01');                                                  // 개척지 쪽 쓰기(= acc 가 저장에 적힘)
  Z.save.commit((s) => { s.stats.flights += 1; });
  const old = Z.save.exportCode();
  const oldBs = JSON.parse(JSON.stringify(Z.save.get().bs));
  clock += 2 * H;
  const got = Z.econ.collect(clock);
  assert.ok(got.prp + got.aly > 0);
  const res1 = JSON.stringify(Z.save.get().res); const claim1 = Z.save.get().claim;
  const r = Z.save.importCode(old);
  assert.equal(r.ok, true); assert.equal(r.took, 'current');                   // 더 최근 저장이 남는다
  assert.equal(JSON.stringify(Z.save.get().res), res1);
  assert.equal(Z.save.get().claim, claim1);
  const bsNow = Z.save.get().bs;
  assert.notDeepEqual(bsNow.b.m01.acc, oldBs.b.m01.acc);                       // 낡은 acc 가 되살아나지 않았다
  assert.equal(bsNow.b.m01.acc.prp + bsNow.b.m01.acc.aly + bsNow.b.m01.acc.dat, 0);
  assert.deepEqual(Z.econ.collect(clock), { prp: 0, aly: 0, dat: 0 });
});

/* ───────── ⑧ 수령 접점 ───────── */
test('collect pays core + outposts once, with the relay bonus and the hook multiplier; second collect is empty; settle banks the outpost share', () => {
  const { Z } = boot(); clock = T0; Z.save.reset();
  Z.save.commit((s) => { s.col = [{ id: 'm01', b: 'ice', lv: 2 }, { id: 'm03', b: 'relay', lv: 1 }, { id: 'm06', b: 'foundry', lv: 1 }]; s.claim = T0; s.sec.open = 3; s.res.aly = 5000; });
  Z.save.commit((s) => { s.claim = clock; });
  buildStarter(Z, 'm01');
  Z.save.commit((s) => { s.claim = clock; s.bs.b.m01.t = clock; });             // 지은 뒤부터 센다
  const t1 = clock;
  const T = t1 + 6 * H;
  const S = Z.save.get(); const base = S.bs.b.m01;
  const env = Z.econ.outpostEnv(T);
  assert.deepEqual(Object.keys(env), ['m01', 'm06']);                           // relay 는 개척지가 없다
  const direct = globalThis.SZFO.collectAll(S.bs, env, T);
  const op = direct.add;
  assert.ok(op.prp > 0 || op.aly > 0, 'outposts produce something: ' + JSON.stringify(op));
  const mul = 1 + Math.min(0.10, 0.02);
  const core = Z.econ.rates(); const h = 6;
  const expect = (k) => Math.floor(core[k] * h + op[k] * mul + 1e-9);
  const p0 = Z.econ.pending(T);
  const g = Z.econ.collect(T);
  ['prp', 'aly', 'dat'].forEach((k) => assert.equal(g[k], expect(k), k));
  ['prp', 'aly', 'dat'].forEach((k) => assert.ok(Math.abs(p0[k] - g[k]) <= 1, 'pending ~ collect ' + k));
  assert.deepEqual(Z.econ.collect(T), { prp: 0, aly: 0, dat: 0 });
  assert.deepEqual(Z.econ.pending(T), { prp: 0, aly: 0, dat: 0, full: false });
  const nb = Z.save.get().bs.b.m01;
  assert.equal(nb.t, T); assert.deepEqual(nb.acc.prp < 1 && nb.acc.aly < 1 && nb.acc.dat < 1, true);
  assert.equal(Z.save.get().claim, T);
  // 성채전 시계 같은 승수 고리도 개척지 몫에 곱해진다
  clock = T; const T2 = T + 4 * H;
  Z.save.commit((s) => { s.bs.b.m01.t = T; });
  const directB = globalThis.SZFO.collectAll(Z.save.get().bs, Z.econ.outpostEnv(T2), T2).add;
  Z.hooks.rateMul.push((sec) => 1.5);
  const coreB = Z.econ.rates(); const m2 = 1.5 * 1.02; const hh = 4;
  const carryB = Object.assign({}, Z.save.get().carry);
  const gotB = Z.econ.collect(T2);
  ['prp', 'aly', 'dat'].forEach((k) => assert.equal(gotB[k], Math.floor(coreB[k] * hh + carryB[k] + directB[k] * m2 + 1e-9), 'hook ' + k));   // coreB 는 이미 훅 승수가 곱해진 값
  Z.hooks.rateMul.length = 0;
  // settle: 거점을 세우기 직전에 개척지 몫도 받아 둔다
  clock = T2 + 3 * H; Z.save.commit((s) => { s.res.aly += 500; s.sec.open = 3; s.mis.m07 = { s: 1, b: 1, t: 1, f: 0 }; });
  const expectOp = globalThis.SZFO.collectAll(Z.save.get().bs, Z.econ.outpostEnv(clock), clock).add;
  const resBefore = Z.save.get().res.prp;
  const coreR = Z.econ.rates(); const claimBefore = Z.save.get().claim;
  const f = Z.econ.found('m07', 'ice');
  assert.equal(f.ok, true, JSON.stringify(f));
  const s2 = Z.save.get();
  const coreShare = coreR.prp * ((clock - claimBefore) / H);
  assert.ok(Math.abs((s2.res.prp - resBefore) - (coreShare + expectOp.prp * 1.02)) < 1.01, 'settle banked core+outpost prp');
  assert.equal(s2.claim, clock);
  assert.equal(s2.bs.b.m01.t, clock);
  assert.ok(s2.bs.b.m01.acc.prp < 1e-9 + 0);
});

test('pending() is cheap: 1000 calls inside 5 s run the outpost preview once; a commit invalidates it', () => {
  const { Z } = boot(); clock = T0; Z.save.reset();
  Z.save.commit((s) => { s.col = [{ id: 'm01', b: 'ice', lv: 2 }]; s.claim = T0; });
  buildStarter(Z, 'm01');
  let n = 0; const orig = globalThis.SZFO.preview;
  globalThis.SZFO.preview = function () { n++; return orig.apply(this, arguments); };
  const T = clock + H;
  for (let i = 0; i < 1000; i++) Z.econ.pending(T + (i % 4) * 1000);
  assert.ok(n <= 2, 'preview calls ' + n);
  n = 0; Z.save.commit((s) => { s.stats.flights += 1; });
  Z.econ.pending(T); Z.econ.pending(T + 1000);
  assert.equal(n, 1);
  n = 0; Z.econ.pending(T + 9000); assert.equal(n, 1);                         // 5 초가 지나면 다시
  globalThis.SZFO.preview = orig;
});

/* ───────── ⑩ 키트 소급 · 선물 · 되돌리기 ───────── */
test('first open: gift once, retroactive kits from the star masks (cap 6, rest queued), kc advances', () => {
  const { Z } = boot(); clock = T0; Z.save.reset();
  const ids = Object.keys(Z.data.DEST).filter((k) => ['orbit', 'colony', 'wp', 'boss', 'finale'].includes(Z.data.DEST[k].kind));
  assert.ok(ids.length >= 6);
  Z.save.commit((s) => {
    s.col = [{ id: 'm01', b: 'ice', lv: 1 }]; s.claim = T0;
    ids.slice(0, 6).forEach((id, i) => { s.mis[id] = { s: i < 3 ? 7 : 1, b: 1, t: 1, f: 0 }; });   // 3곳 별3(=2) + 3곳 별1(=1) = 9 units
    s.mis.m05 = { s: 7, b: 1, t: 1, f: 0 };                                     // home: 세지 않는다
  });
  const aly0 = Z.save.get().res.aly;
  const a = Z.outpostOps.ensure('m01');
  assert.equal(a.ok, true); assert.equal(a.first, true); assert.deepEqual(a.gift, { aly: 120, kit: 2 });
  assert.equal(a.kits, 4);                                                     // 9 units, 상한 6 − 선물 2 = 4
  const s = Z.save.get();
  assert.equal(s.res.aly, aly0 + 120); assert.equal(s.bs.kit, 6); assert.equal(s.bs.kc, 4); assert.equal(s.bs.gift, 1); assert.ok((s.bs.tut & 1) === 1);
  assert.deepEqual(Object.keys(s.bs.b), ['m01']); assert.equal(s.bs.b.m01.t, clock);
  const rev = s.rev;
  const b = Z.outpostOps.ensure('m01');                                        // 두 번째: 아무것도 안 바뀐다 = 쓰기도 없다
  assert.deepEqual(b, { ok: true, first: false, gift: { aly: 0, kit: 0 }, kits: 0 });
  assert.equal(Z.save.get().rev, rev);
  // 키트를 쓰면(온실) 쌓여 있던 units 가 다시 풀린다
  Z.save.commit((x) => { x.res.aly += 2000; });
  const p1 = Z.outpostOps.place('m01', 'sol', 2, 5); assert.equal(p1.ok, true); clock += 20000;
  Z.outpostOps.place('m01', 'hab', 1, 6); clock += 20000;
  const gh = Z.outpostOps.place('m01', 'gh', 1, 5); assert.equal(gh.ok, true); assert.equal(gh.cost.kit, 1);
  assert.equal(Z.save.get().bs.kit, 5);
  const c = Z.outpostOps.ensure('m01'); assert.equal(c.kits, 1); assert.equal(Z.save.get().bs.kit, 6); assert.equal(Z.save.get().bs.kc, 5);
});

test('undo: full refund within 4 s while building (alloy, kit, first-5 counter, first-greenhouse mark) and not after', () => {
  const { Z } = boot(); clock = T0; Z.save.reset();
  Z.save.commit((s) => { s.col = [{ id: 'm01', b: 'ice', lv: 1 }]; s.claim = T0; s.res.aly = 1000; });
  const O = Z.outpostOps; O.ensure('m01');
  O.place('m01', 'sol', 2, 5); clock += 5000; O.place('m01', 'hab', 1, 6); clock += 5000;
  const s0 = JSON.parse(JSON.stringify(Z.save.get()));
  const r = O.place('m01', 'gh', 1, 5); assert.equal(r.ok, true);
  const s1 = Z.save.get();
  assert.equal(s1.bs.kit, s0.bs.kit - 1); assert.ok(s1.bs.fk & 1); assert.equal(s1.bs.nb, s0.bs.nb + 1); assert.ok(s1.res.aly < s0.res.aly);
  clock += 2000;
  const u = O.undo('m01'); assert.equal(u.ok, true);
  const s2 = Z.save.get();
  assert.equal(s2.res.aly, s0.res.aly); assert.equal(s2.bs.kit, s0.bs.kit); assert.equal(s2.bs.nb, s0.bs.nb); assert.equal(s2.bs.fk & 1, s0.bs.fk & 1);
  assert.deepEqual(s2.bs.b.m01.m, s0.bs.b.m01.m);
  assert.equal(O.undo('m01').ok, false);                                       // 한 번뿐
  const r2 = O.place('m01', 'gh', 1, 5); assert.equal(r2.ok, true);
  clock += 4500; assert.equal(O.undo('m01').ok, false); assert.equal(O.undo('m01').why, 'time');   // 4 초가 지나면 안 된다
  // 공사 취소는 같은 접속이면 실제 낸 값을 돌려준다
  const before = Z.save.get().res.aly;
  const rm = O.remove('m01', 1, 5); assert.equal(rm.ok, true);
  assert.ok(Z.save.get().res.aly > before);
});

test('every write is one commit and a failure leaves the save byte-identical', () => {
  const { Z, st } = boot(); clock = T0; Z.save.reset();
  Z.save.commit((s) => { s.col = [{ id: 'm01', b: 'ice', lv: 1 }]; s.claim = T0; s.res.aly = 30; });
  const O = Z.outpostOps; O.ensure('m01');
  const calls = { n: 0 }; Z.on('save', () => calls.n++);
  const snap = st.get('szf_save');
  const bad = [
    () => O.place('m01', 'sol', 0, 0),          // void
    () => O.place('m01', 'sol', 2, 6),          // hub
    () => O.place('m01', 'sol', 0, 1),          // fog
    () => O.place('m01', 'elec', 3, 5),         // locked
    () => O.place('m01', 'rtg', 3, 5),          // locked (phi 1.0)
    () => O.move('m01', 4, 4, 4, 5),            // none
    () => O.remove('m01', 2, 6),                // hub
    () => O.assist('m01', 3, 3),                // none
    () => O.harvest('m01', []),                 // none
    () => O.plant('m01', 1, 1, 0, 1),           // none
    () => O.place('m99', 'sol', 2, 5),          // 개척지가 아닌 곳
    () => O.survey.done('m06', { hits: 3 }),    // 거점 없음
    () => O.tube('m01', [[2, 5], [4, 4]])       // noPath
  ];
  bad.forEach((f, i) => { const r = f(); assert.equal(r.ok, false, 'case ' + i); assert.equal(typeof r.why, 'string'); });
  assert.equal(st.get('szf_save'), snap);
  assert.equal(calls.n, 0);
  assert.equal(O.place('m01', 'sol', 2, 5).ok, true);
  assert.equal(calls.n, 1);                                                    // 성공 한 번 = commit 한 번
  const evs = []; Z.on('outpost', (e) => evs.push(e.kind)); O.place('m01', 'sol', 3, 5); assert.deepEqual(evs, ['place']);
});

test('enabled(): off by ?outpost=0 or szf_op_off, only the screen entry — settlement continues', () => {
  const { Z } = boot(); clock = T0; Z.save.reset();
  Z.save.commit((s) => { s.col = [{ id: 'm01', b: 'ice', lv: 1 }, { id: 'm02', b: 'relay', lv: 1 }]; s.claim = T0; });
  assert.equal(Z.outpostOps.enabled(), true);
  assert.equal(Z.outpostOps.eligible('m01'), true); assert.equal(Z.outpostOps.eligible('m02'), false); assert.equal(Z.outpostOps.eligible('m09'), false);
  assert.deepEqual(Z.outpostOps.ids(), ['m01']); assert.equal(Z.outpostOps.firstEligible(), 'm01');
  buildStarter(Z, 'm01');
  const T = clock + 5 * H; const withOp = Z.econ.pending(T);
  globalThis.location = { search: '?x=1&outpost=0' };
  try { assert.equal(Z.outpostOps.enabled(), false); assert.deepEqual(Z.econ.pending(T), withOp); } finally { delete globalThis.location; }
  assert.equal(Z.outpostOps.enabled(), true);
  globalThis.localStorage = { getItem: (k) => (k === 'szf_op_off' ? '1' : null), setItem() {}, removeItem() {} };
  try { assert.equal(Z.outpostOps.enabled(), false); } finally { delete globalThis.localStorage; }
});

/* ───────── ⑪ 시계 ───────── */
test('clock going backwards: nothing accrues, nothing throws, recovery pays no double', () => {
  const { Z } = boot(); clock = T0; Z.save.reset();
  Z.save.commit((s) => { s.col = [{ id: 'm01', b: 'ice', lv: 2 }]; s.claim = T0; });
  buildStarter(Z, 'm01');
  Z.save.commit((s) => { s.claim = clock; s.bs.b.m01.t = clock; });
  const c0 = clock;
  const fwd = c0 + 3 * H;
  assert.ok(Z.econ.pending(fwd).prp + Z.econ.pending(fwd).aly > 0);
  assert.deepEqual(Z.econ.pending(c0 - H), { prp: 0, aly: 0, dat: 0, full: false });
  clock = c0 - H;
  const v = Z.outpostOps.view('m01', clock); assert.ok(v && v.base);          // 던지지 않는다
  assert.deepEqual(Z.econ.collect(clock), { prp: 0, aly: 0, dat: 0 });         // 복구: claim 만 당겨진다
  assert.equal(Z.save.get().claim, c0 - H);
  // 개척지의 t 가 앞서 있어도(t > now) 거꾸로 쌓이지 않는다
  const fut = globalThis.SZFO.advance({ base: Object.assign({}, Z.save.get().bs.b.m01, { t: c0 + H }), bs: Z.save.get().bs, env: Z.econ.outpostEnv(c0)['m01'], now: c0 });
  assert.deepEqual(fut.add, { prp: 0, aly: 0, dat: 0 });
  // 정상 시계로 돌아오면 창(8시간) 안에서만 쌓인다: 최대 8h × 상한
  const T = c0 + 30 * H;
  const g = Z.econ.collect(T);
  const env = Z.econ.outpostEnv(T)['m01']; const capH = Z.econ.capH();
  assert.ok(g.prp <= Z.econ.rates().prp * capH + 6.4 * env.lv * capH * 1.02 + 1);
  assert.ok(g.prp >= 0 && g.aly >= 0 && g.dat >= 0);
  assert.deepEqual(Z.econ.collect(T), { prp: 0, aly: 0, dat: 0 });
});

test('the window is shared: output stops at claim+capH and an action after it does not resurrect the lost time', () => {
  const { Z } = boot(); clock = T0; Z.save.reset();
  Z.save.commit((s) => { s.col = [{ id: 'm01', b: 'ice', lv: 1 }]; s.claim = T0; });
  buildStarter(Z, 'm01');
  Z.save.commit((s) => { s.claim = clock; s.bs.b.m01.t = clock; });
  const c0 = clock; const cap = Z.econ.capH();
  const p8 = Z.econ.pending(c0 + cap * H); const p40 = Z.econ.pending(c0 + 40 * H);
  assert.deepEqual(p8, Object.assign({}, p40, { full: p8.full }));              // 창 뒤로는 더 안 쌓인다
  assert.equal(p40.full, true);
  clock = c0 + 40 * H;
  Z.save.commit((s) => { s.res.aly += 400; });
  assert.equal(Z.outpostOps.place('m01', 'bat', 4, 4).ok, true);                // 창 밖의 행동: t 가 now 로 당겨진다
  assert.equal(Z.save.get().bs.b.m01.t, clock);
  assert.deepEqual(Z.econ.pending(c0 + 45 * H).full, true);
  const p45 = Z.econ.pending(c0 + 45 * H);
  assert.deepEqual({ prp: p45.prp, aly: p45.aly, dat: p45.dat }, { prp: p40.prp, aly: p40.aly, dat: p40.dat });
});

/* ───────── 가드: 기존 파일의 한 줄 훅은 전부 없어도 되는 쪽으로 쓰여 있다 ───────── */
test('hooks in 43-meta / 41-flow / 90-boot are guarded and the English colony rename is done', () => {
  const meta = readFileSync(SRC('43-meta.js'), 'utf8'); const flow = readFileSync(SRC('41-flow.js'), 'utf8'); const boot90 = readFileSync(SRC('90-boot.js'), 'utf8');
  assert.match(meta, /SZF\.outpost && SZF\.outpost\.button\(c\.id, \{ size: 'card' \}\)/);
  assert.match(meta, /SZF\.outpost && SZF\.outpost\.button\(id, \{ size: 'big' \}\)/);
  assert.match(meta, /SZF\.outpost && SZF\.outpost\.afterFound\(id\)/);
  assert.match(meta, /SZF\.outpost && SZF\.outpost\.hint\.sync\(\)/);
  assert.match(meta, /SZF\.outpost && SZF\.outpost\.anyReady\(\)/);
  assert.match(flow, /SZF\.outpost && SZF\.outpost\.live\(\)/);
  assert.match(boot90, /dev === 'outpost'/);
  assert.match(boot90, /SZF\.outpost && SZF\.outpost\.dev\.boot\(\{ colony: true \}\)/);
  [meta, flow].forEach((t) => assert.doesNotMatch(t, /[Oo]utposts? (ready|are|will|first)|first outpost|found an outpost|My outposts/));
  const py = readFileSync(path.join(here, 'build.py'), 'utf8');
  assert.match(py, /'frontier-war'[\s\S]*name\[:2\] in \('00', '05', '10', '20', '21', '30', '40', '50', '60', '61'\)/);   // 전쟁 페이지는 허용 목록 — 개척지 파일(22·36·37)이 안 실린다
});

/* ───────── 감사 W-F1..F5: 개척지 층의 실패·시계·판 번호가 코어를 해치지 않는다 ───────── */
function oneOutpost() {
  const st = mkStore();
  const { Z } = boot({}, st); clock = T0; Z.save.reset();
  Z.save.commit((s) => { s.col = [{ id: 'm01', b: 'ice', lv: 2 }]; s.claim = T0; });
  buildStarter(Z, 'm01');
  Z.save.commit((s) => { s.claim = clock; s.bs.b.m01.t = clock; });
  return { Z, st };
}
test('W-F1: a failing SZFO never wipes the saved outpost and never blocks the core pay-out / upgrade', () => {
  // (a) 데이터 파일이 안 실려 sanitize 가 던져도 저장된 개척지는 그대로
  const st = mkStore();
  const { Z } = boot({}, st); clock = T0; Z.save.reset();
  Z.save.commit((s) => { s.col = [{ id: 'm01', b: 'ice', lv: 2 }]; s.claim = T0; });
  buildStarter(Z, 'm01');
  const before = JSON.parse(st.get('szf_save')).bs;
  assert.ok(Object.keys(before.b).length === 1);
  const { Z: P } = boot({ noData: true }, st);
  P.save.commit((s) => { s.res.dat += 1; });
  assert.deepEqual(JSON.parse(st.get('szf_save')).bs.b, before.b);
  // (b) 규칙이 던져도 코어 몫은 받는다
  const { Z: Q } = oneOutpost();
  Q.save.commit((s) => { s.res.aly += 9999; });
  const T = clock + 3 * H;
  globalThis.SZFO.preview = () => { throw new Error('boom'); };
  globalThis.SZFO.collectAll = () => { throw new Error('boom'); };
  const core = Q.econ.rates();
  let p; assert.doesNotThrow(() => { p = Q.econ.pending(T); });
  assert.ok(p.prp >= Math.floor(core.prp * 3) - 1);
  let g; assert.doesNotThrow(() => { g = Q.econ.collect(T); });
  assert.ok(g.prp >= Math.floor(core.prp * 3) - 1);
  clock = T;
  assert.doesNotThrow(() => Q.econ.upgrade('m01'));
});
test('W-F2: a clock that was ahead once does not freeze the outpost after it is corrected', () => {
  const { Z } = oneOutpost();
  const c0 = clock;
  Z.econ.collect(c0 + 24 * H);                                     // 시계가 하루 앞섰을 때의 수령 — base.t 가 미래로 간다
  Z.save.commit((s) => { s.bs.b.m01.t = c0 + 24 * H; });
  clock = c0 + 1 * H; Z.econ.collect(clock);                      // 시계가 돌아왔다(복구: claim = now)
  const T = clock + 6 * H;
  const r = Z.econ.rates(); const c = Z.save.get().carry || {};
  const coreOnly = ['prp', 'aly', 'dat'].reduce((a, k) => a + Math.floor(r[k] * 6 + (c[k] || 0) + 1e-9), 0);
  const p = Z.econ.pending(T);
  assert.ok(p.prp + p.aly + p.dat > coreOnly, 'outpost share accrues: ' + JSON.stringify(p) + ' core ' + coreOnly);
  const g = Z.econ.collect(T);
  assert.ok(g.prp + g.aly + g.dat > coreOnly);
  assert.ok(Z.save.get().bs.b.m01.t <= T);
  // 개척지 쪽 행동(심기·수확)도 앞선 t 때문에 얼지 않는다
  Z.save.commit((s) => { s.bs.b.m01.t = T + 24 * H; });
  clock = T + H;
  let seenT = null;                                                 // 거래(tx)는 앞선 t 를 지금으로 당겨서 본다 — 보기(view)는 저장된 값을 그대로 돌려준다
  const txr = Z.outpostOps._play.tx('m01', true, (c) => { seenT = c.base.t; return { ok: true }; });
  assert.ok(txr && txr.ok === true, JSON.stringify(txr));
  assert.ok(seenT !== null && seenT <= clock, 'tx 가 본 base.t ' + seenT + ' ≤ ' + clock);
});
test('W-F3: a bs from a newer build is left byte-identical by pending/collect/settle', () => {
  const { Z, st } = oneOutpost();
  Z.save.commit((s) => { s.bs.v = 2; s.bs.b.m01.acc = { prp: 5, aly: 5, dat: 5 }; s.bs.b.m01.extra = 7; });
  const keep = JSON.stringify(Z.save.get().bs);
  const T = clock + 4 * H;
  const r = Z.econ.rates(); const c = Z.save.get().carry || {};
  const core = {}; ['prp', 'aly', 'dat'].forEach((k) => { core[k] = Math.floor(r[k] * 4 + (c[k] || 0) + 1e-9); });
  const p = Z.econ.pending(T);
  ['prp', 'aly', 'dat'].forEach((k) => assert.equal(p[k], core[k], k));
  const g = Z.econ.collect(T);
  ['prp', 'aly', 'dat'].forEach((k) => assert.equal(g[k], core[k], k));
  assert.equal(JSON.stringify(Z.save.get().bs), keep);
  assert.equal(JSON.stringify(JSON.parse(st.get('szf_save')).bs), keep);
});
test('W-F4/F5: a read-only (newer) save keeps its side-channel queues, and a tab turns read-only when a newer save appears', () => {
  const st = mkStore();
  const { Z } = boot({}, st); clock = T0; Z.save.reset();
  Z.save.commit((s) => { s.col = [{ id: 'm01', b: 'ice', lv: 2 }]; s.claim = T0; });
  const q = JSON.stringify([{ run: 'r1', ms: 100000, links: 2 }]);
  st.set('szf_classic_q', q);
  const { Z: P } = boot({ cur1: true }, st);
  assert.equal(P.econ.drainClassic(clock), 0);
  assert.equal(st.get('szf_classic_q'), q);
  st.set('szf_result', JSON.stringify({ run: 'x' }));
  P.econ.clearPending('x'); assert.ok(st.get('szf_result'));
  assert.equal(P.econ.claimPending(), null); assert.ok(st.get('szf_result'));
  // 읽기 전용이 아니던 탭: 나중에 더 새 저장이 생기면 그 뒤로는 덮어쓰지 않는다
  const st2 = mkStore();
  const { Z: O } = boot({ cur1: true }, st2); clock = T0; O.save.reset();
  O.save.commit((s) => { s.res.dat += 1; });
  const newer = JSON.parse(st2.get('szf_save')); newer.v = 2; newer.rev = (newer.rev | 0) + 5; newer.res.dat = 77;
  st2.set('szf_save', JSON.stringify(newer));
  const snap = st2.get('szf_save');
  O.save.sync();
  O.save.commit((s) => { s.res.prp += 3; });
  assert.equal(st2.get('szf_save'), snap);
});
