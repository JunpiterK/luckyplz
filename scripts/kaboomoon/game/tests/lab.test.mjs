/* 시험판 규칙 시험: node scripts/kaboomoon/game/tests/lab.test.mjs [묶음 same|vol|cls|one|edge|all] [판수]
   same — 시험판 손잡이를 안 쓰는 판(본판·방)이 손잡이를 넣기 전(HEAD)의 규칙과 사건 하나까지 같은가
          (HEAD 규칙은 KBM_OLD 로 주거나, 없으면 git show HEAD:… 로 꺼낸다 — 시험판을 커밋한 뒤에는 그 커밋의 앞 커밋을 KBM_REF 로 준다)
   vol  — 한꺼번에 쏘기: 박자에만 나간다 · 한 박자에 폴짝 한 번 · 화면 세계가 판정과 같다
   cls  — 중포 손잡이가 실제로 듣는다
   one  — 달 하나: 카드가 안 나오고, 반 넘게 파이면 같은 달이 새로 돋는다(날던 포탄·대포는 그대로)
   edge — 무른 조준 · 중포가 뛴 박자 · 박자를 넘는 순간의 폴짝 */
import { createRequire } from 'node:module'; import assert from 'node:assert'; import { execFileSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const req = createRequire(import.meta.url), R = req('../src/10-rules.js'), HZ = R.HZ;
const WHAT = process.argv[2] || 'all', N = +process.argv[3] || 6;
const seats = (n, o = {}) => Array.from({ length: n }, (_, i) => Object.assign({ bot: 1, lv: (i + (o.lv || 0)) % 4, team: o.teams ? i % 2 : -1 }, o.cl ? { cl: o.cl[i % o.cl.length] } : {}));
const ORD = [['full', 'star', 'jelly'], ['heart', 'iron', 'cookie'], ['square', 'gear', 'light'], ['gift', 'star', 'iron']];

/* 판 하나를 끝까지: 사건을 모두 모은다. hand(A, now) 는 사람 흉내(없으면 로봇만) */
function run(K, cfg, seed, hand) {
  const A = new K.Auth(cfg, seed), ev = []; let c = A.k;
  while (!A.over && c < (cfg.dur + 30) * HZ) { c += 2; A.think(3); if (hand) hand(A, c); A.advance(c); for (const e of A.take()) ev.push(e); }
  return { A, ev };
}

function same() {
  let old = process.env.KBM_OLD;
  if (!old) { old = path.join(os.tmpdir(), 'kbm_rules_ref_' + process.pid + '.js'); fs.writeFileSync(old, execFileSync('git', ['show', (process.env.KBM_REF || 'HEAD') + ':scripts/kaboomoon/game/src/10-rules.js'], { maxBuffer: 1 << 26 })); }
  const O = req(old); let n = 0, evs = 0;
  for (let g = 0; g < N; g++) for (const [pn, teams] of [[4, 0], [3, 0], [8, 0], [12, 0], [6, 1], [2, 0]]) {
    const cfg = () => ({ v: 3, tune: g % 2 ? 0 : -1, seats: seats(pn, { teams, lv: g }).map((s, i) => (i === 0 && g % 3 === 0 ? Object.assign(s, { nw: 2 }) : s)), order: ORD[g % 4], dur: 100, seed: 1000 + g * 17 + pn, wait: 3 });
    /* 사람 흉내 하나: 정해진 박자로 쏘고 뛴다(두 규칙에 똑같이) */
    const hand = () => { const r = R.rng(g * 7 + pn); let at = 2 * HZ, hp = 5 * HZ, cnt = 1; return (A, c) => { const u = A.units[0]; if (A.calm) { if (u.cn < A.oi && A.k - A.calmK > HZ) A.pick(0, u.cn, 1); return; } if (A.k >= at) { A.fire(0, { a: 20 + r() * 140, p: 0.2 + r() * 0.8, k: A.k, n: cnt++ }); at = A.k + (1.2 + r()) * HZ; } if (A.k >= hp) { A.hopTo(0, r() < 0.5 ? -1 : 1, cnt++); hp = A.k + (1 + 3 * r()) * HZ; } }; };
    const a = run(R, cfg(), 77 + g, g % 2 ? hand() : null), b = run(O, cfg(), 77 + g, g % 2 ? hand() : null);
    assert.equal(a.ev.length, b.ev.length, `사건 수가 다르다 g${g} n${pn}`); const ja = JSON.stringify(a.ev), jb = JSON.stringify(b.ev);
    if (ja !== jb) { let i = 0; while (JSON.stringify(a.ev[i]) === JSON.stringify(b.ev[i])) i++; assert.fail(`사건이 다르다 g${g} n${pn} #${i}: ${JSON.stringify(a.ev[i]).slice(0, 200)} ≠ ${JSON.stringify(b.ev[i]).slice(0, 200)}`); }
    assert.deepEqual(JSON.stringify(a.A.snap()), JSON.stringify(b.A.snap()), '끝 사진이 다르다'); n++; evs += a.ev.length;
  }
  console.log(`same: ${n}판 · 사건 ${evs}개가 손잡이를 넣기 전과 한 글자도 다르지 않다`);
}

function vol() {
  let n = 0, shots = 0, lateN = 0, beats = 0, hops = 0;
  for (let g = 0; g < N; g++) for (const pn of [4, 8, 12, 2]) for (const vb of [5, 4]) {
    const cfg = { v: 3, lab: 1, one: 1, vb, tune: -1, seats: seats(pn, { lv: g, cl: g % 2 ? [0, 1] : [0] }), order: ['star'], dur: 100, seed: 500 + g * 13 + pn, wait: 3 }, P = vb * HZ;
    const A = new R.Auth(cfg, 31 + g), V = new R.View(cfg), wire = [], rnd = R.rng(g + 3); let c = A.k; const hopAt = {}, fired = {}, all = [];
    while (!A.over && c < 140 * HZ) {
      c += 2; A.think(3);
      /* 사람 흉내(자리 0): 가끔 조준을 바꾸고, 아무 때나 폴짝을 눌러 본다 */
      if (rnd() < 0.02) A.lock(0, { a: 20 + rnd() * 140, p: 0.2 + rnd() * 0.8 }); if (rnd() < 0.05) A.hopTo(0, rnd() < 0.5 ? -1 : 1, 0);
      A.advance(c); const ev = A.take(); if (ev.length) wire.push({ at: c + 6 + rnd() * 14, ev }); for (const e of ev) all.push(e);
      while (wire.length && wire[0].at <= c) V.push(wire.shift().ev); V.follow(c - 24); V.sweep();
    }
    while (wire.length) V.push(wire.shift().ev); V.follow(c + 300);
    const last = Math.floor((100 * HZ - R.VB.tail) / P) * P;
    for (const e of all) {
      if (e[0] === 'w') { beats++; assert.equal(e[1] % P, 0, '박자가 제 걸음이 아니다'); assert.ok(e[1] >= P && e[1] <= last); }
      if (e[0] === 's' && !e[11] && e[9] === 0 && e[4] !== 'hop') {      /* 대포가 쏜 것(위성·비·쪼개진 것 빼고) */
        const k = e[1], b = Math.floor(k / P) * P, key = e[3] + ':' + b; assert.ok(b >= P && b <= last, `박자 밖에서 나갔다 k=${k}`); assert.ok(k - b <= R.VB.late, `박자에서 너무 늦게 나갔다 ${k - b}`);
        if (e[4] === 'ball' || true) { fired[key] = (fired[key] || 0) + 1; } shots++; if (k > b) lateN++;
      }
      if (e[0] === 'h') { const iv = Math.max(0, Math.floor(e[1] / P)) > last / P ? 'end' : Math.max(0, Math.floor(e[1] / P)), key = e[2] + ':' + iv; hopAt[key] = (hopAt[key] || 0) + 1; hops++; }
    }
    for (const k in hopAt) assert.equal(hopAt[k], 1, `한 박자에 두 번 뛰었다 ${k}`);
    /* 쌍발 카드가 없으니(달 하나 = 카드 없음) 한 박자에 한 자리 한 발, 아이템 세 갈래(tri)만 여러 발 */
    assert.deepEqual(V.units.map(u => u.score), A.units.map(u => u.score), '화면 세계의 점수가 다르다'); assert.ok(Math.abs(V.moon.left - A.moon.left) < 3, '달이 다르다');
    assert.ok(all.every(e => e[0] !== 'o' && e[0] !== 'c'), '달 하나인데 카드가 나왔다'); n++;
  }
  console.log(`vol: ${n}판 · 박자 ${beats} · 발사 ${shots}(늦게 ${lateN}) · 폴짝 ${hops} — 박자 밖 발사 0 · 한 박자 두 번 폴짝 0 · 화면 = 판정`);
}

function cls() {
  /* 같은 자리·같은 조준으로 균형포와 중포를 쏴 본다 */
  const mk = cl => { const cfg = { v: 3, lab: 1, one: 1, tune: -1, seats: [{ bot: 0, team: -1, cl }, { bot: 0, team: -1, cl: 0 }, { bot: 0, team: -1, cl: 1 }, { bot: 0, team: -1 }], order: ['full'], dur: 100, seed: 5 }; const A = new R.Auth(cfg, 9); A.advance(10); return A; };
  const A0 = mk(0), A1 = mk(1), u0 = A0.units[0], u1 = A1.units[0];
  assert.equal(u0.rlt, R.RELOAD); assert.equal(u1.rlt, Math.round(1.7 * HZ), '중포 장전 1.7초'); assert.ok(Math.abs(A1.hopArc(u1) / A0.hopArc(u0) - 0.6) < 1e-9, '중포 폴짝 0.6배');
  assert.ok(Math.abs(Math.hypot(...A1.body(u1).map((v, i) => v - [u1.x, u1.y][i])) / Math.hypot(...A0.body(u0).map((v, i) => v - [u0.x, u0.y][i])) - 1.2) < 1e-9, '중포 몸 1.2배');
  /* 터짐: 같은 자리에서 터뜨려 파인 크기와 곁 점수를 본다 */
  const boom = (A, seat, x, y) => { const s = A.mk(seat, 'ball', x, y, 0, 0, A.k); s.id = A.id++; A.shots.push(s); A.explode(s, null); return A.take().filter(e => e[0] === 'b').pop(); };
  const v = A0.units[3], [bx, by] = A0.body(v), r = Math.hypot(bx, by), at = (A, d) => [bx + (-by / r) * d, by + (bx / r) * d];
  const b0 = boom(A0, 0, ...at(A0, 95)), b1 = boom(A1, 0, ...at(A1, 95));
  assert.ok(Math.abs(b1[6] / b0[6] - 1.35) < 0.01, `중포 파임 1.35배 (${b0[6]} → ${b1[6]})`);
  const g0 = (b0[9].find(h => h[0] === 3) || [])[3] || 0, g1 = (b1[9].find(h => h[0] === 3) || [])[3] || 0; assert.equal(g0, 1, '균형포: 멀리 스치면 1점'); assert.equal(g1, 2, '중포: 스쳐도 2점');
  /* 밀려남: 중포(자리 2)는 같은 폭발에 덜 밀린다 */
  const A = mk(0), a = A.units[1], b = A.units[2], hit = u => { const [x, y] = A.body(u), e = boom(A, 0, x + 1, y + 1), h = e[9].find(q => q[0] === u.i); return Math.hypot(h[1], h[2]); };
  const va = hit(a), vb2 = hit(b); assert.ok(Math.abs(vb2 / va - 0.75) < 0.05, `중포는 덜 밀린다 (${va.toFixed(0)} → ${vb2.toFixed(0)})`);
  console.log(`cls: 장전 ${u0.rlt}→${u1.rlt}걸음 · 폴짝 ×0.6 · 몸 ×1.2 · 파임 ${b0[6]}→${b1[6]} · 곁 점수 ${g0}→${g1} · 밀림 ${va.toFixed(0)}→${vb2.toFixed(0)}`);
}

function one() {
  /* 달 하나: 카드가 없다 · 반 넘게 파이면 같은 달이 새로 돋는다(어느 방식·박자에서든 너무 파이기 전에) · 그 순간 날던 대포가 옆으로 튀지 않고 날던 포탄이 남는다 · 화면 세계 = 판정 */
  let n = 0, moons = 0, kept = 0, cut = 0, flew = 0, fresh = 0, crown = 0; const worst = {}, per = {};
  for (let g = 0; g < N; g++) for (const [pn, vb] of [[4, 0], [8, 0], [12, 0], [4, 5], [12, 5], [8, 4], [8, 3]]) {
    const cfg = { v: 3, lab: 1, one: 1, tune: -1, seats: seats(pn, { lv: g, cl: [0, 1] }), order: ['star'], dur: 100, seed: 900 + g + pn, wait: 3 }; if (vb) cfg.vb = vb;
    const A = new R.Auth(cfg, 12 + g), V = new R.View(cfg), wire = [], rnd = R.rng(g + 5), ev = []; let c = A.k, mx = 0;
    const nm = A.newMoon.bind(A); A.newMoon = (mi, soft) => {
      const fly = A.units.filter(u => !u.gone && u.st === 'fly').map(u => [u, Math.atan2(u.x, -u.y)]), before = A.shots.slice(), mags = A.mags.length, young = before.filter(q => A.k - q.k0 < 0.5 * HZ && A.moon.full(q.x, q.y)).length; nm(mi, soft); fresh += young;
      for (const [u, th] of fly) { flew++; assert.ok(Math.abs(R.wrap(Math.atan2(u.x, -u.y) - th)) < 0.02, '날던 대포가 옆으로 튀었다'); }
      kept += A.shots.length; cut += before.length - A.shots.length; assert.equal(A.mags.length, mags, '기다리던 자석탄이 사라졌다'); for (const q of A.shots) assert.ok(!A.moon.solid(q.x, q.y), '새 땅에 묻힌 포탄이 남았다');
      assert.deepEqual(A.shots, before.filter(q => !A.moon.solid(q.x, q.y)), '날던 포탄이 사라졌다'); for (const q of A.shots) if (q.fate) { const f = A.plan(q, 9 * HZ); assert.deepEqual(q.fate, { k: f.s.k, x: f.s.x, y: f.s.y, h: f.h.k, u: f.h.u ? f.h.u.i : -1 }, '떨어질 자리가 옛 땅 그대로다'); }
    };
    while (!A.over && c < 140 * HZ) {
      c += 2; A.think(3); A.advance(c); const out = A.take(); if (out.length) wire.push({ at: c + 6 + rnd() * 14, ev: out }); for (const e of out) ev.push(e);
      while (wire.length && wire[0].at <= c) V.push(wire.shift().ev); V.follow(c - 24); V.sweep(); if (A.k > 12 * HZ && A.k < A.end - 9 * HZ) mx = Math.max(mx, A.moon.eaten());
      if (A.kingSeat >= 0) { crown++; assert.equal(A.units[A.kingSeat].score, Math.max(...A.units.map(u => u.score)), '왕관이 1등이 아닌 대포에 있다'); }      /* 시험판: 왕관은 앞서면 바로 옮겨 간다(본판은 2점 차) */
    }
    while (wire.length) V.push(wire.shift().ev); V.follow(c + 300); assert.equal(V.kingSeat, A.kingSeat, '화면 세계의 왕관이 다르다');
    assert.ok(A.over, '판이 안 끝났다'); assert.ok(ev.every(e => e[0] !== 'o' && e[0] !== 'c' && e[0] !== 't'), '카드·쉬는 시간이 나왔다'); const m = ev.filter(e => e[0] === 'm');
    for (const e of m) assert.equal(A.cfg.order[e[2] % 1], 'star'); moons += m.length; n++; const key = vb ? 'vb' + vb : 'rt'; worst[key] = Math.max(worst[key] || 0, mx); per[key] = (per[key] || 0) + m.length;
    assert.ok(Math.abs(A.end - 100 * HZ) < 1, '판 길이가 달라졌다'); assert.ok(mx < 0.8, `달이 너무 파였다 ${key} n${pn}: ${mx.toFixed(2)}`);
    assert.deepEqual(V.units.map(u => u.score), A.units.map(u => u.score), '화면 세계의 점수가 다르다'); assert.ok(Math.abs(V.moon.left - A.moon.left) < 3, '달이 다르다');
  }
  assert.ok(kept > 0, '날던 포탄이 하나도 안 남았다'); assert.ok(flew > 0, '날던 대포가 한 번도 없었다'); assert.ok(cut <= kept * 0.08, `묻혀 사라진 포탄이 너무 많다 ${cut}/${kept}`); assert.ok(fresh <= 2, `방금 쏜 포탄이 묻혔다 ${fresh}`);
  for (const k of ['rt', 'vb5', 'vb4', 'vb3']) assert.ok(per[k] > 0, k + ': 달이 한 번도 새로 돋지 않았다'); assert.ok(crown > 0, '왕관이 한 번도 안 나왔다');
  console.log(`one: ${n}판 · 달이 새로 돋은 횟수 ${moons}(판마다 ${(moons / n).toFixed(1)}) · 가장 많이 파인 때 ${Object.keys(worst).map(k => k + ' ' + worst[k].toFixed(2)).join(' · ')} · 그때 날던 대포 ${flew}(옆으로 튄 것 0) · 남은 포탄 ${kept} 묻힌 포탄 ${cut}(방금 쏜 것 ${fresh}) · 왕관은 늘 1등에 · 카드 0`);
}

function edge() {
  /* 검토에서 나온 모서리: 잠금을 무르면 안 나간다 · 중포가 뛴 박자는 조준을 늦게 잠가도 쉰다 · 박자를 넘는 순간 뛴 폴짝도 화면 세계가 판정과 같은 값을 갖는다 */
  const mk = cl => ({ v: 3, lab: 1, one: 1, vb: 5, tune: -1, seats: [{ bot: 0, team: -1, cl }, { bot: 0, team: -1 }], order: ['star'], dur: 100, seed: 7, wait: 3 });
  const go = (A, to, V) => { const got = []; let c = A.k; while (c < to) { c += 1; A.advance(c); const ev = A.take(); if (V) { V.push(ev); V.follow(c - 3); } for (const e of ev) if ((e[0] === 's' && e[3] === 0) || (e[0] === 'n' && e[2] === 0)) got.push(e[0] + e[1]); } return got; };
  { const A = new R.Auth(mk(0), 3); go(A, 100); assert.ok(A.lock(0, { a: 60, p: 0.6 })); assert.ok(A.lock(0, null)); assert.deepEqual(go(A, 700), [], '무른 조준이 나갔다'); A.lock(0, { a: 60, p: 0.6 }); assert.deepEqual(go(A, 1300), ['s1200'], '다시 잠근 조준은 다음 박자에 나간다'); }
  { const A = new R.Auth(mk(1), 3); go(A, 480); assert.ok(A.hopTo(0, 1, 0), '중포 폴짝'); go(A, 630); A.lock(0, { a: 60, p: 0.6 }); assert.deepEqual(go(A, 1100), [], '중포가 뛴 박자에 늦게 잠가서 나갔다'); assert.deepEqual(go(A, 1300), ['s1200'], '다음 박자에는 나간다'); }
  { const A = new R.Auth(mk(1), 3); go(A, 300); A.lock(0, { a: 60, p: 0.6 }); go(A, 480); A.hopTo(0, 1, 0); assert.deepEqual(go(A, 700), ['n600'], '중포가 뛴 박자: 쉰다고 알린다'); }
  for (const cl of [0, 1]) for (const lag of [3, 40]) {      /* 화면 세계는 lag 걸음 늦다: 화면이 박자 직전일 때 누른 폴짝 */
    const cfg = mk(cl), A = new R.Auth(cfg, 3), V = new R.View(cfg); let c = A.k; const tick = to => { while (c < to) { c++; A.advance(c); V.push(A.take()); V.follow(c - lag); } };
    tick(602); const me = V.units[0], au = A.units[0]; assert.ok(V.k < 600 && A.k >= 600, '화면은 박자 앞, 판정은 박자 뒤');
    me.hop = { k0: V.k, a: me.th, b: R.wrap(me.th + V.hopArc(me)) }; me.hc = V.hcOf(me, V.k); me.hb = V.vn; me.hn = 5; assert.ok(A.hopTo(0, 1, 5)); me.hc = au.hc; me.hb = au.hb;      /* 40-match 의 hop() 과 같은 순서 */
    tick(760); assert.equal(me.hc, au.hc, '폴짝 쉬는 때가 다르다'); assert.equal(me.hb, au.hb, '뛴 박자가 다르다'); assert.equal(A.hopTo(0, 1, 6), false, '한 박자에 두 번은 안 된다'); assert.ok(V.k < me.hc, '화면도 두 번째 폴짝을 막는다');
    /* 확인 사건만으로도(먼저 맞춰 두지 않아도) 같아진다 */
    const B = new R.Auth(cfg, 3), W = new R.View(cfg); let d = B.k; const tk = to => { while (d < to) { d++; B.advance(d); W.push(B.take()); W.follow(d - lag); } }; tk(602); const m2 = W.units[0];
    m2.hop = { k0: W.k, a: m2.th, b: R.wrap(m2.th + W.hopArc(m2)) }; m2.hc = W.hcOf(m2, W.k); m2.hb = W.vn; m2.hn = 5; B.hopTo(0, 1, 5); tk(760); assert.equal(m2.hc, B.units[0].hc, '확인 뒤에도 폴짝 쉬는 때가 다르다'); assert.equal(m2.hb, B.units[0].hb, '확인 뒤에도 뛴 박자가 다르다');
  }
  { const A = new R.Auth(mk(0), 3); go(A, 612); A.lock(0, { a: 60, p: 0.15 }, 1); assert.deepEqual(go(A, 640), [], '조준 없이 지나간 박자 뒤: 당기는 중인 조준이 저절로 나갔다'); A.lock(0, { a: 60, p: 0.9 }, 1); assert.deepEqual(go(A, 655), [], '당기는 중'); A.lock(0, { a: 60, p: 0.9 }); assert.deepEqual(go(A, 668), ['s656'], '손을 떼면(0.6초 안) 바로 나간다'); }
  { const A = new R.Auth(mk(0), 3); go(A, 500); A.lock(0, { a: 60, p: 0.6 }, 1); assert.deepEqual(go(A, 700), ['s600'], '박자 때 당기고 있던 조준은 그 박자에 나간다'); }
  { const A = new R.Auth(mk(0), 3); go(A, 612); A.lock(0, { a: 60, p: 0.6 }, 1); assert.deepEqual(go(A, 1100), [], '늦은 0.6초가 지나면 이번 박자는 쉰다'); assert.deepEqual(go(A, 1300), ['s1200'], '당기는 중이던 조준도 다음 박자에는 나간다'); }
  console.log('edge: 무른 조준은 안 나간다 · 조준 없이 지나간 박자 뒤에는 손을 떼야 나간다 · 중포가 뛴 박자는 늦게 잠가도 쉰다 · 박자를 넘는 순간의 폴짝도 화면 = 판정');
}
const T = { same, vol, cls, one, edge }; for (const k of WHAT === 'all' ? Object.keys(T) : [WHAT]) T[k]();
