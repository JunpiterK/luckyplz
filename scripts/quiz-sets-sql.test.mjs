/* 라이브 퀴즈 '내 문제' 세트 SQL 시험 — PGlite(없으면 건너뜀).
   실행: node --test scripts/quiz-sets-sql.test.mjs
   * 마이그레이션 자가 시험이 (full) 로 통과하고, 두 번 돌려도 같다(멱등 — 이미 있는 세트가 남는다)
   * is_active()·profiles 가 없는 DB 에서도 적용된다(동적 조회)
   * 실제 API 와 같은 역할로 부른다: authenticated 는 RPC 만, anon 은 RPC 도 못 부른다, 표 직접 읽기는 둘 다 막힌다 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PG = 'C:/code/python/umteo-site-publish/node_modules/@electric-sql/pglite';
let PGlite = null;
try { ({ PGlite } = await import(pathToFileURL(path.join(PG, 'dist/index.js')).href)); }
catch (e) { console.log('SKIP: PGlite 없음(' + PG + ') — ' + e.message); }

const SQL = fs.readFileSync(path.join(ROOT, 'supabase/migrations/2026-12-17-quiz-sets.sql'), 'utf8');
const AUTH = `
create role anon; create role authenticated;
create schema auth;
grant usage on schema auth to anon, authenticated;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''),
                  (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'))::uuid $$;
grant execute on function auth.uid() to anon, authenticated;
grant usage on schema public to anon, authenticated;`;
const PROFILES = `
create table public.profiles (id uuid primary key references auth.users (id) on delete cascade, nickname text, banned_at timestamptz);
create function public.is_active() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select banned_at is null from public.profiles where id = auth.uid()), true) $$;`;

const U1 = '11111111-1111-4111-8111-111111111111', U2 = '22222222-2222-4222-8222-222222222222';
const S1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', S2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

async function fresh(withProfiles = true){
  const db = new PGlite();
  await db.exec(AUTH + (withProfiles ? PROFILES : ''));
  await db.exec(`insert into auth.users (id) values ('${U1}'), ('${U2}')`);
  return db;
}
const lastRow = res => res[res.length - 1].rows[0];
/* PostgREST 처럼: 역할 + JWT 클레임을 세우고 RPC 하나를 부른다 */
async function call(db, role, uid, fn, args = []){
  await db.exec(`reset role; select set_config('request.jwt.claims', ${uid ? `'${JSON.stringify({ sub: uid, role })}'` : `''`}, false);
                 select set_config('request.jwt.claim.sub', '${uid || ''}', false); set role ${role};`);
  try {
    const ph = args.map((_, i) => '$' + (i + 1)).join(', ');
    const r = await db.query(`select public.${fn}(${ph}) as r`, args);
    return r.rows[0].r;
  } finally { await db.exec('reset role'); }
}
const Q = (q, o, c, extra = {}) => ({ q, o, c, ...extra });

test('마이그레이션: 자가 시험 (full) · 확인 select 전부 true · 멱등', { skip: !PGlite }, async () => {
  const db = await fresh();
  const row = lastRow(await db.exec(SQL));
  assert.match(row.selftest, /^ok \d+ checks \(full\)$/);
  assert.deepEqual({ ...row, selftest: 'x' }, { selftest: 'x', selftest_full: true, funcs_ok: true, tables_rls: true, anon_locked: true, auth_open: true });
  assert.equal((await db.query('select count(*)::int c from public.qlive_sets')).rows[0].c, 0, '자가 시험 행이 남지 않는다');
  assert.equal((await db.query('select count(*)::int c from auth.users')).rows[0].c, 2, '가짜 계정이 남지 않는다');
  // 실제 세트를 하나 두고 다시 적용
  const r = await call(db, 'authenticated', U1, 'qset_save', [S1, 0, '남는 세트', JSON.stringify([Q('q', ['a', 'b'], 0)])]);
  assert.equal(r.ok, true);
  const again = lastRow(await db.exec(SQL));
  assert.equal(again.selftest_full, true);
  const got = await call(db, 'authenticated', U1, 'qset_get', [S1]);
  assert.equal(got.set.title, '남는 세트', '다시 적용해도 기존 세트가 남는다');
});

test('is_active·profiles 없는 DB 에서도 적용된다', { skip: !PGlite }, async () => {
  const db = await fresh(false);
  const row = lastRow(await db.exec(SQL));
  assert.equal(row.selftest_full, true);
  const r = await call(db, 'authenticated', U1, 'qset_save', [S1, 0, 't', '[]']);
  assert.equal(r.ok, true);
});

test('역할: 손님은 RPC·표 모두 막힘, 로그인 사용자는 RPC 만', { skip: !PGlite }, async () => {
  const db = await fresh();
  await db.exec(SQL);
  await assert.rejects(call(db, 'anon', null, 'qset_list'), /permission denied/);
  await assert.rejects(call(db, 'anon', null, 'qset_save', [S1, 0, 't', '[]']), /permission denied/);
  await assert.rejects(call(db, 'authenticated', U1, '_qset_norm', ['[]']), /permission denied/);
  await db.exec(`set role authenticated`);
  await assert.rejects(db.query('select * from public.qlive_sets'), /permission denied/);
  await assert.rejects(db.query(`insert into public.qlive_set_rate (owner, win, cnt) values ('${U1}', now(), 0)`), /permission denied/);
  await db.exec('reset role');
  const list = await call(db, 'authenticated', U1, 'qset_list');
  assert.deepEqual(list, { ok: true, sets: [], max: 50 });
  // 로그인 역할이어도 JWT 에 sub 가 없으면 login
  assert.equal((await call(db, 'authenticated', null, 'qset_list')).err, 'login');
});

test('세트 흐름: 만들기 → 읽기 → 고치기 → 충돌 → 남의 세트 → 삭제', { skip: !PGlite }, async () => {
  const db = await fresh();
  await db.exec(SQL);
  const qs = [Q('  팀장님 고향은?\n\n\n부산?  ', ['서울', ' 부산 ', '대구', '광주'], 1, { h: ' 부산 사나이 ' }), Q('회의는 9시', ['O', 'X'], 1, { t: 'ox' })];
  let r = await call(db, 'authenticated', U1, 'qset_save', [S1, 0, '송년회', JSON.stringify(qs)]);
  assert.deepEqual({ ok: r.ok, rev: r.rev, n: r.n }, { ok: true, rev: 1, n: 2 });
  r = await call(db, 'authenticated', U1, 'qset_get', [S1]);
  assert.deepEqual(r.set.questions, [
    { q: '팀장님 고향은?\n\n부산?', o: ['서울', '부산', '대구', '광주'], c: 1, h: '부산 사나이' },
    { q: '회의는 9시', o: ['O', 'X'], c: 1, t: 'ox' }]);
  // 응답을 못 받고 같은 저장을 다시 보내도 ok
  r = await call(db, 'authenticated', U1, 'qset_save', [S1, 0, '송년회', JSON.stringify(qs)]);
  assert.equal(r.ok, true); assert.equal(r.rev, 1);
  r = await call(db, 'authenticated', U1, 'qset_save', [S1, 1, '송년회 v2', JSON.stringify(qs)]);
  assert.equal(r.rev, 2);
  r = await call(db, 'authenticated', U1, 'qset_save', [S1, 1, '다른 기기에서', JSON.stringify(qs)]);
  assert.deepEqual(r, { ok: false, err: 'stale', rev: 2 });
  // 남의 세트는 없는 것과 같은 답
  for (const [fn, args] of [['qset_get', [S1]], ['qset_save', [S1, 0, 'x', '[]']], ['qset_used', [S1]]]) {
    const o = await call(db, 'authenticated', U2, fn, args);
    assert.equal(o.err, 'not_found', fn + ' 남의 세트');
  }
  // 고치기(base_rev>0)는 남의 세트든 없는 세트든 똑같이 gone — 있는지 드러나지 않는다
  assert.equal((await call(db, 'authenticated', U2, 'qset_save', [S1, 2, 'x', '[]'])).err, 'gone');
  assert.equal((await call(db, 'authenticated', U2, 'qset_save', ['00000000-0000-4000-8000-0000000000ee', 2, 'x', '[]'])).err, 'gone');
  assert.equal((await call(db, 'authenticated', U2, 'qset_delete', [S1])).deleted, false);
  assert.equal((await call(db, 'authenticated', U2, 'qset_list')).sets.length, 0);
  // 목록·사용
  assert.equal((await call(db, 'authenticated', U1, 'qset_used', [S1])).ok, true);
  r = await call(db, 'authenticated', U1, 'qset_list');
  assert.equal(r.sets.length, 1);
  assert.equal(r.sets[0].title, '송년회 v2'); assert.equal(r.sets[0].plays, 1); assert.equal(r.sets[0].n, 2);
  assert.equal(r.sets[0].first, '팀장님 고향은?\n\n부산?');
  assert.ok(r.sets[0].used > 0 && r.sets[0].upd > 0);
  // 삭제 → 그 rev 로 저장하면 gone
  assert.equal((await call(db, 'authenticated', U1, 'qset_delete', [S1])).deleted, true);
  assert.equal((await call(db, 'authenticated', U1, 'qset_save', [S1, 2, 'x', '[]'])).err, 'gone');
  // 계정을 지우면 세트도 사라진다
  await call(db, 'authenticated', U1, 'qset_save', [S2, 0, 'x', '[]']);
  await db.exec(`delete from auth.users where id = '${U1}'`);
  assert.equal((await db.query('select count(*)::int c from public.qlive_sets')).rows[0].c, 0);
});

test('검사 오류는 몇 번째 문제의 무엇인지 알려 준다', { skip: !PGlite }, async () => {
  const db = await fresh();
  await db.exec(SQL);
  const bad = async (qs, why, i = 0) => {
    const r = await call(db, 'authenticated', U1, 'qset_save', [S2, 0, 't', JSON.stringify(qs)]);
    assert.deepEqual(r, { ok: false, err: 'bad_q', i, why }, JSON.stringify(qs));
  };
  await bad([Q('ok', ['a', 'b'], 0), Q('q', ['a', 'A'], 0)], 'dup', 1);
  await bad([Q('q', ['a', 'b'], -1)], 'correct');
  await bad([Q('q', ['a', 'b'], 0, { h: 5 })], 'hint');
  await bad([Q('q', ['a', 3], 0)], 'opt');
  await bad([{ q: 'q', c: 0 }], 'shape');
  await bad([Q('q', ['O', 'X', 'Y'], 0, { t: 'ox' })], 'opts');
  assert.equal((await call(db, 'authenticated', U1, 'qset_save', [S2, 0, 't', 'null'])).err, 'bad_count');
  // t:null · h:null 은 없는 것과 같다
  const r = await call(db, 'authenticated', U1, 'qset_save', [S2, 0, 't', JSON.stringify([Q('q', ['a', 'b'], 1, { t: null, h: null })])]);
  assert.equal(r.ok, true);
  assert.deepEqual((await call(db, 'authenticated', U1, 'qset_get', [S2])).set.questions, [{ q: 'q', o: ['a', 'b'], c: 1 }]);
});

test('저장 크기: 한도 안의 가장 큰 세트도 qlive_create 에 그대로 들어간다', { skip: !PGlite }, async () => {
  const db = await fresh();
  await db.exec(SQL);
  // qlive_create 의 크기 검사(60,000)만 떼어 본다 — 방 쪽이 덧붙이는 키(cat·빈 h)까지 넣고
  const one = i => Q('가'.repeat(236) + String(i).padStart(4, '0'), ['나'.repeat(80), '다'.repeat(80), '라'.repeat(80), '마'.repeat(80)], 0, { h: '바'.repeat(240) });
  const qs = Array.from({ length: 60 }, (_, i) => one(i));
  const r = await call(db, 'authenticated', U1, 'qset_save', [S1, 0, 'big', JSON.stringify(qs)]);
  assert.equal(r.ok, true, JSON.stringify(r));
  const stored = (await call(db, 'authenticated', U1, 'qset_get', [S1])).set.questions;
  const room = stored.map(x => ({ q: x.q, o: x.o, c: x.c, cat: 'mine', h: x.h || '' }));
  const len = (await db.query('select length($1::jsonb::text)::int n', [JSON.stringify(room)])).rows[0].n;
  assert.ok(len <= 60000, '방 문제 JSON ' + len);
  // 따옴표로 부풀린 세트는 저장 단계에서 막힌다
  const fat = Array.from({ length: 60 }, (_, i) => Q('"'.repeat(236) + i, ['"'.repeat(80), '\\'.repeat(80), 'x', 'y'], 0, { h: '"'.repeat(240) }));
  assert.equal((await call(db, 'authenticated', U1, 'qset_save', [S2, 0, 'fat', JSON.stringify(fat)])).err, 'too_large');
});
