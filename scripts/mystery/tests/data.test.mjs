/* 그룹 미스터리 — 데이터 린트 시험. 실행: node --test scripts/mystery/tests/data.test.mjs
   case.json · strings_ko/en.json 이 설계(DESIGN §8 · CASE01 §14)를 지키는지, 린트 자체가 고장을 잡는지. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { load, json, ROOT, t, len } from './_env.mjs';

const { R, cd, geom, plan, strings } = load();
const clone = o => JSON.parse(JSON.stringify(o));

test('린트: 실제 데이터에 오류가 없다', () => {
  const out = R.lint(cd, strings, geom, plan);
  if (out.warnings.length) console.log('경고:', out.warnings);
  assert.deepEqual(out.errors, []);
});

test('case.json 은 60KB 이하, 스키마 4, 모든 에셋 id 가 렌더 목록에 있다', () => {
  assert.ok(fs.statSync(path.join(ROOT, 'case01/case.json')).size <= 60 * 1024);
  assert.equal(cd.schema, 4);
  const ids = new Set(plan.items.map(i => i.id)), refs = new Set();
  (function walk(o) { if (typeof o === 'string') { if (/^r\d+$/.test(o)) refs.add(o); } else if (o && typeof o === 'object') Object.values(o).forEach(walk); })(cd);
  for (const r of refs) assert.ok(ids.has(r), r);
  assert.ok(refs.size >= 40, "에셋 참조 " + refs.size);
});

test('키 집합: ko 와 en 이 정확히 같다', () => {
  assert.deepEqual(Object.keys(strings.ko).sort(), Object.keys(strings.en).sort());
  for (const l of ['ko', 'en']) for (const [k, v] of Object.entries(strings[l])) { assert.equal(typeof v, 'string', k); assert.ok(v.trim().length, l + ':' + k + ' 빈 문자열'); }
});

test('사건이 참조하는 모든 문자열 키가 두 언어에 있다 (인물·자리·증거·힌트·보기·공개·UI)', () => {
  const need = new Set(['ev.toby', 'ev.toby.l', 'ev.sight', 'ev.sight.l', 'toby.say', 'finn.open', 'finn.dark', 'finn.rule', 'res.escaped', 'res.forfeit', 'set.noPenaltyAllRight', 'set.forfeitAbstain',
    'ui.stand', 'ui.eye', 'ui.same', 'ui.place', 'ui.plan', 'ui.shutter', 'ui.frame', 'ui.accuse', 'ui.locked', 'ui.afterA', 'ui.where', 'ui.scope', 'ui.chest', 'ui.how', 'how.q', 'rv.build.S', 'rv.build.T',
    'rv.r1', 'rv.r2', 'rv.r2b', 'rv.r3', 'rv.r3ok', 'rv.r3l', 'rv.r4', 'rv.r5', 'rv.r5b', 'rv.r6', 'where.scope', 'where.chest', cd.titleKey]);
  cd.cast.forEach(c => ['name.', 'say.', 'line2.', 'rv.reason.'].forEach(p => need.add(p + c.id)) || need.add('name.' + c.id + '.topic') || need.add('name.' + c.id + '.subj'));
  cd.slots.forEach(s => [s.place, s.target, s.target + '.subj', s.target + '.obj'].forEach(k => need.add(k)));
  cd.hints.forEach(h => h.levels.forEach(k => need.add(k)));
  cd.how.options.forEach(o => need.add('how.' + o));
  ['scope.T', 'scope.N', 'chest.D', 'chest.N', 'shards', 'wet', 'puddle', 'prints'].forEach(k => { need.add('ev.' + k); need.add('ev.' + k + '.l'); });
  for (const l of ['ko', 'en']) for (const k of need) assert.ok(strings[l][k] != null, l + ':' + k);
  /* 힌트 18줄 · 말 16 조합 · 용의자 카드 2장 */
  assert.equal(cd.hints.reduce((n, h) => n + h.levels.length, 0), 18);
});

test('길이 한도: 말 ko ≤60 / en ≤80 (자리·대상 짝 4 × 이름 4 = 16 개 말 전부)', () => {
  const rows = [];
  for (const lang of ['ko', 'en']) {
    const T = t(strings, lang), max = lang === 'ko' ? cd.limits.sayKo : cd.limits.sayEn;
    let worst = 0;
    for (const c of cd.cast) for (const s of cd.slots) {
      const x = T('say.' + c.id, { place: T(s.place), tgt: T(s.target + '.subj') });
      worst = Math.max(worst, len(x)); assert.ok(len(x) <= max, lang + ' ' + c.id + s.id + ' ' + len(x) + ': ' + x);
      assert.ok(!/\{/.test(x));
    }
    for (const k of ['toby.say', 'finn.open', 'finn.dark', 'finn.rule', ...cd.cast.map(c => 'line2.' + c.id)]) { assert.ok(len(strings[lang][k]) <= max, lang + ' ' + k); worst = Math.max(worst, len(strings[lang][k])); }
    for (const h of cd.hints) for (const k of h.levels) assert.ok(len(strings[lang][k]) <= max, k);
    rows.push(lang + ' 최대 ' + worst + '/' + max);
  }
  console.log('말 길이:', rows.join(' · '));
});

test('증거·도장 카드: 이름 ko ≤12 / en ≤24, 한 줄 ko ≤40 / en ≤60 (도장 16 조합 포함)', () => {
  for (const lang of ['ko', 'en']) {
    const T = t(strings, lang), nm = lang === 'ko' ? 12 : 24, ln = lang === 'ko' ? 40 : 60;
    for (const [k, v] of Object.entries(strings[lang])) { if (!/^ev\./.test(k) || /^ev\.sight/.test(k)) continue; assert.ok(len(v) <= (/\.l$/.test(k) ? ln : nm), lang + ' ' + k + ' ' + len(v)); }
    for (const c of cd.cast) for (const s of cd.slots) {
      assert.ok(len(T('ev.sight', { name: T('name.' + c.id) })) <= nm); assert.ok(len(T('ev.sight.l', { place: T(s.place), tgt_name: T(s.target) })) <= ln);
    }
  }
  /* 카드 수: 증거 6 + 토비 1 + 말 사진 4 = 11 ≤ 14, 용의자당 말 카드 2 */
  assert.equal(cd.evidence.length + 1 + cd.slots.length, 11); assert.ok(11 <= cd.limits.cardsMax);
  assert.equal(cd.limits.talkMax, 2);
});

test('한국어 조사: 이름·대상 필드가 받침과 맞다', () => {
  for (const c of cd.cast) { const n = strings.ko['name.' + c.id]; assert.equal(strings.ko['name.' + c.id + '.topic'], n + R.josa(n, 'topic')); assert.equal(strings.ko['name.' + c.id + '.subj'], n + R.josa(n, 'subj')); }
  for (const s of cd.slots) for (const kind of ['subj', 'obj']) { const full = strings.ko[s.target + '.' + kind]; assert.equal(full.slice(-1), R.josa(full.slice(0, -1), kind), full); }
  /* en 은 조사가 없으니 세 형태가 같다 */
  for (const c of cd.cast) { const n = strings.en['name.' + c.id]; assert.equal(strings.en['name.' + c.id + '.topic'], n); assert.equal(strings.en['name.' + c.id + '.subj'], n); }
});

test('보기 4개: 길이가 비슷하고 정답만 튀지 않는다', () => {
  for (const lang of ['ko', 'en']) {
    const lens = cd.how.options.map(o => len(strings[lang]['how.' + o])), ans = len(strings[lang]['how.' + cd.how.answer]);
    assert.ok(Math.max(...lens) / Math.min(...lens) <= 1.5, lang + ' ' + lens);
    assert.ok(ans <= Math.max(...lens) && ans >= Math.min(...lens));
    cd.how.options.forEach(o => assert.ok(!/[()]/.test(strings[lang]['how.' + o])));
  }
});

test('도장·힌트·말에 결과 낱말·가림막 이름이 없다', () => {
  const bad = { ko: /보임|가림|가려|막힘|막힌|막혀|위쪽|아래쪽/, en: /\b(blocked|hidden|visible|above|below|unseen)\b/i };
  for (const lang of ['ko', 'en']) {
    for (const k of ['ev.toby', 'ev.toby.l', 'ev.sight', 'ev.sight.l']) assert.ok(!bad[lang].test(strings[lang][k]), k);
    for (const [k, v] of Object.entries(strings[lang])) assert.ok(!/병풍|걸개|folding screen|hanging chart/i.test(v), k + ': ' + v);
    for (const c of cd.cast) for (const s of cd.slots) { const x = strings[lang]['say.' + c.id]; assert.ok(!bad[lang].test(x), x); }
  }
});

test('설계 수치: 최고점 240 · 눈 간격 0.30m · 공개 60초 · 힌트 6×3', () => {
  const s = cd.score; assert.equal(s.who + s.A + s.B + s.where + s.how + s.speedMax, 240);
  const T = cd.cast.filter(c => c.cls === 'T'), S = cd.cast.filter(c => c.cls === 'S');
  assert.ok(Math.min(...T.map(c => c.eye)) - Math.max(...S.map(c => c.eye)) >= 0.3 - 1e-9);
  for (const c of cd.cast) assert.ok(Math.abs(c.eye - cd.bins[c.bin].eye) <= 0.03 + 1e-9);
  assert.equal(cd.reveal.at(-1).t + cd.reveal.at(-1).len, 60000); assert.equal(cd.hints.length, 6);
  assert.equal(cd.time.investigateMs, 360000); assert.equal(cd.limits.players, 12);
  assert.deepEqual(cd.forfeit, { ratio: 0.25, min: 1, max: 3, noPenaltyIfAllRight: false, includeAbstain: true, minPlayers: 2 });
  assert.equal(new Set(Object.values(cd.streams)).size, 5);
  assert.deepEqual(Object.values(cd.streams), [0xA5, 0x5A, 0x33, 0x77, 0x99]);
});

test('데이터에 변형 이름이 의미로 노출되지 않는다 (blocks 외에 L/U 없음)', () => {
  const s = JSON.stringify({ ...cd, blocks: null });
  assert.ok(!/"[LU]"/.test(s), '"L"/"U" 가 case.json 에 다른 곳에도 있다');
  assert.deepEqual(cd.blocks, { L: 'S', U: 'T' });
});

/* ── 린트 자체가 고장을 잡는가 ── */
function lintWith(mut) {
  const c = clone(cd), s = clone(strings), g = clone(geom), p = clone(plan);
  mut({ c, s, g, p });
  return R.lint(c, s, g, p).errors;
}
test('린트가 잡는다: 긴 말 · 빠진 키 · 결과 낱말 · 조사 오류 · 튀는 보기 · 이름 누설 힌트 · 변형 낱말', () => {
  assert.ok(lintWith(({ s }) => { s.ko['say.hale'] = '종이 칠 때 {place}에 있었네. 불빛에 {tgt} 번쩍했지. 그리고 정말 아주 오랫동안 그곳에 서서 지켜보았네 확실하게.'; }).some(e => /말 \[ko\]/.test(e)));
  assert.ok(lintWith(({ s }) => { s.en['say.maya'] = 'x'.repeat(90); }).some(e => /말 \[en\]/.test(e)));
  assert.ok(lintWith(({ s }) => { delete s.en['hint.m3.2']; }).some(e => /hint\.m3\.2/.test(e)));
  assert.ok(lintWith(({ s }) => { delete s.ko['ui.how']; }).some(e => /ui\.how/.test(e)));
  assert.ok(lintWith(({ s }) => { s.ko['ev.toby.l'] = '종 칠 때 · 창 위쪽에 보임'; }).some(e => /결과 낱말/.test(e)));
  assert.ok(lintWith(({ s }) => { s.en['ev.sight'] = "{name}'s view is blocked"; }).some(e => /결과 낱말/.test(e)));
  assert.ok(lintWith(({ s }) => { s.ko['name.hale.topic'] = '헤일는'; }).some(e => /조사/.test(e)));
  assert.ok(lintWith(({ s }) => { s.ko['tgt.q2.obj'] = '물주전자을'; }).some(e => /조사/.test(e)));
  assert.ok(lintWith(({ s }) => { s.ko['how.ice'] = '녹은 얼음이 천천히 문진을 아주 조금씩 미끄러지게 하여 결국 유리를 깼다'; }).some(e => /how 보기/.test(e)));
  assert.ok(lintWith(({ s }) => { s.en['hint.m1.2'] = 'Look for Hale at the clock.'; }).some(e => /이름/.test(e)));
  assert.ok(lintWith(({ s }) => { s.ko['hint.m4.1'] = '병풍 뒤를 보세요'; }).some(e => /변형/.test(e)));
  assert.ok(lintWith(({ s }) => { s.ko['rv.r1'] = '범인은 {nme}입니다.'; }).some(e => /알 수 없는 변수/.test(e)));
  assert.ok(lintWith(({ s }) => { s.ko['extra.only'] = 'x'; }).some(e => /en 에 없음/.test(e)));
  assert.ok(lintWith(({ s }) => { s.en['ev.shards'] = 'A very very long glass shards card name'; }).some(e => /증거/.test(e)));
});
test('린트가 잡는다: 사건 구조 · 기하 · 렌더 목록', () => {
  assert.ok(lintWith(({ c }) => { c.cast[0].cls = 'S'; c.cast[0].bin = 'S'; }).some(e => /cast/.test(e)));
  assert.ok(lintWith(({ c }) => { c.streams.l = c.streams.c; }).some(e => /독립 스트림/.test(e)));
  assert.ok(lintWith(({ c }) => { c.hides[0].id = 'T'; }).some(e => /hides/.test(e)));
  assert.ok(lintWith(({ c }) => { c.practice.l = 'oscar'; c.practice.c = 'hale'; }).some(e => /practice/.test(e)));
  assert.ok(lintWith(({ c }) => { c.reveal[2].len += 1; }).some(e => /reveal/.test(e)));
  assert.ok(lintWith(({ c }) => { c.hints[2].levels.pop(); }).some(e => /3단/.test(e)));
  assert.ok(lintWith(({ c }) => { c.slots[0].panos.r99 = 'x'; delete c.slots[0].panos.S; }).some(e => /파노 없음/.test(e)));
  assert.ok(lintWith(({ g }) => { delete g.pano.r10.targets.q1; }).some(e => /대상/.test(e)));
  assert.ok(lintWith(({ g }) => { delete g.pano.r10.blockers[0].layers.U; }).some(e => /레이어 없음/.test(e)));
  assert.ok(lintWith(({ p }) => { p.items = p.items.filter(i => i.id !== 'r41'); }).some(e => /r41/.test(e)));
  assert.ok(lintWith(({ c }) => { c.cast[2].eye = 1.55; }).some(e => /눈/.test(e)));
  assert.ok(lintWith(({ c }) => { c.how.answer = 'nope'; }).some(e => /how/.test(e)));
});
