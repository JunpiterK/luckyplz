/* 루도 규칙 시험 — 페이지의 함수를 그대로 꺼내 본다(scripts/ludo-sim.mjs 의 loadLudo).
     node --test scripts/ludo-rules.test.mjs
   지키는 것: 혼자 하는 판(hostRoll…)과 방(v2Apply)이 같은 주사위에 같은 결과 · 삼세번 · 말 2개 · 잡힌 흔적 · 옛 저장본 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadLudo, mulberry, PAGE } from './ludo-sim.mjs';

const OPT = (o = {}) => Object.assign({ len: 4, easy: true, triple: true, bonus: true, full: false, fast: false }, o);
const seats = (n = 4, kind = 'bot') => [0, 1, 2, 3].map(i => ({ kind: i < n ? kind : 'off', name: '' }));
const E = loadLudo({ rand: mulberry(1) });
const base = (o, turn = 0) => { const s = E.newGame(seats(), OPT(o)); s.turn = turn; return s; };
const allBase = s => { s.tok = s.tok.map(r => r.map(p => p === 56 ? 56 : -1)); return s; };

test('시작 모습 — 쉬운 출발이면 말 둘이 출발칸에, 끄면 전부 기지에', () => {
  assert.deepEqual(base({}).tok, [0, 1, 2, 3].map(() => [0, 0, -1, -1]));
  assert.deepEqual(base({ easy: false }).tok, [0, 1, 2, 3].map(() => [-1, -1, -1, -1]));
  assert.deepEqual(base({ len: 2 }).tok, [0, 1, 2, 3].map(() => [0, 0, 56, 56]));
  assert.deepEqual(base({ len: 2, easy: false }).tok, [0, 1, 2, 3].map(() => [-1, -1, 56, 56]));
  const two = E.newGame(seats(2), OPT()); assert.deepEqual(two.tok.map(r => r[0]), [0, 0, -1, -1], '빈 자리의 말은 꺼내 놓지 않는다');
  assert.equal(E.homeCount(base({ len: 2 }), 0), 0, '안 쓰는 말은 골인으로 세지 않는다');
});

test('삼세번 — 두 번 못 움직이면 세 번째는 어떤 눈이든 나간다', () => {
  for (const d of [1, 2, 3, 4, 5]) {
    const s = allBase(base({}));
    for (let k = 0; k < 2; k++) { assert.equal(E.sureRoll(s, 0), false); E.rollRule(s, 0, d); assert.deepEqual(s.legal, []); assert.ok(!s.last.third); E.passRule(s); s.turn = 0; }
    assert.equal(E.sureRoll(s, 0), true);
    E.rollRule(s, 0, d); assert.deepEqual(s.legal, [0, 1, 2, 3]); assert.equal(s.last.third, true);
    E.moveRule(s, 0, 2); assert.equal(s.tok[0][2], 0, '눈이 얼마든 출발칸에 선다'); assert.equal(s.dry[0], 0, '썼으니 다시 센다'); assert.notEqual(s.turn, 0, '6 이 아니면 한 번 더는 없다');
  }
});

test('삼세번 — 다른 말이 달리고 있어도 기지의 말은 세 번째 굴림에 나갈 수 있다', () => {
  const s = base({}); s.tok[0] = [10, -1, -1, -1];
  for (let k = 1; k <= 2; k++) { E.rollRule(s, 0, 3); assert.deepEqual(s.legal, [0], '달리는 말만'); assert.ok(!s.last.third); assert.equal(s.dry[0], k); E.moveRule(s, 0, 0); s.turn = 0; }
  assert.equal(E.sureRoll(s, 0), true); E.rollRule(s, 0, 3); assert.deepEqual(s.legal, [0, 1, 2, 3], '달릴지 나갈지 고른다'); assert.equal(s.last.third, true);
  E.moveRule(s, 0, 0); s.turn = 0; assert.equal(E.sureRoll(s, 0), true, '안 나가고 달렸으면 약속은 그대로 남는다');
  E.rollRule(s, 0, 6); assert.deepEqual(s.legal, [0, 1, 2, 3]); assert.ok(!s.last.third); E.moveRule(s, 0, 0); assert.equal(E.sureRoll(s, 0), true, '6 으로 달려도 남는다');
  E.rollRule(s, 0, 2); assert.equal(s.last.third, true); E.moveRule(s, 0, 1); assert.equal(s.tok[0][1], 0); assert.equal(s.dry[0], 0, '나왔으면 다시 처음부터 센다');
  s.turn = 0; E.rollRule(s, 0, 2); assert.deepEqual(s.legal, [0, 1]); assert.equal(s.dry[0], 1); E.moveRule(s, 0, 1); s.turn = 0; E.rollRule(s, 0, 6); assert.equal(s.dry[0], 0, '6 이면 나갈 수 있었으니 셈을 지운다');
  const o = base({ easy: false }); o.tok[0] = [10, -1, -1, -1]; for (let k = 0; k < 9; k++) { E.rollRule(o, 0, 3); assert.deepEqual(o.legal, [0], '끄면 6 만'); E.moveRule(o, 0, 0); o.turn = 0; }
});

test('삼세번 — 집 앞에 남은 말은 눈이 커도 골인한다', () => {
  const s = base({}); s.tok[0] = [54, 56, 56, 56];
  for (let k = 0; k < 2; k++) { E.rollRule(s, 0, 5); assert.deepEqual(s.legal, []); E.passRule(s); s.turn = 0; }
  E.rollRule(s, 0, 5); assert.deepEqual(s.legal, [0]); E.moveRule(s, 0, 0);
  assert.equal(s.tok[0][0], 56); assert.equal(s.phase, 'over'); assert.equal(s.order[0], 0);
});

test('삼세번 — 막힌 말이 없으면 평소 규칙대로 고른다', () => {
  const s = base({}); s.tok[0] = [10, 55, 56, 56]; s.dry[0] = 2;
  E.rollRule(s, 0, 3); assert.deepEqual(s.legal, [0]); assert.ok(!s.last.third); assert.equal(s.dry[0], 0);
  const t = allBase(base({})); t.dry[0] = 2; E.rollRule(t, 0, 6); assert.deepEqual(t.legal, [0, 1, 2, 3]); assert.ok(!t.last.third); E.moveRule(t, 0, 0); assert.equal(t.turn, 0, '6 은 그대로 한 번 더');
});

test('판 위에 말이 없으면 기다리지 않고 그 차례에 이어서 굴린다 — 늦어도 세 번째엔 나간다', () => {
  for (const tok of [[-1, -1, -1, -1], [-1, 56, 56, 56]]) {
    const s = base({}); s.tok[0] = [...tok]; s.sixes = 0;
    for (let k = 1; k <= 2; k++) { E.rollRule(s, 0, 4); assert.deepEqual(s.legal, []); E.passRule(s); assert.equal(s.turn, 0, k + '번째 — 차례가 그대로'); assert.equal(s.rolled, false); assert.equal(s.last.extra, true); assert.equal(s.dry[0], k); }
    E.rollRule(s, 0, 4); assert.equal(s.last.third, true); E.moveRule(s, 0, s.legal[0]); assert.equal(s.tok[0][s.last.ti], 0); assert.notEqual(s.turn, 0, '나갔으면 넘어간다');
  }
  /* 판 위에 말이 있으면(집 앞 포함) 예전처럼 넘어간다 */
  const w = base({}); w.tok[0] = [54, 56, 56, 56]; E.rollRule(w, 0, 5); assert.deepEqual(w.legal, []); E.passRule(w); assert.notEqual(w.turn, 0);
  const x = base({}); x.tok[0] = [54, -1, 56, 56]; E.rollRule(x, 0, 5); assert.deepEqual(x.legal, []); E.passRule(x); assert.notEqual(x.turn, 0);
  /* 6 세 번 무효 · 옛 규칙은 넘어간다 */
  const f = allBase(base({})); f.sixes = 2; E.rollRule(f, 0, 6); E.passRule(f); assert.notEqual(f.turn, 0);
  const o = allBase(base({ easy: false })); E.rollRule(o, 0, 4); E.passRule(o); assert.notEqual(o.turn, 0);
});

test('쉬운 출발을 끄면 6 이 나와야만 나온다', () => {
  const s = allBase(base({ easy: false }));
  for (let k = 0; k < 40; k++) { E.rollRule(s, 0, 1 + k % 5); assert.deepEqual(s.legal, []); E.passRule(s); s.turn = 0; }
  E.rollRule(s, 0, 6); assert.equal(s.legal.length, 4);
});

test('6 세 번 무효는 못 움직인 횟수로 세지 않는다', () => {
  const s = base({}); s.dry[0] = 1; s.sixes = 2; E.rollRule(s, 0, 6);
  assert.deepEqual(s.legal, []); assert.equal(s.last.forfeit, true); assert.equal(s.dry[0], 1);
  const t = allBase(base({})); t.dry[0] = 2; t.sixes = 2; E.rollRule(t, 0, 6); assert.deepEqual(t.legal, [], '삼세번이어도 무효가 먼저'); assert.equal(t.dry[0], 2, '약속은 다음 차례로 남는다');
});

test('6 이면 쓸 말이 없어도 한 번 더, 6 세 번 무효면 넘어간다', () => {
  const s = base({}); s.tok[0] = [54, 56, 56, 56]; E.rollRule(s, 0, 6); assert.deepEqual(s.legal, []); assert.equal(s.dry[0], 1); E.passRule(s);
  assert.equal(s.turn, 0); assert.equal(s.last.extra, true); assert.equal(s.rolled, false); assert.equal(s.more, 1); assert.equal(s.sixes, 1);
  E.rollRule(s, 0, 5); E.passRule(s); assert.notEqual(s.turn, 0, '6 이 아니면 넘어간다'); assert.equal(s.more, 0); assert.equal(s.sixes, 0);
  s.turn = 0; E.rollRule(s, 0, 6); assert.deepEqual(s.legal, [0], '삼세번'); E.moveRule(s, 0, 0); assert.equal(s.phase, 'over');
  const t = base({}); t.sixes = 2; E.rollRule(t, 0, 6); E.passRule(t); assert.notEqual(t.turn, 0); assert.equal(t.last.extra, false);
});

test('잡힌 흔적 — 누가 잡았는지 남았다가 그 자리가 다시 굴릴 때 지워진다', () => {
  const s = base({}); s.tok[0] = [10, -1, -1, -1]; s.tok[1] = [-1, -1, -1, -1];
  s.tok[2] = [(E.absOf(0, 13) - E.START[2] + 52) % 52, -1, -1, -1];   /* 13 은 출발칸이라 안전 — 다른 칸으로 */
  s.tok[2][0] = (E.absOf(0, 12) - E.START[2] + 52) % 52;
  E.rollRule(s, 0, 2); E.moveRule(s, 0, 0);
  assert.equal(s.tok[2][0], -1); assert.deepEqual(s.hit, [[], [], [[0, 0]], []]); assert.deepEqual(s.st.out, [0, 0, 1, 0]); assert.equal(s.turn, 0, '잡으면 한 번 더');
  E.rollRule(s, 0, 1); assert.deepEqual(s.hit[2], [[0, 0]], '남이 굴릴 때는 그대로'); s.turn = 2; s.rolled = false; E.rollRule(s, 2, 3); assert.deepEqual(s.hit[2], []);
});

/* 한 판을 두 길로 — 같은 주사위, 같은 고르기 */
function twin(opts, n, seed) {
  const dice = mulberry(seed), choose = mulberry(seed + 7); let d = 0;
  const L = loadLudo({ rand: mulberry(seed + 1), die: () => d }), R = loadLudo({ rand: mulberry(seed + 2) });
  L.G = Object.assign(L.newGame(seats(n), opts), { aid: 1 });
  const list = []; for (let i = 0; i < n; i++) list.push({ seat: i, n: '손님' + i, bot: true, pick: { color: ['r', 'g', 'y', 'b'][i] } });
  const room = R.v2Init(list, opts); room.turn = L.G.turn; room.tok = JSON.parse(JSON.stringify(L.G.tok));
  const pick = s => JSON.stringify([s.phase, s.tok, s.turn, s.dice, s.rolled, s.sixes, s.legal, s.ranks, s.order, s.dry, s.hit, s.st, s.more, s.last]);
  let run = [0, 0, 0, 0], wait = [0, 0, 0, 0], worst = 0, k = 0;
  for (; L.G.phase === 'play' && k < 9000; k++) {
    const seat = L.G.turn, ks = room.km.indexOf(room.turn); assert.equal(room.turn, seat);
    if (!L.G.rolled) {
      d = 1 + Math.floor(dice() * 6); L.hostRoll(seat); const r = R.v2Apply(room, ks, { op: 'roll' }, { rand: { int: () => d - 1 } }); assert.ok(r.game && r.anim > 0);
      if (!L.G.last.forfeit) {   /* 잇달아 못 움직인 수 · 기지의 말이 잇달아 못 나온 수 */
        run[seat] = L.G.legal.length ? 0 : run[seat] + 1; const b = L.G.tok[seat].findIndex(p => p < 0); wait[seat] = b < 0 || L.G.legal.includes(b) ? 0 : wait[seat] + 1; worst = Math.max(worst, run[seat], wait[seat]);
      }
    } else if (!L.G.legal.length) { L.hostPass(); assert.ok(R.v2Apply(room, ks, { op: 'pass' }).game); }
    else { const ti = L.G.legal[Math.floor(choose() * L.G.legal.length)]; L.hostMove(seat, ti); assert.ok(R.v2Apply(room, ks, { op: 'move', ti }).game); }
    assert.equal(pick(room), pick(L.G), `${k}번째 행동에서 두 곳이 갈렸다`);
  }
  assert.equal(L.G.phase, 'over', '판이 끝나야 한다'); assert.ok(L.G.tok[L.G.order[0]].every(p => p === 56), '1등은 말이 모두 집에'); assert.equal(L.G.order.length, n);
  return worst;
}
test('혼자 하는 판과 방이 같은 주사위에 같은 결과 — 120판', () => {
  let seed = 100;
  for (const len of [2, 4]) for (const easy of [true, false]) for (const n of [2, 3, 4]) for (let i = 0; i < 10; i++) {
    const worst = twin(OPT({ len, easy, full: i % 3 === 0, bonus: i % 4 !== 1, triple: i % 5 !== 2 }), n, seed++);
    if (easy) assert.ok(worst <= 2, '쉬운 출발에서는 세 번 잇달아 막히는 일이 없다: ' + worst);
  }
});

test('이 규칙이 생기기 전에 저장된 판도 이어진다', () => {
  const s = E.newGame(seats(), { triple: true, bonus: true, full: false, fast: false });
  s.tok = [[-1, -1, -1, -1], [5, -1, -1, -1], [56, 56, 3, -1], [20, 30, -1, -1]]; delete s.dry; delete s.hit; const rand = mulberry(9);
  assert.equal(E.pieces(s), 4); assert.equal(E.homeCount(s, 2), 2);
  let k = 0; while (s.phase === 'play' && k++ < 9000) { E.rollRule(s, s.turn, 1 + Math.floor(rand() * 6)); if (s.legal.length) E.moveRule(s, s.turn, E.botPick(s)); else E.passRule(s); }
  assert.equal(s.phase, 'over');
});

test('방 — 봇은 바로 두고, 사람은 굴릴 때까지 기다린다', () => {
  const R = loadLudo({ rand: mulberry(3) });
  const g = R.v2Init([{ seat: 0, n: '가', bot: false, pick: { color: 'r' } }, { seat: 1, n: '', bot: true, pick: { color: 'g' } }], OPT({ len: 2 }));
  g.turn = 0; assert.equal(R.v2Forced(g, 0), null, '사람의 굴림은 대신하지 않는다');
  R.rollRule(g, 0, 3); assert.deepEqual(R.v2Forced(g, 0).a, { op: 'move', ti: 0 }, '갈 말이 하나면 저절로');
  g.tok[0] = [5, 9, 56, 56]; g.rolled = false; R.rollRule(g, 0, 3); assert.equal(R.v2Forced(g, 0), null, '고를 게 있으면 기다린다');
  g.turn = 1; g.rolled = false; assert.deepEqual(R.v2Forced(g, 1).a, { op: 'roll' }); R.rollRule(g, 1, 3); assert.equal(R.v2Forced(g, 1).a.op, 'move');
  g.tok[1] = [-1, -1, 56, 56]; g.dry[1] = 0; g.rolled = false; R.rollRule(g, 1, 3); assert.deepEqual(R.v2Forced(g, 1).a, { op: 'pass' });
  R.K = { seatInfo: () => ({ bot: false }) }; g.rolled = false; assert.equal(R.v2Forced(g, 1), null, '사람이 이어받은 봇 자리는 사람 자리로 본다');
  assert.ok(R.v2Apply(g, 1, { op: 'move', ti: 0 }).reject, '굴리기 전에는 못 움직인다'); assert.ok(R.v2Apply(g, 0, { op: 'roll' }).reject, '남의 차례에는 못 굴린다');
});

test('새 문구는 여섯 언어에 모두 있다', () => {
  const html = fs.readFileSync(PAGE, 'utf8').replace(/\r\n/g, '\n'), i = html.indexOf('const L3={'), j = html.indexOf('for(const k in L3)');
  const L3 = new Function(html.slice(i, j) + ';return L3')(), ko = Object.keys(L3.ko);
  assert.deepEqual(Object.keys(L3), ['ko', 'en', 'ja', 'zh', 'es', 'pt']);
  for (const l in L3) { assert.deepEqual(Object.keys(L3[l]), ko, l); for (const k of ko) if (k !== 'hitPre' && k !== 'hitPost') assert.ok(L3[l][k], l + '.' + k); assert.ok(L3[l].hitPre || L3[l].hitPost, l); }
});
