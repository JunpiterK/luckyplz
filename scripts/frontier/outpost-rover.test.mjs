// outpost-rover.test.mjs - 탐사차 길 긋기(38-oprover-logic.js) 시험.
// 실행: node --test scripts/frontier/outpost-rover.test.mjs     (원천: docs/spacez_frontier/OUTPOST_PLAY.md 8.C 12절 + 6.1절)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = (n) => path.join(here, 'src', n);
const DAY = 86400000;
const J = (x) => JSON.stringify(x);
const T0 = Date.UTC(2026, 11, 12, 12, 0, 0);          // UTC 정오
const DN0 = Math.floor(T0 / DAY);
const BASE = 66;

/* ───────── 읽어 오기 ───────── */
const run = (name) => vm.runInThisContext(readFileSync(SRC(name), 'utf8'), { filename: SRC(name) });
function loadRules() {                                  // DOM·SZF 없이 규칙만 (시험 12)
  delete globalThis.SZF; delete globalThis.SZFO; delete globalThis.SZF_SCN;
  run('22-outpostdata.js'); run('36-outpostrules.js'); run('38-oprover-logic.js');
  return globalThis.SZFO;
}
function loadHub() {
  delete globalThis.SZF; delete globalThis.SZFO; delete globalThis.SZF_SCN;
  run('10-core.js'); run('20-data.js'); run('22-outpostdata.js'); run('36-outpostrules.js'); run('37-outpostops.js'); run('38-oprover-logic.js');
  return globalThis.SZF;
}
function mkStore() {
  const m = new Map();
  return { m, get: (k) => (m.has(k) ? m.get(k) : null), set: (k, v) => { m.set(k, String(v)); }, remove: (k) => { m.delete(k); } };
}
let clock = T0;
function boot() {
  const Z = loadHub();
  Z._setStore(mkStore());
  Z._setNow(() => clock);
  clock = T0; Z.save.reset();
  Z.save.commit((s) => { s.col = [{ id: 'm01', b: 'ice', lv: 2 }]; s.claim = clock; });
  assert.equal(Z.outpostOps.ensure('m01').ok, true);
  return Z;
}
function withBs(Z, patch) { Z.save.commit((s) => { s.bs = Object.assign({}, s.bs, patch); }); }

const Z0 = loadRules();
const R = Z0.rover;
const SITES = Z0.SITES;
const SITE_IDS = Object.keys(SITES);

/* ───────── 도우미 ───────── */
const seedFor = (i, sec) => R.seedOf(20000 + (i % 400), i % 3, sec) ^ (i * 2654435761 >>> 0);   // 날·슬롯·sec 가 두루 섞인 씨앗
const mk = (t, cells, B, sec = 1, kinds = ['rock', 'ice', 'chip']) => ({ v: 1, w: 7, h: 10, t, base: BASE, s: cells.map((c, i) => ({ c, kind: kinds[i] })), B, sec, first: false, bright: true });
const flat = () => new Array(70).fill(0);
const cell = (x, y) => y * 7 + x;
// 평평한 판에서 x 먼저 y 나중 직선 이동(칸 목록, from 제외)
function lineTo(from, to) {
  const out = []; let x = from % 7, y = Math.floor(from / 7); const tx = to % 7, ty = Math.floor(to / 7);
  while (x !== tx) { x += Math.sign(tx - x); out.push(cell(x, y)); }
  while (y !== ty) { y += Math.sign(ty - y); out.push(cell(x, y)); }
  return out;
}
// 독립 구현: (칸, 방문 표본 마스크) 상태 공간에서 비용 구간별(Dial) 최단 닫힌 걷기
function bruteOpt(t, cells) {
  const mask = (c) => { const i = cells.indexOf(c); return i < 0 ? 0 : 1 << i; };
  const key = (c, m) => c * 8 + m;
  const dd = new Array(70 * 8).fill(Infinity);
  const buckets = [[]];
  const start = key(BASE, mask(BASE)); dd[start] = 0; buckets[0].push(start);
  for (let c = 0; c < buckets.length; c++) {
    const bk = buckets[c]; if (!bk) continue;
    for (let q = 0; q < bk.length; q++) {
      const s = bk[q]; if (dd[s] !== c) continue;
      const cc = Math.floor(s / 8), m = s % 8, x = cc % 7, y = Math.floor(cc / 7);
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy]) => {
        const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx > 6 || ny > 9) return;
        const nc = ny * 7 + nx; if (t[nc] >= 2) return;
        const nm = m | mask(nc), w = c + (t[nc] === 1 ? 2 : 1), ns = key(nc, nm);
        if (w < dd[ns]) { dd[ns] = w; (buckets[w] = buckets[w] || []).push(ns); }
      });
    }
  }
  return dd[key(BASE, 7)];
}
// 판의 한 순환 순서로 길(패드에서 패드까지) 만들기
function tourRoute(board, perm) {
  const pts = [BASE].concat(board.s.map((s) => s.c)), seq = [0].concat(perm.map((i) => i + 1), [0]);
  const route = [BASE];
  for (let i = 0; i + 1 < seq.length; i++) {
    const r = R.dist(board, pts[seq[i]]); const seg = []; let c = pts[seq[i + 1]];
    while (c !== pts[seq[i]]) { seg.push(c); c = r.prev[c]; }
    seg.reverse().forEach((c2) => route.push(c2));
  }
  return route;
}
const PERMS = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
const SLOT0 = (o) => R.pack(Object.assign({ aly: 0, prp: 0, dat: 0, water: 0, food: 0, kit: 0, stars: 0, done: 0, tries: 0 }, o));

/* ───────── 1. 결정성 ───────── */
test('1 결정성: 같은 (day,k,sec,bright,first) = 같은 판, 다른 k·day·sec 는 다른 판, 사이트 id 와 무관', () => {
  for (let sec = 1; sec <= 5; sec++) for (const bright of [true, false]) for (const first of [false, true]) {
    const seed = R.seedOf(20800, 1, sec);
    const a = R.make(seed, { sec, bright, first }), b = R.make(seed, { sec, bright, first });
    assert.equal(J(a), J(b));
  }
  const base = J(R.make(R.seedOf(20800, 0, 3), { sec: 3, bright: true }));
  assert.notEqual(base, J(R.make(R.seedOf(20800, 1, 3), { sec: 3, bright: true })), 'k');
  assert.notEqual(base, J(R.make(R.seedOf(20801, 0, 3), { sec: 3, bright: true })), 'day');
  assert.notEqual(base, J(R.make(R.seedOf(20800, 0, 4), { sec: 4, bright: true })), 'sec');
  assert.equal(R.seedOf(20800, 1, 3), Z0.play.fnv('rv|20800|1|3'));
  assert.equal(R.seedPractice(20800, 4, 3), Z0.play.fnv('rvp|20800|4|3'));
  // 같은 sec·같은 밝기 반의 두 곳은 같은 날 같은 판 (보드는 id 를 모른다)
  const byKey = {};
  SITE_IDS.forEach((id) => { const s = SITES[id], key = s.sec + '|' + (s.phi >= 0.1); byKey[key] = byKey[key] || []; byKey[key].push(id); });
  assert.ok(Object.values(byKey).some((a) => a.length >= 2));
  Object.keys(byKey).forEach((key) => {
    const sec = +key.split('|')[0], bright = key.split('|')[1] === 'true';
    const boards = byKey[key].map(() => J(R.make(R.seedOf(20900, 2, sec), { sec, bright, first: false })));
    assert.equal(new Set(boards).size, 1);
  });
  // 판은 얼어 있다
  const fz = R.make(1, { sec: 1, bright: true });
  assert.ok(Object.isFrozen(fz) && Object.isFrozen(fz.t) && Object.isFrozen(fz.s));
  assert.equal(fz.base, BASE); assert.equal(fz.w, 7); assert.equal(fz.h, 10); assert.equal(fz.t.length, 70);
});

/* ───────── 2. 판 유효성 ───────── */
test('2 판 유효성: 17곳(sec·밝기) × 2000 씨앗 — 도달·간격·패드 주변·B·opt·폴백 < 0.5%', () => {
  const combos = new Set(SITE_IDS.map((id) => SITES[id].sec + '|' + (SITES[id].phi >= 0.1 ? 1 : 0)));
  assert.equal(SITE_IDS.length, 17);
  for (let sec = 1; sec <= 5; sec++) { combos.add(sec + '|1'); combos.add(sec + '|0'); }   // 17곳에 없는 짝도 같은 틀로 본다
  let total = 0, fbn = 0, firstTotal = 0, firstFb = 0;
  combos.forEach((key) => {
    const sec = +key.split('|')[0], bright = key.split('|')[1] === '1';
    for (let i = 0; i < 2000; i++) {
      const first = i % 10 === 0;                                                     // 10% 는 첫 판
      const b = R.make(seedFor(i, sec), { sec, bright, first });
      total++; if (first) firstTotal++;
      if (b.fb) { fbn++; if (first) firstFb++; }
      const d = R.dist(b, BASE).d;
      const cells = b.s.map((s) => s.c);
      assert.equal(new Set(cells).size, 3);
      assert.equal(new Set(b.s.map((s) => s.kind)).size, 3, '종류 3개가 서로 다르다');
      cells.forEach((c, x) => {
        assert.ok(b.t[c] < 2, '막힌 표본');
        assert.ok(d[c] < 1e9, '도달 불가');
        assert.notEqual(c, BASE);
        cells.forEach((c2, y) => { if (x < y) assert.ok(Math.abs(c % 7 - c2 % 7) + Math.abs(Math.floor(c / 7) - Math.floor(c2 / 7)) >= 3, '표본 간격'); });
      });
      [66, 59, 65, 67].forEach((c) => assert.equal(b.t[c], 0, '패드와 이웃 3칸은 평지'));
      assert.ok(b.t.every((v) => v >= 0 && v <= 3));
      assert.ok(b.B <= (first ? 26 : 31), 'B ' + b.B + ' first=' + first);
      assert.ok(b.opt <= 28);
      assert.equal(b.B, b.opt + (b.fb ? 3 : (first ? 6 : RV_SLACK(sec))));
      assert.equal(b.opt, R.solve(b).opt);
      if (b.fb) assert.equal(b.fb, 2);
    }
  });
  assert.ok(fbn / total < 0.005, '폴백 비율 ' + fbn + '/' + total);
  assert.ok(firstFb === 0 || firstFb / firstTotal < 0.005);
  // 폴백 판 자체도 유효
  const t = flat(); const fb = R.make(1, { sec: 1, bright: true });
  assert.ok(fb.opt > 0);
  assert.equal(J(R.TABLE[1]), J({ rough: 0.16, walls: 3, slack: 3, aly: 4, prp: 4 }));
  void t;
});
const RV_SLACK = (sec) => R.TABLE[sec].slack;

/* ───────── 3. solve 정확성 ───────── */
test('3 solve: 독립 상태공간 전수 탐색의 opt 와 같다(판 500개), walk 는 opt 비용의 닫힌 길', () => {
  for (let i = 0; i < 500; i++) {
    const sec = 1 + (i % 5), bright = i % 2 === 0;
    const b = R.make(seedFor(i, sec), { sec, bright, first: i % 7 === 0 });
    const s = R.solve(b);
    assert.equal(s.opt, bruteOpt(b.t, b.s.map((x) => x.c)), 'board ' + i);
    assert.equal(s.opt, b.opt);
    assert.equal(s.cyc.length, 3); assert.equal(Math.min(...s.cyc), s.opt);
    assert.equal(s.walk[0], BASE); assert.equal(s.walk[s.walk.length - 1], BASE);
    assert.equal(R.used(b, s.walk), s.opt);
    b.s.forEach((x) => assert.ok(s.walk.includes(x.c)));
    assert.deepEqual([...s.bestOrder].sort(), [0, 1, 2]); assert.deepEqual(s.bestOrder, b.order);
    assert.ok(s.greedy.cost >= s.opt);
    const j = R.judge(b, s.walk, {}); assert.equal(j.ok, true); assert.equal(j.stars, 3); assert.equal(j.cost, s.opt);
  }
  // 손으로 푼 판: 평지, 표본 (3,5)(1,3)(5,3) → 패드(3,9) 에서 위로 4, ...
  const b = mk(flat(), [cell(3, 5), cell(1, 3), cell(5, 3)], 99);
  assert.equal(R.solve(b).opt, bruteOpt(b.t, b.s.map((x) => x.c)));
  assert.equal(R.solve(b).opt, 4 + 4 + 4 + 8, '패드→(3,5)→(1,3)→(5,3)→패드 = 4+4+4+8');
});

/* ───────── 4. extend 표 ───────── */
test('4 extend: C3 표의 모든 행', () => {
  const t = flat(); t[cell(3, 7)] = 2; t[cell(2, 8)] = 3; t[cell(4, 8)] = 1;
  const b = mk(t, [cell(3, 5), cell(1, 3), cell(5, 3)], 12);
  const st = (route, c) => R.extend(b, route, c);
  // far
  [cell(3, 7), cell(0, 0), 66, -1, 70, 1.5, '59', null, undefined, NaN].forEach((c) => {
    const x = st([BASE], c); assert.ok(['far', 'blocked'].includes(x.status), String(c));
    if (x.status === 'far') assert.deepEqual(x.route, [BASE]);
  });
  assert.equal(st([BASE], cell(0, 0)).status, 'far');
  assert.equal(st([BASE], BASE).status, 'far', '꼬리 자신');
  assert.equal(st([], 59).status, 'far'); assert.equal(st('x', 59).status, 'far');
  // blocked: 꼬리 (3,8) 위의 (3,7) 구덩이, (2,8) 능선
  const r1 = [BASE, cell(3, 8)];
  assert.equal(st(r1, cell(3, 7)).status, 'blocked'); assert.deepEqual(st(r1, cell(3, 7)).route, r1);
  assert.equal(st(r1, cell(2, 8)).status, 'blocked');
  // add (평지) + 비용, add (거친 땅 비용 2)
  let x = st([BASE], cell(3, 8)); assert.equal(x.status, 'add'); assert.deepEqual(x.route, [BASE, cell(3, 8)]);
  x = st(r1, cell(4, 8)); assert.equal(x.status, 'add'); assert.equal(R.used(b, x.route), 1 + 2);
  // erase: 꼬리 바로 앞 칸으로 되돌아감(꼬리가 표본이 아님)
  x = st(r1, BASE); assert.equal(x.status, 'erase'); assert.deepEqual(x.route, [BASE]);
  // 패드는 못 지운다
  x = st([BASE], BASE); assert.equal(x.status, 'far');
  // turn: 막다른 표본에서 돌아나오기(그냥 추가·비용 지불)
  const route = [BASE]; for (const c of lineTo(BASE, cell(3, 5))) { if (c === cell(3, 7)) break; route.push(c); }
  // (3,7) 구덩이를 피해 (3,8) → (4,8)거친 → (4,7) → (4,6) → (4,5) → (3,5)
  const rr = [BASE, cell(3, 8), cell(4, 8), cell(4, 7), cell(4, 6), cell(4, 5), cell(3, 5)];
  let cur = [BASE];
  for (let i = 1; i < rr.length; i++) { x = st(cur, rr[i]); assert.equal(x.status, 'add', 'step ' + i); cur = x.route; }
  assert.equal(R.used(b, cur), 1 + 2 + 1 + 1 + 1 + 1);
  const used0 = R.used(b, cur);
  x = st(cur, cell(4, 5)); assert.equal(x.status, 'turn', '표본 꼬리에서 되돌아감은 erase 가 아니라 turn');
  assert.equal(x.route.length, cur.length + 1); assert.equal(R.used(b, x.route), used0 + 1);
  // over: 전지 초과
  const small = mk(flat(), [cell(3, 5), cell(1, 3), cell(5, 3)], 2);
  let c2 = [BASE];
  x = R.extend(small, c2, 59); assert.equal(x.status, 'add'); c2 = x.route;
  x = R.extend(small, c2, 52); assert.equal(x.status, 'add'); c2 = x.route;
  x = R.extend(small, c2, 45); assert.equal(x.status, 'over'); assert.deepEqual(x.route, c2);
  // turn 도 전지를 넘으면 over
  const tiny = mk(flat(), [59, cell(1, 3), cell(5, 3)], 1);
  x = R.extend(tiny, [BASE], 59); assert.equal(x.status, 'add');
  x = R.extend(tiny, x.route, BASE); assert.equal(x.status, 'over', 'turn 도 비용을 낸다');
  const roomy = mk(flat(), [59, cell(1, 3), cell(5, 3)], 2);
  x = R.extend(roomy, [BASE, 59], BASE); assert.equal(x.status, 'turn'); assert.equal(R.used(roomy, x.route), 2);
  // 자기 길을 가로지르거나 되돌아 지나는 것은 허용
  const big = mk(flat(), [cell(3, 5), cell(1, 3), cell(5, 3)], 40);
  let lp = [BASE];
  [59, 52, 53, 60, 59].forEach((c) => { x = R.extend(big, lp, c); assert.ok(x.status === 'add' || x.status === 'erase', String(c) + x.status); if (x.status === 'add') lp = x.route; });
  assert.ok(lp.filter((c) => c === 59).length >= 2, '같은 칸 재방문 허용');
  // 1 만 번 무작위 드래그 — 불법 길이 한 번도 안 나온다
  let seedv = 7; const rnd = () => { seedv = (Math.imul(seedv, 1664525) + 1013904223) >>> 0; return seedv / 4294967296; };
  let nTurn = 0, nErase = 0, nOver = 0, nBlocked = 0;
  for (let g = 0; g < 10; g++) {
    const bd = R.make(seedFor(g, 1 + (g % 5)), { sec: 1 + (g % 5), bright: g % 2 === 0 });
    let rt = [BASE];
    for (let i = 0; i < 1000; i++) {
      const tail = rt[rt.length - 1];
      const nb = [tail - 7, tail + 1, tail + 7, tail - 1, Math.floor(rnd() * 70)];
      const pick = rnd() < 0.2 ? nb[4] : nb[Math.floor(rnd() * 4)];
      const e = R.extend(bd, rt, pick);
      if (e.status === 'turn') nTurn++; if (e.status === 'erase') nErase++; if (e.status === 'over') nOver++; if (e.status === 'blocked') nBlocked++;
      rt = e.route;
      assert.equal(rt[0], BASE, '패드는 지워지지 않는다');
      for (let q = 1; q < rt.length; q++) { assert.ok(bd.t[rt[q]] < 2, '막힌 칸'); assert.equal(Math.abs(rt[q] % 7 - rt[q - 1] % 7) + Math.abs(Math.floor(rt[q] / 7) - Math.floor(rt[q - 1] / 7)), 1); }
      assert.ok(R.used(bd, rt) <= bd.B);
      assert.ok(rt.length <= 64);
    }
  }
  assert.ok(nTurn > 0 && nErase > 0 && nOver > 0 && nBlocked > 0, 'turn ' + nTurn + ' erase ' + nErase + ' over ' + nOver + ' blocked ' + nBlocked);
});

/* ───────── 5. judge ───────── */
test('5 judge: 별 문턱(opt+1 경계)·귀환 자동 이음·over·none·변조는 bad', () => {
  const b = mk(flat(), [cell(3, 5), cell(1, 3), cell(5, 3)], 0);
  b.opt = R.solve(b).opt; b.B = b.opt + 3;
  const best = R.solve(b).walk;
  // 정답 길 = ★3, 귀환 자동 이음: 마지막 표본까지만 그어도 같다
  let j = R.judge(b, best, {});
  assert.equal(j.ok, true); assert.equal(j.stars, 3); assert.equal(j.cost, b.opt); assert.deepEqual([...j.got].sort(), [0, 1, 2]);
  const lastS = best.lastIndexOf(b.s[0].c) > best.lastIndexOf(b.s[1].c) && best.lastIndexOf(b.s[0].c) > best.lastIndexOf(b.s[2].c) ? b.s[0].c : (best.lastIndexOf(b.s[1].c) > best.lastIndexOf(b.s[2].c) ? b.s[1].c : b.s[2].c);
  const cut = best.slice(0, best.lastIndexOf(lastS) + 1);
  j = R.judge(b, cut, {});
  assert.equal(j.ok, true); assert.equal(j.cost, b.opt); assert.equal(j.walk[j.walk.length - 1], BASE); assert.equal(j.stars, 3);
  assert.deepEqual(R.home(b, cut), best.slice(cut.length));
  assert.deepEqual(R.home(b, [BASE]), []);
  // +2 (꼬리에서 평지 한 칸 갔다 오기) = ★2, +4 = B 초과(over)
  const detour = (route, n) => { let r = route; for (let i = 0; i < n; i++) { r = r.concat([r[r.length - 1] - 7 < 0 ? r[r.length - 1] + 7 : r[r.length - 1] - 7, r[r.length - 1]]); } return r; };
  const d1 = detour(cut, 1); j = R.judge(b, d1, {}); assert.equal(j.ok, true); assert.equal(j.cost, b.opt + 2); assert.equal(j.stars, 2);
  const d2 = detour(cut, 2); j = R.judge(b, d2, {}); assert.equal(j.ok, false); assert.equal(j.why, 'over');
  // 표본 1~2개 = ★1
  const one = [BASE].concat(lineTo(BASE, b.s[0].c)); j = R.judge(b, one, {});
  assert.equal(j.ok, true); assert.equal(j.stars, 1); assert.deepEqual(j.got, [0]);
  // 자동: 별 0, 보상 절반
  j = R.judge(b, best, { auto: true }); assert.equal(j.ok, true); assert.equal(j.stars, 0); assert.equal(j.vec.dat, 0); assert.equal(j.vec.water, 0); assert.equal(j.vec.kit, 0); assert.equal(j.vec.aly, 2); assert.equal(j.vec.prp, 2);
  // none: 표본을 하나도 못 줍는다
  assert.equal(R.judge(b, [BASE], {}).why, 'none');
  assert.equal(R.judge(b, [BASE, 59, 52], {}).why, 'none');
  // 변조: 점프·막힌 칸·길이 65·정수 아님·시작이 패드 아님·배열 아님
  assert.equal(R.judge(b, [BASE, 45], {}).why, 'bad');
  assert.equal(R.judge(b, [BASE, 59.5], {}).why, 'bad');
  assert.equal(R.judge(b, [BASE, '59'], {}).why, 'bad');
  assert.equal(R.judge(b, [59, 52], {}).why, 'bad');
  assert.equal(R.judge(b, [], {}).why, 'bad'); assert.equal(R.judge(b, null, {}).why, 'bad'); assert.equal(R.judge(b, 'x', {}).why, 'bad');
  assert.equal(R.judge(b, [BASE, 59, 70], {}).why, 'bad'); assert.equal(R.judge(b, [BASE, -1], {}).why, 'bad');
  const walls = flat(); walls[59] = 2; const bw = mk(walls, [cell(3, 5), cell(1, 3), cell(5, 3)], 40);
  assert.equal(R.judge(bw, [BASE, 59], {}).why, 'bad', '막힌 칸');
  const long = [BASE]; for (let i = 0; i < 64; i++) long.push(i % 2 ? BASE : 59);   // 길이 65
  assert.equal(long.length, 65);
  assert.equal(R.judge(mk(flat(), [cell(3, 5), cell(1, 3), cell(5, 3)], 999), long, {}).why, 'bad');
  // 별 문턱 전수: 여러 판의 여섯 순환 + 꼬리 되돌기 길이 delta 별로 규칙과 일치
  const seen = {};
  for (let i = 0; i < 1500; i++) {
    const bd = R.make(seedFor(i, 1 + (i % 5)), { sec: 1 + (i % 5), bright: true });
    PERMS.forEach((p) => {
      const rt = tourRoute(bd, p), jj = R.judge(bd, rt, {}), delta = R.used(bd, rt) - bd.opt;
      if (delta <= bd.slack) { assert.equal(jj.ok, true); assert.equal(jj.stars, delta <= 1 ? 3 : 2, 'delta ' + delta); } else { assert.equal(jj.ok, false); assert.equal(jj.why, 'over'); }
      seen[Math.min(delta, 6)] = (seen[Math.min(delta, 6)] || 0) + 1;
    });
  }
  [0, 1, 2, 3].forEach((dlt) => assert.ok(seen[dlt] > 0, 'delta ' + dlt + ' 경계 사례가 없다 ' + J(seen)));
  assert.ok(seen[6] > 0, 'B 초과 사례');
});

/* ───────── 6. pay ───────── */
test('6 pay: 성분별 차액·이중 지불 없음·kit/dat 하루 1·tries≥2·키트 문 막힘', () => {
  const b = mk(flat(), [cell(3, 5), cell(1, 3), cell(5, 3)], 0, 3);
  b.opt = R.solve(b).opt; b.B = b.opt + 3;
  const best = R.solve(b).walk, T = R.TABLE[3];
  const res = R.judge(b, best, {});
  const ctx0 = { tries: 0, kitOk: true, datOther: false, kitOther: false };
  const zero = R.unpack(0);
  let p = R.pay(b, res, false, zero, ctx0);
  assert.deepEqual(p.vec, { aly: T.aly, prp: T.prp, dat: 1, water: 8, food: 3, kit: 1 });
  assert.deepEqual(p.diff, p.vec);
  // 같은 결과를 두 번 → 두 번째 지불 0
  const paid = R.unpack(R.pack(Object.assign({}, p.vec, { stars: 3, done: 1, tries: 1 })));
  p = R.pay(b, res, false, paid, Object.assign({}, ctx0, { tries: 1, kitOk: false }));
  assert.deepEqual(p.diff, { aly: 0, prp: 0, dat: 0, water: 0, food: 0, kit: 0 });
  assert.equal(p.vec.kit, 1, '이미 받은 키트는 문이 닫혀도 유지');
  assert.equal(p.vec.aly, T.aly, '받은 뒤 합금 대체가 겹쳐 붙지 않는다');
  // 자동 → 수동 차액
  const ares = R.judge(b, best, { auto: true });
  const ap = R.pay(b, ares, true, zero, ctx0);
  assert.deepEqual(ap.vec, { aly: Math.floor(T.aly / 2), prp: Math.floor(T.prp / 2), dat: 0, water: 0, food: 0, kit: 0 });
  const apaid = R.unpack(R.pack(Object.assign({}, ap.vec, { stars: 0, done: 1, tries: 0 })));
  p = R.pay(b, res, false, apaid, ctx0);
  assert.equal(p.diff.aly, T.aly - Math.floor(T.aly / 2)); assert.equal(p.diff.prp, T.prp - Math.floor(T.prp / 2));
  assert.equal(p.diff.dat, 1); assert.equal(p.diff.kit, 1);
  // dat·kit 하루 1(세 슬롯 합)
  p = R.pay(b, res, false, zero, Object.assign({}, ctx0, { datOther: true })); assert.equal(p.vec.dat, 0);
  p = R.pay(b, res, false, zero, Object.assign({}, ctx0, { kitOther: true })); assert.equal(p.vec.kit, 0); assert.equal(p.vec.aly, T.aly, '다른 슬롯이 키트를 받았으면 합금 대체도 없다');
  // tries ≥ 2 이후 ★3 은 kit 0 (합금 대체도 없다)
  p = R.pay(b, res, false, zero, Object.assign({}, ctx0, { tries: 2 })); assert.equal(p.vec.kit, 0); assert.equal(p.vec.aly, T.aly);
  p = R.pay(b, res, false, zero, Object.assign({}, ctx0, { tries: 1 })); assert.equal(p.vec.kit, 1);
  // 하루 키트 문이 막히면 kit 0 + 합금 12
  p = R.pay(b, res, false, zero, Object.assign({}, ctx0, { kitOk: false }));
  assert.equal(p.vec.kit, 0); assert.equal(p.vec.aly, T.aly + 12); assert.equal(R.TABLE.kitToAly, 12);
  // ★2 는 키트 없음·물식량은 있다
  const sl = R.solve(b).walk.concat([cell(3, 8), BASE]);
  const r2 = R.judge(b, sl, {}); assert.equal(r2.stars, 2);
  p = R.pay(b, r2, false, zero, ctx0); assert.equal(p.vec.kit, 0); assert.equal(p.vec.water, 8); assert.equal(p.vec.food, 3);
  // ★1 은 물식량 없음, 줍은 표본만
  const r1 = R.judge(b, [BASE].concat(lineTo(BASE, b.s[0].c)), {});
  p = R.pay(b, r1, false, zero, ctx0); assert.equal(p.vec.water, 0); assert.equal(p.vec.food, 0); assert.equal(p.vec.prp, 0);
  assert.equal(p.vec.aly, T.aly); assert.equal(p.vec.dat, 0);
  // 슬롯별 최대가 C6 표(RV 정수값)와 일치
  const ALY = [4, 4, 5, 5, 6], PRP = [4, 5, 5, 6, 7];
  for (let sec = 1; sec <= 5; sec++) {
    assert.equal(R.TABLE[sec].aly, ALY[sec - 1]); assert.equal(R.TABLE[sec].prp, PRP[sec - 1]);
    const bs2 = mk(flat(), [cell(3, 5), cell(1, 3), cell(5, 3)], 0, sec); bs2.opt = R.solve(bs2).opt; bs2.B = bs2.opt + 3;
    const rj = R.judge(bs2, R.solve(bs2).walk, {});
    const pp = R.pay(bs2, rj, false, zero, Object.assign({}, ctx0, { kitOk: false }));
    assert.equal(pp.vec.aly, ALY[sec - 1] + 12); assert.equal(pp.vec.prp, PRP[sec - 1]);
    assert.ok(pp.vec.aly <= 20 && pp.vec.prp <= 20 && pp.vec.water <= 12 && pp.vec.food <= 4, '24비트 필드 안');
    assert.equal(R.pay(bs2, R.judge(bs2, R.solve(bs2).walk, { auto: true }), true, zero, ctx0).vec.aly, Math.floor(ALY[sec - 1] / 2));
    assert.equal(R.pay(bs2, R.judge(bs2, R.solve(bs2).walk, { auto: true }), true, zero, ctx0).vec.prp, Math.floor(PRP[sec - 1] / 2));
  }
  assert.equal(R.TABLE.water, 8); assert.equal(R.TABLE.food, 3);
});

/* ───────── 7. effDay · 날 경계 ───────── */
test('7 effDay: 묶임·하루 이내 되돌림·정상·자정 경계', () => {
  const dn = DN0, ms = T0;
  assert.equal(R.effDay(0, ms), dn);
  assert.equal(R.effDay(dn - 5, ms), dn, '옛날 상태는 오늘로');
  assert.equal(R.effDay(dn, ms), dn);
  assert.equal(R.effDay(dn + 1, ms), dn + 1, '하루 이내 되돌림: 내일 판 유지');
  assert.equal(R.effDay(dn + 2, ms), dn + 1, '이틀 앞은 dn+1 로 묶임');
  assert.equal(R.effDay(dn + 900, ms), dn + 1);
  assert.equal(R.effDay(5, -1), -1); assert.equal(R.effDay(5, NaN), -1);
  const mid = (dn + 1) * DAY;
  assert.equal(R.dayOf(mid - 1), dn); assert.equal(R.dayOf(mid), dn + 1);
  assert.equal(R.effDay(dn, mid - 1), dn); assert.equal(R.effDay(dn, mid), dn + 1);
  assert.equal(R.dayOf(ms), Z0.play.dayOf(ms));
});

/* ───────── 8. pack/unpack ───────── */
test('8 pack/unpack: 24비트 왕복·done 비트·범위 밖은 슬롯 0, sanitize 후 rv_* 보존', () => {
  let a = 99991;
  const r = () => { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; return a / 4294967296; };
  for (let i = 0; i < 3000; i++) {
    const f = { aly: Math.floor(r() * 21), prp: Math.floor(r() * 21), dat: Math.floor(r() * 2), water: Math.floor(r() * 13), food: Math.floor(r() * 5), kit: Math.floor(r() * 2), stars: Math.floor(r() * 4), done: Math.floor(r() * 2), tries: Math.floor(r() * 4) };
    const n = R.pack(f);
    assert.ok(n >= 0 && n <= 16777215);
    assert.deepEqual(R.unpack(n), f);
  }
  assert.equal(R.unpack(R.pack({ done: 1 })).done, 1); assert.equal(R.pack({ done: 1 }), 1 << 21);
  assert.equal(R.pack({ tries: 3, stars: 3 }), (3 << 22) + (3 << 19));
  assert.deepEqual(R.unpack(0), { aly: 0, prp: 0, dat: 0, water: 0, food: 0, kit: 0, stars: 0, done: 0, tries: 0 });
  const zero = R.unpack(0);
  [-1, 1.5, 16777216, NaN, Infinity, '5', null, undefined, {}, 31, 21 << 5, 13 << 11, 5 << 15].forEach((v) => assert.deepEqual(R.unpack(v), zero, String(v)));
  assert.equal(R.unpack(R.pack({ aly: 99, prp: -4, water: 99, food: 99, stars: 9 })).aly, 20, 'pack 은 범위로 자른다');
  assert.equal(R.unpack(R.pack({ aly: 99, food: 99 })).food, 4);
  // sanitize(F) 가 5개 키를 보존하고 pack 의 모든 유효 값을 통과시킨다
  const good = { v: 1, rv_d: DN0, rv_f: DN0 - 3, rv_0: SLOT0({ aly: 18, prp: 7, dat: 1, water: 8, food: 3, kit: 1, stars: 3, done: 1, tries: 3 }), rv_1: SLOT0({ done: 1 }), rv_2: 0 };
  const sn = Z0.sanitize(good);
  ['rv_d', 'rv_f', 'rv_0', 'rv_1', 'rv_2'].forEach((k) => assert.equal(sn[k], good[k], k));
  assert.equal(Z0.sanitize({ v: 1, rv_0: 31 }).rv_0, 0);
});

test('8b 다른 개척지 쓰기 경로가 rv_* 를 지우지 않는다', () => {
  const Z = boot();
  const keep = { rv_d: DN0, rv_f: DN0 - 2, rv_0: SLOT0({ aly: 4, done: 1, stars: 2, tries: 1 }), rv_1: SLOT0({ prp: 5 }), rv_2: 0 };
  withBs(Z, keep);
  const O = Z.outpostOps;
  const chk = () => Object.keys(keep).forEach((k) => assert.equal(Z.save.get().bs[k], keep[k], k));
  chk();
  Z.save.commit((s) => { s.res.aly = 500; s.res.dat = 50; });
  let placed = false;
  for (let y = 0; y < 7 && !placed; y++) for (let x = 0; x < 6 && !placed; x++) placed = O.place('m01', 'sol', x, y).ok;
  assert.equal(placed, true, '모듈 하나는 놓을 수 있다'); chk();
  assert.equal(O.survey.start('m01').ok, true); chk();
  assert.equal(O.solar.start('m01').ok, true); chk();
  assert.equal(O.tut(16).ok, true); chk();
  assert.equal(O.setAuto(false).ok, true); chk();
  Z.outpostOps.ensure('m01'); chk();
  clock += 6 * 3600000; Z.save.commit(() => {}); chk();
});

/* ───────── 9. ops 통합 ───────── */
const solvedRoute = (Z, id = 'm01') => { const v = Z.outpostOps.rover.view(id); return { v, route: R.solve(v.board).walk }; };

test('9a go 성공: 보상=pay, 별·키트·물식량, 바뀐 키는 놀이 키·res·kit·pk_d·b 의 w/f 뿐', () => {
  const Z = boot(), O = Z.outpostOps;
  const { v, route } = solvedRoute(Z);
  assert.equal(v.day, DN0); assert.equal(v.cur, 0); assert.equal(v.practice, false); assert.equal(v.board.first, true, '첫 판은 쉬운 판');
  assert.equal(v.slots.length, 3); assert.equal(v.slots[0].open, true); assert.equal(v.slots[1].open, false);
  assert.ok(v.board.B <= 26);
  const s0 = J(Z.save.get()); const before = J(Z.save.get().bs); const res0 = Object.assign({}, Z.save.get().res); const kit0 = Z.save.get().bs.kit | 0;
  const st0 = Z.outpostOps.view('m01').st;
  const events = []; Z.on && Z.on('outpost', (e) => events.push(e));
  const r = O.rover.go('m01', { d: v.day, k: 0, route });
  assert.equal(r.ok, true, J(r)); assert.equal(r.same, false); assert.equal(r.k, 0);
  assert.equal(r.res.stars, 3); assert.equal(r.res.cost, v.board.opt); assert.equal(r.res.B, v.board.B); assert.equal(r.res.opt, v.board.opt);
  assert.deepEqual([...r.res.got].sort(), [0, 1, 2]);
  const sec = v.sec, T = R.TABLE[sec], kinds = v.board.s.map((s) => s.kind);
  assert.equal(r.pay.aly, T.aly); assert.equal(r.pay.prp, T.prp); assert.equal(r.pay.dat, 1); assert.equal(r.pay.kit, 1);
  assert.ok(kinds.includes('rock') && kinds.includes('ice') && kinds.includes('chip'));
  const s1 = Z.save.get();
  assert.equal(s1.res.aly - res0.aly, r.pay.aly); assert.equal(s1.res.prp - res0.prp, r.pay.prp); assert.equal(s1.res.dat - res0.dat, r.pay.dat, 'prp 가 res 에 들어간다');
  assert.equal(s1.bs.kit - kit0, 1); assert.equal(s1.bs.pk_d, DN0);
  assert.equal(s1.bs.rv_d, DN0); assert.equal(s1.bs.rv_f, DN0);
  const u0 = R.unpack(s1.bs.rv_0); assert.equal(u0.done, 1); assert.equal(u0.stars, 3); assert.equal(u0.tries, 1); assert.equal(u0.kit, 1); assert.equal(u0.dat, 1);
  // 물·식량: 저장 상한까지
  const st1 = Z.outpostOps.view('m01').st;
  assert.equal(r.pay.water, Math.min(8, Math.max(0, st0.water.cap - st0.water.stock)));
  assert.equal(r.pay.food, Math.min(3, Math.max(0, st0.food.cap - st0.food.stock)));
  assert.ok(Math.abs(st1.water.stock - (st0.water.stock + r.pay.water)) < 1e-6);
  assert.ok(Math.abs(st1.food.stock - (st0.food.stock + r.pay.food)) < 1e-6);
  // 바뀐 키
  const a = JSON.parse(s0), b = JSON.parse(J(s1));
  const changedBs = Object.keys(Object.assign({}, a.bs, b.bs)).filter((k) => J(a.bs[k]) !== J(b.bs[k])).sort();
  const allowed = ['b', 'kit', 'pk_d', 'rv_0', 'rv_d', 'rv_f', 'tut', 'ar'];
  changedBs.forEach((k) => assert.ok(allowed.includes(k), '예상 밖 키 ' + k));
  assert.ok(changedBs.includes('rv_0') && changedBs.includes('kit') && changedBs.includes('pk_d'));
  const ba = a.bs.b.m01, bb = b.bs.b.m01;
  Object.keys(Object.assign({}, ba, bb)).forEach((k) => { if (k !== 'w' && k !== 'f') assert.equal(J(ba[k]), J(bb[k]), '개척지 필드 ' + k); });
  assert.equal(J(a.col), J(b.col)); assert.equal(a.claim, b.claim);
  void before;
  if (events.length) assert.ok(events.some((e) => e && e.kind === 'rover' && e.id === 'm01'));
});

test('9b 다시 하기 차액 · tries 3 에서 멈춤 · 바뀐 게 없으면 저장 안 씀(same)', () => {
  const Z = boot(), O = Z.outpostOps;
  const { v, route } = solvedRoute(Z);
  const r1 = O.rover.go('m01', { d: v.day, k: 0, route });
  assert.equal(r1.ok, true);
  const res1 = Object.assign({}, Z.save.get().res);
  const r2 = O.rover.go('m01', { d: v.day, k: 0, route });                // 같은 결과 두 번째: 지불 0, tries 1→2
  assert.equal(r2.ok, true); assert.deepEqual(r2.pay, { aly: 0, prp: 0, dat: 0, water: 0, food: 0, kit: 0 }); assert.equal(r2.same, false);
  assert.equal(R.unpack(Z.save.get().bs.rv_0).tries, 2);
  assert.equal(Z.save.get().res.aly, res1.aly);
  const r3 = O.rover.go('m01', { d: v.day, k: 0, route });                // tries 2→3
  assert.equal(r3.same, false); assert.equal(R.unpack(Z.save.get().bs.rv_0).tries, 3);
  const rev = Z.save.get().rev, snap = J(Z.save.get());
  const r4 = O.rover.go('m01', { d: v.day, k: 0, route });                // 더 바뀔 게 없다
  assert.equal(r4.ok, true); assert.equal(r4.same, true); assert.equal(r4.res.stars, 3);
  assert.equal(Z.save.get().rev, rev); assert.equal(J(Z.save.get()), snap, 'same 은 저장을 쓰지 않는다');
  assert.equal(R.unpack(Z.save.get().bs.rv_0).tries, 3, 'tries 는 3 에서 멈춘다');
  // 키트는 첫 두 번의 ▶ 안에서만 — 세 번째에 ★3 이 처음이면 키트 없음
  const Z2 = boot();
  const p = solvedRoute(Z2);
  const bad = p.v.board.s.map((s) => s.c);   // 표본 하나만 줍는 길(★1)
  const one = [BASE].concat(lineToPath(p.v.board, bad[0]));
  assert.equal(Z2.outpostOps.rover.go('m01', { d: p.v.day, k: 0, route: one }).res.stars, 1);
  assert.equal(Z2.outpostOps.rover.go('m01', { d: p.v.day, k: 0, route: one }).res.stars, 1);
  const kit0 = Z2.save.get().bs.kit | 0, aly0 = Z2.save.get().res.aly;
  const third = Z2.outpostOps.rover.go('m01', { d: p.v.day, k: 0, route: p.route });
  assert.equal(third.res.stars, 3); assert.equal(third.pay.kit, 0, '세 번째 ▶ 의 ★3 은 키트 없음');
  assert.equal(Z2.save.get().bs.kit | 0, kit0); assert.notEqual(Z2.save.get().bs.pk_d, DN0);
  assert.equal(third.pay.aly + 0, Z2.save.get().res.aly - aly0);
});
function lineToPath(board, to) { const r = R.dist(board, BASE); const seg = []; for (let c = to; c !== BASE; c = r.prev[c]) seg.push(c); return seg.reverse(); }

test('9c 거부: stale · locked · over · none · bad · 기본 none — 실패하면 저장 불변', () => {
  const Z = boot(), O = Z.outpostOps;
  const { v, route } = solvedRoute(Z);
  const snap = () => J(Z.save.get());
  const s0 = snap();
  assert.equal(O.rover.go('m01', { d: v.day - 1, k: 0, route }).why, 'stale');
  assert.equal(O.rover.go('m01', { d: v.day + 3, k: 0, route }).why, 'stale');
  assert.equal(O.rover.go('m01', { d: v.day, k: 1, route }).why, 'locked');
  assert.equal(O.rover.go('m01', { d: v.day, k: 2, route }).why, 'locked');
  assert.equal(O.rover.go('m01', { d: v.day, k: 3, route }).why, 'bad');
  assert.equal(O.rover.go('m01', { d: v.day, k: -1, route }).why, 'bad');
  assert.equal(O.rover.go('m01', { d: v.day, k: 0.5, route }).why, 'bad');
  assert.equal(O.rover.go('m01', { d: v.day, k: 0, route: [BASE] }).why, 'none');
  assert.equal(O.rover.go('m01', { d: v.day, k: 0, route: [BASE, 45] }).why, 'bad');
  assert.equal(O.rover.go('m01', { d: v.day, k: 0, route: 'x' }).why, 'bad');
  assert.equal(O.rover.go('m01', { d: v.day, k: 0 }).why, 'bad');
  assert.equal(O.rover.go('m01', null).why, 'stale');
  assert.equal(O.rover.go('nope', { d: v.day, k: 0, route }).why, 'none');
  assert.equal(O.rover.go('m06', { d: v.day, k: 0, route }).why, 'none', '열지 않은 개척지');
  assert.equal(snap(), s0, '실패는 저장 불변');
  // over 를 확실히: 전지 B 를 넘는 길을 만든다(되돌아 걷기 반복)
  const wiggle = [BASE]; const a = 59;
  for (let i = 0; i < 40; i++) wiggle.push(i % 2 ? BASE : a);
  const rw = O.rover.go('m01', { d: v.day, k: 0, route: wiggle });
  assert.equal(rw.ok, false); assert.equal(rw.why, 'over');
  assert.equal(snap(), s0);
});

test('9d 슬롯 잠금·자동: 자동은 보상 절반·별 0, 지불 0 이어도 다음 슬롯이 열린다', () => {
  const Z = boot(), O = Z.outpostOps;
  // 자동 1회
  let v = O.rover.view('m01');
  const res0 = Object.assign({}, Z.save.get().res);
  const r = O.rover.go('m01', { d: v.day, k: 0, auto: true });
  assert.equal(r.ok, true);
  assert.equal(r.res.stars, 0); assert.equal(r.pay.dat, 0); assert.equal(r.pay.kit, 0); assert.equal(r.pay.water, 0); assert.equal(r.pay.food, 0);
  assert.equal(R.unpack(Z.save.get().bs.rv_0).done, 1);
  assert.equal(R.unpack(Z.save.get().bs.rv_0).tries, 0, '자동은 tries 를 올리지 않는다');
  assert.equal(Z.save.get().res.aly - res0.aly, r.pay.aly);
  v = O.rover.view('m01'); assert.equal(v.slots[1].open, true); assert.equal(v.cur, 1);
  // 자동 뒤 손으로 더 잘하면 차액만
  const route = R.solve(v.board).walk; void route;
  const v0 = O.rover.view('m01'); const route0 = R.solve(O.rover.boardFor('m01', 0)).walk;
  const al = Z.save.get().res.aly;
  const rr = O.rover.go('m01', { d: v0.day, k: 0, route: route0 });
  assert.equal(rr.ok, true); assert.equal(rr.pay.aly, R.TABLE[v.sec].aly - Math.floor(R.TABLE[v.sec].aly / 2) || rr.pay.aly);
  assert.equal(Z.save.get().res.aly - al, rr.pay.aly);
  // 지불 0 인 자동으로도 슬롯이 열린다: 이미 낸 몫이 vec 이상인(그러나 done 이 아닌) 슬롯 1 에서 자동
  withBs(Z, { rv_1: SLOT0({ aly: 20, prp: 20, dat: 1, water: 8, food: 3, done: 0 }) });
  const v1 = O.rover.view('m01'); assert.equal(v1.cur, 1); assert.equal(v1.slots[2].open, false);
  const res = Object.assign({}, Z.save.get().res);
  const g = O.rover.go('m01', { d: v1.day, k: 1, auto: true });
  assert.equal(g.ok, true); assert.equal(g.same, false); assert.deepEqual(g.pay, { aly: 0, prp: 0, dat: 0, water: 0, food: 0, kit: 0 });
  assert.deepEqual(Z.save.get().res, res);
  assert.equal(R.unpack(Z.save.get().bs.rv_1).done, 1); assert.equal(O.rover.view('m01').slots[2].open, true, '지불 0 이어도 done');
  clock = T0;
});

test('9e 세 슬롯 순서·연습 · 키트 상한 6·키트 문(pk_d)·dat 하루 1·두 번째 슬롯 별 기록', () => {
  const Z = boot(), O = Z.outpostOps;
  for (let k = 0; k < 3; k++) {
    const v = O.rover.view('m01'); assert.equal(v.cur, k);
    const b = O.rover.boardFor('m01', k);
    assert.equal(b.first, k === 0);
    const r = O.rover.go('m01', { d: v.day, k, route: R.solve(b).walk });
    assert.equal(r.ok, true, 'slot ' + k + J(r));
    if (k === 0) { assert.equal(r.pay.dat, 1); assert.equal(r.pay.kit, 1); }
    else { assert.equal(r.pay.dat, 0, 'dat 는 하루 계정 전체 1회'); assert.equal(r.pay.kit, 0, 'kit 도 하루 1'); }
  }
  const v = O.rover.view('m01');
  assert.equal(v.cur, 3); assert.equal(v.practice, true);
  const c = O.rover.card('m01'); assert.equal(c.state, 'done'); assert.equal(c.n, 3); assert.equal(c.stars, 3);
  const pr = O.rover.practice('m01', 0); const pr2 = O.rover.practice('m01', 1);
  assert.notEqual(J(pr.board), J(pr2.board)); assert.equal(pr.board.first, false);
  assert.equal(J(pr.board), J(O.rover.practice('m01', 0).board));
  // 연습은 저장을 쓰지 않는다
  const rev = Z.save.get().rev; O.rover.practice('m01', 5); O.rover.view('m01'); assert.equal(Z.save.get().rev, rev);

  // 키트 재고 6 이면 문이 막혀 합금 12 로
  const Z2 = boot(); withBs(Z2, { kit: 6 });
  let b0 = Z2.outpostOps.rover.boardFor('m01', 0);
  const al = Z2.save.get().res.aly;
  let r = Z2.outpostOps.rover.go('m01', { d: DN0, k: 0, route: R.solve(b0).walk });
  assert.equal(r.pay.kit, 0); assert.equal(r.pay.aly, R.TABLE[1].aly + 12); assert.equal(Z2.save.get().bs.kit, 6); assert.equal(Z2.save.get().res.aly - al, r.pay.aly);
  assert.ok(R.unpack(Z2.save.get().bs.rv_0).aly <= 20);
  // 다른 놀이가 오늘 이미 키트를 줬다(pk_d == 오늘)
  const Z3 = boot(); withBs(Z3, { pk_d: DN0 });
  b0 = Z3.outpostOps.rover.boardFor('m01', 0);
  r = Z3.outpostOps.rover.go('m01', { d: DN0, k: 0, route: R.solve(b0).walk });
  assert.equal(r.pay.kit, 0); assert.equal(r.pay.aly, R.TABLE[1].aly + 12);
  // 키트를 받으면 pk_d 가 오늘이 되고 재고 +1
  const Z4 = boot(); const k4 = Z4.save.get().bs.kit | 0; assert.ok(k4 < 6);
  r = Z4.outpostOps.rover.go('m01', { d: DN0, k: 0, route: R.solve(Z4.outpostOps.rover.boardFor('m01', 0)).walk });
  assert.equal(Z4.save.get().bs.kit, k4 + 1); assert.equal(Z4.save.get().bs.pk_d, DN0); assert.equal(Z4.save.get().bs.rv_f, DN0);
});

test('9f 물·식량은 개척지 저장 상한에서 자른다 · 받을 자격은 잘려도 기록', () => {
  const Z = boot(), O = Z.outpostOps;
  const st = O.view('m01').st;
  Z.save.commit((s) => { const b = Object.assign({}, s.bs.b.m01); b.w = st.water.cap; b.f = st.food.cap; s.bs = Object.assign({}, s.bs, { b: Object.assign({}, s.bs.b, { m01: b }) }); });
  const w0 = O.view('m01').st.water.stock;
  const b0 = O.rover.boardFor('m01', 0);
  const r = O.rover.go('m01', { d: DN0, k: 0, route: R.solve(b0).walk });
  assert.equal(r.ok, true);
  assert.equal(r.pay.water, 0); assert.equal(r.pay.food, 0);
  assert.ok(Math.abs(O.view('m01').st.water.stock - w0) < 1e-6);
  const u = R.unpack(Z.save.get().bs.rv_0); assert.equal(u.water, 8); assert.equal(u.food, 3, '자격은 기록');
  // 다시 해도 물이 또 나오지 않는다(자격 소진)
  Z.save.commit((s) => { const b = Object.assign({}, s.bs.b.m01); b.w = 0; b.f = 0; s.bs = Object.assign({}, s.bs, { b: Object.assign({}, s.bs.b, { m01: b }) }); });
  const r2 = O.rover.go('m01', { d: DN0, k: 0, route: R.solve(b0).walk });
  assert.equal(r2.pay.water, 0); assert.equal(r2.pay.food, 0);
});

test('9g 날 경계: 날이 바뀌면 stale·새 판·리셋 / 하루 이내 되돌림은 판 유지 / 이틀 앞은 묶임·슬롯 보존', () => {
  const Z = boot(), O = Z.outpostOps;
  const v = O.rover.view('m01');
  O.rover.go('m01', { d: v.day, k: 0, route: R.solve(v.board).walk });
  const slot0 = Z.save.get().bs.rv_0;
  // 자정을 넘기면 옛 d 는 stale, 새 판은 슬롯 0 부터
  clock = (DN0 + 1) * DAY;                                    // 정확히 다음 UTC 자정
  Z.save.sync();
  const route = R.solve(v.board).walk;
  assert.equal(O.rover.go('m01', { d: DN0, k: 0, route }).why, 'stale');
  let v2 = O.rover.view('m01');
  assert.equal(v2.day, DN0 + 1); assert.equal(v2.cur, 0); assert.equal(v2.slots.every((s) => !s.done), true);
  assert.equal(O.rover.card('m01').state, 'ready'); assert.equal(O.rover.card('m01').fresh, true);
  assert.notEqual(J(v2.board), J(v.board));
  assert.equal(v2.board.first, false, '둘째 날은 첫 판 쉬운 판이 아니다');
  // go 가 실제로 날이 바뀐 것을 보고 rv_0..2 를 0 으로 만든다 (rv_1 에 남은 찌꺼기 포함)
  withBs(Z, { rv_1: SLOT0({ aly: 3, done: 1, stars: 1 }) });
  const r = O.rover.go('m01', { d: DN0 + 1, k: 0, route: R.solve(v2.board).walk });
  assert.equal(r.ok, true);
  const bs = Z.save.get().bs;
  assert.equal(bs.rv_d, DN0 + 1); assert.equal(bs.rv_1, 0, '이전 날 슬롯 리셋'); assert.equal(bs.rv_f, DN0, 'rv_f 는 처음 한 날 그대로');
  void slot0;
  // 23:59:59.999 → 00:00:00.000 경계
  const Z2 = boot(); clock = (DN0 + 1) * DAY - 1; Z2.save.sync();
  assert.equal(Z2.outpostOps.rover.view('m01').day, DN0); clock += 1; Z2.save.sync();
  assert.equal(Z2.outpostOps.rover.view('m01').day, DN0 + 1);
});

test('9h 시계 되돌림: rv_d=dn+1 은 판·슬롯 유지, 이틀 이상 앞섰다 되돌리면 dn+1 로 묶고 슬롯 기록 보존', () => {
  const Z = boot(), O = Z.outpostOps;
  // 하루 앞섰던 저장(rv_d = dn+1) — 시계가 하루 이내로 되돌아갔다
  const sl0 = SLOT0({ aly: 4, prp: 4, dat: 1, stars: 3, done: 1, tries: 1, kit: 1 });
  withBs(Z, { rv_d: DN0 + 1, rv_f: DN0, rv_0: sl0 });
  let v = O.rover.view('m01');
  assert.equal(v.day, DN0 + 1); assert.equal(v.slots[0].done, true); assert.equal(v.cur, 1);
  assert.equal(O.rover.go('m01', { d: DN0, k: 1, route: [BASE, 59] }).why, 'stale');
  let r = O.rover.go('m01', { d: DN0 + 1, k: 1, route: R.solve(v.board).walk });
  assert.equal(r.ok, true); assert.equal(Z.save.get().bs.rv_d, DN0 + 1); assert.equal(Z.save.get().bs.rv_0, sl0, '슬롯 0 기록 유지');
  // 이틀 이상 앞(rv_d = dn+5): dn+1 로 묶이고 슬롯 기록은 그대로
  const Z2 = boot();
  withBs(Z2, { rv_d: DN0 + 5, rv_f: DN0 - 1, rv_0: sl0, rv_1: SLOT0({ aly: 2, done: 1, stars: 1, tries: 1 }) });
  v = Z2.outpostOps.rover.view('m01');
  assert.equal(v.day, DN0 + 1, '묶인 날'); assert.equal(v.slots[0].done, true); assert.equal(v.slots[1].done, true); assert.equal(v.cur, 2);
  r = Z2.outpostOps.rover.go('m01', { d: DN0 + 1, k: 2, route: R.solve(v.board).walk });
  assert.equal(r.ok, true);
  const bs = Z2.save.get().bs;
  assert.equal(bs.rv_d, DN0 + 1, 'rv_d 는 dn+1 로 묶인다(최대 하루)'); assert.equal(bs.rv_0, sl0); assert.ok(R.unpack(bs.rv_1).done, '슬롯 기록 보존');
  // 그 사이 이득: 묶임 때문에 슬롯이 다시 열려 보상을 두 번 받는 길이 없다(이미 낸 몫은 차액 0)
  const Z3 = boot();
  withBs(Z3, { rv_d: DN0 + 9, rv_0: SLOT0({ aly: 4, prp: 4, dat: 1, water: 8, food: 3, stars: 2, done: 1, tries: 1 }) });
  const v3 = Z3.outpostOps.rover.view('m01');
  const aly0 = Z3.save.get().res.aly;
  const g = Z3.outpostOps.rover.go('m01', { d: v3.day, k: 1, route: R.solve(v3.board).walk });
  assert.equal(g.ok, true); assert.ok(Z3.save.get().res.aly - aly0 <= R.TABLE[1].aly + 12);
});

test('9i view·card: 읽기 전용, 모양, fresh 는 슬롯 0 이 done 이 아닐 때만, 정수가 아닌 저장 값은 빈 슬롯', () => {
  const Z = boot(), O = Z.outpostOps;
  const rev = Z.save.get().rev;
  let c = O.rover.card('m01', T0);
  assert.deepEqual(Object.keys(c).sort(), ['fresh', 'hint', 'isNew', 'm', 'n', 'play', 'stars', 'state']);
  assert.equal(c.play, 'rover'); assert.equal(c.state, 'ready'); assert.equal(c.fresh, true); assert.equal(c.isNew, true); assert.equal(c.n, 0); assert.equal(c.m, 3); assert.equal(c.stars, 0);
  assert.deepEqual(c.hint, ['aly', 'prp', 'dat']);
  const v = O.rover.view('m01');
  assert.deepEqual(Object.keys(v).slice(0, 7), ['id', 'day', 'until', 'hours', 'sec', 'bright', 'slots']);
  ['slots', 'cur', 'practice', 'board', 'hintAuto'].forEach((k) => assert.ok(k in v, k));
  assert.equal(v.until, DAY - (T0 % DAY)); assert.equal(v.hours, 12);
  assert.deepEqual(Object.keys(v.slots[0]).sort(), ['done', 'hint', 'k', 'open', 'paid', 'stars', 'tries']);
  assert.equal(Z.save.get().rev, rev, 'view·card 는 저장을 쓰지 않는다');
  O.rover.go('m01', { d: v.day, k: 0, route: R.solve(v.board).walk });
  c = O.rover.card('m01'); assert.equal(c.state, 'doing'); assert.equal(c.fresh, false); assert.equal(c.isNew, false); assert.equal(c.n, 1); assert.equal(c.stars, 3);
  // fresh: 슬롯 0 이 done 이 아니면 true — 슬롯 1 만 done 인 이상한 저장에서도
  const Z2 = boot(); withBs(Z2, { rv_d: DN0, rv_1: SLOT0({ done: 1, stars: 2 }) });
  assert.equal(Z2.outpostOps.rover.card('m01').fresh, true); assert.equal(Z2.outpostOps.rover.card('m01').state, 'doing');
  // 작전판 board() 가 이 카드를 모은다
  const bd = Z.outpostOps.board(T0 + 10000);
  assert.equal(bd.cards.rover.play, 'rover'); assert.equal(typeof bd.fresh.rover, 'boolean');
  // 고장난 슬롯 값은 빈 슬롯으로
  const Z3 = boot(); Z3.save.commit((s) => { s.bs.rv_d = DN0; s.bs.rv_0 = 31; });
  assert.equal(Z3.outpostOps.rover.view('m01').slots[0].done, false);
  // 3슬롯 모두 done → done, 힌트 자동(tries>=2 && stars<3)
  const Z4 = boot(); withBs(Z4, { rv_d: DN0, rv_0: SLOT0({ done: 1, stars: 2, tries: 2 }), rv_1: SLOT0({ done: 1, stars: 3, tries: 2 }), rv_2: SLOT0({ done: 1, stars: 1, tries: 1 }) });
  const v4 = Z4.outpostOps.rover.view('m01');
  assert.equal(v4.slots[0].hint, true); assert.equal(v4.slots[1].hint, false); assert.equal(v4.slots[2].hint, false);
  assert.equal(Z4.outpostOps.rover.card('m01').state, 'done'); assert.equal(Z4.outpostOps.rover.card('m01').stars, 3);
  assert.equal(Z4.outpostOps.rover.card('m01').fresh, false);
});

test('9j 17곳 전수: 오늘 3슬롯 판이 한도 안, 밝기는 φ≥0.1', () => {
  const Z = boot(); const env = Z.econ.outpostEnv(clock);
  assert.deepEqual(Object.keys(env).filter((id) => SITES[id]).length >= 1, true);
  SITE_IDS.forEach((id) => {
    const s = SITES[id];
    for (let k = 0; k < 3; k++) {
      const b = R.make(R.seedOf(DN0, k, s.sec), { sec: s.sec, bright: s.phi >= 0.1, first: k === 0 });
      assert.ok(b.B <= (k === 0 ? 26 : 31) && b.opt <= 28 && !b.fb, id + ' k' + k);
      assert.equal(b.bright, s.phi >= 0.1);
    }
    assert.ok(R.hopPx(id) >= 4 && R.hopPx(id) <= 16);
  });
  assert.equal(SITE_IDS.filter((id) => SITES[id].phi < 0.1).length, 10, '어두운 곳 10곳');
  const hop = { m01: 6, m06: 6, m07: 16, m08: 4, m09: 15, m12: 7, m13: 7, m14: 7, m17: 16, m18: 16, m19: 9, m20: 10, m21: 11, m23: 16, m24: 4, m25: 4, m16: 7 };
  Object.keys(hop).forEach((id) => assert.equal(R.hopPx(id), hop[id], id));
});

/* ───────── 10. 난이도 시뮬 ───────── */
function human(b, p, r) {
  const pts = [BASE].concat(b.s.map((s) => s.c)), D = pts.map((c) => R.dist(b, c).d), M = (i, j) => D[i][pts[j]];
  let cur = 0, left = [1, 2, 3], tot = 0;
  while (left.length) {
    const k = left.reduce((a, q) => (M(cur, q) < M(cur, a) ? q : a));
    tot += M(cur, k) + (r() < p ? 1 + (r() < 0.3 ? 1 : 0) : 0); cur = k; left = left.filter((x) => x !== k);
  }
  return tot + M(cur, 0) + (r() < p ? 1 : 0);
}
test('10 난이도: sec 1~5 × 밝음/어둠 × 사람 모델 p=0/.2/.4 — ★2↑·★3 비율이 허용 범위', () => {
  const win = { 0: [[70, 82], [22, 30]], 0.2: [[50, 62], [14, 22]], 0.4: [[33, 42], [6, 13]] };
  const n = 2000;
  for (const bright of [true, false]) for (let sec = 1; sec <= 5; sec++) {
    const boards = [], fbs = [];
    for (let i = 0; i < n; i++) { const b = R.make(R.seedOf(20000 + i, i % 3, sec), { sec, bright, first: false }); boards.push(b); }
    assert.ok(boards.filter((b) => b.fb).length / n < 0.005);
    for (const p of [0, 0.2, 0.4]) {
      let s2 = 0, s3 = 0;
      boards.forEach((b, i) => { const c = human(b, p, Z0.play.mul(i * 7 + 1)); if (c <= b.B) s2++; if (c <= b.opt + 1) s3++; });
      const q2 = s2 / n * 100, q3 = s3 / n * 100;
      assert.ok(q2 >= win[p][0][0] && q2 <= win[p][0][1], `★2↑ ${bright ? '밝음' : '어둠'} sec${sec} p${p}: ${q2.toFixed(1)}`);
      assert.ok(q3 >= win[p][1][0] && q3 <= win[p][1][1], `★3 ${bright ? '밝음' : '어둠'} sec${sec} p${p}: ${q3.toFixed(1)}`);
    }
    void fbs;
  }
  // 첫 판은 훨씬 쉽다(전지 +6, 벽 1개): 잡음 p=.4 에서도 ★2↑ 가 일반 판보다 높다
  let f2 = 0, g2 = 0; const m = 1000;
  for (let i = 0; i < m; i++) {
    const bf = R.make(R.seedOf(20000 + i, 0, 1), { sec: 1, bright: true, first: true }), bg = R.make(R.seedOf(20000 + i, 0, 1), { sec: 1, bright: true, first: false });
    if (human(bf, 0.4, Z0.play.mul(i + 5)) <= bf.B) f2++; if (human(bg, 0.4, Z0.play.mul(i + 5)) <= bg.B) g2++;
  }
  assert.ok(f2 > g2 * 1.3, 'first ' + f2 + ' normal ' + g2);
});

/* ───────── 9k·9l. '키트 또는 합금 12' 는 하루 한 번(세 슬롯 통틀어) ───────── */
function threeSlots(Z, kitClosedBy) {
  const O = Z.outpostOps; let aly = 0, kit = 0;
  const rs = [];
  for (let k = 0; k < 3; k++) {
    const b = O.rover.boardFor('m01', k);
    const r = O.rover.go('m01', { d: DN0, k, route: R.solve(b).walk });
    assert.equal(r.ok, true, kitClosedBy + ' slot ' + k + J(r));
    assert.equal(r.res.stars, 3);
    aly += r.pay.aly; kit += r.pay.kit; rs.push(r);
  }
  return { aly, kit, rs };
}
test('9k 키트 문이 닫혀도 합금 12 는 하루 한 번: 재고 6 · pk_d==오늘 두 경우 모두 3x(표본 합금)+12', () => {
  const T1 = R.TABLE[1];
  [['kit6', { kit: 6 }], ['pk_d', { pk_d: DN0 }]].forEach(([nm, patch]) => {
    const Z = boot(); withBs(Z, patch);
    const o = threeSlots(Z, nm);
    assert.equal(o.kit, 0, nm); assert.equal(o.aly, 3 * T1.aly + R.TABLE.kitToAly, nm + ' 합금은 하루 한 번만 +12');
  });
  // 문이 열려 있으면 키트 1 + 합금 12 없음
  const Zo = boot(); const oo = threeSlots(Zo, 'open');
  assert.equal(oo.kit, 1); assert.equal(oo.aly, 3 * T1.aly);
});
test('9m 합금 12 를 받았는지는 구역과 무관하게 읽힌다(슬롯은 계정 것 — 구역 5 에서 낸 슬롯을 구역 1 에서 봐도 틀리지 않는다)', () => {
  const RR = R, T = R.TABLE;
  assert.ok(typeof RR.bonusUsed === 'function' && T, 'SZFO.rover.bonusUsed · TABLE');
  const maxAly = Math.max(T[1].aly, T[2].aly, T[3].aly, T[4].aly, T[5].aly);
  for (let sec = 1; sec <= 5; sec++) {
    for (let from = 1; from <= 5; from++) {
      assert.equal(RR.bonusUsed({ aly: T[sec].aly, kit: 0 }, from), false, '보통 슬롯(구역 ' + sec + ')을 구역 ' + from + ' 에서 봄');
      assert.equal(RR.bonusUsed({ aly: T[sec].aly + T.kitToAly, kit: 0 }, from), true, '합금 12 를 받은 슬롯(구역 ' + sec + ')을 구역 ' + from + ' 에서 봄');
    }
    assert.ok(T[sec].aly + T.kitToAly > maxAly, '표본 값 + kitToAly 가 가장 큰 표본 값보다 크다');
    assert.ok(T[sec].aly + T.kitToAly <= 20, '묶음 저장 5비트(≤20) 안');
  }
  assert.equal(RR.bonusUsed({ aly: 0, kit: 1 }, 1), true);
});

test('9n 구역이 다른 두 개척지를 오가도(go 경로) 합금 12 는 하루 한 번: 구역 5 에서 받으면 구역 1 의 다른 슬롯·같은 슬롯 어디서도 또 받지 못한다', () => {
  const Z = boot();
  Z.save.commit((s) => { s.col.push({ id: 'm23', b: 'ice', lv: 1 }); });
  assert.equal(Z.outpostOps.ensure('m23').ok, true);
  withBs(Z, { kit: 6 });                                          // 키트 문 닫힘
  const O = Z.outpostOps, T = R.TABLE;
  const b5 = O.rover.boardFor('m23', 0);
  assert.equal(b5.sec, 5);
  let r = O.rover.go('m23', { d: DN0, k: 0, route: R.solve(b5).walk });
  assert.equal(r.ok, true, J(r)); assert.equal(r.res.stars, 3);
  assert.equal(r.pay.kit, 0); assert.equal(r.pay.aly, T[5].aly + T.kitToAly, '구역 5: 표본 합금 + 대신 합금 12');
  // 구역 1 의 둘째 슬롯: 하루 기회는 이미 쓰였다(예전 판정은 '이 구역 표본 값'과 견줘서 여기서는 맞았지만 반대 방향에서 틀렸다 → 아래 반대 방향도 본다)
  const b1 = O.rover.boardFor('m01', 1);
  assert.equal(b1.sec, 1);
  r = O.rover.go('m01', { d: DN0, k: 1, route: R.solve(b1).walk });
  assert.equal(r.ok, true, J(r)); assert.equal(r.res.stars, 3);
  assert.equal(r.pay.kit, 0); assert.equal(r.pay.aly, T[1].aly, '구역 1 의 다른 슬롯은 합금 12 를 또 받지 못한다');
  // 문이 열린 뒤 구역 1 에서 슬롯 0 을 다시 해도(같은 슬롯 · 다른 구역 판) 키트·합금을 더 받지 못한다
  withBs(Z, { kit: 3 });
  const kit0 = Z.save.get().bs.kit, al0 = Z.save.get().res.aly;
  r = O.rover.go('m01', { d: DN0, k: 0, route: R.solve(O.rover.boardFor('m01', 0)).walk });
  assert.equal(r.ok, true, J(r));
  assert.equal(r.pay.kit, 0); assert.equal(r.pay.aly, 0);
  assert.equal(Z.save.get().bs.kit, kit0); assert.equal(Z.save.get().res.aly, al0);
  // 반대 방향(예전 판정이 틀리던 쪽): 구역 5 에서 보통으로 끝낸 슬롯 0(합금 6 = 구역 1 표본 값 4 보다 크다)을 구역 1 에서 봐도
  // '합금 12 를 받은 슬롯'으로 잘못 읽지 않는다 → 구역 1 의 슬롯 1 이 하루 기회를 그대로 받는다
  const Y = boot();
  Y.save.commit((s) => { s.col.push({ id: 'm23', b: 'ice', lv: 1 }); });
  assert.equal(Y.outpostOps.ensure('m23').ok, true);
  const slot0 = R.pack({ aly: T[5].aly, prp: T[5].prp, dat: 0, water: 8, food: 3, kit: 0, stars: 2, done: 1, tries: 3 });
  assert.equal(R.unpack(slot0).aly, T[5].aly); assert.ok(T[5].aly > T[1].aly, '이 시험의 전제: 구역 5 표본 값이 구역 1 보다 크다');
  withBs(Y, { kit: 6, rv_d: DN0, rv_f: DN0 - 1, rv_0: slot0 });
  const P = Y.outpostOps;
  r = P.rover.go('m01', { d: DN0, k: 1, route: R.solve(P.rover.boardFor('m01', 1)).walk });
  assert.equal(r.ok, true, J(r)); assert.equal(r.res.stars, 3);
  assert.equal(r.pay.kit, 0); assert.equal(r.pay.aly, T[1].aly + T.kitToAly, '구역 1 슬롯 1 이 하루 기회(대신 합금 12)를 받는다');
  // 문이 열려 있으면 같은 자리에서 키트를 받는다
  const X = boot();
  X.save.commit((s) => { s.col.push({ id: 'm23', b: 'ice', lv: 1 }); });
  assert.equal(X.outpostOps.ensure('m23').ok, true);
  withBs(X, { rv_d: DN0, rv_f: DN0 - 1, rv_0: slot0 });
  r = X.outpostOps.rover.go('m01', { d: DN0, k: 1, route: R.solve(X.outpostOps.rover.boardFor('m01', 1)).walk });
  assert.equal(r.ok, true, J(r)); assert.equal(r.pay.kit, 1, '문이 열려 있으면 키트'); assert.equal(r.pay.aly, T[1].aly);
});
test('9l 합금 12 를 받은 슬롯은 나중에 문이 열려도 같은 슬롯에서 키트를 또 받지 못한다', () => {
  const Z = boot(); withBs(Z, { kit: 6 });
  const O = Z.outpostOps;
  const b0 = O.rover.boardFor('m01', 0);
  let r = O.rover.go('m01', { d: DN0, k: 0, route: R.solve(b0).walk });
  assert.equal(r.pay.aly, R.TABLE[1].aly + 12); assert.equal(r.pay.kit, 0);
  withBs(Z, { kit: 3 });                                      // 키트를 써서 문이 열렸다
  const kit0 = Z.save.get().bs.kit, al0 = Z.save.get().res.aly;
  r = O.rover.go('m01', { d: DN0, k: 0, route: R.solve(b0).walk });
  assert.equal(r.pay.kit, 0, '합금을 받은 슬롯은 키트 없음'); assert.equal(r.pay.aly, 0);
  assert.equal(Z.save.get().bs.kit, kit0); assert.equal(Z.save.get().res.aly, al0);
  // 다른 슬롯도 하루 기회가 이미 쓰였다
  const b1 = O.rover.boardFor('m01', 1);
  r = O.rover.go('m01', { d: DN0, k: 1, route: R.solve(b1).walk });
  assert.equal(r.pay.kit, 0); assert.equal(r.pay.aly, R.TABLE[1].aly);
  // pay() 단독
  const T = R.TABLE[3], b = mk(flat(), [cell(3, 5), cell(1, 3), cell(5, 3)], 0, 3);
  b.opt = R.solve(b).opt; b.B = b.opt + 3;
  const res = R.judge(b, R.solve(b).walk, {});
  const paid = R.unpack(R.pack({ aly: T.aly + 12, prp: T.prp, dat: 1, water: 8, food: 3, kit: 0, stars: 3, done: 1, tries: 1 }));
  const p = R.pay(b, res, false, paid, { tries: 1, kitOk: true, datOther: false, kitOther: false });
  assert.equal(p.vec.kit, 0); assert.deepEqual(p.diff, { aly: 0, prp: 0, dat: 0, water: 0, food: 0, kit: 0 });
});

/* ───────── 11. 번역 (화면 파일이 생기면) ───────── */
test('11 번역: 55-oprover.js 의 op.rv.* 가 ko·en 에 모두 있고 {n} 자리표시자가 같다', () => {
  const f = SRC('55-oprover.js');
  assert.ok(existsSync(f), '55-oprover.js 가 없다');
  const text = readFileSync(f, 'utf8');
  const at = text.indexOf('i18n.add(');
  assert.ok(at >= 0, 'i18n.add 호출이 없다');
  let i = text.indexOf('{', at), depth = 0, end = -1;
  for (let k = i; k < text.length; k++) { const ch = text[k]; if (ch === '{') depth++; else if (ch === '}') { depth--; if (depth === 0) { end = k; break; } } }
  let obj; try { obj = vm.runInNewContext('(' + text.slice(i, end + 1) + ')'); } catch (e) { assert.fail('literal 을 읽지 못했다: ' + e.message); }
  const need = ['title', 'hint', 'go', 'auto', 'undo', 'hintBtn', 'slot', 'again', 'next', 'prac', 'low', 'need', 'arrive', 'perfect', 'until', 'rock', 'ice', 'chip', 'cost', 'w.stale', 'w.locked', 'w.over', 'w.bad', 'w.none'].map((k) => 'op.rv.' + k);
  const ph = (s) => (String(s).match(/\{\w+\}/g) || []).sort().join(',');
  need.forEach((k) => { assert.ok(obj.ko && obj.ko[k], 'ko ' + k); assert.ok(obj.en && obj.en[k], 'en ' + k); assert.equal(ph(obj.ko[k]), ph(obj.en[k]), k); });
  Object.keys(obj.ko).filter((k) => k.indexOf('op.rv.') === 0).forEach((k) => assert.ok(obj.en[k], 'en 에 ' + k));
});

/* ───────── 12. DOM 없음 · 소스에 Math.random·Date 없음 ───────── */
test('12 DOM·SZF 없이 SZFO.rover 가 동작하고, 소스에 Math.random·Date 가 없다', () => {
  assert.equal(typeof globalThis.document, 'undefined');
  const Zr = loadRules();
  assert.equal(typeof globalThis.SZF === 'object' ? typeof globalThis.SZF.outpostOps : 'undefined', 'undefined', 'ops 거래는 SZF.outpostOps 가 있을 때만');
  assert.equal(typeof Zr.rover.make, 'function');
  const b = Zr.rover.make(Zr.rover.seedOf(20800, 0, 2), { sec: 2, bright: true });
  assert.equal(Zr.rover.judge(b, Zr.rover.solve(b).walk, {}).stars, 3);
  assert.equal(Zr.rover.judge(b, Zr.rover.autoRoute(b), { auto: true }).ok, true);
  const src = readFileSync(SRC('38-oprover-logic.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.equal(/Math\.random/.test(src), false); assert.equal(/\bDate\b/.test(src), false);
  assert.equal(/\b(document|window\.(?!x))/.test(src.replace(/typeof window/g, '')), false, 'DOM 접근 없음');
  assert.equal(/\bperformance\b|setTimeout|setInterval/.test(src), false);
  loadRules();   // 다음 시험을 위한 원상태
});

/* ───────── 13. 호출 비용 ───────── */
test('13 make+solve 평균 ≤ 1ms, 5ms 넘는 호출은 3% 미만(밝음/어둠 sec5, 예열 뒤, 세 묶음 중앙값 — 기계 부하에 안 흔들리게)', () => {
  const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
  for (const bright of [true, false]) {
    for (let i = 0; i < 200; i++) R.solve(R.make(R.seedOf(1000 + i, 0, 5), { sec: 5, bright }));
    const n = 1000, avgs = [], slows = [];
    for (let rep = 0; rep < 3; rep++) {
      const times = [];
      for (let i = 0; i < n; i++) { const a = process.hrtime.bigint(); R.solve(R.make(R.seedOf(30000 + rep * 5000 + i, i % 3, 5), { sec: 5, bright })); times.push(Number(process.hrtime.bigint() - a) / 1e6); }
      avgs.push(times.reduce((x, y) => x + y, 0) / n); slows.push(times.filter((x) => x > 5).length);
    }
    assert.ok(med(avgs) <= 1, 'avg ' + avgs.map((x) => x.toFixed(3)).join('/') + 'ms');
    assert.ok(med(slows) / n < 0.03, 'slow ' + slows.join('/'));
  }
});

/* ───────── 14. 자동 길 · 이음 ───────── */
test('14 autoRoute: 표본을 하나 이상 줍고 B 안에서 패드로 돌아온다(판 3000개)', () => {
  let all3 = 0, n = 3000;
  for (let i = 0; i < n; i++) {
    const sec = 1 + (i % 5), b = R.make(seedFor(i, sec), { sec, bright: i % 2 === 0, first: i % 9 === 0 });
    const ar = R.autoRoute(b);
    assert.equal(ar[0], BASE); assert.equal(ar[ar.length - 1], BASE);
    const j = R.judge(b, ar, { auto: true });
    assert.equal(j.ok, true, 'board ' + i + ' ' + J(j)); assert.ok(j.got.length >= 1); assert.ok(j.cost <= b.B);
    assert.equal(J(R.autoRoute(b)), J(ar), '결정적');
    if (j.got.length === 3) all3++;
  }
  assert.ok(all3 > n * 0.3, 'B 가 넉넉해 자동이 세 개를 다 줍는 판이 꽤 있다: ' + all3);
  // distHome 은 home() 의 비용과 같다
  const b = R.make(seedFor(5, 3), { sec: 3, bright: true }), dh = R.distHome(b);
  for (let c = 0; c < 70; c++) { if (b.t[c] >= 2) continue; const h = R.home(b, [BASE, c].filter((x, q) => q === 0 || x !== BASE)); if (c === BASE || !h) continue; }
  const r = R.dist(b, 10); void r;
  for (let c = 0; c < 70; c++) {
    if (b.t[c] >= 2 || dh[c] >= 1e9) continue;
    const path = R.dist(b, c); assert.equal(path.d[BASE], dh[c], 'cell ' + c);
  }
});

/* ═════════════════════════ 15. 탐사차고 (OUTPOST_YARD.md 4) — 전지 +2 · 별 셋 여유 +1 ═════════════════════════ */
const MKEYS = (b) => Object.keys(b);
// 허브 둘레의 안 막히는 칸에 허브와 이어진 차고(코드 ga)를 놓는다. doneMs 가 미래면 공사 중
function setGar(Z, doneMs) {
  Z.save.commit((s) => {
    const b = Object.assign({}, s.bs.b);
    b.m01 = Object.assign({}, b.m01, { m: doneMs === null ? [] : [['rt', 2, 5, 0, 0], ['ha', 1, 6, 0, 0], ['ga', 3, 5, doneMs || 0, 0]] });
    s.bs = Object.assign({}, s.bs, { b });
  });
}
// m01(sec 1·밝음) 의 슬롯 0 판(첫 판 아님)이 pred 를 만족하는 날을 찾는다 → { off, day, b }
function findDay(pred, from = 1) {
  for (let off = from; off < 400; off++) {
    const day = DN0 + off, b = R.make(R.seedOf(day, 0, 1), { sec: 1, bright: true, first: false });
    if (pred(b)) return { off, day, b };
  }
  throw new Error('조건에 맞는 날이 없다');
}
function bootDay(off) {                                 // 첫 판이 아닌 날(rv_f 는 어제)로 시계를 옮겨 부팅
  const Z = boot(); clock = T0 + off * DAY; Z._setNow(() => clock);
  withBs(Z, { rv_f: DN0 - 1 });
  return Z;
}
// 순환 중 비용이 opt + delta 인 길(없으면 null)
const routeDelta = (b, delta) => { for (const p of PERMS) { const rt = tourRoute(b, p); if (R.used(b, rt) - b.opt === delta) return rt; } return null; };

test('15a gar 0 판은 지금 판과 JSON 까지 같고, gar 1 판은 맨 끝 열쇠가 gar:1', () => {
  for (let sec = 1; sec <= 5; sec++) for (const bright of [true, false]) for (const first of [false, true]) for (let i = 0; i < 40; i++) {
    const seed = seedFor(i, sec);
    const plain = R.make(seed, { sec, bright, first });
    [{ sec, bright, first, gar: 0 }, { sec, bright, first, gar: undefined }, { sec, bright, first, gar: -3 }, { sec, bright, first, gar: NaN }].forEach((o) => assert.equal(J(R.make(seed, o)), J(plain)));
    assert.ok(!('gar' in plain));
    const g = R.make(seed, { sec, bright, first, gar: 1 });
    assert.equal(MKEYS(g).pop(), 'gar'); assert.equal(g.gar, 1);
    assert.deepEqual(MKEYS(g).slice(0, -1), MKEYS(plain));
    assert.ok(Object.isFrozen(g) && Object.isFrozen(g.t) && Object.isFrozen(g.s));
    assert.equal(J(R.make(seed, { sec, bright, first, gar: 5 })), J(g), '0 보다 크면 모두 같은 차고');
  }
  assert.equal(R.TABLE.garB, 2); assert.equal(R.TABLE.garS, 1);
  assert.equal(J(R.TABLE[1]), J({ rough: 0.16, walls: 3, slack: 3, aly: 4, prp: 4 }), 'RV[1..5] 줄은 그대로');
});

test('15b gar 1: B === opt + slack + 2, 지형·표본·opt·order 는 그대로 (17곳 조합 × 판 2000)', () => {
  let n = 0;
  for (let sec = 1; sec <= 5; sec++) for (const bright of [true, false]) for (let i = 0; i < 200; i++) {
    const first = i % 10 === 0, seed = seedFor(i, sec);
    const a = R.make(seed, { sec, bright, first }), g = R.make(seed, { sec, bright, first, gar: 1 });
    assert.equal(g.B, g.opt + g.slack + 2); assert.equal(g.B, a.B + 2);
    assert.equal(J(g.t), J(a.t)); assert.equal(J(g.s), J(a.s)); assert.equal(g.opt, a.opt); assert.equal(g.slack, a.slack); assert.equal(J(g.order), J(a.order));
    assert.equal(g.fb, a.fb); assert.equal(g.seed, a.seed);
    assert.ok(g.B <= (first ? 28 : 33), 'B ' + g.B);
    n++;
  }
  assert.equal(n, 2000);
});

test('15c judge: 별 셋은 opt + 2 까지(차고) / opt + 1 까지(기본), 별 둘은 B 까지', () => {
  const b0 = mk(flat(), [cell(3, 5), cell(1, 3), cell(5, 3)], 0);
  b0.opt = R.solve(b0).opt; b0.B = b0.opt + 3;
  const b1 = Object.assign({}, b0, { B: b0.opt + 5, gar: 1 });
  const best = R.solve(b0).walk, lastS = best.lastIndexOf(b0.s[0].c) > best.lastIndexOf(b0.s[1].c) && best.lastIndexOf(b0.s[0].c) > best.lastIndexOf(b0.s[2].c) ? b0.s[0].c : (best.lastIndexOf(b0.s[1].c) > best.lastIndexOf(b0.s[2].c) ? b0.s[1].c : b0.s[2].c);
  const cut = best.slice(0, best.lastIndexOf(lastS) + 1);
  const detour = (route, n) => { let r = route; for (let i = 0; i < n; i++) { r = r.concat([r[r.length - 1] - 7 < 0 ? r[r.length - 1] + 7 : r[r.length - 1] - 7, r[r.length - 1]]); } return r; };
  // 기본 판: opt+2 는 ★2, opt+4 는 over
  assert.equal(R.judge(b0, detour(cut, 1), {}).stars, 2); assert.equal(R.judge(b0, detour(cut, 2), {}).why, 'over');
  // 차고 판: opt → ★3 · opt+2 → ★3 · opt+4 → ★2 · opt+6 → over
  assert.equal(R.judge(b1, cut, {}).stars, 3);
  const j2 = R.judge(b1, detour(cut, 1), {}); assert.equal(j2.cost, b0.opt + 2); assert.equal(j2.stars, 3);
  const j4 = R.judge(b1, detour(cut, 2), {}); assert.equal(j4.cost, b0.opt + 4); assert.equal(j4.stars, 2);
  assert.equal(R.judge(b1, detour(cut, 3), {}).why, 'over');
  // 자동은 차고가 있어도 별 0
  assert.equal(R.judge(b1, R.autoRoute(b1), { auto: true }).stars, 0);
  // 실제 판 전수(기본 opt+1·차고 opt+2 가 정확한 경계)
  const seen = {};
  for (let i = 0; i < 1500; i++) {
    const sec = 1 + (i % 5), bd = R.make(seedFor(i, sec), { sec, bright: true });
    const g = R.make(seedFor(i, sec), { sec, bright: true, gar: 1 });
    PERMS.forEach((p) => {
      const delta = R.used(bd, tourRoute(bd, p)) - bd.opt, rt = tourRoute(g, p), jj = R.judge(g, rt, {});
      if (delta <= bd.slack + 2) { assert.equal(jj.ok, true); assert.equal(jj.stars, delta <= 2 ? 3 : 2, 'delta ' + delta); } else { assert.equal(jj.ok, false); assert.equal(jj.why, 'over'); }
      const j0 = R.judge(bd, tourRoute(bd, p), {}); if (j0.ok) assert.equal(j0.stars, delta <= 1 ? 3 : 2);
      seen[Math.min(delta, 7)] = (seen[Math.min(delta, 7)] || 0) + 1;
    });
  }
  [0, 1, 2, 3, 4, 5].forEach((dlt) => assert.ok(seen[dlt] > 0, '경계 사례 ' + dlt + ' ' + J(seen)));
});

test('15d 차고 없음 → 있음 → 없음: view·boardFor·practice·go·card 가 같은 판, 캐시가 두 등급을 섞지 않는다', () => {
  const Z = boot(), O = Z.outpostOps.rover;
  const v0 = O.view('m01'); assert.equal(v0.gar, 0); assert.equal(MKEYS(v0).pop(), 'gar'); assert.deepEqual(MKEYS(v0).slice(-2), ['hop', 'gar']);
  assert.ok(!('gar' in v0.board));
  const plain = J(v0.board), cardKeys = J(MKEYS(O.card('m01')));
  setGar(Z, 0);
  const v1 = O.view('m01'); assert.equal(v1.gar, 1); assert.equal(v1.board.gar, 1); assert.equal(v1.board.B, v0.board.B + 2);
  assert.equal(J(O.boardFor('m01', 0)), J(v1.board), 'boardFor');
  assert.equal(O.boardFor('m01', 1).gar, 1); assert.equal(O.boardFor('m01', 2).gar, 1);
  assert.equal(O.practice('m01', 0).board.gar, 1, '연습 판도 같은 등급');
  assert.equal(O.card('m01').play, 'rover'); assert.equal(J(MKEYS(O.card('m01'))), cardKeys);
  const r = O.go('m01', { d: v1.day, k: 0, route: R.solve(v1.board).walk });
  assert.equal(r.ok, true); assert.equal(r.res.B, v1.board.B); assert.equal(r.res.opt, v1.board.opt);
  // 다시 치우면 처음 판 그대로(캐시가 차고 판을 돌려주지 않는다)
  setGar(Z, null);
  const v2 = O.view('m01'); assert.equal(v2.gar, 0); assert.ok(!('gar' in v2.board)); assert.equal(J(O.boardFor('m01', 0)), plain, '슬롯 0 은 처음 판 그대로');
  assert.equal(O.boardFor('m01', 0).B, v0.board.B); assert.ok(!('gar' in O.boardFor('m01', 0)));
  assert.equal(O.practice('m01', 0).board.B, R.make(R.seedPractice(v2.day, 0, 1), { sec: 1, bright: true, first: false }).B);
  // 슬롯 1·2 의 연습 직전: 세 슬롯이 끝나면 view 가 연습 판을 준다 — 차고 유무를 따른다
  withBs(Z, { rv_d: DN0, rv_0: SLOT0({ done: 1, stars: 3, tries: 1 }), rv_1: SLOT0({ done: 1, stars: 3, tries: 1 }), rv_2: SLOT0({ done: 1, stars: 3, tries: 1 }) });
  const p0 = O.view('m01'); assert.equal(p0.practice, true); assert.equal(p0.gar, 0); assert.ok(!('gar' in p0.board));
  setGar(Z, 0);
  const p1 = O.view('m01'); assert.equal(p1.practice, true); assert.equal(p1.gar, 1); assert.equal(p1.board.gar, 1); assert.equal(p1.board.B, p0.board.B + 2);
  assert.equal(J(p1.board), J(O.practice('m01', 0).board), 'view 연습 판 = practice(n=0)');
});

test('15e 차액만: 차고 없는 땅에서 ★2 로 끝낸 슬롯을 차고 있는 땅에서 다시 하면 키트 하나뿐, 반대는 same', () => {
  const f = findDay((b) => b.slack === 3 && !!routeDelta(b, 2));
  const Z = bootDay(f.off), O = Z.outpostOps.rover;
  const rt = routeDelta(f.b, 2);
  const r0 = O.go('m01', { d: f.day, k: 0, route: rt });
  assert.equal(r0.ok, true, J(r0)); assert.equal(r0.res.stars, 2); assert.equal(r0.pay.kit, 0);
  assert.equal(R.unpack(Z.save.get().bs.rv_0).stars, 2);
  setGar(Z, 0);
  const kit0 = Z.save.get().bs.kit | 0;
  const r1 = O.go('m01', { d: f.day, k: 0, route: rt });
  assert.equal(r1.ok, true, J(r1)); assert.equal(r1.same, false); assert.equal(r1.res.stars, 3); assert.equal(r1.res.B, f.b.B + 2);
  assert.deepEqual(r1.pay, { aly: 0, prp: 0, dat: 0, water: 0, food: 0, kit: 1 }, '차액은 키트 하나');
  assert.equal(Z.save.get().bs.kit | 0, kit0 + 1);
  const u = R.unpack(Z.save.get().bs.rv_0); assert.equal(u.stars, 3); assert.equal(u.tries, 2); assert.equal(u.kit, 1);
  // 차고를 치운 뒤 같은 길: ★2 라 새로 낼 것도 별 오름도 없다 → 횟수만 3 으로(tries 2→3) 오르거나 same
  setGar(Z, null);
  const before = J(Z.save.get().bs);
  const r2 = O.go('m01', { d: f.day, k: 0, route: rt });
  assert.equal(r2.ok, true); assert.equal(r2.res.stars, 2); assert.deepEqual(r2.pay, { aly: 0, prp: 0, dat: 0, water: 0, food: 0, kit: 0 });
  assert.equal(R.unpack(Z.save.get().bs.rv_0).stars, 3, '이미 받은 별은 줄지 않는다');
  void before;
});

test('15f 그리는 중 차고 완성 → 더 너그럽게 판정 / 그리는 중 차고 철거 → over, 저장 불변', () => {
  // 완성: 공사 중(doneMs 가 미래)인 차고는 일하지 않는다. 시계가 doneMs 를 넘는 순간부터 판이 바뀐다
  const f = findDay((b) => b.slack === 3 && !!routeDelta(b, 2));
  const Z = bootDay(f.off), O = Z.outpostOps.rover; const rt = routeDelta(f.b, 2);
  setGar(Z, clock + 60000);
  assert.equal(O.view('m01').gar, 0, '공사 중');
  assert.equal(O.view('m01').board.B, f.b.B);
  clock += 60000; Z._setNow(() => clock);
  const v = O.view('m01'); assert.equal(v.gar, 1); assert.equal(v.board.B, f.b.B + 2);
  const r = O.go('m01', { d: f.day, k: 0, route: rt });          // 화면은 ★2 로 알았고 거래는 ★3 으로 판정
  assert.equal(r.ok, true); assert.equal(r.res.stars, 3);
  // 철거: B 를 넘는 길(차고 판에서만 유효)은 over 로 거절되고 저장은 그대로
  const g = findDay((b) => b.slack === 3 && !!routeDelta(b, 4) && R.make(b.seed, { sec: 1, bright: true, first: false, gar: 1 }).B >= b.opt + 5);
  const Z2 = bootDay(g.off), O2 = Z2.outpostOps.rover;
  setGar(Z2, 0);
  const gb = O2.view('m01').board, rt4 = routeDelta(gb, 4);
  assert.equal(gb.gar, 1); assert.equal(R.judge(gb, rt4, {}).ok, true); assert.equal(R.judge(gb, rt4, {}).stars, 2);
  setGar(Z2, null);                                               // 다른 탭에서 치웠다
  const s0 = J(Z2.save.get());
  const r2 = O2.go('m01', { d: g.day, k: 0, route: rt4 });
  assert.equal(r2.ok, false); assert.equal(r2.why, 'over');
  assert.equal(J(Z2.save.get()), s0, '실패하면 저장 불변');
});

test('15g 자동 길은 차고가 있으면 표본을 같거나 더 많이 줍고, 보상은 절반·별 0 그대로', () => {
  let more = 0, n = 800;
  for (let i = 0; i < n; i++) {
    const sec = 1 + (i % 5), a = R.make(seedFor(i, sec), { sec, bright: true }), g = R.make(seedFor(i, sec), { sec, bright: true, gar: 1 });
    const ja = R.judge(a, R.autoRoute(a), { auto: true }), jg = R.judge(g, R.autoRoute(g), { auto: true });
    assert.equal(ja.ok, true); assert.equal(jg.ok, true); assert.ok(jg.got.length >= ja.got.length, 'board ' + i);
    assert.equal(jg.stars, 0); assert.equal(jg.vec.dat, 0); assert.equal(jg.vec.kit, 0); assert.equal(jg.vec.water, 0);
    assert.ok(jg.vec.aly <= Math.floor(g.sec ? R.TABLE[g.sec].aly / 2 : 0) && jg.cost <= g.B);
    if (jg.got.length > ja.got.length) more++;
  }
  assert.ok(more > 0, '자동이 더 줍는 판이 있다: ' + more);
});

test('15h 난이도(차고 판): 사람 모델 p=0/.2/.4 — ★2↑ 와 ★3(opt+2) 비율을 새 범위로 고정(기본 판 10번은 그대로)', () => {
  // 잰 값(2000판 × sec 5 × 밝음/어둠): ★2↑ 99.8~100 / 88.8~92.1 / 73.5~77.8 · ★3 57.2~65.8 / 35.8~39.9 / 21.3~22.1
  const win = { 0: [[98, 100], [54, 69]], 0.2: [[86, 94], [33, 43]], 0.4: [[71, 80], [19, 25]] };
  const n = 2000;
  for (const bright of [true, false]) for (let sec = 1; sec <= 5; sec++) {
    const boards = [];
    for (let i = 0; i < n; i++) boards.push(R.make(R.seedOf(20000 + i, i % 3, sec), { sec, bright, first: false, gar: 1 }));
    for (const p of [0, 0.2, 0.4]) {
      let s2 = 0, s3 = 0;
      boards.forEach((b, i) => { const c = human(b, p, Z0.play.mul(i * 7 + 1)); if (c <= b.B) s2++; if (c <= b.opt + 2) s3++; });
      const q2 = s2 / n * 100, q3 = s3 / n * 100;
      assert.ok(q2 >= win[p][0][0] && q2 <= win[p][0][1], `차고 ★2↑ ${bright ? '밝음' : '어둠'} sec${sec} p${p}: ${q2.toFixed(1)}`);
      assert.ok(q3 >= win[p][1][0] && q3 <= win[p][1][1], `차고 ★3 ${bright ? '밝음' : '어둠'} sec${sec} p${p}: ${q3.toFixed(1)}`);
    }
  }
});
