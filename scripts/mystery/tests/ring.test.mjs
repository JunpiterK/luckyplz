// 「한 획 도둑」 규칙·링크 시험.  node --test scripts/mystery/tests/ring.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const G = require('../src/80-ring-rules.js');
const K = require('../src/81-ring-code.js');

const LEVELS = [1, 2, 3, 4, 5, 6], SEEDS = 40;
const cache = new Map();
const made = (lv) => {
  if (!cache.has(lv)) cache.set(lv, Array.from({ length: SEEDS }, (_, i) => K.make({ seed: G.hash('test:' + lv + ':' + i), lv })));
  return cache.get(lv);
};
const sumOf = (body) => {
  const A = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ-_', h = G.hash('ring' + body) % 4096;
  return body + A[h >> 6] + A[h & 63];
};
const seatOf = (b, p) => b.g.findIndex((g) => g.at === p[0]);
const same = (a, b) => {
  assert.equal(a.b.c, b.b.c); assert.equal(a.b.r, b.b.r); assert.equal(a.b.L, b.b.L); assert.equal(a.b.it, b.b.it);
  assert.deepEqual(a.b.x, b.b.x);
  assert.equal(a.b.g.length, b.b.g.length);
  a.b.g.forEach((g, i) => { assert.equal(g.w, b.b.g[i].w); assert.equal(g.at, b.b.g[i].at); assert.equal(g.k, b.b.g[i].k); });
  assert.deepEqual(a.say, b.say);
};
const legalLoop = (b, p) => {
  const n = p.length - 1;
  assert.ok(n >= 4 && n <= b.L && n % 2 === 0, 'length ' + n);
  assert.equal(p[0], p[n]); assert.ok(p.includes(b.it));
  assert.equal(new Set(p.slice(0, n)).size, n, 'revisit');
  for (let i = 1; i <= n; i++) assert.ok(G.dirOf(b, p[i - 1], p[i]) >= 0, 'jump');
  for (let i = 1; i < n; i++) assert.ok(!b.x.includes(p[i]) && !b.g.some((g) => g.at === p[i]), 'through a seat or furniture');
};

test('every level: a case is made, the board is sane, exactly one suspect and it is the thief', () => {
  for (const lv of LEVELS) for (const z of made(lv)) {
    assert.ok(z, 'lv ' + lv);
    legalLoop(z.b, z.path);
    assert.equal(seatOf(z.b, z.path), z.thief);
    assert.equal(z.path.length - 1, z.b.L);
    assert.ok(z.b.L % 2 === 0 && z.b.L <= 14);
    const c = K.check(z);
    assert.ok(c.ok, 'lv ' + lv); assert.equal(c.thief, z.thief);
    assert.ok(z.rate.ok >= 1 && z.rate.ok <= 6, 'fitting loops ' + z.rate.ok);
    assert.ok(z.say.filter((v) => v).length >= 2, 'all quiet but one');
    // the liar's words are not what a seated guest would have contradicted: all others are the truth
    G.says(z.b, z.path, z.thief).forEach((v, i) => { if (i !== z.thief) assert.equal(z.say[i], v); });
    // no walled-in cell: every non-furniture, non-seat cell is connected to the item
    const open = new Set();
    for (let i = 0; i < z.b.c * z.b.r; i++) if (!z.b.x.includes(i) && !z.b.g.some((g) => g.at === i)) open.add(i);
    const todo = [z.b.it]; open.delete(z.b.it);
    while (todo.length) { const i = todo.pop(); for (let d = 0; d < 4; d++) { const t = G.step(z.b, i, d); if (open.delete(t)) todo.push(t); } }
    assert.equal(open.size, 0, 'unreachable cells');
  }
});

test('levels ask for the deduction they promise', () => {
  const floor = { 1: 1, 2: 1, 3: 1, 4: 1, 5: 0.75, 6: 0.85 };
  for (const lv of LEVELS) {
    const meet = made(lv).filter((z) => G.short(lv, z.rate) === 0).length / SEEDS;
    assert.ok(meet >= floor[lv], 'lv ' + lv + ' meets ' + meet);
  }
});

test('the quiet one is not the answer more (or less) often than chance; every guest gets to be the thief', () => {
  let tq = 0, iq = 0, it = 0, n = 0; const who = new Set();
  for (const lv of LEVELS) for (const z of made(lv)) {
    n++; if (z.say[z.thief] === 0) tq++; who.add(z.b.g[z.thief].w);
    z.say.forEach((v, i) => { if (i !== z.thief) { it++; if (v === 0) iq++; } });
  }
  assert.ok(Math.abs(tq / n - iq / it) < 0.08, 'thief quiet ' + (tq / n).toFixed(2) + ' vs innocent ' + (iq / it).toFixed(2));
  assert.equal(who.size, G.WHO.length);
});

test('fit(): an honest guest never turns red on the true path, and ends green', () => {
  for (const lv of LEVELS) for (const z of made(lv).slice(0, 25)) {
    for (let n = 2; n <= z.path.length; n++) {
      const s = G.sense(z.b, n === z.path.length ? z.path : z.path.slice(0, n).concat(-1));
      z.b.g.forEach((g, i) => { if (i === z.thief) return; const f = G.fit(g.k, G.tell(g.k, s[i]), z.say[i]); assert.ok(f > 0, 'lv ' + lv + ' step ' + n + ' guest ' + i); if (n === z.path.length) assert.equal(f, 2); });
    }
  }
  /* 빨강은 되돌릴 수 없다: 한 번 틀린 길은 더 그어도 그대로 틀리다 */
  for (const z of made(3).slice(0, 12)) for (let i = 0; i < z.b.g.length; i++) for (const l of G.loops(z.b, z.b.g[i].at, z.b.L, 60)) z.b.g.forEach((g, k) => { if (k === i) return; let red = false; for (let n = 2; n <= l.length; n++) { const s = G.sense(z.b, n === l.length ? l : l.slice(0, n).concat(-1)), f = G.fit(g.k, G.tell(g.k, s[k]), z.say[k]); if (red) assert.equal(f, 0); if (f === 0) red = true; } });
});

test('make() stays inside the time budget', () => {
  for (const lv of LEVELS) {
    let sum = 0, worst = 0;
    for (let i = 0; i < SEEDS; i++) {
      const t = performance.now(); G.make(G.hash('time:' + lv + ':' + i), lv); const d = performance.now() - t;
      sum += d; worst = Math.max(worst, d);
    }
    assert.ok(sum / SEEDS < 150, 'lv ' + lv + ' avg ' + (sum / SEEDS).toFixed(0));
    assert.ok(worst < 600, 'lv ' + lv + ' worst ' + worst.toFixed(0));
  }
});

test('pack / unpack round trip, field by field', () => {
  for (const lv of LEVELS) for (const z of made(lv)) {
    const code = K.pack(z);
    assert.match(code, /^[0-9A-Za-z_-]{14,90}$/);
    const u = K.unpack(code);
    assert.ok(u, code); same(u, z); assert.equal(u.th, z.th); assert.equal(u.im, z.im);
    assert.equal(K.pack(u), code);
  }
});

test('judge() accepts the real walk and every other fitting walk; wrong walks get a sensible first contradiction', () => {
  for (const lv of LEVELS) for (const z of made(lv).slice(0, 12)) {
    assert.deepEqual(G.judge(z.b, z.say, z.path), { ok: true, c: z.thief });
    let fitting = 0;
    G.table(z.b, K.CAP).forEach((rows, c) => rows.forEach((row) => {
      const p = row.p, j = G.judge(z.b, z.say, p), sense = G.sense(z.b, p);
      const wrong = z.b.g.map((g, k) => k).filter((k) => k !== c && G.tell(z.b.g[k].k, sense[k]) !== z.say[k]);
      if (!wrong.length) { fitting++; assert.equal(c, z.thief); assert.deepEqual(j, { ok: true, c }); return; }
      assert.equal(j.ok, false); assert.equal(j.why, 'say');
      assert.ok(wrong.includes(j.who), 'who');
      assert.ok(j.t >= 0 && j.t <= p.length - 1, 't ' + j.t);
      const g = z.b.g[j.who], said = z.say[j.who], felt = sense[j.who];
      if (g.k === 't') assert.equal(j.t, Math.min(G.list(felt.t ^ said)[0], p.length - 1));
      if (g.k === 'l' && G.tell('l', felt) > said) assert.equal(j.t, G.list(felt.t).find((s) => s > said));
      // nobody else is contradicted earlier by a counted second
      for (const k of wrong) if (z.b.g[k].k === 't') assert.ok(j.t <= Math.min(G.list(sense[k].t ^ z.say[k])[0], p.length - 1));
    }));
    assert.equal(fitting, z.rate.ok);
  }
});

test('judge() rejects walks that are not a theft', () => {
  const z = made(3)[0];
  assert.equal(G.judge(z.b, z.say, z.path.slice(0, -1)).why, 'open');
  assert.equal(G.judge(z.b, z.say, [z.path[0], z.path[0]]).why, 'item');
  assert.equal(G.judge({ ...z.b, L: z.b.L - 2 }, z.say, z.path).why, 'late');
});

test('theft() + seal(): always a unique case or null, and every offered lie keeps it unique', () => {
  let sealed = 0, none = 0;
  for (const lv of LEVELS) for (let i = 0; i < 25; i++) {
    const b = G.board(G.hash('board:' + lv + ':' + i), lv);
    assert.ok(b, 'board lv ' + lv);
    const rnd = G.rng(i * 31 + lv), c = Math.floor(rnd() * b.g.length), loops = G.loops(b, b.g[c].at, b.L, K.CAP);
    const path = loops[Math.floor(rnd() * loops.length)];
    const th = G.theft(b, path, K.CAP);
    if (!th) { none++; continue; }
    sealed++;
    assert.equal(th.thief, c); assert.equal(th.b.L, path.length - 1); assert.equal(th.say[c], null); assert.ok(th.opts.length >= 1);
    for (const o of th.opts) {
      const s = G.seal(th, o.v), chk = K.check(s);
      assert.ok(chk.ok, 'lie ' + o.v); assert.equal(chk.thief, c);
      assert.equal(G.judge(s.b, s.say, path).ok, true);
      const u = K.unpack(K.pack({ b: s.b, say: s.say, th: 1, im: 2 }));
      assert.ok(u); same(u, s);
    }
  }
  assert.ok(sealed > (sealed + none) * 0.8, 'sealed ' + sealed + ' none ' + none);
});

test('theft() refuses a path that is not one stroke', () => {
  const b = G.board(7, 2), path = G.loops(b, b.g[0].at, b.L, 200).find((p) => G.theft(b, p));
  assert.ok(path);
  assert.equal(G.theft(b, path.slice(0, -1)), null);                                  // not closed
  assert.equal(G.theft(b, [path[0], path[1], path[0]]), null);                        // there and back
  assert.equal(G.theft(b, [path[0], b.it, path[0]]), null);                           // jump
  assert.equal(G.theft(b, [...path.slice(0, -1), ...path.slice(1)]), null);           // twice round
  assert.equal(G.theft({ ...b, x: b.x.concat(path[1]) }, path), null);                // through furniture
  assert.equal(G.theft(b, path, 5), null);                                            // cannot count every walk -> cannot promise uniqueness
});

test('unpack() rejects malformed and hostile strings', () => {
  const z = made(3)[0], code = K.pack(z);
  for (const s of [null, undefined, '', 'abc', code + 'a', code.slice(0, -1), 'x'.repeat(91), code.replace(/.$/, '!'), '<script>alert(1)</script>']) assert.equal(K.unpack(s), null, String(s));
  for (let i = 0; i < code.length; i++) assert.equal(K.unpack(code.slice(0, i) + (code[i] === 'a' ? 'b' : 'a') + code.slice(i + 1)), null, 'checksum, position ' + i);
  // well-formed checksum, bad content
  const pack = (mut) => { const cs = JSON.parse(JSON.stringify({ b: z.b, say: z.say, th: 1, im: 1 })); mut(cs); return K.pack(cs); };
  const bad = {
    'two guests on one seat': (c) => { c.b.g[1].at = c.b.g[0].at; },
    'guest on the item': (c) => { c.b.g[0].at = c.b.it; },
    'furniture on a seat': (c) => { c.b.x[0] = c.b.g[0].at; },
    'furniture on the item': (c) => { c.b.x[0] = c.b.it; },
    'same guest twice': (c) => { c.b.g[1].w = c.b.g[0].w; },
    'odd L': (c) => { c.b.L = 9; },
    'L too long': (c) => { c.b.L = 16; },
    'board too big': (c) => { c.b.c = 6; c.b.r = 8; },
    'item off board': (c) => { c.b.it = c.b.c * c.b.r; },
    'one guest': (c) => { c.b.g.length = 1; },
    'second 0': (c) => { c.b.g[0].k = 't'; c.say[0] = 1; },
    'second beyond L': (c) => { c.b.g[0].k = 't'; c.say[0] = 1 << c.b.L; },
    'side beyond 4': (c) => { c.b.g[0].k = 'd'; c.say[0] = 16; },
    'last second beyond L': (c) => { c.b.g[0].k = 'l'; c.say[0] = c.b.L; },
  };
  for (const [name, mut] of Object.entries(bad)) assert.equal(K.unpack(pack(mut)), null, name);
  assert.equal(K.unpack(sumOf(code.slice(0, -2) + '0')), null, 'trailing data');
  assert.equal(K.unpack(sumOf(code.slice(0, -3))), null, 'truncated');
  // random strings with a right checksum never throw
  const rnd = G.rng(9), A = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ-_';
  for (let i = 0; i < 3000; i++) {
    let s = '1'; const n = 14 + Math.floor(rnd() * 60);
    for (let j = 0; j < n; j++) s += A[Math.floor(rnd() * (j < 4 ? 15 : 64))];
    const u = K.unpack(sumOf(s)); if (u) K.check(u);
  }
});

test('check() stays bounded on hostile boards', () => {
  const board = (c, r, seats, it, say) => ({ b: { c, r, L: 14, it, x: [], g: seats.map((at, i) => ({ w: G.WHO[i], at, k: 't' })) }, say: seats.map(() => say) });
  const cases = [board(6, 7, [0, 41], 20, 0), board(6, 7, [14, 27], 20, 0), board(6, 7, [8, 32], 21, 4), board(6, 7, [0, 5, 36, 41, 13, 28, 16], 20, 0), board(6, 7, [7, 10, 31, 34, 2, 39, 18], 20, 0), board(5, 8, [0, 39], 17, 0)];
  for (const cs of cases) {
    let best = Infinity;
    for (let i = 0; i < 3; i++) { const t = performance.now(); K.check(cs); best = Math.min(best, performance.now() - t); }
    assert.ok(best < 150, best.toFixed(0) + ' ms');
  }
});

test('same seed, same case; golden codes (a change here means the generator changed: shared days change too)', () => {
  const golden = ['145891a32c002014000407000gzZjV', '155ah1i41200080400024f212e0020S4uL', '155c621343c1d2i000G0a00w04g219nfb', '156ah2iq53f125s301400002e00104221sunI', '156ch3f2s559304p2160403b140d000wLNPC', '157e82pa53w116j432l00805n3941212ULM'];
  LEVELS.forEach((lv, i) => {
    const a = K.make({ seed: 1000 + lv, lv }), b = K.make({ seed: 1000 + lv, lv });
    assert.equal(K.pack(a), K.pack(b)); assert.deepEqual(a.path, b.path);
    assert.equal(K.pack(a), golden[i], 'lv ' + lv);
  });
  const x = G.board(5, 4), y = G.board(5, 4); assert.deepEqual(x, y);
});

test('daily(n) and night(n) are stable and in range', () => {
  for (const n of [1, 2, 7, 100, 365]) {
    const d = K.daily(n);
    assert.deepEqual(d, K.daily(n)); assert.equal(d.length, 3);
    assert.ok(d[0].lv <= d[1].lv && d[1].lv <= d[2].lv, 'easy to hard');
    assert.equal(new Set(d.map((q) => q.seed)).size, 3);
  }
  assert.equal(K.date(1).toISOString().slice(0, 10), '2026-12-24');
  assert.equal(K.dayOf(new Date(2026, 11, 24, 23, 59)), 1);
  assert.equal(K.dayOf(new Date(2026, 11, 25, 0, 1)), 2);
  assert.equal(K.daily(1)[0].seed, G.hash('dark:' + G.VER + ':1:0'));
  let prev = 1;
  for (let n = 1; n <= 200; n++) {
    const q = K.night(n); assert.deepEqual(q, K.night(n)); assert.ok(q.lv >= 1 && q.lv <= 6);
    if (n <= 28) { assert.ok(q.lv >= prev, 'climbs'); prev = q.lv; }
  }
});

test('score is time, rank thresholds', () => {
  assert.equal(K.lost(60000, 0), 60000); assert.equal(K.lost(60000, 2), 240000); assert.equal(K.fine(3), 360000);
  assert.equal(K.lost(9e9, 0), K.STAKE); assert.equal(K.back(60000, 1), K.STAKE - 120000); assert.equal(K.lost(-5, 0), 0);
  for (const tab of [K.RANKS, K.HANDS]) tab.forEach(([min], i) => {
    const r = K.rank(min * 60000, tab); assert.equal(r.i, i);
    if (i) assert.equal(K.rank(min * 60000 - 1, tab).i, i - 1);
    assert.ok(r.k >= 0 && r.k <= 1);
  });
  assert.equal(K.rank(0).en, 'Guest'); assert.equal(K.rank(1e12).next, null); assert.equal(K.rank(1e12).k, 1);
});

test('names are cleaned', () => {
  assert.equal(K.name(null), ''); assert.equal(K.name('  정 각  '), '정 각');
  assert.equal(K.name('a\u200bb\u202ec\ufeff'), 'abc'); assert.equal(K.name('<b>"x"&\'`\\'), 'bx');
  assert.equal(Array.from(K.name('😀'.repeat(20))).length, 10);
  assert.equal(K.name('f.u.c.k'), ''); assert.equal(K.name('씨 발'), ''); assert.equal(K.name('ＳＨＩＴ'), '');
});

test('fromUrl(): case, answer and day links', () => {
  const z = made(2)[0], code = K.pack(z);
  { const r = K.fromUrl(K.qCase(code, '연', null, 2)); assert.equal(r.rk, 2); assert.equal(r.by, '연'); assert.equal(K.fromUrl(K.qCase(code, '연', null, 0)).rk, undefined); assert.equal(K.fromUrl('?c=' + code + '&k=zz').rk, undefined); assert.equal(K.fromUrl(K.qDay(12, { ms: 1000, miss: 0, k: 3 })).rk, 3); }   // 보낸 사람의 계급
  const c = K.fromUrl(K.qCase(code, '은하 & co'));
  { const bk = K.fromUrl(K.qCase(code, '연', { code: 'OLD-case_1', ms: 67300, miss: 2, id: 'ab12' })); assert.deepEqual(bk.back, { tag: K.tagOf('OLD-case_1'), ms: 67300, miss: 2, id: 'ab12', by: '연' }); assert.equal(bk.code, code); assert.ok(!bk.ans); for (const bad of ['', '1', 'x.y', '1.2.3', '1.2.3.toolong', 'ZZ.1.1.ab12', '1.zzzzzzzz.1.ab12']) assert.ok(!K.fromUrl('?c=' + code + '&b=' + bad).back, bad); }
  assert.equal(c.code, code); same(c.cs, z); assert.equal(c.by, '은하 co'); assert.equal(c.ans, undefined);
  const a = K.fromUrl(K.qAns(code, { ms: 83400, miss: 2, id: 'a1b2', by: 'Kim' }));
  assert.deepEqual(a.ans, { ms: 83400, miss: 2, id: 'a1b2', by: 'Kim' });
  const d = K.fromUrl(K.qDay(12, { ms: 201900, miss: 1, by: 'Lee' }));
  assert.deepEqual(d.day, { n: 12, ms: 201900, miss: 1, by: 'Lee' });
  assert.equal(K.fromUrl(''), null); assert.equal(K.fromUrl('?x=1'), null); assert.equal(K.fromUrl('?d=0.1.1'), null);
  assert.equal(K.fromUrl('?d=zzzzzzzzz.1.1'), null); assert.equal(K.fromUrl('?c=garbage').broken, true);
  assert.equal(K.fromUrl('?c=%E0%A4%A'), null);
  assert.equal(K.fromUrl('?c=' + code + '&a=1.1.!!!!').ans, undefined);
});
