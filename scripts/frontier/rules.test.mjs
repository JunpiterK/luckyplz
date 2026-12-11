// rules.test.mjs - SZFR(링크 워 규칙) 시험.  실행: node --test scripts/frontier/rules.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(here, 'src', '30-rules.js');
const srcText = readFileSync(SRC, 'utf8');
vm.runInThisContext(srcText, { filename: SRC });
const Z = globalThis.SZFR;
const R = Z.RULE;
const J = (x) => JSON.stringify(x);
const clone = (x) => JSON.parse(JSON.stringify(x));

function deepFreeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(deepFreeze); }
  return o;
}
// 시험용 장면: 새 판에서 칸을 손으로 고친다
function mk(map, rules, nSeats = 2, extra = {}) {
  const st = Z.newGame({ map, rules, seats: Array.from({ length: nSeats }, () => ({})), seed: 1, rounds: 8, ...extra });
  return st;
}
function put(st, node, o, f = {}, s = 0) { const n = st.N[node]; n.o = o; n.s = s; n.f = {}; for (const k in f) n.f[k] = f[k]; if (o >= 0) n.gl = 1; return st; }
function clearAll(st) { st.N.forEach((n, i) => { n.o = -1; n.s = 0; n.f = {}; n.d = 0; }); return st; }
const noRng = () => () => 0.5;

// ---------------------------------------------------------------- 지도
test('지도: 구조·좌표·이름·장면 번호·연결', () => {
  const bible = path.join(here, '..', 'stagebg', 'bible.json');
  const ids = existsSync(bible) ? new Set(JSON.parse(readFileSync(bible, 'utf8')).stages.map((s) => s.id)) : null;
  const want = { m0: [7, [2, 2]], m1: [12, [2, 2]], m2: [16, [3, 4]] };
  for (const id of Object.keys(want)) {
    const m = Z.MAPS[id];
    assert.equal(m.nodes.length, want[id][0], id + ' 노드 수');
    assert.deepEqual(m.seats, want[id][1]);
    const seen = new Set();
    m.lanes.forEach(([a, b, l]) => {
      assert.ok(a !== b && a >= 0 && b >= 0 && a < m.nodes.length && b < m.nodes.length);
      assert.ok(l === 1 || l === 2, '길이 1 또는 2');
      const k = Math.min(a, b) + ',' + Math.max(a, b);
      assert.ok(!seen.has(k), '중복 길 ' + k); seen.add(k);
    });
    m.nodes.forEach((n, i) => {
      assert.equal(n.id, i);
      assert.ok(n.name.ko && n.name.en, '이름 ko/en');
      assert.ok(n.x >= 0 && n.x <= 100 && n.y >= 0 && n.y <= 100);
      assert.equal(typeof n.hub, 'boolean'); assert.equal(typeof n.orbit, 'boolean');
      assert.ok(Number.isInteger(n.yield) && n.yield >= 0 && Number.isInteger(n.guard) && n.guard >= 0);
      assert.match(n.vista, /^s\d{3}$/);
      if (ids) assert.ok(ids.has(n.vista), n.vista + ' 가 bible.json 에 없음');
    });
    // 연결 그래프
    const g = Z.graph(id), q = [0], vis = new Set([0]);
    while (q.length) { const u = q.pop(); g.adj[u].forEach(([v]) => { if (!vis.has(v)) { vis.add(v); q.push(v); } }); }
    assert.equal(vis.size, m.nodes.length, id + ' 는 하나로 이어져야 한다');
    // 본거지
    assert.equal(m.homes.length, id === 'm2' ? 4 : 2);
    // 허브가 홀수 아니어도 과반 판정은 엄격(>절반)
    assert.ok(g.hubs.length >= 3);
  }
});

test('지도: 대칭(m0·m1 점대칭, m2 회전) — 좌석 공정성의 전제', () => {
  function check(id, perm) {
    const m = Z.MAPS[id];
    const key = (a, b, l) => Math.min(a, b) + ',' + Math.max(a, b) + ':' + l;
    const A = new Set(m.lanes.map(([a, b, l]) => key(a, b, l)));
    m.lanes.forEach(([a, b, l]) => assert.ok(A.has(key(perm[a], perm[b], l)), id + ' 길 대칭 ' + a + '-' + b));
    m.nodes.forEach((n, i) => {
      const q = m.nodes[perm[i]];
      assert.equal(n.hub, q.hub); assert.equal(n.orbit, q.orbit); assert.equal(n.yield, q.yield); assert.equal(n.guard, q.guard);
    });
  }
  check('m0', [6, 5, 4, 3, 2, 1, 0]);
  check('m1', Array.from({ length: 12 }, (_, i) => 11 - i));
  check('m2', Array.from({ length: 16 }, (_, i) => Math.floor(i / 4) * 4 + ((i % 4) + 1) % 4));
  // m2 거울: 본거지 k <-> -k(1,3 고정). 관문 k <-> -k, 길목 e_k <-> e_{-k-1}, 허브 k <-> -k
  const mir = Array.from({ length: 16 }, (_, i) => { const b = Math.floor(i / 4), k = i % 4; return b === 2 ? b * 4 + ((3 - k) % 4) : b * 4 + ((4 - k) % 4); });
  check('m2', mir);
});

test('금지어·상표·캡슐: 원천과 지도 이름에 없다', () => {
  const stripped = srcText.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.ok(!/Math\.random|Date\.now|new Date|performance\.now|\bdocument\b|\bwindow\.(?!SZFR)/.test(stripped.replace("typeof window !== 'undefined') ? window : globalThis", '')), '비결정·DOM 사용 금지');
  const banned = /federation|concord|centauri|meridian|kuiper|trojan|star ?wars|star ?trek|spacex|starship|starlink|nasa|capsule|캡슐/i;
  assert.ok(!banned.test(srcText), '원천에 금지어');
  for (const m of Object.values(Z.MAPS)) m.nodes.forEach((n) => { assert.ok(!banned.test(n.name.ko + ' ' + n.name.en)); });
});

// ---------------------------------------------------------------- 난수
test('rng: 같은 (씨앗,라벨)=같은 수열, 라벨이 다르면 다른 수열, [0,1)', () => {
  const a = Z.rng(5), b = Z.rng(5), c = Z.rng(6);
  const x = a('x'), y = b('x'), z = a('y'), w = c('x');
  let diffLabel = false, diffSeed = false;
  for (let i = 0; i < 50; i++) {
    const p = x(), q = y(), r = z(), s = w();
    assert.equal(p, q); assert.ok(p >= 0 && p < 1);
    if (p !== r) diffLabel = true; if (p !== s) diffSeed = true;
  }
  assert.ok(diffLabel && diffSeed);
  // 첫 값의 대략적 균등성
  let lo = 0; for (let i = 0; i < 2000; i++) if (Z.rng(i)('l')() < 0.5) lo++;
  assert.ok(lo > 900 && lo < 1100, '균등 ' + lo);
});

// ---------------------------------------------------------------- 새 판
test('newGame: 좌석·본거지·규칙 기본값, 3인 m2 는 4번째를 봇이 채운다', () => {
  const st = Z.newGame({ map: 'm1', seats: [{ bloc: 'league' }, { bloc: 'assembly', bot: 2, name: '개척자' }], seed: 9 });
  assert.equal(st.n, 2); assert.equal(st.R, 8); assert.equal(st.rules, R.ALL); assert.equal(st.mods, null);
  assert.equal(st.S[0].b, 'league'); assert.equal(st.S[1].bot, 2); assert.equal(st.S[1].nm, '개척자');
  assert.equal(st.N[0].o, 0); assert.equal(st.N[0].s, 3); assert.equal(st.N[11].o, 1);
  assert.equal(st.N[0].f[0], 4); assert.equal(st.S[0].p, 6);
  assert.equal(Z.newGame({ map: 'm1', rules: 0, seats: [{}, {}] }).S[0].p, 0, 'BUILD 없으면 추진제 없음');
  const m2 = Z.newGame({ map: 'm2', seats: [{}, {}, {}] });
  assert.equal(m2.n, 4); assert.equal(m2.S[3].bot, 1);
  const free = Z.newGame({ map: 'm2', seats: [{}, {}, {}], free: true });
  assert.equal(free.n, 3); assert.equal(free.N[Z.MAPS.m2.homes[3]].o, -1);
  assert.equal(Z.newGame({ map: 'm0', seats: [{}, {}, {}, {}] }).n, 2);
  assert.equal(Z.newGame({ map: 'nope' }).map, 'm1');
  assert.equal(Z.newGame({ rounds: 99 }).R, 30);
  assert.equal(Z.newGame({ rounds: 12 }).R, 12);
});

// ---------------------------------------------------------------- 규칙 층 단위
test('층 0(규칙 없음): 본거지 자동 증원 +2, 건설·증강 명령은 버려진다', () => {
  const st = mk('m1', 0);
  assert.deepEqual(Z.valid(st, 0, [['b', 3, 'R'], ['a', 0, 2]]), []);
  const nx = Z.resolve(st, [[], []], Z.rng(1));
  assert.equal(nx.N[0].f[0], 6); assert.equal(nx.N[11].f[1], 6); assert.equal(nx.r, 1);
  assert.equal(nx.S[0].p, 0);
});

test('층 0: 큰 쪽이 이기고 진 쪽은 온 곳으로 물러난다(피해 없음), 동점은 지키는 쪽', () => {
  // 5 대 3: 침입자가 이김
  let st = clearAll(mk('m1', 0));
  put(st, 0, 0, { 0: 1 }, 3); put(st, 11, 1, { 1: 1 }, 3);
  put(st, 3, 0, { 0: 5 }); put(st, 5, 1, { 1: 3 }); put(st, 6, 1, {});
  let nx = Z.resolve(st, [[['m', 3, 5, 5]], []], Z.rng(1));
  assert.equal(nx.N[5].o, 0); assert.equal(nx.N[5].f[0], 5);
  assert.equal(nx.N[6].f[1], 3, '진 쪽은 이웃한 내 노드로 3 그대로(피해 없음)');
  // 3 대 5: 침입자가 져서 출발지로
  st = clearAll(mk('m1', 0));
  put(st, 0, 0, { 0: 1 }, 3); put(st, 11, 1, { 1: 1 }, 3);
  put(st, 3, 0, { 0: 3 }); put(st, 5, 1, { 1: 5 });
  nx = Z.resolve(st, [[['m', 3, 5, 3]], []], Z.rng(1));
  assert.equal(nx.N[5].o, 1); assert.equal(nx.N[3].f[0], 3); assert.equal(nx.N[5].f[1], 5);
  // 3 대 3 지키는 쪽 승
  put(st, 5, 1, { 1: 3 });
  nx = Z.resolve(st, [[['m', 3, 5, 3]], []], Z.rng(1));
  assert.equal(nx.N[5].o, 1); assert.equal(nx.N[3].f[0], 3);
  // 중립 동점: 둘 다 물러남
  st = clearAll(mk('m1', 0));
  put(st, 0, 0, { 0: 1 }, 3); put(st, 11, 1, { 1: 1 }, 3);
  put(st, 1, -1, { 0: 2 }); put(st, 2, -1, { 1: 2 }); st.N[1].o = -1; st.N[2].o = -1;
  nx = Z.resolve(st, [[['m', 1, 3, 2]], [['m', 2, 3, 2]]], Z.rng(1));
  assert.equal(nx.N[3].o, -1); assert.equal(nx.N[1].f[0], 2); assert.equal(nx.N[2].f[1], 2);
  assert.ok(nx.L[0][1].some((e) => e[0] === 'x' && e[3] === null), '대치는 승자 null');
});

test('중립 수비대: 같거나 모자라면 튕기고, 넘으면 점령하고 수비대가 사라진다', () => {
  const base = () => { const st = clearAll(mk('m1', 0)); put(st, 0, 0, { 0: 1 }, 3); put(st, 11, 1, { 1: 1 }, 3); put(st, 3, 0, { 0: 9 }); return st; };
  let st = base(); st.N[5].f = {};
  const g = Z.MAPS.m1.nodes[5].guard; assert.ok(g >= 1);
  let nx = Z.resolve(st, [[['m', 3, 5, g]], []], Z.rng(1));
  assert.equal(nx.N[5].o, -1, '같으면 수비대 승');
  nx = Z.resolve(st, [[['m', 3, 5, g + 1]], []], Z.rng(1));
  assert.equal(nx.N[5].o, 0); assert.equal(nx.N[5].gl, 1);
  // 점령 뒤 상대가 같은 수로 오면 이제 지키는 쪽(나)이 이긴다
  const after = nx; put(after, 6, 1, { 1: g + 1 });
  const nx2 = Z.resolve(after, [[], [['m', 6, 5, g + 1]]], Z.rng(1));
  assert.equal(nx2.N[5].o, 0);
});

test('NET: 길목을 빼앗기면 그 너머가 끊긴다, 중계기는 예산을 되살린다', () => {
  const st = clearAll(mk('m1', R.NET));
  put(st, 0, 0, { 0: 2 }, 3); put(st, 11, 1, { 1: 2 }, 3);
  put(st, 3, 0, {}); put(st, 5, 0, {}); put(st, 4, 0, {});
  assert.deepEqual(Z.net(st)[0], [0, 3, 4, 5], '0→3→5→4 가 예산 3');
  const full = clone(st); full.rules = 0;
  assert.deepEqual(Z.net(full)[0], [0, 3, 4, 5], '층 없으면 가진 곳 전부');
  // 길이 2 길: 0→1→4 는 1+2=3 이라 닿고, 거기서 5 로는 4칸째라 끊긴다
  const b = clearAll(clone(st)); put(b, 0, 0, { 0: 2 }, 3); put(b, 11, 1, { 1: 2 }, 3);
  put(b, 1, 0, {}); put(b, 4, 0, {}); put(b, 5, 0, {});
  assert.deepEqual(Z.net(b)[0], [0, 1, 4]);
  put(b, 4, 0, {}, 1);   // 중계기가 있으면 예산 회복
  assert.deepEqual(Z.net(b)[0], [0, 1, 4, 5]);
  assert.equal(Z.score(b)[0].hubs, 2); assert.equal(Z.score(b)[0].nodes, 4);
  // 끊김: 상대가 3 을 점령하면 5·4 가 끊긴다
  put(st, 6, 1, { 1: 3 });
  const s2 = clone(st); s2.N[3].f = {}; put(s2, 3, 0, {}); put(s2, 2, 1, { 1: 3 });
  const nx = Z.resolve(s2, [[], [['m', 2, 3, 3]]], Z.rng(1));
  assert.equal(nx.N[3].o, 1);
  assert.deepEqual(Z.net(nx)[0], [0]);
  assert.ok(nx.L[0][1].some((e) => e[0] === 'c' && e[1] === 0 && e[2].includes(5) && e[2].includes(4)), '끊김 기록');
  assert.equal(Z.score(nx)[0].hubs, 0, '끊긴 허브는 점수에 안 든다');
});

test('BUILD: 비용·한도·불법 사례', () => {
  const st = mk('m1', R.BUILD);
  put(st, 3, 0, {});
  assert.deepEqual(Z.valid(st, 0, [['b', 3, 'R']]), [['b', 3, 'R']]);
  assert.deepEqual(Z.valid(st, 0, [['b', 3, 'Y']]), [], 'Y(8)는 추진제 6 으로 못 산다');
  assert.deepEqual(Z.valid(st, 0, [['b', 5, 'R']]), [], '내 땅이 아님');
  assert.deepEqual(Z.valid(st, 0, [['b', 0, 'R']]), [], '이미 구조물');
  assert.deepEqual(Z.valid(st, 0, [['b', 3, 'R'], ['b', 3, 'R']]), [['b', 3, 'R']], '같은 칸 두 번');
  assert.deepEqual(Z.valid(st, 0, [['b', 3, 'R'], ['a', 0, 1]]), [['b', 3, 'R']], '누적 비용');
  assert.deepEqual(Z.valid(st, 0, [['a', 0, 5]]), [], '증강 5 는 한도 초과');
  assert.deepEqual(Z.valid(st, 0, [['a', 0, 4]]), [['a', 0, 4]]);
  assert.deepEqual(Z.valid(st, 0, [['a', 0, 3], ['a', 0, 2]]), [['a', 0, 3]], '조선소 하나에 4');
  assert.deepEqual(Z.valid(st, 0, [['a', 3, 1]]), [], '조선소 아님');
  const nx = Z.resolve(st, [[['b', 3, 'R'], ['a', 0, 0]], []], Z.rng(1));
  assert.equal(nx.N[3].s, 1);
  assert.equal(nx.S[0].p, 0 + 3 + 2 + 2, '추진제 6-6 + 기본 3 + 산출(본거지 2 + 3번 2)');
  const arm = Z.resolve(st, [[['a', 0, 4]], []], Z.rng(1));
  assert.equal(arm.N[0].f[0], 8); assert.equal(arm.S[0].p, 6 - 4 + 3 + 2 + 2);
  assert.ok(arm.L[0][1].some((e) => e[0] === 'a'));
  // BUILD 가 있으면 자동 증원은 없다
  assert.equal(Z.resolve(st, [[], []], Z.rng(1)).N[0].f[0], 4);
});

test('BUILD+NET: 끊긴 칸에는 짓지도 증강도 못 한다', () => {
  const st = clearAll(mk('m1', R.BUILD | R.NET));
  put(st, 0, 0, { 0: 2 }, 3); put(st, 11, 1, { 1: 2 }, 3); put(st, 6, 0, {}); put(st, 7, 0, {}, 2);
  st.S[0].p = 20;
  assert.deepEqual(Z.valid(st, 0, [['b', 6, 'R']]), [], '6 은 연결 밖');
  assert.deepEqual(Z.valid(st, 0, [['a', 7, 2]]), [], '연결 밖 조선소');
  put(st, 3, 0, {}); put(st, 5, 0, {});
  assert.equal(Z.valid(st, 0, [['b', 5, 'R']]).length, 1);
});

test('KESSLER: 열린 공간은 피해, 궤도·구조물은 밀어내기만, 파편은 2라운드 건설 금지', () => {
  const setup = (rules) => {
    const st = clearAll(mk('m1', rules));
    put(st, 0, 0, { 0: 1 }, 3); put(st, 11, 1, { 1: 1 }, 3);
    put(st, 1, 0, { 0: 4 }); put(st, 2, 1, { 1: 3 });
    return st;
  };
  assert.equal(Z.MAPS.m1.nodes[3].orbit, false); assert.equal(Z.MAPS.m1.nodes[3].guard, 0);
  // 3번 노드(열린 공간)에서 4 대 3
  let nx = Z.resolve(setup(R.KESSLER), [[['m', 1, 3, 4]], [['m', 2, 3, 3]]], noRng());
  const x = nx.L[0][1].find((e) => e[0] === 'x');
  assert.equal(x[4], 'o');
  assert.equal(nx.N[3].f[0], 4 - Math.ceil(0.6 * 3), '승자도 피해');
  assert.equal(nx.N[3].o, 0);
  assert.equal(nx.N[3].f[1], undefined, '진 쪽 3 은 피해 ceil(0.6*4)=3 으로 전멸 — 물러날 병력이 없다');
  assert.equal(nx.N[2].f[1], undefined);
  assert.ok(nx.L[0][1].some((e) => e[0] === 'o' && e[1] === 1), '소실 기록');
  assert.equal(nx.N[3].d, 2); assert.ok(nx.L[0][1].some((e) => e[0] === 'd' && e[1] === 3));
  // 같은 싸움이 KESSLER 없이는 피해 없음
  nx = Z.resolve(setup(0), [[['m', 1, 3, 4]], [['m', 2, 3, 3]]], noRng());
  assert.equal(nx.N[3].f[0], 4); assert.equal(nx.N[2].f[1], 3);
  // 궤도(1번은 orbit)에서는 피해 없이 밀려남
  assert.equal(Z.MAPS.m1.nodes[1].orbit, true);
  let o = setup(R.KESSLER); put(o, 1, 0, { 0: 2 }); put(o, 3, 1, { 1: 4 });
  put(o, 2, 1, {});
  nx = Z.resolve(o, [[], [['m', 3, 1, 4]]], noRng());
  assert.equal(nx.N[1].o, 1); assert.equal(nx.N[1].f[1], 4, '궤도: 승자 피해 없음');
  assert.ok(!nx.L[0][1].some((e) => e[0] === 'd'));
  // 파편: 건설이 2라운드 막힌다
  const deb = Z.resolve(setup(R.KESSLER | R.BUILD), [[['m', 1, 3, 4]], [['m', 2, 3, 3]]], noRng());
  deb.S[0].p = 20; assert.equal(deb.N[3].d, 2);
  assert.deepEqual(Z.valid(deb, 0, [['b', 3, 'R']]), []);
  const d1 = Z.resolve(deb, [[], []], noRng()); assert.equal(d1.N[3].d, 1); d1.S[0].p = 20;
  assert.deepEqual(Z.valid(d1, 0, [['b', 3, 'R']]), []);
  const d2 = Z.resolve(d1, [[], []], noRng()); assert.equal(d2.N[3].d, 0); d2.S[0].p = 20;
  assert.equal(Z.valid(d2, 0, [['b', 3, 'R']]).length, 1);
  // 구조물 노드는 열린 공간이 아니다: 3번에 중계기를 지으면 피해 없음
  o = setup(R.KESSLER); put(o, 3, 0, { 0: 3 }, 1); put(o, 2, 1, { 1: 5 });
  nx = Z.resolve(o, [[], [['m', 2, 3, 5]]], noRng());
  assert.equal(nx.N[3].o, 1); assert.equal(nx.N[3].f[1], 5);
});

test('LAG: 끊긴 노드 명령은 한 라운드 늦고, 끊긴 함대는 25% 손실(strand)', () => {
  const st = clearAll(mk('m1', R.NET | R.LAG));
  put(st, 0, 0, { 0: 2 }, 3); put(st, 11, 1, { 1: 2 }, 3);
  put(st, 5, 0, { 0: 4 });   // 0 에서 이어지지 않음(3 이 비어 있음)
  assert.deepEqual(Z.net(st)[0], [0]);
  const lg = Z.legal(st, 0).move.find((m) => m.from === 5);
  assert.ok(lg.lag && !lg.linked);
  const n1 = Z.resolve(st, [[['m', 5, 6, 4]], []], Z.rng(1));
  assert.equal(n1.q.length, 1); assert.deepEqual(n1.q[0], [1, 0, ['m', 5, 6, 4]]);
  assert.ok(n1.L[0][1].some((e) => e[0] === 'l'));
  assert.equal(n1.N[5].f[0], 3, '4 에서 round(1)=1 손실');
  assert.ok(n1.L[0][1].some((e) => e[0] === 'y' && e[2] === 1));
  const n2 = Z.resolve(n1, [[], []], Z.rng(1));
  assert.equal(n2.q.length, 0); assert.equal(n2.N[6].o, 0, '늦은 명령이 실행되어 6 을 점령');
  assert.equal(n2.N[6].f[0], 2, '3 점령 + 이번 라운드도 끊겨 round(3*0.25)=1 손실');
  // LAG 없이 NET 만이면 즉시
  const free = clone(st); free.rules = R.NET;
  const f1 = Z.resolve(free, [[['m', 5, 6, 4]], []], Z.rng(1));
  assert.equal(f1.N[6].f[0], 4); assert.equal(f1.q.length, 0);
});

test('DICE: 0~2, 끄면 0', () => {
  const seen = new Set();
  for (let i = 0; i < 60; i++) {
    const st = clearAll(mk('m1', R.DICE)); st.seed = i;
    put(st, 0, 0, { 0: 1 }, 3); put(st, 11, 1, { 1: 1 }, 3);
    put(st, 3, 0, { 0: 3 }); put(st, 5, 1, { 1: 3 });
    const nx = Z.resolve(st, [[['m', 3, 5, 3]], []], Z.rng(i));
    const x = nx.L[0][1].find((e) => e[0] === 'x');
    x[2].forEach((p) => { assert.ok(p[2] >= 0 && p[2] <= 2); seen.add(p[2]); });
  }
  assert.deepEqual([...seen].sort(), [0, 1, 2]);
  const st = clearAll(mk('m1', 0));
  put(st, 0, 0, { 0: 1 }, 3); put(st, 11, 1, { 1: 1 }, 3); put(st, 3, 0, { 0: 3 }); put(st, 5, 1, { 1: 3 });
  Z.resolve(st, [[['m', 3, 5, 3]], []], Z.rng(1)).L[0][1].filter((e) => e[0] === 'x').forEach((x) => x[2].forEach((p) => assert.equal(p[2], 0)));
});

test('UPKEEP: 함대 합 6 마다 추진제 1 이 샌다', () => {
  const mkU = (rules) => { const st = clearAll(mk('m1', rules)); put(st, 0, 0, { 0: 13 }, 3); put(st, 11, 1, { 1: 1 }, 3); st.S[0].p = 10; return st; };
  const a = Z.resolve(mkU(R.BUILD), [[], []], Z.rng(1)).S[0].p;
  const b = Z.resolve(mkU(R.BUILD | R.UPKEEP), [[], []], Z.rng(1)).S[0].p;
  assert.equal(a - b, 2, 'floor(13/6)=2');
});

test('탈락: 회수 투하 한 번, 두 번째는 퇴장', () => {
  const st = clearAll(mk('m1', 0));
  put(st, 0, 1, { 1: 3 }, 3); put(st, 11, 1, { 1: 1 }, 3); put(st, 5, 1, {});
  st.S[0].rec = 1;
  // 좌석 0: 땅도 함대도 없음
  const nx = Z.resolve(st, [[], []], Z.rng(1));
  assert.equal(nx.S[0].a, 1); assert.equal(nx.S[0].rec, 0);
  const t = nx.L[0][1].find((e) => e[0] === 't');
  assert.ok(t && t[1] === 0 && t[3] === 3);
  assert.equal(nx.N[t[2]].o, 0); assert.equal(nx.N[t[2]].f[0], 3);
  assert.equal(nx.N[t[2]].s, 0);
  // 가장 먼 빈 노드: 선두(좌석 1)의 땅(0,5,11)에서 가장 먼 곳
  const g = Z.graph('m1'); const dist = (a) => { const d = Array(12).fill(99); d[a] = 0; const q = [a]; for (let h = 0; h < q.length; h++) g.adj[q[h]].forEach(([v]) => { if (d[v] > d[q[h]] + 1) { d[v] = d[q[h]] + 1; q.push(v); } }); return d; };
  const mine = [0, 5, 11].map(dist); const dd = (i) => Math.min(...mine.map((m) => m[i]));
  const free = []; for (let i = 0; i < 12; i++) if (st.N[i].o < 0 && Z.MAPS.m1.nodes[i].guard === 0) free.push(i);
  assert.equal(dd(t[2]), Math.max(...free.map(dd)));
  // 다시 탈락하면 영영 퇴장
  const again = clone(nx); again.N.forEach((n, i) => { if (n.o === 0) { n.o = 1; n.f = {}; } else if (n.f[0]) n.f = {}; });
  const out = Z.resolve(again, [[], []], Z.rng(1));
  assert.equal(out.S[0].a, 0); assert.ok(out.L[out.L.length - 1][1].some((e) => e[0] === 'e' && e[1] === 0));
});

test('승리: 연결 허브 과반 2라운드 연속 = 연결 승리, 끝에는 허브→노드→함대 순', () => {
  const st = clearAll(mk('m1', 0));
  put(st, 0, 0, { 0: 2 }, 3); put(st, 11, 1, { 1: 2 }, 3);
  [4, 5, 6].forEach((i) => put(st, i, 0, {}));
  const a = Z.resolve(st, [[], []], Z.rng(1));
  assert.equal(a.S[0].hs, 1); assert.equal(Z.winner(a), null);
  const b = Z.resolve(a, [[], []], Z.rng(1));
  assert.deepEqual(Z.winner(b), { seat: 0, why: 'link' }); assert.ok(Z.over(b));
  const frozen = Z.resolve(b, [[], []], Z.rng(1));
  assert.equal(J(frozen), J(b), '끝난 판은 그대로');
  assert.deepEqual(Z.valid(b, 0, [['m', 0, 1, 1]]), [], '끝난 판은 명령 없음');
  // 타이브레이크
  const e = clearAll(mk('m1', 0)); e.r = e.R;
  put(e, 0, 0, { 0: 5 }, 3); put(e, 11, 1, { 1: 9 }, 3);
  put(e, 4, 0, {}); put(e, 7, 1, {});            // 허브 1 : 1
  assert.deepEqual(Z.winner(e), { seat: 1, why: 'score' }, '노드 같으면 함대');
  put(e, 1, 0, {});
  assert.deepEqual(Z.winner(e), { seat: 0, why: 'score' }, '노드 많은 쪽');
  put(e, 5, 0, {});
  assert.deepEqual(Z.winner(e), { seat: 0, why: 'score' }, '허브 많은 쪽');
  const t = clearAll(mk('m1', 0)); t.r = t.R; put(t, 0, 0, { 0: 5 }, 3); put(t, 11, 1, { 1: 5 }, 3);
  assert.deepEqual(Z.winner(t).tie, [0, 1]);
});

test('연결 승리는 8라운드 안에 실제로 나온다(봇 시뮬)', () => {
  let link = 0, early = 0;
  for (let i = 0; i < 200; i++) {
    let st = Z.newGame({ map: 'm1', rules: R.NET | R.BUILD, seats: [{}, {}], seed: i, rounds: 8 });
    const rf = Z.rng(i);
    while (!Z.over(st)) st = Z.resolve(st, st.S.map((_, s) => Z.bot(2)(st, s, rf)), rf);
    const w = Z.winner(st); if (w.why === 'link') { link++; if (st.r <= 6) early++; }
    assert.ok(st.r <= 8);
  }
  assert.ok(link >= 20, '연결 승리 ' + link + '/200');
  assert.ok(early >= 1, '6라운드 안에 끝나는 연결 승리도 있어야 한다');
});

// ---------------------------------------------------------------- 미리보기
test('preview: 눈에 보이는 세기로 win/even/lose', () => {
  const st = clearAll(mk('m1', R.BUILD));
  put(st, 0, 0, { 0: 5 }, 3); put(st, 11, 1, { 1: 1 }, 3);
  put(st, 3, 0, { 0: 3 }); put(st, 5, 1, { 1: 3 });
  assert.equal(Z.preview(st, 0, ['m', 3, 5, 4]), 'win');
  assert.equal(Z.preview(st, 0, ['m', 3, 5, 3]), 'even');
  assert.equal(Z.preview(st, 0, ['m', 3, 5, 2]), 'lose');
  assert.equal(Z.preview(st, 0, ['m', 3, 6, 1]), 'even', '수비대 1 인 중립 칸에 1 로는 대치');
  put(st, 6, -1, {}); st.N[6].gl = 1;
  assert.equal(Z.preview(st, 0, ['m', 3, 6, 1]), 'win');
  assert.equal(Z.preview(st, 0, ['m', 3, 0, 1]), null, '내 노드');
  assert.equal(Z.preview(st, 0, ['b', 3, 'R']), null);
  assert.equal(Z.preview(st, 0, ['m', 3, 7, 1]), null, '길 없음');
  assert.equal(Z.preview(st, 0, null), null);
  // 수비대: 구조물 노드의 주인은 함대+수비대
  put(st, 5, 1, { 1: 2 }, 1);
  assert.equal(Z.preview(st, 0, ['m', 3, 5, 3]), 'even');
  assert.equal(Z.preview(st, 0, ['m', 3, 5, 4]), 'win');
  // 수비대 있는 중립 허브
  const g = clearAll(mk('m1', 0)); put(g, 0, 0, { 0: 5 }, 3); put(g, 3, 0, { 0: 5 });
  assert.equal(Z.preview(g, 0, ['m', 3, 5, Z.MAPS.m1.nodes[5].guard]), 'even');
});

// ---------------------------------------------------------------- 봇
function randomLegal(st, seat, rf) {
  const r = rf('rl:' + st.r + ':' + seat), L = Z.legal(st, seat), o = [];
  for (let k = 0; k < 3; k++) {
    const t = r();
    if (t < 0.55 && L.move.length) { const m = L.move[Math.floor(r() * L.move.length)]; o.push(['m', m.from, m.to[Math.floor(r() * m.to.length)], 1 + Math.floor(r() * m.n)]); }
    else if (t < 0.8 && L.arm.length) o.push(['a', L.arm[0].node, 1 + Math.floor(r() * 4)]);
    else if (L.build.length) { const b = L.build[Math.floor(r() * L.build.length)]; o.push(['b', b.node, r() < 0.7 ? 'R' : 'Y']); }
  }
  return o;
}
const GARBAGE = [null, undefined, 0, 1, -1, NaN, Infinity, '', 'm', 'x', {}, [], [[]], [['m']], [['m', 'a', 'b', 'c']], [['m', 0, 1, 1.5]], [['m', 0, 1, -3]], [['m', 99, 1, 1]],
  [['b', 0, 'Z']], [['a', 0, 1e9]], [['m', 0, 1, 1], ['m', 0, 1, 1], ['m', 0, 1, 1], ['m', 0, 1, 1], ['m', 0, 1, 1]], { o: [['m', 0, 3, 1]] }, [['__proto__', 1]], [{ 0: 'm' }], 'abc', [[Symbol.iterator]], [['m', 0, 3, 1e300]]];

test('불변식: 무작위 합법·쓰레기 명령 수천 판 — 던지지 않고, 정수·소유 일관·라운드 상한·승자', () => {
  const configs = [['m0', 0, 2], ['m0', R.NET, 2], ['m1', 0, 2], ['m1', R.NET, 2], ['m1', R.NET | R.BUILD, 2], ['m1', R.ALL, 2], ['m1', R.KESSLER | R.DICE, 2],
    ['m2', R.ALL, 4], ['m2', R.NET | R.BUILD | R.KESSLER | R.DICE, 4], ['m2', R.ALL & ~R.NET, 3], ['m2', R.LAG | R.NET | R.BUILD, 4]];
  let games = 0, steps = 0;
  for (let i = 0; i < 3300; i++) {
    const [map, rules, n] = configs[i % configs.length];
    let st = Z.newGame({ map, rules, seats: Array.from({ length: n }, (_, k) => ({ bot: k % 3 })), seed: i, rounds: [6, 8, 12][i % 3], free: i % 7 === 0 });
    const rf = Z.rng(i * 31 + 7);
    const nn = st.N.length, ns = st.n;
    let guard = 0;
    while (!Z.over(st)) {
      assert.ok(guard++ <= st.R, '라운드 상한 안에 끝나야 한다');
      const orders = st.S.map((S, s) => {
        const mode = (i + s + st.r) % 5;
        if (mode === 0) return GARBAGE[(i * 7 + s * 3 + st.r) % GARBAGE.length];
        if (mode === 1) return Z.bot(1)(st, s, rf);
        if (mode === 2) return Z.bot(2)(st, s, rf);
        if (mode === 3) return randomLegal(st, s, rf).concat(randomLegal(st, s, rf));   // 3개 초과
        return [];
      });
      const before = J(st);
      const nx = Z.resolve(st, orders, rf);
      assert.equal(J(st), before, 'resolve 가 입력을 바꿨다');
      assert.equal(nx.r, st.r + 1);
      // 한 좌석이 받아들여지는 명령은 3개 이하
      st.S.forEach((S, s) => { const raw = orders[s]; assert.ok(Z.valid(st, s, Array.isArray(raw) ? raw : []).length <= 3); });
      for (let k = 0; k < nn; k++) {
        const nd = nx.N[k];
        assert.ok(Number.isInteger(nd.o) && nd.o >= -1 && nd.o < ns, '소유자');
        assert.ok(nd.s >= 0 && nd.s <= 3 && Number.isInteger(nd.s));
        assert.ok(Number.isInteger(nd.d) && nd.d >= 0 && nd.d <= 2);
        if (nd.o < 0) assert.equal(nd.s, 0, '주인 없는 구조물');
        if (nd.s === 3) assert.ok(Z.MAPS[map].homes.includes(k), '본거지만 R+Y');
        for (const key in nd.f) {
          assert.ok(Number.isInteger(nd.f[key]) && nd.f[key] > 0, '함대는 양의 정수만 저장');
          assert.ok(+key >= 0 && +key < ns && nx.S[+key].a === 1, '살아 있는 좌석의 함대');
        }
        if (nd.o >= 0) assert.equal(nx.S[nd.o].a, 1, '퇴장한 좌석이 땅을 가짐');
      }
      nx.S.forEach((S) => { assert.ok(Number.isInteger(S.p) && S.p >= 0); assert.ok(S.hs >= 0 && S.hs <= 2 && (S.a === 0 || S.a === 1)); });
      assert.ok(nx.L.length <= 2);
      steps++; st = nx;
    }
    const w = Z.winner(st);
    assert.ok(w && w.seat >= 0 && w.seat < ns && (w.why === 'link' || w.why === 'score'), '끝나면 승자가 있다');
    games++;
  }
  assert.ok(games >= 3300 && steps > 15000);
});

test('쓰레기 입력은 던지지 않는다 (valid·legal·preview·resolve·bot)', () => {
  const st = mk('m1', R.ALL);
  for (const g of GARBAGE) {
    assert.doesNotThrow(() => Z.valid(st, 0, g));
    assert.ok(Array.isArray(Z.valid(st, 0, g)));
    assert.doesNotThrow(() => Z.preview(st, 0, g));
    assert.doesNotThrow(() => Z.resolve(st, [g, g], Z.rng(1)));
    assert.doesNotThrow(() => Z.resolve(st, g, Z.rng(1)));
  }
  [[-1], [99], [NaN], [null]].forEach(([s]) => { assert.deepEqual(Z.valid(st, s, [['m', 0, 3, 1]]), []); });
  assert.doesNotThrow(() => Z.legal(st, 1));
  assert.doesNotThrow(() => Z.resolve(st, undefined));
});

test('순수성: 얼린 상태로 모든 함수를 돌려도 안 바뀌고 안 던진다', () => {
  let st = mk('m2', R.ALL, 4);
  const rf = Z.rng(3);
  for (let r = 0; r < 4; r++) {
    deepFreeze(st);
    const o = st.S.map((_, s) => Z.bot(2)(st, s, rf));
    deepFreeze(o);
    Z.legal(st, 0); Z.net(st); Z.score(st); Z.winner(st); Z.over(st); Z.netInfo(st);
    Z.preview(st, 0, ['m', 0, 4, 1]);
    st = Z.resolve(st, o, rf);
  }
});

test('결정성: 같은 입력이면 JSON 이 같다', () => {
  const run = () => {
    let st = Z.newGame({ map: 'm2', rules: R.ALL, seats: [{ bot: 2 }, { bot: 2 }, { bot: 1 }, { bot: 2 }], seed: 77 });
    const rf = Z.rng(77), logs = [];
    while (!Z.over(st)) { st = Z.resolve(st, st.S.map((_, s) => Z.bot(st.S[s].bot)(st, s, rf)), rf); logs.push(J(st)); }
    return logs.join('|');
  };
  assert.equal(run(), run());
});

test('legal 이 말하는 것은 valid 가 받아준다', () => {
  for (let i = 0; i < 300; i++) {
    let st = Z.newGame({ map: ['m1', 'm2'][i % 2], rules: [R.ALL, R.NET | R.BUILD, R.BUILD, R.ALL & ~R.NET][i % 4], seats: [{}, {}, {}, {}].slice(0, i % 2 ? 4 : 2), seed: i });
    const rf = Z.rng(i);
    for (let r = 0; r < 4 && !Z.over(st); r++) {
      for (let s = 0; s < st.n; s++) {
        const L = Z.legal(st, s);
        assert.equal(L.budget, 3);
        L.move.forEach((m) => m.to.forEach((to) => assert.deepEqual(Z.valid(st, s, [['m', m.from, to, m.n]]), [['m', m.from, to, m.n]])));
        L.build.forEach((b) => b.kinds.forEach((k) => assert.deepEqual(Z.valid(st, s, [['b', b.node, k]]), [['b', b.node, k]])));
        L.arm.forEach((a) => { if (a.max >= 1) assert.deepEqual(Z.valid(st, s, [['a', a.node, a.max]]), [['a', a.node, a.max]]); });
      }
      st = Z.resolve(st, st.S.map((_, s) => randomLegal(st, s, rf)), rf);
    }
  }
});

test('봇: 합법(valid 가 그대로 둠)·결정적·진짜 전투 라벨을 건드리지 않음·20ms 미만', () => {
  const labels = new Set();
  const spy = (rf) => (label) => { labels.add(label); return rf(label); };
  const times = [];
  for (let i = -10; i < 200; i++) {   // 음수 판은 JIT 워밍업(측정 제외)
    const k = i + 10, map = ['m0', 'm1', 'm2'][k % 3], rules = [R.ALL, 0, R.NET | R.BUILD, R.ALL & ~R.DICE][k % 4];
    let st = Z.newGame({ map, rules, seats: Array.from({ length: map === 'm2' ? 4 : 2 }, () => ({})), seed: k });
    const base = Z.rng(k);
    while (!Z.over(st)) {
      const orders = st.S.map((S, s) => {
        for (const lv of [1, 2]) {
          const t0 = process.hrtime.bigint();
          const o = Z.bot(lv)(st, s, spy(base));
          if (i >= 0) times.push(Number(process.hrtime.bigint() - t0) / 1e6);
          assert.deepEqual(Z.valid(st, s, o), o, '봇 명령이 불법/비정규');
          assert.ok(o.length <= 3);
          assert.equal(J(o), J(Z.bot(lv)(st, s, base)), '봇은 같은 입력에 같은 답');
          if (lv === 2) return o;
        }
      });
      st = Z.resolve(st, orders, base);
    }
  }
  assert.ok(labels.size > 0);
  for (const l of labels) assert.match(l, /^(bot|look):/, '봇이 쓴 난수 라벨 ' + l + ' (전투 라벨 b<라운드>:... 금지)');
  // 최댓값은 GC·다른 프로세스 때문에 튄다 → 99.5 백분위로 판정(실측 보고는 war-sim 이 한다)
  times.sort((a, b) => a - b);
  const p995 = times[Math.floor(times.length * 0.995)];
  assert.ok(p995 < 20, '봇 한 턴 p99.5 ' + p995.toFixed(2) + 'ms (최대 ' + times[times.length - 1].toFixed(1) + ')');
});

test('개척자(L2)는 표류자(L1)를 이긴다(m1, 점수·연결승 합산 ≥ 75%)', () => {
  let w = 0, n = 0;
  for (const [a, b] of [[2, 1], [1, 2]]) {
    for (let i = 0; i < 100; i++) {
      let st = Z.newGame({ map: 'm1', rules: R.NET | R.BUILD, seats: [{}, {}], seed: i * 13 + a, rounds: 8 });
      const rf = Z.rng(i * 13 + a), lv = [a, b];
      while (!Z.over(st)) st = Z.resolve(st, st.S.map((_, s) => Z.bot(lv[s])(st, s, rf)), rf);
      const win = Z.winner(st), t = win.tie || [win.seat], me = lv.indexOf(2);
      if (t.includes(me)) w += 1 / t.length; n++;
    }
  }
  assert.ok(w / n >= 0.75, 'L2 승률 ' + (w / n).toFixed(2));
});

test('거울 불변: 같은 규칙·거울 정책이면 m0·m1 에서 매 라운드 대칭이 유지된다', () => {
  for (const map of ['m0', 'm1']) for (const rules of [0, R.NET, R.NET | R.BUILD, R.ALL & ~R.DICE]) {
    const g = Z.graph(map), nn = g.n, sg = (i) => nn - 1 - i;
    const bfs = (src) => { const d = Array(nn).fill(99); d[src] = 0; const q = [src]; for (let h = 0; h < q.length; h++) g.adj[q[h]].forEach(([v]) => { if (d[v] > d[q[h]] + 1) { d[v] = d[q[h]] + 1; q.push(v); } }); return d; };
    const pol = (st, seat) => {
      const home = st.S[seat].h, d = bfs(st.S[1 - seat].h), o = [];
      const key = (i) => { const m = g.m.nodes[i]; return seat === 0 ? m.y * 1000 + m.x : (100 - m.y) * 1000 + (100 - m.x); };
      const nodes = []; for (let i = 0; i < nn; i++) if (st.N[i].f[seat] > 0) nodes.push(i);
      nodes.sort((a, b) => key(a) - key(b));
      if ((rules & R.BUILD) && st.S[seat].p >= 4 && (st.N[home].o === seat)) o.push(['a', home, 4]);
      for (const i of nodes) {
        if (o.length >= 3) break;
        const f = st.N[i].f[seat], keep = i === home ? 1 : 0; if (f - keep < 1) continue;
        const nb = g.adj[i].map((a) => a[0]).filter((v) => d[v] < d[i]).sort((a, b) => d[a] - d[b] || key(a) - key(b));
        if (nb.length) o.push(['m', i, nb[0], f - keep]);
      }
      return Z.valid(st, seat, o);
    };
    let st = Z.newGame({ map, rules, seats: [{}, {}], seed: 4, rounds: 8 }); const rf = Z.rng(4);
    while (!Z.over(st)) {
      st = Z.resolve(st, [pol(st, 0), pol(st, 1)], rf);
      const A = st.N.map((x) => [x.o, x.s, x.d, x.gl, x.f]);
      const B = st.N.map((_, i) => { const x = st.N[sg(i)], f = {}; for (const k in x.f) f[1 - k] = x.f[k]; return [x.o >= 0 ? 1 - x.o : -1, x.s, x.d, x.gl, f]; });
      assert.equal(J(A), J(B), `${map} rules ${rules} 라운드 ${st.r} 에서 대칭이 깨짐(번호 순서에 기댄 처리가 있다)`);
      assert.equal(st.S[0].p, st.S[1].p);
    }
  }
});

test('크기: m2 4인 8라운드 내내 JSON < 6KB (로그 2라운드 포함)', () => {
  let worst = 0;
  for (let i = 0; i < 40; i++) {
    let st = Z.newGame({ map: 'm2', rules: R.ALL, seats: [{ name: '플레이어1' }, { name: '개척자' }, { name: '표류자' }, { name: '넷째' }], seed: i });
    const rf = Z.rng(i);
    while (!Z.over(st)) { st = Z.resolve(st, st.S.map((_, s) => Z.bot(2)(st, s, rf)), rf); worst = Math.max(worst, J(st).length); }
  }
  assert.ok(worst < 6144, 'JSON 최대 ' + worst);
});

test('netInfo: 연결선·중계기 목록', () => {
  const st = mk('m1', R.NET | R.BUILD);
  const info = Z.netInfo(st);
  assert.deepEqual(info[0].linked, [0]); assert.deepEqual(info[0].relays, [0]); assert.deepEqual(info[0].edges, []);
});

// ================================================================ 성채 시나리오 (지도 ms, SIEGE.md 3.2)
const KEEP = 5;
function mkS(att = 0, extra = {}) { return Z.newGame({ map: 'ms', seats: [{}, {}], seed: 1, rounds: 8, att, ...extra }); }
const RMS = (s) => Z.rng(s);

test('ms 지도: 11노드·19길·연결·허브는 성채 하나·setup 이 지도와 맞는다', () => {
  const m = Z.MAPS.ms, n = m.nodes.length;
  assert.equal(n, 11); assert.equal(m.lanes.length, 19); assert.deepEqual(m.seats, [2, 2]); assert.deepEqual(m.homes, [0, 10]);
  const bible = path.join(here, '..', 'stagebg', 'bible.json');
  const ids = existsSync(bible) ? new Set(JSON.parse(readFileSync(bible, 'utf8')).stages.map((s) => s.id)) : null;
  const seen = new Set();
  m.lanes.forEach(([a, b, l]) => { assert.ok(a !== b && l === 1); const k = Math.min(a, b) + ',' + Math.max(a, b); assert.ok(!seen.has(k)); seen.add(k); });
  m.nodes.forEach((x, i) => { assert.equal(x.id, i); assert.ok(x.name.ko && x.name.en); assert.match(x.vista, /^s\d{3}$/); if (ids) assert.ok(ids.has(x.vista)); });
  const g = Z.graph('ms'), q = [0], vis = new Set([0]);
  while (q.length) { const u = q.pop(); g.adj[u].forEach(([v]) => { if (!vis.has(v)) { vis.add(v); q.push(v); } }); }
  assert.equal(vis.size, n);
  assert.deepEqual(g.hubs, [KEEP], '다툼은 성채 하나');
  assert.equal(m.nodes[KEEP].yield, 3); assert.equal(m.nodes[KEEP].guard, 0, '성채 노드는 수비 0(주인이 정해져 시작한다)');
  const su = m.setup; assert.equal(su.c, KEEP); assert.equal(su.slot.length, 2);
  const owned = new Set();
  su.slot.forEach((sl) => {
    assert.ok(Number.isInteger(sl.p) && sl.p >= 0 && Number.isInteger(sl.inc) && sl.inc >= 0);
    sl.own.forEach(([node, s, f]) => { assert.ok(node >= 0 && node < n && !owned.has(node), '중복 소유 ' + node); owned.add(node); assert.ok(s >= 0 && s <= 3 && Number.isInteger(f) && f >= 0); });
  });
  assert.ok(su.slot[1].own.some((x) => x[0] === KEEP) && !su.slot[0].own.some((x) => x[0] === KEEP), '성채는 수비 것으로 시작');
  assert.ok(su.slot[1].own.find((x) => x[0] === KEEP)[1] === 1, '성채에는 조선소가 없다(중계만) — 조선소를 두면 수비가 무적');
  assert.equal(su.slot[0].own.find((x) => x[0] === 0)[1], 3); assert.equal(su.slot[1].own.find((x) => x[0] === 10)[1], 3);
  assert.ok(su.slot[0].p > su.slot[1].p && su.slot[0].inc > su.slot[1].inc, '비대칭: 공격이 더 많이 들고 시작한다');
});

test('ms newGame: 공격 좌석 옵션 att — 어느 좌석이든 앉고, 상태는 좌석만 바뀐 거울이다', () => {
  const a = mkS(0), b = mkS(1);
  assert.deepEqual(a.sc, { t: 'siege', c: KEEP, att: 0, inc: [5, 3], hold: 1, k: 0 });
  assert.deepEqual(b.sc, { t: 'siege', c: KEEP, att: 1, inc: [3, 5], hold: 1, k: 0 });
  assert.equal(a.S[0].h, 0); assert.equal(a.S[1].h, 10); assert.equal(b.S[1].h, 0); assert.equal(b.S[0].h, 10);
  assert.equal(a.S[0].p, 10); assert.equal(a.S[1].p, 6); assert.equal(b.S[1].p, 10);
  assert.equal(a.S[0].rec, 0, '재건 없음');
  assert.equal(a.N[KEEP].o, 1); assert.equal(b.N[KEEP].o, 0);
  const swap = (st) => ({ ...st, S: [st.S[1], st.S[0]], N: st.N.map((x) => { const f = {}; for (const k in x.f) f[1 - k] = x.f[k]; return { ...x, o: x.o >= 0 ? 1 - x.o : -1, f }; }), sc: { ...st.sc, att: 1 - st.sc.att, inc: [st.sc.inc[1], st.sc.inc[0]] } });
  assert.equal(J(swap(a).N), J(b.N)); assert.equal(J(swap(a).sc), J(b.sc));
  assert.equal(mkS(7).sc.att, 0, '0/1 이 아닌 값은 0'); assert.equal(Z.newGame({ map: 'ms' }).sc.att, 0);
  assert.equal(mkS(0, { hold: 2 }).sc.hold, 2); assert.equal(mkS(0, { hold: 99 }).sc.hold, 8, 'hold 는 라운드 수 이하');
  assert.equal(Z.newGame({ map: 'ms', rules: 0 }).S[0].p, 0, 'BUILD 없으면 추진제 없음');
  assert.equal(Z.newGame({ map: 'ms', seats: [{}, {}, {}, {}] }).n, 2);
  // 다른 지도에는 시나리오 상태가 없다
  for (const id of ['m0', 'm1', 'm2']) assert.equal('sc' in Z.newGame({ map: id, att: 1, hold: 3 }), false, id);
});

test('ms 승패: 마지막 라운드 뒤 성채를 쥐면 공격 승(taken), 못 쥐면 수비 승(held) — 주인 없음도 held', () => {
  for (const att of [0, 1]) {
    const d = 1 - att, st = mkS(att);
    assert.equal(Z.winner(st), null); assert.ok(!Z.over(st));
    const end = clone(st); end.r = end.R;
    end.N[KEEP].o = att; assert.deepEqual(Z.winner(end), { seat: att, why: 'taken' });
    end.N[KEEP].o = d; assert.deepEqual(Z.winner(end), { seat: d, why: 'held' });
    end.N[KEEP].o = -1; assert.deepEqual(Z.winner(end), { seat: d, why: 'held' });
    const mid = clone(st); mid.r = mid.R - 1; mid.N[KEEP].o = att; assert.equal(Z.winner(mid), null, '마지막 전에 쥐고 있어도 끝나지 않는다');
    assert.ok(Z.over(end));
  }
});

test('ms 조기 종료: 공격 전멸 = repelled(수비 승), 수비 전멸 = taken(공격 승), 동시 전멸은 수비 승', () => {
  for (const att of [0, 1]) {
    const d = 1 - att;
    // 공격이 땅도 함대도 없다 -> 한 라운드 뒤 탈락(재건 없음)
    const a = clearAll(mkS(att)); put(a, 10, d, { [d]: 3 }, 3); put(a, KEEP, d, { [d]: 2 }, 1);
    const a1 = Z.resolve(a, [[], []], RMS(1));
    assert.equal(a1.S[att].a, 0); assert.deepEqual(Z.winner(a1), { seat: d, why: 'repelled' }); assert.ok(Z.over(a1)); assert.equal(a1.r, 1);
    assert.deepEqual(Z.valid(a1, d, [['m', 10, 6, 1]]), [], '끝난 판은 명령 없음');
    assert.equal(J(Z.resolve(a1, [[], []], RMS(1))), J(a1));
    // 수비가 전멸하면 성채를 못 쥐었어도 공격 승
    const b = clearAll(mkS(att)); put(b, 0, att, { [att]: 5 }, 3);
    const b1 = Z.resolve(b, [[], []], RMS(1));
    assert.equal(b1.S[d].a, 0); assert.deepEqual(Z.winner(b1), { seat: att, why: 'taken' }); assert.notEqual(b1.N[KEEP].o, att);
    // 둘 다 비면: 공격 전멸이 먼저
    const c1 = Z.resolve(clearAll(mkS(att)), [[], []], RMS(1));
    assert.deepEqual(Z.winner(c1), { seat: d, why: 'repelled' });
  }
});

test('ms: 연결 허브 과반 2라운드(link)와 점수 판정(score)은 평가하지 않는다', () => {
  for (const att of [0, 1]) {
    // 공격이 성채(유일한 허브)를 쥐고 중계망으로 이어져 있다 — m1 이라면 2라운드 만에 link 승
    let st = clearAll(mkS(att)); put(st, 0, att, { [att]: 6 }, 3); put(st, 10, 1 - att, { [1 - att]: 3 }, 3);
    put(st, 2, att, {}, 0); put(st, KEEP, att, { [att]: 4 }, 1);
    for (let i = 0; i < 4; i++) {
      st = Z.resolve(st, [[], []], RMS(1));
      assert.equal(st.S[0].hs, 0); assert.equal(st.S[1].hs, 0); assert.equal(Z.winner(st), null, '라운드 ' + st.r);
    }
    assert.equal(st.sc.k, 4, '성채를 연속으로 쥔 라운드 수');
    while (!Z.over(st)) st = Z.resolve(st, [[], []], RMS(1));
    assert.equal(st.r, 8); assert.deepEqual(Z.winner(st), { seat: att, why: 'taken' });
    // 점수로는 앞서도(허브 1 대 0, 노드·함대 우위) 성채를 못 쥐면 수비 승
    let t = clearAll(mkS(att)); put(t, 0, att, { [att]: 9 }, 3); put(t, 1, att, { [att]: 9 }); put(t, 2, att, {}); put(t, 10, 1 - att, { [1 - att]: 2 }, 3); put(t, KEEP, 1 - att, { [1 - att]: 1 }, 1);
    t.r = 7; t = Z.resolve(t, [[], []], RMS(1));
    assert.deepEqual(Z.winner(t), { seat: 1 - att, why: 'held' });
    assert.ok(Z.score(t)[att].nodes > Z.score(t)[1 - att].nodes);
  }
});

test('ms hold=2: 성채를 마지막 두 라운드 연속 쥐어야 공격 승(측정용 변형, 기본은 1)', () => {
  const base = (hold) => { const st = clearAll(mkS(0, { hold })); put(st, 0, 0, { 0: 6 }, 3); put(st, 10, 1, { 1: 3 }, 3); put(st, KEEP, 0, { 0: 4 }, 1); return st; };
  // 마지막 라운드에야 쥔 경우(k=1): hold 1 이면 승, hold 2 이면 수비 승
  const late = (hold) => { const st = base(hold); st.N[KEEP].o = 1; st.N[KEEP].f = { 1: 1 }; st.r = 7; const nx = clone(st); nx.N[KEEP].o = 0; nx.N[KEEP].f = { 0: 4 }; nx.r = 8; nx.sc.k = 1; return nx; };
  assert.deepEqual(Z.winner(late(1)), { seat: 0, why: 'taken' }); assert.deepEqual(Z.winner(late(2)), { seat: 1, why: 'held' });
  // resolve 가 k 를 센다: R-2 부터 쥐고 있으면 hold 2 도 공격 승
  let st = base(2); st.r = 6;
  st = Z.resolve(st, [[], []], RMS(1)); assert.equal(st.sc.k, 1); assert.equal(Z.winner(st), null);
  st = Z.resolve(st, [[], []], RMS(1)); assert.equal(st.sc.k, 2); assert.deepEqual(Z.winner(st), { seat: 0, why: 'taken' });
  // 중간에 잃었다 되찾으면 센 값이 0 부터
  let u = base(2); u.r = 5; u = Z.resolve(u, [[], []], RMS(1)); assert.equal(u.sc.k, 1);
  u.N[KEEP].o = 1; u.N[KEEP].f = { 1: 2 }; u.N[KEEP].f[0] = undefined; delete u.N[KEEP].f[0];
  u = Z.resolve(u, [[], []], RMS(1)); assert.equal(u.sc.k, 0);
});

test('ms 전투·소득: 성채 노드는 한 번에 뺏고 뺏기며, 소득은 좌석별 setup 값을 쓴다', () => {
  const st = clearAll(mkS(0)); put(st, 0, 0, { 0: 2 }, 3); put(st, 10, 1, { 1: 2 }, 3); st.S[0].p = 0; st.S[1].p = 0;
  const n1 = Z.resolve(st, [[], []], RMS(1));
  assert.equal(n1.S[0].p, 5 + 2, '공격 소득 5 + A1 산출 2'); assert.equal(n1.S[1].p, 3 + 2, '수비 소득 3 + D 산출 2');
  const a = mkS(0), b = mkS(1);
  const ra = Z.resolve(a, [[], []], RMS(1)), rb = Z.resolve(b, [[], []], RMS(1));
  assert.equal(ra.S[0].p, rb.S[1].p, '공격의 추진제는 앉은 좌석과 무관'); assert.equal(ra.S[1].p, rb.S[0].p);
  // 성채를 한 방에 치워 점령
  const c = clearAll(mkS(0)); put(c, 0, 0, { 0: 2 }, 3); put(c, 10, 1, { 1: 2 }, 3); put(c, KEEP, 1, { 1: 1 }, 1); put(c, 2, 0, { 0: 6 });
  const cn = Z.resolve(c, [[['m', 2, KEEP, 6]], []], RMS(1));
  assert.equal(cn.N[KEEP].o, 0); assert.equal(cn.sc.k, 1);
});

test('ms 불변식: 합법·쓰레기 명령 천여 판 — 던지지 않고, 소유 일관, why 는 taken/held/repelled 만', () => {
  const rulesets = [R.ALL, R.ALL & ~R.NET, R.NET | R.BUILD, R.KESSLER | R.DICE, 0, R.ALL & ~R.DICE];
  const whys = { taken: 0, held: 0, repelled: 0 }; let steps = 0;
  for (let i = 0; i < 1200; i++) {
    const att = i % 2, rules = rulesets[i % rulesets.length];
    let st = Z.newGame({ map: 'ms', rules, seats: [{ bot: i % 3 }, { bot: (i + 1) % 3 }], seed: i, rounds: [6, 8, 10][i % 3], att, hold: i % 5 === 0 ? 2 : undefined });
    const rf = Z.rng(i * 17 + 3);
    let guard = 0;
    while (!Z.over(st)) {
      assert.ok(guard++ <= st.R);
      const orders = st.S.map((S, s) => {
        const mode = (i + s + st.r) % 5;
        if (mode === 0) return GARBAGE[(i * 5 + s * 3 + st.r) % GARBAGE.length];
        if (mode === 1) return Z.bot(1)(st, s, rf);
        if (mode === 2) return Z.bot(2)(st, s, rf);
        if (mode === 3) return randomLegal(st, s, rf);
        return [];
      });
      const before = J(st), nx = Z.resolve(st, orders, rf);
      assert.equal(J(st), before);
      assert.equal(nx.r, st.r + 1); assert.equal(nx.sc.att, att); assert.equal(nx.sc.c, KEEP);
      assert.ok(nx.sc.k >= 0 && nx.sc.k <= nx.r && Number.isInteger(nx.sc.k));
      assert.equal(nx.sc.k === 0, nx.N[KEEP].o !== att);
      nx.N.forEach((nd, k) => {
        assert.ok(Number.isInteger(nd.o) && nd.o >= -1 && nd.o <= 1);
        if (nd.o < 0) assert.equal(nd.s, 0); if (nd.s === 3) assert.ok(k === 0 || k === 10);
        for (const key in nd.f) assert.ok(Number.isInteger(nd.f[key]) && nd.f[key] > 0 && nx.S[+key].a === 1);
        if (nd.o >= 0) assert.equal(nx.S[nd.o].a, 1);
      });
      nx.S.forEach((S) => { assert.ok(Number.isInteger(S.p) && S.p >= 0); assert.equal(S.hs, 0, '이 시나리오는 연결 허브 카운트를 쓰지 않는다'); });
      steps++; st = nx;
    }
    const w = Z.winner(st);
    assert.ok(w && (w.seat === 0 || w.seat === 1) && w.tie === undefined && Object.prototype.hasOwnProperty.call(whys, w.why), '끝나면 승자와 why: ' + J(w));
    assert.equal(w.seat === att, w.why === 'taken', 'taken 이면 공격 승, 아니면 수비 승');
    if (w.why === 'repelled') assert.equal(st.S[att].a, 0);
    if (w.why === 'taken' && st.S[1 - att].a === 1) assert.equal(st.N[KEEP].o, att);
    if (w.why === 'held') assert.equal(st.r, st.R);
    whys[w.why]++;
  }
  assert.ok(whys.taken > 100 && whys.held > 100, J(whys));
});

test('ms 쓰레기·순수성·결정성: 얼린 상태에서도 모든 공개 함수가 안 바뀌고 안 던진다', () => {
  let st = mkS(1);
  for (const g of GARBAGE) {
    assert.doesNotThrow(() => Z.valid(st, 0, g)); assert.doesNotThrow(() => Z.preview(st, 1, g));
    assert.doesNotThrow(() => Z.resolve(st, [g, g], Z.rng(1))); assert.doesNotThrow(() => Z.legal(st, 1));
  }
  const rf = Z.rng(5);
  for (let r = 0; r < 4; r++) {
    deepFreeze(st);
    const o = st.S.map((_, s) => Z.bot(2)(st, s, rf)); deepFreeze(o);
    Z.legal(st, 0); Z.legal(st, 1); Z.net(st); Z.score(st); Z.winner(st); Z.over(st); Z.netInfo(st); Z.preview(st, 0, ['m', 0, 4, 1]);
    st = Z.resolve(st, o, rf);
  }
  const run = (att) => { let s = Z.newGame({ map: 'ms', seats: [{ bot: 2 }, { bot: 1 }], seed: 91, att }); const f = Z.rng(91), logs = []; while (!Z.over(s)) { s = Z.resolve(s, s.S.map((_, i) => Z.bot(s.S[i].bot)(s, i, f)), f); logs.push(J(s)); } return logs.join('|'); };
  assert.equal(run(0), run(0)); assert.equal(run(1), run(1)); assert.notEqual(run(0), run(1));
});

test('ms 봇: 양쪽 역할·두 급 모두 합법·결정적·20ms 미만, legal 이 말한 건 valid 가 받아준다', () => {
  const times = [], labels = new Set();
  const spy = (rf) => (label) => { labels.add(label); return rf(label); };
  for (let i = -10; i < 120; i++) {
    const k = i + 10, att = k % 2, lv = [[1, 1], [2, 2], [2, 1], [1, 2]][k % 4];
    let st = Z.newGame({ map: 'ms', seats: [{}, {}], seed: k, att, rounds: 8 });
    const base = Z.rng(k);
    while (!Z.over(st)) {
      const orders = st.S.map((S, s) => {
        const t0 = process.hrtime.bigint(), o = Z.bot(lv[s])(st, s, spy(base));
        if (i >= 0) times.push(Number(process.hrtime.bigint() - t0) / 1e6);
        assert.deepEqual(Z.valid(st, s, o), o); assert.ok(o.length <= 3);
        assert.equal(J(o), J(Z.bot(lv[s])(st, s, base)));
        const L = Z.legal(st, s);
        L.move.forEach((m) => m.to.forEach((to) => assert.deepEqual(Z.valid(st, s, [['m', m.from, to, m.n]]), [['m', m.from, to, m.n]])));
        return o;
      });
      st = Z.resolve(st, orders, base);
    }
  }
  for (const l of labels) assert.match(l, /^(bot|look):/);
  times.sort((a, b) => a - b);
  assert.ok(times[Math.floor(times.length * 0.995)] < 20, 'ms 봇 p99.5 ' + times[Math.floor(times.length * 0.995)].toFixed(2) + 'ms');
});

test('ms 균형(속기): 같은 급 봇끼리 공격 승률 35~65%(시험 판수가 작아 넓은 띠, 정밀 띠는 war-sim --map ms), 공격이 수비를 이기는 길도 막힌 길도 아니다', () => {
  for (const lv of [1, 2]) {
    let w = 0; const N = 200;
    for (let i = 0; i < N; i++) {
      const att = i % 2; let st = Z.newGame({ map: 'ms', seats: [{ bot: lv }, { bot: lv }], seed: 4000 + i * 31, att });
      const rf = Z.rng(4000 + i * 31);
      while (!Z.over(st)) st = Z.resolve(st, st.S.map((_, s) => Z.bot(lv)(st, s, rf)), rf);
      if (Z.winner(st).seat === att) w++;
    }
    assert.ok(w / N > 0.35 && w / N < 0.65, `L${lv} 공격 승률 ${(w / N).toFixed(2)}`);
  }
  // 급이 다르면 실력이 전부다 (설계서 3.2)
  for (const att of [0, 1]) {
    let w = 0; const N = 40;
    for (let i = 0; i < N; i++) {
      const lv = att ? [1, 2] : [2, 1]; let st = Z.newGame({ map: 'ms', seats: [{}, {}], seed: 7000 + i, att });
      const rf = Z.rng(7000 + i);
      while (!Z.over(st)) st = Z.resolve(st, st.S.map((_, s) => Z.bot(lv[s])(st, s, rf)), rf);
      if (Z.winner(st).seat === att) w++;
    }
    assert.ok(w / N > 0.9, 'L2 공격 대 L1 수비 ' + w / N);
  }
});

// 단순한 사람(리뷰 linkwar-1·2): 한 줄짜리 정책 — 조선소에 증강을 채우고, 가진 병력을 매 라운드 성채 쪽으로 한 칸씩 민다.
// 공격이 쓰면 RUSH, 수비가 쓰면 TURT. 예전 시작 배치에서는 RUSH 가 어떤 수비든 91~100% 이겼다(지배 전략).
function naivePolicy(st, seat) {
  const g = Z.graph(st.map), C = st.sc.c, L = Z.legal(st, seat), orders = [];
  let P = st.S[seat].p;
  for (const a of L.arm) { if (orders.length >= 3 || P < 1) break; const n = Math.min(4, P); orders.push(['a', a.node, n]); P -= n; }
  const d = new Array(g.n).fill(99), q = [C]; d[C] = 0;
  for (let h = 0; h < q.length; h++) g.adj[q[h]].forEach(([v]) => { if (d[v] > d[q[h]] + 1) { d[v] = d[q[h]] + 1; q.push(v); } });
  const nodes = []; for (let i = 0; i < g.n; i++) if ((st.N[i].f[seat] | 0) > 0 && i !== C) nodes.push(i);
  nodes.sort((a, b) => d[a] - d[b]);
  for (const i of nodes) {
    if (orders.length >= 3) break;
    const nxt = g.adj[i].map((a) => a[0]).filter((v) => d[v] < d[i]).sort((a, b) => a - b)[0];
    if (nxt !== undefined) orders.push(['m', i, nxt, st.N[i].f[seat] | 0]);
  }
  return Z.valid(st, seat, orders);
}
function attWinRate(pa, pd, N, base) {
  let w = 0;
  for (let i = 0; i < N; i++) {
    const att = i % 2, seed = base + i * 7919, pols = [null, null]; pols[att] = pa; pols[1 - att] = pd;
    let st = Z.newGame({ map: 'ms', seed, att, seats: [{}, {}] }); const rf = Z.rng(seed);
    while (!Z.over(st)) st = Z.resolve(st, [0, 1].map((s) => (st.S[s].a ? pols[s](st, s, rf) : [])), rf);
    if (Z.winner(st).seat === att) w++;
  }
  return w / N;
}
test('ms 지배 전략 없음: 한 줄짜리 단순 공격(RUSH)이 모든 수비를 90% 넘게 이기지 못하고, 단순 수비(TURT)도 공격을 일방적으로 막지 못한다', () => {
  const L2 = (st, s, rf) => Z.bot(2)(st, s, rf);
  const rushTurt = attWinRate(naivePolicy, naivePolicy, 150, 20000);
  const rushL2 = attWinRate(naivePolicy, L2, 150, 21000);
  assert.ok(rushTurt > 0.25 && rushTurt < 0.85, 'RUSH 대 TURT ' + rushTurt.toFixed(2) + ' (정밀 표는 war-sim --map ms --matrix)');
  assert.ok(rushL2 < 0.9, 'RUSH 대 L2 ' + rushL2.toFixed(2));
});

test('크기: ms 8라운드 내내 JSON < 6KB (로그 2라운드 포함)', () => {
  let worst = 0;
  for (let i = 0; i < 40; i++) {
    let st = Z.newGame({ map: 'ms', seats: [{ name: '플레이어1' }, { name: '개척자' }], seed: i, att: i % 2 });
    const rf = Z.rng(i);
    while (!Z.over(st)) { st = Z.resolve(st, st.S.map((_, s) => Z.bot(2)(st, s, rf)), rf); worst = Math.max(worst, J(st).length); }
  }
  assert.ok(worst < 6144, 'JSON 최대 ' + worst);
});

// golden:start
// 회귀 지문: 기존 지도(m0·m1·m2)의 봇 대국을 라운드마다 해시한다. 성채 시나리오를 더하기 전의 엔진(rules_before)에서 뽑은 값과 같아야 한다.
// 규칙을 의도적으로 바꿨다면 GOLDEN 을 새 값으로 갱신한다(위 시나리오 시험과 별개로 '기존 지도는 한 글자도 안 바뀐다'를 지키는 장치).
function goldenDigest(Zx, n) {
  const h32 = (s) => { let h = 2166136261 >>> 0; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
  const MAPS = [['m0', 2, 6], ['m1', 2, 8], ['m2', 4, 8], ['m2', 3, 8]], RULESETS = [0, 1, 3, 63, 23], POLS = [[1, 1], [2, 2], [2, 1], [1, 2]];
  const out = []; let rounds = 0;
  for (const [map, seats, RR] of MAPS) for (const rules of RULESETS) {
    for (let i = 0; i < n; i++) {
      const lv = POLS[i % POLS.length], seed = 100 + i * 7919 + rules, pols = Array.from({ length: seats }, (_, k) => lv[k % 2]);
      let st = Zx.newGame({ map, rules, rounds: RR, seed, free: seats === 3, seats: pols.map((p) => ({ bot: p })) });
      const rf = Zx.rng(seed); let acc = h32(JSON.stringify(st));
      while (!Zx.over(st)) {
        const ords = pols.map((p, s) => (st.S[s].a ? Zx.bot(p)(st, s, rf) : []));
        const lg = st.S[0].a ? Zx.legal(st, 0) : null;
        st = Zx.resolve(st, ords, rf); rounds++;
        acc = h32(acc + '|' + JSON.stringify(st) + JSON.stringify(Zx.score(st)) + JSON.stringify(Zx.net(st)) + JSON.stringify(Zx.winner(st)) + JSON.stringify(lg));
      }
      out.push(acc);
    }
  }
  return { hash: h32(out.join(',')).toString(16), games: out.length, rounds };
}
// golden:end
// GOLDEN 은 성채 시나리오를 더하기 *전* 의 30-rules.js 로 잰 지문이다.
// 그 옛 엔진은 scripts/frontier/fixtures/30-rules.pre-siege.js 에 그대로 보관한다(빌드에는 들어가지 않는다) — 다시 뽑아야 하면 같은 digest 를 그 파일에 돌린다.
const GOLDEN = { hash: '4f3fb945', games: 80, rounds: 557 };
test('회귀 지문: 성채 시나리오를 더하기 전과 기존 지도(m0·m1·m2)의 판 진행이 한 글자도 같다', () => {
  const g = goldenDigest(Z, 4);
  assert.deepEqual(g, GOLDEN, '기존 지도의 판 진행이 달라졌다(의도한 규칙 변경이면 GOLDEN 갱신): ' + J(g));
  for (const id of ['m0', 'm1', 'm2']) { const st = Z.newGame({ map: id }); assert.equal(Object.keys(st).join(','), 'v,map,n,r,R,rules,seed,mods,S,N,q,L', id + ' 상태 키가 늘면 안 된다'); }
});
