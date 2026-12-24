/* 규칙 시험: node scripts/kaboomoon/game/tests/rules.test.mjs [판수] [시험 번호 0~5] — 로봇끼리 돌려 균형을 재고, 화면 쪽 세계가 판정과 같은지 본다 */
import { createRequire } from 'node:module'; import assert from 'node:assert';
const R = createRequire(import.meta.url)('../src/10-rules.js');
const N = +process.argv[2] || 3;
function match(n, lv, seed, opt = {}) {
  const cfg = { seats: Array.from({ length: n }, (_, i) => ({ bot: 1, lv: Array.isArray(lv) ? lv[i % lv.length] : lv, team: opt.teams ? i % 2 : -1 })), seed, order: opt.moon ? [opt.moon] : [['full', 'star', 'jelly', 'light'], ['heart', 'iron', 'cookie', 'gift'], ['square', 'gear', 'light', 'jelly']][seed % 3], dur: opt.dur || 100 };
  const A = new R.Auth(cfg, seed); let V = new R.View(cfg); const rnd = R.rng(seed + 9), wire = []; let clock = A.k, kc = 0, last = -1, lastLead = 0, moons = 1, cpu = 0, air = 0, tot = 0, snapAt = -1, tal = 0, mini = 0, ate = 0, calmAt = 0, picks = 0, curve = 0, gains = 0, lead2 = -1; const eat = [], calm = []; const lead = {}, half = {};
  while (!A.over && clock < 140 * 120) {
    clock += 2; ate = A.moon.eaten(); const t = performance.now(); A.think(3); A.advance(clock); cpu += performance.now() - t;
    const ev = A.take(); if (ev.length) wire.push({ at: clock + 6 + rnd() * 14, ev }); for (const e of ev) { if (e[0] === 'm') moons++; if (e[0] === 'o') { eat.push(ate); calmAt = e[1]; if (e[2] === 1) lead2 = A.units.indexOf(A.units.reduce((a, b) => b.score > a.score ? b : a)); } if (e[0] === 'm' && calmAt) { calm.push((e[1] - calmAt) / 120); calmAt = 0; } if (e[0] === 'c') picks++; if (e[0] === 'b' && e[11] >= 1 && e[9].some(h => h[3])) curve += e[9].reduce((a, h) => a + h[3], 0); if (e[0] === 'b') gains += e[9].reduce((a, h) => a + h[3], 0); if (e[0] === 't') tal += e[2].reduce((a, b) => a + b, 0); if (e[0] === 's' && e[11]) mini++; } if (!half.sc && clock > cfg.dur * 60) half.sc = A.units.map(u => u.score);
    while (wire.length && wire[0].at <= clock) V.push(wire.shift().ev);
    V.follow(clock - 24); V.sweep(); if (A.kingSeat !== last) { kc++; last = A.kingSeat; if (A.finalOn) lastLead++; }
    for (const u of A.units) { tot++; if (u.st !== 'idle') air++; }
    if (opt.resume && snapAt < 0 && clock > 40 * 120) { snapAt = clock; const o = JSON.parse(JSON.stringify(V.snap())); const W = new R.View(cfg); W.restore(o); W.queue = V.queue.slice(); assert.equal(JSON.stringify(W.snap()).length > 100, true); V = W; }
  }
  while (wire.length) V.push(wire.shift().ev); V.follow(clock + 200);
  assert.deepEqual(V.units.map(u => u.score), A.units.map(u => u.score), '점수가 다르다'); assert.ok(Math.abs(V.moon.left - A.moon.left) < 3, '달이 다르다 ' + V.moon.left + ' ' + A.moon.left); assert.deepEqual(V.units.map(u => R.pack(u.md)), A.units.map(u => R.pack(u.md)), '카드가 다르다'); if (!opt.resume) assert.deepEqual([...V.own], [...A.own], '칠이 다르다');
  const U = A.units, sc = U.map(u => u.score).sort((a, b) => b - a), sum = k => U.reduce((a, u) => a + u.s[k], 0);
  assert.equal(moons, 3); assert.equal(picks, n * 2, '카드 수'); eat.push(ate); return { sc, kc, eat, calm, curve, gains, lastLead, moons, cpu, air: air / tot, fired: sum('fired'), hit: sum('hit'), took: sum('took'), rev: sum('rev'), king: sum('king'), best: Math.max(...U.map(u => u.s.best)), tal, mini, keep: lead2 === U.indexOf(U.reduce((a, b) => b.score > a.score ? b : a)), win: U.indexOf(U.reduce((a, b) => b.score > a.score ? b : a)), k: clock / 120 };
}
const avg = a => a.reduce((x, y) => x + y, 0) / a.length, f = v => v.toFixed(1);
const eat3 = M => [0, 1, 2].map(i => f(100 * avg(M.map(m => m.eat[i])))).join('/') + '%'; const ALL = [[2, 1], [4, 1], [6, 1, { resume: 1 }], [12, 1, { resume: 1 }], [6, [0, 1, 2]], [8, 1, { teams: 1 }]];
for (const [n, lv, o] of process.argv[3] ? [ALL[+process.argv[3]]] : ALL) {
  const M = []; for (let i = 0; i < N; i++) M.push(match(n, lv, 100 + i * 7, o || {}));
  console.log(`${n}명 난이도${lv}${o ? ' ' + JSON.stringify(o) : ''} | 1등 ${f(avg(M.map(m => m.sc[0])))} 꼴찌 ${f(avg(M.map(m => m.sc[n - 1])))} | 왕 바뀜 ${f(avg(M.map(m => m.kc)))}(막판 ${f(avg(M.map(m => m.lastLead)))}) | 달 ${f(avg(M.map(m => m.moons)))} | 한 사람당 발사 ${f(avg(M.map(m => m.fired / n)))} 명중 ${f(avg(M.map(m => m.hit / n)))} 맞음 ${f(avg(M.map(m => m.took / n)))} | 못 쏘는 시간 ${f(100 * avg(M.map(m => m.air)))}% | 복수 ${f(avg(M.map(m => m.rev)))} 왕 ${f(avg(M.map(m => m.king)))} 한 방 최고 ${Math.max(...M.map(m => m.best))} | 색칠 점수 ${f(100 * avg(M.map(m => m.tal / Math.max(1, m.sc.reduce((a, b) => a + b, 0)))))}% 작은 탄 ${f(avg(M.map(m => m.mini)))} 마지막 달 앞 1등이 이김 ${f(100 * avg(M.map(m => (m.keep ? 1 : 0))))}% | 달 깎임 ${eat3(M)} 쉰 시간 ${f(avg(M.flatMap(m => m.calm)))}초 돌려 맞힌 점수 ${f(100 * avg(M.map(m => m.curve / Math.max(1, m.gains))))}% | 계산 ${f(avg(M.map(m => m.cpu / m.k)))}ms/초` + (Array.isArray(lv) ? ' 이긴 난이도 ' + M.map(m => lv[m.win % 3]).join('') : ''));
}
console.log('통과');
