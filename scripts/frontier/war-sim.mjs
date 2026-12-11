// war-sim.mjs - Link War 균형 시뮬레이터 (봇 대 봇 몬테카를로, 헤드리스).
//   node scripts/frontier/war-sim.mjs [--n 2000] [--only sym|ladder|fronts|time] [--md]
//   node scripts/frontier/war-sim.mjs --map ms [--n 600] [--hold 2] [--setup '{"slot":...}']   성채 지도(ms) 공성 시나리오 표 (아래 '성채전' 구간)
// 원천 규칙은 src/30-rules.js 한 곳. 여기서는 SZFR 공개 API 만 쓴다.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.join(here, 'src', '30-rules.js');
vm.runInThisContext(readFileSync(src, 'utf8'), { filename: src });
const Z = globalThis.SZFR;
const R = Z.RULE;

const args = process.argv.slice(2);
const argv = (k, d) => { const i = args.indexOf(k); return i < 0 ? d : args[i + 1]; };
const N = +argv('--n', 2000);
const ONLY = (argv('--map', null) === 'ms' && argv('--only', 'all') !== 'duel') ? 'ms' : argv('--only', 'all');
const MD = args.includes('--md');
// 지도 수치 실험: --patch '{"m1":{"5":{"guard":1}}}'
if (argv('--patch', null)) { const pt = JSON.parse(argv('--patch', '{}')); for (const m in pt) for (const i in pt[m]) Object.assign(globalThis.SZFR.MAPS[m].nodes[+i], pt[m][i]); }
// 튜닝 실험용: --cfg '{"defMul":1}' 로 SZFR.CFG 를 덮어쓴다(최종값은 30-rules.js 에 박는다).
if (argv('--cfg', null)) Object.assign(Z.CFG, JSON.parse(argv('--cfg', '{}')));

// ---------------------------------------------------------------- 사람 대리 정책
// "가까운 허브로 뻗고, 중계망을 잇고, 집을 지킨다." SZFR 공개 API 만 쓴다(legal / preview / net).
function bfs(g, srcs) {
  const d = new Array(g.n).fill(99), q = [];
  srcs.forEach((s) => { d[s] = 0; q.push(s); });
  for (let h = 0; h < q.length; h++) { const u = q[h]; g.adj[u].forEach(([v]) => { if (d[v] > d[u] + 1) { d[v] = d[u] + 1; q.push(v); } }); }
  return d;
}
function humanPolicy(st, seat, rf) {
  const g = Z.graph(st.map), L = Z.legal(st, seat), S = st.S[seat], home = S.h, rules = st.rules;
  const orders = []; let P = S.p;
  const enemyAt = (i) => { let t = 0; for (const k in st.N[i].f) if (+k !== seat && st.S[+k].a) t += st.N[i].f[k]; return t; };
  const enemyNear = (i) => g.adj[i].reduce((t, [j]) => t + enemyAt(j), enemyAt(i));
  const mine = (i) => st.N[i].f[seat] | 0;
  // 1. 조선소를 둘 두면 한 라운드에 증강 8까지(조선소 하나는 4가 상한이라 보급이 남는다)
  const yardCount = st.N.reduce((t, x) => t + ((x.o === seat && (x.s & 2)) ? 1 : 0), 0);
  if ((rules & R.BUILD) && P >= 12 && yardCount < 2) {
    const cand = L.build.filter((b) => b.kinds.includes('Y') && enemyNear(b.node) === 0).map((b) => b.node);
    cand.sort((a, b) => (g.m.nodes[b].yield - g.m.nodes[a].yield) || a - b);
    if (cand.length) { orders.push(['b', cand[0], 'Y']); P -= 8; }
  }
  // 2. 증강 (조선소마다 4)
  if ((rules & R.BUILD) && P >= 2) {
    const yards = L.arm.map((a) => a.node);
    for (const y of yards) { if (orders.length >= 3 || P < 2) break; const n = Math.min(4, P); orders.push(['a', y, n]); P -= n; }
  }
  // 2b. 중계기: 중계기에서 두 칸 이상 떨어진 안전한 내 허브(없으면 내 노드)
  if ((rules & R.BUILD) && (rules & R.NET) && P >= 6 && L.build.length && orders.length < 3) {
    const relays = []; for (let i = 0; i < g.n; i++) if (st.N[i].o === seat && (st.N[i].s & 1)) relays.push(i);
    const dist = bfs(g, relays);
    let best = null, bs = 0;
    L.build.forEach((b) => {
      if (!b.kinds.includes('R')) return;
      const sc = (g.m.nodes[b.node].hub ? 4 : 0) + dist[b.node] - 2 * enemyNear(b.node);
      if (dist[b.node] >= 2 && enemyNear(b.node) === 0 && sc > bs) { bs = sc; best = b.node; }
    });
    if (best !== null) { orders.push(['b', best, 'R']); P -= 6; }
  }
  // 3. 확장: 내 것이 아닌 허브로. 허브·중계기·집에 선 무리는 위협만큼 남기고 여분만 보낸다.
  const targets = [];
  for (let i = 0; i < g.n; i++) if (st.N[i].o !== seat && g.m.nodes[i].hub) targets.push(i);
  if (!targets.length) for (let i = 0; i < g.n; i++) if (st.N[i].o !== seat && (st.N[i].s || nodeVal(i) >= 2)) targets.push(i);
  if (!targets.length) for (let i = 0; i < g.n; i++) if (st.N[i].o !== seat) targets.push(i);
  function nodeVal(i) { return g.m.nodes[i].yield; }
  const dist = bfs(g, targets);
  const srcs = L.move.slice().sort((a, b) => dist[a.from] - dist[b.from] || b.n - a.n);
  const usedFrom = {};
  for (const m of srcs) {
    if (orders.length >= 3) break;
    if (usedFrom[m.from]) continue;
    const nn = st.N[m.from];
    const holder = nn.o === seat && (g.m.nodes[m.from].hub || (nn.s & 1) || m.from === home);
    const keep = holder ? Math.min(m.n, enemyNear(m.from) > 0 ? enemyNear(m.from) + (nn.s ? 2 : 1) : 1) : 0;
    const send = m.n - keep;
    if (send < 1) continue;
    const opts = m.to.map((v) => ({ v, d: dist[v], own: st.N[v].o === seat }))
      .sort((a, b) => a.d - b.d || (a.own ? 1 : 0) - (b.own ? 1 : 0) || a.v - b.v);
    for (const o of opts) {
      if (o.d >= dist[m.from] && !(dist[m.from] === 0)) break;
      if (dist[m.from] === 0 && o.d !== 0) break;
      const order = ['m', m.from, o.v, send];
      let pv = Z.preview(st, seat, order);
      // 주사위가 있으면 2 모자라도 이기는 곳만(사람이 초록 고리를 믿되 여유를 둔다), 열린 공간은 헛피해가 커서 빈 곳이나 압도할 때만
      if (pv === 'win' && (rules & R.DICE) && send > 2 && Z.preview(st, seat, ['m', m.from, o.v, send - 2]) !== 'win' && !o.own) pv = 'even';
      if (pv === 'win' && (rules & R.KESSLER) && !o.own) {
        const nd2 = g.m.nodes[o.v];
        const hasDef = (st.N[o.v].o >= 0 && st.N[o.v].o !== seat && ((st.N[o.v].f[st.N[o.v].o] | 0) > 0)) || (st.N[o.v].o < 0 && g.m.nodes[o.v].guard > 0 && !st.N[o.v].gl);
        if (!nd2.orbit && !st.N[o.v].s && hasDef && Z.preview(st, seat, ['m', m.from, o.v, Math.max(1, Math.floor(send / 2))]) !== 'win') pv = 'even';
      }
      if (pv === 'win' || (o.own && dist[m.from] > 0)) { orders.push(order); usedFrom[m.from] = 1; break; }
    }
  }
  return Z.valid(st, seat, orders);
}

const POL = {
  L1: (st, s, rf) => Z.bot(1)(st, s, rf),
  L2: (st, s, rf) => Z.bot(2)(st, s, rf),
  H: humanPolicy
};

// ---------------------------------------------------------------- 한 판
function ownSig(st) { return st.N.map((x) => x.o).join(','); }
function relayHeld(st, seat) { const a = []; st.N.forEach((x, i) => { if (x.o === seat && (x.s & 1)) a.push(i); }); return a; }
function play(map, rules, rounds, pols, seed, timing) {
  let st = Z.newGame({ map, rules, rounds, seed, free: true, seats: pols.map((p) => ({ bot: p === 'L1' ? 1 : p === 'L2' ? 2 : 0 })) });
  const rf = Z.rng(seed);
  const mid = Math.floor(rounds / 2);
  let leaderMid = null, lastChange = 0, prevSig = ownSig(st), r = 0;
  const relayLost = pols.map(() => 0);
  let prevRelays = pols.map((_, s) => relayHeld(st, s));
  while (!Z.over(st)) {
    const orders = pols.map((p, s) => {
      if (!st.S[s].a) return [];
      if (timing) { const t0 = process.hrtime.bigint(); const o = POL[p](st, s, rf); timing.push(Number(process.hrtime.bigint() - t0) / 1e6); return o; }
      return POL[p](st, s, rf);
    });
    st = Z.resolve(st, orders, rf);
    r++;
    const sig = ownSig(st);
    if (sig !== prevSig) { lastChange = r; prevSig = sig; }
    for (let s = 0; s < pols.length; s++) {
      const now = relayHeld(st, s);
      prevRelays[s].forEach((i) => { if (st.N[i].o !== s) relayLost[s]++; });
      prevRelays[s] = now;
    }
    if (r === mid && !Z.over(st)) {
      const sc = Z.score(st);
      let best = -1, tie = false;
      sc.forEach((x, s) => {
        if (best < 0) { best = s; return; }
        const c = (x.hubs - sc[best].hubs) || (x.nodes - sc[best].nodes) || (x.fleet - sc[best].fleet);
        if (c > 0) { best = s; tie = false; } else if (c === 0) tie = true;
      });
      if (!tie) leaderMid = best;
    }
  }
  const w = Z.winner(st);
  const winners = w.tie || [w.seat];
  const full = st.r >= st.R && w.why === 'score';
  const stale = full && (st.r - lastChange) >= 3 ? 1 : 0;
  return { st, w, winners, rounds: st.r, why: w.why, leaderMid, stale, full, relayLost, score: Z.score(st) };
}

function share(res, seat) { let t = 0; res.forEach((x) => { if (x.winners.includes(seat)) t += 1 / x.winners.length; }); return t / res.length; }
const pct = (x) => (100 * x).toFixed(1);

function stats(res, n) {
  const k = res.length;
  const mean = res.reduce((a, x) => a + x.rounds, 0) / k;
  const link = res.filter((x) => x.why === 'link').length / k;
  const ties = res.filter((x) => x.w.tie).length / k;
  const stale = res.reduce((a, x) => a + x.stale, 0) / k;
  const fullN = res.filter((x) => x.full).length;
  const staleFull = fullN ? res.reduce((a, x) => a + x.stale, 0) / fullN : 0;
  let lw = 0, lt = 0;
  res.forEach((x) => { if (x.leaderMid !== null) { lt++; if (x.winners.includes(x.leaderMid)) lw += 1 / x.winners.length; } });
  const snow = lt ? lw / lt : 0;
  return { mean, link, ties, stale, staleFull, snow, lt: lt / k, seats: Array.from({ length: n }, (_, s) => share(res, s)) };
}

function run(map, rules, rounds, pols, n, base) {
  const res = [];
  for (let i = 0; i < n; i++) res.push(play(map, rules, rounds, pols, base + i * 7919));
  return res;
}

const out = [];
const log = (s) => { out.push(s); console.log(s); };

// ---------------------------------------------------------------- 대칭·길이·눈덩이
const SETS = [
  ['F1 m0 이동·점령만', 'm0', 0, +argv('--f1r', 6), 2],
  ['F2 m1 +NET', 'm1', R.NET, 8, 2],
  ['F3 m1 +NET+BUILD', 'm1', R.NET | R.BUILD, 8, 2],
  ['F4 m1 규칙 전체(63)', 'm1', R.ALL, 8, 2],
  ['m2 4인 F4층(NET+BUILD+KESSLER+DICE)', 'm2', R.NET | R.BUILD | R.KESSLER | R.DICE, 8, 4],
  ['m2 4인 전체(63)', 'm2', R.ALL, 8, 4],
  ['m2 3인 자유 항구판(63, 불균형 확인용)', 'm2', R.ALL, 8, 3]
];
if (ONLY === 'all' || ONLY === 'sym') {
  log('## 대칭 · 길이 · 눈덩이 · 교착  (동급 봇끼리, 판수 ' + N + ')');
  log('| 규칙 층 | 봇 | 좌석별 승률 % | 평균 라운드 | 연결승 % | 동률 % | 눈덩이 % | 교착(전체) % | 교착(끝까지 간 판) % |');
  log('|---|---|---|---|---|---|---|---|---|');
  for (const [name, map, rules, rounds, seats] of SETS) {
    for (const lv of ['L1', 'L2']) {
      const res = run(map, rules, rounds, Array(seats).fill(lv), N, 1000);
      const s = stats(res, seats);
      log(`| ${name} | ${lv} | ${s.seats.map(pct).join(' / ')} | ${s.mean.toFixed(2)} | ${pct(s.link)} | ${pct(s.ties)} | ${pct(s.snow)} | ${pct(s.stale)} | ${pct(s.staleFull)} |`);
    }
  }
}

// ---------------------------------------------------------------- 레벨 사다리
if (ONLY === 'all' || ONLY === 'ladder') {
  log('\n## L2(개척자) 대 L1(표류자)  — 좌석을 번갈아 배치');
  log('| 맵·규칙 | L2 승률 % (L2가 0번석) | L2 승률 % (L2가 1번석) | 평균 |');
  log('|---|---|---|---|');
  for (const [name, map, rules, rounds] of SETS.slice(0, 4)) {
    const a = run(map, rules, rounds, ['L2', 'L1'], N, 5000);
    const b = run(map, rules, rounds, ['L1', 'L2'], N, 9000);
    const wa = share(a, 0), wb = share(b, 1);
    log(`| ${name} | ${pct(wa)} | ${pct(wb)} | ${pct((wa + wb) / 2)} |`);
  }
}

// ---------------------------------------------------------------- 혼자 하기 전선
if (ONLY === 'all' || ONLY === 'fronts') {
  log('\n## 혼자 하기 전선 4개 — 사람 대리 정책(H) 승률');
  log('| 전선 | 맵 | 규칙 | 라운드 | 상대 | 승리 조건 | 승률 % | 사람 단독1위 / 공동1위 % | 연결승으로 끝난 판 % |');
  log('|---|---|---|---|---|---|---|---|---|');
  const hubMajority = (x, seat) => { const g = Z.graph(x.st.map); return x.score[seat].hubs * 2 > g.hubs.length; };
  const FR = [
    ['F1 앞마당', 'm0', 0, 6, ['H', 'L1'], '허브 과반', (x) => hubMajority(x, 0) || x.winners.includes(0) && x.why === 'link'],
    ['F2 얼음 띠', 'm1', R.NET, 8, ['H', 'L1'], '연결 승리', (x) => x.why === 'link' && x.w.seat === 0],
    ['F3 문턱', 'm1', R.NET | R.BUILD, 8, ['H', 'L2'], '중계기 안 잃고 승리', (x) => x.winners.includes(0) && x.w.seat === 0 && x.relayLost[0] === 0],
    ['F4 요람들', 'm2', R.NET | R.BUILD | R.KESSLER | R.DICE, 8, ['H', 'L2', 'L2', 'L1'], '1위', (x) => x.winners.includes(0)]
  ];
  for (const [name, map, rules, rounds, pols, goal, win] of FR) {
    let w = 0, cnt = 0, solo = 0, shared = 0, lnk = 0, fullGames = 0;
    const seatsN = pols.length;
    for (let i = 0; i < N; i++) {
      // 사람 자리를 돌려 가며 공정하게(대칭 맵)
      const rot = i % seatsN, arrange = pols.map((_, k) => pols[(k - rot + seatsN) % seatsN]);
      const hSeat = arrange.indexOf('H');
      const x = play(map, rules, rounds, arrange, 20000 + i * 104729);
      // 승리 판정은 사람 자리 기준으로 다시 쓴다
      const flip = { ...x, winners: x.winners.map((s) => (s - hSeat + seatsN) % seatsN), relayLost: x.relayLost.map((_, k) => x.relayLost[(k + hSeat) % seatsN]), score: x.score.map((_, k) => x.score[(k + hSeat) % seatsN]), w: { ...x.w, seat: (x.w.seat - hSeat + seatsN) % seatsN } };
      if (flip.w.tie) flip.w.tie = flip.w.tie.map((s) => (s - hSeat + seatsN) % seatsN);
      if (win(flip)) w++;
      if (flip.winners.length === 1 && flip.winners[0] === 0) solo++;
      if (flip.winners.length > 1 && flip.winners.includes(0)) shared++;
      if (flip.why === 'link') lnk++;
      cnt++;
    }
    log(`| ${name} | ${map} | ${rules} | ${rounds} | ${pols.join('·')} | ${goal} | ${pct(w / cnt)} | ${pct(solo / cnt)} / ${pct(shared / cnt)} | ${pct(lnk / cnt)} |`);
  }
}

// ---------------------------------------------------------------- 임의 대결 (--duel H,L2 --map m1 --rules 3 --rounds 8)
if (ONLY === 'duel') {
  const pols = argv('--duel', 'H,L1').split(',');
  const map = argv('--map', 'm1'), rules = +argv('--rules', R.NET | R.BUILD), rounds = +argv('--rounds', 8);
  const k = pols.length; const wins = pols.map(() => 0); let link = 0;
  for (let i = 0; i < N; i++) {
    const rot = i % k, arr = pols.map((_, j) => pols[(j - rot + k) % k]);
    const x = play(map, rules, rounds, arr, 31000 + i * 104729);
    x.winners.forEach((sd) => { wins[(arr[sd] === pols[0] && false) ? 0 : 0] += 0; });
    x.winners.forEach((sd) => { const who = arr[sd]; const idx = pols.indexOf(who); wins[idx] += 1 / x.winners.length; });
    if (x.why === 'link') link++;
  }
  log(pols.map((p, j) => `${p}: ${pct(wins[j] / N)}%`).join('  ') + `  (연결승 ${pct(link / N)}%)`);
}

// ---------------------------------------------------------------- 성채전 (--map ms)
// 공격 좌석(att) 대 수비 좌석. 정책: L1 · L2 (봇), HA 정직한 공격(성채로 곧장 가서 쥔다), HD 수비(성채에 예비대, 잃으면 되찾는다),
// SN 저격(마지막 두 라운드까지 성채를 건드리지 않고 이웃 노드에 모았다가 한꺼번에 친다). 전부 SZFR 공개 API(legal/preview/valid)만 쓴다.
function msEnemyAt(st, seat, i) { let t = 0; for (const k in st.N[i].f) if (+k !== seat && st.S[+k].a) t += st.N[i].f[k]; return t; }
function msArm(st, seat, L, orders) {
  let P = st.S[seat].p;
  if (!(st.rules & R.BUILD) || P < 2) return;
  for (const a of L.arm) { if (P < 2) break; const n = Math.min(4, P); orders.push(['a', a.node, n]); P -= n; }
}
// 합친 도착을 미리 보는 미리보기: 같은 노드로 가는 이번 라운드 앞선 명령 병력을 더한다.
function msPreview(st, seat, from, to, n, planned) {
  const extra = planned[to] || 0;
  return Z.preview(st, seat, ['m', from, to, n + extra]);
}
function msAttackPolicy(mode) {
  return (st, seat, rf) => {
    const g = Z.graph(st.map), sc = st.sc, C = sc.c, L = Z.legal(st, seat), home = st.S[seat].h, orders = [], planned = {};
    const dC = bfs(g, [C]);
    const strike = st.r >= st.R - 2, lastRound = st.r >= st.R - 1;
    const sn = mode === 'sniper' && !strike;
    msArm(st, seat, L, orders);
    const holdsC = st.N[C].o === seat;
    const srcs = L.move.slice().sort((a, b) => dC[a.from] - dC[b.from] || b.n - a.n);
    for (const m of srcs) {
      if (orders.length >= 3) break;
      if (m.from === C && holdsC) continue;                      // 성채를 쥐었으면 떠나지 않는다
      const keep = m.from === home ? 1 : 0, send = m.n - keep;
      if (send < 1) continue;
      if (sn && dC[m.from] <= 1) continue;                       // 저격: 이웃 노드까지만 와서 기다린다
      const opts = m.to.filter((v) => dC[v] < dC[m.from] && !(sn && v === C)).sort((a, b) => dC[a] - dC[b] || a - b);
      for (const v of opts) {
        const own = st.N[v].o === seat;
        const pv = own ? 'win' : msPreview(st, seat, m.from, v, send, planned);
        const allIn = mode === 'sniper' && lastRound && v === C;   // 마지막 라운드의 일제 공격은 이기는지 따지지 않는다
        if (pv === 'win' || allIn) { orders.push(['m', m.from, v, send]); planned[v] = (planned[v] || 0) + send; break; }
      }
    }
    return Z.valid(st, seat, orders);
  };
}
function msDefendPolicy(st, seat, rf) {
  const g = Z.graph(st.map), sc = st.sc, C = sc.c, L = Z.legal(st, seat), home = st.S[seat].h, orders = [], planned = {};
  const dC = bfs(g, [C]);
  msArm(st, seat, L, orders);
  const holdsC = st.N[C].o === seat;
  const near = (i) => g.adj[i].reduce((t, [j]) => t + msEnemyAt(st, seat, j), msEnemyAt(st, seat, i));
  const srcs = L.move.slice().sort((a, b) => dC[a.from] - dC[b.from] || b.n - a.n);
  if (!holdsC) {
    // 되찾기: 이웃 노드에 선 병력을 합쳐 이길 수 있을 때만 한꺼번에 친다
    const take = [], plan = {};
    for (const m of srcs.filter((x) => x.to.includes(C)).sort((x, y) => y.n - x.n)) {
      const send = m.n - (m.from === home ? 1 : 0);
      if (send < 1 || orders.length + take.length >= 3) continue;
      take.push(['m', m.from, C, send]); plan[C] = (plan[C] || 0) + send;
      if (Z.preview(st, seat, ['m', m.from, C, plan[C]]) === 'win') { orders.push(...take); planned[C] = plan[C]; break; }
    }
  }
  for (const m of srcs) {
    if (orders.length >= 3) break;
    if (m.from === C && holdsC) continue;                          // 성채의 예비대는 남는다
    if (orders.some((o) => o[0] === 'm' && o[1] === m.from)) continue;
    const thr = near(m.from), keep = m.from === home ? Math.max(1, Math.min(m.n, thr + 1)) : 0, send = m.n - keep;
    if (send < 1) continue;
    const opts = m.to.filter((v) => dC[v] < dC[m.from]).sort((a, b) => dC[a] - dC[b] || a - b);
    for (const v of opts) {
      const own = st.N[v].o === seat;
      if (own || msPreview(st, seat, m.from, v, send, planned) === 'win') { orders.push(['m', m.from, v, send]); planned[v] = (planned[v] || 0) + send; break; }
    }
  }
  return Z.valid(st, seat, orders);
}
// 단순한 사람(리뷰 linkwar-1): 한 줄짜리 정책 둘. 조선소에 증강을 채우고, 가진 병력을 매 라운드 성채 쪽으로 한 칸씩 민다.
// 공격이 쓰면 RUSH, 수비가 쓰면 TURT(똑같은 정책 — 성채에 몰려 앉는다). 이기는지 미리 보지 않고, 예비대도 두지 않는다.
function msNaive(st, seat) {
  const g = Z.graph(st.map), C = st.sc.c, L = Z.legal(st, seat), orders = [];
  let P = st.S[seat].p;
  for (const a of L.arm) { if (orders.length >= 3 || P < 1) break; const n = Math.min(4, P); orders.push(['a', a.node, n]); P -= n; }
  const d = bfs(g, [C]), nodes = [];
  for (let i = 0; i < g.n; i++) if ((st.N[i].f[seat] | 0) > 0 && i !== C) nodes.push(i);
  nodes.sort((a, b) => d[a] - d[b]);
  for (const i of nodes) {
    if (orders.length >= 3) break;
    const nxt = g.adj[i].map((a) => a[0]).filter((v) => d[v] < d[i]).sort((a, b) => a - b)[0];
    if (nxt !== undefined) orders.push(['m', i, nxt, st.N[i].f[seat] | 0]);
  }
  return Z.valid(st, seat, orders);
}
POL.RUSH = msNaive; POL.TURT = msNaive;
POL.HA = msAttackPolicy('honest');
POL.SN = msAttackPolicy('sniper');
POL.HD = msDefendPolicy;
// 서투른 사람: 명령을 각각 30% 확률로 놓친다(봇 L2 의 botSlip 0.1 보다 거칠다). 같은 정책의 약한 판.
const casual = (f, p) => (st, seat, rf) => Z.valid(st, seat, f(st, seat, rf).filter((o, i) => rf('slip:' + st.r + ':' + seat + ':' + i)() >= p));
POL.HAc = casual(POL.HA, 0.3); POL.HDc = casual(POL.HD, 0.3); POL.RUSHc = casual(POL.RUSH, 0.3); POL.TURTc = casual(POL.TURT, 0.3);
// 설계 제안 확인용: L1 과 L2 사이의 상대 = L2 가 명령을 일정 확률로 놓친다(엔진 변경 없이 화면 쪽에서 낼 수 있다)
POL.L2a = casual(POL.L2, +argv('--slip-a', 0.1)); POL.L2b = casual(POL.L2, +argv('--slip-b', 0.2));
const POLN = { L1: 1, L2: 2, HA: 0, SN: 0, RUSH: 0, TURT: 0, HD: 0, HAc: 0, HDc: 0, RUSHc: 0, TURTc: 0, L2a: 2, L2b: 2 };
// 'RUSH@15' = RUSH 가 명령을 15% 놓친다(사람 손 흉내의 거친 근사). 임의 정책에 붙일 수 있다.
function resolvePol(name) {
  if (POL[name]) return;
  const m = /^(\w+)@(\d+)$/.exec(name);
  if (m && POL[m[1]]) { POL[name] = casual(POL[m[1]], +m[2] / 100); POLN[name] = POLN[m[1]]; }
}
function playMs(pa, pd, seed, att, hold, rounds) {
  resolvePol(pa); resolvePol(pd);
  const pols = [0, 0]; pols[att] = pa; pols[1 - att] = pd;
  let st = Z.newGame({ map: 'ms', rounds, seed, att, hold, seats: pols.map((p) => ({ bot: POLN[p] })) });
  const rf = Z.rng(seed), C = st.sc.c;
  let ownerBefore = -2, keepFlips = 0, prevOwner = st.N[C].o, prevWasAtt = false;
  while (!Z.over(st)) {
    ownerBefore = st.N[C].o;
    st = Z.resolve(st, pols.map((p, s) => (st.S[s].a ? POL[p](st, s, rf) : [])), rf);
    if (st.N[C].o !== prevOwner) { keepFlips++; prevOwner = st.N[C].o; }
  }
  const w = Z.winner(st);
  return { attWin: w.seat === att, why: w.why, rounds: st.r, lastFlip: st.r >= st.R && st.N[C].o !== ownerBefore, flips: keepFlips, size: JSON.stringify(st).length };
}
// 정책 행렬(--matrix): 공격 정책 × 수비 정책 공격 승률. 사람 대리가 하나(HA/HD)가 아니라 여럿일 때 띠를 지키는지 본다(리뷰 linkwar-1·2).
// 띠 기준: 같은 급 봇 45~55 · 사람 공격(HA·RUSH) 대 L2 55~85 · 사람 수비(HD·TURT) 대 L2 공격에서 수비 55~85 · 단순 공격(RUSH) 대 사람 수비 25~85.
// HA(이긴다고 미리 본 곳만 치는 신중한 공격)는 예비대가 있는 수비에게 늘 0 이다 — 신중함이 약점인 정책이라 사람끼리 띠에서 뺀다(기준표가 아니라 참고 칸).
// '**!**' = 점 추정치도 구간도 띠 밖, '~' = 점은 밖이지만 95% 구간이 띠에 걸친다.
// --setup '{...}' 로 시작 배치를 덮어쓰고, 판 수는 --n (한 칸마다).
if (ONLY === 'ms' && args.includes('--matrix')) {
  if (argv('--setup', null)) Object.assign(Z.MAPS.ms.setup, JSON.parse(argv('--setup', '{}')));
  const NS = +argv('--n', 400), HOLD = +argv('--hold', 0) || undefined, RND = +argv('--rounds', 8);
  const A = ['L1', 'L2', 'HA', 'RUSH', 'SN'], D = ['L1', 'L2', 'HD', 'TURT'];
  const cell = {};
  const rule = (a, d) => {
    if (a === d && (a === 'L1' || a === 'L2')) return [45, 55, '같은 급'];
    if (d === 'L2' && (a === 'HA' || a === 'RUSH')) return [55, 85, '사람 공격 대 L2'];
    if (a === 'L2' && (d === 'HD' || d === 'TURT')) return [15, 45, '사람 수비 대 L2'];
    if (a === 'RUSH' && (d === 'HD' || d === 'TURT')) return [25, 85, '단순 공격 대 사람 수비'];
    return null;
  };
  // --cells 'L2>HD,RUSH>TURT': 지정한 칸만 재서 JSON 한 줄로 낸다(시작 배치 탐색용)
  if (argv('--cells', null)) {
    const o = {};
    for (const c of argv('--cells', '').split(',')) {
      const [a, d] = c.split('>'); let w = 0;
      for (let i = 0; i < NS; i++) if (playMs(a, d, 1000 + i * 7919, i % 2, HOLD, RND).attWin) w++;
      o[c] = +(100 * w / NS).toFixed(1);
    }
    console.log(JSON.stringify(o)); process.exit(0);
  }
  log(`## 정책 행렬 ms (공격 승률 %, 칸마다 ${NS}판, 공격 좌석 번갈아, 라운드 ${RND}, 성채 연속 ${HOLD || Z.MAPS.ms.setup.hold})`);
  log('| 공격＼수비 | ' + D.join(' | ') + ' |\n|---|' + D.map(() => '---').join('|') + '|');
  const bad = [];
  for (const a of A) {
    const cols = [];
    for (const d of D) {
      let w = 0;
      for (let i = 0; i < NS; i++) if (playMs(a, d, 1000 + i * 7919, i % 2, HOLD, RND).attWin) w++;
      const v = 100 * w / NS, r = rule(a, d); cell[a + '>' + d] = v;
      const ci = 196 * Math.sqrt((v / 100) * (1 - v / 100) / NS), pt = r && (v < r[0] || v > r[1]), hard = r && (v + ci < r[0] || v - ci > r[1]);
      if (pt) bad.push(`${a}>${d} ${v.toFixed(1)}±${ci.toFixed(1)} (${r[2]} ${r[0]}~${r[1]}${hard ? '' : ', 구간은 걸침'})`);
      cols.push(v.toFixed(1) + (hard ? ' **!**' : pt ? ' ~' : ''));
    }
    log(`| ${a} | ${cols.join(' | ')} |`);
  }
  log(bad.length ? '띠 밖: ' + bad.join(' · ') : '띠 밖 없음');
}

if (ONLY === 'ms' && !args.includes('--matrix')) {
  const HOLD = +argv('--hold', 0) || undefined, RND = +argv('--rounds', 8);
  if (argv('--setup', null)) Object.assign(Z.MAPS.ms.setup, JSON.parse(argv('--setup', '{}')));
  const NS = +argv('--n', 600);
  const row = (pa, pd) => {
    let w = 0, fl = 0, rs = 0, kf = 0, big = 0; const why = {};
    for (let i = 0; i < NS; i++) {
      const x = playMs(pa, pd, 1000 + i * 7919, i % 2, HOLD, RND);   // 공격 좌석을 번갈아
      if (x.attWin) w++; if (x.lastFlip) fl++; rs += x.rounds; kf += x.flips; why[x.why] = (why[x.why] || 0) + 1; big = Math.max(big, x.size);
    }
    return { w: w / NS, fl: fl / NS, rs: rs / NS, kf: kf / NS, why, big };
  };
  const line = (lab, pa, pd, band) => {
    const x = row(pa, pd), ci = 1.96 * Math.sqrt(x.w * (1 - x.w) / NS);
    log(`| ${lab} | ${pa} | ${pd} | ${pct(x.w)} ± ${pct(ci)} | ${band ? band(x.w) : ''} | ${x.rs.toFixed(2)} | ${pct(x.fl)} | ${x.kf.toFixed(2)} | ${Object.keys(x.why).sort().map((k) => k + ' ' + x.why[k]).join(' · ')} | ${x.big} |`);
    return x;
  };
  const HEAD = '| 구분 | 공격 | 수비 | 공격 승률 % (95%) | 띠 | 평균 라운드 | 마지막 라운드에 성채 주인이 바뀐 판 % | 성채 주인 변경 횟수/판 | why | JSON 최대 B |\n|---|---|---|---|---|---|---|---|---|---|';
  const band = (lo, hi) => (w) => (w * 100 >= lo && w * 100 <= hi ? '달성' : '**미달**');
  log(`## 성채전 지도 ms (판수 ${NS}/행, 공격 좌석 번갈아, 라운드 ${RND}, 성채 연속 보유 ${HOLD || Z.MAPS.ms.setup.hold})`);
  log('\n### 봇 대 봇 (급 조합 전부)\n' + HEAD);
  line('같은 급', 'L1', 'L1', band(45, 55)); line('같은 급', 'L2', 'L2', band(45, 55)); line('급 차이', 'L2', 'L1'); line('급 차이', 'L1', 'L2');
  log('\n### 사람 대리 정책 — 혼자 하기 상대: 섹터 2~3 성채 = L1, 섹터 4~5 성채 = L2 (사람 승률 목표 55~85%)\n' + HEAD);
  const hw = (w) => (w * 100 >= 55 && w * 100 <= 85 ? '달성' : '**미달**');
  const hwd = (w) => ((1 - w) * 100 >= 55 && (1 - w) * 100 <= 85 ? '달성(수비 승률 ' + pct(1 - w) + ')' : '**미달**(수비 승률 ' + pct(1 - w) + ')');
  const ha1 = line('사람=공격', 'HA', 'L1', hw), ha2 = line('사람=공격', 'HA', 'L2', hw);
  line('사람=수비', 'L1', 'HD', hwd); line('사람=수비', 'L2', 'HD', hwd);
  log('\n### 서투른 사람 대리(명령 30% 놓침) — 같은 정책의 약한 판\n' + HEAD);
  line('서투른=공격', 'HAc', 'L1', hw); line('서투른=공격', 'HAc', 'L2', hw); line('서투른=수비', 'L1', 'HDc', hwd); line('서투른=수비', 'L2', 'HDc', hwd);
  log('\n### 제안 확인: L1 과 L2 사이의 상대 = L2 가 명령을 일정 확률로 놓친다 (a ' + argv('--slip-a', 0.1) + ' · b ' + argv('--slip-b', 0.2) + ')\n' + HEAD);
  line('L2 놓침 a', 'L2a', 'L2a', band(45, 55)); line('사람=공격', 'HA', 'L2a', hw); line('사람=공격', 'HA', 'L2b', hw);
  line('사람=수비', 'L2a', 'HD', hwd); line('사람=수비', 'L2b', 'HD', hwd);
  log('\n### 저격 정책(SN: 마지막 두 라운드까지 성채를 건드리지 않다가 일제 공격) 대 정직한 공격(HA)\n' + HEAD);
  const sn1 = line('저격', 'SN', 'L1'), sn2 = line('저격', 'SN', 'L2'), snd = line('저격', 'SN', 'HD'), had = line('정직(비교)', 'HA', 'HD');
  log(`\n저격 − 정직 (같은 수비에 대해, %p): 대 L1 ${((sn1.w - ha1.w) * 100).toFixed(1)} · 대 L2 ${((sn2.w - ha2.w) * 100).toFixed(1)} · 대 사람 수비 ${((snd.w - had.w) * 100).toFixed(1)}  (한도 +10%p)`);
}

// ---------------------------------------------------------------- 봇 한 턴 시간
if (ONLY === 'all' || ONLY === 'time') {
  const t = [];
  for (let i = 0; i < 60; i++) play('m2', R.ALL, 8, ['L2', 'L2', 'L2', 'L2'], 777 + i, t);
  t.sort((a, b) => a - b);
  log(`\n## 봇 한 턴 시간 (m2 4인 L2, ${t.length}회): 평균 ${(t.reduce((a, b) => a + b, 0) / t.length).toFixed(2)} ms · p99 ${t[Math.floor(t.length * 0.99)].toFixed(2)} ms · 최대 ${t[t.length - 1].toFixed(2)} ms`);
}
