// outpost-pod-sim.mjs - 보급 포드 착륙 균형 시뮬레이터(헤드리스). 원천 OUTPOST_PLAY.md 8.B 의 B3.3·B4.5.
//   node scripts/frontier/outpost-pod-sim.mjs [--n 2000] [--md]
// 규칙은 src/38-oppod-logic.js(SZFO.pod) 의 step 만 쓴다(화면·검증과 같은 함수). import 해도 된다(시험이 봇을 쓴다).
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
export function loadPod() {
  if (globalThis.SZFO && globalThis.SZFO.pod) return globalThis.SZFO.pod;
  if (!globalThis.SZF) globalThis.SZF = {};
  for (const f of ['22-outpostdata.js', '36-outpostrules.js', '38-oppod-logic.js']) {
    const p = path.join(here, 'src', f);
    vm.runInThisContext(readFileSync(p, 'utf8'), { filename: p });
  }
  return globalThis.SZFO.pod;
}

export const IDS = ['m01', 'm06', 'm07', 'm08', 'm09', 'm12', 'm13', 'm14', 'm16', 'm17', 'm18', 'm19', 'm20', 'm21', 'm23', 'm24', 'm25'];

/* ───────── 봇 ───────── */
// 자동조종이 입력을 만들고 같은 step 으로 굴린다. 반환 {ps, log, ticks}
export function autoFlight(P, seed, id, assist = 0, maxTicks = 2400) {
  const ps = P.make(seed, id, assist);
  const rec = P.recorder();
  while (!ps.done && ps.tick < maxTicks) {
    const a = P.autopilot(ps);
    const e = rec.feed(ps.tick, a.thr, a.side8);
    P.step(ps, e.thr, e.side8);
  }
  return { ps, log: rec.log, ticks: ps.tick };
}
// 입력 없이 떨어진다
export function freeFall(P, seed, id, assist = 0) {
  const ps = P.make(seed, id, assist);
  while (!ps.done && ps.tick < 2400) P.step(ps, 0, 0);
  return { ps, ticks: ps.tick };
}
// 계속 눌러 천장에 붙는다
export function holdThrust(P, seed, id, assist = 0) {
  const ps = P.make(seed, id, assist);
  let maxY = 0, minVy = 0;
  while (!ps.done && ps.tick < 2400) { P.step(ps, 1, 0); if (ps.y > maxY) maxY = ps.y; if (ps.vy < minVy) minVy = ps.vy; }
  return { ps, ticks: ps.tick, maxY, minVy };
}
// 정지 비행: 내려가기 시작하면 분사 — 연료가 끝날 때까지 얼마나 떠 있나
export function hoverFlight(P, seed, id, assist = 0) {
  const ps = P.make(seed, id, assist);
  while (!ps.done && ps.tick < 2400) P.step(ps, ps.vy > 0 ? 1 : 0, 0);
  return { ps, ticks: ps.tick };
}

/* 사람 모델(B4.5): 반응 지연 0.20+U(0,0.08)+0.03·skill 초 · 결정 간격 5틱 · 감속 오판(상수×결정마다) · 옆 입력 노이즈.
 * 자동조종과 같은 '속도 상한 곡선'을 머릿속에 두되, 지연된 화면을 보고 5틱마다만 판단한다. */
function normal(r) { let u = 0, v = 0; while (u < 1e-12) u = r(); v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
export function humanFlight(P, seed, id, assist, skill, rngSeed) {
  const r = P.mulFn ? P.mulFn(rngSeed) : makeRng(rngSeed);
  const ps = P.make(seed, id, assist);
  const delay = Math.round((0.20 + r() * 0.08 + 0.03 * skill) * 60);
  const bias = 1 + normal(r) * 0.12 * skill;
  const hist = [];
  const rec = P.recorder();
  let thr = 0, side = 0;
  while (!ps.done && ps.tick < 2400) {
    hist.push({ x: ps.x, y: ps.y, vx: ps.vx, vy: ps.vy });
    if (ps.tick % 5 === 0) {
      const o = hist[Math.max(0, hist.length - 1 - delay)];
      const a = (ps.aM - ps.ga) * 0.6 * (bias * (1 + normal(r) * 0.05 * skill));
      const vt = Math.max(8, Math.sqrt(2 * Math.max(a, 1) * Math.max(0, o.y)));
      thr = o.vy > vt ? 1 : 0;
      const dx = 180 - o.x;
      const vd = Math.abs(dx) < 4 ? 0 : Math.sign(dx) * Math.min(45, Math.sqrt(2 * 44 * 0.5 * Math.abs(dx)));
      const e = vd - o.vx;
      const sd = Math.abs(e) > 3 ? Math.sign(e) * Math.min(1, Math.abs(e) / 20) : 0;
      side = Math.max(-8, Math.min(8, Math.round(sd * 8 + normal(r) * 1.5 * skill)));
    }
    const e = rec.feed(ps.tick, thr, side);
    P.step(ps, e.thr, e.side8);
  }
  return { ps, log: rec.log, ticks: ps.tick };
}
function makeRng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/* 과녁 상자(OUTPOST_YARD.md 3): 사람 모델이 부드러움 이상 + 중앙 6 이내로 내리는 비율. 신호등이 있어도 물리는 같다 */
export function ctrShare(P, id, skill, N, assist = 0) {
  let hit = 0, soft = 0;
  for (let n = 0; n < N; n++) {
    const h = humanFlight(P, P.seedOf(n), id, assist, skill, (n * 7919 + skill * 101 + assist * 13 + 5) >>> 0);
    const g = P.grade(h.ps, assist);
    if (g.g >= 1) soft++;
    if (P.ctrOf(g.g, g.dx, 1, 1) > 0) hit++;
  }
  return { hit: hit / N, soft: soft / N };
}

/* ───────── 보고서 ───────── */
function report(N, md) {
  const P = loadPod();
  const rows = [];
  const seen = new Set();
  IDS.forEach((id) => {
    const w = P.world(id);
    const key = w.ga; if (seen.has(key)) return; seen.add(key);
    let sumT = 0, maxFuel = 0, maxVy = 0, maxDx = 0, maxVx = 0, allPerfect = true, hover = 0;
    for (let n = 0; n < N; n++) {
      const seed = P.seedOf(n);
      const a = autoFlight(P, seed, id, 0);
      const g = P.grade(a.ps, 0);
      sumT += a.ticks / 60; maxFuel = Math.max(maxFuel, 100 - a.ps.fuel); maxVy = Math.max(maxVy, g.vy); maxDx = Math.max(maxDx, g.dx); maxVx = Math.max(maxVx, g.vx);
      if (g.g !== 2) allPerfect = false;
      if (n < 200) hover = Math.max(hover, hoverFlight(P, seed, id).ticks / 60);
    }
    rows.push({ id, ga: w.ga, aM: w.aM, avgS: sumT / N, maxFuel, maxVy, maxDx, maxVx, allPerfect, hover });
  });
  const out = [];
  out.push('# 포드 자동조종·정지 비행 (' + N + ' 씨앗, D=400, 연료 100)');
  out.push('id\tga\taM\t자동 평균 s\t최악 연료\t최대 vy\t최대 |dx|\t최대 |vx|\t전부 완벽\t정지 최대 s');
  rows.forEach((r) => out.push([r.id, r.ga, r.aM, r.avgS.toFixed(1), r.maxFuel.toFixed(0), r.maxVy.toFixed(1), r.maxDx.toFixed(1), r.maxVx.toFixed(1), r.allPerfect, r.hover.toFixed(0)].join('\t')));
  out.push('');
  out.push('# 사람 모델 (쿵 / 부드러움 / 완벽, 비행 평균 s)');
  out.push('도우미\tga\tskill\t쿵\t부드러움\t완벽\t평균 s');
  [[0, 'm23', 1], [0, 'm01', 1], [0, 'm24', 1], [0, 'm23', 3], [0, 'm01', 3], [0, 'm24', 3], [1, 'm01', 3], [3, 'm01', 3]].forEach(([as, id, sk]) => {
    const c = [0, 0, 0]; let t = 0;
    for (let n = 0; n < N; n++) {
      const seed = P.seedOf(n);
      const h = humanFlight(P, seed, id, as, sk, (n * 7919 + sk * 101 + as * 13) >>> 0);
      c[P.grade(h.ps, as).g]++; t += h.ticks / 60;
    }
    out.push([as, P.world(id).ga, sk, (c[0] / N).toFixed(2), (c[1] / N).toFixed(2), (c[2] / N).toFixed(2), (t / N).toFixed(1)].join('\t'));
  });
  out.push('');
  out.push('# 과녁 상자 비율 (부드러움 이상 + 중앙 6 이내 / 부드러움 이상 전체)');
  out.push('id\tga\tskill\t과녁\t부드러움 이상');
  ['m23', 'm01', 'm24'].forEach((id) => [1, 3].forEach((sk) => { const c = ctrShare(P, id, sk, N); out.push([id, P.world(id).ga, sk, c.hit.toFixed(3), c.soft.toFixed(3)].join('\t')); }));
  console.log(out.join('\n'));
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf('--n');
  report(i > 0 ? +process.argv[i + 1] : 500, process.argv.includes('--md'));
}
