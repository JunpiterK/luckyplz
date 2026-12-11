// siege-sim.mjs - 주간 성채전 균형 시뮬레이터 (사람 + 무인 함대, 헤드리스, 시드 고정).
//   node scripts/frontier/siege-sim.mjs [--n 1000] [--seed 1] [--only 이름] [--md] [--k '{"DRONE":{"a":{"lo":500}}}']
//        [--pdef 0.3] [--presence 0.6] [--vote mix|auto] [--pop 8/4/2/1] [--base 0]
//   --base: 시즌 번호 오프셋 — 무인 함대 주사위는 주 번호에서 나오니, 시드만 바꿔서는 '아무도 없음' 세계가 안 변한다. 시드 훑기에는 --base 를 같이 바꾼다
// 원천 규칙은 src/32-siege.js 한 곳(SZFS). 여기서는 공개 API 만 쓴다(judgeWeek · pickTarget · gOf · garrisonMilli …).
// 모든 난수는 (시드, 시즌, 주, 연합, 사람) 문자열의 해시에서 나온다 — 같은 시드면 같은 결과이고, 같은 사람의 주사위는 세계 상태가 달라져도
// 같다(스크립트 계정을 더한 짝 실험이 그대로 짝이 되는 이유).
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const srcPath = path.join(here, 'src', '32-siege.js');
vm.runInThisContext(readFileSync(srcPath, 'utf8'), { filename: srcPath });

const args = process.argv.slice(2);
const argv = (k, d) => { const i = args.indexOf(k); return i < 0 ? d : args[i + 1]; };
const N = +argv('--n', 1000);
const SEED = +argv('--seed', 1);
const BASE = +argv('--base', 0);
const MD = args.includes('--md');
const ONLY = argv('--only', '');
const PDEF = +argv('--pdef', 0.3);
const PRES = +argv('--presence', 0.6);
const VOTE = argv('--vote', 'mix');
const S = argv('--k', null) ? globalThis.SZFS.make(JSON.parse(argv('--k', '{}'))) : globalThis.SZFS;
const K = S.K, BLOCS = K.BLOCS, SECS = K.SECS;

// ---------------------------------------------------------------- 난수 · 사람
function stream(key) {
  let t = S.fnv1a32(key);
  return () => { t = (t + 0x6D2B79F5) | 0; let x = Math.imul(t ^ (t >>> 15), 1 | t); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
}
// 한 사람의 한 주: 노력 구성 55% 가끔(3~8) · 30% 보통(8~16) · 12% 열심(16~26) · 3% 몰입(48 = 한도)
function person(week, b, j) {
  const r = stream('sim|' + SEED + '|' + week + '|' + b + '|' + j);
  const present = r() < PRES, e = r(), x = r();
  let pts;
  if (e < 0.55) pts = 3 + Math.floor(x * 6);
  else if (e < 0.85) pts = 8 + Math.floor(x * 9);
  else if (e < 0.97) pts = 16 + Math.floor(x * 11);
  else pts = 48;
  return { present: present, pts: pts, uSide: r(), uPick: r(), uVote: r(), uVotePick: r() };
}

// ---------------------------------------------------------------- 시나리오
const SCEN = [
  { name: 'nobody', label: '아무도 없음', pop: [0, 0, 0, 0], probe: true },
  { name: 'lone14', label: '혼자 14점', pop: [0, 0, 0, 0], lone: { bloc: 0, pts: 14 }, probe: true },
  { name: '2/1/1/1', label: '2/1/1/1', pop: [2, 1, 1, 1] },
  { name: '5/3/2/1', label: '5/3/2/1', pop: [5, 3, 2, 1] },
  { name: '10/10/10/10', label: '10/10/10/10', pop: [10, 10, 10, 10] },
  { name: '60/20/15/5', label: '60/20/15/5', pop: [60, 20, 15, 5] },
  { name: '200/50/30/10', label: '200/50/30/10', pop: [200, 50, 30, 10] }
];
if (argv('--pop', null)) SCEN.push({ name: argv('--pop', ''), label: argv('--pop', ''), pop: argv('--pop', '').split('/').map(Number) });

function popCount(sc, week) {   // 그 주 참가자(3점 이상) 수 — 다음 주 G 의 재료. 세계 상태와 무관하다
  let n = 0;
  for (let b = 0; b < 4; b++) for (let j = 0; j < sc.pop[b]; j++) { const p = person(week, b, j); if (p.present && p.pts >= 3) n++; }
  if (sc.lone) n++;
  return n;
}

// ---------------------------------------------------------------- 한 시즌(4주)
// extra = {bloc, n, pts}: 한도를 채운 스크립트 계정 n 개가 매주 공격에 전부 건다
function simSeason(sc, si, extra, hook) {
  let world = S.emptyWorld();
  const base = 4 * (1000 + BASE + si);
  const weeks = [];
  for (let w = 0; w < 4; w++) {
    const week = base + w, reset = w === 0;
    const pre = reset ? S.emptyWorld() : world;
    const owners = S.ownersOf(pre), cnt = S.heldCounts(owners);
    const G = S.gOf(week > 0 ? popCount(sc, week - 1) : null);
    const garr = {};
    SECS.forEach((s) => { garr[s] = S.garrisonMilli({ G: G, owner: owners[s], heldByOwner: owners[s] ? cnt[owners[s]] : 0, fort: 0 }); });
    const targets = {};
    BLOCS.forEach((bl, bi) => {
      if (reset || VOTE === 'auto') { targets[bl] = S.autoTarget(week, bi, owners); return; }
      const legal = SECS.filter((s) => owners[s] !== bl);
      const votes = {};
      const voters = [];
      for (let j = 0; j < sc.pop[bi]; j++) { const p = person(week - 1, bi, j); if (p.present && p.pts >= 3) voters.push(p); }
      if (sc.lone && sc.lone.bloc === bi) voters.push({ lone: true, uVote: 0, uVotePick: 0 });
      voters.forEach((p) => {
        let pick;
        if (p.lone) {   // 혼자 하는 사람: 중립을 먼저, 없으면 수비대가 가장 낮은 곳 (같으면 섹터 순)
          pick = legal.slice().sort((x, y) => ((owners[x] ? 1 : 0) - (owners[y] ? 1 : 0)) || (garr[x] - garr[y]) || (x - y))[0];
        } else if (p.uVote < 0.5) pick = legal.slice().sort((x, y) => (garr[x] - garr[y]) || (x - y))[0];
        else pick = legal[Math.floor(p.uVotePick * legal.length)];
        if (pick !== undefined) votes[pick] = (votes[pick] || 0) + 1;
      });
      targets[bl] = S.pickTarget(votes, { week: week, blocIndex: bi, owners: owners, garrison: garr });
    });
    const people = { targets: targets, a: {}, d: {}, fort: {} };
    BLOCS.forEach((bl) => { people.a[bl] = {}; people.d[bl] = {}; });
    const addA = (bl, s, p) => { (people.a[bl][s] = people.a[bl][s] || []).push(p); };
    const addD = (bl, s, p) => { (people.d[bl][s] = people.d[bl][s] || []).push(p); };
    BLOCS.forEach((bl, bi) => {
      const heldSecs = SECS.filter((s) => owners[s] === bl);
      for (let j = 0; j < sc.pop[bi]; j++) {
        const p = person(week, bi, j);
        if (!p.present || p.pts < 1) continue;
        if (heldSecs.length && p.uSide < PDEF) addD(bl, heldSecs[Math.floor(p.uPick * heldSecs.length)], p.pts);
        else if (targets[bl]) addA(bl, targets[bl], p.pts);
      }
      if (sc.lone && sc.lone.bloc === bi && targets[bl]) addA(bl, targets[bl], sc.lone.pts);
      if (extra && extra.bloc === bi && targets[bl]) for (let e = 0; e < extra.n; e++) addA(bl, targets[bl], extra.pts);
    });
    const j = S.judgeWeek(world, week, people, { G: G });
    if (hook) hook({ week, w, reset, world: pre, owners, cnt, G, people, results: j.results });
    world = j.world;
    const heldEnd = S.heldCounts(S.ownersOf(world));
    weeks.push({ results: j.results, held: heldEnd, heldPre: cnt, owners: owners });
  }
  return { weeks: weeks, world: world };
}

// ---------------------------------------------------------------- 측정
const cl = (o) => JSON.parse(JSON.stringify(o));
function runScenario(sc) {
  const m = {
    seasons: N, flips: 0, flipsW0: 0, flipsW13: 0, w13: 0,
    heldWeeks: 0, lost: 0, big4: 0, bigAll4W4: 0, smallHolds: 0, endHeld: [0, 0, 0, 0], ever: [0, 0, 0, 0],
    // 짝 실험(같은 상태에서 한 곳만 바꿔 다시 판정)
    defN: 0, defLost0: 0, defLost8: 0, defLost8f: 0,
    loneA: 0, loneAok: 0, loneB: 0, loneBok: 0, ownN: 0, ownOk: 0, loneAll: 0, loneAllOk: 0
  };
  for (let si = 0; si < N; si++) {
    const hook = sc.probe ? (c) => {
      // 수비: 지금 가진 성채마다, 아무도 안 지킴 vs 사람 하나가 8점 지킴 vs 8점 + 보강 한도
      SECS.forEach((s) => {
        const ow = c.owners[s];
        if (!ow || c.reset) return;
        const r0 = c.results.find((r) => r.sec === s);
        m.defN++; if (r0.flipped) m.defLost0++;
        const p1 = cl(c.people); p1.d[ow][s] = [8];
        const r1 = S.judgeWeek(c.world, c.week, p1, { G: c.G }).results.find((r) => r.sec === s);
        if (r1.flipped) m.defLost8++;
        const p2 = cl(p1); p2.fort[s] = S.fortCap(c.G);
        const r2 = S.judgeWeek(c.world, c.week, p2, { G: c.G }).results.find((r) => r.sec === s);
        if (r2.flipped) m.defLost8f++;
      });
      // 공격: 연합 b 에 사람이 혼자 14점(다른 연합은 기본값만)
      BLOCS.forEach((bl, bi) => {
        const legal = SECS.filter((s) => c.owners[s] !== bl);
        const cands = c.reset ? [S.autoTarget(c.week, bi, c.owners)] : legal;
        cands.forEach((s) => {
          const p1 = cl(c.people); p1.targets[bl] = s; p1.a[bl] = {}; p1.a[bl][c.reset ? S.autoTarget(c.week, bi, c.owners) : s] = [14];
          // 기본 목표만 서로 다르게: 다른 연합의 목표는 그대로(자동)
          const r1 = S.judgeWeek(c.world, c.week, p1, { G: c.G }).results.find((r) => r.sec === s);
          const neutral = !c.owners[s];
          const ok = r1.owner === bl;
          if (!neutral) { m.ownN++; if (ok) m.ownOk++; return; }
          // 사람은 중립이 있으면 중립을 고른다 — 여러 곳이면 수비대 같으니 섹터 순 첫 곳만 센다
          if (s !== legal.filter((x) => !c.owners[x])[0] && !c.reset) { m.loneAll++; if (ok) m.loneAllOk++; return; }
          m.loneAll++; if (ok) m.loneAllOk++;
          if (c.reset) { m.loneA++; if (ok) m.loneAok++; } else { m.loneB++; if (ok) m.loneBok++; }
        });
      });
    } : null;
    const ex = sc.extra || null;
    const r = simSeason(sc, si, ex, hook);
    r.weeks.forEach((wk, w) => {
      const f = wk.results.filter((x) => x.flipped).length;
      m.flips += f; if (w === 0) m.flipsW0 += f; else { m.flipsW13 += f; m.w13++; }
      wk.results.forEach((x) => { if (x.prev && w > 0) { m.heldWeeks++; if (x.flipped) m.lost++; } });
      if (w === 3) BLOCS.forEach((bl, bi) => { if (wk.held[bl] > 0) m.ever[bi]++; });
    });
    const end = r.weeks[3].held;
    BLOCS.forEach((bl, bi) => { m.endHeld[bi] += end[bl]; });
    if (BLOCS.some((bl) => end[bl] === 4)) m.big4++;
    if (end[BLOCS[0]] === 4) m.bigAll4W4++;
    if (end[BLOCS[3]] > 0) m.smallHolds++;
  }
  return m;
}

const pc = (x, d) => (100 * x).toFixed(d === undefined ? 1 : d);
const f2 = (x) => x.toFixed(2);
const out = { n: N, seed: SEED, base: BASE, pdef: PDEF, presence: PRES, vote: VOTE, scen: {} };
const list = SCEN.filter((s) => !ONLY || s.name === ONLY);
list.forEach((sc) => { out.scen[sc.name] = runScenario(sc); });

// ---------------------------------------------------------------- 상한 계정(짝 실험)
function swing(pop, bloc, n, label) {
  const sc = { name: label, pop: pop };
  const a = { keepsEnd: 0, flips: 0, take: 0 }, b = { keepsEnd: 0, flips: 0, take: 0 };
  for (let si = 0; si < N; si++) {
    const r0 = simSeason(sc, si, null), r1 = simSeason(sc, si, { bloc: bloc, n: n, pts: 48 });
    [[r0, a], [r1, b]].forEach(([r, t]) => {
      t.keepsEnd += r.weeks[3].held[BLOCS[bloc]];
      r.weeks.forEach((wk) => wk.results.forEach((x) => { if (x.flipped) { t.flips++; if (x.owner === BLOCS[bloc]) t.take++; } }));
    });
  }
  return { label: label, bloc: bloc, n: n, keeps0: a.keepsEnd / N, keeps1: b.keepsEnd / N, take0: a.take / N, take1: b.take / N, flips0: a.flips / (4 * N), flips1: b.flips / (4 * N) };
}
const caps = [];
if (!ONLY) {
  caps.push(swing([5, 3, 2, 1], 3, 1, '5/3/2/1 · 가장 작은 연합 +1계정'));
  caps.push(swing([5, 3, 2, 1], 3, 8, '5/3/2/1 · 가장 작은 연합 +8계정'));
  caps.push(swing([5, 3, 2, 1], 0, 1, '5/3/2/1 · 가장 큰 연합 +1계정'));
  caps.push(swing([10, 10, 10, 10], 0, 1, '10/10/10/10 · +1계정'));
  caps.push(swing([10, 10, 10, 10], 0, 8, '10/10/10/10 · +8계정'));
}
out.caps = caps;

// ---------------------------------------------------------------- 출력
const band = (v, lo, hi) => (v >= lo && v <= hi ? '통과' : '밖');
const nb = out.scen['nobody'], ln = out.scen['lone14'], d60 = out.scen['60/20/15/5'];
const rows = [];
if (nb) {
  const flips = nb.flips / (4 * N);
  rows.push(['혼자 14점 · 중립 성채 이어받기(시즌 첫 주, 전부 중립)', pc(nb.loneAok / nb.loneA) + '%', '60~85%', band(nb.loneAok / nb.loneA, 0.60, 0.85)]);
  rows.push(['혼자 14점 · 중립 성채 이어받기(2~4주차, 중립이 남은 때)', nb.loneB ? pc(nb.loneBok / nb.loneB) + '%' : '-', '60~85%', nb.loneB ? band(nb.loneBok / nb.loneB, 0.60, 0.85) : '-']);
  rows.push(['가진 성채를 아무도 안 지킨 주: 넘어간 비율', pc(nb.defLost0 / nb.defN) + '%', '20~35%', band(nb.defLost0 / nb.defN, 0.20, 0.35)]);
  rows.push(['8점으로 지킨 주: 지킨 비율', pc(1 - nb.defLost8 / nb.defN) + '%', '90% 이상', band(1 - nb.defLost8 / nb.defN, 0.90, 1)]);
  rows.push(['사람 없는 세계: 주마다 주인이 바뀌는 성채', f2(flips), '0.5~1.2', band(flips, 0.5, 1.2)]);
  rows.push(['사람 없는 세계: 네 곳을 다 가진 연합이 나온 시즌(시즌 끝)', pc(nb.big4 / N) + '%', '5% 미만', band(nb.big4 / N, 0, 0.0499)]);
}
if (d60) {
  rows.push(['60/20/15/5: 가장 큰 연합이 4주째에 네 곳 전부', pc(d60.bigAll4W4 / N) + '%', '15% 미만', band(d60.bigAll4W4 / N, 0, 0.1499)]);
  rows.push(['60/20/15/5: 가장 작은 연합이 시즌 끝에 하나라도', pc(d60.smallHolds / N) + '%', '15% 이상', band(d60.smallHolds / N, 0.15, 1)]);
}

if (MD) {
  console.log('<!-- siege-sim --md 출력 시작 (n=' + N + ', seed=' + SEED + ', pdef=' + PDEF + ', presence=' + PRES + ', vote=' + VOTE + ') -->');
  console.log('### 합격선\n');
  console.log('| 측정 | 값 | 합격선 | 판정 |\n|---|---|---|---|');
  rows.forEach((r) => console.log('| ' + r.join(' | ') + ' |'));
  console.log('\n### 세계별\n');
  console.log('| 세계(연합별 사람 수) | 주당 바뀐 성채 | 주당(1주차) | 주당(2~4주차) | 시즌 끝 한 곳이라도 가진 연합 비율(연합 1~4) | 시즌 끝 평균 성채 수(연합 1~4) | 한 연합이 네 곳 전부 | 가진 성채가 넘어간 주 |\n|---|---|---|---|---|---|---|---|');
  list.forEach((sc) => {
    const m = out.scen[sc.name];
    console.log('| ' + sc.label + ' | ' + f2(m.flips / (4 * N)) + ' | ' + f2(m.flipsW0 / N) + ' | ' + f2(m.flipsW13 / m.w13) + ' | ' + m.ever.map((x) => pc(x / N, 0)).join('/') + '% | ' + m.endHeld.map((x) => f2(x / N)).join(' / ') + ' | ' + pc(m.big4 / N) + '% | ' + (m.heldWeeks ? pc(m.lost / m.heldWeeks) + '%' : '-') + ' |');
  });
  if (nb) {
    console.log('\n### 짝 실험 (사람 없는 세계에서 뽑은 같은 상태에 한 가지만 더해 다시 판정)\n');
    console.log('| 실험 | 표본 | 결과 |\n|---|---|---|');
    console.log('| 가진 성채, 아무도 안 지킴 | ' + nb.defN + ' | 넘어감 ' + pc(nb.defLost0 / nb.defN) + '% |');
    console.log('| 가진 성채, 8점 방어 | ' + nb.defN + ' | 넘어감 ' + pc(nb.defLost8 / nb.defN) + '% |');
    console.log('| 가진 성채, 8점 방어 + 보강 한도 | ' + nb.defN + ' | 넘어감 ' + pc(nb.defLost8f / nb.defN) + '% |');
    console.log('| 혼자 14점이 남의 성채 공격 | ' + nb.ownN + ' | 이어받음 ' + pc(nb.ownOk / nb.ownN) + '% |');
    console.log('| 혼자 14점이 중립 성채 공격(중립이 여럿이어도 전부 센다) | ' + nb.loneAll + ' | 이어받음 ' + pc(nb.loneAllOk / nb.loneAll) + '% |');
  }
  if (caps.length) {
    console.log('\n### 한도(48점/주)를 채운 스크립트 계정\n');
    console.log('| 세계 | 시즌 끝 성채(없을 때) | 시즌 끝 성채(있을 때) | 시즌당 이어받은 횟수(없을 때→있을 때) | 주당 바뀐 성채(없을 때→있을 때) |\n|---|---|---|---|---|');
    caps.forEach((c) => console.log('| ' + c.label + ' | ' + f2(c.keeps0) + ' | ' + f2(c.keeps1) + ' | ' + f2(c.take0) + ' → ' + f2(c.take1) + ' | ' + f2(c.flips0) + ' → ' + f2(c.flips1) + ' |'));
  }
  console.log('<!-- siege-sim --md 출력 끝 -->');
} else {
  console.log('n=' + N + ' seed=' + SEED + ' pdef=' + PDEF + ' presence=' + PRES + ' vote=' + VOTE);
  rows.forEach((r) => console.log(r.join(' | ')));
  list.forEach((sc) => { const m = out.scen[sc.name]; console.log(sc.name, 'flips/wk', f2(m.flips / (4 * N)), 'endHeld', m.endHeld.map((x) => f2(x / N)).join('/'), 'big4', pc(m.big4 / N), 'lostWk', m.heldWeeks ? pc(m.lost / m.heldWeeks) : '-'); });
  if (nb) console.log('probe', JSON.stringify({ def0: nb.defLost0 / nb.defN, def8: nb.defLost8 / nb.defN, def8f: nb.defLost8f / nb.defN, loneA: nb.loneAok / nb.loneA, loneB: nb.loneB ? nb.loneBok / nb.loneB : null, loneAll: nb.loneAllOk / nb.loneAll, own: nb.ownOk / nb.ownN, nA: nb.loneA, nB: nb.loneB }));
  caps.forEach((c) => console.log(JSON.stringify(c)));
}
