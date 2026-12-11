// siege.test.mjs - SZFS(src/32-siege.js) 시험. 실행: node --test scripts/frontier/siege.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = readFileSync(path.join(here, 'src', '32-siege.js'), 'utf8');
function fresh() { const ctx = vm.createContext({}); vm.runInContext(SRC, ctx, { filename: '32-siege.js' }); return ctx.SZFS; }
const S = createRequire(import.meta.url)('./src/32-siege.js');   // 같은 영역의 객체(deepEqual 이 프로토타입까지 본다) — 결정성 시험만 fresh() 로 따로 띄운다
const K = S.K;
const H = 3600000, DAY = 86400000;
const kst = (y, mo, d, h, mi, s, ms) => Date.UTC(y, mo - 1, d, h || 0, mi || 0, s || 0, ms || 0) - 9 * H;   // 한국 시각 → 에포크
// 시험용 하루: 주 0 의 토(5)·일(6)·월(0)
const SAT = K.DAY0 + 5, SUN = K.DAY0 + 6, MON = K.DAY0, FRI = K.DAY0 + 4;

// 시험용 작은 난수(mulberry32)
function rng(seed) { let t = seed >>> 0; return () => { t = (t + 0x6D2B79F5) | 0; let x = Math.imul(t ^ (t >>> 15), 1 | t); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; }; }

/* ───────────────────────── 상수 ───────────────────────── */
test('상수: 동결 · 문서 값', () => {
  assert.ok(Object.isFrozen(K) && Object.isFrozen(K.W) && Object.isFrozen(K.CAP) && Object.isFrozen(K.DRONE.a));
  assert.equal(K.DAY0, Math.floor(Date.UTC(2026, 0, 5) / DAY));
  assert.equal(K.DAY0, 20458);
  assert.deepEqual([...K.W], [1000, 707, 577, 500, 447, 408, 378, 354]);
  assert.equal(K.TAIL, 100);
  assert.equal(K.CAP.day, 24); assert.equal(K.CAP.weekend, 48); assert.equal(K.CAP.newDay, 12);
  assert.equal(K.CATCH.step, 120); assert.equal(K.CATCH.max, 360);
  // 1/√k 천분율
  K.W.forEach((w, i) => assert.ok(Math.abs(w - 1000 / Math.sqrt(i + 1)) < 1));
  assert.equal(S.make({}).K.GAR.neutral, K.GAR.neutral);
  assert.equal(S.make({ GAR: { neutral: 1000 } }).K.GAR.neutral, 1000);
  assert.equal(S.make({ GAR: { neutral: 1000 } }).K.GAR.base, K.GAR.base);   // 덮어쓴 칸만 바뀐다
  assert.equal(K.GAR.neutral, 1600);                                            // 원본은 그대로
});

/* ───────────────────────── 달력 ───────────────────────── */
test('달력: 주 0 은 2026-01-05(월) 00:00 관제 시각', () => {
  const t0 = kst(2026, 1, 5, 0, 0, 0);
  assert.equal(S.weekStartMs(0), t0);
  assert.equal(S.kdayOf(t0), 20458);
  assert.equal(S.weekOf(t0), 0); assert.equal(S.dowOf(t0), 0);
  assert.equal(S.kdayOf(t0 - 1), 20457); assert.equal(S.weekOf(t0 - 1), -1); assert.equal(S.dowOf(t0 - 1), 6);
  assert.equal(S.weekOf(t0 + 7 * DAY), 1);
  assert.equal(S.seasonOf(3), 0); assert.equal(S.seasonOf(4), 1); assert.equal(S.seasonOf(-1), -1);
  assert.equal(S.weekStartMs(5), t0 + 5 * 7 * DAY);
});

const BOUNDARY = [
  // [한국 시각, phase, dow, flightOk, hideNumbers, 다음 경계(한국 시각)]
  [[2026, 1, 9, 23, 59, 59], 'peace', 4, false, false, [2026, 1, 10, 0, 0, 0]],
  [[2026, 1, 10, 0, 0, 0], 'siege', 5, true, false, [2026, 1, 11, 22, 0, 0]],
  [[2026, 1, 11, 11, 59, 59], 'siege', 6, true, false, [2026, 1, 11, 22, 0, 0]],
  [[2026, 1, 11, 12, 0, 0], 'siege', 6, true, true, [2026, 1, 11, 22, 0, 0]],
  [[2026, 1, 11, 21, 57, 29], 'siege', 6, true, true, [2026, 1, 11, 22, 0, 0]],
  [[2026, 1, 11, 21, 57, 30], 'siege', 6, false, true, [2026, 1, 11, 22, 0, 0]],
  [[2026, 1, 11, 21, 59, 59], 'siege', 6, false, true, [2026, 1, 11, 22, 0, 0]],
  [[2026, 1, 11, 22, 0, 0], 'judged', 6, false, false, [2026, 1, 12, 0, 0, 0]],
  [[2026, 1, 11, 23, 59, 59], 'judged', 6, false, false, [2026, 1, 12, 0, 0, 0]],
  [[2026, 1, 12, 0, 0, 0], 'peace', 0, false, false, [2026, 1, 17, 0, 0, 0]]
];
test('달력: 경계 순간 표', () => {
  BOUNDARY.forEach(([t, phase, dow, fo, hide, next]) => {
    const ms = kst(...t), p = S.phaseAt(ms), tag = t.join(',');
    assert.equal(p.phase, phase, tag); assert.equal(p.dow, dow, tag);
    assert.equal(p.flightOk, fo, tag); assert.equal(p.hideNumbers, hide, tag);
    assert.equal(p.nextAt, kst(...next), tag);
    assert.equal(p.week, t[2] >= 12 ? 1 : 0, tag);
    assert.equal(p.kday, K.DAY0 + 7 * p.week + dow, tag);
  });
});

// 독립 기준: Intl(Asia/Seoul) 로 벽시계를 읽어 날 수를 센다(구현의 산술과 다른 길)
const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Seoul', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
function refPhase(ms) {
  const P = {}; fmt.formatToParts(new Date(ms)).forEach((x) => { if (x.type !== 'literal') P[x.type] = +x.value; });
  const days = Math.round((Date.UTC(P.year, P.month - 1, P.day) - Date.UTC(2026, 0, 5)) / DAY);
  const week = Math.floor(days / 7), dow = ((days % 7) + 7) % 7, sod = P.hour * 3600 + P.minute * 60 + P.second;
  let phase = 'peace';
  if (dow === 5 || (dow === 6 && sod < 22 * 3600)) phase = 'siege'; else if (dow === 6) phase = 'judged';
  return { days, week, dow, phase, flightOk: phase === 'siege' && !(dow === 6 && sod >= 22 * 3600 - 150), hide: dow === 6 && sod >= 12 * 3600 && sod < 22 * 3600 };
}
test('달력: 무작위 1000 순간 + 경계 주변 대조(Intl 기준)', () => {
  const r = rng(20261210), list = [];
  for (let i = 0; i < 1000; i++) list.push(Math.floor(kst(2025, 1, 1) + r() * 4 * 365 * DAY));
  for (let w = -3; w < 60; w += 7) [5 * DAY, 6 * DAY + 12 * H, 6 * DAY + 22 * H - 150000, 6 * DAY + 22 * H, 7 * DAY].forEach((o) => { for (const d of [-1000, -1, 0, 1, 999]) list.push(S.weekStartMs(w) + o + d); });
  list.forEach((ms) => {
    const p = S.phaseAt(ms), q = refPhase(ms);
    assert.equal(p.week, q.week, String(ms)); assert.equal(p.dow, q.dow, String(ms)); assert.equal(p.phase, q.phase, String(ms));
    assert.equal(p.flightOk, q.flightOk, String(ms)); assert.equal(p.hideNumbers, q.hide, String(ms));
    assert.equal(p.kday, K.DAY0 + q.days, String(ms)); assert.equal(S.weekOf(ms), q.week); assert.equal(S.dowOf(ms), q.dow); assert.equal(S.kdayOf(ms), K.DAY0 + q.days);
    assert.ok(p.nextAt > ms && p.nextAt - ms <= 7 * DAY);
  });
});
test('달력: 음수·거대·쓰레기 값도 안 깨진다(내림 의미)', () => {
  [-1e15, -DAY * 1e6, -1, 0, 1, 8.64e15, 1e18, NaN, Infinity, null, undefined, 'x'].forEach((ms) => {
    const p = S.phaseAt(ms);
    assert.ok(Number.isInteger(S.kdayOf(ms)), String(ms));
    assert.ok(['peace', 'siege', 'judged'].includes(p.phase)); assert.ok(p.dow >= 0 && p.dow <= 6, String(ms));
    assert.ok(Number.isFinite(p.week) && Number.isFinite(p.nextAt));
  });
  // 주 경계 바로 앞 1ms 는 이전 주
  assert.equal(S.weekOf(S.weekStartMs(10) - 1), 9); assert.equal(S.weekOf(S.weekStartMs(-10) - 1), -11);
  assert.equal(S.phaseAt(S.weekStartMs(-10) + 5 * DAY).phase, 'siege');
});

/* ───────────────────────── 한 사람의 점수 ───────────────────────── */
const play = (rec, kday, src, o) => S.addPoints(rec, kday, Object.assign({ side: 'a', sec: 3 }, src), o);
test('점수표: 함대전·실시간·비행·비축·비축선', () => {
  let r = S.emptyWeek();
  assert.equal(play(r, SAT, { kind: 'fleet', won: true }).added, 5);
  assert.equal(play(r, SAT, { kind: 'fleet', won: false }).added, 2);
  const third = play(r, SAT, { kind: 'fleet', won: true });
  assert.deepEqual([third.added, third.reason], [0, 'limit']);            // 하루 2판(AI·실시간 합쳐서)
  r = S.emptyWeek();
  assert.equal(play(r, SAT, { kind: 'fleet_live', won: true }).added, 6);
  assert.equal(play(r, SAT, { kind: 'fleet_live', won: false }).added, 3);
  assert.equal(play(r, SAT, { kind: 'fleet', won: true }).reason, 'limit');
  r = S.emptyWeek();
  assert.equal(play(r, SAT, { kind: 'fleet', won: true }).added, 5); assert.equal(play(r, SAT, { kind: 'fleet_live', won: true }).added, 6);
  assert.equal(play(r, SUN, { kind: 'fleet', won: true }).added, 5);       // 날이 바뀌면 다시 2판
  // 비행: 첫 성공 3+별, 다시 성공 1 (3번까지), 실패는 0 이고 '첫 성공'을 먹지 않는다
  r = S.emptyWeek();
  assert.deepEqual([play(r, SAT, { kind: 'flight', won: false, stars: 0 }).added, play(r, SAT, { kind: 'flight', won: false, stars: 3 }).reason], [0, 'fail']);
  assert.equal(play(r, SAT, { kind: 'flight', won: true, stars: 2 }).added, 5);
  assert.equal(play(r, SAT, { kind: 'flight', won: true, stars: 3 }).added, 1);
  assert.equal(play(r, SAT, { kind: 'flight', won: true, stars: 3 }).added, 1);
  assert.equal(play(r, SAT, { kind: 'flight', won: true, stars: 3 }).added, 1);
  assert.equal(play(r, SAT, { kind: 'flight', won: true, stars: 3 }).reason, 'limit');
  [0, 1, 2, 3].forEach((st) => assert.equal(play(S.emptyWeek(), SAT, { kind: 'flight', won: true, stars: st }).added, 3 + st));
  assert.deepEqual(r.d[SAT], [0, 0, 8, 4, 0]);
  // 비축: 40 = 1점 · 하루 4 · 주말 6
  r = S.emptyWeek();
  assert.deepEqual([play(r, SAT, { kind: 'stock', units: 39 }).added, play(r, SAT, { kind: 'stock', units: 40 }).added, play(r, SAT, { kind: 'stock', units: 79 }).added], [0, 1, 1]);
  assert.equal(play(r, SAT, { kind: 'stock', units: 4000 }).added, 2);    // 하루 4 (1+1 먹었다)
  assert.equal(play(r, SAT, { kind: 'stock', units: 4000 }).added, 0);
  assert.equal(play(r, SUN, { kind: 'stock', units: 4000 }).added, 2);    // 주말 6
  assert.equal(play(r, SUN, { kind: 'stock', units: 4000 }).added, 0);
  assert.equal(S.coreTotal(r), 0);                                         // 비축은 함대·비행 점수가 아니다
  // 비축선: 0~5 한 번, 한도 밖
  r = S.emptyWeek();
  const c = play(r, SAT, { kind: 'convoy', pips: 3 });
  assert.deepEqual([c.added, c.today, c.week], [3, 0, 3]);
  assert.equal(play(r, SAT, { kind: 'convoy', pips: 3 }).reason, 'dup');
  assert.equal(play(S.emptyWeek(), SAT, { kind: 'convoy', pips: 6 }).reason, 'bad');
  assert.equal(play(S.emptyWeek(), SAT, { kind: 'convoy', pips: 5 }).added, 5);
  // 주말 밖(평일)은 점수 없음
  [MON, FRI, K.DAY0 + 7].forEach((kd) => assert.equal(play(S.emptyWeek(), kd, { kind: 'fleet', won: true }).reason, 'not_window'));
  assert.equal(S.flightPoints({ won: true, stars: 3 }, true), 6); assert.equal(S.flightPoints({ won: false, stars: 3 }, true), 0);
  assert.equal(S.flightPoints({ won: true, hearts: 3, stats: { hits: 0 } }, true), 6); assert.equal(S.flightPoints({ won: true, hearts: 1, stats: { hits: 2 } }, false), 1);
});
test('점수표: 합산 한도 24/일 · 48/주말 · 신규 12/일 · 방향(공격/방어) 기록', () => {
  const r = S.emptyWeek();
  play(r, SAT, { kind: 'fleet_live', won: true });                   // 6
  play(r, SAT, { kind: 'fleet_live', won: true }, null);             // 6 -> 12
  play(r, SAT, { kind: 'flight', won: true, stars: 3, side: 'd', sec: 2 });   // 6 -> 18
  [1, 2, 3].forEach(() => play(r, SAT, { kind: 'flight', won: true, stars: 1 }));   // +3 -> 21
  const s = play(r, SAT, { kind: 'stock', units: 400, side: 'd', sec: 2 });   // 4 -> 25 : 3 만 들어간다
  assert.deepEqual([s.added, s.today, s.reason], [3, 24, 'cap']);
  assert.equal(play(r, SAT, { kind: 'flight', won: true, stars: 3 }).added, 0);
  assert.equal(S.weekTotal(r), 24);
  const sp = S.splitOf(r);
  assert.deepEqual(sp, { a: { 3: 15 }, d: { 2: 9 } });
  // 신규 계정: 하루 12
  const n = S.emptyWeek();
  play(n, SAT, { kind: 'fleet_live', won: true }, { newAcct: true }); play(n, SAT, { kind: 'fleet_live', won: true }, { newAcct: true });
  const n3 = play(n, SAT, { kind: 'flight', won: true, stars: 3 }, { newAcct: true });
  assert.deepEqual([n3.added, n3.today], [0, 12]);
  play(n, SUN, { kind: 'flight', won: true, stars: 3 }, { newAcct: true }); play(n, SUN, { kind: 'fleet_live', won: true }, { newAcct: true }); play(n, SUN, { kind: 'stock', units: 400 }, { newAcct: true });
  assert.equal(S.weekTotal(n), 24);
  // 하루 24 가 아니라 틀어진 기록(일 합 20 + 오늘 한도)에서도 주말 48 을 못 넘는다
  const w = S.emptyWeek(); w.d[SAT] = [10, 2, 10, 2, 4]; w.d[SUN] = [0, 0, 0, 0, 0];
  const big = play(w, SUN, { kind: 'fleet_live', won: true });
  assert.ok(S.weekTotal(w) <= 48 && big.today <= 24);
});
test('점수표: 날 안의 순서를 바꿔도 하루 합은 같다(속성) · 한도를 넘지 않는다', () => {
  const r = rng(7);
  const mk = () => {
    const kinds = ['fleet', 'fleet_live', 'flight', 'stock', 'flight_fail'];
    const n = 3 + Math.floor(r() * 9), L = [];
    for (let i = 0; i < n; i++) {
      const k = kinds[Math.floor(r() * kinds.length)];
      if (k === 'fleet' || k === 'fleet_live') L.push({ kind: k, won: r() < 0.6 });
      else if (k === 'flight') L.push({ kind: 'flight', won: true, stars: Math.floor(r() * 4) });
      else if (k === 'flight_fail') L.push({ kind: 'flight', won: false, stars: 0 });
      else L.push({ kind: 'stock', units: Math.floor(r() * 200) });
    }
    return L;
  };
  const run = (L, day) => { const rec = S.emptyWeek(); L.forEach((x) => play(rec, day, x)); return rec; };
  for (let t = 0; t < 400; t++) {
    const L = mk(), base = S.weekTotal(run(L, SAT));
    assert.ok(base <= 24);
    for (let p = 0; p < 12; p++) {   // 종류 안 순서는 지키고 종류끼리만 섞는다
      const lane = (x) => (x.kind === 'fleet_live' ? 'fleet' : x.kind);   // 함대전은 AI·실시간이 하루 2판을 나눠 쓴다
      const lanes = {}; L.forEach((x) => { (lanes[lane(x)] = lanes[lane(x)] || []).push(x); });
      const order = L.map(lane); for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
      const used = {}; const M = order.map((k) => lanes[k][(used[k] = (used[k] || 0) + 1) - 1]);
      assert.equal(S.weekTotal(run(M, SAT)), base);
    }
    // 아무렇게나 섞어도(종류 안 순서도 깨서) 한도는 지킨다 — 이틀 합 48
    const both = S.emptyWeek();
    for (let i = 0; i < 3; i++) [SAT, SUN].forEach((d) => mk().forEach((x) => play(both, d, x)));
    assert.ok(both.d[SAT] === undefined || both.d[SAT][0] + both.d[SAT][2] + both.d[SAT][4] <= 24);
    assert.ok(S.weekTotal(both) <= 48);
  }
});
test('점수표: 쓰레기 입력은 0점이고 던지지 않으며 기록을 건드리지 않는다', () => {
  const junk = [
    null, undefined, 5, 'x', [], {}, { kind: 'nope', side: 'a', sec: 3 }, { kind: 'fleet', side: 'a', sec: 3 }, { kind: 'fleet', side: 'z', sec: 3, won: true },
    { kind: 'fleet', side: 'a', sec: 9, won: true }, { kind: 'fleet', side: 'a', sec: '3', won: true }, { kind: 'fleet', side: 'a', sec: 3, won: 'true' },
    { kind: 'flight', side: 'a', sec: 3, won: true, stars: 9 }, { kind: 'flight', side: 'a', sec: 3, won: true, stars: -1 }, { kind: 'flight', side: 'a', sec: 3, won: true, stars: NaN },
    { kind: 'flight', side: 'a', sec: 3, won: true, stars: 1.5 }, { kind: 'flight', side: 'a', sec: 3, won: true, stars: '2' },
    { kind: 'stock', side: 'a', sec: 3, units: -40 }, { kind: 'stock', side: 'a', sec: 3, units: NaN }, { kind: 'stock', side: 'a', sec: 3, units: '400' }, { kind: 'stock', side: 'a', sec: 3, units: Infinity },
    { kind: 'convoy', side: 'a', sec: 3, pips: -1 }, { kind: 'convoy', side: 'a', sec: 3, pips: 2.5 }, { kind: 'convoy', side: 'a', sec: 3, pips: NaN }, { kind: '__proto__', side: 'a', sec: 3 }
  ];
  junk.forEach((src) => {
    const rec = S.emptyWeek(), before = JSON.stringify(rec);
    let res; assert.doesNotThrow(() => { res = S.addPoints(rec, SAT, src); });
    assert.equal(res.added, 0, JSON.stringify(src)); assert.equal(JSON.stringify(rec), before, JSON.stringify(src));
  });
  [NaN, -5, 1.5, '20463', null, Infinity].forEach((kd) => { const rec = S.emptyWeek(); assert.equal(S.addPoints(rec, kd, { kind: 'fleet', side: 'a', sec: 3, won: true }).added, 0); assert.deepEqual(rec, S.emptyWeek()); });
  [null, undefined, 5, 'x'].forEach((rec) => assert.equal(S.addPoints(rec, SAT, { kind: 'fleet', side: 'a', sec: 3, won: true }).added, 0));
});

/* ───────────────────────── 점수 · 수비대 ───────────────────────── */
test('점수: 골든 벡터', () => {
  assert.equal(S.scoreMilli([]), 0); assert.equal(S.scoreMilli([10]), 10000);
  assert.equal(S.scoreMilli([10, 10]), 10000 + 7070);
  assert.equal(S.scoreMilli([1, 10, 5]), 10000 + 5 * 707 + 577);       // 정렬은 내림차순
  assert.equal(S.scoreMilli(Array(8).fill(10)), 43710);
  assert.equal(S.scoreMilli(Array(9).fill(10)), 43710 + 1000);         // 9번째부터 꼬리 100
  assert.equal(S.scoreMilli(Array(30).fill(2)), 2 * 4371 + 22 * 2 * 100);
  assert.equal(S.scoreMilli([NaN, -3, 'x', 0, null, 4.9]), 4000);       // 쓰레기는 무시, 소수는 내림
  assert.equal(S.scoreMilli('nope'), 0);
  assert.equal(S.catchupMilli(0, 0), 0); assert.equal(S.catchupMilli(1, 1), 0); assert.equal(S.catchupMilli(2, 1), 120);
  assert.equal(S.catchupMilli(2, 0), 240); assert.equal(S.catchupMilli(3, 0), 360); assert.equal(S.catchupMilli(4, 0), 360); assert.equal(S.catchupMilli(0, 3), 0);
  assert.deepEqual([null, undefined, NaN, 0, 5, 6, 7, 15, 16, 400].map(S.gOf), [12, 12, 12, 12, 12, 12, 14, 30, 30, 30]);
  assert.equal(S.mulMilli(12345, 120), Math.floor(12345 * 1120 / 1000));
  // 수비대(G=12): 중립 1.6G · 1곳 13 · 2곳 11 · 3곳 round(1.1·12·0.7=9.24)=9 · 4곳 7 · 보강 ≤ 5
  assert.equal(S.garrisonMilli({ G: 12 }), 19200); assert.equal(S.garrisonMilli({ G: 12, owner: null, fort: 5 }), 19200);
  assert.deepEqual([1, 2, 3, 4].map((h) => S.garrisonMilli({ G: 12, owner: 'commons', heldByOwner: h })), [13000, 11000, 9000, 7000]);
  assert.equal(S.garrisonMilli({ G: 12, owner: 'commons', heldByOwner: 4, fort: 99 }), 12000);
  assert.equal(S.garrisonMilli({ G: 30, owner: 'commons', heldByOwner: 1, fort: 12 }), (33 + 12) * 1000);
  assert.deepEqual([12, 20, 30].map(S.fortCap), [5, 8, 12]);
  [S.garrisonMilli({ G: NaN, owner: 'commons', heldByOwner: 9, fort: -4 })].forEach((v) => assert.ok(Number.isInteger(v) && v > 0));
});
test('점수: 단조 — 누가 점수를 더 내면 연합 점수는 절대 줄지 않는다(20,000 건)', () => {
  const r = rng(99);
  for (let i = 0; i < 20000; i++) {
    const n = Math.floor(r() * 14), p = Array.from({ length: n }, () => Math.floor(r() * 49));
    const s0 = S.scoreMilli(p);
    const q = p.slice(); const add = 1 + Math.floor(r() * 48);
    if (n && r() < 0.5) { const j = Math.floor(r() * n); q[j] += add; } else q.push(add);
    assert.ok(S.scoreMilli(q) >= s0, `case ${i}`);                                              // 절대 줄지 않는다
    const tail0 = p.filter((v) => v >= 1).sort((x, y) => y - x).slice(8).reduce((a, v) => a + v, 0);
    if (tail0 + add <= K.TAIL_PTS && p.length < 8) assert.ok(S.scoreMilli(q) >= s0 + add * K.TAIL, `case ${i}`);   // 꼬리 상한 아래에서는 최소 꼬리 몫만큼 는다
  }
});
test('점수: 한 사람의 점수를 계정 둘로 쪼개면 오르지 않는다 · 꼬리 구간에서는 같다', () => {
  const r = rng(5); let strictLoss = 0, equal = 0, N = 0;
  for (let i = 0; i < 20000; i++) {
    const n = 1 + Math.floor(r() * 14), p = Array.from({ length: n }, () => 1 + Math.floor(r() * 48));
    const j = Math.floor(r() * n), P = p[j]; if (P < 2) continue;
    const a = 1 + Math.floor(r() * (P - 1)), q = p.slice(); q[j] = a; q.push(P - a);
    const before = S.scoreMilli(p), after = S.scoreMilli(q); N++;
    assert.ok(after <= before, `split raised the score: ${JSON.stringify(p)} -> ${JSON.stringify(q)}`);
    if (after < before) strictLoss++; else equal++;
  }
  console.log(`# split: n=${N} strictly-lower=${strictLoss} equal(tail)=${equal}`);
  assert.ok(strictLoss > 0 && equal > 0);
  // 한도(48)를 꽉 채운 1등이 24+24 로 쪼개면 7,032 milli 손해
  assert.equal(S.scoreMilli([48]) - S.scoreMilli([24, 24]), 48000 - (24000 + 24 * 707));
  // 이미 열 명이 기둥(여덟)과 꼬리를 채운 뒤의 사람은 쪼개도 그대로다
  const crowd = Array(10).fill(30);
  assert.equal(S.scoreMilli(crowd.concat([10])), S.scoreMilli(crowd.concat([5, 5])));
});
test('점수: 한도를 채운 계정 8개 = 기둥 천장, 그 뒤 계정은 꼬리 몫만 — 꼬리에도 상한(core-2)', () => {
  assert.equal(S.scoreMilli(Array(8).fill(48)), 48 * 4371);                 // 209,808 milli ≈ 210점
  assert.equal(S.scoreMilli(Array(8).fill(53)), 53 * 4371);                 // 비축선 5 까지: 231,663
  // 꼬리 상한 아래에서는 계정 하나당 48 × 100
  for (let n = 9; n <= 8 + K.TAIL_PTS / 48; n++) assert.equal(S.scoreMilli(Array(n).fill(48)) - S.scoreMilli(Array(n - 1).fill(48)), 48 * K.TAIL);
  // 상한을 넘으면 계정을 아무리 늘려도 그대로다 — 1,000 계정도 천장
  const ceil = 48 * 4371 + K.TAIL * K.TAIL_PTS;
  assert.equal(S.scoreMilli(Array(8 + K.TAIL_PTS / 48).fill(48)), ceil);
  [20, 100, 1000, 100000].forEach((n) => assert.equal(S.scoreMilli(Array(n).fill(48)), ceil));
  assert.equal(S.scoreMilli(Array(100).fill(48).concat([1])), ceil);         // 점수 1점도 더 낼 수는 있어도 천장은 넘지 못한다
  assert.ok(ceil / 1000 < 240);                                              // 문서의 '약 210점' 천장은 기둥 몫, 상한 포함 233.8점
  // 단조는 유지(상한은 덜 오를 뿐 내려가지 않는다)
  const grow = []; let prev = 0; for (let n = 0; n < 60; n++) { grow.push(48); const v = S.scoreMilli(grow); assert.ok(v >= prev); prev = v; }
  // 정직한 60명(12점)도 기둥 8 + 꼬리(52×12 = 624 점이 상한 240 으로)
  assert.equal(S.scoreMilli(Array(60).fill(12)), 12 * 4371 + K.TAIL * K.TAIL_PTS);
});

/* ───────────────────────── 무인 함대 ───────────────────────── */
const GOLDEN = [
  [0, 2, 'league', 'a', 3222794956, 1075311311, 1672545291, 417, 9000, 22500],
  [0, 3, 'choir', 'd', 968940530, 968940531, 1682023888, 545, 3816, 9540],
  [0, 4, 'league', 'a', 2512967506, 365483861, 693294226, 625, 13500, 33750],
  [0, 5, 'choir', 'd', 963715644, 963715645, 727138481, 69, 1524, 3810],
  [1, 3, 'assembly', 'd', 554541050, 554541051, 2014896613, 730, 4704, 11760],
  [1, 4, 'commons', 'a', 3854530174, 1707046529, 1895465969, 397, 8568, 21420],
  [1, 5, 'assembly', 'd', 1385133384, 1385133385, 2017761637, 892, 5472, 13680],
  [1, 2, 'commons', 'a', 3431540788, 1284057143, 2049330039, 757, 16344, 40860],
  [2, 4, 'choir', 'a', 2595333134, 447849489, 1572292817, 95, 2052, 5130],
  [2, 5, 'league', 'd', 4153337830, 2005854185, 992171846, 666, 4392, 10980],
  [2, 2, 'choir', 'a', 2264194288, 116710643, 889842172, 219, 4728, 11820],
  [2, 3, 'league', 'd', 3607863028, 1460379383, 675000371, 45, 1416, 3540],
  [3, 5, 'commons', 'd', 2487276668, 339793023, 1816401094, 508, 3636, 9090],
  [3, 2, 'assembly', 'a', 1204897466, 1204897467, 1306017856, 143, 3084, 7710],
  [3, 3, 'commons', 'd', 1113870846, 1113870847, 1111585598, 123, 1788, 4470],
  [3, 4, 'assembly', 'a', 2279780940, 132297295, 1653844414, 222, 4788, 11970],
  [4, 2, 'league', 'a', 2133260064, 2133260065, 608240318, 686, 14808, 37020],
  [4, 3, 'choir', 'd', 3571762086, 1424278441, 1803150453, 104, 1692, 4230],
  [4, 4, 'league', 'a', 1656100638, 1656100639, 1555185594, 963, 20796, 51990],
  [4, 5, 'choir', 'd', 2095372424, 2095372425, 1390037122, 474, 3468, 8670],
  [5, 3, 'assembly', 'd', 440928182, 440928183, 333896176, 614, 4140, 10350],
  [5, 4, 'commons', 'a', 2762932722, 615449077, 53623269, 700, 15120, 37800],
  [5, 5, 'assembly', 'd', 3787837852, 1640354207, 1668377560, 850, 5280, 13200],
  [5, 2, 'commons', 'a', 3718812096, 1571328451, 473246181, 408, 8808, 22020],
  [17, 4, 'choir', 'a', 1261692056, 1261692057, 501054527, 974, 21036, 52590],
  [17, 5, 'league', 'd', 3729623468, 1582139823, 510457772, 825, 5160, 12900],
  [17, 2, 'choir', 'a', 1550230486, 1550230487, 2108158262, 210, 4536, 11340],
  [17, 3, 'league', 'd', 960151134, 960151135, 463368031, 126, 1800, 4500],
  [52, 5, 'commons', 'd', 3839845686, 1692362041, 1730149231, 811, 5088, 12720],
  [52, 2, 'assembly', 'a', 3943313204, 1795829559, 1163747687, 102, 2196, 5490],
  [52, 3, 'commons', 'd', 1504570868, 1504570869, 1390959606, 36, 1368, 3420],
  [52, 4, 'assembly', 'a', 445082178, 445082179, 1135457921, 598, 12912, 32280],
  [100, 2, 'league', 'a', 1128830441, 1128830442, 1671690451, 431, 9300, 23250],
  [100, 3, 'choir', 'd', 3487263361, 1339779716, 1036641631, 25, 1320, 3300],
  [100, 4, 'league', 'a', 287205687, 287205688, 1698824063, 937, 20232, 50580],
  [100, 5, 'choir', 'd', 3438219595, 1290735950, 171992039, 219, 2244, 5610],
  [1234, 3, 'assembly', 'd', 2736142123, 588658478, 1777258081, 599, 4068, 10170],
  [1234, 4, 'commons', 'a', 369245221, 369245222, 1869324709, 252, 5436, 13590],
  [1234, 5, 'assembly', 'd', 4214998329, 2067514684, 993784333, 542, 3792, 9480],
  [1234, 2, 'commons', 'a', 462565771, 462565772, 1124902353, 575, 12420, 31050],
  [4000, 4, 'choir', 'a', 485258176, 485258177, 1293324138, 106, 2280, 5700],
  [4000, 5, 'league', 'd', 2046321956, 2046321957, 201875288, 615, 4152, 10380],
  [4000, 2, 'choir', 'a', 2254360094, 106876449, 777349585, 12, 252, 630],
  [4000, 3, 'league', 'd', 2913276758, 765793113, 963341812, 433, 3276, 8190],
  [99999, 5, 'commons', 'd', 4107762734, 1960279089, 59967358, 451, 3360, 8400],
  [99999, 2, 'assembly', 'a', 3990118812, 1842635167, 1364454811, 720, 15552, 38880],
  [99999, 3, 'commons', 'd', 3643757548, 1496273903, 320072162, 410, 3168, 7920],
  [99999, 4, 'assembly', 'a', 3335743114, 1188259469, 1332100376, 607, 13104, 32760],
  [-1, 2, 'league', 'a', 49761866, 49761867, 1168364611, 414, 8940, 22350],
  [-1, 3, 'choir', 'd', 3654005028, 1506521383, 1054940432, 546, 3816, 9540],
  [-1, 4, 'league', 'a', 1199610820, 1199610821, 1664882783, 564, 12180, 30450],
  [-1, 5, 'choir', 'd', 3250977018, 1103493373, 544227895, 211, 2208, 5520],
  [-7, 3, 'assembly', 'd', 2602371631, 454887986, 2025165278, 136, 1848, 4620],
  [-7, 4, 'commons', 'a', 3527745137, 1380261492, 922332157, 747, 16128, 40320],
  [-7, 5, 'assembly', 'd', 1244863669, 1244863670, 2074287863, 648, 4308, 10770],
  [-7, 2, 'commons', 'a', 1472047807, 1472047808, 1280828032, 484, 10452, 26130]
];
// 독립 기준: BigInt 로 다시 계산(SQL 로 옮기는 사람이 같은 벡터를 쓴다)
function refDrone(week, sec, bloc, side, G) {
  let h = 0x811c9dc5n; for (const ch of `siege|${week}|${sec}|${bloc}|${side}`) { h ^= BigInt(ch.charCodeAt(0)); h = (h * 0x01000193n) & 0xffffffffn; }
  const x0 = (h % 2147483646n) + 1n, x1 = (x0 * 48271n) % 2147483647n, u = x1 % 1001n;
  const r = side === 'a' ? K.DRONE.a : K.DRONE.d;
  return { h: Number(h), x0: Number(x0), x1: Number(x1), u: Number(u), v: BigInt(G) * (BigInt(r.lo) + ((BigInt(r.hi - r.lo) * u) / 1000n)) };
}
test('무인 함대: 골든 표 56행(SQL 대조용) — 구현과 BigInt 재계산이 모두 같다', () => {
  assert.ok(GOLDEN.length >= 40);
  GOLDEN.forEach(([week, sec, bloc, side, h, x0, x1, u, v12, v30]) => {
    const p = S.droneParts(week, sec, bloc, side);
    assert.deepEqual([p.h, p.x0, p.x1, p.u], [h, x0, x1, u], `${week}|${sec}|${bloc}|${side}`);
    assert.equal(S.droneMilli(12, week, sec, bloc, side), v12); assert.equal(S.droneMilli(30, week, sec, bloc, side), v30);
    const q = refDrone(week, sec, bloc, side, 12), q30 = refDrone(week, sec, bloc, side, 30);
    assert.deepEqual([q.h, q.x0, q.x1, q.u], [h, x0, x1, u]); assert.equal(q.v, BigInt(v12)); assert.equal(q30.v, BigInt(v30));
  });
  assert.equal(new Set(GOLDEN.map((x) => x[2])).size, 4); assert.equal(new Set(GOLDEN.map((x) => x[1])).size, 4); assert.equal(new Set(GOLDEN.map((x) => x[3])).size, 2);
});
test('무인 함대: 범위 · 2^53 · 결정성', () => {
  assert.ok(2147483646 * 48271 < 2 ** 53);                                  // 곱의 최댓값이 정확한 정수 범위 안
  const r = rng(3);
  for (let i = 0; i < 5000; i++) {
    const week = Math.floor(r() * 1e6) - 1000, sec = 2 + Math.floor(r() * 4), bloc = K.BLOCS[Math.floor(r() * 4)], side = r() < 0.5 ? 'a' : 'd', G = 12 + Math.floor(r() * 19);
    const p = S.droneParts(week, sec, bloc, side), rg = side === 'a' ? K.DRONE.a : K.DRONE.d, v = S.droneMilli(G, week, sec, bloc, side);
    assert.ok(p.x0 >= 1 && p.x0 <= 2147483646 && p.u >= 0 && p.u <= 1000);
    assert.ok(v >= G * rg.lo && v <= G * rg.hi && Number.isInteger(v));
    assert.equal(v, Number(refDrone(week, sec, bloc, side, G).v));
    assert.equal(v, S.droneMilli(G, week, sec, bloc, side));
  }
  // 극단: u = 0 과 u = 1000 이 실제로 나오는 입력을 찾아 경계값을 잰다
  let lo = null, hi = null; for (let w = 0; w < 400000 && (lo === null || hi === null); w++) { const u = S.droneParts(w, 2, 'commons', 'a').u; if (u === 0 && lo === null) lo = w; if (u === 1000 && hi === null) hi = w; }
  assert.ok(lo !== null && hi !== null);
  assert.equal(S.droneMilli(12, lo, 2, 'commons', 'a'), 12 * K.DRONE.a.lo); assert.equal(S.droneMilli(12, hi, 2, 'commons', 'a'), 12 * K.DRONE.a.hi);
  // 평균은 범위 한가운데 근처
  let sum = 0; for (let w = 0; w < 20000; w++) sum += S.droneMilli(12, w, 3, 'league', 'd');
  assert.ok(Math.abs(sum / 20000 / 12 - (K.DRONE.d.lo + K.DRONE.d.hi) / 2) < 15);
});

/* ───────────────────────── 목표 ───────────────────────── */

function refFnv(str) { let h = 0x811c9dc5n; for (const ch of str) { h ^= BigInt(ch.charCodeAt(0)); h = (h * 0x01000193n) & 0xffffffffn; } return Number(h); }
test('목표: 자동 목표', () => {
  const none = { 2: null, 3: null, 4: null, 5: null };
  assert.equal(S.autoTarget(0, 0, none), 2); assert.equal(S.autoTarget(0, 1, none), 3); assert.equal(S.autoTarget(1, 0, none), 3);
  assert.equal(S.autoTarget(3, 3, none), 4);                                  // (3+3) mod 4 = 2 → 성채 목록의 셋째 = 섹터 4
  assert.deepEqual([0, 1, 2, 3].map((b) => S.autoTarget(8, b, none)), [2, 3, 4, 5]);   // 한 주에 서로 다른 성채로 흩어진다
  assert.equal(S.autoTarget(-1, 0, none), 5);                                 // 음수 주도 내림 나머지
  const o = { 2: 'commons', 3: null, 4: 'league', 5: null };
  assert.equal(S.autoTarget(1, 0, o), 4); assert.equal(S.autoTarget(5, 0, o), 5);   // commons 의 후보 [3,4,5]
  assert.equal(S.autoTarget(1, 1, o), 5);                                     // league 의 후보 [2,3,5], (1+1) mod 3 = 2
  assert.equal(S.autoTarget(0, 0, o), S.autoTarget(0, 0, none)); assert.equal(S.autoTarget(8, 1, o), S.autoTarget(8, 1, none));   // 시즌 첫 주는 지난 시즌 보유를 보지 않는다(core-1)
  assert.equal(S.autoTarget(1, 0, ['commons', null, 'league', null]), 4);   // 배열 형태도 받는다
  assert.equal(S.autoTarget(7, 0, { 2: 'commons', 3: 'commons', 4: 'commons', 5: 'commons' }), null);
  assert.equal(S.autoTarget(7, 9, none), null);
});
test('목표: 표 규칙(중립 먼저 → 수비대 낮은 쪽 → 주 해시)', () => {
  const owners = { 2: 'league', 3: null, 4: 'assembly', 5: 'choir' };
  const ctx = (o) => Object.assign({ week: 5, blocIndex: 0, owners, garrison: { 2: 13000, 3: 19200, 4: 11000, 5: 9000 } }, o);
  assert.equal(S.pickTarget({ 2: 3, 3: 1 }, ctx()), 2);                      // 표가 많은 쪽
  assert.equal(S.pickTarget({ 2: 2, 3: 2 }, ctx()), 3);                      // 같으면 중립 먼저(수비대는 더 높아도)
  assert.equal(S.pickTarget({ 2: 1, 4: 1 }, ctx()), 4);                      // 둘 다 가진 성채면 수비대 낮은 쪽
  const same = ctx({ garrison: { 2: 11000, 4: 11000 } }), want = [2, 4].sort((a, b) => refFnv('siege|vote|5|commons|' + a) - refFnv('siege|vote|5|commons|' + b))[0];
  assert.equal(S.pickTarget({ 2: 1, 4: 1 }, same), want);                    // 끝까지 같으면 주 해시
  const other = S.pickTarget({ 2: 1, 4: 1 }, ctx({ week: 6, garrison: { 2: 11000, 4: 11000 } }));
  assert.equal(other, [2, 4].sort((a, b) => refFnv('siege|vote|6|commons|' + a) - refFnv('siege|vote|6|commons|' + b))[0]);
  assert.equal(S.pickTarget({ 2: 5 }, ctx({ owners: { 2: 'commons', 3: null, 4: 'assembly', 5: 'choir' } })), S.autoTarget(5, 0, { 2: 'commons', 3: null, 4: 'assembly', 5: 'choir' }));   // 내 성채에 던진 표는 무효
  assert.equal(S.pickTarget({}, ctx()), S.autoTarget(5, 0, owners)); assert.equal(S.pickTarget(null, ctx()), S.autoTarget(5, 0, owners));
  assert.equal(S.pickTarget({ 3: 9 }, ctx({ week: 8 })), S.autoTarget(8, 0, owners));   // 시즌 첫 주(주 % 4 == 0)는 모두 자동
  assert.equal(S.pickTarget({ 3: 9 }, ctx({ owners: { 2: 'commons', 3: 'commons', 4: 'commons', 5: 'commons' } })), null);
});

/* ───────────────────────── 판정 ───────────────────────── */
const held0 = { commons: 0, league: 0, assembly: 0, choir: 0 };
const J = (o) => S.judgeKeep(Object.assign({ week: 11, sec: 2, G: 12, owner: null, held: held0, fort: 0, attackers: [], a: {}, d: {} }, o));
const dr = (G, w, sec, b, side) => Number(refDrone(w, sec, b, side, G).v);
function findWeek(pred, max) { for (let w = 0; w < (max || 400000); w++) { const r = pred(w); if (r) return { w, r }; } throw new Error('no week'); }
test('판정: 중립 · 공격은 엄격히 커야 · 공격자 없음', () => {
  const none = J({});
  assert.deepEqual([none.owner, none.flipped, none.atkBloc, none.atkMilli, none.defMilli, none.garrisonMilli], [null, false, null, 0, 19200, 19200]);
  const r = J({ attackers: ['commons'], a: { commons: [30] } });
  assert.equal(r.atkMilli, dr(12, 11, 2, 'commons', 'a') + 30000); assert.equal(r.defMilli, 19200);
  assert.deepEqual([r.owner, r.flipped, r.atkBloc], ['commons', true, 'commons']);
  // 공격 점수 == 수비 점수 → 그대로(중립은 중립). 한 점 더 → 이어받는다
  const { w, r: p } = findWeek((wk) => { const v = dr(12, wk, 2, 'commons', 'a'); return v <= 18200 && (19200 - v) % 1000 === 0 ? (19200 - v) / 1000 : 0; });
  const eq = J({ week: w, attackers: ['commons'], a: { commons: [p] } }), up = J({ week: w, attackers: ['commons'], a: { commons: [p + 1] } });
  assert.equal(eq.atkMilli, eq.defMilli); assert.deepEqual([eq.flipped, eq.owner], [false, null]);
  assert.deepEqual([up.flipped, up.owner], [true, 'commons']);
});
test('판정: 가진 성채 — 수비대 + 방어 점수, 따라잡기, 보강 한도', () => {
  const held = { commons: 1, league: 2, assembly: 0, choir: 0 };
  const w = 33, g = 12;
  const r = J({ week: w, owner: 'league', held, fort: 99, attackers: ['assembly', 'league'], a: { assembly: [5] }, d: { league: [8, 3] } });
  const garr = S.garrisonMilli({ G: g, owner: 'league', heldByOwner: 2, fort: S.fortCap(g) });
  assert.equal(r.garrisonMilli, garr); assert.equal(garr, (11 + 5) * 1000);                // 보강은 한도(5)까지만
  const defBase = dr(g, w, 2, 'league', 'd') + 8 * 1000 + 3 * 707;
  assert.equal(r.defMilli, garr + Math.floor(defBase * (1000 + 0) / 1000));               // 가진 쪽은 선두(2곳)라 따라잡기 0
  const atkBase = dr(g, w, 2, 'assembly', 'a') + 5000;
  assert.equal(r.atkMilli, Math.floor(atkBase * (1000 + 240) / 1000));                    // 0곳 대 선두 2곳 = +240 천분율
  assert.equal(r.atkBloc, 'assembly');                                                    // 가진 연합 자신은 공격자가 될 수 없다
  const c3 = J({ week: w, owner: null, held: { commons: 0, league: 3, assembly: 1, choir: 0 }, attackers: ['commons'], a: { commons: [20] } });
  assert.equal(c3.atkMilli, Math.floor((dr(g, w, 2, 'commons', 'a') + 20000) * 1360 / 1000));   // 상한 +360
});
test('판정: 공격자 둘 — 높은 쪽이 도전자, 같으면 ① 덜 가진 쪽 ② 해시', () => {
  const r = J({ attackers: ['choir', 'commons'], a: { commons: [40], choir: [5] } });
  assert.equal(r.atkBloc, 'commons'); assert.ok(r.atk.commons > r.atk.choir);
  // 점수가 똑같은 두 연합(드론 값이 같은 주를 찾는다, 사람 없음, 보유 수 같음) → 해시가 작은 쪽
  const { w } = findWeek((wk) => dr(12, wk, 2, 'commons', 'a') === dr(12, wk, 2, 'league', 'a') ? 1 : 0, 600000);
  const t = J({ week: w, attackers: ['league', 'commons'] });
  assert.equal(t.atk.commons, t.atk.league);
  const want = ['commons', 'league'].sort((a, b) => refFnv(`siege|tie|${w}|2|${a}`) - refFnv(`siege|tie|${w}|2|${b}`))[0];
  assert.equal(t.atkBloc, want);
  assert.equal(J({ week: w, attackers: ['commons', 'league'] }).atkBloc, want);          // 순서와 무관
  // 보유 수가 다르면 덜 가진 쪽(점수가 같은 경우만 — 같은 점수를 사람 점수로 맞춘다)
  const h2 = { commons: 1, league: 1, assembly: 1, choir: 1 };   // 모두 같으면 해시
  assert.equal(J({ week: w, held: h2, attackers: ['commons', 'league'] }).atkBloc, want);
});
test('판정: stepWorld · judgeWeek — 한 식, 한 세계', () => {
  // 중간 시즌 주(주 % 4 != 0)의 빈 세계에서 내가 한 곳에 48점
  const w1 = 1001, my = { bloc: 'commons', target: 3, a: { 3: 48 }, d: {}, fort: {} };
  const r = S.stepWorld(S.emptyWorld(), w1 - (w1 % 4) + 1, my);
  const k3 = r.results.find((x) => x.sec === 3);
  assert.deepEqual([k3.owner, k3.flipped, r.world.held[3].b, r.world.held[3].since, r.world.held[3].k], ['commons', true, 'commons', w1 - (w1 % 4) + 1, 1]);
  assert.deepEqual(r.keeperMe, [3]);
  // 내 점수는 내 연합에만: 같은 점수로 league 가 하면 league 가 가진다
  const r2 = S.stepWorld(S.emptyWorld(), w1 - (w1 % 4) + 1, { bloc: 'league', target: 3, a: { 3: 48 } });
  assert.equal(r2.world.held[3].b, 'league');
  // 같은 주를 다시 돌려도 안 바뀐다
  const again = S.stepWorld(r.world, w1 - (w1 % 4) + 1, my);
  assert.equal(again.skipped, true); assert.deepEqual(again.world, r.world);
  // 목표가 틀리면(내 성채·시즌 첫 주) 자동 목표로
  const ws = 1004;   // 시즌 첫 주
  const r3 = S.stepWorld(S.emptyWorld(), ws, { bloc: 'choir', target: 2, a: { 2: 40, 5: 40 } });
  const auto = S.autoTarget(ws, 3, { 2: null, 3: null, 4: null, 5: null });
  assert.equal(r3.results.find((x) => x.sec === auto).owner === 'choir', true);
  // 방어: 가진 성채에 d 점수와 보강
  const held = S.stepWorld(r.world, w1 - (w1 % 4) + 2, { bloc: 'commons', target: 2, d: { 3: 20 }, fort: { 3: 99 } });
  const k3b = held.results.find((x) => x.sec === 3);
  assert.equal(k3b.garrisonMilli, S.garrisonMilli({ G: 12, owner: 'commons', heldByOwner: 1, fort: S.fortCap(12) }));
});
const myAt = (k) => ({ bloc: K.BLOCS[(k * 7) % 4], target: 2 + ((k * 5) % 4), a: { [2 + ((k * 5) % 4)]: (k * 7) % 31 }, d: { 2: (k * 3) % 11, 3: k % 5, 4: (k * 13) % 9, 5: k % 3 }, fort: { 2: k % 6, 3: k % 4 } });
test('판정: 100주 결정성(서로 다른 두 vm 문맥) · 불변식', () => {
  const run = (Z) => { let w = Z.emptyWorld(); const log = []; for (let k = 50; k < 150; k++) { const s = Z.stepWorld(w, k, myAt(k)); w = s.world; log.push(s); } return JSON.stringify(log); };
  const a = run(fresh()), b = run(fresh()), c = run(S);
  assert.equal(a, b); assert.equal(a, c);
  let w = S.emptyWorld();
  for (let k = 0; k < 400; k++) {
    const s = S.stepWorld(w, k, k % 3 ? myAt(k) : null), reset = k % 4 === 0;
    assert.equal(s.results.length, 4); assert.deepEqual(s.results.map((x) => x.sec), [2, 3, 4, 5]);
    s.results.forEach((x) => {
      if (reset) assert.equal(x.prev, '');                                 // 시즌 첫 주는 전부 중립에서
      assert.ok(x.owner === '' || K.BLOCS.includes(x.owner));
      assert.equal(x.flipped, x.owner !== x.prev && x.owner !== '');
      assert.equal(s.world.held[x.sec] === undefined, x.owner === '');
      if (x.owner) { assert.equal(s.world.held[x.sec].b, x.owner); assert.ok(s.world.held[x.sec].since <= k); }
    });
    const jw = S.judgeWeek(w, k, myAt(k) && {}, {});
    K.BLOCS.forEach((b) => { const t = jw.targets[b]; assert.ok(K.SECS.includes(t)); if (!reset) assert.notEqual(S.ownersOf(w)[t], b); });
    assert.equal(Object.keys(s.world.held).length, s.results.filter((x) => x.owner).length);
    const kw = K.BLOCS.reduce((n, b) => n + (s.world.kw[b] | 0), 0);
    assert.ok(kw >= Object.keys(s.world.held).length);
    w = s.world;
  }
  // 맨땅에서 주 번호만으로 오래 가도 된다
  const adv = S.advance(S.emptyWorld(), 2000); assert.equal(adv.world.wk, 2000); assert.equal(adv.steps.length, 1);   // 시즌 첫 주(2000)부터
  assert.equal(S.advance(S.emptyWorld(), 2003).steps.length, 4);
  const adv2 = S.advance({ wk: 2001, held: { 2: { b: 'league', since: 2000, k: 0, pre: '' } }, kw: {} }, 2003);
  assert.equal(adv2.steps.length, 2);
});
test('판정: 시즌 보유 주(kw) · 입력 불변', () => {
  const w0 = S.emptyWorld(), snap = JSON.stringify(w0); S.stepWorld(w0, 1001, { bloc: 'commons', target: 2, a: { 2: 30 } });
  assert.equal(JSON.stringify(w0), snap);                                     // 입력은 건드리지 않는다
  let w = S.emptyWorld(); let kwSum = 0;
  for (let k = 1000; k < 1004; k++) { const s = S.stepWorld(w, k, null); w = s.world; kwSum += Object.keys(w.held).length; }
  assert.equal(K.BLOCS.reduce((n, b) => n + (w.kw[b] | 0), 0), kwSum);
  w = S.stepWorld(w, 1004, null).world; assert.ok(K.BLOCS.reduce((n, b) => n + (w.kw[b] | 0), 0) <= 4);   // 새 시즌은 0 부터
});

/* ───────────────────────── 보상 ───────────────────────── */
function recOf(plays) { const r = S.emptyWeek(); plays.forEach(([kd, x]) => S.addPoints(r, kd, x)); return r; }
test('보상: 참가 포드 · 성채 몫 · 맞춘 시계 · 시즌', () => {
  const took = [{ sec: 3, prev: '', owner: 'commons', flipped: true }, { sec: 2, prev: 'commons', owner: 'commons', flipped: false }, { sec: 4, prev: 'commons', owner: 'league', flipped: true }];
  // 6점 이상 + 그중 3점이 함대·비행
  assert.deepEqual(S.musterPods(recOf([[SAT, { kind: 'fleet', won: true, side: 'a', sec: 5 }], [SAT, { kind: 'stock', units: 40, side: 'a', sec: 5 }]]), 'commons', []), { pods: 1, base: 1, bonus: 0, support: 0 });   // 5+1 = 6
  assert.equal(S.musterPods(recOf([[SAT, { kind: 'fleet', won: true, side: 'a', sec: 5 }]]), 'commons', []).pods, 0);                                   // 5점
  assert.equal(S.musterPods(recOf([[SAT, { kind: 'stock', units: 400, side: 'a', sec: 3 }], [SAT, { kind: 'convoy', pips: 3, side: 'a', sec: 3 }]]), 'commons', took).pods, 0);   // 7점이지만 함대·비행 0
  assert.equal(S.musterPods(recOf([[SAT, { kind: 'fleet', won: false, side: 'a', sec: 3 }], [SAT, { kind: 'stock', units: 400, side: 'a', sec: 3 }]]), 'commons', []).pods, 0);   // 6점이지만 함대 2점 < 3
  // 이어받은 쪽 8점 → +2
  const atk8 = recOf([[SAT, { kind: 'fleet', won: true, side: 'a', sec: 3 }], [SAT, { kind: 'flight', won: true, stars: 0, side: 'a', sec: 3 }]]);
  assert.deepEqual(S.musterPods(atk8, 'commons', took), { pods: 3, base: 1, bonus: 2, support: 0 });
  assert.equal(S.musterPods(atk8, 'league', took).bonus, 0);                                                  // 남의 연합 결과
  assert.equal(S.musterPods(atk8, 'commons', [{ sec: 3, prev: '', owner: 'league', flipped: true }]).bonus, 0);   // 못 이어받았다
  assert.equal(S.musterPods(atk8, 'commons', took, { support: true }).pods, 4);
  // 지켜 낸 쪽 8점 → +2
  const def8 = recOf([[SAT, { kind: 'fleet', won: true, side: 'd', sec: 2 }], [SAT, { kind: 'flight', won: true, stars: 0, side: 'd', sec: 2 }]]);
  assert.equal(S.musterPods(def8, 'commons', took).bonus, 2);
  assert.equal(S.musterPods(def8, 'commons', [{ sec: 2, prev: 'commons', owner: 'league', flipped: true }]).bonus, 0);   // 넘겨줬다
  const atk7 = recOf([[SAT, { kind: 'fleet', won: true, side: 'a', sec: 3 }], [SAT, { kind: 'fleet', won: false, side: 'a', sec: 3 }]]);
  assert.equal(S.musterPods(atk7, 'commons', took).bonus, 0);                                                 // 7점 < 8
  // 성채 몫: 몇 곳이든 하루 하나
  const hold = { 2: { b: 'commons' }, 4: { b: 'commons' }, 5: { b: 'league' } };
  assert.equal(S.keepShare(hold, 'commons', SAT, SAT - 1), 1); assert.equal(S.keepShare(hold, 'commons', SAT, SAT), 0);
  assert.equal(S.keepShare(hold, 'choir', SAT, 0), 0); assert.equal(S.keepShare({}, 'commons', SAT, 0), 0); assert.equal(S.keepShare(hold, null, SAT, 0), 0);
  assert.equal(S.keepShare(hold, 'league', SAT, 0), 1);
  // 맞춘 시계: 마지막 결과 뒤 7일
  const wd = { wk: 10, held: { 2: { b: 'commons' }, 3: { b: 'league' }, 5: { b: 'commons' } }, kw: {} };
  assert.deepEqual(S.syncedClock(wd, 'commons', S.judgeMs(10) + 1), [2, 5]);
  assert.deepEqual(S.syncedClock(wd, 'commons', S.judgeMs(10) + 7 * DAY), [2, 5]); assert.deepEqual(S.syncedClock(wd, 'commons', S.judgeMs(10) + 7 * DAY + 1), []);
  assert.deepEqual(S.syncedClock(wd, 'choir', S.judgeMs(10)), []); assert.deepEqual(S.syncedClock(S.emptyWorld(), 'commons', 0), []); assert.deepEqual(S.syncedClock(wd, null, S.judgeMs(10)), []);
  // 시즌 끝
  assert.deepEqual(S.seasonPods({ weekPts: [3, 10, 0, 2], bloc: 'commons', keepWeeks: {} }), { pods: 2, qualifying: 2, top: false });
  assert.equal(S.seasonPods({ weekPts: [3, 2, 2, 1], bloc: 'commons', keepWeeks: { commons: 9 } }).pods, 0);   // 참가 한 주뿐이면 최다 보유도 없다
  assert.deepEqual(S.seasonPods({ weekPts: [6, 6, 6, 6], bloc: 'commons', keepWeeks: { commons: 7, league: 7, choir: 2 } }), { pods: 3, qualifying: 4, top: true });
  assert.equal(S.seasonPods({ weekPts: [6, 6], bloc: 'choir', keepWeeks: { commons: 7, league: 7, choir: 2 } }).top, false);
  assert.equal(S.seasonPods({ weekPts: [6, 6], bloc: 'choir', keepWeeks: { choir: 0 } }).top, false);
  assert.equal(S.seasonPods(null).pods, 0);
});

/* ───────────────────────── 성채 비행 ───────────────────────── */
const DODGE = readFileSync(path.join(here, '..', '..', 'public', 'games', 'dodge', 'index.html'), 'utf8');
function whitelist() {
  const a = DODGE.indexOf('function clean(c){'), b = DODGE.indexOf('/* ───────── 결과', a);
  assert.ok(a > 0 && b > a, 'clean() not found in the dodge page');
  const body = DODGE.slice(a, b), ret = body.slice(body.indexOf('return {') + 7);
  const keys = (txt) => [...txt.matchAll(/(?:^|[{,]\s*)(\w+):/g)].map((m) => m[1]);
  const top = [...ret.matchAll(/^\s{12}(\w+):/gm)].map((m) => m[1]);
  const nested = (name) => { const m = new RegExp('\\n\\s+' + name + ': \\{([^}]*)\\}').exec(ret); assert.ok(m, name); return keys(m[1]); };
  const gt = /const GT = \{([^}]*)\}/.exec(DODGE.slice(DODGE.indexOf('const SZMIS')));
  return { top, feat: nested('feat'), limits: nested('limits'), mods: nested('mods'), tech: nested('tech'), bg: nested('bg'), goals: keys(gt[1]) };
}
test('비행: 엔진 허용표를 읽는다(바뀌면 여기서 크게 깨진다)', () => {
  const Wl = whitelist();
  ['v', 'id', 'run', 'seed', 'cv', 'z0', 'capMs', 'goal', 'feat', 'limits', 'mods', 'tech', 'bg', 'mercy', 'lang'].forEach((k) => assert.ok(Wl.top.includes(k), 'top ' + k));
  assert.deepEqual(Wl.feat.sort(), ['beam', 'fuel', 'items', 'sat']); assert.deepEqual(Wl.limits.sort(), ['fuel', 'hearts']);
  ['floorMs', 'speedCap', 'noFail'].forEach((k) => assert.ok(Wl.mods.includes(k), 'mods ' + k));
  ['tr', 'lk', 'gz', 'al'].forEach((k) => assert.ok(Wl.goals.includes(k), 'goal ' + k));
});
test('비행: 계약 칸이 전부 엔진 허용표 안에 있다(mods.veil 은 성채 1단계에서 엔진이 받는다)', () => {
  const Wl = whitelist(), pending = new Set(); let spec;
  const check = (sp) => {
    Object.keys(sp).forEach((k) => assert.ok(Wl.top.includes(k), 'top key ' + k));
    Object.keys(sp.feat).forEach((k) => assert.ok(Wl.feat.includes(k), 'feat.' + k)); Object.keys(sp.limits).forEach((k) => assert.ok(Wl.limits.includes(k), 'limits.' + k));
    Object.keys(sp.tech).forEach((k) => assert.ok(Wl.tech.includes(k), 'tech.' + k));
    Object.keys(sp.mods).forEach((k) => { if (!Wl.mods.includes(k)) pending.add('mods.' + k); });
    const gt = (g) => { assert.ok(Wl.goals.includes(g.t), 'goal ' + g.t); if (g.of) g.of.forEach(gt); }; gt(sp.goal);
    assert.ok(Number.isInteger(sp.seed) && sp.seed >= 1 && sp.seed <= 0x7ffffffe); assert.ok(sp.z0 >= 0 && sp.z0 <= 29); assert.ok(sp.capMs >= 10000 && sp.capMs <= 300000);
    assert.ok(sp.limits.hearts >= 1 && sp.limits.hearts <= 5 && sp.limits.fuel >= 0 && sp.limits.fuel <= 1);
  };
  for (const sec of K.SECS) for (const open of [1, 2, 3, 4, 5, 8]) for (const side of ['a', 'd']) for (const preset of [0, 1, 2]) { spec = S.flightSpec({ sec, open, week: 77, side, preset }); check(spec); }
  assert.deepEqual([...pending], []);                                         // 엔진이 모르는 칸 없음 — mods.veil 은 sz:mod:mis 의 clean() 이 받는다(0..1)
});
test('비행: 단계표 · 씨앗 · 방어진 매핑', () => {
  const T = { 1: [2, 60, 2], 2: [4, 70, 2], 3: [5, 72, 3], 4: [10, 80, 3], 5: [11, 92, 3] };
  for (const [tier, [z0, sec, lk]] of Object.entries(T)) {
    const sp = S.flightSpec({ sec: 5, open: +tier, week: 3, side: 'a', preset: 1 });   // 단계 = min(5, 내가 연 섹터)
    assert.deepEqual([sp.z0, sp.capMs, sp.id], [z0, sec * 1000, 'k5']);
    assert.deepEqual(sp.goal, { t: 'al', of: [{ t: 'tr' }, { t: 'lk', n: lk }] });
  }
  assert.equal(S.flightSpec({ sec: 5, open: 1, week: 0, side: 'a' }).z0, 2);                // 단계 = min(성채 섹터, 내가 연 섹터)
  assert.equal(S.flightSpec({ sec: 5, open: 3, week: 0, side: 'a' }).z0, 5); assert.equal(S.flightSpec({ sec: 3, open: 8, week: 0, side: 'a' }).z0, 5);
  assert.equal(S.flightSpec({ sec: 4, open: 0, week: 0, side: 'a' }).z0, 2);
  // 씨앗: 200000 + fnv1a32('siege|주|섹터|a/d') % 900000
  [[0, 2, 'a'], [5, 3, 'd'], [100, 5, 'a'], [123456, 4, 'd']].forEach(([w, s, sd]) => assert.equal(S.flightSpec({ sec: s, open: 5, week: w, side: sd }).seed, 200000 + refFnv(`siege|${w}|${s}|${sd}`) % 900000));
  // 순찰: 실패 없음 + 스치기 · 방어진 없음
  const pa = S.flightSpec({ sec: 3, open: 3, week: 4, side: 'd', preset: 0 });
  assert.deepEqual(pa.goal, { t: 'gz', n: 8 }); assert.equal(pa.mods.noFail, 1); assert.equal(pa.mods.veil, undefined); assert.equal(pa.limits.hearts, 3);
  // 방어진 셋(돌파에만): 0 잡음 장막(mods.veil, 하트 K.FLIGHT.presetHearts) · 1 먼 접근(연료 켬, 단계별 한도 K.FLIGHT.longFuel) · 2 혼잡 항로(floorMs × K.FLIGHT.crowdFloor). 세 숫자는 mission-fly --keeps 로 맞췄다
  const v = S.flightSpec({ sec: 3, open: 3, week: 4, side: 'a', preset: 0 }), f = S.flightSpec({ sec: 3, open: 3, week: 4, side: 'a', preset: 1 }), c = S.flightSpec({ sec: 3, open: 3, week: 4, side: 'a', preset: 2 });
  assert.deepEqual([v.limits.hearts, v.mods.veil, v.feat.fuel, v.mods.floorMs], [K.FLIGHT.presetHearts, 1, 0, 820]);
  assert.deepEqual([f.limits.fuel, f.feat.fuel, f.limits.hearts, f.mods.veil, f.mods.floorMs, f.mods.speedCap], [K.FLIGHT.longFuel[3], 1, 3, undefined, 820, 220]);
  assert.deepEqual([c.mods.floorMs, c.mods.speedCap, c.limits.fuel, c.feat.fuel], [Math.round(820 * K.FLIGHT.crowdFloor), 220, 1, 0]);
  assert.deepEqual(S.flightSpec({ sec: 3, open: 3, week: 4, side: 'a' }), f);                // 안 골랐으면 먼 접근
  [v, f, c, pa].forEach((sp) => { assert.equal(sp.feat.sat, 1); assert.deepEqual(sp.tech, { hearts: 0, fuel: 0, iframeMs: 0, startItems: [] }); assert.equal(sp.mercy, 0); assert.equal(sp.v, 1); });
  assert.notEqual(S.flightSpec({ sec: 3, open: 3, week: 4, side: 'a' }).seed, S.flightSpec({ sec: 3, open: 3, week: 5, side: 'a' }).seed);
  assert.equal(JSON.stringify(S.flightSpec({ sec: 3, open: 3, week: 4, side: 'a' })), JSON.stringify(S.flightSpec({ sec: 3, open: 3, week: 4, side: 'a' })));
  assert.doesNotThrow(() => S.flightSpec(null)); assert.doesNotThrow(() => S.flightSpec({ sec: 'x', open: NaN }));
});

/* ───────────────────────── 저장 접합 ───────────────────────── */
test('저장: sanitize · prune · effWeek · lockMode', () => {
  const e = S.emptyState();
  assert.deepEqual(S.sanitize(e), e); assert.deepEqual(S.sanitize(null), e); assert.deepEqual(S.sanitize('x'), e); assert.deepEqual(S.sanitize([1, 2]), e);
  const evil = JSON.parse('{"__proto__":{"polluted":1},"constructor":{"x":1},"hw":"9","pt":{"__proto__":{"d":{}},"12":{"m":"zz","d":{"20463":[99,9,99,9,99],"x":[1],"20464":[1,2]},"sec":{"a3":999,"x9":1,"__proto__":3},"cv":77},"constructor":{}},"held":{"2":{"b":"nope"},"3":{"b":"league","since":-5,"k":"a"},"__proto__":{}},"claim":[1,1,"2",3.5,-1,4],"vote":{"w":5,"sec":9},"kw":{"commons":4,"evil":9}}');
  const o = S.sanitize(evil);
  assert.equal(({}).polluted, undefined); assert.equal(Object.getPrototypeOf(o.pt), Object.prototype);
  assert.deepEqual(Object.keys(o).sort(), Object.keys(e).sort());
  assert.equal(o.hw, 0); assert.deepEqual(Object.keys(o.pt), ['12']);
  const w12 = o.pt['12']; assert.equal(w12.m, ''); assert.equal(w12.cv, 5); assert.deepEqual(Object.keys(w12.d), ['20463', '20464']);
  assert.ok(w12.d['20463'][0] + w12.d['20463'][2] + w12.d['20463'][4] <= 24 && w12.d['20463'][1] <= 2 && w12.d['20463'][3] <= 4);
  assert.deepEqual(w12.d['20464'], [0, 0, 0, 0, 0].map((_, i) => [1, 2, 0, 0, 0][i]));
  assert.deepEqual(Object.keys(w12.sec), ['a3']); assert.equal(w12.sec.a3, S.weekTotal(w12));   // sec 합은 낸 점수 이하(core-5)
  assert.deepEqual(Object.keys(o.held), ['3']); assert.deepEqual(o.held[3], { b: 'league', since: 0, k: 0, pre: '' });
  assert.deepEqual(o.claim, [1, 4]); assert.deepEqual(o.vote, { w: 5, sec: 0 }); assert.deepEqual(o.kw, { commons: 4 });
  assert.deepEqual(S.sanitize(o), o);                                         // 멱등
  const full = S.emptyState(); full.pt = {}; for (let w = 100; w < 112; w++) full.pt[w] = { m: 'lo', d: {}, sec: {}, cv: 0 }; full.claim = Array.from({ length: 20 }, (_, i) => i);
  const p = S.prune(full, 111);
  assert.deepEqual(Object.keys(p.pt), ['109', '110', '111']); assert.deepEqual(p.claim, [12, 13, 14, 15, 16, 17, 18, 19]);
  assert.deepEqual(Object.keys(S.prune(full, 105).pt), ['104', '105', '106', '107', '108', '109', '110', '111']);   // 오래된 주만 버린다(앞선 주는 시계 확인이 따로 막는다 · sanitize 가 8주까지)
  assert.equal(JSON.stringify(S.prune(S.prune(full, 111), 111)), JSON.stringify(p));
  assert.ok(JSON.stringify(S.prune(full, 111)).length < 1200);
  // 시계
  assert.deepEqual(S.effWeek(50, 40), { week: 50, hw: 40, ok: true, reason: '' });                 // 읽기만으로는 hw 가 안 오른다(core-4)
  assert.deepEqual(S.effWeek(50, 40, true), { week: 50, hw: 41, ok: true, reason: '' });           // 확인된 행동에서만, 한 번에 1주
  assert.deepEqual(S.effWeek(50, 50, true), { week: 50, hw: 50, ok: true, reason: '' });
  assert.deepEqual(S.effWeek(50, 0, true), { week: 50, hw: 50, ok: true, reason: '' });           // 처음 저장은 지금 주
  assert.deepEqual(S.effWeek(49, 50), { week: 50, hw: 50, ok: false, reason: 'clock' });
  assert.equal(S.effWeek(NaN, 3).ok, false); assert.equal(S.effWeek(7, 'x').ok, true);
  // 주마다 한 방식
  const rec = S.emptyWeek();
  assert.equal(S.lockMode(rec, 'sv'), 'sv'); assert.equal(S.lockMode(rec, 'lo'), 'sv'); assert.equal(rec.m, 'sv');
  assert.equal(S.lockMode(S.emptyWeek(), 'zz'), ''); assert.equal(S.lockMode(null, 'lo'), '');
  // addPoints 가 만든 기록은 sanitize 를 그대로 통과한다
  const r = S.emptyWeek(); play(r, SAT, { kind: 'fleet', won: true }); play(r, SAT, { kind: 'stock', units: 120 }); play(r, SUN, { kind: 'convoy', pips: 2 });
  assert.deepEqual(S.sanitize({ pt: { 7: r } }).pt[7], r);
});

/* ───────────────────────── 검수 반영(core-1 · 3 · 4 · 5 · 6 · 7 · 11) ───────────────────────── */
test('core-1: 시즌 첫 주 목표 — 화면(pickTarget) 과 판정(judgeWeek) 이 같은 목표를 본다', () => {
  // 3주째까지 판정된 세계(지난 시즌 보유가 남아 있다)
  const world = { wk: 3, held: { 2: { b: 'commons', since: 1, k: 0, pre: '' }, 3: { b: 'commons', since: 1, k: 0, pre: '' }, 4: { b: 'league', since: 2, k: 0, pre: '' }, 5: { b: 'choir', since: 3, k: 0, pre: '' } }, kw: {} };
  const owners = S.ownersOf(world);
  let reset = 0;
  for (let week = 4; week <= 28; week += 1) {
    const jt = S.judgeWeek(world, week, {}, { G: 12 }).targets;
    K.BLOCS.forEach((b, bi) => {
      const shown = S.pickTarget({}, { week, blocIndex: bi, owners }), shownVoted = S.pickTarget({ 3: 9, 2: 4 }, { week, blocIndex: bi, owners }), viaWorld = S.pickTarget({}, { week, blocIndex: bi, world });
      if (week % 4 === 0) { reset++; assert.equal(shown, jt[b], `reset week ${week} ${b}`); assert.equal(shownVoted, jt[b]); assert.equal(viaWorld, jt[b]); }
      else assert.equal(viaWorld, jt[b], `mid-season via world ${week} ${b}`);   // 옛 세계를 world 로 넘기면 중간 주도 판정과 같다
    });
  }
  assert.ok(reset >= 4);
  // 오래된 세계(이전 시즌)로 다음 시즌 중간 주를 물어도 effectiveOwners 는 빈 세계로 본다
  assert.deepEqual(S.effectiveOwners(world, 5), { 2: null, 3: null, 4: null, 5: null });
  assert.deepEqual(S.effectiveOwners(world, 3), owners);
  // 같은 시즌 중간 주는 stepWorld 가 판정하는 목표와 일치(내 점수가 엉뚱한 곳에 버려지지 않는다)
  const r = S.stepWorld(world, 4, { bloc: 'commons', target: 3, a: { 3: 40 }, d: {}, fort: {} });
  const tgt = S.pickTarget({}, { week: 4, blocIndex: 0, owners });
  assert.equal(r.results.find((x) => x.sec === tgt).atkBloc, 'commons');
});
test('core-3 · core-11: advance — 오래 비워도 단계 수가 작고, 막 끝난 시즌의 kw 를 돌려준다', () => {
  const t0 = Date.now();
  const a = S.advance({ wk: 5, held: {}, kw: {} }, 5 + 200000);
  assert.ok(Date.now() - t0 < 500, 'fast'); assert.ok(a.steps.length <= 8); assert.equal(a.world.wk, 200005);
  // 시즌 안의 세계 → 다음 시즌: 세계 자신의 시즌만 끝까지
  const w3 = { wk: 3, held: { 2: { b: 'league', since: 1, k: 1, pre: '' } }, kw: { league: 3, commons: 1 } };
  const b = S.advance(w3, 9);
  assert.deepEqual(b.steps.map((x) => x.world.wk), [8, 9]);                           // 시즌 1(4~7)은 통째로 건너뛴다 — 중립에서 시작하는 시즌이라 손실이 없다
  assert.deepEqual(b.prevSeasonKw, { season: 0, kw: { league: 3, commons: 1 } });
  // 한참 옛 세계: 자기 시즌(1 주 4–7 중 5)을 마저 돌리고 뛴다
  const c = S.advance({ wk: 5, held: {}, kw: { commons: 2 } }, 1003);
  assert.deepEqual(c.steps.map((x) => x.world.wk), [6, 7, 1000, 1001, 1002, 1003]);
  assert.equal(c.prevSeasonKw.season, 1); assert.equal(c.prevSeasonKw.kw.commons >= 2, true);
  // 같은 시즌 안이면 prevSeasonKw 없음 · 이미 지난 주는 아무 일도 없다
  assert.equal(S.advance({ wk: 1, held: {}, kw: {} }, 3).prevSeasonKw, null);
  assert.equal(S.advance({ wk: 9, held: {}, kw: {} }, 4).steps.length, 0);
  assert.equal(S.advance(S.emptyWorld(), NaN).steps.length, 0);
  // 비교: 느슨한(모든 주) 방식과 마지막 시즌 결과가 같다(시즌마다 중립 시작이라 손실이 없다)
  let slow = { wk: 5, held: {}, kw: { commons: 2 } }; for (let k = 6; k <= 1003; k++) slow = S.stepWorld(slow, k, null).world;
  assert.deepEqual(c.world, slow);
});
test('core-4: effWeek — 잘못된 앞선 시계 한 번이 기기를 영영 잠그지 않는다', () => {
  const W = 1000; let hw = 0;
  hw = S.effWeek(W, hw, true).hw; assert.equal(hw, W);
  assert.equal(S.effWeek(W + 52, hw).hw, W);                                           // 읽기만 하면 안 오른다
  const bad = S.effWeek(W + 52, hw, true); assert.equal(bad.ok, true); assert.equal(bad.hw, W + 1);   // 확인돼도 한 주만
  assert.equal(S.effWeek(W, bad.hw).ok, false);                                        // 그 한 주 동안은 막힘
  assert.equal(S.effWeek(W + 1, bad.hw).ok, true);                                     // 시계를 고치면 한 주 뒤에 풀린다(영영이 아니다)
  assert.equal(S.effWeek(W + 52, 5, true).hw, 6);
});
test('core-5: sanitize 가 한도를 어긴 저장을 깎는다 · addPoints 는 깨진 칸에도 NaN 을 안 낸다', () => {
  const ev = { m: 'lo', cv: 5, d: {}, sec: { a2: 53, a3: 53, a4: 53, a5: 53, d2: 53 } };
  for (let i = 0; i < 14; i++) ev.d[K.DAY0 + i] = [24, 2, 0, 0, 0];                    // 14 날 — 주말 날짜만 남는다
  const o = S.sanitize({ pt: { 7: ev } }).pt[7];
  Object.keys(o.d).forEach((k) => assert.ok((k - K.DAY0) % 7 >= 5));
  assert.ok(S.weekTotal(o) <= K.CAP.weekend + K.CAP.convoy);
  assert.ok(S.weekTotal(o) - o.cv <= K.CAP.weekend);
  assert.ok(Object.values(o.sec).reduce((a, v) => a + v, 0) <= S.weekTotal(o));
  assert.deepEqual(S.sanitize({ pt: { 7: o } }).pt[7], o);                              // 멱등
  const st = S.emptyWeek(); st.d[SAT] = [0, 0, 0, 0, NaN];
  const r = S.addPoints(st, SAT, { kind: 'fleet', side: 'a', sec: 3, won: true });
  assert.ok(Number.isFinite(r.added) && Number.isFinite(r.today) && Number.isFinite(r.week));
  const st2 = S.emptyWeek(); st2.d[SAT] = [1, 0, 0, 0, 'x'];
  const r2 = S.addPoints(st2, SAT, { kind: 'fleet', side: 'a', sec: 3, won: true }); assert.ok(Number.isFinite(r2.today));
});
test('core-6: addPoints — week / ms 를 주면 판정 뒤·다른 주를 거절한다', () => {
  const ms = (dow, h) => S.weekStartMs(0) + dow * DAY + h * H;
  const src = { kind: 'fleet', side: 'a', sec: 3, won: true };
  const r = S.emptyWeek();
  assert.equal(S.addPoints(r, SAT, src, { week: 0, ms: ms(5, 12) }).added, 5);
  assert.equal(S.addPoints(r, SUN, src, { week: 0, ms: ms(6, 21) }).reason, '');
  assert.equal(S.addPoints(r, SUN, src, { week: 0, ms: ms(6, 22) }).reason, 'closed');   // 판정(일 22:00) 뒤
  assert.equal(S.addPoints(r, SUN + 7 - 1 + 1, src, { week: 0 }).reason, 'not_window');  // 다음 주 토요일은 주 0 에 못 넣는다
  assert.equal(S.addPoints(r, SAT, src, { ms: ms(6, 3) }).reason, 'not_window');         // 시각이 다른 날
  assert.equal(S.addPoints(r, SAT, src, { ms: NaN }).reason, 'bad');
  assert.equal(S.addPoints(S.emptyWeek(), SAT, src).added, 5);                           // 인자 없으면 예전처럼
});
test('core-7: stepWorld · judgeWeek — 쓰레기 주 번호 · 시즌 경계를 넘은 옛 세계', () => {
  [NaN, 1.5, undefined, Infinity, -3, '4'].forEach((w) => { const r = S.stepWorld(S.emptyWorld(), w, null); assert.equal(r.skipped, true); assert.equal(r.world.wk, -1); });
  [NaN, undefined, Infinity].forEach((w) => { const r = S.judgeWeek(S.emptyWorld(), w, {}, {}); assert.ok(Number.isInteger(r.world.wk)); });
  const old = { wk: 1, held: { 2: { b: 'commons', since: 0, k: 0, pre: '' } }, kw: { commons: 1 } };
  const r = S.stepWorld(old, 6, null);                                                  // 시즌 1 중간 주 — 시즌 0 의 보유는 없다
  assert.equal(r.results.find((x) => x.sec === 2).prev, '');
  assert.ok((r.world.kw.commons | 0) <= 1);
  assert.equal(S.judgeWeek(old, 6, {}, {}).results.find((x) => x.sec === 2).prev, '');
});
