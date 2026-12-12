// 허브 코어(10-core.js) 시험 — node --test scripts/frontier/core.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const CORE = path.join(here, 'src/10-core.js');
const DATA = path.join(here, 'src/20-data.js');
const SIEGE = path.join(here, 'src/32-siege.js');
function loadSiege() { delete globalThis.SZFS; vm.runInThisContext(readFileSync(SIEGE, 'utf8'), { filename: SIEGE }); return globalThis.SZFS; }

function loadCore() {
  delete globalThis.SZF;
  vm.runInThisContext(readFileSync(CORE, 'utf8'), { filename: CORE });
  return globalThis.SZF;
}

/* 같은 모양의 작은 데이터 (실제 숫자는 DESIGN.md 와 같게) */
function fixture() {
  const need = [0, 10, 20, 32, 42, 56, 66, 78];
  const jump = [0, 40, 90, 160, 250, 360, 490, 640];
  const SECTORS = need.map((ns, i) => ({
    n: i + 1, key: 's' + (i + 1), name: { ko: '섹터' + (i + 1), en: 'S' + (i + 1) }, scene: 's001', live: i < 5,
    needStars: ns, jumpPrp: jump[i], mut: null, open: { ko: 'o', en: 'o' }, close: { ko: 'c', en: 'c' }
  }));
  const DEST = {}; const ORDER = [];
  // 섹터1: m01..m06(6곳 = 별 18), 섹터2: m07..m09, 섹터3: m10
  const spec = [
    ['m01', 1, 'orbit', null], ['m02', 1, 'colony', 'ice'], ['m03', 1, 'wp', null], ['m04', 1, 'colony', 'foundry'],
    ['m05', 1, 'home', null], ['m06', 1, 'colony', 'obs', true],
    ['m07', 2, 'orbit', 'ice'], ['m08', 2, 'boss', null], ['m09', 2, 'colony', 'obs', true],
    ['m10', 3, 'colony', 'ice', true]
  ];
  spec.forEach((r, i) => {
    const id = r[0];
    DEST[id] = {
      id, n: i + 1, sec: r[1], name: { ko: id, en: id }, scene: 's00' + ((i % 9) + 1), kind: r[2], lean: r[3], xy: [50, 50],
      mission: { z0: 0, capMs: 60000, goal: { t: 'tr' }, feat: { fuel: 0, beam: 0, items: 0, sat: 1 }, limits: { hearts: 3, fuel: 1 }, mods: { floorMs: 1250, speedCap: 140 } },
      stars: [{ t: 'win' }, { t: 'links', n: 2 }, { t: 'hearts', n: 3 }],
      brief: { ko: 'b', en: 'b' }, win: { ko: 'w', en: 'w' }, last: r[4] || undefined
    };
    ORDER.push(id);
  });
  return {
    SECTORS, DEST, ORDER,
    BUILD: {
      ice: { res: 'prp', rate: 8, name: { ko: '얼음', en: 'Ice' } }, foundry: { res: 'aly', rate: 6, name: { ko: '제련', en: 'Foundry' } },
      obs: { res: 'dat', rate: 3, name: { ko: '관측', en: 'Obs' } }, relay: { res: null, rate: 0, capH: 1, bonus: 0.02, name: { ko: '중계', en: 'Relay' } }
    },
    LEAN_OFF: 0.6, FOUND: { base: 30, mult: 1.25 }, UP: { 2: { aly: 40 }, 3: { aly: 90 }, 4: { aly: 180, prp: 60 }, 5: { aly: 320, prp: 120 } },
    TECH: [
      { id: 'hull', cost: 10, sec: 1, eff: { hearts: 1 } }, { id: 'damp', cost: 25, sec: 1, eff: { iframeMs: 500 } },
      { id: 'tank', cost: 25, sec: 2, eff: { fuel: 0.25 } }, { id: 'shield', cost: 45, sec: 3, eff: { startItems: ['shield'] } },
      { id: 'spec', cost: 40, sec: 2, eff: { datMul: 0.2 } }, { id: 'relay', cost: 30, sec: 1, eff: { capH: 4 } }
    ],
    REWARD: { base: (s) => ({ aly: 22 + 8 * s, prp: 10 + 4 * s, dat: 2 + s }), replay: 0.35, starDat: (s) => 2 + s, failMin: 0.25, failSpan: 0.5, daily: 1.5 },
    EARTH: { pod: { aly: 30, prp: 12, dat: 2 }, perSector: 0.25, maxPods: 3, streakStep: 0.05, streakMax: 0.35 }
  };
}

const T0 = new Date(2026, 11, 10, 9, 0, 0).getTime();
const H = 3600000;
const DAY = (n, hh = 9) => new Date(2026, 11, 10 + n, hh, 0, 0).getTime();

function mkStore() {
  const m = new Map();
  return { m, get: (k) => (m.has(k) ? m.get(k) : null), set: (k, v) => { m.set(k, String(v)); }, remove: (k) => { m.delete(k); } };
}
let clock = T0;
function fresh(withData = true) {
  const Z = loadCore();
  const st = mkStore();
  Z._setStore(st);
  clock = T0;
  Z._setNow(() => clock);
  if (withData) Z.data = fixture();
  Z.save.reset();
  return { Z, st };
}
const give = (Z, o) => Z.save.commit((s) => { Object.assign(s.res, o); });
let runN = 0;
function mkRes(Z, id, over = {}) {
  const d = Z.data.DEST[id];
  const r = Object.assign({
    t: 'szf:result', v: 1, run: 'r' + (++runN), id, seed: 50000 + 37 * d.n, won: true, reason: 'win', relMs: 60000, goalMs: 30000, prog: 1, hearts: 3, zone: 0,
    stats: { links: 2, graze: 5, comboMax: 3, fever: 0, hits: 0, tankers: 0, fuelEnd: 0.5, boss: 0 }
  }, over);
  if (over.stats) r.stats = Object.assign({ links: 2, graze: 5, comboMax: 3, fever: 0, hits: 0, tankers: 0, fuelEnd: 0.5, boss: 0 }, over.stats);
  return Z.econ.sign(r);
}
const clearAll = (Z, ids) => ids.forEach((id) => Z.econ.applyResult(mkRes(Z, id)));

/* ───────── 뼈대·i18n ───────── */
test('t/L/fmt/fmtDur', () => {
  const { Z } = fresh();
  Z.i18n.add({ en: { hi: 'Hi {name}!', only_en: 'EN' }, ko: { hi: '안녕 {name}!', only_ko: 'KO' } });
  Z.setLang('ko');
  assert.equal(Z.t('hi', { name: '카이' }), '안녕 카이!');
  Z.setLang('ja');
  assert.equal(Z.lang, 'ja');
  assert.equal(Z.t('hi', { name: 'x' }), 'Hi x!');   // ja 없음 → en
  assert.equal(Z.t('only_ko'), 'KO');                 // en 도 없음 → ko
  assert.equal(Z.t('nope'), 'nope');
  assert.equal(Z.t('collect'), '受け取る');
  Z.setLang('xx-YY');
  assert.equal(Z.lang, 'en');
  assert.equal(Z.save.get().set.lang, 'en');
  Z.setLang('ko');
  assert.equal(Z.L({ ko: '가', en: 'a' }), '가');
  Z.setLang('es');
  assert.equal(Z.L({ ko: '가', en: 'a' }), 'a');
  assert.equal(Z.L({ ko: '가' }), '가');
  assert.equal(Z.fmt(999), '999'); assert.equal(Z.fmt(1234), '1.2k'); assert.equal(Z.fmt(12345), '12k');
  assert.equal(Z.fmt(999999), '999k'); assert.equal(Z.fmt(2500000), '2.5M'); assert.equal(Z.fmt(-1500), '-1.5k');
  assert.equal(Z.fmtDur(192000), '3:12'); assert.equal(Z.fmtDur(5 * H + 20 * 60000), '5h 20m'); assert.equal(Z.fmtDur(-5), '0:00');
});

test('lang falls back to luckyplz_lang then navigator', () => {
  const { Z, st } = fresh();
  st.set('luckyplz_lang', 'pt');
  Z.save.reset(); // lang 빈 값
  Z.save._reload();
  assert.equal(Z.lang, 'pt');
  st.set('luckyplz_lang', 'fr');
  Z.save._reload();
  assert.equal(Z.lang, 'en');
});

test('events', () => {
  const { Z } = fresh();
  let n = 0; const off = Z.on('save', () => { n++; });
  Z.on('save', () => { throw new Error('x'); }); // 한 핸들러 오류가 다른 것을 막지 않음
  const orig = console.error; console.error = () => {};
  Z.save.commit((s) => { s.res.dat = 1; });
  console.error = orig;
  assert.equal(n, 1); off(); Z.save.commit((s) => { s.res.dat = 2; }); assert.equal(n, 1);
});

/* ───────── 저장 ───────── */
test('save defaults, unknown fields preserved, per-field fill', () => {
  const { Z, st } = fresh();
  st.set('szf_save', JSON.stringify({ v: 1, rev: 7, res: { prp: 5 }, future: { a: 1 }, set: { lang: 'ko', extra: 'k' }, tech: { hull: 1 } }));
  Z.save._reload();
  const s = Z.save.get();
  assert.equal(s.res.prp, 5); assert.equal(s.res.aly, 0); assert.equal(s.res.dat, 0);
  assert.deepEqual(s.future, { a: 1 }); assert.equal(s.set.extra, 'k'); assert.equal(s.set.motion, 1);
  assert.equal(s.tech.hull, 1); assert.equal(s.tech.spec, 0); assert.equal(s.sec.open, 1);
  Z.save.commit((x) => { x.res.dat = 3; });
  const raw = JSON.parse(st.get('szf_save'));
  assert.equal(raw.future.a, 1); assert.equal(raw.rev, 8); assert.equal(raw.res.dat, 3);
});

test('save schema has exactly the DESIGN fields', () => {
  const { Z } = fresh();
  const k = Object.keys(Z.save.get()).sort();
  assert.deepEqual(k, ['bloc', 'bs', 'carry', 'claim', 'cl', 'codex', 'col', 'created', 'daily', 'earth', 'lastSeen', 'mis', 'res', 'rev', 'sec', 'seen', 'set', 'sg', 'stats', 'tech', 'upd', 'v', 'war'].sort());
});

test('corrupt save falls back to defaults and keeps a backup', () => {
  const { Z, st } = fresh();
  st.set('szf_save', '{not json');
  Z.save._reload();
  assert.equal(Z.save.get().res.prp, 0);
  assert.equal(st.get('szf_save_bad'), '{not json');
});

test('migrate: legacy object without version, future version preserved', () => {
  const { Z, st } = fresh();
  st.set('szf_save', JSON.stringify({ res: { aly: 9 } }));
  Z.save._reload();
  assert.equal(Z.save.get().v, 2); assert.equal(Z.save.get().res.aly, 9);
  const o = Z.save.migrate({ v: 0, x: 1 });
  assert.equal(o.v, 2); assert.equal(o.x, 1);
  st.set('szf_save', JSON.stringify({ v: 9, rev: 3, zzz: 1, res: { dat: 4 } }));
  Z.save._reload();
  assert.equal(Z.save.get().v, 9); assert.equal(Z.save.get().zzz, 1);
});

test('commit rolls back if the callback throws', () => {
  const { Z } = fresh();
  give(Z, { aly: 10 });
  assert.throws(() => Z.save.commit((s) => { s.res.aly = 1; throw new Error('boom'); }));
  assert.equal(Z.save.get().res.aly, 10);
});

test('export/import round trip, tamper detection', () => {
  const { Z } = fresh();
  give(Z, { aly: 123, prp: 4 });
  Z.save.commit((s) => { s.mis.m01 = { s: 7, b: 5000, t: 2, f: 0 }; s.set.lang = 'ko'; });
  const code = Z.save.exportCode();
  assert.match(code, /^SZF1\.[A-Za-z0-9_-]+\.[0-9a-z]+$/);
  Z.save.reset();
  assert.equal(Z.save.get().res.aly, 0);
  const r = Z.save.importCode(code);
  assert.equal(r.ok, true);
  assert.equal(Z.save.get().res.aly, 123); assert.equal(Z.save.get().mis.m01.s, 7);
  const parts = code.split('.');
  const bad = parts[0] + '.' + parts[1].slice(0, -2) + (parts[1].slice(-2) === 'AA' ? 'BB' : 'AA') + '.' + parts[2];
  assert.equal(Z.save.importCode(bad).why, 'sum');
  assert.equal(Z.save.importCode('garbage').why, 'format');
  assert.equal(Z.save.importCode('SZF1.' + 'A'.repeat(130000) + '.x').why, 'size');
  // 체크섬은 맞지만 JSON 이 아님
  const body = 'AAAA';
  const fake = 'SZF1.' + body + '.' + Z.util.fnv1a32(body).toString(36);
  assert.equal(Z.save.importCode(fake).ok, false);
  // 유니코드 왕복
  Z.save.commit((s) => { s.set.lang = '한글😀'; });
  const c2 = Z.save.exportCode(); Z.save.reset();
  assert.equal(Z.save.importCode(c2).ok, true); assert.equal(Z.save.get().set.lang, '한글😀');
});

test('import merge: the save that is further along wins wholesale, stars/codex/stats merge', () => {
  const { Z } = fresh();
  // 기기 A: 커밋 횟수(rev)만 높다(별 1, 거점 1). 기기 B: rev 는 낮지만 더 멀리 갔다(별 3, 기술 1)
  Z.save.commit((s) => { s.res.aly = 100; s.mis.m01 = { s: 1, b: 100, t: 1, f: 0 }; s.stats.wins = 2; s.codex = [1]; s.col.push({ id: 'm01', b: 'ice', lv: 1 }); });
  Z.save.commit((s) => { s.stats.flights = 9; });
  const codeA = Z.save.exportCode(); // rev 2
  Z.save.reset();
  Z.save.commit((s) => { s.res.aly = 900; s.res.prp = 50; s.mis.m01 = { s: 6, b: 900, t: 1, f: 0 }; s.mis.m02 = { s: 1, b: 1, t: 1, f: 0 }; s.stats.wins = 5; s.codex = [2, 4]; s.tech.hull = 1; });
  const codeB = Z.save.exportCode();
  assert.equal(Z.save.get().rev, 1);
  // B 에서 A 를 가져온다 — rev 는 A 가 높지만 B 가 더 멀리 갔으니 B 가 남고 기록만 합친다
  const r = Z.save.importCode(codeA);
  assert.equal(r.took, 'current');
  let s = Z.save.get();
  assert.equal(s.res.aly, 900); assert.equal(s.res.prp, 50);           // 자원은 통째로 B
  assert.equal(s.tech.hull, 1); assert.equal(s.col.length, 0);          // 기술·거점도 B(합치지 않는다 = 이중 지급 없음)
  assert.equal(s.mis.m01.s, 7); assert.equal(s.mis.m01.b, 900);          // 별 합침(1|6), 기록 max
  assert.ok(s.mis.m02); assert.equal(s.stats.wins, 5); assert.equal(s.stats.flights, 9);
  assert.deepEqual(s.codex, [3, 4]);
  assert.equal(s.rev, 3);                                                // 양쪽(2, 1)보다 크다
  // 반대로 A 에서 B 를 가져오면 들어온 쪽이 남는다
  Z.save.reset();
  Z.save.importCode(codeA);
  const r2 = Z.save.importCode(codeB);
  assert.equal(r2.took, 'incoming');
  s = Z.save.get();
  assert.equal(s.res.aly, 900); assert.equal(s.tech.hull, 1); assert.equal(s.mis.m01.s, 7);
  // 진행이 같으면 최근(rev 높은) 것, 그것도 같으면 지금 것
  const same = Z.save.exportCode();
  Z.save.commit((x) => { x.res.aly = 5; });
  const r3 = Z.save.importCode(same);
  assert.equal(r3.took, 'current'); assert.equal(Z.save.get().res.aly, 5);
});

function mkCode(Z, obj) {
  // exportCode 와 같은 포장(본문 base64url + fnv1a32). 체크섬은 누구나 다시 계산할 수 있다 = 인증이 아니다
  const b64 = Buffer.from(JSON.stringify(obj), 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return 'SZF1.' + b64 + '.' + Z.util.fnv1a32(b64).toString(36);
}
const rawJson = (txt) => { const b64 = Buffer.from(txt, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); return b64; };

test('import: a crafted code cannot pollute Object.prototype or smuggle unknown/deep fields', () => {
  const { Z } = fresh();
  Z.save.commit((s) => { s.mis.m01 = { s: 1, b: 10, t: 1, f: 0 }; s.res.aly = 50; });
  Z.save.commit((s) => { s.stats.flights = 3; });
  Z.save.commit((s) => { s.stats.flights = 4; });
  // JSON 문자열로 직접 짠다(객체 리터럴의 __proto__ 는 칸이 아니라 프로토타입 지정이라서)
  const evil = '{"v":1,"rev":1,"res":{"prp":1,"aly":1,"dat":1},"mis":{"__proto__":{"s":7,"b":1,"t":1},"constructor":{"s":7}},'
    + '"war":{"fr":{"__proto__":{"st":9,"w":9}},"sk":{"w":0,"l":0},"seen":0},"x":' + '{"x":'.repeat(3000) + '1' + '}'.repeat(3000) + ',"zzz":{"a":1}}';
  const body = rawJson(evil);
  const code = 'SZF1.' + body + '.' + Z.util.fnv1a32(body).toString(36);
  const r = Z.save.importCode(code);
  assert.equal(r.ok, true);
  assert.equal(({}).s, undefined); assert.equal(({}).st, undefined); assert.equal(({}).w, undefined);
  ['s', 'b', 't', 'st', 'w'].forEach((k) => assert.equal(Object.prototype.hasOwnProperty.call(Object.prototype, k), false, k));
  const s = Z.save.get();
  assert.equal(Object.keys(s.mis).join(','), 'm01');                     // __proto__·constructor 는 미션이 아니다
  assert.equal(Object.keys(s.war.fr).length, 0);
  assert.equal(s.x, undefined); assert.equal(s.zzz, undefined);          // 모르는 칸은 가져오지 않는다
  Z.save.commit((x) => { x.res.dat = 9; });                              // 그 뒤로도 저장이 된다
  assert.equal(Z.save.get().res.dat, 9);
  // 들어온 쪽이 이기는 길도 같다
  Z.save.reset();
  assert.equal(Z.save.importCode(code).ok, true);
  assert.equal(Object.keys(Z.save.get().mis).length, 0); assert.equal(Z.save.get().x, undefined);
  assert.equal(({}).s, undefined);
  // 더 새 판의 코드는 받지 않는다(모르는 칸을 지운 채 덮어쓰지 않게)
  assert.equal(Z.save.importCode(mkCode(Z, { v: 3, rev: 99, res: { prp: 1, aly: 1, dat: 1 } })).why, 'newer');
});

test('a save written by a newer version is kept read-only', () => {
  const { Z, st } = fresh();
  const raw = JSON.stringify({ v: 9, rev: 3, zzz: 1, res: { dat: 4, prp: 0, aly: 0 }, col: [{ id: 'm01', b: 'future-kind', lv: 9 }] });
  st.set('szf_save', raw);
  Z.save._reload();
  const seen = [];
  Z.on('savefail', (w) => seen.push(w));
  Z.save.commit((s) => { s.res.dat = 5; });
  Z.save.commit((s) => { s.res.dat = 6; });
  assert.equal(st.get('szf_save'), raw);                                 // 한 글자도 덮어쓰지 않았다
  assert.deepEqual(seen, ['newer']);                                     // 한 번만 알린다
  assert.equal(Z.save.state.newer, true);
});

test('two tabs: a stale tab picks up the other tab\'s progress instead of overwriting it', () => {
  const A = loadCore(); const st = mkStore();
  A._setStore(st); A._setNow(() => clock); A.data = fixture(); A.save.reset();
  const B = loadCore();
  B._setStore(st); B._setNow(() => clock); B.data = fixture();
  B.save.get();                                                          // B 가 지금 상태를 읽어 둔다(묵은 캐시)
  globalThis.SZF = A;
  const res = mkRes(A, 'm01');
  assert.equal(A.econ.applyResult(res).ok, true);                        // A 에서 미션 승리
  assert.equal(A.econ.stars('m01'), 3);
  const before = JSON.parse(st.get('szf_save')).res.aly;
  B.save.commit((s) => { s.set.mute = 1; });                             // B 에서 아무 저장이나
  const raw = JSON.parse(st.get('szf_save'));
  assert.equal(raw.mis.m01.s, 7);                                        // A 의 별이 남아 있다
  assert.equal(raw.res.aly, before); assert.equal(raw.set.mute, 1);
  assert.equal(B.econ.stars('m01'), 3);
  // storage 이벤트 없이도 sync() 로 받아들인다
  A.save.commit((s) => { s.res.dat += 7; });
  let fired = 0; B.on('save', () => { fired++; });
  assert.equal(B.save.sync(), true); assert.equal(fired, 1);
  assert.equal(B.save.get().res.dat, A.save.get().res.dat);
  assert.equal(B.save.sync(), false);                                    // 바뀐 게 없으면 아무 일도 없다
});

test('save failure is reported once, and clears when writes work again', () => {
  const Z = loadCore();
  let block = true; const m = new Map();
  Z._setStore({ get: (k) => (m.has(k) ? m.get(k) : null), set: (k, v) => { if (block) return false; m.set(k, String(v)); return true; }, remove: (k) => { m.delete(k); } });
  Z._setNow(() => T0); Z.data = fixture();
  const ev = [];
  Z.on('savefail', (w) => ev.push('fail:' + w)); Z.on('saveok', () => ev.push('ok'));
  Z.save.reset();
  Z.save.commit((s) => { s.res.dat = 7; });
  Z.save.commit((s) => { s.res.dat = 8; });
  assert.deepEqual(ev, ['fail:store']); assert.equal(Z.save.state.failed, true);
  assert.equal(Z.save.get().res.dat, 8);                                 // 이번 세션은 메모리로 계속
  block = false;
  Z.save.commit((s) => { s.res.dat = 9; });
  assert.deepEqual(ev, ['fail:store', 'ok']); assert.equal(Z.save.state.failed, false);
  assert.equal(JSON.parse(m.get('szf_save')).res.dat, 9);
});

test('storage blocked: falls back to memory and keeps working', () => {
  const Z = loadCore();
  const throwing = { get() { throw new Error('blocked'); }, set() { throw new Error('blocked'); }, remove() { throw new Error('blocked'); } };
  // 어댑터가 던져도 허브가 죽지 않아야 한다
  Z._setStore(throwing); Z._setNow(() => T0); Z.data = fixture();
  Z.save.reset();
  Z.save.commit((s) => { s.res.dat = 7; });
  assert.equal(Z.save.get().res.dat, 7);
  // 기본 어댑터 + localStorage 가 던지는 환경
  Z._setStore(null);
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('SecurityError'); } });
  try {
    Z.save._reload();
    Z.save.commit((s) => { s.res.dat = 11; });
    Z.save._reload();
    assert.equal(Z.save.get().res.dat, 11); // 메모리에 남아 있음
  } finally { delete globalThis.localStorage; }
});

/* ───────── 경제 ───────── */
function colonize(Z, list) {
  Z.save.commit((s) => { list.forEach(([id, b, lv]) => s.col.push({ id, b, lv: lv || 1 })); s.claim = clock; });
}

test('rates: lean efficiency, level, relay bonus cap', () => {
  const { Z } = fresh();
  colonize(Z, [['m02', 'ice', 2], ['m02x', 'ice', 1]]); // m02x 는 데이터에 없음 → 불이익 없음
  assert.equal(Z.econ.rates().prp, 8 * 2 * 1 + 8);
  Z.save.reset();
  colonize(Z, [['m02', 'foundry', 1], ['m04', 'foundry', 1], ['m01', 'obs', 1]]);
  const r = Z.econ.rates();
  assert.ok(Math.abs(r.aly - (6 * 0.6 + 6)) < 1e-9);  // m02(lean ice)에 제련소 = 60%, m04(lean foundry) = 100%
  assert.equal(r.dat, 3);                              // m01 lean 없음 → 100%
  colonize(Z, [['m03', 'relay'], ['m03a', 'relay'], ['m03b', 'relay'], ['m03c', 'relay'], ['m03d', 'relay'], ['m03e', 'relay'], ['m03f', 'relay']]);
  assert.ok(Math.abs(Z.econ.relayBonus() - 0.10) < 1e-9); // 상한 +10%
  assert.ok(Math.abs(Z.econ.rates().dat - 3.3) < 1e-9);
});

test('pending/collect: offline cap, relay + tech cap, rollback guard', () => {
  const { Z } = fresh();
  colonize(Z, [['m01', 'ice', 1]]); // 8/h (m01 lean 없음)
  assert.equal(Z.econ.capH(), 8);
  let p = Z.econ.pending(T0 + 3 * H);
  assert.equal(p.prp, 24); assert.equal(p.full, false);
  p = Z.econ.pending(T0 + 30 * H);
  assert.equal(p.prp, 64); assert.equal(p.full, true);          // 8h 상한
  // 중계 3기 → +3h, 기술 → +4h, 상한 12h
  colonize(Z, [['m03', 'relay'], ['m03a', 'relay'], ['m03b', 'relay']]);
  assert.equal(Z.econ.capH(), 11);
  Z.save.commit((s) => { s.tech.relay = 1; });
  assert.equal(Z.econ.capH(), 12);
  colonize(Z, [['m03c', 'relay'], ['m03d', 'relay']]);
  assert.equal(Z.econ.capH(), 12);                                // 하드 최대
  const rate = Z.econ.rates().prp; // 8 * 1.10
  assert.ok(Math.abs(rate - 8.8) < 1e-9);
  assert.equal(Z.econ.pending(T0 + 100 * H).prp, Math.floor(8.8 * 12));
  // 수령
  const got = Z.econ.collect(T0 + 2 * H);
  assert.equal(got.prp, Math.floor(8.8 * 2)); assert.equal(Z.save.get().res.prp, got.prp); assert.equal(Z.save.get().claim, T0 + 2 * H);
  assert.equal(Z.econ.pending(T0 + 2 * H).prp, 0);
  // 시계 역행
  assert.equal(Z.econ.pending(T0 - 5 * H).prp, 0);
  assert.deepEqual(Z.econ.collect(T0 - 5 * H), { prp: 0, aly: 0, dat: 0 });
  assert.equal(Z.save.get().claim, T0 - 5 * H);                  // 역행 복구
  assert.equal(Z.econ.pending(T0 - 4 * H).prp, Math.floor(8.8 + 0.6));   // 앞서 받고 남은 0.6 이 이어진다
});

test('collect keeps the fraction, so collecting often pays the same as waiting', () => {
  const { Z } = fresh();
  colonize(Z, [['m01', 'obs', 1]]); // 3/h
  const M = 60000;
  assert.equal(Z.econ.collect(T0 + 50 * M).dat, 2);                      // 2.5 → 2, 0.5 남김
  assert.ok(Math.abs(Z.save.get().carry.dat - 0.5) < 1e-9);
  assert.equal(Z.econ.pending(T0 + 100 * M).dat, 3);                     // 2.5 + 0.5
  assert.equal(Z.econ.collect(T0 + 100 * M).dat, 3);
  assert.equal(Z.save.get().res.dat, 5);                                 // 100분 = 5, 한 번에 받은 것과 같다
  assert.equal(Z.save.get().carry.dat, 0);
  // 한도에 닿아 있었으면 남은 소수는 버린다(한도 위로 새지 않게)
  Z.save.reset(); colonize(Z, [['m01', 'ice', 1], ['m03', 'relay']]);    // 8 × 1.02 = 8.16/h, 한도 9h
  assert.equal(Z.econ.collect(T0 + 50 * H).prp, Math.floor(8.16 * 9));
  assert.equal(Z.save.get().carry.prp, 0);
  // 거점을 세울 때(settle)도 소수는 이어진다
  Z.save.reset(); colonize(Z, [['m01', 'obs', 1]]);
  give(Z, { aly: 500 }); Z.save.commit((s) => { s.mis.m02 = { s: 1, b: 1, t: 1, f: 0 }; });
  clock = T0 + 50 * M;
  assert.equal(Z.econ.found('m02', 'ice').ok, true);
  assert.equal(Z.save.get().res.dat, 2); assert.ok(Math.abs(Z.save.get().carry.dat - 0.5) < 1e-9);
});

test('collect with nothing earned does not move the claim clock', () => {
  const { Z } = fresh();
  colonize(Z, [['m01', 'obs', 1]]); // 3/h
  Z.econ.collect(T0 + 10 * 60000);  // 0.5 → 0
  assert.equal(Z.save.get().claim, T0);
  assert.equal(Z.econ.collect(T0 + H).dat, 3);
});

test('found: first free, cost sequence, kind and star rules', () => {
  const { Z } = fresh();
  assert.equal(Z.econ.canFound('m01').why, 'stars');            // 별이 있어야
  Z.save.commit((s) => { ['m01', 'm02', 'm03', 'm04', 'm05', 'm06', 'm07', 'm08'].forEach((id) => { s.mis[id] = { s: 1, b: 0, t: 1, f: 0 }; }); });
  const c = Z.econ.canFound('m01');
  assert.equal(c.ok, true); assert.equal(c.cost, 0); assert.deepEqual(c.kinds, ['ice', 'foundry', 'obs']);
  assert.deepEqual(Z.econ.canFound('m03').kinds, ['relay']);     // wp
  assert.equal(Z.econ.canFound('m05').why, 'kind');              // home
  assert.equal(Z.econ.canFound('m08').why, 'kind');              // boss
  assert.equal(Z.econ.found('m01', 'relay').why, 'kind');        // 종류 불일치
  assert.equal(Z.econ.found('m01', 'ice').ok, true);
  assert.equal(Z.save.get().res.aly, 0);
  assert.equal(Z.save.get().claim, T0);
  assert.equal(Z.econ.canFound('m01').why, 'have');
  assert.equal(Z.econ.canFound('m02').cost, 38);                 // round(30*1.25)=37.5→38
  assert.equal(Z.econ.canFound('m02').why, 'aly');
  const seq = [];
  let n = 1;
  const ids = ['m02', 'm03', 'm04', 'm06', 'm07'];
  ids.forEach((id) => {
    const cost = Math.round(30 * Math.pow(1.25, n)); seq.push(cost);
    give(Z, { aly: cost });
    const r = Z.econ.found(id, id === 'm03' ? 'relay' : 'obs');
    assert.equal(r.ok, true, id); assert.equal(r.cost, cost); assert.equal(Z.save.get().res.aly, 0);
    n++;
  });
  assert.deepEqual(seq, [38, 47, 59, 73, 92]);
  assert.equal(Z.save.get().col.length, 6);
  assert.equal(Z.econ.found('nope', 'ice').ok, false);
});

test('found settles pending first (no retroactive production)', () => {
  const { Z } = fresh();
  colonize(Z, [['m01', 'ice', 1]]);
  Z.save.commit((s) => { s.mis.m04 = { s: 1, b: 0, t: 1, f: 0 }; s.res.aly = 100; });
  clock = T0 + 4 * H;
  assert.equal(Z.econ.found('m04', 'foundry').ok, true);
  assert.equal(Z.save.get().res.prp, 32);                         // 4h 분 먼저 받음
  assert.equal(Z.econ.pending(T0 + 4 * H).aly, 0);               // 새 거점은 지금부터
  assert.equal(Z.econ.pending(T0 + 5 * H).aly, 6);
});

test('upgrade costs and limits', () => {
  const { Z } = fresh();
  colonize(Z, [['m01', 'ice', 1], ['m03', 'relay', 1]]);
  assert.deepEqual(Z.econ.upCost('m01'), { aly: 40, prp: 0 });
  assert.equal(Z.econ.upCost('m03'), null);                       // 중계 기지는 레벨 없음
  assert.equal(Z.econ.upCost('zz'), null);
  assert.equal(Z.econ.upgrade('m01').why, 'res');
  give(Z, { aly: 40 + 90 + 180 + 320, prp: 60 + 120 });
  [{ aly: 40, prp: 0 }, { aly: 90, prp: 0 }, { aly: 180, prp: 60 }, { aly: 320, prp: 120 }].forEach((c, i) => {
    assert.deepEqual(Z.econ.upCost('m01'), c);
    assert.equal(Z.econ.upgrade('m01').ok, true);
    assert.equal(Z.save.get().col[0].lv, i + 2);
  });
  assert.equal(Z.econ.upCost('m01'), null);
  assert.equal(Z.econ.upgrade('m01').why, 'max');
  assert.equal(Z.save.get().res.aly, 0); assert.equal(Z.save.get().res.prp, 0);
});

test('tech: purchase, sector lock, cost', () => {
  const { Z } = fresh();
  const st = Z.econ.techState();
  assert.equal(st.length, 6);
  assert.equal(st.find((t) => t.id === 'hull').locked, false);
  assert.equal(st.find((t) => t.id === 'tank').locked, true);     // 섹터 2 필요
  assert.equal(Z.econ.buyTech('hull').why, 'dat');
  give(Z, { dat: 100 });
  assert.equal(Z.econ.buyTech('hull').ok, true);
  assert.equal(Z.save.get().res.dat, 90);
  assert.equal(Z.econ.buyTech('hull').why, 'own');
  assert.equal(Z.econ.buyTech('tank').why, 'locked');
  assert.equal(Z.econ.buyTech('zzz').why, 'tech');
  Z.save.commit((s) => { s.sec.open = 2; });
  assert.equal(Z.econ.buyTech('tank').ok, true);
  assert.equal(Z.econ.techState().find((t) => t.id === 'tank').own, true);
});

test('earth pods: accrual across days, max 3, streak up/down', () => {
  const { Z } = fresh();
  clock = DAY(0);
  assert.equal(Z.econ.pods(clock).n, 1);                           // 첫 방문 1개
  const nm = Z.econ.pods(DAY(0, 9)).nextMs;
  assert.equal(nm, 15 * H);                                        // 현지 자정까지
  let g = Z.econ.claimPods(clock);
  assert.deepEqual(g, { prp: 12, aly: 30, dat: 2 });
  assert.equal(Z.save.get().earth.streak, 1);
  assert.equal(Z.econ.pods(DAY(0, 23)).n, 0);
  assert.deepEqual(Z.econ.claimPods(DAY(0, 23)), { prp: 0, aly: 0, dat: 0 });
  // 다음 날: 연속 2일 → +5%
  clock = DAY(1);
  assert.equal(Z.econ.pods(clock).n, 1);
  g = Z.econ.claimPods(clock);
  assert.deepEqual(g, { prp: Math.floor(12 * 1.05), aly: Math.floor(30 * 1.05), dat: Math.floor(2 * 1.05) });
  assert.equal(Z.save.get().earth.streak, 2);
  // 열린 섹터 3 → ×1.5
  Z.save.commit((s) => { s.sec.open = 3; });
  g = Z.econ.claimPods(DAY(2));
  assert.equal(g.aly, Math.floor(30 * 1.5 * 1.10));
  // 5일 빠짐(= 5일 쌓임 → 3개 상한), 연속 -4
  const before = Z.save.get().earth.streak; // 3
  assert.equal(before, 3);
  assert.equal(Z.econ.pods(DAY(7)).n, 3);
  assert.equal(Z.econ.pods(DAY(7)).nextMs, 0);
  g = Z.econ.claimPods(DAY(7));
  assert.equal(Z.save.get().earth.streak, 1);                      // -4 → 하한 1
  assert.equal(g.aly, Math.floor(30 * 1.5 * 3));
  // 최대 연속 보너스 +35%
  for (let i = 8; i < 20; i++) Z.econ.claimPods(DAY(i));
  assert.equal(Z.save.get().earth.streak, 8);
  g = Z.econ.claimPods(DAY(20));
  assert.equal(g.aly, Math.floor(30 * 1.5 * 1.35));
  // 시계 역행
  assert.equal(Z.econ.pods(DAY(-3)).n, 0);
});

test('earth pods: a clock that was ahead does not freeze the pods', () => {
  const { Z } = fresh();
  assert.equal(Z.econ.pods(DAY(0)).n, 1);
  Z.econ.claimPods(DAY(400));                                            // 시계가 400일 앞서 있을 때 받았다
  const future = Z.save.get().earth.lastDay;
  assert.equal(Z.econ.pods(DAY(2)).n, 0);                                // 시계를 바로잡은 날: 오늘 몫은 없다
  assert.ok(Z.save.get().earth.lastDay < future);                        // 그러나 날짜는 오늘로 당겨졌다
  assert.equal(Z.econ.pods(DAY(3)).n, 1);                                // 다음 날부터 다시 쌓인다
  assert.ok(Z.econ.claimPods(DAY(3)).aly > 0);
  // 저장을 다시 읽을 때도 바로잡는다
  Z.save.commit((s) => { s.earth.lastDay += 900; });
  clock = DAY(5); Z.save._reload();
  assert.equal(Z.econ.pods(DAY(6)).n, 1);
});

test('stars/totalStars', () => {
  const { Z } = fresh();
  Z.save.commit((s) => { s.mis.m01 = { s: 7, b: 0, t: 1, f: 0 }; s.mis.m02 = { s: 5, b: 0, t: 1, f: 0 }; });
  assert.equal(Z.econ.stars('m01'), 3); assert.equal(Z.econ.stars('m02'), 2); assert.equal(Z.econ.stars('m09'), 0);
  assert.equal(Z.econ.totalStars(), 5);
});

test('starsOf: every condition kind and mercy cap', () => {
  const { Z } = fresh();
  const kinds = [
    [{ t: 'hearts', n: 2 }, { hearts: 2 }, { hearts: 1 }],
    [{ t: 'hits', n: 1 }, { stats: { hits: 1 } }, { stats: { hits: 2 } }],
    [{ t: 'graze', n: 10 }, { stats: { graze: 10 } }, { stats: { graze: 9 } }],
    [{ t: 'links', n: 3 }, { stats: { links: 3 } }, { stats: { links: 2 } }],
    [{ t: 'combo', n: 8 }, { stats: { comboMax: 8 } }, { stats: { comboMax: 7 } }],
    [{ t: 'fever', n: 2 }, { stats: { fever: 2 } }, { stats: { fever: 1 } }],
    [{ t: 'fuel', n: 0.5 }, { stats: { fuelEnd: 0.5 } }, { stats: { fuelEnd: 0.49 } }]
  ];
  kinds.forEach(([cond, passO, failO]) => {
    Z.data.DEST.m01.stars = [{ t: 'win' }, cond, { t: 'win' }];
    assert.deepEqual(Z.econ.starsOf('m01', mkRes(Z, 'm01', passO)), [1, 1, 1], cond.t + ' pass');
    assert.deepEqual(Z.econ.starsOf('m01', mkRes(Z, 'm01', failO)), [1, 0, 1], cond.t + ' fail');
  });
  Z.data.DEST.m01.stars = [{ t: 'win' }, { t: 'win' }, { t: 'win' }];
  assert.deepEqual(Z.econ.starsOf('m01', mkRes(Z, 'm01', { won: false, reason: 'pod' })), [0, 0, 0]);
  assert.deepEqual(Z.econ.starsOf('m01', mkRes(Z, 'm01'), { mercy: true }), [1, 1, 0]);   // 회수 드론: 최대 2
  Z.data.DEST.m01.stars = [{ t: 'win' }, { t: 'weird' }, { t: 'win' }];
  assert.deepEqual(Z.econ.starsOf('m01', mkRes(Z, 'm01')), [1, 0, 1]);                    // 모르는 조건은 0
});

test('applyResult: first clear, replay, spec tech', () => {
  const { Z } = fresh();
  const r1 = Z.econ.applyResult(mkRes(Z, 'm01'));
  assert.equal(r1.ok, true); assert.equal(r1.won, true); assert.equal(r1.first, true); assert.equal(r1.newStars, 3); assert.equal(r1.stars, 3);
  // 섹터 1: base aly 30 prp 14 dat 3, 새 별 3 × (2+1)
  assert.deepEqual(r1.gained, { aly: 30, prp: 14, dat: 3 + 9 });
  assert.deepEqual(Z.save.get().res, { prp: 14, aly: 30, dat: 12 });
  assert.deepEqual(r1.unlocked, ['found:m01']);
  const m = Z.save.get().mis.m01;
  assert.equal(m.s, 7); assert.equal(m.t, 1); assert.equal(m.f, 0); assert.equal(m.b, 60000);
  assert.equal(Z.save.get().stats.wins, 1); assert.equal(Z.save.get().stats.flights, 1);
  // 다시 깨기 ×0.35, 새 별 없음
  const r2 = Z.econ.applyResult(mkRes(Z, 'm01'));
  assert.equal(r2.first, false); assert.equal(r2.newStars, 0); assert.deepEqual(r2.gained, { aly: 10, prp: 4, dat: 1 });
  assert.deepEqual(r2.unlocked, []);
  // 기술 spec +20%
  Z.save.commit((s) => { s.tech.spec = 1; });
  const r3 = Z.econ.applyResult(mkRes(Z, 'm02'));
  assert.equal(r3.gained.dat, Math.floor((3 + 9) * 1.2));
  // 별이 새로 켜지는 경우만 새 별 보상
  Z.save.commit((s) => { s.mis.m03 = { s: 1, b: 0, t: 1, f: 0 }; });
  Z.data.DEST.m03.stars = [{ t: 'win' }, { t: 'links', n: 2 }, { t: 'win' }];
  const r4 = Z.econ.applyResult(mkRes(Z, 'm03'));
  assert.equal(r4.first, false); assert.equal(r4.newStars, 2);
  assert.equal(r4.gained.dat, Math.floor((3 * 0.35 + 2 * 3) * 1.2));
});

test('applyResult: fail with prog, fail streak, mercy suggestion, quit/cv no-ops', () => {
  const { Z } = fresh();
  let r = Z.econ.applyResult(mkRes(Z, 'm01', { won: false, reason: 'pod', prog: 0.5 }));
  assert.equal(r.won, false); assert.equal(r.ok, true);
  const f = 0.25 + 0.5 * 0.5;
  assert.deepEqual(r.gained, { aly: Math.floor(30 * f), prp: Math.floor(14 * f), dat: 0 });
  assert.equal(Z.save.get().mis.m01.f, 1); assert.equal(Z.save.get().mis.m01.s, 0);
  assert.equal(Z.econ.mercySuggested('m01'), false);
  Z.econ.applyResult(mkRes(Z, 'm01', { won: false, reason: 'pod', prog: 0 }));
  assert.equal(Z.econ.mercySuggested('m01'), true);
  assert.equal(Z.save.get().stats.pods, 2);
  // 프로그 0 → 최소 25%
  const r0 = Z.econ.applyResult(mkRes(Z, 'm01', { won: false, reason: 'fuel', prog: 0 }));
  assert.equal(r0.gained.aly, Math.floor(30 * 0.25));
  assert.equal(Z.econ.mercySuggested('m01'), true);
  const win = Z.econ.applyResult(mkRes(Z, 'm01'));
  assert.equal(win.won, true); assert.equal(Z.save.get().mis.m01.f, 0);
  // quit / cv 는 세지 않는다
  const before = JSON.stringify(Z.save.get().stats); const res0 = JSON.stringify(Z.save.get().res);
  const q = Z.econ.applyResult(mkRes(Z, 'm02', { won: false, reason: 'quit', prog: 0.9 }));
  assert.equal(q.noop, true); assert.deepEqual(q.gained, { prp: 0, aly: 0, dat: 0 });
  Z.econ.applyResult(mkRes(Z, 'm02', { won: false, reason: 'cv' }));
  assert.equal(JSON.stringify(Z.save.get().stats), before); assert.equal(JSON.stringify(Z.save.get().res), res0);
  assert.equal(Z.save.get().mis.m02, undefined);
});

test('applyResult: duplicate run id and bad signatures', () => {
  const { Z } = fresh();
  const r = mkRes(Z, 'm01');
  const a = Z.econ.applyResult(r);
  assert.equal(a.ok, true);
  const res1 = JSON.stringify(Z.save.get().res);
  const b = Z.econ.applyResult(r);
  assert.equal(b.dup, true); assert.equal(b.ok, false); assert.deepEqual(b.gained, { prp: 0, aly: 0, dat: 0 });
  assert.equal(JSON.stringify(Z.save.get().res), res1);
  // 서명이 틀리면 무시
  const bad = mkRes(Z, 'm02'); bad.relMs += 1;
  const c = Z.econ.applyResult(bad);
  assert.equal(c.invalid, true); assert.equal(Z.save.get().mis.m02, undefined);
  const nosig = mkRes(Z, 'm02'); delete nosig.sig;
  assert.equal(Z.econ.applyResult(nosig).invalid, true);
  const tamperWin = mkRes(Z, 'm02', { won: false, reason: 'pod' }); tamperWin.won = true;
  assert.equal(Z.econ.applyResult(tamperWin).invalid, true);
  assert.equal(Z.econ.applyResult({ id: 'zz', run: 'x', sig: 'y' }).invalid, true);
  assert.equal(Z.econ.applyResult(null).invalid, true);
  // 정식 16진 8자리만 받는다 — 36진수·십진수 철자(옛 변형)는 같은 해시여도 거절
  Z.econ.applyResult(mkRes(Z, 'm02'));                                   // m03 을 열어 둔다
  const h32 = (r) => Z.util.fnv1a32([r.v, r.id, r.seed, 'true', r.relMs, ...Object.values(r.stats)].join('|'));
  const alt = mkRes(Z, 'm03'); alt.sig = h32(alt).toString(36);
  assert.equal(Z.econ.applyResult(alt).invalid, true);
  const alt2 = mkRes(Z, 'm03'); alt2.sig = String(h32(alt2));
  assert.equal(Z.econ.applyResult(alt2).invalid, true);
  const alt3 = mkRes(Z, 'm03'); alt3.sig = Z.util.fnv1a32('x').toString(36);
  assert.equal(Z.econ.applyResult(alt3).invalid, true);
  assert.equal(Z.save.get().mis.m03, undefined);
  assert.equal(Z.econ.applyResult(mkRes(Z, 'm03')).ok, true);             // 정식 서명은 통과
  // seen 은 8개까지만
  for (let i = 0; i < 12; i++) Z.econ.applyResult(mkRes(Z, 'm04'));
  assert.equal(Z.save.get().seen.length, 8);
});

test('claimPending picks up a result left in storage, once', () => {
  const { Z, st } = fresh();
  assert.equal(Z.econ.claimPending(), null);
  const r = mkRes(Z, 'm01');
  st.set('szf_result', JSON.stringify(r));
  const sum = Z.econ.claimPending();
  assert.equal(sum.won, true); assert.equal(sum.id, 'm01'); assert.equal(st.get('szf_result'), null);
  assert.equal(Z.econ.claimPending(), null);
  st.set('szf_result', JSON.stringify(r));               // 같은 run 다시 → 무시하고 지움
  assert.equal(Z.econ.claimPending(), null); assert.equal(st.get('szf_result'), null);
  st.set('szf_result', '{bad');
  assert.equal(Z.econ.claimPending(), null); assert.equal(st.get('szf_result'), null);
  // applyResult 가 직접 처리하면 같은 run 의 저장분을 지운다
  const r2 = mkRes(Z, 'm02');
  st.set('szf_result', JSON.stringify(r2));
  Z.econ.applyResult(r2);
  assert.equal(st.get('szf_result'), null);
});

test('sectors: stars + finale + prp, soon for non-live', () => {
  const { Z } = fresh();
  let i = Z.econ.sectorInfo(2);
  assert.equal(i.state, 'locked'); assert.equal(i.needStars, 10); assert.equal(i.jumpPrp, 40); assert.equal(i.finaleOk, false);
  assert.equal(Z.econ.sectorState(1), 'open');
  assert.equal(Z.econ.sectorState(6), 'soon'); assert.equal(Z.econ.sectorState(8), 'soon');
  // 별만 채움(마지막 미션 m06 은 아직)
  Z.save.commit((s) => { ['m01', 'm02', 'm03', 'm04'].forEach((id) => { s.mis[id] = { s: 7, b: 0, t: 1, f: 0 }; }); s.res.prp = 100; });
  assert.equal(Z.econ.sectorInfo(2).haveStars, 12);
  assert.equal(Z.econ.sectorState(2), 'locked');                         // finale 안 깸
  assert.equal(Z.econ.openSector(2).ok, false);
  Z.save.commit((s) => { s.mis.m06 = { s: 1, b: 0, t: 1, f: 0 }; s.res.prp = 39; });
  assert.equal(Z.econ.sectorInfo(2).finaleOk, true);
  assert.equal(Z.econ.sectorState(2), 'locked');                         // 추진제 모자람
  Z.save.commit((s) => { s.res.prp = 40; });
  assert.equal(Z.econ.sectorState(2), 'ready');
  assert.equal(Z.econ.sectorState(3), 'locked');                         // 앞 섹터가 열려야
  assert.equal(Z.econ.openSector(2).ok, true);
  assert.equal(Z.save.get().res.prp, 0); assert.equal(Z.save.get().sec.open, 2);
  assert.equal(Z.econ.sectorState(2), 'open');
  // 별이 모자라면 못 연다
  Z.save.commit((s) => { s.res.prp = 999; s.mis.m09 = { s: 1, b: 0, t: 1, f: 0 }; });
  assert.equal(Z.econ.sectorInfo(3).haveStars, 14); assert.equal(Z.econ.sectorState(3), 'locked');
  Z.save.commit((s) => { s.mis.m07 = { s: 7, b: 0, t: 1, f: 0 }; s.mis.m08 = { s: 7, b: 0, t: 1, f: 0 }; });
  assert.equal(Z.econ.sectorState(3), 'ready');
  // 6~8 은 조건이 맞아도 'soon'
  Z.save.commit((s) => { s.sec.open = 5; s.res.prp = 99999; });
  assert.equal(Z.econ.sectorState(6), 'soon'); assert.equal(Z.econ.openSector(6).ok, false);
});

test('applyResult reports sector unlocks', () => {
  const { Z } = fresh();
  Z.save.commit((s) => { ['m01', 'm02', 'm03', 'm04', 'm05'].forEach((id) => { s.mis[id] = { s: 7, b: 0, t: 1, f: 0 }; }); s.res.prp = 200; });
  const r = Z.econ.applyResult(mkRes(Z, 'm06'));
  assert.ok(r.unlocked.indexOf('sector:2') >= 0);
  assert.ok(r.unlocked.indexOf('found:m06') >= 0);
});

test('contract shape, clamps, mercy', () => {
  const { Z } = fresh();
  Z.save.commit((s) => { Object.keys(s.tech).forEach((k) => { s.tech[k] = 1; }); });
  Z.data.TECH.push({ id: 'cheat', cost: 1, sec: 1, eff: { hearts: 5, fuel: 2, iframeMs: 9000, startItems: ['a', 'b'] } });
  Z.save.get().tech.cheat = 1;
  const c = Z.econ.contract('m02', { cv: 4 });
  assert.equal(c.v, 1); assert.equal(c.id, 'm02'); assert.equal(c.cv, 4);
  assert.equal(c.seed, 50000 + 37 * 2);
  assert.match(c.run, /^m02\./);
  assert.equal(c.z0, 0); assert.equal(c.capMs, 60000);
  assert.deepEqual(c.goal, { t: 'tr' }); assert.deepEqual(c.limits, { hearts: 3, fuel: 1 });
  assert.deepEqual(c.tech, { hearts: 1, fuel: 0.25, iframeMs: 500, startItems: ['shield'] });
  assert.deepEqual(c.bg, { scene: Z.data.DEST.m02.scene });
  assert.equal(c.mercy, 0); assert.equal(c.lang, Z.lang);
  assert.notStrictEqual(c.goal, Z.data.DEST.m02.mission.goal);           // 복사본
  assert.notEqual(Z.econ.contract('m02').run, Z.econ.contract('m02').run);
  assert.equal(Z.econ.contract('m02', { mercy: true }).mercy, 1);
  Z.save.commit((s) => { s.mis.m01 = { s: 1, b: 0, t: 1, f: 0 }; s.mis.m02 = { s: 1, b: 0, t: 2, f: 2 }; });
  assert.equal(Z.econ.contract('m02').mercy, 1);                         // 자동 제안
  assert.equal(Z.econ.contract('m02', { mercy: false }).mercy, 0);
  assert.throws(() => Z.econ.contract('nope'));
  // 계약에서 mercy 로 만든 판은 별 최대 2
  const c2 = Z.econ.contract('m03', { mercy: true });
  const res = mkRes(Z, 'm03', { run: c2.run });
  const out = Z.econ.applyResult(res);
  assert.equal(out.newStars, 2);
});

test('daily: deterministic by local date, bonus x1.5 once', () => {
  const { Z } = fresh();
  Z.save.commit((s) => { ['m01', 'm02', 'm03'].forEach((id) => { s.mis[id] = { s: 1, b: 0, t: 1, f: 0 }; }); });
  clock = DAY(0);
  const a = Z.econ.daily(clock);
  assert.ok(['m01', 'm02', 'm03', 'm04'].indexOf(a.id) >= 0); assert.equal(a.done, false);
  assert.equal(Z.econ.daily(DAY(0, 23)).id, a.id);                       // 같은 날 같은 임무
  // 다른 상태로 같은 날짜를 다시 계산해도 같은 선택
  const { Z: Z2 } = fresh();
  Z2.save.commit((s) => { ['m01', 'm02', 'm03'].forEach((id) => { s.mis[id] = { s: 1, b: 0, t: 1, f: 0 }; }); });
  assert.equal(Z2.econ.daily(DAY(0)).id, a.id);
  const picks = new Set();
  for (let d = 0; d < 20; d++) { Z2.save.get().daily.day = 0; picks.add(Z2.econ.daily(DAY(d)).id); }
  assert.ok(picks.size >= 2);
  // 보상 ×1.5 (한 번만)
  clock = DAY(0);
  Z2.save.get().daily.day = 0;
  const id = Z2.econ.daily(clock).id;
  Z2.save.reset(); Z2.save.commit((s) => { ['m01', 'm02', 'm03'].forEach((x) => { s.mis[x] = { s: 7, b: 0, t: 1, f: 0 }; }); });
  Z2.save.get().daily = { day: Z2.util.dayNum(clock), id: 'm02', done: 0 };
  const c = Z2.econ.contract('m02', { daily: true });
  assert.notEqual(c.seed, 50000 + 37 * 2);
  const r = Z2.econ.applyResult(mkRes(Z2, 'm02', { run: c.run, seed: c.seed }));
  assert.equal(r.daily, true);
  assert.deepEqual(r.gained, { aly: Math.floor(30 * 0.35 * 1.5), prp: Math.floor(14 * 0.35 * 1.5), dat: Math.floor(3 * 0.35 * 1.5) });
  assert.equal(Z2.econ.daily(clock).done, true);
  const c2 = Z2.econ.contract('m02', { daily: true });
  const r2 = Z2.econ.applyResult(mkRes(Z2, 'm02', { run: c2.run, seed: c2.seed }));
  assert.equal(r2.daily, false);
  assert.ok(id);
});

test('daily: a flight that crosses midnight still gets the bonus of the day it launched', () => {
  const { Z } = fresh();
  clearAll(Z, ['m01', 'm02', 'm03']);
  clock = DAY(1, 23);
  const d1 = Z.econ.daily(clock);
  assert.ok(d1.id);
  const c = Z.econ.contract(d1.id, { daily: true });
  assert.ok(c.seed >= 100000);                                           // 하루 임무 씨앗
  // 하루 임무가 아닌 목적지에 daily 를 붙여도 하루 임무가 되지 않는다
  const other = ['m01', 'm02', 'm03'].find((id) => id !== d1.id);
  assert.ok(Z.econ.contract(other, { daily: true }).seed < 100000);
  clock = DAY(2, 0) + 60000;                                             // 비행 중에 자정이 지났고
  Z.econ.daily(clock);                                                   // 화면이 새 날의 하루 임무로 넘겼다
  const r = Z.econ.applyResult(mkRes(Z, d1.id, { run: c.run, seed: c.seed }));
  assert.equal(r.daily, true);
  assert.equal(Z.save.get().daily.done, 0);                              // 새 날의 하루 임무는 아직 안 했다
  // 같은 판을 다시 내도 한 번만
  assert.equal(Z.econ.applyResult(mkRes(Z, d1.id, { run: c.run, seed: c.seed })).dup, true);
});

test('drainClassic: per-run cap, per-day cap, 5 max, dedupe, clears queue', () => {
  const { Z, st } = fresh();
  assert.equal(Z.econ.drainClassic(T0), 0);
  st.set('szf_classic_q', JSON.stringify([{ run: 'a', ms: 125000, links: 3 }]));
  assert.equal(Z.econ.drainClassic(T0), 12 + 6); assert.equal(st.get('szf_classic_q'), null);
  assert.equal(Z.save.get().res.dat, 18);
  // 한 판 40 상한
  st.set('szf_classic_q', JSON.stringify([{ run: 'b', ms: 900000, links: 50 }]));
  assert.equal(Z.econ.drainClassic(T0), 22);                              // 하루 40 중 18 쓴 뒤 남은 22
  st.set('szf_classic_q', JSON.stringify([{ run: 'c', ms: 400000, links: 0 }]));
  assert.equal(Z.econ.drainClassic(T0), 0);                               // 하루 상한
  assert.equal(Z.save.get().cl.dat, 40);
  // 다음 날 초기화
  st.set('szf_classic_q', JSON.stringify([{ run: 'd', ms: 400000, links: 0 }]));
  assert.equal(Z.econ.drainClassic(DAY(1)), 40);
  // 같은 run 두 번 → 한 번만
  st.set('szf_classic_q', JSON.stringify([{ run: 'e', ms: 20000, links: 0 }, { run: 'e', ms: 20000, links: 0 }]));
  assert.equal(Z.econ.drainClassic(DAY(2)), 2);
  // 6개째부터는 버림, 모양이 틀린 줄은 무시
  st.set('szf_classic_q', JSON.stringify([{ run: 'f1', ms: 30000 }, { run: 'f2', ms: 30000 }, { run: 'f3', ms: 30000 }, { run: 'f4', ms: 30000 }, { run: 'f5', ms: 30000 }, { run: 'f6', ms: 30000 }, 7]));
  assert.equal(Z.econ.drainClassic(DAY(3)), 5 * 3);
  st.set('szf_classic_q', 'not json');
  assert.equal(Z.econ.drainClassic(DAY(3)), 0); assert.equal(st.get('szf_classic_q'), null);
});

test('current/available follow ORDER and open sectors', () => {
  const { Z } = fresh();
  assert.equal(Z.econ.current(), 'm01');
  assert.equal(Z.econ.available('m01'), true); assert.equal(Z.econ.available('m02'), false);
  Z.econ.applyResult(mkRes(Z, 'm01'));
  assert.equal(Z.econ.current(), 'm02'); assert.equal(Z.econ.available('m02'), true);
  Z.save.commit((s) => { s.mis.m06 = { s: 1, b: 0, t: 1, f: 0 }; });
  assert.equal(Z.econ.available('m07'), false);                           // 섹터 2 닫힘
});

/* ───────── 소리·광고 ───────── */
test('audio is a silent no-op without AudioContext; mute persists', () => {
  const { Z } = fresh();
  assert.equal(Z.audio.unlock(), false);
  assert.doesNotThrow(() => Z.audio.sfx('tap'));
  assert.equal(Z.audio.setMute(true), true);
  assert.equal(Z.save.get().set.mute, 1); assert.equal(Z.audio.isMuted(), true);
  Z.audio.setMute(false); assert.equal(Z.save.get().set.mute, 0);
});

test('audio synth runs against a fake AudioContext, every sfx name', () => {
  const { Z } = fresh();
  let made = 0; let now = 0;
  const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} });
  globalThis.AudioContext = class {
    constructor() { this.state = 'running'; this.destination = {}; }
    get currentTime() { return (now += 1); }
    createGain() { return { gain: param(), connect() {} }; }
    createOscillator() { made++; return { type: '', frequency: param(), connect() {}, start() {}, stop() {} }; }
    resume() {}
  };
  try {
    Z.audio._reset();
    assert.equal(Z.audio.unlock(), true);
    ['tap', 'open', 'launch', 'star1', 'star2', 'star3', 'coin', 'found', 'beam', 'tech', 'pod', 'deny', 'win', 'lose', 'warMove', 'warClash', 'warFlip', 'warWin']
      .forEach((n) => assert.equal(Z.audio.sfx(n), true, n));
    assert.ok(made > 18);
    assert.equal(Z.audio.sfx('nonexistent'), false);
    Z.audio.setMute(true);
    const m0 = made; Z.audio.sfx('tap'); assert.equal(made, m0);              // 음소거
  } finally { delete globalThis.AudioContext; Z.audio._reset(); }
});

test('ads slot resolves {shown:false}', async () => {
  const { Z } = fresh();
  assert.deepEqual(await Z.ads.slot('mission_result', {}), { shown: false });
  assert.deepEqual(await Z.ads.slot('supply_collect'), { shown: false });
});

test('base i18n: every key present in all six languages', () => {
  const { Z } = fresh();
  const langs = ['ko', 'en', 'ja', 'zh', 'es', 'pt'];
  const keys = ['res.prp', 'res.aly', 'res.dat', 'collect', 'launch', 'retry', 'back', 'locked', 'soon', 'free', 'level', 'perHour', 'full', 'podHome'];
  langs.forEach((l) => { Z.setLang(l); keys.forEach((k) => { const v = Z.t(k, { n: 3 }); assert.notEqual(v, k, l + ':' + k); assert.ok(v.length <= 24, l + ':' + k); }); });
  Z.setLang('en'); assert.equal(Z.t('level', { n: 3 }), 'Lv 3'); assert.equal(Z.t('perHour', { n: 8 }), '8/h');
});

/* ───────── 실제 데이터와 연결 (파일이 있을 때만) ───────── */
test('integration with real 20-data.js', { skip: !existsSync(DATA) }, () => {
  const Z = loadCore();
  Z._setStore(mkStore()); clock = T0; Z._setNow(() => clock);
  vm.runInThisContext(readFileSync(DATA, 'utf8'), { filename: DATA });
  assert.ok(Z.data, 'SZF.data');
  Z.save.reset();
  assert.equal(Z.data.SECTORS.length, 8);
  assert.equal(Z.data.ORDER.length, 47);
  assert.equal(Z.econ.current(), 'm01');
  const c = Z.econ.contract('m01', { cv: 1 });
  assert.equal(c.id, 'm01'); assert.equal(c.seed, 50037);
  // m01 은 첫 클리어 한 번으로 별이 생기고 첫 거점이 공짜
  const d = Z.data.DEST.m01;
  const res = Z.econ.sign({
    t: 'szf:result', v: 1, run: 'integ1', id: 'm01', seed: c.seed, won: true, reason: 'win', relMs: 50000, goalMs: 10000, prog: 1, hearts: 3, zone: 0,
    stats: { links: 9, graze: 99, comboMax: 99, fever: 9, hits: 0, tankers: 9, fuelEnd: 1, boss: 0 }
  });
  const out = Z.econ.applyResult(res);
  assert.equal(out.ok, true); assert.equal(out.won, true); assert.ok(out.newStars >= 1);
  const f = Z.econ.canFound('m01');
  assert.equal(f.cost, 0); assert.equal(d.kind === 'orbit' || d.kind === 'colony', true); assert.equal(f.ok, true);
  assert.equal(Z.econ.found('m01', f.kinds[0]).ok, true);
  Z.data.ORDER.forEach((id) => { const t = Z.data.DEST[id]; assert.ok(t.stars && t.stars.length === 3, id); assert.deepEqual(t.stars[0], { t: 'win' }); });
  [1, 2, 3, 4, 5].forEach((n) => assert.equal(Z.data.SECTORS[n - 1].live, true));
  [6, 7, 8].forEach((n) => assert.equal(Z.econ.sectorState(n), 'soon'));
});


/* ───────── 증인 등록: 조종사 · 후원 연합 · 관제 시계 ───────── */
const M0 = Date.UTC(2026, 0, 4, 15, 0, 0);                       // 2026-01-05 00:00 KST (월요일) = 0주 시작
const kst = (w, dow, hh = 12) => M0 + ((w * 7 + dow) * 24 + hh) * H;

test('control clock helpers at boundary instants', () => {
  const { Z } = fresh(); const C = Z.core;
  // 일요일 23:59:59 KST 와 월요일 00:00:00 KST 는 다른 주
  assert.equal(C.weekOf(Date.UTC(2026, 0, 11, 14, 59, 59)), 0);
  assert.equal(C.weekOf(Date.UTC(2026, 0, 11, 15, 0, 0)), 1);
  assert.equal(C.weekOf(Date.UTC(2026, 0, 4, 14, 59, 59)), -1);
  assert.equal(C.weekOf(Date.UTC(2026, 0, 4, 15, 0, 0)), 0);
  // 14:59:59Z 와 15:00:00Z 는 다른 날(한국 자정)
  assert.equal(C.kdayOf(Date.UTC(2026, 0, 4, 15, 0, 0)), C.kdayOf(Date.UTC(2026, 0, 4, 14, 59, 59)) + 1);
  assert.equal(C.dowOf(Date.UTC(2026, 0, 4, 15, 0, 0)), 0);       // 월
  assert.equal(C.dowOf(Date.UTC(2026, 0, 4, 14, 59, 59)), 6);      // 일
  assert.equal(C.dowOf(kst(3, 5)), 5); assert.equal(C.dowOf(kst(3, 6, 23)), 6);
  assert.equal(C.seasonOf(3), 0); assert.equal(C.seasonOf(4), 1); assert.equal(C.seasonOf(7), 1);
  assert.equal(C.weekStartMs(2), kst(2, 0, 0));
});

test('save: pilot and bloc fields — defaults, sanitize, import round trip', () => {
  const { Z, st } = fresh();
  const s = Z.save.get();
  assert.equal(s.set.pilot, ''); assert.deepEqual(s.bloc, { id: '', since: 0, n: 0, chg: -1, next: '', eff: 0 });
  assert.equal(Z.econ.bloc(), null);
  st.set('szf_save', JSON.stringify({ v: 1, set: { pilot: 'A!x' }, bloc: { id: 'nope', next: 'league', eff: 9, n: -3, chg: -9, since: 'x' } }));
  Z.save._reload();
  const t = Z.save.get();
  assert.equal(t.set.pilot, ''); assert.equal(t.bloc.id, ''); assert.equal(t.bloc.next, ''); assert.equal(t.bloc.eff, 0);
  assert.equal(t.bloc.n, 0); assert.equal(t.bloc.chg, -1); assert.equal(t.bloc.since, 0);
  // 내보내기 → 가져오기
  Z._setNow(() => kst(2, 2));
  Z.save.commit((x) => { x.set.pilot = 'sena'; });
  assert.equal(Z.econ.setBloc('assembly').ok, true);
  const code = Z.save.exportCode();
  Z.save.reset();
  assert.equal(Z.save.get().bloc.id, '');
  assert.equal(Z.save.importCode(code).ok, true);
  assert.equal(Z.save.get().set.pilot, 'sena'); assert.equal(Z.econ.bloc(), 'assembly'); assert.equal(Z.save.get().bloc.since, 2);
});

test('bloc: first pick is immediate and sets since', () => {
  const { Z } = fresh();
  Z._setNow(() => kst(5, 5));                 // 토요일이어도 첫 등록은 바로
  assert.deepEqual(Z.econ.setBloc('choir'), { ok: true, eff: 0 });
  assert.equal(Z.econ.bloc(), 'choir');
  assert.equal(Z.save.get().bloc.since, 5); assert.equal(Z.save.get().bloc.n, 0);
  assert.equal(Z.econ.setBloc('zzz').ok, false); assert.equal(Z.econ.setBloc('zzz').error, 'bad');
  assert.deepEqual(Z.econ.setBloc('choir'), { ok: true, eff: 0 });        // 같은 곳 = 아무 일 없음
  assert.equal(Z.save.get().bloc.n, 0);
});

test('bloc: the first change is free and immediate on a weekday', () => {
  const { Z } = fresh();
  Z._setNow(() => kst(1, 2));
  Z.econ.setBloc('commons');
  const st0 = Z.econ.blocState();
  assert.equal(st0.id, 'commons'); assert.equal(st0.freeLeft, 1); assert.equal(st0.canChange, true);
  assert.deepEqual(Z.econ.setBloc('league'), { ok: true, eff: 0 });
  assert.equal(Z.econ.bloc(), 'league');
  const st1 = Z.econ.blocState();
  assert.equal(st1.freeLeft, 0); assert.equal(st1.canChange, true); assert.equal(st1.next, '');
  assert.equal(Z.save.get().bloc.n, 1); assert.equal(Z.save.get().bloc.chg, -1);      // 무료 변경은 시즌을 쓰지 않는다
});

test('bloc: a free change made on Saturday or Sunday waits for Monday', () => {
  const { Z } = fresh();
  Z._setNow(() => kst(1, 1)); Z.econ.setBloc('commons');
  Z._setNow(() => kst(1, 6, 23));            // 일요일 밤
  const r = Z.econ.setBloc('league');
  assert.deepEqual(r, { ok: true, eff: 2 });
  assert.equal(Z.econ.bloc(), 'commons');
  const st = Z.econ.blocState(); assert.equal(st.next, 'league'); assert.equal(st.eff, 2);
  // 월요일 00:00:00 KST 직전·직후
  Z._setNow(() => Date.UTC(2026, 0, 4, 15, 0, 0) + (2 * 7 * 24 * H) - 1000);
  assert.equal(Z.econ.bloc(), 'commons');
  Z._setNow(() => Date.UTC(2026, 0, 4, 15, 0, 0) + (2 * 7 * 24 * H));
  assert.equal(Z.econ.bloc(), 'league');
  assert.equal(Z.save.get().bloc.id, 'commons');          // 아직 굳지 않았다 — 다음 저장 때 굳는다
  give(Z, { prp: 1 });
  const b = Z.save.get().bloc; assert.equal(b.id, 'league'); assert.equal(b.next, ''); assert.equal(b.eff, 0);
});

test('bloc: later changes — once per season, next Monday, locked with the unlock week', () => {
  const { Z } = fresh();
  Z._setNow(() => kst(0, 1)); Z.econ.setBloc('commons');
  Z._setNow(() => kst(0, 2)); assert.equal(Z.econ.setBloc('league').ok, true);        // 무료 첫 변경(바로)
  Z._setNow(() => kst(1, 2));                                                          // 0시즌 1주
  const r = Z.econ.setBloc('assembly');
  assert.deepEqual(r, { ok: true, eff: 2 });
  assert.equal(Z.econ.bloc(), 'league');                                              // 월요일까지는 그대로
  assert.equal(Z.save.get().bloc.chg, 0);
  const lk = Z.econ.setBloc('choir');                                                  // 같은 시즌에 또 = 잠김(예약 중이어도)
  assert.deepEqual(lk, { ok: false, error: 'locked', until: 4 });
  Z._setNow(() => kst(2, 3));                                                          // 월요일이 지나 반영됨
  assert.equal(Z.econ.bloc(), 'assembly');
  const s2 = Z.econ.blocState(); assert.equal(s2.canChange, false); assert.equal(s2.unlockWeek, 4);
  assert.deepEqual(Z.econ.setBloc('commons'), { ok: false, error: 'locked', until: 4 });
  assert.equal(Z.econ.bloc(), 'assembly');
  Z._setNow(() => kst(3, 6, 23));                                                      // 시즌의 마지막 날까지 잠김
  assert.equal(Z.econ.setBloc('commons').ok, false);
  Z._setNow(() => Date.UTC(2026, 0, 4, 15, 0, 0) + 4 * 7 * 24 * H);                    // 시즌 1 첫 순간
  assert.equal(Z.econ.blocState().canChange, true);
  assert.deepEqual(Z.econ.setBloc('commons'), { ok: true, eff: 5 });
  assert.equal(Z.save.get().bloc.n, 3); assert.equal(Z.save.get().bloc.chg, 1);
  assert.equal(Z.econ.bloc(), 'assembly');
});

test('bloc: adoptBloc overwrites without counting a change', () => {
  const { Z } = fresh();
  Z._setNow(() => kst(2, 2));
  assert.equal(Z.econ.adoptBloc('league', '', 0), true);
  assert.equal(Z.econ.bloc(), 'league');
  const b = Z.save.get().bloc; assert.equal(b.n, 0); assert.equal(b.chg, -1); assert.equal(b.since, 2);
  assert.equal(Z.econ.adoptBloc('league', '', 0), false);                              // 같으면 아무 일 없음
  assert.equal(Z.econ.adoptBloc('choir', 'commons', 9), true);
  assert.equal(Z.save.get().bloc.n, 0); assert.equal(Z.save.get().bloc.next, 'commons'); assert.equal(Z.save.get().bloc.eff, 9);
  assert.equal(Z.econ.adoptBloc('nope'), false);
  assert.equal(Z.econ.adoptBloc('assembly', { next: 'choir', eff: 11 }), true);        // 객체 꼴도 받는다
  assert.equal(Z.save.get().bloc.next, 'choir');
  // 서버 값으로 덮어도 시즌 잠금(chg)은 그대로
  Z.save.commit((x) => { x.bloc.n = 2; x.bloc.chg = 0; });
  Z.econ.adoptBloc('commons', '', 0);
  assert.equal(Z.save.get().bloc.chg, 0); assert.equal(Z.save.get().bloc.n, 2);
});

test('contract carries pilot sheet and bloc colour as presentation only', () => {
  const { Z } = fresh();
  Z.data.BLOCS = { league: { hex: '#FF9A3C' } };
  Z.cast = { pilot: () => 'kai', url: (id) => '/assets/frontier/cast/' + id + '.webp?v=abcdef' };
  Z.econ.setBloc('league');
  const c = Z.econ.contract('m01');
  assert.equal(c.pv, '/assets/frontier/cast/kai.webp?v=abcdef'); assert.equal(c.bc, '#FF9A3C');
  Z.cast = { pilot: () => 'kai', url: () => null };
  Z.save.reset();
  const c2 = Z.econ.contract('m01');
  assert.equal('pv' in c2, false); assert.equal('bc' in c2, false);
  // 서명은 결과의 사실로만 만든다 — pv·bc 와 무관
  const r = mkRes(Z, 'm01');
  assert.equal(Z.econ.sigOf(r), Z.econ.sigOf(Object.assign({}, r, { pv: 'x', bc: '#000000' })));
});


/* ───────── 성채전 기록(sg) · 고리 · 계약 장부 · 소속 잠금 (2026-12-11) ───────── */
const kst2 = (week, dow = 0, hh = 12) => Date.UTC(2026, 0, 5) + week * 7 * 24 * H + dow * 24 * H + (hh - 9) * H;

test('sg: default shape, round trip through export/import keeps it, older export without sg loads', () => {
  loadSiege();
  const { Z } = fresh();
  try {
    const sg0 = Z.save.get().sg;
    assert.deepEqual(sg0, globalThis.SZFS.emptyState());
    Z.save.commit((s) => { s.sg.hw = 9; s.sg.claim = [3, 4]; s.sg.share = 20470; s.sg.wk = 5; s.sg.held = { 2: { b: 'league', since: 4, k: 1, pre: '' } }; s.sg.kw = { league: 1 }; s.sg.pt = { 5: { m: 'lo', d: { 20463: [5, 1, 0, 0, 0] }, sec: { a3: 5 }, cv: 0 } }; });
    const want = JSON.parse(JSON.stringify(Z.save.get().sg));
    const code = Z.save.exportCode();
    Z.save.reset();
    assert.deepEqual(Z.save.get().sg, globalThis.SZFS.emptyState());
    assert.equal(Z.save.importCode(code).ok, true);
    assert.deepEqual(Z.save.get().sg, want);
    // 옛 내보내기(sg 칸 없음)
    const old = JSON.parse(JSON.stringify(Z.save.get())); delete old.sg;
    const body = Buffer.from(JSON.stringify(old)).toString('base64url');
    const sum = (() => { let h = 0x811c9dc5; for (const b of Buffer.from(body)) { h ^= b; h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36); })();
    Z.save.reset();
    assert.equal(Z.save.importCode('SZF1.' + body + '.' + sum).ok, true);
    assert.deepEqual(Z.save.get().sg, globalThis.SZFS.emptyState());
  } finally { delete globalThis.SZFS; }
});

test('sg: import keeps the winning snapshot whole and takes the larger clock high-water', () => {
  loadSiege();
  const { Z } = fresh();
  try {
    Z.save.commit((s) => { s.sg.hw = 5; s.sg.claim = [1]; s.sg.share = 100; s.res.prp = 10; });          // 지금 저장
    const incoming = JSON.parse(JSON.stringify(Z.save.get()));
    incoming.sg.hw = 9; incoming.sg.claim = [2, 3]; incoming.sec.open = 3; incoming.rev = 50;                // 더 멀리 간 쪽(별·섹터)
    const body = Buffer.from(JSON.stringify(incoming)).toString('base64url');
    let h = 0x811c9dc5; for (const b of Buffer.from(body)) { h ^= b; h = Math.imul(h, 0x01000193) >>> 0; }
    assert.equal(Z.save.importCode('SZF1.' + body + '.' + h.toString(36)).ok, true);
    const sg = Z.save.get().sg;
    assert.deepEqual(sg.claim, [2, 3]);                    // 합집합([1,2,3])이 아니다 — 이긴 저장의 장부
    assert.equal(sg.hw, 9);
    // 반대: 지금 저장이 이기면 hw 는 큰 값, 장부는 지금 것
    Z.save.commit((s) => { s.sec.open = 5; s.sg.hw = 4; s.sg.claim = [7]; });
    const inc2 = JSON.parse(JSON.stringify(Z.save.get())); inc2.sec.open = 2; inc2.sg.hw = 12; inc2.sg.claim = [8, 9];
    const b2 = Buffer.from(JSON.stringify(inc2)).toString('base64url');
    let h2 = 0x811c9dc5; for (const b of Buffer.from(b2)) { h2 ^= b; h2 = Math.imul(h2, 0x01000193) >>> 0; }
    assert.equal(Z.save.importCode('SZF1.' + b2 + '.' + h2.toString(36)).ok, true);
    assert.deepEqual(Z.save.get().sg.claim, [7]); assert.equal(Z.save.get().sg.hw, 12);
  } finally { delete globalThis.SZFS; }
});

test('sg: two tabs — the stale tab keeps the other tab\'s siege record', () => {
  loadSiege();
  try {
    const A = loadCore(); const st = mkStore();
    A._setStore(st); A._setNow(() => clock); A.data = fixture(); A.save.reset();
    const B = loadCore();
    B._setStore(st); B._setNow(() => clock); B.data = fixture(); B.save.get();
    A.save.commit((s) => { s.sg.claim = [4]; s.sg.hw = 6; });
    B.save.commit((s) => { s.set.mute = 1; });
    const raw = JSON.parse(st.get('szf_save'));
    assert.deepEqual(raw.sg.claim, [4]); assert.equal(raw.sg.hw, 6); assert.equal(raw.set.mute, 1);
  } finally { delete globalThis.SZFS; }
});

test('sg: junk, __proto__ and oversize values are dropped (with SZFS and without)', () => {
  const junk = JSON.parse('{"v":1,"hw":"x","__proto__":{"evil":1},"pt":{"__proto__":{"m":"lo"},"5":{"m":"zz","d":{"20463":[99,9,99,9,99]},"__proto__":{"x":1}},"abc":{}},"held":{"2":{"b":"nope"},"__proto__":{"b":"league"}},"claim":[1,1,-3,"a",2],"kw":{"__proto__":4,"league":3},"extra":{"a":1}}');
  for (const withSiege of [true, false]) {
    if (withSiege) loadSiege(); else delete globalThis.SZFS;
    const { Z, st } = fresh();
    try {
      st.set('szf_save', JSON.stringify({ v: 1, res: { prp: 1 }, sg: junk }));
      Z.save._reload();
      const sg = Z.save.get().sg;
      assert.equal(({}).evil, undefined); assert.equal(Object.prototype.m, undefined);
      assert.equal(Object.prototype.hasOwnProperty.call(sg, '__proto__'), false);
      assert.equal(Object.keys(sg.pt).includes('__proto__'), false);
      if (withSiege) {
        assert.equal(sg.hw, 0); assert.equal(sg.extra, undefined); assert.deepEqual(sg.held, {}); assert.deepEqual(sg.claim, [1, 2]);
        assert.ok(sg.pt[5].d[20463][0] <= 24);
      } else {
        assert.equal(sg.extra && sg.extra.a, 1);     // 없는 모듈은 지우지 않고 모양만 걸러 보존한다
      }
      // 가져오기도 같다
      const code = (() => { const o = { v: 1, res: { prp: 1, aly: 0, dat: 0 }, sg: junk }; const body = Buffer.from(JSON.stringify(o)).toString('base64url'); let h = 0x811c9dc5; for (const b of Buffer.from(body)) { h ^= b; h = Math.imul(h, 0x01000193) >>> 0; } return 'SZF1.' + body + '.' + h.toString(36); })();
      Z.save.reset();
      assert.equal(Z.save.importCode(code).ok, true);
      assert.equal(Object.prototype.hasOwnProperty.call(Z.save.get().sg, '__proto__'), false);
      assert.equal(({}).evil, undefined);
    } finally { delete globalThis.SZFS; }
  }
});

test('sg: without SZFS a save keeps an existing siege record across commits', () => {
  delete globalThis.SZFS;
  const { Z, st } = fresh();
  st.set('szf_save', JSON.stringify({ v: 1, sg: { v: 1, hw: 7, claim: [3], wk: 6, kw: { league: 2 } } }));
  Z.save._reload();
  Z.save.commit((s) => { s.res.prp += 1; });
  const sg = JSON.parse(st.get('szf_save')).sg;
  assert.equal(sg.hw, 7); assert.deepEqual(sg.claim, [3]); assert.equal(sg.kw.league, 2); assert.equal(sg.pt && typeof sg.pt, 'object');
});

test('hooks.rateMul: empty list leaves rates untouched, a hook multiplies with the relay bonus', () => {
  const { Z } = fresh();
  Z.save.commit((s) => { s.sec.open = 3; s.col = [{ id: 'm02', b: 'ice', lv: 2 }, { id: 'm07', b: 'ice', lv: 1 }, { id: 'm03', b: 'relay', lv: 1 }, { id: 'm10', b: 'foundry', lv: 3 }]; });
  const r0 = Z.econ.rates();
  const expect = (() => {   // 옛 식 그대로
    const out = { prp: 0, aly: 0, dat: 0 }; const mul = 1 + Z.econ.relayBonus();
    Z.save.get().col.forEach((c) => { const b = Z.data.BUILD[c.b]; if (!b || !b.res) return; const d = Z.data.DEST[c.id]; const eff = (!d || !d.lean || d.lean === c.b) ? 1 : Z.data.LEAN_OFF; out[b.res] += b.rate * c.lv * eff * mul; });
    return out;
  })();
  assert.deepEqual(Object.values(r0), Object.values(expect));
  assert.deepEqual(Object.values(r0).map((v) => Object.is(v, 0) ? 0 : v), Object.values(expect).map((v) => Object.is(v, 0) ? 0 : v));
  assert.ok(Z.hooks && Array.isArray(Z.hooks.rateMul) && Z.hooks.rateMul.length === 0);
  Z.hooks.rateMul.push((sec) => (sec === 2 ? 1.1 : 1));
  const r1 = Z.econ.rates();
  const mul = 1 + Z.econ.relayBonus();
  assert.equal(r1.prp, 8 * 2 * (Z.data.DEST.m02.lean && Z.data.DEST.m02.lean !== 'ice' ? 0.6 : 1) * mul + 8 * 1 * (Z.data.DEST.m07.lean && Z.data.DEST.m07.lean !== 'ice' ? 0.6 : 1) * mul * 1.1);
  Z.hooks.rateMul.length = 0;
  Z.hooks.rateMul.push(() => { throw new Error('x'); }, () => NaN, () => -2);
  assert.deepEqual(Z.econ.rates(), r0);                     // 죽는 고리·이상한 값은 무시
});

test('contract(id) output is unchanged by the contractFor extraction', () => {
  const { Z, st } = fresh();
  Z.data.BLOCS = { league: { hex: '#FF9A3C' } };
  Z.cast = { pilot: () => 'kai', url: (id) => '/assets/frontier/cast/' + id + '.webp?v=abcdef' };
  Z.econ.setBloc('league');
  Z.save.commit((s) => { s.tech.hull = 1; s.tech.damp = 1; });
  const c = Z.econ.contract('m02', { cv: 2 });
  const d = Z.data.DEST.m02;
  assert.deepEqual(Object.keys(c), ['v', 'id', 'run', 'seed', 'cv', 'z0', 'capMs', 'goal', 'feat', 'limits', 'mods', 'tech', 'bg', 'mercy', 'lang', 'pv', 'bc', 'mn']);
  const { run, ...rest } = c;
  assert.deepEqual(rest, { v: 1, id: 'm02', seed: 50000 + 37 * d.n, cv: 2, z0: 0, capMs: 60000, goal: { t: 'tr' }, feat: d.mission.feat, limits: d.mission.limits, mods: d.mission.mods,
    tech: { hearts: 1, fuel: 0, iframeMs: 500, startItems: [] }, bg: { scene: d.scene }, mercy: 0, lang: Z.lang, pv: '/assets/frontier/cast/kai.webp?v=abcdef', bc: '#FF9A3C', mn: d.name[Z.lang] || d.name.en });
  // 장부: 같은 run 의 meta
  const m = Z.econ.metaOf(run);
  assert.equal(m.id, 'm02'); assert.equal(m.seed, rest.seed); assert.equal(m.daily, 0); assert.equal(typeof m.at, 'number');
  assert.equal(JSON.parse(st.get('szf_run')).run, run);
});

test('contractFor: a spec that is not a DEST row builds a signed-able contract and keeps its own tech and meta', () => {
  const { Z, st } = fresh();
  Z.save.commit((s) => { s.tech.hull = 1; });
  const spec = { id: 'k3', seed: 212345, z0: 5, capMs: 72000, goal: { t: 'gz', n: 8 }, feat: { fuel: 0, beam: 0, items: 0, sat: 1 }, limits: { hearts: 3, fuel: 1 },
    mods: { floorMs: 820, speedCap: 220, noFail: 1 }, tech: { hearts: 0, fuel: 0, iframeMs: 0, startItems: [] }, mercy: 0 };
  const c = Z.econ.contractFor(spec, { cv: 2, dest: { scene: 's034', name: { ko: '고리빛', en: 'Ringglow Keep' } }, meta: { sg: { w: 3, k: 20463, side: 'd', sec: 3 } } });
  assert.equal(c.id, 'k3'); assert.equal(c.seed, 212345); assert.equal(c.cv, 2); assert.deepEqual(c.tech, spec.tech); assert.deepEqual(c.bg, { scene: 's034' });
  assert.equal(c.mn, Z.lang === 'ko' ? '고리빛' : (Z.lang === 'en' ? 'Ringglow Keep' : 'Ringglow Keep'));
  assert.notStrictEqual(c.mods, spec.mods); assert.equal(c.mercy, 0);
  const m = Z.econ.metaOf(c.run);
  assert.deepEqual(m.sg, { w: 3, k: 20463, side: 'd', sec: 3 });
  assert.equal(JSON.parse(st.get('szf_run')).run, c.run);
  assert.throws(() => Z.econ.contractFor({ id: '' }));
  assert.throws(() => Z.econ.contractFor(null));
  // 허브의 contract() 는 여전히 DEST 의 한 줄만
  assert.throws(() => Z.econ.contract('k3'));
});

test('grantInto and podRes: ledger-friendly grants that leave earth.pods alone', () => {
  const { Z } = fresh();
  const before = JSON.stringify(Z.save.get().earth);
  const g = Z.econ.podRes(2);
  assert.deepEqual(g, { prp: 24, aly: 60, dat: 4 });
  assert.deepEqual(Z.econ.podRes(0.25), { prp: 3, aly: 7, dat: 0 });
  let added;
  Z.save.commit((x) => { added = Z.econ.grantInto(x, { prp: 5000, aly: -3, dat: 2.9 }); x.sg.claim = [1]; });
  assert.deepEqual(added, { prp: 1000, aly: 0, dat: 2 });
  assert.equal(Z.save.get().res.prp, 1000); assert.equal(JSON.stringify(Z.save.get().earth), before);
});

test('bloc lock holds when the device clock moves back a season (and when it moves forward)', () => {
  const { Z } = fresh();
  Z._setNow(() => kst2(0, 1)); Z.econ.setBloc('commons');
  Z._setNow(() => kst2(0, 2)); assert.equal(Z.econ.setBloc('league').ok, true);            // 무료 첫 변경
  Z._setNow(() => kst2(5, 1));                                                              // 시즌 1
  assert.deepEqual(Z.econ.setBloc('assembly'), { ok: true, eff: 6 });
  assert.equal(Z.save.get().bloc.chg, 1);
  Z._setNow(() => kst2(1, 1));                                                              // 시계가 시즌 0 으로 되돌아갔다
  assert.equal(Z.econ.blocState().canChange, false);
  assert.deepEqual(Z.econ.setBloc('choir'), { ok: false, error: 'locked', until: 8 });
  assert.equal(Z.econ.blocState().unlockWeek, 8);
  Z._setNow(() => kst2(7, 6, 23));                                                          // 시즌 1 의 끝
  assert.equal(Z.econ.blocState().canChange, false);
  Z._setNow(() => kst2(8, 0, 1));                                                           // 시즌 2
  assert.equal(Z.econ.blocState().canChange, true);
  assert.equal(Z.econ.setBloc('choir').ok, true);
});

test('import: the winner with no bloc takes the loser\'s bloc, change history and pilot', () => {
  const { Z } = fresh();
  Z._setNow(() => kst2(2, 1));
  Z.econ.setBloc('commons');
  Z._setNow(() => kst2(2, 2)); Z.econ.setBloc('league');               // 무료 변경 1회 썼다
  Z.save.commit((x) => { x.set.pilot = 'sena'; x.bloc.n = 2; x.bloc.chg = 0; });
  // 들어오는 저장: 더 멀리 갔지만 소속이 없다
  const inc = JSON.parse(JSON.stringify(Z.save.get()));
  inc.sec.open = 4; inc.bloc = { id: '', since: 0, n: 0, chg: -1, next: '', eff: 0 }; inc.set.pilot = '';
  const body = Buffer.from(JSON.stringify(inc)).toString('base64url');
  let h = 0x811c9dc5; for (const b of Buffer.from(body)) { h ^= b; h = Math.imul(h, 0x01000193) >>> 0; }
  assert.equal(Z.save.importCode('SZF1.' + body + '.' + h.toString(36)).ok, true);
  assert.equal(Z.save.get().sec.open, 4);                              // 들어온 저장이 이겼다
  const b = Z.save.get().bloc;
  assert.equal(b.id, 'league'); assert.equal(b.n, 2); assert.equal(b.chg, 0);
  assert.equal(Z.save.get().set.pilot, 'sena');
  assert.equal(Z.econ.blocState().freeLeft, 0);                        // 무료 첫 변경이 되살아나지 않았다
  assert.equal(Z.econ.blocState().canChange, false);
});

test('contract default cv follows one constant that equals the engine SZ_CV', () => {
  const { Z } = fresh();
  const eng = readFileSync(path.join(here, '..', '..', 'public/games/dodge/index.html'), 'utf8');
  const m = /var SZ_CV\s*=\s*(\d+)\s*;/.exec(eng);
  assert.ok(m, 'engine SZ_CV found');
  assert.equal(Z.CV, +m[1]);
  const c = Z.econ.contractFor({ id: 'k2', seed: 1, z0: 1, capMs: 1000, goal: { t: 'tr' }, feat: {}, limits: {}, mods: {} }, {});
  assert.equal(c.cv, Z.CV);
  assert.equal(Z.econ.contractFor({ id: 'k2', seed: 1, z0: 1, capMs: 1000, goal: { t: 'tr' }, feat: {}, limits: {}, mods: {} }, { cv: 7 }).cv, 7);
});

test('corrupt save is reported (state.bad) and the first backup is never overwritten', () => {
  const { Z, st } = fresh();
  st.set('szf_save', '{first bad');
  Z.save._reload();
  Z.save.get();
  assert.equal(Z.save.state.bad, true);
  assert.equal(st.get('szf_save_bad'), '{first bad');
  st.set('szf_save', '{second bad');
  Z.save._reload();
  assert.equal(Z.save.state.bad, false, '_reload clears the flag');
  Z.save.get();
  assert.equal(Z.save.state.bad, true);
  assert.equal(st.get('szf_save_bad'), '{first bad', 'first backup stays');
});

/* ───────── 두 탭 · 개발 입구 · 잠긴 미션 결과 · 처음부터의 남은 것 ───────── */
// 같은 저장소 위의 두 허브 탭. storage 이벤트는 오지 않는다(이 시험이 직접 전하지 않는다) — 한 탭이 한 일을 다른 탭이 모르는 채 같은 일을 시도한다.
function twoTabs() {
  const st = mkStore();
  const mk = () => { const Z = loadCore(); Z._setStore(st); Z._setNow(() => clock); Z.data = fixture(); return Z; };
  clock = T0;
  const A = mk(); A.save.reset();
  const B = mk(); B.save.get();            // B 의 캐시는 A 의 시작 상태
  return { A, B, st };
}
const seed2 = (Z, f) => Z.save.commit(f);

test('two tabs: collect pays once; the stale tab gets nothing for the same hours', () => {
  const { A, B } = twoTabs();
  seed2(A, (s) => { s.col.push({ id: 'm02', b: 'ice', lv: 1 }); s.claim = T0; });
  B.save.sync();                                          // B 도 거점이 있는 상태에서 시작(storage 이벤트가 왔던 때)
  const a = A.econ.collect(T0 + 2 * H);
  assert.equal(a.prp, 16);
  const resA = JSON.stringify(A.save.get().res);
  const b = B.econ.collect(T0 + 2 * H);                  // 이벤트 없이 — 저장을 먼저 받아 이미 받은 몫을 본다
  assert.deepEqual(b, { prp: 0, aly: 0, dat: 0 });
  assert.equal(JSON.stringify(B.save.get().res), resA);
});

test('two tabs: daily supply pods are claimed once', () => {
  const { A, B } = twoTabs();
  const a = A.econ.claimPods(T0);
  assert.ok(a.prp > 0);
  const b = B.econ.claimPods(T0);
  assert.deepEqual(b, { prp: 0, aly: 0, dat: 0 });
  assert.equal(B.save.get().res.prp, a.prp);
});

test('two tabs: found / upgrade / buyTech / openSector never pay twice or at a stale price', () => {
  const { A, B } = twoTabs();
  seed2(A, (s) => { s.res.prp = 400; s.res.aly = 100; s.res.dat = 30; s.mis.m01 = { s: 7, b: 0, t: 1, f: 0 }; s.mis.m02 = { s: 7, b: 0, t: 1, f: 0 }; s.mis.m03 = { s: 7, b: 0, t: 1, f: 0 }; s.mis.m04 = { s: 7, b: 0, t: 1, f: 0 }; s.mis.m05 = { s: 7, b: 0, t: 1, f: 0 }; s.mis.m06 = { s: 7, b: 0, t: 1, f: 0 }; s.sec.open = 1; });
  B.save.sync();
  // 첫 거점은 무료, 둘째는 30 — A 가 둘째를 세우면 B 의 같은 일은 '있음', 다른 거점은 값이 올라 있다
  assert.equal(A.econ.found('m02', 'ice').ok, true);
  assert.equal(A.econ.found('m04', 'foundry').ok, true);                      // 30 합금
  const al = A.save.get().res.aly;
  assert.equal(B.econ.found('m04', 'foundry').ok, false);
  const r6 = B.econ.found('m06', 'obs');                                      // 이제 값 = 38 (2개 보유)
  assert.equal(r6.ok, true); assert.equal(r6.cost, Math.round(30 * Math.pow(1.25, 2)));
  assert.equal(B.save.get().res.aly, al - r6.cost);
  assert.equal(B.save.get().col.length, 3);
  // upgrade: 합금이 한 번 몫뿐 — A 가 쓰면 B 는 거절
  seed2(A, (s) => { s.res.aly = 40; });
  assert.equal(A.econ.upgrade('m02').ok, true);
  assert.equal(A.save.get().res.aly, 0);
  const u = B.econ.upgrade('m02');
  assert.equal(u.ok, false);
  assert.equal(B.save.get().col.find((c) => c.id === 'm02').lv, 2);
  // buyTech: 한 번만
  seed2(A, (s) => { s.res.dat = 10; });
  assert.equal(A.econ.buyTech('hull').ok, true);
  assert.equal(B.econ.buyTech('hull').why, 'own');
  assert.equal(B.save.get().res.dat, 0);
  assert.equal(B.econ.buyTech('damp').ok, false);                              // 자료 25 필요 — 0
  // 섹터 도약: 값을 한 번만 낸다
  seed2(A, (s) => { s.res.prp = 100; });
  assert.equal(A.econ.openSector(2).ok, true);
  assert.equal(A.save.get().res.prp, 60);
  assert.equal(B.econ.openSector(2).ok, false);
  assert.equal(B.save.get().res.prp, 60);
});

test('two tabs: the same result delivered to both tabs is credited once', () => {
  const { A, B } = twoTabs();
  const r = mkRes(A, 'm01');
  const a = A.econ.applyResult(r);
  assert.equal(a.ok, true);
  const res = JSON.stringify(A.save.get().res);
  const b = B.econ.applyResult(r);
  assert.equal(b.dup, true); assert.equal(b.ok, false);
  assert.equal(JSON.stringify(B.save.get().res), res);
  assert.equal(B.save.get().stats.flights, 1);
});

test('two tabs: syncing before a check does not loop or re-enter a listener', () => {
  const { A, B } = twoTabs();
  seed2(A, (s) => { s.res.dat = 10; });
  let n = 0;
  B.on('save', () => { n++; B.econ.buyTech('hull'); });                 // 듣는 쪽이 같은 일을 다시 부른다
  const r = B.econ.buyTech('hull');                                      // 먼저 받는 순간 듣는 쪽이 같은 구입을 끝낸다 — 바깥 호출은 '있음'
  assert.equal(r.why, 'own');                                            // 바깥 호출은 정확히 '이미 있음'
  assert.equal(n, 2, 'one event from the sync, one from the purchase it triggers - no more');
  assert.equal(B.save.get().res.dat, 0); assert.equal(B.save.get().tech.hull, 1);
});

test('isDevHost: only local development hosts and file:', () => {
  const Z = loadCore(); const f = Z.util.isDevHost;
  for (const h of ['localhost', 'LOCALHOST', '127.0.0.1', '[::1]', 'a.localhost', 'my.app.test', 'x.TEST']) assert.equal(f(h, 'http:'), true, h);
  assert.equal(f('', 'file:'), true); assert.equal(f('anything.com', 'file:'), true);
  for (const h of ['luckyplz.com', 'www.luckyplz.com', 'localhost.evil.com', 'test', 'notlocalhost', '127.0.0.2', '10.0.0.5', 'luckyplz.test.com', '', undefined, null]) assert.equal(f(h, 'https:'), false, String(h));
});

test('a signed result for a mission that is not available in this save is invalid and changes nothing', () => {
  const { Z, st } = fresh();
  const before = JSON.stringify(Z.save.get());
  const r = mkRes(Z, 'm04');                               // m03 을 깨지 않았다 — 잠긴 노드
  st.set('szf_result', JSON.stringify(r));
  const out = Z.econ.applyResult(r);
  assert.equal(out.invalid, true); assert.equal(out.ok, false);
  assert.equal(JSON.stringify(Z.save.get()).replace(/"(rev|upd|lastSeen)":\d+/g, ''), before.replace(/"(rev|upd|lastSeen)":\d+/g, ''));
  assert.equal(st.get('szf_result'), null, 'the pending copy is dropped');
  const r2 = mkRes(Z, 'm07');                              // 잠긴 섹터
  Z.save.commit((s) => { ['m01', 'm02', 'm03', 'm04', 'm05', 'm06'].forEach((id) => { s.mis[id] = { s: 7, b: 0, t: 1, f: 0 }; }); });
  assert.equal(Z.econ.applyResult(r2).invalid, true);
  assert.equal(Z.save.get().mis.m07, undefined);
  Z.save.commit((s) => { s.sec.open = 2; });
  assert.equal(Z.econ.applyResult(mkRes(Z, 'm07')).ok, true);          // 열리면 받는다
  // 대기 중이던 결과를 새로고침 뒤 줍는 길도 같다
  st.set('szf_result', JSON.stringify(mkRes(Z, 'm10')));
  assert.equal(Z.econ.claimPending(), null);
  assert.equal(Z.save.get().mis.m10, undefined);
});

test('every launch path the hub has is a mission that is available: daily, challenge accept, replay, sector gate', () => {
  const { Z } = fresh();
  Z.save.commit((s) => { ['m01', 'm02', 'm03'].forEach((id) => { s.mis[id] = { s: 1, b: 0, t: 1, f: 0 }; }); });
  // 하루 임무는 날 수 있는 목적지에서만 뽑힌다
  for (let d = 0; d < 20; d++) { const di = Z.econ.daily(DAY(d)); assert.ok(!di.id || Z.econ.available(di.id), di.id); }
  // 다시 하기: 별을 딴 곳은 항상 날 수 있다
  ['m01', 'm02', 'm03'].forEach((id) => assert.equal(Z.econ.available(id), true));
  // 섹터 문: 새 섹터의 첫 미션은 도약 직후 바로 날 수 있다
  Z.save.commit((s) => { ['m04', 'm05', 'm06'].forEach((id) => { s.mis[id] = { s: 7, b: 0, t: 1, f: 0 }; }); s.res.prp = 99; });
  assert.equal(Z.econ.available('m07'), false);
  assert.equal(Z.econ.openSector(2).ok, true);
  assert.equal(Z.econ.available('m07'), true);
});

test('start over clears the leftovers of the old game: pending result, run ledger, classic queue', () => {
  const { Z, st } = fresh();
  const c = Z.econ.contract('m01', { cv: 2 });
  assert.ok(st.get('szf_run'));
  const r = mkRes(Z, 'm01', { run: c.run });
  st.set('szf_result', JSON.stringify(r));
  st.set('szf_classic_q', JSON.stringify([{ run: 'c1', ms: 200000, links: 5 }]));
  Z.save.reset();
  assert.equal(st.get('szf_result'), null); assert.equal(st.get('szf_run'), null); assert.equal(st.get('szf_classic_q'), null);
  assert.equal(Z.econ.metaOf(c.run), null);
  assert.equal(Z.econ.claimPending(), null);
  assert.equal(Z.econ.drainClassic(clock), 0);
  assert.equal(Z.save.get().res.dat, 0); assert.equal(Z.save.get().stats.flights, 0);
});

test('a save-code import cannot make an old-save result count for a mission the imported save has not opened', () => {
  const { Z, st } = fresh();
  // 현재 저장에서 날아 둔 m01 결과가 대기 중, 가져올 저장은 같은 m01 이 진행된 쪽이 아니다 — 결과는 날 수 있는 미션이라 한 번만 들어온다
  const pend = mkRes(Z, 'm01');
  st.set('szf_result', JSON.stringify(pend));
  const code = (() => { const o = { v: 1, res: { prp: 5, aly: 0, dat: 0 }, sec: { open: 1 } }; const body = Buffer.from(JSON.stringify(o)).toString('base64url'); let h = 0x811c9dc5; for (const b of Buffer.from(body)) { h ^= b; h = Math.imul(h, 0x01000193) >>> 0; } return 'SZF1.' + body + '.' + h.toString(36); })();
  assert.equal(Z.save.importCode(code).ok, true);
  const first = Z.econ.claimPending();
  assert.equal(first && first.id, 'm01');
  assert.equal(Z.save.get().stats.flights, 1);
  st.set('szf_result', JSON.stringify(pend));                       // 같은 run 다시 → 한 번만
  assert.equal(Z.econ.claimPending(), null); assert.equal(Z.save.get().stats.flights, 1);
  // 잠긴 미션의 대기 결과는 가져온 뒤에도 들어오지 않는다
  st.set('szf_result', JSON.stringify(mkRes(Z, 'm09')));
  assert.equal(Z.econ.claimPending(), null); assert.equal(Z.save.get().mis.m09, undefined);
});

test('boot: ?dev=siege runs only on a local development host; on any other host it is as if the parameter were absent', () => {
  const BOOT = path.join(here, 'src/90-boot.js');
  const src = readFileSync(BOOT, 'utf8');
  const run = (hostname, protocol, search) => {
    const calls = { siegeBoot: 0, flowStart: 0, shows: [], chrome: 0 };
    const util = loadCore().util;                                         // 진짜 판정 함수
    const keep = { document: globalThis.document, location: globalThis.location, setInterval: globalThis.setInterval, SZF: globalThis.SZF };
    globalThis.document = { readyState: 'complete', hidden: false, addEventListener() {}, removeEventListener() {} };
    globalThis.location = { search, hostname, protocol };
    globalThis.setInterval = () => 0;
    globalThis.SZF = {
      util, t: (k) => k, on() {}, emit() {}, now: () => Date.now(),
      save: { state: {}, sync() {} },
      ui: { mount: () => ({ hosts: { stage: {} }, tabs: { refresh() {}, show: (a, b) => calls.shows.push(a + (b ? '!' : '')) }, chrome: () => { calls.chrome++; }, bootDone() {}, toast() {} }) },
      siege: { tick() {}, dev: { boot: () => { calls.siegeBoot++; } } },
      flow: { start: () => { calls.flowStart++; } },
      econ: {}
    };
    try { vm.runInThisContext(src, { filename: BOOT }); } finally { Object.assign(globalThis, keep); if (keep.SZF === undefined) delete globalThis.SZF; }
    return calls;
  };
  const prod = run('luckyplz.com', 'https:', '?dev=siege');
  assert.equal(prod.siegeBoot, 0); assert.equal(prod.flowStart, 1); assert.deepEqual(prod.shows, []);      // 인자가 없는 것과 같다: 평소 시작 흐름
  const prod2 = run('www.luckyplz.com', 'https:', '?dev=siege&x=1');
  assert.equal(prod2.siegeBoot, 0); assert.equal(prod2.flowStart, 1);
  for (const [h, pr] of [['localhost', 'http:'], ['127.0.0.1', 'http:'], ['[::1]', 'http:'], ['a.localhost', 'http:'], ['x.test', 'http:'], ['', 'file:']]) {
    const c = run(h, pr, '?dev=siege');
    assert.equal(c.siegeBoot, 1, h || pr); assert.equal(c.flowStart, 0);
  }
  // 탭 건너뛰기는 어디서나 그대로
  const tab = run('luckyplz.com', 'https:', '?dev=war');
  assert.deepEqual(tab.shows, ['map!', 'war']); assert.equal(tab.siegeBoot, 0);
});

test('two tabs: importing a code syncs first, so a stale tab cannot erase the other tab\'s progress', () => {
  const { A, B } = twoTabs();
  const empty = A.save.exportCode();                                      // 처음 상태의 코드(약한 쪽)
  globalThis.SZF = A;
  assert.equal(A.econ.applyResult(mkRes(A, 'm01')).ok, true);
  A.save.commit((s) => { s.res.aly += 500; });
  const keep = JSON.parse(JSON.stringify(A.save.get()));
  const r = B.save.importCode(empty);                                     // B 의 캐시는 묵었다
  assert.equal(r.ok, true); assert.equal(r.took, 'current');
  assert.equal(B.econ.stars('m01'), 3);
  assert.equal(B.save.get().res.aly, keep.res.aly);
  assert.equal(B.save.get().mis.m01.s, 7);
});

test('two tabs: a reset in one tab is adopted by the other, whose old progress must not come back', () => {
  const { A, B, st } = twoTabs();
  seed2(A, (s) => { s.res.dat = 50; });
  seed2(A, (s) => { s.res.dat += 1; });
  B.save.sync();
  assert.equal(B.save.get().res.dat, 51);
  A.save.reset();                                                         // A 에서 처음부터
  assert.equal(B.save.sync(), true);                                      // B 가 받아들인다
  assert.equal(B.save.get().res.dat, 0);
  B.save.commit((s) => { s.set.mute = 1; });                              // B 의 다음 저장이 옛 진행을 되살리지 않는다
  assert.equal(JSON.parse(st.get('szf_save')).res.dat, 0);
});

test('signature: base-36, decimal and zero-stripped spellings of the real hash are refused', () => {
  const { Z } = fresh();
  const r = mkRes(Z, 'm01');
  assert.equal(Z.econ.verifySig(r), true);
  const n = parseInt(r.sig, 16);
  for (const alt of [n.toString(36), String(n), r.sig.replace(/^0+/, ''), r.sig.toUpperCase(), '0x' + r.sig]) {
    if (alt === r.sig) continue;
    assert.equal(Z.econ.verifySig(Object.assign({}, r, { sig: alt })), false, alt);
  }
});

test('applying a result also clears the run ledger (szf_run) of that run only', () => {
  const { Z, st } = fresh();
  const c = Z.econ.contract('m01', { cv: 2 });
  assert.ok(st.get('szf_run'));
  const other = mkRes(Z, 'm01', { run: 'someotherrun' });
  Z.econ.applyResult(other);
  assert.ok(st.get('szf_run'), 'a different run must not clear the ledger');
  Z.econ.applyResult(mkRes(Z, 'm01', { run: c.run }));
  assert.equal(st.get('szf_run'), null);
});
