/* 라이브 퀴즈 '내 문제' 세트 SQL — 진짜 Postgres 16 시험(동시 호출).
   실행: node --test scripts/quiz-sets-sql-pg.test.mjs   (docker 와 postgres:16-alpine 이미지가 로컬에 있어야 한다 — 없으면 건너뜀)
   PGlite 는 연결이 하나라 '동시에'를 못 만든다. 컨테이너 하나(qset-pg-<무작위>)를 띄우고 psql 세션을 여럿 띄워 진짜로 겹치게 한다.
   * 자가 시험 (full) · 두 번 적용(멱등)
   * 같은 계정이 세트 49개일 때 새 세트 저장 8개가 동시에 와도 50개를 넘지 않는다(쓰기 한도 행 잠금이 줄을 세운다)
   * 같은 id 로 '처음 저장'이 동시에 둘 와도(응답 못 받은 재전송) 둘 다 ok, 행은 하나
   내가 만든 컨테이너 말고는 건드리지 않는다 — 끝에서 이름으로 정확히 한 번 지운다. */
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const IMAGE = 'postgres:16-alpine';
const probe = spawnSync('docker', ['image', 'inspect', IMAGE], { encoding: 'utf8', windowsHide: true });
const SKIP = (probe.error || probe.status !== 0) ? 'docker 또는 ' + IMAGE + ' 없음' : false;
if (SKIP) console.log('SKIP: ' + SKIP);

const SQL = fs.readFileSync(path.join(ROOT, 'supabase/migrations/2026-12-17-quiz-sets.sql'), 'utf8').replace(/\r\n/g, '\n');
const NAME = 'qset-pg-' + crypto.randomBytes(5).toString('hex');
let started = false;
function removeContainer(){ if (!started || !NAME.startsWith('qset-pg-')) return; started = false; spawnSync('docker', ['rm', '-f', NAME], { windowsHide: true, stdio: 'ignore' }); }
process.on('exit', removeContainer);

function run(args, input, timeout = 120000){
  return new Promise(resolve => {
    const p = spawn('docker', args, { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '', err = ''; const to = setTimeout(() => { err += '[timeout]'; p.kill(); }, timeout);
    p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { err += d; });
    p.on('close', code => { clearTimeout(to); resolve({ code, out, err }); });
    p.on('error', e => { clearTimeout(to); resolve({ code: -1, out, err: String(e) }); });
    p.stdin.end(input == null ? '' : input);
  });
}
const psql = (sql, stop = true) => run(['exec', '-i', NAME, 'psql', '-U', 'postgres', '-d', 'qs', '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=' + (stop ? 1 : 0), '-v', 'VERBOSITY=terse', '-f', '-'], sql);
async function sh(sql){ const r = await psql(sql); assert.equal(r.code, 0, r.err.slice(0, 800)); return r.out.split('\n').map(s => s.trim()).filter(Boolean); }
const as = uid => `select set_config('request.jwt.claims', '${JSON.stringify({ sub: uid, role: 'authenticated' })}', false); select set_config('request.jwt.claim.sub', '${uid}', false); set role authenticated;`;
const U1 = '11111111-1111-4111-8111-111111111111';

before(async () => {
  if (SKIP) return;
  const r = await run(['run', '-d', '--rm', '--name', NAME, '-e', 'POSTGRES_PASSWORD=' + crypto.randomBytes(8).toString('hex'), IMAGE]);
  assert.equal(r.code, 0, r.err); started = true;
  for (let i = 0; i < 120; i++){
    const p = await run(['exec', NAME, 'pg_isready', '-U', 'postgres']);
    if (p.code === 0){ const c = await run(['exec', '-i', NAME, 'psql', '-U', 'postgres', '-X', '-q', '-c', 'create database qs']); if (c.code === 0) break; }
    await new Promise(res => setTimeout(res, 500));
  }
  await sh(`create role anon; create role authenticated; create schema auth; grant usage on schema auth to anon, authenticated;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''),
      (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'))::uuid $$;
    grant execute on function auth.uid() to anon, authenticated; grant usage on schema public to anon, authenticated;
    alter default privileges in schema public grant execute on functions to anon, authenticated;
    create table public.profiles (id uuid primary key references auth.users (id) on delete cascade, nickname text, banned_at timestamptz);
    create function public.is_active() returns boolean language sql stable security definer set search_path = public as $$
      select coalesce((select banned_at is null from public.profiles where id = auth.uid()), true) $$;
    insert into auth.users (id) values ('${U1}');`);
});
after(removeContainer);

test('진짜 Postgres: 자가 시험 (full) · 멱등 · Supabase 식 기본 권한을 걷는다', { skip: SKIP }, async () => {
  for (let k = 0; k < 2; k++){
    const out = await sh(SQL);
    const last = out[out.length - 1].split('|');
    assert.match(last[0], /^ok \d+ checks \(full\)$/, out.join('\n'));
    assert.deepEqual(last.slice(1), ['t', 't', 't', 't', 't']);
  }
});

test('진짜 Postgres: 동시 저장 8개 — 세트 50개를 넘지 않는다', { skip: SKIP }, async () => {
  await sh(`insert into public.qlive_sets (id, owner, title) select gen_random_uuid(), '${U1}', 'f' || g from generate_series(1, 49) g;`);
  const ids = Array.from({ length: 8 }, () => crypto.randomUUID());
  const res = await Promise.all(ids.map(id => psql(as(U1) + ` select public.qset_save('${id}', 0, '동시', '[]')::text;`)));
  const outs = res.map(r => { assert.equal(r.code, 0, r.err); return JSON.parse(r.out.trim().split('\n').pop()); });
  assert.equal(outs.filter(o => o.ok).length, 1, JSON.stringify(outs));
  assert.equal(outs.filter(o => o.err === 'limit').length, 7);
  assert.equal((await sh(`select count(*) from public.qlive_sets where owner = '${U1}'`))[0], '50');
  await sh(`delete from public.qlive_sets; delete from public.qlive_set_rate;`);
});

test('진짜 Postgres: 같은 id 의 첫 저장이 동시에 둘 — 둘 다 ok, 행은 하나', { skip: SKIP }, async () => {
  const id = crypto.randomUUID();
  const q = JSON.stringify([{ q: '같이', o: ['a', 'b'], c: 0 }]).replace(/'/g, "''");
  for (let k = 0; k < 5; k++){
    const res = await Promise.all([0, 1].map(() => psql(as(U1) + ` select public.qset_save('${id}', 0, '재전송', '${q}')::text;`)));
    const outs = res.map(r => JSON.parse(r.out.trim().split('\n').pop()));
    assert.ok(outs.every(o => o.ok && o.rev === 1), JSON.stringify(outs));
  }
  assert.equal((await sh(`select count(*) from public.qlive_sets where id = '${id}'`))[0], '1');
});
