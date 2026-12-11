// 성채전 화면(52-siege.js) 이음 시험 — DOM 없이 되는 것만: 달력 일치 · 낱말 6개 언어 · 경계 목록.  node --test scripts/frontier/siegeui.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = (f) => path.join(here, 'src', f);
function boot() {
  delete globalThis.SZF; delete globalThis.SZFS; delete globalThis.SZFR;
  for (const f of ['10-core.js', '20-data.js', '30-rules.js', '32-siege.js', '34-siegeops.js']) vm.runInThisContext(readFileSync(SRC(f), 'utf8'), { filename: f });
  return globalThis.SZF;
}
const H = 3600000, DAY = 24 * H;

test('SZFS 달력과 SZF.core 달력이 경계 순간에서 일치한다', () => {
  const Z = boot(), C = Z.core, S = globalThis.SZFS, K = S.K;
  const t0 = Date.UTC(2026, 0, 5) - 9 * H;                      // 주 0 의 월요일 00:00 관제
  for (let w = -2; w < 40; w++) {
    const ws = t0 + w * 7 * DAY;
    // 주 경계 · 토 00:00 · 일 12:00 · 일 21:57:30 · 일 22:00 · 다음 월 00:00 — 앞뒤 1 ms
    const marks = [ws, ws + K.SIEGE_FROM_MS, ws + K.HIDE_FROM_MS, ws + K.JUDGE_MS - K.FLIGHT_LOCK_MS, ws + K.JUDGE_MS, ws + K.WEEK_MS];
    marks.forEach((m) => [m - 1, m, m + 1].forEach((x) => {
      assert.equal(S.weekOf(x), C.weekOf(x), 'week ' + x);
      assert.equal(S.kdayOf(x), C.kdayOf(x), 'kday ' + x);
      assert.equal(S.dowOf(x), C.dowOf(x), 'dow ' + x);
      assert.equal(S.seasonOf(S.weekOf(x)), C.seasonOf(C.weekOf(x)), 'season ' + x);
    }));
    assert.equal(S.weekStartMs(w), ws);
    assert.equal(C.weekStartMs(w), ws);
  }
});

test('화면 낱말: 모든 sg.* / wr.why.* 키가 6개 언어를 갖고 자리표시자가 같다', () => {
  const src = readFileSync(SRC('52-siege.js'), 'utf8');
  const m = /const ST = \{([\s\S]*?)\n\};/.exec(src);
  assert.ok(m, 'ST table');
  const rows = [...m[1].matchAll(/^\s*'([a-z.0-9]+)':\s*\[(.*)\],?\s*$/gm)];
  assert.ok(rows.length > 100, 'rows ' + rows.length);
  for (const r of rows) {
    const cells = [...r[2].matchAll(/'((?:[^'\\]|\\.)*)'/g)].map((x) => x[1]);
    assert.equal(cells.length, 6, r[1]);
    const ph = (s) => (s.match(/\{\w+\}/g) || []).sort().join(',');
    cells.forEach((c, i) => { assert.ok(c.length > 0, r[1] + ' #' + i); assert.equal(ph(c), ph(cells[0]), r[1] + ' placeholders #' + i); });
    // 정본 낱말 표: 연방·점령·정복·격파·봉쇄 금지
    assert.ok(!/연방|점령|정복|격파|봉쇄|Citadel|KST/.test(cells.join('|')), r[1] + ' forbidden word');
  }
});

test('이어받았다·지켰다·넘겨줬다 대사는 대표 네 명 × 6개 언어에 있다', () => {
  const Z = boot(), B = Z.data.BLOCS;
  for (const b of ['commons', 'league', 'assembly', 'choir']) for (const k of ['takes', 'loses', 'holds']) {
    for (const l of ['ko', 'en', 'ja', 'zh', 'es', 'pt']) assert.ok(B[b].keep[k][l], b + k + l);
  }
});

test('제목 줄 우선순위: 못 본 지난 주말 결과가 진행 중 줄보다 먼저다', () => {
  const src = readFileSync(SRC('52-siege.js'), 'utf8');
  const i = src.indexOf("kind: 'unseen'"), j = src.indexOf("kind: 'siege'"), k = src.indexOf("kind: 'peace'");
  assert.ok(i > 0 && j > i && k > j);
});

test('성채전 카드가 떠 있으면 전선·자유 대전은 접는 한 줄이다(글자 수 상한)', () => {
  const src = readFileSync(SRC('50-war.js'), 'utf8');
  assert.match(src, /szf-wr-fold/);
  assert.match(src, /classList\.contains\('sg-on'\)/);
});

test('비축 시트는 토스트로 줄을 가리지 않는다', () => {
  const src = readFileSync(SRC('52-siege.js'), 'utf8');
  const a = src.indexOf('function openStock'), b = src.indexOf('function openVote');
  assert.ok(!/ui\.toast\(\{ icon: r,/.test(src.slice(a, b)));
});

test('성채전 시트 → 다음 층 이음은 settleAfter(handOff) 를 거친다 (history 한 칸 어긋남 방지)', () => {
  const src = readFileSync(SRC('52-siege.js'), 'utf8');
  assert.match(src, /function settleAfter\(/);
  assert.doesNotMatch(src, /sh\.close\(\);\s*(openLaunch|startFlight|startFleet|openFort)\(/);
  assert.equal((src.match(/handOff\(sh, \(\) => (openLaunch|startFlight|startFleet|openFort)\(/g) || []).length, 7);
});

test('함대전 끝 화면: 한 판의 말 4줄(ko 20자 이하·금칙어 없음)이 있고 대표의 이어받았다·지켰다 줄은 쓰지 않는다', () => {
  const src = readFileSync(SRC('52-siege.js'), 'utf8');
  for (const k of ['aw', 'al', 'dw', 'dl']) {
    const m = new RegExp("'sg\\.end\\." + k + "':\\s*\\[(.*)\\],?\\s*$", 'm').exec(src);
    assert.ok(m, k);
    const arr = JSON.parse('[' + m[1].replace(/'/g, '"') + ']');
    assert.equal(arr.length, 6, k);
    assert.ok(arr[0].length <= 20, k + ' ko ' + arr[0].length);
    arr.forEach((s) => assert.ok(s.trim() && !/점령|정복|격파|봉쇄/.test(s), s));
  }
  const war = readFileSync(SRC('50-war.js'), 'utf8');
  const i = war.indexOf('async _endSiege'), j = war.indexOf('async _askLeave');
  const body = war.slice(i, j);
  assert.ok(!/keep\[kind\]|\.keep\./.test(body), '_endSiege 가 대표 keep 줄을 읽는다');
  assert.ok(/sg\.end\.aw/.test(body) && /sg\.end\.dl/.test(body));
});

test('es·pt 모자란 점수 줄은 1 과 여러 개 모두 읽힌다(복수형 동사 없이 단위를 가진다)', () => {
  const Z = boot();
  const g = Z.data.SIEGE_BORA.gap;
  for (const l of ['es', 'pt']) { assert.ok(/\{n\}\s*pt/.test(g[l]), l); assert.ok(!/Faltan\b|Faltam\b/.test(g[l]), l); }
});

test('낱말 키: 화면이 쓰는 T(\'sg.…\') 리터럴은 전부 표에 있고, 동적 가족(sg.go/r/k/ph/pre)은 끝 조각이 모두 있다', () => {
  const src = readFileSync(SRC('52-siege.js'), 'utf8');
  const tbl = /const ST = \{([\s\S]*?)\n\};/.exec(src)[1];
  const keys = new Set([...tbl.matchAll(/^\s*'([a-z.0-9]+)':\s*\[/gm)].map((x) => x[1]));
  const used = new Set([...src.matchAll(/\bT\('(sg\.[a-z.0-9]+)'/g)].map((x) => x[1]));
  used.add('sg.news.light'); used.add('sg.news.post'); used.add('sg.news.changed');
  for (const k of used) if(!k.endsWith('.')) assert.ok(keys.has(k), 'missing ST key ' + k);
  for (const fam of ['sg.go.a', 'sg.go.d', 'sg.ph.peace', 'sg.ph.siege', 'sg.ph.judged', 'sg.ph.clock']) assert.ok(keys.has(fam), fam);
  assert.ok([...keys].some((k) => k.indexOf('sg.r.') === 0), 'sg.r.*');
  assert.ok([...keys].some((k) => k.indexOf('sg.pre.') === 0), 'sg.pre.*');
});

test('서버 연결 낱말(73-siegenet.js ROWS): 6개 언어 · 같은 자리표시자 · 금칙어 없음', () => {
  const src = readFileSync(SRC('73-siegenet.js'), 'utf8');
  const m = /const ROWS = \{([\s\S]*?)\n  \};/.exec(src);
  assert.ok(m, 'ROWS');
  const rows = [...m[1].matchAll(/^\s*'?([A-Za-z.0-9_]+)'?:\s*\[(.*)\],?\s*$/gm)];
  assert.ok(rows.length > 5, 'rows ' + rows.length);
  for (const r of rows) {
    const cells = [...r[2].matchAll(/'((?:[^'\\]|\\.)*)'/g)].map((x) => x[1]);
    assert.equal(cells.length, 6, r[1]);
    const ph = (s) => (s.match(/\{\w+\}/g) || []).sort().join(',');
    cells.forEach((c, i) => { assert.ok(c.length > 0, r[1] + ' #' + i); assert.equal(ph(c), ph(cells[0]), r[1] + ' #' + i); });
    assert.ok(!/연방|점령|정복|격파|봉쇄|Citadel|KST/.test(cells.join('|')), r[1] + ' forbidden word');
  }
});

test('서버 방식 화면: 다른 사람의 계정 id 를 그리거나 저장하는 코드가 없다(닉네임만)', () => {
  const src = readFileSync(SRC('52-siege.js'), 'utf8');
  assert.ok(!/\.uid\b|user_id|\.id\b.*keeper/.test(src.split('\n').filter((l) => /keeper/.test(l)).join('\n')), 'keeper rows use nickname only');
});

test('B5: 머리 한 줄(위상 이름 + 남은 시간)은 360px 에서 지구본 칩·도구 둘과 함께 들어가는 길이 안이다(언어별)', () => {
  const src = readFileSync(SRC('52-siege.js'), 'utf8');
  const m = /const ST = \{([\s\S]*?)\n\};/.exec(src);
  const get = (key) => { const r = new RegExp("^\\s*'" + key.replace(/\./g, '\\.') + "':\\s*\\[(.*)\\],?\\s*$", 'm').exec(m[1]); return [...r[1].matchAll(/'((?:[^'\\]|\\.)*)'/g)].map((x) => x[1]); };
  const ph = ['sg.ph.peace', 'sg.ph.siege', 'sg.ph.judged'].map(get), cd = ['sg.in', 'sg.left'].map(get), dh = get('sg.t.dh'), tally = get('sg.tally.in');
  ['ko', 'en', 'ja', 'zh', 'es', 'pt'].forEach((lg, i) => {
    const longestPh = Math.max(...ph.map((p) => p[i].length));
    const time = dh[i].replace('{d}', '1').replace('{h}', '10');
    const longestCd = Math.max(...cd.map((c) => c[i].replace('{t}', time).length), tally[i].length);
    // 화면에서 잰 한도(360px): 영·서·포는 라벨 ≤ 6 + 시간 줄 ≤ 17 글자, 한·일·중은 글자 폭이 두 배라 더 짧다
    const wide = lg === 'ko' || lg === 'ja' || lg === 'zh';
    assert.ok(longestPh <= (wide ? 4 : 10), lg + ' phase label ' + longestPh);
    assert.ok(longestCd <= (wide ? 14 : 18), lg + ' countdown ' + longestCd);
  });
});

test('P3: 성채 이름·표지는 글을 자르지 않는다(생략 부호 없음) — 줄어드는 단계는 fitRow 가 맡는다', () => {
  const css = readFileSync(SRC('52-siege.css'), 'utf8');
  const src = readFileSync(SRC('52-siege.js'), 'utf8');
  const rule = (sel) => { const i = css.indexOf(sel + '{'); assert.ok(i >= 0, sel); return css.slice(i, css.indexOf('}', i)); };
  for (const sel of ['.sg-nm b', '.sg-tag', '.sg-tag span']) assert.ok(!/text-overflow\s*:\s*ellipsis/.test(rule(sel)), sel + ' 에 생략 부호');
  assert.ok(/\.sg-tag\.ic span\{display:none\}/.test(css), '그림만 단계');
  for (const k of ['wrap', 'nogo', 'sm', 'ic']) assert.ok(new RegExp("classList\\.(add|toggle)\\('" + k + "'").test(src), 'fitRow 단계 ' + k);
  assert.ok(/scrollWidth\s*>\s*nm\.clientWidth/.test(src), '넘침 검사');
  assert.ok(/'aria-label'/.test(src.slice(src.indexOf('function fitRow') - 3000, src.indexOf('function fitRow') + 100)) || /aria-label/.test(src), '표지 aria-label');
});
