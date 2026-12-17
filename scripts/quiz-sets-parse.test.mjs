/* 라이브 퀴즈 '내 문제' — 화면 쪽 순수 규칙 시험.
   실행: node --test scripts/quiz-sets-parse.test.mjs
   public/games/quiz/index.html 의 /*qset-parse:start*\/ … /*qset-parse:end*\/ 울타리를 꺼내 돌린다.
   * 붙여넣기 해석(qsParse): 메모장 형식(빈 줄로 문제 구분 · * 정답 · > 해설) · 엑셀/구글 시트(탭) · O/X 자동 인식 · 줄 번호가 붙은 오류
   * 고르게 끼우기(qsSpread): 내 문제 순서 유지 · 앞뒤로 몰리지 않음
   * 서버와 같은 판정: 같은 입력을 qsCheck 와 SQL _qset_norm(PGlite) 에 넣어 결과(정리된 글자·오류 종류)가 같은지 본다 — PGlite 가 없으면 이 묶음만 건너뛴다 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HTML = fs.readFileSync(path.join(ROOT, 'public/games/quiz/index.html'), 'utf8');
const A = HTML.indexOf('/*qset-parse:start*/'), B = HTML.indexOf('/*qset-parse:end*/');
assert.ok(A > 0 && B > A, '울타리 qset-parse 를 찾지 못함');
const QS = new Function(HTML.slice(A, B) + '\nreturn {QS_LIM,QS_OXL,qsClean,qsKey,qsCheck,qsOxOf,qsParse,qsSpread};')();
const { qsClean, qsCheck, qsParse, qsSpread } = QS;

test('메모장 형식: 질문 · 보기 · * 정답 · > 해설, 빈 줄로 구분 (한국어 도움말 예시 그대로)', () => {
  const ex = '우리 회사가 세워진 해는?\n*2015\n2012\n2018\n> 창립 기념일은 3월 2일\n\n사무실은 3층이다\n*O\nX';
  const r = qsParse(ex, 'ko');
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.items, [
    { q: '우리 회사가 세워진 해는?', o: ['2015', '2012', '2018'], c: 0, h: '창립 기념일은 3월 2일' },
    { q: '사무실은 3층이다', o: ['O', 'X'], c: 0, t: 'ox' },
  ]);
});

test('O/X 는 그 언어의 표기로 바꾸고 정답은 맞다/아니다 쪽을 따라간다', () => {
  assert.deepEqual(qsParse('Our office is on the 3rd floor\nTrue\n*False', 'en').items,
    [{ q: 'Our office is on the 3rd floor', o: ['True', 'False'], c: 1, t: 'ox' }]);
  assert.deepEqual(qsParse('La oficina está en el tercer piso\n*Falso\nVerdadero', 'es').items,
    [{ q: 'La oficina está en el tercer piso', o: ['Verdadero', 'Falso'], c: 1, t: 'ox' }]);
  assert.deepEqual(qsParse('사무실은 3층이다\n아니다\n*맞다', 'ko').items,
    [{ q: '사무실은 3층이다', o: ['O', 'X'], c: 0, t: 'ox' }]);
  /* 두 보기가 같은 쪽(둘 다 '맞다' 류)이면 O/X 가 아니라 평범한 객관식으로 남는다 */
  assert.equal(qsParse('Q\n*True\n참', 'ko').items[0].t, undefined);
});

test('번호·글머리표를 떼고, 정답 표시는 앞(*·✓)이나 끝( *) 어느 쪽이든 받는다', () => {
  const t = '1. 수도는?\n① 부산\n② 서울 *\n③ 대구\n\nQ2) 가장 큰 행성은?\n- 화성\n✓ 목성\n- 금성\n\n3. 2.5 + 2.5 = ?\na) 4\n*b) 5';
  const r = qsParse(t, 'ko');
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.items.map(x => [x.q, x.o, x.c]), [
    ['수도는?', ['부산', '서울', '대구'], 1],
    ['가장 큰 행성은?', ['화성', '목성', '금성'], 1],
    ['2.5 + 2.5 = ?', ['4', '5'], 1],
  ]);
  /* 숫자로 시작하는 질문(공백 없는 '2.5') 은 번호로 오인하지 않는다 */
  assert.equal(qsParse('2.5배는?\n*5\n4', 'ko').items[0].q, '2.5배는?');
});

test('엑셀·구글 시트(탭): 머리글 줄은 건너뛰고 질문|정답|오답1~3|해설', () => {
  const t = '질문\t정답\t오답1\t오답2\t오답3\t해설\n팀장님 고향은?\t부산\t대구\t광주\t\t작년 송년회 때 들음\n"따옴표 ""테스트"""\tA\tB\n\n막내 이름은?\t\t민수\t철수';
  const r = qsParse(t, 'ko');
  assert.deepEqual(r.items, [
    { q: '팀장님 고향은?', o: ['부산', '대구', '광주'], c: 0, h: '작년 송년회 때 들음' },
    { q: '따옴표 "테스트"', o: ['A', 'B'], c: 0 },
  ]);
  assert.deepEqual(r.errors, [{ line: 5, why: 'correct' }]);
});

test('틀린 덩어리는 시작 줄 번호와 이유를 알려 주고, 나머지는 그대로 받는다', () => {
  const t = [
    '정답 두 개', '*A', '*B', '',          // 1
    '정답 없음', 'A', 'B', '',              // 5
    '보기 다섯', '*1', '2', '3', '4', '5', '',  // 9
    '같은 보기', '*Ａ', 'a', '',            // 16
    'x'.repeat(241), '*A', 'B', '',         // 20
    '보기 하나', '*A', '',                  // 24
    '괜찮은 문제', '*A', 'B',               // 27
  ].join('\n');
  const r = qsParse(t, 'ko');
  assert.deepEqual(r.errors, [
    { line: 1, why: 'correct' }, { line: 5, why: 'correct' }, { line: 9, why: 'opts' },
    { line: 16, why: 'dup' }, { line: 20, why: 'text' }, { line: 24, why: 'opts' },
  ]);
  assert.deepEqual(r.items, [{ q: '괜찮은 문제', o: ['A', 'B'], c: 0 }]);
});

test('Windows 줄바꿈·빈칸 많은 붙여넣기도 같은 결과', () => {
  const a = qsParse('Q1\r\n*A\r\nB\r\n\r\n\r\n\r\nQ2\r\nC\r\n*D', 'en');
  const b = qsParse('  Q1  \n *A \nB\n   \nQ2\nC\n*D\n', 'en');
  assert.deepEqual(a, b);
  assert.equal(a.items.length, 2);
  assert.deepEqual(qsParse('', 'ko'), { items: [], errors: [] });
  assert.deepEqual(qsParse('\n\n  \n', 'ko'), { items: [], errors: [] });
});

test('qsClean: 질문은 여러 줄(빈 줄은 한 번까지), 보기·제목은 한 줄 · 보이지 않는 글자 제거', () => {
  assert.equal(qsClean('팀장님 고향은?\r\n\r\n\r\n\t부산?\u200b ', true), '팀장님 고향은?\n\n부산?');
  assert.equal(qsClean('  A \n  B\u3000\u00a0C\u2028', false), 'A B C');
  assert.equal(qsClean(null), '');
  assert.equal(qsClean('\ufeffx\u0007y'), 'xy');
});

test('qsSpread: 내 문제는 만든 순서대로, 앞뒤에 몰리지 않고 고르게', () => {
  const base = Array.from({ length: 10 }, (_, i) => 'b' + i), mine = ['m0', 'm1', 'm2'];
  const out = qsSpread(base, mine);
  assert.equal(out.length, 13);
  assert.deepEqual(out.filter(x => x[0] === 'm'), mine);
  assert.deepEqual(out.filter(x => x[0] === 'b'), base);
  const at = mine.map(m => out.indexOf(m));
  assert.ok(at[0] > 0 && at[2] < 12, '첫·마지막 자리에 몰림: ' + at);
  assert.ok(at[1] - at[0] >= 3 && at[2] - at[1] >= 3, '간격이 고르지 않음: ' + at);
  assert.deepEqual(qsSpread([], mine), mine);
  assert.deepEqual(qsSpread(base, []), base);
  for (let n = 0; n <= 60; n += 7) for (let m = 1; m <= 60 - n; m += 5) {
    const r = qsSpread(Array.from({ length: n }, (_, i) => 'b' + i), Array.from({ length: m }, (_, i) => 'm' + i));
    assert.equal(r.length, n + m); assert.ok(!r.includes(undefined), n + '+' + m);
  }
});

/* ── 서버와 같은 판정 ── */
const PG = 'C:/code/python/umteo-site-publish/node_modules/@electric-sql/pglite';
let PGlite = null;
try { ({ PGlite } = await import(pathToFileURL(path.join(PG, 'dist/index.js')).href)); }
catch (e) { console.log('SKIP(서버 비교): PGlite 없음 — ' + e.message); }

test('qsCheck 와 서버 _qset_norm 이 같은 글자로 정리하고 같은 이유로 거절한다', { skip: !PGlite }, async () => {
  const db = new PGlite();
  /* 마이그레이션 끝의 자가 시험이 JWT 클레임으로 계정을 바꿔 가며 돌기 때문에 auth.uid() 는 Supabase 와 같은 방식이어야 한다 */
  await db.exec(`create role anon; create role authenticated; create schema auth; create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''),
                      (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'))::uuid $$;`);
  await db.exec(fs.readFileSync(path.join(ROOT, 'supabase/migrations/2026-12-17-quiz-sets.sql'), 'utf8'));
  const W = ['  앞뒤 빈칸  ', 'A\tB', '줄\n바꿈', '여러\n\n\n\n빈 줄', '\u200b보이지않음\ufeff', 'ｆｕｌｌ', 'FULL', '😀 이모지', '"따옴표" \\역슬래시',
    'x'.repeat(80), 'x'.repeat(81), 'x'.repeat(240), 'x'.repeat(241), ' ', '', 'Ⅳ', 'iv', 'İstanbul', 'é', 'é'];
  const cases = [];
  for (const q of W) cases.push({ q, o: ['A', 'B'], c: 0 });
  for (let i = 0; i < W.length; i++) for (let j = 0; j < W.length; j += 3) cases.push({ q: 'Q', o: [W[i], W[j]], c: 1 });
  for (const h of W) cases.push({ q: 'Q', o: ['A', 'B'], c: 0, h });
  cases.push(
    { q: 'Q', o: ['O', 'X'], c: 1, t: 'ox' }, { q: 'Q', o: ['A', 'B', 'C'], c: 0, t: 'ox' }, { q: 'Q', o: ['A', 'B'], c: 0, t: 'mc' },
    { q: 'Q', o: ['A'], c: 0 }, { q: 'Q', o: ['A', 'B', 'C', 'D', 'E'], c: 0 }, { q: 'Q', o: ['A', 'B'], c: 2 }, { q: 'Q', o: ['A', 'B'], c: -1 },
    { q: 'Q', o: ['A', 'B'], c: 1.5 }, { q: 'Q', o: ['A', 'B'], c: '1' }, { q: 'Q', o: ['A', 2], c: 0 }, { q: 3, o: ['A', 'B'], c: 0 },
    { q: 'Q', o: 'AB', c: 0 }, { q: 'Q', o: ['A', 'B'], c: 0, h: 5 }, { q: 'Q', o: ['A', 'B'], c: 0, h: null }, { o: ['A', 'B'], c: 0 });
  let same = 0;
  for (const x of cases) {
    const r = (await db.query('select public._qset_norm($1::jsonb) as r', [JSON.stringify([x])])).rows[0].r;
    const mine = qsCheck(x);
    const server = r.ok ? { q: r.qs[0] } : { why: r.why || r.err };
    assert.deepEqual(mine, server, 'case ' + JSON.stringify(x));
    same++;
  }
  assert.ok(same > 100, '비교한 경우 수 ' + same);
});
