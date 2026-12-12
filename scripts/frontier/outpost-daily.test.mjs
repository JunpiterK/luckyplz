// outpost-daily.test.mjs - 오늘의 지층(Daily Strata) 규칙·저장 시험. 화면 없이 SZFO.daily 와 SZF.outpostOps.daily 만 본다.
// 실행: node --test scripts/frontier/outpost-daily.test.mjs        (원천: docs/spacez_frontier/OUTPOST_PLAY.md 8.A 12절 + 3절 보상 + 6.1절)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = (n) => path.join(here, 'src', n);
const H = 3600000, DAY = 86400000;
const J = (x) => JSON.stringify(x);
const D0 = 20799;                                   // 2026-12-12 UTC (토)
const T0 = D0 * DAY + 12 * H;                       // 그날 정오
const DYKEYS = ['dyd', 'dyn', 'dys', 'dyb', 'dym', 'dyq', 'dyf'];

/* ───────── 읽어 오기 (outpost-play.test.mjs 와 같은 방식) ───────── */
function loadHub(opts = {}) {
  delete globalThis.SZF; delete globalThis.SZFO; delete globalThis.SZF_SCN;
  const run = (name) => vm.runInThisContext(readFileSync(SRC(name), 'utf8'), { filename: SRC(name) });
  run('10-core.js'); run('20-data.js');
  if (opts.outpost !== false) { run('22-outpostdata.js'); run('36-outpostrules.js'); run('37-outpostops.js'); run('38-opdaily-logic.js'); }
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
const setBs = (Z, o) => Z.save.commit((s) => { s.bs = Object.assign({}, s.bs, o); });

// 규칙만 필요한 시험은 한 번만 읽는다
loadHub();
const Z0 = globalThis.SZFO;
const D = Z0.daily;
const SZ0 = globalThis.SZF;

/* ───────── 도구: 2년치·연습판을 한 번만 만들고 시간을 잰다 ───────── */
const lcg = (seed) => { let a = seed >>> 0; return () => { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; return a / 4294967296; }; };
const tierOf = (day) => D.tier(D.dowOf(day));
let _two = null;
function twoYears() {
  if (_two) return _two;
  const list = [], ms = [];
  for (let day = D0; day < D0 + 730; day++) {
    const t0 = performance.now();
    const p = D.make(D.seedOf(day), tierOf(day));
    ms.push(performance.now() - t0);
    list.push({ day, p, t: tierOf(day) });
  }
  _two = { list, ms };
  return _two;
}
let _prac = null;
function practice() {
  if (_prac) return _prac;
  const list = [], ms = [];
  for (let dow = 0; dow < 7; dow++) {
    const day = D0 + ((dow + 1) % 7);                        // 그 요일이 되는 날 하나(D0 는 토=6 → +1 이 일=0)
    assert.equal(D.dowOf(day), dow);
    for (let k = 0; k < 200; k++) {
      const t0 = performance.now();
      const p = D.make(D.seedPractice(day, k), D.tier(dow));
      ms.push(performance.now() - t0);
      list.push({ day, dow, k, p, t: D.tier(dow) });
    }
  }
  const tut = D.make(D.seedTutorial(), D.tierTutorial());
  _prac = { list, ms, tut };
  return _prac;
}

// 풀이기와 무관한 백트래킹: 줄(행)별 마스크 → 해의 개수(최대 limit 개까지)
function countSolutions(p, limit = 2) {
  const { w, h, rc, cc, rev } = p;
  const mustGem = Array.from({ length: h }, () => 0), mustRock = Array.from({ length: h }, () => 0);
  rev.forEach(([x, y, v]) => { if (v === 1) mustGem[y] |= 1 << x; else mustRock[y] |= 1 << x; });
  const masks = [];
  for (let m = 0; m < (1 << w); m++) if ((m & (m << 1)) === 0) masks.push(m);
  const pop = (m) => { let c = 0; while (m) { c += m & 1; m >>= 1; } return c; };
  let found = 0;
  const colLeft = cc.slice();
  const rec = (y, prev) => {
    if (found >= limit) return;
    if (y === h) { if (colLeft.every((v) => v === 0)) found++; return; }
    for (const m of masks) {
      if (pop(m) !== rc[y]) continue;
      if ((m & mustGem[y]) !== mustGem[y] || (m & mustRock[y]) !== 0) continue;
      if (m & (prev | (prev << 1) | (prev >> 1))) continue;
      let ok = true;
      for (let x = 0; x < w; x++) if ((m >> x) & 1) { if (colLeft[x] <= 0) ok = false; }
      if (!ok) continue;
      for (let x = 0; x < w; x++) if ((m >> x) & 1) colLeft[x]--;
      rec(y + 1, m);
      for (let x = 0; x < w; x++) if ((m >> x) & 1) colLeft[x]++;
    }
  };
  rec(0, 0);
  return found;
}
function checkPuzzle(p, t, label) {
  assert.equal(p.w, t.w, label); assert.equal(p.h, t.h, label); assert.equal(p.k, t.k, label);
  assert.equal(p.gems.length, p.k, label);
  assert.equal(p.relax, 0, label + ' relax'); assert.equal(p.down, 0, label + ' down'); assert.equal(p.lv, t.lv, label + ' lv');
  // 정렬(y, x 오름차순)·판 안·서로 안 닿음
  for (let i = 0; i < p.gems.length; i++) {
    const [x, y] = p.gems[i];
    assert.ok(x >= 0 && y >= 0 && x < p.w && y < p.h, label);
    if (i) { const [px, py] = p.gems[i - 1]; assert.ok(py < y || (py === y && px < x), label + ' order'); }
    for (let j = i + 1; j < p.gems.length; j++) assert.ok(Math.max(Math.abs(p.gems[j][0] - x), Math.abs(p.gems[j][1] - y)) > 1, label + ' touch');
  }
  const rc = Array(p.h).fill(0), cc = Array(p.w).fill(0);
  p.gems.forEach(([x, y]) => { rc[y]++; cc[x]++; });
  assert.deepEqual(p.rc, rc, label); assert.deepEqual(p.cc, cc, label);
  const gs = new Set(p.gems.map(([x, y]) => x + ',' + y));
  assert.ok(p.rev.length >= 1, label + ' rev');
  p.rev.forEach(([x, y, v]) => { assert.equal(v, gs.has(x + ',' + y) ? 1 : 2, label + ' rev value'); });
  const taps = p.k - p.rev.filter((e) => e[2] === 1).length;
  assert.ok(taps >= t.minTap, label + ' taps ' + taps + ' < ' + t.minTap);
}

/* ═════════ 1 ═════════ */
test('1 determinism-golden: 같은 날·같은 tier 는 두 번 만들어도 같고, 14일 스냅샷이 고정이다', () => {
  const sig = (p) => Z0.play.fnv(J({ g: p.gems, rc: p.rc, cc: p.cc, rev: p.rev }));
  const snap = [];
  for (let day = D0; day < D0 + 14; day++) {
    const a = D.make(D.seedOf(day), tierOf(day)), b = D.make(D.seedOf(day), tierOf(day));
    assert.equal(J(a), J(b), 'day ' + day);
    snap.push(sig(a));
  }
  // 난수를 쓰는 순서나 풀이기·표가 바뀌면 전 세계 판이 바뀐다. 의도한 변경이면 이 목록을 새로 찍는다
  assert.deepEqual(snap, GOLDEN, '실제: ' + J(snap));
  // 첫 날(토, 6×6 k7 lv3)은 좌표까지 눈으로 고정
  const p0 = D.make(D.seedOf(D0), tierOf(D0));
  assert.equal(J(p0.gems), GOLD0_GEMS, '실제: ' + J(p0.gems));
  assert.equal(D.seedOf(D0), Z0.play.fnv('daily|20799|v1'));
});
const GOLDEN = [3150239273, 2126295934, 1978360569, 3084359826, 3221640072, 2585901546, 1417630956, 1606731292, 2462419366, 2996894110, 486771273, 3584682142, 1515360411, 2752306588];
const GOLD0_GEMS = '[[0,0],[4,0],[1,3],[5,3],[3,4],[0,5],[5,5]]';

/* ═════════ 2 ═════════ */
test('2 two-years-all-solvable: 730일 전부 make 성공, 같은 성질(relax 0·down 0·닿지 않음·rc/cc·rev≥1·taps≥minTap)', () => {
  const { list } = twoYears();
  assert.equal(list.length, 730);
  list.forEach(({ day, p, t }) => checkPuzzle(p, t, 'day ' + day));
});

/* ═════════ 3 ═════════ */
test('3 unique-bruteforce: 풀이기와 무관한 백트래킹으로 센 해가 정확히 1개', () => {
  const { list } = twoYears();
  list.forEach(({ day, p }) => assert.equal(countSolutions(p, 2), 1, 'day ' + day));
  // 검사기 자신의 검증: 코어 샘플을 지우면 해가 여러 개인 판이 실제로 있어야 한다
  let multi = 0;
  list.slice(0, 60).forEach(({ p }) => { if (countSolutions(Object.assign({}, p, { rev: [] }), 2) > 1) multi++; });
  assert.ok(multi > 0, '검사기가 여러 해를 세지 못한다');
});

/* ═════════ 4 ═════════ */
test('4 tier-requires-level: lv 로는 풀리고 lv-1 로는 안 풀린다(lv≥2), lv1 판은 lv1 로 풀린다', () => {
  const { list } = twoYears();
  let lv2 = 0, lv3 = 0;
  list.forEach(({ day, p }) => {
    assert.equal(D._solve(p, p.lv), true, 'day ' + day + ' solve lv');
    if (p.lv >= 2) assert.equal(D._solve(p, p.lv - 1), false, 'day ' + day + ' lv-1 로 풀림');
    if (p.lv === 2) lv2++; if (p.lv === 3) lv3++;
  });
  assert.ok(lv2 > 100 && lv3 > 50, 'lv2·lv3 판이 충분히 있다 ' + lv2 + '/' + lv3);
});

/* ═════════ 5 ═════════ */
test('5 practice-seeds: 요일마다 연습 k=0..199 와 튜토리얼 판이 2~4 와 같은 성질', () => {
  const { list, tut } = practice();
  assert.equal(list.length, 1400);
  list.forEach(({ dow, k, p, t }) => {
    checkPuzzle(p, t, 'dow ' + dow + ' k ' + k);
    assert.equal(D._solve(p, p.lv), true);
    if (p.lv >= 2) assert.equal(D._solve(p, p.lv - 1), false, 'dow ' + dow + ' k ' + k);
    if (k < 25) assert.equal(countSolutions(p, 2), 1, 'dow ' + dow + ' k ' + k);
  });
  // 연습판은 오늘 판과 다른 판(순서 암기 방지) — 요일마다 k 가 다르면 판이 다르다
  for (let dow = 0; dow < 7; dow++) {
    const sigs = new Set(list.filter((e) => e.dow === dow).map((e) => J(e.p.gems)));
    assert.ok(sigs.size > 100, 'dow ' + dow + ' 서로 다른 판 ' + sigs.size);
  }
  const tt = D.tierTutorial();
  checkPuzzle(tut, tt, 'tutorial');
  assert.equal(D._solve(tut, 1), true); assert.equal(countSolutions(tut, 2), 1);
  assert.equal(tut.lv, 1);
});

/* ═════════ 6 ═════════ */
test('6 gen-time: 최악 ≤ 250ms, 평균 ≤ 60ms (2·5 의 전수)', () => {
  const all = twoYears().ms.concat(practice().ms);
  const worst = Math.max(...all), mean = all.reduce((a, b) => a + b, 0) / all.length;
  console.log('  gen-time: n=' + all.length + ' mean=' + mean.toFixed(2) + 'ms worst=' + worst.toFixed(1) + 'ms');
  assert.ok(worst <= 250, 'worst ' + worst);
  assert.ok(mean <= 60, 'mean ' + mean);
});

/* ═════════ 7 ═════════ */
test('7 dow-table: dowOf(20799)==6, 7일 연속 tier 가 표와 같고, UTC 경계에서 일수가 바뀐다', () => {
  assert.equal(D.dowOf(20799), 6);
  assert.equal(D.dayOf(Date.UTC(2026, 11, 12, 23, 59, 59, 999)), 20799);
  assert.equal(D.dayOf(Date.UTC(2026, 11, 13, 0, 0, 0, 0)), 20800);
  assert.equal(D.dayOf(-1), -1); assert.equal(D.dayOf(NaN), -1);
  assert.equal(D.dayOf, Z0.play.dayOf);
  const T = { 1: [6, 6, 5, 1, 4, 1, 0, 1], 2: [6, 6, 6, 1, 5, 1, 0, 2], 3: [5, 6, 5, 2, 4, 1, 0, 2], 4: [6, 6, 6, 2, 5, 1, 3, 3], 5: [6, 6, 7, 2, 5, 2, 3, 3], 6: [6, 6, 7, 3, 5, 2, 6, 5], 0: [6, 7, 8, 2, 6, 2, 6, 4] };
  for (let i = 0; i < 7; i++) {
    const day = D0 + i, dow = D.dowOf(day);
    const t = D.tier(dow), e = T[dow];
    assert.deepEqual([t.w, t.h, t.k, t.lv, t.minTap, t.g2, t.bonus, t.pips], e, 'dow ' + dow);
    assert.equal(t.minRev, 1);
  }
  assert.equal(D.numOf(20799), 1); assert.equal(D.numOf(20800), 2); assert.equal(D.numOf(100), 1);
  assert.deepEqual(D.tierTutorial(), { w: 5, h: 5, k: 4, lv: 1, minRev: 1, minTap: 3, g2: 1, bonus: 0, pips: 1 });
  assert.notEqual(D.seedOf(20799), D.seedOf(20800)); assert.notEqual(D.seedPractice(20799, 0), D.seedPractice(20799, 1));
});

/* ═════════ 8 ═════════ */
test('8 next-always-valid: 진실 일관 중간 상태에서 next 의 값이 진실이고, 끝까지 가며 null 은 끝났을 때뿐', () => {
  const { list } = twoYears();
  const r = lcg(777);
  let checked = 0;
  for (let e = 0; e < list.length; e += 3) {
    const { p } = list[e];
    const truth = new Set(p.gems.map(([x, y]) => x + ',' + y));
    for (let trial = 0; trial < 3; trial++) {
      const m = Math.floor(r() * (p.k + 4));
      const cells = []; for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) cells.push([x, y]);
      for (let i = cells.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [cells[i], cells[j]] = [cells[j], cells[i]]; }
      const dug = cells.slice(0, m);
      let steps = 0;
      for (;;) {
        const st = D.state(p, dug);
        const nx = D.next(p, st);
        if (st.done) { assert.equal(nx, null, '끝났으면 null'); break; }
        assert.ok(nx, '끝나지 않았는데 null (day ' + list[e].day + ')');
        assert.equal(st.g[nx.y][nx.x], 0, '이미 열린 칸');
        assert.equal(nx.v, truth.has(nx.x + ',' + nx.y) ? 1 : 2, '진실과 다른 값');
        assert.ok(['line', 'cap', 'look'].includes(nx.rule));
        if (nx.rule === 'look') assert.deepEqual(nx.lines, []);
        else assert.ok(nx.lines.length >= 1 && ['r', 'c'].includes(nx.lines[0][0]));
        dug.push([nx.x, nx.y]);
        assert.ok(++steps <= p.w * p.h, '칸 수 안에 끝나야 한다');
      }
      checked++;
    }
  }
  assert.ok(checked > 700);
});

/* ═════════ 9 ═════════ */
test('9 script-consistency: script 의 마지막 상태가 정답 판이고 각 단계가 그 시점 풀이기에서 유효하다', () => {
  const { list } = twoYears();
  const levels = { line: 0, cap: 0, look: 0 };
  for (let e = 0; e < list.length; e += 2) {
    const { day, p } = list[e];
    const truth = new Set(p.gems.map(([x, y]) => x + ',' + y));
    const sc = D.script(p);
    assert.ok(sc.length >= 1 && sc.length <= p.w * p.h, 'day ' + day);
    const dug = [];
    sc.forEach((s, i) => {
      const st = D.state(p, dug);
      assert.equal(st.g[s.y][s.x], 0, 'day ' + day + ' step ' + i + ' 이미 열림');
      assert.equal(s.v, truth.has(s.x + ',' + s.y) ? 1 : 2);
      assert.deepEqual(D.next(p, st), s, 'day ' + day + ' step ' + i + ' 가 그 시점의 next 와 다름');
      if (s.rule === 'cap') assert.ok(p.lv >= 2, 'cap 은 lv2 이상 판에서만');
      if (s.rule === 'look') assert.equal(p.lv, 3, 'look 은 lv3 판에서만');
      levels[s.rule]++;
      dug.push([s.x, s.y]);
    });
    const fin = D.state(p, dug);
    assert.equal(fin.done, true);
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) assert.equal(fin.g[y][x], truth.has(x + ',' + y) ? 1 : 2, 'day ' + day + ' ' + x + ',' + y);
  }
  assert.ok(levels.line > 0 && levels.cap > 0 && levels.look > 0, '세 규칙이 모두 쓰인다 ' + J(levels));
});

/* ═════════ 10 ═════════ */
test('10 grade-reward: 별 판정과 보상 표 전체', () => {
  // 별: 3 = guess 0 & hintCell 0, 2 = guess+hintCell <= g2, 1 = 나머지, 자동은 항상 1
  assert.equal(D.grade({ guess: 0, hintCell: 0, g2: 1 }), 3);
  assert.equal(D.grade({ guess: 1, hintCell: 0, g2: 1 }), 2);
  assert.equal(D.grade({ guess: 0, hintCell: 1, g2: 1 }), 2);
  assert.equal(D.grade({ guess: 1, hintCell: 1, g2: 1 }), 1);
  assert.equal(D.grade({ guess: 3, hintCell: 0, g2: 3 }), 2); assert.equal(D.grade({ guess: 4, hintCell: 0, g2: 3 }), 1);
  assert.equal(D.grade({ guess: 0, hintCell: 0, g2: 3, auto: true }), 1);
  assert.equal(D.grade({ guess: 'x', hintCell: -5, g2: 2 }), 3, '쓰레기 숫자는 0');
  assert.equal(D.grade({ guess: 1e9, hintCell: 0, g2: 2 }), 1);
  // 보상 (bonus 는 별 2 이상에서만, 자료는 별 3 에서만)
  const R = (stars, auto, bonus, n, free, kit) => D.reward(stars, auto, bonus, n, free, kit);
  assert.deepEqual(R(1, true, 6, 1, true, 0), { aly: 6, dat: 0, kit: 0, aly2: 0 }, '자동은 보너스 없음');
  assert.deepEqual(R(1, false, 6, 1, true, 0), { aly: 8, dat: 0, kit: 0, aly2: 0 }, '별 1 은 보너스 없음');
  [0, 3, 6].forEach((b) => {
    assert.deepEqual(R(2, false, b, 1, true, 0), { aly: 12 + b, dat: 0, kit: 0, aly2: 0 });
    assert.deepEqual(R(3, false, b, 1, true, 0), { aly: 16 + b, dat: 1, kit: 0, aly2: 0 });
  });
  assert.equal(R(3, false, 6, 1, true, 0).aly, 22, '하루 최대 합금 22');
  // 7번째 날(누적 7의 배수): 키트, 막히면(문·재고 6) 합금 +20
  assert.deepEqual(R(3, false, 6, 7, true, 2), { aly: 22, dat: 1, kit: 1, aly2: 0 });
  assert.deepEqual(R(1, false, 0, 14, true, 5), { aly: 8, dat: 0, kit: 1, aly2: 0 }, '재고 5 는 아직 준다');
  assert.deepEqual(R(1, false, 0, 14, false, 0), { aly: 8, dat: 0, kit: 0, aly2: 20 }, '하루 키트 문이 막힘');
  assert.deepEqual(R(1, false, 0, 7, true, 6), { aly: 8, dat: 0, kit: 0, aly2: 20 }, '재고 6');
  assert.deepEqual(R(1, true, 0, 21, true, 0), { aly: 6, dat: 0, kit: 1, aly2: 0 }, '자동도 7번째 날 키트');
  assert.equal(R(1, false, 0, 6, true, 0).kit, 0); assert.equal(R(1, false, 0, 8, true, 0).kit, 0); assert.equal(R(1, false, 0, 0, true, 0).kit, 0);
  assert.equal(D.TABLE.reward.tut, 8);
});

/* ───────── 저장 거래 도구 ───────── */
const found = (p) => D.foundOf(p.gems);
const todayP = () => D.puzzle('daily', Math.floor(clock / DAY));
const fin = (Z, extra) => Z.outpostOps.daily.finish(Object.assign({ mode: 'daily', day: Math.floor(clock / DAY), guess: 0, hintCell: 0, found: found(todayP()) }, extra || {}));

/* ═════════ 11 ═════════ */
test('11 finish-once-per-day: 같은 날 두 번째는 rewarded:false 이고 저장 불변, 새로고침(다시 읽기)도 마찬가지', () => {
  const { Z, st } = boot();
  setBs(Z, { dyf: 1 });
  const a0 = Z.save.get().res.aly, d0 = Z.save.get().res.dat;
  const r1 = fin(Z);
  assert.equal(r1.ok, true); assert.equal(r1.rewarded, true); assert.equal(r1.stars, 3);
  assert.equal(r1.aly, 22); assert.equal(r1.dat, 1);                              // 토요일 별 3 = 16 + 6
  assert.equal(Z.save.get().res.aly, a0 + 22); assert.equal(Z.save.get().res.dat, d0 + 1);
  const raw = st.get('szf_save'), rev = Z.save.get().rev;
  const r2 = fin(Z);
  assert.equal(r2.ok, true); assert.equal(r2.rewarded, false); assert.equal(r2.why, 'claimed');
  assert.equal(st.get('szf_save'), raw); assert.equal(Z.save.get().rev, rev, 'commit 도 없다');
  // 다시 읽기
  const { Z: Z2 } = boot({}, st);
  const r3 = fin(Z2);
  assert.equal(r3.rewarded, false); assert.equal(r3.why, 'claimed');
  assert.equal(st.get('szf_save'), raw);
  // 자동 풀이도 보상 기회를 쓴다
  const { Z: Z3 } = boot(); setBs(Z3, { dyf: 1 });
  const r4 = fin(Z3, { auto: true });
  assert.equal(r4.rewarded, true); assert.equal(r4.aly, 6); assert.equal(r4.stars, 1); assert.equal(r4.dat, 0);
  assert.equal(fin(Z3).rewarded, false);
});

/* ═════════ 12 ═════════ */
test('12 clock-rules: 시계가 거꾸로 가거나 건너뛸 때의 마스크·연속·유예 규칙', () => {
  const at = (day) => ({ bs: null, now: day * DAY + 5 * H });
  const run = (bs, nowDay, rDay) => {
    const bs0 = Object.assign(Z0.emptyBs(), { dyf: 1 }, bs);
    const p = D.puzzle('daily', rDay);
    return { bs0, r: D.finish({ bs: bs0, now: at(nowDay).now }, { mode: 'daily', day: rDay, guess: 0, hintCell: 0, found: found(p) }) };
  };
  // (a) day < dyd, 그 날 비트 0 → 보상, 연속·최고·dyd 는 그대로. 비트 1 → 불변
  let { bs0, r } = run({ dyd: 20800, dym: 1, dyn: 5, dys: 3, dyb: 3 }, 20799, 20799);
  assert.equal(r.rewarded, true);
  assert.equal(r.bs.dyd, 20800); assert.equal(r.bs.dys, 3); assert.equal(r.bs.dyb, 3); assert.equal(r.bs.dyn, 6); assert.equal(r.bs.dym, 3);
  ({ bs0, r } = run({ dyd: 20800, dym: 3, dyn: 5, dys: 3, dyb: 3 }, 20799, 20799));
  assert.equal(r.rewarded, false); assert.equal(r.why, 'claimed'); assert.equal(r.bs, bs0, '한 바이트도 안 바뀐다(같은 객체)');
  // (b) 하루 건너뜀 → dys=1 로 새로 시작, dyn·dyb 는 줄지 않는다
  ({ r } = run({ dyd: 20797, dym: 7, dyn: 9, dys: 6, dyb: 8 }, 20799, 20799));
  assert.equal(r.rewarded, true); assert.equal(r.bs.dys, 1); assert.equal(r.bs.dyn, 10); assert.equal(r.bs.dyb, 8); assert.equal(r.bs.dyd, 20799);
  assert.equal(r.bs.dym, ((7 << 2) | 1) >>> 0);
  // 바로 다음 날은 연속 +1
  ({ r } = run({ dyd: 20798, dym: 1, dyn: 4, dys: 4, dyb: 4 }, 20799, 20799));
  assert.equal(r.bs.dys, 5); assert.equal(r.bs.dyb, 5); assert.equal(r.bs.dym, 3);
  // 처음(dyd 0)은 연속 1
  ({ r } = run({}, 20799, 20799));
  assert.equal(r.bs.dys, 1); assert.equal(r.bs.dyn, 1); assert.equal(r.bs.dym, 1); assert.equal(r.bs.dyq, 3);
  // (c) gap >= 32 → dym = 1
  ({ r } = run({ dyd: 20700, dym: 0xffffffff, dyn: 30, dys: 20, dyb: 20 }, 20799, 20799));
  assert.equal(r.bs.dym, 1); assert.equal(r.bs.dys, 1); assert.equal(r.bs.dyn, 31); assert.equal(r.bs.dyb, 20);
  // (d) dyd 가 오늘보다 31일 넘게 앞(시계가 앞섰다 바로잡힘): dyd 를 '오늘+30'으로 당기고 마스크를 그만큼 민다. 연속은 그대로, 오늘은 잠기지 않고 어제(비트 31)는 닫힌다
  ({ bs0, r } = run({ dyd: 20832, dym: 0x0f0f0f0f, dyn: 40, dys: 12, dyb: 15 }, 20799, 20799));   // 33 앞 → 3 만큼 민다
  assert.equal(r.rewarded, true); assert.equal(r.bs.dyd, 20829); assert.equal(r.bs.dys, 12); assert.equal(r.bs.dyb, 15); assert.equal(r.bs.dyn, 41);
  assert.equal(r.bs.dym, ((0x0f0f0f0f >>> 3) | (1 << 30) | 0x80000000) >>> 0, '기억 안의 받은 날은 그대로(3칸 밀림) + 오늘 비트 + 어제 닫힘(비트 31)');
  assert.equal(bs0.dyd, 20832, '입력은 안 바뀐다');
  ({ bs0, r } = run({ dyd: 20832, dym: ((1 << 31) >>> 0) + 1, dyn: 40, dys: 12, dyb: 15 }, 20800, 20801));  // 미래 날 판은 그대로 old
  assert.equal(r.why, 'old');
  // 밀린 뒤에도 기억 안에 있던 날은 받은 날: dyd 20832, 20802 를 받아 둠(비트 30) → 오늘 20800 에서 보면 dyd' 20830, 비트 28
  assert.equal(D.claimed({ dyd: 20832, dym: (1 << 30) >>> 0 }, 20802, 20800), true);
  assert.equal(D.claimed({ dyd: 20832, dym: (1 << 30) >>> 0 }, 20800, 20800), false, '오늘은 기억 밖 → 받을 수 있다(잠기지 않는다)');
  assert.equal(D.claimed({ dyd: 20799 + 400, dym: 0xffffffff }, 20799, 20799), false, '1년 앞선 기기도 잠기지 않는다');
  assert.equal(D.claimed({ dyd: 20799 + 400, dym: 0 }, 20798, 20799), true, '당겨진 기기의 어제는 받은 날로 친다(유예 하루를 잃는다)');
  ({ bs0, r } = run({ dyd: 20799 + 400, dym: 0xffffffff, dyn: 40, dys: 12, dyb: 15 }, 20799, 20798));   // 어제 판은 거절, 저장 불변
  assert.equal(r.rewarded, false); assert.equal(r.why, 'claimed'); assert.equal(r.bs, bs0);
  ({ r } = run({ dyd: 20799 + 400, dym: 0xffffffff, dyn: 40, dys: 12, dyb: 15 }, 20799, 20799));        // 오늘 판은 받는다(음수·넘침 시프트 없음)
  assert.equal(r.rewarded, true); assert.equal(r.bs.dyd, 20829); assert.equal(r.bs.dym, 0xc0000000);
  // 딱 31일 앞선 기기(당기지 않음)도 어제는 기억 밖이라 받은 날 — 당겨진 기기와 같다
  assert.equal(D.claimed({ dyd: 20830, dym: 1 }, 20798, 20799), true); assert.equal(D.claimed({ dyd: 20830, dym: 1 }, 20799, 20799), false);
  ({ r } = run({ dyd: 20830, dym: 0x0f0f0f0f, dyn: 40, dys: 12, dyb: 15 }, 20799, 20799));   // 정확히 31 앞: 마스크 안(비트 31 = 0) → 받을 수 있고 연속 유지
  assert.equal(r.rewarded, true); assert.equal(r.bs.dyd, 20830); assert.equal(r.bs.dys, 12); assert.equal(r.bs.dyn, 41); assert.equal(r.bs.dyb, 15); assert.equal(r.bs.dym, (0x0f0f0f0f | 0x80000000) >>> 0);
  ({ r } = run({ dyd: 20829, dym: 1, dyn: 40, dys: 12, dyb: 15 }, 20799, 20799));            // 30 앞: 마스크(비트 30)
  assert.equal(r.rewarded, true); assert.equal(r.bs.dyd, 20829); assert.equal(r.bs.dys, 12); assert.equal(r.bs.dym, (1 | (1 << 30)) >>> 0);
  // (e) 자정 유예: r.day == today-1 이고 안 받았으면 보상, 그 이전 날은 연습, 하루에 합쳐 2회까지
  ({ r } = run({}, 20800, 20799));
  assert.equal(r.rewarded, true); assert.equal(r.bs.dyd, 20799);
  ({ r } = run({}, 20800, 20798));
  assert.equal(r.rewarded, false); assert.equal(r.why, 'old');
  ({ r } = run({}, 20799, 20800));                                                         // 미래 날 판
  assert.equal(r.rewarded, false); assert.equal(r.why, 'old');
  const { Z } = boot(); setBs(Z, { dyf: 1 });
  clock = 20800 * DAY + 3 * H;                                                              // 오늘 = 20800
  const y = (extra) => Z.outpostOps.daily.finish(Object.assign({ mode: 'daily', day: 20799, guess: 0, hintCell: 0, found: found(D.puzzle('daily', 20799)) }, extra));
  const t = (extra) => Z.outpostOps.daily.finish(Object.assign({ mode: 'daily', day: 20800, guess: 0, hintCell: 0, found: found(D.puzzle('daily', 20800)) }, extra));
  const a0 = Z.save.get().res.aly;
  assert.equal(y().rewarded, true); assert.equal(t().rewarded, true);                       // 어제분 + 오늘분 = 2회
  assert.equal(y().rewarded, false); assert.equal(t().rewarded, false);
  assert.equal(Z.save.get().bs.dyn, 2); assert.equal(Z.save.get().bs.dys, 2);
  assert.equal(Z.save.get().res.aly - a0, 22 + 22, '토 22 + 일 16+6(별 3)');
  const old = Z.outpostOps.daily.finish({ mode: 'daily', day: 20798, found: found(D.puzzle('daily', 20798)) });
  assert.equal(old.rewarded, false); assert.equal(old.why, 'old');
  // 시계가 음수·NaN 이면 day 로 실패하고 저장 불변
  clock = T0;
  assert.equal(D.finish({ bs: Z0.emptyBs(), now: -5 }, { mode: 'daily', day: 1 }).why, 'day');
});

/* ═════════ 13 ═════════ */
test('13 finish-found-check: found 가 gems 와 다르면 {ok:false} 이고 저장 불변', () => {
  const { Z, st } = boot(); setBs(Z, { dyf: 1 });
  const raw = st.get('szf_save'), rev = Z.save.get().rev;
  const p = todayP();
  const bad = [
    '', 'x', '1,2;3,4', found(p).split(';').slice(1).join(';'),
    found(p) + ';0,0', J(p.gems), '99,99;1,1',
    D.foundOf(p.gems.map(([x, y]) => [x, (y + 1) % p.h]))
  ];
  bad.forEach((f) => {
    const r = fin(Z, { found: f });
    assert.equal(r.ok, false, String(f)); assert.equal(r.why, 'none'); assert.equal(r.rewarded, false);
  });
  assert.equal(fin(Z, { found: undefined }).ok, false); assert.equal(fin(Z, { found: 5 }).ok, false);
  assert.equal(st.get('szf_save'), raw); assert.equal(Z.save.get().rev, rev);
  // 순서가 달라도(정렬) 같은 집합이면 인정, 클라이언트가 보낸 별·보상은 읽지 않는다
  const shuffled = p.gems.slice().reverse().map(([x, y]) => x + ',' + y).join(';');
  const r = fin(Z, { found: shuffled, stars: 3, aly: 9999, guess: 9, hintCell: 0 });
  assert.equal(r.ok, true); assert.equal(r.rewarded, true); assert.equal(r.stars, 1); assert.equal(r.aly, 8);
});

/* ═════════ 14 ═════════ */
test('14 palette-contrast: 결정 외곽선과 5개 팔레트의 g·r 명암비 ≥ 3:1', () => {
  const lum = (hex) => {
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const ratio = (a, b) => { const A = lum(a), B = lum(b); return (Math.max(A, B) + 0.05) / (Math.min(A, B) + 0.05); };
  const PAL = SZ0.outpostData.PALETTES;
  assert.deepEqual(Object.keys(PAL).sort(), ['dark', 'ember', 'ice', 'mars', 'moon']);
  Object.keys(PAL).forEach((k) => ['g', 'r'].forEach((c) => {
    const q = ratio(D.TABLE.outline, PAL[k][c]);
    assert.ok(q >= 3, k + '.' + c + ' ' + q.toFixed(2));
  }));
});

/* ═════════ 15 ═════════ */
test('15 ops-commit-shape: finish 는 commit 한 번이고 res.aly/dat·bs.kit·pk_d·dy* 만 바뀐다, b 는 바이트 불변', () => {
  const { Z } = boot();
  Z.save.commit((s) => { s.col = [{ id: 'm01', b: 'ice', lv: 2 }]; s.claim = clock; });
  assert.equal(Z.outpostOps.ensure('m01').ok, true);
  setBs(Z, { dyf: 1, dyn: 6, dyd: 20798, dym: 1, dys: 1, dyb: 1 });                            // 이번이 7번째 날 → 키트
  const s0 = JSON.parse(J(Z.save.get())), ev = [];
  Z.on('outpost', (e) => ev.push(e));
  const r = fin(Z);
  assert.equal(r.ok, true); assert.equal(r.rewarded, true); assert.equal(r.kit, 1);
  const s1 = JSON.parse(J(Z.save.get()));
  assert.equal(s1.rev, s0.rev + 1, 'commit 한 번');
  assert.equal(J(s1.bs.b), J(s0.bs.b), '개척지 b 바이트 불변');
  assert.equal(s1.bs.tut, s0.bs.tut);
  const changed = (a, b, pre) => Object.keys(Object.assign({}, a, b)).filter((k) => J(a[k]) !== J(b[k])).map((k) => pre + k);
  const diffBs = changed(s0.bs, s1.bs, 'bs.').sort();
  assert.deepEqual(diffBs, ['bs.dyb', 'bs.dyd', 'bs.dym', 'bs.dyn', 'bs.dyq', 'bs.dys', 'bs.kit', 'bs.pk_d']);
  const diffRes = changed(s0.res, s1.res, 'res.').sort();
  assert.deepEqual(diffRes, ['res.aly', 'res.dat']);
  assert.equal(s1.res.aly - s0.res.aly, 22); assert.equal(s1.res.dat - s0.res.dat, 1);
  assert.equal(s1.bs.kit, Math.min(6, (s0.bs.kit | 0) + 1)); assert.equal(s1.bs.pk_d, D0);
  const top = changed(s0, s1, '').filter((k) => !['rev', 'bs', 'res', 'savedAt', 'at', 't', 'ts'].includes(k));
  assert.deepEqual(top, [], '다른 최상위 칸은 안 바뀐다: ' + top);
  assert.deepEqual(ev, [{ id: null, kind: 'daily' }], '이벤트 한 번');
  // 연습·이미 받음·실패는 이벤트도 없다
  fin(Z); fin(Z, { found: 'x' }); Z.outpostOps.daily.finish({ mode: 'practice', guess: 0 });
  assert.equal(ev.length, 1);
});

/* ═════════ 16 ═════════ */
test('16 sanitize-dy: 쓰레기 → 기본값, 모르는 키 보존, dys≤dyb≤dyn, dym uint32, 그리고 finish 가 낳는 bs 는 sanitize 에 안 깎인다', () => {
  const S = (o) => Z0.sanitize(o);
  const junk = ['x', [], {}, null, NaN, -4, 1.5, 1e15];
  DYKEYS.forEach((k) => junk.forEach((v) => {
    const o = S({ v: 1, [k]: v });
    assert.equal(typeof o[k], 'number'); assert.ok(Number.isFinite(o[k]));
    assert.ok(k === 'dym' ? (o[k] >= 0 && o[k] <= 4294967295) : true);
  }));
  const o = S(JSON.parse('{"v":1,"__proto__":{"a":1},"dyn":3,"dys":9,"dyb":1,"zz":7}'));
  assert.equal(o.zz, 7); assert.equal(o.dyn, 3); assert.equal(o.dys, 3); assert.equal(o.dyb, 3); assert.equal(Object.getPrototypeOf(o), Object.prototype);
  assert.equal(S({ v: 1, dym: 4294967295 }).dym, 4294967295); assert.equal(S({ v: 1, dyq: 9 }).dyq, 3); assert.equal(S({ v: 1, dyf: 2 }).dyf, 0);
  // 임의의 순서로 날을 받아도(시계 앞뒤 섞기) 만든 bs 가 sanitize 에 안 바뀐다
  const r = lcg(4242);
  let bs = Z0.emptyBs(), claimedN = 0;
  for (let i = 0; i < 400; i++) {
    const today = D0 + Math.floor(r() * 90) + (r() < 0.2 ? 40 : 0);
    const day = r() < 0.7 ? today : today - 1;
    const arg = { mode: 'daily', day, guess: Math.floor(r() * 4), hintCell: 0, auto: r() < 0.1, found: found(D.puzzle('daily', day)) };
    const dyn0 = bs.dyn | 0;
    const res = D.finish({ bs, now: today * DAY + 100 }, arg);
    assert.equal(res.ok, true);
    if (res.rewarded) {
      claimedN++; assert.equal(J(S(res.bs)), J(res.bs), '#' + i + ' ' + J(res.bs)); bs = res.bs; assert.ok(bs.dys <= bs.dyb && bs.dyb <= bs.dyn);
      assert.equal(bs.dyn, dyn0 + 1, '#' + i + ' 받은 횟수는 한 번에 1');
      assert.ok(bs.dyd - today <= 31, '#' + i + ' 저장되는 dyd 는 오늘보다 31일 넘게 앞서지 않는다');
      // 같은 시계에서 같은 날을 바로 또 끝내면 반드시 거절(어떤 시계 이력 뒤에도 한 날 = 한 번)
      const again = D.finish({ bs, now: today * DAY + 100 }, arg);
      assert.equal(again.rewarded, false, '#' + i + ' 두 번 받지 않는다 ' + J(bs)); assert.equal(again.why, 'claimed'); assert.equal(again.bs, bs);
      assert.equal(D.claimed(bs, day, today), true);
    } else {
      assert.equal(res.bs, bs);
      // 거절된 까닭이 '이미 받음'이면 보기도 같은 말을 한다(받을 수 있는 척하지 않는다)
      if (res.why === 'claimed') assert.equal(D.claimed(bs, day, today), true, '#' + i);
    }
  }
  assert.ok(claimedN > 60, 'claimed ' + claimedN);
});

/* ═════════ 17 ═════════ */
test('17 share-format: 골든 문자열, 120자 이하, 허용 문자만, 위치·줄 개수 없음, log 24글자 초과 시 …', () => {
  const g = D.share({ title: 'Daily Strata', n: 14, stars: 2, log: '◆◆◇·◆?' });
  assert.equal(g, 'Daily Strata #14 ★★☆\n◆◆◇·◆?\nluckyplz.com/games/frontier/');
  assert.equal(D.share({ title: '오늘의 지층', n: 1, stars: 3, log: '◆◆◆' }), '오늘의 지층 #1 ★★★\n◆◆◆\nluckyplz.com/games/frontier/');
  assert.equal(D.share({ title: 'Daily Strata', n: 3, stars: 1, auto: true, log: '◆◆' }), 'Daily Strata #3 ★☆☆\nAUTO\nluckyplz.com/games/frontier/');
  const long = D.share({ title: 'X', n: 5, stars: 1, log: '◆'.repeat(30) });
  assert.equal(long.split('\n')[1], '◆'.repeat(23) + '…'); assert.equal(Array.from(long.split('\n')[1]).length, 24);
  assert.equal(D.share({ title: 'X', n: 5, stars: 1, log: '◆'.repeat(24) }).split('\n')[1], '◆'.repeat(24), '정확히 24 는 그대로');
  // 허용 문자·길이
  const nasty = D.share({ title: 'T<script>alert(1)</script>'.repeat(5), n: 99999, stars: 3, log: 'abc<>◆xyz\n' + '?'.repeat(40) });
  assert.ok(nasty.length <= 120, nasty.length + ''); assert.equal(nasty.split('\n').length, 3);
  assert.ok(/^[\p{L}\p{N} #★☆◆◇·?….\/\n]+$/u.test(nasty), nasty);
  assert.ok(!/[<>]/.test(nasty));
  // 같은 rc 의 서로 다른 판은 같은 공유문(위치·줄 개수를 안 담는다)
  const { list } = twoYears();
  const byRc = new Map();
  let pairs = 0;
  list.forEach(({ p }) => { const k = J([p.rc, p.cc]); if (!byRc.has(k)) byRc.set(k, []); byRc.get(k).push(p); });
  byRc.forEach((ps) => { for (let i = 1; i < ps.length; i++) if (J(ps[i].gems) !== J(ps[0].gems)) { pairs++; } });
  const info = { title: 'Daily Strata', n: 7, stars: 3, log: '◆◆◆◆◆◆◆' };
  const a = D.share(info), b = D.share(Object.assign({}, info, { rc: [1, 2], cc: [9], gems: [[0, 0]] }));
  assert.equal(a, b);
  assert.ok(!/\d,\d/.test(a));
  void pairs;
});

/* ═════════ 18 ═════════ */
test('18 i18n-keys: op.dy.* 의 ko·en 이 모두 있고 {n} 자리표시자가 같다 (화면 파일 53 은 반드시 있어야 한다)', () => {
  const KEYS = ['title', 'tutorial', 'rule', 'left', 'wrong', 'hint', 'look', 'auto', 'autoAsk', 'done', 'got', 'practice', 'practiceTag', 'share', 'copied', 'shared', 'week', 'run', 'stars1', 'stars2', 'stars3', 'midnight', 'kit7', 'loading', 'newday'].map((k) => 'op.dy.' + k);
  const f = SRC('53-opdaily.js');
  assert.ok(existsSync(f), '53-opdaily.js 가 없다 — 화면 파일이 빠지면 번역 검사가 조용히 사라지면 안 된다');
  const tr = { ko: {}, en: {} };
  const tolerant = () => new Proxy(function () { }, { get: (t, k) => (k in t ? t[k] : tolerant()), apply: () => tolerant(), construct: () => ({}) });
  const stub = tolerant();
  stub.i18n = { add: (o) => { ['ko', 'en'].forEach((l) => { if (o && o[l]) Object.assign(tr[l], o[l]); }); } };
  const ctx = vm.createContext({ SZF: stub, window: {}, document: tolerant(), navigator: {}, console, setTimeout, clearTimeout });
  try { vm.runInContext(readFileSync(f, 'utf8'), ctx, { filename: f }); } catch (e) { assert.fail('53 을 목 환경에서 읽지 못함: ' + e.message); }
  KEYS.forEach((k) => {
    assert.ok(tr.ko[k], 'ko ' + k); assert.ok(tr.en[k], 'en ' + k);
    const ph = (s) => (String(s).match(/\{\w+\}/g) || []).sort().join(',');
    assert.equal(ph(tr.ko[k]), ph(tr.en[k]), k);
  });
});

/* ═════════ 19 ═════════ */
test('19 old-save-compat: 옛 bs 는 dy* 가 기본값으로 채워지고, 옛 safeExtra 를 지나도 값이 그대로, 전쟁 페이지가 보존한다', () => {
  // (a) 옛 저장(dy* 없음)
  const st = mkStore();
  const { Z } = boot({}, st);
  Z.save.commit((s) => { s.col = [{ id: 'm01', b: 'ice', lv: 2 }]; s.claim = clock; });
  Z.outpostOps.ensure('m01');
  const raw = JSON.parse(st.get('szf_save'));
  DYKEYS.concat(['pk_d']).forEach((k) => { delete raw.bs[k]; });
  st.set('szf_save', JSON.stringify(raw));
  const b0 = J(raw.bs.b), tut0 = raw.bs.tut;
  const { Z: H2 } = boot({}, st);
  const bs = H2.save.get().bs;
  DYKEYS.concat(['pk_d']).forEach((k) => assert.equal(bs[k], 0, k));
  assert.equal(J(bs.b), b0); assert.equal(bs.tut, tut0); assert.equal(bs.v, 1);
  assert.equal(H2.outpostOps.daily.view().tutorial, true);
  // (b) 옛 safeExtra: 숫자·불린·64자 이하 문자열만 통과
  const oldPage = (o) => { const out = {}; Object.keys(o).forEach((k) => { const v = o[k]; if (k.length <= 16 && ((typeof v === 'number' && isFinite(v)) || typeof v === 'boolean' || (typeof v === 'string' && v.length <= 64))) out[k] = v; }); return out; };
  const full = { v: 1, pk_d: 20800, dyd: 20800, dyn: 40, dys: 7, dyb: 12, dym: 4026531839, dyq: 3, dyf: 1 };
  const s1 = Z0.sanitize(full), via = oldPage(s1), back = Z0.sanitize(via);
  DYKEYS.concat(['pk_d']).forEach((k) => { assert.equal(s1[k], full[k], k); assert.equal(via[k], full[k], k); assert.equal(back[k], full[k], k); });
  // (c) 전쟁 페이지(22·36·37·38 없음)가 dy* 를 바이트 그대로 보존
  const st2 = mkStore();
  const { Z: A } = boot({}, st2); A.save.commit((s) => { s.col = [{ id: 'm01', b: 'ice', lv: 2 }]; s.claim = clock; });
  A.outpostOps.ensure('m01'); setBs(A, full);
  const bsRaw = J(A.save.get().bs);
  const { Z: W } = boot({ outpost: false }, st2);
  assert.equal(W.SZFO, undefined);
  W.save.commit((s) => { s.war.seen = 3; });
  assert.equal(J(JSON.parse(st2.get('szf_save')).bs), bsRaw);
  const { Z: A2 } = boot({}, st2);
  DYKEYS.forEach((k) => assert.equal(A2.save.get().bs[k], full[k], k));
});

/* ═════════ 20 ═════════ */
test('20 state-never-fills-gems: state 는 결정을 대신 열지 않는다(필요 = 남은 칸 상황에서도)', () => {
  const { list } = twoYears();
  let forced = 0;
  list.forEach(({ day, p }) => {
    const revGems = new Set(p.rev.filter((e) => e[2] === 1).map((e) => e[0] + ',' + e[1]));
    const st = D.state(p, []);
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) if (st.g[y][x] === 1) assert.ok(revGems.has(x + ',' + y), 'day ' + day + ' 가 결정을 채움 ' + x + ',' + y);
    assert.equal(st.found, revGems.size);
    // 필요 = 남은 칸 인 줄이 실제로 있는 상태인데 그 칸들이 모름으로 남아 있나
    for (let y = 0; y < p.h; y++) {
      let g = 0, u = 0; for (let x = 0; x < p.w; x++) { if (st.g[y][x] === 1) g++; else if (st.g[y][x] === 0) u++; }
      if (u > 0 && p.rc[y] - g === u) { forced++; for (let x = 0; x < p.w; x++) if (st.g[y][x] === 0) assert.equal(st.g[y][x], 0); }
    }
    // 플레이어가 판 칸 일부를 넣어도 그 칸만 결정
    const one = p.gems.find(([x, y]) => !revGems.has(x + ',' + y));
    if (one) {
      const s2 = D.state(p, [one]);
      assert.equal(s2.g[one[1]][one[0]], 1);
      for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) if (s2.g[y][x] === 1) assert.ok(revGems.has(x + ',' + y) || (x === one[0] && y === one[1]));
      // 이웃 8칸은 바위로 열린다
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const X = one[0] + dx, Y = one[1] + dy;
        if ((dx || dy) && X >= 0 && Y >= 0 && X < p.w && Y < p.h) assert.equal(s2.g[Y][X], 2);
      }
    }
  });
  assert.ok(forced > 20, '필요 = 남은 칸 상황이 시험에 충분히 나온다 ' + forced);
});

/* ═════════ 21 ═════════ */
test('21 is-deduced-and-guess: R2·R3·R4 칸은 true, 모순이 안 나는 칸은 false, 풀이를 따르는 플레이어는 guess 0, 전치 좌표 왕복', () => {
  const { list } = twoYears();
  const seen = { line: 0, cap: 0, look: 0 };
  let falseCells = 0;
  for (let e = 0; e < list.length; e += 2) {
    const { day, p } = list[e];
    const sc = D.script(p), dug = [];
    sc.forEach((s, i) => {
      const st = D.state(p, dug);
      assert.equal(D.isDeduced(p, st, s.x, s.y), true, 'day ' + day + ' step ' + i + ' ' + s.rule);
      seen[s.rule]++;
      // 모름 칸 중 풀이로 알 수 없는 칸이 있으면 isDeduced 는 false 여야 한다(반대 가정에서 모순이 안 난다는 뜻)
      if (i === 0) for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) if (st.g[y][x] === 0 && !D.isDeduced(p, st, x, y)) falseCells++;
      dug.push([s.x, s.y]);
    });
    // 이미 열린 칸은 false
    const fin2 = D.state(p, dug);
    assert.equal(D.isDeduced(p, fin2, p.gems[0][0], p.gems[0][1]), false);
    assert.equal(D.isDeduced(p, fin2, -1, 0), false);
  }
  assert.ok(seen.line > 0 && seen.cap > 0 && seen.look > 0, J(seen));
  assert.ok(falseCells > 50, '추측 칸이 충분히 나온다 ' + falseCells);
  // 규칙 R4 의 정의: 모순이 안 나는 칸을 확정해 버리는 일이 없다(둘 다 true 인 칸이 없다)
  list.slice(0, 40).forEach(({ p }) => {
    const st = D.state(p, []);
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) if (st.g[y][x] === 0 && D.isDeduced(p, st, x, y)) assert.ok(D.dig(p, x, y) === 1 || D.dig(p, x, y) === 2);
  });
  // 전치(가로 폰): (X,Y) = (y,x) 왕복
  const toScreen = (x, y) => [y, x], toPuz = (X, Y) => [Y, X];
  for (let y = 0; y < 7; y++) for (let x = 0; x < 6; x++) { const [X, Y] = toScreen(x, y); assert.deepEqual(toPuz(X, Y), [x, y]); }
});

/* ═════════ 22 ═════════ */
test('22 random-bot-gate: 모름 칸을 균등 무작위로 누르는 봇이 별 3 ≤ 3%, 별 ≥ 2 ≤ 35% (요일별 100판)', () => {
  const { list } = practice();
  const r = lcg(99);
  const rows = [], rates = [];
  for (let dow = 0; dow < 7; dow++) {
    const ps = list.filter((e) => e.dow === dow).slice(0, 100);
    let s3 = 0, s2 = 0;
    ps.forEach(({ p, t }) => {
      const dug = []; let guess = 0;
      for (let guard = 0; guard < p.w * p.h + 2; guard++) {
        const st = D.state(p, dug);
        if (st.done) break;
        const unk = []; for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) if (st.g[y][x] === 0) unk.push([x, y]);
        const c = unk[Math.floor(r() * unk.length)];
        if (!D.isDeduced(p, st, c[0], c[1])) guess++;
        dug.push(c);
      }
      const stars = D.grade({ guess, hintCell: 0, g2: t.g2 });
      if (stars === 3) s3++; if (stars >= 2) s2++;
    });
    rows.push('dow' + dow + ' s3=' + s3 + '% s>=2=' + s2 + '%');
    rates.push([dow, s3, s2]);
  }
  console.log('  random-bot: ' + rows.join(' | '));
  rates.forEach(([dow, s3, s2]) => {
    assert.ok(s3 <= 3, 'dow ' + dow + ' 별3 ' + s3 + '%');
    assert.ok(s2 <= 35, 'dow ' + dow + ' 별>=2 ' + s2 + '%');
  });
});

/* ═════════ 23 ═════════ */
test('23 tutorial-flow: dyf==0 → view.tutorial, 튜토리얼 finish 가 합금 8 + dyf=1, 두 번째는 보상 없음, 오늘 판·dyn 에 영향 없음, next 에 look 없음', () => {
  const { Z, st } = boot();
  const O = Z.outpostOps.daily;
  assert.equal(O.view().tutorial, true);
  const tp = D.puzzle('tutorial');
  assert.equal(tp.w, 5); assert.equal(tp.h, 5); assert.equal(tp.k, 4);
  // 튜토리얼 판의 모든 next 는 look 이 아니다
  D.script(tp).forEach((s) => assert.notEqual(s.rule, 'look'));
  assert.ok(tp.rev.length >= 1);
  const a0 = Z.save.get().res.aly;
  const bad = O.finish({ mode: 'tutorial', found: '0,0' });
  assert.equal(bad.ok, false);
  const r = O.finish({ mode: 'tutorial', guess: 3, found: found(tp) });
  assert.equal(r.ok, true); assert.equal(r.rewarded, true); assert.equal(r.aly, 8); assert.equal(r.dat, 0); assert.equal(r.kit, 0);
  const bs = Z.save.get().bs;
  assert.equal(bs.dyf, 1); assert.equal(bs.dyn, 0); assert.equal(bs.dyd, 0); assert.equal(bs.dys, 0); assert.equal(bs.dym, 0); assert.equal(bs.pk_d, 0);
  assert.equal(Z.save.get().res.aly - a0, 8);
  assert.equal(O.view().tutorial, false); assert.equal(O.view().claimed, false); assert.equal(O.view().canReward, true);
  const raw = st.get('szf_save');
  const r2 = O.finish({ mode: 'tutorial', found: found(tp) });
  assert.equal(r2.ok, true); assert.equal(r2.rewarded, false);
  assert.equal(st.get('szf_save'), raw);
  // 오늘 판은 그대로 받을 수 있다
  const r3 = fin(Z);
  assert.equal(r3.rewarded, true); assert.equal(Z.save.get().bs.dyn, 1);
  // 연습은 저장을 안 건드린다
  const raw2 = st.get('szf_save');
  const pr = O.finish({ mode: 'practice', guess: 0, found: 'zzz' });
  assert.equal(pr.ok, true); assert.equal(pr.rewarded, false);
  assert.equal(st.get('szf_save'), raw2);
});

/* ═════════ 24 ═════════ */
test('24 layout-fit: 네 크기에서 6×7·5×6 판의 가로·세로 합이 폭·높이 이하이고 칸 ≥ 44(640×300 은 44, 280 높이는 40)', () => {
  const sizes = [[360, 640, false], [320, 568, false], [640, 300, true], [1280, 800, false]];
  [[6, 7], [5, 6]].forEach(([W, Hh]) => sizes.forEach(([vw, vh, wide]) => {
    const L = D.layout(vw, vh, W, Hh, wide);
    const label = W + 'x' + Hh + ' @' + vw + 'x' + vh;
    assert.ok(L.bw <= vw, label + ' 폭 ' + L.bw); assert.ok(L.bh <= vh, label + ' 높이 ' + L.bh);
    assert.ok(L.c >= 44, label + ' c=' + L.c);
    if (vw === 1280) assert.ok(L.c >= 52, 'PC 칸');
    if (wide) { assert.equal(L.transposed, true); assert.equal(L.rows, W); assert.equal(L.cols, Hh); assert.equal(L.c, W === 6 ? 44 : 52); }
  }));
  // 스펙이 계산한 값 그대로
  let L = D.layout(360, 640, 6, 7, false); assert.equal(L.c, 49); assert.equal(L.bw, 356); assert.equal(L.bh, 563);
  L = D.layout(320, 568, 6, 7, false); assert.equal(L.c, 45); assert.equal(L.bw, 320); assert.equal(L.bh, 535);
  L = D.layout(640, 300, 6, 7, true); assert.equal(L.bw, 344); assert.equal(L.bh, 298);
  L = D.layout(568, 280, 6, 7, true); assert.equal(L.c, 40);
  L = D.layout(360, 640, 5, 6, false); assert.equal(L.c, 58);
});

/* ═════════ 25 ═════════ */
test('25 kit-gate: 7번째 날 키트, 하루 키트 문이 막히면(pk_d==오늘) 합금 +20, 재고 6 이어도 같다', () => {
  const seventh = { dyf: 1, dyn: 6, dyd: 20798, dym: 1, dys: 1, dyb: 1 };
  // 기본: 키트 +1, pk_d = 오늘
  let b = boot(); setBs(b.Z, Object.assign({ kit: 2 }, seventh));
  let r = fin(b.Z);
  assert.equal(r.rewarded, true); assert.equal(r.kit, 1); assert.equal(r.aly, 22); assert.equal(b.Z.save.get().bs.kit, 3); assert.equal(b.Z.save.get().bs.pk_d, D0);
  // 다른 놀이가 이미 오늘 키트를 줌
  b = boot(); setBs(b.Z, Object.assign({ kit: 2, pk_d: D0 }, seventh));
  r = fin(b.Z);
  assert.equal(r.rewarded, true); assert.equal(r.kit, 0); assert.equal(r.aly, 22 + 20); assert.equal(r.aly2, 20); assert.equal(b.Z.save.get().bs.kit, 2); assert.equal(b.Z.save.get().bs.pk_d, D0);
  // 재고 6
  b = boot(); setBs(b.Z, Object.assign({ kit: 6 }, seventh));
  r = fin(b.Z);
  assert.equal(r.kit, 0); assert.equal(r.aly, 42); assert.equal(b.Z.save.get().bs.kit, 6); assert.equal(b.Z.save.get().bs.pk_d, 0);
  // 7 의 배수가 아닌 날은 키트도 +20 도 없다
  b = boot(); setBs(b.Z, Object.assign({}, seventh, { dyn: 7 }));
  r = fin(b.Z);
  assert.equal(r.kit, 0); assert.equal(r.aly, 22); assert.equal(b.Z.save.get().bs.pk_d, 0);
  // 14·21 번째도
  [13, 20].forEach((n) => { const q = boot(); setBs(q.Z, Object.assign({}, seventh, { dyn: n })); assert.equal(fin(q.Z).kit, 1, 'n=' + (n + 1)); });
  // 튜토리얼은 dyn 을 안 올리므로 7번째 계산에 안 들어간다
});

/* ═════════ 26 ═════════ */
test('26 card-shape: 7.2절 모양, fresh 는 튜토리얼 전·미수령에서만 참, 받은 뒤엔 거짓, 날이 바뀌면 다시 참, view·card 는 저장을 안 쓴다', () => {
  const { Z, st } = boot();
  const C = Z.outpostOps.daily;
  const shape = (c) => {
    assert.deepEqual(Object.keys(c).sort(), ['fresh', 'hint', 'isNew', 'm', 'n', 'play', 'stars', 'state'].sort());
    assert.equal(c.play, 'daily'); assert.ok(['ready', 'doing', 'done', 'wait'].includes(c.state));
    assert.equal(typeof c.fresh, 'boolean'); assert.equal(typeof c.isNew, 'boolean'); assert.equal(c.n, null); assert.equal(c.m, null);
    assert.ok(Array.isArray(c.hint) && c.hint.length <= 3 && c.hint.every((h) => ['aly', 'prp', 'dat', 'kit', 'water', 'food'].includes(h)));
  };
  const raw = st.get('szf_save'), rev = Z.save.get().rev;
  let c = C.card(null, T0);
  shape(c); assert.equal(c.fresh, true); assert.equal(c.isNew, true); assert.equal(c.state, 'ready'); assert.equal(c.stars, null);
  C.view(); C.card('m01'); C.card(null, T0 + 7 * DAY);
  assert.equal(st.get('szf_save'), raw); assert.equal(Z.save.get().rev, rev, '읽기 전용');
  // 튜토리얼만 끝냄: 아직 새로움(오늘 판 안 받음) → fresh 참, isNew 거짓
  setBs(Z, { dyf: 1 });
  c = C.card(null, T0); shape(c); assert.equal(c.isNew, false); assert.equal(c.fresh, true); assert.equal(c.state, 'ready');
  // 오늘 판을 받음
  fin(Z);
  c = C.card(null, T0); shape(c);
  assert.equal(c.fresh, false); assert.equal(c.state, 'done'); assert.equal(c.stars, 3);
  // 날이 바뀌면 다시 참
  c = C.card(null, T0 + DAY); assert.equal(c.fresh, true); assert.equal(c.state, 'ready'); assert.equal(c.stars, null);
  // board 가 이 카드를 세는지(작전판 배지)
  const b = Z.outpostOps.board(T0);
  assert.equal(b.cards.daily.play, 'daily'); assert.equal(b.fresh.daily, false);
  assert.equal(Z.outpostOps.board(T0 + DAY + 6000).fresh.daily, true);
  // view 모양
  const v = C.view(T0 + DAY);
  assert.equal(v.day, D0 + 1); assert.equal(v.num, 2); assert.equal(v.tier.k, D.tier(D.dowOf(D0 + 1)).k); assert.equal(v.seed, D.seedOf(D0 + 1));
  assert.equal(v.tutorial, false); assert.equal(v.claimed, false); assert.equal(v.canReward, true); assert.equal(v.practiceOnly, false);
  assert.deepEqual(Object.keys(v.streak).sort(), ['best', 'run', 'showRun', 'total', 'week']);
  assert.equal(v.streak.week.length, 7); assert.equal(v.streak.showRun, true);
  assert.equal(C.view(T0 + 5 * DAY).streak.showRun, false, '며칠 쉬면 연속 숫자를 숨긴다(0 으로 떨어지는 장면 없음)');
  assert.equal(C.view(T0).claimed, true);
  assert.equal(C.view(-5), null);
});

/* ═════════ 공통: 소스에 Math.random·Date 가 없다 ═════════ */
test('규칙 파일에 Math.random·Date 호출이 없다(소스 검사)', () => {
  const src = readFileSync(SRC('38-opdaily-logic.js'), 'utf8');
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.ok(!/Math\.random/.test(code)); assert.ok(!/\bDate\b/.test(code)); assert.ok(!/performance\.now/.test(code));
  assert.ok(!/Math\.random|\bDate\b/.test(src), '주석에도 없다');
  assert.ok(!/document|window\./.test(code.replace(/typeof window/g, '').replace(/\(window\)/g, '')));
  // 같은 입력 = 같은 결과(저장 거래 포함): 같은 시작 상태에서 같은 finish 는 같은 저장
  const run = () => { const { Z } = boot(); setBs(Z, { dyf: 1, kit: 1 }); fin(Z, { guess: 1 }); return J(Z.save.get().bs) + J(Z.save.get().res); };
  assert.equal(run(), run());
});

/* ═════════ 27 (검토 save-2) ═════════ */
test('27 clock-corrected: 시계가 한참 앞섰다 바로잡혀도 잠기지 않고, 겹쳐 받는 것은 기억 밖으로 밀려난 오늘 한 판뿐이며(어제는 닫힘), 오가기를 되풀이해도 한 번에 두 판을 넘지 않는다', () => {
  const { Z, st } = boot(); setBs(Z, { dyf: 1 });
  clock = D0 * DAY + 3 * H;
  const f0 = (day) => Z.outpostOps.daily.finish({ mode: 'daily', day, guess: 0, hintCell: 0, found: found(D.puzzle('daily', day)) });
  const r0 = f0(D0); assert.equal(r0.rewarded, true);
  clock = (D0 + 40) * DAY + 3 * H;                                  // 시계를 40일 앞으로
  const r40 = f0(D0 + 40); assert.equal(r40.rewarded, true);
  assert.equal(Z.save.get().bs.dyd, D0 + 40);
  clock = D0 * DAY + 3 * H;                                          // 바로잡음
  // 잠기지 않는다: 카드·보기가 '받을 수 있음'
  assert.equal(Z.outpostOps.daily.view(clock).claimed, false); assert.equal(Z.outpostOps.daily.card(null, clock).state, 'ready');
  const again = f0(D0);
  assert.equal(again.ok, true); assert.equal(again.rewarded, true, '32일 기억 밖으로 밀려난 날은 한 번 더 받는다(받아들인 한계)');
  assert.equal(Z.save.get().bs.dyd, D0 + 30, 'dyd 는 오늘+30 으로 당겨진다'); assert.equal(Z.save.get().bs.dym, 0xc0000000, '오늘 비트 30 + 어제 닫힘 비트 31');
  assert.equal(Z.save.get().bs.dys, 1); assert.equal(Z.save.get().bs.dyn, 3, '바로잡았다고 dyn·dys 가 깎이지 않는다');
  // 그 다음부터는 같은 날을 또 받지 못한다(저장 불변)
  const raw = st.get('szf_save');
  const third = f0(D0); assert.equal(third.rewarded, false); assert.equal(third.why, 'claimed'); assert.equal(st.get('szf_save'), raw);
  assert.equal(Z.outpostOps.daily.view(clock).claimed, true); assert.equal(Z.outpostOps.daily.card(null, clock).state, 'done');
  // 다음 날: 어제(D0)는 받은 날, 오늘(D0+1)은 받을 수 있다
  clock = (D0 + 1) * DAY + 3 * H;
  assert.equal(f0(D0).why, 'claimed'); assert.equal(f0(D0 - 1).why, 'old', '그제 판은 만료');
  assert.equal(f0(D0 + 1).rewarded, true);
  // 마스크 안의 앞섬(20일)은 그대로 기억한다: 0일 받고 +20일 받고 돌아오면 0일은 이미 받음, +20일도 그 날이 오면 이미 받음
  const { Z: Y } = boot(); setBs(Y, { dyf: 1 });
  clock = D0 * DAY + 3 * H; const g = (day) => Y.outpostOps.daily.finish({ mode: 'daily', day, guess: 0, hintCell: 0, found: found(D.puzzle('daily', day)) });
  assert.equal(g(D0).rewarded, true); clock = (D0 + 20) * DAY + 3 * H; assert.equal(g(D0 + 20).rewarded, true);
  clock = D0 * DAY + 3 * H; assert.equal(g(D0).rewarded, false); assert.equal(g(D0).why, 'claimed');
  clock = (D0 + 20) * DAY + 3 * H; assert.equal(g(D0 + 20).why, 'claimed', '31일 안의 앞당김은 얻는 것이 없다');
  // 되풀이(검토 F1): 어제·오늘을 정직하게 받은 사람이 +32일 ↔ 오늘을 세 번 오가도, 한 번 오갈 때 받는 것은 '먼 날 한 판 + 오늘 한 판'뿐이고 어제는 다시 열리지 않는다
  const { Z: W } = boot(); setBs(W, { dyf: 1 });
  const w = (day) => W.outpostOps.daily.finish({ mode: 'daily', day, guess: 0, hintCell: 0, found: found(D.puzzle('daily', day)) });
  clock = (D0 - 1) * DAY + 3 * H; assert.equal(w(D0 - 1).rewarded, true);
  clock = D0 * DAY + 3 * H; assert.equal(w(D0).rewarded, true);
  assert.equal(W.save.get().bs.dyn, 2);
  for (let trip = 1; trip <= 3; trip++) {
    const n0 = W.save.get().bs.dyn;
    clock = (D0 + 31 + trip) * DAY + 3 * H;                          // 매번 하루씩 더 먼 날(같은 먼 날은 이미 받은 날)
    assert.equal(w(D0 + 31 + trip).rewarded, true, '먼 날 ' + trip);
    assert.equal(w(D0 + 31 + trip).why, 'claimed');
    clock = D0 * DAY + 3 * H;
    assert.equal(w(D0 - 1).why, 'claimed', trip + ': 어제는 다시 열리지 않는다(당긴 뒤 · 저장 전에도)');
    assert.equal(w(D0).rewarded, true, trip + ': 오늘은 한 번 다시 받는다');
    assert.equal(w(D0).why, 'claimed'); assert.equal(w(D0 - 1).why, 'claimed');
    assert.equal(W.save.get().bs.dyn, n0 + 2, trip + ': 한 번 오갈 때 두 판(= 시계를 한 번 옮길 때 한 판)을 넘지 않는다');
    const b = W.save.get().bs; assert.ok(b.dys <= b.dyb && b.dyb <= b.dyn); assert.ok(b.dym >= 0 && b.dym <= 4294967295);
  }
  // 같은 먼 날로만 오가면(더 멀리 가지 않으면) 먼 날은 한 번뿐이다 — 당길 때 그 비트가 밀려나 다시 열리지만 시계를 또 옮겨야 한다
});

/* ═════════ 28 (검토 daily-5) ═════════ */
test('28 generator-never-throws: 목요일 씨앗 수백 개 + 모든 표 크기의 구운 판 — 깎인 판도 눈감고 찍기 거름을 통과하고 throw 하지 않는다', () => {
  let relaxed = 0;
  const dows = [4, 1, 2, 3, 5, 6, 0];
  dows.forEach((dow) => {
    const t = D.tier(dow);
    for (let i = 0; i < (dow === 4 ? 220 : 40); i++) {
      const day = D0 + ((dow - D.dowOf(D0) + 7) % 7) + i * 7;
      assert.equal(D.dowOf(day), dow);
      let p; assert.doesNotThrow(() => { p = D.make(D.seedOf(day), t); });
      assert.ok(p && p.gems.length === p.k);
      assert.ok(D._solve(p, p.lv - (p.down || 0)), 'day ' + day + ' 풀린다');
      if (p.relax > 0 || p.down) {
        relaxed++;
        const g = D.state(p, []), cx = D._ctx(p);
        // 시작 상태의 모름 칸 중 근거 있는 칸 비율이 luck 이하(= 거름이 살아 있다)
        const flat = new Int8Array(cx.n); g.g.forEach((row, y) => row.forEach((v, x) => { flat[y * cx.w + x] = v; }));
        const f0 = D._forced(cx, flat, p.lv - (p.down || 0)); let u = 0, f = 0;
        for (let q = 0; q < cx.n; q++) if (flat[q] === 0) { u++; if (f0[q]) f++; }
        assert.ok(u >= t.minUnk && f <= t.luck * u, 'relaxed day ' + day + ' u=' + u + ' f=' + f);
      }
    }
  });
  // 구운 판: 모든 표 크기·튜토리얼에 있고 풀리며 결정이 서로 안 닿는다
  const tiers = [0, 1, 2, 3, 4, 5, 6].map((d) => D.tier(d)).concat([D.tierTutorial()]);
  tiers.forEach((t) => {
    const b = D.baked(t);
    assert.ok(b, t.w + 'x' + t.h + 'k' + t.k); assert.equal(b.w, t.w); assert.equal(b.h, t.h); assert.equal(b.k, t.k); assert.equal(b.lv, t.lv);
    assert.ok(D._solve(b, b.lv), 'baked 풀린다');
    b.gems.forEach((a, i) => b.gems.forEach((c, j) => { if (i < j) assert.ok(Math.abs(a[0] - c[0]) > 1 || Math.abs(a[1] - c[1]) > 1, '안 닿는다'); }));
    assert.equal(D.state(b, []).found, b.rev.filter((e) => e[2] === 1).length);
  });
  // 어떤 단계로도 안 나오는 표(결정 5개인데 최소 7개를 파라고 함): 던지지 않고 구운 판으로 내려간다
  const hard = Object.assign({}, D.tier(1), { minTap: 9 });
  let hp; assert.doesNotThrow(() => { hp = D.make(12345, hard); });
  assert.equal(hp.relax, 4, '구운 판'); assert.ok(D._solve(hp, hp.lv)); assert.equal(hp.gems.length, hard.k);
  assert.equal(J(D.make(12345, hard).gems), J(hp.gems), '같은 입력 = 같은 판');
  void relaxed;
});

/* ═════════ 29 (검토 daily-3) ═════════ */
test('29 layout-compact: 짧은 세로 화면(360×520·320×480·412×500)은 줄여 쓰는 배치로 칸 ≥ 44 를 지키고 바닥이 안 잘린다, 안 줄어도 되는 크기는 그대로', () => {
  [[6, 7], [6, 6], [5, 6]].forEach(([W, Hh]) => [[360, 520], [320, 480], [412, 500], [360, 640], [320, 568]].forEach(([vw, vh]) => {
    const L = D.layout(vw, vh, W, Hh, false), label = W + 'x' + Hh + ' @' + vw + 'x' + vh;
    assert.ok(L.c >= 44, label + ' c=' + L.c); assert.ok(L.bw <= vw, label + ' 폭');
    if (L.compact) assert.ok(L.bh <= vh && !L.scroll, label + ' 줄인 배치가 안 들어간다 bh=' + L.bh);
    else assert.ok(L.bh <= vh, label + ' bh=' + L.bh);
  }));
  assert.equal(D.layout(360, 520, 6, 7, false).compact, true, '6×7 은 520 에 못 들어가 줄인다');
  assert.equal(D.layout(320, 480, 6, 7, false).compact, true);
  assert.equal(D.layout(360, 640, 6, 7, false).compact, false, '640 은 그대로');
  assert.equal(D.layout(360, 640, 6, 7, false).bh, 563);
  // 정말 안 들어가는 높이(320×400 의 6×7)는 판 기둥이 세로로 스크롤
  const t = D.layout(320, 400, 6, 7, false); assert.equal(t.scroll, true); assert.ok(t.c >= 44);
  // 가로 폰·PC 는 이 규칙이 없다
  assert.ok(!D.layout(640, 300, 6, 7, true).compact);
});
