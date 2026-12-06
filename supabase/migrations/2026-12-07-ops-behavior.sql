-- =====================================================================
-- Migration: 운영 상황판 행동 신호 — 유효 시간·손 댄 시간·조작 횟수·첫 조작·조작 묶음·초대 방 표식 + 운영자 표시(me·known·ok)
-- Date:      2026-12-07
-- Apply:     2026-11-12-ops-stats.sql 뒤에. 2026-12-06-security-hardening.sql 은 없어도 된다(필요한 표를 이 파일이 만든다).
--            멱등 — 다시 돌려도 안전. 끝의 자가 시험이 실패하면 전체가 되돌려져 옛 수집 함수가 그대로 남는다.
--            코드 배포와 순서 무관: 배포가 먼저면 새 칸이 비어 있고(null = 신호 없음), SQL 이 먼저면 새 신호가 아직 안 온다.
-- 2026-12-06 사고: 이 파일의 첫 판은 lp_stat_secret 표(12-06 보안 강화가 만든다)가 있다고 가정했다. 운영 DB 에는
--            보안 강화가 적용돼 있지 않아 수집 함수가 호출마다 42P01 로 실패했고 방문 수집이 멈췄다. plpgsql 은 함수를
--            만들 때 표 참조를 검사하지 않으므로 '확인 select' 로는 못 잡는다 — 그래서 표 생성(2b)과 자가 시험(7)을 넣었다.
-- 개인정보:  횟수·시간·방 표식 해시(8자)뿐. 입력 내용·좌표·방 코드 원문은 저장하지 않는다.
-- 이 파일의 lp_stat_ingest / lp_ops_sessions / lp_ops_read 는 2026-11-12-ops-stats.sql 의 최신 정의와 같다(어느 쪽을 나중에 돌려도 같다).
--   lp_stat_ingest 는 2026-12-06 의 수집 열쇠·예산을 그대로 갖는다.
-- =====================================================================
begin;
set local lock_timeout = '5s';   -- 표 잠금을 오래 기다리며 수집을 막지 않는다. 시간 초과로 실패하면 다시 Run

-- 1. 칸(전부 null 허용 — 옛 행은 null = 신호 없음)
alter table public.lp_hits add column if not exists wat int check (wat between 0 and 21600000);
alter table public.lp_hits add column if not exists act int check (act between 0 and 21600000);
alter table public.lp_hits add column if not exists inp int check (inp between 0 and 9999);
alter table public.lp_hits add column if not exists fi  int check (fi between 0 and 3600000);
alter table public.lp_hits add column if not exists rd  smallint check (rd between 0 and 999);
alter table public.lp_hits add column if not exists rm  text check (rm ~ '^[0-9a-f]{8}$');

-- 2. 운영자 표시 표
-- 운영자 표시 표: vid(방문자) 또는 org(통신사 이름)에 me(내 기기)·known(아는 사람)·ok(확인된 사람) 표시. 상황판이 읽는다.
create table if not exists public.lp_ops_tags (
    kind text        not null check (kind in ('vid', 'org')),
    key  text        not null check (char_length(key) between 1 and 80),
    tag  text        not null check (tag in ('me', 'known', 'ok')),
    note text        not null default '' check (char_length(note) <= 120),
    at   timestamptz not null default now(),
    primary key (kind, key)
);
alter table public.lp_ops_tags enable row level security;
revoke all on public.lp_ops_tags from anon, authenticated;

-- 2b. 수집 열쇠 표(2026-11-12-ops-stats.sql · 2026-12-06-security-hardening.sql 과 같은 정의).
--     아래 lp_stat_ingest 가 호출마다 읽는다. 없으면 수집이 통째로 멈춘다. 비어 있으면 열쇠 검사를 하지 않는다(지금까지와 같다)
create table if not exists public.lp_stat_secret (
    id       int  primary key check (id = 1),
    key_hash text not null check (key_hash ~ '^[0-9a-f]{64}$'),
    set_at   timestamptz not null default now()
);
alter table public.lp_stat_secret enable row level security;
revoke all on public.lp_stat_secret from anon, authenticated;

-- 3. 수집
create or replace function public.lp_stat_ingest(p jsonb)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
    v_id  uuid;
    v_sid uuid;
    v_vid uuid;
    v_dur int;
    v_tz  text;
    v_hash text;
    v_keyed boolean := false;
begin
    if p is null or jsonb_typeof(p) <> 'object' then return; end if;

    select s.key_hash into v_hash from public.lp_stat_secret s where s.id = 1;
    if v_hash is not null then
        if encode(sha256(convert_to(coalesce(p->>'k', ''), 'UTF8')), 'hex') <> v_hash then
            return;
        end if;
        v_keyed := true;     -- 유효한 열쇠를 가진 호출(우리 Pages Function)
    end if;

    begin
        v_id  := (p->>'id')::uuid;
        v_sid := (p->>'sid')::uuid;
        v_vid := (p->>'vid')::uuid;
        v_dur := least(greatest(coalesce((p->>'dur')::numeric, 0), 0), 21600000)::int;
    exception when others then
        return;
    end;
    if v_id is null or v_sid is null or v_vid is null then return; end if;

    -- 새 페이지뷰에만 예산: 전체 분당 1500(열쇠 없는 호출에만) · 방문자 하루 400 · 세션 시간당 200.
    -- 열쇠가 있는 호출에 전체 상한을 걸지 않는다: 제3자가 예산을 먼저 채워 진짜 방문을 떨어뜨릴 수 없다(열쇠 없는 호출은 거절됨).
    if not exists (select 1 from public.lp_hits where id = v_id) then
        if not v_keyed
           and (select count(*) from public.lp_hits where ts > now() - interval '1 minute') >= 1500 then return; end if;
        if (select count(*) from public.lp_hits where vid = v_vid and ts > now() - interval '1 day') >= 400 then return; end if;
        if (select count(*) from public.lp_hits where sid = v_sid and ts > now() - interval '1 hour') >= 200 then return; end if;
    end if;

    v_tz := left(nullif(p->>'tz', ''), 50);
    if v_tz is not null then
        begin
            perform now() at time zone v_tz;
        exception when others then
            v_tz := null;
        end;
    end if;

    insert into public.lp_hits as h (
        id, vid, sid, path, sp, src, ref, kw, cmp, country, region, city, tz, asorg, dc,
        dev, os, br, inapp, lang, blang, vw, vh, is_new, vn, dur, me,
        wat, act, inp, fi, rd, rm)
    values (
        v_id, v_vid, v_sid,
        left(coalesce(nullif(p->>'path', ''), '/'), 200),
        case when p->>'sp' ~ '^\d{1,4}$' then least((p->>'sp')::int, 9999)::smallint end,
        left(nullif(p->>'src', ''), 60),
        left(nullif(p->>'ref', ''), 120),
        left(nullif(p->>'kw', ''), 80),
        left(nullif(p->>'cmp', ''), 80),
        case when p->>'country' ~ '^[A-Z0-9]{2}$' then p->>'country' end,
        left(nullif(p->>'region', ''), 80),
        left(nullif(p->>'city', ''), 80),
        v_tz,
        left(nullif(p->>'asorg', ''), 80),
        coalesce(p->>'dc', '') = 'true',
        left(nullif(p->>'dev', ''), 10),
        left(nullif(p->>'os', ''), 16),
        left(nullif(p->>'br', ''), 16),
        left(nullif(p->>'inapp', ''), 16),
        left(nullif(p->>'lang', ''), 8),
        left(nullif(p->>'blang', ''), 16),
        case when p->>'vw' ~ '^\d{1,5}$' then least((p->>'vw')::int, 32000)::smallint end,
        case when p->>'vh' ~ '^\d{1,5}$' then least((p->>'vh')::int, 32000)::smallint end,
        coalesce(p->>'new', '') = 'true',
        case when p->>'vn' ~ '^\d{1,6}$' then (p->>'vn')::int end,
        v_dur,
        (coalesce(p->>'me', '') = 'true'
         or exists (select 1 from public.lp_ops_tags g where g.kind = 'vid' and g.key = v_vid::text and g.tag = 'me')),
        -- 행동 신호(2026-12-07): 키가 없으면 null = 신호 없음(옛 클라이언트·옛 행)
        case when p->>'wat' ~ '^\d{1,9}$' then least((p->>'wat')::bigint, 21600000)::int end,
        case when p->>'act' ~ '^\d{1,9}$' then least((p->>'act')::bigint, 21600000)::int end,
        case when p->>'inp' ~ '^\d{1,6}$' then least((p->>'inp')::int, 9999) end,
        case when p->>'fi'  ~ '^\d{1,9}$' then least((p->>'fi')::bigint, 3600000)::int end,
        case when p->>'rd'  ~ '^\d{1,5}$' then least((p->>'rd')::int, 999)::smallint end,
        case when p->>'rm'  ~ '^[0-9a-f]{8}$' then p->>'rm' end)
    on conflict (id) do update
        set seen = now(),
            dur  = greatest(h.dur, excluded.dur),
            wat  = greatest(h.wat, excluded.wat),
            act  = greatest(h.act, excluded.act),
            inp  = greatest(h.inp, excluded.inp),
            rd   = greatest(h.rd,  excluded.rd),
            fi   = coalesce(h.fi, excluded.fi),
            rm   = coalesce(h.rm, excluded.rm)
        where h.sid = excluded.sid and h.ts > now() - interval '12 hours';

    -- 한 페이지뷰에 붙는 이벤트는 100개까지(같은 id 를 되풀이해 보내는 범람 차단)
    if jsonb_typeof(p->'ev') = 'array'
       and (select count(*) from public.lp_events where pv = v_id) < 100 then
        insert into public.lp_events (pv, sid, name, game, props)
        select v_id, v_sid, x->>'n', left(nullif(x->>'g', ''), 32),
               case when jsonb_typeof(x->'p') = 'object' and length((x->'p')::text) <= 300 then x->'p' end
          from jsonb_array_elements(p->'ev') with ordinality as t(x, i)
         where i <= 20 and coalesce(x->>'n', '') ~ '^[a-z_]{1,32}$';
    end if;

    if random() < 0.004 then
        perform public.lp_stat_housekeep();
    end if;
end;
$$;
revoke all on function public.lp_stat_ingest(jsonb) from public;
grant execute on function public.lp_stat_ingest(jsonb) to anon, authenticated;


-- 4. 방문 기록 — pv 원소에 a(act)·w(wat)·i(inp)·f(fi)·r(rd)·rm 추가(null 은 뺀다)
create or replace function public.lp_ops_sessions(
    p_from timestamptz, p_to timestamptz, p_f jsonb default '{}'::jsonb,
    p_limit int default 50, p_offset int default 0)
returns jsonb
language plpgsql stable security definer
set search_path = public
as $$
begin
    if not public._lp_ops_allowed() then
        raise exception 'forbidden' using errcode = '42501';
    end if;
    if p_from is null or p_to is null or p_to <= p_from or p_to - p_from > interval '400 days' then
        raise exception 'bad range';
    end if;

    return (
    with h as (select * from public._lp_ops_hits(p_from, p_to, coalesce(p_f, '{}'::jsonb))),
    s as (
        select h.sid,
               (array_agg(h.vid))[1]                    vid,
               min(h.ts) t0, max(h.seen) t1, count(*) pages, sum(h.dur) dur,
               bool_or(h.is_new) nw, max(h.vn) vn,
               (array_agg(h.country order by h.ts))[1]  country,
               (array_agg(h.region  order by h.ts))[1]  region,
               (array_agg(h.city    order by h.ts))[1]  city,
               (array_agg(h.tz      order by h.ts))[1]  tz,
               (array_agg(h.dev     order by h.ts))[1]  dev,
               (array_agg(h.os      order by h.ts))[1]  os,
               (array_agg(h.br      order by h.ts))[1]  br,
               (array_agg(h.inapp   order by h.ts))[1]  inapp,
               (array_agg(h.lang    order by h.ts))[1]  lang,
               (array_agg(h.blang   order by h.ts))[1]  blang,
               (array_agg(h.asorg   order by h.ts))[1]  asorg,
               (array_agg(h.src order by h.ts) filter (where h.src is not null))[1] src,
               (array_agg(h.ref order by h.ts) filter (where h.ref is not null))[1] ref,
               (array_agg(h.kw  order by h.ts) filter (where h.kw  is not null))[1] kw,
               bool_or(h.me) me, bool_or(h.dc) dc,
               jsonb_agg(jsonb_strip_nulls(jsonb_build_object('p', h.path, 'd', h.dur, 't', h.ts,
                          'a', h.act, 'w', h.wat, 'i', h.inp, 'f', h.fi, 'r', h.rd, 'rm', h.rm)) order by h.ts) pv
          from h group by h.sid
    ),
    pg as (
        select * from s order by t0 desc
         limit least(greatest(coalesce(p_limit, 50), 1), 200)
        offset greatest(coalesce(p_offset, 0), 0)
    ),
    ev as (
        select e.sid, jsonb_agg(jsonb_build_object('n', e.name, 'g', e.game, 't', e.ts) order by e.ts) evs
          from public.lp_events e
         where e.sid in (select sid from pg) and e.ts >= p_from - interval '1 hour'
         group by e.sid
    )
    select jsonb_build_object(
        'total', (select count(*) from s),
        'rows',  coalesce((
            select jsonb_agg(to_jsonb(pg) || jsonb_build_object('ev', coalesce(ev.evs, '[]'::jsonb)) order by pg.t0 desc)
              from pg left join ev using (sid)), '[]'::jsonb))
    );
end;
$$;
revoke all on function public.lp_ops_sessions(timestamptz, timestamptz, jsonb, int, int) from public, anon;
grant execute on function public.lp_ops_sessions(timestamptz, timestamptz, jsonb, int, int) to authenticated;


-- 5. 표시 읽기·쓰기
create or replace function public.lp_ops_tags()
returns jsonb
language plpgsql stable security definer
set search_path = public
as $$
begin
    if not public._lp_ops_allowed() then
        raise exception 'forbidden' using errcode = '42501';
    end if;
    return (select coalesce(jsonb_agg(jsonb_build_object('kind', t.kind, 'key', t.key, 'tag', t.tag, 'note', t.note, 'at', t.at)
                                      order by t.at desc), '[]'::jsonb)
              from public.lp_ops_tags t);
end;
$$;
revoke all on function public.lp_ops_tags() from public, anon;
grant execute on function public.lp_ops_tags() to authenticated;


-- 쓰기는 관리자 로그인만(읽기 키로는 못 쓴다). p_tag 가 null/'' 이면 삭제.
-- 'me' 를 vid 에 붙이면 그 방문자의 지난 lp_hits.me 도 true 로 고친다. 표시를 지워도 되돌리지는 않는다.
create or replace function public.lp_ops_tag_set(p_kind text, p_key text, p_tag text, p_note text default '')
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
    v_key text := btrim(coalesce(p_key, ''));
begin
    if not public.is_admin() then
        raise exception 'forbidden' using errcode = '42501';
    end if;
    if p_kind is null or p_kind not in ('vid', 'org') then raise exception 'bad kind'; end if;
    if char_length(v_key) not between 1 and 80 then raise exception 'bad key'; end if;
    if p_kind = 'vid' then
        if v_key !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception 'bad key'; end if;
        v_key := lower(v_key);
    end if;

    if coalesce(p_tag, '') = '' then
        delete from public.lp_ops_tags where kind = p_kind and key = v_key;
    else
        if p_tag not in ('me', 'known', 'ok') then raise exception 'bad tag'; end if;
        insert into public.lp_ops_tags as t (kind, key, tag, note)
        values (p_kind, v_key, p_tag, left(coalesce(p_note, ''), 120))
        on conflict (kind, key) do update set tag = excluded.tag, note = excluded.note, at = now();
        if p_kind = 'vid' and p_tag = 'me' then
            update public.lp_hits set me = true where vid = v_key::uuid and not me;
        end if;
    end if;
    return public.lp_ops_tags();
end;
$$;
revoke all on function public.lp_ops_tag_set(text, text, text, text) from public, anon;
grant execute on function public.lp_ops_tag_set(text, text, text, text) to authenticated;


-- 6. 읽기 키 통로에 'tags'(읽기 전용) 추가
create or replace function public.lp_ops_read(p_key text, p_fn text, p_args jsonb default '{}'::jsonb)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
    v_hash text := encode(sha256(convert_to(coalesce(p_key, ''), 'UTF8')), 'hex');
    a      jsonb := coalesce(p_args, '{}'::jsonb);
begin
    if p_key is null or length(p_key) < 32
       or not exists (select 1 from public.lp_ops_keys where hash = v_hash) then
        raise exception 'forbidden' using errcode = '42501';
    end if;
    update public.lp_ops_keys set last_used = now() where hash = v_hash;
    perform set_config('lp.ops_ok', '1', true);   -- 이 트랜잭션 안에서만
    return case p_fn
        when 'board'    then public.lp_ops_board((a->>'from')::timestamptz, (a->>'to')::timestamptz, coalesce(a->'f', '{}'::jsonb))
        when 'sessions' then public.lp_ops_sessions((a->>'from')::timestamptz, (a->>'to')::timestamptz, coalesce(a->'f', '{}'::jsonb),
                                                    coalesce((a->>'limit')::int, 50), coalesce((a->>'offset')::int, 0))
        when 'live'     then public.lp_ops_live(coalesce(a->'f', '{}'::jsonb))
        when 'days'     then public.lp_ops_days(coalesce((a->>'days')::int, 400))
        when 'tags'     then public.lp_ops_tags()
    end;
end;
$$;
revoke all on function public.lp_ops_read(text, text, jsonb) from public;
grant execute on function public.lp_ops_read(text, text, jsonb) to anon, authenticated;

-- 7. 자가 시험 — 수집 함수를 실제로 돌려 본다. 실패하면 예외로 전체가 되돌려져 옛 수집 함수가 남는다(수집이 멈추지 않는다).
--    시험 행은 운영자 표시(me)로 넣고 바로 지운다. 수집 열쇠가 설정돼 있으면 열쇠 없는 호출은 저장되지 않으므로 저장 확인은 건너뛴다.
do $selftest$
declare
    v_id uuid := gen_random_uuid();
begin
    perform public.lp_stat_ingest('{}'::jsonb);
    if not exists (select 1 from public.lp_stat_secret) then
        perform public.lp_stat_ingest(jsonb_build_object(
            'id', v_id, 'sid', gen_random_uuid(), 'vid', gen_random_uuid(), 'path', '/__selftest__', 'dur', 1, 'me', true,
            'wat', 1, 'act', 1, 'inp', 1, 'fi', 1, 'rd', 1, 'rm', '00000000'));
        if not exists (select 1 from public.lp_hits where id = v_id and wat = 1 and inp = 1 and rm = '00000000') then
            raise exception 'lp_stat_ingest 자가 시험 실패: 시험 행이 저장되지 않았다(전체 되돌림). 다시 Run 해 보고 같으면 적용을 멈출 것';
        end if;
        delete from public.lp_hits where id = v_id;
    end if;
end
$selftest$;

notify pgrst, 'reload schema';
commit;


-- 확인: 한 행. cols_ok·funcs_ok·ingest_key_check·ingest_behavior·tags_rls·secret_table 이 전부 true 여야 한다
select (select count(*) from information_schema.columns
         where table_schema = 'public' and table_name = 'lp_hits'
           and column_name in ('wat', 'act', 'inp', 'fi', 'rd', 'rm')) = 6 as cols_ok,
       (select count(*) from pg_proc
         where pronamespace = 'public'::regnamespace
           and proname in ('lp_stat_ingest', 'lp_ops_sessions', 'lp_ops_read', 'lp_ops_tags', 'lp_ops_tag_set')) = 5 as funcs_ok,
       (select prosrc like '%lp_stat_secret%' and prosrc like '%v_keyed%'
          from pg_proc where pronamespace = 'public'::regnamespace and proname = 'lp_stat_ingest') as ingest_key_check,
       (select prosrc like '%excluded.wat%' from pg_proc
         where pronamespace = 'public'::regnamespace and proname = 'lp_stat_ingest') as ingest_behavior,
       (select relrowsecurity from pg_class where oid = 'public.lp_ops_tags'::regclass) as tags_rls,
       to_regclass('public.lp_stat_secret') is not null as secret_table;
