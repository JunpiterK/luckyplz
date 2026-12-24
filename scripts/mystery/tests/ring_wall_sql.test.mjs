/* 「한 획 도둑」 도둑 게시판 SQL 시험 — PGlite(없으면 건너뜀).
   실행: node --test scripts/mystery/tests/ring_wall_sql.test.mjs
   * 마이그레이션 자가 시험이 통과하고, 행이 있는 DB 에 다시 돌려도 행이 남는다
   * 실제 API 와 같은 역할(anon·authenticated)로 RPC 6종을 부른다. 표 직접 접근·내부 함수는 막힌다
   * 어떤 답에도 남의 기기 값이 나오지 않는다 · 한도 · 숨김 · 청소 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { pathToFileURL, fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const PG = 'C:/code/python/umteo-site-publish/node_modules/@electric-sql/pglite';
let PGlite = null;
try { ({ PGlite } = await import(pathToFileURL(path.join(PG, 'dist/index.js')).href)); }
catch (e) { console.log('SKIP: PGlite 없음(' + PG + ') — ' + e.message); }

const SQL = fs.readFileSync(path.join(ROOT, 'supabase/migrations/2026-12-24-ring-wall.sql'), 'utf8');
/* Supabase 처럼 public 의 새 표·함수·번호 발급기를 anon·authenticated 에게 기본으로 열어 둔다 → 걷는지 본다 */
const BASE = `
create role anon; create role authenticated;
grant usage on schema public to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on sequences to anon, authenticated;
alter default privileges in schema public grant execute on functions to anon, authenticated;`;

const RPCS = ['ring_bad', 'ring_deal', 'ring_done', 'ring_mine', 'ring_put', 'ring_top'];
const CODE = i => ('case-' + i + '-').padEnd(30, 'x');

const lastRow = res => res[res.length - 1].rows[0];
async function fresh(){
  const db = new PGlite();
  await db.exec(BASE);
  await db.exec(SQL);
  return db;
}
const seen = [];   // 모든 답(기기 값이 새는지 본다)
async function call(db, fn, args = [], role = 'anon'){
  await db.exec(`set role ${role}`);
  try {
    const ph = args.map((_, i) => '$' + (i + 1)).join(', ');
    const r = (await db.query(`select public.${fn}(${ph}) as r`, args)).rows[0].r;
    seen.push(JSON.stringify(r));
    return r;
  } finally { await db.exec('reset role'); }
}
const one = async (db, sql, args) => (await db.query(sql, args)).rows[0];
const put = (db, me, i) => call(db, 'ring_put', [me, CODE(i)]);
const done = (db, me, id, ms, miss = 0, ok = true) => call(db, 'ring_done', [me, id, ms, miss, ok]);
const deal = (db, me, n = 8) => call(db, 'ring_deal', [me, n]);
const ids = r => r.cases.map(c => c.id).sort((a, b) => a - b);

test('마이그레이션: 자가 시험·확인 행 · 남는 행 없음 · 행이 있어도 다시 적용된다', { skip: !PGlite }, async () => {
  const db = new PGlite();
  await db.exec(BASE);
  const row = lastRow(await db.exec(SQL));
  assert.match(row.selftest, /^ok \d+ checks$/);
  assert.deepEqual({ ...row, selftest: 'x' }, { selftest: 'x', funcs_ok: true, tables_rls: true, tables_locked: true, anon_open: true });
  for (const t of ['ring_guest', 'ring_case', 'ring_play'])
    assert.equal((await one(db, `select count(*)::int c from public.${t}`)).c, 0, t + ' 자가 시험 행');

  const a = randomUUID(), b = randomUUID();
  const p = await put(db, a, 1);
  assert.equal(p.no, 1001, '첫 손님은 1001');
  await done(db, b, p.id, 70000);
  // 오늘 올라온 사건이 3000건이어도, 오래된 사건이 있어도 다시 적용된다
  await db.exec(`insert into public.ring_case (code, maker) select 'bulk-' || lpad(g::text, 25, '0'), '${a}' from generate_series(1, 3000) g`);
  const snap = async () => (await db.query(`select (select jsonb_agg(to_jsonb(g) order by g.no) from public.ring_guest g) g,
    (select jsonb_agg(to_jsonb(c) order by c.id) from public.ring_case c) c, (select jsonb_agg(to_jsonb(p)) from public.ring_play p) p`)).rows[0];
  const before = await snap();
  assert.match(lastRow(await db.exec(SQL)).selftest, /^ok/);
  assert.deepEqual(await snap(), before, '행이 그대로');
  const nx = await put(db, b, 2);
  assert.equal(nx.err, 'full');
});

test('권한: anon·authenticated 는 RPC 6종만, 표·번호 발급기·내부 함수는 못 쓴다', { skip: !PGlite }, async () => {
  const db = await fresh();
  for (const role of ['anon', 'authenticated']) {
    const fns = (await db.query(`select proname from pg_proc where pronamespace = 'public'::regnamespace
        and has_function_privilege('${role}', oid, 'execute') order by 1`)).rows.map(r => r.proname);
    assert.deepEqual(fns, RPCS);
    await db.exec(`set role ${role}`);
    for (const t of ['ring_guest', 'ring_case', 'ring_play']) {
      await assert.rejects(db.query(`select * from public.${t}`), /permission denied/);
      await assert.rejects(db.query(`delete from public.${t}`), /permission denied/);
    }
    await assert.rejects(db.query(`select nextval('public.ring_guest_no')`), /permission denied/);
    await assert.rejects(db.query('select public._ring_clean(0)'), /permission denied/);
    await db.exec('reset role');
    assert.equal((await call(db, 'ring_top', [], role)).ok, true);
  }
});

test('올리기: ok · bad · dup · 번호', { skip: !PGlite }, async () => {
  const db = await fresh();
  const a = randomUUID(), b = randomUUID();
  for (const bad of [null, '', 'x'.repeat(19), 'x'.repeat(61), 'x'.repeat(25) + ' ', 'x'.repeat(25) + '\n', '가'.repeat(25)])
    assert.deepEqual(await call(db, 'ring_put', [a, bad]), { ok: false, err: 'bad' }, JSON.stringify(bad));
  assert.equal((await call(db, 'ring_put', [null, CODE(1)])).err, 'bad');
  assert.equal((await call(db, 'ring_put', [a, 'x'.repeat(20)])).ok, true);
  const p = await call(db, 'ring_put', [a, 'y'.repeat(60)]);
  assert.equal(p.no, 1001);
  assert.deepEqual(await call(db, 'ring_put', [a, 'y'.repeat(60)]), p, '같은 코드 다시');
  assert.deepEqual(await call(db, 'ring_put', [b, 'y'.repeat(60)]), { ok: false, err: 'dup' });
  assert.equal((await put(db, a, 3)).no, 1001);
  assert.equal((await put(db, b, 4)).no, 1002, '있는 손님의 올리기·dup 이 번호를 태우지 않는다');
  assert.equal((await call(db, 'ring_mine', [a])).made, 3);
});

test('올리기 한도: 기기당 30건 · 전체 3000건', { skip: !PGlite }, async () => {
  const db = await fresh();
  const a = randomUUID(), b = randomUUID();
  for (let i = 0; i < 30; i++) assert.equal((await put(db, a, i)).ok, true);
  assert.deepEqual(await put(db, a, 30), { ok: false, err: 'full' });
  assert.equal((await put(db, a, 0)).ok, true, '이미 올린 코드는 한도와 무관');
  assert.equal((await put(db, b, 31)).ok, true);
  await db.exec(`update public.ring_case set made_at = now() - interval '25 hours' where maker = '${a}'`);
  assert.equal((await put(db, a, 30)).ok, true, '하루 지나면 다시');
  await db.exec(`insert into public.ring_case (code, maker) select 'bulk-' || lpad(g::text, 25, '0'), '${a}' from generate_series(1, 2998) g`);
  const c = randomUUID();
  assert.deepEqual(await put(db, c, 99), { ok: false, err: 'full' });
  assert.equal((await call(db, 'ring_mine', [c])).no, null, '거절된 기기는 행이 안 생긴다');
});

test('나눠 주기: 남의 것·안 푼 것만, 개수, 겹침 없음, 모르는 기기는 아무것도 안 씀', { skip: !PGlite }, async () => {
  const db = await fresh();
  const a = randomUUID(), me = randomUUID();
  const made = [];
  for (let i = 0; i < 12; i++) made.push((await put(db, a, i)).id);
  let r = await deal(db, me, 100);
  assert.equal(r.cases.length, 8);
  assert.equal(new Set(ids(r)).size, 8);
  assert.deepEqual(Object.keys(r.cases[0]).sort(), ['avg', 'code', 'id', 'no', 'plays']);
  assert.equal(r.cases[0].no, 1001);
  assert.equal(r.cases[0].avg, null);
  assert.equal((await deal(db, me, -5)).cases.length, 1);
  assert.equal((await deal(db, me, null)).cases.length, 1);
  assert.deepEqual(await call(db, 'ring_deal', [null, 3]), { ok: false, err: 'bad' });
  assert.equal((await deal(db, a)).cases.length, 0, '내 사건 제외');
  assert.equal((await one(db, 'select count(*)::int c from public.ring_guest')).c, 1);
  assert.equal((await one(db, 'select count(*)::int c from public.ring_play')).c, 0);

  for (const id of made.slice(0, 9)) await done(db, me, id, 1000);
  await db.exec(`update public.ring_case set hidden = true where id = ${made[9]}`);
  r = await deal(db, me);
  assert.deepEqual(ids(r), made.slice(10), '푼 것·숨긴 것 제외');
});

test('나눠 주기 절반씩: 새 사건은 덜 풀린 것, 나머지는 평균이 긴 60건', { skip: !PGlite }, async () => {
  const db = await fresh();
  const a = randomUUID();
  await db.exec(`insert into public.ring_guest (device) values ('${a}')`);
  const add = async (from, to, days, plays, lost) => db.exec(`insert into public.ring_case (code, maker, made_at, plays, solved, lost)
    select 'seed-' || lpad(g::text, 25, '0'), '${a}', now() - interval '${days} days', ${plays}, ${plays}, ${lost}
    from generate_series(${from}, ${to}) g`);
  await add(1, 4, 1, 0, 0);            // 새 것 · 0회
  await add(5, 20, 1, 2, 100);         // 새 것 · 2회(평균 순위 밖)
  await add(21, 80, 40, 3, 900000);    // 오래됨 · 평균 긴 60건
  await add(81, 90, 40, 3, 3);         // 오래됨 · 평균 짧음 → 안 나온다
  await add(91, 95, 40, 2, 900000);    // 오래됨 · 3회 미만 → 안 나온다
  for (let k = 0; k < 5; k++) {
    const r = await deal(db, randomUUID(), 8);
    const n = r.cases.map(c => Number(c.code.slice(5)));
    assert.equal(n.length, 8);
    assert.equal(n.filter(x => x <= 4).length, 4, '새 것 절반은 0회부터');
    assert.equal(n.filter(x => x >= 21 && x <= 80).length, 4, '나머지는 평균 긴 60건');
  }
  // 한쪽이 모자라면 다른 쪽이 채운다
  await db.exec(`update public.ring_case set hidden = true where plays = 3`);
  assert.equal((await deal(db, randomUUID(), 8)).cases.length, 8);
  await db.exec(`update public.ring_case set hidden = (plays <> 3)`);
  assert.equal((await deal(db, randomUUID(), 8)).cases.length, 8);
});

test('결과: ok · bad · own · gone · 잃은 시간 · 한 번만 · faster', { skip: !PGlite }, async () => {
  const db = await fresh();
  const a = randomUUID(), [b, c, d, e, f] = Array.from({ length: 5 }, () => randomUUID());
  const id = (await put(db, a, 1)).id;
  assert.equal((await done(db, a, id, 1)).err, 'own');
  assert.equal((await done(db, b, 999999, 1)).err, 'gone');
  for (const args of [[null, id, 1, 0, true], [b, null, 1, 0, true], [b, id, null, 0, true], [b, id, 1, null, true], [b, id, 1, 0, null]])
    assert.deepEqual(await call(db, 'ring_done', args), { ok: false, err: 'bad' });

  assert.deepEqual(await done(db, b, id, 100000, 2), { ok: true, first: true, plays: 1, avg: 280000, faster: null });
  assert.deepEqual(await done(db, b, id, 1, 0), { ok: true, first: false, plays: 1, avg: 280000, faster: null });
  assert.equal((await done(db, c, id, -5, -3)).avg, 140000, 'ms·헛다리는 0 아래로 안 간다');
  assert.equal((await done(db, d, id, 2000000000, 2000000000)).plays, 3, '큰 값도 넘치지 않는다');
  assert.deepEqual(await one(db, `select ms, miss, lost from public.ring_play where device = $1`, [d]), { ms: 3600000, miss: 20, lost: 600000 });
  assert.equal((await done(db, e, id, 10, 0, false)).plays, 4);
  assert.equal((await one(db, `select lost from public.ring_play where device = $1`, [e])).lost, 600000, '못 풀면 10분');
  // 다른 해결자: b=280000, c=0, d=600000 (e 는 못 풀어서 뺀다). 300000 은 1/3 보다 빠르다
  const r = await done(db, f, id, 300000);
  assert.equal(r.faster, 33);
  assert.equal((await done(db, c, id, 5)).faster, 100);
  const total = 280000 + 0 + 600000 + 600000 + 300000;
  assert.equal(r.avg, total / 5);
  const mine = await call(db, 'ring_mine', [a]);
  assert.equal(mine.stole, total);
  assert.equal(mine.plays, 5);
  assert.equal(mine.cases[0].avg, total / 5);
  await db.exec(`update public.ring_case set hidden = true`);
  assert.equal((await done(db, randomUUID(), id, 1)).err, 'gone');
});

/* 동시 호출은 PGlite 로 못 만든다. 대신 교착의 조건(한 결과 저장이 손님 행을 둘 잠금)이 없는지 본다 */
test('결과: 손님 행은 만든 사람 것 하나만 고친다(서로의 사건을 동시에 끝내도 교착 없음)', { skip: !PGlite }, async () => {
  const db = await fresh();
  const a = randomUUID(), b = randomUUID();
  const id = (await put(db, a, 1)).id;
  await put(db, b, 2);
  const ver = () => one(db, 'select xmin::text v from public.ring_guest where device = $1', [b]);
  const before = await ver();
  assert.equal((await done(db, b, id, 1000)).first, true);
  assert.deepEqual(await ver(), before);
});

test('결과 한도: 기기당 하루 300건', { skip: !PGlite }, async () => {
  const db = await fresh();
  const a = randomUUID(), me = randomUUID();
  await db.exec(`insert into public.ring_guest (device) values ('${a}')`);
  await db.exec(`insert into public.ring_case (code, maker) select 'seed-' || lpad(g::text, 25, '0'), '${a}' from generate_series(1, 302) g`);
  const all = (await db.query('select id::int from public.ring_case order by id')).rows.map(r => r.id);
  await db.exec(`insert into public.ring_play (case_id, device, ok) select id, '${me}', true from public.ring_case order by id limit 299`);
  assert.equal((await done(db, me, all[299], 1)).first, true);
  assert.deepEqual(await done(db, me, all[300], 1), { ok: false, err: 'full' });
  assert.equal((await done(db, me, all[0], 1)).first, false, '이미 낸 결과는 다시 물을 수 있다');
  assert.equal((await call(db, 'ring_bad', [me, all[301]])).ok, true);
  assert.equal((await one(db, 'select bad from public.ring_case where id = $1', [all[301]])).bad, 0, '한도 넘은 알림은 버린다');
  await db.exec(`update public.ring_play set at = now() - interval '25 hours'`);
  assert.equal((await done(db, me, all[300], 1)).first, true);
});

test('내 것: 모르는 기기 · 최신 20건 · 모양', { skip: !PGlite }, async () => {
  const db = await fresh();
  const a = randomUUID();
  assert.deepEqual(await call(db, 'ring_mine', [randomUUID()]), { ok: true, no: null, stole: 0, made: 0, plays: 0, cases: [] });
  assert.equal((await one(db, 'select count(*)::int c from public.ring_guest')).c, 0);
  assert.deepEqual(await call(db, 'ring_mine', [null]), { ok: false, err: 'bad' });
  for (let i = 0; i < 23; i++) await put(db, a, i);
  const r = await call(db, 'ring_mine', [a]);
  assert.deepEqual([r.no, r.made, r.cases.length], [1001, 23, 20]);
  assert.equal(r.cases[0].code, CODE(22));
  assert.equal(r.cases[19].code, CODE(3));
  assert.deepEqual(Object.keys(r.cases[0]).sort(), ['at', 'avg', 'code', 'id', 'plays']);
  assert.ok(r.cases[0].at > 1.7e9 && r.cases[0].at < 1e10, '초 단위');
});

test('순위: 5건·3대 이상, 평균 긴 순, 10명, 7일', { skip: !PGlite }, async () => {
  const db = await fresh();
  assert.deepEqual(await call(db, 'ring_top'), { ok: true, thieves: [], cases: 0, plays: 0, stolen: 0 });
  const players = Array.from({ length: 5 }, () => randomUUID());
  const maker = async (tag, nCases, who, ms) => {
    const m = randomUUID(), list = [];
    for (let i = 0; i < nCases; i++) list.push((await put(db, m, tag + '-' + i)).id);
    for (const id of list) for (const p of who) await done(db, p, id, ms);
    return (await call(db, 'ring_mine', [m])).no;
  };
  const low = await maker('low', 1, players, 1000);
  const high = await maker('high', 2, players.slice(0, 3), 9000);
  await maker('few-plays', 1, players.slice(0, 4), 500000);      // 4건
  await maker('few-devices', 3, players.slice(0, 2), 500000);    // 6건 · 2대
  let r = await call(db, 'ring_top');
  assert.deepEqual(r.thieves, [{ no: high, avg: 9000, plays: 6, cases: 2 }, { no: low, avg: 1000, plays: 5, cases: 1 }]);
  assert.deepEqual([r.cases, r.plays, r.stolen], [7, 21, 5 * 1000 + 6 * 9000 + 4 * 500000 + 6 * 500000]);
  for (let k = 0; k < 10; k++) await maker('m' + k, 1, players, 20000 + k);
  r = await call(db, 'ring_top');
  assert.equal(r.thieves.length, 10);
  assert.equal(r.thieves[0].avg, 20009);
  await db.exec(`update public.ring_play set at = now() - interval '8 days'; update public.ring_case set made_at = now() - interval '8 days'`);
  assert.deepEqual(await call(db, 'ring_top'), { ok: true, thieves: [], cases: 0, plays: 0, stolen: 0 });
});

test('읽지 못함: 기기당 한 번 · 3대면 숨김 · 푼 사람이 있으면 안 숨김 · 어디에도 안 센다', { skip: !PGlite }, async () => {
  const db = await fresh();
  const a = randomUUID(), [b, c, d, e] = Array.from({ length: 4 }, () => randomUUID());
  const x = (await put(db, a, 1)).id, y = (await put(db, a, 2)).id;
  const row = id => one(db, 'select bad, hidden, plays, solved from public.ring_case where id = $1', [id]);
  assert.deepEqual(await call(db, 'ring_bad', [null, x]), { ok: false, err: 'bad' });
  for (const args of [[a, x], [b, 999999], [b, x], [b, x], [b, x], [c, x]])
    assert.deepEqual(await call(db, 'ring_bad', args), { ok: true });
  assert.deepEqual(await row(x), { bad: 2, hidden: false, plays: 0, solved: 0 });
  assert.deepEqual(ids(await deal(db, b)), [y], '알린 기기에는 다시 안 준다');
  assert.equal((await call(db, 'ring_mine', [a])).plays, 0);
  assert.equal((await call(db, 'ring_top')).plays, 0);
  await call(db, 'ring_bad', [d, x]);
  assert.equal((await row(x)).hidden, true);
  assert.deepEqual(ids(await deal(db, e)), [y]);

  await done(db, b, y, 1000);
  for (const p of [c, d, e]) await call(db, 'ring_bad', [p, y]);
  assert.deepEqual(await row(y), { bad: 3, hidden: false, plays: 1, solved: 1 });
  // 알렸던 기기가 결국 풀면 결과로 바뀐다. 푼 결과를 낸 기기의 알림은 무시한다
  assert.equal((await done(db, c, y, 1000)).first, true);
  await call(db, 'ring_bad', [b, y]);
  assert.deepEqual(await row(y), { bad: 2, hidden: false, plays: 2, solved: 2 });
});

test('청소: 오래된 사건 · 결과 행 상한 · 올리기에서 가끔 돈다', { skip: !PGlite }, async () => {
  const db = await fresh();
  const a = randomUUID(), b = randomUUID();
  const [old, played, young] = [(await put(db, a, 1)).id, (await put(db, a, 2)).id, (await put(db, a, 3)).id];
  await done(db, b, old, 1000); await done(db, b, played, 1000); await done(db, b, young, 1000);
  await db.exec(`update public.ring_case set made_at = now() - interval '121 days' where id in (${old}, ${played});
                 update public.ring_case set last_at = now() - interval '61 days' where id in (${old}, ${young});`);
  await db.exec('select public._ring_clean()');
  const left = async () => (await db.query('select id::int from public.ring_case order by id')).rows.map(r => r.id);
  assert.deepEqual(await left(), [played, young]);
  assert.equal((await one(db, 'select count(*)::int c from public.ring_play')).c, 2, '결과도 함께');

  for (let i = 0; i < 5; i++) await done(db, randomUUID(), young, 1000);
  await db.exec(`update public.ring_play p set at = now() - (x.k || ' minutes')::interval
    from (select ctid, row_number() over () k from public.ring_play) x where p.ctid = x.ctid`);
  const newest = (await db.query('select device from public.ring_play order by at desc limit 3')).rows;
  await db.exec('select public._ring_clean(3)');
  assert.deepEqual((await db.query('select device from public.ring_play order by at desc')).rows, newest);

  // 올리기 안의 1% — random() 을 고정해 실제로 불리는지 본다
  await db.exec(`update public.ring_case set made_at = now() - interval '121 days', last_at = null where id = ${played}`);
  const src = (await one(db, `select pg_get_functiondef('public.ring_put(uuid,text)'::regprocedure) d`)).d;
  assert.ok(src.includes('random() < 0.01'));
  await db.exec(src.replace('random() < 0.01', 'true'));
  await put(db, a, 4);
  assert.ok(!(await left()).includes(played));
});

test('어떤 답에도 기기 값이 없다', { skip: !PGlite }, async () => {
  const db = await fresh();
  const who = Array.from({ length: 4 }, () => randomUUID());
  const from = seen.length;
  const id = (await put(db, who[0], 1)).id;
  await put(db, who[1], 1);
  for (const p of who.slice(1)) { await deal(db, p); await done(db, p, id, 5000); await call(db, 'ring_bad', [p, id]); }
  await done(db, who[0], id, 1);
  for (const p of who) await call(db, 'ring_mine', [p]);
  await call(db, 'ring_top');
  const all = seen.slice(from).join('\n');
  assert.ok(all.length > 200);
  for (const u of who) assert.ok(!all.includes(u) && !all.includes(u.replaceAll('-', '')));
  assert.ok(seen.every(s => !/[0-9a-f]{8}-[0-9a-f]{4}-/.test(s)), '앞 시험의 답까지');
});
