/* 은하 개척 '빛길' 서버 SQL 시험 — PGlite(없으면 건너뜀).
   실행: node --test scripts/frontier/social-sql.test.mjs
   기반 = 운영과 같은 모양(profiles 열 단위 권한, auth.uid(), anon/authenticated 역할)에 보안 강화 마이그레이션은 없이.
   변형 = is_mp_suspended·friendships·profiles.banned_at 이 없는 DB / 있는 DB. 시간은 szf_clock 표로 조종한다. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const PG = 'C:/code/python/umteo-site-publish/node_modules/@electric-sql/pglite';
let PGlite;
try { ({ PGlite } = await import(pathToFileURL(path.join(PG, 'dist/index.js')).href)); }
catch (e) { console.log('SKIP: PGlite 없음(' + PG + ') — ' + e.message); process.exit(0); }

/* SZF_SQL=다른 파일 — 고친 곳을 되돌린 변형으로 시험이 실제로 실패하는지 확인할 때 쓴다 */
const SQL = fs.readFileSync(process.env.SZF_SQL || path.join(ROOT, 'supabase/migrations/2026-12-10-frontier-social.sql'), 'utf8');

/* ---------- 기반 ---------- */
async function mkdb({ friendships = false, suspended = false, banned = true, apply = true, sql = SQL } = {}) {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated;
    grant usage on schema public to anon, authenticated;
    -- Supabase 기본 권한: 새 표·시퀀스·함수에 anon/authenticated 가 모두 열린 채로 생긴다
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
      role text not null default 'user', manual_status text default 'online', last_seen_at timestamptz
      ${banned ? ', banned_at timestamptz' : ''});
    revoke all on table public.profiles from public, anon, authenticated;
    grant select (id, nickname, avatar_url, bio, profile_complete, created_at) on public.profiles to anon, authenticated;
    ${friendships ? `
    create table public.friendships (
      user_a uuid not null references auth.users(id) on delete cascade,
      user_b uuid not null references auth.users(id) on delete cascade,
      requester_id uuid not null references auth.users(id) on delete cascade,
      status text not null default 'pending' check (status in ('pending','accepted','blocked')),
      blocked_by uuid references auth.users(id) on delete set null,
      created_at timestamptz not null default now(), accepted_at timestamptz, blocked_at timestamptz,
      primary key (user_a, user_b), constraint friends_ordered check (user_a < user_b));
    alter table public.friendships enable row level security;
    revoke all on table public.friendships from public, anon, authenticated;` : ''}
    ${suspended ? `
    create table public.test_susp (uid uuid primary key);
    create function public.is_mp_suspended(p_user uuid) returns boolean language sql stable security definer set search_path = ''
      as $$ select exists (select 1 from public.test_susp where uid = p_user) $$;
    revoke all on function public.is_mp_suspended(uuid) from public, anon, authenticated;` : ''}
  `);
  if (apply) await db.exec(sql);
  return db;
}

let nick = 0;
const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
async function user(db, name, extra = '') {
  const id = (await db.query('select gen_random_uuid() as id')).rows[0].id;
  await db.query('insert into auth.users(id) values ($1)', [id]);
  await db.query('insert into public.profiles(id, nickname) values ($1, $2)', [id, (name || 'U') + (++nick)]);
  if (extra) await db.exec(extra.replaceAll('$id', id));
  return id;
}
const clock = (db, iso) => db.query('update public.szf_clock set t = $1::timestamptz, hk_rate = 0 where id = 1', [iso]);
const advance = async (db, iso, secs) => clock(db, new Date(Date.parse(iso) + secs * 1000).toISOString());
/* 시계 한 벌(통제 시간): 하루 = floor((epoch+32400)/86400), 주 = floor((day-20458)/7), 시즌 = floor(주/4) */
const KOFF = 32400, KBASE = 20458;
const dayOf = iso => Math.floor((Date.parse(iso) / 1000 + KOFF) / 86400);
const weekOfDay = d => Math.floor((d - KBASE) / 7);
const seasonOfDay = d => Math.floor(weekOfDay(d) / 4);
const dayStart = d => new Date((d * 86400 - KOFF) * 1000);            // 그 날(통제 시간 00:00)의 시작 순간
const seasonStart = s => dayStart(KBASE + s * 28);
const iso = d => d.toISOString();

async function asRole(db, uid, role) {
  await db.exec(`select set_config('request.jwt.claim.sub', '${uid || ''}', false); set role ${role}`);
}
/* RPC 호출. 인자는 자리표시자로, uuid 모양 문자열은 ::uuid 로. 오류는 그대로 던진다 */
async function rpc(db, uid, fn, args = [], role = 'authenticated') {
  const ph = args.map((a, i) => '$' + (i + 1) + (typeof a === 'string' && uuidRe.test(a) ? '::uuid' : '')).join(',');
  await asRole(db, uid, role);
  try { return (await db.query(`select public.${fn}(${ph}) as r`, args)).rows[0].r; }
  finally { await db.exec('reset role'); }
}
const anon = (db, fn, args = []) => rpc(db, null, fn, args, 'anon');
const err = p => p.then(() => null, e => e.message);
const tryErr = (db, uid, fn, args = []) => err(rpc(db, uid, fn, args));
async function sql(db, q, args = []) { return (await db.query(q, args)).rows; }
const keysDeep = (o, acc = new Set()) => {
  if (Array.isArray(o)) o.forEach(x => keysDeep(x, acc));
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) { acc.add(k); keysDeep(v, acc); }
  return acc;
};
async function linked(db, a, b) {   // 악수로 링크
  const c = (await rpc(db, a, 'szf_hs_offer')).code;
  await rpc(db, b, 'szf_hs_accept', [c]);
}
/* 링크 n 개를 직접 채운다(프로필이 있는 상대 — 안 그러면 한도에 안 세어진다). 만든 id 배열을 돌려준다 */
async function fillLinks(db, who, n) {
  const ids = (await sql(db, 'select gen_random_uuid() id from generate_series(1, $1)', [n])).map(r => r.id);
  await sql(db, 'insert into auth.users select unnest($1::uuid[])', [ids]);
  await sql(db, `insert into public.profiles(id, nickname) select u, 'F' || substr(md5(u::text), 1, 10) from unnest($1::uuid[]) u`, [ids]);
  await sql(db, 'insert into public.szf_links(a, b) select least($1::uuid, u), greatest($1::uuid, u) from unnest($2::uuid[]) u', [who, ids]);
  return ids;
}
const hsBad = r => r && r.ok === false && r.error === 'hs_bad';
async function block(db, by, other) {
  const [x, y] = by < other ? [by, other] : [other, by];
  await db.query(`insert into public.friendships(user_a, user_b, requester_id, status, blocked_by)
                  values ($1, $2, $3, 'blocked', $3)`, [x, y, by]);
}

const T0 = '2031-03-05T12:00:00Z';
const D0 = dayOf(T0);
const S0 = seasonOfDay(D0);

/* ================================================================ 1. 적용·멱등·자가 시험 */
test('적용: 두 번 돌려도 같고, 자가 시험이 통과하며, 시험 행이 남지 않는다', async () => {
  const db = await mkdb({ apply: false, friendships: true, suspended: true });
  const r1 = await db.exec(SQL);
  const last1 = r1[r1.length - 1].rows[0];
  assert.match(last1.selftest, /^ok \d+ checks \(full\)$/, '운영자 문서에 적은 모양');
  assert.equal(last1.selftest_full, true);
  assert.equal(last1.funcs_ok, true); assert.equal(last1.tables_rls, true);
  assert.equal(last1.anon_locked, true); assert.equal(last1.world_open, true);
  const u = await user(db, 'Keep');
  await rpc(db, u, 'szf_me_sync', [5, 3, 7, []]);
  const r2 = await db.exec(SQL);                       // 멱등 + 데이터 보존
  assert.match(r2[r2.length - 1].rows[0].selftest, /\(full\)$/);
  assert.equal((await sql(db, 'select pilot, sec from public.szf_pilots where uid = $1', [u]))[0].sec, 3);
  for (const t of ['szf_links', 'szf_mail', 'szf_beacons', 'szf_tally', 'szf_season', 'szf_season_part', 'szf_season_claims', 'szf_hs', 'szf_dest', 'szf_clears', 'szf_acks', 'szf_ack_hist', 'szf_thanks', 'szf_contrib', 'szf_hs_fail', 'szf_daily', 'szf_keys'])
    assert.equal((await sql(db, `select count(*)::int c from public.${t}`))[0].c, 0, t + ' 시험 행이 남지 않는다');
  assert.equal((await sql(db, 'select count(*)::int c from public.szf_pilots'))[0].c, 1, '내가 넣은 행만 남는다');
  assert.equal((await sql(db, 'select count(*)::int c from auth.users'))[0].c, 1, '가짜 사용자가 남지 않는다');
  assert.equal((await sql(db, 'select count(*)::int c from public.profiles'))[0].c, 1, '가짜 프로필이 남지 않는다');
  const k = (await sql(db, 'select t, hk_rate from public.szf_clock'))[0];
  assert.equal(k.t, null); assert.ok(Math.abs(k.hk_rate - 0.02) < 1e-6, '시계·청소 비율이 원래대로');
  await db.close();
});

test('자가 시험: 함수를 일부러 망가뜨리면 적용이 멈추고 전체가 되돌려진다', async () => {
  const breaks = [
    ['빛 지연표', s => s.replace('when 1 then 120', 'when 1 then 121')],
    ['포드 하루 3개', s => s.replace("if d.pods_sent >= 3 then raise exception 'szf:pod_limit'; end if;", 'null;')],
    ['함수 권한(anon 에게 우편 열림)', s => s.replace("'szf_mail_send', 'szf_mail_box'", "'szf_mail_box'").replace("'szf_ping', 'szf_dest_view'", "'szf_ping', 'szf_mail_send', 'szf_dest_view'")],
    ['목적지→섹터', s => s.replace('when substr(p_dest, 2)::int <= 29 then 5', 'when substr(p_dest, 2)::int <= 28 then 5')],
    ['표지 열쇠 검사', s => s.replace("raise exception 'szf:not_cleared'; end if;\n    select b.id, b.tpl", 'null; end if;\n    select b.id, b.tpl')],
    ['순위 가중 합', s => s.replace('sqrt(c.rn::numeric)', '1::numeric')],
    ['쌍당 우편 한도가 받는 사람의 열기에 좌우됨', s => s.replace("and m.sent_at > v_now - interval '24 hours') >= 10", "and m.opened_at is null and m.sent_at > v_now - interval '24 hours') >= 10")],
    ['길 밝히기 열 이름 오류(시험이 안 부르면 못 잡는다)', s => s.replace('v_dest = any(z.relays)', 'v_dest = any(z.relayz)')],
    ['이름 조회 열 이름 오류', s => s.replace('where p.id = any(ids) and not (p.id = any(ban))', 'where p.idz = any(ids) and not (p.id = any(ban))')],
    ['글을 바꾼 응답으로 감사 불리기', s => s.replace('on conflict do nothing;\n    if found then\n        insert into public.szf_thanks', 'on conflict do nothing;\n    if true then\n        insert into public.szf_thanks')],
    ['차단 트리거가 링크를 안 지움', s => s.replace('delete from public.szf_links where a = least(new.user_a, new.user_b) and b = greatest(new.user_a, new.user_b);', 'null;'), { friendships: true }],
    ['하루가 통제 시간 자정에 안 바뀜(UTC 로 되돌림)', s => s.replace("select floor((extract(epoch from public.szf_now()) + 32400) / 86400)::int", "select floor((extract(epoch from public.szf_now()) + 0) / 86400)::int")],
    ['지정 악수를 아무나 받음', s => s.replace('and v_to is not null and v_to <> me then', 'and false then')],
    ['기기 키 하루 한도 없음', s => s.replace("if d.key_sets >= 5 then raise exception 'szf:key_limit'; end if;", 'null;')],
    ['이름 조회가 차단을 안 거름', s => s.replace("and not (p.id = any(ban)) and not (p.id = any(blk))), '[]'::jsonb);", "and not (p.id = any(ban))), '[]'::jsonb);"), { friendships: true }],
    ['둘째 연합 변경이 바로 적용됨', s => s.replace('if cs is null and public.szf_kdow(d) < 5 then', 'if true then')],
    ['대기 연합 변경이 읽을 때 안 풀림', s => s.replace('when z.bloc_next is not null and public.szf_week() >= z.bloc_eff_week then z.bloc_next else z.bloc end', 'when false then z.bloc_next else z.bloc end')],
    ['틀린 악수 코드를 세지 않음', s => s.replace("insert into public.szf_hs_fail as f (uid, win, n) values (me, w, 1)", "insert into public.szf_hs_fail as f (uid, win, n) values (me, w, 0)").replace("else 1 end;\n        return jsonb_build_object('ok', false", "else 0 end;\n        return jsonb_build_object('ok', false")],
    // ---- 2026-12-11 보안 검토 후속: 기기마다 키 · 미리 보기 · 감사 칩 (각 규칙을 하나씩 빼서 자가 시험이 잡는지) ----
    ['[키] 남의 키도 올릴 수 있음(검사 + 유일 인덱스 제거)', s => s.replace("if v_owner is not null then raise exception 'szf:key_taken'; end if;", 'null;')
        .replace('create unique index if not exists szf_keys_pk_uidx on public.szf_keys (pk);', 'create index if not exists szf_keys_pk_uidx on public.szf_keys (pk);')
        .replace('create unique index if not exists szf_keys_pk87_uidx on public.szf_keys (left(pk, 87));', 'create index if not exists szf_keys_pk87_uidx on public.szf_keys (left(pk, 87));'), null, /key_taken/],
    ['[키] 사전 검사가 없고 유일 위반을 그대로 흘림', s => s.replace("if v_owner is not null then raise exception 'szf:key_taken'; end if;", 'null;')
        .replace("exception when unique_violation then\n            raise exception 'szf:key_taken';", "exception when no_data_found then\n            raise exception 'szf:key_taken';"), null, /key_taken/],
    ['[키] 한 계정의 키 수 상한(4) 없음', s => s.replace('order by x.seen_at desc, x.pk offset 4);', 'order by x.seen_at desc, x.pk offset 400);'), null, /최대 4개/],
    ['[키] 가장 오래 안 쓴 것 대신 최근 것을 밀어냄', s => s.replace('order by x.seen_at desc, x.pk offset 4);', 'order by x.seen_at asc, x.pk offset 4);'), null, /최대 4개|키 순서/],
    ['[키] 이미 올린 키를 다시 올려도 하루 한도에 셈', s => s.replace('update public.szf_keys set seen_at = v_seen where uid = me and pk = v_mine;', 'update public.szf_keys set seen_at = v_seen where uid = me and pk = v_mine;\n        update public.szf_daily set key_sets = key_sets + 1 where uid = me and day = public.szf_day();'), null, /자가 시험 실패|key_limit/],
    ['[키] 하루 새 키 5개 한도 없음', s => s.replace("if d.key_sets >= 5 then raise exception 'szf:key_limit'; end if;", 'null;'), null, /key_limit/],
    ['[키] pks 가 오래된 순서', s => s.replace('order by k.set_at desc, k.pk limit 4), \'{}\'::text[])', 'order by k.set_at asc, k.pk limit 4), \'{}\'::text[])'), null, /키 순서|이름 조회가 기기 키/],
    ['[키] 다시 올린 키가 가장 최근으로 안 바뀜', s => s.replace('update public.szf_keys set seen_at = v_seen where uid = me and pk = v_mine;', 'null;'), null, /최대 4개|가장 최근|키 순서/],
    ['[키] szf_pilots.pk 가 최근 키를 안 따라감', s => s.replace('update public.szf_pilots set pk = v_cur, pk_at = v_pkat where uid = me;', 'null;'), null, /szf_pilots\.pk/],
    // ---- 2026-12-11 검토 2차 ----
    ['[키2] 87번째 글자 제한 없음(별칭 표기 허용)', s => s.split("[AEIMQUYcgkosw048]=?$'").join("[A-Za-z0-9_-]=?$'"), null, /key_bad|szf:key_bad|별칭|표준|check/],
    ['[키2] 보이는 키 순서가 다시 쓴 순간을 따름(접속 엿보기)', s => s.replace('order by k.set_at desc, k.pk limit 4), \'{}\'::text[])', 'order by k.seen_at desc, k.pk limit 4), \'{}\'::text[])'), null, /키 순서|공개 순서|이름 조회가 기기 키/],
    ['[키2] szf_pilots.pk_at 이 안 따라감', s => s.replace('pk_at = v_pkat where uid = me;', 'pk_at = pk_at where uid = me;'), null, /pk_at/],
    ['[키2] 내 키의 패딩 표기를 새 키로 봄', s => s.replace('where k.uid = me and left(k.pk, 87) = left(p_pk, 87);', 'where k.uid = me and k.pk = p_pk;'), null, /패딩 표기|key_taken|key_limit/],
    ['[미리 보기2] 거절 사유를 expired 로 갈라 알려 줌', s => s.replace("return jsonb_build_object('ok', false, 'error', 'hs_bad', 'reason', 'bad');\n    end if;\n    if v_other <> me and v_other = any(public.szf_blocked_by_me(me))", "return jsonb_build_object('ok', false, 'error', 'hs_bad', 'reason', case when exists (select 1 from public.szf_hs h where h.code = v_code and h.expires_at <= public.szf_now()) then 'expired' else 'bad' end);\n    end if;\n    if v_other <> me and v_other = any(public.szf_blocked_by_me(me))"), null, /글자까지 같은 답|시간이 지난 코드/],
    ['[미리 보기] 코드를 소모해 버림', s => s.replace("    select p.nickname into v_nick from public.profiles p where p.id = v_other;\n    select z.pilot into v_pilot", "    update public.szf_hs set used_at = public.szf_now() where code = v_code;\n    select p.nickname into v_nick from public.profiles p where p.id = v_other;\n    select z.pilot into v_pilot"), null, /hs_self|쓰지도|미리 보기/],
    ['[미리 보기] 틀린 코드를 세지 않음', s => s.replace("insert into public.szf_hs_fail as f (uid, win, n) values (me, w, 1)\n            on conflict (uid) do update set win = excluded.win, n = case when f.win = excluded.win then f.n + 1 else 1 end;\n        return jsonb_build_object('ok', false, 'error', 'hs_bad', 'reason', 'bad');", "return jsonb_build_object('ok', false, 'error', 'hs_bad', 'reason', 'bad');"), null, /szf:rate/],
    ['[미리 보기] 남에게 지정된 코드의 주인이 보임', s => s.replace('v_other := null;                                    -- 남에게 지정된 코드', 'null;                                    -- 남에게 지정된 코드'), null, /지정된 코드/],
    ['[미리 보기] 정지·차단당한 주인이 보임', s => s.replace('v_other := null;                                    -- 정지됐거나 나를 차단한 사람\n', 'null;                                    -- 정지됐거나 나를 차단한 사람\n'), { friendships: true }, /차단한 사람의 코드|정지된 사람의 코드/],
    ['[미리 보기] 정지된 주인이 보임(차단 표 없는 DB)', s => s.replace('v_other := null;                                    -- 정지됐거나 나를 차단한 사람\n', 'null;                                    -- 정지됐거나 나를 차단한 사람\n'), null, /정지된 사람의 코드/],
    ['[미리 보기] 손님에게 열림', s => s.replace("if f.proname in ('szf_ping', 'szf_dest_view', 'szf_world', 'szf_lag_seconds') then", "if f.proname in ('szf_ping', 'szf_dest_view', 'szf_world', 'szf_lag_seconds', 'szf_hs_peek') then"), null, /손님에게 열린 함수는 정확히 넷/],
    ['[감사 칩] 남은 수가 날짜 바뀜을 무시', s => s.replace('10 - case when t.day = public.szf_day() then t.claimed_today else 0 end', '10 - coalesce(t.claimed_today, 0)'), null, /다음 날이 되면 남은 수/],
    ['[감사 칩] 대기 수를 안 알려 줌', s => s.replace("select coalesce(t.pending, 0), greatest(0,", "select 0, greatest(0,"), null, /대기 감사 수/],
  ];
  for (const [name, f, opts, expect] of breaks) {
    const broken = f(SQL);
    assert.notEqual(broken, SQL, name + ': 치환이 먹었다');
    const db = await mkdb({ apply: false, ...(opts || {}) });
    const m = await err(db.exec(broken));
    assert.match(m || '(통과해 버림)', /자가 시험 실패|does not exist|szf:key_/, name + ' → ' + m);
    if (expect) assert.match(m, expect, name + ' → 의도한 검사가 아닌 곳에서 실패했다: ' + m);
    if (expect) console.log('  변형 → 실패한 검사 | ' + name + ' → ' + m.replace(/^szf 자가 시험 실패: /, '').slice(0, 110));
    await db.exec('rollback');
    assert.equal((await sql(db, `select to_regclass('public.szf_mail') is null as g`))[0].g, true, name + ': 전체가 되돌려져 표가 없다');
    await db.close();
  }
});

test('자가 시험: 가짜 사용자를 못 만들면 기본은 실패, 운영자가 허락하면 부분 시험만 하고 selftest_full 이 false', async () => {
  const mk = async () => {
    const db = await mkdb({ apply: false });
    await db.exec(`create function public.deny_user() returns trigger language plpgsql as $$ begin raise exception 'no fake users here'; end $$;
                   create trigger deny before insert on auth.users for each row execute function public.deny_user();`);
    return db;
  };
  let db = await mk();
  const m = await err(db.exec(SQL));
  assert.match(m || '(통과해 버림)', /자가 시험 실패: 가짜 계정을 만들 수 없어/);
  assert.match(m, /allow_partial/, '허락하는 방법을 알려 준다');
  await db.exec('rollback');
  assert.equal((await sql(db, `select to_regclass('public.szf_mail') is null as g`))[0].g, true, '실패하면 전부 되돌려진다');
  await db.close();
  db = await mk();
  await db.exec(`select set_config('szf.allow_partial', 'on', false)`);
  const r = await db.exec(SQL);
  const last = r[r.length - 1].rows[0];
  assert.match(last.selftest, /no fake users/); assert.equal(last.selftest_full, false, '부분 시험은 한눈에 구별된다');
  await db.close();
  // 프로필만 막혀도(제약·트리거) 마찬가지로 멈춘다
  db = await mkdb({ apply: false });
  await db.exec(`alter table public.profiles add constraint no_szf check (nickname not like 'Szf%')`);
  assert.match(await err(db.exec(SQL)) || '(통과해 버림)', /자가 시험 실패: 가짜 계정/);
  await db.close();
});

/* ================================================================ 2. 순수 함수 */
test('빛 지연표와 목적지→섹터', async () => {
  const db = await mkdb();
  const lag = (a, b) => sql(db, 'select public.szf_lag_seconds($1, $2) v', [a, b]).then(r => r[0].v);
  const want = [10, 120, 600, 1800, 7200, 21600, 21600, 21600];
  for (let d = 0; d < 8; d++) { assert.equal(await lag(1, 1 + d), want[d]); assert.equal(await lag(1 + d, 1), want[d], '대칭'); }
  assert.equal(await lag(null, null), 10); assert.equal(await lag(0, 99), 21600, '범위 밖은 1~8 로 자른다');
  const counts = Array(9).fill(0);
  for (let n = 1; n <= 47; n++) counts[(await sql(db, 'select public.szf_dest_sec($1) s', ['m' + String(n).padStart(2, '0')]))[0].s]++;
  assert.deepEqual(counts.slice(1), [6, 5, 6, 5, 7, 5, 6, 7]);
  for (const bad of ['m00', 'm48', 'M01', 'm1', 'x', '', 'm01 ', "m01'"])
    assert.equal((await sql(db, 'select public.szf_dest_sec($1) s', [bad]))[0].s, null, bad);
  await db.close();
});

/* ================================================================ 3. 권한·시계 */
test('권한: anon 은 열린 세 개만, 표는 아무도 직접 못 읽고, 시계는 클라이언트가 못 건드린다', async () => {
  const db = await mkdb();
  const u = await user(db, 'P');
  await clock(db, T0);
  // anon 허용 3
  assert.equal((await anon(db, 'szf_ping')).uid, null);
  assert.equal((await anon(db, 'szf_world')).secs.length, 8);
  assert.deepEqual((await anon(db, 'szf_dest_view', ['m01'])).beacons, []);
  // anon 거절
  for (const [fn, args] of [['szf_hs_offer', []], ['szf_mail_box', []], ['szf_links', []], ['szf_names', [[]]], ['szf_clear', ['m01', 'clear']],
                            ['szf_pledge', ['commons']], ['szf_key_set', ['A'.repeat(87)]], ['szf_thanks_claim', []], ['szf_season_claim', [1]], ['szf_light', ['m01']]]) {
    await asRole(db, null, 'anon');
    const m = await err(db.query(`select public.${fn}(${args.map((_, i) => '$' + (i + 1)).join(',')})`, args));
    await db.exec('reset role');
    assert.match(m || '', /permission denied/, fn + ' → ' + m);
  }
  // authenticated 도 표·내부 함수는 못 연다
  for (const q of ['select * from public.szf_mail', 'select * from public.szf_clock', 'update public.szf_clock set t = now()',
                   'insert into public.szf_dest(dest) values (\'m01\')', 'select public.szf_now()', 'select public.szf_guard()',
                   'select public.szf_housekeep()', 'select public.szf_blocks_of(gen_random_uuid())']) {
    await asRole(db, u, 'authenticated');
    const m = await err(db.query(q));
    await db.exec('reset role');
    assert.match(m || '', /permission denied/, q + ' → ' + m);
  }
  // GUC 로는 시계를 못 바꾼다
  await asRole(db, u, 'authenticated');
  await db.query(`select set_config('szf.test_now', '2000-01-01T00:00:00Z', false), set_config('szf.now', '2000-01-01', false)`);
  const p = (await db.query('select public.szf_ping() r')).rows[0].r;
  await db.exec('reset role');
  assert.equal(p.day, D0, '시계는 표만 읽는다');
  assert.equal((await sql(db, `select count(*)::int c from pg_policies where tablename like 'szf\\_%'`))[0].c, 0, '정책 없음');
  assert.equal((await sql(db, `select count(*)::int c from pg_class where relname like 'szf\\_%' and relkind='r' and not relrowsecurity`))[0].c, 0, '전부 RLS');
  await db.close();
});

test('쓰기 RPC 는 로그인 없으면 szf:login', async () => {
  const db = await mkdb();
  await clock(db, T0);
  const calls = [['szf_me_sync', [1, 1, 1, []]], ['szf_pledge', ['commons']], ['szf_hs_offer', []], ['szf_hs_accept', ['ABCDEF']],
    ['szf_unlink', [null]], ['szf_mail_send', [null, 'cheer', 0, 0]], ['szf_mail_open', [1]], ['szf_clear', ['m01', 'clear']],
    ['szf_beacon_put', ['m01', 0, 0]], ['szf_beacon_ack', [1]], ['szf_thanks_claim', []], ['szf_season_claim', [1]], ['szf_light', ['m01']],
    ['szf_links', []], ['szf_mail_box', []], ['szf_names', [null]], ['szf_key_set', ['A'.repeat(87)]]];
  for (const [fn, args] of calls) {
    await asRole(db, null, 'authenticated');       // 역할은 authenticated 인데 sub 가 없는 경우
    const ph = args.map((_, i) => '$' + (i + 1)).join(',');
    const m = await err(db.query(`select public.${fn}(${ph})`, args));
    await db.exec('reset role');
    assert.equal(m, 'szf:login', fn);
  }
  await db.close();
});

/* ================================================================ 4. 내 정보·연합 */
test('me_sync: 범위로 자르고, 섹터는 줄지 않고, 중계기는 걸러 낸다', async () => {
  const db = await mkdb();
  await clock(db, T0);
  const u = await user(db, 'S');
  let r = await rpc(db, u, 'szf_me_sync', [999, 0, -5, ['m47', 'm01', 'm01', 'm99', 'x', "m01'", 'm10']]);
  assert.deepEqual({ p: r.pilot, s: r.sec, st: r.stars, rel: r.relays }, { p: 63, s: 1, st: 0, rel: ['m01', 'm10', 'm47'] });
  r = await rpc(db, u, 'szf_me_sync', [-3, 99, 500, null]);
  assert.deepEqual({ p: r.pilot, s: r.sec, st: r.stars, rel: r.relays }, { p: 0, s: 8, st: 141, rel: [] });
  r = await rpc(db, u, 'szf_me_sync', [2, 3, 9, []]);
  assert.equal(r.sec, 8, '섹터는 가장 멀리 연 곳 — 줄지 않는다');
  assert.equal(r.uid, u);
  await db.close();
});

test('pledge: 첫 서약은 언제든, 첫 변경은 무료·바로(주말이면 월요일부터), 그 뒤는 시즌당 1회 + 월요일부터', async () => {
  const db = await mkdb();
  const u = await user(db, 'Pl');
  const mon = iso(new Date(seasonStart(S0).getTime() + 10 * 3600000));      // 시즌 첫 월요일 10:00
  await clock(db, mon);
  assert.equal(await tryErr(db, u, 'szf_pledge', ['federation']), 'szf:bad_arg');
  assert.equal(await tryErr(db, u, 'szf_pledge', [null]), 'szf:bad_arg');
  let r = await rpc(db, u, 'szf_pledge', ['commons']);
  assert.deepEqual([r.ok, r.bloc, r.next, r.eff_week, r.changed, r.bloc_changed_season], [true, 'commons', null, null, false, null], '첫 서약');
  r = await rpc(db, u, 'szf_pledge', ['commons']);
  assert.deepEqual([r.ok, r.changed, r.bloc_changed_season], [true, false, null], '같은 연합은 변경이 아니다');
  r = await rpc(db, u, 'szf_pledge', ['league']);
  assert.deepEqual([r.ok, r.bloc, r.next, r.changed, r.bloc_changed_season], [true, 'league', null, true, S0], '주중 첫 변경은 바로');
  r = await rpc(db, u, 'szf_pledge', ['choir']);
  assert.deepEqual([r.ok, r.error, r.locked, r.unlock_week], [false, 'bloc_locked', true, (S0 + 1) * 4], '같은 시즌의 둘째 변경은 잠김 + 풀리는 주');
  assert.equal((await rpc(db, u, 'szf_pledge', ['league'])).ok, true, '같은 연합은 잠겨 있어도 통과');
  assert.equal((await sql(db, 'select public.szf_bloc_of($1) b', [u]))[0].b, 'league');
  // 다음 시즌 수요일: 변경은 다음 월요일부터
  const wed = new Date(seasonStart(S0 + 1).getTime() + 2 * 86400000 + 10 * 3600000);
  await clock(db, iso(wed));
  const wk = weekOfDay(dayOf(iso(wed)));
  r = await rpc(db, u, 'szf_pledge', ['choir']);
  assert.deepEqual([r.ok, r.bloc, r.next, r.eff_week, r.changed, r.bloc_changed_season], [true, 'league', 'choir', wk + 1, true, S0 + 1], '둘째 변경은 월요일부터');
  assert.equal((await rpc(db, u, 'szf_me_sync', [0, 1, 0, []])).bloc, 'league', 'me_sync 도 지금 연합을 준다');
  assert.equal((await rpc(db, u, 'szf_pledge', ['choir'])).changed, false, '예약한 변경을 다시 눌러도 그대로');
  assert.equal((await rpc(db, u, 'szf_pledge', ['assembly'])).error, 'bloc_locked', '예약했어도 시즌 안 또 변경은 잠김');
  // 월요일 직전(일요일 23:59:59)까지는 옛 연합, 월요일 00:00:00 부터 새 연합 — 저장 없이 읽을 때 풀린다
  const nextMon = dayStart(KBASE + (wk + 1) * 7);
  await clock(db, iso(new Date(nextMon.getTime() - 1000)));
  assert.equal((await sql(db, 'select public.szf_bloc_of($1) b', [u]))[0].b, 'league');
  await clock(db, iso(nextMon));
  assert.equal((await sql(db, 'select public.szf_bloc_of($1) b', [u]))[0].b, 'choir');
  assert.deepEqual((await rpc(db, u, 'szf_me_sync', [0, 1, 0, []])).bloc, 'choir');
  assert.equal((await sql(db, 'select bloc, bloc_next from public.szf_pilots where uid = $1', [u]))[0].bloc, 'league', '저장은 아직 옛 값(읽을 때 풀림)');
  // 쓰기가 확정한다: 같은 연합 서약은 변경이 아니고 저장도 정리된다
  r = await rpc(db, u, 'szf_pledge', ['choir']);
  assert.deepEqual([r.ok, r.bloc, r.next, r.changed], [true, 'choir', null, false]);
  assert.deepEqual(Object.values((await sql(db, 'select bloc, bloc_next, bloc_eff_week from public.szf_pilots where uid = $1', [u]))[0]), ['choir', null, null]);
  await db.close();
});

test('pledge: 토·일에 한 첫 변경은 무료이지만 월요일부터 · 지금 연합으로 돌아오면 예약만 취소', async () => {
  const db = await mkdb();
  const u = await user(db, 'Wk');
  const base = seasonStart(S0 + 2).getTime();
  const at = (d, h = 10) => iso(new Date(base + d * 86400000 + h * 3600000));
  await clock(db, at(1));
  await rpc(db, u, 'szf_pledge', ['commons']);
  await clock(db, at(5));                                                        // 토요일
  const wk = weekOfDay(dayOf(at(5)));
  let r = await rpc(db, u, 'szf_pledge', ['league']);
  assert.deepEqual([r.bloc, r.next, r.eff_week, r.changed, r.bloc_changed_season], ['commons', 'league', wk + 1, true, S0 + 2], '토요일의 첫 변경도 월요일부터');
  await clock(db, at(6, 23));                                                    // 일요일 밤
  assert.equal((await sql(db, 'select public.szf_bloc_of($1) b', [u]))[0].b, 'commons');
  await clock(db, at(7, 0));
  assert.equal((await sql(db, 'select public.szf_bloc_of($1) b', [u]))[0].b, 'league');
  // 일요일에 한 변경을 월요일 전에 되돌린다
  const v = await user(db, 'Wk2');
  await clock(db, at(8)); await rpc(db, v, 'szf_pledge', ['choir']);
  await clock(db, at(12)); await rpc(db, v, 'szf_pledge', ['assembly']);       // 일요일(7+5)
  assert.equal((await rpc(db, v, 'szf_pledge', ['choir'])).next, null, '지금 연합으로 돌아오면 예약 취소');
  await clock(db, at(14, 1));
  assert.equal((await sql(db, 'select public.szf_bloc_of($1) b', [v]))[0].b, 'choir');
  assert.equal((await rpc(db, v, 'szf_pledge', ['league'])).error, 'bloc_locked', '취소해도 쓴 변경 기회는 돌아오지 않는다');
  await db.close();
});

test('연합: 이미 낸 점수는 낼 때의 연합에 남고, 예약 변경은 읽는 모든 곳(이름·링크·우편함·세계 전선·기여)에서 같은 시각에 바뀐다', async () => {
  const db = await mkdb();
  const [a, b] = [await user(db, 'A'), await user(db, 'B')];
  const mon = seasonStart(S0 + 3).getTime();
  const at = (d, h = 10) => iso(new Date(mon + d * 86400000 + h * 3600000));
  await clock(db, at(0));
  await rpc(db, a, 'szf_pledge', ['commons']); await rpc(db, b, 'szf_pledge', ['league']);
  await linked(db, a, b);
  await rpc(db, a, 'szf_clear', ['m01', 'clear']);                                // 월요일: commons 1점
  await clock(db, at(7));                                                         // 둘째 주 월요일
  await rpc(db, a, 'szf_pledge', ['league']);                                     // 첫 변경 — 바로(주중)
  await clock(db, at(8));
  await rpc(db, a, 'szf_clear', ['m02', 'clear']);                                // league 로 1점
  const rows = await sql(db, 'select bloc, sum(pts)::int p from public.szf_contrib where uid = $1 and day = $2 group by bloc order by bloc', [a, dayOf(at(8))]);
  assert.deepEqual(rows, [{ bloc: 'league', p: 1 }], '그날의 개인별 점수 행에는 새 연합만');
  const t = await sql(db, 'select bloc, sum(pts)::int p from public.szf_tally group by bloc order by bloc');
  assert.deepEqual(t, [{ bloc: 'commons', p: 1 }, { bloc: 'league', p: 1 }], '옛 점수는 옛 연합에 그대로');
  // 예약: b 가 다음 시즌 수요일에 바꾼다(월요일부터)
  await clock(db, at(30));
  await rpc(db, b, 'szf_pledge', ['choir']);                                      // b 는 첫 변경: 목요일이라 바로
  await rpc(db, a, 'szf_me_sync', [0, 1, 0, []]);
  await clock(db, at(30 + 28));                                                   // 한 시즌 뒤 금요일
  const r = await rpc(db, a, 'szf_pledge', ['commons']);                          // a 의 둘째 변경 → 다음 월요일부터
  assert.equal(r.bloc, 'league'); assert.equal(r.next, 'commons');
  const lk = await rpc(db, b, 'szf_links'); assert.equal(lk[0].bloc, 'league');
  assert.equal((await rpc(db, b, 'szf_names', [[a]]))[0].bloc, 'league');
  await rpc(db, a, 'szf_mail_send', [b, 'cheer', 1, 1]);
  const w0 = (await rpc(db, a, 'szf_world')).my.bloc; assert.equal(w0, 'league');
  await clock(db, iso(new Date(dayStart(KBASE + (weekOfDay(dayOf(at(30 + 28))) + 1) * 7).getTime() + 1000)));   // 다음 월요일 00:00:01
  assert.equal((await rpc(db, b, 'szf_links'))[0].bloc, 'commons');
  assert.equal((await rpc(db, b, 'szf_names', [[a]]))[0].bloc, 'commons');
  assert.equal((await rpc(db, a, 'szf_world')).my.bloc, 'commons');
  await rpc(db, a, 'szf_clear', ['m03', 'clear']);
  const t2 = await sql(db, `select bloc from public.szf_contrib where uid = $1 and day = $2`, [a, dayOf(iso(new Date(dayStart(KBASE + (weekOfDay(dayOf(at(30 + 28))) + 1) * 7).getTime() + 1000)))]);
  assert.deepEqual(t2, [{ bloc: 'commons' }], '새 점수는 새 연합으로');
  await db.close();
});

test('시계 한 벌: 통제 시간 자정(14:59:59Z / 15:00:00Z)에 하루가, 월요일 00:00 에 주가, 4주마다 시즌이 바뀌고 하루 한도가 풀린다', async () => {
  const db = await mkdb();
  const u = await user(db, 'Clk');
  const day = async () => (await anon(db, 'szf_ping')).day;
  await clock(db, '2031-03-05T14:59:59Z'); const d1 = await day();
  await clock(db, '2031-03-05T15:00:00Z'); assert.equal(await day(), d1 + 1, '14:59:59Z / 15:00:00Z 는 다른 날');
  assert.equal(d1, dayOf('2031-03-05T14:59:59Z'));
  // 일요일 23:59:59 / 월요일 00:00:00 (통제 시간): 다른 주
  const monDay = KBASE + 7 * 100;                                                 // 어떤 월요일의 날짜 번호
  const monStart = dayStart(monDay).getTime();
  const wk = async () => (await anon(db, 'szf_ping')).week;
  await clock(db, iso(new Date(monStart - 1000))); const w1 = await wk();
  await clock(db, iso(new Date(monStart))); assert.equal(await wk(), w1 + 1, '일요일 23:59:59 와 월요일 00:00:00 은 다른 주');
  assert.equal(w1, 99);
  // 3 → 4 주: 시즌
  const sea = async () => (await anon(db, 'szf_ping')).season;
  await clock(db, iso(new Date(dayStart(KBASE + 28 * 5 - 1).getTime() + 86399000))); const s1 = await sea();
  await clock(db, iso(dayStart(KBASE + 28 * 5))); assert.equal(await sea(), s1 + 1);
  assert.equal(s1, 4); assert.equal(await wk(), 20, '5번째 시즌 첫 주는 20주');
  // 같은 시즌 안 주 3 → 4: 시즌은 3주→4주 경계에서 바뀐다(주 번호로 직접)
  const q = (w) => sql(db, 'select public.szf_kseason($1) s', [w]).then(r => r[0].s);
  assert.deepEqual([await q(3), await q(4), await q(7), await q(8), await q(-1)], [0, 1, 1, 2, -1]);
  // 하루 한도: 포드 3개를 채우고 경계 뒤에 다시 열린다
  const v = await user(db, 'Clk2'); await linked(db, u, v);
  await clock(db, '2031-03-05T14:00:00Z');
  for (let i = 0; i < 3; i++) await rpc(db, u, 'szf_mail_send', [v, 'pod']);
  assert.equal(await tryErr(db, u, 'szf_mail_send', [v, 'pod']), 'szf:pod_limit');
  await clock(db, '2031-03-05T14:59:59Z');
  assert.equal(await tryErr(db, u, 'szf_mail_send', [v, 'pod']), 'szf:pod_limit', '경계 직전까지 막혀 있다');
  await clock(db, '2031-03-05T15:00:00Z');
  assert.equal(typeof (await rpc(db, u, 'szf_mail_send', [v, 'pod'])).id, 'number', '경계가 지나면 하루 한도가 다시 열린다');
  // 같은 사람의 20점 상한·감사·길 밝히기도 같은 날짜 번호를 쓴다
  await rpc(db, u, 'szf_pledge', ['commons']);
  assert.equal((await rpc(db, u, 'szf_clear', ['m01', 'clear'])).pts_today, 1);
  await clock(db, '2031-03-06T14:59:59Z');
  assert.equal((await rpc(db, u, 'szf_clear', ['m01', 'clear'])).pts_added, 0, '같은 날은 멱등');
  await clock(db, '2031-03-06T15:00:00Z');
  assert.equal((await rpc(db, u, 'szf_clear', ['m01', 'clear'])).pts_added, 1, '날이 바뀌면 같은 곳도 1점');
  await db.close();
});

test('ping: now_ms(한도가 쓰는 같은 시계) · susp(멀티 정지) · 날짜·주·시즌', async () => {
  for (const suspended of [false, true]) {
    const db = await mkdb({ suspended });
    const u = await user(db, 'Pg');
    await clock(db, '2031-03-05T12:00:00.250Z');
    const g = await anon(db, 'szf_ping');
    assert.deepEqual([g.v, g.uid, g.now_ms, g.susp, g.day, g.week, g.season], [1, null, Date.parse('2031-03-05T12:00:00.250Z'), false, D0, weekOfDay(D0), S0]);
    let p = await rpc(db, u, 'szf_ping');
    assert.equal(p.susp, false); assert.equal(p.uid, u);
    if (suspended) {
      await db.query('insert into public.test_susp values ($1)', [u]);
      p = await rpc(db, u, 'szf_ping');
      assert.equal(p.susp, true, '멀티 정지 계정은 susp');
      assert.equal((await anon(db, 'szf_ping')).susp, false, '손님은 항상 false');
    }
    await db.close();
  }
});

/* ================================================================ 5. 링크(악수) */
test('악수: 양방향·자기 자신·만료·재사용·코드 모양·새 코드가 옛 코드를 무효화', async () => {
  const db = await mkdb();
  await clock(db, T0);
  const [a, b, c] = [await user(db, 'A'), await user(db, 'B'), await user(db, 'C')];
  const o = await rpc(db, a, 'szf_hs_offer');
  assert.match(o.code, /^[A-HJ-KM-NP-Z2-9]{8}$/);
  assert.equal(Date.parse(o.expires_at), Date.parse(T0) + 600000, '10분');
  assert.equal(await tryErr(db, a, 'szf_hs_accept', [o.code]), 'szf:hs_self');
  assert.equal((await sql(db, 'select used_at from public.szf_hs where code = $1', [o.code]))[0].used_at, null, '자기 자신은 코드를 쓰지 않는다');
  for (const bad of ['', 'abc', 'ABCDEFGHI', 'ABCDEF', 'AAAAAAA0', '1O0I1L1O', null, '        ']) assert.ok(hsBad(await rpc(db, b, 'szf_hs_accept', [bad])), String(bad));
  assert.ok(hsBad(await rpc(db, b, 'szf_hs_accept', ['ZZZZZZZZ'])));
  const acc = await rpc(db, b, 'szf_hs_accept', ['  ' + o.code.toLowerCase() + ' ']);
  assert.equal(acc.uid, a); assert.match(acc.nickname, /^A\d+$/); assert.equal(acc.ok, true);
  assert.ok(hsBad(await rpc(db, c, 'szf_hs_accept', [o.code])), '한 번만');
  // 양쪽에서 보인다
  assert.deepEqual((await rpc(db, a, 'szf_links')).map(x => x.uid), [b]);
  assert.deepEqual((await rpc(db, b, 'szf_links')).map(x => x.uid), [a]);
  // 반대 방향 악수는 이미 있는 링크 — 오류 없이 멱등
  const o2 = await rpc(db, b, 'szf_hs_offer');
  assert.equal((await rpc(db, a, 'szf_hs_accept', [o2.code])).uid, b);
  assert.equal((await sql(db, 'select count(*)::int c from public.szf_links'))[0].c, 1);
  // 새 코드는 옛 코드를 무효화
  const o3 = await rpc(db, c, 'szf_hs_offer'); const o4 = await rpc(db, c, 'szf_hs_offer');
  assert.notEqual(o3.code, o4.code);
  assert.ok(hsBad(await rpc(db, a, 'szf_hs_accept', [o3.code])));
  // 만료: 정확히 10분이면 끝
  await advance(db, T0, 599); assert.equal((await rpc(db, a, 'szf_hs_accept', [o4.code])).uid, c);
  const o5 = await rpc(db, b, 'szf_hs_offer');   // b-a 링크는 이미 있으니 c 와 새로
  await advance(db, T0, 599 + 600);
  assert.ok(hsBad(await rpc(db, c, 'szf_hs_accept', [o5.code])), '10분 뒤');
  await db.close();
});

test('링크 한도 60: 제안·수락 양쪽에서', async () => {
  const db = await mkdb();
  await clock(db, T0);
  const [a, b, c] = [await user(db, 'A'), await user(db, 'B'), await user(db, 'C')];
  await fillLinks(db, a, 59);
  assert.equal(typeof (await rpc(db, a, 'szf_hs_offer')).code, 'string', '59개면 제안 가능');
  await linked(db, a, b);                                         // 60 번째
  assert.equal((await sql(db, 'select public.szf_link_count($1) n', [a]))[0].n, 60);
  assert.equal(await tryErr(db, a, 'szf_hs_offer'), 'szf:link_full');
  const oc = await rpc(db, c, 'szf_hs_offer');
  assert.equal(await tryErr(db, a, 'szf_hs_accept', [oc.code]), 'szf:link_full', '받는 쪽이 가득');
  // 상대가 가득 찬 경우
  const d = await user(db, 'D');
  const od = await rpc(db, d, 'szf_hs_offer');
  await sql(db, `delete from public.szf_links where a = least($1::uuid,$2::uuid) and b = greatest($1::uuid,$2::uuid)`, [a, b]);
  await rpc(db, a, 'szf_unlink', [b]);                           // 없는 링크 지우기도 오류 아님
  assert.equal((await rpc(db, a, 'szf_hs_accept', [od.code])).uid, d, '59 → 60');
  const e = await user(db, 'E'); const oe = await rpc(db, e, 'szf_hs_offer');
  assert.equal(await tryErr(db, a, 'szf_hs_accept', [oe.code]), 'szf:link_full');
  await db.close();
});

test('unlink: 한쪽이 끊으면 양쪽에서 사라지고, 없는 링크는 조용히 통과', async () => {
  const db = await mkdb();
  await clock(db, T0);
  const [a, b] = [await user(db, 'A'), await user(db, 'B')];
  await linked(db, a, b);
  assert.deepEqual(await rpc(db, b, 'szf_unlink', [a]), { ok: true });
  assert.deepEqual(await rpc(db, a, 'szf_links'), []); assert.deepEqual(await rpc(db, b, 'szf_links'), []);
  assert.deepEqual(await rpc(db, b, 'szf_unlink', [a]), { ok: true });
  assert.deepEqual(await rpc(db, b, 'szf_unlink', [null]), { ok: true });
  await db.close();
});

test('멀티 정지 계정은 악수를 못 한다(is_mp_suspended 가 있을 때)', async () => {
  const db = await mkdb({ suspended: true });
  await clock(db, T0);
  const [a, b] = [await user(db, 'A'), await user(db, 'B')];
  const o = await rpc(db, a, 'szf_hs_offer');
  await db.query('insert into public.test_susp values ($1)', [b]);
  assert.equal(await tryErr(db, b, 'szf_hs_accept', [o.code]), 'szf:suspended');
  assert.equal(await tryErr(db, b, 'szf_hs_offer'), 'szf:suspended');
  await db.query('delete from public.test_susp');
  assert.equal((await rpc(db, b, 'szf_hs_accept', [o.code])).uid, a, '풀리면 다시 된다');
  await db.close();
});

/* ================================================================ 6. 빛 우편 */
test('우편: 지연 시각·도착 전 비공개·보낸 사람 비공개·도착 뒤 열기', async () => {
  const db = await mkdb();
  await clock(db, T0);
  const [a, b, c] = [await user(db, 'A'), await user(db, 'B'), await user(db, 'C')];
  await linked(db, a, b);
  // 둘 다 pilot 행이 없으면 섹터 1 = 지연 10초
  let r = await rpc(db, a, 'szf_mail_send', [b, 'cheer', 5, 2]);
  assert.equal(Date.parse(r.deliver_at), Date.parse(T0) + 10000);
  await rpc(db, a, 'szf_me_sync', [1, 1, 0, []]); await rpc(db, b, 'szf_me_sync', [1, 5, 0, []]);
  r = await rpc(db, a, 'szf_mail_send', [b, 'cheer', 23, 7]);
  assert.equal(Date.parse(r.deliver_at), Date.parse(T0) + 7200000, '섹터 1 → 5 = 2시간');
  const id2 = r.id;
  let box = await rpc(db, b, 'szf_mail_box');
  assert.equal(box.arrived.length, 0);
  assert.equal(box.transit.length, 2);
  for (const t of box.transit) assert.deepEqual(Object.keys(t).sort(), ['deliver_at', 'sec', 'sent_at'], '오는 빛에는 보낸 사람·종류가 없다');
  assert.equal(await tryErr(db, b, 'szf_mail_open', [id2]), 'szf:no_mail', '도착 전에는 못 연다');
  await advance(db, T0, 11);
  box = await rpc(db, b, 'szf_mail_box');
  assert.equal(box.arrived.length, 1); assert.equal(box.transit.length, 1);
  assert.deepEqual(Object.keys(box.arrived[0]).sort(), ['bloc', 'deliver_at', 'emote', 'id', 'kind', 'nickname', 'phrase', 'pilot', 'sent_at', 'uid']);
  assert.equal(box.arrived[0].uid, a); assert.equal(box.arrived[0].phrase, 5); assert.equal(box.arrived[0].emote, 2);
  assert.equal(await tryErr(db, c, 'szf_mail_open', [box.arrived[0].id]), 'szf:no_mail', '남의 우편');
  assert.equal(await tryErr(db, a, 'szf_mail_open', [box.arrived[0].id]), 'szf:no_mail', '보낸 사람도 못 연다');
  const op = await rpc(db, b, 'szf_mail_open', [box.arrived[0].id]);
  assert.deepEqual(op, { kind: 'cheer', reward: { prp: 0, aly: 0, dat: 0 } });
  assert.equal(await tryErr(db, b, 'szf_mail_open', [box.arrived[0].id]), 'szf:opened');
  assert.equal((await rpc(db, b, 'szf_mail_box')).arrived.length, 0);
  // 늦게 도착한 것: 2시간 뒤
  await advance(db, T0, 7201);
  box = await rpc(db, b, 'szf_mail_box');
  assert.equal(box.arrived.length, 1); assert.equal(box.arrived[0].phrase, 23);
  await db.close();
});

test('우편: 인자 검사·링크 필요·자기 자신·쌍당 대기 10통', async () => {
  const db = await mkdb();
  await clock(db, T0);
  const [a, b, c] = [await user(db, 'A'), await user(db, 'B'), await user(db, 'C')];
  await linked(db, a, b);
  for (const args of [[b, 'x', 0, 0], [b, null, 0, 0], [b, 'cheer', 24, 0], [b, 'cheer', -1, 0], [b, 'cheer', 0, 8], [b, 'cheer', 0, -1]])
    assert.equal(await tryErr(db, a, 'szf_mail_send', args), 'szf:bad_arg', JSON.stringify(args));
  assert.equal(await tryErr(db, a, 'szf_mail_send', [c, 'cheer', 0, 0]), 'szf:not_linked');
  assert.equal(await tryErr(db, a, 'szf_mail_send', [a, 'cheer', 0, 0]), 'szf:not_linked');
  assert.equal(await tryErr(db, a, 'szf_mail_send', [null, 'cheer', 0, 0]), 'szf:not_linked');
  assert.equal(await tryErr(db, a, 'szf_mail_send', ['00000000-0000-4000-8000-000000000001', 'cheer', 0, 0]), 'szf:not_linked');
  for (let i = 0; i < 10; i++) await rpc(db, a, 'szf_mail_send', [b, 'cheer', i, 0]);
  assert.equal(await tryErr(db, a, 'szf_mail_send', [b, 'cheer', 0, 0]), 'szf:mail_full');
  await rpc(db, b, 'szf_mail_send', [a, 'cheer', 0, 0]);           // 반대 방향은 따로
  await db.close();
});

test('포드: 보내기 하루 3개, 열기 하루 5개, 다음 날 다시, 내용은 서버가 정한 소량', async () => {
  const db = await mkdb();
  await clock(db, T0);
  const [a, c, b] = [await user(db, 'A'), await user(db, 'C'), await user(db, 'B')];
  await linked(db, a, b); await linked(db, c, b);
  for (let i = 0; i < 3; i++) await rpc(db, a, 'szf_mail_send', [b, 'pod', 0, 0]);
  assert.equal(await tryErr(db, a, 'szf_mail_send', [b, 'pod', 0, 0]), 'szf:pod_limit');
  await rpc(db, a, 'szf_mail_send', [b, 'cheer', 1, 1]);                                 // 응원은 포드 한도와 별개
  for (let i = 0; i < 3; i++) await rpc(db, c, 'szf_mail_send', [b, 'pod', 0, 0]);
  await advance(db, T0, 11);
  const box = await rpc(db, b, 'szf_mail_box');
  const pods = box.arrived.filter(m => m.kind === 'pod');
  assert.equal(pods.length, 6);
  const rewards = [];
  for (const p of pods.slice(0, 5)) rewards.push((await rpc(db, b, 'szf_mail_open', [p.id])).reward);
  for (const w of rewards) {
    assert.deepEqual(Object.keys(w).sort(), ['aly', 'dat', 'prp']);
    assert.ok((w.prp === 8 && w.aly === 0) || (w.prp === 0 && w.aly === 5), JSON.stringify(w));
  }
  assert.equal(await tryErr(db, b, 'szf_mail_open', [pods[5].id]), 'szf:pod_open_limit');
  const cheer = box.arrived.find(m => m.kind === 'cheer');
  assert.equal((await rpc(db, b, 'szf_mail_open', [cheer.id])).kind, 'cheer', '응원은 한도 밖');
  await advance(db, T0, 86400);                                                          // 다음 날
  assert.equal((await rpc(db, b, 'szf_mail_open', [pods[5].id])).kind, 'pod');
  await rpc(db, a, 'szf_mail_send', [b, 'pod', 0, 0]);
  await db.close();
});

test('우편: 14일이 지나면 보이지 않고 청소가 지운다', async () => {
  const db = await mkdb();
  await clock(db, T0);
  const [a, b] = [await user(db, 'A'), await user(db, 'B')];
  await linked(db, a, b);
  const m = await rpc(db, a, 'szf_mail_send', [b, 'cheer', 1, 1]);
  await advance(db, T0, 13 * 86400);
  assert.equal((await rpc(db, b, 'szf_mail_box')).arrived.length, 1);
  await advance(db, T0, 14 * 86400 + 1);
  assert.equal((await rpc(db, b, 'szf_mail_box')).arrived.length, 0, '14일 지나면 숨김');
  assert.equal(await tryErr(db, b, 'szf_mail_open', [m.id]), 'szf:no_mail');
  assert.equal((await sql(db, 'select count(*)::int c from public.szf_mail'))[0].c, 1, '청소 전에는 행이 있다');
  await sql(db, 'select public.szf_housekeep()');
  assert.equal((await sql(db, 'select count(*)::int c from public.szf_mail'))[0].c, 0);
  await db.close();
});

/* ================================================================ 7. 흔적·표지·감사 */
test('목적지: 첫 개척자·다녀간 수·표지 넣기/바꾸기·응답 한 번·감사', async () => {
  const db = await mkdb();
  await clock(db, T0);
  const [a, b, c] = [await user(db, 'A'), await user(db, 'B'), await user(db, 'C')];
  for (const bad of ['m00', 'm48', 'x', '', null, 'm1']) assert.equal(await err(anon(db, 'szf_dest_view', [bad])), 'szf:bad_arg', String(bad));
  let v = await anon(db, 'szf_dest_view', ['m05']);
  assert.deepEqual(v, { clears: 0, first: null, beacons: [] });
  assert.equal(await tryErr(db, a, 'szf_clear', ['m05', 'nope']), 'szf:bad_arg');
  assert.equal(await tryErr(db, a, 'szf_clear', ['m99', 'clear']), 'szf:bad_arg');
  assert.equal(await tryErr(db, a, 'szf_beacon_put', ['m05', 1, 1]), 'szf:not_cleared');
  assert.equal((await rpc(db, a, 'szf_clear', ['m05', 'clear'])).clears, 1);
  await advance(db, T0, 5);
  assert.equal((await rpc(db, b, 'szf_clear', ['m05', 'clear'])).clears, 2);
  assert.equal((await rpc(db, b, 'szf_clear', ['m05', 'clear'])).clears, 2, '같은 사람이 다시 깨도 한 번만 센다');
  v = await anon(db, 'szf_dest_view', ['m05']);
  assert.equal(v.clears, 2); assert.match(v.first.nickname, /^A\d+$/);
  // 범위 검사 — 경계는 통과, 밖은 거절
  for (const bad of [[-1, 0], [12, 0], [0, -1], [0, 40], [null, 1], [1, null]]) assert.equal(await tryErr(db, a, 'szf_beacon_put', ['m05', ...bad]), 'szf:bad_arg', JSON.stringify(bad));
  assert.deepEqual(await rpc(db, a, 'szf_beacon_put', ['m05', 11, 39]), { ok: true });
  assert.deepEqual(await rpc(db, a, 'szf_beacon_put', ['m05', 0, 0]), { ok: true });
  v = await rpc(db, b, 'szf_dest_view', ['m05']);
  assert.equal(v.beacons.length, 1);
  const bc = v.beacons[0];
  assert.deepEqual([bc.tpl, bc.word, bc.acks, bc.mine, bc.acked, bc.linked], [0, 0, 0, false, false, false]);
  assert.equal((await sql(db, `select count(*)::int c from public.szf_beacons where dest = 'm05' and uid = $1`, [a]))[0].c, 1, '목적지당 한 사람 표지 하나');
  assert.deepEqual(Object.keys(bc).sort(), ['acked', 'acks', 'id', 'linked', 'mine', 'nickname', 'tpl', 'word']);
  assert.equal(await tryErr(db, a, 'szf_beacon_ack', [bc.id]), 'szf:self');
  assert.equal(await tryErr(db, b, 'szf_beacon_ack', [999999]), 'szf:no_beacon');
  await rpc(db, b, 'szf_beacon_ack', [bc.id]);
  assert.equal(await tryErr(db, b, 'szf_beacon_ack', [bc.id]), 'szf:acked');
  v = await rpc(db, b, 'szf_dest_view', ['m05']);
  assert.deepEqual([v.beacons[0].acks, v.beacons[0].acked], [1, true]);
  assert.equal((await anon(db, 'szf_dest_view', ['m05'])).beacons[0].acked, false, '손님은 응답 표시가 없다');
  // 같은 글을 다시 넣어도 응답은 그대로, 바꾸면 0 으로
  await rpc(db, a, 'szf_beacon_put', ['m05', 0, 0]);
  assert.equal((await rpc(db, b, 'szf_dest_view', ['m05'])).beacons[0].acks, 1);
  await rpc(db, a, 'szf_beacon_put', ['m05', 2, 3]);
  v = await rpc(db, b, 'szf_dest_view', ['m05']);
  assert.deepEqual([v.beacons[0].tpl, v.beacons[0].word, v.beacons[0].acks, v.beacons[0].acked], [2, 3, 0, false]);
  await rpc(db, b, 'szf_beacon_ack', [v.beacons[0].id]);                // 바뀐 글엔 다시 응답 가능
  // 내 표지는 'mine'
  v = await rpc(db, a, 'szf_dest_view', ['m05']);
  assert.deepEqual(v.beacons.map(x => x.mine), [true]);
  // 감사: 같은 사람의 응답은 글을 바꿔도 감사 1개(옛 글 1 + 새 글 1 이 아니다)
  assert.deepEqual(await rpc(db, a, 'szf_thanks_claim'), { thanks: 1, reward: { prp: 0, aly: 0, dat: 1 } });
  assert.deepEqual(await rpc(db, a, 'szf_thanks_claim'), { thanks: 0, reward: { prp: 0, aly: 0, dat: 0 } });
  assert.deepEqual(await rpc(db, c, 'szf_thanks_claim'), { thanks: 0, reward: { prp: 0, aly: 0, dat: 0 } }, '받을 게 없는 사람');
  await db.close();
});

test('감사: 하루 10개까지만 수령, 남은 건 다음 날', async () => {
  const db = await mkdb();
  await clock(db, T0);
  const a = await user(db, 'A');
  await rpc(db, a, 'szf_clear', ['m02', 'clear']);
  await rpc(db, a, 'szf_beacon_put', ['m02', 4, 4]);
  const bid = (await rpc(db, a, 'szf_dest_view', ['m02'])).beacons[0].id;
  for (let i = 0; i < 12; i++) { const u = await user(db, 'X'); await rpc(db, u, 'szf_beacon_ack', [bid]); }
  assert.equal((await rpc(db, a, 'szf_thanks_claim')).thanks, 10);
  assert.equal((await rpc(db, a, 'szf_thanks_claim')).thanks, 0);
  await advance(db, T0, 86400);
  assert.equal((await rpc(db, a, 'szf_thanks_claim')).thanks, 2);
  await db.close();
});

test('목적지 보기 순서: 링크한 사람 → 응답 많은 순 → 최근 순, 3개 + 내 것', async () => {
  const db = await mkdb();
  await clock(db, T0);
  const viewer = await user(db, 'V'), L = await user(db, 'L');
  await linked(db, viewer, L);
  const xs = [];
  for (let i = 0; i < 5; i++) xs.push(await user(db, 'X' + i));
  const put = async (u, tpl) => { await rpc(db, u, 'szf_clear', ['m05', 'clear']); await rpc(db, u, 'szf_beacon_put', ['m05', tpl, 0]); };
  await put(xs[0], 1); await advance(db, T0, 1);
  await put(xs[1], 2); await advance(db, T0, 2);
  await put(xs[2], 3); await advance(db, T0, 3);
  await put(xs[3], 4); await advance(db, T0, 4);
  await put(L, 9); await advance(db, T0, 5);
  await put(xs[4], 5); await advance(db, T0, 6);
  await put(viewer, 7);
  const acks = { 1: 5, 2: 3, 3: 3, 4: 0, 5: 0, 9: 0 };
  for (const [tpl, n] of Object.entries(acks)) await sql(db, 'update public.szf_beacons set acks = $2 where tpl = $1 and dest = \'m05\'', [+tpl, n]);
  const v = await rpc(db, viewer, 'szf_dest_view', ['m05']);
  assert.deepEqual(v.beacons.map(b => [b.tpl, b.linked, b.mine]), [[9, true, false], [1, false, false], [3, false, false], [7, false, true]],
    '링크(9) → 응답5(1) → 응답3 중 최근(3). 응답3 중 오래된 2·응답0 은 잘림. 내 것(7)은 맨 끝');
  const g = await anon(db, 'szf_dest_view', ['m05']);
  assert.deepEqual(g.beacons.map(b => b.tpl), [1, 3, 2], '손님은 링크가 없다 → 응답 순');
  await db.close();
});

/* ================================================================ 8. 세계 전선 */
test('clear 포인트: 종류별 점수·멱등·하루 20점 상한·연합 없으면 0점', async () => {
  const db = await mkdb();
  await clock(db, T0);
  const a = await user(db, 'A'), n = await user(db, 'N');
  await rpc(db, a, 'szf_pledge', ['commons']);
  let r = await rpc(db, a, 'szf_clear', ['m01', 'clear']);
  assert.deepEqual([r.clears, r.pts_added, r.pts_today], [1, 1, 1]);
  r = await rpc(db, a, 'szf_clear', ['m01', 'clear']);
  assert.deepEqual([r.pts_added, r.pts_today], [0, 1], '같은 날 같은 곳 멱등');
  assert.equal(await tryErr(db, a, 'szf_clear', ['m02', 'daily']), 'szf:not_cleared');
  assert.equal(await tryErr(db, a, 'szf_clear', ['m02', 'war']), 'szf:not_cleared');
  r = await rpc(db, a, 'szf_clear', ['m01', 'daily']);
  assert.deepEqual([r.pts_added, r.pts_today], [2, 3]);
  assert.equal((await rpc(db, a, 'szf_clear', ['m01', 'daily'])).pts_added, 0, '하루 임무는 하루 한 번');
  assert.equal((await rpc(db, a, 'szf_clear', ['m01', 'war'])).pts_added, 3);
  assert.equal((await rpc(db, a, 'szf_clear', ['m01', 'war'])).pts_added, 0, '같은 곳 전선 승리는 하루 한 번');
  // 지금 6점. war 를 다른 목적지로 계속: 3 3 3 3 → 18, 다음은 2 로 잘리고 그 뒤 0
  const got = [];
  for (const d of ['m02', 'm03', 'm04', 'm05', 'm06']) { await rpc(db, a, 'szf_clear', [d, 'clear']); got.push((await rpc(db, a, 'szf_clear', [d, 'war'])).pts_added); }
  assert.deepEqual(got, [3, 3, 3, 1, 0], '6점 + (clear 1 + war 3) 을 반복: 10 · 14 · 18, 다음은 clear 로 19, war 는 20 까지 1점만, 그 뒤 0');
  r = await rpc(db, a, 'szf_clear', ['m06', 'war']);
  assert.equal((await sql(db, 'select pts from public.szf_daily where uid = $1', [a]))[0].pts, 20, '하루 20점 상한');
  assert.equal(r.pts_today, 20);
  // 다음 날에는 다시 쌓인다
  await advance(db, T0, 86400);
  r = await rpc(db, a, 'szf_clear', ['m01', 'clear']);
  assert.deepEqual([r.pts_added, r.pts_today], [1, 1]);
  // 연합 없는 사람: 다녀감은 세되 점수 0, 집계에 안 들어감
  r = await rpc(db, n, 'szf_clear', ['m01', 'clear']);
  assert.deepEqual([r.pts_added, r.pts_today], [0, 0]);
  assert.equal((await sql(db, `select coalesce(sum(people),0)::int p from public.szf_tally where day = $1`, [D0 + 1]))[0].p, 1);
  await db.close();
});

const near = (a, b, eps = 0.0011) => Math.abs(a - b) < eps;
test('세계 전선 점수 = 순위 가중 합(k번째 사람의 점수 ÷ √k), 한 사람은 한 칸에 한 번만 센다, 동점이면 주인 없음', async () => {
  const db = await mkdb();
  await clock(db, T0);
  const mk = async (name, bloc) => { const u = await user(db, name); await rpc(db, u, 'szf_pledge', [bloc]); return u; };
  // 섹터 1: commons 3명이 1점씩 = 1 + 1/√2 + 1/√3 = 2.284 / league 1명이 clear+daily 3점 = 3 → league
  const c = [await mk('C1', 'commons'), await mk('C2', 'commons'), await mk('C3', 'commons')];
  for (const u of c) await rpc(db, u, 'szf_clear', ['m01', 'clear']);
  const l = await mk('L1', 'league');
  await rpc(db, l, 'szf_clear', ['m01', 'clear']); await rpc(db, l, 'szf_clear', ['m01', 'daily']);
  let w = await anon(db, 'szf_world');
  assert.ok(near(w.secs[0].blocs.commons.score, 2.284), String(w.secs[0].blocs.commons.score));
  assert.equal(w.secs[0].blocs.commons.people, 3); assert.equal(w.secs[0].blocs.league.score, 3);
  assert.equal(w.secs[0].owner, 'league');
  // C1 이 같은 섹터의 다른 목적지도 깨면 C1 의 점수가 2 로 올라 순위가 바뀐다(사람 수는 그대로): 2 + 1/√2 + 1/√3 = 3.284
  await rpc(db, c[0], 'szf_clear', ['m02', 'clear']);
  w = await anon(db, 'szf_world');
  const s1 = w.secs[0];
  assert.equal(s1.blocs.commons.people, 3); assert.equal(s1.blocs.league.people, 1);
  assert.ok(near(s1.blocs.commons.score, 3.284), String(s1.blocs.commons.score)); assert.equal(s1.blocs.league.score, 3);
  assert.equal(s1.owner, 'commons');
  assert.equal(s1.blocs.assembly.score, 0); assert.equal(s1.blocs.choir.people, 0);
  // 섹터 2: 정확히 동점 — commons 1명 6점 vs league 1명 6점 → 주인 없음. 한 점 더 → 주인이 생긴다
  const c1 = await mk('D0', 'commons'), l2 = await mk('LL', 'league');
  for (const k of ['clear', 'daily', 'war']) { await rpc(db, c1, 'szf_clear', ['m07', k]); await rpc(db, l2, 'szf_clear', ['m07', k]); }
  w = await anon(db, 'szf_world');
  assert.deepEqual([w.secs[1].blocs.commons.score, w.secs[1].blocs.league.score, w.secs[1].owner], [6, 6, null]);
  assert.equal(w.secs[2].owner, null, '아무도 안 한 섹터');
  await rpc(db, c1, 'szf_clear', ['m08', 'clear']);
  w = await anon(db, 'szf_world');
  assert.deepEqual([w.secs[1].blocs.commons.score, w.secs[1].blocs.commons.people, w.secs[1].owner], [7, 1, 'commons']);
  // 집계 행은 칸마다 하나, 개인 값은 칸×사람
  assert.equal((await sql(db, `select count(*)::int c from public.szf_contrib where sec = 1 and bloc = 'commons'`))[0].c, 3);
  await db.close();
});

test('세계 전선 [봉쇄]: 1점만 내는 사람이 합류해도 연합 점수는 내려가지 않는다 · 부계정으로 남의 연합을 깎을 수 없다', async () => {
  const db = await mkdb();
  await clock(db, T0);
  const mk = async (name, bloc) => { const u = await user(db, name); await rpc(db, u, 'szf_pledge', [bloc]); return u; };
  const sc = async bloc => (await anon(db, 'szf_world')).secs[0].blocs[bloc];
  // (11) 4명이 3점씩 = 3·(1 + 1/√2 + 1/√3 + 1/2) = 8.353. 5번째가 1점 → 오르기만 한다(예전 식은 17/√5 처럼 내려갔다)
  const four = []; for (let i = 0; i < 4; i++) { const u = await mk('F' + i, 'commons'); await rpc(db, u, 'szf_clear', ['m01', 'clear']); await rpc(db, u, 'szf_clear', ['m01', 'daily']); four.push(u); }
  const before = (await sc('commons')).score;
  assert.ok(near(before, 8.353, 0.002), String(before));
  const fifth = await mk('F5', 'commons'); await rpc(db, fifth, 'szf_clear', ['m01', 'clear']);
  const after = await sc('commons');
  assert.ok(after.score > before && after.people === 5 && near(after.score, 8.353 + 1 / Math.sqrt(5), 0.003), JSON.stringify(after));
  // (4) 진짜 한 명(20점)이 있는 league vs commons 10점. league 에 부계정 17개가 1점씩 합류해도 league 점수는 내려가지 않고 주인도 안 바뀐다
  const db2 = await mkdb();
  await clock(db2, T0);
  const mk2 = async (name, bloc) => { const u = await user(db2, name); await rpc(db2, u, 'szf_pledge', [bloc]); return u; };
  const real = await mk2('Real', 'league'); const rival = await mk2('Rival', 'commons');
  for (const d of ['m01', 'm02', 'm03', 'm04', 'm05', 'm06']) { await rpc(db2, real, 'szf_clear', [d, 'clear']); await rpc(db2, real, 'szf_clear', [d, 'war']); }
  await rpc(db2, real, 'szf_clear', ['m01', 'daily']);
  for (const d of ['m01', 'm02', 'm03']) await rpc(db2, rival, 'szf_clear', [d, 'clear']);
  await rpc(db2, rival, 'szf_clear', ['m01', 'war']); await rpc(db2, rival, 'szf_clear', ['m01', 'daily']);
  let w = await anon(db2, 'szf_world');
  const lg0 = w.secs[0].blocs.league.score, cm0 = w.secs[0].blocs.commons.score;
  assert.ok(lg0 > cm0 && w.secs[0].owner === 'league', JSON.stringify([lg0, cm0]));
  let last = lg0;
  for (let i = 0; i < 17; i++) {
    const sy = await mk2('Sy' + i, 'league'); await rpc(db2, sy, 'szf_clear', ['m01', 'clear']);
    const now = (await anon(db2, 'szf_world')).secs[0].blocs.league.score;
    assert.ok(now >= last, `부계정 ${i} 가 합류해도 내려가지 않는다 (${last} → ${now})`); last = now;
  }
  w = await anon(db2, 'szf_world');
  assert.equal(w.secs[0].owner, 'league'); assert.equal(w.secs[0].blocs.commons.score, cm0, '남의 연합 점수는 건드릴 수 없다');
  await db2.close(); await db.close();
});

test('세계 전선 지연: 가까운 섹터는 오늘, 먼 섹터는 어제 소식', async () => {
  const db = await mkdb();
  const start = seasonStart(S0 + 3);
  const yday = iso(new Date(start.getTime() + 12 * 3600000));          // 시즌 중 하루
  const today = new Date(start.getTime() + 86400000);
  const mk = async (name, bloc, sec) => { const u = await user(db, name); await rpc(db, u, 'szf_me_sync', [0, sec, 0, []]); await rpc(db, u, 'szf_pledge', [bloc]); return u; };
  const y8 = await mk('Y8', 'choir', 8), y2 = await mk('Y2', 'choir', 2);
  const t8 = await mk('T8', 'league', 8), t2 = await mk('T2', 'league', 2);
  await clock(db, yday);
  await rpc(db, y8, 'szf_clear', ['m41', 'clear']); await rpc(db, y2, 'szf_clear', ['m07', 'clear']);
  await clock(db, iso(new Date(today.getTime() + 600000)));             // 오늘 00:10
  await rpc(db, t8, 'szf_clear', ['m41', 'clear']); await rpc(db, t2, 'szf_clear', ['m07', 'clear']);
  await clock(db, iso(new Date(today.getTime() + 1800000)));            // 오늘 00:30
  const at = async (who) => (who ? rpc(db, who, 'szf_world') : anon(db, 'szf_world'));
  let w = await at(null);                                                // 손님 = 섹터 1: 섹터 4 까지(30분) 신선
  const dToday = dayOf(iso(today));
  assert.deepEqual(w.secs.map(s => s.fresh), [true, true, true, true, false, false, false, false]);
  assert.equal(w.secs[1].day, dToday); assert.equal(w.secs[1].owner, 'league', '섹터 2 는 오늘 것');
  assert.equal(w.secs[7].day, dToday - 1); assert.equal(w.secs[7].owner, 'choir', '섹터 8 은 어제 것');
  assert.equal(w.secs[7].blocs.league.people, 0, '오늘 먼 곳의 일은 아직 모른다');
  // 섹터 8 사람은 반대로
  w = await at(t8);
  assert.deepEqual(w.secs.map(s => s.fresh), [false, false, false, false, true, true, true, true], '섹터 8 사람은 섹터 5(3칸, 30분)까지');
  assert.equal(w.secs[7].owner, 'league'); assert.equal(w.secs[1].owner, 'choir');
  assert.equal(w.my.bloc, 'league');
  // 경계: 6시간 = 섹터 1 → 8 이 딱 신선해지는 순간
  await clock(db, iso(new Date(today.getTime() + 21599000)));
  assert.equal((await at(null)).secs[7].fresh, false);
  await clock(db, iso(new Date(today.getTime() + 21600000)));
  w = await at(null);
  assert.equal(w.secs[7].fresh, true); assert.equal(w.secs[7].owner, 'league');
  await db.close();
});

test('세계 전선: 날짜·시즌 번호·남은 날', async () => {
  const db = await mkdb();
  const st = seasonStart(S0 + 5);
  await clock(db, iso(new Date(st.getTime() + 5 * 3600000)));
  let w = await anon(db, 'szf_world');
  assert.deepEqual([w.season, w.days_left, w.day], [S0 + 5, 28, dayOf(iso(st))]);
  assert.equal((await anon(db, 'szf_ping')).season, S0 + 5);
  await clock(db, iso(new Date(st.getTime() + 27 * 86400000 + 86399000)));
  w = await anon(db, 'szf_world');
  assert.deepEqual([w.season, w.days_left], [S0 + 5, 1]);
  await clock(db, iso(new Date(st.getTime() + 28 * 86400000)));
  w = await anon(db, 'szf_world');
  assert.deepEqual([w.season, w.days_left], [S0 + 6, 28]);
  await db.close();
});

/* ================================================================ 9. 시즌 */
test('시즌 마감: 가장 많은 칸을 가진 연합 우승 · 우승 연합 기여자 3개 · 나머지 1개 · 중복·미참가 거절', async () => {
  const db = await mkdb();
  const S = S0 + 10, st = seasonStart(S).getTime();
  const at = (d, h = 12) => iso(new Date(st + d * 86400000 + h * 3600000));
  const mk = async (name, bloc) => { const u = await user(db, name); await rpc(db, u, 'szf_pledge', [bloc]); return u; };
  const A = await mk('A', 'commons'), B = await mk('B', 'league'), C = await mk('C', 'league'), D = await mk('D', 'commons'), E = await user(db, 'E');
  await clock(db, at(0)); await rpc(db, A, 'szf_clear', ['m01', 'clear']);               // commons 칸 1
  await clock(db, at(1)); await rpc(db, A, 'szf_clear', ['m12', 'clear']);               // commons 칸 2
  await rpc(db, B, 'szf_clear', ['m18', 'clear']);                                        // league 칸 1
  await clock(db, at(2)); await rpc(db, C, 'szf_clear', ['m23', 'clear']); await rpc(db, D, 'szf_clear', ['m23', 'clear']);   // 동점 칸 — 아무도 못 가짐
  // 진행 중: held 는 어제까지만(오늘 것은 먼 곳 정보가 새므로 세지 않는다)
  await clock(db, at(3));
  let w = await rpc(db, A, 'szf_world');
  assert.deepEqual(w.held, { commons: 2, league: 1, assembly: 0, choir: 0 });
  await rpc(db, D, 'szf_clear', ['m24', 'clear']);                                        // 오늘 새 칸
  assert.deepEqual((await rpc(db, A, 'szf_world')).held, { commons: 2, league: 1, assembly: 0, choir: 0 }, '오늘 칸은 아직');
  assert.equal(await tryErr(db, A, 'szf_season_claim', [S]), 'szf:not_closed', '진행 중');
  assert.equal(await tryErr(db, A, 'szf_season_claim', [S + 1]), 'szf:not_closed', '미래');
  assert.equal(await tryErr(db, A, 'szf_season_claim', [-1]), 'szf:bad_arg');
  assert.equal(await tryErr(db, A, 'szf_season_claim', [null]), 'szf:bad_arg');
  // 시즌 끝난 뒤 — 아무 손님의 world 호출이 지연 마감을 한다
  await clock(db, at(28, 1));
  w = await anon(db, 'szf_world');
  assert.deepEqual([w.prev.season, w.prev.winner, w.prev.can_claim], [S, 'commons', false]);
  assert.equal((await sql(db, 'select count(*)::int c from public.szf_season where season = $1', [S]))[0].c, 1);
  assert.equal((await rpc(db, A, 'szf_world')).prev.can_claim, true);
  assert.equal((await rpc(db, E, 'szf_world')).prev.can_claim, false, '참가 안 한 사람');
  assert.deepEqual(await rpc(db, A, 'szf_season_claim', [S]), { pods: 3, won: true, winner: 'commons', reward: { prp: 24, aly: 0, dat: 0 } });
  assert.equal(await tryErr(db, A, 'szf_season_claim', [S]), 'szf:claimed');
  assert.equal((await rpc(db, A, 'szf_world')).prev.can_claim, false);
  assert.equal((await rpc(db, D, 'szf_season_claim', [S])).pods, 3, '동점 칸에만 기여해도 우승 연합 기여자');
  assert.equal((await rpc(db, B, 'szf_season_claim', [S])).pods, 1);
  const rc = await rpc(db, C, 'szf_season_claim', [S]);
  assert.deepEqual([rc.pods, rc.won], [1, false]);
  assert.equal(await tryErr(db, E, 'szf_season_claim', [S]), 'szf:no_part');
  assert.equal((await sql(db, 'select count(*)::int c from public.szf_season where season = $1', [S]))[0].c, 1, '마감은 한 번만');
  await db.close();
});

test('시즌 마감: 칸 수가 같으면 우승 없음 — 모두 참가 포드 1개', async () => {
  const db = await mkdb();
  const S = S0 + 20, st = seasonStart(S).getTime();
  const at = (d, h = 12) => iso(new Date(st + d * 86400000 + h * 3600000));
  const A = await user(db, 'A'), B = await user(db, 'B');
  await rpc(db, A, 'szf_pledge', ['commons']); await rpc(db, B, 'szf_pledge', ['league']);
  await clock(db, at(0)); await rpc(db, A, 'szf_clear', ['m01', 'clear']);
  await clock(db, at(1)); await rpc(db, B, 'szf_clear', ['m01', 'clear']);
  await clock(db, at(30));
  const a = await rpc(db, A, 'szf_season_claim', [S]);
  assert.deepEqual([a.pods, a.won, a.winner], [1, false, null]);
  assert.equal((await rpc(db, B, 'szf_season_claim', [S])).pods, 1);
  await db.close();
});

test('시즌 마감: 아무도 안 한 시즌도 한 번만 마감되고 참가자가 없다', async () => {
  const db = await mkdb();
  const S = S0 + 30, st = seasonStart(S).getTime();
  const A = await user(db, 'A');
  await clock(db, iso(new Date(st + 29 * 86400000)));
  await anon(db, 'szf_world'); await anon(db, 'szf_world');
  const r = await sql(db, 'select winner_bloc from public.szf_season where season = $1', [S]);
  assert.deepEqual(r, [{ winner_bloc: null }]);
  assert.equal(await tryErr(db, A, 'szf_season_claim', [S]), 'szf:no_part');
  await db.close();
});

/* ================================================================ 10. 차단 · 정지 */
test('차단: 맺을 수 없고, 보내기·악수는 방향별 오류, 표지·우편이 서로 숨는다', async () => {
  const db = await mkdb({ friendships: true });
  await clock(db, T0);
  const [a, b, c] = [await user(db, 'A'), await user(db, 'B'), await user(db, 'C')];
  await linked(db, a, b); await linked(db, a, c);
  await rpc(db, a, 'szf_clear', ['m05', 'clear']); await rpc(db, a, 'szf_beacon_put', ['m05', 1, 1]);
  await rpc(db, b, 'szf_clear', ['m05', 'clear']); await rpc(db, b, 'szf_beacon_put', ['m05', 2, 2]);
  await rpc(db, b, 'szf_mail_send', [a, 'cheer', 1, 1]);
  await advance(db, T0, 11);
  assert.equal((await rpc(db, a, 'szf_mail_box')).arrived.length, 1);
  await block(db, a, b);                                         // A 가 B 를 차단
  // 링크는 양쪽에서 가려진다(다른 링크는 그대로)
  assert.deepEqual((await rpc(db, a, 'szf_links')).map(x => x.uid), [c]);
  assert.deepEqual(await rpc(db, b, 'szf_links'), []);
  // 우편: 차단한 쪽에는 blocked, 당한 쪽에는 차단이 드러나지 않는 not_linked
  assert.equal(await tryErr(db, a, 'szf_mail_send', [b, 'cheer', 0, 0]), 'szf:blocked');
  assert.equal(await tryErr(db, b, 'szf_mail_send', [a, 'cheer', 0, 0]), 'szf:not_linked');
  assert.equal((await rpc(db, a, 'szf_mail_box')).arrived.length, 0, '차단한 사람의 우편함에서 B 의 우편이 사라진다');
  // 표지
  const va = await rpc(db, a, 'szf_dest_view', ['m05']);
  assert.deepEqual(va.beacons.map(x => x.mine), [true], 'A 에게 B 의 표지가 안 보인다');
  const vb = await rpc(db, b, 'szf_dest_view', ['m05']);
  assert.deepEqual(vb.beacons.map(x => x.mine), [true], 'B 에게도 A 의 표지가 안 보인다');
  assert.equal(await tryErr(db, a, 'szf_beacon_ack', [(await sql(db, `select id from public.szf_beacons where uid = $1`, [b]))[0].id]), 'szf:no_beacon');
  // 악수: 새 코드
  const ob = await rpc(db, b, 'szf_hs_offer');
  assert.equal(await tryErr(db, a, 'szf_hs_accept', [ob.code]), 'szf:blocked', '내가 차단한 사람의 코드');
  const oa = await rpc(db, a, 'szf_hs_offer');
  assert.ok(hsBad(await rpc(db, b, 'szf_hs_accept', [oa.code])), '나를 차단한 사람의 코드는 없는 코드처럼');
  assert.equal((await sql(db, 'select count(*)::int c from public.szf_links'))[0].c, 1, '악수 제안 때 차단된 링크 행은 청소된다(A-C 만 남음)');
  // 차단을 풀면(행 삭제) 다시 맺을 수 있다
  await sql(db, 'delete from public.friendships');
  assert.equal((await rpc(db, b, 'szf_hs_accept', [oa.code])).uid, a);
  assert.equal((await rpc(db, a, 'szf_mail_box')).arrived.length, 0, '차단하는 순간 대기 우편이 지워졌으니 풀어도 되살아나지 않는다');
  await db.close();
});

test('차단된 링크는 한도 60 에서 빠진다(악수 때 청소)', async () => {
  const db = await mkdb({ friendships: true });
  await clock(db, T0);
  const a = await user(db, 'A'), b = await user(db, 'B');
  await fillLinks(db, a, 59);
  await linked(db, a, b);                                         // 60
  assert.equal(await tryErr(db, a, 'szf_hs_offer'), 'szf:link_full');
  await block(db, a, b);
  assert.equal(typeof (await rpc(db, a, 'szf_hs_offer')).code, 'string', '차단된 링크는 세지 않는다');
  assert.equal((await sql(db, 'select count(*)::int c from public.szf_links where a = least($1::uuid,$2::uuid) and b = greatest($1::uuid,$2::uuid)', [a, b]))[0].c, 0);
  await db.close();
});

test('정지 계정: 모든 쓰기 szf:forbidden, 남의 화면에서 사라진다', async () => {
  const db = await mkdb({ friendships: true });
  await clock(db, T0);
  const [a, bad, c] = [await user(db, 'A'), await user(db, 'Bad'), await user(db, 'C')];
  await linked(db, a, bad); await linked(db, a, c);
  await rpc(db, bad, 'szf_me_sync', [1, 1, 1, ['m05']]); await rpc(db, bad, 'szf_pledge', ['commons']);
  await rpc(db, bad, 'szf_clear', ['m05', 'clear']); await rpc(db, bad, 'szf_beacon_put', ['m05', 1, 1]);
  await rpc(db, a, 'szf_clear', ['m05', 'clear']); await rpc(db, a, 'szf_beacon_put', ['m05', 2, 2]);
  await rpc(db, bad, 'szf_mail_send', [a, 'cheer', 1, 1]);
  const badBeacon = (await sql(db, 'select id from public.szf_beacons where uid = $1', [bad]))[0].id;
  const hs = await rpc(db, bad, 'szf_hs_offer');
  await advance(db, T0, 11);
  await sql(db, 'update public.profiles set banned_at = now() where id = $1', [bad]);
  const writes = [['szf_me_sync', [1, 1, 1, []]], ['szf_pledge', ['league']], ['szf_hs_offer', []], ['szf_hs_accept', ['ABCDEF']], ['szf_unlink', [a]],
    ['szf_mail_send', [a, 'cheer', 0, 0]], ['szf_mail_open', [1]], ['szf_clear', ['m05', 'clear']], ['szf_beacon_put', ['m05', 1, 1]],
    ['szf_beacon_ack', [1]], ['szf_thanks_claim', []], ['szf_season_claim', [1]], ['szf_light', ['m05']]];
  for (const [fn, args] of writes) assert.equal(await tryErr(db, bad, fn, args), 'szf:forbidden', fn);
  assert.deepEqual((await rpc(db, a, 'szf_links')).map(x => x.uid), [c], '링크 목록에서 사라진다');
  assert.equal((await rpc(db, a, 'szf_mail_box')).arrived.length, 0, '정지된 사람의 우편은 안 보인다');
  const v = await rpc(db, c, 'szf_dest_view', ['m05']);
  assert.deepEqual(v.beacons.map(x => x.tpl), [2], '정지된 사람의 표지는 안 나온다');
  assert.equal(v.first, null, '첫 개척자가 정지 계정이면 이름을 안 보인다');
  assert.equal(await tryErr(db, c, 'szf_beacon_ack', [badBeacon]), 'szf:no_beacon');
  assert.ok(hsBad(await rpc(db, c, 'szf_hs_accept', [hs.code])));
  assert.equal(await tryErr(db, a, 'szf_mail_send', [bad, 'cheer', 0, 0]), 'szf:not_linked');
  assert.deepEqual(await rpc(db, a, 'szf_names', [[bad, c]]), (await rpc(db, a, 'szf_names', [[c]])), '이름 조회에서도 빠진다');
  await db.close();
});

/* ================================================================ 11. 이름·사생활 */
test('names: 공개 열만, 있는 계정만, 32개까지', async () => {
  const db = await mkdb();
  await clock(db, T0);
  const ids = [];
  for (let i = 0; i < 40; i++) ids.push(await user(db, 'N', `update public.profiles set email='leak${i}@example.com', manual_status='offline', role='admin', last_seen_at='2020-01-01' where id='$id'`));
  const asker = ids[0];
  await rpc(db, ids[1], 'szf_me_sync', [4, 3, 8, []]); await rpc(db, ids[1], 'szf_pledge', ['choir']);
  const fake = '00000000-0000-4000-8000-0000000000ff';
  const out = await (async () => { await asRole(db, asker, 'authenticated'); try { return (await db.query('select public.szf_names($1::uuid[]) r', [ids])).rows[0].r; } finally { await db.exec('reset role'); } })();
  assert.equal(out.length, 32);
  assert.ok(out.every(x => ids.includes(x.uid)));
  for (const x of out) assert.deepEqual(Object.keys(x).sort(), ['bloc', 'nickname', 'pilot', 'pk', 'pks', 'stars', 'uid']);
  assert.ok(out.every(x => x.pk === null), '키가 없으면 pk 는 null');
  const one = await rpc(db, asker, 'szf_names', [[ids[1], fake]]);
  assert.deepEqual(one.map(x => [x.bloc, x.pilot, x.stars]), [['choir', 4, 8]]);
  assert.deepEqual(await (async () => { await asRole(db, asker, 'authenticated'); try { return (await db.query('select public.szf_names($1::uuid[]) r', [[]])).rows[0].r; } finally { await db.exec('reset role'); } })(), []);
  await db.close();
});

test('사생활 훑기: 어떤 RPC 도 비공개 열·활동 시각·접속 여부를 내보내지 않는다', async () => {
  const db = await mkdb({ friendships: true });
  await clock(db, T0);
  const sentinel = `update public.profiles set email='leak$id@example.com', manual_status='offline', role='admin', last_seen_at='2020-01-01T00:00:00Z' where id='$id'`;
  const [a, b, c] = [await user(db, 'A', sentinel), await user(db, 'B', sentinel), await user(db, 'C', sentinel)];
  const outs = [];
  const rec = async (uid, fn, args = []) => { const r = await rpc(db, uid, fn, args); outs.push(r); return r; };
  await rec(a, 'szf_me_sync', [1, 2, 3, ['m01']]); await rec(b, 'szf_me_sync', [2, 4, 3, []]);
  await rec(a, 'szf_pledge', ['commons']); await rec(b, 'szf_pledge', ['league']);
  await rec(a, 'szf_key_set', ['A'.repeat(87)]); await rec(b, 'szf_hs_offer', [a]); await rec(a, 'szf_hs_offer'); await linked(db, a, b);
  await rec(a, 'szf_links'); await rec(b, 'szf_links');
  await rec(a, 'szf_mail_send', [b, 'cheer', 3, 3]); await rec(a, 'szf_mail_send', [b, 'pod', 0, 0]);
  await rec(b, 'szf_mail_box'); await advance(db, T0, 1900);
  const box = await rec(b, 'szf_mail_box');
  await rec(b, 'szf_mail_open', [box.arrived[0].id]);
  await rec(a, 'szf_clear', ['m01', 'clear']); await rec(a, 'szf_clear', ['m01', 'daily']); await rec(a, 'szf_beacon_put', ['m01', 1, 1]);
  await rec(b, 'szf_clear', ['m18', 'clear']);
  await rec(b, 'szf_dest_view', ['m01']); outs.push(await anon(db, 'szf_dest_view', ['m01']));
  await rec(b, 'szf_beacon_ack', [(await rpc(db, b, 'szf_dest_view', ['m01'])).beacons[0].id]);
  await rec(a, 'szf_thanks_claim'); await rec(a, 'szf_light', ['m01']); await rec(b, 'szf_light', ['m01']);
  await rec(a, 'szf_names', [[a, b, c]]); await rec(a, 'szf_world'); outs.push(await anon(db, 'szf_world')); outs.push(await anon(db, 'szf_ping')); await rec(a, 'szf_ping');
  const text = JSON.stringify(outs);
  assert.doesNotMatch(text, /leak|offline|admin|2020-01-01|@example/, '비공개 값이 새지 않는다');
  const keys = keysDeep(outs);
  for (const k of ['email', 'manual_status', 'last_seen_at', 'last_seen', 'updated_at', 'created_at', 'upd', 'role', 'banned_at', 'opened_at', 'online', 'read', 'status', 'avatar_url', 'bio', 'pk_at', 'to_uid', 'key_sets', 'to'])
    assert.ok(!keys.has(k), '키 ' + k + ' 가 나오면 안 된다');
  const ALLOWED = new Set('pks reason thanks_left n v uid day season nickname bloc pilot stars sec relays bloc_changed_season next eff_week now_ms susp week unlock_week locked changed pk ok code expires_at id kind phrase emote sent_at deliver_at arrived transit clears first beacons tpl word acks mine acked linked pts_added pts_today by thanks reward prp aly dat days_left my secs fresh blocs owner score people held prev winner can_claim commons league assembly choir pods won error'.split(' '));
  for (const k of keys) assert.ok(ALLOWED.has(k), '허용 목록에 없는 키: ' + k);
  await db.close();
});

/* ================================================================ 11b. 기기 키 · 지정 악수 · 차단 인식 이름 · 4배 사람 */
test('기기 키: 모양을 보고, 하루 5번까지 바꾸고, 같은 키는 세지 않으며, 이름·링크에 실려 나간다', async () => {
  const db = await mkdb();
  await clock(db, T0);
  const [a, b] = [await user(db, 'K'), await user(db, 'L')];
  const key = c => c.repeat(86) + 'A';
  for (const bad of ['', 'short', key('A') + '!', key('A').slice(1), key('A') + 'AA', key('+'), key('A') + '==', null, ' ' + key('A')])
    assert.equal(await tryErr(db, a, 'szf_key_set', [bad]), 'szf:key_bad', String(bad));
  for (const alias of ['A'.repeat(86) + 'B', 'A'.repeat(86) + 'C', 'A'.repeat(86) + 'D', key('A') + 'Q', key('A') + 'A'])
    assert.equal(await tryErr(db, a, 'szf_key_set', [alias]), 'szf:key_bad', '표준이 아닌 표기: ' + alias.slice(80));
  assert.deepEqual(await rpc(db, a, 'szf_key_set', [key('A')]), { ok: true, n: 1 });
  const z = await user(db, 'Z');
  assert.deepEqual(await rpc(db, z, 'szf_key_set', ['-_' + 'a'.repeat(84) + 'A=']), { ok: true, n: 1 }, '88자(패딩 자리 포함)도 모양은 통과');
  assert.deepEqual(await rpc(db, z, 'szf_key_set', [key('Q') + '=']), { ok: true, n: 2 });
  assert.equal((await sql(db, 'select pk from public.szf_pilots where uid = $1', [a]))[0].pk, key('A'));
  await rpc(db, a, 'szf_key_set', [key('A')]);
  await rpc(db, a, 'szf_key_set', [key('B')]); await rpc(db, a, 'szf_key_set', [key('C')]); await rpc(db, a, 'szf_key_set', [key('D')]); await rpc(db, a, 'szf_key_set', [key('E')]);
  assert.equal((await sql(db, 'select key_sets from public.szf_daily where uid = $1', [a]))[0].key_sets, 5, '바뀐 것만 센다(같은 키 재등록은 안 센다)');
  assert.equal(await tryErr(db, a, 'szf_key_set', [key('F')]), 'szf:key_limit', '하루 6번째 변경');
  assert.deepEqual(await rpc(db, a, 'szf_key_set', [key('E')]), { ok: true, n: 4 }, '지금 키와 같으면 한도가 차 있어도 통과(키는 최대 4개라 A 는 밀려났다)');
  assert.equal((await sql(db, 'select pk from public.szf_pilots where uid = $1', [a]))[0].pk, key('E'));
  await clock(db, '2031-03-05T15:00:00Z');                                         // 통제 시간 자정 — 한도가 다시 열린다
  assert.deepEqual(await rpc(db, a, 'szf_key_set', [key('F')]), { ok: true, n: 4 });
  // 이름·링크는 pk 를 싣는다(없으면 null)
  await linked(db, a, b);
  assert.equal((await rpc(db, b, 'szf_names', [[a, b]])).find(x => x.uid === a).pk, key('F'));
  assert.equal((await rpc(db, b, 'szf_names', [[a, b]])).find(x => x.uid === b).pk, null);
  assert.equal((await rpc(db, b, 'szf_links'))[0].pk, key('F'));
  assert.equal((await rpc(db, a, 'szf_links'))[0].pk, null);
  assert.deepEqual((await rpc(db, a, 'szf_links'))[0].pks, [], '키가 없으면 pks 는 빈 배열');
  assert.deepEqual((await rpc(db, b, 'szf_links'))[0].pks, [key('F'), key('E'), key('D'), key('C')], 'pks = 가장 최근에 쓴 것부터 최대 4개');
  // 쓰기 한도(분당 30회)에도 센다
  await clock(db, '2031-03-06T15:00:00Z');
  const c = await user(db, 'M');
  for (let i = 0; i < 30; i++) await rpc(db, c, 'szf_key_set', [key('X')]);
  assert.equal(await tryErr(db, c, 'szf_key_set', [key('X')]), 'szf:rate', '다른 쓰기처럼 분당 30회');
  await db.close();
});

test('기기 키: 정지된 계정은 szf:forbidden, 키 행은 자기 것만 바뀐다', async () => {
  const db = await mkdb();
  await clock(db, T0);
  const [a, bad] = [await user(db, 'K'), await user(db, 'Bn', `update public.profiles set banned_at = now() where id = '$id'`)];
  assert.equal(await tryErr(db, bad, 'szf_key_set', ['A'.repeat(87)]), 'szf:forbidden');
  await rpc(db, a, 'szf_key_set', ['A'.repeat(87)]);
  assert.equal((await sql(db, 'select count(*)::int c from public.szf_pilots where pk is not null'))[0].c, 1);
  await db.close();
});

test('지정 악수: 지정된 계정만 받고, 다른 계정에게는 틀린 코드와 똑같으며(시도 횟수에 센다), 열린 코드와 함께 산다', async () => {
  const db = await mkdb();
  await clock(db, T0);
  const [a, b, c, d] = [await user(db, 'A'), await user(db, 'B'), await user(db, 'C'), await user(db, 'D')];
  const named = async (uid, to) => { await asRole(db, uid, 'authenticated'); try { return (await db.query('select public.szf_hs_offer(p_to => $1::uuid) r', [to])).rows[0].r; } finally { await db.exec('reset role'); } };
  const open = await rpc(db, a, 'szf_hs_offer');
  const t = await named(a, b);
  assert.match(open.code, /^[A-HJ-KM-NP-Z2-9]{8}$/); assert.match(t.code, /^[A-HJ-KM-NP-Z2-9]{8}$/);
  assert.notEqual(open.code, t.code);
  assert.equal((await sql(db, 'select count(*)::int c from public.szf_hs where uid = $1 and used_at is null', [a]))[0].c, 2, '열린 코드 1 + 지정 코드 1');
  assert.deepEqual(Object.keys(t).sort(), ['code', 'expires_at'], '반환에 대상이 실리지 않는다');
  // 다른 사람(c)이 지정 코드를 받으려 하면 틀린 코드와 같다 — 정상 반환 hs_bad, 링크 없음, 코드는 그대로 살아 있다
  assert.ok(hsBad(await rpc(db, c, 'szf_hs_accept', [t.code])));
  assert.equal((await sql(db, 'select count(*)::int c from public.szf_links'))[0].c, 0);
  assert.equal((await sql(db, 'select n from public.szf_hs_fail where uid = $1', [c]))[0].n, 1, '틀린 시도 횟수에 센다');
  assert.equal((await sql(db, 'select used_at from public.szf_hs where code = $1', [t.code]))[0].used_at, null);
  // 20번 틀리면 szf:rate — 지정 코드로도 맞히기 시도를 늘릴 수 없다
  for (let i = 0; i < 19; i++) assert.ok(hsBad(await rpc(db, c, 'szf_hs_accept', [t.code])));
  assert.equal(await tryErr(db, c, 'szf_hs_accept', [t.code]), 'szf:rate');
  // 지정된 b 는 받는다
  const acc = await rpc(db, b, 'szf_hs_accept', [t.code]);
  assert.deepEqual([acc.ok, acc.uid], [true, a]);
  assert.ok(hsBad(await rpc(db, b, 'szf_hs_accept', [t.code])), '1회용');
  // 열린 코드는 누구나(c 는 한도 때문에 d 로)
  assert.equal((await rpc(db, d, 'szf_hs_accept', [open.code])).uid, a, '지정 악수가 열린 코드를 무효로 만들지 않는다');
  // 같은 대상에게 다시 지정하면 옛 지정 코드만 무효
  const t1 = await named(d, a); const t2 = await named(d, a);
  assert.ok(hsBad(await rpc(db, a, 'szf_hs_accept', [t1.code])), '같은 대상에게 다시 지정하면 옛 코드는 무효');
  assert.equal((await rpc(db, a, 'szf_hs_accept', [t2.code])).ok, true, '이미 링크여도 멱등 성공');
  // 자기 자신·차단·정지
  assert.equal(await err(named(a, a)), 'szf:hs_self');
  const e = await user(db, 'E');
  assert.ok((await named(a, e)).code, '아직 링크하지 않은 사람에게도 코드는 나간다');
  await db.close();
});

test('지정 악수: 코드는 대상의 존재·차단 여부를 드러내지 않고, 지정 코드는 20개까지, 정지·링크 한도는 그대로', async () => {
  const db = await mkdb({ friendships: true, suspended: true });
  await clock(db, T0);
  const [a, b, c] = [await user(db, 'A'), await user(db, 'B'), await user(db, 'C')];
  const named = async (uid, to) => { await asRole(db, uid, 'authenticated'); try { return (await db.query('select public.szf_hs_offer($1::uuid) r', [to])).rows[0].r; } finally { await db.exec('reset role'); } };
  // a 가 b 를 차단했다: 차단당한 b 도 a 에게 지정 코드를 만들 수 있고(차단이 새지 않는다), 차단한 a 는 받으려 하면 안내를 받는다
  await block(db, a, b);
  const t = await named(b, a);
  assert.match(t.code, /^[A-HJ-KM-NP-Z2-9]{8}$/);
  assert.equal(await tryErr(db, a, 'szf_hs_accept', [t.code]), 'szf:blocked', '차단한 쪽은 사실을 안다');
  // 내가 차단한 사람에게는 지정할 수 없다
  assert.equal(await err(named(a, b)), 'szf:blocked');
  // 차단당한 쪽이 차단한 사람의 코드를 받으려 하면 틀린 코드와 똑같다
  const o = await rpc(db, a, 'szf_hs_offer');
  assert.ok(hsBad(await rpc(db, b, 'szf_hs_accept', [o.code])));
  // 없는 계정에게도 같은 모양의 코드(존재가 새지 않는다)
  const ghost = '00000000-0000-4000-8000-0000000000aa';
  assert.match((await named(c, ghost)).code, /^[A-HJ-KM-NP-Z2-9]{8}$/);
  // 지정 코드는 동시에 20개
  const many = [];
  for (let i = 0; i < 22; i++) many.push((await user(db, 'T' + i)));
  const codes = [];
  for (let i = 0; i < 22; i++) { await clock(db, new Date(Date.parse(T0) + i * 1000).toISOString()); codes.push((await named(c, many[i])).code); }
  assert.equal((await sql(db, 'select count(*)::int c from public.szf_hs where uid = $1 and to_uid is not null and used_at is null', [c]))[0].c, 20);
  assert.ok(hsBad(await rpc(db, many[0], 'szf_hs_accept', [codes[0]])), '가장 오래된 지정 코드는 밀려났다');
  assert.equal((await rpc(db, many[21], 'szf_hs_accept', [codes[21]])).uid, c);
  // 멀티 정지 계정은 지정 악수도 못 건넨다
  await db.query('insert into public.test_susp values ($1)', [a]);
  assert.equal(await err(named(a, c)), 'szf:suspended');
  // 링크 한도
  await db.query('delete from public.test_susp');
  await fillLinks(db, b, 60);
  assert.equal(await err(named(b, c)), 'szf:link_full');
  await db.close();
});

test('이름 조회: 서로 차단한 사이는 어느 방향이든 사라지고(손님처럼 보인다), 풀면 돌아온다 · 차단 표가 없는 DB 는 그대로', async () => {
  const db = await mkdb({ friendships: true });
  await clock(db, T0);
  const [a, b, c] = [await user(db, 'A'), await user(db, 'B'), await user(db, 'C')];
  assert.equal((await rpc(db, a, 'szf_names', [[a, b, c]])).length, 3);
  await block(db, a, b);                                                  // a 가 b 를 차단
  assert.deepEqual((await rpc(db, a, 'szf_names', [[a, b, c]])).map(x => x.uid).sort(), [a, c].sort(), '차단한 쪽에서 b 가 안 보인다');
  assert.deepEqual((await rpc(db, b, 'szf_names', [[a, b, c]])).map(x => x.uid).sort(), [b, c].sort(), '차단당한 쪽에서도 a 가 안 보인다');
  assert.equal((await rpc(db, c, 'szf_names', [[a, b, c]])).length, 3, '제3자에게는 그대로');
  await db.query('delete from public.friendships');
  assert.equal((await rpc(db, b, 'szf_names', [[a, b, c]])).length, 3, '풀면 돌아온다');
  await db.query(`insert into public.friendships(user_a, user_b, requester_id, status) values ($1, $2, $3, 'accepted')`, [a < b ? a : b, a < b ? b : a, a]);
  assert.equal((await rpc(db, b, 'szf_names', [[a, b, c]])).length, 3, '친구(차단 아님)는 그대로');
  assert.match(await tryErr(db, null, 'szf_names', [[a]]) || '', /szf:login/, '로그인 없이는 못 부른다');
  await db.close();
  const db2 = await mkdb({ friendships: false });
  await clock(db2, T0);
  const [x, y] = [await user(db2, 'X'), await user(db2, 'Y')];
  assert.equal((await rpc(db2, x, 'szf_names', [[x, y]])).length, 2);
  await db2.close();
});

test('세계 전선 [4배]: 같은 점수를 내는 사람이 4배면 점수는 약 2배(Σ 1/√k)', async () => {
  const db = await mkdb();
  await clock(db, T0);
  const mkMany = async (bloc, n) => {
    const ids = (await sql(db, 'select gen_random_uuid() id from generate_series(1, $1)', [n])).map(r => r.id);
    await sql(db, 'insert into auth.users select unnest($1::uuid[])', [ids]);
    await sql(db, `insert into public.profiles(id, nickname) select u, 'P' || substr(md5(u::text), 1, 10) from unnest($1::uuid[]) u`, [ids]);
    await sql(db, 'insert into public.szf_pilots(uid, bloc) select u, $2 from unnest($1::uuid[]) u', [ids, bloc]);
    for (const u of ids) await rpc(db, u, 'szf_clear', ['m01', 'clear']);
  };
  await mkMany('commons', 16); await mkMany('league', 64);
  const b = (await anon(db, 'szf_world')).secs[0].blocs;
  const H = n => { let h = 0; for (let k = 1; k <= n; k++) h += 1 / Math.sqrt(k); return h; };
  assert.ok(near(b.commons.score, H(16), 0.002) && near(b.league.score, H(64), 0.002), JSON.stringify(b));
  const ratio = b.league.score / b.commons.score;
  assert.ok(ratio > 1.9 && ratio < 2.3, '4배 사람 ≈ 2배 점수: ' + ratio);
  assert.deepEqual([b.commons.people, b.league.people], [16, 64]);
  await db.close();
});

/* ================================================================ 12. 길 밝히기 */
test('길 밝히기: 링크한 사람의 중계기만, 같은 사람은 하루 한 번', async () => {
  const db = await mkdb({ friendships: true });
  await clock(db, T0);
  const [a, b, c, d] = [await user(db, 'A'), await user(db, 'B'), await user(db, 'C'), await user(db, 'D')];
  await linked(db, a, b); await linked(db, a, c);
  await rpc(db, b, 'szf_me_sync', [0, 1, 0, ['m05']]); await rpc(db, c, 'szf_me_sync', [0, 1, 0, ['m05', 'm06']]); await rpc(db, d, 'szf_me_sync', [0, 1, 0, ['m05']]);
  assert.deepEqual((await rpc(db, a, 'szf_light', ['m09'])).by, null, '아무도 그곳에 중계기가 없다');
  const first = (await rpc(db, a, 'szf_light', ['m05'])).by;
  assert.ok([b, c].includes(first.uid) && first.uid !== d, '링크한 사람만(링크 안 한 D 는 제외)');
  const second = (await rpc(db, a, 'szf_light', ['m05'])).by;
  assert.ok(second && second.uid !== first.uid);
  assert.equal((await rpc(db, a, 'szf_light', ['m05'])).by, null, '둘 다 오늘 썼다');
  await advance(db, T0, 86400);
  assert.ok((await rpc(db, a, 'szf_light', ['m05'])).by, '다음 날 다시');
  await block(db, a, b); await block(db, a, c);
  await advance(db, T0, 2 * 86400);
  assert.equal((await rpc(db, a, 'szf_light', ['m05'])).by, null, '차단된 사람은 제외');
  assert.equal(await tryErr(db, a, 'szf_light', ['zz']), 'szf:bad_arg');
  await db.close();
});

/* ================================================================ 13. 한도·청소 */
test('분당 30회 쓰기 한도: 31번째는 szf:rate, 다음 분에 풀린다, 사람마다 따로', async () => {
  const db = await mkdb();
  await clock(db, T0);
  const [a, b] = [await user(db, 'A'), await user(db, 'B')];
  for (let i = 0; i < 30; i++) await rpc(db, a, 'szf_unlink', [b]);
  assert.equal(await tryErr(db, a, 'szf_unlink', [b]), 'szf:rate');
  assert.equal(await tryErr(db, a, 'szf_me_sync', [0, 1, 0, []]), 'szf:rate', '모든 쓰기가 같은 주머니');
  await rpc(db, b, 'szf_unlink', [a]);
  assert.equal((await rpc(db, a, 'szf_links')).length, 0, '읽기는 한도 밖');
  await advance(db, T0, 60);
  await rpc(db, a, 'szf_unlink', [b]);
  await db.close();
});

test('청소: 기회 청소는 쓰기 호출에서 돌고, 만료 악수·옛 우편·60일 지난 하루 행·옛 계수를 지운다', async () => {
  const db = await mkdb();
  await clock(db, T0);
  const [a, b] = [await user(db, 'A'), await user(db, 'B')];
  await linked(db, a, b);
  const o = await rpc(db, a, 'szf_hs_offer');
  await rpc(db, a, 'szf_mail_send', [b, 'cheer', 0, 0]);
  await rpc(db, a, 'szf_clear', ['m01', 'clear']);
  assert.equal((await sql(db, 'select count(*)::int c from public.szf_daily'))[0].c, 1);
  await advance(db, T0, 61 * 86400);
  await sql(db, 'update public.szf_clock set hk_rate = 1');                // 모든 쓰기에서 청소
  const c = await user(db, 'C');
  await rpc(db, c, 'szf_unlink', [a]);                                      // 이 호출이 청소를 돌린다
  const cnt = async t => (await sql(db, `select count(*)::int c from public.${t}`))[0].c;
  assert.equal(await cnt('szf_hs'), 0, '만료된 악수 코드'); assert.equal(await cnt('szf_mail'), 0, '14일 지난 우편');
  assert.equal(await cnt('szf_daily'), 0, '60일 지난 하루 행'); assert.equal(await cnt('szf_rate'), 1, '옛 분당 계수는 지우고 이번 것만');
  assert.equal(await cnt('szf_links'), 1, '링크는 그대로'); assert.equal(await cnt('szf_clears'), 1, '다녀감 기록도 그대로');
  // 60일 안쪽은 남는다
  await clock(db, T0);
  await rpc(db, a, 'szf_clear', ['m02', 'clear']);
  await advance(db, T0, 30 * 86400);
  await sql(db, 'select public.szf_housekeep()');
  assert.equal(await cnt('szf_daily'), 1);
  await db.close();
});

/* ================================================================ 14. 변형 DB */
async function smoke(db, label) {
  await clock(db, T0);
  const [a, b] = [await user(db, 'A'), await user(db, 'B')];
  await rpc(db, a, 'szf_pledge', ['commons']); await rpc(db, b, 'szf_pledge', ['league']);
  await linked(db, a, b);
  assert.equal((await rpc(db, a, 'szf_links')).length, 1, label);
  const m = await rpc(db, a, 'szf_mail_send', [b, 'cheer', 1, 1]);
  await advance(db, T0, 11);
  assert.equal((await rpc(db, b, 'szf_mail_box')).arrived.length, 1, label);
  await rpc(db, b, 'szf_mail_open', [m.id]);
  await rpc(db, a, 'szf_clear', ['m01', 'clear']); await rpc(db, a, 'szf_beacon_put', ['m01', 1, 1]);
  assert.equal((await rpc(db, b, 'szf_dest_view', ['m01'])).beacons.length, 1, label);
  assert.equal((await anon(db, 'szf_world')).secs[0].owner, 'commons', label);
  assert.equal((await rpc(db, a, 'szf_names', [[a, b]])).length, 2, label);
  return { a, b };
}

test('변형 1: is_mp_suspended·friendships·banned_at 이 없는 DB 에서도 전부 돈다', async () => {
  const db = await mkdb({ banned: false });
  assert.equal((await sql(db, `select to_regclass('public.friendships') is null as g, to_regprocedure('public.is_mp_suspended(uuid)') is null as h`))[0].g, true);
  await smoke(db, '없는 DB');
  await db.close();
});

test('변형 2: 셋 다 있는 DB 에서도 전부 돈다(정지·차단은 따로 시험)', async () => {
  const db = await mkdb({ friendships: true, suspended: true });
  await smoke(db, '있는 DB');
  await db.close();
});

test('변형 3: 이 파일을 다른 모양으로 덧적용해도 데이터·권한이 유지된다(차단·정지 표가 나중에 생긴 경우)', async () => {
  const db = await mkdb({});
  const { a, b } = await smoke(db, '처음');
  await db.exec(`create table public.friendships (user_a uuid not null, user_b uuid not null, requester_id uuid not null, status text not null,
                   blocked_by uuid, primary key (user_a, user_b)); revoke all on public.friendships from public, anon, authenticated;`);
  await block(db, a, b);
  assert.deepEqual(await rpc(db, a, 'szf_links'), [], '표가 생기면 곧바로 차단이 적용된다(재적용 불필요)');
  await db.exec(SQL);
  assert.equal(await tryErr(db, a, 'szf_mail_send', [b, 'cheer', 0, 0]), 'szf:blocked');
  await db.close();
});

/* ================================================================ 14b. 2차 검토(적대적 리뷰 2회) 지적의 재현·고정 */
test('[리뷰] 우편 한도가 받는 사람의 접속을 읽는 도구가 되지 않는다: 쌍당 하루 10통은 열고 안 열고와 무관, 넘치는 우편은 조용히 버려진다', async () => {
  const db = await mkdb();
  await clock(db, T0);
  const [a, b] = [await user(db, 'A'), await user(db, 'B')];
  await linked(db, a, b);
  for (let i = 0; i < 10; i++) await rpc(db, a, 'szf_mail_send', [b, 'cheer', i, 0]);
  assert.equal(await tryErr(db, a, 'szf_mail_send', [b, 'cheer', 0, 0]), 'szf:mail_full');
  await advance(db, T0, 11);
  const box = await rpc(db, b, 'szf_mail_box');
  await rpc(db, b, 'szf_mail_open', [box.arrived[0].id]);           // 받는 사람이 하나 연다 — 보낸 사람에게는 아무 차이가 없어야 한다
  assert.equal(await tryErr(db, a, 'szf_mail_send', [b, 'cheer', 0, 0]), 'szf:mail_full', '열어도 같은 결과(예전에는 이때 다시 보내졌다)');
  for (const m of box.arrived.slice(1)) await rpc(db, b, 'szf_mail_open', [m.id]);
  assert.equal(await tryErr(db, a, 'szf_mail_send', [b, 'cheer', 0, 0]), 'szf:mail_full', '전부 열어도 같다');
  await advance(db, T0, 86400 + 20);
  assert.equal(typeof (await rpc(db, a, 'szf_mail_send', [b, 'cheer', 0, 0])).id, 'number', '24시간 뒤에는 다시 보낼 수 있다');
  // 받는 사람 쪽 총량: 안 연 우편 200통이면 더 안 쌓이되, 보낸 사람에게는 똑같이 성공으로 보인다(id·도착 시각이 돌아온다)
  const c = await user(db, 'C'); await linked(db, c, b);
  const ids = await fillLinks(db, b, 1);
  await sql(db, `insert into public.szf_mail(from_uid, to_uid, kind, sent_at, deliver_at)
                 select $1, $2, 'cheer', $3::timestamptz, $3::timestamptz from generate_series(1, 200)`, [ids[0], b, new Date(Date.parse(T0) + 86400000).toISOString()]);
  const before = (await sql(db, 'select count(*)::int c from public.szf_mail where opened_at is null and to_uid = $1', [b]))[0].c;
  assert.ok(before >= 200);
  const r = await rpc(db, c, 'szf_mail_send', [b, 'cheer', 1, 1]);
  assert.deepEqual(Object.keys(r).sort(), ['deliver_at', 'id']);
  const row = (await sql(db, 'select opened_at from public.szf_mail where id = $1', [r.id]))[0];
  assert.notEqual(row.opened_at, null, '저장은 되지만 열린 것으로 처리돼 쌓이지 않는다');
  assert.equal((await sql(db, 'select count(*)::int c from public.szf_mail where opened_at is null and to_uid = $1', [b]))[0].c, before);
  await db.close();
});

test('[리뷰] 틀린 악수 코드는 정상 반환으로 세어지고, 계정당 10분 20번을 넘으면 szf:rate', async () => {
  const db = await mkdb();
  await clock(db, T0);
  const [a, b, c] = [await user(db, 'A'), await user(db, 'B'), await user(db, 'C')];
  const o = await rpc(db, a, 'szf_hs_offer');
  for (let i = 0; i < 20; i++) assert.ok(hsBad(await rpc(db, b, 'szf_hs_accept', ['ZZZZZZZ' + (i % 9 + 1)])), '시도 ' + i);
  assert.equal((await sql(db, 'select n from public.szf_hs_fail where uid = $1', [b]))[0].n, 20, '계수가 남는다(예전에는 롤백돼 0 이었다)');
  assert.equal(await tryErr(db, b, 'szf_hs_accept', ['ZZZZZZZ9']), 'szf:rate', '21번째');
  assert.equal(await tryErr(db, b, 'szf_hs_accept', [o.code]), 'szf:rate', '맞는 코드도 잠긴 동안은 안 된다');
  assert.equal((await rpc(db, c, 'szf_hs_accept', [o.code])).uid, a, '다른 계정은 영향 없다');
  await advance(db, T0, 601);
  const o2 = await rpc(db, a, 'szf_hs_offer');
  assert.equal((await rpc(db, b, 'szf_hs_accept', [o2.code])).uid, a, '10분 뒤 풀린다');
  assert.equal((await sql(db, 'select count(*)::int c from public.szf_hs_fail where n >= 20'))[0].c, 1);
  await db.close();
});

test('[리뷰] 차단은 그 순간 링크와 대기 우편을 끊고, 풀어도 되살아나지 않는다 · 차단·정지·프로필 없는 상대는 링크 수에 안 센다', async () => {
  const db = await mkdb({ friendships: true });
  await clock(db, T0);
  const [a, b, c] = [await user(db, 'A'), await user(db, 'B'), await user(db, 'C')];
  await linked(db, a, b); await linked(db, a, c);
  await rpc(db, b, 'szf_mail_send', [a, 'cheer', 1, 1]); await rpc(db, a, 'szf_mail_send', [b, 'cheer', 2, 2]);
  await block(db, a, b);                                           // 악수·우편 호출 없이 차단만
  assert.equal((await sql(db, 'select count(*)::int c from public.szf_links'))[0].c, 1, '링크 행이 그 자리에서 사라졌다');
  assert.equal((await sql(db, 'select count(*)::int c from public.szf_mail where opened_at is null and ((from_uid=$1 and to_uid=$2) or (from_uid=$2 and to_uid=$1))', [a, b]))[0].c, 0, '대기 우편도');
  await sql(db, 'delete from public.friendships');                 // 차단 해제
  assert.deepEqual((await rpc(db, a, 'szf_links')).map(x => x.uid), [c], '풀어도 B 가 되살아나지 않는다');
  assert.deepEqual(await rpc(db, b, 'szf_links'), []);
  assert.equal(await tryErr(db, b, 'szf_mail_send', [a, 'cheer', 0, 0]), 'szf:not_linked');
  await db.close();
  // 한도 60: 정지된 상대·프로필 없는 상대는 세지 않는다
  const db2 = await mkdb({ friendships: true });
  await clock(db2, T0);
  const x = await user(db2, 'X'), y = await user(db2, 'Y');
  const ids = await fillLinks(db2, x, 57);
  const bad = await fillLinks(db2, x, 2);
  await sql(db2, 'update public.profiles set banned_at = now() where id = any($1::uuid[])', [bad]);
  const ghost = (await sql(db2, 'select gen_random_uuid() id'))[0].id;
  await sql(db2, 'insert into auth.users(id) values ($1)', [ghost]);
  await sql(db2, 'insert into public.szf_links(a, b) values (least($1::uuid,$2::uuid), greatest($1::uuid,$2::uuid))', [x, ghost]);
  assert.equal((await sql(db2, 'select public.szf_link_count($1) n', [x]))[0].n, 57, '보이는 링크 57 만 센다');
  await linked(db2, x, y); await linked(db2, x, await user(db2, 'Z')); await linked(db2, x, await user(db2, 'W'));   // 57 → 60
  assert.equal(await tryErr(db2, x, 'szf_hs_offer'), 'szf:link_full');
  assert.equal((await sql(db2, 'select count(*)::int c from public.szf_links where a = $1 or b = $1', [x]))[0].c, 61, '악수 때 정지 계정의 링크 행 2개는 청소된다(60 + 3 − 2, 유령 행은 그대로)');
  assert.equal(ids.length, 57);
  await db2.close();
});

test('[리뷰] 점수는 부계정이 합류해도 안 내려가고(위 시험), 글 바꾸기+응답 반복으로 감사를 불릴 수 없다', async () => {
  const db = await mkdb();
  await clock(db, T0);
  const a = await user(db, 'A'), x = await user(db, 'X');
  await rpc(db, a, 'szf_clear', ['m05', 'clear']);
  await rpc(db, a, 'szf_beacon_put', ['m05', 0, 0]);
  for (let i = 1; i <= 8; i++) {
    await rpc(db, a, 'szf_beacon_put', ['m05', i % 12, i]);        // 글을 바꾸면 응답이 초기화된다
    const bid = (await rpc(db, x, 'szf_dest_view', ['m05'])).beacons[0].id;
    await rpc(db, x, 'szf_beacon_ack', [bid]);                    // 바뀐 글엔 다시 응답은 가능(표시용)
  }
  assert.equal((await rpc(db, x, 'szf_dest_view', ['m05'])).beacons[0].acks, 1, '한 사람은 한 글에 한 번');
  assert.deepEqual(await rpc(db, a, 'szf_thanks_claim'), { thanks: 1, reward: { prp: 0, aly: 0, dat: 1 } }, '감사는 (목적지, 작성자, 응답자) 한 쌍에 한 번');
  assert.equal((await sql(db, 'select count(*)::int c from public.szf_ack_hist'))[0].c, 1);
  // 다른 목적지의 같은 작성자는 새 쌍이라 감사가 하나 더 생긴다
  await rpc(db, a, 'szf_clear', ['m06', 'clear']); await rpc(db, a, 'szf_beacon_put', ['m06', 1, 1]);
  await rpc(db, x, 'szf_beacon_ack', [(await rpc(db, x, 'szf_dest_view', ['m06'])).beacons[0].id]);
  assert.equal((await rpc(db, a, 'szf_thanks_claim')).thanks, 1);
  await db.close();
});

test('[리뷰] 시퀀스(identity)는 API 역할에 열려 있지 않다(기본 권한이 열려 있어도)', async () => {
  const db = await mkdb();
  const seqs = await sql(db, `select c.oid::regclass::text n from pg_class c where c.relkind = 'S' and c.relname like 'szf\\_%'`);
  assert.ok(seqs.length >= 2, 'szf_mail·szf_beacons identity 시퀀스');
  for (const { n } of seqs) for (const role of ['anon', 'authenticated', 'public'])
    assert.equal((await sql(db, `select has_sequence_privilege('${role}', '${n}', 'usage') or has_sequence_privilege('${role}', '${n}', 'select') or has_sequence_privilege('${role}', '${n}', 'update') u`))[0].u, false, n + ' ← ' + role);
  await db.close();
});

test('[리뷰] 큰 배열 인자는 거절·절단: relays 65개는 bad_arg(64개는 통과), names 는 앞 64개만 보고 입력 순서를 지켜 32개', async () => {
  const db = await mkdb();
  await clock(db, T0);
  const u = await user(db, 'U');
  assert.equal(await tryErr(db, u, 'szf_me_sync', [0, 1, 0, Array(65).fill('m01')]), 'szf:bad_arg');
  assert.deepEqual((await rpc(db, u, 'szf_me_sync', [0, 1, 0, Array(64).fill('m01')])).relays, ['m01']);
  const t0 = Date.now();
  assert.equal(await tryErr(db, u, 'szf_me_sync', [0, 1, 0, Array(30000).fill('m01')]), 'szf:bad_arg');
  assert.ok(Date.now() - t0 < 2500, '10 만 개짜리 배열이 CPU 를 먹지 않는다');
  const ids = []; for (let i = 0; i < 40; i++) ids.push(await user(db, 'N'));
  const rev = [...ids].reverse();                                    // 입력 순서 = 큰 uuid 가 먼저일 수도 — 순서가 지켜지는지는 집합으로 본다
  const got = await rpc(db, u, 'szf_names', [rev]);
  assert.deepEqual(new Set(got.map(x => x.uid)), new Set(rev.slice(0, 32)), '입력의 앞 32개');
  const dup = await rpc(db, u, 'szf_names', [Array(64).fill(ids[0]).concat([ids[1]])]);
  assert.equal(dup.length, 1, '중복 제거, 65번째(ids[1])부터는 안 본다');
  await db.close();
});

test('[리뷰] 프로필 없는 계정(가입 도중)은 링크·우편·표지를 만들 수 없다(유령 방지)', async () => {
  const db = await mkdb();
  await clock(db, T0);
  const a = await user(db, 'A');
  const ghost = (await sql(db, 'select gen_random_uuid() id'))[0].id;
  await sql(db, 'insert into auth.users(id) values ($1)', [ghost]);
  const o = await rpc(db, a, 'szf_hs_offer');
  assert.equal(await tryErr(db, ghost, 'szf_hs_offer'), 'szf:no_profile');
  assert.equal(await tryErr(db, ghost, 'szf_hs_accept', [o.code]), 'szf:no_profile');
  assert.equal(await tryErr(db, ghost, 'szf_mail_send', [a, 'cheer', 0, 0]), 'szf:no_profile');
  await rpc(db, ghost, 'szf_clear', ['m01', 'clear']);               // 게임 진행(다녀감)은 막지 않는다
  assert.equal(await tryErr(db, ghost, 'szf_beacon_put', ['m01', 0, 0]), 'szf:no_profile');
  assert.equal((await sql(db, 'select count(*)::int c from public.szf_links'))[0].c, 0);
  await db.close();
});

test('[리뷰] 정지된 보낸 사람의 우편은 새 우편이 200통 넘게 쌓여도 새어 나오지 않는다', async () => {
  const db = await mkdb({ friendships: true });
  await clock(db, T0);
  const [b, bad] = [await user(db, 'B'), await user(db, 'Bad')];
  await linked(db, b, bad);
  await rpc(db, bad, 'szf_mail_send', [b, 'cheer', 1, 1]);
  const decoys = await fillLinks(db, b, 30);
  await advance(db, T0, 30);
  await sql(db, `insert into public.szf_mail(from_uid, to_uid, kind, sent_at, deliver_at)
                 select (($1::uuid[])[1 + (g % 30)]), $2::uuid, 'cheer', $3::timestamptz, $3::timestamptz + interval '1 hour'
                   from generate_series(1, 240) g`, [decoys, b, new Date(Date.parse(T0) + 30000).toISOString()]);
  assert.equal((await rpc(db, b, 'szf_mail_box')).arrived.some(m => m.uid === bad), true, '정지 전에는 보인다');
  await sql(db, 'update public.profiles set banned_at = now() where id = $1', [bad]);
  const box = await rpc(db, b, 'szf_mail_box');
  assert.equal(box.arrived.some(m => m.uid === bad), false, '정지된 사람의 도착 우편은 안 보인다');
  assert.equal(box.transit.length, 50, '오는 빛은 최대 50');
  await db.close();
});

test('[리뷰] 링크를 끊으면 이미 날아오던 우편도 안 보이고 못 연다', async () => {
  const db = await mkdb();
  await clock(db, T0);
  const [a, b] = [await user(db, 'A'), await user(db, 'B')];
  await linked(db, a, b);
  const m = await rpc(db, a, 'szf_mail_send', [b, 'pod', 0, 0]);
  await rpc(db, a, 'szf_mail_send', [b, 'cheer', 1, 1]);
  await advance(db, T0, 11);
  assert.equal((await rpc(db, b, 'szf_mail_box')).arrived.length, 2);
  await rpc(db, a, 'szf_unlink', [b]);
  const box = await rpc(db, b, 'szf_mail_box');
  assert.deepEqual([box.arrived.length, box.transit.length], [0, 0]);
  assert.equal(await tryErr(db, b, 'szf_mail_open', [m.id]), 'szf:no_mail');
  await db.close();
});

test('[리뷰] 시즌 수령은 직전 시즌만, 더 옛 시즌의 기억은 청소가 지운다', async () => {
  const db = await mkdb();
  const S = S0 + 40, st = seasonStart(S).getTime();
  const A = await user(db, 'A'); await rpc(db, A, 'szf_pledge', ['commons']);
  await clock(db, iso(new Date(st + 12 * 3600000)));
  await rpc(db, A, 'szf_clear', ['m01', 'clear']);
  await clock(db, iso(new Date(st + 29 * 86400000)));
  await clock(db, iso(new Date(st + 57 * 86400000)));               // 두 시즌 뒤
  assert.equal(await tryErr(db, A, 'szf_season_claim', [S]), 'szf:bad_arg', '직전 시즌이 아니면 수령 불가');
  await sql(db, 'select public.szf_housekeep()');
  await clock(db, iso(new Date(st + 100 * 86400000)));
  await sql(db, 'select public.szf_housekeep()');
  assert.equal((await sql(db, 'select count(*)::int c from public.szf_season_part'))[0].c, 0, '옛 시즌 기여 기억은 사라진다');
  await db.close();
});

test('[리뷰] 개인별 점수 행(szf_contrib)은 이틀 뒤 청소되고, 칸 집계(tally)만 남는다 · 마지막 접속 시각 칸은 없다', async () => {
  const db = await mkdb();
  await clock(db, T0);
  const a = await user(db, 'A'); await rpc(db, a, 'szf_pledge', ['league']); await rpc(db, a, 'szf_clear', ['m01', 'clear']);
  assert.equal((await sql(db, 'select count(*)::int c from public.szf_contrib'))[0].c, 1);
  await advance(db, T0, 3 * 86400);
  await sql(db, 'select public.szf_housekeep()');
  assert.equal((await sql(db, 'select count(*)::int c from public.szf_contrib'))[0].c, 0);
  assert.equal((await sql(db, 'select count(*)::int c from public.szf_tally'))[0].c, 1);
  assert.equal((await sql(db, `select count(*)::int c from information_schema.columns where table_schema='public' and table_name='szf_pilots' and column_name in ('upd','updated_at','last_seen_at')`))[0].c, 0);
  await db.close();
});

test('[리뷰] 경쟁 상태 방어는 소스에 있다(단일 연결 PGlite 로는 재현 불가): 링크 수 세기 전 잠금·중복 삽입 무시·응답 시 표지 공유 잠금·칸 잠금', async () => {
  // 재현 불가 이유: 서로 다른 두 트랜잭션이 끼어드는 경쟁이라 PGlite(연결 1개)에서 겹쳐 돌릴 수 없다. 대신 방어 구문이 빠지면 실패하게 고정한다.
  const fn = name => SQL.slice(SQL.indexOf(`function public.${name}(`), SQL.indexOf('$$;', SQL.indexOf(`function public.${name}(`)));
  const accept = fn('szf_hs_accept');
  assert.match(accept, /pg_advisory_xact_lock\(hashtextextended\(v_a::text[\s\S]*pg_advisory_xact_lock\(hashtextextended\(v_b::text[\s\S]*szf_link_count\(me\)/, '두 사람을 정해진 순서로 잠근 뒤 센다');
  assert.match(accept, /insert into public\.szf_links \(a, b\) values \(v_a, v_b\) on conflict do nothing/, '서로 동시에 받아도 중복 키 오류가 없다');
  assert.match(fn('szf_beacon_ack'), /from public\.szf_beacons b where b\.id = v_id for share/, '글 바꾸기와 응답이 엇갈리지 않는다');
  assert.match(fn('szf_clear'), /from public\.szf_tally t where[^;]*for update;[\s\S]*szf_tally_refresh/, '같은 칸 동시 기여는 줄을 세운다');
});

test('[리뷰] 기각: 섹터·시계 자기 보고(sec)는 검증 수단이 없는 연출 값이다 — 서버는 범위로 자르고 줄지 않게만 한다', async () => {
  // 지연은 자원을 주지 않는다(포드는 하루 3개·소량 고정). sec 를 서버가 '검증된 개척'에서 유도해도 개척 자체가 자기 보고라 이득이 없다.
  const db = await mkdb();
  await clock(db, T0);
  const [a, b] = [await user(db, 'A'), await user(db, 'B')];
  await linked(db, a, b);
  await rpc(db, a, 'szf_me_sync', [0, 8, 0, []]); await rpc(db, b, 'szf_me_sync', [0, 1, 0, []]);
  const far = await rpc(db, a, 'szf_mail_send', [b, 'cheer', 0, 0]);
  await rpc(db, b, 'szf_me_sync', [0, 8, 0, []]);                   // 받는 쪽도 sec 를 올리면 지연이 줄어드는 건 설계 그대로
  const near = await rpc(db, a, 'szf_mail_send', [b, 'cheer', 0, 0]);
  assert.ok(Date.parse(far.deliver_at) - Date.parse(T0) === 21600000 && Date.parse(near.deliver_at) - Date.parse(T0) === 10000);
  await db.close();
});

/* ================================================================ 15. 운영자 문서의 SQL — 문서에 적힌 그대로 돌려 본다 */
const DOC = fs.readFileSync(path.join(ROOT, 'docs/OPERATOR_SQL_2026-12-10.md'), 'utf8');
const docSql = [...DOC.matchAll(/```sql\n([\s\S]*?)```/g)].map(m => m[1]);
const [CHECK1, CHECK2, CHECK3, CHECK4, SWITCH_OFF, DROP_ALL] = docSql;

test('운영자 문서: 확인 4(실제 호출 1건)는 호출 전 0·0, 정거장을 연 뒤 1·1 이다', async () => {
  assert.match(CHECK4 || '', /pilot_rows[\s\S]*calls_10min/, '네 번째 블록이 확인 4 다');
  const db = await mkdb();                                         // 시험용 시계를 켜지 않는다 — 문서 쿼리는 now() 를 본다
  const a = await user(db, 'Op');
  const name = (await sql(db, 'select nickname from public.profiles where id = $1', [a]))[0].nickname;
  const q = CHECK4.replace('내 닉네임', name);
  assert.notEqual(q, CHECK4, '문서 쿼리에 바꿀 닉네임 자리가 있다');
  const row = async () => { const r = (await sql(db, q))[0]; return [Number(r.pilot_rows), Number(r.calls_10min)]; };
  assert.deepEqual(await row(), [0, 0], '아직 아무것도 부르지 않았다');
  await rpc(db, a, 'szf_ping');
  assert.deepEqual(await row(), [0, 0], '접속 확인(읽기)만으로는 행이 생기지 않는다');
  await rpc(db, a, 'szf_me_sync', [0, 1, 0, []]);
  assert.deepEqual(await row(), [1, 1], '허브가 정거장에서 하는 첫 쓰기 한 번');
  await db.close();
});

test('운영자 문서: 확인 쿼리 3개는 정상 DB 에서 통과한다', async () => {
  assert.equal(docSql.length, 6, '문서의 sql 블록: 확인 4 + 끄기 + 되돌리기');
  const db = await mkdb({ friendships: true, suspended: true });
  for (const q of [CHECK1, CHECK2, CHECK3]) { const r = await db.exec(q); assert.match(r[r.length - 1].rows[0].result, /^szf 확인 \d 통과$/); }
  await db.close();
});

test('운영자 문서: 확인 쿼리는 망가진 DB 에서 요란하게 실패한다', async () => {
  const cases = [
    [CHECK1, '시험용 시계가 켜져 있음', `update public.szf_clock set t = '2030-01-01T00:00:00Z'`, /확인 1 실패/],
    [CHECK1, '빛 지연표가 틀림', `create or replace function public.szf_lag_seconds(sec_a int, sec_b int) returns int language sql as $$ select 10 $$`, /확인 1 실패/],
    [CHECK1, '세계 전선 함수가 없음', `drop function public.szf_world()`, /does not exist/],
    [CHECK2, 'anon 이 우편함 호출 가능', `grant execute on function public.szf_mail_box() to anon`, /확인 2 실패/],
    [CHECK2, 'anon 이 표를 직접 읽음', `grant select on public.szf_mail to anon`, /확인 2 실패/],
    [CHECK2, '로그인 사용자가 내부 함수 호출 가능', `grant execute on function public.szf_now() to authenticated`, /확인 2 실패/],
    [CHECK3, 'RLS 꺼짐', `alter table public.szf_mail disable row level security`, /확인 3 실패/],
    [CHECK3, '정책이 생김', `create policy p on public.szf_links for select using (true)`, /확인 3 실패/],
    [CHECK3, '손님에게 함수가 하나 더 열림', `grant execute on function public.szf_mail_box() to anon`, /확인 3 실패/],
    [CHECK3, '표 직접 권한', `grant insert on public.szf_dest to authenticated`, /확인 3 실패/],
  ];
  for (const [chk, name, breakSql, re] of cases) {
    const db = await mkdb();
    await db.exec(breakSql);
    const m = await err(db.exec(chk));
    assert.match(m || '(통과해 버림)', re, name + ' → ' + m);
    await db.close();
  }
});

test('운영자 문서: 끄기는 권한만 닫고 데이터는 두며, 파일을 다시 돌리면 다시 켜진다', async () => {
  const db = await mkdb();
  await clock(db, T0);
  const [a, b] = [await user(db, 'A'), await user(db, 'B')];
  await linked(db, a, b);
  await db.exec(SWITCH_OFF);
  assert.match(await tryErr(db, a, 'szf_links') || '', /permission denied/);
  assert.match(String(await err(anon(db, 'szf_world'))), /permission denied/);
  assert.equal((await sql(db, 'select count(*)::int c from public.szf_links'))[0].c, 1, '데이터는 그대로');
  await db.exec(SQL);
  assert.equal((await rpc(db, a, 'szf_links')).length, 1, '다시 적용하면 열리고 데이터가 이어진다');
  assert.equal((await anon(db, 'szf_world')).secs.length, 8);
  await db.close();
});

test('운영자 문서: 되돌리기(완전 삭제)가 szf 개체(차단 트리거 포함)를 남기지 않고, 다시 적용할 수 있다', async () => {
  const db = await mkdb({ friendships: true });
  assert.equal((await sql(db, `select count(*)::int c from pg_trigger where tgname = 'szf_on_block'`))[0].c, 1, '트리거가 걸려 있다');
  await clock(db, T0);
  const [a, b] = [await user(db, 'A'), await user(db, 'B')];
  await linked(db, a, b);
  await db.exec(DROP_ALL);
  assert.equal((await sql(db, `select count(*)::int c from pg_proc where pronamespace = 'public'::regnamespace and proname like 'szf\\_%'`))[0].c, 0);
  assert.equal((await sql(db, `select count(*)::int c from pg_class where relnamespace = 'public'::regnamespace and relname like 'szf\\_%'`))[0].c, 0, '표·인덱스·시퀀스 포함 전부');
  assert.equal((await sql(db, `select count(*)::int c from pg_trigger where tgname = 'szf_on_block'`))[0].c, 0, '트리거도 사라진다');
  assert.equal((await sql(db, 'select count(*)::int c from auth.users'))[0].c, 2, '계정은 건드리지 않는다');
  await db.exec(SQL);
  assert.equal((await sql(db, 'select count(*)::int c from public.szf_links'))[0].c, 0);
  await db.close();
});

/* ================================================================ 16. 2026-12-11 보안 검토 후속 — 기기마다 키 · 악수 미리 보기 · 감사 칩 */
const KEY = c => c.repeat(86) + 'A';      // 87번째 글자는 표준 모양이어야 한다(AEIMQUYcgkosw048)
const keysOf = (db, uid) => sql(db, 'select pk from public.szf_keys where uid = $1 order by seen_at desc, pk', [uid]).then(r => r.map(x => x.pk));

test('기기 키 [A]: 기기마다 하나 — 폰과 PC 가 서로를 덮어쓰지 않고, 둘 다 pks 에 실려 나간다', async () => {
  const db = await mkdb();
  await clock(db, T0);
  const [a, b] = [await user(db, 'Ph'), await user(db, 'Vw')];
  await linked(db, a, b);
  assert.deepEqual(await rpc(db, a, 'szf_key_set', [KEY('P')]), { ok: true, n: 1 }, '폰');
  assert.deepEqual(await rpc(db, a, 'szf_key_set', [KEY('C')]), { ok: true, n: 2 }, 'PC — 폰 키는 그대로');
  assert.deepEqual(await keysOf(db, a), [KEY('C'), KEY('P')]);
  for (const view of [(await rpc(db, b, 'szf_names', [[a]]))[0], (await rpc(db, b, 'szf_links'))[0]]) {
    assert.deepEqual(view.pks, [KEY('C'), KEY('P')], '보는 사람은 두 기기의 방송을 모두 검증할 수 있다');
    assert.equal(view.pk, KEY('C'), 'pk 는 가장 최근에 쓴 키(옛 클라이언트용)');
  }
  assert.deepEqual(await rpc(db, a, 'szf_key_set', [KEY('P')]), { ok: true, n: 2 }, '폰으로 돌아와도 보이는 순서는 그대로(어느 기기로 방금 접속했는지 남이 못 본다)');
  assert.deepEqual(await keysOf(db, a), [KEY('P'), KEY('C')], '안쪽 최근 사용 순서(밀려남 기준)는 따로 움직인다');
  assert.equal((await rpc(db, b, 'szf_names', [[a]]))[0].pk, KEY('C'));
  assert.deepEqual((await rpc(db, b, 'szf_names', [[a]]))[0].pks, [KEY('C'), KEY('P')]);
  assert.equal((await sql(db, 'select pk from public.szf_pilots where uid = $1', [a]))[0].pk, KEY('C'), 'szf_pilots.pk 도 같은 앞자리');
  const pa = (await sql(db, 'select z.pk_at, k.set_at from public.szf_pilots z join public.szf_keys k on k.uid = z.uid and k.pk = z.pk where z.uid = $1', [a]))[0];
  assert.equal(pa.pk_at.toISOString(), pa.set_at.toISOString(), 'szf_pilots.pk_at = 그 키를 올린 시각');
  assert.deepEqual(Object.keys((await rpc(db, b, 'szf_names', [[a]]))[0]).sort(), ['bloc', 'nickname', 'pilot', 'pk', 'pks', 'stars', 'uid'], '기존 필드는 그대로 + pks');
  assert.deepEqual(await rpc(db, b, 'szf_names', [[b]]).then(r => r[0].pks), [], '키 없는 사람은 pks []');
  await db.close();
});

test('기기 키 [A]: 하루 새 키 5개 · 최대 4개 · 오래 안 쓴 것부터 밀려남 · 다시 올리기는 세지 않음 · 다음 날 한도 갱신', async () => {
  const db = await mkdb();
  await clock(db, T0);
  const a = await user(db, 'Dev');
  for (const [i, c] of ['A', 'B', 'C', 'D'].entries()) assert.deepEqual(await rpc(db, a, 'szf_key_set', [KEY(c)]), { ok: true, n: i + 1 });
  assert.deepEqual(await rpc(db, a, 'szf_key_set', [KEY('A')]), { ok: true, n: 4 }, 'A 를 다시 쓴다(세지 않음)');
  assert.equal((await sql(db, 'select key_sets from public.szf_daily where uid = $1', [a]))[0].key_sets, 4);
  assert.deepEqual(await rpc(db, a, 'szf_key_set', [KEY('E')]), { ok: true, n: 4 }, '다섯째 새 키 — B 가 가장 오래 안 썼다');
  assert.deepEqual(await keysOf(db, a), [KEY('E'), KEY('A'), KEY('D'), KEY('C')], 'B 가 밀려났다');
  assert.equal(await tryErr(db, a, 'szf_key_set', [KEY('F')]), 'szf:key_limit', '여섯째 새 키');
  assert.equal((await sql(db, 'select count(*)::int c from public.szf_keys where pk = $1', [KEY('F')]))[0].c, 0, '거절된 키는 남지 않는다');
  assert.deepEqual(await rpc(db, a, 'szf_key_set', [KEY('C')]), { ok: true, n: 4 }, '한도가 차 있어도 내 키는 통과');
  assert.deepEqual(await keysOf(db, a), [KEY('C'), KEY('E'), KEY('A'), KEY('D')], '다시 쓴 C 가 최근');
  // 같은 시각(시계가 멈춘 상태)에 여러 번 써도 순서가 뒤섞이지 않는다 = 시각이 계정 안에서 늘어난다
  assert.equal((await sql(db, 'select count(distinct seen_at)::int c from public.szf_keys where uid = $1', [a]))[0].c, 4, '동률이 없다');
  await clock(db, '2031-03-05T15:00:00Z');                    // 통제 시간 자정
  assert.deepEqual(await rpc(db, a, 'szf_key_set', [KEY('F')]), { ok: true, n: 4 }, '다음 날 새 키 허용 — D 가 밀려난다');
  assert.deepEqual(await keysOf(db, a), [KEY('F'), KEY('C'), KEY('E'), KEY('A')]);
  // 같은 계정이 서로 다른 키를 연달아 올려도 유일 위반이 새지 않는다(한 계정의 동시 호출은 szf_pilots 행 잠금으로 줄 선다 — 진짜 경쟁은 docker 시험)
  const b = await user(db, 'Dev2');
  for (const c of 'abcdefgh') {
    const m = await tryErr(db, b, 'szf_key_set', [KEY(c)]);
    assert.ok(m === null || /^szf:/.test(m), '날 SQL 오류가 새면 안 된다: ' + m);
  }
  assert.ok((await keysOf(db, b)).length <= 4);
  await db.close();
});

test('기기 키 [B]: 남이 가진 키는 올릴 수 없고(앞 87자가 같으면 패딩만 달라도), 밀려나거나 계정이 지워지면 다시 쓸 수 있다', async () => {
  const db = await mkdb();
  await clock(db, T0);
  const [a, b] = [await user(db, 'Own'), await user(db, 'Thief')];
  await rpc(db, a, 'szf_key_set', [KEY('V')]);
  assert.equal(await tryErr(db, b, 'szf_key_set', [KEY('V')]), 'szf:key_taken');
  assert.equal(await tryErr(db, b, 'szf_key_set', [KEY('V') + '=']), 'szf:key_taken', '패딩 한 글자만 다른 같은 키');
  assert.equal(await tryErr(db, b, 'szf_key_set', [KEY('V') + 'Q']), 'szf:key_bad', '88번째가 = 가 아닌 변형은 모양에서 거절');
  assert.equal((await sql(db, 'select count(*)::int c from public.szf_keys where uid = $1', [b]))[0].c, 0, '거절은 아무것도 남기지 않는다');
  assert.equal((await sql(db, 'select coalesce(sum(key_sets), 0)::int n from public.szf_daily where uid = $1', [b]))[0].n, 0, '한도에도 안 센다');
  assert.deepEqual(await rpc(db, a, 'szf_key_set', [KEY('V') + '=']), { ok: true, n: 1 }, '주인이 패딩 변형을 올리면 같은 키로 보고 센 것 없이 통과');
  assert.equal((await rpc(db, b, 'szf_names', [[a]]))[0].pks.length, 1, '변형이 두 개로 불지 않는다');
  // DB 수준 보증: 표에 직접 넣어도(운영자) 같은 키를 두 계정에 줄 수 없다
  const e = await err(db.query(`insert into public.szf_keys(uid, pk, set_at, seen_at) values ($1, $2, now(), now())`, [b, KEY('V')]));
  assert.match(e || '', /duplicate key|unique/i, '유일 인덱스');
  // 밀려나면 풀린다
  for (const c of 'WXYZ') await rpc(db, a, 'szf_key_set', [KEY(c)]);          // V 가 가장 오래돼 밀려난다(5번째 새 키 = 한도 마지막)
  assert.deepEqual((await keysOf(db, a)).includes(KEY('V')), false);
  assert.deepEqual(await rpc(db, b, 'szf_key_set', [KEY('V')]), { ok: true, n: 1 }, '밀려난 키는 다른 계정이 쓸 수 있다');
  // 계정이 지워지면 키도 사라진다
  await sql(db, 'delete from auth.users where id = $1', [b]);
  assert.equal((await sql(db, 'select count(*)::int c from public.szf_keys where uid = $1', [b]))[0].c, 0, 'on delete cascade');
  await db.close();
});

test('기기 키 [B]: 사전 검사 없이 유일 인덱스만 남아도 날 SQL 오류가 아니라 szf:key_taken (경쟁에서 진 쪽의 경로)', async () => {
  // PGlite 는 연결이 하나라 두 세션이 같은 키를 동시에 올리는 경쟁을 만들 수 없다. 경쟁에서 진 쪽은 사전 검사를 통과한 뒤 insert 에서
  // 유일 위반을 만나므로, 사전 검사만 지운 변형으로 그 경로(예외 처리)를 그대로 태운다. 진짜 경쟁은 docker Postgres 시험(PR 설명 참고)에서 쟀다.
  const db = await mkdb({ apply: false });
  const noPre = SQL.replace("if v_owner is not null then raise exception 'szf:key_taken'; end if;", 'null;');
  assert.notEqual(noPre, SQL);
  await db.exec(noPre);
  await clock(db, T0);
  const [a, b] = [await user(db, 'R1'), await user(db, 'R2')];
  await rpc(db, a, 'szf_key_set', [KEY('R')]);
  assert.equal(await tryErr(db, b, 'szf_key_set', [KEY('R')]), 'szf:key_taken');
  assert.equal(await tryErr(db, b, 'szf_key_set', [KEY('R') + '=']), 'szf:key_taken', '87자 유일 인덱스도 같은 길');
  assert.equal((await sql(db, 'select count(*)::int c from public.szf_keys where uid = $1', [b]))[0].c, 0);
  assert.equal((await sql(db, 'select coalesce(sum(key_sets), 0)::int n from public.szf_daily where uid = $1', [b]))[0].n, 0, '진 쪽의 한도 계수는 되돌아간다');
  await db.close();
});

test('기기 키: 옛 한 계정 한 키 데이터가 새 표로 옮겨진다(멱등) · 같은 키를 두 계정이 갖고 있었다면 먼저 올린 쪽만', async () => {
  const db = await mkdb();
  await clock(db, T0);
  const [a, b, c] = [await user(db, 'Old1'), await user(db, 'Old2'), await user(db, 'Old3')];
  await rpc(db, a, 'szf_me_sync', [1, 1, 0, []]); await rpc(db, b, 'szf_me_sync', [1, 1, 0, []]); await rpc(db, c, 'szf_me_sync', [1, 1, 0, []]);
  // 옛 판의 상태를 만든다: szf_pilots.pk 만 있고 szf_keys 는 비어 있다. a 와 b 가 같은 키(옛 판은 유일 검사가 없었다), a 가 먼저.
  await sql(db, `update public.szf_pilots set pk = $2, pk_at = '2031-03-01T00:00:00Z' where uid = $1`, [a, KEY('S')]);
  await sql(db, `update public.szf_pilots set pk = $2, pk_at = '2031-03-02T00:00:00Z' where uid = $1`, [b, KEY('S')]);
  await sql(db, `update public.szf_pilots set pk = $2, pk_at = '2031-03-03T00:00:00Z' where uid = $1`, [c, KEY('U')]);
  await db.exec(SQL);                                            // 덧적용 = 옮기기
  assert.deepEqual(await keysOf(db, a), [KEY('S')], '먼저 올린 a 가 갖는다');
  assert.deepEqual(await keysOf(db, b), [], '진 b 는 키가 빈다(다음 접속 때 새로 올린다)');
  assert.deepEqual(await keysOf(db, c), [KEY('U')]);
  assert.equal((await sql(db, 'select pk from public.szf_pilots where uid = $1', [b]))[0].pk, null, 'b 의 szf_pilots.pk 도 비운다 — 남의 키를 가리키지 않게');
  assert.equal((await sql(db, 'select seen_at from public.szf_keys where uid = $1', [c]))[0].seen_at.toISOString(), '2031-03-03T00:00:00.000Z', '올린 시각을 이어받는다');
  assert.equal((await rpc(db, c, 'szf_names', [[c]]))[0].pk, KEY('U'));
  assert.deepEqual(await rpc(db, b, 'szf_key_set', [KEY('T')]), { ok: true, n: 1 }, 'b 는 새 키를 올릴 수 있다');
  const before = await sql(db, 'select uid, pk, seen_at from public.szf_keys order by uid, pk');
  await db.exec(SQL); await db.exec(SQL);                        // 다시 돌려도 같다
  assert.deepEqual(await sql(db, 'select uid, pk, seen_at from public.szf_keys order by uid, pk'), before, '멱등');
  await db.close();
});

test('기기 키: 표는 아무도 직접 못 읽고(anon · authenticated), 키 시간은 어떤 RPC 에도 안 실린다', async () => {
  const db = await mkdb();
  await clock(db, T0);
  const [a, b] = [await user(db, 'Pr1'), await user(db, 'Pr2')];
  await linked(db, a, b);
  await rpc(db, a, 'szf_key_set', [KEY('K')]);
  for (const role of ['anon', 'authenticated'])
    for (const q of ['select * from public.szf_keys', 'select pk from public.szf_keys', `insert into public.szf_keys values (gen_random_uuid(), '${KEY('J')}', now(), now())`, 'delete from public.szf_keys', 'select public.szf_pks_of(gen_random_uuid())']) {
      await asRole(db, b, role);
      const m = await err(db.query(q)); await db.exec('reset role');
      assert.match(m || '', /permission denied/, role + ': ' + q + ' → ' + m);
    }
  assert.equal((await sql(db, `select relrowsecurity from pg_class where relname = 'szf_keys'`))[0].relrowsecurity, true);
  const keys = keysDeep([await rpc(db, b, 'szf_names', [[a]]), await rpc(db, b, 'szf_links'), await rpc(db, a, 'szf_key_set', [KEY('K')])]);
  for (const k of ['seen_at', 'set_at', 'pk_at', 'key_sets']) assert.ok(!keys.has(k), k);
  await db.close();
});

/* ---- 악수 미리 보기 ---- */
test('악수 미리 보기: 주인·mine·linked 를 알려 주고 코드는 소모하지 않으며(몇 번을 봐도 accept 가 된다), 맞는 코드는 틀린 횟수에 안 센다', async () => {
  const db = await mkdb();
  await clock(db, T0);
  const [a, b] = [await user(db, 'Host', `update public.profiles set nickname = 'Hostess' where id = '$id'`), await user(db, 'Guest')];
  await rpc(db, a, 'szf_pledge', ['league']); await rpc(db, a, 'szf_me_sync', [9, 2, 4, []]);
  const { code } = await rpc(db, a, 'szf_hs_offer');
  for (let i = 0; i < 3; i++) assert.deepEqual(await rpc(db, b, 'szf_hs_peek', [i === 1 ? code.toLowerCase() : ' ' + code + ' ']),
    { ok: true, uid: a, nickname: 'Hostess', bloc: 'league', pilot: 9, mine: false, linked: false }, '미리 보기 ' + i);
  assert.deepEqual(await rpc(db, a, 'szf_hs_peek', [code]), { ok: true, uid: a, nickname: 'Hostess', bloc: 'league', pilot: 9, mine: true, linked: false }, '내 코드');
  assert.equal((await sql(db, 'select count(*)::int c from public.szf_hs_fail'))[0].c, 0, '맞는 코드는 틀린 횟수에 안 센다');
  assert.equal((await sql(db, 'select used_at from public.szf_hs where code = $1', [code]))[0].used_at, null, '소모되지 않았다');
  assert.equal((await sql(db, 'select count(*)::int c from public.szf_links'))[0].c, 0, '링크도 안 만든다');
  const acc = await rpc(db, b, 'szf_hs_accept', [code]);
  assert.deepEqual([acc.ok, acc.uid, acc.nickname], [true, a, 'Hostess'], '미리 본 뒤에도 accept 가 된다');
  const o2 = await rpc(db, a, 'szf_hs_offer');
  assert.equal((await rpc(db, b, 'szf_hs_peek', [o2.code])).linked, true, '이미 링크한 사이는 linked');
  assert.deepEqual(Object.keys(await rpc(db, b, 'szf_hs_peek', ['QQQQQQQQ'])).sort(), ['error', 'ok', 'reason']);
  assert.deepEqual(await rpc(db, b, 'szf_hs_peek', ['QQQQQQQQ']), { ok: false, error: 'hs_bad', reason: 'bad' });
  await db.close();
});

test('악수 미리 보기: 틀린 코드는 accept 와 같은 계수(계정당 10분 20번)를 쓴다 — 미리 보기로 추측 기회가 늘지 않는다', async () => {
  const db = await mkdb();
  await clock(db, T0);
  const [a, b, c] = [await user(db, 'Hs'), await user(db, 'G1'), await user(db, 'G2')];
  const { code } = await rpc(db, a, 'szf_hs_offer');
  for (let i = 0; i < 20; i++) assert.deepEqual(await rpc(db, b, i % 2 ? 'szf_hs_peek' : 'szf_hs_accept', ['ZZZZZZZ' + (i % 9 + 1)]).then(r => [r.ok, r.error]), [false, 'hs_bad']);
  assert.equal((await sql(db, 'select n from public.szf_hs_fail where uid = $1', [b]))[0].n, 20, '악수 10 + 미리 보기 10 = 20');
  assert.equal(await tryErr(db, b, 'szf_hs_peek', ['ZZZZZZZ9']), 'szf:rate', '21번째(미리 보기)');
  assert.equal(await tryErr(db, b, 'szf_hs_peek', [code]), 'szf:rate', '맞는 코드도 잠긴 동안은 미리 보기 불가(accept 와 같다)');
  assert.equal(await tryErr(db, b, 'szf_hs_accept', [code]), 'szf:rate');
  assert.equal((await rpc(db, c, 'szf_hs_peek', [code])).uid, a, '다른 계정은 영향 없다');
  await advance(db, T0, 601);
  assert.equal((await rpc(db, b, 'szf_hs_peek', [code])).ok, false, '(10분 뒤 풀린다 — 코드는 그 사이 만료)');
  assert.equal((await sql(db, 'select n from public.szf_hs_fail where uid = $1', [b]))[0].n, 1);
  // 미리 보기도 쓰기 호출 — 분당 30회 한도를 쓴다
  await clock(db, '2031-03-06T12:00:00Z');
  const d = await user(db, 'G3');
  const { code: c2 } = await rpc(db, a, 'szf_hs_offer');
  for (let i = 0; i < 30; i++) await rpc(db, d, 'szf_hs_peek', [c2]);
  assert.equal(await tryErr(db, d, 'szf_hs_peek', [c2]), 'szf:rate', '분당 30회');
  await db.close();
});

test('악수 미리 보기: 로그인 필요 · 손님 불가 · 정지 계정 forbidden · 멀티 정지 suspended · 프로필 없음 · 모양 틀린 코드는 hs_bad', async () => {
  const db = await mkdb({ suspended: true });
  await clock(db, T0);
  const [a, b, sus, bad] = [await user(db, 'Ok'), await user(db, 'Pk'), await user(db, 'Sus'), await user(db, 'Ban', `update public.profiles set banned_at = now() where id = '$id'`)];
  const { code } = await rpc(db, a, 'szf_hs_offer');
  assert.equal(await tryErr(db, null, 'szf_hs_peek', [code]), 'szf:login');
  await asRole(db, null, 'anon');
  assert.match((await err(db.query('select public.szf_hs_peek($1)', [code]))) || '', /permission denied/, 'anon 은 못 부른다');
  await db.exec('reset role');
  assert.equal(await tryErr(db, bad, 'szf_hs_peek', [code]), 'szf:forbidden');
  await sql(db, 'insert into public.test_susp values ($1)', [sus]);
  assert.equal(await tryErr(db, sus, 'szf_hs_peek', [code]), 'szf:suspended');
  const ghost = (await sql(db, 'select gen_random_uuid() id'))[0].id; await sql(db, 'insert into auth.users values ($1)', [ghost]);
  assert.equal(await tryErr(db, ghost, 'szf_hs_peek', [code]), 'szf:no_profile');
  for (const x of [null, '', 'short', 'ABCDEFG!', 'ABCDEFGHJ', 'abcdefgh0'])
    assert.deepEqual(await rpc(db, b, 'szf_hs_peek', [x]), { ok: false, error: 'hs_bad', reason: 'bad' }, String(x));
  await db.close();
});

test('악수 미리 보기: accept 와 판단이 같다(12가지 상황을 나란히) — 틀림·만료·사용됨·남에게 지정·정지·차단·자기 코드·나의 정지', async () => {
  const db = await mkdb({ friendships: true, suspended: true });
  await clock(db, T0);
  const mk = async () => { const o = await user(db, 'Own'), me = await user(db, 'Me'); return [o, me]; };
  const cases = [];
  const kinds = {
    '맞는 열린 코드': async (o, me) => (await rpc(db, o, 'szf_hs_offer')).code,
    '내게 지정된 코드': async (o, me) => (await rpc(db, o, 'szf_hs_offer', [me])).code,
    '남에게 지정된 코드': async (o, me) => (await rpc(db, o, 'szf_hs_offer', [(await user(db, 'Third'))])).code,
    '내 코드': async (o, me) => (await rpc(db, me, 'szf_hs_offer')).code,
    '틀린 코드': async () => 'ABCDEFGH',
    '모양 틀린 코드': async () => 'abc',
    '만료된 코드': async (o) => { const c = (await rpc(db, o, 'szf_hs_offer')).code; await sql(db, `update public.szf_hs set expires_at = $2 where code = $1`, [c, new Date(Date.parse(T0) - 1000).toISOString()]); return c; },
    '이미 쓴 코드': async (o, me) => { const c = (await rpc(db, o, 'szf_hs_offer')).code; await sql(db, `update public.szf_hs set used_at = $2 where code = $1`, [c, T0]); return c; },
    '주인이 정지됨': async (o) => { const c = (await rpc(db, o, 'szf_hs_offer')).code; await sql(db, 'update public.profiles set banned_at = now() where id = $1', [o]); return c; },
    '주인이 나를 차단': async (o, me) => { const c = (await rpc(db, o, 'szf_hs_offer')).code; await block(db, o, me); return c; },
    '내가 주인을 차단': async (o, me) => { const c = (await rpc(db, o, 'szf_hs_offer')).code; await block(db, me, o); return c; },
    '내가 멀티 정지': async (o, me) => { const c = (await rpc(db, o, 'szf_hs_offer')).code; await sql(db, 'insert into public.test_susp values ($1)', [me]); return c; },
  };
  for (const [name, mkcode] of Object.entries(kinds)) {
    const [o, me] = await mk();
    const code = await mkcode(o, me);
    const norm = x => x.error ? 'error:' + x.error : x.ok ? 'ok' : JSON.stringify(x);
    const pe = await rpc(db, me, 'szf_hs_peek', [code]).then(r => {
      if (!r.ok) assert.deepEqual(r, { ok: false, error: 'hs_bad', reason: 'bad' }, name + ': 어떤 이유로 거절돼도 답은 글자까지 같다(만료·사용됨·지정·차단을 구별해 알려 주지 않는다)');
      return r.ok ? (r.mine ? 'mine' : 'ok') : 'error:' + r.error;
    }, e => 'raise:' + e.message);
    const ac = await rpc(db, me, 'szf_hs_accept', [code]).then(r => (r.ok ? 'ok' : 'error:' + r.error), e => 'raise:' + e.message);
    const same = pe === ac || (pe === 'mine' && ac === 'raise:szf:hs_self');
    cases.push(name + ': peek=' + pe + ' accept=' + ac);
    assert.ok(same, name + ' → peek ' + pe + ' ≠ accept ' + ac);
  }
  console.log('  미리 보기 ↔ 악수 12가지: ' + cases.map(c => c.replace(/: peek=(\S+) accept=(\S+)/, ' → $1')).join(' · '));
  assert.equal(cases.length, 12);
  await db.close();
});

test('악수 미리 보기: 쓰는 쪽(accept)을 건드리지 않는다 — 링크 한도 60 은 미리 보기에서 보지 않고 accept 가 막는다', async () => {
  const db = await mkdb();
  await clock(db, T0);
  const [a, b] = [await user(db, 'Full'), await user(db, 'New')];
  const { code } = await rpc(db, a, 'szf_hs_offer');
  await fillLinks(db, a, 60);
  assert.equal((await rpc(db, b, 'szf_hs_peek', [code])).ok, true, '미리 보기는 누구의 코드인지만');
  assert.equal(await tryErr(db, b, 'szf_hs_accept', [code]), 'szf:link_full');
  await db.close();
});

/* ---- 감사 칩 ---- */
test('우편함: thanks(대기 감사) · thanks_left(오늘 더 받을 수 있는 수) — 행 없음 · 수령 뒤 · 하루 10개 · 날짜 바뀜', async () => {
  const db = await mkdb();
  await clock(db, T0);
  const [a, b] = [await user(db, 'Au'), await user(db, 'Th')];
  await rpc(db, a, 'szf_me_sync', [1, 1, 0, []]);
  const box0 = await rpc(db, a, 'szf_mail_box');
  assert.deepEqual([box0.thanks, box0.thanks_left], [0, 10], '행이 없으면 0 / 10');
  assert.ok(Array.isArray(box0.arrived) && Array.isArray(box0.transit), '기존 필드는 그대로');
  await rpc(db, a, 'szf_clear', ['m01', 'clear']); await rpc(db, a, 'szf_beacon_put', ['m01', 1, 1]);
  await rpc(db, b, 'szf_clear', ['m18', 'clear']);
  const id = (await rpc(db, b, 'szf_dest_view', ['m01'])).beacons[0].id;
  await rpc(db, b, 'szf_beacon_ack', [id]);
  assert.deepEqual([(await rpc(db, a, 'szf_mail_box')).thanks, (await rpc(db, a, 'szf_mail_box')).thanks_left], [1, 10]);
  assert.equal((await rpc(db, b, 'szf_mail_box')).thanks, 0, '남의 감사는 안 보인다');
  assert.deepEqual(await rpc(db, a, 'szf_thanks_claim'), { thanks: 1, reward: { prp: 0, aly: 0, dat: 1 } }, 'szf_thanks_claim 은 그대로');
  assert.deepEqual([(await rpc(db, a, 'szf_mail_box')).thanks, (await rpc(db, a, 'szf_mail_box')).thanks_left], [0, 9], '수령 뒤: 대기 0 · 오늘 남은 9');
  // 하루 10개를 다 받은 날: 쌓인 것은 그대로 보이고 남은 수는 0, 다음 날 10
  await sql(db, 'update public.szf_thanks set pending = 14, claimed_today = 10 where uid = $1', [a]);
  let box = await rpc(db, a, 'szf_mail_box');
  assert.deepEqual([box.thanks, box.thanks_left], [14, 0]);
  assert.equal((await rpc(db, a, 'szf_thanks_claim')).thanks, 0, '오늘은 더 못 받는다 — 칩과 같은 답');
  await clock(db, '2031-03-05T15:00:00Z');
  box = await rpc(db, a, 'szf_mail_box');
  assert.deepEqual([box.thanks, box.thanks_left], [14, 10], '날짜가 바뀌면 다시 10(행의 day 는 아직 어제)');
  assert.equal((await rpc(db, a, 'szf_thanks_claim')).thanks, 10, '칩이 말한 만큼 받는다');
  box = await rpc(db, a, 'szf_mail_box');
  assert.deepEqual([box.thanks, box.thanks_left], [4, 0]);
  assert.equal(await tryErr(db, null, 'szf_mail_box'), 'szf:login');
  await db.close();
});

test('권한: 새 함수 szf_hs_peek 는 로그인 사용자에게만 열리고, szf_pks_of 는 안 열린다 · anon 이 부르는 함수는 여전히 정확히 네 개', async () => {
  const db = await mkdb();
  const rows = await sql(db, `select p.proname, has_function_privilege('anon', p.oid, 'execute') an, has_function_privilege('authenticated', p.oid, 'execute') au
                                from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('szf_hs_peek', 'szf_pks_of')`);
  const by = Object.fromEntries(rows.map(r => [r.proname, r]));
  assert.deepEqual([by.szf_hs_peek.an, by.szf_hs_peek.au], [false, true]);
  assert.deepEqual([by.szf_pks_of.an, by.szf_pks_of.au], [false, false]);
  const anonFns = (await sql(db, `select string_agg(proname, ',' order by proname) s from pg_proc where pronamespace = 'public'::regnamespace and proname like 'szf\\_%' and has_function_privilege('anon', oid, 'execute')`))[0].s;
  assert.equal(anonFns, 'szf_dest_view,szf_lag_seconds,szf_ping,szf_world');
  assert.equal((await sql(db, `select count(*)::int c from pg_proc where pronamespace = 'public'::regnamespace and proname like 'szf\\_%'`))[0].c, 49, '함수 49개(미리 보기·키 도우미 +2)');
  assert.equal((await sql(db, `select count(*)::int c from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and relname like 'szf\\_%' and relrowsecurity`))[0].c, 20, '표 20개(+szf_keys)');
  await db.close();
});

/* ================================================================ 리뷰 2차 반영 */
test('[리뷰2] 키 별칭: 87번째 글자의 아래 2비트는 해독기가 무시하므로 같은 키가 4가지로 쓰인다 — 남의 키를 별칭으로 올릴 수 없다', async () => {
  const db = await mkdb();
  await clock(db, T0);
  const [a, b] = [await user(db, 'Victim'), await user(db, 'Alias')];
  const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const base = 'Z'.repeat(86);
  const canon = [...ALPHA].filter(c => ALPHA.indexOf(c) % 4 === 0).join('');
  assert.equal(canon, 'AEIMQUYcgkosw048', 'SQL 의 허용 글자 = 아래 2비트가 0 인 글자');
  const bytes = c => Buffer.from(base + c, 'base64url').toString('hex');
  assert.equal(bytes('A'), bytes('B')); assert.equal(bytes('A'), bytes('D'));       // 별칭은 실제로 같은 키
  assert.notEqual(bytes('A'), bytes('E'));
  await rpc(db, a, 'szf_key_set', [base + 'A']);
  for (const c of 'BCD') assert.equal(await tryErr(db, b, 'szf_key_set', [base + c]), 'szf:key_bad', '별칭 ' + c);
  assert.equal(await tryErr(db, b, 'szf_key_set', [base + 'A']), 'szf:key_taken');
  assert.equal(await tryErr(db, b, 'szf_key_set', [base + 'A=']), 'szf:key_taken');
  assert.deepEqual(await keysOf(db, b), [], '별칭은 하나도 남지 않는다');
  assert.deepEqual(await rpc(db, a, 'szf_key_set', [base + 'A=']), { ok: true, n: 1 }, '주인의 패딩 표기는 같은 키');
  assert.equal(await tryErr(db, a, 'szf_key_set', [base + 'B']), 'szf:key_bad', '주인도 별칭 표기는 못 쓴다');
  // 표 수준: 직접 넣어도 별칭은 안 들어간다(검사 제약)
  const e = await err(db.query(`insert into public.szf_keys(uid, pk, set_at, seen_at) values ($1, $2, now(), now())`, [b, base + 'B']));
  assert.match(e || '', /check|violates/i);
  await db.close();
});

test('[리뷰2] 접속 엿보기: 이름 조회의 키 순서는 새 키를 올릴 때만 바뀐다 — 다시 쓰기(접속)로는 안 움직인다', async () => {
  const db = await mkdb();
  await clock(db, T0);
  const [a, obs] = [await user(db, 'Pc'), await user(db, 'Spy')];
  await rpc(db, a, 'szf_key_set', [KEY('1')]); await rpc(db, a, 'szf_key_set', [KEY('2')]);
  const look = async () => (await rpc(db, obs, 'szf_names', [[a]]))[0];
  const first = await look();
  assert.deepEqual(first.pks, [KEY('2'), KEY('1')]);
  for (const k of ['1', '2', '1', '1', '2']) { await rpc(db, a, 'szf_key_set', [KEY(k)]); assert.deepEqual(await look(), first, '다시 쓴 뒤에도 남이 보는 값이 같다'); }
  assert.deepEqual(await keysOf(db, a), [KEY('2'), KEY('1')], '(안쪽 사용 순서는 따로 움직이고 밀려남에만 쓴다)');
  await rpc(db, a, 'szf_key_set', [KEY('1')]);
  await rpc(db, a, 'szf_key_set', [KEY('3')]); await rpc(db, a, 'szf_key_set', [KEY('4')]); await rpc(db, a, 'szf_key_set', [KEY('5')]);
  assert.equal((await keysOf(db, a)).includes(KEY('2')), false, '밀려남은 안쪽 사용 순서를 따른다(2 가 가장 오래 안 썼다)');
  assert.deepEqual((await look()).pks, [KEY('5'), KEY('4'), KEY('3'), KEY('1')]);
  await db.close();
});

test('[리뷰2] 옛 데이터: 표준 모양이 아닌 옛 szf_pilots.pk 는 옮기지 않고 비운다(적용이 멈추지 않는다)', async () => {
  const db = await mkdb();
  await clock(db, T0);
  const [a, b] = [await user(db, 'Leg1'), await user(db, 'Leg2')];
  await rpc(db, a, 'szf_me_sync', [1, 1, 0, []]); await rpc(db, b, 'szf_me_sync', [1, 1, 0, []]);
  await sql(db, `update public.szf_pilots set pk = $2, pk_at = '2031-03-01T00:00:00Z' where uid = $1`, [a, 'B'.repeat(87)]);
  await sql(db, `update public.szf_pilots set pk = $2, pk_at = '2031-03-01T00:00:00Z' where uid = $1`, [b, KEY('S')]);
  await db.exec(SQL);
  assert.deepEqual(await keysOf(db, a), []);
  assert.equal((await sql(db, 'select pk from public.szf_pilots where uid = $1', [a]))[0].pk, null);
  assert.deepEqual(await keysOf(db, b), [KEY('S')]);
  await db.close();
});

test('[리뷰2] 미리 보기: 오너에게 szf_pilots 행이 없으면 pilot 0(숫자)·bloc null · 10분 창이 넘어가면 틀린 횟수가 다시 센다', async () => {
  const db = await mkdb();
  await clock(db, T0);
  const [o, me] = [await user(db, 'NoPilot'), await user(db, 'Peeker')];
  const { code } = await rpc(db, o, 'szf_hs_offer');
  assert.equal((await sql(db, 'select count(*)::int c from public.szf_pilots where uid = $1', [o]))[0].c, 0, '오너 행 없음');
  const r = await rpc(db, me, 'szf_hs_peek', [code]);
  assert.equal(r.ok, true); assert.strictEqual(r.pilot, 0); assert.strictEqual(r.bloc, null); assert.strictEqual(typeof r.nickname, 'string');
  for (let i = 0; i < 20; i++) await rpc(db, me, 'szf_hs_peek', ['ABCDEFGH']);
  assert.equal(await tryErr(db, me, 'szf_hs_peek', ['ABCDEFGH']), 'szf:rate');
  assert.equal(await tryErr(db, me, 'szf_hs_peek', [code]), 'szf:rate', '맞는 코드도 잠긴 동안은 막힌다(accept 와 같다)');
  await clock(db, new Date(Date.parse(T0) + 11 * 60000).toISOString());
  assert.deepEqual(await rpc(db, me, 'szf_hs_peek', ['ABCDEFGH']), { ok: false, error: 'hs_bad', reason: 'bad' }, '창이 넘어가면 다시 열린다');
  const fresh = (await rpc(db, o, 'szf_hs_offer')).code;      // (처음 코드는 11분 사이에 만료됐다)
  assert.equal((await rpc(db, me, 'szf_hs_peek', [fresh])).ok, true);
  await db.close();
});
