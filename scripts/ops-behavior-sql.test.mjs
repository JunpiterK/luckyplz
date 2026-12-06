/* 운영 상황판 행동 신호 SQL 시험 — PGlite(없으면 건너뜀).
   실행: node scripts/ops-behavior-sql.test.mjs
   11-12 → 12-07 → 12-07(멱등), 옛 11-12 → 12-06 ingest 블록, 두 경로의 ingest 본문이 같은지,
   운영 DB 재현(옛 11-12 → 12-07 만, 12-06 없이) — 2026-12-06 수집 중단 사고의 회귀 시험 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PG = 'C:/code/python/umteo-site-publish/node_modules/@electric-sql/pglite';
let PGlite;
try { ({ PGlite } = await import(pathToFileURL(path.join(PG, 'dist/index.js')).href)); }
catch (e) { console.log('SKIP: PGlite 없음(' + PG + ') — ' + e.message); process.exit(0); }

const M = n => fs.readFileSync(path.join(ROOT, 'supabase/migrations', n), 'utf8');
/* 운영 DB 에 실제로 적용돼 있는 11-12 판(보안 강화·행동 신호 이전). HEAD 로 잡으면 커밋할 때마다 '옛 판'의 뜻이 바뀐다 */
const PROD_BASE = 'd11a08f232e';
const gitOld = n => execFileSync('git', ['show', PROD_BASE + ':supabase/migrations/' + n], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
let fail = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { fail++; console.log('FAIL', m); } };
const srt = o => (o && typeof o === 'object' && !Array.isArray(o)) ? Object.fromEntries(Object.keys(o).sort().map(k => [k, o[k]])) : o;
const eq = (a, b, m) => ok(JSON.stringify(srt(a)) === JSON.stringify(srt(b)), m + ' — ' + JSON.stringify(a) + ' != ' + JSON.stringify(b));
const throws = async (db, sql, code, m) => { try { await db.query(sql); ok(false, m + ' (예외 없음)'); } catch (e) { ok(code ? (e.code === code || /forbidden|bad /.test(e.message)) : true, m + ' (' + e.message + ')'); } };

const STUB = `
create role anon; create role authenticated;
create function public.is_admin() returns boolean language sql stable as $$ select coalesce(current_setting('test.admin', true), '') = '1' $$;
create table public.game_plays (game_id text, created_at timestamptz default now());`;
const V1 = '11111111-1111-4111-8111-111111111111', V2 = '22222222-2222-4222-8222-222222222222';
const S1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', S2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const id = k => '00000000-0000-4000-8000-' + String(k).padStart(12, '0');
const ing = (db, o) => db.query('select public.lp_stat_ingest($1::jsonb)', [JSON.stringify(o)]);
const base = (k, vid, sid, extra = {}) => ({ id: id(k), vid, sid, path: '/games/yut/', sp: 1, dur: 1000, country: 'KR', dev: 'mobile', ...extra });
const sess = async db => (await db.query(`select public.lp_ops_sessions(now()-interval '1 hour', now()+interval '1 hour', '{}'::jsonb, 50, 0) r`)).rows[0].r;
const fresh = async () => { const db = new PGlite(); await db.exec(STUB); return db; };
const hard = () => { const s = M('2026-12-06-security-hardening.sql'); const i = s.indexOf('do $ops$'); return s.slice(i, s.indexOf('$ops$;', i + 10) + 6); };
const src = async db => (await db.query(`select prosrc from pg_proc where proname='lp_stat_ingest'`)).rows[0].prosrc.replace(/\s+/g, ' ');

/* A. 11-12 → 12-07 → 12-07 */
{
  const db = await fresh();
  await db.exec(M('2026-11-12-ops-stats.sql'));
  await db.exec(M('2026-12-07-ops-behavior.sql'));
  const r = await db.exec(M('2026-12-07-ops-behavior.sql'));   // 멱등
  const last = r[r.length - 1].rows[0];
  eq(last, { cols_ok: true, funcs_ok: true, ingest_key_check: true, ingest_behavior: true, tags_rls: true, secret_table: true }, '적용 확인 select');
  eq((await db.query(`select count(*)::int c from lp_hits`)).rows[0].c, 0, '자가 시험 행이 남지 않는다');

  await db.exec(`select set_config('test.admin','1',false)`);
  await ing(db, base(1, V1, S1));                                   // 옛 본문
  await ing(db, base(2, V1, S1, { path: '/', sp: 2, wat: 61000, act: 9000, inp: 12, fi: 4200, rd: 2, rm: 'ab12cd34' }));
  let s = (await sess(db)).rows[0];
  eq(s.pv.length, 2, '세션 pv 2건');
  eq(Object.keys(s.pv[0]).sort(), ['d', 'p', 't'], '옛 행 pv 키(크기 안 늘어남)');
  eq({ ...s.pv[1], t: 0 }, { p: '/', d: 1000, t: 0, a: 9000, w: 61000, i: 12, f: 4200, r: 2, rm: 'ab12cd34' }, '새 행 pv 키');

  // 같은 id 재전송: greatest, fi 유지, rm coalesce
  await ing(db, base(2, V1, S1, { path: '/', sp: 2, wat: 50000, act: 20000, inp: 30, fi: 9999, rd: 1, rm: 'ffffffff' }));
  let h = (await db.query(`select wat,act,inp,fi,rd,rm from lp_hits where id=$1`, [id(2)])).rows[0];
  eq(h, { wat: 61000, act: 20000, inp: 30, fi: 4200, rd: 2, rm: 'ab12cd34' }, '재전송 greatest·fi 유지');
  // 첫 비컨은 조작 0(fi 없음), 나중 비컨에서 fi 가 생김
  await ing(db, base(3, V2, S2, { wat: 0, act: 0, inp: 0, rd: 0 }));
  await ing(db, base(3, V2, S2, { wat: 8000, act: 3000, inp: 2, fi: 7000, rd: 1 }));
  h = (await db.query(`select wat,act,inp,fi,rd,rm from lp_hits where id=$1`, [id(3)])).rows[0];
  eq(h, { wat: 8000, act: 3000, inp: 2, fi: 7000, rd: 1, rm: null }, 'fi 늦게 생겨도 채워짐');
  // 범위·형식
  await ing(db, base(4, V2, S2, { wat: 999999999, act: 'x', inp: 123456, fi: 99999999, rd: 99999, rm: 'XYZ' }));
  h = (await db.query(`select wat,act,inp,fi,rd,rm from lp_hits where id=$1`, [id(4)])).rows[0];
  eq(h, { wat: 21600000, act: null, inp: 9999, fi: 3600000, rd: 999, rm: null }, '범위 자르기·형식 거름');

  // 표시 표
  await db.exec(`select set_config('test.admin','0',false)`);
  await throws(db, `select public.lp_ops_tag_set('vid','${V1}','me','')`, '42501', '관리자 아님 → 거부');
  await throws(db, `select public.lp_ops_tags()`, '42501', '관리자 아님 → 읽기 거부');
  await db.exec(`select set_config('test.admin','1',false)`);
  await throws(db, `select public.lp_ops_tag_set('vid','not-a-uuid','me','')`, null, 'vid 형식');
  await throws(db, `select public.lp_ops_tag_set('x','a','me','')`, null, 'kind 검사');
  await throws(db, `select public.lp_ops_tag_set('org','a','zz','')`, null, 'tag 검사');
  const t = (await db.query(`select public.lp_ops_tag_set('vid','${V1.toUpperCase()}','me','내 폰') r`)).rows[0].r;
  eq(t.map(x => [x.kind, x.key, x.tag, x.note]), [['vid', V1, 'me', '내 폰']], 'tag_set 결과 목록');
  eq((await db.query(`select count(*)::int c from lp_hits where vid=$1 and me`, [V1])).rows[0].c, 2, "'me' 가 지난 행 me 로");
  await ing(db, base(5, V1, S1));      // 새 행도 me
  eq((await db.query(`select me from lp_hits where id=$1`, [id(5)])).rows[0].me, true, '새 수집도 me');
  eq((await db.query(`select me from lp_hits where id=$1`, [id(3)])).rows[0].me, false, '다른 방문자는 그대로');
  await db.exec(`select public.lp_ops_tag_set('org','Some ISP','known','')`);
  const t2 = (await db.query(`select public.lp_ops_tag_set('org','Some ISP','ok','x') r`)).rows[0].r;
  eq(t2.filter(x => x.kind === 'org').map(x => x.tag), ['ok'], 'upsert');
  // 읽기 키 경로
  const K = 'k'.repeat(40);
  await db.query(`insert into lp_ops_keys(hash,label) values (encode(sha256(convert_to($1,'UTF8')),'hex'),'t')`, [K]);
  await db.exec(`select set_config('test.admin','0',false)`);
  const rk = (await db.query(`select public.lp_ops_read($1,'tags') r`, [K])).rows[0].r;
  eq(rk.length, 2, "lp_ops_read('tags')");
  await throws(db, `select public.lp_ops_tag_set('org','a','ok','')`, '42501', '읽기 키로는 쓰기 불가');
  await db.exec(`select set_config('test.admin','1',false)`);
  const t3 = (await db.query(`select public.lp_ops_tag_set('org','Some ISP','','') r`)).rows[0].r;
  eq(t3.length, 1, "빈 tag 로 삭제");

  // 수집 열쇠가 그대로 살아 있는지
  const KH = 'secretkey';
  await db.query(`insert into lp_stat_secret(id,key_hash) values (1, encode(sha256(convert_to($1,'UTF8')),'hex'))`, [KH]);
  await ing(db, base(6, V2, S2, { wat: 5 }));
  eq((await db.query(`select count(*)::int c from lp_hits where id=$1`, [id(6)])).rows[0].c, 0, '열쇠 없는 호출 거절');
  await ing(db, base(6, V2, S2, { wat: 5, k: KH }));
  eq((await db.query(`select wat from lp_hits where id=$1`, [id(6)])).rows[0].wat, 5, '열쇠 있는 호출 저장');

  globalThis.__newSrc = await src(db);
  await db.close();
}

/* B. 12-06 의 ingest 블록만 돌린 경로(옛 11-12 에서 시작) — 칸이 없어도 스스로 만들고 같은 본문이 된다 */
{
  const db = await fresh();
  await db.exec(gitOld('2026-11-12-ops-stats.sql'));
  let cols = (await db.query(`select count(*)::int c from information_schema.columns where table_name='lp_hits' and column_name in ('wat','act','inp','fi','rd','rm')`)).rows[0].c;
  eq(cols, 0, '옛 11-12 에는 새 칸이 없다');
  await db.exec(hard());
  cols = (await db.query(`select count(*)::int c from information_schema.columns where table_name='lp_hits' and column_name in ('wat','act','inp','fi','rd','rm')`)).rows[0].c;
  eq(cols, 6, '12-06 블록이 새 칸을 만든다');
  eq(await src(db), globalThis.__newSrc, '12-06 ingest 본문 == 12-07 ingest 본문');
  await ing(db, base(1, V1, S1, { wat: 100, inp: 1, fi: 5, rd: 1, rm: 'deadbeef' }));
  eq((await db.query(`select wat,rm from lp_hits where id=$1`, [id(1)])).rows[0], { wat: 100, rm: 'deadbeef' }, '12-06 경로 수집');
  // 이어서 12-07 도 문제없이
  await db.exec(M('2026-12-07-ops-behavior.sql'));
  eq(await src(db), globalThis.__newSrc, '12-07 덧적용 후에도 같음');
  await db.close();
}

/* C. 새 11-12 를 이미 12-07 이 적용된 DB 에 다시 돌려도 새 칸·함수를 잃지 않는다 */
{
  const db = await fresh();
  await db.exec(M('2026-11-12-ops-stats.sql'));
  await db.exec(M('2026-12-07-ops-behavior.sql'));
  await db.exec(M('2026-11-12-ops-stats.sql'));
  eq(await src(db), globalThis.__newSrc, '11-12 재적용 후 ingest 본문');
  const c = (await db.query(`select count(*)::int c from information_schema.columns where table_name='lp_hits' and column_name in ('wat','act','inp','fi','rd','rm')`)).rows[0].c;
  eq(c, 6, '11-12 재적용 후 칸 6개');
  await db.close();
}

/* D. 운영 DB 재현 — 옛 11-12 위에 12-07 만(12-06 보안 강화 없이). 2026-12-06 에 수집이 멈춘 바로 그 경로 */
{
  const db = await fresh();
  await db.exec(gitOld('2026-11-12-ops-stats.sql'));
  eq((await db.query(`select to_regclass('public.lp_stat_secret') is null r`)).rows[0].r, true, '운영 DB 에는 lp_stat_secret 이 없다');
  await ing(db, base(1, V1, S1));                                   // 적용 전 수집
  const r = await db.exec(M('2026-12-07-ops-behavior.sql'));
  eq(r[r.length - 1].rows[0].secret_table, true, '12-07 이 lp_stat_secret 을 만든다');
  await ing(db, base(2, V1, S1, { sp: 2, wat: 30000, act: 8000, inp: 7, fi: 2500, rd: 2, rm: 'ab12cd34', ev: [{ n: 'game_start', g: 'dice' }] }));
  eq((await db.query(`select wat,act,inp,fi,rd,rm from lp_hits where id=$1`, [id(2)])).rows[0],
     { wat: 30000, act: 8000, inp: 7, fi: 2500, rd: 2, rm: 'ab12cd34' }, '12-06 없이도 수집된다(신호 포함)');
  await ing(db, base(3, V1, S1, { sp: 3 }));                         // 옛 클라이언트
  eq((await db.query(`select count(*)::int c from lp_hits`)).rows[0].c, 3, '옛 클라이언트도 수집 · 자가 시험 행 없음');
  eq((await db.query(`select count(*)::int c from lp_hits where path = '/__selftest__'`)).rows[0].c, 0, '자가 시험 행 지워짐');
  await db.exec(`select public.lp_stat_housekeep()`);
  await db.exec(`select set_config('test.admin','1',false)`);
  eq((await sess(db)).rows[0].pv.filter(x => x.w === 30000 && x.i === 7).length, 1, '방문 기록에 신호가 실려 온다');
  // 읽기 키 통로의 다섯 갈래가 전부 돈다
  const K = 'r'.repeat(40);
  await db.query(`insert into lp_ops_keys(hash,label) values (encode(sha256(convert_to($1,'UTF8')),'hex'),'t')`, [K]);
  await db.exec(`select set_config('test.admin','0',false)`);
  const A = JSON.stringify({ from: new Date(Date.now() - 864e5).toISOString(), to: new Date(Date.now() + 36e5).toISOString(), f: { inc_me: true, inc_dc: true } });
  for (const fn of ['board', 'sessions', 'live', 'days', 'tags']) {
    let got = null, err = '';
    try { got = (await db.query(`select public.lp_ops_read($1, $2, $3::jsonb) r`, [K, fn, A])).rows[0].r; } catch (e) { err = e.message; }
    ok(got != null, `lp_ops_read('${fn}') 가 돈다 ${err}`);
  }
  // 다시 돌려도(멱등), 수집 열쇠가 설정된 뒤에 돌려도 적용된다
  await db.exec(M('2026-12-07-ops-behavior.sql'));
  await db.query(`insert into lp_stat_secret(id,key_hash) values (1, encode(sha256(convert_to('kk','UTF8')),'hex'))`);
  await db.exec(M('2026-12-07-ops-behavior.sql'));
  eq((await db.query(`select count(*)::int c from lp_hits`)).rows[0].c, 3, '재적용 뒤에도 행 수 그대로');
  await db.close();
}

/* E. 안전망 — 수집 함수가 실행 때 깨지는 판(표 생성 빠짐 = 사고 때의 판)은 자가 시험에서 멈추고 전체가 되돌려진다 */
{
  const db = await fresh();
  await db.exec(gitOld('2026-11-12-ops-stats.sql'));
  const good = M('2026-12-07-ops-behavior.sql');
  const i = good.indexOf('-- 2b.'), j = good.indexOf('-- 3. 수집');
  ok(i > 0 && j > i, '2b 구간을 찾았다');
  const broken = good.slice(0, i) + good.slice(j);
  let threw = '';
  try { await db.exec(broken); } catch (e) { threw = e.message; }
  ok(/lp_stat_secret/.test(threw), '깨진 판은 적용 중 예외로 멈춘다 — ' + threw.slice(0, 80));
  await db.exec('rollback');
  eq((await db.query(`select count(*)::int c from information_schema.columns where table_name='lp_hits' and column_name='wat'`)).rows[0].c, 0, '되돌려져 새 칸이 없다');
  ok(!/lp_stat_secret/.test(await src(db)), '옛 수집 함수가 그대로 남는다');
  await ing(db, base(1, V1, S1));
  eq((await db.query(`select count(*)::int c from lp_hits`)).rows[0].c, 1, '되돌린 뒤에도 수집은 계속된다');
  await db.close();
}

console.log(fail ? `FAIL ${fail}/${n}` : `OK ${n} 단언 통과`);
process.exit(fail ? 1 : 0);
