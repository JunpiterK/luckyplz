/* 그룹 미스터리 — 규칙 시험. 실행: node --test scripts/mystery/tests/rules.test.mjs
   384 판(시나리오 8 × 배치 24 × 숨김 2) 전수 열거 + 전 답안 채점 + 벌칙·순위 가장자리 + 추첨 균등성. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { load, coreRng, enumerate, t, len } from './_env.mjs';

const { R, cd, geom, strings } = load();
const ALL = enumerate(R, cd);
const IDS = cd.cast.map(p => p.id);
const SLOTS = cd.slots.map(s => s.id);
const BINS = Object.keys(cd.bins);
const other = (K) => BINS.find(b => b !== K);
const sorted = a => a.slice().sort();

/* ── 난수 ── */
test('rules 의 난수는 core rng 와 같은 수열', () => {
  const core = coreRng();
  for (const seed of [0, 1, 7, 12345, 0xFFFFFFFF, 2 ** 40 + 5]) {
    const a = R.rng.mulberry32(seed), b = core.mulberry32(seed);
    for (let i = 0; i < 20; i++) assert.equal(a(), b());
    for (const x of [165, 90, 51, 119, 153]) { const s1 = R.rng.stream(seed, x), s2 = core.stream(seed, x); for (let i = 0; i < 5; i++) assert.equal(s1(), s2()); }
    assert.deepEqual(R.rng.shuffle(R.rng.mulberry32(seed), IDS), core.shuffle(core.mulberry32(seed), IDS));
  }
  assert.equal(R.rng.hash('abc'), core.hash('abc'));
});

/* ── 전수 열거: 8 × 24 × 2 ── */
test('열거 384 판: 시나리오 8 · 배치 24 · 숨김 2', () => {
  assert.equal(ALL.length, 384);
  assert.equal(new Set(ALL.map(r => r.c + '>' + r.l)).size, 8);
  assert.equal(new Set(ALL.map(r => r.perm.q1 + r.perm.q2 + r.perm.q3 + r.perm.q4)).size, 24);
  assert.equal(new Set(ALL.map(r => r.hide)).size, 2);
  assert.equal(new Set(ALL.map(r => r.c + r.l + R.rng.hash(JSON.stringify(r.perm)) + r.hide)).size, 384);
});

test('모든 판: 거짓은 정확히 둘이고 그것은 범인과 무고한 거짓말쟁이', () => {
  for (const r of ALL) {
    const liars = IDS.filter(p => !R.truthOf(r, p));
    assert.deepEqual(sorted(liars), sorted([r.c, r.l]), JSON.stringify(r));
    /* truthOf 는 시야 판정의 다른 표현일 뿐이다 */
    for (const p of IDS) assert.equal(R.truthOf(r, p), !R.sight(r, r.slotOf[p], r.bin[p]).blocked);
    assert.notEqual(r.cls[r.c], r.cls[r.l], 'l 은 반대 체격');
    assert.equal(r.K, r.cls[r.c]);
    assert.equal(r.cls[r.uK], r.K); assert.notEqual(r.uK, r.c);
    assert.equal(r.cls[r.uL], r.cls[r.l]); assert.notEqual(r.uL, r.l);
    assert.equal(new Set([r.c, r.l, r.uK, r.uL]).size, 4);
  }
});

test('모든 판: 어느 한 축만으로는 용의자가 둘 남고, 두 축을 겹쳐야 범인 하나', () => {
  for (const r of ALL) {
    const byK = IDS.filter(p => r.cls[p] === r.K);                // 토비 사진(체격)만 아는 사람의 후보
    const byLie = IDS.filter(p => !R.truthOf(r, p));              // 말이 거짓인 사람만 아는 사람의 후보
    assert.equal(byK.length, 2); assert.equal(byLie.length, 2);
    assert.deepEqual(sorted(byK), sorted([r.c, r.uK]));
    assert.deepEqual(byK.filter(p => byLie.includes(p)), [r.c]);
  }
});

test('가림막: 한 자리는 한 체격만 막고, 작은 쪽·큰 쪽 가림막이 항상 둘씩', () => {
  for (const r of ALL) {
    const vs = SLOTS.map(s => R.variantAt(r, s));
    assert.equal(vs.filter(v => v === 'L').length, 2); assert.equal(vs.filter(v => v === 'U').length, 2);
    for (const s of SLOTS) {
      const sb = BINS.map(b => R.sight(r, s, b).blocked);
      assert.equal(sb.filter(Boolean).length, 1, '한 자리는 한 체격만 막는다');
      assert.equal(R.variantAt(r, s), r.variants[s]);
    }
    /* L 은 S 를, U 는 T 를 막는다 */
    for (const s of SLOTS) { const v = r.variants[s]; assert.equal(R.sight(r, s, v === 'L' ? 'S' : 'T').blocked, true); assert.equal(R.sight(r, s, v === 'L' ? 'T' : 'S').blocked, false); }
  }
});

test('CASE01 §3.3 시나리오 표 s1~s8 과 일치', () => {
  const rows = [['hale', 'hannah', 'T', 'oscar', 'maya'], ['hale', 'maya', 'T', 'oscar', 'hannah'], ['oscar', 'hannah', 'T', 'hale', 'maya'], ['oscar', 'maya', 'T', 'hale', 'hannah'],
    ['hannah', 'hale', 'S', 'maya', 'oscar'], ['hannah', 'oscar', 'S', 'maya', 'hale'], ['maya', 'hale', 'S', 'hannah', 'oscar'], ['maya', 'oscar', 'S', 'hannah', 'hale']];
  for (const [c, l, K, uK, uL] of rows) {
    const rs = ALL.filter(r => r.c === c && r.l === l);
    assert.equal(rs.length, 48);
    for (const r of rs) {
      assert.equal(r.K, K); assert.equal(r.uK, uK); assert.equal(r.uL, uL);
      /* 표의 '자리' 열: K=T 면 c·uL 는 U, l·uK 는 L / K=S 면 반대 */
      const v = p => R.variantAt(r, r.slotOf[p]);
      const kBlock = K === 'T' ? 'U' : 'L', nBlock = K === 'T' ? 'L' : 'U';
      assert.equal(v(c), kBlock); assert.equal(v(uL), kBlock); assert.equal(v(l), nBlock); assert.equal(v(uK), nBlock);
    }
  }
});

test('가림막 배치(관측값)만으로는 범인도 체격도 정해지지 않는다 — 개수 세기 증명', () => {
  const key = r => SLOTS.map(s => r.variants[s]).join('');
  const groups = new Map();
  for (const r of ALL) { const k = key(r); if (!groups.has(k)) groups.set(k, { K: new Set(), c: new Set(), l: new Set(), n: 0 }); const g = groups.get(k); g.K.add(r.K); g.c.add(r.c); g.l.add(r.l); g.n++; }
  assert.equal(groups.size, 6, '2 L + 2 U 배치는 C(4,2)=6');
  for (const [k, g] of groups) {
    assert.deepEqual(sorted([...g.K]), sorted(BINS), 'layout ' + k + ': 두 체격 모두 남는다');
    assert.ok(g.c.size >= 2, 'layout ' + k + ': 범인 후보 ' + g.c.size);
    assert.equal(g.c.size, 4); assert.equal(g.n, 64);
  }
  /* 누가 어디 서는지(말에서 보이는 것)까지 알아도: (배치 + 가림막 모양) 마다 정확히 범인 둘·체격 둘이 남는다 */
  const g2 = new Map();
  for (const r of ALL) { const k = IDS.map(p => r.slotOf[p]).join() + '/' + key(r); if (!g2.has(k)) g2.set(k, { K: new Set(), c: new Set() }); g2.get(k).K.add(r.K); g2.get(k).c.add(r.c); }
  for (const [k, g] of g2) { assert.equal(g.K.size, 2, k); assert.ok(g.c.size >= 2, k); }
  /* 숨김은 범인과 독립: 같은 (c,l,배치) 에서 두 값이 모두 있다 */
  for (const c of IDS) assert.equal(new Set(ALL.filter(r => r.c === c).map(r => r.hide)).size, 2);
});

test('가림막 배치와 숨김 곳은 서로 독립이고, 가림막 배치는 체격과도 독립이다', () => {
  const key = r => SLOTS.map(s => r.variants[s]).join('');
  const n = {};
  for (const r of ALL) { const k = key(r) + r.hide; n[k] = (n[k] || 0) + 1; }
  assert.equal(Object.keys(n).length, 12); assert.ok(Object.values(n).every(v => v === 32));
  const m = {};
  for (const r of ALL) { const k = key(r) + r.K; m[k] = (m[k] || 0) + 1; }
  assert.equal(Object.keys(m).length, 12); assert.ok(Object.values(m).every(v => v === 32));
});

test('시야 표: 두 체격 중 한 쪽만 막힌 자리가 네 곳', () => {
  for (const r of ALL.slice(0, 50)) {
    const tb = R.sightTable(r);
    for (const s of SLOTS) { assert.deepEqual(sorted(Object.keys(tb[s])), sorted(BINS)); assert.equal(Object.values(tb[s]).filter(Boolean).length, 1); }
  }
});

/* ── 사건 뽑기 ── */
test('pickCase: 같은 시드는 같은 판, 입력(frozen 데이터)을 바꾸지 않는다', () => {
  const frozen = JSON.parse(JSON.stringify(cd));
  (function f(o) { if (o && typeof o === 'object') { Object.keys(o).forEach(k => f(o[k])); Object.freeze(o); } })(frozen);
  for (const seed of [0, 1, 42, 99999, 4294967295, 4294967296 + 3]) {
    const a = R.pickCase(frozen, seed), b = R.pickCase(cd, seed);
    assert.deepEqual(a, b);
    assert.deepEqual(R.pickCase(cd, seed), a);
    assert.equal(a.seed, seed >>> 0);
  }
  assert.ok(Object.isFrozen(frozen));
});

test('pickCase: 독립 스트림 — 시드의 어느 한 값은 다른 값을 정하지 못한다', () => {
  /* c 는 스트림 c 에서만: 같은 c 스트림을 쓰도록 만든 시드 쌍에서 나머지가 다르면 독립이다 */
  const base = cd.streams;
  assert.equal(new Set(Object.values(base)).size, 5);
  const draw = s => R.pickCase(cd, s);
  /* 같은 c 가 나온 시드들에서 hide·배치는 고루 퍼진다 */
  const byC = {};
  for (let s = 0; s < 40000; s++) { const r = draw(s); const k = r.c; (byC[k] = byC[k] || { hide: {}, slotQ1: {} }); byC[k].hide[r.hide] = (byC[k].hide[r.hide] || 0) + 1; byC[k].slotQ1[r.perm.q1] = (byC[k].slotQ1[r.perm.q1] || 0) + 1; }
  for (const c of IDS) { const h = Object.values(byC[c].hide); assert.equal(h.length, 2); assert.ok(Math.abs(h[0] - h[1]) < 0.06 * (h[0] + h[1])); assert.equal(Object.keys(byC[c].slotQ1).length, 4); }
});

function chi2(counts, expected) { let x = 0; for (const c of counts) x += (c - expected) * (c - expected) / expected; return x; }
function assertUniform(map, nBins, N, label) {
  const keys = Object.keys(map); assert.equal(keys.length, nBins, label + ' 칸 수');
  const x = chi2(Object.values(map), N / nBins), df = nBins - 1;
  assert.ok(x < df + 6 * Math.sqrt(2 * df), `${label}: χ²=${x.toFixed(1)} (df ${df}) — 균등하지 않다`);
}
test('추첨은 시드 12만 개에서 균등하다 (c · 시나리오 · 배치 · 숨김 · 보기 순서 · 결합)', () => {
  const N = 120000, m = { c: {}, sc: {}, perm: {}, hide: {}, how0: {}, ch: {}, cp: {}, sh: {}, ans: {} };
  const inc = (o, k) => { o[k] = (o[k] || 0) + 1; };
  for (let s = 0; s < N; s++) {
    const r = R.pickCase(cd, s * 2654435761 % 4294967296 + (s & 3));
    inc(m.c, r.c); inc(m.sc, r.c + r.l); inc(m.perm, r.perm.q1 + r.perm.q2 + r.perm.q3); inc(m.hide, r.hide); inc(m.how0, r.howOrder[0]);
    inc(m.ch, r.c + r.hide); inc(m.cp, r.c + r.slotOf[r.c]); inc(m.sh, r.c + r.l + r.hide); inc(m.ans, r.howOrder.indexOf(cd.how.answer));
  }
  assertUniform(m.c, 4, N, 'c'); assertUniform(m.sc, 8, N, '(c,l)'); assertUniform(m.perm, 24, N, '배치'); assertUniform(m.hide, 2, N, '숨김');
  assertUniform(m.how0, 4, N, '첫 보기'); assertUniform(m.ch, 8, N, '(c,숨김)'); assertUniform(m.cp, 16, N, '(c, c 의 자리)'); assertUniform(m.sh, 16, N, '(시나리오,숨김)');
  assertUniform(m.ans, 4, N, '정답 보기 위치');
});

test('순차 시드 0..N 도 균등하다 (솔로·?seed= 고정 시드)', () => {
  const N = 96000, m = { sc: {}, perm: {} };
  for (let s = 0; s < N; s++) { const r = R.pickCase(cd, s); m.sc[r.c + r.l] = (m.sc[r.c + r.l] || 0) + 1; m.perm[JSON.stringify(r.perm)] = (m.perm[JSON.stringify(r.perm)] || 0) + 1; }
  assertUniform(m.sc, 8, N, '(c,l)'); assertUniform(m.perm, 24, N, '배치');
});

test('연습 판은 고정이다 (마야 · 오스카 · 헤일 q2 · 숨김 망원경, 변형 L L U U)', () => {
  for (const seed of [0, 5, 999]) {
    const r = R.pickCase(cd, seed, { practice: true });
    assert.equal(r.practice, true); assert.equal(r.c, 'maya'); assert.equal(r.l, 'oscar'); assert.equal(r.hide, 'scope');
    assert.deepEqual(r.perm, { q1: 'maya', q2: 'hale', q3: 'oscar', q4: 'hannah' });
    assert.deepEqual(SLOTS.map(s => r.variants[s]), ['L', 'L', 'U', 'U']);
    /* 튜토리얼 대상 헤일(큰 눈)의 q2 말은 참, 작은 눈으로 보면 가린다 */
    assert.equal(R.truthOf(r, 'hale'), true); assert.equal(R.sight(r, 'q2', 'S').blocked, true);
  }
});

/* ── 사진 · 증거 ── */
const startView = (spot, bin) => { const g = Object.values(geom.pano).find(p => p.spot === spot && p.bin === bin); return { spot, bin, yaw: g.start.yaw, pitch: g.targets[Object.keys(g.targets)[0]].pitch }; };

test('frame: 결과 낱말이 없다 — 판이 달라도 같은 시야는 같은 답', () => {
  for (const s of cd.slots) for (const b of BINS) {
    const v = startView(s.spot, b);
    const outs = new Set(ALL.filter((_, i) => i % 7 === 0).map(r => JSON.stringify(R.frame(r, v, geom))));
    assert.equal(outs.size, 1);
    const o = R.frame(ALL[0], v, geom);
    assert.deepEqual(Object.keys(o).sort(), ['inFrame', 'target']);
    assert.equal(o.inFrame, true); assert.equal(o.target, s.id);
    assert.equal(R.frame(ALL[0], { ...v, yaw: v.yaw + 40 }, geom).inFrame, false);
    assert.equal(R.frame(ALL[0], { ...v, yaw: v.yaw + 11 }, geom).inFrame, true);
    assert.equal(R.frame(ALL[0], { ...v, yaw: v.yaw - 13 }, geom).inFrame, false);
    assert.equal(R.frame(ALL[0], { ...v, pitch: v.pitch + 60 }, geom).inFrame, false);
  }
  /* 요 감김: 대상이 ±180 근처여도 */
  const wrap = { spot: cd.slots[0].spot, bin: 'S', yaw: geom.pano[cd.slots[0].panos.S].start.yaw + 360, pitch: 0 };
  assert.equal(R.frame(ALL[0], wrap, geom).inFrame, true);
  const tv = { spot: cd.witness.spot, bin: 'toby', yaw: 14, pitch: 5 };
  assert.equal(R.frame(ALL[0], tv, geom).inFrame, true);
  assert.equal(R.frame(ALL[0], { ...tv, yaw: 200 }, geom).inFrame, false);
  assert.equal(R.frame(ALL[0], { ...tv, yaw: 200, zoom: true }, geom).inFrame, true, '확대 창이 열려 있으면 창이 곧 대상');
  assert.equal(R.frame(ALL[0], { spot: 'tele_eye', bin: 'S', yaw: 0, pitch: 0 }, geom).target, null);
});

function shotAt(spot, eyeOf, bin, extra) { return { spot, eyeOf, ...startView(spot, bin), t: 1234, thumb: 'data:x', ...extra }; }

test('photoMake: 모든 판 × 모든 자리 × 모든 눈 — blocked 는 규칙, 도장은 판과 무관', () => {
  const stampSeen = {};
  for (const r of ALL) {
    for (const s of cd.slots) for (const p of cd.cast) {
      const rec = R.photoMake(r, shotAt(s.spot, p.id, p.bin), geom);
      assert.ok(rec, s.id + p.id);
      assert.equal(rec.id, s.id + ':' + p.bin); assert.equal(rec.kind, 'sight'); assert.equal(rec.slot, s.id); assert.equal(rec.eyeOf, p.id); assert.equal(rec.bin, p.bin);
      assert.equal(rec.blocked, R.sight(r, s.id, p.bin).blocked);
      assert.equal(rec.thumb, 'data:x'); assert.equal(rec.at, 1234);
      const k = JSON.stringify(rec.stamp) + '|' + s.id + p.id; stampSeen[k] = (stampSeen[k] || new Set()).add(JSON.stringify(rec.stamp));
      assert.equal(R.proofOf(rec), rec.blocked ? 'B' : 'plain');
    }
    const tb = R.photoMake(r, { spot: cd.witness.spot, eyeOf: 'toby', yaw: 14, pitch: 5, t: 9, thumb: 't' }, geom);
    assert.equal(tb.id, 'toby'); assert.equal(tb.kind, 'toby'); assert.equal(tb.blocked, null); assert.equal(R.proofOf(tb), 'A');
    /* 한 판에서 가려진 사진은 정확히 4개(8개 중) */
    const blocked = cd.slots.flatMap(s => cd.cast.map(p => R.photoMake(r, shotAt(s.spot, p.id, p.bin), geom))).filter(x => x.blocked);
    assert.equal(new Set(blocked.map(x => x.id)).size, 4);
  }
  for (const v of Object.values(stampSeen)) assert.equal(v.size, 1, '같은 (자리,눈) 의 도장은 판이 달라도 같다');
});

test('photoMake: 프레임 밖 · 엉뚱한 눈 · 모르는 자리 · 대상 불일치는 null', () => {
  const r = ALL[5], s = cd.slots[1];
  assert.equal(R.photoMake(r, shotAt(s.spot, 'hale', 'T', { yaw: 150 }), geom), null);
  assert.equal(R.photoMake(r, shotAt(s.spot, 'detective', 'T'), geom), null);
  assert.equal(R.photoMake(r, shotAt(s.spot, 'toby', 'T'), geom), null);
  assert.equal(R.photoMake(r, { spot: 'tele_eye', eyeOf: 'hale', yaw: 0, pitch: 0, t: 1 }, geom), null);
  assert.equal(R.photoMake(r, shotAt(s.spot, 'hale', 'T', { target: 'q4' }), geom), null);
  assert.equal(R.photoMake(r, { spot: cd.witness.spot, eyeOf: 'hale', yaw: 14, pitch: 5 }, geom), null, '토비 자리에는 토비의 눈뿐');
  assert.equal(R.photoMake(r, { spot: cd.witness.spot, eyeOf: 'toby', yaw: 120, pitch: 5 }, geom), null);
  assert.ok(R.photoMake(r, { spot: cd.witness.spot, eyeOf: 'toby', yaw: 120, pitch: 5, zoom: true }, geom));
  assert.equal(R.photoMake(null, {}, geom), null);
});

test('도장 글에는 결과 낱말이 없고 ko·en 모두 풀린다', () => {
  const bad = { ko: /보임|보이|가림|가려|막힘|막힌|막혀|위쪽|아래/, en: /blocked|hidden|visible|above|below|seen|unseen|can see/i };
  for (const lang of ['ko', 'en']) {
    const T = t(strings, lang);
    for (const s of cd.slots) for (const p of cd.cast) {
      const rec = R.photoMake(ALL[0], shotAt(s.spot, p.id, p.bin), geom);
      const head = R.stampText(rec.stamp, T), line = R.textOf(T, rec.stamp.key + '.l', rec.stamp.vars, 1);
      for (const x of [head, line]) { assert.ok(!/\{/.test(x), x); assert.ok(!bad[lang].test(x), x); }
    }
    const tb = R.photoMake(ALL[0], { spot: cd.witness.spot, eyeOf: 'toby', yaw: 14, pitch: 5 }, geom);
    assert.ok(!bad[lang].test(R.stampText(tb.stamp, T) + T('ev.toby.l')));
  }
});

test('photoPut: 같은 id 교체 · 토비 1장 · 말 사진 상한 4 · 원본 불변', () => {
  const r = ALL[0], mk = (s, p) => R.photoMake(r, shotAt(cd.slots[s].spot, p.id, p.bin), geom);
  const smalls = cd.cast.filter(p => p.bin === 'S'), bigs = cd.cast.filter(p => p.bin === 'T');
  let photos = [];
  let o = R.photoPut(photos, mk(0, smalls[0])); assert.ok(o.added); assert.equal(o.replaced, null); assert.equal(photos.length, 0, '원본 불변'); photos = o.photos;
  o = R.photoPut(photos, mk(0, smalls[1])); assert.ok(o.added); assert.equal(o.replaced, 'q1:S'); assert.equal(o.photos.length, 1); photos = o.photos;
  assert.equal(photos[0].eyeOf, smalls[1].id, '마지막에 쓴 눈이 남는다');
  for (const [i, p] of [[0, bigs[0]], [1, smalls[0]], [1, bigs[0]]]) { o = R.photoPut(photos, mk(i, p)); assert.ok(o.added, i + p.id); photos = o.photos; }
  assert.equal(photos.length, 4);
  o = R.photoPut(photos, mk(2, smalls[0])); assert.equal(o.added, false); assert.equal(o.reason, 'cap'); assert.equal(o.photos.length, 4);
  o = R.photoPut(photos, mk(0, bigs[1])); assert.ok(o.added, '이미 있는 id 는 상한과 상관없이 교체'); assert.equal(o.replaced, 'q1:T'); assert.equal(o.photos.length, 4);
  const tb = R.photoMake(r, { spot: cd.witness.spot, eyeOf: 'toby', yaw: 14, pitch: 5, t: 1 }, geom);
  o = R.photoPut(photos, tb); assert.ok(o.added, '토비 사진은 말 사진 상한과 따로'); photos = o.photos; assert.equal(photos.length, 5);
  o = R.photoPut(photos, { ...tb, at: 5 }); assert.equal(o.replaced, 'toby'); assert.equal(o.photos.length, 5);
});

test('gate: 토비 사진 + 가려진 말 사진이 둘 다 있어야 열린다 (모든 판)', () => {
  assert.deepEqual(R.gate([]), { A: false, B: false, open: false });
  assert.deepEqual(R.gate(undefined), { A: false, B: false, open: false });
  for (const r of ALL) {
    const tb = R.photoMake(r, { spot: cd.witness.spot, eyeOf: 'toby', yaw: 14, pitch: 5 }, geom);
    const sights = cd.slots.flatMap(s => cd.cast.map(p => R.photoMake(r, shotAt(s.spot, p.id, p.bin), geom)));
    const vis = sights.filter(x => !x.blocked), blk = sights.filter(x => x.blocked);
    assert.deepEqual(R.gate([tb]), { A: true, B: false, open: false });
    assert.deepEqual(R.gate(vis), { A: false, B: false, open: false });
    assert.deepEqual(R.gate([tb, ...vis]), { A: true, B: false, open: false }, '보이는 사진만으로는 못 연다');
    assert.deepEqual(R.gate(blk), { A: false, B: true, open: false }, '말 사진만으로는 못 연다 — 이름만 외치기 불가');
    assert.deepEqual(R.gate([tb, blk[0]]), { A: true, B: true, open: true });
  }
});

test('photoOptions: 내 사진만, 판 정보로 걸러 알려 주지 않는다', () => {
  const r = ALL[0], tb = R.photoMake(r, { spot: cd.witness.spot, eyeOf: 'toby', yaw: 14, pitch: 5 }, geom);
  const s = cd.slots.map(x => R.photoMake(r, shotAt(x.spot, 'hale', 'T'), geom));
  const o = R.photoOptions([s[0], tb, s[1]], 'hale');
  assert.deepEqual(o.A.map(p => p.id), ['toby']); assert.deepEqual(o.B.map(p => p.id), ['q1:T', 'q2:T']);
  assert.deepEqual(R.photoOptions([s[0], tb, s[1]], 'maya'), o);
  assert.deepEqual(R.photoOptions([], null), { A: [], B: [] });
});

/* ── 채점: 384 판 × 전 답안 ── */
function seedsFor() {
  const want = new Map(ALL.map(r => [JSON.stringify([r.c, r.l, IDS.map(p => r.slotOf[p]), r.hide]), null]));
  let left = want.size;
  for (let s = 0; left && s < 200000; s++) { const r = R.pickCase(cd, s), k = JSON.stringify([r.c, r.l, IDS.map(p => r.slotOf[p]), r.hide]); if (want.get(k) === null) { want.set(k, s); left--; } }
  assert.equal(left, 0, '384 판을 모두 만나는 시드를 못 찾았다');
  return want;
}
const SEED = seedsFor();
const seedOf = r => SEED.get(JSON.stringify([r.c, r.l, IDS.map(p => r.slotOf[p]), r.hide]));

test('scoreOf: 384 판 × 전 답안(w·pa·pb·wh·hw) — 독립 오라클과 일치', () => {
  const S = cd.score;
  const PBS = [null, ...SLOTS.flatMap(s => BINS.map(b => s + ':' + b))];
  const whs = [null, ...cd.hides.map(h => h.id)], hws = [null, ...cd.how.options];
  let n = 0, maxSeen = 0;
  for (const r of ALL) {
    const seed = seedOf(r), R2 = R.pickCase(cd, seed);
    assert.equal(R2.c, r.c); assert.equal(R2.hide, r.hide);
    for (const w of [null, ...IDS]) for (const pa of [0, 1]) for (const pb of PBS) for (const wh of whs) for (const hw of hws) {
      const sc = R.scoreOf(cd, seed, { w, pa, pb, wh, hw, hn: 0, rp: 0, fin: 1 }, { s: 0 });
      n++;
      if (w !== r.c) { assert.equal(sc.total, 0); assert.equal(sc.correct, false); assert.equal(sc.stars, 0); assert.equal(sc.abstain, w === null); continue; }
      const pbOk = pb === r.slotOf[r.c] + ':' + r.bin[r.c];
      const exp = S.who + (pa ? S.A : 0) + (pbOk ? S.B : 0) + (wh === r.hide ? S.where : 0) + (hw === 'ice' ? S.how : 0) + S.speedMax;
      assert.equal(sc.total, exp); assert.equal(sc.correct, true);
      assert.equal(sc.stars, 1 + (pa ? 1 : 0) + (pa && pbOk ? 1 : 0));
      assert.equal(sc.parts.B, pbOk ? 40 : 0);
      maxSeen = Math.max(maxSeen, sc.total);
    }
  }
  assert.equal(maxSeen, 240); assert.ok(n > 500000, 'n=' + n);
});

test('scoreOf: B 사진은 지목한 사람의 자리·눈 체격·가려진 장면만 (다른 가려진 사진은 0)', () => {
  for (const r of ALL.filter((_, i) => i % 5 === 0)) {
    const seed = seedOf(r);
    const blockedIds = SLOTS.flatMap(s => BINS.filter(b => R.sight(r, s, b).blocked).map(b => s + ':' + b));
    assert.equal(blockedIds.length, 4);
    const good = blockedIds.filter(id => R.scoreOf(cd, seed, { w: r.c, pb: id }, { s: 999 }).parts.B === 40);
    assert.deepEqual(good, [r.slotOf[r.c] + ':' + r.bin[r.c]]);
  }
});

test('scoreOf: 속도 · 반복 반감 · 힌트 · 연습', () => {
  const r = ALL[10], seed = seedOf(r), a = { w: r.c, hn: 0, rp: 0 };
  const sp = (s, x) => R.scoreOf(cd, seed, { ...a, ...x }, { s }).parts.speed;
  assert.equal(sp(0), 20); assert.equal(sp(120), 20); assert.equal(sp(240), 10); assert.equal(sp(300), 5); assert.equal(sp(360), 0); assert.equal(sp(900), 0);
  assert.equal(sp(0, { rp: 1 }), 10); assert.equal(sp(240, { rp: 1 }), 5); assert.equal(sp(180, { rp: 1 }), 8);
  assert.equal(R.scoreOf(cd, seed, { w: 'maya', rp: 1 }, { s: 0, practice: true }).parts.speed, 20, '연습은 반복 반감이 없다');
  const tot = h => R.scoreOf(cd, seed, { ...a, hn: h }, { s: 360 });
  assert.equal(tot(0).total, 100); assert.equal(tot(1).total, 95); assert.equal(tot(3).total, 85); assert.equal(tot(9).total, 85); assert.equal(tot(3).parts.hint, -15);
  assert.equal(R.scoreOf(cd, seed, { w: r.c }, { s: 360 }).total, 100);
  assert.equal(R.scoreOf(cd, seed, { w: r.c }, {}).parts.speed, 0, '시간을 모르면 속도 0');
  assert.equal(R.scoreOf(cd, seed, null, { s: 1 }).abstain, true);
  assert.equal(R.scoreOf(cd, seed, { w: 'nobody' }, { s: 1 }).abstain, true);
  /* 연습 판은 시드가 아니라 연습 사건으로 채점 */
  assert.equal(R.scoreOf(cd, 12345, { w: 'maya' }, { s: 360, practice: true }).correct, true);
  assert.equal(R.scoreOf(cd, 12345, { w: 'oscar' }, { s: 360, practice: true }).correct, false);
  for (const sc of [R.scoreOf(cd, seed, { w: r.c, hn: 18, wh: 'zz', hw: 'x' }, { s: 360 })]) assert.ok(sc.total >= 0);
});

test('answerClean: 낯선 값은 걸러 내고 답안은 120B 안에 든다', () => {
  const raw = { w: 'hale', pa: 1, pb: 'q4:T', wh: 'chest', hw: 'ice', hn: 3, rp: 1, fin: 1 };
  const a = R.answerClean(cd, raw);
  assert.deepEqual(a, raw);
  assert.ok(JSON.stringify(a).length <= 120, JSON.stringify(a).length);
  assert.deepEqual(R.answerClean(cd, { w: '<b>', pa: 'x', pb: 'q9:T', wh: 'x', hw: 'x', hn: -5, rp: 0, fin: 0 }), { w: null, pa: 1, pb: null, wh: null, hw: null, hn: 0, rp: 0, fin: 0 });
  assert.equal(R.answerClean(cd, { pb: 'q1:X' }).pb, null);
  assert.equal(R.answerClean(cd, { pb: 'q1:T; drop' }).pb, null);
  assert.equal(R.answerClean(cd, { hn: 1e9 }).hn, 18);
  assert.equal(R.answerClean(cd, null), null); assert.equal(R.answerClean(cd, 'x'), null);
  assert.equal(R.answerClean(cd, {}).fin, 1);
  assert.deepEqual(R.answerClean(cd, R.answerClean(cd, raw)), a, '멱등');
});

/* ── 순위 ── */
const E = (pid, correct, total, t, abstain) => ({ pid, correct, total, t, abstain: !!abstain });
test('rank: 정답 → 총점 → 제출 시각, 1초 미만 동점은 fair 로', () => {
  const rows = R.rank([E('a', false, 0, 1000), E('b', true, 100, 90000), E('c', true, 120, 80000), E('d', true, 100, 50000), E('e', false, 0, 0, true)]);
  assert.deepEqual(rows.map(r => r.pid), ['c', 'd', 'b', 'a', 'e']); assert.deepEqual(rows.map(r => r.rank), [1, 2, 3, 4, 5]);
  assert.ok(!rows.some(r => r.tie));
  /* 1초 미만 동점 → fair 호출 */
  let called = 0; const fair = l => { called++; return l.slice().sort().reverse(); };
  const t2 = R.rank([E('x', true, 100, 5000), E('y', true, 100, 5600), E('z', true, 100, 9000)], fair);
  assert.equal(called, 1); assert.deepEqual(t2.map(r => r.pid), ['y', 'x', 'z']); assert.deepEqual(t2.map(r => !!r.tie), [true, true, false]);
  /* 정확히 1초 차는 동점 아님 */
  called = 0; const t3 = R.rank([E('x', true, 100, 5000), E('y', true, 100, 6000)], fair); assert.equal(called, 0); assert.deepEqual(t3.map(r => r.pid), ['x', 'y']);
  /* 총점이 다르면 시각 차가 작아도 동점 아님 */
  assert.deepEqual(R.rank([E('x', true, 99, 5000), E('y', true, 100, 5001)], fair).map(r => r.pid), ['y', 'x']);
  /* 결정적(기본 fair) */
  const e = [E('p', true, 80, 1000), E('q', true, 80, 1100), E('r', true, 80, 1200)];
  assert.deepEqual(R.rank(e).map(r => r.pid), R.rank(e.slice().reverse()).map(r => r.pid));
  assert.equal(R.rank([]).length, 0); assert.deepEqual(R.rank([E('solo', true, 50, 3)]).map(r => r.rank), [1]);
  /* 원본 불변 */
  assert.equal(e[0].rank, undefined);
  /* 기권은 오답보다도 아래 */
  assert.deepEqual(R.rank([E('ab', false, 0, null, true), E('wr', false, 0, 70000)]).map(r => r.pid), ['wr', 'ab']);
});

/* ── 벌칙 ── */
const mk = (spec) => spec.map(([pid, c, tot, ab]) => ({ pid, correct: !!c, total: tot, abstain: !!ab }));
const N = (n, nc, tot = 100) => Array.from({ length: n }, (_, i) => ['p' + i, i < nc, i < nc ? tot - i : 0]);
test('forfeit: K = clamp(round(인원×0.25), 1, 3), .5 올림', () => {
  const ks = {}; for (let n = 2; n <= 12; n++) ks[n] = R.forfeit(mk(N(n, 1)), {}).k;
  assert.deepEqual(ks, { 2: 1, 3: 1, 4: 1, 5: 1, 6: 2, 7: 2, 8: 2, 9: 2, 10: 3, 11: 3, 12: 3 });
});
test('forfeit: 인원 2 미만은 없음 · 한 명 솔로', () => {
  assert.deepEqual(R.forfeit([], {}), { ids: [], reason: 'solo', k: 0, drawn: false });
  assert.equal(R.forfeit(mk([['a', false, 0]]), {}).reason, 'solo'); assert.deepEqual(R.forfeit(mk([['a', true, 200]]), {}).ids, []);
});
test('forfeit: 오답자 중 총점 하위 K 명, 오답자가 K 보다 적으면 오답자만', () => {
  /* 10명: K=3, 오답 2 → 오답 둘만. 느린 정답자는 걸리지 않는다 */
  const e = mk([...N(8, 8, 200).map(([p, c, t]) => [p, c, t]), ['w1', false, 0], ['w2', false, 0]]);
  const f = R.forfeit(e, {}); assert.equal(f.k, 3); assert.equal(f.reason, 'normal'); assert.deepEqual(sorted(f.ids), ['w1', 'w2']); assert.equal(f.drawn, false);
  /* 4명: K=1, 오답 3명 모두 0점 → 컷오프 동점을 fair 로 한 명만 */
  let asked = null; const g = R.forfeit(mk([['r', true, 150], ['w1', false, 0], ['w2', false, 0], ['w3', false, 0]]), {}, l => { asked = l; return l.slice().reverse(); });
  assert.equal(g.ids.length, 1); assert.equal(g.drawn, true); assert.deepEqual(sorted(asked), ['w1', 'w2', 'w3']); assert.equal(g.ids[0], 'w3');
  assert.ok(!g.ids.includes('r'));
  /* 총점이 서로 다른 오답(호출자가 부분 점수를 넘기는 경우) — 낮은 순 */
  const h = R.forfeit(mk([['r', true, 150], ['a', false, 5], ['b', false, 1], ['c', false, 9], ['d', false, 3], ['e', false, 7], ['f', false, 2]]), {});
  assert.equal(h.k, 2); assert.deepEqual(h.ids, ['b', 'f']); assert.equal(h.drawn, false);
  /* 컷오프 줄의 동점만 가른다 */
  const i = R.forfeit(mk([['r', true, 150], ['a', false, 0], ['b', false, 0], ['c', false, 4], ['d', false, 4], ['e', false, 4], ['f', false, 9]]), {}, l => l.slice().sort());
  assert.deepEqual(sorted(i.ids), ['a', 'b']);
  const j = R.forfeit(mk([['r', true, 150], ['a', false, 0], ['b', false, 4], ['c', false, 4], ['d', false, 4], ['e', false, 9], ['f', false, 9]]), {}, l => l.slice().sort());
  assert.deepEqual(sorted(j.ids), ['a', 'b']); assert.equal(j.drawn, true);
});
test('forfeit: 전원 오답은 벌칙 없음', () => {
  for (const n of [2, 3, 5, 12]) { const f = R.forfeit(mk(N(n, 0)), {}); assert.deepEqual(f.ids, []); assert.equal(f.reason, 'allWrong'); }
  assert.equal(R.forfeit(mk([['a', false, 0], ['b', false, 0, true]]), {}).reason, 'allWrong');
});
test('forfeit: 아무도 안 틀렸으면 총점 최저 한 명, 토글이면 없음', () => {
  const e = mk([['a', true, 230], ['b', true, 180], ['c', true, 205], ['d', true, 190]]);
  assert.deepEqual(R.forfeit(e, {}).ids, ['b']); assert.equal(R.forfeit(e, {}).reason, 'allRight');
  assert.deepEqual(R.forfeit(e, { noPenaltyIfAllRight: true }), { ids: [], reason: 'allRight', k: 1, drawn: false });
  const tie = mk([['a', true, 200], ['b', true, 150], ['c', true, 150]]);
  const t1 = R.forfeit(tie, {}, l => l.slice().sort().reverse()); assert.deepEqual(t1.ids, ['c']); assert.equal(t1.drawn, true);
  assert.equal(R.forfeit(mk([['a', true, 200], ['b', true, 200]]), {}).ids.length, 1, '둘 다 같은 점수여도 한 명');
});
test('forfeit: 기권은 기본이 오답(총점 0)과 같고, 방장이 끄면 벌칙에서 빠진다', () => {
  const OFF = { includeAbstain: false };
  const e = mk([['a', true, 200], ['b', true, 150], ['x', false, 0, true], ['y', false, 0, true]]);
  const d = R.forfeit(e, {}, l => l.slice().sort()); assert.equal(d.reason, 'normal', '기본: 기권도 오답'); assert.equal(d.k, 1); assert.deepEqual(d.ids, ['x']);
  const f = R.forfeit(e, OFF); assert.equal(f.reason, 'allRight'); assert.deepEqual(f.ids, ['b'], '끄면 기권을 뺀 나머지가 전원 정답');
  assert.equal(R.forfeit(e, { includeAbstain: true }, l => l.slice().sort()).reason, 'normal');
  assert.equal(R.forfeit(mk([['a', false, 0, true], ['b', false, 0, true]]), {}).reason, 'allWrong', '전원 기권 = 전원 오답 → 범인이 달아남');
  assert.deepEqual(R.forfeit(mk([['a', false, 0, true], ['b', false, 0, true]]), {}).ids, []);
  assert.equal(R.forfeit(mk([['a', false, 0, true], ['b', false, 0, true]]), OFF).reason, 'none');
  assert.equal(R.forfeit(mk([['a', false, 0], ['b', false, 0, true]]), {}).reason, 'allWrong', '오답 + 기권만 있어도 벌칙 없음');
  const h = R.forfeit(mk([['a', true, 200], ['w', false, 0], ['x', false, 0, true]]), OFF); assert.deepEqual(h.ids, ['w'], '끄면 기권은 제외');
  const h2 = R.forfeit(mk([['a', true, 200], ['w', false, 5], ['x', false, 0, true]]), {}); assert.deepEqual(h2.ids, ['x'], '기본: 기권(0점)이 오답 5점보다 낮아 걸린다');
  /* 정답자 혼자 + 나머지 전원 기권: 끄면 벌칙 없음(정답자를 걸지 않는다), 켜면 기권자가 걸린다 */
  const solo = mk([['a', true, 150], ['b', false, 0, true], ['c', false, 0, true], ['d', false, 0, true]]);
  assert.deepEqual(R.forfeit(solo, OFF).ids, []); assert.equal(R.forfeit(solo, OFF).reason, 'none');
  const on = R.forfeit(solo, {}, l => l.slice().sort()); assert.equal(on.reason, 'normal'); assert.deepEqual(on.ids, ['b']);
  assert.ok(!on.ids.includes('a'), '정답자는 어느 쪽이든 안 걸린다');
});
test('forfeit: 기권 기본값은 case.json — includeAbstain=true', () => {
  assert.equal(cd.forfeit.includeAbstain, true);
  /* 전수: 기본(옵션 없음)과 includeAbstain:true 는 모든 구성에서 같고, 기권 처리는 총점 0 의 오답과 같은 결과다 */
  for (let n = 2; n <= 6; n++) for (let r = 0; r <= n; r++) for (let ab = 0; ab <= n - r; ab++) {
    const spec = []; let k = 0;
    for (let i = 0; i < r; i++) spec.push(['p' + k++, true, 100 + i]);
    for (let i = 0; i < ab; i++) spec.push(['p' + k++, false, 0, true]);
    while (spec.length < n) spec.push(['p' + k++, false, 0]);
    const asWrong = spec.map(([p, c, t]) => [p, c, t]);
    const f1 = R.forfeit(mk(spec), {}, l => l.slice().sort()), f2 = R.forfeit(mk(spec), { includeAbstain: true }, l => l.slice().sort()), f3 = R.forfeit(mk(asWrong), {}, l => l.slice().sort());
    assert.deepEqual(f1, f2); assert.deepEqual(f1, f3, `n=${n} r=${r} ab=${ab}: 기권 = 오답`);
  }
});
test('forfeit: 12명 방 · 모든 정답 수에서 벌칙 인원은 K 이하이고 정답자는 안 걸린다', () => {
  for (let right = 0; right <= 12; right++) {
    const f = R.forfeit(mk(N(12, right)), {});
    const rightIds = new Set(Array.from({ length: right }, (_, i) => 'p' + i));
    if (right === 0) assert.deepEqual(f.ids, []);
    else if (right === 12) assert.equal(f.ids.length, 1);
    else { assert.equal(f.ids.length, Math.min(3, 12 - right)); f.ids.forEach(id => assert.ok(!rightIds.has(id))); }
  }
});

/* ── 방장 일괄 채점 ── */
test('evaluate: 방장 마감 채점 — 순위·벌칙·기권', () => {
  const r = ALL[77], seed = seedOf(r), ok = { w: r.c, pa: 1, pb: r.slotOf[r.c] + ':' + r.bin[r.c], wh: r.hide, hw: 'ice', hn: 0, rp: 0, fin: 1 };
  const wrongW = IDS.find(p => p !== r.c);
  const ent = [{ pid: 'a', name: 'A' }, { pid: 'b', name: 'B' }, { pid: 'c', name: 'C' }, { pid: 'd', name: 'D' }, { pid: 'e', name: 'E' }];
  const subs = { a: { a: ok, t: 100000 }, b: { a: { ...ok, pb: null, hw: null }, t: 90000 }, c: { a: { w: wrongW, fin: 1 }, t: 50000 }, d: { a: { w: r.c, fin: 0 }, t: 360000 } };
  const OFFAB = { settings: { includeAbstain: false } };
  const out = R.evaluate(cd, seed, { ent, subs }, OFFAB);
  assert.equal(out.culprit, r.c); assert.deepEqual(out.rows.map(x => x.pid), ['a', 'b', 'd', 'c', 'e']);
  assert.equal(out.rows[0].total, 240);
  assert.equal(out.rows[0].parts.who, 100); assert.equal(out.rows[0].stars, 3);
  assert.equal(out.rows[0].parts.speed, 20, '100초 → 속도 만점'); assert.equal(out.rows[3].total, 0); assert.equal(out.rows[4].abstain, true);
  /* 5명: K=1, 오답 c(0), 기권 e 는 끈 방에서만 제외 → c. 기본(켜짐)에서는 c·e 가 0점 동률이라 한 명만 */
  const def = R.evaluate(cd, seed, { ent, subs }, {}); assert.equal(def.forfeit.ids.length, 1); assert.ok(['c', 'e'].includes(def.forfeit.ids[0]));
  assert.deepEqual(out.forfeit.ids, ['c']); assert.equal(out.forfeit.reason, 'normal');
  assert.equal(out.rows.find(x => x.pid === 'c').forfeit, true); assert.equal(out.rows.filter(x => x.forfeit).length, 1);
  assert.deepEqual(R.evaluate(cd, seed, { ent, subs }, OFFAB), out, '결정적');
  /* 한 명 */
  const solo = R.evaluate(cd, seed, { ent: [ent[0]], subs: { a: subs.a } }, {});
  assert.equal(solo.forfeit.reason, 'solo'); assert.deepEqual(solo.forfeit.ids, []);
  /* 전원 오답 */
  const none = R.evaluate(cd, seed, { ent: ent.slice(0, 3), subs: { a: { a: { w: wrongW }, t: 1 }, b: { a: { w: wrongW }, t: 2 }, c: { a: { w: wrongW }, t: 3 } } }, {});
  assert.equal(none.forfeit.reason, 'allWrong'); assert.ok(none.rows.every(x => !x.forfeit));
  /* 전원 정답 + 토글 */
  const allr = { ent: ent.slice(0, 3), subs: { a: { a: ok, t: 100000 }, b: { a: ok, t: 200000 }, c: { a: ok, t: 300000 } } };
  const ar = R.evaluate(cd, seed, allr, {}); assert.equal(ar.forfeit.ids.length, 1); assert.equal(ar.forfeit.ids[0], 'c');
  assert.deepEqual(R.evaluate(cd, seed, allr, { settings: { noPenaltyIfAllRight: true } }).forfeit.ids, []);
  /* 모두 무제출 */
  const nobody = R.evaluate(cd, seed, { ent, subs: {} }, OFFAB); assert.equal(nobody.forfeit.reason, 'none'); assert.equal(R.evaluate(cd, seed, { ent, subs: {} }, {}).forfeit.reason, 'allWrong', '기본: 전원 기권 = 전원 오답'); assert.equal(nobody.rows.length, 5);
});

test('evaluate: 12명 · 같은 제출이 와도 입력 순서와 무관한 결과', () => {
  const r = ALL[200], seed = seedOf(r);
  const ent = Array.from({ length: 12 }, (_, i) => ({ pid: 'u' + i, name: 'U' + i }));
  const subs = {}; ent.forEach((p, i) => { subs[p.pid] = { a: { w: i % 3 ? r.c : IDS.find(x => x !== r.c), pa: i % 2, hn: i % 4, rp: i % 5 === 0 ? 1 : 0, fin: 1 }, t: 30000 + i * 700 }; });
  const o1 = R.evaluate(cd, seed, { ent, subs }, {}), o2 = R.evaluate(cd, seed, { ent: ent.slice().reverse(), subs }, {});
  assert.deepEqual(o1.rows.map(x => x.pid), o2.rows.map(x => x.pid)); assert.deepEqual(o1.forfeit, o2.forfeit);
  assert.equal(o1.forfeit.ids.length, 3); o1.rows.forEach((x, i) => assert.equal(x.rank, i + 1));
  o1.forfeit.ids.forEach(id => assert.equal(o1.rows.find(x => x.pid === id).correct, false));
});

/* ── 힌트 ── */
function stateWith(r, extra) { return { round: r, photos: [], cards: [], notes: {}, hints: { used: 0, byMile: {}, lastProgressAt: 0, relief: false }, draft: null, ...extra }; }
test('힌트: 막힌 지점이 진행에 따라 M1 → M2 → M3/M4 … 로 옮겨 간다', () => {
  const r = ALL.find(x => x.c === 'hale' && x.l === 'maya'); let st = stateWith(r);
  assert.equal(R.stuck(st), 'M1'); assert.deepEqual(R.stuckList(st).slice(0, 2), ['M1', 'M2']);
  const toby = R.photoMake(r, { spot: cd.witness.spot, eyeOf: 'toby', yaw: 14, pitch: 5 }, geom);
  st = stateWith(r, { photos: [toby] }); assert.equal(R.stuck(st), 'M2');
  const sightOf = (pid, slotPid) => R.photoMake(r, shotAt(cd.slots.find(s => s.id === r.slotOf[slotPid]).spot, pid, r.bin[pid]), geom);
  const lMaya = sightOf('maya', 'maya'), cHale = sightOf('hale', 'hale'), ok = IDS.filter(p => p !== 'hale' && p !== 'maya').map(p => sightOf(p, p));
  assert.equal(lMaya.blocked, true); assert.equal(cHale.blocked, true); ok.forEach(x => assert.equal(x.blocked, false));
  st = stateWith(r, { photos: [toby, lMaya] }); assert.equal(R.stuck(st), 'M2', 'l 만 찾았다 — 아직 범인 쪽 증거가 없다');
  st = stateWith(r, { photos: [toby, ...ok] }); assert.equal(R.stuck(st), 'M2', '보이는 말만 찍었다');
  st = stateWith(r, { photos: [toby, cHale] }); assert.equal(R.stuck(st), 'M4', '범인 증거를 찾았다 — 이제 점수용 단서');
  st = stateWith(r, { photos: [toby, cHale, lMaya] }); assert.equal(R.stuck(st), 'M3', '거짓 둘을 찾았다 — 체격으로 가른다');
  st = stateWith(r, { photos: [toby, cHale, lMaya], notes: { hale: 'o' } }); assert.equal(R.stuck(st), 'M4');
  st = stateWith(r, { photos: [toby, cHale, lMaya], hints: { byMile: { M3: 3 }, used: 3 } }); assert.equal(R.stuck(st), 'M4');
  st = stateWith(r, { photos: [toby, cHale], cards: [{ id: 'ev.shards' }] }); assert.equal(R.stuck(st), 'M5');
  st = stateWith(r, { photos: [toby, cHale], cards: [{ id: 'ev.shards' }, { id: 'ev.wet' }, { id: 'ev.puddle' }] }); assert.equal(R.stuck(st), 'M6');
  st = stateWith(r, { photos: [toby, cHale], cards: [{ id: 'ev.shards' }, { id: 'ev.wet' }, { id: 'ev.puddle' }, { id: 'ev.scope.N' }] }); assert.equal(R.stuck(st), null);
});
test('nextHint: 3단 순서 · 이름을 말하지 않는다 · fx 가 단계마다', () => {
  const r = ALL[3]; let st = stateWith(r);
  const seen = [];
  for (let i = 0; i < 3; i++) { const h = R.nextHint(st, cd); seen.push(h); st = stateWith(r, { hints: { byMile: { M1: h.level }, used: h.level } }); }
  assert.deepEqual(seen.map(h => [h.mile, h.level, h.key]), [['M1', 1, 'hint.m1.1'], ['M1', 2, 'hint.m1.2'], ['M1', 3, 'hint.m1.3']]);
  assert.deepEqual(seen.map(h => h.fx), ['say', 'glow:corridor_clock', 'eye:toby']);
  const h4 = R.nextHint(st, cd); assert.equal(h4.mile, 'M2', 'M1 3단을 다 쓰면 다음 막힘');
  /* 모두 소진 */
  const byMile = { M1: 3, M2: 3, M3: 3, M4: 3, M5: 3, M6: 3 };
  assert.equal(R.nextHint(stateWith(r, { hints: { byMile } }), cd), null);
  for (const lang of ['ko', 'en']) for (const h of cd.hints) for (const k of h.levels) for (const p of IDS) assert.ok(!strings[lang]['name.' + p] || !strings[lang][k].includes(strings[lang]['name.' + p]), k);
});
test('relief · lamp', () => {
  const r = ALL[3], st = stateWith(r);
  assert.equal(R.relief(st, 269999, cd), null);
  const h = R.relief(st, 270000, cd); assert.equal(h.mile, 'M1'); assert.equal(h.free, true); assert.equal(h.level, 1);
  assert.equal(R.relief(stateWith(r, { hints: { relief: true, byMile: {} } }), 280000, cd), null);
  const toby = R.photoMake(r, { spot: cd.witness.spot, eyeOf: 'toby', yaw: 14, pitch: 5 }, geom);
  const cl = IDS.find(p => p === r.c), sp = cd.slots.find(s => s.id === r.slotOf[cl]).spot;
  const cPhoto = R.photoMake(r, shotAt(sp, cl, r.bin[cl]), geom);
  assert.equal(R.relief(stateWith(r, { photos: [toby, cPhoto], cards: [] }), 300000, cd), null, 'M1~M3 를 다 했으면 구제 없음');
  assert.equal(R.lamp({ hints: { lastProgressAt: 1000 } }, 90999, cd), false); assert.equal(R.lamp({ hints: { lastProgressAt: 1000 } }, 91000, cd), true);
});

/* ── 해 본 조합 · 솔로 ── */
test('pickSolo: 첫 판은 연습, 이후 안 해 본 조합 우선, 다 해 보면 무작위', () => {
  assert.deepEqual(R.pickSolo([], 777, cd), { seed: 777, practice: true });
  const all = R.allCombos(cd); assert.equal(all.length, 16); assert.equal(new Set(all).size, 16);
  let seen = [R.PRACTICE_MARK]; const got = new Set();
  for (let i = 0; i < 16; i++) {
    const p = R.pickSolo(seen, 1000 + i, cd); assert.equal(p.practice, false);
    const r = R.pickCase(cd, p.seed), k = R.comboKey(r); assert.ok(!seen.includes(k), '안 해 본 조합'); got.add(k);
    seen = R.seenAdd(seen, r, false);
  }
  assert.equal(got.size, 16);
  const after = R.pickSolo(seen, 5, cd); assert.equal(after.practice, false); assert.ok(R.isRepeat(seen, R.pickCase(cd, after.seed)));
  assert.deepEqual(R.pickSolo(seen, 5, cd), after, '결정적');
  assert.deepEqual(R.seenAdd([], null, true), ['practice']); assert.deepEqual(R.seenAdd(['practice'], null, true), ['practice']);
  assert.ok(R.seenAdd(Array.from({ length: 100 }, (_, i) => 'k' + i), ALL[0], false).length <= 64);
  assert.equal(R.comboKey(null), '');
});

/* ── 조사·공개 자막 ── */
test('josa: 받침에 따라', () => {
  const j = R.josa;
  assert.deepEqual(['헤일', '오스카', '한나', '마야'].map(w => j(w, 'topic')), ['은', '는', '는', '는']);
  assert.deepEqual(['헤일', '오스카', '한나', '마야'].map(w => j(w, 'subj')), ['이', '가', '가', '가']);
  assert.deepEqual(['램프 갓', '물주전자', '그림'].map(w => j(w, 'obj')), ['을', '를', '을']);
  assert.equal(j('책', 'with'), '과'); assert.equal(j('나', 'with'), '와'); assert.equal(j('방', 'dir'), '으로'); assert.equal(j('달', 'dir'), '로'); assert.equal(j('집', 'dir'), '으로');
  assert.equal(j('ABC', 'topic'), '는'); assert.equal(j('', 'subj'), '가'); assert.equal(j('가', 'zzz'), '');
});

test('공개 자막: 384 판 × 지목 4 × ko·en — 변수가 다 풀리고 거짓·참 문구가 맞다', () => {
  for (const lang of ['ko', 'en']) {
    const T = t(strings, lang);
    for (const r of ALL) for (const acc of [...IDS, null]) {
      const beats = R.revealText(r, acc, T, cd); assert.deepEqual(beats.map(b => b.beat), ['R1', 'R2', 'R3', 'R4', 'R5', 'R6']);
      const lines = beats.flatMap(b => b.lines);
      lines.forEach(x => assert.ok(!/\{\w+\}/.test(x), x));
      assert.ok(beats[0].lines[0].includes(T('name.' + r.c)));
      const who = acc || r.c, want = who === r.c ? T('rv.r3', { name: T('name.' + who), name_topic: T('name.' + who + '.topic'), place: T('place.' + r.slotOf[who]), tgt: T('tgt.' + r.slotOf[who]), tgt_obj: T('tgt.' + r.slotOf[who] + '.obj') })
        : who === r.l ? T('rv.r3l', { name: T('name.' + who) }) : T('rv.r3ok', { name: T('name.' + who) });
      assert.equal(beats[2].lines[0], want);
      /* 참/거짓 문구는 규칙이 정한 참거짓과 같은 편이다 */
      assert.ok(beats[1].lines[1].includes(T('name.' + r.c)) && beats[1].lines[1].includes(T('name.' + r.uK)), 'R2 는 같은 체격 둘');
      assert.ok(beats[3].lines[0].includes(T('name.' + r.l)));
      assert.ok(beats[4].lines[1].includes(T(cd.hides.find(h => h.id === r.hide).whereKey)));
      if (who !== r.c && who !== r.l) assert.equal(R.truthOf(r, who), true); else assert.equal(R.truthOf(r, who), false);
    }
  }
  /* ko 조사: 이름 뒤 은/는이 실제로 맞다 */
  const Tk = t(strings, 'ko'), r = ALL[0];
  for (const p of IDS) { const n = Tk('name.' + p); assert.equal(Tk('name.' + p + '.topic'), n + R.josa(n, 'topic')); assert.equal(Tk('name.' + p + '.subj'), n + R.josa(n, 'subj')); }
  assert.ok(R.revealText(r, 'maya', Tk, cd)[2].lines[0]);
});

/* ── 문장·에셋이 범인으로 갈리지 않는다 ── */
test('조사 단계의 글·에셋은 범인(c)과 거짓말쟁이(l)에 따라 달라지지 않는다 (숨김·가림막 그림만 설계대로)', () => {
  const surfaceOf = (r) => {
    const out = { talk: {}, slotAssets: {}, stamps: {}, frames: {} };
    for (const p of IDS) { const st = R.statement(r, p); out.talk[p] = [st, R.talk(r, p)]; }
    for (const s of SLOTS) out.slotAssets[s] = R.slotAssets(cd, geom, s);
    for (const s of cd.slots) for (const p of cd.cast) { const rec = R.photoMake(r, shotAt(s.spot, p.id, p.bin), geom); out.stamps[rec.id + p.id] = [rec.id, rec.stamp, rec.kind, rec.slot]; out.frames[rec.id] = R.frame(r, startView(s.spot, p.bin), geom); }
    out.hint = cd.hints.map(h => h.levels.join()).join(); out.evidence = cd.evidence.map(e => e.id).join(); out.howSet = sorted(r.howOrder);
    return out;
  };
  const byPerm = new Map();
  for (const r of ALL) { const k = JSON.stringify(r.perm), s = JSON.stringify(surfaceOf(r)); if (!byPerm.has(k)) byPerm.set(k, new Set()); byPerm.get(k).add(s); }
  assert.equal(byPerm.size, 24);
  for (const [k, set] of byPerm) assert.equal(set.size, 1, '배치 ' + k + ' 에서 c·l·숨김이 바뀌어도 글·에셋 표면은 그대로여야 한다');
  /* 에셋: 자리마다 두 빈 파노 + 모든 레이어를 항상 함께 */
  for (const s of cd.slots) { const a = R.slotAssets(cd, geom, s.id); BINS.forEach(b => assert.ok(a.includes(s.panos[b]))); const L = a.filter(x => x !== s.panos.S && x !== s.panos.T); assert.ok(L.length >= 8 && L.length % 2 === 0, s.id + ' ' + L.length); }
  /* 숨김만 숨김 곳에 따라: 같은 숨김이면 c·l·배치와 무관 */
  const hv = new Map();
  for (const r of ALL) { const k = r.hide; const s = JSON.stringify(cd.hides.map(h => R.hideView(r, cd, h.id))); if (!hv.has(k)) hv.set(k, new Set()); hv.get(k).add(s); }
  assert.equal(hv.size, 2); for (const v of hv.values()) assert.equal(v.size, 1);
  const a = R.hideView(ALL.find(r => r.hide === 'scope'), cd, 'scope'), b = R.hideView(ALL.find(r => r.hide === 'chest'), cd, 'scope');
  assert.equal(a.ev, 'ev.scope.T'); assert.equal(b.ev, 'ev.scope.N'); assert.notEqual(a.still, b.still);
  assert.equal(R.hideView(ALL[0], cd, 'nope'), null);
});

test('말 카드: 용의자당 2장 이하, 키만 준다(판 정보 없음)', () => {
  for (const r of ALL.slice(0, 40)) for (const p of IDS) {
    const tk = R.talk(r, p); assert.ok(tk.length <= 2); assert.equal(tk[0].key, 'say.' + p); assert.equal(tk[1].key, 'line2.' + p);
    assert.deepEqual(R.statement(r, p), { slot: r.slotOf[p], placeKey: 'place.' + r.slotOf[p], tgtKey: 'tgt.' + r.slotOf[p] + '.subj', key: 'say.' + p });
    const T = t(strings, 'ko'); assert.ok(R.textOf(T, tk[0].key, tk[0].vars, tk[0].ref).includes(T('place.' + r.slotOf[p])));
  }
});

test('순수성: 규칙 파일은 Date·Math.random·DOM 을 쓰지 않는다', async () => {
  const fs = await import('node:fs'), path = await import('node:path');
  for (const f of ['20-rules.js', '21-lint.js']) {
    const src = fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..', 'src', f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    assert.ok(!/\bDate\b|Math\.random|document\.|localStorage|sessionStorage|performance\.now|setTimeout/.test(src), f);
    assert.ok(!/[가-힣]/.test(src.replace(/'[^']*'/g, '').replace(/"[^"]*"/g, '').replace(/\/[^\/\n]*[가-힣][^\/\n]*\/[a-z]*/g, '')), f + ': 코드(문자열·정규식 낱말표 밖)에 한글');
  }
});
