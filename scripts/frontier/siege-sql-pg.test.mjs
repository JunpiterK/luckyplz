/* 은하 개척 '성채전' 서버 SQL — 진짜 Postgres 동시성 시험.
   실행: node --test scripts/frontier/siege-sql-pg.test.mjs      (docker 와 postgres:16-alpine 이미지가 로컬에 있어야 한다 — 없으면 한 줄 남기고 건너뜀)
   PGlite 는 연결이 하나라 '동시에'를 못 만든다. 여기서는 컨테이너 하나(szf-pg-<무작위>)를 띄우고, 세션마다 `docker exec -i <이름> psql` 를
   자식 프로세스로 따로 띄워 진짜로 겹치게 한다. 겹침은 어드바이저리 잠금 '문'으로 만든다: 지휘 세션이 잠금을 쥐고, 일꾼들이 그 잠금 앞에
   다 줄 서면(pg_locks 의 대기 수로 확인) 한꺼번에 놓는다. 끼어드는 지연은 시험 DB 에서만 함수를 감싸 넣는다(운영 SQL 은 그대로).
   내가 만든 컨테이너 말고는 건드리지 않는다 — 끝에서 이름으로 정확히 한 번만 지운다. node 'pg' 모듈은 쓰지 않는다(의존성 추가 없음).
   환경: SZF_SIEGE_BEFORE_SQL=<1차 검토 때의 성채전 SQL> 을 주면 (h) 전·후 비교를 같이 잰다. */
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const IMAGE = 'postgres:16-alpine';

const probe = spawnSync('docker', ['image', 'inspect', IMAGE], { encoding: 'utf8', windowsHide: true });
if (probe.error || probe.status !== 0) { console.log('SKIP: docker 또는 이미지 ' + IMAGE + ' 이 로컬에 없다 — 진짜 Postgres 시험을 건너뛴다'); process.exit(0); }

const K = createRequire(import.meta.url)('./src/32-siege.js').K;
const BLOCS = K.BLOCS;
const rd = f => fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
const SOCIAL = rd(path.join(ROOT, 'supabase/migrations/2026-12-10-frontier-social.sql'));
const SIEGE = rd(path.join(ROOT, 'supabase/migrations/2026-12-11-frontier-siege.sql'));
const BEFORE = process.env.SZF_SIEGE_BEFORE_SQL ? rd(process.env.SZF_SIEGE_BEFORE_SQL) : null;

const NAME = 'szf-pg-' + crypto.randomBytes(5).toString('hex');
const PASSWORD = crypto.randomBytes(12).toString('hex');
let started = false;
function removeContainer() {
  if (!started || !NAME.startsWith('szf-pg-')) return;
  started = false;
  spawnSync('docker', ['rm', '-f', NAME], { windowsHide: true, stdio: 'ignore' });     // 내가 만든 이름 하나만
}
process.on('exit', removeContainer);
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) { try { process.on(sig, () => { removeContainer(); process.exit(130); }); } catch { /* 이 운영체제에 없는 신호 */ } }   // 어떤 끝남이든 내 이름의 컨테이너만 지운다(검토 3차 V2-F3)

/* ---------- 프로세스 · psql ---------- */
function run(args, { input, timeout = 120000 } = {}) {
  return new Promise(resolve => {
    const p = spawn('docker', args, { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '', err = ''; let to = setTimeout(() => { err += '\n[timeout]'; p.kill(); }, timeout);
    p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { err += d; });
    p.on('close', code => { clearTimeout(to); resolve({ code, out, err }); });
    p.on('error', e => { clearTimeout(to); resolve({ code: -1, out, err: String(e) }); });
    if (input != null) p.stdin.end(input); else p.stdin.end();
  });
}
function spawnPsql(db, { stop = false } = {}) {
  const p = spawn('docker', ['exec', '-i', NAME, 'psql', '-U', 'postgres', '-d', db, '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=' + (stop ? 1 : 0), '-v', 'VERBOSITY=terse', '-f', '-'],
    { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  let out = '', err = ''; const waiters = [];
  p.stdout.on('data', d => { out += d; for (const w of [...waiters]) if (out.includes(w.t)) { waiters.splice(waiters.indexOf(w), 1); w.r(); } });
  p.stderr.on('data', d => { err += d; });
  const done = new Promise(resolve => { p.on('close', code => resolve({ code, out, err })); p.on('error', e => resolve({ code: -1, out, err: String(e) })); });
  return {
    write: s => p.stdin.write(s), end: () => p.stdin.end(), done, kill: () => p.kill(),
    waitFor: (t, ms = 60000) => new Promise((res, rej) => {
      if (out.includes(t)) return res();
      const tm = setTimeout(() => rej(new Error('대기 시간 초과: ' + t + ' / ' + err.slice(0, 300))), ms); tm.unref();
      waiters.push({ t, r: () => { clearTimeout(tm); res(); } });
    }),
  };
}
const psql = async (db, sql, { stop = true } = {}) => {
  const r = await run(['exec', '-i', NAME, 'psql', '-U', 'postgres', '-d', db, '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=' + (stop ? 1 : 0), '-v', 'VERBOSITY=terse', '-f', '-'], { input: sql });
  return r;
};
const sh = async (db, sql) => {                       // 성공해야 하는 SQL — 출력(줄 배열)을 돌려준다
  const r = await psql(db, sql);
  assert.equal(r.code, 0, 'psql 실패 [' + db + ']: ' + r.err.slice(0, 600) + ' | ' + sql.slice(0, 200));
  return r.out.split('\n').map(s => s.trim()).filter(Boolean);
};
const js = async (db, sql) => JSON.parse((await sh(db, sql))[0]);
let seq = 0, dbn = 0;
async function newdb(tag) {
  const name = (tag + '_' + (++dbn)).toLowerCase().replace(/[^a-z0-9_]/g, '_');
  await sh('postgres', `create database "${name}"`);
  await sh(name, `
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''),
                      (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'))::uuid $$;
    grant usage on schema public to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant all on sequences to anon, authenticated;
    alter default privileges in schema public grant all on functions to anon, authenticated;
    create table public.profiles (
      id uuid primary key references auth.users(id) on delete cascade,
      nickname text not null, email text, avatar_url text, bio text,
      profile_complete boolean not null default false,
      created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
      role text not null default 'user', manual_status text default 'online', last_seen_at timestamptz, banned_at timestamptz);
    revoke all on table public.profiles from public, anon, authenticated;
    grant select (id, nickname, avatar_url, bio, profile_complete, created_at) on public.profiles to anon, authenticated;`);
  return name;
}
const SELFTEST = `\\echo ST\nselect coalesce(current_setting('szf.selftest', true), '') || '|' || coalesce(current_setting('szf.siege_selftest', true), '');\n`;
async function apply(db, sql) {                        // 한 파일 한 세션 — 자가 시험 결과 문자열을 돌려준다
  const r = await psql(db, sql + '\n' + SELFTEST);
  assert.equal(r.code, 0, 'SQL 올리기 실패 [' + db + ']: ' + r.err.slice(0, 800));
  const i = r.out.lastIndexOf('ST\n'); return r.out.slice(i + 3).trim();
}
async function setup(tag, siege = SIEGE, social = SOCIAL) { const db = await newdb(tag); await apply(db, social); await apply(db, siege); return db; }

/* ---------- 세계 ---------- */
const U = i => '00000000-0000-4000-8000-' + i.toString(16).padStart(12, '0');
const SQLU = x => `('00000000-0000-4000-8000-' || lpad(to_hex(${x}), 12, '0'))::uuid`;
const BARR = `(array[${BLOCS.map(b => `'${b}'`).join(',')}])`;
const ts = (w, d, h = 0, m = 0, s = 0) => new Date(((20458 + 7 * w + d) * 86400 + h * 3600 + m * 60 + s - 32400) * 1000).toISOString();
const kdayAt = (w, d) => 20458 + 7 * w + d;
const clockSql = iso => `update public.szf_clock set t = '${iso}', hk_rate = 0 where id = 1;`;
const usersSql = (from, to, { bloc = `${BARR}[1 + ((i - 1) % 4)]`, sec = `1 + (i % 8)`, age = 90 } = {}) => `
  insert into auth.users select ${SQLU('i')} from generate_series(${from}, ${to}) i;
  insert into public.profiles (id, nickname, profile_complete, created_at) select ${SQLU('i')}, 'Pg' || i, true, now() - interval '${age} days' from generate_series(${from}, ${to}) i;
  insert into public.szf_pilots (uid, bloc, sec) select ${SQLU('i')}, ${bloc}, ${sec} from generate_series(${from}, ${to}) i;`;
/* 월요일에 시즌을 열고 성채 주인을 놓고 토요일에 목표를 얼린 세계(주 w) */
const siegeWorldSql = w => `
  ${clockSql(ts(w, 0, 9))} select public.szf_siege_view();
  update public.szf_keep set owner = (${BARR})[sec - 1], since_week = ${w - 2};
  ${clockSql(ts(w, 5, 3))} select public.szf_siege_view();`;
const targetsOf = async (db, w) => { const o = {}; for (const l of await sh(db, `select bloc || '|' || sec from public.szf_siege_target where week = ${w}`)) { const [b, s] = l.split('|'); o[b] = +s; } return o; };

/* ---------- 겹치기: 라운드 문 ---------- */
const capture = (tag, expr) => [
  '\\unset r', `select extract(epoch from clock_timestamp())::text as t0 \\gset`, `select (${expr})::text as r \\gset`,
  '\\set e :ERROR', '\\set m :LAST_ERROR_MESSAGE', `select extract(epoch from clock_timestamp())::text as t1 \\gset`,
  `\\echo R|${tag}|:e|:m|:t0|:t1|:r`].join('\n') + '\n';
const asUser = (uid, role = 'authenticated') => `select set_config('request.jwt.claim.sub', '${uid || ''}', false) as _s \\gset\nset role ${role};\n`;
const call = (tag, uid, role, expr) => asUser(uid, role) + capture(tag, expr) + 'reset role;\n';
function parseR(out) {
  const res = [];
  for (const line of out.split('\n')) {
    if (!line.startsWith('R|')) continue;
    const [, tag, e, m, t0, t1, ...rest] = line.split('|'); const r = rest.join('|').trim();
    let val = null; if (r && r !== ':r') { try { val = JSON.parse(r); } catch { val = r; } }
    res.push({ tag, err: e === 'true' ? (m || 'error') : null, t0: +t0, t1: +t1, r: val });
  }
  return res;
}
/* n 개 세션이 R 번의 라운드를 같이 시작한다 — script(k, i) = 세션 k 의 라운드 i 문. 돌려주는 것: 세션별 결과 배열 + 겹침 증거 */
async function rounds(db, { n, rounds: R, script, preamble = () => '' }) {
  const cls = 7000 + (++seq);
  const ctl = spawnPsql(db, { stop: true });
  ctl.write(`do $$ begin for i in 0..${R - 1} loop perform pg_advisory_lock(${cls}, i); end loop; end $$;\n\\echo HELD\n`);
  await ctl.waitFor('HELD');
  const ws = [];
  for (let k = 0; k < n; k++) {
    const w = spawnPsql(db); let s = preamble(k);
    for (let i = 0; i < R; i++) s += `reset role;\nselect pg_advisory_lock_shared(${cls}, ${i});\nselect pg_advisory_unlock_shared(${cls}, ${i});\n` + script(k, i);
    w.write(s); w.end(); ws.push(w);
  }
  ctl.write(`do $$ declare i int; c int; t0 timestamptz := clock_timestamp(); begin
      for i in 0..${R - 1} loop
        loop
          select count(*) into c from pg_locks l where l.locktype = 'advisory' and l.classid = ${cls}::oid and l.objid = i::oid and not l.granted;
          exit when c >= ${n};
          if clock_timestamp() - t0 > interval '100 seconds' then raise exception 'barrier timeout (% / ${n})', c; end if;
          perform pg_sleep(0.002);
        end loop;
        perform pg_advisory_unlock(${cls}, i);
      end loop; end $$;\n\\echo RELEASED\n\\q\n`);
  const outs = await Promise.all(ws.map(w => w.done)); const cr = await ctl.done;
  assert.equal(cr.code, 0, '지휘 세션 실패: ' + cr.err.slice(0, 400));
  for (const o of outs) assert.ok(o.code === 0 && !/FATAL|deadlock|40P01/.test(o.err), '일꾼 실패: ' + o.err.slice(0, 400));
  return outs.map(o => parseR(o.out));
}
const depth = (list) => { const ev = list.flatMap(x => [[x.t0, 1], [x.t1, -1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]); let d = 0, m = 0; for (const [, s] of ev) { d += s; m = Math.max(m, d); } return m; };   // 같은 순간 실행 중이던 호출의 최대 수
const overlaps = (list) => list.length > 1 && Math.max(...list.map(x => x.t0)) < Math.min(...list.map(x => x.t1));

/* ---------- 시험 DB 안의 끼어들기(지연) — 시험에서만 함수를 감싼다 ---------- */
const DELAYS = `
  alter function public.szf_banned_of(uuid[]) rename to szf_banned_of_orig;
  create function public.szf_banned_of(p_uids uuid[]) returns uuid[] language plpgsql volatile security definer set search_path = public, pg_temp as $$
  begin perform pg_sleep(coalesce(nullif(current_setting('szt.delay_banned', true), ''), '0')::numeric); return public.szf_banned_of_orig(p_uids); end $$;
  alter function public.szf_siege_lockkey() rename to szf_siege_lockkey_orig;
  create function public.szf_siege_lockkey() returns bigint language plpgsql volatile set search_path = public, pg_temp as $$
  begin perform pg_sleep(coalesce(nullif(current_setting('szt.delay_lockkey', true), ''), '0')::numeric); return public.szf_siege_lockkey_orig(); end $$;
  alter function public.szf_siege_snap_lockkey() rename to szf_siege_snap_lockkey_orig;
  create function public.szf_siege_snap_lockkey() returns bigint language plpgsql volatile set search_path = public, pg_temp as $$
  begin perform pg_sleep(coalesce(nullif(current_setting('szt.delay_snaplock', true), ''), '0')::numeric); return public.szf_siege_snap_lockkey_orig(); end $$;
  create schema if not exists szt;
  create function szt.slow_trg() returns trigger language plpgsql as $$
  begin perform pg_sleep(coalesce(nullif(current_setting('szt.delay_' || tg_argv[0], true), ''), '0')::numeric); return new; end $$;
  create trigger szt_slow_live before update on public.szf_siege_live for each row execute function szt.slow_trg('live');
  create trigger szt_slow_guest before update on public.szf_siege_guest for each row execute function szt.slow_trg('guest');`;

let C;                                                 // 시험 사이에 공유하는 것(역할 만들기 끝)
before(async () => {
  started = true;                                         // docker run 이 돌아오기 전에 죽어도 이름으로 지울 수 있게 먼저 표시한다(없는 이름을 지우는 것은 무해)
  const r = await run(['run', '-d', '--rm', '--name', NAME, '-e', 'POSTGRES_PASSWORD=' + PASSWORD, '--tmpfs', '/var/lib/postgresql/data', '-p', '127.0.0.1::5432', IMAGE,
    '-c', 'fsync=off', '-c', 'synchronous_commit=off', '-c', 'full_page_writes=off', '-c', 'max_connections=300']);
  assert.equal(r.code, 0, '컨테이너를 못 띄웠다: ' + r.err.slice(0, 400));
  let ready = false;
  for (let i = 0; i < 80 && !ready; i++) { ready = (await run(['exec', NAME, 'pg_isready', '-U', 'postgres', '-h', '127.0.0.1'])).code === 0; if (!ready) await new Promise(r2 => setTimeout(r2, 500)); }
  assert.ok(ready, 'Postgres 가 안 올라왔다');
  await sh('postgres', `do $$ begin
      if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
      if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if; end $$;`);
  C = { version: (await sh('postgres', 'show server_version'))[0] };
  console.log('  Postgres ' + C.version + ' · 컨테이너 ' + NAME);
});
after(removeContainer);

/* ===================================================================== (a) 올리기 · 올리는 순서 ===================================================================== */
const privJson = `select jsonb_build_object(
  'anon', (select coalesce(jsonb_agg(p.proname order by p.proname), '[]'::jsonb) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'szf\\_%' and has_function_privilege('anon', p.oid, 'execute')),
  'auth', (select coalesce(jsonb_agg(p.proname order by p.proname), '[]'::jsonb) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'szf\\_%' and has_function_privilege('authenticated', p.oid, 'execute')),
  'tabs', (select count(*) from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname like 'szf\\_%' and c.relrowsecurity
            and not has_table_privilege('anon', c.oid, 'select,insert,update,delete') and not has_table_privilege('authenticated', c.oid, 'select,insert,update,delete')));`;
const SOCIAL_ANON = ['szf_dest_view', 'szf_lag_seconds', 'szf_ping', 'szf_world'];
const SOCIAL_AUTH = 'szf_beacon_ack,szf_beacon_put,szf_clear,szf_dest_view,szf_hs_accept,szf_hs_offer,szf_hs_peek,szf_key_set,szf_lag_seconds,szf_light,szf_links,szf_mail_box,szf_mail_open,szf_mail_send,szf_me_sync,szf_names,szf_ping,szf_pledge,szf_season_claim,szf_thanks_claim,szf_unlink,szf_world'.split(',');
const SIEGE_ANON = ['szf_siege_guest', 'szf_siege_view'];
const SIEGE_AUTH = ['szf_keep_share', 'szf_siege_add', 'szf_siege_claim', 'szf_siege_fort', 'szf_siege_preset', 'szf_siege_view', 'szf_siege_vote'];

test('(a) 진짜 Postgres 에서 두 파일이 올라가고 자가 시험이 통과한다 — 두 번씩, 어떤 순서로 다시 올려도 권한 집합이 같다', { timeout: 280000 }, async () => {
  const orders = [['S', 'G'], ['G', 'S'], ['G', 'G'], ['G', 'S', 'G', 'S'], ['S', 'G', 'S', 'S', 'G', 'G', 'S']];   // 'S' = 빛길 다시 올림, 'G' = 성채전 (다시) 올림. 시작 = 빛길 한 번
  const t0 = Date.now();
  const lanes = orders.map(async order => {
    const db = await newdb('a_' + order.join('').toLowerCase()); let sieged = false; const log = [];
    await apply(db, SOCIAL);
    for (const [i, step] of order.entries()) {
      const tag = order.join('') + ' #' + (i + 1) + step;
      const st = await apply(db, step === 'S' ? SOCIAL : SIEGE);
      if (step === 'G') sieged = true;
      const p = await js(db, privJson);
      assert.deepEqual(p.anon, [...SOCIAL_ANON, ...(sieged ? SIEGE_ANON : [])].sort(), tag + ' anon');
      assert.deepEqual(p.auth, [...new Set([...SOCIAL_AUTH, ...(sieged ? SIEGE_AUTH : [])])].sort(), tag + ' authenticated');
      assert.equal(p.tabs, sieged ? 33 : 20, tag + ' 표(20 + 13)는 전부 RLS · 직접 권한 없음');
      assert.match(st, step === 'S' ? /^ok \d+ checks \(full\)\|/ : /\|ok \d+ checks \(full\)$/, tag + ' 자가 시험: ' + st);
      log.push(step + ':' + st.replace(/\s*\(full\)/g, ''));
    }
    return order.join('') + ' → ' + log.join(' / ');
  });
  const logs = await Promise.all(lanes);
  // 본 시험 DB(두 파일 모두 두 번)
  const db = await newdb('a_main');
  const a1 = await apply(db, SOCIAL), a2 = await apply(db, SOCIAL), b1 = await apply(db, SIEGE), b2 = await apply(db, SIEGE);
  for (const l of logs) console.log('  ' + l);
  console.log('  본 DB: 빛길 ' + a1.split('|')[0] + ' → ' + a2.split('|')[0] + ' · 성채전 ' + b1.split('|')[1] + ' → ' + b2.split('|')[1] + ' · ' + ((Date.now() - t0) / 1000).toFixed(0) + ' s');
  // 손님은 전황과 손님 몫만 부른다: 진짜 역할로 확인
  const r = await sh(db, `set role anon; select (public.szf_siege_view() ->> 'v'); select count(*) from pg_class where relname = 'szf_siege_snap'; reset role;`);
  assert.equal(r[0], '1');
  const e = await psql(db, `set role anon; select * from public.szf_siege_snap;`, { stop: false });
  assert.match(e.err, /permission denied/, '손님은 어깨너머 표를 직접 못 읽는다');
  const e2 = await psql(db, `set role authenticated; select public.szf_siege_snap_get(1, 1, 'peace', '{}'::jsonb, '{}'::text[]);`, { stop: false });
  assert.match(e2.err, /permission denied/);
});

/* ===================================================================== (b) 동시 첫 호출 ===================================================================== */
const cmpSql = (w0) => `select jsonb_build_object(
  'res', (select coalesce(jsonb_agg(r order by week, sec), '[]'::jsonb) from (select week, sec, old_owner, new_owner, flipped, atk_bloc, atk_milli, def_milli, garrison_milli, g from public.szf_siege_result where week between ${w0} and ${w0 + 2}) r),
  'keep', (select jsonb_agg(k order by sec) from (select sec, owner, since_week, preset from public.szf_keep) k),
  'state', (select jsonb_agg(s order by week) from (select week, count(*) over (partition by week) n from public.szf_siege_state where week between ${w0} and ${w0 + 2}) s));`;
test('(b) 판정 시각 뒤 첫 호출이 8 세션에서 한꺼번에 와도 각 주는 한 번만 판정되고 결과는 한 세션이 부른 것과 같다', { timeout: 200000 }, async () => {
  const w0 = 4000;
  const seed = [1, 2, 3].map(k => w0 + k - 1).map(wk => {
    const v = []; BLOCS.forEach((b, i) => { for (const s of [2, 3, 4, 5]) v.push(`(${wk}, ${s}, '${b}', 'a', '${U(i + 1)}', ${kdayAt(wk, 5)}, ${3 + ((i * 7 + s + wk) % 20)})`); });
    return `insert into public.szf_siege_pts (week, sec, bloc, side, uid, kday, pts) values ${v.join(',')};
            insert into public.szf_siege_target (week, bloc, sec) select ${wk}, b, ((${wk} + i) % 4) + 2 from unnest(${BARR}) with ordinality as t(b, i);`;
  }).join('\n');
  const mk = async tag => { const db = await setup(tag); await sh(db, usersSql(1, 4, { bloc: `${BARR}[i]` }) + seed + clockSql(ts(w0, 0, 1)) + 'select public.szf_siege_view();' + clockSql(ts(w0 + 3, 2, 3))); return db; };
  const [multi, single] = await Promise.all([mk('b_multi'), mk('b_single')]);
  const res = await rounds(multi, { n: 8, rounds: 1, script: k => call('v' + k, null, 'anon', 'public.szf_siege_view()') });
  const all = res.flat();
  assert.equal(all.length, 8); assert.deepEqual(all.filter(x => x.err), [], '8 세션 모두 오류 없이 끝났다');
  assert.ok(overlaps(all), '8 호출의 실행 구간이 서로 겹쳤다(같은 순간 시작)');
  await sh(single, 'set role anon; select public.szf_siege_view();');
  const a = await js(multi, cmpSql(w0)), b = await js(single, cmpSql(w0));
  assert.equal(a.res.length, 12); assert.deepEqual(a.res, b.res); assert.deepEqual(a.keep, b.keep);
  assert.deepEqual(a.state.map(s => s.n), [1, 1, 1], '각 주 표지는 한 줄');
  assert.equal((await sh(multi, `select count(*) from public.szf_siege_result where week between ${w0} and ${w0 + 2}`))[0], '12');
});

/* ===================================================================== (c) 늦은 쓰기 문 ===================================================================== */
/* 한 번 돌려 위반 목록을 돌려준다(변이 시험도 같은 함수를 쓴다). 시계: 일요일 21:59:59 → 0.25 초 뒤 22:00:00. 일꾼은 락 키를 부르는 곳에서 지연 → 단계 검사는 통과하고 락에서 만난다. */
async function lateWrites(tag, siege) {
  const w = 4001, N = 16;
  const mk = async t => {
    const db = await setup(t, siege);
    await sh(db, usersSql(1, N) + siegeWorldSql(w)); return db;
  };
  const [race, ref] = await Promise.all([mk(tag + '_race'), mk(tag + '_ref')]);
  await sh(race, DELAYS + clockSql(ts(w, 6, 21, 59, 59)));
  const T = await targetsOf(race, w), T2 = await targetsOf(ref, w);
  assert.deepEqual(T, T2, '두 DB 의 얼린 목표가 같다');
  const delays = Array.from({ length: N }, (_, i) => (i < 4 ? 0 : i < 6 ? 0.15 : 0.9));
  const res = await rounds(race, {
    n: N + 2, rounds: 1,
    script: k => {
      if (k < N) return `set szt.delay_lockkey = '${delays[k]}';\n` + call('W' + k, U(k + 1), 'authenticated', `public.szf_siege_add('a', ${T[BLOCS[k % 4]]}, 'flight', true, 3)`);
      if (k === N) return `select pg_sleep(0.4);\nset szt.delay_banned = '1.5';\n` + call('J', null, 'anon', 'public.szf_siege_view()');
      return `select pg_sleep(0.25);\n${clockSql(ts(w, 6, 22, 0, 0))}\n`;
    },
  });
  const all = res.flat(); const W = all.filter(x => x.tag.startsWith('W')), J = all.find(x => x.tag === 'J');
  const ok = W.filter(x => !x.err), closed = W.filter(x => x.err === 'szf:closed'), other = W.filter(x => x.err && x.err !== 'szf:closed');
  const v = [];
  if (other.length) v.push('예상 밖 오류: ' + other.map(x => x.err).join(','));
  if (!ok.length) v.push('성공한 쓰기가 없다 — 시험이 의미가 없다');
  if (!closed.length) v.push('닫힌 늦은 쓰기가 없다');
  if (J.err) v.push('판정 호출 오류 ' + J.err);
  // 쓰기와 판정이 진짜 겹쳤다: 늦은 쓰기는 판정이 시작된 뒤에 끝났다
  if (!closed.some(x => x.t0 < J.t1 && x.t1 > J.t0)) v.push('닫힌 쓰기가 판정과 겹치지 않았다');
  // 최종 표에서 판정 결과를 다시 계산한다: 커밋된 점수 행만 가진 두 번째 DB 에서 같은 시각에 판정한 결과와 견준다
  const rows = await sh(race, `select format('(%s,%s,%L,%L,%L,%s,%s)', week, sec, bloc, side, uid, kday, pts) from public.szf_siege_pts where week = ${w}`);
  const ptsSum = (await sh(race, `select coalesce(sum(pts), 0) from public.szf_siege_pts where week = ${w}`))[0];
  if (+ptsSum !== ok.reduce((s, x) => s + (x.r?.pts_added || 0), 0)) v.push('성공 응답의 점수 합 ' + ok.reduce((s, x) => s + (x.r?.pts_added || 0), 0) + ' ≠ 표의 점수 합 ' + ptsSum);
  if (rows.length) await sh(ref, `insert into public.szf_siege_pts (week, sec, bloc, side, uid, kday, pts) values ${rows.join(',')};`);
  await sh(ref, clockSql(ts(w, 6, 22, 0, 1)) + 'select public.szf_siege_view();');
  const q = `select jsonb_build_object('res', (select coalesce(jsonb_agg(r order by sec), '[]'::jsonb) from (select week, sec, old_owner, new_owner, flipped, atk_bloc, atk_milli, def_milli, garrison_milli, g from public.szf_siege_result where week = ${w}) r),
              'keep', (select jsonb_agg(k order by sec) from (select sec, owner, since_week, preset from public.szf_keep) k), 'n', (select count(*) from public.szf_siege_state where week = ${w}));`;
  const a = await js(race, q), b = await js(ref, q);
  if (a.n !== 1) v.push('판정 표지가 ' + a.n + ' 줄');
  if (JSON.stringify(a.res) !== JSON.stringify(b.res)) v.push('판정 결과가 커밋된 점수 행에서 다시 계산한 것과 다르다 — 판정에서 빠진 점수 행이 있다');
  if (JSON.stringify(a.keep) !== JSON.stringify(b.keep)) v.push('성채 주인이 다시 계산한 것과 다르다');
  return { v, ok: ok.length, closed: closed.length, ptsSum };
}
test('(c) 늦은 쓰기 문: 판정이 도는 동안 쓰기가 몰려도 커밋된 점수는 빠짐없이 판정에 들어가고 늦은 호출은 szf:closed', { timeout: 200000 }, async () => {
  const r = await lateWrites('c', SIEGE);
  console.log(`  늦은 쓰기: 성공 ${r.ok} · 닫힘 ${r.closed} · 점수 합 ${r.ptsSum}`);
  assert.deepEqual(r.v, []);
});

/* ===================================================================== (d) 실시간 짝 경쟁 ===================================================================== */
async function pairRace(tag, siege, nRounds) {
  const w = 4001, db = await setup(tag, siege);
  await sh(db, usersSql(1, 3 * nRounds, { bloc: `'commons'`, sec: '3' }) + siegeWorldSql(w) + DELAYS);
  const T = (await targetsOf(db, w)).commons;
  const roomOf = i => 'rm-' + i + '-' + 'abcdef';
  const A = i => U(3 * i + 1), B = i => U(3 * i + 2), Cc = i => U(3 * i + 3);
  // 먼저 승자 A 가 50 방에 보고(짝 없음)
  let s = ''; for (let i = 0; i < nRounds; i++) s += call('A' + i, A(i), 'authenticated', `public.szf_siege_add('a', ${T}, 'fleet_live', true, 0, '${roomOf(i)}')`);
  const ra = parseR((await psql(db, s, { stop: false })).out); assert.equal(ra.filter(x => x.err).length, 0);
  // 패자 B · C 가 같은 순간에
  const res = await rounds(db, { n: 2, rounds: nRounds, preamble: () => `set szt.delay_live = '0.05';\n`, script: (k, i) => call('L' + k + '_' + i, k ? Cc(i) : B(i), 'authenticated', `public.szf_siege_add('a', ${T}, 'fleet_live', false, 0, '${roomOf(i)}')`) });
  const v = []; let ov = 0;
  const rowsAll = await sh(db, `select room_hash || '|' || uid || '|' || coalesce(paired_with::text, '-') from public.szf_siege_live where week = ${w}`);
  const live = {}; for (const l of rowsAll) { const [rm, u, p] = l.split('|'); (live[rm] ??= {})[u] = p; }
  for (let i = 0; i < nRounds; i++) {
    const rb = res[0].find(x => x.tag === 'L0_' + i), rc = res[1].find(x => x.tag === 'L1_' + i);
    if (rb.err || rc.err) { v.push(`라운드 ${i}: 오류 ${rb.err || rc.err}`); continue; }
    if (overlaps([rb, rc])) ov++;
    const L = live[roomOf(i)] || {}; const pa = L[A(i)], pb = L[B(i)], pc = L[Cc(i)];
    if (Object.keys(L).length !== 3) v.push(`라운드 ${i}: 방 줄 수 ${Object.keys(L).length}`);
    if (![B(i), Cc(i)].includes(pa)) v.push(`라운드 ${i}: A 의 짝이 없다(${pa})`);
    const pairedB = pb === A(i), pairedC = pc === A(i);
    if (pairedB === pairedC) v.push(`라운드 ${i}: B·C 중 정확히 하나만 A 와 짝이어야 한다(B ${pb} · C ${pc})`);
    if ((rb.r?.live === true) + (rc.r?.live === true) !== 1) v.push(`라운드 ${i}: live 응답 ${rb.r?.live}/${rc.r?.live}`);
    if ((pairedB && pa !== B(i)) || (pairedC && pa !== Cc(i))) v.push(`라운드 ${i}: A 의 짝 지목이 어긋남`);
    if ((pairedB ? pc : pb) !== '-') v.push(`라운드 ${i}: 짝 못 잡은 쪽에 paired_with 가 있다`);
  }
  return { v, overlap: ov };
}
test('(d) 실시간 짝 경쟁: 패자 B·C 가 같은 승자 A 에게 동시에 보고해도 A 는 라운드마다 정확히 한 번 짝이 된다 (50 라운드)', { timeout: 200000 }, async () => {
  const r = await pairRace('d', SIEGE, 50);
  console.log(`  50 라운드 중 두 호출 구간이 겹친 라운드 ${r.overlap}`);
  assert.deepEqual(r.v, []);
  assert.ok(r.overlap >= 5, '겹친 라운드가 너무 적다: ' + r.overlap);
});
test('(d) 방 잠금 문: 두 패자가 잠금 앞에서 둘 다 줄 선 것을 확인한 뒤 풀어도 짝은 한 번', { timeout: 100000 }, async () => {
  const w = 4001, db = await setup('d2'); await sh(db, usersSql(1, 3, { bloc: `'commons'`, sec: '3' }) + siegeWorldSql(w));
  const T = (await targetsOf(db, w)).commons, room = 'rm-door-xyz';
  const ra = parseR((await psql(db, call('A', U(1), 'authenticated', `public.szf_siege_add('a', ${T}, 'fleet_live', true, 0, '${room}')`), { stop: false })).out); assert.equal(ra[0].err, null);
  const ctl = spawnPsql(db, { stop: true });
  ctl.write(`select pg_advisory_lock(hashtextextended('siege-room|' || public.szf_week() || '|' || public.szf_day() || '|${room}', 9));\n\\echo HELD\n`); await ctl.waitFor('HELD');
  const ws = [2, 3].map(i => { const w2 = spawnPsql(db); w2.write(call('L' + i, U(i), 'authenticated', `public.szf_siege_add('a', ${T}, 'fleet_live', false, 0, '${room}')`)); w2.end(); return w2; });
  let waiting = 0; for (let i = 0; i < 100 && waiting < 2; i++) { waiting = +(await sh(db, `select count(*) from pg_locks where locktype = 'advisory' and not granted`))[0]; if (waiting < 2) await new Promise(r => setTimeout(r, 100)); }
  assert.equal(waiting, 2, '두 호출이 방 잠금 앞에서 둘 다 기다린다');
  ctl.write(`select pg_advisory_unlock_all();\n\\q\n`); await ctl.done;
  const out = (await Promise.all(ws.map(x => x.done))).flatMap(o => parseR(o.out));
  assert.equal(out.length, 2); assert.deepEqual(out.filter(x => x.err), []);
  assert.equal(out.filter(x => x.r.live === true).length, 1, '짝이 된 호출은 정확히 하나');
  const p = await sh(db, `select count(*) from public.szf_siege_live where week = ${w} and paired_with = '${U(1)}'`); assert.equal(p[0], '1');
});

/* ===================================================================== (e) 같은 계정 동시 호출 ===================================================================== */
test('(e) 같은 계정이 종류를 섞어 10 개를 동시에 불러도 하루·주말 한도·함대 칸·비축·수송대는 안 넘는다', { timeout: 200000 }, async () => {
  const w = 4001, db = await setup('e');
  // 1~6: 새 계정(가입 3일 — 하루 12 · 주 24) / 7~12: 오래된 계정 + 앞선 날 40점(주 한도 48 에 걸림) / 13~18: 새 계정 + 앞선 날 20점(주 24 에 걸림)
  await sh(db, usersSql(1, 6, { bloc: `'commons'`, age: 3 }) + usersSql(7, 12, { bloc: `'commons'` }) + usersSql(13, 18, { bloc: `'commons'`, age: 3 }) + siegeWorldSql(w)
    + `update public.profiles set created_at = '${ts(w, 5, 3)}'::timestamptz - interval '3 days' where id in (select ${SQLU('i')} from generate_series(1, 18) i where i <= 6 or i >= 13);   -- 시계가 가짜라 '가입 7일 안'도 가짜 시계 기준
       insert into public.szf_siege_me (uid, week, kday, bloc, pts) select ${SQLU('i')}, ${w}, ${kdayAt(w, 4)}, 'commons', 40 from generate_series(7, 12) i;
       insert into public.szf_siege_me (uid, week, kday, bloc, pts) select ${SQLU('i')}, ${w}, ${kdayAt(w, 4)}, 'commons', 20 from generate_series(13, 18) i;`);
  const T = (await targetsOf(db, w)).commons;
  const kinds = [['fleet', true, 0], ['fleet', true, 0], ['fleet', false, 0], ['flight', true, 3], ['flight', true, 3], ['flight', true, 1], ['flight', true, 2], ['stock', null, 6], ['stock', null, 6], ['convoy', null, 5]];
  const expr = (k, i) => { const [kind, won, st] = kinds[k]; return `public.szf_siege_add('a', ${T}, '${kind}', ${won === null ? 'null' : won}, ${st}${kind === 'fleet_live' ? ", 'x'" : ''})`; };
  const res = await rounds(db, { n: 10, rounds: 18, script: (k, i) => call('E' + k + '_' + i, U(i + 1), 'authenticated', expr(k, i)) });
  const v = []; let capped = 0, ovl = 0;
  for (let i = 0; i < 18; i++) {
    const list = res.map(r => r.find(x => x.tag.endsWith('_' + i))); if (overlaps(list)) ovl++;
    const bad = list.filter(x => x.err && x.err !== 'szf:cap'); if (bad.length) v.push(`계정 ${i + 1}: 예상 밖 오류 ${bad.map(x => x.err)}`);
    capped += list.filter(x => x.err === 'szf:cap').length;
    const me = await sh(db, `select pts || '|' || fleet_n || '|' || flight_n || '|' || stock_pts || '|' || convoy from public.szf_siege_me where uid = '${U(i + 1)}' and week = ${w} and kday = ${kdayAt(w, 5)}`);
    const [pts, fl, fg, st, cv] = (me[0] || '0|0|0|0|0').split('|').map(Number);
    const weekPts = +(await sh(db, `select coalesce(sum(pts), 0) from public.szf_siege_me where uid = '${U(i + 1)}' and week = ${w}`))[0];
    const stockWeek = +(await sh(db, `select coalesce(sum(stock_pts), 0) from public.szf_siege_me where uid = '${U(i + 1)}' and week = ${w}`))[0];
    const convN = +(await sh(db, `select count(*) from public.szf_siege_me where uid = '${U(i + 1)}' and week = ${w} and convoy > 0`))[0];
    const rowsSum = +(await sh(db, `select coalesce(sum(pts), 0) from public.szf_siege_pts where uid = '${U(i + 1)}' and week = ${w}`))[0];
    const added = list.filter(x => !x.err).reduce((s, x) => s + x.r.pts_added, 0);
    const newAcct = i < 6 || i >= 12, dayCap = newAcct ? 12 : 24, wkCap = newAcct ? 24 : 48;
    if (pts > dayCap) v.push(`계정 ${i + 1}: 하루 ${pts} > ${dayCap}`);
    if (weekPts > wkCap) v.push(`계정 ${i + 1}: 주 ${weekPts} > ${wkCap}`);
    if (fl > 2 || fg > 4 || st > 4 || stockWeek > 6) v.push(`계정 ${i + 1}: 칸 ${fl}/${fg}/${st}/${stockWeek}`);
    if (convN > 1 || cv > 5) v.push(`계정 ${i + 1}: 수송대 ${convN}회 ${cv}`);
    if (rowsSum !== added) v.push(`계정 ${i + 1}: 응답 점수 합 ${added} ≠ 점수 행 합 ${rowsSum}`);
    if (i < 6 && pts < 12) v.push(`계정 ${i + 1}: 한도가 안 찼다 ${pts}`);               // 새 계정은 최대 12 까지 찬다(10 개로 충분히 넘친다)
    if (i >= 6 && i < 12 && weekPts !== 48) v.push(`계정 ${i + 1}: 주 한도에 못 닿았다 ${weekPts}`);
    if (i >= 12 && weekPts !== 24) v.push(`계정 ${i + 1}: 주 한도 24 에 못 닿았다 ${weekPts}`);
  }
  console.log(`  18 계정 × 10 동시 호출 — szf:cap ${capped} · 겹친 라운드 ${ovl}`);
  assert.deepEqual(v, []); assert.ok(capped > 20 && ovl >= 9);
});

/* ===================================================================== (f) 손님 몫 ===================================================================== */
/* 한 번에 20 세션이 네 칸(연합별 목표)에 적는다 — 손님 몫 갱신을 늦춰(szt.delay_guest) 행 잠금이 없으면 겹침이 드러나게 한다 */
async function guestBatch(db, T, label, cells = 4) {
  const v = [];
  const res = await rounds(db, { n: 20, rounds: cells, preamble: () => `set szt.delay_guest = '0.02';\n`, script: (k, i) => call('G' + k + '_' + i, null, 'anon', `public.szf_siege_guest('a', ${T[BLOCS[i]]}, 'fleet', true, 0, '${BLOCS[i]}')`) });
  for (let i = 0; i < cells; i++) {
    const list = res.map(r => r.find(x => x.tag.endsWith('_' + i))); const sum = list.filter(x => !x.err).reduce((s, x) => s + x.r.pts_added, 0);
    if (list.some(x => x.err)) v.push(label + ' 칸 ' + i + ': 오류 ' + list.find(x => x.err).err);
    if (sum !== 6) v.push(`${label} 칸 ${i}: 하루 합 ${sum} ≠ 6`);
    if (depth(list) < 3) v.push(`${label} 칸 ${i}: 겹침이 얕다(동시 ${depth(list)})`);
  }
  return v;
}
test('(f) 손님 20 명이 같은 칸에 동시에 적어도 하루 6점·주말 12점을 안 넘는다', { timeout: 200000 }, async () => {
  const w = 4001, db = await setup('f'); await sh(db, usersSql(1, 4, { bloc: `${BARR}[i]` }) + siegeWorldSql(w) + DELAYS);
  const T = await targetsOf(db, w); const v = [];
  v.push(...await guestBatch(db, T, '토요일'));
  await sh(db, clockSql(ts(w, 6, 5)) + 'select public.szf_siege_view();'); v.push(...await guestBatch(db, T, '일요일'));
  const tot = await sh(db, `select bloc || '|' || sum(pts) || '|' || count(*) from public.szf_siege_guest where week = ${w} group by bloc order by bloc`);
  for (const l of tot) { const [, sum, n] = l.split('|'); if (+sum > 12 || +n > 2) v.push('주말 합 ' + l); }
  assert.deepEqual(v, []);
  // 로그인한 사람은 못 부른다
  const e = await psql(db, call('X', U(1), 'authenticated', `public.szf_siege_guest('a', ${T.commons}, 'fleet', true, 0, 'commons')`), { stop: false });
  assert.equal(parseR(e.out)[0].err, 'permission denied for function szf_siege_guest');   // 로그인한 사람은 함수를 부를 권한부터 없다(함수 안 szf:forbidden 은 이중 방어)
});

/* ===================================================================== 어깨너머 표: 진짜 겹침 ===================================================================== */
/* 세 장면을 한 DB 에서: ① 만드는 호출이 느려도 다른 호출은 안 기다린다 ② 무효화가 만드는 도중 오면 그 표를 못 덮어쓴다 ③ 잠금을 기다리다 얻은 호출은 표를 다시 읽는다. 위반 목록을 돌려준다. */
async function snapRaces(tag, siege) {
  const w = 4001, db = await setup(tag, siege); const v = [];
  await sh(db, usersSql(1, 8) + siegeWorldSql(w) + DELAYS + `update public.szf_siege_snap set ttl_ms = 60000;`);
  const gen = async () => (await sh(db, 'select gen || \'|\' || valid || \'|\' || inv from public.szf_siege_snap'))[0].split('|');
  const stale = `update public.szf_siege_snap set valid = false;`;
  // ① X 는 표를 만들며 2 초 쉰다. Y 는 0.4 초 뒤에 부른다 — 기다리지 않고(잠금 바쁨) 바로 끝나야 한다.
  await sh(db, stale); const [g0] = await gen();
  let res = await rounds(db, { n: 2, rounds: 1, script: k => k === 0 ? `set szt.delay_banned = '2';\n` + call('X', null, 'anon', 'public.szf_siege_view()') : `select pg_sleep(0.4);\n` + call('Y', null, 'anon', 'public.szf_siege_view()') });
  let X = res.flat().find(x => x.tag === 'X'), Y = res.flat().find(x => x.tag === 'Y');
  if (Y.err || X.err) v.push('① 오류 ' + (Y.err || X.err));
  if (Y.t1 - Y.t0 > 1.0) v.push(`① 다른 호출이 만드는 호출을 기다렸다: ${(Y.t1 - Y.t0).toFixed(2)} s`);
  if (X.t1 - X.t0 < 1.8) v.push('① 느린 호출이 안 느렸다 — 시험이 의미가 없다');
  let [g1, valid1] = await gen(); if (+g1 !== +g0 + 1 || valid1 !== 'true') v.push(`① 표가 정확히 한 번 새로 만들어져야 한다: ${g0} → ${g1} ${valid1}`);
  // ② X 가 만드는 도중(0.5 초)에 무효화가 커밋된다 — X 가 끝나도 표는 무효인 채여야 한다
  await sh(db, stale); const [g2] = await gen();
  res = await rounds(db, { n: 2, rounds: 1, script: k => k === 0 ? `set szt.delay_banned = '2';\n` + call('X', null, 'anon', 'public.szf_siege_view()') : `select pg_sleep(0.5);\nselect public.szf_siege_snap_inval();\n` });
  X = res.flat().find(x => x.tag === 'X'); if (X.err) v.push('② 오류 ' + X.err);
  const [g3, valid3] = await gen(); if (valid3 !== 'false' || +g3 !== +g2) v.push(`② 무효화 뒤에 낡은 세계가 표에 덮어써졌다: gen ${g2} → ${g3} valid ${valid3}`);
  // ③ B 는 낡은 표를 읽은 뒤 잠금 키를 부르는 곳에서 1 초 쉰다. 그 사이 A 가 새로 만든다. B 는 잠금을 얻어도 다시 만들지 않는다.
  await sh(db, stale); const [g4] = await gen();
  res = await rounds(db, { n: 2, rounds: 1, script: k => k === 0 ? `set szt.delay_snaplock = '1';\n` + call('B', null, 'anon', 'public.szf_siege_view()') : `select pg_sleep(0.2);\n` + call('A', null, 'anon', 'public.szf_siege_view()') });
  if (res.flat().some(x => x.err)) v.push('③ 오류');
  const [g5, valid5] = await gen(); if (+g5 !== +g4 + 1 || valid5 !== 'true') v.push(`③ 잠금을 기다리다 얻은 호출이 표를 다시 만들었다: gen ${g4} → ${g5}`);
  return v;
}
test('어깨너머 표: 만드는 호출은 하나(나머지는 안 기다림) · 만드는 도중의 무효화는 덮어쓰이지 않음 · 잠금 뒤 다시 읽기', { timeout: 150000 }, async () => {
  assert.deepEqual(await snapRaces('snap', SIEGE), []);
});

/* ===================================================================== (g) 20 초 소크 ===================================================================== */
test('(g) 소크 20 초: 16 세션이 view·add·guest·vote·fort·claim·keep_share 를 섞어 판정 경계를 넘는다 — 교착·직렬화 실패 없음, 표는 15 초보다 자주 새로 안 만들어짐', { timeout: 250000 }, async () => {
  const w = 4001, db = await setup('g'); const N = 400, SESS = 16, SECS = 20;
  await sh(db, usersSql(1, N) + siegeWorldSql(w) + `
    insert into public.szf_siege_me (uid, week, kday, bloc, pts) select ${SQLU('i')}, ${w - 1}, ${kdayAt(w - 1, 5)}, (${BARR})[1 + ((i - 1) % 4)], 6 from generate_series(1, ${N}) i;
    create schema szt;
    create unlogged table szt.soak_log (sess int, op text, outcome text);
    create unlogged table szt.snap_log (gen bigint, inv bigint, built_at timestamptz, week int, kday int, phase text);
    create function szt.snap_trg() returns trigger language plpgsql as $$ begin
      if new.gen is distinct from old.gen then insert into szt.snap_log values (new.gen, new.inv, clock_timestamp(), new.week, new.kday, new.phase); end if; return new; end $$;
    create trigger szt_snap after update on public.szf_siege_snap for each row execute function szt.snap_trg();
    create function szt.op(p_sess int, p_deadline timestamptz) returns void language plpgsql as $$
    declare r float := random(); n int := 1 + floor(random() * ${N})::int; me uuid; bl text; sec int; w int; o text := 'ok'; op text;
    begin
      if clock_timestamp() > p_deadline then raise exception 'szt:stop'; end if;
      me := ${SQLU('n')}; bl := (${BARR})[1 + ((n - 1) % 4)]; w := public.szf_week();
      select t.sec into sec from public.szf_siege_target t where t.week = w and t.bloc = bl; sec := coalesce(sec, 2 + floor(random() * 4)::int);
      begin
        if r < 0.30 then op := 'view_auth'; perform set_config('request.jwt.claim.sub', me::text, true); perform public.szf_siege_view();
        elsif r < 0.40 then op := 'view_anon'; perform set_config('request.jwt.claim.sub', '', true); perform public.szf_siege_view();
        elsif r < 0.64 then op := 'add'; perform set_config('request.jwt.claim.sub', me::text, true);
          perform public.szf_siege_add('a', sec, (array['fleet', 'flight', 'stock', 'convoy'])[1 + floor(random() * 4)::int], random() < 0.7, floor(random() * 4)::int, null);
        elsif r < 0.74 then op := 'guest'; perform set_config('request.jwt.claim.sub', '', true); perform public.szf_siege_guest('a', sec, 'fleet', true, 0, bl);
        elsif r < 0.82 then op := 'vote'; perform set_config('request.jwt.claim.sub', me::text, true); perform public.szf_siege_vote(2 + floor(random() * 4)::int);
        elsif r < 0.86 then op := 'fort'; perform set_config('request.jwt.claim.sub', me::text, true); perform public.szf_siege_fort(2 + floor(random() * 4)::int, 1 + floor(random() * 5)::int);
        elsif r < 0.93 then op := 'claim'; perform set_config('request.jwt.claim.sub', me::text, true); perform public.szf_siege_claim(w - floor(random() * 2)::int);
        else op := 'keep_share'; perform set_config('request.jwt.claim.sub', me::text, true); perform public.szf_keep_share();
        end if;
      exception when others then o := sqlstate || ':' || left(sqlerrm, 60);
      end;
      insert into szt.soak_log values (p_sess, op, o);
    end $$;
    ${clockSql(ts(w, 6, 21, 59, 50))}`);
  const dl = (await sh(db, `select (clock_timestamp() + interval '${SECS} seconds')::text`))[0];
  const ws = [];
  for (let k = 0; k < SESS; k++) {
    const p = spawnPsql(db);
    p.write(`\\o /dev/null\nselect szt.op(${k}, '${dl}'::timestamptz) \\watch i=0.001 c=1000000\n\\o\n\\echo SOAKDONE\n\\q\n`); p.end(); ws.push(p);
  }
  const clk = spawnPsql(db, { stop: true });
  clk.write(`select pg_sleep(8);\n${clockSql(ts(w, 6, 22, 0, 1))}\nselect pg_sleep(5);\n${clockSql(ts(w + 1, 0, 0, 5))}\n\\echo CLKDONE\n\\q\n`);
  const outs = await Promise.all(ws.map(p => p.done)); await clk.done;
  for (const o of outs) assert.ok(o.code === 0 && o.out.includes('SOAKDONE') && !/FATAL/.test(o.err), '소크 세션 실패: ' + o.err.slice(0, 300) + o.out.slice(0, 200));
  const rows = (await sh(db, `select op || '|' || outcome || '|' || count(*) from szt.soak_log group by op, outcome order by 1`)).map(l => l.split('|'));
  const total = rows.reduce((s, r) => s + +r[2], 0), by = {}; for (const [op, o, n] of rows) (by[op] ??= {})[o] = +n;
  const bad = rows.filter(([, o]) => o !== 'ok' && !/^P0001:szf:/.test(o));
  console.log(`  소크 ${SECS} s · ${SESS} 세션 · 호출 ${total} 회 · 종류별 성공: ` + Object.entries(by).map(([k, m]) => k + ' ' + (m.ok || 0)).join(' · '));
  console.log('  오류 갈래: ' + Object.entries(by).flatMap(([k, m]) => Object.entries(m).filter(([o]) => o !== 'ok').map(([o, n]) => k + ':' + o.replace('P0001:', '') + '×' + n)).slice(0, 18).join(' '));
  assert.deepEqual(bad, [], '예상 밖 오류(교착 40P01·직렬화 40001·제약 위반 등)');
  assert.ok(total > 1500, '호출이 너무 적다 ' + total);
  for (const op of ['view_auth', 'view_anon', 'add', 'guest', 'vote', 'fort', 'claim', 'keep_share']) assert.ok(by[op], op + ' 가 한 번도 안 불렸다');
  assert.ok((by.add.ok || 0) > 20 && (by.guest.ok || 0) > 5, '쓰기가 성공한 적이 거의 없다');
  assert.ok(Object.values(by).some(m => m['P0001:szf:closed'] > 0), '판정 경계 뒤 szf:closed 가 한 번은 나와야 한다');
  const st = await sh(db, `select count(*) filter (where n > 1) || '|' || count(*) from (select week, count(*) n from public.szf_siege_state group by week) s`);
  assert.equal(st[0].split('|')[0], '0', '한 주가 두 번 판정되지 않았다');
  assert.equal((await sh(db, `select count(*) from public.szf_siege_result where week = ${w}`))[0], '4');
  // 표 새로 만들기 간격: 15 초 안에 다시 만들었다면 무효화(inv 증가)나 세계 구조(주·날·단계) 변화가 있었어야 한다
  const sl = (await sh(db, `select extract(epoch from built_at) || '|' || inv || '|' || week || '|' || kday || '|' || phase from szt.snap_log order by gen`)).map(l => l.split('|'));
  const viol = []; for (let i = 1; i < sl.length; i++) { const gap = sl[i][0] - sl[i - 1][0]; if (gap < 14.9 && sl[i][1] === sl[i - 1][1] && sl[i].slice(2).join() === sl[i - 1].slice(2).join()) viol.push(gap.toFixed(2)); }
  console.log(`  표 새로 만들기 ${sl.length} 회 · 간격(s): ` + sl.slice(1).map((r, i) => (r[0] - sl[i][0]).toFixed(1)).join(' '));
  assert.deepEqual(viol, [], '이유 없이 15 초 안에 다시 만들었다');
  assert.ok(sl.length >= 2 && sl.length <= 14, '표 새로 만들기 횟수 ' + sl.length);
});

/* ===================================================================== (h) 읽기 비용 숫자 ===================================================================== */
async function benchSeed(tag, siege, N) {
  const w = 4001, db = await setup(tag, siege);
  await sh(db, usersSql(1, N) + siegeWorldSql(w) + `
    update public.szf_keep set owner = (${BARR})[sec - 1], since_week = ${w - 2};
    update public.profiles set banned_at = now() where id in (select ${SQLU('i')} from generate_series(1, ${N}) i where i % 40 = 0);
    insert into public.szf_siege_pts (week, sec, bloc, side, uid, kday, pts)
      select ${w}, t.sec, t.bloc, 'a', ${SQLU('i')}, ${kdayAt(w, 5)}, 3 + (i % 20) from generate_series(1, ${N}) i join public.szf_siege_target t on t.week = ${w} and t.bloc = (${BARR})[1 + ((i - 1) % 4)];
    insert into public.szf_siege_pts (week, sec, bloc, side, uid, kday, pts)
      select ${w}, 2 + (i % 4), (${BARR})[1 + (i % 4)], 'd', ${SQLU('i')}, ${kdayAt(w, 5)}, 2 + (i % 9) from generate_series(1, ${N}) i where i % 2 = 0 on conflict do nothing;
    insert into public.szf_siege_me (uid, week, kday, bloc, pts) select ${SQLU('i')}, ${w}, ${kdayAt(w, 5)}, (${BARR})[1 + ((i - 1) % 4)], 6 from generate_series(1, ${N}) i;
    ${clockSql(ts(w, 5, 12))}
    create schema szt;
    create function szt.timed(p_cold boolean, p_uid text) returns numeric language plpgsql as $$
    declare t0 timestamptz; begin
      perform set_config('request.jwt.claim.sub', coalesce(p_uid, ''), true);
      if p_cold and to_regclass('public.szf_siege_snap') is not null then update public.szf_siege_snap set valid = false; end if;
      t0 := clock_timestamp(); perform public.szf_siege_view(); return round((extract(epoch from clock_timestamp() - t0) * 1000)::numeric, 3);
    end $$;
    do $$ begin if to_regclass('public.szf_siege_snap') is not null then update public.szf_siege_snap set ttl_ms = 15000; end if; end $$;`);
  return db;
}
async function benchRun(db) {
  const me = U(2);                                    // 정지 아님(i % 40 ≠ 0)
  const cases = [['anon cold', true, ''], ['anon warm', false, ''], ['authenticated cold', true, me], ['authenticated warm', false, me]];
  let s = '';
  for (const [name, cold, uid] of cases) { s += `\\echo CASE|${name}\nselect szt.timed(false, '${uid}');\n`; for (let i = 0; i < 200; i++) s += `select szt.timed(${cold}, '${uid}');\n`; }
  const out = (await psql(db, s)).out.split('\n').map(x => x.trim()).filter(Boolean);
  const res = {}; let cur = null;
  for (const l of out) { if (l.startsWith('CASE|')) { cur = l.slice(5); res[cur] = []; } else if (cur) res[cur].push(+l); }
  const stat = {}; for (const [k, a] of Object.entries(res)) { const x = a.slice(1).sort((p, q) => p - q); stat[k] = { n: x.length, median: +x[x.length >> 1].toFixed(2), worst: +x[x.length - 1].toFixed(2) }; }
  const cnt = (await sh(db, `select (select count(*) from public.szf_siege_pts) || '|' || (select count(*) from public.profiles where banned_at is not null)`))[0];
  return { stat, cnt };
}
test('(h) 읽기 비용: 계정 2000 명이 점수를 낸 주에서 view 200 회 — 1차 검토 때(표 없음)와 지금(어깨너머 표), 차갑게·따뜻하게', { timeout: 280000 }, async () => {
  const N = +process.env.SZF_BENCH_N || 2000;
  const [dbA, dbB] = await Promise.all([benchSeed('h_after', SIEGE, N), BEFORE ? benchSeed('h_before', BEFORE, N) : Promise.resolve(null)]);
  const before = dbB ? await benchRun(dbB) : null, after = await benchRun(dbA);          // 시드는 같이, 재기는 하나씩(서로 숫자를 흔들지 않게)
  const fmt = (label, r) => r && Object.entries(r.stat).map(([k, s]) => `    ${label.padEnd(8)} ${k.padEnd(20)} median ${String(s.median).padStart(7)} ms · worst ${String(s.worst).padStart(7)} ms  (n=${s.n})`).join('\n');
  console.log(`  계정 ${N} · 점수 행 ${after.cnt.split('|')[0]} · 정지 ${after.cnt.split('|')[1]} — 서버 안에서 잰 호출 시간(커밋 포함 안 함), 같은 컨테이너·한 번에 하나씩 쟀다\n` + (before ? fmt('before', before) + '\n' : '    (SZF_SIEGE_BEFORE_SQL 없음 — 전 값은 건너뜀)\n') + fmt('after', after));
  assert.ok(after.stat['anon warm'].median * 1.5 < after.stat['anon cold'].median, '표가 따뜻할 때 훨씬 싸야 한다');
  assert.ok(after.stat['authenticated warm'].median * 1.5 < after.stat['authenticated cold'].median);
  if (before) assert.ok(after.stat['anon warm'].median < before.stat['anon warm'].median, '예전보다 싸야 한다');
});

/* ===================================================================== (i) 기회 청소 교착 (검토 3차 V2-F1) ===================================================================== */
/* 쓰기 RPC 의 첫 줄(szf_guard)이 자기 szf_rate 행을 쥔 채 szf_housekeep 으로 남의 낡은 szf_rate 행을 지우면, 서로 상대 행을 기다리다 교착이 난다.
   hk_rate=1 로 모든 쓰기 호출에서 청소가 돌게 하고, 시계를 3시간씩 앞으로 밀어 모든 한도 행이 계속 '낡은 행'이 되게 한다(= 서로의 행을 지우려 든다). */
async function hkSoak(tag, social, siege, { secs = 12, sess = 16, N = 300 } = {}) {
  const w = 4001, db = await setup(tag, siege, social);
  await sh(db, usersSql(1, N) + siegeWorldSql(w) + `
    insert into public.szf_siege_me (uid, week, kday, bloc, pts) select ${SQLU('i')}, ${w - 1}, ${kdayAt(w - 1, 5)}, (${BARR})[1 + ((i - 1) % 4)], 6 from generate_series(1, ${N}) i;
    create schema szt;
    create unlogged table szt.log (op text, outcome text);
    create function szt.op(p_deadline timestamptz) returns void language plpgsql as $$
    declare r float := random(); n int := 1 + floor(random() * ${N})::int; me uuid := ${SQLU('n')}; o text := 'ok'; op text; sec int := 2 + floor(random() * 4)::int;
    begin
      if clock_timestamp() > p_deadline then raise exception 'szt:stop'; end if;
      perform set_config('request.jwt.claim.sub', me::text, true);
      begin
        if r < 0.25 then op := 'vote'; perform public.szf_siege_vote(sec);
        elsif r < 0.50 then op := 'fort'; perform public.szf_siege_fort(sec, 1);
        elsif r < 0.70 then op := 'preset'; perform public.szf_siege_preset(sec, 1);
        elsif r < 0.85 then op := 'add'; perform public.szf_siege_add('a', sec, 'fleet', true);
        else op := 'keep_share'; perform public.szf_keep_share();
        end if;
      exception when others then o := sqlstate || ':' || left(sqlerrm, 50);
      end;
      perform pg_sleep(0.0005);
      insert into szt.log values (op, o);
    end $$;
    update public.szf_clock set hk_rate = 1 where id = 1;`);
  const dl = (await sh(db, `select (clock_timestamp() + interval '${secs} seconds')::text`))[0];
  const ws = [];
  for (let k = 0; k < sess; k++) { const p = spawnPsql(db); p.write(`\\o /dev/null\nselect szt.op('${dl}'::timestamptz) \\watch i=0.001 c=1000000\n\\o\n\\echo SOAKDONE\n\\q\n`); p.end(); ws.push(p); }
  const clk = spawnPsql(db, { stop: true });
  let c = ''; for (let i = 0; i < secs * 2; i++) c += `update public.szf_clock set t = t + interval '3 hours' where id = 1;\nselect pg_sleep(0.5);\n`;
  clk.write(c + '\\q\n');
  const outs = await Promise.all(ws.map(p => p.done)); await clk.done;
  for (const o of outs) assert.ok(o.code === 0 && o.out.includes('SOAKDONE') && !/FATAL/.test(o.err), '소크 세션 실패: ' + o.err.slice(0, 300));
  const rows = (await sh(db, `select op || '|' || outcome || '|' || count(*) from szt.log group by op, outcome order by 1`)).map(l => l.split('|'));
  const total = rows.reduce((a, r) => a + +r[2], 0), dead = rows.filter(([, o]) => /^40P01|^40001/.test(o)).reduce((a, r) => a + +r[2], 0);
  const swept = +(await sh(db, `select count(*) from public.szf_rate`))[0];
  return { total, dead, kinds: rows.filter(([, o]) => /^40P01|^40001/.test(o)).map(r => r.join('|')), swept };
}
test('(i) 기회 청소 교착: hk_rate=1 · 낡은 한도 행이 계속 깔리는 16 세션 소크에서 교착이 없다', { timeout: 200000 }, async () => {
  const r = await hkSoak('i', SOCIAL, SIEGE);
  console.log(`  청소 소크: 호출 ${r.total} · 교착/직렬화 ${r.dead} ${r.kinds.join(' ')}`);
  assert.ok(r.total > 1500, '호출이 너무 적다 ' + r.total);
  assert.equal(r.dead, 0, '교착: ' + r.kinds.join(' '));
});

test('(i) 변이: 청소가 잠긴 행을 건너뛰지 않으면 같은 소크에서 교착이 난다', { timeout: 200000 }, async () => {
  const noSkip = mut(SOCIAL, 'limit 2000 for update skip locked);', 'limit 2000);');
  const r = await hkSoak('i_mut', noSkip, SIEGE, { secs: 10 });
  console.log(`  skip locked 없음: 호출 ${r.total} · 교착 ${r.dead}`);
  assert.ok(r.dead > 0, '건너뛰기를 빼도 교착이 안 났다');
});

/* ===================================================================== (j) 서로 다른 두 방에서 같은 두 사람이 짝이 되는 길 (검토 3차 V2-F2) ===================================================================== */
/* 방 잠금은 방마다라 서로 다른 두 방에서 같은 두 계정(A·B)이 동시에 짝을 잡으면 '오늘 같은 두 사람은 한 번만' 규칙이 둘 다 통과한다.
   문: A 는 방 1 에, B 는 방 2 에 먼저 홀로 보고해 둔다. B 가 방 1 에 보고하다 짝 걸기(A 의 방 1 줄 갱신)에서 막힌 채로(받쳐 둔 세션이 그 줄을 쥔다) A 가 방 2 에 보고한다.
   규칙이 지켜지면 둘 중 한 곳에서만 실시간 점수가 나오고, 같은 두 사람이 두 방에서 짝으로 묶인 줄이 없다. */
async function crossRoomPair(tag, siege) {
  const w = 4001, db = await setup(tag, siege);
  await sh(db, usersSql(1, 2, { bloc: `'commons'`, sec: '3' }) + siegeWorldSql(w));
  const T = (await targetsOf(db, w)).commons, R1 = 'room-one-abcdef', R2 = 'room-two-abcdef', A = U(1), B = U(2);
  const add = (u, room, won) => call('x', u, 'authenticated', `public.szf_siege_add('a', ${T}, 'fleet_live', ${won}, 0, '${room}')`);
  const r0 = parseR((await psql(db, add(A, R1, true) + add(B, R2, false), { stop: false })).out); assert.equal(r0.filter(x => x.err).length, 0);   // 둘 다 홀로
  const blk = spawnPsql(db, { stop: true });
  blk.write(`begin;\nselect 1 from public.szf_siege_live where room_hash = '${R1}' and uid = '${A}' for update;\n\\echo HELD\n`); await blk.waitFor('HELD');
  const sb = spawnPsql(db); sb.write(add(B, R1, false)); sb.end();                                           // B → 방 1: A 의 줄 앞에서 막힌다
  let waiting = 0; for (let i = 0; i < 100 && waiting < 1; i++) { waiting = +(await sh(db, `select count(*) from pg_stat_activity where wait_event_type = 'Lock' and state = 'active'`))[0]; if (waiting < 1) await new Promise(r => setTimeout(r, 100)); }
  assert.equal(waiting, 1, 'B 의 호출이 A 의 방 1 줄 앞에서 막혔다');
  const sa = spawnPsql(db); sa.write(add(A, R2, true)); sa.end();                                            // A → 방 2: 이 사이에 끼어든다
  await new Promise(r => setTimeout(r, 1500));
  blk.write('commit;\n\\q\n'); await blk.done;
  const out = [...await Promise.all([sb.done, sa.done])].flatMap(o => { assert.equal(o.code, 0, o.err.slice(0, 300)); return parseR(o.out); });
  assert.deepEqual(out.filter(x => x.err), [], '두 호출 모두 오류 없이 끝났다');
  const live = out.filter(x => x.r.live === true).length;
  const dup = +(await sh(db, `select count(*) from public.szf_siege_live a join public.szf_siege_live b on a.week = b.week and a.kday = b.kday and a.uid = b.uid and a.paired_with = b.paired_with and a.room_hash <> b.room_hash where a.paired_with is not null`))[0];
  return { live, dup };
}
test('(j) 두 방 짝 경쟁: 같은 두 계정이 서로 다른 두 방에서 동시에 짝이 되려 해도 오늘은 한 번만', { timeout: 100000 }, async () => {
  const r = await crossRoomPair('j', SIEGE);
  console.log(`  실시간 점수를 받은 호출 ${r.live} · 두 방에서 같은 짝으로 묶인 줄 ${r.dup}`);
  assert.equal(r.dup, 0, '같은 두 계정이 두 방에서 짝으로 묶였다');
  assert.equal(r.live, 1, '실시간 점수는 정확히 한 호출만');
});

test('(j) 변이: 짝 잠금 뒤 재확인을 빼면 두 방에서 같은 짝이 생긴다', { timeout: 100000 }, async () => {
  const sql = mut(SIEGE, "                if exists (select 1 from public.szf_siege_live q where q.week = wk and q.kday = v_kday\n                              and ((q.uid = me and q.paired_with = partner)", "                if false and exists (select 1 from public.szf_siege_live q where q.week = wk and q.kday = v_kday\n                              and ((q.uid = me and q.paired_with = partner)");
  const r = await crossRoomPair('j_mut', sql);
  assert.ok(r.dup > 0, '재확인을 빼도 두 방 짝이 안 생겼다');
});

/* ===================================================================== (k) 살아 있는 호출 사이에서 다시 올리기 (검토 3차 V1-N1) ===================================================================== */
/* 운영자가 파일을 다시 붙여 넣는 순간에도 손님·로그인 호출은 계속 온다. 올리기는 표 잠금으로 교착을 내거나 자가 시험이 공용 한 줄 표를 읽다 거짓으로 틀리면 안 된다.
   8 세션이 전황·손님 몫을 계속 부르는 동안 n 번 다시 올려 (올리기 성공 · 자가 시험 통과 · 호출 쪽 교착 0)을 본다. */
async function reapplyUnderTraffic(tag, siege, n) {
  const w = 4001, db = await setup(tag, SIEGE);
  await sh(db, usersSql(1, 200) + siegeWorldSql(w) + `
    create schema szt;
    create unlogged table szt.log (op text, outcome text);
    create function szt.op(p_deadline timestamptz) returns void language plpgsql as $$
    declare r float := random(); n int := 1 + floor(random() * 200)::int; o text := 'ok'; op text; sec int; bl text := (${BARR})[1 + floor(random() * 4)::int];
    begin
      if clock_timestamp() > p_deadline then raise exception 'szt:stop'; end if;
      select t.sec into sec from public.szf_siege_target t where t.week = ${w} and t.bloc = bl;
      begin
        if r < 0.5 then op := 'view'; perform set_config('request.jwt.claim.sub', '', true); perform public.szf_siege_view();
        elsif r < 0.8 then op := 'guest'; perform set_config('request.jwt.claim.sub', '', true); perform public.szf_siege_guest('a', sec, 'fleet', true, 0, bl);
        else op := 'add'; perform set_config('request.jwt.claim.sub', ${SQLU('n')}::text, true); perform public.szf_siege_add('a', coalesce((select t.sec from public.szf_siege_target t where t.week = ${w} and t.bloc = (${BARR})[1 + ((n - 1) % 4)]), 2), 'flight', true, 1);
        end if;
      exception when others then o := sqlstate || ':' || left(sqlerrm, 50);
      end;
      insert into szt.log values (op, o);
    end $$;
    update public.szf_siege_snap set ttl_ms = 0;          -- 가장 거친 경우: 호출마다 표를 새로 만들려 든다(어깨너머 표 잠금 다툼이 가장 잦다)`);
  const dl = (await sh(db, `select (clock_timestamp() + interval '${6 + 4 * n} seconds')::text`))[0];
  const ws = [];
  for (let k = 0; k < 8; k++) { const p = spawnPsql(db); p.write(`\\o /dev/null\nselect szt.op('${dl}'::timestamptz) \\watch i=0.001 c=1000000\n\\o\n\\echo SOAKDONE\n\\q\n`); p.end(); ws.push(p); }
  await new Promise(r => setTimeout(r, 1500));
  const applies = [];
  for (let i = 0; i < n; i++) {
    const r = await psql(db, siege + '\n' + SELFTEST);
    applies.push(r.code === 0 ? 'ok' : (/deadlock/.test(r.err) ? 'deadlock' : /자가 시험 실패/.test(r.err) ? 'selftest: ' + (r.err.match(/실패: ([^\n]{0,40})/) || [])[1] : 'other: ' + r.err.slice(0, 120)));
  }
  await Promise.all(ws.map(p => p.done));
  const dead = +(await sh(db, `select count(*) from szt.log where outcome like '40P01%'`))[0], total = +(await sh(db, `select count(*) from szt.log`))[0];
  return { applies, dead, total };
}
test('(k) 살아 있는 호출 사이에서 다시 올리기: 8 세션이 부르는 동안 6 번 올려도 교착 없이 올라가고 자가 시험이 통과한다', { timeout: 280000 }, async () => {
  const r = await reapplyUnderTraffic('k', SIEGE, 6);
  console.log(`  다시 올리기 ${r.applies.join(' / ')} · 호출 ${r.total} 중 교착 ${r.dead}`);
  assert.deepEqual(r.applies, Array(6).fill('ok')); assert.equal(r.dead, 0); assert.ok(r.total > 300);
});

test('(k) 변이: 표 잠금 가드를 빼면 교착이 나고, 자가 시험의 잠금을 빼면 자가 시험이 거짓으로 틀린다', { timeout: 290000 }, async () => {
  const noGuard = mut(mut(SIEGE, 'if not (select c.relrowsecurity from pg_class c where c.oid = v_oid) then', 'if true then'), 'if exists (select 1 from pg_class c, aclexplode(', 'if true or exists (select 1 from pg_class c, aclexplode(');
  const noTestLock = mut(SIEGE, '        perform pg_advisory_xact_lock(public.szf_siege_snap_lockkey());\n', '');
  const [a, b] = await Promise.all([reapplyUnderTraffic('k_noguard', noGuard, 8), reapplyUnderTraffic('k_nolock', noTestLock, 12)]);
  console.log(`  가드 없음: ${a.applies.join(' / ')} · 시험 잠금 없음: ${b.applies.join(' / ')}`);
  assert.ok(a.applies.includes('deadlock') || a.dead > 0, '가드를 빼도 교착이 안 났다: ' + a.applies.join(','));
  assert.ok(b.applies.some(x => x.startsWith('selftest')) || b.dead > 0, '시험 잠금을 빼도 자가 시험이 안 틀렸다: ' + b.applies.join(','));
});

/* ===================================================================== 변이: 진짜 겹침에서만 드러나는 규칙 ===================================================================== */
const mut = (sql, from, to) => { assert.ok(sql.includes(from), '바꿀 문자열이 없다: ' + from.slice(0, 60)); return sql.replace(from, to); };
test('변이(진짜 Postgres): 규칙 하나씩 빼면 위 시험이 잡는다 — 잠금 뒤 재확인 · 만드는 도중 무효화 · 한 사람만 만들기 · 늦은 쓰기 문 · 짝 한 번만 · 손님 몫 행 잠금', { timeout: 290000 }, async () => {
  const cases = [
    ['만드는 호출이 하나가 아니다(잠금을 기다린다)', 'snap', s => mut(s, 'if pg_try_advisory_xact_lock(public.szf_siege_snap_lockkey()) then', 'if (select true from (select pg_advisory_xact_lock(public.szf_siege_snap_lockkey())) q) then'), /다른 호출이 만드는 호출을 기다렸다/],
    ['만드는 도중의 무효화를 무시한다(inv 확인 없음)', 'snap', s => mut(s, 'where id = 1 and inv = v_inv;', 'where id = 1;'), /낡은 세계가 표에 덮어써졌다/],
    ['잠금을 얻은 뒤 표를 다시 안 읽는다', 'snap', s => mut(s, `        select * into s from public.szf_siege_snap z where z.id = 1;
        if public.szf_siege_snap_fits(s, p_week, p_kday, p_phase, p_targets, p_owners, true) then return s.data; end if;
        v_inv := s.inv;`, '        v_inv := s.inv;'), /다시 만들었다/],
    ['늦은 쓰기 문이 없다(판정 표지를 안 본다)', 'late', s => mut(s, `    if exists (select 1 from public.szf_siege_state s where s.week = wk) then raise exception 'szf:closed'; end if;\n    v_bloc := public.szf_bloc_of(me);`, '    v_bloc := public.szf_bloc_of(me);'), /판정에서 빠진 점수 행|닫힌 늦은 쓰기가 없다|점수 합/],
    ['짝 거는 쪽이 방 잠금과 paired_with is null 을 안 본다', 'pair', s => mut(mut(s, `            perform pg_advisory_xact_lock(hashtextextended('siege-room|' || wk || '|' || v_kday || '|' || p_room, 9));\n`, ''),
        'and uid = partner and paired_with is null;', 'and uid = partner;'), /정확히 하나만|live 응답/],
    ['손님 몫 칸을 행 잠금 없이 읽는다', 'guest', s => mut(s, 'and g.side = p_side for update;', 'and g.side = p_side;'), /하루 합|violates check constraint/],
  ];
  const outcome = await Promise.all(cases.map(async ([name, kind, f, re]) => {
    const sql = f(SIEGE);
    try {
      let v;
      if (kind === 'snap') v = await snapRaces('m_snap', sql);
      else if (kind === 'late') v = (await lateWrites('m_late', sql)).v;
      else if (kind === 'pair') v = (await pairRace('m_pair', sql, 30)).v;
      else {
        const w = 4001, db = await setup('m_guest', sql); await sh(db, usersSql(1, 4, { bloc: `${BARR}[i]` }) + siegeWorldSql(w) + DELAYS);
        v = (await guestBatch(db, await targetsOf(db, w), '토요일')).filter(x => !/겹침이 얕다/.test(x));
      }
      return { name, v, re };
    } catch (e) { if (/자가 시험/.test(e.message)) return { name, v: ['자가 시험이 거부했다'], re: /자가 시험/ }; throw e; }
  }));
  for (const o of outcome) console.log('  ' + (o.v.length ? '잡힘 ' : '살아남음 ') + o.name + (o.v.length ? ' — ' + o.v[0].slice(0, 80) : ''));
  for (const o of outcome) assert.ok(o.v.length > 0 && o.re.test(o.v.join(' / ')), o.name + ': 위반이 잡히지 않았다 ' + JSON.stringify(o.v).slice(0, 200));
});
