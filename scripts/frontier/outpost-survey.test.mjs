// outpost-survey.test.mjs - 지층 두드리기·판정 시험.  실행: node --test scripts/frontier/outpost-survey.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadOutpost, playSurvey, stratRandom, stratHumanNaive, stratHuman, stratOptimal, surveyStats } from './outpost-sim.mjs';

const Z = loadOutpost();
const SV = Z.survey;
const DD = globalThis.SZF.outpostData;
const J = (x) => JSON.stringify(x);
const man = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);

function connected(cells) {
  const set = new Set(cells.map((c) => c[0] + ',' + c[1])), seen = new Set([[...set][0]]), q = [[...set][0]];
  for (let h = 0; h < q.length; h++) {
    const [x, y] = q[h].split(',').map(Number);
    [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy]) => { const k = (x + dx) + ',' + (y + dy); if (set.has(k) && !seen.has(k)) { seen.add(k); q.push(k); } });
  }
  return seen.size === set.size;
}

test('3000 씨앗: 맥이 6x8 안·가장자리 규칙·연결·6/7칸·중복 없음', () => {
  for (let n = 0; n < 3000; n++) {
    ['x', 'ice', 'foundry', 'obs'].forEach((kind) => {
      const seed = SV.seedOf('m' + (n % 17), n);
      const sv = SV.make(seed, { kind });
      assert.equal(sv.w, 6); assert.equal(sv.h, 8);
      assert.equal(sv.cells.length, kind === 'ice' ? 7 : 6, kind + ' ' + n);
      assert.equal(new Set(sv.cells.map((c) => c[0] + ',' + c[1])).size, sv.cells.length);
      sv.cells.forEach(([x, y]) => { assert.ok(x >= 1 && x <= 4 && y >= 1 && y <= 6, '가장자리·지표에 닿지 않는다 ' + x + ',' + y); });
      assert.ok(connected(sv.cells), '연결');
      assert.ok(sv.frame >= 0 && sv.frame <= 5 && (sv.flip === 0 || sv.flip === 1));
    });
  }
});

test('같은 씨앗 같은 판, 다른 씨앗은 다른 판이 나온다', () => {
  const seed = SV.seedOf('m01', 3);
  assert.equal(seed, Z.fnv1a32('m01|sv|3'));
  assert.equal(J(SV.make(seed, { kind: 'ice' })), J(SV.make(seed, { kind: 'ice' })));
  const uniq = new Set(); for (let n = 0; n < 200; n++) uniq.add(J(SV.make(SV.seedOf('m01', n), {}).cells));
  assert.ok(uniq.size > 40, '다양성 ' + uniq.size);
  // 12가지 틀 x 위치가 모두 나온다
  const fr = new Set(); for (let n = 0; n < 2000; n++) { const s = SV.make(SV.seedOf('m01', n), {}); fr.add(s.frame + ':' + s.flip); }
  assert.equal(fr.size, 12);
  // ice 는 같은 씨앗의 기본 판에 칸 하나가 더해진 모양이다
  assert.equal(SV.make(seed, { kind: 'ice' }).frame, SV.make(seed, { kind: 'x' }).frame);
});

test('가설 목록(전수): 모든 가설이 규칙 안, 확률 합 1, make 가 그 안에서만 나온다', () => {
  ['x', 'ice'].forEach((kind) => {
    const hs = SV.hypotheses(kind);
    assert.ok(hs.length > 50);
    assert.ok(Math.abs(hs.reduce((s, h) => s + h.p, 0) - 1) < 1e-9, '확률 합');
    const keys = new Set(hs.map((h) => J(h.cells.slice().sort((a, b) => a[1] - b[1] || a[0] - b[0]))));
    for (let n = 0; n < 1500; n++) {
      const cells = SV.make(SV.seedOf('m06', n), { kind }).cells.slice().sort((a, b) => a[1] - b[1] || a[0] - b[0]);
      assert.ok(keys.has(J(cells)), kind + ' 판이 가설 밖');
    }
  });
});

test('ping: 맞힘 / 거리 1 / 2~3 / 4 이상, 점 수와 소리 단계', () => {
  const sv = { w: 6, h: 8, cells: [[2, 3], [3, 3], [3, 4]] };
  assert.deepEqual(SV.ping(sv, 2, 3), { hit: true, d: 0, bucket: 0, dots: 0 });
  assert.deepEqual(SV.ping(sv, 1, 3), { hit: false, d: 1, bucket: 1, dots: 1 });
  assert.deepEqual(SV.ping(sv, 1, 2), { hit: false, d: 2, bucket: 2, dots: 2 });
  assert.deepEqual(SV.ping(sv, 4, 6), { hit: false, d: 3, bucket: 2, dots: 2 });
  assert.equal(SV.ping(sv, 5, 4).d, 2); assert.equal(SV.ping(sv, 0, 3).d, 2); assert.equal(SV.ping(sv, 0, 1).d, 4);
  assert.deepEqual([SV.ping(sv, 0, 1).bucket, SV.ping(sv, 0, 0).dots, SV.ping(sv, 5, 7).dots], [3, 3, 3]);
  assert.equal(SV.ping(sv, 0, 5).d, 4); assert.equal(SV.ping(sv, 5, 0).d, 5);
  assert.equal(SV.ping(sv, 0, 6).d, 5);
  assert.equal(SV.ping({ w: 6, h: 8, cells: [[1, 1]] }, 1, 2).dots, 1);
  assert.equal(SV.ping({ w: 6, h: 8, cells: [[1, 1]] }, 3, 2).d, 3); assert.equal(SV.ping({ w: 6, h: 8, cells: [[1, 1]] }, 3, 2).dots, 2);
});

test('한도: 평소 빗나감 5·두드림 10, 계정 첫 판 7·14, 관측 +1, 기술 +1, 실패 도움 +1/+1', () => {
  assert.deepEqual(SV.limits({}), { miss: 5, taps: 10 });
  assert.deepEqual(SV.limits({ first: true }), { miss: 7, taps: 14 });
  assert.deepEqual(SV.limits({ kind: 'obs' }), { miss: 6, taps: 10 });
  assert.deepEqual(SV.limits({ tech: true }), { miss: 6, taps: 10 });
  assert.deepEqual(SV.limits({ retry: true }), { miss: 6, taps: 11 });
  assert.deepEqual(SV.limits({ kind: 'obs', tech: true, retry: true }), { miss: 8, taps: 11 });
  assert.deepEqual(SV.limits(), { miss: 5, taps: 10 });
});

test('판정: 맞힌 칸 -> g 표, 먼저 닿는 한도에서 끝나고 맞힘은 빗나감을 안 쓴다', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map(SV.grade), [0, 1, 1, 2, 2, 3, 3, 3]);
  const lim = { miss: 5, taps: 10 };
  const sv = SV.make(SV.seedOf('m01', 11), {});
  const order = []; for (let i = 0; i < 48; i++) order.push(i);
  // 얼음 칸만 계속 두드리면 6번 두드려 g3 (빗나감 0)
  const onlyIce = (c) => { for (const k of sv.cells) { const i = k[1] * 6 + k[0]; if (!c.tapped[i]) return i; } return -1; };
  const r = playSurvey(SV.seedOf('m01', 11), 'x', lim, onlyIce);
  assert.deepEqual([r.hits, r.miss, r.taps, r.g], [6, 0, 6, 3]);
  // 빗나감만 두드리면 5번째에서 끝
  const onlyMiss = (c) => { const ice = new Set(sv.cells.map((k) => k[1] * 6 + k[0])); for (let i = 0; i < 48; i++) if (!c.tapped[i] && !ice.has(i)) return i; return -1; };
  const m = playSurvey(SV.seedOf('m01', 11), 'x', lim, onlyMiss);
  assert.deepEqual([m.hits, m.miss, m.taps, m.g], [0, 5, 5, 0]);
  // 두드림 한도 10: 얼음 6 + 빗나감 4 = 10
  let flip = 0;
  const mix = (c) => { const ice = sv.cells.map((k) => k[1] * 6 + k[0]); const want = (flip++ % 5) === 4; const pool = [...Array(48).keys()].filter((i) => !c.tapped[i] && (ice.includes(i) !== want)); return pool.length ? pool[0] : -1; };
  const t = playSurvey(SV.seedOf('m01', 11), 'x', lim, mix);
  assert.ok(t.taps <= 10 && t.miss <= 5);
  // 미리 터진 칸은 맞힌 것으로 센다
  const p = playSurvey(SV.seedOf('m01', 11), 'x', lim, onlyMiss, { pre: [sv.cells[0][0], sv.cells[0][1]] });
  assert.equal(p.hits, 1);
});

test('비용: 시작 시 n = 0,1,2 무료, n>=3 합금 8', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 50].map((n) => SV.cost({ n }).aly), [0, 0, 0, 8, 8, 8]);
});

test('미리 터진 칸: 계정 첫 판 또는 ice 코어의 첫 판(n==0)만', () => {
  const env = (kind, id) => ({ id: id || 'm01', kind, lv: 1 });
  const bsFirst = Z.emptyBs(), bsDone = Object.assign(Z.emptyBs(), { tut: 32 });
  const base0 = Z.newBase('m01', 0), base2 = Object.assign(Z.newBase('m01', 0), { n: 2 });
  const p = SV.pre(bsFirst, base0, env('foundry')); assert.ok(p);
  const sv = SV.make(SV.seedOf('m01', 0), { kind: 'foundry' });
  assert.ok(sv.cells.some((c) => c[0] === p[0] && c[1] === p[1]), '미리 터진 칸은 맥 위');
  assert.deepEqual(SV.pre(bsFirst, base0, env('foundry')), p, '같은 판 같은 칸');
  assert.equal(SV.pre(bsDone, base0, env('foundry')), null);
  assert.ok(SV.pre(bsDone, base0, env('ice')), 'ice 코어 첫 판');
  assert.equal(SV.pre(bsDone, base2, env('ice')), null);
  assert.ok(SV.pre(bsFirst, base2, env('obs')), '계정 첫 판이면 n 과 무관');
  for (let n = 0; n < 300; n++) { const b = Object.assign(Z.newBase('m09', 0), { n: 0 }); const e = env('ice', 'm09'); const q = SV.pre(bsDone, b, e); assert.ok(SV.make(SV.seedOf('m09', 0), { kind: 'ice' }).cells.some((c) => c[0] === q[0] && c[1] === q[1])); }
});

test('begin / finish: n 증가·합금·도움 장전·최고 기록만 갱신', () => {
  const env = { id: 'm01', kind: 'ice', lv: 1, now: 1 };
  let bs = Z.emptyBs(), base = Z.newBase('m01', 0), res = { aly: 100 };
  let b = SV.begin({ base, bs, env, res, now: 1 });
  assert.ok(b.ok); assert.equal(b.base.n, 1); assert.equal(b.d.aly, 0); assert.equal(b.seed, SV.seedOf('m01', 0)); assert.equal(b.first, true);
  assert.deepEqual(b.limits, { miss: 7, taps: 14 }); assert.ok(b.pre);
  assert.equal(base.n, 0, '입력 불변');
  // n 이 3 이면 합금 8, 모자라면 실패
  const n3 = Object.assign(Z.newBase('m01', 0), { n: 3 });
  assert.equal(SV.begin({ base: n3, bs, env, res: { aly: 7 }, now: 1 }).why, 'aly');
  const paid = SV.begin({ base: n3, bs, env, res, now: 1 }); assert.equal(paid.d.aly, -8);
  // 실패(g0) 두 번 -> 도움 장전(sv 2) -> 다음 시작에 +1/+1 하고 사용함(3)
  bs = Object.assign(Z.emptyBs(), { tut: 32 });
  let f = SV.finish({ base, bs, env, res }, { hits: 0 }); assert.equal(f.base.sv, 1); assert.equal(f.base.vg, 0); assert.equal(f.improved, true);
  f = SV.finish({ base: f.base, bs, env, res }, { hits: 0 }); assert.equal(f.base.sv, 2); assert.equal(f.improved, false);
  const st = SV.begin({ base: f.base, bs, env: Object.assign({}, env, { kind: 'foundry' }), res, now: 1 });
  assert.deepEqual(st.limits, { miss: 6, taps: 11 }); assert.equal(st.base.sv, 3); assert.equal(st.first, false);
  f = SV.finish({ base: st.base, bs, env, res }, { hits: 0 }); assert.equal(f.base.sv, 3, '한 번만');
  // 최고 기록만 남는다
  let g = SV.finish({ base: Z.newBase('m01', 0), bs, env, res }, { hits: 5 }); assert.equal(g.base.vg, 3);
  g = SV.finish({ base: g.base, bs, env, res }, { hits: 1 }); assert.equal(g.base.vg, 3); assert.equal(g.improved, false);
  g = SV.finish({ base: Object.assign(Z.newBase('m01', 0), { vg: 1 }), bs, env, res }, { hits: 3 }); assert.equal(g.base.vg, 2); assert.equal(g.improved, true);
  // 자동 탐사는 g1, 이미 높으면 갱신 안 함, 실패 도움은 안 쌓는다
  const a = SV.finish({ base: Z.newBase('m01', 0), bs, env, res }, { auto: true }); assert.equal(a.base.vg, 1); assert.equal(a.base.sv, 0);
  assert.equal(SV.finish({ base: Object.assign(Z.newBase('m01', 0), { vg: 3 }), bs, env, res }, { auto: true }).base.vg, 3);
  // 성공하면 연속 실패가 끊긴다
  const mid = SV.finish({ base: Object.assign(Z.newBase('m01', 0), { sv: 1 }), bs, env, res }, { hits: 2 }); assert.equal(mid.base.sv, 0);
});

test('finish: 계약대로 {g} 만 와도 그 등급으로 매긴다, 둘 다 오면 g 가 이긴다 (검토 F4)', () => {
  const env = { id: 'm01', kind: 'ice', lv: 1, now: 1 }, res = {}, bs = Object.assign(Z.emptyBs(), { tut: 32 });
  const f = (base, r) => SV.finish({ base, bs, env, res }, r);
  let g = f(Z.newBase('m01', 0), { g: 3 }); assert.equal(g.base.vg, 3); assert.equal(g.g, 3); assert.equal(g.base.sv, 0); assert.equal(g.improved, true);
  g = f(Z.newBase('m01', 0), { g: 0 }); assert.equal(g.base.vg, 0); assert.equal(g.base.sv, 1, 'g0 은 실패로 센다');
  g = f(Z.newBase('m01', 0), { g: 9 }); assert.equal(g.g, 3, '범위 밖은 3 으로');
  g = f(Z.newBase('m01', 0), { g: 2, hits: 5 }); assert.equal(g.g, 2);
  g = f(Z.newBase('m01', 0), { hits: 4 }); assert.equal(g.g, 2, '옛 호출({hits})은 그대로');
  g = f(Z.newBase('m01', 0), { g: 'x', hits: 5 }); assert.equal(g.g, 3, 'g 가 정수가 아니면 hits');
});

test('승률 목표(시뮬): 무작위 P(g>=2) <= 10%, 사람 휴리스틱 55~80%·g3 20~40%, 최적 P(g>=1)=100%', () => {
  const lim = SV.limits({}), N = 4000;
  ['x', 'ice'].forEach((kind) => {
    const r = surveyStats(stratRandom, N, kind, lim, 7);
    assert.ok(r[2] + r[3] <= 0.10, kind + ' 무작위 ' + (r[2] + r[3]));
    const h = surveyStats(stratHumanNaive, N, kind, lim, 7);
    assert.ok(h[2] + h[3] >= 0.55 && h[2] + h[3] <= 0.80, kind + ' 사람 g>=2 ' + (h[2] + h[3]));
    assert.ok(h[3] >= 0.19 && h[3] <= 0.40, kind + ' 사람 g3 ' + h[3]);
    const e = surveyStats(stratHuman, 1500, kind, lim, 7);          // 가장자리 규칙을 아는 사람은 더 잘하고, 100% 는 아니다
    assert.ok(e[0] < h[0] + 0.05 && e[2] + e[3] >= h[2] + h[3] - 0.02);
    const o = surveyStats(stratOptimal, 400, kind, lim, 7);
    assert.equal(o[0], 0, kind + ' 최적은 g0 이 없다');
  });
  // 첫 판은 더 넉넉하다
  const f = surveyStats(stratHumanNaive, 1500, 'x', SV.limits({ first: true }), 9);
  assert.ok(f[2] + f[3] >= 0.9, '첫 판 g>=2 ' + (f[2] + f[3]));
});

test('최적 해법: 5번 빗나가기 전에 반드시 맥을 찾는다(모든 틀·위치 전수)', () => {
  const lim = SV.limits({});
  ['x', 'ice'].forEach((kind) => {
    const hs = SV.hypotheses(kind);
    let worst = 99;
    hs.forEach((h, k) => {
      if (k % 3) return;
      const sv = { w: 6, h: 8, cells: h.cells };
      // playSurvey 는 seed 로 판을 만들므로, 직접 전략을 돌린다
      const tapped = new Uint8Array(48), obs = []; let hits = 0, miss = 0, taps = 0;
      while (miss < lim.miss && taps < lim.taps && hits < sv.cells.length) {
        const i = stratOptimal({ tapped, obs, kind, rng: () => 0.5 });
        if (i < 0) break; tapped[i] = 1; taps++;
        const r = SV.ping(sv, i % 6, Math.floor(i / 6));
        if (r.hit) hits++; else miss++; obs.push([i, r.hit ? 0 : r.bucket]);
      }
      worst = Math.min(worst, hits);
    });
    assert.ok(worst >= 1, kind + ' 최악 ' + worst);
  });
});
