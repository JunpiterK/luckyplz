// 등장인물·증인 등록 시험 — node --test scripts/frontier/cast.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(here, 'src');
const read = (f) => readFileSync(path.join(SRC, f), 'utf8');
const LANGS = ['ko', 'en', 'ja', 'zh', 'es', 'pt'];
const len = (s) => [...s].length;

function loadData() {
  delete globalThis.SZF;
  vm.runInThisContext(read('10-core.js'), { filename: '10-core.js' });
  vm.runInThisContext(read('20-data.js'), { filename: '20-data.js' });
  return globalThis.SZF;
}
function loadCast() {
  const Z = loadData();
  globalThis.window = globalThis;
  vm.runInThisContext(read('21-cast.js'), { filename: '21-cast.js' });
  delete globalThis.window;
  return Z;
}

test('cast: pilots, delegates and the expression grid', () => {
  const Z = loadCast(); const C = Z.cast;
  assert.deepEqual(C.PILOTS, ['kai', 'sena']);
  ['bora', 'theo', 'neri', 'kesi', 'haru', 'ode'].forEach((id) => assert.ok(C.get(id), id));
  assert.equal(C.voiceOf('commons'), 'neri'); assert.equal(C.voiceOf('league'), 'kesi');
  assert.equal(C.voiceOf('assembly'), 'haru'); assert.equal(C.voiceOf('choir'), 'ode');
  assert.equal(C.avatarOf('league'), 'a-league'); assert.equal(C.avatarOf('free'), 'a-guest');
  assert.deepEqual(C.cell('smile'), [0, 0]); assert.deepEqual(C.cell('wince'), [3, 2]); assert.deepEqual(C.cell('nope'), [0, 0]);
  assert.ok(C.pilot() === 'kai' || C.pilot() === 'sena');
  // 모르는 조종사 id 는 무시한다
  Z.save.commit((s) => { s.set.pilot = 'zzz'; });
  assert.ok(C.PILOTS.indexOf(C.pilot()) >= 0);
  Z.save.commit((s) => { s.set.pilot = 'sena'; });
  assert.equal(C.pilot(), 'sena');
});

test('data: pilot lines are short radio reports, no animals; welcome lines in six languages', () => {
  const Z = loadData(); const D = Z.data;
  assert.equal(D.STORY.lucky, undefined);
  assert.equal(D.STORY.pilot.win.length, 6); assert.equal(D.STORY.pilot.fail.length, 6);
  [...D.STORY.pilot.win, ...D.STORY.pilot.fail].forEach((l) => {
    assert.ok(len(l.ko) <= 24, l.ko); assert.ok(len(l.en) <= 40, l.en);
    assert.ok(!/대나무|꼬리|발바닥|bamboo|tail|paw|럭키|lucky|panda/i.test(l.ko + l.en), l.ko);
  });
  D.STORY.pilot.fail.forEach((l) => assert.ok(!/죽|death|dead|die/i.test(l.ko + l.en)));
  ['commons', 'league', 'assembly', 'choir'].forEach((b) => {
    const w = D.BLOCS[b].welcome;
    LANGS.forEach((l) => { assert.ok(w[l] && w[l].length > 3, b + ':' + l); });
    assert.ok(len(w.ko) <= 24, w.ko); assert.ok(len(w.en) <= 40, w.en);
  });
});

test('witness: every wt.* key exists in all six languages', () => {
  const src = read('44-witness.js');
  const m = /SZF\.i18n\.add\((\{[\s\S]*?\n\})\);/.exec(src);
  assert.ok(m, 'i18n table');
  const T = vm.runInNewContext('(' + m[1] + ')');
  const keys = Object.keys(T.ko);
  LANGS.forEach((l) => {
    assert.deepEqual(Object.keys(T[l]).sort(), keys.slice().sort(), l);
    keys.forEach((k) => assert.ok(T[l][k] && T[l][k].length > 0, l + ':' + k));
  });
  // 연합 고르기 화면의 한글 글자 수(제목·한 줄·직함·이름·연합명·신조·환영·단추) — 화면은 이만큼만 보인다
  const Z = loadData(); const B = Z.data.BLOCS;
  const worst = Math.max(...['commons', 'league', 'assembly', 'choir'].map((b) =>
    len(T.ko['wt.sp']) + len(T.ko['wt.blocs']) + len(T.ko['wt.role.' + b]) + 6 + len(B[b].name.ko) + len(B[b].motto.ko) + len(B[b].welcome.ko) + len(T.ko['wt.start'])));
  assert.ok(worst <= 100, 'bloc screen text ' + worst);
});

test('hub sources no longer mention the red panda or a Lucky face', () => {
  const bad = /럭키|레서판다|red panda|\bLucky\b|ui\.lucky|szf-lucky|STORY\.lucky/;
  readdirSync(SRC).forEach((f) => {
    const t = read(f).replace(/luckyplz/g, '');
    if (/^70-/.test(f)) return;                       // 다른 모듈(사회) — 'https://luckyplz.com' 만 있다
    assert.ok(!bad.test(t), f);
  });
});
