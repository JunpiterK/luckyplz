// 흔적·오는 빛·세계 전선 띠·도전장 순수 부분 시험 — node --test scripts/frontier/traces.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (p) => readFileSync(path.join(here, p), 'utf8');
const C = (() => { const m = { exports: {} }; vm.runInThisContext('(function(module){' + read('src/72-traces.js') + '\n})', { filename: '72-traces.js' })(m); return m.exports; })();
const { CH, transit, relay, worldModel } = C;

/* ───── 도전장 ───── */
const P = { id: 'm07', seed: 123456, mask: 5, hearts: 2, relMs: 83450, pilot: 3, bloc: 'league' };
test('도전장: 부호화 → 복호화 왕복 · 길이 · 글자', () => {
  const code = CH.encode(P);
  assert.match(code, /^[0-9a-z.]+$/);
  assert.ok(code.length <= 60);
  const d = CH.decode(code);
  assert.deepEqual({ ...d, raw: undefined }, { id: 'm07', seed: 123456, mask: 5, hearts: 2, relMs: 83450, pilot: 3, bloc: 'league', raw: undefined });
  assert.equal(CH.decode(CH.encode({ ...P, bloc: '' })).bloc, '');
  assert.equal(CH.encode({ ...P, id: 'k01' }), null);              // 공성 id 는 부호가 될 수 없다
  assert.equal(CH.encode({ ...P, seed: 0 }), null);
  assert.equal(CH.encode({ ...P, seed: 0x7fffffff }), null);
  assert.equal(CH.encode({ ...P, mask: 9 }), null);
});
test('도전장: 한 글자라도 바뀌면 거부 · 모양이 틀리면 거부', () => {
  const code = CH.encode(P);
  const a = code.split('.');
  for (let i = 1; i < 8; i++) { const b = a.slice(); b[i] = b[i] === '1' ? '2' : '1'; assert.equal(CH.decode(b.join('.')), null, 'field ' + i); }
  assert.equal(CH.decode(code.slice(0, -1) + (code.endsWith('0') ? '1' : '0')), null);
  for (const bad of ['', 'x', null, undefined, 5, '1.2.3', code + '.1', code.toUpperCase(), '../../etc', 'javascript:alert(1)', 'a'.repeat(500)]) assert.equal(CH.decode(bad), null);
  assert.equal(CH.decode(code, { valid: (id) => id !== 'm07' }), null);       // 데이터 표에 없는 목적지
  assert.equal(CH.decode(CH.encode({ ...P, id: 'm48' })), null);
});
test('도전장: 주소에서 꺼내기 · 길이 상한', () => {
  const code = CH.encode(P);
  assert.equal(CH.parse('?ch=' + code), code);
  assert.equal(CH.parse('?a=1&ch=' + code + '&b=2'), code);
  assert.equal(CH.parse('?ch=' + code + '#x'), code);
  assert.equal(CH.parse('?ch=' + 'a'.repeat(450)), null);
  assert.equal(CH.parse('?ch=<script>'), null);
  assert.equal(CH.parse(''), null);
  assert.ok(CH.url(code, 'https://luckyplz.com/').endsWith('/games/frontier/?ch=' + code));
});
test('도전장: 비교(별 → 하트 → 시간) · 저장은 최대 5개', () => {
  const m = (mask, hearts, relMs) => ({ mask, hearts, relMs });
  assert.equal(CH.compare(m(7, 0, 9e4), m(3, 3, 1e4)), 1);
  assert.equal(CH.compare(m(3, 1, 9e4), m(3, 2, 1e4)), -1);
  assert.equal(CH.compare(m(3, 2, 50000), m(3, 2, 60000)), 1);
  assert.equal(CH.compare(m(3, 2, 60000), m(3, 2, 50000)), -1);
  assert.equal(CH.compare(m(3, 2, 60000), m(3, 2, 60050)), 0);
  let l = []; for (let i = 0; i < 8; i++) l = CH.keep(l, 'c' + i, 5);
  assert.deepEqual(l, ['c7', 'c6', 'c5', 'c4', 'c3']);
  assert.deepEqual(CH.keep(['a', 'b'], 'b', 5), ['b', 'a']);
});

/* ───── 오는 빛 ───── */
test('오는 빛: 위치 = (지금−보냄)/(도착−보냄), 0~1 로 자른다', () => {
  assert.equal(transit.u(1000, 3000, 2000), 0.5);
  assert.equal(transit.u(1000, 3000, 500), 0);
  assert.equal(transit.u(1000, 3000, 9000), 1);
  assert.equal(transit.u(3000, 3000, 2999), 0);
  assert.equal(transit.u(3000, 3000, 3000), 1);
  const x = transit.parse({ sent_at: '2026-12-11T00:00:00Z', deliver_at: '2026-12-11T01:00:00Z', sec: 4 });
  assert.equal(x.deliver - x.sent, 3600000); assert.equal(x.sec, 4);
  assert.equal(transit.parse({ sent_at: 'x', deliver_at: 'y' }), null);
  assert.equal(transit.parse({ sent_at: '2026-12-11T00:00:00Z', deliver_at: '2026-12-11T01:00:00Z', sec: 99 }).sec, 8);
});
test('오는 빛: 출발점은 같은 우편이면 늘 같고 내 표식은 비킨다', () => {
  const ids = ['m01', 'm02', 'm03'];
  const a = transit.startId(ids, 'k1', null);
  assert.equal(transit.startId(ids, 'k1', null), a);
  assert.notEqual(transit.startId(ids, 'k1', a), a);
  assert.equal(transit.startId(['m01'], 'k', 'm01'), null);
  assert.equal(transit.startId([], 'k', null), null);
});

/* ───── 길 밝히기 ───── */
test('길 밝히기: 중계기가 그 목적지에 있는 사람 · 하루 한 번씩', () => {
  const links = [{ uid: 'B', relays: ['m02'] }, { uid: 'A', relays: ['m01', 'm02'] }, { uid: 'C', relays: [] }];
  assert.equal(relay.pick(links, 'm02', null, 10).uid, 'A');
  assert.equal(relay.pick(links, 'm05', null, 10), null);
  let used = relay.mark(null, 'A', 10);
  assert.equal(relay.pick(links, 'm02', used, 10).uid, 'B');           // A 는 오늘 썼다
  used = relay.mark(used, 'B', 10);
  assert.equal(relay.pick(links, 'm02', used, 10), null);
  assert.equal(relay.pick(links, 'm02', used, 11).uid, 'A');           // 다음 날 새로
  assert.deepEqual(relay.mark(used, 'a', 10).uids, ['a', 'b']);       // 소문자로 맞춘다
  assert.equal(relay.pick(null, 'm01', null, 1), null);
});

/* ───── 세계 전선 띠 ───── */
const bl = (c, l, a, ch) => ({ commons: { score: c, people: c ? 2 : 0 }, league: { score: l, people: l ? 1 : 0 }, assembly: { score: a, people: 0 }, choir: { score: ch, people: 0 } });
const W = {
  day: 20800, season: 714, days_left: 3, my: { bloc: 'choir', pts_today: 12 },
  secs: [
    { sec: 1, fresh: true, day: 20800, blocs: bl(10, 5, 0, 0), owner: 'commons' },
    { sec: 2, fresh: true, day: 20800, blocs: bl(4, 4, 0, 0), owner: null },
    { sec: 3, fresh: false, day: 20799, blocs: bl(0, 0, 0, 7), owner: 'choir' },
    { sec: 4, fresh: true, day: 20800, blocs: bl(0, 0, 0, 0), owner: null }
  ],
  prev: { season: 713, winner: 'league', can_claim: true }
};
test('세계 전선: 우세·동점·어제·빈 칸·내 정보·시즌 보상', () => {
  const M = worldModel(W, { mySec: 2, lag: (a, b) => Math.abs(a - b) * 100 });
  assert.equal(M.cells.length, 4);
  assert.equal(M.cells[0].lead, 'commons'); assert.equal(M.cells[0].fresh, true);
  assert.equal(M.cells[1].lead, null); assert.equal(M.cells[1].tie, true); assert.equal(M.cells[1].empty, false);
  assert.equal(M.cells[2].lead, 'choir'); assert.equal(M.cells[2].fresh, false);
  assert.equal(M.cells[3].lead, null); assert.equal(M.cells[3].empty, true); assert.equal(M.cells[3].tie, false);
  assert.deepEqual(M.cells[0].order, ['commons', 'league', 'assembly', 'choir']);
  assert.equal(M.cells[0].lagSec, 100);
  assert.equal(M.anyFar, true);
  assert.equal(M.daysLeft, 3); assert.equal(M.myBloc, 'choir'); assert.equal(M.myPts, 12);
  assert.deepEqual(M.prev, { season: 713, winner: 'league', canClaim: true });
});
test('세계 전선: 서버 owner 가 없을 때만 점수로 가린다 · 잘못된 값은 안전하게', () => {
  const M = worldModel({ secs: [{ sec: 1, fresh: true, blocs: bl(3, 9, 0, 0) }, { sec: 2, fresh: true, blocs: bl(5, 5, 0, 0) }, { sec: 3, fresh: true, blocs: { commons: { score: -4, people: 'x' } }, owner: 'villain' }] }, { mySec: 1 });
  assert.equal(M.cells[0].lead, 'league'); assert.equal(M.cells[1].lead, null); assert.equal(M.cells[1].tie, true);
  assert.equal(M.cells[2].lead, null); assert.equal(M.cells[2].scores.commons.score, 0);
  const E = worldModel(null, {});
  assert.deepEqual(E.cells, []); assert.equal(E.myBloc, null); assert.equal(E.prev, null);
});

/* ───── 도전장 비행은 장부를 바꾸지 못한다 ───── */
function loadEcon() {
  const src = read('core.test.mjs');
  const fx = src.slice(src.indexOf('function fixture()'), src.indexOf('const T0 ='));
  delete globalThis.SZF;
  vm.runInThisContext(read('src/10-core.js'), { filename: '10-core.js' });
  const Z = globalThis.SZF;
  const fixture = vm.runInThisContext('(' + fx.replace(/^function fixture\(\)/, 'function()') + ')');
  const m = new Map();
  Z._setStore({ get: (k) => (m.has(k) ? m.get(k) : null), set: (k, v) => { m.set(k, String(v)); }, remove: (k) => { m.delete(k); } });
  Z._setNow(() => new Date(2026, 11, 10, 9, 0, 0).getTime());
  Z.data = fixture();
  Z.save.reset();
  return Z;
}
let rn = 0;
const mkRes = (Z, c, over = {}) => Z.econ.sign(Object.assign({ t: 'szf:result', v: 1, run: 'r' + (++rn), id: c.id, seed: c.seed, won: true, reason: 'win', relMs: 60000, goalMs: 30000, prog: 1, hearts: 3, zone: 0, stats: { links: 2, graze: 5, comboMax: 3, fever: 0, hits: 0, tankers: 0, fuelEnd: 0.5, boss: 0 } }, over));
test('도전장 비행: 고정 씨앗 · 하루 임무 아님 · 공성 id 아님 · 첫 클리어로 못 올린다', () => {
  const Z = loadEcon();
  const base = Z.econ.contract('m01', {});
  const ch = Z.econ.contract('m01', { daily: true, seed: 777 });
  assert.equal(ch.seed, 777);
  assert.notEqual(ch.daily, 1);
  assert.match(ch.id, /^m\d\d$/);
  assert.ok(!/^k/.test(ch.id));
  assert.equal(Z.econ.contract('m01', { seed: 0 }).seed, base.seed);            // 범위 밖은 무시
  assert.equal(Z.econ.contract('m01', { seed: 0x7fffffff }).seed, base.seed);
  // 첫 클리어가 아직 아닌 목적지는 도전장으로 받을 수 없다(accept) — 별이 0 이면 거부
  assert.equal(CH.accept({ id: 'm01' }, Z).ok, false);
  assert.equal(Z.econ.stars('m01'), 0);
  // 도전장 계약의 결과를 장부에 넣어도 하루 임무는 열리지 않는다(daily 표시가 없다)
  const r = Z.econ.applyResult(mkRes(Z, ch));
  assert.equal(r.ok, true); assert.ok(!r.daily);
  // 한 번 깬 곳에서는 받을 수 있다
  assert.equal(CH.accept({ id: 'm01' }, Z).ok, true);
  // 공성 id 는 부호가 되지 않고, 계약에도 k 로 시작하는 id 는 도전장 경로가 만들지 못한다
  assert.equal(CH.encode({ id: 'k01', seed: 5, mask: 1, hearts: 1, relMs: 1, pilot: 0, bloc: '' }), null);
});

test('감사: 정거장을 열어도 자동으로 받지 않는다(칩을 눌러야 받는다) · 도전장 결과 카드 이름표 문구는 여섯 말 다 있다', () => {
  const src = read('src/72-traces.js');
  const m = src.match(/traces\.onStation = function[\s\S]*?\n  \};/);
  assert.ok(m, 'onStation 이 있다');
  assert.ok(!/thanks\(/.test(m[0]), 'onStation 은 감사를 부르지 않는다');
  for (const k of ['tr.ch.you', 'tr.ch.chlr', 'tr.ch.win', 'tr.ch.lose']) {
    const row = src.match(new RegExp("'" + k.replace(/\./g, '\\.') + "': N\\(([^\\n]*)\\)"));
    assert.ok(row, k); assert.equal((row[1].match(/'[^']+'/g) || []).length, 6, k + ' 여섯 말');
  }
});
