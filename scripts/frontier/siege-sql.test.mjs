/* 은하 개척 '성채전' 서버 SQL 시험 — PGlite(없으면 건너뜀).
   실행: node --test scripts/frontier/siege-sql.test.mjs
   기반 = 빛길 SQL(2026-12-10) 위에 성채전 SQL(2026-12-11)을 두 번 올린다. 시간은 szf_clock 표로 조종한다.
   기준 = 기기 쪽 SZFS(src/32-siege.js) — 같은 입력이면 SQL 이 같은 정수를 내야 한다(값 단위 동치). */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const PG = 'C:/code/python/umteo-site-publish/node_modules/@electric-sql/pglite';
let PGlite;
try { ({ PGlite } = await import(pathToFileURL(path.join(PG, 'dist/index.js')).href)); }
catch (e) { console.log('SKIP: PGlite 없음(' + PG + ') — ' + e.message); process.exit(0); }

const S = createRequire(import.meta.url)('./src/32-siege.js');
const K = S.K;
const SOCIAL = fs.readFileSync(path.join(ROOT, 'supabase/migrations/2026-12-10-frontier-social.sql'), 'utf8').replace(/\r\n/g, '\n');
const SIEGE = fs.readFileSync(process.env.SZF_SIEGE_SQL || path.join(ROOT, 'supabase/migrations/2026-12-11-frontier-siege.sql'), 'utf8').replace(/\r\n/g, '\n');
const BLOCS = K.BLOCS;

/* ---------- 기반 ---------- */
async function mkdb({ sql = SIEGE, twice = true, apply = true, ttl0 = true } = {}) {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated;
    grant usage on schema public to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant all on sequences to anon, authenticated;
    alter default privileges in schema public grant all on functions to anon, authenticated;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''),
                      (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'))::uuid $$;
    create table public.profiles (
      id uuid primary key references auth.users(id) on delete cascade,
      nickname text not null, email text, avatar_url text, bio text,
      profile_complete boolean not null default false,
      created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
      role text not null default 'user', manual_status text default 'online', last_seen_at timestamptz, banned_at timestamptz);
    revoke all on table public.profiles from public, anon, authenticated;
    grant select (id, nickname, avatar_url, bio, profile_complete, created_at) on public.profiles to anon, authenticated;`);
  await db.exec(SOCIAL);
  if (apply) { await db.exec(sql); if (twice) await db.exec(sql); if (ttl0) await db.exec('update public.szf_siege_snap set ttl_ms = 0'); }   // 옛 시험은 호출마다 새로 센다(표 시험만 ttl 을 켠다)
  return db;
}
const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
let nick = 0;
async function user(db, bloc, { sec = 3, age = 90, complete = true } = {}) {
  const id = (await db.query('select gen_random_uuid() as id')).rows[0].id;
  await db.query('insert into auth.users(id) values ($1)', [id]);
  await db.query(`insert into public.profiles(id, nickname, profile_complete, created_at) values ($1, $2, $3, now() - ($4 || ' days')::interval)`, [id, 'Sg' + (++nick), complete, String(age)]);
  if (bloc) await db.query('insert into public.szf_pilots(uid, bloc, sec) values ($1, $2, $3)', [id, bloc, sec]);
  return id;
}
/* 관제 시각: 주 w · 요일 d(0 월 … 6 일) · 시:분:초 → ISO */
const ts = (w, d, h = 0, m = 0, s = 0) => new Date(((20458 + 7 * w) * 86400 + d * 86400 + h * 3600 + m * 60 + s - 32400) * 1000).toISOString();
const clock = (db, iso) => db.query('update public.szf_clock set t = $1::timestamptz, hk_rate = 0 where id = 1', [iso]);
const kdayOf = (w, d) => 20458 + 7 * w + d;
async function rpc(db, uid, fn, args = [], role = 'authenticated') {
  const ph = args.map((a, i) => '$' + (i + 1) + (typeof a === 'string' && uuidRe.test(a) ? '::uuid' : '')).join(',');
  await db.exec(`select set_config('request.jwt.claim.sub', '${uid || ''}', false); set role ${role}`);
  try { return (await db.query(`select public.${fn}(${ph}) as r`, args)).rows[0].r; }
  finally { await db.exec('reset role'); }
}
const anon = (db, fn, args = []) => rpc(db, null, fn, args, 'anon');
const err = p => p.then(() => null, e => e.message);
const tryErr = (db, uid, fn, args = []) => err(rpc(db, uid, fn, args));
const q = async (db, text, args = []) => (await db.query(text, args)).rows;
function rng(seed) { let t = seed >>> 0; return () => { t = (t + 0x6D2B79F5) | 0; let x = Math.imul(t ^ (t >>> 15), 1 | t); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; }; }
const num = v => (v == null ? v : Number(v));

/* ---------- 상수 · 단계 ---------- */
test('상수·단계 경계·권한 집합', async () => {
  const db = await mkdb();
  assert.equal(K.SIEGE_FROM_MS / 1000, 432000); assert.equal(K.HIDE_FROM_MS / 1000, 561600); assert.equal(K.JUDGE_MS / 1000, 597600);
  const ph = async x => (await q(db, 'select public.szf_siege_phase_of($1::numeric) p', [x]))[0].p;
  assert.deepEqual([await ph(0), await ph(431999.999), await ph(432000), await ph(597599.999), await ph(597600), await ph(604799.999)], ['peace', 'peace', 'siege', 'siege', 'judged', 'judged']);
  for (const [w, d, h, m, s, want, hid] of [[4001, 4, 23, 59, 59, 'peace', false], [4001, 5, 0, 0, 0, 'siege', false], [4001, 6, 11, 59, 59, 'siege', false], [4001, 6, 12, 0, 0, 'siege', true], [4001, 6, 21, 59, 59, 'siege', true], [4001, 6, 22, 0, 0, 'judged', false]]) {
    await clock(db, ts(w, d, h, m, s));
    const v = await anon(db, 'szf_siege_view');
    assert.equal(v.phase, want, `${d} ${h}:${m}:${s}`); assert.equal(v.hidden, hid);
    assert.equal(v.ends_at - v.now_ms, ({ peace: 432000, siege: 597600, judged: 604800 }[want] - ((d * 86400) + h * 3600 + m * 60 + s)) * 1000);
  }
  const fn = async who => (await q(db, `select string_agg(p.proname, ',' order by p.proname) s from pg_proc p where p.pronamespace='public'::regnamespace and (p.proname like 'szf\\_siege\\_%' or p.proname='szf_keep_share') and has_function_privilege('${who}', p.oid, 'execute')`))[0].s;
  assert.equal(await fn('anon'), 'szf_siege_guest,szf_siege_view');
  assert.equal(await fn('authenticated'), 'szf_keep_share,szf_siege_add,szf_siege_claim,szf_siege_fort,szf_siege_preset,szf_siege_view,szf_siege_vote');
  const tabs = await q(db, `select relname, relrowsecurity rls, has_table_privilege('anon', oid, 'select,insert,update,delete') a, has_table_privilege('authenticated', oid, 'select,insert,update,delete') u from pg_class where relnamespace='public'::regnamespace and relkind='r' and (relname='szf_keep' or relname like 'szf\\_siege\\_%')`);
  assert.equal(tabs.length, 13); assert.ok(tabs.every(t => t.rls && !t.a && !t.u));
  assert.equal((await q(db, `select count(*)::int n from pg_policies where tablename like 'szf\\_siege\\_%' or tablename='szf_keep'`))[0].n, 0);
  assert.match((await q(db, `select current_setting('szf.siege_selftest', true) s`))[0].s ?? 'ok 0 (full)', /ok \d+ checks \(full\)/);
  await db.close();
});

/* ---------- 순수 함수: SZFS 와 값 단위 동치 ---------- */
test('순수 함수 동치: 골든 56행 · fnv · 무인 함대 · 점수 · 따라잡기 · G · 수비대 · 목표', async () => {
  const db = await mkdb();
  const src = fs.readFileSync(path.join(HERE, 'siege.test.mjs'), 'utf8');
  const rows = [...src.matchAll(/\[\s*(-?\d+),\s*(\d+),\s*'(\w+)',\s*'([ad])',\s*(\d+),\s*(\d+),\s*(\d+),\s*(\d+),\s*(\d+),\s*(\d+)\s*\]/g)];
  assert.ok(rows.length >= 56, '골든 행 ' + rows.length);
  for (const m of rows) {
    const [week, sec, bloc, side, h, , , , v12, v30] = [+m[1], m[2] | 0, m[3], m[4], +m[5], 0, 0, 0, +m[9], +m[10]];
    const r = (await q(db, `select public.szf_siege_fnv($1) h, public.szf_siege_drone(12,$2,$3,$4,$5) a, public.szf_siege_drone(30,$2,$3,$4,$5) b`, [`siege|${week}|${sec}|${bloc}|${side}`, week, sec, bloc, side]))[0];
    assert.equal(num(r.h), h); assert.equal(num(r.a), v12); assert.equal(num(r.b), v30);
  }
  const R = rng(7);
  for (let i = 0; i < 300; i++) {
    const s = Array.from({ length: 1 + Math.floor(R() * 30) }, () => 'abcXYZ|_-019'[Math.floor(R() * 12)]).join('');
    assert.equal(num((await q(db, 'select public.szf_siege_fnv($1) h', [s]))[0].h), S.fnv1a32(s));
  }
  for (let i = 0; i < 500; i++) {
    const G = 12 + Math.floor(R() * 19), week = Math.floor(R() * 5000), sec = 2 + Math.floor(R() * 4), bloc = BLOCS[Math.floor(R() * 4)], side = R() < 0.5 ? 'a' : 'd';
    assert.equal(num((await q(db, 'select public.szf_siege_drone($1,$2,$3,$4,$5) d', [G, week, sec, bloc, side]))[0].d), S.droneMilli(G, week, sec, bloc, side));
  }
  for (let i = 0; i < 2000; i++) {
    const v = Array.from({ length: Math.floor(R() * 40) }, () => 1 + Math.floor(R() * 30));
    assert.equal(num((await q(db, 'select public.szf_siege_score($1::int[]) s', [v]))[0].s), S.scoreMilli(v), JSON.stringify(v));
  }
  for (let l = 0; l <= 4; l++) for (let o = 0; o <= 4; o++) assert.equal((await q(db, 'select public.szf_siege_catchup($1,$2) c', [l, o]))[0].c, S.catchupMilli(l, o));
  for (let w = 0; w <= 40; w++) assert.equal((await q(db, 'select public.szf_siege_g($1) g', [w]))[0].g, S.gOf(w));
  assert.equal((await q(db, 'select public.szf_siege_g(null) g'))[0].g, S.gOf(null));
  for (let G = 12; G <= 30; G++) {
    assert.equal((await q(db, 'select public.szf_siege_fortcap($1) c', [G]))[0].c, S.fortCap(G));
    assert.equal(num((await q(db, 'select public.szf_siege_garrison($1,false,0,0) g', [G]))[0].g), S.garrisonMilli({ G, owner: null }));
    for (let held = 1; held <= 4; held++) for (const fort of [0, 1, S.fortCap(G)]) {
      assert.equal(num((await q(db, 'select public.szf_siege_garrison($1,true,$2,$3) g', [G, held, fort]))[0].g), S.garrisonMilli({ G, owner: 'commons', heldByOwner: held, fort }), `${G} ${held} ${fort}`);
    }
  }
  for (let i = 0; i < 200; i++) {
    const week = Math.floor(R() * 4000), bi = Math.floor(R() * 4);
    const owners = [2, 3, 4, 5].map(() => (R() < 0.5 ? null : BLOCS[Math.floor(R() * 4)]));
    const om = { 2: owners[0], 3: owners[1], 4: owners[2], 5: owners[3] };
    const a = (await q(db, 'select public.szf_siege_auto($1,$2,$3::text[]) t', [week, bi, owners]))[0].t;
    assert.equal(a, S.autoTarget(week, bi, om), `auto ${week} ${bi} ${owners}`);
    const votes = [0, 0, 0, 0].map(() => (R() < 0.5 ? 0 : 1 + Math.floor(R() * 3)));
    const gar = [0, 0, 0, 0].map(() => Math.floor(R() * 20000));
    const vm = { 2: votes[0], 3: votes[1], 4: votes[2], 5: votes[3] }, gm = { 2: gar[0], 3: gar[1], 4: gar[2], 5: gar[3] };
    assert.equal((await q(db, 'select public.szf_siege_pick($1,$2,$3::text[],$4::int[],$5::bigint[]) t', [week, bi, owners, votes, gar]))[0].t,
      S.pickTarget(vm, { week, blocIndex: bi, owners: om, garrison: gm }), `pick ${week} ${bi}`);
  }
  await db.close();
});

/* ---------- 한 주 통째 판정 동치(무작위 300) ---------- */
test('한 주 판정 동치: 무작위 세계 300(시즌 첫 주 포함)', async () => {
  const db = await mkdb();
  const pool = []; for (let i = 0; i < 10; i++) pool.push(await user(db, null));
  const R = rng(99);
  const pick = n => Math.floor(R() * n);
  let flips = 0;
  for (let c = 0; c < 300; c++) {
    const wk = 4000 + 4 * pick(30) + pick(4);                    // pick(4)==0 이면 시즌 첫 주
    const reset = wk % 4 === 0;
    const wprev = pick(21);
    const owners = [2, 3, 4, 5].map(() => (R() < 0.45 ? null : BLOCS[pick(4)]));
    const G = S.gOf(wprev);
    const stmts = ['delete from public.szf_siege_claims', 'delete from public.szf_siege_result', 'delete from public.szf_siege_state', 'delete from public.szf_siege_fort', 'delete from public.szf_siege_vote',
      'delete from public.szf_siege_pts', 'delete from public.szf_siege_guest', 'delete from public.szf_siege_target', 'delete from public.szf_siege_me',
      `update public.szf_keep set owner = null, keeper_uid = null, preset = 1, since_week = null`];
    owners.forEach((o, i) => { if (o) stmts.push(`update public.szf_keep set owner = '${o}', since_week = ${wk - 3} where sec = ${i + 2}`); });
    stmts.push(`insert into public.szf_siege_state (week, judged_at, g, w) values (${wk - 1}, '2000-01-01', 12, ${wprev})`);
    const om = { 2: owners[0], 3: owners[1], 4: owners[2], 5: owners[3] };
    // 목표: 절반은 직접(전부 유효할 때만), 나머지는 서버가 자동으로 얼린다
    const people = { a: {}, d: {}, fort: {}, targets: {} };
    BLOCS.forEach(b => { people.a[b] = {}; people.d[b] = {}; });
    let direct = !reset && R() < 0.5;
    const tg = {};
    if (direct) { BLOCS.forEach(b => { const ok = [2, 3, 4, 5].filter(s => om[s] !== b); if (!ok.length) direct = false; else tg[b] = ok[pick(ok.length)]; }); }
    if (direct) { BLOCS.forEach(b => { stmts.push(`insert into public.szf_siege_target (week, bloc, sec) values (${wk}, '${b}', ${tg[b]})`); people.targets[b] = tg[b]; }); }
    const kday = kdayOf(wk, 5);
    for (const b of BLOCS) for (const s of [2, 3, 4, 5]) for (const side of ['a', 'd']) {
      if (R() < 0.45) continue;
      const k = 1 + pick(10), arr = [];
      for (let i = 0; i < k; i++) { const u = pool[i]; const p = 1 + pick(24); arr.push(p); stmts.push(`insert into public.szf_siege_pts (week, sec, bloc, side, uid, kday, pts) values (${wk}, ${s}, '${b}', '${side}', '${u}', ${kday}, ${p})`); }
      if (R() < 0.3) { const gp = 1 + pick(6); arr.push(gp); stmts.push(`insert into public.szf_siege_guest (week, kday, sec, bloc, side, pts) values (${wk}, ${kday}, ${s}, '${b}', '${side}', ${gp})`); }
      people[side][b][s] = arr;
    }
    owners.forEach((o, i) => { if (o && R() < 0.6) { const f = pick(S.fortCap(G) + 3); stmts.push(`insert into public.szf_siege_fort (week, sec, bloc, fort) values (${wk}, ${i + 2}, '${o}', ${f})`); people.fort[i + 2] = f; } });
    stmts.push(`update public.szf_clock set t = '${ts(wk, 6, 22, 0, 0)}'::timestamptz, hk_rate = 0 where id = 1`);
    await db.exec(stmts.join(';\n'));
    await anon(db, 'szf_siege_view');
    const held = {}; owners.forEach((o, i) => { if (o) held[i + 2] = { b: o, since: wk - 3, k: 0, pre: '' }; });
    const j = S.judgeWeek({ wk: wk - 1, held, kw: {} }, wk, people, { G });
    const got = await q(db, 'select sec, new_owner, flipped, atk_bloc, atk_milli, def_milli, garrison_milli, g from public.szf_siege_result where week = $1 order by sec', [wk]);
    assert.equal(got.length, 4, `case ${c}`);
    j.results.forEach((r, i) => {
      const g = got[i], tag = `case ${c} wk ${wk} sec ${r.sec}`;
      assert.equal(g.sec, r.sec, tag); assert.equal(g.new_owner ?? '', r.owner, tag); assert.equal(g.flipped, r.flipped, tag);
      assert.equal(g.atk_bloc ?? '', r.atkBloc, tag); assert.equal(num(g.atk_milli), r.atkMilli, tag);
      assert.equal(num(g.def_milli), r.defMilli, tag); assert.equal(num(g.garrison_milli), r.garrisonMilli, tag); assert.equal(g.g, G, tag);
      if (r.flipped) flips++;
    });
  }
  assert.ok(flips > 30, '이어받기가 충분히 섞였다: ' + flips);
  await db.close();
});

/* ---------- 밀린 주: 한 번에 = 한 주씩 ---------- */
test('조용한 세 주 뒤 첫 호출 = 매주 호출 · 동시 첫 호출은 한 번만 판정 · 늦은 쓰기 닫힘', async () => {
  const A = await mkdb(), B = await mkdb();
  const w0 = 4000;
  async function setup(db) {
    const us = []; for (let i = 0; i < 4; i++) us.push(await user(db, BLOCS[i]));
    const ids = us.map(String);
    return ids;
  }
  const ua = await setup(A);
  const ub = await setup(B);
  // 같은 점수를 두 DB 에 직접 넣는다(uid 는 달라도 점수 벡터가 같으면 결과가 같다)
  for (const [db, us] of [[A, ua], [B, ub]]) {
    for (const wk of [w0, w0 + 1, w0 + 2]) {
      const v = [];
      us.forEach((u, i) => { for (const s of [2, 3, 4, 5]) v.push(`(${wk}, ${s}, '${BLOCS[i]}', 'a', '${u}', ${kdayOf(wk, 5)}, ${3 + ((i * 7 + s + wk) % 20)})`); });
      await db.exec(`insert into public.szf_siege_pts (week, sec, bloc, side, uid, kday, pts) values ${v.join(',')}`);
      await db.exec(`insert into public.szf_siege_target (week, bloc, sec) select ${wk}, b, ((${wk} + i) % 4) + 2 from unnest(array['commons','league','assembly','choir']) with ordinality as t(b, i)`);
    }
  }
  const cmp = ['week', 'sec', 'old_owner', 'new_owner', 'flipped', 'atk_bloc', 'atk_milli', 'def_milli', 'garrison_milli', 'g'];
  // A: 매주 그 주 일요일 22:00 직후에 호출
  await clock(A, ts(w0, 0, 1)); await anon(A, 'szf_siege_view');            // 시즌 시작(지난 시즌 채움)
  for (const wk of [w0, w0 + 1, w0 + 2]) { await clock(A, ts(wk, 6, 22, 0, 1)); await anon(A, 'szf_siege_view'); }
  // B: 아무도 부르지 않다가 한참 뒤 첫 호출
  await clock(B, ts(w0, 0, 1)); await anon(B, 'szf_siege_view');
  await clock(B, ts(w0 + 3, 2, 3)); await anon(B, 'szf_siege_view');
  const ra = await q(A, `select ${cmp.join(',')} from public.szf_siege_result where week between ${w0} and ${w0 + 2} order by week, sec`);
  const rb = await q(B, `select ${cmp.join(',')} from public.szf_siege_result where week between ${w0} and ${w0 + 2} order by week, sec`);
  assert.equal(ra.length, 12); assert.deepEqual(rb, ra);
  const kp = d => q(d, 'select sec, owner, since_week, preset from public.szf_keep order by sec');
  assert.deepEqual(await kp(B), await kp(A));
  assert.equal((await q(B, `select count(*)::int n from public.szf_siege_state where week between ${w0} and ${w0 + 2}`))[0].n, 3);
  // 같은 순간 두 번 부르기(동시 첫 호출의 단일 연결 시늉) — 판정은 한 번
  await clock(A, ts(w0 + 3, 6, 22, 0, 0));
  await Promise.all([anon(A, 'szf_siege_view'), anon(A, 'szf_siege_view')]);
  assert.equal((await q(A, `select count(*)::int n from public.szf_siege_result where week = ${w0 + 3}`))[0].n, 4);
  assert.equal((await q(A, `select count(*)::int n from public.szf_siege_state where week = ${w0 + 3}`))[0].n, 1);
  // 늦은 쓰기: 판정 표지가 이미 있는데 시계가 앞이면(기다리는 사이 판정이 끝난 경우) 닫혀 있다
  const late = await user(A, 'league');
  await clock(A, ts(w0 + 4, 5, 3));
  await anon(A, 'szf_siege_view');
  const tgt = (await q(A, `select sec from public.szf_siege_target where week = ${w0 + 4} and bloc = 'league'`))[0].sec;
  await A.exec(`insert into public.szf_siege_state (week, judged_at, g, w) values (${w0 + 4}, now(), 12, 0)`);
  assert.equal(await tryErr(A, late, 'szf_siege_add', ['a', tgt, 'fleet', true]), 'szf:closed');
  assert.equal(await err(anon(A, 'szf_siege_guest', ['a', tgt, 'fleet', true, 0, 'league'])), 'szf:closed');
  await A.close(); await B.close();
});

/* ---------- 점수 흐름: 오류 · 한도 · 손님 · 실시간 · 연합 변경 ---------- */
test('점수: 오류 코드 · 한도 · 가입 7일 · 손님 몫 · 실시간 짝 · 시즌 중 연합 변경', async () => {
  const db = await mkdb();
  const w = 4001;
  const a = await user(db, 'commons'), b = await user(db, 'league'), c = await user(db, 'commons'), nw = await user(db, 'choir', { age: 1 }), inc = await user(db, 'commons', { complete: false });
  await clock(db, ts(w, 1, 10)); await anon(db, 'szf_siege_view');
  assert.equal(await tryErr(db, null, 'szf_siege_add', ['a', 2, 'fleet', true]), 'szf:login');
  assert.equal(await tryErr(db, inc, 'szf_siege_add', ['a', 2, 'fleet', true]), 'szf:no_profile');
  assert.equal(await tryErr(db, a, 'szf_siege_add', ['a', 2, 'fleet', true]), 'szf:not_window');
  assert.equal(await err(anon(db, 'szf_siege_guest', ['a', 2, 'fleet', true, 0, 'commons'])), 'szf:not_window');
  await clock(db, ts(w, 5, 1)); await anon(db, 'szf_siege_view');
  const T = {}; for (const r of await q(db, `select bloc, sec from public.szf_siege_target where week = ${w}`)) T[r.bloc] = r.sec;
  assert.equal(Object.keys(T).length, 4);
  const t = T.commons, other = [2, 3, 4, 5].find(s => s !== t);
  for (const [args, want] of [[['x', t, 'fleet', true], 'szf:bad_arg'], [['a', 9, 'fleet', true], 'szf:bad_arg'], [['a', t, 'nope', true], 'szf:bad_arg'], [['a', t, 'fleet', null], 'szf:bad_arg'],
    [['a', t, 'fleet_live', true], 'szf:bad_arg'], [['a', t, 'fleet_live', true, 0, 'x!'], 'szf:bad_arg'], [['a', t, 'stock', null, 7], 'szf:bad_arg'], [['a', t, 'convoy', null, 6], 'szf:bad_arg'],
    [['a', other, 'fleet', true], 'szf:not_target'], [['d', t, 'fleet', true], 'szf:not_target']]) assert.equal(await tryErr(db, a, 'szf_siege_add', args), want, JSON.stringify(args));
  let r = await rpc(db, a, 'szf_siege_add', ['a', t, 'fleet', true]);
  assert.deepEqual([r.pts_added, r.bloc, r.live, r.capped], [5, 'commons', false, false]);
  assert.equal((await rpc(db, a, 'szf_siege_add', ['a', t, 'fleet', false])).pts_added, 2);
  assert.equal(await tryErr(db, a, 'szf_siege_add', ['a', t, 'fleet', true]), 'szf:cap');
  r = await rpc(db, a, 'szf_siege_add', ['a', t, 'flight', true, 3]); assert.equal(r.pts_added, 6);
  r = await rpc(db, a, 'szf_siege_add', ['a', t, 'flight', false, 0]); assert.deepEqual([r.pts_added, r.reason], [0, 'fail']);
  r = await rpc(db, a, 'szf_siege_add', ['a', t, 'stock', null, 6]); assert.deepEqual([r.pts_added, r.capped, r.pts_today], [4, true, 17]);
  assert.equal(await tryErr(db, a, 'szf_siege_add', ['a', t, 'stock', null, 1]), 'szf:cap');
  assert.equal((await rpc(db, a, 'szf_siege_add', ['a', t, 'flight', true, 0])).pts_added, 1);
  r = await rpc(db, a, 'szf_siege_add', ['a', t, 'convoy', null, 3]); assert.deepEqual([r.pts_added, r.pts_today, r.pts_week], [3, 18, 21]);
  assert.equal(await tryErr(db, a, 'szf_siege_add', ['a', t, 'convoy', null, 1]), 'szf:cap');
  // 하루 24 · 주말 48: 토요일에 24(+비축선 별도), 일요일에 24, 그 뒤는 막힌다
  for (let i = 0; i < 6; i++) await err(rpc(db, a, 'szf_siege_add', ['a', t, 'flight', true, 3]));
  assert.ok((await q(db, 'select pts from public.szf_siege_me where uid = $1', [a]))[0].pts <= 24);
  // 가입 7일 안은 하루 12점
  const tn = T.choir;
  await db.query(`update public.profiles set created_at = $2::timestamptz - interval '1 day' where id = $1`, [nw, ts(w, 5, 1)]);   // 가입 7일 안 — 시계가 가짜라 기준 시각도 같이 옮긴다
  await rpc(db, nw, 'szf_siege_add', ['a', tn, 'fleet', true]); await rpc(db, nw, 'szf_siege_add', ['a', tn, 'fleet', true]);
  r = await rpc(db, nw, 'szf_siege_add', ['a', tn, 'flight', true, 3]); assert.deepEqual([r.pts_added, r.pts_today, r.capped], [2, 12, true]);
  assert.equal(await tryErr(db, nw, 'szf_siege_add', ['a', tn, 'flight', true, 1]), 'szf:cap');
  // 실시간 짝: 같은 방 · 다른 계정 · 승패 맞물림 → 승 6 / 패 3, 한쪽만이면 AI 판 점수, 같은 방 두 번 보고는 cap
  const tl = T.league;
  r = await rpc(db, b, 'szf_siege_add', ['a', tl, 'fleet_live', true, 0, 'roomAAAA1']); assert.deepEqual([r.live, r.pts_added], [false, 5]);
  assert.equal(await tryErr(db, b, 'szf_siege_add', ['a', tl, 'fleet_live', true, 0, 'roomAAAA1']), 'szf:cap');
  const c2 = await user(db, 'league');
  r = await rpc(db, c2, 'szf_siege_add', ['a', tl, 'fleet_live', false, 0, 'roomAAAA1']); assert.deepEqual([r.live, r.pts_added], [true, 3]);
  // 같은 승패(둘 다 이김)는 짝이 아니다
  const c3 = await user(db, 'league'), c4 = await user(db, 'league');
  await rpc(db, c3, 'szf_siege_add', ['a', tl, 'fleet_live', true, 0, 'roomBBBB2']);
  r = await rpc(db, c4, 'szf_siege_add', ['a', tl, 'fleet_live', true, 0, 'roomBBBB2']); assert.equal(r.live, false);
  // 같은 사람이 같은 날 다른 방에서 또 같은 상대와는 실시간 점수가 아니다
  await rpc(db, c3, 'szf_siege_add', ['a', tl, 'fleet_live', false, 0, 'roomCCCC3']).catch(() => {});
  // 손님 몫: 한 사람으로 하루 6점
  let gr = await anon(db, 'szf_siege_guest', ['a', t, 'fleet', true, 0, 'commons']); assert.deepEqual([gr.pts_added, gr.pot], [5, 5]);
  assert.equal(await err(anon(db, 'szf_siege_guest', ['a', t, 'fleet', true, 0, 'nope'])), 'szf:bad_arg');
  assert.equal(await err(anon(db, 'szf_siege_guest', ['a', other, 'fleet', true, 0, 'commons'])), 'szf:not_target');
  gr = await anon(db, 'szf_siege_guest', ['a', t, 'flight', true, 3, 'commons']);
  assert.deepEqual([gr.pts_added, gr.pot], [1, 6]);
  gr = await anon(db, 'szf_siege_guest', ['a', t, 'fleet', true, 0, 'commons']); assert.deepEqual([gr.pts_added, gr.pot], [0, 6]);
  assert.equal((await q(db, `select count(*)::int n from public.szf_siege_guest where week=${w} and sec=${t} and bloc='commons' and side='a'`))[0].n, 1);
  // 연합 변경(다음 시즌부터): 효력 주 전에는 옛 연합, 효력 주부터 새 연합으로 적힌다
  await db.query(`update public.szf_pilots set bloc_next = 'choir', bloc_eff_week = $2 where uid = $1`, [c, w + 1]);
  assert.equal((await rpc(db, c, 'szf_siege_add', ['a', t, 'fleet', true])).bloc, 'commons');
  await clock(db, ts(w + 1, 5, 2)); await anon(db, 'szf_siege_view');
  const tc = (await q(db, `select sec from public.szf_siege_target where week = ${w + 1} and bloc = 'choir'`))[0].sec;
  assert.equal((await rpc(db, c, 'szf_siege_add', ['a', tc, 'fleet', true])).bloc, 'choir');
  assert.equal((await q(db, `select bloc from public.szf_siege_me where uid=$1 and week=${w}`, [c]))[0].bloc, 'commons');
  await db.close();
});

/* ---------- 수령 · 성채 몫 · 선포 · 보강 · 방어진 · 성채지기 ---------- */
test('보상·선포·보강·방어진·성채지기 동률', async () => {
  const db = await mkdb();
  const w = 4001;                                      // 이전 시즌 마지막 주(4000)는 시즌 첫 주, 4001 부터 보유가 이어진다
  const us = {}; for (const b of BLOCS) us[b] = [await user(db, b), await user(db, b), await user(db, b)];
  await clock(db, ts(w, 0, 9)); await anon(db, 'szf_siege_view');
  // 4000 주는 모두 중립에서 시작 → 4001 주 판정에서 한 연합이 한 성채를 가진 상태를 직접 만든다
  await db.exec(`update public.szf_keep set owner='commons', since_week=${w - 1}, keeper_uid='${us.commons[0]}' where sec=2`);
  await clock(db, ts(w, 5, 2)); await anon(db, 'szf_siege_view');
  const T = {}; for (const r of await q(db, `select bloc, sec from public.szf_siege_target where week=${w}`)) T[r.bloc] = r.sec;
  const k = kdayOf(w, 5);
  // league 가 자기 목표에 8점(두 사람이 같은 점수 8 — 키퍼 동률은 uid 가 작은 쪽)
  const [x, y] = us.league.slice(0, 2).sort();
  await db.exec(`insert into public.szf_siege_pts (week, sec, bloc, side, uid, kday, pts) values (${w},${T.league},'league','a','${x}',${k},9),(${w},${T.league},'league','a','${y}',${k},9),(${w},${T.league},'league','a','${us.league[2]}',${k},1)`);
  await db.exec(`insert into public.szf_siege_me (uid, week, kday, bloc, pts) values ('${x}',${w},${k},'league',9),('${y}',${w},${k},'league',9),('${us.league[2]}',${w},${k},'league',1)`);
  // 수비(commons 성채 2): 두 사람, 동점이면 uid 오름차순 첫째가 지킨 사람
  const [dx, dy] = us.commons.slice(1, 3).sort();
  await db.exec(`insert into public.szf_siege_pts (week, sec, bloc, side, uid, kday, pts) values (${w},2,'commons','d','${dx}',${k},8),(${w},2,'commons','d','${dy}',${k},8)`);
  await db.exec(`insert into public.szf_siege_me (uid, week, kday, bloc, pts) values ('${dx}',${w},${k},'commons',8),('${dy}',${w},${k},'commons',8)`);
  // 이어받기를 확정: league 목표 성채가 중립이면 공격 점수를 크게
  await db.exec(`update public.szf_siege_pts set pts = 24 where week=${w} and bloc='league' and uid in ('${x}','${y}')`);
  assert.equal(await tryErr(db, x, 'szf_siege_claim', [w]), 'szf:not_closed');
  await clock(db, ts(w, 6, 22, 0, 1)); await anon(db, 'szf_siege_view');
  const res = await q(db, `select * from public.szf_siege_result where week=${w} order by sec`);
  const rl = res.find(r => r.sec === T.league);
  if (rl.flipped) assert.equal(rl.keeper_uid, x, '같은 점수면 uid 가 작은 사람이 성채지기');
  const r2 = res.find(r => r.sec === 2);
  if (!r2.flipped) assert.equal(r2.keeper_uid, dx, '지켜 낸 성채: 가장 많이 막은 사람(동점은 uid 오름차순)');
  // 수령
  const c1 = await rpc(db, x, 'szf_siege_claim', [w]);
  assert.ok(c1.pods >= 1 && c1.bloc === 'league' && c1.muster.base === 1, JSON.stringify(c1));
  assert.equal(await tryErr(db, x, 'szf_siege_claim', [w]), 'szf:claimed');
  assert.equal(await tryErr(db, us.choir[0], 'szf_siege_claim', [w]), 'szf:no_part');
  assert.equal(await tryErr(db, x, 'szf_siege_claim', [w - 9]), 'szf:bad_arg');
  assert.equal(await tryErr(db, x, 'szf_siege_claim', [w + 5]), 'szf:not_closed');
  // 다음 주: 성채 몫 · 선포 · 보강 · 방어진
  await clock(db, ts(w + 1, 0, 9)); await anon(db, 'szf_siege_view');
  const owner2 = (await q(db, 'select owner, keeper_uid from public.szf_keep where sec=2'))[0];
  const holder = us[owner2.owner][0];
  const sh = await rpc(db, holder, 'szf_keep_share'); assert.equal(sh.pods, 1);
  assert.equal(await tryErr(db, holder, 'szf_keep_share'), 'szf:claimed');
  await clock(db, ts(w + 1, 1, 9));
  assert.equal((await rpc(db, holder, 'szf_keep_share')).pods, 1);                // 다음 날은 다시 받는다
  const notOwner = BLOCS.find(b => !(await_owned(b)));
  function await_owned(b) { return false; }
  const outsider = us[BLOCS.find(b => b !== owner2.owner)][0];
  assert.equal(await tryErr(db, outsider, 'szf_siege_fort', [2, 1]), 'szf:not_owner');
  const f1 = await rpc(db, holder, 'szf_siege_fort', [2, 2]); assert.equal(f1.fort, 2);
  const f2 = await rpc(db, holder, 'szf_siege_fort', [2, 30]); assert.equal(f2.fort, f1.cap);
  assert.equal(await tryErr(db, holder, 'szf_siege_fort', [2, 1]), 'szf:cap');
  assert.equal(await tryErr(db, holder, 'szf_siege_fort', [2, 0]), 'szf:bad_arg');
  // 방어진은 성채지기만
  const kp = owner2.keeper_uid;
  if (kp) {
    assert.equal((await rpc(db, kp, 'szf_siege_preset', [2, 2])).preset, 2);
    const other = us[owner2.owner].find(u => u !== kp);
    assert.equal(await tryErr(db, other, 'szf_siege_preset', [2, 0]), 'szf:not_keeper');
  }
  assert.equal(await tryErr(db, holder, 'szf_siege_preset', [2, 9]), 'szf:bad_arg');
  // 선포: 지난 성채전에 3점 이상 낸 사람만 · 가진 성채는 대상이 아님 · 한 표를 바꿀 수 있다
  assert.equal(await tryErr(db, us.choir[1], 'szf_siege_vote', [3]), 'szf:no_vote');
  assert.equal(await tryErr(db, x, 'szf_siege_vote', [9]), 'szf:bad_arg');
  const own = (await q(db, `select sec from public.szf_keep where owner='league' order by sec`)).map(r => r.sec)[0];
  if (own) assert.equal(await tryErr(db, x, 'szf_siege_vote', [own]), 'szf:own_keep');
  const free = [2, 3, 4, 5].filter(s => s !== own && (s !== undefined));
  const pickSec = free.find(s => s !== own);
  assert.equal((await rpc(db, x, 'szf_siege_vote', [pickSec])).ok, true);
  assert.equal((await rpc(db, x, 'szf_siege_vote', [free[free.length - 1]])).ok, true);
  assert.equal((await q(db, `select count(*)::int n from public.szf_siege_vote where week=${w + 1} and uid=$1`, [x]))[0].n, 1);
  // 성채전 중에는 선포·보강·방어진이 닫힌다
  await clock(db, ts(w + 1, 5, 2)); await anon(db, 'szf_siege_view');
  assert.equal(await tryErr(db, x, 'szf_siege_vote', [pickSec]), 'szf:closed');
  assert.equal(await tryErr(db, holder, 'szf_siege_fort', [2, 1]), 'szf:not_window');
  assert.equal(await tryErr(db, holder, 'szf_siege_preset', [2, 1]), 'szf:not_window');
  await db.close();
});

/* ---------- 읽기 규칙 · 개인정보 ---------- */
test('읽기 규칙: 가림 · 빛의 지연 · 계정 id · 직접 읽기 금지', async () => {
  const db = await mkdb();
  const w = 4001;
  const me = await user(db, 'commons', { sec: 2 }), foe = await user(db, 'league', { sec: 5 }), keeper = await user(db, 'choir');
  await clock(db, ts(w, 0, 9)); await anon(db, 'szf_siege_view');
  await db.exec(`update public.szf_keep set owner='choir', since_week=${w - 1}, keeper_uid='${keeper}' where sec=3`);
  await clock(db, ts(w, 5, 2)); await anon(db, 'szf_siege_view');
  const T = {}; for (const r of await q(db, `select bloc, sec from public.szf_siege_target where week=${w}`)) T[r.bloc] = r.sec;
  await rpc(db, me, 'szf_siege_add', ['a', T.commons, 'flight', true, 3]);
  await rpc(db, foe, 'szf_siege_add', ['a', T.league, 'flight', true, 3]);
  const keepsOf = v => Object.fromEntries(v.keeps.map(k => [k.sec, k]));
  // 일요일 정오 전: 내 숫자는 보이고 남의 것은 빛의 지연에 따라(먼 섹터는 어제 소식)
  await clock(db, ts(w, 6, 11, 59, 59));
  let v = await rpc(db, me, 'szf_siege_view');
  assert.equal(v.hidden, false);
  assert.ok(keepsOf(v)[T.commons].atk.commons > 0, '내 공격 숫자');
  // 일요일 정오 이후: 남의 숫자 null, 내 숫자 그대로
  await clock(db, ts(w, 6, 12, 0, 0));
  v = await rpc(db, me, 'szf_siege_view');
  assert.equal(v.hidden, true);
  assert.ok(keepsOf(v)[T.commons].atk.commons > 0);
  for (const k of v.keeps) for (const [b, val] of Object.entries(k.atk)) if (b !== 'commons') assert.equal(val, null, `남의 숫자 가림 ${k.sec} ${b}`);
  const vg = await anon(db, 'szf_siege_view');
  for (const k of vg.keeps) for (const val of Object.values(k.atk)) assert.equal(val, null);
  // 계정 id 는 하나도 없고(성채지기도 닉네임만), 프로필은 닉네임만
  const ids = JSON.stringify(vg).match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g) || [];
  assert.deepEqual(ids, [], '계정 id 는 어디에도 없다: ' + ids);
  const ks = keepsOf(vg)[3].keeper; assert.deepEqual(Object.keys(ks).sort(), ['nickname']);
  assert.ok(!/email|manual_status|last_seen|banned/.test(JSON.stringify(vg)));
  assert.ok(Object.keys(v.my).every(k => ['bloc', 'next', 'eff_week', 'target', 'target_frozen', 'pts_today', 'pts_week', 'convoy', 'keeper_of', 'voted', 'can_vote', 'share_ready', 'claimable'].includes(k)));
  // 정지된 성채지기는 가린다
  await db.exec(`update public.profiles set banned_at = now() where id = '${keeper}'`);
  assert.equal(keepsOf(await anon(db, 'szf_siege_view'))[3].keeper, null);
  // 표를 직접 읽으려는 시도는 막힌다
  for (const t of ['szf_siege_pts', 'szf_siege_me', 'szf_siege_guest', 'szf_siege_target', 'szf_siege_live', 'szf_siege_vote', 'szf_siege_fort', 'szf_siege_result', 'szf_siege_claims', 'szf_siege_share', 'szf_siege_state', 'szf_siege_snap', 'szf_keep']) {
    for (const role of ['anon', 'authenticated']) {
      await db.exec(`set role ${role}`);
      const e = await err(db.query(`select * from public.${t} limit 1`));
      await db.exec('reset role');
      assert.match(e || '', /permission denied/, `${role} ${t}`);
    }
  }
  assert.match(await tryErr(db, me, 'szf_siege_tick') || '', /permission denied|does not exist/);
  // 판정 뒤: 판정 결과가 보이고(이어받음은 빛이 오기 전까지 가림) 점수 쓰기는 닫힘
  await clock(db, ts(w, 6, 22, 0, 0));
  const vj = await rpc(db, foe, 'szf_siege_view'); assert.equal(vj.phase, 'judged');
  assert.equal(vj.last.week, w);
  await db.close();
});

/* ---------- 두 번 올려도 · 청소 ---------- */
test('두 번 올리기 · 청소 범위 · 시즌 포드', async () => {
  const db = await mkdb();
  const w0 = 4000;
  const u = await user(db, 'commons');
  await clock(db, ts(w0, 0, 1)); await anon(db, 'szf_siege_view');
  await db.exec(SIEGE);                                              // 세 번째 올리기도 자가 시험을 통과한다
  assert.equal((await q(db, 'select count(*)::int n from public.szf_keep'))[0].n, 4);
  // 시즌 포드: 한 시즌 4주 중 3점 이상 낸 주가 2주 이상
  for (const wk of [w0, w0 + 1, w0 + 2]) await db.exec(`insert into public.szf_siege_me (uid, week, kday, bloc, pts) values ('${u}', ${wk}, ${kdayOf(wk, 5)}, 'commons', 3)`);
  await clock(db, ts(w0 + 4, 0, 3)); await anon(db, 'szf_siege_view');
  const r = await rpc(db, u, 'szf_siege_claim', [w0 + 3]);
  assert.equal(r.season.qualifying, 3); assert.ok(r.season.pods >= 2);
  assert.equal(await tryErr(db, u, 'szf_siege_claim', [w0 + 3]), 'szf:claimed');
  // 청소: 판정 4주보다 오래된 점수 행만 지운다
  await db.exec(`insert into public.szf_siege_pts (week, sec, bloc, side, uid, kday, pts) values (${w0 - 5}, 2, 'commons', 'a', '${u}', ${kdayOf(w0 - 5, 5)}, 1), (${w0 + 2}, 2, 'commons', 'a', '${u}', ${kdayOf(w0 + 2, 5)}, 1)`);
  await db.query('select public.szf_siege_housekeep()');
  assert.equal((await q(db, `select count(*)::int n from public.szf_siege_pts where week = ${w0 - 5}`))[0].n, 0);
  assert.equal((await q(db, `select count(*)::int n from public.szf_siege_pts where week = ${w0 + 2}`))[0].n, 1);
  await db.close();
});

/* ---------- 검토 반영 (1·2차 적대적 검토): 손님 몫 · 이름 가리기 · 빛의 지연 · 앞섬·뒤짐 · 선포 표 · 짝 · 권한 ---------- */
const kdayAt = (w, d) => 20458 + 7 * w + d;
const resetKeeps = db => db.exec(`update public.szf_keep set owner = null, keeper_uid = null, preset = 1, since_week = null`);
const pillarsOf = async (db, w, sec, bloc, side) => num((await q(db, `select public.szf_siege_pillars(${w}, ${sec}, '${bloc}', '${side}') p`))[0].p);
async function addPts(db, w, sec, bloc, side, uid, pts, day = 5) {
  await db.exec(`insert into public.szf_siege_pts (week, sec, bloc, side, uid, kday, pts) values (${w}, ${sec}, '${bloc}', '${side}', '${uid}', ${kdayAt(w, day)}, ${pts})`);
  await db.exec(`insert into public.szf_siege_me (uid, week, kday, bloc, pts) values ('${uid}', ${w}, ${kdayAt(w, day)}, '${bloc}', ${pts}) on conflict (uid, week, kday) do update set pts = public.szf_siege_me.pts + ${pts}`);
}

test('손님 몫: 로그인한 사람은 못 부른다 · 하루 6점·주말 12 · 0점 호출과 가림 구간은 몫을 알려 주지 않는다 (1차 F1·F4)', async () => {
  const db = await mkdb();
  const w = 4001;
  const a = await user(db, 'commons');
  await clock(db, ts(w, 0, 9)); await anon(db, 'szf_siege_view');
  await clock(db, ts(w, 5, 1)); await anon(db, 'szf_siege_view');
  const t = (await q(db, `select sec from public.szf_siege_target where week = ${w} and bloc = 'commons'`))[0].sec;
  assert.match((await tryErr(db, a, 'szf_siege_guest', ['a', t, 'fleet', true, 0, 'commons'])) || '(통과함)', /permission denied/);                 // 로그인 역할은 권한이 없다
  assert.equal(await err(rpc(db, a, 'szf_siege_guest', ['a', t, 'fleet', true, 0, 'commons'], 'anon')), 'szf:forbidden');                     // 신원이 실려 오면 거절
  let g = await anon(db, 'szf_siege_guest', ['a', t, 'flight', true, 3, 'commons']); assert.deepEqual([g.pts_added, g.pot], [6, 6]);
  g = await anon(db, 'szf_siege_guest', ['a', t, 'flight', true, 3, 'commons']); assert.deepEqual([g.pts_added, g.pot], [0, 6]);
  for (const args of [['a', t, 'stock', null, 0, 'commons'], ['a', t, 'flight', false, 0, 'commons'], ['a', t, 'convoy', null, 0, 'commons']]) {
    const z = await anon(db, 'szf_siege_guest', args); assert.deepEqual([z.pts_added, z.pot], [0, null], JSON.stringify(args));
  }
  await clock(db, ts(w, 6, 12));                                                                                                            // 일요일 정오 = 가림 구간
  g = await anon(db, 'szf_siege_guest', ['a', t, 'flight', true, 3, 'commons']); assert.deepEqual([g.pts_added, g.pot], [6, null]);
  g = await anon(db, 'szf_siege_guest', ['a', t, 'flight', true, 3, 'commons']); assert.deepEqual([g.pts_added, g.pot], [0, null]);
  assert.equal((await q(db, `select sum(pts)::int n from public.szf_siege_guest where week = ${w} and sec = ${t} and bloc = 'commons' and side = 'a'`))[0].n, 12);
  assert.equal(await pillarsOf(db, w, t, 'commons', 'a'), 12000);                                                                          // 손님 몫 전체 = 한 사람 12점 (계정 한도 48점의 4분의 1 이하)
  await db.close();
});

test('성채지기 이름: 계정 id 는 안 나가고 정지·오프라인 표시·이전 판정의 정지 성채지기는 가린다 (1차 F3)', async () => {
  const db = await mkdb();
  const w = 4001;
  const k1 = await user(db, 'commons'), k2 = await user(db, 'choir'), k3 = await user(db, 'league');
  await clock(db, ts(w, 0, 9)); await anon(db, 'szf_siege_view');
  await db.exec(`update public.szf_keep set owner = 'commons', keeper_uid = '${k1}', since_week = ${w - 1} where sec = 2;
                 update public.szf_keep set owner = 'choir', keeper_uid = '${k2}', since_week = ${w - 1} where sec = 3;
                 update public.szf_siege_result set keeper_uid = '${k3}' where week = ${w - 1} and sec = 4;
                 update public.profiles set banned_at = now() where id = '${k3}'`);
  let v = await anon(db, 'szf_siege_view');
  assert.deepEqual(Object.keys(v.keeps[0].keeper), ['nickname']);
  assert.equal(JSON.stringify(v).match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g), null, '계정 id 가 어디에도 없다');
  assert.equal(v.last.results.find(r => r.sec === 4).keeper, null, '지금은 성채지기가 아닌 이전 판정의 정지 성채지기도 가린다');
  await db.exec(`update public.profiles set manual_status = 'offline' where id = '${k1}'`);
  v = await anon(db, 'szf_siege_view');
  assert.equal(v.keeps[0].keeper, null, '오프라인 표시 성채지기는 가린다');
  assert.equal(v.keeps[1].keeper.nickname.startsWith('Sg'), true);
  assert.deepEqual((await rpc(db, k1, 'szf_siege_view')).my.keeper_of, [2], '본인은 my.keeper_of 로 안다');
  await db.close();
});

test('빛이 오는 중: 가진 수·시즌 누적·성채 몫이 소식보다 먼저 새지 않는다 · 늦게 처음 부른 호출도 22:00 부터 센다 · 시즌 첫 주 판정 직후에도 새 주인 (1차 F9·2차 F4·F5)', async () => {
  const db = await mkdb();
  const a = await user(db, 'commons', { sec: 5 }), c = await user(db, 'commons', { sec: 1 });
  let w = 4001;
  await clock(db, ts(w, 0, 9)); await anon(db, 'szf_siege_view'); await resetKeeps(db);
  await clock(db, ts(w, 5, 1)); await anon(db, 'szf_siege_view');
  const T = (await q(db, `select sec from public.szf_siege_target where week = ${w} and bloc = 'commons'`))[0].sec;
  await addPts(db, w, T, 'commons', 'a', a, 24);
  await clock(db, ts(w, 6, 22, 0, 1));
  const va = await rpc(db, a, 'szf_siege_view');                                       // 점수를 낸 사람은 바로 본다
  assert.equal(va.keeps[T - 2].owner, 'commons'); assert.equal(va.keeps[T - 2].pending, false); assert.equal(va.my.share_ready, true);
  const vc = await rpc(db, c, 'szf_siege_view');                                       // 점수를 안 낸 사람에게는 아직 빛이 오는 중
  assert.equal(vc.keeps[T - 2].pending, true); assert.equal(vc.keeps[T - 2].owner, null);
  assert.equal(vc.held.commons, 0); assert.equal(vc.kw.commons, 0); assert.equal(vc.my.share_ready, false);
  assert.equal(vc.last.results.some(r => r.sec === T), false);
  assert.equal(await tryErr(db, c, 'szf_keep_share'), 'szf:none');
  await clock(db, ts(w, 6, 22, 11));
  const vc2 = await rpc(db, c, 'szf_siege_view');
  assert.equal(vc2.keeps[T - 2].pending, false); assert.equal(vc2.keeps[T - 2].owner, 'commons'); assert.equal(vc2.held.commons, 1); assert.equal(vc2.kw.commons, 1); assert.equal(vc2.my.share_ready, true);
  assert.equal((await rpc(db, c, 'szf_keep_share')).pods, 1);
  // 아무도 일요일 22:00 에 부르지 않았다 → 월요일 00:01 첫 호출(점수 안 낸 사람)도 판정 시각은 22:00, 빛의 지연은 그때부터 센다
  w = 4002;
  await clock(db, ts(w, 0, 9)); await anon(db, 'szf_siege_view'); await resetKeeps(db);
  await clock(db, ts(w, 5, 1)); await anon(db, 'szf_siege_view');
  const T2 = (await q(db, `select sec from public.szf_siege_target where week = ${w} and bloc = 'commons'`))[0].sec;
  await addPts(db, w, T2, 'commons', 'a', a, 24);
  await clock(db, ts(w + 1, 0, 0, 1));
  const v3 = await rpc(db, c, 'szf_siege_view');
  assert.equal((await q(db, `select judged_at = $1::timestamptz ok from public.szf_siege_state where week = ${w}`, [ts(w, 6, 22)]))[0].ok, true);
  assert.equal(v3.keeps[T2 - 2].pending, false); assert.equal(v3.keeps[T2 - 2].owner, 'commons');
  assert.equal(v3.last.results.some(r => r.sec === T2 && r.flipped), true);
  // 시즌 첫 주(주 % 4 = 0): 판정 ~ 월요일 00:00 사이에도 새 주인이 보이고 성채 몫이 열린다(예전에는 keep 표가 아니라 '모두 중립'을 읽었다)
  w = 4004;
  await clock(db, ts(w, 0, 9)); await anon(db, 'szf_siege_view');
  await clock(db, ts(w, 5, 1)); await anon(db, 'szf_siege_view');
  const T3 = (await q(db, `select sec from public.szf_siege_target where week = ${w} and bloc = 'commons'`))[0].sec;
  await addPts(db, w, T3, 'commons', 'a', a, 24);
  await clock(db, ts(w, 6, 22, 11, 0));
  const v4 = await rpc(db, c, 'szf_siege_view');
  assert.equal(v4.phase, 'judged'); assert.equal(v4.keeps[T3 - 2].owner, 'commons'); assert.equal(v4.held.commons, 1);
  assert.equal((await rpc(db, c, 'szf_keep_share')).pods, 1);
  await db.close();
});

test('앞섬·뒤짐(lead)도 먼 성채에서는 어제 소식으로 센다 (1차 F5)', async () => {
  const db = await mkdb();
  const w = 4001;
  const me = await user(db, 'commons', { sec: 1 }), d = await user(db, 'league', { sec: 5 });
  await clock(db, ts(w, 0, 9)); await anon(db, 'szf_siege_view');
  await resetKeeps(db);
  await db.exec(`update public.szf_keep set owner = 'league', since_week = ${w - 1} where sec = 5`);
  await clock(db, ts(w, 5, 1)); await anon(db, 'szf_siege_view');
  await db.exec(`update public.szf_siege_target set sec = 5 where week = ${w} and bloc = 'commons'`);
  await addPts(db, w, 5, 'commons', 'a', me, 15);                                     // 내 공격 17297(따라잡기 12% 포함) — 어제까지의 수비 16324 보다 높고, 오늘의 수비 40324 보다 낮다
  await addPts(db, w, 5, 'league', 'd', d, 24);
  let v = await rpc(db, me, 'szf_siege_view'); let k = v.keeps.find(x => x.sec === 5);
  assert.deepEqual([k.fresh, k.atk.commons, k.def, k.lead], [false, 17297, 16324, true], '섹터 1 에서 섹터 5 는 2시간 늦다 — 남의 수비 숫자와 앞섬이 같은 어제 소식');
  await clock(db, ts(w, 5, 1, 30)); v = await rpc(db, me, 'szf_siege_view'); k = v.keeps.find(x => x.sec === 5);
  assert.deepEqual([k.fresh, k.def, k.lead], [false, 16324, true]);
  await clock(db, ts(w, 5, 3)); v = await rpc(db, me, 'szf_siege_view'); k = v.keeps.find(x => x.sec === 5);    // 빛이 닿았다
  assert.deepEqual([k.fresh, k.def, k.lead], [true, 40324, false]);
  await db.close();
});

test('선포 표: 정지된 계정의 표는 세지 않는다 (1차 F6)', async () => {
  const db = await mkdb();
  const w = 4001;
  const v1 = await user(db, 'commons'), v2 = await user(db, 'commons'), v3 = await user(db, 'commons');
  await clock(db, ts(w, 0, 9)); await anon(db, 'szf_siege_view'); await resetKeeps(db);
  for (const u of [v1, v2, v3]) await db.exec(`insert into public.szf_siege_me (uid, week, kday, bloc, pts) values ('${u}', ${w - 1}, ${kdayAt(w - 1, 5)}, 'commons', 3)`);
  await rpc(db, v1, 'szf_siege_vote', [3]); await rpc(db, v2, 'szf_siege_vote', [3]); await rpc(db, v3, 'szf_siege_vote', [4]);
  await db.exec(`update public.profiles set banned_at = now() where id in ('${v1}', '${v2}')`);
  await clock(db, ts(w, 5, 1)); await anon(db, 'szf_siege_view');
  assert.equal((await q(db, `select sec from public.szf_siege_target where week = ${w} and bloc = 'commons'`))[0].sec, 4, '정지된 두 표(성채 3)는 빠지고 남은 한 표(성채 4)가 이긴다');
  await db.close();
});

test('실시간 짝: 방 잠금 + paired_with is null (동시 경쟁은 단일 연결이라 재현 못 함 — 코드 핀) · 한 승자에 두 패자가 붙지 않는다 (1차 F8 · 2차 F3)', async () => {
  assert.match(SIEGE, /pg_advisory_xact_lock\(hashtextextended\('siege-room\|'/);
  assert.match(SIEGE, /pg_advisory_xact_lock\(hashtextextended\('siege-pair\|'/);                       // 3차 V2-F2: 두 방에서 같은 두 사람이 동시에 짝이 되는 길(진짜 겹침은 pg 시험 (j))
  assert.match(SOCIAL, /limit 2000 for update skip locked\);/);                                          // 3차 V2-F1: 기회 청소는 잠긴 한도 행을 건너뛴다(pg 시험 (i))
  assert.match(SIEGE, /set local lock_timeout = '5s';/);                                              // 3차 V1-N1
  assert.match(SIEGE, /update public\.szf_siege_live set paired_with = me\s+where[^;]*and paired_with is null;/);
  const db = await mkdb();
  const w = 4001;
  const A = await user(db, 'commons'), B = await user(db, 'commons'), C = await user(db, 'commons');
  await clock(db, ts(w, 0, 9)); await anon(db, 'szf_siege_view');
  await clock(db, ts(w, 5, 1)); await anon(db, 'szf_siege_view');
  const t = (await q(db, `select sec from public.szf_siege_target where week = ${w} and bloc = 'commons'`))[0].sec;
  assert.deepEqual((r => [r.pts_added, r.live])(await rpc(db, A, 'szf_siege_add', ['a', t, 'fleet_live', true, 0, 'roomPAIR1'])), [5, false]);
  assert.deepEqual((r => [r.pts_added, r.live])(await rpc(db, B, 'szf_siege_add', ['a', t, 'fleet_live', false, 0, 'roomPAIR1'])), [3, true]);
  assert.deepEqual((r => [r.pts_added, r.live])(await rpc(db, C, 'szf_siege_add', ['a', t, 'fleet_live', false, 0, 'roomPAIR1'])), [2, false], '이미 짝이 있는 승자에게는 붙지 않는다');
  assert.equal((await q(db, `select count(*)::int n from public.szf_siege_live where room_hash = 'roomPAIR1' and paired_with is not null`))[0].n, 2);
  await db.close();
});

/* ---------- 읽기 비용 (2차 검토 R1-F2): 어깨너머 표 ---------- */
/* 1차 검토 때의 전황 읽기 함수(표 없이 호출마다 전부 새로 센다)를 그대로 기준(oracle)으로 둔다 — 표가 신선하면 모든 사람·모든 단계에서 글자 하나 다르지 않아야 한다. */
const REF_VIEW = String.raw`create or replace function public.szf_siege_view() returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
    me uuid := auth.uid(); v_blocs text[] := public.szf_siege_blocs(); v_now timestamptz; wk int; v_kday int; inw numeric; phase text; hidden boolean;
    v_bloc text; v_vsec int := 1; v_owners text[]; v_g int; v_held int[]; v_leader int := 0; v_elapsed numeric; v_next numeric;
    v_m int; mst public.szf_siege_state; v_part boolean := false; v_ban uuid[]; v_kban uuid[];
    keeps jsonb := '[]'::jsonb; s int; bi int; b text; o text; oi int; kp public.szf_keep; res public.szf_siege_result;
    v_fort int; gar bigint; fresh boolean; atk jsonb; def bigint; lead boolean; av bigint; tv bigint; mine boolean; pend boolean; maxd int;
    shown text; kjson jsonb; weeks int; nick text; best bigint; dtrue bigint; atrue bigint; v_s0 int;
    v_targets jsonb := '{}'::jsonb; v_my jsonb; v_last jsonb := null; v_tgt int; v_frozen boolean := false; v_pz public.szf_pilots;
    v_today int := 0; v_week_pts int := 0; v_conv int := 0; v_voted int; v_can boolean := false; v_prev int := 0; v_share boolean := false;
    v_keeper_of int[] := '{}'; v_claimable int[] := '{}'; v_heldj jsonb; v_kwj jsonb; v_sup text;
    v_vo text[]; v_vheld int[]; v_pends boolean[] := '{}'; dview bigint; v_kuids uuid[];
begin
    perform public.szf_siege_tick();
    v_now := public.szf_now(); wk := public.szf_week(); v_kday := public.szf_day(); inw := public.szf_siege_inweek();
    phase := public.szf_siege_phase_of(inw); hidden := (phase = 'siege' and inw >= 561600);
    v_elapsed := extract(epoch from v_now)::numeric + 32400 - v_kday::numeric * 86400;
    v_next := case phase when 'peace' then 432000 when 'siege' then 597600 else 604800 end;
    if me is not null then
        v_bloc := public.szf_bloc_of(me);
        select * into v_pz from public.szf_pilots z where z.uid = me;
        v_vsec := coalesce(v_pz.sec, 1);
    end if;
    select max(x.week) into v_m from public.szf_siege_state x;
    select * into mst from public.szf_siege_state x where x.week = v_m;
    if me is not null and v_m is not null then
        v_part := exists (select 1 from public.szf_siege_me x where x.uid = me and x.week = v_m);
    end if;
    v_owners := public.szf_siege_owners(wk); v_g := public.szf_siege_g_for(wk); v_held := public.szf_siege_held(v_owners);
    for bi in 1 .. 4 loop v_leader := greatest(v_leader, v_held[bi]); end loop;
    v_ban := public.szf_banned_of(array(select distinct x.uid from public.szf_siege_pts x where x.week = wk));
    -- 이름을 가릴 성채지기: 지금 성채지기 + 마지막 판정 결과의 성채지기 중 정지·오프라인 표시인 사람
    v_kuids := array(select k.keeper_uid from public.szf_keep k where k.keeper_uid is not null
                     union select r.keeper_uid from public.szf_siege_result r where r.week = v_m and r.keeper_uid is not null);
    v_kban := public.szf_siege_quiet_of(v_kuids);
    v_vo := public.szf_siege_owners_for(me, wk);          -- 이 사람이 읽을 수 있는 주인(빛이 안 온 성채는 옛 주인)
    if phase <> 'peace' then
        select coalesce(jsonb_object_agg(t.bloc, t.sec), '{}'::jsonb) into v_targets from public.szf_siege_target t where t.week = wk;
    end if;

    for s in 2 .. 5 loop
        o := v_owners[s - 1]; oi := case when o is null then null else array_position(v_blocs, o) end;
        select * into kp from public.szf_keep k where k.sec = s;
        select * into res from public.szf_siege_result r where r.week = v_m and r.sec = s;
        pend := public.szf_siege_pend(me, s);
        v_pends := v_pends || pend;
        v_fort := case when o is null then 0 else coalesce((select f.fort from public.szf_siege_fort f where f.week = wk and f.sec = s and f.bloc = o), 0) end;
        gar := public.szf_siege_garrison(v_g, o is not null, case when oi is null then 0 else v_held[oi] end, v_fort);
        fresh := public.szf_lag_seconds(v_vsec, s) <= v_elapsed;
        maxd := case when fresh then null else v_kday - 1 end;
        atk := '{}'::jsonb; def := null; lead := null;
        if phase = 'judged' then
            if res.week = wk then
                gar := res.garrison_milli;
                if not pend then
                    atk := case when res.atk_bloc is null then '{}'::jsonb else jsonb_build_object(res.atk_bloc, res.atk_milli) end;
                    def := res.def_milli;
                end if;
            end if;
        elsif phase = 'siege' then
            best := null; atrue := null;
            for bi in 1 .. 4 loop
                b := v_blocs[bi];
                if b is distinct from o and exists (select 1 from public.szf_siege_target t where t.week = wk and t.bloc = b and t.sec = s) then
                    mine := (b = v_bloc);
                    av := null; tv := null;
                    if mine then
                        -- 우리 연합의 숫자는 언제나 지금
                        tv := public.szf_siege_side(v_g, wk, s, b, 'a', public.szf_siege_pillars(wk, s, b, 'a', null, v_ban), v_leader, v_held[bi]);
                        atrue := tv; av := tv;
                    elsif not hidden or o = v_bloc then
                        -- 남의 숫자: 이 섹터에서 빛이 닿은 만큼만(먼 성채는 어제까지 — maxd). 앞섬·뒤짐(lead)도 같은 데이터로 센다(검토 1차 F5)
                        tv := public.szf_siege_side(v_g, wk, s, b, 'a', public.szf_siege_pillars(wk, s, b, 'a', maxd, v_ban), v_leader, v_held[bi]);
                        if o = v_bloc then best := greatest(best, tv); end if;
                        if not hidden then av := tv; end if;
                    end if;
                    atk := atk || jsonb_build_object(b, av);
                end if;
            end loop;
            dview := null;
            if o is null then
                def := gar; dtrue := gar; dview := gar;
            else
                if o = v_bloc then
                    dtrue := gar + public.szf_siege_side(v_g, wk, s, o, 'd', public.szf_siege_pillars(wk, s, o, 'd', null, v_ban), v_leader, v_held[oi]);
                    dview := dtrue; def := dtrue;
                elsif not hidden or atrue is not null then
                    dview := gar + public.szf_siege_side(v_g, wk, s, o, 'd', public.szf_siege_pillars(wk, s, o, 'd', maxd, v_ban), v_leader, v_held[oi]);
                    if not hidden then def := dview; end if;
                end if;
            end if;
            if v_bloc is not null then
                if o = v_bloc then lead := (best is null or dtrue > best);
                elsif atrue is not null then lead := atrue > dview;
                end if;
            end if;
        end if;
        shown := v_vo[s - 1];
        kjson := null;
        if not pend and o is not null and kp.keeper_uid is not null and not (kp.keeper_uid = any(v_kban)) then
            select p.nickname into nick from public.profiles p where p.id = kp.keeper_uid;
            kjson := jsonb_build_object('nickname', nick);       -- 계정 id 는 내보내지 않는다(내가 성채지기인지는 my.keeper_of 가 안다)
        end if;
        weeks := case when shown is null or pend or kp.since_week is null then null else greatest(1, wk - kp.since_week) end;
        keeps := keeps || jsonb_build_object('sec', s, 'owner', shown, 'keeper', kjson, 'weeks', weeks,
                     'preset', case when pend then null else kp.preset end, 'fort', v_fort, 'garrison', gar, 'atk', atk, 'def', def,
                     'fresh', fresh, 'lead', lead, 'pending', pend);
    end loop;

    -- 내 것
    if me is not null then
        select coalesce(sum(x.pts) filter (where x.kday = v_kday), 0), coalesce(sum(x.pts), 0) + coalesce(sum(x.convoy), 0), coalesce(sum(x.convoy), 0)
          into v_today, v_week_pts, v_conv from public.szf_siege_me x where x.uid = me and x.week = wk;
        if v_bloc is not null then
            select t.sec into v_tgt from public.szf_siege_target t where t.week = wk and t.bloc = v_bloc;
            v_frozen := v_tgt is not null;
            if v_tgt is null and phase = 'peace' then v_tgt := public.szf_siege_pick_for(wk, v_bloc); end if;
            v_keeper_of := array(select k.sec::int from public.szf_keep k where k.keeper_uid = me and k.owner = v_bloc
                                    and v_owners[k.sec - 1] is not distinct from v_bloc order by k.sec);
            v_share := coalesce(v_bloc = any(v_vo), false) and coalesce((select s2.kday from public.szf_siege_share s2 where s2.uid = me), -1) < v_kday;
        end if;
        select v2.sec into v_voted from public.szf_siege_vote v2 where v2.week = wk and v2.uid = me;
        select coalesce(sum(x.pts), 0) + coalesce(sum(x.convoy), 0) into v_prev from public.szf_siege_me x where x.uid = me and x.week = wk - 1;
        v_can := phase = 'peace' and not public.szf_siege_is_reset(wk) and v_bloc is not null and v_prev >= 3;
        v_claimable := array(select q.week from (select x.week from public.szf_siege_me x
                                 where x.uid = me and v_m is not null and x.week between v_m - 3 and v_m
                                 group by x.week having sum(x.pts) + sum(x.convoy) >= 6 or ((x.week % 4) + 4) % 4 = 3) q
                              where exists (select 1 from public.szf_siege_state st where st.week = q.week)
                                and not exists (select 1 from public.szf_siege_claims c where c.week = q.week and c.uid = me) order by q.week);
    end if;
    v_my := jsonb_build_object('bloc', v_bloc,
        'next', case when v_pz.bloc_next is not null and wk < v_pz.bloc_eff_week then v_pz.bloc_next end,
        'eff_week', case when v_pz.bloc_next is not null and wk < v_pz.bloc_eff_week then v_pz.bloc_eff_week end,
        'target', v_tgt, 'target_frozen', v_frozen, 'pts_today', v_today, 'pts_week', v_week_pts, 'convoy', v_conv,
        'keeper_of', to_jsonb(v_keeper_of), 'voted', v_voted, 'can_vote', v_can, 'share_ready', v_share, 'claimable', to_jsonb(v_claimable));

    -- 마지막 판정 결과(아직 빛이 안 온 성채는 뺀다)
    if v_m is not null then
        select jsonb_build_object('week', v_m, 'judged_at_ms', floor(extract(epoch from mst.judged_at) * 1000)::bigint, 'results',
            coalesce(jsonb_agg(jsonb_build_object('sec', r.sec, 'prev', r.old_owner, 'owner', r.new_owner, 'flipped', r.flipped,
                'atk_bloc', r.atk_bloc, 'atk_milli', r.atk_milli, 'def_milli', r.def_milli, 'garrison_milli', r.garrison_milli, 'g', r.g,
                'keeper', case when r.keeper_uid is null or r.keeper_uid = any(v_kban) then null
                               else jsonb_build_object('nickname', (select p.nickname from public.profiles p where p.id = r.keeper_uid)) end) order by r.sec), '[]'::jsonb))
          into v_last from public.szf_siege_result r
         where r.week = v_m
           and not v_pends[r.sec - 1];
    end if;

    v_s0 := public.szf_kseason(wk) * 4;
    -- 가진 성채 수·시즌 누적도 이 사람이 읽을 수 있는 주인으로 센다(빛이 안 온 성채는 옛 주인 — 다른 칸으로 소식이 먼저 새지 않게)
    v_vheld := public.szf_siege_held(v_vo);
    select jsonb_object_agg(bb.b, v_vheld[bb.i]) into v_heldj from unnest(v_blocs) with ordinality as bb (b, i);
    select jsonb_object_agg(bb.b, (select count(*) from public.szf_siege_result r where r.week between v_s0 and v_s0 + 3
                                      and (case when r.week = v_m and v_pends[r.sec - 1] then r.old_owner else r.new_owner end) = bb.b))
      into v_kwj from unnest(v_blocs) as bb (b);
    v_sup := public.szf_siege_support_now();
    return jsonb_build_object('v', 1, 'now_ms', floor(extract(epoch from v_now) * 1000)::bigint, 'week', wk, 'season', public.szf_kseason(wk),
        'phase', phase, 'hidden', hidden, 'ends_at', floor((extract(epoch from v_now)::numeric + (v_next - inw)) * 1000)::bigint,
        'g', v_g, 'support', v_sup, 'vote_open', (phase = 'peace' and not public.szf_siege_is_reset(wk)),
        'held', v_heldj, 'kw', v_kwj, 'targets', v_targets, 'my', v_my, 'keeps', keeps, 'last', v_last);
end
$$;`;
const addRef = db => db.exec(REF_VIEW.replace('create or replace function public.szf_siege_view()', 'create or replace function public.szf_ref_view()'));
const inval = db => db.exec('update public.szf_siege_snap set valid = false');
const snapRow = async db => (await q(db, 'select valid, inv::int inv, gen::int gen, ttl_ms from public.szf_siege_snap'))[0];
function diffPaths(a, b, p = '') {
  if (JSON.stringify(a) === JSON.stringify(b)) return [];
  if (a && b && typeof a === 'object' && typeof b === 'object' && Array.isArray(a) === Array.isArray(b)) {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    return [...keys].flatMap(k => diffPaths(a[k], b[k], p ? p + '.' + k : k));
  }
  return [p];
}

test('어깨너머 표: 신선하면 모든 사람·모든 단계에서 1차 검토 때의 전황과 글자 하나 다르지 않다 · 표가 낡으면 공유 막대만 다르다', async () => {
  const db = await mkdb({ ttl0: false });
  await db.exec('update public.szf_siege_snap set ttl_ms = 60000');
  await addRef(db);
  const w = 4001, P = {};
  for (const b of BLOCS) P[b] = [await user(db, b, { sec: 1 }), await user(db, b, { sec: 3 }), await user(db, b, { sec: 5 })];
  const lone = await user(db, null), scorerBanned = await user(db, 'league', { sec: 3 });
  const viewers = [['손님', null, 'anon'], ['서약 안 한 로그인', lone, 'authenticated'], ['정지 점수자', scorerBanned, 'authenticated']];
  for (const b of BLOCS) [1, 3, 5].forEach((s, i) => viewers.push([`${b}/섹터${s}`, P[b][i], 'authenticated']));
  let points = 0;
  async function same(label, { keep } = {}) {
    for (const [name, uid, role] of viewers) {
      const a = await rpc(db, uid, 'szf_siege_view', [], role), b = await rpc(db, uid, 'szf_ref_view', [], role);
      assert.deepEqual(a, b, `${label} / ${name}`);
      points++;
    }
  }
  await clock(db, ts(w, 0, 9)); await anon(db, 'szf_siege_view');
  await db.exec(`update public.szf_keep set owner='commons', since_week=${w - 2}, keeper_uid='${P.commons[0]}', preset=2 where sec=2;
                 update public.szf_keep set owner='league', since_week=${w - 1}, keeper_uid='${P.league[1]}' where sec=3;
                 update public.szf_keep set owner='choir', since_week=${w - 3}, keeper_uid='${P.choir[2]}' where sec=5;
                 insert into public.szf_siege_fort (week, sec, bloc, fort) values (${w}, 2, 'commons', 3), (${w}, 3, 'league', 2)`);
  for (const b of BLOCS) await db.exec(`insert into public.szf_siege_me (uid, week, kday, bloc, pts) values ('${P[b][0]}', ${w - 1}, ${kdayAt(w - 1, 5)}, '${b}', 6), ('${P[b][1]}', ${w - 1}, ${kdayAt(w - 1, 5)}, '${b}', 6)`);
  await inval(db);
  await same('월요일 평시');
  await rpc(db, P.league[0], 'szf_siege_vote', [4]); await rpc(db, P.choir[1], 'szf_siege_vote', [3]); await rpc(db, P.assembly[0], 'szf_siege_vote', [5]);
  await inval(db);
  await same('평시 선포 뒤');
  await clock(db, ts(w, 4, 23, 59, 59)); await same('금요일 23:59:59');
  await clock(db, ts(w, 5, 0, 0, 1)); await same('토요일 00:00:01 (목표가 얼었다)');
  const T = {}; for (const r of await q(db, `select bloc, sec from public.szf_siege_target where week = ${w}`)) T[r.bloc] = r.sec;
  await clock(db, ts(w, 5, 1));
  for (const b of BLOCS) for (const u of P[b]) {
    await rpc(db, u, 'szf_siege_add', ['a', T[b], 'flight', true, 3]);
    const own = { commons: 2, league: 3, choir: 5 }[b];
    if (own) await rpc(db, u, 'szf_siege_add', ['d', own, 'fleet', true]);
  }
  await rpc(db, scorerBanned, 'szf_siege_add', ['a', T.league, 'fleet', true]);
  await db.exec(`update public.profiles set banned_at = now() where id = '${scorerBanned}'`);
  await anon(db, 'szf_siege_guest', ['a', T.assembly, 'fleet', true, 0, 'assembly']);
  await inval(db);
  await same('토요일 01:00 (먼 성채는 어제 소식)');
  await clock(db, ts(w, 5, 3)); await same('토요일 03:00 (표를 그대로 쓴다)');
  const g3 = (await snapRow(db)).gen;
  // 표가 낡았다: 다른 사람이 점수를 더 냈다(표는 아직 안 바뀜) — 다른 것은 공유 막대(atk · def · lead)뿐이어야 한다
  await db.exec(`insert into public.szf_siege_pts (week, sec, bloc, side, uid, kday, pts) values (${w}, ${T.league}, 'league', 'a', '${P.assembly[2]}', ${kdayAt(w, 5)}, 20), (${w}, 3, 'league', 'd', '${P.assembly[2]}', ${kdayAt(w, 5)}, 20)`);
  let stale = 0;
  for (const [name, uid, role] of viewers) {
    const a = await rpc(db, uid, 'szf_siege_view', [], role), b = await rpc(db, uid, 'szf_ref_view', [], role);
    const d = diffPaths(a, b); stale += d.length;
    for (const p of d) assert.match(p, /^keeps\.\d+\.(atk\.\w+|def|lead)$/, `${name}: 표가 낡았을 때 다른 곳은 공유 막대뿐이어야 한다 — ${p}`);
  }
  assert.ok(stale > 0, '표가 정말 낡은 채로 읽혔다');
  assert.equal((await snapRow(db)).gen, g3, '낡은 표를 읽는 동안 다시 만들지 않았다');
  await inval(db); await same('표를 무효로 하면 다시 같다');
  await clock(db, ts(w, 6, 0, 30)); await db.exec(`insert into public.szf_siege_pts (week, sec, bloc, side, uid, kday, pts) values (${w}, ${T.choir}, 'choir', 'a', '${P.commons[2]}', ${kdayAt(w, 6)}, 9)`);
  await inval(db); await same('일요일 00:30 (새 날)');
  await clock(db, ts(w, 6, 11, 59, 59)); await same('일요일 11:59:59');
  const g11 = (await snapRow(db)).gen;
  await clock(db, ts(w, 6, 12, 0, 0)); await same('일요일 12:00:00 (정오 전에 만든 표 + 가림은 읽을 때)');
  assert.equal((await snapRow(db)).gen, g11, '가림은 표에 굽지 않는다 — 정오를 넘어도 같은 표');
  await clock(db, ts(w, 6, 21, 59, 59)); await same('일요일 21:59:59');
  await clock(db, ts(w, 6, 22, 0, 0)); await same('일요일 22:00:00 (판정 · 빛이 오는 중)');
  await clock(db, ts(w, 6, 22, 5)); await same('일요일 22:05');
  await clock(db, ts(w, 6, 22, 11)); await same('일요일 22:11');
  await clock(db, ts(w + 1, 0, 0, 1)); await same('다음 월요일 00:00:01');
  await clock(db, ts(4004, 5, 1)); await same('시즌 첫 주 토요일');
  await clock(db, ts(4004, 6, 22, 5)); await same('시즌 첫 주 판정 뒤');
  assert.ok(points > 200, '비교 횟수 ' + points);
  await db.close();
});

/* 표의 동작을 값으로 확인한다. 어긋난 것의 이름을 모아 돌려준다 — 정상 SQL 에서는 빈 배열, 망가뜨린 변형에서는 비지 않아야 한다(아래 변이 시험). */
async function snapChecks(db) {
  const bad = []; const chk = (c, m) => { if (!c) bad.push(m); };
  const w = 4001;
  const a = await user(db, 'commons', { sec: 5 }), b = await user(db, 'league', { sec: 1 }), kp = await user(db, 'choir', { sec: 3 });
  await db.exec('update public.szf_siege_snap set ttl_ms = 60000, valid = false');
  await clock(db, ts(w, 0, 9)); await anon(db, 'szf_siege_view');
  await db.exec(`insert into public.szf_siege_me (uid, week, kday, bloc, pts) values ('${a}', ${w - 1}, ${kdayAt(w - 1, 5)}, 'commons', 6)`);
  const vr = await rpc(db, a, 'szf_siege_vote', [3]);
  chk(vr.ok === true && vr.sec === 3 && vr.target === 3, '선포는 방금 표가 반영된 임시 목표를 돌려준다');
  await db.exec(`update public.szf_keep set owner = 'commons', since_week = ${w - 1} where sec = 2`);   // 우리 연합이 지키는 성채 — 정오 뒤에도 공격 숫자가 가려져야 한다
  await clock(db, ts(w, 4, 23, 59, 59)); await anon(db, 'szf_siege_view');
  const s0 = await snapRow(db); chk(s0.valid, '평시 표가 만들어진다');
  await clock(db, ts(w, 5, 0, 0, 0)); await db.query('select public.szf_siege_tick()');
  let s1 = await snapRow(db); chk(!s1.valid && s1.inv > s0.inv, '목표 얼리기는 같은 트랜잭션에서 표를 무효로 만든다');
  await clock(db, ts(w, 5, 1));
  const T = {}; for (const r of await q(db, `select bloc, sec from public.szf_siege_target where week = ${w}`)) T[r.bloc] = r.sec;
  const atkOf = v => v.keeps.find(k => k.sec === T.commons).atk.commons;
  let v = await rpc(db, a, 'szf_siege_view'); const g0 = (await snapRow(db)).gen; const X = atkOf(v);
  for (let i = 0; i < 30; i++) await (i % 2 ? anon(db, 'szf_siege_view') : rpc(db, a, 'szf_siege_view'));
  chk((await snapRow(db)).gen === g0, '서른 번 불러도 표는 다시 만들어지지 않는다(ttl 안)');
  const r = await rpc(db, a, 'szf_siege_add', ['a', T.commons, 'fleet', true]);
  v = await rpc(db, a, 'szf_siege_view');
  chk(r.pts_today === 5 && v.my.pts_today === 5 && v.my.pts_week === 5, '내 점수는 표와 상관없이 바로 보인다');
  chk(atkOf(v) === X && (await snapRow(db)).gen === g0, '공유 막대는 표가 낡을 때까지 그대로다(우리 연합 것도)');
  await db.exec(`update public.szf_siege_snap set built_at = built_at - interval '2 minutes'`);
  v = await rpc(db, a, 'szf_siege_view');
  chk((await snapRow(db)).gen === g0 + 1 && atkOf(v) > X, 'ttl 이 지나면 새로 만들고 새 점수가 막대에 반영된다');
  // 성채지기 이름은 표를 거치지 않는다: 오프라인 표시·정지가 ttl 안에서도 바로 가려진다
  await db.exec(`update public.szf_keep set owner = 'choir', keeper_uid = '${kp}', since_week = ${w - 1} where sec = 3`);
  await anon(db, 'szf_siege_view');
  const g1 = (await snapRow(db)).gen;
  const nickOf = v2 => v2.keeps.find(k => k.sec === 3).keeper;
  chk((await snapRow(db)).gen === g1 && nickOf(await anon(db, 'szf_siege_view'))?.nickname, '성채지기 닉네임이 보인다');
  await db.exec(`update public.profiles set manual_status = 'offline' where id = '${kp}'`);
  chk(nickOf(await anon(db, 'szf_siege_view')) === null && (await snapRow(db)).gen === g1, '오프라인 표시한 성채지기는 ttl 안에서도 바로 가려진다');
  await db.exec(`update public.profiles set manual_status = 'online' where id = '${kp}'`);
  await db.exec(`update public.profiles set banned_at = now() where id = '${kp}'`);
  chk(nickOf(await anon(db, 'szf_siege_view')) === null && (await snapRow(db)).gen === g1, '정지된 성채지기는 ttl 안에서도 바로 가려진다');
  await db.exec(`update public.profiles set banned_at = null where id = '${kp}'`);
  // 표가 그려진 세계가 바뀌면(무효화를 못 받았더라도) 쓰지 않는다: 주인 · 얼린 목표 · 날짜
  await db.exec(`update public.szf_keep set owner = 'league', keeper_uid = null where sec = 4`);
  await anon(db, 'szf_siege_view'); chk((await snapRow(db)).gen === g1 + 1, '주인이 바뀌면 표를 다시 만든다');
  await db.exec(`update public.szf_siege_target set sec = case when sec = 2 then 3 else 2 end where week = ${w} and bloc = 'choir'`);
  await anon(db, 'szf_siege_view'); chk((await snapRow(db)).gen === g1 + 2, '얼린 목표가 바뀌면 표를 다시 만든다');
  await clock(db, ts(w, 6, 0, 30)); await anon(db, 'szf_siege_view');
  chk((await snapRow(db)).gen === g1 + 3, '날이 바뀌면 ttl 안이어도 새로 만든다');
  // 가림은 읽을 때 씌운다 — 우리가 지키는 성채(2번)를 다른 연합이 노리는 상태로
  await db.exec(`update public.szf_siege_target set sec = 2 where week = ${w} and bloc = 'league'`);
  await clock(db, ts(w, 6, 11, 59, 59)); await rpc(db, a, 'szf_siege_view');
  const g2 = (await snapRow(db)).gen;
  const vo = await rpc(db, a, 'szf_siege_view');
  chk(vo.keeps.some(k => Object.entries(k.atk).some(([bl, x]) => bl !== 'commons' && x !== null)), '정오 전: 남의 숫자가 보인다');
  await clock(db, ts(w, 6, 12, 0, 0));
  const vh = await rpc(db, a, 'szf_siege_view');
  chk((await snapRow(db)).gen === g2 && vh.hidden && vh.keeps.every(k => Object.entries(k.atk).every(([bl, x]) => bl === 'commons' || x === null)) && atkOf(vh) !== null, '정오가 지나도 같은 표 — 남의 숫자만 읽을 때 가려진다');
  // 판정도 표를 무효로 만든다
  const g3 = (await snapRow(db)); await clock(db, ts(w, 6, 22, 0, 0)); await db.query('select public.szf_siege_tick()');
  const s3 = await snapRow(db); chk(!s3.valid && s3.inv > g3.inv, '판정은 같은 트랜잭션에서 표를 무효로 만든다');
  // 표는 아무도 직접 못 읽는다
  for (const role of ['anon', 'authenticated']) {
    await db.exec(`set role ${role}`);
    const e1 = await err(db.query('select * from public.szf_siege_snap')), e2 = await err(db.query(`select public.szf_siege_snap_get(1, 1, 'peace', '{}'::jsonb, '{}'::text[])`));
    await db.exec('reset role');
    chk(/permission denied/.test(e1 || '') && /permission denied/.test(e2 || ''), `${role}: 표와 표 함수는 직접 못 건드린다`);
  }
  return bad;
}

test('어깨너머 표: ttl · 내 점수 바로 보임 · 성채지기 이름 바로 가림 · 세계가 바뀌면 안 씀 · 무효화 · 가림은 읽을 때 · 직접 읽기 금지', async () => {
  const db = await mkdb({ ttl0: false });
  const bad = await snapChecks(db);
  assert.deepEqual(bad, []);
  await db.close();
});

test('어깨너머 표 비용: 계정 1500 명이 점수를 낸 주에서 ttl 안 호출은 표를 읽기만 한다', async () => {
  const db = await mkdb({ ttl0: false });
  const w = 4001, N = 1500;
  await clock(db, ts(w, 0, 9)); await anon(db, 'szf_siege_view');
  await db.exec(`update public.szf_keep set owner = (array['commons','league','assembly','choir'])[sec - 1], since_week = ${w - 2}`);
  await clock(db, ts(w, 5, 12)); await anon(db, 'szf_siege_view');
  await db.exec(`
    create temp table seedu as select gen_random_uuid() as id, g as i from generate_series(1, ${N}) g;
    insert into auth.users select id from seedu;
    insert into public.profiles (id, nickname, profile_complete, created_at) select id, 'B' || i, true, now() - interval '90 days' from seedu;
    insert into public.szf_pilots (uid, bloc, sec) select id, (array['commons','league','assembly','choir'])[1 + (i % 4)], 1 + (i % 8) from seedu;
    update public.profiles set banned_at = now() where id in (select id from seedu where i % 40 = 0);
    insert into public.szf_siege_pts (week, sec, bloc, side, uid, kday, pts)
      select ${w}, t.sec, t.bloc, 'a', s.id, ${kdayAt(w, 5)}, 3 + (s.i % 20) from seedu s join public.szf_siege_target t on t.week = ${w} and t.bloc = (array['commons','league','assembly','choir'])[1 + (s.i % 4)];`);
  const me = (await q(db, `select id from seedu where i % 40 <> 0 order by i limit 1`))[0].id;
  const run = async (cold) => {
    const t = [];
    for (let i = 0; i < 40; i++) {
      if (cold) await inval(db);
      const a = performance.now(); await rpc(db, i % 2 ? me : null, 'szf_siege_view', [], i % 2 ? 'authenticated' : 'anon'); t.push(performance.now() - a);
    }
    t.sort((x, y) => x - y); return t[t.length >> 1];
  };
  await db.exec('update public.szf_siege_snap set ttl_ms = 60000');
  const g0 = (await snapRow(db)).gen;
  const warm = await run(false);
  assert.ok((await snapRow(db)).gen <= g0 + 1, '40 번 불러도 표는 많아야 한 번 새로 만든다');
  const cold = await run(true);
  console.log(`  전황 읽기 중앙값(PGlite, 계정 ${N}): 표를 새로 만들 때 ${cold.toFixed(1)} ms · 표를 읽을 때 ${warm.toFixed(1)} ms`);
  assert.ok(warm < cold, `표가 효과가 없다: warm ${warm} cold ${cold}`);
  await db.close();
});

/* ---------- 항목 3: 빛길 파일을 어떤 순서로 다시 올려도 성채전 권한은 그대로 ---------- */
const SOCIAL_ANON = ['szf_dest_view', 'szf_lag_seconds', 'szf_ping', 'szf_world'];
const SOCIAL_AUTH = 'szf_beacon_ack,szf_beacon_put,szf_clear,szf_dest_view,szf_hs_accept,szf_hs_offer,szf_hs_peek,szf_key_set,szf_lag_seconds,szf_light,szf_links,szf_mail_box,szf_mail_open,szf_mail_send,szf_me_sync,szf_names,szf_ping,szf_pledge,szf_season_claim,szf_thanks_claim,szf_unlink,szf_world'.split(',');
const SIEGE_ANON = ['szf_siege_guest', 'szf_siege_view'];
const SIEGE_AUTH = ['szf_keep_share', 'szf_siege_add', 'szf_siege_claim', 'szf_siege_fort', 'szf_siege_preset', 'szf_siege_view', 'szf_siege_vote'];
async function privState(db) {
  const fn = async who => (await q(db, `select string_agg(p.proname, ',') s from pg_proc p where p.pronamespace='public'::regnamespace and p.proname like 'szf\\_%' and has_function_privilege('${who}', p.oid, 'execute')`))[0].s?.split(',').sort() ?? [];
  const tabs = (await q(db, `select count(*)::int n from pg_class c where c.relnamespace='public'::regnamespace and c.relkind='r' and c.relname like 'szf\\_%' and c.relrowsecurity
      and not has_table_privilege('anon', c.oid, 'select,insert,update,delete') and not has_table_privilege('authenticated', c.oid, 'select,insert,update,delete')`))[0].n;
  return { anon: await fn('anon'), auth: await fn('authenticated'), tabs };
}
test('빛길 SQL 과 성채전 SQL 을 어떤 순서로 몇 번 올려도 권한 집합이 같고 두 자가 시험이 매번 통과한다 (R1-F7 · R2-F6)', async () => {
  // 'S' = 빛길 파일을 다시 올림, 'G' = 성채전 파일을 (다시) 올림. 시작 상태 = 빛길 한 번 올라간 DB
  const orders = [['S', 'G'], ['G', 'S'], ['G', 'G'], ['G', 'S', 'G', 'S'], ['S', 'G', 'S', 'S', 'G', 'G', 'S']];
  for (const order of orders) {
    const db = await mkdb({ apply: false });
    let sieged = false;
    for (const [i, step] of order.entries()) {
      const tag = order.join('') + ' #' + (i + 1) + step;
      await db.exec(step === 'S' ? SOCIAL : SIEGE);
      if (step === 'G') sieged = true;
      const st = await privState(db);
      const wantAnon = [...SOCIAL_ANON, ...(sieged ? SIEGE_ANON : [])].sort(), wantAuth = [...new Set([...SOCIAL_AUTH, ...(sieged ? SIEGE_AUTH : [])])].sort();
      assert.deepEqual(st.anon, wantAnon, tag + ' anon'); assert.deepEqual(st.auth, wantAuth, tag + ' authenticated');
      assert.equal(st.tabs, sieged ? 33 : 20, tag + ' 표(20 + 13)는 전부 RLS · 직접 권한 없음');
      const t = (await q(db, `select current_setting('${step === 'S' ? 'szf.selftest' : 'szf.siege_selftest'}', true) s`))[0].s;
      assert.match(t, /^ok \d+ checks \(full\)$/, tag + ' 자가 시험');
      if (sieged) assert.equal((await anon(db, 'szf_siege_view')).v, 1, tag + ' 손님이 전황을 읽는다');
    }
    await db.close();
  }
});

/* 사회 파일의 확인 select 는 자기 표만 센다 */
test('빛길 파일 맨 끝 확인 select 는 성채전 뒤에도 전부 true (표 19개 = 자기 것만)', async () => {
  const db = await mkdb();
  const rows = await db.exec(SOCIAL);
  const last = rows[rows.length - 1].rows[0];
  assert.deepEqual(Object.entries(last).filter(([k, v]) => v !== true && k !== 'selftest').map(([k]) => k), []);
  await db.close();
});


/* ---------- 일부러 망가뜨리기: 자가 시험이 실제로 잡는가 ---------- */
test('망가뜨린 변형은 올리는 순간 자가 시험이 거부한다', async () => {
  const breaks = [
    ['하루 함대전 2판 한도', 'if r.fleet_n >= 2 then', 'if r.fleet_n >= 9 then'],
    ['손님 몫 6점 한도', 'added := greatest(0, least(raw, 6 - pot));', 'added := greatest(0, least(raw, 99 - pot));'],
    ['판정 경계 22:00', "when p_inweek < 597600 then 'siege'", "when p_inweek < 597601 then 'siege'"],
    ['무인 함대 시드', '% 2147483646) + 1', '% 2147483645) + 1'],
    ['손님에게 점수 쓰기 열기', "if f.proname = 'szf_siege_view' then", "if f.proname in ('szf_siege_view', 'szf_siege_add') then"],
    ['손님 함수를 로그인 사용자에게도 열기', "execute format('grant execute on function %s to anon', f.sig);", "execute format('grant execute on function %s to anon, authenticated', f.sig);"],
    ['기둥 가중치', '(array[1000, 707, 577, 500, 447, 408, 378, 354])[rn::int]', '(array[1000, 700, 577, 500, 447, 408, 378, 354])[rn::int]'],
    ['따라잡기 상한', 'least(360, 120 * d)', 'least(480, 120 * d)'],
    // 검토 2차 F1 — 판정 경로의 규칙 값을 자가 시험이 직접 잡는가 (하나라도 살아남으면 운영자 DB 의 증명이 비는 것이다)
    ['기둥 가중치(판정용 pillars)', '(array[1000, 707, 577, 500, 447, 408, 378, 354])[r.rn::int]', '(array[1000, 700, 577, 500, 447, 408, 378, 354])[r.rn::int]'],
    ['꼬리 한도 240(판정용 pillars)', '+ 100 * least(coalesce(sum(case when r.rn > 8 then r.s end), 0), 240)', '+ 100 * least(coalesce(sum(case when r.rn > 8 then r.s end), 0), 2400)'],
    ['공격 동률은 순서가 뒤인 쪽이 아니다', 'select p_atk > p_c_atk or (p_atk = p_c_atk', 'select p_atk >= p_c_atk or (p_atk = p_c_atk'],
    ['공격 = 수비는 이어받지 않는다', 'flipped := chal is not null and chal_atk > def;', 'flipped := chal is not null and chal_atk >= def;'],
    ['가입 7일 안 하루 12점', 'v_day_cap := case when v_new then 12 else 24 end;', 'v_day_cap := case when v_new then 24 else 24 end;'],
    ['보강 한도 클램프', 'fort := greatest(0, least(public.szf_siege_fortcap(g), coalesce(p_fort, 0)));', 'fort := greatest(0, coalesce(p_fort, 0));'],
    ['참가 포드 최소 6점', 'v_total >= 6 and v_core >= 3', 'v_total >= 1 and v_core >= 3'],
    ['참가 포드 핵심 3점', 'v_total >= 6 and v_core >= 3', 'v_total >= 6 and v_core >= 0'],
    ['G 는 지난주 W 로', 'where s.week = p_week - 1)', 'where s.week = p_week)'],
    ['정지 계정 제외(판정)', 'v_ban := public.szf_banned_of(array(select distinct x.uid from public.szf_siege_pts x where x.week = p_week));\n    for s in 2 .. 5 loop', "v_ban := '{}'::uuid[];\n    for s in 2 .. 5 loop"],
    ['비축 하루 4점', 'raw := least(p_stars, 4 - r.stock_pts, 6 - wk_stock);', 'raw := least(p_stars, 8 - r.stock_pts, 6 - wk_stock);'],
    ['다시 성공한 비행 1점', 'raw := case when r.flight_n = 0 then 3 + p_stars else 1 end;', 'raw := case when r.flight_n = 0 then 3 + p_stars else 2 end;'],
    ['손님 실시간 승 5점', "when 'fleet_live' then case when p_won then 5 else 2 end", "when 'fleet_live' then case when p_won then 6 else 2 end"],
    ['W 에서 정지 계정 제외', 'and not (x.uid = any(v_wban))', ''],
    ['시즌 첫 주 판정 직후 주인', 'and not exists (select 1 from public.szf_siege_state s2 where s2.week = p_week) then', 'then'],
    ['판정 시각 = 예정된 시각', 'v_now timestamptz := public.szf_siege_judge_ts(p_week);', 'v_now timestamptz := public.szf_now();'],
    ['로그인한 사람은 손님 몫을 못 부른다', "if auth.uid() is not null then raise exception 'szf:forbidden'; end if;", ''],
    ['가림 구간 손님 몫 비공개', 'case when v_hidden then null else pot + added end', 'pot + added'],
    ['0점 손님 호출은 몫을 알려 주지 않는다', "if raw <= 0 then return jsonb_build_object('pts_added', 0, 'pot', null, 'bloc', p_bloc); end if;", ''],
    // 2차 검토 R1-F2 — 어깨너머 표의 규칙 (자가 시험이 못 잡는 것은 아래 snapChecks 가 잡는다: 둘 중 하나는 반드시 거부해야 한다)
    ['표가 ttl 이 지나도 계속 쓰인다', 'and (not p_need_fresh or clock_timestamp() - p_s.built_at < make_interval(secs => p_s.ttl_ms / 1000.0))', 'and true'],
    ['표를 그려진 날 말고도 쓴다', ' and p_s.kday = p_kday', ''],
    ['표를 주인이 바뀐 세계에서도 쓴다', ' and p_s.owners is not distinct from p_owners', ''],
    ['표를 얼린 목표가 바뀐 세계에서도 쓴다', ' and p_s.targets is not distinct from p_targets', ''],
    ['판정이 표를 무효로 만들지 않는다', 'perform public.szf_siege_snap_inval();      -- 판정이 끝났다', 'null;      -- 판정이 끝났다'],
    ['목표 얼리기가 표를 무효로 만들지 않는다', 'perform public.szf_siege_snap_inval();      -- 목표가 얼었다', 'null;      -- 목표가 얼었다'],
    ['선포가 임시 목표를 돌려주지 않는다', ", 'target', public.szf_siege_pick_for(wk, v_bloc));", ');'],
    ['가림이 풀린다(정오 이후 남의 숫자)', 'if not hidden then av := tv; end if;', 'av := tv;'],
    ['정지·오프라인 성채지기를 안 가린다', 'and kp.keeper_uid is not null and not (kp.keeper_uid = any(v_kban)) then', 'and kp.keeper_uid is not null then'],
    // 3차 검토 R2-F1 — 판정·수령·선포·청소 규칙 값 하나하나(검토자가 자가 시험을 통과시킨 변이 15개 + 추가 16개). 하나라도 살아남으면 운영자 DB 의 증명이 비는 것이다
    ['판정에 따라잡기가 안 걸린다(공격)', "public.szf_siege_pillars(p_week, s, b, 'a', null, v_ban), v_leader, v_held[bi])", "public.szf_siege_pillars(p_week, s, b, 'a', null, v_ban), 0, v_held[bi])"],
    ['판정에 따라잡기가 안 걸린다(수비)', "public.szf_siege_pillars(p_week, s, v_own, 'd', null, v_ban), v_leader, v_held[oi])", "public.szf_siege_pillars(p_week, s, v_own, 'd', null, v_ban), 0, v_held[oi])"],
    ['성채 주인의 보강이 수비에 안 들어간다', 'else coalesce((select f.fort from public.szf_siege_fort f where f.week = p_week and f.sec = s and f.bloc = v_own), 0) end;', 'else 0 end;'],
    ['수비 무인 함대 하한 100→110', 'lo := 100; hi := 500', 'lo := 110; hi := 500'],
    ['수비 무인 함대 씨앗이 공격 편', "szf_siege_side(v_g, p_week, s, v_own, 'd', public.szf_siege_pillars", "szf_siege_side(v_g, p_week, s, v_own, 'a', public.szf_siege_pillars"],
    ['지켜 낸 성채의 성채지기 동점 순서', "x.bloc = v_own and x.side = 'd' and not (x.uid = any(v_ban))\n             group by x.uid order by sum(x.pts) desc, x.uid limit 1;", "x.bloc = v_own and x.side = 'd' and not (x.uid = any(v_ban))\n             group by x.uid order by sum(x.pts) desc, x.uid desc limit 1;"],
    ['이어받은 성채의 성채지기 동점 순서', "x.bloc = chal and x.side = 'a' and not (x.uid = any(v_ban))\n             group by x.uid order by sum(x.pts) desc, x.uid limit 1;", "x.bloc = chal and x.side = 'a' and not (x.uid = any(v_ban))\n             group by x.uid order by sum(x.pts) desc, x.uid desc limit 1;"],
    ['지원 연합 = 가장 적은 곳', 'select min(c.n) as mn from c)', 'select max(c.n) as mn from c)'],
    ['수령 보너스 8점', "x.side = case when r.flipped then 'a' else 'd' end), 0) >= 8", "x.side = case when r.flipped then 'a' else 'd' end), 0) >= 9"],
    ['수령 보너스는 지켜 낸 성채에도', 'and (r.flipped or r.old_owner = v_bloc)) then', 'and r.flipped) then'],
    ['수령 지원 포드', 'if st.support is not distinct from v_bloc then v_support := 1; end if;', 'if st.support is distinct from v_bloc then v_support := 1; end if;'],
    ['시즌 포드 3점 이상 낸 주 2주', 'if v_q >= 2 then', 'if v_q >= 3 then'],
    ['시즌 포드 최다 연합 +1', 'v_top := true; v_spods := v_spods + 1;', 'v_top := true;'],
    ['이어받으면 방어진이 기본으로', 'new_owner := chal; new_since := p_week; new_preset := 1;', 'new_owner := chal; new_since := p_week; new_preset := kp.preset;'],
    ['손님 몫은 날마다 한 사람', 'select sum(g.pts)::bigint\n          from public.szf_siege_guest g', 'select g.pts::bigint\n          from public.szf_siege_guest g'],
    ['선포는 지난 주 3점', "if v_prev < 3 then raise exception 'szf:no_vote'", "if v_prev < 2 then raise exception 'szf:no_vote'"],
    ['선포는 비축선도 센다', "select coalesce(sum(x.pts), 0) + coalesce(sum(x.convoy), 0) into v_prev from public.szf_siege_me x where x.uid = me and x.week = wk - 1;\n    if v_prev < 3", "select coalesce(sum(x.pts), 0) into v_prev from public.szf_siege_me x where x.uid = me and x.week = wk - 1;\n    if v_prev < 3"],
    ['자동 목표는 시즌 첫 주에 주인을 안 본다', "o := case when public.szf_siege_is_reset(p_week) then null else nullif(p_owners[s - 1], '') end;", "o := nullif(p_owners[s - 1], '');"],
    ['도전자 동점은 덜 가진 쪽', 'p_held < p_c_held', 'p_held > p_c_held'],
    ['W 는 비축선도 센다', 'group by x.uid having sum(x.pts) + sum(x.convoy) >= 3) q;', 'group by x.uid having sum(x.pts) >= 3) q;'],
    ['W 는 3점 이상', 'group by x.uid having sum(x.pts) + sum(x.convoy) >= 3) q;', 'group by x.uid having sum(x.pts) + sum(x.convoy) >= 4) q;'],
    ['청소 점수 행 m-3', 'x.week < m - 3 limit 2000);', 'x.week < m - 2 limit 2000);'],
    ['청소 결과 m-12', 'delete from public.szf_siege_result where (week, sec) in (select x.week, x.sec from public.szf_siege_result x where x.week < m - 12', 'delete from public.szf_siege_result where (week, sec) in (select x.week, x.sec from public.szf_siege_result x where x.week < m - 11'],
    ['성채 몫 청소 60일', 'x.kday < public.szf_day() - 60', 'x.kday < public.szf_day() - 59'],
    ['판정 뒤 청소가 안 돈다', '                perform public.szf_siege_housekeep();\n            end if;', '            end if;'],
    ['수령 6점 이상', 'v_total >= 6 and v_core >= 3', 'v_total >= 5 and v_core >= 3'],
    ['수령 핵심 3점(2점으로)', 'v_total >= 6 and v_core >= 3', 'v_total >= 6 and v_core >= 2'],
    // 서로 다른 두 방에서 같은 두 사람이 동시에 짝이 되는 길(3차 V2-F2)과 청소 교착(V2-F1)·다시 올리기 교착(V1-N1)은 연결이 하나인 PGlite 로는 보이지 않는다 — siege-sql-pg.test.mjs (i)(j)(k) 가 변이까지 맡는다
    // 표 만들기 자물쇠가 잡혀 있을 때 낡은 표를 대신 읽는 길과 자물쇠 뒤 재확인은 연결이 하나인 PGlite 로는 갈라 볼 수 없다 — siege-sql-pg.test.mjs(진짜 Postgres)가 맡는다
  ];
  const how = [];
  for (const [name, from, to] of breaks) {
    assert.equal(SIEGE.split(from).length - 1, 1, `${name}: 바꿀 문자열이 정확히 한 번이어야 한다`);
    const db = await mkdb({ apply: false, ttl0: false });
    const e = await err(db.exec(SIEGE.replace(from, to)));
    if (e) {
      await db.exec('rollback');
      assert.match(e, /자가 시험 실패|violates check constraint/, name);
      assert.equal((await q(db, `select count(*)::int n from pg_class where relname = 'szf_siege_pts'`))[0].n, 0, name + ': 전부 취소');
      how.push('자가 시험 ' + name);
    } else {
      const bad = await snapChecks(db);                 // 올라갔다 = 자가 시험은 못 잡았다 → 동작 시험이 잡아야 한다
      assert.ok(bad.length > 0, name + ': 살아남았다');
      how.push('동작 시험 ' + name);
    }
    await db.close();
  }
  console.log('  변이 ' + how.length + '개 전부 거부: 자가 시험 ' + how.filter(h => h.startsWith('자가')).length + ' · 동작 시험 ' + how.filter(h => h.startsWith('동작')).length);
});

/* ---------- 선행 조건 문 ---------- */
test('빛길 SQL 없이 올리면 이름을 대며 멈춘다', async () => {
  const db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create schema auth; create table auth.users(id uuid primary key);
    create table public.profiles(id uuid primary key, nickname text);`);
  const e = await err(db.exec(SIEGE));
  assert.match(e || '', /2026-12-10-frontier-social/);
  await db.close();
});
